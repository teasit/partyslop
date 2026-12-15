// Hauchuhr – a paper-thin steel bangle watch with an e-ink display. Palette: scripts/game-icons.ts.
import type { Sprites } from '../tretstart-art.ts';

const sprites: Sprites = {
  /** The watch: an open steel bangle, the time shown right on the band. */
  watch: (kit) => {
    const k = kit(46, 42);
    k.layer((l) => {
      l.disk(23, 21, 18, 'm', 'M');
      l.disk(23, 21, 15, '.');
    });
    for (let y = 30; y < 42; y++) for (let x = 17; x < 29; x++) k.put(x, y, '.');
    k.layer((l) => {
      l.rect(11, 2, 24, 9, 'w');
      l.rect(11, 9, 24, 2, 'm');
    });
    k.paste(13, 4, [
      '.k.kk....kk.kk',
      '.k..k..k..k.k.',
      '.k.kk....kk.kk',
      '.k.k...k.k...k',
      '.k.kk....kk.kk',
    ]);
    return k.g;
  },

  /** Seen from the side: as thin as a line next to a coin. */
  side: (kit) => {
    const k = kit(44, 26);
    k.layer((l) => l.rect(3, 12, 38, 1, 'm'));
    k.layer((l) => {
      l.rect(14, 16, 16, 5, 'y');
      l.rect(14, 19, 16, 2, 'Y');
    });
    k.paste(34, 4, ['w', 'w', 'w', 'w', 'w', 'w']);
    k.paste(33, 9, ['www']);
    k.paste(34, 15, ['w', 'w', 'w', 'w', 'w', 'w']);
    k.paste(33, 14, ['www']);
    return k.g;
  },

  /** The problem: a chunky watch full of buttons. */
  chunky: (kit) => {
    const k = kit(36, 46);
    k.layer((l) => {
      l.rect(11, 2, 14, 42, 'n');
      l.rect(22, 2, 3, 42, 'N');
    });
    k.layer((l) => {
      l.rect(4, 12, 28, 22, 'd');
      l.rect(28, 12, 4, 22, 'D');
      l.rect(4, 30, 28, 4, 'D');
      l.rect(8, 15, 18, 13, 'b');
      l.rect(32, 15, 2, 4, 'M');
      l.rect(32, 22, 2, 4, 'M');
      l.rect(2, 18, 2, 4, 'M');
    });
    k.rect(10, 17, 6, 2, 'w');
    k.rect(10, 21, 12, 2, 'y');
    k.rect(10, 25, 4, 1, 'r');
    k.rect(16, 25, 4, 1, 'g');
    return k.g;
  },
};

export default sprites;
