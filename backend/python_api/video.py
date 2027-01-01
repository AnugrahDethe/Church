"""LiveKit-backed meeting modes, including the development Wi-Fi relay."""
import ipaddress
import json
import os
import re
import time
from datetime import datetime, timedelta, timezone
from uuid import uuid4

import psutil
from fastapi import APIRouter, Depends, Request
from fastapi.responses import FileResponse, JSONResponse, Response
from livekit import api

from .church import announcement_audit, find
from .core import ROOT, ApiError, Context, now, uuid_value
from .meetings import PREFIX, NO_CACHE, member, shell

router = APIRouter()
LARGE = os.getenv("MEETING_PROVIDER") == "sfu"
URL = os.getenv("LIVEKIT_URL", "")
LOCAL = not LARGE and os.getenv("APP_ENV", os.getenv("NODE_ENV")) == "development" and URL == "ws://127.0.0.1:7880"
KEY = os.getenv("LIVEKIT_API_KEY")
SECRET = os.getenv("LIVEKIT_API_SECRET")


def wifi():
    if LOCAL:
        try:
            config = json.loads((ROOT / ".local-video" / "iphone.json").read_text())
            if config["pid"] > 0 and psutil.pid_exists(config["pid"]):
                for interfaces in psutil.net_if_addrs().values():
                    for addr in interfaces:
                        if addr.address == config["ip"] and addr.netmask:
                            return ipaddress.IPv4Interface(f"{addr.address}/{addr.netmask}")
        except (ValueError, TypeError, KeyError, OSError):
            return None


def service(request):
    peer = request.client.host
    network = wifi()
    desktop = peer in ("127.0.0.1", "::1")
    if LOCAL and not desktop:
        if not network or str(network.ip) != request.scope["server"][0] or ipaddress.ip_address(peer) not in network.network:
            raise ApiError(403, "Start the iPhone meeting server on the same private Wi-Fi first.")
    if not KEY or not SECRET or not (LOCAL or URL.startswith("wss://")):
        raise ApiError(503, "In-app meetings are not configured on this server yet.")
    host = "127.0.0.1" if desktop else (str(network.ip) if network else "")
    client = f"ws://{host}:7890" if network else URL
    endpoint = "http://127.0.0.1:7890" if network else URL.replace("ws", "http", 1)
    return api.LiveKitAPI(endpoint, KEY, SECRET), client


def session(c, url, item, title, host):
    grant = api.VideoGrants(room_join=True, room=f"faithly-{c.org}-{item}", can_publish=True, can_subscribe=True)
    token = (api.AccessToken(KEY, SECRET).with_identity(c.uid).with_name(c.display)
             .with_ttl(timedelta(minutes=5)).with_grants(grant).to_jwt())
    result = dict(id=item, title=title, host=host, serverUrl=url, token=token)
    if LARGE:
        result["provider"] = "sfu"
    return result


@router.get(PREFIX + "/status")
async def status(request: Request, c: Context = Depends(member)):
    payload = dict(localOnly=LOCAL, wifi=bool(wifi()), rooms=[])
    if LARGE:
        payload["provider"] = "sfu"
    if request.query_params.get("rooms") == "1":
        server, _ = service(request)
        async with server:
            rooms = (await server.room.list_rooms(api.ListRoomsRequest())).rooms
        prefix = f"faithly-{c.org}-"
        for room in rooms:
            if not room.name.startswith(prefix):
                continue
            try:
                item = uuid_value(room.name[len(prefix):])
                meta = json.loads(room.metadata)
                if isinstance(meta["title"], str) and isinstance(meta["startedAt"], (int, float)):
                    payload["rooms"].append(dict(id=item, title=meta["title"], startedAt=meta["startedAt"],
                                                 participants=room.num_participants))
            except (KeyError, TypeError, ValueError, ApiError):
                continue
    return JSONResponse(payload, headers=NO_CACHE)


