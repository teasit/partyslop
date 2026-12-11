// Darts: the board, x01 scoring with bust and double out, checkout routes, the sway and the flick,
// what a dart did (effects), and games over the network – a phone throwing, and bots to the end.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  ANGLE_OK,
  POWER_OK,
  SECTORS,
  checkout,
  fieldCentre,
  flickError,
  hitAt,
  hitLabel,
  inABed,
  landing,
  parseHit,
  powerClass,
  swayAt,
  x01Step,
  type Hit,
} from '../shared/games/darts.ts';
import { clampAim, effectOf } from '../server/games/darts/index.ts';
import { createBotBrain, type BotMsg } from '../server/botbrain.ts';
import { startServer, setupTable, sleep, type Msg, type TestServer } from './helpers.ts';

const H = (s: string): Hit => parseHit(s);

describe('darts: the board', () => {
  test('rings and sectors', () => {
    assert.deepEqual(hitAt(0, 0), { n: 25, m: 2, pts: 50 });
    assert.deepEqual(hitAt(10, 0), { n: 25, m: 1, pts: 25 });
    assert.deepEqual(hitAt(0, 103), { n: 20, m: 3, pts: 60 });
    assert.deepEqual(hitAt(0, 166), { n: 20, m: 2, pts: 40 });
    assert.deepEqual(hitAt(0, 50), { n: 20, m: 1, pts: 20 });
    assert.equal(hitAt(0, -103).n, 3);
    assert.equal(hitAt(103, 0).n, 6);
    assert.equal(hitAt(-103, 0).n, 11);
    assert.equal(hitAt(0, 171).pts, 0, 'outside the double ring');
    // just right of the 20 is the 1, just left of it the 5
    assert.equal(hitAt(30, 120).n, 1);
    assert.equal(hitAt(-30, 120).n, 5);
  });

  test('the centre of every field is in that field', () => {
    for (const n of SECTORS)
      for (const m of [1, 2, 3]) {
        const [x, y] = fieldCentre(n, m);
        assert.deepEqual(hitAt(x, y), { n, m, pts: n * m }, `${n}×${m}`);
      }
  });

  test('notation both ways', () => {
    for (const s of ['T20', 'D16', 'BULL', '25', '7', 'T1', 'D1'])
      assert.equal(hitLabel(parseHit(s)), s);
    assert.equal(hitLabel({ n: 0, m: 0, pts: 0 }), '');
  });

  test('aim points stay near the board', () => {
    const [x, y] = clampAim(1000, 0);
    assert.equal(Math.round(Math.hypot(x, y)), 230);
    assert.deepEqual(clampAim(12.345, -3.21), [12.3, -3.2]);
  });
});

describe('darts: x01', () => {
  test('counting down, bust, finish', () => {
    assert.deepEqual(x01Step(301, H('T20'), false), { rest: 241, bust: false, out: false });
    assert.deepEqual(x01Step(40, H('T20'), false), { rest: 40, bust: true, out: false });
    assert.deepEqual(x01Step(40, H('20'), false), { rest: 20, bust: false, out: false });
    assert.deepEqual(x01Step(20, H('20'), false), { rest: 0, bust: false, out: true });
  });

  test('double out: only a double (or the bull) finishes, 1 left is a bust', () => {
    assert.equal(x01Step(20, H('20'), true).bust, true);
    assert.equal(x01Step(40, H('D20'), true).out, true);
    assert.equal(x01Step(50, H('BULL'), true).out, true);
    assert.equal(x01Step(21, H('20'), true).bust, true);
    assert.equal(x01Step(22, H('20'), true).rest, 2);
  });

  test('checkout routes', () => {
    assert.deepEqual(checkout(170, 3, true), ['T20', 'T20', 'BULL']);
    assert.deepEqual(checkout(100, 3, true), ['T20', 'D20']);
    assert.deepEqual(checkout(40, 3, true), ['D20']);
    assert.deepEqual(checkout(2, 1, true), ['D1']);
    assert.equal(checkout(1, 3, true), null);
    assert.equal(checkout(100, 1, true), null, 'not with one dart');
    for (const n of [169, 168, 166, 165, 163, 162, 159])
      assert.equal(checkout(n, 3, true), null, `${n}`);
    // every route adds up and ends on a double
    for (let rest = 2; rest <= 170; rest++)
      for (const darts of [1, 2, 3]) {
        const r = checkout(rest, darts, true);
        if (!r) continue;
        assert.ok(r.length <= darts);
        assert.equal(
          r.map(H).reduce((a, h) => a + h.pts, 0),
          rest,
          `${rest}: ${r}`,
        );
        assert.equal(H(r[r.length - 1]).m, 2, `${rest} ends on a double`);
      }
    // without double out anything goes
    assert.deepEqual(checkout(3, 1, false), ['T1']);
    assert.deepEqual(checkout(180, 3, false), ['T20', 'T20', 'T20']);
  });
});

