/** Backdrop themes: landscapes. */
import { C } from '../../models/palette.ts';
import type { BackdropTheme } from '../backdrop.ts';
import {
  bare,
  bush,
  cactus,
  coral,
  dome,
  fir,
  kelp,
  leafy,
  palm,
  plant,
  poplar,
  tuft,
  type Leaf,
  type Plant,
} from '../flora.ts';
import { fence, house, windmill } from '../built.ts';
import { aurora, bolt, cloudBank, clouds, moon, rays, stars, streaks, sun } from '../heaven.ts';
import {
  ceiling,
  dunes,
  hills,
  islet,
  mesa,
  mesas,
  mountains,
  peak,
  sea,
  teeth,
  tufts,
} from '../land.ts';
import { mix, type Brush, type Color } from '../paint.ts';
import { above, FIR, heaps, OAK, OLIVE, PALM } from './common.ts';

export const meadow: BackdropTheme = {
  id: 'meadow',
  title: 'Meadow hills',
  tags: ['hills', 'green', 'day', 'summer', 'farm', 'windmill'],
  haze: 0xc4ecf4,
  terrain: 'grass',
  fluid: 'water',
  platforms: 'wood',
  layers: [
    above([0x4a8cff, 0x6fb0ff, 0xa4d8fa, 0xdaf6ee], (b, y) =>
      sun(b, 118, y(0.17), 15 * b.k, 0xfffbe0, { glow: 0xffffff }),
    ),
    ...heaps(5, { light: 0xffffff, mid: 0xe6f3ff, shade: 0xbcd8f4 }),
    {
      id: 'mountains',
      scroll: 0.1,
      fade: 0.5,
      mist: [0.42, 0.62, 0.55],
      paint: (b, y) =>
        mountains(b, {
          y: y(0.64),
          height: [y(0.12), y(0.24)],
          step: 95,
          lit: 0x7f9fd8,
          shade: 0x5a78b8,
          snow: 0.3,
        }),
    },
    {
      id: 'hills-far',
      scroll: 0.2,
      fade: 0.42,
      mist: [0.58, 0.76, 0.3],
      paint(b, y) {
        const r = hills(b, {
          y: y(0.6),
          waves: [
            [3, 8],
            [5, 5],
          ],
          tones: [0xb0e070, 0x8fd060, 0x74bc58, 0x5ca650],
        });
        plant(b, leafy, r, { step: 13, h: [10, 17], leaf: [OAK, FIR], gaps: 0.56, down: 6 });
      },
    },
    {
      id: 'hills',
      scroll: 0.35,
      fade: 0.2,
      mist: [0.66, 0.9, 0.15],
      frames: 6,
      fps: 5,
      paint(b, y) {
        const r = hills(b, {
          y: y(0.69),
          waves: [
            [2, 13],
            [5, 5],
          ],
          tones: [0xb4e85e, 0x8bd84e, 0x68c044, 0x4ea83e, 0x3f9440],
        });
        tufts(b, r, 60, 0x5cb440, { from: 12, to: 60 });
        plant(b, [leafy, leafy, poplar], r, {
          step: 25,
          h: [22, 36],
          leaf: [OAK, OLIVE],
          gaps: 0.55,
          down: 5,
        });
        const x = b.w * 0.66;
        house(b, x + 26, r(x + 38) + 4, 28, 22, {
          wall: 0xf0e0c8,
          roof: 0xd8553c,
          window: 0x5a4a6a,
          door: C.woodDark,
          chimney: true,
        });
        windmill(b, x, r(x) + 3, 58 * b.k, 0xf4ead8, 0xc8503c);
      },
    },
    {
      id: 'near',
      scroll: 0.6,
      paint(b, y) {
        const r = hills(b, {
          y: y(0.82),
          waves: [
            [2, 9],
            [3, 8],
          ],
          tones: [0x9be24c, 0x6cc83c, 0x4fae38, 0x3c9438, 0x2f7a38, 0x276a38],
        });
        tufts(b, r, 90, 0x8ad84a, { from: 5, to: 60 });
        for (let i = 0; i < 46; i++) {
          const x = b.r.int(0, b.w);
          const c = b.r.pick([0xffffff, 0xffd23f, 0xff86b8]);
          const yy = r(x) + b.r.int(6, 50);
          b.rect(x, yy, 2, 1, c);
          b.px(x, yy + 1, mix(c, 0x2f7a38, 0.4));
        }
        fence(b, (x) => r(x) + 5, 11, 0xd8a870, 17);
        plant(b, [bush, bush, leafy], r, {
          step: 44,
          h: [13, 24],
          leaf: OAK,
          gaps: 0.5,
          down: 10,
        });
      },
    },
  ],
};

