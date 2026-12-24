/** Backdrop themes: fairy tales – a castle, a graveyard at night, a land of sweets. */
import type { BackdropTheme } from '../backdrop.ts';
import { castle as drawCastle, fence, grave, house, ironFence } from '../built.ts';
import {
  bare,
  bush,
  cane,
  leafy,
  lollipop,
  plant,
  poplar,
  tuft,
  type Leaf,
  type Plant,
} from '../flora.ts';
import { moon, stars, streaks, sun } from '../heaven.ts';
import { hills, mountains, tufts } from '../land.ts';
import { mix, type Brush, type Color } from '../paint.ts';
import { above, FIR, heaps, OAK } from './common.ts';

export const castle: BackdropTheme = {
  id: 'castle',
  title: 'Castle hills',
  tags: ['castle', 'medieval', 'knight', 'fantasy', 'fairy tale', 'evening'],
  haze: 0xf8d0c0,
  terrain: 'castlestone',
  fluid: 'water',
  platforms: 'stone',
  layers: [
    above([0x5a6ad0, 0x8a8ae0, 0xd8a8d8, 0xffc8b8, 0xffe8c8], (b, y) =>
      sun(b, 130, y(0.34), 19 * b.k, 0xfff6d8, { glow: 0xfff0d0 }),
    ),
    ...heaps(5, { light: 0xfff0e8, mid: 0xf8ccd0, shade: 0xd0a4d0 }, [0.14, 0.36]),
    {
      id: 'mountains',
      scroll: 0.08,
      fade: 0.55,
      mist: [0.4, 0.62, 0.5],
      paint: (b, y) =>
        mountains(b, {
          y: y(0.64),
          height: [y(0.16), y(0.32)],
          step: 100,
          lit: 0xa890d0,
          shade: 0x6c5aa8,
          snow: 0.3,
          snowLit: 0xfff0f0,
          snowShade: 0xc8b0e0,
        }),
    },
    {
      id: 'castle',
      scroll: 0.16,
      fade: 0.2,
      mist: [0.55, 0.78, 0.4],
      frames: 2,
      fps: 2,
      paint(b, y) {
        const cx = Math.round(b.w * 0.62);
        const r = hills(b, {
          y: y(0.69),
          waves: [
            [2, 5],
            [5, 4],
          ],
          tones: [0xa8d070, 0x7ab868, 0x60a064, 0x4c8a60],
        });
        // the hill it stands on
        const half = Math.round(130 * b.k);
        for (let x = -half; x < half; x++) {
          const f = Math.cos((x / half) * (Math.PI / 2)) ** 1.4;
          const top = Math.round(y(0.7) - f * 52 * b.k);
          for (let yy = top; yy < y(0.74); yy++) {
            const d = yy - top;
            const c = d < 2 ? 0xb8dc78 : x + d * 0.8 > 34 ? 0x528e60 : d < 14 ? 0x84c068 : 0x66a664;
            b.px(cx + x, yy, c);
          }
        }
        drawCastle(b, cx - 66 * b.k, y(0.7) - 45 * b.k, 132 * b.k, {
          wall: 0xd0c4e0,
          roof: 0x5a6ac8,
          window: 0x4a3a6a,
          flag: 0xff4f7a,
        });
        plant(b, [leafy, poplar], r, { step: 15, h: [12, 22], leaf: OAK, gaps: 0.45, down: 14 });
      },
    },
    {
      id: 'hills',
      scroll: 0.36,
      fade: 0.08,
      paint(b, y) {
        const r = hills(b, {
          y: y(0.78),
          waves: [
            [2, 12],
            [3, 6],
          ],
          tones: [0xbce468, 0x86cc50, 0x66b448, 0x4c9a46, 0x3c8244],
        });
        tufts(b, r, 60, 0x9cdc5c, { from: 8, to: 50 });
        for (const [f, wall] of [
          [0.12, 0xf0e0c8],
          [0.2, 0xe8d0b0],
          [0.27, 0xf0e0c8],
        ]) {
          const x = Math.round(f * b.w);
          house(b, x, r(x + 14) + 6, 30, 28, {
            wall,
            roof: 0xc05a48,
            timber: 0x7a4a34,
            window: 0xffe89a,
            door: 0x5a3424,
          });
        }
        plant(b, [poplar, leafy], r, {
          step: 30,
          h: [26, 46],
          leaf: [OAK, FIR],
          gaps: 0.48,
          down: 8,
        });
      },
    },
    {
      id: 'near',
      scroll: 0.64,
      paint(b, y) {
        const r = hills(b, {
          y: y(0.92),
          waves: [
            [2, 8],
            [3, 6],
          ],
          tones: [0x74b84a, 0x4a9444, 0x387c42, 0x2c663e, 0x22543a],
        });
        fence(b, (x) => r(x) + 2, 12, 0x9a6844, 19);
        const leaf: Leaf = [0x6cb848, 0x3c8a40, 0x235c38];
        plant(b, bush, r, { step: 58, h: [13, 24], leaf, gaps: 0.35, down: 8, sink: 4 });
        plant(b, leafy, r, { step: 110, h: [46, 66], leaf, gaps: 0.3, down: 6, sink: 4 });
      },
    },
  ],
};

