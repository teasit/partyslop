// Blasenblick – a lens that turns lights into soap bubbles. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** A soap bubble: ring, transparent middle, highlight. */
function bubble(k: Kit, cx: number, cy: number, r: number, ch: string) {
  k.layer((l) => {
    l.disk(cx, cy, r, ch);
    l.disk(cx, cy, r - 1.5, 'l');
  });
  k.rect(Math.floor(cx - r / 2), Math.floor(cy - r / 2), 2, 1, 'w');
  k.put(Math.floor(cx - r / 2), Math.floor(cy - r / 2) + 1, 'w');
}

const sprites: Sprites = {
  /** The lens from the front left: silver barrel, big glass. */
  lens: (kit) => {
    const k = kit(50, 42);
    k.layer((l) => {
      l.rect(20, 5, 26, 32, 'M');
      l.rect(20, 5, 26, 4, 'm');
      l.rect(20, 33, 26, 4, 'd');
      l.rect(26, 5, 5, 32, 'D');
      l.rect(36, 5, 5, 32, 'D');
    });
    for (let y = 7; y < 36; y += 3) {
      k.rect(26, y, 5, 1, 'M');
      k.rect(36, y, 5, 1, 'M');
    }
    k.layer((l) => l.disk(19, 21, 17, 'm', 'M'));
    k.layer((l) => {
      l.disk(19, 21, 13, 'D');
      l.disk(19, 21, 11, 'u', 'U');
      l.disk(19, 21, 7, 'b', 'B');
    });
    k.rect(13, 14, 4, 2, 'w');
    k.rect(12, 16, 2, 3, 'w');
    k.rect(24, 26, 2, 2, 'p');
    return k.g;
  },

  bubbles: (kit) => {
    const k = kit(50, 38);
    bubble(k, 13, 14, 9, 'p');
    bubble(k, 33, 11, 7, 'c');
    bubble(k, 25, 28, 8, 'y');
    bubble(k, 42, 26, 5, 'p');
    bubble(k, 7, 31, 4, 'c');
    return k.g;
  },

  /** Three identical grey snapshots. */
  dull: (kit) => {
    const k = kit(52, 36);
    for (const [x, y] of [
      [3, 3],
      [13, 7],
      [23, 11],
    ]) {
      k.layer((l) => {
        l.rect(x, y, 26, 21, 'w');
        l.rect(x + 2, y + 2, 22, 14, 'm');
      });
      k.rect(x + 2, y + 12, 22, 4, 'M');
      k.disk(x + 13, y + 8, 3, 'd');
      k.rect(x + 9, y + 11, 8, 5, 'd');
    }
    return k.g;
  },

  /** A bubble bursts. */
  burst: (kit) => {
    const k = kit(40, 38);
    k.layer((l) => {
      for (let y = 0; y < 38; y++)
        for (let x = 0; x < 40; x++) {
          const d = Math.hypot(x - 19.5, y - 18.5);
          const a = Math.atan2(y - 18.5, x - 19.5);
          if (d > 10 && d < 13 && Math.sin(a * 6) > -0.3) l.put(x, y, 'c');
        }
    });
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      k.layer((l) =>
        l.rect(
          Math.round(19 + Math.cos(a) * 16),
          Math.round(18 + Math.sin(a) * 16),
          2,
          2,
          i % 2 ? 'p' : 'l',
        ),
      );
    }
    return k.g;
  },
};

export default sprites;
