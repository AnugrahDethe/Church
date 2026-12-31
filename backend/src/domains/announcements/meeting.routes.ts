import { readFileSync } from 'node:fs';
import { isIPv4 } from 'node:net';
import { networkInterfaces } from 'node:os';
import { randomUUID } from 'node:crypto';
import { Router, Request } from 'express';
import { AccessToken, RoomServiceClient } from 'livekit-server-sdk';
import { z } from 'zod';
import { requirePermission } from '../../middleware/org.middleware';
import { AppError, forbidden, notFound } from '../../utils/errors';
import { announcementService } from './announcement.service';
import { meshEnabled, meshSession, closeRoom, activeMeshRooms } from './mesh';

export const meetingRoutes = Router();
const invitation = (id: string) => 'Join in MyChurchly · Meeting code: ' + id;
const roomName = (org: string, id: string) => 'faithly-' + org + '-' + id;
const largeRooms = () => process.env.MEETING_PROVIDER === 'sfu';

function localVideo() {
  return !largeRooms() && process.env.NODE_ENV === 'development' && process.env.LIVEKIT_URL === 'ws://127.0.0.1:7880';
}

// Only the optional local iPhone test process writes this file. Never trust a client-supplied host.
function testNetwork() {
  if (!localVideo()) return null;
  try {
    const { ip, pid } = JSON.parse(readFileSync('.local-video/iphone.json', 'utf8'));
    if (!Number.isSafeInteger(pid) || pid <= 0 || !isIPv4(ip)) return null;
    process.kill(pid, 0);
    return Object.values(networkInterfaces()).flat().find(n => n && n.address === ip && !n.internal) ?? null;
  } catch {
    return null;
  }
}

function videoService(req: Request) {
  const { LIVEKIT_URL: url, LIVEKIT_API_KEY: key, LIVEKIT_API_SECRET: secret } = process.env;
  const local = localVideo();
  const wifi = testNetwork();
  const peer = req.socket.remoteAddress?.replace(/^::ffff:/, '') ?? '';
  const desktop = peer === '127.0.0.1' || peer === '::1';
  if (local && !desktop) {
    const localIp = req.socket.localAddress?.replace(/^::ffff:/, '');
    const subnet = (ip: string, mask: string) => ip.split('.').map((part, i) =>
      Number(part) & Number(mask.split('.')[i])).join('.');
    if (!wifi || wifi.address !== localIp || !isIPv4(peer) ||
        subnet(peer, wifi.netmask) !== subnet(wifi.address, wifi.netmask)) {
      throw new AppError('Start the iPhone meeting server on the same private Wi-Fi first.', 403);
    }
  }
  if (!url || (!local && !url.startsWith('wss://')) || !key || !secret) {
    throw new AppError('In-app meetings are not configured on this server yet.', 503);
  }
  const clientUrl = wifi ? 'ws://' + (desktop ? '127.0.0.1' : wifi.address) + ':7890' : url;
  const apiUrl = wifi ? 'http://127.0.0.1:7890' : url.replace(/^ws/, 'http');
  return { url: clientUrl, key, secret, rooms: new RoomServiceClient(apiUrl, key, secret) };
}

async function session(req: Request, video: ReturnType<typeof videoService>, id: string, title: string, host: boolean) {
  const user = req.user!;
  const display = user.user_metadata?.full_name;
  const token = new AccessToken(video.key, video.secret, {
    identity: user.id,
    name: typeof display === 'string' && display.trim() ? display.trim().slice(0, 80) : 'Church member',
    ttl: '5m',
  });
  token.addGrant({ roomJoin: true, room: roomName(req.organizationId!, id), canPublish: true, canSubscribe: true });
  return { id, title, host, serverUrl: video.url, token: await token.toJwt(), provider: largeRooms() ? 'sfu' : undefined };
}

async function existing(req: Request, video?: ReturnType<typeof videoService>) {
  const id = z.string().uuid().parse(req.params.id);
  const org = req.organizationId!;
  if (video && localVideo()) {
    const name = roomName(org, id);
    const room = (await video.rooms.listRooms([name])).find(r => r.name === name);
    if (!room) throw notFound('This local meeting has ended.');
    const item = JSON.parse(room.metadata) as { title: string; created_by: string };
    return { item, id, org, name, host: item.created_by === req.user!.id };
  }
  const item = await announcementService.getAnnouncementById(org, id);
  // The invitation can age out of the announcement feed during an ongoing room.
  if (![invitation(id), 'Join in Faithly · Meeting code: ' + id].includes(item.message) || (!meshEnabled() && !largeRooms() && !(Date.parse(item.expires_at) > Date.now()))) {
    throw notFound('This meeting invitation is no longer available.');
  }
  return { item, id, org, name: roomName(org, id), host: item.created_by === req.user!.id };
}

