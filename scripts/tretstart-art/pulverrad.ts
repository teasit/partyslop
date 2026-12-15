// Pulverrad – a self-balancing board with one big wheel in the middle. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';
import { person } from './_parts.ts';

/** Side view: deck with the fat tyre through the middle, top left at (x, y), 44 × 20. */
function board(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.disk(x + 22, y + 10, 9.5, 'D', 'k');
    l.disk(x + 22, y + 10, 5, 'm', 'M');
  });
  k.layer((l) => {
    l.rect(x, y + 8, 14, 4, 'g');
    l.rect(x, y + 10, 14, 2, 'G');
    l.rect(x + 30, y + 8, 14, 4, 'g');
    l.rect(x + 30, y + 10, 14, 2, 'G');
    l.rect(x + 13, y + 9, 18, 2, 'M');
  });
  k.rect(x + 2, y + 8, 10, 1, 'D');
  k.rect(x + 32, y + 8, 10, 1, 'D');
}

/** A rider standing sideways, leaning forward, top left at (x, y), about 16 × 26. */
function rider(k: Kit, x: number, y: number, shirt: string, shade: string) {
  k.layer((l) => {
    l.disk(x + 9, y + 3, 3, 's', 'S');
    l.rect(x + 5, y + 7, 8, 9, shirt);
    l.rect(x + 11, y + 7, 2, 9, shade);
    l.rect(x + 13, y + 9, 4, 2, shirt);
    l.rect(x + 1, y + 9, 4, 2, shirt);
    l.rect(x + 4, y + 16, 3, 10, 'D');
    l.rect(x + 11, y + 16, 3, 10, 'D');
  });
}

const sprites: Sprites = {
  board: (kit) => {
    const k = kit(52, 28);
    board(k, 4, 3);
    for (const [x, y] of [
      [1, 24],
      [3, 26],
      [48, 25],
    ])
      k.put(x, y, 'n');
    return k.g;
  },

  /** The problem: a snowboard stuck on a bare, green summer hill. */
  snow: (kit) => {
    const k = kit(56, 40);
    k.layer((l) => {
      for (let x = 2; x < 54; x++) {
        const top = Math.round(14 + Math.abs(x - 28) * 0.5);
        l.rect(x, top, 1, 38 - top, 'g');
        l.rect(x, 34, 1, 4, 'G');
      }
    });
    k.layer((l) => l.disk(46, 6, 4, 'y', 'Y'));
    k.layer((l) => {
      l.rect(14, 22, 22, 4, 'b');
      l.rect(14, 24, 22, 2, 'B');
      l.rect(12, 23, 2, 2, 'b');
      l.rect(36, 23, 2, 2, 'b');
    });
    return k.g;
  },

  /** A rider on the board, leaning forward, with motion lines. */
  lean: (kit) => {
    const k = kit(56, 50);
    rider(k, 18, 2, 'o', 'O');
    board(k, 6, 28);
    for (const y of [32, 36, 40]) k.rect(0, y, 5, 1, 'c');
    return k.g;
  },

  /** Wall plug and a cable with a lightning bolt. */
  plug: (kit) => {
    const k = kit(32, 34);
    k.layer((l) => {
      l.rect(3, 3, 16, 18, 'w');
      l.rect(15, 3, 4, 18, 'm');
      l.rect(7, 8, 2, 5, 'D');
      l.rect(13, 8, 2, 5, 'D');
    });
    k.layer((l) => {
      l.rect(9, 21, 4, 8, 'D');
      l.rect(13, 27, 16, 3, 'D');
    });
    k.paste(21, 5, ['..yy', '.yy.', 'yyyy', '..y.', '.y..', 'y...']);
    return k.g;
  },

  /** The reveal: a race of riders with a finish flag – a sport of its own. */
  riders: (kit) => {
    const k = kit(66, 46);
    k.layer((l) => {
      l.rect(56, 4, 2, 38, 'D');
      l.rect(58, 4, 7, 6, 'w');
    });
    k.paste(58, 4, ['k.k.k.k', '.k.k.k.', 'k.k.k.k', '.k.k.k.', 'k.k.k.k', '.k.k.k.']);
    person(k, 4, 22, 'b', 'B');
    person(k, 24, 20, 'r', 'R');
    person(k, 42, 22, 'u', 'U');
    k.layer((l) => {
      for (const x of [1, 21, 39]) {
        l.rect(x, 40, 16, 2, 'g');
        l.disk(x + 8, 41, 2.5, 'D');
      }
    });
    return k.g;
  },
};

export default sprites;
