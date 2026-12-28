/**
 * Autoscooter (Bumper Cars): the contract between the server, the TV and the phones, and the rules
 * of driving that they share. The server decides every crash; the screens move its cars on to "now"
 * with the same `drive` (Predictor), and a phone does that for its own car with its own thumb.
 *
 * The platform lies around (0, 0), metres, x to the right and y down on the TV (z in 3D). A heading
 * of 0 looks along +x, + turns to the driver's right.
 */
import type { PadMsg, PadState } from '../controller.ts';
import type { Standing } from './common.ts';

export const MAX_PLAYERS = 8;
export const TICK_MS = 33;
export const COUNTDOWN_MS = 3500;
export const EMOTE_CD = 2000;
/** the only button of the pad (bit) */
export const BTN_BOOST = 1;

/** half a car (m): cars are round bumpers */
export const CAR_R = 0.9;
/** a car picks up a chip this close to its middle (m) */
export const CHIP_R = 1.35;
/** a car holds so many chips */
export const MAX_CHARGE = 3;
/** how fast a boost with 0, 1, 2, 3 chips is (m/s) */
export const BOOST_V = [0, 9.5, 13.5, 17];
/** no second boost before this (s) */
export const BOOST_CD = 0.5;
/** the engine: top speed forwards and backwards (m/s), acceleration, brake, rolling out (m/s²) */
export const TOP_V = 5.5;
const BACK_V = 3;
const GAS = 6;
const BRAKE = 10;
const ROLL = 4;
/** what a car loses while it slides: after a boost, or after being hit (m/s²) */
export const SLIDE = 9;
/** how fast it turns with the stick all the way over (rad/s): driving, and while it slides */
export const TURN = 1.9;
const TURN_SLIDE = 0.8;
/** a heavy car: the turning follows the stick at this rate, and a spin fades with it (1/s) */
const YAW = 5;
/** sliding, the wheels bend the way it goes by so much (rad/s) */
const BEND = 0.45;
/** the grip of the tyres: a sideways speed is gone at this rate (1/s) */
const GRIP = 9;
/** a car that was hit slides at least this long (s) */
export const DAZE = 0.35;
/** crashes give back so much of the speed (1: all of it) */
export const BOUNCE = 1;
/** a crash slower than this (m/s) is only a nudge */
export const NUDGE = 1.5;

/** Platform: its radius for few and for many players (m). */
export const radiusFor = (players: number): number => (players <= 4 ? 8.5 : 11);
/** The rings that fall away: the first one after SHRINK_AT, then one every RING_S (s). */
export const SHRINK_AT = 45;
export const RING_S = 9;
export const RINGS = 4;
/** … after blinking for this long (s) */
export const WARN_S = 3;
/** a ring's width, as a share of the whole radius */
export const RING_W = 0.15;
/** a round ends at the latest after this (s): whoever is still up there shares the win */
export const ROUND_S = 90;

/** How many rings have fallen `t` seconds after the start. */
export const ringsGone = (t: number, shrink: boolean): number =>
  !shrink || t < SHRINK_AT ? 0 : Math.min(RINGS, 1 + Math.floor((t - SHRINK_AT) / RING_S));
/** How big the platform is `t` seconds after the start (m). */
export const radiusAt = (r0: number, t: number, shrink: boolean): number =>
  r0 * (1 - RING_W * ringsGone(t, shrink));
/** The next ring blinks: seconds until it falls (null: it lies still). */
export function ringWarning(t: number, shrink: boolean): number | null {
  const gone = ringsGone(t, shrink);
  if (!shrink || gone >= RINGS) return null;
  const left = SHRINK_AT + gone * RING_S - t;
  return left <= WARN_S ? left : null;
}

// ------------------------------------------------------------------ driving

export interface Car {
  x: number;
  y: number;
  /** where the nose points (rad) */
  a: number;
  vx: number;
  vy: number;
  /** how fast it turns right now (rad/s): steered, or spun round by a hit */
  w: number;
  /** chips on board, 0 … MAX_CHARGE */
  charge: number;
  /** slides at least this much longer (s) */
  daze: number;
  /** until the next boost (s) */
  cd: number;
  /** the button is held: a boost starts when it goes down */
  held: boolean;
  alive: boolean;
}

export const newCar = (x: number, y: number, a: number): Car => ({
  x,
  y,
  a,
  vx: 0,
  vy: 0,
  w: 0,
  charge: 0,
  daze: 0,
  cd: 0,
  held: false,
  alive: true,
});

