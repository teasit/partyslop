/**
 * Panzerschlacht (game id `tanks`): artillery on a hilly, destructible battlefield. Every turn all
 * tanks aim at the same time on the phones (angle, power, weapon, a little driving); then every
 * shot flies at once on the TV, through wind, and blows craters into the ground – or, in the
 * `turns` mode, one tank after the other aims and fires while the others watch. Last tank (or
 * team) standing wins the round. This file is the world and the contract – shared by the server,
 * the TV, the phones and the bots.
 *
 * Coordinates are pixels of the battlefield: x to the right (0 … W), y DOWN (0 … H). The ground
 * is a height map: `surf[x]` is the y of the topmost ground pixel of column x – everything below
 * it is ground. Craters let the ground above them sink in (no overhangs).
 */
import type { TeamRef } from '../protocol.ts';

// ------------------------------------------------------------------ constants

export const W = 640;
export const H = 360;
/** the ground never goes deeper than this (bedrock) */
export const FLOOR_Y = H - 8;
/** the ground never rises higher than this */
export const CEIL_Y = 40;
/** gravity in px/s² */
export const GRAVITY = 200;
/** launch speed at power 100, px/s */
export const MAX_SPEED = 420;
/** horizontal acceleration per point of wind (wind is −10 … 10) */
export const WIND_ACC = 4.5;
/** simulation step */
export const SIM_DT = 1 / 60;
/** the wire carries every n-th simulation step of a shot (30 frames per second) */
export const FRAME_EVERY = 2;
export const FRAME_MS = 1000 * SIM_DT * FRAME_EVERY;
/** a volley never lasts longer than this */
export const MAX_VOLLEY_MS = 14_000;

/**
 * tank size: the hit box is a circle around (x, y − TANK_CY) – the hull and the player sitting in
 * it; the tracks are 2 × TANK_HALF wide
 */
export const TANK_R = 13;
export const TANK_CY = 10;
export const TANK_HALF = 11;
/**
 * where the barrel turns: on the front of the hull (the side the barrel points to, see gunSide),
 * PIVOT_X beside and PIVOT_Y above the tank's (x, y); the player sits behind it
 */
export const PIVOT_X = 7;
export const PIVOT_Y = 12;
export const BARREL = 12;
export const MAX_HP = 100;
/** px a tank may drive per turn */
export const FUEL = 60;
export const DRIVE_SPEED = 32;
/** steepest climb a tank can drive up (px up per px sideways) */
export const MAX_CLIMB = 1.6;
/** the smallest spread between two tanks at the start */
export const MIN_GAP = 50;

/** points: per damage point dealt, per kill, for the round winners */
export const PTS_KILL = 50;
export const PTS_WIN = 100;

// ------------------------------------------------------------------ weapons

export const SPECIALS = ['triple', 'bouncer', 'cluster', 'roller', 'dirt', 'nuke'] as const;
export const WEAPONS = ['shell', ...SPECIALS] as const;
export type WeaponId = (typeof WEAPONS)[number];
export type Special = (typeof SPECIALS)[number];

export interface WeaponDef {
  /** blast radius (dirt: the size of the clod) */
  r: number;
  /** damage at the centre (falls off to ~40 % at the edge) */
  dmg: number;
  /** how many each tank gets per round (−1: endless) */
  count: number;
}

export const WEAPON: Record<WeaponId | 'bomblet', WeaponDef> = {
  shell: { r: 20, dmg: 34, count: -1 },
  /** three shells fanned out by TRIPLE_SPREAD degrees */
  triple: { r: 15, dmg: 18, count: 2 },
  /** bounces BOUNCES times before it goes off */
  bouncer: { r: 20, dmg: 30, count: 2 },
  /** splits into CLUSTER bomblets at the top of its arc */
  cluster: { r: 10, dmg: 0, count: 1 },
  bomblet: { r: 13, dmg: 15, count: 0 },
  /** rolls along the ground until it hits a slope, a tank or runs out of time */
  roller: { r: 20, dmg: 32, count: 2 },
  /** a clod of earth: builds a hill, no damage */
  dirt: { r: 30, dmg: 0, count: 2 },
  nuke: { r: 52, dmg: 70, count: 1 },
};

