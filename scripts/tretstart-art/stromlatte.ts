// Stromlatte – an electric longboard with a hand remote. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** Side view of the board, top left at (x, y), 48 × 14. */
function board(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x + 8, y + 6, 6, 3, 'm');
    l.rect(x + 34, y + 6, 6, 3, 'm');
  });
  k.layer((l) => {
    l.rect(x + 2, y + 2, 44, 3, 'D');
    l.rect(x, y + 1, 3, 2, 'D');
    l.rect(x + 45, y + 1, 3, 2, 'D');
    l.rect(x + 2, y + 4, 44, 1, 'd');
    l.rect(x + 16, y + 5, 16, 3, 'u');
    l.rect(x + 16, y + 7, 16, 1, 'U');
    l.rect(x + 22, y + 6, 4, 1, 'g');
  });
  k.layer((l) => {
    l.disk(x + 9.5, y + 10.5, 3, 'o', 'O');
    l.disk(x + 38.5, y + 10.5, 3, 'o', 'O');
  });
  k.rect(x + 9, y + 10, 2, 2, 'M');
  k.rect(x + 38, y + 10, 2, 2, 'M');
}

/** Hand remote with a thumb wheel, top left at (x, y), 10 × 20. */
function remote(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x + 1, y + 2, 8, 18, 'D');
    l.rect(x + 7, y + 2, 2, 18, 'd');
    l.rect(x + 2, y + 1, 6, 1, 'D');
  });
  k.layer((l) => {
    l.rect(x + 3, y, 4, 6, 'u');
    l.rect(x + 3, y + 2, 4, 1, 'U');
    l.rect(x + 3, y + 4, 4, 1, 'U');
  });
  k.put(x + 4, y + 9, 'g');
  k.put(x + 5, y + 9, 'g');
}

const sprites: Sprites = {
  /** The product: the board with motor and battery, speed lines behind it. */
  board: (kit) => {
    const k = kit(60, 24);
    for (const [x, y, w] of [
      [1, 6, 6],
      [3, 9, 4],
      [0, 12, 7],
    ])
      k.rect(x, y, w, 1, 'c');
    board(k, 9, 5);
    return k.g;
  },

  remote: (kit) => {
    const k = kit(22, 28);
    remote(k, 6, 3);
    k.put(2, 4, 'y');
    k.put(3, 3, 'y');
    k.put(18, 4, 'y');
    k.put(19, 3, 'y');
    return k.g;
  },

  /** Wall plug and charging cable with a lightning bolt. */
  plug: (kit) => {
    const k = kit(32, 34);
    k.layer((l) => {
      l.rect(3, 3, 16, 18, 'w');
      l.rect(15, 3, 4, 18, 'm');
      l.rect(7, 8, 2, 5, 'D');
      l.rect(13, 8, 2, 5, 'D');
    });
    k.layer((l) => {
      l.rect(9, 21, 4, 8, 'D');
      l.rect(13, 27, 16, 3, 'D');
    });
    k.paste(21, 5, ['..yy', '.yy.', 'yyyy', '..y.', '.y..', 'y...']);
    return k.g;
  },

  /** The problem: a steep hill with a sweating walker and the office far away. */
  hill: (kit) => {
    const k = kit(64, 44);
    k.layer((l) => {
      for (let x = 2; x < 62; x++) {
        const top = Math.max(10, Math.round(40 - (x - 2) * 0.55));
        l.rect(x, top, 1, 42 - top, x > 40 ? 'g' : 'G');
      }
    });
    k.layer((l) => {
      l.rect(48, 0, 12, 11, 'b');
      l.rect(56, 0, 4, 11, 'B');
      for (const y of [2, 5, 8]) {
        l.put(50, y, 'l');
        l.put(53, y, 'l');
      }
    });
    k.layer((l) => {
      l.disk(17, 20, 3, 's', 'S');
      l.rect(15, 24, 5, 7, 'r');
      l.rect(15, 31, 2, 4, 'D');
      l.rect(18, 31, 2, 3, 'D');
    });
    k.put(21, 18, 'c');
    k.put(22, 20, 'c');
    k.put(13, 19, 'c');
    return k.g;
  },

  /** The reveal: a rental-style e-scooter, the product that came at the end. */
  scooter: (kit) => {
    const k = kit(44, 46);
    k.layer((l) => {
      l.rect(30, 4, 3, 34, 'm');
      l.rect(25, 3, 13, 3, 'D');
      l.rect(6, 36, 28, 4, 'D');
      l.rect(6, 38, 28, 2, 'd');
    });
    k.layer((l) => {
      l.disk(8.5, 40.5, 4, 'D', 'k');
      l.disk(33.5, 40.5, 4, 'D', 'k');
    });
    k.layer((l) => {
      l.disk(8.5, 40.5, 1.5, 'm');
      l.disk(33.5, 40.5, 1.5, 'm');
    });
    k.put(31, 8, 'y');
    return k.g;
  },
};

export default sprites;
