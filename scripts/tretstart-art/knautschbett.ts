// Knautschbett – a bean bag that opens into a bed. Palette: scripts/game-icons.ts.
import type { Sprites } from '../tretstart-art.ts';

const sprites: Sprites = {
  bag: (kit) => {
    const k = kit(48, 40);
    k.layer((l) => {
      for (let j = 0; j < 33; j++) {
        const w = Math.round(21 * Math.sin(Math.min(1.75, 0.45 + j * 0.05)));
        l.rect(24 - w, 4 + j, 2 * w, 1, 'u');
        l.rect(24 + Math.round(w * 0.55), 4 + j, w - Math.round(w * 0.55), 1, 'U');
      }
    });
    k.layer((l) => l.rect(20, 2, 8, 4, 'U'));
    for (let i = 0; i < 10; i++) {
      k.put(18 - (i >> 1), 10 + i * 2, 'U');
      k.put(18 - (i >> 1), 11 + i * 2, 'U');
    }
    k.rect(15, 26, 14, 1, 'U');
    k.rect(17, 27, 10, 1, 'U');
    return k.g;
  },
  /** Unfolded: a thick mattress with pillow and a sleeper. */
  bed: (kit) => {
    const k = kit(62, 36);
    k.layer((l) => {
      l.rect(3, 19, 56, 13, 'w');
      l.rect(3, 28, 56, 4, 'm');
      l.put(3, 19, '.');
      l.put(58, 19, '.');
    });
    k.layer((l) => {
      l.rect(5, 13, 15, 8, 'l');
      l.rect(5, 19, 15, 2, 'c');
    });
    k.layer((l) => {
      l.disk(18, 12, 5, 's', 'S');
      l.rect(14, 6, 9, 3, 'N');
    });
    k.rect(19, 12, 2, 1, 'k');
    k.layer((l) => {
      l.rect(22, 11, 35, 12, 'u');
      l.rect(22, 20, 35, 3, 'U');
    });
    k.paste(
      29,
      1,
      ['www..', '..w..', '.w...', 'www..'].map((r) => r.replace(/w/g, 'b')),
    );
    k.paste(35, 4, ['bbb', '.b.', 'bbb']);
    return k.g;
  },
  /** The problem: a flat airbed and its pump. */
  airbed: (kit) => {
    const k = kit(60, 40);
    k.layer((l) => {
      l.rect(3, 30, 38, 6, 'b');
      l.rect(3, 34, 38, 2, 'B');
      l.rect(5, 26, 11, 5, 'b');
      l.rect(24, 28, 9, 3, 'b');
    });
    k.layer((l) => {
      l.rect(43, 30, 5, 2, 'D');
      l.rect(46, 18, 10, 18, 'r');
      l.rect(53, 18, 3, 18, 'R');
    });
    k.layer((l) => {
      l.rect(50, 7, 2, 11, 'M');
      l.rect(45, 4, 12, 4, 'D');
    });
    k.paste(
      16,
      12,
      ['.w.w.', 'w.w.w'].map((r) => r.replace(/w/g, 'M')),
    );
    k.paste(13, 17, ['M..M..M', '.M..M..']);
    return k.g;
  },
};
export default sprites;
