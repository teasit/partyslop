// Kerkerbund – a huge cooperative campaign board game in one heavy box. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** A hero with a sword and shield, top left at (x, y), about 22 × 30. */
function hero(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x + 18, y, 2, 16, 'w');
    l.rect(x + 16, y + 15, 6, 2, 'n');
    l.rect(x + 18, y + 17, 2, 3, 'n');
  });
  k.layer((l) => {
    l.disk(x + 10, y + 6, 4, 's', 'S');
    l.rect(x + 6, y + 1, 8, 3, 'm');
    l.rect(x + 5, y + 11, 11, 11, 'r');
    l.rect(x + 13, y + 11, 3, 11, 'R');
    l.rect(x + 6, y + 22, 3, 8, 'D');
    l.rect(x + 12, y + 22, 3, 8, 'D');
  });
  k.layer((l) => {
    l.rect(x, y + 12, 7, 10, 'b');
    l.rect(x + 5, y + 12, 2, 10, 'B');
    l.rect(x + 2, y + 15, 3, 3, 'y');
  });
}

/** Ability card, top left at (x, y), 14 × 20. */
function card(k: Kit, x: number, y: number, top: string) {
  k.layer((l) => {
    l.rect(x, y, 14, 20, 'w');
    l.rect(x + 11, y, 3, 20, 'm');
    l.rect(x + 2, y + 2, 9, 6, top);
    l.rect(x + 2, y + 10, 8, 1, 'M');
    l.rect(x + 2, y + 13, 6, 1, 'M');
    l.rect(x + 2, y + 16, 8, 1, 'M');
  });
}

const sprites: Sprites = {
  /** The product: a big, heavy game box with a monster eye on the lid. */
  box: (kit) => {
    const k = kit(52, 44);
    k.layer((l) => {
      l.rect(4, 6, 40, 34, 'u');
      l.rect(36, 6, 8, 34, 'U');
      l.rect(4, 6, 40, 4, 'U');
      l.rect(44, 10, 4, 30, 'D');
    });
    k.layer((l) => {
      l.disk(20, 23, 9, 'y', 'Y');
      l.disk(20, 23, 4, 'r');
      l.rect(19, 19, 2, 8, 'k');
    });
    k.rect(8, 35, 24, 2, 'y');
    return k.g;
  },

  /** The problem: a tired game master behind a screen piled with books. */
  tired: (kit) => {
    const k = kit(54, 42);
    k.layer((l) => {
      l.disk(27, 11, 6, 's', 'S');
      l.rect(19, 17, 16, 12, 'g');
      l.rect(31, 17, 4, 12, 'G');
    });
    k.rect(23, 10, 3, 1, 'D');
    k.rect(29, 10, 3, 1, 'D');
    k.rect(25, 14, 4, 1, 'S');
    k.layer((l) => {
      l.rect(6, 24, 42, 16, 'n');
      l.rect(6, 36, 42, 4, 'N');
    });
    k.layer((l) => {
      l.rect(2, 12, 14, 4, 'r');
      l.rect(3, 16, 12, 4, 'b');
      l.rect(2, 20, 14, 4, 'y');
      l.rect(40, 16, 12, 4, 'u');
      l.rect(39, 20, 14, 4, 'g');
    });
    k.paste(36, 1, ['kkk', '..k', '.k.', 'kkk', '...', '....kkk', '......k', '.....k.', '....kkk']);
    return k.g;
  },

  hero: (kit) => {
    const k = kit(30, 36);
    hero(k, 4, 3);
    return k.g;
  },

  /** A fan of three ability cards. */
  cards: (kit) => {
    const k = kit(40, 28);
    card(k, 3, 5, 'b');
    card(k, 13, 3, 'r');
    card(k, 23, 5, 'g');
    return k.g;
  },

  /** A parchment map with a path and a red X. */
  map: (kit) => {
    const k = kit(48, 36);
    k.layer((l) => {
      l.rect(3, 4, 42, 28, 'y');
      l.rect(3, 28, 42, 4, 'Y');
      l.rect(1, 4, 3, 28, 'n');
      l.rect(44, 4, 3, 28, 'n');
    });
    for (const [x, y] of [
      [8, 24],
      [11, 22],
      [14, 21],
      [17, 19],
      [20, 18],
      [24, 17],
      [27, 15],
      [30, 13],
    ])
      k.put(x, y, 'N');
    k.paste(33, 8, ['r...r', '.r.r.', '..r..', '.r.r.', 'r...r']);
    k.layer((l) => {
      l.rect(8, 8, 6, 5, 'g');
      l.rect(18, 25, 5, 3, 'b');
    });
    return k.g;
  },

  /** The reveal: a golden trophy with a number one. */
  trophy: (kit) => {
    const k = kit(40, 46);
    k.layer((l) => {
      l.rect(9, 4, 22, 16, 'y');
      l.rect(25, 4, 6, 16, 'Y');
      l.disk(20, 20, 8, 'y', 'Y');
      l.rect(3, 6, 6, 3, 'y');
      l.rect(3, 6, 3, 10, 'y');
      l.rect(31, 6, 6, 3, 'Y');
      l.rect(34, 6, 3, 10, 'Y');
      l.rect(17, 27, 6, 8, 'Y');
      l.rect(11, 35, 18, 7, 'n');
      l.rect(11, 39, 18, 3, 'N');
    });
    k.paste(18, 8, ['.kk.', 'kkk.', '.kk.', '.kk.', '.kk.', '.kk.', 'kkkk']);
    k.put(2, 26, '*');
    k.put(37, 24, '*');
    return k.g;
  },
};

export default sprites;
