// A simulated player of Kanu-Cup: what the phone's sensors feel while it is calibrated and paddled.
import { qaxis, qconj, qlog, qmul, qrot, type Quat } from '../../shared/attitude.ts';
import type { ImuSample } from '../../shared/bowling-swing.ts';
import { rng, type Calibration, type Vec3 } from '../../shared/games/kanu.ts';

const D = Math.PI / 180;
const H = 0.004;
const UP: Vec3 = [0, 0, 9.81];
/** how the phone is held: rolled to a side, pitched, and leaning back 50° in the hands */
const held = (roll: number, pitch: number) =>
  qmul(qmul(qaxis([0, 1, 0], roll * D), qaxis([1, 0, 0], pitch * D)), qaxis([1, 0, 0], 50 * D));
const felt = (q: Quat, a: Vec3) => qrot(qconj(q), a);

/** 60 Hz samples of a movement: the attitude and the way forward (m) over time (s). */
function record(seconds: number, pose: (t: number) => Quat, y: (t: number) => number) {
  const noise = rng(1);
  const n = () => (noise() - 0.5) * 0.3;
  const samples: ImuSample[] = [];
  for (let t = 0; t < seconds; t += 1 / 60) {
    const q = pose(t);
    const w = qlog(qmul(qconj(q), pose(t + H)));
    const a = felt(q, [0, (y(t + H) - 2 * y(t) + y(t - H)) / H / H, 9.81]);
    // noise and a small bias, like a real sensor
    samples.push({
      t: t * 1000,
      gx: w[0] / H + 0.01,
      gy: w[1] / H + 0.01,
      gz: w[2] / H - 0.01,
      ax: a[0] + n() + 0.1,
      ay: a[1] + n(),
      az: a[2] + n() - 0.1,
    });
  }
  return samples;
}

const smooth = (u: number) => {
  const k = Math.max(0, Math.min(1, u));
  return k * k * (3 - 2 * k);
};

/** The calibration: still in the middle, to the left, to the right, back (2 s each). */
export const calibrating = () =>
  record(
    8,
    (t) =>
      held(35 * (-smooth((t - 2) / 0.5) + 2 * smooth((t - 4) / 0.5) - smooth((t - 6) / 0.5)), 0),
    () => 0,
  );

/** Strokes with a known way: back towards the player and forth again. */
export function paddler(o: {
  /** the way of every stroke (m), its time there and back (s), how many */
  way: number;
  T: number;
  n: number;
  side: (i: number) => -1 | 0 | 1;
  wobble?: number;
}) {
  const cal: Calibration = {
    mid: felt(held(0, 0), UP),
    left: felt(held(-35, 0), UP),
    right: felt(held(35, 0), UP),
  };
  const t0 = 1.5;
  const inStroke = (t: number) => Math.max(0, Math.min(o.n, (t - t0) / o.T));
  // forward is +y: back by `way` and forth again
  const y = (t: number) => (-o.way / 2) * (1 - Math.cos(2 * Math.PI * inStroke(t)));
  const roll = (t: number) => {
    const u = (t - t0) / o.T + 0.35;
    if (u < 0) return 0;
    const i = Math.min(o.n - 1, Math.floor(u));
    const from = i ? o.side(i - 1) : 0;
    const k = Math.min(1, (u - i) / 0.3);
    return 35 * (from + (o.side(i) - from) * k * k * (3 - 2 * k));
  };
  const pitch = (t: number) => (o.wobble ?? 5) * Math.sin(2 * Math.PI * inStroke(t));
  const samples = record(t0 + o.n * o.T + 1, (t) => held(roll(t), pitch(t)), y);
  return { cal, samples };
}
