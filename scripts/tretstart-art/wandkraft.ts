// Wandkraft – a squat rack that folds flat against the wall. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** Brick wall panel, top left (x, y). */
function wall(k: Kit, x: number, y: number, w: number, h: number) {
  k.layer((l) => {
    l.rect(x, y, w, h, 'm');
    for (let j = 5; j < h; j += 6) l.rect(x, y + j, w, 1, 'M');
    for (let j = 0; j * 6 < h; j++)
      for (let i = j % 2 ? 4 : 9; i < w; i += 10)
        l.rect(x + i, y + j * 6, 1, Math.min(5, h - j * 6), 'M');
  });
}

/** A loaded barbell, 50 wide, centre line y. */
function barbell(k: Kit, x: number, y: number) {
  k.layer((l) => l.rect(x, y - 1, 50, 2, 'M'));
  for (const dx of [3, 41]) {
    k.layer((l) => {
      l.rect(x + dx, y - 7, 3, 14, 'r');
      l.rect(x + dx + 3, y - 5, 3, 10, 'R');
    });
  }
}

const sprites: Sprites = {
  rack: (kit) => {
    const k = kit(56, 52);
    wall(k, 8, 2, 40, 46);
    for (const x of [14, 37])
      k.layer((l) => {
        l.rect(x, 6, 5, 43, 'D');
        l.rect(x, 6, 2, 43, 'd');
        for (let y = 9; y < 46; y += 5) l.put(x + 3, y, 'w');
      });
    k.layer((l) => l.rect(14, 5, 28, 4, 'o'));
    barbell(k, 3, 21);
    return k.g;
  },
  /** The same rack folded: a slim bar on the wall, the car fits again. */
  folded: (kit) => {
    const k = kit(60, 52);
    wall(k, 3, 2, 54, 46);
    k.layer((l) => {
      l.rect(8, 6, 44, 4, 'D');
      l.rect(8, 12, 44, 4, 'D');
      l.rect(8, 9, 3, 5, 'o');
      l.rect(49, 9, 3, 5, 'o');
    });
    k.layer((l) => {
      l.rect(18, 22, 24, 10, 'g');
      l.rect(21, 24, 18, 6, 'l');
      l.rect(12, 31, 36, 12, 'g');
      l.rect(12, 39, 36, 4, 'G');
      l.rect(15, 34, 6, 3, 'y');
      l.rect(39, 34, 6, 3, 'y');
    });
    k.layer((l) => l.rect(14, 43, 7, 6, 'D'));
    k.layer((l) => l.rect(39, 43, 7, 6, 'D'));
    return k.g;
  },
  /** Somebody pressing the bar overhead. */
  lift: (kit) => {
    const k = kit(56, 52);
    k.layer((l) => {
      l.rect(16, 9, 4, 14, 's');
      l.rect(36, 9, 4, 14, 'S');
      l.rect(17, 21, 22, 5, 's');
    });
    k.layer((l) => {
      l.disk(28, 16, 5, 's', 'S');
      l.rect(23, 11, 10, 3, 'N');
    });
    k.layer((l) => {
      l.rect(21, 23, 14, 13, 'c');
      l.rect(31, 23, 4, 13, 'C');
      l.rect(21, 36, 5, 13, 'd');
      l.rect(30, 36, 5, 13, 'd');
    });
    barbell(k, 3, 9);
    return k.g;
  },
  /** The problem: the garage is full, the car stands in the rain. */
  garage: (kit) => {
    const k = kit(62, 48);
    k.layer((l) => {
      for (let i = 0; i < 9; i++) l.rect(20 - i * 2, 3 + i, 4 + i * 4, 1, 'R');
      l.rect(4, 12, 36, 33, 'm');
      l.rect(8, 18, 28, 27, 'd');
    });
    for (const x of [12, 30]) k.rect(x, 21, 2, 24, 'M');
    k.rect(8, 29, 28, 2, 'm');
    k.rect(9, 25, 3, 10, 'r');
    k.rect(32, 25, 3, 10, 'r');
    k.rect(17, 40, 10, 5, 'o');
    k.layer((l) => {
      l.rect(46, 30, 10, 6, 'l');
      l.rect(43, 35, 16, 8, 'g');
      l.rect(43, 40, 16, 3, 'G');
    });
    k.layer((l) => l.rect(45, 42, 4, 4, 'D'));
    k.layer((l) => l.rect(53, 42, 4, 4, 'D'));
    for (const [x, y] of [
      [45, 18],
      [51, 14],
      [57, 20],
      [48, 24],
      [55, 26],
    ])
      k.rect(x, y, 1, 3, 'b');
    return k.g;
  },
};
export default sprites;
