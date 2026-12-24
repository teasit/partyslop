// Funny hats and things for the face, for everybody (hair: fun-hair.ts).
import { INK, flower, ramp, tint, type ItemArt, type Pic } from './kit.ts';
import { band, face, hat, twice } from './head.ts';

const GOLD = '#ffd23f';
/** a darker tone of the wearer's skin */
const SHADE = '#ff00ff';

/** The upper half of a ball on the head, straight on from the head's top edge down to row y1. */
const cap = (p: Pic, rx: number, ry: number, y1: number, c: string) => {
  for (let y = -ry; y < y1; y++) {
    const half = Math.round(rx * Math.sqrt(Math.max(0, 1 - Math.min(0, y / ry) ** 2)));
    p.r(-half, y, half * 2, 1, c);
  }
};

/** The dots that chase each other over your head. */
const spinner = (p: Pic, f: number) => {
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const age = (f - i + 8) % 8;
    const c = ramp(['#ffffff', '#b8d8ff', '#7ab0f0', '#4a78b8', '#34507a'], age / 8);
    p.r(Math.round(Math.sin(a) * 6) - 1, Math.round(-9 - Math.cos(a) * 6) - 1, 3, 3, c);
  }
};
const cloud = (p: Pic, f: number) => {
  for (const [x, y, r] of [
    [-11, -10, 7],
    [0, -12, 7],
    [11, -10, 7],
  ])
    p.ell(x, y, r, r * 0.7, '#8a92a8');
  p.r(-12, -10, 24, 5, '#8a92a8');
  for (const [x, y, r] of [
    [-11, -12, 4],
    [0, -14, 5],
    [11, -12, 4],
  ])
    p.ell(x, y, r, r * 0.5, '#b4bccc');
  p.r(-14, -5, 28, 1, '#5e667e');
  for (let i = 0; i < 8; i++)
    p.r(-15 + i * 4, -4 + ((i * 5 + f * 3) % 12), 1, 3, i % 2 ? '#2a8ae0' : '#e0f4ff');
};
/** Twigs with eggs and the tenant. */
const nest = (bird: (p: Pic) => void) => (p: Pic) => {
  bird(p);
  p.ell(-9, -5, 3.5, 4, '#dff0e8');
  p.p(-10, -6, '#8ab0a0');
  p.p(-8, -4, '#8ab0a0');
  for (let y = -5; y < 6; y++) {
    const half = Math.round(21 - Math.abs(y - 1) * 0.9);
    for (let x = -half; x < half; x++) {
      const k = (x * 2 + y * 5 + 200) % 9;
      p.p(x, y, k < 2 ? '#5a3a1e' : k < 4 ? '#b88a4a' : '#8a5e30');
    }
  }
  for (const [x, y] of [
    [-23, -5],
    [17, -4],
    [-15, 5],
    [12, 7],
  ])
    p.line(x, y, x + 5, y + (x < 0 ? 2 : -2), '#b88a4a');
};
const birdBody = (p: Pic) => {
  p.r(3, -16, 1, 2, '#4ab0e8');
  p.r(5, -17, 1, 3, '#4ab0e8');
  p.ell(4, -10, 6, 5.5, '#4ab0e8');
};

