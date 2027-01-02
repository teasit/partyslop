/**
 * Kart – the driving physics. The same code runs on every phone (its own kart, 240 steps a
 * second, no input lag), in the bots on the server, and coasts the other karts between network
 * updates.
 *
 * The model is a dynamic single-track ("bicycle") model on the road surface, written in track
 * coordinates (Frenet frame: s along, d left, ψ heading relative to the road):
 *
 * - tyres: a Pacejka "magic formula" curve per axle (lateral force from the slip angle, peak at
 *   ~10°, less grip when sliding), a friction circle at the driven rear axle, grip ∝ normal load
 * - normal load from gravity AND the bend of the road (valleys and loops press the kart down,
 *   crests lighten it): N = m·(g·U_y + v²·κ_n). N clearly < 0 → the kart takes off; in a loop
 *   that means too slow → it falls
 * - gravity along the road (hills, loops) and across it (banked turns)
 * - engine with a force limit and a power limit, rolling resistance, air drag, brakes, reverse
 * - without the drift button the kart never slides: grip in reserve at the rear and a stability
 *   control make it push wide at the limit. The tyres hold more sideways than a real kart's: the
 *   gas is always on, so a good line must do without the brakes
 * - drifting (arcade, no tyres): a hop, then the thumb picks how tight the arc is, while the nose
 *   points into it. A slide starts wide – wider than the tyres can turn – and is tighter than them
 *   only after DRIFT_OPEN, and until the first mini turbo is charged it costs speed: a short corner
 *   belongs to the brakes, a long one to the drift. The longer the slide, the bigger the mini turbo
 *   when you let go (3 levels); the kart then goes where its nose points. No drift starts while a
 *   boost is on
 * - tricks: the drift button in the air (or on the lip) – a boost on landing
 * - barriers bounce, kart against kart bounce (each side pushes itself → no server round trip)
 * - in the air: ballistic in world space until the kart meets the ribbon again; it bounces off a
 *   barrier it touches, higher up it flies over it and comes down beside the track: a fall
 * - with the afterburner none of that: on rails along the middle of the road (`ride`)
 *
 * SI units: metres, seconds, kilograms, radians.
 */
import { JET_OUT, JET_S, jetAt } from './jet.ts';
import { CUT, DS, F_GAP, F_LOOP, newFrame, type Frame, type Track } from './track.ts';

export const DT = 1 / 240;
export const G = 9.81;
export const MASS = 180;
/** yaw inertia (kg·m²) */
export const IZ = 42;
/** centre of mass → front / rear axle (m) */
export const LF = 0.55;
export const LR = 0.55;
/** for kart vs kart and kart vs barrier (m) */
export const KART_R = 0.85;
/** tyre grip (peak friction coefficient) */
export const MU = 1.3;
/** the same sideways: what a corner can take (g) */
export const MU_SIDE = 1.9;
/**
 * magic formula: stiffness and shape. The rear tyres are stiffer than the front ones: the kart
 * understeers (pushes wide) – kind to thumbs. At the limit GRIP_REAR and the ESC below see to it.
 */
const PAC_BF = 7;
const PAC_BR = 11;
const PAC_C = 1.45;
/**
 * The rear axle has grip in reserve and gives up little of it to the engine. The gas is always on,
 * so with an honest friction circle the rear would let go first at every limit and the kart would
 * spin; like this the front gives up first and the kart pushes wide.
 */
const GRIP_REAR = 1.2;
const GRIP_CIRCLE = 0.3;
/**
 * Stability control. Quick left-right steering would swing the kart round faster than the tyres can
 * follow; it damps the yaw rate above what the grip carries (1/s) and turns the nose
 * back towards the way the kart moves once it slides more than ESC_SLIP (rad/s² per rad).
 */
const ESC_YAW = 25;
const ESC_SLIP = 0.08;
const ESC_ALIGN = 40;
const CRR = 0.015;
const CRR_GRASS = 0.35;
/**
 * … and a kart that slides sideways through grass or sand digs in: more than one that rolls over
 * it (a drift has no tyres that scrub, and more thrust: it would hardly slow down at all)
 */
const CRR_GRASS_DRIFT = 0.6;
const MU_GRASS = 0.8;
/** air drag (N per (m/s)²) */
const CD = 0.85;
/** engine of the easy class: force limit (N) and power (W) → ~94 km/h: with all of the bonus for
 * flawless driving every corner still goes without the brake */
export const F_MAX = 1650;
export const P_MAX = 16000;
/** the fast class: this much more force and power → ~118 km/h, too fast for many a corner */
const FAST_F = 1.3;
const FAST_P = 1.95;
/** … and more grip for pulling away */
const FAST_PULL = 1.3;
const BRAKE_F = 2600;
const REV_F = 700;
const REV_MAX = 7;
/** steering: wheel angle at standstill, falls off with speed */
const STEER_MAX = 0.42;
const STEER_V = 12;
const STEER_RATE = 3.2;
/** boost: more power and force */
const BOOST_P = 1.9;
const BOOST_F = 1.5;
/**
 * A turbo, a boost pad and the rainbow also shove a slow kart: after a hit or a fall it is fast again
 * at once (the tyres alone could not put the power down). Up to this share of the top speed, with at
 * most this much (m/s²), fading out over the last few m/s (1/s).
 */
const PUSH_TOP = 0.8;
const PUSH_A = 25;
const PUSH_FADE = 8;
/** drifting: how hard the arc pulls (g) – thumb straight, and ± full lock into it or out of it */
export const DRIFT_G = 1.75;
export const DRIFT_G_STEER = 0.95;
/** a slide starts with an arc this wide (g) and has its own only after this long (s) */
const DRIFT_WIDE = 0.5;
const DRIFT_OPEN = 0.8;
/** … and until the first mini turbo is charged the tyres scrub speed off (m/s²) */
const DRIFT_SCRUB = 3.5;
/** slower than this (m/s) the arc keeps its radius instead of getting tighter and tighter */
const DRIFT_V = 23;
/** how far the nose points into the arc (rad) – thumb straight, and ± full lock */
const DRIFT_SLIP = 0.32;
const DRIFT_SLIP_STEER = 0.12;
const DRIFT_MIN_V = 8;
/** driving without a mistake: up to this much more top speed, all of it after this long (s) … */
export const CLEAN_TOP = 0.1;
const CLEAN_S = 25;
/** … on the road or a shortcut at this speed (m/s); a wheel this far beside it (m) still counts as on it */
const CLEAN_V = 12;
const CLEAN_EDGE = 0.3;
/** steering at least this much starts the slide, this long after the hop (s) */
const DRIFT_STEER = 0.2;
const DRIFT_ARM = 0.8;
/** letting go: this long (s) the way of the kart swings round to its nose, this fast (rad/s) */
const DRIFT_OUT = 0.45;
const DRIFT_OUT_RATE = 1.5;
/** … and a mini turbo kicks at once (m/s per level) */
const MT_KICK = [1, 1.8, 2.6];
/** seconds of sliding for mini turbo level 1, 2, 3 and how long each boosts */
export const MT_CHARGE = [0.8, 1.7, 2.8];
export const MT_BOOST = [0.6, 1.1, 1.7];
export const PAD_BOOST = 1.1;
export const ITEM_BOOST = 1.5;
/** a trick, landed – after a real jump, not a skip over a bump (s in the air) */
export const TRICK_BOOST = 0.9;
const TRICK_AIR = 0.25;
/**
 * the road lets go only below this load (m/s²): just weightless over a gentle crest the kart rolls
 * on without grip, its flight would stay within millimetres of the road
 */
