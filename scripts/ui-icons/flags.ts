// Country flags as UI icons (shared/ui-icons.ts: `flag-<country>` for the flag emoji 🇩🇪 …): a
// 14×10 cloth in the middle of the 16×16 grid, outlined like every icon. Any game can show one
// with emojiImg('🇩🇪') or by writing the flag emoji into a text or a setting option's `icon`.
import { draw, rect, put, type G } from './kit.ts';

/** the cloth: x 1…14, y 3…12 */
const X = 1;
const Y = 3;
const W = 14;
const H = 10;

/** stripes from top to bottom, with their heights (adding up to H) */
const rows = (...bands: [string, number][]) =>
  draw((g) => {
    let y = Y;
    for (const [c, h] of bands) {
      rect(g, X, y, W, h, c);
      y += h;
    }
  });

/** stripes from left to right, with their widths (adding up to W) */
const cols = (...bands: [string, number][]) =>
  draw((g) => {
    let x = X;
    for (const [c, w] of bands) {
      rect(g, x, Y, w, H, c);
      x += w;
    }
  });

/** a Nordic cross: `base` cloth, a cross of `cross` (and a narrower `inner` one inside) */
const nordic = (base: string, cross: string, inner?: string) =>
  draw((g) => {
    rect(g, X, Y, W, H, base);
    const wide = inner ? 4 : 2;
    const at = (n: number) => (n - wide) / 2;
    // the upright sits towards the hoist (a third of the cloth), the bar in the middle
    rect(g, X + 3 + (inner ? 0 : 1), Y, wide, H, cross);
    rect(g, X, Y + at(H), W, wide, cross);
    if (inner) {
      rect(g, X + 4, Y, 2, H, inner);
      rect(g, X, Y + at(H) + 1, W, 2, inner);
    }
  });

/** each pixel of the cloth by its position (u, v in 0…1) */
const paint = (fn: (u: number, v: number, x: number, y: number) => string | null) =>
  draw((g: G) => {
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const c = fn((x + 0.5) / W, (y + 0.5) / H, x, y);
        if (c) put(g, X + x, Y + y, c);
      }
  });

/** the cloth drawn row by row (H rows of W pixels) */
const cloth = (...rows: string[]) =>
  draw((g) => rows.forEach((r, y) => [...r].forEach((c, x) => put(g, X + x, Y + y, c))));

export const FLAGS: Record<string, string[]> = {
  // black is the outline colour: the darkest purple stands in for it
  'flag-de': rows(['D', 3], ['r', 4], ['y', 3]),
  'flag-at': rows(['r', 3], ['w', 4], ['r', 3]),
  'flag-nl': rows(['R', 3], ['w', 4], ['B', 3]),
  'flag-pl': rows(['w', 5], ['r', 5]),
  'flag-es': rows(['R', 3], ['y', 4], ['R', 3]),
  'flag-fr': cols(['B', 5], ['w', 4], ['r', 5]),
  'flag-it': cols(['G', 5], ['w', 4], ['r', 5]),
  'flag-se': nordic('b', 'y'),
  'flag-dk': nordic('r', 'w'),
  'flag-fi': nordic('w', 'B'),
  'flag-no': nordic('r', 'w', 'B'),
  'flag-pt': paint((u, v, x, y) => {
    // green at the hoist, red beyond, the yellow sphere on the line
    const dx = x - 4.5;
    const dy = y - 4.5;
    if (dx * dx + dy * dy <= 4.5) return dx * dx + dy * dy <= 1.5 ? 'w' : 'y';
    return x < 5 ? 'G' : 'r';
  }),
  'flag-cz': paint((u, v, x, y) => {
    // a blue wedge from the hoist towards the middle, white over red
    if (x < [2, 3, 4, 5, 6, 6, 5, 4, 3, 2][y]) return 'B';
    return v < 0.5 ? 'w' : 'r';
  }),
  'flag-ch': draw((g) => {
    rect(g, X + 2, Y, H, H, 'r');
    rect(g, X + 6, Y + 2, 2, 6, 'w');
    rect(g, X + 4, Y + 4, 6, 2, 'w');
  }),
  'flag-tr': paint((u, v, x, y) => {
    // a white crescent and a star on red
    const a = (x - 4.5) ** 2 + (y - 4.5) ** 2;
    const b = (x - 5.6) ** 2 + (y - 4.5) ** 2;
    if (a <= 10 && b > 6) return 'w';
    if ((x === 9 && y >= 3 && y <= 5) || (y === 4 && x >= 8 && x <= 10)) return 'w';
    return 'r';
  }),
  // the union flag: white diagonals, the red cross with its white border, on blue
  'flag-gb': cloth(
    'wwBBBwrrwBBBww',
    'BwwBBwrrwBBwwB',
    'BBwwBwrrwBwwBB',
    'wwwwwwrrwwwwww',
    'rrrrrrrrrrrrrr',
    'rrrrrrrrrrrrrr',
    'wwwwwwrrwwwwww',
    'BBwwBwrrwBwwBB',
    'BwwBBwrrwBBwwB',
    'wwBBBwrrwBBBww',
  ),
};
