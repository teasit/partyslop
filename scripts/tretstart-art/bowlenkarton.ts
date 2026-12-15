// Bowlenkarton – five litres of party punch in a bag-in-box. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** A party cup, top left at (x, y), 12 × 14. */
function cup(k: Kit, x: number, y: number, drink: string, shade: string) {
  k.layer((l) => {
    for (let j = 0; j < 14; j++) {
      const inset = Math.floor(j / 5);
      l.rect(x + inset, y + j, 12 - 2 * inset, 1, j < 3 ? drink : 'r');
      l.put(x + 11 - inset, y + j, j < 3 ? shade : 'R');
    }
    l.rect(x, y, 12, 1, 'w');
  });
}

const sprites: Sprites = {
  /** The box: loud colours, a tap at the bottom, a boom-box face. */
  karton: (kit) => {
    const k = kit(48, 46);
    k.layer((l) => {
      l.rect(5, 6, 38, 34, 'u');
      l.rect(37, 6, 6, 34, 'U');
      l.rect(5, 6, 38, 5, 'p');
      l.rect(37, 6, 6, 5, 'P');
      l.rect(16, 2, 16, 4, 'U');
      l.rect(18, 3, 12, 2, 'd');
    });
    k.layer((l) => {
      l.disk(15, 23, 6, 'y', 'Y');
      l.disk(31, 23, 6, 'y', 'Y');
    });
    k.layer((l) => {
      l.disk(15, 23, 2.5, 'D');
      l.disk(31, 23, 2.5, 'D');
    });
    k.layer((l) => {
      l.rect(20, 33, 6, 4, 'w');
      l.rect(22, 37, 3, 3, 'r');
    });
    k.put(3, 3, '*');
    k.put(45, 14, '*');
    return k.g;
  },

  /** The tap, close up, with a drop. */
  hahn: (kit) => {
    const k = kit(30, 34);
    k.layer((l) => {
      l.rect(3, 4, 12, 20, 'u');
      l.rect(3, 4, 12, 3, 'p');
    });
    k.layer((l) => {
      l.rect(15, 11, 9, 6, 'w');
      l.rect(20, 17, 4, 5, 'w');
      l.rect(22, 11, 2, 11, 'm');
      l.rect(17, 7, 5, 4, 'r');
    });
    k.layer((l) => l.disk(22, 28, 2.2, 'p', 'P'));
    return k.g;
  },

  becher: (kit) => {
    const k = kit(34, 22);
    cup(k, 3, 4, 'p', 'P');
    cup(k, 19, 4, 'c', 'C');
    return k.g;
  },

  /** The problem: bottles, juice cartons and a sticky bucket. */
  chaos: (kit) => {
    const k = kit(60, 40);
    k.layer((l) => {
      l.rect(4, 6, 5, 8, 'G');
      l.rect(2, 14, 9, 20, 'g');
      l.rect(8, 14, 3, 20, 'G');
    });
    k.layer((l) => {
      l.rect(14, 12, 10, 22, 'o');
      l.rect(21, 12, 3, 22, 'O');
      l.rect(14, 9, 10, 3, 'w');
    });
    k.layer((l) => {
      l.rect(30, 16, 22, 18, 'b');
      l.rect(47, 16, 5, 18, 'B');
      l.rect(30, 16, 22, 4, 'p');
      l.rect(28, 14, 26, 2, 'M');
    });
    k.layer((l) => {
      l.rect(40, 4, 2, 13, 'n');
      l.rect(38, 2, 6, 3, 'N');
    });
    for (const [x, y] of [
      [26, 30],
      [27, 33],
      [54, 28],
      [56, 33],
      [55, 34],
      [12, 36],
      [13, 36],
      [36, 37],
      [37, 37],
    ])
      k.put(x, y, 'p');
    return k.g;
  },
};

export default sprites;
