/**
 * What fills the pools of side-view games: water, dark water, sea, swamp, lava, acid, plasma, syrup. A fluid is
 * painted into any mask (`paintFluid`: a lake between two hills) or as a strip that repeats sideways
 * (`fluidStrip`: the sea along the whole bottom). Both are a loop of `FLUID_FRAMES` pictures; every
 * pattern repeats after `FLUID_TILE` px, so pieces painted apart fit together.
 */
import { C } from '../models/palette.ts';
import { Raster, hash2, mix, wrap, type Color } from './paint.ts';

export interface Fluid {
  id: string;
  title: string;
  /** the line on top, and the row under it */
  crest: readonly [Color, Color];
  /** the inside, from the surface down */
  body: readonly [Color, Color, Color];
  /** glints, bubbles */
  shine: Color;
  /** how much hides what is in it (0 … 1) */
  alpha: number;
  /** height of the waves, px */
  wave: number;
  /** slow swirls instead of glints (thick fluids) */
  swirl?: boolean;
  /** bubbles rising, one in so many places (0 … 1) */
  bubbles?: number;
  /** what swims on top: foam, lily pads, crusts of rock */
  float?: 'foam' | 'pads' | 'crust';
  /** light above the surface */
  glow?: Color;
}

export const FLUID_TILE = 64;
export const FLUID_FRAMES = 16;
/** pictures a second at the usual pace */
export const FLUID_FPS = 8;
/** px a wave, a pad or the glow can stand above the calm surface */
export const FLUID_OVER = 4;

const LIST: Fluid[] = [
  {
    id: 'water',
    title: 'Water',
    crest: [0xe4fbff, 0x8adcf8],
    body: [0x4ab4f0, 0x2f8ee0, 0x2a6cc4],
    shine: 0xa8ecff,
    alpha: 0.82,
    wave: 1,
  },
  {
    id: 'nightwater',
    title: 'Dark water',
    crest: [0xb0dcff, 0x5a94dc],
    body: [0x3866bc, 0x2a4c9c, 0x203880],
    shine: 0x8ac4ff,
    alpha: 0.82,
    wave: 1,
  },
  {
    id: 'sea',
    title: 'Sea',
    crest: [0xffffff, 0x9af0ec],
    body: [0x2fc4cc, 0x2094bc, 0x1f68a4],
    shine: 0x9af8ee,
    alpha: 0.86,
    wave: 2,
    float: 'foam',
  },
  {
    id: 'swamp',
    title: 'Swamp',
    crest: [0xb8d86a, 0x7aa850],
    body: [0x5a8448, 0x446a48, 0x325044],
    shine: 0x9cc45c,
    alpha: 0.94,
    wave: 0.5,
    bubbles: 0.35,
    float: 'pads',
  },
  {
    id: 'lava',
    title: 'Lava',
    crest: [0xfff0a0, 0xffc040],
    body: [0xff8a24, 0xf05a1e, 0xc23424],
    shine: 0xffd860,
    alpha: 1,
    wave: 1,
    swirl: true,
    bubbles: 0.4,
    float: 'crust',
    glow: 0xff7a1a,
  },
  {
    id: 'acid',
    title: 'Acid',
    crest: [0xf4ffb0, 0xb8f84a],
    body: [0x84dc30, 0x54b034, 0x34843c],
    shine: 0xe0ff84,
    alpha: 0.9,
    wave: 1,
    bubbles: 0.8,
    glow: 0x9af040,
  },
  {
    id: 'plasma',
    title: 'Plasma',
    crest: [0xffffff, 0xff9af0],
    body: [0xe04ad0, 0x9a38d0, 0x5c2cb0],
    shine: 0x8af8ff,
    alpha: 0.88,
    wave: 2,
    swirl: true,
    bubbles: 0.3,
    glow: C.pink,
  },
  {
    id: 'syrup',
    title: 'Syrup',
    crest: [0xffe0f0, 0xffa0cc],
    body: [0xff6cac, 0xe84a90, 0xc03478],
    shine: 0xffc4e0,
    alpha: 1,
    wave: 1,
    swirl: true,
    bubbles: 0.25,
  },
];