const LIFT_OFF = 1;
/** the rainbow: fast, and nothing hurts */
export const RAINBOW_T = 6;
/** in a slipstream the air drag drops by this much */
const TOW_DRAG = 0.45;
/** the push after the afterburner */
const JET_EXIT_BOOST = 0.8;
export const SPIN_T = 1.1;
export const TUMBLE_T = 1.4;
export const FALL_T = 1.1;
/** too slow for a loop, a kart can roll to and fro in there for ever: after this long (s) it drops out */
const LOOP_S = 7;
/** after a respawn: hits don't count for this long */
export const GHOST_T = 1.5;

/** event bits (`Kart.ev`, collected until the caller clears them) */
export const EV_WALL = 1;
export const EV_LAND = 2;
export const EV_PAD = 4;
export const EV_MT = 8;
export const EV_FALL = 16;
export const EV_RESPAWN = 32;
export const EV_LEVEL = 64;
export const EV_BUMP = 128;
export const EV_HOP = 256;
export const EV_TAKEOFF = 512;
export const EV_TRICK = 1024;
export const EV_SLIDE = 2048;

export interface Input {
  /** −1 … 1, + = right */
  steer: number;
  /** 0 … 1 */
  gas: number;
  brake: boolean;
  drift: boolean;
}

export const NO_INPUT: Input = { steer: 0, gas: 0, brake: false, drift: false };

export class Kart {
  /** the fast class */
  fast = false;
  // on the road (track coordinates)
  s = 0;
  d = 0;
  psi = 0;
  /** body velocities: forward, left (m/s) and yaw rate (rad/s, + = left) */
  vx = 0;
  vy = 0;
  r = 0;
  /** front wheel angle (rad, + = left) */
  delta = 0;
  // in the air (world)
  air = false;
  p = [0, 0, 0];
  v = [0, 0, 0];
  f = [1, 0, 0];
  u = [0, 1, 0];
  airT = 0;
  /** last s on the road; in the air: the s under the kart, with `d` (landing search, respawn) */
  lastS = 0;
  // drifting
  /** 0, or the direction of the slide: +1 left, −1 right */
  drift = 0;
  driftT = 0;
  driftLvl = 0;
  /** how long the slide has been going on (s): it opens wide */
  slideT = 0;
  /** the drift button was down last step */
  btn = false;
  /** … since a boost was on: held until that is over, it still starts a hop */
  early = false;
  /** a hop was just made: steering now starts a drift (seconds left) */
  arm = 0;
  /** just let go of a drift (seconds left, see DRIFT_OUT) */
  outT = 0;
  /** a trick is on (in the air) */
  trick = false;
  /** visual hop height (m) */
  hop = 0;
  hopV = 0;
  // effects (seconds left)
  boostT = 0;
  /** … and this boost shoves a slow kart (see PUSH_TOP; not a mini turbo, a trick, a slipstream) */
  push = false;
  spinT = 0;
  tumbleT = 0;
  fallT = 0;
  ghostT = 0;
  /** `fallT` is running because an orbital strike hit: bones in a kart that stands still */
  zap = false;
  shieldT = 0;
  rainbowT = 0;
  /** the afterburner (it drives along the road by itself, nothing hurts) */
  jetT = 0;
  /** in somebody's slipstream: 0 … 1 (charged) */
  tow = 0;
  /** visual spin angle while spinning */
  spinA = 0;
  offroad = false;
  /**
   * Flawless: 0 … 1, grows on the road, on a shortcut (and in the air) and is gone at once with a hit, a bump,
   * or the grass. Raises the top speed by up to CLEAN_TOP.
   */
  clean = 0;
  /** how long it has been in a loop (s) */
  loopT = 0;
  /** on the grid: how high the player revs the engine (0 … 1) */
  rev = 0;
  /** slows down with the brake: its lights are on (not while it reverses, nor against a boost) */
  brake = false;
  /** normal load in g (camera shake, sounds) */
  load = 1;
  /** the level of the last mini turbo (for EV_MT) */
  mtLvl = 0;
  /** impact speed of the last EV_WALL / EV_LAND / EV_BUMP */
  hit = 0;
  ev = 0;
}

/** A kart on the grid. */
export function placeKart(k: Kart, s: number, d: number) {
  k.s = s;
  k.d = d;
  k.lastS = s;
  k.psi = k.vx = k.vy = k.r = k.delta = 0;
  k.air = false;
  k.trick = k.brake = k.zap = false;
  k.drift = k.driftT = k.driftLvl = k.outT = 0;
  k.boostT = k.spinT = k.tumbleT = k.fallT = k.rainbowT = k.jetT = k.tow = 0;
  k.clean = k.rev = 0;
}

/** The top speed (m/s) on a flat road, without a boost: of a class, and with what is flawless about it. */
export function topSpeed(fast: boolean, clean = 0): number {
  const p = P_MAX * (fast ? FAST_P : 1) * (1 + CLEAN_TOP * clean) ** 3;
  let v = 30;
  for (let i = 0; i < 20; i++) v = Math.cbrt((p - CRR * MASS * G * v) / CD);
  return v;
}

/** how fast a push makes a kart: [easy, fast] class (m/s) */
const PUSH_V = [topSpeed(false) * PUSH_TOP, topSpeed(true) * PUSH_TOP];

