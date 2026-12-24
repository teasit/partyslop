/**
 * Floors for top-down games: materials that are functions of the pixel's place, so one description
 * gives seamless 32 × 32 tiles, their variants, the transitions between any two of them – and whole
 * maps without any visible repetition:
 *
 *   const ground = paintGround(26, 14, (x, y) => (inPond(x, y) ? 'water' : 'grass'), seed);
 *   const tile = materialTile('planks', { variant: 2 });
 *   const rim = edgeTile('grass', N | E | NE, { on: 'sand' });       // for engines with a tile map
 *
 * Every material has a level (its place in MATERIALS): at a border the higher one lies on top, with
 * its own rim – ragged grass, a kerb, a plank's edge – and a shadow on the lower one. Borders run
 * along the edges of the cells (so collisions can use the cells), only corners are rounded.
 */
import {
  Field,
  Raster,
  SHADE,
  clamp,
  hash2,
  mix,
  mod,
  ramp,
  rnd,
  stamp,
  tones,
  vary,
  TAU,
  type Color,
  type Rnd,
} from './paint.ts';
import { C } from '../models/palette.ts';

/** px of a tile: 32 pixels of the avatars */
export const TILE = 32;
/** frames in the loop of lava, water and slime; a good speed is 6 per second */
export const LIQUID_FRAMES = 8;

/** What a material may look at while it paints. */
export interface Look {
  f: Field;
  /** the two accent colours of the level: neon grid, carpet, lab lines */
  neon: [Color, Color];
}

/** How a material ends where a lower one begins. */
interface Edge {
  /** how round its corners are, px (up to 14) */
  round: number;
  /** how ragged its border is, px */
  rough: number;
  /** its rim on the sunny side (left, top) and on the shady side (right, bottom) */
  light?: Color;
  dark?: Color;
  /** its front face, seen from the slanted camera: colours of the px rows below its border */
  front?: Color[];
  /** opacity of its shadow on the lower ground (default 0.3) */
  shadow?: number;
}

export interface Material {
  about: string;
  /** different tiles; 0 is the plain one */
  variants: number;
  /** share of the cells of a map with a detail, in times of the usual (default 1) */
  busy?: number;
  edge: Edge;
  /** moves (LIQUID_FRAMES frames) and lies in a hole: things float or fall in, nobody walks here */
  liquid?: { foam: Color; glow?: Color };
  /** the colour of the pixel (x, y); tiles count from their top left corner */
  shade(x: number, y: number, l: Look): Color;
  /** a tile's little things (32 × 32, transparent), inside its rim; `v` ≥ 1 */
  detail?(d: Raster, r: Rnd, v: number, l: Look): void;
}

// ------------------------------------------------------------------ colours

const GRASS = ramp(0x4c9a3a, 0.8);
const DIRT = ramp(0x8a5a38, 0.7);
const SAND = ramp(0xe6c982, 0.6);
const SNOW = [0xb4b8e2, 0xcfd4f2, 0xe4e9fb, C.snow, 0xffffff];
const ICE = [0x7ab4e6, 0x93c8f0, 0xa9d8f7, 0xc4e8fc, 0xeafaff];
const MOON = ramp(0x918aa8, 0.75);
const ALIEN = ramp(0x4a2f7e, 0.8);
const BASALT = ramp(0x43344a, 0.7);
const ASPHALT = ramp(0x45414f, 0.55);
const PAVE = ramp(0x9b96ac, 0.6);
const COBBLE = ramp(0x7d7890, 0.8);
const FLAG = ramp(0x736c86, 0.75);
const WOOD = ramp(0x9c6640, 0.7);
const METAL = ramp(0x6a6884, 0.6);
const LAB = ramp(0xbfc4da, 0.45);
const MARBLE = ramp(0xd9d2e6, 0.4);
const WATER = [0x1c5fae, 0x2374c2, 0x2f8bd8, 0x58b4ec, 0xb8ecff];
const SLIME = [0x1f7a36, 0x2f9a34, 0x4fbf38, 0x86e04a, 0xd4ff84];

const PLAIN: Edge = { round: 3, rough: 0 };

/** A slab with a sunny rim and a joint around it; (i, j) px inside it, w × h with its joint. */
function slab(
  t: readonly Color[],
  i: number,
  j: number,
  w: number,
  h: number,
  joint: Color,
): Color {
  if (i === w - 1 || j === h - 1) return joint;
  if (i === 0 || j === 0) return t[3];
  if (i === w - 2 || j === h - 2) return t[1];
  return t[2];
}

/** A crack: a crooked dark line from (x, y), lit on its lower side. */
function crack(d: Raster, r: Rnd, x: number, y: number, n: number, dark: Color, light?: Color) {
  let [dx, dy] = [r.chance(0.5) ? 1 : -1, r.chance(0.5) ? 1 : -1];
  for (let i = 0; i < n; i++) {
    if (x < 2 || y < 2 || x > 29 || y > 28) return;
    if (light !== undefined) d.px(x, y + 1, light);
    d.px(x, y, dark);
    if (r.chance(0.62)) x += dx;
    else y += dy;
    if (r.chance(0.12)) dx = -dx;
    if (r.chance(0.06)) dy = -dy;
  }
}

// ------------------------------------------------------------------ the materials

/** Liquids: a moving pattern in a hole. */
const lava: Material = {
  about: 'Lava with dark crusts that drift and glowing cracks (animated)',
  variants: 1,
  edge: PLAIN,
  liquid: { foam: 0xffe27a, glow: 0xff6a1a },
  shade(x, y, { f }) {
    // plates of crust swim on the glow: many where it is cool, few where it is hot
    const c = f.cells(x, y, 16, 1, 1.8);
    const heat = f.value(x, y, 16, 2) * 5 + f.value(x, y, 32 / 3, 5) * 5 + c.id * 3 - 4.6;
    const e =
      c.edge - heat - Math.sin((f.t + c.id) * TAU) * 0.6 + (f.value(x, y, 4, 6) - 0.5) * 2.4;
    if (e < -2.6) return 0xffe27a;
    if (e < -0.4) return 0xffb52e;
    if (e < 1.6) return C.lava;
    if (e < 2.8) return 0xe0481c;
    if (e < 4) return 0xa02a28;
    return c.dx + c.dy < -4 ? 0x6c283a : 0x4e1e32;
  },
};

