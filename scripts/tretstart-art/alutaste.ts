// Alutaste – an aluminium keyboard with a hinge that turns a tablet into a laptop. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** Tablet screen standing up, top left at (x, y), w × h. */
function tablet(k: Kit, x: number, y: number, w: number, h: number) {
  k.layer((l) => {
    l.rect(x, y, w, h, 'D');
    l.rect(x + 2, y + 2, w - 4, h - 4, 'b');
    l.rect(x + w - 6, y + 2, 4, h - 4, 'B');
    l.rect(x + 4, y + 5, w - 14, 2, 'w');
    l.rect(x + 4, y + 9, w - 18, 2, 'l');
    l.rect(x + 4, y + 13, w - 12, 2, 'l');
  });
}

/** Aluminium keyboard deck, top left at (x, y), w × 10. */
function deck(k: Kit, x: number, y: number, w: number) {
  k.layer((l) => {
    l.rect(x, y, w, 10, 'm');
    l.rect(x, y + 8, w, 2, 'M');
    for (let j = 0; j < 3; j++)
      for (let i = x + 3 + (j % 2); i < x + w - 4; i += 3) l.rect(i, y + 1 + j * 2, 2, 1, 'd');
    l.rect(x + 8, y + 7, w - 16, 1, 'd');
  });
}

const sprites: Sprites = {
  /** The product: tablet clicked into the aluminium keyboard, like a laptop. */
  keyboard: (kit) => {
    const k = kit(52, 44);
    tablet(k, 7, 3, 38, 28);
    k.layer((l) => {
      l.rect(9, 30, 6, 4, 'M');
      l.rect(37, 30, 6, 4, 'M');
    });
    deck(k, 3, 33, 46);
    return k.g;
  },

  /** The problem: a tablet with the on-screen keyboard covering half of the text. */
  tablet: (kit) => {
    const k = kit(44, 34);
    k.layer((l) => {
      l.rect(3, 3, 38, 28, 'D');
      l.rect(5, 5, 34, 24, 'w');
      l.rect(7, 7, 22, 2, 'm');
      l.rect(7, 11, 16, 2, 'm');
      l.rect(5, 16, 34, 13, 'M');
      for (let j = 0; j < 3; j++)
        for (let i = 7; i < 37; i += 4) l.rect(i + (j % 2), 18 + j * 3, 3, 2, 'w');
    });
    return k.g;
  },

  /** The hinge: two clamps holding the tablet edge, with a curved angle arrow. */
  hinge: (kit) => {
    const k = kit(40, 36);
    k.layer((l) => l.rect(4, 24, 32, 6, 'm'));
    k.layer((l) => {
      l.rect(9, 17, 6, 9, 'M');
      l.rect(25, 17, 6, 9, 'M');
    });
    k.layer((l) => {
      l.rect(8, 4, 24, 15, 'D');
      l.rect(10, 6, 20, 11, 'b');
    });
    k.paste(13, 8, ['..........y', '.........yy', 'yyyyyyyyyyy', '.........yy', '..........y']);
    return k.g;
  },

  /** The reveal: the keyboard cracked in two with a red sign saying "ZU" (closed). */
  crack: (kit) => {
    const k = kit(60, 40);
    k.layer((l) => {
      l.rect(3, 22, 26, 10, 'm');
      l.rect(3, 30, 26, 2, 'M');
      for (let i = 5; i < 26; i += 3) l.rect(i, 24, 2, 1, 'd');
    });
    k.layer((l) => {
      l.rect(33, 25, 24, 10, 'm');
      l.rect(33, 33, 24, 2, 'M');
      for (let i = 35; i < 54; i += 3) l.rect(i, 27, 2, 1, 'd');
    });
    k.layer((l) => {
      l.rect(16, 2, 28, 14, 'r');
      l.rect(16, 13, 28, 3, 'R');
      l.rect(29, 16, 2, 6, 'n');
    });
    k.paste(22, 4, [
      'wwwww..ww..ww',
      'wwwww..ww..ww',
      '...ww..ww..ww',
      '..ww...ww..ww',
      '.ww....ww..ww',
      'wwwww..wwwwww',
      'wwwww...wwww.',
    ]);
    return k.g;
  },
};

export default sprites;
