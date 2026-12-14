// Löffelglas – organic soup in a jar that needs no fridge. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** A soup jar, top left at (x, y), 20 × 30; `soup` / `shade` = soup colours. */
function jar(k: Kit, x: number, y: number, soup = 'o', shade = 'O') {
  k.layer((l) => {
    l.rect(x + 2, y, 16, 5, 'g');
    l.rect(x + 2, y + 3, 16, 2, 'G');
    l.rect(x, y + 5, 20, 25, 'l');
    l.rect(x + 1, y + 8, 18, 21, soup);
    l.rect(x + 15, y + 8, 4, 21, shade);
    l.rect(x + 3, y + 14, 14, 9, 'w');
    l.rect(x + 2, y + 9, 1, 4, 'w');
  });
  k.disk(x + 8, y + 18.5, 2.5, 'g', 'G');
  k.rect(x + 12, y + 16, 3, 1, 'm');
  k.rect(x + 12, y + 19, 3, 1, 'm');
}

/** A bowl of soup with steam, top left at (x, y), 30 × 22. */
function bowl(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x, y + 8, 30, 3, 'o');
    for (let j = 0; j < 9; j++) l.rect(x + j * 0.9, y + 11 + j, 30 - j * 1.8, 1, j < 1 ? 'O' : 'w');
    for (let j = 1; j < 9; j++) l.put(x + 29 - j * 0.9 - 1, y + 11 + j, 'm');
  });
  k.disk(x + 9, y + 9, 1.4, 'g');
  k.disk(x + 18, y + 9, 1.2, 'y');
  k.layer((l) => {
    for (const sx of [7, 14, 21])
      for (let j = 0; j < 6; j++) l.rect(x + sx + (j % 2 ? 1 : 0), y - 4 + j, 2, 1, 'w');
  });
}

const sprites: Sprites = {
  jar: (kit) => {
    const k = kit(26, 36);
    jar(k, 3, 3);
    return k.g;
  },

  bowl: (kit) => {
    const k = kit(36, 30);
    bowl(k, 3, 6);
    return k.g;
  },

  /** The problem: a desk with a laptop, an empty plate and a clock at noon. */
  desk: (kit) => {
    const k = kit(56, 40);
    k.layer((l) => {
      l.disk(44, 10, 7, 'w', 'm');
      l.rect(44, 4, 1, 6, 'd');
      l.rect(44, 9, 1, 2, 'd');
    });
    k.layer((l) => {
      l.rect(2, 28, 52, 4, 'n');
      l.rect(2, 31, 52, 1, 'N');
      l.rect(5, 32, 3, 6, 'N');
      l.rect(48, 32, 3, 6, 'N');
    });
    k.layer((l) => {
      l.rect(8, 12, 22, 14, 'd');
      l.rect(10, 14, 18, 10, 'b');
      l.rect(5, 26, 28, 2, 'M');
    });
    k.layer((l) => {
      l.rect(36, 25, 14, 3, 'w');
      l.rect(38, 24, 10, 1, 'm');
    });
    k.paste(12, 16, ['wwwwwwww', '........', 'wwwww...', '........', 'wwwwwww.']);
    return k.g;
  },

  /** The reveal: a full supermarket shelf of jars in three flavours. */
  shelf: (kit) => {
    const k = kit(70, 50);
    k.layer((l) => {
      l.rect(2, 2, 66, 46, 'n');
      l.rect(4, 4, 62, 19, 'N');
      l.rect(4, 26, 62, 19, 'N');
    });
    const soups = [
      ['o', 'O'],
      ['r', 'R'],
      ['g', 'G'],
      ['y', 'Y'],
    ];
    for (let i = 0; i < 4; i++) {
      const [s, S] = soups[i];
      jarSmall(k, 6 + i * 15, 6, s, S);
      jarSmall(k, 6 + i * 15, 28, soups[(i + 2) % 4][0], soups[(i + 2) % 4][1]);
    }
    return k.g;
  },
};

/** A smaller jar for the shelf, 13 × 17. */
function jarSmall(k: Kit, x: number, y: number, soup: string, shade: string) {
  k.layer((l) => {
    l.rect(x + 2, y, 9, 3, 'g');
    l.rect(x, y + 3, 13, 14, 'l');
    l.rect(x + 1, y + 5, 11, 11, soup);
    l.rect(x + 9, y + 5, 3, 11, shade);
    l.rect(x + 2, y + 8, 9, 5, 'w');
  });
  k.put(x + 5, y + 10, 'g');
}

export default sprites;
