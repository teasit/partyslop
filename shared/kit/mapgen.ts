/**
 * Levels from a seed: send the seed, and every screen builds the same map. All of them promise
 * that every free tile can be reached from every other one, and that the spawns are free.
 *
 *   const m = arena(seed, { w: 40, h: 24, cover: 0.12 });     // fair: the same from both ends
 *   const m = rooms(seed, { w: 60, h: 40 });                  // a station, a dungeon
 *   const m = caves(seed, { w: 60, h: 40 });
 *   const isle = island(seed, { w: 64, h: 64 });              // heights and biomes, for 3D too
 *   const palms = scatter(rng(seed), { w: 64, h: 64, gap: 3, ok: (x, y) => isle.biomeAt(x, y) === GRASS });
 *   const road = loop(seed, { w: 80, h: 60, width: 6 });      // a race track in the open
 *
 * A map is a `Grid` (./grid.ts), so everything there works on it. Its borders are walls.
 */
import { rng } from '../rng.ts';
import { TAU, clamp, wrapAngle, type Box, type Pt } from './geom.ts';
import { centreOf, connected, distances, freeTiles, regions, type Grid } from './grid.ts';
import { fractal } from './noise.ts';

export const FLOOR = 0;
export const WALL = 1;
/** a low block: stops walking, not looking (see `lowCover`) */
export const COVER = 2;

export interface GenMap extends Grid {
  cells: Uint8Array;
  /** middles of free tiles, in the order they are given out: the first ones are far apart */
  spawns: Pt[];
}

/** The same map for eyes and bullets: over `COVER` one can look and shoot. */
export const lowCover = (g: Grid): Grid => ({ ...g, solid: (c) => c === WALL });

/** `n` free tiles far away from each other (each one the furthest from those before). */
export function farApart(g: Grid, n: number, first?: number): Pt[] {
  const free = freeTiles(g);
  if (!free.length) return [];
  const pick = (d: Int16Array) => free.reduce((a, i) => (d[i] > d[a] ? i : a), free[0]);
  // from anywhere the furthest tile is an end of the map
  const out = [first ?? pick(distances(g, [free[0]]))];
  while (out.length < Math.min(n, free.length)) out.push(pick(distances(g, out)));
  return out.map((i) => centreOf(g, i));
}

/**
 * Makes one connected map of a torn one: parts smaller than `min` tiles are filled in, the others
 * get a tunnel (2 wide) to the biggest one. Changes `cells`; the border stays closed. Good for
 * hand-made and random maps alike.
 */
export function joinParts(g: Grid & { cells: Uint8Array }, min = 12) {
  const { w, h, cells } = g;
  const { part, sizes } = regions(g);
  if (sizes.length <= 1) return;
  const main = sizes.indexOf(Math.max(...sizes));
  for (let i = 0; i < w * h; i++)
    if (part[i] >= 0 && part[i] !== main && sizes[part[i]] < min) cells[i] = WALL;
  const inner = (i: number) => {
    const x = i % w,
      y = Math.floor(i / w);
    return x > 0 && y > 0 && x < w - 1 && y < h - 1;
  };
  for (;;) {
    const now = regions(g);
    if (now.sizes.length <= 1) return;
    const big = now.sizes.indexOf(Math.max(...now.sizes));
    // through the walls from the big part to the nearest other one
    const prev = new Int32Array(w * h).fill(-1);
    const q: number[] = [];
    for (let i = 0; i < w * h; i++)
      if (now.part[i] === big) {
        prev[i] = i;
        q.push(i);
      }
    let end = -1;
    for (let k = 0; k < q.length && end < 0; k++) {
      const i = q[k];
      const x = i % w;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
        if (j < 0 || j >= w * h || prev[j] >= 0) continue;
        if (now.part[j] < 0 && !inner(j)) continue;
        prev[j] = i;
        q.push(j);
        if (now.part[j] >= 0) {
          end = j;
          break;
        }
      }
    }
    if (end < 0) {
      // walled off by the border itself: nothing to dig through
      for (let i = 0; i < w * h; i++) if (now.part[i] >= 0 && now.part[i] !== big) cells[i] = WALL;
      return;
    }
    for (let i = end; prev[i] !== i; i = prev[i])
      for (const j of [i, i + 1, i + w]) if (now.part[j] < 0 && inner(j)) cells[j] = FLOOR;
  }
}

