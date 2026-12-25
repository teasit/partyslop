/**
 * The heartbeat of a realtime game (Bombenstimmung, Hordenalarm, Schlangengrube,
 * Schnappschuss …): `step(dt, now)` every `ms` while it runs.
 *
 * `dt` is the real time since the last step in seconds, capped at `maxDt` (a stalled server does
 * not teleport anybody): timers fire late under load, and a game that assumed a fixed dt would
 * run slower than the clock. It runs on the game's timers, so it also ends with the game and stands
 * still in a pause. In the countdown after one (ctx.heldUntil) it beats without moving anything
 * (`dt` 0, `now` stays): the screens already see the game they go on with.
 *
 *   this.loop = new RealtimeLoop(ctx, TICK_MS, (dt, now) => this.step(dt, now), {
 *     while: () => this.phase === 'play',
 *   });
 *   this.loop.start();          // when play begins
 *   this.loop.stop();           // when it ends (or let `while` end it)
 */
export interface Timers {
  timer(ms: number, fn: () => void): () => void;
  loopTimer?(ms: number, fn: () => void): () => void;
  heldUntil?(): number;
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
    const beat = () => {
      this.#cancel = null;
      if (!this.#active) return;
      const held = this.#timers.heldUntil?.() ?? 0;
      const now = Math.max(Date.now(), held);
      const dt = now === held ? 0 : Math.min(this.#maxDt, Math.max(0, (now - this.#last) / 1000));
      this.#last = now;
      this.#step(dt, now);
      if (this.#active && this.#while()) this.#schedule();
      else this.#active = false;
    };
    this.#cancel = this.#timers.loopTimer
      ? this.#timers.loopTimer(this.ms, beat)
      : this.#timers.timer(this.ms, beat);
  }
}
