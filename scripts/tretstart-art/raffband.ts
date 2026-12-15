// Raffband – an elastic band that turns any top into a crop top. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** A jumper, top left (x, y), 34 wide, body `h` high. */
function jumper(k: Kit, x: number, y: number, h: number) {
  k.layer((l) => {
    for (let i = 0; i < 20; i++) {
      const o = Math.round(i / 5);
      l.rect(x + 4 - o, y + 3 + i, 8, 1, 'c');
      l.rect(x + 22 + o, y + 3 + i, 8, 1, 'C');
    }
    l.rect(x, y + 22, 8, 3, 'C');
    l.rect(x + 26, y + 22, 8, 3, 'C');
  });
  k.layer((l) => {
    l.rect(x + 8, y + 1, 18, h, 'c');
    l.rect(x + 22, y + 1, 4, h, 'C');
    l.rect(x + 13, y, 8, 3, 'C');
  });
}

const sprites: Sprites = {
  band: (kit) => {
    const k = kit(46, 26);
    k.layer((l) => {
      for (let y = 0; y < 20; y++)
        for (let x = 0; x < 42; x++) {
          const o = Math.hypot((x - 20.5) / 20.5, (y - 9.5) / 9.5);
          const i = Math.hypot((x - 20.5) / 15.5, (y - 7.5) / 4.5);
          if (o <= 1 && i > 1) l.put(x + 2, y + 3, y > 13 ? 'P' : 'p');
        }
    });
    for (let x = 12; x < 34; x += 3) k.rect(x, 17, 1, 3, 'w');
    return k.g;
  },
  /** The problem: a jumper that is far too long. */
  sack: (kit) => {
    const k = kit(40, 48);
    jumper(k, 3, 3, 40);
    for (const y of [24, 30, 36]) k.rect(14, y, 9, 1, 'C');
    return k.g;
  },
  /** The same jumper, short, with the band at the hem. */
  crop: (kit) => {
    const k = kit(40, 42);
    k.layer((l) => {
      l.rect(12, 20, 16, 9, 's');
      l.rect(25, 20, 3, 9, 'S');
      l.rect(10, 29, 20, 10, 'b');
      l.rect(26, 29, 4, 10, 'B');
    });
    jumper(k, 3, 3, 19);
    k.layer((l) => {
      l.rect(10, 20, 20, 3, 'p');
      l.rect(10, 22, 20, 1, 'P');
    });
    return k.g;
  },
};
export default sprites;
