/**
 * Costume pieces of "Wer bin ich?" the shop doesn't have (wigs, suits, a ball …), drawn in code on
 * character grids (shared/pixelkit.ts) and only when a figure wears them. They are drawn for the
 * front view, the only one the game shows. Placement as in shared/items.ts: the head is 40×40 art
 * pixels, the torso 24×28.
 */
import type { Item, ItemAnchors, Slot } from '../../../shared/items.ts';
import {
  at,
  disk,
  ellipse,
  grid,
  hline,
  line,
  map,
  noise,
  poly,
  put,
  rect,
  symmetric,
  vline,
  type Grid,
} from '../../../shared/pixelkit.ts';

/** Characters every piece may use; a piece adds its own (a base colour, d darker, l lighter). */
const COMMON: Record<string, string> = {
  k: '#1e1a28',
  K: '#3a3548',
  w: '#ffffff',
  W: '#d5d8e4',
  g: '#ffd23f',
  G: '#c98a1c',
  r: '#d8343c',
  R: '#96202c',
  // bare skin and its shade: the figure's colour (PLAYER_MARKS)
  s: '#ff80ff',
  S: '#ff00ff',
};
type Palette = Record<string, string>;

interface Piece extends ItemAnchors {
  slot: Slot;
  w: number;
  h: number;
  pal?: Palette;
  draw: (g: Grid) => void;
}

const BROWN = { a: '#6b4226', d: '#482a17', l: '#8f5d38' };
const GREY = { a: '#a7a5ad', d: '#7c7a86', l: '#cfcdd4' };
const WHITE = { a: '#efece4', d: '#bdb8b0', l: '#ffffff' };
const BLACK = { a: '#2e2a38', d: '#1e1a28', l: '#4b465a' };

// ----------------------------------------------------------------- on the head

/** Hair: 56 wide, the head is x 8 … 47 and starts in row 10. */
const HEAD_X = 8;
const HEAD_Y = 10;
const hair = (h: number, pal: Palette, draw: (g: Grid) => void): Piece => ({
  slot: 'hair',
  w: 56,
  h,
  pal,
  offset: [0, h - HEAD_Y],
  bevel: true,
  draw,
});
/** A hat: `sink` of its rows are over the head. */
const hat = (w: number, h: number, sink: number, pal: Palette, draw: (g: Grid) => void): Piece => ({
  slot: 'hat',
  w,
  h,
  pal,
  offset: [0, sink],
  bevel: true,
  draw,
});

/** A curl: a dark ring with light on its shoulder. */
function curl(g: Grid, x: number, y: number, r: number) {
  disk(g, x, y, r + 0.6, 'd');
  disk(g, x, y - 0.4, r - 0.4, 'a');
  disk(g, x - r * 0.3, y - r * 0.4, r * 0.35, 'l');
}

/** The long curly wig of the baroque: parted in the middle, down over the shoulders. */
const allonge = (pal: Palette) =>
  hair(64, pal, (g) => {
    for (let y = 58; y >= 12; y -= 6) {
      const out = Math.sin(((y - 12) / 46) * Math.PI) * 2;
      curl(g, 11 - out, y, 4.6);
      if (y > 40) curl(g, 14, y - 2, 3.6);
      curl(g, 6 - out, y - 3, 3.6);
    }
    for (const [x, y] of [
      [10, 13],
      [14, 8],
      [20, 5],
      [25, 7],
    ])
      curl(g, x, y, 5);
    symmetric(g);
    vline(g, 27, 3, 11, 'd');
    vline(g, 28, 3, 11, 'd');
  });

/** The powdered wig of the 18th century: smooth on top, rolls at the ears, a black ribbon. */
const powdered = (): Piece =>
  hair(46, WHITE, (g) => {
    ellipse(g, 28, 16, 22, 14, 'a');
    // the face is free
    rect(g, 12, 19, 32, 27, '.');
    for (let x = 10; x < 28; x += 4) line(g, x + 3, 5, x, 17, 'd');
    for (const y of [24, 31, 38]) {
      ellipse(g, 7, y, 6, 3.6, 'd');
      ellipse(g, 7, y - 0.6, 5.2, 2.6, 'a');
      hline(g, 4, 8, y - 2, 'l');
    }
    symmetric(g);
    rect(g, 46, 42, 3, 4, 'k');
    rect(g, 50, 42, 3, 4, 'k');
    rect(g, 48, 41, 3, 3, 'k');
  });

/** Hair that has never met a comb. */
const wild = (pal: Palette) =>
  hair(34, pal, (g) => {
    for (let i = 0; i < 26; i++) {
      const t = Math.PI * (1 + i / 25);
      const x = 28 + Math.cos(t) * 21;
      const y = 22 + Math.sin(t) * 17;
      const r = 4 + noise(i, 1) * 2.5;
      disk(g, x, y, r, 'd');
      disk(g, x, y - 1, r - 1, noise(i, 2) > 0.5 ? 'a' : 'l');
    }
    ellipse(g, 28, 14, 19, 9, 'a');
    map(g, (c, x, y) => c === 'a' && noise(x >> 1, y >> 2, 4) > 0.72 && 'd');
    rect(g, 11, 20, 34, 14, '.');
  });

/** A side parting and a full beard. */
const beard = (pal: Palette, long = false) =>
  hair(long ? 66 : 54, pal, (g) => {
    ellipse(g, 28, 15, 21, 9, 'a');
    rect(g, 7, 14, 4, 24, 'a');
    rect(g, 45, 14, 4, 24, 'a');
    rect(g, 11, 17, 34, 17, '.');
    line(g, 18, 8, 14, 16, 'd');
    // the beard, with the mouth in it
    if (long)
      poly(
        g,
        [
          [7, 32],
          [49, 32],
          [47, 48],
          [36, 60],
          [28, 66],
          [20, 60],
          [9, 48],
        ],
        'a',
      );
    else
      poly(
        g,
        [
          [7, 32],
          [49, 32],
          [48, 46],
          [40, 53],
          [16, 53],
          [8, 46],
        ],
        'a',
      );
    rect(g, 14, 30, 28, 4, '.');
    rect(g, 21, 37, 14, 5, 's');
    hline(g, 23, 32, 39, 'k');
    map(g, (c, x, y) => c === 'a' && noise(x >> 1, y >> 1, 7) > 0.7 && (y % 2 ? 'd' : 'l'));
  });

/** A hat with a brim: `crown` rows high. */
const brimmed = (crown: number, brim: number, pal: Palette, extra?: (g: Grid) => void) =>
  hat(brim, crown + 5, 5, pal, (g) => {
    const m = brim / 2;
    poly(
      g,
      [
        [m - 15, 4],
        [m - 11, 0],
        [m + 11, 0],
        [m + 15, 4],
        [m + 16, crown + 1],
        [m - 16, crown + 1],
      ],
      'a',
    );
    rect(g, m - 16, crown - 3, 32, 4, 'b');
    rect(g, 1, crown + 1, brim - 2, 3, 'a');
    hline(g, 0, brim - 1, crown + 2, 'a');
    hline(g, 2, brim - 3, crown + 3, 'd');
    extra?.(g);
  });

