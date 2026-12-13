// Schwebeblick – a follow-me camera drone with a wrist tracker. Palette: scripts/game-icons.ts.
import type { Sprites, Kit } from '../tretstart-art.ts';

/** Round drone body with four rotors and a camera eye; centre (cx, cy), about 44 × 26. */
function drone(k: Kit, cx: number, cy: number) {
  for (const dx of [-16, 16])
    k.layer((l) => {
      l.rect(cx + dx - 7, cy - 9, 14, 2, 'm');
      l.rect(cx + dx - 1, cy - 8, 2, 5, 'M');
    });
  k.layer((l) => {
    l.rect(cx - 16, cy - 3, 32, 3, 'D');
    l.disk(cx, cy + 1, 10, 'd', 'D');
    l.rect(cx - 7, cy - 6, 14, 2, 'D');
  });
  k.layer((l) => {
    l.disk(cx, cy + 2, 5, 'M');
    l.disk(cx, cy + 2, 3.2, 'b', 'B');
    l.rect(cx - 1, cy, 1, 1, 'w');
  });
  k.put(cx + 6, cy - 3, 'g');
}

/** Wristband tracker, top left at (x, y), 20 × 22. */
function tracker(k: Kit, x: number, y: number) {
  k.layer((l) => {
    l.rect(x + 5, y, 10, 22, 'u');
    l.rect(x + 12, y, 3, 22, 'U');
  });
  k.layer((l) => {
    l.disk(x + 10, y + 11, 7, 'd', 'D');
    l.disk(x + 10, y + 11, 4, 'c', 'C');
    l.disk(x + 10, y + 11, 1.5, 'w');
  });
}

const sprites: Sprites = {
  /** The product: the drone hovering with motion lines. */
  drone: (kit) => {
    const k = kit(50, 34);
    drone(k, 25, 15);
    k.paste(3, 29, ['ccc...ccc...ccc']);
    k.paste(32, 29, ['ccc...ccc']);
    return k.g;
  },

  tracker: (kit) => {
    const k = kit(34, 30);
    tracker(k, 7, 4);
    k.paste(26, 3, ['c..', '.c.', '..c', '.c.', 'c..']);
    k.paste(3, 3, ['..c', '.c.', 'c..', '.c.', '..c']);
    return k.g;
  },

  /** The problem: a holiday photo – one person, an empty spot where the photographer should be. */
  photo: (kit) => {
    const k = kit(46, 38);
    k.layer((l) => {
      l.rect(3, 3, 40, 32, 'w');
      l.rect(6, 6, 34, 23, 'l');
      l.rect(6, 22, 34, 7, 'g');
      l.rect(6, 27, 34, 2, 'G');
    });
    k.disk(36, 10, 2.5, 'y');
    for (let j = 0; j < 10; j++) k.rect(18 - j, 12 + j, 2 + 2 * j, 1, 'm');
    k.layer((l) => {
      l.disk(30, 15, 2.5, 's', 'S');
      l.rect(28, 18, 5, 6, 'p');
      l.rect(28, 24, 2, 3, 'd');
      l.rect(31, 24, 2, 3, 'd');
    });
    // the missing photographer: a dashed outline
    for (let t = 0; t < 12; t++) {
      const x = Math.round(13 + 3 * Math.cos((t / 12) * 2 * Math.PI));
      const y = Math.round(13 + 3 * Math.sin((t / 12) * 2 * Math.PI));
      if (t % 2 === 0) k.put(x, y, 'D');
    }
    for (let y = 17; y < 27; y += 2) (k.put(10, y, 'D'), k.put(16, y, 'D'));
    for (let x = 10; x <= 16; x += 2) k.put(x, 17, 'D');
    return k.g;
  },

  /** Reveal: a parcel coming back with a refund stamp and a coin. */
  refund: (kit) => {
    const k = kit(52, 40);
    k.layer((l) => {
      l.rect(4, 12, 30, 22, 'n');
      l.rect(28, 12, 6, 22, 'N');
      l.rect(17, 12, 4, 22, 'y');
    });
    k.layer((l) => {
      l.rect(6, 4, 26, 12, 'w');
      l.rect(6, 4, 26, 2, 'm');
    });
    k.paste(14, 8, ['rr....rr', '.rr..rr.', '..rrrr..', '.rr..rr.', 'rr....rr']);
    k.layer((l) => {
      l.disk(41, 24, 8, 'y', 'Y');
      l.rect(41, 19, 1, 10, 'Y');
    });
    k.layer((l) => {
      l.rect(38, 35, 11, 2, 'r');
      for (let j = 0; j < 4; j++) l.rect(37 + j, 32 + j, 1, 8 - 2 * j, 'r');
    });
    return k.g;
  },
};

export default sprites;
