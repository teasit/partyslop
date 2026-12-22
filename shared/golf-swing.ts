/**
 * Golf: the phone is the club. Turns the motion sensors of the phone (gyroscope + accelerometer,
 * optionally the compass) into a golf swing. Runs on the phone; the result (`GolfSwing`) goes to
 * the server, which flies the ball (server/games/golf/sim.ts).
 *
 * How the phone is held: like the grip of the club, in the hands (or the right hand), the thumb on
 * the screen – the top of the phone points along the shaft down to the ball. How exactly does not
 * matter: everything is measured relative to the address (the still phone before the swing).
 *
 * Model:
 * - `Attitude` keeps the orientation of the phone as a quaternion (phone → world, z up): the gyro
 *   is integrated, and while the phone is calm the accelerometer pulls the tilt back to gravity
 *   (a Mahony filter). The yaw is free – everything is relative to the address.
 * - The address: the thumb on the screen, the phone held still → q0. From there every rotation is
 *   turned into world coordinates.
 * - The swing plane: a golf swing turns the club about one axis (the normal of the swing plane).
 *   It is the principal axis of the turning (Σ ω ωᵀ over backswing and downswing), so it does not
 *   depend on how the phone sits in the hand. The swing angle θ is the turn about this axis
 *   (+ = backswing), integrated – a full swing turns the club well over 180°.
 * - The club is the "down" direction within the swing plane at the address (the shaft from the
 *   hands to the ball); the target line is where the club head moves at the bottom of the swing.
 * - Impact: θ crosses 0 again after the top of the backswing. There:
 *   - club speed = the turning rate about the swing axis (rad/s)
 *   - face = how far the face (the target direction at the address, fixed on the phone) points
 *     right (+) or left (−) of the target line
 *   - path = where the club head moves: right (+, in-to-out for a right-hander) or left of it
 *   - contact = how far the shaft is off its address line (out of the plane: thin or fat)
 *   - tempo = backswing time / downswing time (good players: about 3 : 1)
 *   - follow-through = how far the club swings on after the impact
 * - A swing that stops at the ball (a waggle) is no shot; a swing through the ball is.
 *
 * Browsers disagree on the order of the rotationRate axes (see shared/bowling-swing.ts). The
 * calibration at the start finds it: the gyro, integrated from the address to the top of a slow
 * backswing, must turn gravity exactly as the accelerometer saw it.
 */
import {
  UP,
  DEG,
  add,
  clamp,
  cross,
  dot,
  len,
  norm,
  scale,
  sub,
  qconj,
  qfromTo,
  qlog,
  qrot,
  qslerp,
  STILL_RATE,
  CALM_ACCEL,
  Attitude,
  type V3,
  type Quat,
} from './attitude.ts';
import { sampleOf, G, type AxisOrder, type ImuSample, type RawSample } from './bowling-swing.ts';

/** The part of v across the (unit) axis n, normalized; null when v is (nearly) along n. */
function across(v: V3, n: V3): V3 | null {
  const p = sub(v, scale(n, dot(v, n)));
  return len(p) < 0.15 ? null : norm(p);
}
/** Horizontal part of v, normalized (null: v points straight up or down). */
const horizontal = (v: V3): V3 | null => {
  const l = Math.hypot(v[0], v[1]);
  return l < 1e-3 ? null : [v[0] / l, v[1] / l, 0];
};

/** The largest eigenvector of a symmetric 3×3 matrix (power iteration from `start`). */
function principal(m: number[], start: V3): V3 {
  let v = norm(start);
  for (let i = 0; i < 30; i++) {
    const w: V3 = [
      m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
      m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
      m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
    ];
    const l = len(w);
    if (l < 1e-12) return v;
    v = scale(w, 1 / l);
  }
  return v;
}

// ------------------------------------------------------------------ the swing

