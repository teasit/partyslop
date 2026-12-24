/**
 * Walls and blocks for top-down games, in the slanted view of Hordenalarm: a block fills its cell,
 * its top face is a full tile that reaches 16 px up into the cell above, below it stands the 16 px
 * high front face. Every set joins itself in all directions, tops have no visible grid:
 *
 *   const pieces = wallPieces(26, 14, (x, y) => (isWall(x, y) ? 'brick' : null), seed);
 *   for (const p of pieces) sprite(p.pic).position.set(p.x, p.y), zIndex = p.foot;
 *   ground.lay(wallShadows(26, 14, isWall), 0, 0);
 *
 * What stands on the floor is sorted by its foot: whoever is behind a wall is hidden by it.
 */
import { C } from '../models/palette.ts';
import { Field, Raster, SHADE, hash2, mix, mod, ramp, tones, vary, type Color } from './paint.ts';
import { AROUND, E, N, NE, NW, S, SE, SW, TILE, W } from './tiles.ts';

/** how far a block reaches up into the cell above = how high its front face is */
export const WALL_UP = 16;
/** frames of the walls that blink (server racks, neon) */
export const WALL_FRAMES = 4;

export interface WallLook {
  f: Field;
  /** the accent colours of the level */
  neon: [Color, Color];
  /** 0 … WALL_FRAMES − 1 */
  frame: number;
}

export interface WallSet {
  about: string;
  /** the top face at (x, y) of the map */
  top(x: number, y: number, l: WallLook): Color;
  /** the front face: `y` 0 (top) … 15 (floor) */
  front(x: number, y: number, l: WallLook): Color;
  /** the line around the top where the block ends: to the sun (up, left) and away (right, down) */
  light?: Color | ((l: WallLook) => Color);
  dark?: Color | ((l: WallLook) => Color);
  /** its outline is ragged by so many px (hedges, rocks) */
  ragged?: number;
  /** blinks: draw WALL_FRAMES frames */
  blinks?: boolean;
}

const BRICK = ramp(0xb0523e, 0.8);
const CONCRETE = ramp(0x8f8aa0, 0.7);
const HEDGE = ramp(0x3f8a3a, 1);
const LOG = ramp(0x95603a, 0.85);
const PANEL = ramp(0x8a90b4, 0.75);
const CASTLE = ramp(0x837c98, 0.8);
const CASTLE_TOP = ramp(0xaaa2bd, 0.5);
const ICE = [0x5c9ada, 0x86bcec, 0xabd8f6, 0xd2eefd, 0xffffff];
const SHELF = ramp(0x7a4a30, 0.8);
const SHELF_TOP = ramp(0x5a3338, 0.6);
const RACK = ramp(0x37344e, 0.7);
const ROCK = ramp(0x5d4a66, 0.9);
const SANDSTONE = ramp(0xd9b070, 0.7);
const SHOP = ramp(0xb7a6cf, 0.6);

/** Courses of bricks: w × h px with a joint, every second course moved by half. */
function bricks(
  t: readonly Color[],
  x: number,
  y: number,
  w: number,
  h: number,
  joint: Color,
  l: WallLook,
  k = 0.2,
): Color {
  const row = Math.floor(y / h);
  const u = x + (mod(row, 2) * w) / 2;
  const [i, j] = [mod(u, w), mod(y, h)];
  if (i === w - 1 || j === h - 1) return joint;
  const id = hash2(
    l.f.period ? mod(Math.floor(u / w), l.f.period / w) : Math.floor(u / w),
    row,
    l.f.seed,
  );
  return vary(j === 0 ? t[3] : i === w - 2 && w > 6 ? t[1] : t[2], id, k);
}

const brick: WallSet = {
  about: 'Red bricks with a stone cap',
  light: 0xe0d6ea,
  dark: 0x8d84a0,
  top(x, y, { f }) {
    return tones(
      [CONCRETE[1], CONCRETE[2], CONCRETE[2], CONCRETE[3]],
      f.rough(x, y, 16, 1),
      x,
      y,
      0.6,
    );
  },
  front: (x, y, l) =>
    y < 1
      ? BRICK[0]
      : y > 13
        ? mix(BRICK[1], SHADE, 0.4)
        : bricks(BRICK, x, y - 1, 8, 4, 0x6a3440, l, 0.3),
};

