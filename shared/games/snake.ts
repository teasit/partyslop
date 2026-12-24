/**
 * Schlangengrube (game id `snake`): everybody steers a snake through one arena at the same
 * time, eats glowing pellets to grow and tries to make the others run their head into their body.
 * Whoever crashes turns into a trail of food and is back after a few seconds as a small snake. The
 * longest snake at the end of the round wins it. Up to 16 players, all on one TV or on their phones.
 *
 * This file is the world maths and the contract – shared by the server, the TV, the phones and the
 * bots. Coordinates are world units with (0, 0) in the middle of the arena (y down, as on screen).
 */
import type { PadMsg } from '../controller.ts';
import type { Standing } from './common.ts';

// ------------------------------------------------------------------ constants

/** one simulation step (20 per second) */
export const TICK_MS = 50;
/** the phones get every n-th tick (bots steer with it, the phone shows length and rank) */
export const PHONE_EVERY = 3;
/** all food and every body go out with every n-th tick (a reconnected TV catches up) */
export const FULL_EVERY = 60;
export const COUNTDOWN_MS = 3000;
/** dead → back in the arena after this long */
export const RESPAWN_MS = 3000;
/** just respawned: can't crash into others (and others not into it) for this long */
export const SPAWN_SAFE_MS = 1500;
/** a phone gone this long: its snake is taken out of the arena until it is back */
export const SLEEP_MS = 8000;

/** world units per second */
export const SPEED = 120;
export const BOOST_SPEED = 240;
/** mass lost per second while boosting (partly dropped behind as food) */
export const BOOST_COST = 8;
/** below this mass the boost doesn't work */
export const BOOST_MIN = 12;
/** radians per second for a thin snake (fat ones turn slower) */
export const TURN = 4.6;
/** the stick has to be pushed this far to steer */
export const DEADZONE = 0.3;
/** pad buttons */
export const BTN_BOOST = 1;

/** the mass of a fresh snake */
export const START_MASS = 10;

/** round points by place (1st, 2nd, …); plus KILL_PTS per kill */
export const PLACE_PTS = [10, 7, 5, 4, 3, 2, 1];
export const KILL_PTS = 2;

export const MAX_PLAYERS = 16;

/** The radius of the arena for n players: roomy for 2, not empty for 16. */
export const arenaRadius = (n: number) =>
  Math.round(380 + 26 * Math.max(2, Math.min(MAX_PLAYERS, n)));

export type ArenaShape = 'round' | 'rect';
/** what the edge of the arena does: a crash, or out at one side and in at the other */
export type Walls = 'death' | 'wrap';
/** seconds of boost before it has to recharge ('inf': as long as you like) */
export type BoostTime = '2' | '3' | '5' | 'inf';
export const BOOST_TIMES: BoostTime[] = ['2', '3', '5', 'inf'];
/** boost seconds of a setting (0: no limit) */
export const boostSeconds = (b: BoostTime) => (b === 'inf' ? 0 : Number(b));

/**
 * The pit: round (radius w = h) or a rectangle (half width w, half height h) – both centred on
 * (0, 0). `wrap`: no deadly wall, a snake that leaves comes back in at the opposite side.
 */
export interface Arena {
  shape: ArenaShape;
  w: number;
  h: number;
  wrap: boolean;
}
/** a rectangular pit is this much wider than high: it fills a TV above the ranking */
export const RECT_ASPECT = 2;

/** The pit for n players: a rectangle has the area of the round one. */
export function makeArena(shape: ArenaShape, n: number, wrap = false): Arena {
  const r = arenaRadius(n);
  if (shape !== 'rect') return { shape: 'round', w: r, h: r, wrap };
  const h = Math.round(r * Math.sqrt(Math.PI / (4 * RECT_ASPECT)));
  return { shape, w: Math.round(h * RECT_ASPECT), h, wrap };
}

/** How far (x, y) is inside the wall (negative: outside). */
export function wallGap(a: Arena, x: number, y: number): number {
  if (a.shape === 'round') return a.w - Math.hypot(x, y);
  return Math.min(a.w - Math.abs(x), a.h - Math.abs(y));
}

/** (x, y) moved inside the wall, at least `margin` away from it. */
export function clampIn(a: Arena, x: number, y: number, margin: number): [number, number] {
  if (a.shape === 'round') {
    const d = Math.hypot(x, y);
    const max = a.w - margin;
    return d > max ? [(x / d) * max, (y / d) * max] : [x, y];
  }
  const mx = a.w - margin,
    my = a.h - margin;
  return [Math.max(-mx, Math.min(mx, x)), Math.max(-my, Math.min(my, y))];
}

