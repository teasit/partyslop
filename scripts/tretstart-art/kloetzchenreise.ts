// Klötzchenreise – a block-world sandbox game built around a video channel. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';
import { person } from './_parts.ts';

/** One grass/dirt/stone block, top left at (x, y), size s. */
function block(k: Kit, x: number, y: number, s: number, top: string, side: string, shade: string) {
  k.layer((l) => {
    l.rect(x, y, s, s, side);
    l.rect(x, y, s, Math.max(2, Math.floor(s / 4)), top);
    l.rect(x + s - 2, y, 2, s, shade);
  });
}

const sprites: Sprites = {
  /** The game: a hill of grass blocks, a tree, a hero on top. */
  world: (kit) => {
    const k = kit(52, 50);
    [1, 2, 3, 3, 2, 1].forEach((n, i) => {
      for (let j = 0; j < n; j++)
        block(k, 2 + i * 8, 40 - 8 * j, 8, j === n - 1 ? 'g' : 'n', j === n - 1 ? 'n' : 'N', 'N');
    });
    k.layer((l) => {
      l.rect(45, 28, 3, 12, 'n');
      l.rect(40, 18, 12, 11, 'g');
      l.rect(48, 18, 4, 11, 'G');
    });
    person(k, 21, 6, 'r', 'R');
    return k.g;
  },

  /** A video screen with a big play button. */
  screen: (kit) => {
    const k = kit(44, 36);
    k.layer((l) => {
      l.rect(3, 3, 38, 26, 'D');
      l.rect(5, 5, 34, 22, 'b');
      l.rect(5, 21, 34, 6, 'g');
      l.rect(36, 5, 3, 22, 'B');
      l.rect(18, 29, 8, 3, 'M');
      l.rect(12, 32, 20, 2, 'M');
    });
    k.layer((l) => {
      l.rect(15, 9, 14, 12, 'r');
      l.rect(15, 19, 14, 2, 'R');
    });
    k.paste(
      20,
      11,
      ['w....', 'www..', 'wwwww', 'www..', 'w....'].map((r) => r),
    );
    return k.g;
  },

  /** A pickaxe: the building tool. */
  pickaxe: (kit) => {
    const k = kit(36, 36);
    k.layer((l) => {
      for (let i = 0; i < 22; i++) l.rect(8 + i, 28 - i, 3, 3, i % 5 === 0 ? 'N' : 'n');
    });
    k.layer((l) => {
      for (let i = 0; i < 9; i++) {
        l.rect(10 + i * 2, 3 + Math.floor(i * 0.6), 3, 3, 'c');
        l.rect(25 - Math.floor(i * 0.6), 6 + i * 2, 3, 3, 'C');
      }
    });
    return k.g;
  },

  /** The reveal: the block hill collapsed into loose blocks, an empty sign. */
  rubble: (kit) => {
    const k = kit(56, 40);
    for (const [x, y, t] of [
      [4, 30, 'n'],
      [12, 30, 'N'],
      [20, 30, 'n'],
      [36, 30, 'N'],
      [44, 30, 'n'],
      [8, 22, 'g'],
      [40, 22, 'n'],
      [16, 24, 'm'],
    ] as const)
      block(k, x, y, 8, t === 'g' ? 'g' : t, t === 'g' ? 'n' : t, 'N');
    k.layer((l) => {
      l.rect(27, 12, 2, 26, 'n');
      l.rect(20, 6, 16, 10, 'w');
      l.rect(33, 6, 3, 10, 'm');
    });
    k.paste(23, 9, ['k...k', '.k.k.', '..k..', '.k.k.', 'k...k']);
    return k.g;
  },
};

export default sprites;
