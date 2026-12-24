// Things for the hands, wings & capes and shoes, for women.
import {
  SKIN,
  bow,
  flower,
  frames,
  heart,
  noise,
  pic,
  sparkle,
  tint,
  type ItemArt,
  type Pic,
} from './kit.ts';

type Paint = (p: Pic, frame: number) => void;
type More = Record<string, unknown>;
const GOLD = '#ffd23f';

/** Something held: `grip` is the pixel in the hand. `back`: what is on its other side (drawn as from
 * the front, it is mirrored with the arm). */
export function held(
  id: string,
  de: string,
  en: string,
  [w, h]: [number, number],
  grip: [number, number],
  fn: Paint,
  { n = 1, back, ...meta }: { n?: number; back?: Paint } & More = {},
): ItemArt {
  const art = frames(n, w, h, fn);
  return {
    id: `arms-${id}`,
    de,
    en,
    meta: { bevel: true, ...(n > 1 ? { frames: n } : {}), attach: 'grip', pivot: grip, ...meta },
    front: art,
    back: back ? frames(n, w, h, back) : art,
  };
}
const BANGLES = [GOLD, '#ff5a9a', '#3ee0d0', GOLD];

export const ARMS: ItemArt[] = [
  held('handbag', 'Designer-Handtasche', 'Designer handbag', [18, 20], [8, 2], (p) => {
    for (let a = 0; a <= 12; a++) {
      const t = (a / 12) * Math.PI;
      p.r(Math.round(8 - Math.cos(t) * 5), Math.round(8 - Math.sin(t) * 7), 2, 2, '#8a4a2a');
    }
    p.r(1, 9, 16, 10, '#c8783a');
    p.r(0, 11, 18, 8, '#c8783a');
    for (let y = 12; y < 18; y += 3)
      for (let x = 2; x < 17; x += 4) p.p(x + (y % 2 ? 2 : 0), y, '#f0c080');
    p.r(0, 18, 18, 1, '#8a4a2a');
    p.r(7, 11, 4, 3, GOLD);
  }),
  held(
    'bouquet',
    'Brautstrauß',
    'Bridal bouquet',
    [22, 26],
    [10, 21],
    (p) => {
      p.r(9, 14, 4, 12, '#4a9a3a');
      p.r(8, 17, 6, 2, '#ffffff');
      p.ell(11, 9, 10, 8, '#5ab04a');
      for (const [x, y, c] of [
        [5, 7, '#ff6a9a'],
        [11, 4, '#ffffff'],
        [17, 7, '#ff9ac0'],
        [8, 11, '#ffffff'],
        [14, 11, '#ff6a9a'],
        [4, 12, '#ff9ac0'],
        [18, 12, '#ffffff'],
        [11, 8, '#ffc93a'],
      ] as const)
        flower(p, x, y, c, c === '#ffc93a' ? '#a85a1a' : GOLD);
    },
    { rest: 'high' },
  ),
  held(
    'magicwand',
    'Feen-Zauberstab',
    'Fairy wand',
    [21, 32],
    [10, 27],
    (p, f) => {
      p.r(10, 12, 2, 20, '#e8d8ff');
      for (let y = 16; y < 32; y += 4) p.r(10, y, 2, 2, '#c88aff');
      p.spr(
        4,
        3,
        [
          '......yy.....',
          '.....yyyy....',
          '.....yyyy....',
          'yyyyyyyyyyyyy',
          '.yyyyyyyyyyy.',
          '..yyyyyyyyy..',
          '...yyyyyyy...',
          '...yyyyyyy...',
          '..yyyy.yyyy..',
          '..yy.....yy..',
        ],
        { y: GOLD },
      );
      p.r(9, 7, 3, 3, '#fff6c0');
      for (const [x, y, k] of [
        [2, 3, 0],
        [18, 5, 1],
        [16, 16, 2],
        [3, 15, 3],
        [19, 11, 0],
        [1, 9, 2],
      ])
        if (k === f) sparkle(p, x, y, '#ffffff');
        else if ((k + 1) % 4 === f) p.p(x, y, '#ff9ae0');
    },
    { rest: 'high', n: 4, frameMs: 150, tier: 'rare' },
  ),
  held(
    'fan',
    'Spitzen-Fächer',
    'Lace fan',
    [32, 20],
    [16, 17],
    (p) => {
      for (let y = 0; y < 17; y++)
        for (let x = 0; x < 32; x++) {
          const dx = x - 15.5;
          const dy = 17 - y;
          const r = Math.hypot(dx, dy);
          if (r > 16 || r < 3) continue;
          const rib = Math.floor((Math.atan2(dy, dx) / Math.PI) * 11 + 0.3) % 2;
          const lace = r > 14.5 || (r > 12 && (x + y) % 2);
          p.p(x, y, lace ? '#ffe4ee' : rib ? '#e03a5a' : '#b01c3a');
        }
      p.r(14, 14, 4, 6, '#3a2420');
    },
    { rest: 'high', depth: 'front' },
  ),
  {
    id: 'arms-operagloves',
    de: 'Opernhandschuhe mit Perlen',
    en: 'Opera gloves with pearls',
    meta: { attach: 'forearm', sides: 'both', limb: { sleeve: '#2a2238', hand: '#2a2238' } },
    front: pic(8, 3, (p) => {
      for (let x = 0; x < 8; x++) p.p(x, 1, x % 2 ? '#fff6ec' : '#d8c8c0');
      p.r(0, 0, 8, 1, '#4a3e60');
    }),
    back: pic(8, 3, (p) => {
      for (let x = 0; x < 8; x++) p.p(x, 1, x % 2 ? '#fff6ec' : '#d8c8c0');
    }),
  },
  {
    id: 'arms-bangles',
    de: 'Klimper-Armreifen',
    en: 'Jingling bangles',
    meta: { bevel: true, attach: 'forearm', sides: 'both' },
    front: pic(10, 8, (p) =>
      BANGLES.forEach((c, i) => {
        p.r(i % 2, i * 2, 10 - (i % 2) * 2, 1, c);
        p.p(3 + i, i * 2, '#ffffff');
      }),
    ),
    back: pic(10, 8, (p) =>
      BANGLES.forEach((c, i) => p.r(i % 2, i * 2, 10 - (i % 2) * 2, 1, tint(c, -0.15))),
    ),
  },
  held(
    'parasol',
    'Spitzen-Sonnenschirm',
    'Lace parasol',
    [40, 42],
    [20, 37],
    (p) => {
      p.r(19, 2, 2, 38, '#a8703a');
      p.r(17, 39, 4, 2, '#a8703a');
      for (let y = 2; y < 17; y++) {
        const half = Math.round(19 * Math.sqrt(1 - ((17 - y) / 16) ** 2));
        for (let x = 20 - half; x < 20 + half; x++) {
          const u = Math.floor(((x - 20) / Math.max(1, half)) * 3 + 3);
          p.p(x, y, y > 13 ? '#ffffff' : u % 2 ? '#ffb8d8' : '#fff0f8');
        }
      }
      for (let x = 2; x < 39; x += 4) p.r(x, 17, 2, 2, '#ffffff');
      p.r(19, 0, 2, 3, GOLD);
    },
    { rest: 'high' },
  ),
  held(
    'bagdog',
    'Chihuahua in der Handtasche',
    'Chihuahua in a handbag',
    [24, 26],
    [12, 18],
    (p, f) => {
      const look = f === 1 ? 1 : 0;
      // ears, head, eyes that look around
      p.line(4 + look, 1, 8, 7, '#c88a4a', 3);
      p.line(17 + look, 1, 13, 7, '#c88a4a', 3);
      p.ell(12 + look, 8, 6, 6, '#e8b878');
      for (const x of [8, 14])
        if (f === 2) p.r(x, 8, 3, 1, '#2a1a14');
        else {
          p.r(x + look, 6, 3, 3, '#2a1a14');
          p.p(x + 1 + look, 6, '#ffffff');
        }
      p.r(11 + look, 10, 3, 2, '#5a3020');
      if (f === 3) p.r(12, 12, 2, 2, '#ff7a9a');
      p.r(1, 14, 22, 11, '#ff7ab0');
      p.r(0, 16, 24, 8, '#ff7ab0');
      p.r(0, 14, 24, 2, '#d84a86');
      heart(p, 5, 20, '#ffffff');
      heart(p, 19, 20, '#ffffff');
    },
    { n: 4, frameMs: 420, tier: 'epic' },
  ),
  held(
    'cosmo',
    'Cosmopolitan',
    'Cosmopolitan',
    [18, 20],
    [8, 15],
    (p) => {
      for (let y = 4; y < 12; y++) {
        const half = 8 - (y - 4);
        p.r(9 - half, y, half * 2, 1, y < 6 ? '#e8f4ff' : '#ff5a7a');
        p.p(9 - half, y, '#ffffff');
      }
      p.r(8, 12, 2, 6, '#dceaf8');
      p.r(5, 18, 8, 2, '#ffffff');
      p.ell(14, 4, 3.4, 3.4, '#6fdc4a');
      p.ell(14, 4, 2, 2, '#d0ffa0');
    },
    { rest: 'high' },
  ),
  held('shopping', 'Shoppingtüten', 'Shopping bags', [26, 24], [12, 2], (p) => {
    for (const [x, y, w, h, c] of [
      [0, 8, 12, 14, '#ff6ab0'],
      [14, 7, 12, 13, '#3ee0d0'],
      [7, 11, 13, 13, '#fff2f8'],
    ] as const) {
      p.line(x + 2, y, 11, 2, tint(c, -0.4));
      p.line(x + w - 3, y, 13, 2, tint(c, -0.4));
      p.r(x, y, w, h, c);
      p.r(x + w - 2, y, 2, h, tint(c, -0.2));
    }
    heart(p, 13, 17, '#ff4f9a');
    p.r(2, 13, 4, 1, '#ffffff');
    p.r(21, 11, 3, 1, '#ffffff');
  }),
];

