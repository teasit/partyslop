/**
 * Zombie Überleben (game id `zombie`): a co-op survival game for 1–4 players. The survivors
 * scavenge a small open world (a town, roads with wrecks, a farm, a lake, forest) for food,
 * water, weapons and materials, craft, barricade and survive the nights. The TV shows one view
 * per player (split screen), the phones are game pads with the inventory.
 *
 * This file is the world and the contract – shared by the server, the TV, the phones and the bots.
 *
 * Coordinates are in tiles: tile (x, y) covers [x, x+1) × [y, y+1); index = y × w + x.
 */
import type { PadMsg } from '../controller.ts';

// ------------------------------------------------------------------ constants

/** one simulation step (20 per second) */
export const TICK_MS = 50;
/** the phones get every n-th tick */
export const PHONE_EVERY = 2;
/** a full copy of the tiles and the loot goes out with every n-th tick (a reconnected TV catches up) */
export const FULL_EVERY = 60;
export const COUNTDOWN_MS = 3000;
export const MAX_PLAYERS = 4;
export const WORLD_W = 96;
export const WORLD_H = 96;
/** half the size of a survivor's (square) body */
export const PLAYER_R = 0.3;
export const PLAYER_SPEED = 3.6;
export const DEADZONE = 0.2;
export const BTN_ATTACK = 1;
export const BTN_USE = 2;
export const INV_SLOTS = 8;
export const MAX_STAT = 100;
/** a downed survivor bleeds out after this long unless revived */
export const DOWN_MS = 30_000;
/** holding "use" next to a downed teammate this long revives them */
export const REVIVE_MS = 2500;
export const REVIVE_RANGE = 1.3;
export const PICKUP_RANGE = 0.7;
/** dropped items can't be picked up again by whoever dropped them for this long */
export const DROP_LOCK_MS = 2000;
export const TREE_HITS = 3;
export const BARRICADE_HP = 120;
export const MAX_ZOMBIES = 70;
/** zombies hear a shot this far away (tiles) */
export const SHOT_NOISE = 14;
export const ALERT_MS = 8000;

// ------------------------------------------------------------------ tiles

export const GRASS = 0;
export const ROAD = 1;
export const FLOOR = 2;
export const WALL = 3;
export const TREE = 4;
export const WATER = 5;
export const FIELD = 6;
export const BARRICADE = 7;
export const CAR = 8;
export const FENCE = 9;
export const STUMP = 10;
export const SAND = 11;
export const BUSH = 12;
export const TILE_COUNT = 13;

const SOLID = new Set([WALL, TREE, WATER, BARRICADE, CAR, FENCE]);
/** nobody walks there */
export const solid = (code: number) => SOLID.has(code);
const SHOT_STOP = new Set([WALL, TREE, BARRICADE, CAR]);
/** a bullet stops there (water and fences don't stop it) */
export const stopsShots = (code: number) => SHOT_STOP.has(code);
/** a barricade may be built there */
export const buildable = (code: number) => code === GRASS || code === ROAD || code === FLOOR || code === FIELD || code === STUMP || code === SAND || code === BUSH;

/** tiles ⇄ string (one character per tile) */
export const encodeTiles = (t: ArrayLike<number>) => {
  let s = '';
  for (let i = 0; i < t.length; i += 4096) s += String.fromCharCode(...Array.from(Array.prototype.slice.call(t, i, i + 4096) as number[], (c) => 48 + c));
  return s;
};
export const decodeTiles = (s: string) => Uint8Array.from(s, (ch) => ch.charCodeAt(0) - 48);

// ------------------------------------------------------------------ items

export const ITEMS = ['bat', 'axe', 'pistol', 'shotgun', 'ammo', 'can', 'apple', 'water', 'soda', 'bandage', 'medkit', 'planks', 'cloth', 'scrap', 'barricade'] as const;
export type ItemKind = (typeof ITEMS)[number];
export const itemIndex = (k: ItemKind) => ITEMS.indexOf(k);
export const itemAt = (i: number): ItemKind | null => ITEMS[i] ?? null;
export const isItem = (k: unknown): k is ItemKind => typeof k === 'string' && (ITEMS as readonly string[]).includes(k);

