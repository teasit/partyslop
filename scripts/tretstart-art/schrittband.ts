// Schrittband – a fitness wristband with an app, from a headset and speaker maker.
// Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** The wristband seen from the side: an open oval with textured band, top left at (x, y), 36 × 30. */
function band(k: Kit, x: number, y: number, c: string, C: string) {
  k.layer((l) => {
    for (let j = 0; j < 30; j++)
      for (let i = 0; i < 36; i++) {
        const dx = (i + 0.5 - 18) / 18;
        const dy = (j + 0.5 - 15) / 15;
        const d = dx * dx + dy * dy;
        if (d <= 1 && d >= 0.45 && !(dx > 0.55 && Math.abs(dy) < 0.3))
          l.put(x + i, y + j, (i + j) % 4 === 0 ? C : dy > 0.3 ? C : c);
      }
  });
  k.layer((l) => {
    l.rect(x + 28, y + 9, 4, 3, 'M');
    l.rect(x + 28, y + 18, 4, 3, 'M');
  });
}

const sprites: Sprites = {
  band: (kit) => {
    const k = kit(42, 36);
    band(k, 3, 3, 'r', 'R');
    return k.g;
  },

  /** Phone with the app: a ring of steps, a moon for sleep. */
  phone: (kit) => {
    const k = kit(26, 42);
    k.layer((l) => {
      l.rect(4, 2, 18, 38, 'D');
      l.rect(6, 6, 14, 27, 'd');
      l.rect(11, 4, 4, 1, 'M');
      l.disk(13, 36.5, 1.6, 'M');
    });
    for (let y = 8; y < 22; y++)
      for (let x = 6; x < 20; x++) {
        const d = Math.hypot(x + 0.5 - 13, y + 0.5 - 15);
        if (d <= 5.5 && d >= 3.6)
          k.put(x, y, Math.atan2(y + 0.5 - 15, x + 0.5 - 13) < 1.6 ? 'g' : 'M');
      }
    k.paste(8, 24, ['.yy...', 'y.....', 'y.....', '.yy...']);
    k.rect(14, 25, 4, 1, 'c');
    k.rect(14, 27, 3, 1, 'c');
    return k.g;
  },

  /** The problem: a couch with a remote, nobody moves. */
  couch: (kit) => {
    const k = kit(54, 34);
    k.layer((l) => {
      l.rect(5, 5, 44, 15, 'u');
      l.rect(5, 17, 44, 3, 'U');
    });
    k.layer((l) => {
      l.rect(2, 14, 8, 14, 'u');
      l.rect(44, 14, 8, 14, 'u');
      l.rect(8, 18, 38, 8, 'u');
      l.rect(8, 24, 38, 2, 'U');
      l.rect(4, 28, 3, 3, 'N');
      l.rect(47, 28, 3, 3, 'N');
    });
    k.layer((l) => {
      l.rect(22, 15, 10, 4, 'D');
      l.put(24, 16, 'r');
      l.put(27, 16, 'm');
      l.put(29, 16, 'm');
    });
    return k.g;
  },

  /** A small wireless speaker: rounded block with a grille. */
  speaker: (kit) => {
    const k = kit(44, 28);
    k.layer((l) => {
      l.rect(4, 6, 36, 18, 'b');
      l.rect(5, 5, 34, 1, 'b');
      l.rect(4, 21, 36, 3, 'B');
    });
    for (let y = 9; y < 20; y += 2)
      for (let x = 7; x < 37; x += 2) k.put(x + (y % 4 === 1 ? 1 : 0), y, 'B');
    k.rect(17, 3, 10, 2, 'M');
    k.paste(1, 1, ['^..', '.^.', '^..']);
    k.paste(40, 1, ['..^', '.^.', '..^']);
    return k.g;
  },

  /** The reveal: leftover wristbands with red sale tags. */
  sale: (kit) => {
    const k = kit(58, 44);
    band(k, 2, 12, 'm', 'M');
    band(k, 20, 4, 'r', 'R');
    for (const [x, y] of [
      [38, 22],
      [14, 2],
    ] as const)
      k.layer((l) => {
        l.rect(x, y, 14, 9, 'y');
        l.rect(x, y + 7, 14, 2, 'Y');
        l.disk(x + 2.5, y + 2.5, 1.2, 'w');
        l.rect(x + 5, y + 3, 7, 1, 'R');
        l.rect(x + 5, y + 5, 5, 1, 'R');
      });
    return k.g;
  },
};

export default sprites;
