// Drachenrunde – a turn-based fantasy role-playing game for two. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** Hero with a hat or helmet, top left (x, y), 14 × 24. */
function hero(k: Kit, x: number, y: number, robe: string, shade: string, hat: string) {
  k.layer((l) => {
    l.rect(x + 2, y + 10, 10, 10, robe);
    l.rect(x + 9, y + 10, 3, 10, shade);
    l.rect(x + 3, y + 20, 3, 4, 'd');
    l.rect(x + 8, y + 20, 3, 4, 'd');
    l.disk(x + 7, y + 6.5, 3.6, 's', 'S');
  });
  k.layer((l) => {
    if (hat === 'wizard') {
      for (let i = 0; i < 6; i++) l.rect(x + 7 - i, y - 2 + i, 1 + 2 * i, 1, 'u');
      l.rect(x + 1, y + 4, 12, 1, 'U');
    } else {
      l.rect(x + 3, y + 1, 8, 4, 'm');
      l.rect(x + 9, y + 1, 2, 4, 'M');
    }
  });
}

const sprites: Sprites = {
  /** The two heroes: a wizard with a staff and a knight with a sword. */
  duo: (kit) => {
    const k = kit(46, 40);
    hero(k, 5, 10, 'u', 'U', 'wizard');
    k.layer((l) => {
      l.rect(2, 8, 2, 26, 'n');
      l.disk(3, 7, 2.5, 'c', 'C');
    });
    hero(k, 26, 10, 'r', 'R', 'helmet');
    k.layer((l) => {
      l.rect(41, 6, 2, 18, 'w');
      l.rect(39, 22, 6, 2, 'y');
    });
    return k.g;
  },

  /** An hourglass: fights go turn by turn. */
  hourglass: (kit) => {
    const k = kit(30, 40);
    k.layer((l) => {
      l.rect(4, 3, 22, 4, 'n');
      l.rect(4, 33, 22, 4, 'n');
      l.rect(4, 5, 22, 2, 'N');
      l.rect(4, 35, 22, 2, 'N');
    });
    k.layer((l) => {
      for (let i = 0; i < 13; i++) {
        const w = Math.max(2, 18 - i * 1.4);
        l.rect(Math.round(15 - w / 2), 7 + i, Math.round(w), 1, i > 6 ? 'y' : 'l');
        l.rect(Math.round(15 - w / 2), 32 - i, Math.round(w), 1, i < 6 ? 'y' : 'l');
      }
    });
    return k.g;
  },

  /** A castle on a hill: the open world. */
  castle: (kit) => {
    const k = kit(48, 42);
    k.layer((l) => {
      l.rect(2, 32, 44, 8, 'g');
      l.rect(2, 37, 44, 3, 'G');
    });
    k.layer((l) => {
      l.rect(12, 14, 24, 18, 'm');
      l.rect(31, 14, 5, 18, 'M');
      l.rect(6, 8, 8, 24, 'm');
      l.rect(34, 8, 8, 24, 'M');
      for (const x of [6, 10, 34, 38]) l.rect(x, 5, 3, 3, 'm');
      l.rect(20, 22, 8, 10, 'n');
    });
    k.layer((l) => {
      l.rect(23, 2, 1, 12, 'N');
      l.rect(24, 2, 7, 4, 'r');
    });
    return k.g;
  },

  /** The reveal: a golden trophy with a star. */
  trophy: (kit) => {
    const k = kit(40, 46);
    k.layer((l) => {
      l.rect(8, 4, 24, 16, 'y');
      l.rect(27, 4, 5, 16, 'Y');
      l.rect(11, 20, 18, 4, 'y');
      l.rect(17, 24, 6, 8, 'Y');
      l.rect(11, 32, 18, 4, 'n');
      l.rect(8, 36, 24, 6, 'N');
    });
    k.layer((l) => {
      l.rect(2, 7, 6, 3, 'y');
      l.rect(2, 7, 3, 9, 'y');
      l.rect(32, 7, 6, 3, 'Y');
      l.rect(35, 7, 3, 9, 'Y');
    });
    k.paste(15, 7, ['...w...', '..www..', 'wwwwwww', '.wwwww.', '.ww.ww.', 'w.....w']);
    return k.g;
  },
};

export default sprites;
