// The kit's referees: waves (waves.ts), zones (zones.ts) and objectives (objectives.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rng } from '../shared/rng.ts';
import {
  Pacer,
  WaveDirector,
  planWave,
  type WaveEvent,
  type WaveRules,
} from '../shared/kit/waves.ts';
import {
  CapturePoint,
  Hill,
  dangerAt,
  dangerHits,
  planSafeZone,
  safeZoneAt,
  shockwave,
  strikes,
  warnBlink,
  PHASES,
  type Danger,
} from '../shared/kit/zones.ts';
import {
  Checkpoints,
  Collection,
  Escort,
  Flags,
  LapCounter,
  LastStanding,
  MatchClock,
} from '../shared/kit/objectives.ts';
import { inShape } from '../shared/kit/geom.ts';

type Kind = 'rat' | 'wasp' | 'troll' | 'dragon';
const RULES: WaveRules<Kind> = {
  foes: {
    rat: { cost: 1 },
    wasp: { cost: 2, from: 2 },
    troll: { cost: 6, from: 4, weight: 0.5, max: 2 },
    dragon: { cost: 30, boss: true },
  },
};

test('waves: within the budget, unlocks, limits, bosses, a gentle start – for many seeds', () => {
  for (let seed = 1; seed <= 100; seed++)
    for (const n of [1, 2, 4, 5, 9, 10]) {
      const w = planWave(RULES, n, { players: 1 + (seed % 6), rnd: rng(seed) });
      const kinds = w.queue.map((q) => q.kind);
      const common = kinds.filter((k) => k !== 'dragon');
      const cost = common.reduce((a, k) => a + RULES.foes[k].cost, 0);
      const budget = (6 + 4 * n) * (0.7 + 0.3 * (1 + (seed % 6))) * (n % 5 ? 1 : 0.6);
      assert.ok(cost <= budget && cost > budget - 2, `${cost} of ${budget}`);
      for (const k of common) assert.ok((RULES.foes[k].from ?? 1) <= n);
      assert.ok(kinds.filter((k) => k === 'troll').length <= 2);
      assert.equal(w.boss, n % 5 ? null : 'dragon');
      assert.equal(kinds.filter((k) => k === 'dragon').length, n % 5 ? 0 : 1);
      assert.notEqual(kinds[0], 'troll');
      w.queue.forEach((q, i) => assert.ok(!i || q.at > w.queue[i - 1].at));
    }
});

test('waves: more players and more skill mean more of them; never an empty wave', () => {
  const size = (players: number, skill: number) =>
    planWave(RULES, 3, { players, skill, rnd: rng(1) }).queue.length;
  assert.ok(size(4, 1) > size(1, 1));
  assert.ok(size(2, 1.5) > size(2, 0.7));
  assert.equal(size(1, 0), 1);
});

test('waves: the director sends all of them in, waits when it is full, ends after the last wave', () => {
  const d = new WaveDirector(RULES, {
    players: 2,
    rnd: rng(3),
    waves: 5,
    maxAlive: 4,
    breakMs: 1000,
  });
  const all: WaveEvent<Kind>[] = [];
  let alive = 0;
  let now = 0;
  assert.deepEqual(d.step(now, 0), []);
  assert.equal(d.nextAt, 1000);
  while (d.phase !== 'over' && now < 1e6) {
    now += 50;
    // one is beaten every half second
    if (alive && now % 500 === 0) alive--;
    for (const e of d.step(now, alive)) {
      all.push(e);
      if (e.e === 'spawn') alive++;
    }
    assert.ok(alive <= 4);
  }
  const waves = all.filter((e) => e.e === 'wave');
  assert.deepEqual(
    waves.map((e) => e.n),
    [1, 2, 3, 4, 5],
  );
  for (const w of waves)
    assert.equal(all.filter((e) => e.e === 'spawn' && e.n === w.n).length, w.count);
  assert.deepEqual(all.at(-1), { e: 'clear', n: 5, last: true });
  assert.deepEqual(d.step(now + 9999, 0), []);
});

