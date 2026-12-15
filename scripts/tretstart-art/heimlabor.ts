// Heimlabor – health test kits for home. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** A drop, tip at the top, centre (cx, cy) of its round part. */
function drop(k: Kit, cx: number, cy: number, r: number, ch: string, shade: string) {
  k.layer((l) => {
    l.disk(cx, cy, r, ch, shade);
    for (let i = 0; i < r + 2; i++) {
      const w = Math.max(1, Math.round((r * 2 * (i + 1)) / (r + 3)));
      l.rect(Math.round(cx - w / 2), Math.round(cy - r - (r + 1 - i)), w, 1, ch);
    }
  });
}

const sprites: Sprites = {
  /** The kit: an open box with a sample tube and a card. */
  kit: (kit) => {
    const k = kit(46, 40);
    k.layer((l) => {
      l.rect(4, 4, 38, 9, 'c');
      l.rect(4, 11, 38, 2, 'C');
    });
    k.layer((l) => {
      l.rect(4, 15, 38, 21, 'w');
      l.rect(36, 15, 6, 21, 'm');
      l.rect(4, 33, 38, 3, 'm');
    });
    k.layer((l) => {
      l.rect(9, 18, 6, 15, 'l');
      l.rect(9, 25, 6, 8, 'r');
      l.rect(13, 25, 2, 8, 'R');
      l.rect(8, 16, 8, 3, 'b');
    });
    k.layer((l) => l.rect(20, 19, 13, 12, 'g'));
    k.paste(22, 21, ['...w.....', '...w.....', '.wwwww...', '...w.....', '...w.....']);
    k.rect(22, 28, 9, 1, 'G');
    k.rect(16, 7, 14, 2, 'w');
    return k.g;
  },

  /** The problem: a waiting room chair, a clock, a number slip. */
  warten: (kit) => {
    const k = kit(50, 40);
    k.layer((l) => {
      l.disk(13, 12, 9, 'w', 'm');
    });
    k.rect(13, 6, 1, 7, 'k');
    k.rect(13, 12, 5, 1, 'k');
    k.layer((l) => {
      l.rect(28, 12, 4, 24, 'b');
      l.rect(28, 24, 18, 4, 'b');
      l.rect(28, 27, 18, 1, 'B');
      l.rect(43, 28, 3, 8, 'B');
      l.rect(28, 28, 3, 8, 'B');
    });
    k.layer((l) => {
      l.rect(5, 26, 15, 10, 'y');
      l.rect(5, 34, 15, 2, 'Y');
    });
    k.paste(8, 28, ['kkk.kkk', 'k.k...k', 'kkk..k.', '..k.k..', 'kkk.k..']);
    return k.g;
  },

  /** A drop of blood on a fingertip. */
  tropfen: (kit) => {
    const k = kit(30, 40);
    k.layer((l) => {
      l.rect(9, 20, 12, 18, 's');
      l.rect(18, 20, 3, 18, 'S');
      l.disk(15, 20, 6, 's', 'S');
      l.rect(11, 17, 8, 3, 'w');
    });
    drop(k, 15, 9, 4, 'r', 'R');
    k.put(13, 8, 'w');
    return k.g;
  },

  /** The return envelope with a green check. */
  brief: (kit) => {
    const k = kit(44, 32);
    k.layer((l) => {
      l.rect(3, 6, 38, 23, 'w');
      l.rect(3, 26, 38, 3, 'm');
    });
    for (let i = 0; i < 12; i++) {
      k.put(4 + i * 1.5, 7 + i, 'M');
      k.put(39 - i * 1.5, 7 + i, 'M');
    }
    k.layer((l) => l.disk(32, 21, 6, 'g', 'G'));
    k.paste(29, 19, ['.....w', '....w.', 'w..w..', '.ww...']);
    return k.g;
  },
};

export default sprites;
