// Grünbohne – a kitchen machine that roasts, grinds and brews green coffee beans. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** A coffee bean, centre (cx, cy), `c`/`s` = colour and shade. */
function bean(k: Kit, cx: number, cy: number, c: string, s: string) {
  k.layer((l) => {
    l.disk(cx, cy, 3, c, s);
    l.rect(cx - 0.5, cy - 2, 1, 4, s);
  });
}

/** A cup of coffee, top left at (x, y), 16 × 13. */
function cup(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x, y, 13, 11, 'w');
    l.rect(x + 10, y, 3, 11, 'm');
    l.rect(x + 13, y + 3, 3, 5, 'w');
    l.rect(x + 1, y + 1, 11, 2, 'N');
  });
}

const sprites: Sprites = {
  /** The product: curved wooden machine with a glass roasting dome, a dial and a cup. */
  machine: (kit) => {
    const k = kit(48, 50);
    k.layer((l) => {
      l.rect(8, 14, 32, 30, 'n');
      l.rect(34, 14, 6, 30, 'N');
      l.rect(4, 44, 40, 4, 'N');
    });
    k.layer((l) => {
      l.disk(24, 12, 9, 'l', 'c');
      l.rect(15, 12, 18, 4, 'D');
    });
    for (const [x, y] of [
      [20, 8],
      [25, 6],
      [28, 10],
      [22, 11],
    ])
      k.rect(x, y, 2, 2, 'g');
    k.layer((l) => {
      l.disk(31, 22, 3.5, 'm', 'M');
      l.rect(14, 28, 20, 14, 'D');
    });
    k.put(31, 20, 'r');
    cup(k, 16, 30);
    return k.g;
  },

  /** The problem: an old coffee bag with a cobweb and a date. */
  bag: (kit) => {
    const k = kit(36, 44);
    k.layer((l) => {
      l.rect(6, 6, 24, 34, 'n');
      l.rect(25, 6, 5, 34, 'N');
      l.rect(6, 4, 24, 3, 'N');
      l.rect(10, 16, 14, 12, 'y');
    });
    k.paste(12, 19, ['w.w.ww.w', '..........', 'ww.w.w..']);
    k.paste(3, 2, ['w.....w', '.w...w.', '..www..', '.w...w.', 'w.....w']);
    return k.g;
  },

  /** Green, unroasted beans. */
  beans: (kit) => {
    const k = kit(30, 24);
    for (const [x, y] of [
      [8, 8],
      [15, 6],
      [22, 9],
      [11, 15],
      [19, 16],
    ])
      bean(k, x, y, 'g', 'G');
    return k.g;
  },

  cup: (kit) => {
    const k = kit(24, 24);
    cup(k, 4, 8);
    k.paste(7, 2, ['.m..m', 'm..m.', '.m..m']);
    return k.g;
  },

  /** The reveal: an empty shipping box with a question mark. */
  empty: (kit) => {
    const k = kit(48, 40);
    k.layer((l) => {
      l.rect(6, 16, 36, 20, 'n');
      l.rect(36, 16, 6, 20, 'N');
      l.rect(2, 10, 14, 6, 'N');
      l.rect(32, 10, 14, 6, 'N');
      l.rect(10, 16, 26, 4, 'D');
    });
    k.paste(20, 22, ['.www.', 'w...w', '...w.', '..w..', '.....', '..w..']);
    return k.g;
  },
};

export default sprites;
