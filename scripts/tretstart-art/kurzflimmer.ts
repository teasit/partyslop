// Kurzflimmer – short premium episodes for the phone. Palette: scripts/game-icons.ts.
import type { Sprites } from '../tretstart-art.ts';

const sprites: Sprites = {
  /** A phone playing a video: play button and a short progress bar. */
  phone: (kit) => {
    const k = kit(28, 46);
    k.layer((l) => {
      l.rect(3, 2, 22, 42, 'D');
      l.rect(5, 6, 18, 32, 'u');
      l.rect(11, 4, 6, 1, 'M');
      l.disk(14, 40.5, 1.5, 'M');
    });
    k.rect(5, 6, 18, 10, 'U');
    k.paste(11, 15, ['ww....', 'wwww..', 'wwwwww', 'wwww..', 'ww....']);
    k.rect(7, 33, 14, 2, 'M');
    k.rect(7, 33, 5, 2, 'p');
    return k.g;
  },

  /** A stopwatch: only a few minutes. */
  clock: (kit) => {
    const k = kit(32, 36);
    k.layer((l) => {
      l.rect(13, 1, 6, 3, 'm');
      l.rect(15, 4, 2, 3, 'm');
      l.disk(16, 20, 13, 'w', 'm');
    });
    k.layer((l) => {
      for (let i = 0; i < 4; i++) l.rect(16 + i, 9 + i, 1, 1, 'r');
    });
    for (let y = 8; y < 21; y++)
      for (let x = 16; x < 29; x++) {
        const dx = x + 0.5 - 16;
        const dy = y + 0.5 - 20;
        if (dx * dx + dy * dy < 110 && dx > 0 && dy < 0 && Math.atan2(-dy, dx) > 0.5)
          k.put(x, y, 'p');
      }
    k.rect(15, 11, 2, 10, 'd');
    k.rect(15, 19, 6, 2, 'd');
    return k.g;
  },

  /** A film clapperboard. */
  clap: (kit) => {
    const k = kit(36, 32);
    k.layer((l) => {
      l.rect(3, 12, 30, 17, 'd');
      l.rect(5, 16, 26, 2, 'M');
      l.rect(5, 21, 18, 2, 'M');
    });
    k.layer((l) => {
      l.rect(3, 4, 30, 6, 'w');
      for (let x = 3; x < 33; x += 8)
        for (let j = 0; j < 6; j++) l.rect(x + 5 - j, 4 + j, 4, 1, 'd');
    });
    return k.g;
  },
};

export default sprites;