export type ItemCat = 'weapon' | 'ammo' | 'food' | 'med' | 'mat' | 'build';
export interface ItemDef {
  cat: ItemCat;
  stack: number;
  /** what eating / drinking / healing gives */
  food?: number;
  water?: number;
  hp?: number;
}
export const ITEM_DEFS: Record<ItemKind, ItemDef> = {
  bat: { cat: 'weapon', stack: 1 },
  axe: { cat: 'weapon', stack: 1 },
  pistol: { cat: 'weapon', stack: 1 },
  shotgun: { cat: 'weapon', stack: 1 },
  ammo: { cat: 'ammo', stack: 60 },
  can: { cat: 'food', stack: 5, food: 40 },
  apple: { cat: 'food', stack: 5, food: 15, water: 5 },
  water: { cat: 'food', stack: 5, water: 45 },
  soda: { cat: 'food', stack: 5, water: 25, food: 5 },
  bandage: { cat: 'med', stack: 5, hp: 30 },
  medkit: { cat: 'med', stack: 3, hp: 75 },
  planks: { cat: 'mat', stack: 10 },
  cloth: { cat: 'mat', stack: 10 },
  scrap: { cat: 'mat', stack: 10 },
  barricade: { cat: 'build', stack: 5 },
};

export type WeaponKind = 'fists' | 'bat' | 'axe' | 'pistol' | 'shotgun';
export interface WeaponDef {
  dmg: number;
  /** reach (melee) or range (guns) in tiles */
  range: number;
  /** ms between two attacks */
  cd: number;
  /** guns: bullets per shot and their spread (radians) */
  pellets?: number;
  spread?: number;
  /** the axe chops trees */
  chop?: boolean;
  /** knock-back of a melee hit (tiles) */
  push?: number;
}
export const WEAPONS: Record<WeaponKind, WeaponDef> = {
  fists: { dmg: 9, range: 1.0, cd: 420, push: 0.2 },
  bat: { dmg: 24, range: 1.35, cd: 520, push: 0.45 },
  axe: { dmg: 30, range: 1.25, cd: 640, chop: true, push: 0.3 },
  pistol: { dmg: 34, range: 10, cd: 330, pellets: 1, spread: 0.03 },
  shotgun: { dmg: 16, range: 6.5, cd: 900, pellets: 6, spread: 0.32 },
};
export const isGun = (w: WeaponKind) => !!WEAPONS[w].pellets;

/** Crafting: what goes in → what comes out. */
export const RECIPES = {
  bandage: { needs: { cloth: 2 }, makes: 'bandage', n: 1 },
  barricade: { needs: { planks: 2 }, makes: 'barricade', n: 1 },
  ammo: { needs: { scrap: 2 }, makes: 'ammo', n: 8 },
} as const satisfies Record<string, { needs: Partial<Record<ItemKind, number>>; makes: ItemKind; n: number }>;
export type RecipeId = keyof typeof RECIPES;
export const RECIPE_IDS = Object.keys(RECIPES) as RecipeId[];

export type LootTable = 'house' | 'car' | 'farm' | 'wild' | 'zombie';
export const LOOT: Record<LootTable, Partial<Record<ItemKind, number>>> = {
  house: { can: 5, water: 4, soda: 3, apple: 2, bandage: 3, medkit: 1, cloth: 4, bat: 2, axe: 1.5, pistol: 1.2, ammo: 3, shotgun: 0.5, planks: 2 },
  car: { scrap: 5, ammo: 2, water: 2, soda: 2, pistol: 0.6, cloth: 1, medkit: 0.5 },
  farm: { apple: 6, water: 1, axe: 1, planks: 3, cloth: 1 },
  wild: { apple: 4, planks: 2, cloth: 1, bat: 0.6 },
  zombie: { ammo: 2, bandage: 1, cloth: 2, can: 1, scrap: 1 },
};
/** how many of a kind one find gives */
export const lootCount = (k: ItemKind, r: () => number) => (k === 'ammo' ? 6 + Math.floor(r() * 7) : k === 'planks' ? 2 : 1);

/** A weighted random pick. */
export function pickWeighted<K extends string>(table: Partial<Record<K, number>>, r: () => number): K {
  const entries = Object.entries(table) as [K, number][];
  let sum = 0;
  for (const [, w] of entries) sum += w;
  let x = r() * sum;
  for (const [k, w] of entries) {
    x -= w;
    if (x < 0) return k;
  }
  return entries[entries.length - 1][0];
}

