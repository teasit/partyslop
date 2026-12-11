/**
 * Darts – the board (real sizes in millimetres), scoring (x01 with bust and double out, or a
 * points hunt), checkout routes, the hand's sway and the contract of the game.
 *
 * The throw: the phone aims (a crosshair on the board that sways like a real hand) and flicks the
 * dart; the server turns aim + sway + flick into the point where the dart lands and keeps the score;
 * the TV shows the flight. Sway is a deterministic function of the time since the dart was picked up
 * and a seed per dart, so phone, TV and server agree on it.
 */
import type { Pose } from '../items.ts';

// ------------------------------------------------------------------ board (mm, x right, y up)

export const R_BULL50 = 6.35;
export const R_BULL25 = 15.9;
export const R_TRIPLE_IN = 99;
export const R_TRIPLE_OUT = 107;
export const R_DOUBLE_IN = 162;
export const R_DOUBLE_OUT = 170;
/** the black surround of the board (a dart out here bounces off / sticks in the board's edge) */
export const R_BOARD = 225;
/** the aim point may be anywhere up to here */
export const AIM_MAX = 230;

/** The numbers clockwise from the top. */
export const SECTORS = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];

/** A dart in the board: n = 1…20 or 25 (bull), m = multiplier (0 = no score). */
export interface Hit {
  n: number;
  m: 0 | 1 | 2 | 3;
  pts: number;
}

export const MISS: Hit = { n: 0, m: 0, pts: 0 };

/** Which field the point (mm from the centre) is in. */
export function hitAt(x: number, y: number): Hit {
  const r = Math.hypot(x, y);
  if (r <= R_BULL50) return { n: 25, m: 2, pts: 50 };
  if (r <= R_BULL25) return { n: 25, m: 1, pts: 25 };
  if (r > R_DOUBLE_OUT) return MISS;
  const n = sectorAt(x, y);
  const m = r >= R_DOUBLE_IN ? 2 : r >= R_TRIPLE_IN && r <= R_TRIPLE_OUT ? 3 : 1;
  return { n, m, pts: n * m };
}

/** The number of the sector the point lies in (ignoring the rings). */
export function sectorAt(x: number, y: number): number {
  const a = (Math.atan2(x, y) * 180) / Math.PI; // 0 = up, clockwise
  return SECTORS[Math.floor(((((a + 9) % 360) + 360) % 360) / 18) % 20];
}

/** The centre of a field (for bots, the aim helpers and the fixtures). */
export function fieldCentre(n: number, m: number): [number, number] {
  if (n === 25) return [0, 0];
  const i = SECTORS.indexOf(n);
  const a = (i * 18 * Math.PI) / 180;
  const r =
    m === 3
      ? (R_TRIPLE_IN + R_TRIPLE_OUT) / 2
      : m === 2
        ? (R_DOUBLE_IN + R_DOUBLE_OUT) / 2
        : // the big single field between bull and triple
          (R_BULL25 + R_TRIPLE_IN) / 2 + 10;
  return [Math.sin(a) * r, Math.cos(a) * r];
}

/** Darts notation: T20, D16, BULL, 25, 7 – and '' for no score. */
export function hitLabel(h: Hit): string {
  if (!h.m) return '';
  if (h.n === 25) return h.m === 2 ? 'BULL' : '25';
  return h.m === 3 ? `T${h.n}` : h.m === 2 ? `D${h.n}` : String(h.n);
}

/** Parses darts notation (the checkout routes, tests). */
export function parseHit(s: string): Hit {
  if (s === 'BULL') return { n: 25, m: 2, pts: 50 };
  if (s === '25') return { n: 25, m: 1, pts: 25 };
  const m = s[0] === 'T' ? 3 : s[0] === 'D' ? 2 : 1;
  const n = Number(m === 1 ? s : s.slice(1));
  return { n, m, pts: n * m };
}

// ------------------------------------------------------------------ the hand and the flick

/** How much the hand sways (mm) per difficulty. */
export const SWAY = { easy: 3.5, normal: 6, hard: 9 } as const;
export type Steadiness = keyof typeof SWAY;

/** After this long with the dart in the hand the arm gets tired: the sway grows (up to +60 %). */
export const TIRED_MS = 8000;
const TIRED_FULL_MS = 16000;

/**
 * The sway of the hand (mm) `elapsed` ms after the dart was picked up: two slow wobbles per axis,
 * different for every dart (seed). Players can time their throw for the moment it passes the middle.
 */
export function swayAt(elapsed: number, seed: number, amp: number): [number, number] {
  const s = Math.max(0, elapsed) / 1000;
  const tired = 1 + 0.6 * Math.max(0, Math.min(1, (elapsed - TIRED_MS) / TIRED_FULL_MS));
  const a = amp * tired;
  return [
    a * (0.62 * Math.sin(1.13 * s + seed) + 0.38 * Math.sin(2.71 * s + seed * 1.7)),
    a * (0.62 * Math.sin(0.91 * s + seed * 2.3 + 1) + 0.38 * Math.sin(2.29 * s + seed * 0.6)),
  ];
}

