/**
 * Kanu-Cup: teams paddle canoes down a short river; each team has its own buoyed lane that ends in
 * a log boom with a narrow gate. Every phone is a paddle: a stroke on the left turns the bow to the
 * right, so a crew (or one paddler alone) has to alternate sides to go straight.
 *
 * Shared by the server (physics, authoritative) and the TV (drawing the same course):
 *
 * - course coordinates: `x` metres to the right of the river's centre line at the start, `y`
 *   metres downstream from the start line; the heading `h` (radians) is 0 straight downstream and
 *   grows to the right
 * - the course is built from a seed (`buildCourse`), so the TV draws exactly what the server
 *   simulates
 * - `StrokeDetector` turns the phone's gravity vector into paddle strokes (kept here so the tests
 *   can run it without a browser)
 */

export const TICK_MS = 50;
/** the gate in the log boom at the finish (m) */
export const GATE_W = 3;
/** one lane per boat (m) */
export const LANE_W = 8;
/** extra water between the outer lanes and the banks (m) */
export const BANK_GAP = 2.5;
/** the finish basin behind the boom (m) */
export const BASIN = 30;
/** the last metres before the boom are straight */
const STRAIGHT_END = 30;
const STRAIGHT_START = 12;
export const MAX_CREW = 8;
export const MAX_BOATS = 4;
/** a player can't paddle faster than this (ms between two strokes) */
export const STROKE_GAP_MS = 280;

// ------------------------------------------------------------------ boats

/** Length of a canoe for a crew (m): a single kayak up to a dragon boat. */
export const boatLen = (crew: number) => 2.6 + 0.85 * Math.max(1, Math.min(MAX_CREW, crew));
/** Width of a canoe (m). */
export const boatWidth = (crew: number) => (crew <= 1 ? 0.75 : crew <= 3 ? 0.95 : 1.25);

/** Seats in a boat: [forward from the middle (m), to the right (m)], front first. */
export function seats(crew: number): [number, number][] {
  const n = Math.max(1, Math.min(MAX_CREW, crew));
  if (n === 1) return [[0, 0]];
  const L = boatLen(n);
  const two = n >= 4;
  const rows = two ? Math.ceil(n / 2) : n;
  const span = L - 2.2;
  const out: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const r = two ? Math.floor(i / 2) : i;
    const fwd = rows === 1 ? 0 : span / 2 - (r * span) / (rows - 1);
    const side = two ? (i % 2 ? 0.3 : -0.3) : 0;
    out.push([Math.round(fwd * 100) / 100, side]);
  }
  return out;
}

// ------------------------------------------------------------------ physics

/** forward speed added per stroke of a solo paddler (m/s); a crew shares it */
export const STROKE_PUSH = 1.15;
/** turning speed added per stroke (rad/s); a stroke on the left turns to the right */
export const STROKE_TURN = 0.42;
/** speed lost per second (fraction) */
export const DRAG = 0.55;
export const TURN_DRAG = 2.2;
/** going sideways is braked much harder than going forward */
export const SIDE_DRAG = 3.5;
export const MAX_SPEED = 7;

export interface Boat {
  x: number;
  y: number;
  h: number;
  /** forward speed (m/s, along h) */
  v: number;
  /** sideways drift (m/s, to the right of h) */
  side: number;
  /** turning speed (rad/s) */
  w: number;
}

/**
 * One paddle stroke. `side`: -1 left, 1 right; `power` 0.5 … 1.2; `crew` the paddlers in the boat
 * (every stroke moves the boat by 1/crew of a solo stroke, so a big crew isn't faster by numbers –
 * only by rhythm).
 */
export function stroke(b: Boat, side: -1 | 1, power: number, crew: number) {
  const k = Math.max(0.5, Math.min(1.2, power)) / Math.max(1, crew);
  b.v = Math.min(MAX_SPEED, b.v + STROKE_PUSH * k);
  b.w -= side * STROKE_TURN * k;
}

/** Moves a boat freely for dt seconds (no walls). */
export function drift(b: Boat, dt: number, drag = DRAG) {
  b.h += b.w * dt;
  b.x += (Math.sin(b.h) * b.v + Math.cos(b.h) * b.side) * dt;
  b.y += (Math.cos(b.h) * b.v - Math.sin(b.h) * b.side) * dt;
  b.v *= Math.exp(-drag * dt);
  b.side *= Math.exp(-SIDE_DRAG * dt);
  b.w *= Math.exp(-TURN_DRAG * dt);
  if (Math.abs(b.v) < 0.01) b.v = 0;
}

