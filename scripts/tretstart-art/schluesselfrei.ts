// Schlüsselfrei – an electronic lock that retrofits onto the existing door cylinder. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** The lock: white round-cornered box with a turn knob and an LED ring, top left (x, y), 26 × 34. */
function lock(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x + 2, y, 22, 34, 'w');
    l.rect(x, y + 2, 26, 30, 'w');
    l.rect(x + 20, y + 2, 6, 30, 'm');
    l.rect(x + 2, y + 30, 22, 4, 'M');
  });
  k.layer((l) => {
    l.disk(x + 13, y + 13, 8, 'c', 'C');
    l.disk(x + 13, y + 13, 6, 'w', 'm');
    l.rect(x + 12, y + 7, 2, 12, 'M');
  });
}

/** A door in its frame with a handle, top left (x, y), 26 × 40. */
function door(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x, y, 26, 40, 'D');
    l.rect(x + 2, y + 2, 22, 38, 'y');
  });
  k.layer((l) => {
    l.rect(x + 4, y + 2, 16, 38, 'n');
    l.rect(x + 16, y + 2, 4, 38, 'N');
    l.rect(x + 6, y + 6, 8, 12, 'N');
    l.rect(x + 6, y + 22, 8, 12, 'N');
    l.rect(x + 15, y + 20, 4, 2, 'm');
  });
}

const sprites: Sprites = {
  /** The product: the lock with its glowing ring. */
  lock: (kit) => {
    const k = kit(32, 40);
    lock(k, 3, 3);
    return k.g;
  },

  /** The problem: a heavy bunch of keys on a ring. */
  keys: (kit) => {
    const k = kit(50, 40);
    k.layer((l) => {
      l.disk(14, 12, 8, 'm', 'M');
      l.disk(14, 12, 5.5, '.');
    });
    const key = (x: number, y: number, c: string, s: string) =>
      k.layer((l) => {
        l.disk(x, y, 4, c, s);
        l.rect(x + 3, y - 1, 18, 3, c);
        l.rect(x + 3, y + 1, 18, 1, s);
        l.rect(x + 14, y + 2, 2, 3, c);
        l.rect(x + 18, y + 2, 2, 4, c);
      });
    key(20, 14, 'y', 'Y');
    key(18, 24, 'o', 'O');
    key(12, 31, 'm', 'M');
    return k.g;
  },

  /** Phone with an open-lock button. */
  phone: (kit) => {
    const k = kit(26, 42);
    k.layer((l) => {
      l.rect(4, 2, 18, 38, 'D');
      l.rect(6, 6, 14, 27, 'b');
      l.rect(11, 4, 4, 1, 'M');
      l.disk(13, 36.5, 1.6, 'M');
    });
    k.layer((l) => {
      l.disk(13, 19, 5, 'g', 'G');
    });
    k.paste(11, 16, ['.ww.', 'w..w', 'w...', 'wwww', 'wwww']);
    return k.g;
  },

  /** A front door. */
  door: (kit) => {
    const k = kit(34, 46);
    door(k, 4, 3);
    return k.g;
  },

  /** The reveal: a row of doors, each with a lock and a cyan light. */
  doors: (kit) => {
    const k = kit(64, 46);
    for (const x of [3, 23, 43])
      k.layer((l) => {
        l.rect(x, 4, 18, 38, 'n');
        l.rect(x + 14, 4, 4, 38, 'N');
        l.rect(x + 9, 18, 7, 10, 'w');
        l.disk(x + 12.5, 22, 2, 'c');
      });
    return k.g;
  },
};

export default sprites;
