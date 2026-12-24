/**
 * Things of the level that move by themselves: platforms, swinging hammers, turning bars, belts,
 * launch pads, portals. Where they are is a function of the time (the `Motion` of the models, see
 * shared/models/model.ts), so nothing is sent: the server that decides who is hit and every screen
 * that draws the model compute the same place.
 *
 *   const lift: Mover = { x: 4, y: 7, motion: { kind: 'slide', to: [6, 0, 0], period: 5 } };
 *   if (onMover(lift, { w: 2, d: 2 }, me, t0)) Object.assign(me, carried(lift, me, t0, t1));
 *
 *   const hammer: Mover = { x: 9, y: 5, z: 4, motion: { kind: 'sway', angle: 1.2, period: 2.4 } };
 *   const v = struck(hammer, { a: [0, -3.4, 0], r: 0.6 }, t0, t1, me);
 *   if (v) addKnockBy(v);                             // the speed of what hit
 *
 * Times `t` are seconds since the start of the round. The ground is (x, y) as everywhere in the
 * kit and `z` the height – a model stands there with `{ x, y: z, z: y }`. Vectors inside a motion or
 * on a mover (`to`, `a`, `b`) are the model's own: [right, up, towards the viewer].
 */
import { poseAt, type Motion } from '../models/model.ts';
import type { V3 } from '../models/sculpt.ts';
import { TAU, inShape, unit, wrapAngle, type Body, type Pt, type Shape } from './geom.ts';
import { lob, type Lob } from './projectiles.ts';

export interface Mover extends Pt {
  /** height of its origin over the ground (a pendulum: its pivot) */
  z?: number;
  /** how it is turned (rad, like `turn` of a placed model) */
  turn?: number;
  motion: Motion | Motion[];
}

export interface MoverPose extends Pt {
  z: number;
  rx: number;
  ry: number;
  rz: number;
  scale: number;
  /** a blinking one may be gone at the moment */
  visible: boolean;
}

/** Where a mover is `t` seconds after the start. */
export function moverAt(m: Mover, t: number): MoverPose {
  const p = poseAt(Array.isArray(m.motion) ? m.motion : [m.motion], t);
  const turn = m.turn ?? 0;
  const c = Math.cos(turn),
    s = Math.sin(turn);
  return {
    x: m.x + p.x * c + p.z * s,
    y: m.y - p.x * s + p.z * c,
    z: (m.z ?? 0) + p.y,
    rx: p.rx,
    ry: p.ry + turn,
    rz: p.rz,
    scale: p.scale,
    visible: p.visible,
  };
}

/** Where a point of the mover (its own coordinates) is in the world. */
export function pointOn(m: Mover, local: V3, t: number): Pt & { z: number } {
  const p = moverAt(m, t);
  const [cx, sx, cy, sy, cz, sz] = [p.rx, p.ry, p.rz].flatMap((a) => [Math.cos(a), Math.sin(a)]);
  const [x, y, z] = local.map((v) => v * p.scale);
  // z, then x, then y: as the models are turned (addMesh)
  const x1 = x * cz - y * sz,
    y1 = x * sz + y * cz;
  const y2 = y1 * cx - z * sx,
    z2 = y1 * sx + z * cx;
  return { x: p.x + x1 * cy + z2 * sy, y: p.y - x1 * sy + z2 * cy, z: p.z + y2 };
}

// ------------------------------------------------------------------ platforms

/** A world point in the mover's own (unturned) ground coordinates. */
function localOf(p: MoverPose, at: Pt): Pt {
  const dx = at.x - p.x,
    dy = at.y - p.y;
  const c = Math.cos(p.ry),
    s = Math.sin(p.ry);
  return { x: (dx * c - dy * s) / p.scale, y: (dx * s + dy * c) / p.scale };
}

/** Does a point stand on the platform (`w` × `d`, or round with `r`)? A blinked-out one: no. */
export function onMover(
  m: Mover,
  top: { w: number; d: number } | { r: number },
  at: Pt,
  t: number,
): boolean {
  const p = moverAt(m, t);
  if (!p.visible) return false;
  const l = localOf(p, at);
  if ('r' in top) return Math.hypot(l.x, l.y) <= top.r;
  return Math.abs(l.x) <= top.w / 2 && Math.abs(l.y) <= top.d / 2;
}

/** Where somebody who stands on it at `t0` is at `t1`: moved and turned with it. */
export function carried(m: Mover, at: Pt, t0: number, t1: number): Pt {
  const l = localOf(moverAt(m, t0), at);
  const p = moverAt(m, t1);
  const c = Math.cos(p.ry) * p.scale,
    s = Math.sin(p.ry) * p.scale;
  return { x: p.x + l.x * c + l.y * s, y: p.y - l.x * s + l.y * c };
}

// ------------------------------------------------------------------ hammers and bars

