// Bratfunk – a wireless meat thermometer. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** A phone, 18 × 34 at (3, 2); `screen` fills the display (6–17 × 6–28). */
function phone(k: Kit, screen: (k: Kit) => void) {
  k.layer((l) => {
    l.rect(3, 2, 18, 34, 'D');
    l.rect(6, 6, 12, 23, 'b');
    l.rect(10, 4, 4, 1, 'M');
    l.disk(12, 32.5, 1.6, 'M');
  });
  screen(k);
}

/** A steak, 36 × 22. */
function steak(k: Kit, x: number, y: number, meat: string, shade: string, fat: string) {
  k.layer((l) => {
    l.disk(x + 11, y + 11, 11, fat);
    l.disk(x + 24, y + 12, 10, fat);
    l.disk(x + 11, y + 11, 9, meat, shade);
    l.disk(x + 24, y + 12, 8, meat, shade);
    l.rect(x + 11, y + 5, 12, 14, meat);
    l.disk(x + 10, y + 10, 3, fat);
  });
}

const sprites: Sprites = {
  /** The steel probe with a black handle, stuck in a steak, sending waves. */
  probe: (kit) => {
    const k = kit(58, 42);
    steak(k, 3, 17, 'r', 'R', 'w');
    k.layer((l) => {
      for (let i = 0; i < 18; i++) l.rect(22 + i, 27 - i, 4, 3, i < 10 ? 'm' : 'd');
      l.rect(38, 7, 5, 5, 'D');
    });
    for (const r of [6, 10, 14])
      for (let y = 0; y < 42; y++)
        for (let x = 0; x < 58; x++) {
          const dx = x - 41;
          const dy = y - 9;
          if (Math.abs(Math.hypot(dx, dy) - r) < 0.75 && dx > Math.abs(dy) * 0.9) k.put(x, y, 'C');
        }
    return k.g;
  },

  /** Perfect steak on a plate. */
  steak: (kit) => {
    const k = kit(50, 34);
    k.layer((l) => {
      for (let y = 0; y < 34; y++)
        for (let x = 0; x < 50; x++)
          if (Math.hypot((x - 24.5) / 22, (y - 17) / 14) < 1) l.put(x, y, y > 24 ? 'm' : 'w');
    });
    steak(k, 8, 5, 'n', 'N', 's');
    for (const x of [16, 23, 30]) for (let i = 0; i < 9; i++) k.rect(x + i / 2, 12 + i, 2, 1, 'N');
    k.layer((l) => l.disk(37, 24, 3, 'g', 'G'));
    return k.g;
  },

  /** Charcoal with smoke. */
  burnt: (kit) => {
    const k = kit(44, 40);
    steak(k, 4, 15, 'D', 'k', 'd');
    for (const [x, y] of [
      [12, 25],
      [20, 30],
      [28, 24],
    ])
      k.rect(x, y, 3, 1, 'o');
    for (const x of [11, 21, 31])
      k.layer((l) => {
        l.rect(x, 9, 3, 4, 'm');
        l.rect(x + 2, 5, 3, 4, 'm');
        l.rect(x, 2, 3, 3, 'm');
      });
    return k.g;
  },

  /** Thermometer dial in the app. */
  phone: (kit) => {
    const k = kit(24, 38);
    phone(k, (s) => {
      s.disk(12, 14, 5.5, 'w');
      s.disk(12, 14, 4, 'r', 'R');
      s.rect(12, 11, 1, 4, 'w');
      s.rect(7, 22, 10, 2, 'g');
      s.rect(7, 25, 6, 2, 'y');
    });
    return k.g;
  },
};

export default sprites;
