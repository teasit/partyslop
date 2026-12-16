/**
 * Besiedeln – the classic hex settling game on an island: one player after the other rolls the
 * dice, every settlement and city next to a tile with that number produces, then the player
 * trades and builds (roads on the edges, settlements and cities on the corners of the tiles).
 * 10 victory points win. Board, rules tables, geometry (used by server, TV, phones and bots) and
 * the contract of the game.
 *
 * Tiles are hexes in axial coordinates (q, r), pointy side up. Corners ("vertices") and sides
 * ("edges") are derived from the tiles by `graphOf` – the same ids on every screen.
 */

export type Res = 'wood' | 'brick' | 'wool' | 'grain' | 'ore';
export const RES: Res[] = ['wood', 'brick', 'wool', 'grain', 'ore'];

/** desert yields nothing */
export type Terrain = 'forest' | 'hills' | 'pasture' | 'fields' | 'mountains' | 'desert';
export const TERRAINS: Terrain[] = ['forest', 'hills', 'pasture', 'fields', 'mountains', 'desert'];
export const YIELD: Record<Terrain, Res | null> = {
  forest: 'wood',
  hills: 'brick',
  pasture: 'wool',
  fields: 'grain',
  mountains: 'ore',
  desert: null,
};

export type Bag = Record<Res, number>;
export const emptyBag = (): Bag => ({ wood: 0, brick: 0, wool: 0, grain: 0, ore: 0 });
export const bagOf = (p: Partial<Bag>): Bag => ({ ...emptyBag(), ...p });
export const bagTotal = (b: Partial<Bag>) => RES.reduce((s, r) => s + (b[r] || 0), 0);
/** Can `bag` pay `cost`? */
export const affords = (bag: Bag, cost: Partial<Bag>) => RES.every((r) => bag[r] >= (cost[r] || 0));

export type Piece = 'road' | 'settlement' | 'city';
export const PIECE_KINDS: Piece[] = ['road', 'settlement', 'city'];
/** What a piece (and a development card) costs. */
export const COST: Record<Piece | 'dev', Partial<Bag>> = {
  road: { wood: 1, brick: 1 },
  settlement: { wood: 1, brick: 1, wool: 1, grain: 1 },
  city: { grain: 2, ore: 3 },
  dev: { wool: 1, grain: 1, ore: 1 },
};
/** Pieces per player. */
export const PIECES: Record<Piece, number> = { road: 15, settlement: 5, city: 4 };

/**
 * Development cards: knight (move the robber, steal a card – counts for the largest army),
 * roads (two free roads), plenty (two resources of your choice from the bank), monopoly (everybody
 * gives you all their cards of one resource), point (a hidden victory point).
 */
export type DevKind = 'knight' | 'roads' | 'plenty' | 'monopoly' | 'point';
export const DEV_KINDS: DevKind[] = ['knight', 'roads', 'plenty', 'monopoly', 'point'];

/** The longest road needs at least this many roads in a row, the largest army this many knights. */
export const ROAD_MIN = 5;
export const ARMY_MIN = 3;
/** Each of the two gives this many victory points. */
export const AWARD_VP = 2;
/** Whoever holds more resource cards than this on a 7 gives half of them back. */
export const HAND_LIMIT = 7;
/** The bank trades this many of one resource for one of another (harbours: 3 : 1 and 2 : 1). */
export const BANK_RATE = 4;

/**
 * The dice tumble this long on the screens. The server holds the roll's outcome (harvest, a 7's
 * discarding and robber, the next moves) until they have landed.
 */
export const DICE_MS = 1200;

/** Colours of the seats (in seat order). */
export const SEAT_COLORS = ['#ff4057', '#4a8cff', '#f4f0ff', '#ff9a3c', '#b36bff', '#3ee0d0'];
export const MAX_SEATS = SEAT_COLORS.length;

