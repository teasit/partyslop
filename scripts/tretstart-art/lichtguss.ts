// Lichtguss – a desktop 3D printer that cures liquid resin with a laser. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** A small printed part: a little tower, top left at (x, y), 12 × 16, colour `c`/`C`. */
function part(k: Kit, x: number, y: number, c: string, C: string) {
  k.layer((l) => {
    l.rect(x + 2, y, 8, 3, c);
    for (let i = x + 2; i < x + 10; i += 2) l.put(i, y, C);
    l.rect(x + 3, y + 3, 6, 9, c);
    l.rect(x + 7, y + 3, 2, 9, C);
    l.rect(x, y + 12, 12, 4, c);
    l.rect(x + 9, y + 12, 3, 4, C);
    l.rect(x + 5, y + 6, 2, 3, 'D');
  });
}

const sprites: Sprites = {
  /** The printer: grey base, orange see-through lid, platform with a part hanging under it. */
  printer: (kit) => {
    const k = kit(40, 50);
    k.layer((l) => {
      l.rect(4, 36, 32, 11, 'm');
      l.rect(4, 44, 32, 3, 'M');
      l.rect(28, 39, 5, 3, 'd');
      l.rect(29, 40, 3, 1, 'c');
    });
    k.layer((l) => {
      l.rect(6, 4, 28, 32, 'o');
      l.rect(29, 4, 5, 32, 'O');
      l.rect(7, 3, 26, 1, 'o');
    });
    k.layer((l) => {
      l.rect(9, 32, 20, 3, 'l');
      l.rect(9, 34, 20, 1, 'c');
      l.rect(18, 8, 2, 12, 'M');
      l.rect(12, 18, 14, 3, 'm');
    });
    part(k, 13, 21, 'w', 'm');
    k.rect(10, 6, 1, 8, 'y');
    return k.g;
  },

  /** A bottle of liquid resin. */
  resin: (kit) => {
    const k = kit(22, 36);
    k.layer((l) => {
      l.rect(7, 2, 8, 5, 'd');
      l.rect(4, 7, 14, 26, 'D');
      l.rect(15, 7, 3, 26, 'd');
      l.rect(6, 14, 9, 12, 'w');
      l.rect(7, 16, 7, 3, 'o');
      l.rect(7, 21, 5, 1, 'm');
      l.rect(7, 23, 6, 1, 'm');
    });
    return k.g;
  },

  /** Finished parts in three colours. */
  parts: (kit) => {
    const k = kit(48, 24);
    part(k, 3, 5, 'w', 'm');
    part(k, 18, 3, 'c', 'C');
    part(k, 33, 5, 'g', 'G');
    return k.g;
  },

  /** The problem: a huge industrial machine with a price tag. */
  factory: (kit) => {
    const k = kit(60, 46);
    k.layer((l) => {
      l.rect(3, 6, 40, 37, 'm');
      l.rect(36, 6, 7, 37, 'M');
      l.rect(8, 11, 22, 16, 'd');
      l.rect(10, 13, 18, 12, 'l');
      l.rect(8, 31, 10, 3, 'D');
      l.rect(21, 31, 10, 3, 'D');
      l.disk(12, 38, 2, 'r', 'R');
      l.disk(19, 38, 2, 'g', 'G');
    });
    k.layer((l) => {
      l.rect(43, 16, 15, 20, 'y');
      l.rect(43, 33, 15, 3, 'Y');
      l.disk(46.5, 19.5, 1.3, 'w');
    });
    k.paste(50, 22, ['..k..', '.kkkk', 'k.k..', '.kkk.', '..k.k', 'kkkk.', '..k..']);
    return k.g;
  },

  /** The reveal: a unicorn head – a startup worth more than a billion. */
  unicorn: (kit) => {
    const k = kit(44, 48);
    k.layer((l) => {
      for (let j = 0; j < 12; j++)
        l.rect(21 - Math.floor(j / 4), 2 + j, 2 + Math.floor(j / 2), 1, 'y');
      for (let j = 2; j < 14; j += 3) l.rect(19, j, 6, 1, 'Y');
    });
    k.layer((l) => {
      l.rect(12, 14, 20, 30, 'w');
      l.rect(10, 18, 4, 10, 'w');
      l.rect(14, 12, 4, 4, 'w');
      l.rect(28, 14, 4, 30, 'm');
      l.rect(4, 30, 14, 12, 'w');
      l.rect(4, 40, 14, 2, 'm');
      l.put(7, 34, 'P');
    });
    k.layer((l) => {
      l.rect(30, 14, 8, 6, 'p');
      l.rect(32, 20, 8, 7, 'u');
      l.rect(32, 27, 7, 7, 'c');
      l.rect(31, 34, 6, 8, 'g');
    });
    k.rect(18, 22, 3, 3, 'k');
    k.put(18, 22, 'w');
    return k.g;
  },
};

export default sprites;