/** Wings, scarves and trains: hang on the back, `up` rows above the shoulders; x = 0 the middle. */
export function cape(
  id: string,
  de: string,
  en: string,
  [w, h, up]: [number, number, number],
  front: Paint,
  { n = 1, sideW = 16, side, ...meta }: { n?: number; sideW?: number; side?: Paint } & More = {},
): ItemArt {
  const art = frames(n, w, h, (p, i) => front(p.origin(w / 2, up), i));
  return {
    id: `cape-${id}`,
    de,
    en,
    meta: { bevel: true, ...(n > 1 ? { frames: n } : {}), ...meta, offset: [0, -up] },
    // drawn from behind; in front of the viewer left and right change places
    front: art.map((p) => p.mirrored()),
    back: art,
    // from the side: a picture of its own (x < 0 is behind the back), else one half, squeezed,
    // sticking out behind
    side: art.map((p, i) => {
      if (side) return frames(1, sideW, h, (q) => side(q.origin(sideW, up), i))[0];
      const [o] = frames(1, sideW, h, () => {});
      for (let y = 0; y < h; y++)
        for (let x = 0; x < sideW; x++)
          o.d[y * sideW + x] = p.d[y * w + Math.floor(((x + 0.5) * (w / 2)) / sideW)];
      return o;
    }),
  };
}

