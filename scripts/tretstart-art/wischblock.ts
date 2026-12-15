// Wischblock – a reusable notebook whose pages are scanned to the cloud and wiped clean.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** Spiral notebook, top left at (x, y), 26 × 34. */
function notebook(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x, y, 26, 34, 'b');
    l.rect(x + 22, y, 4, 34, 'B');
    l.rect(x + 4, y + 4, 16, 26, 'w');
    for (let j = 0; j < 5; j++) l.rect(x + 6, y + 8 + j * 4, 12 - (j % 2) * 4, 1, 'M');
  });
  for (let j = 0; j < 8; j++) k.rect(x - 1, y + 2 + j * 4, 3, 2, 'm');
}

const sprites: Sprites = {
  /** The notebook with its pen. */
  notebook: (kit) => {
    const k = kit(44, 42);
    notebook(k, 5, 4);
    k.layer((l) => {
      for (let i = 0; i < 22; i++) l.rect(34 + Math.round(i / 5), 8 + i, 3, 1, i < 4 ? 'p' : 'd');
      l.rect(38, 30, 3, 3, 'y');
      l.put(39, 33, 'D');
    });
    return k.g;
  },

  /** The problem: a pile of full paper notebooks. */
  pile: (kit) => {
    const k = kit(46, 36);
    const cols = ['r', 'g', 'y', 'u', 'o'];
    const shade = ['R', 'G', 'Y', 'U', 'O'];
    cols.forEach((c, i) =>
      k.layer((l) => {
        const x = 5 + ((i * 3) % 5);
        const y = 27 - i * 6;
        l.rect(x, y, 34, 5, c);
        l.rect(x, y + 4, 34, 1, shade[i]);
        l.rect(x + 30, y + 1, 4, 3, 'w');
      }),
    );
    return k.g;
  },

  /** A phone photographs the page and sends it to the cloud. */
  scan: (kit) => {
    const k = kit(44, 42);
    k.layer((l) => {
      l.rect(4, 8, 18, 32, 'D');
      l.rect(6, 12, 14, 22, 'w');
      for (let j = 0; j < 4; j++) l.rect(8, 15 + j * 4, 10 - (j % 2) * 3, 1, 'M');
      l.disk(13, 37, 1.5, 'M');
    });
    k.layer((l) => {
      l.disk(30, 12, 5, 'l', 'c');
      l.disk(36, 10, 6, 'l', 'c');
      l.rect(26, 12, 16, 6, 'l');
      l.rect(26, 17, 16, 1, 'c');
    });
    k.paste(24, 24, ['...w...', '..www..', '.wwwww.', '...w...', '...w...', '...w...']);
    return k.g;
  },

  /** A damp cloth wipes the page clean. */
  cloth: (kit) => {
    const k = kit(44, 36);
    k.layer((l) => {
      l.rect(4, 6, 36, 26, 'w');
      l.rect(36, 6, 4, 26, 'm');
      l.rect(8, 11, 12, 1, 'M');
      l.rect(8, 15, 8, 1, 'M');
    });
    k.layer((l) => {
      l.rect(18, 14, 18, 12, 'c');
      l.rect(18, 24, 18, 2, 'C');
      l.rect(21, 17, 4, 1, 'l');
    });
    for (const [x, y] of [
      [14, 22],
      [12, 26],
      [16, 28],
    ])
      k.put(x, y, 'c');
    return k.g;
  },
};

export default sprites;
