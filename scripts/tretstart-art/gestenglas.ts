// Gestenglas – see-through augmented reality glasses you control with your hands.
// Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** A floating hologram cube (wireframe-ish, cyan), top left at (x, y), 18 × 18. */
function cube(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.paste(x, y, [
      '.....llllllllllll',
      '....lccccccccccll',
      '...lccccccccccClC',
      '..lccccccccccCClC',
      '.lccccccccccCCClC',
      'lllllllllllCCCClC',
      'lccccccccclCCCClC',
      'lccccccccclCCCClC',
      'lccccccccclCCCClC',
      'lccccccccclCCCClC',
      'lccccccccclCCCClC',
      'lccccccccclCCClC.',
      'lccccccccclCClC..',
      'lccccccccclClC...',
      'lccccccccclCC....',
      'llllllllllll.....',
    ]);
  });
}

/** A hand reaching up, top left at (x, y), 12 × 16. */
function hand(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x, y + 7, 12, 6, 's');
    l.rect(x, y + 11, 12, 2, 'S');
    for (const [i, h] of [
      [0, 4],
      [3, 7],
      [6, 7],
      [9, 5],
    ])
      l.rect(x + i, y + 7 - h, 2, h, 's');
    l.rect(x + 3, y + 13, 6, 3, 'b');
  });
}

const sprites: Sprites = {
  /** The glasses: dark frame, see-through cyan visor, depth camera on the bridge. */
  glasses: (kit) => {
    const k = kit(52, 30);
    k.layer((l) => {
      l.rect(2, 8, 48, 5, 'D');
      l.rect(2, 8, 48, 1, 'd');
      l.rect(0, 9, 3, 12, 'D');
      l.rect(49, 9, 3, 12, 'D');
    });
    k.layer((l) => {
      l.rect(6, 13, 18, 12, 'l');
      l.rect(28, 13, 18, 12, 'l');
      l.rect(6, 22, 18, 3, 'c');
      l.rect(28, 22, 18, 3, 'c');
      l.rect(24, 13, 4, 5, 'D');
    });
    k.rect(8, 15, 3, 1, 'w');
    k.rect(30, 15, 3, 1, 'w');
    k.layer((l) => {
      l.rect(19, 3, 14, 6, 'm');
      l.rect(19, 7, 14, 2, 'M');
      l.disk(23, 5.5, 1.6, 'd');
      l.disk(29, 5.5, 1.6, 'd');
    });
    k.put(23, 5, 'p');
    k.put(29, 5, 'p');
    return k.g;
  },

  /** The problem: a flat monitor with a mouse – everything stuck behind glass. */
  screen: (kit) => {
    const k = kit(54, 44);
    k.layer((l) => {
      l.rect(4, 3, 40, 28, 'D');
      l.rect(20, 31, 8, 5, 'M');
      l.rect(12, 36, 24, 3, 'm');
    });
    k.layer((l) => {
      l.rect(7, 6, 34, 22, 'b');
      l.rect(7, 25, 34, 3, 'B');
    });
    // a flat square where a 3D object should be
    k.rect(18, 11, 12, 10, 'w');
    k.rect(18, 19, 12, 2, 'm');
    k.layer((l) => {
      l.disk(47, 36, 4, 'm', 'M');
      l.rect(46, 32, 1, 4, 'M');
    });
    return k.g;
  },

  /** A hologram cube floating above two hands. */
  cube: (kit) => {
    const k = kit(40, 42);
    for (const [x, y] of [
      [6, 4],
      [33, 8],
      [9, 20],
      [31, 2],
    ])
      k.put(x, y, '^');
    cube(k, 11, 3);
    hand(k, 3, 24);
    hand(k, 25, 24);
    return k.g;
  },

  /** Reveal: a locked door with a padlock and a lender's red notice. */
  lock: (kit) => {
    const k = kit(50, 50);
    k.layer((l) => {
      l.rect(8, 3, 34, 44, 'n');
      l.rect(36, 3, 6, 44, 'N');
      l.rect(12, 7, 22, 16, 'N');
      l.rect(12, 27, 22, 16, 'N');
    });
    k.layer((l) => {
      l.rect(14, 9, 18, 12, 'w');
      l.rect(14, 18, 18, 3, 'm');
      l.rect(16, 11, 14, 1, 'r');
      l.rect(16, 14, 10, 1, 'M');
      l.rect(16, 16, 12, 1, 'M');
    });
    k.layer((l) => {
      l.rect(30, 26, 3, 9, 'm');
      l.rect(38, 26, 3, 9, 'm');
      l.rect(30, 24, 11, 3, 'm');
      l.rect(28, 32, 15, 13, 'y');
      l.rect(28, 42, 15, 3, 'Y');
    });
    k.rect(35, 36, 1, 4, 'k');
    k.rect(34, 36, 3, 2, 'k');
    return k.g;
  },
};

export default sprites;
