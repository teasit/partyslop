// Hats and things for the face, for women. Hats: the bottom rows (`over`) cover the head (its top
// edge is `over` rows above the lower edge of the picture), up to 16 rows stand above it.
import {
  bow,
  flower,
  frames,
  heart,
  noise,
  sparkle,
  tint,
  type Color,
  type ItemArt,
  type Pic,
} from './kit.ts';

type Paint = (p: Pic, frame: number) => void;

/** A hat `w` wide with `above` rows over the head and `over` rows on it; x = 0 middle, y = 0 head top.
 * From behind it is the mirrored front, unless there is a `back`: a picture of its own, or colours
 * to change (null: not visible from there). */
export function hat(
  id: string,
  de: string,
  en: string,
  [w, above, over]: [number, number, number],
  front: Paint,
  {
    back,
    side,
    n = 1,
    ...meta
  }: { back?: Paint | Record<string, Color>; side?: Paint; n?: number } & Record<
    string,
    unknown
  > = {},
): ItemArt {
  const make = (fn: Paint) =>
    frames(n, w, above + over, (p, i) => fn(p.origin(Math.ceil(w / 2), above), i));
  return {
    id: `hat-${id}`,
    de,
    en,
    meta: { bevel: true, ...(n > 1 ? { frames: n } : {}), ...meta, offset: [0, over] },
    front: make(front),
    back: typeof back === 'function' ? make(back) : make(front).map((p) => p.mirrored(back)),
    ...(side ? { side: make(side) } : {}),
  };
}

/** The rim of the head at height y: a band that follows its round top. */
export const band = (p: Pic, y: number, h: number, c: string, half = 20) => {
  for (let x = -half; x < half; x++) {
    const a = Math.abs(x + 0.5);
    const drop = a > 18 ? 3 : a > 16 ? 2 : a > 13 ? 1 : 0;
    p.r(x, y + drop, 1, h, c);
  }
};

const GOLD = '#ffd23f';