/**
 * The flick on the phone: speed in screen px/ms at the end of the swipe; this speed is "just right".
 * `power` = speed / FLICK_IDEAL.
 */
export const FLICK_IDEAL = 1.8;
/** ±this much of power is still fine (no error) */
export const POWER_OK = 0.15;
/** ±this many degrees off vertical are still fine */
export const ANGLE_OK = 3;

const dead = (v: number, d: number) => Math.sign(v) * Math.max(0, Math.abs(v) - d);

/** How far (mm) the flick moves the dart off the aim: too soft → low, too hard → high, crooked → sideways. */
export function flickError(power: number, angle: number): [number, number] {
  const dx = Math.max(-120, Math.min(120, dead(angle, ANGLE_OK) * 1.4));
  const dy = Math.max(-120, Math.min(120, dead(power - 1, POWER_OK) * 55));
  return [dx, dy];
}

export type PowerClass = 'weak' | 'soft' | 'perfect' | 'hard' | 'strong';
export function powerClass(power: number): PowerClass {
  const d = power - 1;
  if (Math.abs(d) <= 0.06) return 'perfect';
  if (d < -POWER_OK) return 'weak';
  if (d > POWER_OK) return 'strong';
  return d < 0 ? 'soft' : 'hard';
}

/** Where the dart lands: aim + sway + the error of the flick + a little noise (all mm). */
export function landing(
  aim: [number, number],
  sway: [number, number],
  power: number,
  angle: number,
  noise: [number, number] = [0, 0],
): [number, number] {
  const [ex, ey] = flickError(power, angle);
  return [aim[0] + sway[0] + ex + noise[0], aim[1] + sway[1] + ey + noise[1]];
}

// ------------------------------------------------------------------ scoring

export const MODES = ['301', '501', 'score'] as const;
export type DartsMode = (typeof MODES)[number];

export const startScore = (mode: DartsMode) => (mode === 'score' ? 0 : Number(mode));

/** One dart in x01: the new rest, a bust (the turn counts nothing) or the finish. */
export function x01Step(
  rest: number,
  h: Hit,
  doubleOut: boolean,
): { rest: number; bust: boolean; out: boolean } {
  const left = rest - h.pts;
  if (left < 0 || (doubleOut && left === 1)) return { rest, bust: true, out: false };
  if (left === 0) {
    // the finish needs a double (the bull counts as one) with double out
    if (doubleOut && h.m !== 2) return { rest, bust: true, out: false };
    return { rest: 0, bust: false, out: true };
  }
  return { rest: left, bust: false, out: false };
}

const ALL_HITS: Hit[] = [
  ...Array.from({ length: 20 }, (_, i) => ({ n: 20 - i, m: 3 as const, pts: (20 - i) * 3 })),
  { n: 25, m: 2, pts: 50 },
  { n: 25, m: 1, pts: 25 },
  ...Array.from({ length: 20 }, (_, i) => ({ n: 20 - i, m: 1 as const, pts: 20 - i })),
  ...Array.from({ length: 20 }, (_, i) => ({ n: 20 - i, m: 2 as const, pts: (20 - i) * 2 })),
];
/** the doubles the pros like to finish on, best first */
const DOUBLES = [20, 16, 18, 12, 10, 8, 14, 6, 4, 2, 19, 17, 15, 13, 11, 9, 7, 5, 3, 1].map(
  (n) => ({ n, m: 2 as const, pts: n * 2 }),
);
const FINISHERS_DO: Hit[] = [...DOUBLES, { n: 25, m: 2, pts: 50 }];
const routes = new Map<string, string[] | null>();

/**
 * A checkout route for `rest` with at most `darts` darts (e.g. 100 → ['T20', 'D20']), null when
 * there is none. Fewest darts first, then the usual routes (treble 20 / 19 to set up, a nice double).
 */
export function checkout(rest: number, darts: number, doubleOut: boolean): string[] | null {
  if (rest <= 0 || rest > 180 || darts <= 0) return null;
  const key = `${rest}/${darts}/${doubleOut ? 1 : 0}`;
  if (routes.has(key)) return routes.get(key)!;
  const fins = doubleOut ? FINISHERS_DO : ALL_HITS;
  let found: Hit[] | null = null;
  for (let n = 1; n <= darts && !found; n++) {
    for (const f of fins) {
      const need = rest - f.pts;
      if (n === 1) {
        if (need === 0) found = [f];
      } else if (n === 2) {
        const a = ALL_HITS.find((x) => x.pts === need);
        if (a) found = [a, f];
      } else {
        for (const a of ALL_HITS) {
          const b = ALL_HITS.find((x) => x.pts === need - a.pts);
          if (b) {
            found = [a, b, f];
            break;
          }
        }
      }
      if (found) break;
    }
  }
  const out = found ? found.map(hitLabel) : null;
  routes.set(key, out);
  return out;
}

/** "Three in a bed": three darts in the same field. */
export const inABed = (hits: Hit[]) =>
  hits.length === 3 && hits[0].m > 0 && hits.every((h) => h.n === hits[0].n && h.m === hits[0].m);

// ------------------------------------------------------------------ effects (TV animations)

