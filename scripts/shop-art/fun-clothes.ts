// Funny outfits and trousers, for everybody. x = 0 … 23 are the columns of the body.
import { INK, SKIN, heart, noise, ramp, text, tint, type ItemArt, type Pic } from './kit.ts';
import { neckline, outfit, pants, round, tile, vneck } from './clothes.ts';

const GOLD = '#ffd23f';

/** A body in one colour with darker sides and hem. */
const plain = (p: Pic, c: string, rows = 28) => {
  p.r(0, 0, 24, rows, c);
  p.r(0, 2, 1, rows - 2, tint(c, -0.25));
  p.r(23, 2, 1, rows - 2, tint(c, -0.25));
  p.r(0, rows - 1, 24, 1, tint(c, -0.3));
};
/** The ribs and the spine of a skeleton. */
const ribs = (p: Pic, breastbone: boolean) => {
  p.r(11, 3, 2, 22, '#f0f0e8');
  for (let i = 0; i < 5; i++) {
    const w = [8, 9, 9, 8, 6][i];
    const y = 6 + i * 3;
    p.r(11 - w, y, w, 1, '#f0f0e8');
    p.r(13, y, w, 1, '#f0f0e8');
    p.p(11 - w, y + 1, '#f0f0e8');
    p.p(12 + w, y + 1, '#f0f0e8');
  }
  if (breastbone) p.r(10, 5, 4, 11, '#f0f0e8');
  p.r(6, 23, 12, 2, '#f0f0e8');
  p.r(5, 21, 3, 3, '#f0f0e8');
  p.r(16, 21, 3, 3, '#f0f0e8');
};
const BANDAGE = ['#f0e8d0', '#f0e8d0', '#c8bc98', '#e4dabc'];