// Mounted after requireAuth and requireOrganization in the announcements router.
meetingRoutes.get('/status', async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    const org = req.organizationId!;
    const list = req.query.rooms === '1';
    if (meshEnabled()) return res.json({ provider: 'webrtc', localOnly: false,
      rooms: list ? activeMeshRooms(org) : undefined });
    const rooms = [];
    if (list) {
      const prefix = roomName(org, '');
      for (const room of await videoService(req).rooms.listRooms()) {
        if (!room.name.startsWith(prefix)) continue;
        const id = room.name.slice(prefix.length);
        if (!z.string().uuid().safeParse(id).success) continue;
        try {
          const { title, startedAt } = JSON.parse(room.metadata);
          if (typeof title === 'string' && Number.isFinite(startedAt)) {
            rooms.push({ id, title, startedAt, participants: room.numParticipants });
          }
        } catch { /* Ignore rooms managed by another application. */ }
      }
    }
    res.json({ provider: largeRooms() ? 'sfu' : undefined, localOnly: localVideo(), wifi: !!testNetwork(), rooms });
  } catch (error) { next(error); }
});

meetingRoutes.post('/', (req, res, next) => {
  // These admin portal roles can host without granting them general announcement access.
  if (['SECRETARY', 'WORSHIP_ADMIN'].includes(req.role?.name?.toUpperCase() || '')) return next();
  return requirePermission('announcements.create')(req, res, next);
}, async (req, res, next) => {
  try {
    const { title } = z.object({ title: z.string().trim().min(1).max(120) }).parse(req.body);
    if (meshEnabled()) {
      const id = randomUUID();
      const org = req.organizationId!;
      const data = meshSession(req, id, title, true, true);
      try {
        await announcementService.createAnnouncement(org, req.user!.id, { title, message: invitation(id) }, id);
      } catch (error) {
        closeRoom(org + ':' + id);
        throw error;
      }
      return res.set('Cache-Control', 'no-store').status(201).json({ data });
    }
    const video = videoService(req);
    const org = req.organizationId!;
    const id = randomUUID();
    const name = roomName(org, id);
    const data = await session(req, video, id, title, true);
    // Do not notify the church if the media server cannot create a room.
    await video.rooms.createRoom({
      name, emptyTimeout: 600, departureTimeout: 300,
      maxParticipants: largeRooms() ? 150 : undefined,
      metadata: JSON.stringify({ title, created_by: req.user!.id, startedAt: Date.now() }),
    });
    try {
      if (!localVideo()) {
        await announcementService.createAnnouncement(org, req.user!.id, { title, message: invitation(id) }, id);
      }
    } catch (error) {
      await video.rooms.deleteRoom(name).catch(() => undefined);
      throw error;
    }
    res.set('Cache-Control', 'no-store').status(201).json({ data });
  } catch (error) { next(error); }
});

meetingRoutes.post('/:id/join', async (req, res, next) => {
  try {
    if (meshEnabled()) {
      const { item, id, host } = await existing(req);
      return res.set('Cache-Control','no-store').json({ data: meshSession(req, id, item.title, host) });
    }
    const video = videoService(req);
    const { item, name, id, host } = await existing(req, video);
    if (!(await video.rooms.listRooms([name])).some(room => room.name === name)) {
      throw notFound('This meeting has ended.');
    }
    const data = await session(req, video, id, item.title, host);
    res.set('Cache-Control', 'no-store').json({ data });
  } catch (error) { next(error); }
});

meetingRoutes.post('/:id/end', async (req, res, next) => {
  try {
    if (meshEnabled()) {
      const { org, id, host } = await existing(req);
      if (!host) throw forbidden('Only the meeting host can end this meeting.');
      await announcementService.deleteAnnouncement(org, req.user!.id, id);
      closeRoom(org + ':' + id);
      return res.status(204).end();
    }
    const video = videoService(req);
    const { name, org, id, host } = await existing(req, video);
    if (!host) throw forbidden('Only the meeting host can end this meeting.');
    const { rooms } = video;
    if ((await rooms.listRooms([name])).some(room => room.name === name)) await rooms.deleteRoom(name);
    if (!localVideo()) await announcementService.deleteAnnouncement(org, req.user!.id, id);
    res.status(204).end();
  } catch (error) { next(error); }
});
