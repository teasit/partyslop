/**
 * Vollgas – a kart that revs on the grid, as numbers over time (the scene moves it by them:
 * client/games/kart/scene.ts). The brakes hold the front wheels, the engine already turns the rear
 * ones: they spin on the spot, and the tail sways a little from side to side. Only for the eye.
 */

/** the rear tyres at full revs (m/s): fast, but their spokes can still be followed */
const SPIN_V = 11;
/** how far the tail swings out and the body rolls at full revs (rad) */
const SWAY = 0.045;
const ROLL = 0.035;

export interface Burnout {
  /** how fast the rear tyres turn on the spot (m/s) */
  spin: number;
  /** the kart turned around its front axle (rad, + = left) */
  yaw: number;
  /** the body's roll (rad, + = to the right) */
  lean: number;
}

const STILL: Burnout = { spin: 0, yaw: 0, lean: 0 };

/** A kart revved up `rev` (0 … 1) at `t` seconds; `phase`: so that no two sway in step. */
export function burnoutAt(rev: number, t: number, phase = 0): Burnout {
  if (rev <= 0) return STILL;
  // two swings that never quite meet: it looks like a fight, not like a pendulum
  const swing = (p: number) => 0.6 * Math.sin(t * 7.3 + p) + 0.4 * Math.sin(t * 11.9 + p * 1.7);
  return {
    spin: SPIN_V * Math.sqrt(rev),
    yaw: SWAY * rev * swing(phase),
    lean: ROLL * rev * swing(phase - 0.8),
  };
}
