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
import type { Model } from '../../models/model.ts';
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
import { LANDS } from './lands/index.ts';
import {
  bigRoom,
  cutPool,
  Planner,
  SHORE,
  TAU,
  type Beside,
  type Decor,
  type Put,
} from './planner.ts';
import type { Track } from './track.ts';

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
  if (land && land in LANDS) LANDS[land as keyof typeof LANDS](p);
  else if (land === 'beach') beach(p);
  else if (land === 'volcano') volcano(p);
  else if (land === 'desert') desert(p);
  else if (land === 'neon') neon(p);
  else meadow(p);
  d = {
    still: p.still,
    extras: p.extras,
    moving: p.moving,
    keep: p.keep,
    mounds: p.mounds,
    rafts: p.rafts,
  };
  cache.set(t.id, d);
  return d;
}
