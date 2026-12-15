// Tellerpost – a weekly box with recipes and measured ingredients. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** A plate with a meal, centre (cx, cy). */
function plate(k: Kit, cx: number, cy: number, r: number) {
  k.layer((l) => {
    l.disk(cx, cy, r, 'w', 'm');
    l.disk(cx, cy, r - 3, 'l');
  });
  k.layer((l) => l.disk(cx - 3, cy + 1, r * 0.35, 'n', 'N'));
  k.layer((l) => {
    l.disk(cx + 4, cy - 3, r * 0.22, 'g', 'G');
    l.disk(cx + 5, cy + 3, r * 0.2, 'o', 'O');
  });
}

const sprites: Sprites = {
  /** The product: an open box with vegetables and a recipe card. */
  kiste: (kit) => {
    const k = kit(52, 44);
    k.layer((l) => {
      l.rect(15, 6, 3, 12, 'g');
      l.rect(12, 3, 9, 5, 'G');
    });
    k.layer((l) => l.disk(27, 13, 5, 'r', 'R'));
    k.layer((l) => {
      l.rect(33, 5, 11, 14, 'w');
      l.rect(35, 8, 7, 1, 'M');
      l.rect(35, 11, 7, 1, 'M');
      l.rect(35, 14, 4, 1, 'M');
    });
    k.layer((l) => {
      l.paste(3, 15, ['nnnnnn', '.nnnnn', '..nnnn']);
      l.paste(43, 15, ['NNNNNN', 'NNNNN.', 'NNNN..']);
    });
    k.layer((l) => {
      l.rect(8, 18, 36, 22, 'n');
      l.rect(37, 18, 7, 22, 'N');
      l.rect(8, 18, 36, 3, 'N');
      l.rect(20, 26, 10, 8, 'w');
    });
    k.paste(22, 28, ['.r.r.', 'rrrrr', '.rrr.', '..r..']);
    return k.g;
  },

  teller: (kit) => {
    const k = kit(48, 34);
    plate(k, 24, 17, 13);
    k.layer((l) => {
      l.rect(3, 8, 1, 6, 'm');
      l.rect(5, 8, 1, 6, 'm');
      l.rect(3, 13, 3, 2, 'm');
      l.rect(4, 15, 1, 12, 'm');
    });
    k.layer((l) => {
      l.rect(43, 8, 2, 9, 'm');
      l.rect(43, 17, 1, 10, 'm');
    });
    return k.g;
  },

  /** The problem: an empty fridge and a big question mark. */
  frage: (kit) => {
    const k = kit(46, 46);
    k.layer((l) => {
      l.rect(4, 4, 22, 38, 'w');
      l.rect(21, 4, 5, 38, 'm');
      l.rect(4, 16, 22, 1, 'M');
      l.rect(7, 8, 1, 5, 'M');
      l.rect(7, 20, 1, 8, 'M');
    });
    k.layer((l) =>
      l.paste(31, 8, [
        '.yyyyyy.',
        'yyyyyyyy',
        'yy....yy',
        '......yy',
        '.....yyY',
        '...yyyY.',
        '...yyY..',
        '...yy...',
        '........',
        '...yy...',
        '...yY...',
      ]),
    );
    return k.g;
  },
};

export default sprites;
