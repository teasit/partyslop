/**
 * Darts – the board (real sizes in millimetres), scoring (x01 with bust and double out, or a
 * points hunt), checkout routes, the throw's errors and the contract of the game.
 *
 * The throw: the phone is the dart. The player taps the field to go for, holds the phone like a
 * dart and throws it, letting go of the button at the moment of the throw; the motion sensors
 * measure the throw (shared/darts-throw.ts). The server turns target + the throw's errors + scatter
 * into the point where the dart lands and keeps the score; the TV shows the flight.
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
  if (n === 25) return m === 2 ? [0, 0] : [0, (R_BULL50 + R_BULL25) / 2];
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

// ------------------------------------------------------------------ the throw

/**
 * What the phone measured about a throw (shared/darts-throw.ts), or the swipe of a phone without
 * sensors. A perfect throw is power 1, timing 0, side 0.
 */
export interface ThrowInput {
  /** peak speed of the throwing arm / the ideal speed (1 = just right) */
  power: number;
  /** ms between the fastest moment of the throw and letting go (+ = late) */
  timing: number;
  /** degrees the phone turned left/right during the throw (+ = right) */
  side: number;
  /** how much the hand shook while it was held still before the throw (0 = rock steady, 1 = shaky) */
  shake: number;
  /** thrown by swiping (no motion sensors) */
  swipe: boolean;
}

/** The scatter of every dart (mm, standard deviation) per difficulty – even a perfect throw is not exact. */
export const SCATTER = { easy: 6, normal: 9, hard: 12 } as const;
export type Difficulty = keyof typeof SCATTER;

/** letting go up to this many ms before/after the fastest moment costs nothing */
export const TIMING_OK = 25;
/** ±this much power costs nothing */
export const POWER_OK = 0.06;
/** ±this many degrees sideways cost nothing */
export const SIDE_OK = 0.5;

const dead = (v: number, d: number) => Math.sign(v) * Math.max(0, Math.abs(v) - d);
const lim = (v: number, l: number) => Math.max(-l, Math.min(l, v));

/**
 * How far (mm) the throw moves the dart off the target, like real darts: letting go late pulls it
 * down, early sends it up; too much power high, too little low; turning the arm sideways drifts.
 */
export function throwError(t: ThrowInput): [number, number] {
  const dy = -dead(t.timing, TIMING_OK) * 0.9 + dead(t.power - 1, POWER_OK) * 80;
  const dx = dead(t.side, SIDE_OK) * 9;
  return [lim(dx, 300), lim(dy, 300)];
}

/** The scatter (mm) of this throw: the difficulty, more with a shaky hand or a swipe. */
export const scatterOf = (d: Difficulty, t: ThrowInput) =>
  (SCATTER[d] ?? SCATTER.normal) * (1 + Math.min(1, Math.max(0, t.shake)) * 0.6) +
  (t.swipe ? 3 : 0);

/** Where the dart lands: target + the throw's error + scatter (`noise`: two standard normals). */
export function landing(
  target: [number, number],
  t: ThrowInput,
  d: Difficulty,
  noise: [number, number] = [0, 0],
): [number, number] {
  const [ex, ey] = throwError(t);
  const s = scatterOf(d, t);
  return [target[0] + ex + noise[0] * s, target[1] + ey + noise[1] * s];
}

/** What the phone tells the player about the throw. */
export function feedbackOf(t: ThrowInput) {
  const d = t.power - 1;
  return {
    power: (Math.abs(d) <= POWER_OK
      ? 'perfect'
      : d < -0.15
        ? 'weak'
        : d > 0.15
          ? 'strong'
          : d < 0
            ? 'soft'
            : 'hard') as 'perfect' | 'weak' | 'soft' | 'hard' | 'strong',
    timing: (t.swipe
      ? 'none'
      : t.timing < -TIMING_OK
        ? 'early'
        : t.timing > TIMING_OK
          ? 'late'
          : 'good') as 'none' | 'early' | 'good' | 'late',
    side: (t.side < -2 ? 'left' : t.side > 2 ? 'right' : 'straight') as
      | 'left'
      | 'straight'
      | 'right',
    shaky: !t.swipe && t.shake > 0.6,
  };
}

/** Snaps a tap on the board to the middle of that field (the target); null off the board. */
export function targetAt(x: number, y: number): [number, number] | null {
  const h = hitAt(x, y);
  return h.m ? fieldCentre(h.n, h.m) : null;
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
  difficulty: Difficulty;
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
  /** the target (the middle of a field) and where the dart landed (mm) */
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
  /** what the phone measured */
  input: ThrowInput;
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
  /** when this dart was picked up */
  startedAt: number;
  endsAt: number;
  /** x01: a checkout route for the darts left (null: no finish possible) */
  route: string[] | null;
  /** the field the player goes for (its middle, mm) */
  aim: [number, number];
  /** the phone is held still: the throw can start */
  steady: boolean;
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
      startedAt: number;
      endsAt: number;
      route: string[] | null;
      aim: [number, number];
      last: DartThrow | null;
    };

export type DartsMsg =
  /** the player picked another field to go for (mm, snapped to its middle) */
  | { a: 'aim'; x: number; y: number }
  /** the button is pressed (hold), the phone is still (steady on/off), let go without a throw (cancel) */
  | { a: 'grip'; state: 'hold' | 'steady' | 'cancel' }
  /** the throw: the target (mm) and what the phone measured */
  | ({ a: 'throw'; x: number; y: number } & ThrowInput);

export type DartsHostEvent =
  | { e: 'aim'; pid: string; x: number; y: number }
  | { e: 'grip'; pid: string; state: 'hold' | 'steady' | 'cancel' };

export type DartsTypes = {
  host: DartsHostView;
  player: DartsPlayerView;
  hostEvent: DartsHostEvent;
  playerMsg: DartsMsg;
};
