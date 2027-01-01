"""Owner-only reset of the reviewed church ledger and its receipt images."""
import asyncio
import base64
import hashlib
import json
import re
import time
from decimal import Decimal
from uuid import uuid4

from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse

from .core import API, ApiError, Context, context, uuid_value
from .ledger import OFFER, DEBIT, serial
from .storage import BUCKET, local_files, storage, versions

router = APIRouter(prefix=API + "/accounts/reset")
previews = {}
TTL = 300


async def owner(c):
    rows = await c.db.query("organizations", {"select": "id", "owner_id": "eq." + c.uid, "id": "eq." + c.org})
    if len(rows) != 1:
        raise ApiError(403, "OWNER_REQUIRED")


async def fresh_password(c, request):
    header = request.headers.get("authorization", "")
    if header.startswith("Bearer "):
        token = header[7:]
        verified = await c.db.verify(token)
        if verified["id"] == c.uid:
            try:
                part = token.split(".")[1]
                claims = json.loads(base64.urlsafe_b64decode(part + "=" * (-len(part) % 4)))
                now = time.time()
                if any(a["method"] == "password" and now-TTL <= a["timestamp"] <= now+30 for a in claims["amr"]):
                    return
            except (ValueError, KeyError, IndexError, TypeError):
                pass
    raise ApiError(403, "CONFIRMATION_REQUIRED")


async def entries(c, table):
    field = "amount,debit_reference" if table == DEBIT else "total_amount"
    params = {"select": "id,updated_at," + field, "order": "id.asc", "limit": 500, "organization_id": "eq." + c.org}
    rows = []
    while True:
        page = await c.db.query(table, params)
        if not page:
            return rows
        rows.extend(page)
        params["id"] = "gt." + uuid_value(rows[-1]["id"])


async def snapshot(c):
    credits, debits = await asyncio.gather(entries(c, OFFER), entries(c, DEBIT))
    bucket = await storage(c.db, "GET", "bucket/" + BUCKET)
    remote = {}
    if bucket.status_code != 404 and not (bucket.status_code == 400 and str(bucket.json().get("statusCode")) == "404"):
        bucket.raise_for_status()
        for key, version in (await versions(c.db, c.org, strict=True)).items():
            if re.fullmatch(r"[a-fA-F0-9]{8}-(?:[a-fA-F0-9]{4}-){3}[a-fA-F0-9]{12}", key):
                remote[key] = version
    owners = {key: key for key in remote}
    for row in debits:
        key = uuid_value(row["id"])
        owners[key] = key
        ref = row.get("debit_reference") or ""
        if re.fullmatch(r"DEB-\d{8}-\d+", ref):
            owners[ref] = key
    files = {}
    receipts = set(remote)
    for key, uid in owners.items():
        for file in local_files(key):
            files[file] = file.stat().st_mtime_ns
            receipts.add(uid)
    version = hashlib.sha256(json.dumps([credits, debits, remote, {p.name: v for p, v in files.items()}],
                                        sort_keys=True).encode()).hexdigest()
    counts = dict(credits=len(credits), debits=len(debits), receipts=len(receipts))
    return version, counts, credits, debits, remote, files


@router.get("")
async def preview(c: Context = Depends(context)):
    await owner(c)
    version, counts, credits, debits, _, _ = await snapshot(c)
    for key, value in list(previews.items()):
        if value[2] <= time.monotonic():
            previews.pop(key)
    token = str(uuid4())
    previews[c.org, c.uid] = (token, version, time.monotonic()+TTL)
    inflow = sum(Decimal(str(r["total_amount"])) for r in credits)
    outflow = sum(Decimal(str(r["amount"])) for r in debits)
    return JSONResponse(dict(church=c.org, token=token, inflow=f"{inflow:.2f}", outflow=f"{outflow:.2f}",
                             **counts), headers={"Cache-Control": "no-store"})


@router.post("")
async def reset(request: Request, c: Context = Depends(context)):
    body = await request.json()
    if body.get("confirmation") != "DELETE_WITH_RECEIPTS":
        raise ApiError(400, "CONFIRMATION_REQUIRED")
    key = c.org, c.uid
    async with serial:
        saved = previews.get(key)
        if not saved or saved[0] != body.get("token") or saved[2] <= time.monotonic():
            raise ApiError(409, "FINANCE_CHANGED")
        await fresh_password(c, request)
        await owner(c)
        version, counts, credits, debits, remote, files = await snapshot(c)
        if saved[1] != version or previews.get(key) != saved or time.monotonic() >= saved[2]:
            raise ApiError(409, "FINANCE_CHANGED")
        previews.pop(key)
        await c.db.query("audit_logs", {}, "POST", dict(organization_id=c.org, user_id=c.uid,
                         action="finance.reset_requested", entity_type="organization", metadata=counts))
        try:
            paths = [c.org + "/" + name for name in remote]
            for i in range(0, len(paths), 100):
                result = await storage(c.db, "DELETE", "object/" + BUCKET, json={"prefixes": paths[i:i+100]})
                result.raise_for_status()
            if remote and set(remote).intersection(await versions(c.db, c.org, strict=True)):
                raise RuntimeError("Incomplete receipt removal")
            for path, stamp in files.items():
                if path.is_symlink() or path.stat().st_mtime_ns != stamp:
                    raise RuntimeError("Receipt changed")
                path.unlink()
            for table, entries_to_remove in [(OFFER, credits), (DEBIT, debits)]:
                for i in range(0, len(entries_to_remove), 75):
                    ids = [uuid_value(r["id"]) for r in entries_to_remove[i:i+75]]
                    removed = await c.db.query(table, {"select": "id", "organization_id": "eq." + c.org,
                                                       "id": "in.(" + ",".join(ids) + ")"}, "DELETE")
                    if set(ids) != {r["id"] for r in removed}:
                        raise RuntimeError("Incomplete reset")
        except Exception:
            return JSONResponse({"message": "CHECK_REMAINING"}, 500)
        return dict(church=c.org, **counts)

