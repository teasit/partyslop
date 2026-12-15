// Faltlicht – an LED bulb made from a folded circuit board, later colourful wall panels. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** Screw base, top left at (x, y), 12 × 10. */
function base(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x, y, 12, 8, 'm');
    l.rect(x + 9, y, 3, 8, 'M');
    for (const j of [2, 5]) l.rect(x, y + j, 12, 1, 'M');
    l.rect(x + 3, y + 8, 6, 2, 'D');
  });
}

/** The folded bulb: faceted green board with yellow LEDs, centre (cx, cy). */
function folded(k: Kit, cx: number, cy: number) {
  k.layer((l) => {
    const rows = [10, 16, 20, 24, 26, 26, 26, 24, 20, 16, 12];
    rows.forEach((w, j) => l.rect(cx - w / 2, cy - 11 + j * 2, w, 2, 'g'));
    for (let j = 0; j < rows.length; j++) l.rect(cx + rows[j] / 2 - 3, cy - 11 + j * 2, 3, 2, 'G');
    for (const dx of [-6, -1, 4]) l.rect(cx + dx, cy - 11, 1, 22, 'G');
  });
  for (const [dx, dy] of [
    [-9, -3],
    [-4, -8],
    [1, -3],
    [7, 1],
    [-4, 2],
    [1, 6],
    [-9, 4],
    [1, -8],
    [7, -5],
  ])
    k.rect(cx + dx, cy + dy, 2, 2, 'y');
}

const sprites: Sprites = {
  /** The product: the folded LED bulb on a screw base, glowing. */
  bulb: (kit) => {
    const k = kit(40, 46);
    folded(k, 20, 15);
    base(k, 14, 26);
    for (const [x, y] of [
      [3, 8],
      [36, 8],
      [2, 22],
      [37, 22],
      [19, 1],
    ])
      k.put(x, y, '^');
    return k.g;
  },

  /** The problem: an old glowing-hot bulb with heat waves. */
  oldbulb: (kit) => {
    const k = kit(40, 46);
    k.layer((l) => {
      l.disk(20, 16, 11, 'y', 'Y');
      l.rect(15, 24, 10, 8, 'y');
      l.rect(22, 24, 3, 8, 'Y');
    });
    k.paste(16, 12, ['o.o.o.o.o', '.o.o.o.o.']);
    base(k, 14, 32);
    for (const x of [4, 34])
      for (let y = 4; y < 26; y++) k.put(x + (Math.floor(y / 3) % 2), y, 'r');
    return k.g;
  },

  /** A flat circuit board with LEDs, before folding. */
  board: (kit) => {
    const k = kit(46, 30);
    k.layer((l) => {
      for (let i = 0; i < 4; i++) {
        l.rect(3 + i * 10, 4, 9, 22, 'g');
        l.rect(10 + i * 10, 4, 2, 22, 'G');
      }
    });
    for (let i = 0; i < 4; i++)
      for (const y of [7, 13, 19]) k.rect(5 + i * 10 + (y === 13 ? 2 : 0), y, 2, 2, 'y');
    return k.g;
  },

  /** A table lamp with the bulb shining. */
  lamp: (kit) => {
    const k = kit(40, 46);
    k.layer((l) => {
      for (let j = 0; j < 12; j++) l.rect(12 - j, 4 + j, 16 + 2 * j, 1, 'o');
      l.rect(1, 15, 38, 2, 'O');
    });
    k.layer((l) => {
      for (let j = 0; j < 10; j++) l.rect(14 - j, 17 + j, 12 + 2 * j, 1, 'y');
    });
    k.layer((l) => {
      l.rect(18, 27, 4, 13, 'n');
      l.rect(10, 40, 20, 3, 'N');
    });
    return k.g;
  },

  /** The reveal: colourful hexagon-like light panels on a wall. */
  panels: (kit) => {
    const k = kit(64, 44);
    const tile = (x: number, y: number, c: string, s: string) =>
      k.layer((l) => {
        for (let j = 0; j < 14; j++) {
          const w = j < 4 ? 6 + j * 2 : j > 9 ? 6 + (13 - j) * 2 : 14;
          l.rect(x + 7 - w / 2, y + j, w, 1, j > 10 ? s : c);
        }
      });
    tile(4, 16, 'b', 'B');
    tile(18, 8, 'u', 'U');
    tile(18, 24, 'p', 'P');
    tile(32, 16, 'c', 'C');
    tile(46, 8, 'y', 'Y');
    tile(46, 24, 'g', 'G');
    return k.g;
  },
};

export default sprites;