const concrete: WallSet = {
  about: 'Bare concrete with form holes and drips',
  light: CONCRETE[4],
  dark: CONCRETE[1],
  top(x, y, { f }) {
    if (f.speck(x, y, 2) > 0.97) return CONCRETE[1];
    return tones([CONCRETE[2], CONCRETE[2], CONCRETE[3]], f.rough(x, y, 16, 1), x, y, 0.6);
  },
  front(x, y, { f }) {
    const u = mod(x, 32);
    if (y > 13) return CONCRETE[0];
    if (u === 31) return CONCRETE[0];
    if ((u === 6 || u === 24) && y === 6) return 0x3d3650;
    if ((u === 6 || u === 24) && y === 7) return CONCRETE[3];
    // drips below the edge
    const n = f.pick(Math.floor(x / 3), 0, Math.round(32 / 3), 4) * 11;
    return y < n - 3 ? mix(CONCRETE[1], SHADE, 0.12) : CONCRETE[1];
  },
};

const hedge: WallSet = {
  about: 'A cut hedge, some blossoms',
  ragged: 2,
  light: HEDGE[4],
  dark: HEDGE[1],
  top(x, y, { f }) {
    const c = f.cells(x, y, 4, 1);
    const b = f.cells(x, y, 16, 3);
    if (b.d < 1.5 && b.id > 0.62) return b.d < 0.8 ? C.yellow : b.id > 0.8 ? 0xff9ac8 : C.white;
    const lit = 0.5 - (c.dx + c.dy) / 7 + (f.value(x, y, 16, 2) - 0.5) * 0.5;
    return tones([HEDGE[1], HEDGE[2], HEDGE[2], HEDGE[3], HEDGE[4]], lit);
  },
  front(x, y, { f }) {
    const c = f.cells(x, y + 40, 4, 1);
    const lit = 0.42 - (c.dx + c.dy) / 8 - y / 44;
    return y > 13
      ? 0x1d3a32
      : tones([HEDGE[0], mix(HEDGE[0], HEDGE[1], 0.5), HEDGE[1], HEDGE[2]], lit);
  },
};

const palisade: WallSet = {
  about: 'Pointed tree trunks, side by side',
  top(x, y) {
    // the cut ends of the trunks: discs of 8 px
    const [u, v] = [mod(x, 8) - 3.5, mod(y, 8) - 3.5];
    const d = Math.hypot(u, v);
    if (d > 4.1) return 0x4a2c3c;
    if (d > 3.1) return u + v < 0 ? LOG[2] : LOG[1];
    if (d < 0.9) return LOG[3];
    return Math.floor(d) === 2 ? 0xb07c50 : 0xc08c5c;
  },
  front(x, y, { f }) {
    const u = mod(x, 8);
    if (u === 7) return 0x35203a;
    if (y === 0) return LOG[0];
    // two ropes hold them
    if (y === 4 || y === 5) return y === 4 ? C.straw : 0xa8834a;
    const c = u < 1 ? LOG[1] : u < 3 ? LOG[4] : u < 5 ? LOG[2] : LOG[1];
    const id = f.pick(Math.floor(x / 8), 0, 4, 3);
    if (f.speck(x, y, 5) > 0.93) return LOG[0];
    return y > 13 ? LOG[0] : vary(c, id, 0.2);
  },
};

const scifi: WallSet = {
  about: 'Panels of a space station with a strip of light',
  light: PANEL[4],
  dark: PANEL[1],
  top(x, y, { f }) {
    const [u, v] = [mod(x, 32), mod(y, 32)];
    if (u === 0 || v === 0) return PANEL[0];
    if (u === 1 || v === 1) return PANEL[3];
    const p = f.pick(Math.floor(x / 32), Math.floor(y / 32), 1, 2);
    // a sunken field, some with a vent
    const rim = Math.min(u - 6, v - 6, 26 - u, 26 - v);
    if (rim === 0) return u + v < 32 ? PANEL[0] : PANEL[3];
    if (rim > 0) return p > 0.5 && rim > 2 && v % 3 === 0 ? PANEL[0] : mix(PANEL[1], PANEL[2], 0.4);
    return PANEL[2];
  },
  front(x, y, { neon }) {
    const u = mod(x, 32);
    if (y === 0) return PANEL[0];
    if (y === 5 || y === 6)
      return u % 16 === 0 ? 0x20183a : y === 5 ? mix(neon[0], 0xffffff, 0.35) : neon[0];
    if (y === 4 || y === 7) return mix(PANEL[0], neon[0], 0.3);
    if (y > 13) return 0x231c3c;
    if (u === 0) return PANEL[0];
    if (u === 1) return PANEL[3];
    if (y > 9 && y < 13 && u > 4 && u < 12 && u % 2) return 0x2a2244;
    if (y === 11 && u > 24 && u < 28) return C.orange;
    return PANEL[1];
  },
};

