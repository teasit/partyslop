// The kit's projectiles (shared/kit/projectiles.ts): shots, pellets, homing, bounces, throws, bangs,
// beams.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rng } from '../shared/rng.ts';
import { blockedAt, type Grid } from '../shared/kit/grid.ts';
import {
  assistAim,
  castBeam,
  falloff,
  flyShot,
  homeIn,
  leadAngle,
  lob,
  lobAt,
  shot,
  splash,
  volley,
} from '../shared/kit/projectiles.ts';

const near = (a: number, b: number, eps = 1e-6) =>
  assert.ok(Math.abs(a - b) <= eps, `${a} is not ${b}`);
const room = (w: number, h: number): Grid => ({ w, h, cells: new Uint8Array(w * h) });
const wallOf = (g: Grid) => (x: number, y: number) => blockedAt(g, Math.floor(x), Math.floor(y));

test('shots: fly their range and end', () => {
  const s = shot({ id: 1, x: 0, y: 0, vx: 10, vy: 0, range: 3 });
  assert.equal(flyShot(s, 0.1, {}), null);
  near(s.x, 1);
  assert.equal(flyShot(s, 1, {}), 'range');
  near(s.x, 3);
});

test('shots: stop in front of the wall, also at 100 units per second', () => {
  const g = room(8, 3);
  const s = shot({ id: 1, x: 1, y: 1.5, vx: 100, vy: 0, range: 50 });
  assert.equal(flyShot(s, 0.1, { wall: wallOf(g) }), 'wall');
  assert.ok(s.x <= 8 && s.x > 7.7);
});

test('shots: pierce so many, nobody twice, the dead are skipped', () => {
  const foes = [1, 2, 3, 4].map((id) => ({ id, x: id, y: 0, r: 0.3, hp: id === 2 ? 0 : 1 }));
  const s = shot({ id: 9, x: 0, y: 0, vx: 20, vy: 0, range: 10, pierce: 2 });
  const hit: number[] = [];
  const end = flyShot(s, 1, {
    targets: foes,
    skip: (f) => f.hp <= 0,
    onHit: (f) => void hit.push(f.id),
  });
  assert.equal(end, 'hit');
  assert.deepEqual(hit, [1, 3]);
  // a rocket ends at the first whatever it could pierce
  const r = shot({ id: 9, x: 0, y: 0, vx: 20, vy: 0, range: 10, pierce: 9 });
  assert.equal(flyShot(r, 1, { targets: foes, onHit: () => false }), 'hit');
  assert.ok(r.x < 1);
});

test('shots: a ball bounces through a room and never leaves it', () => {
  const g = room(10, 6);
  for (let seed = 1; seed <= 50; seed++) {
    const a = rng(seed)() * Math.PI * 2;
    const s = shot({
      id: 1,
      x: 5,
      y: 3,
      vx: Math.cos(a) * 15,
      vy: Math.sin(a) * 15,
      range: 200,
      bounces: 8,
    });
    let bounces = 0;
    let end: ReturnType<typeof flyShot> = null;
    while (!end) {
      end = flyShot(s, 1 / 30, { wall: wallOf(g), onBounce: () => bounces++ });
      assert.ok(s.x >= 0 && s.x <= 10 && s.y >= 0 && s.y <= 6);
      near(Math.hypot(s.vx, s.vy), 15);
    }
    assert.equal(end, 'wall');
    assert.equal(bounces, 8);
  }
});

test('shots: gravity makes a side-view shell come down where the formula says', () => {
  const s = shot({ id: 1, x: 0, y: 0, vx: 10, vy: -10, range: 1000, ay: 20 });
  const wall = (_x: number, y: number) => y > 0;
  while (!flyShot(s, 1 / 120, { wall }));
  near(s.x, 10, 0.3);
});

test('shots: homing turns no faster than allowed and gets there', () => {
  const s = shot({ id: 1, x: 0, y: 0, vx: 6, vy: 0, range: 100 });
  const foe = { id: 2, x: 2, y: 8, r: 0.4 };
  let end: ReturnType<typeof flyShot> = null;
  for (let k = 0; k < 200 && !end; k++) {
    const a = Math.atan2(s.vy, s.vx);
    homeIn(s, foe, 3, 1 / 30);
    assert.ok(Math.abs(Math.atan2(s.vy, s.vx) - a) <= 0.1 + 1e-9);
    end = flyShot(s, 1 / 30, { targets: [foe] });
  }
  assert.equal(end, 'hit');
});

test('shots: a volley fans out evenly around the aim, a single bullet stays in its spread', () => {
  const fan = volley(1, { pellets: 5, spread: 0.4, speed: 10, jitter: 0, uneven: 0 }, rng(1));
  assert.equal(fan.length, 5);
  [0.8, 0.9, 1, 1.1, 1.2].forEach((a, i) => near(fan[i].angle, a));
  const r = rng(2);
  for (let k = 0; k < 200; k++) {
    const [b] = volley(0, { spread: 0.2, speed: 10 }, r);
    assert.ok(Math.abs(b.angle) <= 0.1);
    near(Math.hypot(b.vx, b.vy), 10);
  }
});