// ------------------------------------------------------------------ zombies

export const ZOMBIES = ['walker', 'runner', 'brute'] as const;
export type ZombieKind = (typeof ZOMBIES)[number];
export interface ZombieDef {
  hp: number;
  speed: number;
  dmg: number;
  /** half the size of the body */
  r: number;
  /** points for the kill */
  pts: number;
}
export const ZOMBIE_DEFS: Record<ZombieKind, ZombieDef> = {
  walker: { hp: 50, speed: 1.7, dmg: 10, r: 0.3, pts: 1 },
  runner: { hp: 30, speed: 3.3, dmg: 7, r: 0.27, pts: 2 },
  brute: { hp: 170, speed: 1.35, dmg: 24, r: 0.42, pts: 5 },
};

// ------------------------------------------------------------------ settings and time

export type DayLength = 'short' | 'normal' | 'long';
/** seconds of day and night */
export const DAY_LENGTHS: Record<DayLength, { day: number; night: number }> = {
  short: { day: 90, night: 60 },
  normal: { day: 150, night: 90 },
  long: { day: 240, night: 120 },
};
export type Difficulty = 'easy' | 'normal' | 'hard';
export const DIFFICULTY: Record<Difficulty, { drain: number; zdmg: number; horde: number }> = {
  easy: { drain: 0.6, zdmg: 0.6, horde: 0.7 },
  normal: { drain: 1, zdmg: 1, horde: 1 },
  hard: { drain: 1.4, zdmg: 1.35, horde: 1.35 },
};

export interface ZombieSettings {
  /** nights to survive */
  nights: number;
  dayLength: DayLength;
  difficulty: Difficulty;
  /** team wipes the group can afford: everybody respawns at the camp (0 = the first wipe ends the game) */
  lives: number;
}

export type Phase = 'day' | 'night';

/**
 * How dark it is (0 day … 1 night) at `now`, from the phase and when it ends: dusk in the last
 * 15 s of the day, dawn in the last 10 s of the night.
 */
export function darkness(phase: Phase, endsAt: number, now: number): number {
  const left = (endsAt - now) / 1000;
  if (phase === 'day') return left > 15 ? 0 : Math.min(1, 1 - left / 15);
  return left > 10 ? 1 : Math.max(0, left / 10);
}

// ------------------------------------------------------------------ the split screen

/** The TV canvas (pixels): every view zooms in by an integer, so the pixel art stays crisp. */
export const CW = 1536;
export const CH = 864;

/**
 * Where the views are on the TV canvas and how far they zoom in, for n survivors: 1 the whole
 * screen, 2 side by side, 3–4 a 2 × 2 grid – with 3, the fourth quarter shows the map.
 */
export function layoutOf(n: number): { rects: [number, number, number, number][]; zoom: number; map: [number, number, number, number] | null } {
  const hw = CW / 2, hh = CH / 2;
  if (n <= 1) return { rects: [[0, 0, CW, CH]], zoom: 4, map: null };
  if (n === 2) return { rects: [[0, 0, hw, CH], [hw, 0, hw, CH]], zoom: 3, map: null };
  const quads: [number, number, number, number][] = [[0, 0, hw, hh], [hw, 0, hw, hh], [0, hh, hw, hh], [hw, hh, hw, hh]];
  return { rects: quads.slice(0, n), zoom: 2, map: n === 3 ? quads[3] : null };
}

// ------------------------------------------------------------------ the world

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

