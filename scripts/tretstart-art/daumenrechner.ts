// Daumenrechner – a handheld gaming PC with gamepad controls. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** The handheld: wide body, screen in the middle, sticks and buttons left and right; 56 × 28 at (x, y). */
function handheld(k: Kit, x: number, y: number, screen = 'b') {
  k.layer((l) => {
    l.disk(x + 10, y + 14, 10, 'd');
    l.disk(x + 45, y + 14, 10, 'd');
    l.rect(x + 10, y + 2, 35, 22, 'd');
    l.rect(x + 10, y + 20, 35, 4, 'D');
  });
  k.layer((l) => {
    l.rect(x + 15, y + 5, 26, 15, screen);
    l.rect(x + 15, y + 16, 26, 4, screen === 'b' ? 'B' : 'M');
  });
  k.layer((l) => {
    l.disk(x + 8, y + 10, 3, 'M');
    l.disk(x + 47, y + 17, 3, 'M');
  });
  k.rect(x + 6, y + 17, 5, 1, 'w');
  k.rect(x + 8, y + 15, 1, 5, 'w');
  for (const [dx, dy, c] of [
    [47, 7, 'g'],
    [50, 10, 'r'],
    [44, 10, 'b'],
    [47, 13, 'y'],
  ] as const)
    k.rect(x + dx, y + dy, 2, 2, c);
}

const sprites: Sprites = {
  handheld: (kit) => {
    const k = kit(62, 34);
    handheld(k, 3, 3);
    k.paste(21, 11, ['....g.....', '...ggg....', '..ggggg.y.', 'ggggggggyy']);
    return k.g;
  },

  /** The problem: a big gaming PC tower with a monitor, stuck on a desk. */
  tower: (kit) => {
    const k = kit(56, 46);
    k.layer((l) => {
      l.rect(2, 34, 52, 4, 'n');
      l.rect(2, 36, 52, 2, 'N');
      l.rect(6, 38, 3, 6, 'N');
      l.rect(47, 38, 3, 6, 'N');
    });
    k.layer((l) => {
      l.rect(4, 6, 28, 20, 'd');
      l.rect(6, 8, 24, 16, 'b');
      l.rect(15, 26, 6, 8, 'D');
    });
    k.layer((l) => {
      l.rect(36, 4, 16, 30, 'D');
      l.rect(38, 8, 12, 2, 'u');
      l.rect(38, 12, 12, 2, 'c');
      l.disk(44, 26, 3, 'd');
    });
    return k.g;
  },

  /** A stack of game boxes. */
  games: (kit) => {
    const k = kit(40, 38);
    const colors = [
      ['r', 'R'],
      ['g', 'G'],
      ['b', 'B'],
      ['o', 'O'],
    ];
    colors.forEach(([c, C], i) =>
      k.layer((l) => {
        l.rect(4 + (i % 2) * 3, 28 - i * 8, 30, 7, c);
        l.rect(4 + (i % 2) * 3, 33 - i * 8, 30, 2, C);
        l.rect(8 + (i % 2) * 3, 30 - i * 8, 10, 2, 'w');
      }),
    );
    return k.g;
  },

  /** The reveal: the handheld as a grey prototype, taped off. */
  dust: (kit) => {
    const k = kit(64, 40);
    handheld(k, 4, 8, 'm');
    k.layer((l) => {
      for (let i = 0; i < 30; i++)
        l.rect(10 + i * 1.2, 32 - Math.floor(i * 0.6), 3, 4, i % 6 < 3 ? 'y' : 'd');
    });
    return k.g;
  },
};

export default sprites;
