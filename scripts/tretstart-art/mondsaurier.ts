// Mondsaurier – a crowdfunded space comedy with dinosaurs. Palette: scripts/game-icons.ts.
import type { Sprites } from '../tretstart-art.ts';

const sprites: Sprites = {
  /** A dinosaur with a space helmet. */
  saurier: (kit) => {
    const k = kit(58, 54);

    k.layer((l) => {
      l.disk(24, 32, 11, 'g', 'G');
      l.rect(28, 16, 9, 18, 'g');
      for (let i = 0; i < 14; i++)
        l.rect(2 + i, 30 + Math.floor(i / 4), 2, 3 + Math.floor(i / 2), 'g');
      l.rect(17, 40, 6, 11, 'g');
      l.rect(27, 40, 6, 11, 'G');
      l.rect(17, 49, 9, 2, 'G');
      l.rect(27, 49, 9, 2, 'G');
      l.rect(36, 27, 6, 3, 'g');
    });
    k.layer((l) => l.disk(38, 14, 12, 'l', 'c'));
    k.layer((l) => {
      l.rect(31, 8, 10, 12, 'g');
      l.rect(39, 11, 9, 5, 'g');
      l.rect(38, 17, 9, 3, 'G');
    });
    for (const x of [41, 43, 45]) k.put(x, 16, 'w');
    k.rect(37, 10, 2, 3, 'w');
    k.put(38, 11, 'k');
    k.rect(32, 4, 4, 1, 'w');
    return k.g;
  },

  /** A rocket above the moon. */
  rakete: (kit) => {
    const k = kit(44, 58);

    k.layer((l) => l.disk(22, 72, 26, 'm', 'M'));
    k.disk(15, 53, 2, 'M');
    k.disk(27, 51, 2, 'M');
    k.layer((l) => {
      for (let i = 0; i < 8; i++)
        l.rect(21 - Math.floor(i * 0.75), 3 + i, 2 + 2 * Math.floor(i * 0.75), 1, 'r');
      l.rect(16, 11, 12, 20, 'w');
      l.rect(25, 11, 3, 20, 'm');
      l.rect(11, 25, 5, 9, 'r');
      l.rect(28, 25, 5, 9, 'R');
    });
    k.layer((l) => l.disk(22, 17, 3, 'b', 'B'));
    k.rect(18, 32, 8, 4, 'y');
    k.rect(19, 36, 6, 3, 'o');
    k.rect(21, 39, 2, 3, 'r');
    return k.g;
  },
};

export default sprites;
