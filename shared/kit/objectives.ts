/**
 * What a round is about: laps, checkpoints, flags, collecting, escorting, being the last one, and a
 * clock that knows sudden death. Each is a small referee: it is told what happened (or where
 * everybody is) and says what that means. Combine them freely.
 *
 *   const clock = new MatchClock({ ms: 120_000, suddenMs: 30_000 });
 *   const flags = new Flags({ red: { x: 3, y: 9 }, blue: { x: 37, y: 9 } });
 *   // every step:
 *   for (const e of flags.step(now, players)) if (e.e === 'score') score[e.side]++;
 *   const phase = clock.step(now, score.red === score.blue);   // 'play' | 'sudden' | 'over'
 */
import { clamp, dist, type Body, type Pt } from './geom.ts';
import type { Side } from './zones.ts';

// ------------------------------------------------------------------ laps and checkpoints

/**
 * Counts laps on a loop from the position along it (`s`, 0 … length): the lap has checkpoints
 * (`sectors`), and only moving on into the next one (or the one after, for somebody fast) counts.
 * Cutting across, going backwards or teleporting earns nothing. Everybody starts behind the line:
 * lap −1.
 */
export class LapCounter {
  lap = -1;
  sec: number;
  /** length of the loop */
  L: number;
  readonly sectors: number;

  constructor(length: number, sectors = 8) {
    this.L = length;
    this.sectors = sectors;
    this.sec = sectors - 1;
  }

  sectorOf(s: number) {
    return Math.min(this.sectors - 1, Math.floor((s / this.L) * this.sectors));
  }

  /** A new position; returns true when a lap was completed (the start line counts, too). */
  see(s: number): boolean {
    const n = this.sectorOf(s);
    const step = (n - this.sec + this.sectors) % this.sectors;
    if (step === 1 || step === 2) {
      const wrapped = n < this.sec;
      this.sec = n;
      if (wrapped) {
        this.lap++;
        return true;
      }
    } else if (step === this.sectors - 1) {
      // back by one (a respawn, rolling back): allowed, a lap back if over the line
      if (n > this.sec) this.lap--;
      this.sec = n;
    }
    return false;
  }

  /** The way since the start line (for the places). */
  dist(s: number): number {
    const n = this.sectorOf(s);
    const sInSec = n === this.sec ? s : (this.sec * this.L) / this.sectors;
    return this.lap * this.L + sInSec;
  }
}

/** Gates in the open that have to be passed in order: a race without a road, a treasure hunt. */
export class Checkpoints {
  readonly gates: readonly Body[];
  readonly laps: number;
  /** gates passed so far, over all laps */
  passed = 0;
  #last: Pt | null = null;

  constructor(gates: readonly Body[], laps = 1) {
    this.gates = gates;
    this.laps = laps;
  }

  get done(): boolean {
    return this.passed >= this.gates.length * this.laps;
  }

  get lap(): number {
    return Math.floor(this.passed / this.gates.length);
  }

  /** The gate to go to (null: done). */
  get next(): Body | null {
    return this.done ? null : this.gates[this.passed % this.gates.length];
  }

  /** The new position. Also counts a gate that was jumped over between two steps. */
  see(p: Pt): 'gate' | 'lap' | 'done' | null {
    const from = this.#last ?? p;
    this.#last = { x: p.x, y: p.y };
    const g = this.next;
    if (!g) return null;
    // the point of the step that is nearest to the gate
    const dx = p.x - from.x,
      dy = p.y - from.y;
    const l2 = dx * dx + dy * dy;
    const k = l2 ? clamp(((g.x - from.x) * dx + (g.y - from.y) * dy) / l2, 0, 1) : 0;
    if (Math.hypot(from.x + dx * k - g.x, from.y + dy * k - g.y) > g.r) return null;
    this.passed++;
    return this.done ? 'done' : this.passed % this.gates.length === 0 ? 'lap' : 'gate';
  }

  /** After a respawn or a portal: the way there passes no gate. */
  jump() {
    this.#last = null;
  }

  /** Bigger = further: gates passed, then nearer to the next one (for the places). */
  rank(p: Pt): number {
    const g = this.next;
    return g ? this.passed + 1 / (1 + dist(p, g)) : this.passed + 1;
  }
}

// ------------------------------------------------------------------ carry the flag

export interface Carrier extends Pt {
  pid: string;
  side: Side;
  /** can't carry: down, a ghost */
  out?: boolean;
}

export interface Flag extends Pt {
  side: Side;
  home: Pt;
  /** who carries it */
  by: string | null;
  /** dropped: when it goes home by itself (0: it is at home or carried) */
  backAt: number;
}

