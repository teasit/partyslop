/**
 * Where things were a moment ago – for lag compensation: a shot is judged against what the
 * shooter saw (ctx.viewAge), not against where the others are when it arrives.
 *
 *   history = new History<Pose>(lerpPose);
 *   // every tick:
 *   for (const r of runners) history.record(r.pid, { x: r.x, y: r.y, yaw: r.yaw });
 *   // a shot: the others as the shooter saw them (at most 250 ms back)
 *   const seen = Date.now() - Math.min(250, ctx.viewAge(pid, TICK_MS));
 *   const pose = history.at(target.pid, seen) ?? livePose;
 */
export class History<P> {
  #lerp: (a: P, b: P, k: number) => P;
  #keep: number;
  #h = new Map<string, { t: number; p: P }[]>();

  constructor(lerp: (a: P, b: P, k: number) => P, keepMs = 1000) {
    this.#lerp = lerp;
    this.#keep = keepMs;
  }

  record(id: string, p: P, t = Date.now()) {
    let list = this.#h.get(id);
    if (!list) this.#h.set(id, (list = []));
    list.push({ t, p });
    while (list.length > 2 && list[0].t < t - this.#keep) list.shift();
  }

  /**
   * The pose at time `t`, interpolated between two records. null when `t` is not covered (after
   * the last record: the live pose is the right one; nothing recorded yet).
   */
  at(id: string, t: number): P | null {
    const list = this.#h.get(id);
    if (!list?.length || t >= list[list.length - 1].t) return null;
    if (t <= list[0].t) return list[0].p;
    let i = list.length - 1;
    while (i > 0 && list[i - 1].t > t) i--;
    const a = list[i - 1],
      b = list[i];
    return this.#lerp(a.p, b.p, (t - a.t) / Math.max(1, b.t - a.t));
  }

  delete(id: string) {
    this.#h.delete(id);
  }

  clear() {
    this.#h.clear();
  }
}

/** Linear interpolation of numbers; angles in degrees take the short way round. */
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export function lerpDeg(a: number, b: number, k: number): number {
  const d = ((((b - a) % 360) + 540) % 360) - 180;
  return a + d * k;
}
