import { billboard } from '../../../models/packs/city.ts';
import { crocodile, frog, monkey, parrot, snake } from '../../../models/packs/creatures.ts';
import {
  hammock,
  hut,
  islandTotem,
  logRaft,
  skullRock,
  tikiBar,
  tikiStatue,
  tikiTorch,
} from '../../../models/packs/island.ts';
import {
  bigBoulder,
  giantMushroom,
  giantTree,
  hollowLog,
  leafyTree,
  reeds,
  waterLily,
  willowTree,
} from '../../../models/packs/nature.ts';
import type { Model } from '../../../models/model.ts';
import { cutPool, TAU, type Planner, type Put } from '../planner.ts';
import { CUT, DS, newFrame, type Track } from '../track.ts';

/** One slice across the cliff over the secret shortcut. */
export interface Slice {
  /** metres along the shortcut */
  m: number;
  /** how far the rock reaches to the left and to the right of its middle, and how high (m) */
  left: number;
  right: number;
  h: number;
}

/** from the middle of the shortcut to the wall of its cave (m) */
export const CAVE = 4.8;

/** The cliff that the secret shortcut goes through: slices from its waterfall to its way out. */
export function cliffOf(t: Track): Slice[] {
  const c = t.cuts[0];
  const s0 = CUT;
  const f = newFrame();
  // (where its own barriers begin and end, as client/games/kart/world.ts draws them)
  const alone = (m: number) =>
    !t.across(s0 + m, c.wall, 'wall') && !t.across(s0 + m, -c.wall, 'wall');
  let a = 0,
    b = c.len;
  while (a < c.len / 2 && !alone(a)) a++;
  while (b > c.len / 2 && !alone(b)) b--;
  a += 3.5;
  b -= 3.5;
  const toLap = (x: number, z: number) => {
    let q = Infinity;
    for (let i = 0; i < t.n; i += 3) q = Math.min(q, (t.px[i] - x) ** 2 + (t.pz[i] - z) ** 2);
    return Math.sqrt(q) - t.wall;
  };
  const room = (m: number, side: number, most: number) => {
    let d = CAVE + 1;
    for (; d < most; d += 0.5) {
      const p = t.toWorld(s0 + m, side * (d + 0.5), 0, f);
      if (toLap(p.x, p.z) < 5) break;
    }
    return d;
  };
  const N = 20;
  return Array.from({ length: N + 1 }, (_, i) => {
    const u = i / N,
      m = a + (b - a) * u;
    const hill = Math.sin(Math.PI * Math.min(1, 0.22 + u * 0.78));
    return { m, left: room(m, 1, 12 + 7 * hill), right: room(m, -1, 34), h: 17 + 9 * hill };
  });
}

/** The stepped pyramid over the road: the middle of its hall, half its depth, half its width. */
export function templeOf(t: Track) {
  const { s0, s1 } = t.tunnels[0];
  return { s: (s0 + s1) / 2, deep: (s1 - s0) / 2 - 0.6, wide: 27 };
}

/** The gorge under the rope bridge: where the bridge begins, ends and crosses the lower road. */
export function bridgeOf(t: Track) {
  let low = 0,
    high = 0,
    best = Infinity;
  for (let i = 0; i < t.n; i += 2)
    for (let j = i + 200; j < t.n; j += 2) {
      if (Math.abs(t.py[i] - t.py[j]) < 5) continue;
      const q = (t.px[i] - t.px[j]) ** 2 + (t.pz[i] - t.pz[j]) ** 2;
      if (q < best) [best, low, high] = [q, i * DS, j * DS];
    }
  return { s0: high - 34, s1: high + 34, over: high, under: low };
}

/** The river beside the lower road: from under the bridge to the foot of the cliff (right side). */
export const RIVER = { near: 10, far: 17, before: 14, after: 66 };

