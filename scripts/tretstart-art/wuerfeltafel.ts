// Würfeltafel – handmade wooden tables with a sunken play area for board gamers.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** A die, top left at (x, y), 9 × 9. */
function die(k: Kit, x: number, y: number, c: string, s: string) {
  k.layer((l) => {
    l.rect(x, y, 9, 9, c);
    l.rect(x + 7, y, 2, 9, s);
    l.rect(x, y + 7, 9, 2, s);
  });
  k.put(x + 2, y + 2, 'w');
  k.put(x + 5, y + 5, 'w');
  k.put(x + 2, y + 5, 'w');
}

const sprites: Sprites = {
  /** The table: wooden frame, green felt well in the middle, dice. */
  table: (kit) => {
    const k = kit(56, 40);
    k.layer((l) => {
      l.rect(8, 22, 5, 15, 'N');
      l.rect(43, 22, 5, 15, 'N');
    });
    k.layer((l) => {
      l.rect(3, 6, 50, 18, 'n');
      l.rect(3, 21, 50, 3, 'N');
      l.rect(9, 9, 38, 10, 'g');
      l.rect(9, 9, 38, 2, 'G');
    });
    die(k, 16, 10, 'r', 'R');
    k.layer((l) => l.disk(36, 14, 2.5, 'y', 'Y'));
    k.layer((l) => l.disk(42, 15, 2, 'b', 'B'));
    return k.g;
  },

  dice: (kit) => {
    const k = kit(32, 24);
    die(k, 4, 9, 'r', 'R');
    die(k, 17, 4, 'w', 'm');
    k.put(19, 6, 'D');
    k.put(22, 9, 'D');
    k.put(19, 9, 'D');
    return k.g;
  },

  /** The table top goes back on: the game stays set up underneath. */
  deckel: (kit) => {
    const k = kit(56, 36);
    k.layer((l) => {
      l.rect(3, 18, 50, 12, 'n');
      l.rect(3, 27, 50, 3, 'N');
      l.rect(9, 20, 38, 5, 'g');
    });
    k.layer((l) => {
      l.rect(8, 6, 40, 5, 'n');
      l.rect(8, 10, 40, 1, 'N');
    });
    k.paste(26, 12, ['w.w.w', '.www.', '..w..']);
    return k.g;
  },
};

export default sprites;