/** Fills the outermost tiles with walls. */
function closeBorder(cells: Uint8Array, w: number, h: number) {
  for (let x = 0; x < w; x++) cells[x] = cells[(h - 1) * w + x] = WALL;
  for (let y = 0; y < h; y++) cells[y * w] = cells[y * w + w - 1] = WALL;
}

// ------------------------------------------------------------------ rooms

export interface RoomsMap extends GenMap {
  /** the rooms (tiles x0 … x1 − 1): the first is the start, the last the furthest from it */
  rooms: Box[];
}

/** Rooms and corridors: every room has a way in, some have two (`loops`: chases don't end). */
export function rooms(
  seed: number,
  o: { w: number; h: number; rooms?: number; min?: number; max?: number; loops?: number },
): RoomsMap {
  const { w, h, min = 4, loops = 0.35 } = o;
  const max = Math.max(min, Math.min(o.max ?? 9, w - 2, h - 2));
  const want = o.rooms ?? Math.max(3, Math.round((w * h) / 160));
  const r = rng(seed);
  const int = (a: number, b: number) => a + Math.floor(r() * (b - a + 1));
  const cells = new Uint8Array(w * h).fill(WALL);
  const list: Box[] = [];
  for (let k = 0; k < want * 30 && list.length < want; k++) {
    const rw = int(min, max),
      rh = int(min, Math.max(min, Math.round(max * 0.8)));
    if (rw > w - 2 || rh > h - 2) continue;
    const x0 = int(1, w - 1 - rw),
      y0 = int(1, h - 1 - rh);
    const b: Box = { x0, y0, x1: x0 + rw, y1: y0 + rh };
    // at least two tiles of wall in between
    if (list.some((q) => b.x0 < q.x1 + 2 && b.x1 + 2 > q.x0 && b.y0 < q.y1 + 2 && b.y1 + 2 > q.y0))
      continue;
    list.push(b);
  }
  if (!list.length) list.push({ x0: 1, y0: 1, x1: w - 1, y1: h - 1 });
  const dig = (x: number, y: number) => {
    if (x > 0 && y > 0 && x < w - 1 && y < h - 1) cells[y * w + x] = FLOOR;
  };
  for (const b of list)
    for (let y = b.y0; y < b.y1; y++) for (let x = b.x0; x < b.x1; x++) dig(x, y);
  const mid = (b: Box): [number, number] => [(b.x0 + b.x1) >> 1, (b.y0 + b.y1) >> 1];
  const corridor = (a: Box, b: Box) => {
    let [x, y] = mid(a);
    const [tx, ty] = mid(b);
    const flat = r() < 0.5;
    for (const horiz of [flat, !flat]) {
      while (horiz ? x !== tx : y !== ty) {
        // two wide: people pass each other
        dig(x, y);
        if (horiz) {
          dig(x, y + 1);
          x += Math.sign(tx - x);
        } else {
          dig(x + 1, y);
          y += Math.sign(ty - y);
        }
      }
      dig(x, y);
      dig(x + 1, y);
      dig(x, y + 1);
      dig(x + 1, y + 1);
    }
  };
  // the shortest net that connects all rooms, then a few more ways
  const gap = (a: Box, b: Box) => {
    const [ax, ay] = mid(a),
      [bx, by] = mid(b);
    return Math.abs(ax - bx) + Math.abs(ay - by);
  };
  const inNet = [list[0]];
  const rest = list.slice(1);
  const joined = new Set<string>();
  const join = (a: Box, b: Box) => {
    joined.add([list.indexOf(a), list.indexOf(b)].sort((p, q) => p - q).join());
    corridor(a, b);
  };
  while (rest.length) {
    let best: [Box, Box] = [inNet[0], rest[0]];
    for (const a of inNet) for (const b of rest) if (gap(a, b) < gap(...best)) best = [a, b];
    join(...best);
    inNet.push(best[1]);
    rest.splice(rest.indexOf(best[1]), 1);
  }
  for (let k = 0; k < Math.round(list.length * loops); k++) {
    const a = list[int(0, list.length - 1)];
    const near = list
      .filter((b) => b !== a)
      .sort((p, q) => gap(a, p) - gap(a, q))
      .find((b) => !joined.has([list.indexOf(a), list.indexOf(b)].sort((p, q) => p - q).join()));
    if (near) join(a, near);
  }
  closeBorder(cells, w, h);
  const g = { w, h, cells };
  // the start is an end of the map; the others in the order one gets to them
  const spot = (b: Box) => {
    const [x, y] = mid(b);
    return y * w + x;
  };
  const from0 = distances(g, [spot(list[0])]);
  const start = list.reduce((a, b) => (from0[spot(b)] > from0[spot(a)] ? b : a));
  const d = distances(g, [spot(start)]);
  list.sort((a, b) => d[spot(a)] - d[spot(b)]);
  return { ...g, rooms: list, spawns: farApart(g, 8, spot(list[0])) };
}

