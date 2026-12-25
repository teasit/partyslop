/**
 * Halbe-Halbe: a piece of food on a board, one straight cut, and whoever is nearest to 50 : 50 wins.
 * Everything is measured on the board: 0 … 100 in both directions, y down.
 */
import type { IntroView } from './common.ts';
import { clamp, unit, type Pt } from '../kit/geom.ts';
import { foodShape, type Food, type FoodShape } from './halbe-foods.ts';

export type { Pt };

export const BOARD = 100;
export const MAX_PLAYERS = 4;
/** so many share a knife: each holds one end of the cut */
export const PER_CREW = 2;

/** The two points the cut runs through – the knife goes on beyond them, right across the board. */
export type Ends = [Pt, Pt];
/** One end that moves: which one, and where to. */
export type EndMove = [i: number, x: number, y: number];

/** below the food: nobody gets a cut for doing nothing */
export const START: Ends = [
  { x: 10, y: 93 },
  { x: 90, y: 93 },
];
/** the ends stay this far apart, so that there is always a direction to cut in */
export const MIN_GAP = 10;

/** A perfect 50 : 50 is worth `full`; every percent off costs `perPercent`; the nearest crew gets `closest` more. */
export const POINTS = { full: 100, perPercent: 10, closest: 50 };
/** at most this far off (percent): as good as it gets */
export const PERFECT = 0.2;

/** The cuts are shown one after the other, the best one last (ms). */
export const REVEAL_FIRST = 500;
export const REVEAL_STEP = 1300;
/** when the knife is through, after its turn began */
export const KNIFE_MS = 420;
/** when the result of the cut with this turn is seen */
export const shownAt = (turn: number) => REVEAL_FIRST + turn * REVEAL_STEP + KNIFE_MS;

// ------------------------------------------------------------------ the rules

const onBoard = (x: number, y: number): Pt => ({ x: clamp(x, 0, BOARD), y: clamp(y, 0, BOARD) });

/** (x, y) on the board, but not too near to the other end. */
export function placeEnd(x: number, y: number, other: Pt): Pt {
  const p = onBoard(x, y);
  const [dx, dy] = [p.x - other.x, p.y - other.y];
  if (Math.hypot(dx, dy) >= MIN_GAP) return p;
  const away = (ux: number, uy: number): Pt => ({
    x: other.x + ux * MIN_GAP,
    y: other.y + uy * MIN_GAP,
  });
  const q = away(...unit(dx, dy));
  if (onBoard(q.x, q.y).x === q.x && onBoard(q.x, q.y).y === q.y && (dx || dy)) return q;
  // no room there (or right on top of it): towards the middle of the board
  const [ux, uy] = unit(BOARD / 2 - other.x, BOARD / 2 - other.y);
  return ux || uy ? away(ux, uy) : away(1, 0);
}

/** The ends after a move; two that move at once don't push each other from where they were before. */
export function moveEnds(ends: Ends, moves: readonly EndMove[]): Ends {
  const out: Ends = [ends[0], ends[1]];
  const both = moves.length > 1;
  moves.forEach(([i, x, y], k) => {
    out[i] = both && k === 0 ? onBoard(x, y) : placeEnd(x, y, out[1 - i]);
  });
  return out;
}

/**
 * The line of a cut: what lies at n · p < c is the first piece – the left one, or the upper one when
 * the cut lies flat.
 */
export interface Blade {
  nx: number;
  ny: number;
  c: number;
}

export function bladeOf([a, b]: Ends): Blade {
  let [nx, ny] = unit(b.y - a.y, a.x - b.x);
  if (Math.abs(nx) >= Math.abs(ny) ? nx < 0 : ny < 0) [nx, ny] = [-nx, -ny];
  return { nx, ny, c: nx * a.x + ny * a.y };
}

