// Drückeberger – a tiny robot that presses switches. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** A phone, 18 × 34 at (3, 2); `screen` fills the display (6–17 × 6–28). */
function phone(k: Kit, screen: (k: Kit) => void) {
  k.layer((l) => {
    l.rect(3, 2, 18, 34, 'D');
    l.rect(6, 6, 12, 23, 'b');
    l.rect(10, 4, 4, 1, 'M');
    l.disk(12, 32.5, 1.6, 'M');
  });
  screen(k);
}

const sprites: Sprites = {
  /** The little box next to a light switch, its arm on the button. */
  bot: (kit) => {
    const k = kit(54, 40);
    k.layer((l) => {
      l.rect(24, 4, 27, 32, 'w');
      l.rect(47, 4, 4, 32, 'm');
    });
    k.layer((l) => {
      l.rect(30, 10, 13, 20, 'm');
      l.rect(30, 10, 13, 10, 'w');
    });
    k.layer((l) => {
      l.rect(3, 9, 18, 22, 'D');
      l.rect(17, 9, 4, 22, 'k');
    });
    k.rect(7, 15, 3, 3, 'c');
    k.rect(13, 15, 3, 3, 'c');
    k.paste(7, 22, ['c.......c', '.ccccccc.']);
    k.layer((l) => {
      l.rect(20, 23, 14, 4, 'o');
      l.rect(32, 23, 5, 6, 'O');
    });
    for (const [x, y] of [
      [40, 24],
      [42, 28],
      [40, 32],
    ])
      k.rect(x, y, 2, 1, 'r');
    return k.g;
  },

  /** In bed, one arm stretched towards a lit lamp far away. */
  lazy: (kit) => {
    const k = kit(64, 36);
    k.layer((l) => {
      l.rect(3, 25, 34, 8, 'n');
      l.rect(3, 31, 34, 2, 'N');
    });
    k.layer((l) => l.rect(4, 19, 10, 6, 'w'));
    k.layer((l) => l.disk(13, 17, 5, 's', 'S'));
    k.layer((l) => {
      l.rect(18, 17, 18, 9, 'b');
      l.rect(18, 24, 18, 2, 'B');
    });
    k.layer((l) => l.rect(20, 12, 16, 3, 's'));
    k.rect(14, 15, 2, 2, 'k');
    k.layer((l) => {
      l.rect(53, 15, 2, 16, 'M');
      l.rect(48, 31, 12, 2, 'd');
      l.rect(50, 4, 8, 3, 'y');
      l.rect(48, 7, 12, 4, 'y');
      l.rect(46, 11, 16, 4, 'Y');
    });
    for (const [x, y] of [
      [42, 9],
      [42, 14],
      [44, 5],
    ])
      k.rect(x, y, 2, 1, 'y');
    return k.g;
  },

  /** A roll of sticky tape. */
  tape: (kit) => {
    const k = kit(40, 30);
    k.layer((l) => {
      l.rect(15, 21, 22, 5, 'r');
      l.rect(15, 25, 22, 1, 'R');
    });
    k.layer((l) => {
      l.disk(15, 14, 11, 'r', 'R');
      l.disk(15, 14, 6, 'w');
      l.disk(15, 14, 4.5, 'M');
    });
    return k.g;
  },

  /** One big button on the screen. */
  phone: (kit) => {
    const k = kit(24, 38);
    phone(k, (s) => {
      s.disk(12, 17, 5.5, 'w');
      s.disk(12, 17, 4, 'g', 'G');
      s.rect(8, 25, 8, 1, 'l');
    });
    return k.g;
  },

  /** The stock market bell. */
  bell: (kit) => {
    const k = kit(40, 40);
    k.layer((l) => l.disk(20, 32, 4, 'n', 'N'));
    k.layer((l) => {
      l.rect(17, 3, 6, 4, 'Y');
      l.disk(20, 16, 10, 'y', 'Y');
      l.rect(10, 16, 20, 11, 'y');
      l.rect(26, 16, 4, 11, 'Y');
      l.rect(6, 27, 28, 4, 'y');
      l.rect(6, 30, 28, 1, 'Y');
    });
    k.rect(14, 11, 2, 9, 'w');
    for (const [x, y] of [
      [3, 12],
      [2, 18],
      [35, 12],
      [36, 18],
    ])
      k.rect(x, y, 2, 2, 'o');
    return k.g;
  },
};

export default sprites;
