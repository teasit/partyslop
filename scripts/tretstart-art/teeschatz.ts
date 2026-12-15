// Teeschatz – fine tea in a gift tin. Palette: scripts/game-icons.ts.
import type { Sprites } from '../tretstart-art.ts';

const LEAF = ['....gg', '..gggG', '.ggGgG', 'ggGggG', 'gGggG.', 'GggG..', 'G.....'];

const sprites: Sprites = {
  tin: (kit) => {
    const k = kit(36, 46);
    k.layer((l) => {
      l.rect(4, 10, 28, 33, 'u');
      l.rect(26, 10, 6, 33, 'U');
      l.rect(4, 14, 28, 2, 'y');
      l.rect(4, 38, 28, 2, 'y');
    });
    k.layer((l) => {
      l.rect(3, 4, 30, 7, 'y');
      l.rect(3, 9, 30, 2, 'Y');
      l.rect(14, 1, 8, 3, 'Y');
    });
    k.layer((l) => {
      l.disk(18, 27, 8, 'w', 'm');
    });
    k.paste(15, 23, LEAF);
    return k.g;
  },
  cup: (kit) => {
    const k = kit(44, 42);
    for (const x of [14, 21, 28])
      k.paste(
        x,
        1,
        ['.~.', '~..', '~..', '.~.', '..~', '..~', '.~.', '~..'].map((r) => r.replace(/~/g, 'M')),
      );
    k.layer((l) => {
      l.rect(32, 16, 9, 12, 'w');
      l.rect(34, 19, 4, 6, '.');
    });
    k.layer((l) => {
      l.rect(7, 13, 27, 18, 'w');
      l.rect(9, 31, 23, 2, 'w');
      l.rect(12, 33, 17, 2, 'm');
      l.rect(29, 13, 5, 18, 'm');
      l.rect(8, 14, 25, 3, 'o');
      l.rect(8, 16, 25, 1, 'O');
    });
    k.paste(16, 20, LEAF);
    k.layer((l) => {
      l.rect(3, 36, 35, 3, 'u');
      l.rect(3, 38, 35, 1, 'U');
    });
    return k.g;
  },
  /** The problem: a sad, flat tea bag in a puddle. */
  teabag: (kit) => {
    const k = kit(44, 42);
    k.layer((l) => {
      l.rect(3, 35, 38, 4, 'n');
      l.rect(8, 33, 28, 2, 'n');
      l.rect(3, 38, 38, 1, 'N');
    });
    k.layer((l) => {
      l.rect(13, 10, 18, 25, 'm');
      l.rect(15, 8, 14, 2, 'm');
      l.rect(27, 10, 4, 25, 'M');
      l.rect(15, 23, 14, 10, 'N');
    });
    for (let i = 0; i < 8; i++) k.put(22 + i, 7 - (i >> 1), 'k');
    k.layer((l) => l.rect(31, 2, 9, 8, 'y'));
    k.paste(17, 15, ['k...k', '.....', '.kkk.', 'k...k']);
    return k.g;
  },
};
export default sprites;
