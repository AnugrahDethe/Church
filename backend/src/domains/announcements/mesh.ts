import { createHmac, randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { Request } from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import { AppError } from '../../utils/errors';

export const meshEnabled = () => process.env.MEETING_PROVIDER
  ? process.env.MEETING_PROVIDER === 'webrtc'
  : !process.env.LIVEKIT_URL;
type Peer = { socket: WebSocket; name: string };
type Room = { title: string; startedAt: number; emptySince: number; peers: Map<string, Peer> };
const rooms = new Map<string, Room>();
const passes = new Map<string, { room: Room; user: string; name: string; until: number }>();

// Reserve the room while the host loads the WebView. Connected calls have no deadline.
const abandoned = (room: Room) => !room.peers.size && Date.now() - room.emptySince >= 90000;
export function activeMeshRooms(org: string) {
  const prefix = org + ':';
  return Array.from(rooms).filter(([key, room]) => key.startsWith(prefix) && room.peers.size > 0)
    .map(([key, room]) => ({ id: key.slice(prefix.length), title: room.title,
      startedAt: room.startedAt, participants: room.peers.size }));
}

export function closeRoom(key: string) {
  const room = rooms.get(key);
  if (!room) return;
  rooms.delete(key);
  for (const [token, pass] of passes) if (pass.room === room) passes.delete(token);
  for (const peer of room.peers.values()) peer.socket.close(4001, 'Meeting ended');
}

export function meshSession(req: Request, id: string, title: string, host: boolean, create = false) {
  const key = req.organizationId + ':' + id;
  if (create) {
    for (const [otherKey, other] of rooms) {
      if (!otherKey.startsWith(req.organizationId + ':')) continue;
      if (!abandoned(other)) throw new AppError('A meeting is already starting or live. Please join it instead.', 409);
      closeRoom(otherKey);
    }
    rooms.set(key, { title, startedAt: Date.now(), emptySince: Date.now(), peers: new Map() });
  }
  const room = rooms.get(key);
  if (!room || abandoned(room)) throw new AppError('This meeting has ended.', 404);
  const user = req.user!.id;
  if (room.peers.size >= 4 && !room.peers.has(user)) throw new AppError('All four seats are taken.', 409);
  const name = req.user!.user_metadata?.full_name;
  const token = randomUUID();
  for (const [old, pass] of passes) if (pass.room === room && pass.user === user) passes.delete(old);
  passes.set(token, { room, user, name: typeof name === 'string' && name.trim() ? name.trim().slice(0,80) : 'Church member', until: Date.now() + 90000 });
  return { id, title, host, token, provider: 'webrtc' };
}

function iceServers() {
  const urls = process.env.MEETING_TURN_URL;
  const secret = process.env.MEETING_TURN_SECRET;
  if (!urls || !secret) return [];
  const username = Math.ceil(Date.now()/1000 + 15000) + ':' + randomUUID();
  return [{ urls: urls.split(','), username, credential: createHmac('sha1', secret).update(username).digest('base64') }];
}

export function attachMeetings(server: Server) {
  const hub = new WebSocketServer({ server, path: '/faithly/signal', maxPayload: 65536 });
  const alive = new WeakSet<WebSocket>();
  const timer = setInterval(() => {
    for (const [token, pass] of passes) if (pass.until <= Date.now()) passes.delete(token);
    for (const [key, room] of rooms) if (abandoned(room)) closeRoom(key);
    for (const socket of hub.clients) {
      if (!alive.delete(socket)) socket.terminate();
      else socket.ping();
    }
  }, 30000);
  timer.unref();
  hub.on('close', () => clearInterval(timer));
  hub.on('connection', socket => {
    alive.add(socket);
    socket.on('pong', () => alive.add(socket));
    socket.on('error', () => socket.terminate());
    const deadline = setTimeout(() => socket.close(4003), 10000);
    socket.once('close', () => clearTimeout(deadline));
    let room: Room | undefined;
    let user = '';
    let second = 0, count = 0;
    socket.on('message', raw => {
      if (socket.readyState !== WebSocket.OPEN) return;
      const now = Math.floor(Date.now()/1000);
      if (now !== second) { second = now; count = 0; }
      if (++count > 100) return socket.close(4008);
      try {
        const msg = JSON.parse(raw.toString());
        if (!room) {
          const pass = passes.get(msg.token);
          if (!pass || pass.until <= Date.now() || abandoned(pass.room)) return socket.close(4003);
          passes.delete(msg.token);
          clearTimeout(deadline);
          room = pass.room;
          user = pass.user;
          const current = pass.room;
          const peers = current.peers;
          if (peers.has(user)) return socket.close(4009);
          if (peers.size >= 4) return socket.close(4004);
          socket.send(JSON.stringify({ type: 'ready', iceServers: iceServers(), peers: Array.from(peers, ([id,p]) => ({ id, name:p.name })) }));
          for (const p of peers.values()) p.socket.send(JSON.stringify({ type:'join', id:user, name:pass.name }));
          peers.set(user, { socket, name: pass.name });
          socket.once('close', () => {
            peers.delete(user);
            if (!peers.size) {
              for (const [key, entry] of rooms) if (entry === current) closeRoom(key);
            }
            for (const p of peers.values()) p.socket.send(JSON.stringify({ type:'leave', id:user }));
          });
          return;
        }
        const target = room.peers.get(msg.to)?.socket;
        if (!target || target === socket || target.bufferedAmount > 262144) return;
        if (['offer','answer','candidate'].includes(msg.type)) {
          target.send(JSON.stringify({ type:msg.type, from:user, value:msg.value }));
        }
      } catch { socket.close(4002); }
    });
  });
  return hub;
}
