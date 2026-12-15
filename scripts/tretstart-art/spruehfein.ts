// Sprühfein – a pocket hand spray. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** A flat spray bottle, 16 × 26. */
function bottle(k: Kit, x: number, y: number, ch: string, shade: string) {
  k.layer((l) => {
    l.rect(x + 4, y, 8, 6, 'w');
    l.rect(x + 10, y, 2, 6, 'm');
    l.rect(x, y + 6, 16, 20, ch);
    l.rect(x + 13, y + 6, 3, 20, shade);
    l.rect(x, y + 24, 16, 2, shade);
  });
  k.rect(x + 2, y + 8, 2, 8, 'w');
  k.rect(x + 4, y + 2, 2, 1, 'k');
}

const sprites: Sprites = {
  /** The spray with a fine mist to the left. */
  spray: (kit) => {
    const k = kit(44, 36);
    bottle(k, 23, 5, 'p', 'P');
    for (const [x, y, r] of [
      [20, 8, 1],
      [16, 6, 1.5],
      [16, 11, 1.5],
      [11, 4, 1.5],
      [11, 9, 1.5],
      [11, 14, 1.5],
      [6, 7, 1.5],
      [6, 12, 1.5],
    ])
      k.disk(x, y, r, 'c');
    k.layer((l) => l.disk(30, 23, 3, 'w'));
    return k.g;
  },

  /** A clunky gel bottle in a sticky puddle. */
  gel: (kit) => {
    const k = kit(38, 44);
    k.layer((l) => {
      l.rect(3, 36, 32, 5, 'g');
      l.rect(3, 39, 32, 2, 'G');
    });
    k.layer((l) => {
      l.rect(8, 4, 14, 4, 'w');
      l.rect(6, 7, 4, 3, 'm');
      l.rect(17, 8, 4, 6, 'm');
      l.rect(10, 14, 18, 24, 'l');
      l.rect(24, 14, 4, 24, 'c');
      l.rect(10, 22, 18, 16, 'g');
      l.rect(24, 22, 4, 16, 'G');
    });
    k.layer((l) => {
      l.rect(13, 22, 11, 11, 'w');
      l.rect(17, 24, 3, 7, 'r');
      l.rect(15, 26, 7, 3, 'r');
    });
    k.layer((l) => l.rect(6, 12, 2, 4, 'g'));
    return k.g;
  },

  /** The bottle peeks out of a jeans pocket. */
  pocket: (kit) => {
    const k = kit(34, 40);
    bottle(k, 9, 3, 'p', 'P');
    k.layer((l) => {
      l.rect(3, 17, 28, 20, 'b');
      l.rect(3, 17, 28, 3, 'B');
      l.rect(27, 17, 4, 20, 'B');
    });
    for (let y = 22; y < 35; y += 2) {
      k.put(6, y, 'y');
      k.put(24, y, 'y');
    }
    for (let x = 6; x < 25; x += 2) k.put(x, 34, 'y');
    return k.g;
  },

  /** A whole shelf of colours. */
  shelf: (kit) => {
    const k = kit(66, 36);
    bottle(k, 3, 3, 'p', 'P');
    bottle(k, 19, 3, 'y', 'Y');
    bottle(k, 35, 3, 'c', 'C');
    bottle(k, 49, 3, 'g', 'G');
    k.layer((l) => {
      l.rect(1, 29, 64, 5, 'n');
      l.rect(1, 32, 64, 2, 'N');
    });
    return k.g;
  },
};

export default sprites;
