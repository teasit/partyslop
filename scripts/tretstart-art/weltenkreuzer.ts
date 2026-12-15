// Weltenkreuzer – a crowdfunded space game. Palette: scripts/game-icons.ts.
import type { Sprites } from '../tretstart-art.ts';

const sprites: Sprites = {
  /** A fighter ship flying to the upper right, engine flame behind. */
  ship: (kit) => {
    const k = kit(52, 40);
    k.layer((l) => {
      for (let i = 0; i < 9; i++)
        l.rect(2 + i, 17 + Math.floor(i / 3), 1, 6 - 2 * Math.floor(i / 3) + 2, i < 4 ? 'y' : 'o');
    });
    k.layer((l) => {
      for (let i = 0; i < 12; i++) {
        l.rect(14 + i, 6 + i, 3, 1, 'M');
        l.rect(14 + i, 33 - i, 3, 1, 'M');
      }
      l.rect(12, 5, 4, 3, 'r');
      l.rect(12, 32, 4, 3, 'r');
    });
    k.layer((l) => {
      l.rect(10, 15, 26, 10, 'm');
      l.rect(10, 22, 26, 3, 'M');
      for (let i = 0; i < 8; i++)
        l.rect(36 + i, 16 + Math.floor(i / 2), 1, 8 - 2 * Math.floor(i / 2), i > 5 ? 'M' : 'm');
      l.rect(26, 16, 8, 4, 'c');
      l.rect(31, 16, 3, 4, 'C');
      l.rect(10, 16, 2, 8, 'D');
    });
    for (const [x, y] of [
      [46, 6],
      [40, 34],
      [4, 6],
      [48, 28],
    ])
      k.put(x, y, '*');
    return k.g;
  },

  /** The problem: an old joystick under a cobweb. */
  dust: (kit) => {
    const k = kit(40, 40);
    k.layer((l) => {
      l.rect(6, 30, 28, 6, 'd');
      l.rect(6, 34, 28, 2, 'D');
      l.rect(10, 31, 4, 2, 'r');
    });
    k.layer((l) => {
      l.rect(18, 12, 4, 18, 'M');
      l.disk(20, 9, 5, 'r', 'R');
    });
    for (let i = 0; i < 12; i++) {
      k.put(22 + i, 10 + i, 'w');
      k.put(34, 10 + i * 2, 'w');
      k.put(24 + i, 6, 'w');
    }
    for (let i = 0; i < 6; i++) {
      k.put(28 + i, 12 + i * 2, 'w');
      k.put(26 + i * 1.5, 14 + i, 'w');
    }
    return k.g;
  },

  /** A ringed planet. */
  planet: (kit) => {
    const k = kit(44, 36);
    k.layer((l) => {
      l.disk(22, 18, 12, 'u', 'U');
      l.disk(17, 13, 3, 'p');
      l.rect(14, 22, 9, 2, 'U');
    });
    k.layer((l) => {
      for (let x = 2; x < 42; x++) {
        const y = 18 + Math.round((x - 22) * 0.25);
        if (Math.abs(x - 22) > 10 || y > 18) l.rect(x, y, 1, 2, 'y');
      }
    });
    k.put(5, 5, '*');
    k.put(38, 30, '*');
    return k.g;
  },
};

export default sprites;
