/**
 * The models of shared/models/ as pixel sprites for 2D games (canvas or PixiJS). A picture is baked
 * once and kept:
 *
 *   const s = modelSprite(barrel, { view: 'field', variant: 1 });
 *   ctx.drawImage(s.canvas, x - s.ax, y - s.ay);          // (x, y): where its foot point stands
 *
 *   const f = modelFrames(flag, { view: 'side', tint: 0xff4f9a }, 8, 1.6);   // 8 frames of 1.6 s
 *   const sprite = new Sprite(Texture.from(s.canvas));
 *   sprite.pivot.set(s.ax, s.ay);
 */
import { bakeFrames, type BakeOptions, type Sprite } from '/shared/models/bake.js';
import type { Model } from '/shared/models/model.js';

export interface ModelSprite {
  canvas: HTMLCanvasElement;
  /** the model's foot point in the canvas */
  ax: number;
  ay: number;
}

const cache = new Map<string, ModelSprite[]>();

function toCanvas(s: Sprite): ModelSprite {
  const canvas = document.createElement('canvas');
  canvas.width = s.w;
  canvas.height = s.h;
  const g = canvas.getContext('2d')!;
  const img = g.createImageData(s.w, s.h);
  img.data.set(s.data);
  g.putImageData(img, 0, 0);
  return { canvas, ax: s.ax, ay: s.ay };
}

/** `n` frames of a model whose parts move, over `period` seconds; all have one size and foot point. */
export function modelFrames(m: Model, o: BakeOptions, n: number, period: number): ModelSprite[] {
  const key = `${m.id}|${n}|${period}|${JSON.stringify(o)}`;
  let list = cache.get(key);
  if (!list) {
    const times = Array.from({ length: n }, (_, i) => (o.t ?? 0) + (i / n) * period);
    cache.set(key, (list = bakeFrames(m, o, times).map(toCanvas)));
  }
  return list;
}

/** A model as one picture (shared: don't draw into its canvas). */
export const modelSprite = (m: Model, o: BakeOptions = {}): ModelSprite =>
  modelFrames(m, o, 1, 1)[0];
