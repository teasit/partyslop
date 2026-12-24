/**
 * Small minds for monsters and bots: what they see, what they remember, what they are doing, and
 * how human they are about it. They decide; ./grid.ts finds the way and ./move.ts walks it.
 *
 *   const guard = new Machine<'patrol' | 'chase' | 'search', Guard>({
 *     patrol: { step: (g) => (g.sees ? 'chase' : null) },
 *     chase: { step: (g, ms) => (g.sees ? null : 'search') },
 *     search: { step: (g, ms) => (g.sees ? 'chase' : ms > 4000 ? 'patrol' : null) },
 *   }, 'patrol');
 *   // every step:
 *   g.sees = canSee(look, g, player, { range: 8, half: 0.7 });
 *   guard.step(g, now);
 */
import { nearest, wrapAngle, type Pt } from './geom.ts';
import { lineFree, type Grid } from './grid.ts';

// ------------------------------------------------------------------ states

export interface State<S extends string, C> {
  enter?: (c: C, from: S) => void;
  /** every step; `ms` in this state so far. Returns the next state, or null to stay. */
  step?: (c: C, ms: number, now: number) => S | null;
  leave?: (c: C, to: S) => void;
}

/** One thing at a time: idle, chase, wind up, charge … Changes state at most once per step. */
export class Machine<S extends string, C = void> {
  state: S;
  /** when it came into this state (null: before the first step) */
  since: number | null = null;
  #states: Record<S, State<S, C>>;

  constructor(states: Record<S, State<S, C>>, start: S) {
    this.#states = states;
    this.state = start;
  }

  step(c: C, now: number): S {
    this.since ??= now;
    const next = this.#states[this.state].step?.(c, now - this.since, now) ?? null;
    if (next !== null && next !== this.state) this.go(next, c, now);
    return this.state;
  }

  /** Straight into a state: it was hit, it was called. */
  go(to: S, c: C, now: number) {
    const from = this.state;
    this.#states[from].leave?.(c, to);
    this.state = to;
    this.since = now;
    this.#states[to].enter?.(c, from);
  }
}

/** When something may be done again: bites, dashes, calls for help. */
export class Cooldowns<K extends string = string> {
  #at = new Map<K, number>();

