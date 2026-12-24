/** Backdrop themes: cities, streets, works – and the eighties. */
import type { BackdropTheme } from '../backdrop.ts';
import {
  cables,
  castle,
  chimney,
  crane,
  hall,
  house,
  neonSign,
  ruin,
  ship,
  skyline,
  tank,
  windows,
} from '../built.ts';
import { bare, bush, leafy, palm, plant, tuft, type Leaf } from '../flora.ts';
import { clouds, moon, stars, streaks, stripedSun, sun } from '../heaven.ts';
import { hills, sea } from '../land.ts';
import { mix, type Color } from '../paint.ts';
import { above, heaps, OAK, OLIVE } from './common.ts';

/** pixel signs (neonSign): letters and pictures */
const SIGNS = {
  hotel: [
    'a.a.aaa.aaa.aaa.a..',
    'a.a.a.a..a..a...a..',
    'aaa.a.a..a..aa..a..',
    'a.a.a.a..a..a...a..',
    'a.a.aaa..a..aaa.aaa',
  ],
  play: [
    'aaa.a...aaa.a.a',
    'a.a.a...a.a.a.a',
    'aaa.a...aaa..a.',
    'a...a...a.a..a.',
    'a...aaa.a.a..a.',
  ],
  game: [
    'aaa.aaa.a...a.aaa',
    'a...a.a.aa.aa.a..',
    'a.a.aaa.a.a.a.aa.',
    'a.a.a.a.a...a.a..',
    'aaa.a.a.a...a.aaa',
  ],
  duck: [
    '...aaaa....',
    '..aaaaaa...',
    '..aabaaacc.',
    '..aaaaaccc.',
    '...aaaa....',
    'a..aaaaaa..',
    'aaaaaaaaaa.',
    'aaaaaaaaaa.',
    '.aaaaaaaa..',
    '...c..c....',
  ],
  pad: [
    '..aaaaaaaaa..',
    '.aaaaaaaaaaa.',
    'aabaaaaaaacaa',
    'abbbaaaaacaca',
    'aabaaaaaaacaa',
    'aaaaaaaaaaaaa',
    'aaaa.....aaaa',
    '.aa.......aa.',
  ],
  heart: ['.aa.aa.', 'aaaaaaa', 'aaaaaaa', '.aaaaa.', '..aaa..', '...a...'],
  arrow: ['...aa...', '...aaa..', 'aaaaaaa.', 'aaaaaaaa', 'aaaaaaa.', '...aaa..', '...aa...'],
} satisfies Record<string, string[]>;