/** A turbo or a boost pad: a boost for `secs` that also gets a slow kart going. */
export function pushKart(k: Kart, secs: number) {
  k.boostT = Math.max(k.boostT, secs);
  k.push = true;
}

/** Speed over ground (m/s). */
export const speedOf = (k: Kart) =>
  k.air ? Math.hypot(k.v[0], k.v[1], k.v[2]) : Math.hypot(k.vx, k.vy);

/** Magic formula, normalised to a peak of 1. */
const tyre = (a: number, b: number) => Math.sin(PAC_C * Math.atan(b * a));

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** the steering lock at a speed */
export const steerMax = (v: number) => STEER_MAX / (1 + Math.abs(v) / STEER_V);

const FR = newFrame();

/** One physics step (DT). */
export function step(t: Track, k: Kart, inp: Input) {
  if (k.fallT > 0) {
    k.fallT -= DT;
    if (k.fallT <= 0) respawn(t, k);
    return;
  }
  if (k.jetT > 0) {
    ride(t, k, DT);
    // rolls out with a push (a button still held doesn't start a hop)
    if (k.jetT <= 0) k.boostT = JET_EXIT_BOOST;
    k.btn = inp.drift;
    return;
  }
  // (used while the kart still tumbles, a turbo waits until it is back on its wheels)
  if (k.boostT > 0 && k.spinT <= 0 && k.tumbleT <= 0) k.boostT = Math.max(0, k.boostT - DT);
  if (k.boostT === 0) k.push = false;
  if (k.ghostT > 0) k.ghostT = Math.max(0, k.ghostT - DT);
  if (k.shieldT > 0) k.shieldT = Math.max(0, k.shieldT - DT);
  if (k.rainbowT > 0) k.rainbowT = Math.max(0, k.rainbowT - DT);
  if (k.arm > 0) k.arm = Math.max(0, k.arm - DT);
  if (k.outT > 0) k.outT = Math.max(0, k.outT - DT);
  if (k.spinT > 0) {
    k.spinT = Math.max(0, k.spinT - DT);
    k.spinA += DT * 13 * Math.min(1, k.spinT * 2 + 0.2);
    if (k.spinT === 0) k.spinA = 0;
  }
  if (k.tumbleT > 0) k.tumbleT = Math.max(0, k.tumbleT - DT);
  if (k.hop > 0 || k.hopV > 0) {
    k.hopV -= G * 1.6 * DT;
    k.hop += k.hopV * DT;
    if (k.hop <= 0) {
      k.hop = 0;
      k.hopV = 0;
    }
  }
  const stunned = k.spinT > 0 || k.tumbleT > 0;
  const steer = stunned ? 0 : clamp(inp.steer, -1, 1);
  const gas = stunned ? 0 : clamp(inp.gas, 0, 1);
  const brake = !stunned && inp.brake;
  const driftBtn = !stunned && inp.drift;
  k.brake = brake && (k.air || (k.boostT === 0 && k.vx > -0.3));
  if (k.air) stepAir(t, k, steer, driftBtn);
  else stepRoad(t, k, steer, gas, brake, driftBtn);
  const loop = (t.flagsAt(k.air ? k.lastS : k.s) & F_LOOP) !== 0;
  k.loopT = loop ? k.loopT + DT : Math.max(0, k.loopT - DT * 0.5);
  if (k.loopT > LOOP_S && k.fallT <= 0) {
    k.fallT = FALL_T;
    k.ev |= EV_FALL;
  }
  if (k.fallT > 0) k.clean = k.loopT = 0;
  else if (!k.air) {
    // (a shortcut is a road, too: taking it is no mistake)
    if (Math.abs(k.d) >= t.roadAt(k.s) + CLEAN_EDGE) k.clean = 0;
    else if (k.vx > CLEAN_V) k.clean = Math.min(1, k.clean + DT / CLEAN_S);
  }
  k.btn = driftBtn;
}

/**
 * The afterburner starts: the kart is put on its rail, the middle of the road it is on. Out of the
 * air too: it goes on from where it is.
 */
export function startJet(t: Track, k: Kart) {
  if (k.air) {
    // the place on the road under it
    let near = Infinity;
    let s = k.lastS;
    for (let x = -10; x <= 60; x += DS) {
      const f = t.frame(k.lastS + x, FR);
      const q = (k.p[0] - f.x) ** 2 + (k.p[1] - f.y) ** 2 + (k.p[2] - f.z) ** 2;
      if (q >= near) continue;
      near = q;
      s = t.wrap(k.lastS + x);
    }
    const f = t.frame(s, FR);
    const x = k.p[0] - f.x,
      y = k.p[1] - f.y,
      z = k.p[2] - f.z;
    k.hop = Math.max(0, x * f.ux + y * f.uy + z * f.uz);
    const wall = t.wallAt(s);
    k.d = clamp(x * f.bx + y * f.by + z * f.bz, -wall, wall);
    k.s = k.lastS = s;
    k.vx = Math.hypot(k.v[0], k.v[1], k.v[2]);
    k.psi = Math.atan2(
      k.f[0] * f.bx + k.f[1] * f.by + k.f[2] * f.bz,
      k.f[0] * f.tx + k.f[1] * f.ty + k.f[2] * f.tz,
    );
    k.air = false;
  }
  k.trick = k.offroad = k.brake = false;
  k.drift = k.driftT = k.driftLvl = k.outT = k.arm = 0;
  k.boostT = k.spinT = k.spinA = k.tumbleT = k.ghostT = k.tow = 0;
  k.vy = k.hopV = k.delta = 0;
  k.load = 1;
  k.jetT = JET_S;
}

/**
 * `dt` seconds with the afterburner: above the others along the middle of the road – never into a shortcut; one it
 * is already in leads back to the track. Other screens move the kart with this, too.
 */
export function ride(t: Track, k: Kart, dt: number) {
  const j = jetAt(JET_S - k.jetT);
  k.jetT = Math.max(0, k.jetT - dt);
  k.vx += (j.v - k.vx) * (1 - Math.exp(-dt * j.pull));
  k.r = t.frame(k.s, FR).kg * k.vx;
  k.s = k.lastS = t.wrap(k.s + k.vx * dt);
  k.d *= Math.exp(-dt * 3);
  k.psi *= Math.exp(-dt * 6);
  // (at the end the wheels are on the road)
  k.hop = k.jetT > 0 ? j.lift + (k.hop - j.lift) * Math.exp(-dt * 12) : 0;
}