// ------------------------------------------------------------------ course

/** A small, fast, seeded random generator (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Course {
  seed: number;
  /** from the start line to the boom (m) */
  length: number;
  lanes: number;
  /** the gate's offset from the middle of every lane (m, to the right) – the same for all */
  gate: number;
  /** waves of the centre line: [amplitude, wavelength, phase] */
  waves: [number, number, number][];
  /** decoration: [y, side -1/1, distance from the bank, kind, variant] */
  props: [number, number, number, number, number][];
}

/** Builds a course; the same seed, length and lanes give the same course everywhere. */
export function buildCourse(seed: number, length: number, lanes: number): Course {
  const r = rng(seed);
  const n = Math.max(1, Math.min(MAX_BOATS, lanes));
  const waves: [number, number, number][] = [
    [3 + r() * 4, 90 + r() * 60, r() * Math.PI * 2],
    [1 + r() * 2, 40 + r() * 25, r() * Math.PI * 2],
  ];
  const maxGate = LANE_W / 2 - GATE_W / 2 - 0.6;
  const gate = Math.round((r() * 2 - 1) * maxGate * 10) / 10;
  const props: Course['props'] = [];
  for (let y = -40; y < length + BASIN + 40; y += 2.5 + r() * 3) {
    for (const s of [-1, 1]) {
      if (r() < 0.35) continue;
      props.push([
        Math.round(y * 10) / 10,
        s,
        Math.round((1 + r() * 26) * 10) / 10,
        Math.floor(r() * 10),
        Math.floor(r() * 3),
      ]);
    }
  }
  return { seed, length, lanes: n, gate, waves, props };
}

/** 0 at the start and in the last metres before the boom, 1 in between (smooth). */
function bendWeight(c: Course, y: number) {
  const s = Math.min(1, Math.max(0, y / STRAIGHT_START));
  const e = Math.min(1, Math.max(0, (c.length - STRAIGHT_END - y) / STRAIGHT_END));
  const k = Math.min(s, e);
  return k * k * (3 - 2 * k);
}

/** The river's centre line at y (m to the right). */
export function centreX(c: Course, y: number): number {
  const k = bendWeight(c, y);
  if (!k) return 0;
  let x = 0;
  for (const [a, len, ph] of c.waves)
    x += a * (Math.sin((y / len) * Math.PI * 2 + ph) - Math.sin(ph));
  return x * k;
}

/** The direction of the river at y (radians, like a heading). */
export function riverHeading(c: Course, y: number): number {
  return Math.atan2(centreX(c, y + 0.5) - centreX(c, y - 0.5), 1);
}

/** The middle of a lane at y (course x). */
export function laneX(c: Course, lane: number, y: number): number {
  return centreX(c, y) + (lane - (c.lanes - 1) / 2) * LANE_W;
}

/** Half the width of the river (m). */
export const riverHalf = (c: Course) => (c.lanes * LANE_W) / 2 + BANK_GAP;

/** The gate's middle (course x) of a lane. */
export const gateX = (c: Course, lane: number) => laneX(c, lane, c.length) + c.gate;

// ------------------------------------------------------------------ one boat on the course

export interface BoatState extends Boat {
  lane: number;
  crew: number;
  /** ms after the start when the bow went through the gate (null: still racing) */
  finished: number | null;
  /** bumps into the lane buoys / the boom */
  buoyHits: number;
  boomHits: number;
  /** ms until the next bump counts (one long scrape is one bump) */
  bumpCool: number;
}

export type BumpKind = 'buoy' | 'boom' | 'bank';

/**
 * Moves a boat for dt seconds on the course: the lane buoys push it back, the log boom stops it
 * unless the bow is in the gate. Returns what happened (a bump, the finish).
 */
