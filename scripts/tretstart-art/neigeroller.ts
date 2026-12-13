// Neigeroller – a self-balancing two-wheeled scooter you steer by leaning. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** Scooter seen from the side: wheel, deck, tilted pole with handlebar. `lean` shifts the bar. */
function scooter(k: Kit, x: number, y: number, lean: number, pole = 28) {
  k.layer((l) => {
    const base = y + 28;
    const top = base - pole;
    for (let j = 0; j <= pole; j++) {
      const px = Math.round(x + 12 + (lean * (pole - j)) / pole);
      l.rect(px, top + j, 3, 1, j < 3 ? 'D' : 'm');
      l.put(px + 2, top + j, j < 3 ? 'd' : 'M');
    }
    l.rect(x + 12 + lean - 5, top, 13, 3, 'D');
    l.rect(x + 2, base, 24, 4, 'D');
    l.rect(x + 2, base + 3, 24, 1, 'd');
  });
  k.layer((l) => {
    l.disk(x + 14, y + 36, 7, 'd', 'D');
    l.disk(x + 14, y + 36, 3.5, 'm', 'M');
    l.disk(x + 14, y + 36, 1.2, 'D');
  });
}

/** Little rider, feet at (x, base), leaning by `lean` px at the head; arm reaches to (hx, hy). */
function rider(
  k: Kit,
  x: number,
  base: number,
  lean: number,
  shirt: string,
  shade: string,
  hx: number,
  hy: number,
) {
  k.layer((l) => {
    for (let j = 0; j < 9; j++) {
      const px = Math.round(x + (lean * (9 - j)) / 26);
      l.rect(px, base - 9 + j, 2, 1, 'd');
      l.rect(px + 4, base - 9 + j, 2, 1, 'd');
    }
    for (let j = 0; j < 9; j++) {
      const px = Math.round(x - 1 + (lean * (18 - j)) / 26);
      l.rect(px, base - 18 + j, 8, 1, shirt);
      l.rect(px + 6, base - 18 + j, 2, 1, shade);
    }
    l.disk(x + 3 + lean, base - 22, 3.6, 's', 'S');
    l.rect(x + 1 + lean, base - 26, 5, 2, 'N');
  });
  k.layer((l) => {
    const sx = x + 3 + Math.round((lean * 15) / 26);
    const sy = base - 15;
    for (let t = 0; t <= 1; t += 0.1)
      l.rect(Math.round(sx + (hx - sx) * t), Math.round(sy + (hy - sy) * t), 2, 2, shirt);
    l.rect(hx, hy, 2, 2, 's');
  });
}

const sprites: Sprites = {
  /** The product: a scooter standing upright on its own. */
  scooter: (kit) => {
    const k = kit(34, 48);
    scooter(k, 3, 3, 0);
    k.paste(27, 6, ['^..', '.*.', '..^']);
    return k.g;
  },

  /** Rider leaning forward, speed lines behind. */
  rider: (kit) => {
    const k = kit(46, 48);
    scooter(k, 13, 3, 8, 16);
    rider(k, 20, 31, 9, 'b', 'B', 31, 15);
    for (const [x, y, w] of [
      [2, 12, 8],
      [5, 18, 7],
      [2, 24, 9],
    ])
      k.rect(x, y, w, 1, 'c');
    return k.g;
  },

  /** Rider leaning back to stop, a red stop dot. */
  stop: (kit) => {
    const k = kit(46, 48);
    scooter(k, 9, 3, -2, 16);
    rider(k, 18, 31, -5, 'g', 'G', 24, 15);
    k.layer((l) => {
      l.disk(38, 10, 5, 'r', 'R');
      l.rect(35, 9, 7, 2, 'w');
    });
    return k.g;
  },

  /** The problem: cars bumper to bumper. */
  jam: (kit) => {
    const k = kit(66, 34);
    const car = (x: number, y: number, c: string, s: string) => {
      k.layer((l) => {
        l.rect(x + 4, y, 12, 6, c);
        l.rect(x + 6, y + 1, 8, 4, 'l');
        l.rect(x, y + 6, 22, 7, c);
        l.rect(x, y + 11, 22, 2, s);
        l.put(x + 21, y + 8, 'y');
      });
      k.layer((l) => {
        l.disk(x + 5, y + 13, 2.6, 'd');
        l.disk(x + 17, y + 13, 2.6, 'd');
      });
    };
    car(2, 6, 'r', 'R');
    car(23, 6, 'b', 'B');
    car(44, 6, 'y', 'Y');
    k.rect(0, 22, 66, 1, 'M');
    k.rect(0, 23, 66, 10, 'M');
    for (let i = 2; i < 64; i += 9) k.rect(i, 27, 5, 2, 'w');
    return k.g;
  },
};

export default sprites;
