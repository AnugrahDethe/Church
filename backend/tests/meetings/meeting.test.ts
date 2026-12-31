import express, { ErrorRequestHandler } from 'express';
import request from 'supertest';
import { meetingRoutes } from '../../src/domains/announcements/meeting.routes';
import { announcementService } from '../../src/domains/announcements/announcement.service';
import { RoomServiceClient } from 'livekit-server-sdk';

jest.mock('../../src/domains/announcements/announcement.service', () => ({
  announcementService: { createAnnouncement: jest.fn(), getAnnouncementById: jest.fn(), deleteAnnouncement: jest.fn() },
}));
jest.mock('../../src/middleware/org.middleware', () => ({
  requirePermission: () => (req: express.Request, res: express.Response, next: express.NextFunction) =>
    req.user?.id === 'host' ? next() : res.sendStatus(403),
}));
jest.mock('livekit-server-sdk', () => ({
  RoomServiceClient: class {
    async createRoom() {}
    async listRooms() {}
    async deleteRoom() {}
  },
  AccessToken: class {
    grant: unknown;
    addGrant(grant: unknown) { this.grant = grant; }
    async toJwt() { return JSON.stringify(this.grant); }
  },
}));

const app = express();
app.use(express.json());
app.use((req, _res, next) => {
  req.user = { id: req.get('user') || 'host', user_metadata: {} } as any;
  req.organizationId = req.get('church') || 'church';
  req.role = { id: 'test', name: req.get('role') || 'MEMBER', permissions: [] };
  next();
});
app.use(meetingRoutes);
app.use(((err, _req, res, _next) => res.sendStatus(err.statusCode || 500)) as ErrorRequestHandler);
const post = () => request(app).post('/').send({ title: 'Prayer' });
const announcements = jest.mocked(announcementService);
const originalEnv = process.env;

beforeEach(() => {
  jest.clearAllMocks();
  process.env = { ...originalEnv, MEETING_PROVIDER: 'livekit', LIVEKIT_URL: 'wss://video.example.org', LIVEKIT_API_KEY: 'test', LIVEKIT_API_SECRET: 'test' };
});
afterEach(() => {
  process.env = originalEnv;
  jest.restoreAllMocks();
});

it('does not announce if unauthorized, missing settings, or unable to open a room', async () => {
  await post().set('user', 'member').expect(403);
  jest.spyOn(RoomServiceClient.prototype, 'createRoom').mockRejectedValue(new Error('offline'));
  await post().expect(500);
  delete process.env.LIVEKIT_API_KEY;
  await post().expect(503);
  expect(announcements.createAnnouncement).not.toHaveBeenCalled();
});

it('only issues a pass for the announced room, checks expiry and reserves ending for the host', async () => {
  const result = await post().expect(201);
  const { id, token } = result.body.data;
  const name = 'faithly-church-' + id;
  expect(JSON.parse(token).room).toBe(name);
  expect(announcements.createAnnouncement).toHaveBeenCalledTimes(1);
  const [, , invitation, key] = announcements.createAnnouncement.mock.calls[0];
  expect(key).toBe(id);
  expect(invitation.message).toBe('Join in MyChurchly · Meeting code: ' + id);
  const item = { ...invitation, id, organization_id: 'church', created_by: 'host', expires_at: '2099-01-01', created_at: '', updated_at: '' };
  announcements.getAnnouncementById.mockResolvedValue(item);
  const rooms = jest.spyOn(RoomServiceClient.prototype, 'listRooms').mockResolvedValue([{ name } as any]);
  const remove = jest.spyOn(RoomServiceClient.prototype, 'deleteRoom');
  const member = await request(app).post('/' + id + '/join').set('user','member').expect(200);
  expect(announcements.getAnnouncementById).toHaveBeenCalledWith('church', id);
  expect(member.body.data.host).toBe(false);
  expect(JSON.parse(member.body.data.token).room).toBe(name);
  await request(app).post('/' + id + '/end').set('user','member').expect(403);
  expect(remove).not.toHaveBeenCalled();
  announcements.getAnnouncementById.mockResolvedValueOnce({ ...item, expires_at: '2000-01-01' });
  await request(app).post('/' + id + '/join').expect(404);
  rooms.mockResolvedValueOnce([]);
  await request(app).post('/' + id + '/join').expect(404);
  await request(app).post('/' + id + '/end').expect(204);
  expect(remove).toHaveBeenCalledWith(name);
  expect(announcements.deleteAnnouncement).toHaveBeenCalledWith('church','host',id);
});
import { once } from 'node:events';
import { WebSocket } from 'ws';
import { attachMeetings } from '../../src/domains/announcements/mesh';

