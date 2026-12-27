/**
 * The dart throw from the phone's motion sensors (gyroscope + accelerometer, see ImuSample in
 * shared/bowling-swing.ts). The phone is held like a dart: screen towards you, top towards the TV,
 * the thumb on the button.
 *
 * 1. press and hold the button, hold the phone still → `steady` (the pose is the start of the throw;
 *    the gravity vector tells which way is up)
 * 2. pull back and throw: the arm turns fast → `moving`
 * 3. let go of the button at the moment of the throw → `release`; the sensors run on a little
 *    (follow-through), then `result()` measures:
 *    - power: the peak turning speed of the arm / IDEAL_SPEED
 *    - timing: ms from that fastest moment to letting go (late = the dart goes low, early = high)
 *    - side: how far the phone turned left/right (about the vertical) from the start to the release
 *    - shake: how much the hand trembled while it was held still
 *
 * Letting go before the throw cancels it; nothing is thrown.
 */
import type { ImuSample } from './bowling-swing.ts';
import type { ThrowInput } from './games/darts.ts';

/** below this turning speed (rad/s) the hand counts as still */
export const STILL_RAD = 0.35;
/** this long still → ready to throw */
export const STILL_MS = 350;
/** above this the throw has started */
export const MOVE_RAD = 2.2;
/** sensor data after letting go that still belongs to the throw */
export const FOLLOW_MS = 120;
/** the peak turning speed of a good throw (rad/s) – power 1 */
export const IDEAL_SPEED = 10;

export type GripState = 'settling' | 'steady' | 'moving' | 'released';
export type GripEvent = 'steady' | 'unsteady' | 'moving';

const D = 180 / Math.PI;

export class DartGrip {
  samples: ImuSample[] = [];
  state: GripState = 'settling';
  pressAt: number;
  steadyAt: number | null = null;
  moveAt: number | null = null;
  releaseAt: number | null = null;
  /** "up" in phone coordinates while it was held still (unit vector) */
  up: [number, number, number] = [0, 0, 1];
  shake = 0;

  constructor(pressAt: number) {
    this.pressAt = pressAt;
  }

  /** when the hand started to move after it was still (the pull-back), null while still */
  stirAt: number | null = null;

  /** A new sensor sample; returns what changed. */
  push(s: ImuSample): GripEvent | null {
    this.samples.push(s);
    if (this.samples.length > 800) this.samples.splice(0, 200);
    if (this.state === 'moving' || this.state === 'released') return null;
    const w = Math.hypot(s.gx, s.gy, s.gz);
    const win = this.samples.filter((x) => x.t > s.t - STILL_MS && x.t >= this.pressAt);
    const still =
      s.t - this.pressAt >= STILL_MS &&
      win.length >= 3 &&
      win.every((x) => Math.hypot(x.gx, x.gy, x.gz) < STILL_RAD);
    if (this.state === 'settling') {
      if (!still) return null;
      this.state = 'steady';
      this.steadyAt = s.t;
      this.measureRest(win);
      return 'steady';
    }
    // steady: the pull-back starts slowly and has to reach throwing speed within half a second
    if (w > MOVE_RAD) {
      this.state = 'moving';
      this.moveAt = this.stirAt ?? s.t;
      return 'moving';
    }
    if (w > STILL_RAD * 1.5) {
      this.stirAt ??= s.t;
      if (s.t - this.stirAt > 500) {
        // just a wobble, not a throw: settle again
        this.state = 'settling';
        this.stirAt = null;
        return 'unsteady';
      }
    } else if (w < STILL_RAD) {
      this.stirAt = null;
      if (still) this.measureRest(win);
    }
    return null;
  }

  measureRest(win: ImuSample[]) {
    const ax = win.reduce((a, x) => a + x.ax, 0);
    const ay = win.reduce((a, x) => a + x.ay, 0);
    const az = win.reduce((a, x) => a + x.az, 0);
    const n = Math.hypot(ax, ay, az) || 1;
    this.up = [ax / n, ay / n, az / n];
    const rms = Math.sqrt(
      win.reduce((a, x) => a + x.gx * x.gx + x.gy * x.gy + x.gz * x.gz, 0) / win.length,
    );
    this.shake = Math.min(1, rms / STILL_RAD);
  }

  /** The finger lifted: 'throw' when it was during a throw, 'cancel' before. */
  release(t: number): 'throw' | 'cancel' {
    if (this.state !== 'moving') return 'cancel';
    this.state = 'released';
    this.releaseAt = t;
    return 'throw';
  }

  /** The follow-through is recorded. */
  get complete(): boolean {
    const last = this.samples[this.samples.length - 1];
    return this.releaseAt !== null && !!last && last.t >= this.releaseAt + FOLLOW_MS;
  }

  /** What the throw was (null: no throw to measure). */
  result(): ThrowInput | null {
    if (this.releaseAt === null || this.moveAt === null) return null;
    const rel = this.releaseAt;
    const win = this.samples.filter((x) => x.t >= this.moveAt! - 60 && x.t <= rel + FOLLOW_MS);
    if (win.length < 2) return null;
    let peak = win[0];
    let pw = 0;
    for (const x of win) {
      const w = Math.hypot(x.gx, x.gy, x.gz);
      if (w > pw) {
        pw = w;
        peak = x;
      }
    }
    // left/right: the turn about the vertical from the start of the throw to letting go
    // (+ about "up" = counter-clockwise seen from above = to the left)
    const [ux, uy, uz] = this.up;
    let yaw = 0;
    const from = this.samples.filter((x) => x.t >= this.moveAt! - 60 && x.t <= rel);
    for (let i = 1; i < from.length; i++) {
      const a = from[i - 1];
      const b = from[i];
      const dt = Math.min(0.05, (b.t - a.t) / 1000);
      yaw += ((a.gx + b.gx) * ux + (a.gy + b.gy) * uy + (a.gz + b.gz) * uz) * 0.5 * dt;
    }
    const r = (v: number, k = 100) => Math.round(v * k) / k;
    return {
      power: r(pw / IDEAL_SPEED),
      timing: Math.round(rel - peak.t),
      side: r(-yaw * D, 10),
      shake: r(this.shake),
      swipe: false,
    };
  }
}
