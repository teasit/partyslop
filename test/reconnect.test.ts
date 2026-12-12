// Lost connections (reconnect grace period), who comes into a running game (watches), idle
// detection of phones in the background and the host pausing a running game.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  startServer,
  Client,
  setupTable,
  schemaOf,
  newDevice,
  req,
  type TestServer,
} from './helpers.ts';

let srv: TestServer;
let idleSrv: TestServer;
before(async () => {
  srv = await startServer({ env: { RECONNECT_GRACE: '2' } });
  // background phones: no heartbeats for longer than IDLE_TIMEOUT must not count as idle
  idleSrv = await startServer({ env: { IDLE_TIMEOUT: '1', AWAY_TIMEOUT: '0' } });
});
after(async () => {
  await srv?.stop();
  await idleSrv?.stop();
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const phoneWs = (s: TestServer, cookie: string) => new Client(`ws://127.0.0.1:${s.PP}/ws`, cookie);
const playerIn = (m: any, pid: string) => m.players.find((p: any) => p.id === pid);

test('a phone that loses its connection keeps its place in the lobby for the grace period', async () => {
  const { host, phones } = await setupTable(srv, ['Anna', 'Ben']);
  const [anna] = phones;

  // connection lost: still listed, marked as reconnecting
  anna.ws.close();
  const r1 = await host.wait(
    (m) => m.t === 'room' && playerIn(m, anna.pid)?.reconnecting === true,
    3000,
    'reconnecting',
  );
  assert.equal(playerIn(r1, anna.pid).online, false);

  // back within the grace period: online again, without the "joined" fanfare
  host.msgs = [];
  const again = phoneWs(srv, anna.cookie);
  await again.opened;
  const r2 = await host.wait(
    (m) => m.t === 'room' && playerIn(m, anna.pid)?.online === true,
    3000,
    'back online',
  );
  assert.equal(playerIn(r2, anna.pid).reconnecting, false);
  await sleep(100);
  assert.ok(!host.msgs.some((m) => m.t === 'joined'), 'no joined message for a returning phone');

  // gone for longer than the grace period: removed from the lobby
  again.close();
  await host.wait(
    (m) => m.t === 'room' && playerIn(m, anna.pid)?.reconnecting === true,
    3000,
    'reconnecting again',
  );
  await host.wait((m) => m.t === 'room' && !playerIn(m, anna.pid), 4000, 'removed after grace');

  host.close();
  phones[1].ws.close();
});

test('kicked players leave at once (no grace period)', async () => {
  const { host, phones } = await setupTable(srv, ['Cleo', 'Dan']);
  const [cleo] = phones;
  host.send({ t: 'kick', id: cleo.pid });
  assert.equal(await cleo.ws.closed, 4002);
  const r = await host.wait(
    (m) => m.t === 'room' && !playerIn(m, cleo.pid),
    3000,
    'kicked player gone',
  );
  assert.ok(!r.players.some((p: any) => p.reconnecting));
  host.close();
  phones[1].ws.close();
});

test('a phone in the background is not taken out for missing heartbeats', async () => {
  const { host, phones } = await setupTable(idleSrv, ['Eva', 'Finn']);
  const [eva, finn] = phones;
  // Eva switches to another app (Android freezes the tab: no more heartbeats)
  eva.ws.send({ t: 'hb', v: false });
  const closed = await Promise.race([eva.ws.closed, sleep(3500).then(() => null)]);
  assert.equal(closed, null, 'background phone stays connected');
  // Finn's phone is in the foreground but silent: idle as before
  assert.equal(await Promise.race([finn.ws.closed, sleep(4000).then(() => null)]), 4003);
  host.close();
  eva.ws.close();
});

test(
  'a running game: late joiners and players back after the grace period only watch – in the lobby too, until they switch it off',
  { timeout: 30_000 },
  async () => {
    const { host, phones, room } = await setupTable(srv, ['Ines', 'Jan', 'Kim']);
    const [ines, jan] = phones;
    const sets = (await schemaOf(host, 'draw')).find((f: any) => f.key === 'sets');
    const start = () =>
      host.send({
        t: 'start',
        gameId: 'draw',
        settings: {
          rounds: 1,
          drawTime: 60,
          choices: 3,
          hints: 2,
          sets: sets.options.map((o: any) => o.value),
        },
      });
    start();
    await host.wait((m) => m.t === 'room' && m.phase === 'game', 3000, 'game room');
    const firstView = (c: Client, label: string) => c.wait((m) => m.t === 'view', 3000, label);

    // Lou comes in while the game runs: no jumping in, Lou watches
    const louCookie = await newDevice(srv, room.code);
    const lou = (
      await req('POST', `${srv.P}/api/profiles`, { cookie: louCookie, body: { name: 'Lou' } })
    ).json.profile;
    const louWs = phoneWs(srv, louCookie);
    assert.equal((await firstView(louWs, 'late joiner view')).view.audience, true);
    const r1 = await host.wait((m) => m.t === 'room' && playerIn(m, lou.id)?.online, 3000, 'lou');
    assert.equal(playerIn(r1, lou.id).playing, false, 'a late joiner does not play');
    assert.equal(playerIn(r1, lou.id).watching, true, 'a late joiner watches');

    // Ines' phone drops and is back within the grace period: she plays on
    ines.ws.close();
    await host.wait(
      (m) => m.t === 'room' && playerIn(m, ines.pid)?.reconnecting,
      3000,
      'ines reconnecting',
    );
    const ines2 = phoneWs(srv, ines.cookie);
    assert.notEqual((await firstView(ines2, 'ines view')).view.audience, true);
    const r2 = await host.wait(
      (m) => m.t === 'room' && playerIn(m, ines.pid)?.online,
      3000,
      'ines',
    );
    assert.equal(playerIn(r2, ines.pid).playing, true, 'back in time: plays on');
    assert.equal(playerIn(r2, ines.pid).watching, false);

    // Jan's phone is gone for longer than the grace period: back, Jan only watches
    jan.ws.close();
    await host.wait(
      (m) =>
        m.t === 'room' &&
        playerIn(m, jan.pid) &&
        !playerIn(m, jan.pid).online &&
        !playerIn(m, jan.pid).reconnecting,
      5000,
      'jan: grace period over',
    );
    const jan2 = phoneWs(srv, jan.cookie);
    assert.equal((await firstView(jan2, 'jan view')).view.audience, true);
    const r3 = await host.wait((m) => m.t === 'room' && playerIn(m, jan.pid)?.online, 3000, 'jan');
    assert.equal(playerIn(r3, jan.pid).playing, false, 'back too late: does not play');
    assert.equal(playerIn(r3, jan.pid).watching, true, 'back too late: watches');

    // back in the lobby: Lou and Jan still watch – nothing switches it off for them
    host.send({ t: 'abort' });
    const lobby = await host.wait((m) => m.t === 'room' && m.phase === 'lobby', 3000, 'lobby');
    assert.equal(playerIn(lobby, lou.id).watching, true);
    assert.equal(playerIn(lobby, jan.pid).watching, true);
    assert.equal(playerIn(lobby, ines.pid).watching, false);
    // Lou switches it off: plays the next game, Jan still watches
    louWs.send({ t: 'watch', on: false });
    await host.wait((m) => m.t === 'room' && playerIn(m, lou.id)?.watching === false, 3000, 'lou');
    start();
    const next = await host.wait((m) => m.t === 'room' && m.phase === 'game', 3000, 'next game');
    assert.equal(playerIn(next, lou.id).playing, true);
    assert.equal(playerIn(next, jan.pid).playing, false);

    host.send({ t: 'abort' });
    for (const c of [louWs, ines2, jan2, phones[2].ws]) c.close();
    host.close();
  },
);

test('the host pauses a game: timers stand still, input is ignored, deadlines move on resume', async () => {
  const { host, phones, room } = await setupTable(srv, ['Gina', 'Hugo']);
  const [gina] = phones;

  // nothing to pause in the lobby (ignored)
  assert.equal(room.paused, false);
  assert.equal(room.pausable, false);
  host.send({ t: 'pause' });

  const sets = (await schemaOf(host, 'quiz')).find((f: any) => f.key === 'sets');
  host.send({
    t: 'start',
    gameId: 'quiz',
    settings: { rounds: 1, answerTime: 10, sets: sets.options.map((o: any) => o.value) },
  });
  const started = await host.wait((m) => m.t === 'room' && m.phase === 'game', 3000, 'game room');
  assert.equal(started.pausable, true);
  assert.equal(started.paused, false, 'the pause in the lobby was ignored');
  await host.view('intro');
  host.send({ t: 'next' });
  const q = (await host.view('question')).view.data;
  await gina.ws.view('question');

  host.send({ t: 'pause' });
  await host.wait((m) => m.t === 'room' && m.paused === true, 3000, 'paused (TV)');
  await gina.ws.wait((m) => m.t === 'room' && m.paused === true, 3000, 'paused (phone)');

  // while paused: answers and "next" are ignored
  host.msgs = [];
  gina.ws.msgs = [];
  gina.ws.send({ t: 'game', a: 'answer', value: 42 });
  host.send({ t: 'next' });
  await sleep(1200);
  assert.ok(
    !gina.ws.msgs.some((m) => m.t === 'view' && m.view.data?.submitted),
    'no answer while paused',
  );
  assert.ok(
    !host.msgs.some((m) => m.t === 'view' && m.view?.data?.screen === 'reveal'),
    'no reveal while paused',
  );

  // resume: the views come again with the deadline moved by the paused time
  host.send({ t: 'resume' });
  const hv = (await host.view('question')).view.data;
  assert.ok(hv.endsAt - q.endsAt >= 1100, `deadline moved (${hv.endsAt - q.endsAt} ms)`);
  const pv = (await gina.ws.view('question')).view.data;
  assert.equal(pv.endsAt, hv.endsAt);
  await host.wait((m) => m.t === 'room' && m.paused === false, 3000, 'running again');

  // playing works again
  gina.ws.send({ t: 'game', a: 'answer', value: 42 });
  await gina.ws.wait(
    (m) => m.t === 'view' && m.view.data?.submitted === true,
    3000,
    'answer after resume',
  );

  // abort while paused: back in the lobby, not paused
  host.send({ t: 'pause' });
  await host.wait((m) => m.t === 'room' && m.paused === true, 3000, 'paused again');
  host.send({ t: 'abort' });
  const back = await host.wait((m) => m.t === 'room' && m.phase === 'lobby', 3000, 'lobby');
  assert.equal(back.paused, false);

  host.close();
  for (const ph of phones) ph.ws.close();
});