export type Stick = Pick<PadState, 'x' | 'y' | 'b'>;
export const NO_STICK: Stick = { x: 0, y: 0, b: 0 };

export const speedOf = (c: Car): number => Math.hypot(c.vx, c.vy);
/** It slides: faster than the engine can drive it, or just hit. */
export const sliding = (c: Car): boolean => c.daze > 0 || speedOf(c) > TOP_V + 0.3;

const toward = (v: number, to: number, by: number) =>
  v < to ? Math.min(to, v + by) : Math.max(to, v - by);

/**
 * Moves a car on by `dt` seconds (in place). Returns how many chips a boost burned that started now
 * (0: none).
 */
export function drive(c: Car, s: Stick, dt: number): number {
  let fired = 0;
  const down = (s.b & BTN_BOOST) !== 0;
  c.cd = Math.max(0, c.cd - dt);
  if (down && !c.held && c.charge > 0 && c.cd <= 0) {
    fired = c.charge;
    // whatever it did before: now it goes where the nose points
    c.vx = Math.cos(c.a) * BOOST_V[fired];
    c.vy = Math.sin(c.a) * BOOST_V[fired];
    c.charge = 0;
    c.daze = 0;
    c.w = 0;
    c.cd = BOOST_CD;
  }
  c.held = down;
  const slide = sliding(c);
  c.daze = Math.max(0, c.daze - dt);
  const turn = s.x * (slide ? TURN_SLIDE : TURN);
  c.w = turn + (c.w - turn) * Math.exp(-YAW * dt);
  c.a += c.w * dt;
  if (slide) {
    const v = speedOf(c);
    const left = Math.max(0, v - SLIDE * dt);
    const bend = s.x * BEND * dt;
    const [cs, sn] = [Math.cos(bend), Math.sin(bend)];
    const k = v > 0 ? left / v : 0;
    [c.vx, c.vy] = [(c.vx * cs - c.vy * sn) * k, (c.vx * sn + c.vy * cs) * k];
  } else {
    const [fx, fy] = [Math.cos(c.a), Math.sin(c.a)];
    let f = c.vx * fx + c.vy * fy;
    let l = -c.vx * fy + c.vy * fx;
    // (the stick: up is negative)
    const pull = -s.y;
    if (pull > 0.15) f = toward(f, TOP_V * Math.min(1, pull * 1.15), (f < 0 ? BRAKE : GAS) * dt);
    else if (pull < -0.15) f = toward(f, -BACK_V, (f > 0 ? BRAKE : GAS) * dt);
    else f = toward(f, 0, ROLL * dt);
    l *= Math.exp(-GRIP * dt);
    c.vx = f * fx - l * fy;
    c.vy = f * fy + l * fx;
  }
  c.x += c.vx * dt;
  c.y += c.vy * dt;
  return fired;
}

/** `drive` in the server's small steps: the screens get the same way out of it. */
export const STEP = 1 / 120;
export function driveFor(c: Car, s: Stick, dt: number) {
  for (let left = Math.min(dt, 0.5); left > 1e-6; left -= STEP) drive(c, s, Math.min(STEP, left));
}

/**
 * Two cars that touch push each other away: the speed towards each other goes over to the other one.
 * So a car that hits a standing one full on stops, and the other one flies. Returns how hard it was
 * (m/s, 0: they don't touch or move apart already).
 */
export function collide(a: Car, b: Car): number {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  if (d >= 2 * CAR_R) return 0;
  const [nx, ny] = d > 1e-6 ? [dx / d, dy / d] : [1, 0];
  // never inside each other
  const push = (2 * CAR_R - d) / 2;
  a.x -= nx * push;
  a.y -= ny * push;
  b.x += nx * push;
  b.y += ny * push;
  const v = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
  if (v <= 0) return 0;
  const j = ((1 + BOUNCE) / 2) * v;
  // (a graze turns them round)
  const graze = (a.vx - b.vx) * -ny + (a.vy - b.vy) * nx;
  a.vx -= nx * j;
  a.vy -= ny * j;
  b.vx += nx * j;
  b.vy += ny * j;
  if (v > NUDGE) {
    const spin = Math.max(-3, Math.min(3, graze * 0.35));
    for (const c of [a, b]) {
      c.w += spin;
      c.daze = Math.max(c.daze, Math.min(DAZE, v * 0.05));
    }
  }
  return v;
}