export const FUN_HATS: ItemArt[] = [
  hat(
    'duck',
    'Debugging-Ente',
    'Debugging duck',
    [30, 16, 4],
    (p) => {
      p.origin(p.ox, p.oy + 2);
      p.ell(0, -4, 11, 7, GOLD);
      p.ell(0, -12, 7, 6, GOLD);
      p.ell(-10, -5, 3, 4, '#f0b41e');
      p.ell(10, -5, 3, 4, '#f0b41e');
      p.r(-4, -14, 2, 3, INK);
      p.r(2, -14, 2, 3, INK);
      p.p(-4, -14, '#ffffff');
      p.p(2, -14, '#ffffff');
      p.r(-3, -10, 6, 2, '#ff8a2a');
      p.r(-2, -8, 4, 1, '#d8641a');
      p.r(-8, 1, 16, 1, '#d89a1a');
    },
    {
      back: (p) => {
        p.origin(p.ox, p.oy + 2);
        p.ell(0, -4, 11, 7, GOLD);
        p.ell(0, -12, 7, 6, GOLD);
        p.ell(-10, -5, 3, 4, '#f0b41e');
        p.ell(10, -5, 3, 4, '#f0b41e');
        p.r(-2, -7, 4, 3, '#ffe88a');
        p.r(-1, -8, 2, 1, '#ffe88a');
        p.r(-8, 1, 16, 1, '#d89a1a');
      },
      side: (p) => {
        p.origin(p.ox, p.oy + 2);
        p.ell(-1, -4, 13, 7, GOLD);
        p.r(-14, -10, 3, 5, GOLD);
        p.ell(6, -12, 7, 6, GOLD);
        p.ell(-3, -4, 6, 3.5, '#f0b41e');
        p.r(8, -14, 2, 3, INK);
        p.p(9, -14, '#ffffff');
        p.r(12, -11, 3, 2, '#ff8a2a');
        p.r(12, -9, 2, 1, '#d8641a');
        p.r(-9, 1, 17, 1, '#d89a1a');
      },
    },
  ),
  hat(
    'trafficlight',
    'Ampel (Es ist kompliziert)',
    'Traffic light (it’s complicated)',
    [20, 16, 4],
    (p, f) => {
      p.r(-5, -16, 10, 16, '#3a3a4a');
      const on = [[0], [0, 1], [2], [1]][f];
      ['#ff3a3a', '#ffc42a', '#3ae05a'].forEach((c, i) => {
        p.r(-2, -15 + i * 5, 4, 4, on.includes(i) ? c : tint(c, -0.7));
        if (on.includes(i)) p.r(-1, -14 + i * 5, 1, 1, '#ffffff');
        p.r(-3, -16 + i * 5, 6, 1, '#14141c');
      });
      p.r(-8, 0, 16, 3, '#5a5a6c');
    },
    {
      n: 4,
      frameMs: 700,
      tier: 'rare',
      back: (p) => {
        p.r(-5, -16, 10, 16, '#3a3a4a');
        p.r(-3, -15, 6, 13, '#4a4a5c');
        p.r(-8, 0, 16, 3, '#5a5a6c');
      },
      side: (p) => {
        p.r(-5, -16, 8, 16, '#3a3a4a');
        for (let i = 0; i < 3; i++) p.r(3, -16 + i * 5, 3, 1, '#14141c');
        p.r(-8, 0, 16, 3, '#5a5a6c');
      },
    },
  ),
  hat('pizza', 'Pizza von gestern', 'Yesterday’s pizza', [50, 4, 14], (p) => {
    p.ell(0, 0, 22, 4, '#d89a4a');
    p.ell(0, 0, 19, 3, '#ffd05a');
    // the cheese runs over the edge
    for (const [x, w, h] of [
      [-21, 8, 9],
      [-12, 5, 5],
      [8, 5, 6],
      [14, 8, 11],
    ])
      p.r(x, 1, w, h, '#ffd05a');
    for (const [x, y] of [
      [-17, 5],
      [-9, 0],
      [2, -1],
      [11, 1],
      [18, 7],
    ]) {
      p.ell(x, y, 2.6, 2, '#d8382a');
      p.p(x - 1, y - 1, '#ff7a5a');
    }
    for (const x of [-13, -3, 7, 15]) p.r(x, 1, 2, 1, '#4a9a3a');
  }),
  hat(
    'plunger',
    'Pömpel (sitzt fest)',
    'Plunger (it’s stuck)',
    [30, 16, 5],
    (p) => {
      p.r(-2, -16, 4, 10, '#d8a05a');
      p.r(-2, -16, 1, 10, '#f0c88a');
      p.r(-3, -16, 6, 2, '#b87a3a');
      p.r(-4, -8, 8, 3, '#a82a22');
      cap(p, 12, 6, 0, '#d83a2e');
      p.r(-13, 0, 26, 3, '#d83a2e');
      p.r(-13, 2, 26, 1, '#8a1c18');
      p.r(-8, -4, 2, 3, '#ff8a7a');
    },
    { tier: 'rare' },
  ),
  hat('loading', 'Bitte warten …', 'Please wait …', [22, 16, 1], spinner, {
    n: 8,
    frameMs: 110,
    tier: 'rare',
    bevel: false,
    side: spinner,
  }),
  hat('raincloud', 'Montagswolke', 'Monday cloud', [46, 16, 9], cloud, {
    n: 4,
    frameMs: 130,
    tier: 'rare',
    side: cloud,
  }),
  hat(
    'colander',
    'Nudelsieb (religiöse Gründe)',
    'Colander (religious reasons)',
    [56, 14, 5],
    (p) => {
      cap(p, 21, 14, 3, '#b8c0d0');
      for (let y = -11; y < 0; y += 3)
        for (let x = -18; x < 19; x += 4)
          if (p.get(x - 1, y - 1) && p.get(x + 3, y)) p.r(x + (y % 2 ? 2 : 0), y, 2, 1, '#4e5668');
      p.r(-23, 2, 46, 2, '#dce2ee');
      for (const x of [-27, 22]) {
        p.r(x, 0, 5, 1, '#8a92a4');
        p.r(x, 3, 5, 1, '#8a92a4');
        p.r(x < 0 ? x : x + 4, 0, 1, 4, '#8a92a4');
      }
      // one noodle is left
      for (let i = 0; i < 12; i++)
        p.r(6 + Math.round(Math.sin(i / 2) * 2), -13 + i, 2, 1, '#ffe08a');
    },
  ),
  hat('watermelon', 'Wassermelonen-Helm', 'Watermelon helmet', [48, 9, 15], (p) => {
    for (let y = -9; y < 14; y++) {
      const half = Math.round(y < 6 ? 22 * Math.sqrt(1 - ((6 - y) / 15.5) ** 2) : 22);
      for (let x = -half; x < half; x++) {
        const u = Math.abs(x + 0.5) / Math.max(1, half);
        const stripe = Math.abs(((u * 3 + Math.sin(y * 0.9) * 0.1 + 1) % 1) - 0.5) < 0.17;
        // cut in a zigzag
        const zig = Math.abs(x + 60) % 6 < 3 ? 2 : 0;
        if (y < 11 + zig - (Math.abs(x) > 17 ? 0 : 3)) p.p(x, y, stripe ? '#1e6a2a' : '#4ab04a');
      }
    }
    for (let x = -22; x < 22; x++)
      for (let y = 13; y > 0; y--)
        if (p.get(x, y)) {
          p.p(x, y, '#ff5a6a');
          p.p(x, y - 1, '#f4ffe0');
          break;
        }
    p.r(-1, -9, 2, 2, '#8a6a3a');
  }),
  hat(
    'shark',
    'Hai (beißt gerade)',
    'Shark (mid-bite)',
    [54, 16, 14],
    (p) => {
      p.r(-1, -16, 2, 5, '#5a7896');
      p.r(-2, -14, 4, 4, '#5a7896');
      cap(p, 24, 12, 9, '#6a8aa8');
      for (const d of [-1, 1]) {
        p.ell(d * 14, -4, 3, 3, '#ffffff');
        p.ell(d * 13, -4, 1.5, 2, INK);
        p.r(d * 3 - 1, -7, 2, 1, '#3a5068');
      }
      p.r(-22, 5, 44, 4, '#c23a4a');
      for (let x = -22; x < 22; x += 4)
        for (let i = 0; i < 5; i++) p.r(x + (i >> 1), 6 + i, 4 - i, 1, '#ffffff');
      p.r(-24, 4, 3, 9, '#6a8aa8');
      p.r(21, 4, 3, 9, '#6a8aa8');
    },
    {
      tier: 'epic',
      back: (p) => {
        cap(p, 24, 12, 13, '#6a8aa8');
        p.r(-1, -16, 2, 20, '#5a7896');
        p.r(-1, -16, 1, 20, '#8aa8c4');
        for (const x of [-20, -16, 15, 19]) p.r(x, 2, 1, 6, '#3a5068');
      },
      side: (p) => {
        for (let y = -16; y < -6; y++) p.r(-11, y, 3 + Math.round((y + 16) * 1.1), 1, '#5a7896');
        cap(p, 22, 12, 9, '#6a8aa8');
        p.ell(12, -5, 3, 3, '#ffffff');
        p.r(12, -6, 2, 3, INK);
        for (const x of [-12, -9, -6]) p.r(x, 0, 1, 7, '#3a5068');
        p.r(0, 5, 21, 4, '#c23a4a');
        for (let x = 1; x < 21; x += 4)
          for (let i = 0; i < 5; i++) p.r(x + (i >> 1), 6 + i, 4 - i, 1, '#ffffff');
        p.r(-22, 9, 14, 4, '#6a8aa8');
      },
    },
  ),
  hat(
    'octopus',
    'Klammernder Krake',
    'Clingy octopus',
    [56, 16, 22],
    (p, f) => {
      p.origin(p.ox, p.oy + 2);
      p.r(-18, -1, 36, 3, '#e0508a');
      p.r(-14, 2, 28, 1, '#a82a60');
      p.ell(0, -8, 14, 10, '#e0508a');
      p.ell(-5, -13, 4, 2.5, '#ff9ac0');
      for (const d of [-1, 1]) {
        p.ell(d * 5, -6, 3, 3, '#ffffff');
        p.r(d * 5 - 1, -7, 2, 3, INK);
      }
      [-20, -13, 13, 20].forEach((x, i) => {
        for (let y = -2; y < (i % 3 ? 11 : 20); y++) {
          const w = Math.round(Math.sin((y + f * 3 + i * 4) / 3));
          const at = Math.round(x * Math.min(1, 0.7 + (y + 2) * 0.09)) + w;
          p.r(at - 2, y, 5, 1, '#e0508a');
          if (y % 3 === 0) p.p(at + (x < 0 ? 1 : -1), y, '#ffc0d8');
        }
      });
    },
    {
      n: 2,
      frameMs: 420,
      tier: 'epic',
      back: { '#ffffff': '#e0508a', [INK]: '#e0508a' },
      side: (p, f) => {
        p.origin(p.ox, p.oy + 2);
        p.ell(0, -8, 14, 10, '#e0508a');
        p.ell(-5, -13, 4, 2.5, '#ff9ac0');
        p.ell(9, -6, 3, 3, '#ffffff');
        p.r(9, -7, 2, 3, INK);
        [-15, -6, 3, 12].forEach((x, i) => {
          for (let y = -2; y < (i === 3 ? 9 : i % 2 ? 12 : 18); y++) {
            const at = x + Math.round(Math.sin((y + f * 3 + i * 4) / 3));
            p.r(at - 2, y, 5, 1, i % 2 ? '#c83a74' : '#e0508a');
            if (y % 3 === 0) p.p(at, y, '#ffc0d8');
          }
        });
      },
    },
  ),
  hat('toadstool', 'Glückspilz', 'Lucky toadstool', [58, 16, 8], (p) => {
    for (let y = -16; y < 5; y++) {
      const half = Math.round(27 * Math.sqrt(Math.max(0, 1 - ((4 - y) / 20.5) ** 2)));
      p.r(-half, y, half * 2, 1, y > 2 ? '#a01c22' : '#e0303a');
    }
    p.r(-20, 5, 40, 2, '#fff0d8');
    for (const [x, y, r] of [
      [0, -9, 4],
      [-14, -5, 3.5],
      [14, -6, 3],
      [-7, -1, 2.5],
      [7, 0, 3],
      [-22, 0, 2.5],
      [21, 0, 2.5],
    ])
      p.ell(x, y, r, r * 0.8, '#ffffff');
  }),
  hat(
    'mortarboard',
    'Doktorhut (nach 17 Semestern)',
    'Graduation cap (year nine)',
    [54, 9, 12],
    (p) => {
      p.r(-19, 0, 38, 7, '#2a2a38');
      band(p, 6, 2, '#1a1a24', 19);
      for (let y = -8; y < 2; y++) {
        const half = Math.round(26 * (1 - Math.abs(y + 3) / 5.5));
        p.r(-half, y, half * 2, 1, y > -3 ? '#34344a' : '#42425c');
      }
      p.r(-1, -4, 3, 2, GOLD);
      p.line(1, -3, 20, -1, GOLD);
      p.r(20, -1, 1, 8, GOLD);
      p.r(19, 6, 3, 5, GOLD);
      p.r(19, 6, 3, 1, '#c8901a');
    },
  ),
  hat(
    'nest',
    'Vogelnest (mit Mieter)',
    'Bird’s nest (with a tenant)',
    [50, 16, 9],
    nest((p) => {
      birdBody(p);
      p.ell(4, -7, 4, 3, '#e8f6ff');
      p.r(0, -12, 2, 2, INK);
      p.r(6, -12, 2, 2, INK);
      p.r(3, -10, 2, 2, '#ff9a2a');
    }),
    {
      tier: 'rare',
      back: { [INK]: '#4ab0e8', '#ff9a2a': '#4ab0e8', '#e8f6ff': '#3a9ad0' },
      side: nest((p) => {
        birdBody(p);
        p.ell(7, -7, 3, 3, '#e8f6ff');
        p.r(6, -12, 2, 2, INK);
        p.r(10, -10, 3, 2, '#ff9a2a');
        p.ell(1, -8, 3, 2, '#3a9ad0');
      }),
    },
  ),
  hat(
    'router',
    'WLAN-Router (Passwort? Nö.)',
    'Wi-Fi router (no, you can’t)',
    [44, 16, 5],
    (p, f) => {
      for (const x of [-15, 0, 15]) {
        p.r(x - 1, -13, 2, 8, '#4a4a5e');
        p.r(x - 1, -13, 2, 1, '#8a8aa0');
      }
      p.r(-19, -6, 38, 8, '#3a3a4a');
      p.r(-20, -4, 40, 5, '#3a3a4a');
      p.r(-19, 2, 38, 1, '#1e1e28');
      for (let i = 0; i < 5; i++)
        p.r(-13 + i * 5, -2, 2, 2, (i * 3 + f * 2) % 4 ? '#3ae05a' : '#1a5a2a');
      p.r(12, -2, 2, 2, f % 2 ? '#ff4a3a' : '#5a1a1a');
      for (let r = 0; r < f; r++) p.r(-2 - r * 2, -14 - r * 2, 4 + r * 4, 1, '#7ad8ff');
    },
    {
      n: 3,
      frameMs: 380,
      tier: 'rare',
      back: {
        '#3ae05a': '#3a3a4a',
        '#1a5a2a': '#3a3a4a',
        '#ff4a3a': '#3a3a4a',
        '#5a1a1a': '#3a3a4a',
      },
      side: (p, f) => {
        for (const x of [-9, -4]) p.r(x, -13, 2, 8, '#4a4a5e');
        p.r(-12, -6, 24, 8, '#3a3a4a');
        p.r(11, -2, 1, 2, '#3ae05a');
        p.r(-12, 2, 24, 1, '#1e1e28');
        for (let r = 0; r < f; r++) p.r(-8 - r * 2, -14 - r * 2, 4 + r * 4, 1, '#7ad8ff');
      },
    },
  ),
];

