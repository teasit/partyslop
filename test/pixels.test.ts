// The pixel-art kit (shared/pixels/): tiles join each other, frames of an effect share one size, and
// everything looks the same on every screen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Raster } from '../shared/raster.ts';
import { rng } from '../shared/rng.ts';
import { DECAL_IDS, decal, scatter } from '../shared/pixels/decals.ts';
import { FX_IDS, effect } from '../shared/pixels/fx.ts';
import { buildLevel, drawLevel, liquidAreas, readLevel } from '../shared/pixels/level.ts';
import {
  darkness,
  fogTile,
  lampLight,
  lightAt,
  lightCone,
  nightWithLamps,
} from '../shared/pixels/light.ts';
import { packShelves } from '../shared/pixels/pack.ts';
import { SAMPLES } from '../shared/pixels/samples.ts';
import { THEME_IDS, propsFor, themeOf } from '../shared/pixels/themes.ts';
import {
  AROUND,
  LIQUID_FRAMES,
  MATERIAL_IDS,
  N,
  NE,
  NW,
  S,
  TILE,
  bitsAround,
  edgeTile,
  isLiquid,
  materialOf,
  materialTile,
  paintGround,
} from '../shared/pixels/tiles.ts';
import { WALL_IDS, WALL_UP, wallPieces, wallShadows, wallTile } from '../shared/pixels/walls.ts';

const alpha = (r: Raster, x: number, y: number) => r.data[(y * r.w + x) * 4 + 3];
/** how different two lines of pixels are on average (0 … 255) */
function apart(a: Raster, ax: number, b: Raster, bx: number, columns: boolean): number {
  let sum = 0;
  const n = columns ? a.h : a.w;
  for (let k = 0; k < n; k++) {
    const [i, j] = columns
      ? [(k * a.w + ax) * 4, (k * b.w + bx) * 4]
      : [(ax * a.w + k) * 4, (bx * b.w + k) * 4];
    for (let c = 0; c < 4; c++) sum += Math.abs(a.data[i + c] - b.data[j + c]);
  }
  return sum / n / 4;
}
/**
 * the join of a tile with the next one is no worse than the worst place inside it (a joint between two
 * slabs of different tones: a quarter more is fine). `inside`: a bigger picture, painted in one go
 */
function joins(a: Raster, b: Raster, what: string, ways = [true, false], inside = a) {
  for (const columns of ways) {
    const n = columns ? a.w : a.h;
    let worst = 0;
    for (let k = 0; k + 1 < (columns ? inside.w : inside.h); k++)
      worst = Math.max(worst, apart(inside, k, inside, k + 1, columns));
    const seam = apart(a, n - 1, b, 0, columns);
    assert.ok(
      seam <= worst * 1.25 + 1,
      `${what}: seam ${seam.toFixed(1)}, inside ${worst.toFixed(1)}`,
    );
  }
}

test('tiles: 32 × 32, without holes, the same each time', () => {
  for (const id of MATERIAL_IDS)
    for (let variant = 0; variant < materialOf(id).variants; variant++) {
      const t = materialTile(id, { variant });
      assert.deepEqual([t.w, t.h], [TILE, TILE]);
      for (let i = 3; i < t.data.length; i += 4) assert.equal(t.data[i], 255, id);
      assert.deepEqual(materialTile(id, { variant }).data, t.data, id);
    }
});

test('tiles: every variant joins itself and all others', () => {
  for (const id of MATERIAL_IDS) {
    const tiles = Array.from({ length: materialOf(id).variants }, (_, variant) =>
      materialTile(id, { variant }),
    );
    const plain = tiles[0];
    const big = materialTile(id, { size: 2 });
    tiles.forEach((t, v) => {
      joins(plain, t, `${id} 0 → ${v}`, [true, false], big);
      // the outermost pixels are those of the plain tile
      for (let k = 0; k < TILE; k++)
        for (const [x, y] of [
          [k, 0],
          [k, TILE - 1],
          [0, k],
          [TILE - 1, k],
        ])
          assert.equal(t.get(x, y), plain.get(x, y), `${id} #${v} at ${x}, ${y}`);
    });
  }
  // bigger pictures repeat, too
  const big = materialTile('water', { size: 2 });
  assert.equal(big.w, TILE * 2);
  joins(big, big, 'water × 2');
});

