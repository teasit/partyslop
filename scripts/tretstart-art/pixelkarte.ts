// Pixelkarte – a credit-card-sized open game console. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** The console: card body, OLED screen with a little game, d-pad and two buttons; (x, y), 46 × 30. */
function card(k: Kit, x: number, y: number, body = 'w', shade = 'm') {
  k.layer((l) => {
    l.rect(x, y + 1, 46, 28, body);
    l.rect(x + 1, y, 44, 30, body);
    l.rect(x + 1, y + 26, 44, 4, shade);
    l.rect(x + 42, y + 1, 4, 28, shade);
  });
  k.layer((l) => l.rect(x + 12, y + 4, 22, 13, 'k'));
  // tiny 1-bit game: ground, a player, a block
  k.rect(x + 13, y + 14, 20, 1, 'w');
  k.rect(x + 16, y + 10, 2, 4, 'w');
  k.rect(x + 15, y + 11, 1, 1, 'w');
  k.rect(x + 26, y + 11, 3, 3, 'w');
  k.put(x + 30, y + 6, 'w');
  k.put(x + 22, y + 7, 'w');
  // d-pad and buttons
  k.layer((l) => {
    l.rect(x + 4, y + 20, 7, 2, 'D');
    l.rect(x + 6, y + 18, 3, 6, 'D');
  });
  k.layer((l) => {
    l.disk(x + 35, y + 22, 2, 'r');
    l.disk(x + 40, y + 19, 2, 'r');
  });
}

const sprites: Sprites = {
  card: (kit) => {
    const k = kit(54, 38);
    card(k, 4, 4);
    return k.g;
  },

  /** The problem: a phone full of ads and an empty battery. */
  phone: (kit) => {
    const k = kit(34, 46);
    k.layer((l) => {
      l.rect(5, 3, 22, 40, 'D');
    });
    k.layer((l) => l.rect(7, 7, 18, 30, 'b'));
    k.layer((l) => {
      l.rect(9, 10, 14, 8, 'y');
      l.rect(9, 21, 14, 6, 'p');
      l.rect(9, 30, 14, 5, 'y');
    });
    k.paste(13, 12, ['.ww.', 'w..w', 'wwww', 'w..w']);
    k.layer((l) => {
      l.rect(24, 1, 8, 4, 'w');
      l.rect(32, 2, 1, 2, 'w');
      l.rect(25, 2, 1, 2, 'r');
    });
    return k.g;
  },

  /** Step 2: a laptop with code. */
  laptop: (kit) => {
    const k = kit(46, 34);
    k.layer((l) => {
      l.rect(7, 3, 32, 22, 'D');
      l.rect(2, 25, 42, 5, 'm');
      l.rect(2, 28, 42, 2, 'M');
    });
    k.layer((l) => l.rect(10, 6, 26, 16, 'd'));
    const lines: [number, number, string][] = [
      [12, 8, 'g'],
      [14, 11, 'c'],
      [14, 14, 'y'],
      [12, 17, 'p'],
    ];
    for (const [x, y, c] of lines) k.rect(x, y, 6 + ((x * y) % 12), 1, c);
    return k.g;
  },

  /** Reveal: three generations of the console fanned out. */
  trio: (kit) => {
    const k = kit(70, 50);
    card(k, 2, 18, 'w', 'm');
    card(k, 12, 10, 'c', 'C');
    card(k, 22, 2, 'u', 'U');
    return k.g;
  },
};

export default sprites;
