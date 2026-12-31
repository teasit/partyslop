/**
 * Low-level helpers of the avatar painter: pictures (loaded once, recoloured in a player's colour),
 * shades, the outline and the light from the top left. Used by paint.ts, head.ts and pixel.ts.
 */
import {
  PLAYER_MARKS,
  type FaceEmotion,
  type FaceFit,
  type FitFace,
  type Gender,
  type Item,
  type Skin,
  type Slot,
} from '/shared/items.js';
import type { Title } from '/shared/protocol.js';

/** What it takes to draw a player: any part of a public profile (missing parts get defaults). */
export interface Look {
  id?: string;
  name?: string;
  color?: string;
  avatar?: string | null;
  faces?: Partial<Record<FaceEmotion, string>>;
  /** selfies from the side (facing right) and from behind */
  views?: { side?: string; back?: string };
  equip?: Partial<Record<Slot, string>>;
  title?: Title | null;
  /** where the eyes and the mouth are on the selfies: glasses, hair and hats line up with them */
  fits?: Partial<Record<FitFace, FaceFit>>;
  /** glasses moved up (−) or down (+), art pixels (not on lined up selfies) */
  glassesY?: number;
  /** the character: the default face and hairdo (unset: neutral, no hair) */
  gender?: Gender;
  /** head skin instead of the pixel face (bots: robot) */
  skin?: Skin;
  /** no person but a team (team play): its emblem in `color` instead of a face */
  emblem?: boolean;
}

export type Img = HTMLImageElement | HTMLCanvasElement;
/** fills a rectangle (art pixels) */
export type Rect = (x: number, y: number, w: number, h: number, c: string) => void;

const imgCache = new Map<string, Promise<HTMLImageElement | null>>();
const imgReady = new Map<string, HTMLImageElement | null>();
export function loadImg(src: string | null | undefined): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  if (!imgCache.has(src)) {
    imgCache.set(
      src,
      new Promise<HTMLImageElement | null>((resolve) => {
        const img = new Image();
        const done = (x: HTMLImageElement | null) => {
          imgReady.set(src, x);
          resolve(x);
        };
        img.onload = () => done(img);
        img.onerror = () => done(null);
        img.src = src;
      }),
    );
  }
  return imgCache.get(src)!;
}
/** What loadImg() has loaded before, at once (null: it failed; undefined: not there yet). */
export const loadedImg = (src: string) => imgReady.get(src);

/** An item as the avatars know it: the catalog without prices (shared/items.ts). */
export type CatalogItem = Omit<Item, 'price'>;
let catalog: Promise<Map<string, CatalogItem>> | null = null;
/**
 * The item catalog (/media/items.json: built-in and custom items, see server/items.ts) – loaded
 * once per page; a reload picks up changed items.
 */
export function itemCatalog(): Promise<Map<string, CatalogItem>> {
  catalog ??= fetch('/media/items.json')
    .then((r) => (r.ok ? (r.json() as Promise<CatalogItem[]>) : []))
    .catch(() => [] as CatalogItem[])
    .then((list) => new Map(list.map((it) => [it.id, it])));
  return catalog;
}
/** Costume pieces a game brings along: avatars can wear them by id, the shop doesn't know them. */
export async function addCostumes(pieces: CatalogItem[]): Promise<void> {
  const items = await itemCatalog();
  for (const it of pieces) items.set(it.id, it);
}

/** Pixels in the marker colours (PLAYER_MARKS) → the player's colour and its shades. */
const MARKS = Object.entries(PLAYER_MARKS).map(([k, hex]) => ({ k, rgb: hexToRgb(hex) }));
function recolor(ctx: CanvasRenderingContext2D, w: number, h: number, color: string) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const rgb = hexToRgb(color);
  const mix = (f: number) =>
    rgb.map((c) => Math.round(f >= 0 ? c + (255 - c) * f : c * (1 + f))) as [
      number,
      number,
      number,
    ];
  // the same shades as shade(color, -0.35) / shade(color, 0.3)
  const to: Record<string, [number, number, number]> = { C: rgb, D: mix(-0.35), E: mix(0.3) };
  let changed = false;
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    const m = MARKS.find(
      ({ rgb }) => d[i] === rgb[0] && d[i + 1] === rgb[1] && d[i + 2] === rgb[2],
    );
    if (!m) continue;
    [d[i], d[i + 1], d[i + 2]] = to[m.k];
    changed = true;
  }
  if (changed) ctx.putImageData(img, 0, 0);
}

const pictureCache = new Map<string, Promise<HTMLCanvasElement[] | null>>();
/**
 * An item picture in a player's colour, as its frames (1 canvas pixel per art pixel): `frames`
 * pictures side by side, mirrored for the back side of items without one, edges added (`bevel`).
 */
