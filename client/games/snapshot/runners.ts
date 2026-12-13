/**
 * The players of a Schnappschuss round as the ticks tell them (phones and TV): the last two
 * ticks for drawing one tick behind, interpolated, and since when somebody is down (the knockout
 * animation of world3d/the 3D kit).
 */
import { statusOf, TICK_MS, type TickRow } from '/shared/games/snapshot.js';
import type { Look } from './world3d.js';

export class RunnerTicks {
  order: string[];
  prev: TickRow[] = [];
  cur: TickRow[] = [];
  curAt = 0;
  /** pid → performance.now() when they went down */
  downSince = new Map<string, number>();

  constructor(order: string[]) {
    this.order = order;
  }

  /** A new tick; returns the indices of the players who just went down. */
  push(rows: TickRow[], now = performance.now()): number[] {
    this.prev = this.cur.length ? this.cur : rows;
    this.cur = rows;
    this.curAt = now;
    const fell: number[] = [];
    this.order.forEach((pid, i) => {
      const down = statusOf(rows[i]?.[7] ?? 0) === 'down';
      if (!down) this.downSince.delete(pid);
      else if (!this.downSince.has(pid)) {
        this.downSince.set(pid, now);
        fell.push(i);
      }
    });
    return fell;
  }

  /** How far between the last two ticks we draw now (0 … 1). */
  k(now = performance.now()): number {
    return Math.max(0, Math.min(1, (now - this.curAt) / TICK_MS));
  }

  /** The look of player i, interpolated between the last two ticks. */
  lookOf(i: number, k: number, now = performance.now()): Look | null {
    const a = this.prev[i] || this.cur[i],
      b = this.cur[i];
    if (!a || !b) return null;
    // a jump (respawn) is not walked
    const far = Math.hypot(b[0] - a[0], b[1] - a[1]) > 3;
    let dyaw = b[2] - a[2];
    if (dyaw > 180) dyaw -= 360;
    if (dyaw < -180) dyaw += 360;
    const since = this.downSince.get(this.order[i]);
    return {
      x: far ? b[0] : a[0] + (b[0] - a[0]) * k,
      y: far ? b[1] : a[1] + (b[1] - a[1]) * k,
      yaw: a[2] + dyaw * k,
      pitch: b[3],
      moving: b[4] === 1,
      ready: b[5] === 1,
      aiming: b[6] === 1,
      status: statusOf(b[7]),
      dazzled: b[9] === 1,
      downT: since == null ? undefined : (now - since) / 1000,
    };
  }
}
