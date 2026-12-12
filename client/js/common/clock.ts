/**
 * The server's clock on this device – what timers, countdowns and the fair-timing stamps
 * (server/kit/timing.ts) are measured in.
 *
 * Like NTP: the client sends its own clock ({ t: 'time', c }), the server answers at once with
 * `c` and its clock (`now`). With the round trip `rtt`, the server's clock was `now` at about
 * `c + rtt / 2` here – off by at most rtt / 2. Of the last samples the one with the shortest round
 * trip wins (the smallest error, and Wi-Fi hiccups don't count). Small corrections are slewed in
 * (≤ 20 ms per sample, no jumping countdowns); big ones (a new connection, a suspended phone) are
 * taken at once.
 *
 * Before the first sample, every server message's `now` gives a rough start (off by the one-way
 * delay – what the clock used to be).
 */

/** A clock that only goes forward (Date.now() jumps when the phone sets its time). */
const local = () => performance.timeOrigin + performance.now();

const KEEP = 20;
const QUICK = 5;
const MAX_SLEW = 20;
const JUMP = 500;

export class ClockSync {
  #samples: { rtt: number; offset: number }[] = [];
  #offset = 0;
  #synced = false;

  /** Server time now (ms since 1970, the server's clock). */
  now(): number {
    return local() + this.#offset;
  }

  /** The round trip of the best recent sample (null before the first). */
  rtt(): number | null {
    return this.#samples.length ? Math.min(...this.#samples.map((s) => s.rtt)) : null;
  }

  get synced(): boolean {
    return this.#synced;
  }

  /** Our request: send it as { t: 'time', c }. */
  request(): { t: 'time'; c: number } {
    return { t: 'time', c: local() };
  }

  /** The server's answer: `c` from our request, `now` the server's clock. */
  sample(c: number, now: number, received = local()) {
    const rtt = received - c;
    if (!(rtt >= 0 && rtt < 10_000) || !Number.isFinite(now)) return;
    this.#samples.push({ rtt, offset: now - (c + rtt / 2) });
    if (this.#samples.length > KEEP) this.#samples.shift();
    const best = this.#samples.reduce((a, b) => (b.rtt < a.rtt ? b : a));
    const diff = best.offset - this.#offset;
    if (!this.#synced || this.#samples.length <= QUICK || Math.abs(diff) > JUMP)
      this.#offset = best.offset;
    else this.#offset += Math.max(-MAX_SLEW, Math.min(MAX_SLEW, diff));
    this.#synced = true;
  }

  /** Any server message (its `now`): only used until the first real sample. */
  hint(now: number | undefined) {
    if (!this.#synced && now) this.#offset = now - local();
  }

  /** Forget the samples (a new connection may take another route). */
  reset() {
    this.#samples = [];
    this.#synced = false;
  }
}

/** The clock of this page (one server per page). */
export const clock = new ClockSync();
export const serverNow = () => clock.now();

/**
 * Keeps `clock` in sync over a socket: a few quick samples after connecting, then one every few
 * seconds. Returns a stop function.
 */
export function syncOver(send: (msg: { t: 'time'; c: number }) => void, sync = clock): () => void {
  let n = 0;
  let timer: ReturnType<typeof setTimeout>;
  const tick = () => {
    send(sync.request());
    timer = setTimeout(tick, ++n < QUICK ? 300 : 4000);
  };
  tick();
  return () => clearTimeout(timer);
}
