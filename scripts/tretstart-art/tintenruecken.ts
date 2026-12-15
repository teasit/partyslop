// Tintenrücken – a phone case with an e-paper screen on the back. Palette: scripts/game-icons.ts.
import type { Sprites } from '../tretstart-art.ts';

const sprites: Sprites = {
  /** Back of the phone: case with an e-paper page, camera hole on top. */
  huelle: (kit) => {
    const k = kit(32, 50);

    k.layer((l) => {
      l.rect(3, 3, 26, 44, 'D');
      l.rect(26, 3, 3, 44, 'k');
    });
    k.disk(8, 8, 2.5, 'b', 'B');
    k.put(12, 8, 'y');
    k.rect(6, 13, 19, 31, 'w');
    k.rect(8, 15, 9, 3, 'd');
    for (const [y, n] of [
      [21, 15],
      [24, 13],
      [27, 15],
      [30, 10],
    ])
      k.rect(8, y, n, 1, 'M');
    k.paste(9, 34, [
      'k.kk.k.kkk.k',
      'k.kk.k.kkk.k',
      'k.kk.k.kkk.k',
      'k.kk.k.kkk.k',
      'k.kk.k.kkk.k',
      'k.kk.k.kkk.k',
    ]);
    return k.g;
  },

  /** Front of the phone with app icons. */
  handy: (kit) => {
    const k = kit(26, 42);
    k.layer((l) => {
      l.rect(4, 2, 18, 38, 'D');
      l.rect(6, 6, 14, 27, 'b');
      l.rect(11, 4, 4, 1, 'M');
      l.disk(13, 36.5, 1.6, 'M');
    });
    for (const [x, y, c] of [
      [7, 9, 'r'],
      [14, 9, 'y'],
      [7, 17, 'g'],
      [14, 17, 'p'],
      [7, 25, 'o'],
      [14, 25, 'w'],
    ] as [number, number, string][])
      k.rect(x, y, 5, 5, c);
    return k.g;
  },

  /** An almost empty battery. */
  leer: (kit) => {
    const k = kit(50, 30);

    k.layer((l) => {
      l.rect(3, 5, 40, 20, 'm');
      l.rect(43, 11, 4, 8, 'M');
      l.rect(6, 8, 34, 14, 'd');
    });
    k.rect(8, 10, 6, 10, 'r');
    k.rect(8, 18, 6, 2, 'R');
    k.rect(25, 10, 3, 6, 'y');
    k.rect(25, 18, 3, 2, 'y');
    return k.g;
  },
};

export default sprites;