export const TRIPLE_SPREAD = 5;
export const BOUNCES = 3;
export const CLUSTER = 5;
export const ROLL_SPEED = 90;
export const ROLL_MS = 3000;

/** gifts in a supply crate */
export type Gift = Special | 'repair';
export const REPAIR_HP = 30;
/** a crate is picked up by an explosion this close */
export const CRATE_R = 8;

/** The ammo of a fresh tank: endless shells and the enabled specials. */
export function startAmmo(specials: readonly Special[]): Record<WeaponId, number> {
  const a = { shell: -1 } as Record<WeaponId, number>;
  for (const k of SPECIALS) a[k] = specials.includes(k) ? WEAPON[k].count : 0;
  return a;
}

/** Damage of an explosion at distance d from a tank's centre (0 outside). */
export function damageAt(def: WeaponDef, d: number): number {
  const reach = def.r + TANK_R * 0.5;
  if (d >= reach || def.dmg <= 0) return 0;
  return Math.max(1, Math.round(def.dmg * (1 - 0.6 * (d / reach))));
}

// ------------------------------------------------------------------ random

/** mulberry32: a small seeded random (the same everywhere) */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ------------------------------------------------------------------ the ground

export const THEMES = ['meadow', 'desert', 'snow', 'night'] as const;
export type Theme = (typeof THEMES)[number];

const clampY = (y: number) => Math.max(CEIL_Y, Math.min(FLOOR_Y, y));

/** A hilly battlefield from a seed: a few overlapping waves, sometimes a mountain or a valley in the middle. */
export function buildTerrain(seed: number): Int16Array {
  const r = rng(seed);
  const surf = new Int16Array(W);
  const base = H * (0.55 + r() * 0.12);
  const waves = Array.from({ length: 4 }, (_, i) => ({
    a: (40 - i * 8) * (0.5 + r()),
    f: (i + 1) * (0.6 + r() * 0.8),
    p: r() * Math.PI * 2,
  }));
  // a feature in the middle: 0 nothing, 1 mountain, 2 valley
  const feature = Math.floor(r() * 3);
  const fh = 40 + r() * 50;
  for (let x = 0; x < W; x++) {
    let y = base;
    for (const w of waves) y += w.a * Math.sin((x / W) * Math.PI * 2 * w.f + w.p);
    const m = Math.exp(-(((x - W / 2) / (W * 0.12)) ** 2));
    if (feature === 1) y -= fh * m;
    else if (feature === 2) y += fh * 0.7 * m;
    surf[x] = Math.round(clampY(y));
  }
  return surf;
}

/** Where the tanks start: spread evenly with a little jitter, the ground under each one levelled. */
export function placeTanks(surf: Int16Array, n: number, seed: number): number[] {
  const r = rng(seed ^ 0x5a5a);
  const margin = 24;
  const step = (W - margin * 2) / Math.max(1, n);
  const xs: number[] = [];
  for (let i = 0; i < n; i++) {
    const jitter = (r() - 0.5) * Math.max(0, step - MIN_GAP);
    xs.push(Math.round(margin + step * (i + 0.5) + jitter));
  }
  for (const x of xs) {
    let sum = 0;
    let cnt = 0;
    for (let k = -TANK_HALF - 2; k <= TANK_HALF + 2; k++)
      if (x + k >= 0 && x + k < W) ((sum += surf[x + k]), cnt++);
    const y = sum / cnt;
    // level under the tank, blending into the slope around it (no step to get stuck on)
    const flatR = TANK_HALF + 2,
      blend = 18;
    for (let k = -flatR - blend; k <= flatR + blend; k++) {
      if (x + k < 0 || x + k >= W) continue;
      const f = Math.min(1, Math.max(0, (flatR + blend - Math.abs(k)) / blend));
      surf[x + k] = Math.round(clampY(surf[x + k] * (1 - f) + y * f));
    }
  }
  return xs;
}