export const harbour: BackdropTheme = {
  id: 'harbour',
  title: 'Pirate harbour',
  tags: ['pirate', 'ship', 'sea', 'town', 'sunset', 'port'],
  haze: 0xffd0a0,
  terrain: 'quay',
  fluid: 'sea',
  platforms: 'wood',
  layers: [
    above(
      [0x4a5cc0, 0x8a78d0, 0xe09ab8, 0xffbe98, 0xffe0b0],
      (b, y) => sun(b, 338, y(0.45), 24 * b.k, 0xfff2c8, { glow: 0xffe6b0 }),
      0.58,
    ),
    ...heaps(5, { light: 0xffe8d8, mid: 0xf8bcb8, shade: 0xc890c0 }, [0.16, 0.36]),
    {
      id: 'sea',
      scroll: 0.08,
      frames: 6,
      fps: 4,
      paint: (b, y) =>
        sea(b, {
          y: y(0.56),
          tones: [0xf0b8a8, 0xb894b8, 0x7a7cb8, 0x4f64a8, 0x3c5098],
          foam: 0xffe8d0,
          glint: 0.53,
          glintColor: 0xfff2c8,
        }),
    },
    {
      id: 'ships-far',
      scroll: 0.12,
      fade: 0.42,
      paint(b, y) {
        ship(b, b.w * 0.14, y(0.58), 54 * b.k, { hull: 0x6a4a5a, sail: 0xf0dcd0 });
        ship(b, b.w * 0.55, y(0.575), 38 * b.k, { hull: 0x6a4a5a, sail: 0xf0dcd0 });
        const x = b.w * 0.8;
        b.rect(x - 60, y(0.555), 150, 6, 0x6a5a70);
        castle(b, x - 34, y(0.56), 84 * b.k, { wall: 0x9a86a0, roof: 0x7a5a80, window: 0xffd88a });
      },
    },
    {
      id: 'ship',
      scroll: 0.24,
      fade: 0.06,
      paint: (b, y) =>
        ship(b, b.w * 0.36, y(0.72), 158 * b.k, {
          hull: 0x7a4428,
          sail: 0xf8e6d0,
          trim: 0xe0a840,
          flag: 0x241a33,
        }),
    },
    {
      id: 'town',
      scroll: 0.4,
      fade: 0.05,
      paint(b, y) {
        const q = y(0.79);
        // the quay on its posts, with a gap where one sees the ship
        const [x0, x1] = [Math.round(b.w * 0.62), Math.round(b.w * 1.14)];
        b.rect(x0, q, x1 - x0, b.h - q, 0x6a4a50);
        b.rect(x0, q, x1 - x0, 3, 0xc8925a);
        b.rect(x0, q + 3, x1 - x0, 2, 0x4a2f3c);
        for (let x = x0 + 4; x < x1; x += 22) {
          b.rect(x, q + 5, 5, b.h, 0x8a5a48);
          b.rect(x + 3, q + 5, 2, b.h, 0x553648);
        }
        const looks = [
          [0xf4d8a8, 0xc8553c],
          [0xe8a880, 0x7a4a6a],
          [0xc8d8c0, 0xa8482f],
          [0xf0c0a0, 0x5a5a88],
        ];
        for (let x = x0 + 14, i = 0; x < x1 - 40; i++) {
          const w = Math.round(30 + b.r() * 14);
          const [wall, roof] = looks[i % 4];
          house(b, x, q, w, (46 + b.r() * 26) * b.k, {
            wall,
            roof,
            window: 0xffe89a,
            timber: 0x6b3f22,
            door: 0x4a2a24,
            chimney: i % 2 === 0,
          });
          x += w + (i % 3 === 2 ? 26 : 1);
        }
        crane(b, b.w * 0.645, q, 74 * b.k, 0x6b3f22, true);
      },
    },
    {
      id: 'near',
      scroll: 0.66,
      paint(b, y) {
        const q = y(0.93);
        const n = Math.max(1, Math.round(b.w / 80));
        const span = b.w / n;
        for (let i = 0; i < n; i++) {
          const x = Math.round(i * span);
          b.rect(x + 20, q - 26, 7, b.h, 0x5a3430);
          b.rect(x + 25, q - 26, 2, b.h, 0x3a2030);
          b.rect(x + 19, q - 28, 9, 3, 0x7a4a38);
          b.rect(x + 19, q - 18, 9, 2, 0xc8a070);
          // the rope to the next post
          for (let j = 0; j < span - 7; j++)
            b.rect(x + 27 + j, q - 17 + Math.sin((j / (span - 7)) * Math.PI) * 11, 1, 2, 0xb08858);
        }
        b.rect(0, q, b.w, b.h, 0x4a2c34);
        b.rect(0, q, b.w, 3, 0x9a6444);
        b.rect(0, q + 3, b.w, 2, 0x2f1c2c);
      },
    },
  ],
};

