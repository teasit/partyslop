// Tagesauge – a tiny clip-on camera that takes a photo every 30 seconds. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** The square clip camera with a lens and a status light, top left at (x, y), 24 × 24. */
function clip(k: Kit, x: number, y: number, body = 'o', shade = 'O') {
  k.layer((l) => {
    l.rect(x, y, 24, 24, body);
    l.rect(x + 20, y, 4, 24, shade);
    l.rect(x, y + 20, 24, 4, shade);
  });
  k.layer((l) => {
    l.disk(x + 10, y + 9, 5, 'd');
    l.disk(x + 10, y + 9, 2.6, 'b', 'B');
  });
  k.put(x + 9, y + 8, 'w');
  k.rect(x + 4, y + 17, 2, 2, 'g');
}

const sprites: Sprites = {
  /** The camera clipped to a shirt collar. */
  clip: (kit) => {
    const k = kit(44, 44);
    k.layer((l) => {
      l.rect(2, 4, 40, 38, 'b');
      l.rect(34, 4, 8, 38, 'B');
      for (let i = 0; i < 10; i++) {
        l.rect(2 + i, 4 + i, 12 - i, 1, 'w');
        l.rect(30, 4 + i, 12 - i, 1, 'w');
      }
    });
    k.layer((l) => l.rect(19, 4, 6, 38, 'B'));
    clip(k, 10, 14);
    k.paste(12, 9, ['.y....y.', 'y......y']);
    return k.g;
  },

  /** The problem: a phone that stays in a pocket. */
  phone: (kit) => {
    const k = kit(40, 40);
    k.layer((l) => {
      l.rect(10, 2, 18, 30, 'D');
      l.rect(12, 5, 14, 22, 'd');
    });
    k.layer((l) => {
      l.rect(4, 16, 32, 22, 'b');
      l.rect(4, 16, 32, 3, 'B');
      l.rect(30, 19, 6, 19, 'B');
    });
    k.paste(16, 22, ['.w.w..', 'w.w.w.', '......']);
    return k.g;
  },

  /** Cloud with an arrow up. */
  cloud: (kit) => {
    const k = kit(40, 32);
    k.layer((l) => {
      l.disk(12, 18, 8, 'w', 'l');
      l.disk(22, 13, 10, 'w', 'l');
      l.disk(30, 19, 7, 'w', 'l');
      l.rect(12, 18, 18, 8, 'w');
      l.rect(12, 24, 18, 2, 'l');
    });
    k.layer((l) => {
      l.rect(20, 14, 4, 10, 'c');
      l.rect(17, 14, 10, 2, 'c');
      l.rect(19, 12, 6, 2, 'c');
      l.rect(21, 10, 2, 2, 'c');
    });
    return k.g;
  },

  /** A grid of little photos sorted into a day. */
  album: (kit) => {
    const k = kit(44, 38);
    k.layer((l) => {
      l.rect(3, 3, 38, 32, 'w');
      l.rect(37, 3, 4, 32, 'm');
    });
    const tiles = [
      ['c', 'g'],
      ['y', 'o'],
      ['b', 'p'],
      ['l', 'g'],
      ['o', 'r'],
      ['c', 'b'],
    ];
    tiles.forEach(([a, b], i) => {
      const x = 6 + (i % 3) * 10;
      const y = 6 + Math.floor(i / 3) * 14;
      k.rect(x, y, 8, 11, a);
      k.rect(x, y + 7, 8, 4, b);
    });
    return k.g;
  },

  /** The reveal: the camera with a dead, grey lens and an off light. */
  dark: (kit) => {
    const k = kit(40, 40);
    clip(k, 8, 10, 'm', 'M');
    k.layer((l) => {
      l.disk(18, 19, 2.6, 'D');
    });
    k.rect(12, 27, 2, 2, 'd');
    k.paste(26, 3, ['dddd', '..d.', '.d..', 'dddd']);
    k.paste(32, 1, ['ddd', '.d.', 'ddd']);
    return k.g;
  },
};

export default sprites;
