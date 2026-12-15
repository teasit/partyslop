// Rundlauf – an omnidirectional VR treadmill: a slippery bowl with a waist ring. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** Player in a VR headset, walking, top left at (x, y), 14 × 30. */
function walker(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.disk(x + 7, y + 4, 4, 's', 'S');
    l.rect(x + 3, y, 9, 2, 'N');
    l.rect(x + 2, y + 9, 10, 10, 'g');
    l.rect(x + 10, y + 9, 2, 10, 'G');
    l.rect(x + 3, y + 19, 3, 9, 'b');
    l.rect(x + 8, y + 19, 3, 9, 'b');
    l.rect(x + 9, y + 22, 3, 3, 'B');
  });
  k.layer((l) => {
    l.rect(x + 3, y + 3, 9, 4, 'D');
    l.rect(x + 4, y + 4, 7, 2, 'c');
  });
}

/** A walker standing in the bowl, held by the waist ring; top left at (x, y), 40 × 40. */
function rig(k: Kit, x: number, y: number) {
  k.layer((l) => {
    for (let j = 0; j < 7; j++) {
      const inset = Math.round(j * j * 0.2);
      l.rect(x + inset, y + 32 + j, 40 - 2 * inset, 1, j < 2 ? 'm' : 'D');
    }
  });
  k.layer((l) => {
    l.rect(x + 3, y + 18, 3, 15, 'M');
    l.rect(x + 34, y + 18, 3, 15, 'M');
  });
  walker(k, x + 13, y + 3);
  k.layer((l) => {
    l.rect(x + 2, y + 17, 36, 3, 'o');
    l.rect(x + 2, y + 19, 36, 1, 'O');
  });
}

const sprites: Sprites = {
  bowl: (kit) => {
    const k = kit(48, 46);
    rig(k, 4, 3);
    return k.g;
  },

  /** A low-friction overshoe. */
  shoe: (kit) => {
    const k = kit(40, 24);
    k.layer((l) => {
      l.rect(4, 6, 14, 10, 'u');
      l.rect(4, 10, 32, 7, 'u');
      l.rect(4, 15, 32, 2, 'U');
      l.rect(4, 17, 33, 3, 'w');
      l.rect(4, 19, 33, 1, 'm');
      l.rect(8, 8, 8, 2, 'U');
    });
    k.paste(22, 21, ['www...www..', '...........']);
    return k.g;
  },

  /** The problem: someone on a sofa with a game pad. */
  couch: (kit) => {
    const k = kit(52, 40);
    k.layer((l) => {
      l.rect(4, 14, 44, 12, 'r');
      l.rect(4, 22, 44, 4, 'R');
    });
    k.layer((l) => {
      l.disk(24, 11, 4, 's', 'S');
      l.rect(21, 7, 7, 2, 'N');
      l.rect(19, 16, 11, 10, 'b');
      l.rect(28, 16, 2, 10, 'B');
      l.rect(30, 22, 6, 4, 'd');
    });
    k.layer((l) => {
      l.rect(2, 18, 6, 16, 'r');
      l.rect(44, 18, 6, 16, 'r');
      l.rect(6, 26, 40, 8, 'r');
      l.rect(6, 30, 40, 4, 'R');
    });
    k.layer((l) => l.rect(22, 20, 8, 3, 'D'));
    return k.g;
  },

  /** The reveal: four bowls side by side in an arcade, under a sign. */
  arcade: (kit) => {
    const k = kit(96, 60);
    k.layer((l) => {
      l.rect(18, 2, 60, 10, 'u');
      l.rect(18, 10, 60, 2, 'U');
    });
    for (const x of [24, 36, 48, 60, 72]) k.paste(x - 2, 5, ['.y.', 'yyy', '.y.']);
    rig(k, 4, 16);
    rig(k, 52, 16);
    return k.g;
  },
};

export default sprites;
