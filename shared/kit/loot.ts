/**
 * Fair chance: weighted dice, item boxes that help whoever is behind, a bag that never deals the
 * same thing five times in a row, and places to appear at.
 *
 *   const box = new Loot({
 *     coin: { w: 50 },
 *     rocket: { w: 12, behind: 3 },      // three times as likely for the last one
 *     star: { w: 2, behind: 4, pity: 12 }, // after 12 boxes without one, the next one is it
 *   });
 *   const item = box.roll(rnd, { who: pid, behind: behindOf(place, players) });
 *
 * `rnd` is Math.random on the server, or a seeded `rng` when everybody has to roll the same.
 */
import { type Pt } from './geom.ts';

/** One of the pairs, as often as its weight says; `r` 0 … 1 is the dice. */
export function pickWeighted<T>(r: number, pairs: readonly (readonly [T, number])[]): T {
  let x = r * pairs.reduce((a, [, w]) => a + w, 0);
  for (const [v, w] of pairs) if ((x -= w) < 0) return v;
  return pairs[pairs.length - 1][0];
}

/** Mixes a list (a new one; the given one stays). */
export function shuffled<T>(list: Iterable<T>, rnd: () => number): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Place 1 … n → 0 (leads) … 1 (last): the `behind` of a roll. */
export const behindOf = (place: number, n: number) =>
  n <= 1 ? 0.5 : Math.max(0, Math.min(1, (place - 1) / (n - 1)));

export interface LootDef {
  /** how often, compared with the others (for somebody in the lead) */
  w: number;
  /** the weight of the last one is this many times as big (< 1: rather for the leaders) */
  behind?: number;
  /** at the latest after so many rolls without it, it comes (per `who`) */
  pity?: number;
  /** not before this moment of the game (0 … 1, see `at`) */
  from?: number;
}

export interface RollOptions {
  /** 0 = leads … 1 = last (see `behindOf`); default 0 */
  behind?: number;
  /** whose bad luck is counted (default: one count for all) */
  who?: string;
  /** how far the game is, 0 … 1 (default 1: everything may come) */
  at?: number;
  /** what may not come: a weapon they have already */
  not?: readonly string[];
}

export class Loot<K extends string> {
  readonly table: Readonly<Record<K, LootDef>>;
  #kinds: K[];
  /** rolls without it: who → kind → count */
  #dry = new Map<string, Map<K, number>>();

  constructor(table: Readonly<Record<K, LootDef>>) {
    this.table = table;
    this.#kinds = Object.keys(table) as K[];
  }

  /** The weights of a roll (0: can't come). */
  weights(o: RollOptions = {}): [K, number][] {
    const { behind = 0, at = 1, not = [] } = o;
    return this.#kinds.map((k) => {
      const d = this.table[k];
      const out = (d.from ?? 0) > at || not.includes(k);
      return [k, out ? 0 : d.w * Math.pow(d.behind ?? 1, behind)];
    });
  }

  /** null: nothing may come (all left out). */
  roll(rnd: () => number, o: RollOptions = {}): K | null {
    const odds = this.weights(o).filter(([, w]) => w > 0);
    const r = rnd();
    if (!odds.length) return null;
    const who = o.who ?? '';
    const dry = this.#dry.get(who) ?? new Map<K, number>();
    this.#dry.set(who, dry);
    // who waited too long gets it; the rarest first when two are due
    const due = odds
      .filter(([k]) => (dry.get(k) ?? 0) >= (this.table[k].pity ?? Infinity))
      .sort((a, b) => a[1] - b[1]);
    const got = due.length ? due[0][0] : pickWeighted(r, odds);
    for (const [k] of odds) dry.set(k, k === got ? 0 : (dry.get(k) ?? 0) + 1);
    return got;
  }
}

/**
 * Deals from a mixed bag and mixes a new one when it is empty: everything comes equally often, and
 * never twice in a row (with two or more different things).
 */
export class ShuffleBag<T> {
  #all: readonly T[];
  #rnd: () => number;
  #bag: T[] = [];
  #last: T | undefined;

  constructor(all: readonly T[], rnd: () => number) {
    this.#all = all;
    this.#rnd = rnd;
  }

  next(): T {
    if (!this.#bag.length) {
      this.#bag = shuffled(this.#all, this.#rnd);
      // the new bag must not begin with what just came
      const n = this.#bag.length;
      if (n > 1 && this.#bag[n - 1] === this.#last) {
        const j = this.#bag.findIndex((v) => v !== this.#last);
        if (j >= 0) [this.#bag[n - 1], this.#bag[j]] = [this.#bag[j], this.#bag[n - 1]];
      }
    }
    this.#last = this.#bag.pop()!;
    return this.#last;
  }
}

// ------------------------------------------------------------------ places

/** How far a place is from the nearest of the others. */
export const gapTo = (p: Pt, others: Iterable<Pt>): number => {
  let d = Infinity;
  for (const o of others) d = Math.min(d, Math.hypot(o.x - p.x, o.y - p.y));
  return d;
};

/**
 * A place for something hostile: further than `min` from everybody, but not on the other side of
 * the world (`max`). Nothing like that: any that is far enough; not even that: any place.
 */
export function pickSpawn<P extends Pt>(
  places: readonly P[],
  others: readonly Pt[],
  rnd: () => number,
  o: { min?: number; max?: number } = {},
): P {
  const { min = 6, max = 18 } = o;
  const far = places.filter((p) => gapTo(p, others) > min);
  const good = far.filter((p) => gapTo(p, others) < max);
  const list = good.length ? good : far.length ? far : places;
  return list[Math.floor(rnd() * list.length)];
}

/** The place that is furthest from everybody: to come back into a game with opponents. */
export function farSpawn<P extends Pt>(places: readonly P[], others: readonly Pt[]): P {
  let best = places[0];
  let bd = -1;
  for (const p of places) {
    const d = gapTo(p, others);
    if (d > bd) {
      bd = d;
      best = p;
    }
  }
  return best;
}