function stepRoad(t: Track, k: Kart, steer: number, gas: number, brake: boolean, btn: boolean) {
  const f = t.frame(k.s, FR);
  const cp = Math.cos(k.psi),
    sp = Math.sin(k.psi);
  // speed along the road and across it
  let us = k.vx * cp - k.vy * sp;
  let ud = k.vx * sp + k.vy * cp;

  // ---- normal load: gravity + the bend of the road
  const gN = G * f.uy + us * us * f.kn;
  k.load = gN / G;
  if (gN < -LIFT_OFF || t.flagsAt(k.s) & F_GAP) {
    takeOff(t, k, f, us, ud);
    return;
  }
  const N = MASS * Math.max(0, gN);
  k.offroad = Math.abs(k.d) > t.roadAt(k.s) || !!t.cutOf(k.s)?.mud;
  /** a boost and the rainbow carry it over the grass */
  const boosting = k.boostT > 0 || k.rainbowT > 0;
  const grass = k.offroad && !boosting ? MU_GRASS : 1;
  const mu = MU * grass,
    muSide = MU_SIDE * grass;
  const vabs = Math.abs(k.vx);

  // ---- drifting: press = hop, steer while in the hop = slide
  // (not while a boost is on; a button that was a bit too early counts when it ends)
  if (!btn) k.early = false;
  else if (!k.btn && boosting) k.early = true;
  if (btn && (!k.btn || k.early) && !boosting && k.hop === 0) {
    k.early = false;
    k.hopV = 2.6;
    k.hop = 0.001;
    k.arm = DRIFT_ARM;
    k.ev |= EV_HOP;
  }
  if (
    !k.drift &&
    btn &&
    !boosting &&
    k.arm > 0 &&
    Math.abs(steer) > DRIFT_STEER &&
    k.vx > DRIFT_MIN_V
  ) {
    k.drift = steer > 0 ? -1 : 1;
    k.slideT = 0;
    k.driftT = 0;
    k.driftLvl = 0;
    k.outT = 0;
    k.ev |= EV_SLIDE;
  }
  const beta = Math.atan2(k.vy, Math.max(0.5, Math.abs(k.vx)));
  if (k.drift) {
    if (!btn) {
      // let go: the mini turbo
      if (k.driftLvl > 0) {
        k.boostT = Math.max(k.boostT, MT_BOOST[k.driftLvl - 1]);
        k.mtLvl = k.driftLvl;
        k.vx += MT_KICK[k.driftLvl - 1];
        k.ev |= EV_MT;
        k.outT = DRIFT_OUT;
      }
      // (without a charge the tyres take over where it slid to: no swing round, a tap turns nothing)
      k.drift = 0;
    } else if (k.vx < DRIFT_MIN_V - 2 || Math.abs(beta) > 1.25) {
      // too slow, or spun: over without a turbo
      k.drift = 0;
    }
    if (!k.drift) {
      k.driftT = 0;
      k.driftLvl = 0;
    }
  }
  /** steering into the slide (+1) or out of it (−1) */
  const into = k.drift ? clamp(-steer * k.drift, -1, 1) : 0;
  if (k.drift) k.slideT += DT;
  /** 0 … 1: how far the slide has come round to its own arc */
  const open = Math.min(1, k.slideT / DRIFT_OPEN) ** 2;
  if (k.drift) {
    // beside the road the mini turbo does not charge: a drift through the sand is no short cut
    if (grass === 1 && (Math.abs(beta) > 0.06 || Math.abs(k.r) > 0.3))
      k.driftT += DT * (1 + 0.3 * into);
    const lvl =
      k.driftT >= MT_CHARGE[2]
        ? 3
        : k.driftT >= MT_CHARGE[1]
          ? 2
          : k.driftT >= MT_CHARGE[0]
            ? 1
            : 0;
    if (lvl > k.driftLvl) {
      k.driftLvl = lvl;
      k.ev |= EV_LEVEL;
    }
  }

  // ---- steering
  const dmax = steerMax(k.vx);
  // drifting, the front wheels point along the slide (only for the eye: no tyres then)
  const want = k.drift ? clamp(beta, -0.6, 0.6) : -steer * dmax;
  k.delta += clamp(want - k.delta, -STEER_RATE * DT, STEER_RATE * DT);
  const delta = k.delta;

  // ---- longitudinal forces
  const fmax = F_MAX * (boosting ? BOOST_F : 1) * (k.fast ? FAST_F : 1);
  // (at the top speed the engine works against the air: power ∝ v³)
  const pmax =
    P_MAX * (boosting ? BOOST_P : 1) * (k.fast ? FAST_P : 1) * (1 + CLEAN_TOP * k.clean) ** 3;
  let Fx = 0;
  const drive = boosting ? 1 : gas;
  if (brake && k.boostT === 0) {
    if (k.vx > 0.3) Fx = -BRAKE_F;
    else if (k.vx > -REV_MAX) Fx = -REV_F;
  } else if (drive > 0) {
    if (k.vx < -0.3) Fx = BRAKE_F;
    else Fx = drive * Math.min(fmax, pmax / Math.max(k.vx, 0.5));
  }
  // traction: the rear wheels drive, all four brake
  const fxMax = mu * (Fx > 0 ? (N / 2) * (k.fast ? FAST_PULL : 1) : N);
  Fx = clamp(Fx, -fxMax, fxMax);
  const crr = grass === 1 ? CRR : k.drift ? CRR_GRASS_DRIFT : CRR_GRASS;
  let Fres = -CD * (1 - TOW_DRAG * k.tow) * k.vx * Math.abs(k.vx);
  if (vabs > 0.05) Fres -= Math.sign(k.vx) * crr * N;
  if (k.drift && !k.driftLvl && !boosting) Fres -= DRIFT_SCRUB * MASS;

  // ---- lateral tyre forces
  const vxs = Math.max(vabs, 3);
  const sgn = k.vx >= 0 ? 1 : -1;
  const af = Math.atan2(k.vy + LF * k.r, vxs) - delta * sgn;
  const ar = Math.atan2(k.vy - LR * k.r, vxs);
  const Nf = N / 2,
    Nr = N / 2;
  const Fyf = -muSide * Nf * tyre(af, PAC_BF);
  const muR = muSide * GRIP_REAR * Nr;
  const used = muR > 1 ? Math.min(0.75, ((GRIP_CIRCLE * Fx) / muR) ** 2) : 0;
  const Fyr = -muR * Math.sqrt(1 - used) * tyre(ar, PAC_BR);

  // ---- gravity in the body frame
  const gT = -G * f.ty,
    gB = -G * f.by;
  const gx = gT * cp + gB * sp;
  const gy = -gT * sp + gB * cp;

  const cd = Math.cos(delta),
    sd = Math.sin(delta);
  let ax: number, ay: number, rd: number;
  if (k.drift || (k.outT > 0 && k.vx > 3)) {
    // no tyres: `turn` is how fast the way of the kart turns (rad/s), r how fast its nose does
    const v = Math.max(8, Math.hypot(k.vx, k.vy));
    let turn: number;
    if (k.drift) {
      const g = DRIFT_WIDE + (DRIFT_G + DRIFT_G_STEER * into - DRIFT_WIDE) * open;
      turn =
        (k.drift * g * G * grass * clamp(gN / G, 0.4, 1.4) * Math.min(1, (v / DRIFT_V) ** 2)) / v;
      const slip = -k.drift * (DRIFT_SLIP + DRIFT_SLIP_STEER * into) * (0.4 + 0.6 * open);
      rd = (turn - (slip - beta) * 6 - k.r) * 16;
    } else {
      // let go: the nose stays (the thumb steers it), the way swings round to it
      const rMax = (muSide * gN) / v;
      rd = (-steer * rMax * 0.8 - k.r) * 12;
      turn = k.r + clamp(-beta * 9, -DRIFT_OUT_RATE, DRIFT_OUT_RATE);
    }
    const aT = (Fx + Fres) / MASS,
      aN = v * turn;
    const cb = Math.cos(beta),
      sb = Math.sin(beta);
    ax = aT * cb - aN * sb + gx + k.r * k.vy;
    ay = aT * sb + aN * cb + gy - k.r * k.vx;
  } else {
    ax = (Fx + Fres - Fyf * sd) / MASS + gx + k.r * k.vy;
    ay = (Fyr + Fyf * cd) / MASS + gy - k.r * k.vx;
    rd = (LF * Fyf * cd - LR * Fyr) / IZ;
    if (k.vx > 3) {
      const rMax = (muSide * gN) / k.vx;
      rd -= (k.r - clamp(k.r, -rMax, rMax)) * ESC_YAW;
      rd += (beta - clamp(beta, -ESC_SLIP, ESC_SLIP)) * ESC_ALIGN;
    }
  }
  if ((k.push || k.rainbowT > 0) && drive > 0 && k.tumbleT <= 0 && k.spinT <= 0)
    ax += clamp((PUSH_V[k.fast ? 1 : 0] - k.vx) * PUSH_FADE, 0, PUSH_A);
  if (k.tumbleT > 0) ax -= k.vx * 2.2;
  if (k.spinT > 0) {
    ax -= k.vx * 1.2;
    ay -= k.vy * 3;
  }
  k.vx += ax * DT;
  k.vy += ay * DT;
  k.r += rd * DT;
  // slow: the tyres simply stop sliding (the slip maths breaks down at walking pace)
  if (vabs < 2) {
    const damp = (2 - vabs) * 3 * DT;
    k.vy -= k.vy * damp;
    k.r -= k.r * damp;
  }
  if (!drive && !brake && vabs < 0.25 && Math.abs(gx) < 0.5) k.vx *= 0.9;

  // ---- move along the ribbon
  const cp2 = Math.cos(k.psi),
    sp2 = Math.sin(k.psi);
  us = k.vx * cp2 - k.vy * sp2;
  ud = k.vx * sp2 + k.vy * cp2;
  const sdot = us / Math.max(0.2, 1 - f.kg * k.d);
  k.s = t.wrap(k.s + sdot * DT);
  k.d += ud * DT;
  k.psi += (k.r - f.kg * sdot) * DT;
  if (k.psi > Math.PI) k.psi -= 2 * Math.PI;
  if (k.psi < -Math.PI) k.psi += 2 * Math.PI;
  k.lastS = k.s;

  // ---- a fork or a merge: over to the ribbon beside this one
  const onto = beside(t, k.s, k.d);
  if (onto) {
    k.s = k.lastS = onto.s;
    k.d = onto.d;
    k.psi += onto.turn;
    return;
  }

  // ---- barriers
  const lim = t.wallAt(k.s) - KART_R * 0.7;
  if (Math.abs(k.d) > lim) {
    const side = Math.sign(k.d);
    k.d = side * lim;
    if (ud * side > 0) {
      us *= hitWall(k, ud, (t.flagsAt(k.s) & F_LOOP) !== 0);
      ud *= -WALL_BOUNCE;
      const c = Math.cos(k.psi),
        s = Math.sin(k.psi);
      k.vx = us * c + ud * s;
      k.vy = -us * s + ud * c;
      k.r *= 0.5;
      // turn a little along the wall
      k.psi -= Math.sign(k.psi) * Math.min(Math.abs(k.psi), 0.25);
      k.outT = 0;
      if (k.drift) {
        k.drift = 0;
        k.driftT = 0;
        k.driftLvl = 0;
      }
    }
  }

  // ---- boost pads
  if (t.padAt(k.s, k.d)) {
    if (k.boostT < PAD_BOOST * 0.8) k.ev |= EV_PAD;
    pushKart(k, PAD_BOOST);
  }
}

