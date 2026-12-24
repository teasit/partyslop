/**
 * Bombenstimmung (game id `blast`): a grid arena where everybody drops bombs, blows up crates and
 * each other, and picks up power-ups. Up to 8 players per arena, with 9–16 players two arenas run
 * side by side on the TV. This file is the world and the contract – shared by the server, the TV,
 * the phones and the bots.
 *
 * Coordinates are in tiles: tile (x, y) has its centre at (x, y); index = y × w + x.
 */
import type { PadMsg } from '../controller.ts';
import type { TeamRef } from '../protocol.ts';
import type { Standing } from './common.ts';

// ------------------------------------------------------------------ constants

/** one simulation step (30 per second) */
export const TICK_MS = 33;
/** the phones get every n-th tick */
export const PHONE_EVERY = 2;
/** a full copy of the tiles goes out with every n-th tick (a reconnected TV catches up) */
export const FULL_EVERY = 60;
export const FUSE_MS = 2500;
export const FLAME_MS = 500;
export const CURSE_MS = 10_000;
/** after the bubble popped: no second hit for this long */
export const GRACE_MS = 1500;
/** the walls of sudden death start this long before the end of the round … */
export const SUDDEN_MS = 60_000;
/** … and have filled the arena after this long */
export const SUDDEN_FILL_MS = 55_000;
/** the countdown before a round */
export const COUNTDOWN_MS = 3000;
/** a phone gone this long during a round: out ("fell asleep") */
export const SLEEP_MS = 10_000;
export const BASE_SPEED = 3.5;
export const SPEED_STEP = 0.5;
export const MAX_SPEED_LEVEL = 5;
export const KICK_SPEED = 8;
export const GHOST_SPEED = 4;
export const MAX_BOMBS = 8;
export const MAX_RANGE = 8;
export const DROP_CHANCE = 0.3;
/** the stick has to be pushed this far to walk */
export const DEADZONE = 0.35;
/** pad buttons */
export const BTN_A = 1;
export const BTN_B = 2;

/** round points by place (1st, 2nd, …) */
export const PLACE_PTS = [5, 3, 2, 1];
/** players per arena */
export const ARENA_MAX = 8;
/** from this many players `auto` plays in two arenas */
export const TWO_FROM = 9;

// ------------------------------------------------------------------ tiles and items

export const FLOOR = 0;
export const PILLAR = 1;
export const CRATE = 2;
/** tile codes from here on are items lying on the floor: ITEM0 + index in ITEMS */
export const ITEM0 = 3;

export const ITEMS = [
  'bomb',
  'range',
  'speed',
  'boots',
  'fuse',
  'pierce',
  'bubble',
  'mystery',
  'nuke',
] as const;
export type ItemKind = (typeof ITEMS)[number];
/** how often each item comes out of a crate (relative) */
export const ITEM_WEIGHT: Record<ItemKind, number> = {
  bomb: 6,
  range: 6,
  speed: 4,
  boots: 2,
  fuse: 2,
  pierce: 1.5,
  bubble: 1.5,
  mystery: 2,
  // rare
  nuke: 0.5,
};
/** the items in the crates by default: all of them (the nuke included) */
export const DEFAULT_ITEMS: ItemKind[] = [...ITEMS];

export const CURSES = ['reverse', 'short', 'leaky', 'turbo', 'slow'] as const;
export type Curse = (typeof CURSES)[number];

export const itemCode = (k: ItemKind) => ITEM0 + ITEMS.indexOf(k);
export const itemOf = (code: number): ItemKind | null =>
  code >= ITEM0 ? (ITEMS[code - ITEM0] ?? null) : null;
export const isItem = (code: number) => code >= ITEM0;
/** a player may stand there (floor or an item) */
export const walkable = (code: number) => code === FLOOR || code >= ITEM0;

/** tiles ⇄ string (one character per tile) */
export const encodeTiles = (t: ArrayLike<number>) =>
  String.fromCharCode(...Array.from(t, (c) => 48 + c));
