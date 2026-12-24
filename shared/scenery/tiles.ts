/**
 * Ground tiles as pixels: seamless 64 × 64 textures in the kit's colours (4 × 4 m at 16 px per
 * metre), painted by code. 3D grounds use them through client/js/common/3d/ground.ts; a 2D game can
 * put the same pixels into an ImageData.
 *
 *   const { size, data } = tilePixels('grass');      // RGBA
 */
import { C } from '../models/palette.ts';
import { rng } from '../rng.ts';
import { hash2, noise } from '../kit/noise.ts';

export const TILE = 64;
/** pixels per metre */
export const TILE_SCALE = 16;
/** how many metres a tile covers */
export const TILE_M = TILE / TILE_SCALE;

export interface Pixels {
  size: number;
  /** RGBA, row by row */
  data: Uint8ClampedArray<ArrayBuffer>;
}

/** a 4 × 4 ordered dither (−0.5 … 0.5): the pixel look between two tones */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export const bayer = (x: number, y: number) => (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16 - 0.5;

export const lerpColor = (a: number, b: number, t: number) => {
  const at = (s: number) => {
    const p = (a >> s) & 255,
      q = (b >> s) & 255;
    return Math.round(p + (q - p) * t) << s;
  };
  return at(16) | at(8) | at(0);
};
const dark = (c: number, k: number) => lerpColor(c, C.ink, k);
const light = (c: number, k: number) => lerpColor(c, 0xffffff, k);

/** A canvas of numbers whose edges wrap around. */
class Art {
  size = TILE;
  px = new Uint32Array(TILE * TILE);
  rnd: () => number;
  seed: number;

  constructor(seed: number) {
    this.seed = seed;
    this.rnd = rng(seed);
  }

  set(x: number, y: number, c: number) {
    this.px[(y & (TILE - 1)) * TILE + (x & (TILE - 1))] = c;
  }

  rect(x: number, y: number, w: number, h: number, c: number) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c);
  }

  /** Clouds of a few tones, dithered where they meet; `cell`: how big the patches are (px). */
  patches(tones: number[], cell = 16, seed = this.seed) {
    const wrap = TILE / cell;
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const n =
          0.65 * noise(x / cell, y / cell, 1, seed, wrap) +
          0.35 * noise((x / cell) * 2, (y / cell) * 2, 1, seed + 1, wrap * 2);
        const v = (n - 0.2) / 0.6 + bayer(x, y) / tones.length;
        const i = Math.floor(v * tones.length);
        this.set(x, y, tones[Math.max(0, Math.min(tones.length - 1, i))]);
      }
  }

  /** `n` things at random places. */
  scatter(n: number, put: (x: number, y: number, r: () => number) => void) {
    for (let i = 0; i < n; i++)
      put(Math.floor(this.rnd() * TILE), Math.floor(this.rnd() * TILE), this.rnd);
  }

  pixels(): Pixels {
    const data = new Uint8ClampedArray(TILE * TILE * 4);
    this.px.forEach((c, i) => {
      data[i * 4] = c >> 16;
      data[i * 4 + 1] = (c >> 8) & 255;
      data[i * 4 + 2] = c & 255;
      data[i * 4 + 3] = 255;
    });
    return { size: TILE, data };
  }
}

const pebble = (a: Art, x: number, y: number, w: number, c: number) => {
  a.rect(x, y, w, w > 2 ? 2 : 1, c);
  a.rect(x, y - 1, w > 1 ? w - 1 : 1, 1, light(c, 0.3));
};

const grass = (a: Art, base: number) => {
  a.patches([dark(base, 0.16), dark(base, 0.07), base, light(base, 0.1)]);
  a.scatter(70, (x, y, r) => {
    const c = r() < 0.6 ? light(base, 0.22) : dark(base, 0.24);
    a.set(x, y, c);
    a.set(x + 1, y - 1, c);
    if (r() < 0.5) a.set(x - 1, y - 1, c);
  });
};