test('waves: nobody has to wait for the next one when the field is empty', () => {
  const d = new WaveDirector(RULES, { players: 1, rnd: rng(1), breakMs: 0 });
  let spawns = 0;
  let now = 0;
  for (; d.n < 2; now += 33) spawns += d.step(now, 0).filter((e) => e.e === 'spawn').length;
  assert.ok(now < 33 * (spawns + 3));
});

test('waves: the pacer follows the players, within its limits', () => {
  const p = new Pacer();
  for (let k = 0; k < 30; k++) p.report({ health: 1 });
  assert.equal(p.skill, 1.7);
  const one = p.report({ health: 0, downs: 5, slow: 2 });
  assert.ok(one >= 1.7 * 0.8 - 1e-9, 'no jump');
  for (let k = 0; k < 30; k++) p.report({ health: 0.1, downs: 3 });
  assert.equal(p.skill, 0.6);
});

test('zones: capture, contest, lose, take over', () => {
  const p = new CapturePoint({ x: 0, y: 0, r: 2 }, { seconds: 2 });
  const run = (s: number, sides: string[]) => {
    const ev: string[] = [];
    for (let k = 0; k < Math.round(s * 20); k++) {
      const e = p.step(1 / 20, sides);
      if (e) ev.push(e);
    }
    return ev;
  };
  assert.deepEqual(run(1, ['red']), []);
  assert.equal(p.taker, 'red');
  assert.deepEqual(run(5, ['red', 'blue']), []);
  assert.equal(p.contested, true);
  assert.ok(Math.abs(p.progress - 0.5) < 1e-6, 'nothing moves');
  assert.deepEqual(run(1.2, ['red']), ['taken']);
  assert.equal(p.owner, 'red');
  run(1, ['blue']);
  assert.equal(p.owner, 'red');
  run(1, []);
  assert.ok(p.progress > 0.95, 'left alone it goes back to its owner');
  assert.deepEqual(run(4.3, ['blue']), ['lost', 'taken']);
  assert.equal(p.owner, 'blue');
  run(3, ['red', 'red']);
  assert.equal(p.owner, 'red', 'two are faster');
  assert.equal(
    p.inside([
      { x: 1, y: 1 },
      { x: 3, y: 0 },
    ]).length,
    1,
  );
});

test('zones: half a capture melts away', () => {
  const p = new CapturePoint({ x: 0, y: 0, r: 2 }, { seconds: 2 });
  for (let k = 0; k < 10; k++) p.step(0.1, ['red']);
  for (let k = 0; k < 11; k++) p.step(0.1, []);
  assert.equal(p.progress, 0);
  assert.equal(p.taker, null);
});

test('zones: king of the hill', () => {
  const h = new Hill(3);
  for (let k = 0; k < 20; k++) h.step(0.1, ['a', 'b']);
  assert.equal(h.holder, null);
  let winner: ReturnType<Hill['step']> = null;
  let n = 0;
  while (winner === null && n++ < 100) winner = h.step(0.1, ['b']);
  assert.equal(winner, 'b');
  assert.ok(n === 30 || n === 31);
  assert.equal(h.step(0.1, ['b']), null, 'one wins once');
});

test('zones: every circle of the safe zone lies in the one before, and it never jumps', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const plan = planSafeZone({ w: 60, h: 34 }, rng(seed));
    plan.circles.forEach((c, i) => {
      assert.ok(c.x >= 0 && c.x <= 60 && c.y >= 0 && c.y <= 34);
      const a = plan.circles[i - 1];
      if (a) assert.ok(Math.hypot(a.x - c.x, a.y - c.y) + c.r <= a.r + 1e-9);
    });
    let last = safeZoneAt(plan, 0);
    assert.equal(last.shrinking, false);
    for (let t = 100; t < 130_000; t += 100) {
      const z = safeZoneAt(plan, t);
      assert.ok(z.r <= last.r + 1e-9);
      assert.ok(Math.hypot(z.x - last.x, z.y - last.y) < 0.6);
      assert.ok(z.dmg >= last.dmg);
      last = z;
    }
    assert.equal(last.next, null);
    assert.equal(last.left, 0);
  }
  const plan = planSafeZone({ w: 60, h: 34 }, rng(1));
  assert.equal(safeZoneAt(plan, 5000).left, PHASES[0].hold - 5000);
  assert.equal(safeZoneAt(plan, 25_000).shrinking, true);
});

