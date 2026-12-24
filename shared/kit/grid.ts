/**
 * Tile maps: what blocks, who sees whom, the way from here to there. A `Grid` is only a view on a
 * game's own tiles (nothing is copied): tile (x, y) covers [x, x + 1) × [y, y + 1), its index is
 * y × w + x, outside of the map everything is solid.
 *
 *   const walk: Grid = { w, h, cells: tiles, solid: (c) => c === WALL || c === CRATE };
 *   const look: Grid = { ...walk, solid: (c) => c === WALL };      // one sees over crates
 *
 *   // many chasers, few targets: one field for all of them, rebuilt a few times a second
 *   distances(walk, players.map((p) => tileOf(walk, p.x, p.y)), field);
 *   const next = flowStep(walk, field, foe.x, foe.y);              // the tile to go to, or null
 *
 *   // one walker, one goal
 *   const way = findPath(walk, me, goal);                          // points, or null
 */
import type { Pt } from './geom.ts';

export interface Grid {
  w: number;
  h: number;
  /** one code per tile */
  cells: ArrayLike<number>;
  /** which codes block (default: everything but 0) */
  solid?: (code: number) => boolean;
}

/** Is tile number `i` solid? (inside the map) */
export const solidTile = (g: Grid, i: number): boolean =>
  g.solid ? g.solid(g.cells[i]) : g.cells[i] !== 0;

/** Is the tile (tx, ty) solid? Outside the map counts as solid. */
export function blockedAt(g: Grid, tx: number, ty: number): boolean {
  if (tx < 0 || ty < 0 || tx >= g.w || ty >= g.h) return true;
  return solidTile(g, ty * g.w + tx);
}

/** The number of the tile a point is on (−1: outside). */
export function tileOf(g: { w: number; h: number }, x: number, y: number): number {
  const tx = Math.floor(x),
    ty = Math.floor(y);
  return tx < 0 || ty < 0 || tx >= g.w || ty >= g.h ? -1 : ty * g.w + tx;
}

/** The middle of tile number `i`. */
export const centreOf = (g: { w: number }, i: number): Pt => ({
  x: (i % g.w) + 0.5,
  y: Math.floor(i / g.w) + 0.5,
});

/** The numbers of all free tiles. */
export function freeTiles(g: Grid): number[] {
  const out: number[] = [];
  for (let i = 0; i < g.w * g.h; i++) if (!solidTile(g, i)) out.push(i);
  return out;
}

// ------------------------------------------------------------------ distances and regions

/**
 * Steps from the given tiles to every tile, 4 neighbours (−1: no way). A start counts even when it
 * is solid itself (a chest in the wall). `out` is reused when given: no garbage in a game loop.
 */
export function distances(g: Grid, from: Iterable<number>, out?: Int16Array): Int16Array {
  const { w, h } = g;
  const d = out ?? new Int16Array(w * h);
  d.fill(-1);
  const q = new Int32Array(w * h);
  let head = 0,
    tail = 0;
  for (const i of from) {
    if (i < 0 || i >= w * h || d[i] >= 0) continue;
    d[i] = 0;
    q[tail++] = i;
  }
  while (head < tail) {
    const i = q[head++];
    const x = i % w;
    const nd = d[i] + 1;
    if (x > 0 && d[i - 1] < 0 && !solidTile(g, i - 1)) {
      d[i - 1] = nd;
      q[tail++] = i - 1;
    }
    if (x < w - 1 && d[i + 1] < 0 && !solidTile(g, i + 1)) {
      d[i + 1] = nd;
      q[tail++] = i + 1;
    }
    if (i >= w && d[i - w] < 0 && !solidTile(g, i - w)) {
      d[i - w] = nd;
      q[tail++] = i - w;
    }
    if (i + w < w * h && d[i + w] < 0 && !solidTile(g, i + w)) {
      d[i + w] = nd;
      q[tail++] = i + w;
    }
  }
  return d;
}

/**
 * Down the field: the neighbour tile that is nearest to a target (8 neighbours, never cutting a
 * corner; a straight step wins a tie). null: already there, or no way.
 */
