/**
 * Vollgas – the planner that places models round a track (decor.ts and lands/ say which): beside the
 * road, along it or somewhere in the land, never on a road, in a tunnel or in each other.
 */
import { rng } from '../../rng.ts';
import type { Model, Placed } from '../../models/model.ts';
import { terrainOf } from './terrain.ts';
import { CUT, DS, F_LOOP, GROUND_UNDER, newFrame, type Cut, type Track } from './track.ts';

/** a round place on the ground */
export interface Spot {
  x: number;
  z: number;
  r: number;
}

/** A model that moves: its parts, and maybe the whole of it in a circle round (x, z). */
export interface Mover extends Placed {
  /** radius (m) and speed (rad/s, + = anticlockwise seen from above); its nose leads */
  orbit?: { r: number; speed: number };
}

/** A hill of earth under a model that stands beside a road above the ground: its top. */
export interface Mound extends Spot {
  y: number;
}

export interface Decor {
  still: Placed[];
  /** more that stands still, which a slow device leaves out */
  extras: Placed[];
  moving: Mover[];
  /** where something stands: nothing else may grow there */
  keep: Spot[];
  mounds: Mound[];
  /** where nothing is under the road (`relief: 'none'`): the floating rocks that models stand on */
  rafts: Mound[];
}

/** the sea of a beach begins this far behind the track (m) */
export const SHORE = 16;

export const TAU = Math.PI * 2;

/** The area between the track and a shortcut (water, lava): rows of points across it. */
export function cutPool(t: Track, c: Cut) {
  const f = newFrame();
  const N = 40;
  const rows: [number[], number[]][] = [];
  for (let i = 1; i < N; i++) {
    const a = t.frame(c.s0 + (c.span * i) / N, f);
    const A = [a.x, a.z];
    const b = t.frame(CUT * (c.i + 1) + (c.len * i) / N, f);
    rows.push([A, [b.x, b.z]]);
  }
  const ring = [...rows.map((r) => r[0]), ...rows.map((r) => r[1]).reverse()];
  const has = (x: number, z: number) => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ax, az] = ring[i],
        [bx, bz] = ring[j];
      if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
    }
    return inside;
  };
  /** the point of it that is furthest from both roads */
  const mid = () => {
    const [a, b] = rows[rows.length >> 1];
    return { x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, r: Math.hypot(a[0] - b[0], a[1] - b[1]) };
  };
  return { rows, has, mid };
}

/** The shortcuts' areas that are filled: nothing stands in them. */
export const poolsOf = (t: Track) =>
  t.cuts.filter((c) => t.def.cuts![c.i].pool).map((c) => cutPool(t, c));

/** Where the most room is beside the road (at most `most` metres wide): a volcano stands there. */
export function bigRoom(t: Track, most = 48): Spot {
  const b = t.box;
  const pools = poolsOf(t);
  let best = { x: b.x0 - 50, z: b.z0 - 50, r: 34 };
  const room = (x: number, z: number) => {
    let q = Infinity;
    for (let i = 0; i < t.n; i += 4) q = Math.min(q, (t.px[i] - x) ** 2 + (t.pz[i] - z) ** 2);
    return Math.sqrt(q) - t.wall - 4;
  };
  let got = 24;
  for (let x = b.x0; x <= b.x1; x += 6)
    for (let z = b.z0; z <= b.z1; z += 6) {
      const r = pools.some((p) => p.has(x, z)) ? 0 : Math.min(most, room(x, z));
      if (r > got) best = { x, z, r: (got = r) };
    }
  return best;
}

/** a bend tighter than this radius (m) gets arrows on its outside */
const BEND_R = 75;
/** road this far over the ground (m) has nothing beside it: a bridge, the way up into a loop */
const RAISED = 4.8;
/** … and from this much on (m) what stands there gets a hill of earth under it */
const MOUND = 0.25;
/** a hill gets this much wider per metre down */
export const MOUND_SLOPE = 0.4;

export interface Beside {
  x: number;
  y: number;
  z: number;
  /** the sample of the road beside it, and its side (1: left) */
  i: number;
  side: number;
}

export interface Put {
  scale?: number;
  seed?: number;
  tint?: number;
  variant?: number;
  y?: number;
  /** how much room it takes (default: by its `solid` and scale) */
  r?: number;
  orbit?: Mover['orbit'];
  /** with moving parts: a node of its own */
  moves?: boolean;
  /** nobody misses it on a slow device */
  extra?: boolean;
}

