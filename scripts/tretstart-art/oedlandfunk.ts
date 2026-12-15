// Ödlandfunk – a post-apocalyptic role-playing game sequel. Palette: scripts/game-icons.ts.
import type { Sprites } from '../tretstart-art.ts';
import { person, coin } from './_parts.ts';

const sprites: Sprites = {
  /** A rusty field radio in the desert with an antenna and a sun. */
  radio: (kit) => {
    const k = kit(52, 44);
    k.layer((l) => l.disk(41, 9, 6, 'y', 'o'));
    k.layer((l) => {
      l.rect(2, 34, 48, 8, 'y');
      l.rect(2, 39, 48, 3, 'Y');
    });
    k.layer((l) => {
      l.rect(9, 14, 30, 22, 'n');
      l.rect(34, 14, 5, 22, 'N');
      l.rect(12, 17, 12, 12, 'D');
      l.rect(27, 18, 5, 3, 'o');
      l.rect(27, 24, 5, 3, 'O');
      l.rect(12, 31, 20, 2, 'N');
    });
    for (let y = 19; y < 28; y += 2) k.rect(13, y, 10, 1, 'M');
    k.layer((l) => {
      for (let i = 0; i < 12; i++) l.put(14 - Math.floor(i / 3), 13 - i, 'm');
      l.rect(9, 0, 3, 2, 'r');
    });
    return k.g;
  },

  /** A ranger with a gas mask and a rifle. */
  ranger: (kit) => {
    const k = kit(30, 38);
    person(k, 9, 12, 'n', 'N');
    k.layer((l) => {
      l.rect(11, 9, 8, 4, 'N');
      l.rect(9, 11, 12, 2, 'N');
      l.rect(13, 16, 4, 2, 'm');
    });
    k.layer((l) => {
      l.rect(3, 22, 22, 2, 'D');
      l.rect(3, 22, 5, 4, 'N');
    });
    return k.g;
  },

  /** A small heap of coins: a share of the profit. */
  coins: (kit) => {
    const k = kit(36, 30);
    coin(k, 11, 18, 7);
    coin(k, 24, 18, 7);
    coin(k, 18, 10, 7);
    return k.g;
  },

  /** The reveal: a handshake over a contract. */
  handshake: (kit) => {
    const k = kit(56, 40);
    k.layer((l) => {
      l.rect(16, 24, 24, 14, 'w');
      l.rect(36, 24, 4, 14, 'm');
      for (let y = 28; y < 36; y += 3) l.rect(19, y, 14, 1, 'M');
    });
    k.layer((l) => {
      l.rect(2, 10, 12, 10, 'b');
      l.rect(2, 17, 12, 3, 'B');
      l.rect(42, 10, 12, 10, 'D');
      l.rect(42, 17, 12, 3, 'd');
    });
    k.layer((l) => {
      l.rect(14, 10, 16, 9, 's');
      l.rect(14, 17, 16, 2, 'S');
      l.rect(26, 8, 16, 9, 's');
      l.rect(26, 15, 16, 2, 'S');
      for (const x of [29, 32, 35]) l.rect(x, 8, 1, 7, 'S');
    });
    return k.g;
  },
};

export default sprites;