const slime: Material = {
  about: 'Toxic slime: slow swirls, bubbles that grow and pop (animated)',
  variants: 3,
  edge: PLAIN,
  liquid: { foam: 0xd4ff84, glow: 0x7dff4a },
  shade(x, y, { f }) {
    const a = f.t * TAU;
    const sx = Math.sin(a + f.value(x, y, 16, 5) * 5) * 2;
    const sy = Math.cos(a + f.value(x, y, 16, 6) * 5) * 2;
    const v = f.rough(x + sx, y + sy, 16, 1);
    // the border between two tones shines
    if (Math.abs(v - 0.5) < 0.012) return SLIME[3];
    return tones(SLIME.slice(0, 3), (v - 0.22) * 1.7);
  },
  detail(d, r, v, { f }) {
    for (let k = 0; k < 1 + v; k++) {
      const [x, y] = [r.int(6, 25), r.int(6, 25)];
      const t = mod(f.t + r(), 1);
      const s = t < 0.75 ? 1 + t * 4.2 : 0;
      if (s) {
        d.disk(x, y, s, SLIME[1]);
        d.disk(x, y - 0.4, s - 0.8, SLIME[3]);
        d.px(x - s * 0.4, y - s * 0.6, 0xf4ffd8);
      } else
        for (let i = 0; i < 8; i++)
          d.px(x + Math.cos((i / 8) * TAU) * 4.5, y + Math.sin((i / 8) * TAU) * 3.6, SLIME[4]);
    }
  },
};

const water: Material = {
  about: 'Water with a net of light and sparkles (animated)',
  variants: 2,
  edge: PLAIN,
  liquid: { foam: C.foam },
  shade(x, y, { f }) {
    const c = f.cells(x, y, 32 / 3, 1, 1.9);
    const calm = f.value(x, y, 16, 3);
    const base = tones(WATER.slice(0, 3), 0.18 + calm * 0.75, x, y, 0.5);
    // the net of light: thin, only here and there
    const net = f.value(x, y, 32 / 3, 4);
    if (c.edge < 0.9 && net > 0.5) return WATER[3];
    if (c.edge < 1.7 && net > 0.62) return mix(base, WATER[3], 0.4);
    return base;
  },
  detail(d, r, _v, { f }) {
    for (let k = 0; k < 2; k++) {
      const [x, y] = [r.int(4, 27), r.int(4, 27)];
      const t = mod(f.t + r(), 1);
      if (t > 0.34) continue;
      d.px(x, y, 0xffffff);
      if (t > 0.1 && t < 0.24)
        for (const [i, j] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ])
          d.px(x + i, y + j, WATER[4]);
    }
  },
};

const ice: Material = {
  about: 'Ice: pale blue, streaks of light, cracks',
  variants: 4,
  edge: { round: 9, rough: 1.5, light: 0xf4fdff, dark: 0x6aa6de, front: [0x5a94d0, 0x4a7ebc] },
  shade(x, y, { f }) {
    // streaks run from bottom left to top right
    const s = mod(x + y + Math.round(f.value(x, y, 16, 2) * 5), 32);
    const base = tones(ICE.slice(0, 3), 0.12 + f.rough(x, y, 16, 1) * 0.8, x, y, 0.6);
    if (s < 3 || s === 5) return f.value(x, y, 8, 3) > 0.42 ? ICE[3] : base;
    return base;
  },
  detail(d, r, v) {
    if (v === 1) {
      crack(d, r, r.int(6, 12), r.int(6, 24), 16, 0x6fa8de, ICE[4]);
    } else if (v === 2) {
      const [x, y] = [r.int(10, 22), r.int(10, 22)];
      for (let k = 0; k < 4; k++) crack(d, r, x, y, 9, 0x6fa8de, ICE[4]);
    } else
      for (let k = 0; k < 4; k++) {
        const [x, y] = [r.int(4, 27), r.int(4, 27)];
        d.disk(x, y, r.int(1, 2), ICE[3]);
        d.px(x, y, ICE[4]);
      }
  },
};

const moon: Material = {
  about: 'Moon dust with craters and little stones',
  variants: 5,
  edge: { round: 12, rough: 2.5, light: MOON[4], dark: MOON[1], front: [MOON[0]] },
  shade(x, y, { f }) {
    const v = f.rough(x, y, 16, 1);
    if (f.speck(x, y, 4) > 0.985) return MOON[1];
    return tones([MOON[1], MOON[2], MOON[2], MOON[3]], v * 1.15 - 0.08, x, y, 0.7);
  },
  detail(d, r, v) {
    const crater = (x: number, y: number, s: number) => {
      d.ellipse(x, y, s + 1.4, s * 0.8 + 1.2, MOON[4]);
      d.ellipse(x - 0.6, y - 0.6, s + 0.9, s * 0.8 + 0.7, MOON[1]);
      d.ellipse(x + 0.4, y + 0.6, s, s * 0.8, mix(MOON[1], MOON[2], 0.55));
    };
    if (v === 1) crater(r.int(11, 20), r.int(11, 20), r.int(5, 7));
    else if (v === 2) {
      crater(r.int(8, 12), r.int(8, 22), 3);
      crater(r.int(20, 25), r.int(8, 22), 2);
    } else if (v === 3)
      for (let k = 0; k < 4; k++) {
        const [x, y] = [r.int(4, 26), r.int(4, 26)];
        stamp(d, x, y, ['.ab', 'bcc', '.ss'], { a: MOON[4], b: MOON[3], c: MOON[1], s: MOON[0] });
      }
    else crater(r.int(6, 24), r.int(6, 24), 1.6);
  },
};

const sand: Material = {
  about: 'Sand with wind ripples, shells and stones',
  variants: 5,
  edge: { round: 13, rough: 3, light: SAND[4], dark: SAND[1], front: [SAND[1], 0xb08a5c] },
  shade(x, y, { f }) {
    const v = f.rough(x, y, 16, 1);
    const wave = mod(y + Math.round(f.value(x, y, 16, 3) * 9 + f.value(x, y, 8, 4) * 3), 8);
    if (wave === 0 && f.value(x, y, 8, 5) > 0.5) return SAND[1];
    if (wave === 1 && f.value(x, y, 8, 5) > 0.56) return SAND[4];
    if (f.speck(x, y, 7) > 0.985) return SAND[1];
    return tones([mix(SAND[1], SAND[2], 0.6), SAND[2], SAND[2], SAND[3]], v * 1.2 - 0.1, x, y, 0.7);
  },
  detail(d, r, v) {
    const [x, y] = [r.int(5, 22), r.int(5, 22)];
    if (v === 1)
      stamp(d, x, y, ['.pwp.', 'pwpwp', 'pwpwp', '.ppp.', '..s..'], {
        p: C.coral,
        w: 0xffd8c8,
        s: SAND[1],
      });
    else if (v === 2)
      stamp(d, x, y, ['.aab.', 'aabbc', '.cccs'], {
        a: C.silver,
        b: C.steel,
        c: C.stone,
        s: SAND[0],
      });
    else if (v === 3)
      // a starfish
      stamp(
        d,
        x,
        y,
        ['...o...', '...o...', 'oooyooo', '.oyyyo.', '..ooo..', '.oo.oo.', '.o...o.'],
        {
          o: C.orange,
          y: C.yellow,
        },
      );
    else
      for (let k = 0; k < 5; k++)
        d.px(r.int(3, 28), r.int(3, 28), r.chance(0.5) ? SAND[0] : SAND[4]);
  },
};

