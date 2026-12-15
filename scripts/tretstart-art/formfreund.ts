// Formfreund – a sleek, easy consumer 3D printer with its own model library.
// Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** The sleek printer: white rounded body, open print area with a small part, top left (x, y), 36 × 40. */
function printer(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x + 2, y, 32, 40, 'w');
    l.rect(x, y + 2, 36, 36, 'w');
    l.rect(x + 30, y + 2, 6, 36, 'm');
    l.rect(x + 2, y + 34, 32, 6, 'm');
  });
  k.layer((l) => {
    l.rect(x + 5, y + 8, 22, 22, 'D');
    l.rect(x + 5, y + 26, 22, 4, 'd');
  });
  k.layer((l) => {
    l.rect(x + 12, y + 8, 8, 5, 'c');
    l.rect(x + 15, y + 13, 2, 3, 'M');
  });
  k.layer((l) => {
    l.rect(x + 11, y + 21, 10, 5, 'p');
    l.rect(x + 13, y + 18, 6, 3, 'p');
    l.rect(x + 18, y + 18, 3, 8, 'P');
  });
  k.rect(x + 8, y + 3, 10, 2, 'c');
  k.put(x + 25, y + 4, 'g');
}

const sprites: Sprites = {
  printer: (kit) => {
    const k = kit(44, 48);
    printer(k, 4, 4);
    return k.g;
  },

  /** The problem: an open-frame kit printer drowning in cables. */
  wires: (kit) => {
    const k = kit(54, 44);
    k.layer((l) => {
      l.rect(6, 4, 4, 34, 'M');
      l.rect(40, 4, 4, 34, 'M');
      l.rect(6, 4, 38, 4, 'M');
      l.rect(4, 36, 44, 4, 'D');
    });
    k.layer((l) => {
      l.rect(10, 16, 30, 2, 'm');
      l.rect(20, 12, 8, 8, 'D');
    });
    (['r', 'b', 'y'] as const).forEach((c, i) =>
      k.layer((l) => {
        for (let x = 24; x < 50; x++) {
          const t = (x - 24) / 26;
          l.rect(x, 18 + i * 3 + Math.round(Math.sin(t * Math.PI) * (10 + i * 3)), 2, 2, c);
        }
      }),
    );
    k.layer((l) => l.rect(46, 14, 6, 8, 'D'));
    return k.g;
  },

  /** A tablet with a grid of ready models (the library). */
  library: (kit) => {
    const k = kit(44, 36);
    k.layer((l) => {
      l.rect(3, 3, 38, 30, 'D');
    });
    k.layer((l) => l.rect(6, 6, 32, 24, 'w'));
    const tiles: [number, number, string][] = [
      [8, 8, 'p'],
      [18, 8, 'c'],
      [28, 8, 'y'],
      [8, 19, 'g'],
      [18, 19, 'o'],
      [28, 19, 'b'],
    ];
    for (const [x, y, c] of tiles) k.layer((l) => l.rect(x, y, 8, 9, c));
    return k.g;
  },

  /** Step 3: a little printed dinosaur toy. */
  toy: (kit) => {
    const k = kit(40, 34);
    k.layer((l) => {
      l.rect(10, 12, 18, 10, 'p');
      l.rect(26, 4, 8, 10, 'p');
      l.rect(4, 16, 8, 4, 'p');
      l.rect(12, 22, 4, 8, 'P');
      l.rect(22, 22, 4, 8, 'P');
      l.rect(10, 20, 18, 2, 'P');
    });
    k.rect(30, 6, 2, 2, 'k');
    for (let x = 13; x < 26; x += 4) k.rect(x, 9, 2, 3, 'y');
    return k.g;
  },

  /** Reveal: the printer frozen in a block of ice. */
  frozen: (kit) => {
    const k = kit(56, 56);
    k.layer((l) => {
      l.rect(3, 3, 50, 50, 'l');
      l.rect(45, 3, 8, 50, 'c');
      l.rect(3, 47, 50, 6, 'c');
    });
    printer(k, 10, 8);
    // icy glints over the printer
    k.rect(6, 6, 8, 2, 'w');
    k.rect(6, 8, 2, 6, 'w');
    k.rect(40, 40, 2, 4, 'w');
    k.rect(38, 44, 4, 1, 'w');
    for (const [x, y] of [
      [20, 20],
      [24, 30],
      [33, 14],
    ])
      k.put(x, y, 'l');
    return k.g;
  },
};

export default sprites;
