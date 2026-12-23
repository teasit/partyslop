/**
 * Vollgas – the driving physics. The same code runs on every phone (its own kart, 240 steps a
 * second, no input lag), in the bots on the server, and coasts the other karts between network
 * updates.
 *
 * The model is a dynamic single-track ("bicycle") model on the road surface, written in track
 * coordinates (Frenet frame: s along, d left, ψ heading relative to the road):
 *
 * - tyres: a Pacejka "magic formula" curve per axle (lateral force from the slip angle, peak at
 *   ~10°, less grip when sliding), a friction circle at the driven rear axle, grip ∝ normal load
 * - normal load from gravity AND the bend of the road (valleys and loops press the kart down,
 *   crests lighten it): N = m·(g·U_y + v²·κ_n). N < 0 → the kart takes off; in a loop that means
 *   too slow → it falls
 * - gravity along the road (hills, loops) and across it (banked turns)
 * - engine with a force limit and a power limit, rolling resistance, air drag, brakes, reverse
 * - without the drift button the kart never slides: grip in reserve at the rear and a stability
 *   control make it push wide at the limit
 * - drifting: a hop, less rear grip and a yaw assist that holds the slide; the longer the slide,
 *   the bigger the mini turbo when you let go (3 levels)
 * - barriers bounce, kart against kart bounce (each side pushes itself → no server round trip)
 * - in the air: ballistic in world space until the kart meets the ribbon again
 *
 * SI units: metres, seconds, kilograms, radians.
 */
import { DS, F_LOOP, newFrame, type Frame, type Track } from './track.ts';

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
/**
 * magic formula: stiffness and shape. The rear tyres are stiffer than the front ones: the kart
 * understeers (pushes wide) – kind to thumbs. At the limit GRIP_REAR and the ESC below see to it.
 */
const PAC_BF = 7;
const PAC_BR = 11;
const PAC_C = 1.45;
/** how much of the rear grip the engine can take away (friction circle) */
const CIRCLE = 0.6;
/**
 * Not drifting: the rear axle has grip in reserve and gives up little of it to the engine. The gas
 * is always on, so with an honest friction circle the rear would let go first at every limit and
 * the kart would spin; like this the front gives up first and the kart pushes wide.
 */
const GRIP_REAR = 1.2;
const GRIP_CIRCLE = 0.3;
/**
 * Not drifting: stability control. Quick left-right steering would swing the kart round faster than
 * the tyres can follow; it damps the yaw rate above what the grip carries (1/s) and turns the nose
 * back towards the way the kart moves once it slides more than ESC_SLIP (rad/s² per rad).
 */
