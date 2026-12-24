// The kit's movement (shared/kit/move.ts, geom.ts, spatial.ts): walls hold at any speed, crowds
// settle, shoves are the same at any frame rate, and the hash finds what a plain loop finds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rng } from '../shared/rng.ts';
import {
  TAU,
  dist,
  inShape,
  nearest,
  segDist,
  turnTo,
  wrapAngle,
  type Body,
  type Shape,
} from '../shared/kit/geom.ts';
import { fractal, noise } from '../shared/kit/noise.ts';
import type { Grid } from '../shared/kit/grid.ts';
import {
  addKnock,
  arrive,
  bodyBlocked,
  bounce,
  flee,
  freeHeading,
  intercept,
  noKnock,
  outOfBox,
  outOfCircle,
  seek,
  separate,
  slideMove,
  stepKnock,
  surround,
  wander,
} from '../shared/kit/move.ts';
import { SpatialHash } from '../shared/kit/spatial.ts';

const near = (a: number, b: number, eps = 1e-6) =>
  assert.ok(Math.abs(a - b) <= eps, `${a} is not ${b}`);

/** a walled field with random blocks */
function field(seed: number, w = 20, h = 14): Grid {
  const r = rng(seed);
  const cells = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const x = i % w,
      y = Math.floor(i / w);
    cells[i] = x === 0 || y === 0 || x === w - 1 || y === h - 1 || r() < 0.15 ? 1 : 0;
  }
  cells[w + 1] = 0;
  return { w, h, cells };
}

test('geom: angles take the short way', () => {
  near(wrapAngle(TAU + 0.5), 0.5);
  near(wrapAngle(3.5), 3.5 - TAU);
  near(turnTo(3, -3, 0.1), 3.1);
  near(turnTo(0, 1, 5), 1);
});

test('geom: shapes, with the radius of the body', () => {
  const shapes: [Shape, [number, number][], [number, number][]][] = [
    [
      { kind: 'circle', x: 0, y: 0, r: 2 },
      [
        [0, 0],
        [2.2, 0],
      ],
      [[2.4, 0]],
    ],
    [{ kind: 'box', x0: 0, y0: 0, x1: 4, y1: 2 }, [[4.2, 1]], [[4.25, 2.25]]],
    [
      { kind: 'ring', x: 0, y: 0, r0: 2, r1: 3 },
      [
        [2.5, 0],
        [0, 1.8],
      ],
      [
        [0, 0],
        [3.4, 0],
      ],
    ],
    [{ kind: 'line', x0: 0, y0: 0, x1: 5, y1: 0, r: 0.2 }, [[2, 0.45]], [[2, 0.6]]],
    [
      { kind: 'cone', x: 0, y: 0, angle: Math.PI, half: 0.5, r: 3 },
      [
        [-2, 0],
        [-2, 1.2],
        [0.1, 0],
      ],
      [
        [2, 0],
        [-2, 1.7],
        [-3.5, 0],
      ],
    ],
  ];
  for (const [s, yes, no] of shapes) {
    for (const [x, y] of yes) assert.ok(inShape(s, x, y, 0.3), `${s.kind} ${x},${y}`);
    for (const [x, y] of no) assert.ok(!inShape(s, x, y, 0.3), `${s.kind} not ${x},${y}`);
  }
  near(segDist(5, 3, 0, 0, 4, 0), Math.hypot(1, 3));
  near(segDist(1, 1, 0, 0, 0, 0), Math.SQRT2);
});

test('geom: the nearest, with a limit and a condition', () => {
  const l = [
    { x: 1, y: 0, dead: true },
    { x: 3, y: 0, dead: false },
  ];
  assert.equal(nearest(l, 0, 0), l[0]);
  assert.equal(
    nearest(l, 0, 0, 9, (t) => !t.dead),
    l[1],
  );
  assert.equal(nearest(l, 0, 0, 0.5), null);
});

test('noise: between 0 and 1, the same for the same seed, smooth', () => {
  let min = 1,
    max = 0;
  for (let i = 0; i < 2000; i++) {
    const x = i * 0.37,
      y = i * 0.11;
    for (const v of [noise(x, y, 8, 3), fractal(x, y, 8, 3)]) {
      assert.ok(v >= 0 && v <= 1);
      min = Math.min(min, v);
      max = Math.max(max, v);
    }
    assert.ok(Math.abs(noise(x, y, 8, 3) - noise(x + 0.01, y, 8, 3)) < 0.01);
  }
  assert.ok(min < 0.15 && max > 0.85);
  assert.notEqual(noise(3.3, 4.4, 8, 1), noise(3.3, 4.4, 8, 2));
});

