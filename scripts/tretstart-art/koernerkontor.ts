// Körnerkontor – an online shop for rice. Palette: scripts/game-icons.ts.
import type { Sprites } from '../tretstart-art.ts';

const sprites: Sprites = {
  /** Open jute sack full of rice with a label. */
  sack: (kit) => {
    const k = kit(44, 48);
    k.layer((l) => {
      l.disk(22, 15, 12, 'w');
    });
    k.layer((l) => {
      l.rect(6, 15, 32, 30, 'n');
      l.rect(4, 22, 36, 20, 'n');
      l.rect(34, 17, 6, 26, 'N');
      l.rect(5, 13, 34, 5, 'o');
    });
    k.layer((l) => l.rect(12, 25, 20, 13, 'w'));
    k.paste(15, 27, [
      '......g.......',
      '..g..gg..g....',
      '..gg.g..gg....',
      '...ggg.gg.....',
      '.....ggg......',
      '......g.......',
      '......g.......',
      '......g.......',
      '......g.......',
    ]);
    for (const [x, y] of [
      [17, 8],
      [22, 6],
      [26, 9],
      [20, 11],
    ])
      k.rect(x, y, 2, 1, 'm');
    return k.g;
  },

  /** The problem: a limp plastic boil-in-the-bag. */
  bag: (kit) => {
    const k = kit(40, 44);
    k.layer((l) => {
      l.rect(18, 2, 4, 8, 'r');
      l.rect(8, 10, 24, 30, 'l');
      l.rect(28, 10, 4, 30, 'c');
      l.rect(11, 18, 16, 19, 'm');
    });
    for (let y = 14; y < 38; y += 5) for (let x = 11; x < 29; x += 5) k.put(x, y, 'C');
    k.rect(14, 24, 2, 2, 'k');
    k.rect(22, 24, 2, 2, 'k');
    k.paste(14, 30, ['..kkkkkk..', '.k......k.']);
    return k.g;
  },

  /** Rice cooker with one button, steaming. */
  cooker: (kit) => {
    const k = kit(48, 44);
    for (const x of [17, 24, 31]) k.paste(x, 1, ['.m', 'm.', '.m', 'm.', '.m']);
    k.layer((l) => {
      l.rect(21, 8, 6, 3, 'd');
      l.rect(9, 11, 30, 4, 'l');
      l.rect(6, 15, 36, 3, 'M');
    });
    k.layer((l) => {
      l.rect(5, 18, 38, 20, 'w');
      l.rect(37, 18, 6, 20, 'm');
      l.rect(9, 38, 30, 3, 'd');
      l.rect(17, 23, 14, 11, 'D');
    });
    k.disk(24, 28.5, 3, 'o', 'O');
    return k.g;
  },

  /** Bowl of rice with chopsticks. */
  ricebowl: (kit) => {
    const k = kit(48, 42);
    k.layer((l) => {
      for (let j = 0; j < 18; j++) {
        l.rect(30 + Math.floor(j / 2), 2 + j, 2, 1, 'N');
      }
      for (let j = 0; j < 18; j++) l.rect(37 + Math.floor(j / 3), 3 + j, 2, 1, 'N');
    });
    k.layer((l) => {
      l.disk(16, 17, 8, 'w');
      l.disk(25, 14, 9, 'w');
      l.disk(33, 18, 7, 'w');
    });
    for (const [x, y] of [
      [15, 13],
      [22, 9],
      [27, 13],
      [20, 15],
      [33, 15],
    ])
      k.rect(x, y, 2, 1, 'm');
    k.layer((l) => {
      for (let j = 0; j < 16; j++) {
        const i = Math.floor((j * j) / 24);
        l.rect(4 + i, 19 + j, 40 - 2 * i, 1, j < 3 ? 'w' : 'r');
        l.rect(40 - i, 19 + j, 4, 1, 'R');
      }
      l.rect(16, 35, 16, 3, 'R');
    });
    return k.g;
  },
};

export default sprites;
