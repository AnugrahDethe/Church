"""WebRTC signaling. Run one worker, just as for the in-memory Node rooms."""
import asyncio
import base64
import hmac
import json
import math
import os
import re
import time
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from uuid import uuid4

from fastapi import APIRouter, Depends, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import JSONResponse, Response

from .church import find, announcement_audit
from .core import API, ROOT, ApiError, Context, context, now, uuid_value

provider = os.getenv("MEETING_PROVIDER")
MESH = provider == "webrtc" if provider else not os.getenv("LIVEKIT_URL")
router = APIRouter()
PREFIX = API + "/announcements/meetings"
NO_CACHE = {"Cache-Control": "no-store"}


@dataclass
class Room:
    title: str
    id: str
    started: int = field(default_factory=lambda: int(time.time() * 1000))
    peers: dict = field(default_factory=dict)
    passes: dict = field(default_factory=dict)

    def expired(self):
        return not self.peers and time.time() * 1000 - self.started >= 90000


rooms: dict[str, Room] = {}
hits = {}


async def member(c: Context = Depends(context)):
    minute = int(time.time() // 60)
    if hits.get("minute") != minute:
        hits.clear()
        hits["minute"] = minute
        for org, room in list(rooms.items()):
            if room.expired():
                rooms.pop(org)
    hits[c.uid] = hits.get(c.uid, 0) + 1
    if hits[c.uid] > 30:
        raise ApiError(429, "Too many requests, please try again later.")
    return c


def ticket(c, room, host):
    if room.expired():
        raise ApiError(404, "This meeting has ended.")
    if len(room.peers) >= 4 and c.uid not in room.peers:
        raise ApiError(409, "All four seats are taken.")
    token = str(uuid4())
    room.passes = {k: v for k, v in room.passes.items() if v[0] != c.uid and v[2] > time.monotonic()}
    room.passes[token] = (c.uid, c.display, time.monotonic() + 90)
    data = dict(id=room.id, title=room.title, host=host, token=token, provider="webrtc")
    return JSONResponse({"data": data}, status_code=200, headers=NO_CACHE)


@router.get(PREFIX + "/status")
async def status(request: Request, c: Context = Depends(member)):
    data = dict(provider="webrtc", localOnly=False)
    if request.query_params.get("rooms") == "1":
        room = rooms.get(c.org)
        data["rooms"] = [dict(id=room.id, title=room.title, startedAt=room.started,
                              participants=len(room.peers))] if room and room.peers else []
    return JSONResponse(data, headers=NO_CACHE)


@router.post(PREFIX)
async def start(request: Request, c: Context = Depends(member)):
    if c.role.get("name", "").upper() not in {"SECRETARY", "WORSHIP_ADMIN"}:
        c.permit("announcements.create")
    body = await request.json()
    title = body.get("title") if isinstance(body, dict) else None
    if not isinstance(title, str) or not 1 <= len(title.strip()) <= 120:
        raise ApiError(400, "Validation error: title: Invalid meeting title")
    if c.org in rooms and not rooms[c.org].expired():
        raise ApiError(409, "A meeting is already starting or live. Please join it instead.")
    room = rooms[c.org] = Room(title.strip(), str(uuid4()))
    stamp = now()
    expiry = datetime.fromisoformat(stamp) + timedelta(days=7)
    try:
        await c.db.query("announcements", {}, "POST", dict(
            id=room.id, organization_id=c.org, title=room.title,
            message="Join in MyChurchly · Meeting code: " + room.id, created_by=c.uid,
            created_at=stamp, updated_at=stamp, expires_at=expiry.isoformat().replace("+00:00", "Z")))
    except BaseException:
        if rooms.get(c.org) is room:
            rooms.pop(c.org)
        raise
    await announcement_audit(c, "create", room.id)
    response = ticket(c, room, True)
    response.status_code = 201
    return response


async def existing(c, item):
    row = await find(c, item)
    if row["message"] not in {f"Join in {brand} · Meeting code: {item}" for brand in ("MyChurchly", "Faithly")}:
        raise ApiError(404, "This meeting invitation is no longer available.")
    return row["created_by"] == c.uid


@router.post(PREFIX + "/{item}/join")
async def join(item: str, c: Context = Depends(member)):
    host = await existing(c, item)
    room = rooms.get(c.org)
    if not room or room.id != item:
        raise ApiError(404, "This meeting has ended.")
    return ticket(c, room, host)


@router.post(PREFIX + "/{item}/end")
async def end(item: str, c: Context = Depends(member)):
    if not await existing(c, item):
        raise ApiError(403, "Only the meeting host can end this meeting.")
    await c.db.query("announcements", {"id": "eq." + uuid_value(item), "organization_id": "eq." + c.org}, "DELETE")
    await announcement_audit(c, "delete", item)
    room = rooms.get(c.org)
    if room and room.id == item:
        rooms.pop(c.org)
        await asyncio.gather(*(peer.close(4001, "Meeting ended") for peer, _ in room.peers.values()),
                             return_exceptions=True)
    return Response(status_code=204)


def ice_servers():
    urls, secret = os.getenv("MEETING_TURN_URL"), os.getenv("MEETING_TURN_SECRET")
    if not urls or not secret:
        return []
    name = f"{math.ceil(time.time()) + 15000}:{uuid4()}"
    value = hmac.digest(secret.encode(), name.encode(), "sha1")
    return [dict(urls=urls.split(","), username=name, credential=base64.b64encode(value).decode())]


async def notify(room, event, skip):
    await asyncio.gather(*(sock.send_json(event) for sock, _ in room.peers.values() if sock is not skip),
                         return_exceptions=True)


@router.websocket("/faithly/signal")
async def signal(socket: WebSocket):
    await socket.accept()
    registration = None
    try:
        msg = await asyncio.wait_for(socket.receive_json(), 10)
        token = msg.get("token")
        for org, room in rooms.items():
            if token in room.passes:
                uid, name, expiry = room.passes.pop(token)
                break
        else:
            return await socket.close(4003)
        if room.expired() or expiry <= time.monotonic():
            return await socket.close(4003)
        if uid in room.peers:
            return await socket.close(4009)
        if len(room.peers) >= 4:
            return await socket.close(4004)
        people = [dict(id=key, name=value[1]) for key, value in room.peers.items()]
        room.peers[uid] = (socket, name)
        registration = org, room, uid
        await socket.send_json(dict(type="ready", iceServers=ice_servers(), peers=people))
        await notify(room, dict(type="join", id=uid, name=name), socket)
        second, count = 0, 0
        while True:
            raw = await socket.receive_text()
            tick = int(time.monotonic())
            if tick != second:
                second, count = tick, 0
            count += 1
            if count > 100 or len(raw.encode()) > 65536:
                return await socket.close(4008)
            msg = json.loads(raw)
            target = room.peers.get(msg.get("to"))
            if target and target[0] is not socket and msg.get("type") in ("offer", "answer", "candidate"):
                await target[0].send_json({"type": msg["type"], "from": uid, "value": msg.get("value")})
    except WebSocketDisconnect:
        pass
    except TimeoutError:
        await socket.close(4003)
    except (ValueError, TypeError, KeyError, AttributeError):
        await socket.close(4002)
    finally:
        if registration:
            org, room, uid = registration
            room.peers.pop(uid, None)
            if not room.peers and rooms.get(org) is room:
                rooms.pop(org)
            await notify(room, dict(type="leave", id=uid), socket)


@router.get("/faithly/room")
@router.get("/faithly/room/index.html")
@router.get("/faithly/room/room.js")
async def shell(request: Request):
    host = request.headers.get("host", "")
    if not re.fullmatch(r"[a-zA-Z0-9.-]+(:[0-9]{1,5})?", host):
        return Response(status_code=400)
    js = request.url.path.endswith(".js")
    file = ROOT / "meeting" / ("room.js" if js else "index.html")
    policy = ("default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; media-src 'self' blob:; "
              "frame-ancestors 'none'; base-uri 'none'; connect-src 'self' wss://" + host)
    return Response(file.read_bytes(), media_type="application/javascript" if js else "text/html",
                    headers={"Content-Security-Policy": policy})

