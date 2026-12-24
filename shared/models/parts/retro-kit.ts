/**
 * What the `retro` pack is made of: voxels and pixel reliefs with few triangles, neon tubes, and
 * the pictures on its screens (all our own).
 */
import { C } from '../palette.ts';
import { mixColor, rgb, tone, type Color, type Sculpt, type V2, type V3 } from '../sculpt.ts';

/** The letters of all pixel art in this pack. '.' and ' ' are empty. */
export const K: Record<string, Color> = {
  k: C.ink,
  d: C.dark,
  u: C.purple,
  v: C.violet,
  l: C.lilac,
  n: C.navy,
  b: C.blue,
  c: C.cyan,
  t: C.teal,
  g: C.green,
  f: C.leaf,
  y: C.yellow,
  a: C.gold,
  o: C.orange,
  r: C.red,
  p: C.pink,
  w: C.white,
  s: C.steel,
  e: C.stone,
  i: 0xb82a72, // a darker pink
  m: 0xffa6cc, // a lighter one
};

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
  c: Color;
}

/** Covers cells of one colour with as few rectangles as a simple greedy search finds. */
function rects(w: number, h: number, at: (x: number, y: number) => Color | undefined): Rect[] {
  const cells: (Color | undefined)[] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) cells.push(at(x, y));
  const out: Rect[] = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const c = cells[y * w + x];
      if (c === undefined) continue;
      let [n, m] = [1, 1];
      while (x + n < w && cells[y * w + x + n] === c) n++;
      const row = (r: number) => cells.slice(r * w + x, r * w + x + n).every((v) => v === c);
      while (y + m < h && row(y + m)) m++;
      for (let r = 0; r < m; r++) cells.fill(undefined, (y + r) * w + x, (y + r) * w + x + n);
      out.push({ x, y, w: n, h: m, c });
    }
  return out;
}

/**
 * Little cubes: `at(x, y, z)` says which colour a cell of the nx × ny × nz box has (or none). Only
 * the outside is drawn, equal neighbours as one face. Centred in x and z, y from 0 up.
 */
export function voxels(
  s: Sculpt,
  [nx, ny, nz]: V3,
  px: number | V3,
  at: (x: number, y: number, z: number) => Color | undefined,
) {
  const [kx, ky, kz] = typeof px === 'number' ? [px, px, px] : px;
  const get = (x: number, y: number, z: number) =>
    x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz ? undefined : at(x, y, z);
  const p = (x: number, y: number, z: number) => [(x - nx / 2) * kx, y * ky, (z - nz / 2) * kz];
  const n: V3 = [nx, ny, nz];
  // for each of the six sides: the axis it looks along, and the two axes of its plane
  for (const [axis, u, v, dir, k] of [
    [2, 0, 1, 1, 1],
    [2, 0, 1, -1, 0.92],
    [0, 2, 1, 1, 0.86],
    [0, 2, 1, -1, 0.82],
    [1, 0, 2, 1, 1.06],
    [1, 0, 2, -1, 0.6],
  ])
    for (let layer = 0; layer < n[axis]; layer++) {
      const cell = (a: number, b: number, q = layer) => {
        const c: V3 = [0, 0, 0];
        c[axis] = q;
        c[u] = a;
        c[v] = b;
        return c;
      };
      const faces = rects(n[u], n[v], (a, b) =>
        get(...cell(a, b, layer + dir)) === undefined ? get(...cell(a, b)) : undefined,
      );
      const side = layer + (dir > 0 ? 1 : 0);
      for (const f of faces) {
        const q = [
          p(...cell(f.x, f.y, side)),
          p(...cell(f.x + f.w, f.y, side)),
          p(...cell(f.x + f.w, f.y + f.h, side)),
          p(...cell(f.x, f.y + f.h, side)),
        ];
        // u × v looks along +z for the first pair, but along −x and −y for the others
        if (dir > 0 !== (axis === 2)) q.reverse();
        s.poly(q, tone(f.c, k));
      }
    }
}

const key = (rows: string[], x: number, y: number) => {
  const ch = rows[y]?.[x];
  return ch === undefined || ch === '.' || ch === ' ' ? undefined : ch;
};

/** Pixel art as a slab `d` thick, its middle at z = 0 and its bottom middle at the origin. */
export function relief(
  s: Sculpt,
  rows: string[],
  px: number,
  d: number,
  colors: Record<string, Color> = K,
) {
  const w = Math.max(...rows.map((r) => r.length));
  voxels(s, [w, rows.length, 1], [px, px, d], (x, y) => {
    const ch = key(rows, x, rows.length - 1 - y);
    return ch ? colors[ch] : undefined;
  });
}