test('zones: danger warns first, then hurts, then is gone', () => {
  const d: Danger = { shape: { kind: 'circle', x: 0, y: 0, r: 2 }, at: 1000, warn: 800, live: 200 };
  const b = { x: 2.2, y: 0, r: 0.3 };
  assert.deepEqual(dangerAt(d, 1400), { state: 'warn', k: 0.5 });
  assert.equal(dangerHits(d, 1400, b), false);
  assert.equal(dangerHits(d, 1850, b), true);
  assert.equal(dangerHits(d, 1850, { ...b, x: 2.4 }), false);
  assert.equal(dangerAt(d, 2000).state, 'gone');
  let n = 0;
  for (let t = 1000; t < 3000; t += 33) if (strikes(d, t, t + 33)) n++;
  assert.equal(n, 1);
  for (let k = 0; k <= 1; k += 0.01) assert.ok(warnBlink(k) >= 0.35 && warnBlink(k) <= 1);
});

test('zones: a shock wave passes everybody once', () => {
  const touched = (d: number) => {
    let ms = 0;
    for (let t = 0; t < 4000; t += 10) {
      const s = shockwave({ x: 0, y: 0 }, 500, t, { speed: 5, range: 6 });
      if (s && inShape(s, d, 0)) ms += 10;
    }
    return ms;
  };
  assert.ok(Math.abs(touched(3) - 120) <= 20);
  assert.equal(touched(6.5), 0);
});

test('objectives: laps count only with all checkpoints', () => {
  const l = new LapCounter(800);
  for (let s = 750; s < 800; s += 10) assert.equal(l.see(s), false);
  assert.equal(l.see(5), true, 'over the start line');
  assert.equal(l.lap, 0);
  l.see(795);
  l.see(5);
  assert.equal(l.lap, 0, 'back and forth over the line earns nothing');
  assert.equal(l.see(400), false, 'cut across');
  for (let s = 5; s < 800; s += 30) l.see(s);
  assert.equal(l.see(3), true);
  assert.equal(l.lap, 1);
  assert.equal(l.dist(50), 850);
});

test('objectives: gates in order, none is jumped over', () => {
  const gates = [
    { x: 5, y: 0, r: 1 },
    { x: 5, y: 9, r: 1 },
  ];
  const c = new Checkpoints(gates, 2);
  assert.equal(c.see({ x: 5, y: 9 }), null, 'the second gate first');
  assert.equal(c.see({ x: 0, y: 0 }), null);
  assert.equal(c.see({ x: 10, y: 0 }), 'gate', 'through it in one fast step');
  const before = c.rank({ x: 10, y: 0 });
  assert.ok(c.rank({ x: 5, y: 7 }) > before);
  c.jump();
  assert.equal(c.see({ x: 5, y: 9 }), 'lap');
  assert.equal(c.lap, 1);
  c.see({ x: 5, y: 0 });
  assert.equal(c.see({ x: 5, y: 9 }), 'done');
  assert.equal(c.next, null);
  assert.equal(c.see({ x: 5, y: 0 }), null);
});

test('objectives: the flag is taken, dropped, returned and brought home', () => {
  const f = new Flags({ red: { x: 0, y: 0 }, blue: { x: 20, y: 0 } });
  const r1 = { pid: 'r1', side: 'red', x: 20, y: 0, out: false };
  const b1 = { pid: 'b1', side: 'blue', x: 10, y: 5, out: false };
  const ps = [r1, b1];
  const kinds = (now: number) => f.step(now, ps).map((e) => `${e.e} ${e.flag} ${e.pid}`);
  assert.deepEqual(kinds(0), ['take blue r1']);
  r1.x = 10;
  assert.deepEqual(kinds(100), []);
  assert.equal(f.carriedBy('r1')!.x, 10);
  r1.out = true;
  assert.deepEqual(kinds(200), ['drop blue r1']);
  b1.y = 0;
  assert.deepEqual(kinds(300), ['return blue b1']);
  // once more, and home with it – but only while the own flag is there
  r1.out = false;
  r1.x = 20;
  assert.deepEqual(kinds(400), ['take blue r1']);
  b1.x = 0;
  assert.deepEqual(kinds(500), ['take red b1']);
  r1.x = 0;
  assert.deepEqual(kinds(600), []);
  b1.out = true;
  b1.x = 0;
  assert.deepEqual(kinds(700), ['drop red b1', 'return red r1', 'score blue r1']);
  assert.ok(f.flags.every((x) => f.isHome(x)));
});

