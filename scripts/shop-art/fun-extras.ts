// Funny things for the hands, the back and the feet, for everybody.
import { INK, SKIN, noise, text, tint, type ItemArt, type Pic } from './kit.ts';
import { cape, held, shoe } from './extras.ts';

const GOLD = '#ffd23f';

/** A humming sword of light: the glow around the blade breathes. */
const saber = (
  id: string,
  de: string,
  en: string,
  [glow, blade]: [string, string],
  tier = 'epic',
): ItemArt =>
  held(
    `saber${id}`,
    de,
    en,
    [11, 44],
    [5, 38],
    (p, f) => {
      const wide = f % 2;
      p.r(3 - wide, 1, 5 + wide * 2, 31, tint(glow, -0.35));
      p.r(3, 0, 5, 32, glow);
      p.r(4, 1, 3, 31, blade);
      p.r(5, 2, 1, 30, '#ffffff');
      if (f === 2) p.r(5, 8, 1, 6, blade);
      hilt(p, 32);
    },
    { n: 4, frameMs: 110, tier, rest: 'high', bevel: false },
  );
const hilt = (p: Pic, y: number) => {
  p.r(3, y, 5, 2, '#d8dce8');
  p.r(4, y + 2, 3, 9, '#6a7084');
  for (let i = 3; i < 10; i += 2) p.r(4, y + i, 3, 1, '#2a2c38');
  p.r(3, y + 10, 5, 2, '#9aa0b4');
  p.p(6, y + 2, '#ff3a3a');
};

