/**
 * Light and mood for 2D games: glows, cones of torches, darkness with holes, vignettes and fog, in
 * bands with dithered borders, so that they look like the rest of the pixels.
 *
 *   const night = darkness(640, 360, [{ x: 100, y: 90, r: 70 }, { x, y, r: 150, turn: aim, spread: 0.9 }]);
 *   out.lay(night, 0, 0);                                    // over everything
 *   out.lay(lightCircle(60, { color: C.yellow }), x - 60, y - 60, 0.6, true);     // warm light, added
 */
import { C } from '../models/palette.ts';
import { Field, Raster, SHADE, TAU, bayer, clamp, mix, mod, smooth, type Color } from './paint.ts';

export interface LightOptions {
  color?: Color;
  /** how many steps from the middle to the rim (default 5) */
  bands?: number;
  /** its height in times of its width: 0.6 lies on the floor in the slanted view */
  squash?: number;
}

/** A soft value 0 … 1 in `n` steps, the borders between them dithered. */
const step = (v: number, n: number, x: number, y: number) =>
  clamp(Math.floor(v * n + 0.5 + (bayer(x, y) - 0.5) * 0.8) / n);

/** the angle between two directions, 0 … π */
const apart = (a: number, b: number) => Math.abs(mod(a - b + Math.PI, TAU) - Math.PI);

/** A round light of radius `r` px: draw it with the blend mode "add". Its middle is its centre. */
export function lightCircle(r: number, o: LightOptions = {}): Raster {
  const k = o.squash ?? 1;
  const d = new Raster(Math.ceil(r * 2), Math.ceil(r * 2 * k));
  const c = o.color ?? C.yellow;
  for (let y = 0; y < d.h; y++)
    for (let x = 0; x < d.w; x++) {
      const q = 1 - Math.hypot(x + 0.5 - r, (y + 0.5 - r * k) / k) / r;
      const v = step(q, o.bands ?? 5, x, y);
      if (q > 0 && v > 0) d.over(x, y, mix(c, 0xffffff, v * v * 0.5), v * 0.7);
    }
  return d;
}

/** A cone of light to the right, `len` px long and `spread` rad wide; its tip is at (0, h / 2). */
export function lightCone(len: number, spread: number, o: LightOptions = {}): Raster {
  const h = Math.ceil(2 * len * Math.sin(Math.min(Math.PI, spread) / 2)) + 4;
  const d = new Raster(Math.ceil(len), h);
  const c = o.color ?? 0xfff0b8;
  for (let y = 0; y < d.h; y++)
    for (let x = 0; x < d.w; x++) {
      const q = beam(x + 0.5, y + 0.5 - h / 2, len, 0, spread);
      const v = step(q, o.bands ?? 5, x, y);
      if (v > 0) d.over(x, y, c, v * 0.7);
    }
  return d;
}

/** How bright a cone from (0, 0) is at (dx, dy), 0 … 1. */
function beam(dx: number, dy: number, len: number, turn: number, spread: number): number {
  const far = Math.hypot(dx, dy) / len;
  if (far >= 1) return 0;
  const side = apart(Math.atan2(dy, dx), turn) / (spread / 2);
  return (1 - far * far) * (1 - smooth(0.6, 1, side));
}

export interface Lamp {
  /** px */
  x: number;
  y: number;
  /** how far it shines, px */
  r: number;
  /** a cone (a torch) instead of a circle: where it points and how wide it is, rad */
  turn?: number;
  spread?: number;
  /** the light it adds (`drawLamps`); without a colour it only takes the darkness away */
  color?: Color;
  /** how bright, 0 … 1 (default 1) */
  power?: number;
  /** does not flicker: `LevelView` paints it into the night, which costs no time per frame */
  steady?: boolean;
}

/** How bright the lamps make a place, 0 … 1. */
export function lightAt(lamps: readonly Lamp[], x: number, y: number): number {
  let v = 0;
  for (const l of lamps) {
    const [dx, dy] = [x - l.x, y - l.y];
    if (Math.abs(dx) > l.r || Math.abs(dy) > l.r) continue;
    const q =
      l.turn === undefined
        ? 1 - (dx * dx + dy * dy) / (l.r * l.r)
        : Math.max(
            beam(dx, dy, l.r, l.turn, l.spread ?? 0.9),
            1 - Math.hypot(dx, dy) / (l.r * 0.16),
          );
    v = 1 - (1 - v) * (1 - clamp(q) * (l.power ?? 1));
  }
  return v;
}