// ------------------------------------------------------------------ caves

/** Caves: random stones that are smoothed until they look grown. `open` 0 … 1: how roomy. */
export function caves(
  seed: number,
  o: { w: number; h: number; open?: number; steps?: number },
): GenMap {
  const { w, h, open = 0.55, steps = 5 } = o;
  const r = rng(seed);
  let cells = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) cells[i] = r() < open ? FLOOR : WALL;
  closeBorder(cells, w, h);
  for (let k = 0; k < steps; k++) {
    const next = new Uint8Array(w * h).fill(WALL);
    for (let y = 1; y < h - 1; y++)
      for (let x = 1; x < w - 1; x++) {
        let walls = 0;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) walls += cells[(y + dy) * w + x + dx];
        next[y * w + x] = walls >= 5 ? WALL : FLOOR;
      }
    cells = next;
  }
  const g = { w, h, cells };
  // a very tight one may have closed completely: a hall in the middle
  if (freeTiles(g).length < (w * h) / 10)
    for (let y = Math.floor(h * 0.3); y < h * 0.7; y++)
      for (let x = Math.floor(w * 0.25); x < w * 0.75; x++)
        if (x > 0 && y > 0 && x < w - 1 && y < h - 1) cells[y * w + x] = FLOOR;
  joinParts(g);
  return { ...g, spawns: farApart(g, 8) };
}

// ------------------------------------------------------------------ arenas

/** the blocks an arena is made of: tiles from their corner */
const BLOCKS: readonly (readonly [number, number])[][] = [
  [[0, 0]],
  [
    [0, 0],
    [1, 0],
  ],
  [
    [0, 0],
    [0, 1],
    [0, 2],
  ],
  [
    [0, 0],
    [1, 0],
    [2, 0],
    [3, 0],
  ],
  [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ],
  [
    [0, 0],
    [1, 0],
    [2, 0],
    [0, 1],
    [0, 2],
  ],
];

/**
 * An arena with cover that is the same for both sides: `turn` (default) looks the same turned by
 * 180°, `mirror` left and right, `quarter` in all four corners. Two of the `spawns` that follow
 * each other lie opposite; there is room around each of the eight.
 */