test('tiles: liquids move and come round', () => {
  for (const id of MATERIAL_IDS.filter(isLiquid)) {
    const film = Array.from({ length: LIQUID_FRAMES }, (_, frame) => materialTile(id, { frame }));
    for (let k = 0; k < film.length; k++)
      assert.notDeepEqual(film[k].data, film[(k + 1) % film.length].data, `${id} frame ${k}`);
    assert.deepEqual(materialTile(id, { frame: LIQUID_FRAMES }).data, film[0].data);
  }
});

test('tiles: borders of neighbouring cells meet', () => {
  // an island with a bay and a cape; each cell is made on its own
  const rows = ['.......', '.####..', '.##.##.', '.#####.', '...##..', '.......'];
  const is = (x: number, y: number) => rows[y]?.[x] === '#';
  for (const id of ['grass', 'sand', 'snow', 'planks', 'metal'] as const) {
    const cells = rows.map((r, y) =>
      [...r].map((_, x) => edgeTile(id, bitsAround(x, y, is), { self: is(x, y) })),
    );
    let covered = 0;
    for (let y = 0; y < rows.length; y++)
      for (let x = 0; x + 1 < rows[0].length; x++) {
        const [a, b] = [cells[y][x], cells[y][x + 1]];
        let differ = 0;
        for (let k = 0; k < TILE; k++) {
          const [p, q] = [alpha(a, TILE - 1, k) === 255, alpha(b, 0, k) === 255];
          if (p) covered++;
          if (p !== q) differ++;
        }
        // a straight border may lie on the cell's edge: then the lower cell has none of it
        if (is(x, y) === is(x + 1, y))
          assert.ok(differ <= 5, `${id} ${x}, ${y}: ${differ} px don't meet`);
      }
    assert.ok(covered > 100);
  }
});

test('tiles: an edge has the shape its neighbours ask for', () => {
  const full = AROUND.reduce((b, [, , bit]) => b | bit, 0);
  const middle = edgeTile('grass', full);
  for (let i = 3; i < middle.data.length; i += 4) assert.equal(middle.data[i], 255);
  // grass only to the north: nothing at the lower edge, shadow included
  const north = edgeTile('grass', N | NE | NW, { self: false });
  assert.equal(alpha(north, 16, TILE - 1), 0);
  // the south end of a lawn on sand
  const end = edgeTile('grass', full & ~S, { on: 'sand' });
  assert.equal(alpha(end, 16, TILE - 1), 255);
});

test('ground: a whole map has no seams, is repeatable, and leaves liquids open if asked', () => {
  const at = (x: number, y: number) => (x > 1 && x < 5 && y > 0 && y < 3 ? 'water' : 'grass');
  const g = paintGround(7, 4, at, 9);
  assert.deepEqual([g.w, g.h], [7 * TILE, 4 * TILE]);
  assert.deepEqual(paintGround(7, 4, at, 9).data, g.data);
  assert.notDeepEqual(paintGround(7, 4, at, 10).data, g.data);
  const open = paintGround(7, 4, at, 9, { holes: true });
  assert.equal(alpha(open, 3.5 * TILE, 2 * TILE), 0);
  assert.equal(alpha(open, TILE / 2, TILE / 2), 255);
});

test('walls: 32 × 48, joined sideways and downwards, the front only where it is open', () => {
  for (const id of WALL_IDS) {
    const inner = wallTile(id, 0);
    assert.deepEqual([inner.w, inner.h], [TILE, TILE + WALL_UP]);
    for (let i = 3; i < inner.data.length; i += 4) assert.equal(inner.data[i], 255, id);
    const front = wallTile(id, S);
    assert.notDeepEqual(front.data, inner.data, id);
    joins(front, front, `${id}: front`, [true]);
  }
  const pieces = wallPieces(3, 2, (x, y) => (y === 0 || x === 1 ? 'brick' : null), 1);
  assert.equal(pieces.length, 4);
  assert.deepEqual(
    pieces.map((p) => [p.x, p.y, p.foot]),
    [
      [0, -16, 32],
      [32, -16, 32],
      [64, -16, 32],
      [32, 16, 64],
    ],
  );
  const shade = wallShadows(3, 2, (x, y) => y === 0 && x === 0);
  assert.equal(alpha(shade, 5, 5), 0, 'none on the wall itself');
  assert.ok(alpha(shade, 20, TILE + 1) > 0, 'one below it');
});

