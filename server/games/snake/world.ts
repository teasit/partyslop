/**
 * The arena of Schlangengrube: snakes, food, crashes. Pure simulation – no timers, no network –
 * driven by `step(dt, now)` from index.ts (and the tests).
 *
 * A body is the path the head took: every step the new head position goes in front, and the tail
 * is cut off where the path gets longer than the snake (lengthOf(mass)). A head that touches any
 * point of another body crashes; the dead snake turns into a trail of food along its body. When two
 * heads meet, the longer snake lives on; equally long ones both crash. Its own
 * body is harmless – unless `passthrough` is off: then a head that touches its own body past the
 * neck crashes too.
 *
 * The pit is round or a rectangle. With `walls: 'wrap'` its edge isn't deadly: a head that goes
 * out comes back in at the opposite side, and the body path gets a jump there (a segment longer
 * than JUMP – it counts no length). The boost lasts `boost` seconds and recharges as fast as it was
 * used; emptied, it is gone until it is full again.
 */
import {
  clampIn,
  foodTarget,
  makeArena,
  randomIn,
  segLen,
  wallGap,
  lengthOf,
  moveHead,
  rng,
  turnOf,
  turnTo,
  widthOf,
  wrapAngle,
  BOOST_COST,
  BOOST_MIN,
  DEADZONE,
  F_ALIVE,
  F_ASLEEP,
  F_BOOST,
  F_SAFE,
  FOOD_COLORS,
  FOOD_SNAKE0,
  NEAR,
  RESPAWN_MS,
  SPAWN_SAFE_MS,
  START_MASS,
  type Arena,
  type ArenaShape,
  type FoodAmount,
  type FoodRow,
  type OutHow,
  type PhoneTick,
  type SnakeRow,
  type SnakeTick,
  type Walls,
} from '../../../shared/games/snake.ts';
import { History } from '../../kit/history.ts';
import { credit } from '../../kit/timing.ts';

/** grid cell for the food lookup */
const CELL = 64;
/** a boosting snake drops a pellet this often (s) */
const DROP_EVERY = 0.25;
/** a corpse gives back this share of its mass as food */
const CORPSE_SHARE = 0.75;
/** natural food that spawns per step at most */
const SPAWN_PER_STEP = 10;
/** a head crashes into a body closer than this share of their half widths added up */
const HIT = 0.82;
/**
 * The neck: this many widths of the body behind the head never count as running into yourself.
 * Even the tightest turn (a U-turn at full lock) keeps the head further away from everything past
 * it, so only a real loop into your own body crashes.
 */
const NECK = 2;

export interface Snake {
  pid: string;
  /** index in the world's order (the tick rows) */
  idx: number;
  alive: boolean;
  asleep: boolean;
  /** the body: [x, y, x, y, …], head first */
  pts: number[];
  angle: number;
  /** where the stick points (the snake turns towards it) */
  want: number;
  /** when the player pointed it there (0: made up for, or not known) – see step() */
  wantAt: number;
  boost: boolean;
  /** boosting in the last step */
  boosting: boolean;
  /** boost seconds left (with a limit) */
  fuel: number;
  /** emptied: no boost until the fuel is full again */
  cool: boolean;
  mass: number;
  peak: number;
  kills: number;
  deaths: number;
  /** pellets eaten (stats) */
  eaten: number;
  /** dead: back at this time */
  backAt: number;
  /** respawned: can't crash until then */
  safeUntil: number;
  dropT: number;
  /** who got it last (for the phone) */
  by: string | null;
}

export interface Food {
  id: number;
  x: number;
  y: number;
  v: number;
  c: number;
  natural: boolean;
}

export type WorldEvent =
  | { e: 'out'; pid: string; by: string | null; how: OutHow; mass: number; x: number; y: number }
  | { e: 'spawn'; pid: string };

export interface WorldOpts {
  pids: string[];
  /** players the arena is sized for (late joiners don't make it bigger) */
  size?: number;
  food: FoodAmount;
  seed: number;
  /** heads slide over their own body (default); false: that is a crash too */
  passthrough?: boolean;
  /** round (default) or a rectangle */
  shape?: ArenaShape;
  /** the edge: a crash (default) or out on one side, in on the other */
  walls?: Walls;
  /** seconds of boost before it has to recharge (0, the default: no limit) */
  boost?: number;
}

