// Himmelsformer – a god game where you sculpt land with your finger. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** A big pointing hand reaching down, fingertip at (x, y). */
function hand(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x - 1, y - 12, 4, 13, 's');
    l.rect(x + 2, y - 12, 1, 13, 'S');
    l.rect(x - 4, y - 22, 13, 12, 's');
    l.rect(x + 6, y - 22, 3, 12, 'S');
    l.rect(x - 3, y - 30, 11, 8, 'w');
    l.rect(x + 5, y - 30, 3, 8, 'm');
  });
}

/** Terraced island, top left (x, y), width w. */
function island(k: Kit, x: number, y: number, w: number) {
  k.layer((l) => {
    l.rect(x, y + 14, w, 6, 'n');
    l.rect(x, y + 18, w, 2, 'N');
    l.rect(x + 4, y + 8, w - 8, 6, 'g');
    l.rect(x + 4, y + 12, w - 8, 2, 'G');
    l.rect(x + 10, y + 2, w - 20, 6, 'g');
    l.rect(x + 10, y + 6, w - 20, 2, 'G');
  });
}

/** Tiny house, top left (x, y), 6 × 6. */
function house(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x, y + 2, 6, 4, 'y');
    l.rect(x - 1, y, 8, 2, 'r');
    l.put(x + 2, y + 4, 'N');
  });
}

const sprites: Sprites = {
  /** The game: a terraced island in the sea with tiny houses, a hand reaching down. */
  island: (kit) => {
    const k = kit(56, 54);
    k.layer((l) => {
      l.rect(1, 46, 54, 6, 'b');
      l.rect(1, 50, 54, 2, 'B');
    });
    island(k, 4, 30, 48);
    house(k, 15, 26);
    house(k, 34, 26);
    house(k, 9, 33);
    house(k, 41, 33);
    hand(k, 26, 31);
    return k.g;
  },

  /** A hand pushing a layer of ground down. */
  hand: (kit) => {
    const k = kit(40, 46);
    k.layer((l) => {
      l.rect(2, 34, 36, 9, 'n');
      l.rect(2, 41, 36, 2, 'N');
      l.rect(2, 30, 14, 4, 'g');
      l.rect(24, 30, 14, 4, 'g');
      l.rect(16, 33, 8, 1, 'G');
    });
    hand(k, 19, 33);
    return k.g;
  },

  /** The reveal: a phone with a shop full of gems and a price tag. */
  gems: (kit) => {
    const k = kit(32, 48);
    k.layer((l) => {
      l.rect(4, 2, 24, 44, 'D');
      l.rect(6, 6, 20, 34, 'u');
      l.rect(14, 4, 4, 1, 'M');
      l.disk(16, 42.5, 1.6, 'M');
    });
    for (const [x, y, c, s] of [
      [8, 9, 'c', 'C'],
      [17, 9, 'g', 'G'],
      [8, 20, 'p', 'P'],
      [17, 20, 'y', 'Y'],
    ] as const)
      k.layer((l) => {
        l.rect(x + 1, y, 5, 2, c);
        l.rect(x, y + 2, 7, 2, c);
        l.rect(x + 1, y + 4, 5, 1, s);
        l.rect(x + 2, y + 5, 3, 1, s);
        l.put(x + 3, y + 6, s);
      });
    k.layer((l) => l.rect(9, 30, 14, 9, 'g'));
    k.paste(14, 31, ['.w.', 'www', 'w..', 'www', '..w', 'www', '.w.']);
    return k.g;
  },
};

export default sprites;