/** Smooth value noise in 0…1 (lattice every `scale` tiles). */
function noise2(seed: number, scale: number): (x: number, y: number) => number {
  const hash = (ix: number, iy: number) => {
    let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const sm = (t: number) => t * t * (3 - 2 * t);
  return (x, y) => {
    const fx = x / scale, fy = y / scale;
    const ix = Math.floor(fx), iy = Math.floor(fy);
    const tx = sm(fx - ix), ty = sm(fy - iy);
    const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
    return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
  };
}

export interface House {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LootSpot {
  x: number;
  y: number;
  table: LootTable;
}

export interface WorldMap {
  w: number;
  h: number;
  tiles: Uint8Array;
  houses: House[];
  /** where the survivors start (and respawn): free road tiles around the crossroads */
  spawns: [number, number][];
  lootSpots: LootSpot[];
}

/**
 * Builds the world from a seed: two main roads crossing in the middle, houses along them, a farm
 * with a fenced field, a lake with a beach, wrecks on the roads and forest everywhere else (dense
 * along the border, so the world has natural edges).
 */
export function buildWorld(seed: number): WorldMap {
  const w = WORLD_W, h = WORLD_H;
  const r = rng(seed);
  const tiles = new Uint8Array(w * h);
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? WALL : tiles[y * w + x]);
  const set = (x: number, y: number, c: number) => {
    if (x >= 0 && y >= 0 && x < w && y < h) tiles[y * w + x] = c;
  };
  /** tiles that must not get trees (roads, houses, their surroundings) */
  const keep = new Uint8Array(w * h);
  const keepRect = (x0: number, y0: number, x1: number, y1: number) => {
    for (let y = Math.max(0, y0); y <= Math.min(h - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(w - 1, x1); x++) keep[y * w + x] = 1;
  };
  const cx = Math.floor(w / 2) - 1, cy = Math.floor(h / 2) - 1;

  // the lake (south west) with a sandy shore
  const lx = 14 + Math.floor(r() * 10), ly = 64 + Math.floor(r() * 12);
  const rx = 7 + r() * 3, ry = 5 + r() * 3;
  const wob = noise2(seed + 7, 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const d = ((x - lx) / rx) ** 2 + ((y - ly) / ry) ** 2 + (wob(x, y) - 0.5) * 0.6;
      if (d < 1) set(x, y, WATER);
      else if (d < 1.45) set(x, y, SAND);
      if (d < 1.6) keep[y * w + x] = 1;
    }
  }

  // roads: one across, one down, two wide, crossing in the middle; a side street through the town
  for (let x = 4; x < w - 4; x++) for (const y of [cy, cy + 1]) set(x, y, ROAD);
  for (let y = 4; y < h - 4; y++) for (const x of [cx, cx + 1]) set(x, y, ROAD);
  const sideY = cy - 16;
  for (let x = cx + 2; x < w - 10; x++) set(x, sideY, ROAD);
  keepRect(4, cy - 2, w - 5, cy + 3);
  keepRect(cx - 2, 4, cx + 3, h - 5);
  keepRect(cx + 2, sideY - 1, w - 10, sideY + 1);

  // houses along the roads (most of them near the crossroads: the town)
  const houses: House[] = [];
  const free = (x0: number, y0: number, x1: number, y1: number) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      if (x < 3 || y < 3 || x >= w - 3 || y >= h - 3) return false;
      const c = at(x, y);
      if (c === ROAD || c === WATER || c === SAND || c === WALL || c === FLOOR) return false;
    }
    return true;
  };
  const roadSides: { dir: 'n' | 's' | 'e' | 'w'; line: number; from: number; to: number }[] = [
    { dir: 'n', line: cy - 1, from: 6, to: w - 7 }, { dir: 's', line: cy + 2, from: 6, to: w - 7 },
    { dir: 'w', line: cx - 1, from: 6, to: h - 7 }, { dir: 'e', line: cx + 2, from: 6, to: h - 7 },
    { dir: 'n', line: sideY - 1, from: cx + 3, to: w - 12 }, { dir: 's', line: sideY + 1, from: cx + 3, to: w - 12 },
  ];
  for (let tries = 0; tries < 400 && houses.length < 16; tries++) {
    const side = roadSides[Math.floor(r() * roadSides.length)];
    const hw = 6 + Math.floor(r() * 4), hh = 5 + Math.floor(r() * 3);
    // the town: closer to the crossroads is likelier
    const spread = side.to - side.from;
    const pos = side.from + Math.floor(((r() + r()) / 2) * spread);
    const gap = 1 + Math.floor(r() * 2);
    let x0: number, y0: number;
    if (side.dir === 'n') { x0 = pos; y0 = side.line - gap - hh + 1; }
    else if (side.dir === 's') { x0 = pos; y0 = side.line + gap; }
    else if (side.dir === 'w') { x0 = side.line - gap - hw + 1; y0 = pos; }
    else { x0 = side.line + gap; y0 = pos; }
    if (!free(x0 - 1, y0 - 1, x0 + hw, y0 + hh)) continue;
    // walls, floor, a door towards the road (and sometimes one at the back), an inner wall
    for (let y = y0; y < y0 + hh; y++) for (let x = x0; x < x0 + hw; x++) set(x, y, x === x0 || y === y0 || x === x0 + hw - 1 || y === y0 + hh - 1 ? WALL : FLOOR);
    // the inner wall (big houses): a door never opens onto it
    const ix = hw >= 8 ? x0 + Math.floor(hw / 2) : -1;
    const door = (d: 'n' | 's' | 'e' | 'w') => {
      if (d === 'n' || d === 's') {
        let dx = x0 + 1 + Math.floor(r() * (hw - 2));
        if (dx === ix) dx--;
        set(dx, d === 'n' ? y0 : y0 + hh - 1, FLOOR);
      } else {
        const dy = y0 + 1 + Math.floor(r() * (hh - 2));
        set(d === 'w' ? x0 : x0 + hw - 1, dy, FLOOR);
      }
    };
    const toRoad = ({ n: 's', s: 'n', w: 'e', e: 'w' } as const)[side.dir];
    door(toRoad);
    if (r() < 0.5) door(side.dir);
    if (ix >= 0) {
      const gapY = y0 + 1 + Math.floor(r() * (hh - 2));
      for (let y = y0 + 1; y < y0 + hh - 1; y++) if (y !== gapY) set(ix, y, WALL);
    }
    keepRect(x0 - 2, y0 - 2, x0 + hw + 1, y0 + hh + 1);
    houses.push({ x: x0, y: y0, w: hw, h: hh });
  }

  // the farm (south east): a fenced field with a gate
  const fx = cx + 8 + Math.floor(r() * 10), fy = cy + 10 + Math.floor(r() * 10);
  const fw = 12, fh = 9;
  if (free(fx - 1, fy - 1, fx + fw, fy + fh)) {
    for (let y = fy; y < fy + fh; y++) for (let x = fx; x < fx + fw; x++) set(x, y, x === fx || y === fy || x === fx + fw - 1 || y === fy + fh - 1 ? FENCE : FIELD);
    set(fx + Math.floor(fw / 2), fy, FIELD);
    set(fx, fy + Math.floor(fh / 2), FIELD);
    keepRect(fx - 2, fy - 2, fx + fw + 1, fy + fh + 1);
  }

  // wrecks on the roads (never on the crossroads, where everybody starts)
  const wrecks: [number, number][] = [];
  for (let tries = 0; tries < 60 && wrecks.length < 8; tries++) {
    const horiz = r() < 0.5;
    const p = 8 + Math.floor(r() * (w - 16));
    const x = horiz ? p : cx + Math.floor(r() * 2);
    const y = horiz ? cy + Math.floor(r() * 2) : p;
    if (Math.abs(x - cx) < 8 && Math.abs(y - cy) < 8) continue;
    const x2 = horiz ? x + 1 : x, y2 = horiz ? y : y + 1;
    if (at(x, y) !== ROAD || at(x2, y2) !== ROAD) continue;
    // keep the road passable: the other lane stays free
    set(x, y, CAR);
    set(x2, y2, CAR);
    wrecks.push([x, y]);
  }

  // forest: patches of trees, dense along the border; bushes in between
  const n = noise2(seed + 13, 11);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (tiles[i] !== GRASS) continue;
      const edge = Math.min(x, y, w - 1 - x, h - 1 - y);
      if (edge < 3) {
        tiles[i] = edge < 1 || r() < 0.92 ? TREE : BUSH;
        continue;
      }
      if (keep[i]) continue;
      const v = n(x, y);
      const p = edge < 6 ? 0.55 : 0.03 + 0.55 * Math.max(0, v - 0.35) ** 1.4;
      if (r() < p) tiles[i] = TREE;
      else if (r() < 0.03) tiles[i] = BUSH;
    }
  }

  // spawns: road tiles around the crossroads
  const spawns: [number, number][] = [[cx, cy], [cx + 1, cy + 1], [cx + 1, cy], [cx, cy + 1], [cx - 2, cy], [cx + 3, cy + 1], [cx, cy - 2], [cx + 1, cy + 3]];

  // loot: inside the houses, next to the wrecks, on the field, in the woods
  const lootSpots: LootSpot[] = [];
  for (const hs of houses) {
    const n2 = 2 + Math.floor(r() * 3);
    for (let k = 0, tries = 0; k < n2 && tries < 30; tries++) {
      const x = hs.x + 1 + Math.floor(r() * (hs.w - 2)), y = hs.y + 1 + Math.floor(r() * (hs.h - 2));
      if (at(x, y) !== FLOOR || lootSpots.some((s) => s.x === x && s.y === y)) continue;
      lootSpots.push({ x, y, table: 'house' });
      k++;
    }
  }
  for (const [x, y] of wrecks) {
    for (const [dx, dy] of [[0, -1], [0, 2], [-1, 0], [2, 0], [0, 1], [1, -1]]) {
      if (at(x + dx, y + dy) === ROAD) {
        lootSpots.push({ x: x + dx, y: y + dy, table: 'car' });
        break;
      }
    }
  }
  for (let k = 0, tries = 0; k < 4 && tries < 50; tries++) {
    const x = fx + 1 + Math.floor(r() * (fw - 2)), y = fy + 1 + Math.floor(r() * (fh - 2));
    if (at(x, y) !== FIELD) continue;
    lootSpots.push({ x, y, table: 'farm' });
    k++;
  }
  for (let k = 0, tries = 0; k < 10 && tries < 400; tries++) {
    const x = 5 + Math.floor(r() * (w - 10)), y = 5 + Math.floor(r() * (h - 10));
    if (at(x, y) !== GRASS || keep[y * w + x]) continue;
    lootSpots.push({ x, y, table: 'wild' });
    k++;
  }
  // only loot that can be reached from the camp (the forest closes some clearings)
  const reach = reachable(tiles, w, h, spawns[0][0], spawns[0][1]);
  return { w, h, tiles, houses, spawns, lootSpots: lootSpots.filter((s) => reach[s.y * w + s.x]) };
}

