// The kit's tile maps (shared/kit/grid.ts): distances, flow, paths, sight – checked on many random
// maps against slow but obvious versions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rng } from '../shared/rng.ts';
import {
  blockedAt,
  bodyFree,
  centreOf,
  connected,
  distances,
  findPath,
  flowStep,
  freeTiles,
  lineFree,
  raycast,
  regions,
  smoothPath,
  solidTile,
  tileOf,
  type Grid,
} from '../shared/kit/grid.ts';
import { bodyBlocked } from '../shared/kit/move.ts';

const draw = (...rows: string[]): Grid => ({
  w: rows[0].length,
  h: rows.length,
  cells: Uint8Array.from(rows.join(''), (c) => (c === '#' ? 1 : c === 'o' ? 2 : 0)),
});

/** a random map with a closed border */
function random(seed: number, w = 24, h = 16, walls = 0.28): Grid & { cells: Uint8Array } {
  const r = rng(seed);
  const cells = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const x = i % w,
      y = Math.floor(i / w);
    cells[i] = x === 0 || y === 0 || x === w - 1 || y === h - 1 || r() < walls ? 1 : 0;
  }
  return { w, h, cells };
}

test('grid: tiles, outside is solid, a game says what blocks', () => {
  const g = draw('...', '.#o');
  assert.equal(blockedAt(g, 1, 1), true);
  assert.equal(blockedAt(g, 2, 1), true);
  assert.equal(blockedAt({ ...g, solid: (c) => c === 1 }, 2, 1), false, 'one sees over crates');
  assert.equal(blockedAt(g, -1, 0), true);
  assert.equal(blockedAt(g, 0, 2), true);
  assert.equal(tileOf(g, 2.9, 1.1), 5);
  assert.equal(tileOf(g, 3, 0), -1);
  assert.deepEqual(centreOf(g, 5), { x: 2.5, y: 1.5 });
  assert.deepEqual(freeTiles(g), [0, 1, 2, 3]);
});

test('grid: distances grow by one from neighbour to neighbour; −1 exactly where there is no way', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const g = random(seed);
    const free = freeTiles(g);
    const from = free[seed % free.length];
    const d = distances(g, [from]);
    const { part } = regions(g);
    assert.equal(d[from], 0);
    for (const i of free) {
      assert.equal(d[i] >= 0, part[i] === part[from]);
      if (d[i] <= 0) continue;
      const near = [i - 1, i + 1, i - g.w, i + g.w].filter((j) => !solidTile(g, j));
      assert.equal(Math.min(...near.map((j) => d[j])), d[i] - 1);
    }
  }
});

test('grid: several targets, a target in a wall, the array is reused', () => {
  const g = draw('.....#', '......');
  const out = new Int16Array(12);
  const d = distances(g, [0, 5, -1], out);
  assert.equal(d, out);
  assert.deepEqual([...d], [0, 1, 2, 2, 1, 0, 1, 2, 3, 3, 2, 1]);
});

test('grid: regions and connected', () => {
  const g = draw('..#..', '..#..', '####.');
  assert.deepEqual(regions(g).sizes, [4, 5]);
  assert.equal(connected(g), false);
  assert.equal(connected(draw('...', '#..')), true);
});

test('grid: the flow leads everybody to the target, never around a corner', () => {
  for (let seed = 1; seed <= 25; seed++) {
    const g = random(seed);
    const free = freeTiles(g);
    const d = distances(g, [free[(seed * 7) % free.length]]);
    for (const i of free) {
      if (d[i] < 0) continue;
      let { x, y } = centreOf(g, i);
      let steps = 0;
      for (let n = flowStep(g, d, x, y); n; n = flowStep(g, d, x, y)) {
        const [tx, ty] = n;
        assert.equal(blockedAt(g, tx, ty), false);
        assert.equal(blockedAt(g, tx, Math.floor(y)) || blockedAt(g, Math.floor(x), ty), false);
        x = tx + 0.5;
        y = ty + 0.5;
        assert.ok(++steps <= d[i], 'never longer than the straight steps');
      }
      assert.equal(d[tileOf(g, x, y)], 0);
    }
  }
});

test('grid: findPath without diagonals is as short as the distances, and finds nothing only where nothing is', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const g = random(seed);
    const free = freeTiles(g);
    const r = rng(seed);
    const a = free[Math.floor(r() * free.length)],
      b = free[Math.floor(r() * free.length)];
    const d = distances(g, [a])[b];
    const way = findPath(g, centreOf(g, a), centreOf(g, b), { diagonal: false });
    if (d < 0) {
      assert.equal(way, null);
      continue;
    }
    assert.equal(way!.length, Math.max(1, d));
    assert.deepEqual(way!.at(-1), centreOf(g, b));
    const diag = findPath(g, centreOf(g, a), centreOf(g, b))!;
    assert.ok(diag.length <= way!.length);
  }
});

