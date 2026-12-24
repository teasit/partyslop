// The kit's level generators (shared/kit/mapgen.ts): what they promise, for many seeds and sizes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rng } from '../shared/rng.ts';
import { wrapAngle } from '../shared/kit/geom.ts';
import { blockedAt, connected, tileOf, type Grid } from '../shared/kit/grid.ts';
import { LapCounter } from '../shared/kit/objectives.ts';
import {
  arena,
  caves,
  farApart,
  island,
  joinParts,
  loop,
  lowCover,
  rooms,
  scatter,
  COVER,
  FLOOR,
  GRASS,
  ROCK,
  SAND,
  SEA,
  WALL,
  type GenMap,
} from '../shared/kit/mapgen.ts';

const SIZES = [
  { w: 24, h: 16 },
  { w: 44, h: 26 },
  { w: 70, h: 50 },
];
const share = (m: Grid, code: number) =>
  Array.from(m.cells).filter((c) => c === code).length / (m.w * m.h);

/** what every map keeps */
function check(m: GenMap, name: string, spawns = 8) {
  assert.equal(m.cells.length, m.w * m.h);
  assert.ok(connected(m), `${name}: one connected map`);
  for (let x = 0; x < m.w; x++)
    for (const y of [0, m.h - 1]) assert.ok(blockedAt(m, x, y), `${name}: open border`);
  for (let y = 0; y < m.h; y++)
    for (const x of [0, m.w - 1]) assert.ok(blockedAt(m, x, y), `${name}: open border`);
  assert.equal(m.spawns.length, spawns, name);
  assert.equal(new Set(m.spawns.map((s) => tileOf(m, s.x, s.y))).size, spawns, name);
  for (const s of m.spawns) assert.ok(!blockedAt(m, Math.floor(s.x), Math.floor(s.y)), name);
}

test('mapgen: rooms – connected, every room is free, sorted from the start', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const size = SIZES[seed % 3];
    const m = rooms(seed, size);
    check(m, `rooms ${seed}`);
    assert.ok(m.rooms.length >= 2, `rooms ${seed}: ${m.rooms.length}`);
    for (const b of m.rooms)
      for (let y = b.y0; y < b.y1; y++)
        for (let x = b.x0; x < b.x1; x++) assert.equal(m.cells[y * m.w + x], FLOOR);
    const s = m.spawns[0],
      a = m.rooms[0];
    assert.ok(s.x > a.x0 && s.x < a.x1 && s.y > a.y0 && s.y < a.y1, 'one starts in the first');
    assert.ok(share(m, FLOOR) > 0.15 && share(m, FLOOR) < 0.8);
  }
});

test('mapgen: caves – connected and roomy, also when they are nearly closed or open', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const m = caves(seed, { ...SIZES[seed % 3], open: [0.55, 0.42, 0.65][seed % 3] });
    check(m, `caves ${seed}`);
    assert.ok(share(m, FLOOR) >= 0.08, `caves ${seed}: ${share(m, FLOOR)}`);
  }
});

test('mapgen: arenas – the same from both ends, with cover and room around the spawns', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const symmetry = (['turn', 'mirror', 'quarter'] as const)[seed % 3];
    const { w, h } = SIZES[(seed >> 2) % 3];
    const m = arena(seed, { w, h, symmetry });
    check(m, `arena ${seed}`);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const c = m.cells[y * w + x];
        if (symmetry !== 'mirror') assert.equal(m.cells[(h - 1 - y) * w + w - 1 - x], c);
        if (symmetry !== 'turn') assert.equal(m.cells[y * w + w - 1 - x], c);
      }
    // spawns come in pairs that lie opposite
    for (let i = 0; i < 8; i += 2) {
      const [a, b] = [m.spawns[i], m.spawns[i + 1]];
      assert.equal(a.x + b.x, w);
      assert.equal(symmetry === 'mirror' ? a.y - b.y : a.y + b.y - h, 0);
    }
    for (const s of m.spawns)
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++)
          assert.equal(blockedAt(m, Math.floor(s.x) + dx, Math.floor(s.y) + dy), false);
    const inner = Array.from(m.cells).filter(
      (c, i) => c && i % w && i % w < w - 1 && i >= w && i < w * (h - 1),
    ).length;
    assert.ok(inner > (w - 2) * (h - 2) * 0.06, `arena ${seed}: ${inner} blocks`);
  }
  const m = arena(3, { w: 40, h: 24 });
  const i = m.cells.indexOf(COVER);
  assert.ok(i > 0);
  assert.equal(blockedAt(m, i % 40, Math.floor(i / 40)), true);
  assert.equal(blockedAt(lowCover(m), i % 40, Math.floor(i / 40)), false, 'one sees over it');
});

