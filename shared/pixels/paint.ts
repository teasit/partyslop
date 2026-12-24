/**
 * What the pixel-art kit paints with: colour ramps, dithering, little pictures written as text and
 * noise that repeats (tiles) or never does (whole maps).
 */
import { Raster, type Color } from '../raster.ts';

export { Raster, rnd, hashSeed, tint, type Color, type Rnd } from '../raster.ts';

/** the shadow of everything: purple-dark, never black */
export const SHADE: Color = 0x1a0d2e;
export const TAU = Math.PI * 2;
export const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
/** the remainder, never negative */
export const mod = (a: number, n: number) => ((a % n) + n) % n;
/** 0 below `a`, 1 above `b`, soft in between */
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export const mix = (a: Color, b: Color, k: number): Color => {
  const ch = (s: number) => {
    const p = (a >> s) & 255;
    return Math.round(p + (((b >> s) & 255) - p) * k) << s;
  };
  return ch(16) | ch(8) | ch(0);
};

/**
 * Five tones of a colour, dark to light: shadows lean to purple, lights to warm yellow – what makes
 * flat pixels look painted. `k`: how strong the steps are.
 */
export function ramp(c: Color, k = 1): [Color, Color, Color, Color, Color] {
  return [
    mix(c, SHADE, 0.42 * k),
    mix(c, 0x2a1650, 0.2 * k),
    c,
    mix(c, 0xfff2c0, 0.16 * k),
    mix(c, 0xfffbe8, 0.36 * k),
  ];
}

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
/** A 4 × 4 threshold (0 … 1): `v > bayer(x, y)` spreads a soft value over pixels. */
export const bayer = (x: number, y: number) => (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16;

/** One of the tones by a soft value 0 … 1, its borders spread by `dither` (in tones). */
export function tones(list: readonly Color[], v: number, x = 0, y = 0, dither = 0): Color {
  const i = Math.floor(v * list.length + (dither ? (bayer(x, y) - 0.5) * dither : 0));
  return list[clamp(i, 0, list.length - 1)];
}

/** The same colour a little darker (`v` near 0) or lighter (near 1): stones, boards, slabs. */
export const vary = (c: Color, v: number, k = 0.1): Color =>
  v < 0.5 ? mix(c, SHADE, (0.5 - v) * 2 * k) : mix(c, 0xfff6e0, (v - 0.5) * 2 * k);

/** A little picture as rows of characters; `.` and blanks stay as they are. */
export function stamp(
  r: Raster,
  x: number,
  y: number,
  rows: string[],
  colors: Record<string, Color>,
  { flip = false, a = 1 }: { flip?: boolean; a?: number } = {},
) {
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      const c = colors[row[i]];
      if (c !== undefined) r.over(x + (flip ? row.length - 1 - i : i), y + j, c, a);
    }
  });
}

/** `src`, `k` times as big (crisp pixels). */
export function enlarge(src: { w: number; h: number; data: Uint8ClampedArray }, k: number): Raster {
  const out = new Raster(src.w * k, src.h * k);
  const from = new Uint32Array(src.data.buffer, src.data.byteOffset, src.w * src.h);
  const to = new Uint32Array(out.data.buffer);
  for (let y = 0; y < out.h; y++)
    for (let x = 0; x < out.w; x++)
      to[y * out.w + x] = from[Math.floor(y / k) * src.w + Math.floor(x / k)];
  return out;
}

/** `src` turned by quarter turns clockwise. */
export function quarter(src: Raster, turns: number): Raster {
  let r = src;
  for (let t = 0; t < ((turns % 4) + 4) % 4; t++) {
    const n = new Raster(r.h, r.w);
    const from = new Uint32Array(r.data.buffer);
    const to = new Uint32Array(n.data.buffer);
    for (let y = 0; y < r.h; y++)
      for (let x = 0; x < r.w; x++) to[x * n.w + (r.h - 1 - y)] = from[y * r.w + x];
    r = n;
  }
  return r;
}