export const alps: BackdropTheme = {
  id: 'alps',
  title: 'Alpine mountains',
  tags: ['mountains', 'snow', 'day', 'forest', 'hut'],
  haze: 0xcfe4f8,
  terrain: 'alpine',
  fluid: 'water',
  platforms: 'wood',
  layers: [
    above([0x3a78e0, 0x5f9ff0, 0x9ccaf8, 0xdcf0fc]),
    ...heaps(4, { light: 0xffffff, mid: 0xe4eefc, shade: 0xb4cdec }, [0.12, 0.34]),
    {
      id: 'peaks-far',
      scroll: 0.06,
      fade: 0.55,
      mist: [0.36, 0.62, 0.5],
      paint: (b, y) =>
        mountains(b, {
          y: y(0.66),
          height: [y(0.3), y(0.44)],
          step: 110,
          lit: 0x8fa4d0,
          shade: 0x5e74ac,
          snow: 0.55,
        }),
    },
    {
      id: 'peaks',
      scroll: 0.14,
      fade: 0.18,
      mist: [0.4, 0.72, 0.6],
      paint(b, y) {
        const o = {
          lit: 0x8a8fb4,
          mid: 0x6f749c,
          shade: 0x4c5080,
          snow: 0.42,
          snowShade: 0xa8c0ec,
        };
        b.rect(0, y(0.74), b.w, b.h, 0x5a6090);
        for (const [f, h] of [
          [0.86, 0.36],
          [0.52, 0.34],
          [0.1, 0.4],
          [0.68, 0.52],
          [0.32, 0.5],
        ])
          peak(b, f * b.w, y(0.74), y(h), o);
      },
    },
    {
      id: 'forest-far',
      scroll: 0.26,
      fade: 0.3,
      mist: [0.64, 0.8, 0.3],
      paint(b, y) {
        const r = hills(b, {
          y: y(0.7),
          waves: [
            [3, 8],
            [4, 5],
          ],
          tones: [0x5a9a6a, 0x4a8a60, 0x3c7856],
        });
        for (const d of [0, 7, 15])
          plant(b, fir, r, { step: 8, h: [13, 21], leaf: FIR, down: 5, sink: d });
      },
    },
    {
      id: 'pasture',
      scroll: 0.4,
      fade: 0.08,
      paint(b, y) {
        const r = hills(b, {
          y: y(0.77),
          waves: [
            [2, 11],
            [4, 4],
          ],
          tones: [0xb4e868, 0x86d050, 0x66b848, 0x4c9e42, 0x3c8640],
        });
        tufts(b, r, 60, 0x9ade5c, { from: 8, to: 50 });
        for (const f of [0.22, 0.29, 0.74]) {
          const x = f * b.w;
          house(b, x, r(x + 14) + 5 + f * 9, 30, 24, {
            wall: 0xb07a4a,
            roof: 0x6b3f22,
            window: 0xffe08a,
            door: 0x4a2a1a,
            chimney: f < 0.25,
          });
        }
        plant(b, fir, r, { step: 24, h: [24, 40], leaf: FIR, gaps: 0.52, down: 8 });
      },
    },
    {
      id: 'near',
      scroll: 0.65,
      paint(b, y) {
        const r = hills(b, {
          y: y(0.92),
          waves: [
            [2, 9],
            [5, 4],
          ],
          tones: [0x5fae4c, 0x43924a, 0x2f7844, 0x24623e, 0x1c5038],
        });
        plant(b, fir, r, {
          step: 26,
          h: [48, 78],
          leaf: [0x3c8a4a, 0x24683e, 0x164a34],
          gaps: 0.5,
          down: 8,
          sink: 4,
        });
      },
    },
  ],
};

export const canyon: BackdropTheme = {
  id: 'canyon',
  title: 'Desert canyon',
  tags: ['desert', 'mesa', 'western', 'cactus', 'sunset', 'sand'],
  haze: 0xffdca0,
  terrain: 'redrock',
  fluid: 'water',
  platforms: 'wood',
  motes: { kind: 'dust', n: 14, colors: [0xffe6a8, 0xf0c078] },
  layers: [
    above([0xf07848, 0xff9a4c, 0xffbe68, 0xffe6a8], (b, y) =>
      sun(b, 200, y(0.36), 26 * b.k, 0xfff4c0, { glow: 0xfff0b0 }),
    ),
    {
      id: 'streaks',
      scroll: 0.02,
      drift: 1,
      paint: (b, y) => streaks(b, 7, [y(0.08), y(0.34)], 0xffe0b0, 0.55),
    },
    {
      id: 'mesas-far',
      scroll: 0.1,
      fade: 0.55,
      mist: [0.4, 0.66, 0.5],
      paint(b, y) {
        b.rect(0, y(0.62), b.w, b.h, 0xc87850);
        mesas(b, {
          y: y(0.63),
          height: [36, 84],
          width: [40, 110],
          step: 104,
          tones: [0xe89a68, 0xd07c50, 0xc06c48, 0xcc7850],
          shade: 0x8a4a58,
        });
      },
    },
    {
      id: 'mesas',
      scroll: 0.22,
      fade: 0.18,
      mist: [0.52, 0.76, 0.42],
      paint(b, y) {
        b.rect(0, y(0.72), b.w, b.h, 0xc0603c);
        const o = { tones: [0xffa868, 0xd86e40, 0xc45c38, 0xe07c48, 0xb85034], shade: 0x6e2f48 };
        for (const [f, w, h] of [
          [0.82, 92, 118],
          [0.63, 26, 96],
          [0.14, 60, 84],
          [0.3, 20, 58],
        ])
          mesa(b, b.w * f, y(0.73), w * b.k, h * b.k, o);
      },
    },
    {
      id: 'dunes',
      scroll: 0.38,
      fade: 0.06,
      paint(b, y) {
        const r = dunes(b, {
          y: y(0.79),
          height: 34 * b.k,
          step: 210,
          tones: [0xffe8a0, 0xf8c070, 0xe8a058, 0xc87848],
        });
        plant(b, cactus, r, {
          step: 60,
          h: [16, 28],
          leaf: [0x8ab050, 0x5a8a48, 0x3e6644],
          gaps: 0.4,
          down: 14,
        });
      },
    },
    {
      id: 'near',
      scroll: 0.65,
      paint(b, y) {
        const r = hills(b, {
          y: y(0.9),
          waves: [
            [2, 9],
            [3, 6],
          ],
          tones: [0xf09858, 0xd06c40, 0xb85838, 0x9c4634, 0x823a34],
          slope: 30,
        });
        tufts(b, r, 50, 0xe08850, { from: 6, to: 36, up: false, w: 4 });
        plant(b, cactus, r, {
          step: 88,
          h: [42, 66],
          leaf: [0x7aa04c, 0x4a7a44, 0x2f5640],
          gaps: 0.3,
          down: 6,
          sink: 3,
        });
        plant(b, tuft, r, {
          step: 40,
          h: [8, 13],
          leaf: [0xe8c46a, 0xc89a4a, 0x9a7038],
          down: 14,
          sink: 4,
        });
      },
    },
  ],
};

/** a fir under snow */
const whiteFir =
  (wood: Color, snow: Leaf): Plant =>
  (b, x, y, h, leaf) =>
    fir(b, x, y, h, leaf, wood, snow);
const SNOW: Leaf = [0xffffff, 0xc4d8f6, 0x9ab4e0];

