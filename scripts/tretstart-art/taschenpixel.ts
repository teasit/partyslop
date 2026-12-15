// Taschenpixel – a handheld console for 1980s games. Palette: scripts/game-icons.ts.
import type { Sprites } from '../tretstart-art.ts';

const sprites: Sprites = {
  /** The handheld: wide black body, pixel game, pad and buttons. */
  konsole: (kit) => {
    const k = kit(64, 36);

    k.layer((l) => {
      l.rect(3, 4, 58, 28, 'D');
      l.rect(3, 29, 58, 3, 'k');
      l.rect(5, 3, 54, 1, 'D');
    });
    k.layer((l) => l.rect(18, 7, 28, 20, 'b'));
    k.rect(18, 23, 28, 4, 'g');
    k.rect(24, 17, 4, 6, 'y');
    k.rect(25, 15, 2, 2, 's');
    k.rect(34, 13, 8, 2, 'r');
    k.rect(38, 19, 4, 4, 'p');
    k.rect(8, 12, 3, 9, 'm');
    k.rect(5, 15, 9, 3, 'm');
    k.disk(53, 12, 2.5, 'r', 'R');
    k.disk(56, 19, 2.5, 'y', 'Y');
    k.disk(50, 19, 2.5, 'g', 'G');
    k.rect(49, 27, 2, 2, 'r');
    k.rect(51, 27, 2, 2, 'y');
    k.rect(53, 27, 2, 2, 'g');
    k.rect(55, 27, 2, 2, 'c');
    return k.g;
  },

  /** A data cassette with tangled tape. */
  kassette: (kit) => {
    const k = kit(46, 40);

    k.layer((l) => {
      l.rect(3, 3, 40, 25, 'M');
      l.rect(3, 25, 40, 3, 'd');
      l.rect(7, 6, 32, 13, 'w');
      l.rect(7, 6, 32, 3, 'r');
    });
    k.layer((l) => {
      l.disk(16, 15, 4, 'd');
      l.disk(30, 15, 4, 'd');
    });
    k.rect(15, 14, 2, 2, 'w');
    k.rect(29, 14, 2, 2, 'w');
    k.rect(13, 22, 20, 4, 'd');
    k.paste(12, 29, [
      'N.........N..NNN.',
      'NN..NNN..NN.N...N',
      '.N.N...N.N..N...N',
      '.NN.....NN..NN.NN',
      '..NNNNNN......N..',
    ]);
    return k.g;
  },
};

export default sprites;