/** how much of the speed towards a barrier comes back */
const WALL_BOUNCE = 0.3;

/** The kart meets a barrier with `ud` m/s: returns how much of the speed along it is left (0 … 1). */
function hitWall(k: Kart, ud: number, loop: boolean): number {
  k.hit = Math.abs(ud);
  if (k.hit > 1.5) {
    k.ev |= EV_WALL;
    k.clean = 0;
  }
  // a brush costs little, a crash much: a wall is no way round a corner (in a loop it stays
  // cheap: whoever forgets to steer there would drop out)
  const crash = loop ? 0 : Math.max(0, k.hit - 3) * 0.05;
  return 1 - Math.min(crash ? 0.45 : 0.25, k.hit * 0.02 + crash);
}

/**
 * Does the kart drive over to another ribbon here? From the track onto the road of a shortcut (or,
 * at the barrier, anywhere onto it), and from a shortcut back onto the road of the track.
 */
function beside(t: Track, s: number, d: number) {
  if (!t.cuts.length) return null;
  const cut = t.cutOf(s);
  const out = Math.abs(d) > t.wallAt(s) - KART_R * 0.7;
  if (!cut && Math.abs(d) <= t.road) return null;
  const to = t.across(s, d, out ? 'wall' : 'road');
  // (at the barrier only a ribbon with room for the kart: else it would stand in the next barrier)
  if (to && out && Math.abs(to.d) > t.wallAt(to.s) - KART_R * 0.7) return null;
  return to;
}

