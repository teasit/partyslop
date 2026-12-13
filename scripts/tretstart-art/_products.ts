// Sprites of the Tretstart products (one export per product id, picked up by the files that
// re-export them). Palette: scripts/game-icons.ts.
import type { Kit, Sprites } from '../tretstart-art.ts';
import { pizza } from './_parts.ts';

/** A sponge block, top left (x, y), w × h, base colour c / shade C. */
function sponge(k: Kit, x: number, y: number, w: number, h: number, c: string, C: string) {
  k.layer((l) => {
    l.rect(x, y + 1, w, h - 2, c);
    l.rect(x + 1, y, w - 2, h, c);
    l.rect(x + w - 3, y + 1, 3, h - 2, C);
    for (let j = 0; j < h - 4; j += 3)
      for (let i = (j / 3) % 2 ? 2 : 4; i < w - 4; i += 5) l.put(x + i, y + 2 + j, C);
    l.rect(x + Math.floor(w / 2) - 3, y + Math.floor(h / 2) - 1, 6, 3, 'k');
  });
}

export const thermoschwamm: Sprites = {
  sponge: (kit) => {
    const k = kit(40, 30);
    sponge(k, 4, 6, 32, 20, 'y', 'Y');
    return k.g;
  },
  cold: (kit) => {
    const k = kit(36, 34);
    sponge(k, 3, 12, 30, 18, 'l', 'c');
    k.paste(12, 1, ['..w.w..', 'w..w..w', '.wwwww.', 'ww.w.ww', '.wwwww.', 'w..w..w', '..w.w..']);
    k.paste(24, 3, ['.c.', 'ccc', '.c.']);
    return k.g;
  },
  warm: (kit) => {
    const k = kit(36, 34);
    sponge(k, 3, 12, 30, 18, 'o', 'O');
    for (const x of [10, 17, 24]) k.paste(x, 1, ['.m', 'm.', '.m', 'm.', '.m', 'm.', '.m']);
    return k.g;
  },
  pan: (kit) => {
    const k = kit(48, 30);
    k.layer((l) => {
      l.disk(18, 16, 12, 'D');
      l.disk(18, 16, 10, 'd');
      l.rect(29, 14, 17, 4, 'N');
    });
    for (const [x, y] of [
      [13, 12],
      [16, 14],
      [21, 18],
      [14, 19],
      [22, 11],
      [18, 20],
    ])
      k.layer((l) => l.rect(x, y, 3, 2, 'n'));
    return k.g;
  },
};

export const glutofen: Sprites = {
  oven: (kit) => {
    const k = kit(48, 40);
    k.layer((l) => {
      l.rect(6, 32, 4, 6, 'd');
      l.rect(38, 32, 4, 6, 'd');
      l.rect(30, 2, 5, 12, 'M');
      l.rect(33, 2, 2, 12, 'd');
    });
    k.layer((l) => {
      l.disk(24, 24, 18, 'M');
      l.rect(4, 24, 40, 10, 'M');
      l.rect(36, 12, 8, 22, 'd');
      l.rect(2, 32, 44, 3, 'D');
    });
    k.layer((l) => {
      l.rect(12, 21, 22, 11, 'D');
      l.rect(14, 26, 18, 6, 'r');
      l.rect(16, 23, 4, 4, 'o');
      l.rect(24, 22, 5, 5, 'y');
      l.rect(20, 28, 9, 4, 'y');
    });
    return k.g;
  },
  pellets: (kit) => {
    const k = kit(30, 34);
    k.layer((l) => {
      l.rect(4, 6, 22, 26, 'n');
      l.rect(21, 6, 5, 26, 'N');
      l.rect(4, 3, 22, 3, 'N');
      l.rect(8, 13, 12, 10, 'w');
    });
    for (const [x, y] of [
      [10, 15],
      [13, 17],
      [16, 15],
      [11, 19],
      [15, 20],
    ])
      k.rect(x, y, 2, 1, 'N');
    return k.g;
  },
  flame: (kit) => {
    const k = kit(26, 32);
    k.layer((l) => {
      l.disk(13, 21, 9, 'r');
      l.rect(10, 6, 6, 10, 'r');
      l.rect(12, 2, 3, 6, 'r');
      l.disk(13, 23, 6, 'o');
      l.rect(11, 12, 4, 8, 'o');
      l.disk(13, 25, 3.5, 'y');
    });
    return k.g;
  },
};

