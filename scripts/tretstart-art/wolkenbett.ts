// Wolkenbett – a foam mattress shipped rolled up in a box. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** Mattress seen from the side, top left at (x, y), w × 9: three foam layers. */
function mattress(k: Kit, x: number, y: number, w: number) {
  k.layer((l) => {
    l.rect(x, y, w, 3, 'w');
    l.rect(x, y + 3, w, 3, 'l');
    l.rect(x, y + 6, w, 3, 'b');
    l.rect(x + w - 2, y, 2, 9, 'm');
  });
}

const sprites: Sprites = {
  /** The product: an open box, the mattress springs up out of it. */
  box: (kit) => {
    const k = kit(50, 46);
    k.layer((l) => {
      l.rect(8, 24, 34, 20, 'n');
      l.rect(34, 24, 8, 20, 'N');
      l.rect(2, 20, 12, 5, 'n');
      l.rect(36, 20, 12, 5, 'N');
      l.rect(21, 30, 8, 4, 'y');
    });
    k.layer((l) => {
      l.rect(14, 6, 7, 20, 'w');
      l.rect(21, 6, 7, 20, 'l');
      l.rect(28, 6, 7, 20, 'b');
      l.rect(33, 6, 2, 20, 'B');
      l.rect(15, 4, 19, 2, 'w');
      l.rect(28, 4, 6, 2, 'b');
    });
    for (const [x, y, w] of [
      [3, 8, 6],
      [4, 13, 5],
      [40, 8, 6],
      [40, 13, 5],
    ])
      k.rect(x, y, w, 1, 'c');
    k.paste(22, 0, ['^.^', '.*.']);
    return k.g;
  },

  /** A bed with a sleeping person and a moon. */
  bed: (kit) => {
    const k = kit(56, 38);
    k.layer((l) => {
      l.rect(2, 14, 5, 22, 'n');
      l.rect(49, 22, 5, 14, 'n');
      l.rect(2, 30, 52, 4, 'N');
    });
    mattress(k, 6, 21, 44);
    k.layer((l) => {
      l.rect(8, 15, 10, 6, 'w');
      l.disk(14, 13, 3.6, 's', 'S');
      l.rect(17, 15, 31, 7, 'u');
      l.rect(17, 20, 31, 2, 'U');
    });
    k.paste(22, 3, ['ccc.....', '..c.ccc.', '.c....c.', 'ccc..c..', '.....ccc']);
    k.paste(40, 2, ['.^.....', '^*^....', '.^...^.', '.....*.', '.....^.']);
    return k.g;
  },

  /** The problem: a showroom of stacked mattresses with price tags. */
  shop: (kit) => {
    const k = kit(62, 44);
    const stack = (x: number, n: number) => {
      for (let i = 0; i < n; i++) mattress(k, x, 40 - 9 * (i + 1), 18);
    };
    stack(2, 3);
    stack(22, 4);
    stack(42, 2);
    for (const [x, y] of [
      [14, 9],
      [34, 1],
      [54, 18],
    ])
      k.layer((l) => {
        l.rect(x, y, 7, 5, 'y');
        l.put(x + 5, y + 1, 'Y');
        l.rect(x + 1, y + 2, 3, 1, 'Y');
      });
    k.paste(8, 0, ['.r.', '.r.', '.r.', '...', '.r.']);
    return k.g;
  },
};

export default sprites;
