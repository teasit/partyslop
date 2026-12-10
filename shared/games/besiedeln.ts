/**
 * Besiedeln – an island in the sea, settled by everybody at the same time. Hex geometry (used by
 * server, TV, phones and bots), the rules tables and the contract of the game.
 *
 * Tiles are hexes in axial coordinates (q, r), pointy side up. The island's land tiles produce
 * wood, stone or fruit; the fishing grounds in the water around it produce fish. Every tile has a
 * number (2–12, no 7). Every round starts with a weather card, a drifting storm and a roll of two
 * dice: the buildings on tiles with the rolled number produce. Then everybody builds at once
 * (first come, first served) until the time runs out or everybody is done.
 */

export type Res = 'holz' | 'stein' | 'obst' | 'fisch';
export const RES: Res[] = ['holz', 'stein', 'obst', 'fisch'];
export const RES_EMOJI: Record<Res, string> = { holz: '🪵', stein: '🪨', obst: '🍎', fisch: '🐟' };

/** Land: wald (forest), fels (rocks), wiese (orchard). `fisch` is a fishing ground in the water. */
export type Terrain = 'wald' | 'fels' | 'wiese' | 'fisch';
export const YIELD: Record<Terrain, Res> = { wald: 'holz', fels: 'stein', wiese: 'obst', fisch: 'fisch' };
export const isLand = (t: Terrain) => t !== 'fisch';

export type Bag = Record<Res, number>;
export const emptyBag = (): Bag => ({ holz: 0, stein: 0, obst: 0, fisch: 0 });

/** huette: a hut on free land · steg: a jetty on a free fishing ground · stadt: a hut becomes a town */
export type BuildKind = 'huette' | 'steg' | 'stadt';
export const BUILD_KINDS: BuildKind[] = ['huette', 'steg', 'stadt'];
export const COST: Record<BuildKind, Partial<Bag>> = {
  huette: { holz: 1, obst: 1 },
  steg: { holz: 1, stein: 1 },
  stadt: { stein: 2, fisch: 2 },
};
/** give this many of one resource to the merchant for one of another */
export const TRADE_RATE = 3;
/** the player(s) with the most tiles at the end */
export const BONUS_POINTS = 2;
/** a hut/jetty on a tile with the rolled number yields this much, a town TOWN_YIELD */
export const HUT_YIELD = 2;
export const TOWN_YIELD = 3;
/** whoever gets nothing from a roll gets this much of one of their tiles' resources */
export const CONSOLATION = 1;
/**
 * The tile numbers are dealt from this pool (again and again for big islands). 6 and 8 come up
 * most often (5 of 36 rolls), 2 and 12 least often (1 of 36). There is no 7: a 7 makes the storm rage.
 */
export const NUMBER_POOL = [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12];
/** start tiles get one of the good numbers */
export const START_NUMBERS = [5, 6, 8, 9];
/** how many of the 36 rolls of two dice give n */
export const rollChance = (n: number) => (n >= 2 && n <= 12 ? 6 - Math.abs(7 - n) : 0);

/** what each player has at the start */
export const START_BAG: Bag = { holz: 3, stein: 2, obst: 2, fisch: 1 };

/**
 * Weather of a round: sonne → orchards, regen → forests, frost → rocks, flaute (calm sea) →
 * fishing grounds yield one more per building. wind: nothing extra, but the storm drifts twice.
 */
export type Weather = 'sonne' | 'regen' | 'frost' | 'flaute' | 'wind';
export const WEATHER_BOOST: Record<Weather, Terrain | null> = { sonne: 'wiese', regen: 'wald', frost: 'fels', flaute: 'fisch', wind: null };
export const WEATHER_EMOJI: Record<Weather, string> = { sonne: '☀️', regen: '🌧️', frost: '❄️', flaute: '🌊', wind: '🌬️' };
export const WEATHER_DECK: Weather[] = ['sonne', 'sonne', 'regen', 'regen', 'frost', 'frost', 'flaute', 'flaute', 'wind', 'wind'];

/** Roof colours of the seats (in seat order). */
export const SEAT_COLORS = ['#ff4057', '#4a8cff', '#ffd23f', '#b36bff', '#ff9a3c', '#f4f0ff', '#ff4f9a', '#3ee0d0'];
export const MAX_SEATS = SEAT_COLORS.length;

// ------------------------------------------------------------------ hexes