export type FlagEvent =
  | { e: 'take' | 'drop' | 'return'; flag: Side; pid: string | null }
  /** `side` brought the flag `flag` home */
  | { e: 'score'; flag: Side; side: Side; pid: string };

/** Capture the flag, for two or more sides. */
export class Flags {
  readonly flags: Flag[];
  #reach: number;
  #backMs: number;
  #needOwn: boolean;

  /** `bases`: side → where its flag stands. `needOwn`: one scores only while the own flag is home. */
  constructor(
    bases: Record<string, Pt>,
    o: { reach?: number; backMs?: number; needOwn?: boolean } = {},
  ) {
    this.flags = Object.entries(bases).map(([side, p]) => ({
      side,
      home: { x: p.x, y: p.y },
      x: p.x,
      y: p.y,
      by: null,
      backAt: 0,
    }));
    this.#reach = o.reach ?? 0.8;
    this.#backMs = o.backMs ?? 12_000;
    this.#needOwn = o.needOwn ?? true;
  }

  isHome(f: Flag): boolean {
    return f.by === null && f.x === f.home.x && f.y === f.home.y;
  }

  carriedBy(pid: string): Flag | null {
    return this.flags.find((f) => f.by === pid) ?? null;
  }

  step(now: number, players: readonly Carrier[]): FlagEvent[] {
    const ev: FlagEvent[] = [];
    const home = (f: Flag, pid: string | null) => {
      f.x = f.home.x;
      f.y = f.home.y;
      f.by = null;
      f.backAt = 0;
      ev.push({ e: 'return', flag: f.side, pid });
    };
    for (const f of this.flags) {
      if (f.by !== null) {
        const c = players.find((p) => p.pid === f.by);
        if (c && !c.out) {
          f.x = c.x;
          f.y = c.y;
          continue;
        }
        // down or gone: it falls where they were
        ev.push({ e: 'drop', flag: f.side, pid: f.by });
        f.by = null;
        f.backAt = now + this.#backMs;
      }
      const near = players.filter((p) => !p.out && dist(p, f) <= this.#reach);
      if (f.backAt) {
        const own = near.find((p) => String(p.side) === f.side);
        if (own || now >= f.backAt) {
          home(f, own?.pid ?? null);
          continue;
        }
      }
      const thief = near.find((p) => String(p.side) !== f.side && !this.carriedBy(p.pid));
      if (!thief) continue;
      f.by = thief.pid;
      f.backAt = 0;
      f.x = thief.x;
      f.y = thief.y;
      ev.push({ e: 'take', flag: f.side, pid: thief.pid });
    }
    for (const f of this.flags) {
      if (f.by === null) continue;
      const c = players.find((p) => p.pid === f.by)!;
      const own = this.flags.find((g) => g.side === String(c.side));
      if (!own || dist(c, own.home) > this.#reach || (this.#needOwn && !this.isHome(own))) continue;
      f.x = f.home.x;
      f.y = f.home.y;
      f.by = null;
      ev.push({ e: 'score', flag: f.side, side: c.side, pid: c.pid });
    }
    return ev;
  }
}

// ------------------------------------------------------------------ collect, escort, survive

/**
 * Collect n of something. With `carry` they first are in the hands (and lost when somebody goes
 * down) and only count at the base: greed against safety.
 */
export class Collection {
  readonly goal: number;
  readonly carry: number;
  readonly banked = new Map<string, number>();
  readonly held = new Map<string, number>();

  /** `carry`: how many fit in the hands (0: everything counts at once). */
  constructor(goal: number, carry = 0) {
    this.goal = goal;
    this.carry = carry;
  }

  /** Picks up `n`; returns how many fitted. */
  take(who: string, n = 1): number {
    if (!this.carry) {
      this.banked.set(who, (this.banked.get(who) ?? 0) + n);
      return n;
    }
    const had = this.held.get(who) ?? 0;
    const got = Math.min(n, this.carry - had);
    this.held.set(who, had + got);
    return got;
  }

  /** At the base: what is in the hands counts for `to` (a player or a team). */
  bank(who: string, to = who): number {
    const n = this.held.get(who) ?? 0;
    this.held.delete(who);
    if (n) this.banked.set(to, (this.banked.get(to) ?? 0) + n);
    return n;
  }

  /** Down: everything in the hands (or a share of it) falls down; returns how many. */
  drop(who: string, share = 1): number {
    const had = this.held.get(who) ?? 0;
    const n = Math.ceil(had * share);
    this.held.set(who, had - n);
    return n;
  }

  /** Who has collected enough (the most first). */
  get winner(): string | null {
    let best: string | null = null;
    let most = this.goal - 1;
    for (const [who, n] of this.banked)
      if (n > most) {
        most = n;
        best = who;
      }
    return best;
  }
}

/** A cart on a path that only moves while its side stands beside it (and nobody else does). */
export class Escort {
  readonly path: readonly Pt[];
  readonly length: number;
  /** the way it has gone */
  s = 0;
  #speed: number;
  #back: number;
  #r: number;

  /** `speed` per second with one escort (three are the fastest: × 1.6), `back`: rolls back alone. */
  constructor(path: readonly Pt[], o: { speed?: number; back?: number; r?: number } = {}) {
    this.path = path;
    this.length = path.reduce((a, p, i) => (i ? a + dist(path[i - 1], p) : 0), 0);
    this.#speed = o.speed ?? 1.2;
    this.#back = o.back ?? 0;
    this.#r = o.r ?? 2;
  }

  /** Where the cart is, and where it looks (rad). */
  get at(): Pt & { angle: number } {
    let left = this.s;
    const { path } = this;
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1],
        b = path[i];
      const l = dist(a, b);
      if (left > l && i < path.length - 1) {
        left -= l;
        continue;
      }
      const k = l ? Math.min(1, left / l) : 0;
      return {
        x: a.x + (b.x - a.x) * k,
        y: a.y + (b.y - a.y) * k,
        angle: Math.atan2(b.y - a.y, b.x - a.x),
      };
    }
    return { x: path[0].x, y: path[0].y, angle: 0 };
  }

