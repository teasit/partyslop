// Demo mode: isolated bot games that anybody can watch without a room code.
// test-impact: every-game (TEST_GAMES=quiz,poker limits the per-game run to those games)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, Client, req, openHost, sleep, type Msg, type TestServer } from './helpers.ts';
import { DEMO_SETTINGS } from '../server/demo.ts';
import { allGames } from '../server/games/index.ts';

let srv: TestServer;
before(async () => {
  srv = await startServer({ env: { DEMO_STARTS: '40' } });
});
after(() => srv?.stop());

const demo = (game: string, s = srv) => new Client(`ws://127.0.0.1:${s.PP}/ws/demo?game=${game}`);

/** The games to play: all, or the ones in TEST_GAMES (scripts/test.ts sets it for changed games). */
const only = process.env.TEST_GAMES?.split(',').filter(Boolean);
const GAMES = Object.keys(DEMO_SETTINGS).filter((g) => !only || only.includes(g));

test('demo games are listed without a room code', async () => {
  const r = await req('GET', `${srv.P}/api/demo`);
  assert.equal(r.status, 200);
  const ids = r.json.games.map((g) => g.id);
  assert.ok(!ids.includes('songs'), 'Song Quiz needs music – no demo');
  assert.deepEqual(new Set(ids), new Set(Object.keys(DEMO_SETTINGS)));
  assert.ok(r.json.games.every((g) => g.name && g.icon));
  // beta games carry their beta flag, so the demo list can tag them like the lobby does
  for (const g of r.json.games) assert.equal(g.beta, !!allGames.get(g.id)?.beta, g.id);
  assert.ok(
    r.json.games.some((g) => g.beta),
    'the test server offers beta games',
  );
});

test('unknown games are refused', async () => {
  const c = demo('nope');
  const m = await c.wait((x) => x.t === 'demoEnd');
  assert.equal(m.reason, 'unknown');
  await c.closed;
});

test('every demo game starts and is played by four bots', { timeout: 120_000 }, async () => {
  // one demo per IP and server: the games are spread over a few servers that play side by side
  const lanes = Math.min(6, GAMES.length);
  const servers = await Promise.all(
    Array.from({ length: lanes }, () => startServer({ env: { DEMO_STARTS: '40' } })),
  );
  try {
    await Promise.all(
      servers.map(async (s, lane) => {
        for (const game of GAMES.filter((_, i) => i % lanes === lane)) {
          const c = demo(game, s);
          await c.opened;
          const info = await c.wait((m) => m.t === 'demo', 5000, `${game} demo`);
          assert.ok(info.endsAt - Date.now() <= 61_000);
          const room = await c.wait(
            (m) => m.t === 'room' && m.players.length === 4,
            5000,
            `${game} bots`,
          );
          assert.ok(room.players.every((p) => p.id.startsWith('demo-bot-')));
          // the intro is skipped automatically and the game goes on
          await c.wait(
            (m) => m.t === 'view' && m.view?.screen === 'game' && m.view.data.screen !== 'intro',
            12_000,
            `${game} past the intro`,
          );
          c.close();
          await c.closed;
        }
        // the real room never saw any of it
        const host = await openHost(s);
        const real = await host.wait((m) => m.t === 'room');
        assert.equal(real.players.length, 0);
        assert.equal(real.phase, 'lobby');
        host.close();
      }),
    );
  } finally {
    await Promise.all(servers.map((s) => s.stop()));
  }
});

test('the demo does not end a kart race by itself', { timeout: 40_000 }, async () => {
  const s = await startServer();
  try {
    const c = demo('kart', s);
    const race = await c.game('race', () => true, 25_000);
    // (it presses "Weiter" on a screen that stays for 7 s)
    await sleep(race.goAt - Date.now() + 6_000);
    const over = c.msgs.some((m: Msg) => m.t === 'view' && m.view?.data?.screen === 'results');
    assert.ok(!over, 'still racing');
    c.close();
  } finally {
    await s.stop();
  }
});

test('a demo ends on its own within the time limit', { timeout: 30_000 }, async () => {
  const short = await startServer({ env: { DEMO_SECONDS: '5' } });
  try {
    const c = demo('quiz', short);
    await c.opened;
    const t0 = Date.now();
    const info = await c.wait((m) => m.t === 'demo', 5000, 'demo');
    assert.ok(info.endsAt - Date.now() <= 6000);
    const end = await c.wait((m) => m.t === 'demoEnd', 15_000, 'demo end');
    assert.ok(['done', 'time'].includes(end.reason), end.reason);
    assert.ok(Date.now() - t0 <= 5000 + 3000);
    await c.closed.catch(() => {});
  } finally {
    await short.stop();
  }
});

test('demo starts are rate limited per IP', async () => {
  let last;
  for (let i = 0; i < 45 && last?.reason !== 'too_many'; i++) {
    const c = demo('nope');
    last = await c.wait((m) => m.t === 'demoEnd');
    await c.closed;
  }
  assert.equal(last.reason, 'too_many');
});