@router.post(PREFIX)
async def start(request: Request, c: Context = Depends(member)):
    if c.role.get("name", "").upper() not in {"SECRETARY", "WORSHIP_ADMIN"}:
        c.permit("announcements.create")
    title = (await request.json()).get("title")
    if not isinstance(title, str) or not 1 <= len(title.strip()) <= 120:
        raise ApiError(400, "Validation error: title: Invalid meeting title")
    title = title.strip()
    item = str(uuid4())
    name = f"faithly-{c.org}-{item}"
    metadata = json.dumps(dict(title=title, created_by=c.uid, startedAt=int(time.time()*1000)))
    server, url = service(request)
    async with server:
        data = session(c, url, item, title, True)
        await server.room.create_room(api.CreateRoomRequest(name=name, empty_timeout=600,
            departure_timeout=300, max_participants=150 if LARGE else 0, metadata=metadata))
        if not LOCAL:
            stamp = now()
            expiry = datetime.fromisoformat(stamp) + timedelta(days=7)
            try:
                await c.db.query("announcements", {}, "POST", dict(
                    id=item, organization_id=c.org, title=title, created_by=c.uid, created_at=stamp, updated_at=stamp,
                    message="Join in MyChurchly · Meeting code: " + item, expires_at=expiry.isoformat()))
            except Exception:
                await server.room.delete_room(api.DeleteRoomRequest(room=name))
                raise
            await announcement_audit(c, "create", item)
    return JSONResponse({"data": data}, 201, headers=NO_CACHE)


@router.post(PREFIX + "/{item}/join")
@router.post(PREFIX + "/{item}/end")
async def manage(item: str, request: Request, c: Context = Depends(member)):
    item = uuid_value(item)
    ending = request.url.path.rstrip("/").endswith("/end")
    name = f"faithly-{c.org}-{item}"
    server, url = service(request)
    async with server:
        rooms = (await server.room.list_rooms(api.ListRoomsRequest(names=[name]))).rooms
        room = next((r for r in rooms if r.name == name), None)
        if LOCAL:
            if room is None:
                raise ApiError(404, "This local meeting has ended.")
            info = json.loads(room.metadata)
        else:
            info = await find(c, item)
            valid = {f"Join in {brand} · Meeting code: {item}" for brand in ("MyChurchly", "Faithly")}
            if info["message"] not in valid or (not LARGE and datetime.fromisoformat(info["expires_at"]) <= datetime.now(timezone.utc)):
                raise ApiError(404, "This meeting invitation is no longer available.")
        host = info["created_by"] == c.uid
        if ending:
            if not host:
                raise ApiError(403, "Only the meeting host can end this meeting.")
            if room:
                await server.room.delete_room(api.DeleteRoomRequest(room=name))
            if not LOCAL:
                await c.db.query("announcements", {"id": "eq." + item, "organization_id": "eq." + c.org}, "DELETE")
                await announcement_audit(c, "delete", item)
            return Response(status_code=204)
        if not room:
            raise ApiError(404, "This meeting has ended.")
        return JSONResponse({"data": session(c, url, item, info["title"], host)}, headers=NO_CACHE)


@router.get("/faithly/room/large.html")
async def page(request: Request):
    if not LARGE or not re.fullmatch(r"wss://[a-zA-Z0-9.-]+(:[0-9]{1,5})?/?", URL):
        return Response(status_code=503)
    base = await shell(request)
    if base.status_code != 200:
        return base
    body = base.body.decode().replace('<script src="room.js"></script>',
        f'<script src="client.js"></script><script src="large.js" data-server="{URL}"></script>')
    policy = base.headers["content-security-policy"] + " " + URL.rstrip("/") + " " + URL.rstrip("/").replace("wss:", "https:")
    return Response(body, media_type="text/html", headers={**NO_CACHE, "Content-Security-Policy": policy})


@router.get("/faithly/room/client.js")
@router.get("/faithly/room/large.js")
async def js(request: Request):
    if request.url.path.endswith("large.js"):
        return FileResponse(ROOT / "meeting" / "large.js")
    return FileResponse(ROOT / "meeting" / "livekit-client.umd.js")

