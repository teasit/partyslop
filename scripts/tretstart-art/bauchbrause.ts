// Bauchbrause – a fruity soda with apple cider vinegar. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** An apple, centre (cx, cy). */
function apple(k: Kit, cx: number, cy: number, r: number) {
  k.layer((l) => {
    l.disk(cx - r * 0.35, cy, r * 0.8, 'r', 'R');
    l.disk(cx + r * 0.35, cy, r * 0.8, 'r', 'R');
    l.rect(cx, cy - r - 2, 1, 4, 'N');
    l.rect(cx + 1, cy - r - 2, 4, 2, 'g');
    l.put(cx - r * 0.6, cy - r * 0.3, 'w');
    l.put(cx - r * 0.6, cy - r * 0.3 + 1, 'w');
  });
}

const sprites: Sprites = {
  /** The pitch-day product: a glass bottle with a plain label. */
  flasche: (kit) => {
    const k = kit(26, 50);
    k.layer((l) => {
      l.rect(10, 3, 6, 3, 'Y');
      l.rect(11, 6, 4, 8, 'l');
      l.rect(7, 14, 12, 3, 'l');
      l.rect(5, 17, 16, 28, 'p');
      l.rect(17, 17, 4, 28, 'P');
      l.rect(5, 17, 16, 4, 'l');
      l.rect(5, 26, 16, 11, 'w');
      l.rect(17, 26, 4, 11, 'm');
    });
    k.layer((l) => {
      l.disk(11.5, 31.5, 3, 'r', 'R');
    });
    k.put(12, 27, 'g');
    k.put(8, 22, 'w');
    k.put(13, 40, 'w');
    k.put(9, 42, 'w');
    return k.g;
  },

  /** The reveal: a bright can after the rebrand. */
  dose: (kit) => {
    const k = kit(28, 46);
    k.layer((l) => {
      l.rect(6, 4, 16, 2, 'm');
      l.rect(5, 6, 18, 34, 'p');
      l.rect(19, 6, 4, 34, 'P');
      l.rect(6, 40, 16, 2, 'M');
      l.rect(5, 12, 18, 6, 'y');
      l.rect(19, 12, 4, 6, 'Y');
      l.rect(5, 30, 18, 4, 'c');
      l.rect(19, 30, 4, 4, 'C');
    });
    k.layer((l) => l.disk(13, 24, 4, 'o', 'O'));
    k.put(14, 19, 'g');
    k.put(3, 3, '*');
    k.put(25, 9, '*');
    k.put(2, 22, '*');
    return k.g;
  },

  /** The problem: a glass of cola next to a pile of sugar cubes. */
  zucker: (kit) => {
    const k = kit(56, 40);
    k.layer((l) => {
      l.rect(6, 8, 16, 26, 'N');
      l.rect(18, 8, 4, 26, 'D');
      l.rect(6, 8, 16, 4, 'l');
    });
    k.layer((l) => {
      l.rect(15, 1, 2, 12, 'r');
    });
    for (const [x, y] of [
      [28, 27],
      [36, 27],
      [44, 27],
      [32, 20],
      [40, 20],
      [36, 13],
    ])
      k.layer((l) => {
        l.rect(x, y, 7, 7, 'w');
        l.rect(x + 5, y, 2, 7, 'm');
        l.rect(x, y + 5, 7, 2, 'm');
      });
    return k.g;
  },

  apfel: (kit) => {
    const k = kit(30, 32);
    apple(k, 15, 18, 10);
    return k.g;
  },

  /** Sparkling water: a glass full of bubbles. */
  blasen: (kit) => {
    const k = kit(26, 36);
    k.layer((l) => {
      l.rect(5, 5, 16, 27, 'l');
      l.rect(17, 5, 4, 27, 'c');
      l.rect(5, 5, 16, 3, 'w');
    });
    for (const [x, y] of [
      [8, 12],
      [13, 10],
      [10, 18],
      [15, 16],
      [8, 24],
      [13, 22],
      [11, 28],
      [15, 27],
    ])
      k.put(x, y, 'w');
    k.put(9, 2, '*');
    k.put(15, 1, '*');
    return k.g;
  },
};

export default sprites;
