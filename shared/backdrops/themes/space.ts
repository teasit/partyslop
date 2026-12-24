/** Backdrop themes: space and other worlds. */
import type { BackdropTheme } from '../backdrop.ts';
import { moonBase } from '../built.ts';
import { bush, mushroom, plant, tendril, tuft } from '../flora.ts';
import { nebula as dust, planet, stars, sun } from '../heaven.ts';
import { dunes, hills, mesas, mountains, peak, teeth } from '../land.ts';
import type { Brush } from '../paint.ts';
import { above, craters, rock } from './common.ts';

export const nebula: BackdropTheme = {
  id: 'nebula',
  title: 'Space nebula',
  tags: ['space', 'planets', 'stars', 'galaxy', 'scifi', 'asteroids'],
  haze: 0x1a1040,
  terrain: 'asteroid',
  fluid: 'plasma',
  platforms: 'neon',
  layers: [
    above([0x05030f, 0x0c0720, 0x160e36, 0x1c1244], (b, y) => stars(b, 240, y(1)), 1),
    {
      id: 'nebula',
      scroll: 0.03,
      paint(b, y) {
        dust(b, y(0.5), y(0.3), [0x5a34c0, 0xc03a98, 0x2a7ac8], { strength: 0.46 });
        stars(b, 60, y(0.9), { colors: [0xffffff, 0xffc0e8], y0: y(0.2) });
      },
    },
    {
      id: 'planets-far',
      scroll: 0.07,
      paint(b, y) {
        planet(b, b.w * 0.16, y(0.2), Math.round(17 * b.k), {
          tones: [0x8ad0e8, 0x4a80b8, 0x1c2450],
          skin: 'land',
          accent: 0x5ab88a,
        });
        planet(b, b.w * 0.52, y(0.14), Math.round(8 * b.k), {
          tones: [0xd8a0b8, 0x90587a, 0x2c1a44],
          skin: 'craters',
          accent: 0xb87898,
        });
      },
    },
    {
      id: 'planet',
      scroll: 0.12,
      paint(b, y) {
        planet(b, b.w * 0.76, y(0.36), Math.round(56 * b.k), {
          tones: [0xffc27a, 0xd06a5a, 0x3a1a4c],
          skin: 'bands',
          accent: 0xffe6b0,
          ring: 0xe8b8d0,
        });
        planet(b, b.w * 0.6, y(0.56), Math.round(7 * b.k), {
          tones: [0xc8c0e0, 0x7a70a0, 0x241a44],
          skin: 'craters',
          accent: 0x9a90c0,
        });
      },
    },
    {
      id: 'rocks-far',
      scroll: 0.26,
      drift: 2,
      fade: 0.35,
      paint: (b, y) =>
        b.along(52, (x) =>
          rock(
            b,
            x,
            y(0.64 + (b.r() - 0.5) * 0.16),
            (3 + b.r() * 9) * b.k,
            [0x9a86d0, 0x6a58a4, 0x40326e],
          ),
        ),
    },
    {
      id: 'rocks',
      scroll: 0.5,
      drift: 4,
      paint: (b, y) =>
        b.along(
          130,
          (x) =>
            rock(
              b,
              x,
              y(0.8 + (b.r() - 0.5) * 0.16),
              (12 + b.r() * 20) * b.k,
              [0x8a74c8, 0x5a4894, 0x32265e],
            ),
          0.9,
        ),
    },
  ],
};