export const city: BackdropTheme = {
  id: 'city',
  title: 'City by day',
  tags: ['city', 'skyline', 'day', 'modern', 'street', 'park'],
  haze: 0xcfe6f8,
  terrain: 'street',
  fluid: 'water',
  platforms: 'metal',
  layers: [
    above([0x4a94f4, 0x74b4fc, 0xa8d6fc, 0xe4f4f8], (b, y) =>
      sun(b, 520, y(0.16), 14 * b.k, 0xfffbe0, { glow: 0xffffff }),
    ),
    ...heaps(5, { light: 0xffffff, mid: 0xe8f2fe, shade: 0xc0d6f2 }, [0.16, 0.36]),
    {
      id: 'skyline-far',
      scroll: 0.1,
      fade: 0.66,
      paint: (b, y) =>
        skyline(b, {
          y: y(0.72),
          height: [60, 150],
          width: [18, 42],
          walls: [0x6a86b8, 0x7a94c0],
          gap: 1,
        }),
    },
    {
      id: 'skyline-mid',
      scroll: 0.2,
      fade: 0.38,
      mist: [0.5, 0.8, 0.3],
      paint: (b, y) =>
        skyline(b, {
          y: y(0.78),
          height: [50, 140],
          width: [26, 50],
          walls: [0x8a9cc8, 0xa89ac0, 0x7a90b8],
          windows: { off: 0x5a74a8, on: [0xd8f0ff], lit: 0.25, size: [2, 3, 2, 3] },
          gap: 5,
        }),
    },
    {
      id: 'houses',
      scroll: 0.38,
      fade: 0.1,
      paint: (b, y) =>
        skyline(b, {
          y: y(0.88),
          height: [50, 112],
          width: [38, 66],
          walls: [0xd87858, 0xe8b070, 0x7a88b8, 0xc8a8a0, 0x5fa0a8],
          windows: { off: 0x4a5a88, on: [0xc8ecff], lit: 0.35, size: [4, 6, 4, 6] },
          gap: 8,
        }),
    },
    {
      id: 'park',
      scroll: 0.62,
      paint(b, y) {
        const r = hills(b, {
          y: y(0.93),
          waves: [
            [2, 3],
            [3, 2],
          ],
          tones: [0x8bd84e, 0x5cb840, 0x46a03c, 0x388a3c],
        });
        plant(b, [leafy, leafy, bush], r, {
          step: 36,
          h: [26, 48],
          leaf: [OAK, OLIVE],
          gaps: 0.3,
          down: 3,
          sink: 3,
        });
        for (const f of [0.08, 0.42, 0.8]) {
          const x = Math.round(f * b.w);
          const top = Math.round(r(x) - 47 * b.k);
          b.rect(x, top, 2, 49 * b.k, 0x37333f);
          b.rect(x - 6, top, 14, 2, 0x37333f);
          for (const q of [-7, 5]) b.rect(x + q, top + 2, 4, 4, 0xfff4c8);
        }
      },
    },
  ],
};

export const citynight: BackdropTheme = {
  id: 'citynight',
  title: 'City at night',
  tags: ['city', 'skyline', 'night', 'windows', 'lights', 'roofs'],
  haze: 0x6a4aa8,
  terrain: 'street',
  fluid: 'nightwater',
  platforms: 'metal',
  layers: [
    above(
      [0x0e0a30, 0x20164e, 0x442c7c, 0x8a4a94, 0xe07a88],
      (b, y) => {
        stars(b, 80, y(0.45));
        moon(b, 128, y(0.2), Math.round(17 * b.k), { phase: 0.42 });
      },
      0.78,
    ),
    {
      id: 'streaks',
      scroll: 0.03,
      drift: 1.6,
      paint: (b, y) => streaks(b, 6, [y(0.26), y(0.5)], 0xc07ab0, 0.35),
    },
    {
      id: 'skyline-far',
      scroll: 0.1,
      fade: 0.45,
      paint: (b, y) =>
        skyline(b, {
          y: y(0.76),
          height: [70, 178],
          width: [18, 40],
          walls: [0x3a2c78, 0x443284],
          windows: {
            off: 0x3a2c78,
            on: [0xe8a0b0, 0xffc890],
            lit: 0.13,
            size: [1, 2, 2, 3],
          },
          gap: 1,
        }),
    },
    {
      id: 'skyline-mid',
      scroll: 0.2,
      fade: 0.14,
      paint: (b, y) =>
        skyline(b, {
          y: y(0.82),
          height: [60, 160],
          width: [28, 54],
          walls: [0x2c2258, 0x34285f, 0x282454],
          windows: {
            off: 0x1e1840,
            on: [0xffd86a, 0xffb45a, 0x9ad8f0],
            lit: 0.32,
            size: [2, 3, 2, 3],
            blink: 0.06,
          },
          gap: 4,
          beacon: 0xff4057,
        }),
    },
    {
      id: 'houses',
      scroll: 0.4,
      paint(b, y) {
        skyline(b, {
          y: y(0.92),
          height: [44, 104],
          width: [44, 74],
          walls: [0x241a46, 0x1e183e, 0x2a1c46],
          windows: {
            off: 0x15102e,
            on: [0xffe08a, 0xffc25a, 0xff9a5a],
            lit: 0.34,
            size: [4, 6, 4, 6],
            blink: 0.08,
          },
          gap: 6,
        });
        neonSign(
          b,
          Math.round(b.w * 0.3),
          y(0.74),
          SIGNS.hotel,
          { a: 0xff4f9a },
          { frame: 0x3a2a5a },
        );
      },
    },
    {
      id: 'roofs',
      scroll: 0.66,
      paint(b, y) {
        cables(b, y(0.72), 16, 214, 0x120c26, y(1));
        b.rect(0, y(0.95), b.w, b.h, 0x120c26);
        b.rect(0, y(0.95), b.w, 1, 0x3a2a68);
      },
    },
  ],
};

