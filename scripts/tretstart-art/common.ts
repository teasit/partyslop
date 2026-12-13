// Pictures every Tretstart deck may use: art "common/<name>".
import type { Sprites } from '../tretstart-art.ts';
import { bars, coin, person, pizza } from './_parts.ts';

const sprites: Sprites = {
  /** A stack of coins and a money bag. */
  money: (kit) => {
    const k = kit(40, 32);
    k.layer((l) => {
      l.disk(13, 19, 10, 'n', 'N');
      l.rect(9, 6, 8, 4, 'n');
      l.rect(8, 9, 10, 2, 'N');
      l.rect(11, 15, 5, 1, 'y');
      l.rect(11, 17, 1, 2, 'y');
      l.rect(11, 19, 5, 1, 'y');
      l.rect(15, 20, 1, 2, 'y');
      l.rect(11, 22, 5, 1, 'y');
      l.rect(13, 14, 1, 10, 'y');
    });
    for (let i = 0; i < 4; i++)
      k.layer((l) => {
        l.rect(25, 25 - i * 4, 12, 4, 'y');
        l.rect(25, 28 - i * 4, 12, 1, 'Y');
      });
    coin(k, 31, 6, 3.5);
    return k.g;
  },

  /** A bar chart that climbs. */
  chart: (kit) => {
    const k = kit(40, 32);
    k.layer((l) => {
      l.rect(3, 28, 34, 2, 'd');
      l.rect(3, 4, 2, 26, 'd');
    });
    bars(k, 8, 27, [5, 9, 14, 21], 5);
    k.paste(26, 1, ['...ww', '....w', '...w.', '..w..', '.w...']);
    return k.g;
  },

  /** Two founders. */
  team: (kit) => {
    const k = kit(32, 26);
    person(k, 4, 5, 'b', 'B');
    person(k, 17, 4, 'p', 'P');
    return k.g;
  },

  /** A crowd of backers. */
  crowd: (kit) => {
    const k = kit(48, 26);
    const shirts = [
      ['b', 'B'],
      ['p', 'P'],
      ['g', 'G'],
      ['o', 'O'],
      ['u', 'U'],
    ];
    shirts.forEach(([s, S], i) => person(k, 1 + i * 9, i % 2 ? 7 : 4, s, S));
    return k.g;
  },

  /** A delivery truck. */
  truck: (kit) => {
    const k = kit(48, 30);
    k.layer((l) => {
      l.rect(2, 5, 28, 17, 'w');
      l.rect(26, 5, 4, 17, 'm');
      l.rect(30, 10, 13, 12, 'b');
      l.rect(32, 12, 7, 5, 'l');
      l.rect(41, 18, 3, 4, 'B');
    });
    k.layer((l) => {
      l.disk(10, 23, 4, 'd');
      l.disk(10, 23, 1.6, 'M');
    });
    k.layer((l) => {
      l.disk(36, 23, 4, 'd');
      l.disk(36, 23, 1.6, 'M');
    });
    return k.g;
  },

  /** A parcel. */
  box: (kit) => {
    const k = kit(30, 28);
    k.layer((l) => {
      l.rect(3, 8, 24, 17, 'n');
      l.rect(21, 8, 6, 17, 'N');
      l.rect(5, 3, 20, 5, 'n');
      l.rect(13, 3, 4, 22, 'y');
      l.rect(16, 3, 1, 22, 'Y');
    });
    return k.g;
  },

  /** A shop front with an awning. */
  store: (kit) => {
    const k = kit(40, 34);
    k.layer((l) => {
      l.rect(4, 12, 32, 20, 'w');
      l.rect(32, 12, 4, 20, 'm');
      l.rect(8, 17, 11, 9, 'l');
      l.rect(23, 18, 7, 14, 'n');
    });
    k.layer((l) => {
      for (let i = 0; i < 8; i++) l.rect(2 + i * 4.5, 5, 4, 7, i % 2 ? 'w' : 'r');
      l.rect(2, 11, 36, 1, 'R');
    });
    return k.g;
  },

  /** A heart (giving, charity). */
  heart: (kit) => {
    const k = kit(28, 26);
    k.layer((l) => {
      l.disk(9, 9, 6, 'r');
      l.disk(19, 9, 6, 'r');
      for (let y = 10; y < 23; y++) l.rect(3 + (y - 10), y, 23 - 2 * (y - 10), 1, 'r');
      l.rect(7, 6, 2, 2, 'w');
    });
    return k.g;
  },

  /** A TV set (shopping channel, ads). */
  tv: (kit) => {
    const k = kit(40, 34);
    k.layer((l) => {
      l.rect(3, 6, 34, 23, 'd');
      l.rect(6, 9, 24, 17, 'b');
      l.disk(33, 13, 1.6, 'y');
      l.disk(33, 19, 1.6, 'r');
      l.rect(9, 29, 4, 3, 'D');
      l.rect(27, 29, 4, 3, 'D');
    });
    k.paste(12, 12, ['..ww..', '.wwww.', 'wwwwww', '.wwww.', '..ww..']);
    k.paste(16, 1, ['w.....w', '.w...w.', '..w.w..']);
    return k.g;
  },

  /** A pizza. */
  pizza: (kit) => {
    const k = kit(30, 30);
    pizza(k, 15, 15, 12);
    return k.g;
  },

  /** A wilted plant: it didn't work out. */
  wilted: (kit) => {
    const k = kit(28, 34);
    k.layer((l) => {
      l.rect(7, 22, 14, 10, 'O');
      l.rect(6, 20, 16, 3, 'o');
    });
    k.layer((l) => {
      l.rect(13, 10, 2, 10, 'G');
      l.rect(15, 9, 5, 2, 'G');
      l.rect(19, 10, 2, 6, 'G');
      l.rect(8, 12, 5, 2, 'G');
      l.rect(7, 13, 2, 5, 'G');
    });
    return k.g;
  },
};

export default sprites;
