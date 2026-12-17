/** The boats between the server's last two ticks (20 a second) – for the TV's race and training. */
import { TICK_MS, type BoatRow } from '/shared/games/kanu.js';
import type { BoatPose } from './scene.js';

type Rows = Map<number, BoatPose & { fin: boolean }>;

const rowsOf = (rows: BoatRow[]): Rows =>
  new Map(
    rows.map((r) => [r[0], { x: r[1], y: r[2], h: r[3] / 1000, v: r[4] / 100, fin: !!r[5] }]),
  );

export class BoatPoses {
  private prev: { t: number; rows: Rows };
  private cur: { t: number; rows: Rows };

  constructor(rows: BoatRow[]) {
    this.prev = this.cur = { t: performance.now(), rows: rowsOf(rows) };
  }

  /** The boats of the latest tick, by team. */
  get rows(): Rows {
    return this.cur.rows;
  }

  push(rows: BoatRow[]) {
    this.prev = this.cur;
    this.cur = { t: performance.now(), rows: rowsOf(rows) };
  }

  /** Where to draw a boat now. */
  at(team: number, now: number): BoatPose | null {
    const { prev, cur } = this;
    const b = cur.rows.get(team);
    if (!b) return null;
    const a = prev.rows.get(team) ?? b;
    const span = Math.max(1, cur.t - prev.t);
    const k = Math.max(0, Math.min(1.25, (now - TICK_MS - prev.t) / span));
    let dh = b.h - a.h;
    dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, h: a.h + dh * k, v: b.v };
  }
}
