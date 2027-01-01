import asyncio
import logging
from datetime import datetime, timedelta

import httpx
from fastapi import APIRouter, Depends, Request

from .transfer import synced
from .core import API, ROOT, ApiError, Context, context, now, success, uuid_value

router = APIRouter(prefix=API)


@router.get("/accounts/overview")
async def overview(c: Context = Depends(context)):
    c.permit("finance.offering_collection.view")
    from .reports import ledger, money
    offerings, expenses = await ledger(c)
    credit, debit = (sum(row[1] for row in rows) for rows in (offerings, expenses))
    return success(dict(total_credit=money(credit), total_debit=money(debit), net_balance=money(credit-debit),
                        offerings_count=len(offerings), debits_count=len(expenses)))


@router.get("/announcements")
async def announcements(request: Request, c: Context = Depends(context)):
    rows = await c.db.query("announcements", {
        "select": "*", "organization_id": "eq." + c.org, "expires_at": "gt." + now(),
        "order": "created_at.desc"})
    return synced(request, c, rows, results=len(rows))


async def find(c, item):
    rows = await c.db.query("announcements", {"select": "*", "id": "eq." + uuid_value(item)})
    if not rows:
        raise ApiError(404, "Announcement not found")
    if rows[0]["organization_id"] != c.org:
        raise ApiError(403, "Access denied: Announcement belongs to another organization")
    return rows[0]


@router.get("/announcements/{item}")
async def announcement(item: str, c: Context = Depends(context)):
    return success(await find(c, item))


async def save(request, c, item=None):
    method = request.method
    action = {"POST": "create", "PATCH": "update", "DELETE": "delete"}[method]
    c.permit("announcements." + action)
    params = {"select": "*"}
    stamp = now()
    body = None
    if method != "DELETE":
        source = await request.json()
        body = {"updated_at": stamp}
        for key, limit in (("title", 200), ("message", 5000)):
            if key not in source and item:
                continue
            value = source.get(key)
            if not isinstance(value, str) or not 1 <= len(value.strip()) <= limit:
                msg = f"{key.title()} cannot exceed {limit} characters" if isinstance(value, str) and value.strip() else (
                    key.title() + (" cannot be empty" if item else " is required"))
                raise ApiError(400, f"Validation error: {key}: {msg}", errors=[{"path": [key], "message": msg}])
            body[key] = value.strip()
    if item:
        row = await find(c, item)
        params.update(id="eq." + row["id"], organization_id="eq." + c.org)
    else:
        expiry = datetime.fromisoformat(stamp) + timedelta(days=7)
        body.update(organization_id=c.org, created_by=c.uid, created_at=stamp,
                    expires_at=expiry.isoformat(timespec="milliseconds").replace("+00:00", "Z"))
    rows = await c.db.query("announcements", params, method, body)
    if not rows:
        raise ApiError(404, "Announcement not found")
    await announcement_audit(c, action, rows[0]["id"])
    response = {"status": "success", "message": f"Announcement {action}d successfully"}
    if method != "DELETE":
        response["data"] = rows[0]
    return response


@router.post("/announcements", status_code=201)
async def create(request: Request, c: Context = Depends(context)):
    return await save(request, c)


@router.api_route("/announcements/{item}", methods=["PATCH", "DELETE"])
async def change(item: str, request: Request, c: Context = Depends(context)):
    return await save(request, c, item)


async def read_books(c):
    import json
    filename = c.org + ".json"
    headers = {"apikey": c.db.service, "Authorization": "Bearer " + c.db.service}
    try:
        result = await c.db.client.get("/storage/v1/object/songbooks/" + filename, headers=headers)
        result.raise_for_status()
        books = result.json()
        if isinstance(books, list):
            return books
    except (httpx.HTTPError, ValueError):
        pass
    try:
        text = await asyncio.to_thread((ROOT / "storage" / "songbooks" / filename).read_text, encoding="utf8")
        books = json.loads(text)
        return books if isinstance(books, list) else []
    except (ValueError, OSError):
        return []


@router.get("/songbooks")
async def books(request: Request, c: Context = Depends(context)):
    return synced(request, c, [{k: v for k, v in book.items() if k != "songs"} for book in await read_books(c)])


@router.get("/songbooks/{book_id}")
async def book(book_id: str, c: Context = Depends(context)):
    for entry in await read_books(c):
        if entry["id"] == book_id:
            return success(entry)
    raise ApiError(404, "Songbook not found")



async def announcement_audit(c, action, item):
    try:
        await c.db.query("audit_logs", {}, "POST", {
            "organization_id": c.org, "user_id": c.uid, "action": "announcement." + action + "d",
            "entity_type": "announcement", "entity_id": item})
    except (ApiError, httpx.HTTPError):
        logging.warning("Announcement audit write failed")
