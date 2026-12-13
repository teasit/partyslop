// Designblitz – a flash-sale design shop. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** A stopwatch, centre (cx, cy), radius r, hand pointing to "almost over". */
function watch(k: Kit, cx: number, cy: number, r: number) {
  k.layer((l) => {
    l.rect(cx - 2, cy - r - 4, 4, 3, 'M');
    l.rect(cx - 3, cy - r - 5, 6, 2, 'd');
    l.disk(cx, cy, r, 'r', 'R');
    l.disk(cx, cy, r - 2.5, 'w');
    // red slice = time already gone
    for (let y = Math.floor(cy - r); y <= cy + r; y++)
      for (let x = Math.floor(cx - r); x <= cx + r; x++) {
        const dx = x + 0.5 - cx;
        const dy = y + 0.5 - cy;
        const d = Math.hypot(dx, dy);
        if (d > r - 2.5) continue;
        const a = (Math.atan2(dx, -dy) + 2 * Math.PI) % (2 * Math.PI);
        if (a < Math.PI * 1.6) l.put(x, y, 'p');
      }
    for (let i = 0; i < r - 3; i++) l.put(cx - 0.5, cy - i, 'd');
    for (let i = 0; i < r - 4; i++) l.put(cx - i * 0.8, cy - i * 0.6, 'd');
    l.disk(cx, cy, 1.2, 'd');
  });
}

/** A designer lamp, top left at (x, y), 14 × 20. */
function lamp(k: Kit, x: number, y: number) {
  k.layer((l) => {
    for (let j = 0; j < 7; j++) l.rect(x + 5 - j, y + j, 4 + 2 * j, 1, j > 4 ? 'O' : 'y');
    l.rect(x + 6, y + 7, 2, 10, 'd');
    l.rect(x + 2, y + 17, 10, 3, 'D');
  });
}

const sprites: Sprites = {
  /** The shop: a browser window with a lamp on offer, a price tag and a countdown bar. */
  shop: (kit) => {
    const k = kit(52, 44);
    k.layer((l) => {
      l.rect(2, 4, 46, 36, 'w');
      l.rect(2, 4, 46, 6, 'u');
      l.rect(2, 9, 46, 1, 'U');
      l.rect(44, 10, 4, 30, 'm');
    });
    k.disk(6, 7, 1.2, 'r');
    k.disk(10, 7, 1.2, 'y');
    k.disk(14, 7, 1.2, 'g');
    lamp(k, 8, 14);
    k.layer((l) => {
      l.rect(27, 15, 14, 8, 'p');
      l.rect(25, 17, 2, 4, 'p');
      l.rect(27, 21, 14, 2, 'P');
    });
    k.paste(31, 15, ['ww...w', 'ww..w.', '...w..', '..w...', '.w..ww', 'w...ww']);
    k.layer((l) => {
      l.rect(25, 28, 16, 4, 'M');
      l.rect(25, 28, 5, 4, 'r');
    });
    k.layer((l) => l.rect(25, 34, 16, 4, 'g'));
    k.paste(30, 35, ['wwwwww']);
    return k.g;
  },

  /** The countdown. */
  clock: (kit) => {
    const k = kit(32, 36);
    watch(k, 16, 20, 13);
    return k.g;
  },

  /** The problem: a magnifier over a row of identical grey boxes. */
  search: (kit) => {
    const k = kit(52, 36);
    for (let i = 0; i < 4; i++)
      k.layer((l) => {
        l.rect(3 + i * 12, 18, 10, 14, 'm');
        l.rect(10 + i * 12, 18, 3, 14, 'M');
      });
    k.layer((l) => {
      l.disk(22, 14, 10, 'd');
      l.disk(22, 14, 7.5, 'l');
      l.rect(17, 9, 3, 2, 'w');
      for (let i = 0; i < 9; i++) l.rect(29 + i, 21 + i, 3, 3, 'n');
    });
    k.paste(20, 11, ['www', '..w', '.w.', '...', '.w.']);
    return k.g;
  },

  /** The reveal: a huge price tag torn, only a small stub with a coin is left. */
  sale: (kit) => {
    const k = kit(56, 44);
    k.layer((l) => {
      l.rect(4, 6, 28, 16, 'y');
      l.rect(1, 10, 3, 8, 'y');
      l.rect(4, 19, 28, 3, 'Y');
      l.disk(7, 14, 1.5, 'w');
      for (let j = 0; j < 16; j++) l.put(32 + (j % 3 === 1 ? 1 : 0), 6 + j, 'y');
    });
    for (const x of [11, 18, 25])
      k.paste(x, 8, ['..d..', '.ddd.', 'd.d..', '.ddd.', '..d.d', '.ddd.', '..d..']);
    k.layer((l) => {
      for (let j = 0; j < 16; j++) l.put(38 + (j % 3 === 1 ? 1 : 0), 22 + j, 'y');
      l.rect(39, 22, 14, 16, 'y');
      l.rect(39, 35, 14, 3, 'Y');
    });
    k.layer((l) => {
      l.disk(46, 29, 4, 'y', 'Y');
      l.rect(46, 27, 1, 4, 'Y');
    });
    // arrow falling from the big tag to the stub
    k.layer((l) => {
      for (let i = 0; i < 12; i++) l.rect(22 + i, 26 + i * 0.8, 2, 2, 'r');
      l.rect(31, 36, 5, 2, 'r');
      l.rect(34, 32, 2, 5, 'r');
    });
    return k.g;
  },
};

export default sprites;