/** Dschungeltempel: a village, a cliff with a waterfall, a rope bridge, a pyramid and a swamp. */
export function jungle(p: Planner) {
  const { t } = p;
  const f = newFrame();
  // what the client's own shapes fill (client/games/kart/lands/jungle.ts)
  for (const x of cliffOf(t))
    for (const [side, w] of [
      [1, x.left],
      [-1, x.right],
    ])
      for (let d = 2; d < w; d += 5) {
        const at = t.toWorld(CUT + x.m, side * Math.min(d, w - 2), 0, f);
        p.keep.push({ x: at.x, z: at.z, r: 3.5 });
      }
  const temple = templeOf(t);
  for (let a = -temple.deep; a <= temple.deep; a += 7)
    for (let d = -temple.wide + 3; d < temple.wide; d += 7) {
      const at = t.toWorld(temple.s + a, d, 0, f);
      p.keep.push({ x: at.x, z: at.z, r: 5 });
    }
  const bridge = bridgeOf(t);
  for (let s = bridge.under - RIVER.before; s < bridge.under + RIVER.after; s += 5) {
    const at = t.toWorld(s, -(RIVER.near + RIVER.far) / 2, 0, f);
    p.keep.push({ x: at.x, z: at.z, r: 3.4 });
  }

  /** a model beside the road at a certain place, or as close to it as there is room */
  const by = (m: Model, s: number, side: number, out: number, turn: number | null, o: Put = {}) => {
    for (const off of [0, 3, -3, 6, -6, 9, -9, 12, -12]) {
      const at = p.beside(s + off, side, out, o.r ?? 1.5);
      if (!at) continue;
      p.put(m, at, turn === null ? p.toRoad(at) : p.toDrivers(at, turn), o);
      return;
    }
  };
  /** the lap between two places: does this one lie in it? */
  const within = (a: number, b: number) => (at: { i: number }) => {
    const s = at.i * DS;
    return a < b ? s >= a && s <= b : s >= a || s <= b;
  };
  /** `n` models along a piece of the lap */
  const some = (
    n: number,
    [a, b]: [number, number],
    m: Model,
    r: number,
    out: [number, number],
    o: () => Put,
  ) => {
    for (let k = 0, done = 0; k < n * 6 && done < n; k++) {
      const at = p.beside(p.range(a, b), p.rnd() < 0.5 ? 1 : -1, r + p.range(out[0], out[1]), r);
      if (!at || !within(a, b)(at)) continue;
      p.put(m, at, p.range(0, TAU), { r, ...o() });
      done++;
    }
  };

  // no billboards in the jungle: they would hide the temple and the falls
  p.still = p.still.filter((x) => x.model !== billboard);

  // the village at the start: huts, a bar, a hammock
  for (const [s, side, out] of [
    [t.L - 22, 1, 7],
    [t.L - 8, -1, 8],
    [8, 1, 15],
  ])
    by(hut, s, side, out, null, { scale: 1.8, r: 5 });
  by(tikiBar, t.L - 24, -1, 6, null, { scale: 2, r: 5 });
  by(hammock, t.L - 36, 1, 4, null, { scale: 1.8, r: 3 });
  for (const side of [1, -1]) by(tikiTorch, 12, side, 1.2, 0, { scale: 1.8, r: 0.8 });

  // totems before every corner and by the ways through; statues before the temple
  const cliff = t.cuts[0],
    swamp = t.cuts[1],
    river = t.cuts[2];
  for (const [s, side] of [
    [cliff.s0 - 14, -1],
    [cliff.s0 + cliff.span / 2, -1],
    [cliff.s0 + cliff.span + 8, -1],
    [bridge.s0 - 20, 1],
    [bridge.s1 + 14, 1],
    [river.s0 - 4, -1],
  ])
    by(islandTotem, s, side, 2.4, 0.4, { scale: 2, r: 1.6 });
  for (const [back, side] of [
    [10, 1],
    [10, -1],
    [34, 1],
    [34, -1],
  ])
    by(tikiStatue, t.tunnels[0].s0 - back, side, 2.6, 0.5, { scale: 1.9, r: 1.6 });

  // the giants of the forest: at the foot of the cliff, on the climb and round the hill
  for (const [s, side, out] of [
    [cliff.s0 + 70, -1, 6],
    [cliff.s0 + 130, -1, 6],
    [bridge.s0 - 52, -1, 5],
    [bridge.s1 + 20, -1, 6],
    [bridge.s1 + 62, -1, 6],
    [swamp.s0 + swamp.span + 24, 1, 6],
  ])
    by(giantTree, s, side, out, 0, { scale: 2, r: 4 });

  // the swamp: mushrooms as high as houses, reeds, lilies, a crocodile, a skull
  const marsh: [number, number] = [swamp.s0 - 6, swamp.s0 + swamp.span + 10];
  some(3, marsh, giantMushroom, 3.2, [0.5, 7], () => ({ scale: p.range(2, 3.6) }));
  some(3, marsh, willowTree, 3.5, [1, 8], () => ({ scale: p.range(1.8, 2.4) }));
  some(3, marsh, reeds, 1.2, [0.4, 4], () => ({ scale: 1.8 }));
  const bog = cutPool(t, swamp).mid();
  if (p.free(bog.x, bog.z, 5)) p.put(skullRock, bog, 0.6, { scale: 2.4, r: 5 });
  for (const [dx, dz, m, scale] of [
    [9, 4, crocodile, 2.2],
    [-8, 7, waterLily, 2.6],
    [3, 11, waterLily, 2.2],
    [-9, -5, frog, 2.6],
  ] as const) {
    const at = { x: bog.x + dx, z: bog.z + dz };
    if (p.free(at.x, at.z, 1.5)) p.put(m, at, p.range(0, TAU), { scale, r: 2 });
  }

  // round the pool of the river: a raft on the bank
  by(logRaft, river.s0 + river.span * 0.62, -1, 5, 0.5, { scale: 1.9, r: 3 });
  by(crocodile, river.s0 + river.span * 0.4, -1, 3, 0.7, { scale: 2.2, r: 2.4 });

  // who lives here: monkeys watch the race, snakes sun themselves
  for (const [s, side] of [
    [58, 1],
    [cliff.s0 + 96, 1],
    [bridge.s0 - 34, 1],
    [bridge.s1 + 30, -1],
    [river.s0 + 100, 1],
  ])
    by(monkey, s, side, 1.8, 0.6, { scale: 2.1, r: 1.2, moves: true });
  for (const [s, side] of [
    [cliff.s0 + 150, -1],
    [bridge.s1 + 46, 1],
    [swamp.s0 + 90, 1],
    [river.s0 + 60, 1],
  ])
    by(snake, s, side, 1.8, 0.8, { scale: 2.8, r: 1.6 });
  some(3, [0, t.L], hollowLog, 2.2, [0.6, 4], () => ({ scale: 1.8 }));
  some(7, [0, t.L], bigBoulder, 2, [0.8, 6], () => ({ scale: p.range(1.1, 1.8) }));

  // further out, for those who can draw it
  p.scatter(7, 4, 30, (x, z) =>
    p.put(giantTree, { x, z }, p.range(0, TAU), { scale: p.range(1.8, 2.6), r: 4, extra: true }),
  );
  p.scatter(10, 2.6, 25, (x, z) =>
    p.put(willowTree, { x, z }, p.range(0, TAU), { scale: p.range(2, 2.8), r: 2.6, extra: true }),
  );

  p.scatter(28, 3.4, 20, (x, z) =>
    p.put(leafyTree, { x, z }, p.range(0, TAU), { scale: p.range(2.4, 4), r: 3.4, extra: true }),
  );

  // parrots: over the start, round the cliff and round the top of the pyramid
  const over = (s: number, d: number, h: number, r: number, speed: number) => {
    const at = t.toWorld(s, d, 0, f);
    p.put(parrot, at, 0, { scale: 3, y: at.y + h, orbit: { r, speed } });
  };
  over(40, 6, 9, 17, 0.5);
  over(cliff.s0 + 40, 10, 14, 20, -0.45);
  over(temple.s - 34, 0, 13, 22, 0.42);
}