/** gravestones of one colour, as a plant */
const graves =
  (c: Color): Plant =>
  (b, x, y, h) =>
    grave(b, x, y, h, c);

export const graveyard: BackdropTheme = {
  id: 'graveyard',
  title: 'Spooky graveyard',
  tags: ['halloween', 'night', 'spooky', 'ghost', 'graves', 'fog', 'chapel'],
  haze: 0x5c7a94,
  terrain: 'graveearth',
  fluid: 'swamp',
  platforms: 'stone',
  motes: { kind: 'fireflies', n: 14, colors: [0x9affb0, 0xc8ffd8] },
  layers: [
    above([0x120e2c, 0x1e2048, 0x344870, 0x5a8094, 0x9ab8a0], (b, y) => {
      stars(b, 60, y(0.4));
      moon(b, 420, y(0.28), Math.round(44 * b.k), { color: 0xf4f0c8, crater: 0xdcd4a4 });
    }),
    {
      id: 'clouds',
      scroll: 0.04,
      drift: 3,
      paint(b, y) {
        streaks(b, 9, [y(0.16), y(0.42)], 0x2a3458, 0.6);
        // bats
        for (let i = 0; i < 6; i++) {
          const x = Math.round(b.w * 0.55 + b.r() * 170);
          const yy = y(0.12 + b.r() * 0.24);
          b.rect(x, yy, 2, 2, 0x140e2a);
          for (const s of [-1, 1]) {
            b.rect(x + (s > 0 ? 2 : -3), yy - 1, 3, 1, 0x140e2a);
            b.rect(x + (s > 0 ? 4 : -4), yy, 2, 1, 0x140e2a);
          }
        }
      },
    },
    {
      id: 'hills-far',
      scroll: 0.12,
      fade: 0.42,
      mist: [0.5, 0.72, 0.5],
      paint(b, y) {
        const r = hills(b, {
          y: y(0.64),
          waves: [
            [2, 10],
            [5, 4],
          ],
          tones: [0x32485c, 0x283a50, 0x223248],
        });
        plant(b, bare, r, {
          step: 26,
          h: [24, 44],
          leaf: [0x2c3c54, 0x243248, 0x1c263c],
          gaps: 0.3,
        });
        const x = Math.round(b.w * 0.26);
        chapel(b, x, r(x) + 5, 92 * b.k, 0x34405c, 0x222a44, 0xffd86a);
      },
    },
    {
      id: 'graves',
      scroll: 0.32,
      fade: 0.12,
      mist: [0.68, 0.9, 0.45],
      paint(b, y) {
        const r = hills(b, {
          y: y(0.77),
          waves: [
            [2, 9],
            [3, 5],
          ],
          tones: [0x4a7060, 0x2f4c4c, 0x263e44, 0x20323c],
        });
        plant(b, graves(0x7a8a9c), r, {
          step: 25,
          h: [15, 25],
          leaf: OAK,
          gaps: 0.2,
          down: 20,
        });
        plant(b, bare, r, {
          step: 170,
          h: [84, 120],
          leaf: [0x3a3c50, 0x262640, 0x1c1a30],
          sink: 4,
        });
      },
    },
    {
      id: 'near',
      scroll: 0.64,
      paint(b, y) {
        const r = hills(b, {
          y: y(0.94),
          waves: [
            [2, 6],
            [3, 4],
          ],
          tones: [0x3a6450, 0x1e3438, 0x182a32, 0x14202a],
        });
        ironFence(b, (x) => r(x) + 2, 44 * b.k, 0x120e22, 9);
        plant(b, graves(0x5a6678), r, {
          step: 105,
          h: [30, 44],
          leaf: OAK,
          gaps: 0.2,
          down: 4,
          sink: 4,
        });
        plant(b, tuft, r, {
          step: 28,
          h: [8, 14],
          leaf: [0x3f7a5c, 0x2a5448, 0x1c3a3a],
          down: 5,
          sink: 3,
        });
      },
    },
  ],
};

