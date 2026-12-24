/**
 * An item seen from the side and from above, made from its front and back pictures: the built-in
 * items' pictures (scripts/item-views.ts writes them, scripts/shop-art/sides.ts touches them up)
 * and those of own items without one (client/js/avatar/gear.ts). No DOM: plain RGBA pixels.
 *
 * From the side (facing right) one sees the character's right half: the left half of the front
 * picture on the right, the right half of the back picture on the left, meeting in the middle
 * under the arm. What is on the belly or the forehead ends up at the right edge.
 */
import type { Slot } from '../items.ts';
import { HEAD, HEAD_DEPTH, TORSO_DEPTH, TORSO_W } from './rig.ts';

export interface Pixels {
  w: number;
  h: number;
  d: Uint8ClampedArray;
}
export type RGBA = [number, number, number, number];

export const pixels = (w: number, h: number): Pixels => ({
  w,
  h,
  d: new Uint8ClampedArray(w * h * 4),
});
export const getPx = (p: Pixels, x: number, y: number): RGBA => {
  if (x < 0 || y < 0 || x >= p.w || y >= p.h) return [0, 0, 0, 0];
  const i = (y * p.w + x) * 4;
  return [p.d[i], p.d[i + 1], p.d[i + 2], p.d[i + 3]];
};
export const putPx = (p: Pixels, x: number, y: number, c: RGBA) => {
  if (x < 0 || y < 0 || x >= p.w || y >= p.h) return;
  p.d.set(c, (y * p.w + x) * 4);
};
const solid = (p: Pixels, x: number, y: number) => getPx(p, x, y)[3] >= 128;
const key = (c: RGBA) => c.join(',');
const lum = (c: RGBA) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
const darker = (c: RGBA, f: number): RGBA => [
  Math.round(c[0] * f),
  Math.round(c[1] * f),
  Math.round(c[2] * f),
  255,
];
const lighter = (c: RGBA, f: number): RGBA => [
  Math.round(c[0] + (255 - c[0]) * f),
  Math.round(c[1] + (255 - c[1]) * f),
  Math.round(c[2] + (255 - c[2]) * f),
  255,
];

/** Draws a picture into another one (opaque pixels only). */
export function stampPx(dst: Pixels, src: Pixels, ox: number, oy: number) {
  for (let y = 0; y < src.h; y++)
    for (let x = 0; x < src.w; x++) {
      const c = getPx(src, x, y);
      if (c[3] >= 128) putPx(dst, ox + x, oy + y, c);
    }
}
export function cropPx(p: Pixels, x0: number, w: number): Pixels {
  const o = pixels(w, p.h);
  for (let y = 0; y < p.h; y++) for (let x = 0; x < w; x++) putPx(o, x, y, getPx(p, x0 + x, y));
  return o;
}
export function mirrorPx(p: Pixels): Pixels {
  const o = pixels(p.w, p.h);
  for (let y = 0; y < p.h; y++)
    for (let x = 0; x < p.w; x++) putPx(o, x, y, getPx(p, p.w - 1 - x, y));
  return o;
}
/** Nearest-neighbour squeeze to a width (pixel art stays crisp). */
export function squeezePx(p: Pixels, w: number): Pixels {
  const o = pixels(w, p.h);
  for (let y = 0; y < p.h; y++)
    for (let x = 0; x < w; x++) putPx(o, x, y, getPx(p, Math.floor(((x + 0.5) * p.w) / w), y));
  return o;
}

/** The most common opaque colour in some rows (outline-dark colours count less). */
export function dominant(p: Pixels, y0 = 0, y1 = p.h): RGBA | null {
  const n = new Map<string, [RGBA, number]>();
  for (let y = Math.max(0, y0); y < Math.min(p.h, y1); y++)
    for (let x = 0; x < p.w; x++) {
      const c = getPx(p, x, y);
      if (c[3] < 128) continue;
      const e = n.get(key(c)) ?? [c, 0];
      e[1] += lum(c) < 40 ? 0.2 : 1;
      n.set(key(c), e);
    }
  let best: [RGBA, number] | null = null;
  for (const e of n.values()) if (!best || e[1] > best[1]) best = e;
  return best ? [best[0][0], best[0][1], best[0][2], 255] : null;
}

/** The outline colour: the most common colour next to transparency. */
function outlineOf(p: Pixels): RGBA {
  const n = new Map<string, [RGBA, number]>();
  for (let y = 0; y < p.h; y++)
    for (let x = 0; x < p.w; x++) {
      const c = getPx(p, x, y);
      if (c[3] < 128) continue;
      if (solid(p, x - 1, y) && solid(p, x + 1, y) && solid(p, x, y - 1) && solid(p, x, y + 1))
        continue;
      const e = n.get(key(c)) ?? [c, 0];
      e[1]++;
      n.set(key(c), e);
    }
  let best: [RGBA, number] | null = null;
  for (const e of n.values()) if (!best || e[1] > best[1]) best = e;
  const c = best?.[0] ?? [20, 12, 28, 255];
  // only a dark edge is an outline
  return lum(c) < 70 ? c : [20, 12, 28, 255];
}