export const decodeTiles = (s: string) => Uint8Array.from(s, (ch) => ch.charCodeAt(0) - 48);

// ------------------------------------------------------------------ maps and their features

/**
 * The maps: the classic arena, and three with something on the floor – conveyor belts
 * (industry), teleporters (future) and lava pits (volcano). `mix` in the settings plays a
 * different one every round.
 */
export const MAPS = ['classic', 'industry', 'future', 'volcano'] as const;
export type MapKind = (typeof MAPS)[number];
export type MapSetting = MapKind | 'mix';

/**
 * The features are a second layer under the tiles (`feats`, one code per tile, sent like the
 * tiles): they never change, so an item or a bomb can lie on a belt and a falling wall of sudden
 * death simply covers them. 0 = nothing.
 */
export const NO_FEAT = 0;
/** a conveyor belt: BELT0 + the direction it runs (DIRS index) */
export const BELT0 = 1;
/** a teleporter: PORTAL0 + its pair (the two tiles with the same code are linked) */
export const PORTAL0 = 5;
export const MAX_PORTALS = 4;
/** a lava pit: whoever walks in is out */
export const LAVA = 9;
export const beltDir = (f: number) => (f >= BELT0 && f < BELT0 + 4 ? f - BELT0 : -1);
export const portalPair = (f: number) =>
  f >= PORTAL0 && f < PORTAL0 + MAX_PORTALS ? f - PORTAL0 : -1;
/** tiles per second a belt carries players and bombs (added to walking along it) */
export const BELT_SPEED = 2.5;
/** an item on a belt moves one tile this often */
export const BELT_ITEM_MS = 400;
/** walking against a belt: this much of the normal speed */
export const BELT_AGAINST = 0.55;

// ------------------------------------------------------------------ layouts

export type Layout = 'small' | 'wide' | 'square';
export const LAYOUTS: Record<Layout, { w: number; h: number }> = {
  /** one arena with up to 4 players */
  small: { w: 19, h: 13 },
  /** one arena with 5–8 players: fills the 16:9 TV */
  wide: { w: 31, h: 19 },
  /** two arenas side by side */
  square: { w: 19, h: 19 },
};

/** directions: 0 down, 1 left, 2 up, 3 right */
export const DIRS: [number, number][] = [
  [0, 1],
  [-1, 0],
  [0, -1],
  [1, 0],
];
export const dirOf = (dx: number, dy: number) => (dy > 0 ? 0 : dx < 0 ? 1 : dy < 0 ? 2 : 3);

/** The 8 spawn tiles, in the order they are given out (the first two are far apart). */
export function spawns(layout: Layout): [number, number][] {
  const { w, h } = LAYOUTS[layout];
  const mx = Math.floor(w / 2),
    my = Math.floor(h / 2);
  return [
    [1, 1],
    [w - 2, h - 2],
    [w - 2, 1],
    [1, h - 2],
    [mx, 1],
    [mx, h - 2],
    [1, my],
    [w - 2, my],
  ];
}

/** mulberry32: a small seeded random (integer maths only, the same everywhere) */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface ArenaMap {
  layout: Layout;
  w: number;
  h: number;
  tiles: Uint8Array;
  /** the map features (belts, teleporters, lava), see NO_FEAT */
  feats: Uint8Array;
  spawns: [number, number][];
}

/** pillars on the border and on every tile with both coordinates even */
export const isPillarSpot = (x: number, y: number, w: number, h: number) =>
  x === 0 || y === 0 || x === w - 1 || y === h - 1 || (x % 2 === 0 && y % 2 === 0);