/** The fluids by their id. */
export const FLUIDS: Record<string, Fluid> = Object.fromEntries(LIST.map((f) => [f.id, f]));

const TAU = Math.PI * 2;
const { floor } = Math;
/** a whole number of turns per tile and per loop: seamless both ways */
const turn = (x: number, t: number, nx: number, nt: number, p = 0) =>
  Math.sin(TAU * ((x / FLUID_TILE) * nx + t * nt + p));

/** How far the surface at x is above (+) or below (−) its calm height, px. For things that float. */
export function fluidLift(f: Fluid, x: number, t: number): number {
  return Math.round((turn(x, t, 2, -1) * 0.65 + turn(x, t, 3, 1, 0.3) * 0.5) * f.wave);
}

type Px = [c: Color, a: number] | null;

/** The pixel at x, `d` px below the calm surface; t: part of the loop, 0 … 1. */
function pixel(f: Fluid, x: number, d: number, t: number, seed: number): Px {
  const u = wrap(x, FLUID_TILE);
  const lift = fluidLift(f, x, t);
  const e = d + lift;

  // what floats on it moves with the wave under its middle
  if (f.float === 'pads') {
    for (let i = 0; i < 2; i++) {
      const c = 14 + i * 32 + floor(hash2(i, 1, seed) * 8);
      const q = d + fluidLift(f, c, t);
      const w = 4 + (i % 2);
      if (Math.abs(u - c) <= w && (q === 0 || q === -1) && !(q === -1 && Math.abs(u - c) === w))
        return [q === -1 ? 0x8ae060 : 0x3f8a3c, 1];
      if (i === 0 && u >= c - 1 && u <= c + 1 && q <= -2 && q >= -3 - (u === c ? 1 : 0))
        return [q === -2 ? 0xff86b8 : 0xffd0e4, 1];
    }
  }
  if (f.float === 'crust') {
    for (let i = 0; i < 3; i++) {
      const c = 9 + i * 21 + floor(hash2(i, 2, seed) * 7);
      const w = 4 + floor(hash2(i, 3, seed) * 5);
      const q = d + fluidLift(f, c, t);
      const over = Math.abs(u - c);
      if (over <= w && q >= -1 && q <= 2 - (over > w - 2 ? 1 : 0) && !(q === -1 && over > w - 2))
        return [q === -1 ? 0x8a6460 : q === 0 ? 0x5a4048 : 0x3c2a34, 1];
    }
  }
  if (e < 0) return f.glow !== undefined && e >= -2 ? [f.glow, e === -1 ? 0.35 : 0.16] : null;
  if (e < 1) return [f.crest[0], 1];
  if (e < 2) return [f.crest[1], Math.max(f.alpha, 0.95)];
  if (
    f.float === 'foam' &&
    e < 4 &&
    turn(x, t, 5, 1, 0.1) + turn(x, t, 2, -1) > 1.1 - (4 - e) * 0.3
  )
    return [f.crest[0], 0.95];

  // bubbles rise in columns and burst at the top
  if (f.bubbles) {
    const col = floor(u / 16);
    const life = hash2(col, 5, seed);
    if (life < f.bubbles) {
      const p = wrap(t + hash2(col, 6, seed), 1);
      const by = Math.round(30 * (1 - p));
      const bx = col * 16 + 5 + floor(hash2(col, 7, seed) * 6) + (floor(p * 6) % 2);
      const r = life < f.bubbles * 0.5 ? 2 : 1;
      const [ox, oy] = [Math.abs(u - bx), Math.abs(e - by - 2)];
      if (ox <= r && oy <= r && !(r === 2 && ox + oy === 4) && (r === 1 || ox + oy >= 2))
        return [u - bx < 0 && e - by - 2 < 0 ? f.crest[0] : f.shine, 1];
    }
  }

  // bands get darker further down, their edges sway
  const sway = turn(x, t, 1, 1, 0.2) * 1.6 + turn(x, t, 3, -1, 0.6) * 1.1;
  const band = e + sway < 9 ? 0 : e + sway < 24 ? 1 : 2;
  const base = f.body[band];
  if (f.swirl) {
    const s =
      turn(x + turn(d * 1.7, t, 2, 0) * 5, t, 2, 1, d / 23) +
      turn(x, t, 3, -1, d / 15 + 0.4) * 0.8 +
      Math.sin(d / 5 + seed) * 0.4;
    if (s > 1.35) return [mix(base, f.shine, 0.6), f.alpha];
    if (s > 0.95) return [mix(base, f.shine, 0.25), f.alpha];
    if (s < -1.2) return [mix(base, f.body[2], 0.55), f.alpha];
    return [base, f.alpha];
  }
  // glints: short dashes that grow and go
  const row = floor(e / 5);
  const cell = floor(wrap(u + row * 9, FLUID_TILE) / 16);
  if (row > 0 && e % 5 === 2 && hash2(cell, row, seed + 8) < 0.62 - row * 0.07) {
    const p = wrap(t + hash2(cell, row, seed + 9), 1);
    const len = p < 0.5 ? Math.round(Math.sin(p * TAU) * 4) : 0;
    const mid = 5 + floor(hash2(cell, row, seed + 10) * 6);
    if (Math.abs((wrap(u + row * 9, FLUID_TILE) % 16) - mid) < len)
      return [mix(base, f.shine, band === 0 ? 0.7 : 0.4), f.alpha];
  }
  return [base, f.alpha];
}

