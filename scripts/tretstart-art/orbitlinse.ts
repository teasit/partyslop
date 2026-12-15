// Orbitlinse – a crowdfunded space telescope that shows your photo in orbit. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';
import { person } from './_parts.ts';

/** Small portrait (head and shoulders) in a frame, top left at (x, y), 12 × 12. */
function portrait(k: Kit, x: number, y: number, bg: string) {
  k.rect(x, y, 12, 12, bg);
  k.disk(x + 6, y + 5, 2.6, 's', 'S');
  k.rect(x + 2, y + 9, 8, 3, 'p');
  k.rect(x + 4, y + 2, 4, 1, 'n');
}

/** Earth seen from orbit, centre (cx, cy). */
function earth(k: Kit, cx: number, cy: number, r: number) {
  k.layer((l) => {
    l.disk(cx, cy, r, 'b', 'B');
    l.disk(cx - r * 0.35, cy - r * 0.2, r * 0.35, 'g', 'G');
    l.disk(cx + r * 0.3, cy + r * 0.35, r * 0.28, 'g', 'G');
    l.disk(cx + r * 0.25, cy - r * 0.55, r * 0.18, 'w');
  });
}

const sprites: Sprites = {
  /** The product: a small satellite with a lens, solar wings, and a screen showing a face. */
  telescope: (kit) => {
    const k = kit(60, 40);
    k.layer((l) => {
      l.rect(2, 14, 16, 12, 'b');
      l.rect(42, 14, 16, 12, 'b');
      for (const x of [6, 10, 14, 46, 50, 54]) l.rect(x, 14, 1, 12, 'B');
      l.rect(18, 19, 4, 2, 'm');
      l.rect(38, 19, 4, 2, 'm');
    });
    k.layer((l) => {
      l.rect(22, 8, 16, 26, 'y');
      l.rect(34, 8, 4, 26, 'Y');
    });
    k.layer((l) => {
      l.disk(30, 6, 5, 'D');
      l.disk(30, 6, 3, 'c', 'C');
    });
    k.layer((l) => portrait(l, 24, 16, 'l'));
    k.paste(1, 2, ['*....', '.....', '..*..']);
    k.put(56, 34, '*');
    return k.g;
  },

  /** The problem: a long queue in front of a big observatory dome. */
  queue: (kit) => {
    const k = kit(66, 44);
    k.layer((l) => {
      l.disk(50, 20, 13, 'w', 'm');
      l.rect(37, 20, 27, 20, 'w');
      l.rect(56, 20, 8, 20, 'm');
      l.rect(48, 8, 4, 14, 'D');
      l.rect(47, 30, 6, 10, 'D');
    });
    person(k, 3, 22, 'r', 'R');
    person(k, 13, 22, 'g', 'G');
    person(k, 23, 22, 'o', 'O');
    person(k, 33, 23, 'u', 'U');
    return k.g;
  },

  /** A photo of a face, ready to upload. */
  photo: (kit) => {
    const k = kit(26, 28);
    k.layer((l) => {
      l.rect(3, 3, 20, 22, 'w');
      l.rect(3, 21, 20, 4, 'm');
      portrait(l, 7, 6, 'l');
    });
    k.paste(19, 0, ['..y..', '.yyy.', 'yyyyy', '..y..', '..y..']);
    return k.g;
  },

  earth: (kit) => {
    const k = kit(34, 34);
    earth(k, 17, 17, 13);
    k.put(2, 3, '*');
    k.put(31, 29, '*');
    return k.g;
  },

  /** The reveal: an auction gavel over a satellite part with a price tag. */
  auction: (kit) => {
    const k = kit(54, 44);
    k.layer((l) => {
      l.rect(4, 34, 30, 6, 'n');
      l.rect(4, 38, 30, 2, 'N');
    });
    k.layer((l) => {
      l.rect(6, 22, 12, 12, 'y');
      l.rect(14, 22, 4, 12, 'Y');
      l.rect(18, 26, 10, 5, 'b');
      l.rect(25, 26, 1, 5, 'B');
    });
    k.layer((l) => {
      for (let i = 0; i < 16; i++) l.rect(36 + i, 12 + i, 3, 3, i % 2 ? 'N' : 'n');
    });
    k.layer((l) => {
      l.rect(26, 4, 18, 10, 'N');
      l.rect(26, 4, 18, 4, 'n');
      l.rect(24, 3, 3, 12, 'y');
      l.rect(43, 3, 3, 12, 'y');
    });
    k.layer((l) => {
      l.rect(2, 12, 12, 7, 'w');
      l.rect(3, 14, 2, 3, 'g');
      l.rect(7, 14, 5, 1, 'm');
      l.rect(7, 16, 4, 1, 'm');
    });
    return k.g;
  },
};

export default sprites;