/** cracks that wander over the tile */
const cracks = (a: Art, n: number, len: number, c: number) =>
  a.scatter(n, (x, y, r) => {
    let d = r() * 6.3;
    for (let i = 0; i < len; i++) {
      a.set(Math.round(x + Math.cos(d) * i), Math.round(y + Math.sin(d) * i), c);
      d += (r() - 0.5) * 0.25;
    }
  });

const PAINT = {
  grass: (a: Art) => grass(a, C.grass),
  /** grass with flowers */
  meadow(a: Art) {
    grass(a, C.grass);
    a.scatter(16, (x, y, r) => {
      const c = [C.white, C.yellow, C.pink, C.white][Math.floor(r() * 4)];
      a.set(x - 1, y, c);
      a.set(x + 1, y, c);
      a.set(x, y - 1, c);
      a.set(x, y + 1, c);
      a.set(x, y, c === C.yellow ? C.orange : C.yellow);
    });
  },
  /** grass under fallen leaves */
  autumn(a: Art) {
    grass(a, 0x8a9c38);
    a.scatter(44, (x, y, r) => {
      const c = [C.orange, C.red, C.yellow, C.rust, 0xe0702a][Math.floor(r() * 5)];
      a.rect(x, y, 3, 2, c);
      a.set(x + 1, y - 1, light(c, 0.2));
      a.set(x + (r() < 0.5 ? 3 : -1), y + 1, dark(c, 0.3));
    });
  },
  sand(a: Art) {
    a.patches([dark(C.sand, 0.07), C.sand, C.sand, light(C.sand, 0.3)]);
    a.scatter(40, (x, y, r) =>
      a.rect(x, y, 3 + Math.floor(r() * 5), 1, dark(C.sand, r() < 0.5 ? 0.1 : 0.15)),
    );
    a.scatter(7, (x, y, r) => pebble(a, x, y, 1 + Math.floor(r() * 2), dark(C.sand, 0.3)));
  },
  snow(a: Art) {
    a.patches([lerpColor(C.snow, C.ice, 0.75), lerpColor(C.snow, C.ice, 0.35), C.snow, 0xffffff]);
    a.scatter(26, (x, y) => a.set(x, y, 0xffffff));
    a.scatter(12, (x, y) => a.rect(x, y, 3, 1, lerpColor(C.snow, C.blue, 0.22)));
  },
  moon(a: Art) {
    a.patches([dark(C.moon, 0.16), dark(C.moon, 0.08), C.moon, light(C.moon, 0.12)]);
    a.scatter(9, (x, y, r) => {
      const q = 1.5 + r() * 2.6;
      for (let j = -5; j <= 5; j++)
        for (let i = -5; i <= 5; i++) {
          const d = Math.hypot(i, j);
          if (d < q) a.set(x + i, y + j, dark(C.moon, j < 0 ? 0.36 : 0.22));
          else if (d < q + 1.1) a.set(x + i, y + j, j > 0 ? light(C.moon, 0.35) : C.moon);
        }
    });
    a.scatter(24, (x, y) => a.set(x, y, dark(C.moon, 0.3)));
  },
  mars(a: Art) {
    a.patches([dark(C.mars, 0.18), dark(C.mars, 0.08), C.mars, lerpColor(C.mars, C.orange, 0.35)]);
    a.scatter(26, (x, y, r) => a.rect(x, y, 3 + Math.floor(r() * 5), 1, dark(C.mars, 0.2)));
    a.scatter(12, (x, y, r) => pebble(a, x, y, 1 + Math.floor(r() * 3), dark(C.mars, 0.34)));
  },
  dirt(a: Art) {
    a.patches([dark(C.dirt, 0.2), dark(C.dirt, 0.08), C.dirt, light(C.dirt, 0.1)]);
    a.scatter(26, (x, y, r) => pebble(a, x, y, 1 + Math.floor(r() * 3), light(C.dirt, 0.24)));
    a.scatter(30, (x, y) => a.set(x, y, dark(C.dirt, 0.34)));
  },
  /** bare rock: cliffs, caves */
  rock(a: Art) {
    a.patches([dark(C.stone, 0.32), dark(C.stone, 0.18), dark(C.stone, 0.06), C.stone], 16);
    cracks(a, 7, 12, dark(C.stone, 0.45));
    a.scatter(18, (x, y) => a.rect(x, y, 3, 1, light(C.stone, 0.2)));
  },
  /** cooled lava */
  basalt(a: Art) {
    const c = 0x4a3040;
    a.patches([dark(c, 0.45), dark(c, 0.25), c, light(c, 0.08)], 16);
    cracks(a, 6, 14, dark(c, 0.7));
    a.scatter(5, (x, y) => a.rect(x, y, 2, 1, C.rust));
  },
  asphalt(a: Art) {
    a.patches([dark(C.asphalt, 0.16), C.asphalt, C.asphalt, light(C.asphalt, 0.05)]);
    a.scatter(110, (x, y, r) =>
      a.set(x, y, r() < 0.5 ? light(C.asphalt, 0.15) : dark(C.asphalt, 0.4)),
    );
    cracks(a, 2, 16, dark(C.asphalt, 0.5));
  },
  /** pavement: slabs of a metre */
  slabs(a: Art) {
    for (let j = 0; j < 4; j++)
      for (let i = 0; i < 4; i++) {
        const c = dark(C.concrete, 0.04 + 0.12 * hash2(i, j, a.seed));
        a.rect(i * 16, j * 16, 16, 16, c);
        a.rect(i * 16, j * 16, 16, 1, light(c, 0.16));
        a.rect(i * 16, j * 16, 1, 16, light(c, 0.1));
        a.rect(i * 16, j * 16 + 15, 16, 1, dark(c, 0.42));
        a.rect(i * 16 + 15, j * 16, 1, 16, dark(c, 0.42));
      }
    a.scatter(40, (x, y) => a.set(x, y, dark(C.concrete, 0.24)));
    cracks(a, 2, 9, dark(C.concrete, 0.4));
  },
  cobble(a: Art) {
    a.rect(0, 0, TILE, TILE, dark(C.slate, 0.45));
    for (let j = 0; j < 8; j++)
      for (let i = 0; i < 8; i++) {
        const c = lerpColor(C.slate, C.stone, 0.2 + 0.7 * hash2(i, j, a.seed));
        const x = i * 8 + (j % 2) * 4;
        a.rect(x + 1, j * 8, 6, 7, c);
        a.rect(x, j * 8 + 1, 8, 5, c);
        a.rect(x + 1, j * 8, 5, 1, light(c, 0.22));
        a.rect(x + 1, j * 8 + 6, 6, 1, dark(c, 0.25));
        a.rect(x + 7, j * 8, 1, 7, dark(C.slate, 0.45));
      }
  },
  /** wooden boards of half a metre along x */
  planks(a: Art) {
    for (let j = 0; j < 8; j++) {
      const from = Math.floor(hash2(j, 1, a.seed) * TILE);
      for (let half = 0; half < 2; half++) {
        const c = lerpColor(C.wood, C.woodLight, hash2(j, 2 + half, a.seed) * 0.75);
        const x = from + half * 32;
        a.rect(x, j * 8, 32, 8, c);
        a.rect(x, j * 8, 32, 1, light(c, 0.16));
        a.rect(x, j * 8 + 7, 32, 1, C.woodDark);
        for (let g = 0; g < 4; g++)
          a.rect(
            x + 3 + Math.floor(a.rnd() * 18),
            j * 8 + 2 + Math.floor(a.rnd() * 4),
            4 + Math.floor(a.rnd() * 8),
            1,
            dark(c, 0.14),
          );
        a.rect(x, j * 8, 1, 8, C.woodDark);
        a.set(x + 2, j * 8 + 2, dark(c, 0.5));
        a.set(x + 2, j * 8 + 5, dark(c, 0.5));
      }
    }
  },
  /** black and white tiles of a metre */
  checker(a: Art) {
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const on = ((x >> 4) + (y >> 4)) & 1;
        const c = on ? C.white : C.purple;
        const edge = !(x & 15) || !(y & 15);
        a.set(x, y, edge ? (on ? dark(c, 0.16) : dark(c, 0.4)) : c);
      }
    a.scatter(12, (x, y) => {
      if (((x >> 4) + (y >> 4)) & 1) a.rect(x, y, 2, 1, light(C.silver, 0.3));
    });
  },
  /** metal plates with rivets: decks of ships and space stations */
  deck(a: Art) {
    for (let j = 0; j < 2; j++)
      for (let i = 0; i < 2; i++) {
        const c = lerpColor(C.slate, C.stone, 0.15 + 0.35 * hash2(i, j, a.seed));
        const [x, y] = [i * 32, j * 32];
        a.rect(x, y, 32, 32, c);
        a.rect(x, y, 32, 1, light(c, 0.22));
        a.rect(x, y, 1, 32, light(c, 0.16));
        a.rect(x, y + 31, 32, 1, dark(c, 0.55));
        a.rect(x + 31, y, 1, 32, dark(c, 0.55));
        for (const [u, v] of [
          [3, 3],
          [27, 3],
          [3, 27],
          [27, 27],
        ]) {
          a.rect(x + u, y + v, 2, 2, light(c, 0.3));
          a.set(x + u + 1, y + v + 1, dark(c, 0.4));
        }
        if ((i + j) % 2)
          for (let k = 0; k < 5; k++) a.rect(x + 8, y + 9 + k * 3, 16, 1, dark(c, 0.4));
      }
  },
  /** icing with sprinkles */
  candy(a: Art) {
    const c = 0xff9cc8;
    a.patches([dark(c, 0.07), c, c, light(c, 0.22)]);
    a.scatter(46, (x, y, r) => {
      const s = [C.white, C.yellow, C.teal, C.violet, C.pink][Math.floor(r() * 5)];
      if (r() < 0.5) a.rect(x, y, 3, 1, s);
      else a.rect(x, y, 1, 3, s);
    });
  },
  /** calm blue with ripples: flowing water as a texture */
  water(a: Art) {
    a.rect(0, 0, TILE, TILE, 0x2f86b8);
    const r = rng(a.seed + 6);
    for (let i = 0; i < 70; i++) {
      const x = Math.floor(r() * 64),
        y = Math.floor(r() * 64),
        w = 3 + Math.floor(r() * 7);
      a.rect(x, y, w, 1, r() < 0.5 ? 0x4aa6d4 : 0x2a77a6);
    }
    for (let i = 0; i < 14; i++) {
      const x = Math.floor(r() * 62);
      a.rect(x, Math.floor(r() * 64), 2, 1, 0xa8e0f4);
    }
  },
} satisfies Record<string, (a: Art) => void>;

