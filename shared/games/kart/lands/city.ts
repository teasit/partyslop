import { crate } from '../../../models/packs/basics.ts';
import { airship, armyHelicopter } from '../../../models/packs/battlefield.ts';
import {
  bus,
  busStop,
  car,
  cityBench,
  diner,
  dumpster,
  gasStation,
  hotdogStand,
  phoneBooth,
  roadBarrier,
  roadCone,
  streetLamp,
  trafficLight,
  van,
  workLight,
} from '../../../models/packs/city.ts';
import { lighthouse, rowboat, sailboat } from '../../../models/packs/island.ts';
import { birchTree, leafyTree, poplarTree, willowTree } from '../../../models/packs/nature.ts';
import { TAU, type Planner } from '../planner.ts';
import { CUT, DS, newFrame, type Track } from '../track.ts';

/** what a building is: a glass tower, one with setbacks, a brick house, a warehouse, a round tower */
export type BlockKind = 'glass' | 'deco' | 'brick' | 'ware' | 'round';

/** A building: a box on the ground, its front (+z before `turn`) to the road. */
export interface Block {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  turn: number;
  kind: BlockKind;
  seed: number;
  /** far away: only its front has windows */
  far?: boolean;
}

/** The places of the city, for both files of this land (x, z in metres on the ground). */
export const PLAN = {
  /** the television tower on its square, and the roundabout round it */
  tower: { x: -18, z: -54, r: 26, lane: 20 },
  /** the lake in the park */
  lake: { x: -125, z: -56, rx: 31, rz: 19 },
  /** the station over the tunnel: x0 … x1, z0 … z1, its height; the railway leaves it at z `rail` */
  station: { x0: -139, x1: -85, z0: -31, z1: 15, h: 15, rail: -25, railY: 9.5, end: 60 },
  /** the dock: a rectangle with a round end at x0 */
  dock: { x0: 2, x1: 141, z0: 83, z1: 134 },
  /** the sea begins at x = `sea` (north of `cape`: at `sea2`), the river at z = `river` … `bank` */
  coast: { sea: 142, sea2: 186, cape: 14, river: 173, mole: 112, bank: 232 },
  /** the container cranes on the quay (x), the ship in front of them */
  cranes: [8, 34, 60],
  craneZ: 76.5,
  ship: { x: 30, z: 97, len: 62, w: 13 },
  /** the fair on the cape: a Ferris wheel (its middle at y `h`, radius r), seen from the start */
  wheel: { x: 153, z: -3, h: 20, r: 16 },
  /** the crane over the unfinished exit */
  site: { x: 74, z: -52 },
};

/** Is there water at a place (sea, river, dock, lake)? */
export function wet(x: number, z: number, r = 0): boolean {
  const { dock: d, coast: c, lake: l } = PLAN;
  const mid = (d.z0 + d.z1) / 2,
    half = (d.z1 - d.z0) / 2;
  return (
    x > c.sea2 - r ||
    (x > c.sea - r && z > c.cape - r) ||
    (z > c.river - r && z < c.bank + r) ||
    (x > c.mole - r && z > d.z0 - r) ||
    (x > d.x0 && z > d.z0 - r && z < d.z1 + r) ||
    Math.hypot(x - d.x0, z - mid) < half + r ||
    ((x - l.x) / (l.rx + r)) ** 2 + ((z - l.z) / (l.rz + r)) ** 2 < 1
  );
}

const plans = new WeakMap<Track, Block[]>();
/** The buildings of the city (planned with everything else that stands there: after `decorOf`). */
export const blocksOf = (t: Track): Block[] => plans.get(t) ?? [];

