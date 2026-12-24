// 🌅 The surroundings of 3D worlds (shared/scenery/): heights, waves, tiles, skies and moods. The
// server and every screen compute the same land from a seed, and a phone has to be able to draw it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Mesh } from '../shared/models/mesh.ts';
import {
  ISLAND_LOOKS,
  MOODS,
  MOOD_NAMES,
  TILE,
  TILE_KINDS,
  WAVES,
  auroraMesh,
  cloudMesh,
  craters,
  dunes,
  hills,
  horizon,
  islandShape,
  levelled,
  paintIsland,
  paintSky,
  pathDistance,
  rayMesh,
  skyBodies,
  skyColor,
  skyDir,
  starMesh,
  tilePixels,
  waveHeight,
  waveReach,
} from '../shared/scenery/index.ts';

/** places all over a square of ±r metres */
function* places(r: number, step: number) {
  for (let x = -r; x <= r; x += step) for (let z = -r; z <= r; z += step) yield [x, z] as const;
}

test('land: finite, the same for the same seed, another one for another', () => {
  for (const make of [hills, dunes, craters]) {
    const a = make({ seed: 5, height: 3 }),
      b = make({ seed: 5, height: 3 }),
      c = make({ seed: 6, height: 3 });
    let differs = 0;
    for (const [x, z] of places(80, 7.3)) {
      const h = a(x, z);
      assert.ok(Number.isFinite(h) && Math.abs(h) < 12, `${make.name}: ${h}`);
      assert.equal(h, b(x, z));
      if (Math.abs(h - c(x, z)) > 0.01) differs++;
    }
    assert.ok(differs > 20, `${make.name}: the seed changes nothing`);
  }
});

test('land: level where the game is played, no step at its edge', () => {
  for (const make of [hills, dunes, craters]) {
    const f = make({ seed: 2, flat: 12 });
    for (const [x, z] of places(12, 1.7)) if (Math.hypot(x, z) < 12) assert.equal(f(x, z), 0);
    for (let a = 0; a < 6.28; a += 0.3)
      assert.ok(Math.abs(f(Math.cos(a) * 12.2, Math.sin(a) * 12.2)) < 0.25, make.name);
  }
});

test('islands: land in the middle, sea all around, the beach in between', () => {
  for (const size of [12, 34, 80])
    for (let seed = 1; seed <= 12; seed++) {
      const isle = islandShape({ size, seed });
      assert.ok(isle.height(0, 0) > 0.3, `size ${size} seed ${seed}: the middle is under water`);
      for (let a = 0; a < 6.28; a += 0.2) {
        const far = size * 0.8;
        assert.ok(isle.height(Math.cos(a) * far, Math.sin(a) * far) < 0);
      }
      for (const [x, z] of places(size * 0.7, size / 17)) {
        const h = isle.height(x, z),
          d = isle.inland(x, z);
        assert.ok(Number.isFinite(h));
        if (d > isle.beach) assert.ok(h > 0, `size ${size} seed ${seed}: a hole at ${x}, ${z}`);
      }
    }
});

test('levelled: a place for a house is flat, the land far from it stays', () => {
  const f = hills({ seed: 3, height: 6 });
  const g = levelled(f, [{ x: 20, z: -10, r: 4 }]);
  const y = g(20, -10);
  for (let a = 0; a < 6.28; a += 0.5)
    assert.ok(Math.abs(g(20 + Math.cos(a) * 3.5, -10 + Math.sin(a) * 3.5) - y) < 1e-9);
  assert.equal(g(60, 60), f(60, 60));
});

test('pathDistance: from the nearest part of the way', () => {
  const way = [
    [0, 0],
    [10, 0],
    [10, 10],
  ] as const;
  assert.equal(pathDistance(way, 5, 3), 3);
  assert.equal(pathDistance(way, 13, 5), 3);
  assert.equal(pathDistance(way, -4, 3), 5);
});

test('waves: never higher than their reach, and they move', () => {
  for (const [name, w] of Object.entries(WAVES)) {
    const reach = waveReach(w);
    let moved = false;
    for (const [x, z] of places(40, 6.1))
      for (const t of [0, 1.3, 77]) {
        const h = waveHeight(w, x, z, t);
        assert.ok(Math.abs(h) <= reach + 1e-9, `${name}: ${h} > ${reach}`);
        if (Math.abs(h - waveHeight(w, x, z, t + 0.5)) > 1e-4) moved = true;
      }
    assert.equal(moved, reach > 0, name);
  }
});

