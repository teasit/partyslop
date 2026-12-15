// Greifling – a small programmable robot arm for the desk. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** Desk robot arm: base, two arm segments, tool head; top left at (x, y), 44 × 44. */
function arm(k: Kit, x: number, y: number, tool: 'pen' | 'grip' = 'pen') {
  // base
  k.layer((l) => {
    l.rect(x + 2, y + 36, 20, 8, 'D');
    l.rect(x + 2, y + 42, 20, 2, 'd');
    l.rect(x + 5, y + 28, 14, 9, 'm');
    l.rect(x + 15, y + 28, 4, 9, 'M');
  });
  // lower arm (rises up and right)
  k.layer((l) => {
    for (let i = 0; i < 18; i++)
      l.rect(x + 9 + Math.floor(i * 0.45), y + 28 - i, 6, 1, i % 6 === 5 ? 'B' : 'b');
  });
  k.layer((l) => l.disk(x + 18, y + 10, 4, 'm', 'M'));
  // upper arm (goes right and down)
  k.layer((l) => {
    for (let i = 0; i < 20; i++) l.rect(x + 19 + i, y + 8 + Math.floor(i * 0.4), 1, 5, 'b');
    l.rect(x + 19, y + 12, 20, 1, 'B');
  });
  k.layer((l) => l.disk(x + 18, y + 10, 2, 'y'));
  // tool head
  k.layer((l) => {
    l.rect(x + 36, y + 15, 6, 6, 'D');
    if (tool === 'pen') {
      l.rect(x + 38, y + 21, 2, 9, 'r');
      l.rect(x + 38, y + 30, 2, 2, 'k');
    } else {
      l.rect(x + 35, y + 21, 2, 6, 'm');
      l.rect(x + 41, y + 21, 2, 6, 'm');
    }
  });
}

const sprites: Sprites = {
  arm: (kit) => {
    const k = kit(50, 50);
    arm(k, 2, 3);
    return k.g;
  },

  /** The problem: a big orange factory robot behind a yellow-black fence. */
  fence: (kit) => {
    const k = kit(56, 46);
    k.layer((l) => {
      l.rect(14, 34, 22, 8, 'O');
      l.rect(18, 22, 12, 12, 'o');
      l.rect(26, 22, 4, 12, 'O');
      for (let i = 0; i < 14; i++) l.rect(22 + i, 20 - Math.floor(i * 0.9), 7, 5, 'o');
      l.rect(36, 4, 8, 12, 'o');
      l.rect(40, 16, 3, 6, 'M');
    });
    k.layer((l) => {
      l.rect(2, 26, 52, 3, 'y');
      l.rect(2, 36, 52, 3, 'y');
      for (const x of [2, 17, 32, 47]) l.rect(x, 22, 3, 22, 'm');
    });
    for (let x = 2; x < 54; x += 4) {
      k.rect(x, 26, 2, 3, 'k');
      k.rect(x + 1, 36, 2, 3, 'k');
    }
    return k.g;
  },

  /** Step 2: a laptop with a block-code program. */
  code: (kit) => {
    const k = kit(46, 34);
    k.layer((l) => {
      l.rect(7, 3, 32, 22, 'D');
      l.rect(2, 25, 42, 5, 'm');
      l.rect(2, 28, 42, 2, 'M');
    });
    k.layer((l) => {
      l.rect(10, 6, 26, 16, 'w');
    });
    k.rect(12, 8, 10, 3, 'y');
    k.rect(14, 12, 12, 3, 'b');
    k.rect(14, 16, 9, 3, 'g');
    k.rect(12, 19, 6, 2, 'y');
    return k.g;
  },

  /** Step 3: the arm's pen drawing a wavy line on paper. */
  pen: (kit) => {
    const k = kit(46, 36);
    k.layer((l) => {
      l.rect(3, 22, 40, 11, 'w');
      l.rect(3, 31, 40, 2, 'm');
    });
    for (let x = 6; x < 30; x++) k.put(x, 26 + Math.round(Math.sin(x / 3) * 2), 'b');
    k.layer((l) => {
      l.rect(26, 2, 10, 8, 'D');
      l.rect(29, 10, 4, 12, 'r');
      l.rect(30, 22, 2, 3, 'k');
      l.rect(36, 4, 8, 4, 'b');
    });
    return k.g;
  },

  /** Reveal: a stock-exchange bell with confetti. */
  bell: (kit) => {
    const k = kit(48, 46);
    k.layer((l) => {
      l.rect(22, 3, 4, 5, 'N');
      l.disk(24, 18, 11, 'y', 'Y');
      l.rect(11, 18, 26, 12, 'y');
      l.rect(31, 18, 6, 12, 'Y');
      l.rect(8, 30, 32, 4, 'Y');
      l.disk(24, 36, 3, 'Y');
    });
    k.rect(16, 14, 2, 10, 'w');
    for (const [x, y, c] of [
      [4, 8, 'r'],
      [8, 3, 'b'],
      [40, 6, 'g'],
      [44, 14, 'p'],
      [3, 22, 'c'],
      [42, 28, 'r'],
      [6, 40, 'g'],
      [41, 40, 'b'],
    ] as [number, number, string][])
      k.layer((l) => l.rect(x, y, 2, 2, c));
    return k.g;
  },
};

export default sprites;