function chapel(b: Brush, x: number, y: number, h: number, wall: Color, roof: Color, glow: Color) {
  const [tw, bw] = [h * 0.26, h * 0.52];
  // the nave
  b.rect(x + tw, y - h * 0.32, bw, h * 0.32 + 1, wall);
  for (let i = 0; i < h * 0.24; i++)
    b.rect(x + tw - 2, y - h * 0.32 - i, bw + 4 - i * 0.7, 1, roof);
  for (let i = 0; i < 3; i++)
    b.rect(x + tw + bw * (0.16 + i * 0.28), y - h * 0.24, 3, h * 0.14, glow);
  // the tower with its spire and cross
  b.rect(x, y - h * 0.58, tw, h * 0.58 + 1, wall);
  b.rect(x + tw * 0.7, y - h * 0.58, tw * 0.3, h * 0.58 + 1, roof);
  for (let i = 0; i < h * 0.34; i++) {
    const hw = (i / (h * 0.34)) * (tw / 2 + 2);
    b.rect(x + tw / 2 - hw, y - h * 0.92 + i, hw * 2, 1, roof);
  }
  b.rect(x + tw / 2, y - h, 1, h * 0.1, roof);
  b.rect(x + tw / 2 - 2, y - h * 0.97, 5, 1, roof);
  b.disk(x + tw / 2, y - h * 0.46, h * 0.045, glow);
  b.rect(x + tw * 0.35, y - h * 0.14, tw * 0.32, h * 0.14 + 1, roof);
}

const PINK: Leaf = [0xffc0e0, 0xff86b8, 0xd8558f];
const SWEETS = [0xffffff, 0xffd23f, 0x7ae0e8, 0xb8a0ff];

/** A mountain of ice cream: three scoops and a cherry. */
function scoops(b: Brush, x: number, foot: number, r: number, c: Color) {
  for (const [dx, dy, k] of [
    [-0.75, 0, 0.85],
    [0.75, 0, 0.85],
    [0, -0.85, 0.9],
  ]) {
    const [cx, cy, rr] = [x + dx * r, foot - r * 0.4 + dy * r, r * k];
    b.disk(cx, cy, rr, mix(c, 0xc060a0, 0.28));
    b.disk(cx - rr * 0.12, cy - rr * 0.12, rr * 0.87, c);
    b.disk(cx - rr * 0.35, cy - rr * 0.4, rr * 0.32, mix(c, 0xffffff, 0.6));
  }
  b.disk(x, foot - r * 2.2, r * 0.17, 0xff4060);
  b.rect(x, foot - r * 2.6, 1, r * 0.3, 0x8a5530);
}