export function arena(
  seed: number,
  o: {
    w: number;
    h: number;
    /** the share of the floor that is covered (default 0.12) */
    cover?: number;
    /** the share of the blocks that are low `COVER` (default 0.5) */
    low?: number;
    symmetry?: 'turn' | 'mirror' | 'quarter';
  },
): GenMap {
  const { w, h, cover = 0.12, low = 0.5, symmetry = 'turn' } = o;
  const r = rng(seed);
  const cells = new Uint8Array(w * h);
  closeBorder(cells, w, h);
  const g = { w, h, cells };
  const at = (x: number, y: number) => y * w + x;
  const twins = (x: number, y: number) => {
    const turned = at(w - 1 - x, h - 1 - y);
    const left = at(w - 1 - x, y);
    const list =
      symmetry === 'turn'
        ? [at(x, y), turned]
        : symmetry === 'mirror'
          ? [at(x, y), left]
          : [at(x, y), left, at(x, h - 1 - y), turned];
    return [...new Set(list)];
  };
  const mx = w >> 1,
    my = h >> 1;
  const corners: [number, number][] = [
    [2, my],
    [2, 2],
    [2, h - 3],
    [mx, 2],
  ];
  const spots =
    symmetry === 'mirror'
      ? // left against right
        [
          [2, my],
          [2, 2],
          [2, h - 3],
          [Math.max(2, mx >> 1), my],
        ].flatMap(([x, y]) => [
          [x, y],
          [w - 1 - x, y],
        ])
      : corners.flatMap(([x, y]) => [
          [x, y],
          [w - 1 - x, h - 1 - y],
        ]);
  const spawns = [...new Set(spots.map(([x, y]) => at(x, y)))];
  const keep = (i: number) =>
    spawns.some(
      (s) =>
        Math.abs((s % w) - (i % w)) <= 1 && Math.abs(Math.floor(s / w) - Math.floor(i / w)) <= 1,
    );
  const goal = (w - 2) * (h - 2) * cover;
  let used = 0;
  for (let k = 0; k < 600 && used < goal; k++) {
    const block = BLOCKS[Math.floor(r() * BLOCKS.length)];
    const flip = r() < 0.5;
    const code = r() < low ? COVER : WALL;
    const x0 = 1 + Math.floor(r() * (w - 2)),
      y0 = 1 + Math.floor(r() * (h - 2));
    const set = new Set<number>();
    let ok = true;
    for (const [bx, by] of block) {
      const x = x0 + (flip ? by : bx),
        y = y0 + (flip ? bx : by);
      if (x < 1 || y < 1 || x > w - 2 || y > h - 2) ok = false;
      else for (const i of twins(x, y)) set.add(i);
    }
    // nothing beside another block: always a gap of a tile to slip through
    for (const i of set) {
      if (!ok) break;
      if (cells[i] || keep(i)) ok = false;
      for (const j of [i - 1, i + 1, i - w, i + w, i - w - 1, i - w + 1, i + w - 1, i + w + 1]) {
        const x = j % w,
          y = Math.floor(j / w);
        if (!set.has(j) && cells[j] && x > 0 && y > 0 && x < w - 1 && y < h - 1) ok = false;
      }
    }
    if (!ok) continue;
    for (const i of set) cells[i] = code;
    if (connected(g)) used += set.size;
    else for (const i of set) cells[i] = FLOOR;
  }
  return { ...g, spawns: spawns.map((i) => centreOf(g, i)) };
}

// ------------------------------------------------------------------ islands

export const SEA = 0;
export const SAND = 1;
export const GRASS = 2;
export const ROCK = 3;

export interface Island extends GenMap {
  /** height per tile: below 0 is the sea, 1 the highest top */
  height: Float32Array;
  /** the height anywhere, smooth between the middles of the tiles */
  heightAt(x: number, y: number): number;
  biomeAt(x: number, y: number): number;
}

/**
 * One island in the sea: `cells` are the biomes (SEA, SAND, GRASS, ROCK), only the sea is solid.
 * `rough` 0 … 1: a round dot … bays and headlands. Little islets around it are left out, so all
 * land is connected.
 */
export function island(
  seed: number,
  o: { w: number; h: number; rough?: number; size?: number },
): Island {
  const { w, h, rough = 0.5, size = 0.8 } = o;
  const height = new Float32Array(w * h);
  const cell = Math.max(4, Math.min(w, h) / 4);
  let top = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const nx = (2 * (x + 0.5)) / w - 1,
        ny = (2 * (y + 0.5)) / h - 1;
      // 1 in the middle, 0 at the coast, negative in the sea – whatever the noise says, the edge
      // of the map is water
      const d = Math.hypot(nx, ny) / size;
      const bump = (fractal(x, y, cell, seed, 4) - 0.5) * 2;
      const v = 1 - d * d + bump * rough * 0.9 - Math.max(0, d - 1) * 2;
      const edge = Math.min(x, y, w - 1 - x, h - 1 - y);
      height[y * w + x] = edge < 1 ? Math.min(-0.2, v) : v;
      top = Math.max(top, height[y * w + x]);
    }
  if (top <= 0) {
    // the noise ate the whole island: a round one instead
    const i = (h >> 1) * w + (w >> 1);
    height[i] = top = 0.5;
  }
  const g: Grid = { w, h, cells: height, solid: (v) => v <= 0 };
  const { part, sizes } = regions(g);
  const main = sizes.indexOf(Math.max(...sizes));
  for (let i = 0; i < w * h; i++) {
    if (height[i] > 0) height[i] = part[i] === main ? height[i] / top : -0.05;
  }
  const cells = Uint8Array.from(height, (v) =>
    v <= 0 ? SEA : v < 0.18 ? SAND : v < 0.72 ? GRASS : ROCK,
  );
  const land = { w, h, cells, solid: (c: number) => c === SEA };
  const at = (x: number, y: number) => height[clamp(y, 0, h - 1) * w + clamp(x, 0, w - 1)];
  return {
    ...land,
    height,
    spawns: farApart(land, 8),
    heightAt(x, y) {
      const gx = x - 0.5,
        gy = y - 0.5;
      const ix = Math.floor(gx),
        iy = Math.floor(gy);
      const fx = gx - ix,
        fy = gy - iy;
      const a = at(ix, iy),
        b = at(ix + 1, iy),
        c = at(ix, iy + 1),
        d = at(ix + 1, iy + 1);
      return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
    },
    biomeAt(x, y) {
      const tx = Math.floor(x),
        ty = Math.floor(y);
      return tx < 0 || ty < 0 || tx >= w || ty >= h ? SEA : cells[ty * w + tx];
    },
  };
}