export const gutesocke: Sprites = {
  sock: (kit) => {
    const k = kit(32, 40);
    k.layer((l) => {
      l.rect(8, 2, 12, 26, 'w');
      l.rect(8, 22, 20, 12, 'w');
      l.rect(22, 34, 6, 1, 'w');
      for (let y = 6; y < 22; y += 5) l.rect(8, y, 12, 2, 'b');
      l.rect(8, 2, 12, 3, 'B');
      l.rect(22, 24, 6, 10, 'p');
      l.rect(8, 30, 6, 5, 'p');
      l.rect(17, 2, 3, 26, 'm');
    });
    return k.g;
  },
  pair: (kit) => {
    const k = kit(48, 40);
    for (const [x, c] of [
      [4, 'b'],
      [24, 'g'],
    ] as const)
      k.layer((l) => {
        l.rect(x, 4, 10, 22, 'w');
        l.rect(x, 20, 17, 10, 'w');
        for (let y = 8; y < 20; y += 5) l.rect(x, y, 10, 2, c);
        l.rect(x + 11, 22, 6, 8, 'p');
      });
    return k.g;
  },
};

export const hoellenquelle: Sprites = {
  can: (kit) => {
    const k = kit(28, 46);
    k.layer((l) => {
      l.rect(5, 4, 18, 38, 'D');
      l.rect(6, 2, 16, 2, 'm');
      l.rect(6, 42, 16, 2, 'm');
      l.rect(19, 4, 4, 38, 'd');
      l.rect(5, 10, 18, 2, 'c');
      l.rect(5, 34, 18, 2, 'c');
    });
    k.paste(9, 15, [
      '.wwwwww.',
      'wwwwwwww',
      'wkkwwkkw',
      'wkkwwkkw',
      'wwwkkwww',
      '.wwwwww.',
      '.w.ww.w.',
      '..wwww..',
    ]);
    k.rect(8, 26, 12, 1, 'c');
    k.rect(8, 28, 12, 1, 'c');
    return k.g;
  },
  bottle: (kit) => {
    const k = kit(30, 44);
    k.layer((l) => {
      l.rect(11, 2, 8, 4, 'b');
      l.rect(12, 6, 6, 4, 'l');
      l.rect(7, 10, 16, 30, 'l');
      l.rect(19, 10, 4, 30, 'c');
      l.rect(7, 20, 16, 8, 'b');
    });
    for (let i = 0; i < 26; i++) {
      k.rect(2 + i, 9 + i * 1.2, 2, 2, 'r');
      k.rect(26 - i, 9 + i * 1.2, 2, 2, 'r');
    }
    return k.g;
  },
};

export const kraftpfanne: Sprites = {
  pancakes: (kit) => {
    const k = kit(44, 36);
    k.layer((l) => {
      l.rect(4, 30, 36, 3, 'w');
      l.rect(2, 29, 40, 2, 'm');
    });
    for (let i = 0; i < 5; i++)
      k.layer((l) => {
        l.rect(8, 25 - i * 4, 28, 4, 'o');
        l.rect(8, 28 - i * 4, 28, 1, 'O');
      });
    k.layer((l) => {
      l.rect(10, 7, 24, 3, 'N');
      l.rect(12, 10, 3, 5, 'N');
      l.rect(25, 10, 3, 8, 'N');
      l.rect(19, 4, 6, 4, 'y');
    });
    return k.g;
  },
  mix: (kit) => {
    const k = kit(32, 40);
    k.layer((l) => {
      l.rect(5, 4, 22, 33, 'n');
      l.rect(22, 4, 5, 33, 'N');
      l.rect(5, 4, 22, 4, 'r');
      l.rect(8, 12, 12, 10, 'w');
      l.rect(8, 26, 12, 6, 'y');
    });
    k.layer((l) => {
      l.rect(10, 16, 8, 2, 'o');
      l.rect(10, 18, 8, 2, 'O');
    });
    return k.g;
  },
  muscle: (kit) => {
    const k = kit(36, 30);
    k.layer((l) => {
      l.rect(4, 16, 18, 9, 's');
      l.disk(22, 14, 8, 's', 'S');
      l.rect(24, 4, 7, 10, 's');
      l.rect(24, 2, 7, 4, 'S');
    });
    return k.g;
  },
};

