// Tropfenwächter – a smart wine bottle with changeable cartridges. Palette: scripts/game-icons.ts.
import type { Sprites } from '../tretstart-art.ts';

const sprites: Sprites = {
  /** The bottle: white sleeve with a touchscreen. */
  flasche: (kit) => {
    const k = kit(26, 58);

    k.layer((l) => {
      l.rect(9, 2, 8, 14, 'w');
      l.rect(15, 2, 2, 14, 'm');
      l.rect(7, 16, 12, 2, 'w');
      l.rect(5, 18, 16, 37, 'w');
      l.rect(18, 18, 3, 37, 'm');
      l.rect(9, 2, 8, 3, 'D');
    });
    k.layer((l) => l.rect(7, 25, 11, 20, 'd'));
    k.disk(12.5, 31, 3, 'R');
    k.put(12, 35, 'g');
    k.rect(9, 38, 7, 1, 'w');
    k.rect(9, 41, 5, 1, 'y');
    return k.g;
  },

  /** A wine cartridge. */
  kartusche: (kit) => {
    const k = kit(24, 46);

    k.layer((l) => {
      l.rect(9, 3, 6, 8, 'M');
      l.rect(6, 11, 12, 31, 'm');
      l.rect(15, 11, 3, 31, 'M');
      l.rect(4, 13, 16, 2, 'm');
    });
    k.rect(6, 20, 12, 14, 'R');
    k.rect(8, 23, 8, 2, 'w');
    k.rect(8, 27, 5, 1, 'w');
    return k.g;
  },

  /** A glass of red wine. */
  glas: (kit) => {
    const k = kit(28, 44);

    k.layer((l) => {
      l.disk(14, 13, 10, 'l');
      l.rect(4, 0, 20, 6, '.');
      l.rect(13, 23, 2, 14, 'l');
      l.rect(7, 37, 14, 3, 'l');
    });
    for (let y = 12; y < 22; y++)
      for (let x = 4; x < 24; x++)
        if (Math.hypot(x + 0.5 - 14, y + 0.5 - 13) < 8.6) k.put(x, y, x > 17 ? 'R' : 'r');
    k.rect(8, 8, 1, 3, 'w');
    return k.g;
  },
};

export default sprites;