/** Leaves the road: from track coordinates into the world. */
function takeOff(t: Track, k: Kart, f: Frame, us: number, ud: number) {
  k.air = true;
  k.airT = 0;
  k.p[0] = f.x + f.bx * k.d;
  k.p[1] = f.y + f.by * k.d;
  k.p[2] = f.z + f.bz * k.d;
  k.v[0] = f.tx * us + f.bx * ud;
  k.v[1] = f.ty * us + f.by * ud;
  k.v[2] = f.tz * us + f.bz * ud;
  const c = Math.cos(k.psi),
    s = Math.sin(k.psi);
  k.f[0] = f.tx * c + f.bx * s;
  k.f[1] = f.ty * c + f.by * s;
  k.f[2] = f.tz * c + f.bz * s;
  k.u[0] = f.ux;
  k.u[1] = f.uy;
  k.u[2] = f.uz;
  k.ev |= EV_TAKEOFF;
  k.outT = 0;
  // the button on the lip counts as a trick, too
  k.trick = k.hop > 0 && !k.drift;
  if (k.drift) {
    // a jump ends the slide without the turbo
    k.drift = 0;
    k.driftT = 0;
    k.driftLvl = 0;
  }
}

/** this far beyond a barrier (m) a kart in the air has left the track: its place on it stays */
const GONE = 3;

/**
 * In the air: follows the place on the road under the kart (`lastS`, `d`) and lets it bounce off a
 * barrier it touches. Whoever is higher than the barrier flies over it and comes down beside the
 * track. Returns the height over the road (NaN: there is none under the kart).
 */
function followRoad(t: Track, k: Kart): number {
  if (t.flagsAt(k.lastS) & F_LOOP) return NaN;
  const p = k.p,
    v = k.v;
  let s = k.lastS;
  let f = FR;
  let d = 0,
    h = 0;
  // a step is a few centimetres: two rounds are plenty
  for (let i = 0; i < 2; i++) {
    f = t.frame(s, FR);
    const x = p[0] - f.x,
      y = p[1] - f.y,
      z = p[2] - f.z;
    d = x * f.bx + y * f.by + z * f.bz;
    h = x * f.ux + y * f.uy + z * f.uz;
    const along = x * f.tx + y * f.ty + z * f.tz;
    s = t.wrap(s + clamp(along / Math.max(0.2, 1 - f.kg * d - f.kn * h), -DS, DS));
  }
  k.d = d;
  if (Math.abs(d) > t.wallAt(s) + GONE) return NaN;
  k.lastS = s;
  const onto = beside(t, s, d);
  if (onto) {
    k.lastS = onto.s;
    k.d = onto.d;
    return h;
  }
  if (t.flagsAt(s) & F_GAP) return NaN;
  const side = Math.sign(d);
  /** from the barrier outwards (m) */
  const past = Math.abs(d) - t.wallAt(s);
  const over = past > 0 ? NaN : h;
  if (Math.abs(past) >= KART_R * 0.7 || h > t.wallHeightAt(s) || h < -SINK_MAX) return over;
  // it touches the barrier: back to the side it is on
  const away = past > 0 ? side : -side;
  const b = [f.bx, f.by, f.bz];
  const move = away * (KART_R * 0.7 - Math.abs(past));
  k.d += move;
  for (let i = 0; i < 3; i++) p[i] += b[i] * move;
  const ud = v[0] * b[0] + v[1] * b[1] + v[2] * b[2];
  if (ud * away >= 0) return over;
  const keep = hitWall(k, ud, false);
  // (only the speed along the road: the fall goes on)
  const us = v[0] * f.tx + v[1] * f.ty + v[2] * f.tz;
  const T = [f.tx, f.ty, f.tz];
  for (let i = 0; i < 3; i++) v[i] -= T[i] * us * (1 - keep) + b[i] * ud * (1 + WALL_BOUNCE);
  k.r *= 0.5;
  return over;
}

/** this far below the road (m) a kart in the air is put back onto it; further down it fell past it */
const SINK = 0.1;
const SINK_MAX = 0.6;

function stepAir(t: Track, k: Kart, steer: number, btn: boolean) {
  if (btn && !k.btn) k.trick = true;
  const p = k.p,
    v = k.v,
    fw = k.f,
    u = k.u;
  v[1] -= G * DT;
  const drag = 1 - (CD / MASS) * Math.hypot(v[0], v[1], v[2]) * DT;
  v[0] *= drag;
  v[1] *= drag;
  v[2] *= drag;
  const x0 = p[0],
    y0 = p[1],
    z0 = p[2];
  p[0] += v[0] * DT;
  p[1] += v[1] * DT;
  p[2] += v[2] * DT;
  k.airT += DT;
  const h = followRoad(t, k);
  // a little air control: turn around the own up axis, and right the kart slowly
  const a = (-steer * 1.1 + k.r * 0.3) * DT;
  k.r *= 1 - 1.5 * DT;
  rotateAbout(fw, u, a);
  const kk = Math.min(1, 1.6 * DT);
  u[0] += (0 - u[0]) * kk;
  u[1] += (1 - u[1]) * kk;
  u[2] += (0 - u[2]) * kk;
  normalize(u);
  const fu = fw[0] * u[0] + fw[1] * u[1] + fw[2] * u[2];
  fw[0] -= u[0] * fu;
  fw[1] -= u[1] * fu;
  fw[2] -= u[2] * fu;
  normalize(fw);

  if (k.airT > 0.04) {
    const hit = findLanding(t, k.lastS, x0, y0, z0, p[0], p[1], p[2]);
    if (hit) {
      land(t, k, hit.s, hit.d);
      return;
    }
    // where the bank changes, the edge of the road can come up under a kart that findLanding still
    // sees moving away from its flat samples: it must not sink through
    if (h < -SINK && h > -SINK_MAX) {
      land(t, k, k.lastS, k.d);
      return;
    }
  }
  // over the barrier: down to the ground beside the track
  const off =
    Math.abs(k.d) > t.wallAt(k.lastS) &&
    !(t.flagsAt(k.lastS) & F_LOOP) &&
    p[1] < t.lostBelow(k.lastS, false);
  // (off a loop it falls past the track for a while, under a shortcut's jump there is nothing)
  if (off || p[1] < t.lostBelow(k.lastS, true) || k.airT > 6) {
    k.fallT = FALL_T;
    k.ev |= EV_FALL;
  }
}

