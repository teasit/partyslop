// Kofferfunk – a connected cabin suitcase. Palette: scripts/game-icons.ts.
import type { Sprites } from '../tretstart-art.ts';

const sprites: Sprites = {
  /** The suitcase: handle, wheels, blue status light and radio waves. */
  koffer: (kit) => {
    const k = kit(44, 52);

    k.layer((l) => {
      l.rect(14, 3, 2, 14, 'M');
      l.rect(26, 3, 2, 14, 'M');
      l.rect(13, 2, 16, 3, 'D');
    });
    k.layer((l) => {
      l.rect(6, 15, 30, 31, 'b');
      l.rect(31, 15, 5, 31, 'B');
      l.rect(6, 43, 30, 3, 'B');
    });
    for (const x of [12, 18, 24]) k.rect(x, 18, 2, 24, 'B');
    k.layer((l) => {
      l.rect(9, 47, 5, 3, 'D');
      l.rect(28, 47, 5, 3, 'D');
    });
    k.layer((l) => {
      l.rect(15, 25, 12, 9, 'w');
      l.rect(19, 28, 4, 4, 'g');
    });
    k.paste(34, 4, ['ppp...', '...p..', 'pp..p.', '..p.p.', 'p.p.p.']);
    return k.g;
  },

  /** Phone app: an open lock. */
  handy: (kit) => {
    const k = kit(26, 42);
    k.layer((l) => {
      l.rect(4, 2, 18, 38, 'D');
      l.rect(6, 6, 14, 27, 'b');
      l.rect(11, 4, 4, 1, 'M');
      l.disk(13, 36.5, 1.6, 'M');
    });
    k.layer((l) => {
      l.rect(8, 19, 10, 9, 'y');
      l.rect(15, 19, 3, 9, 'Y');
    });
    k.rect(9, 12, 2, 6, 'm');
    k.rect(10, 11, 6, 2, 'm');
    k.rect(15, 12, 2, 4, 'm');
    k.rect(12, 22, 2, 3, 'D');
    return k.g;
  },

  /** The problem: an empty luggage belt with a question mark. */
  band: (kit) => {
    const k = kit(60, 40);

    k.layer((l) => {
      l.rect(3, 26, 54, 8, 'D');
      for (let x = 7; x < 56; x += 8) l.rect(x, 26, 1, 8, 'M');
      l.rect(3, 34, 54, 3, 'm');
    });
    k.layer((l) => {
      l.rect(19, 3, 22, 19, 'w');
      l.rect(38, 3, 3, 19, 'm');
    });
    k.paste(26, 5, [
      '.rrrr..',
      'rr..rr.',
      '....rr.',
      '...rr..',
      '..rr...',
      '..rr...',
      '.......',
      '..rr...',
      '..rr...',
    ]);
    return k.g;
  },
};

export default sprites;
