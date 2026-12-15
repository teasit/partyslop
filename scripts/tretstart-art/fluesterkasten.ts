// Flüsterkasten – an open-source, privacy-first voice assistant speaker with a screen.
// Palette: scripts/game-icons.ts.
import type { Sprites } from '../tretstart-art.ts';

const sprites: Sprites = {
  /** The speaker: a dark box with grille, a screen with two friendly eyes and a mic light. */
  speaker: (kit) => {
    const k = kit(46, 44);
    k.layer((l) => {
      l.rect(4, 6, 38, 34, 'D');
      l.rect(36, 6, 6, 34, 'd');
      l.rect(6, 38, 34, 3, 'd');
    });
    k.layer((l) => {
      l.rect(9, 10, 28, 16, 'u');
      l.rect(9, 23, 28, 3, 'U');
    });
    k.rect(15, 14, 4, 6, 'w');
    k.rect(27, 14, 4, 6, 'w');
    k.rect(16, 16, 2, 3, 'l');
    k.rect(28, 16, 2, 3, 'l');
    for (let y = 30; y < 37; y += 2) for (let x = 9; x < 37; x += 2) k.put(x, y, 'M');
    k.layer((l) => {
      l.rect(17, 2, 12, 4, 'm');
      l.rect(21, 3, 4, 2, 'c');
    });
    return k.g;
  },

  /** The problem: a huge ear on a cloud listening in. */
  ear: (kit) => {
    const k = kit(54, 44);
    k.layer((l) => {
      l.disk(14, 32, 9, 'w', 'l');
      l.disk(27, 28, 12, 'w', 'l');
      l.disk(40, 32, 9, 'w', 'l');
      l.rect(14, 32, 26, 9, 'w');
      l.rect(5, 38, 44, 3, 'l');
    });
    k.layer((l) =>
      l.paste(18, 4, [
        '......ssssssss....',
        '....ssssssssssss..',
        '...sssSSSSSSSssss.',
        '..ssSSsssssssSSsss',
        '..sSSsssssssssSsss',
        '.ssSsssSSSSsssSSss',
        '.sSsssSssssSssSSss',
        '.sSssSsssssSsSSsss',
        '.sSssSsssssSSSsss.',
        '.sSsssSsssssssss..',
        '.sSssssSSsssssS...',
        '.ssSssssssSSsss...',
        '..sSSsssssssSs....',
        '..sssSSSsssSss....',
        '...sssssSsSss.....',
        '....ssssssSs......',
        '.....sssssSs......',
        '......ssssss......',
        '.......ssss.......',
      ]),
    );
    k.paste(41, 6, ['.^.', '^.^', '...', '.^.']);
    k.paste(8, 8, ['^..', '.^.', '^..']);
    return k.g;
  },

  /** Step 1: a mouth saying the wake word, sound waves. */
  wave: (kit) => {
    const k = kit(40, 30);
    k.layer((l) => {
      l.disk(12, 15, 9, 'p', 'P');
    });
    k.layer((l) => {
      l.rect(6, 13, 12, 5, 'r');
      l.rect(7, 13, 10, 2, 'w');
    });
    for (const [x, h] of [
      [25, 6],
      [29, 12],
      [33, 18],
    ])
      k.layer((l) => l.rect(x, 15 - h / 2, 2, h, 'c'));
    return k.g;
  },

  /** Step 2: a chip with a padlock – processed on the device. */
  chip: (kit) => {
    const k = kit(40, 40);
    for (let i = 0; i < 5; i++) {
      k.layer((l) => {
        l.rect(10 + i * 5, 3, 2, 6, 'm');
        l.rect(10 + i * 5, 31, 2, 6, 'm');
        l.rect(3, 10 + i * 5, 6, 2, 'm');
        l.rect(31, 10 + i * 5, 6, 2, 'm');
      });
    }
    k.layer((l) => {
      l.rect(8, 8, 24, 24, 'D');
      l.rect(28, 8, 4, 24, 'd');
    });
    k.layer((l) => {
      l.rect(16, 13, 2, 6, 'm');
      l.rect(22, 13, 2, 6, 'm');
      l.rect(16, 12, 8, 2, 'm');
      l.rect(14, 18, 12, 9, 'y');
      l.rect(14, 25, 12, 2, 'Y');
    });
    k.rect(19, 21, 2, 3, 'k');
    return k.g;
  },

  /** Reveal: an open, empty shipping box. */
  empty: (kit) => {
    const k = kit(54, 42);
    k.layer((l) => {
      l.paste(4, 6, [
        'nnnnnnnnnnn..............................',
        '.nnnnnnnnnnn.............................',
        '..nnnnnnnnnnn............................',
      ]);
      l.rect(8, 9, 38, 4, 'N');
      l.paste(36, 3, ['....nnnnnnnnnnn', '...nnnnnnnnnnn.', '..nnnnnnnnnnn..', '.nnnnnnnnnnn...']);
    });
    k.layer((l) => {
      l.rect(8, 12, 38, 26, 'n');
      l.rect(40, 12, 6, 26, 'N');
      l.rect(8, 12, 38, 2, 'N');
      l.rect(22, 12, 10, 26, 'y');
      l.rect(30, 12, 2, 26, 'Y');
    });
    return k.g;
  },
};

export default sprites;
