// Darts: the board, x01 scoring with bust and double out, checkout routes, the throw (its errors and
// the motion sensors), what a dart did (effects), and games over the network – a phone throwing,
// and bots to the end.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  POWER_OK,
  SECTORS,
  TIMING_OK,
  checkout,
  feedbackOf,
  fieldCentre,
  hitAt,
  hitLabel,
  inABed,
  landing,
  parseHit,
  targetAt,
  throwError,
  x01Step,
  type Hit,
  type ThrowInput,
} from '../shared/games/darts.ts';
import { DartGrip, IDEAL_SPEED } from '../shared/darts-throw.ts';
import type { ImuSample } from '../shared/bowling-swing.ts';
import { cleanInput, effectOf } from '../server/games/darts/index.ts';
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

  test('a tap snaps to the middle of its field', () => {
    assert.deepEqual(targetAt(...fieldCentre(20, 3)), fieldCentre(20, 3));
    assert.deepEqual(targetAt(3, 104), fieldCentre(20, 3));
    assert.deepEqual(targetAt(1, 1), [0, 0]);
    assert.deepEqual(hitAt(...targetAt(0, 12)!), { n: 25, m: 1, pts: 25 });
    assert.equal(targetAt(0, 228), null);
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

const PERFECT: ThrowInput = { power: 1, timing: 0, side: 0, shake: 0, swipe: false };

describe('darts: the throw', () => {
  test('a perfect throw only scatters; mistakes send it high, low or wide', () => {
    assert.deepEqual(throwError(PERFECT), [0, 0]);
    assert.deepEqual(
      throwError({ ...PERFECT, power: 1 + POWER_OK * 0.9, timing: TIMING_OK }),
      [0, 0],
    );
    assert.ok(throwError({ ...PERFECT, timing: 80 })[1] < -40, 'late: low');
    assert.ok(throwError({ ...PERFECT, timing: -80 })[1] > 40, 'early: high');
    assert.ok(throwError({ ...PERFECT, power: 0.8 })[1] < -10, 'soft: low');
    assert.ok(throwError({ ...PERFECT, power: 1.25 })[1] > 10, 'hard: high');
    assert.ok(throwError({ ...PERFECT, side: 3 })[0] > 20, 'twisted right');
    assert.deepEqual(landing([0, 103], PERFECT, 'normal'), [0, 103]);
    const [, y] = landing([0, 103], PERFECT, 'normal', [0, 1]);
    assert.equal(y, 112, 'one standard deviation of scatter (normal: 9 mm)');
    assert.equal(feedbackOf(PERFECT).power, 'perfect');
    assert.equal(feedbackOf({ ...PERFECT, timing: 90 }).timing, 'late');
    assert.equal(feedbackOf({ ...PERFECT, swipe: true }).timing, 'none');
  });

  test('the treble 20 is hard to hit: even good throws hit it only sometimes', () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const gauss = () => Math.sqrt(-2 * Math.log(rnd() || 1e-9)) * Math.cos(2 * Math.PI * rnd());
    let t20 = 0;
    const N = 4000;
    for (let i = 0; i < N; i++) {
      // a decent amateur: a bit off in every way
      const input = {
        power: 1 + gauss() * 0.07,
        timing: gauss() * 30,
        side: gauss() * 1,
        shake: 0.3,
        swipe: false,
      };
      const [x, y] = landing(fieldCentre(20, 3), input, 'normal', [gauss(), gauss()]);
      const h = hitAt(x, y);
      if (h.n === 20 && h.m === 3) t20++;
    }
    assert.ok(t20 / N > 0.05 && t20 / N < 0.3, `T20 rate ${t20 / N}`);
  });

  test('phone data is checked', () => {
    assert.equal(cleanInput({ power: 'x', timing: 0, side: 0, shake: 0 }), null);
    assert.deepEqual(cleanInput({ power: 9, timing: -9999, side: 1, shake: 2, swipe: 'yes' }), {
      power: 4,
      timing: -500,
      side: 1,
      shake: 1,
      swipe: false,
    });
  });
});

/** A throw as the phone's sensors see it: held still, pulled back, thrown, let go. */
function simulate(opts: { peak: number; releaseAfterPeak: number; yaw?: number; still?: number }) {
  const g = new DartGrip(0);
  const events: string[] = [];
  const s = (t: number, w: [number, number, number]): ImuSample => ({
    t,
    gx: w[0],
    gy: w[1],
    gz: w[2],
    // the phone upright, screen to the player: gravity along +y
    ax: 0,
    ay: 9.81,
    az: 0,
  });
  let t = 0;
  // held still (a tiny tremble)
  for (; t < 600; t += 16) {
    const e = g.push(s(t, [opts.still ?? 0.05, 0, 0]));
    if (e) events.push(e);
  }
  // pull back slowly, then the throw: the arm turns about the phone's x axis, peak at 800 ms
  const peakT = 800;
  let released: string | null = null;
  for (; t < 1100; t += 8) {
    const k = Math.exp(-(((t - peakT) / 70) ** 2));
    const w = t < 700 ? -1 : opts.peak * k;
    const e = g.push(s(t, [w, opts.yaw ?? 0, 0]));
    if (e) events.push(e);
    if (released === null && t >= peakT + opts.releaseAfterPeak) released = g.release(t);
  }
  return { result: g.result(), events, released, complete: g.complete };
}

describe('darts: the throw from the motion sensors', () => {
  test('steady, then the throw; the release timing and the power are measured', () => {
    const r = simulate({ peak: IDEAL_SPEED, releaseAfterPeak: 0 });
    assert.deepEqual(r.events, ['steady', 'moving']);
    assert.equal(r.released, 'throw');
    assert.ok(r.complete);
    assert.ok(Math.abs(r.result!.power - 1) < 0.05, `power ${r.result!.power}`);
    assert.ok(Math.abs(r.result!.timing) <= 8, `timing ${r.result!.timing}`);
    assert.ok(Math.abs(r.result!.side) < 0.5);
    const late = simulate({ peak: IDEAL_SPEED * 1.3, releaseAfterPeak: 60 }).result!;
    assert.ok(late.timing >= 55 && late.power > 1.2, JSON.stringify(late));
  });

  test('turning the phone about the vertical pulls the dart sideways', () => {
    // + rotation about "up" (y here) = to the left
    const left = simulate({ peak: IDEAL_SPEED, releaseAfterPeak: 0, yaw: 0.6 }).result!;
    assert.ok(left.side < -2, `side ${left.side}`);
  });

  test('letting go before the throw cancels; a shaky hand never gets steady', () => {
    const g = new DartGrip(0);
    for (let t = 0; t < 600; t += 16) g.push({ t, gx: 0.02, gy: 0, gz: 0, ax: 0, ay: 9.81, az: 0 });
    assert.equal(g.state, 'steady');
    assert.equal(g.release(620), 'cancel');
    const shaky = simulate({ peak: IDEAL_SPEED, releaseAfterPeak: 0, still: 0.6 });
    assert.ok(!shaky.events.includes('steady'));
    assert.equal(shaky.released, 'cancel');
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
        settings: { mode: 'score', rounds: 1, difficulty: 'easy', throwTime: 30, caller: false },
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
      const perfect = { power: 1, timing: 0, side: 0, shake: 0, swipe: false };
      // nonsense is ignored, the target and the grip go to the TV
      up.ws.send({ t: 'game', a: 'throw', x: 'x', y: 0, ...perfect });
      up.ws.send({ t: 'game', a: 'throw', x: 0, y: 0, ...perfect, power: 'hard' });
      other.ws.send({ t: 'game', a: 'throw', x: 0, y: 0, ...perfect });
      up.ws.send({ t: 'game', a: 'aim', x: 1, y: 2 });
      const aim = await host.event((e: Msg) => e.e === 'aim' && e.pid === up.pid);
      assert.deepEqual([aim.x, aim.y], [0, 0], 'snapped to the bull');
      up.ws.send({ t: 'game', a: 'grip', state: 'steady' });
      await host.event((e: Msg) => e.e === 'grip' && e.state === 'steady');
      // a perfect throw at the bull: only the scatter (easy: 6 mm) – it lands close
      up.ws.send({ t: 'game', a: 'throw', x: 0, y: 0, ...perfect });
      const fly = await host.game('board', (d: Msg) => d.phase === 'fly' && d.last);
      assert.equal(fly.last.pid, up.pid);
      assert.ok(
        Math.hypot(...(fly.last.at as [number, number])) < 50,
        `near the bull (${fly.last.at})`,
      );
      const row = fly.rows.find((r: Msg) => r.pid === up.pid);
      assert.equal(row.score, fly.last.hit.pts);
      // the next dart, the first one in the board
      const next = await up.ws.game('throw', (d: Msg) => d.ready && d.dart === 1, 6000);
      assert.equal(next.hits.length, 1);
      // let go far too early: way over the board
      const wild = { ...perfect, timing: -400, power: 3 };
      up.ws.send({ t: 'game', a: 'throw', x: 0, y: 0, ...wild });
      const over = await up.ws.game('throw', (d: Msg) => d.ready && d.dart === 2, 6000);
      assert.equal(over.hits[1].hit.m, 0, 'off the board');
      up.ws.send({ t: 'game', a: 'throw', x: 0, y: 0, ...wild });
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
