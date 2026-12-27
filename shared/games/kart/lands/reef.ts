/**
 * Vollgas – Korallenriff: an atoll with a village on its beach and a lagoon in its middle; piers go
 * out over the sea and round a lighthouse, and a glass tunnel lies on the sea floor between a sunken
 * galleon and the pillars of a drowned temple. The water, the reef, the galleon and the fish are drawn
 * in client/games/kart/lands/reef.ts.
 */
import type { Model } from '../../../models/model.ts';
import { shark, turtle, jellyfish, octopus, seagull } from '../../../models/packs/creatures.ts';
import {
  anchor,
  beachRocks,
  buoy,
  buriedChest,
  circlingShark,
  deckChair,
  hut,
  lifeguardTower,
  lighthouse,
  pearlClam,
  pirateShip,
  rowboat,
  sailboat,
  sandcastle,
  shipCannon,
  skullRock,
  surfboard,
  tikiBar,
  tikiStatue,
  tikiTorch,
} from '../../../models/packs/island.ts';
import { TAU, type Planner, type Put, type Spot } from '../planner.ts';
import { CUT, newFrame, type Track } from '../track.ts';

/** the surface of the sea (m; the start line is at 0, the lowest road 13.6 m under it) */
export const SEA = -2;

/** The big things of the land, which the client draws. */
export interface ReefPlan {
  /** the sunken galleon over its shortcut: the middle of it, and the way through (x, z) */
  wreck: { x: number; y: number; z: number; dx: number; dz: number };
  /** the rock of the lighthouse */
  rock: Spot;
  /** the broken bow of the galleon with its gold, inside the bend round the reef */
  bow: Spot;
  /** the pillars of the temple: their foot, how high (m), and are they broken? */
  pillars: { x: number; z: number; h: number }[];
  /** the whale goes round here */
  whale: Spot;
}

/** the segments by their number (tracks/riff.ts) */
const LIGHT = 4,
  REEF = 11,
  NORTH = 15,
  BAY = 28;

const plans = new WeakMap<Track, ReefPlan>();

const segAt = (t: Track, i: number) => t.lens.slice(0, i).reduce((a, l) => a + l, 0);

/** The middle of the bend that is segment `i`. */
function bend(t: Track, i: number) {
  const f = t.frame(segAt(t, i) + t.lens[i] / 2, newFrame());
  const r = t.lens[i] / ((t.def.segs[i].turn! * Math.PI) / 180);
  return { x: f.x + f.bx * r, z: f.z + f.bz * r };
}

/** Where the big things are (made once per track). */
export function reefPlan(t: Track): ReefPlan {
  const old = plans.get(t);
  if (old) return old;
  const c = t.cuts.findIndex((q) => q.secret);
  const s = CUT * (c + 1) + t.cuts[c].len / 2;
  const f = t.frame(s, newFrame());
  // (the way through is bent a little, the hull is not: its middle lies between them)
  const e = t.frame(s + 18, newFrame());
  const off = ((e.x - f.x) * f.bx + (e.z - f.z) * f.bz) / 2;
  const reef = bend(t, REEF);
  // from the galleon through the middle of the bend
  const [ox, oz] = [reef.x - f.x, reef.z - f.z];
  const o = Math.hypot(ox, oz);
  const north = segAt(t, NORTH);
  const pillars: ReefPlan['pillars'] = [];
  for (let k = 0; k < 6; k++)
    for (const side of [1, -1]) {
      const q = t.toWorld(north + 8 + k * 14, side * (t.wall + 5.5), 0, newFrame());
      pillars.push({ x: q.x, z: q.z, h: [9, 6.5, 9, 3, 8.4, 5][(k + (side > 0 ? 0 : 3)) % 6] });
    }
  const [a, b] = [t.frame(segAt(t, 8), newFrame()), t.frame(north + 40, newFrame())];
  const plan: ReefPlan = {
    wreck: { x: f.x + f.bx * off, y: f.y, z: f.z + f.bz * off, dx: f.tx, dz: f.tz },
    rock: { ...bend(t, LIGHT), r: 11 },
    bow: { x: reef.x + (ox / o) * 9, z: reef.z + (oz / o) * 9, r: 11 },
    pillars,
    whale: { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, r: 27 },
  };
  plans.set(t, plan);
  return plan;
}

