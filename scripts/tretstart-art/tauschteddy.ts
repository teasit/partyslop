// Tauschteddy – toys by subscription: rent, play, send back. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** A teddy bear, centre of the head at (cx, cy). */
function teddy(k: Kit, cx: number, cy: number) {
  k.layer((l) => {
    l.disk(cx - 6, cy - 6, 3, 'n', 'N');
    l.disk(cx + 6, cy - 6, 3, 'n', 'N');
    l.disk(cx - 9, cy + 12, 3.5, 'n', 'N');
    l.disk(cx + 9, cy + 12, 3.5, 'n', 'N');
    l.disk(cx - 5, cy + 22, 4, 'n', 'N');
    l.disk(cx + 5, cy + 22, 4, 'n', 'N');
    l.disk(cx, cy + 14, 8, 'n', 'N');
    l.disk(cx, cy, 8, 'n', 'N');
  });
  k.disk(cx, cy + 15, 4.5, 's');
  k.disk(cx, cy + 3, 3.5, 's');
  k.put(cx - 4, cy - 2, 'k');
  k.put(cx + 3, cy - 2, 'k');
  k.rect(cx - 1, cy + 1, 2, 2, 'k');
}

/** A toy block with a letter-like mark. */
function block(k: Kit, x: number, y: number, ch: string, shade: string) {
  k.layer((l) => {
    l.rect(x, y, 9, 9, ch);
    l.rect(x + 7, y, 2, 9, shade);
    l.rect(x, y + 7, 9, 2, shade);
  });
  k.rect(x + 2, y + 2, 3, 3, 'w');
}

/** A ball. */
function ball(k: Kit, cx: number, cy: number, r: number) {
  k.layer((l) => l.disk(cx, cy, r, 'r', 'R'));
  k.rect(Math.round(cx - r), Math.round(cy - 1), Math.round(r * 2), 2, 'w');
}

const sprites: Sprites = {
  teddy: (kit) => {
    const k = kit(34, 44);
    teddy(k, 17, 12);
    return k.g;
  },

  /** The problem: a heap of toys nobody plays with. */
  berg: (kit) => {
    const k = kit(60, 42);
    block(k, 22, 4, 'c', 'C');
    block(k, 14, 13, 'y', 'Y');
    block(k, 27, 14, 'p', 'P');
    ball(k, 43, 18, 6);
    block(k, 5, 23, 'g', 'G');
    block(k, 18, 24, 'u', 'U');
    block(k, 31, 25, 'o', 'O');
    block(k, 44, 26, 'b', 'B');
    ball(k, 12, 35, 4);
    k.layer((l) => l.rect(2, 36, 56, 3, 'm'));
    return k.g;
  },

  /** The parcel: an open box with toys looking out. */
  kiste: (kit) => {
    const k = kit(46, 42);
    block(k, 9, 6, 'c', 'C');
    ball(k, 33, 11, 6);
    k.layer((l) => {
      l.disk(17, 9, 2.5, 'n', 'N');
      l.disk(27, 9, 2.5, 'n', 'N');
      l.disk(22, 14, 6, 'n', 'N');
    });
    k.put(20, 13, 'k');
    k.put(24, 13, 'k');
    k.rect(21, 15, 2, 2, 'k');
    k.layer((l) => {
      l.rect(4, 19, 38, 19, 'n');
      l.rect(36, 19, 6, 19, 'N');
      l.rect(4, 19, 38, 3, 'N');
    });
    k.rect(18, 26, 10, 6, 'w');
    k.paste(20, 27, ['r.r.r.', '.r.r.r', 'rrrrrr', '.rrrr.']);
    return k.g;
  },
};

export default sprites;