export function flowStep(
  g: Grid,
  field: ArrayLike<number>,
  x: number,
  y: number,
): [number, number] | null {
  const tx = Math.floor(x),
    ty = Math.floor(y);
  if (tx < 0 || ty < 0 || tx >= g.w || ty >= g.h) return null;
  const here = field[ty * g.w + tx];
  if (here < 0) return null;
  let best = here,
    bx = -1,
    by = -1;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = tx + dx,
        ny = ty + dy;
      if (blockedAt(g, nx, ny)) continue;
      // diagonal only when both sides are free (no cutting corners)
      if (dx && dy && (blockedAt(g, nx, ty) || blockedAt(g, tx, ny))) continue;
      const d = field[ny * g.w + nx];
      // a diagonal step counts a little more, so straight ways win a tie
      const score = d + (dx && dy ? 0.4 : 0);
      if (d >= 0 && score < best) {
        best = score;
        bx = nx;
        by = ny;
      }
    }
  }
  return bx < 0 ? null : [bx, by];
}

/** The connected parts of the free tiles: a part number per tile (−1: solid) and their sizes. */
export function regions(g: Grid): { part: Int32Array; sizes: number[] } {
  const { w, h } = g;
  const part = new Int32Array(w * h).fill(-1);
  const sizes: number[] = [];
  const stack: number[] = [];
  for (let s = 0; s < w * h; s++) {
    if (part[s] >= 0 || solidTile(g, s)) continue;
    const n = sizes.length;
    let size = 0;
    part[s] = n;
    stack.push(s);
    while (stack.length) {
      const i = stack.pop()!;
      size++;
      const x = i % w;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
        if (j < 0 || j >= w * h || part[j] >= 0 || solidTile(g, j)) continue;
        part[j] = n;
        stack.push(j);
      }
    }
    sizes.push(size);
  }
  return { part, sizes };
}

/** Can every free tile be reached from every other one? */
export const connected = (g: Grid): boolean => regions(g).sizes.length <= 1;

// ------------------------------------------------------------------ seeing

export interface RayHit {
  /** how far the ray got (at most `max`) */
  d: number;
  /** the wall it hit: tile coordinates (null: nothing within `max`) */
  tile: [number, number] | null;
  /** it hit a side that faces left/right ('x') or up/down ('y'): what a bounce turns round */
  side: 'x' | 'y';
}

/** Follows a ray tile by tile (exact, no steps) to the first solid tile, at most `max` far. */
export function raycast(g: Grid, x: number, y: number, angle: number, max: number): RayHit {
  const dx = Math.cos(angle),
    dy = Math.sin(angle);
  let cx = Math.floor(x),
    cy = Math.floor(y);
  const sx = dx > 0 ? 1 : -1,
    sy = dy > 0 ? 1 : -1;
  const ix = dx ? Math.abs(1 / dx) : Infinity,
    iy = dy ? Math.abs(1 / dy) : Infinity;
  let tx = dx ? (dx > 0 ? cx + 1 - x : x - cx) * ix : Infinity,
    ty = dy ? (dy > 0 ? cy + 1 - y : y - cy) * iy : Infinity;
  for (;;) {
    let d: number;
    let side: 'x' | 'y';
    if (tx < ty) {
      d = tx;
      tx += ix;
      cx += sx;
      side = 'x';
    } else {
      d = ty;
      ty += iy;
      cy += sy;
      side = 'y';
    }
    if (!(d < max)) return { d: max, tile: null, side };
    if (blockedAt(g, cx, cy)) return { d, tile: [cx, cy], side };
  }
}

/**
 * Is the straight line between two points free of solid tiles? Exact and the same in both
 * directions. With `every` it only looks at a point every so many tiles: a line that just grazes a
 * corner then counts as free (kinder for shooting and chasing).
 */
export function lineFree(
  g: Grid,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  every = 0,
): boolean {
  const len = Math.hypot(bx - ax, by - ay);
  if (every > 0) {
    const n = Math.ceil(len / every);
    for (let k = 1; k < n; k++) {
      const x = ax + ((bx - ax) * k) / n,
        y = ay + ((by - ay) * k) / n;
      if (blockedAt(g, Math.floor(x), Math.floor(y))) return false;
    }
    return true;
  }
  if (len < 1e-9) return true;
  // always from the same end: "I see you" and "you see me" must agree
  if (ax > bx || (ax === bx && ay > by)) return lineFree(g, bx, by, ax, ay);
  return raycast(g, ax, ay, Math.atan2(by - ay, bx - ax), len - 1e-9).tile === null;
}

// ------------------------------------------------------------------ one way (A*)

export interface PathOptions {
  /** diagonal steps, never around a corner (default true) */
  diagonal?: boolean;
  /** extra cost of a tile (0 = normal ground): mud, fire, a place somebody watches */
  cost?: (i: number) => number;
  /** give up after this many tiles (default: the whole map) */
  maxTiles?: number;
}

