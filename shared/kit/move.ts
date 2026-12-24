/**
 * Moving bodies on the ground: walls that one slides along, round and square obstacles, crowds
 * that don't stand in each other, knockback – and simple steering for whoever has no thumb.
 *
 *   // a player (server and prediction on the phone: the same call)
 *   slideMove(grid, me, stick.x * SPEED * dt, stick.y * SPEED * dt, 0.3);
 *
 *   // a chaser: where it wants to go, a shove it got, then nobody stands in anybody
 *   const [vx, vy] = seek(foe, target);
 *   const [kx, ky] = stepKnock(foe.knock, dt);
 *   slideMove(grid, foe, vx * SPEED * dt + kx, vy * SPEED * dt + ky, foe.r);
 *   separate(foes, { fixed: players, shift: (f, dx, dy) => slideMove(grid, f, dx, dy, f.r) });
 *
 * Steering functions return a direction with a length of 0 … 1 (like a stick).
 */
import { TAU, unit, wrapAngle, type Body, type Box, type Pt } from './geom.ts';
import { blockedAt, type Grid } from './grid.ts';

// ------------------------------------------------------------------ tiles

/** Does a body (a square with half side `r`) at (x, y) overlap a solid tile? */
export function bodyBlocked(g: Grid, x: number, y: number, r: number): boolean {
  for (let ty = Math.floor(y - r); ty <= Math.floor(y + r); ty++) {
    for (let tx = Math.floor(x - r); tx <= Math.floor(x + r); tx++)
      if (blockedAt(g, tx, ty)) return true;
  }
  return false;
}

/**
 * Moves a body by (dx, dy), one axis after the other (so it slides along walls), in steps shorter
 * than its radius (so it never jumps through one). Returns false when a wall stopped it.
 */
export function slideMove(g: Grid, e: Pt, dx: number, dy: number, r: number): boolean {
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / (r * 0.8)));
  let free = true;
  for (let k = 0; k < n; k++) {
    const sx = dx / n,
      sy = dy / n;
    if (sx) {
      const nx = e.x + sx;
      if (!bodyBlocked(g, nx, e.y, r)) e.x = nx;
      else {
        free = false;
        // the rest of the way up to the wall
        const snap = sx > 0 ? Math.floor(nx + r) - r - 1e-3 : Math.floor(nx - r) + 1 + r + 1e-3;
        if (!bodyBlocked(g, snap, e.y, r) && Math.abs(snap - e.x) <= Math.abs(sx) + 1e-6)
          e.x = snap;
      }
    }
    if (sy) {
      const ny = e.y + sy;
      if (!bodyBlocked(g, e.x, ny, r)) e.y = ny;
      else {
        free = false;
        const snap = sy > 0 ? Math.floor(ny + r) - r - 1e-3 : Math.floor(ny - r) + 1 + r + 1e-3;
        if (!bodyBlocked(g, e.x, snap, r) && Math.abs(snap - e.y) <= Math.abs(sy) + 1e-6)
          e.y = snap;
      }
    }
  }
  return free;
}

// ------------------------------------------------------------------ obstacles without tiles

/** Pushes a point out of a circle (add the body's radius to `r`). True: it was inside. */
export function outOfCircle(p: Pt, cx: number, cy: number, r: number): boolean {
  const dx = p.x - cx;
  const dy = p.y - cy;
  const d = Math.hypot(dx, dy);
  if (d >= r) return false;
  if (d < 1e-6) p.x += r;
  else {
    p.x = cx + (dx / d) * r;
    p.y = cy + (dy / d) * r;
  }
  return true;
}

/** Pushes a point out of a box, on the nearest side (`pad`: the body's radius). */
export function outOfBox(p: Pt, b: Box, pad = 0): boolean {
  const x0 = b.x0 - pad,
    x1 = b.x1 + pad,
    y0 = b.y0 - pad,
    y1 = b.y1 + pad;
  if (p.x <= x0 || p.x >= x1 || p.y <= y0 || p.y >= y1) return false;
  const out = [p.x - x0, x1 - p.x, p.y - y0, y1 - p.y];
  const m = Math.min(...out);
  if (m === out[0]) p.x = x0;
  else if (m === out[1]) p.x = x1;
  else if (m === out[2]) p.y = y0;
  else p.y = y1;
  return true;
}

/** Bounces a moving thing off a wall whose outside is (nx, ny): `keep` 1 = a rubber ball. */
export function bounce(v: { vx: number; vy: number }, nx: number, ny: number, keep = 1) {
  const into = v.vx * nx + v.vy * ny;
  if (into >= 0) return;
  v.vx -= (1 + keep) * into * nx;
  v.vy -= (1 + keep) * into * ny;
}

// ------------------------------------------------------------------ crowds

export interface CrowdOptions<T> {
  /** how close two may stand, as a share of their radii (default 0.85: a little overlap) */
  share?: number;
  /** bodies that push but are never pushed: players, bosses, barrels */
  fixed?: readonly Body[];
  /** moves one of them; default: simply adds – pass `slideMove` when there are walls */
  shift?: (t: T, dx: number, dy: number) => void;
}

/**
 * Pushes bodies apart that stand in each other; the bigger one moves less. One pass per step is
 * enough (a crowd settles over a few steps). Fine for up to about 500 bodies. In a door one tile
 * wide a crowd can jam for good: `Stuck` (./brain.ts) notices that.
 */
