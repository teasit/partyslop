// Schwungbrett – a curved balance board you twist on. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';
import { person } from './_parts.ts';

/** The curved board seen from the side, left end at (x, y), 36 wide. */
function board(k: Kit, x: number, y: number) {
  k.layer((l) => {
    for (let i = 0; i < 36; i++) {
      const dip = Math.round(6 * Math.sin((i / 35) * Math.PI));
      l.rect(x + i, y + dip, 1, 4, 'o');
      l.put(x + i, y + dip + 3, 'O');
    }
  });
}

const sprites: Sprites = {
  board: (kit) => {
    const k = kit(44, 22);
    board(k, 4, 4);
    k.paste(8, 2, ['*.....', '.*....']);
    k.paste(31, 2, ['.....*', '....*.']);
    return k.g;
  },

  /** Someone twists on the board. */
  twist: (kit) => {
    const k = kit(44, 40);
    person(k, 17, 6, 'p', 'P');
    board(k, 4, 22);
    k.paste(4, 12, ['.ww', 'w..', 'w..', '.ww']);
    k.paste(37, 12, ['ww.', '..w', '..w', 'ww.']);
    return k.g;
  },

  /** The problem: the sofa wins. */
  sofa: (kit) => {
    const k = kit(48, 30);
    k.layer((l) => {
      l.rect(6, 6, 36, 12, 'u');
      l.rect(3, 12, 6, 14, 'U');
      l.rect(39, 12, 6, 14, 'U');
      l.rect(9, 17, 30, 7, 'u');
      l.rect(9, 23, 30, 2, 'U');
      l.rect(23, 17, 1, 6, 'U');
      l.rect(8, 25, 3, 3, 'd');
      l.rect(37, 25, 3, 3, 'd');
    });
    return k.g;
  },
};

export default sprites;
