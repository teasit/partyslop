// Faltgruß – pop-up greeting cards cut from paper. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** A paper flower with a stem, centre of the bloom at (cx, cy). */
function flower(k: Kit, cx: number, cy: number) {
  k.layer((l) => {
    l.rect(cx - 1, cy + 3, 2, 14, 'g');
    l.rect(cx + 1, cy + 9, 5, 2, 'g');
    l.rect(cx - 6, cy + 12, 5, 2, 'g');
  });
  k.layer((l) => {
    for (const [dx, dy] of [
      [0, -5],
      [5, -1],
      [3, 5],
      [-3, 5],
      [-5, -1],
    ])
      l.disk(cx + dx, cy + dy, 3.5, 'p', 'P');
    l.disk(cx, cy, 2.5, 'y', 'Y');
  });
}

const sprites: Sprites = {
  /** An opened card in a V, a paper flower popping up from the fold. */
  card: (kit) => {
    const k = kit(50, 42);
    k.layer((l) => {
      for (let i = 0; i < 4; i++) {
        l.rect(3 + i, 18 - i, 21 - i, 22, 'w');
        l.rect(26, 18 - i, 21 - i, 22, 'm');
      }
      l.rect(24, 14, 2, 26, 'M');
    });
    k.rect(8, 30, 11, 1, 'M');
    k.rect(8, 33, 8, 1, 'M');
    flower(k, 25, 9);
    k.paste(5, 3, ['.^.', '^.^', '.^.']);
    k.paste(41, 8, ['.*.', '*.*', '.*.']);
    return k.g;
  },

  /** A plain, flat card: boring. */
  flat: (kit) => {
    const k = kit(36, 30);
    k.layer((l) => {
      l.rect(4, 4, 28, 22, 'w');
      l.rect(28, 4, 4, 22, 'm');
    });
    k.rect(8, 9, 16, 2, 'M');
    k.rect(8, 14, 12, 2, 'M');
    k.rect(8, 19, 14, 2, 'M');
    return k.g;
  },

  /** The paper flower on its own. */
  flower: (kit) => {
    const k = kit(24, 34);
    flower(k, 12, 10);
    return k.g;
  },
};

export default sprites;
