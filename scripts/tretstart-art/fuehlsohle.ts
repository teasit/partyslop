// Fühlsohle – a paper-thin sandal: a rubber sole and a lace. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** Sole seen from above, top left at (x, y), 16 × 36. */
function sole(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.disk(x + 8, y + 9, 8, 'd', 'D');
    l.rect(x + 1, y + 9, 14, 18, 'd');
    l.rect(x + 12, y + 9, 3, 18, 'D');
    l.disk(x + 8, y + 28, 7, 'd', 'D');
  });
}

const sprites: Sprites = {
  /** The sandal: sole, toe post, lace around the heel. */
  sandal: (kit) => {
    const k = kit(30, 44);
    sole(k, 7, 4);
    for (let i = 0; i < 12; i++) {
      k.put(14 - Math.round(i / 2), 12 + i, 'o');
      k.put(15 + Math.round(i / 2), 12 + i, 'o');
    }
    k.rect(9, 24, 12, 1, 'o');
    k.rect(8, 25, 1, 6, 'o');
    k.rect(21, 25, 1, 6, 'o');
    k.rect(14, 10, 2, 2, 'y');
    return k.g;
  },

  /** The kit: a sheet of rubber, a lace, scissors. */
  bausatz: (kit) => {
    const k = kit(48, 36);
    k.layer((l) => {
      l.rect(4, 6, 24, 26, 'd');
      l.rect(24, 6, 4, 26, 'D');
    });
    for (let y = 9; y < 30; y += 2) {
      k.put(10 + (y % 4 === 1 ? 0 : 1), y, 'w');
      k.put(20 - (y % 4 === 1 ? 0 : 1), y, 'w');
    }
    k.layer((l) => {
      l.rect(32, 5, 12, 2, 'o');
      l.rect(42, 5, 2, 8, 'o');
      l.rect(32, 11, 12, 2, 'o');
      l.rect(32, 11, 2, 5, 'O');
    });
    k.layer((l) => {
      l.disk(35, 28, 3, 'r');
      l.disk(42, 28, 3, 'r');
      for (let i = 0; i < 10; i++) {
        l.put(36 + Math.round(i / 2), 25 - i, 'm');
        l.put(41 - Math.round(i / 2), 25 - i, 'm');
      }
    });
    return k.g;
  },

  /** The problem: a thick, padded running shoe. */
  klotz: (kit) => {
    const k = kit(48, 30);
    k.layer((l) => {
      l.rect(4, 19, 40, 7, 'w');
      l.rect(4, 24, 40, 2, 'm');
    });
    k.layer((l) => {
      l.rect(5, 8, 16, 11, 'b');
      l.rect(21, 12, 14, 7, 'b');
      l.rect(35, 15, 8, 4, 'b');
      l.rect(5, 17, 38, 2, 'B');
      l.rect(21, 12, 2, 5, 'w');
      l.rect(25, 13, 2, 4, 'w');
      l.rect(29, 14, 2, 3, 'w');
    });
    return k.g;
  },
};

export default sprites;