export const FUN_ARMS: ItemArt[] = [
  saber(
    'blue',
    'Laserschwert Blau (Staubsaugergeräusch inklusive)',
    'Blue laser sword (you make the sound)',
    ['#2a7aff', '#a8d8ff'],
  ),
  saber('green', 'Laserschwert Grün (weise, du bist)', 'Green laser sword (wise, you are)', [
    '#1ec83a',
    '#b0ffb0',
  ]),
  saber(
    'red',
    'Laserschwert Rot (böse, aber mit Keksen)',
    'Red laser sword (evil, but with cookies)',
    ['#ff1e2e', '#ffb8b0'],
  ),
  saber('purple', 'Laserschwert Lila (Sonderanfertigung)', 'Purple laser sword (custom made)', [
    '#a02aff',
    '#e4b8ff',
  ]),
  held(
    'saberdouble',
    'Doppel-Laserschwert (Endgegner)',
    'Double laser sword (final boss)',
    [11, 64],
    [5, 32],
    (p, f) => {
      const wide = f % 2;
      for (const y of [0, 39]) {
        p.r(3 - wide, y + 1, 5 + wide * 2, 23, '#a81420');
        p.r(3, y, 5, 25, '#ff1e2e');
        p.r(4, y + 1, 3, 23, '#ffb8b0');
        p.r(5, y + 2, 1, 21, '#ffffff');
      }
      p.r(4, 25, 3, 14, '#6a7084');
      p.r(3, 25, 5, 2, '#d8dce8');
      p.r(3, 37, 5, 2, '#d8dce8');
      for (let y = 28; y < 37; y += 2) p.r(4, y, 3, 1, '#2a2c38');
    },
    { n: 4, frameMs: 110, tier: 'legendary', rest: 'high', bevel: false },
  ),
  held('rubberchicken', 'Gummihuhn', 'Rubber chicken', [14, 30], [7, 24], (p) => {
    p.ell(7, 13, 5, 7, '#ffd86a');
    p.r(5, 4, 4, 8, '#ffd86a');
    p.ell(7, 4, 3.4, 3, '#ffd86a');
    p.r(5, 0, 4, 2, '#e8303a');
    p.r(3, 5, 2, 3, '#e8303a');
    p.r(1, 3, 4, 2, '#ff9a2a');
    p.r(6, 3, 2, 2, INK);
    p.r(5, 19, 1, 9, '#f0a83a');
    p.r(8, 19, 1, 9, '#f0a83a');
    p.r(3, 28, 4, 1, '#f0a83a');
    p.r(8, 28, 4, 1, '#f0a83a');
    p.r(9, 11, 2, 5, '#e8b84a');
  }),
  held(
    'tongs',
    'Grillzange (klack, klack)',
    'Barbecue tongs (click, click)',
    [14, 32],
    [7, 27],
    (p) => {
      p.line(6, 30, 2, 8, '#c8d0dc', 2);
      p.line(7, 30, 11, 8, '#9aa4b4', 2);
      p.r(5, 29, 5, 3, '#3a3a48');
      p.r(2, 6, 3, 3, '#c8d0dc');
      p.r(10, 6, 3, 3, '#9aa4b4');
      // well done
      p.ell(7, 5, 5, 3, '#8a4a24');
      p.r(4, 4, 6, 1, '#4a2210');
      p.r(4, 6, 6, 1, '#4a2210');
      p.p(6, 0, '#e8e8f4');
      p.p(8, 1, '#e8e8f4');
    },
    { rest: 'high' },
  ),
  held(
    'baguette',
    'Baguette (auch als Waffe)',
    'Baguette (doubles as a weapon)',
    [12, 40],
    [6, 33],
    (p) => {
      p.ell(6, 20, 4.6, 20, '#d8944a');
      p.ell(5, 20, 3, 18, '#f0b868');
      for (let y = 5; y < 36; y += 6) p.line(3, y + 3, 8, y, '#fff0cc', 2);
      p.r(2, 30, 9, 9, '#f8f4ec');
      p.r(2, 30, 9, 1, '#d8d0c0');
      p.r(4, 33, 5, 1, '#3a6ad0');
    },
    { rest: 'high' },
  ),
  held(
    'trout',
    'Backpfeifen-Forelle',
    'Slapping trout',
    [16, 34],
    [8, 29],
    (p) => {
      p.ell(8, 14, 5.5, 13, '#7a9ab4');
      p.ell(6, 14, 3, 11, '#d8e8f0');
      for (const [x, y] of [
        [10, 8],
        [11, 13],
        [9, 17],
        [11, 20],
      ])
        p.r(x, y, 1, 2, '#e87a8a');
      p.ell(5, 6, 2, 2, '#ffffff');
      p.r(4, 5, 2, 2, INK);
      p.r(5, 1, 5, 1, '#5a7a94');
      p.r(13, 11, 2, 6, '#5a7a94');
      p.r(6, 26, 4, 4, '#7a9ab4');
      p.line(6, 29, 2, 33, '#5a7a94', 3);
      p.line(9, 29, 12, 33, '#5a7a94', 3);
    },
    { rest: 'high' },
  ),
  held(
    'freebeer',
    '„Freibier“-Schild (gelogen)',
    '“Free beer” sign (a lie)',
    [30, 34],
    [15, 28],
    (p) => {
      p.r(14, 14, 3, 20, '#b87a3a');
      p.r(14, 14, 1, 20, '#d8a05a');
      p.r(0, 0, 30, 16, '#8a5a30');
      p.r(1, 1, 28, 14, '#fff4d8');
      text(p, 7, 2, 'FREI', '#d8283a');
      text(p, 3, 9, 'BIER', '#d8283a');
      p.r(21, 9, 5, 5, '#ffb42a');
      p.r(21, 8, 5, 2, '#ffffff');
      p.r(26, 10, 1, 3, '#c8901a');
    },
    {
      rest: 'high',
      tier: 'rare',
      back: (p) => {
        p.r(0, 0, 30, 16, '#8a5a30');
        p.r(1, 1, 28, 14, '#b87a3a');
        for (let y = 5; y < 15; y += 5) p.r(1, y, 28, 1, '#8a5a30');
        p.r(14, 0, 3, 34, '#d8a05a');
      },
    },
  ),
  held(
    'gamepad',
    'Controller (Akku leer, daran lag’s)',
    'Controller (battery died, honest)',
    [22, 14],
    [11, 9],
    (p) => {
      p.ell(5, 7, 5, 5, '#3a3a4a');
      p.ell(17, 7, 5, 5, '#3a3a4a');
      p.r(5, 2, 12, 8, '#3a3a4a');
      p.r(1, 8, 4, 5, '#3a3a4a');
      p.r(17, 8, 4, 5, '#3a3a4a');
      p.r(3, 6, 5, 1, '#d8dce8');
      p.r(5, 4, 1, 5, '#d8dce8');
      p.r(16, 3, 2, 2, '#3ae05a');
      p.r(16, 7, 2, 2, '#ff4a5a');
      p.r(14, 5, 2, 2, '#4a9aff');
      p.r(18, 5, 2, 2, GOLD);
      p.r(10, 4, 2, 1, '#ff3a3a');
    },
    { depth: 'front' },
  ),
  held(
    'bananaphone',
    'Bananentelefon',
    'Banana phone',
    [14, 20],
    [6, 13],
    (p) => {
      p.line(9, 1, 5, 7, GOLD, 4);
      p.line(5, 7, 5, 12, GOLD, 5);
      p.line(5, 12, 9, 17, GOLD, 4);
      p.r(10, 0, 2, 2, '#6a4a1e');
      p.r(11, 18, 2, 2, '#6a4a1e');
      p.line(5, 7, 5, 12, '#fff0a0');
      p.r(8, 9, 1, 2, '#b8861a');
    },
    { rest: 'high' },
  ),
  held(
    'watergun',
    'Wasserpistole (wird eh eskalieren)',
    'Water gun (this will escalate)',
    [30, 20],
    [10, 13],
    (p) => {
      p.r(4, 5, 20, 6, '#3ae06a');
      p.r(22, 6, 6, 3, '#ff8a1e');
      p.r(28, 6, 2, 3, '#ffd23f');
      p.r(8, 0, 11, 5, '#6ad8ff');
      p.r(9, 1, 6, 1, '#ffffff');
      p.r(12, 0, 3, 1, '#ff8a1e');
      p.r(7, 11, 6, 8, '#28b04e');
      p.r(14, 11, 1, 4, '#28b04e');
      p.r(13, 14, 2, 1, '#28b04e');
      p.r(2, 4, 3, 6, '#ff8a1e');
    },
    { depth: 'front' },
  ),
  held(
    'eguitar',
    'E-Gitarre (kann nur Wonderwand)',
    'Electric guitar (one song only)',
    [22, 46],
    [10, 14],
    (p) => {
      p.r(9, 5, 3, 26, '#8a5a30');
      for (let y = 7; y < 30; y += 3) p.r(9, y, 3, 1, '#d8dce8');
      p.r(8, 0, 5, 6, '#2a2430');
      for (const y of [1, 3]) {
        p.p(7, y, '#d8dce8');
        p.p(13, y, '#d8dce8');
      }
      p.ell(10, 36, 9, 8, '#e02a3a');
      p.ell(4, 29, 3, 4, '#e02a3a');
      p.ell(17, 29, 3, 4, '#e02a3a');
      p.r(9, 27, 3, 4, '#8a5a30');
      p.ell(11, 37, 5, 5, '#ffffff');
      p.r(7, 33, 7, 2, INK);
      p.r(7, 38, 7, 2, INK);
      p.r(8, 42, 5, 1, '#d8dce8');
      p.r(10, 5, 1, 37, '#e8ecf4');
    },
    { tier: 'epic' },
  ),
  held(
    'nightkebab',
    'Döner um 3 Uhr nachts',
    '3 a.m. kebab',
    [16, 20],
    [8, 14],
    (p) => {
      p.ell(8, 7, 7.5, 6, '#e8b86a');
      for (const [x, c] of [
        [1, '#6ac84a'],
        [4, '#8a4a24'],
        [6, '#e03a2e'],
        [8, '#8a4a24'],
        [10, '#6ac84a'],
        [13, '#e03a2e'],
      ] as const)
        p.r(x, 1 + (x % 3), 3, 4, c);
      p.r(5, 4, 5, 1, '#fff8ec');
      p.r(2, 8, 12, 11, '#f4f0e8');
      p.r(3, 19, 10, 1, '#c8c0b0');
      p.r(2, 10, 12, 2, '#e03a2e');
      p.r(9, 5, 1, 3, '#fff8ec');
    },
    { rest: 'high' },
  ),
  held(
    'flyswatter',
    'Fliegenklatsche (WG-Diplomatie)',
    'Fly swatter (flatshare diplomacy)',
    [14, 38],
    [6, 33],
    (p) => {
      p.r(6, 14, 2, 24, '#e8ecf4');
      p.r(1, 0, 12, 14, '#ff5ab0');
      for (let y = 2; y < 13; y += 2) for (let x = 3; x < 12; x += 2) p.p(x, y, null);
      p.r(5, 30, 4, 8, '#ff5ab0');
      // got one
      p.r(6, 5, 3, 3, INK);
      p.p(5, 4, '#c8d8e8');
      p.p(9, 4, '#c8d8e8');
    },
    { rest: 'high' },
  ),
];

