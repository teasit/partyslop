/**
 * The way a snake went: a trail [x, y, …], the newest point first (world units). The ticks lengthen
 * it, the drawing makes the middle line of the body out of it (./scene.ts, ./shapes.ts). With an
 * open edge a trail jumps to the other side: two points further apart than JUMP are not connected.
 */
import { lengthOf, segLen, F_ALIVE, JUMP, type SnakeRow } from '/shared/games/snake.js';

/** How long a path is. */
export function pathLen(p: readonly number[]): number {
  let len = 0;
  for (let i = 2; i < p.length; i += 2) len += segLen(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
  return len;
}

/** Cuts the path [x, y, …] to `len` (world units). */
export function cut(pts: number[], len: number) {
  let acc = 0;
  for (let i = 2; i < pts.length; i += 2) {
    const dx = pts[i] - pts[i - 2],
      dy = pts[i + 1] - pts[i - 1];
    const seg = segLen(dx, dy);
    if (acc + seg >= len) {
      const k = seg > 0 ? (len - acc) / seg : 0;
      pts[i] = pts[i - 2] + dx * k;
      pts[i + 1] = pts[i - 1] + dy * k;
      pts.length = i + 2;
      return;
    }
    acc += seg;
  }
}

/** a trail bends less than this (sine) at a point: the point can go … */
const STRAIGHT = 0.04;
/** … but a piece never gets longer than this (world units; well below JUMP) */
const PIECE = 36;

/** Is (x, y) → … → (bx, by) as good as straight without the point (ax, ay) in between? */
function straight(x: number, y: number, ax: number, ay: number, bx: number, by: number): boolean {
  const ux = ax - x,
    uy = ay - y,
    vx = bx - ax,
    vy = by - ay;
  const u = Math.hypot(ux, uy),
    v = Math.hypot(vx, vy);
  if (u + v > PIECE) return false;
  return ux * vx + uy * vy >= 0 && Math.abs(ux * vy - uy * vx) <= STRAIGHT * u * v;
}

/**
 * The head went on to (x, y): a new point in front of the trail, or the first one moves there when
 * the snake goes straight. Decided once and for good, so that no body shimmers.
 */
export function follow(trail: number[], x: number, y: number) {
  if (trail.length >= 4 && straight(x, y, trail[0], trail[1], trail[2], trail[3])) {
    trail[0] = x;
    trail[1] = y;
  } else trail.unshift(x, y);
}

/** The path [x, y, …] without the points a straight piece doesn't need. */
export function thin(path: readonly number[]): number[] {
  const out = [path[0], path[1]];
  for (let i = 2; i < path.length - 2; i += 2) {
    const n = out.length;
    if (!straight(out[n - 2], out[n - 1], path[i], path[i + 1], path[i + 2], path[i + 3]))
      out.push(path[i], path[i + 1]);
  }
  out.push(path[path.length - 2], path[path.length - 1]);
  return out;
}

/** a trail is kept this much longer than its snake: when it eats, its tail is there already */
const SPARE = 30;
/** the own trail may be this much shorter than the server's copy (world units) */
const KNOWN = 8;

/** The trail of one snake, as the ticks tell it. */
export class Trail {
  /** [x, y, …], newest first; empty: not in the pit */
  p: number[] = [];
  /** the way is known from the tail on: it needs no copy from the server */
  private whole = false;
  private seen = false;

  /**
   * A tick: the snake's row, and with a full tick the server's copy of its body. True: it is new in
   * the pit (or for the first time in the picture).
   */
  tick(row: SnakeRow, body?: readonly number[]): boolean {
    const known = this.seen;
    this.seen = true;
    if (!(row[4] & F_ALIVE)) {
      this.p = [];
      return false;
    }
    const x = row[0] / 10,
      y = row[1] / 10;
    const len = lengthOf(row[3]);
    const fresh = !this.p.length;
    if (fresh) {
      // (re)spawned: a short straight body behind the head, as on the server
      this.whole = known;
      const a = row[2] / 100;
      for (let d = 0; d <= len; d += 8) this.p.push(x - Math.cos(a) * d, y - Math.sin(a) * d);
    } else follow(this.p, x, y);
    // (the server's copy has fewer points, rounded: the own trail is the better one)
    if (body && body.length >= 4) {
      if (!this.whole || pathLen(this.p) < pathLen(body) - KNOWN) this.p = thin(body);
      this.whole = true;
    }
    cut(this.p, len + SPARE);
    return fresh;
  }
}

/**
 * The middle line of a body of length `len`: the head as it is now, then the way the ticks told.
 * `near`: what is closer than this to the head is hidden by it.
 */
export function trace(
  line: Line,
  hx: number,
  hy: number,
  trail: readonly number[],
  len: number,
  near = 0,
) {
  line.clear();
  line.add(hx, hy, 0);
  let x = hx,
    y = hy,
    along = 0,
    i = 0;
  // the head may be drawn beside or behind the last ticks: the body doesn't fold back to them
  while (i < 6 && i + 3 < trail.length) {
    const dx = trail[i] - hx,
      dy = trail[i + 1] - hy;
    const nx = trail[i + 2] - trail[i],
      ny = trail[i + 3] - trail[i + 1];
    const d = Math.hypot(dx, dy);
    if (d > JUMP || !segLen(nx, ny)) break;
    const bend = (dx * nx + dy * ny) / (d * Math.hypot(nx, ny) || 1);
    if (bend > (d < near ? 0.8 : 0)) break;
    i += 2;
  }
  for (; i < trail.length; i += 2) {
    const tx = trail[i],
      ty = trail[i + 1];
    const seg = segLen(tx - x, ty - y);
    if (along + seg >= len) {
      const k = seg > 0 ? (len - along) / seg : 0;
      line.add(x + (tx - x) * k, y + (ty - y) * k, len);
      break;
    }
    along += seg;
    // no length, but not the same point: a jump through the wall
    if (seg || tx !== x || ty !== y) line.add(tx, ty, along, !seg);
    x = tx;
    y = ty;
  }
  line.end();
}

/**
 * The middle line of a body, in one piece per run (a jump through the wall starts a new one). The
 * numbers of a point: x, y, the direction across (nx, ny) and how far along the body it is.
 */
export class Line {
  p = new Float32Array(1024);
  /** points */
  n = 0;
  /** where the runs start */
  starts: number[] = [];
  /** the box around all points */
  x0 = 0;
  y0 = 0;
  x1 = 0;
  y1 = 0;

  clear() {
    this.x0 = this.y0 = Infinity;
    this.x1 = this.y1 = -Infinity;
    this.n = 0;
    this.starts.length = 0;
  }

  /** The next point, `along` from the head; `jump`: not connected with the last one. */
  add(x: number, y: number, along: number, jump = false) {
    if (jump || !this.n) this.starts.push(this.n);
    const at = this.n++ * 5;
    if (at + 5 > this.p.length) {
      const p = new Float32Array(this.p.length * 2);
      p.set(this.p);
      this.p = p;
    }
    this.p[at] = x;
    this.p[at + 1] = y;
    this.p[at + 4] = along;
    if (x < this.x0) this.x0 = x;
    if (x > this.x1) this.x1 = x;
    if (y < this.y0) this.y0 = y;
    if (y > this.y1) this.y1 = y;
  }

  /** All points are in: works out the directions. */
  end() {
    const { p } = this;
    for (let k = 0; k < this.starts.length; k++) {
      const from = this.starts[k];
      const to = this.until(k);
      for (let i = from; i < to; i++) {
        const a = Math.max(from, i - 1) * 5,
          b = Math.min(to - 1, i + 1) * 5;
        const dx = p[b] - p[a],
          dy = p[b + 1] - p[a + 1];
        const d = Math.hypot(dx, dy) || 1;
        p[i * 5 + 2] = -dy / d;
        p[i * 5 + 3] = dx / d;
      }
    }
  }

  /** The point after the last one of run `k`. */
  until(k: number): number {
    return this.starts[k + 1] ?? this.n;
  }
}
