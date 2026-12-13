// Bewegungstaler – a coin-sized metal activity tracker with a ring of lights.
// Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** The coin: a metal disc with a ring of light dots, centre (cx, cy), radius r. */
function coin(k: Kit, cx: number, cy: number, r: number, lit: number) {
  k.layer((l) => {
    l.disk(cx, cy, r, 'm', 'M');
    l.disk(cx, cy, r - 2, 'w', 'm');
  });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
    k.rect(
      Math.round(cx + Math.cos(a) * (r - 5)) - 1,
      Math.round(cy + Math.sin(a) * (r - 5)) - 1,
      2,
      2,
      i < lit ? 'c' : 'd',
    );
  }
}

const sprites: Sprites = {
  coin: (kit) => {
    const k = kit(36, 36);
    coin(k, 18, 18, 15, 8);
    k.paste(29, 2, ['^..', '..^']);
    return k.g;
  },

  /** The coin in a wristband. */
  band: (kit) => {
    const k = kit(48, 30);
    k.layer((l) => {
      l.rect(2, 10, 44, 10, 'D');
      l.rect(2, 17, 44, 3, 'd');
    });
    coin(k, 24, 15, 11, 5);
    return k.g;
  },

  /** Footsteps. */
  steps: (kit) => {
    const k = kit(40, 36);
    for (const [x, y] of [
      [5, 18],
      [17, 4],
      [28, 18],
    ])
      k.layer((l) => {
        l.disk(x + 4, y + 6, 4, 'n', 'N');
        l.disk(x + 4, y + 14, 3, 'n', 'N');
        l.rect(x, y, 2, 2, 'n');
        l.rect(x + 3, y - 1, 2, 2, 'n');
        l.rect(x + 6, y, 2, 2, 'n');
      });
    return k.g;
  },
};
export default sprites;