export class World {
  arena: Arena;
  snakes: Snake[] = [];
  byPid = new Map<string, Snake>();
  food = new Map<number, Food>();
  grid = new Map<number, Set<number>>();
  natural = 0;
  target: number;
  nextFood = 1;
  rnd: () => number;
  /** where every snake looked in the last moments (the turn of a late input starts there) */
  headings = new History<number>((a, b, k) => a + wrapAngle(b - a) * k, 400);
  /** food changes since the last tick() */
  added: FoodRow[] = [];
  removed: number[] = [];
  passthrough: boolean;
  boostMax: number;

  constructor({
    pids,
    size,
    food,
    seed,
    passthrough = true,
    shape = 'round',
    walls = 'death',
    boost = 0,
  }: WorldOpts) {
    const n = size ?? pids.length;
    this.passthrough = passthrough;
    this.boostMax = boost;
    this.arena = makeArena(shape, n, walls === 'wrap');
    this.target = foodTarget(food, n);
    this.rnd = rng(seed);
    for (let i = 0; i < this.target; i++) this.spawnFood();
    this.added = [];
    for (const pid of pids) this.add(pid, 0);
  }

  get order(): string[] {
    return this.snakes.map((s) => s.pid);
  }

  // ------------------------------------------------------------------ snakes

  /** A new snake (late joiners too), placed where there is room. */
  add(pid: string, now: number): Snake {
    const old = this.byPid.get(pid);
    if (old) return old;
    const s: Snake = {
      pid,
      idx: this.snakes.length,
      alive: false,
      asleep: false,
      pts: [],
      angle: 0,
      want: 0,
      wantAt: 0,
      boost: false,
      boosting: false,
      fuel: 0,
      cool: false,
      mass: 0,
      peak: 0,
      kills: 0,
      deaths: 0,
      eaten: 0,
      backAt: now,
      safeUntil: 0,
      dropT: 0,
      by: null,
    };
    this.snakes.push(s);
    this.byPid.set(pid, s);
    this.spawn(s, now);
    return s;
  }

  /** Puts a snake back into the arena: the spot furthest from all other bodies of a few tries. */
  spawn(s: Snake, now: number) {
    let best: [number, number] = [0, 0];
    let bestD = -1;
    for (let k = 0; k < 24; k++) {
      const [x, y] = randomIn(this.arena, this.rnd, 0.72);
      let near = Infinity;
      for (const o of this.snakes) {
        if (o === s || !o.alive) continue;
        for (let i = 0; i < o.pts.length; i += 4) {
          const dd = Math.hypot(o.pts[i] - x, o.pts[i + 1] - y);
          if (dd < near) near = dd;
        }
      }
      if (near > bestD) {
        bestD = near;
        best = [x, y];
      }
      if (near > 260) break;
    }
    const [x, y] = best;
    // head roughly towards the middle, so a fresh snake doesn't start at the wall
    const angle = Math.atan2(-y, -x) + (this.rnd() - 0.5) * 1.6;
    s.alive = true;
    s.asleep = false;
    s.mass = START_MASS;
    s.peak = Math.max(s.peak, s.mass);
    s.angle = s.want = angle;
    s.wantAt = 0;
    this.headings.delete(s.pid);
    s.boost = s.boosting = false;
    s.fuel = this.boostMax;
    s.cool = false;
    s.safeUntil = now + SPAWN_SAFE_MS;
    s.by = null;
    // a short straight body behind the head
    s.pts = [];
    const len = lengthOf(s.mass);
    for (let d = 0; d <= len; d += 6) s.pts.push(x - Math.cos(angle) * d, y - Math.sin(angle) * d);
  }