// ------------------------------------------------------------------ scattering

/**
 * Points that are all at least `gap` apart: trees, stones, crates, coins – even, but not in rows.
 * `ok` says where something may stand; `max` limits how many.
 */
export function scatter(
  rnd: () => number,
  o: { w: number; h: number; gap: number; ok?: (x: number, y: number) => boolean; max?: number },
): Pt[] {
  const { w, h, gap, ok, max = Infinity } = o;
  // at most one point fits into a cell of this size
  const cell = gap / Math.SQRT2;
  const cw = Math.ceil(w / cell),
    ch = Math.ceil(h / cell);
  const at = new Int32Array(cw * ch).fill(-1);
  const out: Pt[] = [];
  const tries = Math.ceil(((w * h) / (gap * gap)) * 12);
  for (let k = 0; k < tries && out.length < max; k++) {
    const x = rnd() * w,
      y = rnd() * h;
    const cx = Math.floor(x / cell),
      cy = Math.floor(y / cell);
    let free = !ok || ok(x, y);
    for (let j = Math.max(0, cy - 2); free && j <= Math.min(ch - 1, cy + 2); j++)
      for (let i = Math.max(0, cx - 2); free && i <= Math.min(cw - 1, cx + 2); i++) {
        const p = out[at[j * cw + i]];
        if (p && Math.hypot(p.x - x, p.y - y) < gap) free = false;
      }
    if (!free) continue;
    at[cy * cw + cx] = out.length;
    out.push({ x, y });
  }
  return out;
}

// ------------------------------------------------------------------ loops

export interface Loop {
  /** the middle of the road, evenly spaced, closed (the last one is followed by the first) */
  pts: Pt[];
  length: number;
  width: number;
  /** the place `s` along the loop, `d` beside the middle (+ = to the right), and its direction */
  at(s: number, d?: number): Pt & { angle: number };
  /** the nearest place on the loop: how far along (for a `LapCounter`) and how far beside it */
  find(p: Pt): { s: number; d: number };
  /** is the point on the road? */
  on(p: Pt): boolean;
}

/**
 * A closed road that never crosses itself, with bends one can drive (radius ≥ 0.7 × its width).
 * `wild` 0 … 1: an oval … a road that winds through the whole map. `s` = 0, the start line, lies on
 * the longest straight.
 */
