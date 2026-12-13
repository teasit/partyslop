// Kochkarton – a box with exactly the ingredients and a recipe card for a home-cooked dinner.
// Palette: scripts/game-icons.ts.
import type { Sprites } from '../tretstart-art.ts';

const sprites: Sprites = {
  /** The open box with vegetables sticking out. */
  kit: (kit) => {
    const k = kit(48, 42);
    k.layer((l) => {
      l.rect(14, 4, 4, 14, 'g');
      l.rect(11, 2, 4, 6, 'G');
      l.rect(17, 1, 3, 6, 'G');
      l.rect(14, 12, 4, 6, 'o');
      l.disk(26, 12, 6, 'r', 'R');
      l.put(26, 6, 'G');
      l.rect(32, 8, 8, 10, 'y');
      l.rect(37, 8, 3, 10, 'Y');
    });
    k.layer((l) => {
      l.rect(4, 16, 40, 22, 'b');
      l.rect(36, 16, 8, 22, 'B');
      l.rect(2, 14, 44, 4, 'B');
      l.rect(12, 24, 16, 8, 'w');
    });
    k.rect(14, 26, 12, 1, 'B');
    k.rect(14, 29, 8, 1, 'B');
    return k.g;
  },

  /** A recipe card with numbered steps. */
  recipe: (kit) => {
    const k = kit(32, 40);
    k.layer((l) => {
      l.rect(4, 3, 24, 34, 'w');
      l.rect(24, 3, 4, 34, 'm');
      l.rect(7, 6, 15, 9, 'o');
      l.disk(14, 11, 3, 'y');
    });
    for (const [y, c] of [
      [19, 'b'],
      [25, 'b'],
      [31, 'b'],
    ] as const) {
      k.rect(7, y, 2, 2, c);
      k.rect(11, y, 11, 1, 'M');
      k.rect(11, y + 2, 8, 1, 'M');
    }
    return k.g;
  },

  /** Little portioned bags. */
  bags: (kit) => {
    const k = kit(44, 32);
    (
      [
        [3, 'y', 'Y'],
        [16, 'w', 'm'],
        [29, 'n', 'N'],
      ] as const
    ).forEach(([x, c, C]) =>
      k.layer((l) => {
        l.rect(x, 9, 12, 20, 'l');
        l.rect(x, 14, 12, 15, c);
        l.rect(x + 9, 14, 3, 15, C);
        l.rect(x + 3, 5, 6, 4, 'r');
      }),
    );
    return k.g;
  },

  /** Ticker going down. */
  down: (kit) => {
    const k = kit(44, 34);
    k.layer((l) => l.rect(2, 2, 40, 30, 'D'));
    for (let x = 4; x < 33; x++) {
      const y = Math.round(6 + ((x - 4) / 30) * 16 + Math.sin(x * 0.9) * 1.5);
      k.rect(x, y, 1, 3, 'r');
      k.put(x, y + 3, 'R');
    }
    k.paste(30, 22, ['..rrr..', '..rrr..', 'rrrrrrr', '.rrrrr.', '..rrr..', '...r...']);
    return k.g;
  },
};
export default sprites;
