// Omas Blech – cakes baked by pensioners, sent by post. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** A granny with a grey bun and an apron, top left at (x, y), 16 × 30. */
function granny(k: Kit, x: number, y: number, dress: string, shade: string) {
  k.layer((l) => {
    l.disk(x + 8, y + 3, 3, 'm', 'M');
    l.disk(x + 8, y + 9, 5, 's', 'S');
    l.rect(x + 3, y + 5, 10, 3, 'm');
    l.rect(x + 2, y + 14, 12, 12, dress);
    l.rect(x + 11, y + 14, 3, 12, shade);
    l.rect(x + 5, y + 16, 6, 9, 'w');
    l.rect(x + 4, y + 26, 3, 4, 'd');
    l.rect(x + 9, y + 26, 3, 4, 'd');
  });
  k.put(x + 6, y + 9, 'd');
  k.put(x + 10, y + 9, 'd');
}

const sprites: Sprites = {
  /** A layer cake with cherries. */
  cake: (kit) => {
    const k = kit(46, 38);
    k.layer((l) => {
      l.rect(3, 31, 40, 3, 'm');
    });
    k.layer((l) => {
      l.rect(7, 13, 32, 18, 'n');
      l.rect(33, 13, 6, 18, 'N');
      l.rect(7, 20, 32, 3, 'w');
      l.rect(7, 11, 32, 4, 'p');
      for (const x of [10, 18, 26, 34]) l.rect(x, 15, 3, 2, 'p');
    });
    for (const x of [13, 23, 33]) k.layer((l) => l.disk(x, 8, 2.5, 'r', 'R'));
    return k.g;
  },

  granny: (kit) => {
    const k = kit(22, 36);
    granny(k, 3, 3, 'u', 'U');
    return k.g;
  },

  /** The bakery crew. */
  crew: (kit) => {
    const k = kit(56, 36);
    granny(k, 2, 3, 'u', 'U');
    granny(k, 20, 3, 'b', 'B');
    granny(k, 38, 3, 'g', 'G');
    return k.g;
  },

  /** The problem: a lonely armchair. */
  chair: (kit) => {
    const k = kit(44, 40);
    k.layer((l) => {
      l.rect(9, 4, 26, 22, 'b');
      l.rect(30, 4, 5, 22, 'B');
      l.rect(4, 16, 8, 16, 'b');
      l.rect(32, 16, 8, 16, 'B');
      l.rect(11, 22, 22, 10, 'c');
      l.rect(7, 32, 4, 4, 'N');
      l.rect(33, 32, 4, 4, 'N');
    });
    return k.g;
  },
};

export default sprites;
