/**
 * Kanu-Cup: the phone as a paddle. Turns the motion sensors into the way the hands pull the paddle
 * through the water. Runs on the phone; the pieces of the way (`PaddleStep.d`) go to the server,
 * where every metre pushes the boat by the same amount.
 *
 * Model:
 * - `Attitude` keeps the phone's orientation (gyro, pulled towards gravity while the phone is calm).
 * - The tilt only chooses the side: `leanOf` the calibrated poses. In the middle nothing counts.
 * - The stroke axis: from the left to the right pose the phone turns about the axis that points
 *   forward/back, so left × right (gravity on the phone) points back to the player, whatever the
 *   grip. It is fixed in the world, level, when a stroke starts.
 * - The acceleration along that axis is integrated to a speed and a way. A level axis has no part
 *   of gravity, only the error of the tilt (2° → 0.34 m/s² → 4 cm after 0.5 s, 17 cm after 1 s).
 *   Hands go back and forth, so the mean of the acceleration is such an error too: it is taken off.
 *   Every stroke starts again from the hand's turning point, where the speed is 0, and the way
 *   back ends at a turning point as well: an absolute position would drift too far.
 *
 * States: `idle` (no side) → tilt held for `holdMs` → `ready` → the hand moves back faster than
 * `startV` → `pull` (the way back counts) → turning point → `return` (nothing counts) → the hand has
 * come back, or `returnMs` are over → `ready` / `idle`.
 */
import { Attitude, STILL_RATE, cross, dot, len, norm, qrot, type V3 } from './attitude.ts';
import type { ImuSample } from './bowling-swing.ts';
import { leanOf, type Calibration } from './games/kanu.ts';

/** What can be tuned with recordings (training mode). */
export const PADDLE = {
  /** the phone is on a side from this far on the way to its calibrated pose … */
  enter: 0.6,
  /** … until it is back below this */
  leave: 0.3,
  /** changing sides soon after a stroke needs a fuller tilt (swinging back too far is none) */
  enterSwitch: 0.85,
  switchMs: 1000,
  /** the tilt must be held this long before a stroke can start (ms) */
  holdMs: 80,
  /** a stroke starts when the hand moves back this fast (m/s) */
  startV: 0.25,
  /** the speed fades away slowly (s), so errors don't pile up */
  fade: 0.6,
  /** the mean acceleration over this time (s) is an error of the tilt: hands go back and forth */
  bias: 0.8,
  /** a shorter stroke doesn't count (m), a longer one counts from its start: shaking is no paddling */
  minWay: 0.08,
  /** a stroke ends after this long (ms) or this far (m, an arm's length) at the latest */
  pullMs: 1800,
  maxWay: 0.9,
  /** the hand must come back by this part of the stroke before the next one */
  back: 0.3,
  /** … or after this long (ms) */
  returnMs: 1000,
  /** the phone rests when nothing moves for this long (ms) */
  stillMs: 350,
};
export type PaddleParams = typeof PADDLE;

export type PaddleState = 'idle' | 'ready' | 'pull' | 'return';
type Side = -1 | 0 | 1;

export interface PaddleStep {
  /** the side of a stroke that counts from now on (0: no new stroke) */
  start: Side;
  /** the side of the stroke that is going on */
  side: Side;
  /** how far the paddle was pulled back since the last sample (m) */
  d: number;
}

/** below this acceleration along the axis (m/s²) the phone may be at rest */
const STILL_ACCEL = 0.3;

export class PaddleTracker {
  state: PaddleState = 'idle';
  /** -1.5 left … 1.5 right */
  lean = 0;
  /** speed along the stroke axis (m/s, + = back towards the player) */
  v = 0;
  /** the hand's speed (level, in the world) and the mean acceleration that is taken off */
  private vel: V3 = [0, 0, 0];
  private bias: V3 = [0, 0, 0];
  /** how far the hand has been going back on the tilted side (m): the start of a stroke */
  private run = 0;
  /** how far the current stroke went (m) */
  way = 0;

  private cal: Calibration;
  private p: PaddleParams;
  private att = new Attitude();
  /** towards the player: on the phone, and level in the world for the current stroke */
  private axis: V3;
  private world: V3 = [0, 0, 0];
  private t: number | null = null;
  private stateAt = 0;
  private movedAt = 0;
  /** when the current stroke started */
  private pullAt = 0;
  /** the side the phone is tilted to, and since when */
  private tilt: Side = 0;
  private tiltAt = 0;
  /** the side of the current or last stroke, and when it ended */
  private side: Side = 0;
  private endAt = -Infinity;
  /** how far the hand came back after the stroke (m) */
  private came = 0;

