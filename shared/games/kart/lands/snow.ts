/**
 * Vollgas – Frostgipfel: a snowy mountain at night. Down in the valley a ski village round a frozen
 * lake, a lift up to the summit, where a yeti holds a snowball over its head, and between them a
 * spur of rock with a crevasse and an ice cave. The shapes are drawn in client/games/kart/lands/snow.ts.
 */
import type { Model } from '../../../models/model.ts';
import { flagPole } from '../../../models/packs/battlefield.ts';
import { armyHelicopter } from '../../../models/packs/battlefield.ts';
import { bear, deer, fox, penguin, wolf } from '../../../models/packs/creatures.ts';
import {
  bigBoulder,
  crystalRock,
  fieldRock,
  forestCabin,
  forestCampfire,
  logPile,
} from '../../../models/packs/nature.ts';
import {
  icicleRock,
  igloo,
  lanternGarland,
  skiGate,
  sledge,
  snowCabin,
  snowman,
  xmasTree,
} from '../../../models/packs/seasons.ts';
import { cutPool, TAU, type Beside, type Planner, type Spot } from '../planner.ts';
import { CUT, newFrame, type Track } from '../track.ts';

/** The big things of the land, which the client draws. */
export interface SnowPlan {
  /** rocky peaks: their foot, and how high (m) */
  peaks: (Spot & { h: number })[];
  /** the yeti of the summit, and where it looks */
  yeti: Spot & { turn: number };
  /** the posts of the ski lift from the valley up to the summit: the ground, and the rope's height */
  lift: { x: number; y: number; z: number; rope: number }[];
  chalets: (Spot & { turn: number })[];
  /** the tower of the ski jump and its run, which ends `run` metres on in the direction (dx, dz) */
  tower: { x: number; y: number; z: number; h: number; dx: number; dz: number; run: number };
  /** the top of the ski jump, and the end of its slope (m along the lap) */
  jump: [number, number];
}

const plans = new WeakMap<Track, SnowPlan>();

/** … known once the land is planned (decorOf). */
export const snowPlan = (t: Track) => plans.get(t);

/** where segment `i` of the track starts (m) */
const segAt = (t: Track, i: number) => t.lens.slice(0, i).reduce((a, l) => a + l, 0);

/** The middle of the hairpin that is segment `i`. */
function hairpin(t: Track, i: number) {
  const f = t.frame(segAt(t, i) + t.lens[i] / 2, newFrame());
  const r = t.lens[i] / ((t.def.segs[i].turn! * Math.PI) / 180);
  return { x: f.x + f.bx * r, z: f.z + f.bz * r };
}