/** How many of the 36 rolls of two dice give n (the dots on the number chips). */
export const pips = (n: number) => (n >= 2 && n <= 12 && n !== 7 ? 6 - Math.abs(7 - n) : 0);

// ------------------------------------------------------------------ the two boards

export interface Layout {
  /** tiles per row, top to bottom */
  rows: number[];
  terrain: Record<Terrain, number>;
  /** the number chips in the order they are laid out (A, B, C … in a spiral from a corner) */
  chips: number[];
  /** the harbours: null is 3 : 1 (any resource), a resource is 2 : 1 */
  harbors: (Res | null)[];
  /** resource cards of each kind in the bank */
  bank: number;
  deck: Record<DevKind, number>;
}

/** 2–4 players: 19 tiles, 18 number chips, 9 harbours. */
export const SMALL: Layout = {
  rows: [3, 4, 5, 4, 3],
  terrain: { forest: 4, hills: 3, pasture: 4, fields: 4, mountains: 3, desert: 1 },
  chips: [5, 2, 6, 3, 8, 10, 9, 12, 11, 4, 8, 10, 9, 4, 5, 6, 3, 11],
  harbors: [null, null, null, null, 'wood', 'brick', 'wool', 'grain', 'ore'],
  bank: 19,
  deck: { knight: 14, point: 5, roads: 2, plenty: 2, monopoly: 2 },
};

/** 5–6 players: 30 tiles (two deserts), 28 number chips, 11 harbours, a bigger bank and deck. */
export const LARGE: Layout = {
  rows: [3, 4, 5, 6, 5, 4, 3],
  terrain: { forest: 6, hills: 5, pasture: 6, fields: 6, mountains: 5, desert: 2 },
  chips: [
    9, 3, 2, 3, 11, 8, 5, 4, 8, 5, 6, 9, 4, 6, 10, 6, 12, 10, 3, 11, 12, 10, 11, 5, 4, 2, 9, 8,
  ],
  harbors: [null, null, null, null, null, 'wood', 'brick', 'wool', 'wool', 'grain', 'ore'],
  bank: 24,
  deck: { knight: 20, point: 5, roads: 3, plenty: 3, monopoly: 3 },
};

/** 5 and 6 players play with the big board – and two players take part in every turn. */
export const isLarge = (players: number) => players > 4;
export const layoutFor = (players: number) => (isLarge(players) ? LARGE : SMALL);

// ------------------------------------------------------------------ random numbers

export type Rng = () => number;

/** A small seeded random generator (mulberry32) for reproducible boards in tests and previews. */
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

// ------------------------------------------------------------------ hexes

export const DIRS: [number, number][] = [
  [1, 0],
  [1, -1],
  [0, -1],
  [-1, 0],
  [-1, 1],
  [0, 1],
];
export const hexKey = (q: number, r: number) => `${q},${r}`;
/** Centre of a hex in units of the hex size (corner to centre). */
export const hexXY = (q: number, r: number): [number, number] => [
  Math.sqrt(3) * (q + r / 2),
  1.5 * r,
];

/**
 * A tile. n: its number (2–12 without 7; 0 on the desert).
 */
export interface Hex {
  q: number;
  r: number;
  t: Terrain;
  n: number;
}

/** A harbour on a coastal edge: its two corners trade res 2 : 1 (null: anything 3 : 1). */
export interface Harbor {
  e: number;
  res: Res | null;
}

export interface Board {
  hexes: Hex[];
  harbors: Harbor[];
}

/**
 * Corners and sides of the tiles. Positions are integers in half units: x in √3/2 · size,
 * y in size/2 (a hex centre is at (2q + r, 3r)). Vertices are sorted top to bottom, left to
 * right; edges by their vertices – the same ids on every screen.
 */
