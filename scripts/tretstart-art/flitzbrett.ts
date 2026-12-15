// Flitzbrett – an electric skateboard with motors in the wheels and a swappable battery.
import type { Sprites, Kit } from '../tretstart-art.ts';

const sprites: Sprites = {
  /** The board from the side: deck, two wheels with a glowing hub. */
  board: (kit) => {
    const k = kit(60, 26);
    k.layer((l) => {
      l.rect(6, 8, 48, 4, 'd');
      l.rect(6, 11, 48, 1, 'D');
      l.rect(3, 6, 4, 3, 'd');
      l.rect(53, 6, 4, 3, 'd');
      l.rect(24, 12, 12, 2, 'c');
    });
    for (const cx of [14, 46])
      k.layer((l) => {
        l.disk(cx, 17, 5, 'D');
        l.disk(cx, 17, 2, 'c', 'C');
      });
    k.paste(1, 13, ['~~~', '...', '~~.']);
    return k.g;
  },

  /** The battery slides out of the deck. */
  akku: (kit) => {
    const k = kit(44, 30);
    k.layer((l) => {
      l.rect(4, 16, 36, 6, 'd');
      l.rect(4, 21, 36, 1, 'D');
    });
    k.layer((l) => {
      l.rect(12, 4, 20, 9, 'c');
      l.rect(12, 11, 20, 2, 'C');
      l.rect(15, 6, 3, 4, 'w');
      l.rect(19, 6, 3, 4, 'w');
      l.rect(23, 6, 3, 4, 'w');
    });
    k.paste(20, 14, ['w.w.w', '.www.', '..w..']);
    return k.g;
  },

  /** The hand remote. */
  remote: (kit) => {
    const k = kit(22, 36);
    k.layer((l) => {
      l.rect(6, 4, 10, 28, 'D');
      l.rect(13, 4, 3, 28, 'd');
      l.disk(11, 10, 3, 'c', 'C');
      l.rect(9, 18, 4, 2, 'g');
      l.rect(9, 22, 4, 2, 'r');
    });
    return k.g;
  },
};

export default sprites;