/** The tiles around the spawns that stay free: the spawn and up to 2 tiles in every direction. */
function spawnRoom(layout: Layout): Set<number> {
  const { w, h } = LAYOUTS[layout];
  const keep = new Set<number>();
  for (const [sx, sy] of spawns(layout)) {
    keep.add(sy * w + sx);
    for (const [dx, dy] of DIRS) {
      for (let k = 1; k <= 2; k++) {
        const x = sx + dx * k,
          y = sy + dy * k;
        if (isPillarSpot(x, y, w, h)) break;
        keep.add(y * w + x);
      }
    }
  }
  return keep;
}

/**
 * Builds an arena from a seed: pillars, ~70 % crates, free room around every spawn – and the
 * features of the map (no crates on them). The classic map is the same as it always was.
 */
export function buildArena(
  seed: number,
  layout: Layout,
  density = 0.7,
  map: MapKind = 'classic',
): ArenaMap {
  const { w, h } = LAYOUTS[layout];
  const tiles = new Uint8Array(w * h);
  const sp = spawns(layout);
  const keep = spawnRoom(layout);
  const feats = buildFeats(seed, layout, map);
  const r = rng(seed);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (isPillarSpot(x, y, w, h)) tiles[i] = PILLAR;
      else if (!keep.has(i) && r() < density && !feats[i]) tiles[i] = CRATE;
    }
  }
  return { layout, w, h, tiles, feats, spawns: sp };
}

/** how many belts / teleporter pairs / lava pits (each one twice, mirrored) a layout gets */
const FEAT_COUNT: Record<Layout, { belts: number; portals: number; lava: number }> = {
  small: { belts: 2, portals: 2, lava: 3 },
  wide: { belts: 4, portals: 3, lava: 7 },
  square: { belts: 3, portals: 3, lava: 5 },
};

/**
 * The features of a map. Everything comes in pairs mirrored through the centre (a belt also turns
 * round), so no spawn is better off than another; nothing lies on the room around a spawn or
 * closer than 3 tiles to one. Lava never cuts the arena in two.
 */