export const snowforest: BackdropTheme = {
  id: 'snowforest',
  title: 'Snowy forest',
  tags: ['winter', 'snow', 'forest', 'christmas', 'ice', 'cold'],
  haze: 0xe2ecfc,
  terrain: 'snow',
  fluid: 'water',
  platforms: 'ice',
  motes: { kind: 'snow', n: 90, colors: [0xffffff, 0xe8f0ff] },
  layers: [
    above([0x7a9cdc, 0x9cbcec, 0xc4d8f6, 0xf0ecf4], (b, y) =>
      sun(b, 460, y(0.24), 13 * b.k, 0xfffaf0, { glow: 0xffffff }),
    ),
    ...heaps(4, { light: 0xffffff, mid: 0xe8eefc, shade: 0xc4d2f0 }, [0.14, 0.34]),
    {
      id: 'mountains',
      scroll: 0.08,
      fade: 0.42,
      mist: [0.42, 0.64, 0.6],
      paint: (b, y) =>
        mountains(b, {
          y: y(0.66),
          height: [y(0.2), y(0.36)],
          step: 105,
          lit: 0xa0b4dc,
          shade: 0x6a80b8,
          snow: 0.7,
          snowShade: 0xa0b8e8,
        }),
    },
    {
      id: 'forest-far',
      scroll: 0.18,
      fade: 0.45,
      mist: [0.58, 0.74, 0.4],
      paint(b, y) {
        const r = hills(b, {
          y: y(0.64),
          waves: [
            [3, 7],
            [5, 4],
          ],
          tones: [0xffffff, 0xdce8fa, 0xc0d2f0],
        });
        for (const d of [0, 8])
          plant(b, whiteFir(0x4a4460, SNOW), r, {
            step: 9,
            h: [14, 24],
            leaf: [0x6a94a0, 0x4a7490, 0x345878],
            down: 4,
            sink: d,
          });
      },
    },
    {
      id: 'forest',
      scroll: 0.36,
      fade: 0.12,
      mist: [0.7, 0.86, 0.3],
      paint(b, y) {
        const r = hills(b, {
          y: y(0.74),
          waves: [
            [2, 12],
            [5, 4],
          ],
          tones: [0xffffff, 0xeaf2ff, 0xd0def6, 0xb8cbee, 0xa8bce4],
        });
        plant(b, whiteFir(0x4a3444, SNOW), r, {
          step: 21,
          h: [30, 50],
          leaf: [0x4f8a80, 0x2f6a70, 0x1f4a5c],
          gaps: 0.34,
          down: 10,
        });
        const x = b.w * 0.4;
        house(b, x, r(x + 16) + 9, 34, 27, {
          wall: 0x9a6040,
          roof: 0xf4f8ff,
          window: 0xffd86a,
          door: 0x4a2a2a,
          chimney: true,
        });
      },
    },
    {
      id: 'near',
      scroll: 0.62,
      paint(b, y) {
        const r = hills(b, {
          y: y(0.88),
          waves: [
            [2, 10],
            [3, 6],
          ],
          tones: [0xffffff, 0xf0f6ff, 0xd4e2fa, 0xb8ccf0, 0x9cb4e4, 0x8aa2d8],
        });
        plant(b, whiteFir(0x3e2838, SNOW), r, {
          step: 74,
          h: [64, 104],
          leaf: [0x3c7a70, 0x225660, 0x163c4c],
          gaps: 0.24,
          down: 6,
          sink: 5,
        });
        plant(b, bush, r, {
          step: 46,
          h: [8, 14],
          leaf: [0xffffff, 0xdce8fc, 0xa8bee8],
          gaps: 0.4,
          down: 12,
          sink: 3,
        });
      },
    },
  ],
};

export const nightforest: BackdropTheme = {
  id: 'nightforest',
  title: 'Night forest',
  tags: ['night', 'forest', 'moon', 'dark', 'fireflies', 'stars'],
  haze: 0x5a4aa0,
  terrain: 'nightgrass',
  fluid: 'nightwater',
  platforms: 'wood',
  motes: { kind: 'fireflies', n: 26, colors: [0xffe67a, 0xc8ff8a] },
  layers: [
    above([0x120a34, 0x20164e, 0x382a78, 0x6450a8], (b, y) => {
      stars(b, 130, y(0.6));
      moon(b, 470, y(0.22), Math.round(24 * b.k), { color: 0xfff4d0, crater: 0xe6d4b0 });
    }),
    {
      id: 'streaks',
      scroll: 0.03,
      drift: 1.5,
      paint: (b, y) => streaks(b, 7, [y(0.16), y(0.44)], 0x8a7cc8, 0.4),
    },
    {
      id: 'mountains',
      scroll: 0.08,
      fade: 0.5,
      mist: [0.46, 0.68, 0.5],
      paint: (b, y) =>
        mountains(b, {
          y: y(0.68),
          height: [y(0.14), y(0.28)],
          step: 120,
          lit: 0x4e4296,
          shade: 0x30266c,
        }),
    },
    {
      id: 'forest-far',
      scroll: 0.18,
      fade: 0.42,
      mist: [0.52, 0.76, 0.5],
      paint(b, y) {
        const r = hills(b, {
          y: y(0.66),
          waves: [
            [2, 8],
            [5, 4],
          ],
          tones: [0x2c3a6c, 0x26305e],
        });
        plant(b, fir, r, {
          step: 8,
          h: [22, 44],
          leaf: [0x35508a, 0x2a3c74, 0x222e60],
          wood: 0x1c1844,
          down: 4,
        });
      },
    },
    {
      id: 'forest',
      scroll: 0.34,
      fade: 0.16,
      mist: [0.62, 0.86, 0.5],
      paint(b, y) {
        const r = hills(b, {
          y: y(0.76),
          waves: [
            [2, 9],
            [3, 6],
          ],
          tones: [0x26406a, 0x1e3058, 0x1a2850],
        });
        plant(b, fir, r, {
          step: 17,
          h: [44, 80],
          leaf: [0x2c5a7a, 0x1e3c62, 0x182a50],
          wood: 0x140e34,
          gaps: 0.12,
          down: 6,
        });
      },
    },
    {
      id: 'near',
      scroll: 0.62,
      paint(b, y) {
        const r = hills(b, {
          y: y(0.89),
          waves: [
            [2, 9],
            [5, 4],
          ],
          tones: [0x2a7a78, 0x1a4a5a, 0x163650, 0x142a48, 0x120f34],
        });
        plant(b, [fir, fir, bare], r, {
          step: 70,
          h: [90, 150],
          leaf: [0x1c4a5c, 0x14304c, 0x0f1c3a],
          wood: 0x0e0a28,
          gaps: 0.3,
          down: 6,
          sink: 5,
        });
        plant(b, [bush, tuft], r, {
          step: 26,
          h: [9, 17],
          leaf: [0x2a7a78, 0x1c5060, 0x143450],
          down: 6,
          sink: 3,
        });
        // pairs of eyes in the dark
        for (let i = 0; i < 4; i++) {
          const x = Math.floor(b.r() * b.w);
          const blink = { period: 6 + i, phase: i * 0.23, kind: 'blink' as const };
          for (const q of [0, 4]) b.light(x + q, r(x) - 8, 2, 1, 0xffe67a, blink);
        }
      },
    },
  ],
};

