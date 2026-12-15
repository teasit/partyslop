// Höhlenpakt – a cooperative cave-survival board game. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** A caver's helmet with a lamp, top left at (x, y), 24 × 16. */
function helmet(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.disk(x + 12, y + 11, 10, 'y', 'Y');
    l.rect(x, y + 11, 24, 5, 'y');
    l.rect(x, y + 13, 24, 3, 'Y');
  });
  k.layer((l) => {
    l.rect(x + 9, y + 3, 6, 5, 'm');
    l.rect(x + 10, y + 4, 4, 3, 'w');
  });
}

/** Square cave tile, top left at (x, y), 14 × 14, with a passage shape. */
function tile(k: Kit, x: number, y: number, rows: string[]) {
  k.layer((l) => {
    l.rect(x, y, 14, 14, 'n');
    l.rect(x, y + 11, 14, 3, 'N');
  });
  k.paste(x + 2, y + 2, rows);
}

const sprites: Sprites = {
  /** The product: a dark box with a cave opening and a helmet lamp beam. */
  box: (kit) => {
    const k = kit(52, 44);
    k.layer((l) => {
      l.rect(4, 4, 40, 36, 'D');
      l.rect(44, 8, 4, 32, 'k');
    });
    k.layer((l) => {
      l.disk(24, 28, 12, 'n', 'N');
      l.rect(12, 28, 25, 10, 'n');
    });
    k.layer((l) => l.disk(24, 31, 7, 'k'));
    for (let i = 0; i < 9; i++) k.rect(24 - i, 22 - i, 1 + 2 * i, 1, i % 2 ? 'y' : 'Y');
    k.rect(8, 6, 18, 3, 'c');
    return k.g;
  },

  /** The problem: a yawning player in front of a dull board. */
  bored: (kit) => {
    const k = kit(48, 40);
    k.layer((l) => {
      l.disk(24, 12, 7, 's', 'S');
      l.rect(15, 20, 18, 12, 'g');
      l.rect(28, 20, 5, 12, 'G');
    });
    k.rect(20, 10, 3, 1, 'D');
    k.rect(26, 10, 3, 1, 'D');
    k.layer((l) => l.disk(24, 15.5, 1.8, 'R'));
    k.layer((l) => {
      l.rect(4, 30, 40, 8, 'm');
      l.rect(4, 35, 40, 3, 'M');
    });
    k.paste(34, 0, ['kkk', '..k', '.k.', 'kkk']);
    return k.g;
  },

  /** A caver's helmet with its lamp shining. */
  lamp: (kit) => {
    const k = kit(44, 24);
    helmet(k, 2, 5);
    for (let i = 0; i < 14; i++)
      k.rect(28 + i, 7 - Math.floor(i / 3), 1, 3 + 2 * Math.floor(i / 3), i % 2 ? 'y' : 'Y');
    return k.g;
  },

  /** Three cave tiles in a row. */
  tiles: (kit) => {
    const k = kit(52, 22);
    tile(k, 3, 4, ['..........', '..........', 'kkkkkkkkkk', 'kkkkkkkkkk', '..........']);
    tile(k, 19, 4, ['...kk.....', '...kk.....', 'kkkkk.....', 'kkkkk.....', '..........']);
    tile(k, 35, 4, ['...kk.....', '...kk.....', 'kkkkkkkkkk', 'kkkkkkkkkk', '...kk.....']);
    k.layer((l) => l.rect(10, 8, 3, 3, 'b'));
    return k.g;
  },

  /** The reveal: a locked door with a "closed" board and boxes nobody got. */
  closed: (kit) => {
    const k = kit(52, 46);
    k.layer((l) => {
      l.rect(8, 4, 26, 38, 'n');
      l.rect(28, 4, 6, 38, 'N');
    });
    k.layer((l) => {
      l.rect(4, 16, 34, 9, 'r');
      l.rect(4, 22, 34, 3, 'R');
    });
    k.rect(7, 19, 28, 2, 'w');
    k.layer((l) => l.disk(29, 32, 1.5, 'y'));
    k.layer((l) => {
      l.rect(38, 32, 12, 10, 'n');
      l.rect(40, 24, 10, 8, 'n');
      l.rect(46, 24, 4, 18, 'N');
    });
    return k.g;
  },
};

export default sprites;