export const HATS: ItemArt[] = [
  hat(
    'tiara',
    'Funkel-Tiara',
    'Sparkling tiara',
    [38, 11, 5],
    (p, f) => {
      band(p, 0, 3, '#dfe6f5', 17);
      for (const [x, h] of [
        [-14, 3],
        [-8, 5],
        [0, 9],
        [8, 5],
        [14, 3],
      ]) {
        for (let i = 0; i < h; i++) {
          const half = Math.max(0, Math.round(((h - i) * 2.4) / h));
          p.r(x - half, -i, half * 2 + 1, 1, '#dfe6f5');
        }
        p.r(x, -h + 2, 1, 2, x ? '#7ad8ff' : '#ff6ab8');
        p.p(x, -h - 1, '#ffffff');
      }
      p.r(-1, -3, 3, 3, '#ff6ab8');
      const s = [
        [-8, -5],
        [8, -5],
        [0, -9],
        [14, -3],
      ][f];
      sparkle(p, s[0], s[1]);
    },
    {
      n: 4,
      frameMs: 220,
      tier: 'rare',
      back: { '#ff6ab8': '#b4bdd4', '#7ad8ff': '#b4bdd4' },
    },
  ),
  hat('flowercrown', 'Blumenkranz', 'Flower crown', [46, 5, 9], (p) => {
    band(p, 1, 3, '#4a9a3a', 21);
    for (let x = -19; x < 20; x += 4) p.r(x, x % 8 ? 0 : 4, 2, 2, '#6cc24a');
    const c = ['#ff6a9a', '#ffffff', '#ffb03a', '#b48cff', '#ff6a9a', '#ffffff', '#ffb03a'];
    c.forEach((col, i) => {
      const x = (i - 3) * 6;
      flower(p, x, Math.abs(x) > 14 ? 4 : 1, col, col === '#ffb03a' ? '#7a4a1a' : GOLD);
    });
  }),
  hat('bigbow', 'Riesenschleife', 'Giant bow', [40, 13, 5], (p) => {
    for (const d of [-1, 1])
      for (let i = 0; i < 16; i++) {
        const h = 4 + Math.round(i * 0.42);
        const x = d > 0 ? 2 + i : -3 - i;
        p.r(x, -4 - Math.round(h / 2) - 1, 1, h + 2, i > 13 ? '#ff9ac8' : '#ff4f9a');
        if (i % 5 === 3) p.r(x, -4, 1, Math.round(h / 2), '#c22a70');
      }
    p.r(-3, -7, 6, 7, '#c22a70');
    p.r(-2, -6, 2, 3, '#ff9ac8');
    band(p, 0, 2, '#c22a70', 18);
  }),
  hat('sunhat', 'Riesiger Sonnenhut', 'Enormous sun hat', [66, 11, 8], (p) => {
    p.ell(0, 0, 15, 11, '#ecd08a');
    p.ell(0, 3, 33, 5, '#ecd08a');
    for (let y = -11; y < 8; y++)
      for (let x = -33; x < 33; x++)
        if (p.get(x, y) && (x + y * 2 + 99) % 5 === 0) p.p(x, y, '#d0ac5c');
    p.r(-15, -3, 30, 4, '#e0405a');
    bow(p, 11, -1, '#e0405a', 4);
    p.r(-30, 5, 60, 1, '#c89a48');
  }),
  hat('beret', 'Baskenmütze', 'Beret', [46, 10, 6], (p) => {
    p.ell(-3, -1, 20, 8, '#c8243c');
    p.ell(-7, -4, 10, 3, '#e84a5e');
    p.r(-1, -10, 2, 3, '#8a1428');
    band(p, 2, 2, '#8a1428', 18);
  }),
  hat(
    'veil',
    'Brautschleier',
    'Bridal veil',
    [58, 6, 42],
    (p) => {
      for (const d of [-1, 1])
        for (let y = 2; y < 41; y++) {
          const x = 18 + Math.round(y * 0.2);
          for (let i = 0; i < 4; i++)
            p.p(d > 0 ? x + i - 2 : -x - i + 1, y, (y + i) % 5 === 0 ? '#ffffff' : '#e4e4f4');
        }
      band(p, -1, 3, '#f4f4ff', 19);
      for (let i = -2; i < 3; i++)
        flower(p, i * 7, Math.abs(i) === 2 ? 0 : -2, '#ffffff', '#ffe9a0');
    },
    {
      back: (p) => {
        for (let y = 0; y < 41; y++) {
          const half = Math.min(27, 17 + Math.round(y * 0.28));
          for (let x = -half; x < half; x++)
            p.p(
              x,
              y,
              (x + 60) % 6 === 0
                ? '#c8c8e0'
                : (x * 3 + y * 5 + 300) % 17 === 0
                  ? '#ffffff'
                  : '#e4e4f4',
            );
          if (y > 38) for (let x = -half; x < half; x += 3) p.p(x, y, null);
        }
        band(p, -1, 3, '#f4f4ff', 19);
        for (let i = -2; i < 3; i++)
          flower(p, i * 7, Math.abs(i) === 2 ? 0 : -2, '#ffffff', '#ffe9a0');
      },
      side: (p) => {
        for (let y = 0; y < 41; y++) {
          const x0 = -19 - Math.round(y * 0.16);
          for (let x = x0; x < Math.max(x0 + 8, 2 - y); x++)
            p.p(x, y, (x + 60) % 6 === 0 ? '#c8c8e0' : '#e4e4f4');
        }
        band(p, -1, 3, '#f4f4ff', 17);
        for (let i = -2; i < 3; i++)
          flower(p, i * 6, Math.abs(i) === 2 ? 0 : -2, '#ffffff', '#ffe9a0');
      },
      tier: 'rare',
    },
  ),
  hat(
    'bunnyears',
    'Plüsch-Hasenohren',
    'Plush bunny ears',
    [40, 16, 5],
    (p) => {
      p.ell(-9, -7, 5, 9, '#f6f0f4');
      p.ell(-9, -6, 2.6, 7, '#ff9ac0');
      // one ear is tired
      p.ell(9, -5, 5, 7, '#f6f0f4');
      p.ell(9, -4, 2.6, 5, '#ff9ac0');
      p.ell(14, -9, 6, 4, '#f6f0f4');
      band(p, 0, 2, '#d8ccd4', 18);
    },
    { back: { '#ff9ac0': '#e2d8e0' } },
  ),
  hat('fascinator', 'Pferderennen-Fascinator', 'Race day fascinator', [48, 14, 5], (p) => {
    p.ell(6, -2, 15, 4, '#2a8a7a');
    p.ell(6, -3, 9, 2, '#3ab8a2');
    for (const [x, y] of [
      [-14, -12],
      [-9, -14],
      [-18, -7],
    ]) {
      p.line(4, -3, x, y, '#ffb03a', 2);
      p.line(4, -4, x, y - 1, '#ffd88a');
    }
    p.ell(8, -5, 5, 4, '#ff6a7a');
    p.ell(8, -5, 2.5, 2, '#ffb0b0');
    for (let x = -16; x < -2; x += 3) p.line(x, 0, x + 4, 4, '#1e5a50');
  }),
  hat('rosie', '„Wir schaffen das“-Kopftuch', '“We can do it” bandana', [44, 10, 9], (p) => {
    for (let x = -20; x < 20; x++) {
      const a = Math.abs(x + 0.5);
      const y0 = a > 18 ? 3 : a > 15 ? 0 : -2;
      p.r(x, y0, 1, 8, '#d8283a');
    }
    for (let y = -1; y < 7; y += 3)
      for (let x = -18; x < 19; x += 4) p.p(x + (y % 2 ? 0 : 2), y, '#ffffff');
    p.ell(-6, -5, 5, 4, '#d8283a');
    p.ell(6, -5, 5, 4, '#d8283a');
    p.p(-6, -5, '#ffffff');
    p.p(6, -6, '#ffffff');
    p.r(-2, -5, 4, 5, '#a01a2a');
  }),
  hat('hennin', 'Burgfräulein-Spitzhut', 'Damsel’s pointed hat', [44, 16, 26], (p) => {
    for (let y = -16; y < 4; y++) {
      const half = 1 + Math.round((y + 16) * 0.72);
      p.r(-half, y, half * 2, 1, (y + 20) % 6 < 2 ? '#e88ad8' : '#b45ad0');
    }
    band(p, 2, 3, GOLD, 17);
    // the veil from the tip
    for (let i = 0; i < 40; i++) {
      const x = 1 + Math.round(20 * Math.sin((i / 40) * 1.6));
      p.r(x, -15 + i, 2, 1, i % 4 ? '#fbe4ff' : '#ffffff');
    }
  }),
  hat(
    'butterflies',
    'Flatternde Schmetterlinge',
    'Fluttering butterflies',
    [48, 14, 8],
    (p, f) => {
      band(p, 0, 2, '#5a3a7a', 18);
      const fly = (x: number, y: number, c: string, phase: number) => {
        const open = [3, 2, 1, 2][(f + phase) % 4];
        for (const d of [-1, 1]) {
          p.r(d > 0 ? x + 1 : x - open, y - 3, open, 3, c);
          p.r(
            d > 0 ? x + 1 : x - Math.max(1, open - 1),
            y,
            Math.max(1, open - 1),
            2,
            tint(c, -0.25),
          );
          p.p(d > 0 ? x + open : x - open, y - 2, '#ffffff');
        }
        p.r(x, y - 3, 1, 6, '#2a1a3a');
      };
      fly(-13, -3 - (f % 2), '#ff8a3a', 0);
      fly(0, -8 + (f > 1 ? 1 : 0), '#4ab8ff', 1);
      fly(13, -4 + (f % 2), '#ff6ac8', 2);
      fly(-19, 5, '#b48cff', 3);
    },
    { n: 4, frameMs: 150, tier: 'rare' },
  ),
  hat('flapper', 'Zwanziger-Federband', 'Roaring twenties headband', [44, 16, 10], (p) => {
    for (let i = 0; i < 18; i++) {
      const x = 11 + Math.round(Math.sin(i / 6) * 4);
      const half = i > 14 ? 1 : 3;
      p.r(x - half, 2 - i, half * 2 + 1, 1, i % 3 ? '#f4f0ff' : '#c8c0e0');
      p.p(x, 2 - i, '#8a80a8');
    }
    band(p, 3, 4, '#1e1a2a', 20);
    for (let x = -18; x < 19; x += 3) p.p(x, Math.abs(x) > 16 ? 6 : 5, GOLD);
    p.ell(11, 4, 3.5, 3.5, GOLD);
    p.ell(11, 4, 1.6, 1.6, '#3ee0d0');
  }),
  hat('pearlband', 'Perlen-Haarreif', 'Pearl headband', [42, 5, 6], (p) => {
    band(p, -1, 3, '#2a2438', 20);
    for (let i = -4; i < 5; i++) {
      const x = i * 4;
      const y = Math.abs(x) > 14 ? 2 : -1;
      const r = 1.6 + (i % 2 ? 0 : 1);
      p.ell(x, y, r, r, '#fff6ec');
      p.p(x, y + 1, '#d8c8c0');
    }
  }),
  hat('toweltwist', 'Handtuch-Turban', 'Towel turban', [46, 15, 9], (p) => {
    p.ell(0, 0, 21, 9, '#8ad8e8');
    p.ell(4, -8, 11, 7, '#8ad8e8');
    p.ell(9, -11, 6, 4, '#aeeaf4');
    for (let i = 0; i < 5; i++)
      p.line(-18 + i * 7, 6, -4 + i * 4, -9, i % 2 ? '#5ab0c4' : '#b8f0f8');
    p.map((x, y, c) =>
      noise(x, y) < 0.06 ? '#ffffff' : y > 7 - (Math.abs(x) > 16 ? 0 : 3) ? null : c,
    );
  }),
  hat(
    'pinkcowgirl',
    'JGA-Cowgirlhut',
    'Bachelorette cowgirl hat',
    [58, 13, 6],
    (p) => {
      p.ell(0, -3, 14, 9, '#ff6ab8');
      p.ell(0, -12, 4, 3, null);
      p.ell(0, 3, 28, 3, '#ff6ab8');
      p.line(-28, -1, -22, 3, '#ff6ab8', 2);
      p.line(26, -1, 21, 3, '#ff6ab8', 2);
      p.r(-14, -2, 28, 2, '#ffffff');
      // a tiny crown and a fluffy brim
      p.r(-5, -6, 11, 3, GOLD);
      for (const x of [-5, 0, 5]) p.r(x, -8, 1, 2, GOLD);
      for (let x = -27; x < 28; x += 2) p.p(x, 4 + (x % 4 ? 1 : 0), '#ffffff');
    },
    { back: { [GOLD]: '#ff6ab8' } },
  ),
  hat('cloche', 'Glockenhut mit Rose', 'Cloche hat with a rose', [48, 8, 14], (p) => {
    for (let y = -8; y < 14; y++) {
      const half =
        y < 8 ? 22 * Math.sqrt(Math.max(0, 1 - ((8 - y) / 17) ** 2)) : 22 + (y - 8) * 0.4;
      for (let x = -Math.round(half); x < Math.round(half); x++)
        if (y < 11 + (Math.abs(x) > 14 ? 3 : 0))
          p.p(x, y, (x + y + 80) % 6 ? '#7a5a9a' : '#8e6cb0');
    }
    for (let x = -21; x < 21; x++) p.r(x, 5, 1, 3, '#3e2a58');
    p.ell(13, 5, 5, 5, '#e85a7a');
    p.ell(13, 5, 2.5, 2.5, '#b8304e');
    p.r(17, 8, 4, 2, '#4a9a3a');
  }),
];