export const ruins: BackdropTheme = {
  id: 'ruins',
  title: 'Ruined city',
  tags: ['ruins', 'war', 'zombie', 'post-apocalypse', 'smoke', 'rubble'],
  haze: 0xd0a47c,
  terrain: 'rubble',
  fluid: 'swamp',
  platforms: 'metal',
  motes: { kind: 'embers', n: 18, colors: [0xffc078, 0xff8a4a] },
  layers: [
    above([0x584a54, 0x7a6058, 0xa88264, 0xd8ac80], (b, y) =>
      sun(b, 410, y(0.32), 19 * b.k, 0xffdca0, { glow: 0xffd090 }),
    ),
    {
      id: 'smoke-far',
      scroll: 0.04,
      drift: 2,
      fade: 0.2,
      paint: (b, y) =>
        clouds(b, {
          n: 7,
          y: [y(0.14), y(0.42)],
          w: [100, 210],
          flat: 0.24,
          tones: { light: 0xa88a78, mid: 0x8e7268, shade: 0x76605e },
        }),
    },
    {
      id: 'skyline-far',
      scroll: 0.1,
      fade: 0.55,
      paint(b, y) {
        for (let x = 0; x < b.w;) {
          const w = Math.round(20 + b.r() * 26);
          ruin(b, x, y(0.72), w, (50 + b.r() * 110) * b.k, 0x6a5458);
          x += w + Math.round(b.r() * 12);
        }
        b.rect(0, y(0.72), b.w, b.h, 0x6a5458);
      },
    },
    {
      id: 'skyline-mid',
      scroll: 0.22,
      fade: 0.24,
      mist: [0.55, 0.82, 0.4],
      paint(b, y) {
        for (let x = 0; x < b.w;) {
          const w = Math.round(34 + b.r() * 30);
          const wall = b.r.pick([0x5e4a4c, 0x6a5048, 0x54464e]);
          ruin(b, x, y(0.8), w, (56 + b.r() * 90) * b.k, wall);
          x += w + 8 + Math.round(b.r() * 40);
        }
        hills(b, {
          y: y(0.79),
          waves: [
            [5, 4],
            [9, 3],
          ],
          rough: 2,
          tones: [0x7a6050, 0x5e4a44, 0x54423f],
        });
      },
    },
    {
      id: 'houses',
      scroll: 0.42,
      paint(b, y) {
        for (const [f, w, h, c] of [
          [0.05, 72, 124, 0x54424a],
          [0.36, 54, 74, 0x5c4644],
          [0.7, 88, 142, 0x4c3e4a],
        ])
          ruin(b, Math.round(b.w * f), y(0.9), w, h * b.k, c);
        const r = hills(b, {
          y: y(0.89),
          waves: [
            [4, 6],
            [7, 4],
          ],
          rough: 3,
          tones: [0x7c6254, 0x5a4644, 0x4a3a3e, 0x3e3038],
        });
        plant(b, bare, r, {
          step: 120,
          h: [40, 64],
          leaf: [0x5a4444, 0x3e2f38, 0x2e2230],
          gaps: 0.2,
          sink: 3,
        });
      },
    },
    {
      id: 'near',
      scroll: 0.68,
      paint(b, y) {
        const r = hills(b, {
          y: y(0.98),
          waves: [
            [3, 7],
            [7, 3],
          ],
          rough: 3,
          tones: [0x54424a, 0x382c38, 0x2c2230],
        });
        cables(b, y(0.66), 20, 320, 0x2a2030, y(1));
        // bent iron rods
        for (let i = 0; i < 9; i++) {
          const x = b.r() * b.w;
          for (let j = 0; j < 16; j++) b.px(x + j * 0.45 * (i % 2 ? 1 : -1), r(x) - j, 0x2c2230);
        }
      },
    },
  ],
};

