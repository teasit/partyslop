/**
 * Drahtseilakt (game id `rope`): everybody walks a tightrope of their own from roof to roof, side by
 * side high above the city. The phone is the balancing pole – tilted (motion sensors) or as a thumb
 * stick / the keys – and one button walks. Gusts from the left and the right and a swinging rope
 * come to everybody at the same moment, announced shortly before. Whoever tips over falls and is
 * back on the last roof; the first on the far roof wins the round.
 *
 * This file is the balancing act and the contract – shared by the server, the TV, the phones and the
 * bots. The walker is an upside-down pendulum: `a` is the lean, −1 … 1 (+ = right), beyond that
 * nobody can hold it. Lengths are metres along the course, times seconds since the round began.
 */
import type { PadMsg } from '../controller.ts';
import type { Standing } from './common.ts';
import { rng } from '../rng.ts';

// ------------------------------------------------------------------ constants

/** one simulation step (20 per second) */
export const TICK_MS = 50;
/** the phones get every n-th tick */
export const PHONE_EVERY = 2;
export const COUNTDOWN_MS = 3500;
export const MAX_PLAYERS = 8;

/** ropes from roof to roof in a round */
export const ROPES = 3;
/** how deep the roofs between two ropes are (m) */
export const ROOF = 4;
/** the walkers start this far behind the first edge (m) */
export const START_D = -1.5;

/** pad button: walk */
export const BTN_WALK = 1;

/** m/s: on the rope (after walking for a while), on a roof */
export const WALK_MAX = 2.1;
export const ROOF_SPEED = 2.6;
const WALK_ACC = 1.1;
const WALK_BRAKE = 5;

/** how fast a lean grows by itself (standing, and what walking at full speed adds) */
const TIP = 2.1;
const TIP_WALK = 1.6;
/** what the pole at full tilt does against it */
const POLE = 5.2;
const DAMP = 1.3;
/** every step sways a little */
const SWAY = 0.9;
/** a gust and a swinging rope at power 1; standing still they do less */
const GUST = 5;
const SHAKE = 6;
const STANDING = 0.45;
/** swings per second of a shaken rope */
export const SHAKE_HZ = 0.8;

/** out for this long after a fall (s) */
export const FALL_S = 2.4;
/** a trouble is announced this long before it starts (s) */
export const WARN_S = 1.3;
/** a round never takes longer (s) */
export const ROUND_S = 150;
/** once the first is over, the others have this long (s) */
export const HURRY_S = 25;

/** points by place for everybody who made it */
export const PLACE_PTS = [10, 7, 5, 4, 3, 2, 2, 2];
/** … on top without a single fall */
export const CLEAN_PTS = 3;
/** too late: for every rope crossed */
export const ROPE_PTS = 1;

/** leaning this far, it is getting tight (the figure waves, the phone buzzes) */
export const TIGHT = 0.6;

// ------------------------------------------------------------------ the course

export interface Course {
  /** the length of each rope (m) */
  rope: number;
  /** where each rope starts (m along the course) */
  starts: number[];
  /** the far edge: the first metre of the last roof */
  goal: number;
}

export function makeCourse(rope: number): Course {
  const starts = Array.from({ length: ROPES }, (_, i) => i * (rope + ROOF));
  return { rope, starts, goal: starts[ROPES - 1] + rope };
}

/** The rope at `d` (0 …), or −1 on a roof. */
export function ropeAt(c: Course, d: number): number {
  return c.starts.findIndex((s) => d > s && d < s + c.rope);
}

/** Where somebody who falls at `d` comes back: on the roof before that rope. */
export function backTo(c: Course, d: number): number {
  const i = c.starts.findLastIndex((s) => d > s);
  return i < 0 ? START_D : c.starts[i] + START_D;
}

/** How many ropes are done at `d`. */
export const ropesDone = (c: Course, d: number) => c.starts.filter((s) => d >= s + c.rope).length;

// ------------------------------------------------------------------ wind and swinging ropes

export type Wind = 'breeze' | 'windy' | 'storm';
export const WINDS: Wind[] = ['breeze', 'windy', 'storm'];

export interface Trouble {
  kind: 'gust' | 'shake';
  /** seconds since the round began, and how long */
  at: number;
  dur: number;
  /** gust: + pushes to the right; shake: how much the rope swings */
  power: number;
}

const LEVEL: Record<Wind, { power: number; gap: [number, number] }> = {
  breeze: { power: 0.6, gap: [5, 8] },
  windy: { power: 0.85, gap: [3.5, 6.5] },
  storm: { power: 1.1, gap: [2.2, 4.5] },
};