const dirt: Material = {
  about: 'Trodden earth with pebbles',
  variants: 4,
  edge: { round: 12, rough: 3, light: DIRT[3], dark: DIRT[1], front: [DIRT[0]] },
  shade(x, y, { f }) {
    const v = f.rough(x, y, 16, 1);
    const s = f.speck(x, y, 5, 2);
    if (s > 0.965) return DIRT[1];
    if (s < 0.03) return DIRT[3];
    return tones([DIRT[1], DIRT[2], DIRT[2], DIRT[3]], v * 1.2 - 0.1, x, y, 0.8);
  },
  detail(d, r, v) {
    for (let k = 0; k < 2 + v; k++) {
      const [x, y] = [r.int(3, 26), r.int(3, 26)];
      if (v === 3 && k < 2) crack(d, r, x, y, 9, DIRT[0]);
      else
        stamp(d, x, y, r.chance(0.5) ? ['.ab', 'abc', '.ss'] : ['ab', 'cs'], {
          a: 0xc4a688,
          b: 0xa3846e,
          c: 0x7a5c50,
          s: DIRT[0],
        });
    }
  },
};

const basalt: Material = {
  about: 'Dark volcanic rock in plates, embers in some joints',
  variants: 4,
  edge: { round: 10, rough: 2, light: BASALT[4], dark: BASALT[0], front: [BASALT[0], 0x24162c] },
  shade(x, y, { f }) {
    const c = f.cells(x, y, 16, 1);
    if (c.edge < 1.2) return f.value(x, y, 16, 6) > 0.74 ? 0xb8402a : BASALT[0];
    if (c.edge < 2.6) return c.dx + c.dy < 0 ? BASALT[3] : BASALT[1];
    const v = f.rough(x, y, 8, 2) * 0.6 + c.id * 0.4;
    return tones([BASALT[1], BASALT[2], BASALT[2], mix(BASALT[2], BASALT[3], 0.6)], v, x, y, 0.5);
  },
  detail(d, r, v) {
    if (v === 1) crack(d, r, r.int(8, 22), r.int(8, 20), 14, 0xff7a2a, 0x8a2a2a);
    else
      for (let k = 0; k < 2 + v; k++)
        stamp(d, r.int(3, 26), r.int(3, 26), ['.ab', 'bcs'], {
          a: 0x8a7894,
          b: BASALT[4],
          c: BASALT[3],
          s: BASALT[0],
        });
  },
};

const alien: Material = {
  about: 'Alien ground: violet skin with veins and glowing pores',
  variants: 5,
  edge: { round: 14, rough: 3, light: 0x9a6ae0, dark: ALIEN[0], front: [0x2a1650, 0x1f0f3c] },
  shade(x, y, { f }) {
    const c = f.cells(x, y, 16, 1);
    const n = c.edge + (f.value(x, y, 4, 7) - 0.5) * 2;
    if (n < 1) return 0x2f1c58;
    if (n < 2.3) return ALIEN[1];
    const lit = (-c.dx - c.dy) / 16 + 0.42 + (f.value(x, y, 8, 2) - 0.5) * 0.35;
    return tones([ALIEN[1], ALIEN[2], ALIEN[2], ALIEN[3]], lit, x, y, 0.7);
  },
  detail(d, r, v) {
    const glow = v % 2 ? [C.teal, 0x1f8a90] : [0xff6ad8, 0x9a2f9e];
    if (v <= 2)
      for (let k = 0; k < 4; k++) {
        const [x, y] = [r.int(5, 26), r.int(5, 26)];
        const s = r.int(1, 2);
        d.disk(x + 0.5, y + 0.5, s + 1, glow[1]);
        d.disk(x + 0.5, y + 0.5, s, glow[0]);
        d.px(x, y, 0xf4fff8);
      }
    else {
      // a curled sprout
      const [x, y] = [r.int(5, 18), r.int(6, 18)];
      stamp(d, x, y, ['.ggg..', 'g...g.', 'g.g.g.', '.gg.g.', '....g.', '...hg.', '...hh.'], {
        g: glow[0],
        h: glow[1],
      });
    }
  },
};

const asphalt: Material = {
  about: 'A road: dark asphalt with patches and cracks (markings: the road decals)',
  variants: 4,
  edge: { round: 4, rough: 0.6, light: ASPHALT[3], dark: ASPHALT[1], front: [ASPHALT[0]] },
  shade(x, y, { f }) {
    const s = f.speck(x, y, 1);
    if (s > 0.94) return ASPHALT[3];
    if (s < 0.05) return ASPHALT[1];
    return f.rough(x, y, 16, 2) > 0.56 ? mix(ASPHALT[2], ASPHALT[3], 0.4) : ASPHALT[2];
  },
  detail(d, r, v) {
    if (v === 1) crack(d, r, r.int(6, 24), r.int(4, 14), 18, ASPHALT[0], ASPHALT[3]);
    else if (v === 2) {
      // a mended hole
      const [x, y, w, h] = [r.int(4, 10), r.int(4, 12), r.int(10, 16), r.int(8, 13)];
      d.rect(x, y, w, h, ASPHALT[1]);
      d.rect(x + 1, y + 1, w - 2, h - 2, mix(ASPHALT[1], ASPHALT[2], 0.5));
      for (let k = 0; k < 9; k++) d.px(x + r.int(1, w - 2), y + r.int(1, h - 2), ASPHALT[2]);
    } else for (let k = 0; k < 5; k++) d.px(r.int(3, 28), r.int(3, 28), ASPHALT[4]);
  },
};

const cobble: Material = {
  about: 'Round cobblestones, moss in some joints',
  variants: 3,
  edge: { round: 5, rough: 1, light: COBBLE[3], dark: COBBLE[0], front: [COBBLE[0], 0x33263f] },
  shade(x, y, { f }) {
    const c = f.cells(x, y, 8, 1);
    if (c.edge < 1.35) return f.value(x, y, 16, 3) > 0.62 ? 0x46603f : 0x453a56;
    const lit = -(c.dx + c.dy * 1.3) / 8 + 0.5;
    const base =
      lit > 0.86 ? COBBLE[4] : lit > 0.6 ? COBBLE[3] : lit < 0.12 ? COBBLE[1] : COBBLE[2];
    return vary(base, c.id, 0.16);
  },
  detail(d, r, v) {
    for (let k = 0; k < v * 3; k++) {
      const [x, y] = [r.int(3, 28), r.int(3, 28)];
      d.px(x, y, 0x5f8a48);
      d.px(x + 1, y, 0x4a7040);
    }
  },
};

