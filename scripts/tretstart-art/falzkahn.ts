// Falzkahn – a kayak that folds into a suitcase. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

function water(k: Kit, y: number, w: number) {
  for (let x = 1; x < w - 1; x++) {
    k.rect(x, y + (Math.floor(x / 4) % 2), 1, 4, 'c');
    k.put(x, y + (Math.floor(x / 4) % 2), 'l');
  }
}

/** Kayak from the side, 54 wide, 12 high. */
function kayak(k: Kit, x: number, y: number) {
  k.layer((l) => {
    for (let j = 0; j < 11; j++) {
      const inset = Math.round(j * j * 0.12);
      l.rect(x + inset, y + j, 54 - 2 * inset, 1, j < 4 ? 'w' : j < 8 ? 'o' : 'O');
    }
  });
  for (const dx of [12, 22, 33, 43]) k.rect(x + dx, y + 1, 1, 9, 'M');
}

const sprites: Sprites = {
  kayak: (kit) => {
    const k = kit(60, 44);
    k.layer((l) => {
      l.disk(30, 8, 5, 's', 'S');
      l.rect(25, 3, 10, 3, 'r');
      l.rect(24, 14, 12, 12, 'g');
      l.rect(32, 14, 4, 12, 'G');
    });
    kayak(k, 3, 24);
    k.layer((l) => {
      for (let i = 0; i < 40; i++) l.rect(10 + i, 13 + Math.round(i * 0.35), 1, 2, 'n');
      l.rect(5, 10, 7, 5, 'y');
      l.rect(48, 25, 7, 5, 'y');
    });
    water(k, 36, 60);
    return k.g;
  },
  /** The boat folded into a case with a carrying strap. */
  case: (kit) => {
    const k = kit(44, 42);
    k.layer((l) => {
      l.rect(15, 2, 14, 7, 'D');
      l.rect(18, 5, 8, 4, '.');
    });
    k.layer((l) => {
      l.rect(3, 8, 38, 30, 'w');
      l.rect(35, 8, 6, 30, 'm');
      l.rect(3, 33, 38, 5, 'm');
    });
    for (let i = 0; i < 14; i++) {
      k.rect(5 + i * 2, 10 + i, 2, 1, 'M');
      k.rect(33 - i * 2, 10 + i, 2, 1, 'M');
    }
    k.layer((l) => l.rect(3, 26, 38, 5, 'o'));
    k.rect(19, 26, 6, 5, 'D');
    return k.g;
  },
  /** The problem: a long stiff boat on a small car. */
  car: (kit) => {
    const k = kit(60, 44);
    k.layer((l) => {
      l.rect(14, 18, 28, 12, 'b');
      l.rect(8, 27, 44, 10, 'b');
      l.rect(8, 34, 44, 3, 'B');
      l.rect(17, 21, 10, 7, 'l');
      l.rect(30, 21, 10, 7, 'l');
    });
    k.layer((l) => l.disk(18, 37, 5, 'D'));
    k.layer((l) => l.disk(42, 37, 5, 'D'));
    k.disk(18, 37, 2, 'm');
    k.disk(42, 37, 2, 'm');
    kayak(k, 3, 5);
    k.rect(20, 4, 2, 15, 'r');
    k.rect(37, 4, 2, 15, 'r');
    return k.g;
  },
};
export default sprites;