/** Tiles reachable on foot from (x, y) (4-neighbourhood) – for tests and the spawn check. */
export function reachable(tiles: Uint8Array, w: number, h: number, x: number, y: number): Uint8Array {
  const seen = new Uint8Array(w * h);
  const q = [y * w + x];
  seen[q[0]] = 1;
  while (q.length) {
    const i = q.pop()!;
    const ix = i % w, iy = (i - ix) / w;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = ix + dx, ny = iy + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx;
      if (seen[j] || solid(tiles[j])) continue;
      seen[j] = 1;
      q.push(j);
    }
  }
  return seen;
}

// ------------------------------------------------------------------ the wire

/** [x×100, y×100, facing (0…63), flags, hp, food, water, item in hand (ITEMS index, −1 = fists), ammo] per survivor, in `order` */
export type PlayerRow = [number, number, number, number, number, number, number, number, number];
export const P_ALIVE = 1;
export const P_DOWN = 2;
export const P_DEAD = 4;
export const P_MOVING = 8;
/** just got hit */
export const P_HURT = 16;
/** swinging / shooting */
export const P_SWING = 32;
/** being revived right now */
export const P_REVIVING = 64;

/** [id, x×100, y×100, kind (ZOMBIES index), flags, facing (0…63)] */
export type ZombieRow = [number, number, number, number, number, number];
export const Z_MOVING = 1;
export const Z_ATTACK = 2;
export const Z_HURT = 4;
/** chasing somebody */
export const Z_CHASE = 8;

