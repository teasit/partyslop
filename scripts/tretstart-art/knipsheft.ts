// Knipsheft – a monthly photo booklet printed from phone photos. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** A little photo: sky, sun, hill. Top left at (x, y), 9 × 7. */
function photo(k: Kit, x: number, y: number, sky: string, hill: string) {
  k.rect(x, y, 9, 7, sky);
  k.rect(x, y + 5, 9, 2, hill);
  k.rect(x + 2, y + 4, 4, 1, hill);
  k.put(x + 6, y + 1, 'y');
  k.put(x + 7, y + 1, 'y');
  k.put(x + 6, y + 2, 'y');
  k.put(x + 7, y + 2, 'y');
}

const sprites: Sprites = {
  /** The booklet: open, with a groove along the spine and photos on both pages. */
  heft: (kit) => {
    const k = kit(48, 36);
    k.layer((l) => {
      l.rect(3, 5, 42, 27, 'p');
      l.rect(3, 30, 42, 2, 'P');
    });
    k.layer((l) => {
      l.rect(5, 4, 19, 25, 'w');
      l.rect(24, 4, 19, 25, 'w');
      l.rect(22, 4, 2, 25, 'm');
      l.rect(24, 4, 1, 25, 'M');
    });
    photo(k, 8, 7, 'c', 'g');
    photo(k, 8, 17, 'l', 'o');
    photo(k, 29, 7, 'y', 'r');
    photo(k, 29, 17, 'c', 'u');
    k.rect(8, 26, 9, 1, 'm');
    k.rect(29, 26, 9, 1, 'm');
    return k.g;
  },

  /** A phone full of photos. */
  handy: (kit) => {
    const k = kit(28, 44);
    k.layer((l) => {
      l.rect(3, 2, 22, 40, 'D');
      l.rect(5, 6, 18, 30, 'd');
      l.rect(12, 4, 4, 1, 'M');
      l.disk(14, 38.5, 1.6, 'M');
    });
    const tiles = ['c', 'g', 'y', 'p', 'o', 'l', 'u', 'r', 'c', 'y', 'g', 'p'];
    tiles.forEach((t, i) => {
      const x = 6 + (i % 3) * 6;
      const y = 7 + Math.floor(i / 3) * 7;
      k.rect(x, y, 5, 6, t);
      k.put(x + 3, y + 1, 'w');
    });
    return k.g;
  },
};

export default sprites;
