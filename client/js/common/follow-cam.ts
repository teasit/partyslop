/**
 * The camera of a field that is bigger than the screen (/js/ui/phoneview.js): it eases after a
 * point, usually the own player. The first point and a jump (a respawn, the other side of an open
 * edge) are taken at once; without a point it stays where it is. The units are the game's own.
 *
 *   const cam = new FollowCam({ snap: 150 });
 *   const at = cam.update(dt, headOf(me));   // every frame: the middle of the picture, or null
 */
export interface FollowCamOptions {
  /** how fast it catches up (1/s) */
  ease?: number;
  /** further away than this is a jump, not a move (default: never) */
  snap?: number;
}

export class FollowCam {
  /** the middle of the picture; null: nothing to follow yet */
  at: [number, number] | null = null;
  private ease: number;
  private snap: number;

  constructor({ ease = 14, snap = Infinity }: FollowCamOptions = {}) {
    this.ease = ease;
    this.snap = snap;
  }

  /** Moves on by `dt` seconds towards `to`; the middle of the picture for this frame. */
  update(dt: number, to: readonly [number, number] | null | undefined): [number, number] | null {
    if (!to) return this.at;
    const [x, y] = to;
    const [cx, cy] = this.at ?? to;
    const jump = Math.hypot(x - cx, y - cy) > this.snap;
    const k = jump ? 1 : 1 - Math.exp(-dt * this.ease);
    this.at = [cx + (x - cx) * k, cy + (y - cy) * k];
    return this.at;
  }
}