export const CAPES: ItemArt[] = [
  cape(
    'fairywings',
    'Feenflügel',
    'Fairy wings',
    [60, 44, 14],
    (p, f) => {
      const open = [0, 1, 2, 1][f];
      for (const d of [-1, 1]) {
        p.ell(d * (16 - open), -2, 12 - open, 11, '#6ad0c8');
        p.ell(d * (16 - open), -2, 10 - open, 9, '#c8fff4');
        p.ell(d * (13 - open), 16, 9 - open, 10, '#a88ae0');
        p.ell(d * (13 - open), 16, 7 - open, 8, '#e4d4ff');
        p.line(d * 3, 5, d * (24 - 2 * open), -8, '#6ad0c8');
        p.line(d * 3, 6, d * (24 - 2 * open), 0, '#6ad0c8');
        p.line(d * 3, 8, d * (17 - 2 * open), 22, '#a88ae0');
        const [sx, sy] = [
          [20, -6],
          [14, 18],
          [18, 2],
          [10, 20],
        ][f];
        sparkle(p, d * sx, sy);
      }
      p.r(-3, 2, 6, 10, '#a88ae0');
    },
    { n: 4, frameMs: 140, tier: 'epic', sideW: 20 },
  ),
  cape(
    'monarch',
    'Schmetterlingsflügel',
    'Butterfly wings',
    [64, 46, 14],
    (p) => {
      for (const d of [-1, 1]) {
        p.ell(d * 17, -1, 14, 12, '#1e1420');
        p.ell(d * 17, -1, 12, 10, '#ff8a2a');
        p.ell(d * 14, 18, 11, 11, '#1e1420');
        p.ell(d * 14, 18, 9, 9, '#ffb03a');
        for (const [x, y] of [
          [27, -7],
          [29, -2],
          [28, 3],
          [22, -11],
          [22, 24],
          [17, 28],
          [24, 18],
        ])
          p.ell(d * x, y, 1.2, 1.2, '#ffffff');
        p.line(d * 3, 6, d * 24, -8, '#1e1420');
        p.line(d * 3, 6, d * 28, 1, '#1e1420');
        p.line(d * 3, 9, d * 19, 26, '#1e1420');
        p.line(d * 3, 9, d * 23, 16, '#1e1420');
      }
      p.r(-2, -2, 4, 18, '#1e1420');
    },
    { tier: 'rare', sideW: 20 },
  ),
  cape(
    'boa',
    'Federboa',
    'Feather boa',
    [48, 40, 4],
    (p) => {
      const fluff = (x: number, y: number) => {
        p.ell(x, y, 4.5, 4, '#ff4fb0');
        for (let i = 0; i < 6; i++)
          p.p(
            x - 4 + noise(Math.round(x) + i, Math.round(y)) * 8,
            y - 3 + noise(Math.round(y), Math.round(x) + i) * 6,
            i % 2 ? '#ffa0d8' : '#c82a80',
          );
      };
      for (let i = 0; i <= 10; i++) fluff(-16 + i * 3.2, 1);
      for (let i = 0; i < 10; i++) {
        fluff(-18 - (i % 2), 3 + i * 3);
        if (i < 8) fluff(18 + (i % 2), 3 + i * 3);
      }
    },
    { sideW: 10 },
  ),
  cape(
    'lacetrain',
    'Spitzen-Schleppe',
    'Lace train',
    [56, 48, 0],
    (p) => {
      for (let y = 0; y < 48; y++) {
        const half = Math.round(9 + 18 * (y / 48) ** 1.3);
        for (let x = -half; x < half; x++) {
          const hole = (x + (Math.floor(y / 3) % 2) * 2 + 60) % 4 === 0 && y % 3 === 1;
          if (y > 45 && (x + 60) % 4 === 0) continue;
          p.p(x, y, hole ? '#c4b4dc' : (x + 60) % 9 === 0 ? '#ddd2ee' : '#f8f4ff');
        }
      }
      for (let i = -3; i < 4; i++) flower(p, i * 7, 41, '#ffffff', '#e8c8ff');
    },
    { tier: 'rare', sideW: 14 },
  ),
  cape(
    'peacock',
    'Pfauenrad',
    'Peacock fan',
    [68, 48, 20],
    (p) => {
      for (let ring = 0; ring < 3; ring++) {
        const n = [11, 9, 7][ring];
        const r = [31, 23, 15][ring];
        for (let a = 0; a < n; a++) {
          const t = (Math.PI * a) / (n - 1);
          const x = -Math.cos(t) * r * 0.95;
          const y = 14 - Math.sin(t) * r * 0.95;
          p.line(0, 14, x, y, '#1a7a5a', 2);
          p.ell(x, y, 4, 4.6, '#2ab07a');
          p.ell(x, y, 2.8, 3.2, '#d8b83a');
          p.ell(x, y, 1.7, 2, '#2a4ae0');
        }
      }
      p.ell(0, 12, 7, 8, '#1a7a5a');
    },
    { tier: 'epic', sideW: 16 },
  ),
  cape(
    'silkshawl',
    'Seidenschal mit Fransen',
    'Silk shawl with fringes',
    [50, 34, 1],
    (p) => {
      for (let y = 0; y < 33; y++) {
        const half = Math.round(y < 27 ? 24 - Math.max(0, y - 8) * 0.9 : 7);
        for (let x = -half; x < half; x++) {
          if (y > 26 && (x + 60) % 2) continue;
          const edge = half - Math.abs(x + 0.5) < 2;
          p.p(x, y, edge ? '#ffe0a0' : (x + y + 60) % 8 === 0 ? '#4aa8b8' : '#2a7a92');
        }
      }
      for (const [x, y] of [
        [-12, 6],
        [0, 9],
        [12, 6],
        [-5, 17],
        [6, 17],
      ])
        flower(p, x, y, '#ff8a7a', '#ffe0a0');
    },
    { sideW: 8 },
  ),
];