export function stepBoat(
  c: Course,
  b: BoatState,
  dt: number,
  t: number,
): { bump?: BumpKind; finished?: boolean } {
  const out: { bump?: BumpKind; finished?: boolean } = {};
  const done = b.finished !== null;
  const prevBow = b.y + Math.cos(b.h) * (boatLen(b.crew) / 2);
  drift(b, dt, done ? DRAG * 2.5 : DRAG);
  b.bumpCool = Math.max(0, b.bumpCool - dt * 1000);
  const half = boatLen(b.crew) / 2;
  const wid = boatWidth(b.crew) / 2;
  const bowX = b.x + Math.sin(b.h) * half;
  const bowY = b.y + Math.cos(b.h) * half;
  const bump = (kind: BumpKind) => {
    if (b.bumpCool > 0) return;
    b.bumpCool = 600;
    out.bump = kind;
    if (kind === 'boom') b.boomHits++;
    else if (kind === 'buoy') b.buoyHits++;
  };

  // the boom across the lane at the finish: only the gate lets the bow through
  if (!done && prevBow <= c.length && bowY > c.length) {
    const g = gateX(c, b.lane);
    if (Math.abs(bowX - g) <= GATE_W / 2 - wid * 0.6) {
      b.finished = Math.round(t);
      out.finished = true;
    } else {
      // bounced back: the bow stays in front of the boom
      b.y -= bowY - c.length + 0.05;
      b.v = -Math.abs(b.v) * 0.35;
      b.w += (bowX > g ? 1 : -1) * 0.25;
      bump('boom');
    }
  }

  // the lane: buoys left and right (in the basin behind the boom only the banks count)
  const inBasin = b.y > c.length;
  const mid = inBasin ? centreX(c, b.y) : laneX(c, b.lane, b.y);
  const lim = (inBasin ? riverHalf(c) - 0.5 : LANE_W / 2 - 0.35) - wid;
  const u = b.x - mid;
  if (Math.abs(u) > lim) {
    const s = Math.sign(u);
    b.x = mid + s * lim;
    // the sideways part of the motion is lost, a bit of the speed too, and the bow turns away
    const rh = riverHeading(c, b.y);
    const into = Math.sin(b.h - rh) * s;
    if (into > 0) {
      b.v *= 0.9;
      b.w -= s * 0.6 * into;
    }
    if (b.side * s > 0) b.side = 0;
    bump(inBasin ? 'bank' : 'buoy');
  }
  // never back over the start line
  if (b.y < -half) {
    b.y = -half;
    if (b.v < 0) b.v = 0;
  }
  // the end of the basin
  const end = c.length + BASIN - half;
  if (b.y > end) {
    b.y = end;
    b.v = Math.min(b.v, 0);
  }
  return out;
}

/** Metres to go (to the gate), at least 0. */
export function toGo(
  c: Course,
  b: { y: number; crew: number; h: number; finished: number | null },
) {
  if (b.finished !== null) return 0;
  return Math.max(0, c.length - (b.y + Math.cos(b.h) * (boatLen(b.crew) / 2)));
}

// ------------------------------------------------------------------ the paddle on the phone

export type Vec3 = [number, number, number];

export interface Calibration {
  /** gravity on the phone (unit vectors): held in front of the chest, and at a stroke left/right */
  mid: Vec3;
  left: Vec3;
  right: Vec3;
}

const norm = (v: Vec3): Vec3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** The angle between two directions (degrees). */
export function angleDeg(a: Vec3, b: Vec3): number {
  const c = dot(norm(a), norm(b));
  return (Math.acos(Math.max(-1, Math.min(1, c))) * 180) / Math.PI;
}

/** Left and right must differ from the middle by this much (degrees). */
export const MIN_CALIB_DEG = 18;

/** How far along the way from the middle to the left / right pose a gravity vector is (0 … ~1.5). */
export function leanOf(cal: Calibration, g: Vec3): { l: number; r: number; lean: number } {
  const n = norm(g);
  const mid = norm(cal.mid);
  const along = (to: Vec3) => {
    const d = sub(norm(to), mid);
    const len2 = dot(d, d) || 1;
    return dot(sub(n, mid), d) / len2;
  };
  const l = along(cal.left);
  const r = along(cal.right);
  const lean = Math.max(-1.5, Math.min(1.5, r - l));
  return { l, r, lean: Math.round(lean * 100) / 100 };
}

/** how fast the stroke detection follows the gravity vector (0 … 1, higher = faster) */
export const STROKE_ALPHA = 0.35;

/** a stroke starts when the phone is this far on the way to a side pose … */
export const ENTER = 0.6;
/** … and the next stroke on that side needs it back below this */
export const LEAVE = 0.3;
/**
 * Changing sides soon after a stroke needs a fuller tilt: coming back fast, the phone swings past
 * the middle (0.7 in the recordings; real strokes reach 1.0 and more).
 */
