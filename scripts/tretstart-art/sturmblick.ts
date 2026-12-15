// Sturmblick – an action film seen through the eyes of its hero. Palette: scripts/game-icons.ts.
import type { Sprites } from '../tretstart-art.ts';

const sprites: Sprites = {
  /** The camera mask: a head with straps and two small cameras at eye level. */
  maske: (kit) => {
    const k = kit(46, 50);

    k.layer((l) => {
      l.disk(23, 22, 16, 's', 'S');
      l.rect(14, 34, 18, 13, 'r');
      l.rect(28, 34, 4, 13, 'R');
      l.rect(9, 5, 28, 8, 'N');
    });
    k.layer((l) => {
      l.rect(5, 17, 36, 11, 'D');
      l.rect(20, 4, 6, 14, 'D');
    });
    for (const x of [15, 31]) {
      k.layer((l) => l.rect(x - 6, 16, 12, 12, 'M'));
      k.disk(x, 22, 4, 'k');
      k.disk(x, 22, 3, 'b', 'B');
      k.put(x - 2, 20, 'w');
    }
    k.rect(19, 17, 1, 2, 'r');
    k.rect(18, 32, 10, 1, 'R');
    return k.g;
  },

  /** Cutting room: a screen with an explosion and a timeline. */
  schnitt: (kit) => {
    const k = kit(58, 46);

    k.layer((l) => {
      l.rect(3, 3, 52, 33, 'D');
      l.rect(24, 37, 10, 4, 'M');
      l.rect(17, 41, 24, 2, 'M');
    });
    k.rect(6, 6, 46, 18, 'b');
    k.disk(29, 15, 8, 'r');
    k.disk(29, 15, 6, 'o');
    k.disk(29, 15, 3, 'y');
    for (const [x, y] of [
      [18, 9],
      [41, 10],
      [17, 20],
      [40, 21],
    ])
      k.rect(x, y, 2, 2, 'y');
    k.rect(6, 26, 18, 3, 'g');
    k.rect(25, 26, 12, 3, 'p');
    k.rect(38, 26, 14, 3, 'g');
    k.rect(6, 30, 30, 3, 'c');
    k.rect(31, 25, 1, 9, 'w');
    return k.g;
  },
};

export default sprites;
