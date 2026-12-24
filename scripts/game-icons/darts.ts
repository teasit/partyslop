import type { Grid, IconKit } from '../game-icons.ts';

/** Darts: a board (8 segments at this size) with a dart stuck in the bull, flights to the lower right. */
export default ({ fromRows }: IconKit): Grid => {
  const rows: string[] = [];
  for (let y = 0; y < 16; y++) {
    let row = '';
    for (let x = 0; x < 16; x++) {
      const dx = x - 7.5;
      const dy = y - 7.5;
      const r = Math.hypot(dx, dy);
      const seg = Math.floor(((Math.atan2(dy, dx) + Math.PI) / (2 * Math.PI)) * 8) % 2;
      row +=
        r > 7.6
          ? '.'
          : r > 6.3
            ? 'd'
            : r > 5.2
              ? seg
                ? 'r'
                : 'g'
              : r > 3.9
                ? seg
                  ? 'D'
                  : 'w'
                : r > 2.9
                  ? seg
                    ? 'r'
                    : 'g'
                  : r > 1.6
                    ? seg
                      ? 'D'
                      : 'w'
                    : r > 0.9
                      ? 'g'
                      : 'r';
    }
    rows.push(row);
  }
  // the dart: tip in the bull, barrel and yellow flights towards the lower right
  const g = rows.map((r) => r.split(''));
  const put = (x: number, y: number, c: string) => (g[y][x] = c);
  put(8, 8, 'm');
  put(9, 9, 'm');
  put(10, 10, 'M');
  put(11, 11, 'k');
  for (const [x, y] of [
    [12, 11],
    [13, 11],
    [11, 12],
    [11, 13],
    [12, 12],
  ])
    put(x, y, 'y');
  put(13, 12, 'Y');
  put(12, 13, 'Y');
  return fromRows(g.map((r) => r.join('')));
};
