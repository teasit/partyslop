/**
 * Everything that flies: bullets, pellets, homing rockets, bouncing balls, grenades, beams, bangs.
 *
 *   for (const s of volley(aim, { pellets: 7, spread: 0.5, speed: 18 }, rnd))
 *     shots.push(shot({ id: ++n, x, y, vx: s.vx, vy: s.vy, range: 6, pierce: 1 }));
 *   // every step:
 *   shots = shots.filter((s) => {
 *     const end = flyShot(s, dt, {
 *       wall: (x, y) => blockedAt(grid, Math.floor(x), Math.floor(y)),
 *       targets: foes,
 *       onHit: (foe) => hurt(foe, 12),
 *     });
 *     if (end && s.splash) splash(foes, s.x, s.y, s.splash, (foe, k) => hurt(foe, 70 * k));
 *     return !end;
 *   });
 *
 * Something thrown in an arc over the walls is a `Lob`: a function of the time, so nothing has to
 * be sent while it flies.
 */
import { clamp, lerp, turnTo, type Body, type Pt } from './geom.ts';
import { raycast, type Grid } from './grid.ts';

// ------------------------------------------------------------------ shots

export interface Shot extends Pt {
  id: number;
  vx: number;
  vy: number;
  /** what it can still fly */
  left: number;
  /** its own radius */
  r: number;
  /** how many it still hits (1 = stops at the first) */
  pierce: number;
  /** how often it still bounces off a wall */
  bounces: number;
  /** a constant pull: gravity in a side view, wind (units / s²) */
  ax: number;
  ay: number;
  /** splash radius for the game's `splash` call (0: none) */
  splash: number;
  /** whom it hit already: nobody twice */
  hit: Set<number | string>;
}

export function shot(
  o: Pt & { id: number; vx: number; vy: number; range: number } & Partial<
      Pick<Shot, 'r' | 'pierce' | 'bounces' | 'ax' | 'ay' | 'splash'>
    >,
): Shot {
  return {
    id: o.id,
    x: o.x,
    y: o.y,
    vx: o.vx,
    vy: o.vy,
    left: o.range,
    r: o.r ?? 0.08,
    pierce: o.pierce ?? 1,
    bounces: o.bounces ?? 0,
    ax: o.ax ?? 0,
    ay: o.ay ?? 0,
    splash: o.splash ?? 0,
    hit: new Set(),
  };
}

/** what `flyShot` needs of a shot; the rest is optional, so a game may keep its own rows */
type Flying = Pt &
  Pick<Shot, 'vx' | 'vy' | 'left' | 'pierce' | 'hit'> &
  Partial<Pick<Shot, 'r' | 'bounces' | 'ax' | 'ay'>>;

export interface Flight<T, S = Shot> {
  /** is this point inside a wall? */
  wall?: (x: number, y: number) => boolean;
  targets?: Iterable<T>;
  /** left out: the dead, the shooter, the own team */
  skip?: (t: T, s: S) => boolean;
  /** a hit; return false when the shot ends here whatever it could still pierce */
  onHit?: (t: T, s: S) => boolean | void;
  onBounce?: (s: S) => void;
  /** it looks for walls and targets every so many units (default 0.2: fine from radius 0.2 on) */
  step?: number;
}

/**
 * Moves a shot on by `dt`. null: it still flies; else why it ended – then it is at the last free
 * point (a rocket bursts in front of the wall, not inside).
 */
export function flyShot<T extends Body & { id: number | string }, S extends Flying>(
  s: S,
  dt: number,
  f: Flight<T, S>,
): 'wall' | 'hit' | 'range' | null {
  const { wall, targets, skip, onHit, onBounce, step: every = 0.2 } = f;
  if (s.ax) s.vx += s.ax * dt;
  if (s.ay) s.vy += s.ay * dt;
  const speed = Math.hypot(s.vx, s.vy);
  let way = Math.min(speed * dt, s.left);
  while (way > 1e-6) {
    const step = Math.min(every, way);
    way -= step;
    s.left -= step;
    const ox = s.x,
      oy = s.y;
    s.x += (s.vx / speed) * step;
    s.y += (s.vy / speed) * step;
    if (wall?.(s.x, s.y)) {
      if (!s.bounces) {
        s.x -= (s.vx / speed) * step;
        s.y -= (s.vy / speed) * step;
        return 'wall';
      }
      s.bounces--;
      // which side was it? the axis that alone already leads into the wall (a corner: both)
      const hx = wall(s.x, oy),
        hy = wall(ox, s.y);
      if (hx || !hy) s.vx = -s.vx;
      if (hy || !hx) s.vy = -s.vy;
      s.x = ox;
      s.y = oy;
      onBounce?.(s);
      continue;
    }
    if (!targets) continue;
    for (const t of targets) {
      if (s.hit.has(t.id) || skip?.(t, s)) continue;
      if (Math.hypot(t.x - s.x, t.y - s.y) > t.r + (s.r ?? 0.08)) continue;
      s.hit.add(t.id);
      if (onHit?.(t, s) === false || --s.pierce <= 0) return 'hit';
    }
  }
  return s.left <= 1e-6 ? 'range' : null;
}