const neonBlock: WallSet = {
  about: 'Dark blocks with neon edges, as in a laser-tag hall',
  light: (l) => l.neon[0],
  dark: (l) => l.neon[0],
  blinks: true,
  top(x, y, { neon }) {
    const [u, v] = [mod(x, 16), mod(y, 16)];
    if (u === 0 || v === 0) return mix(0x241746, neon[0], 0.16);
    if ((u === 8 && Math.abs(v - 8) < 2) || (v === 8 && Math.abs(u - 8) < 2))
      return mix(0x241746, neon[1], 0.45);
    return (u + v) % 16 === 1 ? 0x2a1c50 : 0x241746;
  },
  front(x, y, { neon, frame }) {
    const u = mod(x, 32);
    if (y === 6 || y === 7) {
      const run = mod(Math.floor(u / 4) - 1 - frame * 2, 8) < 2;
      return run ? mix(neon[1], 0xffffff, 0.4) : mix(0x180f30, neon[1], 0.55);
    }
    if (y === 5 || y === 8) return mix(0x180f30, neon[1], 0.2);
    if (y > 13) return 0x0d0720;
    if (y > 9 && y < 12 && mod(u, 8) > 2 && mod(u, 8) < 6) return 0x2c1f52;
    return mix(0x180f30, neon[0], Math.max(0, 0.3 - y * 0.07));
  },
};

const castle: WallSet = {
  about: 'Big castle stones with a light parapet, moss at the foot',
  light: 0xdcd6ea,
  dark: 0x7d7596,
  top(x, y, l) {
    // lighter than any floor: the walk on top lies in the sun
    const c = bricks(CASTLE_TOP, x, y, 32, 16, 0x8b83a4, l, 0.07);
    return c === CASTLE_TOP[2] && l.f.speck(x, y, 2) > 0.97 ? CASTLE_TOP[1] : c;
  },
  front(x, y, l) {
    if (y === 0) return CASTLE[0];
    const moss = 15 - l.f.value(x, 0, 8, 7) * 7;
    const c = bricks(
      CASTLE.map((t) => mix(t, SHADE, 0.2)),
      x,
      y + 1,
      16,
      8,
      0x33284a,
      l,
      0.24,
    );
    if (y > moss + 1) return l.f.speck(x, y, 8) > 0.35 ? 0x46683f : 0x35523a;
    return y > 14 ? mix(c, SHADE, 0.5) : c;
  },
};

const iceBlock: WallSet = {
  about: 'Clear blocks of ice',
  light: 0xffffff,
  dark: ICE[1],
  top(x, y, { f }) {
    const s = mod(x + y, 16);
    if ((s === 2 || s === 3 || s === 5) && f.value(x, y, 8, 3) > 0.52)
      return s === 5 ? ICE[3] : 0xe6f7ff;
    return tones([ICE[2], ICE[2], ICE[3]], f.rough(x, y, 16, 1), x, y, 0.6);
  },
  front(x, y, { f }) {
    const u = mod(x, 16);
    if (u === 15) return ICE[0];
    if (y > 13) return 0x4a7cc0;
    const s = mod(u + y, 16);
    if (s === 6 || s === 7 || s === 9) return ICE[3];
    // icicles hang from the top
    const n = f.pick(Math.floor(x / 2), 0, 16, 4) * 8;
    if (y < n) return ICE[4];
    return y < 8 ? ICE[1] : mix(ICE[1], ICE[0], 0.5);
  },
};

