// Gutscheinkater – buys and resells unwanted gift cards. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** A gift card with a ribbon and a bow. */
function card(k: Kit, x: number, y: number, c: string, C: string) {
  k.layer((l) => {
    l.rect(x, y, 30, 19, c);
    l.rect(x, y + 17, 30, 2, C);
  });
  k.rect(x + 7, y, 3, 19, 'y');
  k.rect(x, y + 6, 30, 3, 'y');
  k.rect(x + 4, y + 4, 3, 3, 'Y');
  k.rect(x + 10, y + 4, 3, 3, 'Y');
  k.rect(x + 15, y + 12, 11, 2, 'w');
}

const sprites: Sprites = {
  /** One gift card with cat ears and a face. */
  gutschein: (kit) => {
    const k = kit(44, 34);
    k.layer((l) => {
      for (let i = 0; i < 6; i++) {
        l.rect(8, 4 + i, i + 2, 1, 'r');
        l.rect(34 - i, 4 + i, i + 2, 1, 'r');
      }
      l.rect(5, 10, 34, 20, 'r');
      l.rect(5, 28, 34, 2, 'R');
    });
    k.rect(5, 24, 34, 2, 'y');
    k.rect(14, 14, 3, 4, 'k');
    k.rect(27, 14, 3, 4, 'k');
    k.rect(14, 14, 1, 1, 'w');
    k.rect(27, 14, 1, 1, 'w');
    k.rect(20, 18, 4, 2, 'p');
    k.rect(7, 18, 5, 1, 'w');
    k.rect(32, 18, 5, 1, 'w');
    k.rect(7, 21, 5, 1, 'w');
    k.rect(32, 21, 5, 1, 'w');
    return k.g;
  },

  /** The problem: an open drawer full of forgotten gift cards. */
  schublade: (kit) => {
    const k = kit(54, 44);
    card(k, 5, 10, 'b', 'B');
    card(k, 19, 4, 'g', 'G');
    k.layer((l) => {
      l.rect(3, 22, 48, 18, 'n');
      l.rect(3, 37, 48, 3, 'N');
    });
    k.rect(6, 25, 42, 1, 'N');
    k.layer((l) => l.rect(22, 29, 10, 4, 'y'));
    return k.g;
  },

  /** The buyer's shopping bag. */
  tuete: (kit) => {
    const k = kit(34, 42);
    k.layer((l) => {
      l.rect(11, 4, 12, 2, 'N');
      l.rect(11, 4, 2, 10, 'N');
      l.rect(21, 4, 2, 10, 'N');
    });
    k.layer((l) => {
      l.rect(5, 13, 24, 25, 'o');
      l.rect(25, 13, 4, 25, 'O');
    });
    k.disk(15, 25, 6, 'w');
    k.rect(12, 22, 2, 2, 'r');
    k.rect(17, 27, 2, 2, 'r');
    for (let i = 0; i < 7; i++) k.rect(18 - i, 22 + i, 1, 1, 'r');
    return k.g;
  },
};

export default sprites;
