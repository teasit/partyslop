// 📺 Pairing a TV (/tv): the code it shows, who may open the lobby with it, and what the paired TV
// may do then (the pages: browser-pairing.test.ts).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { Client, newDevice, newHost, req, sleep, startServer, type TestServer } from './helpers.ts';

let srv: TestServer;
before(async () => {
  srv = await startServer({ env: { HOST_TIMEOUT: '2', PAIRED_TIMEOUT: '5' } });
});
after(() => srv?.stop());

const ws = async (path: string, cookie?: string) => {
  const c = new Client(`ws://127.0.0.1:${srv.PP}${path}`, cookie);
  await c.opened;
  return c;
};
/** A TV at /tv: its cookie, its connection and the code it shows. */
async function tv(cookie?: string) {
  if (!cookie) {
    const r = await req('POST', `${srv.P}/api/tv`);
    cookie = (r.headers.get('set-cookie') || '').split(';')[0];
    assert.match(cookie, /^pp_tv=/);
    assert.equal(r.json.code, null);
  }
  const wait = await ws('/ws/pair', cookie);
  const m = await wait.wait((x) => x.t === 'pairing');
  return { cookie, wait, code: m.code as string, m };
}
const open = (cookie: string | undefined, code: string) =>
  req('POST', `${srv.P}/api/host/lobby`, { cookie, body: { code } });
const enter = (code: string) => req('POST', `${srv.P}/api/auth`, { body: { code } });
const role = async (code: string, cookie: string) =>
  (await req('GET', `${srv.P}/api/tv?code=${code}`, { cookie })).json;
/** The VIP's phone in the lobby (it has the remote). */
async function remote(code: string, vip: { cookie: string; id: string }) {
  const dev = await newDevice(srv, code);
  const cookie = `${vip.cookie}; ${dev}`;
  assert.equal(
    (await req('POST', `${srv.P}/api/profile/vip`, { cookie, body: { id: vip.id } })).status,
    200,
  );
  return ws('/ws?dev=phone', cookie);
}

test('pairing: only a VIP opens the lobby of the code, and the TV hears of it', async () => {
  const vip = await newHost(srv, 'PairAnna');
  const t = await tv();
  assert.match(t.code, /^[A-Z]{5}$/);
  assert.ok(t.m.url.endsWith(`/${t.code}`));
  assert.match(t.m.qr, /^<svg/);
  // right code, no lobby yet – and no wrong try either (more than AUTH_LIMIT of them)
  for (let i = 0; i < 45; i++) assert.equal((await enter(t.code)).status, 409);
  assert.equal((await open(undefined, t.code)).status, 401);
  assert.equal((await enter(t.code)).json.error, 'reserved');
  const r = await open(vip.cookie, t.code);
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.code, t.code);
  assert.equal((await t.wait.wait((m) => m.t === 'paired')).code, t.code);
  assert.equal((await enter(t.code)).status, 200);
  assert.equal((await open(vip.cookie, t.code)).status, 404, 'opened once');
  // the reboot of the TV: straight back; another TV isn't let in
  assert.equal((await req('POST', `${srv.P}/api/tv`, { cookie: t.cookie })).json.code, t.code);
  assert.deepEqual(await role(t.code, t.cookie), { host: false, paired: true, lost: false });
  assert.deepEqual(await role(t.code, 'pp_tv=other'), { host: false, paired: false, lost: false });
  assert.equal(await (await ws(`/ws/host?room=${t.code}`, 'pp_tv=other')).closed, 4401);
  t.wait.close();
});

test('pairing: the code lives as long as the TV shows it, without a cookie there is none', async () => {
  const vip = await newHost(srv, 'PairBen');
  const t = await tv();
  t.wait.close();
  await t.wait.closed;
  await sleep(100);
  assert.equal((await open(vip.cookie, t.code)).status, 404);
  assert.equal((await enter(t.code)).json.error, 'bad_code');
  assert.equal(await (await ws('/ws/pair')).closed, 4401);
  assert.equal((await open(vip.cookie, 'constructor')).status, 404);
});

test('pairing: only so many TVs per address wait at once', async () => {
  const all: Awaited<ReturnType<typeof tv>>[] = [];
  for (let i = 0; i < 20; i++) all.push(await tv());
  assert.equal(await (await ws('/ws/pair', all[0].cookie)).closed, 1013);
  for (const t of all) t.wait.close();
  await sleep(100);
  (await tv()).wait.close();
});

test("a paired TV is the lobby's TV, but controls nothing", async () => {
  const vip = await newHost(srv, 'PairCleo');
  const t = await tv();
  await open(vip.cookie, t.code);
  const phone = await remote(t.code, vip);
  const screen = await ws(`/ws/host?room=${t.code}`, t.cookie);
  const first = await screen.wait((m) => m.t === 'room');
  const beat = setInterval(() => screen.send({ t: 'hb' }), 500);
  await phone.wait((m) => m.t === 'room' && m.tv && !m.vip?.speaker, 3000, 'the TV counts');
  // no command gets through
  const other = first.games.find((g: { id: string }) => g.id !== first.selectedGame).id;
  for (const m of [
    { t: 'select', gameId: other },
    { t: 'start', gameId: 'quiz', settings: {} },
    { t: 'addBot' },
    { t: 'kick', id: vip.id },
    { t: 'game', a: 'next' },
    { t: 'newCode' },
    { t: 'closeLobby' },
  ])
    screen.send(m);
  // … but its sound does
  screen.send({ t: 'audio', music: { vol: 40, muted: false, track: 'menu' } });
  const r = await phone.wait((m) => m.t === 'room' && m.vip?.music?.vol === 40);
  assert.equal(r.phase, 'lobby');
  assert.equal(r.selectedGame, first.selectedGame);
  assert.equal(r.vip.code, t.code);
  assert.equal(r.players.length, 1);
  phone.send({ t: 'vip', cmd: { t: 'musicVol', vol: 70 } });
  assert.equal((await screen.wait((m) => m.t === 'remote' && m.cmd === 'musicVol')).vol, 70);
  // no "Weiter" on this TV: the remote has it, then the phones pick their teams
  phone.send({ t: 'vip', cmd: { t: 'select', gameId: 'taboo' } });
  const listed = await phone.wait((m) => m.t === 'room' && m.teams?.enabled);
  assert.equal(listed.teams.picking, false);
  assert.equal(listed.vip.setup, false);
  phone.send({ t: 'vip', cmd: { t: 'lobbyStep', setup: true } });
  await phone.wait((m) => m.t === 'room' && m.vip?.setup && m.teams.picking);
  await screen.wait((m) => m.t === 'room' && m.setup);
  // its songs and QR code without a login
  const qr = (cookie?: string) =>
    req('GET', `${srv.P}/api/host/qr.svg?url=http://x/${t.code}`, { cookie });
  assert.equal((await qr(t.cookie)).status, 200);
  assert.equal((await qr('pp_tv=other')).status, 401);

  // the VIP's phone sleeps: the TV keeps the lobby open (HOST_TIMEOUT 2 s) …
  let closed = 0;
  void screen.closed.then((c) => (closed = c));
  phone.close();
  await sleep(4_000);
  assert.equal(closed, 0);
  // … but not for ever (PAIRED_TIMEOUT 5 s)
  assert.equal(await screen.closed, 4004);
  clearInterval(beat);
  assert.deepEqual(await role(t.code, t.cookie), { host: false, paired: false, lost: true });
});