export function loop(
  seed: number,
  o: { w: number; h: number; width?: number; wild?: number },
): Loop {
  const { w, h, wild = 0.6 } = o;
  const width = Math.min(o.width ?? 6, Math.min(w, h) / 5);
  const r = rng(seed);
  const edge = width / 2 + 0.5;
  const room = [w - 2 * edge, h - 2 * edge];
  // the road goes around a random tree of cells on a coarse grid: such a way is always closed, and
  // two parts of it are never closer than `gap`
  const gap = width * 1.6;
  // – and the calmer it is, the fewer and bigger the cells are
  const most = 1.5 + 4.5 * clamp(wild, 0, 1);
  const [nx, ny] = room.map((v) =>
    Math.max(1, Math.floor(Math.min((v / gap + 1) / 2, (most * v) / Math.max(...room) + 0.5))),
  );
  const size = wild > 0 ? 1 + Math.round((nx * ny - 1) * (0.3 + 0.6 * Math.min(1, wild))) : 1;
  const corners = aroundTree(nx, ny, size, r);
  // stretched over the whole map
  const [xs, ys] = [corners.map((p) => p.x), corners.map((p) => p.y)];
  const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
  const sx = room[0] / (Math.max(...xs) - x0),
    sy = room[1] / (Math.max(...ys) - y0);
  const poly = corners.map((p) => ({ x: edge + (p.x - x0) * sx, y: edge + (p.y - y0) * sy }));
  if (r() < 0.5) poly.reverse();
  const square = evenly(rounded(poly, Math.min(sx, sy) / 2));
  // softer than a grid – as soft as it can be without getting too narrow anywhere
  let road = square;
  for (let soft = Math.round((width * width) / 2); soft >= 1; soft = Math.floor(soft / 2)) {
    const c = evenly(softened(square.pts, soft));
    if (!drivable(c, width)) continue;
    road = c;
    break;
  }
  road.pts = fromStraight(road.pts);
  const { pts, length } = road;
  const n = pts.length;
  const step = length / n;
  const at = (s: number, d = 0) => {
    const u = (((s / step) % n) + n) % n;
    const i = Math.floor(u) % n;
    const f = u - Math.floor(u);
    const a = pts[i],
      b = pts[(i + 1) % n];
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    return {
      x: a.x + (b.x - a.x) * f - Math.sin(angle) * d,
      y: a.y + (b.y - a.y) * f + Math.cos(angle) * d,
      angle,
    };
  };
  const find = (p: Pt) => {
    let best = Infinity,
      s = 0,
      side = 0;
    for (let i = 0; i < n; i++) {
      const a = pts[i],
        b = pts[(i + 1) % n];
      const dx = b.x - a.x,
        dy = b.y - a.y;
      const l2 = dx * dx + dy * dy;
      const f = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / l2, 0, 1);
      const ox = p.x - a.x - dx * f,
        oy = p.y - a.y - dy * f;
      const d = Math.hypot(ox, oy);
      if (d >= best) continue;
      best = d;
      s = (i + f) * step;
      side = dx * oy - dy * ox >= 0 ? 1 : -1;
    }
    return { s: s % length, d: best * side };
  };
  return { pts, length, width, at, find, on: (p) => Math.abs(find(p).d) <= width / 2 };
}