describe('darts: the hand and the flick', () => {
  test('the sway stays within its amplitude (+60 % when tired) and is the same for the same seed', () => {
    for (let t = 0; t < 40_000; t += 137) {
      const [x, y] = swayAt(t, 2.1, 6);
      assert.ok(Math.abs(x) <= 6 * 1.6 + 1e-9 && Math.abs(y) <= 6 * 1.6 + 1e-9);
    }
    assert.deepEqual(swayAt(1234, 0.7, 6), swayAt(1234, 0.7, 6));
    assert.notDeepEqual(swayAt(1234, 0.7, 6), swayAt(1234, 1.7, 6));
  });

  test('a good flick goes where you aim, a bad one drops, rises or drifts', () => {
    assert.deepEqual(flickError(1, 0), [0, 0]);
    assert.deepEqual(flickError(1 + POWER_OK * 0.9, ANGLE_OK * 0.9), [0, 0]);
    assert.ok(flickError(0.5, 0)[1] < -15, 'too soft: low');
    assert.ok(flickError(1.6, 0)[1] > 15, 'too hard: high');
    assert.ok(flickError(1, 12)[0] > 10, 'crooked to the right');
    assert.deepEqual(landing([0, 103], [1, -1], 1, 0), [1, 102]);
    assert.equal(powerClass(1), 'perfect');
    assert.equal(powerClass(0.5), 'weak');
    assert.equal(powerClass(1.5), 'strong');
  });
});

describe('darts: what a dart did', () => {
  const T20 = H('T20');
  test('the biggest thing wins', () => {
    assert.equal(effectOf(T20, [T20, T20, T20], 2, 180, false, false), 'oneEighty');
    assert.equal(effectOf(H('BULL'), [T20, T20, H('BULL')], 2, 170, false, true), 'bigFish');
    assert.equal(effectOf(H('D16'), [H('D16')], 0, 32, false, true), 'checkout');
    assert.equal(effectOf(T20, [T20], 0, 60, true, false), 'bust');
    assert.equal(effectOf(H('BULL'), [H('BULL')], 0, 50, false, false), 'bullseye');
    assert.equal(effectOf(H('5'), [H('5'), H('5'), H('5')], 2, 15, false, false), 'bed');
    assert.equal(inABed([H('5'), H('5'), H('T5')]), false);
    assert.equal(effectOf(T20, [T20], 0, 60, false, false), 'triple20');
    assert.equal(effectOf(H('20'), [T20, H('20'), H('20')], 2, 100, false, false), 'ton');
    assert.equal(effectOf(H('25'), [H('25')], 0, 25, false, false), 'bull');
    assert.equal(effectOf(H('T19'), [H('T19')], 0, 57, false, false), 'triple');
    assert.equal(effectOf(H('D3'), [H('D3')], 0, 6, false, false), 'double');
    assert.equal(
      effectOf({ n: 0, m: 0, pts: 0 }, [{ n: 0, m: 0, pts: 0 }], 0, 0, false, false),
      'miss',
    );
    assert.equal(effectOf(H('7'), [H('7')], 0, 7, false, false), null);
  });
});

// ------------------------------------------------------------------ over the network

