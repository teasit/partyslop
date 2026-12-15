// Küchenbrauer – a countertop beer-brewing machine with ingredient packs. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** A glass of beer with foam, top left at (x, y), 12 × 18. */
function beer(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x, y + 3, 12, 15, 'y');
    l.rect(x + 9, y + 3, 3, 15, 'Y');
    l.rect(x - 1, y, 14, 4, 'w');
    l.rect(x + 2, y - 1, 4, 1, 'w');
    l.rect(x + 8, y - 1, 3, 1, 'w');
    l.put(x + 3, y + 8, 'w');
    l.put(x + 3, y + 9, 'w');
    l.put(x + 6, y + 12, 'w');
  });
}

/** An ingredient pack: flat brown tray with compartments, top left at (x, y), 24 × 14. */
function pack(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x, y, 24, 14, 'n');
    l.rect(x, y + 11, 24, 3, 'N');
    l.rect(x + 2, y + 2, 12, 8, 'y');
    l.rect(x + 16, y + 2, 6, 3, 'g');
    l.rect(x + 16, y + 7, 6, 3, 'G');
    l.rect(x + 4, y + 4, 2, 2, 'Y');
    l.rect(x + 9, y + 6, 2, 2, 'Y');
  });
}

const sprites: Sprites = {
  /** The machine: steel box with a display and a drawer, small keg next to it. */
  brewer: (kit) => {
    const k = kit(52, 40);
    k.layer((l) => {
      l.rect(3, 6, 30, 30, 'm');
      l.rect(28, 6, 5, 30, 'M');
      l.rect(3, 33, 30, 3, 'M');
      l.rect(6, 9, 20, 7, 'D');
      l.rect(6, 19, 20, 12, 'd');
      l.rect(13, 24, 6, 2, 'M');
    });
    k.rect(8, 11, 8, 1, 'c');
    k.rect(8, 13, 5, 1, 'g');
    k.put(23, 12, 'y');
    k.layer((l) => {
      l.rect(37, 14, 12, 22, 'M');
      l.rect(46, 14, 3, 22, 'd');
      l.rect(37, 18, 12, 1, 'd');
      l.rect(37, 31, 12, 1, 'd');
      l.rect(41, 10, 4, 4, 'D');
    });
    k.layer((l) => l.rect(33, 21, 4, 2, 'r'));
    return k.g;
  },

  pack: (kit) => {
    const k = kit(30, 20);
    pack(k, 3, 3);
    return k.g;
  },

  glass: (kit) => {
    const k = kit(20, 26);
    beer(k, 4, 5);
    return k.g;
  },

  /** The problem: big pot boiling over, hose, thermometer. */
  chaos: (kit) => {
    const k = kit(56, 40);
    k.layer((l) => {
      l.rect(8, 14, 28, 20, 'm');
      l.rect(31, 14, 5, 20, 'M');
      l.rect(4, 17, 4, 3, 'd');
      l.rect(36, 17, 4, 3, 'd');
      l.rect(6, 12, 32, 3, 'M');
    });
    k.layer((l) => {
      l.disk(13, 10, 3, 'w');
      l.disk(20, 8, 4, 'w');
      l.disk(28, 10, 3, 'w');
      l.rect(9, 12, 3, 8, 'w');
      l.rect(30, 12, 3, 12, 'w');
    });
    k.layer((l) => {
      l.rect(46, 6, 3, 24, 'w');
      l.rect(47, 14, 1, 14, 'r');
      l.disk(47.5, 31, 3, 'r', 'R');
    });
    for (let i = 0; i < 14; i++)
      k.layer((l) => l.rect(38 + Math.round(Math.sin(i / 2) * 2) + 2, 22 + i, 2, 1, 'g'));
    for (const [x, y] of [
      [4, 34],
      [10, 36],
      [24, 36],
      [34, 35],
    ])
      k.rect(x, y, 3, 1, 'y');
    return k.g;
  },
};

export default sprites;
