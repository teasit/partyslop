/**
 * The pictures of Halbe-Halbe, painted pixel by pixel from the shapes the server measures
 * (shared/games/halbe-foods.ts): what is seen is what is cut.
 */
import type { Blade } from '/shared/games/halbe.js';
import {
  foodShape,
  type Dot,
  type Food,
  type FoodKind,
  type FoodShape,
} from '/shared/games/halbe-foods.js';
import { fractal } from '/shared/kit/noise.js';
import {
  Raster,
  SHADE,
  hash2,
  mix,
  mod,
  ramp,
  smooth,
  tones,
  vary,
  type Color,
} from '/shared/pixels/paint.js';

/** pixels of a board, and board units per pixel */
export const SIZE = 160;
const UNIT = 100 / SIZE;
/** the outline of everything (as the avatars and models have it) */
const INK: Color = 0x140c1c;

/** What a food's paint knows about a pixel. */
interface Px {
  /** the pixel on the board */
  x: number;
  y: number;
  /** where it is on the sketch (about −1 … 1), turned with the food */
  u: number;
  v: number;
  /** how deep inside, board units */
  d: number;
  /** how much the edge leans to the light: 1 top left … −1 bottom right */
  l: number;
  /** long food: along (0 … 1) and across (−1 … 1) */
  t: number;
  s: number;
}

type Paint = (p: Px, shape: FoodShape, seed: number) => Color;

/** A soft body: light from the top left on the outer `rim`, `rough` spots in between. */
function body(c: Color, p: Px, rim = 9, rough = 0.25, seed = 1, cell = 0.22): Color {
  const edge = 1 - smooth(0, rim, p.d);
  const spots = (fractal(p.u + 9, p.v + 9, cell, seed, 2) - 0.5) * rough;
  return tones(ramp(c), 0.5 + 0.4 * p.l * edge + spots, p.x, p.y, 0.7);
}

const inDot = (p: Px, d: Dot) => Math.hypot(p.u - d.x, p.v - d.y) / d.r;
/** Soft spots of a colour: 0 … 1 */
const spots = (p: Px, cell: number, seed: number) => fractal(p.u + 7, p.v + 7, cell, seed, 2);

/** A ball seen from above: `k` 0 middle … 1 rim. */
function ball(c: Color, p: Px, d: Dot): Color {
  const k = inDot(p, d);
  // lit from the top left of the board, however the food is turned: the light is in p only at its edge
  return tones(ramp(c), 0.78 - 0.62 * k * k, p.x, p.y, 0.6);
}

/** Little strokes strewn over the food (sprinkles, seeds, herbs): the number of the one here, or −1. */
function strewn(p: Px, cell: number, seed: number, long: number, wide: number): number {
  const [cu, cv] = [Math.floor(p.u / cell), Math.floor(p.v / cell)];
  const at = (k: number) => hash2(cu + 40, cv + 40, seed + k);
  const w = at(3) * Math.PI;
  const [x, y] = [p.u - (cu + 0.3 + at(1) * 0.4) * cell, p.v - (cv + 0.3 + at(2) * 0.4) * cell];
  const [a, b] = [x * Math.cos(w) + y * Math.sin(w), y * Math.cos(w) - x * Math.sin(w)];
  return Math.abs(a) < long && Math.abs(b) < wide ? Math.floor(at(4) * 1000) : -1;
}

const SPRINKLES: Color[] = [0xffffff, 0xffd23f, 0x3ee0d0, 0x4a8cff, 0x6fdc4a];

