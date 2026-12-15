// Kachelcode – a QR code app and code builder. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

const CODE = [
  'kkkkk.k.kkkkk',
  'k...k.kk.k...k'.slice(0, 13),
  'k.k.k..k.k.k.k'.slice(0, 13),
  'k...k.k..k...k'.slice(0, 13),
  'kkkkk.k.kkkkk',
  '......kk.....',
  'k.kk.k..k.kk.',
  '.k..kk.k..k.k',
  'kk.k..kk.k.kk',
  '......k..k...',
  'kkkkk..kk.k.k',
  'k...k.k..kk..',
  'kkkkk.kk.k.kk',
];

/** The code on a white tile, top left at (x, y), 17 × 17. */
function tile(k: Kit, x: number, y: number) {
  k.layer((l) => l.rect(x, y, 17, 17, 'w'));
  k.paste(x + 2, y + 2, CODE);
}

/** A phone, top left at (x, y), 20 × 34, screen colour `screen`. */
function phone(k: Kit, x: number, y: number, screen: string) {
  k.layer((l) => {
    l.rect(x, y, 20, 34, 'D');
    l.rect(x + 2, y + 4, 16, 24, screen);
    l.rect(x + 8, y + 2, 4, 1, 'M');
    l.disk(x + 10, y + 31, 1.4, 'M');
  });
}

const sprites: Sprites = {
  /** The product: one big code on a cyan card. */
  code: (kit) => {
    const k = kit(40, 40);
    k.layer((l) => {
      l.rect(3, 3, 34, 34, 'c');
      l.rect(3, 34, 34, 3, 'C');
      l.rect(34, 3, 3, 34, 'C');
    });
    k.layer((l) => l.rect(7, 7, 26, 26, 'w'));
    for (let j = 0; j < 13; j++)
      for (let i = 0; i < 13; i++) if (CODE[j][i] === 'k') k.rect(7 + i * 2, 7 + j * 2, 2, 2, 'k');
    return k.g;
  },

  /** The problem: a poster with a long web address nobody types. */
  plakat: (kit) => {
    const k = kit(40, 46);
    k.layer((l) => {
      l.rect(4, 3, 32, 36, 'y');
      l.rect(4, 36, 32, 3, 'Y');
    });
    k.layer((l) => l.disk(20, 14, 7, 'p', 'P'));
    k.rect(8, 25, 24, 2, 'd');
    k.rect(8, 29, 24, 1, 'k');
    k.paste(8, 31, ['k.k.k.kk.k.k.k.kk.k.k.kk', 'kk.kk.k.kk.kk.k.k.kk.k.k']);
    k.layer((l) => {
      l.rect(18, 39, 4, 6, 'N');
    });
    return k.g;
  },

  /** A phone pointed at a code. */
  handy: (kit) => {
    const k = kit(44, 40);
    tile(k, 3, 20);
    phone(k, 21, 3, 'b');
    k.rect(25, 9, 12, 12, 'w');
    k.paste(
      26,
      10,
      [
        'kkk.k.kkk',
        'k.k..kk.k',
        'kkk.k.kkk',
        '....kk...',
        'k.kk..k.k',
        '.k..kk.k.',
        'kkk.k..kk',
        'k.k.kkk..',
        'kkk..k.kk',
      ].map((r) => r + '.'),
    );
    k.rect(25, 24, 12, 2, 'g');
    return k.g;
  },

  /** The destination: a web page that opens at once. */
  ziel: (kit) => {
    const k = kit(44, 36);
    k.layer((l) => {
      l.rect(3, 4, 38, 28, 'w');
      l.rect(3, 4, 38, 6, 'u');
      l.rect(3, 29, 38, 3, 'm');
    });
    k.put(6, 6, 'r');
    k.put(9, 6, 'y');
    k.put(12, 6, 'g');
    k.rect(16, 6, 22, 2, 'w');
    k.rect(7, 13, 14, 12, 'c');
    k.rect(7, 22, 14, 3, 'g');
    k.rect(24, 13, 13, 2, 'd');
    k.rect(24, 17, 13, 1, 'M');
    k.rect(24, 20, 10, 1, 'M');
    k.rect(24, 23, 8, 3, 'p');
    return k.g;
  },
};

export default sprites;