export const synthwave: BackdropTheme = {
  id: 'synthwave',
  title: 'Synthwave grid',
  tags: ['retro', '80s', 'neon', 'grid', 'arcade', 'sunset', 'pink'],
  haze: 0xc02a8a,
  terrain: 'neongrid',
  fluid: 'plasma',
  platforms: 'neon',
  layers: [
    above(
      [0x120634, 0x2a0a54, 0x6a1478, 0xc8308c, 0xff7a8a],
      (b, y) => {
        stars(b, 110, y(0.42));
        stripedSun(
          b,
          b.w / 2,
          y(0.45),
          Math.round(78 * b.k),
          [0xfff07a, 0xffd23f, 0xff9a4c, 0xff5f8a, 0xf0389a],
        );
      },
      0.62,
    ),
    {
      id: 'mountains',
      scroll: 0.06,
      paint(b, y) {
        const [line, line2] = [b.jag(17), b.jag(61)];
        const foot = y(0.63);
        for (let x = 0; x < b.w; x++) {
          // lower in the middle, where the sun is
          const c = Math.abs(x / b.w - 0.5) * 2;
          const up = (10 + 50 * c ** 1.2 + line(x) * 16 + line2(x) * 22 * c) * b.k;
          const t = Math.min(foot - 2, Math.round(foot - up));
          for (let yy = t; yy < foot; yy++) {
            const d = yy - t;
            b.px(x, yy, d < 1 ? 0x5ae8ff : yy > foot - 8 ? 0x4a1470 : d < 9 ? 0x3a1064 : 0x260a4c);
          }
        }
        // wires over the slopes
        for (let i = 0; i < Math.round(b.w / 20); i++) {
          let x = i * 20;
          while (b.alpha(x, foot - 9) && b.get(x, foot - 9) === 0) x++;
          let yy = 0;
          while (yy < foot && !b.alpha(x, yy)) yy++;
          const lean = i % 2 ? 0.7 : -0.7;
          for (let q = yy + 1; q < foot - 1; q++) b.px(x + (q - yy) * lean, q, 0x6a2aa0);
        }
      },
    },
    {
      id: 'grid',
      scroll: 0,
      frames: 8,
      fps: 12,
      paint(b, y) {
        const [h0, H] = [y(0.63), b.h - y(0.63)];
        for (let yy = 0; yy < H; yy++) {
          const f = yy / H;
          const c = f < 0.08 ? 0x7a1a80 : f < 0.22 ? 0x4c1068 : f < 0.5 ? 0x300a54 : 0x1e0644;
          b.rect(0, h0 + yy, b.w, 1, c);
        }
        const cx = b.w / 2;
        for (let i = -60; i <= 60; i++)
          for (let yy = 2; yy < H; yy++) {
            // a row is as long as the line runs sideways in it: no gaps
            const at = (q: number) => cx + i * (5 + (q / H) * 62) * b.k;
            const [x0, x1] = [at(yy), at(yy + 1)].sort((p, q) => p - q);
            if (x1 < 0 || x0 >= b.w) continue;
            const c = yy < H * 0.14 ? 0x8a2a94 : yy < H * 0.4 ? 0xc03cb0 : 0xf04fc0;
            for (let x = Math.floor(x0); x <= Math.floor(Math.max(x0, x1 - 1)); x++)
              if (x >= 0 && x < b.w) b.px(x, h0 + yy, c);
          }
        // rows that come nearer (1 / z); the far ones would run together
        let last = H;
        for (let i = 0; i < 26; i++) {
          const z = 0.9 + i * 0.55 - (b.frame / b.frames) * 0.55;
          const yy = Math.round((H * 0.95) / z);
          if (yy >= H || last - yy < 3) continue;
          last = yy;
          b.rect(0, h0 + yy, b.w, 1, yy < H * 0.14 ? 0xb038a8 : 0xff6fd0);
        }
        b.rect(0, h0, b.w, 1, 0xffc0f0);
        b.rect(0, h0 + 1, b.w, 1, 0xff4fc0);
      },
    },
    {
      id: 'palms',
      scroll: 0.5,
      paint(b, y) {
        const leaf: Leaf = [0x3a1a6a, 0x220c48, 0x160834];
        for (const [f, h] of [
          [0.05, 150],
          [0.13, 112],
          [0.9, 158],
          [0.8, 104],
        ])
          palm(b, f * b.w, y(0.9), h * b.k, leaf, 0x1a0a3a);
        const r = hills(b, {
          y: y(0.89),
          waves: [
            [2, 3],
            [5, 2],
          ],
          tones: [0x8a2ac8, 0x1a0a3a, 0x140730],
          rim: 1,
        });
        plant(b, tuft, r, { step: 22, h: [8, 15], leaf, down: 2 });
      },
    },
  ],
};

