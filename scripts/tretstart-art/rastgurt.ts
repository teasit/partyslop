// Rastgurt – a leather belt with a ratchet buckle and no holes. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** The ratchet buckle, top left at (x, y), 14 × 16. */
function buckle(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x, y, 14, 16, 'm');
    l.rect(x + 10, y, 4, 16, 'M');
    l.rect(x + 3, y + 3, 6, 10, 'w');
    l.rect(x + 7, y + 3, 2, 10, 'm');
  });
}

const sprites: Sprites = {
  /** The belt in a loop with the buckle in front; ratchet teeth on the back. */
  belt: (kit) => {
    const k = kit(46, 40);
    k.layer((l) => {
      l.disk(20, 20, 17, 'n', 'N');
      l.disk(20, 20, 11, '.');
    });
    k.layer((l) => {
      l.disk(20, 20, 9, 'n', 'N');
      l.disk(20, 20, 5, '.');
    });
    for (let y = 6; y < 16; y += 3) k.rect(31, y, 3, 1, 'N');
    buckle(k, 29, 18);
    return k.g;
  },

  /** An old belt: a row of worn holes. */
  holes: (kit) => {
    const k = kit(48, 22);
    k.layer((l) => {
      l.rect(3, 6, 42, 10, 'n');
      l.rect(3, 13, 42, 3, 'N');
      l.rect(45, 8, 1, 6, 'n');
    });
    for (const x of [14, 21, 28, 35]) k.disk(x, 10.5, 1.8, 'd');
    k.rect(26, 9, 5, 3, 'd');
    return k.g;
  },

  /** The buckle on its own. */
  buckle: (kit) => {
    const k = kit(26, 22);
    k.layer((l) => {
      l.rect(1, 6, 10, 9, 'n');
      l.rect(1, 13, 10, 2, 'N');
    });
    for (let x = 2; x < 10; x += 3) k.rect(x, 8, 1, 3, 'N');
    buckle(k, 10, 3);
    return k.g;
  },
};

export default sprites;
