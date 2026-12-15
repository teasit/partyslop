// Nachtlocke – soft rollers that dry and curl hair overnight. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** One soft roller with its strap, top left at (x, y), 12 × 22. */
function roller(k: Kit, x: number, y: number, c = 'p', s = 'P') {
  k.layer((l) => {
    l.rect(x, y, 12, 22, c);
    l.rect(x + 9, y, 3, 22, s);
    l.rect(x, y + 9, 12, 3, 'w');
    l.rect(x + 2, y + 2, 2, 5, 'w');
  });
}

const sprites: Sprites = {
  roller: (kit) => {
    const k = kit(40, 30);
    roller(k, 5, 4);
    roller(k, 22, 4, 'u', 'U');
    return k.g;
  },

  /** Asleep with the rollers in: moon, pillow, head. */
  sleeper: (kit) => {
    const k = kit(52, 36);
    k.layer((l) => {
      l.rect(4, 22, 44, 10, 'w');
      l.rect(4, 30, 44, 2, 'm');
    });
    k.layer((l) => {
      l.disk(24, 18, 8, 's', 'S');
      l.rect(20, 18, 3, 1, 'D');
      l.rect(26, 18, 3, 1, 'D');
    });
    k.layer((l) => {
      l.rect(12, 6, 6, 9, 'p');
      l.rect(20, 3, 6, 9, 'u');
      l.rect(28, 5, 6, 9, 'p');
      l.rect(12, 13, 6, 2, 'P');
      l.rect(20, 10, 6, 2, 'U');
      l.rect(28, 12, 6, 2, 'P');
    });
    k.layer((l) => {
      l.disk(43, 8, 5, 'y', 'Y');
    });
    k.paste(38, 3, ['^.', '.^']);
    return k.g;
  },

  /** The problem: half an hour with the hot dryer every morning. */
  dryer: (kit) => {
    const k = kit(44, 36);
    k.layer((l) => {
      l.rect(6, 6, 24, 12, 'r');
      l.rect(6, 15, 24, 3, 'R');
      l.rect(30, 8, 5, 8, 'd');
      l.rect(12, 18, 7, 14, 'r');
      l.rect(16, 18, 3, 14, 'R');
      l.disk(11, 12, 3, 'D');
    });
    k.paste(37, 7, ['~~.', '...', '~~~', '...', '~~.']);
    return k.g;
  },
};

export default sprites;
