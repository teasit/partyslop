// Rundumhörer – headphones that measure your ears for 3D sound. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** A head seen from the front, centre (cx, cy), with flat ears. */
function head(k: Kit, cx: number, cy: number) {
  k.layer((l) => {
    l.rect(cx - 12, cy - 3, 3, 7, 'S');
    l.rect(cx + 9, cy - 3, 3, 7, 'S');
    l.disk(cx, cy, 10, 's', 'S');
    l.rect(cx - 9, cy - 10, 18, 5, 'N');
    l.rect(cx - 10, cy - 7, 3, 4, 'N');
    l.rect(cx + 7, cy - 7, 3, 4, 'N');
  });
  k.rect(cx - 5, cy - 1, 2, 2, 'k');
  k.rect(cx + 3, cy - 1, 2, 2, 'k');
  k.rect(cx - 3, cy + 5, 6, 1, 'k');
}

const sprites: Sprites = {
  /** The headphones: wide band, two big cups with a ring of small drivers. */
  phones: (kit) => {
    const k = kit(48, 44);
    k.layer((l) => {
      l.disk(24, 22, 19, 'D');
      l.disk(24, 23, 15, '.');
    });
    // cut the lower half of the band away
    for (let y = 24; y < 44; y++) for (let x = 0; x < 48; x++) k.put(x, y, '.');
    for (const x of [3, 33])
      k.layer((l) => {
        l.rect(x, 20, 12, 20, 'c');
        l.rect(x + 9, 20, 3, 20, 'C');
        l.rect(x, 37, 12, 3, 'C');
        l.rect(x + 2, 22, 7, 14, 'd');
        for (const [dx, dy] of [
          [3, 23],
          [6, 23],
          [3, 27],
          [6, 27],
          [3, 31],
          [6, 31],
          [3, 34],
          [6, 34],
        ])
          l.put(x + dx, dy, 'y');
      });
    return k.g;
  },

  /** The problem: a head, the sound stuck as one dot in the middle. */
  flat: (kit) => {
    const k = kit(40, 36);
    head(k, 20, 19);
    k.layer((l) => l.disk(20, 15, 2.5, 'r', 'R'));
    return k.g;
  },

  /** The promise: the same head, sound sources all around it. */
  around: (kit) => {
    const k = kit(56, 44);
    head(k, 28, 23);
    const dots: [number, number, string, string][] = [
      [6, 8, 'p', 'P'],
      [28, 4, 'y', 'Y'],
      [50, 8, 'g', 'G'],
      [4, 30, 'o', 'O'],
      [52, 30, 'c', 'C'],
    ];
    for (const [x, y, a, b] of dots) k.layer((l) => l.disk(x, y, 3, a, b));
    for (const [x, y] of [
      [11, 12],
      [14, 15],
      [45, 12],
      [42, 15],
      [28, 9],
      [10, 29],
      [46, 29],
    ])
      k.put(x, y, 'w');
    return k.g;
  },
};

export default sprites;