/**
 * Pixel art blown up like a cushion: the further inside a pixel lies, the thicker it is (up to
 * 2 × `max` − 1 cubes). `back`: what stands behind the letters of the face, so that nobody has
 * eyes in the back of the head.
 */
export function puff(
  s: Sculpt,
  rows: string[],
  px: number,
  max: number,
  colors: Record<string, Color> = K,
  back: Record<string, string> = {},
) {
  const w = Math.max(...rows.map((r) => r.length));
  const h = rows.length;
  /** steps to the nearest empty cell */
  const deep = (x: number, y: number) => {
    for (let r = 1; r < max; r++)
      for (let b = -r; b <= r; b++)
        for (let a = -r; a <= r; a++)
          if (Math.abs(a) + Math.abs(b) <= r && !key(rows, x + a, y + b)) return r;
    return max;
  };
  const depth = rows.map((_, y) => Array.from({ length: w }, (_, x) => deep(x, y)));
  voxels(s, [w, h, 2 * max - 1], px, (x, y, z) => {
    const ch = key(rows, x, h - 1 - y);
    if (!ch || Math.abs(z - max + 1) >= depth[h - 1 - y][x]) return undefined;
    return colors[z < max - 1 && back[ch] ? back[ch] : ch];
  });
}

/** A flat picture facing +z, its bottom middle at the origin (a screen: call it in `glow`). */
export function picture(
  s: Sculpt,
  rows: string[],
  w: number,
  h: number,
  colors: Record<string, Color> = K,
) {
  const [nx, ny] = [rows[0].length, rows.length];
  const [kx, ky] = [w / nx, h / ny];
  for (const r of rects(nx, ny, (x, y) => {
    const ch = key(rows, x, y);
    return ch ? colors[ch] : undefined;
  }))
    s.panel(r.w * kx, r.h * ky, r.c, { x: (r.x + r.w / 2) * kx - w / 2, y: h - (r.y + r.h) * ky });
}

/**
 * A neon tube along a line in the x-y plane, with a hot white core. Its corners are mitred.
 * Glows by itself.
 */
export function neon(
  s: Sculpt,
  line: V2[],
  c: Color,
  { r = 0.035, z = 0, closed = false }: { r?: number; z?: number; closed?: boolean } = {},
) {
  const n = line.length;
  const dir = (a: V2, b: V2): V2 => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  };
  // the ring of the tube at each corner: four points around the line
  const rings = line.map((p, i) => {
    const before = closed || i > 0 ? dir(line[(i + n - 1) % n], p) : null;
    const after = closed || i < n - 1 ? dir(p, line[(i + 1) % n]) : null;
    const [a, b] = [before ?? after!, after ?? before!];
    const m = [-(a[1] + b[1]), a[0] + b[0]];
    const l = Math.hypot(m[0], m[1]) || 1;
    // longer in a bend, but no spikes
    const k = Math.min(2, 1 / Math.max(0.2, (m[0] * -a[1] + m[1] * a[0]) / l)) / l;
    const at = (q: number, up: number) => [
      p[0] + m[0] * k * r * q,
      p[1] + m[1] * k * r * q,
      z + up * r,
    ];
    return [at(1, 0), at(0.4, 1), at(-0.4, 1), at(-1, 0), at(0, -1)];
  });
  const core = mixColor(c, C.white, 0.72);
  s.glow(() => {
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const [a, b] = [rings[i], rings[(i + 1) % n]];
      for (let j = 0; j < 5; j++) {
        const q = (j + 1) % 5;
        s.poly([a[q], b[q], b[j], a[j]], rgb(j === 1 ? core : c));
      }
    }
    if (closed) return;
    s.poly([...rings[0]].reverse(), rgb(c));
    s.poly(rings[n - 1], rgb(c));
  });
}

/** The corners of a rectangle with cut-off corners, bottom middle at (0, 0), for tubes and frames. */
export const frameLine = (w: number, h: number, cut: number): V2[] => [
  [-w / 2 + cut, 0],
  [w / 2 - cut, 0],
  [w / 2, cut],
  [w / 2, h - cut],
  [w / 2 - cut, h],
  [-w / 2 + cut, h],
  [-w / 2, h - cut],
  [-w / 2, cut],
];

/** Points on a part of an ellipse (rad, counter-clockwise from +x). */
export const arcLine = (
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  from: number,
  to: number,
  n: number,
): V2[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / n;
    return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry];
  });

