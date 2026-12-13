// Steckrechner – a computer kit children build themselves. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** Green circuit board with a chip and ports, top left at (x, y), 24 × 16. */
function board(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x, y, 24, 16, 'g');
    l.rect(x, y + 14, 24, 2, 'G');
    l.rect(x + 8, y + 4, 7, 7, 'd');
    l.rect(x + 9, y + 5, 5, 5, 'D');
    l.rect(x + 18, y + 2, 6, 5, 'm');
    l.rect(x + 18, y + 8, 6, 5, 'm');
    l.rect(x + 2, y + 1, 4, 2, 'y');
  });
  for (let i = 0; i < 7; i++) k.put(x + 2 + i * 2, y + 13, 'y');
  for (const [dx, dy] of [
    [3, 5],
    [4, 5],
    [5, 5],
    [5, 6],
    [5, 7],
    [3, 9],
    [4, 9],
    [5, 9],
    [16, 6],
    [16, 7],
    [16, 8],
  ])
    k.put(x + dx, y + dy, 'G');
}

/** Bright orange keyboard, top left at (x, y), 30 × 12. */
function keyboard(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x, y, 30, 12, 'o');
    l.rect(x, y + 10, 30, 2, 'O');
  });
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 7; c++) k.rect(x + 2 + c * 4, y + 2 + r * 3, 3, 2, 'w');
  k.rect(x + 8, y + 8, 14, 1, 'w');
}

const sprites: Sprites = {
  /** The kit: open box with the board, the keyboard and a cable. */
  kit: (kit) => {
    const k = kit(48, 40);
    k.layer((l) => {
      l.rect(2, 14, 44, 24, 'w');
      l.rect(40, 14, 6, 24, 'm');
      l.rect(2, 4, 44, 10, 'o');
      l.rect(2, 12, 44, 2, 'O');
    });
    k.paste(19, 6, ['.w...w.', 'w..w..w', '.w...w.']);
    board(k, 6, 17);
    keyboard(k, 12, 26);
    k.layer((l) => {
      l.rect(32, 20, 8, 2, 'b');
      l.rect(38, 22, 2, 4, 'b');
    });
    return k.g;
  },

  /** The bare board. */
  platine: (kit) => {
    const k = kit(30, 22);
    board(k, 3, 3);
    return k.g;
  },

  /** A monitor with colourful code blocks and a little game character. */
  bildschirm: (kit) => {
    const k = kit(40, 36);
    k.layer((l) => {
      l.rect(2, 2, 36, 25, 'd');
      l.rect(4, 4, 32, 21, 'D');
      l.rect(17, 27, 6, 4, 'M');
      l.rect(11, 31, 18, 3, 'm');
    });
    k.rect(6, 6, 10, 3, 'y');
    k.rect(8, 10, 12, 3, 'c');
    k.rect(8, 14, 8, 3, 'p');
    k.rect(6, 18, 11, 3, 'g');
    k.paste(25, 9, ['.yyy.', 'yykyy', 'yyyyy', 'y.y.y']);
    k.paste(24, 17, ['~.....~', '.......', '...~...']);
    return k.g;
  },
};

export default sprites;