export const tropics: BackdropTheme = {
  id: 'tropics',
  title: 'Tropical sea',
  tags: ['island', 'beach', 'sea', 'palm', 'summer', 'holiday'],
  haze: 0xc8f4ff,
  terrain: 'beach',
  fluid: 'sea',
  platforms: 'wood',
  layers: [
    above(
      [0x2f8cf4, 0x58aefc, 0x94d8ff, 0xdafaff],
      (b, y) => sun(b, 150, y(0.18), 17 * b.k, 0xfffbe0, { glow: 0xffffff }),
      0.56,
    ),
    ...heaps(5, { light: 0xffffff, mid: 0xe2f4ff, shade: 0xb0dcf6 }, [0.2, 0.42]),
    {
      id: 'sea',
      scroll: 0.08,
      frames: 6,
      fps: 4,
      paint: (b, y) =>
        sea(b, {
          y: y(0.54),
          tones: [0x8ae8f0, 0x54ccec, 0x34b0e4, 0x2894d8, 0x2078c4],
          glint: 0.24,
          glintColor: 0xffffff,
        }),
    },
    {
      id: 'islands-far',
      scroll: 0.1,
      fade: 0.45,
      paint(b, y) {
        for (const [f, w, h] of [
          [0.12, 110, 30],
          [0.56, 170, 52],
          [0.86, 70, 20],
        ])
          islet(b, f * b.w, y(0.55), w * b.k, h * b.k, {
            sand: 0xf8e4a0,
            sandShade: 0xe0c080,
            green: [0x7ac868, 0x4a9e58, 0x2f7a54],
          });
      },
    },
    {
      id: 'island',
      scroll: 0.24,
      fade: 0.08,
      paint(b, y) {
        const look = {
          sand: 0xffeaa8,
          sandShade: 0xe8c880,
          green: [0x8fe05c, 0x4fae48, 0x2f8048] as const,
        };
        const [x, yy] = [b.w * 0.72, y(0.68)];
        islet(b, x, yy, 190 * b.k, 30 * b.k, look);
        for (const [dx, h] of [
          [-52, 50],
          [-30, 66],
          [8, 58],
          [26, 76],
          [50, 52],
        ])
          palm(b, x + dx * b.k, yy - 9 * b.k, h * b.k, PALM);
        house(b, x - 14, yy - 6 * b.k, 24, 18, { wall: 0xc8965a, roof: 0xe8c46a, door: 0x5a3420 });
        const x2 = b.w * 0.24;
        islet(b, x2, y(0.72), 90 * b.k, 14 * b.k, look);
        palm(b, x2 - 8, y(0.71), 52 * b.k, PALM);
        palm(b, x2 + 10, y(0.715), 40 * b.k, PALM);
        sailboat(b, b.w * 0.47, y(0.66));
      },
    },
    {
      id: 'beach',
      scroll: 0.62,
      paint(b, y) {
        const r = hills(b, {
          y: y(0.88),
          waves: [
            [2, 8],
            [3, 6],
          ],
          tones: [0xfff4c4, 0xffe8a4, 0xf6d488, 0xe8be70, 0xd8a860],
          band: 11,
        });
        plant(b, palm, r, {
          step: 150,
          h: [90, 130],
          leaf: [0x6fd048, 0x2f8e3c, 0x1c5e38],
          gaps: 0.1,
          down: 4,
          sink: 4,
        });
        plant(b, [bush, tuft], r, {
          step: 34,
          h: [10, 19],
          leaf: [0x8fe04e, 0x4aae3e, 0x2a7a3c],
          gaps: 0.4,
          down: 6,
          sink: 3,
        });
      },
    },
  ],
};

function sailboat(b: Brush, x: number, y: number) {
  for (let i = 0; i < 20; i++) b.rect(x - i * 0.5, y - 24 + i, i * 0.5, 1, 0xffffff);
  for (let i = 0; i < 16; i++) b.rect(x + 2, y - 21 + i, i * 0.42, 1, 0xff7a6a);
  b.rect(x, y - 26, 1, 25, C.woodDark);
  b.rect(x - 11, y - 3, 24, 3, 0xf4f0ff);
  b.rect(x - 9, y, 20, 2, 0xc8503c);
}

const CORAL_LEAVES: Leaf[] = [
  [0xffa0b8, 0xff5f8a, 0xb83a78],
  [0xffc27a, 0xff9040, 0xb85a48],
  [0xc8a0ff, 0x9a6af0, 0x6040b0],
  [0xfff0a0, 0xf4c84a, 0xb08848],
];

/** A shoal of small fish that swim to `dir`; their tails move by frames. */
function shoal(b: Brush, x: number, y: number, n: number, c: Color, belly: Color, dir = 1) {
  for (let i = 0; i < n; i++) {
    const [fx, fy] = [
      Math.round(x + (b.r() - 0.5) * n * 7),
      Math.round(y + (b.r() - 0.5) * n * 3.4),
    ];
    b.rect(fx, fy, 6, 2, c);
    b.rect(fx + 1, fy - 1, 3, 1, c);
    b.rect(fx + 1, fy + 2, 4, 1, belly);
    b.rect(dir > 0 ? fx - 2 : fx + 6, fy - 1 + ((i + b.frame) % 2), 2, 3, c);
    b.px(dir > 0 ? fx + 4 : fx + 1, fy, 0x140c1c);
  }
}

