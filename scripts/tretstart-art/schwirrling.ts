// Schwirrling – a palm-sized camera drone. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** Quadcopter seen from the front, centre top (cx, y), scale s (1 = 36 × 16). */
function drone(k: Kit, cx: number, y: number, s = 1, tilt = 0) {
  const r = (n: number) => Math.round(n * s);
  for (const side of [-1, 1])
    k.layer((l) => {
      const ax = cx + side * r(13);
      const ay = y + r(4) + side * tilt;
      l.rect(ax - r(7), ay, r(14), Math.max(1, r(2)), 'M');
      l.rect(ax - 1, ay + r(2), 2, r(3), 'd');
    });
  k.layer((l) => {
    l.rect(cx - r(11), y + r(8), r(22), r(2), 'd');
    l.rect(cx - r(6), y + r(6), r(12), r(8), 'w');
    l.rect(cx + r(3), y + r(6), r(3), r(8), 'm');
    l.disk(cx, y + r(11), r(2.5), 'D');
  });
  k.put(cx - 1, y + r(10), 'c');
  k.put(cx - r(4), y + r(7), 'g');
}

const sprites: Sprites = {
  /** The tiny drone over an open hand. */
  drohne: (kit) => {
    const k = kit(44, 40);
    drone(k, 22, 2);
    k.layer((l) => {
      l.rect(9, 27, 26, 9, 's');
      l.rect(9, 34, 26, 2, 'S');
      for (const x of [9, 15, 21, 27]) l.rect(x, 24, 5, 4, 's');
      l.rect(35, 28, 5, 4, 's');
      l.rect(12, 36, 14, 3, 'b');
    });
    k.paste(13, 19, ['*.....', '...*..', '......']);
    k.paste(28, 20, ['.*', '..', '*.']);
    return k.g;
  },

  /** The problem: a big, heavy drone. */
  gross: (kit) => {
    const k = kit(54, 34);
    drone(k, 27, 2, 1.4);
    k.layer((l) => {
      l.rect(21, 22, 2, 8, 'D');
      l.rect(31, 22, 2, 8, 'D');
      l.rect(16, 29, 22, 2, 'D');
    });
    return k.g;
  },

  /** A remote control with two sticks. */
  fernsteuerung: (kit) => {
    const k = kit(38, 30);
    k.layer((l) => l.rect(30, 1, 2, 9, 'M'));
    k.layer((l) => {
      l.rect(3, 9, 32, 16, 'd');
      l.rect(3, 22, 32, 3, 'D');
      l.rect(7, 25, 7, 3, 'd');
      l.rect(24, 25, 7, 3, 'd');
    });
    k.layer((l) => {
      l.disk(11, 16, 4, 'M');
      l.disk(27, 16, 4, 'M');
    });
    k.disk(11, 16, 1.6, 'r');
    k.disk(27, 16, 1.6, 'r');
    k.rect(17, 12, 4, 3, 'l');
    return k.g;
  },

  /** A photo from above: houses and trees from the air. */
  foto: (kit) => {
    const k = kit(40, 34);
    k.layer((l) => {
      l.rect(2, 2, 36, 30, 'w');
      l.rect(5, 5, 30, 21, 'g');
      l.rect(5, 14, 30, 3, 'm');
      l.rect(9, 7, 7, 5, 'r');
      l.rect(22, 18, 8, 6, 'o');
      l.disk(28, 9, 3, 'G');
      l.disk(12, 21, 3, 'G');
    });
    return k.g;
  },

  /** The reveal: a broken drone lying on the ground. */
  absturz: (kit) => {
    const k = kit(52, 34);
    k.layer((l) => l.rect(1, 28, 50, 4, 'n'));
    k.layer((l) => {
      l.rect(14, 20, 20, 8, 'w');
      l.rect(30, 20, 4, 8, 'm');
      l.disk(21, 24, 2.5, 'D');
    });
    k.layer((l) => {
      l.rect(4, 25, 10, 2, 'M');
      l.rect(36, 14, 2, 10, 'M');
      l.rect(40, 26, 9, 2, 'M');
    });
    k.paste(16, 6, ['...~..', '~.....', '....~.', '.~....']);
    k.layer((l) => {
      l.rect(25, 9, 2, 3, 'M');
      l.rect(29, 6, 2, 3, 'M');
    });
    return k.g;
  },
};

export default sprites;