/** What the phone sends after a swing (all measured, the server clamps and maps it). */
export interface GolfSwing {
  /** turning rate of the club about the swing axis at the impact (rad/s) */
  rate: number;
  /** face at the impact: degrees right (+) or left (−) of the target line */
  face: number;
  /** club path at the impact: degrees right (+) or left (−) of the target line */
  path: number;
  /** quality of the contact, 0 … 1 (1: the shaft was exactly where it was at the address) */
  contact: number;
  strike: 'pure' | 'thin' | 'fat';
  /** backswing in degrees (how far the club turned back) */
  top: number;
  /** follow-through in degrees past the impact */
  follow: number;
  /** backswing time / downswing time */
  tempo: number;
  /** a left-handed swing */
  lefty: boolean;
  /** played with the on-screen meter (no sensors) */
  meter?: boolean;
}

/** The swing for the TV, which plays it on from the live club: the club angle (deg) every TRACE_MS, and where the impact is. */
export interface SwingTrace {
  th: number[];
  impact: number;
}
export const TRACE_MS = 25;

/** A swing with this backswing counts as "followed through" from here on (deg past the impact). */
export const followMin = (top: number) => Math.max(25, 0.25 * top);

/**
 * A recorded swing for the TV that ends while the club still moves (the shot goes out right after
 * the impact): lets the club swing on and come to rest. Finished swings stay as they are.
 */
export function swingOut(tr: SwingTrace, putt: boolean): SwingTrace {
  const n = tr.th.length;
  if (n < 3) return tr;
  const last = tr.th[n - 1];
  // degrees per step at the end
  const v = (tr.th[n - 3] - last) / 2;
  const top = Math.max(...tr.th.slice(0, tr.impact + 1));
  const way = last + (putt ? top : clamp(top, 60, 200));
  if (v < (putt ? 0.5 : 1.5) || way < 3) return tr;
  const th = [...tr.th];
  for (let i = 1; i <= 60; i++) {
    const left = way * Math.exp((-v * i) / way);
    th.push(Math.round(last - way + left));
    if (left < 1) break;
  }
  return { th, impact: tr.impact };
}

/**
 * Where the TV takes over from the live club: the (fractional) place in the downswing of the trace
 * at which the club is right now, so that the live swing runs on into the ball. `liveTop`: how far
 * the live club went back; if the TV hardly saw the backswing, the swing starts from its top.
 */
export function takeOver(tr: SwingTrace, live: number, liveTop: number): number {
  let top = 0;
  for (let i = 0; i <= tr.impact; i++) if (tr.th[i] > tr.th[top]) top = i;
  if (liveTop < tr.th[top] * 0.4) return top;
  for (let i = tr.impact; i > top; i--) {
    const a = tr.th[i - 1];
    const b = tr.th[i];
    if (live <= b) return i;
    if (live < a) return i - (live - b) / (a - b);
  }
  return top;
}

export type SwingState = 'settling' | 'address' | 'back' | 'down' | 'follow' | 'done' | 'cancelled';
export type SwingEvent = 'address' | 'back' | 'top' | 'impact' | 'done' | 'waggle';

/** this long still → the address */
export const ADDRESS_MS = 450;
/** the backswing has started (rad from the address) */
const START_RAD = 0.12;
/** the swing goes on this long after the impact at most (ms) */
export const FOLLOW_MAX_MS = 650;
/** a club passing the ball at least this fast (rad/s) is always a shot, even when it stops after */
const SURE_RATE = 3.5;

/** Settings from the calibration (per phone). */
export interface SwingCalib {
  /** swing axis in phone coordinates at the address (+ = backswing) */
  axis: V3 | null;
  /** how far the calibration backswing went (deg) */
  top: number;
}

interface Snap {
  t: number;
  q: Quat;
  /** world rotation rate */
  w: V3;
}

/**
 * One swing, from pressing the screen to the follow-through. Feed it every sensor sample;
 * `push` returns what happened. While swinging, `theta` is the live club angle (rad).
 */