/** Shoes: drawn for the left foot, the toe to the left; the leg is the columns 3 … 10 (a longer toe
 * moves them: `pivot`). `back`: the
 * heel, from behind. */
export function shoe(
  id: string,
  de: string,
  en: string,
  [w, h]: [number, number],
  fn: Paint,
  { n = 1, back, ...meta }: { n?: number; back: Paint } & More,
): ItemArt {
  const art = frames(n, w, h, fn);
  return {
    id: `boots-${id}`,
    de,
    en,
    meta: { bevel: true, ...(n > 1 ? { frames: n } : {}), pivot: [3, h], ...meta },
    front: art,
    back: frames(n, w, h, back),
    // from the side the avatar walks to the right
    side: art.map((p) => p.mirrored()),
  };
}

export const BOOTS: ItemArt[] = [
  shoe(
    'pumps',
    'Pinke Pumps',
    'Pink pumps',
    [12, 8],
    (p) => {
      p.r(3, 0, 8, 4, SKIN);
      p.r(7, 1, 4, 4, '#ff4f9a');
      p.r(1, 4, 9, 3, '#ff4f9a');
      p.r(0, 5, 3, 2, '#ff4f9a');
      p.r(0, 7, 7, 1, '#a82262');
      p.r(9, 4, 2, 4, '#a82262');
      p.r(2, 5, 2, 1, '#ffb0d0');
    },
    {
      back: (p) => {
        p.r(3, 0, 8, 4, SKIN);
        p.r(4, 1, 6, 4, '#ff4f9a');
        p.r(3, 3, 8, 2, '#ff4f9a');
        p.r(4, 2, 1, 2, '#ffb0d0');
        p.r(6, 5, 2, 3, '#a82262');
      },
    },
  ),
  shoe(
    'stilettos',
    'Riemchen-Stilettos',
    'Strappy stilettos',
    [12, 11],
    (p) => {
      p.r(3, 0, 8, 7, SKIN);
      p.r(3, 1, 8, 1, '#3a2e4a');
      p.r(3, 4, 8, 1, '#3a2e4a');
      p.r(8, 1, 3, 6, '#3a2e4a');
      p.r(1, 7, 9, 2, '#3a2e4a');
      p.r(2, 7, 3, 1, SKIN);
      p.r(0, 9, 5, 2, '#3a2e4a');
      p.r(10, 7, 1, 4, '#3a2e4a');
      p.p(5, 1, GOLD);
    },
    {
      back: (p) => {
        p.r(3, 0, 8, 8, SKIN);
        p.r(3, 1, 8, 1, '#3a2e4a');
        p.r(3, 4, 8, 1, '#3a2e4a');
        p.r(5, 2, 4, 5, '#3a2e4a');
        p.r(3, 7, 8, 1, '#3a2e4a');
        p.r(6, 8, 2, 3, '#3a2e4a');
      },
    },
  ),
  shoe(
    'overknees',
    'Overknee-Stiefel',
    'Over-the-knee boots',
    [12, 18],
    (p) => {
      p.r(3, 0, 8, 15, '#7a1a34');
      p.r(3, 0, 8, 2, '#a82a4a');
      p.r(4, 3, 1, 10, '#a83a58');
      p.r(1, 12, 9, 4, '#7a1a34');
      p.r(0, 14, 6, 2, '#7a1a34');
      p.r(0, 16, 6, 2, '#2a0e18');
      p.r(8, 15, 3, 3, '#2a0e18');
    },
    {
      back: (p) => {
        p.r(3, 0, 8, 16, '#7a1a34');
        p.r(3, 0, 8, 2, '#a82a4a');
        p.r(6, 2, 1, 12, '#5a1026');
        p.r(4, 3, 1, 10, '#a83a58');
        p.r(4, 15, 6, 3, '#2a0e18');
      },
    },
  ),
  shoe(
    'ballet',
    'Spitzenschuhe',
    'Pointe shoes',
    [12, 13],
    (p) => {
      p.r(3, 0, 8, 9, '#ffd8e4');
      for (let i = 0; i < 8; i++) {
        p.p(3 + i, 1 + Math.round(i * 0.8), '#ff8ab4');
        p.p(10 - i, 1 + Math.round(i * 0.8), '#ff8ab4');
      }
      p.r(3, 8, 8, 5, '#ffa0c4');
      p.r(2, 10, 5, 3, '#ffa0c4');
      p.r(2, 12, 4, 1, '#e06a98');
    },
    {
      back: (p) => {
        p.r(3, 0, 8, 9, '#ffd8e4');
        for (let i = 0; i < 8; i++) {
          p.p(3 + i, 1 + Math.round(i * 0.8), '#ff8ab4');
          p.p(10 - i, 1 + Math.round(i * 0.8), '#ff8ab4');
        }
        p.r(3, 7, 8, 4, '#ffa0c4');
        p.r(4, 11, 6, 2, '#ffa0c4');
        p.r(6, 8, 2, 3, '#ff8ab4');
        p.r(4, 12, 6, 1, '#e06a98');
      },
    },
  ),
  shoe(
    'maryjanes',
    'Lack-Spangenschuhe',
    'Patent Mary Janes',
    [12, 9],
    (p) => {
      p.r(3, 0, 8, 5, '#ffffff');
      p.r(3, 0, 8, 1, '#e0d8ec');
      p.r(1, 5, 10, 3, '#c0203a');
      p.r(0, 6, 4, 2, '#c0203a');
      p.r(3, 3, 8, 1, '#c0203a');
      p.p(4, 3, GOLD);
      p.r(1, 5, 3, 1, '#ff8a9a');
      p.r(0, 8, 11, 1, '#5a0a1a');
    },
    {
      back: (p) => {
        p.r(3, 0, 8, 5, '#ffffff');
        p.r(3, 0, 8, 1, '#e0d8ec');
        p.r(3, 3, 8, 5, '#c0203a');
        p.r(4, 4, 1, 2, '#ff8a9a');
        p.r(3, 8, 8, 1, '#5a0a1a');
      },
    },
  ),
  shoe(
    'glassslippers',
    'Gläserne Schuhe',
    'Glass slippers',
    [12, 8],
    (p, f) => {
      p.r(3, 0, 8, 4, SKIN);
      p.r(7, 1, 4, 4, '#b8ecff');
      p.r(1, 4, 9, 3, '#b8ecff');
      p.r(0, 5, 3, 2, '#d8f6ff');
      p.r(0, 7, 6, 1, '#7ac8e8');
      p.r(9, 4, 2, 4, '#7ac8e8');
      const [x, y] = [
        [2, 5],
        [8, 3],
        [5, 5],
        [9, 6],
      ][f];
      sparkle(p, x, y);
    },
    {
      n: 4,
      frameMs: 200,
      tier: 'rare',
      back: (p, f) => {
        p.r(3, 0, 8, 4, SKIN);
        p.r(4, 1, 6, 4, '#b8ecff');
        p.r(3, 3, 8, 2, '#b8ecff');
        p.r(6, 5, 2, 3, '#7ac8e8');
        const [x, y] = [
          [4, 3],
          [8, 2],
          [6, 6],
          [9, 4],
        ][f];
        sparkle(p, x, y);
      },
    },
  ),
  shoe(
    'gogo',
    'Go-go-Plateaustiefel',
    'Go-go platform boots',
    [13, 17],
    (p) => {
      p.r(3, 0, 8, 12, '#ffffff');
      p.r(3, 0, 8, 2, '#d8d0e8');
      p.r(9, 2, 1, 9, '#d8d0e8');
      p.r(1, 9, 10, 4, '#ffffff');
      p.r(0, 13, 7, 4, '#ff8a3a');
      p.r(8, 13, 4, 4, '#ff8a3a');
      p.r(0, 14, 7, 1, GOLD);
      p.r(8, 14, 4, 1, GOLD);
    },
    {
      back: (p) => {
        p.r(3, 0, 8, 13, '#ffffff');
        p.r(3, 0, 8, 2, '#d8d0e8');
        p.r(6, 2, 1, 10, '#d8d0e8');
        p.r(3, 13, 8, 4, '#ff8a3a');
        p.r(3, 14, 8, 1, GOLD);
      },
    },
  ),
  shoe(
    'rollerskates',
    'Retro-Rollschuhe',
    'Retro roller skates',
    [13, 15],
    (p) => {
      p.r(3, 0, 8, 8, '#fff4f8');
      p.r(3, 0, 8, 2, '#3ee0d0');
      p.r(1, 6, 10, 4, '#fff4f8');
      p.r(0, 8, 11, 2, '#fff4f8');
      for (let y = 3; y < 8; y += 2) p.r(3, y, 3, 1, '#ff4f9a');
      p.r(7, 5, 3, 3, '#ff9ac4');
      p.r(0, 10, 12, 1, '#8a80a0');
      for (const x of [2, 9]) {
        p.ell(x + 0.5, 12.8, 2.4, 2.4, '#ff4f9a');
        p.p(x, 12, '#ffd0e4');
      }
    },
    {
      back: (p) => {
        p.r(3, 0, 8, 10, '#fff4f8');
        p.r(3, 0, 8, 2, '#3ee0d0');
        p.r(6, 2, 2, 8, '#ff9ac4');
        p.r(3, 10, 8, 1, '#8a80a0');
        // two wheels next to each other
        for (const x of [2, 9]) {
          p.r(x, 11, 3, 4, '#ff4f9a');
          p.p(x, 11, '#ffd0e4');
        }
        p.r(5, 12, 4, 1, '#8a80a0');
      },
    },
  ),
];
