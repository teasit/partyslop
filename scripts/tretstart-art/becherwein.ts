// Becherwein – wine sold by the sealed, single-serve cup. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** A stemless wine cup with red wine, top left at (x, y), 20 × 30. */
function cup(k: Kit, x: number, y: number, lid: boolean) {
  k.layer((l) => {
    for (let j = 0; j < 22; j++) {
      const inset = j < 14 ? 0 : Math.floor((j - 13) / 2);
      l.rect(x + inset, y + j, 20 - 2 * inset, 1, j < 6 ? 'l' : 'r');
      l.rect(x + 17 - inset, y + j, 3, 1, j < 6 ? 'c' : 'R');
    }
    l.rect(x + 8, y + 22, 4, 4, 'l');
    l.rect(x + 3, y + 26, 14, 3, 'l');
    l.rect(x + 14, y + 26, 3, 3, 'c');
  });
  k.put(x + 3, y + 8, 'w');
  k.put(x + 3, y + 9, 'w');
  k.put(x + 4, y + 11, 'w');
  if (lid)
    k.layer((l) => {
      l.rect(x - 1, y - 3, 22, 3, 'm');
      l.rect(x + 18, y - 3, 3, 3, 'M');
      l.rect(x + 20, y - 5, 4, 2, 'y');
    });
}

const sprites: Sprites = {
  /** The product: a sealed cup of red wine. */
  becher: (kit) => {
    const k = kit(32, 42);
    cup(k, 5, 9, true);
    return k.g;
  },

  /** Peeling the lid off. */
  deckel: (kit) => {
    const k = kit(40, 44);
    cup(k, 5, 12, false);
    k.layer((l) => {
      l.paste(14, 3, [
        '......mmmmmmmmmm',
        '....mmmmmmmmmmMM',
        '..mmmmmmmmMMMM..',
        'mmmmmmMMMM......',
      ]);
      l.rect(30, 1, 5, 2, 'y');
    });
    k.put(34, 8, '*');
    k.put(3, 6, '*');
    return k.g;
  },

  /** The problem: a whole bottle, a corkscrew and a broken glass. */
  flasche: (kit) => {
    const k = kit(56, 46);
    k.layer((l) => {
      l.rect(9, 2, 4, 3, 'n');
      l.rect(8, 5, 6, 10, 'G');
      l.rect(5, 15, 12, 26, 'G');
      l.rect(13, 15, 4, 26, 'D');
      l.rect(5, 22, 12, 10, 'w');
      l.rect(13, 22, 4, 10, 'm');
    });
    k.layer((l) => {
      l.rect(24, 12, 10, 3, 'N');
      l.rect(28, 15, 2, 4, 'M');
      l.paste(27, 19, ['.mm.', 'm...', '.mm.', '...m', '.mm.', 'm...', '.mm.', '..m.']);
    });
    k.layer((l) => {
      l.paste(38, 20, [
        'l.....l..l',
        'll...ll.ll',
        'lll.lllllc',
        'llllllllcc',
        '.llllllcc.',
        '..llllcc..',
      ]);
      l.rect(42, 26, 2, 10, 'l');
      l.rect(38, 36, 10, 2, 'l');
    });
    for (const [x, y] of [
      [50, 30],
      [52, 34],
      [49, 38],
      [36, 40],
    ])
      k.put(x, y, 'l');
    return k.g;
  },
};

export default sprites;
