// Abendbote – parcels delivered in the evening, when you are home. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';
import { person } from './_parts.ts';

/** A parcel, top left at (x, y), w × h. */
function parcel(k: Kit, x: number, y: number, w: number, h: number) {
  k.layer((l) => {
    l.rect(x, y, w, h, 'n');
    l.rect(x + w - 2, y, 2, h, 'N');
    l.rect(x + Math.floor(w / 2) - 1, y, 2, h, 'y');
  });
}

const sprites: Sprites = {
  /** The courier with a parcel under a moon, in front of a lit door. */
  bote: (kit) => {
    const k = kit(52, 42);
    k.layer((l) => l.disk(9, 9, 6, 'y', 'Y'));
    k.disk(12, 7, 5, '.');
    k.put(22, 5, 'w');
    k.put(17, 14, 'w');
    k.layer((l) => {
      l.rect(30, 6, 18, 32, 'd');
      l.rect(33, 10, 12, 28, 'y');
      l.rect(42, 10, 3, 28, 'Y');
    });
    k.put(35, 24, 'k');
    person(k, 12, 19, 'c', 'C');
    parcel(k, 21, 27, 9, 8);
    k.layer((l) => l.rect(3, 38, 46, 2, 'D'));
    return k.g;
  },

  /** The problem: a "sorry we missed you" slip stuck on a closed door. */
  zettel: (kit) => {
    const k = kit(40, 46);
    k.layer((l) => {
      l.rect(5, 3, 30, 40, 'N');
      l.rect(8, 6, 24, 16, 'n');
      l.rect(8, 25, 24, 15, 'n');
    });
    k.layer((l) => l.disk(30, 24, 1.8, 'y', 'Y'));
    k.layer((l) => {
      l.rect(11, 12, 17, 15, 'y');
      l.rect(11, 25, 17, 2, 'Y');
    });
    k.rect(13, 14, 13, 2, 'r');
    k.rect(13, 18, 13, 1, 'k');
    k.rect(13, 21, 9, 1, 'k');
    return k.g;
  },

  /** The app: pick an evening time slot. */
  handy: (kit) => {
    const k = kit(30, 44);
    k.layer((l) => {
      l.rect(4, 2, 22, 40, 'D');
      l.rect(6, 6, 18, 30, 'w');
      l.rect(13, 4, 4, 1, 'M');
      l.disk(15, 38.5, 1.6, 'M');
    });
    k.layer((l) => l.disk(15, 14, 5, 'l', 'c'));
    k.rect(15, 11, 1, 4, 'k');
    k.rect(15, 14, 3, 1, 'k');
    k.rect(8, 22, 14, 3, 'm');
    k.rect(8, 26, 14, 3, 'g');
    k.rect(8, 30, 14, 3, 'm');
    k.paste(17, 26, ['...w', 'w.w.', '.w..']);
    return k.g;
  },
};

export default sprites;
