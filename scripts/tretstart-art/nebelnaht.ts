// Nebelnaht – a printer that sprays clothes. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** A T-shirt, 24 × 22. */
function shirt(k: Kit, x: number, y: number, ch: string, shade: string) {
  k.layer((l) => {
    l.rect(x + 5, y, 14, 22, ch);
    l.rect(x, y + 1, 24, 7, ch);
    l.rect(x, y + 8, 3, 2, ch);
    l.rect(x + 21, y + 8, 3, 2, ch);
    l.rect(x + 16, y + 8, 3, 14, shade);
    l.rect(x + 9, y, 6, 3, shade);
  });
}

const sprites: Sprites = {
  /** Cabinet with a nozzle spraying a shirt. */
  printer: (kit) => {
    const k = kit(50, 50);
    k.layer((l) => {
      l.rect(3, 3, 44, 44, 'M');
      l.rect(3, 43, 44, 4, 'd');
      l.rect(7, 8, 36, 34, 'D');
    });
    k.layer((l) => {
      l.rect(8, 10, 34, 2, 'm');
      l.rect(21, 8, 8, 6, 'o');
      l.rect(24, 14, 2, 2, 'O');
    });
    shirt(k, 13, 20, 'w', 'm');
    for (const [x, y] of [
      [22, 17],
      [27, 17],
      [19, 18],
      [30, 18],
      [24, 18],
      [16, 19],
      [33, 19],
    ])
      k.put(x, y, 'w');
    k.rect(38, 4, 2, 2, 'g');
    k.rect(42, 4, 2, 2, 'y');
    return k.g;
  },

  shirt: (kit) => {
    const k = kit(30, 28);
    shirt(k, 3, 3, 'c', 'C');
    return k.g;
  },

  /** A tailor's bust. */
  form: (kit) => {
    const k = kit(28, 40);
    k.layer((l) => {
      l.rect(13, 26, 2, 10, 'N');
      l.rect(7, 36, 14, 2, 'N');
    });
    k.layer((l) => {
      l.rect(11, 2, 6, 4, 'n');
      l.rect(5, 6, 18, 8, 's');
      l.rect(7, 14, 14, 5, 's');
      l.rect(5, 19, 18, 8, 's');
      l.rect(19, 6, 4, 8, 'S');
      l.rect(18, 14, 3, 5, 'S');
      l.rect(19, 19, 4, 8, 'S');
    });
    return k.g;
  },

  /** Fabric scraps, needle and thread. */
  scraps: (kit) => {
    const k = kit(50, 34);
    k.layer((l) => {
      l.rect(3, 18, 18, 12, 'p');
      l.rect(3, 27, 12, 3, 'P');
    });
    k.layer((l) => {
      l.rect(18, 22, 16, 9, 'c');
      l.rect(24, 28, 10, 3, 'C');
    });
    k.layer((l) => {
      l.rect(33, 6, 12, 3, 'n');
      l.rect(34, 9, 10, 12, 'r');
      for (let y = 10; y < 21; y += 2) l.rect(34, y, 10, 1, 'R');
      l.rect(33, 21, 12, 3, 'n');
    });
    k.layer((l) => {
      for (let i = 0; i < 16; i++) l.rect(8 + i, 4 + i, 2, 1, 'm');
    });
    k.put(9, 5, 'k');
    for (const [x, y] of [
      [6, 21],
      [10, 21],
      [14, 21],
    ])
      k.rect(x, y, 2, 1, 'w');
    return k.g;
  },
};

export default sprites;