export const candy: BackdropTheme = {
  id: 'candy',
  title: 'Candy land',
  tags: ['candy', 'sweet', 'pink', 'fairy tale', 'kids', 'cake'],
  haze: 0xffe8f4,
  terrain: 'cake',
  fluid: 'syrup',
  platforms: 'candy',
  motes: { kind: 'petals', n: 22, colors: [0xff86b8, 0xffd23f, 0x7ae0e8, 0xb8a0ff] },
  layers: [
    above([0x7ac8ff, 0xb0d8ff, 0xe8d8ff, 0xffe0f0], (b, y) =>
      sun(b, 500, y(0.18), 17 * b.k, 0xfff4b0, { glow: 0xffffff }),
    ),
    ...heaps(5, { light: 0xffffff, mid: 0xffe0f0, shade: 0xf8b8dc }, [0.16, 0.4]),
    {
      id: 'ices',
      scroll: 0.1,
      fade: 0.42,
      mist: [0.48, 0.66, 0.4],
      paint(b, y) {
        b.rect(0, y(0.64), b.w, b.h, 0xf8c0d8);
        b.along(
          118,
          (x, i) =>
            scoops(
              b,
              x,
              y(0.66),
              (30 + b.r() * 18) * b.k,
              [0xffb0d0, 0xfff0c8, 0xb8ecd8, 0xd8c0ff][i % 4],
            ),
          0.4,
        );
      },
    },
    {
      id: 'hills-far',
      scroll: 0.22,
      fade: 0.2,
      paint(b, y) {
        const r = hills(b, {
          y: y(0.68),
          waves: [
            [3, 11],
            [5, 4],
          ],
          tones: [0xffffff, 0xffd8ea, 0xffb8d8, 0xfaa0cc],
          rim: 3,
        });
        plant(b, [lollipop, cane], r, {
          step: 34,
          h: [22, 40],
          leaf: [
            [0xffc0e0, 0xff5f9a, 0xd83a80],
            [0xc0f0f0, 0x3ac8d8, 0x2a98b8],
            [0xfff0a0, 0xffb83a, 0xe08a2a],
          ],
          gaps: 0.2,
          down: 8,
        });
      },
    },
    {
      id: 'hills',
      scroll: 0.38,
      paint(b, y) {
        const r = hills(b, {
          y: y(0.78),
          waves: [
            [2, 13],
            [5, 4],
          ],
          tones: [0xffffff, 0xc8f8dc, 0xa0ecc8, 0x80dcb8, 0x68ccac],
          rim: 3,
        });
        const x = Math.round(b.w * 0.3);
        // the gingerbread house
        house(b, x, r(x + 22) + 8, 46 * b.k, 48 * b.k, {
          wall: 0xc07a48,
          roof: 0xfff4fa,
          window: 0xffe86a,
          door: 0xff5f9a,
          timber: 0xfff4fa,
          chimney: true,
        });
        plant(b, lollipop, r, {
          step: 52,
          h: [40, 66],
          leaf: [
            [0xffc0e0, 0xff5f9a, 0xd83a80],
            [0xe0d0ff, 0x9a70f0, 0x7048c8],
            [0xfff0a0, 0xffa03a, 0xe07a2a],
          ],
          gaps: 0.25,
          down: 8,
        });
        plant(b, bush, r, { step: 28, h: [8, 15], leaf: PINK, gaps: 0.4, down: 16, sink: 3 });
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
          tones: [0xfff0f8, 0xff9ac8, 0xf880b8, 0xe868a8, 0xd85898],
          rim: 4,
        });
        for (let i = 0; i < 90; i++) {
          const x = b.r() * b.w;
          const flat = b.r() < 0.5;
          b.rect(x, r(x) + 8 + b.r() * 40, flat ? 4 : 2, flat ? 2 : 4, b.r.pick(SWEETS));
        }
        plant(b, cane, r, {
          step: 120,
          h: [56, 92],
          leaf: [0xff8aa0, 0xff4060, 0xc02a50],
          gaps: 0.1,
          down: 6,
          sink: 4,
        });
      },
    },
  ],
};
