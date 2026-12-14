// Garstab – a sous-vide stick clipped to a pot, controlled by a phone app. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** Steak in a vacuum bag, top left at (x, y), 20 × 14. */
function bag(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x, y, 20, 14, 'l');
    l.rect(x, y, 20, 2, 'c');
    l.rect(x + 18, y + 2, 2, 12, 'c');
  });
  k.layer((l) => {
    l.disk(x + 8, y + 8, 4.5, 'r', 'R');
    l.disk(x + 12, y + 8, 4, 'r', 'R');
    l.rect(x + 7, y + 7, 6, 1, 'p');
    l.put(x + 9, y + 9, 'p');
  });
}

/** The stick: dark body, display with a temperature, clip; top left at (x, y), 10 × 40. */
function stick(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x, y, 10, 16, 'D');
    l.rect(x + 8, y, 2, 16, 'd');
    l.rect(x + 2, y + 3, 6, 5, 'c');
    l.rect(x + 2, y + 7, 6, 1, 'C');
    l.disk(x + 5, y + 12, 1.8, 'o', 'O');
    l.rect(x + 2, y + 16, 6, 24, 'm');
    l.rect(x + 6, y + 16, 2, 24, 'M');
    for (let j = y + 20; j < y + 38; j += 3) l.rect(x + 3, j, 3, 1, 'M');
  });
  k.paste(x + 3, y + 4, ['w.ww', 'w..w', 'w.ww']);
}

const sprites: Sprites = {
  /** The product: stick clipped to a pot of water with a bagged steak inside. */
  stick: (kit) => {
    const k = kit(46, 50);
    k.layer((l) => {
      l.rect(4, 18, 38, 28, 'm');
      l.rect(36, 18, 6, 28, 'M');
      l.rect(2, 17, 42, 3, 'M');
      l.rect(6, 22, 30, 22, 'b');
      l.rect(30, 22, 6, 22, 'B');
      for (const [x, y] of [
        [9, 25],
        [14, 28],
        [24, 24],
      ])
        l.rect(x, y, 3, 1, 'l');
    });
    bag(k, 8, 30);
    stick(k, 31, 2);
    k.layer((l) => {
      l.rect(30, 16, 12, 3, 'd');
    });
    return k.g;
  },

  /** The problem: a pan with a burnt steak and smoke. */
  pan: (kit) => {
    const k = kit(56, 40);
    k.layer((l) => {
      l.rect(4, 26, 32, 8, 'D');
      l.rect(6, 34, 28, 2, 'd');
      l.rect(36, 27, 18, 4, 'n');
      l.rect(36, 30, 18, 1, 'N');
    });
    k.layer((l) => {
      l.disk(16, 26, 6, 'N');
      l.disk(23, 26, 6, 'N');
      l.rect(10, 26, 20, 3, 'D');
      for (const x of [13, 17, 21, 25]) l.rect(x, 21, 1, 5, 'D');
    });
    k.layer((l) => {
      l.disk(12, 12, 4, 'm', 'M');
      l.disk(18, 8, 5, 'm', 'M');
      l.disk(26, 11, 4, 'm', 'M');
      l.disk(22, 15, 3, 'm', 'M');
    });
    return k.g;
  },

  bag: (kit) => {
    const k = kit(26, 20);
    bag(k, 3, 3);
    return k.g;
  },

  /** Phone with a big temperature dial and a green "done" bar. */
  app: (kit) => {
    const k = kit(26, 42);
    k.layer((l) => {
      l.rect(4, 2, 18, 38, 'D');
      l.rect(6, 6, 14, 27, 'w');
      l.rect(11, 4, 4, 1, 'M');
      l.disk(13, 36.5, 1.6, 'M');
    });
    k.layer((l) => {
      l.disk(13, 15, 6, 'o', 'O');
      l.disk(13, 15, 3.5, 'w');
    });
    k.paste(12, 11, ['.k', '.k', '.k', 'kk']);
    k.layer((l) => {
      l.rect(8, 25, 10, 5, 'g');
      l.rect(8, 29, 10, 1, 'G');
    });
    k.paste(10, 26, ['....w.', '...w..', 'w.w...', '.w....']);
    return k.g;
  },
};

export default sprites;