const flagstone: Material = {
  about: 'Big old castle flagstones, worn and cracked',
  variants: 4,
  edge: { round: 2, rough: 0, light: FLAG[4], dark: FLAG[0], front: [FLAG[0], 0x2e2440] },
  shade(x, y, { f }) {
    const row = Math.floor(y / 16);
    const off = mod(row, 2) * 10;
    // slabs of 18 and 14 px in turn
    const at = mod(x + off, 32);
    const wide = at < 18;
    const col = Math.floor((x + off) / 32) * 2 + (wide ? 0 : 1);
    const i = wide ? at : at - 18;
    const c = slab(FLAG, i, mod(y, 16), wide ? 18 : 14, 16, 0x352a48);
    if (c === 0x352a48) return c;
    const worn = c === FLAG[2] && f.rough(x, y, 8, 3) > 0.66 ? mix(FLAG[2], FLAG[1], 0.5) : c;
    return vary(worn, f.pick(col, row, 2, 4), 0.14);
  },
  detail(d, r, v) {
    if (v === 1) crack(d, r, r.int(6, 24), r.int(3, 12), 11, 0x3d3152, FLAG[3]);
    else if (v === 2)
      for (let k = 0; k < 10; k++) {
        const [x, y] = [r.int(2, 28), r.chance(0.5) ? r.int(14, 17) : r.int(2, 29)];
        d.px(x, y, r.chance(0.5) ? 0x5f8a48 : 0x4a7040);
        d.px(x + 1, y, 0x4a7040);
      }
    else for (let k = 0; k < 4; k++) d.px(r.int(3, 28), r.int(3, 28), FLAG[1]);
  },
};

const grass: Material = {
  about: 'Grass with tufts, clover and flowers',
  variants: 6,
  edge: {
    round: 13,
    rough: 4,
    light: GRASS[3],
    dark: GRASS[1],
    front: [0x2c5a38, 0x5c4034],
    shadow: 0.34,
  },
  shade(x, y, { f }) {
    const v = f.rough(x, y, 16, 1);
    const base = tones(
      [mix(GRASS[1], GRASS[2], 0.45), GRASS[2], GRASS[2], mix(GRASS[2], GRASS[3], 0.6)],
      v * 1.25 - 0.12,
      x,
      y,
      0.5,
    );
    // single blades: 1 px wide, 2 px high, lit at the top
    const s = f.speck(x, y, 5, 4);
    const [i, j] = [mod(x, 4), mod(y, 4)];
    if (s > 0.72 && i === Math.floor(s * 97) % 4) {
      if (j === 1) return GRASS[3];
      if (j === 2) return GRASS[1];
    }
    return base;
  },
  detail(d, r, v) {
    const tuft = (x: number, y: number) =>
      stamp(d, x, y, ['.l..l.', 'l.l.lm', 'lmlmmd', '.dmdd.'], {
        l: GRASS[4],
        m: GRASS[3],
        d: GRASS[0],
      });
    if (v === 1) for (let k = 0; k < 3; k++) tuft(r.int(2, 23), r.int(2, 26));
    else if (v === 2 || v === 3) {
      const petals = v === 2 ? C.white : r.pick([C.yellow, 0xff8ac0, 0xb48aff]);
      for (let k = 0; k < 4; k++)
        stamp(d, r.int(2, 26), r.int(2, 26), ['.p.', 'pcp', '.p.', '.d.'], {
          p: petals,
          c: petals === C.yellow ? C.orange : C.yellow,
          d: GRASS[0],
        });
    } else if (v === 4) {
      const [x, y] = [r.int(4, 14), r.int(4, 14)];
      for (let k = 0; k < 6; k++)
        stamp(d, x + r.int(0, 10), y + r.int(0, 10), ['.a.', 'aba', '.d.'], {
          a: GRASS[3],
          b: GRASS[1],
          d: GRASS[0],
        });
    } else {
      tuft(r.int(2, 23), r.int(2, 26));
      stamp(d, r.int(4, 24), r.int(4, 24), ['.ab.', 'abbc', '.ccd'], {
        a: C.silver,
        b: C.steel,
        c: C.stone,
        d: GRASS[0],
      });
    }
  },
};

const snow: Material = {
  about: 'Snow with soft drifts and sparkles',
  variants: 4,
  edge: {
    round: 14,
    rough: 3,
    light: 0xffffff,
    dark: SNOW[1],
    front: [SNOW[0], 0x8f94cc],
    shadow: 0.26,
  },
  shade(x, y, { f }) {
    const v = f.rough(x, y, 16, 1);
    // a drift: its shadow lies where the hill falls
    const fall = v - f.rough(x - 2, y - 2, 16, 1);
    if (fall < -0.075) return SNOW[1];
    if (f.speck(x, y, 3) > 0.993) return 0xffffff;
    return tones([SNOW[2], SNOW[2], SNOW[3], SNOW[3]], v, x, y, 0.5);
  },
  detail(d, r, v) {
    if (v === 1)
      for (let k = 0; k < 3; k++) {
        const [x, y] = [r.int(4, 27), r.int(4, 27)];
        d.px(x, y, 0xffffff);
        for (const [i, j] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ])
          d.px(x + i, y + j, SNOW[0]);
      }
    else if (v === 2) {
      const [x, y] = [r.int(6, 18), r.int(6, 20)];
      d.ellipse(x + 5, y + 3, 6, 3, SNOW[1]);
      d.ellipse(x + 4.5, y + 2.4, 5.4, 2.6, 0xffffff);
    } else
      stamp(d, r.int(5, 22), r.int(5, 22), ['..g', 'g.g', 'ggd', '.d.'], {
        g: 0x5a8a5a,
        d: 0x3f6a50,
      });
  },
};

const pavement: Material = {
  about: 'Pavement slabs with a kerb',
  variants: 4,
  edge: {
    round: 3,
    rough: 0,
    light: 0xd8d2e4,
    dark: 0xc4bed4,
    front: [0x6e6884, 0x5a5472, 0x494260],
  },
  shade(x, y, { f }) {
    const c = slab(PAVE, mod(x, 16), mod(y, 16), 16, 16, 0x6c6680);
    if (c === 0x6c6680) return c;
    const s = f.speck(x, y, 3);
    const v = f.pick(Math.floor(x / 16), Math.floor(y / 16), 2, 2);
    return vary(s > 0.965 ? PAVE[1] : c === PAVE[1] ? mix(PAVE[1], PAVE[2], 0.5) : c, v, 0.09);
  },
  detail(d, r, v) {
    if (v === 1) crack(d, r, r.int(4, 14), r.int(3, 12), 12, 0x615a76, PAVE[3]);
    else if (v === 2) {
      // chewing gum and a weed in the joint
      d.disk(r.int(4, 12), r.int(4, 12), 1.4, PAVE[1]);
      stamp(d, 14, r.int(4, 24), ['g.g', '.gd', '.d.'], { g: 0x6fae48, d: 0x3f7a34 });
    } else for (let k = 0; k < 4; k++) d.px(r.int(2, 28), r.int(2, 28), PAVE[1]);
  },
};