/** [id, x×100, y×100, kind (ITEMS index)] */
export type LootRow = [number, number, number, number];

export const ANG_STEPS = 64;
export const packAngle = (a: number) => ((Math.round((a / (Math.PI * 2)) * ANG_STEPS) % ANG_STEPS) + ANG_STEPS) % ANG_STEPS;
export const unpackAngle = (n: number) => (n / ANG_STEPS) * Math.PI * 2;

export interface WorldTick {
  p: PlayerRow[];
  z: ZombieRow[];
  /** changed tiles since the last tick: [index, code] */
  d: [number, number][];
  /** all loot on the ground (when it changed, and every FULL_EVERY ticks) */
  l?: LootRow[];
  /** every FULL_EVERY ticks: all tiles (encodeTiles) */
  full?: string;
}

export type InvSlot = { kind: ItemKind; n: number } | null;

export interface SurvivorStats {
  kills: number;
  revives: number;
  downs: number;
  crafted: number;
  chopped: number;
  nights: number;
}

export interface ResultRow extends SurvivorStats {
  pid: string;
  score: number;
}

export type ZombieHostView =
  | { screen: 'intro'; key: string; endsAt: number; nights: number; dayLength: DayLength; difficulty: Difficulty; lives: number }
  | {
      screen: 'play';
      key: string;
      w: number;
      h: number;
      /** all tiles as the server has them now (encodeTiles) */
      tiles: string;
      /** the survivors: the order of the tick rows and of the split screen */
      order: string[];
      day: number;
      nights: number;
      phase: Phase;
      phaseEndsAt: number;
      goAt: number;
      /** team wipes left */
      lives: number;
      scores: Record<string, number>;
      /** a team wipe just happened: everybody back at the camp */
      wipedAt: number;
    }
  | { screen: 'over'; key: string; won: boolean; nights: number; survived: number; rows: ResultRow[]; endsAt: number };