export const reef: BackdropTheme = {
  id: 'reef',
  title: 'Underwater reef',
  tags: ['underwater', 'sea', 'coral', 'fish', 'diving', 'blue'],
  haze: 0x2f9ad0,
  terrain: 'seabed',
  fluid: 'sea',
  platforms: 'stone',
  motes: { kind: 'bubbles', n: 26, colors: [0xbdf4ff, 0xe8fcff] },
  layers: [
    above(
      [0x8af0f0, 0x4cc8e8, 0x2c9cd4, 0x2070b4, 0x1a4c90],
      (b, y) => rays(b, 9, y(0.85), 0xe0ffff, 0.2),
      1,
    ),
    {
      id: 'rocks-far',
      scroll: 0.1,
      fade: 0.62,
      paint(b, y) {
        b.rect(0, y(0.86), b.w, b.h, 0x275a98);
        teeth(b, {
          y: y(0.86),
          height: [70, 170],
          width: [60, 120],
          step: 78,
          tones: [0x3a78b8, 0x2f68a8, 0x275a98, 0x204c88],
        });
      },
    },
    {
      id: 'shoal-far',
      scroll: 0.14,
      drift: 7,
      fade: 0.35,
      frames: 2,
      fps: 4,
      paint(b, y) {
        shoal(b, b.w * 0.2, y(0.34), 12, 0x2a62a8, 0x5a9ad0);
        shoal(b, b.w * 0.75, y(0.5), 9, 0x2a62a8, 0x5a9ad0);
      },
    },
    {
      id: 'reef-far',
      scroll: 0.24,
      fade: 0.42,
      paint(b, y) {
        const r = hills(b, {
          y: y(0.76),
          waves: [
            [2, 14],
            [5, 7],
          ],
          rough: 1,
          tones: [0x4a8ab8, 0x3a70a4, 0x305e94, 0x285084],
        });
        plant(b, [coral, dome, kelp], r, {
          step: 19,
          h: [14, 30],
          leaf: CORAL_LEAVES,
          gaps: 0.25,
          down: 6,
          sink: 3,
        });
      },
    },
    {
      id: 'shoal',
      scroll: 0.32,
      drift: -11,
      frames: 2,
      fps: 5,
      paint(b, y) {
        shoal(b, b.w * 0.45, y(0.42), 9, 0xffd23f, 0xfff4c0, -1);
        shoal(b, b.w * 0.95, y(0.6), 6, 0xff7a4a, 0xffffff, -1);
      },
    },
    {
      id: 'reef',
      scroll: 0.4,
      fade: 0.14,
      frames: 4,
      fps: 3,
      paint(b, y) {
        const r = hills(b, {
          y: y(0.86),
          waves: [
            [2, 12],
            [3, 9],
          ],
          rough: 1,
          tones: [0x6a7ab8, 0x4c5a9c, 0x3c4a88, 0x303c74],
        });
        plant(b, kelp, r, {
          step: 17,
          h: [44, 100],
          leaf: [0x6fd07a, 0x3a9e6c, 0x24705e],
          gaps: 0.56,
          down: 4,
          sink: 3,
        });
        plant(b, [coral, coral, dome], r, {
          step: 27,
          h: [22, 44],
          leaf: CORAL_LEAVES,
          gaps: 0.2,
          down: 8,
          sink: 4,
        });
      },
    },
    {
      id: 'near',
      scroll: 0.68,
      frames: 4,
      fps: 3,
      paint(b, y) {
        const r = hills(b, {
          y: y(0.98),
          waves: [
            [2, 10],
            [3, 6],
          ],
          rough: 1,
          tones: [0x3a3c80, 0x2a2c68, 0x222258],
        });
        plant(b, kelp, r, {
          step: 90,
          h: [110, 190],
          leaf: [0x2f8a70, 0x1e6460, 0x164a54],
          gaps: 0.2,
          down: 3,
          sink: 3,
        });
        plant(b, [coral, coral, dome], r, {
          step: 64,
          h: [26, 40],
          leaf: [
            [0xe0508a, 0xa83478, 0x6e2464],
            [0x8a5ae0, 0x5c3aac, 0x3e2880],
          ],
          gaps: 0.3,
          down: 3,
          sink: 4,
        });
      },
    },
  ],
};

export const volcano: BackdropTheme = {
  id: 'volcano',
  title: 'Volcano',
  tags: ['lava', 'fire', 'volcano', 'hell', 'dark', 'red'],
  haze: 0x8a2a1c,
  terrain: 'basalt',
  fluid: 'lava',
  platforms: 'stone',
  motes: { kind: 'embers', n: 46, colors: [0xffd23f, 0xff9a3c, 0xff5a2a] },
  layers: [
    above([0x14060e, 0x2c0a14, 0x5c1614, 0xa83418, 0xf07028]),
    {
      id: 'smoke',
      scroll: 0.03,
      drift: 2,
      paint: (b, y) =>
        clouds(b, {
          n: 7,
          y: [y(0.1), y(0.34)],
          w: [110, 220],
          flat: 0.28,
          tones: { light: 0x8a3428, mid: 0x54201f, shade: 0x34121a },
        }),
    },
    {
      id: 'volcano',
      scroll: 0.08,
      fade: 0.16,
      mist: [0.5, 0.74, 0.4],
      frames: 4,
      fps: 4,
      paint(b, y) {
        const foot = y(0.74);
        mountains(b, {
          y: foot,
          height: [y(0.1), y(0.18)],
          step: 90,
          lit: 0x7a2f28,
          shade: 0x3a141c,
        });
        fireMountain(b, b.w * 0.56, foot, y(0.5));
      },
    },
    {
      id: 'ridge-far',
      scroll: 0.2,
      fade: 0.3,
      mist: [0.62, 0.84, 0.35],
      paint: (b, y) =>
        mountains(b, {
          y: y(0.8),
          height: [y(0.08), y(0.2)],
          step: 62,
          lit: 0x6a2c28,
          shade: 0x34161e,
          steep: [0.45, 0.9],
        }),
    },
    {
      id: 'lava-lake',
      scroll: 0.36,
      frames: 6,
      fps: 4,
      paint(b, y) {
        sea(b, {
          y: y(0.8),
          tones: [0xffe070, 0xffb03c, 0xff8a28, 0xf0641e, 0xd84818],
          foam: 0xfff4a0,
        });
        teeth(b, {
          y: y(0.86),
          height: [20, 60],
          width: [30, 60],
          step: 92,
          tones: [0xc8501e, 0x5a2a28, 0x3a1a20, 0x26101a],
        });
      },
    },
    {
      id: 'near',
      scroll: 0.64,
      paint(b, y) {
        hills(b, {
          y: y(0.94),
          waves: [
            [3, 9],
            [5, 5],
          ],
          rough: 2,
          tones: [0x8a4030, 0x3a2024, 0x2a161e, 0x1e1018],
        });
        teeth(b, {
          y: y(0.95),
          height: [30, 84],
          width: [30, 52],
          step: 128,
          tones: [0x7a3a30, 0x3a2024, 0x2a161e, 0x1a0c16],
        });
      },
    },
  ],
};

