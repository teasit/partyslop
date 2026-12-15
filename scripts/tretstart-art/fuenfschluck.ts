// Fünfschluck – a tasting box with five small bottles. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** Small bottle, top left at (x, y), 8 × 22. */
function mini(k: Kit, x: number, y: number, ch: string, shade: string) {
  k.layer((l) => {
    l.rect(x + 2, y, 4, 3, 'd');
    l.rect(x + 2, y + 3, 4, 4, ch);
    l.rect(x, y + 7, 8, 15, ch);
    l.rect(x + 6, y + 7, 2, 15, shade);
    l.rect(x + 1, y + 11, 5, 6, 'w');
  });
}

const sprites: Sprites = {
  /** Open box with five small bottles. */
  box: (kit) => {
    const k = kit(58, 42);
    const cols = [
      ['o', 'O'],
      ['r', 'R'],
      ['g', 'G'],
      ['y', 'Y'],
      ['c', 'C'],
    ];
    cols.forEach(([a, b], i) => mini(k, 5 + i * 10, 4, a, b));
    k.layer((l) => {
      l.rect(2, 22, 54, 17, 'n');
      l.rect(2, 36, 54, 3, 'N');
      l.rect(50, 22, 6, 17, 'N');
      l.rect(19, 26, 20, 7, 'w');
      l.rect(22, 29, 14, 1, 'M');
    });
    return k.g;
  },

  /** The problem: shelves full of big bottles. */
  shelf: (kit) => {
    const k = kit(58, 46);
    const c = ['o', 'g', 'r', 'y', 'c'];
    const s = ['O', 'G', 'R', 'Y', 'C'];
    for (let r = 0; r < 2; r++) {
      for (let i = 0; i < 5; i++) {
        const j = (i + r * 2) % 5;
        k.layer((l) => {
          l.rect(8 + i * 9, 3 + r * 21, 3, 5, s[j]);
          l.rect(6 + i * 9, 8 + r * 21, 7, 11, c[j]);
          l.rect(11 + i * 9, 8 + r * 21, 2, 11, s[j]);
        });
      }
      k.layer((l) => l.rect(2, 19 + r * 21, 54, 3, 'n'));
    }
    return k.g;
  },

  /** Tasting glass with a golden drink. */
  glass: (kit) => {
    const k = kit(26, 38);
    k.layer((l) => {
      l.rect(6, 3, 14, 16, 'l');
      l.rect(8, 19, 10, 3, 'o');
      l.rect(6, 11, 14, 8, 'o');
      l.rect(17, 11, 3, 8, 'O');
      l.rect(11, 22, 4, 9, 'c');
      l.rect(6, 31, 14, 3, 'c');
    });
    k.rect(8, 5, 2, 5, 'w');
    return k.g;
  },

  /** The big bottle to re-order. */
  bottle: (kit) => {
    const k = kit(28, 50);
    k.layer((l) => {
      l.rect(10, 2, 8, 5, 'd');
      l.rect(11, 7, 6, 10, 'o');
      l.rect(5, 17, 18, 30, 'o');
      l.rect(19, 17, 4, 30, 'O');
      l.rect(6, 26, 15, 12, 'w');
      l.rect(9, 29, 9, 2, 'r');
      l.rect(9, 33, 9, 1, 'M');
    });
    return k.g;
  },
};

export default sprites;