const HEAD: Record<string, Piece> = {
  'wig-brown': allonge(BROWN),
  'wig-powdered': powdered(),
  'wild-white': wild(WHITE),
  'wild-dark': wild(BLACK),
  'beard-brown': beard(BROWN),
  'beard-grey': beard(GREY),
  'beard-white': beard(WHITE, true),

  laurel: hat(46, 14, 11, { a: '#5d9c3a', d: '#3c6e28', l: '#8ccc58' }, (g) => {
    for (let i = 0; i < 6; i++) {
      const x = 2 + i * 3.4;
      const y = 10 - i * 1.1;
      ellipse(g, x + 1, y - 2, 1.6, 3, 'l');
      ellipse(g, x + 2, y + 1.5, 2.6, 1.5, 'a');
      put(g, x + 2, y, 'd');
    }
    symmetric(g);
    rect(g, 21, 3, 4, 3, 'g');
  }),
  bicorne: hat(54, 20, 7, { a: '#2a2738', d: '#1a1824', b: '#2f6fd0' }, (g) => {
    poly(
      g,
      [
        [0, 18],
        [8, 8],
        [20, 1],
        [34, 1],
        [46, 8],
        [54, 18],
        [40, 15],
        [14, 15],
      ],
      'a',
    );
    line(g, 1, 17, 14, 13, 'g');
    line(g, 14, 13, 39, 13, 'g');
    line(g, 39, 13, 52, 17, 'g');
    disk(g, 27, 7, 4, 'w');
    disk(g, 27, 7, 2.8, 'r');
    disk(g, 27, 7, 1.4, 'b');
  }),
  tricorne: hat(54, 19, 6, { a: '#2e2a38', d: '#1e1a28' }, (g) => {
    ellipse(g, 27, 9, 14, 8, 'a');
    poly(
      g,
      [
        [0, 6],
        [16, 11],
        [27, 8],
        [38, 11],
        [54, 6],
        [44, 18],
        [10, 18],
      ],
      'a',
    );
    line(g, 1, 7, 16, 12, 'g');
    line(g, 16, 12, 27, 9, 'g');
    line(g, 27, 9, 38, 12, 'g');
    line(g, 38, 12, 52, 7, 'g');
    ellipse(g, 27, 14, 3, 2.4, 'w');
    put(g, 25, 14, 'k');
    put(g, 28, 14, 'k');
  }),
  barett: hat(50, 18, 8, { a: '#7a2436', d: '#541724', l: '#a03a50' }, (g) => {
    ellipse(g, 25, 9, 24, 8, 'a');
    ellipse(g, 18, 6, 9, 3, 'l');
    rect(g, 4, 13, 42, 4, 'd');
    // the feather
    for (let i = 0; i < 16; i++)
      ellipse(g, 33 + i, 9 - Math.sin(i / 5) * 6, 2.4, 2, i % 3 ? 'w' : 'W');
    disk(g, 33, 12, 2, 'g');
  }),
  bowler: brimmed(11, 46, { a: '#2e2a38', d: '#1a1822', b: '#4b465a' }),
  fedora: brimmed(13, 54, { a: '#7a5230', d: '#573820', b: '#33211a' }, (g) => {
    ellipse(g, 27, 0, 5, 2.5, '.');
  }),
  slouch: brimmed(11, 54, { a: '#3f7a3c', d: '#2b552a', b: '#5b3a22' }, (g) => {
    line(g, 38, 9, 47, 0, 'r', 3);
    line(g, 38, 9, 46, 1, 'R');
  }),
  deerstalker: hat(50, 18, 9, { a: '#a07c50', d: '#76583a', l: '#c4a070' }, (g) => {
    ellipse(g, 25, 11, 20, 11, 'a');
    rect(g, 0, 13, 50, 5, '.');
    rect(g, 2, 12, 46, 3, 'd');
    map(g, (c, x, y) => c === 'a' && (x % 6 === 0 || y % 5 === 0) && 'd');
    map(g, (c, x, y) => c === 'a' && (x % 6 === 3 || y % 5 === 2) && 'l');
    rect(g, 21, 0, 8, 2, 'R');
  }),
  veil: hat(54, 66, 56, { a: '#2e2a38', d: '#1e1a28', l: '#4b465a' }, (g) => {
    ellipse(g, 27, 22, 25, 21, 'a');
    poly(
      g,
      [
        [2, 20],
        [52, 20],
        [54, 64],
        [40, 60],
        [14, 60],
        [0, 64],
      ],
      'a',
    );
    ellipse(g, 27, 32, 20, 23, 'w');
    ellipse(g, 27, 33, 16.5, 18, '.');
    rect(g, 11, 27, 32, 18, '.');
  }),
  mitre: hat(34, 30, 6, { a: '#f4efe2', d: '#cfc6b2' }, (g) => {
    poly(
      g,
      [
        [17, 0],
        [30, 12],
        [32, 30],
        [2, 30],
        [4, 12],
      ],
      'a',
    );
    rect(g, 2, 25, 30, 4, 'g');
    rect(g, 15, 5, 4, 20, 'g');
    rect(g, 9, 12, 16, 4, 'g');
    rect(g, 16, 13, 2, 2, 'r');
  }),
  headphones: hat(54, 36, 30, { a: '#2e2a38', d: '#1a1822', c: '#ff4f9a' }, (g) => {
    ellipse(g, 27, 24, 25, 23, 'a');
    ellipse(g, 27, 26, 21, 21, '.');
    rect(g, 0, 26, 54, 10, '.');
    rect(g, 1, 20, 7, 15, 'a');
    rect(g, 46, 20, 7, 15, 'a');
    rect(g, 0, 23, 2, 9, 'c');
    rect(g, 52, 23, 2, 9, 'c');
  }),
  headset: hat(54, 44, 38, { a: '#2e2a38', d: '#1a1822', c: '#43e0a0' }, (g) => {
    ellipse(g, 27, 24, 25, 23, 'a');
    ellipse(g, 27, 26, 21, 21, '.');
    rect(g, 0, 26, 54, 18, '.');
    rect(g, 1, 20, 7, 15, 'a');
    rect(g, 46, 20, 7, 15, 'a');
    rect(g, 0, 23, 2, 9, 'c');
    rect(g, 52, 23, 2, 9, 'c');
    line(g, 4, 34, 12, 41, 'K', 2);
    rect(g, 12, 39, 6, 4, 'k');
  }),
  aviator: hat(48, 44, 38, { a: '#7a4e2c', d: '#573620', l: '#9c6a40', c: '#9ad8f0' }, (g) => {
    ellipse(g, 24, 20, 23, 19, 'a');
    rect(g, 1, 20, 6, 22, 'a');
    rect(g, 41, 20, 6, 22, 'a');
    rect(g, 7, 17, 34, 27, '.');
    rect(g, 2, 9, 44, 3, 'k');
    for (const x of [16, 32]) {
      ellipse(g, x, 10, 7, 5, 'G');
      ellipse(g, x, 10, 5.4, 3.6, 'c');
      line(g, x - 2, 11, x, 8, 'w');
    }
  }),
  helmet: hat(48, 48, 42, { a: '#d8343c', d: '#96202c', l: '#f06a6a', c: '#9ad8f0' }, (g) => {
    ellipse(g, 24, 23, 24, 23, 'a');
    rect(g, 1, 23, 46, 20, 'a');
    poly(
      g,
      [
        [1, 42],
        [47, 42],
        [40, 48],
        [8, 48],
      ],
      'a',
    );
    rect(g, 21, 0, 6, 16, 'w');
    // the open visor
    rect(g, 3, 13, 42, 4, 'K');
    rect(g, 6, 17, 36, 17, '.');
    rect(g, 3, 36, 42, 3, 'w');
  }),
  bubble: hat(56, 56, 48, { a: '#e9ecf4', d: '#aab0c2', c: '#4f8fd8' }, (g) => {
    ellipse(g, 28, 28, 28, 27, 'a');
    ellipse(g, 28, 28, 22.5, 21.5, '.');
    ellipse(g, 28, 28, 24, 23, 'd');
    ellipse(g, 28, 28, 22.5, 21.5, '.');
    rect(g, 0, 23, 4, 12, 'c');
    rect(g, 52, 23, 4, 12, 'c');
    line(g, 14, 16, 18, 12, 'w', 2);
  }),
  sweatband: hat(44, 9, 12, { a: '#f4f4f8', d: '#c8ccd8' }, (g) => {
    rect(g, 1, 1, 42, 6, 'a');
    rect(g, 1, 3, 42, 2, 'r');
  }),
  kungfu: hat(52, 15, 15, { a: '#d8343c', d: '#96202c' }, (g) => {
    rect(g, 5, 2, 42, 5, 'a');
    line(g, 47, 5, 50, 13, 'a', 3);
    line(g, 45, 6, 45, 14, 'd', 2);
  }),
  hardhat: hat(48, 17, 6, { a: '#ffc52e', d: '#c98a1c', l: '#ffe07a' }, (g) => {
    ellipse(g, 24, 15, 20, 15, 'a');
    rect(g, 0, 15, 48, 2, '.');
    rect(g, 1, 12, 46, 4, 'a');
    rect(g, 20, 0, 8, 12, 'l');
    hline(g, 2, 45, 15, 'd');
  }),
};

