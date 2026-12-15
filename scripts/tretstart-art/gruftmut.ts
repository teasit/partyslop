// Gruftmut – a dark dungeon role-playing game where heroes get stressed. Palette: scripts/game-icons.ts.
import type { Sprites } from '../tretstart-art.ts';
import { coin } from './_parts.ts';

const sprites: Sprites = {
  /** A burning torch on a dark stone wall. */
  torch: (kit) => {
    const k = kit(44, 48);
    k.layer((l) => {
      l.rect(2, 2, 40, 44, 'd');
      for (let y = 2; y < 46; y += 8)
        for (let x = (y / 8) % 2 ? 2 : 8; x < 42; x += 12) l.rect(x, y, 11, 7, 'D');
    });
    k.layer((l) => {
      l.rect(19, 22, 6, 20, 'n');
      l.rect(23, 22, 2, 20, 'N');
      l.rect(17, 20, 10, 3, 'M');
    });
    k.layer((l) => {
      l.disk(22, 14, 6, 'o', 'O');
      l.disk(22, 15, 3.5, 'y');
      l.rect(21, 4, 2, 5, 'o');
    });
    return k.g;
  },

  /** A frightened hero: helmet, sweat drop, a stress bar above. */
  hero: (kit) => {
    const k = kit(32, 42);
    k.layer((l) => {
      l.rect(4, 0, 24, 5, 'D');
      l.rect(5, 1, 14, 3, 'u');
    });
    k.layer((l) => {
      l.rect(8, 22, 16, 13, 'r');
      l.rect(20, 22, 4, 13, 'R');
      l.rect(10, 35, 4, 5, 'd');
      l.rect(18, 35, 4, 5, 'd');
      l.disk(16, 16, 6, 's', 'S');
      l.rect(9, 10, 14, 4, 'm');
      l.rect(19, 10, 4, 4, 'M');
    });
    k.paste(12, 15, ['w..w', 'k..k']);
    k.rect(13, 19, 6, 1, 'k');
    k.layer((l) => l.rect(25, 13, 2, 3, 'c'));
    return k.g;
  },

  /** The reveal: an open treasure chest full of gold. */
  chest: (kit) => {
    const k = kit(48, 40);
    k.layer((l) => {
      l.rect(6, 6, 36, 10, 'n');
      l.rect(6, 6, 36, 3, 'N');
    });
    coin(k, 14, 18, 5);
    coin(k, 24, 16, 5);
    coin(k, 34, 18, 5);
    k.layer((l) => {
      l.rect(4, 20, 40, 17, 'n');
      l.rect(38, 20, 6, 17, 'N');
      l.rect(4, 26, 40, 2, 'y');
      l.rect(20, 24, 8, 7, 'y');
      l.rect(23, 27, 2, 2, 'k');
    });
    return k.g;
  },
};

export default sprites;
