// Kartenohr – a speaker for children with story cards. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** A story card, 16 × 20, with a moon. */
function card(k: Kit, x: number, y: number, ch: string) {
  k.layer((l) => l.rect(x, y, 16, 20, ch));
  k.disk(x + 8, y + 9, 5, 'y');
  k.disk(x + 10, y + 7, 4, ch);
  k.put(x + 12, y + 4, 'w');
  k.put(x + 3, y + 15, 'w');
}

const sprites: Sprites = {
  /** A cube speaker: card in the slot, two orange knobs, a pixel smile. */
  player: (kit) => {
    const k = kit(48, 46);
    card(k, 16, 2, 'u');
    k.layer((l) => {
      l.rect(5, 15, 38, 27, 'w');
      l.rect(38, 15, 5, 27, 'm');
      l.rect(5, 39, 38, 3, 'm');
    });
    k.rect(14, 16, 20, 1, 'k');
    k.layer((l) => l.rect(13, 20, 21, 15, 'D'));
    for (const [x, y] of [
      [19, 24],
      [26, 24],
    ])
      k.rect(x, y, 2, 2, 'y');
    k.paste(18, 28, ['y.........y', '.y.......y.', '..yyyyyyy..']);
    k.layer((l) => l.disk(8.5, 28, 3, 'o', 'O'));
    k.layer((l) => l.disk(39, 28, 3, 'o', 'O'));
    return k.g;
  },

  card: (kit) => {
    const k = kit(36, 30);
    card(k, 3, 3, 'p');
    card(k, 16, 6, 'u');
    return k.g;
  },

  /** A glowing tablet with a tired face in front. */
  tablet: (kit) => {
    const k = kit(52, 38);
    k.layer((l) => {
      l.rect(22, 4, 27, 30, 'D');
      l.rect(25, 7, 21, 24, 'c');
    });
    k.paste(32, 13, [
      'ww......',
      'wwww....',
      'wwwwww..',
      'wwwwwwww',
      'wwwwww..',
      'wwww....',
      'ww......',
    ]);
    k.layer((l) => {
      l.disk(12, 20, 9, 's', 'S');
      l.rect(4, 10, 16, 4, 'N');
    });
    k.rect(11, 18, 3, 3, 'w');
    k.rect(16, 18, 3, 3, 'w');
    k.put(13, 19, 'r');
    k.put(18, 19, 'r');
    k.rect(11, 21, 3, 1, 'u');
    k.rect(16, 21, 3, 1, 'u');
    k.rect(13, 25, 4, 1, 'k');
    return k.g;
  },

  /** A child asleep under a starry blanket. */
  bed: (kit) => {
    const k = kit(56, 34);
    k.layer((l) => {
      l.rect(3, 8, 3, 23, 'n');
      l.rect(50, 16, 3, 15, 'n');
      l.rect(6, 24, 44, 4, 'N');
    });
    k.layer((l) => l.rect(6, 17, 14, 7, 'w'));
    k.layer((l) => {
      l.disk(16, 15, 5, 's', 'S');
      l.rect(11, 9, 8, 3, 'N');
    });
    k.rect(17, 15, 2, 1, 'k');
    k.layer((l) => {
      l.rect(20, 14, 30, 12, 'u');
      l.rect(20, 23, 30, 3, 'U');
    });
    for (const [x, y] of [
      [25, 17],
      [33, 20],
      [40, 16],
      [46, 20],
    ])
      k.put(x, y, 'y');
    k.paste(24, 3, ['ccc...', '..c...', '.c.ccc', 'ccc..c', '....c.', '...ccc']);
    return k.g;
  },
};

export default sprites;