export class SwingSession {
  state: SwingState = 'settling';
  att = new Attitude();
  calib: SwingCalib;
  /** world snapshots since the address */
  snaps: Snap[] = [];
  q0: Quat = [1, 0, 0, 0];
  addressAt = 0;
  stillSince: number | null = null;
  /** live estimate of the swing axis (world) and the angle about it */
  axis: V3 | null = null;
  theta = 0;
  thetaMax = 0;
  thetaMin = 0;
  impactAt: number | null = null;
  impactRate = 0;
  cov = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  rotAcc: V3 = [0, 0, 0];
  lastT: number | null = null;

  constructor(recent: ImuSample[], calib: SwingCalib) {
    this.calib = calib;
    // warm up: start from the average gravity, then run the recent samples through
    const n = Math.min(recent.length, 12);
    if (n) {
      const tail = recent.slice(-n);
      const a = tail.reduce<V3>((s, x) => add(s, [x.ax, x.ay, x.az]), [0, 0, 0]);
      this.att.init(a, tail[0].t);
      for (const s of tail.slice(1)) this.att.push(s);
    }
  }

  /** The live club angle in degrees (0 = address, + = backswing). */
  get deg() {
    return this.theta * DEG;
  }

  /** Starts (again) from the current, still orientation. */
  private address(t: number) {
    this.q0 = [...this.att.q];
    this.addressAt = t;
    this.snaps = [];
    this.theta = 0;
    this.thetaMax = 0;
    this.thetaMin = 0;
    this.cov = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    this.rotAcc = [0, 0, 0];
    this.impactAt = null;
    this.axis = this.calib.axis ? norm(qrot(this.q0, this.calib.axis)) : null;
  }

  push(s: ImuSample): SwingEvent[] {
    const out: SwingEvent[] = [];
    if (this.state === 'done' || this.state === 'cancelled') return out;
    // during the swing the accelerometer is full of swing forces: gyro only
    const swinging = this.state === 'back' || this.state === 'down' || this.state === 'follow';
    this.att.gain = swinging ? 0 : 2;
    this.att.push(s);
    const dt = this.lastT === null ? 0 : clamp((s.t - this.lastT) / 1000, 0, 0.1);
    this.lastT = s.t;
    const wb: V3 = [s.gx, s.gy, s.gz];
    const rate = len(wb);
    const calm = rate < STILL_RATE && Math.abs(Math.hypot(s.ax, s.ay, s.az) - G) < CALM_ACCEL;
    if (calm) this.stillSince ??= s.t;
    else this.stillSince = null;

    if (this.state === 'settling') {
      if (this.stillSince !== null && s.t - this.stillSince >= ADDRESS_MS) {
        this.state = 'address';
        this.address(s.t);
        out.push('address');
      }
      return out;
    }

    const w = qrot(this.att.q, wb);
    if (this.state === 'address') {
      // still at the address: it starts from here (the last calm moment before the takeaway)
      if (calm) {
        this.address(s.t);
        return out;
      }
      this.snaps.push({ t: s.t, q: [...this.att.q], w });
      this.rotAcc = add(this.rotAcc, scale(w, dt));
      if (len(this.rotAcc) > START_RAD) {
        this.state = 'back';
        out.push('back');
        // the axis so far: the calibration's, else the turn up to now
        const dir = norm(this.rotAcc);
        if (!this.axis || dot(this.axis, dir) < 0.3) this.axis = dir;
        this.theta = dot(this.rotAcc, this.axis);
      }
      return out;
    }

    this.snaps.push({ t: s.t, q: [...this.att.q], w });
    if (this.snaps.length > 1200) this.snaps.splice(0, 200);
    // the swing axis: principal axis of the turning so far, + = the backswing direction
    if (this.state === 'back') {
      const c = this.cov;
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) c[i * 3 + j] += w[i] * w[j] * dt;
      this.rotAcc = add(this.rotAcc, scale(w, dt));
      if (rate > 1) {
        let ax = principal(c, this.axis ?? this.rotAcc);
        if (dot(ax, this.rotAcc) < 0) ax = scale(ax, -1);
        this.axis = ax;
      }
    }
    const axis = this.axis ?? norm(this.rotAcc);
    const dth = dot(w, axis);
    const prev = this.theta;
    this.theta += dth * dt;

