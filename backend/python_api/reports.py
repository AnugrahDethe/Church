"""Calendar and April-to-March financial reporting."""
import asyncio
from decimal import Decimal, ROUND_HALF_UP
import re
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Request

from .core import API, ApiError, Context, context, success

router = APIRouter(prefix=API + "/reports")
MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()


def money(value):
    return float(Decimal(str(value)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def local_day():
    return datetime.now(timezone(timedelta(hours=5, minutes=30))).date()


def fiscal(y):
    return dict(code=f"{y}-{str(y+1)[-2:]}", label=f"FY {y}-{str(y+1)[-2:]}",
                start_date=f"{y}-04-01", end_date=f"{y+1}-03-31")


def month_start(d, offset):
    year, month = divmod(d.year * 12 + d.month - 1 + offset, 12)
    return date(year, month + 1, 1)


def period(q, today=None):
    today = today or local_day()
    y, m = today.year, today.month
    p = q.get("period", "ALL_TIME")
    if not re.fullmatch(r"ALL_TIME|CUSTOM|(THIS|PREVIOUS)_(FY|YEAR|QUARTER|MONTH)|LAST_(3|6|12)_MONTHS", p):
        raise ApiError(400, "Validation error: period: Invalid enum value")
    for key in ("startDate", "endDate"):
        if key in q and not re.fullmatch(r"\d{4}-\d\d-\d\d", q[key]):
            raise ApiError(400, f"Validation error: {key}: Invalid date format (YYYY-MM-DD)")
        if key in q:
            try:
                date.fromisoformat(q[key])
            except ValueError:
                raise ApiError(400, "Invalid calendar date") from None
    if "year" in q and not re.fullmatch(r"[1-9]\d{3}", q["year"]):
        raise ApiError(400, "Invalid calendar year")
    if "year" in q:
        year = q["year"]
        return year + "-01-01", year + "-12-31", "Year " + year
    match = re.fullmatch(r"([1-9]\d{3})-(\d{2}|\d{4})", q.get("financialYear", ""))
    if "financialYear" in q and (not match or not str(int(match[1])+1).endswith(match[2])):
        raise ApiError(400, "Invalid financial year")
    if match:
        fy = fiscal(int(match[1]))
        return fy["start_date"], fy["end_date"], fy["label"]
    if p == "CUSTOM" or "startDate" in q or "endDate" in q:
        if not q.get("startDate") or not q.get("endDate") or q["startDate"] > q["endDate"]:
            raise ApiError(400, "Choose a valid start and end date")
        start, end = q.get("startDate", "2000-01-01"), q.get("endDate", str(today))
        return start, end, f"Custom ({start} to {end})"
    prev = p.startswith("PREVIOUS")
    tag = "Previous" if prev else "This"
    if p.endswith("_YEAR"):
        year = y - prev
        return f"{year}-01-01", f"{year}-12-31", f"{tag} Year ({year})"
    if p.endswith("_FY"):
        fy = fiscal(y - (m < 4) - prev)
        label = "Previous" if prev else "Current"
        return fy["start_date"], fy["end_date"], f"{label} Financial Year ({fy['label']})"
    if p.endswith("_MONTH"):
        start = month_start(today, -int(prev))
        label = f"{tag} Month ({MONTHS[start.month-1]} {start.year})"
        return str(start), str(month_start(start, 1) - timedelta(days=1)), label
    if p.endswith("_QUARTER"):
        start = month_start(today, -((m-1) % 3) - 3 * prev)
        label = f"{tag} Quarter ({start.year} Q{(start.month-1)//3+1})"
        return str(start), str(month_start(start, 3) - timedelta(days=1)), label
    if p.startswith("LAST_"):
        n = int(p.split("_")[1])
        return str(month_start(today, 1-n)), str(today), f"Last {n} Months"
    return "0001-01-01", "9999-12-31", "All Time"


async def read_entries(c, debit):
    table, fields = (("debit_expenses", "debit_date,amount,payment_method,expense,debit_reference,created_at") if debit else
                     ("offering_collections", "collection_date,total_amount,location,collection_reference,created_at"))
    params = {"select": "id," + fields, "organization_id": "eq." + c.org, "order": "id.asc", "limit": 500}
    rows = []
    while True:
        page = await c.db.query(table, dict(params))
        if not page:
            return rows
        rows.extend(page)
        # PostgREST can cap responses below the requested page size.
        params["id"] = "gt." + page[-1]["id"]


async def ledger(c):
    credits, debits = await asyncio.gather(read_entries(c, False), read_entries(c, True))
    return ([(r["collection_date"], Decimal(str(r["total_amount"])), r) for r in credits],
            [(r["debit_date"], Decimal(str(r["amount"])), r) for r in debits])


def summarize(rows, bounds, opening):
    start, end, label = bounds
    credits, debits = rows
    a, b = (sum((v for _, v, _ in entries), Decimal(0)) for entries in rows)
    return dict(total_offering=money(a), total_debit=money(b), net_movement=money(a-b),
                opening_balance=money(opening), closing_balance=money(opening+a-b),
                offering_count=len(credits), debit_count=len(debits),
                avg_offering=money(a/(len(credits) or 1)), avg_debit=money(b/(len(debits) or 1)),
                date_range={"from": "All Time" if label == "All Time" else start,
                            "to": "All dates" if label == "All Time" else end}, period_label=label)


def group_date(stamp, mode):
    if mode == "monthly":
        return stamp[:7]
    return int(stamp[:4]) - (mode == "financial-years" and int(stamp[5:7]) < 4)


def series(rows, mode):
    monthly = mode == "monthly"
    buckets = defaultdict(lambda: [0, 0, 0, 0])
    for column, entries in enumerate(rows):
        for stamp, amount, _ in entries:
            bucket = buckets[group_date(stamp, mode)]
            bucket[column] += amount
            bucket[column + 2] += 1
    result = []
    for key, (a, b, n, k) in sorted(buckets.items()):
        row = dict(offering=money(a), debit=money(b), net_movement=money(a-b))
        if monthly:
            row.update(year_month=key, month_label=MONTHS[int(key[5:])-1] + " " + key[:4])
        else:
            row.update(offering_count=n, debit_count=k)
            if mode == "yearly":
                row["year"] = key
            else:
                fy = fiscal(key)
                row.update(fy=fy["label"], start_date=fy["start_date"], end_date=fy["end_date"])
        result.append(row)
    return result


def categories(rows, name):
    key, default = {"locations": ("location", "Unspecified"), "payment-methods": ("payment_method", "Unspecified"),
                    "expenses": ("expense", "Unspecified")}[name]
    total = sum(value for _, value, _ in rows)
    groups = defaultdict(list)
    for _, amount, record in rows:
        label = record.get(key)
        groups[(label or "").strip() or default].append(amount)
    result = []
    count = "collection_count" if key == "location" else "transaction_count"
    for name, values in groups.items():
        amount = money(sum(values))
        result.append({key: name, count: len(values), "total_amount": amount,
                       "percentage": money(sum(values) / total * 100) if total > 0 else 0})
    return sorted(result, key=lambda r: -r["total_amount"])


def available(credits, debits):
    dates = [d for d, _, _ in credits + debits] + [str(local_day())]
    years = sorted({int(d[:4]) for d in dates}, reverse=True)
    starts = sorted({group_date(d, "financial-years") for d in dates}, reverse=True)
    return dict(calendar_years=years, financial_years=[fiscal(y) for y in starts])


def transactions(rows, opening):
    items = [(stamp, record.get("created_at", ""), record["id"], debit, amount, record)
             for debit, entries in enumerate(rows) for stamp, amount, record in entries]
    balance = opening
    result = []
    for stamp, _, _, debit, amount, record in sorted(items):
        balance += -amount if debit else amount
        reference = record["debit_reference" if debit else "collection_reference"]
        kind = "Expense" if debit else ("Donation" if reference.startswith("DON-") else "Offering")
        result.append([stamp, reference, kind, record.get("expense" if debit else "location"),
                       record.get("payment_method", ""), None if debit else money(amount),
                       money(amount) if debit else None, money(balance)])
    return result


async def build_report(c, query, *, include_entries=False):
    c.permit("finance.reports")
    bounds = period(query)
    start, end, _ = bounds
    all_rows = await ledger(c)
    opening = sum(sign * amount for sign, entries in zip((1, -1), all_rows)
                  for stamp, amount, _ in entries if stamp < start)
    rows = [[r for r in entries if start <= r[0] <= end] for entries in all_rows]
    result = {
        "summary": summarize(rows, bounds, opening),
        "yearly": series(rows, "yearly"),
        "financial-years": series(rows, "financial-years"),
        "monthly": series(rows, "monthly"),
        "locations": categories(rows[0], "locations"),
        "payment-methods": categories(rows[1], "payment-methods"),
        "expenses": categories(rows[1], "expenses"),
        "available-years": available(*all_rows),
    }
    if include_entries:
        result["transactions"] = transactions(rows, opening)
    return result


@router.get("/dashboard")
@router.get("/summary")
@router.get("/yearly")
@router.get("/financial-years")
@router.get("/monthly")
@router.get("/offering/locations")
@router.get("/debit/payment-methods")
@router.get("/debit/expenses")
@router.get("/filters/available-years")
async def report(request: Request, c: Context = Depends(context)):
    data = await build_report(c, request.query_params)
    key = request.url.path.rstrip("/").split("/")[-1]
    return success(data if key == "dashboard" else data[key])