export const FUN_FACES: ItemArt[] = [
  face(
    'swimgoggles',
    'Schwimmbrille (Chloraugen inklusive)',
    'Swimming goggles (red eyes included)',
    [40, 13, 10],
    (p) => {
      p.r(-20, 16, 40, 2, '#1e4a9a');
      for (const d of [-1, 1]) {
        p.ell(d * 8, 18, 7, 4.8, '#1e4a9a');
        p.ell(d * 8, 18, 5.4, 3.4, '#6ad8f0');
        p.r(d * 8 - 3, 16, 3, 1, '#ffffff');
      }
      p.r(-2, 17, 4, 2, '#1e4a9a');
    },
  ),
  face(
    'skigoggles',
    'Skibrille (nur Après)',
    'Ski goggles (après only)',
    [42, 11, 14],
    (p) => {
      p.r(-21, 15, 42, 4, '#e8e8f4');
      p.r(-21, 16, 42, 1, '#ff4f9a');
      p.r(-16, 11, 32, 14, INK);
      p.r(-17, 12, 34, 11, INK);
      for (let y = 13; y < 23; y++)
        for (let x = -15; x < 15; x++)
          if (y < 21 || Math.abs(x + 0.5) > 3)
            p.p(x, y, ramp(['#ff6ab8', '#ff9a4a', '#ffd84a', '#4ae0c8'], (x + y + 2) / 40 + 0.05));
      p.line(-11, 20, -6, 13, '#ffffff', 2);
      p.r(-3, 23, 6, 2, null);
    },
    {
      tier: 'rare',
      side: (p) => {
        p.r(-22, 15, 16, 4, '#e8e8f4');
        p.r(-22, 16, 16, 1, '#ff4f9a');
        p.r(-7, 11, 9, 14, INK);
        for (let y = 13; y < 23; y++)
          for (let x = -5; x < 2; x++)
            p.p(x, y, ramp(['#ff9a4a', '#ffd84a', '#4ae0c8'], (x + y - 8) / 17));
      },
    },
  ),
  face('shutters', 'Lamellenbrille (2009)', 'Shutter shades (2009)', [38, 12, 12], (p) => {
    for (const x0 of [-16, 2]) {
      p.r(x0, 12, 14, 12, '#ff2a9a');
      for (let y = 14; y < 23; y += 3) p.r(x0 + 2, y, 10, 1, null);
    }
    p.r(-2, 14, 4, 2, '#ff2a9a');
    twice(p, (x) => p.r(x(16, 3), 14, 3, 2, '#c81a74'));
  }),
  face(
    'beergoggles',
    'Bierbrille (macht alle schöner)',
    'Beer goggles (everyone looks great)',
    [44, 9, 17],
    (p) => {
      for (const x0 of [-14, 3]) {
        p.r(x0, 12, 11, 14, '#e8f0f8');
        p.r(x0 + 1, 13, 9, 12, '#ffb42a');
        p.r(x0 + 3, 15, 1, 9, '#ffd87a');
        p.r(x0 + 7, 15, 1, 9, '#e0901a');
        p.r(x0 - 1, 10, 13, 4, '#ffffff');
        p.r(x0 + 1, 9, 4, 1, '#ffffff');
        p.r(x0 + 2, 14, 2, 2, '#ffffff');
        const h = x0 < 0 ? x0 - 4 : x0 + 11;
        p.r(h, 15, 4, 8, '#e8f0f8');
        p.r(x0 < 0 ? h + 1 : h, 17, 3, 4, null);
      }
      p.r(-3, 17, 6, 2, '#e8f0f8');
    },
    { tier: 'rare' },
  ),
  face(
    'hearteyes',
    'Schockverliebt',
    'Smitten',
    [36, 11, 15],
    (p, f) => {
      const rows = [
        '..hh...hh..',
        '.hhhh.hhhh.',
        'hhhhhhhhhhh',
        'hhhhhhhhhhh',
        'hhhhhhhhhhh',
        '.hhhhhhhhh.',
        '..hhhhhhh..',
        '...hhhhh...',
        '....hhh....',
        '.....h.....',
      ];
      for (const x0 of [-14, 3]) {
        const y0 = f ? 12 : 13;
        p.spr(x0, y0, rows, { h: '#ff2a4a' });
        if (f)
          for (const x of [x0 - 1, x0 + 11]) {
            p.r(x, y0 + 2, 1, 3, '#ff2a4a');
          }
        p.r(x0 + 2, y0 + 2, 2, 2, '#ffb0bc');
      }
    },
    { n: 2, frameMs: 380, tier: 'rare' },
  ),
  face(
    'cryptoeyes',
    'Kryptophase',
    'Crypto phase',
    [36, 11, 14],
    (p) => {
      const euro = ['..eeee', '.ee..e', 'eeee..', '.ee...', 'eeee..', '.ee..e', '..eeee'];
      for (const x of [-8, 8]) {
        p.ell(x, 18, 7, 7, '#c8901a');
        p.ell(x, 18, 6, 6, GOLD);
        p.spr(x - 3, 14, euro, { e: '#1e7a3a' });
        p.r(x - 4, 13, 2, 1, '#fff4c0');
      }
    },
    { tier: 'rare' },
  ),
  face(
    'blackeye',
    'Veilchen (Frag nicht)',
    'Black eye (don’t ask)',
    [32, 11, 14],
    (p) => {
      for (let y = 11; y < 25; y++)
        for (let x = 2; x < 15; x++) {
          const r = Math.hypot((x + 0.5 - 8) / 6.4, (y + 0.5 - 18) / 6.4);
          if (r > 1 || (x > 5 && x < 11 && y > 14 && y < 21)) continue;
          p.p(x, y, r > 0.82 ? '#b8a04a' : r > 0.66 ? '#7a4a9a' : '#4a2a6a');
        }
      p.line(-12, 11, -6, 14, '#f0c898', 3);
      p.r(-9, 13, 2, 2, '#fff0d8');
    },
    { bevel: false, side: (p) => p.r(-9, 11, 6, 3, '#f0c898') },
  ),
  face(
    'eyebags',
    'Augenringe (Prüfungsphase)',
    'Eye bags (finals week)',
    [32, 13, 14],
    (p) => {
      for (const x0 of [-12, 4]) {
        p.r(x0, 22, 8, 1, '#6a4a7a');
        p.r(x0 + 1, 23, 6, 1, '#8a6a9a');
        p.r(x0 + 2, 25, 4, 1, '#6a4a7a');
        p.r(x0, 13, 8, 3, SHADE);
      }
    },
    {
      bevel: false,
      side: (p) => {
        p.r(-9, 22, 7, 1, '#6a4a7a');
        p.r(-8, 23, 5, 1, '#8a6a9a');
        p.r(-7, 25, 3, 1, '#6a4a7a');
        p.r(-9, 13, 7, 3, SHADE);
      },
    },
  ),
  face(
    'clownnose',
    'Clownsnase (du bist gemeint)',
    'Clown nose (yes, you)',
    [14, 18, 11],
    (p) => {
      p.ell(0, 23, 5.5, 5, '#e8202e');
      p.r(-3, 20, 3, 2, '#ffb0b0');
    },
    {
      viewOffset: { side: [4, 0] },
      side: (p) => {
        p.ell(-3, 23, 4.6, 5, '#e8202e');
        p.r(-5, 20, 3, 2, '#ffb0b0');
      },
    },
  ),
  face(
    'snorkel',
    'Taucherbrille mit Schnorchel',
    'Diving mask with a snorkel',
    [50, 1, 30],
    (p) => {
      p.r(-20, 16, 40, 3, INK);
      p.r(-15, 11, 30, 13, '#ff8a1e');
      p.r(-13, 13, 26, 9, '#7ae0f8');
      p.r(-2, 20, 4, 5, '#ff8a1e');
      p.line(-9, 20, -4, 14, '#e8fcff', 2);
      p.r(19, 1, 4, 27, GOLD);
      p.r(19, 1, 4, 4, '#ff4a3a');
      p.r(5, 27, 18, 3, GOLD);
      p.r(-4, 27, 9, 3, INK);
    },
    {
      tier: 'rare',
      side: (p) => {
        p.r(-22, 16, 16, 3, INK);
        p.r(-6, 11, 8, 13, '#ff8a1e');
        p.r(-4, 13, 4, 9, '#7ae0f8');
        p.r(-14, 1, 4, 28, GOLD);
        p.r(-14, 1, 4, 4, '#ff4a3a');
        p.r(-14, 27, 13, 3, GOLD);
        p.r(-2, 27, 4, 3, INK);
      },
    },
  ),
  face(
    'vrheadset',
    'VR-Brille (gleich knallt’s)',
    'VR headset (mind the shelf)',
    [44, 9, 18],
    (p, f) => {
      const led = f ? '#4ae0ff' : '#2a8ab0';
      p.r(-20, 15, 40, 4, '#3a3a4a');
      p.r(-16, 10, 32, 15, '#f0f0f8');
      p.r(-17, 12, 34, 11, '#f0f0f8');
      p.r(-14, 12, 28, 10, '#24242f');
      p.r(-11, 14, 3, 3, led);
      p.r(8, 14, 3, 3, led);
      p.r(-4, 19, 8, 1, led);
      p.r(-3, 23, 6, 2, null);
    },
    {
      n: 2,
      frameMs: 600,
      tier: 'epic',
      side: (p, f) => {
        p.r(-22, 15, 14, 4, '#3a3a4a');
        p.r(-9, 10, 11, 15, '#f0f0f8');
        p.r(0, 12, 2, 10, '#24242f');
        p.r(-6, 16, 3, 2, f ? '#4ae0ff' : '#2a8ab0');
      },
    },
  ),
  face(
    'pacifier',
    'Schnuller (Montagsmodell)',
    'Dummy (for Mondays)',
    [18, 22, 13],
    (p) => {
      p.ell(0, 28, 8, 4.4, '#5ac8f0');
      p.ell(0, 28, 3.4, 3, '#ffffff');
      p.ell(0, 31, 4, 3.6, '#ff8ab4');
      p.r(-1, 30, 2, 3, null);
      p.r(-6, 26, 2, 1, '#c8f0ff');
    },
    {
      fit: 'mouth',
      side: (p) => {
        p.r(-3, 24, 2, 9, '#5ac8f0');
        p.r(-1, 26, 2, 5, '#ffffff');
        p.r(1, 28, 1, 6, '#ff8ab4');
      },
    },
  ),
  face(
    'eyepatch',
    'Augenklappe (nur wegen Kindergeburtstag)',
    'Eye patch (for a kid’s birthday)',
    [40, 7, 18],
    (p) => {
      p.line(-20, 8, 18, 19, INK, 2);
      p.ell(8, 18, 6.5, 6, INK);
      p.r(3, 13, 11, 4, INK);
      // a tiny skull
      p.r(6, 16, 5, 3, '#ffffff');
      p.r(7, 19, 3, 1, '#ffffff');
      p.p(7, 17, INK);
      p.p(9, 17, INK);
    },
    { side: (p) => p.line(-22, 14, 0, 10, INK, 2) },
  ),
  face(
    'waterfall',
    'Heulkrampf',
    'Ugly crying',
    [34, 19, 22],
    (p, f) => {
      for (const x0 of [-11, 6]) {
        for (let y = 20; y < 40; y++)
          for (let i = 0; i < 5; i++) p.p(x0 + i, y, tear(i, y, f, i === 4));
        p.r(x0 - 1 - (f % 2), 38, 7 + (f % 2) * 2, 2, '#c8ecff');
      }
    },
    {
      n: 3,
      frameMs: 110,
      tier: 'rare',
      bevel: false,
      side: (p, f) => {
        for (let y = 20; y < 40; y++)
          for (let i = 0; i < 4; i++) p.p(-8 + i, y, tear(i, y, f, false));
        p.r(-9, 38, 6, 2, '#c8ecff');
      },
    },
  ),
  face(
    'fangs',
    'Plastik-Vampirgebiss',
    'Plastic vampire teeth',
    [18, 24, 10],
    (p) => {
      p.ell(0, 28, 8, 3.6, '#c81e3a');
      p.r(-6, 26, 12, 3, '#ffffff');
      for (const x of [-4, -1, 2]) p.r(x, 26, 1, 3, '#c8c8d8');
      p.r(-6, 29, 2, 3, '#ffffff');
      p.r(4, 29, 2, 3, '#ffffff');
      p.p(-5, 32, '#ffffff');
      p.p(4, 32, '#ffffff');
    },
    {
      fit: 'mouth',
      side: (p) => {
        p.r(-6, 25, 8, 5, '#c81e3a');
        p.r(-5, 26, 7, 3, '#ffffff');
        p.r(-1, 29, 2, 3, '#ffffff');
      },
    },
  ),
];

/** One pixel of a stream of tears, `i` columns from its left edge. */
function tear(i: number, y: number, frame: number, edge: boolean): string {
  if (i === 0 || edge) return '#4aa8f0';
  return (y - frame * 2 + i * 3 + 40) % 6 < 2 ? '#ffffff' : '#8ad4ff';
}