const chess: Material = {
  about: 'A chess floor, 16 px squares',
  variants: 2,
  busy: 0.3,
  edge: { round: 2, rough: 0, light: C.gold, dark: 0x8a6420, front: [0x4a3240, 0x33203a] },
  shade(x, y, { f }) {
    const [i, j] = [Math.floor(x / 16), Math.floor(y / 16)];
    const [u, v] = [mod(x, 16), mod(y, 16)];
    const white = mod(i + j, 2) === 0;
    const t = white ? [0xb8accc, 0xe0d6ee, 0xf6f0ff] : [0x261a3a, 0x382850, 0x523e70];
    if (u === 0 || v === 0) return t[2];
    if (u === 15 || v === 15) return t[0];
    // a reflection across each square
    const s = u + v;
    if (s > 9 && s < 13 && u > 1 && v > 1) return mix(t[1], t[2], 0.5);
    return vary(t[1], f.pick(i, j, 2, 1), 0.05);
  },
  detail(d, r) {
    crack(d, r, r.int(6, 12), r.int(4, 10), 10, 0x5a4a78);
  },
};

const marble: Material = {
  about: 'Polished marble slabs with veins',
  variants: 4,
  edge: { round: 2, rough: 0, light: 0xffffff, dark: 0xa79cc0, front: [0x857aa2, 0x6a5e8a] },
  shade(x, y, { f }) {
    const [i, j] = [Math.floor(x / 16), Math.floor(y / 16)];
    const dark = mod(i + j, 2) === 1;
    const [u, v] = [mod(x, 16), mod(y, 16)];
    if (u === 15 || v === 15) return 0xa79cc0;
    const base = dark ? 0xc3b8d8 : 0xe3dcee;
    if (u === 0 || v === 0) return mix(base, 0xffffff, 0.45);
    // veins: the contour lines of a rough hill; every slab was cut from another place
    const o = i * 5 + j * 11;
    const n = f.value(x + (f.period ? 0 : o), y, 16, 2) * 0.6 + f.value(x, y, 8, 3) * 0.4;
    const e = Math.abs(n - 0.5);
    if (e < 0.011 && f.pick(i, j, 2, 5) > 0.45) return mix(base, 0x6f5f96, 0.3);
    if (e < 0.022) return mix(base, 0x8a7cc0, 0.12);
    return u + v > 18 && u + v < 21 ? mix(base, 0xffffff, 0.3) : base;
  },
  detail(d, r, v) {
    if (v === 1) {
      // an inlaid diamond
      for (let y = -6; y <= 6; y++)
        for (let x = -6; x <= 6; x++) {
          const e = Math.abs(x) + Math.abs(y);
          if (e <= 6)
            d.px(
              15 + x,
              15 + y,
              e === 6 ? 0x8a6420 : e === 5 ? C.gold : e > 2 ? 0x5b4a8c : 0x7a68b0,
            );
        }
    } else if (v === 2) crack(d, r, r.int(4, 14), r.int(3, 14), 13, 0x9c90b8);
    else d.px(r.int(4, 26), r.int(4, 26), 0xffffff);
  },
};

const lab: Material = {
  about: 'Clean lab tiles, drains and hatches with a light',
  variants: 4,
  busy: 0.6,
  edge: { round: 2, rough: 0, light: 0xf4f6ff, dark: 0x7c84a8, front: [0x5a6088, 0x454a70] },
  shade(x, y, { f }) {
    const c = slab(
      [LAB[0], mix(LAB[1], LAB[2], 0.4), LAB[2], LAB[4], LAB[4]],
      mod(x, 16),
      mod(y, 16),
      16,
      16,
      0x8f95b4,
    );
    if (c === 0x8f95b4) return c;
    return vary(c, f.pick(Math.floor(x / 16), Math.floor(y / 16), 2, 2), 0.06);
  },
  detail(d, r, v, { neon }) {
    if (v === 1) {
      // a drain
      d.rect(5, 5, 7, 7, 0x5a6088);
      for (let k = 6; k < 12; k += 2) d.rect(6, k, 5, 1, 0x2a2c4a);
    } else if (v === 2) {
      // an inspection hatch with a lamp
      d.rect(3, 3, 25, 25, 0x7c84a8);
      d.rect(4, 4, 23, 23, 0xb2b8d2);
      d.rect(4, 4, 23, 1, 0xe4e8f8);
      for (const [x, y] of [
        [6, 6],
        [24, 6],
        [6, 24],
        [24, 24],
      ])
        d.px(x, y, 0x5a6088);
      d.rect(12, 14, 7, 3, 0x4a5078);
      d.rect(13, 15, 5, 1, neon[0]);
    } else for (let k = 0; k < 3; k++) d.px(r.int(2, 28), r.int(2, 28), LAB[4]);
  },
};

const metal: Material = {
  about: 'Bolted metal plates with a tread pattern, hatches and vents',
  variants: 6,
  edge: { round: 2, rough: 0, light: METAL[4], dark: METAL[0], front: [0x35304e, 0x272040] },
  shade(x, y, { f }) {
    const [u, v] = [mod(x, 32), mod(y, 32)];
    const p = f.pick(Math.floor(x / 32), Math.floor(y / 32), 1, 1);
    const c = slab([METAL[0], METAL[1], METAL[2], METAL[3], METAL[4]], u, v, 32, 32, 0x2f2946);
    if (c !== METAL[2]) return c;
    // bolts
    const [bu, bv] = [Math.min(u, 30 - u), Math.min(v, 30 - v)];
    if ((bu === 3 || bu === 4) && (bv === 3 || bv === 4))
      return bu === 3 && bv === 3 && u < 16 && v < 16 ? METAL[4] : METAL[0];
    // the tread: short strokes, crosswise
    if (bu > 6 && bv > 6) {
      const [a, b] = [mod(u, 8), mod(v, 8)];
      if (a === b && a > 0 && a < 4) return METAL[3];
      if (a - 4 === 3 - b && a > 4) return METAL[3];
      if (a === b - 1 && a > 0 && a < 4) return METAL[1];
    }
    return vary(METAL[2], p, 0.06);
  },
  detail(d, r, v, { neon }) {
    const plate = (c: Color) => d.rect(6, 6, 19, 19, c);
    if (v === 1) {
      // a vent
      plate(METAL[0]);
      for (let y = 8; y < 24; y += 3) {
        d.rect(8, y, 15, 1, METAL[3]);
        d.rect(8, y + 1, 15, 1, 0x1f1836);
      }
    } else if (v === 2) {
      // smooth, scratched
      plate(METAL[2]);
      for (let k = 0; k < 4; k++) {
        const [x, y, n] = [r.int(7, 18), r.int(8, 22), r.int(2, 6)];
        for (let i = 0; i < n; i++) d.px(x + i, y - Math.floor(i / 2), k % 2 ? METAL[1] : METAL[4]);
      }
    } else if (v === 3) {
      // a hatch with hazard stripes
      for (let y = 5; y < 26; y++)
        for (let x = 5; x < 26; x++) {
          const rim = Math.min(x - 5, y - 5, 25 - x, 25 - y);
          if (rim < 3) d.px(x, y, mod(x + y, 6) < 3 ? 0xd8a838 : 0x2a2038);
        }
      d.rect(8, 8, 15, 15, METAL[1]);
      d.rect(9, 9, 13, 13, METAL[2]);
      d.rect(13, 15, 5, 2, METAL[0]);
    } else if (v === 4) {
      // a glowing line
      d.rect(4, 14, 23, 3, 0x1f1836);
      d.rect(5, 15, 21, 1, neon[0]);
      for (let x = 7; x < 25; x += 6) d.px(x, 15, 0xffffff);
    } else {
      plate(METAL[2]);
      d.rect(6, 15, 19, 1, METAL[1]);
      d.rect(6, 16, 19, 1, METAL[3]);
    }
  },
};

