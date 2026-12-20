// 📺 Kiosk mode (client/js/common/kiosk.ts): what it decides without a browser, and the way back
// into the VIP's lobby (the pages themselves: browser-kiosk.test.ts).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import * as esbuild from 'esbuild';
import { newHost, openHost, req, startServer, type TestServer } from './helpers.ts';

type Kiosk = typeof import('../client/js/common/kiosk.ts');

let srv: TestServer;
let k: Kiosk;
before(async () => {
  srv = await startServer();
  const out = await esbuild.build({
    entryPoints: ['client/js/common/kiosk.ts'],
    bundle: true,
    write: false,
    format: 'esm',
  });
  k = await import(
    `data:text/javascript;base64,${Buffer.from(out.outputFiles[0].contents).toString('base64')}`
  );
});
after(() => srv?.stop());

test('kiosk: the mode and the host login come from the address', () => {
  assert.equal(k.kioskMode('?kiosk=1'), 'host');
  assert.equal(k.kioskMode('?kiosk=host'), 'host');
  assert.equal(k.kioskMode('?x=1&kiosk=demo'), 'demo');
  for (const s of ['', '?kiosk', '?kiosk=', '?kiosk=0', '?kiosk=HOST', '?kiosk=toString'])
    assert.equal(k.kioskMode(s), null, s);
  assert.deepEqual(k.kioskLogin('#vip=Anna%20B&pin=0123'), { vip: 'Anna B', pin: '0123' });
  assert.deepEqual(k.kioskLogin(''), { vip: null, pin: undefined });
});

test('kiosk: waits grow up to a limit, an update applied before waits longer each time', () => {
  assert.deepEqual(
    [0, 1, 2, 50].map((n) => k.backoff(n)),
    [1_000, 2_000, 4_000, 30_000],
  );
  assert.deepEqual(
    [0, 1, 2, 3, 50].map((n) => k.updateDelay(n) / 1_000),
    [1, 60, 120, 240, 3_600],
  );
});

test('kiosk: goes on after the podium and the stats, unless a phone was faster', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const sent: unknown[] = [];
  const room = (phase: string, more = {}) =>
    k.kioskRoom({ phase, selectedGame: 'quiz', setup: false, ...more }, (m) => sent.push(m));
  room('game');
  t.mock.timers.tick(600_000);
  assert.deepEqual(sent, [], 'a running game is left alone');
  room('podium');
  t.mock.timers.tick(20_000);
  room('podium');
  t.mock.timers.tick(10_000);
  assert.deepEqual(sent.splice(0), [{ t: 'next' }], 'another room message starts no new wait');
  room('stats');
  t.mock.timers.tick(45_000);
  assert.deepEqual(sent.splice(0), [{ t: 'next' }]);
  room('podium');
  t.mock.timers.tick(10_000);
  room('game');
  t.mock.timers.tick(600_000);
  assert.deepEqual(sent, [], '"Nochmal" on the phone');
});

test('kiosk: a team game opens the step in which the phones pick their teams', () => {
  const sent: unknown[] = [];
  const room = (selectedGame: string, enabled: boolean, setup: boolean) =>
    k.kioskRoom({ phase: 'lobby', selectedGame, setup, teams: { enabled } }, (m) => sent.push(m));
  room('quiz', false, false);
  assert.deepEqual(sent, []);
  room('taboo', true, false);
  assert.deepEqual(sent.splice(0), [{ t: 'lobbyStep', setup: true }]);
  room('taboo', true, true);
  // the owner at a PC goes back to the list: not against them
  room('taboo', true, false);
  assert.deepEqual(sent, []);
  room('quiz', false, true);
  assert.deepEqual(sent, [{ t: 'lobbyStep', setup: false }]);
});

test("rejoin: the VIP's own open lobby – never somebody else's, and only when asked", async () => {
  const anna = await newHost(srv, 'KioskAnna');
  const ben = await newHost(srv, 'KioskBen');
  const lobby = async (cookie?: string, body?: object) =>
    (await req('POST', `${srv.P}/api/host/lobby`, { cookie, body })).json.code as string;
  assert.equal(
    (await req('POST', `${srv.P}/api/host/lobby`, { body: { rejoin: true } })).status,
    401,
  );
  const a = await lobby(anna.cookie, { rejoin: true });
  assert.match(a, /^[A-Z]{5}$/, 'none open: a new one');
  assert.equal(await lobby(anna.cookie, { rejoin: true }), a);
  assert.notEqual(await lobby(ben.cookie, { rejoin: true }), a);
  const a2 = await lobby(anna.cookie);
  assert.notEqual(a2, a, 'HOST on the start page opens a new one');
  assert.equal(await lobby(anna.cookie, { rejoin: true }), a2, 'the last one');
  const tv = await openHost(srv, a2, anna.cookie);
  await tv.wait((m) => m.t === 'room');
  tv.send({ t: 'closeLobby' });
  assert.equal(await tv.closed, 4004);
  assert.equal(await lobby(anna.cookie, { rejoin: true }), a, 'closed: the one before');
});
