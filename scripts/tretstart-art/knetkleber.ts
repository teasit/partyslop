// Knetkleber – mouldable glue that cures to rubber. Palette: scripts/game-icons.ts.
import type { Sprites } from '../tretstart-art.ts';

const sprites: Sprites = {
  /** Three coloured lumps of putty on an opened sachet. */
  putty: (kit) => {
    const k = kit(48, 36);
    k.layer((l) => {
      l.rect(6, 21, 36, 11, 'm');
      l.rect(6, 29, 36, 3, 'M');
      for (let x = 6; x < 42; x += 4) l.rect(x, 20, 2, 1, 'm');
    });
    k.layer((l) => l.disk(13, 17, 8, 'r', 'R'));
    k.layer((l) => l.disk(35, 17, 8, 'b', 'B'));
    k.layer((l) => l.disk(24, 13, 9, 'y', 'Y'));
    k.rect(20, 8, 3, 2, 'w');
    return k.g;
  },

  /** The problem: a cable that has come apart at the plug. */
  broken: (kit) => {
    const k = kit(48, 28);
    k.layer((l) => {
      l.rect(4, 9, 12, 10, 'w');
      l.rect(4, 16, 12, 3, 'm');
      l.rect(1, 11, 3, 2, 'M');
      l.rect(1, 15, 3, 2, 'M');
    });
    k.layer((l) => l.rect(16, 12, 6, 4, 'm'));
    k.layer((l) => l.rect(30, 12, 15, 4, 'm'));
    for (const [x, y, c] of [
      [23, 11, 'r'],
      [25, 13, 'o'],
      [27, 15, 'r'],
      [23, 16, 'o'],
      [28, 11, 'o'],
    ] as [number, number, string][])
      k.rect(x, y, 2, 1, c);
    k.put(25, 6, '*');
    k.put(28, 4, '*');
    return k.g;
  },

  /** The same cable, mended with a bright lump. */
  fixed: (kit) => {
    const k = kit(48, 28);
    k.layer((l) => {
      l.rect(4, 9, 12, 10, 'w');
      l.rect(4, 16, 12, 3, 'm');
      l.rect(1, 11, 3, 2, 'M');
      l.rect(1, 15, 3, 2, 'M');
    });
    k.layer((l) => l.rect(16, 12, 29, 4, 'm'));
    k.layer((l) => {
      l.rect(16, 9, 14, 10, 'p');
      l.rect(30, 11, 3, 6, 'p');
      l.rect(16, 16, 14, 3, 'P');
    });
    return k.g;
  },

  /** A clock showing half an hour. */
  clock: (kit) => {
    const k = kit(30, 30);
    k.layer((l) => {
      l.disk(15, 15, 12, 'c', 'C');
      l.disk(15, 15, 9, 'w');
    });
    k.rect(14, 8, 2, 8, 'k');
    k.rect(14, 15, 2, 7, 'r');
    return k.g;
  },
};

export default sprites;
