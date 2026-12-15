// Rebenrunde – a worker-placement board game about running a vineyard. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** A bunch of grapes, top left at (x, y), about 14 × 18. */
function grapes(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x + 6, y, 2, 3, 'n');
    l.rect(x + 8, y + 1, 5, 3, 'g');
    for (const [dx, dy, r] of [
      [3, 6, 2.6],
      [7, 6, 2.6],
      [11, 6, 2.6],
      [5, 10, 2.6],
      [9, 10, 2.6],
      [7, 14, 2.6],
    ])
      l.disk(x + dx, y + dy, r, 'u', 'U');
  });
}

/** A wooden worker piece (meeple), top left at (x, y), 14 × 16. */
function worker(k: Kit, x: number, y: number, c: string, s: string) {
  k.layer((l) => {
    l.disk(x + 7, y + 3, 3, c, s);
    l.rect(x + 1, y + 6, 12, 4, c);
    l.rect(x + 4, y + 6, 6, 10, c);
    l.rect(x + 3, y + 12, 3, 4, c);
    l.rect(x + 8, y + 12, 3, 4, s);
    l.rect(x + 9, y + 6, 4, 4, s);
  });
  k.rect(x + 6, y + 10, 2, 6, '.');
}

const sprites: Sprites = {
  /** The product: a game box with rolling vineyard hills and grapes. */
  box: (kit) => {
    const k = kit(52, 44);
    k.layer((l) => {
      l.rect(4, 4, 40, 36, 'y');
      l.rect(44, 8, 4, 32, 'Y');
      l.rect(4, 26, 40, 14, 'g');
      l.rect(4, 34, 40, 6, 'G');
    });
    for (const y of [29, 33, 37]) for (let x = 6; x < 42; x += 4) k.put(x, y, 'G');
    k.layer((l) => l.disk(36, 12, 4, 'o', 'O'));
    grapes(k, 10, 7);
    return k.g;
  },

  /** The problem: a pair of dice deciding everything. */
  dice: (kit) => {
    const k = kit(44, 32);
    k.layer((l) => {
      l.rect(3, 8, 18, 18, 'w');
      l.rect(17, 8, 4, 18, 'm');
    });
    k.layer((l) => {
      l.rect(23, 4, 18, 18, 'r');
      l.rect(37, 4, 4, 18, 'R');
    });
    for (const [x, y] of [
      [6, 11],
      [14, 19],
      [10, 15],
    ])
      k.rect(x, y, 2, 2, 'D');
    for (const [x, y] of [
      [26, 7],
      [34, 7],
      [26, 15],
      [34, 15],
    ])
      k.rect(x, y, 2, 2, 'w');
    return k.g;
  },

  worker: (kit) => {
    const k = kit(24, 22);
    worker(k, 5, 3, 'o', 'O');
    return k.g;
  },

  grapes: (kit) => {
    const k = kit(22, 24);
    grapes(k, 4, 3);
    return k.g;
  },

  /** A wine bottle with a label. */
  bottle: (kit) => {
    const k = kit(20, 40);
    k.layer((l) => {
      l.rect(8, 2, 4, 3, 'n');
      l.rect(8, 5, 4, 8, 'G');
      l.rect(5, 13, 10, 24, 'G');
      l.rect(12, 13, 3, 24, 'k');
    });
    k.layer((l) => {
      l.rect(6, 20, 7, 8, 'y');
      l.rect(8, 22, 3, 3, 'u');
    });
    return k.g;
  },

  /** The reveal: a blue songbird on a branch – the surprise hit. */
  bird: (kit) => {
    const k = kit(48, 40);
    k.layer((l) => {
      l.rect(2, 30, 44, 3, 'n');
      l.rect(30, 27, 6, 3, 'g');
    });
    k.layer((l) => {
      l.disk(22, 20, 9, 'b', 'B');
      l.disk(30, 11, 6, 'b', 'B');
      l.rect(8, 16, 8, 4, 'B');
      l.rect(5, 14, 5, 3, 'B');
      l.disk(22, 23, 5, 'o', 'O');
    });
    k.layer((l) => l.rect(36, 10, 4, 2, 'y'));
    k.rect(31, 9, 2, 2, 'k');
    k.rect(20, 29, 1, 2, 'n');
    k.rect(24, 29, 1, 2, 'n');
    return k.g;
  },
};

export default sprites;
