/**
 * Parallax backdrops: a theme (themes.ts) is a list of layers from far to near, each a painter that
 * uses the parts of heaven.ts, land.ts, flora.ts and built.ts. `buildBackdrop` paints them into
 * pixel strips that repeat sideways without a seam – pure code, so the TV, the phones, the server
 * and a script draw the same picture. The browser's side: client/js/common/backdrop.ts.
 */
import { Brush, Raster, hashSeed, lightAt, mix, wrap, type Color, type Light } from './paint.ts';
import type { Motes } from './motes.ts';

export interface LayerDef {
  id: string;
  /** how much it moves with the camera: 0 stands still (sky), 1 moves with the ground */
  scroll: number;
  /** moves by itself, px per second (clouds; negative: to the left) */
  drift?: number;
  /** share of haze in its colours: 0 near … 1 invisible */
  fade?: number;
  /** more haze at its foot: from this height to that one (0 top … 1 bottom), so much */
  mist?: [number, number, number];
  /** pictures of an animation, and how many a second */
  frames?: number;
  fps?: number;
  /** paints the layer; `y(f)` turns a part of the height (0 … 1) into pixels */
  paint(b: Brush, y: (f: number) => number): void;
}

export interface BackdropTheme {
  id: string;
  title: string;
  /** what one would search for */
  tags: string[];
  /** what far things fade to */
  haze: Color;
  /** ground that belongs to it (terrain.ts), and what fills its pools (fluids.ts) */
  terrain: string;
  fluid: string;
  /** platform pieces that go with it (platforms.ts) */
  platforms: string;
  /** snow, bubbles, fireflies … in front of the layers */
  motes?: Motes;
  /** far → near */
  layers: LayerDef[];
}

export interface Layer {
  id: string;
  scroll: number;
  drift: number;
  /** top edge of the pictures in the field, px */
  y: number;
  /** width of the pictures: the layer repeats after so many px */
  w: number;
  frames: Raster[];
  fps: number;
  /** colour of the last row if the layer reaches the bottom (to fill up a taller view) */
  base: Color | null;
  lights: Light[];
}

export interface Backdrop {
  id: string;
  w: number;
  h: number;
  layers: Layer[];
  motes: Motes | null;
}

export interface BackdropOptions {
  /** size of the view, art pixels */
  w: number;
  h: number;
  /** another landscape of the same kind */
  seed?: number;
  /** width of the strips (default: the view's, at least 640): longer ones repeat later */
  tile?: number;
}

/** Paints one layer (all its frames). */
export function buildLayer(theme: BackdropTheme, d: LayerDef, o: BackdropOptions): Layer {
  const w = Math.max(16, Math.round(o.tile ?? Math.max(640, o.w)));
  const h = Math.round(o.h);
  const y = (f: number) => Math.round(f * h);
  const n = d.frames ?? 1;
  const seed = (hashSeed(`${theme.id}/${d.id}`) + (o.seed ?? 0) * 7919) >>> 0;
  const brushes = Array.from({ length: n }, (_, frame) => {
    const b = new Brush(w, h, {
      seed,
      haze: theme.haze,
      fade: d.fade,
      mist: d.mist && [y(d.mist[0]), y(d.mist[1]), d.mist[2]],
      frame,
      frames: n,
    });
    d.paint(b, y);
    return b;
  });
  // cut away the empty rows above and below
  let [top, bottom] = [h, 0];
  for (const { data } of brushes)
    for (let i = 3; i < data.length; i += 4)
      if (data[i]) {
        const row = Math.floor(i / 4 / w);
        if (row < top) top = row;
        if (row >= bottom) bottom = row + 1;
      }
  if (top >= bottom) [top, bottom] = [0, 1];
  const frames = brushes.map((b) => {
    const r = new Raster(w, bottom - top);
    r.data.set(b.data.subarray(top * w * 4, bottom * w * 4));
    return r;
  });
  const last = frames[0].data.length - w * 4;
  const [r, g, bl, a] = frames[0].data.subarray(last, last + 4);
  return {
    id: d.id,
    scroll: d.scroll,
    drift: d.drift ?? 0,
    y: top,
    w,
    frames,
    fps: d.fps ?? 6,
    base: bottom === h && a === 255 ? (r << 16) | (g << 8) | bl : null,
    lights: brushes[0].seenLights().map((l) => ({ ...l, y: l.y - top })),
  };
}

export function buildBackdrop(theme: BackdropTheme, o: BackdropOptions): Backdrop {
  return {
    id: theme.id,
    w: Math.round(o.w),
    h: Math.round(o.h),
    layers: theme.layers.map((d) => buildLayer(theme, d, o)),
    motes: theme.motes ?? null,
  };
}

/** How far a layer is shifted to the left in the view (px, whole numbers, 0 … its width). */
export const layerShift = (l: Layer, cameraX: number, t: number, wind = 1): number =>
  wrap(Math.round(cameraX * l.scroll - t * l.drift * wind), l.w);

/** The picture of a layer at time t (s). */
export const layerFrame = (l: Layer, t: number): Raster =>
  l.frames[Math.floor(t * l.fps) % l.frames.length];

/** The whole backdrop as one picture (contact sheets, tests, the server). */
export function renderBackdrop(bd: Backdrop, { x = 0, y = 0, t = 0, wind = 1 } = {}): Raster {
  const out = new Raster(bd.w, bd.h);
  for (const l of bd.layers) {
    const src = layerFrame(l, t);
    const shift = layerShift(l, x, t, wind);
    const top = l.y - Math.round(y * l.scroll);
    for (let sy = 0; sy < src.h; sy++) {
      const oy = top + sy;
      if (oy < 0 || oy >= bd.h) continue;
      for (let ox = 0; ox < bd.w; ox++) {
        const i = (sy * src.w + ((ox + shift) % src.w)) * 4;
        const a = src.data[i + 3];
        if (!a) continue;
        const c = (src.data[i] << 16) | (src.data[i + 1] << 8) | src.data[i + 2];
        if (a === 255) out.px(ox, oy, c);
        else out.blend(ox, oy, c, a / 255);
      }
    }
    if (l.base !== null) out.rect(0, top + src.h, bd.w, bd.h, l.base);
    for (const q of l.lights) {
      const a = lightAt(q, t);
      if (!a) continue;
      const lx = wrap(q.x - shift, l.w);
      for (let j = 0; j < q.h; j++)
        for (let i = 0; i < q.w; i++) out.blend((lx + i) % l.w, top + q.y + j, q.color, a);
    }
  }
  return out;
}

/** The average colour of a row of a layer's picture: to tint things that stand in front of it. */
export function toneAt(bd: Backdrop, y: number): Color {
  const src = bd.layers[0].frames[0];
  const row = Math.max(0, Math.min(src.h - 1, Math.round(y) - bd.layers[0].y));
  return mix(src.get(0, row), src.get(src.w >> 1, row), 0.5);
}
