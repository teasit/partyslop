/**
 * The heartbeat of a realtime game (Bombenstimmung, Hordenalarm, Schlangengrube,
 * Schnappschuss …): `step(dt, now)` every `ms` while it runs.
 *
 * `dt` is the real time since the last step in seconds, capped at `maxDt` (a stalled server does
 * not teleport anybody): timers fire late under load, and a game that assumed a fixed dt would
 * run slower than the clock. It runs on ctx.timer, so it also ends with the game.
 *
 *   this.loop = new RealtimeLoop(ctx, TICK_MS, (dt, now) => this.step(dt, now), {
 *     while: () => this.phase === 'play',
 *   });
 *   this.loop.start();          // when play begins
 *   this.loop.stop();           // when it ends (or let `while` end it)
 */
export interface Timers {
  timer(ms: number, fn: () => void): () => void;
}

export class RealtimeLoop {
  readonly ms: number;
  #timers: Timers;
  #step: (dt: number, now: number) => void;
  #while: () => boolean;
  #maxDt: number;
  #cancel: (() => void) | null = null;
  #active = false;
  #last = 0;

  constructor(
    timers: Timers,
    ms: number,
    step: (dt: number, now: number) => void,
    opts: { while?: () => boolean; maxDt?: number } = {},
  ) {
    this.#timers = timers;
    this.ms = ms;
    this.#step = step;
    this.#while = opts.while ?? (() => true);
    this.#maxDt = opts.maxDt ?? 0.1;
  }

  get running(): boolean {
    return this.#active;
  }

  /** Starts (or restarts) the loop; the first step comes after `ms`. */
  start(now = Date.now()) {
    this.stop();
    this.#active = true;
    this.#last = now;
    this.#schedule();
  }

  stop() {
    this.#active = false;
    this.#cancel?.();
    this.#cancel = null;
  }

  #schedule() {
    this.#cancel = this.#timers.timer(this.ms, () => {
      this.#cancel = null;
      if (!this.#active) return;
      const now = Date.now();
      const dt = Math.min(this.#maxDt, Math.max(0, (now - this.#last) / 1000));
      this.#last = now;
      this.#step(dt, now);
      if (this.#active && this.#while()) this.#schedule();
      else this.#active = false;
    });
  }
}
