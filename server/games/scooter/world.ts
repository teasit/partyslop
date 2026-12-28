import {
  BLAME_S,
  CAR_R,
  CHIP_R,
  chipsFor,
  collide,
  drive,
  MAX_CHARGE,
  newCar,
  NO_STICK,
  NUDGE,
  packCar,
  radiusAt,
  radiusFor,
  ROUND_S,
  STEP,
  type Car,
  type ChipAmount,
  type ChipRow,
  type ScooterEvent,
  type Stick,
} from '../../../shared/games/scooter.ts';
import { rng } from '../../../shared/rng.ts';

export interface Rider extends Car {
  pid: string;
  stick: Stick;
  /** a press that came and went between two steps still counts */
  pressed: boolean;
  kicks: number;
  /** boosts used in this round */
  boosts: number;
  /** who hit it last, and when (s) */
  by: string | null;
  byAt: number;
  /** when it fell (s; null: still up there) */
  outAt: number | null;
}

/** a new chip comes after this long (s) */
const CHIP_EVERY = 0.9;
/** chips keep this far from the edge and from the cars (m) */
const CHIP_EDGE = 1.6;
const CHIP_GAP = 2.6;
/** two cars that keep touching: one crash in this time is told (s) */
const HIT_GAP = 0.25;

/**
 * One round: the cars, the chips and the platform that gets smaller. It knows no clock, only the
 * seconds since the start (`t`), so a pause needs nothing from it.
 */
export class World {
  t = 0;
  r0: number;
  shrink: boolean;
  riders: Rider[];
  byPid: Map<string, Rider>;
  chips: ChipRow[] = [];
  /** the chips changed since the last tick */
  fresh = true;
  private want: number;
  private chipAt = 0;
  private ids = 0;
  private rnd: () => number;
  private told = new Map<string, number>();

  constructor(o: { pids: string[]; chips: ChipAmount; shrink: boolean; seed: number }) {
    this.rnd = rng(o.seed);
    this.r0 = radiusFor(o.pids.length);
    this.shrink = o.shrink;
    this.want = chipsFor(o.chips, o.pids.length);
    // in a circle, everybody looks at the middle
    const turn = this.rnd() * Math.PI * 2;
    this.riders = o.pids.map((pid, i) => {
      const q = turn + (i / o.pids.length) * Math.PI * 2;
      const r = this.r0 * 0.68;
      return {
        ...newCar(Math.cos(q) * r, Math.sin(q) * r, q + Math.PI),
        pid,
        stick: NO_STICK,
        pressed: false,
        kicks: 0,
        boosts: 0,
        by: null,
        byAt: -Infinity,
        outAt: null,
      };
    });
    this.byPid = new Map(this.riders.map((r) => [r.pid, r]));
    for (let i = 0; i < this.want; i++) this.spawnChip();
  }

  get radius(): number {
    return radiusAt(this.r0, this.t, this.shrink);
  }

  get alive(): Rider[] {
    return this.riders.filter((r) => r.alive);
  }

  /** The round is decided. */
  get over(): boolean {
    return this.alive.length <= 1 || this.t >= ROUND_S;
  }

  pad(pid: string, stick: Stick) {
    const r = this.byPid.get(pid);
    if (!r) return;
    if (stick.b && !r.stick.b) r.pressed = true;
    r.stick = { x: stick.x, y: stick.y, b: stick.b };
  }

  step(dt: number): ScooterEvent[] {
    const ev: ScooterEvent[] = [];
    for (let left = dt; left > 1e-6; left -= STEP) this.sub(Math.min(STEP, left), ev);
    return ev;
  }

