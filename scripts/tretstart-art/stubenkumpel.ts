// Stubenkumpel – a social robot for the family table. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** The robot, top left at (x, y), 30 × 40: round head with one screen eye, waisted body. */
function robot(k: Kit, x: number, y: number, on = true) {
  k.layer((l) => {
    l.rect(x + 3, y + 33, 24, 6, 'w');
    l.rect(x + 22, y + 33, 5, 6, 'm');
    l.rect(x + 7, y + 22, 16, 11, 'w');
    l.rect(x + 19, y + 22, 4, 11, 'm');
    l.rect(x + 9, y + 27, 12, 2, 'M');
  });
  k.layer((l) => {
    l.disk(x + 15, y + 12, 11, 'w', 'm');
    l.rect(x + 6, y + 6, 18, 12, 'D');
    l.rect(x + 5, y + 8, 20, 8, 'D');
  });
  if (on) k.layer((l) => l.disk(x + 15, y + 12, 3.5, 'c', 'l'));
  else k.rect(x + 11, y + 12, 8, 1, 'M');
}

const sprites: Sprites = {
  /** The robot, glowing eye, little sparkles. */
  roboter: (kit) => {
    const k = kit(40, 46);
    robot(k, 5, 4);
    k.paste(1, 2, ['.^.', '^^^', '.^.']);
    k.paste(36, 8, ['.^.', '^^^', '.^.']);
    return k.g;
  },

  /** A story book (stories, photos, news). */
  buch: (kit) => {
    const k = kit(40, 30);
    k.layer((l) => {
      l.rect(3, 5, 17, 21, 'w');
      l.rect(20, 5, 17, 21, 'w');
      l.rect(3, 24, 34, 3, 'u');
      l.rect(19, 4, 2, 23, 'U');
    });
    for (const y of [9, 12, 15, 18]) {
      k.rect(6, y, 11, 1, 'M');
      k.rect(23, y, 11, 1, 'M');
    }
    k.disk(28, 12, 2.5, 'y', 'Y');
    return k.g;
  },

  /** The reveal: the robot switched off, packed in a box, "Zzz". */
  aus: (kit) => {
    const k = kit(44, 48);
    robot(k, 7, 2, false);
    k.layer((l) => {
      l.rect(2, 30, 40, 16, 'n');
      l.rect(36, 30, 6, 16, 'N');
      l.rect(2, 30, 40, 2, 'N');
    });
    k.paste(32, 0, ['~~~~~', '...~.', '..~..', '.~...', '~~~~~']);
    k.paste(39, 7, ['~~~~', '..~.', '.~..', '~~~~']);
    return k.g;
  },
};

export default sprites;
