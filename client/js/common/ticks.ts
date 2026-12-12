/**
 * Smooth realtime pictures on a jittery connection: ticks are shown at the pace the server sent
 * them, not at the pace they arrive.
 *
 * Every server message carries the server's clock (`now`, passed to onEvent as the second
 * argument). A tick sent at T is due at T + (the usual transit) + a small jitter buffer – so
 * ticks that arrive in a burst after a Wi-Fi hiccup are played out evenly instead of jumping.
 * The buffer adapts: 2.5 × the measured jitter, at most `maxDelay` (on a good LAN a few ms).
 * After a hiccup longer than that, the late ticks play at double speed until the picture is
 * live again (no freeze-then-jump).
 *
 *   const ticks = new TickQueue<SnakeTick>(api.serverNow);
 *   onEvent(e, now) { if (e.e === 'tick') ticks.push(e, now); }
 *   // in the render loop (requestAnimationFrame):
 *   for (const t of ticks.due()) stage.push(t);
 */
export class TickQueue<T> {
  #serverNow: () => number;
  #maxDelay: number;
  #q: { at: number; t: T }[] = [];
  /** transit times of the last ticks (server clock at arrival − stamp) */
  #transits: number[] = [];
  #jitter = 0;
  #lastAt = 0;
  #lastStamp: number | null = null;

  constructor(serverNow: () => number, { maxDelay = 150 } = {}) {
    this.#serverNow = serverNow;
    this.#maxDelay = maxDelay;
  }

  /** The jitter buffer in use (ms). */
  get delay(): number {
    return Math.min(this.#maxDelay, 2.5 * this.#jitter);
  }

  /** A tick arrived; `stamp` is the server's clock when it was sent (the message's `now`). */
  push(t: T, stamp?: number, local = performance.now()) {
    let at = local;
    if (stamp !== undefined && Number.isFinite(stamp)) {
      const transit = this.#serverNow() - stamp;
      this.#transits.push(transit);
      if (this.#transits.length > 64) this.#transits.shift();
      const base = Math.min(...this.#transits);
      // how late this one is compared to the fastest recent tick
      this.#jitter += (transit - base - this.#jitter) * 0.1;
      at = local + Math.max(0, base + this.delay - transit);
      // overdue ticks (after a hiccup): at most double speed
      if (this.#lastStamp !== null && stamp > this.#lastStamp)
        at = Math.max(at, this.#lastAt + (stamp - this.#lastStamp) / 2);
      this.#lastStamp = stamp;
    }
    // never before an earlier tick
    at = Math.max(at, this.#lastAt);
    this.#lastAt = at;
    this.#q.push({ at, t });
    // far behind (a background tab, a long stall): no slow motion, catch up at once
    if (this.#q.length > 12) {
      for (const x of this.#q) x.at = local;
      this.#lastAt = local;
    }
  }

  /** The ticks that are due, oldest first. */
  due(now = performance.now()): T[] {
    let n = 0;
    while (n < this.#q.length && this.#q[n].at <= now) n++;
    return n ? this.#q.splice(0, n).map((x) => x.t) : [];
  }

  /** Drop what is queued (a new round). */
  clear() {
    this.#q = [];
    this.#lastAt = 0;
    this.#lastStamp = null;
  }
}