/** The mountain with a glowing mouth, rivers of lava and a fountain that moves by frames. */
function fireMountain(b: Brush, cx: number, foot: number, H: number) {
  const top = foot - H;
  const mouth = H * 0.13;
  const half = (i: number) => mouth + i * 0.55 + (i / H) ** 2 * H * 0.5;
  const wob = b.jag(7);
  for (let i = 0; i < H; i++) {
    const hw = half(i);
    for (let x = Math.round(-hw + wob(i) * 1.5); x <= hw + wob(i + 90) * 1.5; x++) {
      const u = x / hw + Math.sin(i / 13) * 0.08 + wob(x * 2) * 0.1;
      const c =
        i < 2
          ? 0xffb03c
          : u < -0.5
            ? 0x9a4030
            : u < 0.05
              ? 0x74302a
              : u < 0.55
                ? 0x501f24
                : 0x3a141e;
      b.px(cx + x, top + i, c);
    }
  }
  b.rect(cx - mouth + 2, top - 1, mouth * 2 - 4, 4, 0xfff0a0);
  for (const [x0, lean, len, w] of [
    [-0.5, -0.42, 0.62, 4],
    [0.1, 0.1, 0.95, 5],
    [0.7, 0.55, 0.5, 3],
  ]) {
    let x = cx + x0 * mouth;
    for (let i = 0; i < H * len; i++) {
      x += lean * 0.55 + Math.sin(i / 8 + x0 * 9) * 0.5;
      const ww = Math.max(1, w * (1 - (i / (H * len)) * 0.6));
      const hot = (i + 12 - b.frame * 3) % 12 < 5;
      b.rect(x - ww / 2 - 1, top + i, ww + 2, 1, 0xd8401c);
      b.rect(x - ww / 2, top + i, ww, 1, hot ? 0xffd850 : 0xff9a30);
    }
  }
  for (let i = 0; i < 54; i++) {
    const v = 0.4 + b.r() * 0.7;
    const a = (b.r() - 0.5) * 1.5;
    const t = (b.r() + b.frame / b.frames) % 1;
    const x = cx + (b.r() - 0.5) * mouth * 1.4 + a * t * H * 0.42;
    const y = top - (v * t - t * t * v * 1.05) * H * 1.25;
    const s = t < 0.3 ? 3 : 2;
    b.rect(x, y, s, s, t < 0.25 ? 0xfff0a0 : t < 0.6 ? 0xffb03c : 0xf0501e);
  }
}

/** a tree and grass that the wind has bent */
const windTree: Plant = (b, x, y, h, l) => {
  for (let i = 0; i < h * 0.6; i++)
    b.rect(x + (i / h) ** 2 * h * 0.5, y - i, Math.max(1, h * 0.05), 1, 0x2a2434);
  const lumps = [
    [0.2, -0.62, 0.15],
    [0.42, -0.7, 0.18],
    [0.64, -0.68, 0.13],
    [0.8, -0.64, 0.08],
  ];
  for (const [dx, dy, k] of lumps) b.ellipse(x + dx * h, y + dy * h, h * k * 1.5, h * k, l[2]);
  for (const [dx, dy, k] of lumps)
    b.ellipse(x + dx * h - 1, y + dy * h - 2, h * k * 1.2, h * k * 0.66, l[1]);
  for (const [dx, dy, k] of lumps)
    b.ellipse(x + dx * h - 3, y + dy * h - h * 0.05, h * k * 0.7, h * k * 0.3, l[0]);
};
const windGrass: Plant = (b, x, y, h, l) => {
  for (let i = 0; i < 5; i++)
    for (let j = 0; j < h; j++) b.px(x + i * 1.6 + (j / h) ** 1.6 * h, y - j * 0.8, l[i % 3]);
};

