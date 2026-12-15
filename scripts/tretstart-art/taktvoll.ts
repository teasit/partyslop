// Taktvoll – a disposable glove that turns into a sealed waste bag. Palette: scripts/game-icons.ts.
import type { Sprites } from '../tretstart-art.ts';

const sprites: Sprites = {
  /** A pink glove. */
  glove: (kit) => {
    const k = kit(36, 46);
    k.layer((l) => {
      l.rect(10, 20, 18, 22, 'p');
      l.rect(24, 20, 4, 22, 'P');
      l.rect(10, 38, 18, 4, 'P');
      for (const [x, y] of [
        [10, 8],
        [15, 4],
        [20, 5],
        [25, 9],
      ]) {
        l.rect(x, y, 4, 20 - y + 2, 'p');
      }
      l.rect(27, 12, 1, 8, 'P');
      l.rect(4, 22, 6, 4, 'p');
      l.rect(3, 18, 4, 5, 'p');
    });
    return k.g;
  },

  /** The glove pulled inside out and sealed: a small closed bag. */
  bag: (kit) => {
    const k = kit(34, 40);
    k.layer((l) => {
      l.disk(17, 24, 12, 'p', 'P');
      l.rect(13, 7, 8, 7, 'p');
      l.rect(11, 4, 12, 3, 'P');
    });
    k.layer((l) => l.rect(9, 12, 16, 3, 'w'));
    return k.g;
  },

  /** A bathroom bin without a lid. */
  bin: (kit) => {
    const k = kit(34, 40);
    k.layer((l) => {
      for (let j = 0; j < 26; j++) {
        const inset = Math.floor(j / 9);
        l.rect(6 + inset, 10 + j, 22 - 2 * inset, 1, 'm');
        l.rect(24 - inset, 10 + j, 4, 1, 'M');
      }
      l.rect(4, 7, 26, 3, 'M');
      for (const x of [11, 16, 21]) l.rect(x, 14, 1, 18, 'M');
    });
    return k.g;
  },

  /** The storm of criticism: speech bubbles with exclamation marks. */
  storm: (kit) => {
    const k = kit(56, 40);
    for (const [x, y, c, s] of [
      [3, 4, 'w', 'm'],
      [30, 2, 'y', 'Y'],
      [17, 20, 'r', 'R'],
    ] as const)
      k.layer((l) => {
        l.rect(x, y, 22, 14, c);
        l.rect(x + 18, y, 4, 14, s);
        l.rect(x + 4, y + 14, 4, 3, c);
        l.rect(x + 10, y + 3, 2, 6, 'd');
        l.rect(x + 10, y + 10, 2, 2, 'd');
      });
    return k.g;
  },
};

export default sprites;
