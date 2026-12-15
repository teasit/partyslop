// Amtsläufer – a courier who queues at the public office for you. Palette: scripts/game-icons.ts.
import type { Sprites } from '../tretstart-art.ts';

const sprites: Sprites = {
  /** Running courier with a folder under the arm. */
  runner: (kit) => {
    const k = kit(44, 46);
    k.layer((l) => {
      l.rect(8, 30, 9, 4, 'd');
      l.rect(5, 30, 4, 8, 'd');
      l.rect(3, 36, 6, 3, 'r');
    });
    k.layer((l) => {
      l.rect(21, 29, 8, 5, 'd');
      l.rect(26, 33, 4, 8, 'd');
      l.rect(26, 40, 9, 3, 'r');
    });
    k.layer((l) => {
      l.rect(15, 15, 13, 16, 'c');
      l.rect(25, 15, 3, 16, 'C');
    });
    k.layer((l) => {
      l.disk(24, 9, 6, 's', 'S');
      l.rect(18, 2, 12, 4, 'b');
      l.rect(29, 5, 5, 2, 'B');
    });
    k.put(27, 9, 'k');
    k.layer((l) => {
      l.rect(26, 18, 14, 10, 'y');
      l.rect(26, 26, 14, 2, 'Y');
      l.rect(24, 21, 6, 4, 's');
    });
    for (const y of [14, 20, 26]) k.rect(3, y, 8, 1, 'm');
    return k.g;
  },

  /** The problem: waiting number and a clock. */
  ticket: (kit) => {
    const k = kit(54, 42);
    k.layer((l) => {
      l.rect(5, 8, 24, 30, 'w');
      l.rect(5, 8, 24, 6, 'r');
      l.rect(8, 33, 18, 1, 'M');
    });
    k.paste(8, 18, [
      'kkkk.kkkk.kkkk',
      'k..k.k..k....k',
      'k..k.k..k....k',
      'kkkk.kkkk...k.',
      '...k.k..k..k..',
      '...k.k..k..k..',
      'kkkk.kkkk..k..',
    ]);
    k.layer((l) => {
      l.disk(40, 17, 11, 'm', 'M');
      l.disk(40, 17, 8, 'w');
    });
    k.rect(39, 11, 2, 7, 'k');
    k.rect(40, 17, 5, 2, 'k');
    return k.g;
  },

  /** Finished papers with a stamp. */
  folder: (kit) => {
    const k = kit(44, 40);
    k.layer((l) => {
      l.rect(9, 3, 26, 30, 'w');
      for (const y of [8, 12, 16]) l.rect(13, y, 17, 1, 'M');
    });
    k.layer((l) => {
      l.rect(4, 17, 15, 4, 'y');
      l.rect(4, 20, 36, 17, 'y');
      l.rect(4, 34, 36, 3, 'Y');
    });
    k.layer((l) => l.disk(30, 27, 7, 'g', 'G'));
    k.paste(26, 24, ['.......w', '......ww', 'w....ww.', 'ww..ww..', '.wwww...', '..ww....']);
    return k.g;
  },

  /** Phone with a list of errands. */
  phone: (kit) => {
    const k = kit(30, 46);
    k.layer((l) => {
      l.rect(4, 2, 22, 42, 'D');
      l.rect(6, 6, 18, 32, 'l');
      l.rect(12, 40, 6, 2, 'M');
    });
    for (const y of [10, 18, 26]) {
      k.rect(8, y, 4, 4, 'g');
      k.rect(14, y + 1, 8, 2, 'M');
    }
    return k.g;
  },
};

export default sprites;