    if (this.state === 'back') {
      if (this.theta > this.thetaMax) this.thetaMax = this.theta;
      // turning forward again, clearly below the top: the downswing
      if (dth < -0.4 && this.theta < this.thetaMax - 0.05) {
        this.state = 'down';
        out.push('top');
      } else if (this.thetaMax < 0.25 && calm && this.theta < 0.05) {
        // a little wobble that came back to rest: still the address
        this.state = 'address';
        this.address(s.t);
        out.push('waggle');
      }
      return out;
    }
    if (this.state === 'down') {
      if (this.theta > this.thetaMax) {
        // back up again: still the backswing
        this.thetaMax = this.theta;
        this.state = 'back';
        return out;
      }
      if (prev > 0 && this.theta <= 0) {
        const f = prev / (prev - this.theta || 1);
        this.impactAt = (this.snaps[this.snaps.length - 2]?.t ?? s.t) + f * dt * 1000;
        this.impactRate = -dth;
        this.thetaMin = this.theta;
        this.state = 'follow';
        out.push('impact');
      } else if (calm) {
        // stopped before the ball: no shot, address again
        this.state = 'address';
        this.address(s.t);
        out.push('waggle');
      }
      return out;
    }
    // follow-through
    if (this.theta < this.thetaMin) this.thetaMin = this.theta;
    const since = s.t - (this.impactAt ?? s.t);
    if (since > FOLLOW_MAX_MS || (since > 250 && Math.abs(dth) < 1)) {
      if (this.impactRate >= SURE_RATE || -this.thetaMin >= this.shotRad()) {
        this.state = 'done';
        out.push('done');
      } else {
        // a waggle through the ball and back: no shot
        this.state = 'address';
        this.address(s.t);
        out.push('waggle');
      }
    }
    return out;
  }

  /** Lifting the thumb: only before the swing started it cancels. */
  lift(): boolean {
    if (this.state === 'settling' || this.state === 'address') {
      this.state = 'cancelled';
      return true;
    }
    return false;
  }

  /**
   * The shot as early as possible: right after the impact, as soon as the rest of the follow-through
   * can't change it any more (it is a shot, and – except for a putt – followed through). null: not
   * yet; a club that is stopped at the ball is only decided with 'done'.
   */
  strike(putt = false): { swing: GolfSwing; trace: SwingTrace } | null {
    if (this.state === 'done') return this.result();
    if (this.state !== 'follow' || this.impactAt === null) return null;
    const past = -this.thetaMin;
    if (putt) {
      if (this.impactRate < SURE_RATE && past < this.shotRad()) return null;
    } else if (past * DEG < followMin(this.thetaMax * DEG)) return null;
    const r = analyseSwing(this.q0, this.snaps, this.axis);
    return r && (putt || r.swing.follow >= followMin(r.swing.top)) ? r : null;
  }

  /** a slow club is a shot once it is this far (rad) past the ball */
  private shotRad() {
    return Math.min(0.17, 0.3 * this.thetaMax);
  }

  /** The measured swing (after 'done'), computed again from the snapshots with the final axis. */
  result(): { swing: GolfSwing; trace: SwingTrace } | null {
    if (this.state !== 'done' || this.impactAt === null) return null;
    const hint = this.axis ?? (this.calib.axis ? qrot(this.q0, this.calib.axis) : null);
    return analyseSwing(this.q0, this.snaps, hint);
  }
}

/**
 * Measures a swing from the address orientation q0 and the world snapshots after it (takeaway to
 * follow-through). `hint`: the swing axis seen during the backswing (world) – it gives the sign.
 */