export const neonstreet: BackdropTheme = {
  id: 'neonstreet',
  title: 'Arcade street',
  tags: ['arcade', 'neon', 'retro', 'night', 'street', 'signs', 'rain'],
  haze: 0x4a2a88,
  terrain: 'arcade',
  fluid: 'plasma',
  platforms: 'neon',
  motes: { kind: 'rain', n: 50, colors: [0x9a8ae0, 0x7a6ac8] },
  layers: [
    above([0x0c0628, 0x1c0e48, 0x3a1a72, 0x7a2a8e], (b, y) => stars(b, 40, y(0.3)), 0.8),
    {
      id: 'towers',
      scroll: 0.1,
      fade: 0.4,
      paint: (b, y) =>
        skyline(b, {
          y: y(0.85),
          height: [120, 236],
          width: [26, 52],
          walls: [0x2c1c62, 0x34206e],
          windows: {
            off: 0x2c1c62,
            on: [0xff8ac0, 0x6fe0f0, 0xb08aff],
            lit: 0.16,
            size: [2, 2, 3, 4],
          },
          gap: 6,
          beacon: 0xff4057,
        }),
    },
    {
      id: 'houses',
      scroll: 0.24,
      fade: 0.12,
      paint(b, y) {
        const at = (f: number) => Math.round(b.w * f);
        const frame = 0x4a3a7a;
        // the posts of the signs on the roofs
        for (const [f, w] of [
          [0.12, 22],
          [0.44, 30],
          [0.76, 21],
        ])
          for (const q of [3, w - 5]) b.rect(at(f) + q, y(0.44), 2, y(0.4), frame);
        skyline(b, {
          y: y(0.9),
          height: [100, 170],
          width: [56, 86],
          walls: [0x2a1a50, 0x221848, 0x321c54],
          windows: {
            off: 0x160e34,
            on: [0xffb45a, 0xff6fb0, 0x5ae0f0],
            lit: 0.26,
            size: [5, 6, 5, 8],
            blink: 0.1,
          },
          gap: 5,
        });
        neonSign(
          b,
          at(0.12),
          y(0.42),
          SIGNS.duck,
          { a: 0xffd23f, b: 0x140c1c, c: 0xff9a3c },
          { scale: 2, frame },
        );
        neonSign(b, at(0.44), y(0.5), SIGNS.play, { a: 0x3ef2ff }, { scale: 2, frame });
        neonSign(b, at(0.76), y(0.38), SIGNS.heart, { a: 0xff4f9a }, { scale: 3, frame });
      },
    },
    {
      id: 'arcades',
      scroll: 0.44,
      paint(b, y) {
        const foot = y(0.94);
        const n = Math.max(1, Math.round(b.w / 128));
        for (let i = 0; i < n; i++) {
          const x = Math.round((i * b.w) / n);
          const w = Math.round(b.w / n) - 5;
          const h = Math.round((74 + b.r() * 22) * b.k);
          const wall = b.r.pick([0x2f1c58, 0x3a1c4e, 0x20204e]);
          b.rect(x, foot - h, w, h, wall);
          b.rect(x, foot - h, w, 2, mix(wall, 0xffffff, 0.25));
          b.rect(x + w - 5, foot - h, 5, h, mix(wall, 0x140c1c, 0.4));
          const glow = [0xff4f9a, 0x3ef2ff, 0xffd23f, 0x8a5cff, 0x6fdc4a][i % 5];
          // the shop window, bright inside, machines in front of it
          const [wx, wy, ww, wh] = [
            x + 8,
            Math.round(foot - h * 0.5),
            w - 42,
            Math.round(h * 0.42),
          ];
          b.rect(wx - 2, wy - 2, ww + 4, wh + 4, glow);
          b.rect(wx, wy, ww, wh, mix(glow, 0x2a1050, 0.55));
          b.rect(wx, wy, ww, 4, mix(glow, 0xffffff, 0.45));
          const mh = Math.round(22 * b.k);
          for (let mx = wx + 5; mx < wx + ww - 9; mx += 15) {
            b.rect(mx, wy + wh - mh, 10, mh, 0x1c1038);
            b.rect(mx + 2, wy + wh - mh + 4, 6, 6, 0x9af0ff);
            b.light(mx + 2, wy + wh - mh + 4, 6, 6, b.r.pick([0xffd23f, 0x6fdc4a, 0xff8ac0]), {
              kind: 'blink',
              period: 1.5 + b.r() * 2,
            });
          }
          const dh = Math.round(h * 0.46);
          b.rect(x + w - 27, foot - dh, 16, dh, mix(glow, 0xffffff, 0.3));
          b.rect(x + w - 25, foot - dh + 2, 12, dh, mix(glow, 0x2a1050, 0.35));
          // an awning and the sign on it
          const ay = Math.round(foot - h * 0.6);
          for (let q = 0; q < w; q++) {
            const on = q % 8 < 4;
            b.rect(x + q, ay, 1, on ? 6 : 5, on ? glow : 0xf4f0ff);
          }
          const sign = [SIGNS.game, SIGNS.pad, SIGNS.hotel, SIGNS.arrow, SIGNS.play][i % 5];
          neonSign(
            b,
            x + 14,
            ay - sign.length * 2 - 5,
            sign,
            { a: glow, b: 0x3ef2ff, c: 0xffd23f },
            { scale: 2, frame: mix(glow, 0x140c1c, 0.5) },
          );
        }
        // the wet street mirrors the lights
        for (let yy = foot; yy < b.h; yy++)
          for (let x = 0; x < b.w; x++) {
            const wob = yy % 3 ? 0 : ((yy * 7) % 5) - 2;
            const c = b.get(x + wob, Math.round(foot - 1 - (yy - foot) * 2.2));
            b.px(x, yy, yy === foot ? 0x5a3a8a : mix(c < 0 ? 0x140a30 : c, 0x120830, 0.62));
          }
      },
    },
    {
      id: 'cables',
      scroll: 0.7,
      paint(b, y) {
        cables(b, y(0.12), 22, 320, 0x0e0824);
        const n = Math.max(1, Math.round(b.w / 320));
        const span = b.w / n;
        for (let i = 0; i < n * 6; i++) {
          // lanterns on the cable
          const f = ((i % 6) + 0.5) / 6;
          const x = Math.round((Math.floor(i / 6) + f) * span);
          const yy = Math.round(y(0.12) + 5 + Math.sin(f * Math.PI) * 27);
          b.disk(x, yy + 5, 4.5, 0xd8305a);
          b.rect(x - 4, yy + 3, 8, 3, 0xff6a6a);
          b.rect(x - 2, yy, 4, 1, 0xffd23f);
          b.rect(x - 2, yy + 9, 4, 1, 0xffd23f);
        }
      },
    },
  ],
};

