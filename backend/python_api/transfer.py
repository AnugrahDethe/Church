"""Opt-in list synchronization. Only bounded, short-lived fingerprints stay on the server."""
import hashlib
import json
import logging
import secrets
import time
from collections import OrderedDict

from fastapi.responses import JSONResponse, Response
from starlette.middleware.gzip import GZipMiddleware

from .core import API, success

versions = OrderedDict()
MAX_ROWS = 4000
MAX_VERSIONS = 96
TTL = 300
log = logging.getLogger("uvicorn.error")


def synced(request, c, rows, **extra):
    # Always run after membership, permissions, filters and visibility checks.
    previous = request.headers.get("x-list-version")
    if not previous or len(rows) > MAX_ROWS:
        return success(rows, **extra)
    now = time.monotonic()
    while versions and next(iter(versions.values()))[0] < now:
        versions.popitem(last=False)
    scope = (c.org, c.uid, request.url.path)
    hashes = tuple(hashlib.sha256(json.dumps(row, sort_keys=True, separators=(",", ":")).encode()).digest()
                   for row in rows)
    headers = {"Cache-Control": "private, no-store", "Vary": "X-List-Version"}
    old = versions.get(previous)
    if old and old[1] == scope and old[2] == hashes:
        headers["X-List-Version"] = previous
        return Response(status_code=204, headers=headers)
    token = secrets.token_hex(16)
    versions[token] = (now + TTL, scope, hashes)
    if len(versions) > MAX_VERSIONS:
        versions.popitem(last=False)
    headers["X-List-Version"] = token
    if old and old[1] == scope:
        # Indices reuse old rows in the new order. Omitted indices are deletions.
        indices = {digest: i for i, digest in enumerate(old[2])}
        rows = [indices.get(digest, row) for digest, row in zip(hashes, rows)]
        headers["X-List-Delta"] = "1"
    return JSONResponse(success(rows, **extra), headers=headers)


class TransferMiddleware:
    """Compress large reads and log aggregate HTTP body bytes without URLs or credentials."""
    def __init__(self, app):
        self.app = app
        self.compressed = GZipMiddleware(app, minimum_size=1024, compresslevel=4)
        self.start = time.monotonic()
        self.count = self.size = self.unchanged = 0

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        path = scope["path"]
        compress = scope["method"] == "GET" and (
            (path.startswith(API + "/") and "/auth/" not in path and "/reset" not in path
             and "/export/" not in path and "/receipt-image/" not in path and "/meetings" not in path)
            or path.startswith("/faithly/room/") and path.endswith(".js"))

        async def measure(event):
            if event["type"] == "http.response.body":
                self.size += len(event.get("body", b""))
                if not event.get("more_body"):
                    self.count += 1
                    if time.monotonic() - self.start >= 300:
                        log.info("HTTP sent bytes=%d responses=%d unchanged_lists=%d",
                                 self.size, self.count, self.unchanged)
                        self.start = time.monotonic()
                        self.count = self.size = self.unchanged = 0
            elif event["type"] == "http.response.start" and event["status"] == 204:
                self.unchanged += int(any(k == b"x-list-version" for k, _ in event["headers"]))
            await send(event)

        await (self.compressed if compress else self.app)(scope, receive, measure)

