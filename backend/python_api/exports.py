"""On-demand financial downloads."""
import asyncio
import csv
import io
import os
import re
from itertools import zip_longest

from fastapi import APIRouter, Depends, Request
from fastapi.responses import Response
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill
from openpyxl.utils import get_column_letter

from . import reports
from .core import API, ApiError, Context, context, now
from .ledger import DENOMS, records
from .storage import link

router = APIRouter(prefix=API)
MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
CREDIT = ["Date", *[f"₹{n}" for n in DENOMS], "Total", "Place"]
EXPENSE = ["Debit Reference", "Date", "Expense", "Description", "Paid To", "Payment Method", "Amount"]


def as_csv(rows):
    text = io.StringIO(newline="")
    writer = csv.writer(text)
    for row in rows:
        writer.writerow(["'" + v if isinstance(v, str) and v.lstrip().startswith(("=", "+", "-", "@")) else v for v in row])
    return text.getvalue().encode("utf-8-sig")


def as_excel(sheets):
    book = Workbook()
    book.remove(book.active)
    for title, rows in sheets:
        sheet = book.create_sheet(title)
        sheet.freeze_panes = "A2"
        for n, row in enumerate(rows, 1):
            report = title == "Financial Report"
            heading = report and len(row) == 1
            if heading:
                sheet.merge_cells(start_row=n, start_column=1, end_row=n, end_column=6)
            for i, data in enumerate(row, 1):
                cell = sheet.cell(n, i)
                if isinstance(data, tuple):
                    cell.value = "Download receipt"
                    cell.hyperlink = data[0]
                    cell.style = "Hyperlink"
                else:
                    cell.value = data
                    if isinstance(data, str):
                        cell.data_type = "s"
                if title == "Transactions" and i >= 6 and n > 1:
                    cell.number_format = '#,##0.00;[Red](#,##0.00);0.00'
                if report and isinstance(data, (int, float)) and i in (2, 3, 4):
                    if (i == 2 and "Count" not in str(row[0])) or (i > 2 and str(row[-1])[-1:] != "%"):
                        cell.number_format = '#,##0.00;[Red](#,##0.00);0.00'
                if n == 1 or row[0] == "TOTAL" or (report and (heading or row[0] in
                        ("Year", "Month", "Metric", "Financial year", "Payment Method", "Expense", "Location"))):
                    cell.fill = PatternFill("solid", fgColor="23365C")
                    cell.font = Font(color="FFFFFF", bold=True)
                col = sheet.column_dimensions[get_column_letter(i)]
                if not heading:
                    col.width = max(col.width, min(48, len(str(cell.value)) + 3))
        if title == "Transactions":
            sheet.auto_filter.ref = sheet.dimensions
            sheet.freeze_panes = "C2"
        if title == "Financial Report":
            sheet.freeze_panes = "A4"
            sheet.sheet_view.showGridLines = False
            sheet.sheet_properties.pageSetUpPr.fitToPage = True
            sheet.page_setup.fitToWidth = 1
            sheet.page_setup.fitToHeight = 0
    output = io.BytesIO()
    book.save(output)
    return output.getvalue()


async def church_name(c):
    names = await c.db.query("organizations", {"select": "name", "id": "eq." + c.org})
    return names[0]["name"] if names else "Church"


async def statement(c, kind, origin, excel):
    credits, expenses, versions = [], [], {}
    if kind != "debits":
        credits, _ = await records(c, False, {}, exporting=True)
    if kind != "offerings":
        expenses, versions = await records(c, True, {}, exporting=True)
    left = [CREDIT]
    right = [EXPENSE + ["Receipt" if excel else "Receipt Available"]]
    for row in credits:
        left.append([row["collection_date"], *[int(row.get(f"qty_{n}") or 0) for n in DENOMS],
                     float(row["total_amount"]), row["location"]])
    for row in expenses:
        url = link(c, origin, row, versions) if excel else ""
        right.append([row["debit_reference"], row["debit_date"], row["expense"], row.get("description") or "",
                      row.get("paid_to") or "", row["payment_method"], float(row["amount"]),
                      (url,) if url else ("Yes (In Excel)" if row["has_receipt"] else "No")])
    totals = [sum(r[i] for r in left[1:]) for i in range(1, 11)]
    total_debit = sum(r[6] for r in right[1:])
    left_total = ["TOTAL", *totals, ""]
    right_total = ["TOTAL", "", "", "", "", "", total_debit, ""]
    stamp = now()[:19].replace(":", "-")
    if kind == "accounts":
        rows = [(a or [""] * 12) + [""] + (b or [""] * 8) for a, b in zip_longest(left, right)]
        rows.append(left_total + [""] + right_total)
        file = "Cash_Statement_Credit_Debit_" + stamp
        sheets = [("Credit & Debit Statement", rows)]
    else:
        debit = kind == "debits"
        rows = right + [right_total] if debit else left + [left_total]
        file = ("Cash_Debit_Expenses_" if debit else "Cash_Offering_Collections_") + stamp[:10]
        if not excel:
            return file + ".csv", as_csv(rows)
        name = await church_name(c)
        sheets = [("Summary", [[name, "Summary"], ["Date", stamp[:10]], ["Records", len(rows) - 2],
                               ["Total Debit" if debit else "Total Offering", total_debit if debit else totals[-1]]]),
                  ("Debit Expenses" if debit else "Offering Collections", rows)]
        if not debit:
            sheets.append(("Denominations", [["Denomination", "Quantity", "Amount"]] +
                           [[n, qty, n * qty] for n, qty in zip(DENOMS, totals)]))
    if excel:
        return file + ".xlsx", await asyncio.to_thread(as_excel, sheets)
    return file + ".csv", as_csv(rows)