/** The land of the Korallenriff. */
export function reef(p: Planner) {
  const { t } = p;
  const plan = reefPlan(t);
  const { wreck, rock, bow, pillars } = plan;
  const f = newFrame();
  for (let u = -24; u <= 24; u += 6)
    p.keep.push({ x: wreck.x + wreck.dx * u, z: wreck.z + wreck.dz * u, r: 9 });
  p.keep.push({ ...bow, r: bow.r });
  for (const q of pillars) p.keep.push({ x: q.x, z: q.z, r: 2 });

  // ---- the lighthouse on its rock in the bend of the pier
  p.put(lighthouse, rock, 2.2, { scale: 2.7, y: SEA + 1.9, moves: true, r: 9 });

  // ---- on the beach
  const dry = (x: number, z: number, r = 2) => p.floor(x, z, r) > SEA + 0.7;
  const beach = (
    n: number,
    m: Model,
    out: [number, number],
    r: number,
    o: Put,
    turn: 'road' | 'any' = 'any',
  ) =>
    p.along(n, r, out, (at) => {
      if (dry(at.x, at.z, r)) p.put(m, at, turn === 'road' ? p.toRoad(at) : p.range(0, TAU), o);
    });
  /** a certain place beside the road */
  const by = (s: number, side: number, out: number, m: Model, r: number, o: Put, turn = 0) => {
    const at = p.beside(s, side, out, r);
    if (at && dry(at.x, at.z, r * 0.6)) p.put(m, at, p.toRoad(at) + turn, { r, ...o });
  };
  // the village where the road comes out of the sea
  const up = segAt(t, 19);
  by(up + 34, 1, 6, tikiStatue, 2, { scale: 2.8 });
  by(up + 34, -1, 6, tikiStatue, 2, { scale: 2.8, variant: 1 });
  by(up + 50, -1, 8, tikiBar, 5, { scale: 2 });
  by(up + 70, -1, 8, hut, 5, { scale: 1.8 });
  by(up + 86, -1, 8, hut, 5, { scale: 2 }, 0.3);
  by(up + 104, -1, 9, hut, 5, { scale: 1.7 }, -0.3);
  by(segAt(t, 31) + 10, -1, 8, hut, 5, { scale: 1.8 });
  by(segAt(t, 31) + 34, -1, 8, hut, 5, { scale: 2 }, 0.3);
  by(up + 66, 1, 8, lifeguardTower, 3, { scale: 2, moves: true }, Math.PI);
  beach(9, tikiTorch, [0.3, 1.4], 1, { scale: 1.8, r: 1 });
  beach(6, deckChair, [4, 12], 1.6, { scale: 1.6 });
  beach(5, surfboard, [2, 9], 1.2, { scale: 1.7 });
  beach(3, sandcastle, [3, 9], 2, { scale: 1.7, extra: true });
  beach(8, beachRocks, [5, 15], 2.4, { scale: 2.2 });

  // ---- on the water
  /** where `d` metres beside the road at `s` is deep water */
  const sea = (s: number, d: number, m: Model, o: Put) => {
    const q = t.toWorld(s, d, 0, f);
    if (!p.free(q.x, q.z, o.r ?? 3) || p.floor(q.x, q.z) > SEA - 1.5) return;
    p.put(m, q, p.range(0, TAU), { y: SEA, ...o });
  };
  const lagoon = segAt(t, 21);
  sea(lagoon + 18, 62, pirateShip, { scale: 2.6, moves: true, r: 14 });
  // a skull of rock looks over the lagoon at the grandstands
  const head = t.toWorld(12, 58, 0, f);
  p.put(skullRock, head, Math.atan2(-f.bx, -f.bz), {
    scale: 5.4,
    y: SEA - 1.2,
    moves: true,
    r: 13,
  });
  const light = segAt(t, LIGHT);
  sea(light + 84, 26, sailboat, { scale: 2.8, moves: true });
  sea(light - 40, -30, sailboat, { scale: 2.8, moves: true });
  sea(segAt(t, BAY) + 24, -30, sailboat, { scale: 2.8, moves: true });
  sea(light + 60, 14, buoy, { scale: 2.2, extra: true });
  sea(light - 22, -16, buoy, { scale: 2.2, extra: true });
  sea(light - 60, 24, rowboat, { scale: 2, extra: true });
  const bay = bend(t, BAY);
  p.put(circlingShark, bay, 0, { scale: 2.4, y: SEA, moves: true, r: 6 });
  for (const [x, z, r, speed] of [
    [rock.x, rock.z, 13, 0.45],
    [bay.x, bay.z, 17, -0.4],
  ])
    p.put(seagull, { x, z }, 0, { scale: 2.6, y: 12, orbit: { r, speed } });

  // ---- under water
  const deep = t.minY;
  const floor = (s: number, d: number, m: Model, r: number, o: Put, turn = 0) => {
    const q = t.toWorld(s, d, 0, f);
    if (!p.free(q.x, q.z, Math.min(r, Math.abs(d) - t.wall) - 0.3)) return;
    const road = Math.atan2(-Math.sign(d) * f.bx, -Math.sign(d) * f.bz);
    p.put(m, { x: q.x, z: q.z }, road + turn, { r, ...o });
  };
  const reefAt = segAt(t, REEF),
    north = segAt(t, NORTH);
  floor(reefAt - 40, -13, anchor, 2.4, { scale: 2.6 }, 0.6);
  floor(reefAt + 24, -12, shipCannon, 1.8, { scale: 2 }, 1);
  floor(reefAt + 40, -13, buriedChest, 2, { scale: 2 });
  floor(reefAt + 74, -12, octopus, 2, { scale: 2.8 });
  floor(reefAt + 100, -12.5, shipCannon, 1.8, { scale: 2 }, -1.2);
  floor(reefAt + 134, -13, buriedChest, 2, { scale: 2 });
  floor(north + 52, 11.6, tikiStatue, 2, { scale: 3.4 });
  floor(north + 52, -11.6, tikiStatue, 2, { scale: 3.4, variant: 1 });
  floor(north + 20, -20, skullRock, 7, { scale: 3 });
  for (const [s, d] of [
    [reefAt - 52, 11],
    [reefAt + 12, -11],
    [reefAt + 88, -11],
    [north - 70, 11],
    [north - 8, 11.4],
    [north + 29, 11],
    [north + 71, -11],
  ])
    floor(s, d, pearlClam, 1.8, { scale: 2.6 });
  // they swim: jellyfish up and down, turtles and sharks round the glass
  for (const [s, d, y] of [
    [reefAt - 34, 13, 6],
    [reefAt + 58, -13, 5],
    [north + 14, 14, 6.4],
    [north + 82, 13, 5.4],
  ]) {
    const q = t.toWorld(s, d, 0, f);
    p.put(jellyfish, q, 0, { scale: 2.8, y: deep + y, moves: true, r: 0.6 });
  }
  type Round = { r: number; speed: number };
  const swim = (m: Model, at: { x: number; z: number }, y: number, scale: number, orbit: Round) =>
    p.put(m, at, 0, { scale, y: deep + y, orbit });
  swim(shark, bow, 6, 1.8, { r: 17, speed: 0.33 });
  swim(shark, plan.whale, 4.5, 2, { r: 15, speed: -0.3 });
  swim(turtle, t.toWorld(north + 34, 21, 0, f), 4.6, 2.6, { r: 9, speed: 0.24 });
  swim(turtle, t.toWorld(reefAt + 62, -20, 0, f), 4, 2.6, { r: 8, speed: -0.26 });
  swim(turtle, t.toWorld(reefAt - 44, 22, 0, f), 5, 2.6, { r: 9, speed: 0.22 });
}
