// Pfotenpaket – an online pet supply shop around 1999. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** A paw print, centre (cx, cy), colour `c`. */
function paw(k: Kit, cx: number, cy: number, c: string) {
  k.disk(cx, cy + 2.5, 3.2, c);
  k.disk(cx - 5, cy - 1.5, 1.5, c);
  k.disk(cx - 2, cy - 4.5, 1.5, c);
  k.disk(cx + 2, cy - 4.5, 1.5, c);
  k.disk(cx + 5, cy - 1.5, 1.5, c);
}

/** Big pet food sack, top left at (x, y), 24 × 32. */
function sack(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x + 2, y, 20, 4, 'O');
    for (let i = x + 3; i < x + 21; i += 3) l.put(i, y + 1, 'o');
    l.rect(x, y + 4, 24, 28, 'o');
    l.rect(x + 19, y + 4, 5, 28, 'O');
    l.rect(x + 3, y + 9, 15, 15, 'w');
  });
  paw(k, x + 10.5, y + 16.5, 'n');
}

const sprites: Sprites = {
  /** The product: a 90s computer monitor showing the shop with a paw and a cart button. */
  shop: (kit) => {
    const k = kit(48, 46);
    k.layer((l) => {
      l.rect(4, 3, 40, 32, 'm');
      l.rect(38, 3, 6, 32, 'M');
      l.rect(8, 7, 28, 22, 'w');
      l.rect(8, 7, 28, 4, 'u');
      l.rect(16, 35, 16, 3, 'M');
      l.rect(10, 38, 28, 5, 'm');
      l.rect(34, 38, 4, 5, 'M');
    });
    paw(k, 17, 20, 'u');
    k.layer((l) => {
      l.rect(25, 19, 9, 7, 'g');
      l.rect(25, 24, 9, 2, 'G');
    });
    k.paste(27, 20, ['w....', 'wwwww', '.www.']);
    k.put(28, 24, 'w');
    k.put(31, 24, 'w');
    k.put(39, 31, 'g');
    return k.g;
  },

  /** The problem: a heavy food sack with sweat drops. */
  sack: (kit) => {
    const k = kit(40, 40);
    sack(k, 8, 5);
    k.paste(2, 6, ['.c.', 'ccc', 'ccc', '.c.']);
    k.paste(35, 10, ['.c.', 'ccc', 'ccc', '.c.']);
    k.layer((l) => l.rect(4, 37, 32, 2, 'M'));
    return k.g;
  },

  /** A happy dog next to a full bowl. */
  dog: (kit) => {
    const k = kit(46, 38);
    k.layer((l) => {
      l.rect(6, 16, 20, 11, 'n');
      l.rect(6, 25, 20, 2, 'N');
      l.rect(7, 27, 4, 8, 'n');
      l.rect(21, 27, 4, 8, 'n');
      l.rect(3, 13, 3, 6, 'n');
    });
    k.layer((l) => {
      l.disk(26, 11, 7, 'n', 'N');
      l.rect(30, 12, 6, 5, 's');
      l.rect(19, 4, 4, 9, 'N');
      l.rect(30, 4, 4, 9, 'N');
    });
    k.put(24, 10, 'k');
    k.put(29, 10, 'k');
    k.rect(34, 12, 2, 2, 'k');
    k.layer((l) => {
      l.rect(33, 30, 11, 6, 'r');
      l.rect(33, 34, 11, 2, 'R');
      l.rect(34, 28, 9, 2, 'N');
    });
    k.layer((l) => l.rect(31, 17, 2, 3, 'p'));
    return k.g;
  },

  /** Reveal: bought for $$$ (green tag), sold for $ (red tag). */
  cheap: (kit) => {
    const k = kit(58, 42);
    const dollar = ['..w..', '.www.', 'w.w..', '.www.', '..w.w', '.www.', '..w..'];
    sack(k, 4, 6);
    k.layer((l) => {
      l.rect(30, 4, 25, 14, 'g');
      l.rect(30, 15, 25, 3, 'G');
      l.disk(33, 10, 1.6, 'w');
    });
    for (const x of [37, 43, 49]) k.paste(x, 6, dollar);
    k.layer((l) => {
      l.rect(30, 23, 15, 14, 'r');
      l.rect(30, 34, 15, 3, 'R');
      l.disk(33, 29, 1.6, 'w');
    });
    k.paste(37, 25, dollar);
    return k.g;
  },
};

export default sprites;
