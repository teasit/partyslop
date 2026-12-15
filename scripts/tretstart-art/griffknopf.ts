// Griffknopf – pull-out knobs on the back of a phone. Palette: scripts/game-icons.ts.
import type { Kit, Sprites } from '../tretstart-art.ts';

/** Back of a phone, top left at (x, y), 20 × 36. */
function back(k: Kit, x: number, y: number, c: string, s: string) {
  k.layer((l) => {
    l.rect(x, y + 1, 20, 34, c);
    l.rect(x + 1, y, 18, 36, c);
    l.rect(x + 17, y + 1, 3, 34, s);
    l.rect(x + 3, y + 3, 4, 3, 'D');
  });
}

const sprites: Sprites = {
  /** Phone back with two knobs and the cable wound around them. */
  phone: (kit) => {
    const k = kit(36, 44);
    back(k, 8, 4, 'b', 'B');
    k.layer((l) => {
      l.rect(12, 16, 12, 18, 'w');
      l.rect(14, 18, 8, 14, 'b');
    });
    k.layer((l) => l.disk(18, 17, 4.5, 'y', 'Y'));
    k.layer((l) => l.disk(18, 32, 4.5, 'y', 'Y'));
    return k.g;
  },

  /** One knob from the side: base, folded neck, round top. */
  knob: (kit) => {
    const k = kit(34, 30);
    k.layer((l) => {
      l.rect(5, 23, 24, 3, 'b');
      l.rect(9, 19, 16, 4, 'M');
      l.rect(11, 15, 12, 4, 'm');
      l.rect(13, 11, 8, 4, 'M');
      l.rect(6, 6, 22, 5, 'y');
      l.rect(6, 9, 22, 2, 'Y');
    });
    return k.g;
  },

  /** The problem: earphones in a hopeless knot. */
  knot: (kit) => {
    const k = kit(48, 42);
    k.layer((l) => {
      for (let i = 0; i < 400; i++) {
        const t = i / 400;
        const x = 24 + Math.sin(t * 19) * 13;
        const y = 24 + Math.cos(t * 29) * 11;
        l.rect(Math.round(x), Math.round(y), 2, 2, i % 80 < 60 ? 'w' : 'm');
      }
    });
    for (const x of [8, 40]) {
      k.layer((l) => l.rect(x - 1, 10, 2, 12, 'w'));
      k.layer((l) => l.disk(x, 7, 4, 'r', 'R'));
    }
    return k.g;
  },

  /** The reveal: phones everywhere, each with a bright knob. */
  crowdphones: (kit) => {
    const k = kit(84, 44);
    const row: [number, string, string, string, string][] = [
      [4, 'b', 'B', 'y', 'Y'],
      [32, 'p', 'P', 'c', 'C'],
      [60, 'g', 'G', 'r', 'R'],
    ];
    for (const [x, c, s, d, e] of row) {
      back(k, x, 4, c, s);
      k.layer((l) => l.disk(x + 10, 24, 6, d, e));
    }
    return k.g;
  },
};

export default sprites;