function set(r: Raster, x: number, y: number, p: Px) {
  if (!p) return;
  r.px(x, y, p[0]);
  r.data[(y * r.w + x) * 4 + 3] = Math.round(p[1] * 255);
}

export interface FluidOptions {
  /** picture of the loop (0 … FLUID_FRAMES − 1) */
  frame?: number;
  seed?: number;
  /** where the mask's left edge is in the world, px */
  at?: number;
}

/**
 * Fills a mask (non-zero = fluid, row by row) with a fluid. Waves need a little air: the top
 * `FLUID_OVER` rows above the mask's surface may be painted too, `solid` keeps them off the ground.
 */
export function paintFluid(
  mask: ArrayLike<number>,
  w: number,
  h: number,
  f: Fluid,
  { frame = 0, seed = 1, at = 0 }: FluidOptions = {},
  solid?: ArrayLike<number>,
): Raster {
  const out = new Raster(w, h);
  const t = wrap(frame, FLUID_FRAMES) / FLUID_FRAMES;
  for (let x = 0; x < w; x++) {
    let top = -1;
    for (let y = 0; y < h; y++) {
      if (!mask[y * w + x]) {
        top = -1;
        continue;
      }
      if (top < 0) {
        top = y;
        // under a ceiling there is no surface, at the picture's edge it is above
        if (y > 0 && !solid?.[(y - 1) * w + x])
          for (let o = 1; o <= FLUID_OVER && y - o >= 0; o++) {
            if (solid?.[(y - o) * w + x]) break;
            set(out, x, y - o, pixel(f, x + at, -o, t, seed));
          }
        else top = y - 6;
      }
      set(out, x, y, pixel(f, x + at, y - top, t, seed));
    }
  }
  return out;
}

/**
 * The whole loop as strips that repeat sideways: `h` px deep, with `FLUID_OVER` rows of air on top
 * (the calm surface is in row `FLUID_OVER`).
 */
export function fluidStrip(f: Fluid, h: number, seed = 1): Raster[] {
  return Array.from({ length: FLUID_FRAMES }, (_, frame) => {
    const r = new Raster(FLUID_TILE, h + FLUID_OVER);
    for (let y = 0; y < r.h; y++)
      for (let x = 0; x < r.w; x++)
        set(r, x, y, pixel(f, x, y - FLUID_OVER, frame / FLUID_FRAMES, seed));
    return r;
  });
}
