// Funkfuchs – a pocket tool for radio signals with a fox inside. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** A pixel fox head, 13 × 11. */
function fox(k: Kit, x: number, y: number, body: string, light: string, eye: string) {
  const rows = [
    '#...........#',
    '##.........##',
    '###.......###',
    '#############',
    '#############',
    '##e#######e##',
    '#############',
    'ww#########ww',
    '.www#####www.',
    '...wwwwwww...',
    '.....eee.....',
  ];
  k.paste(
    x,
    y,
    rows.map((r) => r.replaceAll('#', body).replaceAll('w', light).replaceAll('e', eye)),
  );
}

const sprites: Sprites = {
  /** White handheld: orange screen with the fox, a round pad, a side button. */
  device: (kit) => {
    const k = kit(62, 34);
    k.layer((l) => {
      l.rect(5, 5, 50, 23, 'w');
      l.rect(3, 8, 56, 17, 'w');
      l.rect(5, 25, 50, 3, 'm');
      l.rect(56, 8, 3, 17, 'm');
    });
    k.layer((l) => l.rect(8, 8, 27, 15, 'o'));
    fox(k, 15, 10, 'k', 'O', 'o');
    k.layer((l) => {
      l.disk(46, 16, 7, 'o', 'O');
      l.disk(46, 16, 2.5, 'w');
    });
    k.layer((l) => l.rect(12, 28, 8, 2, 'c'));
    return k.g;
  },

  fox: (kit) => {
    const k = kit(34, 30);
    const s = kit(13, 11);
    fox(s, 0, 0, 'o', 'w', 'k');
    k.layer((l) => {
      for (let y = 0; y < 11; y++)
        for (let x = 0; x < 13; x++)
          if (s.g[y][x] !== '.') l.rect(4 + x * 2, 4 + y * 2, 2, 2, s.g[y][x]);
    });
    return k.g;
  },

  /** Too many remotes. */
  remotes: (kit) => {
    const k = kit(56, 40);
    for (const [x, y, h, c] of [
      [4, 8, 28, 'd'],
      [17, 3, 34, 'w'],
      [30, 10, 25, 'r'],
      [43, 5, 31, 'b'],
    ] as const) {
      k.layer((l) => l.rect(x, y, 10, h, c));
      k.disk(x + 5, y + 5, 2, 'y');
      for (let r = 0; r < 4; r++)
        for (let b = 0; b < 3; b++)
          k.rect(x + 1 + b * 3, y + 10 + r * 3, 2, 2, c === 'w' ? 'M' : 'm');
    }
    return k.g;
  },
};

export default sprites;