export interface Graph {
  vx: number[];
  vy: number[];
  /** tiles at a vertex */
  vHex: number[][];
  /** neighbouring vertices (along an edge) */
  vAdj: number[][];
  /** edges at a vertex */
  vEdge: number[][];
  /** the two vertices of an edge */
  eV: [number, number][];
  /** the tiles on both sides of an edge (one: coast) */
  eHex: number[][];
  /** the six vertices of a tile, clockwise from the top */
  hV: number[][];
  /** neighbouring tiles */
  hAdj: number[][];
}

/** corner k of a pointy hex (clockwise from the top), in half units */
const CORNER: [number, number][] = [
  [0, -2],
  [1, -1],
  [1, 1],
  [0, 2],
  [-1, 1],
  [-1, -1],
];

function buildGraph(hexes: { q: number; r: number }[]): Graph {
  const pos = new Map<string, [number, number]>();
  const corner = hexes.map((h) =>
    CORNER.map(([dx, dy]) => {
      const x = 2 * h.q + h.r + dx;
      const y = 3 * h.r + dy;
      const k = `${x},${y}`;
      if (!pos.has(k)) pos.set(k, [x, y]);
      return k;
    }),
  );
  const keys = [...pos.keys()].sort((a, b) => {
    const [ax, ay] = pos.get(a)!;
    const [bx, by] = pos.get(b)!;
    return ay - by || ax - bx;
  });
  const vid = new Map(keys.map((k, i) => [k, i]));
  const hV = corner.map((ks) => ks.map((k) => vid.get(k)!));
  const vx = keys.map((k) => pos.get(k)![0]);
  const vy = keys.map((k) => pos.get(k)![1]);
  const vHex: number[][] = keys.map(() => []);
  hV.forEach((vs, h) => vs.forEach((v) => vHex[v].push(h)));
  const ekey = new Map<string, [number, number]>();
  for (const vs of hV) {
    for (let k = 0; k < 6; k++) {
      const a = Math.min(vs[k], vs[(k + 1) % 6]);
      const b = Math.max(vs[k], vs[(k + 1) % 6]);
      ekey.set(`${a},${b}`, [a, b]);
    }
  }
  const eV = [...ekey.values()].sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  const eid = new Map(eV.map(([a, b], i) => [`${a},${b}`, i]));
  const eHex: number[][] = eV.map(() => []);
  hV.forEach((vs, h) => {
    for (let k = 0; k < 6; k++) {
      const a = Math.min(vs[k], vs[(k + 1) % 6]);
      const b = Math.max(vs[k], vs[(k + 1) % 6]);
      eHex[eid.get(`${a},${b}`)!].push(h);
    }
  });
  const vAdj: number[][] = keys.map(() => []);
  const vEdge: number[][] = keys.map(() => []);
  eV.forEach(([a, b], e) => {
    vAdj[a].push(b);
    vAdj[b].push(a);
    vEdge[a].push(e);
    vEdge[b].push(e);
  });
  const hid = new Map(hexes.map((h, i) => [hexKey(h.q, h.r), i]));
  const hAdj = hexes.map((h) =>
    DIRS.flatMap(([dq, dr]) => {
      const j = hid.get(hexKey(h.q + dq, h.r + dr));
      return j === undefined ? [] : [j];
    }),
  );
  return { vx, vy, vHex, vAdj, vEdge, eV, eHex, hV, hAdj };
}

const GRAPHS = new Map<string, Graph>();
/** The graph of a board (cached by the tiles' positions). */
export function graphOf(hexes: { q: number; r: number }[]): Graph {
  const key = hexes.map((h) => hexKey(h.q, h.r)).join(';');
  let g = GRAPHS.get(key);
  if (!g) {
    if (GRAPHS.size > 20) GRAPHS.clear();
    GRAPHS.set(key, (g = buildGraph(hexes)));
  }
  return g;
}

