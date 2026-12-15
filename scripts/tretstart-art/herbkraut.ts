// Herbkraut – bitter herb drops. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** Brown dropper bottle with a green label, top left at (x, y), 18 × 40. */
function dropper(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x + 6, y, 6, 7, 'd');
    l.rect(x + 5, y + 7, 8, 4, 'm');
    l.rect(x + 1, y + 11, 16, 29, 'n');
    l.rect(x + 13, y + 11, 4, 29, 'N');
    l.rect(x + 1, y + 19, 16, 13, 'w');
    l.rect(x + 4, y + 22, 7, 7, 'g');
    l.rect(x + 8, y + 22, 3, 7, 'G');
  });
}

const sprites: Sprites = {
  drops: (kit) => {
    const k = kit(26, 46);
    dropper(k, 4, 3);
    return k.g;
  },

  /** A bitter herb: stalk with jagged leaves. */
  herb: (kit) => {
    const k = kit(36, 40);
    k.layer((l) => {
      l.rect(17, 8, 2, 30, 'G');
      for (let i = 0; i < 4; i++) {
        l.rect(7 + i, 10 + i * 7, 10 - i, 4, 'g');
        l.rect(19, 13 + i * 7, 10 - i, 4, 'g');
        l.rect(19, 15 + i * 7, 10 - i, 2, 'G');
      }
      l.disk(18, 6, 4, 'y', 'Y');
    });
    return k.g;
  },

  /** The problem: sweets everywhere – a lollipop and a chocolate bar. */
  sweets: (kit) => {
    const k = kit(54, 40);
    k.layer((l) => {
      l.rect(12, 22, 2, 15, 'w');
      l.disk(13, 13, 10, 'p', 'P');
      l.disk(13, 13, 5, 'w');
      l.disk(13, 13, 2, 'p');
    });
    k.layer((l) => {
      l.rect(30, 8, 20, 28, 'n');
      l.rect(46, 8, 4, 28, 'N');
      for (const y of [16, 24]) l.rect(30, y, 20, 1, 'N');
      l.rect(39, 8, 1, 17, 'N');
      l.rect(30, 25, 20, 11, 'r');
      l.rect(46, 25, 4, 11, 'R');
    });
    return k.g;
  },

  /** A spoon with a few drops. */
  spoon: (kit) => {
    const k = kit(44, 28);
    k.layer((l) => {
      l.rect(18, 16, 23, 3, 'm');
      l.disk(12, 17, 8, 'm', 'M');
      l.disk(12, 16, 5, 'n', 'N');
    });
    k.put(12, 5, 'n');
    k.put(12, 6, 'n');
    k.put(11, 7, 'n');
    k.put(12, 7, 'n');
    k.put(13, 7, 'n');
    return k.g;
  },
};

export default sprites;