const SPINES = [C.red, 0x3f7ad0, C.gold, 0x3f9a5a, C.violet, C.bone, 0xc0603a, 0x2f8a90];
const bookshelf: WallSet = {
  about: 'Bookshelves, two rows of books',
  light: SHELF[4],
  dark: SHELF[2],
  top(x, y, { f }) {
    if (mod(y, 16) === 15) return SHELF_TOP[1];
    const g = f.value(Math.floor(x / 5) * 5, y * 4 + 3, 4, 3);
    return g > 0.76 ? SHELF_TOP[3] : SHELF_TOP[2];
  },
  front(x, y, { f }) {
    const u = mod(x, 32);
    if (u < 2) return u ? SHELF[3] : SHELF[1];
    if (y === 0 || y === 8 || y === 15) return SHELF[1];
    if (y === 7 || y === 14) return SHELF[3];
    // the books: 2–3 px wide, of different heights
    const row = y < 8 ? 0 : 1;
    const v = row ? y - 9 : y - 1;
    const b = Math.floor((u * 2) / 5);
    const start = Math.ceil((b * 5) / 2) === u;
    const id = f.pick(Math.floor(x / 32) * 13 + b, row, 0, 5);
    if (id < 0.09) return 0x2c1a34;
    if (v < Math.floor(id * 53) % 3) return 0x2c1a34;
    const c = SPINES[Math.floor(id * 997) % SPINES.length];
    if (v === 3 && id > 0.5) return mix(c, 0xffffff, 0.5);
    return start ? mix(c, 0xffffff, 0.2) : mix(c, SHADE, 0.22);
  },
};

const serverRack: WallSet = {
  about: 'Server racks with blinking lights',
  light: RACK[4],
  dark: RACK[1],
  blinks: true,
  top(x, y, { neon }) {
    const [u, v] = [mod(x, 32), mod(y, 32)];
    if (u === 0) return RACK[0];
    if (u === 1) return RACK[3];
    if (u > 7 && u < 26 && v % 4 < 2) return v % 4 ? RACK[1] : 0x1c1830;
    // a thick cable along the back
    if (v === 29 || v === 30) return v === 29 ? neon[1] : mix(neon[1], SHADE, 0.5);
    return RACK[2];
  },
  front(x, y, { f, neon, frame }) {
    const u = mod(x, 16);
    if (u === 0 || u === 15) return u ? 0x17122a : RACK[3];
    if (y === 0 || y > 13) return 0x17122a;
    const unit = Math.floor((y - 1) / 3);
    const v = mod(y - 1, 3);
    if (v === 2) return 0x1d1833;
    if (v === 0) {
      if (u > 8 && u < 14 && u % 2) {
        const id = f.pick(Math.floor(x / 2), unit, 16, 6);
        const on = hash2(Math.floor(id * 1e6), frame, 9) > 0.45;
        const c = id < 0.45 ? 0x6fff7a : id < 0.75 ? neon[0] : C.orange;
        return on ? c : mix(c, 0x1d1833, 0.72);
      }
      if (u > 1 && u < 7) return RACK[1];
    }
    return v ? RACK[2] : mix(RACK[2], RACK[3], 0.5);
  },
};

const rock: WallSet = {
  about: 'Rough rock',
  ragged: 3,
  light: ROCK[4],
  dark: ROCK[1],
  top(x, y, { f }) {
    const c = f.cells(x, y, 16, 1);
    if (c.edge < 1) return ROCK[1];
    const lit = 0.5 - (c.dx + c.dy) / 22 + (f.value(x, y, 4, 2) - 0.5) * 0.3;
    return tones([ROCK[1], ROCK[2], ROCK[2], ROCK[3], ROCK[3]], lit, x, y, 0.5);
  },
  front(x, y, { f }) {
    if (y > 13) return mix(ROCK[0], SHADE, 0.4);
    const c = f.cells(x, y * 0.7 + 70, 8, 3);
    if (c.edge < 0.9) return 0x261838;
    return -c.dx - c.dy > 2 ? ROCK[2] : -c.dx - c.dy > -2 ? ROCK[1] : ROCK[0];
  },
};

const sandstone: WallSet = {
  about: 'Warm sandstone blocks (desert, beach, temple)',
  light: SANDSTONE[4],
  dark: SANDSTONE[1],
  top: (x, y, l) => bricks(SANDSTONE, x, y, 16, 16, SANDSTONE[1], l, 0.12),
  front(x, y, l) {
    if (y === 0) return SANDSTONE[0];
    // a carved band
    if (y > 2 && y < 7) {
      const [u, v] = [mod(x, 8), y - 3];
      return (u === v || u === 7 - v) && v < 4 ? SANDSTONE[0] : SANDSTONE[2];
    }
    return y > 13
      ? SANDSTONE[0]
      : bricks(
          SANDSTONE.map((c) => mix(c, SHADE, 0.16)),
          x,
          y + 1,
          16,
          8,
          SANDSTONE[0],
          l,
          0.2,
        );
  },
};

