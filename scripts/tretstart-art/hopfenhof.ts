// Hopfenhof – a town brewery. Palette: scripts/game-icons.ts.
import type { Sprites } from '../tretstart-art.ts';

const sprites: Sprites = {
  /** Brick house with a hop sign and a copper tank behind glass. */
  brewery: (kit) => {
    const k = kit(56, 46);
    k.layer((l) => {
      l.rect(41, 3, 6, 16, 'O');
      l.rect(40, 3, 8, 2, 'd');
    });
    k.layer((l) => {
      for (let i = 0; i < 11; i++) l.rect(4 + i * 2, 18 - i, 48 - i * 4, 1, 'd');
      l.rect(5, 18, 46, 25, 'o');
      l.rect(47, 18, 4, 25, 'O');
    });
    for (let y = 21; y < 42; y += 4)
      for (let x = 6 + (y % 8 ? 0 : 3); x < 46; x += 7) k.rect(x, y, 4, 1, 'O');
    k.layer((l) => {
      l.rect(9, 22, 19, 14, 'l');
      l.disk(18, 31, 5, 'n', 'N');
      l.rect(16, 22, 4, 5, 'n');
    });
    k.layer((l) => {
      l.rect(33, 27, 10, 16, 'N');
      l.put(40, 35, 'y');
    });
    k.layer((l) => l.disk(28, 14, 3.5, 'g', 'G'));
    return k.g;
  },

  /** A full glass with foam. */
  glass: (kit) => {
    const k = kit(34, 42);
    k.layer((l) => {
      l.rect(23, 15, 8, 3, 'l');
      l.rect(28, 15, 3, 17, 'l');
      l.rect(23, 29, 8, 3, 'l');
    });
    k.layer((l) => {
      l.rect(5, 10, 19, 29, 'y');
      l.rect(20, 10, 4, 29, 'Y');
      l.rect(5, 37, 19, 2, 'l');
    });
    k.layer((l) => {
      l.disk(8, 9, 4.5, 'w');
      l.disk(15, 7, 5, 'w');
      l.disk(21, 9, 4.5, 'w');
      l.rect(5, 9, 19, 5, 'w');
      l.rect(7, 13, 3, 4, 'w');
    });
    for (const x of [9, 14]) k.rect(x, 20, 2, 14, 'o');
    return k.g;
  },

  /** A row of identical grey cans. */
  cans: (kit) => {
    const k = kit(58, 30);
    for (let i = 0; i < 4; i++)
      k.layer((l) => {
        const x = 3 + i * 14;
        l.rect(x + 1, 3, 9, 2, 'M');
        l.rect(x, 5, 11, 20, 'm');
        l.rect(x + 8, 5, 3, 20, 'M');
        l.rect(x, 11, 11, 7, 'w');
        l.rect(x + 2, 14, 7, 1, 'd');
        l.rect(x + 1, 25, 9, 2, 'M');
      });
    return k.g;
  },

  /** Two hop cones and a leaf. */
  hops: (kit) => {
    const k = kit(38, 34);
    k.layer((l) => l.rect(5, 4, 28, 2, 'G'));
    for (const [x, y] of [
      [11, 8],
      [26, 11],
    ])
      k.layer((l) => {
        l.rect(x, y - 4, 2, 4, 'G');
        l.disk(x + 1, y + 6, 6.5, 'g');
        l.disk(x + 1, y + 12, 4.5, 'g');
        for (let r = 0; r < 4; r++)
          for (let i = -4 + r; i <= 4 - r; i += 3) l.rect(x + 1 + i, y + 3 + r * 4, 2, 1, 'G');
      });
    return k.g;
  },

  /** A copper brewing kettle with steam. */
  kettle: (kit) => {
    const k = kit(42, 42);
    k.layer((l) => {
      l.rect(9, 34, 4, 5, 'd');
      l.rect(29, 34, 4, 5, 'd');
    });
    k.layer((l) => {
      l.rect(18, 8, 6, 8, 'n');
      l.disk(21, 24, 13, 'o', 'O');
      l.rect(8, 24, 26, 11, 'o');
      l.rect(29, 24, 5, 11, 'O');
      l.rect(8, 23, 26, 2, 'O');
    });
    k.layer((l) => {
      l.disk(21, 29, 3, 'w');
      l.rect(21, 27, 1, 2, 'r');
    });
    for (const [x, y] of [
      [19, 4],
      [24, 3],
    ])
      k.layer((l) => l.disk(x, y, 2, 'm'));
    k.rect(13, 16, 2, 5, 'y');
    return k.g;
  },
};

export default sprites;
