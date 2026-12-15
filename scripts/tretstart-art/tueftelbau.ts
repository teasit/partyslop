// Tüftelbau – a metal construction kit for building real robots. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** A blue perforated metal beam, top left (x, y), horizontal, `len` long. */
function beam(k: Kit, x: number, y: number, len: number) {
  k.layer((l) => {
    l.rect(x, y, len, 5, 'b');
    l.rect(x, y + 4, len, 1, 'B');
  });
  for (let i = x + 2; i < x + len - 1; i += 4) k.rect(i, y + 2, 1, 1, 'd');
}

/** A wheel, centre (cx, cy). */
function wheel(k: Kit, cx: number, cy: number, r: number) {
  k.layer((l) => {
    l.disk(cx, cy, r, 'D', 'd');
    l.disk(cx, cy, r - 3, 'm', 'M');
  });
  k.put(cx, cy, 'k');
}

/** The robot car: beams, board, ultrasonic "eyes", wheels; top left (x, y), 44 × 34. */
function robot(k: Kit, x: number, y: number) {
  beam(k, x + 4, y + 16, 36);
  k.layer((l) => {
    l.rect(x + 10, y + 8, 22, 9, 'g');
    l.rect(x + 28, y + 8, 4, 9, 'G');
  });
  k.rect(x + 13, y + 10, 4, 2, 'y');
  k.rect(x + 19, y + 10, 6, 1, 'w');
  k.rect(x + 19, y + 13, 4, 1, 'w');
  // sensor eyes in front
  k.layer((l) => {
    l.rect(x + 34, y + 6, 6, 10, 'D');
    l.disk(x + 37, y + 8, 2, 'm');
    l.disk(x + 37, y + 13, 2, 'm');
  });
  k.put(x + 37, y + 8, 'k');
  k.put(x + 37, y + 13, 'k');
  wheel(k, x + 10, y + 26, 7);
  wheel(k, x + 32, y + 26, 7);
}

const sprites: Sprites = {
  robot: (kit) => {
    const k = kit(52, 42);
    robot(k, 3, 4);
    return k.g;
  },

  /** The problem: a wobbly heap of mismatched parts. */
  mess: (kit) => {
    const k = kit(52, 40);
    k.layer((l) => {
      l.rect(6, 30, 14, 6, 'r');
      l.rect(16, 30, 4, 6, 'R');
    });
    k.layer((l) => {
      for (let i = 0; i < 18; i++) l.rect(14 + i, 28 - Math.floor(i * 0.6), 3, 3, 'y');
    });
    k.layer((l) => {
      l.disk(38, 30, 6, 'g', 'G');
      l.rect(28, 12, 10, 6, 'p');
      l.rect(35, 12, 3, 6, 'P');
    });
    k.layer((l) => {
      l.rect(8, 14, 12, 4, 'm');
      l.rect(12, 6, 4, 8, 'm');
    });
    return k.g;
  },

  /** Step 1: a few kit parts – beams, screws, a wheel. */
  parts: (kit) => {
    const k = kit(50, 38);
    beam(k, 3, 4, 30);
    beam(k, 3, 13, 20);
    k.layer((l) => {
      for (const x of [28, 33, 38]) {
        l.rect(x, 14, 4, 2, 'm');
        l.rect(x + 1, 16, 2, 6, 'M');
      }
    });
    wheel(k, 13, 29, 6);
    k.layer((l) => {
      l.rect(28, 27, 16, 7, 'D');
      l.rect(40, 29, 6, 3, 'm');
    });
    return k.g;
  },

  /** Step 2: the green controller board with a cable. */
  board: (kit) => {
    const k = kit(44, 34);
    k.layer((l) => {
      l.rect(4, 6, 32, 22, 'g');
      l.rect(4, 25, 32, 3, 'G');
    });
    k.layer((l) => l.rect(14, 12, 10, 8, 'D'));
    for (let i = 0; i < 6; i++) k.rect(8 + i * 4, 7, 2, 2, 'y');
    k.rect(7, 18, 3, 3, 'w');
    k.layer((l) => {
      l.rect(36, 14, 4, 6, 'm');
      l.rect(40, 16, 3, 2, 'D');
    });
    return k.g;
  },

  /** Reveal: a school desk row – three kids each with a robot. */
  school: (kit) => {
    const k = kit(64, 44);
    k.layer((l) => {
      l.rect(2, 28, 60, 4, 'n');
      l.rect(2, 31, 60, 1, 'N');
      l.rect(5, 32, 3, 10, 'N');
      l.rect(56, 32, 3, 10, 'N');
    });
    for (const [i, c, C] of [
      [0, 'p', 'P'],
      [1, 'o', 'O'],
      [2, 'c', 'C'],
    ] as [number, string, string][]) {
      const x = 6 + i * 20;
      k.layer((l) => {
        l.disk(x + 6, 6, 4, 's', 'S');
        l.rect(x + 3, 3, 7, 2, 'N');
        l.rect(x + 1, 11, 10, 10, c);
        l.rect(x + 8, 11, 3, 10, C);
      });
      k.layer((l) => {
        l.rect(x + 2, 22, 12, 4, 'b');
        l.rect(x + 4, 19, 6, 3, 'g');
        l.disk(x + 4, 26, 2, 'D');
        l.disk(x + 12, 26, 2, 'D');
      });
    }
    return k.g;
  },
};

export default sprites;