test('mapgen: islands – one piece of land, the sea around it, beaches at the water', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const { w, h } = SIZES[seed % 3];
    const m = island(seed, { w, h, rough: (seed % 5) / 4 });
    check(m, `island ${seed}`);
    const land = 1 - share(m, SEA);
    assert.ok(land > 0.12 && land < 0.75, `island ${seed}: ${land}`);
    for (const c of [SAND, GRASS, ROCK]) assert.ok(share(m, c) > 0, `island ${seed}: biome ${c}`);
    for (let i = 0; i < w * h; i++) {
      assert.ok(m.height[i] <= 1);
      assert.equal(m.height[i] <= 0, m.cells[i] === SEA);
    }
    const s = m.spawns[0];
    assert.ok(Math.abs(m.heightAt(s.x, s.y) - m.height[tileOf(m, s.x, s.y)]) < 1e-6);
    assert.ok(Math.abs(m.heightAt(s.x, s.y) - m.heightAt(s.x + 0.01, s.y)) < 0.05);
    assert.equal(m.biomeAt(s.x, s.y) === SEA, false);
    assert.equal(m.biomeAt(-1, 3), SEA);
  }
});

test('mapgen: the same seed gives the same map, another one another', () => {
  const o = { w: 40, h: 24 };
  for (const make of [rooms, caves, arena, island]) {
    assert.deepEqual(make(7, o).cells, make(7, o).cells);
    assert.notDeepEqual(make(7, o).cells, make(8, o).cells);
  }
  assert.deepEqual(loop(7, o).pts, loop(7, o).pts);
});

test('mapgen: joinParts connects a hand-made map and fills the crumbs', () => {
  const rows = [
    '##########',
    '#...##...#',
    '#...##...#',
    '#...##...#',
    '##########',
    '#.########',
    '##########',
  ];
  const g = {
    w: 10,
    h: 7,
    cells: Uint8Array.from(rows.join(''), (c) => (c === '#' ? WALL : FLOOR)),
  };
  joinParts(g, 5);
  assert.ok(connected(g));
  assert.equal(g.cells[51], WALL);
  assert.equal(g.cells[11], FLOOR);
  assert.equal(g.cells[18], FLOOR);
});

test('mapgen: farApart – the first two are the ends of a corridor', () => {
  const g = { w: 9, h: 1, cells: new Uint8Array(9) };
  const xs = farApart(g, 3).map((p) => p.x);
  assert.deepEqual(xs.slice(0, 2).sort(), [0.5, 8.5]);
  assert.equal(xs[2], 4.5);
  assert.equal(farApart(g, 99).length, 9);
});

test('mapgen: scatter keeps the distance, fills the place, stays where it may', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const gap = 1 + (seed % 4);
    const ok = (x: number) => x < 20 || x > 26;
    const pts = scatter(rng(seed), { w: 40, h: 30, gap, ok });
    for (let i = 0; i < pts.length; i++) {
      assert.ok(ok(pts[i].x) && pts[i].y <= 30);
      for (let j = 0; j < i; j++)
        assert.ok(Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y) >= gap);
    }
    // about 0.6 … 0.8 points per gap² fit
    const fill = (pts.length * gap * gap) / (34 * 30);
    assert.ok(fill > 0.5 && fill < 1, `${fill}`);
  }
  assert.equal(scatter(rng(1), { w: 40, h: 30, gap: 1, max: 7 }).length, 7);
});