test('shots: aim help takes the target next to the line, not one behind a wall', () => {
  const foes = [
    { x: 5, y: 0.5 },
    { x: 5, y: 3 },
  ];
  near(assistAim(0, 0, 0, foes, { range: 9, cone: 0.2 }), Math.atan2(0.5, 5));
  assert.equal(assistAim(0, 0, 0, foes, { range: 9, cone: 0.2, visible: () => false }), 0);
  assert.equal(assistAim(0, 0, 0, foes, { range: 4, cone: 0.2 }), 0);
});

test('shots: leading a target meets it', () => {
  const r = rng(4);
  for (let k = 0; k < 100; k++) {
    const t = { x: r() * 20 - 10, y: r() * 20 - 10, vx: r() * 6 - 3, vy: r() * 6 - 3 };
    const a = leadAngle({ x: 0, y: 0 }, t, 9);
    let gap = Infinity;
    for (let s = 0; s < 6; s += 0.005)
      gap = Math.min(
        gap,
        Math.hypot(t.x + t.vx * s - Math.cos(a) * 9 * s, t.y + t.vy * s - Math.sin(a) * 9 * s),
      );
    assert.ok(gap < 0.06, `${gap}`);
  }
});

test('bangs: full in the middle, half at the edge, nothing outside; the edge of a body counts', () => {
  assert.equal(falloff(0, 2), 1);
  assert.equal(falloff(-1, 2), 1);
  near(falloff(2, 2), 0.5);
  assert.equal(falloff(2.1, 2), 0);
  near(falloff(1, 2, 0), 0.5);
  const got: number[] = [];
  splash(
    [
      { x: 0, y: 0, r: 0.5 },
      { x: 2.4, y: 0, r: 0.5 },
      { x: 3, y: 0, r: 0.5 },
    ],
    0,
    0,
    2,
    (_, k) => got.push(k),
  );
  assert.equal(got.length, 2);
  assert.ok(got[1] > 0.5 && got[1] < 0.6);
});

test('throws: from hand to target in an arc, a function of the time', () => {
  const l = lob({ x: 1, y: 1 }, { x: 5, y: 4 }, 1000, { ms: 800, h: 2 });
  assert.deepEqual(lobAt(l, 900), { x: 1, y: 1, z: 0, landed: false });
  const mid = lobAt(l, 1400);
  near(mid.x, 3);
  near(mid.z, 2);
  assert.deepEqual(lobAt(l, 9999), { x: 5, y: 4, z: 0, landed: true });
  assert.ok(lob({ x: 0, y: 0 }, { x: 9, y: 0 }, 0).ms > lob({ x: 0, y: 0 }, { x: 1, y: 0 }, 0).ms);
});

test('beams: hit in order, stop at the wall, go through as many as allowed', () => {
  const g = room(10, 4);
  const foes = [7, 3, 5].map((x) => ({ x, y: 1.5, r: 0.3 }));
  const all = castBeam(g, { x: 1, y: 1.5 }, 0, 50, foes);
  assert.deepEqual(
    all.hits.map((h) => h.t.x),
    [3, 5, 7],
  );
  near(all.pts.at(-1)!.x, 10, 1e-5);
  const two = castBeam(g, { x: 1, y: 1.5 }, 0, 50, foes, { pierce: 2 });
  assert.equal(two.hits.length, 2);
  near(two.pts.at(-1)!.x, 5);
  assert.equal(castBeam(g, { x: 1, y: 1.5 }, 0, 3, foes).hits.length, 1);
});

test('beams: reflected by walls, the whole way is as long as the range', () => {
  const g = room(10, 4);
  for (let seed = 1; seed <= 40; seed++) {
    const a = rng(seed)() * Math.PI * 2;
    const b = castBeam(g, { x: 5, y: 2 }, a, 30, [], { bounces: 99 });
    let len = 0;
    b.pts.forEach((p, i) => {
      assert.ok(p.x >= -1e-6 && p.x <= 10 + 1e-6 && p.y >= -1e-6 && p.y <= 4 + 1e-6);
      if (i) len += Math.hypot(p.x - b.pts[i - 1].x, p.y - b.pts[i - 1].y);
    });
    near(len, 30, 1e-3);
  }
  // behind a corner: only the reflection gets there
  const foe = { x: 1, y: 3.5, r: 0.3 };
  const b = castBeam(g, { x: 9, y: 0.5 }, Math.atan2(4, -8), 40, [foe], { bounces: 1 });
  assert.equal(b.hits.length, 1);
  assert.equal(b.pts.length, 3);
});