const planks: Material = {
  about: 'Wooden boards',
  variants: 4,
  edge: { round: 1, rough: 0, light: WOOD[4], dark: WOOD[1], front: [WOOD[1], WOOD[0], 0x36203a] },
  shade(x, y, { f }) {
    const row = Math.floor(y / 8);
    const v = mod(y, 8);
    // boards 32 px long, every row starts elsewhere
    const off = [0, 19, 9, 26][mod(row, 4)];
    const u = mod(x + off, 32);
    // (a board that leaves the tile comes in again on the other side)
    const board = Math.floor((x + off) / 32);
    const id = f.pick(f.period ? mod(board, f.period / 32) : board, row, f.period / 8, 1);
    if (v === 7) return 0x4a2a38;
    if (u === 0) return WOOD[0];
    let c = v === 0 ? WOOD[3] : v === 6 ? WOOD[1] : WOOD[2];
    if (c === WOOD[2]) {
      // grain: long thin lines
      const g = f.value(Math.floor(x / 5) * 5, y * 4 + 3, 4, 3);
      if (g > 0.74) c = WOOD[1];
      else if (g < 0.2) c = WOOD[3];
    }
    if ((u === 2 || u === 30) && (v === 2 || v === 4)) c = WOOD[0];
    return vary(c, id, 0.16);
  },
  detail(d, r, v) {
    if (v === 1) {
      // a knot
      const [x, y] = [r.int(6, 24), r.int(0, 3) * 8 + 3];
      d.ellipse(x, y, 3, 2, WOOD[1]);
      d.ellipse(x, y, 1.6, 1, WOOD[0]);
    } else if (v === 2) {
      const y = r.int(0, 3) * 8;
      const x = r.int(3, 12);
      for (let i = 0; i < 12; i++) d.px(x + i, y + 3 + (i > 5 ? 1 : 0), WOOD[0]);
    } else {
      // a board that was replaced
      const y = r.int(0, 3) * 8;
      const x = r.int(2, 10);
      d.rect(x, y, 18, 7, WOOD[3]);
      d.rect(x, y, 18, 1, WOOD[4]);
      d.rect(x, y + 6, 18, 1, WOOD[2]);
      for (const i of [1, 16]) d.px(x + i, y + 3, WOOD[0]);
    }
  },
};

const neonGrid: Material = {
  about: 'A dark floor with a glowing grid in the neon colours of the level',
  variants: 4,
  edge: { round: 1, rough: 0, front: [0x120828, 0x0b0420] },
  shade(x, y, { f, neon }) {
    const [u, v] = [mod(x, 32), mod(y, 32)];
    const d = Math.min(u, v, 32 - u, 32 - v);
    const [a, b] = [mod(x, 16), mod(y, 16)];
    const p = f.pick(Math.floor(x / 16), Math.floor(y / 16), 2, 1);
    const base = p > 0.7 ? 0x1d1338 : 0x180f30;
    // where two lines cross, it is brightest
    if (u === 0 || v === 0) {
      const far = Math.min(Math.max(u, v), 32 - Math.max(u, v));
      return mix(neon[0], far < 3 ? 0xffffff : base, far < 3 ? 0.35 : 0.18);
    }
    if (d === 1) return mix(base, neon[0], 0.34);
    if (d === 2) return mix(base, neon[0], 0.15);
    if (a === 0 || b === 0) return mix(base, neon[1], 0.2);
    return base;
  },
  detail(d, r, v, { neon }) {
    const c = neon[v % 2];
    if (v === 1 || v === 2) {
      // a lit square
      const [x, y] = [r.int(0, 1) * 16, r.int(0, 1) * 16];
      for (let j = 3; j < 14; j++)
        for (let i = 3; i < 14; i++) {
          const rim = Math.min(i - 3, j - 3, 13 - i, 13 - j);
          d.px(x + i, y + j, mix(0x180f30, c, rim === 0 ? 0.62 : rim === 1 ? 0.3 : 0.2));
        }
    } else
      for (const [x, y] of [
        [8, 8],
        [24, 8],
        [8, 24],
        [24, 24],
      ])
        stamp(d, x - 1, y - 1, ['.c.', 'cwc', '.c.'], { c: mix(0x180f30, c, 0.5), w: c });
  },
};

const carpet: Material = {
  about: 'The carpet of an arcade: neon squiggles, triangles and stars on dark violet',
  variants: 7,
  busy: 2.3,
  edge: { round: 2, rough: 0, light: C.gold, dark: 0x8a6420, front: [0x1a0d2e], shadow: 0.24 },
  shade(x, y, { f }) {
    const s = f.speck(x, y, 1);
    const weave = mod(x + y, 2) ? 0x21163f : 0x251945;
    return s > 0.975 ? 0x4b3a86 : weave;
  },
  detail(d, r, v, { neon }) {
    const all = [neon[0], neon[1], C.yellow, C.violet];
    const color = (k: number) => mix(all[(v + k) % 4], 0x21163f, 0.22);
    const [x, y] = [r.int(3, 9), r.int(3, 9)];
    if (v === 1 || v === 4) {
      // a squiggle
      const c = color(0);
      for (let i = 0; i < 20; i++) {
        const j = Math.round(Math.sin(i * 0.75) * 3.4);
        d.rect(x + (v === 1 ? i : 12 + j), y + (v === 1 ? 12 + j : i), 2, 2, c);
      }
      d.disk(x + 5, y + 3, 1.5, color(1));
    } else if (v === 2 || v === 5) {
      // a triangle and a ring
      const c = color(1);
      const s = 10;
      for (let j = 0; j < s; j++) {
        const w = v === 2 ? j : s - 1 - j;
        d.px(x + s - w, y + j, c);
        d.px(x + s + w, y + j, c);
        if (j === (v === 2 ? s - 1 : 0)) d.rect(x + 1, y + j, s * 2 - 1, 1, c);
      }
      d.disk(x + 18, y + 16, 3.5, color(2));
      d.disk(x + 18, y + 16, 2, 0x21163f);
    } else if (v === 3) {
      // a star
      stamp(
        d,
        x + 2,
        y + 2,
        [
          '....c....',
          '....c....',
          '...ccc...',
          'ccccccccc',
          '.ccwwwcc.',
          '..cwwwc..',
          '..ccccc..',
          '.ccc.ccc.',
          '.c.....c.',
        ],
        { c: color(2), w: mix(color(2), 0xffffff, 0.4) },
      );
      for (const [i, j] of [
        [20, 2],
        [15, 17],
        [2, 18],
      ])
        d.rect(x + i, y + j, 2, 2, color(3));
    } else {
      // a zigzag
      const c = color(3);
      for (let i = 0; i < 21; i++) {
        const j = Math.abs(mod(i, 8) - 4);
        d.rect(x + i, y + 10 + j, 1, 2, c);
      }
      d.disk(x + 18, y + 3, 2, color(0));
      d.disk(x + 4, y + 19, 1.5, color(2));
    }
  },
};

