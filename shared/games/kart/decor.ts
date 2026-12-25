/**
 * Vollgas – what stands around a track: the models of shared/models/ (grandstands, signs, farms,
 * huts, boats, neon, ruins …) placed beside the road and in the land around it, the same on every
 * screen. Only a list: the scene (client/games/kart/world.ts) makes meshes of it.
 *
 * `still` is merged into the world's meshes; `moving` has parts that move (a crowd, a rotor, a
 * lighthouse) or goes round in circles (an airship, a dragon) and gets a node of its own – on a slow
 * device they stand still like the rest, and `extras` (the trees, rocks and plants further out) are
 * left out there.
 */
import { rng } from '../../rng.ts';
import type { Model, Placed } from '../../models/model.ts';
import {
  cornerSign,
  grandstand,
  lapTower,
  scoreBoard,
  spotlightTower,
} from '../../models/packs/arena.ts';
import {
  airship,
  castleTower,
  propPlane,
  ruinedTower,
  windTurbine,
} from '../../models/packs/battlefield.ts';
import {
  apartmentHouse,
  billboard,
  bus,
  car,
  diner,
  gasStation,
  highRise,
  streetLamp,
  van,
  waterTower,
} from '../../models/packs/city.ts';
import { cow, dragon, horse, seagull, sheep } from '../../models/packs/creatures.ts';
import {
  beachBall,
  buoy,
  circlingShark,
  deckChair,
  hut,
  lifeguardTower,
  lighthouse,
  palmIslet,
  pirateShip,
  rockArch,
  rowboat,
  sailboat,
  sandcastle,
  skullRock,
  surfboard,
  tikiBar,
  tikiTorch,
} from '../../models/packs/island.ts';
import {
  acaciaTree,
  agave,
  bigBoulder,
  birchTree,
  cactus,
  canyonArch,
  crystalRock,
  fieldRock,
  firTree,
  leafyTree,
  rockPlateau,
  steamGeyser,
  sunflower,
} from '../../models/packs/nature.ts';
import {
  neonArch,
  neonPalm,
  neonTriangle,
  retroSun,
  speakerTower,
  synthColumn,
  wireMountains,
} from '../../models/packs/retro.ts';
import {
  bouncyCastle,
  farmBarn,
  farmhouse,
  farmSilo,
  farmTractor,
  farmWindmill,
  hayBale,
  partyBalloonArch,
  scarecrow,
  wheatField,
} from '../../models/packs/seasons.ts';
import { ufo } from '../../models/packs/space.ts';
import { CUT, DS, F_LOOP, newFrame, type Cut, type Track } from './track.ts';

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
}

/** the ground around a track is this far under its lowest road (m) */
export const GROUND_UNDER = 0.4;
/** the sea of a beach begins this far behind the track (m) */
export const SHORE = 16;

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