test('decals: each draws something, by its seed', () => {
  for (const id of DECAL_IDS) {
    const d = decal(id, { seed: 3 });
    assert.ok(
      d.data.some((v, i) => i % 4 === 3 && v > 0),
      `${id} is empty`,
    );
    assert.deepEqual(decal(id, { seed: 3 }).data, d.data, id);
    const turned = decal(id, { seed: 3, turn: 1 });
    assert.deepEqual([turned.w, turned.h], [d.h, d.w]);
  }
  assert.notDeepEqual(decal('puddle', { seed: 1 }).data, decal('puddle', { seed: 2 }).data);
  const spots = scatter(10, 8, 8, ['leaves', 'crack'], 4, (x) => x > 3);
  assert.equal(spots.length, 10);
  assert.ok(spots.every((s) => s.x >= 4 * TILE));
  assert.deepEqual(
    scatter(10, 8, 8, ['leaves', 'crack'], 4, (x) => x > 3),
    spots,
  );
});

test('effects: all frames have one size, none starts empty, the same each time', () => {
  for (const id of FX_IDS) {
    const fx = effect(id, { seed: 2 });
    assert.ok(fx.frames.length > 3 && fx.fps > 0, id);
    for (const f of fx.frames) assert.deepEqual([f.w, f.h], [fx.w, fx.h], id);
    assert.ok(fx.ax >= 0 && fx.ax <= fx.w && fx.ay >= 0 && fx.ay <= fx.h, `${id}: anchor`);
    const full = fx.frames.map((f) => f.data.some((v, i) => i % 4 === 3 && v > 0));
    assert.ok(full[0], `${id}: the first frame is empty`);
    if (fx.loop) assert.ok(full.every(Boolean), `${id}: a gap in the loop`);
    const again = effect(id, { seed: 2 });
    fx.frames.forEach((f, i) => assert.deepEqual(again.frames[i].data, f.data, `${id} ${i}`));
  }
  const [a, b] = [effect('shield', { color: 0xff0000 }), effect('shield', { color: 0x00ff00 })];
  assert.notDeepEqual(a.frames[0].data, b.frames[0].data);
});

test('light: lamps make holes in the dark, a torch only in front of it, fog joins itself', () => {
  const night = darkness(100, 60, [{ x: 30, y: 30, r: 20 }], { a: 0.7 });
  assert.equal(alpha(night, 30, 30), 0);
  assert.ok(alpha(night, 90, 30) > 160);
  const small = darkness(100, 60, [], { coarse: 4 });
  assert.deepEqual([small.w, small.h], [25, 15]);
  const torch = [{ x: 0, y: 0, r: 100, turn: 0, spread: 1 }];
  assert.ok(lightAt(torch, 50, 0) > 0.5);
  assert.equal(lightAt(torch, -50, 0), 0);
  assert.equal(lightAt(torch, 0, 50), 0);
  const cone = lightCone(60, 0.8);
  assert.ok(alpha(cone, 9, cone.h >> 1) > alpha(cone, 50, cone.h >> 1));
  const fog = fogTile(128, 64);
  joins(fog, fog, 'fog');
});

test('levels: a map as text, the same for the server and the screen', () => {
  const map = readLevel({ theme: 'castle', rows: ['####', '#.~#', '#:.=', '####'] });
  assert.deepEqual([map.w, map.h], [4, 4]);
  assert.equal(map.wall(0, 0), themeOf('castle').wall);
  assert.equal(map.wall(3, 2), themeOf('castle').cover);
  assert.equal(map.wall(-1, 0), null);
  assert.equal(map.material(1, 2), themeOf('castle').path);
  const free: number[][] = [];
  for (let y = -1; y < 5; y++)
    for (let x = -1; x < 5; x++) if (!map.blocked(x, y)) free.push([x, y]);
  assert.deepEqual(free, [
    [1, 1],
    [1, 2],
    [2, 2],
  ]);
});

test('levels: the sample of every theme is complete and can be drawn', () => {
  for (const id of THEME_IDS) {
    const s = SAMPLES[id];
    assert.equal(s.theme, id);
    assert.ok(s.rows.length === 12 && s.rows.every((r) => r.length === 20), `${id}: 20 × 12`);
    const map = readLevel(s);
    for (const p of s.props) {
      const [x, y] = [Math.floor(p.x), Math.floor(p.y - 0.01)];
      assert.ok(!map.wall(x, y), `${id}: ${p.model} stands in a wall`);
      // the top of a wall hides the lower half of the cell behind it
      assert.ok(!map.wall(x, y + 1) || p.y - y <= 0.5, `${id}: ${p.model} is hidden by a wall`);
    }
    for (const f of s.fx) assert.ok(effect(f.id).frames[f.at], `${id}: ${f.id} frame ${f.at}`);
  }
  const level = buildLevel(SAMPLES.sewer);
  const pic = drawLevel(level);
  assert.deepEqual([pic.w, pic.h], [640, 384]);
  assert.deepEqual(drawLevel(buildLevel(SAMPLES.sewer)).data, pic.data);
});

