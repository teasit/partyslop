/**
 * Draws an item's picture where a selfie needs it (shared/avatar/fit.ts): moved, scaled and tilted
 * on the art pixel grid without smoothing, so that it stays pixel art.
 */
import type { FaceFit, Slot } from '/shared/items.js';
import { itemFit, type FitTo, type Matrix } from '/shared/avatar/fit.js';
import { canvas2d, type Img } from './core.js';
import type { GearPiece } from './gear.js';

export interface Fitted {
  img: Img;
  /** the top left corner on the head's grid (art pixels) */
  x: number;
  y: number;
}

const HEAD = 40;

const edgeCache = new WeakMap<Img, Map<number, [number, number]>>();
/** The left and right edge of a cut-out head in a row of the head's grid. */
function headEdges(face: Img, row: number): [number, number] {
  const y = Math.max(0, Math.min(HEAD - 1, Math.round(row)));
  let rows = edgeCache.get(face);
  if (!rows) edgeCache.set(face, (rows = new Map()));
  let edges = rows.get(y);
  if (!edges) {
    const ctx = canvas2d(HEAD, HEAD);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(face, 0, 0, HEAD, HEAD);
    const { data } = ctx.getImageData(0, y, HEAD, 1);
    const solid = (x: number) => data[x * 4 + 3] >= 128;
    let a = 0;
    let b = HEAD - 1;
    while (a < HEAD / 2 && !solid(a)) a++;
    while (b >= HEAD / 2 && !solid(b)) b--;
    // nothing there (a hole in the picture): as if it were a full head
    edges = b - a < 8 ? [0, HEAD] : [a, b + 1];
    rows.set(y, edges);
  }
  return edges;
}

/** The picture (its corner at x, y) through the matrix. */
function warp(img: Img, x: number, y: number, m: Matrix): Fitted {
  const [a, b, c, d, e, f] = m;
  const w = img.width;
  const h = img.height;
  const corners = [
    [x, y],
    [x + w, y],
    [x, y + h],
    [x + w, y + h],
  ].map(([px, py]) => [a * px + c * py + e, b * px + d * py + f]);
  const xs = corners.map((p) => p[0]);
  const ys = corners.map((p) => p[1]);
  const x0 = Math.floor(Math.min(...xs));
  const y0 = Math.floor(Math.min(...ys));
  const ow = Math.ceil(Math.max(...xs)) - x0;
  const oh = Math.ceil(Math.max(...ys)) - y0;
  const src = canvas2d(w, h);
  src.drawImage(img, 0, 0);
  const from = src.getImageData(0, 0, w, h).data;
  const out = canvas2d(ow, oh);
  const to = out.createImageData(ow, oh);
  const det = a * d - b * c;
  for (let oy = 0; oy < oh; oy++)
    for (let ox = 0; ox < ow; ox++) {
      // the middle of the pixel, back through the matrix
      const px = x0 + ox + 0.5 - e;
      const py = y0 + oy + 0.5 - f;
      const u = Math.floor((d * px - c * py) / det - x);
      const v = Math.floor((a * py - b * px) / det - y);
      if (u < 0 || v < 0 || u >= w || v >= h) continue;
      const i = (v * w + u) * 4;
      to.data.set(from.subarray(i, i + 4), (oy * ow + ox) * 4);
    }
  out.putImageData(to, 0, 0);
  return { img: out.canvas, x: x0, y: y0 };
}

const FIT_TO: Partial<Record<Slot, FitTo>> = { glasses: 'eyes', hair: 'hair', hat: 'hat' };

const fitCache = new WeakMap<Img, Map<string, Fitted>>();
/**
 * An item's picture lined up with a selfie, `x` / `y`: where it sits on the pixel face (its corner
 * on the head's grid). Null: nothing to line up. Cached – a walking avatar paints many frames.
 */
export function fitItem(
  slot: Slot,
  piece: GearPiece,
  img: Img,
  x: number,
  y: number,
  fit: FaceFit,
  face: Img,
  view: 'front' | 'side',
): Fitted | null {
  const to = slot === 'glasses' && piece.item.fit ? piece.item.fit : FIT_TO[slot];
  if (!to) return null;
  const eyes = fit.eyes.reduce((sum, p) => sum + p[1], 0) / fit.eyes.length;
  const m = itemFit(fit, to, view, headEdges(face, eyes));
  if (!m) return null;
  let done = fitCache.get(img);
  if (!done) fitCache.set(img, (done = new Map()));
  const key = `${x},${y},${m.join()}`;
  let hit = done.get(key);
  if (!hit) {
    // dragging the eyes around makes a new one per step: keep a few
    if (done.size > 16) done.clear();
    done.set(key, (hit = warp(img, x, y, m)));
  }
  return hit;
}