export interface DarkOptions {
  color?: Color;
  /** how dark it is far from every lamp (default 0.72) */
  a?: number;
  bands?: number;
  /**
   * paints only every n-th pixel (default 1): a picture n times smaller to scale up, for overlays
   * that are drawn anew in every frame
   */
  coarse?: number;
}

/** Night over a picture of w × h px, with holes where lamps shine. Draw it over everything. */
export function darkness(
  w: number,
  h: number,
  lamps: readonly Lamp[],
  o: DarkOptions = {},
): Raster {
  const k = o.coarse ?? 1;
  const d = new Raster(Math.ceil(w / k), Math.ceil(h / k));
  const c = o.color ?? 0x0b0420;
  const a = o.a ?? 0.72;
  for (let y = 0; y < d.h; y++)
    for (let x = 0; x < d.w; x++) {
      const v = step(1 - lightAt(lamps, (x + 0.5) * k, (y + 0.5) * k), o.bands ?? 6, x, y);
      if (v > 0) d.over(x, y, c, v * a);
    }
  return d;
}

/** The light one lamp adds, as a picture for the blend mode "add"; (x, y): its top left corner. */
export function lampLight(l: Lamp, a = 0.22): { pic: Raster; x: number; y: number } {
  const [x, y] = [Math.floor(l.x - l.r), Math.floor(l.y - l.r)];
  const pic = new Raster(Math.ceil(l.x + l.r) - x, Math.ceil(l.y + l.r) - y);
  const one = [{ ...l, power: 1 }];
  for (let j = 0; j < pic.h; j++)
    for (let i = 0; i < pic.w; i++) {
      const [px, py] = [x + i, y + j];
      const v = step(lightAt(one, px + 0.5, py + 0.5) ** 1.6, 5, px, py);
      // the flame itself: a small bright halo
      const far = Math.hypot(px + 0.5 - l.x, py + 0.5 - l.y) / (l.r * 0.14);
      const core = l.turn === undefined ? step(1 - far, 3, px, py) : 0;
      if (v > 0) pic.over(i, j, l.color ?? 0xffffff, (v * a + core * a * 1.8) * (l.power ?? 1));
    }
  return { pic, x, y };
}

/** The coloured light of the lamps that have a colour, added to a picture. */
export function drawLamps(out: Raster, lamps: readonly Lamp[], a = 0.22) {
  for (const l of lamps) {
    if (l.color === undefined) continue;
    const { pic, x, y } = lampLight(l, a);
    out.lay(pic, x, y, 1, true);
  }
}

/**
 * A dark overlay and the light of lamps in one picture: the pixels for a texture with premultiplied
 * alpha, drawn with the normal blend mode. It darkens by its alpha and adds its colours, so a whole
 * night full of lamps costs one layer. (A canvas can't hold it: there no colour is over its alpha.)
 */
export function nightWithLamps(over: Raster, lamps: readonly Lamp[], a = 0.22): Uint8Array {
  const out = new Uint8ClampedArray(over.data.length);
  for (let i = 0; i < out.length; i += 4) {
    const k = over.data[i + 3];
    for (let c = 0; c < 3; c++) out[i + c] = (over.data[i + c] * k) / 255;
    out[i + 3] = k;
  }
  for (const l of lamps) {
    if (l.color === undefined) continue;
    const { pic, x, y } = lampLight(l, a);
    for (let j = Math.max(0, -y); j < pic.h && y + j < over.h; j++)
      for (let i = Math.max(0, -x); i < pic.w && x + i < over.w; i++) {
        const [s, d] = [(j * pic.w + i) * 4, ((y + j) * over.w + x + i) * 4];
        for (let c = 0; c < 3; c++) out[d + c] += (pic.data[s + c] * pic.data[s + 3]) / 255;
      }
  }
  return new Uint8Array(out.buffer);
}

