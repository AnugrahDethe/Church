import asyncio
import json
import logging
import math
import re

from fastapi import APIRouter, Depends, Request

from .transfer import synced
from .core import API, ApiError, Context, context, now, success, uuid_value
from .storage import local_files, save_receipt, versions

router = APIRouter(prefix=API)
DENOMS = (1, 2, 5, 10, 20, 50, 100, 200, 500)
OFFER = "offering_collections"
DEBIT = "debit_expenses"
serial = asyncio.Lock()


def invalid(key, message):
    raise ApiError(400, f"Validation error: {key}: {message}", errors=[{"path": [key], "message": message}])


def amount(value, field, integer=False):
    try:
        n = float(value)
    except (ValueError, TypeError):
        invalid(field, "Amount must be a valid number")
    if not math.isfinite(n) or n < 0 or (integer and not n.is_integer()):
        invalid(field, "Invalid amount")
    return int(n) if integer else n


def check_date(stamp):
    if not isinstance(stamp, str) or not re.fullmatch(r"\d{4}-\d\d-\d\d", stamp):
        invalid("date", "Date must be in YYYY-MM-DD format")
    return stamp


async def records(c, debit, q, item=None, exporting=False):
    key = "debit" if debit else "collection"
    table = DEBIT if debit else OFFER
    params = {"select": "*", "organization_id": "eq." + c.org}
    if item:
        params["id"] = "eq." + uuid_value(item)
    else:
        limit = 1000 if exporting else amount(q.get("limit", 50), "limit", True)
        if not exporting and not 1 <= limit <= 100:
            invalid("limit", "Limit must be between 1 and 100")
        params.update(order=key + "_date.desc,created_at.desc,id.desc", limit=limit,
                      offset=amount(q.get("offset", 0), "offset", True))
        group = "payment_method" if debit else "location"
        if q.get(group) and q[group] != "ALL":
            params[group] = "eq." + q[group]
        dates = [op + q[k] for k, op in (("date", "eq."), ("from_date", "gte."), ("to_date", "lte.")) if q.get(k)]
        if dates:
            params[key + "_date"] = dates
        if q.get("search"):
            pattern = "%" + q["search"].strip() + "%"
            if debit:
                quoted = json.dumps(pattern, ensure_ascii=False)
                params["or"] = "(" + ",".join(k + ".ilike." + quoted for k in ("debit_reference","expense","paid_to")) + ")"
            else:
                params["collection_reference"] = "ilike." + pattern
    rows = await c.db.query(table, params)
    if item and not rows:
        raise ApiError(404, "Debit expense record not found" if debit else "Offering collection not found")
    ids = {r["created_by"] for r in rows if r.get("created_by")}
    profiles = {}
    if ids:
        try:
            result = await c.db.query("profiles", {"select": "id,full_name,avatar_url" + (",phone" if item else ""),
                                                   "id": "in.(" + ",".join(ids) + ")"})
            profiles = {p["id"]: p for p in result}
        except ApiError:
            pass
    index = await versions(c.db, c.org, item) if debit and rows else {}
    for row in rows:
        row["profiles"] = profiles.get(row.get("created_by"))
        if debit:
            row["has_receipt"] = row["id"] in index or bool(local_files(row["id"]) or local_files(row["debit_reference"]))
    return rows, index


@router.get("/offerings")
@router.get("/offerings/{item}")
@router.get("/debits")
@router.get("/debits/{item}")
async def listing(request: Request, c: Context = Depends(context)):
    debit = request.url.path.startswith(API + "/debits")
    c.permit("finance.debit.view" if debit else "finance.offering_collection.view")
    item = request.path_params.get("item")
    rows, _ = await records(c, debit, request.query_params, item)
    return success(rows[0]) if item else synced(request, c, rows, results=len(rows))


def quantities(body, previous=None):
    previous = previous or {}
    result = {}
    for n in DENOMS:
        key = f"qty_{n}"
        result[key] = amount(body.get(key, previous.get(key) or 0), key, True)
    return result, sum(n * result[f"qty_{n}"] for n in DENOMS)


def validate_text(data, field, limit, required=False):
    value = data.get(field, "")
    if not isinstance(value, str) or len(value.strip()) > limit or (required and not value.strip()):
        invalid(field, "Invalid " + field)
    return value.strip() or None


async def audit(c, key, debit, action):
    try:
        await c.db.query("audit_logs", {}, "POST", {
            "organization_id": c.org, "user_id": c.uid, "entity_id": key,
            "entity_type": "debit_expense" if debit else "offering_collection",
            "action": ("debit." if debit else "offering.") + action})
    except ApiError:
        logging.warning("Ledger audit write failed")


