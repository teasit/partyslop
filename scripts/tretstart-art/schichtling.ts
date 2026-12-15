// Schichtling – a cheap self-assembly 3D printer in a plywood frame. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** Plywood-frame printer, top left at (x, y), 40 × 42. */
function printer(k: Kit, x: number, y: number) {
  k.layer((l) => {
    // plywood frame: two uprights, top bar, base
    l.rect(x, y + 4, 6, 36, 'y');
    l.rect(x + 4, y + 4, 2, 36, 'Y');
    l.rect(x + 34, y + 4, 6, 36, 'y');
    l.rect(x + 38, y + 4, 2, 36, 'Y');
    l.rect(x, y, 40, 5, 'y');
    l.rect(x, y + 3, 40, 2, 'Y');
    l.rect(x, y + 36, 40, 6, 'y');
    l.rect(x, y + 40, 40, 2, 'Y');
  });
  // threaded rods
  for (let j = y + 5; j < y + 36; j++) {
    k.put(x + 10, j, j % 2 ? 'm' : 'M');
    k.put(x + 29, j, j % 2 ? 'm' : 'M');
  }
  k.layer((l) => {
    // gantry and print head
    l.rect(x + 7, y + 14, 26, 3, 'M');
    l.rect(x + 16, y + 11, 8, 10, 'D');
    l.rect(x + 22, y + 11, 2, 10, 'd');
    l.rect(x + 19, y + 21, 2, 2, 'm');
  });
  k.layer((l) => {
    // print bed with a half-printed orange vase
    l.rect(x + 8, y + 33, 24, 3, 'w');
    l.rect(x + 8, y + 35, 24, 1, 'm');
    l.rect(x + 16, y + 27, 8, 6, 'o');
    l.rect(x + 22, y + 27, 2, 6, 'O');
  });
  for (let j = y + 28; j < y + 33; j += 2) k.rect(x + 17, j, 5, 1, 'O');
}

const sprites: Sprites = {
  printer: (kit) => {
    const k = kit(48, 52);
    // spool above the frame
    k.layer((l) => {
      l.disk(24, 6, 5, 'o', 'O');
      l.disk(24, 6, 1.5, 'w');
    });
    printer(k, 4, 9);
    return k.g;
  },

  /** The problem: a huge grey industrial printer with a big price tag. */
  bigprinter: (kit) => {
    const k = kit(58, 50);
    k.layer((l) => {
      l.rect(4, 4, 38, 42, 'm');
      l.rect(36, 4, 6, 42, 'M');
      l.rect(4, 44, 38, 2, 'M');
    });
    k.layer((l) => {
      l.rect(8, 10, 24, 22, 'd');
      l.rect(10, 12, 20, 18, 'b');
      l.rect(26, 12, 4, 18, 'B');
      l.rect(15, 22, 8, 8, 'w');
    });
    k.layer((l) => {
      l.rect(8, 35, 10, 4, 'D');
      l.put(34, 8, 'g');
    });
    k.put(35, 8, 'r');
    // price tag
    k.layer((l) => {
      l.rect(40, 24, 15, 12, 'y');
      l.rect(40, 33, 15, 3, 'Y');
    });
    k.paste(42, 26, [
      '.k...k...',
      'kkk.kkk..',
      'k...k....',
      'kkk.kkk..',
      '..k...k..',
      'kkk.kkk..',
      '.k...k...',
    ]);
    k.put(40, 22, 'k');
    k.put(39, 21, 'k');
    k.put(38, 20, 'k');
    return k.g;
  },

  /** Step 1: an open cardboard box with plywood parts, rods and a screwdriver. */
  kit: (kit) => {
    const k = kit(46, 40);
    k.layer((l) => {
      l.rect(10, 4, 5, 18, 'y');
      l.rect(13, 4, 2, 18, 'Y');
      l.rect(17, 2, 2, 20, 'm');
      l.rect(21, 6, 12, 16, 'y');
      l.rect(21, 19, 12, 3, 'Y');
      l.rect(24, 10, 6, 4, 'n');
    });
    k.layer((l) => {
      l.rect(4, 18, 38, 18, 'n');
      l.rect(36, 18, 6, 18, 'N');
      l.rect(4, 18, 38, 3, 'N');
      l.rect(4, 26, 38, 2, 'y');
    });
    k.layer((l) => {
      l.rect(30, 6, 3, 10, 'r');
      l.rect(31, 16, 1, 7, 'm');
    });
    return k.g;
  },

  /** Step 3: a finished printed vase with visible layer lines. */
  vase: (kit) => {
    const k = kit(28, 36);
    k.layer((l) => {
      const shape = [
        8, 8, 7, 7, 8, 9, 10, 11, 11, 11, 11, 10, 10, 9, 9, 9, 10, 10, 11, 11, 11, 10, 9, 8,
      ];
      shape.forEach((hw, j) => {
        l.rect(14 - hw, 4 + j, hw * 2, 1, j % 2 ? 'c' : 'l');
        l.rect(14 + hw - 3, 4 + j, 3, 1, 'C');
      });
      l.rect(5, 28, 18, 3, 'C');
    });
    k.rect(9, 4, 10, 1, 'C');
    return k.g;
  },

  /** Reveal: the printer under a dust sheet with a red "closed" sign. */
  closed: (kit) => {
    const k = kit(60, 52);
    printer(k, 4, 8);
    // cobweb strands in the corner
    k.paste(5, 13, ['w.w.w', '.w.w.', 'w.w..', '.w...', 'w....']);
    k.layer((l) => {
      l.rect(30, 26, 26, 14, 'r');
      l.rect(30, 38, 26, 2, 'R');
    });
    for (let i = 0; i < 8; i++) {
      k.rect(38 + i, 29 + i, 2, 1, 'w');
      k.rect(46 - i, 29 + i, 2, 1, 'w');
    }
    k.put(42, 25, 'k');
    k.put(44, 25, 'k');
    k.put(43, 24, 'k');
    return k.g;
  },
};

export default sprites;
