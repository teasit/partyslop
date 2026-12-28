// Drahtseilakt: the balancing act (shared/games/rope.ts), the gusts, a round on the server class, the
// bot and a round over the network with bots.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  backTo,
  BTN_WALK,
  CLEAN_PTS,
  FALL_S,
  makeCourse,
  makeTroubles,
  newWalker,
  packWalker,
  PLACE_PTS,
  ROPES,
  ropeAt,
  ropesDone,
  ROUND_S,
  START_D,
  steady,
  stepWalker,
  swell,
  troubleText,
  unpackWalker,
  WALK_MAX,
  WINDS,
  type Trouble,
  type Walker,
} from '../shared/games/rope.ts';
import { rng } from '../shared/rng.ts';
import { botPole } from '../server/games/rope/bot.ts';
import { createBotBrain, type BotMsg } from '../server/botbrain.ts';
import { startServer, setupTable, type Msg, type TestServer } from './helpers.ts';

const DT = 0.05;
const C = makeCourse(18);

/** Runs a walker for `sec` seconds; `play` moves the pole and the feet before every step. */
function run(
  s: Walker,
  sec: number,
  troubles: Trouble[] = [],
  play: (s: Walker, t: number) => Partial<Walker> = () => ({}),
) {
  for (let t = 0; t < sec - 1e-9 && !s.fell; t += DT)
    s = stepWalker({ ...s, ...play(s, t) }, DT, t, C, troubles, 0);
  return s;
}
const hold = (s: Walker) => ({ pole: steady(s.a, s.w) });
const on = (more: Partial<Walker>): Walker => ({ ...newWalker(), d: 5, ...more });

test('rope: the course – three ropes, roofs between them, back to the roof before the rope', () => {
  assert.equal(C.starts.length, ROPES);
  assert.equal(ropeAt(C, START_D), -1, 'the start is a roof');
  assert.equal(ropeAt(C, 5), 0);
  assert.equal(ropeAt(C, 19), -1, 'the roof after the first rope');
  assert.equal(ropeAt(C, C.goal), -1);
  assert.equal(backTo(C, 5), START_D);
  const back = backTo(C, C.starts[1] + 3);
  assert.ok(back < C.starts[1] && ropeAt(C, back) === -1, 'on the roof, not on a rope');
  assert.deepEqual([ropesDone(C, 17), ropesDone(C, 18), ropesDone(C, C.goal)], [0, 1, ROPES]);
});

test('rope: a lean grows by itself, to the side it began', () => {
  for (const side of [-1, 1]) {
    const s = run(on({ a: 0.1 * side }), 10);
    assert.ok(s.fell > 0, 'falls without the pole');
    assert.equal(Math.sign(s.a), side);
  }
});

test('rope: tilting the pole to the right pushes to the right', () => {
  assert.ok(run(on({}), 0.5, [], () => ({ pole: 0.5 })).a > 0);
  assert.ok(run(on({}), 0.5, [], () => ({ pole: -0.5 })).a < 0);
});

test('rope: walking takes a moment to get going, stops when the button is let go', () => {
  const go = () => ({ walk: true });
  const s = run(on({}), 0.5, [], (w) => ({ ...hold(w), ...go() }));
  assert.ok(s.v > 0.2 && s.v < WALK_MAX);
  assert.equal(run(s, 1, [], (w) => ({ ...hold(w), walk: false })).v, 0);
});

test('rope: solid ground – on a roof nobody tips, whatever blows', () => {
  const storm: Trouble = { kind: 'gust', at: 0, dur: 5, power: 2 };
  const s = run({ ...newWalker(), a: 0.5 }, 3, [storm]);
  assert.equal(s.fell, 0);
  assert.ok(Math.abs(s.a) < 0.01);
});

