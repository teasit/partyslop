/**
 * 🏞️ The side-view kit (shared/backdrops/) on a canvas: parallax backdrops, ground, fluids and
 * platform pieces. The layers are painted once; a frame costs a few drawImage calls and rects.
 *
 *   import { meadow } from '/shared/backdrops/themes/nature.js';
 *   const back = await Backdrop.load(meadow, { w: 640, h: 360 });   // or: new Backdrop(meadow, …)
 *   back.wind = 2;                              // clouds and snow drift faster (negative: left)
 *   back.draw(ctx, { x: cameraX, t: seconds }); // every frame, first: it covers w × h
 *
 * Only something moving behind a menu? The same, with `x: t * 12`. A game that wants the clouds,
 * birds and wind of `Sky2D` draws that first and leaves out the backdrop's own sky:
 * `new Backdrop(meadow, { w, h, skip: ['sky', 'clouds-far', 'clouds'] })`.
 * In a PixiJS stage: `BackdropView` (./backdrop-pixi.js).
 */
import {
  buildLayer,
  layerShift,
  type BackdropOptions,
  type BackdropTheme,
  type Layer,
} from '/shared/backdrops/backdrop.js';
import {
  FLUID_FPS,
  FLUID_OVER,
  FLUID_TILE,
  fluidStrip,
  type Fluid,
} from '/shared/backdrops/fluids.js';
import { motesAt } from '/shared/backdrops/motes.js';
import { lightAt, type Color, type Raster } from '/shared/backdrops/paint.js';
import {
  piece,
  type PieceId,
  type PieceOptions,
  type StyleId,
} from '/shared/backdrops/platforms.js';

export interface BackdropViewOptions extends BackdropOptions {
  /** ids of layers to leave out */
  skip?: string[];
}

export interface BackdropFrame {
  /** the camera, px: layers move by their share of it (y down: the land moves up) */
  x?: number;
  y?: number;
  /** seconds */
  t?: number;
  /** snow, bubbles, fireflies … (default on; off: `drawMotes` later, in front of the game) */
  motes?: boolean;
}

const css = (c: Color) => `#${c.toString(16).padStart(6, '0')}`;

/** A painted picture (or a part of it) as a canvas. */
export function rasterCanvas(r: Raster): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = r.w;
  canvas.height = r.h;
  const g = canvas.getContext('2d')!;
  const img = g.createImageData(r.w, r.h);
  img.data.set(r.data);
  g.putImageData(img, 0, 0);
  return canvas;
}

export interface LayerView {
  layer: Layer;
  frames: HTMLCanvasElement[];
}

const view = (layer: Layer): LayerView => ({ layer, frames: layer.frames.map(rasterCanvas) });
const defs = (theme: BackdropTheme, o: BackdropViewOptions) =>
  theme.layers.filter((d) => !o.skip?.includes(d.id));

export class Backdrop {
  /** how fast clouds and motes drift: 1 as usual, 0 calm, negative the other way */
  wind = 1;
  readonly theme: BackdropTheme;
  readonly w: number;
  readonly h: number;
  readonly layers: LayerView[];

  /** Paints all layers at once (a few 100 ms on a slow TV; `load` spreads it over frames). */
  constructor(
    theme: BackdropTheme,
    o: BackdropViewOptions,
    layers = defs(theme, o).map((d) => view(buildLayer(theme, d, o))),
  ) {
    this.theme = theme;
    this.w = Math.round(o.w);
    this.h = Math.round(o.h);
    this.layers = layers;
  }

  /** Paints one layer per turn of the event loop, so that the page keeps running meanwhile. */
  static async load(theme: BackdropTheme, o: BackdropViewOptions): Promise<Backdrop> {
    const layers: LayerView[] = [];
    for (const d of defs(theme, o)) {
      layers.push(view(buildLayer(theme, d, o)));
      await new Promise((r) => setTimeout(r));
    }
    return new Backdrop(theme, o, layers);
  }

  draw(c: CanvasRenderingContext2D, f: BackdropFrame = {}) {
    const { x = 0, y = 0, t = 0 } = f;
    c.save();
    c.beginPath();
    c.rect(0, 0, this.w, this.h);
    c.clip();
    c.imageSmoothingEnabled = false;
    for (const { layer: l, frames } of this.layers) {
      const img = frames[Math.floor(t * l.fps) % frames.length];
      const shift = layerShift(l, x, t, this.wind);
      const top = l.y - Math.round(y * l.scroll);
      for (let dx = -shift; dx < this.w; dx += l.w) c.drawImage(img, dx, top);
      const foot = top + img.height;
      if (l.base !== null && foot < this.h) {
        c.fillStyle = css(l.base);
        c.fillRect(0, foot, this.w, this.h - foot);
      }
      for (const q of l.lights) {
        const a = lightAt(q, t);
        if (!a) continue;
        c.globalAlpha = a;
        c.fillStyle = css(q.color);
        for (let lx = q.x - shift; lx < this.w; lx += l.w)
          if (lx + q.w > 0) c.fillRect(lx, top + q.y, q.w, q.h);
      }
      c.globalAlpha = 1;
    }
    c.restore();
    if (f.motes !== false) this.drawMotes(c, f);
  }

  /** What flies about in the air: call it last to have it in front of the game's things. */
  drawMotes(c: CanvasRenderingContext2D, { x = 0, t = 0 }: BackdropFrame = {}) {
    if (!this.theme.motes) return;
    for (const m of motesAt(this.theme.motes, this.w, this.h, t, x, this.wind)) {
      c.globalAlpha = m.a;
      c.fillStyle = css(m.color);
      c.fillRect(m.x, m.y, m.w, m.h);
    }
    c.globalAlpha = 1;
  }
}

/**
 * A stretch of water, lava, syrup … that moves: `h` px deep, as wide as you draw it. Pools in the
 * ground: draw it first and the ground over it, or cut it to shape with `ctx.clip()`.
 */
export class FluidStrip {
  readonly fluid: Fluid;
  readonly h: number;
  readonly frames: HTMLCanvasElement[];

  constructor(fluid: Fluid, h: number, seed = 1) {
    this.fluid = fluid;
    this.h = h;
    this.frames = fluidStrip(fluid, h, seed).map(rasterCanvas);
  }

  /** (x, y): left end of the calm surface; `scroll`: px it has moved to the left (the camera) */
  draw(c: CanvasRenderingContext2D, x: number, y: number, w: number, t: number, scroll = 0) {
    const img = this.frames[Math.floor(t * FLUID_FPS) % this.frames.length];
    const from = ((Math.round(scroll) % FLUID_TILE) + FLUID_TILE) % FLUID_TILE;
    for (let dx = 0; dx < w;) {
      const sx = (from + dx) % FLUID_TILE;
      const n = Math.min(FLUID_TILE - sx, w - dx);
      c.drawImage(img, sx, 0, n, img.height, x + dx, y - FLUID_OVER, n, img.height);
      dx += n;
    }
  }
}

const pieces = new Map<string, HTMLCanvasElement[]>();

/** The pictures of a platform piece as canvases (shared: don't draw into them). */
export function pieceCanvas(
  style: StyleId,
  id: PieceId,
  o: PieceOptions = {},
): HTMLCanvasElement[] {
  const key = `${style}/${id}/${o.n}/${o.m}/${o.scale}`;
  let list = pieces.get(key);
  if (!list) pieces.set(key, (list = piece(style, id, o).frames.map(rasterCanvas)));
  return list;
}
