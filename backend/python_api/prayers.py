"""Prayer request visibility and lifecycle."""
import logging

import httpx
from fastapi import APIRouter, Depends, Request

from .transfer import synced
from .core import API, ApiError, Context, context, now, success, uuid_value

router = APIRouter(prefix=API + "/prayer-requests")
FIELDS = "*,profiles:user_id(id,full_name,avatar_url)"
ELEVATED = {"CHURCH_OWNER", "ADMIN", "OWNER", "ADMINISTRATOR", "PASTOR", "PRAYER_TEAM", "SECRETARY"}
VISIBILITY = ("PRIVATE", "PRAYER_TEAM", "CHURCH")
STATUSES = ("ACTIVE", "ANSWERED", "ARCHIVED")


def elevated(c):
    return c.role.get("name", "").upper() in ELEVATED


def validate_enum(value, key, allowed):
    if value not in allowed:
        message = "Expected one of " + ", ".join(allowed)
        raise ApiError(400, f"Validation error: {key}: {message}", errors=[
            {"path": [key], "message": message, "code": "invalid_enum_value", "options": allowed}])


async def fields(request, creating):
    try:
        body = await request.json()
    except ValueError:
        body = None
    if not isinstance(body, dict):
        raise ApiError(400, "Invalid request body")
    result = {}
    for key, limit in (("title", 200), ("request", 5000)):
        if key not in body and not creating:
            continue
        value = body.get(key)
        if not isinstance(value, str) or not 1 <= len(value.strip()) <= limit:
            label = "Title" if key == "title" else "Prayer request message"
            msg = f"{label} cannot exceed {limit} characters" if isinstance(value, str) and value.strip() else (
                label + (" is required" if creating else " cannot be empty"))
            raise ApiError(400, f"Validation error: {key}: {msg}", errors=[{"path": [key], "message": msg}])
        result[key] = value.strip()
    if "visibility" in body or creating:
        result["visibility"] = body.get("visibility", "PRAYER_TEAM")
        validate_enum(result["visibility"], "visibility", VISIBILITY)
    return result


@router.get("")
async def listing(request: Request, c: Context = Depends(context)):
    query = request.query_params
    tab = query.get("tab", "all")
    validate_enum(tab, "tab", ("my", "church", "active", "answered", "archived", "all"))
    params = {"select": FIELDS, "organization_id": "eq." + c.org, "order": "created_at.desc"}
    if tab == "my":
        params["user_id"] = "eq." + c.uid
    if tab == "church":
        params["visibility"] = "eq.CHURCH"
    if "visibility" in query:
        validate_enum(query["visibility"], "visibility", VISIBILITY)
        if tab == "church" and query["visibility"] != "CHURCH":
            return success([], results=0)
        params["visibility"] = "eq." + query["visibility"]
    if "status" in query or tab.upper() in STATUSES:
        status = query.get("status", tab.upper())
        validate_enum(status, "status", STATUSES)
        params["status"] = "eq." + status
    search = query.get("search", "").strip()
    if search:
        import json
        pattern = json.dumps("%" + search + "%", ensure_ascii=False)
        params["or"] = f"(title.ilike.{pattern},request.ilike.{pattern})"
    rows = await c.db.query("prayer_requests", params)
    if not elevated(c):
        rows = [r for r in rows if r["user_id"] == c.uid or r["visibility"] == "CHURCH"]
    return synced(request, c, rows, results=len(rows))


async def find(c, item):
    rows = await c.db.query("prayer_requests", {"select": FIELDS, "id": "eq." + uuid_value(item)})
    if not rows:
        raise ApiError(404, "Prayer request not found")
    row = rows[0]
    if row["organization_id"] != c.org:
        raise ApiError(403, "Access denied: Prayer request belongs to another organization")
    if not elevated(c) and row["user_id"] != c.uid and row["visibility"] != "CHURCH":
        raise ApiError(403, "Access denied: Confidential prayer request")
    return row


@router.get("/{item}")
async def detail(item: str, c: Context = Depends(context)):
    return success(await find(c, item))


async def save(c, action, message, body=None, item=None):
    params = {"select": FIELDS}
    method = "POST"
    if item:
        if action == "archived" and not elevated(c):
            raise ApiError(403, "Only authorized admins or prayer team members can archive prayer requests")
        row = await find(c, item)
        if not elevated(c) and row["user_id"] != c.uid:
            verb = {"updated": "edit", "answered": "mark", "deleted": "delete"}[action]
            suffix = " as answered" if action == "answered" else ""
            raise ApiError(403, f"You can only {verb} your own prayer request{suffix}")
        params.update(id="eq." + row["id"], organization_id="eq." + c.org)
        method = "DELETE" if action == "deleted" else "PATCH"
    rows = await c.db.query("prayer_requests", params, method, body)
    if len(rows) != 1:
        raise ApiError(404, "Prayer request not found")
    try:
        await c.db.query("audit_logs", {}, "POST", {
            "organization_id": c.org, "user_id": c.uid, "action": "prayer." + action,
            "entity_type": "prayer_request", "entity_id": rows[0]["id"]})
    except (ApiError, httpx.HTTPError):
        logging.warning("Prayer audit write failed")
    if action == "deleted":
        return {"status": "success", "message": message}
    return success(rows[0], message=message)


@router.post("", status_code=201)
async def create(request: Request, c: Context = Depends(context)):
    stamp = now()
    data = await fields(request, True)
    data.update(organization_id=c.org, user_id=c.uid, status="ACTIVE", created_at=stamp, updated_at=stamp)
    return await save(c, "created", "Prayer request submitted successfully", data)


@router.patch("/{item}")
async def update(item: str, request: Request, c: Context = Depends(context)):
    data = await fields(request, False)
    return await save(c, "updated", "Prayer request updated successfully", dict(data, updated_at=now()), item)


@router.post("/{item}/answered")
async def answered(item: str, c: Context = Depends(context)):
    stamp = now()
    return await save(c, "answered", "Prayer request marked as answered",
                      dict(status="ANSWERED", answered_at=stamp, answered_by=c.uid, updated_at=stamp), item)


@router.post("/{item}/archive")
async def archive(item: str, c: Context = Depends(context)):
    return await save(c, "archived", "Prayer request archived successfully",
                      dict(status="ARCHIVED", updated_at=now()), item)


@router.delete("/{item}")
async def delete(item: str, c: Context = Depends(context)):
    return await save(c, "deleted", "Prayer request deleted successfully", item=item)

