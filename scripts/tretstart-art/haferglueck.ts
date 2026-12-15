// Haferglück – porridge mixes without added sugar. Palette: scripts/game-icons.ts.
import type { Sprites } from '../tretstart-art.ts';

const sprites: Sprites = {
  /** A bowl of porridge with berries and a spoon. */
  bowl: (kit) => {
    const k = kit(48, 36);
    k.layer((l) => {
      l.rect(36, 2, 3, 14, 'm');
    });
    k.layer((l) => {
      l.rect(5, 12, 38, 5, 'y');
      l.rect(7, 10, 34, 2, 'y');
      for (let j = 0; j < 14; j++) {
        const inset = Math.floor((j * j) / 14);
        l.rect(4 + inset, 17 + j, 40 - 2 * inset, 1, 'b');
        l.rect(40 - inset, 17 + j, 4, 1, 'B');
      }
      l.rect(15, 31, 18, 2, 'B');
    });
    k.layer((l) => l.disk(14, 12, 3, 'r', 'R'));
    k.layer((l) => l.disk(22, 11, 3, 'u', 'U'));
    k.layer((l) => l.disk(30, 13, 3, 'r', 'R'));
    return k.g;
  },

  /** The pouch with an oat ear on the label. */
  pouch: (kit) => {
    const k = kit(30, 44);
    k.layer((l) => {
      l.rect(4, 4, 22, 37, 'o');
      l.rect(21, 4, 5, 37, 'O');
      l.rect(4, 4, 22, 4, 'O');
      l.rect(7, 13, 13, 20, 'w');
      l.rect(13, 16, 1, 14, 'N');
      for (const y of [17, 21, 25]) {
        l.rect(10, y, 3, 2, 'y');
        l.rect(14, y + 1, 3, 2, 'y');
      }
    });
    return k.g;
  },

  /** The problem: cereal full of sugar – a box and sugar cubes. */
  sugar: (kit) => {
    const k = kit(56, 42);
    k.layer((l) => {
      l.rect(4, 4, 24, 35, 'r');
      l.rect(23, 4, 5, 35, 'R');
      l.disk(15, 18, 7, 'y', 'Y');
      l.rect(8, 30, 13, 3, 'w');
    });
    for (const [x, y] of [
      [34, 29],
      [44, 29],
      [39, 20],
    ])
      k.layer((l) => {
        l.rect(x, y, 9, 9, 'w');
        l.rect(x + 6, y, 3, 9, 'm');
        l.rect(x, y + 7, 9, 2, 'm');
      });
    return k.g;
  },

  /** A kettle: just add hot water. */
  kettle: (kit) => {
    const k = kit(42, 36);
    k.layer((l) => {
      l.rect(8, 10, 22, 22, 'c');
      l.rect(25, 10, 5, 22, 'C');
      l.rect(11, 6, 16, 4, 'C');
      l.rect(17, 3, 4, 3, 'd');
      l.rect(2, 13, 6, 4, 'c');
      l.rect(30, 12, 8, 3, 'd');
      l.rect(35, 15, 3, 13, 'd');
      l.rect(30, 26, 5, 3, 'd');
    });
    return k.g;
  },
};

export default sprites;