def origin(request: Request):
    return os.getenv("PUBLIC_API_ORIGIN") or os.getenv("RENDER_EXTERNAL_URL") or str(request.base_url)


async def financial_report(c, request, excel):
    data = await reports.build_report(c, request.query_params, include_entries=excel)
    name = await church_name(c)
    s = data["summary"]
    years, months = data["yearly"], data["monthly"]
    locations, methods, expenses = data["locations"], data["payment-methods"], data["expenses"]
    label = s["period_label"]
    today = reports.local_day()
    rows = [[name.upper() + " — ACCOUNTS & FINANCIAL REPORT"], ["Report Period: " + label],
            [f"Generated {today} (IST) | Amounts in INR"], [],
            ["1. EXECUTIVE FINANCIAL SUMMARY"], ["Metric", "Value"],
            ["Opening balance", s["opening_balance"]], ["Offerings and donations", s["total_offering"]], ["Total Debit (Expense)", s["total_debit"]],
            ["Net Movement", s["net_movement"]], ["Closing balance", s["closing_balance"]], ["Offering Collections Count", s["offering_count"]],
            ["Debit Transactions Count", s["debit_count"]], ["Average Offering Collection", s["avg_offering"]],
            ["Average Debit Expense", s["avg_debit"]], [], ["2. YEAR-TO-YEAR FINANCIAL COMPARISON"],
            ["Year", "Total Offering", "Total Debit", "Net Movement", "Collections", "Expenses"]]
    for r in years:
        rows.append([r[k] for k in ("year", "offering", "debit", "net_movement", "offering_count", "debit_count")])
    rows.extend([[], ["3. MONTHLY FINANCIAL TREND"], ["Month", "Offering", "Debit", "Net Movement"]])
    for r in months:
        rows.append([r[k] for k in ("month_label", "offering", "debit", "net_movement")])
    for table, heading, key in [(locations, "4. OFFERING ANALYSIS BY LOCATION", "location"),
                                (methods, "5. DEBIT ANALYSIS BY PAYMENT METHOD", "payment_method"),
                                (expenses, "6. EXPENSE ANALYSIS BY CATEGORY", "expense")]:
        count = "collection_count" if key == "location" else "transaction_count"
        rows.extend([[], [heading], [key.replace("_", " ").title(), "Total Amount", count.replace("_", " ").title(), "Percentage"]])
        rows.extend([[r[key], r["total_amount"], r[count], str(r["percentage"]) + "%"] for r in table])
    rows.extend([[], ["7. APRIL TO MARCH (SELECTED DATES ONLY)"],
                 ["Financial year", "Credits", "Expenses", "Net movement", "Collections", "Expenses count"]])
    rows.extend([[r[k] for k in ("fy", "offering", "debit", "net_movement", "offering_count", "debit_count")]
                 for r in data["financial-years"]])
    file = "Financial_Report_" + re.sub("[^a-zA-Z0-9]", "_", label) + "_" + now()[:19].replace(":", "-")
    if excel:
        entries = [["Date", "Reference", "Type", "Location or expense", "Payment method",
                    "Credit (INR)", "Debit (INR)", "Balance (INR)"], *data["transactions"]]
        return file + ".xlsx", await asyncio.to_thread(as_excel, [
            ("Financial Report", rows), ("Transactions", entries)])
    return file + ".csv", as_csv(rows)


@router.get("/reports/export/{fmt}")
@router.get("/accounts/export/combined-{fmt}")
@router.get("/debits/export/{fmt}")
@router.get("/offerings/export/{fmt}")
async def export(request: Request, fmt: str, c: Context = Depends(context)):
    if fmt not in ("csv", "excel"):
        raise ApiError(404, "Unknown export format")
    kind = request.url.path[len(API)+1:].split("/")[0]
    excel = fmt == "excel"
    if kind == "reports":
        file, data = await financial_report(c, request, excel)
    else:
        c.permit("finance.debit.view" if kind == "debits" else "finance.offering_collection.view")
        file, data = await statement(c, kind, origin(request), excel)
    return Response(data, media_type=MIME if excel else "text/csv; charset=utf-8",
                    headers={"Content-Disposition": f'attachment; filename="{file}"'})