const shopfront: WallSet = {
  about: 'Shop windows of a mall with a lit sign strip',
  light: SHOP[4],
  dark: SHOP[1],
  top(x, y, { f }) {
    const [u, v] = [mod(x, 32), mod(y, 32)];
    if (u === 0 || v === 0) return SHOP[1];
    return f.speck(x, y, 2) > 0.97 ? SHOP[3] : SHOP[2];
  },
  front(x, y, { f, neon }) {
    const u = mod(x, 32);
    const c = neon[mod(Math.floor(x / 32), 2)];
    if (y < 1) return SHOP[0];
    if (y < 4) return y === 2 && u > 3 && u < 29 ? mix(c, 0xffffff, 0.35) : mix(c, SHADE, 0.35);
    if (u === 0 || u === 31 || u === 16) return SHOP[1];
    if (y > 13) return SHOP[0];
    // things in the window
    const id = f.pick(Math.floor(x / 5), 0, 0, 8);
    const w = mod(x, 5);
    if (y > 13 - Math.floor(id * 7) && w > 0 && w < 4 && id > 0.3)
      return mix(SPINES[Math.floor(id * 97) % SPINES.length], 0xfff0c0, 0.25);
    const s = mod(u + y, 16);
    if (s === 3 || s === 4) return 0xf0ecff;
    return y < 7 ? 0xffe6a8 : 0xe8c890;
  },
};

const hull: WallSet = {
  about: 'White hull plates with an orange stripe (moon base, rockets)',
  light: 0xffffff,
  dark: 0xa49cc0,
  top(x, y, { f }) {
    const [u, v] = [mod(x, 32), mod(y, 16)];
    if (u === 31 || v === 0) return 0xa49cc0;
    if ((u === 1 || u === 29) && (v === 2 || v === 14)) return 0x8a7cc0;
    return f.pick(Math.floor(x / 32), Math.floor(y / 16), 2, 1) > 0.7 ? 0xd4cce6 : 0xe4def2;
  },
  front(x, y) {
    const u = mod(x, 32);
    if (y === 0) return 0x8a80a8;
    if (y === 3 || y === 4) return y === 3 ? C.orange : 0xd06a2c;
    if (y > 13) return 0x5a5472;
    // a round window
    const d = Math.hypot(u - 15.5, (y - 9.5) * 1.1);
    if (d < 2.6) return u + y < 25 ? 0x9ae8ff : 0x3a7ac0;
    if (d < 3.7) return 0x5a5472;
    return u === 31 ? 0x8a80a8 : 0xbdb4d4;
  },
};

export const WALLS = {
  brick,
  concrete,
  hedge,
  palisade,
  scifi,
  neonBlock,
  castle,
  iceBlock,
  bookshelf,
  serverRack,
  rock,
  sandstone,
  shopfront,
  hull,
} satisfies Record<string, WallSet>;

export type WallId = keyof typeof WALLS;
export const WALL_IDS = Object.keys(WALLS) as WallId[];
export const wallOf = (id: WallId): WallSet => WALLS[id];

export interface WallOptions {
  neon?: [Color, Color];
  frame?: number;
  seed?: number;
  /** 0: the tile, 1 …: others that join it */
  variant?: number;
}

