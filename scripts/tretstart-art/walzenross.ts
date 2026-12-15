// Walzenross – an e-bike with fat tyres. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** One spoked wheel. */
function wheel(k: Kit, cx: number, cy: number, r: number, tyre: number) {
  k.layer((l) => {
    l.disk(cx, cy, r, 'D');
    l.disk(cx, cy, r - tyre, 'm');
    l.disk(cx, cy, r - tyre - 1, 'w');
    l.rect(cx - r + tyre, cy, 2 * (r - tyre), 1, 'M');
    l.rect(cx, cy - r + tyre, 1, 2 * (r - tyre), 'M');
    l.disk(cx + 0.5, cy + 0.5, 1.6, 'd');
  });
}

/** A straight tube from (x0, y0) to (x1, y1). */
function tube(k: Kit, x0: number, y0: number, x1: number, y1: number, ch: string, w = 2) {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
  for (let i = 0; i <= n; i++)
    k.rect(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), w, w, ch);
}

/** A phone, 18 × 34 at (3, 2); `screen` fills the display (6–17 × 6–27). */
function phone(k: Kit, screen: (k: Kit) => void) {
  k.layer((l) => {
    l.rect(3, 2, 18, 34, 'D');
    l.rect(6, 6, 12, 23, 'b');
    l.rect(10, 4, 4, 1, 'M');
    l.disk(12, 32.5, 1.6, 'M');
  });
  screen(k);
}

/** The fat-tyre bike, front wheel right; 62 × 42. */
function bike(k: Kit, y = 0) {
  wheel(k, 14, 28 + y, 11, 5);
  wheel(k, 48, 28 + y, 11, 5);
  k.layer((l) => {
    tube(l, 14, 27 + y, 22, 14 + y, 'o');
    tube(l, 14, 27 + y, 28, 28 + y, 'O');
    tube(l, 28, 28 + y, 21, 12 + y, 'o');
    tube(l, 28, 28 + y, 42, 13 + y, 'o', 3);
    tube(l, 22, 14 + y, 41, 12 + y, 'o');
    tube(l, 41, 8 + y, 48, 27 + y, 'O');
  });
  k.layer((l) => {
    l.rect(16, 9 + y, 11, 3, 'd');
    l.rect(38, 5 + y, 9, 2, 'd');
  });
  k.layer((l) => l.disk(29, 29 + y, 3.5, 'M', 'd'));
}

const sprites: Sprites = {
  bike: (kit) => {
    const k = kit(62, 42);
    bike(k);
    return k.g;
  },

  /** A thin-tyred bike sunk into the sand. */
  stuck: (kit) => {
    const k = kit(62, 42);
    k.layer((l) => l.disk(52, 8, 5, 'y', 'Y'));
    wheel(k, 14, 28, 10, 2);
    wheel(k, 46, 28, 10, 2);
    k.layer((l) => {
      tube(l, 14, 27, 22, 14, 'b');
      tube(l, 22, 14, 40, 13, 'b');
      tube(l, 28, 28, 40, 13, 'b');
      tube(l, 40, 9, 46, 27, 'B');
    });
    k.layer((l) => {
      l.rect(1, 30, 60, 11, 'y');
      l.rect(1, 37, 60, 4, 'Y');
      l.rect(6, 28, 16, 2, 'y');
      l.rect(38, 28, 16, 2, 'y');
    });
    for (const [x, y] of [
      [8, 33],
      [20, 35],
      [33, 32],
      [44, 34],
      [55, 33],
    ])
      k.put(x, y, 'O');
    return k.g;
  },

  /** Web shop with a green buy button. */
  phone: (kit) => {
    const k = kit(24, 38);
    phone(k, (s) => {
      s.rect(7, 8, 10, 9, 'w');
      s.disk(9.5, 14, 2, 'd');
      s.disk(14.5, 14, 2, 'd');
      s.rect(9, 11, 6, 1, 'o');
      s.rect(7, 21, 10, 5, 'g');
      s.rect(9, 23, 6, 1, 'w');
    });
    return k.g;
  },

  /** The auction: the bike on a block under a hammer. */
  auction: (kit) => {
    const k = kit(62, 60);
    bike(k, 14);
    k.layer((l) => {
      l.rect(2, 54, 58, 5, 'n');
      l.rect(2, 57, 58, 2, 'N');
    });
    k.layer((l) => {
      tube(l, 12, 6, 28, 14, 'n', 3);
      l.rect(5, 2, 8, 13, 'N');
      l.rect(5, 2, 8, 3, 'y');
      l.rect(5, 12, 8, 3, 'y');
    });
    return k.g;
  },
};

export default sprites;