const PAINTS: Record<FoodKind, Paint> = {
  steak(p, { dots }, seed) {
    const bone = dots[0];
    if (bone && inDot(p, bone) < 1.12) {
      const k = inDot(p, bone);
      if (k < 0.42) return vary(0xb8484a, spots(p, 0.05, seed), 0.5);
      return k > 0.98 ? 0x8a2430 : body(0xf6ead2, p, 1, 0.3, seed, 0.06);
    }
    // the fat: thick along one side
    const fat = 1.9 + 3.4 * smooth(0.1, 0.55, -p.v) + 1.4 * (spots(p, 0.18, seed) - 0.5);
    if (p.d < fat) return body(0xf4dcc0, p, 4, 0.2, seed);
    const vein = Math.abs(fractal(p.u * 0.8 + 5, p.v * 1.5 + 5, 0.3, seed + 5, 3) - 0.5);
    if (vein < 0.018) return 0xf0b4a4;
    if (vein < 0.034) return 0xda6a62;
    return body(0xc63a42, p, 9, 0.55, seed, 0.3);
  },
  banana(p, _, seed) {
    if (p.t < 0.085) return body(0x9a8434, p, 4, 0.5, seed, 0.05);
    if (p.t > 0.978) return body(0x5a3e28, p, 3, 0.3, seed);
    const c = mix(0xb8c83c, 0xffd23f, smooth(0.08, 0.2, p.t));
    if (spots(p, 0.075, seed) > 0.735) return 0x8a5a28;
    if (Math.abs(p.s - 0.3) < 0.055) return mix(c, 0x8a5a14, 0.42);
    // two flat sides
    return tones(ramp(c), (p.s < 0.3 ? 0.62 : 0.34) + 0.25 * p.l, p.x, p.y, 0.6);
  },
  schnitzel(p, _, seed) {
    // crumbs: lumps with a light and a dark side, golden in the middle, crisp at the rim
    const crumb = spots(p, 0.055, seed);
    const lit = crumb - fractal(p.u + 7 + 0.02, p.v + 7 + 0.02, 0.055, seed, 2);
    const baked = smooth(0.3, 0.7, spots(p, 0.36, seed)) * 0.75 + smooth(0, 6, p.d) * 0.25;
    const c = mix(0xc07428, 0xf2b852, baked);
    if (crumb > 0.7) return mix(c, 0xffe6a4, 0.55);
    return tones(
      ramp(c, 1.1),
      0.52 + lit * 1.6 + 0.3 * p.l * (1 - smooth(0, 9, p.d)),
      p.x,
      p.y,
      0.4,
    );
  },
  pizza(p, { dots }, seed) {
    const far = Math.hypot(p.u, p.v - 0.95) + 0.05 * (spots(p, 0.2, seed) - 0.5);
    if (far > 1.72) return body(0xd99448, p, 7, 0.6, seed, 0.16);
    if (far > 1.65) return 0xc2412c;
    const slice = dots.find((d) => inDot(p, d) < 1);
    if (slice) {
      const k = inDot(p, slice);
      if (k > 0.82) return 0x8e2028;
      return strewn(p, 0.07, seed, 0.012, 0.012) >= 0 ? 0xf0a090 : body(0xd23c38, p, 1, 0.5, seed);
    }
    if (strewn(p, 0.36, seed + 2, 0.07, 0.03) % 3 === 1) return 0x4f9a34;
    const melted = spots(p, 0.2, seed);
    return body(melted > 0.62 ? 0xffe28a : melted < 0.33 ? 0xf2a83c : 0xffcc4a, p, 4, 0.2, seed);
  },
  donut(p, _, seed) {
    if (p.d < 3.4 + 1.8 * (spots(p, 0.16, seed) - 0.5)) return body(0xdc9a50, p, 5, 0.2, seed);
    const n = strewn(p, 0.17, seed, 0.048, 0.017);
    if (n >= 0 && p.d > 5) return SPRINKLES[n % SPRINKLES.length];
    return tones(ramp(0xff70b0), 0.52 + 0.45 * p.l * (1 - smooth(4, 12, p.d)), p.x, p.y, 0.6);
  },
  egg(p, { dots }, seed) {
    const yolk = dots[0];
    if (inDot(p, yolk) < 1) {
      return inDot(p, yolk) < 0.2 ? 0xffe9a0 : ball(0xffb21e, p, yolk);
    }
    const brown = p.d < 2.6 * spots(p, 0.14, seed);
    if (brown) return 0xd6a058;
    if (inDot(p, yolk) < 1.12) return 0xe6dcc8;
    // bubbles
    if (strewn(p, 0.3, seed, 0.022, 0.022) >= 0) return 0xe2dcd4;
    return tones(
      [0xd8d2dc, 0xeeeaee, 0xfffdf6, 0xffffff],
      0.62 + 0.45 * p.l * (1 - smooth(0, 9, p.d)),
      p.x,
      p.y,
      0.5,
    );
  },
  avocado(p, { dots }, seed) {
    const stone = dots[0];
    const k = inDot(p, stone);
    if (k < 1) return k < 0.3 ? 0xc48a58 : ball(0x8a5430, p, stone);
    if (k < 1.12) return 0xb8b45a;
    if (p.d < 1.9) return vary(0x35592c, spots(p, 0.06, seed), 0.6);
    const flesh = smooth(2, 11, p.d);
    return tones([0x7fb83e, 0x9ccb50, 0xbfdc72, 0xdce892, 0xf0efae], flesh, p.x, p.y, 0.9);
  },
  fish(p, { dots }, seed) {
    const eye = inDot(p, dots[0]);
    if (eye < 1) return eye < 0.55 ? INK : 0xfdfaf0;
    const fin = p.u > 0.6 || Math.abs(p.v) > 0.47;
    if (fin) return mod(p.v * 26 + p.u * 4, 2) < 0.6 ? 0x2f6aa8 : body(0x4d92cf, p, 4, 0.2, seed);
    // the gills
    if (Math.abs(Math.hypot(p.u + 0.85, p.v) - 0.4) < 0.018) return 0x3f6f9c;
    const c = mix(0x5a9ed6, 0xf0f4f4, smooth(-0.16, 0.3, p.v));
    if (p.u > -0.42) {
      // scales: rows of arcs, every other one shifted
      const row = Math.floor(p.u / 0.1);
      const [a, b] = [mod(p.u, 0.1) / 0.1, mod(p.v + (row % 2 ? 0.07 : 0), 0.14) / 0.07 - 1];
      if (Math.abs(a - (0.92 - 0.6 * b * b)) < 0.14) return mix(c, 0x2f5a8a, 0.35);
    }
    return body(c, p, 8, 0.12, seed);
  },
  cheese(p, _, seed) {
    return body(p.d < 1.7 ? 0xf0ae2c : 0xffcf45, p, 3.5, 0.22, seed, 0.3);
  },
  ginger(p, _, seed) {
    const dot = (x: number, y: number, r: number) => Math.hypot(p.u - x, p.v - y) < r;
    if (dot(-0.12, -0.82, 0.045) || dot(0.12, -0.82, 0.045)) return 0x2a1a2a;
    // the smile
    if (p.v > -0.76 && Math.abs(Math.hypot(p.u, p.v + 0.78) - 0.15) < 0.024) return 0xfffaf0;
    if (dot(0, -0.28, 0.06)) return 0xff4057;
    if (dot(0, -0.06, 0.06)) return 0x6fdc4a;
    if (dot(0, 0.16, 0.06)) return 0x3ee0d0;
    // a wavy line of icing around arms, legs and head
    const w = 4.1 + 0.7 * Math.sin((p.u + p.v * 1.3) * 34);
    if (p.v > -0.42 && p.d > w - 0.75 && p.d < w + 0.45) return 0xfff6ea;
    return body(0xbd763c, p, 6, 0.4, seed, 0.12);
  },
  melon(p, _, seed) {
    const far = Math.hypot(p.u, p.v);
    if (far > 0.925) {
      const w = Math.atan2(p.v, p.u);
      return mod(w * 9 + spots(p, 0.1, seed), 1) < 0.4 ? 0x1f6a34 : 0x3fa048;
    }
    if (far > 0.875) return 0xe4f4c0;
    if (far > 0.835) return 0xf8b0a0;
    // seeds in two rows
    for (const [at, n] of [
      [0.63, 9],
      [0.38, 6],
    ]) {
      const w = (Math.atan2(p.v, p.u) / Math.PI) * n;
      const off = (mod(w, 1) - 0.5) * (Math.PI / n) * at;
      if (Math.hypot(off / 0.024, (far - at) / 0.045) < 1) return 0x2a1a24;
    }
    return body(0xf4505a, p, 5, 0.3, seed, 0.2);
  },
  croissant(p, _, seed) {
    const roll = p.t * 6 + 0.35 * Math.abs(p.s);
    const k = mod(roll, 1);
    if (k < 0.1) return 0x9a5420;
    const v = 0.72 - 0.5 * Math.abs(p.s) - 0.22 * k + 0.28 * p.l;
    const stripe = mod(roll * 4 + spots(p, 0.12, seed), 1) < 0.3 ? 0.14 : 0;
    return tones(ramp(0xdf9840, 1.15), v - stripe, p.x, p.y, 0.6);
  },
  carrot(p, _, seed) {
    if (p.t < 0.165) return mod(p.s * 3.2 + spots(p, 0.06, seed), 1) < 0.35 ? 0x2f7a30 : 0x5fbe44;
    const ring = Math.floor(p.t * 34);
    const from = hash2(ring, 1, seed) * 1.6 - 0.9;
    if (mod(p.t * 34, 1) < 0.24 && hash2(ring, 2, seed) > 0.35 && p.s > from && p.s < from + 0.6)
      return 0xc85a14;
    return body(0xff8c2e, p, 7, 0.15, seed);
  },
  sausage(p, _, seed) {
    const mark = mod(p.t * 11 + p.s * 0.55, 1);
    if (mark < 0.3 && Math.abs(p.s) < 0.82 && p.t > 0.07 && p.t < 0.93)
      return vary(0x5a2418, spots(p, 0.04, seed), 0.4);
    if (p.d < 1.6 && (p.t < 0.02 || p.t > 0.98)) return 0x6a2c1c;
    return body(0xc2653a, p, 8, 0.25, seed, 0.1);
  },
  toast(p, _, seed) {
    if (p.d < 2.8) return body(0xb8702e, p, 4, 0.3, seed);
    if (spots(p, 0.035, seed) > 0.74) return 0xdcb478;
    const baked = spots(p, 0.42, seed + 3) * smooth(2, 13, p.d);
    return tones([0xf8e4b4, 0xf4d69c, 0xeac07c, 0xdba75c], baked * 1.25, p.x, p.y, 0.8);
  },
};