export const FUN_OUTFITS: ItemArt[] = [
  outfit('hivis', 'Warnweste (kommt überall rein)', 'Hi-vis vest (gets in anywhere)', {
    limb: { sleeve: '#3a4a6a' },
    base: (p) => {
      plain(p, '#d8f020');
      for (const y of [13, 20]) {
        p.r(0, y, 24, 3, '#e8ecf4');
        p.r(0, y + 1, 24, 1, '#b4bccc');
      }
      p.r(4, 0, 3, 13, '#e8ecf4');
      p.r(17, 0, 3, 13, '#e8ecf4');
    },
    front: (p) => {
      p.r(9, 0, 6, 5, '#3a4a6a');
      p.r(10, 5, 4, 2, '#3a4a6a');
      p.r(11, 7, 2, 21, '#8a9a10');
    },
    back: (p) => text(p, 5, 6, 'CHEF', INK),
  }),
  outfit('cardboard', 'Umzugskarton (Kostüm, Low Budget)', 'Moving box (low-budget costume)', {
    wrap: 4,
    limb: {},
    base: (p) => {
      p.r(-4, 2, 32, 25, '#c89a62');
      p.r(-4, 2, 32, 2, '#e0b882');
      p.r(-4, 26, 32, 1, '#8a6236');
      p.r(9, 2, 6, 4, '#e8dcb8');
      for (let y = 6; y < 25; y += 5) p.r(-3, y, 30, 1, '#bc8e56');
    },
    front: (p) => {
      text(p, -1, 9, 'KOSTUM', INK);
      p.p(15, 7, INK);
      p.p(17, 7, INK);
      // this side up
      for (const x of [2, 17]) {
        p.r(x + 2, 17, 1, 7, '#8a4a2a');
        p.r(x + 1, 18, 3, 1, '#8a4a2a');
        p.r(x, 19, 5, 1, '#8a4a2a');
      }
    },
    back: (p) => {
      text(p, 3, 10, 'BAD?', INK);
      p.r(3, 18, 8, 6, '#ffffff');
      p.r(4, 19, 6, 1, '#d8283a');
      for (const x of [4, 6, 7, 9]) p.r(x, 21, 1, 2, INK);
    },
  }),
  outfit('skeleton', 'Skelett (Montagmorgen)', 'Skeleton (Monday morning)', {
    limb: { sleeve: '#1e1a28', hand: '#f0f0e8' },
    base: (p) => plain(p, '#1e1a28'),
    front: (p) => ribs(p, true),
    back: (p) => ribs(p, false),
  }),
  outfit('kebab', 'Döner mit allem', 'Kebab with everything', {
    wrap: 3,
    limb: { sleeve: '#a8642e' },
    base: (p) => {
      p.r(-3, 8, 30, 20, '#e8b86a');
      p.r(-2, 26, 28, 2, '#c8904a');
      for (let y = 9; y < 26; y++)
        for (let x = -3; x < 27; x++) if (noise(x, y) < 0.08) p.p(x, y, '#b87a3a');
      // what looks out on top
      for (let x = -3; x < 27; x++) {
        const k = Math.abs(x + 30) % 10;
        const c = k < 3 ? '#6ac84a' : k < 5 ? '#e03a2e' : k < 8 ? '#8a4a24' : '#a8d8f0';
        const up = Math.round(noise(Math.floor(x / 2), 3) * 3);
        p.r(x, 2 + up, 1, 6 - up, c);
        if (x % 2) p.p(x, 3 + up, tint(c, 0.3));
      }
      for (const x of [2, 9, 17]) {
        p.r(x, 7, 4, 2, '#fff8ec');
        p.r(x + 1, 9, 2, 2 + (x % 3), '#fff8ec');
      }
    },
    front: (p) => {
      p.r(-3, 17, 30, 11, '#f4f0e8');
      for (let x = -3; x < 27; x += 2) p.p(x, 17, '#e8b86a');
      p.r(-3, 25, 30, 1, '#e03a2e');
      text(p, 3, 19, 'LECKA', '#e03a2e');
    },
    back: (p) => {
      p.r(-3, 17, 30, 11, '#f4f0e8');
      p.r(-3, 25, 30, 1, '#e03a2e');
    },
  }),
  outfit('dino', 'Dino-Onesie', 'Dino onesie', {
    limb: { sleeve: '#4ab86a', hand: '#4ab86a', legs: '#4ab86a' },
    meta: { tier: 'rare' },
    base: (p) => {
      plain(p, '#4ab86a');
      for (let y = 3; y < 27; y++)
        for (let x = 1; x < 23; x++) if (noise(x >> 1, y >> 1) < 0.07) p.p(x, y, '#2e8a4a');
    },
    front: (p) => {
      p.ell(12, 16, 8, 11, '#d8f0a8');
      for (let y = 8; y < 26; y += 4) p.r(6, y, 12, 1, '#b4d480');
      p.r(11, 0, 2, 6, '#2e8a4a');
    },
    back: (p) => {
      for (let i = 0; i < 4; i++)
        for (let j = 0; j < 5; j++)
          p.r(
            12 - Math.ceil((5 - j) / 1.6),
            6 + i * 6 - j,
            2 * Math.ceil((5 - j) / 1.6),
            1,
            '#ff9a3a',
          );
      p.r(11, 1, 2, 27, '#e87a1e');
    },
  }),
  outfit('sundayleague', 'Kreisliga-Legende', 'Sunday league legend', {
    limb: { sleeve: '#e0303a' },
    base: (p) => {
      plain(p, '#e0303a');
      for (let x = 3; x < 24; x += 6) p.r(x, 0, 3, 27, '#ffffff');
      for (let x = 2; x < 9; x += 2) p.p(x, 26, '#6a8a3a');
      p.r(14, 24, 5, 3, '#8a6a3a');
    },
    front: (p) => {
      neckline(p, vneck(4, 4));
      p.r(3, 10, 18, 7, '#1e4a9a');
      text(p, 5, 11, 'BIER', '#ffffff');
      p.ell(18, 6, 2.4, 2.6, GOLD);
    },
    back: (p) => {
      p.r(5, 6, 14, 13, '#e0303a');
      for (const [x, w] of [
        [6, 3],
        [12, 6],
      ])
        p.r(x, 7, w, 11, '#ffffff');
      p.r(14, 9, 2, 7, '#e0303a');
      p.r(5, 8, 1, 2, '#ffffff');
    },
  }),
  outfit('bubbletea', 'Bubble Tea (100 % Zucker)', 'Bubble tea (100 % sugar)', {
    wrap: 2,
    limb: { sleeve: '#f0d8c0' },
    meta: { tier: 'rare' },
    base: (p) => {
      for (let y = 3; y < 28; y++) {
        const f = y < 8 ? 2 : y < 18 ? 1 : 0;
        p.r(-f, y, 24 + 2 * f, 1, ramp(['#ffd8e8', '#f0b8a0', '#d89a78', '#c08058'], (y - 3) / 25));
      }
      p.r(-2, 3, 28, 2, '#ffffff');
      p.r(-2, 5, 28, 1, '#c8d8e8');
      p.r(2, 7, 1, 18, '#ffffff');
      for (const [x, y] of [
        [3, 24],
        [8, 25],
        [13, 24],
        [18, 25],
        [21, 22],
        [6, 20],
        [11, 20],
        [16, 20],
      ]) {
        p.ell(x, y, 2, 2, '#3a1e1a');
        p.p(x - 1, y - 1, '#a87a6a');
      }
      p.r(15, 0, 4, 3, '#ff5a9a');
    },
    front: (p) => {
      p.r(7, 12, 2, 2, INK);
      p.r(15, 12, 2, 2, INK);
      p.r(10, 14, 4, 1, INK);
      p.r(5, 14, 2, 1, '#ff8aa8');
      p.r(17, 14, 2, 1, '#ff8aa8');
    },
  }),
  outfit('lifeguard', 'Bademeister (pfeift dich an)', 'Pool attendant (whistles at you)', {
    limb: { sleeve: SKIN, hand: SKIN },
    base: (p) => {
      plain(p, '#ffffff');
      p.r(0, 0, 3, 9, SKIN);
      p.r(21, 0, 3, 9, SKIN);
      p.r(0, 24, 24, 4, '#e0303a');
    },
    front: (p) => {
      neckline(p, round(5, 6));
      p.line(7, 2, 11, 12, '#ff8a1e');
      p.line(16, 2, 12, 12, '#ff8a1e');
      p.r(10, 12, 5, 3, '#c8d0dc');
      p.r(13, 11, 2, 1, '#c8d0dc');
      p.p(11, 13, INK);
      text(p, 7, 17, 'SOS', '#e0303a');
    },
    back: (p) => {
      neckline(p, round(3, 6));
      text(p, 7, 12, 'SOS', '#e0303a');
    },
  }),
  outfit('bwljustus', 'BWL-Justus', 'Business school Justus', {
    limb: { sleeve: '#a8d0f8' },
    base: (p) => {
      plain(p, '#a8d0f8');
      p.r(0, 25, 24, 2, '#8a5a30');
    },
    front: (p) => {
      neckline(p, vneck(4, 4));
      p.r(6, 0, 3, 3, '#ffffff');
      p.r(15, 0, 3, 3, '#ffffff');
      p.r(11, 6, 2, 19, '#8ab8e8');
      for (const y of [8, 13, 18]) p.p(12, y, '#ffffff');
      p.r(16, 11, 3, 2, '#1e4a9a');
      p.r(10, 25, 4, 2, GOLD);
      // the jumper over the shoulders, its sleeves in a knot
      p.r(0, 0, 5, 4, '#e8788a');
      p.r(19, 0, 5, 4, '#e8788a');
      p.line(3, 3, 10, 7, '#e8788a', 3);
      p.line(18, 3, 11, 7, '#e8788a', 3);
      p.r(10, 7, 4, 4, '#c85a6e');
      p.r(8, 10, 3, 6, '#e8788a');
      p.r(13, 10, 3, 6, '#e8788a');
    },
    back: (p) => {
      p.r(0, 0, 24, 5, '#e8788a');
      p.r(2, 5, 20, 9, '#e8788a');
      p.r(2, 13, 20, 1, '#c85a6e');
      p.r(9, 0, 6, 1, '#c85a6e');
    },
  }),
  outfit('puffer', 'Daunenjacke Modell Reifenmann', 'Puffer jacket, tyre man edition', {
    wrap: 4,
    limb: { sleeve: '#f0a01e', radius: 2 },
    base: (p) => {
      for (let y = 0; y < 28; y++) {
        const k = y % 7;
        const f = [2, 3, 4, 4, 4, 3, 2][k];
        p.r(
          -f,
          y,
          24 + 2 * f,
          1,
          ['#ffd070', '#ffb83a', '#f0a01e', '#f0a01e', '#f0a01e', '#d8861a', '#a86010'][k],
        );
      }
      p.r(4, 0, 16, 3, '#ffb83a');
      p.r(4, 2, 16, 1, '#a86010');
    },
    front: (p) => {
      p.r(11, 0, 2, 28, '#3a2e2a');
      p.r(12, 0, 1, 28, '#8a8a98');
    },
  }),
  outfit('binbag', 'Müllsack-Couture', 'Bin bag couture', {
    skirt: 5,
    wrap: 2,
    limb: {},
    base: (p) => {
      for (let y = 0; y < 33; y++) {
        const f = y < 4 ? 0 : Math.min(2, 1 + Math.floor(y / 14));
        for (let x = -f; x < 24 + f; x++) {
          const k = (x * 2 + Math.round(Math.sin(y / 3 + x) * 2) + 90) % 11;
          if (y < 31 || (x + 60) % 4 < 2)
            p.p(x, y, k === 0 ? '#6a6a80' : k < 3 ? '#34343f' : '#1e1e26');
        }
      }
    },
    front: (p) => {
      neckline(p, round(3, 6));
      p.r(0, 15, 24, 2, GOLD);
      p.r(8, 14, 3, 4, GOLD);
      p.r(13, 14, 3, 4, GOLD);
      p.r(11, 15, 2, 2, '#c8901a');
      p.r(10, 18, 2, 5, GOLD);
      p.r(13, 18, 1, 4, GOLD);
    },
    back: (p) => p.r(0, 15, 24, 2, GOLD),
  }),
  outfit('bubblewrap', 'Luftpolsterfolie (bitte ploppen)', 'Bubble wrap (please pop)', {
    wrap: 1,
    limb: { sleeve: '#c0e0f4' },
    base: (p) => {
      p.r(-1, 0, 26, 28, '#a8d0ec');
      for (let y = 0; y < 28; y += 4)
        for (let x = -1; x < 25; x += 4) {
          const at = x + ((y / 4) % 2) * 2;
          const flat = noise(x, y) < 0.16;
          p.r(at, y, 3, 3, flat ? '#94bcd8' : '#d8f0ff');
          if (!flat) p.p(at, y, '#ffffff');
          p.p(at + 2, y + 2, '#7aa8c8');
        }
      p.r(-1, 14, 26, 2, '#d8b878');
    },
  }),
  outfit('mummy', 'Mumie (dreilagig, extraweich)', 'Mummy (three-ply, extra soft)', {
    limb: { sleeve: '#e4dabc', hand: '#f0e8d0', legs: '#e4dabc' },
    base: (p) => {
      for (let y = 0; y < 28; y++)
        for (let x = 0; x < 24; x++)
          p.p(x, y, BANDAGE[(y + Math.round(Math.sin(x / 5) * 1.6) + 40) % 4]);
    },
    front: (p) => {
      p.r(5, 9, 5, 2, INK);
      p.r(6, 9, 2, 2, '#ffe83a');
      p.line(17, 20, 22, 27, '#f0e8d0', 2);
      p.r(14, 17, 6, 2, '#5a4a3a');
    },
    back: (p) => p.r(4, 14, 7, 2, '#5a4a3a'),
  }),
  outfit('rgbhoodie', 'RGB-Hoodie (+20 FPS)', 'RGB hoodie (+20 fps)', {
    n: 6,
    limb: { sleeve: '#24242f' },
    meta: { tier: 'epic', frameMs: 140 },
    base: (p, f) => {
      plain(p, '#24242f');
      const c = ['#ff3a4a', '#ff9a2a', '#f8f03a', '#3ae05a', '#3aa8ff', '#b45aff'];
      for (let x = 0; x < 24; x++) {
        p.p(x, 24, c[(Math.floor(x / 4) + f) % 6]);
        p.p(x, 3, c[(Math.floor(x / 4) + 6 - f) % 6]);
      }
      for (let y = 4; y < 24; y++) {
        p.p(2, y, c[(Math.floor(y / 4) + f) % 6]);
        p.p(21, y, c[(Math.floor(y / 4) + f) % 6]);
      }
    },
    front: (p, f) => {
      const c = ['#ff3a4a', '#ff9a2a', '#f8f03a', '#3ae05a', '#3aa8ff', '#b45aff'][f];
      p.r(9, 0, 1, 7, '#c8c8d8');
      p.r(14, 0, 1, 7, '#c8c8d8');
      text(p, 9, 10, 'GG', c);
      p.r(6, 18, 12, 5, '#34343f');
    },
    back: (p, f) => {
      const c = ['#ff3a4a', '#ff9a2a', '#f8f03a', '#3ae05a', '#3aa8ff', '#b45aff'][f];
      p.r(6, 0, 12, 7, '#34343f');
      text(p, 7, 12, 'AFK', c);
    },
  }),
];