/** The surface under column x (x may be fractional or off the field). */
export const surfAt = (surf: ArrayLike<number>, x: number) =>
  surf[Math.max(0, Math.min(W - 1, Math.floor(x)))];

/** Where a tank at x stands: on the highest ground under its tracks. */
export function tankY(surf: ArrayLike<number>, x: number): number {
  let y = FLOOR_Y;
  for (let k = -TANK_HALF + 1; k <= TANK_HALF - 1; k += 1) y = Math.min(y, surfAt(surf, x + k));
  return y;
}

/**
 * An explosion: removes the ground inside the circle; the ground above it sinks in (height map).
 * Returns the first and last column that changed (or null).
 */
export function carve(
  surf: Int16Array,
  cx: number,
  cy: number,
  r: number,
): [number, number] | null {
  let lo = -1,
    hi = -1;
  const x0 = Math.max(0, Math.ceil(cx - r)),
    x1 = Math.min(W - 1, Math.floor(cx + r));
  for (let x = x0; x <= x1; x++) {
    const dy = Math.sqrt(Math.max(0, r * r - (x + 0.5 - cx) ** 2));
    const top = cy - dy,
      bot = cy + dy;
    const s = surf[x];
    const removed = Math.min(bot, FLOOR_Y) - Math.max(top, s);
    if (removed <= 0) continue;
    const ns = Math.min(FLOOR_Y, Math.round(s + removed));
    if (ns !== s) {
      surf[x] = ns;
      if (lo < 0) lo = x;
      hi = x;
    }
  }
  return lo < 0 ? null : [lo, hi];
}

/** A clod of dirt: the part of the circle above the ground falls onto it and piles up. */
export function addDirt(
  surf: Int16Array,
  cx: number,
  cy: number,
  r: number,
): [number, number] | null {
  let lo = -1,
    hi = -1;
  const x0 = Math.max(0, Math.ceil(cx - r)),
    x1 = Math.min(W - 1, Math.floor(cx + r));
  for (let x = x0; x <= x1; x++) {
    const dy = Math.sqrt(Math.max(0, r * r - (x + 0.5 - cx) ** 2));
    const top = cy - dy,
      bot = cy + dy;
    const s = surf[x];
    const added = Math.min(bot, s) - top;
    if (added <= 0) continue;
    const ns = Math.max(CEIL_Y - 20, Math.round(s - added));
    if (ns !== s) {
      surf[x] = ns;
      if (lo < 0) lo = x;
      hi = x;
    }
  }
  return lo < 0 ? null : [lo, hi];
}

/** height map ⇄ string (one character per column, 48 + y) */
export const encodeSurf = (s: ArrayLike<number>) =>
  String.fromCharCode(...Array.from(s, (y) => 48 + Math.max(0, y)));
export const decodeSurf = (str: string) => Int16Array.from(str, (ch) => ch.charCodeAt(0) - 48);

// ------------------------------------------------------------------ aiming

/** angle in degrees: 0 = right, 90 = up, 180 = left */
export const MIN_ANGLE = 0;
export const MAX_ANGLE = 180;

/** Which way the tank faces for an angle: the gun is on the front (1 = right, −1 = left). */
export const gunSide = (angle: number) => (angle > 90 ? -1 : 1);

/** Where the barrel of a tank standing at (x, y) turns (`side`: gunSide of the aimed angle). */
export function pivot(x: number, y: number, side: number): [number, number] {
  return [x + side * PIVOT_X, y - PIVOT_Y];
}