export function buildFeats(seed: number, layout: Layout, map: MapKind): Uint8Array {
  const { w, h } = LAYOUTS[layout];
  const feats = new Uint8Array(w * h);
  if (map === 'classic') return feats;
  const r = rng(seed ^ 0x2f6b9a3d);
  const keep = spawnRoom(layout);
  const sp = spawns(layout);
  const n = FEAT_COUNT[layout];
  const mirror = (i: number) => w * h - 1 - i;
  /** a tile a feature may go on */
  const ok = (x: number, y: number, minDist = 3) => {
    if (x < 1 || y < 1 || x > w - 2 || y > h - 2 || isPillarSpot(x, y, w, h)) return false;
    const i = y * w + x;
    if (keep.has(i) || feats[i]) return false;
    return sp.every(([sx, sy]) => Math.abs(sx - x) + Math.abs(sy - y) >= minDist);
  };
  const pick = (lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
  if (map === 'industry') {
    // belts run along the open rows and columns (odd coordinates: no pillars there)
    for (let made = 0, tries = 0; made < n.belts && tries < 200; tries++) {
      const horiz = r() < 0.6;
      const len = horiz ? pick(4, 6) : pick(3, 4);
      const dir = horiz ? (r() < 0.5 ? 1 : 3) : r() < 0.5 ? 0 : 2;
      const [dx, dy] = DIRS[dir];
      const x0 = horiz ? pick(1, w - 1 - len) : pick(0, (w - 3) / 2) * 2 + 1;
      const y0 = horiz ? pick(0, (h - 3) / 2) * 2 + 1 : pick(1, h - 1 - len);
      const cells: number[] = [];
      for (let k = 0; k < len; k++) cells.push((y0 + Math.abs(dy) * k) * w + x0 + Math.abs(dx) * k);
      const twins = cells.map(mirror);
      const all = [...cells, ...twins];
      if (new Set(all).size !== all.length) continue;
      if (!all.every((i) => ok(i % w, Math.floor(i / w)))) continue;
      for (const i of cells) feats[i] = BELT0 + dir;
      for (const i of twins) feats[i] = BELT0 + ((dir + 2) % 4);
      made++;
    }
  } else if (map === 'future') {
    // teleporters on the crossings, linked to the tile mirrored through the centre (or, every
    // second pair, across the middle column)
    const far = Math.min(w, h) / 2;
    for (let made = 0, tries = 0; made < Math.min(n.portals, MAX_PORTALS) && tries < 200; tries++) {
      const x = pick(0, (w - 3) / 2) * 2 + 1,
        y = pick(0, (h - 3) / 2) * 2 + 1;
      const ox = w - 1 - x,
        oy = made % 2 ? y : h - 1 - y;
      if (Math.abs(ox - x) + Math.abs(oy - y) < far) continue;
      if (!ok(x, y, 4) || !ok(ox, oy, 4)) continue;
      feats[y * w + x] = PORTAL0 + made;
      feats[oy * w + ox] = PORTAL0 + made;
      made++;
    }
  } else if (map === 'volcano') {
    // single pits, sometimes two tiles long; never cutting off a part of the arena
    for (let made = 0, tries = 0; made < n.lava && tries < 300; tries++) {
      const x = pick(1, w - 2),
        y = pick(1, h - 2);
      const cells = [y * w + x];
      if (r() < 0.35) {
        const [dx, dy] = DIRS[Math.floor(r() * 4)];
        cells.push((y + dy) * w + x + dx);
      }
      const all = [...new Set([...cells, ...cells.map(mirror)])];
      if (!all.every((i) => ok(i % w, Math.floor(i / w), 4))) continue;
      for (const i of all) feats[i] = LAVA;
      if (connected(w, h, feats)) made++;
      else for (const i of all) feats[i] = NO_FEAT;
    }
  }
  return feats;
}

/** Can every tile that isn't a pillar or lava be reached from every other one? */
function connected(w: number, h: number, feats: Uint8Array): boolean {
  const open = (i: number) => {
    const x = i % w;
    return !isPillarSpot(x, (i - x) / w, w, h) && feats[i] !== LAVA;
  };
  let total = 0,
    start = -1;
  for (let i = 0; i < w * h; i++)
    if (open(i)) {
      total++;
      if (start < 0) start = i;
    }
  const seen = new Set([start]);
  const queue = [start];
  while (queue.length) {
    const i = queue.pop()!;
    const x = i % w,
      y = (i - x) / w;
    for (const [dx, dy] of DIRS) {
      const n = (y + dy) * w + x + dx;
      if (!seen.has(n) && open(n)) {
        seen.add(n);
        queue.push(n);
      }
    }
  }
  return seen.size === total;
}

/**
 * The tiles of sudden death, in the order the walls fall: a spiral from the border inwards
 * (pillars that stand already are left out).
 */
export function spiral(w: number, h: number): number[] {
  const out: number[] = [];
  let x0 = 1,
    y0 = 1,
    x1 = w - 2,
    y1 = h - 2;
  const add = (x: number, y: number) => {
    if (!isPillarSpot(x, y, w, h)) out.push(y * w + x);
  };
  while (x0 <= x1 && y0 <= y1) {
    for (let x = x0; x <= x1; x++) add(x, y0);
    for (let y = y0 + 1; y <= y1; y++) add(x1, y);
    if (y0 < y1) for (let x = x1 - 1; x >= x0; x--) add(x, y1);
    if (x0 < x1) for (let y = y1 - 1; y > y0; y--) add(x0, y);
    x0++;
    y0++;
    x1--;
    y1--;
  }
  return out;
}

/** What a flame does on a tile: go on, burn it and stop (crate, item, bomb), or stop before it (pillar). */
export type FlameStop = 'pass' | 'hit' | 'stop';

/**
 * The tiles a bomb at (x, y) with `range` sets on fire: [index, shape] with shape 4 = centre,
 * 1 = horizontal arm, 2 = vertical arm. `stop(i)` says what the flame does on tile i.
 */
export function cross(
  w: number,
  h: number,
  x: number,
  y: number,
  range: number,
  stop: (i: number) => FlameStop,
): [number, number][] {
  const out: [number, number][] = [[y * w + x, 4]];
  for (const [dx, dy] of DIRS) {
    for (let k = 1; k <= range; k++) {
      const tx = x + dx * k,
        ty = y + dy * k;
      if (tx < 0 || ty < 0 || tx >= w || ty >= h) break;
      const i = ty * w + tx;
      const s = stop(i);
      if (s === 'stop') break;
      out.push([i, dx ? 1 : 2]);
      if (s === 'hit') break;
    }
  }
  return out;
}

/**
 * The tiles a nuke at (x, y) with `range` sets on fire: the cross of a normal bomb, filled up
 * with a diamond one smaller – so range 2 is the plain cross, range 3 is
 *
 *        x
 *        x
 *       xxx
 *     xxxxxxx
 *       xxx
 *        x
 *        x
 *
 * It goes through crates (all of them burn) and behind pillars; only `wall(i)` tiles (pillars)
 * and the outside stay out. Shapes as in cross(): arms 1/2, everything else 4.
 */
export function nukeArea(
  w: number,
  h: number,
  x: number,
  y: number,
  range: number,
  wall: (i: number) => boolean,
): [number, number][] {
  const out: [number, number][] = [];
  for (let dy = -range; dy <= range; dy++) {
    for (let dx = -range; dx <= range; dx++) {
      const d = Math.abs(dx) + Math.abs(dy);
      const arm = (dx === 0 || dy === 0) && d <= range;
      if (!arm && d > range - 1) continue;
      const tx = x + dx,
        ty = y + dy;
      if (tx < 0 || ty < 0 || tx >= w || ty >= h) continue;
      const i = ty * w + tx;
      if (wall(i)) continue;
      out.push([i, d === 0 || !arm || d <= range - 1 ? 4 : dx ? 1 : 2]);
    }
  }
  return out;
}

/** The tiles a bomb sets on fire: the cross, or the nuke's area. */
export function blastArea(
  w: number,
  h: number,
  x: number,
  y: number,
  range: number,
  nuke: boolean,
  stop: (i: number) => FlameStop,
): [number, number][] {
  return nuke
    ? nukeArea(w, h, x, y, range, (i) => stop(i) === 'stop')
    : cross(w, h, x, y, range, stop);
}

// ------------------------------------------------------------------ the wire

/**
 * [x×100, y×100, dir, flags, go, speed×10] per player, in the arena's `order`. `go` says where
 * they are going (packGo): the move to the next tile and where the stick points – with the speed
 * (tiles per second) all the TV needs to draw them where they are now (coast).
 */
export type PlayerRow = [number, number, number, number, number, number];

/** The move to the next tile and the stick's direction (DIRS indices, -1: none) in one number. */
export const packGo = (move: number, stick: number) => move + 1 + 5 * (stick + 1);
export const unpackGo = (go: number): [move: number, stick: number] => [
  (go % 5) - 1,
  Math.floor(go / 5) - 1,
];

/** A walker between ticks: where, the move to the next tile, the stick, tiles per second. */
export interface Walker {
  x: number;
  y: number;
  move: number;
  stick: number;
  v: number;
}

/**
 * A walker `dt` seconds later, as far as the TV can tell (the server's Arena.walk is the rule –
 * belts, kicks and teleporters are its business): on to the middle of the next tile, and from
 * there where the stick points while that tile is free. `free`: may they walk onto tile (x, y)?
 */
export function coast(
  w: Walker,
  dt: number,
  free: (x: number, y: number) => boolean,
  dirs: readonly (readonly [number, number])[],
): Walker {
  let { x, y, move } = w;
  let time = dt;
  for (let guard = 0; guard < 4 && time > 1e-6 && w.v > 0; guard++) {
    const cx = Math.round(x),
      cy = Math.round(y);
    if (Math.abs(x - cx) < 1e-4 && Math.abs(y - cy) < 1e-4) {
      // in the middle of a tile: on with the stick, or stay
      x = cx;
      y = cy;
      const d = dirs[w.stick];
      if (!d || !free(cx + d[0], cy + d[1])) return { ...w, x, y, move: -1 };
      move = w.stick;
    }
    const d = dirs[move];
    if (!d) break;
    const horiz = d[0] !== 0;
    const a = horiz ? x : y;
    const s = horiz ? d[0] : d[1];
    const to = s > 0 ? Math.floor(a + 1e-4) + 1 : Math.ceil(a - 1e-4) - 1;
    const m = Math.min(time * w.v, Math.abs(to - a));
    if (horiz) x = a + s * m;
    else y = a + s * m;
    time -= m / w.v;
  }
  return { ...w, x, y, move };
}
export const F_ALIVE = 1;
export const F_MOVING = 2;
export const F_BUBBLE = 4;
export const F_GHOST = 8;
export const F_CURSE = 16;
/** a ghost that still has its gift */
export const F_GIFT = 32;
/** blinking after the bubble popped */
export const F_GRACE = 64;

/** [id, x×100, y×100, range, ms left ÷ 100, kind (0 bomb, 1 nuke)] */
export type BombRow = [number, number, number, number, number, number];
/** [tile index, shape bits (1 horizontal, 2 vertical, 4 centre)] */
export type FlameRow = [number, number];

export interface ArenaTick {
  /** arena index (0 = A, 1 = B) */
  a: number;
  p: PlayerRow[];
  b: BombRow[];
  f: FlameRow[];
  /** changed tiles since the last tick: [index, code] */
  d: [number, number][];
  /** every FULL_EVERY ticks: all tiles (encodeTiles) */
  full?: string;
}

export interface Kit {
  bombs: number;
  range: number;
  speed: number;
  boots: boolean;
  fuse: boolean;
  pierce: boolean;
  bubble: boolean;
  /** every bomb is a nuke */
  nuke: boolean;
}

export const BASIC_KIT: Kit = {
  bombs: 1,
  range: 2,
  speed: 0,
  boots: false,
  fuse: false,
  pierce: false,
  bubble: false,
  nuke: false,
};
export const LOADED_KIT: Kit = {
  bombs: 3,
  range: 3,
  speed: 1,
  boots: true,
  fuse: false,
  pierce: false,
  bubble: false,
  nuke: false,
};

export type Mix = 'ladder' | 'shuffle' | 'fixed';
export type ArenaMode = 'auto' | 'one' | 'two';

export interface BlastSettings {
  rounds: number;
  /** seconds per round (sudden death in the last 60) */
  roundTime: number;
  arenas: ArenaMode;
  mix: Mix;
  /** two arenas: the last round is a grand final of the best 4 of each arena */
  final: boolean;
  items: ItemKind[];
  startKit: 'basic' | 'loaded';
  /** everybody starts every round with a bubble (for beginners) */
  startBubble: boolean;
  ghosts: boolean;
  map: MapSetting;
}

export const ARENA_NAMES = ['A', 'B'];

export interface ArenaInfo {
  id: number;
  name: string;
  layout: Layout;
  map: MapKind;
  w: number;
  h: number;
  /** all tiles as the server has them now (encodeTiles) */
  tiles: string;
  /** the map features (encodeTiles; they never change) */
  feats: string;
  /** the players of this arena: the order of the tick rows */
  order: string[];
  /** pid → place, for everybody who is out or decided */
  places: Record<string, number>;
  over: boolean;
  /** the winners once over (several: a team, or a draw) */
  winners: string[];
  suddenOn: boolean;
}

export interface TeamInfo extends TeamRef {
  members: string[];
  score: number;
}

export interface RoundResult {
  pid: string;
  arena: number;
  place: number;
  pts: number;
  kills: number;
}

export type BlastHostView =
  | {
      screen: 'intro';
      key: string;
      endsAt: number;
      rounds: number;
      arenas: number;
      items: ItemKind[];
      teams: boolean;
      mix: Mix;
      final: boolean;
      ghosts: boolean;
      map: MapSetting;
    }
  | {
      screen: 'play';
      key: string;
      round: number;
      rounds: number;
      /** this is the grand final */
      final: boolean;
      arenas: ArenaInfo[];
      goAt: number;
      endsAt: number;
      suddenAt: number;
      scores: Record<string, number>;
      teams: TeamInfo[];
      /** players not in this round (not in the final) */
      watching: string[];
    }
  | {
      screen: 'break';
      key: string;
      round: number;
      rounds: number;
      endsAt: number;
      results: RoundResult[];
      totals: Record<string, number>;
      /** two arenas with the ladder: who goes up to A / down to B */
      up: string[];
      down: string[];
      next: 'round' | 'final' | 'end';
      finalists: string[];
      teams: TeamInfo[];
      arenas: number;
    };

export type BlastPlayerView =
  | { screen: 'intro'; key: string; ghosts: boolean }
  | {
      screen: 'play';
      key: string;
      me: string;
      arena: number;
      arenaName: string;
      arenas: number;
      round: number;
      rounds: number;
      final: boolean;
      layout: Layout;
      map: MapKind;
      w: number;
      h: number;
      tiles: string;
      feats: string;
      order: string[];
      goAt: number;
      endsAt: number;
      suddenAt: number;
      alive: boolean;
      ghost: boolean;
      gift: boolean;
      kit: Kit;
      curse: Curse | null;
      curseUntil: number;
      team: TeamRef | null;
      over: boolean;
      place: number | null;
      /** who got me (null: the walls, sleep or myself) */
      by: string | null;
    }
  | { screen: 'watch'; key: string; round: number; rounds: number; reason: 'late' | 'final' }
  | {
      screen: 'break';
      key: string;
      place: number | null;
      pts: number;
      total: number;
      rank: number;
      move: 'up' | 'down' | null;
      next: 'round' | 'final' | 'end';
      finalist: boolean;
      /** the best of everybody so far (a phone that shows the arena needs no TV for it) */
      top: Standing[];
    };

export type BlastMsg = PadMsg;

export type OutHow = 'flame' | 'wall' | 'sleep' | 'lava';

/** What happens in an arena besides the ticks (`a`: which one) – for the TV and the phones in it. */
export type ArenaFx =
  | { e: 'boom'; a: number; x: number; y: number; n: number; nuke?: boolean; range?: number }
  /** a player went through a teleporter */
  | { e: 'warp'; a: number; pid: string; from: [number, number]; to: [number, number] }
  | { e: 'out'; a: number; pid: string; by: string | null; how: OutHow }
  | { e: 'pickup'; a: number; pid: string; kind: ItemKind; x: number; y: number; curse?: Curse }
  | { e: 'pop'; a: number; pid: string }
  | { e: 'gift'; a: number; pid: string; x: number; y: number }
  | { e: 'chain'; a: number; pid: string; n: number }
  | { e: 'sudden'; a: number }
  | { e: 'over'; a: number; winners: string[] };

export type BlastHostEvent = { e: 'tick'; t: ArenaTick[] } | ArenaFx;

export type BlastPlayerEvent =
  | ({ e: 'tick' } & ArenaTick)
  /** what everybody in my arena sees (the picture on the phone) */
  | { e: 'arena'; fx: ArenaFx }
  | { e: 'out'; by: string | null; how: OutHow }
  | { e: 'pickup'; kind: ItemKind; curse?: Curse }
  | { e: 'pop' }
  /** an explosion within 3 tiles */
  | { e: 'near' }
  | { e: 'kill'; pid: string };

export type BlastTypes = {
  host: BlastHostView;
  player: BlastPlayerView;
  hostEvent: BlastHostEvent;
  playerEvent: BlastPlayerEvent;
  playerMsg: BlastMsg;
};
