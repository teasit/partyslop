// Ohrfit – wireless earbuds with a music player and fitness sensors. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** One earbud, centre of the round body at (cx, cy); `flip` mirrors the stem to the left. */
function bud(k: Kit, cx: number, cy: number, flip = false) {
  const tx = flip ? cx + 5 : cx - 9;
  k.layer((l) => {
    l.rect(tx, cy - 2, 4, 5, 'c');
    l.rect(tx + (flip ? 3 : 0), cy - 2, 1, 5, 'C');
  });
  k.layer((l) => {
    l.disk(cx, cy, 6.5, 'd', 'D');
    l.disk(cx, cy, 4, 'M', 'm');
    l.rect(cx - 1, cy - 3, 2, 1, 'w');
  });
  k.put(cx + (flip ? -3 : 3), cy + 4, 'g');
}

const sprites: Sprites = {
  /** The product: two earbuds above an open charging case. */
  buds: (kit) => {
    const k = kit(48, 40);
    k.layer((l) => {
      l.rect(6, 24, 36, 13, 'D');
      l.rect(6, 34, 36, 3, 'd');
      l.rect(10, 24, 28, 4, 'd');
      l.rect(22, 30, 4, 1, 'g');
    });
    bud(k, 13, 12);
    bud(k, 35, 12, true);
    return k.g;
  },

  /** The problem: old wired earphones in a tangled knot. */
  tangle: (kit) => {
    const k = kit(48, 40);
    k.layer((l) => {
      const pts: [number, number][] = [];
      for (let t = 0; t < 60; t++) {
        const a = t * 0.42;
        pts.push([24 + Math.cos(a) * (8 + (t % 7)), 22 + Math.sin(a * 1.3) * (7 + (t % 5))]);
      }
      for (const [x, y] of pts) l.rect(x, y, 2, 2, 'w');
      for (let y = 30; y < 38; y++) l.rect(24, y, 2, 1, 'w');
      l.rect(22, 36, 6, 3, 'm');
    });
    k.layer((l) => {
      l.disk(8, 7, 4.5, 'w', 'm');
      l.disk(40, 6, 4.5, 'w', 'm');
    });
    k.layer((l) => {
      for (let i = 0; i < 8; i++) l.rect(10 + i, 10 + i, 2, 2, 'w');
      for (let i = 0; i < 8; i++) l.rect(37 - i, 9 + i, 2, 2, 'w');
    });
    return k.g;
  },

  /** A runner with a heart above: Ohrfit measures while you run. */
  runner: (kit) => {
    const k = kit(40, 36);
    k.layer((l) => {
      l.disk(22, 6, 4, 's', 'S');
      l.rect(19, 2, 6, 2, 'N');
      l.rect(17, 11, 9, 10, 'o');
      l.rect(23, 11, 3, 10, 'O');
      // arms
      l.rect(26, 12, 6, 2, 's');
      l.rect(31, 8, 2, 5, 's');
      l.rect(11, 15, 6, 2, 's');
      // legs: one forward, one back
      l.rect(22, 21, 3, 6, 'd');
      l.rect(24, 26, 7, 3, 'd');
      l.rect(17, 21, 3, 5, 'd');
      l.rect(11, 25, 8, 3, 'd');
    });
    k.layer((l) => l.rect(25, 6, 2, 2, 'c'));
    for (const [x, y] of [
      [3, 12],
      [1, 18],
      [4, 24],
    ])
      k.rect(x, y, 5, 1, 'm');
    return k.g;
  },

  /** A heart with a pulse line through it. */
  heartbeat: (kit) => {
    const k = kit(40, 30);
    k.layer((l) => {
      l.disk(14, 10, 7, 'r');
      l.disk(26, 10, 7, 'r');
      for (let y = 11; y < 27; y++) l.rect(7 + (y - 11), y, 26 - 2 * (y - 11), 1, 'r');
      for (let y = 11; y < 27; y++) l.put(32 - (y - 11), y, 'R');
      l.rect(11, 6, 2, 2, 'w');
    });
    k.paste(1, 8, [
      '.................w.....................',
      '................w.w....................',
      '...............w...w...................',
      'wwwwwwwwwwwwww.....w.....w..wwwwwwwwwww',
      '..............w.....w...w.w............',
      '.....................w.w...............',
      '......................w................',
    ]);
    return k.g;
  },

  /** The reveal: the earbuds packed away in a cardboard box. */
  packed: (kit) => {
    const k = kit(48, 40);
    bud(k, 16, 10);
    bud(k, 32, 12, true);
    k.layer((l) => {
      l.rect(6, 18, 36, 19, 'n');
      l.rect(36, 18, 6, 19, 'N');
      l.rect(2, 14, 12, 5, 'n');
      l.rect(34, 14, 12, 5, 'N');
      l.rect(14, 26, 20, 4, 'y');
    });
    k.put(20, 27, 'Y');
    k.rect(17, 28, 14, 1, 'Y');
    return k.g;
  },
};

export default sprites;
