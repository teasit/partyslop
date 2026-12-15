// Blitzputzer – a mouthpiece toothbrush that promises clean teeth in ten seconds. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** Toothpaste capsule, top left at (x, y), 10 × 16. */
function capsule(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x, y + 3, 10, 13, 'c');
    l.rect(x + 7, y + 3, 3, 13, 'C');
    l.rect(x + 2, y, 6, 3, 'w');
    l.rect(x + 2, y + 7, 5, 4, 'w');
  });
}

const sprites: Sprites = {
  /** The brush: a U-shaped soft mouthpiece on a round handle. */
  brush: (kit) => {
    const k = kit(48, 40);
    k.layer((l) => {
      l.disk(17, 20, 15, 'c', 'C');
      l.disk(17, 20, 9, '.');
      l.rect(0, 0, 10, 40, '.');
    });
    // open the U to the left
    for (let y = 0; y < 40; y++) for (let x = 0; x < 9; x++) k.put(x, y, '.');
    for (const [x, y] of [
      [14, 8],
      [20, 9],
      [25, 13],
      [27, 19],
      [25, 26],
      [20, 30],
      [14, 31],
    ])
      k.put(x, y, 'w');
    k.layer((l) => {
      l.disk(38, 20, 8, 'w', 'm');
      l.disk(38, 20, 3, 'c', 'C');
    });
    return k.g;
  },

  capsule: (kit) => {
    const k = kit(16, 22);
    capsule(k, 3, 3);
    return k.g;
  },

  /** The problem: an ordinary toothbrush. */
  oldbrush: (kit) => {
    const k = kit(52, 24);
    k.layer((l) => {
      l.rect(3, 12, 46, 5, 'p');
      l.rect(3, 15, 46, 2, 'P');
      l.rect(4, 6, 12, 6, 'w');
      for (let x = 5; x < 16; x += 3) l.rect(x, 6, 1, 6, 'm');
    });
    return k.g;
  },

  /** A stopwatch showing 10. */
  timer: (kit) => {
    const k = kit(34, 40);
    k.layer((l) => {
      l.rect(14, 2, 6, 4, 'M');
      l.disk(17, 22, 13, 'y', 'Y');
      l.disk(17, 22, 10, 'w', 'm');
    });
    k.paste(10, 18, ['.k..kkk', 'kk..k.k', '.k..k.k', '.k..k.k', '.k..kkk']);
    return k.g;
  },

  /** A happy mouth full of clean teeth. */
  smile: (kit) => {
    const k = kit(40, 28);
    k.layer((l) => {
      l.disk(20, 8, 16, 'r', 'R');
      l.rect(0, 0, 40, 9, '.');
    });
    for (let y = 0; y < 9; y++) for (let x = 0; x < 40; x++) k.put(x, y, '.');
    k.layer((l) => {
      l.rect(8, 9, 24, 6, 'w');
      for (let x = 13; x < 30; x += 5) l.rect(x, 9, 1, 6, 'm');
    });
    k.put(34, 4, '*');
    k.put(36, 6, '*');
    k.put(35, 5, '*');
    return k.g;
  },
};

export default sprites;
