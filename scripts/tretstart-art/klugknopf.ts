// Klugknopf – a screenless AI computer clipped to your shirt that projects onto your palm.
// Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** The pin: a rounded square with a camera and a light strip, top left (x, y), 20 × 22. */
function pin(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x + 1, y, 18, 22, 'M');
    l.rect(x, y + 1, 20, 20, 'M');
    l.rect(x + 15, y + 1, 4, 20, 'd');
    l.rect(x + 3, y + 3, 11, 16, 'm');
  });
  k.layer((l) => {
    l.disk(x + 8, y + 7, 2.5, 'D');
    l.rect(x + 5, y + 14, 7, 2, 'c');
  });
  k.put(x + 7, y + 6, 'l');
}

const sprites: Sprites = {
  /** The pin clipped to a shirt. */
  pin: (kit) => {
    const k = kit(40, 42);
    k.layer((l) => {
      l.rect(2, 4, 36, 36, 'b');
      l.rect(30, 4, 8, 36, 'B');
      l.rect(14, 4, 12, 6, 's');
      l.rect(16, 10, 8, 3, 's');
    });
    pin(k, 10, 15);
    k.paste(33, 1, ['^..', '..^']);
    return k.g;
  },

  /** A hand with a laser projection on the palm. */
  palm: (kit) => {
    const k = kit(40, 44);
    k.layer((l) => {
      for (const [x, h] of [
        [9, 12],
        [15, 15],
        [21, 14],
        [27, 11],
      ])
        l.rect(x, 18 - h, 5, h + 4, 's');
      l.rect(9, 16, 23, 18, 's');
      l.rect(30, 22, 7, 5, 's');
      l.rect(12, 34, 17, 8, 's');
      l.rect(26, 16, 6, 26, 'S');
    });
    for (const [y, w] of [
      [19, 14],
      [23, 10],
      [27, 13],
    ])
      k.rect(13, y, w, 2, 'g');
    for (let i = 0; i < 10; i++) k.put(1 + i, 1 + i * 1.6, 'g');
    return k.g;
  },

  /** A voice question: a mouth with sound waves. */
  voice: (kit) => {
    const k = kit(46, 32);
    pin(k, 23, 5);
    k.layer((l) => {
      l.disk(9, 16, 7, 'w', 'm');
      l.rect(12, 20, 4, 5, 'w');
    });
    k.paste(5, 13, ['k.k.k', '.....', 'k.k.k']);
    return k.g;
  },
};
export default sprites;