export type TileKind = keyof typeof PAINT;
export const TILE_KINDS = Object.keys(PAINT) as TileKind[];

const cache = new Map<string, Pixels>();

/**
 * A seamless ground tile (painted once, then shared: don't write into it). `tint` gives it another
 * colour and keeps its drawing: orange grass, blue sand.
 */
export function tilePixels(kind: TileKind, seed = 1, tint?: number): Pixels {
  const key = `${kind}|${seed}|${tint ?? ''}`;
  let p = cache.get(key);
  if (!p) {
    const a = new Art(seed);
    PAINT[kind](a);
    if (tint !== undefined) {
      const lum = (c: number) =>
        0.3 * ((c >> 16) & 255) + 0.59 * ((c >> 8) & 255) + 0.11 * (c & 255);
      const mean = a.px.reduce((s, c) => s + lum(c), 0) / a.px.length;
      a.px.forEach((c, i) => {
        const k = lum(c) / mean;
        const t = k < 1 ? lerpColor(C.ink, tint, k) : lerpColor(tint, 0xffffff, Math.min(1, k - 1));
        a.px[i] = lerpColor(c, t, 0.8);
      });
    }
    cache.set(key, (p = a.pixels()));
  }
  return p;
}

/** The colour of a tile at a place on the ground (m): for painting several kinds into one picture. */
export function tileAt(p: Pixels, x: number, z: number): number {
  const i =
    (Math.floor(z * TILE_SCALE) & (TILE - 1)) * TILE + (Math.floor(x * TILE_SCALE) & (TILE - 1));
  return (p.data[i * 4] << 16) | (p.data[i * 4 + 1] << 8) | p.data[i * 4 + 2];
}
