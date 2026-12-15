// Nusslaib – ripened cheese alternative made from cashews. Palette: scripts/game-icons.ts.
import type { Sprites } from '../tretstart-art.ts';

const sprites: Sprites = {
  /** Round loaf with a wedge cut out. */
  wheel: (kit) => {
    const k = kit(52, 38);
    k.layer((l) => {
      for (let y = 0; y < 24; y++)
        for (let x = 2; x < 50; x++) {
          const e = ((x + 0.5 - 26) / 24) ** 2 + ((y + 0.5 - 12) / 10) ** 2;
          if (e < 1) l.put(x, y, 'w');
        }
      for (let x = 2; x < 50; x++) {
        const b = 12 + Math.round(10 * Math.sqrt(Math.max(0, 1 - ((x + 0.5 - 26) / 24) ** 2)));
        l.rect(x, b, 1, 11, x > 38 ? 'M' : 'm');
      }
    });
    k.layer((l) => {
      for (let j = 0; j < 12; j++) l.rect(26 - j, 11 + j, 1 + j * 2, 1, 'y');
      l.rect(15, 23, 23, 9, 'y');
      l.rect(33, 23, 5, 9, 'Y');
    });
    k.disk(21, 27, 1.5, 'Y');
    k.disk(28, 29, 1.5, 'Y');
    return k.g;
  },

  /** The problem: a cow with a stop sign – no milk, please. */
  cow: (kit) => {
    const k = kit(54, 40);
    k.layer((l) => {
      l.rect(6, 12, 28, 15, 'w');
      for (const x of [8, 14, 25, 30]) l.rect(x, 27, 3, 9, 'm');
      l.rect(12, 13, 8, 6, 'd');
      l.rect(25, 18, 6, 5, 'd');
      l.rect(18, 27, 5, 3, 'p');
    });
    k.layer((l) => {
      l.rect(31, 5, 11, 12, 'w');
      l.rect(31, 14, 13, 6, 'p');
      l.rect(29, 6, 3, 3, 'd');
      l.rect(41, 6, 3, 3, 'd');
    });
    k.put(35, 9, 'k');
    k.put(39, 9, 'k');
    k.put(36, 17, 'P');
    k.put(40, 17, 'P');
    k.layer((l) => {
      l.disk(45, 29, 8, 'r', 'R');
      l.rect(40, 28, 10, 3, 'w');
    });
    return k.g;
  },

  /** Three curved cashews. */
  nut: (kit) => {
    const k = kit(44, 36);
    const nut = (x: number, y: number) =>
      k.layer((l) =>
        l.paste(x, y, [
          '...yyyyyy....',
          '.yyyyyyyyyy..',
          'yyywyyyyyyYy.',
          'yywyyYYYyyyYy',
          'yyyyY...yyyYY',
          'yyyY.....yyYY',
          '.yyy.....yYY.',
          '..YY....YYY..',
        ]),
      );
    nut(3, 4);
    nut(25, 9);
    nut(13, 22);
    return k.g;
  },

  /** Steel vat in which the cashew mass ripens. */
  vat: (kit) => {
    const k = kit(42, 44);
    k.layer((l) => {
      for (const x of [8, 30]) l.rect(x, 34, 4, 7, 'd');
      l.rect(5, 12, 32, 23, 'm');
      l.rect(30, 12, 7, 23, 'M');
      l.rect(3, 9, 36, 4, 'y');
      l.rect(3, 12, 36, 2, 'M');
      l.rect(9, 19, 3, 11, 'w');
    });
    k.layer((l) => {
      l.disk(22, 25, 5, 'w');
      l.rect(21, 22, 1, 4, 'r');
    });
    for (const [x, y] of [
      [12, 5],
      [21, 3],
      [29, 6],
    ])
      k.disk(x, y, 2, 'Y');
    return k.g;
  },
};

export default sprites;
