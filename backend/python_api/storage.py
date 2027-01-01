"""Private Supabase object storage with the existing signed receipt URL format."""
import base64
import hmac
import logging
import os
import re
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, Request
from fastapi.responses import PlainTextResponse, RedirectResponse, Response

from .core import API, ROOT, ApiError, uuid_value

router = APIRouter(prefix=API)
BUCKET = "debit-receipts"
DIRECTORY = ROOT / "storage" / "receipts"


async def storage(db, method, path, **kwargs):
    headers = kwargs.pop("headers", {})
    headers.update(apikey=db.service, Authorization="Bearer " + db.service)
    return await db.client.request(method, "/storage/v1/" + path, headers=headers, **kwargs)


async def put(db, bucket, key, content, mime):
    info = await storage(db, "GET", "bucket/" + bucket)
    if info.status_code == 404 or (info.status_code == 400 and info.json().get("statusCode") == "404"):
        result = await storage(db, "POST", "bucket", json={"id": bucket, "name": bucket, "public": False})
        if not result.is_success:
            result.raise_for_status()
    else:
        info.raise_for_status()
        if info.json().get("public"):
            raise ApiError(500, "Storage bucket must be private")
    result = await storage(db, "POST", f"object/{bucket}/{key}", content=content,
                           headers={"Content-Type": mime, "x-upsert": "true"})
    result.raise_for_status()


async def versions(db, org, search=None, strict=False):
    files = {}
    offset = 0
    try:
        while True:
            body = dict(prefix=org, limit=100, offset=offset, sortBy=dict(column="name", order="asc"))
            if search:
                body["search"] = search
            result = await storage(db, "POST", "object/list/" + BUCKET, json=body)
            result.raise_for_status()
            batch = result.json()
            for file in batch:
                if file.get("id") and file.get("updated_at"):
                    files[file["name"]] = file["updated_at"]
            if search or len(batch) < 100:
                break
            offset += 100
    except (httpx.HTTPError, ValueError):
        if strict:
            raise
        logging.warning("Receipt index unavailable")
    return files


def local_files(key):
    if not re.fullmatch(r"[A-Za-z0-9_-]+", key):
        return []
    return [p for ext in ("png", "jpg", "jpeg") if (p := DIRECTORY / f"{key}.{ext}").is_file()
            and not p.is_symlink()]


async def save_receipt(c, key, data):
    key = uuid_value(key)
    prefix, _, raw = data.rpartition(",")
    extension = "jpeg" if re.fullmatch("data:image/jpe?g;base64", prefix, re.I) else "png"
    try:
        content = base64.b64decode(raw)
    except ValueError:
        return False
    if not content:
        return False
    saved = False
    try:
        DIRECTORY.mkdir(parents=True, exist_ok=True)
        out = DIRECTORY / f"{key}.{extension}"
        out.write_bytes(content)
        saved = True
        for old in local_files(key):
            if old != out:
                old.unlink()
    except OSError:
        logging.warning("Local receipt storage unavailable")
    try:
        await put(c.db, BUCKET, c.org + "/" + key, content, "image/" + extension)
        saved = True
    except (httpx.HTTPError, ApiError):
        logging.warning("Remote receipt storage unavailable")
    return saved


def signature(db, reference, payload):
    key = os.getenv("RECEIPT_LINK_SECRET") or db.service
    signed = hmac.digest(key.encode(), f"receipt-v1:{reference}:".encode() + payload, "sha256")
    return base64.urlsafe_b64encode(signed).decode().rstrip("=")


def link(c, origin, row, index):
    ref = row["debit_reference"]
    key = row["id"]
    params = {}
    if key in index:
        params = dict(org=c.org, id=key, v=index[key])
        payload = f"{c.org}/{key}/{index[key]}".encode()
    else:
        files = local_files(key)
        if files:
            ref = key
        else:
            files = local_files(ref)
        if not files:
            return ""
        payload = files[0].read_bytes()
    sig = signature(c.db, ref, payload)
    return origin.rstrip("/") + API + "/debits/receipt-image/" + ref + "?" + urlencode(dict(sig=sig, **params))


@router.get("/debits/receipt-image/{reference}")
async def download(reference: str, request: Request):
    q = request.query_params
    db = request.app.state.db
    failure = PlainTextResponse("Receipt image not found", 404)
    sig = q.get("sig", "")
    if not re.fullmatch(r"[A-Za-z0-9_-]{43}", sig) or not re.fullmatch(r"[A-Za-z0-9_-]+", reference):
        return failure
    if "id" in q:
        org, key, version = q.get("org", ""), q["id"], q.get("v", "")
        payload = f"{org}/{key}/{version}".encode()
        if not hmac.compare_digest(sig, signature(db, reference, payload)):
            return failure
        path = f"{BUCKET}/{uuid_value(org)}/{uuid_value(key)}"
        if (await versions(db, org, key)).get(key) != version:
            return failure
        # Forward only a short-lived object URL, never the privileged storage headers.
        if db.client.base_url.scheme == "https":
            try:
                signed = await storage(db, "POST", "object/sign/" + path, json={"expiresIn": 60})
                signed.raise_for_status()
                relative = signed.json().get("signedURL", "")
                if relative.startswith("/object/sign/" + path + "?token="):
                    target = db.client.base_url.join("/storage/v1" + relative)
                    return RedirectResponse(str(target.copy_add_param("download", "")), status_code=302,
                                            headers={"Cache-Control": "private, no-store",
                                                     "Referrer-Policy": "no-referrer"})
            except (httpx.HTTPError, ValueError, AttributeError):
                pass
        result = await storage(db, "GET", "object/" + path)
        if not result.is_success or (await versions(db, org, key)).get(key) != version:
            return failure
        data = result.content
        ext = "jpeg" if result.headers.get("content-type") == "image/jpeg" else "png"
    else:
        files = local_files(reference)
        if not files:
            return failure
        data = files[0].read_bytes()
        if not hmac.compare_digest(sig, signature(db, reference, data)):
            return failure
        ext = files[0].suffix[1:]
    return Response(data, media_type="image/jpeg" if ext == "jpg" else "image/" + ext, headers={
        "Content-Disposition": f'attachment; filename="{reference}.{ext}"', "Cache-Control": "private, no-store"})

