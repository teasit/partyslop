// Wohnfunk – a voice-controlled sphere that talks to every gadget at home. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** Radio arcs to the left and right of (cx, cy). */
function radio(k: Kit, cx: number, cy: number, radii: number[]) {
  for (const r of radii)
    for (let y = cy - r - 1; y <= cy + r; y++)
      for (let x = cx - r - 1; x <= cx + r; x++) {
        const dx = x + 0.5 - cx;
        const dy = y + 0.5 - cy;
        if (Math.abs(Math.hypot(dx, dy) - r) < 0.7 && Math.abs(dy) < Math.abs(dx) * 0.7)
          k.put(x, y, 'u');
      }
}

const sprites: Sprites = {
  /** The product: a white sphere on a flat foot with a ring of coloured light. */
  sphere: (kit) => {
    const k = kit(50, 44);
    radio(k, 25, 20, [19, 23]);
    k.layer((l) => {
      l.disk(25, 20, 15, 'w', 'm');
      l.rect(14, 33, 22, 4, 'M');
    });
    k.layer((l) => {
      for (let i = 0; i < 6; i++) l.rect(13 + i * 4, 24, 4, 3, 'gcbupr'[i]);
    });
    k.put(19, 12, 'm');
    k.put(25, 10, 'm');
    k.put(31, 12, 'm');
    return k.g;
  },

  /** The problem: a pile of remote controls. */
  remotes: (kit) => {
    const k = kit(60, 40);
    const remote = (x: number, y: number, w: number, h: number, c: string) =>
      k.layer((l) => {
        l.rect(x, y, w, h, c);
        l.rect(x + 2, y + 2, w - 4, 2, 'r');
        for (let j = y + 6; j < y + h - 2; j += 3)
          for (let i = x + 2; i < x + w - 2; i += 3) l.put(i, j, 'm');
      });
    remote(4, 10, 10, 26, 'D');
    remote(16, 4, 10, 30, 'd');
    remote(28, 12, 12, 24, 'D');
    remote(42, 8, 10, 28, 'u');
    k.layer((l) => l.rect(2, 35, 56, 3, 'n'));
    return k.g;
  },

  /** A speech bubble with sound lines. */
  speech: (kit) => {
    const k = kit(40, 32);
    k.layer((l) => {
      l.rect(3, 3, 34, 18, 'w');
      l.rect(3, 19, 34, 2, 'm');
      l.rect(8, 21, 5, 3, 'w');
      l.rect(7, 24, 3, 3, 'w');
    });
    k.rect(8, 8, 3, 8, 'u');
    k.rect(13, 6, 3, 12, 'u');
    k.rect(18, 9, 3, 6, 'u');
    k.rect(23, 7, 3, 10, 'u');
    k.rect(28, 10, 3, 4, 'u');
    return k.g;
  },

  /** The reveal: a later flat hub with many small gadgets around it. */
  hubpro: (kit) => {
    const k = kit(62, 44);
    radio(k, 31, 24, [14]);
    k.layer((l) => {
      l.disk(31, 24, 10, 'D', 'd');
      l.disk(31, 24, 7, 'd');
    });
    k.layer((l) => {
      for (let i = 0; i < 6; i++) l.rect(26 + i * 2, 23, 2, 2, 'gcbupr'[i]);
    });
    const gadgets: [number, number, string][] = [
      [4, 4, 'y'],
      [4, 32, 'g'],
      [52, 4, 'c'],
      [52, 32, 'o'],
      [28, 2, 'p'],
    ];
    for (const [x, y, c] of gadgets) k.layer((l) => l.rect(x, y, 7, 7, c));
    return k.g;
  },
};

export default sprites;
