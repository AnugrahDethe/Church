import json
import os
import secrets
import time
from contextlib import asynccontextmanager
from pathlib import Path

import httpx
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse, JSONResponse, Response

from . import exports, ledger, reset, storage
from . import bible, church, songbooks, meetings, members, onboarding, prayers, reports
from .transfer import TransferMiddleware
from .core import API, ApiError, Database, bootstrap, now

TEMPLATE = Path(__file__).with_name("verified.html").read_text(encoding="utf8")


@asynccontextmanager
async def lifespan(app):
    async with httpx.AsyncClient(base_url=os.environ["SUPABASE_URL"], timeout=30) as client:
        app.state.db = Database(client, os.environ["SUPABASE_ANON_KEY"], os.environ["SUPABASE_SERVICE_ROLE_KEY"])
        yield


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None, redirect_slashes=False)
app.add_middleware(TransferMiddleware)
app.add_middleware(CORSMiddleware, allow_origin_regex=".*", allow_credentials=True,
                   allow_methods=["GET", "HEAD", "PUT", "PATCH", "POST", "DELETE", "OPTIONS"],
                   allow_headers=["Content-Type", "Authorization", "x-organization-id", "Accept", "Origin", "X-Requested-With", "X-List-Version"],
                   expose_headers=["Content-Disposition", "Content-Type", "X-List-Version", "X-List-Delta"])
limits = {}
window = int(os.getenv("RATE_LIMIT_WINDOW_MS", "900000")) / 1000
maximum = int(os.getenv("RATE_LIMIT_MAX", "100"))


@app.middleware("http")
async def policy(request: Request, call_next):
    path = request.url.path
    if path != "/" and path.endswith("/"):
        request.scope["path"] = path[:-1]
    if os.getenv("APP_ENV", os.getenv("NODE_ENV", "development")) != "development" and (
        path.startswith(API + "/") or (path.startswith("/auth/verified") and request.method == "POST")
    ):
        meeting = path.startswith(API + "/announcements/meetings")
        key = (request.client.host if request.client else "", meeting)
        current = time.monotonic()
        if len(limits) > 1024:
            for expired in [k for k, (until, _) in limits.items() if until <= current]:
                del limits[expired]
        until, count = limits.get(key, (0, 0))
        if current >= until:
            until, count = current + (60 if meeting else window), 0
        if count >= (1500 if meeting else maximum):
            return JSONResponse({"status": "error", "message": "Too many requests from this IP, please try again later."}, 429)
        limits[key] = (until, count + 1)
    if request.headers.get("content-type", "").split(";")[0].strip().lower() == "application/json":
        limit = 25 * 1024 * 1024
        size = request.headers.get("content-length", "")
        if size.isdigit() and int(size) > limit:
            return JSONResponse({"status": "error", "message": "Request too large"}, 413)
        data = bytearray()
        async for chunk in request.stream():
            if len(data) + len(chunk) > limit:
                return JSONResponse({"status": "error", "message": "Request too large"}, 413)
            data.extend(chunk)
        request._body = bytes(data)
        try:
            if data and not isinstance(json.loads(data), dict):
                raise ValueError()
        except (ValueError, RecursionError):
            return JSONResponse({"status": "error", "message": "Invalid JSON body"}, 400)
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
    response.headers.setdefault("Referrer-Policy", "no-referrer")
    return response


@app.exception_handler(json.JSONDecodeError)
async def invalid_json(request, exc):
    return JSONResponse({"status": "error", "message": "Invalid JSON body"}, 400)


@app.exception_handler(ApiError)
async def error(request, exc):
    return JSONResponse(exc.body, exc.status)


@app.exception_handler(httpx.HTTPError)
async def network_error(request, exc):
    return JSONResponse({"status": "error", "message": "Service unavailable"}, 503)


@app.get("/health")
async def health():
    return {"success": True, "status": "ok", "message": "Server is healthy", "timestamp": now()}


@app.get("/auth/verified")
async def confirmation():
    nonce = secrets.token_urlsafe(24)
    return HTMLResponse(TEMPLATE.replace("__NONCE__", nonce), headers={
        "Cache-Control": "no-store",
        "Content-Security-Policy": f"default-src 'none'; style-src 'nonce-{nonce}'; script-src 'nonce-{nonce}'; "
                                   "connect-src 'self'; base-uri 'none'; frame-ancestors 'none'"})


@app.post("/auth/verified/password")
async def set_password(request: Request):
    # Use only the user's access token. Never authorize a change with the service key.
    header = request.headers.get("authorization", "")
    if not header.startswith("Bearer ") or not header[7:].strip():
        return Response(status_code=401)
    body = await request.json()
    password = body.get("password") if isinstance(body, dict) else None
    if not isinstance(password, str) or len(password) < 6:
        return Response(status_code=400)
    db = request.app.state.db
    headers = {"apikey": db.anon, "Authorization": header}
    result = await db.client.put("/auth/v1/user", headers=headers, json={"password": password})
    if not result.is_success:
        if result.status_code in (400, 422):
            code = result.json().get("code")
            if code in ("weak_password", "same_password"):
                return JSONResponse({"code": code}, 422)
        return Response(status_code=result.status_code if result.status_code in (401, 403, 429) else 502)
    try:
        await db.client.post("/auth/v1/logout?scope=global", headers=headers)
    except httpx.HTTPError:
        pass  # The password was already saved.
    return Response(status_code=204)


@app.post("/auth/verified")
async def check(request: Request):
    header = request.headers.get("authorization", "")
    try:
        user = await request.app.state.db.verify(header[7:] if header.lower().startswith("bearer ") else "")
        status = 204 if user.get("email_confirmed_at") else 403
    except ApiError as exc:
        status = exc.status
    except httpx.HTTPError:
        status = 503
    return Response(status_code=status, headers={"Cache-Control": "no-store"})


app.add_api_route(API + "/auth/session-bootstrap", bootstrap, methods=["GET"])
app.add_exception_handler(bible.BibleError, bible.bible_error)
app.include_router(bible.router)
app.include_router(onboarding.router)
app.include_router(reports.router)
app.include_router(members.router)
app.include_router(prayers.router)
app.include_router(storage.router)
app.include_router(exports.router)
app.include_router(ledger.router)
app.include_router(reset.router)
app.include_router(songbooks.router)
if meetings.MESH:
    app.include_router(meetings.router)
else:
    from . import video
    app.include_router(video.router)
    app.add_api_route("/faithly/room", meetings.shell, methods=["GET"])
    app.add_api_route("/faithly/room/room.js", meetings.shell, methods=["GET"])
app.include_router(church.router)


@app.exception_handler(404)
async def not_found(request, exc):
    url = request.url.path + (("?" + request.url.query) if request.url.query else "")
    return JSONResponse({"status": "error", "message": f"Can't find {url} on this server!"}, 404)