export const wuerzkombuese: Sprites = {
  jar: (kit) => {
    const k = kit(28, 40);
    k.layer((l) => {
      l.rect(7, 3, 14, 6, 'n');
      l.rect(17, 3, 4, 6, 'N');
      l.rect(5, 9, 18, 28, 'l');
      l.rect(19, 9, 4, 28, 'c');
      l.rect(5, 16, 18, 21, 'r');
      l.rect(19, 16, 4, 21, 'R');
      l.rect(7, 20, 12, 8, 'w');
    });
    k.rect(9, 22, 8, 1, 'd');
    k.rect(9, 25, 6, 1, 'd');
    for (const [x, y] of [
      [8, 31],
      [12, 33],
      [16, 30],
      [10, 35],
    ])
      k.put(x, y, 'o');
    return k.g;
  },
  jars: (kit) => {
    const k = kit(56, 36);
    (
      [
        [3, 'y', 'Y'],
        [21, 'g', 'G'],
        [39, 'O', 'N'],
      ] as const
    ).forEach(([x, c, C]) =>
      k.layer((l) => {
        l.rect(x + 2, 4, 10, 5, 'n');
        l.rect(x, 9, 14, 24, 'l');
        l.rect(x, 15, 14, 18, c);
        l.rect(x + 11, 15, 3, 18, C);
        l.rect(x + 2, 19, 9, 6, 'w');
      }),
    );
    return k.g;
  },
  pot: (kit) => {
    const k = kit(44, 34);
    k.layer((l) => {
      l.rect(6, 12, 32, 18, 'd');
      l.rect(2, 14, 4, 3, 'd');
      l.rect(38, 14, 4, 3, 'd');
      l.rect(4, 10, 36, 3, 'M');
      l.rect(32, 12, 6, 18, 'D');
    });
    for (const x of [12, 20, 28]) k.paste(x, 1, ['.m', 'm.', '.m', 'm.', '.m', 'm.']);
    return k.g;
  },
};

export const schunkelpulli: Sprites = {
  sweater: (kit) => {
    const k = kit(48, 40);
    k.layer((l) => {
      l.rect(12, 4, 24, 32, 'r');
      l.rect(2, 8, 10, 22, 'r');
      l.rect(36, 8, 10, 22, 'r');
      l.rect(2, 26, 10, 4, 'w');
      l.rect(36, 26, 10, 4, 'w');
      l.rect(12, 32, 24, 4, 'w');
      l.rect(19, 4, 10, 3, 'R');
    });
    k.paste(13, 10, ['w.w.w.w.w.w.w.w.w.w.w.', '.w.w.w.w.w.w.w.w.w.w.w']);
    k.layer((l) => {
      l.rect(22, 14, 4, 2, 'g');
      l.rect(20, 16, 8, 3, 'g');
      l.rect(18, 19, 12, 3, 'g');
      l.rect(16, 22, 16, 3, 'g');
      l.rect(23, 25, 2, 3, 'n');
      l.put(24, 13, 'y');
    });
    k.put(20, 20, 'y');
    k.put(27, 23, 'b');
    k.put(21, 24, 'p');
    k.paste(13, 29, ['w.w.w.w.w.w.w.w.w.w.w.']);
    return k.g;
  },
  gift: (kit) => {
    const k = kit(32, 32);
    k.layer((l) => {
      l.rect(4, 12, 24, 17, 'g');
      l.rect(2, 8, 28, 5, 'g');
      l.rect(14, 8, 4, 21, 'r');
      l.rect(24, 12, 4, 17, 'G');
    });
    k.layer((l) => {
      l.disk(11, 5, 4, 'r');
      l.disk(21, 5, 4, 'r');
    });
    return k.g;
  },
};