/** Every gust and shake of a round; `round` 1, 2, …: each a bit stronger than the one before. */
export function makeTroubles(seed: number, seconds: number, wind: Wind, round: number): Trouble[] {
  const rnd = rng(seed);
  const { power, gap } = LEVEL[wind];
  const more = 1 + Math.min(4, round - 1) * 0.07;
  const out: Trouble[] = [];
  const between = (a: number, b: number) => a + rnd() * (b - a);
  for (let t = between(4, 6); t < seconds;) {
    const shake = out.length > 0 && out.at(-1)!.kind !== 'shake' && rnd() < 0.4;
    const dur = shake ? between(2.2, 3.4) : between(0.8, 1.6);
    const p = power * more * between(0.75, 1.1) * (shake || rnd() < 0.5 ? 1 : -1);
    const r2 = (v: number) => Math.round(v * 100) / 100;
    out.push({ kind: shake ? 'shake' : 'gust', at: r2(t), dur: r2(dur), power: r2(p) });
    t += dur + between(...gap);
  }
  return out;
}

/** What is coming, as an i18n key: a gust from a side, or the rope swings. */
export function troubleText(x: Trouble): string {
  if (x.kind === 'shake') return 'rope.board.shake';
  return x.power > 0 ? 'rope.board.gustLeft' : 'rope.board.gustRight';
}

/** How strong a trouble is at `t` (0 … 1): it swells and dies down. */
export function swell(x: Trouble, t: number): number {
  const k = t - x.at;
  if (k <= 0 || k >= x.dur) return 0;
  return Math.min(1, k / 0.35, (x.dur - k) / 0.35);
}

// ------------------------------------------------------------------ the walker

export interface Walker {
  /** metres along the course, and m/s */
  d: number;
  v: number;
  /** the lean (−1 … 1, + = right) and how fast it changes */
  a: number;
  w: number;
  /** the pole, −1 … 1, and whether the player walks */
  pole: number;
  walk: boolean;
  /** seconds since the fall (0: on their feet) */
  fell: number;
  /** nobody holds the pole (the phone is gone): the walker waits */
  off: boolean;
}

export const newWalker = (): Walker => ({
  d: START_D,
  v: 0,
  a: 0,
  w: 0,
  pole: 0,
  walk: false,
  fell: 0,
  off: false,
});

const SUB = 1 / 60;

/**
 * A walker `dt` seconds later (a new object); `t`: the time of the round at the start, `lane`: every
 * walker sways a little differently. The server's step and the TV's prediction are this one rule –
 * only getting up again after a fall is the server's alone.
 */
export function stepWalker(
  from: Walker,
  dt: number,
  t: number,
  c: Course,
  troubles: Trouble[],
  lane: number,
): Walker {
  const s = { ...from };
  const n = Math.ceil(dt / SUB - 1e-6);
  const h = n ? dt / n : 0;
  for (let i = 0; i < n; i++) {
    if (s.fell > 0) {
      s.fell += h;
      continue;
    }
    if (s.d >= c.goal || s.off) {
      // there (a few steps onto the roof), or waiting for the phone
      s.a = s.w = 0;
      s.v = s.off ? 0 : s.d < c.goal + 1.5 + (lane % 2) ? ROOF_SPEED : 0;
      s.d += s.v * h;
      continue;
    }
    const roof = ropeAt(c, s.d) < 0;
    const want = s.walk ? (roof ? ROOF_SPEED : WALK_MAX) : 0;
    const acc = s.v > want ? WALK_BRAKE : roof ? WALK_BRAKE : WALK_ACC;
    s.v += Math.max(-acc * h, Math.min(acc * h, want - s.v));
    // onto the rope at a walk, not at a run
    if (!roof) s.v = Math.min(s.v, WALK_MAX);
    s.d += s.v * h;
    if (roof) {
      // solid ground: upright in no time
      s.a *= Math.exp(-6 * h);
      s.w = 0;
      continue;
    }
    const pace = s.v / WALK_MAX;
    const hold = STANDING + (1 - STANDING) * pace;
    let push = SWAY * pace * (Math.sin(s.d * 2.3 + lane * 2.1) + 0.6 * Math.sin(s.d * 3.9 + lane));
    const now = t + i * h;
    for (const x of troubles) {
      const k = swell(x, now);
      if (!k) continue;
      push +=
        hold *
        k *
        x.power *
        (x.kind === 'gust' ? GUST : SHAKE * Math.sin((now - x.at) * SHAKE_HZ * Math.PI * 2));
    }
    s.w += ((TIP + TIP_WALK * pace) * s.a + POLE * s.pole - DAMP * s.w + push) * h;
    s.a += s.w * h;
    if (Math.abs(s.a) >= 1) {
      s.a = Math.sign(s.a);
      s.w = s.v = 0;
      s.fell = h;
    }
  }
  return s;
}

