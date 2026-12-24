/**
 * Who is near? A hash grid for hundreds of things (pellets, coins, a swarm), so that not everybody
 * has to be compared with everybody. Fill it once per step and ask as often as you like.
 *
 *   const near = new SpatialHash<Coin>(2);         // cell ≈ the usual search radius
 *   near.fill(coins);
 *   near.each(p.x, p.y, 0.8, (c) => collect(p, c));
 *   const foe = near2.nearest(x, y, 9, (f) => f.hp > 0);
 *
 * Results come in a fixed order for the same contents – a simulation stays repeatable.
 */
import type { Pt } from './geom.ts';

export class SpatialHash<T extends Pt> {
  readonly cell: number;
  #cells = new Map<number, T[]>();
  #size = 0;

  constructor(cell: number) {
    this.cell = cell;
  }

  get size(): number {
    return this.#size;
  }

  /** Forgets everything and takes this list. */
  fill(list: Iterable<T>): this {
    this.clear();
    for (const t of list) this.add(t);
    return this;
  }

  clear() {
    this.#cells.clear();
    this.#size = 0;
  }

  /** Adds a thing where it is now. When it moves, `move` it (or `fill` again every step). */
  add(t: T) {
    const k = this.#key(this.#at(t.x), this.#at(t.y));
    const list = this.#cells.get(k);
    if (list) list.push(t);
    else this.#cells.set(k, [t]);
    this.#size++;
  }

  /** Takes a thing out; (x, y) is where it was when it was added. */
  remove(t: T, x = t.x, y = t.y): boolean {
    const list = this.#cells.get(this.#key(this.#at(x), this.#at(y)));
    const i = list ? list.indexOf(t) : -1;
    if (i < 0) return false;
    list!.splice(i, 1);
    this.#size--;
    return true;
  }

  /** Moves a thing to (x, y): sets its position and its cell. */
  move(t: T, x: number, y: number) {
    if (this.#at(t.x) === this.#at(x) && this.#at(t.y) === this.#at(y)) {
      t.x = x;
      t.y = y;
      return;
    }
    const known = this.remove(t);
    t.x = x;
    t.y = y;
    if (known) this.add(t);
  }

  /**
   * Calls `fn` for everything within `r` of (x, y); return false from it to stop. Don't add or
   * remove things meanwhile (use `near`, which returns a list, for that).
   */
  each(x: number, y: number, r: number, fn: (t: T, d: number) => boolean | void) {
    const x1 = this.#at(x + r),
      y1 = this.#at(y + r);
    for (let cy = this.#at(y - r); cy <= y1; cy++) {
      for (let cx = this.#at(x - r); cx <= x1; cx++) {
        const list = this.#cells.get(this.#key(cx, cy));
        if (!list) continue;
        for (const t of list) {
          // two far cells may share a key: the distance decides
          if (this.#at(t.x) !== cx || this.#at(t.y) !== cy) continue;
          const d = Math.hypot(t.x - x, t.y - y);
          if (d <= r && fn(t, d) === false) return;
        }
      }
    }
  }

  /** Everything within `r` of (x, y). */
  near(x: number, y: number, r: number): T[] {
    const out: T[] = [];
    this.each(x, y, r, (t) => void out.push(t));
    return out;
  }

  /** The nearest thing within `r` (null: none). */
  nearest(x: number, y: number, r: number, ok?: (t: T) => boolean): T | null {
    let best: T | null = null;
    let bd = Infinity;
    this.each(x, y, r, (t, d) => {
      if (d < bd && (!ok || ok(t))) {
        bd = d;
        best = t;
      }
    });
    return best;
  }

  #at(v: number): number {
    return Math.floor(v / this.cell);
  }

  #key(cx: number, cy: number): number {
    return (cx + 32768) * 65536 + (cy + 32768);
  }
}
