/**
 * Smooth repeatable noise for landscapes and textures: the same seed gives the same hills on the
 * server, the TV and every phone.
 */

/** a whole-number hash → 0 … 1 */
export function hash2(x: number, y: number, seed = 0): number {
  let h =
    Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Value noise 0 … 1, one bump per unit. `wrap`: repeats after so many units (tiling textures). */
export function noise2(x: number, y: number, seed = 0, wrap = 0): number {
  const ix = Math.floor(x),
    iy = Math.floor(y);
  const fx = x - ix,
    fy = y - iy;
  const u = fx * fx * (3 - 2 * fx),
    v = fy * fy * (3 - 2 * fy);
  const at = (i: number, j: number) =>
    wrap ? hash2(((i % wrap) + wrap) % wrap, ((j % wrap) + wrap) % wrap, seed) : hash2(i, j, seed);
  return mix(mix(at(ix, iy), at(ix + 1, iy), u), mix(at(ix, iy + 1), at(ix + 1, iy + 1), u), v);
}

/** A few octaves of noise2 (0 … 1): big shapes with small ones on them. */
export function fbm(x: number, y: number, seed = 0, octaves = 3): number {
  let sum = 0,
    amp = 0.5,
    all = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise2(x, y, seed + i * 101);
    all += amp;
    amp *= 0.5;
    x = x * 2 + 17.3;
    y = y * 2 + 9.1;
  }
  return sum / all;
}
