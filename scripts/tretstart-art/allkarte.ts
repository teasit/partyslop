// Allkarte – one electronic card that stands in for all the others. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** The electronic card, top left at (x, y), 40 × 26: stripe, small display, button. */
function card(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x, y, 40, 26, 'D');
    l.rect(x + 1, y, 38, 1, 'u');
    l.rect(x, y + 4, 40, 5, 'd');
    l.rect(x + 4, y + 13, 16, 7, 'l');
    l.rect(x + 18, y + 13, 2, 7, 'c');
    l.disk(x + 31, y + 17, 3.5, 'y', 'Y');
  });
  k.paste(x + 6, y + 15, ['bbb.bb.b', '.........', 'bb.bbb.bb']);
  k.paste(x + 28, y + 22, ['u.u.u.u']);
}

/** A phone, top left at (x, y), 20 × 34, screen colour `s`. */
function phone(k: Kit, x: number, y: number, s: string) {
  k.layer((l) => {
    l.rect(x, y, 20, 34, 'D');
    l.rect(x + 2, y + 4, 16, 24, s);
    l.rect(x + 7, y + 2, 6, 1, 'M');
    l.disk(x + 10, y + 31, 1.4, 'M');
  });
}

const sprites: Sprites = {
  card: (kit) => {
    const k = kit(46, 32);
    card(k, 3, 3);
    return k.g;
  },

  /** The problem: a fat wallet with cards sticking out. */
  wallet: (kit) => {
    const k = kit(48, 40);
    const colors = [
      ['r', 'R'],
      ['b', 'B'],
      ['g', 'G'],
      ['y', 'Y'],
      ['p', 'P'],
    ];
    colors.forEach(([c, C], i) =>
      k.layer((l) => {
        l.rect(6 + i * 3, 3 + i * 3, 30, 16, c);
        l.rect(6 + i * 3, 6 + i * 3, 30, 2, C);
      }),
    );
    k.layer((l) => {
      l.rect(3, 18, 42, 19, 'n');
      l.rect(3, 33, 42, 4, 'N');
      l.rect(30, 22, 15, 8, 'N');
      l.disk(37, 26, 1.6, 'y');
    });
    return k.g;
  },

  /** Step one: a phone with a little card reader, a card going through. */
  reader: (kit) => {
    const k = kit(48, 48);
    phone(k, 3, 13, 'b');
    k.layer((l) => {
      l.rect(18, 2, 26, 14, 'g');
      l.rect(18, 5, 26, 3, 'G');
      l.rect(40, 2, 4, 14, 'G');
    });
    k.layer((l) => {
      l.rect(8, 6, 14, 8, 'w');
      l.rect(8, 12, 14, 2, 'm');
    });
    k.rect(9, 9, 12, 1, 'd');
    k.paste(7, 21, ['..ww....', '.w..w...', 'w....w.w', '......w.']);
    return k.g;
  },

  /** The phone keeps watch: a warning badge on the screen. */
  phone: (kit) => {
    const k = kit(26, 40);
    phone(k, 3, 3, 'b');
    k.layer((l) => {
      for (let j = 0; j < 10; j++) l.rect(13 - j / 2 - 0.5, 10 + j, j + 1, 1, 'y');
      l.rect(7, 20, 12, 1, 'Y');
    });
    k.rect(13, 13, 1, 4, 'd');
    k.put(13, 18, 'd');
    k.rect(8, 24, 10, 2, 'w');
    return k.g;
  },

  /** The reveal: the card with a red "stopped" bar across it. */
  stopped: (kit) => {
    const k = kit(50, 38);
    card(k, 5, 6);
    k.layer((l) => {
      for (let i = 0; i < 40; i++) l.rect(4 + i, 30 - i * 0.6, 4, 4, 'r');
    });
    for (let i = 2; i < 38; i += 3) k.put(6 + i, 31 - i * 0.6, 'R');
    return k.g;
  },
};

export default sprites;