test('rope: a gust pushes to its side, less while standing still', () => {
  const gust = (power: number): Trouble => ({ kind: 'gust', at: 0, dur: 2, power });
  assert.ok(run(on({}), 0.5, [gust(1)]).a > 0);
  assert.ok(run(on({}), 0.5, [gust(-1)]).a < 0);
  const fast = run(on({ v: WALK_MAX, walk: true }), 0.5, [gust(1)]).a;
  assert.ok(fast > run(on({}), 0.5, [gust(1)]).a * 1.5);
  assert.equal(troubleText(gust(1)), 'rope.board.gustLeft', 'to the right: it comes from the left');
});

test('rope: a swinging rope throws to both sides', () => {
  const shake: Trouble = { kind: 'shake', at: 0, dur: 3, power: 1 };
  const seen: number[] = [];
  run(on({}), 2.8, [shake], (s) => (seen.push(s.w), hold(s)));
  assert.ok(Math.max(...seen) > 0.1 && Math.min(...seen) < -0.1);
});

test('rope: the gusts of a round – the same for the same seed, one after the other, more in a storm', () => {
  for (const wind of WINDS) {
    const list = makeTroubles(7, ROUND_S, wind, 1);
    assert.deepEqual(list, makeTroubles(7, ROUND_S, wind, 1));
    assert.ok(list[0].at >= 4, 'a moment of peace first');
    for (let i = 1; i < list.length; i++)
      assert.ok(list[i].at > list[i - 1].at + list[i - 1].dur + 2, 'time to recover');
    assert.ok(list.some((x) => x.kind === 'shake'));
    const gusts = list.filter((x) => x.kind === 'gust');
    assert.ok(gusts.some((x) => x.power > 0) && gusts.some((x) => x.power < 0), 'both sides');
  }
  const n = (w: (typeof WINDS)[number]) => makeTroubles(7, ROUND_S, w, 1).length;
  assert.ok(n('storm') > n('breeze'));
  const x: Trouble = { kind: 'gust', at: 2, dur: 1, power: 1 };
  assert.deepEqual([swell(x, 1.9), swell(x, 2.5), swell(x, 3)], [0, 1, 0]);
});

test('rope: playable – with late, shaky hands; stopping for the gusts saves falls', () => {
  /** falls on the way across: hands 300 ms late and off by up to 0.2 */
  const cross = (seed: number, careful: boolean) => {
    const rnd = rng(seed);
    const troubles = makeTroubles(seed, 600, 'windy', 1);
    let s = newWalker();
    let falls = 0;
    const seen: Walker[] = [];
    for (let t = 0; s.d < C.goal; t += DT) {
      assert.ok(t < 600, 'gets there at all');
      seen.push(s);
      const late = seen[Math.max(0, seen.length - 7)];
      const pole = Math.max(-1, Math.min(1, steady(late.a, late.w) + (rnd() - 0.5) * 0.4));
      const blows = troubles.some((x) => t > x.at - 0.8 && t < x.at + x.dur);
      s = stepWalker({ ...s, pole, walk: !careful || !blows }, DT, t, C, troubles, seed % 8);
      if (s.fell < FALL_S) continue;
      falls++;
      s = { ...newWalker(), d: backTo(C, s.d) };
    }
    return falls;
  };
  const sum = (careful: boolean) =>
    Array.from({ length: 30 }, (_, i) => cross(i + 1, careful)).reduce((a, b) => a + b, 0);
  const careful = sum(true),
    rushed = sum(false);
  assert.ok(careful <= 15, `careful: hardly a fall (${careful} in 30 rounds)`);
  assert.ok(rushed >= 30 && rushed > careful * 2, `rushed: some in every round (${rushed})`);
});

test('rope: the way over the wire', () => {
  const s = on({ v: 1.25, a: -0.333, w: 0.5, pole: 0.75, walk: true, fell: 0.4, off: true });
  assert.deepEqual(unpackWalker(packWalker(s)), s);
  assert.ok(packWalker(on({ fell: 0.001 }))[6] > 0, 'just fallen is fallen');
});

test('rope: the bot holds against the lean', () => {
  assert.ok(botPole(0.5, 0, 1, 0.5) < 0);
  assert.ok(botPole(-0.5, 0, 0, 0.5) > 0);
  assert.ok(Math.abs(botPole(1, 3, 1, 0)) <= 1);
});

