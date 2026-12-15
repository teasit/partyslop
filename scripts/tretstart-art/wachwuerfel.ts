// Wachwürfel – a wire-free home camera that runs two years on two AA cells. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** The camera: a small rounded cube with a lens, top left at (x, y), 22 × 22. */
function cam(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x, y + 1, 22, 20, 'w');
    l.rect(x + 1, y, 20, 22, 'w');
    l.rect(x + 18, y + 1, 4, 20, 'm');
    l.rect(x + 1, y + 19, 20, 3, 'm');
    l.disk(x + 10, y + 10, 6, 'D');
    l.disk(x + 10, y + 10, 3.5, 'b', 'B');
    l.put(x + 8, y + 8, 'w');
    l.put(x + 18, y + 3, 'c');
  });
}

/** An AA battery standing upright, top left at (x, y), 8 × 20. */
function cell(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x + 3, y, 2, 2, 'M');
    l.rect(x, y + 2, 8, 18, 'g');
    l.rect(x + 6, y + 2, 2, 18, 'G');
    l.rect(x, y + 2, 8, 4, 'y');
    l.rect(x + 6, y + 2, 2, 4, 'Y');
  });
}

const sprites: Sprites = {
  cam: (kit) => {
    const k = kit(30, 30);
    cam(k, 4, 4);
    return k.g;
  },

  /** Two AA cells. */
  battery: (kit) => {
    const k = kit(26, 26);
    cell(k, 3, 3);
    cell(k, 15, 3);
    return k.g;
  },

  /** The problem: an old camera on a long tangled cable to a wall socket. */
  cable: (kit) => {
    const k = kit(60, 40);
    k.layer((l) => {
      l.rect(46, 8, 11, 14, 'w');
      l.rect(54, 8, 3, 14, 'm');
      l.put(49, 13, 'k');
      l.put(53, 13, 'k');
      l.rect(50, 17, 3, 1, 'k');
    });
    k.layer((l) => {
      l.rect(3, 6, 16, 10, 'd');
      l.rect(3, 13, 16, 3, 'D');
      l.disk(8, 11, 3, 'b', 'B');
      l.rect(9, 16, 3, 4, 'M');
    });
    k.layer((l) => {
      for (let i = 0; i < 40; i++) {
        const x = 10 + i;
        const y = 28 + Math.round(Math.sin(i / 3) * 5);
        l.rect(x, y, 2, 2, 'r');
      }
      l.rect(10, 20, 2, 9, 'r');
      l.rect(50, 21, 2, 8, 'r');
    });
    return k.g;
  },

  /** A phone showing the room. */
  alert: (kit) => {
    const k = kit(26, 40);
    k.layer((l) => {
      l.rect(4, 2, 18, 36, 'D');
      l.rect(6, 5, 14, 27, 'l');
      l.disk(13, 35, 1.4, 'M');
    });
    k.rect(6, 24, 14, 8, 'n');
    k.rect(8, 16, 8, 8, 'p');
    k.rect(8, 22, 8, 2, 'P');
    k.rect(16, 9, 3, 5, 'y');
    k.layer((l) => l.disk(18, 7, 2.5, 'r'));
    return k.g;
  },
};

export default sprites;
