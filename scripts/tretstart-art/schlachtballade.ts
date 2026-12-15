// Schlachtballade – a tactics role-playing game on a tile board. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** A small knight with sword and shield, top left (x, y), 12 × 18. */
function knight(k: Kit, x: number, y: number, cape: string, capeShade: string) {
  k.layer((l) => {
    l.rect(x + 1, y + 7, 10, 8, cape);
    l.rect(x + 8, y + 7, 3, 8, capeShade);
    l.rect(x + 3, y + 15, 2, 3, 'd');
    l.rect(x + 7, y + 15, 2, 3, 'd');
    l.rect(x + 2, y, 8, 7, 'm');
    l.rect(x + 8, y, 2, 7, 'M');
    l.rect(x + 3, y + 3, 5, 1, 'k');
  });
}

const sprites: Sprites = {
  /** The game: a stepped tile board with two knights facing each other. */
  board: (kit) => {
    const k = kit(56, 44);
    k.layer((l) => {
      l.rect(2, 30, 52, 10, 'n');
      l.rect(2, 38, 52, 2, 'N');
      for (let i = 0; i < 6; i++) l.rect(2 + i * 9, 30, 8, 3, i % 2 ? 'g' : 'G');
    });
    k.layer((l) => {
      l.rect(30, 22, 24, 8, 'm');
      l.rect(30, 28, 24, 2, 'M');
      for (let i = 0; i < 3; i++) l.rect(30 + i * 8, 22, 7, 2, i % 2 ? 'g' : 'G');
    });
    knight(k, 8, 12, 'b', 'B');
    k.layer((l) => {
      l.rect(21, 12, 2, 12, 'w');
      l.rect(19, 21, 6, 2, 'y');
    });
    knight(k, 38, 4, 'r', 'R');
    k.layer((l) => {
      l.rect(32, 10, 6, 8, 'y');
      l.rect(36, 10, 2, 8, 'Y');
    });
    return k.g;
  },

  /** A knight close up: the hero of the story. */
  knight: (kit) => {
    const k = kit(30, 40);
    k.layer((l) => {
      l.rect(5, 14, 20, 16, 'b');
      l.rect(20, 14, 5, 16, 'B');
      l.rect(8, 30, 4, 7, 'd');
      l.rect(18, 30, 4, 7, 'd');
      l.rect(8, 2, 14, 13, 'm');
      l.rect(18, 2, 4, 13, 'M');
      l.rect(14, 0, 2, 3, 'r');
    });
    k.rect(10, 7, 10, 2, 'k');
    k.layer((l) => {
      l.rect(1, 16, 9, 12, 'y');
      l.rect(7, 16, 3, 12, 'Y');
      l.rect(4, 20, 3, 4, 'r');
    });
    return k.g;
  },

  /** A rolled scroll with lines of a ballad. */
  scroll: (kit) => {
    const k = kit(40, 36);
    k.layer((l) => {
      l.rect(6, 6, 28, 24, 'y');
      l.rect(30, 6, 4, 24, 'Y');
    });
    k.layer((l) => {
      l.rect(3, 3, 34, 4, 'n');
      l.rect(3, 29, 34, 4, 'n');
      l.rect(3, 5, 34, 2, 'N');
      l.rect(3, 31, 34, 2, 'N');
    });
    for (const [y, w] of [
      [10, 18],
      [14, 20],
      [18, 14],
      [22, 19],
    ])
      k.rect(10, y, w, 1, 'N');
    return k.g;
  },

  /** The reveal: an abandoned board – a fallen banner, a lonely helmet. */
  ruin: (kit) => {
    const k = kit(52, 40);
    k.layer((l) => {
      l.rect(2, 28, 48, 9, 'M');
      l.rect(2, 35, 48, 2, 'd');
      for (let i = 0; i < 6; i++) l.rect(2 + i * 8, 28, 7, 2, 'm');
    });
    k.layer((l) => {
      for (let i = 0; i < 20; i++) l.rect(6 + i, 26 - Math.floor(i / 2), 2, 2, 'n');
      l.rect(22, 6, 14, 9, 'r');
      l.rect(22, 13, 14, 2, 'R');
    });
    k.layer((l) => {
      l.rect(37, 20, 9, 8, 'm');
      l.rect(43, 20, 3, 8, 'M');
      l.rect(38, 23, 6, 1, 'k');
    });
    return k.g;
  },
};

export default sprites;