// ------------------------------------------------------------------ from the side

/** How far in from the left / the right a row's first opaque pixel is (its half only, else −1). */
function insetLeft(p: Pixels, y: number): number {
  for (let x = 0; x < p.w / 2; x++) if (solid(p, x, y)) return x;
  return -1;
}
function insetRight(p: Pixels, y: number): number {
  for (let x = 0; x < p.w / 2; x++) if (solid(p, p.w - 1 - x, y)) return x;
  return -1;
}

/**
 * Clothes: the torso is 24 wide and 14 deep, so the outer columns of front and back are taken as
 * they are. Skirts that are wider than the body stay as much wider from the side.
 */
export function bodySide(front: Pixels, back: Pixels): Pixels {
  const wrap = Math.max(0, Math.round((front.w - TORSO_W) / 2));
  const half = TORSO_DEPTH / 2 + wrap;
  const o = pixels(half * 2, front.h);
  // a row that starts further in is a narrower one (a flared skirt), not a hole, when it is wrapped
  const inset = (n: number) => (wrap && n > 0 && n <= wrap + 3 ? n : 0);
  for (let y = 0; y < front.h; y++) {
    const f = inset(insetLeft(front, y));
    const b = inset(insetRight(back, y));
    for (let i = 0; i < half; i++) {
      if (i < half - f) putPx(o, half + i, y, getPx(front, f + i, y));
      if (i < half - b) putPx(o, half - 1 - i, y, getPx(back, back.w - 1 - b - i, y));
    }
  }
  return o;
}

/**
 * Hats and hair: around the head, 40 wide and 36 deep. Rows that go all the way round keep the
 * outline of the front picture; where only the front (a beard) or the back (long hair) is covered,
 * so is that half of the side.
 */
export function headSide(front: Pixels, back: Pixels, hair = true): Pixels {
  const w = Math.max(2, Math.round((front.w * HEAD_DEPTH) / HEAD / 2) * 2);
  const half = w / 2;
  const s = squeezePx(front, w);
  const o = pixels(w, front.h);
  const scale = front.w / w;
  const mid = Math.floor(front.w / 2);
  // the outermost columns of hair are its dark or plain edge, no place for that in the middle: the
  // strands go on, mirrored
  const at = (p: Pixels, x: number, y: number, u: number, dir: 1 | -1) => {
    const edge = hair && u < 3;
    const c = getPx(p, x + dir * (edge ? 5 - u : u), y);
    return edge && c[3] >= 128 && solid(p, x + dir * u, y) ? c : getPx(p, x + dir * u, y);
  };
  const covered = (p: Pixels, y: number) => solid(p, mid, y) || solid(p, mid - 1, y);
  for (let y = 0; y < front.h; y++) {
    const f = insetLeft(front, y);
    const b = insetRight(back, y);
    if (covered(front, y) && covered(back, y)) {
      // all around: the silhouette from the front, the colours from the side it is
      for (let x = 0; x < w; x++) {
        const c = getPx(s, x, y);
        if (c[3] < 128) continue;
        const z = x + 0.5 - half;
        const r = z > 0 ? half - f / scale : half - b / scale;
        const t = Math.min(0.999, Math.abs(z) / Math.max(1, r));
        const turned =
          z > 0
            ? at(front, f, y, Math.floor(t * (front.w / 2 - f)), 1)
            : at(back, back.w - 1 - b, y, Math.floor(t * (back.w / 2 - b)), -1);
        putPx(o, x, y, turned[3] >= 128 ? turned : c);
      }
      continue;
    }
    for (let i = 0; i < half; i++) {
      const u = Math.floor((i + 0.5) * scale);
      // up to the middle of the picture: the forehead, the back of the head
      if (f >= 0 && f + u < front.w / 2) putPx(o, half + i, y, at(front, f, y, u, 1));
      if (b >= 0 && b + u < back.w / 2)
        putPx(o, half - 1 - i, y, at(back, back.w - 1 - b, y, u, -1));
    }
  }
  if (!hair) return o;
  // the gaps between a fringe and the hair below it are none from the side (up to the temple)
  for (let x = 0; x < w * 0.62; x++)
    for (let y = 1; y < o.h; y++) {
      if (solid(o, x, y) || !solid(o, x, y - 1)) continue;
      let to = y;
      while (to < o.h && to - y < 7 && !solid(o, x, to)) to++;
      if (!solid(o, x, to)) continue;
      for (let j = y; j < to; j++) putPx(o, x, j, getPx(o, x, y - 1));
    }
  return o;
}