/** A random point inside the pit, at most `k` (0…1) of the way from the middle to the wall. */
export function randomIn(a: Arena, rnd: () => number, k: number): [number, number] {
  if (a.shape === 'round') {
    const ang = rnd() * Math.PI * 2;
    const d = Math.sqrt(rnd()) * a.w * k;
    return [Math.cos(ang) * d, Math.sin(ang) * d];
  }
  return [(rnd() * 2 - 1) * a.w * k, (rnd() * 2 - 1) * a.h * k];
}

/**
 * Wrap: a point past the wall comes in at the opposite side (round: through the middle, the way it
 * went out), or null when it is inside.
 */
export function wrapPoint(a: Arena, x: number, y: number): [number, number] | null {
  if (a.shape === 'round') {
    const d = Math.hypot(x, y);
    if (d <= a.w) return null;
    const k = -Math.max(0, 2 * a.w - d) / d;
    return [x * k, y * k];
  }
  let nx = x,
    ny = y;
  if (x > a.w) nx -= 2 * a.w;
  else if (x < -a.w) nx += 2 * a.w;
  if (y > a.h) ny -= 2 * a.h;
  else if (y < -a.h) ny += 2 * a.h;
  return nx === x && ny === y ? null : [nx, ny];
}

/** Two path points further apart than this are a jump through the wall (wrap), not a segment. */
export const JUMP = 60;

/** The length of a path segment: a jump through the wall counts nothing. */
export function segLen(dx: number, dy: number): number {
  const d = Math.hypot(dx, dy);
  return d > JUMP ? 0 : d;
}

/** How long the body of a snake with this mass is (world units along its path). */
export const lengthOf = (mass: number) => 40 + mass * 3.2;

/** How thick a snake with this mass is (diameter). */
export const widthOf = (mass: number) => Math.min(34, 12 + Math.sqrt(Math.max(0, mass)) * 0.85);

/** How fast a snake of this width turns. */
export const turnOf = (width: number) => TURN / (1 + (width - 12) / 22);

/** a pellet this big is drawn with this radius */
export const pelletRadius = (v: number) => 2.5 + Math.sqrt(v) * 1.6;

/** The colours of the natural food; corpse food uses its snake's colour (`FOOD_SNAKE0 + order index`). */
export const FOOD_COLORS = [
  '#ff4f9a',
  '#ffd23f',
  '#3ee0d0',
  '#6fdc4a',
  '#4a8cff',
  '#b36bff',
  '#ff9a3c',
  '#f4f0ff',
];
export const FOOD_SNAKE0 = 16;

export type FoodAmount = 'few' | 'normal' | 'lots';
/** natural food in the arena for n players */
export function foodTarget(amount: FoodAmount, n: number): number {
  const base = 130 + 22 * Math.max(2, Math.min(MAX_PLAYERS, n));
  return Math.round(base * (amount === 'few' ? 0.55 : amount === 'lots' ? 1.7 : 1));
}

/** mulberry32: a small seeded random */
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