/** Skyline: towers, a station, a television tower, the docks and a park. */
export function city(p: Planner) {
  const { t } = p;
  const f = newFrame();
  const blocks: Block[] = [];
  plans.set(t, blocks);
  const { tower, station, site, lake, wheel } = PLAN;
  const roads = [
    { i0: 0, i1: t.n, wall: t.wall },
    ...t.cuts.map((c) => ({ i0: c.base, i1: c.base + c.n, wall: c.wall })),
  ];
  // what the meshes of the land put there
  for (const [x, z, r] of [
    [tower.x, tower.z, tower.r],
    [site.x, site.z, 5],
    [wheel.x, wheel.z, 11],
    ...PLAN.cranes.map((x) => [x, PLAN.craneZ, 7]),
    [84, 28, 3],
    [106, 28, 3],
  ])
    p.keep.push({ x, z, r });
  const inStation = (x: number, z: number, r: number) =>
    x > station.x0 - r && x < station.x1 + r && z > station.z0 - r && z < station.z1 + r;
  const onRail = (x: number, z: number, r: number) =>
    x > station.x1 - r && x < station.end + r && Math.abs(z - station.rail) < 2.6 + r;
  /** nothing in the way of a building, `gap` metres from every barrier? */
  const clear = (b: Block, gap: number) => {
    const [c, s] = [Math.cos(b.turn), Math.sin(b.turn)];
    /** metres from a place to its walls */
    const dist = (x: number, z: number) => {
      const [dx, dz] = [x - b.x, z - b.z];
      const u = Math.abs(dx * c - dz * s) - b.w / 2,
        v = Math.abs(dx * s + dz * c) - b.d / 2;
      return u > 0 && v > 0 ? Math.hypot(u, v) : Math.max(u, v);
    };
    for (const r of roads)
      for (let i = r.i0; i < r.i1; i += 3) if (dist(t.px[i], t.pz[i]) < r.wall + gap) return false;
    if (p.keep.some((o) => dist(o.x, o.z) < o.r)) return false;
    for (const u of [-0.5, 0, 0.5])
      for (const v of [-0.5, 0, 0.5]) {
        const x = b.x + b.w * u * c + b.d * v * s,
          z = b.z - b.w * u * s + b.d * v * c;
        if (wet(x, z, 2) || inStation(x, z, 1.5) || onRail(x, z, 1)) return false;
      }
    return true;
  };
  const build = (b: Block, gap = 1.4) => {
    if (!clear(b, gap)) return false;
    blocks.push(b);
    // (circles that cover it)
    const r = Math.min(b.w, b.d) / 2;
    const long = Math.max(b.w, b.d) - 2 * r;
    const n = Math.ceil(long / r);
    const a = b.w > b.d ? b.turn : b.turn - Math.PI / 2;
    for (let i = 0; i <= n; i++) {
      const q = n ? (i / n - 0.5) * long : 0;
      p.keep.push({ x: b.x + Math.cos(a) * q, z: b.z - Math.sin(a) * q, r: r + 0.3 });
    }
    return true;
  };
  interface Row {
    out: number;
    w: [number, number];
    d: [number, number];
    h: [number, number];
    kinds: BlockKind[];
    /** between two of them (m) */
    space?: number;
  }
  /** a row of houses along the road (or a shortcut) from a to b, `out` metres behind its barrier */
  const row = (a: number, b: number, side: number, o: Row) => {
    const pick = (q: [number, number]) => p.range(q[0], q[1]);
    for (let s = a; s < b;) {
      const w = pick(o.w),
        d = pick(o.d);
      t.frame(s + w / 2, f);
      const at = t.wallAt(s) + o.out + d / 2;
      const b1: Block = {
        x: f.x + f.bx * side * at,
        z: f.z + f.bz * side * at,
        w,
        d,
        h: pick(o.h),
        turn: Math.atan2(-side * f.bx, -side * f.bz),
        kind: o.kinds[Math.floor(p.rnd() * o.kinds.length)],
        seed: Math.floor(p.rnd() * 1e6),
      };
      // (beside a road in the air it may stand on both sides of the street below)
      s += build(b1, Math.min(o.out, 1.4)) ? w + (o.space ?? 1) : 3;
    }
  };
  const alley = CUT * 2;
  const back = t.cuts[1].len;

  // the round tower in the middle of the bend between the skyscrapers
  build({ x: -69, z: -129, w: 17, d: 17, h: 58, turn: 0, kind: 'round', seed: 5 }, 3);
  // the back alley: walls on both sides, straight up from its barriers
  for (const side of [1, -1])
    row(alley + 14, alley + back - 14, side, {
      out: 0.5,
      w: [7, 12],
      d: [5, 6.5],
      h: [13, 24],
      kinds: ['brick'],
      space: 0.2,
    });
  // the canyon: towers on both sides
  const canyon: Row = { out: 3.2, w: [14, 20], d: [13, 17], h: [34, 62], kinds: ['glass', 'deco'] };
  row(876, 1086, -1, canyon);
  row(876, 1086, 1, canyon);
  // the interchange: towers rise from the ground close to the road in the air
  const high: Row = { out: 2.2, w: [13, 18], d: [12, 16], h: [26, 58], kinds: ['glass', 'deco'] };
  row(640, 872, -1, high);
  row(690, 872, 1, { ...high, h: [22, 40] });
  row(CUT + 12, CUT + t.cuts[0].len - 10, 1, { ...high, out: 3, h: [18, 34] });
  // behind the grandstands, and at the end of the start straight
  const homes: Row = { out: 14, w: [11, 16], d: [10, 13], h: [12, 26], kinds: ['brick', 'deco'] };
  row(0, 84, 1, { ...homes, out: 25, h: [16, 34], kinds: ['deco', 'glass', 'brick'] });
  row(1306, 1386, 1, { ...homes, out: 25, h: [16, 34], kinds: ['deco', 'brick'] });
  row(1306, 1388, -1, { ...homes, out: 5, h: [10, 18], kinds: ['brick'] });
  row(0, 84, -1, { ...homes, out: 14, d: [9, 11], h: [9, 14], kinds: ['brick', 'ware'] });
  // the quay and the bend round the dock: brick warehouses
  const wares: Row = { out: 4, w: [14, 22], d: [11, 14], h: [8, 12], kinds: ['ware'], space: 3 };
  row(176, 272, 1, wares);
  row(176, 272, -1, wares);
  row(272, 440, -1, { ...wares, out: 5 });
  // round the park: old town houses on the outside
  row(1090, 1246, -1, { ...homes, out: 9, h: [14, 30] });
  row(1306, 1384, 1, homes);
  // the middle of the town, and what stands further out
  const { box } = t;
  p.scatter(12, 9, 34, (x, z) => {
    const w = p.range(13, 19);
    const turn = Math.round(p.rnd() * 3) * (Math.PI / 2);
    const park = x < -72 && z > -96 && z < -14;
    if (park) return;
    const h = z > 5 ? p.range(9, 16) : p.range(24, 52);
    const kind = z > 5 ? 'ware' : p.rnd() < 0.5 ? 'glass' : 'deco';
    build({ x, z, w, d: w * 0.8, h, turn, kind, seed: Math.floor(p.rnd() * 1e6) }, 3);
  });
  // the skyline: on the far bank, and all round behind the first rows
  for (let x = box.x0 - 40; x < box.x1 + 70; x += p.range(20, 30))
    blocks.push(far(x, PLAN.coast.bank + p.range(12, 26), Math.PI));
  for (let x = box.x0 - 30; x < box.x1 + 40; x += p.range(24, 34))
    blocks.push(far(x, box.z0 - p.range(52, 70), 0));
  for (let z = box.z0 - 20; z < box.z1 + 20; z += p.range(24, 34))
    blocks.push(far(box.x0 - p.range(48, 66), z, Math.PI / 2));
  function far(x: number, z: number, turn: number): Block {
    const w = p.range(15, 24);
    const kind = p.rnd() < 0.6 ? 'glass' : 'deco';
    const h = p.range(26, 66);
    return { x, z, w, d: 14, h, turn, kind, seed: Math.floor(p.rnd() * 1e6), far: true };
  }

  // ---- models: what stands in the streets
  /** in the way of nothing that the meshes draw */
  const dry = (x: number, z: number, r: number) =>
    !wet(x, z, r) && !inStation(x, z, r + 1) && !onRail(x, z, r);
  const stand = (
    s: number,
    side: number,
    out: number,
    r: number,
    put: (at: NonNullable<ReturnType<Planner['beside']>>) => void,
  ) => {
    const at = p.beside(s, side, out, r, true);
    if (at && dry(at.x, at.z, r * 0.6)) put(at);
  };
  // who parks at the kerb: taxis, a bus, a van
  for (const [s, side, model, variant] of [
    [66, -1, car, 2],
    [74, 1, car, 3],
    [184, -1, van, 0],
    [262, 1, van, 0],
    [886, 1, car, 2],
    [1086, -1, car, 0],
    [1092, 1, bus, 0],
    [1240, -1, car, 2],
    [1314, 1, bus, 0],
    [1324, -1, car, 0],
    [1370, -1, car, 2],
  ] as const) {
    const big = model === bus;
    stand(s, side, big ? 2.6 : 2.2, big ? 3 : 2.4, (at) =>
      p.put(model, at, p.toDrivers(at, 0) + (side < 0 ? 0 : Math.PI), {
        scale: 1.5,
        r: big ? 3 : 2.4,
        variant,
        tint: [0x3aa0c8, 0xe0607a, 0xf0b040][Math.floor(p.rnd() * 3)],
      }),
    );
  }
  for (const [s, side] of [
    [1098, -1],
    [1330, 1],
  ])
    stand(s, side, 3, 2.6, (at) => p.put(busStop, at, p.toRoad(at), { scale: 1.6, r: 2.6 }));
  for (const [s, side] of [
    [894, -1],
    [1088, 1],
    [1320, 1],
  ])
    stand(s, side, 1.7, 1.2, (at) =>
      p.put(trafficLight, at, p.toDrivers(at, 0.2), { scale: 1.8, r: 1.2, moves: true }),
    );
  for (const [s, side] of [
    [70, -1],
    [168, 1],
    [1140, -1],
  ])
    stand(s, side, 2.6, 2, (at) => p.put(hotdogStand, at, p.toRoad(at), { scale: 1.6, r: 2 }));
  for (const [s, side] of [
    [894, 1],
    [1090, -1],
    [1232, 1],
  ])
    stand(s, side, 1.6, 1.1, (at) => p.put(phoneBooth, at, p.toRoad(at), { scale: 1.6, r: 1.1 }));
  // the hint at the back alley: rubbish and knocked over cones beside a poster that hangs loose
  for (const [m, d, model, turn] of [
    [27, 5.6, dumpster, 0.3],
    [25.4, 6.2, roadCone, 0],
  ] as const) {
    const q = t.toWorld(alley + m, d, 0, f);
    if (p.free(q.x, q.z, 0.4)) p.put(model, q, turn, { scale: 1.5, r: 1.2, y: p.ground });
  }
  // cargo along the inside of the dock
  for (const s of [290, 312, 336, 362, 384, 404])
    stand(s, 1, 2.2, 1.2, (at) =>
      p.put(crate, at, p.range(0, TAU), { scale: p.range(1.3, 2), r: 1.2 }),
    );
  // the fair under the big wheel
  for (const [dx, dz, turn] of [
    [-9, 11, -1.2],
    [-10, -9, -1.9],
  ])
    p.put(hotdogStand, { x: wheel.x + dx, z: wheel.z + dz }, turn, { scale: 1.9, r: 2.4 });
  // the building site under the unfinished exit
  for (const [dx, dz, model] of [
    [-9, 4, workLight],
    [-8, -6, roadBarrier],
    [-6, 8, roadBarrier],
    [5, -9, workLight],
  ] as const)
    if (p.free(site.x + dx, site.z + dz, 1))
      p.put(model, { x: site.x + dx, z: site.z + dz }, p.range(0, TAU), { scale: 1.7, r: 1.2 });
  // a diner and a filling station by the motorway, where there is room
  p.along(1, 7, [1, 6], (at) => {
    if (dry(at.x, at.z, 6)) p.put(diner, at, p.toRoad(at), { scale: 1.5, r: 7 });
  });
  p.scatter(
    1,
    7,
    0,
    (x, z) => p.put(gasStation, { x, z }, 0, { scale: 1.6, r: 7 }),
    (x, z) => dry(x, z, 7),
  );

  // the park: a lake with willows, benches, trees round it
  const inPark = (x: number, z: number) =>
    dry(x, z, 1.5) && x < -56 && x > box.x0 - 2 && z > -94 && z < -10;
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + 0.3;
    const [x, z] = [lake.x + Math.cos(a) * (lake.rx + 4.5), lake.z + Math.sin(a) * (lake.rz + 4)];
    if (!inPark(x, z) || !p.free(x, z, 1.5)) continue;
    if (i % 3) p.put(willowTree, { x, z }, a, { scale: p.range(1.8, 2.3), r: 3 });
    else p.put(cityBench, { x, z }, -a - Math.PI / 2, { scale: 1.6, r: 1.6 });
  }
  p.put(rowboat, { x: lake.x + 8, z: lake.z - 4 }, 0.8, { scale: 1.8, y: p.ground + 0.1, r: 3 });
  p.put(rowboat, { x: lake.x - 9, z: lake.z + 5 }, 2.4, { scale: 1.8, y: p.ground + 0.1, r: 3 });
  const tree = () => [leafyTree, leafyTree, birchTree, poplarTree][Math.floor(p.rnd() * 4)];
  p.scatter(
    26,
    2.4,
    0,
    (x, z) => p.put(tree(), { x, z }, p.range(0, TAU), { scale: p.range(1.6, 2.4), r: 2.6 }),
    inPark,
  );
  p.along(12, 1.6, [2, 6], (at) => {
    const s = at.i * DS;
    if (s < 1085 || s > 1242 || !dry(at.x, at.z, 1)) return;
    p.put(tree(), at, p.range(0, TAU), { scale: p.range(1.6, 2.2), r: 1.6 });
  });
  p.scatter(
    22,
    2.4,
    34,
    (x, z) =>
      p.put(tree(), { x, z }, p.range(0, TAU), { scale: p.range(1.6, 2.6), r: 2.4, extra: true }),
    (x, z) => dry(x, z, 2) && z < 60,
  );
  // the square round the television tower: lamps, and taxis that go round it
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    const at = { x: tower.x + Math.cos(a) * 14.5, z: tower.z + Math.sin(a) * 14.5 };
    p.put(streetLamp, at, Math.PI / 2 - a, { scale: 1.9, r: 0.5 });
  }
  for (const variant of [2, 0, 3])
    p.put(car, tower, 0, {
      scale: 1.5,
      variant,
      tint: 0xff4f9a,
      y: p.ground + 0.14,
      orbit: { r: tower.lane, speed: 0.42 },
    });

  // out on the water: the light at the harbour mouth, sails
  const sea = p.ground + 0.06;
  p.put(lighthouse, { x: 160, z: 150 }, 0, { scale: 3.4, moves: true, y: p.ground, r: 6 });
  p.put(sailboat, { x: 158, z: 62 }, 0.6, { scale: 2.4, moves: true, y: sea, r: 4 });
  p.put(sailboat, { x: 172, z: 100 }, 2.2, { scale: 2.6, moves: true, y: sea, r: 4 });
  p.put(sailboat, { x: -30, z: 196 }, 1.4, { scale: 2.6, moves: true, y: sea, r: 4 });
  // in the air: a helicopter round the television tower, an airship over the whole city
  p.put(armyHelicopter, tower, 0, {
    scale: 2.6,
    variant: 1,
    tint: 0xff4f9a,
    y: p.ground + 33,
    orbit: { r: 15, speed: -0.5 },
  });
  p.put(airship, { x: 20, z: 60 }, 0, {
    scale: 3.4,
    tint: 0x3ef2ff,
    y: p.ground + 46,
    orbit: { r: 62, speed: 0.08 },
  });
}