test('themes: props are found by their id first, then by their tags', () => {
  const list = [
    { id: 'x', tags: ['pirate'] },
    { id: 'palm', tags: ['tree'] },
    { id: 'y', tags: ['car'] },
  ];
  assert.deepEqual(
    propsFor('beach', list).map((m) => m.id),
    ['palm', 'x'],
  );
  for (const id of THEME_IDS)
    for (const p of themeOf(id).props) assert.match(p, /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/);
});

test('levels: the liquid areas cover every liquid cell once and nothing else', () => {
  const theme = 'castle';
  const maps = [
    ['########', '#..~~..#', '#.~~~~.#', '#..~~~~#', '#~.....#', '########'],
    ...Object.values(SAMPLES).map((d) => d.rows),
  ];
  for (const rows of maps) {
    const map = readLevel({ theme, rows });
    const hits = new Map<string, number>();
    const areas = liquidAreas(map);
    for (const a of areas)
      for (let y = a.y; y < a.y + a.h; y++)
        for (let x = a.x; x < a.x + a.w; x++)
          hits.set(`${x},${y}`, (hits.get(`${x},${y}`) ?? 0) + 1);
    for (let y = 0; y < map.h; y++)
      for (let x = 0; x < map.w; x++)
        assert.equal(hits.get(`${x},${y}`) ?? 0, isLiquid(map.material(x, y)) ? 1 : 0, `${x},${y}`);
    assert.ok(areas.length <= hits.size);
  }
  const pond = readLevel({ theme, rows: ['.....', '.~~~.', '.~~~.', '.....'] });
  assert.deepEqual(liquidAreas(pond), [{ x: 1, y: 1, w: 3, h: 2 }], 'a pond is one rectangle');
});

test('light: night and steady lamps in one picture look like two layers', () => {
  const lamp = { x: 40, y: 30, r: 24, color: 0xffcc66 };
  const over = darkness(96, 64, [lamp]);
  const one = nightWithLamps(over, [lamp, { x: 90, y: 60, r: 20 }]);
  const { pic, x: lx, y: ly } = lampLight(lamp, 0.22);
  const ground = [120, 90, 60];
  let lit = 0;
  for (let y = 0; y < over.h; y++)
    for (let x = 0; x < over.w; x++) {
      const i = (y * over.w + x) * 4;
      const k = over.data[i + 3] / 255;
      assert.equal(one[i + 3], over.data[i + 3], 'darkens like the night alone');
      const [px, py] = [x - lx, y - ly];
      const j = px >= 0 && py >= 0 && px < pic.w && py < pic.h ? (py * pic.w + px) * 4 : -1;
      for (let c = 0; c < 3; c++) {
        // the night with the normal blend mode, then the lamp with "add"
        const night = ground[c] * (1 - k) + over.data[i + c] * k;
        const light = j < 0 ? 0 : (pic.data[j + c] * pic.data[j + 3]) / 255;
        const both = Math.min(255, ground[c] * (1 - k) + one[i + c]);
        assert.ok(Math.abs(both - Math.min(255, night + light)) <= 1.5, `${x},${y}: ${both}`);
        lit += light;
      }
    }
  assert.ok(lit > 0);
});

test('pack: pictures lie side by side, none on another', () => {
  const rnd = rng(5);
  const sizes = Array.from({ length: 200 }, () => ({
    w: 1 + Math.floor(rnd() * 120),
    h: 1 + Math.floor(rnd() * 90),
  }));
  sizes[17] = { w: 300, h: 20 }; // wider than a page
  const { at, pages } = packShelves(sizes, 256, 1);
  assert.equal(at.length, sizes.length);
  const taken = pages.map((p) => new Uint8Array(p.w * p.h));
  sizes.forEach(({ w, h }, i) => {
    const { page, x, y } = at[i];
    const p = pages[page];
    assert.ok(x + w <= p.w && y + h <= p.h, `${i} is on its page`);
    for (let k = y; k < y + h; k++)
      for (let l = x; l < x + w; l++) {
        assert.equal(taken[page][k * p.w + l], 0, `${i} lies on another`);
        taken[page][k * p.w + l] = 1;
      }
  });
  assert.ok(pages.every((p, i) => (p.w <= 256 && p.h <= 256) || i === at[17].page));
  assert.deepEqual(packShelves([]), { at: [], pages: [] });
});
