/**
 * Smooth random landscapes from a seed: the same hills on the server and on every phone.
 * Arithmetic only (no sin), so all engines agree to the last bit.
 *
 *   const h = fractal(x, y, 16, seed) * 4;   // hills up to 4 m, about 16 m apart
 */
import { smooth } from './geom.ts';

/** Integer hash of a lattice point → 0 … 1. */
export function hash2(x: number, y: number, seed: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/**
 * Smooth value noise (0 … 1) with lattice size `cell`, arithmetic only. `wrap`: it repeats after so
 * many cells – for textures that tile.
 */
export function noise(x: number, y: number, cell: number, seed: number, wrap = 0): number {
  const gx = x / cell;
  const gy = y / cell;
  const ix = Math.floor(gx);
  const iy = Math.floor(gy);
  const fx = smooth(gx - ix);
  const fy = smooth(gy - iy);
  const on = (i: number) => (wrap ? ((i % wrap) + wrap) % wrap : i);
  const a = hash2(on(ix), on(iy), seed);
  const b = hash2(on(ix + 1), on(iy), seed);
  const c = hash2(on(ix), on(iy + 1), seed);
  const d = hash2(on(ix + 1), on(iy + 1), seed);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

/** Noise with details: `octaves` layers, each half as big and half as strong (0 … 1). */
export function fractal(x: number, y: number, cell: number, seed: number, octaves = 3): number {
  let sum = 0;
  let all = 0;
  let k = 1;
  for (let o = 0; o < octaves; o++) {
    sum += k * noise(x, y, cell * k, seed + o * 101);
    all += k;
    k /= 2;
  }
  return sum / all;
}
