// A synthetic golfer: the sensor stream of a phone that is swung like a golf club.
import {
  qaxis,
  qconj,
  qlog,
  qmul,
  qnorm,
  qrot,
  type Quat,
  type V3,
} from '../../shared/attitude.ts';
import type { ImuSample, RawSample } from '../../shared/bowling-swing.ts';

const n3 = (v: V3): V3 => {
  const l = Math.hypot(...v);
  return [v[0] / l, v[1] / l, v[2] / l];
};

/** quaternion of a rotation matrix given by its columns */
function fromColumns(x: V3, y: V3, z: V3): Quat {
  const m00 = x[0],
    m10 = x[1],
    m20 = x[2],
    m01 = y[0],
    m11 = y[1],
    m21 = y[2],
    m02 = z[0],
    m12 = z[1],
    m22 = z[2];
  const tr = m00 + m11 + m22;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2;
    return qnorm([0.25 * s, (m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s]);
  }
  if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
    return qnorm([(m21 - m12) / s, 0.25 * s, (m01 + m10) / s, (m02 + m20) / s]);
  }
  if (m11 > m22) {
    const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
    return qnorm([(m02 - m20) / s, (m01 + m10) / s, 0.25 * s, (m12 + m21) / s]);
  }
  const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
  return qnorm([(m10 - m01) / s, (m02 + m20) / s, (m12 + m21) / s, 0.25 * s]);
}

export interface Golfer {
  lefty?: boolean;
  /** backswing (deg) */
  top?: number;
  backS?: number;
  downS?: number;
  /** face twist at the impact (deg about the shaft) */
  face?: number;
  /** follow-through (deg) */
  follow?: number;
  hz?: number;
  /** still at the address before the swing (s) */
  still?: number;
}

/**
 * A right-handed golfer: target +y, standing at −x facing +x. The phone is held like the grip:
 * its top along the shaft (down to the ball), the screen towards the back of the swing.
 */
export function swingSamples(o: Golfer = {}): {
  samples: ImuSample[];
  raw: RawSample[];
  q0: Quat;
  N: V3;
} {
  const sx = o.lefty ? -1 : 1;
  const s0 = n3([0.5 * sx, 0, -0.85]);
  // the backswing moves the club head away from the target (−y), for both hands
  const N = n3([-0.85, 0, -0.5 * sx]);
  const py = s0;
  const pz: V3 = [0, -1, 0];
  const px: V3 = [
    py[1] * pz[2] - py[2] * pz[1],
    py[2] * pz[0] - py[0] * pz[2],
    py[0] * pz[1] - py[1] * pz[0],
  ];
  const q0 = fromColumns(px, py, pz);
  const top = ((o.top ?? 200) * Math.PI) / 180;
  const follow = ((o.follow ?? 160) * Math.PI) / 180;
  const backS = o.backS ?? 0.9;
  const downS = o.downS ?? 0.28;
  const face = ((o.face ?? 0) * Math.PI) / 180;
  const hz = o.hz ?? 60;
  const still = o.still ?? 0.7;
  const T = still + backS + 0.06 + downS + 0.4 + 0.6;
  const theta = (t: number): number => {
    let u = t - still;
    if (u <= 0) return 0;
    if (u < backS) return top * (0.5 - 0.5 * Math.cos((Math.PI * u) / backS));
    u -= backS;
    if (u < 0.06) return top;
    u -= 0.06;
    // the downswing accelerates: θ = top·(1 − (u/d)²), then on through the ball
    if (u < downS) return top * (1 - (u / downS) ** 2);
    u -= downS;
    const v0 = (2 * top) / downS;
    const fs = (2 * follow) / v0;
    if (u < fs) return -(v0 * u - (v0 * u * u) / (2 * fs));
    return -follow;
  };
  // the face turns during the downswing only: square at the address, `face` from the impact on
  const downAt = still + backS + 0.06;
  const twist = (t: number) => {
    if (t < downAt) return 0;
    const th = theta(t);
    return th > 0 ? face * (1 - th / top) : face;
  };
  const qAt = (t: number): Quat => qnorm(qmul(qaxis(N, theta(t)), qmul(qaxis(s0, twist(t)), q0)));
  const samples: ImuSample[] = [];
  const raw: RawSample[] = [];
  const dt = 1 / hz;
  for (let t = 0; t < T; t += dt) {
    const a = qAt(t);
    const b = qAt(t + dt);
    const w = qlog(qmul(qconj(a), b)).map((v) => v / dt) as V3;
    const up = qrot(qconj(a), [0, 0, 9.81]);
    const ms = t * 1000;
    samples.push({ t: ms, gx: w[0], gy: w[1], gz: w[2], ax: up[0], ay: up[1], az: up[2] });
    // as the spec orders rotationRate: alpha = z, beta = x, gamma = y
    raw.push({ t: ms, alpha: w[2], beta: w[0], gamma: w[1], ax: up[0], ay: up[1], az: up[2] });
  }
  return { samples, raw, q0, N };
}
