/**
 * Screen shake for any game (2D or 3D), the "trauma" way: hits add trauma (0 … 1), it decays
 * over time, and the shake is trauma² × smooth noise – small bumps barely move the picture, a
 * big blast rattles it, and it never jitters frame to frame like plain random offsets.
 *
 *   const shake = new Shake();
 *   shake.add(shake.near(dist, 18));        // an explosion 7 m away
 *   const o = shake.update(dt);             // every frame
 *   container.position.set(o.x * 12, o.y * 12);              // 2D: pixels
 *   shakeCamera(camera, o, 0.35);                            // 3D: metres (3d/fx.ts)
 */

export interface ShakeOffset {
  /** −1 … 1 each, already scaled by trauma² */
  x: number;
  y: number;
  /** a roll angle factor (−1 … 1) */
  roll: number;
}

const NONE: ShakeOffset = { x: 0, y: 0, roll: 0 };

/** smooth 1D noise: a sum of sines with odd periods (no allocation, no state) */
function wobble(t: number, seed: number): number {
  return (
    Math.sin(t * 31.7 + seed) * 0.5 +
    Math.sin(t * 17.3 + seed * 2.1) * 0.3 +
    Math.sin(t * 53.9 + seed * 3.7) * 0.2
  );
}

export class Shake {
  /** 0 … 1 */
  trauma = 0;
  /** trauma lost per second */
  decay: number;
  t = 0;

  constructor(decay = 1.4) {
    this.decay = decay;
  }

  /** Adds trauma (a blast next to you: 1, a far rumble: 0.2). */
  add(amount: number) {
    this.trauma = Math.min(1, this.trauma + Math.max(0, amount));
  }

  /** How much trauma a blast at `dist` adds when it is felt up to `range` (1 right on it, 0 at the range). */
  near(dist: number, range: number, max = 1): number {
    const k = 1 - dist / range;
    return k > 0 ? max * k * k : 0;
  }

  /** Advances the shake; the offset for this frame. */
  update(dt: number): ShakeOffset {
    if (this.trauma <= 0) return NONE;
    this.t += dt;
    const s = this.trauma * this.trauma;
    this.trauma = Math.max(0, this.trauma - this.decay * dt);
    return { x: s * wobble(this.t, 1), y: s * wobble(this.t, 7), roll: s * wobble(this.t, 13) };
  }
}
