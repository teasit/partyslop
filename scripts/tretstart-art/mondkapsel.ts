// Mondkapsel – a crowdfunded moon lander that drills a time capsule into the moon. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** Grey moon ground with craters, from y to the bottom of a w-wide sprite. */
function ground(k: Kit, w: number, y: number, h: number) {
  k.layer((l) => {
    l.rect(1, y, w - 2, h, 'm');
    l.rect(1, y + h - 3, w - 2, 3, 'M');
  });
  for (const [x, dy] of [
    [6, 3],
    [w - 12, 5],
  ]) {
    k.rect(x, y + dy, 5, 1, 'M');
    k.rect(x + 1, y + dy + 1, 3, 1, 'D');
  }
}

/** The capsule: a gold cylinder with a small window, top left at (x, y), 10 × 16. */
function capsule(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x, y + 2, 10, 12, 'y');
    l.rect(x + 7, y + 2, 3, 12, 'Y');
    l.rect(x + 2, y, 6, 2, 'Y');
    l.rect(x + 2, y + 14, 6, 2, 'Y');
    l.rect(x + 3, y + 6, 4, 4, 'c');
  });
}

/** The lander on legs with a dish, top left at (x, y), 40 × 30. */
function lander(k: Kit, x: number, y: number) {
  k.layer((l) => {
    for (let i = 0; i < 9; i++) {
      l.put(x + 9 - i, y + 18 + i, 'M');
      l.put(x + 30 + i, y + 18 + i, 'M');
    }
    l.rect(x, y + 27, 4, 2, 'M');
    l.rect(x + 36, y + 27, 4, 2, 'M');
  });
  k.layer((l) => {
    l.rect(x + 8, y + 8, 24, 12, 'y');
    l.rect(x + 26, y + 8, 6, 12, 'Y');
    l.rect(x + 12, y + 11, 8, 5, 'b');
  });
  k.layer((l) => {
    l.disk(x + 15, y + 3, 4, 'w', 'm');
    l.rect(x + 24, y + 2, 2, 6, 'D');
  });
  k.layer((l) => l.rect(x + 18, y + 20, 4, 9, 'D'));
}

const sprites: Sprites = {
  lander: (kit) => {
    const k = kit(52, 46);
    k.put(3, 3, '*');
    k.put(46, 8, '*');
    ground(k, 52, 34, 10);
    lander(k, 6, 5);
    return k.g;
  },

  /** Cross-section: the drill goes down, the capsule waits deep in the rock. */
  drill: (kit) => {
    const k = kit(40, 50);
    ground(k, 40, 8, 40);
    k.rect(18, 8, 4, 22, 'D');
    k.rect(19, 8, 1, 22, 'd');
    capsule(k, 15, 30);
    k.layer((l) => l.rect(14, 2, 12, 6, 'y'));
    return k.g;
  },

  /** The problem: a big agency rocket with a flag, out of reach. */
  flag: (kit) => {
    const k = kit(46, 50);
    k.layer((l) => {
      l.rect(16, 12, 12, 30, 'w');
      l.rect(24, 12, 4, 30, 'm');
      for (let j = 0; j < 9; j++)
        l.rect(22 - Math.ceil(j * 0.7), 3 + j, Math.ceil(j * 1.4), 1, 'r');
      l.rect(10, 34, 6, 10, 'r');
      l.rect(28, 34, 6, 10, 'R');
    });
    k.rect(18, 18, 8, 5, 'b');
    k.rect(18, 18, 3, 2, 'w');
    k.layer((l) => {
      l.rect(17, 42, 10, 4, 'o');
      l.rect(19, 46, 6, 3, 'y');
    });
    k.layer((l) => {
      l.rect(36, 30, 6, 14, 'D');
      l.rect(30, 46, 14, 2, 'D');
    });
    return k.g;
  },

  /** A strand of hair in a small glass vial. */
  hair: (kit) => {
    const k = kit(24, 40);
    k.layer((l) => {
      l.rect(6, 8, 12, 28, 'l');
      l.rect(14, 8, 4, 28, 'c');
      l.rect(5, 3, 14, 5, 'n');
    });
    for (let y = 11; y < 33; y++) k.put(10 + (Math.floor(y / 3) % 2), y, 'N');
    return k.g;
  },

  capsule: (kit) => {
    const k = kit(22, 26);
    capsule(k, 6, 5);
    k.put(2, 4, '*');
    k.put(19, 20, '*');
    return k.g;
  },

  /** The reveal: the moon, untouched – no lander, no hole. */
  moon: (kit) => {
    const k = kit(44, 44);
    k.layer((l) => {
      l.disk(22, 22, 18, 'm', 'M');
      l.disk(15, 15, 4, 'M');
      l.disk(28, 27, 5, 'M');
      l.disk(13, 29, 2.5, 'M');
      l.disk(29, 12, 2, 'M');
    });
    k.put(3, 4, '*');
    k.put(40, 38, '*');
    return k.g;
  },
};

export default sprites;
