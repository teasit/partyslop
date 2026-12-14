/**
 * The bots' way through the forest: a loop of waypoints around the manor (an ellipse, every point
 * pushed out of buildings, hedges, rocks and the pond with the game's own `collide`), and between
 * them a path over a walkability grid (1 m cells, breadth-first search) – so a bot that spawned in
 * a fenced garden finds the gate, and walks round the manor instead of into its wall. Trees don't
 * block (players walk through them). A bot that makes no progress plans again, and gives up a
 * waypoint it can't reach – it never gets stuck.
 */
import { collide, MAP_H, MAP_W, type SnapMap } from '../../../shared/games/snapshot.ts';

/** `n` waypoints on the loop around the middle of the map (clockwise on the screen). */
export function botRoute(map: SnapMap, n = 16, rx = 42, ry = 27): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const p = { x: MAP_W / 2 + Math.cos(a) * rx, y: MAP_H / 2 + Math.sin(a) * ry };
    collide(map, p);
    pts.push([p.x, p.y]);
  }
  return pts;
}

const GW = Math.ceil(MAP_W);
const GH = Math.ceil(MAP_H);
const grids = new Map<number, Uint8Array>();

/** 1 where a player can stand (the middle of the 1 m cell is not pushed by `collide`). Cached per seed. */
export function walkGrid(map: SnapMap): Uint8Array {
  let g = grids.get(map.seed);
  if (g) return g;
  g = new Uint8Array(GW * GH);
  for (let y = 0; y < GH; y++)
    for (let x = 0; x < GW; x++) {
      const p = { x: x + 0.5, y: y + 0.5 };
      collide(map, p);
      g[y * GW + x] = Math.hypot(p.x - x - 0.5, p.y - y - 0.5) < 0.05 ? 1 : 0;
    }
  if (grids.size > 8) grids.clear();
  grids.set(map.seed, g);
  return g;
}

const cellOf = (x: number, y: number) =>
  Math.min(GH - 1, Math.max(0, Math.floor(y))) * GW + Math.min(GW - 1, Math.max(0, Math.floor(x)));

/** The closest walkable cell (spiral search), or -1. */
function freeNear(g: Uint8Array, c: number): number {
  if (g[c]) return c;
  const cx = c % GW,
    cy = Math.floor(c / GW);
  for (let r = 1; r < 6; r++)
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        const x = cx + dx,
          y = cy + dy;
        if (x >= 0 && y >= 0 && x < GW && y < GH && g[y * GW + x]) return y * GW + x;
      }
  return -1;
}

/** A path of cell centres from (ax, ay) to (bx, by) (8 directions, no cut corners), or null. */
export function findPath(
  map: SnapMap,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): [number, number][] | null {
  const g = walkGrid(map);
  const from = freeNear(g, cellOf(ax, ay));
  const to = freeNear(g, cellOf(bx, by));
  if (from < 0 || to < 0) return null;
  const prev = new Int32Array(GW * GH).fill(-1);
  prev[from] = from;
  const queue = new Int32Array(GW * GH);
  let head = 0,
    tail = 0;
  queue[tail++] = from;
  while (head < tail) {
    const c = queue[head++];
    if (c === to) break;
    const cx = c % GW,
      cy = (c - cx) / GW;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const x = cx + dx,
          y = cy + dy;
        if (x < 0 || y < 0 || x >= GW || y >= GH) continue;
        const n = y * GW + x;
        if (prev[n] >= 0 || !g[n]) continue;
        // diagonals only where both sides are free (no squeezing past a corner)
        if (dx && dy && (!g[cy * GW + x] || !g[y * GW + cx])) continue;
        prev[n] = c;
        queue[tail++] = n;
      }
  }
  if (prev[to] < 0) return null;
  const path: [number, number][] = [];
  for (let c = to; c !== from; c = prev[c]) path.push([(c % GW) + 0.5, Math.floor(c / GW) + 0.5]);
  return path.reverse();
}

