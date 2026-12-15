// Schmelzfink – a cheap 3D printer for the home. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** A phone, 18 × 34 at (3, 2); `screen` fills the display (6–17 × 6–27). */
function phone(k: Kit, screen: (k: Kit) => void) {
  k.layer((l) => {
    l.rect(3, 2, 18, 34, 'D');
    l.rect(6, 6, 12, 23, 'b');
    l.rect(10, 4, 4, 1, 'M');
    l.disk(12, 32.5, 1.6, 'M');
  });
  screen(k);
}

/** A little dinosaur, 16 × 14. */
function dino(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x + 9, y, 7, 5, 'g');
    l.rect(x + 8, y + 4, 4, 4, 'g');
    l.rect(x + 3, y + 6, 9, 5, 'g');
    l.rect(x, y + 5, 4, 2, 'g');
    l.rect(x + 4, y + 11, 2, 3, 'G');
    l.rect(x + 9, y + 11, 2, 3, 'G');
    l.rect(x + 3, y + 10, 9, 1, 'G');
  });
  k.put(x + 13, y + 1, 'k');
}

const sprites: Sprites = {
  /** White arch, orange spool, a dino on the plate. */
  printer: (kit) => {
    const k = kit(50, 48);
    k.layer((l) => {
      l.disk(40, 12, 7, 'o', 'O');
      l.disk(40, 12, 2.5, 'D');
    });
    k.layer((l) => {
      l.rect(4, 8, 34, 36, 'w');
      l.rect(34, 8, 4, 36, 'm');
      l.rect(8, 14, 25, 22, 'D');
      l.rect(4, 41, 34, 3, 'm');
    });
    k.layer((l) => {
      l.rect(17, 12, 8, 5, 'o');
      l.rect(20, 17, 2, 2, 'O');
    });
    k.rect(8, 34, 25, 2, 'c');
    dino(k, 12, 20);
    k.rect(8, 38, 2, 2, 'g');
    return k.g;
  },

  /** An old printer: cables, smoke, a tangle of plastic. */
  nerd: (kit) => {
    const k = kit(50, 46);
    k.layer((l) => {
      l.rect(6, 14, 36, 3, 'n');
      l.rect(6, 14, 3, 28, 'n');
      l.rect(39, 14, 3, 28, 'N');
      l.rect(4, 39, 40, 4, 'N');
    });
    k.layer((l) => {
      l.rect(20, 12, 9, 8, 'd');
      l.rect(23, 20, 3, 3, 'M');
    });
    k.layer((l) => {
      l.disk(24, 33, 6, 'r', 'R');
      l.rect(14, 35, 20, 4, 'r');
    });
    for (const [x, y] of [
      [20, 31],
      [23, 29],
      [26, 33],
      [17, 36],
      [29, 36],
      [22, 35],
    ])
      k.rect(x, y, 3, 1, 'R');
    k.layer((l) => {
      l.disk(27, 7, 3.5, 'm');
      l.disk(32, 4, 2.5, 'm');
    });
    for (const [y, c] of [
      [20, 'y'],
      [25, 'c'],
      [30, 'p'],
    ] as const)
      k.rect(40, y, 8, 1, c);
    return k.g;
  },

  toy: (kit) => {
    const k = kit(22, 20);
    dino(k, 3, 3);
    return k.g;
  },

  /** The model shop: four tiles. */
  phone: (kit) => {
    const k = kit(24, 38);
    phone(k, (s) => {
      for (const [x, y, c] of [
        [7, 8, 'g'],
        [13, 8, 'y'],
        [7, 14, 'p'],
        [13, 14, 'o'],
      ] as const)
        s.rect(x, y, 4, 4, c);
      s.rect(7, 22, 10, 4, 'w');
      s.rect(9, 23, 6, 2, 'G');
    });
    return k.g;
  },
};

export default sprites;
