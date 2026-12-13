// Kuschelkutte – a giant wearable blanket. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** The giant fleece pullover, top left at (x, y), 46 × 42. */
function kutte(k: Kit, x: number, y: number) {
  k.layer((l) => {
    // sleeves
    l.rect(x, y + 8, 10, 26, 'u');
    l.rect(x + 36, y + 8, 10, 26, 'u');
    l.rect(x, y + 30, 10, 4, 'w');
    l.rect(x + 36, y + 30, 10, 4, 'w');
  });
  k.layer((l) => {
    l.rect(x + 7, y + 4, 32, 38, 'u');
    l.rect(x + 33, y + 4, 6, 38, 'U');
    l.rect(x + 7, y + 38, 32, 4, 'w');
    l.rect(x + 14, y + 22, 18, 9, 'U');
    // collar with fleece lining
    l.disk(x + 23, y + 4, 8, 'w');
    l.disk(x + 23, y + 3, 5, 'm');
  });
  // fluffy dots
  for (const [dx, dy] of [
    [11, 12],
    [17, 16],
    [27, 12],
    [12, 34],
    [21, 33],
    [29, 34],
  ])
    k.put(x + dx, y + dy, 'p');
}

const sprites: Sprites = {
  kutte: (kit) => {
    const k = kit(52, 48);
    kutte(k, 3, 3);
    return k.g;
  },

  /** The problem: a sofa with a blanket that slid onto the floor. */
  couch: (kit) => {
    const k = kit(56, 36);
    k.layer((l) => {
      l.rect(6, 4, 44, 14, 'b');
      l.rect(6, 15, 44, 3, 'B');
      l.rect(2, 12, 8, 16, 'b');
      l.rect(46, 12, 8, 16, 'B');
      l.rect(8, 18, 40, 10, 'b');
      l.rect(8, 25, 40, 3, 'B');
      l.rect(4, 28, 3, 4, 'N');
      l.rect(49, 28, 3, 4, 'N');
    });
    k.layer((l) => {
      l.rect(30, 22, 10, 6, 'g');
      for (let j = 0; j < 5; j++) l.rect(28 + j * 2, 28 + j, 18 - j * 2 + j, 1, 'g');
      l.rect(30, 30, 20, 3, 'G');
    });
    k.paste(14, 6, ['.c.', 'ccc', '.c.']);
    k.paste(22, 2, ['.c.', 'ccc', '.c.']);
    return k.g;
  },

  /** A mug of cocoa with steam. */
  cocoa: (kit) => {
    const k = kit(32, 32);
    k.layer((l) => {
      l.rect(5, 11, 18, 18, 'r');
      l.rect(19, 11, 4, 18, 'R');
      l.rect(5, 11, 18, 3, 'n');
      l.rect(9, 3, 2, 6, 'm');
      l.rect(15, 1, 2, 8, 'm');
      l.disk(25, 19, 4, 'r');
      l.disk(25, 19, 2, '.');
    });
    return k.g;
  },

  /** Reveal: the pullover on top of a pile of parcels. */
  stack: (kit) => {
    const k = kit(64, 52);
    for (const [x, y] of [
      [2, 36],
      [22, 36],
      [42, 36],
      [12, 22],
      [32, 22],
    ])
      k.layer((l) => {
        l.rect(x, y, 20, 14, 'n');
        l.rect(x + 15, y, 5, 14, 'N');
        l.rect(x + 8, y, 4, 14, 'y');
      });
    k.layer((l) => {
      l.rect(10, 6, 8, 16, 'u');
      l.rect(46, 6, 8, 16, 'U');
      l.rect(10, 19, 8, 3, 'w');
      l.rect(46, 19, 8, 3, 'w');
    });
    k.layer((l) => {
      l.rect(18, 2, 28, 20, 'u');
      l.rect(40, 2, 6, 20, 'U');
      l.disk(32, 2, 6, 'w');
      l.disk(32, 1, 3.5, 'm');
    });
    k.paste(54, 2, ['.~.', '~~~', '.~.']);
    k.paste(6, 8, ['.~.', '~~~', '.~.']);
    return k.g;
  },
};

export default sprites;
