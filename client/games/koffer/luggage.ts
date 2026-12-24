/** Pixel art of Übergepäck: the luggage cell by cell (a piece stays recognizable when it was cut), and the plane. */
import { E, kindOf, N, pieceCells, S, sizeOf, TAG, W } from '/shared/games/koffer.js';

/** art pixels per cell */
export const C = 16;

type G = CanvasRenderingContext2D;
type Paint = (g: G, tag: boolean) => void;

/** A canvas; `opaque`: every pixel gets painted, so the page below never shines through. */
export function sheet(w: number, h: number, opaque = false): [HTMLCanvasElement, G] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { alpha: !opaque })!;
  g.imageSmoothingEnabled = false;
  return [c, g];
}

const box = (g: G, color: string, x: number, y: number, w: number, h: number) => {
  g.fillStyle = color;
  g.fillRect(x, y, w, h);
};
const ribs =
  (color: string): Paint =>
  (g) => {
    for (const x of [3, 7, 11]) box(g, color, x, 0, 2, C);
  };
const straps =
  (color: string): Paint =>
  (g) => {
    for (const x of [3, 11]) box(g, color, x, 0, 2, C);
  };
const both =
  (...p: Paint[]): Paint =>
  (g, tag) =>
    p.forEach((f) => f(g, tag));
/** the one cell with the label: a sticker, a clasp, a face */
const label =
  (rows: string[], colors: Record<string, string>): Paint =>
  (g, tag) => {
    if (!tag) return;
    const x0 = Math.round((C - rows[0].length) / 2);
    const y0 = Math.round((C - rows.length) / 2);
    rows.forEach((r, y) =>
      [...r].forEach((c, x) => {
        if (colors[c]) box(g, colors[c], x0 + x, y0 + y, 1, 1);
      }),
    );
  };

/** By kind: colour, light edge, dark edge, what is on it. */
const LOOKS: [base: string, light: string, dark: string, paint: Paint][] = [
  // handbag
  [
    '#ff6fae',
    '#ffb0d3',
    '#b8336f',
    label(['..yyyy..', '.y....y.', '.y....y.', 'dddddddd', '...yy...', '...yy...'], {
      y: '#ffd23f',
      d: '#d94f8c',
    }),
  ],
  // trolley
  [
    '#2fb8ad',
    '#7ae8de',
    '#167a74',
    both(ribs('#25978e'), label(['wwwwww', 'wrrrrw', 'wwwwww'], { w: '#f4f0ff', r: '#ff4057' })),
  ],
  // backpack
  [
    '#5cab46',
    '#97dc7c',
    '#33702a',
    both(
      (g) => box(g, '#4b9138', 0, 9, C, 2),
      label(['nnnnnnnn', 'n......n', 'n..yy..n', 'n......n', 'nnnnnnnn'], {
        n: '#2c5f24',
        y: '#ffd23f',
      }),
    ),
  ],
  // duffel
  ['#f08a34', '#ffc07a', '#a8551a', both((g) => box(g, '#fff0d8', 0, 6, C, 3), straps('#7a3d12'))],
  // suitcase
  [
    '#9a6238',
    '#cf9a66',
    '#5e371c',
    both(
      straps('#6d4122'),
      label(['.rrrr.', 'rwwwwr', 'rwrrwr', 'rwwwwr', '.rrrr.'], { r: '#e0443e', w: '#fff4e2' }),
    ),
  ],
  // golf bag
  [
    '#c23b55',
    '#f0819a',
    '#7a1d33',
    both(
      (g) => box(g, '#f4f0ff', 0, 12, C, 2),
      label(['.www.', 'wwwww', 'wwdww', 'wwwww', '.www.'], { w: '#f4f0ff', d: '#c9bfe8' }),
    ),
  ],
  // guitar case
  [
    '#3c4f94',
    '#7c92dc',
    '#1f2b5a',
    label(['...yy', '...y.', '...y.', '.yyy.', 'yyyy.', '.yy..'], { y: '#ffd23f' }),
  ],
  // parcel
  [
    '#d3a268',
    '#f0cd9d',
    '#8f6533',
    both(
      (g) => box(g, '#ebd3a4', 6, 0, 4, C),
      label(['r.r.r', 'r.r.r', 'r.rrr', 'rrr.r'], { r: '#8a4a26' }),
    ),
  ],
  // hard case
  ['#8a55d6', '#c4a0ff', '#4f2a8c', ribs('#7443ba')],
  // trunk
  [
    '#d9a21b',
    '#ffe07a',
    '#8a620a',
    both(
      (g) => {
        box(g, '#7a4b1e', 0, 4, C, 1);
        box(g, '#7a4b1e', 0, 11, C, 1);
      },
      label(['kkkk', 'kyyk', 'kyyk', 'kkkk'], { k: '#3a2408', y: '#f4f0ff' }),
    ),
  ],
  // surfboard
  [
    '#e8f7ff',
    '#ffffff',
    '#7fb4cc',
    (g) => {
      box(g, '#ff4f9a', 0, 5, C, 2);
      box(g, '#3ee0d0', 0, 9, C, 2);
    },
  ],
  // bike
  [
    '#3a3f52',
    '#6a7190',
    '#1c1f2c',
    (g) => {
      g.strokeStyle = '#a8f04a';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(8, 8, 4.5, 0, Math.PI * 2);
      g.stroke();
      box(g, '#f4f0ff', 7, 7, 2, 2);
    },
  ],
  // double bass
  [
    '#a5411f',
    '#e07c4a',
    '#5c1f0c',
    (g) => {
      box(g, '#f3d9a4', 6, 0, 1, C);
      box(g, '#f3d9a4', 9, 0, 1, C);
    },
  ],
  // cactus
  [
    '#3f9e4c',
    '#7fdc82',
    '#1f6130',
    (g) => {
      for (const [x, y] of [
        [3, 3],
        [11, 5],
        [6, 9],
        [12, 12],
        [3, 13],
      ])
        box(g, '#eaffd0', x, y, 1, 2);
    },
  ],
];

