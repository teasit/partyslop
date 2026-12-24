/**
 * Points that feel good: combos (quick successes multiply), streaks (without a mistake), several
 * at once, and a little help for whoever is far behind.
 *
 *   const combo = new Combo({ window: 2500 });
 *   score += combo.hit(now, 10);                  // 10, 10, 20, 20, 20, 30 … while it goes on
 *   bar.style.width = `${combo.left(now) * 100}%`; // the time that is left
 *
 *   score += Math.round(pts * comeback(myScore, bestScore));
 */

export interface ComboOptions {
  /** the next success has to come within this time (ms, default 2500) */
  window?: number;
  /** from how many successes on there is ×2, ×3 … (default 3, 6, 10, 15) */
  steps?: readonly number[];
}

export class Combo {
  /** successes in a row */
  count = 0;
  /** the longest so far */
  best = 0;
  #until = 0;
  #window: number;
  #steps: readonly number[];

  constructor(o: ComboOptions = {}) {
    this.#window = o.window ?? 2500;
    this.#steps = o.steps ?? [3, 6, 10, 15];
  }

  /** A success worth `pts`: returns what it counts now. */
  hit(now: number, pts = 1): number {
    if (now > this.#until) this.count = 0;
    this.count++;
    this.best = Math.max(this.best, this.count);
    this.#until = now + this.#window;
    return pts * this.mult(now);
  }

  /** The factor at the moment: 1, 2, 3 … */
  mult(now: number): number {
    if (now > this.#until) return 1;
    return 1 + this.#steps.filter((n) => this.count >= n).length;
  }

  /** 1 … 0: how much time is left to go on. */
  left(now: number): number {
    return this.count ? Math.max(0, Math.min(1, (this.#until - now) / this.#window)) : 0;
  }

  /** A mistake, a hit taken: it is over. */
  break() {
    this.count = 0;
    this.#until = 0;
  }
}

/** Successes without a mistake in between; `at` says which ones deserve a shout. */
export class Streak {
  now = 0;
  best = 0;
  readonly at: readonly number[];

  constructor(at: readonly number[] = [3, 5, 8, 12]) {
    this.at = at;
  }

  /** Returns the number when it is one to celebrate (then every 5 after the last one), else 0. */
  good(): number {
    this.now++;
    this.best = Math.max(this.best, this.now);
    const top = this.at[this.at.length - 1] ?? 0;
    const loud = this.at.includes(this.now) || (this.now > top && (this.now - top) % 5 === 0);
    return loud ? this.now : 0;
  }

  /** Returns how long the streak was that just ended (ending a long one is worth something). */
  bad(): number {
    const n = this.now;
    this.now = 0;
    return n;
  }
}

/** Counts what happens at (almost) the same time: 2 = a double, 3 = a triple … */
export class Multi {
  #window: number;
  #last = -Infinity;
  #n = 0;

  constructor(window = 700) {
    this.#window = window;
  }

  hit(now: number): number {
    this.#n = now - this.#last <= this.#window ? this.#n + 1 : 1;
    this.#last = now;
    return this.#n;
  }
}

/**
 * The factor for whoever is behind: 1 for the leader up to `max` (default 1.5) for somebody with
 * nothing. The gap gets smaller, but nobody overtakes just by being behind.
 */
export function comeback(mine: number, best: number, max = 1.5): number {
  if (best <= 0) return 1;
  return 1 + (max - 1) * Math.max(0, Math.min(1, 1 - mine / best));
}