export const wolllaeufer: Sprites = {
  shoe: (kit) => {
    const k = kit(52, 30);
    k.layer((l) => {
      l.rect(6, 6, 18, 14, 'm');
      l.rect(6, 12, 40, 9, 'm');
      l.disk(42, 16, 5, 'm');
      l.rect(4, 21, 46, 4, 'w');
      l.rect(4, 24, 46, 1, 'M');
      l.rect(6, 6, 6, 15, 'M');
    });
    for (let x = 16; x < 34; x += 4) k.rect(x, 9 + (x - 16) / 4, 3, 1, 'w');
    for (const [x, y] of [
      [30, 15],
      [36, 17],
      [22, 17],
      [14, 14],
    ])
      k.put(x, y, 'M');
    return k.g;
  },
  sheep: (kit) => {
    const k = kit(44, 34);
    k.layer((l) => {
      for (const [x, y] of [
        [12, 13],
        [20, 10],
        [28, 13],
        [16, 19],
        [25, 19],
        [32, 17],
      ])
        l.disk(x, y, 6, 'w');
      l.rect(12, 25, 3, 6, 'd');
      l.rect(28, 25, 3, 6, 'd');
    });
    k.layer((l) => {
      l.disk(37, 12, 4.5, 'D');
      l.put(38, 11, 'w');
    });
    return k.g;
  },
  ticker: (kit) => {
    const k = kit(44, 34);
    k.layer((l) => {
      l.rect(2, 2, 40, 30, 'D');
    });
    let y = 6;
    for (let x = 4; x < 40; x++) {
      y = Math.min(
        29,
        Math.max(5, Math.round(6 + ((x - 4) / 36) ** 1.5 * 22 + Math.sin(x * 1.7) * 1.5)),
      );
      k.put(x, y, 'r');
      k.put(x, y + 1, 'R');
    }
    k.paste(34, 23, ['r....r', '.r..r.', '..rr..', '..rr..', '.r..r.']);
    return k.g;
  },
};

export const pixeluhr: Sprites = {
  watch: (kit) => {
    const k = kit(30, 46);
    k.layer((l) => {
      l.rect(9, 2, 12, 10, 'd');
      l.rect(9, 34, 12, 10, 'd');
      l.rect(4, 11, 22, 24, 'D');
      l.rect(2, 16, 2, 3, 'M');
      l.rect(2, 26, 2, 3, 'M');
      l.rect(26, 20, 2, 5, 'M');
    });
    k.layer((l) => {
      l.rect(7, 14, 16, 18, 'm');
    });
    k.paste(9, 16, [
      'kkkkkkkkkkkk',
      'k..........k',
      'kk........kk',
      'k.kk....kk.k',
      'k...kkkk...k',
      'kkkkkkkkkkkk',
    ]);
    k.rect(9, 25, 12, 1, 'd');
    k.rect(9, 28, 8, 1, 'd');
    return k.g;
  },
  apps: (kit) => {
    const k = kit(40, 30);
    (
      [
        [2, 4, 'r'],
        [15, 4, 'g'],
        [28, 4, 'b'],
        [2, 17, 'y'],
        [15, 17, 'p'],
        [28, 17, 'u'],
      ] as const
    ).forEach(([x, y, c]) => k.layer((l) => l.rect(x, y, 10, 10, c)));
    return k.g;
  },
};

export const promillo: Sprites = {
  sensor: (kit) => {
    const k = kit(34, 46);
    k.layer((l) => {
      l.rect(4, 10, 22, 34, 'D');
      l.rect(6, 14, 18, 24, 'b');
      l.rect(12, 40, 6, 2, 'M');
    });
    k.layer((l) => {
      l.rect(12, 2, 10, 7, 'w');
      l.rect(19, 2, 3, 7, 'm');
      l.rect(15, 8, 2, 3, 'M');
    });
    k.rect(9, 18, 12, 3, 'g');
    k.rect(9, 18, 7, 3, 'y');
    k.paste(9, 24, ['www.w.www', 'w.w.w.w.w', 'w.w.w.www', 'w.w.w...w', 'www.w.www']);
    return k.g;
  },
  beer: (kit) => {
    const k = kit(30, 38);
    k.layer((l) => {
      l.rect(5, 8, 16, 26, 'y');
      l.rect(17, 8, 4, 26, 'Y');
      l.rect(4, 4, 18, 6, 'w');
      l.disk(7, 5, 3, 'w');
      l.disk(18, 5, 3, 'w');
      l.rect(21, 13, 5, 3, 'l');
      l.rect(24, 13, 2, 14, 'l');
      l.rect(21, 25, 5, 2, 'l');
    });
    for (const [x, y] of [
      [9, 16],
      [13, 22],
      [8, 27],
    ])
      k.put(x, y, 'w');
    return k.g;
  },
  taxi: (kit) => {
    const k = kit(48, 30);
    k.layer((l) => {
      l.rect(4, 13, 40, 10, 'y');
      l.rect(12, 6, 22, 8, 'y');
      l.rect(14, 8, 8, 5, 'l');
      l.rect(24, 8, 8, 5, 'l');
      l.rect(19, 3, 8, 3, 'w');
      l.rect(4, 17, 40, 1, 'Y');
    });
    for (const x of [13, 35])
      k.layer((l) => {
        l.disk(x, 23, 4, 'd');
        l.disk(x, 23, 1.5, 'M');
      });
    return k.g;
  },
};