  /**
   * The stick and the boost button of a player. `at`: when the player moved the stick (ctx.actedAt) – the next step lets
   * the turn begin there, not when the message arrived.
   */
  pad(pid: string, x: number, y: number, boost: boolean, at = 0) {
    const s = this.byPid.get(pid);
    if (!s) return;
    if (Math.hypot(x, y) >= DEADZONE) {
      const want = Math.atan2(y, x);
      // (the oldest input that waits counts: the turn began with it)
      if (Math.abs(wrapAngle(want - s.want)) > 0.02) s.wantAt ||= at;
      s.want = want;
    }
    s.boost = boost;
  }

  /** The phone is gone (too long): the snake leaves the arena – as food – until it is back. */
  sleep(pid: string, ev: WorldEvent[]) {
    const s = this.byPid.get(pid);
    if (!s || s.asleep) return;
    if (s.alive) this.kill(s, null, 'wall', ev, false);
    s.asleep = true;
  }

  wake(pid: string, now: number) {
    const s = this.byPid.get(pid);
    if (!s || !s.asleep) return;
    s.asleep = false;
    // a moment to look at the TV first
    if (!s.alive) s.backAt = now + 1000;
  }

  kill(s: Snake, by: Snake | null, how: OutHow, ev: WorldEvent[], count = true) {
    const x = s.pts[0],
      y = s.pts[1];
    const mass = s.mass;
    this.corpse(s);
    s.alive = false;
    s.boost = s.boosting = false;
    s.pts = [];
    s.mass = 0;
    s.backAt = Infinity; // set by the caller's now in step()
    s.by = by?.pid ?? null;
    if (count) s.deaths++;
    if (by) by.kills++;
    ev.push({ e: 'out', pid: s.pid, by: by?.pid ?? null, how, mass: Math.round(mass), x, y });
  }

  /** The body falls apart into food: bigger pellets in the snake's colour along the path. */
  corpse(s: Snake) {
    const pts = s.pts;
    const n = pts.length / 2;
    if (!n) return;
    const total = Math.max(3, s.mass * CORPSE_SHARE);
    const count = Math.max(3, Math.min(n, 160, Math.ceil(total / 4)));
    const v = total / count;
    for (let k = 0; k < count; k++) {
      const i = Math.min(n - 1, Math.floor((k / count) * n));
      const jitter = widthOf(s.mass) * 0.6;
      this.addFood(
        pts[i * 2] + (this.rnd() - 0.5) * jitter,
        pts[i * 2 + 1] + (this.rnd() - 0.5) * jitter,
        Math.max(1, Math.round(v * 10) / 10),
        FOOD_SNAKE0 + s.idx,
        false,
      );
    }
  }

  // ------------------------------------------------------------------ food

  cellOf(x: number, y: number): number {
    return (Math.floor(y / CELL) + 1000) * 4096 + Math.floor(x / CELL) + 1000;
  }

  addFood(x: number, y: number, v: number, c: number, natural: boolean): Food | null {
    // keep it inside the wall
    [x, y] = clampIn(this.arena, x, y, 8);
    const f: Food = { id: this.nextFood++, x, y, v, c, natural };
    this.food.set(f.id, f);
    const cell = this.cellOf(x, y);
    let set = this.grid.get(cell);
    if (!set) this.grid.set(cell, (set = new Set()));
    set.add(f.id);
    if (natural) this.natural++;
    this.added.push(foodRow(f));
    return f;
  }

  removeFood(f: Food) {
    this.food.delete(f.id);
    this.grid.get(this.cellOf(f.x, f.y))?.delete(f.id);
    if (f.natural) this.natural--;
    this.removed.push(f.id);
  }

  spawnFood() {
    const a = this.arena;
    const [x, y] = randomIn(a, this.rnd, 1 - 14 / Math.min(a.w, a.h));
    const roll = this.rnd();
    const v = roll < 0.7 ? 1 : roll < 0.93 ? 2 : 4;
    this.addFood(x, y, v, Math.floor(this.rnd() * FOOD_COLORS.length), true);
  }

