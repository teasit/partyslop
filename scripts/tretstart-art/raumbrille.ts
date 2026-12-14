// Raumbrille – a virtual-reality headset for gamers. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** Headset seen from the front, top left at (x, y), 40 × 22: strap, black visor, two lenses. */
function headset(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x, y + 6, 4, 8, 'm');
    l.rect(x + 36, y + 6, 4, 8, 'm');
  });
  k.layer((l) => {
    l.rect(x + 3, y + 1, 34, 20, 'D');
    l.rect(x + 5, y, 30, 1, 'D');
    l.rect(x + 3, y + 18, 34, 3, 'd');
    l.rect(x + 5, y + 3, 30, 2, 'd');
  });
  k.layer((l) => {
    l.disk(x + 13, y + 11, 4.5, 'b', 'B');
    l.disk(x + 27, y + 11, 4.5, 'b', 'B');
  });
  k.rect(x + 11, y + 8, 2, 2, 'l');
  k.rect(x + 25, y + 8, 2, 2, 'l');
  k.rect(x + 18, y + 16, 4, 2, 'D');
}

const sprites: Sprites = {
  /** The headset (title slide). */
  brille: (kit) => {
    const k = kit(46, 28);
    headset(k, 3, 3);
    return k.g;
  },

  /** A head wearing the headset, with arrows: it follows every turn. */
  kopf: (kit) => {
    const k = kit(48, 40);
    k.layer((l) => {
      l.rect(17, 30, 14, 8, 'b');
      l.rect(27, 30, 4, 8, 'B');
    });
    k.layer((l) => {
      l.disk(24, 19, 11, 's', 'S');
      l.rect(14, 7, 20, 6, 'N');
      l.rect(13, 9, 3, 6, 'N');
    });
    k.layer((l) => {
      l.rect(10, 15, 28, 10, 'D');
      l.rect(10, 15, 28, 2, 'd');
      l.rect(12, 19, 24, 1, 'd');
    });
    k.paste(1, 14, ['..y', '.yy', 'yyy', '.yy', '..y']);
    k.paste(44, 14, ['y..', 'yy.', 'yyy', 'yy.', 'y..']);
    k.rect(4, 16, 4, 1, 'y');
    k.rect(40, 16, 4, 1, 'y');
    return k.g;
  },

  /** The game world: sky, sun, hills and a castle. */
  welt: (kit) => {
    const k = kit(48, 36);
    k.layer((l) => {
      l.rect(2, 2, 44, 32, 'l');
      l.disk(37, 10, 4, 'y', 'Y');
      l.disk(12, 34, 14, 'g', 'G');
      l.disk(36, 38, 16, 'g', 'G');
    });
    k.layer((l) => {
      l.rect(16, 12, 12, 14, 'm');
      l.rect(25, 12, 3, 14, 'M');
      for (const x of [16, 20, 24]) l.rect(x, 9, 2, 3, 'm');
      l.rect(20, 19, 4, 7, 'd');
      l.rect(17, 3, 1, 6, 'D');
      l.rect(18, 3, 4, 3, 'r');
    });
    return k.g;
  },
};

export default sprites;