export function itemPicture(
  url: string,
  color: string,
  { frames = 1, bevel: edges = false, mirror = false } = {},
): Promise<HTMLCanvasElement[] | null> {
  const key = `${url}|${color}|${frames}|${edges}|${mirror}`;
  let hit = pictureCache.get(key);
  if (!hit) {
    hit = loadImg(url).then((img) => {
      if (!img || !img.width) return null;
      const n = Math.max(1, Math.min(frames, img.width));
      const fw = Math.floor(img.width / n);
      return Array.from({ length: n }, (_, i) => {
        const c = document.createElement('canvas');
        c.width = fw;
        c.height = img.height;
        const cx = c.getContext('2d', { willReadFrequently: true })!;
        cx.imageSmoothingEnabled = false;
        if (mirror) {
          cx.translate(fw, 0);
          cx.scale(-1, 1);
        }
        cx.drawImage(img, i * fw, 0, fw, img.height, 0, 0, fw, img.height);
        cx.setTransform(1, 0, 0, 1, 0, 0);
        recolor(cx, fw, img.height, color);
        if (edges) bevel(cx, fw, img.height, 1, 0.22, 0.25);
        return c;
      });
    });
    pictureCache.set(key, hit);
  }
  return hit;
}

export function hexToRgb(hex: string): [number, number, number] {
  // shades of shades come as rgb(r,g,b)
  const m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(hex);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
  let h = hex.replace('#', '');
  if (h.length === 3) h = [...h].map((c) => c + c).join('');
  const n = parseInt(h.slice(0, 6), 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function shade(hex: string, f: number): string {
  const [r, g, b] = hexToRgb(hex);
  const mix = (c: number) => Math.round(f >= 0 ? c + (255 - c) * f : c * (1 + f));
  return `rgb(${mix(r)},${mix(g)},${mix(b)})`;
}

const OUTLINE = [20, 12, 28];

/** Adds a 1px dark outline around all opaque pixels. */
export function outline(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const row = w * 4;
  // found first and coloured afterwards: the outline has none of its own
  const marks: number[] = [];
  for (let y = 0, i = 3; y < h; y++) {
    for (let x = 0; x < w; x++, i += 4) {
      if (d[i] > 40) continue;
      if (
        (x > 0 && d[i - 4] > 40) ||
        (x < w - 1 && d[i + 4] > 40) ||
        (y > 0 && d[i - row] > 40) ||
        (y < h - 1 && d[i + row] > 40)
      )
        marks.push(i - 3);
    }
  }
  if (!marks.length) return;
  for (const i of marks) {
    d[i] = OUTLINE[0];
    d[i + 1] = OUTLINE[1];
    d[i + 2] = OUTLINE[2];
    d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}

/**
 * Light from the top left: pixels at the top edge of a shape get lighter, at the bottom edge
 * darker (two bands of `s` canvas pixels = one art pixel each). Only edges next to transparency.
 */
export function bevel(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  s = 1,
  hi = 0.3,
  lo = 0.28,
) {
  const img = ctx.getImageData(0, 0, w, h);
  // only colours change below, never the alpha that decides where the edges are
  const d = img.data;
  const row = w * 4 * s;
  const col = 4 * s;
  let changed = false;
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i += 4) {
      const a = i + 3;
      if (d[a] < 128) continue;
      let f = 0;
      if (y < s || d[a - row] < 128) f += hi;
      else if (y < 2 * s || d[a - 2 * row] < 128) f += hi / 2.5;
      if (y >= h - s || d[a + row] < 128) f -= lo;
      else if (y >= h - 2 * s || d[a + 2 * row] < 128) f -= lo / 2.5;
      if (x < s || d[a - col] < 128) f += hi / 2.5;
      if (x >= w - s || d[a + col] < 128) f -= lo / 2;
      if (!f) continue;
      changed = true;
      for (let c = i; c < a; c++) d[c] = f > 0 ? d[c] + (255 - d[c]) * f : d[c] * (1 + f);
    }
  }
  if (changed) ctx.putImageData(img, 0, 0);
}

/** A tiled pattern (art pixels scaled to s canvas pixels each). */
export function patternOf(
  ctx: CanvasRenderingContext2D,
  src: Img,
  s: number,
): CanvasPattern | null {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(src.width * s));
  c.height = Math.max(1, Math.round(src.height * s));
  const cx = c.getContext('2d')!;
  cx.imageSmoothingEnabled = false;
  cx.drawImage(src, 0, 0, c.width, c.height);
  return ctx.createPattern(c, 'repeat');
}

/** A new canvas with nearest-neighbour drawing. */
export function canvas2d(w: number, h: number): CanvasRenderingContext2D {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = false;
  return ctx;
}