export function analyseSwing(
  q0: Quat,
  snaps: Snap[],
  hint: V3 | null,
): { swing: GolfSwing; trace: SwingTrace } | null {
  if (snaps.length < 4) return null;
  // the swing axis: principal axis of all the turning (backswing + downswing)
  const c = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  let acc: V3 = [0, 0, 0];
  for (let i = 1; i < snaps.length; i++) {
    const dt = (snaps[i].t - snaps[i - 1].t) / 1000;
    const w = snaps[i].w;
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) c[a * 3 + b] += w[a] * w[b] * dt;
  }
  // the sign: the backswing is +. The live axis of the session knows it; else the first motion.
  for (let i = 1; i < snaps.length && len(acc) < 0.1; i++)
    acc = add(acc, scale(snaps[i].w, (snaps[i].t - snaps[i - 1].t) / 1000));
  let N = principal(c, hint ?? acc);
  if (dot(N, hint ?? acc) < 0) N = scale(N, -1);

  // θ over time
  const th: number[] = [0];
  for (let i = 1; i < snaps.length; i++)
    th.push(th[i - 1] + dot(snaps[i].w, N) * ((snaps[i].t - snaps[i - 1].t) / 1000));
  // the top: the highest θ before the club came back down through 0
  let top = 0;
  let topI = 0;
  let imp = -1;
  for (let i = 1; i < th.length; i++) {
    if (th[i] > th[top]) top = i;
    if (th[top] > 0.03 && th[i - 1] > 0 && th[i] <= 0) {
      imp = i;
      topI = top;
      break;
    }
  }
  if (imp < 0) return null;
  const f = th[imp - 1] / (th[imp - 1] - th[imp] || 1);
  const tImp = snaps[imp - 1].t + f * (snaps[imp].t - snaps[imp - 1].t);
  const qImp = qslerp(snaps[imp - 1].q, snaps[imp].q, f);
  const wImp = add(scale(snaps[imp - 1].w, 1 - f), scale(snaps[imp].w, f));
  const rate = Math.max(0, -dot(wImp, N));

  // the club at the address: "down" within the swing plane; the target: where the head moves at the bottom
  const down: V3 = [0, 0, -1];
  const s0 = across(down, N) ?? norm(qrot(q0, [0, -1, 0]));
  const t0 = horizontal(cross(s0, N)) ?? [0, 1, 0];
  const right = cross(t0, UP);
  // the shaft and the face are fixed on the phone
  const sBody = qrot(qconj(q0), s0);
  const fBody = qrot(qconj(q0), t0);
  const sImp = qrot(qImp, sBody);
  const fImp = qrot(qImp, fBody);
  const fh = horizontal(fImp) ?? t0;
  const face = Math.atan2(dot(fh, right), dot(fh, t0)) * DEG;
  const v = cross(wImp, sImp);
  const vh = horizontal(v) ?? t0;
  const path = Math.atan2(dot(vh, right), dot(vh, t0)) * DEG;
  // contact: the shaft at the impact against the shaft at the address
  const off = Math.acos(clamp(dot(norm(sImp), s0), -1, 1)) * DEG;
  const contact = clamp(1 - Math.max(0, off - 4) / 16, 0, 1);
  const steeper = -sImp[2] / len(sImp) > -s0[2];
  const strike: GolfSwing['strike'] = off <= 4 ? 'pure' : steeper ? 'fat' : 'thin';
  // follow-through
  let low = 0;
  for (let i = imp; i < th.length; i++) low = Math.min(low, th[i]);
  // the takeaway: where θ passed 10 % of the top
  let start = 0;
  for (let i = 0; i <= topI; i++)
    if (th[i] >= th[topI] * 0.1) {
      start = i;
      break;
    }
  const backMs = Math.max(1, snaps[topI].t - snaps[start].t);
  const downMs = Math.max(1, tImp - snaps[topI].t);
  const lefty = dot(horizontal(s0) ?? right, right) < 0;

  // the trace for the TV: θ every TRACE_MS from a little before the takeaway to the end
  const t0ms = snaps[Math.max(0, start - 3)].t;
  const tEnd = snaps[snaps.length - 1].t;
  const trace: number[] = [];
  let j = 0;
  for (let t = t0ms; t <= tEnd && trace.length < 400; t += TRACE_MS) {
    while (j < snaps.length - 2 && snaps[j + 1].t < t) j++;
    const a = snaps[j];
    const b = snaps[Math.min(j + 1, snaps.length - 1)];
    const k = b.t > a.t ? clamp((t - a.t) / (b.t - a.t), 0, 1) : 0;
    trace.push(Math.round((th[j] + (th[Math.min(j + 1, th.length - 1)] - th[j]) * k) * DEG));
  }
  const r1 = (x: number) => Math.round(x * 10) / 10;
  return {
    swing: {
      rate: Math.round(rate * 100) / 100,
      face: r1(face),
      path: r1(path),
      contact: Math.round(contact * 100) / 100,
      strike,
      top: Math.round(th[topI] * DEG),
      follow: Math.round(-low * DEG),
      tempo: r1(backMs / downMs),
      lefty,
    },
    trace: { th: trace, impact: clamp(Math.round((tImp - t0ms) / TRACE_MS), 0, trace.length - 1) },
  };
}