/** What shows where the knife went through. */
const FLESH: Record<FoodKind, Color> = {
  steak: 0xe8686a,
  banana: 0xfff3c4,
  schnitzel: 0xf6dfc0,
  pizza: 0xf6dca0,
  donut: 0xf2cf90,
  egg: 0xffffff,
  avocado: 0xe6eca0,
  fish: 0xffb49a,
  cheese: 0xffe68a,
  ginger: 0xd99a5c,
  melon: 0xff8a8a,
  croissant: 0xf8dfa8,
  carrot: 0xffb868,
  sausage: 0xe8a088,
  toast: 0xfdf0cc,
};

/** The nearest place on the middle line: how far along (0 … 1), and which side it is. */
function along(spine: FoodShape['spine'], u: number, v: number): [t: number, off: number] {
  let [best, at] = [Infinity, 0];
  spine.forEach((q, i) => {
    const d = (q.x - u) ** 2 + (q.y - v) ** 2;
    if (d < best) [best, at] = [d, i];
  });
  const [a, b] = [spine[Math.max(0, at - 1)], spine[Math.min(spine.length - 1, at + 1)]];
  const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const q = spine[at];
  // on along the line from the nearest point
  const on = ((u - q.x) * (b.x - a.x) + (v - q.y) * (b.y - a.y)) / l;
  const i = at + Math.max(-0.5, Math.min(0.5, on / (l / 2)));
  const t = (1 - Math.cos((Math.PI * i) / (spine.length - 1))) / 2;
  const side = (b.x - a.x) * (v - q.y) - (b.y - a.y) * (u - q.x);
  return [t, side / l];
}