/** Turns a shot towards a target by at most `turn` rad per second (call it before `flyShot`). */
export function homeIn(s: { vx: number; vy: number } & Pt, target: Pt, turn: number, dt: number) {
  const v = Math.hypot(s.vx, s.vy);
  const a = turnTo(
    Math.atan2(s.vy, s.vx),
    Math.atan2(target.y - s.y, target.x - s.x),
    Math.max(0, turn * dt),
  );
  s.vx = Math.cos(a) * v;
  s.vy = Math.sin(a) * v;
}

export interface VolleyOptions {
  /** bullets per shot (default 1) */
  pellets?: number;
  /** the whole fan (rad); a single bullet goes anywhere in it */
  spread?: number;
  speed: number;
  /** the pellets of a fan are off by up to ± half of this (rad, default 0.06) … */
  jitter?: number;
  /** … and their speed differs by this share (default 0.2) */
  uneven?: number;
}

/** The directions and speeds of one pull of the trigger: a single bullet, or a fan of pellets. */
export function volley(
  aim: number,
  o: VolleyOptions,
  rnd: () => number,
): { angle: number; vx: number; vy: number }[] {
  const { pellets = 1, spread = 0, jitter = 0.06, uneven = 0.2 } = o;
  return Array.from({ length: pellets }, (_, i) => {
    const off =
      pellets > 1
        ? (i / (pellets - 1) - 0.5) * spread + (rnd() - 0.5) * jitter
        : (rnd() - 0.5) * spread;
    const angle = aim + off;
    const speed = o.speed * (pellets > 1 ? 1 - uneven / 2 + rnd() * uneven : 1);
    return { angle, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed };
  });
}

/**
 * Help for thumbs: the angle to the target nearest to the line of fire, when it is within `cone`
 * (rad) of it – near ones may be a bit further off. No such target: the angle itself.
 */
export function assistAim(
  x: number,
  y: number,
  angle: number,
  targets: Iterable<Pt>,
  o: { range: number; cone: number; visible?: (t: Pt) => boolean },
): number {
  let best = angle,
    bestD = o.cone;
  for (const t of targets) {
    const dx = t.x - x,
      dy = t.y - y;
    const dist = Math.hypot(dx, dy);
    if (dist > o.range) continue;
    const a = Math.atan2(dy, dx);
    const off = a - angle;
    const d =
      Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) - Math.min(0.1, 0.25 / Math.max(1, dist));
    if (d < bestD && (!o.visible || o.visible(t))) {
      bestD = d;
      best = a;
    }
  }
  return best;
}

/** Where to aim so that a shot with this speed meets a target that keeps moving (rad). */
export function leadAngle(from: Pt, t: Pt & { vx: number; vy: number }, speed: number): number {
  const dx = t.x - from.x,
    dy = t.y - from.y;
  // |d + v·s| = speed·s
  const a = t.vx * t.vx + t.vy * t.vy - speed * speed;
  const b = 2 * (dx * t.vx + dy * t.vy);
  const c = dx * dx + dy * dy;
  let s = 0;
  if (Math.abs(a) < 1e-9) s = b < 0 ? -c / b : 0;
  else {
    const q = b * b - 4 * a * c;
    if (q >= 0) {
      const r = [(-b - Math.sqrt(q)) / (2 * a), (-b + Math.sqrt(q)) / (2 * a)].filter((v) => v > 0);
      s = r.length ? Math.min(...r) : 0;
    }
  }
  return Math.atan2(dy + t.vy * s, dx + t.vx * s);
}