test('tiles: opaque, painted again the same, no seam at the edge', () => {
  for (const kind of TILE_KINDS) {
    const { size, data } = tilePixels(kind, 3);
    assert.equal(size, TILE);
    assert.equal(data.length, TILE * TILE * 4);
    for (let i = 3; i < data.length; i += 4) assert.equal(data[i], 255, `${kind}: a hole`);
    // the step from the last column (row) to the first is not bigger than the steps inside
    const step = (x0: number, x1: number, rows: boolean) => {
      let sum = 0;
      for (let k = 0; k < TILE; k++) {
        const a = rows ? x0 * TILE + k : k * TILE + x0,
          b = rows ? x1 * TILE + k : k * TILE + x1;
        for (let c = 0; c < 3; c++) sum += Math.abs(data[a * 4 + c] - data[b * 4 + c]);
      }
      return sum / TILE;
    };
    for (const rows of [false, true]) {
      let most = 0;
      for (let i = 0; i < TILE - 1; i++) most = Math.max(most, step(i, i + 1, rows));
      const seam = step(TILE - 1, 0, rows);
      assert.ok(seam <= most * 1.15 + 2, `${kind}: a seam (${seam}, inside at most ${most})`);
    }
  }
  assert.notDeepEqual(tilePixels('grass', 1).data, tilePixels('grass', 2).data);
});

test('paintIsland: every look, opaque; a path is another colour than the grass', () => {
  const isle = islandShape({ size: 30, seed: 4 });
  const at = (p: { size: number; data: Uint8ClampedArray }, x: number, z: number) => {
    const i = Math.floor(((x + 24) / 48) * p.size),
      j = Math.floor(((z + 24) / 48) * p.size);
    return [...p.data.slice((j * p.size + i) * 4, (j * p.size + i) * 4 + 4)];
  };
  for (const look of Object.values(ISLAND_LOOKS)) {
    const p = paintIsland(isle, look, { half: 24, size: 96 });
    assert.equal(p.data.length, 96 * 96 * 4);
    for (let i = 3; i < p.data.length; i += 4) assert.equal(p.data[i], 255);
  }
  const plain = paintIsland(isle, ISLAND_LOOKS.tropic, { half: 24, size: 96 });
  const paved = paintIsland(isle, ISLAND_LOOKS.tropic, {
    half: 24,
    size: 96,
    paths: [
      {
        points: [
          [-5, 0],
          [5, 0],
        ],
        width: 2,
      },
    ],
  });
  assert.notDeepEqual(at(plain, 0, 0), at(paved, 0, 0));
  assert.deepEqual(at(plain, 0, -6), at(paved, 0, -6));
});

test('sky: directions and the gradient', () => {
  const near = (a: number[], b: number[]) =>
    a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-9, `${a}`));
  near(skyDir(0, 0), [1, 0, 0]);
  near(skyDir(-90, 0), [0, 0, -1]);
  near(skyDir(30, 90), [0, 1, 0]);
  const stops: [number, number][] = [
    [0, 0x000000],
    [90, 0x6464c8],
  ];
  assert.equal(skyColor(stops, -5), 0);
  assert.equal(skyColor(stops, 45), 0x323264);
  assert.equal(skyColor(stops, 90), 0x6464c8);
});

/** triangles of everything around a scene: a phone draws it in every frame */
const MAX_SKY_TRIANGLES = 14_000;

test('moods: every sky can be built, is the same every time and stays within the budget', () => {
  assert.ok(MOOD_NAMES.length >= 12);
  for (const name of MOOD_NAMES) {
    const m = MOODS[name];
    const build = () => {
      const g = new Mesh();
      skyBodies(g, m.bodies ?? []);
      horizon(g, m.horizon ?? [], { hazeColor: m.fog?.color });
      const all = [g];
      if (m.stars) all.push(starMesh(m.stars));
      if (m.clouds) all.push(cloudMesh(m.clouds, { az: -90, el: 30 }));
      if (m.aurora) all.push(auroraMesh(m.aurora));
      if (m.rays) all.push(rayMesh(m.rays));
      return all;
    };
    const meshes = build(),
      again = build();
    let tris = 0;
    meshes.forEach((g, i) => {
      assert.ok(g.pos.every(Number.isFinite), `${name}: a broken corner`);
      assert.deepEqual(g.pos, again[i].pos);
      tris += g.idx.length / 3;
    });
    assert.ok(tris < MAX_SKY_TRIANGLES, `${name}: ${tris} triangles`);
    const sky = paintSky(m.sky, 128);
    assert.equal(sky.data.length, 128 * 64 * 4);
    for (let i = 3; i < sky.data.length; i += 4) assert.equal(sky.data[i], 255, name);
  }
});