  step(
    dt: number,
    escorts: Iterable<Pt>,
    blockers: Iterable<Pt> = [],
  ): 'moves' | 'blocked' | 'waits' | 'there' {
    if (this.s >= this.length) return 'there';
    const c = this.at;
    const count = (l: Iterable<Pt>) => [...l].filter((p) => dist(p, c) <= this.#r).length;
    const n = count(escorts);
    if (n && count(blockers)) return 'blocked';
    if (!n) {
      this.s = Math.max(0, this.s - this.#back * dt);
      return 'waits';
    }
    this.s = Math.min(this.length, this.s + this.#speed * (1 + 0.3 * (Math.min(3, n) - 1)) * dt);
    return this.s >= this.length ? 'there' : 'moves';
  }
}

/** The last one standing: who went out when, and the places that follow from it. */
export class LastStanding {
  readonly all: readonly string[];
  /** pid → the moment they went out */
  #out = new Map<string, number>();

  constructor(all: readonly string[]) {
    this.all = all;
  }

  /** Out at `now`; two at the same moment share a place. */
  out(pid: string, now: number) {
    if (this.all.includes(pid) && !this.#out.has(pid)) this.#out.set(pid, now);
  }

  get alive(): string[] {
    return this.all.filter((p) => !this.#out.has(p));
  }

  /** `teamOf`: it is over when only one team is left. */
  over(teamOf: (pid: string) => Side = (p) => p): boolean {
    return new Set(this.alive.map(teamOf)).size <= 1;
  }

  /** pid → place (1 = the best); whoever is still in shares the first. */
  places(): Map<string, number> {
    const when = (p: string) => this.#out.get(p) ?? Infinity;
    return new Map(this.all.map((p) => [p, 1 + this.all.filter((q) => when(q) > when(p)).length]));
  }
}

// ------------------------------------------------------------------ the clock

/** The time of a round. A tie at the end goes on into sudden death (the next point wins). */
export class MatchClock {
  readonly ms: number;
  /** the longest sudden death (0: a tie is a tie) */
  readonly suddenMs: number;
  phase: 'play' | 'sudden' | 'over' = 'play';
  /** when the running phase ends (null: not started) */
  endsAt: number | null = null;

  constructor(o: { ms: number; suddenMs?: number }) {
    this.ms = o.ms;
    this.suddenMs = o.suddenMs ?? 0;
  }

  /** The first call starts it. `tied`: is it a draw at the moment? */
  step(now: number, tied: boolean): 'play' | 'sudden' | 'over' {
    this.endsAt ??= now + this.ms;
    if (this.phase === 'play' && now >= this.endsAt) {
      this.phase = tied && this.suddenMs > 0 ? 'sudden' : 'over';
      if (this.phase === 'sudden') this.endsAt += this.suddenMs;
    }
    if (this.phase === 'sudden' && (!tied || now >= this.endsAt)) this.phase = 'over';
    return this.phase;
  }

  left(now: number): number {
    return this.phase === 'over' ? 0 : Math.max(0, (this.endsAt ?? now + this.ms) - now);
  }

  /** A pause, or a bonus: the end comes later by `ms`. */
  add(ms: number) {
    if (this.endsAt !== null) this.endsAt += ms;
  }
}
