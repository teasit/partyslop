// Kitafunk – an app that shows parents how the day at daycare went. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** A child's face, centre (cx, cy), radius 5. */
function kid(k: Kit, cx: number, cy: number) {
  k.layer((l) => {
    l.disk(cx, cy, 5, 's', 'S');
    l.rect(cx - 4, cy - 5, 8, 3, 'N');
  });
  k.put(cx - 2, cy, 'k');
  k.put(cx + 1, cy, 'k');
  k.rect(cx - 1, cy + 2, 2, 1, 'r');
}

const sprites: Sprites = {
  /** The teacher's tablet: a child's photo, an attendance list with checks. */
  tablet: (kit) => {
    const k = kit(50, 40);
    k.layer((l) => {
      l.rect(3, 4, 44, 32, 'D');
      l.rect(6, 7, 38, 26, 'w');
    });
    k.layer((l) => l.rect(8, 9, 16, 16, 'c'));
    kid(k, 16, 17);
    k.rect(8, 27, 16, 2, 'p');
    for (let i = 0; i < 4; i++) {
      k.rect(27, 10 + i * 6, 3, 3, 'g');
      k.rect(32, 11 + i * 6, 10, 1, 'M');
    }
    k.rect(27, 28, 3, 3, 'm');
    return k.g;
  },

  /** The problem: a clipboard and loose paper lists. */
  zettel: (kit) => {
    const k = kit(48, 42);
    k.layer((l) => {
      l.rect(24, 6, 20, 26, 'w');
      l.rect(24, 30, 20, 2, 'm');
    });
    for (let i = 0; i < 5; i++) k.rect(27, 10 + i * 4, 14, 1, 'M');
    k.layer((l) => {
      l.rect(4, 10, 24, 30, 'n');
      l.rect(4, 37, 24, 3, 'N');
    });
    k.layer((l) => l.rect(7, 14, 18, 22, 'w'));
    k.layer((l) => l.rect(11, 8, 10, 5, 'M'));
    for (let i = 0; i < 5; i++) {
      k.rect(9, 17 + i * 4, 2, 2, i < 2 ? 'g' : 'm');
      k.rect(13, 18 + i * 4, 10, 1, 'M');
    }
    k.paste(34, 33, ['..y..', '.yyy.', 'yyyyy']);
    return k.g;
  },

  /** A parent's phone: a photo of the child arrives, with a heart. */
  handy: (kit) => {
    const k = kit(30, 44);
    k.layer((l) => {
      l.rect(4, 2, 22, 40, 'D');
      l.rect(6, 6, 18, 30, 'b');
      l.rect(13, 4, 4, 1, 'M');
      l.disk(15, 38.5, 1.6, 'M');
    });
    k.rect(8, 8, 14, 14, 'l');
    kid(k, 15, 15);
    k.rect(8, 25, 14, 8, 'w');
    k.paste(12, 26, ['.r.r.', 'rrrrr', 'rrrrr', '.rrr.', '..r..']);
    return k.g;
  },
};

export default sprites;