/** How deep every pixel is inside (0: outside), board units. */
function depths({ outline, holes }: FoodShape): Float32Array {
  const mask = new Raster(SIZE, SIZE);
  const px = (poly: typeof outline) => poly.map((p): [number, number] => [p.x / UNIT, p.y / UNIT]);
  mask.poly(px(outline), 1);
  const gone = new Raster(SIZE, SIZE);
  for (const h of holes) gone.poly(px(h), 1);
  const rims = [outline, ...holes];
  const out = new Float32Array(SIZE * SIZE);
  for (let i = 0; i < out.length; i++) {
    if (!mask.data[i * 4 + 3] || gone.data[i * 4 + 3]) continue;
    const [x, y] = [((i % SIZE) + 0.5) * UNIT, (Math.floor(i / SIZE) + 0.5) * UNIT];
    let best = Infinity;
    for (const rim of rims)
      for (let k = 0, j = rim.length - 1; k < rim.length; j = k++) {
        const [ax, ay] = [rim[j].x, rim[j].y];
        const [bx, by] = [rim[k].x - ax, rim[k].y - ay];
        const l = bx * bx + by * by;
        const t = l ? Math.max(0, Math.min(1, ((x - ax) * bx + (y - ay) * by) / l)) : 0;
        const [dx, dy] = [x - ax - t * bx, y - ay - t * by];
        const d = dx * dx + dy * dy;
        if (d < best) best = d;
      }
    out[i] = Math.max(0.01, Math.sqrt(best));
  }
  return out;
}

