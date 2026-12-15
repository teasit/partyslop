// Schlafkugel – a glowing bedside sleep orb plus a clip for the pillow. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** The orb on its base, centre x = cx, top y; `glow` colours the light ring. */
function orb(k: Kit, cx: number, y: number, glow: string, shade: string) {
  k.layer((l) => {
    l.rect(cx - 10, y + 24, 20, 6, 'n');
    l.rect(cx + 5, y + 24, 5, 6, 'N');
  });
  k.layer((l) => {
    l.disk(cx, y + 12, 12, 'w', 'm');
    l.rect(cx - 11, y + 13, 22, 3, glow);
    l.rect(cx + 6, y + 13, 5, 3, shade);
    for (let j = 0; j < 4; j++) l.rect(cx - 6 + j * 3, y + 4, 1, 6, 'm');
  });
}

const sprites: Sprites = {
  /** The product: the orb glowing in soft blue. */
  orb: (kit) => {
    const k = kit(36, 40);
    orb(k, 18, 4, 'c', 'C');
    for (const [x, y] of [
      [3, 10],
      [32, 8],
      [2, 22],
      [33, 24],
    ])
      k.put(x, y, '^');
    return k.g;
  },

  /** The pillow clip: a small round pebble with a clip. */
  pill: (kit) => {
    const k = kit(40, 30);
    k.layer((l) => {
      l.rect(3, 12, 34, 14, 'w');
      l.rect(5, 10, 30, 18, 'w');
      l.rect(5, 24, 30, 4, 'm');
    });
    k.layer((l) => {
      l.disk(20, 10, 7, 'D', 'd');
      l.rect(17, 16, 6, 6, 'M');
    });
    k.put(20, 8, 'c');
    return k.g;
  },

  /** Phone with the sleep score: a ring almost full and a moon. */
  phone: (kit) => {
    const k = kit(26, 42);
    k.layer((l) => {
      l.rect(4, 2, 18, 38, 'D');
      l.rect(6, 6, 14, 27, 'd');
      l.rect(11, 4, 4, 1, 'M');
      l.disk(13, 36.5, 1.6, 'M');
    });
    for (let a = 0; a < 40; a++) {
      const t = (a / 40) * Math.PI * 2 * 0.85 - Math.PI / 2;
      k.put(13 + Math.cos(t) * 5, 15 + Math.sin(t) * 5, 'g');
    }
    k.paste(11, 13, ['ww.ww', '.w..w', 'ww.ww']);
    k.layer((l) => {
      l.disk(13, 27, 3, 'y');
      l.disk(14.5, 26, 2.5, 'd');
    });
    return k.g;
  },

  /** The problem: a tired face on a pillow, with a blaring alarm clock. */
  tired: (kit) => {
    const k = kit(64, 42);
    k.layer((l) => {
      l.rect(2, 22, 40, 16, 'w');
      l.rect(2, 34, 40, 4, 'm');
    });
    k.layer((l) => l.disk(20, 22, 9, 's', 'S'));
    k.paste(15, 20, ['kkk...kkk', '.........', '..........', '...kkk...']);
    k.rect(14, 23, 3, 1, 'u');
    k.rect(23, 23, 3, 1, 'u');
    k.layer((l) => {
      l.disk(52, 24, 9, 'r', 'R');
      l.disk(52, 24, 6, 'w');
      l.disk(45, 14, 3, 'y', 'Y');
      l.disk(59, 14, 3, 'y', 'Y');
      l.rect(46, 32, 2, 4, 'D');
      l.rect(56, 32, 2, 4, 'D');
    });
    k.rect(52, 20, 1, 4, 'k');
    k.rect(52, 24, 3, 1, 'k');
    k.paste(39, 6, ['^...^', '.....', '^....']);
    return k.g;
  },

  /** The reveal: the orb gone dark, with a "Z" drifting away. */
  dark: (kit) => {
    const k = kit(44, 40);
    orb(k, 18, 6, 'M', 'd');
    k.layer((l) => {
      l.rect(33, 2, 7, 2, 'm');
      l.put(37, 4, 'm');
      l.put(36, 5, 'm');
      l.put(35, 6, 'm');
      l.rect(33, 7, 7, 2, 'm');
    });
    return k.g;
  },
};

export default sprites;