// ----------------------------------------------------------------- on the face

const FACE: Record<string, Piece> = {
  eyemask: {
    slot: 'glasses',
    w: 40,
    h: 11,
    offset: [0, 13],
    draw: (g) => {
      rect(g, 0, 1, 40, 8, 'k');
      rect(g, 17, 7, 6, 2, '.');
      rect(g, 9, 3, 7, 5, 'w');
      rect(g, 24, 3, 7, 5, 'w');
      rect(g, 12, 3, 3, 5, 'k');
      rect(g, 26, 3, 3, 5, 'k');
    },
  },
  snout: {
    slot: 'glasses',
    w: 40,
    h: 14,
    offset: [0, 21],
    pal: { p: '#ff8fb0' },
    draw: (g) => {
      ellipse(g, 20, 2.5, 4, 2.5, 'k');
      put(g, 18, 1, 'w');
      vline(g, 20, 5, 7, 'k');
      vline(g, 19, 5, 7, 'k');
      for (const [y, to] of [
        [5, 2],
        [8, 8],
        [11, 14],
      ]) {
        line(g, 1, to - 1, 10, y - 1, 'k');
        line(g, 38, to - 1, 29, y - 1, 'k');
      }
    },
  },
  scars: {
    slot: 'glasses',
    w: 44,
    h: 34,
    offset: [0, 4],
    draw: (g) => {
      line(g, 8, 2, 14, 8, 'k');
      for (let i = 0; i < 3; i++) line(g, 8 + i * 2, 5 + i * 2, 11 + i * 2, 2 + i * 2, 'k');
      // bolts at the neck and teeth
      rect(g, 0, 25, 4, 5, 'W');
      rect(g, 40, 25, 4, 5, 'W');
      rect(g, 16, 25, 2, 4, 'w');
      rect(g, 25, 25, 2, 4, 'w');
    },
  },
};

// ------------------------------------------------------------------- clothes

interface Coat {
  /** cloth, darker, lighter */
  cloth: [string, string, string];
  sleeve?: string;
  legs?: string;
  /** what is under it */
  shirt?: string;
  vest?: string;
  neck?: 'tie' | 'bow' | 'cravat' | 'jabot' | 'open' | 'none';
  tie?: string;
  /** rows that hang over the legs */
  skirt?: number;
  /** gold braid and buttons */
  braid?: boolean;
  extra?: (g: Grid) => void;
}
/** Jackets of all centuries: a shirt front between two halves of cloth with lapels. */
function coat(o: Coat): Piece {
  const skirt = o.skirt || 0;
  const wrap = skirt ? 2 : 0;
  const w = 24 + 2 * wrap;
  const m = w / 2;
  return {
    slot: 'outfit',
    w,
    h: 28 + skirt,
    ...(wrap ? { wrap, skirt } : {}),
    bevel: true,
    limb: { sleeve: o.sleeve || o.cloth[0], legs: o.legs || o.cloth[1] },
    pal: {
      a: o.cloth[0],
      d: o.cloth[1],
      l: o.cloth[2],
      h: o.shirt || '#ffffff',
      v: o.vest || o.shirt || '#ffffff',
      t: o.tie || '#d8343c',
    },
    draw: (g) => {
      poly(
        g,
        [
          [wrap + 2, 0],
          [m + 10, 0],
          [m + 12, 2],
          [w, 28 + skirt],
          [0, 28 + skirt],
          [wrap, 2],
        ],
        'a',
      );
      if (!skirt) rect(g, 0, 2, 24, 26, 'a');
      // the front: shirt, then waistcoat; it stays open below on long coats
      poly(
        g,
        [
          [m - 6, 0],
          [m + 6, 0],
          [m + 1, 15],
          [m - 1, 15],
        ],
        'h',
      );
      if (o.vest) {
        rect(g, m - 4, 9, 8, 17, 'v');
        poly(
          g,
          [
            [m - 5, 0],
            [m + 5, 0],
            [m, 12],
          ],
          'h',
        );
        for (let y = 13; y < 25; y += 4) put(g, m, y, 'g');
      }
      if (skirt)
        poly(
          g,
          [
            [m - 1, 24],
            [m + 1, 24],
            [m + 5, 28 + skirt],
            [m - 5, 28 + skirt],
          ],
          '.',
        );
      // lapels
      line(g, m - 7, 0, m - 2, 14, 'l', 2);
      line(g, m + 6, 0, m + 1, 14, 'l', 2);
      if (!o.vest) {
        vline(g, m, 15, 27, 'd');
        put(g, m - 2, 18, o.braid ? 'g' : 'd');
        put(g, m - 2, 22, o.braid ? 'g' : 'd');
      }
      if (o.braid) {
        for (let y = 4; y < 27; y += 3) {
          put(g, m - 8, y, 'g');
          put(g, m + 7, y, 'g');
        }
        vline(g, m - 5, 15, 26 + skirt - 2, 'g');
        vline(g, m + 4, 15, 26 + skirt - 2, 'g');
      }
      switch (o.neck) {
        case 'tie':
          rect(g, m - 1, 1, 2, 2, 't');
          poly(
            g,
            [
              [m - 1, 3],
              [m + 1, 3],
              [m + 2, 11],
              [m, 14],
              [m - 2, 11],
            ],
            't',
          );
          break;
        case 'bow':
          poly(
            g,
            [
              [m - 5, 0],
              [m, 2],
              [m + 5, 0],
              [m + 5, 5],
              [m, 3],
              [m - 5, 5],
            ],
            't',
          );
          break;
        case 'cravat':
          rect(g, m - 5, 0, 10, 3, 't');
          poly(
            g,
            [
              [m - 3, 2],
              [m + 3, 2],
              [m, 8],
            ],
            't',
          );
          break;
        case 'jabot':
          for (let i = 0; i < 4; i++) {
            ellipse(g, m, 2 + i * 3, 5 - i * 0.6, 2, 'W');
            ellipse(g, m, 1.4 + i * 3, 4.6 - i * 0.6, 1.5, 'w');
          }
          break;
        case 'open':
          poly(
            g,
            [
              [m - 4, 0],
              [m + 4, 0],
              [m, 6],
            ],
            's',
          );
          break;
      }
      o.extra?.(g);
    },
  };
}

