// Blickhelm – a motorcycle helmet with a rear camera and a display in the visor. Palette: scripts/game-icons.ts.
import type { Sprites } from '../tretstart-art.ts';

const sprites: Sprites = {
  /** The helmet: dark shell, big visor with a tiny road picture, camera at the back. */
  helm: (kit) => {
    const k = kit(50, 46);

    k.layer((l) => {
      l.disk(25, 22, 19, 'r', 'R');
      l.rect(8, 28, 32, 12, 'r');
      l.rect(8, 37, 32, 3, 'R');
    });
    k.layer((l) => {
      l.rect(6, 15, 27, 14, 'd');
      l.rect(6, 15, 27, 2, 'b');
      l.rect(8, 18, 8, 1, 'b');
    });
    k.rect(19, 20, 11, 7, 'c');
    k.rect(23, 22, 3, 5, 'w');
    k.rect(24, 24, 1, 2, 'M');
    k.layer((l) => {
      l.rect(40, 17, 7, 8, 'M');
      l.disk(45, 21, 2, 'c', 'C');
    });
    k.rect(12, 33, 10, 2, 'R');
    return k.g;
  },

  /** The rear camera, close up. */
  kamera: (kit) => {
    const k = kit(36, 30);

    k.layer((l) => {
      l.rect(3, 6, 30, 20, 'D');
      l.rect(3, 23, 30, 3, 'k');
      l.rect(7, 3, 9, 3, 'M');
    });
    k.layer((l) => l.disk(19, 16, 8, 'm', 'M'));
    k.disk(19, 16, 6, 'b', 'B');
    k.disk(19, 16, 3, 'd');
    k.rect(16, 12, 2, 2, 'w');
    k.rect(29, 8, 2, 2, 'r');
    return k.g;
  },

  /** The blind spot: a car close behind a motorbike, seen from above. */
  winkel: (kit) => {
    const k = kit(44, 58);

    k.rect(2, 2, 40, 54, 'M');
    k.rect(2, 2, 2, 54, 'w');
    k.rect(40, 2, 2, 54, 'w');
    for (let y = 5; y < 54; y += 10) k.rect(21, y, 2, 5, 'w');
    k.layer((l) => {
      l.rect(11, 6, 4, 18, 'D');
      l.rect(7, 10, 12, 2, 'm');
      l.disk(13, 15, 4, 'r', 'R');
    });
    k.layer((l) => {
      l.rect(24, 28, 14, 24, 'b');
      l.rect(35, 28, 3, 24, 'B');
      l.rect(26, 33, 10, 5, 'l');
      l.rect(26, 46, 10, 3, 'l');
      l.rect(25, 28, 3, 2, 'y');
      l.rect(34, 28, 3, 2, 'y');
    });
    return k.g;
  },
};

export default sprites;