export const DIRS: [number, number][] = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
export const hexKey = (q: number, r: number) => `${q},${r}`;
export const hexDist = (q1: number, r1: number, q2: number, r2: number) =>
  (Math.abs(q1 - q2) + Math.abs(r1 - r2) + Math.abs(q1 + r1 - q2 - r2)) / 2;

/** Radius of the land hexagon the island is cut from, by player count. */
export const landRadius = (players: number) => (players <= 2 ? 2 : players <= 5 ? 3 : 4);

/** Neighbour tile indices of every tile (tiles that exist only). */
export function neighbours(map: { q: number; r: number }[]): number[][] {
  const idx = new Map(map.map((t, i) => [hexKey(t.q, t.r), i]));
  return map.map((t) => DIRS.flatMap(([dq, dr]) => {
    const j = idx.get(hexKey(t.q + dq, t.r + dr));
    return j === undefined ? [] : [j];
  }));
}

/** Can `bag` pay `cost`? */
export const affords = (bag: Bag, cost: Partial<Bag>) => RES.every((r) => bag[r] >= (cost[r] || 0));

// ------------------------------------------------------------------ the island

export type Rng = () => number;

/** A small seeded random generator (mulberry32) for reproducible maps in tests. */
export function seeded(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffleWith<T>(arr: T[], rng: Rng): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Generates the island: a hexagon with a ragged coast (some edge tiles sink, some bumps grow),
 * rocks rather in the middle, forests and orchards around them, fishing grounds in the water along
 * the coast. Returns the tiles (land first, then fishing grounds) and a start tile per seat:
 * coastal, spread out, each with a fishing ground next to it.
 */
export function generateIsland(seats: number, rng: Rng = Math.random): { map: Tile[]; starts: number[] } {
  const R = landRadius(seats);
  const land = new Map<string, { q: number; r: number }>();
  for (let q = -R - 1; q <= R + 1; q++) {
    for (let r = -R - 1; r <= R + 1; r++) {
      const d = hexDist(0, 0, q, r);
      // the outer ring sinks now and then, one ring further out a bump grows now and then
      if (d < R || (d === R && rng() > 0.3) || (d === R + 1 && rng() < 0.18)) land.set(hexKey(q, r), { q, r });
    }
  }
  // keep the part connected to the middle
  const keep = new Set<string>([hexKey(0, 0)]);
  const queue = [{ q: 0, r: 0 }];
  while (queue.length) {
    const c = queue.pop()!;
    for (const [dq, dr] of DIRS) {
      const k = hexKey(c.q + dq, c.r + dr);
      if (land.has(k) && !keep.has(k)) {
        keep.add(k);
        queue.push(land.get(k)!);
      }
    }
  }
  const cells = [...keep].map((k) => land.get(k)!);

  // terrain: rocks in the middle (with some noise), the rest forest and orchard
  const ranked = cells.map((c) => ({ c, s: hexDist(0, 0, c.q, c.r) / R + rng() * 0.8 })).sort((a, b) => a.s - b.s);
  const nFels = Math.max(2, Math.round(cells.length * 0.22));
  const rest = shuffleWith(ranked.slice(nFels).map((x) => x.c), rng);
  const nWald = Math.round(rest.length / 2);
  const map: Tile[] = [
    ...ranked.slice(0, nFels).map(({ c }) => ({ q: c.q, r: c.r, t: 'fels' as Terrain, n: 0, o: null, l: 0 as const })),
    ...rest.map((c, i) => ({ q: c.q, r: c.r, t: (i < nWald ? 'wald' : 'wiese') as Terrain, n: 0, o: null, l: 0 as const })),
  ];
  // stable order (by position): the same island draws the same on every screen
  map.sort((a, b) => a.r - b.r || a.q - b.q);

  // water next to the coast: candidate fishing grounds
  const landKeys = new Set(map.map((t) => hexKey(t.q, t.r)));
  const water = new Map<string, { q: number; r: number }>();
  for (const t of map) {
    for (const [dq, dr] of DIRS) {
      const k = hexKey(t.q + dq, t.r + dr);
      if (!landKeys.has(k)) water.set(k, { q: t.q + dq, r: t.r + dr });
    }
  }
  const coast = map.map((t, i) => i).filter((i) => DIRS.some(([dq, dr]) => water.has(hexKey(map[i].q + dq, map[i].r + dr))));

  // start tiles: coastal, not rocks if possible, as far apart as possible
  const pool = coast.filter((i) => map[i].t !== 'fels');
  const cand = pool.length >= seats ? pool : coast;
  const starts: number[] = [];
  starts.push(cand[Math.floor(rng() * cand.length)]);
  while (starts.length < seats) {
    let best = -1;
    let bestD = -1;
    for (const i of shuffleWith([...cand], rng)) {
      if (starts.includes(i)) continue;
      const d = Math.min(...starts.map((s) => hexDist(map[s].q, map[s].r, map[i].q, map[i].r)));
      if (d > bestD) {
        bestD = d;
        best = i;
      }
    }
    if (best < 0) break;
    starts.push(best);
  }

  // fishing grounds: about 40 % of the coastal water, at least one next to every start
  const fish = new Set<string>();
  for (const s of starts) {
    const opts = DIRS.map(([dq, dr]) => hexKey(map[s].q + dq, map[s].r + dr)).filter((k) => water.has(k));
    fish.add(opts[Math.floor(rng() * opts.length)]);
  }
  for (const k of water.keys()) if (rng() < 0.4) fish.add(k);
  const fishTiles = [...fish].map((k) => water.get(k)!).sort((a, b) => a.r - b.r || a.q - b.q);
  const startKeys = starts.map((s) => hexKey(map[s].q, map[s].r));
  const all: Tile[] = [...map, ...fishTiles.map((w) => ({ q: w.q, r: w.r, t: 'fisch' as Terrain, n: 0, o: null, l: 0 as const }))];
  const index = new Map(all.map((t, i) => [hexKey(t.q, t.r), i]));
  const startIdx = startKeys.map((k) => index.get(k)!);

  // numbers: the start tiles get good ones (5, 6, 8, 9 in turn), the rest from shuffled pools
  const good = shuffleWith([...START_NUMBERS], rng);
  startIdx.forEach((i, k) => { all[i].n = good[k % good.length]; });
  let numbers: number[] = [];
  for (const t of all) {
    if (t.n) continue;
    if (!numbers.length) numbers = shuffleWith([...NUMBER_POOL], rng);
    t.n = numbers.pop()!;
  }
  return { map: all, starts: startIdx };
}

// ------------------------------------------------------------------ contract

export interface BesiedelnSettings {
  rounds: number;
  /** seconds to build per round */
  buildTime: number;
}

/** A tile as everybody sees it. n: its number (2–12, no 7) · o: owner seat (null: free) · l: 0 free, 1 hut/jetty, 2 town */
export interface Tile {
  q: number;
  r: number;
  t: Terrain;
  n: number;
  o: number | null;
  l: 0 | 1 | 2;
}

export interface Seat {
  pid: string;
  color: string;
  res: Bag;
  points: number;
  tiles: number;
  /** pressed "Fertig" this round */
  done: boolean;
}

export type Phase = 'harvest' | 'build' | 'end';

/** What a harvest produced, per tile (`consolation`: nothing was rolled for this player). */
export interface Gain {
  tile: number;
  res: Res;
  n: number;
  consolation?: boolean;
}

export interface BoardState {
  round: number;
  rounds: number;
  phase: Phase;
  endsAt: number;
  weather: Weather | null;
  /** the two dice of this round (null before the first roll) */
  dice: [number, number] | null;
  /** the tile under the storm cloud (no harvest, no building) */
  storm: number;
  map: Tile[];
  seats: Seat[];
}

/** Tiles a player may build on right now, per kind. */
export type Options = Record<BuildKind, number[]>;

export type BesiedelnEvent =
  | { e: 'built'; seat: number; tile: number; kind: BuildKind }
  | { e: 'harvest'; dice: [number, number]; gains: Gain[] }
  | { e: 'trade'; seat: number; give: Res; get: Res };

export type BesiedelnHostView =
  | { screen: 'intro'; key: string; endsAt: number; board: BoardState }
  | { screen: 'play'; key: string; board: BoardState; /** seats with the most tiles (end only) */ bonus: number[] };

export type BesiedelnPlayerView =
  | { screen: 'intro'; key: string; seat: number; color: string; board: BoardState }
  | { screen: 'play'; key: string; seat: number; board: BoardState; can: Options; bonus: number[] }
  | { screen: 'watch'; key: string };

export type BesiedelnMsg =
  | { a: 'build'; tile: number }
  | { a: 'trade'; give: Res; get: Res }
  | { a: 'done' };

export type BesiedelnTypes = {
  host: BesiedelnHostView;
  player: BesiedelnPlayerView;
  hostEvent: BesiedelnEvent;
  playerEvent: BesiedelnEvent | { e: 'error'; error: string };
  playerMsg: BesiedelnMsg;
};
