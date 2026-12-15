// Tuchfein – pocket squares, bow ties and ties for men. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** A bow tie, centre (cx, cy), half width 13. */
function bow(k: Kit, cx: number, cy: number, c: string, shade: string) {
  k.layer((l) => {
    for (let i = 0; i < 12; i++) {
      const h = 4 + Math.floor(i * 0.9);
      l.rect(cx - 2 - i - 1, cy - h / 2, 1, h, c);
      l.rect(cx + 2 + i, cy - h / 2, 1, h, i > 7 ? shade : c);
    }
    l.rect(cx - 2, cy - 3, 4, 6, shade);
  });
}

const sprites: Sprites = {
  bowtie: (kit) => {
    const k = kit(36, 24);
    bow(k, 18, 12, 'r', 'R');
    for (const [x, y] of [
      [9, 10],
      [11, 14],
      [25, 10],
      [27, 13],
    ])
      k.put(x, y, 'w');
    return k.g;
  },

  /** A dark jacket with a pocket square and a bow tie. */
  jacket: (kit) => {
    const k = kit(48, 46);
    k.layer((l) => {
      l.rect(5, 6, 38, 37, 'd');
      l.rect(37, 6, 6, 37, 'D');
      for (let i = 0; i < 20; i++)
        l.rect(19 + Math.floor(i / 4), 6 + i, 10 - 2 * Math.floor(i / 4), 1, 'w');
      l.rect(23, 26, 2, 17, 'D');
    });
    k.layer((l) => {
      l.rect(30, 22, 8, 2, 'D');
      l.rect(31, 17, 2, 5, 'p');
      l.rect(33, 15, 2, 7, 'p');
      l.rect(35, 18, 2, 4, 'P');
    });
    bow(k, 24, 9, 'p', 'P');
    return k.g;
  },

  /** A striped tie. */
  tie: (kit) => {
    const k = kit(22, 46);
    k.layer((l) => {
      l.rect(7, 3, 8, 6, 'B');
      for (let j = 0; j < 28; j++) {
        const w = 6 + Math.floor(j / 6);
        l.rect(11 - w / 2, 9 + j, w, 1, Math.floor(j / 4) % 2 ? 'c' : 'b');
      }
      for (let j = 0; j < 5; j++) l.rect(6 + j, 37 + j, 10 - 2 * j, 1, 'b');
    });
    return k.g;
  },

  /** The problem: a plain grey suit with nothing on it. */
  plain: (kit) => {
    const k = kit(48, 46);
    k.layer((l) => {
      l.rect(5, 6, 38, 37, 'm');
      l.rect(37, 6, 6, 37, 'M');
      for (let i = 0; i < 20; i++)
        l.rect(19 + Math.floor(i / 4), 6 + i, 10 - 2 * Math.floor(i / 4), 1, 'w');
      l.rect(23, 26, 2, 17, 'M');
      l.rect(30, 22, 8, 2, 'M');
    });
    return k.g;
  },
};

export default sprites;