/** Angle difference a − b, wrapped to −π … π. */
export function wrapAngle(d: number): number {
  const TAU = Math.PI * 2;
  return ((((d + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
}

/** A head: where it is, where it looks and where its stick points. */
export interface Head {
  x: number;
  y: number;
  angle: number;
  want: number;
}

/**
 * A head `dt` seconds later: it turns towards its stick as fast as a snake of this mass can and
 * moves on. The server's step and the TV's prediction (client/js/common/predict.ts) are this one
 * rule; with an open edge the head comes back in on the other side.
 */
export function moveHead(
  h: Head,
  mass: number,
  boosting: boolean,
  dt: number,
  arena?: Arena,
): Head {
  const angle = turnTo(h.angle, h.want, turnOf(widthOf(mass)) * dt);
  const v = boosting ? BOOST_SPEED : SPEED;
  let x = h.x + Math.cos(angle) * v * dt;
  let y = h.y + Math.sin(angle) * v * dt;
  if (arena?.wrap) [x, y] = wrapPoint(arena, x, y) ?? [x, y];
  return { x, y, angle, want: h.want };
}

/** A heading that turns towards `want` by at most `max` radians. */
export function turnTo(angle: number, want: number, max: number): number {
  return wrapAngle(angle + Math.max(-max, Math.min(max, wrapAngle(want - angle))));
}

// ------------------------------------------------------------------ the wire

/** [x×10, y×10, angle×100, mass, flags, stick×100] per snake, in the round's `order` */
export type SnakeRow = [number, number, number, number, number, number];
export const F_ALIVE = 1;
export const F_BOOST = 2;
/** just respawned: blinking, can't crash */
export const F_SAFE = 4;
/** the phone is gone: the snake is out until it is back */
export const F_ASLEEP = 8;

/** [id, x, y, value, colour] (colour: index in FOOD_COLORS, or FOOD_SNAKE0 + order index) */
export type FoodRow = [number, number, number, number, number];

export interface SnakeTick {
  p: SnakeRow[];
  /** food that appeared since the last tick */
  fa: FoodRow[];
  /** ids of food that was eaten or went away since the last tick */
  fr: number[];
  /** every FULL_EVERY ticks: all food, and every body as [x, y, x, y, …] (rounded), head first */
  full?: { food: FoodRow[]; bodies: number[][] };
}

/** What a phone gets every PHONE_EVERY ticks: itself and what is around it (bots steer with it). */
export interface PhoneTick {
  /** own head: [x, y, angle, width] (null: dead or asleep) */
  me: [number, number, number, number] | null;
  mass: number;
  /** place by mass right now (1 = longest) */
  rank: number;
  /** others' body points within NEAR of the head: [x, y, radius, …] */
  near: number[];
  /** the closest food: [x, y, value, …] */
  food: number[];
  /** the pit */
  arena: Arena;
  /** boost left: 0…1 (null: no limit) */
  fuel: number | null;
  /** emptied: recharging, no boost until it is full again */
  cool: boolean;
}
/** how far a phone tick looks */
export const NEAR = 360;

export interface SnakeSettings {
  rounds: number;
  /** seconds per round */
  roundTime: number;
  food: FoodAmount;
  /** a head slides over its own body; off: running into yourself is a crash too */
  passthrough: boolean;
  shape: ArenaShape;
  walls: Walls;
  boost: BoostTime;
}

/** The rules on the intro screens: i18n keys under `snake.intro` and their params. */
export function introRules(o: {
  passthrough: boolean;
  walls: Walls;
  boost: number;
}): [string, Record<string, number>][] {
  return [
    o.boost ? ['rule1timed', { n: o.boost }] : ['rule1', {}],
    ['rule2', {}],
    [`rule3${o.passthrough ? '' : 'self'}${o.walls === 'wrap' ? 'wrap' : ''}`, {}],
    ['rule4', {}],
  ];
}

export interface RoundResult {
  pid: string;
  place: number;
  /** mass at the end of the round */
  mass: number;
  /** the biggest it got this round */
  peak: number;
  kills: number;
  deaths: number;
  pts: number;
}

export type SnakeHostView =
  | {
      screen: 'intro';
      key: string;
      endsAt: number;
      rounds: number;
      /** the setting: off, the rules say that your own body is deadly too */
      passthrough: boolean;
      walls: Walls;
      /** boost seconds (0: no limit) */
      boost: number;
    }
  | {
      screen: 'play';
      key: string;
      round: number;
      rounds: number;
      goAt: number;
      endsAt: number;
      arena: Arena;
      /** the snakes of this round: the order of the tick rows */
      order: string[];
      /** all food when the view was made */
      food: FoodRow[];
      kills: Record<string, number>;
      scores: Record<string, number>;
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
    };

export type SnakePlayerView =
  | { screen: 'intro'; key: string; passthrough: boolean; walls: Walls; boost: number }
  | {
      screen: 'play';
      key: string;
      me: string;
      round: number;
      rounds: number;
      goAt: number;
      endsAt: number;
      color: string;
      /** for the pit on the phone; the food comes with the first tick */
      arena: Arena;
      /** the snakes of this round: the order of the tick rows */
      order: string[];
    }
  | {
      screen: 'break';
      key: string;
      place: number | null;
      pts: number;
      total: number;
      rank: number;
      /** the best of the standings */
      top: Standing[];
      next: 'round' | 'end';
    };

/** `view`: this phone shows the pit itself (or no longer) – it gets the TV's ticks then */
export type SnakeMsg = PadMsg | { a: 'view'; on: boolean };

/** into another body, the wall, head to head, or (passthrough off) into its own body */
export type OutHow = 'snake' | 'wall' | 'head' | 'self';

export type SnakeHostEvent =
  | ({ e: 'tick' } & SnakeTick)
  | { e: 'out'; pid: string; by: string | null; how: OutHow; mass: number; x: number; y: number }
  | { e: 'spawn'; pid: string };

export type SnakePlayerEvent =
  | ({ e: 'tick' } & PhoneTick)
  | { e: 'out'; by: string | null; how: OutHow; mass: number; backAt: number }
  | { e: 'kill'; pid: string; mass: number }
  /** the TV's tick and somebody's crash, for phones that show the pit (`view`) */
  | ({ e: 'pit' } & SnakeTick)
  | { e: 'crash'; pid: string; mass: number; x: number; y: number }
  | { e: 'spawn' };

export type SnakeTypes = {
  host: SnakeHostView;
  player: SnakePlayerView;
  hostEvent: SnakeHostEvent;
  playerEvent: SnakePlayerEvent;
  playerMsg: SnakeMsg;
};