  /** The food within `rad` of (x, y). */
  foodNear(x: number, y: number, rad: number): Food[] {
    const out: Food[] = [];
    const c0 = Math.floor((x - rad) / CELL),
      c1 = Math.floor((x + rad) / CELL);
    const r0 = Math.floor((y - rad) / CELL),
      r1 = Math.floor((y + rad) / CELL);
    for (let cy = r0; cy <= r1; cy++) {
      for (let cx = c0; cx <= c1; cx++) {
        const set = this.grid.get((cy + 1000) * 4096 + cx + 1000);
        if (!set) continue;
        for (const id of set) {
          const f = this.food.get(id)!;
          if (Math.hypot(f.x - x, f.y - y) <= rad) out.push(f);
        }
      }
    }
    return out;
  }

  // ------------------------------------------------------------------ the step

  step(dt: number, now: number): WorldEvent[] {
    const ev: WorldEvent[] = [];
    // back from the dead
    for (const s of this.snakes) {
      if (!s.alive && !s.asleep && now >= s.backAt) {
        this.spawn(s, now);
        ev.push({ e: 'spawn', pid: s.pid });
      }
    }
    // move
    for (const s of this.snakes) {
      if (!s.alive) continue;
      // The stick was moved a while before its message got here (the way up, the wait for this
      // step): the turn starts where the snake looked back then, and has turned since – as if
      // the phone were next to the server. Only the heading is made up for; the head stays.
      if (s.wantAt) {
        const before = now - dt * 1000;
        const ago = credit(s.wantAt, before);
        if (ago > 0) {
          const then = this.headings.at(s.pid, before - ago) ?? s.angle;
          s.angle = turnTo(then, s.want, (turnOf(widthOf(s.mass)) * ago) / 1000);
        }
        s.wantAt = 0;
      }
      const boosting = s.boost && s.mass >= BOOST_MIN && (!this.boostMax || !s.cool);
      s.boosting = boosting;
      if (this.boostMax) this.fuel(s, boosting, dt);
      const h = moveHead(
        { x: s.pts[0], y: s.pts[1], angle: s.angle, want: s.want },
        s.mass,
        boosting,
        dt,
        this.arena,
      );
      s.angle = h.angle;
      this.headings.record(s.pid, s.angle, now);
      s.pts.unshift(h.x, h.y);
      if (boosting) {
        s.mass = Math.max(BOOST_MIN - 1, s.mass - BOOST_COST * dt);
        s.dropT += dt;
        if (s.dropT >= DROP_EVERY) {
          s.dropT = 0;
          const n = s.pts.length;
          this.addFood(s.pts[n - 2], s.pts[n - 1], 1, FOOD_SNAKE0 + s.idx, false);
        }
      }
      trim(s.pts, lengthOf(s.mass));
    }
    // eat
    for (const s of this.snakes) {
      if (!s.alive) continue;
      const w = widthOf(s.mass);
      for (const f of this.foodNear(s.pts[0], s.pts[1], w / 2 + 14)) {
        this.removeFood(f);
        s.mass += f.v;
        s.eaten++;
      }
      if (s.mass > s.peak) s.peak = s.mass;
    }
    // crash: the wall, other bodies, another head (the longer snake lives)
    const dead = new Map<Snake, { by: Snake | null; how: OutHow }>();
    for (const s of this.snakes) {
      if (!s.alive) continue;
      const hx = s.pts[0],
        hy = s.pts[1];
      const hr = widthOf(s.mass) / 2;
      if (!this.arena.wrap && wallGap(this.arena, hx, hy) < hr) {
        dead.set(s, { by: null, how: 'wall' });
        continue;
      }
      if (now < s.safeUntil) continue;
      for (const o of this.snakes) {
        if (o === s || !o.alive || now < o.safeUntil) continue;
        const how = crashInto(s, o);
        if (!how) continue;
        dead.set(s, { by: o, how });
        break;
      }
      if (!this.passthrough && !dead.has(s) && this.bitesItself(s))
        dead.set(s, { by: null, how: 'self' });
    }
    for (const [s, { by, how }] of dead) {
      this.kill(s, by, how, ev);
      s.backAt = now + RESPAWN_MS;
    }
    // new natural food
    for (let k = 0; k < SPAWN_PER_STEP && this.natural < this.target; k++) this.spawnFood();
    return ev;
  }