/** Every cell on the straight line from a to b walkable (sampled every 0.25 m)? */
function clearLine(g: Uint8Array, ax: number, ay: number, bx: number, by: number): boolean {
  const n = Math.ceil(Math.hypot(bx - ax, by - ay) / 0.25);
  for (let i = 1; i <= n; i++) {
    const c = cellOf(ax + ((bx - ax) * i) / n, ay + ((by - ay) * i) / n);
    if (!g[c]) return false;
  }
  return true;
}

/** at a waypoint within this many metres; a path cell within this */
const REACHED = 2;
const CELL_REACHED = 1.3;
/** aim this many path cells ahead (smooths the grid's zigzag) */
const LOOKAHEAD = 3;
/** no progress for this long (s): plan again; this often in a row: give the waypoint up */
const STALL = 1.2;
const MAX_REPLANS = 2;

/** Walks a route: where to head next from where the bot is. */
export class RouteWalker {
  map: SnapMap;
  route: [number, number][];
  /** +1 or -1: which way round */
  dir: 1 | -1;
  i: number;
  path: [number, number][] = [];
  #best = Infinity;
  #bestAt = 0;
  #replans = 0;
  /** waypoints given up (tests) */
  skipped = 0;

  constructor(map: SnapMap, route: [number, number][], x: number, y: number, dir: 1 | -1 = 1) {
    this.map = map;
    this.route = route;
    this.dir = dir;
    // start at the closest waypoint
    let best = 0;
    route.forEach(([wx, wy], i) => {
      if (Math.hypot(wx - x, wy - y) < Math.hypot(route[best][0] - x, route[best][1] - y)) best = i;
    });
    this.i = best;
  }

  get target(): [number, number] {
    return this.route[this.i];
  }

  /** The heading (degrees, 0 = east, 90 = south) from (x, y) at time `t` (seconds). */
  heading(x: number, y: number, t: number): number {
    for (let guard = 0; guard < this.route.length; guard++) {
      const [tx, ty] = this.target;
      const d = Math.hypot(tx - x, ty - y);
      if (d < REACHED) {
        this.#next(t, false);
        continue;
      }
      if (d < this.#best - 0.3) {
        this.#best = d;
        this.#bestAt = t;
      } else if (t - this.#bestAt > STALL) {
        // stuck: plan again from here, or give the waypoint up
        this.#bestAt = t;
        if (++this.#replans > MAX_REPLANS) {
          this.#next(t, true);
          continue;
        }
        this.path = [];
      }
      if (!this.path.length) {
        const p = findPath(this.map, x, y, tx, ty);
        if (!p) {
          this.#next(t, true);
          continue;
        }
        this.path = p;
      }
      // drop the cells already passed (up to the closest of the next few), head a little further on
      let near = 0;
      for (let k = 1; k < Math.min(this.path.length, LOOKAHEAD * 2 + 1); k++) {
        const [cx, cy] = this.path[k];
        const [nx, ny] = this.path[near];
        if (Math.hypot(cx - x, cy - y) < Math.hypot(nx - x, ny - y)) near = k;
      }
      this.path.splice(0, near);
      if (
        this.path.length > 1 &&
        Math.hypot(this.path[0][0] - x, this.path[0][1] - y) < CELL_REACHED
      )
        this.path.shift();
      // the furthest of the next cells in a straight, free line (cutting a corner would press
      // the body into it)
      const g = walkGrid(this.map);
      let k = Math.min(LOOKAHEAD, this.path.length - 1);
      while (k > 0 && !clearLine(g, x, y, this.path[k][0], this.path[k][1])) k--;
      const [px, py] = this.path[k] ?? [tx, ty];
      return (Math.atan2(py - y, px - x) * 180) / Math.PI;
    }
    return 0;
  }

  #next(t: number, skip: boolean) {
    if (skip) this.skipped++;
    const n = this.route.length;
    this.i = (this.i + this.dir + n) % n;
    this.path = [];
    this.#best = Infinity;
    this.#bestAt = t;
    this.#replans = 0;
  }
}
