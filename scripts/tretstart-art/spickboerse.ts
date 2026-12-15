// Spickbörse – a marketplace for lecture notes. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** Handwriting: lines of blue ink on paper. */
function lines(k: Kit, x: number, y: number, w: number, n: number) {
  for (let i = 0; i < n; i++) k.rect(x, y + i * 4, i % 3 === 2 ? w - 5 : w, 1, 'b');
}

const sprites: Sprites = {
  /** A notebook with notes, a highlighter mark and a price tag. */
  heft: (kit) => {
    const k = kit(42, 44);
    k.layer((l) => {
      l.rect(5, 3, 28, 37, 'w');
      l.rect(5, 38, 28, 2, 'm');
      l.rect(5, 3, 5, 37, 'r');
    });
    for (let y = 6; y < 38; y += 5) k.rect(6, y, 3, 2, 'w');
    k.rect(12, 14, 18, 3, 'y');
    lines(k, 13, 8, 17, 7);
    k.layer((l) => {
      l.disk(32, 32, 7, 'g', 'G');
    });
    k.paste(30, 28, ['..w..', '.wwww', 'w.w..', '.www.', '..w.w', 'wwww.', '..w..']);
    return k.g;
  },

  /** The problem: a student asleep on the desk. */
  schlaf: (kit) => {
    const k = kit(54, 40);
    k.layer((l) => {
      l.rect(9, 16, 26, 11, 'u');
      l.rect(9, 24, 26, 3, 'U');
    });
    k.layer((l) => {
      l.disk(34, 18, 8, 's', 'S');
      l.rect(27, 9, 14, 6, 'N');
    });
    k.rect(31, 19, 3, 1, 'k');
    k.rect(37, 19, 3, 1, 'k');
    k.rect(34, 23, 2, 1, 'R');
    k.layer((l) => {
      l.rect(3, 27, 48, 4, 'n');
      l.rect(3, 30, 48, 1, 'N');
      l.rect(7, 31, 4, 7, 'N');
      l.rect(43, 31, 4, 7, 'N');
    });
    k.paste(44, 3, ['bbbbb', '...b.', '..b..', '.b...', 'bbbbb']);
    k.paste(41, 10, ['bbb', '.b.', 'bbb']);
    return k.g;
  },

  /** A laptop with the marketplace: documents and prices. */
  laptop: (kit) => {
    const k = kit(50, 36);
    k.layer((l) => {
      l.rect(8, 3, 34, 24, 'D');
      l.rect(10, 5, 30, 20, 'w');
    });
    k.rect(10, 5, 30, 4, 'r');
    for (let i = 0; i < 3; i++) {
      const x = 12 + i * 9;
      k.rect(x, 11, 7, 8, 'm');
      k.rect(x + 1, 13, 5, 1, 'b');
      k.rect(x + 1, 15, 4, 1, 'b');
      k.rect(x, 21, 7, 2, 'g');
    }
    k.layer((l) => {
      l.rect(3, 28, 44, 4, 'm');
      l.rect(3, 31, 44, 1, 'M');
      l.rect(21, 28, 8, 1, 'M');
    });
    return k.g;
  },
};

export default sprites;