/** Dark corners. */
export function vignette(w: number, h: number, o: DarkOptions = {}): Raster {
  const d = new Raster(w, h);
  const c = o.color ?? SHADE;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const q = Math.hypot((x + 0.5) / w - 0.5, (y + 0.5) / h - 0.5) * 2;
      const v = step(smooth(0.72, 1.42, q), o.bands ?? 6, x, y);
      if (v > 0) d.over(x, y, c, v * (o.a ?? 0.7));
    }
  return d;
}

export interface FogOptions {
  color?: Color;
  seed?: number;
  /** its opacity where it is thickest */
  a?: number;
}

/**
 * Drifting fog: a picture that joins itself on all sides (a TilingSprite moves it). `thick` 0 … 1:
 * how much of it is fog. The same in SHADE makes shadows of clouds.
 */
export function fogTile(w: number, h: number, o: FogOptions & { thick?: number } = {}): Raster {
  const d = new Raster(w, h);
  const c = o.color ?? 0xd8d0f0;
  const thick = o.thick ?? 0.5;
  const f = new Field(o.seed ?? 1, { period: 128 });
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [u, v] = [(x / w) * 128, (y / h) * 128];
      const n =
        f.value(u, v, 32, 1) * 0.55 + f.value(u, v, 16, 2) * 0.3 + f.value(u, v, 8, 3) * 0.15;
      const q = step(smooth(0.78 - thick * 0.6, 1.05 - thick * 0.5, n), 4, x, y);
      if (q > 0) d.over(x, y, c, q * (o.a ?? 0.4));
    }
  return d;
}

/** One bank of fog that ends softly; its middle is its centre. */
export function fogPatch(w: number, h: number, o: FogOptions = {}): Raster {
  const d = new Raster(w, h);
  const f = new Field(o.seed ?? 1);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const q = 1 - Math.hypot((x + 0.5) / w - 0.5, (y + 0.5) / h - 0.5) * 2;
      const n = f.value(x, y * 2, 32, 1) * 0.6 + f.value(x, y * 2, 16, 2) * 0.4;
      const v = step(clamp(q * 1.7) * smooth(0.2, 0.75, n + q * 0.3), 4, x, y);
      if (v > 0) d.over(x, y, o.color ?? 0xd8d0f0, v * (o.a ?? 0.45));
    }
  return d;
}

/** Rays of the sun from the top left, to add; w × h px. */
export function sunRays(w: number, h: number, o: FogOptions = {}): Raster {
  const d = new Raster(w, h);
  const f = new Field(o.seed ?? 1);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const along = x - y * 0.7;
      const n = f.value(along, 0, 32, 1) * 0.6 + f.value(along, 0, 8, 2) * 0.4;
      const v = step(smooth(0.5, 0.8, n) * (1 - y / h), 4, x, y);
      if (v > 0) d.over(x, y, o.color ?? 0xffe8a8, v * (o.a ?? 0.35));
    }
  return d;
}

/** The light of a window on the floor (four panes, slanted); to add. */
export function windowLight(w: number, h: number, o: FogOptions = {}): Raster {
  const lean = Math.round(h * 0.5);
  const d = new Raster(w + lean, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (Math.abs(x - w / 2 + 0.5) < 1.5 || Math.abs(y - h / 2 + 0.5) < 1.5) continue;
      const v = step(1 - (y / h) * 0.6, 4, x, y);
      d.over(x + Math.round((y / h) * lean), y, o.color ?? 0xffe6a0, v * (o.a ?? 0.4));
    }
  return d;
}

/** A lamp that is not steady: its power 0 … 1. A flame, or a neon tube with short breaks. */
export function flicker(seconds: number, seed = 1, kind: 'flame' | 'neon' = 'flame'): number {
  const f = new Field(seed);
  const t = seconds * 60;
  if (kind === 'flame') return 0.78 + f.value(t, 0, 7, 1) * 0.22;
  return f.value(t, 0, 60, 2) > 0.8 && f.value(t, 0, 3, 3) > 0.45 ? 0.3 : 1;
}