export const storm: BackdropTheme = {
  id: 'storm',
  title: 'Storm clouds',
  tags: ['storm', 'rain', 'lightning', 'sea', 'dark', 'weather'],
  haze: 0x6a7c9c,
  terrain: 'mud',
  fluid: 'nightwater',
  platforms: 'wood',
  motes: { kind: 'rain', n: 130, colors: [0xb8c8e8, 0x90a4cc] },
  layers: [
    above([0x20243c, 0x343c5c, 0x566482, 0x8a9cb0, 0xc0ccc4], undefined, 0.66),
    {
      id: 'bank-far',
      scroll: 0.04,
      drift: 2,
      fade: 0.25,
      paint: (b, y) =>
        cloudBank(b, y(0.36), 26 * b.k, { light: 0x7484a4, mid: 0x5c6a8c, shade: 0x485478 }, 54),
    },
    {
      id: 'lightning',
      scroll: 0.05,
      paint(b, y) {
        bolt(b, b.w * 0.3, y(0.26), y(0.62), 0xf4f8ff, 7);
        bolt(b, b.w * 0.6, y(0.26), y(0.62), 0xfff4c8, 11);
      },
    },
    {
      id: 'bank',
      scroll: 0.08,
      drift: 5,
      paint: (b, y) =>
        cloudBank(b, y(0.21), 26 * b.k, { light: 0x5a6484, mid: 0x434c6c, shade: 0x30364f }, 70),
    },
    {
      id: 'sea',
      scroll: 0.12,
      frames: 6,
      fps: 6,
      paint: (b, y) =>
        sea(b, {
          y: y(0.62),
          tones: [0x8a9cb0, 0x64789c, 0x4a5c84, 0x3a4a70, 0x2f3c60],
          foam: 0xe0ecf4,
        }),
    },
    {
      id: 'cliffs',
      scroll: 0.26,
      fade: 0.2,
      paint(b, y) {
        const o = { tones: [0x7a9080, 0x5c6078, 0x50546c, 0x646880], shade: 0x2c2c48 };
        mesa(b, b.w * 0.84, y(0.72), 74 * b.k, 62 * b.k, o);
        mesa(b, b.w * 0.66, y(0.72), 14 * b.k, 28 * b.k, o);
        lighthouse(b, Math.round(b.w * 0.84), y(0.72) - Math.round(61 * b.k), 50 * b.k);
      },
    },
    {
      id: 'near',
      scroll: 0.6,
      paint(b, y) {
        const r = hills(b, {
          y: y(0.9),
          waves: [
            [2, 9],
            [3, 6],
          ],
          tones: [0x5a8068, 0x3c5c58, 0x30484e, 0x283a44, 0x20303a],
        });
        plant(b, windTree, r, {
          step: 130,
          h: [60, 90],
          leaf: [0x5a8068, 0x3a5e58, 0x263e44],
          sink: 4,
        });
        plant(b, windGrass, r, {
          step: 17,
          h: [7, 13],
          leaf: [0x6a9478, 0x4a7064, 0x34545a],
          down: 6,
          sink: 2,
        });
      },
    },
  ],
};

/** A lighthouse with stripes; its beam comes round every five seconds. */
function lighthouse(b: Brush, x: number, y: number, h: number) {
  for (let i = 0; i < h; i++) {
    const hw = 4 + (i / h) * 3;
    const c = Math.floor((i / h) * 5) % 2 ? 0xd05058 : 0xf0f0f4;
    b.rect(x - hw, y - h + i, hw * 2, 1, c);
    b.rect(x + hw * 0.3, y - h + i, hw * 0.7, 1, mix(c, 0x2c2c48, 0.35));
  }
  const top = Math.round(y - h);
  b.rect(x - 6, top - 1, 12, 2, 0x30344c);
  b.rect(x - 3, top - 8, 6, 7, 0xffe89a);
  b.rect(x - 4, top - 11, 8, 3, 0xd05058);
  for (let i = 0; i < 40; i++) {
    const w = 1 + Math.floor(i * 0.16);
    b.light(x - 6 - i * 3, top - 5 - (w >> 1) - Math.floor(i * 0.1), 3, w, 0xb8b89a, {
      period: 5,
      phase: 0.2,
    });
  }
}

/** A bunch of crystals that grow from one place. `t`: light → dark */
export function crystals(b: Brush, x: number, y: number, h: number, t: Leaf) {
  const one = (a: number, len: number, w: number) => {
    const [ux, uy] = [Math.sin(a), -Math.cos(a)];
    for (let i = 0; i < len; i += 0.5) {
      const f = i / len;
      const hw = f > 0.78 ? ((1 - f) / 0.22) * w : w * (0.75 + f * 0.3);
      for (let q = -hw; q <= hw; q += 0.5) {
        const u = q / w;
        b.px(
          x + ux * i - uy * q,
          y + uy * i + ux * q,
          u < -0.35 ? t[1] : u < 0.1 ? t[0] : u < 0.5 ? t[1] : t[2],
        );
      }
    }
    if (len > h * 0.7)
      b.light(x + ux * len * 0.7, y + uy * len * 0.7, 1, 2, 0xffffff, { period: 4 });
  };
  one(-0.62, h * 0.5, h * 0.07);
  one(0.66, h * 0.55, h * 0.075);
  one(-0.27, h * 0.8, h * 0.085);
  one(0.3, h * 0.72, h * 0.08);
  one(0.02, h, h * 0.1);
}

export const cave: BackdropTheme = {
  id: 'cave',
  title: 'Crystal cave',
  tags: ['cave', 'crystal', 'underground', 'mine', 'glow', 'dark'],
  haze: 0x3a5aa0,
  terrain: 'crystalrock',
  fluid: 'nightwater',
  platforms: 'stone',
  motes: { kind: 'spores', n: 22, colors: [0x9ae8ff, 0xc8a0ff] },
  layers: [
    above([0x141038, 0x1e2460, 0x2c4a90, 0x3f7ab0, 0x4c90b8], undefined, 0.8),
    {
      id: 'hall-far',
      scroll: 0.08,
      fade: 0.5,
      paint(b, y) {
        const t = [0x4a5aa8, 0x38468c, 0x2c3878, 0x242e68] as const;
        ceiling(b, { y: y(0.14), depth: 70 * b.k, step: 26, tones: t });
        b.rect(0, y(0.78), b.w, b.h, t[2]);
        teeth(b, { y: y(0.78), height: [40, 110], width: [28, 60], step: 44, tones: t });
      },
    },
    {
      id: 'crystals-far',
      scroll: 0.18,
      fade: 0.22,
      mist: [0.6, 0.84, 0.35],
      paint(b, y) {
        const r = hills(b, {
          y: y(0.76),
          waves: [
            [2, 11],
            [5, 6],
          ],
          rough: 2,
          tones: [0x5a4c9c, 0x40367c, 0x322a68, 0x282258],
        });
        for (let i = 0; i < 8; i++) {
          const x = ((i + 0.5 + (b.r() - 0.5) * 0.6) / 8) * b.w;
          crystals(
            b,
            x,
            r(x) + 4,
            (30 + b.r() * 44) * b.k,
            i % 3 ? [0xc8f8ff, 0x5ad0f0, 0x2f7ac8] : [0xffd0f8, 0xe070e0, 0x8a3ab8],
          );
        }
      },
    },
    {
      id: 'columns',
      scroll: 0.36,
      fade: 0.05,
      paint(b, y) {
        const t = [0x5c4a8a, 0x3c2f68, 0x2c2254, 0x201842] as const;
        ceiling(b, { y: y(0.05), depth: 64 * b.k, step: 38, tones: t });
        const r = hills(b, {
          y: y(0.87),
          waves: [
            [2, 9],
            [5, 5],
          ],
          rough: 2,
          tones: t,
        });
        teeth(b, { y: y(0.88), height: [30, 70], width: [22, 40], step: 118, tones: t });
        for (let i = 0; i < 5; i++) {
          const x = ((i + 0.3 + b.r() * 0.5) / 5) * b.w;
          crystals(
            b,
            x,
            r(x) + 4,
            (26 + b.r() * 26) * b.k,
            i % 2 ? [0xa0ffe8, 0x3ed8c0, 0x1f8a98] : [0xffd0f8, 0xe070e0, 0x8a3ab8],
          );
        }
      },
    },
    {
      id: 'near',
      scroll: 0.66,
      paint(b, y) {
        const t = [0x3a2c60, 0x241a44, 0x1a1236, 0x140c2a] as const;
        ceiling(b, { y: y(-0.02), depth: 50 * b.k, step: 70, tones: t });
        hills(b, {
          y: y(0.97),
          waves: [
            [2, 7],
            [5, 4],
          ],
          rough: 2,
          tones: t,
        });
        teeth(b, { y: y(0.98), height: [40, 84], width: [30, 56], step: 210, tones: t });
      },
    },
  ],
};

