// Stromkoffer – a portable power station. Palette: scripts/game-icons.ts.
import type { Sprites } from '../tretstart-art.ts';

const sprites: Sprites = {
  /** The power station: handle, display with battery level, sockets. */
  koffer: (kit) => {
    const k = kit(54, 42);

    k.layer((l) => {
      l.rect(12, 3, 30, 4, 'D');
      l.rect(12, 3, 4, 10, 'D');
      l.rect(38, 3, 4, 10, 'D');
    });
    k.layer((l) => {
      l.rect(4, 11, 46, 26, 'm');
      l.rect(45, 11, 5, 26, 'M');
      l.rect(4, 34, 46, 3, 'd');
    });
    k.layer((l) => l.rect(8, 15, 16, 10, 'd'));
    for (const x of [10, 13, 16, 19]) k.rect(x, 17, 2, 6, 'g');
    for (const x of [31, 40])
      k.layer((l) => {
        l.disk(x, 20, 4, 'w', 'm');
      });
    for (const x of [31, 40]) {
      k.rect(x - 2, 19, 1, 2, 'k');
      k.rect(x + 1, 19, 1, 2, 'k');
    }
    for (const x of [9, 15, 21]) k.rect(x, 29, 4, 2, 'k');
    k.paste(35, 26, ['..yy', '.yy.', 'yyyy', '.yy.', 'yy..']);
    return k.g;
  },

  /** Sun over a solar panel. */
  sonne: (kit) => {
    const k = kit(48, 46);

    k.layer((l) => l.disk(34, 12, 7, 'y', 'Y'));
    for (const [x, y, a, b] of [
      [33, 1, 2, 2],
      [44, 11, 3, 2],
      [22, 11, 3, 2],
      [42, 2, 2, 2],
      [25, 3, 2, 2],
    ])
      k.rect(x, y, a, b, 'y');
    k.layer((l) => {
      for (let i = 0; i < 18; i++) l.rect(9 - Math.floor(i / 3), 23 + i, 32, 1, 'b');
    });
    for (let i = 0; i < 18; i++)
      for (const x of [8, 16, 24]) k.put(9 - Math.floor(i / 3) + x, 23 + i, 'w');
    k.rect(7, 29, 32, 1, 'w');
    k.rect(5, 35, 32, 1, 'w');
    return k.g;
  },

  /** The problem: a loud, smoking generator. */
  generator: (kit) => {
    const k = kit(54, 44);

    k.layer((l) => {
      l.disk(44, 8, 5, 'M');
      l.disk(49, 4, 3, 'M');
      l.disk(39, 13, 3, 'M');
    });
    k.layer((l) => {
      l.rect(4, 16, 36, 20, 'r');
      l.rect(4, 33, 36, 3, 'R');
      l.rect(12, 10, 16, 6, 'D');
      l.rect(36, 17, 4, 4, 'D');
    });
    k.layer((l) => l.disk(15, 26, 6, 'm', 'M'));
    k.disk(15, 26, 2, 'd');
    for (const y of [22, 25, 28]) k.rect(25, y, 11, 1, 'D');
    k.layer((l) => {
      l.rect(7, 37, 6, 4, 'd');
      l.rect(31, 37, 6, 4, 'd');
    });
    return k.g;
  },
};

export default sprites;
