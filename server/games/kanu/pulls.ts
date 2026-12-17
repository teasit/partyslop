import { PULL_MAX, PULL_SPEED } from '../../../shared/games/kanu.ts';

/**
 * How far a player can have pulled their paddle: the phone says it, the server allows what hands can
 * do – PULL_MAX at once, and PULL_SPEED on average. `at`: when the player did it (ctx.actedAt), so
 * messages that bunch up on the way still count.
 */
export class PullLimit {
  private left = PULL_MAX;
  private at = -Infinity;

  /** The metres that count of `d` (anything from a phone). */
  take(d: unknown, at: number): number {
    const m = Number(d);
    if (!Number.isFinite(m) || m <= 0) return 0;
    if (at > this.at) {
      this.left = Math.min(PULL_MAX, this.left + ((at - this.at) / 1000) * PULL_SPEED);
      this.at = at;
    }
    const take = Math.min(m, this.left);
    this.left -= take;
    return take;
  }
}