export const FUN_PANTS: ItemArt[] = [
  pants(
    'rippedjeans',
    'Zerrissene Jeans (Löcher kosten extra)',
    'Ripped jeans (holes cost extra)',
    {
      limb: { legs: '#4a76c0' },
      pattern: tile(
        [
          '........',
          '.wssssw.',
          '..ssss..',
          '.wssssw.',
          '........',
          '....d...',
          '........',
          '..wssw..',
          '........',
        ],
        { s: SKIN, w: '#d8e8ff', d: '#365a98' },
      ),
      base: (p) => {
        plain(p, '#4a76c0', 8);
        p.r(0, 0, 24, 2, '#365a98');
      },
      front: (p) => {
        p.r(11, 0, 2, 2, GOLD);
        p.r(12, 2, 1, 6, '#365a98');
        p.r(16, 4, 5, 2, SKIN);
        p.r(15, 4, 1, 1, '#d8e8ff');
      },
      back: (p) => {
        p.r(3, 3, 6, 5, '#5a8ad8');
        p.r(15, 3, 6, 5, '#5a8ad8');
        p.r(17, 5, 3, 2, '#e8e0f0');
      },
    },
  ),
  pants('pyjama', 'Videocall-Schlafanzughose', 'Video call pyjama bottoms', {
    limb: { legs: '#c83a4a' },
    pattern: tile(['d.d.ww', '.d.dww', 'd.d.ww', '.d.dww', 'kkkk.k', 'kkkkk.'], {
      d: '#a82a3a',
      w: '#f0c8c8',
      k: '#5a1a2a',
    }),
    base: (p) => {
      for (let y = 0; y < 8; y++)
        for (let x = 0; x < 24; x++)
          p.p(
            x,
            y,
            x % 6 > 3 ? '#f0c8c8' : y % 6 > 3 ? '#5a1a2a' : (x + y) % 2 ? '#c83a4a' : '#a82a3a',
          );
      p.r(0, 0, 24, 2, '#f8f0e8');
    },
    front: (p) => {
      p.r(10, 2, 1, 5, '#f8f0e8');
      p.r(13, 2, 1, 4, '#f8f0e8');
    },
  }),
  pants('cargo', 'Cargohose (37 Taschen, alle leer)', 'Cargo trousers (37 pockets, all empty)', {
    limb: { legs: '#8a8a54' },
    pattern: tile(
      ['........', '.pppppp.', '.pddddp.', '.pppppp.', '.pppppp.', '.dddddd.', '........'],
      { p: '#a0a068', d: '#5e5e34' },
    ),
    base: (p) => {
      plain(p, '#8a8a54', 8);
      p.r(0, 0, 24, 2, '#5e5e34');
      for (const x of [1, 17]) {
        p.r(x, 3, 6, 5, '#a0a068');
        p.r(x, 4, 6, 1, '#5e5e34');
      }
    },
    front: (p) => p.r(11, 0, 2, 2, '#c8c8d8'),
  }),
  pants('mirrorball', 'Discokugel-Hose', 'Mirrorball trousers', {
    limb: { legs: '#a8b0c8' },
    meta: { tier: 'rare' },
    pattern: tile(
      [
        'aab.wwb.',
        'aab.wwb.',
        'bbb.bbb.',
        '........',
        'ppb.aab.',
        'ppb.aab.',
        'bbb.bbb.',
        '........',
      ],
      { a: '#d0d8ec', b: '#8a94b0', w: '#ffffff', p: '#ff9ae0' },
    ),
    base: (p) => {
      p.r(0, 0, 24, 8, '#6a7390');
      const c = ['#d0d8ec', '#ffffff', '#a8b0c8', '#ff9ae0', '#8ae8ff', '#c0c8dc'];
      for (let y = 2; y < 8; y += 3)
        for (let x = 0; x < 24; x += 3) p.r(x, y, 2, 2, c[Math.floor(noise(x, y) * 6)]);
      p.r(0, 0, 24, 1, '#ffffff');
    },
  }),
  pants('censored', 'Aus rechtlichen Gründen verpixelt', 'Pixelated for legal reasons', {
    limb: { legs: SKIN },
    meta: { tier: 'rare' },
    base: (p) => {
      const c = ['#f0c0a0', '#d89a78', '#e8b090', '#c88a68', '#f8d0b0', '#b87a5a'];
      for (let y = 0; y < 8; y += 4)
        for (let x = 0; x < 24; x += 4) p.r(x, y, 4, 4, c[Math.floor(noise(x + 3, y + 5) * 6)]);
    },
  }),
  pants('barrel', 'Pleitefass', 'Bankruptcy barrel', {
    skirt: 13,
    wrap: 5,
    limb: { legs: SKIN },
    meta: { tier: 'rare' },
    base: (p) => {
      for (let y = 0; y < 21; y++) {
        const f = Math.round(3 + 2 * Math.sin((y / 20) * Math.PI));
        for (let x = -f; x < 24 + f; x++) {
          const hoop = (y > 2 && y < 5) || (y > 15 && y < 18);
          const plank = (x + 60) % 5 === 0;
          p.p(x, y, hoop ? (y % 2 ? '#8a8a9a' : '#b4b4c4') : plank ? '#6a4220' : '#b87c40');
        }
      }
      p.r(-3, 0, 30, 1, '#d8a060');
    },
    front: (p) => text(p, 9, 8, '0€', '#3a1e0a'),
  }),
  pants('flamingo', 'Flamingo-Schwimmreifen', 'Flamingo pool float', {
    skirt: 1,
    rise: 14,
    wrap: 8,
    limb: { legs: SKIN },
    meta: { tier: 'epic' },
    base: (p) => {
      for (let y = 0; y < 9; y++) {
        const f = [4, 6, 7, 8, 8, 8, 7, 6, 4][y];
        p.r(-f, y, 24 + 2 * f, 1, y < 2 ? '#ffb0d4' : y > 6 ? '#d84a90' : '#ff7ab8');
      }
      p.r(-4, 2, 8, 1, '#ffffff');
    },
    front: (p) => {
      // the neck up over the belly
      p.r(10, -10, 4, 14, '#ff7ab8');
      p.r(10, -10, 1, 14, '#ffb0d4');
      p.ell(12, -10, 4.6, 4, '#ff7ab8');
      p.r(8, -11, 2, 2, INK);
      p.r(14, -11, 2, 2, INK);
      p.r(10, -9, 4, 2, '#fff0f4');
      p.r(10, -7, 4, 2, INK);
    },
    back: (p) => {
      for (const [x, y] of [
        [8, 2],
        [12, 1],
        [15, 2],
      ])
        p.r(x, y, 2, 5, '#ffd0e6');
    },
  }),
  pants('pineapple', 'Ananas-Badeshorts', 'Pineapple swim shorts', {
    limb: { legs: '#3ac8d8', shorts: 8 },
    pattern: tile(
      [
        '..g.....',
        '.ggg....',
        '..y...g.',
        '.yyy.ggg',
        '.yoy..y.',
        '.yyy.yyy',
        '.....yoy',
        '.....yyy',
      ],
      { g: '#2e8a3a', y: '#ffd23f', o: '#d8861a' },
    ),
    base: (p) => {
      plain(p, '#3ac8d8', 8);
      for (const [x, y] of [
        [3, 3],
        [10, 4],
        [18, 3],
      ]) {
        p.r(x, y + 2, 3, 3, GOLD);
        p.p(x + 1, y + 3, '#d8861a');
        p.r(x, y + 1, 3, 1, '#2e8a3a');
        p.p(x + 1, y, '#2e8a3a');
      }
      p.r(0, 0, 24, 2, '#ffffff');
    },
    front: (p) => {
      p.r(10, 1, 1, 4, '#ff5a7a');
      p.r(13, 1, 1, 3, '#ff5a7a');
    },
  }),
  pants('heartboxers', 'Boxershorts (Hose vergessen)', 'Boxer shorts (forgot my trousers)', {
    limb: { legs: '#ffffff', shorts: 6 },
    pattern: tile(['r.r.....', 'rrr.....', '.r..r.r.', '....rrr.', '.....r..', '........'], {
      r: '#ff3a5a',
    }),
    base: (p) => {
      plain(p, '#ffffff', 8);
      for (const x of [3, 10, 18]) heart(p, x, x === 10 ? 6 : 5, '#ff3a5a');
      p.r(0, 0, 24, 2, '#ff3a5a');
    },
    front: (p) => p.r(13, 3, 1, 4, '#c8c8d8'),
  }),
  pants('cow', 'Kuhflecken-Hose', 'Cow print trousers', {
    limb: { legs: '#fff8f0' },
    pattern: tile(
      [
        '.kkk......',
        'kkkkk.....',
        'kkkkk...kk',
        '.kkk....kk',
        '......k...',
        '....kkkk..',
        '...kkkkkk.',
        '....kkkk..',
        '..........',
      ],
      { k: '#2a2430' },
    ),
    base: (p) => {
      plain(p, '#fff8f0', 8);
      p.ell(5, 4, 4, 2.6, '#2a2430');
      p.ell(19, 6, 4, 2.4, '#2a2430');
      p.r(0, 0, 24, 2, '#8a5a30');
    },
    front: (p) => {
      p.r(10, 0, 4, 2, GOLD);
      p.r(10, 5, 4, 3, '#ffb0c4');
    },
    back: (p) => {
      p.r(11, 1, 2, 5, '#fff8f0');
      p.r(10, 5, 4, 3, '#2a2430');
    },
  }),
  pants('diaper', 'Festival-Windel (Profi-Tipp)', 'Festival nappy (pro tip)', {
    wrap: 2,
    limb: { legs: SKIN },
    base: (p) => {
      for (let y = 0; y < 8; y++) {
        const f = y < 5 ? 2 : 7 - y;
        p.r(-f, y, 24 + 2 * f, 1, y > 6 ? '#c8d0dc' : '#f8f8ff');
      }
      p.r(1, 5, 4, 1, '#c8d0dc');
      p.r(19, 5, 4, 1, '#c8d0dc');
    },
    front: (p) => {
      p.r(-2, 1, 6, 3, '#8ad0ff');
      p.r(20, 1, 6, 3, '#8ad0ff');
      p.r(10, 2, 4, 3, GOLD);
      p.p(12, 3, '#c8901a');
    },
  }),
  pants('saunatowel', 'Sauna-Handtuch (hält noch)', 'Sauna towel (still holding)', {
    skirt: 9,
    wrap: 1,
    limb: { legs: SKIN },
    base: (p) => {
      p.r(-1, 0, 26, 17, '#f4f4fa');
      p.r(-1, 0, 26, 2, '#d0d4e0');
      for (let y = 3; y < 16; y++)
        for (let x = -1; x < 25; x++) if (noise(x, y) < 0.12) p.p(x, y, '#dcdfea');
      p.r(-1, 12, 26, 2, '#4a9ae0');
      for (let x = -1; x < 25; x += 2) p.p(x, 16, '#d0d4e0');
    },
    front: (p) => {
      p.r(16, 0, 5, 4, '#ffffff');
      p.line(17, 3, 14, 16, '#c0c4d4');
    },
  }),
  pants('flames', 'Flammenhose (Grillmeister)', 'Flame trousers (grill master)', {
    limb: { legs: '#24202c' },
    pattern: tile(
      [
        '........',
        '...o....',
        '...o...o',
        'o.oo..oo',
        'oooo.ooo',
        'oyooooyo',
        'yyyooyyy',
        'yyyyyyyy',
        'oooooooo',
        '.o.oo.o.',
        '........',
      ],
      { o: '#ff6a1e', y: '#ffd23f' },
    ),
    base: (p) => {
      plain(p, '#24202c', 8);
      for (let x = 0; x < 24; x++) {
        const h = 2 + Math.round((Math.sin(x * 0.9) + 1) * 1.6);
        p.r(x, 8 - h, 1, h, '#ff6a1e');
        if (h > 3) p.r(x, 7, 1, 1, GOLD);
      }
      p.r(0, 0, 24, 2, '#4a4454');
    },
    front: (p) => p.r(10, 0, 4, 2, '#e8ecf4'),
  }),
  pants('kilt', 'Kilt (Frag nicht, was drunter ist)', 'Kilt (don’t ask what’s underneath)', {
    skirt: 9,
    wrap: 2,
    limb: { legs: SKIN },
    base: (p) => {
      for (let y = 0; y < 17; y++) {
        const f = Math.round((y / 16) * 2);
        for (let x = -f; x < 24 + f; x++) {
          const [a, b] = [(x + 60) % 6, y % 6];
          const c = a === 0 || b === 5 ? '#e0303a' : a < 3 !== b < 3 ? '#1e5a4a' : '#2a3a6a';
          p.p(x, y, (x + 60) % 4 === 3 && y > 3 ? tint(c, -0.3) : c);
        }
      }
      p.r(0, 0, 24, 2, '#3a2a1e');
    },
    front: (p) => {
      p.r(10, 0, 4, 2, GOLD);
      p.r(9, 5, 6, 6, '#f0ece4');
      p.r(9, 5, 6, 2, '#8a8a98');
      for (const x of [10, 12, 14]) p.r(x, 11, 1, 3, INK);
    },
  }),
];
