// Klangkeil – a hi-res music player with its own download shop. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** Over-ear headphones, top left at (x, y), 30 × 26. */
function headphones(k: Kit, x: number, y: number) {
  k.layer((l) => {
    for (let i = 0; i < 30; i++) {
      const dx = (i - 14.5) / 14.5;
      const top = Math.round(y + 9 - 9 * Math.sqrt(Math.max(0, 1 - dx * dx)));
      l.rect(x + i, top, 1, 3, 'd');
    }
  });
  k.layer((l) => {
    l.rect(x, y + 12, 8, 13, 'D');
    l.rect(x + 22, y + 12, 8, 13, 'D');
    l.rect(x + 2, y + 14, 4, 9, 'o');
    l.rect(x + 24, y + 14, 4, 9, 'o');
    l.rect(x + 5, y + 14, 1, 9, 'O');
    l.rect(x + 27, y + 14, 1, 9, 'O');
  });
}

const sprites: Sprites = {
  /** The player: a gold wedge with a small screen and three round buttons. */
  player: (kit) => {
    const k = kit(40, 46);
    k.layer((l) => {
      for (let y = 0; y < 40; y++) {
        const w = 14 + Math.round(y * 0.45);
        l.rect(20 - Math.floor(w / 2), 3 + y, w, 1, 'y');
        l.rect(20 + Math.ceil(w / 2) - 4, 3 + y, 4, 1, 'Y');
      }
    });
    k.layer((l) => {
      l.rect(14, 8, 12, 9, 'd');
      l.rect(15, 9, 10, 7, 'b');
    });
    k.paste(16, 10, ['.w..w...', '.w..w.w.', 'ww.ww.w.', 'ww.wwww.', 'wwwwwwww']);
    k.layer((l) => {
      l.disk(13, 30, 2.6, 'd');
      l.disk(20, 33, 3.2, 'd');
      l.disk(27, 30, 2.6, 'd');
    });
    k.put(20, 33, 'w');
    k.put(12, 30, 'w');
    k.put(13, 30, 'w');
    k.put(14, 30, 'w');
    k.put(26, 30, 'w');
    k.put(27, 30, 'w');
    k.put(28, 30, 'w');
    k.put(27, 29, 'w');
    k.put(27, 31, 'w');
    return k.g;
  },

  /** The problem: a phone with a squashed, blocky sound wave. */
  phone: (kit) => {
    const k = kit(28, 44);
    k.layer((l) => {
      l.rect(4, 2, 20, 40, 'D');
      l.rect(6, 6, 16, 29, 'm');
      l.rect(12, 4, 4, 1, 'M');
      l.disk(14, 38.5, 1.6, 'M');
    });
    const steps = [0, 2, 2, -2, -2, 0, 2, 0, -2, 0, 2, 2, -2, 0, 0, 0];
    steps.forEach((s, i) => {
      const x = 6 + i;
      const h = Math.abs(s);
      k.rect(x, s >= 0 ? 20 - h : 20, 1, h + 1, 'r');
    });
    k.rect(9, 27, 10, 3, 'r');
    k.rect(9, 27, 10, 1, 'R');
    return k.g;
  },

  /** A smooth studio sound wave on a speaker cabinet. */
  wave: (kit) => {
    const k = kit(46, 40);
    k.layer((l) => {
      l.rect(14, 18, 18, 20, 'n');
      l.rect(28, 18, 4, 20, 'N');
      l.disk(23, 24, 3, 'd');
      l.disk(23, 32, 4.5, 'd');
      l.disk(23, 32, 1.6, 'M');
    });
    for (let x = 2; x < 44; x++) {
      const y = 9 + 6 * Math.sin((x - 2) / 3.2) * (0.6 + 0.4 * Math.sin(x / 9));
      k.put(x, Math.round(y), 'c');
      k.put(x, Math.round(y) + 1, 'C');
    }
    return k.g;
  },

  /** The reveal: headphones and a big question mark – nobody hears the difference. */
  blind: (kit) => {
    const k = kit(56, 40);
    headphones(k, 3, 8);
    k.layer((l) => {
      l.rect(40, 3, 12, 4, 'y');
      l.rect(48, 3, 4, 12, 'y');
      l.rect(44, 13, 8, 4, 'y');
      l.rect(44, 13, 4, 10, 'y');
      l.rect(44, 28, 4, 4, 'y');
      l.rect(51, 3, 1, 12, 'Y');
      l.rect(47, 17, 1, 6, 'Y');
    });
    return k.g;
  },
};

export default sprites;
