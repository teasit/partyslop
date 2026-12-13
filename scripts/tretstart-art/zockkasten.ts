// Zockkasten – a small open Android game console cube. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** A gamepad, top left at (x, y), 30 × 18. */
function pad(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x + 4, y + 2, 22, 10, 'd');
    l.disk(x + 6, y + 9, 6, 'd');
    l.disk(x + 24, y + 9, 6, 'd');
    l.rect(x + 4, y + 2, 22, 1, 'D');
  });
  k.rect(x + 4, y + 7, 6, 2, 'm');
  k.rect(x + 6, y + 5, 2, 6, 'm');
  k.put(x + 23, y + 5, 'g');
  k.put(x + 25, y + 7, 'r');
  k.put(x + 21, y + 7, 'b');
  k.put(x + 23, y + 9, 'y');
  k.disk(x + 15, y + 6, 1.5, 'u');
}

const sprites: Sprites = {
  /** The console: a cube with a bright front and a power light, gamepad in front. */
  cube: (kit) => {
    const k = kit(44, 46);
    k.layer((l) => {
      for (let i = 0; i < 6; i++) l.rect(9 + i, 8 - i, 22, 1, 'm');
      l.rect(9, 8, 22, 22, 'M');
      for (let i = 0; i < 6; i++) l.rect(31 + i, 3 + 6 - i - 1, 1, 22, 'd');
      l.rect(31, 8, 6, 22, 'd');
      for (let i = 0; i < 6; i++) l.rect(31 + i, 30 - i, 6 - i, i + 1, '.');
    });
    k.rect(12, 12, 16, 3, 'd');
    k.disk(20, 22, 3.5, 'u', 'U');
    k.disk(20, 22, 1.5, 'p');
    pad(k, 7, 27);
    return k.g;
  },

  /** A padlock: closed systems. */
  lock: (kit) => {
    const k = kit(30, 36);
    k.layer((l) => {
      l.disk(15, 12, 9, 'm');
      l.disk(15, 12, 5, '.');
      l.rect(10, 12, 2, 6, '.');
      l.rect(18, 12, 2, 6, '.');
    });
    k.layer((l) => {
      l.rect(4, 15, 22, 18, 'y');
      l.rect(21, 15, 5, 18, 'Y');
    });
    k.disk(15, 22, 2.5, 'd');
    k.rect(14, 23, 2, 6, 'd');
    return k.g;
  },

  /** The gamepad on its own. */
  pad: (kit) => {
    const k = kit(32, 22);
    pad(k, 1, 2);
    return k.g;
  },
};

export default sprites;