  ready(k: K, now: number): boolean {
    return now >= (this.#at.get(k) ?? -Infinity);
  }

  /** Does it when it is ready: true, and it is used for `ms`. */
  use(k: K, now: number, ms: number): boolean {
    if (!this.ready(k, now)) return false;
    this.#at.set(k, now + ms);
    return true;
  }

  /** ms until it is ready */
  left(k: K, now: number): number {
    return Math.max(0, (this.#at.get(k) ?? 0) - now);
  }
}

// ------------------------------------------------------------------ seeing and remembering

export interface Eyes {
  range: number;
  /** half the angle it sees (rad, default: all around) */
  half?: number;
  /** closer than this it notices everybody, also behind it (default 0) */
  near?: number;
}

/** Does it see the target? (range, angle, walls – `g`: the grid of what blocks the view) */
export function canSee(g: Grid | null, me: Pt & { angle?: number }, t: Pt, eyes: Eyes): boolean {
  const dx = t.x - me.x,
    dy = t.y - me.y;
  const d = Math.hypot(dx, dy);
  if (d > eyes.range) return false;
  if (
    d > (eyes.near ?? 0) &&
    eyes.half !== undefined &&
    Math.abs(wrapAngle(Math.atan2(dy, dx) - (me.angle ?? 0))) > eyes.half
  )
    return false;
  return !g || lineFree(g, me.x, me.y, t.x, t.y);
}

/** Whom it is after: the nearest it sees – and the place where it saw them last. */
export class Memory<T extends Pt & { id: string | number }> {
  /** who (null: nobody) */
  id: T['id'] | null = null;
  /** where they were last seen */
  at: Pt | null = null;
  sees = false;
  #until = 0;
  #keep: number;

  /** `keep`: how long it looks for somebody who is out of sight (ms) */
  constructor(keep = 4000) {
    this.#keep = keep;
  }

  /**
   * Whom it sees right now (from `canSee`). It stays with the one it is after unless somebody else
   * is much nearer (60 %), so it doesn't dither between two.
   */
  see(me: Pt, seen: readonly T[], now: number): this {
    const old = seen.find((t) => t.id === this.id);
    const near = nearest(seen, me.x, me.y);
    const far = (t: Pt) => Math.hypot(t.x - me.x, t.y - me.y);
    const t = old && near && far(near) > far(old) * 0.6 ? old : near;
    this.sees = !!t;
    if (t) {
      this.id = t.id;
      this.at = { x: t.x, y: t.y };
      this.#until = now + this.#keep;
    } else if (now >= this.#until) this.forget();
    return this;
  }

  forget() {
    this.id = null;
    this.at = null;
    this.sees = false;
  }
}

/** Walks from point to point and waits at each one: round and round, or there and back. */
export class Patrol {
  readonly points: readonly Pt[];
  #wait: number;
  #back: boolean;
  #i = 0;
  #dir = 1;
  #until: number | null = null;

  constructor(points: readonly Pt[], o: { wait?: number; back?: boolean } = {}) {
    this.points = points;
    this.#wait = o.wait ?? 800;
    this.#back = o.back ?? false;
  }

  /** Where to go now (null: it waits). */
  goal(me: Pt, now: number, reach = 0.4): Pt | null {
    const p = this.points[this.#i];
    if (this.#until === null) {
      if (Math.hypot(p.x - me.x, p.y - me.y) > reach) return p;
      this.#until = now + this.#wait;
    }
    if (now < this.#until) return null;
    this.#until = null;
    const n = this.points.length;
    if (this.#back && n > 1) {
      if (this.#i + this.#dir < 0 || this.#i + this.#dir >= n) this.#dir = -this.#dir;
      this.#i += this.#dir;
    } else this.#i = (this.#i + 1) % n;
    return this.points[this.#i];
  }
}

/**
 * Notices that somebody gets nowhere: two monsters jammed in a door, a bot in a corner. `see` is
 * true for a while then – let them through each other (leave them out of `separate`), or let the
 * bot go somewhere else.
 */
export class Stuck {
  #from: Pt | null = null;
  #since = 0;
  #until = 0;
  readonly after: number;
  readonly way: number;
  readonly help: number;

  /** less than `way` in `after` ms is stuck; `help`: for how long `see` then says so (ms) */
  constructor(o: { after?: number; way?: number; help?: number } = {}) {
    this.after = o.after ?? 1200;
    this.way = o.way ?? 0.4;
    this.help = o.help ?? 700;
  }

  /** `wants`: it is trying to get somewhere (who stands on purpose isn't stuck). */
  see(me: Pt, now: number, wants = true): boolean {
    const moved = !this.#from || Math.hypot(me.x - this.#from.x, me.y - this.#from.y) >= this.way;
    if (moved || !wants) {
      this.#from = { x: me.x, y: me.y };
      this.#since = now;
    } else if (now - this.#since >= this.after) {
      this.#since = now;
      this.#until = now + this.help;
    }
    return now < this.#until;
  }
}

// ------------------------------------------------------------------ deciding

/**
 * The best of several things to do. `now` gets a bonus (default 15 %): it doesn't change its mind
 * for nothing. Scores of 0 or less: not at all; null when nothing is worth it.
 */
export function choose<K extends string>(
  scores: Record<K, number>,
  now: NoInfer<K> | null = null,
  stick = 1.15,
): K | null {
  let best: K | null = null;
  let top = 0;
  for (const k of Object.keys(scores) as K[]) {
    const v = scores[k] * (k === now ? stick : 1);
    if (v > top) {
      top = v;
      best = k;
    }
  }
  return best;
}

/**
 * What a human would have noticed: a bot reacts to what was there `ms` ago, not to this very step.
 * Give it every new state; it hands out the delayed one.
 */
export class Reaction<T> {
  #ms: number;
  #list: { at: number; v: T }[] = [];

  constructor(ms = 220) {
    this.#ms = ms;
  }

  /** The newest value that is at least `ms` old (null: nothing noticed yet). */
  see(v: T, now: number): T | null {
    this.#list.push({ at: now, v });
    while (this.#list.length > 1 && this.#list[1].at <= now - this.#ms) this.#list.shift();
    return this.#list[0].at <= now - this.#ms ? this.#list[0].v : null;
  }
}

/** An aim that is off like a thumb: more for a weak bot (`skill` 0) than for a good one (1). */
export const shakyAim = (angle: number, skill: number, rnd: () => number): number =>
  angle + (rnd() + rnd() - 1) * (0.05 + 0.4 * (1 - Math.max(0, Math.min(1, skill))));