/**
 * Did the step from (x0,y0,z0) to (x1,y1,z1) cross the road surface near `near`? Checks the
 * samples from 40 m behind to 60 m ahead (off a shortcut: those of the track beside it and its
 * own): the side of the surface must flip from above to below, the kart coming down onto it.
 */
export function findLanding(
  t: Track,
  near: number,
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
): { s: number; d: number } | null {
  const n = t.n;
  let best: { s: number; d: number } | null = null;
  let bestT = Infinity;
  /** sample i of the ribbon that is `wall` wide; its place is s = `s0` + metres */
  const look = (i: number, s0: number, wall: number) => {
    const rx = x1 - t.px[i],
      ry = y1 - t.py[i],
      rz = z1 - t.pz[i];
    // along the road: within this sample's stretch
    const along = rx * t.tx[i] + ry * t.ty[i] + rz * t.tz[i];
    if (along < -DS * 1.5 || along > DS * 1.5) return;
    // heights above the road, not above the sample's flat plane: that one lies above a crest
    // (and below a dip) by kn·along²/2
    const kn = t.kn[i];
    const h1 = rx * t.ux[i] + ry * t.uy[i] + rz * t.uz[i] - (kn * along * along) / 2;
    if (h1 > 0.02) return;
    const qx = x0 - t.px[i],
      qy = y0 - t.py[i],
      qz = z0 - t.pz[i];
    const along0 = qx * t.tx[i] + qy * t.ty[i] + qz * t.tz[i];
    const h0 = qx * t.ux[i] + qy * t.uy[i] + qz * t.uz[i] - (kn * along0 * along0) / 2;
    // (moving away from the road is no landing: over a crest that falls away faster than the kart
    // drops it stays in the air instead of touching down and lifting off again every metre. Not in
    // a loop: a slow kart scrapes over its top that way, else it would drop out on every try)
    if (h0 < -SINK_MAX || (h1 >= h0 && !(t.flags[i] & F_LOOP))) return;
    const d = rx * t.bx[i] + ry * t.by[i] + rz * t.bz[i];
    if (Math.abs(d) > wall) return;
    const dist = Math.abs(along);
    if (dist < bestT) {
      bestT = dist;
      best = { s: t.wrap(s0 + along), d };
    }
  };
  const cut = t.cutOf(near);
  if (cut) {
    const from = Math.max(0, Math.floor((near - CUT * (cut.i + 1) - 40) / DS));
    for (let k = from; k < cut.n; k += 2)
      if (!(t.flags[cut.base + k] & F_GAP))
        look(cut.base + k, CUT * (cut.i + 1) + k * DS, cut.wall);
  }
  const i0 = Math.floor(t.progress(t.wrap(near - 40)) / DS);
  for (let k = 0; k <= 100 / DS; k += 2) look((i0 + k) % n, ((i0 + k) % n) * DS, t.wall);
  return best;
}

function land(t: Track, k: Kart, s: number, d: number) {
  const f = t.frame(s, FR);
  const v = k.v;
  const us = v[0] * f.tx + v[1] * f.ty + v[2] * f.tz;
  const ud = v[0] * f.bx + v[1] * f.by + v[2] * f.bz;
  const un = v[0] * f.ux + v[1] * f.uy + v[2] * f.uz;
  const fT = k.f[0] * f.tx + k.f[1] * f.ty + k.f[2] * f.tz;
  const fB = k.f[0] * f.bx + k.f[1] * f.by + k.f[2] * f.bz;
  k.psi = Math.atan2(fB, fT);
  const c = Math.cos(k.psi),
    sn = Math.sin(k.psi);
  k.vx = us * c + ud * sn;
  k.vy = -us * sn + ud * c;
  k.s = s;
  const lim = t.wallAt(s) - KART_R * 0.7;
  k.d = clamp(d, -lim, lim);
  k.lastS = s;
  k.air = false;
  k.hit = Math.abs(un);
  k.ev |= EV_LAND;
  if (k.trick && k.airT > TRICK_AIR) {
    k.boostT = Math.max(k.boostT, TRICK_BOOST);
    k.ev |= EV_TRICK;
  }
  k.trick = false;
  // the button still down: steering starts a drift right away
  if (k.btn) k.arm = DRIFT_ARM;
}

/** Back on the road after a fall: at the last safe place, rolling slowly. */
export function respawn(t: Track, k: Kart) {
  k.s = t.safeBefore(t.wrap(k.lastS - 3));
  k.lastS = k.s;
  k.d = 0;
  k.psi = 0;
  k.vx = 6;
  k.vy = k.r = k.delta = 0;
  k.air = false;
  k.fallT = 0;
  k.trick = k.brake = k.zap = false;
  k.drift = k.driftT = k.driftLvl = k.outT = 0;
  k.boostT = k.spinT = k.tumbleT = k.jetT = k.tow = 0;
  k.spinA = 0;
  k.ghostT = GHOST_T;
  k.ev |= EV_RESPAWN;
}

/** Nothing hurts this kart right now; a shield is used up by that. */
function safe(k: Kart): boolean {
  if (k.rainbowT > 0 || k.jetT > 0) return true;
  if (k.shieldT <= 0 && k.ghostT <= 0 && k.fallT <= 0) return false;
  k.shieldT = 0;
  return true;
}

/**
 * Hit by something: spin (oil) or tumble (rocket, afterburner). An own afterburner, a rainbow, a
 * shield or a fresh respawn takes it.
 */
export function hurt(k: Kart, how: 'spin' | 'tumble'): boolean {
  if (safe(k)) return false;
  k.drift = k.driftT = k.driftLvl = k.outT = 0;
  k.boostT = k.tow = k.clean = 0;
  if (how === 'spin') k.spinT = SPIN_T;
  else {
    k.tumbleT = TUMBLE_T;
    k.hopV = 4.5;
    k.hop = 0.001;
  }
  return true;
}

/** a shockwave: this much of the speed is left, and so fast the kart flies aside (m/s) */
const SHOVE_KEEP = 0.6;
const SHOVE_SIDE = 9;