export const ENTER_SWITCH = 0.85;
/** for this long after a stroke the other side needs ENTER_SWITCH (ms), then ENTER is enough */
export const SWITCH_MS = 1000;

/**
 * Paddle strokes from the gravity vector: going over to a side (60 % of the way to the calibrated
 * pose) is one stroke on that side; the phone must come back (below 30 %) before that side counts
 * again. Within SWITCH_MS after a stroke the other side needs 85 %, so swinging back too far isn't
 * a stroke there. Gravity is smoothed, so shaking doesn't paddle.
 */
export class StrokeDetector {
  cal: Calibration;
  g: Vec3 | null = null;
  zone: -1 | 0 | 1 = 0;
  lastAt = -Infinity;
  /** the side of the last stroke */
  lastSide: -1 | 0 | 1 = 0;
  lean = 0;
  /** smoothing of the gravity vector (0 … 1, higher = faster) */
  alpha: number;

  constructor(cal: Calibration, alpha = STROKE_ALPHA) {
    this.cal = cal;
    this.alpha = alpha;
  }

  /** A new sample (ms, gravity incl. hand acceleration); returns a stroke side or 0. */
  push(t: number, raw: Vec3): -1 | 0 | 1 {
    const a = this.alpha;
    this.g = this.g
      ? [
          this.g[0] + (raw[0] - this.g[0]) * a,
          this.g[1] + (raw[1] - this.g[1]) * a,
          this.g[2] + (raw[2] - this.g[2]) * a,
        ]
      : raw;
    const { l, r, lean } = leanOf(this.cal, this.g);
    this.lean = lean;
    if (this.zone === -1 && l < LEAVE) this.zone = 0;
    if (this.zone === 1 && r < LEAVE) this.zone = 0;
    let side: -1 | 0 | 1 = 0;
    const enter = (s: -1 | 1) =>
      this.lastSide === -s && t - this.lastAt < SWITCH_MS ? ENTER_SWITCH : ENTER;
    if (l >= enter(-1) && l > r && this.zone !== -1) side = -1;
    else if (r >= enter(1) && r > l && this.zone !== 1) side = 1;
    if (!side) return 0;
    this.zone = side;
    if (t - this.lastAt < STROKE_GAP_MS) return 0;
    this.lastAt = t;
    this.lastSide = side;
    return side;
  }
}

/** how long the phone must be held still for a pose (ms) */
const HOLD_MS = 900;
/** still: the gravity direction moves less than this (degrees) within the hold time */
const STILL_DEG = 6;

/**
 * Captures one pose: waits until the phone is held still for a moment (and, for the sides, far
 * enough from the other poses). `progress` 0 … 1 fills a ring; `far` false: tilt further.
 */
export class PoseCatcher {
  buf: { t: number; g: Vec3 }[] = [];
  away: Vec3[];
  constructor(away: Vec3[]) {
    this.away = away;
  }

  push(t: number, g: Vec3): { progress: number; far: boolean; pose: Vec3 | null } {
    this.buf.push({ t, g });
    // the oldest sample stays until the next one is old enough too: the buffer spans the hold time
    while (this.buf.length > 1 && t - this.buf[1].t >= HOLD_MS) this.buf.shift();
    const first = this.buf[0];
    const span = t - first.t;
    const mean: Vec3 = [0, 0, 0];
    for (const s of this.buf) for (let i = 0; i < 3; i++) mean[i] += s.g[i] / this.buf.length;
    const far = this.away.every((a) => angleDeg(a, mean) >= MIN_CALIB_DEG);
    // the still part from the end backwards
    let stillFrom = t;
    for (let i = this.buf.length - 1; i >= 0; i--) {
      if (angleDeg(this.buf[i].g, g) > STILL_DEG) break;
      stillFrom = this.buf[i].t;
    }
    const progress = far ? Math.min(1, (t - stillFrom) / HOLD_MS) : 0;
    return { progress, far, pose: progress >= 1 && span >= HOLD_MS * 0.8 ? mean : null };
  }
}

// ------------------------------------------------------------------ views

export interface KanuSettings {
  races: number;
  length: number;
  timeLimit: number;
  /** training mode: one tester paddles as told, the phone records its raw sensor data */
  training: boolean;
}

// ------------------------------------------------------------------ training mode

/** What the tester is asked to do, in this order: only left, only right, taking turns. */
export const KANU_TESTS = ['left', 'right', 'alternate'] as const;
export type KanuTest = (typeof KANU_TESTS)[number];