interface Shirt {
  pal: Palette;
  sleeve?: string;
  legs?: string;
  skirt?: number;
  draw: (g: Grid) => void;
}
/** Anything pulled over the head: the torso filled with `a`, then what is on it. */
const shirt = ({ pal, sleeve, legs, skirt = 0, draw }: Shirt): Piece => ({
  slot: 'outfit',
  w: skirt ? 28 : 24,
  h: 28 + skirt,
  ...(skirt ? { skirt, wrap: 2 } : {}),
  bevel: true,
  pal,
  limb: { sleeve: sleeve || pal.a, legs: legs || pal.d },
  draw: (g) => {
    if (skirt)
      poly(
        g,
        [
          [4, 0],
          [24, 0],
          [28, 28 + skirt],
          [0, 28 + skirt],
        ],
        'a',
      );
    else {
      rect(g, 2, 0, 20, 1, 'a');
      rect(g, 0, 1, 24, 27, 'a');
    }
    draw(g);
  },
});
/** A big "10", as on every playground. */
function ten(g: Grid, x: number, y: number, ch: string) {
  rect(g, x, y, 2, 9, ch);
  rect(g, x + 4, y, 6, 9, ch);
  rect(g, x + 6, y + 2, 2, 5, 'a');
}

const NAVY: Coat['cloth'] = ['#2f3e66', '#212c4a', '#485a8c'];
const CHARCOAL: Coat['cloth'] = ['#33303f', '#23212c', '#4f4b60'];
const TWEED: Coat['cloth'] = ['#7d6245', '#5a4530', '#a08260'];