test('objectives: a dropped flag goes home by itself, also when the carrier left', () => {
  const f = new Flags({ red: { x: 0, y: 0 }, blue: { x: 20, y: 0 } }, { backMs: 1000 });
  f.step(0, [{ pid: 'r', side: 'red', x: 20, y: 0 }]);
  f.step(10, [{ pid: 'r', side: 'red', x: 9, y: 0 }]);
  assert.equal(f.step(20, [])[0].e, 'drop');
  assert.equal(f.flags[1].x, 9);
  assert.deepEqual(f.step(1000, []), []);
  assert.deepEqual(f.step(1020, []), [{ e: 'return', flag: 'blue', pid: null }]);
});

test('objectives: collect, carry, bank, drop', () => {
  const c = new Collection(10, 4);
  assert.equal(c.take('a', 3), 3);
  assert.equal(c.take('a', 3), 1, 'the hands are full');
  assert.equal(c.drop('a', 0.5), 2);
  assert.equal(c.bank('a', 'red'), 2);
  assert.equal(c.winner, null);
  for (let k = 0; k < 2; k++) {
    c.take('b', 4);
    c.bank('b', 'red');
  }
  assert.equal(c.winner, 'red');
  const now = new Collection(2);
  now.take('x');
  now.take('x');
  assert.equal(now.winner, 'x');
});

test('objectives: the cart moves with an escort, stands with an enemy, arrives', () => {
  const e = new Escort(
    [
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 4, y: 3 },
    ],
    { speed: 1, back: 0.5 },
  );
  assert.equal(e.length, 7);
  assert.equal(e.step(1, []), 'waits');
  assert.equal(e.step(2, [{ x: 1, y: 0 }]), 'moves');
  assert.equal(e.at.x, 2);
  assert.equal(e.step(1, [e.at], [e.at]), 'blocked');
  e.step(1, []);
  assert.equal(e.at.x, 1.5);
  for (let k = 0; k < 100; k++) e.step(0.1, [e.at]);
  assert.equal(e.step(0.1, [e.at]), 'there');
  assert.deepEqual({ x: e.at.x, y: e.at.y }, { x: 4, y: 3 });
});

test('objectives: places of the last one standing, alone and in teams', () => {
  const l = new LastStanding(['a', 'b', 'c', 'd']);
  l.out('c', 100);
  l.out('a', 200);
  l.out('d', 200);
  l.out('d', 300);
  assert.equal(l.over(), true);
  assert.deepEqual(Object.fromEntries(l.places()), { a: 2, b: 1, c: 4, d: 2 });
  const t = new LastStanding(['a', 'b', 'c']);
  assert.equal(
    t.over((p) => (p === 'c' ? 'blue' : 'red')),
    false,
  );
  t.out('c', 1);
  assert.equal(
    t.over((p) => (p === 'c' ? 'blue' : 'red')),
    true,
  );
});

test('objectives: the clock, a tie, sudden death', () => {
  const c = new MatchClock({ ms: 1000, suddenMs: 500 });
  assert.equal(c.step(0, true), 'play');
  assert.equal(c.left(400), 600);
  assert.equal(c.step(1000, true), 'sudden');
  assert.equal(c.left(1100), 400);
  assert.equal(c.step(1200, false), 'over', 'the next point wins');
  const d = new MatchClock({ ms: 1000 });
  d.step(0, true);
  d.add(500);
  assert.equal(d.step(1200, true), 'play');
  assert.equal(d.step(1500, true), 'over');
});