export const partykiste: Sprites = {
  cooler: (kit) => {
    const k = kit(52, 46);
    k.layer((l) => {
      l.rect(30, 2, 10, 4, 'D');
      l.rect(31, 6, 8, 12, 'l');
      l.rect(31, 12, 8, 6, 'p');
      l.rect(29, 18, 12, 4, 'D');
    });
    k.layer((l) => {
      l.rect(4, 20, 44, 20, 'b');
      l.rect(4, 18, 44, 4, 'B');
      l.rect(40, 22, 8, 18, 'B');
      l.rect(2, 40, 48, 3, 'D');
    });
    k.layer((l) => {
      l.disk(15, 31, 6, 'd');
      l.disk(15, 31, 3, 'M');
      l.rect(26, 26, 10, 3, 'y');
      l.rect(26, 32, 10, 3, 'w');
    });
    k.layer((l) => {
      l.disk(44, 44, 3, 'd');
      l.disk(8, 44, 3, 'd');
    });
    k.paste(8, 21, ['c.....c']);
    return k.g;
  },
  blender: (kit) => {
    const k = kit(26, 40);
    k.layer((l) => {
      l.rect(6, 2, 14, 3, 'D');
      l.rect(5, 5, 16, 22, 'l');
      l.rect(17, 5, 4, 22, 'c');
      l.rect(5, 14, 16, 13, 'p');
      l.rect(3, 27, 20, 10, 'D');
      l.disk(13, 32, 2, 'r');
    });
    return k.g;
  },
  speaker: (kit) => {
    const k = kit(40, 34);
    k.layer((l) => {
      l.rect(6, 6, 18, 24, 'D');
      l.disk(15, 21, 6, 'd');
      l.disk(15, 21, 3, 'M');
      l.disk(15, 11, 2.5, 'M');
    });
    for (const r of [4, 8])
      for (let y = 8; y < 30; y++)
        for (let x = 25; x < 39; x++) {
          const d = Math.hypot(x - 24, y - 18);
          if (Math.abs(d - r - 4) < 0.6 && x > 25) k.put(x, y, 'c');
        }
    return k.g;
  },
};

export const ofenlaster: Sprites = {
  van: (kit) => {
    const k = kit(60, 36);
    k.layer((l) => {
      l.rect(2, 6, 38, 20, 'r');
      l.rect(36, 6, 4, 20, 'R');
      l.rect(40, 12, 16, 14, 'r');
      l.rect(42, 14, 9, 6, 'l');
      l.rect(53, 21, 3, 5, 'R');
    });
    k.layer((l) => {
      for (const x of [6, 17, 28]) {
        l.rect(x, 10, 8, 10, 'D');
        l.rect(x + 1, 15, 6, 4, 'o');
        l.rect(x + 2, 16, 4, 2, 'y');
      }
    });
    for (const x of [12, 46])
      k.layer((l) => {
        l.disk(x, 27, 5, 'd');
        l.disk(x, 27, 2, 'M');
      });
    return k.g;
  },
  robot: (kit) => {
    const k = kit(44, 40);
    k.layer((l) => {
      l.rect(4, 32, 16, 6, 'D');
      l.rect(9, 18, 6, 15, 'M');
      l.rect(9, 14, 24, 5, 'M');
      l.rect(30, 14, 5, 10, 'M');
      l.disk(12, 16, 3, 'y');
      l.disk(32, 16, 3, 'y');
    });
    k.layer((l) => {
      l.disk(33, 28, 5, 'm');
      l.disk(33, 28, 2, 'M');
    });
    return k.g;
  },
  gps: (kit) => {
    const k = kit(32, 40);
    k.layer((l) => {
      l.disk(16, 14, 11, 'r');
      for (let y = 22; y < 36; y++) l.rect(16 - (36 - y) * 0.7, y, (36 - y) * 1.4, 1, 'r');
      l.disk(16, 14, 5, 'w');
    });
    return k.g;
  },
};

