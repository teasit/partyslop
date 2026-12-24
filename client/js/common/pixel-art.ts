/**
 * The pixel-art kit (shared/pixels/) as canvases: floors, walls, decals, light and effects. Every
 * picture is painted once and kept, so ask for it wherever you draw:
 *
 *   ctx.drawImage(tileCanvas('grass', { variant: 2 }), x, y);
 *   const splat = decalCanvas('slime', { seed: 4 });
 *   const boom = fxFrames('explosion');           // boom.frames[i] at (x − boom.ax, y − boom.ay)
 *
 * With PixiJS: whole levels and an effect player in ./pixel-stage.ts.
 */
import { decal, type DecalId, type DecalOptions } from '/shared/pixels/decals.js';
import { effect, type FxId, type FxOptions } from '/shared/pixels/fx.js';
import { lightCircle, lightCone, type LightOptions } from '/shared/pixels/light.js';
import { edgeTile, materialTile, type EdgeOptions, type MaterialId } from '/shared/pixels/tiles.js';
import type { TileOptions } from '/shared/pixels/tiles.js';
import { wallTile, type WallId, type WallOptions } from '/shared/pixels/walls.js';

/** A picture of the kit as a new canvas (for what is painted once: `paintGround`, `buildLevel`). */
export function rasterCanvas(r: {
  w: number;
  h: number;
  data: Uint8ClampedArray;
}): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = r.w;
  c.height = r.h;
  const g = c.getContext('2d')!;
  const img = g.createImageData(r.w, r.h);
  img.data.set(r.data);
  g.putImageData(img, 0, 0);
  return c;
}

const cache = new Map<string, unknown>();
/** What `make` gave for this name and these options the first time. */
function once<T>(name: string, o: object, make: () => T): T {
  const key = `${name}|${JSON.stringify(o)}`;
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key) as T;
}

// All of these are shared: don't draw into them.

export const tileCanvas = (id: MaterialId, o: TileOptions = {}): HTMLCanvasElement =>
  once(`tile ${id}`, o, () => rasterCanvas(materialTile(id, o)));

export const edgeCanvas = (
  id: MaterialId,
  around: number,
  o: EdgeOptions = {},
): HTMLCanvasElement =>
  once(`edge ${id} ${around}`, o, () => rasterCanvas(edgeTile(id, around, o)));

export const wallCanvas = (id: WallId, open: number, o: WallOptions = {}): HTMLCanvasElement =>
  once(`wall ${id} ${open}`, o, () => rasterCanvas(wallTile(id, open, o)));

export const decalCanvas = (id: DecalId, o: DecalOptions = {}): HTMLCanvasElement =>
  once(`decal ${id}`, o, () => rasterCanvas(decal(id, o)));

export const lightCanvas = (r: number, o: LightOptions = {}): HTMLCanvasElement =>
  once(`light ${r}`, o, () => rasterCanvas(lightCircle(r, o)));

export const coneCanvas = (len: number, spread: number, o: LightOptions = {}): HTMLCanvasElement =>
  once(`cone ${len} ${spread}`, o, () => rasterCanvas(lightCone(len, spread, o)));

export interface FxCanvases {
  frames: HTMLCanvasElement[];
  /** the place where it happens, in the frame */
  ax: number;
  ay: number;
  fps: number;
  loop: boolean;
  /** draw it with "lighter" (canvas) or "add" (PixiJS) */
  add: boolean;
}

export const fxFrames = (id: FxId, o: FxOptions = {}): FxCanvases =>
  once(`fx ${id}`, o, () => {
    const fx = effect(id, o);
    return { ...fx, frames: fx.frames.map(rasterCanvas) };
  });
