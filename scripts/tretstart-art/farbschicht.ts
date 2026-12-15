// Farbschicht – an enclosed, self-calibrating multi-colour 3D printer. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** A filament spool seen from the side, centre (cx, cy). */
function spool(k: Kit, cx: number, cy: number, c: string, C: string) {
  k.layer((l) => {
    l.disk(cx, cy, 6, c, C);
    l.disk(cx, cy, 2.5, 'w', 'm');
  });
}

/** The enclosed printer, top left at (x, y), 40 × 44. */
function printer(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x, y, 40, 44, 'D');
    l.rect(x + 34, y, 6, 44, 'd');
  });
  k.layer((l) => {
    l.rect(x + 4, y + 4, 28, 30, 'l');
    l.rect(x + 4, y + 30, 28, 4, 'c');
  });
  k.rect(x + 6, y + 6, 2, 10, 'w');
  // print head and a colourful part on the bed
  k.layer((l) => {
    l.rect(x + 4, y + 9, 28, 2, 'M');
    l.rect(x + 14, y + 8, 8, 7, 'm');
    l.rect(x + 20, y + 8, 2, 7, 'M');
  });
  k.layer((l) => {
    l.rect(x + 12, y + 25, 12, 5, 'g');
    l.rect(x + 14, y + 22, 8, 3, 'y');
    l.rect(x + 16, y + 19, 4, 3, 'r');
  });
  k.layer((l) => l.rect(x + 4, y + 30, 28, 2, 'M'));
  // touchscreen
  k.layer((l) => {
    l.rect(x + 8, y + 37, 14, 5, 'b');
    l.rect(x + 9, y + 38, 3, 1, 'w');
  });
  k.put(x + 28, y + 39, 'g');
}

const sprites: Sprites = {
  box: (kit) => {
    const k = kit(48, 52);
    printer(k, 4, 4);
    return k.g;
  },

  /** Four spools in a tray: the multi-colour material system. */
  spools: (kit) => {
    const k = kit(56, 28);
    k.layer((l) => {
      l.rect(2, 12, 52, 13, 'm');
      l.rect(2, 22, 52, 3, 'M');
    });
    spool(k, 10, 12, 'r', 'R');
    spool(k, 22, 12, 'y', 'Y');
    spool(k, 34, 12, 'b', 'B');
    spool(k, 46, 12, 'g', 'G');
    return k.g;
  },

  /** The problem: a failed print – a tangle of filament "spaghetti" on the bed. */
  spaghetti: (kit) => {
    const k = kit(56, 40);
    k.layer((l) => {
      l.rect(4, 30, 48, 5, 'm');
      l.rect(4, 33, 48, 2, 'M');
    });
    k.layer((l) => {
      l.rect(18, 22, 10, 8, 'o');
      l.rect(25, 22, 3, 8, 'O');
    });
    for (let i = 0; i < 5; i++)
      for (let t = 0; t < 6.3; t += 0.05) {
        const x = 12 + i * 7 + Math.cos(t) * 7;
        const y = 15 + (i % 2) * 5 + Math.sin(t) * 5;
        k.rect(x, y, 2, 1, i % 2 ? 'O' : 'o');
      }
    return k.g;
  },

  /** Step 3: a multi-colour printed parrot in one go. */
  parrot: (kit) => {
    const k = kit(36, 44);
    k.layer((l) => {
      l.rect(8, 36, 20, 5, 'n');
      l.rect(16, 30, 2, 6, 'N');
    });
    k.layer((l) => {
      l.disk(18, 22, 8, 'r', 'R');
      l.disk(20, 11, 6, 'r', 'R');
      l.rect(9, 20, 6, 10, 'b');
      l.rect(12, 26, 4, 8, 'y');
    });
    k.layer((l) => {
      l.rect(25, 10, 4, 3, 'y');
      l.rect(25, 13, 3, 2, 'Y');
    });
    k.rect(20, 9, 2, 2, 'k');
    return k.g;
  },

  /** Reveal: the printer wearing a golden crown. */
  crown: (kit) => {
    const k = kit(52, 60);
    printer(k, 6, 14);
    k.layer((l) => {
      l.rect(12, 8, 28, 7, 'y');
      l.rect(12, 13, 28, 2, 'Y');
      l.paste(12, 2, [
        'y............y.............y',
        'yy..........yyy...........yy',
        'yyy........yyyyy.........yyy',
        'yyyy......yyyyyyy.......yyyy',
        'yyyyy....yyyyyyyyy.....yyyyy',
        'yyyyyy..yyyyyyyyyyy...yyyyyy',
      ]);
    });
    k.rect(19, 10, 2, 2, 'r');
    k.rect(25, 10, 2, 2, 'b');
    k.rect(31, 10, 2, 2, 'g');
    for (const [x, y] of [
      [4, 4],
      [46, 6],
      [3, 20],
    ])
      k.put(x, y, '^');
    return k.g;
  },
};

export default sprites;
