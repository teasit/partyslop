// Klickmodul – a modular camera trigger that fires on sound, light or motion. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** A camera body with a lens, top left at (x, y), 36 × 26. */
function camera(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x + 4, y, 12, 5, 'd');
    l.rect(x, y + 4, 36, 22, 'd');
    l.rect(x, y + 22, 36, 4, 'D');
    l.rect(x + 27, y + 1, 6, 3, 'M');
  });
  k.layer((l) => {
    l.disk(x + 18, y + 15, 8, 'M');
    l.disk(x + 18, y + 15, 5.5, 'D');
    l.disk(x + 18, y + 15, 3.5, 'b', 'B');
  });
  k.put(x + 16, y + 13, 'w');
  k.put(x + 17, y + 13, 'w');
}

/** Stacked trigger modules: base with a button, sensor on top, cable to the side. */
function trigger(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x, y + 14, 24, 16, 'r');
    l.rect(x, y + 26, 24, 4, 'R');
    l.rect(x + 20, y + 14, 4, 16, 'R');
    l.rect(x + 4, y + 18, 9, 5, 'd');
    l.rect(x + 5, y + 19, 7, 3, 'g');
  });
  k.layer((l) => {
    l.rect(x + 2, y + 4, 20, 10, 'w');
    l.rect(x + 18, y + 4, 4, 10, 'm');
    l.disk(x + 10, y + 9, 3, 'y', 'Y');
  });
  k.layer((l) => l.disk(x + 16, y + 22, 2.2, 'o', 'O'));
  k.paste(x + 6, y, ['.w...w.', '..w.w..', '.......']);
}

const sprites: Sprites = {
  trigger: (kit) => {
    const k = kit(40, 38);
    trigger(k, 4, 4);
    k.layer((l) => {
      for (let i = 0; i < 9; i++) l.rect(28 + i, 26 + Math.round(Math.sin(i / 1.5) * 2), 1, 2, 'd');
    });
    return k.g;
  },

  camera: (kit) => {
    const k = kit(42, 32);
    camera(k, 3, 3);
    return k.g;
  },

  /** The problem: a falling water drop that splashes in a blink. */
  drop: (kit) => {
    const k = kit(44, 44);
    k.layer((l) => {
      l.disk(22, 14, 6, 'c', 'C');
      for (let j = 0; j < 7; j++)
        l.rect(22 - Math.floor(j * 0.8), 2 + j, 1 + 2 * Math.floor(j * 0.8), 1, 'c');
    });
    k.rect(19, 11, 2, 2, 'w');
    k.layer((l) => {
      l.rect(4, 36, 36, 4, 'b');
      l.rect(4, 38, 36, 2, 'B');
      l.rect(20, 30, 4, 6, 'c');
      l.rect(15, 32, 2, 4, 'c');
      l.rect(27, 32, 2, 4, 'c');
    });
    k.put(12, 29, 'c');
    k.put(31, 28, 'c');
    k.put(21, 26, 'c');
    k.put(22, 26, 'c');
    return k.g;
  },

  /** The reveal: an open, empty parcel – the device never came. */
  empty: (kit) => {
    const k = kit(48, 40);
    k.layer((l) => {
      l.rect(3, 4, 14, 8, 'n');
      l.rect(31, 4, 14, 8, 'n');
      l.rect(41, 4, 4, 8, 'N');
    });
    k.layer((l) => {
      l.rect(6, 12, 36, 24, 'n');
      l.rect(36, 12, 6, 24, 'N');
      l.rect(9, 12, 30, 5, 'D');
    });
    k.paste(20, 22, [
      '..www...',
      '.w...w..',
      '.....w..',
      '....w...',
      '...w....',
      '........',
      '...w....',
    ]);
    return k.g;
  },
};

export default sprites;
