// Moderwache – a cooperative board game about surviving a horde, with lots of miniatures. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** A grey plastic miniature of a survivor on a round base, top left at (x, y), 10 × 18. */
function mini(k: Kit, x: number, y: number, ch = 'm', shade = 'M') {
  k.layer((l) => {
    l.disk(x + 5, y + 3, 2.6, ch, shade);
    l.rect(x + 2, y + 6, 6, 7, ch);
    l.rect(x + 6, y + 6, 2, 7, shade);
    l.rect(x + 2, y + 13, 2, 3, shade);
    l.rect(x + 6, y + 13, 2, 3, shade);
    l.rect(x, y + 16, 10, 2, 'D');
  });
}

/** A green shambling figure with raised arms, top left at (x, y), 12 × 18. */
function walker(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.disk(x + 5, y + 3, 2.6, 'g', 'G');
    l.rect(x + 2, y + 6, 6, 7, 'G');
    l.rect(x + 8, y + 6, 4, 2, 'g');
    l.rect(x + 8, y + 9, 4, 2, 'g');
    l.rect(x + 2, y + 13, 2, 5, 'D');
    l.rect(x + 6, y + 13, 2, 5, 'D');
  });
  k.put(x + 6, y + 2, 'r');
}

const sprites: Sprites = {
  /** The product: a big box with a city skyline and a red moon. */
  box: (kit) => {
    const k = kit(52, 44);
    k.layer((l) => {
      l.rect(4, 4, 40, 36, 'D');
      l.rect(44, 8, 4, 32, 'k');
    });
    k.layer((l) => l.disk(32, 14, 6, 'r', 'R'));
    k.rect(6, 26, 6, 12, 'u');
    k.rect(12, 22, 7, 16, 'U');
    k.rect(19, 28, 6, 10, 'u');
    k.rect(25, 20, 8, 18, 'U');
    k.rect(33, 25, 9, 13, 'u');
    for (const [x, y] of [
      [14, 25],
      [27, 23],
      [27, 27],
      [35, 28],
    ])
      k.put(x, y, 'y');
    k.rect(8, 6, 18, 3, 'y');
    return k.g;
  },

  /** The problem: two players arguing over a board, one flips it. */
  grumpy: (kit) => {
    const k = kit(56, 40);
    k.layer((l) => {
      l.disk(10, 12, 5, 's', 'S');
      l.rect(4, 18, 12, 14, 'b');
      l.disk(46, 12, 5, 's', 'S');
      l.rect(40, 18, 12, 14, 'r');
    });
    k.rect(8, 10, 2, 1, 'D');
    k.rect(11, 10, 2, 1, 'D');
    k.rect(44, 10, 2, 1, 'D');
    k.rect(47, 10, 2, 1, 'D');
    k.rect(8, 15, 5, 1, 'D');
    k.rect(44, 15, 5, 1, 'D');
    k.layer((l) => {
      for (let i = 0; i < 14; i++) l.rect(20 + i, 30 - i, 2, 2, 'y');
    });
    k.paste(22, 2, ['kk.k', 'k...', '.k.k', 'kkk.']);
    k.put(34, 8, 'r');
    k.put(30, 4, 'b');
    return k.g;
  },

  /** Three survivor miniatures on round bases. */
  minis: (kit) => {
    const k = kit(40, 26);
    mini(k, 3, 6);
    mini(k, 15, 4, 'b', 'B');
    mini(k, 27, 6);
    return k.g;
  },

  /** A board of city tiles with streets and a goal marker. */
  map: (kit) => {
    const k = kit(48, 36);
    k.layer((l) => {
      l.rect(3, 3, 42, 30, 'm');
      l.rect(3, 15, 42, 5, 'M');
      l.rect(22, 3, 5, 30, 'M');
    });
    for (const [x, y] of [
      [6, 6],
      [30, 6],
      [6, 23],
      [30, 23],
    ])
      k.rect(x, y, 13, 7, 'n');
    k.layer((l) => {
      l.rect(36, 24, 5, 5, 'y');
    });
    k.layer((l) => l.disk(11, 17.5, 2, 'b'));
    return k.g;
  },

  /** The horde: a crowd of green walkers. */
  horde: (kit) => {
    const k = kit(60, 40);
    walker(k, 2, 4);
    walker(k, 20, 2);
    walker(k, 38, 4);
    walker(k, 10, 20);
    walker(k, 28, 20);
    walker(k, 46, 20);
    return k.g;
  },
};

export default sprites;