/** The tip of the barrel of a tank standing at (x, y). */
export function muzzle(
  x: number,
  y: number,
  angle: number,
  side = gunSide(angle),
): [number, number] {
  const a = (angle * Math.PI) / 180;
  const [px, py] = pivot(x, y, side);
  return [px + Math.cos(a) * BARREL, py - Math.sin(a) * BARREL];
}

/** Launch velocity for angle (degrees) and power (0 … 100). */
export function launch(angle: number, power: number): [number, number] {
  const a = (angle * Math.PI) / 180;
  const v = (Math.max(0, Math.min(100, power)) / 100) * MAX_SPEED;
  return [Math.cos(a) * v, -Math.sin(a) * v];
}

/**
 * The flight of a plain shell: points every FRAME_MS until it hits the ground, leaves the field or
 * `maxMs` is over. `surf` null: no ground (the phone's aiming guide). Tanks are ignored.
 */
export function trajectory(
  x: number,
  y: number,
  angle: number,
  power: number,
  wind: number,
  surf: ArrayLike<number> | null,
  maxMs = MAX_VOLLEY_MS,
): { pts: [number, number][]; end: [number, number]; hit: boolean } {
  let [vx, vy] = launch(angle, power);
  [x, y] = muzzle(x, y, angle);
  const pts: [number, number][] = [[x, y]];
  const steps = Math.ceil(maxMs / 1000 / SIM_DT);
  for (let i = 1; i <= steps; i++) {
    vx += wind * WIND_ACC * SIM_DT;
    vy += GRAVITY * SIM_DT;
    x += vx * SIM_DT;
    y += vy * SIM_DT;
    if (x < 0 || x >= W || y >= H) return { pts, end: [x, y], hit: false };
    if (surf && y >= surfAt(surf, x)) {
      pts.push([x, y]);
      return { pts, end: [x, y], hit: true };
    }
    if (i % FRAME_EVERY === 0) pts.push([x, y]);
  }
  return { pts, end: [x, y], hit: false };
}

export const clampAngle = (a: number) => Math.max(MIN_ANGLE, Math.min(MAX_ANGLE, Math.round(a)));
export const clampPower = (p: number) => Math.max(5, Math.min(100, Math.round(p)));

// ------------------------------------------------------------------ the wire

/** One shot of a volley: a projectile's path, x×10 and y×10 pairs, one pair per FRAME_MS from t0. */
export interface Shot {
  id: number;
  pid: string;
  w: WeaponId | 'bomblet';
  /** ms after the start of the volley */
  t0: number;
  pts: number[];
}

export type VolleyEvent =
  | {
      t: number;
      e: 'boom';
      shot: number;
      pid: string;
      w: WeaponId | 'bomblet';
      x: number;
      y: number;
      r: number;
      dirt?: boolean;
    }
  | { t: number; e: 'bounce'; x: number; y: number }
  | { t: number; e: 'hit'; pid: string; by: string; dmg: number; hp: number; direct: boolean }
  | { t: number; e: 'die'; pid: string; by: string }
  | { t: number; e: 'crate'; id: number; pid: string; gift: Gift }
  | { t: number; e: 'split'; x: number; y: number };

export interface Volley {
  /** changes with every volley */
  id: number;
  /** ms until the last shot is done */
  dur: number;
  shots: Shot[];
  events: VolleyEvent[];
}

export interface TankInfo {
  pid: string;
  x: number;
  y: number;
  hp: number;
  alive: boolean;
  angle: number;
  power: number;
  weapon: WeaponId;
  /** locked in for this turn */
  ready: boolean;
  /** team id (null: free for all) */
  team: number | null;
}

export interface CrateInfo {
  id: number;
  x: number;
  y: number;
}

/** during aiming, ~10 per second: [x×10, angle, flags] per tank in the view's order */
export type AimRow = [number, number, number];
export const A_READY = 1;
export const A_DRIVING = 2;

