// Hörregler – wireless earbuds that turn the real world up or down. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** One round earbud with a light ring, centre (cx, cy). */
function bud(k: Kit, cx: number, cy: number) {
  k.layer((l) => {
    l.disk(cx, cy, 9, 'd', 'D');
    l.disk(cx, cy, 6, 'w', 'm');
    l.disk(cx, cy, 4, 'd', 'D');
    l.put(cx - 1, cy - 1, 'c');
    l.put(cx, cy - 1, 'c');
  });
}

const sprites: Sprites = {
  /** Two earbuds. */
  buds: (kit) => {
    const k = kit(58, 30);
    bud(k, 13, 15);
    bud(k, 44, 15);
    return k.g;
  },

  /** The problem: a loudspeaker blasting jagged noise. */
  noise: (kit) => {
    const k = kit(52, 40);
    k.layer((l) => {
      l.rect(4, 14, 8, 12, 'd');
      for (let i = 0; i < 10; i++) l.rect(12 + i, 14 - i, 1, 12 + 2 * i, 'D');
      l.rect(22, 4, 2, 32, 'M');
    });
    const zig = ['r', 'o', 'y'];
    for (let j = 0; j < 3; j++)
      k.layer((l) => {
        for (let i = 0; i < 28; i++) {
          const x = 28 + j * 8 + (i % 4 < 2 ? 0 : 2);
          l.rect(x, 6 + i, 2, 1, zig[j]);
        }
      });
    return k.g;
  },

  /** The app: a phone with three sliders. */
  sliders: (kit) => {
    const k = kit(26, 42);
    k.layer((l) => {
      l.rect(4, 2, 18, 38, 'D');
      l.rect(6, 5, 14, 30, 'd');
      l.disk(13, 37.5, 1.4, 'M');
    });
    const pos = [12, 24, 17];
    ['c', 'p', 'y'].forEach((c, i) => {
      const x = 8 + i * 4;
      k.rect(x, 8, 2, 24, 'M');
      k.rect(x, pos[i], 2, 32 - pos[i], c);
      k.rect(x - 1, pos[i] - 1, 4, 3, 'w');
    });
    return k.g;
  },
};

export default sprites;