/** Where the boat lies in the training mode (a calm spot of a fixed course; x, y, heading). */
export function trainingSpot(): { course: Course; x: number; y: number; h: number } {
  const course = buildCourse(7, 140, 1);
  const y = 45;
  return { course, x: laneX(course, 0, y), y, h: riverHeading(course, y) };
}

/** Training mode: the boat turns with the strokes and surges a little, but stays on its spot. */
export function stepOnSpot(b: Boat, home: { x: number; y: number }, dt: number) {
  b.h += b.w * dt;
  b.w *= Math.exp(-TURN_DRAG * dt);
  b.v *= Math.exp(-2 * DRAG * dt);
  // how far it is pushed ahead (m): fast out, slowly back
  const ahead = Math.min(1.2, b.v * 0.35);
  const k = Math.min(1, dt * 5);
  b.x += (home.x + Math.sin(b.h) * ahead - b.x) * k;
  b.y += (home.y + Math.cos(b.h) * ahead - b.y) * k;
}

/** samples per `rec` message (a message stays well below the 64 KB limit) */
export const REC_CHUNK = 400;
/** samples per test at most (about 6 minutes at 60 Hz) */
export const REC_MAX_SAMPLES = 24_000;
/** markers per `rec` message at most */
export const REC_MAX_EVENTS = 100;

/**
 * One motion sample of a recording: [ms since the recording started,
 * accelerationIncludingGravity x, y, z (m/s², phone axes), rotationRate alpha, beta, gamma (°/s)].
 * The stroke detection only uses the first three; the gyro is there to try better ones.
 */
export type KanuSample = [number, number, number, number, number, number, number];

/**
 * Markers in a recording (`t`: ms since the recording started): `go` the start, `strokeL` /
 * `strokeR` a stroke the phone detected and sent, `btnL` / `btnR` a button stroke, `recal` a new
 * calibration (in the message's `cal`).
 */
export type KanuMark = 'go' | 'strokeL' | 'strokeR' | 'btnL' | 'btnR' | 'recal';

/** The start of a recording (in its first message). */
export interface KanuRecHead {
  ua: string;
  /** DeviceMotionEvent.interval (ms) */
  interval: number;
  /** paddling with buttons (no calibration) */
  buttons: boolean;
  cal: Calibration | null;
  /** the server's clock when the recording started (t = 0) */
  clock: number;
  /** the stroke detection's parameters (to replay the recording) */
  detector: {
    alpha: number;
    enter: number;
    leave: number;
    gap: number;
    /** 0: recorded before side changes had their own threshold */
    enterSwitch: number;
    switchMs: number;
  };
}

export interface BoatInfo {
  /** the team id */
  team: number;
  name: string;
  color: string;
  lane: number;
  crew: string[];
}

export interface RaceResult {
  team: number;
  place: number;
  /** ms, null: not through the gate in time */
  time: number | null;
  /** metres short of the gate (DNF) */
  short: number;
  pts: number;
  boomHits: number;
  buoyHits: number;
}

export interface TeamScore {
  team: number;
  name: string;
  color: string;
  members: string[];
  score: number;
}

/**
 * A boat on the TV, 20 times a second: [team, x, y, heading ×1000, speed ×100, finished 0/1].
 */
export type BoatRow = [number, number, number, number, number, number];

export type KanuHostView =
  | {
      screen: 'intro';
      key: string;
      endsAt: number;
      races: number;
      length: number;
      boats: BoatInfo[];
    }
  | {
      screen: 'calib';
      key: string;
      /** null: no deadline (training mode) */
      endsAt: number | null;
      boats: BoatInfo[];
      /** pids that are ready (calibrated or playing with buttons) */
      ready: string[];
      /** pids playing with buttons */
      buttons: string[];
    }
  | {
      screen: 'race';
      key: string;
      race: number;
      races: number;
      seed: number;
      length: number;
      boats: BoatInfo[];
      /** the boats as they stand (also sent with every tick) */
      rows: BoatRow[];
      goAt: number;
      endsAt: number;
      /** team → ms after the start, for boats through the gate */
      finished: Record<number, number>;
    }
  | {
      screen: 'result';
      key: string;
      race: number;
      races: number;
      length: number;
      results: RaceResult[];
      teams: TeamScore[];
      boats: BoatInfo[];
      last: boolean;
      endsAt: number;
    }
  | {
      /** training mode: the boat on its spot; the same `key` for the whole training */
      screen: 'training';
      key: string;
      step: 'test' | 'review' | 'done';
      boat: BoatInfo;
      row: BoatRow;
      test: KanuTest;
      /** the test's number in this round, from 1 */
      n: number;
      total: number;
      /** the demo runs until `goAt`, then the tester paddles until `endsAt` */
      goAt: number;
      endsAt: number;
      /** recordings kept so far */
      saved: number;
    };

