// Trinksatt – a complete meal in a bottle. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** Drink bottle with a screw cap and a coloured label, top left at (x, y), 16 × 40. */
function bottle(k: Kit, x: number, y: number, label: string, shade: string) {
  k.layer((l) => {
    l.rect(x + 5, y, 6, 4, 'd');
    l.rect(x + 4, y + 4, 8, 4, 'w');
    l.rect(x + 1, y + 8, 14, 32, 'w');
    l.rect(x + 12, y + 8, 3, 32, 'm');
    l.rect(x + 1, y + 16, 14, 14, label);
    l.rect(x + 12, y + 16, 3, 14, shade);
    l.rect(x + 4, y + 20, 6, 2, 'w');
    l.rect(x + 4, y + 24, 4, 2, 'w');
  });
}

const sprites: Sprites = {
  bottle: (kit) => {
    const k = kit(24, 46);
    bottle(k, 4, 3, 'c', 'C');
    return k.g;
  },

  /** Three flavours side by side. */
  trio: (kit) => {
    const k = kit(60, 46);
    bottle(k, 3, 3, 'n', 'N');
    bottle(k, 22, 3, 'y', 'Y');
    bottle(k, 41, 3, 'p', 'P');
    return k.g;
  },

  /** The problem: no time – a clock and a greasy burger. */
  rush: (kit) => {
    const k = kit(60, 36);
    k.layer((l) => {
      l.disk(16, 18, 13, 'w', 'm');
      l.rect(15, 8, 2, 11, 'd');
      l.rect(16, 17, 8, 2, 'r');
    });
    k.layer((l) => {
      l.rect(36, 10, 20, 6, 'o');
      l.rect(38, 8, 16, 2, 'o');
      l.rect(35, 16, 22, 2, 'g');
      l.rect(36, 18, 20, 4, 'N');
      l.rect(35, 22, 22, 2, 'y');
      l.rect(36, 24, 20, 5, 'o');
      l.rect(36, 27, 20, 2, 'O');
    });
    return k.g;
  },
};

export default sprites;
