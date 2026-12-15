// Bettfühler – a sensor mattress cover that tracks sleep. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** Mattress with the sensor cover on top, top left at (x, y), 52 × 22. */
function mattress(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x, y + 8, 52, 12, 'w');
    l.rect(x, y + 16, 52, 4, 'm');
    l.rect(x + 2, y, 48, 9, 'b');
    l.rect(x + 2, y + 7, 48, 2, 'B');
  });
  for (let i = 0; i < 6; i++) k.rect(x + 6 + i * 8, y + 3, 4, 2, 'c');
  k.rect(x + 4, y + 3, 1, 2, 'g');
}

const sprites: Sprites = {
  cover: (kit) => {
    const k = kit(58, 36);
    mattress(k, 3, 10);
    return k.g;
  },

  /** The problem: a tired face with dark rings under the eyes. */
  tired: (kit) => {
    const k = kit(40, 40);
    k.layer((l) => {
      l.disk(20, 21, 15, 's', 'S');
      l.rect(8, 6, 24, 5, 'N');
    });
    k.layer((l) => {
      l.rect(11, 18, 7, 2, 'd');
      l.rect(22, 18, 7, 2, 'd');
      l.rect(11, 21, 7, 2, 'u');
      l.rect(22, 21, 7, 2, 'u');
      l.rect(16, 29, 8, 2, 'R');
    });
    return k.g;
  },

  /** Phone with a sleep curve: deep and light phases through the night. */
  phone: (kit) => {
    const k = kit(28, 44);
    k.layer((l) => {
      l.rect(4, 2, 20, 40, 'D');
      l.rect(6, 6, 16, 29, 'd');
      l.rect(12, 4, 4, 1, 'M');
      l.disk(14, 38.5, 1.6, 'M');
    });
    const levels = [2, 4, 6, 6, 4, 2, 4, 6, 4, 2, 2, 4, 2, 0, 0, 0];
    levels.forEach((h, i) => k.rect(6 + i, 12, 1, h + 1, h > 4 ? 'u' : 'c'));
    k.layer((l) => l.disk(17, 28, 3, 'y', 'Y'));
    k.rect(8, 26, 5, 1, 'w');
    k.rect(8, 29, 4, 1, 'w');
    return k.g;
  },

  /** The reveal: the mattress on a pile of coins. */
  trophy: (kit) => {
    const k = kit(60, 46);
    for (let i = 0; i < 4; i++)
      k.layer((l) => {
        l.rect(6 + i * 12, 34, 10, 9, 'y');
        l.rect(6 + i * 12, 34, 10, 2, 'Y');
        l.rect(6 + i * 12, 38, 10, 1, 'Y');
      });
    mattress(k, 4, 12);
    k.paste(26, 2, ['..y..', '.yyy.', 'yyyyy', '.yyy.', '..y..']);
    return k.g;
  },
};

export default sprites;
