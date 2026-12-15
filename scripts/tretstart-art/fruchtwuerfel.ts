// Fruchtwürfel – a small fruit cube that flavours a glass of water. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** A cube seen from the front with a lighter top, top left at (x, y), size s. */
function cube(k: Kit, x: number, y: number, s: number, c: string, shade: string) {
  k.layer((l) => {
    l.rect(x, y + 3, s, s, c);
    l.rect(x + s - 3, y + 3, 3, s, shade);
    l.rect(x + 2, y, s, 3, 'w');
    l.rect(x + 2, y + 5, 3, 3, 'w');
  });
}

/** A glass of water, top left at (x, y), 20 × 30, filled with `c`. */
function glass(k: Kit, x: number, y: number, c: string, shade: string) {
  k.layer((l) => {
    l.rect(x, y, 20, 30, 'l');
    l.rect(x, y + 7, 20, 23, c);
    l.rect(x + 16, y + 7, 4, 23, shade);
    l.rect(x + 3, y + 10, 2, 8, 'w');
  });
}

const sprites: Sprites = {
  cube: (kit) => {
    const k = kit(32, 32);
    cube(k, 5, 5, 20, 'p', 'P');
    return k.g;
  },

  /** The cube dissolves: glass turning pink, bubbles. */
  fizz: (kit) => {
    const k = kit(30, 40);
    glass(k, 5, 7, 'p', 'P');
    for (const [x, y] of [
      [10, 20],
      [14, 16],
      [18, 24],
      [12, 28],
      [17, 31],
    ])
      k.put(x, y, 'w');
    cube(k, 10, 26, 8, 'r', 'R');
    return k.g;
  },

  /** Plain water. */
  water: (kit) => {
    const k = kit(30, 40);
    glass(k, 5, 7, 'c', 'C');
    return k.g;
  },

  /** The problem: sugary soft drinks in plastic bottles. */
  plastic: (kit) => {
    const k = kit(54, 44);
    for (const [x, c, s] of [
      [4, 'o', 'O'],
      [20, 'n', 'N'],
      [36, 'g', 'G'],
    ] as const)
      k.layer((l) => {
        l.rect(x + 4, 3, 6, 4, 'r');
        l.rect(x + 3, 7, 8, 5, 'l');
        l.rect(x, 12, 14, 28, c);
        l.rect(x + 11, 12, 3, 28, s);
        l.rect(x, 20, 14, 8, 'w');
      });
    return k.g;
  },
};

export default sprites;
