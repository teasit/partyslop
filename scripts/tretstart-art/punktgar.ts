// Punktgar – a cheap sous-vide stick with a knob that clips to any pot. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** The stick: white head with an orange knob, steel tube; top left at (x, y), 12 × 40. */
function stick(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x, y, 12, 14, 'w');
    l.rect(x + 9, y, 3, 14, 'm');
    l.rect(x + 2, y + 14, 8, 26, 'm');
    l.rect(x + 7, y + 14, 3, 26, 'M');
    for (let j = y + 18; j < y + 38; j += 3) l.rect(x + 3, j, 4, 1, 'M');
  });
  k.layer((l) => {
    l.disk(x + 6, y + 6, 4, 'o', 'O');
    l.rect(x + 5, y + 3, 2, 3, 'w');
  });
}

/** A pot of water, top left at (x, y), 38 × 28. */
function pot(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x + 2, y + 1, 34, 27, 'm');
    l.rect(x + 30, y + 1, 6, 27, 'M');
    l.rect(x, y, 38, 3, 'M');
    l.rect(x + 4, y + 5, 26, 21, 'b');
    l.rect(x + 25, y + 5, 5, 21, 'B');
    for (const [dx, dy] of [
      [6, 8],
      [12, 11],
      [20, 7],
    ])
      l.rect(x + dx, y + dy, 3, 1, 'l');
  });
}

/** Steak in a vacuum bag, top left at (x, y), 22 × 14. */
function steak(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x, y, 22, 14, 'l');
    l.rect(x, y, 22, 2, 'c');
    l.rect(x + 20, y + 2, 2, 12, 'c');
  });
  k.layer((l) => {
    l.disk(x + 9, y + 8, 4.5, 'r', 'R');
    l.disk(x + 13, y + 8, 4, 'r', 'R');
    l.rect(x + 7, y + 6, 8, 1, 'w');
    l.rect(x + 8, y + 9, 6, 1, 'p');
  });
}

const sprites: Sprites = {
  /** The product: the stick clipped to a pot with a bagged steak inside. */
  stick: (kit) => {
    const k = kit(48, 52);
    pot(k, 3, 20);
    steak(k, 7, 31);
    stick(k, 31, 3);
    k.layer((l) => l.rect(30, 18, 14, 3, 'd'));
    return k.g;
  },

  steak: (kit) => {
    const k = kit(28, 20);
    steak(k, 3, 3);
    return k.g;
  },

  /** The problem: a bulky lab water bath with a big price tag. */
  lab: (kit) => {
    const k = kit(60, 44);
    k.layer((l) => {
      l.rect(4, 12, 40, 28, 'D');
      l.rect(38, 12, 6, 28, 'd');
      l.rect(8, 16, 26, 10, 'b');
      l.rect(29, 16, 5, 10, 'B');
      l.rect(8, 30, 8, 6, 'c');
      l.rect(20, 30, 4, 4, 'r');
      l.rect(27, 30, 4, 4, 'g');
      l.rect(6, 8, 36, 4, 'm');
      l.rect(4, 40, 6, 2, 'M');
      l.rect(38, 40, 6, 2, 'M');
    });
    k.paste(9, 31, ['www.ww', '..w.w.', 'www.ww']);
    k.layer((l) => {
      l.rect(42, 2, 16, 10, 'y');
      l.rect(42, 10, 16, 2, 'Y');
      l.put(41, 6, 'y');
    });
    k.paste(44, 4, ['.k..kk.kk.kk', 'kkk.kk.kk.kk', '.k..kk.kk.kk', 'kk..kk.kk.kk']);
    return k.g;
  },

  /** The reveal: three rival sticks with small green price tags. */
  rivals: (kit) => {
    const k = kit(60, 48);
    for (const [i, x] of [6, 24, 42].entries()) {
      k.layer((l) => {
        l.rect(x, 4, 10, 12, i === 1 ? 'D' : 'u');
        l.rect(x + 7, 4, 3, 12, i === 1 ? 'd' : 'U');
        l.rect(x + 2, 7, 6, 4, 'c');
        l.rect(x + 2, 16, 6, 28, 'm');
        l.rect(x + 6, 16, 2, 28, 'M');
      });
      k.layer((l) => {
        l.rect(x - 4, 26, 10, 7, 'g');
        l.rect(x - 4, 31, 10, 2, 'G');
      });
      k.paste(x - 3, 27, ['ww.ww.', '.w.w.w', 'ww.ww.']);
    }
    return k.g;
  },
};

export default sprites;
