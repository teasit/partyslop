// Saftwerk – a Wi-Fi juice press with sealed fruit packs. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** Sealed juice pack with a fruit label and a QR code, top left at (x, y), 18 × 30. */
function pack(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x, y, 18, 30, 'g');
    l.rect(x + 14, y, 4, 30, 'G');
    l.rect(x, y, 18, 3, 'G');
    for (let i = x + 1; i < x + 18; i += 2) l.put(i, y + 1, 'g');
    l.rect(x + 3, y + 5, 10, 7, 'w');
    l.disk(x + 6.5, y + 8.5, 2.5, 'o', 'O');
    l.put(x + 6, y + 5, 'G');
    l.rect(x + 10, y + 7, 2, 1, 'm');
    l.rect(x + 10, y + 9, 2, 1, 'm');
    l.rect(x + 3, y + 15, 11, 11, 'w');
    l.paste(x + 4, y + 16, [
      'kkk.k.kkk',
      'k.k..kk.k',
      'kkk.k.kkk',
      '....kk...',
      'k.kk..k.k',
      '.k..kk.k.',
      'kkk.k..kk',
      'k.k.kkk..',
      'kkk..k.kk',
    ]);
  });
}

/** Glass of juice, top left at (x, y), 12 × 14. */
function glass(k: Kit, x: number, y: number) {
  k.layer((l) => {
    for (let j = 0; j < 14; j++) {
      const inset = j > 10 ? 1 : 0;
      l.rect(x + inset, y + j, 12 - 2 * inset, 1, j < 4 ? 'l' : 'o');
      l.put(x + 10 - inset, y + j, j < 4 ? 'c' : 'O');
    }
    l.put(x + 2, y + 5, 'y');
    l.put(x + 2, y + 6, 'y');
  });
}

const sprites: Sprites = {
  /** The press: white cabinet, window with a pack inside, Wi-Fi light, glass under the spout. */
  press: (kit) => {
    const k = kit(44, 52);
    k.layer((l) => {
      l.rect(8, 3, 28, 40, 'w');
      l.rect(31, 3, 5, 40, 'm');
      l.rect(9, 2, 26, 1, 'w');
      l.rect(6, 43, 32, 3, 'M');
      l.rect(6, 46, 32, 2, 'd');
    });
    k.layer((l) => {
      l.rect(11, 7, 19, 20, 'M');
      l.rect(13, 9, 15, 16, 'd');
      l.rect(16, 11, 9, 12, 'g');
      l.rect(22, 11, 3, 12, 'G');
      l.rect(18, 15, 4, 4, 'w');
      l.rect(28, 13, 1, 8, 'D');
    });
    k.put(20, 4, 'c');
    k.put(21, 4, 'c');
    k.put(23, 4, 'C');
    k.layer((l) => l.rect(11, 29, 22, 14, 'D'));
    k.rect(19, 29, 4, 1, 'M');
    glass(k, 16, 29);
    return k.g;
  },

  pack: (kit) => {
    const k = kit(24, 36);
    pack(k, 3, 3);
    return k.g;
  },

  glass: (kit) => {
    const k = kit(18, 20);
    glass(k, 3, 3);
    return k.g;
  },

  /** Phone with the app: Wi-Fi waves and a green "pack ok" badge. */
  phone: (kit) => {
    const k = kit(26, 42);
    k.layer((l) => {
      l.rect(4, 2, 18, 38, 'D');
      l.rect(6, 6, 14, 27, 'b');
      l.rect(11, 4, 4, 1, 'M');
      l.disk(13, 36.5, 1.6, 'M');
    });
    const cx = 13;
    const cy = 21;
    for (const r of [3, 6, 9])
      for (let y = 6; y < 33; y++)
        for (let x = 6; x < 20; x++) {
          const dx = x + 0.5 - cx;
          const dy = y + 0.5 - cy;
          const d = Math.hypot(dx, dy);
          if (Math.abs(d - r) < 0.7 && dy < -Math.abs(dx) * 0.5) k.put(x, y, 'w');
        }
    k.rect(12, 20, 2, 2, 'w');
    k.rect(8, 25, 10, 6, 'g');
    k.paste(9, 26, ['.......w', '......w.', 'w....w..', '.w..w...', '..ww....']);
    return k.g;
  },

  /** The problem: cutting board, oranges, knife, juice splashed everywhere. */
  mess: (kit) => {
    const k = kit(66, 42);
    k.layer((l) => {
      l.rect(3, 26, 60, 9, 'n');
      l.rect(3, 33, 60, 2, 'N');
      l.rect(56, 28, 4, 2, 'N');
    });
    k.layer((l) => {
      l.disk(14, 18, 8, 'o', 'O');
      l.put(15, 9, 'G');
      l.rect(16, 8, 3, 2, 'g');
    });
    k.layer((l) => {
      l.disk(31, 24, 6, 'o');
      l.disk(31, 24, 5, 'y');
      for (const [dx, dy] of [
        [0, -1],
        [0, 1],
        [-1, 0],
        [1, 0],
        [1, 1],
        [-1, -1],
        [1, -1],
        [-1, 1],
      ])
        for (let i = 1; i <= 3; i++) l.put(Math.floor(31 + dx * i), Math.floor(24 + dy * i), 'Y');
      l.put(31, 24, 'w');
    });
    k.layer((l) => {
      l.rect(38, 28, 17, 3, 'm');
      l.rect(38, 30, 17, 1, 'M');
      l.put(37, 29, 'm');
      l.rect(55, 27, 8, 5, 'N');
      l.put(57, 29, 'y');
      l.put(60, 29, 'y');
    });
    for (const [x, y] of [
      [24, 12],
      [26, 9],
      [40, 19],
      [44, 22],
      [47, 17],
      [6, 24],
      [22, 31],
      [23, 31],
      [24, 31],
      [44, 32],
      [36, 14],
      [52, 21],
    ])
      k.put(x, y, 'o');
    return k.g;
  },

  /** The reveal: two bare hands squeeze a pack, juice drips into a glass. */
  hands: (kit) => {
    const k = kit(66, 50);
    pack(k, 24, 2);
    k.layer((l) => {
      l.rect(2, 12, 8, 13, 'p');
      l.rect(2, 12, 8, 2, 'P');
      l.rect(10, 11, 15, 15, 's');
      l.rect(10, 24, 15, 2, 'S');
      for (const y of [14, 17, 20]) l.rect(19, y, 6, 1, 'S');
      l.rect(17, 7, 6, 5, 's');
      l.rect(21, 7, 2, 5, 'S');
    });
    k.layer((l) => {
      l.rect(56, 12, 8, 13, 'b');
      l.rect(56, 12, 8, 2, 'B');
      l.rect(41, 11, 15, 15, 's');
      l.rect(41, 24, 15, 2, 'S');
      for (const y of [14, 17, 20]) l.rect(41, y, 6, 1, 'S');
      l.rect(43, 7, 6, 5, 's');
      l.rect(43, 7, 2, 5, 'S');
    });
    for (const [x, y] of [
      [32, 33],
      [33, 33],
      [32, 35],
    ])
      k.put(x, y, 'o');
    glass(k, 27, 36);
    return k.g;
  },
};

export default sprites;