export type KanuPlayerView =
  | { screen: 'intro'; key: string; team: BoatInfo | null }
  | {
      screen: 'calib';
      key: string;
      team: BoatInfo | null;
      ready: boolean;
    }
  | {
      screen: 'race';
      key: string;
      team: BoatInfo | null;
      race: number;
      races: number;
      length: number;
      goAt: number;
      endsAt: number;
      /** ms after the start, once the own boat is through */
      finished: number | null;
    }
  | {
      screen: 'result';
      key: string;
      team: BoatInfo | null;
      result: RaceResult | null;
      boats: number;
      last: boolean;
    }
  | {
      /** training mode: the demo until `goAt`, then paddling (recorded) until `endsAt` */
      screen: 'test';
      key: string;
      team: BoatInfo;
      test: KanuTest;
      n: number;
      total: number;
      /** counts every attempt (the recording and the answer refer to it) */
      run: number;
      goAt: number;
      endsAt: number;
    }
  | {
      /** training mode: keep the recording or delete it */
      screen: 'review';
      key: string;
      test: KanuTest;
      n: number;
      total: number;
      run: number;
      /** the strokes the boat took */
      left: number;
      right: number;
      /** waiting: the recording is still on its way; failed: it could not be saved */
      state: 'waiting' | 'ready' | 'saving' | 'failed';
    }
  /** training mode: a round is through – another one, or the end */
  | { screen: 'trained'; key: string; saved: number };

export type KanuMsg =
  /** calibration done (or skipped: paddling with buttons) */
  | { a: 'ready'; buttons?: boolean }
  /** back to the calibration (the TV shows the player as not ready while the race waits) */
  | { a: 'recal' }
  /** one paddle stroke: -1 left, 1 right; power 0.5 … 1.2 */
  | { a: 'stroke'; side: number; p?: number }
  /** how the paddle is held right now (-1.5 left … 1.5 right) – the avatar on the TV follows it */
  | { a: 'lean'; v: number }
  /**
   * training mode: a piece of the test's recording (`part` 0, 1, … ; `head` in part 0, `last` in
   * the final one, sent when the test's screen ends)
   */
  | {
      a: 'rec';
      run: number;
      part: number;
      last?: boolean;
      head?: KanuRecHead;
      cal?: Calibration;
      samples: KanuSample[];
      events: { t: number; e: KanuMark }[];
    }
  /** training mode: the recording is fine (it is saved), or delete it and do the test again */
  | { a: 'keep'; run: number }
  | { a: 'drop'; run: number }
  /** training mode, after a round: once more, or the end */
  | { a: 'more' }
  | { a: 'done' };

export type KanuHostEvent =
  /**
   * 20 times a second: the boats, the strokes since the last tick ([pid, side]) and how everybody
   * holds the paddle ([pid, lean ×100])
   */
  | { e: 'tick'; b: BoatRow[]; s: [string, number][]; l: [string, number][] }
  | { e: 'bump'; team: number; kind: BumpKind }
  | { e: 'finish'; team: number; time: number; place: number };

export type KanuPlayerEvent =
  /**
   * 4 times a second: the own boat – metres to go, speed (m/s), place right now and where to steer
   * (radians from the heading, + right: towards the gate on the last metres, else along the lane)
   */
  | { e: 'boat'; togo: number; v: number; place: number; aim: number }
  | { e: 'bump'; kind: BumpKind }
  | { e: 'stroke'; pid: string; side: number };

export type KanuTypes = {
  host: KanuHostView;
  player: KanuPlayerView;
  hostEvent: KanuHostEvent;
  playerEvent: KanuPlayerEvent;
  playerMsg: KanuMsg;
};

/** Points per place in a race (DNF: 0). */
export function placePoints(place: number, boats: number, finished: boolean): number {
  if (!finished) return 0;
  return [10, 7, 5, 3][place - 1] ?? 1 + Math.max(0, boats - place);
}
