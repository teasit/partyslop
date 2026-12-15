// Fernradler – an e-bike with two batteries. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** One spoked wheel. */
function wheel(k: Kit, cx: number, cy: number, r: number, tyre: number) {
  k.layer((l) => {
    l.disk(cx, cy, r, 'D');
    l.disk(cx, cy, r - tyre, 'm');
    l.disk(cx, cy, r - tyre - 1, 'w');
    l.rect(cx - r + tyre, cy, 2 * (r - tyre), 1, 'M');
    l.rect(cx, cy - r + tyre, 1, 2 * (r - tyre), 'M');
    l.disk(cx + 0.5, cy + 0.5, 1.6, 'd');
  });
}

/** A straight tube from (x0, y0) to (x1, y1). */
function tube(k: Kit, x0: number, y0: number, x1: number, y1: number, ch: string, w = 2) {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
  for (let i = 0; i <= n; i++)
    k.rect(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), w, w, ch);
}

/** A battery pack, 14 × 24, `level` green bars of 4. */
function battery(k: Kit, x: number, y: number, level: number) {
  k.layer((l) => {
    l.rect(x + 4, y, 6, 3, 'M');
    l.rect(x, y + 3, 14, 23, 'd');
    l.rect(x + 12, y + 3, 2, 23, 'D');
    for (let i = 0; i < 4; i++)
      l.rect(x + 3, y + 21 - i * 5, 8, 3, i < level ? 'g' : level ? 'D' : i ? 'D' : 'r');
  });
}

function bike(k: Kit, light: string) {
  wheel(k, 13, 28, 11, 2);
  wheel(k, 49, 28, 11, 2);
  k.layer((l) => {
    tube(l, 13, 27, 23, 13, 'u');
    tube(l, 13, 27, 28, 28, 'U');
    tube(l, 28, 28, 22, 12, 'u');
    tube(l, 28, 28, 42, 12, 'd', 5);
    tube(l, 23, 14, 42, 12, 'u', 3);
    tube(l, 42, 7, 49, 27, 'U');
  });
  for (const [x, y] of [
    [33, 25],
    [36, 21],
    [39, 18],
  ])
    k.rect(x, y, 2, 2, light);
  k.layer((l) => {
    l.rect(17, 9, 11, 3, 'D');
    l.rect(39, 5, 9, 2, 'D');
  });
  k.layer((l) => l.disk(29, 29, 3.5, 'M', 'd'));
}

const sprites: Sprites = {
  bike: (kit) => {
    const k = kit(62, 42);
    bike(k, 'g');
    return k.g;
  },

  battery: (kit) => {
    const k = kit(40, 32);
    battery(k, 4, 3, 4);
    battery(k, 22, 3, 4);
    return k.g;
  },

  /** The same bike, dead: red lights and an empty battery above it. */
  empty: (kit) => {
    const k = kit(62, 54);
    const b = kit(62, 42);
    bike(b, 'r');
    k.paste(
      0,
      12,
      b.g.map((r) => r.join('')),
    );
    k.layer((l) => {
      l.rect(20, 2, 20, 9, 'w');
      l.rect(40, 4, 2, 5, 'w');
      l.rect(22, 4, 3, 5, 'r');
    });
    return k.g;
  },

  /** A map with a long dotted route. */
  map: (kit) => {
    const k = kit(44, 34);
    k.layer((l) => {
      l.rect(3, 4, 38, 27, 'g');
      l.rect(15, 4, 13, 27, 'y');
      l.rect(28, 4, 13, 27, 'g');
      l.rect(3, 22, 12, 9, 'c');
    });
    for (let i = 0; i < 9; i++) k.rect(8 + i * 3, 24 - Math.round(Math.sin(i) * 2) - i, 2, 1, 'r');
    k.layer((l) => {
      l.disk(35, 10, 3.5, 'r', 'R');
      l.rect(34, 13, 2, 3, 'r');
    });
    k.put(35, 9, 'w');
    k.rect(7, 24, 3, 3, 'r');
    return k.g;
  },
};

export default sprites;