describe('rope over the network', () => {
  let srv: TestServer;
  before(async () => {
    srv = await startServer({ env: { BETA_GAMES: '1' } });
  });
  after(async () => {
    await srv?.stop();
  });

  const settings = { rounds: 1, length: 12, wind: 'breeze', control: 'free' };
  const isTick = (e: Msg) => e.e === 'tick';

  test('views, a pad, bad messages, a phone that goes', { timeout: 40_000 }, async () => {
    const { host, phones } = await setupTable(srv, ['Ada', 'Bo']);
    host.send({ t: 'start', gameId: 'rope', settings });
    await host.game('intro');
    host.send({ t: 'next' });
    const play = await host.game('play');
    assert.equal(play.order.length, 2);
    const [ada, bo] = phones;
    const mine = await ada.ws.game('play');
    assert.equal(mine.me, ada.pid);
    const me = play.order.indexOf(ada.pid);
    // before the start signal nobody moves
    ada.ws.send({ t: 'game', a: 'pad', x: 0, y: 0, p: 0, b: BTN_WALK });
    const early = await host.event(isTick, 3000);
    assert.equal(early.p[me][0], START_D * 100);
    ada.ws.send({ t: 'game', a: 'pad', x: 'nonsense', b: { no: 1 } });
    ada.ws.send({ t: 'game', a: 'fly', d: 99 });
    ada.ws.send({ t: 'game', a: 'pad', x: 99, y: 0, p: 0, b: BTN_WALK });
    const held = await host.event((e: Msg) => isTick(e) && e.p[me][4] !== 0, 3000);
    assert.equal(held.p[me][4], 100, 'the pole goes no further than 1');
    // full tilt to the right on the rope: down, and back on the roof
    await host.event((e: Msg) => e.e === 'fall' && e.pid === ada.pid, 15_000, 'falls');
    await ada.ws.event((e: Msg) => e.e === 'fall', 3000);
    ada.ws.send({ t: 'game', a: 'pad', x: 0, y: 0, p: 0, b: 0 });
    const back = await host.event((e: Msg) => isTick(e) && !e.p[me][6], 6000, 'up again');
    assert.equal(back.p[me][0], START_D * 100);
    // a phone that is gone: its walker waits
    bo.ws.close();
    const gone = await host.event((e: Msg) => isTick(e) && e.p[1 - me][7] === 1, 5000, 'waits');
    assert.equal(gone.p[1 - me][6], 0);
    host.close();
    ada.ws.close();
  });

  test('bots play a round to the podium', { timeout: 180_000 }, async () => {
    const names = Array.from({ length: 8 }, (_, i) => `Bot${i}`);
    const { host, phones } = await setupTable(srv, names);
    const brains = phones.map((p) =>
      createBotBrain({ send: (m: BotMsg) => p.ws.send({ t: 'game', ...m }), speed: 1 }),
    );
    phones.forEach((p, i) =>
      p.ws.ws.on('message', (d) => brains[i].onMessage(JSON.parse(String(d)))),
    );
    host.send({ t: 'start', gameId: 'rope', settings });
    await host.game('intro');
    host.send({ t: 'next' });
    await host.event((e: Msg) => e.e === 'trouble', 30_000, 'something blows');
    const brk = await host.game('break', () => true, 170_000);
    assert.equal(brk.results.length, 8);
    assert.equal(brk.last, true);
    const there = brk.results.filter((r: Msg) => r.time !== null);
    assert.ok(there.length >= 1, 'somebody made it');
    there.forEach((r: Msg, i: number) => {
      assert.equal(r.place, i + 1);
      assert.equal(r.pts, PLACE_PTS[i] + (r.falls ? 0 : CLEAN_PTS));
      if (i) assert.ok(r.time >= there[i - 1].time);
    });
    for (const r of brk.results.slice(there.length)) assert.equal(r.pts, r.ropes);
    for (const b of brains) b.stop();
    host.close();
    for (const p of phones) p.ws.close();
  });
});