  constructor(cal: Calibration, params: Partial<PaddleParams> = {}) {
    this.cal = cal;
    this.p = { ...PADDLE, ...params };
    this.axis = norm(cross(norm(cal.left), norm(cal.right)));
  }

  push(s: ImuSample): PaddleStep {
    const { p } = this;
    const t = s.t;
    const dt = this.t === null ? 0 : Math.max(0, Math.min(0.1, (t - this.t) / 1000));
    this.t = t;
    this.att.push(s);
    this.lean = leanOf(this.cal, this.att.up()).lean;
    this.setTilt(t);

    if (this.state === 'idle' || this.state === 'ready') {
      const b = qrot(this.att.q, this.axis);
      this.world = norm([b[0], b[1], 0]);
    }
    const before = this.v;
    const a = qrot(this.att.q, [s.ax, s.ay, s.az]);
    const acc: V3 = [0, 0, 0];
    for (const i of [0, 1]) {
      this.bias[i] += (a[i] - this.bias[i]) * Math.min(1, dt / p.bias);
      acc[i] = a[i] - this.bias[i];
      this.vel[i] = this.vel[i] * Math.exp(-dt / p.fade) + acc[i] * dt;
    }
    if (this.still(s, len(acc))) this.vel = [0, 0, 0];
    this.v = dot(this.vel, this.world);
    const d = Math.max(0, ((before + this.v) / 2) * dt);
    this.run = this.tilt && this.v > 0 ? this.run + d : 0;

    const held = this.tilt !== 0 && t - this.tiltAt >= p.holdMs;
    const step: PaddleStep = { start: 0, side: 0, d: 0 };
    switch (this.state) {
      case 'idle':
        if (held) this.go('ready', t);
        break;
      case 'ready':
        if (!held) this.go('idle', t);
        else if (this.v > p.startV) {
          this.side = this.tilt;
          this.way = 0;
          this.add(this.run, step);
          this.pullAt = t;
          this.go('pull', t);
        }
        break;
      case 'pull':
        this.add(d, step);
        if (
          this.v <= 0 ||
          this.tilt === -this.side ||
          this.way >= p.maxWay ||
          t - this.pullAt > p.pullMs
        ) {
          this.came = 0;
          this.endAt = t;
          this.go('return', t);
        }
        break;
      case 'return':
        this.came += Math.max(0, -this.v) * dt;
        // the phone leaves the side: the hands are on their way to the next stroke
        if (this.tilt !== this.side) this.go('idle', t);
        else if (this.v > 0 && this.came >= this.way * p.back) this.go(held ? 'ready' : 'idle', t);
        else if (t - this.stateAt > p.returnMs) this.go(held ? 'ready' : 'idle', t);
        break;
    }
    return step;
  }

  /** The stroke goes on by `d` metres; they count once it is long enough. */
  private add(d: number, step: PaddleStep) {
    const { minWay, maxWay } = this.p;
    const was = this.way;
    this.way = Math.min(maxWay, was + d);
    if (this.way < minWay) return;
    step.side = this.side;
    if (was < minWay) step.start = this.side;
    step.d = this.way - (was < minWay ? 0 : was);
  }

  private go(state: PaddleState, t: number) {
    this.state = state;
    this.stateAt = t;
  }

  private setTilt(t: number) {
    const { p, lean } = this;
    if (this.tilt && lean * this.tilt > p.leave) return;
    const enter = (s: Side) =>
      this.side === -s && t - this.endAt < p.switchMs ? p.enterSwitch : p.enter;
    const now: Side = lean <= -enter(-1) ? -1 : lean >= enter(1) ? 1 : 0;
    if (now !== this.tilt) this.tiltAt = t;
    this.tilt = now;
  }

  /** The phone rests: it neither turns nor speeds up along the axis for a while. */
  private still(s: ImuSample, acc: number): boolean {
    if (len([s.gx, s.gy, s.gz]) > STILL_RATE || Math.abs(acc) > STILL_ACCEL) this.movedAt = s.t;
    return s.t - this.movedAt > this.p.stillMs;
  }
}