async def insert(c, table, field, prefix, data):
    async with serial:
        rows = await c.db.query(table, {"organization_id": "eq." + c.org, "select": field,
                                        field: "like." + prefix + "%", "order": field + ".desc", "limit": 1})
        old = rows[0][field].split("-")[-1] if rows else "0"
        data[field] = prefix + str(int(old) + 1 if old.isdigit() else 1).zfill(3)
        data.update(organization_id=c.org, created_by=c.uid)
        try:
            row, = await c.db.query(table, {"select": "*"}, "POST", data)
        except ApiError as exc:
            if getattr(exc, "db_code", None) != "23503":
                raise
            row, = await c.db.query(table, {"select": "*"}, "POST", dict(data, created_by=None))
        return row


@router.post("/offerings", status_code=201)
@router.post("/debits", status_code=201)
async def create(request: Request, c: Context = Depends(context)):
    debit = request.url.path.startswith(API + "/debits")
    c.permit("finance.debit.create" if debit else "finance.offering_collection.create")
    data = await request.json()
    if debit:
        stamp = check_date(data.get("debit_date", now()[:10]))
        method = data.get("payment_method")
        if method not in ("Cash", "UPI", "Bank Transfer", "Other"):
            invalid("payment_method", "Payment method must be Cash, UPI, Bank Transfer, or Other")
        total = amount(data.get("amount"), "amount")
        if not total:
            invalid("amount", "Amount must be greater than 0")
        payload = dict(debit_date=stamp, expense=validate_text(data, "expense", 255, True),
                       description=validate_text(data, "description", 1000), paid_to=validate_text(data, "paid_to", 255),
                       payment_method=method, amount=total)
        receipt = data.get("receipt_image", "")
        if not isinstance(receipt, str):
            invalid("receipt_image", "Invalid receipt")
        row = await insert(c, DEBIT, "debit_reference", "DEB-" + stamp.replace("-", "") + "-", payload)
        row["has_receipt"] = bool(receipt.strip()) and await save_receipt(c, row["id"], receipt)
        message = "Debit expense recorded successfully"
    else:
        stamp = check_date(data.get("collection_date", now()[:10]))
        category = data.get("category", "Offering")
        if category not in ("Offering", "Donation"):
            invalid("category", "Invalid category")
        validate_text(data, "donor_name", 200)
        validate_text(data, "notes", 500)
        payload, total = quantities(data)
        direct = amount(data.get("amount", 0), "amount") or amount(data.get("total_amount", 0), "total_amount")
        if category == "Donation" and direct:
            total = direct
        if not total:
            invalid("amount", "Please enter a valid donation amount or denomination count greater than 0")
        payload.update(collection_date=stamp, location=validate_text(data, "location", 100, True), total_amount=total)
        prefix = "DON-" if category == "Donation" else "OFF-"
        row = await insert(c, OFFER, "collection_reference", prefix + stamp.replace("-", "") + "-", payload)
        message = "Offering collection recorded successfully"
    await audit(c, row["id"], debit, "created")
    return success(row, message=message)


@router.patch("/offerings/{item}")
async def update(item: str, request: Request, c: Context = Depends(context)):
    c.permit("finance.offering_collection.edit")
    data = await request.json()
    rows, _ = await records(c, False, {}, item)
    payload, total = quantities(data, rows[0])
    if total <= 0:
        raise ApiError(400, "Updated offering total must be greater than zero")
    payload.update(total_amount=total, updated_at=now())
    if "location" in data:
        payload["location"] = validate_text(data, "location", 100, True)
    if "collection_date" in data:
        payload["collection_date"] = check_date(data["collection_date"])
    row, = await c.db.query(OFFER, {"select": "*", "id": "eq." + item,
                                     "organization_id": "eq." + c.org}, "PATCH", payload)
    await audit(c, row["id"], False, "updated")
    return success(row, message="Offering collection updated successfully")


@router.post("/debits/{reference}/receipt")
async def attach(reference: str, request: Request, c: Context = Depends(context)):
    c.permit("finance.debit.create")
    image = (await request.json()).get("receipt_image")
    if not isinstance(image, str) or not image.strip():
        raise ApiError(400, "receipt_image (base64) is required")
    rows = await c.db.query(DEBIT, {"organization_id": "eq." + c.org, "debit_reference": "eq." + reference, "select": "id"})
    if not rows:
        raise ApiError(404, "Debit not found")
    if not await save_receipt(c, rows[0]["id"], image):
        raise ApiError(500, "Could not store receipt")
    return {"status": "success", "message": "Receipt stored for debit " + reference}

