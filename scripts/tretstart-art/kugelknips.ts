// Kugelknips – a camera with three lenses. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';
import { person } from './_parts.ts';

/** A phone, 18 × 34 at (3, 2); `screen` fills the display (6–17 × 6–27). */
function phone(k: Kit, screen: (k: Kit) => void) {
  k.layer((l) => {
    l.rect(3, 2, 18, 34, 'D');
    l.rect(6, 6, 12, 23, 'b');
    l.rect(10, 4, 4, 1, 'M');
    l.disk(12, 32.5, 1.6, 'M');
  });
  screen(k);
}

/** The egg-shaped camera with lenses left, middle and right. */
function camera(k: Kit) {
  k.layer((l) => {
    l.rect(17, 38, 8, 5, 'd');
    l.disk(21, 18, 15, 'w', 'm');
    l.disk(21, 26, 13.5, 'w', 'm');
  });
  for (const [x, r] of [
    [9, 4.5],
    [33, 4.5],
    [21, 7.5],
  ])
    k.layer((l) => {
      l.disk(x, 18, r, 'D');
      l.disk(x, 18, r - 2, 'b', 'B');
      l.rect(x - 2, 16, 2, 2, 'l');
    });
}

const sprites: Sprites = {
  camera: (kit) => {
    const k = kit(42, 45);
    camera(k);
    k.rect(19, 31, 4, 2, 'g');
    return k.g;
  },

  /** The camera, sad: tear and a red light. */
  sad: (kit) => {
    const k = kit(42, 45);
    camera(k);
    k.rect(17, 30, 8, 1, 'k');
    k.rect(16, 31, 1, 2, 'k');
    k.rect(25, 31, 1, 2, 'k');
    k.layer((l) => l.disk(30, 27, 2.5, 'c'));
    return k.g;
  },

  /** Someone films to the left, the party is behind. */
  behind: (kit) => {
    const k = kit(60, 32);
    person(k, 14, 10, 'b', 'B');
    k.layer((l) => {
      l.rect(5, 14, 8, 6, 'D');
      l.rect(3, 15, 2, 4, 'c');
    });
    person(k, 34, 8, 'p', 'P');
    person(k, 46, 10, 'g', 'G');
    for (const [x, y, c] of [
      [31, 4, 'y'],
      [44, 3, 'p'],
      [56, 5, 'c'],
      [38, 2, 'g'],
      [50, 6, 'o'],
      [57, 12, 'y'],
    ] as const)
      k.rect(x, y, 2, 2, c);
    return k.g;
  },

  /** A ring of sight around a small camera. */
  ring: (kit) => {
    const k = kit(44, 34);
    k.layer((l) => {
      for (let y = 0; y < 34; y++)
        for (let x = 0; x < 44; x++) {
          const d = Math.hypot((x - 21.5) / 19, (y - 16.5) / 13);
          if (d > 0.78 && d < 1) l.put(x, y, y > 18 ? 'c' : 'C');
        }
    });
    k.layer((l) => {
      l.disk(22, 17, 6, 'w', 'm');
      l.disk(22, 17, 3, 'D');
    });
    k.put(21, 16, 'l');
    return k.g;
  },

  /** Look around: a landscape with arrows. */
  phone: (kit) => {
    const k = kit(24, 38);
    phone(k, (s) => {
      s.rect(6, 20, 12, 9, 'g');
      s.disk(14, 11, 2.5, 'y');
      s.paste(7, 14, ['..w....w..', '.w......w.', 'w........w', '.w......w.', '..w....w..']);
    });
    return k.g;
  },
};

export default sprites;
