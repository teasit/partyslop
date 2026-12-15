// Kursrad – an exercise bike with a screen that streams live classes. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** A screen showing a trainer, top left at (x, y), 20 × 14. */
function screen(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x, y, 20, 14, 'D');
    l.rect(x + 1, y + 1, 18, 12, 'b');
    l.disk(x + 7, y + 5, 2.5, 's', 'S');
    l.rect(x + 4, y + 8, 6, 5, 'p');
    l.rect(x + 13, y + 3, 5, 1, 'w');
    l.rect(x + 13, y + 5, 4, 1, 'y');
    l.rect(x + 13, y + 7, 5, 1, 'w');
    l.rect(x + 13, y + 9, 3, 1, 'w');
  });
}

const sprites: Sprites = {
  /** The bike: heavy flywheel in front, saddle, handlebar with a screen. */
  bike: (kit) => {
    const k = kit(56, 48);
    k.layer((l) => {
      l.rect(6, 42, 44, 3, 'd');
      l.rect(6, 40, 3, 5, 'D');
      l.rect(47, 40, 3, 5, 'D');
    });
    k.layer((l) => {
      for (let i = 0; i < 20; i++) l.rect(20 + i, 22 + i, 4, 1, 'D');
      for (let i = 0; i < 16; i++) l.rect(22 - Math.floor(i / 3), 22 + i, 3, 1, 'd');
      l.rect(14, 18, 12, 4, 'd');
      l.rect(12, 16, 14, 3, 'D');
      for (let i = 0; i < 24; i++) l.rect(42 - Math.floor(i / 6), 14 + i, 3, 1, 'D');
      l.rect(38, 14, 10, 2, 'd');
    });
    k.layer((l) => {
      l.disk(40, 33, 8, 'r', 'R');
      l.disk(40, 33, 3, 'M');
    });
    k.layer((l) => {
      l.disk(24, 36, 3, 'M');
      l.rect(18, 39, 6, 2, 'm');
    });
    screen(k, 32, 1);
    return k.g;
  },

  screen: (kit) => {
    const k = kit(26, 20);
    screen(k, 3, 3);
    return k.g;
  },

  /** The problem: a clock – no time for the studio. */
  clock: (kit) => {
    const k = kit(38, 38);
    k.layer((l) => {
      l.disk(19, 19, 15, 'r', 'R');
      l.disk(19, 19, 12, 'w', 'm');
    });
    k.rect(18, 9, 2, 10, 'k');
    k.rect(18, 18, 9, 2, 'k');
    for (const [x, y] of [
      [18, 8],
      [18, 29],
      [8, 18],
      [29, 18],
    ])
      k.rect(x, y, 2, 2, 'D');
    return k.g;
  },
};

export default sprites;
