/**
 * Places on the map that matter: points to capture, a hill to hold, a safe zone that shrinks,
 * and danger that announces itself.
 *
 *   const point = new CapturePoint({ x: 12, y: 8, r: 2 });
 *   const e = point.step(dt, teamsOf(point.inside(players)));   // 'taken' | 'lost' | null
 *
 *   const plan = planSafeZone({ w, h, r: 20, phases: PHASES }, rnd);   // once; send it
 *   const z = safeZoneAt(plan, now - startedAt);                // everybody: the same circle
 *
 *   const d: Danger = { shape: { kind: 'circle', x, y, r: 2 }, at: now, warn: 1200, live: 300 };
 *   dangerAt(d, now).state                                      // 'warn' → 'live' → 'gone'
 */
import { TAU, clamp, inShape, lerp, smooth, type Body, type Pt, type Shape } from './geom.ts';

/** Teams or players: whoever a place can belong to. */
export type Side = string | number;

/** The bodies whose middle is in the area. */
export const inside = <T extends Pt>(area: Shape, list: Iterable<T>): T[] =>
  [...list].filter((t) => inShape(area, t.x, t.y));

// ------------------------------------------------------------------ capture and hold

export interface CaptureOptions {
  /** seconds one player needs to take a neutral point (default 5) */
  seconds?: number;
  /** every further one of the same side makes it faster by this share (default 0.5) … */
  help?: number;
  /** … up to this many times as fast (default 2.5) */
  fastest?: number;
}

/**
 * A point that belongs to whoever stood on it long enough. Somebody else's point is emptied first
 * (it turns neutral), then filled. With two sides on it nothing moves; left alone it goes back to
 * its owner (or to nobody).
 */
export class CapturePoint {
  x: number;
  y: number;
  r: number;
  owner: Side | null = null;
  /** who is filling it right now */
  taker: Side | null = null;
  /** 0 … 1: how much of it is filled with the colour of `owner ?? taker` */
  progress = 0;
  /** two sides are on it */
  contested = false;
  #o: Required<CaptureOptions>;

  constructor(at: Body, o: CaptureOptions = {}) {
    this.x = at.x;
    this.y = at.y;
    this.r = at.r;
    this.#o = { seconds: o.seconds ?? 5, help: o.help ?? 0.5, fastest: o.fastest ?? 2.5 };
  }

  inside<T extends Pt>(list: Iterable<T>): T[] {
    return inside({ kind: 'circle', x: this.x, y: this.y, r: this.r }, list);
  }

  /** `sides`: the side of everybody who stands on it (one entry per player). */
  step(dt: number, sides: readonly Side[]): 'taken' | 'lost' | null {
    const one = sides.length ? sides[0] : null;
    this.contested = sides.some((s) => s !== one);
    if (this.contested) return null;
    const o = this.#o;
    const speed =
      (dt / o.seconds) * Math.min(o.fastest, 1 + o.help * Math.max(0, sides.length - 1));
    if (one === null || one === this.owner) {
      // nobody there, or its own people: back to how it was
      if (this.owner !== null) this.progress = Math.min(1, this.progress + speed);
      else {
        this.progress = Math.max(0, this.progress - speed);
        if (!this.progress) this.taker = null;
      }
      return null;
    }
    if (this.owner !== null || (this.taker !== null && this.taker !== one)) {
      // somebody else's colour goes first
      this.progress = Math.max(0, this.progress - speed);
      if (this.progress) return null;
      const lost = this.owner !== null;
      this.owner = null;
      this.taker = one;
      return lost ? 'lost' : null;
    }
    this.taker = one;
    this.progress = Math.min(1, this.progress + speed);
    if (this.progress < 1) return null;
    this.owner = one;
    this.taker = null;
    return 'taken';
  }
}

/** King of the hill: seconds on the hill without anybody else count; the first at `goal` wins. */
export class Hill {
  goal: number;
  /** side → seconds */
  readonly time = new Map<Side, number>();
  /** who holds it now (null: nobody, or it is fought over) */
  holder: Side | null = null;

  constructor(goal = 30) {
    this.goal = goal;
  }

  /** Returns the winner in the step they win. */
  step(dt: number, sides: readonly Side[]): Side | null {
    this.holder = sides.length && sides.every((s) => s === sides[0]) ? sides[0] : null;
    if (this.holder === null) return null;
    const had = this.time.get(this.holder) ?? 0;
    this.time.set(this.holder, had + dt);
    return had < this.goal && had + dt >= this.goal ? this.holder : null;
  }
}

// ------------------------------------------------------------------ the shrinking safe zone

export interface ZonePhase {
  /** the circle stands still (ms) … */
  hold: number;
  /** … then shrinks this long (ms) … */
  shrink: number;
  /** … to this share of the radius it had */
  to: number;
  /** damage per second outside, from this phase on */
  dmg: number;
}