const ESC_YAW = 25;
const ESC_SLIP = 0.08;
const ESC_ALIGN = 40;
const CRR = 0.015;
const CRR_GRASS = 0.35;
const MU_GRASS = 0.8;
/** air drag (N per (m/s)²) */
const CD = 0.85;
/** engine: force limit (N) and power (W) → ~100 km/h top speed */
export const F_MAX = 1650;
export const P_MAX = 18500;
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
/** drifting */
const DRIFT_REAR = 0.8;
const DRIFT_MIN_V = 8;
/** from this slip angle on (rad) the slide stops turning in further */
const DRIFT_DEEP = 0.4;
/** seconds of sliding for mini turbo level 1, 2, 3 and how long each boosts */
export const MT_CHARGE = [1.0, 2.0, 3.2];
export const MT_BOOST = [0.6, 1.1, 1.7];
export const PAD_BOOST = 1.1;
export const ITEM_BOOST = 1.5;
export const SPIN_T = 1.1;
export const TUMBLE_T = 1.4;
export const FALL_T = 1.1;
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
  /** last s on the road (landing search, respawn) */
  lastS = 0;
  // drifting
  /** 0, or the direction of the slide: +1 left, −1 right */
  drift = 0;
  driftT = 0;
  driftLvl = 0;
  /** the drift button was down last step */
  btn = false;
  /** a hop is on: steering now starts a drift */
  arm = 0;
  /** visual hop height (m) */
  hop = 0;
  hopV = 0;
  // effects (seconds left)
  boostT = 0;
  spinT = 0;
  tumbleT = 0;
  fallT = 0;
  ghostT = 0;
  shieldT = 0;
  /** visual spin angle while spinning */
  spinA = 0;
  offroad = false;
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
  k.drift = k.driftT = k.driftLvl = 0;
  k.boostT = k.spinT = k.tumbleT = k.fallT = 0;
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
  if (k.boostT > 0) k.boostT = Math.max(0, k.boostT - DT);
  if (k.ghostT > 0) k.ghostT = Math.max(0, k.ghostT - DT);
  if (k.shieldT > 0) k.shieldT = Math.max(0, k.shieldT - DT);
  if (k.arm > 0) k.arm = Math.max(0, k.arm - DT);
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
  if (k.air) stepAir(t, k, steer);
  else stepRoad(t, k, steer, gas, brake, driftBtn);
  k.btn = driftBtn;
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
  if (gN < 0) {
    takeOff(t, k, f, us, ud);
    return;
  }
  const N = MASS * gN;
  k.offroad = Math.abs(k.d) > t.road;
  const mu = MU * (k.offroad && k.boostT === 0 ? MU_GRASS : 1);
  const vabs = Math.abs(k.vx);

  // ---- drifting: press = hop, steer while in the hop = slide
  if (btn && !k.btn && k.hop === 0) {
    k.hopV = 2.6;
    k.hop = 0.001;
    k.arm = 0.3;
    k.ev |= EV_HOP;
  }
  if (!k.drift && btn && k.arm > 0 && Math.abs(steer) > 0.3 && k.vx > DRIFT_MIN_V) {
    k.drift = steer > 0 ? -1 : 1;
    k.driftT = 0;
    k.driftLvl = 0;
  }
  const beta = Math.atan2(k.vy, Math.max(0.5, Math.abs(k.vx)));
  if (k.drift) {
    if (!btn) {
      // let go: the mini turbo
      if (k.driftLvl > 0) {
        k.boostT = Math.max(k.boostT, MT_BOOST[k.driftLvl - 1]);
        k.mtLvl = k.driftLvl;
        k.ev |= EV_MT;
      }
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
  if (k.drift) {
    if (Math.abs(beta) > 0.06 || Math.abs(k.r) > 0.3) k.driftT += DT * (0.8 + 0.5 * into);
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
  /** drifting: the yaw rate the thumb asks for (a bit above what grip alone gives), less and less
   * the further the kart is turned in – full lock holds a deep slide instead of spinning round */
  const deep = clamp((-beta * k.drift - DRIFT_DEEP) * 2, 0, 0.8);
  const rWant = k.drift
    ? k.drift * Math.min(2.2, ((mu * G) / Math.max(k.vx, 8)) * (0.6 + 0.7 * into) * (1 - deep))
    : 0;
  let want: number;
  let rate = STEER_RATE;
  if (k.drift) {
    // counter-steering like a driver: front wheels along the slide, then into or out of it
    const along = Math.atan2(k.vy + LF * k.r, Math.max(3, k.vx));
    want = clamp(along + 0.5 * (rWant - k.r) + k.drift * 0.03, -0.6, 0.6);
    rate = 8;
  } else want = -steer * dmax;
  k.delta += clamp(want - k.delta, -rate * DT, rate * DT);
  const delta = k.delta;

  // ---- longitudinal forces
  const boosting = k.boostT > 0;
  const fmax = F_MAX * (boosting ? BOOST_F : 1);
  const pmax = P_MAX * (boosting ? BOOST_P : 1);
  let Fx = 0;
  const drive = boosting ? 1 : gas;
  if (brake && !boosting) {
    if (k.vx > 0.3) Fx = -BRAKE_F;
    else if (k.vx > -REV_MAX) Fx = -REV_F;
  } else if (drive > 0) {
    if (k.vx < -0.3) Fx = BRAKE_F;
    else Fx = drive * Math.min(fmax, pmax / Math.max(k.vx, 0.5));
  }
  // traction: the rear wheels drive, all four brake
  const fxMax = mu * (Fx > 0 ? N / 2 : N);
  Fx = clamp(Fx, -fxMax, fxMax);
  const crr = k.offroad && !boosting ? CRR_GRASS : CRR;
  let Fres = -CD * k.vx * Math.abs(k.vx);
  if (vabs > 0.05) Fres -= Math.sign(k.vx) * crr * N;

  // ---- lateral tyre forces
  const vxs = Math.max(vabs, 3);
  const sgn = k.vx >= 0 ? 1 : -1;
  const af = Math.atan2(k.vy + LF * k.r, vxs) - delta * sgn;
  const ar = Math.atan2(k.vy - LR * k.r, vxs);
  const Nf = N / 2,
    Nr = N / 2;
  const Fyf = -mu * Nf * tyre(af, PAC_BF);
  const muR = mu * (k.drift ? DRIFT_REAR : GRIP_REAR) * Nr;
  const circle = k.drift ? CIRCLE : GRIP_CIRCLE;
  const used = muR > 1 ? Math.min(0.75, ((circle * Fx) / muR) ** 2) : 0;
  const Fyr = -muR * Math.sqrt(1 - used) * tyre(ar, PAC_BR);

  // ---- gravity in the body frame
  const gT = -G * f.ty,
    gB = -G * f.by;
  const gx = gT * cp + gB * sp;
  const gy = -gT * sp + gB * cp;

  const cd = Math.cos(delta),
    sd = Math.sin(delta);
  let ax = (Fx + Fres - Fyf * sd) / MASS + gx + k.r * k.vy;
  let ay = (Fyr + Fyf * cd) / MASS + gy - k.r * k.vx;
  let rd = (LF * Fyf * cd - LR * Fyr) / IZ;
  // a little help on top of the counter-steering (what a good driver's hands do faster)
  if (k.drift) rd += clamp((rWant - k.r) * 10, -10, 10);
  else if (k.vx > 3) {
    const rMax = (mu * gN) / k.vx;
    rd -= (k.r - clamp(k.r, -rMax, rMax)) * ESC_YAW;
    rd += (beta - clamp(beta, -ESC_SLIP, ESC_SLIP)) * ESC_ALIGN;
  }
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

  // ---- barriers
  const lim = t.wall - KART_R * 0.7;
  if (Math.abs(k.d) > lim) {
    const side = Math.sign(k.d);
    k.d = side * lim;
    if (ud * side > 0) {
      k.hit = Math.abs(ud);
      if (k.hit > 1.5) k.ev |= EV_WALL;
      ud = -0.3 * ud;
      us *= 1 - Math.min(0.25, k.hit * 0.02);
      const c = Math.cos(k.psi),
        s = Math.sin(k.psi);
      k.vx = us * c + ud * s;
      k.vy = -us * s + ud * c;
      k.r *= 0.5;
      // turn a little along the wall
      k.psi -= Math.sign(k.psi) * Math.min(Math.abs(k.psi), 0.25);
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
    k.boostT = Math.max(k.boostT, PAD_BOOST);
  }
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
  if (k.drift) {
    // a jump ends the slide without the turbo
    k.drift = 0;
    k.driftT = 0;
    k.driftLvl = 0;
  }
}

function stepAir(t: Track, k: Kart, steer: number) {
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
  }
  if (p[1] < t.minY - 18 || k.airT > 6) {
    k.fallT = FALL_T;
    k.ev |= EV_FALL;
  }
}

/**
 * Did the step from (x0,y0,z0) to (x1,y1,z1) cross the road surface near `near`? Checks the
 * samples from 40 m behind to 60 m ahead: the side of the surface must flip from above to below.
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
  const i0 = Math.floor(t.wrap(near - 40) / DS);
  const steps = Math.round(100 / DS);
  let best: { s: number; d: number } | null = null;
  let bestT = Infinity;
  for (let k = 0; k <= steps; k += 2) {
    const i = (i0 + k) % n;
    const rx = x1 - t.px[i],
      ry = y1 - t.py[i],
      rz = z1 - t.pz[i];
    // along the road: within this sample's stretch
    const along = rx * t.tx[i] + ry * t.ty[i] + rz * t.tz[i];
    if (along < -DS * 1.5 || along > DS * 1.5) continue;
    const h1 = rx * t.ux[i] + ry * t.uy[i] + rz * t.uz[i];
    if (h1 > 0.02) continue;
    const h0 = (x0 - t.px[i]) * t.ux[i] + (y0 - t.py[i]) * t.uy[i] + (z0 - t.pz[i]) * t.uz[i];
    if (h0 < -0.6) continue;
    const d = rx * t.bx[i] + ry * t.by[i] + rz * t.bz[i];
    if (Math.abs(d) > t.wall) continue;
    const dist = Math.abs(along);
    if (dist < bestT) {
      bestT = dist;
      best = { s: t.wrap(i * DS + along), d };
    }
  }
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
  k.d = clamp(d, -t.wall + KART_R * 0.7, t.wall - KART_R * 0.7);
  k.lastS = s;
  k.air = false;
  k.hit = Math.abs(un);
  k.ev |= EV_LAND;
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
  k.drift = k.driftT = k.driftLvl = 0;
  k.boostT = k.spinT = k.tumbleT = 0;
  k.spinA = 0;
  k.ghostT = GHOST_T;
  k.ev |= EV_RESPAWN;
}

/** Hit by something: spin (oil) or tumble (rocket). A shield or a fresh respawn takes it. */
export function hurt(k: Kart, how: 'spin' | 'tumble'): boolean {
  if (k.shieldT > 0 || k.ghostT > 0 || k.fallT > 0) {
    k.shieldT = 0;
    return false;
  }
  k.drift = k.driftT = k.driftLvl = 0;
  k.boostT = 0;
  if (how === 'spin') k.spinT = SPIN_T;
  else {
    k.tumbleT = TUMBLE_T;
    k.hopV = 4.5;
    k.hop = 0.001;
  }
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
  if (-vn > 1) me.ev |= EV_BUMP;
  return true;
}

/** Is the kart in a looping right now (for the camera)? */
export const inLoop = (t: Track, k: Kart) => !k.air && (t.flagsAt(k.s) & F_LOOP) !== 0;
