// Tischwunder – projector glasses that put 3D holograms on a reflective game mat.
// Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** The reflective mat in perspective with a little hologram castle, top left (x, y), 44 × 26. */
function board(k: Kit, x: number, y: number) {
  k.layer((l) => {
    for (let j = 0; j < 12; j++)
      l.rect(
        x + 8 - Math.floor(j * 0.7),
        y + 14 + j,
        28 + Math.floor(j * 1.4),
        1,
        j % 3 ? 'm' : 'w',
      );
    l.rect(x, y + 25, 44, 1, 'M');
  });
  k.layer((l) => {
    l.rect(x + 15, y + 6, 14, 12, 'u');
    l.rect(x + 25, y + 6, 4, 12, 'U');
    for (const i of [0, 4, 8, 12]) l.rect(x + 15 + i, y + 3, 2, 3, 'u');
    l.rect(x + 20, y + 12, 4, 6, 'D');
  });
  k.put(x + 9, y + 4, '^');
  k.put(x + 35, y + 8, '^');
  k.put(x + 32, y + 1, '^');
}

/** The glasses: dark frame, two projector lenses glowing on the brow. */
function specs(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x, y + 4, 44, 6, 'D');
    l.rect(x, y + 6, 3, 10, 'D');
    l.rect(x + 41, y + 6, 3, 10, 'D');
  });
  k.layer((l) => {
    l.rect(x + 5, y + 10, 14, 9, 'd');
    l.rect(x + 25, y + 10, 14, 9, 'd');
    l.rect(x + 19, y + 10, 6, 3, 'D');
  });
  k.rect(x + 7, y + 12, 3, 1, 'M');
  k.rect(x + 27, y + 12, 3, 1, 'M');
  k.layer((l) => {
    l.disk(x + 11, y + 3, 3, 'm', 'M');
    l.disk(x + 33, y + 3, 3, 'm', 'M');
  });
  k.rect(x + 10, y + 2, 2, 2, 'y');
  k.rect(x + 32, y + 2, 2, 2, 'y');
}

const sprites: Sprites = {
  specs: (kit) => {
    const k = kit(52, 28);
    specs(k, 4, 4);
    return k.g;
  },

  board: (kit) => {
    const k = kit(52, 32);
    board(k, 4, 3);
    return k.g;
  },

  /** The problem: a person in a closed VR box, a friend waving unseen. */
  lonely: (kit) => {
    const k = kit(56, 40);
    // left: person with a big closed headset
    k.layer((l) => {
      l.disk(14, 12, 7, 's', 'S');
      l.rect(5, 20, 18, 16, 'b');
      l.rect(19, 20, 4, 16, 'B');
    });
    k.layer((l) => {
      l.rect(5, 8, 18, 8, 'D');
      l.rect(5, 14, 18, 2, 'd');
    });
    // right: friend waving
    k.layer((l) => {
      l.disk(42, 12, 7, 's', 'S');
      l.rect(33, 20, 18, 16, 'g');
      l.rect(47, 20, 4, 16, 'G');
      l.rect(51, 8, 3, 13, 's');
    });
    k.rect(39, 11, 2, 2, 'k');
    k.rect(44, 11, 2, 2, 'k');
    k.rect(40, 15, 5, 1, 'k');
    return k.g;
  },

  /** Reveal: the glasses lying dark on the mat, no hologram, a cobweb. */
  dark: (kit) => {
    const k = kit(56, 40);
    k.layer((l) => {
      for (let j = 0; j < 14; j++)
        l.rect(12 - Math.floor(j * 0.8), 22 + j, 32 + Math.floor(j * 1.6), 1, 'M');
    });
    specs(k, 6, 12);
    k.rect(16, 14, 2, 2, 'M');
    k.rect(38, 14, 2, 2, 'M');
    return k.g;
  },
};

export default sprites;