export function separate<T extends Body & { id?: number }>(
  list: readonly T[],
  o: CrowdOptions<T> = {},
) {
  const { share = 0.85, fixed = [] } = o;
  const shift = o.shift ?? ((t: T, dx: number, dy: number) => ((t.x += dx), (t.y += dy)));
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j];
      const dx = b.x - a.x,
        dy = b.y - a.y;
      const min = (a.r + b.r) * share;
      if (Math.abs(dx) > min || Math.abs(dy) > min) continue;
      const d = Math.hypot(dx, dy);
      if (d >= min) continue;
      const push = min - d;
      // on the very same spot: any direction, but the same one everywhere
      const nx = d > 1e-4 ? dx / d : Math.cos(a.id ?? i),
        ny = d > 1e-4 ? dy / d : Math.sin(a.id ?? i);
      const wa = (b.r * b.r) / (a.r * a.r + b.r * b.r);
      shift(a, -nx * push * wa, -ny * push * wa);
      shift(b, nx * push * (1 - wa), ny * push * (1 - wa));
    }
    for (const f of fixed) {
      const dx = a.x - f.x,
        dy = a.y - f.y;
      const min = a.r + f.r;
      const d = Math.hypot(dx, dy);
      if (d >= min) continue;
      const nx = d > 1e-4 ? dx / d : 1,
        ny = d > 1e-4 ? dy / d : 0;
      shift(a, nx * (min - d), ny * (min - d));
    }
  }
}

// ------------------------------------------------------------------ knockback

/** A shove that fades: speed that is added to a body's own movement. */
export interface Knock {
  vx: number;
  vy: number;
}

export const noKnock = (): Knock => ({ vx: 0, vy: 0 });

/** Shoves away from (or, with a negative speed, towards) a point. */
export function addKnock(k: Knock, at: Pt, from: Pt, speed: number) {
  const [x, y] = unit(at.x - from.x, at.y - from.y);
  k.vx += (x || y ? x : 1) * speed;
  k.vy += y * speed;
}

/** The way a shove moves its body in this step; it fades by half every `half` seconds. */
export function stepKnock(k: Knock, dt: number, half = 0.09): [number, number] {
  const fade = Math.pow(0.5, dt / half);
  // the exact way of a fading speed: the same at 20 and at 60 steps per second
  const s = ((1 - fade) * half) / Math.LN2;
  const move: [number, number] = [k.vx * s, k.vy * s];
  k.vx *= fade;
  k.vy *= fade;
  if (Math.hypot(k.vx, k.vy) < 0.02) k.vx = k.vy = 0;
  return move;
}

// ------------------------------------------------------------------ steering

/** Straight there. */
export const seek = (me: Pt, to: Pt): [number, number] => unit(to.x - me.x, to.y - me.y);

/** Straight there, slower within `slow` of it, still within `stop`. */
export function arrive(me: Pt, to: Pt, slow = 1.5, stop = 0.1): [number, number] {
  const d = Math.hypot(to.x - me.x, to.y - me.y);
  if (d <= stop) return [0, 0];
  const [x, y] = seek(me, to);
  const k = Math.min(1, d / slow);
  return [x * k, y * k];
}

/** Away from everything closer than `range`; the closer, the more it counts. 0, 0: no danger. */
export function flee(me: Pt, from: Iterable<Pt>, range: number): [number, number] {
  let x = 0,
    y = 0;
  for (const f of from) {
    const d = Math.hypot(me.x - f.x, me.y - f.y);
    if (d >= range) continue;
    const k = (range - d) / range / Math.max(0.2, d);
    x += (me.x - f.x) * k;
    y += (me.y - f.y) * k;
  }
  return Math.hypot(x, y) > 1 ? unit(x, y) : [x, y];
}

/** To where a moving target will be when we get there (at most `max` seconds ahead). */
export function intercept(
  me: Pt,
  target: Pt & { vx: number; vy: number },
  speed: number,
  max = 1.5,
): [number, number] {
  const t = Math.min(max, Math.hypot(target.x - me.x, target.y - me.y) / Math.max(1e-6, speed));
  return seek(me, { x: target.x + target.vx * t, y: target.y + target.vy * t });
}

/** A new heading for a stroll: within a second it drifts by about `turn` rad, at any step length. */
export const wander = (angle: number, rnd: () => number, dt: number, turn = 1.5) =>
  wrapAngle(angle + (rnd() * 2 - 1) * Math.sqrt(3 * dt) * turn);

/**
 * The place of number `i` of `n` in a ring around a target: hunters that surround instead of
 * queueing. `spin` (rad) turns the ring – pass time × speed for circling sharks.
 */
export function surround(i: number, n: number, target: Pt, radius: number, spin = 0): Pt {
  const a = (i / Math.max(1, n)) * TAU + spin;
  return { x: target.x + Math.cos(a) * radius, y: target.y + Math.sin(a) * radius };
}

/** the headings `freeHeading` tries, nearest to the wanted one first (rad) */
const TRY = [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8];

/** The heading nearest to `angle` that has no wall right ahead (null: a dead end). */
export function freeHeading(
  g: Grid,
  x: number,
  y: number,
  angle: number,
  ahead = 0.7,
): number | null {
  for (const off of TRY) {
    const a = angle + off;
    const nx = x + Math.cos(a) * ahead,
      ny = y + Math.sin(a) * ahead;
    if (!blockedAt(g, Math.floor(nx), Math.floor(ny))) return a;
  }
  return null;
}
