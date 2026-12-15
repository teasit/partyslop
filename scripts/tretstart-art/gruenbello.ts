// Grünbello – plant-based dog food. Palette: scripts/game-icons.ts.
import type { Sprites } from '../tretstart-art.ts';

const sprites: Sprites = {
  /** Happy brown dog, sitting, seen from the front. */
  dog: (kit) => {
    const k = kit(44, 48);
    k.layer((l) => {
      l.rect(10, 26, 24, 18, 'n');
      l.rect(29, 26, 5, 18, 'N');
      l.rect(16, 29, 12, 13, 'w');
      l.rect(8, 41, 11, 4, 'n');
      l.rect(25, 41, 11, 4, 'n');
    });
    k.layer((l) => {
      l.rect(10, 5, 24, 20, 'n');
      l.rect(30, 7, 4, 18, 'N');
      l.rect(15, 15, 14, 10, 'w');
    });
    k.layer((l) => l.rect(5, 6, 6, 15, 'N'));
    k.layer((l) => l.rect(33, 6, 6, 15, 'N'));
    k.rect(15, 11, 3, 3, 'k');
    k.rect(26, 11, 3, 3, 'k');
    k.put(15, 11, 'w');
    k.put(26, 11, 'w');
    k.rect(19, 16, 6, 3, 'k');
    k.rect(21, 19, 2, 2, 'k');
    k.rect(20, 21, 4, 4, 'r');
    k.layer((l) => {
      l.rect(13, 26, 18, 3, 'g');
      l.disk(22, 30, 2, 'y');
    });
    return k.g;
  },

  /** The problem: a piece of meat on the bone. */
  meat: (kit) => {
    const k = kit(46, 36);
    k.layer((l) => {
      l.rect(26, 21, 13, 4, 'w');
      l.disk(39, 20, 3.5, 'w');
      l.disk(39, 26, 3.5, 'w');
    });
    k.layer((l) => {
      l.disk(17, 17, 14, 'r', 'R');
      l.disk(14, 14, 5, 'p');
      l.disk(14, 14, 2, 'w');
    });
    return k.g;
  },

  /** Dog bowl filled with green kibble. */
  bowl: (kit) => {
    const k = kit(48, 36);
    k.layer((l) => {
      for (const [x, y] of [
        [12, 13],
        [19, 9],
        [26, 8],
        [33, 12],
        [16, 14],
        [23, 13],
        [30, 14],
        [37, 15],
      ])
        l.disk(x, y, 4, 'g', 'G');
    });
    k.layer((l) => {
      for (let j = 0; j < 17; j++)
        l.rect(7 - Math.floor(j / 3), 16 + j, 34 + 2 * Math.floor(j / 3), 1, j > 13 ? 'B' : 'b');
    });
    k.paste(16, 20, [
      'wwww.......wwww',
      'wwwwwwwwwwwwwww',
      '.wwwwwwwwwwwww.',
      'wwwwwwwwwwwwwww',
      'wwww.......wwww',
    ]);
    return k.g;
  },

  /** A carrot and peas fresh from the field. */
  plant: (kit) => {
    const k = kit(44, 42);
    k.layer((l) => {
      l.rect(10, 3, 3, 9, 'g');
      l.rect(15, 2, 3, 10, 'G');
      l.rect(6, 6, 3, 6, 'g');
    });
    k.layer((l) => {
      for (let j = 0; j < 27; j++) {
        const h = Math.max(1, 8 - Math.floor(j / 3.6));
        l.rect(12 - h, 11 + j, h * 2, 1, 'o');
        l.put(12 + h - 1, 11 + j, 'O');
      }
    });
    k.layer((l) => {
      l.rect(22, 17, 19, 12, 'g');
      l.rect(25, 14, 13, 18, 'g');
      l.rect(25, 30, 13, 2, 'G');
    });
    for (const x of [26, 31, 36]) k.layer((l) => l.disk(x, 23, 3, 'y', 'Y'));
    return k.g;
  },
};

export default sprites;