test('mapgen: loops – closed, inside, never crossing, wide enough to drive', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const { w, h } = SIZES[seed % 3];
    const l = loop(seed, { w, h, width: 4, wild: (seed % 5) / 4 });
    const n = l.pts.length;
    const name = `loop ${seed}`;
    for (let i = 0; i < n; i++) {
      const p = l.pts[i];
      const half = l.width / 2;
      assert.ok(p.x >= half && p.x <= w - half && p.y >= half && p.y <= h - half, name);
      const q = l.pts[(i + 1) % n];
      assert.ok(Math.abs(Math.hypot(q.x - p.x, q.y - p.y) - l.length / n) < 0.15, name);
      // parts of the road that aren't neighbours stay away from each other
      for (let j = i + 1; j < n; j++) {
        const along = Math.min(j - i, n - j + i) * (l.length / n);
        if (along > l.width * 3.5)
          assert.ok(Math.hypot(p.x - l.pts[j].x, p.y - l.pts[j].y) > l.width, name);
      }
    }
  }
});

test('mapgen: loops – bends one can drive, more of them the wilder it is, a straight at the start', () => {
  const turned = (wild: number) => {
    let sum = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const l = loop(seed, { w: 90, h: 50, width: 4, wild });
      const step = l.length / l.pts.length;
      const angle = (s: number) => l.at(s).angle;
      for (let s = 0; s < l.length; s += step) {
        // over three steps, as a kart takes it: the radius is at least 0.7 × the width
        const bend = Math.abs(wrapAngle(angle(s + 3 * step) - angle(s)));
        assert.ok((3 * step) / bend >= 0.69 * l.width, `loop ${seed}: radius ${(3 * step) / bend}`);
        sum += bend / 3;
      }
      assert.ok(Math.abs(wrapAngle(angle(4) - angle(-4))) < 0.5, `loop ${seed}: start in a bend`);
    }
    return sum / 20;
  };
  const oval = turned(0);
  assert.ok(Math.abs(oval - Math.PI * 2) < 0.1, `${oval}`);
  const winding = turned(0.6);
  assert.ok(winding > oval * 1.4, `${winding}`);
  assert.ok(turned(1) > winding * 1.3);
});

test('mapgen: along a loop and back again; a lap counts', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const l = loop(seed, { w: 80, h: 60, width: 5 });
    const laps = new LapCounter(l.length);
    let rounds = 0;
    for (let k = -3; k < l.length + 3; k += 1.3) {
      const d = Math.sin(k) * 1.5;
      const p = l.at(k, d);
      const f = l.find(p);
      const s = ((k % l.length) + l.length) % l.length;
      const off = Math.abs(f.s - s);
      assert.ok(Math.min(off, l.length - off) < 0.7, `${seed}: ${f.s} ${s}`);
      assert.ok(Math.abs(f.d - d) < 0.25, `${seed}: ${f.d} ${d}`);
      assert.equal(l.on(p), true);
      if (laps.see(f.s)) rounds++;
    }
    assert.equal(rounds, 2, 'the start line and one lap');
    assert.equal(l.on({ x: 40, y: 30 }), false, 'the infield');
  }
});

test('mapgen: a big map is there in a moment', () => {
  const t0 = performance.now();
  for (const make of [rooms, caves, arena, island]) make(1, { w: 120, h: 80 });
  loop(1, { w: 120, h: 80 });
  // about 0.2 s; the limit only catches something quadratic
  assert.ok(performance.now() - t0 < 10_000);
});