/** Whole numbers → 0 … 1, the same everywhere. */
export function hash(x: number, y: number, seed: number): number {
  let h =
    Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** The nearest stone of a cell pattern. */
export interface Cell {
  /** px to its middle, and how much further the next one is (0: on the joint between both) */
  d: number;
  edge: number;
  /** from its middle to here */
  dx: number;
  dy: number;
  /** its own random number */
  id: number;
}

/**
 * Noise over the plane, in pixels. With a `period` (px) it repeats, so a tile painted with it joins
 * itself; `variant` changes only the inside of such a tile, its rim stays: all variants join each
 * other. Period 0 never repeats (a whole map in one go). `t` (0 … 1) is the time in a loop.
 */
export class Field {
  seed: number;
  period: number;
  variant: number;
  t: number;

  constructor(seed: number, { period = 0, variant = 0, t = 0 } = {}) {
    this.seed = seed;
    this.period = period;
    this.variant = variant;
    this.t = t;
  }

  /** the number of a lattice point; the pattern repeats after `n` of them */
  private at(i: number, j: number, n: number, seed: number) {
    if (n) {
      i = ((i % n) + n) % n;
      j = ((j % n) + n) % n;
    }
    return hash(i, j, seed);
  }

  private smoothAt(x: number, y: number, cell: number, seed: number) {
    const n = this.period ? Math.round(this.period / cell) : 0;
    const [u, v] = [(x + 0.5) / cell, (y + 0.5) / cell];
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const [fx, fy] = [smooth(0, 1, u - i), smooth(0, 1, v - j)];
    const a = this.at(i, j, n, seed);
    const b = this.at(i + 1, j, n, seed);
    const c = this.at(i, j + 1, n, seed);
    const d = this.at(i + 1, j + 1, n, seed);
    return a + (b - a) * fx + (c - a + (a - b - c + d) * fx) * fy;
  }

  /** Soft hills, 0 … 1, `cell` px from one to the next (a divisor of the period). */
  value(x: number, y: number, cell: number, salt = 0): number {
    const base = this.smoothAt(x, y, cell, this.seed + salt * 101);
    if (!this.variant || !this.period) return base;
    const [px, py] = [x, y].map((v) => ((v % this.period) + this.period) % this.period);
    const rim = Math.min(px, py, this.period - 1 - px, this.period - 1 - py);
    const k = smooth(3, 10, rim);
    if (!k) return base;
    return (
      base + (this.smoothAt(x, y, cell, this.seed + salt * 101 + this.variant * 7919) - base) * k
    );
  }

  /** Two layers of `value`: big shapes with a ragged edge. */
  rough(x: number, y: number, cell: number, salt = 0): number {
    return this.value(x, y, cell, salt) * 0.68 + this.value(x, y, cell / 2, salt + 1) * 0.32;
  }

  /** One random number per pixel (or per `cell` px block). */
  speck(x: number, y: number, salt = 0, cell = 1): number {
    const n = this.period ? Math.round(this.period / cell) : 0;
    return this.at(Math.floor(x / cell), Math.floor(y / cell), n, this.seed + salt * 101 + 17);
  }

  /** A random number for a stone, plank or slab with the lattice place (i, j), `n` per period. */
  pick(i: number, j: number, n: number, salt = 0): number {
    return this.at(i, j, this.period ? n : 0, this.seed + salt * 101 + 31);
  }

  /** Stones `size` px wide; `drift` lets their middles go round in circles over the loop (px). */
  cells(x: number, y: number, size: number, salt = 0, drift = 0): Cell {
    const n = this.period ? Math.round(this.period / size) : 0;
    const s = this.seed + salt * 101;
    const [ci, cj] = [Math.floor(x / size), Math.floor(y / size)];
    const best: Cell = { d: Infinity, edge: 0, dx: 0, dy: 0, id: 0 };
    let second = Infinity;
    for (let j = cj - 1; j <= cj + 1; j++)
      for (let i = ci - 1; i <= ci + 1; i++) {
        const a = this.at(i, j, n, s);
        const b = this.at(i, j, n, s + 1);
        const turn = drift ? (this.t + a) * TAU : 0;
        const dx = x + 0.5 - (i + 0.2 + a * 0.6) * size - Math.cos(turn) * drift;
        const dy = y + 0.5 - (j + 0.2 + b * 0.6) * size - Math.sin(turn) * drift;
        const d = Math.hypot(dx, dy);
        if (d < best.d) {
          second = best.d;
          Object.assign(best, { d, dx, dy, id: this.at(i, j, n, s + 2) });
        } else if (d < second) second = d;
      }
    best.edge = second - best.d;
    return best;
  }
}
