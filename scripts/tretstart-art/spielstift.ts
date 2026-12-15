// Spielstift – a game console the size of a USB stick, with its own controller. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** The stick: HDMI plug left, body with a light, top left at (x, y), 34 × 12. */
function stick(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x, y + 3, 7, 6, 'M');
    l.rect(x + 1, y + 4, 5, 1, 'd');
    l.rect(x, y + 8, 7, 1, 'm');
  });
  k.layer((l) => {
    l.rect(x + 7, y, 27, 12, 'u');
    l.rect(x + 7, y + 9, 27, 3, 'U');
    l.rect(x + 30, y, 4, 12, 'U');
  });
  k.rect(x + 25, y + 3, 2, 2, 'g');
  k.paste(x + 11, y + 3, ['w.w.w', '.....', 'w.w.w']);
}

/** Game pad, top left at (x, y), 38 × 22. */
function pad(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.disk(x + 8, y + 12, 8, 'D');
    l.disk(x + 29, y + 12, 8, 'D');
    l.rect(x + 8, y + 4, 21, 14, 'D');
  });
  k.rect(x + 5, y + 11, 7, 2, 'w');
  k.rect(x + 7, y + 9, 2, 7, 'w');
  k.layer((l) => {
    l.disk(x + 29, y + 9, 1.6, 'g');
    l.disk(x + 32, y + 12, 1.6, 'r');
    l.disk(x + 26, y + 12, 1.6, 'b');
    l.disk(x + 29, y + 15, 1.6, 'y');
  });
  k.rect(x + 16, y + 8, 2, 1, 'M');
  k.rect(x + 20, y + 8, 2, 1, 'M');
}

const sprites: Sprites = {
  stick: (kit) => {
    const k = kit(40, 20);
    stick(k, 3, 4);
    return k.g;
  },

  pad: (kit) => {
    const k = kit(44, 28);
    pad(k, 3, 3);
    return k.g;
  },

  /** The problem: a big console box with a tangle of cables. */
  bigbox: (kit) => {
    const k = kit(56, 40);
    k.layer((l) => {
      l.rect(4, 8, 40, 22, 'd');
      l.rect(4, 26, 40, 4, 'D');
      l.rect(38, 8, 6, 22, 'D');
      l.rect(8, 12, 14, 2, 'M');
      l.disk(32, 18, 2, 'g');
    });
    for (const [y0, c, ph] of [
      [13, 'M', 0],
      [19, 'r', 2],
      [25, 'y', 4],
    ] as const)
      k.layer((l) => {
        for (let x = 44; x < 54; x++)
          l.rect(x, y0 + Math.round(2.5 * Math.sin(x / 1.6 + ph)), 1, 2, c);
      });
    k.layer((l) => {
      l.rect(10, 31, 6, 3, 'D');
      l.rect(32, 31, 6, 3, 'D');
    });
    return k.g;
  },

  /** The reveal: the stick plugged into a TV that only shows an empty, closed shop. */
  dead: (kit) => {
    const k = kit(82, 44);
    k.layer((l) => {
      l.rect(3, 3, 42, 30, 'd');
      l.rect(6, 6, 36, 24, 'm');
      l.rect(14, 34, 20, 3, 'D');
    });
    k.layer((l) => {
      l.rect(14, 10, 20, 16, 'w');
      l.rect(30, 10, 4, 16, 'M');
      for (let i = 0; i < 5; i++) l.rect(14 + i * 4, 10, 4, 4, i % 2 ? 'w' : 'r');
      l.rect(14, 13, 20, 1, 'R');
    });
    k.layer((l) => {
      for (let i = 0; i < 13; i++) {
        l.put(16 + i, 16 + Math.floor(i * 0.55), 'r');
        l.put(28 - i, 16 + Math.floor(i * 0.55), 'r');
      }
    });
    stick(k, 44, 18);
    return k.g;
  },
};

export default sprites;
