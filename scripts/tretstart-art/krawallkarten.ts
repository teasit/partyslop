// Krawallkarten – a quick card game where drawing the exploding cat knocks you out.
// Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** A cat face, top left at (x, y), 16 × 14, fur c / shade C. */
function catFace(k: Kit, x: number, y: number, c: string, C: string) {
  k.layer((l) => {
    l.rect(x + 1, y, 3, 4, c);
    l.rect(x + 12, y, 3, 4, c);
    l.disk(x + 8, y + 8, 7, c, C);
  });
  k.paste(x + 4, y + 6, ['kk....kk', 'kk....kk', '........', '...pp...', '..k..k..']);
}

/** A round bomb with a lit fuse, top left at (x, y), 20 × 22. */
function bomb(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.disk(x + 9, y + 13, 8, 'd', 'D');
    l.rect(x + 12, y + 3, 4, 3, 'M');
  });
  k.paste(x + 15, y, ['.y.', 'yoy', '.r.']);
  k.rect(x + 5, y + 9, 2, 2, 'm');
}

/** A playing card, top left at (x, y), 18 × 24, back colour c. */
function card(k: Kit, x: number, y: number, c: string, C: string) {
  k.layer((l) => {
    l.rect(x, y, 18, 24, 'w');
    l.rect(x + 2, y + 2, 14, 20, c);
    l.rect(x + 13, y + 2, 3, 20, C);
  });
}

const sprites: Sprites = {
  /** The box: a card box with a cat and a bomb on the lid. */
  deck: (kit) => {
    const k = kit(44, 46);
    k.layer((l) => {
      l.rect(4, 8, 36, 34, 'r');
      l.rect(34, 8, 6, 34, 'R');
      l.rect(4, 4, 36, 5, 'y');
      l.rect(4, 38, 36, 4, 'Y');
    });
    catFace(k, 9, 14, 'o', 'O');
    bomb(k, 21, 16);
    return k.g;
  },

  /** The exploding cat card. */
  cat: (kit) => {
    const k = kit(30, 36);
    k.layer((l) => {
      l.rect(4, 3, 22, 30, 'w');
      l.rect(23, 3, 3, 30, 'm');
    });
    k.paste(4, 4, ['^..^..^']);
    catFace(k, 6, 10, 'y', 'Y');
    k.paste(9, 26, ['.r.o.r.', 'roy.yor', '.r.o.r.']);
    return k.g;
  },

  bomb: (kit) => {
    const k = kit(28, 30);
    bomb(k, 3, 4);
    k.paste(1, 1, ['^...', '..^.']);
    return k.g;
  },

  /** A fanned hand of cards. */
  cards: (kit) => {
    const k = kit(44, 34);
    card(k, 3, 7, 'b', 'B');
    card(k, 13, 5, 'g', 'G');
    card(k, 23, 7, 'u', 'U');
    k.layer((l) => {
      l.rect(15, 9, 14, 20, 'w');
      l.rect(17, 11, 10, 16, 'c');
      l.rect(24, 11, 3, 16, 'C');
    });
    k.paste(18, 15, ['w...w', 'ww.ww', 'wwwww', 'wkwkw', 'wwwww', '.www.']);
    return k.g;
  },
};
export default sprites;