/** The same closed line with points about 1 unit apart, all equally far. */
function evenly(raw: Pt[]): { pts: Pt[]; length: number } {
  const n = raw.length;
  const cum = [0];
  for (let i = 0; i < n; i++) {
    const a = raw[i],
      b = raw[(i + 1) % n];
    cum.push(cum[i] + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const m = Math.max(12, Math.round(cum[n]));
  const pts: Pt[] = [];
  let i = 0;
  for (let k = 0; k < m; k++) {
    const s = (cum[n] * k) / m;
    while (cum[i + 1] < s) i++;
    const f = (s - cum[i]) / (cum[i + 1] - cum[i]);
    const a = raw[i],
      b = raw[(i + 1) % n];
    pts.push({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });
  }
  let length = 0;
  pts.forEach((p, j) => {
    const q = pts[(j + 1) % m];
    length += Math.hypot(q.x - p.x, q.y - p.y);
  });
  return { pts, length };
}

/** The corners of the way around a random tree of `size` cells: each cell is 2 × 2 corners. */
function aroundTree(nx: number, ny: number, size: number, r: () => number): Pt[] {
  const DIRS = [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ];
  /** cell → which of the four neighbours it is joined with */
  const tree = new Map<number, boolean[]>();
  const first = Math.floor(r() * nx * ny);
  tree.set(first, [false, false, false, false]);
  while (tree.size < size) {
    const open: [number, number, number][] = [];
    for (const i of tree.keys())
      DIRS.forEach(([dx, dy], d) => {
        const x = (i % nx) + dx,
          y = Math.floor(i / nx) + dy;
        const j = y * nx + x;
        if (x >= 0 && y >= 0 && x < nx && y < ny && !tree.has(j)) open.push([i, j, d]);
      });
    const [i, j, d] = open[Math.floor(r() * open.length)];
    tree.set(j, [false, false, false, false]);
    tree.get(i)![d] = true;
    tree.get(j)![(d + 2) % 4] = true;
  }
  // clockwise around it: from the corner in direction d along that side, or over to the neighbour
  const way: Pt[] = [];
  const start = Math.min(...tree.keys());
  let cell = start;
  let c = 0; // 0 top left, 1 top right, 2 bottom right, 3 bottom left
  do {
    const x = cell % nx,
      y = Math.floor(cell / nx);
    way.push({ x: 2 * x + (c === 1 || c === 2 ? 1 : 0), y: 2 * y + (c >= 2 ? 1 : 0) });
    // the side ahead of corner c looks up, right, down, left
    const d = [3, 0, 1, 2][c];
    if (tree.get(cell)![d]) {
      cell += DIRS[d][0] + DIRS[d][1] * nx;
      // up into the neighbour: its bottom left corner is the next one, and so on around
      c = (c + 3) % 4;
    } else c = (c + 1) % 4;
  } while (cell !== start || c !== 0);
  return way;
}

/** A closed line with its corners cut round (quarter circles of radius `rad`). */
function rounded(poly: Pt[], rad: number): Pt[] {
  const n = poly.length;
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const a = poly[(i + n - 1) % n],
      p = poly[i],
      b = poly[(i + 1) % n];
    const la = Math.hypot(p.x - a.x, p.y - a.y),
      lb = Math.hypot(b.x - p.x, b.y - p.y);
    const ux = (p.x - a.x) / la,
      uy = (p.y - a.y) / la,
      vx = (b.x - p.x) / lb,
      vy = (b.y - p.y) / lb;
    // straight on: no corner
    if (ux * vx + uy * vy > 0.5) continue;
    // around the middle of the quarter circle
    const mx = p.x - ux * rad + vx * rad,
      my = p.y - uy * rad + vy * rad;
    for (let k = 0; k <= 8; k++) {
      const t = (k / 8) * (Math.PI / 2);
      const [c, s] = [Math.cos(t) * rad, Math.sin(t) * rad];
      out.push({ x: mx - vx * c + ux * s, y: my - vy * c + uy * s });
    }
  }
  return out;
}

/** Every point moves to the middle of its neighbours, `times` times. */
function softened(pts: Pt[], times: number): Pt[] {
  const n = pts.length;
  let now = pts;
  for (let k = 0; k < times; k++) {
    const old = now;
    now = old.map((p, i) => {
      const a = old[(i + n - 1) % n],
        b = old[(i + 1) % n];
      return { x: (a.x + 2 * p.x + b.x) / 4, y: (a.y + 2 * p.y + b.y) / 4 };
    });
  }
  return now;
}

/** How much the line turns at each point (rad). */
const turnsOf = (pts: Pt[]): number[] =>
  pts.map((p, i) => {
    const a = pts[(i + pts.length - 1) % pts.length],
      b = pts[(i + 1) % pts.length];
    return wrapAngle(Math.atan2(b.y - p.y, b.x - p.x) - Math.atan2(p.y - a.y, p.x - a.x));
  });

/** The same points, beginning in the middle of the longest straight. */
function fromStraight(pts: Pt[]): Pt[] {
  const n = pts.length;
  const turn = turnsOf(pts);
  let best = 0,
    from = 0,
    run = 0;
  for (let i = 0; i < 2 * n; i++) {
    run = Math.abs(turn[i % n]) < 0.06 ? run + 1 : 0;
    if (run > best && run <= n) {
      best = run;
      from = i - (run >> 1);
    }
  }
  return pts.map((_, i) => pts[(from + i) % n]);
}

/** No bend much tighter than the road is wide, and no two parts of it that touch. */
function drivable({ pts, length }: { pts: Pt[]; length: number }, width: number): boolean {
  const n = pts.length;
  const step = length / n;
  const turn = turnsOf(pts);
  const near = Math.ceil((width * 3) / step);
  for (let i = 0; i < n; i++) {
    const bend = turn[i] + turn[(i + 1) % n] + turn[(i + 2) % n];
    if (Math.abs(bend) > (3 * step) / (0.7 * width)) return false;
    for (let j = i + near; j < n && j - i <= n - near; j++)
      if (Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y) < width * 1.3) return false;
  }
  return true;
}