/** Something strapped to the back: only the straps are to be seen from the front. */
const FEATHER = ['#ffffff', '#e8e4dc'];

export const FUN_CAPES: ItemArt[] = [
  cape(
    'jetpack',
    'Jetpack (Marke Eigenbau)',
    'Jetpack (home-made)',
    [32, 44, 0],
    (p, f) => {
      for (const d of [-1, 1]) {
        const x = d < 0 ? -13 : 3;
        p.r(x + 1, 1, 8, 24, '#c8d0dc');
        p.r(x, 4, 10, 19, '#c8d0dc');
        p.r(x + 1, 4, 2, 19, '#f0f4fa');
        p.r(x, 11, 10, 3, '#e0303a');
        p.r(x + 2, 25, 6, 3, '#5a6074');
        const h = 9 + ((f * 2 + (d < 0 ? 0 : 1)) % 4) * 1.6;
        for (let i = 0; i < h; i++) {
          const w = Math.max(1, Math.round(3 * (1 - i / h)));
          p.r(
            x + 5 - w,
            28 + i,
            w * 2,
            1,
            i < h * 0.3 ? '#fff4b0' : i < h * 0.6 ? '#ffb42a' : '#ff5a1e',
          );
        }
      }
      p.r(-3, 6, 6, 3, '#8a7a5a');
      p.r(-3, 17, 6, 3, '#8a7a5a');
    },
    {
      n: 4,
      frameMs: 90,
      tier: 'epic',
      sideW: 12,
      side: (p, f) => {
        p.r(-10, 1, 8, 24, '#c8d0dc');
        p.r(-11, 4, 10, 19, '#c8d0dc');
        p.r(-10, 4, 2, 19, '#f0f4fa');
        p.r(-11, 11, 10, 3, '#e0303a');
        p.r(-9, 25, 6, 3, '#5a6074');
        const h = 9 + ((f * 2) % 4) * 1.6;
        for (let i = 0; i < h; i++) {
          const w = Math.max(1, Math.round(3 * (1 - i / h)));
          p.r(
            -6 - w,
            28 + i,
            w * 2,
            1,
            i < h * 0.3 ? '#fff4b0' : i < h * 0.6 ? '#ffb42a' : '#ff5a1e',
          );
        }
      },
    },
  ),
  cape(
    'schoolbag',
    'Schulranzen (größer als das Kind)',
    'School bag (bigger than the child)',
    [36, 32, 0],
    (p) => {
      p.r(-16, 2, 32, 28, '#8a34d8');
      p.r(-17, 4, 34, 24, '#8a34d8');
      p.r(-16, 2, 32, 15, '#a85af0');
      p.r(-16, 16, 32, 1, '#4e1a86');
      p.r(-4, 0, 8, 2, '#4e1a86');
      for (const x of [-11, 8]) p.r(x, 14, 3, 6, GOLD);
      p.r(-13, 21, 26, 7, '#4e1a86');
      p.r(-13, 23, 26, 2, '#e8f03a');
      // a rocket
      p.r(-2, 5, 4, 7, '#ffffff');
      p.r(-1, 3, 2, 2, '#e0303a');
      p.r(-3, 9, 1, 3, '#e0303a');
      p.r(2, 9, 1, 3, '#e0303a');
      p.r(-1, 12, 2, 2, '#ffb42a');
    },
    {
      sideW: 14,
      side: (p) => {
        p.r(-13, 2, 12, 28, '#8a34d8');
        p.r(-13, 2, 12, 15, '#a85af0');
        p.r(-13, 16, 12, 1, '#4e1a86');
        p.r(-14, 21, 6, 7, '#4e1a86');
        p.r(-14, 23, 6, 2, '#e8f03a');
      },
    },
  ),
  cape(
    'turtleshell',
    'Schildkrötenpanzer',
    'Turtle shell',
    [36, 34, 1],
    (p) => {
      p.ell(0, 15, 17, 16.5, '#d8c078');
      p.ell(0, 15, 15, 14.5, '#2e8a4a');
      for (const [x, y] of [
        [0, 4],
        [-8, 9],
        [8, 9],
        [0, 14],
        [-8, 20],
        [8, 20],
        [0, 25],
      ]) {
        p.ell(x, y, 4.4, 4.2, '#1e6434');
        p.ell(x, y, 3.2, 3, '#4ab86a');
        p.r(x - 2, y - 2, 2, 1, '#a0e8a8');
      }
    },
    {
      tier: 'rare',
      sideW: 12,
      side: (p) => {
        p.ell(0, 15, 11, 16.5, '#d8c078');
        p.ell(-1, 15, 9, 14.5, '#2e8a4a');
        for (const [x, y] of [
          [-4, 6],
          [-7, 14],
          [-3, 17],
          [-4, 25],
        ])
          p.ell(x, y, 2.6, 3.4, '#4ab86a');
      },
    },
  ),
  cape(
    'bottlebag',
    'Pfandsack (Monatsende)',
    'Bag of empties (end of the month)',
    [44, 40, 3],
    (p) => {
      p.r(-4, 1, 3, 6, '#2e8a4a');
      p.r(1, -2, 3, 9, '#8a4a1e');
      p.r(1, -3, 3, 1, '#e8ecf4');
      p.r(6, 1, 3, 6, '#5ab8e8');
      p.ell(0, 21, 20, 15, '#3a6ac8');
      p.r(-9, 5, 18, 4, '#3a6ac8');
      p.r(-10, 8, 20, 1, '#e0303a');
      for (let i = 0; i < 6; i++)
        p.line(-7 + i * 3, 9, -15 + i * 6, 32, i % 2 ? '#2a4e9a' : '#6a9af0');
      for (const [x, y, c] of [
        [-10, 20, '#2e6a9a'],
        [3, 24, '#2e6a9a'],
        [10, 17, '#2e6a9a'],
      ] as const) {
        p.r(x, y, 4, 7, c);
        p.r(x + 1, y - 3, 2, 3, c);
      }
    },
    { sideW: 18 },
  ),
  cape(
    'windupkey',
    'Aufziehschlüssel',
    'Wind-up key',
    [28, 18, -6],
    (p, f) => {
      const w = [11, 7, 3, 7][f];
      p.r(-2, 13, 4, 4, '#a8780e');
      for (const d of [-1, 1]) {
        p.ell((d * w) / 2, 14, w / 2 + 1, 6, GOLD);
        if (w > 5) p.ell((d * w) / 2 + d, 14, w / 2 - 1.5, 3, null);
      }
      p.r(-2, 11, 4, 6, '#d8a01e');
      p.r(-1, 12, 1, 2, '#fff0a0');
    },
    {
      n: 4,
      frameMs: 260,
      tier: 'rare',
      sideW: 16,
      side: (p, f) => {
        const h = [6, 4, 2, 4][f];
        p.r(-8, 13, 8, 2, '#a8780e');
        p.r(-13, 14 - h, 5, h * 2, GOLD);
        if (h > 2) p.r(-12, 15 - h, 3, h - 2, null);
        p.r(-13, 13, 5, 2, '#d8a01e');
      },
    },
  ),
  cape(
    'sloth',
    'Faultier huckepack',
    'Piggyback sloth',
    [40, 30, 0],
    (p) => {
      p.origin(p.ox, 6);
      p.ell(0, 14, 13, 9, '#9a7a5a');
      p.ell(0, 3, 9, 8.5, '#b09070');
      p.ell(0, 15, 8, 6, '#7e6248');
      // the arms around the shoulders
      for (const d of [-1, 1]) {
        p.line(d * 8, 11, d * 17, 3, '#9a7a5a', 5);
        p.r(d > 0 ? 17 : -18, 0, 1, 4, '#fff0d8');
      }
      for (let y = 6; y < 22; y += 2)
        for (let x = -12; x < 13; x += 3)
          if (p.get(x, y) && noise(x, y) < 0.5) p.p(x, y, '#c0a080');
    },
    {
      tier: 'epic',
      sideW: 18,
      side: (p) => {
        p.origin(p.ox, 6);
        p.ell(-6, 14, 9, 9, '#9a7a5a');
        p.ell(-7, 3, 8, 8.5, '#b09070');
        p.ell(-2, 4, 4.5, 5, '#f0dcc0');
        p.r(-3, 2, 4, 3, '#5a4230');
        p.r(-2, 3, 2, 1, INK);
        p.r(1, 5, 1, 2, INK);
        p.line(-3, 11, 0, 8, '#9a7a5a', 4);
      },
    },
  ),
  cape(
    'kickme',
    'Zettel auf dem Rücken',
    'Note on the back',
    [20, 20, -5],
    (p) => {
      p.r(-9, 6, 18, 18, '#fff8c0');
      p.r(-9, 23, 18, 1, '#d8cc80');
      p.r(-4, 5, 8, 3, '#d8e8f0');
      text(p, -8, 10, 'KICK', INK);
      text(p, -4, 17, 'ME', INK);
    },
    { sideW: 6, side: (p) => p.r(-4, 6, 2, 18, '#fff8c0') },
  ),
  cape(
    'deliverybag',
    'Lieferdienst-Würfel (kalt seit 40 min)',
    'Delivery cube (cold for 40 minutes)',
    [38, 36, 2],
    (p) => {
      p.r(-18, -1, 36, 34, '#ff7a1e');
      p.r(-18, -1, 36, 3, '#ffa04a');
      p.r(-18, 31, 36, 2, '#b84a0e');
      p.r(-18, 5, 36, 1, '#c85a14');
      p.r(-18, 27, 36, 2, '#e8ecf4');
      // a slice
      for (let y = 0; y < 13; y++) {
        const w = Math.round((13 - y) * 0.62);
        p.r(-w, 10 + y, w * 2, 1, y < 2 ? '#c88a3a' : '#ffd86a');
      }
      p.r(-4, 13, 3, 3, '#d8382a');
      p.r(2, 14, 3, 3, '#d8382a');
      p.r(-1, 18, 2, 2, '#d8382a');
    },
    {
      sideW: 22,
      side: (p) => {
        p.r(-21, -1, 20, 34, '#ff7a1e');
        p.r(-21, -1, 20, 3, '#ffa04a');
        p.r(-21, 31, 20, 2, '#b84a0e');
        p.r(-21, 5, 20, 1, '#c85a14');
        p.r(-21, 27, 20, 2, '#e8ecf4');
      },
    },
  ),
  cape(
    'dragonwings',
    'Drachenflügel (flugunfähig)',
    'Dragon wings (won’t fly)',
    [70, 42, 14],
    (p, f) => {
      const lift = [0, 1, 2, 1][f];
      for (const d of [-1, 1]) {
        for (let x = 2; x < 34; x++) {
          const top = Math.round(6 - x * 0.62 + (x > 22 ? (x - 22) * 1.5 : 0)) + lift;
          const hem = Math.round(20 - Math.abs(((x - 2) % 11) - 5.5) * 1.5 - x * 0.12) + lift;
          for (let y = top; y < hem; y++)
            p.p(d > 0 ? x : -1 - x, y, (x + y) % 9 === 0 ? '#d84a2a' : '#b82a24');
          p.r(d > 0 ? x : -1 - x, top, 1, 2, '#5a141c');
        }
        for (const x of [12, 22]) p.line(d * 4, 6 + lift, d * x, 17 - x * 0.1 + lift, '#5a141c');
        p.r(d > 0 ? 22 : -24, -10 + lift, 2, 3, '#fff0d8');
      }
      p.r(-3, 2, 6, 12, '#5a141c');
    },
    { n: 4, frameMs: 170, tier: 'legendary', sideW: 22 },
  ),
  cape(
    'chickenwings',
    'Chicken Wings (scharf)',
    'Chicken wings (hot)',
    [48, 26, 0],
    (p, f) => {
      for (const d of [-1, 1]) {
        const y = f ? 2 : 0;
        p.ell(d * 12, 9 - y, 9, 6, FEATHER[0]);
        for (let i = 0; i < 4; i++) {
          p.ell(d * (9 + i * 4), 14 - y + (i % 2) - i, 3, 5, FEATHER[i % 2]);
          p.p(d * (9 + i * 4), 18 - y - i, '#c8c0b4');
        }
        p.r(d > 0 ? 8 : -12, 6 - y, 4, 1, '#c8c0b4');
      }
      p.r(-4, 5, 8, 6, FEATHER[1]);
    },
    {
      n: 2,
      frameMs: 160,
      tier: 'rare',
      sideW: 16,
      side: (p, f) => {
        const y = f ? 2 : 0;
        p.ell(-5, 9 - y, 6, 6, FEATHER[0]);
        for (let i = 0; i < 3; i++) p.ell(-5 - i * 4, 14 - y - i, 3, 5, FEATHER[i % 2]);
        p.r(-8, 6 - y, 4, 1, '#c8c0b4');
      },
    },
  ),
  cape(
    'rainbowflag',
    'Regenbogenfahne',
    'Rainbow flag',
    [46, 42, 2],
    (p, f) => {
      const c = ['#e8303a', '#ff8a1e', '#ffe03a', '#2eb04a', '#2a6ad8', '#8a3ac8'];
      for (let x = -22; x < 22; x++) {
        const w = Math.round(Math.sin((x + f * 5) / 3.4) * 1.2);
        const narrow = Math.max(0, Math.abs(x) - 14);
        for (let y = narrow; y < 36; y++) {
          const stripe = c[Math.min(5, Math.floor(y / 6))];
          p.p(x, y + w, Math.cos((x + f * 5) / 3.4) > 0.7 ? tint(stripe, -0.18) : stripe);
        }
      }
    },
    { n: 4, frameMs: 160, tier: 'rare', sideW: 14 },
  ),
  cape(
    'kegpack',
    'Bierfass-Rucksack mit Zapfhahn',
    'Keg backpack with a tap',
    [30, 38, 3],
    (p) => {
      for (let y = 0; y < 32; y++) {
        const half = Math.round(11 + 2.5 * Math.sin((y / 31) * Math.PI));
        p.r(-half, y, half * 2, 1, '#b8c0d0');
        p.r(-half + 2, y, 3, 1, '#e8eef8');
        p.r(half - 3, y, 3, 1, '#8a92a4');
      }
      for (const y of [1, 9, 21, 29]) p.r(-13, y, 26, 2, '#7a8294');
      p.r(-8, 12, 16, 8, '#2e8a3a');
      text(p, -7, 13, 'BIER', '#ffffff');
      p.r(-1, -3, 3, 4, '#3a3a48');
      p.r(-3, -3, 7, 1, '#3a3a48');
      // the hose to the shoulder
      p.line(2, -1, 11, 1, GOLD, 2);
    },
    {
      tier: 'rare',
      sideW: 20,
      side: (p) => {
        for (let y = 0; y < 32; y++) {
          const half = Math.round(8 + 1.5 * Math.sin((y / 31) * Math.PI));
          p.r(-9 - half, y, half * 2, 1, '#b8c0d0');
          p.r(-7 - half, y, 2, 1, '#e8eef8');
        }
        for (const y of [1, 9, 21, 29]) p.r(-18, y, 18, 2, '#7a8294');
        p.r(-10, -3, 3, 4, '#3a3a48');
        p.line(-7, -1, -1, 1, GOLD, 2);
      },
    },
  ),
];