export const factory: BackdropTheme = {
  id: 'factory',
  title: 'Factory',
  tags: ['industry', 'factory', 'chimney', 'smoke', 'steampunk', 'evening'],
  haze: 0xe0a078,
  terrain: 'steel',
  fluid: 'acid',
  platforms: 'metal',
  layers: [
    above([0x4a3a70, 0x7a5080, 0xc07878, 0xf0a870, 0xffd898], (b, y) =>
      sun(b, 320, y(0.46), 30 * b.k, 0xfff0c0, { glow: 0xffe0a0 }),
    ),
    {
      id: 'smog',
      scroll: 0.03,
      drift: 2,
      paint: (b, y) =>
        clouds(b, {
          n: 6,
          y: [y(0.12), y(0.4)],
          w: [100, 200],
          flat: 0.2,
          tones: { light: 0xf0b89a, mid: 0xc88a8a, shade: 0x9a6a84 },
        }),
    },
    {
      id: 'works-far',
      scroll: 0.1,
      fade: 0.55,
      paint(b, y) {
        const foot = y(0.72);
        for (const f of [0.06, 0.13, 0.42, 0.63, 0.7, 0.92])
          chimney(b, f * b.w, foot, (80 + b.r() * 70) * b.k, { wall: 0x6a5478 });
        for (let i = 0; i < 5; i++)
          hall(
            b,
            Math.round((i * b.w) / 5),
            foot,
            b.w / 5 - 8,
            (34 + b.r() * 26) * b.k,
            0x6a5478,
            0xe8a880,
          );
        b.rect(0, foot, b.w, b.h, 0x6a5478);
      },
    },
    {
      id: 'works',
      scroll: 0.24,
      fade: 0.2,
      mist: [0.6, 0.84, 0.3],
      frames: 8,
      fps: 5,
      paint(b, y) {
        const foot = y(0.8);
        for (const [f, h] of [
          [0.1, 150],
          [0.17, 128],
          [0.72, 168],
        ])
          chimney(b, f * b.w, foot, h * b.k, {
            wall: 0xb06050,
            band: 0xf0e0d0,
            smoke: 0xe8c0b0,
            beacon: 0xff4057,
          });
        hall(b, Math.round(b.w * 0.2), foot, 150 * b.k, 66 * b.k, 0x7a4a58, 0xffd07a);
        hall(b, Math.round(b.w * 0.76), foot, 130 * b.k, 56 * b.k, 0x6a4a68, 0xffd07a);
        for (const [f, w, h] of [
          [0.47, 34, 48],
          [0.535, 34, 48],
          [0.6, 26, 60],
        ])
          tank(b, Math.round(f * b.w), foot, w * b.k, h * b.k, 0x9a7a90);
        b.rect(0, foot, b.w, b.h, 0x54385a);
      },
    },
    {
      id: 'pipes',
      scroll: 0.42,
      paint(b, y) {
        const pipe = (yy: number, t: number, col: Color) => {
          b.rect(0, yy, b.w, t, col);
          b.rect(0, yy + 1, b.w, Math.max(1, t * 0.25), mix(col, 0xffffff, 0.3));
          b.rect(0, yy + Math.ceil(t * 0.65), b.w, t * 0.35, mix(col, 0x140c1c, 0.35));
          b.along(80, (x) => {
            b.rect(x, yy - 1, 5, t + 2, mix(col, 0xffffff, 0.12));
            b.rect(x + 4, yy - 1, 1, t + 2, mix(col, 0x140c1c, 0.4));
          });
        };
        pipe(y(0.8), 8, 0xb06a48);
        pipe(y(0.84), 5, 0x5a4468);
        const n = Math.max(1, Math.round(b.w / 106));
        for (let i = 0; i < n; i++) {
          const x = Math.round(((i + 0.2) * b.w) / n);
          b.rect(x, y(0.79), 6, b.h, 0x3e2c50);
          b.rect(x, y(0.79), 2, b.h, 0x6a5078);
          b.light(x + 2, y(0.79) - 2, 2, 2, 0xffd23f, { kind: 'blink', period: 3 });
        }
        b.rect(0, y(0.91), b.w, b.h, 0x34244a);
        b.rect(0, y(0.91), b.w, 2, 0x7a5a80);
        windows(b, 0, y(0.92), b.w, y(0.08), {
          off: 0x261a3c,
          on: [0xffb45a],
          lit: 0.2,
          size: [12, 8, 14, 6],
        });
      },
    },
    {
      id: 'near',
      scroll: 0.68,
      paint(b, y) {
        const c = 0x2a1c3c;
        crane(b, b.w * 0.14, y(1), 236 * b.k, c);
        crane(b, b.w * 0.8, y(1), 190 * b.k, c, true);
        b.rect(0, y(0.9), b.w, 1, c);
        b.rect(0, y(0.94), b.w, 1, c);
        for (let i = 0; i < Math.round(b.w / 16); i++) b.rect(i * 16, y(0.9), 2, b.h, c);
        b.rect(0, y(0.98), b.w, b.h, c);
      },
    },
  ],
};
