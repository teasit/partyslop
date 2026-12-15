// Fensterbeet – a self-watering indoor herb garden with its own LED lamp. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** A herb sprout, base centre (cx, by). */
function herb(k: Kit, cx: number, by: number, tall: number) {
  k.layer((l) => {
    l.rect(cx, by - tall, 1, tall, 'G');
    for (let j = 0; j < tall - 2; j += 3) {
      l.disk(cx - 2, by - tall + j + 2, 2, 'g', 'G');
      l.disk(cx + 3, by - tall + j + 1, 2, 'g', 'G');
    }
    l.disk(cx + 0.5, by - tall, 2.2, 'g', 'G');
  });
}

/** The garden: white tub, three herbs and an arm with an LED lamp; top left (x, y), 44 × 42. */
function garden(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x + 38, y + 4, 3, 30, 'm');
    l.rect(x + 8, y + 2, 33, 4, 'w');
    l.rect(x + 8, y + 5, 33, 1, 'm');
  });
  k.rect(x + 10, y + 6, 28, 1, 'y');
  herb(k, x + 12, y + 30, 14);
  herb(k, x + 22, y + 30, 18);
  herb(k, x + 32, y + 30, 12);
  k.layer((l) => {
    l.rect(x + 2, y + 29, 40, 11, 'w');
    l.rect(x + 36, y + 29, 6, 11, 'm');
    l.rect(x + 2, y + 37, 40, 3, 'M');
    l.rect(x + 5, y + 32, 3, 4, 'c');
  });
}

const sprites: Sprites = {
  /** The product: the garden with lamp on and three herbs. */
  garden: (kit) => {
    const k = kit(48, 46);
    garden(k, 2, 3);
    for (let i = 0; i < 4; i++) k.put(16 + i * 6, 12 + (i % 2) * 2, '^');
    return k.g;
  },

  /** A plant pod: brown cap with seeds in a cup. */
  pod: (kit) => {
    const k = kit(26, 30);
    k.layer((l) => {
      for (let j = 0; j < 16; j++) l.rect(5 + j * 0.3, 10 + j, 16 - j * 0.6, 1, 'n');
      l.rect(3, 8, 20, 4, 'w');
      l.rect(3, 11, 20, 1, 'm');
    });
    for (const [x, y] of [
      [9, 15],
      [14, 18],
      [11, 21],
      [16, 14],
    ])
      k.put(x, y, 'y');
    herb(k, 13, 8, 5);
    return k.g;
  },

  /** A watering can pouring water. */
  can: (kit) => {
    const k = kit(40, 32);
    k.layer((l) => {
      l.rect(6, 12, 18, 16, 'c');
      l.rect(20, 12, 4, 16, 'C');
      l.rect(24, 16, 10, 3, 'c');
      l.rect(32, 13, 4, 4, 'C');
      l.rect(2, 14, 4, 2, 'C');
      l.rect(2, 14, 2, 8, 'C');
      l.rect(9, 8, 12, 2, 'C');
    });
    for (const [x, y] of [
      [36, 20],
      [37, 24],
      [35, 27],
    ])
      k.layer((l) => l.rect(x, y, 1, 2, 'b'));
    return k.g;
  },

  /** The reveal: a shelf with three gardens in a row. */
  shelf: (kit) => {
    const k = kit(64, 46);
    k.layer((l) => {
      l.rect(1, 40, 62, 4, 'n');
      l.rect(1, 42, 62, 2, 'N');
    });
    for (const x of [3, 22, 41])
      k.layer((l) => {
        l.rect(x, 30, 20, 10, 'w');
        l.rect(x + 16, 30, 4, 10, 'm');
      });
    for (const x of [7, 13, 26, 32, 45, 51]) herb(k, x, 30, 10 + (x % 3) * 3);
    return k.g;
  },
};

export default sprites;
