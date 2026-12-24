/** What several themes use: the sky layer, rows of clouds, tones of leaves, rocks and craters. */
import type { LayerDef } from '../backdrop.ts';
import { clouds, sky, type CloudTones } from '../heaven.ts';
import type { Leaf } from '../flora.ts';
import { mix, type Brush, type Color } from '../paint.ts';

export type Y = (f: number) => number;

/** The sky with whatever shines in it: it stands still. The gradient ends at `y1`. */
export const above = (
  stops: readonly Color[],
  more?: (b: Brush, y: Y) => void,
  y1 = 0.72,
): LayerDef => ({
  id: 'sky',
  scroll: 0,
  paint(b, y) {
    sky(b, stops, { y1: y(y1) });
    more?.(b, y);
  },
});

/** Two rows of heap clouds that drift, the far ones slower and paler. */
export const heaps = (
  n: number,
  tones: CloudTones,
  y: [number, number] = [0.16, 0.42],
): LayerDef[] => [
  {
    id: 'clouds-far',
    scroll: 0.03,
    drift: 1.2,
    fade: 0.45,
    paint: (b, q) =>
      clouds(b, { n: n + 2, y: [q(y[1]), q(y[1] + 0.09)], w: [44, 90], tones, flat: 0.3 }),
  },
  {
    id: 'clouds',
    scroll: 0.06,
    drift: 3,
    fade: 0.08,
    paint: (b, q) => clouds(b, { n, y: [q(y[0]), q(y[1] - 0.06)], w: [70, 150], tones }),
  },
];

export const FIR: Leaf = [0x4f9a4a, 0x2f7a44, 0x1d5638];
export const OAK: Leaf = [0x8ad850, 0x4fae3a, 0x2f7f34];
export const OLIVE: Leaf = [0xa8d058, 0x6fae3c, 0x44813a];
export const PALM: Leaf = [0x8fe04e, 0x3f9e3c, 0x226a3c];

/** A rock with facets and craters, lying or floating. `t`: light → dark */
export function rock(b: Brush, cx: number, cy: number, r: number, t: Leaf) {
  const p = b.r() * 6;
  const holes = Array.from({ length: 3 }, () => [
    b.r() * 1.2 - 0.6,
    b.r() - 0.5,
    0.14 + b.r() * 0.13,
  ]);
  for (let y = -Math.ceil(r); y <= r; y++)
    for (let x = -Math.ceil(r * 1.4); x <= r * 1.4; x++) {
      const [u, v] = [x / (r * 1.3), y / (r * 0.85)];
      const a = Math.atan2(v, u);
      const edge = 0.86 + 0.09 * Math.sin(a * 3 + p) + 0.06 * Math.sin(a * 7 + p * 2);
      const d = Math.hypot(u, v);
      if (d > edge) continue;
      let i = u * 0.5 + v + d * 0.25 * Math.sin(a * 5 + p) > 0.32 ? 2 : u * 0.6 + v > -0.42 ? 1 : 0;
      if (r > 8)
        for (const [hx, hy, hr] of holes) {
          const q = Math.hypot(u - hx, v - hy);
          if (q < hr) i = v < hy + hr * 0.3 ? 2 : 0;
        }
      b.px(cx + x, cy + y, t[i]);
    }
}

/** Flat craters on a plain: a dark hole, a light rim. */
export function craters(
  b: Brush,
  ridge: (x: number) => number,
  n: number,
  size: number,
  [rim, hole]: readonly [Color, Color],
) {
  b.along(
    b.w / n,
    (x) => {
      const w = size * (0.7 + b.r() * 1.3) * b.k;
      const y = ridge(x) + 8 + b.r() * 44 * b.k + w * 0.3;
      b.ellipse(x, y, w + 1.5, w * 0.34 + 1, rim);
      b.ellipse(x, y, w, w * 0.34, hole);
      b.ellipse(x + w * 0.1, y + w * 0.1, w * 0.8, w * 0.22, mix(hole, rim, 0.35));
    },
    0.9,
  );
}
