// ⏬ How much picture a device manages (client/js/common/quality.ts).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { keepSharp, MIN_SIDE, Quality } from '../client/js/common/quality.ts';

const kept = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => kept.get(k) ?? null,
  setItem: (k: string, v: string) => kept.set(k, v),
};
beforeEach(() => kept.clear());

/** `s` seconds with a frame every `ms` (a list: per level of the picture, best first). */
const run = (q: Quality, s: number, ms: number | number[]) => {
  for (let t = 0; t < s * 1000;) {
    const now = typeof ms === 'number' ? ms : ms[q.picture];
    q.frame(now);
    t += now;
  }
};
/** a weak graphics chip: every step of the picture makes its frames shorter, none short enough */
const WEAK = [40, 34, 28];

test('quality: a device that keeps up keeps everything', () => {
  const seen: number[] = [];
  const q = new Quality('a', 3, (l) => seen.push(l));
  run(q, 60, 16.7);
  assert.equal(q.level, 0);
  assert.equal(q.lean, false);
  assert.equal(q.skip(), false);
  assert.deepEqual(seen, []);
});

test('quality: missed frames cost pixels first, then every second frame', () => {
  const seen: number[] = [];
  const q = new Quality('a', 3, (l) => seen.push(l));
  run(q, 20, WEAK);
  // the last step keeps the leanest picture: nothing more to apply
  assert.deepEqual(seen, [1, 2]);
  assert.equal(q.level, 3);
  assert.equal(q.picture, 2);
  assert.deepEqual([q.skip(), q.skip(), q.skip(), q.skip()], [true, false, true, false]);
  // smooth at half the frames says nothing about all of them
  run(q, 120, 16.7);
  assert.equal(q.level, 3);
});

test('quality: the first moment, a hiccup and a hidden tab do not count', () => {
  const q = new Quality('a', 3, () => {});
  run(q, 1.4, 100);
  run(q, 5, 16.7);
  run(q, 1, 60);
  run(q, 5, 16.7);
  for (let i = 0; i < 20; i++) q.frame(4000);
  assert.equal(q.level, 0);
});

test('quality: goes up after a smooth while; when that was too much, the next try waits longer', () => {
  const seen: number[] = [];
  const q = new Quality('a', 3, (l) => seen.push(l));
  run(q, 4.5, 30);
  assert.equal(q.level, 1);
  run(q, 12, 16.7);
  assert.equal(q.level, 0);
  run(q, 3, 30);
  assert.equal(q.level, 1);
  run(q, 30, 16.7);
  assert.equal(q.level, 1, 'not yet');
  run(q, 15, 16.7);
  assert.equal(q.level, 0);
  assert.deepEqual(seen, [1, 0, 1, 0]);
});

test('quality: the level is remembered for a day, per stage', () => {
  run(new Quality('a', 3, () => {}), 20, WEAK);
  assert.equal(new Quality('a', 3, () => {}).level, 3);
  assert.equal(new Quality('a', 2, () => {}).level, 2, 'a stage with fewer levels');
  assert.equal(new Quality('b', 3, () => {}).level, 0);
  const [, , rules] = kept.get('pp.quality.a')!.split('@');
  kept.set('pp.quality.a', `3@${Date.now() - 25 * 3600 * 1000}@${rules}`);
  assert.equal(new Quality('a', 3, () => {}).level, 0);
  kept.set('pp.quality.a', 'nonsense');
  assert.equal(new Quality('a', 3, () => {}).level, 0);
  // found by the rules before (they took pixels that did not help): not trusted
  kept.set('pp.quality.a', `3@${Date.now()}`);
  assert.equal(new Quality('a', 3, () => {}).level, 0);
});

test('quality: a device that is no faster with fewer pixels gets them all back', () => {
  // a browser that saves the battery at 30 pictures a second, a slow processor: whatever is drawn
  const seen: number[] = [];
  const q = new Quality('a', 3, (l) => seen.push(l));
  run(q, 20, 30);
  assert.deepEqual(seen, [1, 2, 0], 'down to the leanest picture, no gain: back to all of it');
  assert.equal(q.level, 0);
  assert.equal(q.lean, false);
  assert.equal(q.skip(), false, 'and not every second frame of a device that only has 30');
  run(q, 120, 30);
  assert.deepEqual(seen, [1, 2, 0], 'it stays there');
  // the next stage of the day does not try again …
  const next = new Quality('a', 3, (l) => seen.push(l));
  run(next, 60, 30);
  assert.equal(next.level, 0);
  assert.deepEqual(seen, [1, 2, 0]);
  // … the next day's does
  const [, , rules] = kept.get('pp.quality.a')!.split('@');
  kept.set('pp.quality.a', `-1@${Date.now() - 25 * 3600 * 1000}@${rules}`);
  const tomorrow = new Quality('a', 3, () => {});
  run(tomorrow, 5, 30);
  assert.equal(tomorrow.level, 1);
  // a picture kept from earlier today was found to help: nothing is judged from there
  kept.clear();
  run(new Quality('c', 3, () => {}), 4.5, WEAK);
  const later = new Quality('c', 3, () => {});
  assert.equal(later.level, 1);
  run(later, 20, 30);
  assert.equal(later.level, 3);
});

test('quality: every second picture of a 90 Hz screen is not slow', () => {
  const q = new Quality('a', 3, () => {});
  run(q, 60, 1000 / 45);
  assert.equal(q.level, 0, '45 a second, evenly');
  run(q, 3, 1000 / 40);
  assert.equal(q.level, 1, '40 a second is');
});

test('quality: a slow phone keeps a picture, not mush', () => {
  // a phone held sideways, 915 × 412 CSS pixels: the leanest scale of a 3D stage is 0.42
  assert.equal(Math.round(412 * keepSharp(0.42, 915, 412)), MIN_SIDE);
  assert.equal(Math.round(412 * keepSharp(0.42, 412, 915)), MIN_SIDE, 'upright: the same');
  assert.equal(keepSharp(0.7, 915, 412), 0.7, 'a scale above it stays');
  assert.equal(keepSharp(0.42, 1920, 1080), 0.42, 'a TV never gets that low');
  assert.equal(keepSharp(0.42, 200, 120), 1, 'a small picture: all its pixels, not more');
  assert.equal(keepSharp(0.42, 0, 0), 0.42, 'not laid out yet');
});

test('quality: the page knows while a stage is lean', () => {
  const classes = new Set<string>();
  const g = globalThis as { document?: unknown };
  g.document = {
    documentElement: {
      classList: { toggle: (c: string, on: boolean) => (on ? classes.add(c) : classes.delete(c)) },
    },
  };
  try {
    const q = new Quality('p', 3, () => {});
    assert.equal(classes.has('lean'), false);
    run(q, 5, 30);
    assert.equal(classes.has('lean'), true);
    // the next stage manages everything
    new Quality('other', 3, () => {});
    assert.equal(classes.has('lean'), false);
  } finally {
    delete g.document;
  }
});
