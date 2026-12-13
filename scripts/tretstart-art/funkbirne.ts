// Funkbirne – a colour LED light bulb controlled over Wi-Fi from the phone.
// Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** A light bulb, centre of the glass at (cx, cy), glass colour `c`/`C`. 22 wide, 32 tall. */
function bulb(k: Kit, cx: number, cy: number, c: string, C: string) {
  k.layer((l) => {
    l.disk(cx, cy, 10, c, C);
    l.rect(cx - 6, cy + 6, 12, 6, c);
    l.rect(cx + 3, cy + 6, 3, 6, C);
  });
  k.layer((l) => {
    l.rect(cx - 6, cy + 12, 12, 8, 'm');
    for (let y = cy + 13; y < cy + 20; y += 2) l.rect(cx - 6, y, 12, 1, 'M');
    l.rect(cx - 3, cy + 20, 6, 2, 'd');
  });
  k.rect(cx - 6, cy - 6, 2, 4, 'w');
}

const sprites: Sprites = {
  /** The bulb glowing in rainbow colours. */
  bulb: (kit) => {
    const k = kit(40, 40);
    k.paste(1, 9, ['^.....', '..^...']);
    k.paste(33, 6, ['...^..', '.^....']);
    bulb(k, 20, 13, 'u', 'U');
    k.rect(13, 6, 14, 4, 'p');
    k.rect(11, 10, 18, 4, 'c');
    k.rect(12, 14, 16, 4, 'g');
    k.rect(14, 18, 12, 1, 'g');
    k.rect(14, 7, 2, 4, 'w');
    return k.g;
  },

  /** Phone with a colour wheel. */
  phone: (kit) => {
    const k = kit(26, 42);
    k.layer((l) => {
      l.rect(4, 2, 18, 38, 'D');
      l.rect(6, 6, 14, 27, 'd');
      l.rect(11, 4, 4, 1, 'M');
      l.disk(13, 36.5, 1.6, 'M');
    });
    const cols = ['r', 'o', 'y', 'g', 'c', 'b', 'u', 'p'];
    for (let y = 11; y < 25; y++)
      for (let x = 6; x < 20; x++) {
        const dx = x + 0.5 - 13;
        const dy = y + 0.5 - 18;
        const d = Math.hypot(dx, dy);
        if (d <= 6.2) {
          const a = (Math.atan2(dy, dx) + Math.PI) / (2 * Math.PI);
          k.put(x, y, d < 1.8 ? 'w' : cols[Math.floor(a * 8) % 8]);
        }
      }
    k.rect(8, 27, 10, 2, 'y');
    return k.g;
  },

  /** The problem: a plain bulb and a wall switch – on or off, nothing else. */
  switch: (kit) => {
    const k = kit(52, 40);
    bulb(k, 14, 13, 'w', 'm');
    k.layer((l) => {
      l.rect(34, 10, 14, 22, 'w');
      l.rect(34, 28, 14, 4, 'm');
      l.rect(38, 14, 6, 12, 'm');
      l.rect(38, 14, 6, 5, 'M');
    });
    return k.g;
  },

  /** Several bulbs, each in its own colour. */
  room: (kit) => {
    const k = kit(68, 40);
    const c = [
      ['p', 'P'],
      ['c', 'C'],
      ['y', 'Y'],
    ];
    [12, 34, 56].forEach((x, i) => bulb(k, x + 0.5, 13, c[i][0], c[i][1]));
    return k.g;
  },
};

export default sprites;
