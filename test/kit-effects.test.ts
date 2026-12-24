// The kit's status effects, loot and combos (shared/kit/effects.ts, loot.ts, combo.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rng } from '../shared/rng.ts';
import { EFFECTS, Effects, type EffectDef } from '../shared/kit/effects.ts';
import {
  Loot,
  ShuffleBag,
  behindOf,
  farSpawn,
  gapTo,
  pickSpawn,
  pickWeighted,
  shuffled,
} from '../shared/kit/loot.ts';
import { Combo, Multi, Streak, comeback } from '../shared/kit/combo.ts';

const near = (a: number, b: number, eps = 1e-9) =>
  assert.ok(Math.abs(a - b) <= eps, `${a} is not ${b}`);

test('effects: last their time, change the numbers, end with an event', () => {
  const fx = new Effects(EFFECTS);
  assert.equal(fx.mod('speed', 0), 1);
  fx.add('slow', 0);
  near(fx.mod('speed', 100), 0.55);
  fx.add('haste', 0);
  near(fx.mod('speed', 100), 0.55 * 1.45);
  assert.equal(fx.left('slow', 1000), 2000);
  assert.equal(fx.has('slow', 3000), false);
  near(fx.mod('speed', 3000), 1.45);
  assert.deepEqual(fx.step(3000), [{ e: 'end', kind: 'slow', stacks: 1, by: null }]);
  assert.deepEqual(fx.step(3001), []);
});

test('effects: refresh, extend, stack, keep', () => {
  const defs = {
    a: { ms: 1000 },
    b: { ms: 1000, again: 'extend', max: 2500 },
    c: { ms: 1000, again: 'stack', max: 2, mods: { damage: 1.5 } },
    d: { ms: 1000, again: 'keep' },
  } satisfies Record<string, EffectDef>;
  const fx = new Effects(defs);
  for (const k of ['a', 'b', 'c', 'd'] as const) {
    assert.equal(fx.add(k, 0), true);
    assert.equal(fx.add(k, 500), k !== 'd');
    fx.add(k, 600);
  }
  assert.equal(fx.left('a', 600), 1000);
  assert.equal(fx.left('b', 600), 2400);
  assert.equal(fx.left('c', 600), 1000);
  assert.equal(fx.left('d', 600), 400);
  assert.equal(fx.stacks('c', 600), 2);
  near(fx.mod('damage', 600), 2.25);
});

test('effects: burning pulses, no pulse is lost in a slow step, the culprit is known', () => {
  const count = (every: number) => {
    const fx = new Effects(EFFECTS);
    fx.add('burn', 0, { by: 'p1' });
    let n = 0;
    for (let t = 0; t <= 5000; t += every)
      for (const e of fx.step(t))
        if (e.e === 'pulse') {
          assert.equal(e.by, 'p1');
          n++;
        }
    return n;
  };
  assert.equal(count(33), 6);
  assert.equal(count(1700), 6);
});

test('effects: fire melts ice, ice puts out fire', () => {
  const fx = new Effects(EFFECTS);
  fx.add('freeze', 0);
  assert.equal(fx.mod('speed', 1), 0);
  fx.add('burn', 1);
  assert.equal(fx.has('freeze', 1), false);
  fx.add('freeze', 2);
  assert.equal(fx.has('burn', 2), false);
});

test('effects: a shield takes one bad thing (or a bullet) and is gone; good things pass', () => {
  const fx = new Effects(EFFECTS);
  fx.add('shield', 0);
  assert.equal(fx.add('haste', 0), true);
  assert.equal(fx.add('burn', 1), false);
  assert.equal(fx.has('burn', 1), false);
  assert.deepEqual(fx.step(2), [{ e: 'guard', kind: 'shield', stacks: 1, by: null }]);
  assert.equal(fx.add('burn', 3), true);
  assert.equal(fx.absorb(3), false);
  fx.add('shield', 4);
  assert.equal(fx.absorb(5), true);
  assert.equal(fx.has('shield', 5), false);
  fx.add('safe', 10);
  for (let k = 0; k < 5; k++) assert.equal(fx.add('slow', 11), false);
  assert.equal(fx.mod('taken', 11), 0);
  fx.cleanse();
  assert.equal(fx.has('burn', 11), false);
  assert.equal(fx.has('haste', 11), true);
});

test('effects: over the wire the screen knows the same', () => {
  const a = new Effects(EFFECTS);
  a.add('giant', 0);
  a.add('burn', 0);
  a.add('burn', 10);
  const b = new Effects(EFFECTS).unpack(JSON.parse(JSON.stringify(a.pack(20))));
  for (const t of [20, 2000, 6999, 7000]) {
    assert.equal(b.mod('size', t), a.mod('size', t));
    assert.equal(b.stacks('burn', t), a.stacks('burn', t));
  }
  assert.deepEqual(a.pack(9999), []);
});