const CLOTHES: Record<string, Piece> = {
  suit: coat({ cloth: NAVY, neck: 'tie' }),
  tails: coat({ cloth: CHARCOAL, neck: 'bow', tie: '#1e1a28' }),
  spysuit: coat({ cloth: CHARCOAL, neck: 'tie', tie: '#1e1a28' }),
  turtleneck: shirt({
    pal: { a: '#2e2a38', d: '#3f5c8c', l: '#4b465a' },
    draw: (g) => {
      rect(g, 6, 0, 12, 4, 'l');
      hline(g, 6, 17, 4, 'k');
    },
  }),
  glitter: coat({
    cloth: ['#c43a8c', '#8a2464', '#f07ac0'],
    legs: '#2e2a38',
    shirt: '#2e2a38',
    neck: 'open',
    extra: (g) =>
      map(g, (c, x, y) => c === 'a' && noise(x, y, 3) > 0.82 && (noise(x, y, 5) > 0.5 ? 'w' : 'g')),
  }),
  leather: coat({
    cloth: ['#2e2a38', '#1e1a28', '#5a5570'],
    legs: '#3f5c8c',
    neck: 'none',
    extra: (g) => {
      for (const [x, y] of [
        [2, 3],
        [4, 3],
        [19, 3],
        [21, 3],
        [3, 5],
        [20, 5],
      ])
        put(g, x, y, 'W');
      rect(g, 0, 25, 24, 2, 'K');
      rect(g, 10, 25, 4, 2, 'W');
    },
  }),
  showsuit: coat({ cloth: ['#e0a020', '#a87010', '#ffd060'], neck: 'bow', tie: '#7a2494' }),
  comic: coat({ cloth: CHARCOAL, vest: '#7c7a86', neck: 'bow', tie: '#d8343c', legs: '#7d6245' }),
  victorian: coat({
    cloth: ['#4a3f38', '#332b26', '#6c5d52'],
    vest: '#7a2436',
    neck: 'cravat',
    tie: '#2e2a38',
    skirt: 9,
  }),
  frockcoat: coat({
    cloth: ['#8c2f3c', '#621f2a', '#b04c58'],
    vest: '#e9dcb8',
    neck: 'jabot',
    braid: true,
    skirt: 11,
    legs: '#efece4',
  }),
  courtcoat: coat({
    cloth: ['#3f7f9c', '#2b5a70', '#66a8c4'],
    vest: '#f2d8e0',
    neck: 'jabot',
    braid: true,
    skirt: 11,
    legs: '#efece4',
  }),
  piratecoat: coat({
    cloth: ['#7a2436', '#541724', '#a03a50'],
    shirt: '#efece4',
    neck: 'open',
    braid: true,
    skirt: 10,
    legs: '#3a3548',
  }),
  tweed: coat({ cloth: TWEED, vest: '#a7a5ad', neck: 'bow', tie: '#3c6e28' }),
  capecoat: coat({
    cloth: ['#a07c50', '#76583a', '#c4a070'],
    neck: 'cravat',
    tie: '#7a2436',
    skirt: 9,
    legs: '#4a3f38',
    extra: (g) => {
      // the short cape over the shoulders
      poly(
        g,
        [
          [4, 0],
          [10, 0],
          [12, 13],
          [0, 13],
        ],
        'd',
      );
      poly(
        g,
        [
          [24, 0],
          [18, 0],
          [16, 13],
          [28, 13],
        ],
        'd',
      );
    },
  }),
  labcoat: coat({
    cloth: ['#f2f4f8', '#c8ccd8', '#ffffff'],
    shirt: '#7ab0d8',
    neck: 'tie',
    tie: '#3f5c8c',
    skirt: 9,
    legs: '#4b465a',
    extra: (g) => {
      rect(g, 18, 9, 6, 5, 'd');
      vline(g, 19, 6, 10, 'r');
      vline(g, 21, 6, 10, 'k');
    },
  }),
  uniform: coat({
    cloth: ['#2f3e66', '#212c4a', '#485a8c'],
    shirt: '#efece4',
    vest: '#efece4',
    neck: 'cravat',
    tie: '#1e1a28',
    braid: true,
    legs: '#efece4',
    extra: (g) => {
      for (const x of [0, 19]) {
        rect(g, x, 0, 5, 3, 'g');
        for (let i = 0; i < 5; i += 2) put(g, x + i, 3, 'G');
      }
      rect(g, 17, 9, 2, 3, 'r');
      disk(g, 18, 13.5, 1.6, 'g');
    },
  }),
  doublet: shirt({
    pal: { a: '#7a2436', d: '#4a3f38', l: '#a03a50' },
    draw: (g) => {
      for (let x = 3; x < 24; x += 5) vline(g, x, 6, 25, 'l');
      vline(g, 11, 6, 27, 'g');
      rect(g, 0, 23, 24, 2, 'k');
      // the ruff
      for (let i = 0; i < 6; i++) {
        ellipse(g, 2 + i * 4, 3, 2.5, 3, i % 2 ? 'W' : 'w');
        put(g, 2 + i * 4, 3, 'K');
      }
    },
  }),
  toga: shirt({
    pal: { a: '#f4efe2', d: '#cfc6b2', p: '#7a2494' },
    sleeve: '#ff80ff',
    legs: '#ff80ff',
    skirt: 15,
    draw: (g) => {
      poly(
        g,
        [
          [16, 0],
          [28, 0],
          [28, 9],
        ],
        '.',
      );
      poly(
        g,
        [
          [16, 0],
          [25, 0],
          [26, 10],
        ],
        's',
      );
      for (let i = 0; i < 5; i++) line(g, 6 + i * 2, 1, 26, 14 + i * 7, 'd');
      line(g, 15, 0, 26, 11, 'p', 2);
      rect(g, 0, 40, 28, 2, 'p');
      disk(g, 7, 3, 2, 'g');
    },
  }),
  robe: shirt({
    pal: { a: '#4a3f9c', d: '#33296e', l: '#6a5cc4' },
    skirt: 16,
    draw: (g) => {
      vline(g, 13, 0, 43, 'd');
      for (const x of [5, 9, 18, 23]) vline(g, x, 20, 43, 'd');
      rect(g, 2, 19, 24, 3, 'g');
      for (const [x, y] of [
        [7, 8],
        [20, 12],
        [6, 30],
        [21, 35],
        [16, 28],
      ]) {
        put(g, x, y, 'g');
        put(g, x - 1, y, 'g');
        put(g, x + 1, y, 'g');
        put(g, x, y - 1, 'g');
        put(g, x, y + 1, 'g');
      }
    },
  }),
  tunic: shirt({
    pal: { a: '#c9b28a', d: '#6b4a2c', l: '#e6d4b0' },
    skirt: 7,
    draw: (g) => {
      line(g, 7, 0, 16, 18, 'l', 3);
      line(g, 19, 0, 10, 18, 'l', 3);
      poly(
        g,
        [
          [10, 0],
          [18, 0],
          [14, 6],
        ],
        'd',
      );
      rect(g, 1, 19, 26, 4, 'd');
      rect(g, 12, 19, 4, 4, 'W');
    },
  }),
  nun: shirt({
    pal: { a: '#2e2a38', d: '#1e1a28', l: '#4b465a' },
    skirt: 16,
    draw: (g) => {
      ellipse(g, 14, 2, 10, 7, 'w');
      vline(g, 14, 9, 19, 'g');
      hline(g, 11, 17, 12, 'g');
      for (const x of [5, 10, 18, 23]) vline(g, x, 22, 43, 'l');
    },
  }),
  vestment: shirt({
    pal: { a: '#f4efe2', d: '#cfc6b2' },
    skirt: 16,
    draw: (g) => {
      rect(g, 8, 0, 3, 40, 'g');
      rect(g, 17, 0, 3, 40, 'g');
      rect(g, 13, 8, 2, 9, 'r');
      rect(g, 11, 10, 6, 2, 'r');
    },
  }),
  kingrobe: shirt({
    pal: { a: '#a82838', d: '#741826', l: '#cc4a58' },
    skirt: 14,
    draw: (g) => {
      rect(g, 11, 0, 6, 42, 'w');
      for (let y = 4; y < 42; y += 6) {
        put(g, 12, y, 'k');
        put(g, 15, y + 3, 'k');
      }
      rect(g, 2, 0, 24, 6, 'w');
      for (let x = 4; x < 26; x += 4) put(g, x, 2 + (x % 8 ? 2 : 0), 'k');
      rect(g, 1, 20, 26, 3, 'g');
      disk(g, 14, 9, 2.6, 'g');
    },
  }),
  jersey: shirt({
    pal: { a: '#2f6fd0', d: '#ffffff' },
    draw: (g) => {
      rect(g, 8, 0, 8, 2, 'w');
      rect(g, 0, 6, 2, 22, 'w');
      rect(g, 22, 6, 2, 22, 'w');
      ten(g, 7, 9, 'w');
    },
  }),
  keeper: shirt({
    pal: { a: '#3fae5a', d: '#2e2a38', l: '#7ade80' },
    draw: (g) => {
      for (let i = 0; i < 4; i++) {
        line(g, 0, 8 + i * 6, 12, 3 + i * 6, 'l', 2);
        line(g, 23, 8 + i * 6, 11, 3 + i * 6, 'l', 2);
      }
      rect(g, 8, 0, 8, 2, 'k');
    },
  }),
  tank: shirt({
    pal: { a: '#e07820', d: '#b85c10' },
    sleeve: '#ff80ff',
    draw: (g) => {
      rect(g, 8, 0, 8, 4, 's');
      rect(g, 0, 0, 3, 8, 's');
      rect(g, 21, 0, 3, 8, 's');
      ten(g, 7, 10, 'w');
      hline(g, 0, 23, 26, 'w');
    },
  }),
  polo: shirt({
    pal: { a: '#f4f4f8', d: '#f4f4f8', c: '#3fae5a' },
    draw: (g) => {
      poly(
        g,
        [
          [7, 0],
          [17, 0],
          [12, 7],
        ],
        's',
      );
      line(g, 6, 0, 11, 6, 'c', 2);
      line(g, 17, 0, 12, 6, 'c', 2);
      rect(g, 0, 18, 24, 3, 'c');
    },
  }),
  trunks: shirt({
    pal: { a: '#ff80ff', d: '#d8343c', l: '#ff00ff' },
    sleeve: '#ff80ff',
    draw: (g) => {
      hline(g, 5, 10, 9, 'l');
      hline(g, 13, 18, 9, 'l');
      vline(g, 12, 12, 19, 'l');
      rect(g, 0, 21, 24, 7, 'd');
      rect(g, 0, 21, 24, 3, 'g');
    },
  }),
  swimsuit: shirt({
    pal: { a: '#ff80ff', d: '#2f6fd0', l: '#ff00ff' },
    sleeve: '#ff80ff',
    legs: '#ff80ff',
    draw: (g) => {
      rect(g, 0, 20, 24, 8, 'd');
      // the medal
      line(g, 6, 0, 11, 10, 'r', 2);
      line(g, 17, 0, 12, 10, 'w', 2);
      disk(g, 12, 13, 3.4, 'G');
      disk(g, 12, 12.6, 2.6, 'g');
    },
  }),
  medal: shirt({
    pal: { a: '#f4f4f8', d: '#2f6fd0', c: '#2f6fd0' },
    draw: (g) => {
      rect(g, 0, 0, 5, 28, 'c');
      rect(g, 19, 0, 5, 28, 'c');
      line(g, 7, 0, 11, 13, 'r', 2);
      line(g, 16, 0, 12, 13, 'r', 2);
      disk(g, 12, 17, 5, 'G');
      disk(g, 12, 16.6, 4, 'g');
      rect(g, 11, 14, 2, 5, 'G');
    },
  }),
  racing: shirt({
    pal: { a: '#d8343c', d: '#a8242c', l: '#f06a6a' },
    draw: (g) => {
      rect(g, 0, 7, 24, 5, 'w');
      vline(g, 12, 0, 27, 'k');
      for (let x = 2; x < 10; x += 2) for (let y = 14; y < 18; y++) put(g, x + (y % 2), y, 'k');
      rect(g, 15, 14, 6, 4, 'g');
      rect(g, 0, 23, 24, 2, 'k');
    },
  }),
  gi: shirt({
    pal: { a: '#f4f4f8', d: '#f4f4f8', c: '#c8ccd8' },
    draw: (g) => {
      poly(
        g,
        [
          [7, 0],
          [17, 0],
          [12, 8],
        ],
        's',
      );
      line(g, 6, 0, 14, 14, 'c', 2);
      line(g, 17, 0, 9, 14, 'c', 2);
      rect(g, 0, 18, 24, 4, 'k');
      line(g, 11, 21, 8, 27, 'k', 2);
      line(g, 12, 21, 15, 27, 'k', 2);
    },
  }),
  hero: shirt({
    pal: { a: '#2f8f6a', d: '#1f6248', l: '#50b890' },
    draw: (g) => {
      poly(
        g,
        [
          [12, 4],
          [19, 9],
          [12, 17],
          [5, 9],
        ],
        'g',
      );
      poly(
        g,
        [
          [13, 5],
          [9, 11],
          [12, 11],
          [10, 16],
          [16, 9],
          [13, 9],
        ],
        'r',
      );
      rect(g, 0, 22, 24, 3, 'g');
    },
  }),
  smock: shirt({
    pal: { a: '#e6e2d4', d: '#3f5c8c', p: '#e07820', b: '#2f6fd0', c: '#3fae5a' },
    skirt: 6,
    draw: (g) => {
      poly(
        g,
        [
          [7, 0],
          [21, 0],
          [14, 6],
        ],
        'r',
      );
      rect(g, 12, 5, 4, 5, 'r');
      for (let i = 0; i < 14; i++)
        disk(g, 3 + noise(i, 1) * 22, 10 + noise(i, 2) * 22, 1 + noise(i, 3), 'rpbcg'[i % 5]);
    },
  }),
  khaki: shirt({
    pal: { a: '#c2a878', d: '#6b4a2c', l: '#ddc8a0' },
    draw: (g) => {
      poly(
        g,
        [
          [7, 0],
          [17, 0],
          [12, 7],
        ],
        's',
      );
      rect(g, 2, 9, 7, 6, 'l');
      rect(g, 15, 9, 7, 6, 'l');
      line(g, 3, 0, 20, 24, 'd', 2);
      rect(g, 0, 24, 24, 3, 'd');
      rect(g, 10, 24, 4, 3, 'g');
    },
  }),
  vest: shirt({
    pal: { a: '#7d5230', d: '#3f5c8c', l: '#a87848', c: '#d9574a' },
    sleeve: '#d9574a',
    draw: (g) => {
      rect(g, 8, 0, 8, 28, 'c');
      poly(
        g,
        [
          [5, 0],
          [19, 0],
          [12, 8],
        ],
        'g',
      );
      vline(g, 7, 0, 27, 'l');
      vline(g, 16, 0, 27, 'l');
      // the star
      poly(
        g,
        [
          [4, 9],
          [5, 12],
          [7, 12],
          [5, 14],
          [6, 17],
          [4, 15],
          [1, 17],
          [2, 14],
          [0, 12],
          [3, 12],
        ],
        'g',
      );
    },
  }),
  flight: coat({
    cloth: ['#7a4e2c', '#573620', '#d8c49a'],
    shirt: '#efece4',
    neck: 'cravat',
    tie: '#f4f4f8',
    legs: '#8a7a58',
  }),
  dungarees: shirt({
    pal: { a: '#4a78c0', d: '#345890', c: '#e8a020' },
    sleeve: '#e8a020',
    legs: '#4a78c0',
    draw: (g) => {
      rect(g, 0, 0, 24, 12, 'c');
      rect(g, 5, 7, 14, 6, 'a');
      line(g, 3, 0, 6, 8, 'a', 3);
      line(g, 19, 0, 16, 8, 'a', 3);
      put(g, 6, 9, 'g');
      put(g, 17, 9, 'g');
      rect(g, 8, 14, 8, 6, 'd');
      line(g, 11, 11, 11, 15, 'W', 2);
    },
  }),
  chefcoat: shirt({
    pal: { a: '#f4f4f8', d: '#4b465a', c: '#c8ccd8' },
    draw: (g) => {
      rect(g, 6, 0, 12, 3, 'r');
      for (let y = 6; y < 20; y += 4) {
        put(g, 8, y, 'k');
        put(g, 15, y, 'k');
      }
      vline(g, 5, 4, 18, 'c');
      rect(g, 3, 19, 18, 9, 'c');
    },
  }),
  tee: shirt({
    pal: { a: '#f2b632', d: '#3f5c8c', c: '#d8343c' },
    draw: (g) => {
      for (let y = 5; y < 28; y += 6) rect(g, 0, y, 24, 3, 'c');
      ellipse(g, 12, 0, 5, 2.5, 's');
    },
  }),
  rags: shirt({
    pal: { a: '#5a4a6c', d: '#3c3048', l: '#7a6890' },
    draw: (g) => {
      for (let x = 0; x < 24; x += 4)
        poly(
          g,
          [
            [x, 28],
            [x + 4, 28],
            [x + 2, 22],
          ],
          's',
        );
      rect(g, 4, 6, 6, 6, 'l');
      for (let i = 0; i < 3; i++) {
        put(g, 3, 6 + i * 2, 'k');
        put(g, 10, 7 + i * 2, 'k');
      }
      poly(
        g,
        [
          [8, 0],
          [16, 0],
          [12, 5],
        ],
        's',
      );
    },
  }),
  fur: shirt({
    pal: { a: '#b87a48', d: '#8a5630', l: '#f0d8b0' },
    draw: (g) => {
      map(g, (c, x, y) => c === 'a' && noise(x, y >> 1, 9) > 0.8 && 'd');
      ellipse(g, 12, 15, 8, 11, 'l');
    },
  }),
};