/** An outline given from the side – [z, y] points – as a slab `w` wide around x. */
export function profile(s: Sculpt, line: V2[], w: number, c: Color, x = 0, edge?: Color) {
  s.put({ x, turn: -Math.PI / 2 }, () =>
    s.extrude(line, w, c, { side: edge ?? tone(c, 0.9), back: c }),
  );
}

/** A wheel or a reel standing in the x-y plane around the origin, `d` thick, facing +z. */
export function round(
  s: Sculpt,
  r: number,
  d: number,
  c: Color,
  { sides = 12, side = tone(c, 0.8) }: { sides?: number; side?: Color } = {},
) {
  s.extrude(
    Array.from({ length: sides }, (_, i): V2 => {
      const a = ((i + 0.5) / sides) * Math.PI * 2;
      return [Math.cos(a) * r, Math.sin(a) * r];
    }),
    d,
    c,
    { side },
  );
}

// ---- pictures on screens, 16 × 12 -----------------------------------------------------------

export const SCREENS = {
  /** a rocket shoots at rocks */
  rocket: [
    'nnnnnnnnnnnnnnnn',
    'nwnnoonnnnnnnwnn',
    'nnnoaaonnnppnnnn',
    'nnnoaaonnpiipnnn',
    'nnnnoonnnpiipnnn',
    'nnnnnnnnnnppnnnn',
    'nwnnnnnyynnnnnwn',
    'nnnnnnnyynnnnnnn',
    'nnnnnnnccnnnwnnn',
    'nnwnnncwwcnnnnnn',
    'nnnnnccwwccnnnnn',
    'nnnnnpnnnnpnnnnn',
  ],
  /** a cube jumps from step to step */
  jumper: [
    'uuuuuuuuuuuuuuuu',
    'uuuuuuuuuuuuyyuu',
    'uuuuuuuuuuuuyyuu',
    'uuppuuuuuuuuuuuu',
    'uuppuuuuuugggggg',
    'uuuuuuuuuuffffff',
    'uuuuuuuuuuuuuuuu',
    'uuuuugggguuuuuuu',
    'uuuuuffffuuuuouu',
    'uuuuuuuuuuuuooou',
    'gggggguuuggggggg',
    'ffffffuuufffffff',
  ],
  /** a car drives into the sunset */
  racer: [
    'uuuuuuuuuuuuuuuu',
    'uuuuuuyyyyuuuuuu',
    'uuuuuyyyyyyuuuuu',
    'uuuuuooooooouuuu',
    'uuuuuppppppuuuuu',
    'tttttttddttttttt',
    'ffffffddddffffff',
    'tttttdddwdtttttt',
    'ffffddddddddffff',
    'tttddrrrrrddtttt',
    'ffdddrwwwrdddfff',
    'tddddkdddkddddtt',
  ],
  /** two towers of blocks */
  blocks: [
    'kkkkkkkkkkkkkkkk',
    'kkkkkkkppkkkkkkk',
    'kkkkkkppkkkkkkkk',
    'kkkkkkkkkkkkkkkk',
    'kkkkkkkkkkkkkkkk',
    'kkkkkkkkkkkkcckk',
    'kkyykkkkkkkkcckk',
    'kkyykkkkkkvvcckk',
    'kkggggkkoovvcckk',
    'kkppggkkoovvyykk',
    'kkppccccrrrryykk',
    'kkppccccrrrryykk',
  ],
  /** well done! */
  smile: [
    'nnnnnnnnnnnnnnnn',
    'nnnnnyyyyyynnnnn',
    'nnnnyyyyyyyynnnn',
    'nnnyykyyyykyynnn',
    'nnnyykyyyykyynnn',
    'nnnyyyyyyyyyynnn',
    'nnnyypyyyypyynnn',
    'nnnyykyyyykyynnn',
    'nnnyyykkkkyyynnn',
    'nnnnyyyyyyyynnnn',
    'nnnnnyyyyyynnnnn',
    'nnnnnnnnnnnnnnnn',
  ],
  /** no programme at night */
  bars: [
    'wwwyyccggppbbkkk',
    'wwwyyccggppbbkkk',
    'wwwyyccggppbbkkk',
    'wwwyyccggppbbkkk',
    'wwwyyccggppbbkkk',
    'wwwyyccggppbbkkk',
    'wwwyyccggppbbkkk',
    'wwwyyccggppbbkkk',
    'kkkkkkkkkkkkkkkk',
    'uuuuwwwwwwwwvvvv',
    'uuuuwwwwwwwwvvvv',
    'uuuuwwwwwwwwvvvv',
  ],
} satisfies Record<string, string[]>;