// ------------------------------------------------------------------ bangs

/** How much of the damage arrives `d` from the middle of a bang: 1 … `edge`, 0 outside. */
export const falloff = (d: number, r: number, edge = 0.5) =>
  d > r ? 0 : 1 - ((1 - edge) * Math.max(0, d)) / r;

/** Everybody a bang reaches (their edge counts, not their middle), with their share. */
export function splash<T extends Body>(
  targets: Iterable<T>,
  x: number,
  y: number,
  r: number,
  hit: (t: T, share: number) => void,
  edge = 0.5,
) {
  for (const t of targets) {
    const k = falloff(Math.hypot(t.x - x, t.y - y) - t.r, r, edge);
    if (k > 0) hit(t, k);
  }
}

// ------------------------------------------------------------------ thrown in an arc

/** Something in the air from one point to another: a grenade, a jump, a coin that pops out. */
export interface Lob {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** when it was thrown and how long it flies (ms) */
  t0: number;
  ms: number;
  /** the highest point over the ground */
  h: number;
}

/** A throw. By default it flies 0.45 s plus 70 ms per unit, and higher the further it goes. */
export function lob(from: Pt, to: Pt, now: number, o: { ms?: number; h?: number } = {}): Lob {
  const d = Math.hypot(to.x - from.x, to.y - from.y);
  return {
    x0: from.x,
    y0: from.y,
    x1: to.x,
    y1: to.y,
    t0: now,
    ms: o.ms ?? 450 + 70 * d,
    h: o.h ?? 0.6 + 0.25 * d,
  };
}

/** Where it is: on the ground (x, y), how high (z), and whether it has landed. */
export function lobAt(l: Lob, now: number): Pt & { z: number; landed: boolean } {
  const k = clamp((now - l.t0) / Math.max(1, l.ms), 0, 1);
  return {
    x: lerp(l.x0, l.x1, k),
    y: lerp(l.y0, l.y1, k),
    z: 4 * l.h * k * (1 - k),
    landed: k >= 1,
  };
}

// ------------------------------------------------------------------ beams

export interface BeamHit<T> {
  t: T;
  /** along the beam */
  d: number;
}

export interface Beam<T> {
  /** the corners of the beam: from the muzzle over every mirror to its end */
  pts: Pt[];
  /** whom it touches, nearest first */
  hits: BeamHit<T>[];
}

/**
 * A laser: there at once, until the first wall. `pierce`: how many it goes through (default: all),
 * `bounces`: how often the walls reflect it, `r`: half its width.
 */
export function castBeam<T extends Body>(
  g: Grid,
  from: Pt,
  angle: number,
  range: number,
  targets: Iterable<T>,
  o: { r?: number; pierce?: number; bounces?: number } = {},
): Beam<T> {
  const { r = 0.1, pierce = Infinity } = o;
  const list = [...targets];
  const seen = new Set<T>();
  const pts: Pt[] = [{ x: from.x, y: from.y }];
  const hits: BeamHit<T>[] = [];
  let { x, y } = from;
  let done = 0;
  for (let b = o.bounces ?? 0; ; b--) {
    const ray = raycast(g, x, y, angle, range - done);
    const cx = Math.cos(angle),
      cy = Math.sin(angle);
    const now: BeamHit<T>[] = [];
    for (const t of list) {
      if (seen.has(t)) continue;
      const along = clamp((t.x - x) * cx + (t.y - y) * cy, 0, ray.d);
      if (Math.hypot(x + cx * along - t.x, y + cy * along - t.y) <= t.r + r)
        now.push({ t, d: done + along });
    }
    now.sort((p, q) => p.d - q.d);
    for (const h of now) {
      seen.add(h.t);
      hits.push(h);
      if (hits.length < pierce) continue;
      const d = h.d - done;
      pts.push({ x: x + cx * d, y: y + cy * d });
      return { pts, hits };
    }
    // a hair before the wall, so that the reflected beam starts outside of it
    const d = ray.tile ? Math.max(0, ray.d - 1e-6) : ray.d;
    x += cx * d;
    y += cy * d;
    done += ray.d;
    pts.push({ x, y });
    if (!ray.tile || b <= 0 || done >= range) return { pts, hits };
    angle = ray.side === 'x' ? Math.PI - angle : -angle;
  }
}