/** Where the most room is beside the road (at most `most` metres wide): a volcano stands there. */
export function bigRoom(t: Track, most = 48): Spot {
  const b = t.box;
  const pools = t.cuts.map((c) => cutPool(t, c));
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

interface Beside {
  x: number;
  y: number;
  z: number;
  /** the sample of the road beside it, and its side (1: left) */
  i: number;
  side: number;
}

interface Put {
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
class Planner {
  still: Placed[] = [];
  extras: Placed[] = [];
  moving: Mover[] = [];
  keep: Spot[] = [];
  mounds: Mound[] = [];
  t: Track;
  ground: number;
  rnd: () => number;
  private pools: ReturnType<typeof cutPool>[];
  private roads: [number, number][];

  constructor(t: Track) {
    this.t = t;
    this.ground = t.minY - GROUND_UNDER;
    this.rnd = rng(4000 + (t.L | 0));
    this.pools = t.cuts.map((c) => cutPool(t, c));
    this.roads = [[0, t.n], ...t.cuts.map((c): [number, number] => [c.base, c.base + c.n])];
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
    if (t.flags[i] & F_LOOP || t.py[i] - t.minY > RAISED) return null;
    const d = side * (t.wall + out);
    const x = t.px[i] + t.bx[i] * d,
      z = t.pz[i] + t.bz[i] * d;
    if (!this.free(x, z, Math.min(r, out) - 0.3)) return null;
    // beside a banked bend: on the height of its edge, never under the ground
    const y = Math.max(this.ground, t.py[i] + t.by[i] * side * t.wall - GROUND_UNDER);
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
      y: o.y ?? at.y ?? this.ground,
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
    if (o.y === undefined && !o.extra && p.y! - this.ground > MOUND)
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

/** What every track has: the grandstands at the start, arrows round the bends, boards and lamps. */
function raceDay(p: Planner) {
  const { t } = p;
  const th = t.def.theme;
  const [a, b] = th.wall;
  // grandstands along the start straight, the crowd bobs
  for (const side of [1, -1])
    for (const s of [20, 36]) {
      const at = p.beside(s, side, 5, 6);
      if (at)
        p.put(grandstand, at, p.toRoad(at), { scale: 2.6, moves: true, r: 6, tint: a, seed: 1 });
    }
  const tower = p.beside(3, -1, 2.5, 2);
  if (tower) p.put(lapTower, tower, p.toDrivers(tower, 0.6), { scale: 1.8 });
  const board = p.beside(52, 1, 4, 4);
  if (board) p.put(scoreBoard, board, p.toDrivers(board, 0.5), { scale: 2.2, moves: true });
  // arrows on the outside of every bend, from before it to its middle
  for (const bend of p.bends()) {
    const side = bend.left ? -1 : 1;
    const to = (bend.s0 + bend.s1) / 2 + 6;
    for (let s = bend.s0 - 10; s < to; s += 6.5) {
      const at = p.beside(s, side, 1.3, 1.4);
      // (variant 1: the arrows point to the driver's left)
      if (at)
        p.put(cornerSign, at, p.toDrivers(at, 0.45), {
          scale: 1.5,
          variant: bend.left ? 1 : 0,
          tint: (Math.round(s / 6.5) & 1) === 0 ? a : b,
          r: 1.4,
        });
    }
  }
  // boards along the straights, at night lamps and floodlights too
  let n = 0;
  for (const [s0, s1] of p.straights(45))
    for (let s = s0 + 22; s < s1 - 12; s += 46) {
      const side = n++ % 2 ? 1 : -1;
      const at = p.beside(s, side, 5, 4);
      if (at) p.put(billboard, at, p.toDrivers(at, 0.55), { scale: 1.9, variant: n % 3 });
    }
  if (!th.night) return;
  for (let s = 10, k = 0; s < t.L; s += 34, k++) {
    const side = k % 2 ? 1 : -1;
    const at = p.beside(s, side, 1.6, 1.2);
    if (at) p.put(streetLamp, at, p.toRoad(at), { scale: 1.9, r: 1.2 });
  }
  for (const s of [8, 44]) {
    const at = p.beside(s, s < 20 ? 1 : -1, 2, 1.5);
    if (at) p.put(spotlightTower, at, p.toRoad(at), { scale: 2.4, moves: true, r: 1.5 });
  }
}

const TAU = Math.PI * 2;

/** Sonnenring: a meadow with a farm, cattle, a fair and wind turbines; an airship goes round. */
function meadow(p: Planner) {
  const { t } = p;
  const b = t.box;
  const mid = { x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2 };
  // the farm, where there is room for it
  p.scatter(1, 20, 20, (x, z) => {
    const turn = p.range(0, TAU);
    const at = (dx: number, dz: number) => ({
      x: x + dx * Math.cos(turn) + dz * Math.sin(turn),
      z: z - dx * Math.sin(turn) + dz * Math.cos(turn),
    });
    p.put(farmBarn, at(-8, 0), turn, { scale: 2, r: 8 });
    p.put(farmhouse, at(7, -6), turn + 0.4, { scale: 1.8, r: 6 });
    p.put(farmSilo, at(-15, 7), turn, { scale: 1.8, r: 3 });
    p.put(farmWindmill, at(13, 9), turn - 0.6, { scale: 2.2, moves: true, r: 4 });
    p.put(farmTractor, at(1, 9), turn + 2, { scale: 1.7, r: 3 });
    p.put(scarecrow, at(-2, -13), turn + 1, { scale: 1.6, r: 2 });
    for (let i = 0; i < 8; i++)
      p.put(wheatField, at(-12 + (i % 4) * 3.6, -16 - Math.floor(i / 4) * 3.4), turn, {
        scale: 1.7,
        r: 1.5,
      });
    p.keep.push({ x, z, r: 24 });
  });
  // a pasture: cattle in a loose herd
  p.scatter(1, 13, 10, (x, z) => {
    for (let i = 0; i < 6; i++) {
      const a = p.range(0, TAU),
        d = p.range(2, 11);
      const m = [cow, sheep, sheep, horse][Math.floor(p.rnd() * 4)];
      p.put(m, { x: x + Math.cos(a) * d, z: z + Math.sin(a) * d }, p.range(0, TAU), {
        scale: 1.7,
        r: 1.5,
      });
    }
    p.keep.push({ x, z, r: 13 });
  });
  // the fair behind the grandstands
  const fair = p.beside(64, -1, 9, 8);
  if (fair) p.put(bouncyCastle, fair, p.toRoad(fair), { scale: 1.9, r: 6 });
  const gate = p.beside(64, 1, 12, 5);
  if (gate) p.put(partyBalloonArch, gate, p.toRoad(gate), { scale: 2 });
  p.along(10, 1.4, [0.5, 6], (at) => p.put(hayBale, at, p.range(0, TAU), { scale: 1.5 }));
  p.along(22, 1, [0.3, 3], (at) => p.put(sunflower, at, p.toRoad(at), { scale: 1.5 }));
  // trees: some close to the road, most of them further out
  const tree = () => [leafyTree, leafyTree, birchTree, firTree, firTree][Math.floor(p.rnd() * 5)];
  p.along(22, 2.4, [1, 14], (at) =>
    p.put(tree(), at, p.range(0, TAU), { scale: p.range(1.5, 2.3), r: 2.4 }),
  );
  p.scatter(52, 2.6, 55, (x, z) =>
    p.put(tree(), { x, z }, p.range(0, TAU), { scale: p.range(1.6, 2.8), r: 2.6, extra: true }),
  );
  p.scatter(14, 2, 40, (x, z) =>
    p.put(p.rnd() < 0.5 ? bigBoulder : fieldRock, { x, z }, p.range(0, TAU), {
      scale: p.range(1, 1.8),
      extra: true,
    }),
  );
  // wind turbines out on the hills, an airship over it all
  p.scatter(
    3,
    5,
    70,
    (x, z) => p.put(windTurbine, { x, z }, p.range(0, TAU), { scale: 3.4, moves: true, r: 5 }),
    (x, z) => x < b.x0 - 25 || x > b.x1 + 25 || z < b.z0 - 25 || z > b.z1 + 25,
  );
  p.put(airship, mid, 0, { scale: 2.6, y: p.ground + 34, orbit: { r: 70, speed: 0.07 } });
}

/** Looping-Allee: a desert at dusk – cactus, rocks, a roadside stop; a plane goes round. */
function desert(p: Planner) {
  const { t } = p;
  const b = t.box;
  const mid = { x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2 };
  // the stop by the road: pumps, a diner, who parks there
  const stop = (at: Beside) => {
    const turn = p.toRoad(at);
    const to = (dx: number, dz: number) => ({
      x: at.x + dx * Math.cos(turn) + dz * Math.sin(turn),
      z: at.z - dx * Math.sin(turn) + dz * Math.cos(turn),
    });
    p.put(gasStation, to(-8, 0), turn, { scale: 1.6, r: 8 });
    p.put(diner, to(9, -2), turn, { scale: 1.5, r: 8 });
    p.put(car, to(-2, 7), turn + 1.5, { scale: 1.5, r: 3 });
    p.put(van, to(4, 8), turn + 1.7, { scale: 1.5, r: 3 });
    p.put(bus, to(12, 9), turn + 1.57, { scale: 1.4, r: 5 });
    p.keep.push({ x: at.x, z: at.z, r: 20 });
  };
  p.along(1, 17, [2, 8], stop, true);
  p.scatter(1, 6, 30, (x, z) => p.put(waterTower, { x, z }, p.range(0, TAU), { scale: 2.2 }));
  p.scatter(3, 9, 45, (x, z) =>
    p.put(canyonArch, { x, z }, p.range(0, TAU), { scale: p.range(2.4, 3.4), r: 9 }),
  );
  p.scatter(8, 7, 50, (x, z) =>
    p.put(rockPlateau, { x, z }, p.range(0, TAU), { scale: p.range(1.6, 3), r: 7 }),
  );
  p.along(8, 2, [0.5, 9], (at) =>
    p.put(cactus, at, p.range(0, TAU), { scale: p.range(1.5, 2.3), r: 2 }),
  );
  p.scatter(6, 2, 45, (x, z) =>
    p.put(cactus, { x, z }, p.range(0, TAU), { scale: p.range(1.5, 2.4), r: 2, extra: true }),
  );
  p.along(16, 3.5, [2, 16], (at) =>
    p.put(acaciaTree, at, p.range(0, TAU), { scale: p.range(1.6, 2.4), r: 3.5 }),
  );
  p.scatter(30, 2, 50, (x, z) =>
    p.put(p.rnd() < 0.4 ? bigBoulder : fieldRock, { x, z }, p.range(0, TAU), {
      scale: p.range(1, 2.2),
      extra: true,
    }),
  );
  p.scatter(40, 1.5, 45, (x, z) =>
    p.put(agave, { x, z }, p.range(0, TAU), { scale: 1.6, extra: true }),
  );
  p.scatter(
    3,
    5,
    70,
    (x, z) => p.put(windTurbine, { x, z }, p.range(0, TAU), { scale: 3.4, moves: true, r: 5 }),
    (x, z) => x < b.x0 - 25 || x > b.x1 + 25 || z < b.z0 - 25 || z > b.z1 + 25,
  );
  p.put(propPlane, mid, 0, { scale: 2.4, y: p.ground + 26, orbit: { r: 62, speed: -0.22 } });
}

/** Neon-Acht: a city of light – towers, neon, columns; a saucer goes round. */
function neon(p: Planner) {
  const { t } = p;
  const b = t.box;
  const mid = { x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2 };
  const outside = (x: number, z: number) =>
    x < b.x0 - 18 || x > b.x1 + 18 || z < b.z0 - 18 || z > b.z1 + 18;
  /** the turn that looks at the middle of the track */
  const inward = (x: number, z: number) => Math.atan2(mid.x - x, mid.z - z);
  // the sun of the eighties behind the first bend, mountains of wire on the horizon
  p.put(retroSun, { x: b.x1 + 85, z: mid.z }, inward(b.x1 + 85, mid.z), {
    scale: 9,
    y: p.ground - 6,
    r: 20,
  });
  p.scatter(
    4,
    22,
    95,
    (x, z) => p.put(wireMountains, { x, z }, inward(x, z), { scale: p.range(5, 7), r: 22 }),
    (x, z) => x < b.x0 - 55 || x > b.x1 + 55 || z < b.z0 - 55 || z > b.z1 + 55,
  );
  p.scatter(
    9,
    11,
    60,
    (x, z) =>
      p.put(p.rnd() < 0.65 ? highRise : apartmentHouse, { x, z }, inward(x, z), {
        scale: p.range(1.6, 2.6),
        r: 11,
      }),
    outside,
  );
  // speakers by the grandstands, neon and columns along the road
  for (const s of [8, 44])
    for (const side of [1, -1]) {
      const at = p.beside(s, side, 2.2, 1.5);
      if (at) p.put(speakerTower, at, p.toRoad(at), { scale: 2.6, moves: true, r: 1.5 });
    }
  p.along(4, 4, [1, 8], (at) => p.put(neonPalm, at, p.range(0, TAU), { scale: 2, r: 4 }));
  p.along(5, 5, [2, 8], (at) => p.put(neonArch, at, p.toDrivers(at, 0.6), { scale: 2.4, r: 5 }));
  p.along(5, 5, [2, 9], (at) =>
    p.put(neonTriangle, at, p.toDrivers(at, 0.6), { scale: 2.6, r: 5 }),
  );
  p.along(12, 1.6, [0.6, 3], (at) => p.put(synthColumn, at, p.toRoad(at), { scale: 2.2, r: 1.6 }));
  p.put(ufo, mid, 0, { scale: 3.2, y: p.ground + 24, orbit: { r: 48, speed: 0.3 } });
}

/** Palmenbucht: a beach – huts, a bar, deck chairs; boats and a lighthouse at sea, gulls above. */
function beach(p: Planner) {
  const { t } = p;
  const b = t.box;
  const shore = b.z1 + t.wall + SHORE;
  const dry = (_x: number, z: number) => z < shore - 14;
  p.scatter(
    5,
    7,
    40,
    (x, z) => p.put(hut, { x, z }, p.range(0, TAU), { scale: p.range(1.6, 2), r: 7 }),
    dry,
  );
  p.along(2, 6, [2, 8], (at) => p.put(tikiBar, at, p.toRoad(at), { scale: 2.1, r: 6 }));
  // on the sand towards the water: who watches the swimmers, and who lies in the sun
  for (let i = 0; i < 3; i++) {
    const x = b.x0 + ((i + 0.5) * (b.x1 - b.x0)) / 3 + p.range(-12, 12);
    if (p.free(x, shore - 9, 3))
      p.put(lifeguardTower, { x, z: shore - 9 }, 0, { scale: 2, moves: true, r: 3 });
  }
  p.scatter(
    9,
    3.2,
    30,
    (x, z) => {
      const turn = p.range(-0.5, 0.5);
      const o = { extra: true };
      p.put(deckChair, { x: x - 1.3, z }, turn, { scale: 1.6, r: 1.2, ...o });
      p.put(deckChair, { x: x + 1.3, z }, turn, { scale: 1.6, r: 1.2, ...o });
      if (p.rnd() < 0.6)
        p.put(surfboard, { x: x + 2.8, z: z - 0.6 }, p.range(0, TAU), { scale: 1.7, r: 1, ...o });
      if (p.rnd() < 0.5)
        p.put(beachBall, { x: x - 0.2, z: z + 2.2 }, p.range(0, TAU), { scale: 1.5, r: 0.8, ...o });
    },
    dry,
  );
  p.scatter(
    6,
    2,
    30,
    (x, z) => p.put(sandcastle, { x, z }, p.range(0, TAU), { scale: 1.6, extra: true }),
    dry,
  );
  p.along(8, 1, [0.4, 3], (at) => p.put(tikiTorch, at, 0, { scale: 1.7, r: 1 }));
  // out at sea
  const wet = p.ground + 0.06;
  const sea = (x: number, off: number, m: Model, o: Put) =>
    p.put(m, { x, z: shore + off }, p.range(0, TAU), { y: wet, ...o });
  sea(b.x0 + 10, 52, lighthouse, { scale: 4.5, moves: true, y: wet - 0.4 });
  sea(b.x0 + 10, 52, palmIslet, { scale: 4, y: wet - 0.5 });
  sea(b.x1 - 20, 70, palmIslet, { scale: 3.4, y: wet - 0.5 });
  sea(mid(b), 90, pirateShip, { scale: 2.4, moves: true });
  for (let i = 0; i < 5; i++)
    sea(b.x0 - 20 + i * ((b.x1 - b.x0 + 40) / 4) + p.range(-8, 8), p.range(26, 60), sailboat, {
      scale: 2.6,
      moves: true,
    });
  for (let i = 0; i < 4; i++)
    sea(b.x0 + i * ((b.x1 - b.x0) / 3), p.range(16, 24), buoy, { scale: 2, moves: true });
  // in the bay: a rowing boat, and a fin that goes round it
  for (const c of t.cuts) {
    const m = cutPool(t, c).mid();
    if (m.r < 16) continue;
    p.put(rowboat, m, p.range(0, TAU), { scale: 1.8, y: wet, r: 3 });
    p.put(circlingShark, m, 0, { scale: 2.2, y: wet, moves: true, r: 1 });
  }
  for (let i = 0; i < 3; i++)
    p.put(seagull, { x: p.range(b.x0, b.x1), z: shore - p.range(0, 40) }, 0, {
      scale: 2.4,
      y: p.ground + p.range(11, 18),
      orbit: { r: p.range(14, 26), speed: (i % 2 ? -1 : 1) * p.range(0.35, 0.6) },
    });
}

const mid = (b: Track['box']) => (b.x0 + b.x1) / 2;

/** Vulkan: crystals, geysers, ruins and torches; a dragon goes round the mountain. */
function volcano(p: Planner) {
  const peak = bigRoom(p.t);
  p.keep.push({ x: peak.x, z: peak.z, r: peak.r + 2 });
  p.scatter(3, 7, 35, (x, z) =>
    p.put(p.rnd() < 0.6 ? ruinedTower : castleTower, { x, z }, p.range(0, TAU), {
      scale: p.range(2, 2.6),
      r: 7,
    }),
  );
  p.scatter(2, 8, 30, (x, z) => p.put(skullRock, { x, z }, p.range(0, TAU), { scale: 2.6, r: 8 }));
  p.scatter(3, 9, 40, (x, z) =>
    p.put(p.rnd() < 0.5 ? rockArch : canyonArch, { x, z }, p.range(0, TAU), {
      scale: p.range(2.4, 3.2),
      r: 9,
    }),
  );
  p.along(4, 3, [1, 9], (at) =>
    p.put(steamGeyser, at, p.range(0, TAU), { scale: 2, moves: true, r: 3 }),
  );
  p.along(18, 2, [0.5, 7], (at) =>
    p.put(crystalRock, at, p.range(0, TAU), { scale: p.range(1.5, 3), r: 2 }),
  );
  p.scatter(14, 2.5, 40, (x, z) =>
    p.put(crystalRock, { x, z }, p.range(0, TAU), {
      scale: p.range(2, 3.6),
      r: 2.5,
      extra: true,
    }),
  );
  p.along(16, 1, [0.4, 2], (at) => p.put(tikiTorch, at, 0, { scale: 1.8, r: 1 }));
  p.put(dragon, peak, 0, {
    scale: 3.6,
    y: p.ground + peak.r * 0.85 + 9,
    orbit: { r: peak.r * 0.75, speed: 0.32 },
  });
}

const cache = new Map<string, Decor>();

/** Everything that stands around a track (made once per track). */
export function decorOf(t: Track): Decor {
  let d = cache.get(t.id);
  if (d) return d;
  const p = new Planner(t);
  raceDay(p);
  const land = t.def.theme.land;
  if (land === 'beach') beach(p);
  else if (land === 'volcano') volcano(p);
  else if (land === 'desert') desert(p);
  else if (land === 'neon') neon(p);
  else meadow(p);
  d = { still: p.still, extras: p.extras, moving: p.moving, keep: p.keep, mounds: p.mounds };
  cache.set(t.id, d);
  return d;
}