export type ZombiePlayerView =
  | { screen: 'intro'; key: string }
  | {
      screen: 'play';
      key: string;
      me: string;
      /** the seed of the world (the bots build the map from it) */
      seed: number;
      /** which part of the split screen is mine (0…3) */
      slot: number;
      order: string[];
      day: number;
      nights: number;
      phase: Phase;
      phaseEndsAt: number;
      goAt: number;
      lives: number;
      inv: InvSlot[];
      /** the slot in hand (−1: fists) */
      hand: number;
      state: 'alive' | 'down' | 'dead';
      downUntil: number;
      /** what "use" does right now */
      use: 'revive' | 'drink' | null;
    }
  | { screen: 'watch'; key: string }
  | { screen: 'over'; key: string; won: boolean; score: number; rank: number; kills: number };

export type ZombieMsg =
  | PadMsg
  /** tap on an inventory slot: eat, drink, heal, take in hand, build */
  | { a: 'use'; slot: number }
  | { a: 'drop'; slot: number }
  | { a: 'craft'; recipe: RecipeId };

export type ZombieHostEvent =
  | { e: 'tick'; t: WorldTick }
  | { e: 'shot'; pid: string; x: number; y: number; to: [number, number][] }
  | { e: 'swing'; pid: string }
  | { e: 'hit'; x: number; y: number; kind: ZombieKind }
  | { e: 'zdie'; x: number; y: number; kind: ZombieKind; by: string | null }
  | { e: 'hurt'; pid: string }
  | { e: 'down'; pid: string }
  | { e: 'revived'; pid: string; by: string }
  | { e: 'dead'; pid: string }
  | { e: 'respawn'; pid: string }
  | { e: 'pickup'; pid: string; kind: ItemKind; n: number; x: number; y: number }
  | { e: 'chop'; x: number; y: number; felled: boolean }
  | { e: 'build'; x: number; y: number }
  | { e: 'smash'; x: number; y: number; broken: boolean }
  | { e: 'eat'; pid: string; kind: ItemKind }
  | { e: 'craft'; pid: string; kind: ItemKind }
  | { e: 'dusk'; day: number }
  | { e: 'dawn'; day: number }
  | { e: 'wipe'; lives: number };

export type ZombiePlayerEvent =
  | ({ e: 'tick' } & WorldTick)
  | { e: 'hurt'; dmg: number }
  | { e: 'pickup'; kind: ItemKind; n: number }
  | { e: 'full' }
  | { e: 'noAmmo' }
  | { e: 'kill'; kind: ZombieKind }
  | { e: 'down' }
  | { e: 'revived'; by: string }
  | { e: 'dead' }
  | { e: 'respawn' }
  | { e: 'eat'; kind: ItemKind }
  | { e: 'craft'; kind: ItemKind }
  | { e: 'cant' }
  | { e: 'low'; what: 'food' | 'water' | 'hp' };

export type ZombieTypes = {
  host: ZombieHostView;
  player: ZombiePlayerView;
  hostEvent: ZombieHostEvent;
  playerEvent: ZombiePlayerEvent;
  playerMsg: ZombieMsg;
};