export const moon: BackdropTheme = {
  id: 'moon',
  title: 'Moon surface',
  tags: ['space', 'moon', 'earth', 'craters', 'grey', 'base'],
  haze: 0x3a345c,
  terrain: 'moonrock',
  fluid: 'plasma',
  platforms: 'metal',
  layers: [
    above([0x04030c, 0x08061a, 0x0e0a26, 0x140e30], (b, y) => stars(b, 230, y(0.75)), 1),
    {
      id: 'earth',
      scroll: 0.02,
      paint: (b, y) => earth(b, b.w * 0.3, y(0.27), Math.round(42 * b.k)),
    },
    {
      id: 'mountains',
      scroll: 0.1,
      fade: 0.3,
      mist: [0.5, 0.72, 0.4],
      paint: (b, y) =>
        mountains(b, {
          y: y(0.7),
          height: [y(0.1), y(0.24)],
          step: 90,
          lit: 0xa8a2c8,
          shade: 0x4c466e,
          steep: [0.9, 1.9],
        }),
    },
    {
      id: 'plain-far',
      scroll: 0.24,
      fade: 0.18,
      paint(b, y) {
        const r = hills(b, {
          y: y(0.7),
          waves: [
            [3, 5],
            [5, 4],
          ],
          tones: [0xd0cae6, 0xa09ac0, 0x857ea8, 0x6e6892],
        });
        craters(b, r, 13, 5, [0xc8c2e0, 0x5a5480]);
        const x = b.w * 0.6;
        moonBase(b, x, r(x + 50) + 7, 104 * b.k, {
          shell: 0xd8d0f0,
          glass: 0x5ac0e0,
          lamp: 0xffd23f,
        });
      },
    },
    {
      id: 'plain',
      scroll: 0.42,
      paint(b, y) {
        const r = hills(b, {
          y: y(0.81),
          waves: [
            [2, 9],
            [5, 4],
          ],
          tones: [0xe0dcf0, 0xaca6c8, 0x8c86ac, 0x726c94, 0x5e587e],
        });
        craters(b, r, 14, 10, [0xdcd8ee, 0x544e78]);
        flag(b, Math.round(b.w * 0.24), r(b.w * 0.24) + 2, 34 * b.k);
      },
    },
    {
      id: 'near',
      scroll: 0.66,
      paint(b, y) {
        const r = hills(b, {
          y: y(0.92),
          waves: [
            [2, 10],
            [3, 7],
          ],
          rough: 1,
          tones: [0xa8a2c4, 0x6e6890, 0x565078, 0x443e64, 0x363054],
        });
        craters(b, r, 8, 15, [0x9a94b8, 0x2f294c]);
        for (let i = 0; i < 9; i++) {
          const x = b.r() * b.w;
          rock(b, x, r(x) + 1, (5 + b.r() * 10) * b.k, [0xa8a2c4, 0x6e6890, 0x443e64]);
        }
      },
    },
  ],
};

/** A flag that a lander left behind (nobody's in particular). */
function flag(b: Brush, x: number, y: number, h: number) {
  const top = Math.round(y - h);
  b.rect(x, top, 1, h, 0xf4f0ff);
  b.rect(x + 1, top, 16, 10, 0xff4f9a);
  b.rect(x + 1, top + 4, 16, 3, 0xffd23f);
  b.rect(x + 13, top, 4, 10, 0xb83a78);
}

function earth(b: Brush, cx: number, cy: number, r: number) {
  planet(b, cx, cy, r, {
    tones: [0x4aa0f0, 0x2a5cb8, 0x121a4a],
    skin: 'land',
    accent: 0x5ac07a,
  });
  // bands of cloud, bent with the ball
  for (let i = 0; i < 9; i++) {
    const v = -0.75 + i * 0.19 + (b.r() - 0.5) * 0.1;
    const from = b.r() * 1.2 - 0.9;
    const len = 0.3 + b.r() * 0.6;
    for (let u = from; u < from + len; u += 0.4 / r) {
      const q = v + Math.sin(u * 5 + i) * 0.07;
      if (Math.hypot(u, q) > 0.96) continue;
      const lit = Math.hypot(u + 0.42, q + 0.42);
      const c = lit > 1.24 ? 0x2a3468 : lit > 0.96 ? 0x9ab4dc : 0xffffff;
      const thick = Math.sin(((u - from) / len) * Math.PI) * r * 0.09;
      b.rect(cx + u * r, cy + q * r - thick / 2, 1, Math.max(1, thick), c);
    }
  }
  // the thin air on its bright side
  for (let a = Math.PI * 0.75; a < Math.PI * 1.75; a += 0.5 / r)
    b.px(cx + Math.cos(a) * (r + 0.6), cy + Math.sin(a) * (r + 0.6), 0x9ad8ff);
}