/** All floors, from the lowest to the highest: the later one lies on the earlier one. */
export const MATERIALS = {
  lava,
  slime,
  water,
  ice,
  moon,
  sand,
  dirt,
  basalt,
  alien,
  asphalt,
  cobble,
  flagstone,
  grass,
  snow,
  pavement,
  chess,
  marble,
  lab,
  metal,
  planks,
  neonGrid,
  carpet,
} satisfies Record<string, Material>;

export type MaterialId = keyof typeof MATERIALS;
export const MATERIAL_IDS = Object.keys(MATERIALS) as MaterialId[];
const LIST: Material[] = Object.values(MATERIALS);
const LEVEL = new Map(MATERIAL_IDS.map((id, i) => [id, i]));
export const materialOf = (id: MaterialId): Material => MATERIALS[id];
export const isLiquid = (id: MaterialId) => !!materialOf(id).liquid;

// ------------------------------------------------------------------ painting

/** how far a rim looks around, px */
const REACH = 6;
/** nothing here (tiles for a tile map: what is below shows) */
const NONE = -1;

export interface GroundOptions {
  /** 0 … LIQUID_FRAMES − 1 */
  frame?: number;
  /** the two accent colours */
  neon?: [Color, Color];
  /**
   * liquids stay open (only their foam and the shadow of the bank are painted): lay the moving
   * `materialTile`s below and animate only those
   */
  holes?: boolean;
  /** share of the cells with a detail (0 … 1, default 0.45) */
  detail?: number;
}
const NEON: [Color, Color] = [C.pink, C.cyan];

/** The core: the cells (i0, j0) … of a map of levels, as pixels. */
function paintCells(
  level: (i: number, j: number) => number,
  i0: number,
  j0: number,
  w: number,
  h: number,
  l: Look,
  variant: (i: number, j: number, level: number) => [v: number, seed: number],
  holes: boolean,
): Raster {
  const T = TILE;
  const out = new Raster(w * T, h * T);
  const [mw, mh] = [w * T + 2 * REACH, h * T + 2 * REACH];
  const lay = new Int8Array(mw * mh);
  const mixed = new Uint8Array((w + 2) * (h + 2));
  // rims must agree between the variants of a tile: they use the plain noise
  const rim = new Field(l.f.seed + 5, { period: l.f.period });
  // 1. which material each pixel shows
  for (let cj = -1; cj <= h; cj++)
    for (let ci = -1; ci <= w; ci++) {
      const [i, j] = [i0 + ci, j0 + cj];
      const near: number[] = [];
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) near.push(level(i + a, j + b));
      const here = [...new Set(near)].sort((a, b) => b - a);
      mixed[(cj + 1) * (w + 2) + ci + 1] = here.length > 1 ? 1 : 0;
      const [x0, y0] = [Math.max(ci * T, -REACH), Math.max(cj * T, -REACH)];
      const [x1, y1] = [Math.min(ci * T + T, w * T + REACH), Math.min(cj * T + T, h * T + REACH)];
      for (let y = y0; y < y1; y++)
        for (let x = x0; x < x1; x++) {
          let top = here[here.length - 1];
          for (let k = 0; k < here.length - 1; k++) {
            const m = LIST[here[k]];
            const { round: r, rough } = m.edge;
            // the share of a square around the pixel that the material (or a higher one) fills
            const [u, v] = [x - ci * T + 0.5, y - cj * T + 0.5];
            const wx = [Math.max(0, r - u) / (2 * r), 0, Math.max(0, u + r - T) / (2 * r)];
            const wy = [Math.max(0, r - v) / (2 * r), 0, Math.max(0, v + r - T) / (2 * r)];
            wx[1] = 1 - wx[0] - wx[2];
            wy[1] = 1 - wy[0] - wy[2];
            let share = 0;
            let own = 0;
            for (let q = 0; q < 9; q++) {
              const part = wx[q % 3] * wy[Math.floor(q / 3)];
              if (near[q] >= here[k]) share += part;
              if (near[q] === here[k]) own += part;
            }
            // between a higher and a lower one it has no business
            if (own < 0.06) continue;
            if (rough) {
              const [gx, gy] = [x + i0 * T, y + j0 * T];
              share +=
                ((rim.value(gx, gy, 8, 11) * 0.5 + rim.value(gx, gy, 4, 12) * 0.5 - 0.5) * rough) /
                r;
            }
            if (share > 0.5) {
              top = here[k];
              break;
            }
          }
          lay[(y + REACH) * mw + x + REACH] = top;
        }
    }
  // 2. the colours, the little things of each cell, and the rims
  const at = (x: number, y: number) => lay[(y + REACH) * mw + x + REACH];
  for (let cj = 0; cj < h; cj++)
    for (let ci = 0; ci < w; ci++) {
      const [i, j] = [i0 + ci, j0 + cj];
      const own = level(i, j);
      const m = own === NONE ? null : LIST[own];
      let things: Raster | null = null;
      if (m?.detail) {
        const [v, seed] = variant(i, j, own);
        if (v) m.detail((things = new Raster(T, T)), rnd(seed), v, l);
      }
      const rims = mixed[(cj + 1) * (w + 2) + ci + 1];
      for (let v = 0; v < T; v++)
        for (let u = 0; u < T; u++) {
          const [x, y] = [ci * T + u, cj * T + v];
          const k = at(x, y);
          const mat = k === NONE ? null : LIST[k];
          if (mat && !(holes && mat.liquid)) {
            const thing = k === own && things ? things.get(u, v) : -1;
            out.px(x, y, thing >= 0 ? thing : mat.shade(x + i0 * T, y + j0 * T, l));
          }
          if (rims) paintRim(out, x, y, k, at);
        }
    }
  return out;
}