it('authenticates peers, routes signals, caps rooms and disconnects everyone on host end', async () => {
  process.env.MEETING_PROVIDER = 'webrtc';
  const server = app.listen(0, '127.0.0.1');
  const hub = attachMeetings(server);
  await once(server, 'listening');
  const address = server.address() as {port:number};
  function connect(token: string) {
    const socket = new WebSocket('ws://127.0.0.1:' + address.port + '/faithly/signal');
    socket.once('open', () => socket.send(JSON.stringify({token})));
    return socket;
  }
  const read = async (socket: WebSocket) => JSON.parse(String((await once(socket, 'message'))[0]));
  try {
    await post().set('user','member').expect(403);
    const {body:{data}} = await post().expect(201);
    expect((await request(app).get('/status?rooms=1')).body.rooms).toEqual([]);
    await post().set('user','second-admin').set('role','SECRETARY').expect(409);
    const {id, token} = data;
    expect(data.provider).toBe('webrtc');
    const [, , invitation] = announcements.createAnnouncement.mock.calls[0];
    announcements.getAnnouncementById.mockResolvedValue({
      ...invitation, id, organization_id:'church', created_by:'host', expires_at:'2099-01-01', created_at:'', updated_at:'',
    });
    const join = (user:string) => request(app).post('/' + id + '/join').set('user',user);
    const host = connect(token);
    expect((await read(host)).peers).toEqual([]);
    await post().set('user','second-admin').set('role','SECRETARY').expect(409);
    expect(announcements.createAnnouncement).toHaveBeenCalledTimes(1);
    const clock = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 5 * 3600000);
    const visible = await request(app).get('/status?rooms=1').set('user','member').expect(200);
    expect(visible.body.rooms).toEqual([{ id, title: 'Prayer', participants: 1, startedAt: expect.any(Number) }]);
    expect((await request(app).get('/status?rooms=1').set('church','other')).body.rooms).toEqual([]);
    expect((await once(connect(token), 'close'))[0]).toBe(4003);
    const member = connect((await join('member').expect(200)).body.data.token);
    expect((await read(member)).peers[0].id).toBe('host');
    clock.mockRestore();
    const message = read(member);
    host.send(JSON.stringify({type:'offer',from:'fake',to:'member',value:'example'}));
    expect(await message).toEqual({type:'offer',from:'host',value:'example'});
    for (const who of ['third','fourth']) {
      const peer = connect((await join(who).expect(200)).body.data.token);
      expect((await read(peer)).type).toBe('ready');
    }
    await join('fifth').expect(409);
    await request(app).post('/' + id + '/end').set('user','member').expect(403);
    const closed = once(member, 'close');
    await request(app).post('/' + id + '/end').expect(204);
    expect((await closed)[0]).toBe(4001);
    expect((await request(app).get('/status?rooms=1')).body.rooms).toEqual([]);
    await join('member').expect(404);
  } finally {
    for (const socket of hub.clients) socket.terminate();
    hub.close();
    server.close();
  }
});

it.each(['SECRETARY','WORSHIP_ADMIN'])('allows a %s to host and lists only their church SFU room', async role => {
  process.env.MEETING_PROVIDER = 'sfu';
  const create = jest.spyOn(RoomServiceClient.prototype, 'createRoom');
  const { body: { data } } = await post().set('user','other-admin').set('role',role).expect(201);
  expect(data.provider).toBe('sfu');
  const { name, metadata, maxParticipants } = create.mock.calls[0][0];
  expect(maxParticipants).toBe(150);
  jest.spyOn(RoomServiceClient.prototype, 'listRooms').mockResolvedValue([
    { name, metadata, numParticipants: 101 },
    { name: 'faithly-other-' + data.id, metadata, numParticipants: 10 },
  ] as any);
  const visible = await request(app).get('/status?rooms=1').set('user','member').expect(200);
  expect(visible.body.rooms).toEqual([{id:data.id, title:'Prayer', startedAt:expect.any(Number), participants:101}]);
  const [, , invitation] = announcements.createAnnouncement.mock.calls[0];
  announcements.getAnnouncementById.mockResolvedValue({
    ...invitation, id:data.id, organization_id:'church', created_by:'other-admin',
    expires_at:'2000-01-01', created_at:'', updated_at:'',
  });
  const joined = await request(app).post('/' + data.id + '/join').set('user','host').expect(200);
  expect(joined.body.data.host).toBe(false);
  expect(JSON.parse(joined.body.data.token).room).toBe(name);
});