describe('darts over the network', () => {
  let srv: TestServer;
  before(async () => {
    srv = await startServer();
  });
  after(async () => {
    await srv?.stop();
  });

  test(
    'darts: a phone aims and throws, the score counts, the turn passes on',
    { timeout: 40_000 },
    async () => {
      const { host, phones } = await setupTable(srv, ['Ada', 'Bo']);
      host.send({
        t: 'start',
        gameId: 'darts',
        settings: { mode: 'score', rounds: 1, steadiness: 'easy', throwTime: 30, caller: false },
      });
      const intro = await host.game('intro');
      assert.equal(intro.order.length, 2);
      host.send({ t: 'next' });
      const first = await host.game('board', (d: Msg) => d.phase === 'aim' && d.turn);
      const up = phones.find((p) => p.pid === first.turn.pid)!;
      const other = phones.find((p) => p.pid !== first.turn.pid)!;
      const tv = await up.ws.game('throw', (d: Msg) => d.ready);
      assert.equal(tv.dart, 0);
      await other.ws.game('wait', (d: Msg) => d.turn === up.pid);
      // nonsense is ignored, the aim goes to the TV
      up.ws.send({ t: 'game', a: 'throw', x: 'x', y: 0, power: 1, angle: 0, at: Date.now() });
      other.ws.send({ t: 'game', a: 'throw', x: 0, y: 0, power: 1, angle: 0, at: Date.now() });
      up.ws.send({ t: 'game', a: 'aim', x: 0, y: 0 });
      await host.event((e: Msg) => e.e === 'aim' && e.pid === up.pid);
      // a perfect flick at the bull: easy sway (≤ 5.6 mm) + noise stays in the 25 ring at least
      up.ws.send({ t: 'game', a: 'throw', x: 0, y: 0, power: 1, angle: 0, at: Date.now() });
      const fly = await host.game('board', (d: Msg) => d.phase === 'fly' && d.last);
      assert.equal(fly.last.pid, up.pid);
      assert.equal(fly.last.hit.n, 25, `the bull (${JSON.stringify(fly.last.at)})`);
      const row = fly.rows.find((r: Msg) => r.pid === up.pid);
      assert.equal(row.score, fly.last.hit.pts);
      // the next dart: a fresh sway, the dart in the board
      const next = await up.ws.game('throw', (d: Msg) => d.ready && d.dart === 1, 6000);
      assert.equal(next.hits.length, 1);
      // time's up for the other two darts? throw them quickly, off the board
      up.ws.send({ t: 'game', a: 'throw', x: 0, y: 229, power: 2.5, angle: 0, at: Date.now() });
      await up.ws.game('throw', (d: Msg) => d.ready && d.dart === 2, 6000);
      up.ws.send({ t: 'game', a: 'throw', x: 0, y: 229, power: 2.5, angle: 0, at: Date.now() });
      const end = await host.game('board', (d: Msg) => d.phase === 'turnEnd', 8000);
      assert.equal(end.board.length, 3);
      // the other player's turn
      const second = await host.game(
        'board',
        (d: Msg) => d.phase === 'aim' && d.turn?.pid === other.pid,
        8000,
      );
      assert.equal(second.board.length, 0, 'the darts were pulled');
      host.send({ t: 'abort' });
      await sleep(200);
      host.close();
      for (const p of phones) p.ws.close();
    },
  );

  test('darts: two bots play 301 to the end', { timeout: 120_000 }, async () => {
    const { host, phones } = await setupTable(srv, ['Bot0', 'Bot1']);
    const brains = phones.map((p) =>
      createBotBrain({ send: (m: BotMsg) => p.ws.send({ t: 'game', ...m }), speed: 0.2 }),
    );
    phones.forEach((p, i) =>
      p.ws.ws.on('message', (d) => brains[i].onMessage(JSON.parse(String(d)))),
    );
    host.send({
      t: 'start',
      gameId: 'darts',
      settings: {
        mode: '301',
        rounds: 2,
        doubleOut: false,
        steadiness: 'normal',
        throwTime: 20,
        caller: false,
      },
    });
    await host.game('intro');
    host.send({ t: 'next' });
    const done = await host.game('board', (d: Msg) => d.phase === 'done', 100_000);
    for (const r of done.rows) {
      assert.ok(r.darts >= 3 && r.darts <= 6, `two rounds of up to three darts (${r.darts})`);
      assert.ok(r.score < 301, 'the bots scored');
    }
    host.send({ t: 'abort' });
    await sleep(300);
    for (const b of brains) b.stop();
    host.close();
    for (const p of phones) p.ws.close();
  });
});