export const mars: BackdropTheme = {
  id: 'mars',
  title: 'Mars',
  tags: ['space', 'red', 'planet', 'desert', 'dust', 'rocks', 'base'],
  haze: 0xf0b088,
  terrain: 'marsrock',
  fluid: 'acid',
  platforms: 'metal',
  motes: { kind: 'dust', n: 26, colors: [0xffc8a0, 0xe89a70] },
  layers: [
    above([0x6a2a3c, 0xa84a40, 0xdc8058, 0xf8c098], (b, y) => {
      stars(b, 40, y(0.2), { colors: [0xffe0d0] });
      sun(b, 440, y(0.3), 9 * b.k, 0xfff6e8, { glow: 0xd8e8ff });
      planet(b, 130, y(0.16), Math.round(11 * b.k), {
        tones: [0xe0a088, 0xb06858, 0x7a3a40],
        skin: 'craters',
        accent: 0xb87060,
      });
    }),
    {
      id: 'mountains',
      scroll: 0.08,
      fade: 0.5,
      mist: [0.44, 0.64, 0.5],
      paint(b, y) {
        b.rect(0, y(0.64), b.w, b.h, 0xa84c3c);
        // one huge old volcano, flat as a shield
        peak(b, b.w * 0.36, y(0.65), y(0.2), {
          lit: 0xd87858,
          shade: 0x8a3a44,
          steep: [1.5, 3.2],
        });
        mesas(b, {
          y: y(0.65),
          height: [18, 46],
          width: [40, 90],
          step: 140,
          tones: [0xe08a60, 0xc86a4c, 0xb85a44],
          shade: 0x7a3244,
        });
      },
    },
    {
      id: 'dunes-far',
      scroll: 0.2,
      fade: 0.26,
      paint: (b, y) =>
        void dunes(b, {
          y: y(0.69),
          height: 24 * b.k,
          step: 170,
          tones: [0xffb888, 0xe88a5c, 0xd0704c, 0xa84c44],
        }),
    },
    {
      id: 'plain',
      scroll: 0.4,
      fade: 0.06,
      paint(b, y) {
        const r = hills(b, {
          y: y(0.8),
          waves: [
            [2, 8],
            [5, 4],
          ],
          tones: [0xffa870, 0xdc7448, 0xc4603e, 0xac5038, 0x964434],
        });
        craters(b, r, 9, 9, [0xf09868, 0x8a3a38]);
        const x = b.w * 0.68;
        moonBase(b, x, r(x + 60) + 5, 122 * b.k, {
          shell: 0xf4e4dc,
          glass: 0x6ac8d8,
          lamp: 0xffd23f,
        });
        for (let i = 0; i < 8; i++) {
          const q = b.r() * b.w * 0.6;
          rock(b, q, r(q) + 5 + b.r() * 14, 3 + b.r() * 5, [0xe88a5c, 0xb0543c, 0x7a3238]);
        }
      },
    },
    {
      id: 'near',
      scroll: 0.66,
      paint(b, y) {
        const r = hills(b, {
          y: y(0.93),
          waves: [
            [2, 9],
            [3, 6],
          ],
          rough: 1,
          tones: [0xd0683c, 0xa04834, 0x863a32, 0x702e30, 0x5c2630],
        });
        for (let i = 0; i < 12; i++) {
          const x = b.r() * b.w;
          rock(b, x, r(x) + 2, (6 + b.r() * 13) * b.k, [0xc8603c, 0x8a3a32, 0x5c2630]);
        }
      },
    },
  ],
};