// ------------------------------------------------------------------ the wire

/** [x, y, a, vx, vy, w (each ×100), charge, flags, daze, cd (×100), stick x, stick y (×100)] */
export type CarRow = number[];
export const F_ALIVE = 1;
export const F_HELD = 2;

const r100 = (v: number) => Math.round(v * 100);
export const packCar = (c: Car, s: Stick): CarRow => [
  r100(c.x),
  r100(c.y),
  r100(c.a),
  r100(c.vx),
  r100(c.vy),
  r100(c.w),
  c.charge,
  (c.alive ? F_ALIVE : 0) | (c.held ? F_HELD : 0),
  r100(c.daze),
  r100(c.cd),
  r100(s.x),
  r100(s.y),
];
export const unpackCar = (r: CarRow): { car: Car; stick: Stick } => ({
  car: {
    x: r[0] / 100,
    y: r[1] / 100,
    a: r[2] / 100,
    vx: r[3] / 100,
    vy: r[4] / 100,
    w: r[5] / 100,
    charge: r[6],
    alive: (r[7] & F_ALIVE) !== 0,
    held: (r[7] & F_HELD) !== 0,
    daze: r[8] / 100,
    cd: r[9] / 100,
  },
  // (held stays held: nobody else's button is guessed)
  stick: { x: r[10] / 100, y: r[11] / 100, b: r[7] & F_HELD ? BTN_BOOST : 0 },
});

/** [id, x, y] of a chip on the platform (m) */
export type ChipRow = [number, number, number];

export type ChipAmount = 'few' | 'normal' | 'lots';
/** chips on the platform at the same time, for so many cars */
export const chipsFor = (amount: ChipAmount, cars: number): number =>
  Math.max(2, Math.round(cars * { few: 0.6, normal: 1, lots: 1.7 }[amount]) + 1);

export interface ScooterSettings {
  rounds: number;
  chips: ChipAmount;
  shrink: boolean;
}

/** Points for the places of a round, and for everybody one pushes off. */
export const PLACE_PTS = [5, 3, 2, 1];
export const KICK_PTS = 1;
/** who hit a car last within this time (s) pushed it off */
export const BLAME_S = 4;

export interface RoundResult {
  pid: string;
  place: number;
  kicks: number;
  pts: number;
}

/** A round as every screen sees it. */
export interface RoundView {
  round: number;
  rounds: number;
  goAt: number;
  /** the radius at the start (m) */
  r0: number;
  shrink: boolean;
  /** the cars of this round: the order of the tick rows */
  order: string[];
  cars: CarRow[];
  chips: ChipRow[];
  kicks: Record<string, number>;
}

export type ScooterHostView =
  | { screen: 'intro'; key: string; endsAt: number; rounds: number; shrink: boolean }
  | ({ screen: 'play'; key: string } & RoundView)
  | {
      screen: 'break';
      key: string;
      round: number;
      endsAt: number;
      results: RoundResult[];
      totals: Record<string, number>;
      next: 'round' | 'end';
    };

export type ScooterPlayerView =
  | { screen: 'intro'; key: string; shrink: boolean }
  | ({ screen: 'play'; key: string; me: string; color: string } & RoundView)
  | {
      screen: 'break';
      key: string;
      place: number | null;
      kicks: number;
      pts: number;
      total: number;
      rank: number;
      top: Standing[];
      next: 'round' | 'end';
    };

/** Everything that happens goes to the TV and to every phone alike. */
export type ScooterEvent =
  /** `c`: the chips, when one came or went */
  | { e: 'tick'; p: CarRow[]; c?: ChipRow[] }
  | { e: 'boost'; pid: string; n: number }
  | { e: 'hit'; a: string; b: string; x: number; y: number; v: number }
  | { e: 'chip'; pid: string }
  /** over the edge: where and how fast, and whose fault it was */
  | {
      e: 'out';
      pid: string;
      by: string | null;
      x: number;
      y: number;
      vx: number;
      vy: number;
      left: number;
    }
  /** the round is decided (more than one: they share it) */
  | { e: 'won'; pids: string[] };

export type ScooterMsg = PadMsg;

export type ScooterTypes = {
  host: ScooterHostView;
  player: ScooterPlayerView;
  hostEvent: ScooterEvent;
  playerEvent: ScooterEvent;
  playerMsg: ScooterMsg;
};
