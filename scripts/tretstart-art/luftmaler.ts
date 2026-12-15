// Luftmaler – a pen that draws hot plastic lines into the air. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** A chunky diagonal pen, tip at the lower left; `c`/`C` body colour, top left (x, y), 32 × 32. */
function pen(k: Kit, x: number, y: number, c = 'b', C = 'B') {
  k.layer((l) => {
    for (let i = 0; i < 22; i++) {
      l.rect(x + 7 + i, y + 22 - i, 8, 2, c);
      l.rect(x + 12 + i, y + 22 - i, 3, 2, C);
    }
    for (let i = 0; i < 4; i++) l.rect(x + 4 + i, y + 26 - i, 4 - Math.floor(i / 2), 2, 'm');
    l.rect(x + 3, y + 28, 2, 2, 'M');
  });
  k.rect(x + 17, y + 12, 3, 3, 'y');
  k.put(x + 27, y + 3, 'w');
  k.put(x + 26, y + 4, 'w');
}

const sprites: Sprites = {
  /** The pen drawing an orange loop into the air. */
  pen: (kit) => {
    const k = kit(48, 44);
    // drawn line: a coil standing on the table left of the pen tip
    for (let t = 0; t < 19; t += 0.05) {
      const x = 12 + Math.cos(t) * 8;
      const y = 39 - t * 1.6 + Math.sin(t) * 3;
      k.rect(x, y, 2, 2, Math.sin(t) > 0 ? 'o' : 'O');
    }
    pen(k, 16, 10);
    return k.g;
  },

  /** The problem: an alarm clock showing a long wait. */
  clock: (kit) => {
    const k = kit(40, 42);
    k.layer((l) => {
      l.disk(9, 7, 4, 'r', 'R');
      l.disk(31, 7, 4, 'r', 'R');
    });
    k.layer((l) => {
      l.disk(20, 22, 15, 'r', 'R');
      l.rect(8, 35, 3, 5, 'R');
      l.rect(29, 35, 3, 5, 'R');
    });
    k.layer((l) => l.disk(20, 22, 11, 'w', 'l'));
    for (const [x, y] of [
      [20, 13],
      [29, 22],
      [20, 31],
      [11, 22],
    ])
      k.put(x, y, 'd');
    k.rect(20, 15, 1, 8, 'k');
    k.rect(20, 22, 7, 1, 'k');
    k.rect(19, 21, 3, 3, 'k');
    return k.g;
  },

  /** Step 1: a bundle of coloured plastic rods. */
  rods: (kit) => {
    const k = kit(40, 34);
    const cols: [string, string][] = [
      ['r', 'R'],
      ['y', 'Y'],
      ['g', 'G'],
      ['b', 'B'],
      ['p', 'P'],
      ['o', 'O'],
    ];
    cols.forEach(([c, C], i) =>
      k.layer((l) => {
        l.rect(4 + i * 5, 4 + (i % 2) * 3, 4, 26, c);
        l.rect(7 + i * 5, 4 + (i % 2) * 3, 1, 26, C);
      }),
    );
    k.layer((l) => l.rect(2, 18, 34, 4, 'w'));
    return k.g;
  },

  /** Step 3: a free-standing wire tower drawn with the pen. */
  tower: (kit) => {
    const k = kit(36, 48);
    k.layer((l) => {
      for (let y = 4; y < 44; y++) {
        const hw = Math.floor(2 + (y - 4) * 0.33);
        l.put(18 - hw, y, 'o');
        l.put(17 + hw, y, 'o');
      }
      for (const y of [12, 22, 32, 43]) {
        const hw = Math.floor(2 + (y - 4) * 0.33);
        l.rect(18 - hw, y, hw * 2, 1, 'o');
      }
      for (let y = 22; y < 32; y++) {
        const hw = Math.floor(2 + (y - 4) * 0.33);
        const t = (y - 22) / 10;
        l.put(18 - hw + Math.floor(t * hw * 2), y, 'O');
        l.put(17 + hw - Math.floor(t * hw * 2), y, 'O');
      }
      l.rect(17, 1, 2, 3, 'o');
    });
    return k.g;
  },

  /** Reveal: a fan of pens in many colours with sparkles – a million sold. */
  million: (kit) => {
    const k = kit(60, 44);
    pen(k, 0, 10, 'g', 'G');
    pen(k, 14, 4, 'p', 'P');
    pen(k, 28, 10, 'b', 'B');
    for (const [x, y] of [
      [6, 4],
      [30, 2],
      [52, 6],
      [56, 30],
      [3, 36],
    ])
      k.put(x, y, '^');
    return k.g;
  },
};

export default sprites;
