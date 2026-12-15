// Kraftschale – ready meals for athletes, sent in a box. Palette: scripts/game-icons.ts.
import type { Sprites } from '../tretstart-art.ts';

const sprites: Sprites = {
  /** A meal tray: chicken, rice, broccoli. */
  meal: (kit) => {
    const k = kit(50, 34);
    k.layer((l) => {
      l.rect(3, 5, 44, 25, 'd');
      l.rect(3, 27, 44, 3, 'D');
      l.rect(6, 8, 38, 17, 'D');
    });
    k.layer((l) => {
      l.rect(8, 10, 14, 13, 'w');
      for (const [x, y] of [
        [10, 12],
        [14, 15],
        [18, 12],
        [12, 19],
        [17, 19],
      ])
        l.put(x, y, 'm');
    });
    k.layer((l) => {
      l.rect(24, 10, 9, 13, 'o');
      l.rect(24, 13, 9, 1, 'N');
      l.rect(24, 17, 9, 1, 'N');
      l.rect(30, 10, 3, 13, 'O');
    });
    k.layer((l) => {
      l.disk(39, 13, 3.5, 'g', 'G');
      l.disk(38, 19, 3.5, 'g', 'G');
    });
    return k.g;
  },

  /** A dumbbell. */
  dumbbell: (kit) => {
    const k = kit(48, 26);
    k.layer((l) => l.rect(12, 11, 24, 4, 'm'));
    for (const x of [3, 35])
      k.layer((l) => {
        l.rect(x, 5, 5, 16, 'd');
        l.rect(x + 5, 3, 5, 20, 'D');
      });
    return k.g;
  },

  /** The problem: cooking and weighing every meal – pot and kitchen scale. */
  cook: (kit) => {
    const k = kit(58, 38);
    k.layer((l) => {
      l.rect(5, 14, 24, 18, 'm');
      l.rect(24, 14, 5, 18, 'M');
      l.rect(3, 12, 28, 3, 'M');
      l.rect(1, 17, 4, 3, 'd');
      l.rect(29, 17, 4, 3, 'd');
      l.rect(15, 8, 4, 4, 'd');
    });
    k.layer((l) => {
      l.rect(37, 22, 18, 10, 'c');
      l.rect(51, 22, 4, 10, 'C');
      l.rect(35, 18, 22, 4, 'w');
      l.rect(41, 25, 9, 4, 'w');
      l.rect(45, 26, 1, 2, 'r');
    });
    return k.g;
  },

  /** A big industrial kitchen. */
  factory: (kit) => {
    const k = kit(54, 40);
    k.layer((l) => {
      l.rect(4, 16, 46, 21, 'm');
      l.rect(44, 16, 6, 21, 'M');
      l.rect(8, 4, 7, 12, 'M');
      for (const x of [9, 21, 33]) l.rect(x, 22, 8, 6, 'l');
      l.rect(22, 30, 8, 7, 'd');
    });
    k.put(11, 1, 'w');
    k.put(12, 1, 'w');
    k.put(13, 2, 'w');
    return k.g;
  },
};

export default sprites;