test('noise: with `wrap` it repeats after so many cells, without a seam', () => {
  for (let i = 0; i < 200; i++) {
    const x = i * 0.31 - 20,
      y = i * 0.17 - 9;
    const v = noise(x, y, 4, 5, 6);
    for (const [dx, dy] of [
      [24, 0],
      [0, 24],
      [-24, 48],
    ])
      // prettier-ignore
      assert.ok(Math.abs(noise(x + dx, y + dy, 4, 5, 6) - v) < 1e-9, `${x}, ${y}`);
  }
});

test('move: whatever the speed and direction, a body never ends up in a wall', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const g = field(seed);
    const r = rng(seed * 17);
    const e = { x: 1.5, y: 1.5 };
    for (let k = 0; k < 80; k++) {
      const size = 0.25 + 0.2 * (seed % 2);
      const a = r() * TAU,
        v = r() * r() * 30;
      slideMove(g, e, Math.cos(a) * v, Math.sin(a) * v, size);
      assert.equal(bodyBlocked(g, e.x, e.y, size), false, `seed ${seed}, step ${k}`);
    }
  }
});

test('move: slides along a wall and says that it touched it', () => {
  const g: Grid = { w: 5, h: 5, cells: new Uint8Array(25) };
  const e = { x: 4.5, y: 2 };
  assert.equal(slideMove(g, e, 1, 1, 0.3), false);
  near(e.x, 4.7, 2e-3);
  near(e.y, 3);
  assert.equal(slideMove(g, e, -1, 0, 0.3), true);
});

test('move: out of circles and boxes on the nearest side', () => {
  const p = { x: 1, y: 0 };
  assert.equal(outOfCircle(p, 0, 0, 2), true);
  assert.deepEqual(p, { x: 2, y: 0 });
  assert.equal(outOfCircle(p, 0, 0, 2), false);
  const q = { x: 0, y: 0 };
  outOfCircle(q, 0, 0, 2);
  near(Math.hypot(q.x, q.y), 2);
  const b = { x: 3.8, y: 1 };
  assert.equal(outOfBox(b, { x0: 0, y0: 0, x1: 4, y1: 2 }, 0.3), true);
  near(b.x, 4.3);
  assert.equal(outOfBox(b, { x0: 0, y0: 0, x1: 4, y1: 2 }, 0.3), false);
});

test('move: a bounce keeps the speed, or some of it', () => {
  const v = { vx: 3, vy: 4 };
  bounce(v, -1, 0);
  assert.deepEqual(v, { vx: -3, vy: 4 });
  bounce(v, -1, 0);
  assert.deepEqual(v, { vx: -3, vy: 4 }, 'already on its way out');
  bounce(v, 0, -1, 0.5);
  assert.deepEqual(v, { vx: -3, vy: -2 });
});

test('move: a crowd on one spot spreads out, away from the fixed ones, the same every time', () => {
  const settle = () => {
    const list = Array.from({ length: 30 }, (_, id) => ({ id, x: 5, y: 5, r: 0.3 }));
    const fixed: Body[] = [{ x: 5, y: 5, r: 0.5 }];
    for (let k = 0; k < 200; k++) separate(list, { fixed });
    return { list, fixed };
  };
  const { list, fixed } = settle();
  for (const a of list) {
    assert.ok(dist(a, fixed[0]) > 0.75);
    for (const b of list) if (a !== b) assert.ok(dist(a, b) > 0.6 * 0.85 * 0.9, `${dist(a, b)}`);
  }
  assert.deepEqual(settle().list, list);
});

test('move: the big one hardly moves, walls hold the crowd in', () => {
  const big = { x: 5, y: 5, r: 1 },
    small = { x: 5.5, y: 5, r: 0.25 };
  separate([big, small]);
  assert.ok(5 - big.x < (small.x - 5.5) / 10);
  const g: Grid = { w: 3, h: 3, cells: new Uint8Array(9) };
  const crowd = Array.from({ length: 12 }, (_, id) => ({ id, x: 1.5, y: 1.5, r: 0.4 }));
  for (let k = 0; k < 50; k++)
    separate(crowd, { shift: (c, dx, dy) => slideMove(g, c, dx, dy, c.r) });
  for (const c of crowd) assert.equal(bodyBlocked(g, c.x, c.y, c.r), false);
});

