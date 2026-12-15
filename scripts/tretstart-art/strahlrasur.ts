// Strahlrasur – a razor that is meant to cut hair with light. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** The razor, upright, top left at (x, y), 18 × 40, with a red laser line at the head. */
function razor(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x + 5, y + 10, 8, 30, 'D');
    l.rect(x + 10, y + 10, 3, 30, 'd');
    l.rect(x + 7, y + 20, 4, 8, 'm');
  });
  k.layer((l) => {
    l.rect(x, y + 2, 18, 8, 'w');
    l.rect(x + 14, y + 2, 4, 8, 'm');
  });
  k.rect(x + 2, y + 1, 14, 1, 'r');
  k.put(x + 8, y + 24, 'r');
}

/** A cheek in profile with skin, top left at (x, y), 30 × 30. */
function cheek(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.disk(x + 13, y + 13, 12, 's', 'S');
    l.rect(x + 1, y + 13, 24, 17, 's');
    l.rect(x + 21, y + 13, 4, 17, 'S');
  });
}

const sprites: Sprites = {
  razor: (kit) => {
    const k = kit(32, 48);
    razor(k, 7, 5);
    k.paste(3, 0, ['..*......', '.........', '*....r...']);
    k.put(28, 3, '*');
    return k.g;
  },

  /** The problem: a cheek with red nicks and a bloody blade. */
  cuts: (kit) => {
    const k = kit(48, 40);
    cheek(k, 2, 6);
    for (const [x, y] of [
      [10, 22],
      [14, 26],
      [8, 30],
      [18, 32],
    ]) {
      k.rect(x, y, 3, 1, 'r');
      k.put(x + 1, y + 1, 'R');
    }
    k.layer((l) => {
      l.rect(32, 4, 14, 6, 'm');
      l.rect(32, 8, 14, 2, 'M');
      l.rect(37, 10, 4, 26, 'b');
      l.rect(39, 10, 2, 26, 'B');
    });
    k.put(33, 10, 'r');
    k.put(44, 10, 'r');
    return k.g;
  },

  /** A red beam hitting a single hair, sparks where it hits. */
  beam: (kit) => {
    const k = kit(44, 30);
    k.layer((l) => {
      l.rect(2, 10, 10, 10, 'D');
      l.rect(9, 10, 3, 10, 'd');
    });
    k.rect(12, 14, 20, 2, 'r');
    k.rect(12, 14, 20, 1, 'p');
    k.layer((l) => {
      l.rect(34, 3, 2, 26, 'n');
    });
    k.paste(30, 9, ['y...y', '.y.y.', '.....', '.y.y.', 'y...y']);
    return k.g;
  },

  /** A hair cut cleanly at the skin. */
  hair: (kit) => {
    const k = kit(40, 36);
    k.layer((l) => {
      l.rect(2, 24, 36, 10, 's');
      l.rect(2, 30, 36, 4, 'S');
    });
    for (const x of [8, 18, 28]) {
      k.layer((l) => l.rect(x, 20, 2, 4, 'n'));
    }
    k.layer((l) => {
      for (let i = 0; i < 12; i++) l.rect(20 + i, 3 + (i % 3), 2, 2, 'n');
    });
    k.put(19, 18, 'y');
    k.put(21, 17, 'y');
    return k.g;
  },

  /** The reveal: an empty, open shipping box with dust and a question mark. */
  empty: (kit) => {
    const k = kit(50, 44);
    k.layer((l) => {
      l.rect(6, 18, 36, 22, 'n');
      l.rect(32, 18, 10, 22, 'N');
      l.rect(2, 12, 12, 6, 'n');
      l.rect(34, 12, 12, 6, 'N');
    });
    k.rect(9, 20, 30, 4, 'D');
    k.paste(20, 0, ['.kkkk.', 'kk..kk', '....kk', '...kk.', '..kk..', '......', '..kk..']);
    return k.g;
  },
};

export default sprites;
