// ⏬ How much picture a device manages (client/js/common/quality.ts).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { Quality } from '../client/js/common/quality.ts';

const kept = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => kept.get(k) ?? null,
  setItem: (k: string, v: string) => kept.set(k, v),
};
beforeEach(() => kept.clear());

/** `s` seconds with a frame every `ms`. */
const run = (q: Quality, s: number, ms: number) => {
  for (let t = 0; t < s * 1000; t += ms) q.frame(ms);
};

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
  run(q, 20, 30);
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
  run(new Quality('a', 3, () => {}), 20, 30);
  assert.equal(new Quality('a', 3, () => {}).level, 3);
  assert.equal(new Quality('a', 2, () => {}).level, 2, 'a stage with fewer levels');
  assert.equal(new Quality('b', 3, () => {}).level, 0);
  kept.set('pp.quality.a', `3@${Date.now() - 25 * 3600 * 1000}`);
  assert.equal(new Quality('a', 3, () => {}).level, 0);
  kept.set('pp.quality.a', 'nonsense');
  assert.equal(new Quality('a', 3, () => {}).level, 0);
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
