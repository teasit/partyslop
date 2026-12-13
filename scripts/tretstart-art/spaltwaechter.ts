// Spaltwächter – a black foam wedge for the gap between car seat and console. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** The long black wedge with its seat-belt slot, top left at (x, y), 40 × 12. */
function wedge(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x, y + 2, 40, 9, 'D');
    l.rect(x + 2, y, 36, 2, 'D');
    l.rect(x, y + 9, 40, 2, 'd');
    l.rect(x + 3, y + 3, 30, 1, 'M');
    l.rect(x + 13, y + 4, 9, 3, 'k');
  });
}

/** Smartphone, top left at (x, y), 12 × 20. */
function phone(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x, y, 12, 20, 'd');
    l.rect(x + 2, y + 2, 8, 14, 'c');
    l.rect(x + 2, y + 13, 8, 3, 'C');
    l.disk(x + 6, y + 17.5, 1, 'M');
  });
}

/** Seat (left) and centre console (right) seen from behind, gap at x + 20. */
function seats(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x, y, 18, 30, 'r');
    l.rect(x + 14, y, 4, 30, 'R');
    l.rect(x + 3, y - 8, 12, 9, 'r');
    l.rect(x + 12, y - 8, 3, 9, 'R');
  });
  k.layer((l) => {
    l.rect(x + 24, y + 10, 14, 20, 'm');
    l.rect(x + 34, y + 10, 4, 20, 'M');
    l.rect(x + 27, y + 13, 8, 4, 'd');
  });
}

const sprites: Sprites = {
  /** The product with a sparkle. */
  wedge: (kit) => {
    const k = kit(48, 22);
    wedge(k, 4, 6);
    k.paste(42, 0, ['.~.', '~~~', '.~.']);
    return k.g;
  },

  /** The problem: a phone falling into the dark gap between seat and console. */
  gap: (kit) => {
    const k = kit(48, 48);
    seats(k, 4, 14);
    k.layer((l) => l.rect(22, 24, 6, 20, 'k'));
    phone(k, 19, 0);
    k.paste(22, 27, ['yyyyyy', '.yyyy.', '..yy..']);
    k.paste(22, 34, ['yyyyyy', '.yyyy.', '..yy..']);
    k.paste(36, 1, ['.rrr.', 'r...r', '...r.', '..r..', '..r..', '.....', '..r..']);
    return k.g;
  },

  phone: (kit) => {
    const k = kit(26, 30);
    phone(k, 7, 5);
    k.layer((l) => l.rect(2, 25, 22, 3, 'D'));
    k.paste(2, 3, ['g.', '.g', 'g.']);
    return k.g;
  },

  /** Reveal: a tall pile of wedges, a whole warehouse of them. */
  pile: (kit) => {
    const k = kit(56, 52);
    for (let i = 0; i < 4; i++) wedge(k, 4 + (i % 2) * 6, 38 - i * 11);
    k.layer((l) => {
      l.disk(48, 10, 6, 'y', 'Y');
      l.rect(48, 6, 1, 8, 'Y');
    });
    return k.g;
  },
};

export default sprites;