/** A shockwave throws the kart to `side` (+1 left, −1 right of the road); false: it is protected. */
export function shove(k: Kart, side: number): boolean {
  if (k.air || safe(k)) return false;
  k.drift = k.driftT = k.driftLvl = k.outT = k.arm = 0;
  k.boostT = k.tow = k.clean = 0;
  const [c, s] = [Math.cos(k.psi), Math.sin(k.psi)];
  // (sideways on the road, whichever way the nose points)
  k.vx = k.vx * SHOVE_KEEP + side * SHOVE_SIDE * s;
  k.vy = k.vy * SHOVE_KEEP + side * SHOVE_SIDE * c;
  k.hopV = 4;
  k.hop = Math.max(k.hop, 0.001);
  return true;
}

/** the skeleton sits there for this long (s) before the driver is back */
export const ZAP_T = 1.9;

/**
 * The beam of an orbital strike: the kart stands still (in the air, too) with a skeleton in it, then
 * it respawns as after a fall. No shield helps; false: a rainbow, an afterburner or already gone.
 */
export function zap(k: Kart): boolean {
  if (k.rainbowT > 0 || k.jetT > 0 || k.fallT > 0) return false;
  if (!k.air) k.lastS = k.s;
  k.vx = k.vy = k.r = k.delta = 0;
  k.v = [0, 0, 0];
  k.drift = k.driftT = k.driftLvl = k.outT = k.arm = 0;
  k.boostT = k.spinT = k.tumbleT = k.shieldT = k.ghostT = k.tow = k.clean = 0;
  k.hop = k.hopV = k.spinA = 0;
  k.trick = k.brake = false;
  k.zap = true;
  k.fallT = ZAP_T;
  return true;
}

function normalize(a: number[]) {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  a[0] /= l;
  a[1] /= l;
  a[2] /= l;
}

/** Rodrigues: turns `a` around the unit axis `k` by `ang`. */
function rotateAbout(a: number[], k: number[], ang: number) {
  if (!ang) return;
  const c = Math.cos(ang),
    s = Math.sin(ang);
  const dot = a[0] * k[0] + a[1] * k[1] + a[2] * k[2];
  const cx = k[1] * a[2] - k[2] * a[1],
    cy = k[2] * a[0] - k[0] * a[2],
    cz = k[0] * a[1] - k[1] * a[0];
  a[0] = a[0] * c + cx * s + k[0] * dot * (1 - c);
  a[1] = a[1] * c + cy * s + k[1] * dot * (1 - c);
  a[2] = a[2] * c + cz * s + k[2] * dot * (1 - c);
}

// ------------------------------------------------------------------ pose & contacts

export interface Pose {
  x: number;
  y: number;
  z: number;
  /** forward */
  fx: number;
  fy: number;
  fz: number;
  /** up */
  ux: number;
  uy: number;
  uz: number;
}

export const newPose = (): Pose => ({ x: 0, y: 0, z: 0, fx: 1, fy: 0, fz: 0, ux: 0, uy: 1, uz: 0 });

/** Where the kart is in the world (without the visual hop). */
export function poseOf(t: Track, k: Kart, o: Pose): Pose {
  if (k.air) {
    o.x = k.p[0];
    o.y = k.p[1];
    o.z = k.p[2];
    o.fx = k.f[0];
    o.fy = k.f[1];
    o.fz = k.f[2];
    o.ux = k.u[0];
    o.uy = k.u[1];
    o.uz = k.u[2];
    return o;
  }
  const f = t.frame(k.s, FR);
  const c = Math.cos(k.psi),
    s = Math.sin(k.psi);
  o.x = f.x + f.bx * k.d;
  o.y = f.y + f.by * k.d;
  o.z = f.z + f.bz * k.d;
  o.fx = f.tx * c + f.bx * s;
  o.fy = f.ty * c + f.by * s;
  o.fz = f.tz * c + f.bz * s;
  o.ux = f.ux;
  o.uy = f.uy;
  o.uz = f.uz;
  return o;
}

/** World velocity of a kart. */
export function velOf(t: Track, k: Kart, o: number[]): number[] {
  if (k.air) {
    o[0] = k.v[0];
    o[1] = k.v[1];
    o[2] = k.v[2];
    return o;
  }
  const f = t.frame(k.s, FR);
  const c = Math.cos(k.psi),
    s = Math.sin(k.psi);
  const us = k.vx * c - k.vy * s,
    ud = k.vx * s + k.vy * c;
  o[0] = f.tx * us + f.bx * ud;
  o[1] = f.ty * us + f.by * ud;
  o[2] = f.tz * us + f.bz * ud;
  return o;
}

const PA = newPose(),
  PB = newPose();
const VA = [0, 0, 0],
  VB = [0, 0, 0];

/**
 * Kart `me` against kart `other`: pushes `me` out and gives it its half of the bounce. Both
 * phones do this for their own kart, so the pair separates without asking the server.
 * Returns true on a contact.
 */
export function bump(t: Track, me: Kart, other: Kart): boolean {
  if (me.air || me.fallT > 0 || other.fallT > 0) return false;
  const a = poseOf(t, me, PA),
    b = poseOf(t, other, PB);
  let nx = a.x - b.x,
    ny = a.y - b.y,
    nz = a.z - b.z;
  const dist = Math.hypot(nx, ny, nz);
  if (dist >= KART_R * 2 || dist < 1e-4) return false;
  nx /= dist;
  ny /= dist;
  nz /= dist;
  const f = t.frame(me.s, FR);
  // the push in road coordinates
  const ns = nx * f.tx + ny * f.ty + nz * f.tz,
    nd = nx * f.bx + ny * f.by + nz * f.bz;
  const over = KART_R * 2 - dist;
  me.s = t.wrap(me.s + ns * over * 0.5);
  me.d += nd * over * 0.5;
  const va = velOf(t, me, VA),
    vb = velOf(t, other, VB);
  const vn = (va[0] - vb[0]) * nx + (va[1] - vb[1]) * ny + (va[2] - vb[2]) * nz;
  if (vn >= 0) return true;
  // equal masses, restitution 0.6: each takes half
  const j = (-(1 + 0.6) * vn) / 2;
  const dus = j * ns,
    dud = j * nd;
  const c = Math.cos(me.psi),
    s = Math.sin(me.psi);
  me.vx += dus * c + dud * s;
  me.vy += -dus * s + dud * c;
  me.hit = -vn;
  if (-vn > 1) {
    me.ev |= EV_BUMP;
    me.clean = 0;
  }
  return true;
}

/** Is the kart in a looping right now (for the camera)? */
export const inLoop = (t: Track, k: Kart) => !k.air && (t.flagsAt(k.s) & F_LOOP) !== 0;