export const FUN_BOOTS: ItemArt[] = [
  shoe(
    'fins',
    'Schwimmflossen (elegant)',
    'Swim fins (elegant)',
    [22, 7],
    (p) => {
      p.r(13, 0, 8, 6, '#1e9ab8');
      p.r(0, 4, 21, 3, '#2ac8e0');
      p.r(3, 3, 12, 1, '#2ac8e0');
      for (const x of [1, 5, 9]) p.r(x, 5, 3, 1, '#1e7a94');
    },
    {
      pivot: [13, 7],
      back: (p) => {
        p.r(13, 0, 8, 5, '#1e9ab8');
        p.r(14, 2, 6, 1, INK);
        p.r(10, 5, 12, 2, '#2ac8e0');
      },
    },
  ),
  shoe(
    'crocodile',
    'Krokodil-Hausschuhe',
    'Crocodile slippers',
    [18, 11],
    (p) => {
      p.r(9, 3, 8, 7, '#3aa84a');
      p.r(0, 5, 17, 5, '#3aa84a');
      p.r(0, 8, 9, 1, '#c82a3a');
      for (let x = 0; x < 9; x += 2) {
        p.p(x, 8, '#ffffff');
        p.p(x + 1, 9, '#ffffff');
      }
      p.r(5, 2, 3, 3, '#3aa84a');
      p.r(5, 3, 2, 2, '#ffffff');
      p.p(5, 4, INK);
      p.p(1, 5, '#1e6a2a');
      for (let x = 10; x < 17; x += 3) p.r(x, 2, 2, 1, '#1e6a2a');
      p.r(9, 10, 8, 1, '#1e6a2a');
    },
    {
      pivot: [9, 11],
      back: (p) => {
        p.r(9, 3, 8, 8, '#3aa84a');
        for (let i = 0; i < 3; i++) p.r(11, 2 + i * 3, 4, 2, '#1e6a2a');
        p.r(12, 7, 2, 3, '#5ac86a');
        p.r(9, 10, 8, 1, '#1e6a2a');
      },
    },
  ),
  shoe(
    'shoeboxes',
    'Schuhkartons (Größe passt schon)',
    'Shoeboxes (close enough)',
    [16, 9],
    (p) => {
      p.r(0, 0, 15, 9, '#e87a2a');
      p.r(0, 0, 15, 3, '#ff9a4a');
      p.r(0, 3, 15, 1, '#a84e14');
      p.r(2, 5, 6, 3, '#ffffff');
      p.r(3, 6, 4, 1, INK);
    },
    {
      pivot: [6, 9],
      back: (p) => {
        p.r(5, 0, 10, 9, '#e87a2a');
        p.r(5, 0, 10, 3, '#ff9a4a');
        p.r(5, 3, 10, 1, '#a84e14');
      },
    },
  ),
  shoe(
    'breadshoes',
    'Brotschuhe (ofenfrisch)',
    'Loafers (made of loaf)',
    [16, 9],
    (p) => {
      p.r(7, 0, 8, 5, '#c87a34');
      p.ell(7, 5.5, 7.5, 3.6, '#c87a34');
      p.r(1, 7, 14, 2, '#8a4e1c');
      for (const x of [2, 5, 8]) p.line(x, 5, x + 1, 3, '#ffe0a0');
      p.r(8, 0, 6, 1, '#fff0c8');
    },
    {
      pivot: [7, 9],
      back: (p) => {
        p.r(7, 0, 8, 8, '#c87a34');
        p.r(8, 0, 6, 1, '#fff0c8');
        p.r(8, 3, 6, 1, '#ffe0a0');
        p.r(7, 7, 8, 2, '#8a4e1c');
      },
    },
  ),
  shoe(
    'skiboots',
    'Skischuhe (auf dem Tisch getestet)',
    'Ski boots (table-dance tested)',
    [15, 15],
    (p) => {
      p.r(4, 0, 9, 12, '#e0303a');
      p.r(1, 8, 12, 5, '#e0303a');
      p.r(4, 0, 9, 2, '#2a2430');
      for (const y of [4, 7, 10]) p.r(3, y, 6, 1, '#e8ecf4');
      p.r(0, 13, 14, 2, '#2a2430');
      p.r(11, 3, 1, 8, '#a81a24');
    },
    {
      pivot: [4, 15],
      back: (p) => {
        p.r(4, 0, 9, 13, '#e0303a');
        p.r(4, 0, 9, 2, '#2a2430');
        p.r(7, 3, 3, 9, '#a81a24');
        p.r(3, 13, 10, 2, '#2a2430');
      },
    },
  ),
  shoe(
    'elfshoes',
    'Wichtelschuhe (Teilzeit)',
    'Elf shoes (part-time)',
    [16, 13],
    (p) => {
      p.r(7, 2, 8, 9, '#2eaa4a');
      p.r(2, 8, 12, 4, '#2eaa4a');
      p.r(1, 5, 2, 5, '#2eaa4a');
      p.r(2, 4, 3, 2, '#2eaa4a');
      p.ell(5, 5.5, 1.6, 1.6, GOLD);
      p.r(2, 12, 13, 1, '#1a6a2a');
      for (let x = 6; x < 16; x += 2) {
        p.r(x, 1, 2, 2, '#e0303a');
        p.p(x + (x % 4 ? 0 : 1), 3, '#e0303a');
      }
    },
    {
      pivot: [7, 13],
      back: (p) => {
        p.r(7, 2, 8, 10, '#2eaa4a');
        p.r(10, 4, 2, 7, '#1a6a2a');
        p.r(7, 12, 8, 1, '#1a6a2a');
        for (let x = 6; x < 16; x += 2) {
          p.r(x, 1, 2, 2, '#e0303a');
          p.p(x + (x % 4 ? 0 : 1), 3, '#e0303a');
        }
      },
    },
  ),
  shoe(
    'holeysocks',
    'Socken mit Loch (Besuch ist da)',
    'Holey socks (we have guests)',
    [12, 9],
    (p) => {
      p.r(3, 0, 8, 8, '#e8e4dc');
      p.r(1, 4, 10, 5, '#e8e4dc');
      p.r(3, 1, 8, 1, '#3a6ad0');
      p.r(3, 3, 8, 1, '#e0303a');
      p.r(0, 5, 3, 3, SKIN);
      p.r(0, 5, 1, 1, '#ffffff');
      p.r(1, 8, 10, 1, '#b8b0a4');
    },
    {
      back: (p) => {
        p.r(3, 0, 8, 9, '#e8e4dc');
        p.r(3, 1, 8, 1, '#3a6ad0');
        p.r(3, 3, 8, 1, '#e0303a');
        p.r(5, 5, 3, 3, SKIN);
        p.r(3, 8, 8, 1, '#b8b0a4');
      },
    },
  ),
  shoe(
    'rocketboots',
    'Raketenstiefel (Beta)',
    'Rocket boots (beta)',
    [14, 18],
    (p, f) => {
      rocket(p, f, 2);
    },
    { n: 3, frameMs: 90, tier: 'epic', back: (p, f) => rocket(p, f, 0) },
  ),
  shoe(
    'chickenfeet',
    'Hühnerfüße',
    'Chicken feet',
    [15, 9],
    (p) => {
      p.r(8, 0, 3, 6, '#ff9a1e');
      p.r(8, 2, 3, 1, '#d8741a');
      p.r(2, 5, 10, 2, '#ff9a1e');
      p.r(0, 7, 5, 2, '#ff9a1e');
      p.r(6, 6, 4, 3, '#ff9a1e');
      p.r(11, 6, 4, 2, '#ff9a1e');
      p.p(0, 8, '#fff0d8');
      p.p(6, 8, '#fff0d8');
      p.p(14, 7, '#fff0d8');
    },
    {
      pivot: [5, 9],
      back: (p) => {
        p.r(8, 0, 3, 7, '#ff9a1e');
        p.r(8, 2, 3, 1, '#d8741a');
        p.r(7, 6, 5, 3, '#ff9a1e');
        p.p(9, 8, '#fff0d8');
        p.r(4, 7, 3, 1, '#d8741a');
        p.r(12, 7, 3, 1, '#d8741a');
      },
    },
  ),
  shoe(
    'plastercast',
    'Gipsfuß mit Unterschriften',
    'Plaster cast with signatures',
    [13, 15],
    (p) => {
      p.r(3, 0, 9, 13, '#f4f4f8');
      p.r(1, 9, 11, 5, '#f4f4f8');
      p.r(0, 10, 2, 3, SKIN);
      p.r(3, 0, 9, 1, '#c8c8d4');
      p.r(1, 14, 11, 1, '#a8a8b8');
      p.line(4, 3, 9, 4, '#3a6ad0');
      p.line(5, 6, 8, 5, '#e0303a');
      p.r(4, 8, 5, 1, '#2eaa4a');
      p.p(10, 7, '#e0303a');
      p.p(9, 10, '#8a3ac8');
      p.p(10, 11, '#8a3ac8');
    },
    {
      back: (p) => {
        p.r(3, 0, 9, 14, '#f4f4f8');
        p.r(3, 0, 9, 1, '#c8c8d4');
        p.r(3, 14, 9, 1, '#a8a8b8');
        p.line(4, 4, 10, 3, '#8a3ac8');
        p.r(5, 8, 5, 1, '#3a6ad0');
      },
    },
  ),
  shoe(
    'concrete',
    'Betonschuhe (Gruß vom Paten)',
    'Concrete shoes (regards, the Don)',
    [16, 10],
    (p) => {
      concrete(p, 0, 15);
    },
    { pivot: [5, 10], back: (p) => concrete(p, 2, 13) },
  ),
  shoe(
    'mopslippers',
    'Wischmopp-Schlappen (Putzplan!)',
    'Mop slippers (your turn to clean)',
    [16, 9],
    (p) => {
      p.r(5, 1, 9, 5, '#ff6ab8');
      p.r(2, 3, 12, 3, '#ff6ab8');
      p.r(4, 2, 2, 1, '#ffb0d8');
      fringes(p, 0, 16);
    },
    {
      pivot: [5, 9],
      back: (p) => {
        p.r(5, 1, 8, 5, '#ff6ab8');
        fringes(p, 3, 12);
      },
    },
  ),
];

