// Blechheld – a crowdfunded retro robot action game. Palette: scripts/game-icons.ts.
import type { Sprites } from '../tretstart-art.ts';

const sprites: Sprites = {
  /** The hero: a small blue robot with a helmet and an arm cannon. */
  robot: (kit) => {
    const k = kit(40, 46);
    k.layer((l) => {
      l.rect(11, 30, 7, 12, 'r');
      l.rect(21, 30, 7, 12, 'r');
      l.rect(9, 39, 10, 5, 'R');
      l.rect(20, 39, 10, 5, 'R');
    });
    k.layer((l) => {
      l.rect(10, 18, 19, 13, 'o');
      l.rect(25, 18, 4, 13, 'O');
      l.rect(15, 22, 9, 4, 'w');
    });
    k.layer((l) => {
      l.rect(28, 19, 9, 7, 'r');
      l.rect(28, 24, 9, 2, 'R');
      l.rect(36, 20, 2, 5, 'D');
    });
    k.layer((l) => {
      l.rect(9, 3, 19, 16, 'r');
      l.rect(24, 3, 4, 16, 'R');
      l.rect(12, 8, 13, 9, 's');
      l.rect(22, 8, 3, 9, 'S');
      l.rect(17, 1, 3, 3, 'o');
    });
    k.paste(14, 10, ['w..w', 'k..k']);
    k.rect(15, 14, 7, 1, 'S');
    return k.g;
  },

  /** An old game cartridge: the classics nobody makes any more. */
  cartridge: (kit) => {
    const k = kit(36, 40);
    k.layer((l) => {
      l.rect(4, 4, 28, 32, 'm');
      l.rect(28, 4, 4, 32, 'M');
      l.rect(4, 4, 28, 3, 'M');
      for (let x = 8; x < 28; x += 3) l.rect(x, 32, 2, 4, 'y');
    });
    k.layer((l) => {
      l.rect(8, 10, 19, 18, 'u');
      l.rect(24, 10, 3, 18, 'U');
      l.disk(17, 18, 5, 'b', 'B');
      l.rect(15, 15, 4, 2, 'w');
    });
    return k.g;
  },

  /** A gamepad. */
  gamepad: (kit) => {
    const k = kit(46, 28);
    k.layer((l) => {
      l.rect(4, 6, 38, 16, 'D');
      l.disk(9, 14, 7, 'D');
      l.disk(37, 14, 7, 'D');
      l.rect(4, 19, 38, 3, 'd');
    });
    k.layer((l) => {
      l.rect(8, 12, 9, 3, 'm');
      l.rect(11, 9, 3, 9, 'm');
    });
    k.layer((l) => l.disk(33, 15, 2.2, 'r', 'R'));
    k.layer((l) => l.disk(38, 11, 2.2, 'y', 'Y'));
    k.rect(20, 13, 3, 1, 'M');
    k.rect(25, 13, 3, 1, 'M');
    return k.g;
  },

  /** The reveal: a calendar with three crossed-out dates. */
  calendar: (kit) => {
    const k = kit(44, 44);
    k.layer((l) => {
      l.rect(4, 6, 36, 34, 'w');
      l.rect(36, 6, 4, 34, 'm');
      l.rect(4, 6, 36, 8, 'r');
      l.rect(36, 6, 4, 8, 'R');
      l.rect(11, 3, 3, 6, 'M');
      l.rect(30, 3, 3, 6, 'M');
    });
    for (let r = 0; r < 4; r++)
      for (let c = 0; c < 5; c++) k.rect(7 + c * 6, 17 + r * 6, 4, 4, 'm');
    for (const [c, r] of [
      [1, 0],
      [3, 1],
      [2, 3],
    ]) {
      const x = 6 + c * 6;
      const y = 16 + r * 6;
      k.paste(x, y, ['r....r', '.r..r.', '..rr..', '..rr..', '.r..r.', 'r....r']);
    }
    return k.g;
  },
};

export default sprites;