export type Wind = 'off' | 'calm' | 'normal' | 'storm';
/** together: everybody aims at once, all shots fly together; turns: one tank after the other */
export type Mode = 'together' | 'turns';
export const MODES: readonly Mode[] = ['together', 'turns'];
export const WIND_MAX: Record<Wind, number> = { off: 0, calm: 4, normal: 8, storm: 10 };

export interface TanksSettings {
  rounds: number;
  mode: Mode;
  /** seconds to aim per turn (turns: per shot) */
  aimTime: number;
  /** turns per round (turns: every tank had its shot); then the healthiest wins */
  maxTurns: number;
  wind: Wind;
  weapons: Special[];
  crates: boolean;
}

export interface TeamInfo extends TeamRef {
  members: string[];
  score: number;
}

export interface RoundResult {
  pid: string;
  /** 1 = won the round */
  place: number;
  dmg: number;
  kills: number;
  pts: number;
  alive: boolean;
}

export type Phase = 'aim' | 'fire' | 'over';

export type TanksHostView =
  | {
      screen: 'intro';
      key: string;
      endsAt: number;
      rounds: number;
      weapons: Special[];
      crates: boolean;
      teams: boolean;
      wind: Wind;
      mode: Mode;
    }
  | {
      screen: 'play';
      key: string;
      round: number;
      rounds: number;
      turn: number;
      maxTurns: number;
      phase: Phase;
      /** aim: the end of the aiming time */
      endsAt: number;
      /** turns mode: the tank whose shot it is (null: everybody aims at once) */
      active: string | null;
      wind: number;
      theme: Theme;
      /** the ground at the start of this phase (encodeSurf) */
      surf: string;
      tanks: TankInfo[];
      crates: CrateInfo[];
      /** fire: the shots, started at fireAt (server time) */
      volley: Volley | null;
      fireAt: number;
      /** over: who won the round (several: a team or a draw; empty: nobody) */
      winners: string[];
      scores: Record<string, number>;
      teams: TeamInfo[];
    }
  | {
      screen: 'break';
      key: string;
      round: number;
      rounds: number;
      endsAt: number;
      results: RoundResult[];
      totals: Record<string, number>;
      next: 'round' | 'end';
      teams: TeamInfo[];
    };

export type TanksPlayerView =
  | { screen: 'intro'; key: string; mode: Mode }
  | {
      screen: 'play';
      key: string;
      me: string;
      round: number;
      rounds: number;
      turn: number;
      maxTurns: number;
      phase: Phase;
      endsAt: number;
      /** turns mode: the tank whose shot it is (null: everybody aims at once) */
      active: string | null;
      wind: number;
      theme: Theme;
      surf: string;
      tanks: TankInfo[];
      crates: CrateInfo[];
      ammo: Record<WeaponId, number>;
      fuel: number;
      team: TeamRef | null;
      winners: string[];
    }
  | {
      screen: 'break';
      key: string;
      place: number;
      pts: number;
      dmg: number;
      kills: number;
      total: number;
      rank: number;
      next: 'round' | 'end';
    };

export type TanksMsg =
  | { a: 'aim'; angle: number; power: number }
  | { a: 'drive'; dir: number }
  | { a: 'weapon'; w: WeaponId }
  | { a: 'fire' };

export type TanksHostEvent =
  | { e: 'aim'; t: AimRow[] }
  /** a tank locked in its shot */
  | { e: 'ready'; pid: string };

export type TanksPlayerEvent =
  | { e: 'aim'; t: AimRow[] }
  /** after the volley: what my shot did and what I got */
  | {
      e: 'result';
      dealt: number;
      taken: number;
      kills: string[];
      died: boolean;
      by: string | null;
      gifts: Gift[];
    };

export type TanksTypes = {
  host: TanksHostView;
  player: TanksPlayerView;
  hostEvent: TanksHostEvent;
  playerEvent: TanksPlayerEvent;
  playerMsg: TanksMsg;
};