export const aurorawinter: BackdropTheme = {
  id: 'aurora',
  title: 'Northern lights',
  tags: ['winter', 'night', 'snow', 'aurora', 'arctic', 'ice'],
  haze: 0x3a5a98,
  terrain: 'glacier',
  fluid: 'nightwater',
  platforms: 'ice',
  motes: { kind: 'snow', n: 40, colors: [0xd8e8ff, 0xa8c0f0] },
  layers: [
    above([0x0a0c30, 0x121c4c, 0x1e3a74, 0x3a6a9c], (b, y) => stars(b, 170, y(0.6))),
    {
      id: 'aurora',
      scroll: 0.02,
      paint: (b, y) => aurora(b, y(0.4), y(0.32), [0x4af0a8, 0x3ac8e0, 0xa06af0]),
    },
    {
      id: 'mountains',
      scroll: 0.08,
      fade: 0.35,
      mist: [0.46, 0.68, 0.5],
      paint: (b, y) =>
        mountains(b, {
          y: y(0.68),
          height: [y(0.16), y(0.3)],
          step: 105,
          lit: 0x4a6aa8,
          shade: 0x26386e,
          snow: 0.8,
          snowLit: 0xb0d8f0,
          snowShade: 0x5a80c0,
        }),
    },
    {
      id: 'forest-far',
      scroll: 0.2,
      fade: 0.2,
      paint(b, y) {
        const r = hills(b, {
          y: y(0.7),
          waves: [
            [3, 6],
            [5, 4],
          ],
          tones: [0xc0e4f8, 0x88b4e0, 0x6a94cc, 0x547cb8],
        });
        for (const d of [0, 9])
          plant(b, whiteFir(0x1c1c44, [0xb0d8f0, 0x7aa4d8, 0x5a80c0]), r, {
            step: 12,
            h: [16, 30],
            leaf: [0x2f5a80, 0x223f6c, 0x1a2c56],
            gaps: 0.3,
            down: 4,
            sink: d,
          });
      },
    },
    {
      id: 'snowfield',
      scroll: 0.4,
      paint(b, y) {
        const r = hills(b, {
          y: y(0.8),
          waves: [
            [2, 12],
            [5, 3],
          ],
          tones: [0xd8f0ff, 0x9cc4ec, 0x7aa4dc, 0x6088c8, 0x4c70b0],
        });
        plant(b, whiteFir(0x1c1c44, [0xc8e8fc, 0x8ab4e4, 0x5a80c0]), r, {
          step: 40,
          h: [36, 62],
          leaf: [0x2a5478, 0x1c3862, 0x14264c],
          gaps: 0.42,
          down: 6,
        });
        const x = b.w * 0.62;
        igloo(b, x, r(x) + 9, 26 * b.k);
      },
    },
    {
      id: 'near',
      scroll: 0.64,
      paint(b, y) {
        const r = hills(b, {
          y: y(0.92),
          waves: [
            [2, 9],
            [3, 5],
          ],
          tones: [0xa8d0f0, 0x6890cc, 0x4c70b0, 0x3a5898, 0x2f4680],
        });
        plant(b, whiteFir(0x14143a, [0x8ab4e0, 0x5a84c4, 0x3a5a9c]), r, {
          step: 105,
          h: [70, 116],
          leaf: [0x1c4060, 0x142a4c, 0x0e1c3a],
          gaps: 0.2,
          down: 6,
          sink: 5,
        });
      },
    },
  ],
};

function igloo(b: Brush, x: number, y: number, r: number) {
  for (let i = 0; i <= r; i++) {
    const hw = Math.sqrt(r * r - (r - i) ** 2) * 1.15;
    for (let q = Math.round(-hw); q <= hw; q++) {
      const row = Math.floor(i / 6);
      const seam = i % 6 === 5 || (q + row * 6 + 60) % 12 === 0;
      const c = q < -hw * 0.3 ? 0xf0faff : q < hw * 0.5 ? 0xc0dcf6 : 0x8ab0e0;
      b.px(x + q, y - r + i, seam ? mix(c, 0x4c70b0, 0.35) : c);
    }
  }
  b.rect(x - r * 0.3, y - r * 0.42, r * 0.6, r * 0.42 + 1, 0xffc86a);
  b.ellipse(x, y - r * 0.42, r * 0.3, r * 0.2, 0xffc86a);
  b.rect(x - r * 0.3, y - r * 0.2, r * 0.6, r * 0.2 + 1, 0xff9a4a);
}
