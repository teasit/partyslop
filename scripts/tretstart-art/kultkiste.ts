// Kultkiste – a new home computer compatible with a classic 1982 machine. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** Keyboard computer seen from above at an angle, top left at (x, y), 48 × 24. */
function computer(k: Kit, x: number, y: number, body = 'd', shade = 'D', stripe = 'c') {
  k.layer((l) => {
    l.rect(x, y, 48, 20, body);
    l.rect(x, y + 17, 48, 6, shade);
    l.rect(x + 1, y + 2, 46, 2, stripe);
  });
  for (let r = 0; r < 4; r++)
    for (let c = 0; c < 10; c++) k.rect(x + 3 + c * 4 + (r % 2), y + 6 + r * 3, 3, 2, 'M');
}

const sprites: Sprites = {
  computer: (kit) => {
    const k = kit(54, 30);
    computer(k, 3, 3);
    return k.g;
  },

  /** A tape cassette for old games. */
  cassette: (kit) => {
    const k = kit(40, 28);
    k.layer((l) => {
      l.rect(3, 3, 34, 22, 'D');
      l.rect(6, 6, 28, 9, 'w');
      l.rect(6, 6, 28, 3, 'o');
      l.rect(10, 17, 20, 6, 'd');
    });
    k.layer((l) => {
      l.disk(14, 12, 2.5, 'M');
      l.disk(26, 12, 2.5, 'M');
    });
    k.rect(14, 12, 12, 1, 'n');
    return k.g;
  },

  /** The problem: an old, yellowed computer smoking from a fault. */
  broken: (kit) => {
    const k = kit(54, 40);
    computer(k, 3, 14, 'n', 'N', 'M');
    k.layer((l) => {
      l.disk(30, 9, 4, 'm');
      l.disk(36, 6, 5, 'm', 'M');
      l.disk(42, 9, 3, 'm');
    });
    k.paste(12, 8, ['.r..', 'rrr.', '.r..']);
    return k.g;
  },

  /** The reveal: three boxes, each bigger than the last – one per campaign. */
  stack: (kit) => {
    const k = kit(62, 44);
    const boxes = [
      [3, 30, 14, 11],
      [20, 22, 18, 19],
      [41, 12, 18, 29],
    ];
    for (const [x, y, w, h] of boxes)
      k.layer((l) => {
        l.rect(x, y, w, h, 'n');
        l.rect(x + w - 4, y, 4, h, 'N');
        l.rect(x + 2, y + 3, w - 7, 2, 'c');
      });
    k.paste(45, 2, ['..w..', '.www.', 'w.w.w', '..w..', '..w..']);
    return k.g;
  },
};

export default sprites;
