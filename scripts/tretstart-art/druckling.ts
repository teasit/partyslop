// Druckling – a cheap enclosed 3D printer made from one frame. Palette: scripts/game-icons.ts.
import type { Kit, Sprites } from '../tretstart-art.ts';

/** A little printed duck, top left at (x, y), 14 × 12. */
function duck(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.disk(x + 7, y + 8, 5, 'y', 'Y');
    l.disk(x + 4, y + 4, 3.5, 'y', 'Y');
    l.rect(x - 1, y + 4, 3, 2, 'o');
    l.rect(x + 11, y + 5, 3, 3, 'y');
  });
  k.put(x + 3, y + 3, 'k');
}

const sprites: Sprites = {
  /** Tall closed tower with a window, nozzle and a duck being printed. */
  printer: (kit) => {
    const k = kit(36, 52);
    k.layer((l) => {
      l.rect(4, 4, 28, 44, 'w');
      l.rect(27, 4, 5, 44, 'm');
      l.rect(4, 43, 28, 5, 'M');
      l.rect(8, 9, 18, 31, 'd');
    });
    k.rect(8, 9, 2, 31, 'M');
    k.rect(24, 9, 2, 31, 'M');
    k.rect(10, 17, 14, 2, 'm');
    k.layer((l) => l.rect(15, 18, 4, 5, 'c'));
    k.rect(16, 24, 2, 2, 'o');
    duck(k, 11, 27);
    k.rect(9, 45, 3, 1, 'g');
    return k.g;
  },

  duck: (kit) => {
    const k = kit(20, 18);
    duck(k, 3, 2);
    return k.g;
  },

  /** Choosing a model in the browser. */
  browser: (kit) => {
    const k = kit(40, 30);
    k.layer((l) => {
      l.rect(3, 3, 34, 24, 'w');
      l.rect(3, 3, 34, 5, 'b');
    });
    for (const [x, c] of [
      [5, 'r'],
      [8, 'y'],
      [11, 'g'],
    ] as [number, string][])
      k.rect(x, 5, 2, 2, c);
    duck(k, 12, 11);
    return k.g;
  },

  /** The problem: an open frame full of crooked rods. */
  tangle: (kit) => {
    const k = kit(48, 44);
    k.layer((l) => {
      l.rect(5, 5, 3, 35, 'M');
      l.rect(40, 5, 3, 35, 'M');
      l.rect(5, 38, 38, 3, 'd');
      for (let i = 0; i < 32; i++) l.rect(8 + i, 8 + Math.floor(i / 5), 1, 3, 'm');
      for (let i = 0; i < 32; i++) l.rect(8 + i, 24 - Math.floor(i / 4), 1, 2, 'M');
    });
    k.layer((l) => l.rect(20, 12, 8, 8, 'r'));
    k.layer((l) => {
      for (let i = 0; i < 24; i++)
        l.rect(12 + i, 32 + Math.round(Math.sin(i) * 2), 2, 2, i % 2 ? 'o' : 'O');
    });
    return k.g;
  },
};

export default sprites;
