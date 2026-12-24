/** A painted picture (shared/raster.ts, or a part of one) as a new canvas. */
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