/** Places models round a track. */
export class Planner {
  still: Placed[] = [];
  extras: Placed[] = [];
  moving: Mover[] = [];
  keep: Spot[] = [];
  mounds: Mound[] = [];
  rafts: Mound[] = [];
  t: Track;
  /** the height of flat ground; `floor` knows the hills, too */
  ground: number;
  rnd: () => number;
  private pools: ReturnType<typeof cutPool>[];
  private roads: [number, number][];

  constructor(t: Track) {
    this.t = t;
    this.ground = t.minY - GROUND_UNDER;
    this.rnd = rng(4000 + (t.L | 0));
    this.pools = poolsOf(t);
    this.roads = [[0, t.n], ...t.cuts.map((c): [number, number] => [c.base, c.base + c.n])];
  }

  /** How high the ground is at a place (the lowest of it, for a model with `r` metres of foot). */
  floor(x: number, z: number, r = 0): number {
    if (this.t.def.theme.relief !== 'hills') return this.ground;
    const { at } = terrainOf(this.t);
    if (!r) return at(x, z);
    return Math.min(at(x, z), at(x - r, z), at(x + r, z), at(x, z - r), at(x, z + r));
  }

  /** between a and b */
  range(a: number, b: number) {
    return a + this.rnd() * (b - a);
  }