/** Paints one block; (gx, gy): the cell, its pattern goes on from the cells next to it. */
function paintWall(set: WallSet, open: number, gx: number, gy: number, l: WallLook): Raster {
  const T = TILE;
  const out = new Raster(T, T + WALL_UP);
  const pick = (c: WallSet['light']) => (typeof c === 'function' ? c(l) : c);
  const [light, dark] = [pick(set.light), pick(set.dark)];
  // a ragged outline: how far the block stays back from its edge, by the place along it
  const back = (along: number, side: number) =>
    set.ragged ? Math.floor(l.f.value(along, 0, 4, 20 + side) * (set.ragged + 0.99)) : 0;
  const deep = open & S ? T : T + WALL_UP;
  for (let y = 0; y < T + WALL_UP; y++)
    for (let x = 0; x < T; x++) {
      const [wx, wy] = [x + gx * T, y + gy * T];
      const n = open & N ? y - back(wx, 0) : 99;
      const w = open & W ? x - back(wy, 1) : 99;
      const e = open & E ? T - 1 - x - back(wy, 2) : 99;
      if (Math.min(n, w, e) < 0) continue;
      // rounded corners for soft things
      if (set.ragged && Math.min(n + w, n + e) < 3) continue;
      if (y >= deep) {
        const v = y - deep;
        if (set.ragged && Math.min(w, e) < (v > 12 ? 1 : 0)) continue;
        let c = set.front(wx, v, l);
        if (w === 0) c = mix(c, 0xffffff, 0.14);
        if (e === 0) c = mix(c, SHADE, 0.35);
        out.px(x, y, c);
        continue;
      }
      let c = set.top(wx, wy, l);
      const s = open & S ? T - 1 - y : 99;
      if (light !== undefined && (n === 0 || w === 0)) c = light;
      else if (dark !== undefined && (e === 0 || s === 0))
        c = s === 0 && light !== undefined ? mix(dark, light, 0.5) : dark;
      else if (Math.min(n, w, e, s) === 1 && typeof set.light === 'function')
        c = mix(c, light!, 0.4);
      // inner corners: one pixel of the line goes round them
      else if (dark !== undefined && light !== undefined) {
        if (
          y === 0 &&
          ((x === 0 && open & NW && !(open & (N | W))) ||
            (x === T - 1 && open & NE && !(open & (N | E))))
        )
          c = light;
        if (
          y === T - 1 &&
          ((x === 0 && open & SW && !(open & (S | W))) ||
            (x === T - 1 && open & SE && !(open & (S | E))))
        )
          c = dark;
      }
      out.px(x, y, c);
    }
  return out;
}

const lookOf = (f: Field, o: WallOptions): WallLook => ({
  f,
  neon: o.neon ?? [C.pink, C.cyan],
  frame: mod(o.frame ?? 0, WALL_FRAMES),
});

/**
 * One block of 32 × 48 px. `open`: the neighbours that are NOT walls (N, E, S, W and the corners),
 * there its edges and – to the south – its front face show.
 */
export function wallTile(id: WallId, open: number, o: WallOptions = {}): Raster {
  const f = new Field(o.seed ?? 1, { period: TILE, variant: o.variant ?? 0 });
  return paintWall(WALLS[id], open, 0, 0, lookOf(f, o));
}

export interface WallPiece {
  id: WallId;
  /** the cell */
  cx: number;
  cy: number;
  /** where its picture lies, px */
  x: number;
  y: number;
  /** the line it stands on (sort by it) */
  foot: number;
  pic: Raster;
}

/** All blocks of a map, their patterns go on over the cells. Outside the map there are no walls. */
export function wallPieces(
  w: number,
  h: number,
  at: (x: number, y: number) => WallId | null,
  seed: number,
  o: WallOptions = {},
): WallPiece[] {
  const l = lookOf(new Field(seed), o);
  const get = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? null : at(x, y));
  const out: WallPiece[] = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const id = get(x, y);
      if (!id) continue;
      let open = 0;
      for (const [dx, dy, b] of AROUND) if (get(x + dx, y + dy) !== id) open |= b;
      out.push({
        id,
        cx: x,
        cy: y,
        x: x * TILE,
        y: y * TILE - WALL_UP,
        foot: (y + 1) * TILE,
        pic: paintWall(wallOf(id), open, x, y, l),
      });
    }
  return out;
}

/** The shadows of the blocks on the floor (light from the top left), to lay over the ground. */
export function wallShadows(
  w: number,
  h: number,
  is: (x: number, y: number) => boolean,
  { reach = 7, a = 0.36 } = {},
): Raster {
  const T = TILE;
  const out = new Raster(w * T, h * T);
  const solid = (x: number, y: number) => {
    const [i, j] = [Math.floor(x / T), Math.floor(y / T)];
    return i >= 0 && j >= 0 && i < w && j < h && is(i, j);
  };
  for (let y = 0; y < h * T; y++)
    for (let x = 0; x < w * T; x++) {
      if (solid(x, y)) continue;
      // cast to the right and down
      let d = 0;
      while (d < reach && !solid(x - d - 1, y - d - 1)) d++;
      if (d < reach) out.over(x, y, SHADE, d < reach - 2 ? a : a * 0.5);
      // dark where the wall meets the floor
      else if (solid(x, y + 1) || solid(x + 1, y)) out.over(x, y, SHADE, a * 0.6);
    }
  return out;
}
