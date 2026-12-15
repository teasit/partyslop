// Wurfkugel – a ball full of cameras that you throw into the air. Palette: scripts/game-icons.ts.
import type { Sprites } from '../tretstart-art.ts';
import { person } from './_parts.ts';

const sprites: Sprites = {
  /** The ball: green shell, camera lenses all around. */
  kugel: (kit) => {
    const k = kit(44, 44);

    k.layer((l) => l.disk(22, 22, 19, 'g', 'G'));
    for (const [x, y, r] of [
      [22, 21, 4],
      [10, 20, 3],
      [34, 20, 3],
      [16, 9, 3],
      [28, 9, 3],
      [16, 33, 3],
      [29, 33, 3],
    ]) {
      k.disk(x, y, r, 'k');
      k.disk(x, y, r - 1, 'b');
      k.put(x - 1, y - 1, 'w');
    }
    return k.g;
  },

  /** A person throws the ball up. */
  wurf: (kit) => {
    const k = kit(40, 58);

    k.layer((l) => l.disk(28, 9, 7, 'g', 'G'));
    k.disk(26, 8, 2, 'b');
    k.disk(31, 11, 2, 'b');
    for (const y of [19, 23, 27]) k.rect(28, y, 1, 2, 'm');
    person(k, 10, 37, 'o', 'O');
    k.layer((l) => {
      l.rect(19, 36, 3, 10, 's');
      l.rect(21, 33, 4, 4, 's');
    });
    return k.g;
  },

  /** A panorama photo in a frame. */
  rahmen: (kit) => {
    const k = kit(64, 34);

    k.layer((l) => {
      l.rect(3, 4, 58, 26, 'w');
      l.rect(3, 28, 58, 2, 'm');
      l.rect(6, 7, 52, 18, 'c');
    });
    k.disk(48, 12, 3, 'y', 'Y');
    for (let i = 0; i < 10; i++) {
      k.rect(18 - i, 11 + i, 2 * i + 1, 1, 'M');
      if (i < 7) k.rect(34 - i, 14 + i, 2 * i + 1, 1, 'd');
    }
    k.rect(6, 21, 52, 4, 'g');
    k.rect(6, 24, 52, 1, 'G');
    return k.g;
  },
};

export default sprites;
