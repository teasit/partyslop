// Hummerbude – a lobster-roll food truck. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** Food truck, top left at (x, y), 44 × 30: serving hatch, awning, lobster sign. */
function truck(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x, y + 4, 32, 20, 'w');
    l.rect(x + 28, y + 4, 4, 20, 'm');
    l.rect(x, y + 20, 32, 4, 'r');
    l.rect(x + 32, y + 10, 11, 14, 'r');
    l.rect(x + 34, y + 12, 6, 5, 'l');
    l.rect(x + 41, y + 20, 2, 4, 'R');
    l.rect(x + 4, y + 9, 18, 8, 'd');
    l.rect(x + 5, y + 10, 16, 6, 'y');
  });
  // awning over the hatch
  k.layer((l) => {
    for (let i = 0; i < 5; i++) l.rect(x + 3 + i * 4, y + 5, 4, 3, i % 2 ? 'w' : 'r');
    l.rect(x + 3, y + 7, 20, 1, 'R');
  });
  // little lobster on the side panel
  k.paste(x + 23, y + 10, ['r...r', 'r...r', '.rrr.', '..r..', '.r.r.']);
  for (const cx of [x + 8, x + 35])
    k.layer((l) => {
      l.disk(cx, y + 25, 4, 'd');
      l.disk(cx, y + 25, 1.6, 'M');
    });
}

/** Lobster seen from above, centre (cx, cy). */
function lobster(k: Kit, cx: number, cy: number) {
  k.layer((l) => {
    // claws
    l.disk(cx - 9, cy - 11, 4, 'r', 'R');
    l.disk(cx + 9, cy - 11, 4, 'r', 'R');
    l.rect(cx - 10, cy - 15, 2, 3, 'w');
    l.rect(cx + 8, cy - 15, 2, 3, 'w');
    l.rect(cx - 7, cy - 8, 3, 3, 'R');
    l.rect(cx + 4, cy - 8, 3, 3, 'R');
  });
  k.layer((l) => {
    // body and tail
    l.rect(cx - 4, cy - 8, 8, 10, 'r');
    l.rect(cx + 2, cy - 8, 2, 10, 'R');
    for (let i = 0; i < 4; i++) {
      const w = 7 - i;
      l.rect(cx - Math.ceil(w / 2), cy + 2 + i * 3, w, 3, i % 2 ? 'R' : 'r');
    }
    l.rect(cx - 4, cy + 14, 8, 2, 'R');
    // legs
    for (const dy of [-5, -2, 1]) {
      l.rect(cx - 7, cy + dy, 3, 1, 'R');
      l.rect(cx + 4, cy + dy, 3, 1, 'R');
    }
  });
  k.put(cx - 2, cy - 7, 'k');
  k.put(cx + 1, cy - 7, 'k');
  k.paste(cx - 5, cy - 14, ['*....', '.*...', '..*..']);
}

const sprites: Sprites = {
  /** The truck (title slide). */
  laster: (kit) => {
    const k = kit(48, 32);
    truck(k, 2, 1);
    return k.g;
  },

  /** A whole red lobster: the problem (fine dining) and the first step. */
  hummer: (kit) => {
    const k = kit(32, 36);
    lobster(k, 16, 18);
    return k.g;
  },

  /** A lobster roll: toasted bun, pink lobster meat, green garnish. */
  roll: (kit) => {
    const k = kit(40, 24);
    k.layer((l) => {
      l.rect(4, 11, 32, 8, 'y');
      l.rect(4, 17, 32, 2, 'Y');
      l.rect(5, 19, 30, 2, 'n');
    });
    k.layer((l) => {
      for (const [x, y] of [
        [7, 8],
        [12, 7],
        [17, 8],
        [22, 7],
        [27, 8],
        [32, 9],
      ])
        l.disk(x, y + 1, 3, 'r', 'R');
    });
    for (const x of [9, 15, 21, 27, 31]) k.put(x, 6, 'g');
    for (const x of [8, 13, 18, 24, 29]) k.rect(x, 8, 2, 1, 'w');
    k.layer((l) => {
      l.rect(3, 12, 2, 7, 'Y');
      l.rect(35, 12, 2, 7, 'Y');
    });
    return k.g;
  },

  /** The reveal: a fleet of trucks. */
  flotte: (kit) => {
    const k = kit(64, 52);
    truck(k, 18, 1);
    truck(k, 2, 20);
    return k.g;
  },
};

export default sprites;
