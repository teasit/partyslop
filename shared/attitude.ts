/**
 * The orientation of a phone from its motion sensors: vectors, quaternions and the attitude filter.
 * Used by the games that measure a movement (golf-swing.ts, kanu-paddle.ts).
 */
import { G, sampleOf, type AxisOrder, type ImuSample, type RawSample } from './bowling-swing.ts';

export type V3 = [number, number, number];
/** w, x, y, z */
export type Quat = [number, number, number, number];

// ------------------------------------------------------------------ vector maths

export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const norm = (a: V3): V3 => scale(a, 1 / (len(a) || 1));
export const DEG = 180 / Math.PI;
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
export const UP: V3 = [0, 0, 1];

export function qmul(a: Quat, b: Quat): Quat {
  return [
    a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
    a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
    a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
    a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
  ];
}
export const qconj = (q: Quat): Quat => [q[0], -q[1], -q[2], -q[3]];
export function qnorm(q: Quat): Quat {
  const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
}
/** Rotates v by q (q v q*). */
export function qrot(q: Quat, v: V3): V3 {
  const [w, x, y, z] = q;
  // t = 2 · (q.xyz × v)
  const tx = 2 * (y * v[2] - z * v[1]);
  const ty = 2 * (z * v[0] - x * v[2]);
  const tz = 2 * (x * v[1] - y * v[0]);
  return [
    v[0] + w * tx + (y * tz - z * ty),
    v[1] + w * ty + (z * tx - x * tz),
    v[2] + w * tz + (x * ty - y * tx),
  ];
}
export function qaxis(axis: V3, ang: number): Quat {
  const a = norm(axis);
  const s = Math.sin(ang / 2);
  return [Math.cos(ang / 2), a[0] * s, a[1] * s, a[2] * s];
}
/** The shortest rotation that turns unit vector a into unit vector b. */
export function qfromTo(a: V3, b: V3): Quat {
  const d = dot(a, b);
  if (d < -0.999999) {
    // opposite: any perpendicular axis
    const p = Math.abs(a[0]) < 0.9 ? cross(a, [1, 0, 0]) : cross(a, [0, 1, 0]);
    return qaxis(p, Math.PI);
  }
  const c = cross(a, b);
  return qnorm([1 + d, c[0], c[1], c[2]]);
}
export function qslerp(a: Quat, b: Quat, t: number): Quat {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  let bb = b;
  if (d < 0) {
    d = -d;
    bb = [-b[0], -b[1], -b[2], -b[3]];
  }
  if (d > 0.9995)
    return qnorm([
      a[0] + (bb[0] - a[0]) * t,
      a[1] + (bb[1] - a[1]) * t,
      a[2] + (bb[2] - a[2]) * t,
      a[3] + (bb[3] - a[3]) * t,
    ]);
  const th = Math.acos(d);
  const s0 = Math.sin((1 - t) * th) / Math.sin(th);
  const s1 = Math.sin(t * th) / Math.sin(th);
  return [
    a[0] * s0 + bb[0] * s1,
    a[1] * s0 + bb[1] * s1,
    a[2] * s0 + bb[2] * s1,
    a[3] * s0 + bb[3] * s1,
  ];
}
/** Rotation vector (axis × angle) of a unit quaternion. */
export function qlog(q: Quat): V3 {
  const qq = q[0] < 0 ? ([-q[0], -q[1], -q[2], -q[3]] as Quat) : q;
  const s = Math.hypot(qq[1], qq[2], qq[3]);
  if (s < 1e-9) return [0, 0, 0];
  const ang = 2 * Math.atan2(s, qq[0]);
  return [(qq[1] / s) * ang, (qq[2] / s) * ang, (qq[3] / s) * ang];
}

// ------------------------------------------------------------------ attitude

/** below this turning rate (rad/s) the phone counts as still */
export const STILL_RATE = 0.3;
/** |acceleration| this close to g (m/s²): no swing forces, gravity can be trusted */
export const CALM_ACCEL = 1.2;

/**
 * The orientation of the phone (quaternion phone → world, world z up) from the gyroscope, pulled
 * towards gravity by the accelerometer while the phone is calm (Mahony filter, proportional only).
 */
export class Attitude {
  q: Quat = [1, 0, 0, 0];
  t: number | null = null;
  /** how hard gravity pulls (1/s) while the phone is calm */
  gain = 2;

  /** Starts from the gravity of a still phone (acceleration incl. gravity points up). */
  init(a: V3, t: number) {
    this.q = qfromTo(norm(a), UP);
    this.t = t;
  }

  push(s: ImuSample) {
    if (this.t === null) return this.init([s.ax, s.ay, s.az], s.t);
    const dt = clamp((s.t - this.t) / 1000, 0, 0.1);
    this.t = s.t;
    let w: V3 = [s.gx, s.gy, s.gz];
    const a: V3 = [s.ax, s.ay, s.az];
    const rate = len(w);
    const al = len(a);
    if (this.gain > 0 && Math.abs(al - G) < CALM_ACCEL && rate < 2) {
      // calm: the measured "up" pulls the estimate; weaker while the phone turns
      const k = this.gain * (1 - rate / 2);
      const est = qrot(qconj(this.q), UP);
      w = add(w, scale(cross(scale(a, 1 / al), est), k));
    }
    this.step(w, dt);
  }

  /** Turns by the body rate w (rad/s) for dt seconds. */
  step(w: V3, dt: number) {
    const ang = len(w) * dt;
    if (ang < 1e-12) return;
    this.q = qnorm(qmul(this.q, qaxis(w, ang)));
  }

  /** world "up" seen from the phone */
  up(): V3 {
    return qrot(qconj(this.q), UP);
  }
}

/**
 * Which rotationRate axis order fits: integrates the gyro (no gravity help) from a still pose to
 * another still pose and compares where gravity should be with where the accelerometer saw it.
 * Returns the error (degrees) per order.
 */
export function orderErrors(
  raw: RawSample[],
  orders: readonly AxisOrder[],
): Partial<Record<AxisOrder, number>> {
  const out: Partial<Record<AxisOrder, number>> = {};
  if (raw.length < 10) return out;
  const avgUp = (xs: RawSample[]) =>
    norm(xs.reduce<V3>((s, x) => add(s, [x.ax, x.ay, x.az]), [0, 0, 0]));
  const n = Math.min(6, Math.floor(raw.length / 4));
  const upA = avgUp(raw.slice(0, n));
  const upB = avgUp(raw.slice(-n));
  for (const o of orders) {
    const att = new Attitude();
    att.q = qfromTo(upA, UP);
    for (let i = 1; i < raw.length; i++) {
      const s = sampleOf(raw[i], o);
      att.step([s.gx, s.gy, s.gz], clamp((raw[i].t - raw[i - 1].t) / 1000, 0, 0.1));
    }
    out[o] = Math.acos(clamp(dot(att.up(), upB), -1, 1)) * DEG;
  }
  return out;
}
