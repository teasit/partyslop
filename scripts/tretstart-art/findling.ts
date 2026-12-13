// Findling – a small Bluetooth tag that finds your keys with your phone.
// Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** The tag: a white square with a hole in the corner and a round button, top left (x, y), s × s. */
function tag(k: Kit, x: number, y: number, s: number) {
  k.layer((l) => {
    l.rect(x + 1, y, s - 2, s, 'w');
    l.rect(x, y + 1, s, s - 2, 'w');
    l.rect(x + s - 3, y + 1, 3, s - 2, 'm');
    l.disk(x + s / 2, y + s / 2 + 1, s / 5, 'm', 'M');
  });
  k.rect(x + 2, y + 2, 2, 2, 'k');
}

/** A key, top left (x, y), 22 × 9. */
function key(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.disk(x + 4, y + 4, 4, 'y', 'Y');
    l.rect(x + 7, y + 3, 15, 3, 'y');
    l.rect(x + 16, y + 6, 2, 3, 'y');
    l.rect(x + 20, y + 6, 2, 3, 'y');
  });
  k.put(x + 4, y + 4, 'k');
}

const sprites: Sprites = {
  tag: (kit) => {
    const k = kit(42, 36);
    tag(k, 3, 5, 26);
    k.paste(32, 6, ['c....c.', '.c....c', '.c....c', '.c....c', '.c....c', '.c....c', 'c....c.']);
    return k.g;
  },

  /** Keys with the tag on the ring. */
  keys: (kit) => {
    const k = kit(44, 34);
    tag(k, 2, 14, 16);
    key(k, 17, 7);
    key(k, 18, 20);
    return k.g;
  },

  /** A phone with a map pin and rings: it beeps. */
  phone: (kit) => {
    const k = kit(40, 44);
    k.layer((l) => {
      l.rect(9, 3, 22, 38, 'D');
      l.rect(11, 7, 18, 28, 'l');
      l.rect(17, 37, 6, 2, 'M');
    });
    k.layer((l) => {
      l.disk(20, 17, 5, 'r');
      for (let y = 21; y < 28; y++) l.rect(20 - (28 - y) / 2, y, 28 - y, 1, 'r');
      l.disk(20, 17, 2, 'w');
    });
    k.paste(1, 10, ['.c', 'c.', 'c.', 'c.', '.c']);
    k.paste(37, 10, ['c.', '.c', '.c', '.c', 'c.']);
    return k.g;
  },
};
export default sprites;