const cells = new Map<number, HTMLCanvasElement>();

/** One cell of luggage: its edges only where the piece ends. */
export function cellArt(cell: number): HTMLCanvasElement {
  let c = cells.get(cell);
  if (c) return c;
  const [canvas, g] = sheet(C, C);
  const [base, light, dark, paint] = LOOKS[kindOf(cell)] ?? LOOKS[0];
  const open = (side: number) => !(cell & side);
  box(g, base, 0, 0, C, C);
  paint(g, !!(cell & TAG));
  // inside the outline: light from the top left
  if (open(S)) box(g, dark, 0, C - 3, C, 2);
  if (open(E)) box(g, dark, C - 3, 0, 2, C);
  if (open(N)) box(g, light, 0, 1, C, 2);
  if (open(W)) box(g, light, 1, 0, 2, C);
  const ink = '#1a1026';
  if (open(N)) box(g, ink, 0, 0, C, 1);
  if (open(S)) box(g, ink, 0, C - 1, C, 1);
  if (open(W)) box(g, ink, 0, 0, 1, C);
  if (open(E)) box(g, ink, C - 1, 0, 1, C);
  // round corners
  const corners: [number, number, number, number][] = [
    [N | W, 0, 0, 1],
    [N | E, C - 1, 0, -1],
    [S | W, 0, C - 1, 1],
    [S | E, C - 1, C - 1, -1],
  ];
  for (const [sides, x, y, dx] of corners) {
    if (cell & sides) continue;
    g.clearRect(x, y, 1, 1);
    box(g, ink, x + dx, y ? y - 1 : 1, 1, 1);
  }
  c = canvas;
  cells.set(cell, c);
  return c;
}

/** A whole piece as a picture (what comes next). */
export function pieceArt(kind: number): HTMLCanvasElement {
  const [w, h] = sizeOf(kind, 0);
  const [canvas, g] = sheet(w * C, h * C);
  for (const [x, y, cell] of pieceCells(kind, 0)) g.drawImage(cellArt(cell), x * C, y * C);
  return canvas;
}

/** The plane: tail (with the hold's door) on the left, nose on the right. The belt meets it at DOOR. */
export const PLANE = { w: 200, h: 124, door: 30, belt: 100 };

export function planeArt(color: string): HTMLCanvasElement {
  const [canvas, g] = sheet(PLANE.w, PLANE.h);
  const ink = '#1a1026';
  const poly = (fill: string, pts: number[][]) => {
    g.fillStyle = fill;
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.fill();
  };
  // the fin
  poly(ink, [
    [8, 0],
    [36, 0],
    [66, 42],
    [22, 42],
  ]);
  poly(color, [
    [11, 2],
    [34, 2],
    [62, 41],
    [24, 41],
  ]);
  // the body, row by row: round at the nose, tapered at the tail
  const top = 38;
  const bottom = 108;
  for (let y = top; y <= bottom; y++) {
    const v = (y - top) / (bottom - top);
    const nose = Math.round(PLANE.w - 4 - 46 * Math.abs(v - 0.62) ** 1.7 * 2.2);
    const tail = Math.round(v < 0.35 ? 12 : 12 + (v - 0.35) * 14);
    const edge = y === top || y === bottom;
    box(g, ink, tail, y, nose - tail, 1);
    if (edge) continue;
    box(
      g,
      v < 0.12 ? '#ffffff' : v < 0.72 ? '#e9e6f6' : '#b9b3d4',
      tail + 1,
      y,
      nose - tail - 2,
      1,
    );
    if (v > 0.5 && v < 0.6) box(g, color, tail + 1, y, nose - tail - 2, 1);
  }
  // cockpit
  box(g, ink, 160, 56, 22, 10);
  box(g, '#8fe3ff', 161, 57, 9, 8);
  box(g, '#8fe3ff', 172, 57, 8, 8);
  // wing and engine
  poly(ink, [
    [88, 88],
    [138, 88],
    [104, 116],
    [66, 116],
  ]);
  poly('#cfc9e4', [
    [90, 89],
    [135, 89],
    [103, 115],
    [69, 115],
  ]);
  box(g, ink, 108, 98, 30, 16);
  box(g, '#8f88b0', 109, 99, 28, 14);
  box(g, color, 131, 99, 6, 14);
  // wheels
  for (const x of [62, 150]) {
    box(g, ink, x, 110, 10, 12);
    box(g, '#6a6388', x + 3, 113, 4, 5);
  }
  // the hold's door
  box(g, ink, PLANE.door - 1, 74, 30, 28);
  box(g, '#2a1d4f', PLANE.door, 75, 28, 26);
  return canvas;
}
/** where the windows are: they light up as the plane fills */
export const WINDOWS = { x: 34, y: 56, step: 10, n: 12 };
