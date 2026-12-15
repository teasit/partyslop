// Kippflieger – a drone steered by tilting the phone; later a passenger drone. Palette: scripts/game-icons.ts.
import type { Sprites } from '../tretstart-art.ts';
import { person } from './_parts.ts';

const sprites: Sprites = {
  /** The small white drone with four rotors. */
  drohne: (kit) => {
    const k = kit(62, 34);

    k.layer((l) => {
      l.rect(10, 13, 42, 3, 'm');
      l.rect(9, 8, 3, 8, 'M');
      l.rect(50, 8, 3, 8, 'M');
    });
    k.layer((l) => {
      l.rect(3, 6, 15, 2, 'c');
      l.rect(44, 6, 15, 2, 'c');
    });
    k.layer((l) => {
      l.disk(31, 14, 8, 'w', 'm');
      l.rect(23, 13, 16, 5, 'w');
    });
    k.rect(27, 10, 8, 2, 'r');
    k.layer((l) => {
      l.rect(21, 21, 2, 8, 'M');
      l.rect(39, 21, 2, 8, 'M');
      l.rect(18, 29, 26, 2, 'M');
    });
    k.layer((l) => l.rect(27, 21, 8, 6, 'D'));
    k.disk(31, 24, 2, 'b');
    return k.g;
  },

  /** Phone app: a map with a target. */
  handy: (kit) => {
    const k = kit(26, 42);
    k.layer((l) => {
      l.rect(4, 2, 18, 38, 'D');
      l.rect(6, 6, 14, 27, 'b');
      l.rect(11, 4, 4, 1, 'M');
      l.disk(13, 36.5, 1.6, 'M');
    });
    k.rect(6, 6, 14, 27, 'g');
    k.rect(6, 18, 14, 3, 'w');
    k.rect(11, 6, 3, 27, 'w');
    k.rect(15, 22, 5, 6, 'c');
    k.layer((l) => {
      l.disk(13, 13, 3.5, 'r', 'R');
      l.rect(12, 16, 2, 4, 'r');
    });
    k.rect(12, 12, 2, 2, 'w');
    return k.g;
  },

  /** The problem: a remote full of sticks and buttons. */
  fernbedienung: (kit) => {
    const k = kit(52, 38);

    k.layer((l) => {
      l.rect(11, 2, 1, 10, 'm');
      l.rect(40, 2, 1, 10, 'm');
    });
    k.layer((l) => {
      l.rect(4, 11, 44, 22, 'D');
      l.rect(4, 30, 44, 3, 'k');
    });
    for (const x of [13, 38]) {
      k.layer((l) => l.disk(x, 21, 5, 'M', 'd'));
      k.disk(x, 20, 2, 'w');
    }
    for (let y = 14; y < 29; y += 4)
      for (let x = 20; x < 32; x += 4)
        k.rect(x, y, 2, 2, ['r', 'y', 'g', 'c'][(x + y) % 4 === 0 ? 0 : ((x / 4 + y) % 4) | 0]);
    return k.g;
  },

  /** The reveal: a passenger drone with a person inside. */
  taxi: (kit) => {
    const k = kit(66, 48);

    k.layer((l) => {
      l.rect(8, 32, 50, 3, 'M');
      l.rect(9, 27, 2, 6, 'm');
      l.rect(55, 27, 2, 6, 'm');
    });
    k.layer((l) => {
      l.rect(2, 25, 17, 2, 'c');
      l.rect(47, 25, 17, 2, 'c');
    });
    k.layer((l) => {
      l.disk(33, 22, 16, 'w', 'm');
      l.rect(17, 34, 32, 8, '.');
    });
    k.layer((l) => {
      l.disk(33, 20, 12, 'l', 'c');
      l.rect(20, 29, 26, 6, '.');
    });
    person(k, 28, 13, 'o', 'O');
    k.layer((l) => l.rect(19, 29, 28, 7, 'w'));
    k.rect(19, 33, 28, 3, 'b');
    k.layer((l) => {
      l.rect(21, 37, 2, 6, 'M');
      l.rect(43, 37, 2, 6, 'M');
      l.rect(17, 43, 32, 2, 'M');
    });
    return k.g;
  },
};

export default sprites;