/** Something on the face: x = 0 its middle, y = 0 the top of the head (the eyes: rows 15 – 21). */
export function face(
  id: string,
  de: string,
  en: string,
  [w, y0, h]: [number, number, number],
  front: Paint,
  { n = 1, side, ...meta }: { n?: number; side?: Paint } & Record<string, unknown> = {},
): ItemArt {
  return {
    id: `glasses-${id}`,
    de,
    en,
    meta: {
      bevel: true,
      ...(n > 1 ? { frames: n } : {}),
      views: { back: false },
      ...meta,
      offset: [0, y0],
    },
    front: frames(n, w, h, (p, i) => front(p.origin(w / 2, -y0), i)),
    // from the side: x = 0 is the front edge of the face, which looks to the right
    ...(side ? { side: frames(n, 24, h, (p, i) => side(p.origin(22, -y0), i)) } : {}),
  };
}
/** Paints both halves of the face. */
export const twice = (p: Pic, fn: (x: (x: number, w?: number) => number) => void) => {
  fn((x) => x);
  fn((x, w = 1) => -x - w);
};
export const lens = (
  p: Pic,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  rim: string,
  glass: string,
) => {
  p.ell(cx, cy, rx, ry, rim);
  p.ell(cx, cy, rx - 1.5, ry - 1.5, glass);
  p.r(Math.round(cx - rx / 2), Math.round(cy - ry / 2), 2, 1, '#ffffff');
};

