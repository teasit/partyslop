// Wechselblick – glasses whose lenses snap into many frames. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** Glasses seen from the front, 44 × 18, frame colour `c` with shade `s`. */
function glasses(k: Kit, x: number, y: number, c: string, s: string) {
  k.layer((l) => {
    l.rect(x, y + 4, 4, 4, s);
    l.rect(x + 40, y + 4, 4, 4, s);
    l.disk(x + 12, y + 9, 9, c, s);
    l.disk(x + 32, y + 9, 9, c, s);
    l.rect(x + 20, y + 6, 4, 3, c);
    l.disk(x + 12, y + 9, 6, 'l', 'c');
    l.disk(x + 32, y + 9, 6, 'l', 'c');
  });
  for (const dx of [9, 29]) {
    k.rect(x + dx, y + 5, 3, 1, 'w');
    k.rect(x + dx - 1, y + 6, 1, 2, 'w');
  }
}

const sprites: Sprites = {
  glasses: (kit) => {
    const k = kit(50, 26);
    glasses(k, 3, 4, 'p', 'P');
    return k.g;
  },
  /** One loose lens with its click-in ring. */
  lens: (kit) => {
    const k = kit(32, 32);
    k.layer((l) => {
      l.rect(13, 1, 6, 4, 'O');
      l.disk(16, 17, 13, 'o', 'O');
      l.disk(16, 17, 10, 'l', 'c');
    });
    k.rect(11, 10, 5, 2, 'w');
    k.rect(9, 12, 2, 4, 'w');
    return k.g;
  },
  /** Three frames in different colours. */
  swap: (kit) => {
    const k = kit(50, 64);
    glasses(k, 3, 2, 'p', 'P');
    glasses(k, 3, 23, 'g', 'G');
    glasses(k, 3, 44, 'y', 'Y');
    return k.g;
  },
  /** An old grey pair, mended with tape. */
  boring: (kit) => {
    const k = kit(50, 26);
    glasses(k, 3, 4, 'M', 'd');
    k.layer((l) => {
      l.rect(22, 8, 6, 7, 'w');
      l.rect(22, 13, 6, 2, 'm');
    });
    return k.g;
  },
};
export default sprites;