/** The harbour at every vertex (undefined: none, null: 3 : 1, a resource: 2 : 1). */
export function harborsAt(g: Graph, harbors: Harbor[]): (Res | null | undefined)[] {
  const out: (Res | null | undefined)[] = g.vx.map(() => undefined);
  for (const h of harbors) for (const v of g.eV[h.e] || []) out[v] = h.res;
  return out;
}

/** The tile on the other side of edge `e` of tile `h` (axial position). */
function across(g: Graph, hexes: Hex[] | { q: number; r: number }[], h: number, e: number) {
  const [a, b] = g.eV[e];
  const X = g.vx[a] + g.vx[b] - (2 * hexes[h].q + hexes[h].r);
  const Y = g.vy[a] + g.vy[b] - 3 * hexes[h].r;
  const r = Y / 3;
  return { q: (X - r) / 2, r };
}

// ------------------------------------------------------------------ board generation

/** Tiles of a hexagon-shaped board, row by row, centred. */
export function rowsShape(rows: number[]): { q: number; r: number }[] {
  const out: { q: number; r: number }[] = [];
  const mid = Math.floor(rows.length / 2);
  // an even middle row can't be centred on x = 0 (hex centres there have even x): one to the left
  const shift = rows[mid] % 2 === 0 ? -1 : 0;
  rows.forEach((len, i) => {
    const r = i - mid;
    // x (in half widths) of the leftmost tile, the row centred
    const x0 = 1 - len + shift;
    for (let k = 0; k < len; k++) {
      const X = x0 + 2 * k;
      out.push({ q: (X - r) / 2, r });
    }
  });
  return out;
}

/**
 * A random island of exactly n tiles, grown from the middle: tiles with more land around them are
 * more likely to be added next, so the island stays compact but gets a ragged coast.
 */
export function islandShape(n: number, rng: Rng): { q: number; r: number }[] {
  const cells = [{ q: 0, r: 0 }];
  const have = new Set([hexKey(0, 0)]);
  while (cells.length < n) {
    const cand = new Map<string, { q: number; r: number; w: number }>();
    for (const c of cells) {
      for (const [dq, dr] of DIRS) {
        const q = c.q + dq;
        const r = c.r + dr;
        const k = hexKey(q, r);
        if (have.has(k)) continue;
        const near = DIRS.filter(([a, b]) => have.has(hexKey(q + a, r + b))).length;
        const w = near ** 2.2 * (0.6 + rng());
        cand.set(k, { q, r, w });
      }
    }
    const list = [...cand.values()];
    let x = rng() * list.reduce((s, c) => s + c.w, 0);
    let pick = list[list.length - 1];
    for (const c of list) {
      x -= c.w;
      if (x <= 0) {
        pick = c;
        break;
      }
    }
    cells.push({ q: pick.q, r: pick.r });
    have.add(hexKey(pick.q, pick.r));
  }
  return cells;
}

/** Peels the board into rings from the outside in (tiles with land all round are inner). */
function rings(shape: { q: number; r: number }[]): number[][] {
  const left = new Set(shape.map((_, i) => i));
  const at = new Map(shape.map((h, i) => [hexKey(h.q, h.r), i]));
  const out: number[][] = [];
  while (left.size) {
    const ring = [...left].filter(
      (i) =>
        DIRS.filter(([dq, dr]) => {
          const j = at.get(hexKey(shape[i].q + dq, shape[i].r + dr));
          return j !== undefined && left.has(j);
        }).length < 6,
    );
    for (const i of ring) left.delete(i);
    out.push(ring);
  }
  return out;
}

/**
 * The order the number chips are laid out in: starting in the corner `start` (a tile of the
 * outer ring), counter-clockwise around the outer ring, then the next ring inwards – a spiral to
 * the centre.
 */
