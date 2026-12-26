/**
 * Vollgas – a driver that turns the track ahead into inputs: the bots on the server, and the
 * phone's own kart after the finish line (a lap of honour). It sees what a phone sees (the track
 * and its own kart) and feeds the same physics as a human thumb.
 *
 * - line: towards the inside of the curve ahead, plus its own offset
 * - steering: feed-forward from the curvature (bicycle model) + feedback on heading
 * - speed: brakes when the curve ahead is faster than the grip allows
 * - drifts through long curves
 * - takes a shortcut when it is told to (`cut`)
 */
import {
  DRIFT_G,
  DRIFT_G_STEER,
  G,
  LF,
  LR,
  MU_SIDE,
  steerMax,
  type Input,
  type Kart,
} from './physics.ts';
import { CUT, newFrame, type Track } from './track.ts';

export interface DriverStyle {
  /** 0.8 … 1: share of the grip it dares to use, and of the throttle */
  skill: number;
  /** own lateral offset (m) */
  line: number;
  /** drifts at all */
  drifts: boolean;
}

const FR = newFrame();
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** a curve must go on for this long (s) to be worth a drift */
const LONG_S = 1.2;
/** what the brakes surely do (m/s²) */
const BRAKING = 9;

/**
 * The speed (m/s) a kart may have at `s` to get round every curve it reaches soon: what the tyres
 * hold there (`grip`: the share of it; a good line needs less than the middle of the road, so a
 * bit over 1 works) and what the brakes can take off on the way.
 */
export function safeSpeed(t: Track, s: number, v: number, grip: number): number {
  let max = Infinity;
  for (let x = 2; x <= 12 + (v * v) / (2 * BRAKING); x += 4) {
    const { kg } = t.frame(s + x, FR);
    const there = (MU_SIDE * G * grip) / Math.max(Math.abs(kg), 1e-4);
    max = Math.min(max, there + 2 * BRAKING * Math.max(0, x - 4));
  }
  return Math.sqrt(max);
}

export class Driver {
  style: DriverStyle;
  mode: 'idle' | 'hop' | 'slide' = 'idle';
  timer = 0;
  /** the shortcut to take when it comes by (its index) */
  cut: number | null = null;

  constructor(style: DriverStyle) {
    this.style = style;
  }

  drive(t: Track, k: Kart, dt: number): Input {
    const st = this.style;
    if (k.air) return { steer: 0, gas: 1, brake: false, drift: false };
    const v = Math.max(k.vx, 4);
    // the curve ahead
    let kgNear = 0,
      kgFar = 0;
    t.frame(k.s + 2, FR);
    kgNear = FR.kg;
    let n = 0;
    for (let x = 6; x <= 14 + v * 1.1; x += 4) {
      t.frame(k.s + x, FR);
      kgFar += FR.kg;
      n++;
    }
    kgFar /= n || 1;
    // the line: inside of the curve, but not on the grass
    const cut = t.cutOf(k.s);
    const room = t.roadAt(k.s) - (cut ? 0.9 : 1.2);
    const dWant = clamp(kgFar * 160 + (cut ? 0 : st.line), -room, room);
    const look = 5 + v * 0.45;
    let psiWant = Math.atan2(dWant - k.d, look);
    const fork = cut ? null : this.fork(t, k.s);
    if (fork) {
      psiWant = fork.turn + Math.atan2(fork.d - k.d, look * 0.7);
      kgNear = fork.kg;
    }
    // feed-forward: the wheel angle that drives the road's curve; feedback: heading
    const deltaFF = (LF + LR) * kgNear * (1 + (v * v) / 900);
    const delta = deltaFF + 1.6 * (psiWant - k.psi) - 0.08 * (k.r - kgNear * v);
    let steer = clamp(-delta / steerMax(k.vx), -1, 1);

    const vMax = safeSpeed(t, k.s, v, 1.2 * st.skill);
    const brake = k.vx > vMax + 1.5;
    const gas = k.vx > vMax ? 0 : st.skill;

    // drifting through long curves: idle → hop (button down, steer in) → slide → let go
    let drift = false;
    this.timer -= dt;
    // (not before the curve: a slide turns at once, and from its first metre)
    t.frame(k.s + 2, FR);
    const long =
      !fork &&
      Math.abs(kgFar) > 0.018 &&
      Math.abs(FR.kg) > 0.015 &&
      Math.sign(kgFar) === Math.sign(FR.kg) &&
      this.lasts(t, k.s, v);
    const dir = kgFar > 0 ? 1 : -1;
    if (this.mode === 'idle' && st.drifts && long && k.vx > 14 && this.timer <= 0) {
      this.mode = 'hop';
      this.timer = 0.35;
    }
    if (this.mode === 'hop') {
      if (k.drift) this.mode = 'slide';
      else if (this.timer <= 0) {
        this.mode = 'idle';
        this.timer = 0.8;
      } else {
        drift = true;
        steer = -0.8 * dir;
      }
    }
    if (this.mode === 'slide') {
      const here = FR.kg;
      t.frame(k.s + v * 0.2, FR);
      // (carried out to the edge of the road: the tyres can do that better)
      const out = -k.d * k.drift > t.roadAt(k.s) - 0.4;
      if (!k.drift || fork || out || FR.kg * k.drift < 0.008) {
        this.mode = 'idle';
        this.timer = 0.4;
      } else {
        drift = true;
        // the arc of the road here, corrected towards the line (the way counts, not the nose)
        const way = k.psi + Math.atan2(k.vy, v);
        const g = (v * v * (here + (1.4 * (psiWant - way)) / look)) / G;
        const into = clamp((g * k.drift - DRIFT_G) / DRIFT_G_STEER, -1, 1);
        steer = -into * k.drift;
      }
    }
    return { steer, gas, brake, drift };
  }

  /** Is the curve here long enough for a drift? (a short one is over before the slide turns) */
  private lasts(t: Track, s: number, v: number): boolean {
    const way = Math.sign(t.frame(s + 2, FR).kg);
    for (let x = 6; x <= v * LONG_S; x += 4) if (t.frame(s + x, FR).kg * way < 0.01) return false;
    return true;
  }

  /**
   * At the fork of the shortcut to take: where it runs beside the track (d), where it heads against
   * the track (`turn`, rad) and how much it bends. null: not there.
   */
  private fork(t: Track, s: number): { d: number; turn: number; kg: number } | null {
    const c = this.cut === null ? undefined : t.cuts[this.cut];
    if (!c) return null;
    const x = t.delta(c.s0, s);
    if (x < 0 || x > c.span / 2) return null;
    const at = CUT * (c.i + 1) + x;
    const on = t.across(at, 0, 'wall');
    return on && { d: on.d, turn: on.turn, kg: t.frame(at, FR).kg };
  }
}