export const leinteig: Sprites = {
  seeds: (kit) => {
    const k = kit(34, 38);
    k.layer((l) => {
      l.rect(5, 8, 24, 27, 'n');
      l.rect(24, 8, 5, 27, 'N');
      l.rect(7, 3, 20, 6, 'n');
      l.rect(9, 15, 14, 12, 'w');
    });
    for (const [x, y] of [
      [11, 17],
      [15, 18],
      [19, 17],
      [12, 21],
      [17, 22],
      [14, 24],
      [20, 23],
    ])
      k.rect(x, y, 2, 1, 'O');
    return k.g;
  },
  base: (kit) => {
    const k = kit(40, 40);
    k.layer((l) => {
      l.disk(20, 20, 17, 'n', 'N');
      l.disk(20, 20, 14, 'o');
    });
    for (let i = 0; i < 26; i++) {
      const a = i * 2.4;
      const r = 3 + (i % 9) * 1.2;
      k.put(Math.round(20 + Math.cos(a) * r), Math.round(20 + Math.sin(a) * r), 'N');
    }
    return k.g;
  },
  scale: (kit) => {
    const k = kit(40, 34);
    k.layer((l) => {
      l.rect(4, 22, 32, 9, 'w');
      l.rect(4, 29, 32, 2, 'm');
      l.rect(12, 24, 16, 4, 'D');
      l.rect(8, 18, 24, 4, 'M');
    });
    k.rect(14, 25, 12, 2, 'g');
    k.layer((l) => {
      l.rect(12, 8, 6, 10, 'g');
      l.rect(20, 4, 6, 14, 'G');
    });
    return k.g;
  },
};

export const sternenwuerfel: Sprites = {
  cube: (kit) => {
    const k = kit(52, 44);
    k.layer((l) => {
      l.rect(2, 36, 48, 6, 'g');
      l.rect(2, 40, 48, 2, 'G');
    });
    k.layer((l) => {
      l.rect(12, 10, 28, 27, 'n');
      l.rect(34, 10, 6, 27, 'N');
      l.rect(10, 8, 32, 3, 'N');
    });
    k.layer((l) => {
      l.disk(24, 22, 7, 'D');
      l.disk(24, 22, 5, 'd');
    });
    k.put(22, 20, 'y');
    k.put(26, 23, 'w');
    k.paste(4, 1, ['^.....^.....^..', '..........^....']);
    k.paste(44, 3, ['.y.', 'yyy', '.y.']);
    return k.g;
  },
  night: (kit) => {
    const k = kit(44, 34);
    k.layer((l) => {
      l.disk(30, 13, 9, 'y');
    });
    k.layer((l) => l.disk(35, 10, 8, 'D'));
    for (const [x, y] of [
      [6, 6],
      [14, 14],
      [9, 24],
      [20, 4],
      [18, 26],
    ])
      k.paste(x, y, ['.w.', 'www', '.w.']);
    return k.g;
  },
  map: (kit) => {
    const k = kit(46, 34);
    k.layer((l) => {
      l.rect(2, 4, 14, 26, 'l');
      l.rect(16, 2, 14, 26, 'g');
      l.rect(30, 4, 14, 26, 'l');
    });
    for (const [x, y] of [
      [8, 12],
      [22, 9],
      [24, 20],
      [37, 15],
    ])
      k.layer((l) => {
        l.disk(x, y, 2.5, 'r');
        l.put(x, y + 3, 'r');
      });
    return k.g;
  },
};
