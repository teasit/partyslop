// Grillgehirn – a contact grill that holds the temperature exactly. Palette: scripts/game-icons.ts.
import type { Sprites } from '../tretstart-art.ts';

const sprites: Sprites = {
  /** The grill: steel box, open lid with ribs, dial and display. */
  grill: (kit) => {
    const k = kit(60, 44);

    k.layer((l) => {
      l.rect(6, 4, 48, 17, 'm');
      l.rect(9, 7, 42, 14, 'D');
      for (let x = 12; x < 50; x += 4) l.rect(x, 7, 1, 14, 'M');
      l.rect(22, 2, 16, 2, 'd');
    });
    k.layer((l) => {
      l.rect(3, 22, 54, 18, 'm');
      l.rect(3, 37, 54, 3, 'M');
      l.rect(5, 22, 50, 3, 'D');
    });
    k.layer((l) => l.rect(9, 28, 20, 8, 'd'));
    k.paste(12, 30, ['g.g.gg.g.', 'ggg.g.g.g', '..g.gg.g.']);
    k.layer((l) => l.disk(46, 32, 4, 'r', 'R'));
    k.rect(46, 28, 1, 4, 'w');
    return k.g;
  },

  /** A raw steak. */
  steak: (kit) => {
    const k = kit(44, 32);

    k.layer((l) => {
      l.disk(16, 16, 12, 'w', 'm');
      l.disk(29, 18, 11, 'w', 'm');
    });
    k.disk(16, 16, 10, 'r', 'R');
    k.disk(29, 18, 9, 'r', 'R');
    k.rect(20, 8, 6, 19, 'r');
    k.layer((l) => l.disk(14, 16, 3, 'w', 'm'));
    for (const [x, y] of [
      [22, 13],
      [27, 17],
      [31, 14],
      [24, 21],
    ])
      k.rect(x, y, 4, 1, 'p');
    return k.g;
  },

  /** The problem: a burnt steak in a smoking pan. */
  verbrannt: (kit) => {
    const k = kit(58, 46);

    for (const x of [14, 23, 32])
      k.paste(x, 2, [
        '.MM..',
        'M....',
        'MM...',
        '..MM.',
        '...MM',
        '..MM.',
        'MM...',
        'M....',
        '.MM..',
        '...M.',
        '..MM.',
      ]);
    k.layer((l) => {
      l.rect(5, 26, 37, 12, 'd');
      l.rect(8, 38, 31, 3, 'k');
      l.rect(42, 29, 14, 4, 'N');
    });
    k.layer((l) => l.rect(11, 20, 25, 8, 'D'));
    for (const x of [15, 21, 27]) k.rect(x, 21, 2, 5, 'k');
    k.put(13, 22, 'o');
    k.put(33, 24, 'o');
    return k.g;
  },
};

export default sprites;
