/**
 * The picture of a landscape: which tile lies where (sand at the shore, grass on top, rock on the
 * slopes, paths), with dithered borders. Plain pixels, so 2D maps can use it too.
 */
import { C } from '../models/palette.ts';
import { fractal, hash2 } from '../kit/noise.ts';
import { pathDistance, type HeightFn, type IslandShape } from './terrain.ts';
import { bayer, lerpColor, tileAt, tilePixels, type Pixels, type TileKind } from './tiles.ts';

/** What an island is made of. */
export interface IslandLook {
  beach: TileKind;
  top: TileKind;
  cliff: TileKind;
  path: TileKind;
  /** the sea floor */
  floor?: TileKind;
}

export const ISLAND_LOOKS = {
  tropic: { beach: 'sand', top: 'grass', cliff: 'rock', path: 'dirt' },
  meadow: { beach: 'dirt', top: 'meadow', cliff: 'rock', path: 'dirt' },
  desert: { beach: 'sand', top: 'sand', cliff: 'mars', path: 'dirt' },
  winter: { beach: 'snow', top: 'snow', cliff: 'rock', path: 'dirt' },
  volcano: { beach: 'basalt', top: 'basalt', cliff: 'rock', path: 'dirt' },
  waste: { beach: 'dirt', top: 'dirt', cliff: 'basalt', path: 'slabs' },
  moon: { beach: 'moon', top: 'moon', cliff: 'rock', path: 'deck' },
  mars: { beach: 'mars', top: 'mars', cliff: 'basalt', path: 'deck' },
  candy: { beach: 'snow', top: 'candy', cliff: 'planks', path: 'planks' },
} satisfies Record<string, IslandLook>;

export type IslandLookName = keyof typeof ISLAND_LOOKS;

export interface Path {
  points: [number, number][];
  /** m, default 1.6 */
  width?: number;
}

/** Paints a square of ±half metres into size × size pixels; `pick` names the tile at a place. */
export function paintLand(
  half: number,
  size: number,
  pick: (
    x: number,
    z: number,
    i: number,
    j: number,
  ) => { tile: TileKind; tint?: number; k?: number },
  seed = 1,
): Pixels {
  const data = new Uint8ClampedArray(size * size * 4);
  const step = (half * 2) / size;
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const x = -half + (i + 0.5) * step,
        z = -half + (j + 0.5) * step;
      const p = pick(x, z, i, j);
      let c = tileAt(tilePixels(p.tile, seed), x, z);
      if (p.tint !== undefined) c = lerpColor(c, p.tint, p.k ?? 0.5);
      const o = (j * size + i) * 4;
      data[o] = c >> 16;
      data[o + 1] = (c >> 8) & 255;
      data[o + 2] = c & 255;
      data[o + 3] = 255;
    }
  return { size, data };
}

/** An island from above: sea floor, wet sand, beach, top, cliffs and paths. */
export function paintIsland(
  isle: IslandShape,
  look: IslandLook,
  {
    half,
    size = 512,
    paths = [],
    height = isle.height,
    seed = 1,
  }: {
    half: number;
    size?: number;
    paths?: Path[];
    /** the ground, if it was changed (levelled) */
    height?: HeightFn;
    seed?: number;
  },
): Pixels {
  // the heights once per pixel, the slope from the neighbours
  const n1 = size + 1,
    e = (half * 2) / size;
  const hs = new Float32Array(n1 * n1);
  for (let j = 0; j < n1; j++)
    for (let i = 0; i < n1; i++)
      hs[j * n1 + i] = height(-half + (i + 0.5) * e, -half + (j + 0.5) * e);
  return paintLand(
    half,
    size,
    (x, z, i, j) => {
      const d = bayer(i, j);
      const h = hs[j * n1 + i];
      if (h < 0.02) {
        // darker and bluer the deeper it is
        const k = Math.min(0.75, Math.round((0.3 - h * 0.28 + d * 0.12) * 6) / 6);
        return { tile: look.floor ?? look.beach, tint: 0x2a5a78, k: Math.max(0, k) };
      }
      const n = fractal(x / 3.2, z / 3.2, 1, seed + 21, 2) - 0.5;
      const slope = Math.hypot(hs[j * n1 + i + 1] - h, hs[(j + 1) * n1 + i] - h) / e;
      // how far behind the end of the beach (negative: still on it)
      const turf = isle.inland(x, z) - isle.beach + n * 0.2;
      if (turf > -0.06 && slope > 0.62 + n * 0.3 + d * 0.12) return { tile: look.cliff };
      for (const p of paths) {
        const q = pathDistance(p.points, x, z) - (p.width ?? 1.6) / 2 + n * 0.8;
        if (q < d * 0.25) return { tile: look.path };
        // its worn edge
        if (q < 0.25 + d * 0.3)
          return { tile: turf < 0 ? look.beach : look.top, tint: C.ink, k: 0.2 };
      }
      if (turf + d * 0.012 < 0) {
        // wet at the waterline
        const wet = h < 0.16 + n * 0.12 + d * 0.05;
        return { tile: look.beach, tint: C.woodDark, k: wet ? 0.22 : 0 };
      }
      // the turf's shadow on the sand
      if (turf + d * 0.012 < 0.014) return { tile: look.top, tint: C.ink, k: 0.24 };
      const patch = Math.round((fractal(x / 9, z / 9, 1, seed + 5, 2) + d * 0.1) * 5) / 5;
      return { tile: look.top, tint: C.ink, k: Math.max(0, (patch - 0.5) * 0.4) };
    },
    seed,
  );
}

/** a plain of one tile with big soft patches: the tint of a place (0.8 … 1.1) */
export const landTint = (x: number, z: number, seed = 1) =>
  0.86 + 0.2 * fractal(x / 21, z / 21, 1, seed + 13, 2) + 0.03 * hash2(x, z, seed);