// ------------------------------------------------------------------- in the hand

/** Held in the hand on the right of the picture; `grip` = the pixel in the hand. */
const held = (
  w: number,
  h: number,
  grip: [number, number],
  pal: Palette,
  draw: (g: Grid) => void,
  more: ItemAnchors = {},
): Piece => ({
  slot: 'arms',
  w,
  h,
  attach: 'grip',
  pivot: grip,
  rest: 'high',
  bevel: true,
  pal,
  draw,
  ...more,
});
const LOW: ItemAnchors = { rest: 'low', depth: 'front' };

const HAND: Record<string, Piece> = {
  mic: held(9, 24, [4, 18], { a: '#8c93a8', l: '#c8ccd8' }, (g) => {
    disk(g, 4.5, 4.5, 4.5, 'a');
    map(g, (c, x, y) => c === 'a' && (x + y) % 2 === 0 && 'l');
    rect(g, 1, 8, 7, 2, 'K');
    rect(g, 2, 10, 5, 13, 'k');
    rect(g, 3, 12, 2, 2, 'r');
  }),
  baton: held(18, 20, [3, 17], { a: '#f4efe2' }, (g) => {
    line(g, 3, 17, 17, 1, 'a', 2);
    disk(g, 3, 17, 2.5, 'G');
  }),
  trophy: held(14, 28, [6, 22], {}, (g) => {
    disk(g, 7, 3.5, 3, 'g');
    poly(
      g,
      [
        [3, 7],
        [11, 7],
        [9, 19],
        [5, 19],
      ],
      'g',
    );
    vline(g, 9, 8, 18, 'G');
    rect(g, 3, 19, 8, 7, 'k');
    rect(g, 4, 21, 6, 2, 'G');
  }),
  clapper: held(
    24,
    22,
    [12, 16],
    { a: '#2e2a38' },
    (g) => {
      rect(g, 1, 8, 22, 13, 'a');
      rect(g, 1, 8, 22, 4, 'w');
      for (let x = 2; x < 22; x += 6) rect(g, x, 8, 3, 4, 'k');
      line(g, 1, 5, 21, 0, 'w', 4);
      for (let x = 3; x < 21; x += 6) rect(g, x, 5 - Math.round(x / 4), 3, 4, 'k');
      hline(g, 4, 19, 15, 'W');
      hline(g, 4, 14, 18, 'W');
    },
    LOW,
  ),
  cards: held(
    16,
    14,
    [8, 9],
    { a: '#f4f4f8', b: '#2f6fd0' },
    (g) => {
      rect(g, 3, 0, 13, 11, 'W');
      rect(g, 0, 2, 13, 11, 'a');
      rect(g, 2, 4, 4, 4, 'b');
      hline(g, 7, 11, 5, 'K');
      hline(g, 7, 11, 7, 'K');
      hline(g, 2, 11, 10, 'K');
    },
    LOW,
  ),
  cane: held(
    12,
    36,
    [8, 4],
    { a: '#6b4226' },
    (g) => {
      line(g, 8, 2, 8, 34, 'a', 2);
      line(g, 2, 1, 9, 1, 'a', 2);
      line(g, 1, 2, 1, 5, 'a', 2);
    },
    LOW,
  ),
  speech: held(
    18,
    20,
    [9, 15],
    { a: '#f4f4f8' },
    (g) => {
      rect(g, 1, 0, 16, 19, 'a');
      for (let y = 3; y < 13; y += 3) hline(g, 4, 13 - (y % 2) * 3, y, 'K');
    },
    LOW,
  ),
  megaphone: held(24, 20, [5, 13], { a: '#f4f4f8' }, (g) => {
    poly(
      g,
      [
        [4, 6],
        [20, 0],
        [20, 18],
        [4, 12],
      ],
      'a',
    );
    rect(g, 19, 0, 4, 19, 'r');
    rect(g, 1, 6, 4, 6, 'r');
    rect(g, 4, 12, 4, 7, 'k');
  }),
  scroll: held(
    20,
    22,
    [9, 16],
    { a: '#ecd9a8', d: '#b89a60' },
    (g) => {
      rect(g, 2, 2, 16, 18, 'a');
      rect(g, 0, 0, 20, 3, 'd');
      rect(g, 0, 19, 20, 3, 'd');
      for (let y = 6; y < 14; y += 3) hline(g, 5, 14 - (y % 2) * 3, y, 'd');
    },
    LOW,
  ),
  quill: held(16, 28, [4, 24], { a: '#f4f4f8', d: '#aab0c2' }, (g) => {
    for (let i = 0; i < 18; i++)
      ellipse(g, 14 - i * 0.5, 2 + i, 1 + Math.min(i, 18 - i) * 0.3, 1.5, 'a');
    line(g, 13, 2, 3, 26, 'd');
  }),
  flask: held(18, 26, [8, 10], { a: '#bfe8f4', c: '#50e080', l: '#a0ffc0' }, (g) => {
    rect(g, 6, 0, 6, 2, 'W');
    rect(g, 7, 2, 4, 7, 'a');
    poly(
      g,
      [
        [7, 8],
        [11, 8],
        [18, 24],
        [0, 24],
      ],
      'a',
    );
    poly(
      g,
      [
        [5, 14],
        [13, 14],
        [17, 23],
        [1, 23],
      ],
      'c',
    );
    disk(g, 8, 18, 1.4, 'l');
    disk(g, 12, 20, 1, 'l');
  }),
  book: held(
    20,
    18,
    [9, 13],
    { a: '#7a2436', d: '#541724' },
    (g) => {
      rect(g, 1, 0, 18, 17, 'a');
      rect(g, 1, 0, 3, 17, 'd');
      rect(g, 2, 14, 17, 2, 'w');
      rect(g, 7, 4, 9, 2, 'g');
      rect(g, 8, 8, 7, 1, 'g');
    },
    LOW,
  ),
  palette: held(
    26,
    20,
    [13, 13],
    { a: '#c89858', p: '#2f6fd0', c: '#3fae5a' },
    (g) => {
      ellipse(g, 13, 10, 13, 9.5, 'a');
      ellipse(g, 7, 14, 2.6, 2, '.');
      for (const [x, y, ch] of [
        [6, 7, 'r'],
        [11, 4, 'g'],
        [17, 4, 'p'],
        [21, 9, 'c'],
        [19, 14, 'w'],
      ] as const)
        disk(g, x, y, 2.2, ch);
    },
    LOW,
  ),
  football: held(
    18,
    18,
    [9, 13],
    { a: '#f4f4f8' },
    (g) => {
      disk(g, 9, 9, 9, 'a');
      poly(
        g,
        [
          [9, 5],
          [13, 8],
          [11, 13],
          [7, 13],
          [5, 8],
        ],
        'k',
      );
      for (const [x, y] of [
        [9, 0],
        [17, 6],
        [14, 16],
        [4, 16],
        [1, 6],
      ])
        disk(g, x, y, 2.2, 'k', 'a');
    },
    LOW,
  ),
  basketball: held(
    20,
    20,
    [10, 15],
    { a: '#e07820', d: '#4a2410' },
    (g) => {
      disk(g, 10, 10, 10, 'a');
      vline(g, 10, 0, 19, 'd');
      hline(g, 0, 19, 10, 'd');
      for (let y = 0; y < 20; y++) {
        const x = Math.round(((y - 10) / 10) ** 2 * 3);
        if (at(g, 5 - x, y) === 'a') put(g, 5 - x, y, 'd');
        if (at(g, 15 + x, y) === 'a') put(g, 15 + x, y, 'd');
      }
    },
    LOW,
  ),
  racket: held(18, 36, [8, 31], { a: '#d8343c' }, (g) => {
    ellipse(g, 9, 10, 9, 10, 'a');
    ellipse(g, 9, 10, 7, 8, 'w');
    map(g, (c, x, y) => c === 'w' && (x % 3 === 0 || y % 3 === 0 ? 'W' : 'w'));
    rect(g, 8, 20, 2, 4, 'a');
    rect(g, 7, 24, 4, 12, 'k');
  }),
  magnifier: held(18, 28, [4, 23], { a: '#c98a1c', c: '#bfe8f4' }, (g) => {
    line(g, 9, 13, 3, 25, 'k', 3);
    disk(g, 11, 7, 7, 'a');
    disk(g, 11, 7, 5.2, 'c');
    line(g, 8, 7, 11, 4, 'w', 2);
  }),
  sabre: held(14, 34, [3, 29], { a: '#dfe4f0', d: '#9aa2b8' }, (g) => {
    for (let i = 0; i < 26; i++) rect(g, 4 + Math.round((i / 26) ** 2 * 7), 26 - i, 3, 1, 'a');
    rect(g, 0, 25, 9, 2, 'g');
    rect(g, 2, 27, 4, 6, 'k');
  }),
  sword: held(12, 36, [1, 31], { a: '#dfe4f0', d: '#9aa2b8' }, (g) => {
    poly(
      g,
      [
        [6, 0],
        [8, 3],
        [8, 27],
        [4, 27],
        [4, 3],
      ],
      'a',
    );
    vline(g, 6, 4, 26, 'd');
    rect(g, 0, 27, 12, 2, 'g');
    rect(g, 4, 29, 4, 6, 'R');
  }),
  axe: held(18, 34, [2, 28], { a: '#8f5d38', c: '#c3cad6', d: '#7a8496' }, (g) => {
    rect(g, 4, 2, 3, 32, 'a');
    poly(
      g,
      [
        [6, 4],
        [14, 0],
        [17, 8],
        [14, 16],
        [6, 12],
      ],
      'c',
    );
    line(g, 15, 1, 16, 14, 'd');
  }),
  wrench: held(12, 28, [5, 22], { a: '#aab4c8', d: '#7a8496' }, (g) => {
    disk(g, 6, 5, 5.5, 'a');
    rect(g, 4, 0, 4, 6, '.');
    rect(g, 4, 9, 4, 18, 'a');
  }),
  spoon: held(10, 32, [4, 26], { a: '#c89858', d: '#8f5d38' }, (g) => {
    ellipse(g, 5, 6, 4.5, 6, 'a');
    ellipse(g, 5, 6, 2.6, 4, 'd');
    rect(g, 4, 11, 2, 20, 'a');
  }),
  lolly: held(14, 28, [6, 23], { a: '#ff7aa8' }, (g) => {
    rect(g, 6, 12, 2, 16, 'W');
    disk(g, 7, 7, 7, 'a');
    disk(g, 7, 7, 4.6, 'w');
    disk(g, 7, 7, 2.4, 'a');
  }),
  bag: held(
    20,
    20,
    [10, 3],
    { a: '#7d5230', d: '#573820' },
    (g) => {
      rect(g, 6, 0, 8, 4, 'd');
      rect(g, 8, 2, 4, 2, '.');
      rect(g, 0, 4, 20, 15, 'a');
      rect(g, 0, 10, 20, 2, 'd');
      rect(g, 8, 9, 4, 4, 'g');
    },
    LOW,
  ),
  goldbag: held(
    18,
    20,
    [8, 6],
    { a: '#b08a58', d: '#7a5a34' },
    (g) => {
      ellipse(g, 9, 13, 9, 7, 'a');
      rect(g, 6, 2, 6, 6, 'a');
      rect(g, 5, 6, 8, 2, 'd');
      disk(g, 9, 13, 3.5, 'g');
      vline(g, 9, 11, 15, 'G');
    },
    LOW,
  ),
};

export const PIECES: Record<string, Piece> = { ...HEAD, ...FACE, ...CLOTHES, ...HAND };

function paint({ w, h, pal, draw }: Piece): string {
  const g = grid(w, h);
  draw(g);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const colors = { ...COMMON, ...pal };
  g.forEach((row, y) =>
    row.forEach((ch, x) => {
      if (!colors[ch]) return;
      ctx.fillStyle = colors[ch];
      ctx.fillRect(x, y, 1, 1);
    }),
  );
  return c.toDataURL();
}

/** Is it a piece of this game (else: an item of the shop)? */
export const isPiece = (name: string): boolean => name in PIECES;
/** The catalog entry of a piece, its picture painted. */
export function pieceItem(name: string): Omit<Item, 'price'> {
  const { w: _w, h: _h, pal: _pal, draw: _draw, slot, ...anchors } = PIECES[name];
  return { ...anchors, id: `whoami-${name}`, slot, name, url: paint(PIECES[name]), unlock: null };
}
