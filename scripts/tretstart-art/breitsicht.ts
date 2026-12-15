// Breitsicht – a very wide VR headset with two 4K displays. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** The wide visor seen from the front, top left at (x, y), 52 × 24. */
function visor(k: Kit, x: number, y: number, body: string, shade: string) {
  k.layer((l) => {
    l.rect(x, y + 8, 4, 8, 'D');
    l.rect(x + 48, y + 8, 4, 8, 'D');
  });
  k.layer((l) => {
    for (let j = 0; j < 20; j++) {
      const inset = j < 3 ? 3 - j : j > 16 ? j - 16 : 0;
      l.rect(x + 3 + inset, y + 2 + j, 46 - 2 * inset, 1, j > 14 ? shade : body);
    }
    l.rect(x + 22, y + 16, 8, 6, 'D');
  });
  k.layer((l) => {
    l.rect(x + 8, y + 6, 14, 7, 'c');
    l.rect(x + 30, y + 6, 14, 7, 'c');
    l.rect(x + 8, y + 11, 14, 2, 'C');
    l.rect(x + 30, y + 11, 14, 2, 'C');
  });
  k.put(x + 10, y + 7, 'w');
  k.put(x + 32, y + 7, 'w');
}

const sprites: Sprites = {
  visor: (kit) => {
    const k = kit(58, 30);
    visor(k, 3, 3, 'd', 'D');
    return k.g;
  },

  /** The problem: a small round view in a black frame, like a keyhole. */
  tunnel: (kit) => {
    const k = kit(52, 36);
    k.layer((l) => {
      l.rect(3, 3, 46, 30, 'D');
      l.disk(17, 18, 8, 'b');
      l.disk(35, 18, 8, 'b');
    });
    k.layer((l) => {
      l.rect(12, 20, 10, 6, 'g');
      l.rect(30, 20, 10, 6, 'g');
    });
    for (let y = 11; y < 26; y += 2)
      for (let x = 10; x < 43; x += 2) if ((x + y) % 4 === 1) k.put(x, y, 'B');
    return k.g;
  },

  /** An eye with a wide arc showing the field of view. */
  eye: (kit) => {
    const k = kit(52, 34);
    for (let a = -100; a <= 100; a += 2) {
      const r = (a * Math.PI) / 180;
      const x = Math.round(26 + 20 * Math.sin(r));
      const y = Math.round(28 - 20 * Math.cos(r));
      if (y >= 0 && y < 34) k.rect(x, y, 2, 2, 'y');
    }
    k.layer((l) => {
      for (let j = 0; j < 9; j++) {
        const w = Math.round(10 * Math.sin(((j + 0.5) / 9) * Math.PI));
        l.rect(26 - w, 23 + j, 2 * w, 1, 'w');
      }
      l.disk(26, 27.5, 3.2, 'b', 'B');
      l.disk(26, 27.5, 1.4, 'd');
    });
    return k.g;
  },

  /** The reveal: a row of headsets – the product family that grew from the campaign. */
  family: (kit) => {
    const k = kit(64, 52);
    visor(k, 6, 2, 'm', 'M');
    visor(k, 2, 16, 'u', 'U');
    visor(k, 10, 28, 'd', 'D');
    return k.g;
  },
};

export default sprites;