/** A boot with a flame under it, the toe `toe` pixels long. */
function rocket(p: Pic, f: number, toe: number) {
  p.r(3, 0, 8, 10, '#d8dce8');
  p.r(3 - toe, 7, 8 + toe, 4, '#d8dce8');
  p.r(3, 0, 8, 2, '#e0303a');
  p.r(3 - toe, 9, 8 + toe, 1, '#e0303a');
  p.r(4, 11, 6, 2, '#5a6074');
  const h = [5, 3, 4][f];
  for (let i = 0; i < h; i++)
    p.r(
      5 + (i >> 1),
      13 + i,
      Math.max(1, 4 - (i >> 1) * 2),
      1,
      ['#fff4b0', '#ffb42a', '#ff8a1e', '#ff5a1e', '#ff5a1e'][i],
    );
}
function concrete(p: Pic, x: number, w: number) {
  p.r(x, 2, w, 8, '#9a9aa4');
  p.r(x, 2, w, 1, '#c4c4cc');
  p.r(x, 9, w, 1, '#6a6a74');
  for (let y = 3; y < 9; y++)
    for (let i = x; i < x + w; i++)
      if (noise(i, y) < 0.16) p.p(i, y, noise(y, i) < 0.5 ? '#7e7e8a' : '#b4b4be');
}
function fringes(p: Pic, x: number, w: number) {
  for (let i = 0; i < w; i++)
    p.r(x + i, 5 + (i % 2), 1, 4 - (i % 2 ? 1 : 0), i % 3 ? '#f4f0e8' : '#c0bab0');
}
