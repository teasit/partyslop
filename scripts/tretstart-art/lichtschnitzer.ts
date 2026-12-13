// Lichtschnitzer – a desktop laser cutter that cuts and engraves wood. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** Wooden board with an engraved heart, top left at (x, y), 22 × 14. */
function plank(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x, y, 22, 14, 'o');
    l.rect(x, y + 12, 22, 2, 'O');
    l.rect(x + 20, y, 2, 14, 'O');
  });
  k.paste(x + 6, y + 3, ['.NN.NN.', 'NNNNNNN', 'NNNNNNN', '.NNNNN.', '..NNN..', '...N...']);
}

const sprites: Sprites = {
  /** The product: a white box with a tinted glass lid, red beam onto a board inside. */
  laser: (kit) => {
    const k = kit(52, 40);
    k.layer((l) => {
      l.rect(3, 14, 46, 22, 'w');
      l.rect(42, 14, 7, 22, 'm');
      l.rect(3, 34, 46, 2, 'M');
      l.rect(5, 4, 42, 10, 'D');
      l.rect(7, 6, 38, 6, 'u');
      l.rect(7, 10, 38, 2, 'U');
      l.rect(9, 7, 8, 1, 'l');
    });
    k.layer((l) => {
      l.rect(8, 16, 32, 14, 'd');
      l.rect(12, 24, 24, 5, 'o');
      l.rect(12, 28, 24, 1, 'O');
      l.rect(14, 16, 20, 2, 'M');
      l.rect(21, 18, 4, 3, 'm');
    });
    k.rect(22, 21, 2, 4, 'r');
    k.put(21, 24, 'y');
    k.put(24, 24, 'y');
    k.layer((l) => l.disk(44, 20, 2, 'c', 'C'));
    return k.g;
  },

  plank: (kit) => {
    const k = kit(28, 20);
    plank(k, 3, 3);
    return k.g;
  },

  /** Laptop with a heart outline on the screen. */
  laptop: (kit) => {
    const k = kit(42, 32);
    k.layer((l) => {
      l.rect(7, 2, 28, 20, 'D');
      l.rect(9, 4, 24, 16, 'l');
      l.rect(2, 22, 38, 5, 'm');
      l.rect(2, 25, 38, 2, 'M');
    });
    k.paste(15, 7, ['.bb.bb.', 'b..b..b', 'b.....b', '.b...b.', '..b.b..', '...b...']);
    k.paste(26, 13, ['k.', 'kk', 'kw']);
    return k.g;
  },

  /** The problem: a hand saw stuck in a plank, sawdust. */
  saw: (kit) => {
    const k = kit(54, 40);
    k.layer((l) => {
      l.rect(2, 26, 50, 8, 'o');
      l.rect(2, 32, 50, 2, 'O');
    });
    k.layer((l) => {
      for (let j = 0; j < 22; j++) {
        const w = 6 + Math.round(j * 0.25);
        l.rect(14 + j, 6 + j, w, 2, 'm');
        l.put(14 + j + w - 1, 6 + j, 'M');
      }
      for (let j = 0; j < 22; j += 2) l.put(14 + j, 7 + j, 'M');
    });
    for (let j = 0; j < 18; j += 2) k.put(13 + j, 8 + j, 'k');
    k.layer((l) => {
      l.rect(4, 0, 12, 10, 'r');
      l.rect(7, 3, 6, 4, '.');
      l.rect(13, 0, 3, 10, 'R');
    });
    for (const [x, y] of [
      [40, 24],
      [43, 22],
      [46, 25],
      [38, 21],
      [48, 23],
    ])
      k.put(x, y, 'y');
    return k.g;
  },
};

export default sprites;