  /** The boost uses up its seconds and recharges as fast; emptied, it waits until it is full. */
  fuel(s: Snake, boosting: boolean, dt: number) {
    if (boosting) {
      s.fuel = Math.max(0, s.fuel - dt);
      if (s.fuel <= 0) s.cool = true;
    } else {
      s.fuel = Math.min(this.boostMax, s.fuel + dt);
      if (s.fuel >= this.boostMax) s.cool = false;
    }
  }

  /** The head touches its own body past the neck (only counts with `passthrough` off). */
  bitesItself(s: Snake): boolean {
    const pts = s.pts;
    const hx = pts[0],
      hy = pts[1];
    const w = widthOf(s.mass);
    const reach = w * HIT;
    for (let i = along(pts, w * NECK); i < pts.length; i += 2) {
      const dx = pts[i] - hx,
        dy = pts[i + 1] - hy;
      if (dx * dx + dy * dy < reach * reach) return true;
    }
    return false;
  }

  // ------------------------------------------------------------------ the wire

  row(s: Snake, now: number): SnakeRow {
    let f = 0;
    if (s.alive) f |= F_ALIVE;
    if (s.alive && s.boosting) f |= F_BOOST;
    if (s.alive && now < s.safeUntil) f |= F_SAFE;
    if (s.asleep) f |= F_ASLEEP;
    const x = s.pts[0] ?? 0,
      y = s.pts[1] ?? 0;
    return [
      Math.round(x * 10),
      Math.round(y * 10),
      Math.round(s.angle * 100),
      Math.round(s.mass),
      f,
      Math.round(s.want * 100),
    ];
  }

  /** The TV's tick: every head, the food changes (and everything with `full`). */
  tick(now: number, full: boolean): SnakeTick {
    const t: SnakeTick = {
      p: this.snakes.map((s) => this.row(s, now)),
      fa: this.added,
      fr: this.removed,
    };
    this.added = [];
    this.removed = [];
    if (full) t.full = this.full();
    return t;
  }

  /** Everything there is: for a screen that starts to look (or missed something). */
  full(): NonNullable<SnakeTick['full']> {
    return { food: this.foodRows(), bodies: this.snakes.map((s) => bodyRow(s.pts)) };
  }

  foodRows(): FoodRow[] {
    return [...this.food.values()].map(foodRow);
  }

  /** place by mass right now: pid → 1, 2, … (dead snakes have no mass) */
  ranks(): Map<string, number> {
    const sorted = [...this.snakes].sort((a, b) => b.mass - a.mass);
    const out = new Map<string, number>();
    let last = -1,
      rank = 0;
    sorted.forEach((s, i) => {
      const m = Math.round(s.mass);
      if (m !== last) rank = i + 1;
      last = m;
      out.set(s.pid, rank);
    });
    return out;
  }