/** the ear: how far back the temple of a pair of glasses goes from the face (art pixels) */
const TEMPLE = 21;
/** Glasses: the near lens – foreshortened, at the edge of the face – and the temple to the ear. */
export function glassesSide(front: Pixels, temple = true): Pixels {
  const lens = Math.max(3, Math.round(front.w * 0.34));
  const o = pixels(TEMPLE + 2, front.h);
  const near = squeezePx(cropPx(front, 0, Math.ceil(front.w / 2)), lens);
  if (temple) {
    // at the height where the lens starts
    let y = 0;
    while (y < front.h - 1 && !solid(near, 0, y) && !solid(near, 1, y)) y++;
    const c = darker(dominant(front) ?? [40, 40, 40, 255], 0.6);
    for (let x = 0; x < o.w - lens; x++) putPx(o, x, y, c);
    putPx(o, 0, y + 1, c);
  }
  stampPx(o, near, o.w - lens, 0);
  return o;
}

/** Capes: a cloth hanging down the back, further out where it is wider. */
export function capeSide(front: Pixels, back: Pixels): Pixels {
  const max = 12;
  const o = pixels(max, front.h);
  const half = back.w / 2;
  let hem = 0;
  for (let y = 0; y < back.h; y++) {
    const b = insetRight(back, y);
    if (b < 0) continue;
    // never narrower than above: cloth falls straight down
    hem = Math.max(hem, half - b);
    const n = Math.max(3, Math.min(max, Math.round((hem - 8) * 0.5)));
    for (let i = 0; i < n; i++)
      putPx(
        o,
        max - 1 - i,
        y,
        getPx(back, back.w - 1 - b - Math.floor(((i + 0.5) * (half - b)) / n), y),
      );
  }
  return o;
}

/** An item from the side; null: not visible. `back`: its own picture from behind, if it has one. */
export function sideOf(slot: Slot, front: Pixels, back = mirrorPx(front)): Pixels | null {
  switch (slot) {
    case 'hat':
    case 'hair':
      return headSide(front, back, slot === 'hair');
    case 'glasses':
      return glassesSide(front);
    case 'outfit':
    case 'pants':
      return bodySide(front, back);
    case 'cape':
      return capeSide(front, back);
    case 'boots':
      // drawn for the foot on the left, the toe pointing left
      return mirrorPx(front);
    default:
      return front;
  }
}

// -------------------------------------------------------------------- from above

/**
 * An ellipse seen from above: outline, the fill (or a texture), a light rim at the top-left, a
 * shadow at the bottom-right.
 */
function disc(
  w: number,
  h: number,
  fill: RGBA,
  outline: RGBA,
  texture?: (x: number, y: number) => RGBA | null,
): Pixels {
  const o = pixels(w, h);
  const cx = (w - 1) / 2;
  const cy = (h - 1) / 2;
  const rx = w / 2;
  const ry = h / 2;
  const inside = (x: number, y: number) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!inside(x, y)) continue;
      const edge = !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1);
      if (edge) {
        putPx(o, x, y, outline);
        continue;
      }
      let c = texture?.(x, y) ?? fill;
      const u = (x - cx) / rx;
      const v = (y - cy) / ry;
      if (u + v < -0.95) c = lighter(c, 0.25);
      else if (u + v > 0.95) c = darker(c, 0.8);
      putPx(o, x, y, c);
    }
  return o;
}

/** An item from above; null: not visible. */
export function topOf(slot: Slot, p: Pixels): Pixels | null {
  const out = outlineOf(p);
  const main = dominant(p) ?? [128, 128, 128, 255];
  switch (slot) {
    case 'hat': {
      // the brim (the lower rows) around the crown (the upper rows)
      const tw = Math.max(8, Math.round((p.w * 30) / 40));
      const th = Math.max(8, Math.round(Math.min(tw, 36) * 0.85));
      const brim = dominant(p, Math.floor(p.h * 0.7)) ?? main;
      const crown = dominant(p, 0, Math.ceil(p.h * 0.6)) ?? main;
      const o = disc(tw, th, brim, out);
      const cw = Math.max(4, Math.round(Math.min(tw, 30) * 0.62));
      const ch = Math.max(4, Math.round(cw * 0.85));
      const inner = disc(cw, ch, crown, key(brim) === key(crown) ? darker(crown, 0.8) : out);
      stampPx(o, inner, Math.round((tw - cw) / 2), Math.round((th - ch) / 2));
      return o;
    }
    case 'hair': {
      // the texture of the top rows, stretched over the head seen from above
      const rows = Math.max(2, Math.ceil(p.h * 0.4));
      return disc(32, 28, main, out, (x, y) => {
        const c = getPx(p, Math.floor((x * p.w) / 32), Math.floor((y * rows) / 28));
        return c[3] >= 128 && lum(c) > 40 ? c : null;
      });
    }
    case 'glasses': {
      const o = pixels(Math.min(p.w, 32), 2);
      const c = darker(main, 0.7);
      for (let x = 0; x < o.w; x++) for (let y = 0; y < 2; y++) putPx(o, x, y, c);
      return o;
    }
    case 'outfit':
      return disc(Math.max(p.w, 40), 14, dominant(p, 0, Math.ceil(p.h / 3)) ?? main, out);
    case 'cape':
      return disc(Math.max(12, Math.round(p.w * 0.8)), Math.max(6, Math.round(p.h / 3)), main, out);
    case 'boots':
      return disc(8, 10, main, out);
    case 'pants':
      return null;
    default:
      return p;
  }
}