  private sub(dt: number, ev: ScooterEvent[]) {
    this.t += dt;
    const cars = this.alive;
    for (const r of cars) {
      const s = r.pressed ? { ...r.stick, b: r.stick.b | 1 } : r.stick;
      if (r.pressed && r.held) r.held = false;
      r.pressed = false;
      const n = drive(r, s, dt);
      if (n) {
        r.boosts++;
        ev.push({ e: 'boost', pid: r.pid, n });
      }
    }
    for (let i = 0; i < cars.length; i++)
      for (let j = i + 1; j < cars.length; j++) this.crash(cars[i], cars[j], ev);
    this.pickUp(cars, ev);
    const R = this.radius;
    for (const r of cars) if (Math.hypot(r.x, r.y) > R) this.fall(r, ev);
    // what lay on a ring went down with it
    const there = this.chips.length;
    this.chips = this.chips.filter(([, x, y]) => Math.hypot(x, y) < R);
    if (this.chips.length !== there) this.fresh = true;
    this.chipAt -= dt;
    if (this.chipAt <= 0 && this.chips.length < this.want) {
      this.chipAt = CHIP_EVERY;
      this.spawnChip();
    }
  }

  private crash(a: Rider, b: Rider, ev: ScooterEvent[]) {
    const v = collide(a, b);
    if (v < NUDGE) return;
    a.by = b.pid;
    b.by = a.pid;
    a.byAt = b.byAt = this.t;
    const key = `${a.pid}|${b.pid}`;
    if (this.t - (this.told.get(key) ?? -9) < HIT_GAP) return;
    this.told.set(key, this.t);
    const mid = (p: number, q: number) => Math.round(((p + q) / 2) * 100) / 100;
    ev.push({
      e: 'hit',
      a: a.pid,
      b: b.pid,
      x: mid(a.x, b.x),
      y: mid(a.y, b.y),
      v: Math.round(v * 10) / 10,
    });
  }

  private pickUp(cars: Rider[], ev: ScooterEvent[]) {
    for (const r of cars) {
      if (r.charge >= MAX_CHARGE) continue;
      const i = this.chips.findIndex(([, x, y]) => Math.hypot(x - r.x, y - r.y) < CHIP_R);
      if (i < 0) continue;
      this.chips.splice(i, 1);
      this.fresh = true;
      r.charge++;
      ev.push({ e: 'chip', pid: r.pid });
    }
  }

  /** Over the edge (or its phone is gone for good). */
  fall(r: Rider, ev: ScooterEvent[]) {
    if (!r.alive) return;
    r.alive = false;
    r.outAt = this.t;
    const by = this.t - r.byAt <= BLAME_S ? r.by : null;
    if (by) this.byPid.get(by)!.kicks++;
    ev.push({
      e: 'out',
      pid: r.pid,
      by,
      x: r.x,
      y: r.y,
      vx: r.vx,
      vy: r.vy,
      left: this.alive.length,
    });
  }

  private spawnChip() {
    const R = this.radius - CHIP_EDGE;
    let best: [number, number] | null = null;
    let room = -1;
    // a free place; if there is none, the one with the most room
    for (let k = 0; k < 12 && room < CHIP_GAP; k++) {
      const q = this.rnd() * Math.PI * 2;
      const d = Math.sqrt(this.rnd()) * R;
      const [x, y] = [Math.cos(q) * d, Math.sin(q) * d];
      const gap = Math.min(
        ...this.alive.map((r) => Math.hypot(r.x - x, r.y - y) - CAR_R),
        ...this.chips.map(([, a, b]) => Math.hypot(a - x, b - y)),
      );
      if (gap > room) [room, best] = [gap, [x, y]];
    }
    if (!best) return;
    const cm = (v: number) => Math.round(v * 100) / 100;
    this.chips.push([++this.ids, cm(best[0]), cm(best[1])]);
    this.fresh = true;
  }

  rows() {
    return this.riders.map((r) => packCar(r, r.stick));
  }

  /** The places, best first: who fell later is better, who fell in the same step shares. */
  places(): { rider: Rider; place: number }[] {
    const key = (r: Rider) => r.outAt ?? Infinity;
    const list = [...this.riders].sort((a, b) => (key(a) === key(b) ? 0 : key(b) - key(a)));
    return list.map((rider) => ({
      rider,
      place: 1 + list.filter((q) => key(q) > key(rider)).length,
    }));
  }
}