/** The part of a polygon that belongs to the first piece (`side` −1) or to the second (1). */
export function clip(poly: readonly Pt[], { nx, ny, c }: Blade, side: 1 | -1): Pt[] {
  const out: Pt[] = [];
  const over = (p: Pt) => (nx * p.x + ny * p.y - c) * side;
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length];
    const [dp, dq] = [over(p), over(q)];
    if (dp >= 0) out.push(p);
    if (dp >= 0 !== dq >= 0) {
      const k = dp / (dp - dq);
      out.push({ x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k });
    }
  });
  return out;
}

export function areaOf(poly: readonly Pt[]): number {
  let sum = 0;
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length];
    sum += p.x * q.y - q.x * p.y;
  });
  return Math.abs(sum) / 2;
}

/** How much of the food is in the first piece (0 … 1, exact). Holes don't count. */
export function shareOf(shape: Pick<FoodShape, 'outline' | 'holes'>, blade: Blade): number {
  const part = (cut: (poly: readonly Pt[]) => readonly Pt[]) =>
    shape.holes.reduce((sum, h) => sum - areaOf(cut(h)), areaOf(cut(shape.outline)));
  return part((p) => clip(p, blade, -1)) / part((p) => p);
}

/** Percent of the first piece, to one decimal – what everybody sees is what counts. */
export const percentOf = (share: number) => Math.round(share * 1000) / 10;

/** How far a cut is from 50 : 50 (percent, one decimal). */
export const offBy = (percent: number) => Math.round(Math.abs(percent - 50) * 10) / 10;

export const pointsOf = (off: number) =>
  Math.max(0, Math.round(POINTS.full - off * POINTS.perPercent));

export const cutFood = (food: Food, ends: Ends) =>
  percentOf(shareOf(foodShape(food), bladeOf(ends)));

// --------------------------------------------------------------- the contract

export interface HalbeSettings {
  rounds: number;
  cutTime: number;
}

export interface Crew {
  /** the team's name; null: a player alone */
  name: string | null;
  color: string;
  members: string[];
  /** points in the whole game */
  score: number;
}

/** A crew while everybody aims. */
export interface CrewRow extends Crew {
  /** who locked in */
  done: string[];
}

/** A crew's cut. */
export interface CutRow extends Crew {
  ends: Ends;
  /** the first piece (percent); null: the knife missed the food */
  percent: number | null;
  points: number;
  /** nearest to 50 : 50 of several crews (points included) */
  best: boolean;
  /** when it is shown: 0 first */
  turn: number;
}

/** What only a crew itself sees while it aims. */
export interface MyKnife {
  /** my crew's place in `crews` */
  crew: number;
  ends: Ends;
  /** who holds which end */
  held: [string | null, string | null];
  /** … and which ones I do: both when I'm alone, none when I came back in the middle of a round */
  mine: number[];
  locked: [boolean, boolean];
}

type Intro = IntroView & {
  rounds: number;
  cutTime: number;
  /** some crew has two players */
  pairs: boolean;
  /** somebody holds both ends */
  singles: boolean;
  /** a crew without opponents */
  alone: boolean;
};

interface Aim {
  screen: 'aim';
  key: string;
  round: number;
  rounds: number;
  food: Food;
  endsAt: number;
  crews: CrewRow[];
}

interface Result {
  screen: 'result';
  key: string;
  round: number;
  rounds: number;
  food: Food;
  crews: CutRow[];
  last: boolean;
  /** a crew without opponents: the best result so far (0: none yet); null: there are opponents */
  record: number | null;
}

export type HalbeHostView = (Intro & { endsAt: number }) | Aim | (Result & { endsAt: number });
/** `my`: null for the audience */
export type HalbePlayerView = Intro | (Aim & { my: MyKnife | null }) | Result;

/** `round`: a move meant for the food before doesn't count for this one. `lock`: this is it. */
export interface HalbeMsg {
  a: 'aim' | 'lock';
  round: number;
  moves: EndMove[];
}

export type HalbeTypes = {
  host: HalbeHostView;
  player: HalbePlayerView;
  audience: HalbePlayerView;
  hostEvent: { e: 'locked'; pid: string };
  /** my partner moves their end */
  playerEvent: { e: 'ends'; moves: EndMove[] };
  playerMsg: HalbeMsg;
};