  /**
   * A phone's tick: its own head, the bodies and food around it – with `passthrough` off its own
   * body (past the neck) too, so a bot steers clear of it.
   */
  phoneTick(pid: string, rank: number, radar = true): PhoneTick {
    const s = this.byPid.get(pid);
    const t: PhoneTick = {
      me: null,
      mass: Math.round(s?.mass ?? 0),
      rank,
      near: [],
      food: [],
      arena: this.arena,
      fuel: this.boostMax ? Math.round(((s?.fuel ?? 0) * 100) / this.boostMax) / 100 : null,
      cool: !!s?.cool,
    };
    if (!s || !s.alive) return t;
    const hx = s.pts[0],
      hy = s.pts[1];
    t.me = [Math.round(hx), Math.round(hy), Math.round(s.angle * 100) / 100, widthOf(s.mass)];
    if (!radar) return t;
    for (const o of this.snakes) {
      if (o === s || !o.alive) continue;
      const or = Math.round(widthOf(o.mass) / 2);
      for (let i = 0; i < o.pts.length && t.near.length < 3 * 160; i += 4) {
        const x = o.pts[i],
          y = o.pts[i + 1];
        if (Math.abs(x - hx) < NEAR && Math.abs(y - hy) < NEAR)
          t.near.push(Math.round(x), Math.round(y), or);
      }
    }
    if (!this.passthrough) {
      const w = widthOf(s.mass);
      const sr = Math.round(w / 2);
      for (let i = along(s.pts, w * NECK); i < s.pts.length && t.near.length < 3 * 160; i += 4) {
        const x = s.pts[i],
          y = s.pts[i + 1];
        if (Math.abs(x - hx) < NEAR && Math.abs(y - hy) < NEAR)
          t.near.push(Math.round(x), Math.round(y), sr);
      }
    }
    const food = this.foodNear(hx, hy, NEAR)
      .map((f) => ({ f, d: Math.hypot(f.x - hx, f.y - hy) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, 14);
    for (const { f } of food) t.food.push(Math.round(f.x), Math.round(f.y), f.v);
    return t;
  }
}

/** Where the head of `s` touches `o`: the index of the nearest point of its body (0: its head), or -1. */
function touch(s: Snake, o: Snake): number {
  const hx = s.pts[0],
    hy = s.pts[1];
  const reach = ((widthOf(s.mass) + widthOf(o.mass)) / 2) * HIT;
  // quick reject: the body's bounding circle is roughly its length around the head
  if (Math.hypot(o.pts[0] - hx, o.pts[1] - hy) > lengthOf(o.mass) + reach + 20) return -1;
  let hit = -1;
  let best = reach * reach;
  for (let i = 0; i < o.pts.length; i += 2) {
    const dx = o.pts[i] - hx,
      dy = o.pts[i + 1] - hy;
    const dd = dx * dx + dy * dy;
    if (dd < best) {
      best = dd;
      hit = i;
    }
  }
  return hit;
}

/**
 * How `s` crashes into `o` right now, or null when it doesn't. A head in a body always loses, however
 * long its snake is. Head to head the longer snake lives on; equally long (as shown), both crash.
 */
function crashInto(s: Snake, o: Snake): OutHow | null {
  const hit = touch(s, o);
  if (hit < 0) return null;
  const back = touch(o, s);
  const reach = ((widthOf(s.mass) + widthOf(o.mass)) / 2) * HIT;
  const heads = Math.hypot(o.pts[0] - s.pts[0], o.pts[1] - s.pts[1]) < reach;
  // (heads that slipped past each other within one step are nearest to the other's neck, both)
  if (heads && (hit === 0) === (back === 0))
    return Math.round(s.mass) > Math.round(o.mass) ? null : 'head';
  // only the other one is in a body: it ran into this one
  return hit === 0 ? null : 'snake';
}

/** Cuts the path [x, y, …] (head first) to `len` world units. */
export function trim(pts: number[], len: number) {
  let acc = 0;
  for (let i = 2; i < pts.length; i += 2) {
    const dx = pts[i] - pts[i - 2],
      dy = pts[i + 1] - pts[i - 1];
    const seg = segLen(dx, dy);
    if (acc + seg >= len) {
      const k = seg > 0 ? (len - acc) / seg : 0;
      pts[i] = pts[i - 2] + dx * k;
      pts[i + 1] = pts[i - 1] + dy * k;
      pts.length = i + 2;
      return;
    }
    acc += seg;
  }
}

/** The index (into [x, y, …], head first) of the first point more than `len` along the path. */
export function along(pts: number[], len: number): number {
  let acc = 0;
  for (let i = 2; i < pts.length; i += 2) {
    acc += segLen(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]);
    if (acc > len) return i;
  }
  return pts.length;
}

/** a body for the wire: rounded, every second point (the TV draws a smooth line through them) */
function bodyRow(pts: number[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < pts.length; i += 4) out.push(Math.round(pts[i]), Math.round(pts[i + 1]));
  const n = pts.length;
  if (n >= 2 && (n - 2) % 4 !== 0) out.push(Math.round(pts[n - 2]), Math.round(pts[n - 1]));
  return out;
}

const foodRow = (f: Food): FoodRow => [f.id, Math.round(f.x), Math.round(f.y), f.v, f.c];