export function spiral(shape: { q: number; r: number }[], start: number): number[] {
  const xy = shape.map((h) => hexXY(h.q, h.r));
  const cx = xy.reduce((s, p) => s + p[0], 0) / xy.length;
  const cy = xy.reduce((s, p) => s + p[1], 0) / xy.length;
  const ang = (i: number) => Math.atan2(xy[i][1] - cy, xy[i][0] - cx);
  const a0 = ang(start);
  const TAU = Math.PI * 2;
  // counter-clockwise on screen (y points down): the angle decreases
  const key = (i: number) => (((a0 - ang(i)) % TAU) + TAU + 1e-9) % TAU;
  return rings(shape).flatMap((ring) => [...ring].sort((a, b) => key(a) - key(b)));
}

/**
 * How unfair the numbers lie (0: fine): the two most likely numbers (6, 8) next to each other
 * weigh most, then equal numbers next to each other, then corners whose three tiles together
 * come up very often.
 */
export function chipScore(hexes: Hex[]): number {
  const g = graphOf(hexes);
  let red = 0;
  let same = 0;
  hexes.forEach((h, i) => {
    for (const j of g.hAdj[i]) {
      if (j < i || !h.n) continue;
      if ((h.n === 6 || h.n === 8) && (hexes[j].n === 6 || hexes[j].n === 8)) red++;
      if (h.n === hexes[j].n) same++;
    }
  });
  let hot = 0;
  for (const hs of g.vHex) {
    const sum = hs.reduce((s, h) => s + pips(hexes[h].n), 0);
    if (sum > 12) hot += sum - 12;
  }
  return red * 1000 + same * 10 + hot;
}

/**
 * Harbours on the coast, spread evenly around it (never two on neighbouring edges), their kinds
 * shuffled – like the frame pieces laid out in any order.
 */
function placeHarbors(hexes: Hex[], kinds: (Res | null)[], rng: Rng): Harbor[] {
  const g = graphOf(hexes);
  const land = new Set(hexes.map((h) => hexKey(h.q, h.r)));
  // the open sea: water reachable from outside the island (lakes have no harbours)
  const qs = hexes.map((h) => h.q);
  const rs = hexes.map((h) => h.r);
  const [q0, q1, r0, r1] = [
    Math.min(...qs) - 2,
    Math.max(...qs) + 2,
    Math.min(...rs) - 2,
    Math.max(...rs) + 2,
  ];
  const sea = new Set<string>([hexKey(q0, r0)]);
  const todo = [{ q: q0, r: r0 }];
  while (todo.length) {
    const c = todo.pop()!;
    for (const [dq, dr] of DIRS) {
      const q = c.q + dq;
      const r = c.r + dr;
      const k = hexKey(q, r);
      if (q < q0 || q > q1 || r < r0 || r > r1 || sea.has(k) || land.has(k)) continue;
      sea.add(k);
      todo.push({ q, r });
    }
  }
  const coast = g.eHex.flatMap((hs, e) => {
    if (hs.length !== 1) return [];
    const o = across(g, hexes, hs[0], e);
    return sea.has(hexKey(o.q, o.r)) ? [e] : [];
  });
  const mid = (e: number) => {
    const [a, b] = g.eV[e];
    return [((g.vx[a] + g.vx[b]) * Math.sqrt(3)) / 4, (g.vy[a] + g.vy[b]) / 4];
  };
  const xy = hexes.map((h) => hexXY(h.q, h.r));
  const cx = xy.reduce((s, p) => s + p[0], 0) / xy.length;
  const cy = xy.reduce((s, p) => s + p[1], 0) / xy.length;
  coast.sort((a, b) => {
    const [ax, ay] = mid(a);
    const [bx, by] = mid(b);
    return Math.atan2(ay - cy, ax - cx) - Math.atan2(by - cy, bx - cx);
  });
  const n = coast.length;
  const step = n / kinds.length;
  const off = rng() * step;
  const taken = new Set<number>();
  const picked: number[] = [];
  for (let i = 0; i < kinds.length; i++) {
    const base = Math.floor(off + i * step);
    for (const d of [0, 1, -1, 2, -2, 3, -3]) {
      const e = coast[(((base + d) % n) + n) % n];
      if (picked.includes(e) || g.eV[e].some((v) => taken.has(v))) continue;
      picked.push(e);
      for (const v of g.eV[e]) taken.add(v);
      break;
    }
  }
  const types = shuffleWith([...kinds], rng);
  return picked.map((e, i) => ({ e, res: types[i] }));
}