/**
 * The cheapest way between two points as a list of points: the middles of the tiles after the
 * start, the goal itself last. null: no way. For many walkers to the same goal, use `distances` +
 * `flowStep` instead.
 */
export function findPath(g: Grid, from: Pt, to: Pt, o: PathOptions = {}): Pt[] | null {
  const { diagonal = true, cost, maxTiles = Infinity } = o;
  const { w } = g;
  const start = tileOf(g, from.x, from.y);
  const goal = tileOf(g, to.x, to.y);
  if (start < 0 || goal < 0 || solidTile(g, goal)) return null;
  if (start === goal) return [{ x: to.x, y: to.y }];
  const gx = goal % w,
    gy = Math.floor(goal / w);
  const guess = (i: number) => {
    const dx = Math.abs((i % w) - gx),
      dy = Math.abs(Math.floor(i / w) - gy);
    return diagonal ? Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy) : dx + dy;
  };
  const best = new Map<number, number>([[start, 0]]);
  const prev = new Map<number, number>();
  const done = new Set<number>();
  const open = new Heap();
  open.push(start, guess(start));
  while (open.size && done.size < maxTiles) {
    const i = open.pop();
    if (i === goal) {
      const way: Pt[] = [{ x: to.x, y: to.y }];
      for (let p = prev.get(i)!; p !== start; p = prev.get(p)!) way.push(centreOf(g, p));
      return way.reverse();
    }
    if (done.has(i)) continue;
    done.add(i);
    const x = i % w,
      y = Math.floor(i / w);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if ((!dx && !dy) || (dx && dy && !diagonal)) continue;
        if (blockedAt(g, x + dx, y + dy)) continue;
        if (dx && dy && (blockedAt(g, x + dx, y) || blockedAt(g, x, y + dy))) continue;
        const n = i + dy * w + dx;
        const c = best.get(i)! + (dx && dy ? Math.SQRT2 : 1) + Math.max(0, cost?.(n) ?? 0);
        if (c >= (best.get(n) ?? Infinity) - 1e-9) continue;
        best.set(n, c);
        prev.set(n, i);
        open.push(n, c + guess(n));
      }
    }
  }
  return null;
}

/** Leaves out the points of a way that a body with radius `r` can skip by walking straight on. */
export function smoothPath(g: Grid, from: Pt, way: Pt[], r = 0.3): Pt[] {
  const out: Pt[] = [];
  let at = from;
  for (let i = 0; i < way.length;) {
    let far = i;
    while (far + 1 < way.length && bodyFree(g, at, way[far + 1], r)) far++;
    out.push((at = way[far]));
    i = far + 1;
  }
  return out;
}

/** Can a body with radius `r` walk straight from a to b? (its middle and both flanks are free) */
export function bodyFree(g: Grid, a: Pt, b: Pt, r: number): boolean {
  const l = Math.hypot(b.x - a.x, b.y - a.y);
  if (l < 1e-9) return true;
  // the whole box around the body, so nothing sticks in a corner when it slides
  const k = r / l;
  const nx = -(b.y - a.y) * k,
    ny = (b.x - a.x) * k;
  const ex = (b.x - a.x) * k,
    ey = (b.y - a.y) * k;
  return [-Math.SQRT2, 0, Math.SQRT2].every((s) =>
    lineFree(
      g,
      a.x + nx * s - (s ? 0 : ex),
      a.y + ny * s - (s ? 0 : ey),
      b.x + nx * s + (s ? 0 : ex),
      b.y + ny * s + (s ? 0 : ey),
    ),
  );
}

/** The smallest first (a binary heap of numbers). */
class Heap {
  #v: number[] = [];
  #k: number[] = [];

  get size(): number {
    return this.#v.length;
  }

  push(v: number, k: number) {
    const V = this.#v,
      K = this.#k;
    let i = V.length;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (K[p] <= k) break;
      V[i] = V[p];
      K[i] = K[p];
      i = p;
    }
    V[i] = v;
    K[i] = k;
  }

  pop(): number {
    const V = this.#v,
      K = this.#k;
    const top = V[0];
    const v = V.pop()!,
      k = K.pop()!;
    const n = V.length;
    if (!n) return top;
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= n) break;
      if (c + 1 < n && K[c + 1] < K[c]) c++;
      if (K[c] >= k) break;
      V[i] = V[c];
      K[i] = K[c];
      i = c;
    }
    V[i] = v;
    K[i] = k;
    return top;
  }
}
