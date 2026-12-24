/**
 * The small geometry every game needs: angles, distances, shapes on the ground. Everything in
 * shared/kit is pure – no clock, no Math.random – so the server, the TV and the phones get the
 * same result from the same numbers.
 *
 *   if (inShape({ kind: 'cone', x, y, angle, half: 0.6, r: 3 }, foe.x, foe.y, foe.r)) hit(foe);
 */
export const TAU = Math.PI * 2;

/** A point on the ground (tiles or metres). */
export interface Pt {
  x: number;
  y: number;
}

/** A round body on the ground. */
export interface Body extends Pt {
  r: number;
}

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
/** 0 … 1 → 0 … 1 with a soft start and end */
export const smooth = (t: number) => t * t * (3 - 2 * t);
/** 0 below `a`, 1 above `b`, a soft step in between */
export const smoothstep = (a: number, b: number, v: number) =>
  smooth(clamp((v - a) / (b - a), 0, 1));
export const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

/** Angle difference (radians), wrapped to −π … π. */
export function wrapAngle(d: number): number {
  return ((((d + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
}

/** A heading that turns towards `want` by at most `max` radians. */
export function turnTo(angle: number, want: number, max: number): number {
  return wrapAngle(angle + Math.max(-max, Math.min(max, wrapAngle(want - angle))));
}

/** The vector with length 1 (0, 0 stays). */
export function unit(x: number, y: number): [number, number] {
  const l = Math.hypot(x, y);
  return l > 1e-9 ? [x / l, y / l] : [0, 0];
}

/** Distance from a point to a segment. */
export function segDist(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const t = l2 ? clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** The nearest of a list, at most `max` away (null: none). `ok` leaves some out (the dead, me). */
export function nearest<T extends Pt>(
  list: Iterable<T>,
  x: number,
  y: number,
  max = Infinity,
  ok?: (t: T) => boolean,
): T | null {
  let best: T | null = null;
  let bd = max;
  for (const t of list) {
    if (ok && !ok(t)) continue;
    const d = Math.hypot(t.x - x, t.y - y);
    if (d < bd) {
      bd = d;
      best = t;
    }
  }
  return best;
}

/** An area on the ground: zones, dangers, attacks, belts. */
export type Shape =
  | ({ kind: 'circle' } & Body)
  | ({ kind: 'box' } & Box)
  /** between two radii: a shock wave */
  | { kind: 'ring'; x: number; y: number; r0: number; r1: number }
  /** everything closer than `r` to a segment: a laser, a wall of fire */
  | { kind: 'line'; x0: number; y0: number; x1: number; y1: number; r: number }
  /** `half` the opening angle (rad) around `angle`: a sword, a torch, a flame thrower */
  | { kind: 'cone'; x: number; y: number; angle: number; half: number; r: number };

/** Does a body (its middle, and its radius `pad`) touch the shape? */
export function inShape(s: Shape, x: number, y: number, pad = 0): boolean {
  if (s.kind === 'box') {
    const dx = Math.max(s.x0 - x, 0, x - s.x1);
    const dy = Math.max(s.y0 - y, 0, y - s.y1);
    return dx * dx + dy * dy <= pad * pad;
  }
  if (s.kind === 'line') return segDist(x, y, s.x0, s.y0, s.x1, s.y1) <= s.r + pad;
  const d = Math.hypot(x - s.x, y - s.y);
  if (s.kind === 'circle') return d <= s.r + pad;
  if (s.kind === 'ring') return d <= s.r1 + pad && d >= s.r0 - pad;
  if (d > s.r + pad) return false;
  if (d <= pad) return true;
  const off = Math.abs(wrapAngle(Math.atan2(y - s.y, x - s.x) - s.angle));
  return off <= s.half + Math.asin(pad / d);
}

/** The middle of a shape (where a label or an icon goes). */
export function midOf(s: Shape): Pt {
  if (s.kind === 'box' || s.kind === 'line') return { x: (s.x0 + s.x1) / 2, y: (s.y0 + s.y1) / 2 };
  return { x: s.x, y: s.y };
}