export type MapKind = 'classic' | 'island';
export const MAP_KINDS: MapKind[] = ['classic', 'island'];

/**
 * The world the board stands in – only names and pictures, the rules are the same: `island` (the
 * classic island in the sea) or `mars` (the five resources as regolith, energy, water, methane
 * and iron; domes instead of houses, a dust storm instead of the robber, the sky instead of the
 * sea). The resource and terrain keys stay the same in every world.
 */
export type World = 'island' | 'mars';
export const WORLDS: World[] = ['island', 'mars'];

/**
 * A new board for `players`:
 * - classic: the hexagon (19 tiles; 30 for 5–6 players), the tiles shuffled, the number chips laid
 *   in a spiral from a corner skipping the deserts (from the corner where they lie fairest – no 6
 *   and 8 next to each other, see chipScore), harbours around the coast;
 * - island: the same tiles as a random island with a ragged coast, the chips shuffled (as fair as
 *   300 tries get).
 */
export function makeBoard(
  players: number,
  kind: MapKind = 'classic',
  rng: Rng = Math.random,
): Board {
  const L = layoutFor(players);
  const total = L.rows.reduce((s, n) => s + n, 0);
  const shape = kind === 'island' ? islandShape(total, rng) : rowsShape(L.rows);
  const terrain = shuffleWith(
    TERRAINS.flatMap((t) => Array<Terrain>(L.terrain[t]).fill(t)),
    rng,
  );
  const hexes: Hex[] = shape.map((c, i) => ({ q: c.q, r: c.r, t: terrain[i], n: 0 }));
  const lay = (order: number[], chips: number[]) => {
    let k = 0;
    for (const i of order) hexes[i].n = hexes[i].t === 'desert' ? 0 : chips[k++];
  };
  let best: number[] | null = null;
  let bestScore = Infinity;
  if (kind === 'classic') {
    // the corners: outer tiles with the fewest neighbours
    const nb = graphOf(hexes).hAdj.map((a) => a.length);
    const corners = shuffleWith(
      hexes.map((_, i) => i).filter((i) => nb[i] === Math.min(...nb)),
      rng,
    );
    for (const c of corners) {
      const order = spiral(shape, c);
      lay(order, L.chips);
      const score = chipScore(hexes);
      if (score < bestScore) [best, bestScore] = [order, score];
      if (!score) break;
    }
    lay(best!, L.chips);
  } else {
    let chips = [...L.chips];
    for (let tries = 0; tries < 300 && bestScore > 0; tries++) {
      const c = shuffleWith([...L.chips], rng);
      lay(
        hexes.map((_, i) => i),
        c,
      );
      const score = chipScore(hexes);
      if (score < bestScore) [chips, bestScore] = [c, score];
    }
    lay(
      hexes.map((_, i) => i),
      chips,
    );
  }
  return { hexes, harbors: placeHarbors(hexes, L.harbors, rng) };
}

// ------------------------------------------------------------------ contract

export interface BesiedelnSettings {
  /** victory points to win */
  vp: number;
  /** seconds per turn */
  turnTime: number;
  map: MapKind;
  /** names and pictures (default: island) */
  world?: World;
}

export type Phase = 'setup' | 'roll' | 'discard' | 'robber' | 'steal' | 'main' | 'roads' | 'over';