test('grid: findPath goes around what costs, and gives up when told to', () => {
  const g = draw('.....', '.....', '.....');
  const mud = (i: number) => (i === 7 ? 10 : 0);
  const way = findPath(g, { x: 0.5, y: 1.5 }, { x: 4.5, y: 1.5 }, { cost: mud })!;
  assert.ok(!way.some((p) => p.x === 2.5 && p.y === 1.5));
  assert.equal(findPath(g, { x: 0.5, y: 0.5 }, { x: 4.5, y: 2.5 }, { maxTiles: 2 }), null);
  assert.deepEqual(findPath(g, { x: 0.2, y: 0.5 }, { x: 0.8, y: 0.6 }), [{ x: 0.8, y: 0.6 }]);
});

test('grid: a smoothed path is shorter in points and free for the body', () => {
  let saved = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const g = random(seed, 24, 16, 0.15);
    const free = freeTiles(g);
    const from = centreOf(g, free[0]);
    const way = findPath(g, from, centreOf(g, free[free.length - 1]));
    if (!way) continue;
    const short = smoothPath(g, from, way, 0.3);
    assert.deepEqual(short.at(-1), way.at(-1));
    assert.ok(short.length <= way.length);
    saved += way.length - short.length;
    let at = from;
    for (const p of short) {
      const n = Math.ceil(Math.hypot(p.x - at.x, p.y - at.y) / 0.05);
      for (let k = 0; k <= n; k++) {
        const x = at.x + ((p.x - at.x) * k) / n,
          y = at.y + ((p.y - at.y) * k) / n;
        assert.equal(bodyBlocked(g, x, y, 0.3), false, `seed ${seed} at ${x}, ${y}`);
      }
      at = p;
    }
  }
  assert.ok(saved > 100);
  assert.equal(bodyFree(draw('..', '..'), { x: 0.5, y: 0.5 }, { x: 1.5, y: 1.5 }, 0.3), true);
});

test('grid: a ray stops at the wall and says which side it hit', () => {
  const g = draw('#####', '#...#', '#...#', '#####');
  const right = raycast(g, 1.5, 1.5, 0, 10);
  assert.ok(Math.abs(right.d - 2.5) < 1e-9);
  assert.deepEqual(right.tile, [4, 1]);
  assert.equal(right.side, 'x');
  assert.equal(raycast(g, 1.5, 1.5, Math.PI / 2, 10).side, 'y');
  assert.deepEqual(raycast(g, 1.5, 1.5, 0, 2).tile, null);
  assert.equal(raycast(g, 1.5, 1.5, 0, 2).d, 2);
});

test('grid: rays agree with tiny steps', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const g = random(seed);
    const r = rng(seed * 31);
    const free = freeTiles(g);
    const p = centreOf(g, free[Math.floor(r() * free.length)]);
    const a = r() * Math.PI * 2;
    const { d } = raycast(g, p.x, p.y, a, 12);
    let k = 0;
    while (
      k < 12 &&
      !blockedAt(g, Math.floor(p.x + Math.cos(a) * k), Math.floor(p.y + Math.sin(a) * k))
    )
      k += 0.001;
    // the steps may jump over the very tip of a corner
    assert.ok(k >= d - 1e-6, `never through a wall: ${k} ${d}`);
    if (k - d > 0.002) {
      const t = d + 5e-4;
      const [x, y] = [p.x + Math.cos(a) * t, p.y + Math.sin(a) * t];
      assert.ok(Math.hypot(x - Math.round(x), y - Math.round(y)) < 0.01, 'only at a corner');
    }
  }
});

test('grid: who sees me is seen by me', () => {
  let clear = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const g = random(seed, 24, 16, 0.1);
    const r = rng(seed);
    const tiles = freeTiles(g);
    const spot = () => {
      const c = centreOf(g, tiles[Math.floor(r() * tiles.length)]);
      return [c.x + r() * 0.9 - 0.45, c.y + r() * 0.9 - 0.45];
    };
    const [[ax, ay], [bx, by]] = [spot(), spot()];
    const there = lineFree(g, ax, ay, bx, by);
    assert.equal(there, lineFree(g, bx, by, ax, ay));
    if (there) clear++;
    // looking at points only is never stricter
    if (there) assert.equal(lineFree(g, ax, ay, bx, by, 0.25), true);
  }
  assert.ok(clear > 30 && clear < 270);
});

test('grid: a field and a hundred paths on a big map are quick', () => {
  const g = random(5, 120, 80, 0.2);
  const free = freeTiles(g);
  const field = new Int16Array(g.w * g.h);
  const t0 = performance.now();
  for (let k = 0; k < 50; k++) distances(g, [free[k]], field);
  for (let k = 0; k < 100; k++)
    findPath(g, centreOf(g, free[k]), centreOf(g, free[free.length - 1 - k]));
  // takes some 100 ms; the limit only catches something quadratic
  assert.ok(performance.now() - t0 < 8000);
});
