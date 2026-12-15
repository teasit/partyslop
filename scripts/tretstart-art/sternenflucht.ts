// Sternenflucht – a spaceship captain roguelike by a two-person studio. Palette: scripts/game-icons.ts.
import type { Sprites } from '../tretstart-art.ts';

const sprites: Sprites = {
  /** The ship from above: hull with rooms, engines, shield bubble. */
  ship: (kit) => {
    const k = kit(56, 38);
    k.layer((l) => {
      for (let y = 4; y < 34; y++) {
        const d = Math.abs(y - 19);
        const w = 48 - Math.floor((d * d) / 6);
        l.rect(4, y, Math.max(0, w), 1, d > 12 ? 'M' : 'm');
      }
      l.rect(4, 14, 4, 10, 'o');
      l.rect(4, 14, 2, 10, 'y');
    });
    k.layer((l) => {
      l.rect(12, 12, 8, 6, 'r');
      l.rect(12, 20, 8, 6, 'g');
      l.rect(22, 12, 8, 6, 'b');
      l.rect(22, 20, 8, 6, 'y');
      l.rect(32, 15, 8, 8, 'c');
      l.rect(42, 17, 5, 4, 'u');
    });
    k.put(15, 14, 's');
    k.put(25, 22, 's');
    k.put(35, 18, 's');
    return k.g;
  },

  /** A star map: systems connected by jump lines, danger closing in from the left. */
  starmap: (kit) => {
    const k = kit(52, 38);
    k.layer((l) => {
      l.rect(2, 2, 48, 34, 'D');
      l.rect(2, 2, 10, 34, 'r');
      l.rect(10, 2, 2, 34, 'R');
    });
    const nodes = [
      [16, 10],
      [20, 26],
      [30, 16],
      [36, 30],
      [44, 10],
    ];
    for (const [a, b] of [
      [0, 2],
      [1, 2],
      [2, 3],
      [2, 4],
    ]) {
      const [x1, y1] = nodes[a];
      const [x2, y2] = nodes[b];
      for (let t = 0; t <= 1; t += 0.05)
        k.put(Math.round(x1 + (x2 - x1) * t), Math.round(y1 + (y2 - y1) * t), 'm');
    }
    for (const [x, y] of nodes) k.layer((l) => l.disk(x, y, 2.2, 'y', 'Y'));
    k.layer((l) => l.disk(44, 10, 2.6, 'g', 'G'));
    return k.g;
  },

  /** The reveal: a gold medal on a ribbon. */
  medal: (kit) => {
    const k = kit(36, 46);
    k.layer((l) => {
      for (let i = 0; i < 16; i++) {
        l.rect(6 + Math.floor(i / 2), i, 6, 1, 'b');
        l.rect(24 - Math.floor(i / 2), i, 6, 1, 'r');
      }
    });
    k.layer((l) => l.disk(18, 29, 12, 'y', 'Y'));
    k.layer((l) => l.disk(18, 29, 7, 'Y'));
    k.paste(
      15,
      26,
      ['...w...', '..www..', 'wwwwwww', '.wwwww.', '.w...w.'].map((r) => r.slice(0, 7)),
    );
    return k.g;
  },
};

export default sprites;
