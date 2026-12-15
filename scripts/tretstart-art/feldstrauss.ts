// Feldstrauß – bouquets shipped straight from the flower farm. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** A flower head, centre (cx, cy). */
function bloom(k: Kit, cx: number, cy: number, r: number, ch: string, shade: string) {
  k.layer((l) => {
    l.disk(cx, cy, r, ch, shade);
    l.disk(cx, cy, Math.max(1, r / 2.5), 'y');
  });
}

const sprites: Sprites = {
  /** The bouquet, wrapped in paper. */
  strauss: (kit) => {
    const k = kit(40, 46);
    k.layer((l) => {
      l.rect(18, 26, 2, 14, 'G');
      l.rect(14, 24, 2, 10, 'G');
      l.rect(23, 24, 2, 10, 'G');
    });
    k.layer((l) => {
      for (let j = 0; j < 18; j++) {
        const w = Math.max(4, 26 - j * 1.3);
        l.rect(Math.round(20 - w / 2), 24 + j, Math.round(w), 1, j % 6 < 3 ? 'n' : 'N');
      }
    });
    k.layer((l) => l.rect(15, 33, 10, 2, 'p'));
    bloom(k, 12, 15, 6, 'p', 'P');
    bloom(k, 27, 14, 6, 'r', 'R');
    bloom(k, 20, 8, 5.5, 'o', 'O');
    bloom(k, 20, 19, 5, 'u', 'U');
    return k.g;
  },

  /** The farm: rows of flowers under a sun, a barn. */
  feld: (kit) => {
    const k = kit(56, 38);
    k.layer((l) => l.disk(47, 8, 5, 'y', 'Y'));
    k.layer((l) => {
      l.rect(4, 12, 15, 12, 'r');
      l.rect(4, 12, 15, 3, 'R');
      l.rect(9, 17, 5, 7, 'N');
    });
    k.layer((l) => {
      l.rect(2, 24, 52, 11, 'g');
      l.rect(2, 33, 52, 2, 'G');
    });
    const cols = ['p', 'o', 'u', 'r'];
    for (let row = 0; row < 3; row++)
      for (let i = 0; i < 8; i++) {
        const x = 5 + i * 6 + (row % 2) * 3;
        const y = 25 + row * 3;
        k.put(x, y, cols[(i + row) % 4]);
        k.put(x + 1, y, cols[(i + row) % 4]);
        k.put(x, y + 1, 'G');
      }
    return k.g;
  },
};

export default sprites;
