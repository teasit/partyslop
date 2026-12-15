// Frischwisch – flushable wet wipes sold to men. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

const sprites: Sprites = {
  /** The soft pack with its lid and a wipe peeking out. */
  pack: (kit) => {
    const k = kit(48, 34);
    k.layer((l) => {
      l.rect(4, 10, 40, 20, 'D');
      l.rect(38, 10, 6, 20, 'd');
      l.rect(4, 27, 40, 3, 'd');
      l.rect(8, 21, 18, 2, 'c');
      l.rect(8, 24, 10, 1, 'C');
    });
    k.layer((l) => {
      l.rect(14, 12, 20, 7, 'c');
      l.rect(14, 17, 20, 2, 'C');
    });
    k.layer((l) => {
      l.rect(19, 4, 10, 9, 'w');
      l.rect(26, 4, 3, 9, 'm');
      l.put(19, 4, '.');
    });
    return k.g;
  },

  /** The problem: dry paper only. */
  roll: (kit) => {
    const k = kit(40, 36);
    k.layer((l) => {
      l.rect(24, 12, 9, 20, 'w');
      l.rect(31, 12, 2, 20, 'm');
    });
    k.layer((l) => {
      l.disk(17, 15, 12, 'w', 'm');
      l.disk(17, 15, 4, 'N');
    });
    for (let x = 24; x < 33; x += 2) k.put(x, 24, 'M');
    return k.g;
  },
};

export default sprites;