test('move: a shove goes equally far at 20 and at 60 steps per second, and ends', () => {
  const far = (fps: number) => {
    const k = noKnock();
    addKnock(k, { x: 1, y: 0 }, { x: 0, y: 0 }, 8);
    let x = 0;
    for (let i = 0; i < fps; i++) x += stepKnock(k, 1 / fps)[0];
    assert.deepEqual(k, { vx: 0, vy: 0 });
    return x;
  };
  near(far(20), far(60), 0.01);
  assert.ok(far(30) > 0.9 && far(30) < 1.2);
});

test('move: steering', () => {
  assert.deepEqual(seek({ x: 0, y: 0 }, { x: 0, y: 5 }), [0, 1]);
  assert.deepEqual(arrive({ x: 0, y: 0 }, { x: 0.05, y: 0 }), [0, 0]);
  near(arrive({ x: 0, y: 0 }, { x: 0.75, y: 0 })[0], 0.5);
  const away = flee({ x: 0, y: 0 }, [{ x: 1, y: 0 }], 3);
  assert.ok(away[0] < 0 && Math.abs(away[1]) < 1e-9);
  assert.deepEqual(flee({ x: 0, y: 0 }, [{ x: 9, y: 0 }], 3), [0, 0]);
  const [, y] = intercept({ x: 0, y: 0 }, { x: 5, y: 0, vx: 0, vy: 3 }, 5);
  assert.ok(y > 0.3, 'ahead of it');
  const ring = [0, 1, 2, 3].map((i) => surround(i, 4, { x: 2, y: 2 }, 1.5));
  for (const p of ring) near(dist(p, { x: 2, y: 2 }), 1.5);
  near(dist(ring[0], ring[2]), 3);
});

test('move: a stroll drifts equally much at any frame rate', () => {
  const drift = (fps: number) => {
    const r = rng(7);
    let sum = 0;
    for (let k = 0; k < 400; k++) {
      let a = 0;
      for (let i = 0; i < fps; i++) a = wander(a, r, 1 / fps, 0.5);
      sum += a * a;
    }
    return Math.sqrt(sum / 400);
  };
  near(drift(10), 0.5, 0.08);
  near(drift(60), 0.5, 0.08);
});

test('move: a free heading, or none in a closed cell', () => {
  const g: Grid = { w: 3, h: 1, cells: [0, 0, 1] };
  assert.equal(freeHeading(g, 1.5, 0.5, Math.PI), Math.PI);
  assert.notEqual(freeHeading({ w: 3, h: 3, cells: [0, 0, 0, 0, 0, 1, 0, 0, 0] }, 1.5, 1.5, 0), 0);
  assert.equal(freeHeading({ w: 1, h: 1, cells: [0] }, 0.5, 0.5, 0), null);
});

test('spatial: finds exactly what a plain loop finds, also at negative places', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const r = rng(seed);
    const list = Array.from({ length: 200 }, (_, id) => ({
      id,
      x: r() * 40 - 20,
      y: r() * 40 - 20,
    }));
    const hash = new SpatialHash<(typeof list)[number]>(1 + r() * 4).fill(list);
    for (const t of list.slice(0, 50)) hash.move(t, r() * 40 - 20, r() * 40 - 20);
    for (const t of list.splice(100, 20)) assert.equal(hash.remove(t), true);
    assert.equal(hash.size, list.length);
    for (let k = 0; k < 20; k++) {
      const x = r() * 44 - 22,
        y = r() * 44 - 22,
        d = r() * 7;
      const want = list.filter((t) => Math.hypot(t.x - x, t.y - y) <= d).map((t) => t.id);
      const got = hash.near(x, y, d).map((t) => t.id);
      assert.deepEqual(
        got.sort((a, b) => a - b),
        want.sort((a, b) => a - b),
      );
      const n = nearest(list, x, y);
      assert.equal(hash.nearest(x, y, 80), n);
    }
  }
});

test('spatial: each can stop early', () => {
  const h = new SpatialHash<{ x: number; y: number }>(1).fill([
    { x: 0, y: 0 },
    { x: 0.1, y: 0 },
  ]);
  let n = 0;
  h.each(0, 0, 1, () => (n++, false));
  assert.equal(n, 1);
});

test('move: 300 bodies, 100 steps', () => {
  const r = rng(3);
  const g = field(2, 60, 40);
  const list = Array.from({ length: 300 }, (_, id) => ({
    id,
    x: 25 + r() * 5,
    y: 18 + r() * 5,
    r: 0.3,
  }));
  const t0 = performance.now();
  for (let k = 0; k < 100; k++)
    separate(list, { shift: (c, dx, dy) => slideMove(g, c, dx, dy, c.r) });
  // about 0.3 s; a step has 33 ms in a game
  assert.ok(performance.now() - t0 < 10_000);
});