/** The last pictures: a round shows its food on every board. */
function keep<T>(max: number, make: (food: Food) => T): (food: Food) => T {
  const kept = new Map<string, T>();
  return (food) => {
    const id = `${food.kind}:${food.seed}`;
    let it = kept.get(id);
    if (!it) {
      if (kept.size >= max) kept.delete(kept.keys().next().value!);
      kept.set(id, (it = make(food)));
    }
    return it;
  };
}

/** The food alone on its board, see-through around it. */
const foodPixels = keep(6, (food) => {
  const shape = foodShape(food);
  const deep = depths(shape);
  const at = (x: number, y: number) =>
    x < 0 || y < 0 || x >= SIZE || y >= SIZE ? 0 : deep[y * SIZE + x];
  const paint = PAINTS[food.kind];
  const r = new Raster(SIZE, SIZE);
  // how wide long food is around a place, to know how far across a pixel is
  const wide = new Float32Array(41);
  const place = (x: number, y: number) => {
    const { x: u, y: v } = shape.local((x + 0.5) * UNIT, (y + 0.5) * UNIT);
    return { u, v, ts: shape.spine.length ? along(shape.spine, u, v) : ([0, 0] as const) };
  };
  if (shape.spine.length)
    for (let y = 0; y < SIZE; y++)
      for (let x = 0; x < SIZE; x++) {
        if (!at(x, y)) continue;
        const [t, off] = place(x, y).ts;
        const k = Math.round(t * 40);
        wide[k] = Math.max(wide[k], Math.abs(off));
      }
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const d = at(x, y);
      if (!d) continue;
      if (d < 0.75) {
        r.px(x, y, INK);
        continue;
      }
      // deeper to the bottom right: this edge looks to the top left
      const gx = at(x + 1, y) - at(x - 1, y);
      const gy = at(x, y + 1) - at(x, y - 1);
      const l = (0.6 * gx + 0.8 * gy) / (Math.hypot(gx, gy) || 1);
      const { u, v, ts } = place(x, y);
      const s = ts[1] / (wide[Math.round(ts[0] * 40)] || 1);
      r.px(x, y, paint({ x, y, u, v, d, l, t: ts[0], s }, shape, food.seed & 0xffff));
    }
  return r;
});

/** `food` lies over its shadow. */
function grounded(food: Raster): Raster {
  const out = new Raster(SIZE, SIZE);
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++)
      if (food.data[(y * SIZE + x) * 4 + 3])
        for (let k = 1; k <= 3; k++) out.over(x + (k >> 1), y + k, SHADE, k === 3 ? 0.3 : 0.2);
  // the same shade everywhere under it, however often it was laid
  for (let i = 3; i < out.data.length; i += 4) if (out.data[i]) out.data[i] = 96;
  out.lay(food, 0, 0);
  return out;
}