export const EFFECTS = [
  'oneEighty',
  'checkout',
  'bigFish',
  'bust',
  'bullseye',
  'triple20',
  'bed',
  'ton',
  'bull',
  'triple',
  'double',
  'miss',
] as const;
export type DartsEffect = (typeof EFFECTS)[number];

/** Big moments: the camera zooms in, the crowd goes wild. */
export const BIG: ReadonlySet<DartsEffect> = new Set([
  'oneEighty',
  'checkout',
  'bigFish',
  'bullseye',
  'triple20',
  'bed',
  'ton',
]);

export const REACTION: Record<DartsEffect | 'none', Pose> = {
  oneEighty: 'laughing',
  checkout: 'proud',
  bigFish: 'laughing',
  bust: 'angry',
  bullseye: 'happy',
  triple20: 'happy',
  bed: 'surprised',
  ton: 'proud',
  bull: 'happy',
  triple: 'happy',
  double: 'idle',
  miss: 'sad',
  none: 'idle',
};

// ------------------------------------------------------------------ contract

export interface DartsSettings {
  mode: DartsMode;
  /** rounds of three darts (points hunt), or the most rounds before x01 ends without a finish */
  rounds: number;
  doubleOut: boolean;
  steadiness: Steadiness;
  /** seconds per dart */
  throwTime: number;
  /** the TV calls the scores (speech) */
  caller: boolean;
}

/** A player's line on the scoreboard. */
export interface DartsRow {
  pid: string;
  /** x01: what is left, points hunt: the points */
  score: number;
  darts: number;
  /** points per three darts */
  avg: number;
  /** x01: checked out (in this many darts) */
  out: number | null;
  /** the best turn so far */
  best: number;
  /** the scores of the last turns (newest last, at most 5) */
  turns: number[];
}

/** A dart as it lands: where, what, what it did. */
export interface DartThrow {
  /** counts up with every dart (the TV plays it when it is new) */
  id: number;
  pid: string;
  /** 0–2 in the turn */
  dart: number;
  /** where the player aimed (without sway) and where the dart landed (mm) */
  aim: [number, number];
  at: [number, number];
  hit: Hit;
  /** the score of the turn so far (0 after a bust) */
  turnScore: number;
  /** the row's score after the dart */
  score: number;
  bust: boolean;
  out: boolean;
  effect: DartsEffect | null;
  pose: Pose;
  power: number;
  angle: number;
  /** thrown by the server (time up / offline) */
  auto: boolean;
}

export interface DartsTurn {
  pid: string;
  /** 0-based round */
  round: number;
  /** 0–2 */
  dart: number;
  /** the darts of this turn so far (they stay in the board) */
  hits: DartThrow[];
  /** the row's score at the start of the turn */
  startScore: number;
  /** the sway of this dart: seed, amplitude (mm), when the dart was picked up */
  seed: number;
  amp: number;
  startedAt: number;
  endsAt: number;
  /** x01: a checkout route for the darts left (null: no finish possible) */
  route: string[] | null;
  /** the player's aim right now (mm) */
  aim: [number, number];
}

export type DartsPhase = 'aim' | 'fly' | 'turnEnd' | 'done';

export type DartsHostView =
  | {
      screen: 'intro';
      key: string;
      endsAt: number;
      mode: DartsMode;
      rounds: number;
      doubleOut: boolean;
      order: string[];
    }
  | {
      screen: 'board';
      key: string;
      phase: DartsPhase;
      mode: DartsMode;
      doubleOut: boolean;
      rounds: number;
      round: number;
      order: string[];
      rows: DartsRow[];
      turn: DartsTurn | null;
      /** the last dart (played once when its id is new) */
      last: DartThrow | null;
      /** the darts in the board (the current turn, or the one that just ended) */
      board: DartThrow[];
      caller: boolean;
    };

export type DartsPlayerView =
  | { screen: 'intro'; key: string }
  | {
      screen: 'wait';
      key: string;
      turn: string | null;
      row: DartsRow;
      mode: DartsMode;
      rank: number;
      done: boolean;
    }
  | {
      screen: 'throw';
      key: string;
      /** false while a dart flies (the next one comes in a moment) */
      ready: boolean;
      mode: DartsMode;
      doubleOut: boolean;
      round: number;
      rounds: number;
      dart: number;
      row: DartsRow;
      turnScore: number;
      hits: DartThrow[];
      seed: number;
      amp: number;
      startedAt: number;
      endsAt: number;
      route: string[] | null;
      aim: [number, number];
      last: DartThrow | null;
    };

export type DartsMsg =
  /** the crosshair moved (mm) */
  | { a: 'aim'; x: number; y: number }
  /** the flick: aim (mm), power (1 = just right), angle (degrees off vertical, + = right), at = server time of the flick */
  | { a: 'throw'; x: number; y: number; power: number; angle: number; at: number };

export type DartsHostEvent = { e: 'aim'; pid: string; x: number; y: number };

export type DartsTypes = {
  host: DartsHostView;
  player: DartsPlayerView;
  hostEvent: DartsHostEvent;
  playerMsg: DartsMsg;
};
