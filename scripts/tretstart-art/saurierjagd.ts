// Saurierjagd – an online survival game: tribes hunt dinosaurs on an island. Palette: scripts/game-icons.ts.
import type { Sprites } from '../tretstart-art.ts';

const sprites: Sprites = {
  /** A green long-necked dinosaur with a little rider. */
  dino: (kit) => {
    const k = kit(56, 46);
    k.layer((l) => {
      l.rect(8, 22, 32, 14, 'g');
      l.rect(8, 32, 32, 4, 'G');
      for (let i = 0; i < 8; i++) l.rect(2 + i, 26 + Math.floor(i / 2), 7, 3, 'g');
      l.rect(12, 36, 6, 8, 'G');
      l.rect(30, 36, 6, 8, 'G');
      for (let i = 0; i < 14; i++) l.rect(34 + i, 22 - i, 5, 5, 'g');
      l.rect(44, 4, 10, 6, 'g');
      l.rect(44, 8, 10, 2, 'G');
    });
    k.put(50, 6, 'k');
    k.layer((l) => {
      l.disk(22, 12, 3, 's', 'S');
      l.rect(20, 7, 4, 2, 'N');
      l.rect(19, 15, 7, 7, 'n');
      l.rect(24, 15, 2, 7, 'N');
    });
    k.layer((l) => {
      for (let i = 0; i < 11; i++) l.put(26 + i, 21 - i, 'n');
      l.rect(36, 8, 3, 3, 'm');
    });
    return k.g;
  },

  /** Crafting: a stone spear and a hatchet. */
  spear: (kit) => {
    const k = kit(40, 40);
    k.layer((l) => {
      for (let i = 0; i < 26; i++) l.rect(6 + i, 33 - i, 2, 2, 'n');
      l.rect(30, 3, 7, 7, 'm');
      l.rect(34, 3, 3, 7, 'M');
    });
    k.layer((l) => {
      l.rect(8, 10, 2, 24, 'N');
      l.rect(3, 8, 9, 6, 'm');
      l.rect(3, 12, 9, 2, 'M');
    });
    return k.g;
  },

  /** A tribe's tent with a fire. */
  tent: (kit) => {
    const k = kit(44, 40);
    k.layer((l) => {
      for (let i = 0; i < 26; i++)
        l.rect(16 - Math.floor(i / 2), 8 + i, 2 + i, 1, i % 6 < 3 ? 'n' : 'N');
      l.rect(14, 26, 5, 8, 'D');
      l.rect(15, 3, 1, 6, 'N');
      l.rect(19, 3, 1, 6, 'N');
    });
    k.layer((l) => {
      l.rect(30, 32, 10, 3, 'N');
      l.rect(32, 24, 6, 8, 'o');
      l.rect(33, 21, 4, 6, 'y');
      l.put(34, 19, 'r');
    });
    return k.g;
  },

  /** The reveal: dinosaur bones in the sand, an empty island. */
  bones: (kit) => {
    const k = kit(56, 36);
    k.layer((l) => {
      l.rect(2, 26, 52, 8, 'y');
      l.rect(2, 31, 52, 3, 'Y');
    });
    k.layer((l) => {
      l.rect(10, 14, 30, 3, 'w');
      for (let i = 0; i < 5; i++) l.rect(14 + i * 5, 17, 2, 9 - Math.abs(2 - i), 'w');
      l.rect(40, 10, 10, 7, 'w');
      l.rect(46, 10, 4, 7, 'm');
      l.rect(4, 15, 6, 2, 'w');
    });
    k.put(43, 12, 'k');
    return k.g;
  },
};

export default sprites;