// ------------------------------------------------------------------ calibration

/** The turn between two poses in the phone's coordinates at the first one: axis and degrees. */
export function turnBetween(samples: ImuSample[]): { axis: V3; deg: number } | null {
  if (samples.length < 4) return null;
  const att = new Attitude();
  att.q = [1, 0, 0, 0];
  for (let i = 1; i < samples.length; i++) {
    const s = samples[i];
    att.step([s.gx, s.gy, s.gz], clamp((s.t - samples[i - 1].t) / 1000, 0, 0.1));
  }
  const r = qlog(att.q);
  const deg = len(r) * DEG;
  return deg < 1 ? null : { axis: norm(r), deg };
}

/**
 * The stance from the calibration, all in phone coordinates at the address: `up` (from gravity)
 * and the swing axis (+ = backswing). Gives the target direction (where the club head moves at
 * the bottom of the swing) and whether it is a left-handed swing.
 */
export function stanceOf(up: V3, axis: V3): { target: V3; lefty: boolean } | null {
  const u = norm(up);
  const n = norm(axis);
  const s0 = across(scale(u, -1), n);
  if (!s0) return null;
  const tRaw = cross(s0, n);
  const t = sub(tRaw, scale(u, dot(tRaw, u)));
  if (len(t) < 1e-3) return null;
  const target = norm(t);
  const right = cross(target, u);
  const sh = sub(s0, scale(u, dot(s0, u)));
  return { target, lefty: dot(sh, right) < 0 };
}

/**
 * Compass heading (degrees from north, clockwise) of a direction given in phone coordinates,
 * from the absolute device orientation (W3C deviceorientation: R = Rz(α) · Rx(β) · Ry(γ), earth
 * frame x east, y north, z up). null: the direction points (nearly) straight up or down.
 */
export function headingOf(v: V3, alpha: number, beta: number, gamma: number): number | null {
  const a = alpha / DEG,
    b = beta / DEG,
    g = gamma / DEG;
  const ca = Math.cos(a),
    sa = Math.sin(a),
    cb = Math.cos(b),
    sb = Math.sin(b),
    cg = Math.cos(g),
    sg = Math.sin(g);
  // rows of R = Rz(a) Rx(b) Ry(g)
  const r0: V3 = [ca * cg - sa * sb * sg, -cb * sa, ca * sg + cg * sa * sb];
  const r1: V3 = [cg * sa + ca * sb * sg, ca * cb, sa * sg - ca * cg * sb];
  const east = dot(r0, v);
  const north = dot(r1, v);
  if (Math.hypot(east, north) < 0.2) return null;
  return (((Math.atan2(east, north) * DEG) % 360) + 360) % 360;
}

/** Difference of two headings in −180 … 180. */
export const headingDiff = (a: number, b: number) => ((((a - b) % 360) + 540) % 360) - 180;