/**
 * What a level head does with the pole at lean `a` and speed `w` (the bots, the tests): against the
 * lean, and against where it is going.
 */
export const steady = (a: number, w: number) => Math.max(-1, Math.min(1, -(a * 1.3 + w * 0.75)));

// ------------------------------------------------------------------ the wire

/** [d×100, v×100, lean×1000, its speed×1000, pole×100, walks, fell×100, off] in the round's `order` */
export type WalkerRow = [number, number, number, number, number, 0 | 1, number, 0 | 1];

const R = Math.round;
export const packWalker = (s: Walker): WalkerRow => [
  R(s.d * 100),
  R(s.v * 100),
  R(s.a * 1000),
  R(s.w * 1000),
  R(s.pole * 100),
  s.walk ? 1 : 0,
  s.fell ? Math.max(1, R(s.fell * 100)) : 0,
  s.off ? 1 : 0,
];
export const unpackWalker = (r: WalkerRow): Walker => ({
  d: r[0] / 100,
  v: r[1] / 100,
  a: r[2] / 1000,
  w: r[3] / 1000,
  pole: r[4] / 100,
  walk: r[5] === 1,
  fell: r[6] / 100,
  off: r[7] === 1,
});

/** how the pole may be held: everybody as they like, or one way for all */
export type Control = 'free' | 'tilt' | 'touch';
export const CONTROLS: Control[] = ['free', 'tilt', 'touch'];

export interface RopeSettings {
  rounds: number;
  wind: Wind;
  /** metres per rope */
  length: number;
  control: Control;
}

export interface RoundResult {
  pid: string;
  place: number;
  /** seconds to the far roof (null: didn't make it in time) */
  time: number | null;
  falls: number;
  /** ropes crossed */
  ropes: number;
  pts: number;
}

/** What a round looks like for the TV and, without the walkers, for a phone. */
interface PlayView {
  screen: 'play';
  key: string;
  round: number;
  rounds: number;
  /** server clock: when it starts and ends */
  goAt: number;
  endsAt: number;
  /** metres per rope */
  length: number;
}

export type RopeHostView =
  | { screen: 'intro'; key: string; endsAt: number; rounds: number; control: Control }
  | (PlayView & {
      /** the walkers from left to right: the order of the tick rows */
      order: string[];
      rows: WalkerRow[];
      /** pid → seconds, in the order they arrived */
      finished: [string, number][];
      /** what is announced or blowing right now */
      trouble: Trouble | null;
      seed: number;
    })
  | {
      screen: 'break';
      key: string;
      round: number;
      rounds: number;
      endsAt: number;
      results: RoundResult[];
      standings: Standing[];
      last: boolean;
    };

export type RopePlayerView =
  | { screen: 'intro'; key: string; control: Control }
  | (PlayView & { me: string; control: Control; done: { place: number; time: number } | null })
  | {
      screen: 'break';
      key: string;
      result: RoundResult | null;
      total: number;
      rank: number;
      last: boolean;
    };

export type RopeHostEvent =
  /** `t`: seconds since the round began (before: 0) */
  | { e: 'tick'; t: number; p: WalkerRow[] }
  | { e: 'trouble'; x: Trouble }
  | { e: 'fall'; pid: string }
  | { e: 'home'; pid: string; place: number; time: number };

export type RopePlayerEvent =
  | {
      e: 'tick';
      /** lean, its speed, metres to go, place, seconds since the fall (0: none) */
      a: number;
      w: number;
      togo: number;
      place: number;
      fell: number;
      /** on a roof: nothing can happen */
      roof: boolean;
    }
  /** something is coming in `in` ms */
  | { e: 'trouble'; x: Trouble; in: number }
  | { e: 'fall' }
  | { e: 'home'; place: number; time: number };

export interface RopeTypes {
  host: RopeHostView;
  player: RopePlayerView;
  hostEvent: RopeHostEvent;
  playerEvent: RopePlayerEvent;
  playerMsg: PadMsg;
}