  /** No road within `r` metres of its barrier, no pool, nothing else standing there? */
  free(x: number, z: number, r: number): boolean {
    const { t } = this;
    const q = (t.wall + r) ** 2;
    for (const [i0, i1] of this.roads)
      for (let i = i0; i < i1; i += 4) {
        const dx = t.px[i] - x,
          dz = t.pz[i] - z;
        if (dx * dx + dz * dz < q) return false;
      }
    return (
      !this.pools.some((p) => p.has(x, z)) &&
      !this.keep.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r)
    );
  }

  /**
   * The place `out` metres behind the barrier beside the road at `s` (null: the road is high up
   * there, or there is no room for `r` metres of model). It is as high as the road's edge: over the
   * ground it gets a hill (not with `flat`: null).
   */
  beside(s: number, side: number, out: number, r: number, flat = false): Beside | null {
    const { t } = this;
    const i = Math.round(t.wrap(s) / DS) % t.n;
    const { relief = 'flat' } = t.def.theme;
    if (t.flags[i] & F_LOOP || t.tunnelAt(i * DS)) return null;
    if (relief === 'flat' && t.py[i] - t.minY > RAISED) return null;
    const d = side * (t.wall + out);
    const x = t.px[i] + t.bx[i] * d,
      z = t.pz[i] + t.bz[i] * d;
    if (!this.free(x, z, Math.min(r, out) - 0.3)) return null;
    // beside a banked bend: on the height of its edge, never under the ground
    if (relief === 'hills') {
      // the hills come up to the road by themselves; where they don't, it is a bridge
      const y = this.floor(x, z, Math.min(r, 4) * 0.6);
      return t.py[i] - y > RAISED ? null : { x, y, z, i, side };
    }
    const y = Math.max(this.ground, t.py[i] + t.by[i] * side * t.wall - GROUND_UNDER);
    // (a raft of rock floats there, its foot some metres down)
    if (relief === 'none') return this.buries(x, y, z, r) ? null : { x, y, z, i, side };
    const h = y - this.ground;
    if (h > MOUND && (flat || this.buries(x, y, z, r + h * MOUND_SLOPE))) return null;
    return { x, y, z, i, side };
  }

  /** Would a hill up to `y` with this foot lie on a road that runs lower? */
  private buries(x: number, y: number, z: number, foot: number): boolean {
    const { t } = this;
    const q = (t.wall + foot) ** 2;
    for (const [i0, i1] of this.roads)
      for (let i = i0; i < i1; i += 4) {
        const dx = t.px[i] - x,
          dz = t.pz[i] - z;
        if (dx * dx + dz * dz < q && t.py[i] < y) return true;
      }
    return false;
  }

  /** The turn of a model whose front looks from the road's edge at the road … */
  toRoad(p: Beside): number {
    return Math.atan2(-p.side * this.t.bx[p.i], -p.side * this.t.bz[p.i]);
  }

  /** … and at the drivers who come along it (`in`: 0 straight at them … 1 at the road). */
  toDrivers(p: Beside, inward = 0.3): number {
    const { t } = this;
    const k = p.side * inward;
    return Math.atan2(-t.tx[p.i] - k * t.bx[p.i], -t.tz[p.i] - k * t.bz[p.i]);
  }

  put(model: Model, at: { x: number; z: number; y?: number }, turn: number, o: Put = {}) {
    const scale = o.scale ?? 1;
    const size = model.solid;
    const r =
      o.r ?? (size ? ('r' in size ? size.r : Math.hypot(size.w, size.d) / 2) * scale : scale);
    const p: Mover = {
      model,
      x: at.x,
      y: o.y ?? at.y ?? this.floor(at.x, at.z, Math.min(r, 4) * 0.6),
      z: at.z,
      turn,
      scale,
      seed: o.seed ?? 1 + Math.floor(this.rnd() * 5),
      ...(o.tint !== undefined ? { tint: o.tint } : {}),
      ...(o.variant !== undefined ? { variant: o.variant } : {}),
      ...(o.orbit ? { orbit: o.orbit } : {}),
    };
    if (o.moves || o.orbit) this.moving.push(p);
    else (o.extra ? this.extras : this.still).push(p);
    if (o.orbit) return;
    this.keep.push({ x: at.x, z: at.z, r });
    const { relief } = this.t.def.theme;
    if (relief === 'none') {
      if (o.y === undefined && at.y !== undefined)
        this.rafts.push({ x: at.x, z: at.z, r: Math.max(1, r), y: p.y! });
    } else if (relief !== 'hills' && o.y === undefined && !o.extra && p.y! - this.ground > MOUND)
      this.mounds.push({ x: at.x, z: at.z, r: Math.max(0.6, r * 0.85), y: p.y! });
  }

  /**
   * `n` places somewhere in the land round the track, `r` metres of room each, up to `margin`
   * metres outside the track's bounds. `ok`: more to ask of a place.
   */
  scatter(
    n: number,
    r: number,
    margin: number,
    place: (x: number, z: number) => void,
    ok: (x: number, z: number) => boolean = () => true,
  ) {
    const b = this.t.box;
    for (let k = 0, done = 0; k < n * 8 && done < n; k++) {
      const x = this.range(b.x0 - margin, b.x1 + margin);
      const z = this.range(b.z0 - margin, b.z1 + margin);
      if (!ok(x, z) || !this.free(x, z, r)) continue;
      place(x, z);
      done++;
    }
  }

  /**
   * `n` places close to the road, between `near` and `far` metres behind its barrier (`flat`: only
   * where the road runs on the ground).
   */
  along(
    n: number,
    r: number,
    [near, far]: [number, number],
    place: (p: Beside) => void,
    flat = false,
  ) {
    for (let k = 0, done = 0; k < n * 8 && done < n; k++) {
      const p = this.beside(
        this.rnd() * this.t.L,
        this.rnd() < 0.5 ? 1 : -1,
        r + this.range(near, far),
        r,
        flat,
      );
      if (!p) continue;
      place(p);
      done++;
    }
  }

  /** The pieces of the lap that bend tighter than BEND_R: [from, to] in metres, and which way. */
  bends(): { s0: number; s1: number; left: boolean }[] {
    const { t } = this;
    const out: { s0: number; s1: number; left: boolean }[] = [];
    let from = -1;
    for (let i = 0; i <= t.n; i++) {
      const k = i < t.n ? t.kg[i] : 0;
      const bent = Math.abs(k) > 1 / BEND_R && !(t.flags[i % t.n] & F_LOOP);
      if (bent && from < 0) from = i;
      else if (from >= 0 && (!bent || Math.sign(k) !== Math.sign(t.kg[from]))) {
        if ((i - from) * DS > 24) out.push({ s0: from * DS, s1: i * DS, left: t.kg[from] > 0 });
        from = bent ? i : -1;
      }
    }
    return out;
  }

  /** The straights: [from, to] in metres, at least `min` long. */
  straights(min: number): [number, number][] {
    const { t } = this;
    const out: [number, number][] = [];
    let from = -1;
    for (let i = 0; i <= t.n; i++) {
      const flat = i < t.n && Math.abs(t.kg[i]) < 1 / 400 && !(t.flags[i] & F_LOOP);
      if (flat && from < 0) from = i;
      else if (!flat && from >= 0) {
        if ((i - from) * DS >= min) out.push([from * DS, i * DS]);
        from = -1;
      }
    }
    return out;
  }
}