/** A seat as everybody sees it. */
export interface SeatInfo {
  pid: string;
  color: string;
  /** resource cards in hand */
  cards: number;
  /** development cards in hand (not played) */
  devs: number;
  /** knights played */
  knights: number;
  /** victory points everybody can see (the hidden point cards only at the end) */
  vp: number;
  /** the longest road (in a row) */
  road: number;
  /** pieces still in the supply */
  left: Record<Piece, number>;
  /** the end: every victory point, hidden point cards too */
  final?: number;
  /** the end: point cards that were hidden */
  points?: number;
}

export interface TurnInfo {
  /** the turn (0: setup) */
  no: number;
  /** who has to decide now (the robber, a road …) */
  actor: number;
  /** who rolled the dice this turn */
  stone1: number;
  /** 5–6 players: who plays along in this turn (trade with the bank, build, one card) */
  stone2: number | null;
  /** 1: the turn of stone1, 2: the turn of stone2 */
  part: 1 | 2;
  phase: Phase;
  /** the actor's deadline */
  endsAt: number;
  /** setup: round 1 or 2 and what to place */
  setup: { round: 1 | 2; need: 'settlement' | 'road' } | null;
  /** a 7: who still has to give cards back, until when */
  discard: { seats: number[]; endsAt: number } | null;
  /** free roads still to place (development card) */
  roadsLeft: number;
  rolled: boolean;
  devPlayed: boolean;
}

/** A trade the player whose turn it is offers to everybody (answers per seat: yes/no/not yet). */
export interface Offer {
  from: number;
  give: Partial<Bag>;
  get: Partial<Bag>;
  answers: (boolean | null)[];
}

/**
 * The kraken (a rare surprise, about every five minutes): it rises off the coast at edge `edge` for
 * a few seconds; tapping it three times on a phone kills it (`dead`: who did).
 */
export interface KrakenInfo {
  id: number;
  edge: number;
  dead: number | null;
}

/**
 * The easter egg, once per game: a black pirate ship (Mars: a flying saucer) crossing the sea for a
 * while; the first to tap it on a phone catches it (`dead`: who did) and gets a hidden achievement.
 */
/** how long the easter egg takes to cross (the screens pace it by this) */
export const EGG_SHOW_MS = 40_000;
export interface EggInfo {
  id: number;
  dead: number | null;
}

/** The whole board as everybody sees it. */
export interface Table {
  hexes: Hex[];
  harbors: Harbor[];
  /** per vertex: -1 free, else seat · 2 (+1 for a city) */
  vb: number[];
  /** per edge: -1 free, else the seat */
  roads: number[];
  robber: number;
  dice: [number, number] | null;
  bank: Bag;
  /** development cards left */
  deck: number;
  seats: SeatInfo[];
  longest: number | null;
  army: number | null;
  turn: TurnInfo;
  offer: Offer | null;
  /** victory points to win */
  goal: number;
  winner: number | null;
  kraken: KrakenInfo | null;
  egg: EggInfo | null;
  /** names and pictures: the island or Mars */
  world: World;
}

export const vbSeat = (b: number) => (b < 0 ? -1 : b >> 1);
export const vbCity = (b: number) => b >= 0 && (b & 1) === 1;

/** A development card in a hand (fresh: bought this turn, can't be played yet). */
export interface DevCard {
  kind: DevKind;
  fresh: boolean;
}

/** What a player can do right now (all positions are legal ones; costs are checked on the phone). */
export interface Can {
  roll: boolean;
  /** end the turn (or stop placing free roads) */
  end: boolean;
  buy: boolean;
  /** trade with the bank / harbours */
  bank: boolean;
  /** offer a trade to the others */
  offer: boolean;
  /** answer the open offer */
  answer: boolean;
  settlement: number[];
  city: number[];
  road: number[];
  robber: number[];
  steal: number[];
  /** development cards that can be played now */
  play: DevKind[];
  /** cards to give back (a 7) */
  discard: number;
  /** bank rate per resource (4, or 3 / 2 with a harbour) */
  rates: Record<Res, number>;
}

