// Lakenglück – hotel-quality bed linen. Palette: scripts/game-icons.ts.
import type { Sprites } from '../tretstart-art.ts';

const sprites: Sprites = {
  /** A made double bed seen from the foot end. */
  bed: (kit) => {
    const k = kit(58, 42);
    k.layer((l) => {
      l.rect(4, 4, 50, 18, 'n');
      l.rect(4, 4, 50, 3, 'N');
      l.rect(5, 36, 4, 4, 'N');
      l.rect(49, 36, 4, 4, 'N');
    });
    k.layer((l) => {
      l.rect(8, 11, 19, 9, 'w');
      l.rect(8, 18, 19, 2, 'm');
    });
    k.layer((l) => {
      l.rect(31, 11, 19, 9, 'w');
      l.rect(31, 18, 19, 2, 'm');
    });
    k.layer((l) => {
      l.rect(4, 20, 50, 17, 'c');
      l.rect(4, 20, 50, 4, 'w');
      l.rect(4, 34, 50, 3, 'C');
    });
    for (const x of [16, 28, 41]) k.rect(x, 26, 1, 8, 'C');
    return k.g;
  },

  /** Folded sheets with a ribbon. */
  stack: (kit) => {
    const k = kit(42, 34);
    for (const [y, c, s] of [
      [22, 'c', 'C'],
      [14, 'w', 'm'],
      [6, 'p', 'P'],
    ] as const)
      k.layer((l) => {
        l.rect(4, y, 34, 8, c);
        l.rect(4, y + 6, 34, 2, s);
        l.disk(6, y + 4, 3.5, c);
      });
    k.rect(19, 6, 4, 24, 'y');
    k.rect(22, 6, 1, 24, 'Y');
    k.layer((l) => {
      l.rect(14, 2, 6, 4, 'y');
      l.rect(22, 2, 6, 4, 'y');
    });
    return k.g;
  },

  /** A huge price tag on a small pillow. */
  price: (kit) => {
    const k = kit(48, 38);
    k.layer((l) => {
      l.rect(3, 22, 24, 12, 'w');
      l.rect(3, 31, 24, 3, 'm');
    });
    k.layer((l) => {
      l.rect(22, 6, 23, 20, 'y');
      l.rect(19, 9, 3, 14, 'y');
      l.rect(22, 23, 23, 3, 'Y');
      l.disk(24, 16, 1.8, 'k');
    });
    k.paste(
      31,
      9,
      ['...r...', '.rrrrr.', 'r..r...', '.rrrrr.', '...r..r', '.rrrrr.', '...r...'].map((r) => r),
    );
    k.rect(30, 19, 10, 2, 'r');
    for (let i = 0; i < 5; i++) k.put(18 + i, 20 - i, 'k');
    return k.g;
  },

  factory: (kit) => {
    const k = kit(44, 38);
    k.layer((l) => {
      l.rect(31, 6, 5, 16, 'O');
      l.rect(31, 6, 5, 3, 'w');
    });
    k.layer((l) => {
      for (let s = 0; s < 3; s++)
        for (let i = 0; i < 9; i++) l.rect(4 + s * 9 + i, 14 + (8 - i), 1, 10, 'o');
      l.rect(4, 22, 36, 13, 'o');
      l.rect(36, 22, 4, 13, 'O');
    });
    for (const x of [8, 16, 24]) k.rect(x, 25, 5, 4, 'l');
    k.rect(31, 27, 4, 8, 'D');
    k.layer((l) => l.disk(36, 3.5, 2.5, 'm'));
    return k.g;
  },
};

export default sprites;
