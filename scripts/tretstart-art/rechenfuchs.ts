// Rechenfuchs – a maths app that shows every step. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';
import { coin } from './_parts.ts';

/** A phone, top left at (x, y), 26 × 44, with a light screen. */
function phone(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x, y, 26, 44, 'D');
    l.rect(x + 2, y + 5, 22, 33, 'w');
    l.rect(x + 9, y + 2, 8, 1, 'M');
    l.disk(x + 13, y + 41, 1.5, 'M');
  });
}

/** Tiny glyphs 3 × 5 for a sum on the screen. */
const G: Record<string, string[]> = {
  x: ['...', 'k.k', '.k.', 'k.k', '...'],
  '2': ['kk.', '..k', '.k.', 'k..', 'kkk'],
  '+': ['...', '.k.', 'kkk', '.k.', '...'],
  '=': ['...', 'kkk', '...', 'kkk', '...'],
  '8': ['.k.', 'k.k', '.k.', 'k.k', '.k.'],
  '4': ['k.k', 'k.k', 'kkk', '..k', '..k'],
  '?': ['kk.', '..k', '.k.', '...', '.k.'],
};
function text(k: Kit, x: number, y: number, s: string, c = 'd') {
  [...s].forEach((ch, i) =>
    k.paste(
      x + i * 4,
      y,
      G[ch].map((r) => r.replaceAll('k', c)),
    ),
  );
}

const sprites: Sprites = {
  /** The app: a sum, then the steps folded open with ticks. */
  app: (kit) => {
    const k = kit(32, 50);
    phone(k, 3, 3);
    k.rect(5, 8, 22, 5, 'o');
    text(k, 8, 8, '2x=8', 'w');
    for (const [y, c] of [
      [16, 'g'],
      [23, 'g'],
      [30, 'c'],
    ] as const) {
      k.rect(7, y, 14, 4, 'm');
      k.rect(22, y, 3, 4, c);
    }
    text(k, 8, 30, 'x=4');
    return k.g;
  },

  /** The problem: a crumpled homework page with a big question mark. */
  frust: (kit) => {
    const k = kit(44, 40);
    k.layer((l) => {
      l.rect(5, 4, 30, 33, 'w');
      l.rect(31, 4, 4, 33, 'm');
      for (let y = 10; y < 35; y += 5) l.rect(8, y, 22, 1, 'l');
      l.rect(9, 9, 1, 26, 'p');
    });
    text(k, 11, 12, '2x+4=8');
    k.layer((l) => {
      l.disk(30, 25, 9, 'r', 'R');
    });
    k.paste(27, 20, ['www.', '...w', '..w.', '.w..', '....', '.w..']);
    return k.g;
  },

  /** Step two: three stacked solution steps, ticked off. */
  steps: (kit) => {
    const k = kit(40, 36);
    [0, 1, 2].forEach((i) =>
      k.layer((l) => {
        l.rect(3 + i * 4, 3 + i * 10, 28, 8, 'w');
        l.rect(26 + i * 4, 3 + i * 10, 5, 8, i === 2 ? 'g' : 'c');
        l.rect(6 + i * 4, 6 + i * 10, 14, 2, 'm');
      }),
    );
    k.paste(34, 24, ['...w', '..w.', 'w.w.', '.w..']);
    return k.g;
  },

  /** Step three: a function graph on grid paper. */
  graph: (kit) => {
    const k = kit(40, 34);
    k.layer((l) => {
      l.rect(3, 3, 34, 28, 'w');
      for (let x = 7; x < 37; x += 5) l.rect(x, 3, 1, 28, 'l');
      for (let y = 7; y < 31; y += 5) l.rect(3, y, 34, 1, 'l');
      l.rect(3, 22, 34, 1, 'd');
      l.rect(12, 3, 1, 28, 'd');
    });
    for (let x = 4; x < 36; x++) {
      const t = (x - 20) / 7;
      const y = Math.round(26 - (8 - t * t * 2.2) * 2.2);
      if (y > 3 && y < 30) k.rect(x, y, 1, 2, 'p');
    }
    return k.g;
  },

  /** The reveal: the phone with a SOLD tag and coins. */
  sold: (kit) => {
    const k = kit(52, 50);
    phone(k, 3, 3);
    k.rect(5, 8, 22, 5, 'o');
    text(k, 8, 8, '2x=8', 'w');
    k.layer((l) => {
      l.rect(22, 18, 24, 12, 'g');
      l.rect(22, 27, 24, 3, 'G');
      l.disk(25, 24, 1.3, 'w');
    });
    k.paste(32, 20, ['..www', '.w...', 'wwww.', '.w...', 'wwww.', '.w...', '..www']);
    coin(k, 38, 38, 5);
    coin(k, 46, 43, 4);
    return k.g;
  },
};

export default sprites;
