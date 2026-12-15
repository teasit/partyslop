// Ringpuls – a sleep and health tracking ring with an app. Palette: scripts/game-icons.ts.
import type { Sprites } from '../tretstart-art.ts';

const sprites: Sprites = {
  /** The ring seen at an angle: dark band, glowing sensor lights inside. */
  ring: (kit) => {
    const k = kit(44, 40);
    k.layer((l) => {
      for (let y = 0; y < 34; y++)
        for (let x = 0; x < 44; x++) {
          const dx = (x + 0.5 - 22) / 19;
          const dy = (y + 0.5 - 20) / 15;
          const d = Math.hypot(dx, dy);
          if (d <= 1 && d >= 0.68) l.put(x, y, y > 22 ? 'M' : 'm');
        }
    });
    k.layer((l) => {
      for (let x = 6; x < 38; x++) {
        const dx = (x + 0.5 - 22) / 19;
        const y = Math.round(20 + 15 * Math.sqrt(Math.max(0, 1 - dx * dx)));
        l.rect(x, y - 1, 1, 3, 'D');
      }
    });
    k.layer((l) => {
      l.rect(17, 30, 3, 2, 'r');
      l.rect(22, 30, 3, 2, 'g');
    });
    k.put(10, 8, 'w');
    k.put(11, 7, 'w');
    k.put(12, 6, 'w');
    return k.g;
  },

  /** Phone with three score rings (sleep, readiness, activity). */
  phone: (kit) => {
    const k = kit(28, 44);
    k.layer((l) => {
      l.rect(4, 2, 20, 40, 'D');
      l.rect(6, 6, 16, 29, 'd');
      l.rect(12, 4, 4, 1, 'M');
      l.disk(14, 38.5, 1.6, 'M');
    });
    const ring = (cx: number, cy: number, r: number, c: string, upto: number) => {
      for (let y = 6; y < 35; y++)
        for (let x = 6; x < 22; x++) {
          const dx = x + 0.5 - cx;
          const dy = y + 0.5 - cy;
          const d = Math.hypot(dx, dy);
          const a = (Math.atan2(dx, -dy) + 2 * Math.PI) % (2 * Math.PI);
          if (d <= r && d >= r - 1.6) k.put(x, y, a <= upto * 2 * Math.PI ? c : 'D');
        }
    };
    ring(14, 13, 5.5, 'u', 0.85);
    ring(10, 26, 3.8, 'g', 0.7);
    ring(18, 26, 3.8, 'c', 0.55);
    return k.g;
  },

  /** The problem: someone asleep in bed under a moon with "Z"s. */
  bed: (kit) => {
    const k = kit(56, 40);
    k.layer((l) => {
      l.rect(3, 14, 4, 22, 'n');
      l.rect(49, 22, 4, 14, 'n');
      l.rect(5, 24, 46, 8, 'n');
      l.rect(5, 30, 46, 2, 'N');
    });
    k.layer((l) => {
      l.rect(7, 18, 10, 6, 'w');
      l.disk(14, 17, 4, 's', 'S');
      l.rect(11, 13, 6, 2, 'N');
    });
    k.layer((l) => {
      l.rect(17, 17, 32, 7, 'b');
      l.rect(17, 22, 32, 2, 'B');
    });
    k.layer((l) => {
      for (let y = 0; y < 14; y++)
        for (let x = 38; x < 54; x++) {
          const a = Math.hypot(x + 0.5 - 45, y + 0.5 - 7);
          const b = Math.hypot(x + 0.5 - 48, y + 0.5 - 5);
          if (a <= 5.5 && b > 4.5) l.put(x, y, 'y');
        }
    });
    k.paste(24, 2, [
      'ddddd......',
      '...d.......',
      '..d...dddd.',
      '.d.....d...',
      'ddddd.d....',
      '......dddd.',
    ]);
    return k.g;
  },

  /** The reveal: a trophy with the ring on top. */
  trophy: (kit) => {
    const k = kit(44, 48);
    k.layer((l) => {
      l.rect(10, 14, 24, 14, 'y');
      l.rect(12, 28, 20, 4, 'y');
      l.rect(15, 32, 14, 3, 'Y');
      l.rect(19, 35, 6, 4, 'Y');
      l.rect(12, 39, 20, 5, 'n');
      l.rect(28, 14, 6, 18, 'Y');
      l.rect(4, 16, 6, 2, 'y');
      l.rect(4, 16, 2, 8, 'y');
      l.rect(4, 22, 7, 2, 'y');
      l.rect(34, 16, 6, 2, 'Y');
      l.rect(38, 16, 2, 8, 'Y');
      l.rect(33, 22, 7, 2, 'Y');
    });
    k.layer((l) => {
      l.disk(22, 7, 6, 'm');
      l.disk(22, 7, 3.5, 'w');
    });
    k.put(13, 17, 'w');
    k.put(13, 18, 'w');
    k.put(13, 19, 'w');
    return k.g;
  },
};

export default sprites;
