// Füllkringel – bite-sized bagel balls filled with cream cheese. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** A bagel ball with seeds, centre (cx, cy), radius r. */
function ball(k: Kit, cx: number, cy: number, r: number) {
  k.layer((l) => {
    l.disk(cx, cy, r, 'o', 'N');
    l.disk(cx - r * 0.15, cy - r * 0.2, r * 0.7, 'y', 'o');
    for (const [dx, dy] of [
      [-0.5, -0.3],
      [0.1, -0.6],
      [0.45, -0.1],
      [-0.2, 0.1],
      [0.2, 0.35],
      [-0.55, 0.3],
      [0.6, 0.4],
    ])
      l.put(cx + dx * r, cy + dy * r, 'w');
  });
}

const sprites: Sprites = {
  /** The product: three bagel balls on a plate. */
  ball: (kit) => {
    const k = kit(52, 40);
    k.layer((l) => {
      l.rect(4, 30, 44, 4, 'w');
      l.rect(8, 34, 36, 2, 'm');
    });
    ball(k, 15, 22, 9);
    ball(k, 37, 22, 9);
    ball(k, 26, 13, 10);
    return k.g;
  },

  /** A ball cut in half: white cream cheese inside. */
  cut: (kit) => {
    const k = kit(34, 34);
    k.layer((l) => {
      l.disk(17, 17, 14, 'o', 'N');
      l.disk(17, 17, 11, 'y', 'Y');
      l.disk(17, 17, 6, 'w', 'm');
    });
    k.put(15, 15, 'g');
    k.put(19, 18, 'g');
    k.put(16, 20, 'g');
    return k.g;
  },

  /** A frozen bag with a window showing the balls. */
  bag: (kit) => {
    const k = kit(32, 42);
    k.layer((l) => {
      l.rect(4, 4, 24, 34, 'c');
      l.rect(24, 4, 4, 34, 'C');
      l.rect(4, 4, 24, 3, 'C');
      l.rect(7, 10, 15, 6, 'w');
      l.rect(9, 12, 11, 1, 'C');
      l.rect(9, 14, 7, 1, 'C');
    });
    k.layer((l) => l.rect(7, 20, 16, 14, 'l'));
    ball(k, 12, 25, 3.5);
    ball(k, 19, 25, 3.5);
    ball(k, 15, 30, 3.5);
    k.put(26, 9, '*');
    k.put(6, 36, '*');
    return k.g;
  },

  /** The problem: a sliced bagel, a knife and cream cheese everywhere. */
  mess: (kit) => {
    const k = kit(60, 40);
    k.layer((l) => {
      l.disk(18, 20, 14, 'o', 'N');
      l.disk(18, 20, 11, 'w', 'm');
      l.disk(18, 20, 4, 'N');
    });
    k.layer((l) => {
      l.rect(30, 30, 18, 3, 'm');
      l.rect(30, 32, 18, 1, 'M');
      l.rect(48, 29, 9, 5, 'N');
    });
    k.layer((l) => l.rect(31, 28, 8, 2, 'w'));
    for (const [x, y] of [
      [36, 12],
      [37, 12],
      [36, 13],
      [42, 20],
      [43, 20],
      [46, 14],
      [50, 22],
      [51, 22],
      [51, 23],
      [34, 22],
      [4, 34],
      [5, 34],
    ])
      k.put(x, y, 'w');
    return k.g;
  },
};

export default sprites;