/** The hard part of a mover: a ball at `a`, or a bar from `a` to `b`, `r` thick (its radius). */
export interface Striker {
  a: V3;
  b?: V3;
  r: number;
}

/** steps in which a strike is looked at (s): a fast hammer doesn't jump over anybody */
const LOOK = 1 / 90;

/**
 * Does it hit a body between `t0` and `t1`? Then the speed (units / s) of the part that hit – what
 * to throw the body with; else null. `tall`: how high the body is (a hammer above it misses).
 */
export function struck(
  m: Mover,
  hard: Striker,
  t0: number,
  t1: number,
  body: Body & { z?: number },
  tall = 1.8,
): [number, number] | null {
  const n = Math.max(1, Math.ceil((t1 - t0) / LOOK));
  const low = body.z ?? 0;
  for (let i = 1; i <= n; i++) {
    const t = t0 + ((t1 - t0) * i) / n;
    if (!moverAt(m, t).visible) continue;
    const a = pointOn(m, hard.a, t);
    const b = hard.b ? pointOn(m, hard.b, t) : a;
    const dx = b.x - a.x,
      dy = b.y - a.y;
    const l2 = dx * dx + dy * dy;
    const k = l2 ? Math.max(0, Math.min(1, ((body.x - a.x) * dx + (body.y - a.y) * dy) / l2)) : 0;
    if (Math.hypot(a.x + dx * k - body.x, a.y + dy * k - body.y) > hard.r + body.r) continue;
    const z = a.z + (b.z - a.z) * k;
    if (z - hard.r > low + tall || z + hard.r < low) continue;
    const at = hard.a.map((v, j) => v + ((hard.b ?? hard.a)[j] - v) * k) as V3;
    const p = pointOn(m, at, t - LOOK),
      q = pointOn(m, at, t);
    return [(q.x - p.x) / LOOK, (q.y - p.y) / LOOK];
  }
  return null;
}

// ------------------------------------------------------------------ belts, pads, portals

/** A conveyor belt, a current, the wind: whoever is in the area is carried along. */
export interface Belt {
  area: Shape;
  /** where to (rad) and how fast (units / s) */
  angle: number;
  speed: number;
}

/** The speed that all belts under a point add up to. */
export function beltPush(belts: Iterable<Belt>, at: Pt): [number, number] {
  let x = 0,
    y = 0;
  for (const b of belts) {
    if (!inShape(b.area, at.x, at.y)) continue;
    x += Math.cos(b.angle) * b.speed;
    y += Math.sin(b.angle) * b.speed;
  }
  return [x, y];
}

/** A trampoline, a cannon: throws whoever steps on it to a place. */
export interface LaunchPad extends Body {
  to: Pt;
  /** how high (default: as `lob`) and how long (ms) */
  h?: number;
  ms?: number;
}

/** The flight that begins when somebody stands on a pad (null: on none). Follow it with `lobAt`. */
export function launch(pads: Iterable<LaunchPad>, at: Pt, now: number): Lob | null {
  for (const p of pads)
    if (Math.hypot(at.x - p.x, at.y - p.y) <= p.r) return lob(at, p.to, now, { ms: p.ms, h: p.h });
  return null;
}

export interface Portal extends Body {
  /** where one comes out to (rad); without it, one walks on as one came */
  angle?: number;
}

/**
 * Pairs of portals. Who comes out of one stands in it – and only goes back when they stepped off
 * it first.
 */
export class Portals {
  readonly pairs: readonly (readonly [Portal, Portal])[];
  /** who still stands in the portal they came out of */
  #stands = new Map<string | number, Portal>();

  constructor(pairs: readonly (readonly [Portal, Portal])[]) {
    this.pairs = pairs;
  }

  /** The place somebody comes out at (null: they didn't go in). `heading`: which way they walk. */
  through(id: string | number, at: Pt, heading = 0): (Pt & { heading: number }) | null {
    const inIt = (p: Portal) => Math.hypot(at.x - p.x, at.y - p.y) <= p.r;
    const last = this.#stands.get(id);
    if (last) {
      if (inIt(last)) return null;
      this.#stands.delete(id);
    }
    for (const [a, b] of this.pairs) {
      const [from, to] = inIt(a) ? [a, b] : inIt(b) ? [b, a] : [null, null];
      if (!from) continue;
      this.#stands.set(id, to);
      // in through the front of one, out of the front of the other
      const turned =
        to.angle === undefined
          ? heading
          : from.angle === undefined
            ? to.angle
            : heading + to.angle - from.angle + TAU / 2;
      return { x: to.x, y: to.y, heading: wrapAngle(turned) };
    }
    return null;
  }

  forget(id: string | number) {
    this.#stands.delete(id);
  }
}

/** The way out when a body is squeezed between a mover and a wall: straight away from its middle. */
export const awayFrom = (m: Mover, at: Pt, t: number): [number, number] => {
  const p = moverAt(m, t);
  return unit(at.x - p.x, at.y - p.y);
};