/** four rounds in about two minutes, to a last circle that is 6 % of the first */
export const PHASES: readonly ZonePhase[] = [
  { hold: 20_000, shrink: 15_000, to: 0.6, dmg: 3 },
  { hold: 15_000, shrink: 12_000, to: 0.55, dmg: 6 },
  { hold: 12_000, shrink: 10_000, to: 0.5, dmg: 10 },
  { hold: 10_000, shrink: 10_000, to: 0.35, dmg: 18 },
];

/** The circles one after the other (plain data: send it once). */
export interface SafeZonePlan {
  circles: Body[];
  phases: readonly ZonePhase[];
}

/** Every circle lies inside the one before it; where, nobody knows in advance. */
export function planSafeZone(
  o: { w: number; h: number; r?: number; phases?: readonly ZonePhase[] },
  rnd: () => number,
): SafeZonePlan {
  const phases = o.phases ?? PHASES;
  const circles: Body[] = [{ x: o.w / 2, y: o.h / 2, r: o.r ?? Math.hypot(o.w, o.h) / 2 }];
  for (const p of phases) {
    const c = circles[circles.length - 1];
    const r = c.r * p.to;
    let next: Body = { x: c.x, y: c.y, r };
    // its middle has to be on the map
    for (let k = 0; k < 20; k++) {
      const a = rnd() * TAU;
      const d = Math.sqrt(rnd()) * (c.r - r);
      const at = { x: c.x + Math.cos(a) * d, y: c.y + Math.sin(a) * d };
      if (at.x < 0 || at.y < 0 || at.x > o.w || at.y > o.h) continue;
      next = { ...at, r };
      break;
    }
    circles.push(next);
  }
  return { circles, phases };
}

export interface SafeZone extends Body {
  /** the next circle (for the map), null after the last one */
  next: Body | null;
  shrinking: boolean;
  /** ms until it begins to shrink, or until it has shrunk (0: it stays) */
  left: number;
  dmg: number;
}

/** The circle `t` ms after the start. */
export function safeZoneAt(plan: SafeZonePlan, t: number): SafeZone {
  let at = 0;
  for (let i = 0; i < plan.phases.length; i++) {
    const p = plan.phases[i];
    const a = plan.circles[i],
      b = plan.circles[i + 1];
    if (t < at + p.hold)
      return { ...a, next: b, shrinking: false, left: at + p.hold - t, dmg: p.dmg };
    at += p.hold;
    if (t < at + p.shrink) {
      const k = (t - at) / p.shrink;
      return {
        x: lerp(a.x, b.x, k),
        y: lerp(a.y, b.y, k),
        r: lerp(a.r, b.r, k),
        next: b,
        shrinking: true,
        left: at + p.shrink - t,
        dmg: p.dmg,
      };
    }
    at += p.shrink;
  }
  return {
    ...plan.circles[plan.circles.length - 1],
    next: null,
    shrinking: false,
    left: 0,
    dmg: plan.phases[plan.phases.length - 1]?.dmg ?? 0,
  };
}

// ------------------------------------------------------------------ danger with a warning

/** An attack on the ground that everybody can see coming (plain data: send it once). */
export interface Danger {
  shape: Shape;
  /** when it was announced (ms) */
  at: number;
  /** how long it only shows (ms): 800 is quick, 1500 friendly */
  warn: number;
  /** how long it then hurts (ms) */
  live: number;
}

/** `k` 0 … 1: how far the warning (fill the mark with it) or the strike is. */
export function dangerAt(d: Danger, now: number): { state: 'warn' | 'live' | 'gone'; k: number } {
  const t = now - d.at;
  if (t < d.warn) return { state: 'warn', k: clamp(t / d.warn, 0, 1) };
  if (t < d.warn + d.live) return { state: 'live', k: (t - d.warn) / d.live };
  return { state: 'gone', k: 1 };
}

/** Does it hurt a body now? (with `live: 0` ask `strikes` instead) */
export const dangerHits = (d: Danger, now: number, b: Body): boolean =>
  dangerAt(d, now).state === 'live' && inShape(d.shape, b.x, b.y, b.r);

/** Does it strike between two steps? For a single blow, however short `live` is. */
export const strikes = (d: Danger, before: number, now: number): boolean =>
  before < d.at + d.warn && now >= d.at + d.warn;

/** A shock wave: a ring that runs outwards from `at` (the shape for a moment, for `inShape`). */
export function shockwave(
  from: Pt,
  at: number,
  now: number,
  o: { speed: number; width?: number; range: number },
): Shape | null {
  const r1 = ((now - at) / 1000) * o.speed;
  if (r1 < 0 || r1 - (o.width ?? 0.6) > o.range) return null;
  return {
    kind: 'ring',
    x: from.x,
    y: from.y,
    r0: Math.max(0, r1 - (o.width ?? 0.6)),
    r1: Math.min(o.range, r1),
  };
}

/** 0 … 1 (see `dangerAt`) → how bright the mark on the ground is: it blinks faster and faster. */
export const warnBlink = (k: number): number =>
  0.35 + 0.65 * smooth(Math.abs(((k * k * 6) % 1) - 0.5) * 2);
