// Stromteiler – a club that shares electric cars. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** A phone, 18 × 34 at (3, 2); `screen` fills the display (6–17 × 6–28). */
function phone(k: Kit, screen: (k: Kit) => void) {
  k.layer((l) => {
    l.rect(3, 2, 18, 34, 'D');
    l.rect(6, 6, 12, 23, 'b');
    l.rect(10, 4, 4, 1, 'M');
    l.disk(12, 32.5, 1.6, 'M');
  });
  screen(k);
}

/** A small car facing right, 46 × 24. */
function car(k: Kit, x: number, y: number, ch: string, shade: string, glass = 'l') {
  k.layer((l) => {
    l.rect(x + 10, y, 22, 10, ch);
    l.rect(x + 7, y + 4, 29, 6, ch);
    l.rect(x, y + 9, 46, 10, ch);
    l.rect(x, y + 16, 46, 3, shade);
    l.rect(x + 12, y + 2, 9, 7, glass);
    l.rect(x + 23, y + 2, 8, 7, glass);
    l.rect(x + 31, y + 5, 3, 4, glass);
    l.rect(x + 43, y + 11, 3, 3, 'y');
    l.rect(x, y + 11, 2, 3, 'r');
  });
  for (const cx of [10, 36])
    k.layer((l) => {
      l.disk(x + cx, y + 19, 5, 'D');
      l.disk(x + cx, y + 19, 2.2, 'm');
    });
}

const sprites: Sprites = {
  /** A green car with a bolt on the door. */
  car: (kit) => {
    const k = kit(54, 34);
    car(k, 4, 4, 'g', 'G');
    k.paste(24, 13, ['...yy', '..yy.', '.yyyy', '..yy.', '.yy..', 'yy...']);
    return k.g;
  },

  /** A dusty car under cobwebs and a no-parking sign. */
  parked: (kit) => {
    const k = kit(66, 40);
    car(k, 3, 11, 'm', 'M', 'w');
    for (let i = 0; i < 6; i++) {
      k.put(4 + i, 20 - i, 'w');
      k.put(6 + i, 24 - i, 'w');
    }
    k.layer((l) => {
      l.rect(56, 15, 2, 22, 'M');
      l.disk(57, 10, 7, 'r');
      l.disk(57, 10, 5, 'b');
    });
    for (let i = -3; i <= 3; i++) k.rect(56 + i, 9 + i, 2, 1, 'r');
    return k.g;
  },

  /** A charging post with a cable. */
  charger: (kit) => {
    const k = kit(34, 42);
    k.layer((l) => {
      l.rect(5, 4, 15, 32, 'w');
      l.rect(17, 4, 3, 32, 'm');
      l.rect(3, 36, 19, 3, 'd');
      l.rect(8, 8, 8, 6, 'g');
    });
    k.paste(9, 18, ['...yy', '..yy.', '.yyyy', '..yy.', '.yy..', 'yy...']);
    k.layer((l) => {
      l.rect(20, 12, 6, 2, 'D');
      l.rect(26, 12, 2, 20, 'D');
      l.rect(24, 30, 6, 6, 'c');
      l.rect(25, 36, 1, 2, 'm');
      l.rect(28, 36, 1, 2, 'm');
    });
    return k.g;
  },

  /** Map with a car pin. */
  phone: (kit) => {
    const k = kit(24, 38);
    phone(k, (s) => {
      s.rect(6, 6, 12, 23, 'g');
      s.rect(10, 6, 3, 23, 'w');
      s.rect(6, 20, 12, 3, 'w');
      s.disk(14, 13, 3, 'r', 'R');
      s.rect(13, 16, 2, 2, 'r');
      s.put(13, 12, 'w');
    });
    return k.g;
  },

  /** A bunch of car keys. */
  keys: (kit) => {
    const k = kit(40, 36);
    k.layer((l) => {
      l.disk(12, 10, 8, 'y', 'Y');
      l.disk(12, 10, 4.5, 'w');
    });
    k.layer((l) => {
      l.rect(10, 16, 4, 16, 'm');
      l.rect(14, 24, 4, 2, 'm');
      l.rect(14, 28, 3, 2, 'm');
    });
    k.layer((l) => {
      l.rect(20, 12, 15, 10, 'g');
      l.rect(32, 12, 3, 10, 'G');
      l.rect(18, 14, 2, 3, 'M');
    });
    k.paste(24, 14, ['..yy', '.yy.', 'yyyy', '.yy.', 'yy..']);
    return k.g;
  },
};

export default sprites;
