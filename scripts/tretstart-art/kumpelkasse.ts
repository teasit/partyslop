// Kumpelkasse – an app to split bills with friends. Palette: scripts/game-icons.ts.
import type { Sprites } from '../tretstart-art.ts';

const sprites: Sprites = {
  /** Phone with a chat and a coin being sent. */
  phone: (kit) => {
    const k = kit(30, 46);
    k.layer((l) => {
      l.rect(4, 2, 22, 42, 'D');
      l.rect(6, 6, 18, 32, 'l');
      l.rect(12, 40, 6, 2, 'M');
    });
    k.rect(8, 9, 10, 5, 'w');
    k.rect(12, 16, 10, 5, 'g');
    k.layer((l) => l.disk(15, 29, 6, 'y', 'Y'));
    k.paste(12, 26, ['..kkk', '.k...', 'kkkk.', '.k...', 'kkkk.', '.k...', '..kkk']);
    return k.g;
  },

  /** The problem: a long restaurant bill and an empty hand. */
  debt: (kit) => {
    const k = kit(54, 44);
    k.layer((l) => {
      l.rect(6, 3, 22, 36, 'w');
      l.rect(25, 3, 3, 36, 'm');
      for (const y of [8, 13, 18, 23]) {
        l.rect(9, y, 9, 2, 'M');
        l.rect(21, y, 3, 2, 'M');
      }
      l.rect(9, 30, 15, 4, 'r');
    });
    k.layer((l) => {
      l.rect(34, 26, 16, 9, 's');
      l.rect(34, 33, 16, 2, 'S');
      l.rect(46, 24, 6, 13, 'b');
      l.rect(31, 26, 4, 2, 's');
      l.rect(31, 30, 4, 2, 's');
    });
    k.paste(36, 6, [
      '.rrrr.',
      'rr..rr',
      '....rr',
      '...rr.',
      '..rr..',
      '..rr..',
      '......',
      '..rr..',
      '..rr..',
    ]);
    return k.g;
  },

  /** Open purse with coins. */
  purse: (kit) => {
    const k = kit(44, 40);
    for (const [x, y] of [
      [14, 10],
      [29, 10],
      [22, 7],
    ])
      k.layer((l) => l.disk(x, y, 6, 'y', 'Y'));
    k.layer((l) => {
      l.rect(5, 14, 34, 22, 'p');
      l.rect(3, 19, 38, 14, 'p');
      l.rect(35, 16, 6, 18, 'P');
      l.rect(5, 33, 34, 3, 'P');
      l.rect(5, 14, 34, 3, 'Y');
    });
    k.layer((l) => l.disk(22, 19, 3, 'y', 'Y'));
    return k.g;
  },
};

export default sprites;
