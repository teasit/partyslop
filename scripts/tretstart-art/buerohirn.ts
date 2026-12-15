// Bürohirn – a small server for the office. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** The server: an orange cube-ish case with a hexagon light. */
function server(k: Kit, on: boolean) {
  k.layer((l) => {
    l.rect(6, 4, 30, 36, on ? 'o' : 'M');
    l.rect(31, 4, 5, 36, on ? 'O' : 'd');
    l.rect(6, 37, 30, 3, on ? 'O' : 'd');
    l.rect(9, 40, 5, 2, 'D');
    l.rect(28, 40, 5, 2, 'D');
  });
  for (let y = 0; y < 4; y++) k.rect(10, 27 + y * 2, 17, 1, on ? 'O' : 'd');
  k.paste(
    12,
    9,
    [
      '...#####...',
      '..#.....#..',
      '.#..###..#.',
      '#..#####..#',
      '.#..###..#.',
      '..#.....#..',
      '...#####...',
    ].map((r) => r.replaceAll('#', on ? 'w' : 'd')),
  );
  k.rect(12, 20, 2, 2, on ? 'g' : 'r');
}

const sprites: Sprites = {
  server: (kit) => {
    const k = kit(42, 44);
    server(k, true);
    return k.g;
  },

  /** Switched off, grey, cobweb in the corner. */
  off: (kit) => {
    const k = kit(50, 44);
    server(k, false);
    k.layer((l) => {
      l.rect(36, 36, 11, 2, 'd');
      l.rect(45, 30, 2, 8, 'd');
      l.rect(43, 24, 6, 6, 'm');
      l.rect(44, 21, 1, 3, 'M');
      l.rect(47, 21, 1, 3, 'M');
    });
    for (let i = 0; i < 7; i++) {
      k.put(6 + i, 4 + i, 'w');
      k.put(6 + i, 10 - i, 'w');
    }
    return k.g;
  },

  /** A cloud with a question mark: where is my data? */
  cloud: (kit) => {
    const k = kit(48, 36);
    k.layer((l) => {
      l.disk(14, 21, 10, 'm');
      l.disk(34, 21, 10, 'm');
      l.disk(24, 14, 11, 'w');
      l.rect(12, 19, 24, 12, 'm');
      l.rect(14, 15, 20, 8, 'w');
    });
    k.paste(19, 8, [
      '.rrrrrr.',
      'rr....rr',
      'rr....rr',
      '.....rr.',
      '....rr..',
      '...rr...',
      '...rr...',
      '........',
      '...rr...',
      '...rr...',
    ]);
    return k.g;
  },

  /** A plug and its socket. */
  plug: (kit) => {
    const k = kit(44, 26);
    k.layer((l) => {
      l.rect(2, 12, 9, 2, 'D');
      l.rect(10, 8, 10, 10, 'd');
      l.rect(10, 16, 10, 2, 'D');
      l.rect(20, 10, 5, 2, 'M');
      l.rect(20, 14, 5, 2, 'M');
    });
    k.layer((l) => {
      l.rect(29, 3, 12, 20, 'w');
      l.rect(38, 3, 3, 20, 'm');
      l.rect(31, 10, 2, 2, 'k');
      l.rect(31, 14, 2, 2, 'k');
    });
    return k.g;
  },
};

export default sprites;
