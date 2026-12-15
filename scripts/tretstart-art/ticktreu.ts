// Ticktreu – simple, good-looking watches sold online. Palette: scripts/game-icons.ts.
import type { Sprites } from '../tretstart-art.ts';

const sprites: Sprites = {
  /** The watch: plain white dial, brown leather strap. */
  uhr: (kit) => {
    const k = kit(34, 56);

    k.layer((l) => {
      l.rect(10, 2, 14, 52, 'n');
      l.rect(21, 2, 3, 52, 'N');
    });
    for (const y of [44, 48]) k.rect(16, y, 2, 2, 'N');
    k.layer((l) => {
      l.disk(17, 28, 13, 'y', 'Y');
      l.rect(30, 26, 2, 4, 'Y');
    });
    k.disk(17, 28, 11, 'w');
    for (const [x, y] of [
      [16, 18],
      [16, 36],
      [7, 27],
      [25, 27],
    ])
      k.rect(x, y, 2, 2, 'D');
    k.rect(16, 21, 2, 8, 'k');
    k.rect(17, 27, 6, 2, 'k');
    return k.g;
  },

  /** A price tag: $300. */
  schild: (kit) => {
    const k = kit(50, 34);

    k.layer((l) => {
      l.rect(12, 5, 35, 24, 'r');
      l.rect(12, 26, 35, 3, 'R');
      for (let i = 0; i < 9; i++) l.rect(3 + i, 17 - i - 1, 1, 2 * i + 2, 'r');
    });
    k.disk(12, 17, 2.5, 'w');
    k.paste(18, 12, [
      '..w...www..www..www',
      '.www....w..w.w..w.w',
      'w.w.....w..w.w..w.w',
      '.www..www..w.w..w.w',
      '..w.w...w..w.w..w.w',
      '.www....w..w.w..w.w',
      '..w...www..www..www',
    ]);
    return k.g;
  },
};

export default sprites;
