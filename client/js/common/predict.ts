/**
 * The picture of a realtime game as it is NOW, not as it was when the last tick left the server.
 *
 * A tick is old when it is drawn: the way down, and (before this) a jitter buffer and one tick of
 * interpolation – 80 to 150 ms in which the players steer by a picture that is no longer true.
 * Most of what moves in a game is predictable for that long: a snake keeps turning towards where
 * its stick points, a runner keeps walking to the next tile. So every tick says where things are
 * and where they are going, and the screen moves them on by the age of the tick (the server's
 * clock, ./clock.ts). A tick that comes late just means a little more prediction; no buffer.
 *
 * When a new tick disagrees with what was predicted (somebody steered), the difference is not
 * jumped but glided away within a few frames.
 *
 *   const pre = new Predictor<Head>(api.serverNow, {
 *     advance: (s, dt) => moveHead(s, dt),       // the game's own movement, shared with the server
 *     pos: (s) => [s.x, s.y],
 *   });
 *   onEvent(e, now) { if (e.e === 'tick') e.p.forEach((row, i) => pre.set(i, decode(row), now)); }
 *   // every frame:
 *   const head = pre.get(i);                     // { s, x, y } – s moved on to now, x/y glided
 */
export interface PredictorOptions<S> {
  /** the state `dt` seconds later, if nothing else happens (the game's movement rule) */
  advance(s: S, dt: number, i: number): S;
  /** where the state is drawn */
  pos(s: S): [number, number];
  /** never predict further than this (ms): a stalled connection freezes instead of running off */
  maxAhead?: number;
  /** a correction is halved every this many ms */
  halfLife?: number;
  /** a correction bigger than this is no correction but a jump (a teleporter, the other edge) */
  snap?: number;
}

interface Item<S> {
  s: S;
  stamp: number;
  /** what is left of the corrections, and when that was (performance.now) */
  ox: number;
  oy: number;
  at: number;
}

export class Predictor<S> {
  #serverNow: () => number;
  #o: Required<PredictorOptions<S>>;
  #items: (Item<S> | undefined)[] = [];

  constructor(serverNow: () => number, o: PredictorOptions<S>) {
    this.#serverNow = serverNow;
    this.#o = { maxAhead: 250, halfLife: 45, snap: Infinity, ...o };
  }

  /** How far a tick stamped `stamp` (the server's clock) has to be moved on, in seconds. */
  lead(stamp: number): number {
    return Math.max(0, Math.min(this.#o.maxAhead, this.#serverNow() - stamp)) / 1000;
  }

  /**
   * The state of thing `i` as the server stamped it. `jump`: it is somewhere else on purpose (a
   * respawn) – no gliding from where it was.
   */
  set(i: number, s: S, stamp: number, { jump = false } = {}, local = performance.now()) {
    const old = this.#items[i];
    if (old && stamp < old.stamp) return;
    const it: Item<S> = { s, stamp, ox: 0, oy: 0, at: local };
    if (old && !jump) {
      const [ax, ay] = this.#drawn(old, i, local);
      const [bx, by] = this.#o.pos(this.#o.advance(s, this.lead(stamp), i));
      it.ox = ax - bx;
      it.oy = ay - by;
      if (Math.hypot(it.ox, it.oy) > this.#o.snap) it.ox = it.oy = 0;
    }
    this.#items[i] = it;
  }

  /** Thing `i` right now: its state moved on (`s`) and where to draw it (`x`, `y`). */
  get(i: number, local = performance.now()): { s: S; x: number; y: number } | null {
    const it = this.#items[i];
    if (!it) return null;
    const s = this.#o.advance(it.s, this.lead(it.stamp), i);
    const [x, y] = this.#o.pos(s);
    const k = this.#left(it, local);
    return { s, x: x + it.ox * k, y: y + it.oy * k };
  }

  /** The last state of thing `i` as the server sent it. */
  last(i: number): S | null {
    return this.#items[i]?.s ?? null;
  }

  delete(i: number) {
    this.#items[i] = undefined;
  }

  clear() {
    this.#items = [];
  }

  #left(it: Item<S>, local: number): number {
    return Math.pow(0.5, Math.max(0, local - it.at) / this.#o.halfLife);
  }

  #drawn(it: Item<S>, i: number, local: number): [number, number] {
    const [x, y] = this.#o.pos(this.#o.advance(it.s, this.lead(it.stamp), i));
    const k = this.#left(it, local);
    return [x + it.ox * k, y + it.oy * k];
  }
}