test('loot: weights are kept over many rolls', () => {
  const r = rng(1);
  const n = { a: 0, b: 0, c: 0 };
  for (let k = 0; k < 20_000; k++)
    n[
      pickWeighted(r(), [
        ['a', 1],
        ['b', 3],
        ['c', 6],
      ])
    ]++;
  near(n.a / 20_000, 0.1, 0.02);
  near(n.c / 20_000, 0.6, 0.02);
  assert.equal(pickWeighted(0, [['x', 1]]), 'x');
  assert.equal(
    pickWeighted(0.5, [
      ['x', 0],
      ['y', 1],
    ]),
    'y',
  );
});

test('loot: the last one gets the good things more often', () => {
  const star = (behind: number) => {
    const box = new Loot({ coin: { w: 10 }, star: { w: 1, behind: 5 } });
    const r = rng(3);
    let n = 0;
    for (let k = 0; k < 5000; k++) if (box.roll(r, { behind }) === 'star') n++;
    return n / 5000;
  };
  near(star(0), 1 / 11, 0.02);
  near(star(1), 5 / 15, 0.03);
  assert.deepEqual([behindOf(1, 4), behindOf(4, 4), behindOf(1, 1)], [0, 1, 0.5]);
});

test('loot: pity – never more than so many boxes without it, for everybody alone', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const box = new Loot({ coin: { w: 100 }, star: { w: 0.5, pity: 6 } });
    const r = rng(seed);
    const dry: Record<string, number> = { a: 0, b: 0 };
    for (let k = 0; k < 400; k++) {
      const who = k % 3 ? 'a' : 'b';
      dry[who] = box.roll(r, { who }) === 'star' ? 0 : dry[who] + 1;
      assert.ok(dry[who] <= 6);
    }
  }
});

test('loot: not yet, not again, nothing left', () => {
  const box = new Loot({ a: { w: 1 }, b: { w: 1, from: 0.5 } });
  const r = rng(5);
  for (let k = 0; k < 50; k++) assert.equal(box.roll(r, { at: 0.4 }), 'a');
  for (let k = 0; k < 50; k++) assert.equal(box.roll(r, { not: ['a'] }), 'b');
  assert.equal(box.roll(r, { not: ['a', 'b'] }), null);
});

test('loot: the bag deals everything equally often and never twice in a row', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const bag = new ShuffleBag([1, 2, 3, 4], rng(seed));
    let last = 0;
    const n = [0, 0, 0, 0, 0];
    for (let k = 0; k < 40; k++) {
      const v = bag.next();
      assert.notEqual(v, last);
      last = v;
      n[v]++;
    }
    assert.deepEqual(n, [0, 10, 10, 10, 10]);
  }
  assert.equal(new ShuffleBag(['x'], rng(1)).next(), 'x');
  const list = [1, 2, 3, 4, 5];
  assert.deepEqual(
    shuffled(list, rng(2)).sort((a, b) => a - b),
    list,
  );
});

test('loot: places to appear at', () => {
  const places = [2, 8, 30].map((x) => ({ x, y: 0 }));
  const me = [{ x: 0, y: 0 }];
  for (let k = 0; k < 20; k++)
    assert.equal(pickSpawn(places, me, rng(k), { min: 6, max: 18 }).x, 8);
  assert.equal(pickSpawn(places, me, rng(1), { min: 20, max: 25 }).x, 30, 'far is good enough');
  assert.ok(places.includes(pickSpawn(places, me, rng(1), { min: 99 })), 'any is better than none');
  assert.equal(farSpawn(places, [...me, { x: 40, y: 0 }]).x, 30);
  assert.equal(gapTo(places[0], []), Infinity);
});

test('combo: grows while it goes on, ends by time or by a mistake', () => {
  const c = new Combo({ window: 1000, steps: [3, 5] });
  assert.deepEqual(
    [0, 1, 2, 3, 4, 5].map((k) => c.hit(k * 900, 10)),
    [10, 10, 20, 20, 30, 30],
  );
  near(c.left(5 * 900 + 250), 0.75);
  assert.equal(c.mult(5 * 900 + 1001), 1);
  assert.equal(c.hit(9000, 10), 10);
  c.hit(9001);
  c.break();
  assert.equal(c.mult(9002), 1);
  assert.equal(c.best, 6);
});

test('combo: streaks, multi hits, comeback', () => {
  const s = new Streak([3, 5]);
  assert.deepEqual(
    Array.from({ length: 11 }, () => s.good()),
    [0, 0, 3, 0, 5, 0, 0, 0, 0, 10, 0],
  );
  assert.equal(s.bad(), 11);
  assert.equal(s.now, 0);
  const m = new Multi(500);
  assert.deepEqual([m.hit(0), m.hit(400), m.hit(800), m.hit(2000)], [1, 2, 3, 1]);
  assert.equal(comeback(100, 100), 1);
  near(comeback(50, 100), 1.25);
  assert.equal(comeback(0, 0), 1);
});
