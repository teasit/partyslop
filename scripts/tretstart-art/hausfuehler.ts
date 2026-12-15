// Hausfühler – a smart-home hub with stick-on sensors and a phone app. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** Radio waves above (cx, cy), radii 3, 6, 9. */
function waves(k: Kit, cx: number, cy: number, ch: string) {
  for (const r of [4, 7, 10])
    for (let y = cy - r - 1; y <= cy; y++)
      for (let x = cx - r - 1; x <= cx + r; x++) {
        const dx = x + 0.5 - cx;
        const dy = y + 0.5 - cy;
        if (Math.abs(Math.hypot(dx, dy) - r) < 0.7 && dy < -Math.abs(dx) * 0.6) k.put(x, y, ch);
      }
}

const sprites: Sprites = {
  /** The product: a white rounded hub with a green light and radio waves. */
  hub: (kit) => {
    const k = kit(46, 42);
    k.layer((l) => {
      l.rect(6, 20, 34, 18, 'w');
      l.rect(4, 22, 38, 14, 'w');
      l.rect(34, 20, 6, 18, 'm');
      l.rect(36, 22, 6, 14, 'm');
      l.rect(6, 34, 34, 4, 'M');
    });
    k.layer((l) => l.disk(23, 27, 3, 'g', 'G'));
    waves(k, 23, 18, 'c');
    return k.g;
  },

  /** A small door sensor: two white blocks with a magnet gap and a light. */
  sensor: (kit) => {
    const k = kit(34, 36);
    k.layer((l) => {
      l.rect(4, 6, 12, 26, 'w');
      l.rect(13, 6, 3, 26, 'm');
    });
    k.layer((l) => {
      l.rect(20, 10, 8, 18, 'w');
      l.rect(26, 10, 2, 18, 'm');
    });
    k.layer((l) => l.disk(10, 11, 1.8, 'g'));
    for (const y of [15, 19, 23]) k.put(18, y, 'y');
    return k.g;
  },

  /** Phone with a warning: water drop and a bell. */
  phone: (kit) => {
    const k = kit(26, 42);
    k.layer((l) => {
      l.rect(4, 2, 18, 38, 'D');
      l.rect(6, 6, 14, 27, 'b');
      l.rect(11, 4, 4, 1, 'M');
      l.disk(13, 36.5, 1.6, 'M');
    });
    k.layer((l) => {
      l.disk(13, 21, 4, 'c', 'C');
      for (let j = 0; j < 5; j++) l.rect(13 - j * 0.7, 13 + j, 1 + j * 1.4, 1, 'c');
    });
    k.layer((l) => {
      l.rect(7, 27, 12, 4, 'r');
    });
    k.paste(8, 28, ['w.w.w.w.w.', '.w.w.w.w.w']);
    return k.g;
  },

  /** The problem: a frozen, burst pipe spraying water in an empty house. */
  pipe: (kit) => {
    const k = kit(64, 44);
    k.layer((l) => {
      l.rect(2, 14, 26, 8, 'm');
      l.rect(2, 20, 26, 2, 'M');
      l.rect(36, 14, 26, 8, 'm');
      l.rect(36, 20, 26, 2, 'M');
      l.rect(24, 12, 4, 12, 'M');
      l.rect(36, 12, 4, 12, 'M');
    });
    k.paste(4, 14, ['l.l...l..l..l..l..l..']);
    k.paste(40, 14, ['l..l..l..l...l..l.']);
    k.layer((l) => {
      for (const [x, y, r] of [
        [32, 8, 3],
        [30, 26, 2.5],
        [35, 30, 3],
        [29, 34, 2],
        [33, 4, 2],
      ])
        l.disk(x, y, r, 'c', 'C');
    });
    k.layer((l) => {
      l.rect(4, 38, 56, 4, 'b');
      l.rect(4, 40, 56, 2, 'B');
    });
    return k.g;
  },
};

export default sprites;