export const alien: BackdropTheme = {
  id: 'alien',
  title: 'Alien jungle',
  tags: ['space', 'jungle', 'glow', 'mushrooms', 'planet', 'strange', 'teal'],
  haze: 0x3aa0a8,
  terrain: 'aliensoil',
  fluid: 'acid',
  platforms: 'neon',
  motes: { kind: 'spores', n: 40, colors: [0x9affd8, 0xffa0e8, 0xe8ff9a] },
  layers: [
    above([0x1a1458, 0x2c3a90, 0x2f7aa8, 0x5ad0b8, 0xc0f4c0], (b, y) => {
      stars(b, 70, y(0.3));
      planet(b, 460, y(0.24), Math.round(38 * b.k), {
        tones: [0xffa8d0, 0xc060b0, 0x5a3a98],
        skin: 'bands',
        accent: 0xffd8e0,
        ring: 0xf0d0f0,
      });
      planet(b, 356, y(0.13), Math.round(8 * b.k), {
        tones: [0xfff0b0, 0xd8b080, 0x7a6a98],
        skin: 'craters',
        accent: 0xe0c890,
      });
    }),
    {
      id: 'spires',
      scroll: 0.1,
      fade: 0.58,
      mist: [0.4, 0.7, 0.4],
      paint(b, y) {
        b.rect(0, y(0.72), b.w, b.h, 0x3a6a90);
        teeth(b, {
          y: y(0.72),
          height: [50, 150],
          width: [26, 60],
          step: 52,
          tones: [0x5a90b0, 0x3f6e98, 0x305886, 0x284876],
        });
      },
    },
    {
      id: 'caps-far',
      scroll: 0.2,
      fade: 0.42,
      mist: [0.55, 0.78, 0.35],
      paint(b, y) {
        const r = hills(b, {
          y: y(0.72),
          waves: [
            [3, 7],
            [5, 4],
          ],
          tones: [0x4ab8a0, 0x35908c, 0x2c7a80],
        });
        plant(b, mushroom, r, {
          step: 30,
          h: [34, 78],
          leaf: [
            [0xe88ad8, 0xb050b8, 0x70389a],
            [0x7ae0d0, 0x3aa8a8, 0x2a7490],
          ],
          gaps: 0.2,
          down: 6,
        });
      },
    },
    {
      id: 'jungle',
      scroll: 0.4,
      fade: 0.12,
      mist: [0.7, 0.9, 0.2],
      paint(b, y) {
        const r = hills(b, {
          y: y(0.82),
          waves: [
            [2, 10],
            [4, 5],
          ],
          tones: [0x5ae0a8, 0x2f9e90, 0x267e80, 0x20666e, 0x1c5060],
        });
        plant(b, [tendril, mushroom, mushroom], r, {
          step: 38,
          h: [44, 86],
          leaf: [
            [0xff9ae0, 0xd050b0, 0x803a98],
            [0xb08aff, 0x7a50d0, 0x4c3498],
            [0xffc87a, 0xf08058, 0x9a4470],
          ],
          gaps: 0.22,
          down: 8,
          sink: 3,
        });
        plant(b, tuft, r, {
          step: 20,
          h: [8, 16],
          leaf: [0x7af0b8, 0x3ab898, 0x24807c],
          gaps: 0.3,
          down: 8,
          sink: 3,
        });
      },
    },
    {
      id: 'near',
      scroll: 0.66,
      paint(b, y) {
        const r = hills(b, {
          y: y(0.94),
          waves: [
            [2, 8],
            [5, 4],
          ],
          tones: [0x2f9a8a, 0x1a5a68, 0x164858, 0x143a4e],
        });
        plant(b, [tendril, tendril, mushroom], r, {
          step: 90,
          h: [80, 130],
          leaf: [
            [0x4a6ab8, 0x2f4488, 0x222e68],
            [0x8a4aa8, 0x5a2f80, 0x3a2262],
          ],
          gaps: 0.2,
          down: 5,
          sink: 4,
        });
        plant(b, [bush, tuft], r, {
          step: 26,
          h: [10, 20],
          leaf: [0x3aa890, 0x1f6a72, 0x164a58],
          gaps: 0.2,
          down: 5,
          sink: 3,
        });
      },
    },
  ],
};
