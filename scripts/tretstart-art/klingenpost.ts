// Klingenpost – razor blades by monthly mail. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** Razor seen from the front, handle pointing down; top left at (x, y), 20 × 42. */
function razor(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x + 7, y + 10, 6, 32, 'b');
    l.rect(x + 11, y + 10, 2, 32, 'B');
    for (let j = y + 16; j < y + 38; j += 4) l.rect(x + 7, j, 6, 1, 'B');
    l.rect(x + 6, y + 38, 8, 4, 'd');
  });
  k.layer((l) => {
    l.rect(x, y, 20, 10, 'd');
    l.rect(x + 1, y + 2, 18, 2, 'w');
    l.rect(x + 1, y + 5, 18, 2, 'w');
    l.rect(x + 1, y + 4, 18, 1, 'm');
    l.rect(x + 1, y + 7, 18, 1, 'm');
  });
}

const sprites: Sprites = {
  /** The razor with a sparkle: sharp. */
  razor: (kit) => {
    const k = kit(30, 48);
    razor(k, 5, 3);
    k.paste(22, 0, ['.~.', '~~~', '.~.']);
    return k.g;
  },

  /** The problem: a blade pack with a huge red price tag. */
  tag: (kit) => {
    const k = kit(44, 40);
    k.layer((l) => {
      l.rect(3, 8, 20, 28, 'm');
      l.rect(19, 8, 4, 28, 'M');
      l.rect(6, 12, 13, 9, 'w');
      l.rect(7, 14, 11, 1, 'm');
      l.rect(7, 17, 11, 1, 'm');
      l.rect(6, 24, 13, 3, 'd');
    });
    k.layer((l) => {
      for (let j = 0; j < 22; j++)
        l.rect(18 + Math.max(0, 6 - j), 12 + j, 22 - Math.max(0, 6 - j), 1, 'r');
      l.rect(36, 12, 4, 22, 'R');
      l.disk(25, 18, 1.6, 'w');
    });
    k.paste(25, 22, ['..w..', '.www.', 'w.w..', '.www.', '..w.w', '.www.', '..w..']);
    k.paste(31, 22, ['..w..', '.www.', 'w.w..', '.www.', '..w.w', '.www.', '..w..']);
    return k.g;
  },

  /** A mailbox with a little blade parcel sticking out. */
  mailbox: (kit) => {
    const k = kit(40, 44);
    k.layer((l) => {
      l.rect(18, 24, 4, 18, 'n');
      l.rect(21, 24, 1, 18, 'N');
    });
    k.layer((l) => {
      l.rect(6, 12, 28, 14, 'b');
      l.disk(20, 13, 14, 'b');
      l.rect(6, 22, 28, 4, 'B');
    });
    k.layer((l) => {
      l.rect(9, 8, 14, 7, 'w');
      l.rect(9, 8, 14, 2, 'p');
      l.rect(12, 11, 8, 1, 'm');
    });
    k.layer((l) => {
      l.rect(31, 4, 2, 14, 'd');
      l.rect(33, 4, 6, 5, 'r');
      l.rect(33, 7, 6, 2, 'R');
    });
    return k.g;
  },

  /** Reveal: a video player with the razor and a big play button, view counter climbing. */
  video: (kit) => {
    const k = kit(60, 46);
    k.layer((l) => {
      l.rect(3, 3, 54, 36, 'd');
      l.rect(6, 6, 48, 27, 'c');
      l.rect(6, 27, 48, 6, 'C');
      l.rect(6, 35, 48, 2, 'D');
      l.rect(6, 35, 34, 2, 'r');
    });
    razor(k, 9, 6);
    k.layer((l) => {
      l.disk(38, 19, 8, 'r', 'R');
    });
    for (let j = 0; j <= 8; j++) k.rect(35, 15 + j, 1 + Math.min(j, 8 - j), 1, 'w');
    k.layer((l) => {
      l.rect(44, 39, 14, 6, 'g');
    });
    k.paste(46, 40, ['w.w.w.w.w', 'w.w.w.w.w', '.........']);
    return k.g;
  },
};

export default sprites;
