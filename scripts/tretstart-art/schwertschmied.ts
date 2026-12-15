// Schwertschmied – a realistic medieval open-world role-playing game. Palette: scripts/game-icons.ts.
import type { Sprites } from '../tretstart-art.ts';

const sprites: Sprites = {
  /** A plain longsword on an anvil – no magic glow. */
  sword: (kit) => {
    const k = kit(48, 46);
    k.layer((l) => {
      l.rect(10, 30, 28, 6, 'D');
      l.rect(4, 30, 8, 3, 'D');
      l.rect(16, 36, 16, 4, 'd');
      l.rect(12, 40, 24, 4, 'D');
    });
    k.layer((l) => {
      for (let i = 0; i < 26; i++)
        l.rect(8 + i, 24 - Math.floor(i * 0.7), 3, 2, i % 9 === 0 ? 'M' : 'm');
      l.rect(34, 2, 2, 12, 'y');
      l.rect(30, 6, 10, 2, 'Y');
    });
    k.layer((l) => {
      l.rect(36, 0, 3, 4, 'n');
      l.put(37, 0, 'N');
    });
    return k.g;
  },

  /** A knight in mail with a tabard, no fantasy armour. */
  knight: (kit) => {
    const k = kit(32, 44);
    k.layer((l) => {
      l.rect(9, 14, 14, 20, 'm');
      l.rect(11, 16, 10, 16, 'r');
      l.rect(18, 16, 3, 16, 'R');
      l.rect(15, 16, 2, 16, 'y');
      l.rect(11, 34, 4, 8, 'D');
      l.rect(17, 34, 4, 8, 'D');
      l.rect(10, 2, 12, 12, 'm');
      l.rect(18, 2, 4, 12, 'M');
      l.rect(12, 7, 8, 1, 'k');
      l.rect(15, 8, 2, 4, 'k');
    });
    k.layer((l) => {
      l.rect(25, 4, 2, 32, 'n');
      l.rect(23, 4, 6, 3, 'M');
    });
    return k.g;
  },

  /** The reveal: a castle with a flag – the studio now belongs to a bigger house. */
  castle: (kit) => {
    const k = kit(52, 44);
    k.layer((l) => {
      l.rect(2, 34, 48, 8, 'g');
      l.rect(2, 39, 48, 3, 'G');
    });
    k.layer((l) => {
      l.rect(14, 14, 24, 20, 'm');
      l.rect(33, 14, 5, 20, 'M');
      l.rect(6, 8, 9, 26, 'm');
      l.rect(37, 8, 9, 26, 'M');
      for (const x of [6, 11, 37, 42]) l.rect(x, 5, 3, 3, 'm');
      l.rect(22, 22, 8, 12, 'n');
    });
    k.layer((l) => {
      l.rect(25, 2, 1, 12, 'N');
      l.rect(26, 2, 8, 5, 'y');
    });
    return k.g;
  },
};

export default sprites;
