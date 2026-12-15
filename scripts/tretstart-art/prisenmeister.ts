// Prisenmeister – a smart salt dispenser with a speaker and mood light. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** The dispenser, top left at (x, y), 30 × 42: glass dome with salt, light ring, speaker base, tray. */
function dispenser(k: Kit, x: number, y: number) {
  k.layer((l) => {
    // glass dome full of salt
    l.disk(x + 15, y + 12, 11, 'l', 'c');
    l.rect(x + 4, y + 12, 22, 8, 'l');
    l.rect(x + 21, y + 12, 5, 8, 'c');
  });
  k.layer((l) => {
    l.disk(x + 15, y + 16, 7, 'w', 'm');
    l.rect(x + 8, y + 16, 15, 4, 'w');
    l.rect(x + 19, y + 16, 4, 4, 'm');
  });
  k.put(x + 9, y + 5, 'w');
  k.put(x + 8, y + 7, 'w');
  k.put(x + 8, y + 8, 'w');
  k.layer((l) => {
    // glowing light ring
    l.rect(x + 2, y + 20, 26, 3, 'u');
    for (let i = 0; i < 26; i += 4) {
      l.rect(x + 2 + i, y + 20, 2, 3, 'p');
    }
  });
  k.layer((l) => {
    // speaker body
    l.rect(x + 3, y + 23, 24, 12, 'D');
    l.rect(x + 22, y + 23, 5, 12, 'd');
  });
  for (let r = 0; r < 3; r++) for (let c = 0; c < 5; c++) k.put(x + 7 + c * 3, y + 26 + r * 3, 'M');
  k.layer((l) => l.disk(x + 24, y + 29, 1.5, 'y'));
  k.layer((l) => {
    // salt tray
    l.rect(x + 7, y + 36, 16, 4, 'm');
    l.rect(x + 9, y + 35, 12, 2, 'w');
  });
}

const sprites: Sprites = {
  /** The product: dome, light ring, speaker grille, tray with a little salt. */
  streuer: (kit) => {
    const k = kit(36, 46);
    dispenser(k, 3, 2);
    k.put(1, 6, '^');
    k.put(33, 10, '*');
    k.put(32, 3, '~');
    return k.g;
  },

  /** A plate of food buried under a heap of salt (problem) – also the "season and enjoy" step. */
  teller: (kit) => {
    const k = kit(50, 34);
    k.layer((l) => {
      l.rect(2, 22, 46, 6, 'w');
      l.rect(6, 28, 38, 3, 'm');
      l.rect(36, 22, 12, 6, 'm');
    });
    k.layer((l) => {
      l.disk(17, 20, 6, 'o', 'O');
      l.disk(31, 21, 5, 'g', 'G');
    });
    k.layer((l) => {
      // salt heap
      for (let j = 0; j < 9; j++) l.rect(19 - j, 12 + j, 4 + 2 * j, 1, j > 6 ? 'm' : 'w');
    });
    for (const [x, y] of [
      [20, 4],
      [22, 7],
      [18, 9],
      [24, 2],
      [21, 1],
      [17, 6],
    ])
      k.put(x, y, 'w');
    return k.g;
  },

  /** Phone with the app: a salt grain icon, a dose slider and a counter bar. */
  handy: (kit) => {
    const k = kit(26, 42);
    k.layer((l) => {
      l.rect(4, 2, 18, 38, 'D');
      l.rect(6, 6, 14, 27, 'b');
      l.rect(11, 4, 4, 1, 'M');
      l.disk(13, 36.5, 1.6, 'M');
    });
    k.layer((l) => l.rect(11, 9, 4, 4, 'w'));
    k.rect(8, 18, 10, 1, 'w');
    k.layer((l) => l.rect(13, 16, 3, 5, 'p'));
    k.rect(8, 25, 10, 5, 'B');
    k.rect(8, 25, 4, 5, 'g');
    return k.g;
  },

  /** The reveal: a crowdfunding bar stuck at 38 %, the goal flag far away. */
  balken: (kit) => {
    const k = kit(62, 40);
    k.layer((l) => {
      l.rect(3, 18, 52, 10, 'M');
      l.rect(3, 25, 52, 3, 'D');
    });
    k.layer((l) => {
      l.rect(3, 18, 20, 10, 'g');
      l.rect(3, 25, 20, 3, 'G');
    });
    k.layer((l) => {
      l.rect(55, 4, 2, 28, 'n');
      l.rect(57, 4, 4, 1, 'n');
    });
    k.layer((l) => {
      l.rect(57, 5, 4, 7, 'r');
      l.rect(57, 10, 4, 2, 'R');
    });
    k.layer((l) => {
      // tiny dispenser sitting on the bar's end, waiting
      l.disk(23, 11, 4, 'l', 'c');
      l.rect(19, 11, 9, 3, 'l');
      l.rect(19, 14, 9, 4, 'D');
    });
    return k.g;
  },
};

export default sprites;
