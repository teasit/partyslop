/**
 * The players of a Schnappschuss round as the ticks tell them (phones and TV): the last two
 * ticks for drawing one tick behind, interpolated.
 */
import { wrapDeg } from '/shared/controller.js';
import { TICK_MS, type TickRow } from '/shared/games/snapshot.js';
import type { Look } from './world3d.js';

export class RunnerTicks {
  prev: TickRow[] = [];
  cur: TickRow[] = [];
  curAt = 0;

  push(rows: TickRow[], now = performance.now()) {
    this.prev = this.cur.length ? this.cur : rows;
    this.cur = rows;
    this.curAt = now;
  }

  /** How far between the last two ticks we draw now (0 … 1). */
  k(now = performance.now()): number {
    return Math.max(0, Math.min(1, (now - this.curAt) / TICK_MS));
  }

  /** The look of player i, interpolated between the last two ticks. */
  lookOf(i: number, k: number): Look | null {
    const a = this.prev[i] || this.cur[i],
      b = this.cur[i];
    if (!a || !b) return null;
    return {
      x: a[0] + (b[0] - a[0]) * k,
      y: a[1] + (b[1] - a[1]) * k,
      yaw: wrapDeg(a[2] + wrapDeg(b[2] - a[2]) * k),
      moving: b[3] === 1,
      aiming: b[5] === 1,
      dazzled: b[6] === 1,
      safe: b[7] === 1,
      fast: b[8] === 1,
    };
  }
}