/** The land of Frostgipfel. */
export function snow(p: Planner) {
  const { t } = p;
  const b = t.box;
  const f = newFrame();
  // (the segments by their number, see tracks/gipfel.ts)
  const SPUR = 7,
    SUMMIT = 24,
    CREST = 27,
    SLOPE = 28;
  const top = hairpin(t, SUMMIT);
  const look = t.frame(segAt(t, SUMMIT) - 20, f);
  const plan: SnowPlan = {
    peaks: [],
    yeti: { ...top, r: 8, turn: Math.atan2(look.x - top.x, look.z - top.z) },
    lift: [],
    chalets: [],
    tower: { x: 0, y: 0, z: 0, h: 26, dx: 1, dz: 0, run: 40 },
    jump: [segAt(t, CREST), segAt(t, SLOPE + 1)],
  };
  plans.set(t, plan);
  p.keep.push(plan.yeti);

  const crest = t.toWorld(plan.jump[0] - 22, -26, 0, f);
  Object.assign(plan.tower, { x: crest.x, z: crest.z, dx: f.tx, dz: f.tz });
  plan.tower.y = p.floor(crest.x, crest.z, 3);
  for (let m = 0; m <= plan.tower.run + 4; m += 6)
    p.keep.push({ x: crest.x + f.tx * m, z: crest.z + f.tz * m, r: m ? 4 : 6 });

  // the spur of rock that the road goes round
  const [secret, deep] = t.cuts;
  const tip = t.frame(segAt(t, SPUR + 1), f);
  const nose = { x: tip.x, z: tip.z };
  const mid = t.frame(CUT + secret.len / 2, f);
  const spur = { x: nose.x * 0.42 + mid.x * 0.58, z: nose.z * 0.42 + mid.z * 0.58 };
  const peak = (x: number, z: number, r: number, h: number) => {
    plan.peaks.push({ x, z, r, h });
    p.keep.push({ x, z, r: r + 1 });
  };
  peak(spur.x, spur.z, 17, 27);

  // the lift: from the village over the ice cave to the yeti
  const cave = t.tunnels[0];
  const over = t.frame((cave.s0 + cave.s1) / 2, f);
  const caveAt = { x: over.x, z: over.z };
  const foot = { x: caveAt.x + 14, z: caveAt.z + 178 };
  const end = { x: top.x - 38, z: top.z + 3 };
  for (const [z, rope] of [
    [foot.z, 7],
    [foot.z - 62, 13],
    [caveAt.z + 24, 22],
    [caveAt.z - 27, 19],
    [end.z, 11],
  ]) {
    const x = foot.x + ((end.x - foot.x) * (z - foot.z)) / (end.z - foot.z);
    const y = p.floor(x, z, 2);
    plan.lift.push({ x, y, z, rope });
    p.keep.push({ x, z, r: rope < 12 ? 7 : 2.5 });
  }

  // the village: its square with the big tree, chalets in a loose ring round it
  const lake = cutPool(t, deep);
  const shore = lake.mid();
  const square = { x: foot.x + 4, z: foot.z + 26 };
  p.put(xmasTree, square, 0, { scale: 3.6, moves: true, r: 7 });
  p.keep.push({ ...square, r: 10 });
  for (let i = 0; i < 2; i++) {
    const a = 0.6 + i * 2.2;
    const at = { x: square.x + Math.sin(a) * 13, z: square.z + Math.cos(a) * 13 };
    p.put(lanternGarland, at, a + Math.PI / 2, { scale: 2, r: 3, extra: true });
  }
  const ring = (n: number, r: number, turn: number) => {
    for (let i = 0; i < n; i++) {
      const a = turn + (i / n) * TAU;
      const x = square.x + Math.sin(a) * r * 1.15,
        z = square.z + Math.cos(a) * r;
      if (!p.free(x, z, 6)) continue;
      const chalet = { x, z, r: 6, turn: a + Math.PI + p.range(-0.3, 0.3) };
      plan.chalets.push(chalet);
      p.keep.push(chalet);
    }
  };
  ring(8, 25, 0.2);
  ring(12, 42, 0);
  // … and some more chalets close to the road down there
  const by = (
    s0: number,
    s1: number,
    n: number,
    r: number,
    far: number,
    put: (a: Beside) => void,
  ) => {
    for (let k = 0, done = 0; k < n * 9 && done < n; k++) {
      const side = p.rnd() < 0.5 ? 1 : -1;
      const at = p.beside(p.range(s0, s1), side, r + p.range(0.4, far), r);
      if (!at) continue;
      put(at);
      done++;
    }
  };
  const valley = segAt(t, 36);
  by(valley, t.L - 40, 7, 6, 8, (at) => {
    plan.chalets.push({ x: at.x, z: at.z, r: 6, turn: p.toRoad(at) });
    p.keep.push({ x: at.x, z: at.z, r: 6 });
  });
  by(valley, t.L - 60, 1, 5.5, 3, (at) =>
    p.put(snowCabin, at, p.toRoad(at), { scale: 1.9, r: 5.5, moves: true }),
  );
  by(60, segAt(t, 3), 1, 5.5, 3, (at) =>
    p.put(forestCabin, at, p.toRoad(at), { scale: 1.9, r: 5.5, moves: true }),
  );

  // the lake: penguins skate on it, igloos and a fishing party beside it
  const ice = t.minY - 0.12;
  for (const [r, speed, variant] of [
    [6, 0.55, 0],
    [9, -0.42, 2],
    [11.5, 0.34, 0],
  ])
    p.put(penguin, shore, 0, { scale: 2.1, y: ice, variant, orbit: { r, speed } });
  by(segAt(t, 38), segAt(t, 43), 2, 4, 2, (at) =>
    p.put(igloo, at, p.toRoad(at), { scale: 1.8, r: 4 }),
  );

  // the mouth of the crevasse: glowing ice on either side, and who found it first
  for (const [m, d] of [
    [30, 1],
    [30, -1],
  ]) {
    const e = t.toWorld(CUT + m, d * 8.5, 0, f);
    if (p.free(e.x, e.z, -2))
      p.put(crystalRock, { x: e.x, z: e.z }, d, { scale: 2.2, r: 1.5, tint: 0x7af0ff });
  }
  const scout = p.beside(secret.s0 + 14, 1, 1.4, 1);
  if (scout)
    p.put(penguin, scout, t.frame(secret.s0, f).tx < 0.5 ? Math.PI : 0, { scale: 2, r: 1 });

  // glowing crystals where the road goes into the ice and comes out of it
  for (const [s0, s1] of [
    [cave.s0 - 26, cave.s0 - 2],
    [cave.s1 + 2, cave.s1 + 30],
  ]) {
    by(s0, s1, 3, 1.6, 2.5, (at) =>
      p.put(crystalRock, at, p.range(0, TAU), { scale: p.range(2, 3), r: 1.6, tint: 0x7ac8ff }),
    );
    by(s0, s1, 2, 2.2, 3, (at) =>
      p.put(icicleRock, at, p.range(0, TAU), { scale: p.range(1.6, 2.2), r: 2.2 }),
    );
  }

  // the ski jump: gates down the slope, flags at its top
  for (let s = plan.jump[0] + 16; s < plan.jump[1] + 8; s += 12)
    for (const side of [1, -1]) {
      const at = p.beside(s, side, 2.4, 1.6);
      if (at)
        p.put(skiGate, at, p.toDrivers(at, 0.25), {
          scale: 1.7,
          r: 2,
          tint: side > 0 ? 0xff4057 : 0x4a8cff,
        });
    }
  for (const side of [1, -1]) {
    const at = p.beside(plan.jump[0] - 8, side, 2, 1);
    if (at) p.put(flagPole, at, p.toDrivers(at), { scale: 2, moves: true, r: 1.2, tint: 0xff4f9a });
  }

  // snowmen that watch the race, sledges, wood for the winter
  const all = (n: number, r: number, far: number, put: (a: Beside) => void) =>
    p.along(n, r, [0.3, far], put);
  let k = 0;
  all(7, 1.4, 1.5, (at) =>
    p.put(snowman, at, p.toDrivers(at, 0.7), {
      scale: p.range(1.5, 2.1),
      variant: k++ % 2,
      extra: k > 3,
      tint: [0xff4057, 0x3ee0d0, 0xffd23f][k % 3],
      r: 1.4,
    }),
  );
  by(valley, t.L, 2, 1.2, 3, (at) =>
    p.put(sledge, at, p.range(0, TAU), { scale: 1.8, variant: 1, r: 1.2, extra: true }),
  );
  all(4, 2, 6, (at) => p.put(logPile, at, p.toRoad(at), { scale: 1.6, r: 2.2, extra: true }));
  // who lives here
  const beasts: Model[] = [deer, deer, wolf, fox, bear, deer];
  all(6, 1.6, 7, (at) =>
    p.put(beasts[k++ % beasts.length], at, p.range(0, TAU), { scale: 1.8, r: 1.6, variant: 0 }),
  );
  by(segAt(t, 9), segAt(t, 15), 1, 2, 4, (at) =>
    p.put(forestCampfire, at, 0, { scale: 1.8, moves: true, r: 2 }),
  );
  // rocks with snow on them
  all(12, 2.4, 9, (at) =>
    p.put(bigBoulder, at, p.range(0, TAU), {
      scale: p.range(1, 1.9),
      variant: 3,
      r: 2.6,
      extra: k++ % 2 > 0,
    }),
  );
  p.scatter(22, 2, 40, (x, z) =>
    p.put(p.rnd() < 0.5 ? bigBoulder : fieldRock, { x, z }, p.range(0, TAU), {
      scale: p.range(1.4, 2.6),
      variant: 3,
      extra: true,
    }),
  );
  // peaks out where the haze begins
  p.scatter(
    7,
    24,
    52,
    (x, z) => peak(x, z, p.range(18, 24), p.range(30, 46)),
    (x, z) => x < b.x0 - 22 || x > b.x1 + 22 || z < b.z0 - 22,
  );
  // the mountain rescue is on its round
  p.put(armyHelicopter, { x: top.x - 10, z: top.z + 70 }, 0, {
    scale: 2.2,
    y: t.maxY + 20,
    tint: 0xff4057,
    orbit: { r: 74, speed: 0.16 },
  });
}