export const FACES: ItemArt[] = [
  face('cateye', 'Cat-Eye-Brille', 'Cat eye glasses', [36, 12, 11], (p) => {
    for (const d of [-1, 1]) lens(p, d * 8, 18, 7, 5, '#c8243c', '#3a2430');
    twice(p, (x) => {
      p.r(x(13, 4), 12, 4, 2, '#c8243c');
      p.r(x(11, 4), 14, 4, 2, '#c8243c');
      p.p(x(15), 12, '#ffffff');
    });
    p.r(-2, 16, 4, 2, '#c8243c');
  }),
  face('oversized', 'Diva-Sonnenbrille', 'Diva sunglasses', [40, 11, 14], (p) => {
    for (const d of [-1, 1]) {
      lens(p, d * 9.5, 18, 9, 7, '#2a1e2e', '#6a3a5a');
      p.r(Math.round(d * 9.5) - 6, 20, 12, 2, '#a8628a');
    }
    p.r(-2, 14, 4, 2, GOLD);
    twice(p, (x) => p.r(x(17, 3), 14, 3, 3, GOLD));
  }),
  face(
    'butterflymask',
    'Schmetterlings-Maske',
    'Butterfly mask',
    [44, 8, 17],
    (p) => {
      twice(p, (x) => {
        const m = x(0) < 0 ? -1 : 1;
        p.ell(m * 12, 14, 9, 6, '#7a4ae0');
        p.ell(m * 9, 20, 7, 4, '#b06af0');
        p.ell(m * 7.5, 18, 4, 3, null);
        for (const [a, b] of [
          [17, 11],
          [14, 10],
          [18, 15],
        ])
          p.r(x(a, 2), b, 2, 2, '#ffd23f');
      });
      p.r(-1, 12, 2, 9, '#2e1a5a');
      p.line(-1, 12, -4, 8, '#2e1a5a');
      p.line(0, 12, 3, 8, '#2e1a5a');
    },
    { tier: 'rare' },
  ),
  face(
    'lashes',
    'XXL-Wimpern',
    'XXL lashes',
    [36, 9, 8],
    (p) => {
      twice(p, (x) => {
        for (const [a, y] of [
          [3, 13],
          [6, 11],
          [9, 10],
          [12, 11],
          [15, 13],
        ]) {
          p.r(x(a), y, 1, 15 - y, '#1a1220');
          p.p(x(a + (a > 8 ? 1 : a < 8 ? -1 : 0)), y - 1, '#1a1220');
        }
        p.r(x(3, 12), 14, 12, 2, '#1a1220');
      });
    },
    {
      side: (p) => {
        for (const [a, y] of [
          [-10, 12],
          [-7, 10],
          [-4, 10],
          [-1, 11],
        ])
          p.r(a, y, 1, 15 - y, '#1a1220');
        p.r(-11, 14, 11, 2, '#1a1220');
      },
    },
  ),
  face(
    'redlips',
    'Knallroter Kussmund',
    'Bright red lips',
    [20, 23, 9],
    (p) => {
      p.ell(-3, 26, 4, 2.6, '#e01a3a');
      p.ell(3, 26, 4, 2.6, '#e01a3a');
      p.ell(0, 28.4, 6, 2.8, '#e01a3a');
      p.r(-6, 27, 12, 1, '#8a0a20');
      p.r(-3, 29, 3, 1, '#ff8a9a');
    },
    {
      side: (p) => {
        p.ell(-1, 26, 4, 2.6, '#e01a3a');
        p.ell(-1, 28.6, 4, 2.6, '#e01a3a');
        p.r(-5, 27, 7, 1, '#8a0a20');
      },
    },
  ),
  face(
    'freckles',
    'Sommersprossen & Rouge',
    'Freckles & blush',
    [32, 21, 7],
    (p) => {
      twice(p, (x) => {
        p.ell(x(0) < 0 ? -11 : 11, 24.5, 4, 2.5, '#ff8aa0');
        for (const [a, y] of [
          [6, 22],
          [8, 24],
          [11, 22],
          [12, 25],
          [9, 26],
          [14, 23],
        ])
          p.p(x(a), y, '#a85a4a');
      });
      p.p(-1, 23, '#a85a4a');
      p.p(1, 24, '#a85a4a');
    },
    {
      bevel: false,
      side: (p) => {
        p.ell(-9, 24.5, 4, 2.5, '#ff8aa0');
        for (const [a, y] of [
          [-12, 23],
          [-9, 22],
          [-7, 25],
          [-5, 23],
          [-3, 24],
        ])
          p.p(a, y, '#a85a4a');
      },
    },
  ),
  face(
    'spamask',
    'Beautymaske mit Gurken',
    'Spa mask with cucumbers',
    [36, 7, 31],
    (p) => {
      p.ell(0, 22, 18, 15, '#9ad8b0');
      p.ell(0, 28.5, 5, 2.5, null);
      p.map((x, y, c) => (noise(x, y) < 0.05 ? '#c0ecd0' : c));
      for (const x of [-8, 8]) {
        p.ell(x, 18, 5.5, 5.5, '#3a8a3a');
        p.ell(x, 18, 4.4, 4.4, '#c8f0a0');
        for (const [a, b] of [
          [-2, 0],
          [1, 0],
          [0, -2],
          [0, 2],
        ])
          p.p(x + a, 17 + b, '#f4ffe0');
      }
    },
    {
      side: (p) => {
        p.ell(-6, 22, 12, 15, '#9ad8b0');
        p.ell(1, 28.5, 5, 2.5, null);
        p.ell(-6, 18, 5.5, 5.5, '#3a8a3a');
        p.ell(-6, 18, 4.4, 4.4, '#c8f0a0');
        p.r(-7, 17, 2, 2, '#f4ffe0');
      },
    },
  ),
  face(
    'glitter',
    'Festival-Glitzer',
    'Festival glitter',
    [36, 11, 18],
    (p, f) => {
      const c = ['#ffd23f', '#ff6ac8', '#6fe0ff', '#ffffff'];
      twice(p, (x) => {
        [
          [12, 23],
          [9, 24],
          [14, 21],
          [11, 26],
          [7, 25],
          [15, 24],
          [13, 13],
          [10, 12],
          [15, 16],
        ].forEach(([a, y], i) =>
          p.r(x(a, i % 3 ? 1 : 2), y, i % 3 ? 1 : 2, i % 3 ? 1 : 2, c[(i + f) % 4]),
        );
      });
      sparkle(p, [-12, 12, 0][f], [23, 23, 12][f]);
    },
    {
      n: 3,
      frameMs: 200,
      tier: 'rare',
      bevel: false,
      side: (p, f) => {
        const c = ['#ffd23f', '#ff6ac8', '#6fe0ff', '#ffffff'];
        [
          [-9, 24],
          [-6, 25],
          [-12, 22],
          [-8, 27],
          [-4, 24],
          [-10, 13],
          [-7, 12],
        ].forEach(([a, y], i) => p.r(a, y, i % 3 ? 1 : 2, i % 3 ? 1 : 2, c[(i + f) % 4]));
      },
    },
  ),
  face('flowerglasses', 'Blümchen-Sonnenbrille', 'Daisy sunglasses', [38, 10, 16], (p) => {
    for (const x of [-9, 9]) {
      for (let a = 0; a < 8; a++)
        p.ell(
          x + Math.cos((a * Math.PI) / 4) * 5.4,
          18 + Math.sin((a * Math.PI) / 4) * 5.2,
          2.7,
          2.7,
          '#ffffff',
        );
      p.ell(x, 18, 4.5, 4.5, '#e8a01a');
      p.ell(x, 18, 3.4, 3.4, '#4a2e10');
      p.p(x - 2, 16, '#ffffff');
    }
    p.r(-2, 17, 4, 2, '#e8a01a');
  }),
  face(
    'heartcheeks',
    'Herzchen-Wangen',
    'Heart cheeks',
    [34, 20, 9],
    (p) => {
      for (const d of [-1, 1]) {
        heart(p, d > 0 ? 12 : -13, 24, '#ff3a6a');
        p.p(d > 0 ? 11 : -14, 23, '#ffb0c4');
        heart(p, d > 0 ? 6 : -7, 26, '#ff8ab0');
      }
    },
    {
      side: (p) => {
        heart(p, -9, 24, '#ff3a6a');
        heart(p, -4, 26, '#ff8ab0');
      },
    },
  ),
];