/** The rim at a pixel of material `k`: its own light and dark line, or what a higher one casts. */
function paintRim(
  out: Raster,
  x: number,
  y: number,
  k: number,
  at: (x: number, y: number) => number,
) {
  const mat = k === NONE ? null : LIST[k];
  // the bank above: its front face, then its shadow
  for (let d = 1; d <= 5; d++) {
    const up = at(x, y - d);
    if (up <= k) continue;
    const e = LIST[up].edge;
    const front = e.front ?? [];
    if (d <= front.length) {
      const glow = mat?.liquid?.glow;
      out.over(
        x,
        y,
        glow === undefined ? front[d - 1] : mix(front[d - 1], glow, d / (front.length + 1)),
      );
      return;
    }
    if (d <= front.length + 2)
      out.over(x, y, SHADE, (e.shadow ?? 0.3) * (d === front.length + 1 ? 1 : 0.6));
    break;
  }
  if (at(x - 1, y) > k) out.over(x, y, SHADE, (LIST[at(x - 1, y)].edge.shadow ?? 0.3) * 0.7);
  if (mat?.liquid) {
    // foam along the bank, a gap, a thinner second line
    let near = 9;
    for (let d = 1; d <= 4 && near > 8; d++)
      if (at(x, y + d) > k || at(x - d, y) > k || at(x + d, y) > k || at(x, y - d) > k) near = d;
    const top = [1, 2, 3, 4].find((d) => at(x, y - d) > k);
    const line = top ? 9 : near;
    if (line === 1) out.over(x, y, mat.liquid.foam, 0.85);
    else if (line === 3 && hash2(x >> 1, y >> 1, 3) > 0.35) out.over(x, y, mat.liquid.foam, 0.35);
    return;
  }
  if (!mat) return;
  const e = mat.edge;
  // a glowing liquid lights its bank
  for (let d = 1; d <= 5; d++) {
    const n = [at(x, y + d), at(x + d, y), at(x - d, y), at(x, y - d)].find(
      (q) => q !== NONE && q < k && LIST[q].liquid?.glow,
    );
    if (n === undefined) continue;
    out.over(x, y, LIST[n].liquid!.glow!, [0, 0.75, 0.5, 0.34, 0.2, 0.1][d]);
    return;
  }
  if (e.light !== undefined && (at(x - 1, y) < k || at(x, y - 1) < k)) out.px(x, y, e.light);
  else if (e.dark !== undefined && (at(x + 1, y) < k || at(x, y + 1) < k)) out.px(x, y, e.dark);
}

const lookOf = (f: Field, o: GroundOptions): Look => ({ f, neon: o.neon ?? NEON });
const time = (o: GroundOptions) => mod(o.frame ?? 0, LIQUID_FRAMES) / LIQUID_FRAMES;

/**
 * The floor of a map of `w` × `h` cells as one picture (32 px per cell). `at` names the material of
 * a cell and is also asked for the cells around the map: answer what should go on there (default:
 * return the same as inside).
 */
export function paintGround(
  w: number,
  h: number,
  at: (x: number, y: number) => MaterialId,
  seed: number,
  o: GroundOptions = {},
): Raster {
  const share = o.detail ?? 0.45;
  const cells = new Map<number, number>();
  const level = (i: number, j: number) => {
    const key = (j + 8) * 4096 + i + 8;
    let v = cells.get(key);
    if (v === undefined) cells.set(key, (v = LEVEL.get(at(i, j))!));
    return v;
  };
  return paintCells(
    level,
    0,
    0,
    w,
    h,
    lookOf(new Field(seed, { t: time(o) }), o),
    (i, j, k) => {
      const n = LIST[k].variants - 1;
      const plain = LIST[k].liquid ? 0.3 : clamp(1 - share * (LIST[k].busy ?? 1), 0, 0.99);
      const q = hash2(i, j, seed + 3);
      return [
        q < plain || !n ? 0 : 1 + (Math.floor(((q - plain) / (1 - plain)) * n) % n),
        Math.floor(q * 1e9),
      ];
    },
    !!o.holes,
  );
}

export interface TileOptions extends GroundOptions {
  /** 0 … variants − 1; 0 is the plain tile */
  variant?: number;
  /** cells per side of the repeating picture (default 1); 2 looks calmer on big liquids */
  size?: number;
  seed?: number;
}

/** One seamless tile: it joins itself and every other variant of the same seed. */
export function materialTile(id: MaterialId, o: TileOptions = {}): Raster {
  const size = o.size ?? 1;
  const v = o.variant ?? 0;
  const seed = o.seed ?? 1;
  const k = LEVEL.get(id)!;
  return paintCells(
    () => k,
    0,
    0,
    size,
    size,
    lookOf(new Field(seed, { period: size * TILE, variant: v, t: time(o) }), o),
    (i, j) => {
      const n = LIST[k].variants - 1;
      if (size === 1) return [v, seed * 97 + v * 13];
      const q = hash2(i, j, seed + v * 31 + 3);
      return [n && q > 0.5 ? 1 + (Math.floor(q * 97) % n) : 0, Math.floor(q * 1e9)];
    },
    false,
  );
}

/** Bits of the neighbours (`edgeTile`, `wallTile`). */
export const N = 1;
export const E = 2;
export const S = 4;
export const W = 8;
export const NE = 16;
export const SE = 32;
export const SW = 64;
export const NW = 128;
/** the offsets that belong to the bits, in their order */
export const AROUND: readonly [dx: number, dy: number, bit: number][] = [
  [0, -1, N],
  [1, 0, E],
  [0, 1, S],
  [-1, 0, W],
  [1, -1, NE],
  [1, 1, SE],
  [-1, 1, SW],
  [-1, -1, NW],
];

/** The bits of the neighbours for which `is` is true. */
export function bitsAround(x: number, y: number, is: (x: number, y: number) => boolean): number {
  let bits = 0;
  for (const [dx, dy, b] of AROUND) if (is(x + dx, y + dy)) bits |= b;
  return bits;
}

export interface EdgeOptions extends TileOptions {
  /** the lower material below (default: none, those pixels stay transparent) */
  on?: MaterialId;
  /** false: the cell itself is not of this material, only the neighbours reach into it */
  self?: boolean;
}

/**
 * A tile with the border of a material, for engines that keep a tile map: `around` are the
 * neighbours that have the same (or a higher) material. Draw the lower tile first, then this one –
 * also with `self: false` on the lower cells next to the material: its corners reach into them.
 */
export function edgeTile(id: MaterialId, around: number, o: EdgeOptions = {}): Raster {
  const v = o.variant ?? 0;
  const seed = o.seed ?? 1;
  const k = LEVEL.get(id)!;
  const low = o.on ? LEVEL.get(o.on)! : NONE;
  const near = new Map(AROUND.map(([dx, dy, b]) => [dy * 3 + dx, around & b ? k : low]));
  near.set(0, o.self === false ? low : k);
  return paintCells(
    (i, j) => near.get(j * 3 + i) ?? low,
    0,
    0,
    1,
    1,
    lookOf(new Field(seed, { period: TILE, variant: v, t: time(o) }), o),
    () => [v, seed * 97 + v * 13],
    false,
  );
}
