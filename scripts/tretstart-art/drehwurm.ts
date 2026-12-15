// Drehwurm – an app that makes the phone spin itself for a panorama. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** Hills, sky and sun as one strip. */
function scenery(k: Kit, x: number, y: number, w: number, h: number) {
  k.rect(x, y, w, h, 'l');
  for (let i = 0; i < w; i++) {
    const hill = Math.round(h * 0.35 + Math.sin(i / 4) * h * 0.14);
    k.rect(x + i, y + h - hill, 1, hill, i % 16 < 8 ? 'g' : 'G');
  }
  k.disk(x + w * 0.7, y + h * 0.28, Math.max(1.5, h * 0.14), 'y');
}

const sprites: Sprites = {
  /** The phone standing on its edge, with spin arrows around it. */
  kreisel: (kit) => {
    const k = kit(44, 46);
    k.layer((l) => {
      l.disk(22, 37, 6, 'm');
      l.rect(8, 35, 28, 5, 'm');
      l.rect(8, 39, 28, 1, 'M');
    });
    k.layer((l) => l.rect(14, 4, 17, 32, 'D'));
    scenery(k, 16, 8, 13, 23);
    k.rect(20, 6, 5, 1, 'M');
    k.layer((l) => {
      l.rect(5, 18, 3, 12, 'o');
      l.rect(5, 28, 7, 3, 'o');
      l.rect(2, 18, 9, 1, 'o');
      l.rect(3, 17, 7, 1, 'o');
      l.rect(4, 16, 5, 1, 'o');
      l.rect(5, 15, 3, 1, 'o');
    });
    k.layer((l) => {
      l.rect(36, 14, 3, 12, 'o');
      l.rect(33, 13, 6, 3, 'o');
      l.rect(33, 26, 9, 1, 'o');
      l.rect(34, 27, 7, 1, 'o');
      l.rect(35, 28, 5, 1, 'o');
      l.rect(36, 29, 3, 1, 'o');
    });
    return k.g;
  },

  /** The finished panorama: a wide framed picture. */
  panorama: (kit) => {
    const k = kit(60, 28);
    k.layer((l) => l.rect(3, 4, 54, 20, 'w'));
    scenery(k, 5, 6, 50, 16);
    return k.g;
  },

  /** The problem: a panorama in three pieces that don't line up. */
  knick: (kit) => {
    const k = kit(60, 34);
    for (const [x, y] of [
      [3, 9],
      [22, 3],
      [41, 12],
    ]) {
      k.layer((l) => l.rect(x, y, 16, 18, 'w'));
      scenery(k, x + 1, y + 1, 14, 16);
    }
    return k.g;
  },
};

export default sprites;
