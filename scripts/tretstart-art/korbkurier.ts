// Korbkurier – online grocery delivery in 30-minute windows. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';
import { person } from './_parts.ts';

/** Plastic delivery tub filled with groceries, top left at (x, y), 24 × 18, colour `c`/`C`. */
function tub(k: Kit, x: number, y: number, c: string, C: string, full = true) {
  if (full)
    k.layer((l) => {
      l.rect(x + 3, y - 6, 4, 10, 'w');
      l.rect(x + 3, y - 7, 4, 2, 'b');
      l.disk(x + 11, y - 1, 3.5, 'r', 'R');
      l.put(x + 11, y - 5, 'G');
      l.rect(x + 16, y - 8, 4, 10, 'y');
      l.rect(x + 16, y - 9, 4, 2, 'g');
    });
  k.layer((l) => {
    l.rect(x, y, 24, 18, c);
    l.rect(x, y, 24, 3, C);
    l.rect(x + 20, y + 3, 4, 15, C);
    l.rect(x + 8, y + 7, 8, 3, C);
  });
}

const sprites: Sprites = {
  /** The delivery van: white box, round cab, a clock on the side. */
  van: (kit) => {
    const k = kit(52, 34);
    k.layer((l) => {
      l.rect(2, 4, 34, 21, 'w');
      l.rect(2, 22, 34, 3, 'm');
      l.rect(36, 10, 13, 15, 'g');
      l.rect(36, 22, 13, 3, 'G');
      l.rect(38, 12, 8, 6, 'l');
      l.rect(47, 19, 2, 2, 'y');
    });
    k.layer((l) => {
      l.disk(17, 14, 6.5, 'y', 'Y');
      l.disk(17, 14, 5, 'w');
    });
    k.rect(17, 10, 1, 5, 'k');
    k.rect(17, 14, 3, 1, 'k');
    k.layer((l) => {
      l.disk(11, 26, 4.5, 'd');
      l.disk(11, 26, 1.8, 'M');
    });
    k.layer((l) => {
      l.disk(41, 26, 4.5, 'd');
      l.disk(41, 26, 1.8, 'M');
    });
    return k.g;
  },

  tub: (kit) => {
    const k = kit(30, 32);
    tub(k, 3, 11, 'g', 'G');
    return k.g;
  },

  /** A computer screen with a shopping cart. */
  screen: (kit) => {
    const k = kit(36, 34);
    k.layer((l) => {
      l.rect(3, 3, 30, 22, 'm');
      l.rect(5, 5, 26, 18, 'b');
      l.rect(15, 25, 6, 3, 'M');
      l.rect(9, 28, 18, 3, 'M');
    });
    k.paste(9, 8, [
      'ww..............',
      '.w..............',
      '.wwwwwwwwwwwww..',
      '.w...........w..',
      '..w.........w...',
      '..wwwwwwwwwww...',
      '................',
      '...ww......ww...',
      '...ww......ww...',
    ]);
    return k.g;
  },

  /** The problem: a queue of shoppers with heavy bags at the till. */
  queue: (kit) => {
    const k = kit(60, 34);
    k.layer((l) => {
      l.rect(2, 16, 14, 14, 'm');
      l.rect(2, 16, 14, 3, 'M');
      l.rect(5, 9, 8, 6, 'd');
      l.rect(6, 10, 6, 3, 'g');
    });
    person(k, 18, 10, 'b', 'B');
    person(k, 31, 11, 'p', 'P');
    person(k, 44, 10, 'o', 'O');
    for (const x of [27, 40, 53])
      k.layer((l) => {
        l.rect(x, 20, 6, 7, 'w');
        l.rect(x + 1, 18, 4, 2, 'y');
      });
    return k.g;
  },

  /** The reveal: a stack of leftover tubs, now used as storage boxes. */
  tubs: (kit) => {
    const k = kit(56, 48);
    tub(k, 3, 27, 'g', 'G', false);
    tub(k, 29, 27, 'b', 'B', false);
    tub(k, 16, 8, 'y', 'Y', false);
    return k.g;
  },
};

export default sprites;
