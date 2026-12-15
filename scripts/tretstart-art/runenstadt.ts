// Runenstadt – a role-playing game with magic in a future city. Palette: scripts/game-icons.ts.
import type { Sprites } from '../tretstart-art.ts';

const sprites: Sprites = {
  /** Neon towers under a glowing rune. */
  city: (kit) => {
    const k = kit(56, 46);
    const towers: [number, number, number, string][] = [
      [4, 20, 11, 'd'],
      [41, 16, 11, 'd'],
      [14, 12, 12, 'D'],
      [29, 22, 13, 'D'],
    ];
    for (const [x, y, w, c] of towers)
      k.layer((l) => {
        l.rect(x, y, w, 43 - y, c);
        for (let j = y + 3; j < 40; j += 4)
          for (let i = x + 2; i < x + w - 2; i += 3) l.rect(i, j, 2, 2, (i + j) % 3 ? 'c' : 'p');
      });
    k.layer((l) => l.disk(35, 10, 7, 'u', 'U'));
    k.paste(33, 6, ['w..w', 'ww.w', 'w.ww', 'w..w', 'w..w', 'w..w', 'w..w']);
    return k.g;
  },

  /** A mage in a hood with glowing hands. */
  mage: (kit) => {
    const k = kit(36, 42);
    k.layer((l) => {
      for (let y = 0; y < 22; y++) l.rect(13 - y / 4, 17 + y, 11 + y / 2, 1, 'u');
      l.rect(21, 19, 3, 20, 'U');
      l.disk(18, 12, 9, 'u', 'U');
      l.disk(18, 13, 5, 'D');
    });
    k.rect(15, 12, 2, 2, 'c');
    k.rect(20, 12, 2, 2, 'c');
    k.layer((l) => l.disk(6, 23, 3, 'c', 'C'));
    k.layer((l) => l.disk(30, 23, 3, 'c', 'C'));
    k.put(5, 16, '*');
    k.put(31, 16, '*');
    return k.g;
  },

  dice: (kit) => {
    const k = kit(40, 30);
    k.layer((l) => {
      l.rect(4, 9, 15, 15, 'r');
      l.rect(16, 9, 3, 15, 'R');
    });
    k.layer((l) => {
      l.rect(22, 5, 15, 15, 'w');
      l.rect(34, 5, 3, 15, 'm');
    });
    for (const [x, y] of [
      [6, 11],
      [10, 15],
      [13, 20],
    ])
      k.rect(x, y, 2, 2, 'w');
    for (const [x, y] of [
      [24, 7],
      [31, 7],
      [24, 16],
      [31, 16],
    ])
      k.rect(x, y, 2, 2, 'k');
    return k.g;
  },

  /** The problem: the publisher's door stays shut. */
  door: (kit) => {
    const k = kit(32, 44);
    k.layer((l) => {
      l.rect(4, 4, 24, 37, 'N');
      l.rect(7, 7, 18, 34, 'n');
      l.rect(10, 23, 12, 14, 'N');
    });
    k.layer((l) => l.rect(8, 11, 16, 8, 'r'));
    k.rect(11, 14, 10, 2, 'w');
    k.rect(21, 26, 2, 2, 'y');
    return k.g;
  },
};

export default sprites;
