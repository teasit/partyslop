// The host locks the lobby: nobody new gets in, who was here before comes back.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  startServer,
  setupTable,
  openHost,
  newDevice,
  newHost,
  req,
  Client,
  type Msg,
  type TestServer,
} from './helpers.ts';

let srv: TestServer;
before(async () => {
  srv = await startServer();
});
after(async () => {
  await srv?.stop();
});

const auth = (code: string, body: object = {}, cookie?: string) =>
  req('POST', `${srv.P}/api/auth`, { ...(cookie ? { cookie } : {}), body: { code, ...body } });
const lock = async (host: Client, on: boolean) => {
  host.send({ t: 'lock', on });
  await host.wait((m) => m.t === 'room' && m.locked === on);
};
const online = (pid: string, on: boolean) => (m: Msg) =>
  m.t === 'room' && m.players.some((p: Msg) => p.id === pid && p.online) === on;

test('a locked lobby takes nobody new, but who was here comes back', async () => {
  const { host, phones, room } = await setupTable(srv, ['Lotte', 'Lars']);
  assert.equal(room.locked, false, 'open by default');
  // entered the code, but no profile yet
  const undecided = await newDevice(srv, room.code);
  await lock(host, true);

  // more tries than the limit for wrong codes: the code is right, they don't count
  for (let i = 0; i < 12; i++) {
    const r = await auth(room.code);
    assert.equal(r.status, 403);
    assert.equal(r.json.error, 'lobby_locked');
  }

  // a device that only knew the code gets no profile either – and sees only those of this lobby
  for (const guest of [true, false]) {
    const r = await req('POST', `${srv.P}/api/profiles`, {
      cookie: undecided,
      body: { name: 'Neu', guest },
    });
    assert.equal(r.json.error, 'lobby_locked');
  }
  const stranger = await newHost(srv, 'Fremd');
  const free = await req('GET', `${srv.P}/api/profiles/free`, { cookie: undecided });
  assert.equal(free.json.locked, true);
  assert.ok(!free.json.profiles.some((p: Msg) => p.id === stranger.id));
  const vip = await req('POST', `${srv.P}/api/profile/vip`, {
    cookie: undecided,
    body: { id: stranger.id, pin: '1357' },
  });
  assert.equal(vip.json.error, 'lobby_locked');

  // the connection drops: back with the same device
  const lotte = phones[0];
  lotte.ws.close();
  await host.wait(online(lotte.pid, false));
  assert.equal((await auth(room.code, {}, lotte.cookie)).status, 200);
  const back = new Client(`ws://127.0.0.1:${srv.PP}/ws`, lotte.cookie);
  await back.opened;
  await host.wait(online(lotte.pid, true));

  // signed out by the host: out
  host.send({ t: 'kick', id: phones[1].pid });
  await phones[1].ws.closed;
  assert.equal((await auth(room.code, {}, phones[1].cookie)).json.error, 'lobby_locked');

  await lock(host, false);
  assert.equal((await auth(room.code)).status, 200);
  host.close();
});

test('a profile that was never in the locked lobby can not connect', async () => {
  const { host, room } = await setupTable(srv, ['Mona']);
  const cookie = await newDevice(srv, room.code);
  const made = await req('POST', `${srv.P}/api/profiles`, { cookie, body: { name: 'Zauderer' } });
  assert.equal(made.status, 200);
  await lock(host, true);
  const ws = new Client(`ws://127.0.0.1:${srv.PP}/ws`, cookie);
  assert.equal(await ws.closed, 4005);
  host.close();
});

test('locked: the VIP and the phone of a PC player still get in', async () => {
  const own = await newHost(srv, 'Schlosswart');
  const host = await openHost(srv, null, own.cookie);
  const room = await host.wait((m) => m.t === 'room');
  const pc = await newDevice(srv, room.code);
  const prof = await req('POST', `${srv.P}/api/profiles`, { cookie: pc, body: { name: 'Petra' } });
  const ws = new Client(`ws://127.0.0.1:${srv.PP}/ws`, pc);
  await ws.opened;
  await host.wait(online(prof.json.profile.id, true));
  await lock(host, true);

  const link = await req('POST', `${srv.P}/api/profile/pair`, { cookie: pc, body: {} });
  assert.equal(link.status, 200);
  assert.equal((await auth(room.code, { pair: 'falsch' })).json.error, 'lobby_locked');
  const phone = await auth(room.code, { pair: link.json.token });
  assert.equal(phone.status, 200);
  const cookie = (phone.headers.get('set-cookie') || '').split(';')[0];
  const claim = await req('POST', `${srv.P}/api/profile/pair/claim`, {
    cookie,
    body: { token: link.json.token },
  });
  assert.equal(claim.json.profile.id, prof.json.profile.id);

  assert.equal((await auth(room.code, {}, own.cookie)).status, 200, 'the host login');
  host.close();
});

test('locked: a player can not open it, signing everybody out does', async () => {
  const { host, phones, room } = await setupTable(srv, ['Nora']);
  await lock(host, true);
  phones[0].ws.send({ t: 'vip', cmd: { t: 'lock', on: false } });
  phones[0].ws.send({ t: 'lock', on: false });
  assert.equal((await auth(room.code)).json.error, 'lobby_locked');
  host.send({ t: 'revokeAll' });
  const now = await host.wait((m) => m.t === 'room' && m.code !== room.code);
  assert.equal(now.locked, false);
  assert.equal((await auth(now.code)).status, 200);
  host.close();
});
