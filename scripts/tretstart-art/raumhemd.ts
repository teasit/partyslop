// Raumhemd – an office shirt made from space-suit fabric. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** A dress shirt, top left at (x, y), 36 × 34, body colour `c` with shade `s`. */
function shirt(k: Kit, x: number, y: number, c: string, s: string) {
  k.layer((l) => {
    l.rect(x + 8, y + 2, 20, 32, c);
    l.rect(x + 24, y + 2, 4, 32, s);
    for (let i = 0; i < 8; i++) {
      l.rect(x + 8 - i, y + 3 + i, 2, 6, c);
      l.rect(x + 26 + i, y + 3 + i, 2, 6, s);
    }
  });
  k.layer((l) => {
    l.rect(x + 12, y, 5, 5, 'w');
    l.rect(x + 19, y, 5, 5, 'w');
  });
  for (let j = 8; j < 32; j += 5) k.put(x + 18, y + j, 'D');
  k.rect(x + 18, y + 5, 1, 28, s);
}

const sprites: Sprites = {
  shirt: (kit) => {
    const k = kit(44, 40);
    shirt(k, 4, 3, 'l', 'c');
    k.put(1, 2, '*');
    k.put(41, 6, '*');
    return k.g;
  },

  /** The problem: a crumpled shirt with sweat stains and stink lines. */
  sweat: (kit) => {
    const k = kit(48, 44);
    shirt(k, 6, 8, 'w', 'm');
    k.layer((l) => {
      l.disk(13, 22, 3, 'c');
      l.disk(33, 22, 3, 'c');
      l.disk(24, 32, 2.5, 'c');
    });
    k.paste(10, 30, ['k..', '.k.', 'k..']);
    k.paste(28, 14, ['.k', 'k.', '.k']);
    for (const x of [14, 24, 34]) k.paste(x, 0, ['.g', 'g.', '.g', 'g.', '.g']);
    return k.g;
  },

  /** A space helmet with a reflective visor – where the fabric comes from. */
  astronaut: (kit) => {
    const k = kit(40, 42);
    k.layer((l) => {
      l.rect(6, 30, 28, 10, 'w');
      l.rect(28, 30, 6, 10, 'm');
      l.disk(20, 18, 14, 'w', 'm');
    });
    k.layer((l) => {
      l.disk(20, 18, 9, 'b', 'B');
    });
    k.rect(15, 13, 3, 2, 'l');
    k.rect(14, 15, 2, 1, 'l');
    k.layer((l) => l.rect(10, 33, 5, 4, 'r'));
    return k.g;
  },

  sun: (kit) => {
    const k = kit(36, 36);
    k.layer((l) => l.disk(18, 18, 8, 'y', 'Y'));
    for (const [dx, dy] of [
      [0, -1],
      [0, 1],
      [-1, 0],
      [1, 0],
      [0.7, 0.7],
      [-0.7, -0.7],
      [0.7, -0.7],
      [-0.7, 0.7],
    ])
      for (let r = 11; r < 16; r++) k.put(Math.round(18 + dx * r), Math.round(18 + dy * r), 'o');
    return k.g;
  },

  /** A snowflake for "cooling down". */
  snow: (kit) => {
    const k = kit(34, 34);
    k.layer((l) => {
      l.rect(16, 3, 2, 28, 'l');
      l.rect(3, 16, 28, 2, 'l');
      for (let i = -11; i <= 11; i++) {
        l.rect(17 + i, 17 + i, 1, 1, 'l');
        l.rect(17 + i, 16 - i, 1, 1, 'l');
      }
      for (const [x, y] of [
        [14, 5],
        [18, 5],
        [14, 28],
        [18, 28],
        [5, 14],
        [5, 18],
        [28, 14],
        [28, 18],
      ])
        l.rect(x, y, 2, 1, 'c');
    });
    return k.g;
  },
};

export default sprites;
