// Glastörtchen – cupcakes layered in screw-top jars, shipped by post. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';
import { coin } from './_parts.ts';

/** Mason jar with cake and frosting layers, top left at (x, y), 22 × 32. */
function jar(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x + 2, y, 18, 5, 'm');
    l.rect(x + 2, y + 3, 18, 2, 'M');
    for (let i = x + 4; i < x + 20; i += 3) l.rect(i, y + 1, 1, 2, 'M');
  });
  k.layer((l) => {
    l.rect(x, y + 5, 22, 27, 'l');
    l.rect(x + 1, y + 8, 20, 6, 'p');
    l.rect(x + 1, y + 14, 20, 6, 'n');
    l.rect(x + 1, y + 20, 20, 4, 'w');
    l.rect(x + 1, y + 24, 20, 7, 'n');
    l.rect(x + 1, y + 13, 20, 1, 'P');
    l.rect(x + 1, y + 23, 20, 1, 'm');
    l.rect(x + 1, y + 30, 20, 1, 'N');
    l.rect(x + 18, y + 6, 2, 25, 'c');
    l.rect(x + 3, y + 7, 1, 22, 'w');
  });
  k.put(x + 8, y + 10, 'y');
  k.put(x + 13, y + 9, 'c');
  k.put(x + 11, y + 11, 'w');
}

const sprites: Sprites = {
  jar: (kit) => {
    const k = kit(28, 38);
    jar(k, 3, 3);
    return k.g;
  },

  /** A classic cupcake: paper cup, pink swirl, cherry. */
  cupcake: (kit) => {
    const k = kit(30, 34);
    k.layer((l) => {
      l.disk(15, 15, 9, 'p', 'P');
      l.disk(15, 10, 6, 'p', 'P');
      l.disk(15, 6, 3.5, 'p');
    });
    k.layer((l) => l.disk(17, 3.5, 2.5, 'r', 'R'));
    k.layer((l) => {
      for (let j = 0; j < 9; j++)
        l.rect(6 + Math.floor(j / 3), 21 + j, 18 - 2 * Math.floor(j / 3), 1, 'b');
      for (let i = 8; i < 23; i += 3) l.rect(i, 22, 1, 7, 'B');
    });
    return k.g;
  },

  /** The problem: an open shipping box with a squashed, smeared cupcake. */
  squashed: (kit) => {
    const k = kit(48, 34);
    k.layer((l) => {
      l.rect(3, 12, 42, 19, 'n');
      l.rect(3, 12, 42, 3, 'N');
      l.rect(36, 15, 9, 16, 'N');
    });
    k.layer((l) => {
      l.rect(12, 16, 20, 5, 'p');
      l.rect(10, 19, 8, 3, 'P');
      l.rect(14, 20, 14, 5, 'b');
      l.rect(28, 17, 4, 4, 'r');
    });
    for (const [x, y] of [
      [8, 9],
      [34, 8],
      [37, 11],
      [6, 13],
      [40, 13],
    ])
      k.put(x, y, 'p');
    k.paste(16, 2, ['k...k.', '.k.k..', '..k...', '.k.k..', 'k...k.']);
    return k.g;
  },

  /** The reveal: a jar with a coin dropping on it – one dollar per jar. */
  royalty: (kit) => {
    const k = kit(44, 42);
    jar(k, 3, 8);
    coin(k, 34, 10, 6);
    coin(k, 36, 26, 4.5);
    k.paste(31, 2, ['*.*', '.*.', '*.*']);
    return k.g;
  },
};

export default sprites;
