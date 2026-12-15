// Restekorb – rescued food, sold online and in its own shops. Palette: scripts/game-icons.ts.
import type { Sprites } from '../tretstart-art.ts';

const sprites: Sprites = {
  /** A crate of rescued food: crooked carrot, apple, tin. */
  crate: (kit) => {
    const k = kit(50, 40);
    k.layer((l) => {
      for (let i = 0; i < 12; i++) l.rect(8 + i, 14 - i, 5, 3, 'o');
      l.rect(18, 1, 3, 3, 'g');
    });
    k.layer((l) => {
      l.disk(28, 12, 6, 'r', 'R');
      l.rect(28, 4, 1, 3, 'N');
    });
    k.layer((l) => {
      l.rect(35, 5, 9, 14, 'm');
      l.rect(35, 9, 9, 5, 'y');
      l.rect(41, 5, 3, 14, 'M');
    });
    k.layer((l) => {
      l.rect(4, 18, 42, 19, 'n');
      l.rect(40, 18, 6, 19, 'N');
      l.rect(4, 24, 42, 2, 'N');
      l.rect(4, 31, 42, 2, 'N');
    });
    return k.g;
  },

  /** The problem: good food in the dumpster. */
  dumpster: (kit) => {
    const k = kit(52, 40);
    k.layer((l) => {
      l.disk(16, 9, 5, 'r', 'R');
      l.rect(24, 5, 10, 8, 'y');
      l.rect(36, 6, 6, 7, 'g');
    });
    k.layer((l) => {
      l.rect(5, 13, 42, 22, 'G');
      l.rect(41, 13, 6, 22, 'd');
      l.rect(3, 11, 46, 3, 'g');
      for (const x of [13, 23, 33]) l.rect(x, 17, 2, 14, 'g');
    });
    k.layer((l) => l.disk(13, 36, 2.5, 'd'));
    k.layer((l) => l.disk(39, 36, 2.5, 'd'));
    return k.g;
  },

  /** A date stamp: best before – yesterday. */
  stamp: (kit) => {
    const k = kit(40, 34);
    k.layer((l) => {
      l.rect(4, 5, 32, 25, 'w');
      l.rect(4, 5, 32, 7, 'r');
      l.rect(31, 12, 5, 18, 'm');
      for (const x of [9, 16, 23]) for (const y of [15, 21]) l.rect(x, y, 4, 4, 'm');
    });
    k.paste(22, 20, ['r...r', '.r.r.', '..r..', '.r.r.', 'r...r']);
    return k.g;
  },
};

export default sprites;