/** What happened (the TV's log). */
export type LogEntry = { id: number } & (
  | { k: 'roll'; seat: number; dice: [number, number] }
  | { k: 'build'; seat: number; kind: Piece }
  | { k: 'buy'; seat: number }
  | { k: 'dev'; seat: number; kind: DevKind; res?: Res[]; n?: number }
  | { k: 'robber'; seat: number; from: number | null }
  | { k: 'trade'; seat: number; with: number | null; give: Partial<Bag>; get: Partial<Bag> }
  | { k: 'discard'; seat: number; n: number }
  | { k: 'award'; kind: 'longest' | 'army'; seat: number | null }
  | { k: 'short'; res: Res[] }
  | { k: 'auto'; seat: number }
  | { k: 'win'; seat: number }
  | { k: 'kraken'; seat: number }
  | { k: 'egg'; seat: number }
);

/** What a roll produced: per tile and building (v: its corner). */
export interface Gain {
  hex: number;
  v: number;
  seat: number;
  res: Res;
  n: number;
}

export type BesiedelnEvent =
  | { e: 'roll'; seat: number; dice: [number, number]; gains: Gain[] }
  | { e: 'build'; seat: number; kind: Piece; at: number }
  | { e: 'robber'; seat: number; hex: number }
  | { e: 'steal'; seat: number; from: number }
  | { e: 'dev'; seat: number; kind: DevKind }
  | { e: 'buy'; seat: number }
  | { e: 'trade'; seat: number; with: number | null }
  | { e: 'offer'; seat: number }
  | { e: 'award'; kind: 'longest' | 'army'; seat: number | null }
  | { e: 'turn'; seat: number }
  | { e: 'win'; seat: number };

/** Only to the phones concerned: what was stolen, which card was drawn, an error. */
export type BesiedelnPrivateEvent =
  | { e: 'stolen'; res: Res; from: number; to: number }
  | { e: 'drew'; kind: DevKind }
  | { e: 'error'; error: string };

export type BesiedelnHostView =
  | { screen: 'intro'; key: string; endsAt: number; table: Table }
  | { screen: 'play'; key: string; table: Table; log: LogEntry[] };

export type BesiedelnPlayerView =
  | { screen: 'intro'; key: string; seat: number; table: Table }
  | {
      screen: 'play';
      key: string;
      seat: number;
      table: Table;
      hand: Bag;
      devs: DevCard[];
      can: Can;
      /** the TV's log (a big screen shows it next to the island) */
      log: LogEntry[];
      /** my switch "decline offers automatically" (off at the start of every game) */
      autoDecline: boolean;
    };

export type BesiedelnMsg =
  | { a: 'roll' }
  | { a: 'build'; kind: Piece; at: number }
  | { a: 'buy' }
  | { a: 'play'; kind: DevKind; res?: Res[] }
  | { a: 'robber'; hex: number }
  | { a: 'steal'; seat: number }
  | { a: 'discard'; res: Partial<Bag> }
  | { a: 'bank'; give: Res; get: Res }
  | { a: 'offer'; give: Partial<Bag>; get: Partial<Bag> }
  | { a: 'answer'; ok: boolean }
  /** decline every offer of the others at once (not a move: any time) */
  | { a: 'autoDecline'; on: boolean }
  | { a: 'accept'; seat: number }
  | { a: 'cancel' }
  | { a: 'end' }
  /** the third tap on the kraken (not a move: any time, by anybody) */
  | { a: 'kraken'; id: number }
  /** a tap on the easter egg ship (not a move: any time, by anybody) */
  | { a: 'egg'; id: number };

export type BesiedelnTypes = {
  host: BesiedelnHostView;
  player: BesiedelnPlayerView;
  hostEvent: BesiedelnEvent;
  playerEvent: BesiedelnEvent | BesiedelnPrivateEvent;
  playerMsg: BesiedelnMsg;
};