/** The whole food. */
export const wholeFood = keep(6, (food) => grounded(foodPixels(food)));

/** One piece of it: the first (`side` −1) or the second (1). */
export function foodPiece(food: Food, { nx, ny, c }: Blade, side: 1 | -1): Raster {
  const all = foodPixels(food);
  const out = new Raster(SIZE, SIZE);
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const i = (y * SIZE + x) * 4;
      const over = (nx * (x + 0.5) * UNIT + ny * (y + 0.5) * UNIT - c) * side;
      if (!all.data[i + 3] || over < 0) continue;
      const own = (all.data[i] << 16) | (all.data[i + 1] << 8) | all.data[i + 2];
      out.px(x, y, over < 0.6 ? INK : over < 2.1 && own !== INK ? FLESH[food.kind] : own);
    }
  return grounded(out);
}

let wood: Raster | null = null;
/** The board everything is cut on. */
export function cuttingBoard(): Raster {
  if (wood) return wood;
  const r = (wood = new Raster(SIZE, SIZE));
  const round = 11;
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      // how far inside the rounded square
      const [cx, cy] = [Math.min(x, SIZE - 1 - x), Math.min(y, SIZE - 1 - y)];
      const d =
        cx < round && cy < round ? round - Math.hypot(round - cx, round - cy) : Math.min(cx, cy);
      if (d < 0) continue;
      if (d < 1) {
        r.px(x, y, INK);
        continue;
      }
      // glued from strips, the grain runs along them
      const strip = Math.floor(y / 27);
      const c = vary(0xe2b878, hash2(strip, 3, 5), 0.16);
      const grain = fractal(x + strip * 90, y * 7, 34, 11 + strip, 3);
      let v = 0.55 + (grain - 0.5) * 0.5;
      if (y % 27 === 0) v = 0.12;
      if (d < 3) v += x + y < SIZE ? 0.35 : -0.35;
      // the groove for the juice
      if (d >= 6 && d < 8) v -= x + y < SIZE ? 0.34 : 0.2;
      r.px(x, y, tones(ramp(c, 0.75), v, x, y, 0.5));
    }
  return r;
}

let steel: Raster | null = null;
export const KNIFE = { w: 78, h: 20 };
/** The knife, its tip to the left, its edge down. */
export function knife(): Raster {
  if (steel) return steel;
  const r = (steel = new Raster(KNIFE.w, KNIFE.h));
  const blade: [number, number][] = [
    [1, 15],
    [9, 6],
    [20, 2],
    [50, 2],
    [50, 17],
    [8, 17],
  ];
  const grown = (by: number, c: Color, poly: [number, number][]) => {
    for (const [dx, dy] of [
      [by, 0],
      [-by, 0],
      [0, by],
      [0, -by],
    ])
      r.poly(
        poly.map(([x, y]): [number, number] => [x + dx, y + dy]),
        c,
      );
  };
  const grip: [number, number][] = [
    [51, 3],
    [73, 3],
    [76, 6],
    [76, 11],
    [70, 12],
    [51, 11],
  ];
  grown(1, INK, blade);
  grown(1, INK, grip);
  r.poly(blade, 0xc9d2e4);
  for (let y = 0; y < KNIFE.h; y++)
    for (let x = 0; x < 51; x++) {
      const i = (y * KNIFE.w + x) * 4;
      if (r.data[i] !== 0xc9) continue;
      if (y >= 14) r.px(x, y, 0xf6f8ff);
      else if (y < 5) r.px(x, y, 0x9aa4c4);
      else if (mod(x + y, 24) < 4) r.px(x, y, 0xe6ecf8);
    }
  r.poly(grip, 0x7a3f2a);
  r.rect(52, 4, 21, 2, 0xa05a3a);
  for (const x of [56, 63, 70]) r.rect(x, 7, 2, 2, 0xe8d8c0);
  return r;
}
