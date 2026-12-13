/**
 * The bot's sketchbook (Kritzeln): simple drawings of easy words in the 192×144 canvas of
 * shared/draw-core.ts. The bot picks a word it has a sketch for (bot.ts) and draws it stroke by
 * stroke – outlines, fills, details – a bit bigger or smaller, shifted and mirrored every time.
 *
 * A sketch is a list of steps: lines `{ c, s, p }` (colour, brush size, points) and flood fills
 * `{ c, x, y }`. A fill only spreads over white, so a fill that comes after a neighbouring fill is
 * held in by it; a fill that would leak anyway is left out when drawing (bot.ts checks every fill
 * on its own copy of the picture first). `X` is the sketch's own colour, picked per drawing from
 * `colors` (a red car, a blue car …).
 */
import { DRAW_W, DRAW_H } from '../../../shared/draw-core.ts';

export type Step = { c: number; s: number; p: number[] } | { c: number; x: number; y: number };

export interface Sketch {
  /** the words it shows (any case) */
  names: string[];
  steps: Step[];
  /** choices for X */
  colors?: number[];
  /** false: never mirrored */
  flip?: false;
}

// the palette (draw-core PALETTE)
const WHITE = 0;
const BLACK = 1;
const GREY = 2;
const SILVER = 3;
const RED = 4;
const ORANGE = 5;
const YELLOW = 6;
const GREEN = 7;
const FOREST = 8;
const CYAN = 9;
const BLUE = 10;
const NAVY = 11;
const PURPLE = 12;
const PINK = 13;
const BROWN = 14;
const SAND = 15;
/** the sketch's own colour (Sketch.colors) */
const X = -1;

// ------------------------------------------------------------------ shapes

const rad = (deg: number) => (deg * Math.PI) / 180;

/** An (elliptic) arc from a0 to a1 degrees (0 = right, 90 = down), turned by rot degrees. */
function arc(cx: number, cy: number, rx: number, ry = rx, a0 = 0, a1 = 360, rot = 0): number[] {
  const n = Math.max(6, Math.round(((Math.abs(a1 - a0) / 360) * Math.PI * (rx + ry)) / 5));
  const cr = Math.cos(rad(rot));
  const sr = Math.sin(rad(rot));
  const p: number[] = [];
  for (let i = 0; i <= n; i++) {
    const a = rad(a0 + ((a1 - a0) * i) / n);
    const x = rx * Math.cos(a);
    const y = ry * Math.sin(a);
    p.push(cx + x * cr - y * sr, cy + x * sr + y * cr);
  }
  return p;
}
const circle = (cx: number, cy: number, r: number) => arc(cx, cy, r);
/** a closed polygon */
const poly = (...p: number[]) => [...p, p[0], p[1]];
const rect = (x: number, y: number, w: number, h: number) =>
  poly(x, y, x + w, y, x + w, y + h, x, y + h);
/** a cubic Bézier curve */
function bez(...q: number[]): number[] {
  const [x0, y0, x1, y1, x2, y2, x3, y3] = q;
  const p: number[] = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const u = 1 - t;
    p.push(
      u * u * u * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3,
      u * u * u * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3,
    );
  }
  return p;
}
function star(cx: number, cy: number, r1: number, r2: number, n = 5, rot = -90): number[] {
  const p: number[] = [];
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 ? r2 : r1;
    const a = rad(rot + (i * 180) / n);
    p.push(cx + r * Math.cos(a), cy + r * Math.sin(a));
  }
  return poly(...p);
}
function heart(cx: number, cy: number, s: number): number[] {
  const p: number[] = [];
  for (let i = 0; i <= 40; i++) {
    const t = (i / 40) * Math.PI * 2;
    p.push(
      cx + s * 16 * Math.sin(t) ** 3,
      cy - s * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)),
    );
  }
  return p;
}
/** a wavy line from x0 to x1 */
function wave(x0: number, x1: number, y: number, amp: number, len: number): number[] {
  const p: number[] = [];
  for (let x = x0; x <= x1; x += 4) p.push(x, y + amp * Math.sin(((x - x0) / len) * Math.PI * 2));
  return p;
}
/** a wavy line from y0 down to y1 */
function wavy(x: number, y0: number, y1: number, amp: number, len: number): number[] {
  const p: number[] = [];
  for (let y = y0; y <= y1; y += 4) p.push(x + amp * Math.sin(((y - y0) / len) * Math.PI * 2), y);
  return p;
}
function spiral(cx: number, cy: number, r: number, turns: number, a0 = 0): number[] {
  const p: number[] = [];
  const end = turns * 360;
  for (let a = 0; a <= end; a += 15)
    p.push(
      cx + ((r * a) / end) * Math.cos(rad(a + a0)),
      cy + ((r * a) / end) * Math.sin(rad(a + a0)),
    );
  return p;
}
/** a point at angle deg and distance r from (cx, cy) */
const at = (cx: number, cy: number, r: number, deg: number) => [
  cx + r * Math.cos(rad(deg)),
  cy + r * Math.sin(rad(deg)),
];
/** a line pointing away from (cx, cy), from distance r0 to r1 */
const ray = (cx: number, cy: number, r0: number, r1: number, deg: number) => [
  ...at(cx, cy, r0, deg),
  ...at(cx, cy, r1, deg),
];

// ------------------------------------------------------------------ steps

const L = (c: number, s: number, p: number[]): Step => ({ c, s, p });
const F = (c: number, x: number, y: number): Step => ({ c, x, y });
/** a solid disc (one zigzag stroke – a fill would run over everything of the colour below) */
function disc(c: number, cx: number, cy: number, r: number): Step {
  if (r < 3) return L(c, 4, [cx, cy]);
  const p: number[] = [];
  let right = false;
  for (let y = -r + 1; y <= r - 1; y += 2) {
    const w = Math.sqrt(r * r - y * y);
    p.push(cx + (right ? w : -w), cy + y, cx + (right ? -w : w), cy + y);
    right = !right;
  }
  return L(c, 2, p);
}
/** the same steps once more, mirrored at x = 96 */
const mirrored = (steps: Step[]): Step[] =>
  steps.map((st) =>
    'p' in st ? { ...st, p: st.p.map((v, i) => (i % 2 ? v : 192 - v)) } : { ...st, x: 192 - st.x },
  );
const sk = (names: string[], steps: (Step | Step[])[], opts: Partial<Sketch> = {}): Sketch => ({
  names,
  steps: steps.flat(),
  ...opts,
});

// ------------------------------------------------------------------ shared parts

/** a cloud: bumps on top, flat at the bottom */
function cloud(cx: number, cy: number, rx: number, ry: number, bumps = 4): number[] {
  const p: number[] = [];
  for (let i = 0; i <= 48; i++) {
    const u = i / 48;
    const a = rad(180 + u * 180);
    const b = 1 + 0.22 * Math.abs(Math.sin(Math.PI * bumps * u));
    p.push(cx + rx * Math.cos(a) * b, cy + ry * Math.sin(a) * b);
  }
  return poly(...p);
}
const wheel = (cx: number, cy: number, r: number): Step[] => [
  L(BLACK, 2, circle(cx, cy, r)),
  F(BLACK, cx, cy),
  disc(SILVER, cx, cy, r * 0.4),
];
/** a palm tree with its trunk at (x, y) */
const palm = (x: number, y: number, h: number): Step[] => {
  const top = [x + h * 0.25, y - h];
  return [
    L(BROWN, 4, bez(x, y, x - 4, y - h * 0.4, x, y - h * 0.7, top[0], top[1])),
    ...[
      [-34, 2, -26, 16],
      [-20, -14, -36, -6],
      [0, -18, 6, -26],
      [22, -14, 34, -4],
      [32, 4, 30, 20],
    ].map(([cx1, cy1, ex, ey]) =>
      L(
        FOREST,
        4,
        bez(
          top[0],
          top[1],
          top[0] + cx1 * 0.5,
          top[1] + cy1 - 8,
          top[0] + cx1,
          top[1] + cy1,
          top[0] + ex,
          top[1] + ey,
        ),
      ),
    ),
    disc(BROWN, top[0] - 3, top[1] + 5, 3),
    disc(BROWN, top[0] + 4, top[1] + 6, 3),
  ];
};

/** the steps turned by deg degrees and scaled by k around (cx, cy) */
function moved(steps: Step[], deg: number, k = 1, cx = 96, cy = 72): Step[] {
  const c = Math.cos(rad(deg)) * k;
  const s = Math.sin(rad(deg)) * k;
  const t = (x: number, y: number) => [
    cx + (x - cx) * c - (y - cy) * s,
    cy + (x - cx) * s + (y - cy) * c,
  ];
  return steps.map((st) => {
    if (!('p' in st)) {
      const [x, y] = t(st.x, st.y);
      return { ...st, x, y };
    }
    const p: number[] = [];
    for (let i = 0; i < st.p.length; i += 2) p.push(...t(st.p[i], st.p[i + 1]));
    return { ...st, p };
  });
}
/** a leg: down from y0 (inside a filled body) to y1 and up again, filled */
const leg = (c: number, x0: number, x1: number, y0: number, y1: number): Step[] => [
  L(BLACK, 2, [x0, y0, x0, y1, x1, y1, x1, y0]),
  F(c, (x0 + x1) / 2, y1 - 5),
];
/** a castle with two towers, a wall, a door and windows */
const castle = (c: number): Step[] =>
  moved(
    [
      L(
        BLACK,
        2,
        [
          24, 130, 24, 32, 32, 32, 32, 40, 38, 40, 38, 32, 46, 32, 46, 40, 52, 40, 52, 32, 60, 32,
          60, 64, 64, 64, 64, 56, 72, 56, 72, 64, 78, 64, 78, 56, 86, 56, 86, 64, 92, 64, 92, 56,
          100, 56, 100, 64, 106, 64, 106, 56, 114, 56, 114, 64, 120, 64, 120, 56, 128, 56, 128, 64,
          132, 64, 132, 32, 140, 32, 140, 40, 146, 40, 146, 32, 154, 32, 154, 40, 160, 40, 160, 32,
          168, 32, 168, 130, 24, 130,
        ],
      ),
      L(BLACK, 2, [84, 130, 84, 108, ...arc(96, 108, 12, 12, 180, 360), 108, 130]),
      L(BLACK, 2, rect(36, 56, 12, 16)),
      L(BLACK, 2, rect(144, 56, 12, 16)),
      F(c, 40, 100),
      F(BROWN, 96, 120),
      F(BLACK, 42, 64),
      F(BLACK, 150, 64),
      L(BLACK, 2, [42, 32, 42, 8]),
      L(BLACK, 2, poly(42, 8, 60, 14, 42, 20)),
      F(RED, 47, 14),
    ],
    0,
    0.82,
  );

// ------------------------------------------------------------------ the sketchbook

export const SKETCHES: Sketch[] = [
  // ---- sky and nature
  sk(
    ['Sonne'],
    [
      L(ORANGE, 2, circle(96, 72, 26)),
      F(YELLOW, 96, 72),
      [0, 45, 90, 135, 180, 225, 270, 315].map((a) => L(ORANGE, 4, ray(96, 72, 34, 50, a))),
    ],
  ),
  sk(
    ['Mond'],
    [
      L(ORANGE, 2, [...arc(96, 72, 40, 40, 60, 300), ...arc(126, 72, 36, 36, 254, 106)]),
      F(YELLOW, 72, 72),
      L(YELLOW, 2, star(150, 40, 8, 3)),
      L(YELLOW, 2, star(146, 104, 6, 2)),
    ],
  ),
  sk(['Stern'], [L(ORANGE, 2, star(96, 74, 52, 22)), F(YELLOW, 96, 74)]),
  sk(['Wolke'], [L(GREY, 2, cloud(96, 86, 62, 38)), F(SILVER, 96, 76)]),
  sk(
    ['Regen', 'Regenschauer'],
    [
      L(GREY, 2, cloud(96, 58, 58, 32)),
      F(SILVER, 96, 50),
      [52, 74, 96, 118, 140].flatMap((x, i) => [
        L(BLUE, 2, [x - (i % 2) * 6, 70, x - 4 - (i % 2) * 6, 80]),
        L(BLUE, 2, [x + 6, 92, x + 2, 102]),
        L(BLUE, 2, [x - 2, 114, x - 6, 124]),
      ]),
    ],
  ),
  sk(
    ['Regenbogen'],
    [
      [RED, ORANGE, YELLOW, GREEN, BLUE, PURPLE].map((c, i) =>
        L(c, 8, arc(96, 124, 74 - i * 8, 74 - i * 8, 180, 360)),
      ),
    ],
  ),
  sk(
    ['Blitz', 'Gewitter'],
    [
      L(ORANGE, 2, poly(110, 20, 74, 80, 96, 80, 82, 124, 124, 58, 100, 58, 118, 20)),
      F(YELLOW, 100, 45),
    ],
  ),
  sk(
    ['Schneeflocke'],
    [
      [0, 60, 120, 180, 240, 300].flatMap((a) => [
        L(BLUE, 2, ray(96, 72, 0, 50, a - 90)),
        L(BLUE, 2, [
          ...at(96, 72, 44, a - 70),
          ...at(96, 72, 30, a - 90),
          ...at(96, 72, 44, a - 110),
        ]),
        L(BLUE, 2, [
          ...at(96, 72, 24, a - 65),
          ...at(96, 72, 14, a - 90),
          ...at(96, 72, 24, a - 115),
        ]),
      ]),
    ],
  ),
  sk(
    ['Berg'],
    [
      L(BLACK, 2, poly(24, 124, 84, 32, 144, 124)),
      L(BLACK, 2, [121, 89, 140, 64, 184, 124, 144, 124]),
      L(BLACK, 2, [67, 58, 76, 66, 84, 58, 92, 66, 101, 58]),
      L(BLACK, 2, [132, 74, 136, 79, 140, 74, 144, 79, 147, 74]),
      F(GREY, 84, 100),
      F(SILVER, 156, 104),
      L(GREEN, 4, [8, 126, 188, 126]),
    ],
  ),
  sk(
    ['Baum'],
    [
      L(FOREST, 2, circle(96, 56, 38)),
      F(GREEN, 96, 50),
      L(BROWN, 2, [86, 90, 86, 130, 106, 130, 106, 90]),
      F(BROWN, 96, 112),
      L(FOREST, 2, arc(80, 50, 10, 8, 200, 340)),
      L(FOREST, 2, arc(108, 64, 10, 8, 200, 340)),
    ],
  ),
  sk(
    ['Tannenbaum', 'Weihnachtsbaum'],
    [
      L(
        FOREST,
        2,
        poly(
          96,
          18,
          124,
          50,
          112,
          50,
          136,
          82,
          120,
          82,
          148,
          114,
          44,
          114,
          72,
          82,
          56,
          82,
          80,
          50,
          68,
          50,
        ),
      ),
      F(FOREST, 96, 70),
      L(BROWN, 2, [88, 114, 88, 132, 104, 132, 104, 114]),
      F(BROWN, 96, 123),
      disc(RED, 84, 98, 4),
      disc(YELLOW, 108, 72, 4),
      disc(BLUE, 92, 54, 3),
      disc(RED, 118, 104, 4),
      L(ORANGE, 2, star(96, 12, 10, 4)),
      F(YELLOW, 96, 12),
    ],
  ),
  sk(
    ['Blume', 'Blumen gießen'],
    [
      [0, 60, 120, 180, 240, 300].flatMap((a) => {
        const [x, y] = at(96, 50, 24, a - 90);
        return [L(X, 2, arc(x, y, 12, 8, 0, 360, a - 90)), F(X, x, y)];
      }),
      L(ORANGE, 2, circle(96, 50, 9)),
      F(YELLOW, 96, 50),
      L(FOREST, 4, [96, 88, 96, 134]),
      L(FOREST, 2, arc(110, 112, 13, 6, 0, 360, -30)),
      F(GREEN, 110, 112),
    ],
    { colors: [RED, PINK, PURPLE, BLUE, ORANGE] },
  ),
  sk(
    ['Sonnenblume'],
    [
      [0, 36, 72, 108, 144, 180, 216, 252, 288, 324].flatMap((a) => {
        const [x, y] = at(96, 48, 28, a);
        return [L(ORANGE, 2, arc(x, y, 13, 7, 0, 360, a)), F(YELLOW, x, y)];
      }),
      L(BROWN, 2, circle(96, 48, 15)),
      F(BROWN, 96, 48),
      [
        [-6, -6],
        [6, -6],
        [0, 0],
        [-6, 6],
        [6, 6],
      ].map(([x, y]) => disc(ORANGE, 96 + x, 48 + y, 2)),
      L(FOREST, 4, [96, 90, 96, 138]),
      L(FOREST, 2, arc(78, 114, 14, 6, 0, 360, 25)),
      F(GREEN, 78, 114),
      L(FOREST, 2, arc(114, 108, 14, 6, 0, 360, -25)),
      F(GREEN, 114, 108),
    ],
  ),
  sk(
    ['Pilz', 'Fliegenpilz'],
    [
      L(RED, 2, poly(...arc(96, 70, 50, 42, 180, 360))),
      F(RED, 96, 50),
      disc(WHITE, 74, 54, 6),
      disc(WHITE, 104, 40, 6),
      disc(WHITE, 124, 60, 5),
      disc(WHITE, 92, 62, 4),
      L(BROWN, 2, [80, 70, 78, 122, 114, 122, 112, 70]),
      F(SAND, 96, 96),
    ],
  ),
  sk(['Herz', 'Liebeskummer'], [L(RED, 2, heart(96, 70, 3.3)), F(RED, 96, 70)]),
  sk(
    ['Blatt'],
    (() => {
      const veins = [0.3, 0.5, 0.7].flatMap((t) => {
        const x = 48 + 96 * t;
        const y = 92 - 45 * t;
        return [L(FOREST, 1, [x, y, x + 2, y - 16]), L(FOREST, 1, [x, y, x + 14, y + 8])];
      });
      return [
        L(FOREST, 2, arc(96, 70, 56, 26, 0, 360, -25)),
        F(GREEN, 96, 70),
        L(FOREST, 2, [48, 92, 144, 47]),
        ...veins,
        L(BROWN, 4, [45, 94, 28, 108]),
      ];
    })(),
  ),
  sk(
    ['Insel'],
    [
      L(BROWN, 2, poly(...arc(96, 118, 60, 22, 180, 360))),
      F(YELLOW, 96, 110),
      palm(90, 104, 70),
      L(BLUE, 2, wave(8, 184, 122, 3, 22)),
      L(BLUE, 2, wave(24, 168, 132, 3, 22)),
    ],
  ),
  sk(['Palme'], [palm(92, 130, 100), L(BROWN, 4, [56, 132, 136, 132])]),
  sk(
    ['Kaktus'],
    [
      L(FOREST, 2, [
        84,
        124,
        84,
        92,
        60,
        92,
        60,
        56,
        ...arc(66, 56, 6, 6, 180, 360),
        72,
        80,
        84,
        80,
        84,
        34,
        ...arc(96, 34, 12, 12, 180, 360),
        108,
        66,
        120,
        66,
        120,
        46,
        ...arc(126, 46, 6, 6, 180, 360),
        132,
        78,
        108,
        78,
        108,
        124,
        84,
        124,
      ]),
      F(GREEN, 96, 100),
      [
        [88, 50],
        [102, 64],
        [90, 96],
        [104, 110],
        [64, 70],
        [128, 60],
      ].map(([x, y]) => L(BLACK, 1, [x - 2, y, x + 2, y])),
      L(BROWN, 2, poly(72, 124, 120, 124, 114, 142, 78, 142)),
      F(ORANGE, 96, 133),
      disc(PINK, 96, 20, 4),
    ],
  ),
  sk(
    ['Kürbis'],
    [
      L(BROWN, 2, arc(96, 82, 58, 44)),
      F(ORANGE, 96, 82),
      L(BROWN, 2, arc(96, 82, 30, 44, -90, 90)),
      L(BROWN, 2, arc(96, 82, 30, 44, 90, 270)),
      L(BROWN, 2, arc(96, 82, 10, 44, -90, 90)),
      L(BROWN, 2, arc(96, 82, 10, 44, 90, 270)),
      L(BROWN, 2, rect(90, 28, 12, 12)),
      F(FOREST, 96, 32),
      L(FOREST, 2, arc(118, 32, 10, 5, 0, 360, -20)),
      F(GREEN, 118, 32),
    ],
  ),

  // ---- food
  sk(
    ['Apfel'],
    [
      L(RED, 2, poly(...arc(96, 80, 36, 36, -80, 260), 96, 50)),
      F(RED, 96, 80),
      L(BROWN, 4, [96, 50, 100, 30]),
      L(FOREST, 2, arc(113, 34, 10, 5, 0, 360, -25)),
      F(GREEN, 113, 34),
      L(WHITE, 2, arc(96, 80, 26, 26, 200, 240)),
    ],
  ),
  sk(
    ['Banane'],
    [
      L(BROWN, 2, [
        ...bez(36, 56, 56, 112, 136, 112, 156, 56),
        ...bez(156, 56, 130, 86, 62, 86, 36, 56),
      ]),
      F(YELLOW, 96, 90),
      L(BROWN, 4, [156, 56, 162, 48]),
      disc(BROWN, 36, 56, 2),
    ],
  ),
  sk(
    ['Kirsche'],
    [
      L(RED, 2, circle(70, 104, 16)),
      F(RED, 70, 104),
      L(RED, 2, circle(118, 100, 16)),
      F(RED, 118, 100),
      L(FOREST, 2, bez(72, 88, 74, 60, 90, 40, 100, 30)),
      L(FOREST, 2, bez(116, 84, 116, 60, 108, 40, 100, 30)),
      L(FOREST, 2, arc(116, 30, 12, 6, 0, 360, -20)),
      F(GREEN, 116, 30),
      disc(WHITE, 64, 98, 2),
      disc(WHITE, 112, 94, 2),
    ],
  ),
  sk(
    ['Erdbeere'],
    [
      L(RED, 2, [
        ...arc(96, 50, 40, 8, 180, 360),
        ...bez(136, 50, 136, 100, 116, 128, 96, 130),
        ...bez(96, 130, 76, 128, 56, 100, 56, 50),
      ]),
      F(RED, 96, 90),
      L(FOREST, 2, poly(66, 46, 78, 32, 88, 42, 96, 26, 104, 42, 114, 32, 126, 46, 96, 50)),
      F(GREEN, 96, 38),
      [
        [78, 62],
        [98, 60],
        [118, 64],
        [72, 80],
        [90, 78],
        [110, 82],
        [80, 98],
        [100, 98],
        [92, 114],
        [118, 96],
      ].map(([x, y]) => L(YELLOW, 2, [x, y])),
    ],
  ),
  sk(
    ['Karotte', 'Möhre'],
    [
      L(BROWN, 2, poly(...arc(96, 46, 20, 6, 180, 360), 96, 134)),
      F(ORANGE, 96, 70),
      L(BROWN, 1, [84, 66, 92, 68]),
      L(BROWN, 1, [100, 84, 107, 82]),
      L(BROWN, 1, [89, 102, 95, 104]),
      L(FOREST, 4, [92, 40, 80, 14]),
      L(FOREST, 4, [96, 40, 96, 10]),
      L(FOREST, 4, [100, 40, 112, 14]),
    ],
  ),
  sk(
    ['Birne'],
    [
      L(FOREST, 2, [
        ...bez(96, 34, 112, 34, 112, 58, 116, 66),
        ...bez(116, 66, 134, 80, 134, 124, 96, 124),
        ...bez(96, 124, 58, 124, 58, 80, 76, 66),
        ...bez(76, 66, 80, 58, 80, 34, 96, 34),
      ]),
      F(GREEN, 96, 96),
      L(BROWN, 4, [96, 34, 100, 20]),
      L(FOREST, 2, arc(111, 24, 9, 4, 0, 360, -20)),
      F(GREEN, 111, 24),
      L(WHITE, 2, arc(96, 98, 18, 18, 200, 240)),
    ],
  ),
  sk(
    ['Tomate'],
    [
      L(RED, 2, arc(96, 78, 44, 38)),
      L(FOREST, 2, star(96, 42, 18, 6)),
      F(GREEN, 96, 44),
      F(RED, 96, 84),
      L(FOREST, 4, [96, 28, 98, 20]),
      L(WHITE, 2, arc(96, 78, 32, 26, 200, 240)),
    ],
  ),
  sk(
    ['Zitrone'],
    [
      L(ORANGE, 2, [
        ...bez(36, 72, 40, 36, 152, 36, 156, 72),
        ...bez(156, 72, 152, 108, 40, 108, 36, 72),
      ]),
      F(YELLOW, 96, 72),
      L(ORANGE, 4, [156, 72, 164, 70]),
      L(ORANGE, 4, [36, 72, 28, 74]),
      L(WHITE, 2, [70, 56, 100, 52]),
    ],
  ),
  sk(
    ['Ananas'],
    (() => {
      const hatch: Step[] = [];
      for (let k = -60; k <= 60; k += 15)
        for (const d of [1, -1]) {
          const pts: number[] = [];
          for (let t = -50; t <= 50; t += 1) {
            const x = 96 + t;
            const y = 92 + k + d * t;
            if ((t / 30) ** 2 + ((y - 92) / 40) ** 2 < 0.8) pts.push(x, y);
          }
          if (pts.length >= 4) hatch.push(L(ORANGE, 1, [pts[0], pts[1], pts.at(-2)!, pts.at(-1)!]));
        }
      return [
        L(ORANGE, 2, arc(96, 92, 30, 40)),
        F(YELLOW, 96, 92),
        ...hatch,
        L(
          FOREST,
          2,
          poly(80, 56, 74, 34, 86, 44, 90, 20, 96, 38, 102, 20, 106, 44, 118, 34, 112, 56),
        ),
        F(GREEN, 96, 48),
      ];
    })(),
  ),
  sk(
    ['Weintrauben'],
    [
      [
        [66, 48],
        [88, 48],
        [110, 48],
        [132, 48],
        [77, 68],
        [99, 68],
        [121, 68],
        [88, 88],
        [110, 88],
        [99, 108],
      ].flatMap(([x, y]) => [
        L(NAVY, 2, circle(x, y, 11)),
        F(PURPLE, x, y),
        disc(PINK, x - 4, y - 4, 2),
      ]),
      L(BROWN, 4, [99, 37, 104, 20]),
      L(FOREST, 2, arc(120, 24, 12, 7, 0, 360, -15)),
      F(GREEN, 120, 24),
    ],
  ),
  sk(
    ['Wassermelone'],
    [
      L(FOREST, 2, poly(...arc(96, 50, 60, 60, 0, 180))),
      L(FOREST, 2, arc(96, 50, 52, 52, 0, 180)),
      F(RED, 96, 70),
      F(GREEN, 96, 106),
      [
        [76, 62],
        [96, 66],
        [116, 62],
        [86, 80],
        [106, 80],
        [96, 92],
      ].map(([x, y]) => disc(BLACK, x, y, 2)),
    ],
  ),
  sk(
    ['Pizza', 'Pizza bestellen'],
    [
      L(BROWN, 2, circle(96, 72, 54)),
      L(BROWN, 2, circle(96, 72, 46)),
      F(ORANGE, 96, 22),
      F(YELLOW, 96, 72),
      [
        [78, 52],
        [114, 50],
        [68, 84],
        [122, 88],
        [96, 106],
        [100, 64],
        [78, 102],
        [116, 70],
      ].map(([x, y]) => disc(RED, x, y, 5)),
      [
        [88, 40],
        [128, 72],
        [62, 66],
        [104, 92],
      ].map(([x, y]) => disc(GREEN, x, y, 2)),
      [30, 90, 150].map((a) => L(BROWN, 1, [...at(96, 72, 46, a), ...at(96, 72, 46, a + 180)])),
    ],
  ),
  sk(
    ['Eis'],
    [
      L(X, 2, circle(96, 56, 24)),
      F(X, 96, 56),
      L(BROWN, 2, circle(96, 30, 18)),
      F(BROWN, 96, 24),
      L(BROWN, 2, poly(72, 70, 120, 70, 96, 134)),
      F(SAND, 96, 96),
      [
        [0.1, 0.55],
        [0.45, 0.85],
      ].flatMap(([a, b]) => [
        L(BROWN, 1, [72 + 24 * a, 70 + 64 * a, 120 - 24 * b, 70 + 64 * b]),
        L(BROWN, 1, [120 - 24 * a, 70 + 64 * a, 72 + 24 * b, 70 + 64 * b]),
      ]),
      disc(RED, 96, 10, 5),
    ],
    { colors: [PINK, GREEN, YELLOW] },
  ),
  sk(
    ['Lolli', 'Lutscher'],
    [
      L(GREY, 4, [96, 84, 96, 138]),
      L(PURPLE, 2, circle(96, 52, 32)),
      F(PINK, 96, 52),
      L(RED, 4, spiral(96, 52, 28, 3)),
    ],
  ),
  sk(
    ['Donut'],
    [
      L(BROWN, 2, circle(96, 72, 46)),
      L(BROWN, 2, circle(96, 72, 14)),
      L(
        PURPLE,
        2,
        (() => {
          const p: number[] = [];
          for (let a = 0; a <= 360; a += 6) p.push(...at(96, 72, 36 + 3 * Math.sin(rad(a * 8)), a));
          return p;
        })(),
      ),
      F(X, 96, 47),
      F(SAND, 96, 32),
      [
        [20, YELLOW],
        [70, BLUE],
        [115, GREEN],
        [160, YELLOW],
        [205, BLUE],
        [250, WHITE],
        [295, GREEN],
        [340, WHITE],
      ].map(([a, c]) => L(c, 2, [...at(96, 72, 24, a), ...at(96, 72, 29, a + 8)])),
    ],
    { colors: [PINK, BROWN] },
  ),
  sk(
    ['Ei'],
    [
      L(
        BROWN,
        2,
        (() => {
          const p: number[] = [];
          for (let a = 0; a <= 360; a += 8) {
            const s = Math.sin(rad(a));
            p.push(96 + 32 * Math.cos(rad(a)) * (1 + 0.12 * s), 72 + 42 * s);
          }
          return p;
        })(),
      ),
      F(SAND, 96, 72),
      L(WHITE, 2, arc(96, 72, 22, 30, 200, 240)),
    ],
  ),
  sk(
    ['Spiegelei'],
    [
      L(
        GREY,
        2,
        (() => {
          const p: number[] = [];
          for (let a = 0; a <= 360; a += 6)
            p.push(...at(96, 72, 50 + 5 * Math.sin(rad(a * 5)) + 3 * Math.sin(rad(a * 3 + 60)), a));
          return p;
        })(),
      ),
      L(ORANGE, 2, circle(90, 68, 16)),
      F(YELLOW, 90, 68),
      L(WHITE, 2, arc(90, 68, 10, 10, 200, 250)),
    ],
  ),
  sk(
    ['Brot'],
    [
      L(BROWN, 2, poly(...arc(96, 84, 56, 40, 180, 360), 152, 104, 148, 110, 44, 110, 40, 104)),
      F(ORANGE, 96, 84),
      L(BROWN, 2, [70, 58, 82, 72]),
      L(BROWN, 2, [92, 52, 104, 66]),
      L(BROWN, 2, [114, 58, 126, 72]),
    ],
  ),
  sk(
    ['Burger'],
    [
      L(BROWN, 2, poly(...arc(96, 64, 54, 32, 180, 360))),
      F(ORANGE, 96, 50),
      [
        [78, 44],
        [96, 40],
        [112, 48],
        [88, 56],
        [124, 56],
        [70, 56],
      ].map(([x, y]) => L(SAND, 2, [x, y, x + 3, y])),
      L(GREEN, 4, wave(40, 152, 70, 3, 12)),
      L(YELLOW, 4, [44, 77, 148, 77]),
      L(BROWN, 2, rect(44, 80, 104, 14)),
      F(BROWN, 96, 87),
      L(BROWN, 2, poly(42, 98, 150, 98, 146, 112, 46, 112)),
      F(ORANGE, 96, 105),
    ],
  ),
  sk(
    ['Kuchen', 'Torte', 'Geburtstagskuchen', 'Geburtstag'],
    [
      L(BROWN, 2, rect(48, 72, 96, 48)),
      L(
        PINK,
        2,
        [
          48, 84, 58, 84, 62, 92, 66, 84, 80, 84, 84, 94, 88, 84, 104, 84, 108, 90, 112, 84, 126,
          84, 130, 94, 134, 84, 144, 84,
        ],
      ),
      F(PINK, 96, 78),
      F(BROWN, 96, 104),
      L(SILVER, 4, [36, 122, 156, 122]),
      L(BLUE, 4, [68, 52, 68, 70]),
      L(YELLOW, 4, [96, 52, 96, 70]),
      L(GREEN, 4, [124, 52, 124, 70]),
      [68, 96, 124].map((x) => disc(ORANGE, x, 46, 3)),
    ],
  ),
  sk(
    ['Tasse', 'Kaffee', 'Tee'],
    [
      L(BLACK, 2, poly(58, 48, 64, 118, 120, 118, 126, 48)),
      F(X, 92, 88),
      L(X, 4, bez(123, 64, 148, 60, 148, 104, 120, 104)),
      L(BLACK, 2, arc(92, 122, 48, 7)),
      F(SILVER, 50, 122),
      [76, 92, 108].map((x) => L(GREY, 2, wavy(x, 14, 40, 3, 14))),
    ],
    { colors: [RED, BLUE, GREEN, YELLOW, PURPLE] },
  ),

  // ---- home and things
  sk(
    ['Haus'],
    [
      L(BLACK, 2, poly(44, 64, 96, 22, 148, 64)),
      L(BLACK, 2, [52, 64, 52, 128, 140, 128, 140, 64]),
      L(BLACK, 2, rect(84, 96, 24, 32)),
      L(BLACK, 2, rect(60, 76, 18, 16)),
      L(BLACK, 2, rect(114, 76, 18, 16)),
      L(BLACK, 2, [69, 76, 69, 92]),
      L(BLACK, 2, [60, 84, 78, 84]),
      L(BLACK, 2, [123, 76, 123, 92]),
      L(BLACK, 2, [114, 84, 132, 84]),
      L(BLACK, 2, [116, 38, 116, 24, 128, 24, 128, 48]),
      F(RED, 96, 50),
      F(RED, 122, 32),
      F(X, 70, 115),
      F(BROWN, 96, 112),
      [
        [64, 80],
        [73, 80],
        [64, 88],
        [73, 88],
        [118, 80],
        [127, 80],
        [118, 88],
        [127, 88],
      ].map(([x, y]) => F(CYAN, x, y)),
      disc(YELLOW, 102, 112, 2),
    ],
    { colors: [YELLOW, SAND, ORANGE, CYAN] },
  ),
  sk(
    ['Tür'],
    [
      L(BLACK, 2, rect(60, 12, 72, 124)),
      L(BLACK, 2, rect(70, 24, 42, 40)),
      L(BLACK, 2, rect(70, 76, 42, 48)),
      F(BROWN, 65, 70),
      F(ORANGE, 91, 44),
      F(ORANGE, 91, 100),
      disc(YELLOW, 124, 74, 4),
    ],
  ),
  sk(
    ['Fenster'],
    [
      L(BROWN, 4, rect(44, 20, 104, 100)),
      L(BROWN, 4, [96, 20, 96, 120]),
      L(BROWN, 4, [44, 70, 148, 70]),
      [
        [70, 45],
        [122, 45],
        [70, 95],
        [122, 95],
      ].map(([x, y]) => F(CYAN, x, y)),
      [
        [56, 52, 66, 40],
        [108, 52, 118, 40],
        [56, 102, 66, 90],
        [108, 102, 118, 90],
      ].map((p) => L(WHITE, 2, p)),
      L(BROWN, 8, [36, 124, 156, 124]),
    ],
  ),
  sk(
    ['Tisch'],
    [
      L(BLACK, 2, rect(28, 56, 136, 14)),
      F(BROWN, 96, 63),
      L(BROWN, 4, [60, 70, 60, 116]),
      L(BROWN, 4, [132, 70, 132, 116]),
      L(BROWN, 8, [40, 72, 40, 130]),
      L(BROWN, 8, [152, 72, 152, 130]),
    ],
  ),
  sk(
    ['Stuhl'],
    [
      L(BROWN, 4, [60, 76, 60, 20]),
      L(BROWN, 4, [132, 76, 132, 20]),
      L(BROWN, 4, [60, 28, 132, 28]),
      L(BROWN, 4, [60, 46, 132, 46]),
      L(BLACK, 2, rect(54, 76, 84, 12)),
      F(ORANGE, 96, 82),
      L(BROWN, 4, [60, 90, 60, 134]),
      L(BROWN, 4, [132, 90, 132, 134]),
    ],
  ),
  sk(
    ['Bett'],
    [
      L(BLACK, 2, rect(26, 36, 10, 92)),
      F(BROWN, 31, 80),
      L(BLACK, 2, rect(158, 66, 10, 62)),
      F(BROWN, 163, 96),
      L(BLACK, 2, rect(36, 84, 44, 16)),
      L(BLACK, 2, rect(80, 72, 78, 28)),
      F(X, 118, 86),
      L(BLACK, 2, arc(54, 76, 15, 8)),
      L(BROWN, 4, [36, 100, 158, 100]),
      L(BROWN, 4, [40, 102, 40, 128]),
      L(BROWN, 4, [152, 102, 152, 128]),
    ],
    { colors: [BLUE, RED, GREEN, PURPLE, PINK] },
  ),
  sk(
    ['Leiter'],
    [
      L(BROWN, 4, [70, 8, 70, 136]),
      L(BROWN, 4, [122, 8, 122, 136]),
      [24, 48, 72, 96, 120].map((y) => L(BROWN, 4, [70, y, 122, y])),
    ],
  ),
  sk(
    ['Uhr'],
    [
      L(BLACK, 2, circle(96, 72, 48)),
      L(BLACK, 2, circle(96, 72, 42)),
      F(X, 96, 27),
      [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((a) =>
        L(BLACK, a % 90 ? 1 : 2, ray(96, 72, a % 90 ? 35 : 32, 39, a)),
      ),
      L(BLACK, 4, [96, 72, 96, 44]),
      L(BLACK, 2, [96, 72, 120, 82]),
      disc(RED, 96, 72, 3),
    ],
    { colors: [RED, BLUE, GREEN, ORANGE] },
  ),
  sk(
    ['Wecker'],
    [
      L(BLACK, 2, poly(...arc(62, 38, 16, 14, 180, 360))),
      F(X, 62, 32),
      L(BLACK, 2, poly(...arc(130, 38, 16, 14, 180, 360))),
      F(X, 130, 32),
      L(BLACK, 2, circle(96, 78, 42)),
      L(BLACK, 2, circle(96, 78, 35)),
      F(X, 96, 39),
      [0, 90, 180, 270].map((a) => L(BLACK, 2, ray(96, 78, 26, 32, a))),
      L(BLACK, 4, [96, 78, 96, 54]),
      L(BLACK, 2, [96, 78, 114, 86]),
      L(BLACK, 4, [70, 112, 60, 126]),
      L(BLACK, 4, [122, 112, 132, 126]),
      L(BLACK, 4, [88, 30, 104, 30]),
    ],
    { colors: [RED, BLUE, GREEN, ORANGE] },
  ),
  sk(
    ['Sanduhr'],
    [
      L(GREY, 2, poly(64, 20, 128, 20, 100, 72, 128, 124, 64, 124, 92, 72)),
      L(GREY, 2, [92, 72, 100, 72]),
      L(ORANGE, 1, [77, 44, 115, 44]),
      L(ORANGE, 1, [73, 108, 84, 100, 96, 96, 108, 100, 119, 108]),
      F(YELLOW, 96, 58),
      F(YELLOW, 96, 116),
      L(YELLOW, 2, [96, 74, 96, 96]),
      L(BROWN, 8, [52, 16, 140, 16]),
      L(BROWN, 8, [52, 128, 140, 128]),
      L(BROWN, 4, [56, 16, 56, 128]),
      L(BROWN, 4, [136, 16, 136, 128]),
    ],
  ),
  sk(
    ['Kerze', 'Kerzen auspusten'],
    [
      L(BLACK, 2, rect(80, 50, 32, 72)),
      F(X, 96, 90),
      L(BLACK, 2, [96, 50, 96, 42]),
      L(ORANGE, 2, [
        ...bez(96, 10, 108, 24, 108, 38, 96, 42),
        ...bez(96, 42, 84, 38, 84, 24, 96, 10),
      ]),
      F(YELLOW, 96, 32),
      L(GREY, 2, arc(96, 126, 40, 7)),
      F(SILVER, 62, 126),
    ],
    { colors: [RED, BLUE, PURPLE, PINK, GREEN] },
  ),
  sk(
    ['Glühbirne', 'Lampe'],
    [
      L(BLACK, 2, poly(...arc(96, 52, 32, 32, 120, 420), 108, 98, 84, 98)),
      F(YELLOW, 96, 52),
      L(ORANGE, 1, [88, 82, 92, 64, 96, 72, 100, 64, 104, 82]),
      L(BLACK, 2, rect(84, 98, 24, 16)),
      F(GREY, 96, 106),
      L(BLACK, 1, [84, 103, 108, 103]),
      L(BLACK, 1, [84, 108, 108, 108]),
      L(BLACK, 4, [92, 117, 100, 117]),
      [-150, -120, -90, -60, -30, 0, 180].map((a) => L(ORANGE, 2, ray(96, 52, 40, 50, a))),
    ],
  ),
  sk(
    ['Schlüssel', 'Schlüsselbund'],
    [
      L(BROWN, 2, circle(54, 72, 22)),
      L(BROWN, 2, circle(54, 72, 8)),
      F(YELLOW, 54, 57),
      L(
        BROWN,
        2,
        [
          75, 66, 156, 66, 156, 78, 150, 78, 150, 92, 142, 92, 142, 78, 134, 78, 134, 88, 126, 88,
          126, 78, 75, 78,
        ],
      ),
      F(YELLOW, 110, 72),
    ],
  ),
  sk(
    ['Buch', 'Lesen'],
    [
      L(X, 4, [36, 34, 36, 114, 96, 124, 156, 114, 156, 34]),
      L(BLACK, 2, poly(96, 40, 40, 30, 40, 110, 96, 120)),
      L(BLACK, 2, poly(96, 40, 152, 30, 152, 110, 96, 120)),
      [0, 1, 2, 3, 4].flatMap((i) => [
        L(GREY, 1, [48, 44 + 12 * i, 88, 51 + 12 * i]),
        L(GREY, 1, [104, 51 + 12 * i, 144, 44 + 12 * i]),
      ]),
    ],
    { colors: [RED, BLUE, GREEN, PURPLE] },
  ),
  sk(
    ['Briefumschlag'],
    [
      L(BLACK, 2, rect(36, 36, 120, 76)),
      L(BLACK, 2, [36, 36, 96, 82, 156, 36]),
      F(SAND, 96, 50),
      L(RED, 2, rect(132, 88, 16, 18)),
      F(PINK, 140, 97),
      disc(RED, 96, 82, 5),
    ],
  ),
  sk(
    ['Geschenk', 'Geschenk auspacken'],
    [
      L(BLACK, 2, rect(44, 50, 104, 14)),
      L(BLACK, 2, [50, 64, 50, 124, 142, 124, 142, 64]),
      L(BLACK, 2, [90, 50, 90, 124]),
      L(BLACK, 2, [102, 50, 102, 124]),
      F(X, 70, 94),
      F(X, 122, 94),
      F(X, 66, 57),
      F(X, 126, 57),
      F(YELLOW, 96, 57),
      F(YELLOW, 96, 94),
      L(ORANGE, 2, arc(84, 40, 12, 7, 0, 360, 20)),
      F(YELLOW, 84, 40),
      L(ORANGE, 2, arc(108, 40, 12, 7, 0, 360, -20)),
      F(YELLOW, 108, 40),
    ],
    { colors: [RED, BLUE, GREEN, PURPLE, PINK] },
  ),
  sk(
    ['Krone', 'König'],
    [
      L(ORANGE, 2, poly(44, 110, 44, 50, 70, 80, 96, 40, 122, 80, 148, 50, 148, 110)),
      F(YELLOW, 96, 95),
      disc(RED, 70, 96, 5),
      disc(BLUE, 96, 94, 6),
      disc(GREEN, 122, 96, 5),
      disc(RED, 44, 46, 4),
      disc(RED, 96, 36, 4),
      disc(RED, 148, 46, 4),
    ],
  ),
  sk(
    ['Luftballon', 'Ballon'],
    [
      L(X, 2, arc(96, 54, 32, 38)),
      F(X, 96, 54),
      L(X, 2, poly(91, 98, 101, 98, 96, 91)),
      L(BLACK, 1, [96, 98, 100, 108, 92, 118, 100, 128, 94, 140]),
      L(WHITE, 2, arc(96, 54, 22, 28, 200, 240)),
    ],
    { colors: [RED, BLUE, PINK, GREEN, PURPLE, YELLOW] },
  ),
  sk(
    ['Ball', 'Wasserball'],
    [
      L(BLACK, 2, circle(96, 72, 46)),
      L(BLACK, 2, arc(96, 72, 16, 46, -90, 90)),
      L(BLACK, 2, arc(96, 72, 16, 46, 90, 270)),
      F(RED, 64, 72),
      F(YELLOW, 96, 72),
      F(BLUE, 128, 72),
    ],
  ),
  sk(
    ['Fußball'],
    [
      L(BLACK, 2, circle(96, 72, 46)),
      L(BLACK, 2, star(96, 72, 15, 15 * Math.cos(rad(36)))),
      F(BLACK, 96, 72),
      [-90, -18, 54, 126, 198].map((a) => L(BLACK, 2, ray(96, 72, 15, 46, a))),
      [-54, 18, 90, 162, 234].flatMap((a) => [
        L(BLACK, 2, [
          ...at(96, 72, 46, a - 14),
          ...at(96, 72, 36, a - 8),
          ...at(96, 72, 36, a + 8),
          ...at(96, 72, 46, a + 14),
        ]),
        F(BLACK, ...(at(96, 72, 42, a) as [number, number])),
      ]),
    ],
  ),
  sk(
    ['Würfel', 'Würfeln'],
    [
      L(BLACK, 2, rect(50, 40, 84, 84)),
      L(BLACK, 2, [50, 40, 70, 22, 154, 22, 134, 40]),
      L(BLACK, 2, [134, 124, 154, 106, 154, 22]),
      F(SILVER, 144, 72),
      [
        [68, 58],
        [116, 58],
        [92, 82],
        [68, 106],
        [116, 106],
      ].map(([x, y]) => disc(BLACK, x, y, 6)),
    ],
  ),
  sk(
    ['Hantel', 'Gewichtheben'],
    [
      L(GREY, 4, [52, 72, 140, 72]),
      L(BLACK, 2, rect(30, 44, 22, 56)),
      F(GREY, 41, 72),
      L(BLACK, 2, rect(140, 44, 22, 56)),
      F(GREY, 151, 72),
      L(BLACK, 2, rect(20, 54, 10, 36)),
      F(SILVER, 25, 72),
      L(BLACK, 2, rect(162, 54, 10, 36)),
      F(SILVER, 167, 72),
    ],
  ),
  sk(
    ['Brille', 'Brillenschlange'],
    [
      L(BLACK, 4, circle(66, 72, 20)),
      L(BLACK, 4, circle(126, 72, 20)),
      L(BLACK, 4, arc(96, 74, 10, 8, 200, 340)),
      L(BLACK, 4, [46, 66, 24, 58]),
      L(BLACK, 4, [146, 66, 168, 58]),
      L(SILVER, 2, [58, 66, 64, 60]),
      L(SILVER, 2, [118, 66, 124, 60]),
    ],
  ),
  sk(
    ['Sonnenbrille'],
    [
      L(BLACK, 4, circle(66, 72, 20)),
      L(BLACK, 4, circle(126, 72, 20)),
      F(BLACK, 66, 72),
      F(BLACK, 126, 72),
      L(BLACK, 4, arc(96, 74, 10, 8, 200, 340)),
      L(BLACK, 4, [46, 66, 24, 58]),
      L(BLACK, 4, [146, 66, 168, 58]),
      L(WHITE, 2, [56, 66, 62, 60]),
      L(WHITE, 2, [116, 66, 122, 60]),
    ],
  ),
  sk(
    ['Regenschirm'],
    [
      L(BLACK, 2, [
        ...arc(96, 64, 56, 48, 180, 360),
        ...[138, 110, 82, 54].flatMap((c) => arc(c, 64, 14, 8, 0, -180)),
      ]),
      F(X, 96, 40),
      L(BLACK, 1, [96, 16, 68, 64]),
      L(BLACK, 1, [96, 16, 96, 64]),
      L(BLACK, 1, [96, 16, 124, 64]),
      L(BLACK, 4, [96, 64, 96, 118, ...arc(106, 118, 10, 10, 180, 0)]),
      L(BLACK, 4, [96, 16, 96, 8]),
    ],
    { colors: [RED, BLUE, PURPLE, GREEN, YELLOW] },
  ),
  sk(
    ['Lupe'],
    [
      L(BLACK, 4, circle(80, 58, 34)),
      F(CYAN, 80, 58),
      L(WHITE, 2, arc(80, 58, 24, 24, 200, 250)),
      L(BROWN, 8, [106, 84, 146, 124]),
    ],
  ),
  sk(
    ['Bleistift', 'Stift'],
    [
      L(BLACK, 2, rect(36, 60, 100, 24)),
      F(YELLOW, 86, 72),
      L(ORANGE, 1, [36, 68, 136, 68]),
      L(ORANGE, 1, [36, 76, 136, 76]),
      L(BLACK, 2, [136, 60, 166, 72, 136, 84]),
      F(SAND, 146, 72),
      L(BLACK, 4, [160, 72, 165, 72]),
      L(BLACK, 2, rect(26, 60, 10, 24)),
      F(SILVER, 31, 72),
      L(BLACK, 2, [26, 60, 14, 60, 14, 84, 26, 84]),
      F(PINK, 20, 72),
    ],
  ),
  sk(
    ['Zauberstab', 'Zaubern'],
    [
      L(BLACK, 4, [48, 128, 104, 68]),
      L(ORANGE, 2, star(116, 52, 22, 9)),
      F(YELLOW, 116, 52),
      [
        [150, 30],
        [148, 86],
        [74, 40],
      ].flatMap(([x, y]) => [
        L(YELLOW, 2, [x - 5, y, x + 5, y]),
        L(YELLOW, 2, [x, y - 5, x, y + 5]),
      ]),
    ],
  ),
  sk(
    ['Trommel'],
    [
      L(BLACK, 2, arc(96, 48, 52, 14)),
      L(BLACK, 2, [44, 48, 44, 108]),
      L(BLACK, 2, [148, 48, 148, 108]),
      L(BLACK, 2, arc(96, 108, 52, 14, 0, 180)),
      F(RED, 96, 90),
      L(YELLOW, 2, [48, 68, 62, 112, 78, 70, 96, 114, 114, 70, 130, 112, 144, 68]),
      L(BROWN, 4, [70, 36, 120, 8]),
      L(BROWN, 4, [122, 36, 72, 8]),
      disc(SAND, 120, 8, 4),
      disc(SAND, 72, 8, 4),
    ],
  ),
  sk(
    ['Krawatte'],
    [
      L(BLACK, 2, poly(84, 20, 108, 20, 104, 36, 88, 36)),
      F(X, 96, 28),
      L(BLACK, 2, [88, 36, 76, 110, 96, 130, 116, 110, 104, 36]),
      F(X, 96, 80),
      L(YELLOW, 2, [87, 66, 105, 55]),
      L(YELLOW, 2, [85, 86, 109, 72]),
      L(YELLOW, 2, [84, 104, 112, 88]),
      L(BLACK, 2, [60, 4, 84, 20]),
      L(BLACK, 2, [132, 4, 108, 20]),
    ],
    { colors: [RED, BLUE, GREEN, PURPLE] },
  ),
  sk(
    ['Socke', 'Socken'],
    [
      L(BLACK, 2, [
        80,
        16,
        116,
        16,
        116,
        88,
        ...bez(116, 88, 140, 96, 150, 104, 148, 116),
        ...bez(148, 116, 146, 128, 130, 130, 116, 128),
        96,
        124,
        ...bez(96, 124, 76, 120, 72, 100, 80, 88),
        80,
        16,
      ]),
      L(BLACK, 2, [80, 30, 116, 30]),
      F(X, 98, 70),
      L(WHITE, 4, [80, 50, 116, 50]),
      L(WHITE, 4, [80, 62, 116, 62]),
    ],
    { colors: [RED, BLUE, GREEN, PURPLE, ORANGE] },
  ),
  sk(
    ['Mütze', 'Pudelmütze'],
    [
      L(BLACK, 2, poly(...arc(96, 84, 46, 48, 180, 360))),
      F(X, 96, 60),
      L(BLACK, 2, rect(46, 84, 100, 18)),
      [56, 66, 76, 86, 96, 106, 116, 126, 136].map((x) => L(GREY, 1, [x, 86, x, 100])),
      L(BLACK, 2, circle(96, 28, 11)),
      F(X, 96, 24),
    ],
    { colors: [RED, BLUE, GREEN, PURPLE, ORANGE] },
  ),
  sk(
    ['Zylinder'],
    [
      L(BLACK, 2, rect(66, 24, 60, 66)),
      F(BLACK, 96, 50),
      L(RED, 8, [68, 80, 124, 80]),
      L(BLACK, 2, arc(96, 94, 52, 10)),
      F(BLACK, 50, 94),
    ],
  ),
  sk(
    ['Schatzkiste', 'Schatztruhe'],
    [
      L(BLACK, 2, rect(40, 70, 112, 52)),
      F(BROWN, 60, 96),
      L(BLACK, 2, poly(...arc(96, 70, 56, 26, 180, 360))),
      F(BROWN, 76, 58),
      L(YELLOW, 4, [60, 52, 60, 121]),
      L(YELLOW, 4, [132, 52, 132, 121]),
      disc(YELLOW, 96, 72, 7),
      disc(BLACK, 96, 72, 2),
    ],
  ),
  sk(
    ['Zelt', 'Zelten'],
    [
      L(BLACK, 2, poly(36, 120, 96, 30, 156, 120)),
      L(BLACK, 2, [78, 120, 96, 60, 114, 120]),
      F(X, 70, 105),
      F(NAVY, 96, 105),
      L(BROWN, 1, [54, 92, 22, 121]),
      L(BROWN, 1, [138, 92, 170, 121]),
      L(GREEN, 4, [16, 122, 176, 122]),
    ],
    { colors: [ORANGE, GREEN, RED, BLUE, YELLOW] },
  ),
  sk(
    ['Ampel'],
    [
      [
        [36, RED],
        [68, YELLOW],
        [100, GREEN],
      ].flatMap(([y, c]) => [L(BLACK, 2, circle(96, y, 12)), F(c, 96, y)]),
      L(BLACK, 2, rect(72, 16, 48, 104)),
      F(GREY, 76, 20),
      L(GREY, 8, [96, 122, 96, 142]),
    ],
    { flip: false },
  ),

  // ---- vehicles and space
  sk(
    ['Auto', 'Auto waschen'],
    [
      L(BLACK, 2, poly(71, 57, 94, 57, 94, 75, 58, 75)),
      L(BLACK, 2, poly(100, 57, 121, 57, 137, 75, 100, 75)),
      L(BLACK, 2, [
        28,
        100,
        28,
        78,
        52,
        76,
        68,
        52,
        124,
        52,
        144,
        76,
        166,
        80,
        166,
        100,
        153,
        100,
        ...arc(136, 100, 17, 17, 0, -180),
        75,
        100,
        ...arc(58, 100, 17, 17, 0, -180),
        28,
        100,
      ]),
      F(X, 34, 90),
      F(CYAN, 82, 66),
      F(CYAN, 112, 66),
      wheel(58, 104, 12),
      wheel(136, 104, 12),
      disc(YELLOW, 160, 88, 3),
      L(BLACK, 1, [97, 77, 97, 98]),
    ],
    { colors: [RED, BLUE, GREEN, YELLOW, ORANGE, PURPLE] },
  ),
  sk(
    ['Bus', 'Schulbus'],
    [
      L(BLACK, 2, rect(22, 38, 150, 66)),
      [28, 58, 88, 118].map((x) => L(BLACK, 2, rect(x, 48, 24, 20))),
      L(BLACK, 2, rect(150, 48, 16, 46)),
      F(X, 40, 90),
      [
        [40, 58],
        [70, 58],
        [100, 58],
        [130, 58],
        [158, 70],
      ].map(([x, y]) => F(CYAN, x, y)),
      wheel(54, 106, 12),
      wheel(136, 106, 12),
    ],
    { colors: [YELLOW] },
  ),
  sk(
    ['Zug', 'Lokführer'],
    [
      L(BLACK, 2, rect(40, 64, 72, 40)),
      L(BLACK, 2, rect(112, 40, 40, 64)),
      L(BLACK, 2, rect(120, 48, 24, 18)),
      F(X, 76, 84),
      F(X, 132, 84),
      F(CYAN, 132, 57),
      L(BLACK, 2, poly(56, 64, 52, 40, 72, 40, 68, 64)),
      F(GREY, 62, 52),
      L(BLACK, 4, [108, 40, 156, 40]),
      L(BLACK, 2, [40, 104, 28, 116, 40, 116]),
      wheel(58, 112, 11),
      wheel(90, 112, 11),
      wheel(132, 112, 11),
      disc(SILVER, 64, 28, 6),
      disc(SILVER, 76, 16, 8),
      disc(SILVER, 92, 8, 5),
      L(BROWN, 4, [16, 126, 176, 126]),
    ],
    { colors: [RED, GREEN, BLUE] },
  ),
  sk(
    ['Fahrrad', 'Rad'],
    [
      L(BLACK, 2, circle(52, 96, 26)),
      L(BLACK, 2, circle(140, 96, 26)),
      [0, 45, 90, 135].flatMap((a) => [
        L(GREY, 1, ray(52, 96, -24, 24, a)),
        L(GREY, 1, ray(140, 96, -24, 24, a)),
      ]),
      L(X, 4, [52, 96, 90, 96, 78, 58, 52, 96]),
      L(X, 4, [78, 58, 124, 58, 90, 96]),
      L(X, 4, [124, 58, 140, 96]),
      L(BLACK, 4, [78, 58, 78, 50]),
      L(BLACK, 4, [68, 48, 88, 48]),
      L(BLACK, 4, [124, 58, 120, 44, 134, 40]),
      L(BLACK, 2, [84, 104, 96, 88]),
    ],
    { colors: [RED, BLUE, GREEN, PURPLE] },
  ),
  sk(
    ['Flugzeug'],
    [
      L(BLACK, 2, [
        30,
        72,
        ...bez(30, 72, 36, 62, 60, 60, 80, 60),
        150,
        60,
        ...bez(150, 60, 168, 60, 176, 68, 176, 74),
        ...bez(176, 74, 176, 82, 166, 84, 150, 84),
        40,
        84,
        ...bez(40, 84, 34, 84, 30, 80, 30, 72),
      ]),
      L(BLACK, 2, [40, 68, 26, 34, 46, 34, 62, 62]),
      F(X, 44, 48),
      L(BLACK, 2, [96, 60, 84, 36, 100, 36, 116, 60]),
      F(SILVER, 100, 48),
      L(BLACK, 2, [88, 84, 70, 112, 92, 112, 116, 84]),
      F(SILVER, 90, 98),
      [70, 84, 98, 112, 126, 140].map((x) => disc(BLUE, x, 69, 3)),
      L(BLACK, 2, poly(158, 64, 168, 64, 172, 70, 158, 70)),
      F(BLUE, 164, 67),
    ],
    { colors: [RED, BLUE, ORANGE] },
  ),
  sk(
    ['Segelboot', 'Boot', 'Schiff', 'Segeln'],
    [
      L(BLACK, 2, poly(40, 96, 152, 96, 132, 120, 60, 120)),
      F(BROWN, 96, 108),
      L(BLACK, 2, [96, 96, 96, 18]),
      L(BLACK, 2, poly(99, 22, 99, 90, 148, 90)),
      F(X, 115, 67),
      L(BLACK, 2, poly(93, 30, 93, 90, 54, 90)),
      L(RED, 2, poly(96, 18, 110, 22, 96, 26)),
      L(BLUE, 2, wave(10, 182, 128, 3, 24)),
    ],
    { colors: [RED, YELLOW, ORANGE, BLUE] },
  ),
  sk(
    ['Rakete'],
    [
      L(BLACK, 2, poly(96, 14, 112, 44, 112, 104, 80, 104, 80, 44)),
      L(BLACK, 2, [80, 44, 112, 44]),
      F(RED, 96, 32),
      L(BLACK, 2, circle(96, 66, 9)),
      F(CYAN, 96, 66),
      L(BLACK, 2, [80, 80, 62, 112, 80, 104]),
      F(RED, 74, 99),
      L(BLACK, 2, [112, 80, 130, 112, 112, 104]),
      F(RED, 118, 99),
      L(ORANGE, 2, [86, 104, 96, 132, 106, 104]),
      F(ORANGE, 96, 112),
      L(YELLOW, 2, [91, 106, 96, 120, 101, 106]),
    ],
  ),
  sk(
    ['Ufo'],
    [
      L(BLACK, 2, arc(96, 74, 64, 16)),
      F(GREY, 40, 74),
      L(BLACK, 2, arc(96, 64, 26, 24, 180, 360)),
      F(CYAN, 96, 50),
      [56, 76, 96, 116, 136].map((x) => disc(YELLOW, x, 79, 3)),
      L(YELLOW, 2, [84, 90, 64, 138]),
      L(YELLOW, 2, [96, 90, 96, 138]),
      L(YELLOW, 2, [108, 90, 128, 138]),
    ],
  ),
  sk(
    ['Roboter'],
    [
      L(BLACK, 2, rect(70, 20, 52, 40)),
      F(SILVER, 76, 26),
      L(BLACK, 2, [96, 20, 96, 8]),
      disc(RED, 96, 6, 4),
      disc(CYAN, 84, 36, 5),
      disc(CYAN, 108, 36, 5),
      L(BLACK, 2, [82, 50, 110, 50]),
      L(BLACK, 4, [96, 60, 96, 66]),
      L(BLACK, 2, rect(60, 66, 72, 50)),
      F(X, 66, 72),
      disc(RED, 84, 84, 4),
      disc(YELLOW, 96, 84, 4),
      disc(GREEN, 108, 84, 4),
      L(GREY, 4, [60, 74, 40, 96, 44, 110]),
      L(GREY, 4, [132, 74, 152, 96, 148, 110]),
      L(GREY, 4, [80, 116, 80, 136]),
      L(GREY, 4, [112, 116, 112, 136]),
      L(BLACK, 4, [72, 138, 86, 138]),
      L(BLACK, 4, [106, 138, 120, 138]),
    ],
    { colors: [BLUE, SILVER, CYAN, ORANGE] },
  ),

  // ---- animals
  sk(
    ['Fisch', 'Goldfisch'],
    [
      L(BLACK, 2, arc(88, 72, 46, 28)),
      F(X, 88, 72),
      L(BLACK, 2, poly(128, 72, 160, 46, 160, 98)),
      F(X, 150, 72),
      L(BLACK, 2, [76, 46, 92, 30, 104, 46]),
      F(X, 92, 40),
      disc(WHITE, 62, 64, 6),
      disc(BLACK, 62, 64, 3),
      L(BLACK, 1, [44, 78, 52, 80]),
      [
        [84, 66],
        [98, 66],
        [91, 80],
        [105, 80],
      ].map(([x, y]) => L(BLACK, 1, arc(x, y, 6, 6, -60, 60))),
      L(BLUE, 1, circle(30, 50, 4)),
      L(BLUE, 1, circle(22, 36, 3)),
      L(BLUE, 1, circle(30, 24, 2)),
    ],
    { colors: [ORANGE, BLUE, YELLOW, PURPLE, GREEN] },
  ),
  sk(
    ['Wal'],
    [
      L(NAVY, 2, arc(84, 82, 58, 32)),
      F(BLUE, 84, 82),
      L(NAVY, 2, [136, 76, 170, 54, 158, 82, 172, 106, 136, 88]),
      F(BLUE, 152, 80),
      disc(BLACK, 52, 80, 3),
      L(NAVY, 1, bez(30, 92, 50, 98, 70, 98, 90, 94)),
      L(BLUE, 2, [64, 50, 64, 30]),
      L(BLUE, 2, [64, 30, 54, 18]),
      L(BLUE, 2, [64, 30, 74, 18]),
      L(BLUE, 2, wave(8, 184, 124, 3, 20)),
    ],
  ),
  sk(
    ['Krake'],
    [
      [0, 1, 2, 3, 4, 5].map((i) => {
        const x = 68 + i * 11.2;
        const o = i - 2.5;
        return L(X, 8, bez(x, 56, x + o * 4, 90, x + o * 14, 100, x + o * 16, 128));
      }),
      L(X, 2, poly(...arc(96, 58, 36, 34, 180, 360))),
      F(X, 96, 40),
      disc(WHITE, 84, 44, 6),
      disc(BLACK, 85, 45, 3),
      disc(WHITE, 108, 44, 6),
      disc(BLACK, 109, 45, 3),
    ],
    { colors: [PURPLE, RED, PINK, ORANGE] },
  ),
  sk(
    ['Qualle'],
    [
      L(PURPLE, 2, poly(...arc(96, 56, 40, 36, 180, 360))),
      F(PINK, 96, 40),
      [64, 80, 96, 112, 128].map((x, i) => L(PURPLE, 2, wavy(x, 58, 130 - (i % 2) * 14, 4, 18))),
      disc(BLACK, 84, 44, 3),
      disc(BLACK, 108, 44, 3),
    ],
  ),
  sk(
    ['Seestern'],
    [
      L(RED, 2, star(96, 74, 54, 22)),
      F(ORANGE, 96, 74),
      [-90, -18, 54, 126, 198].flatMap((a) => [
        disc(YELLOW, ...(at(96, 74, 22, a) as [number, number]), 2),
        disc(YELLOW, ...(at(96, 74, 36, a) as [number, number]), 2),
      ]),
    ],
  ),
  sk(
    ['Schnecke'],
    [
      L(BLACK, 2, [30, 100, 32, 88, 40, 80, 52, 80, 58, 90, 60, 92, 140, 92, 166, 100, 30, 100]),
      F(SAND, 80, 96),
      L(BROWN, 2, circle(108, 64, 32)),
      F(ORANGE, 108, 46),
      L(BROWN, 2, spiral(108, 64, 28, 2.5)),
      L(BLACK, 2, [40, 80, 34, 58]),
      L(BLACK, 2, [48, 80, 52, 58]),
      disc(BLACK, 34, 57, 3),
      disc(BLACK, 52, 57, 3),
      L(BLACK, 1, [36, 92, 40, 94]),
    ],
  ),
  sk(
    ['Raupe'],
    [
      [
        [40, 92],
        [62, 82],
        [84, 88],
        [106, 98],
        [128, 90],
      ].flatMap(([x, y]) => [
        L(FOREST, 2, circle(x, y, 14)),
        F(GREEN, x, y),
        L(BLACK, 2, [x - 4, y + 14, x - 6, y + 20]),
        L(BLACK, 2, [x + 4, y + 14, x + 6, y + 20]),
      ]),
      L(RED, 2, circle(150, 76, 16)),
      F(RED, 150, 76),
      disc(WHITE, 156, 72, 4),
      disc(BLACK, 157, 72, 2),
      L(BLACK, 2, [144, 61, 138, 44]),
      L(BLACK, 2, [154, 61, 160, 44]),
      L(BLACK, 1, arc(150, 80, 7, 4, 20, 160)),
    ],
  ),
  sk(
    ['Schlange'],
    [
      L(GREEN, 8, wave(20, 148, 88, 16, 64)),
      L(FOREST, 2, arc(158, 86, 14, 10)),
      F(GREEN, 160, 86),
      disc(BLACK, 163, 82, 2),
      L(RED, 1, [172, 88, 182, 88, 186, 84]),
      L(RED, 1, [182, 88, 186, 92]),
      [36, 68, 100, 132].map((x) =>
        disc(YELLOW, x, 88 + 16 * Math.sin(((x - 20) / 64) * Math.PI * 2), 2),
      ),
    ],
  ),
  sk(
    ['Spinne'],
    [
      L(GREY, 1, [96, 45, 96, 2]),
      [-1, 1].flatMap((s) =>
        [0, 1, 2, 3].map((i) =>
          L(BLACK, 2, [
            96 + s * 14,
            74 + i * 8,
            96 + s * 44,
            50 + i * 16,
            96 + s * 62,
            70 + i * 20,
          ]),
        ),
      ),
      L(BLACK, 2, circle(96, 84, 20)),
      F(BLACK, 96, 84),
      L(BLACK, 2, circle(96, 56, 11)),
      F(BLACK, 96, 52),
      disc(WHITE, 92, 54, 2),
      disc(WHITE, 100, 54, 2),
    ],
  ),
  sk(
    ['Marienkäfer'],
    [
      L(BLACK, 2, circle(96, 82, 40)),
      F(RED, 96, 82),
      L(BLACK, 2, arc(96, 42, 18, 14)),
      F(BLACK, 96, 34),
      L(BLACK, 2, [96, 44, 96, 122]),
      [
        [76, 66],
        [116, 66],
        [70, 92],
        [122, 92],
        [84, 112],
        [108, 112],
      ].map(([x, y]) => disc(BLACK, x, y, 6)),
      mirrored([
        L(BLACK, 2, [58, 70, 44, 62]),
        L(BLACK, 2, [56, 88, 40, 90]),
        L(BLACK, 2, [60, 106, 46, 118]),
      ]),
      [
        L(BLACK, 2, [58, 70, 44, 62]),
        L(BLACK, 2, [56, 88, 40, 90]),
        L(BLACK, 2, [60, 106, 46, 118]),
      ],
      L(BLACK, 1, [90, 30, 82, 16]),
      L(BLACK, 1, [102, 30, 110, 16]),
      disc(WHITE, 90, 36, 2),
      disc(WHITE, 102, 36, 2),
    ],
  ),
  sk(
    ['Biene'],
    [
      L(BLACK, 2, arc(92, 84, 36, 24)),
      F(YELLOW, 92, 84),
      L(BLACK, 4, [80, 62, 80, 106]),
      L(BLACK, 4, [96, 61, 96, 107]),
      L(BLACK, 4, [112, 65, 112, 103]),
      L(GREY, 2, arc(84, 46, 12, 18, 0, 360, -20)),
      F(CYAN, 84, 46),
      L(GREY, 2, arc(104, 44, 12, 18, 0, 360, 20)),
      F(CYAN, 104, 44),
      L(BLACK, 2, circle(136, 80, 12)),
      F(BLACK, 136, 80),
      disc(WHITE, 140, 76, 2),
      L(BLACK, 2, [56, 84, 44, 84]),
      L(BLACK, 1, [140, 68, 148, 54]),
      L(BLACK, 1, [134, 68, 132, 54]),
    ],
  ),
  sk(
    ['Schmetterling'],
    [
      L(BLACK, 2, arc(70, 56, 26, 20, 0, 360, -20)),
      F(X, 70, 56),
      L(BLACK, 2, arc(122, 56, 26, 20, 0, 360, 20)),
      F(X, 122, 56),
      L(BLACK, 2, arc(78, 92, 18, 15, 0, 360, 25)),
      F(YELLOW, 78, 92),
      L(BLACK, 2, arc(114, 92, 18, 15, 0, 360, -25)),
      F(YELLOW, 114, 92),
      disc(WHITE, 64, 54, 5),
      disc(WHITE, 128, 54, 5),
      L(BLACK, 4, [96, 40, 96, 108]),
      L(BLACK, 1, [96, 40, 86, 22]),
      L(BLACK, 1, [96, 40, 106, 22]),
      disc(BLACK, 86, 22, 2),
      disc(BLACK, 106, 22, 2),
    ],
    { colors: [ORANGE, BLUE, PURPLE, PINK, RED] },
  ),
  sk(
    ['Katze', 'Katze füttern'],
    [
      L(BLACK, 2, circle(96, 80, 42)),
      L(BLACK, 2, [62, 56, 62, 18, 90, 39]),
      L(BLACK, 2, [130, 56, 130, 18, 102, 39]),
      L(BLACK, 2, arc(78, 74, 8, 9)),
      L(BLACK, 2, arc(114, 74, 8, 9)),
      F(X, 96, 110),
      F(X, 70, 40),
      F(X, 122, 40),
      F(GREEN, 78, 74),
      F(GREEN, 114, 74),
      L(BLACK, 2, [78, 68, 78, 80]),
      L(BLACK, 2, [114, 68, 114, 80]),
      L(PINK, 4, [93, 88, 99, 88, 96, 92]),
      L(BLACK, 1, [96, 92, 96, 96, 90, 100]),
      L(BLACK, 1, [96, 96, 102, 100]),
      L(BLACK, 1, [80, 92, 44, 86]),
      L(BLACK, 1, [80, 96, 44, 98]),
      L(BLACK, 1, [112, 92, 148, 86]),
      L(BLACK, 1, [112, 96, 148, 98]),
    ],
    { colors: [ORANGE, GREY, SAND] },
  ),
  sk(
    ['Schwein'],
    [
      L(BLACK, 2, circle(96, 76, 42)),
      L(BLACK, 2, arc(96, 90, 18, 12)),
      L(BLACK, 2, [62, 52, 56, 22, 84, 38]),
      L(BLACK, 2, [130, 52, 136, 22, 108, 38]),
      F(PINK, 96, 60),
      F(PINK, 96, 90),
      F(PINK, 67, 37),
      F(PINK, 125, 37),
      disc(BLACK, 90, 90, 3),
      disc(BLACK, 102, 90, 3),
      disc(BLACK, 80, 64, 4),
      disc(BLACK, 112, 64, 4),
    ],
  ),
  sk(
    ['Ente'],
    [
      L(BLACK, 2, arc(92, 92, 50, 24)),
      F(YELLOW, 92, 92),
      L(BLACK, 2, [44, 86, 30, 74, 48, 80]),
      L(BLACK, 2, circle(128, 60, 18)),
      F(YELLOW, 128, 54),
      L(ORANGE, 4, [146, 58, 162, 62, 146, 66]),
      disc(BLACK, 132, 54, 3),
      L(ORANGE, 2, bez(70, 88, 84, 78, 108, 82, 116, 94)),
      L(BLUE, 2, wave(20, 172, 118, 3, 20)),
    ],
  ),
  sk(
    ['Vogel'],
    [
      L(BLACK, 2, arc(90, 80, 34, 24)),
      F(X, 90, 80),
      L(BLACK, 2, circle(124, 58, 15)),
      F(X, 126, 52),
      L(BLACK, 2, [58, 74, 30, 62, 36, 86, 58, 84]),
      F(X, 44, 74),
      L(ORANGE, 4, [138, 56, 152, 60, 138, 64]),
      disc(BLACK, 128, 54, 2),
      L(BLACK, 2, bez(72, 76, 84, 62, 104, 66, 110, 84)),
      L(BROWN, 4, [20, 108, 172, 108]),
      L(ORANGE, 2, [84, 102, 84, 108]),
      L(ORANGE, 2, [98, 102, 98, 108]),
    ],
    { colors: [BLUE, RED, YELLOW, GREEN] },
  ),
  sk(
    ['Schildkröte'],
    [
      L(FOREST, 2, poly(...arc(96, 80, 48, 36, 180, 360))),
      L(FOREST, 2, poly(...[0, 60, 120, 180, 240, 300].flatMap((a) => at(96, 62, 12, a)))),
      F(GREEN, 70, 72),
      F(FOREST, 96, 62),
      L(FOREST, 2, [64, 62, 84, 62]),
      L(FOREST, 2, [128, 62, 108, 62]),
      L(BLACK, 2, [56, 80, 52, 98, 66, 98, 70, 80]),
      F(GREEN, 61, 89),
      L(BLACK, 2, [122, 80, 126, 98, 140, 98, 136, 80]),
      F(GREEN, 131, 89),
      L(BLACK, 2, arc(154, 74, 14, 11)),
      F(GREEN, 156, 74),
      disc(BLACK, 158, 70, 2),
      L(BLACK, 2, [44, 76, 32, 84, 46, 84]),
      L(FOREST, 4, [44, 80, 148, 80]),
    ],
  ),
  sk(
    ['Pinguin'],
    [
      L(BLACK, 4, [62, 74, 48, 104]),
      L(BLACK, 4, [130, 74, 144, 104]),
      L(BLACK, 2, arc(96, 80, 34, 52)),
      L(BLACK, 2, arc(96, 92, 22, 36)),
      F(BLACK, 96, 40),
      disc(WHITE, 86, 40, 4),
      disc(BLACK, 87, 40, 2),
      disc(WHITE, 106, 40, 4),
      disc(BLACK, 107, 40, 2),
      L(ORANGE, 4, [90, 50, 102, 50, 96, 58]),
      L(ORANGE, 4, [78, 134, 92, 134]),
      L(ORANGE, 4, [100, 134, 114, 134]),
    ],
  ),
  sk(
    ['Eule', 'Nachteule'],
    [
      L(BROWN, 2, arc(96, 80, 40, 48)),
      L(BROWN, 2, [64, 54, 60, 22, 82, 38]),
      L(BROWN, 2, [128, 54, 132, 22, 110, 38]),
      L(BROWN, 2, circle(80, 62, 13)),
      L(BROWN, 2, circle(112, 62, 13)),
      L(BROWN, 2, arc(96, 102, 22, 22, 0, 360)),
      F(BROWN, 96, 40),
      F(BROWN, 68, 38),
      F(BROWN, 124, 38),
      F(SAND, 96, 106),
      disc(BLACK, 80, 62, 6),
      disc(BLACK, 112, 62, 6),
      L(ORANGE, 4, [92, 74, 100, 74, 96, 84]),
      [
        [88, 96],
        [104, 96],
        [96, 108],
        [88, 118],
        [104, 118],
      ].map(([x, y]) => L(BROWN, 1, [x - 4, y - 3, x, y, x + 4, y - 3])),
      L(BROWN, 4, [30, 130, 162, 130]),
      L(ORANGE, 2, [86, 126, 86, 130]),
      L(ORANGE, 2, [106, 126, 106, 130]),
    ],
  ),
  sk(
    ['Gespenst', 'Geist'],
    [
      L(BLACK, 2, [
        ...arc(96, 56, 40, 40, 180, 360),
        136,
        112,
        ...[126, 106, 86, 66].flatMap((c) => arc(c, 112, 10, 10, 0, 180)),
        56,
        56,
      ]),
      L(BLACK, 2, arc(82, 54, 6, 9)),
      F(BLACK, 82, 54),
      L(BLACK, 2, arc(110, 54, 6, 9)),
      F(BLACK, 110, 54),
      L(BLACK, 2, circle(96, 80, 7)),
      F(BLACK, 96, 80),
    ],
  ),
  sk(
    ['Schneemann'],
    [
      L(BLUE, 2, circle(96, 110, 26)),
      L(BLUE, 2, circle(96, 66, 18)),
      L(BLUE, 2, circle(96, 33, 13)),
      L(BLACK, 2, rect(84, 6, 24, 14)),
      F(BLACK, 96, 13),
      L(BLACK, 4, [76, 21, 116, 21]),
      disc(BLACK, 91, 30, 2),
      disc(BLACK, 101, 30, 2),
      L(ORANGE, 2, poly(97, 34, 112, 37, 97, 39)),
      L(RED, 4, [84, 47, 108, 47]),
      disc(BLACK, 96, 60, 2),
      disc(BLACK, 96, 70, 2),
      disc(BLACK, 96, 80, 2),
      L(BROWN, 2, [79, 62, 54, 46]),
      L(BROWN, 2, [58, 49, 52, 40]),
      L(BROWN, 2, [113, 62, 138, 46]),
      L(BROWN, 2, [134, 49, 140, 40]),
    ],
  ),
  // ---------------------------------------------------------------- round 2: house and home
  sk(
    ['Schere'],
    [
      L(BLACK, 2, poly(96, 64, 176, 104, 96, 82)),
      L(BLACK, 2, poly(96, 80, 176, 40, 96, 62)),
      F(SILVER, 140, 90),
      F(SILVER, 140, 54),
      L(X, 4, [96, 73, 70, 58]),
      L(X, 4, [96, 71, 70, 86]),
      L(X, 4, circle(58, 50, 14)),
      L(X, 4, circle(58, 94, 14)),
      disc(BLACK, 96, 72, 3),
    ],
    { colors: [RED, BLUE, ORANGE, GREEN] },
  ),
  sk(
    ['Hammer'],
    moved(
      [
        L(BLACK, 2, rect(52, 18, 88, 30)),
        F(GREY, 96, 33),
        L(BLACK, 2, rect(89, 48, 14, 88)),
        F(BROWN, 96, 90),
        L(BLACK, 1, [89, 116, 103, 116]),
        L(BLACK, 1, [89, 124, 103, 124]),
      ],
      -20,
    ),
  ),
  sk(
    ['Treppe'],
    [
      L(
        BLACK,
        2,
        poly(
          36,
          124,
          36,
          104,
          60,
          104,
          60,
          84,
          84,
          84,
          84,
          64,
          108,
          64,
          108,
          44,
          132,
          44,
          132,
          24,
          156,
          24,
          156,
          124,
        ),
      ),
      F(BROWN, 144, 100),
      L(BLACK, 1, [60, 104, 156, 104]),
      L(BLACK, 1, [84, 84, 156, 84]),
      L(BLACK, 1, [108, 64, 156, 64]),
      L(BLACK, 1, [132, 44, 156, 44]),
    ],
  ),
  sk(
    ['Zaun', 'Gartenzaun'],
    [
      [16, 46, 76, 106, 136].flatMap((x) => [
        L(BROWN, 2, poly(x, 128, x, 44, x + 11, 30, x + 22, 44, x + 22, 128)),
        F(SAND, x + 11, 90),
      ]),
      [16, 46, 76, 106].flatMap((x) => [
        L(BROWN, 4, [x + 22, 62, x + 30, 62]),
        L(BROWN, 4, [x + 22, 106, x + 30, 106]),
      ]),
      L(GREEN, 2, wave(4, 168, 132, 2, 12)),
    ],
  ),
  sk(
    ['Koffer'],
    [
      L(BLACK, 2, rect(40, 50, 112, 70)),
      F(X, 96, 85),
      L(BLACK, 4, [80, 50, 80, 36, 112, 36, 112, 50]),
      L(BLACK, 2, [68, 50, 68, 120]),
      L(BLACK, 2, [124, 50, 124, 120]),
      disc(YELLOW, 68, 60, 3),
      disc(YELLOW, 124, 60, 3),
      disc(BLACK, 52, 124, 4),
      disc(BLACK, 140, 124, 4),
    ],
    { colors: [BROWN, RED, BLUE, PURPLE, ORANGE] },
  ),
  sk(
    ['Anker'],
    [
      L(NAVY, 4, circle(96, 20, 9)),
      L(NAVY, 4, [96, 29, 96, 126]),
      L(NAVY, 4, [70, 44, 122, 44]),
      L(NAVY, 4, arc(96, 92, 44, 34, 15, 165)),
      L(NAVY, 4, [42, 86, 54, 101, 64, 90]),
      L(NAVY, 4, [150, 86, 138, 101, 128, 90]),
    ],
  ),
  sk(
    ['Drachen'],
    (() => {
      const tail = bez(96, 100, 76, 112, 116, 124, 92, 140);
      return [
        L(BLACK, 2, poly(96, 6, 134, 46, 96, 100, 58, 46)),
        L(BLACK, 2, [96, 6, 96, 100]),
        L(BLACK, 2, [58, 46, 134, 46]),
        F(RED, 86, 34),
        F(YELLOW, 106, 34),
        F(BLUE, 86, 60),
        F(GREEN, 106, 60),
        L(BLACK, 1, tail),
        ...[3, 6, 9].map((i) => {
          const [x, y] = [tail[i * 2], tail[i * 2 + 1]];
          return L(RED, 2, [x - 6, y - 4, x + 6, y + 4, x + 6, y - 4, x - 6, y + 4, x - 6, y - 4]);
        }),
      ];
    })(),
  ),
  sk(
    ['Leuchtturm'],
    [
      L(BLACK, 2, poly(76, 128, 84, 40, 108, 40, 116, 128)),
      L(BLACK, 2, [80, 62, 112, 62]),
      L(BLACK, 2, [78, 84, 114, 84]),
      L(BLACK, 2, [76, 106, 116, 106]),
      F(RED, 96, 50),
      F(RED, 96, 95),
      L(BLACK, 2, rect(82, 22, 28, 18)),
      F(YELLOW, 96, 31),
      L(BLACK, 2, poly(78, 22, 96, 6, 114, 22)),
      F(RED, 96, 16),
      L(BLACK, 4, [74, 40, 118, 40]),
      L(YELLOW, 2, [80, 28, 44, 16]),
      L(YELLOW, 2, [80, 34, 44, 46]),
      L(YELLOW, 2, [112, 28, 148, 16]),
      L(YELLOW, 2, [112, 34, 148, 46]),
      L(BLUE, 2, wave(40, 152, 132, 3, 24)),
    ],
  ),
  sk(
    ['Fernseher', 'Fernsehen'],
    [
      L(BLACK, 2, rect(30, 26, 132, 84)),
      L(BLACK, 2, rect(40, 34, 96, 68)),
      F(X, 35, 68),
      F(CYAN, 88, 68),
      L(WHITE, 2, [48, 46, 60, 40]),
      disc(BLACK, 149, 50, 5),
      disc(BLACK, 149, 70, 5),
      L(BLACK, 1, [142, 88, 156, 88]),
      L(BLACK, 1, [142, 94, 156, 94]),
      L(BLACK, 2, [96, 26, 72, 4]),
      L(BLACK, 2, [96, 26, 124, 6]),
      L(BLACK, 4, [48, 110, 42, 122]),
      L(BLACK, 4, [144, 110, 150, 122]),
    ],
    { colors: [BROWN, GREY, RED] },
  ),
  sk(
    ['Handy', 'Smartphone'],
    [
      L(BLACK, 2, rect(64, 6, 64, 132)),
      L(BLACK, 2, rect(72, 20, 48, 100)),
      F(X, 68, 70),
      F(CYAN, 96, 70),
      L(SILVER, 2, circle(96, 129, 4)),
      disc(GREY, 96, 13, 2),
      [34, 48, 62].flatMap((y, i) =>
        [82, 96, 110].map((x, j) =>
          disc([RED, GREEN, YELLOW, PINK, ORANGE, BLUE][(i + j) % 6], x, y, 4),
        ),
      ),
    ],
    { colors: [BLACK, NAVY, PINK] },
  ),
  sk(
    ['Gitarre'],
    [
      L(BLACK, 2, poly(...arc(96, 104, 30, 30, -55, 235), ...arc(96, 66, 22, 22, 142, 398))),
      F(X, 96, 110),
      disc(BLACK, 96, 92, 8),
      L(BLACK, 2, rect(91, 4, 10, 42)),
      F(BROWN, 96, 24),
      L(BLACK, 4, [88, 4, 104, 4]),
      L(BLACK, 4, [84, 118, 108, 118]),
      L(SILVER, 1, [93, 8, 93, 118]),
      L(SILVER, 1, [96, 8, 96, 118]),
      L(SILVER, 1, [99, 8, 99, 118]),
    ],
    { colors: [ORANGE, BROWN, RED] },
  ),
  sk(
    ['Kamera', 'Fotoapparat', 'Fotografieren'],
    [
      L(BLACK, 2, rect(30, 44, 132, 78)),
      L(BLACK, 2, poly(62, 44, 70, 30, 104, 30, 112, 44)),
      L(BLACK, 2, circle(96, 84, 30)),
      L(BLACK, 2, circle(96, 84, 19)),
      L(BLACK, 2, rect(134, 52, 20, 10)),
      F(X, 40, 54),
      F(X, 86, 37),
      F(BLACK, 96, 59),
      F(CYAN, 96, 84),
      F(YELLOW, 144, 57),
      disc(WHITE, 88, 76, 4),
      L(RED, 4, [40, 40, 50, 40]),
    ],
    { colors: [GREY, SILVER] },
  ),
  sk(
    ['Brücke'],
    [
      L(BLACK, 2, [16, 56, 176, 56, 176, 120, ...arc(96, 120, 50, 46, 0, -180), 16, 120, 16, 56]),
      F(X, 30, 90),
      L(BLACK, 2, [16, 44, 176, 44]),
      [16, 36, 56, 76, 96, 116, 136, 156, 176].map((x) => L(BLACK, 2, [x, 44, x, 56])),
      L(BLUE, 2, wave(30, 162, 130, 3, 20)),
      L(BLUE, 2, wave(50, 142, 138, 3, 20)),
    ],
    { colors: [GREY, BROWN, RED] },
  ),
  sk(
    ['Rucksack', 'Schulranzen'],
    [
      L(BLACK, 2, [56, 128, ...arc(96, 58, 40, 32, 180, 360), 136, 128, 56, 128]),
      L(BLACK, 2, rect(70, 84, 52, 34)),
      F(X, 96, 60),
      F(X, 96, 108),
      L(BLACK, 2, [70, 94, 122, 94]),
      disc(YELLOW, 96, 94, 3),
      L(BLACK, 4, arc(96, 26, 12, 8, 180, 360)),
      L(BLACK, 4, [56, 70, 48, 120]),
      L(BLACK, 4, [136, 70, 144, 120]),
    ],
    { colors: [RED, BLUE, GREEN, ORANGE, PURPLE] },
  ),
  sk(
    ['Waschmaschine'],
    [
      L(BLACK, 2, rect(48, 14, 96, 116)),
      L(BLACK, 2, [48, 34, 144, 34]),
      L(BLACK, 2, circle(96, 80, 34)),
      L(BLACK, 2, circle(96, 80, 25)),
      F(GREY, 96, 50),
      F(CYAN, 96, 80),
      L(WHITE, 2, arc(96, 80, 16, 16, 200, 260)),
      disc(BLACK, 128, 24, 4),
      L(BLACK, 2, rect(60, 20, 30, 8)),
    ],
  ),
  sk(
    ['Kühlschrank'],
    [
      L(BLACK, 2, rect(60, 6, 72, 132)),
      L(BLACK, 2, [60, 52, 132, 52]),
      L(GREY, 4, [120, 22, 120, 42]),
      L(GREY, 4, [120, 62, 120, 96]),
      disc(RED, 76, 24, 4),
      disc(YELLOW, 90, 34, 4),
      disc(GREEN, 80, 72, 4),
      L(BLACK, 4, [66, 138, 70, 142]),
      L(BLACK, 4, [126, 138, 122, 142]),
    ],
  ),
  sk(
    ['Toaster'],
    [
      L(BLACK, 2, poly(40, 64, 152, 64, 156, 124, 36, 124)),
      F(X, 96, 96),
      L(BLACK, 2, rect(62, 28, 28, 38)),
      F(SAND, 76, 40),
      L(BLACK, 2, rect(102, 22, 28, 44)),
      F(SAND, 116, 36),
      L(BLACK, 4, [154, 84, 166, 84]),
      L(WHITE, 2, [48, 76, 48, 110]),
      L(BLACK, 4, [46, 126, 50, 132]),
      L(BLACK, 4, [146, 126, 142, 132]),
    ],
    { colors: [SILVER, RED, BLUE] },
  ),
  sk(
    ['Zahnbürste', 'Zähne putzen'],
    moved(
      [
        L(BLACK, 2, rect(20, 66, 116, 12)),
        F(X, 80, 72),
        L(BLACK, 2, rect(136, 68, 40, 8)),
        F(X, 156, 72),
        ...[140, 145, 150, 155, 160, 165, 170].map((x) => L(CYAN, 2, [x, 66, x, 50])),
        L(WHITE, 4, wave(138, 172, 46, 3, 10)),
        L(CYAN, 2, wave(138, 172, 46, 3, 10)),
      ],
      -15,
    ),
    { colors: [RED, BLUE, GREEN, PINK] },
  ),
  sk(
    ['Sofa', 'Couch'],
    [
      L(BLACK, 2, rect(40, 40, 112, 40)),
      L(BLACK, 2, rect(40, 80, 112, 24)),
      L(BLACK, 2, rect(24, 56, 16, 48)),
      L(BLACK, 2, rect(152, 56, 16, 48)),
      F(X, 96, 60),
      F(X, 96, 92),
      F(X, 32, 80),
      F(X, 160, 80),
      L(BLACK, 1, [96, 40, 96, 104]),
      L(BLACK, 4, [30, 104, 30, 114]),
      L(BLACK, 4, [162, 104, 162, 114]),
    ],
    { colors: [RED, BLUE, GREEN, PURPLE, BROWN] },
  ),
  sk(
    ['Kopfhörer'],
    [
      L(X, 8, arc(96, 84, 50, 58, 180, 360)),
      L(BLACK, 2, arc(46, 94, 12, 22)),
      L(BLACK, 2, arc(146, 94, 12, 22)),
      F(X, 46, 94),
      F(X, 146, 94),
      L(BLACK, 2, arc(58, 94, 4, 14)),
      L(BLACK, 2, arc(134, 94, 4, 14)),
    ],
    { colors: [BLACK, RED, BLUE, PINK] },
  ),
  sk(
    ['Kinderwagen'],
    [
      L(BLACK, 2, [44, 70, ...arc(96, 70, 52, 42, 180, 0), 44, 70]),
      F(X, 96, 90),
      L(BLACK, 2, [44, 70, ...arc(76, 70, 32, 40, 180, 270), 76, 70]),
      F(X, 62, 56),
      L(BLACK, 1, [50, 50, 76, 70]),
      L(BLACK, 1, [64, 34, 76, 70]),
      wheel(62, 126, 12),
      wheel(130, 126, 12),
      L(BLACK, 4, [148, 72, 166, 42, 178, 42]),
    ],
    { colors: [BLUE, PINK, GREEN, PURPLE] },
  ),
  sk(
    ['Mülleimer', 'Mülltonne', 'Abfalleimer'],
    [
      L(BLACK, 2, poly(56, 42, 136, 42, 128, 132, 64, 132)),
      F(X, 96, 88),
      L(BLACK, 2, rect(48, 30, 96, 12)),
      F(GREY, 96, 36),
      L(BLACK, 4, [84, 30, 84, 22, 108, 22, 108, 30]),
      L(BLACK, 2, [78, 52, 80, 122]),
      L(BLACK, 2, [96, 52, 96, 122]),
      L(BLACK, 2, [114, 52, 112, 122]),
    ],
    { colors: [GREY, GREEN, BLUE] },
  ),
  sk(
    ['Briefkasten'],
    [
      L(BLACK, 2, [56, 90, 56, 40, ...arc(96, 40, 40, 20, 180, 360), 136, 90, 56, 90]),
      F(YELLOW, 96, 60),
      L(BLACK, 4, [72, 48, 120, 48]),
      L(GREY, 8, [96, 92, 96, 138]),
    ],
  ),
  sk(
    ['Badewanne'],
    [
      L(GREY, 2, cloud(96, 62, 62, 14, 7)),
      L(BLACK, 2, poly(24, 62, 168, 62, 160, 98, 140, 112, 52, 112, 32, 98)),
      F(X, 96, 88),
      L(BLACK, 4, [44, 112, 40, 126]),
      L(BLACK, 4, [148, 112, 152, 126]),
      L(GREY, 4, [164, 62, 164, 30, 180, 30, 180, 38]),
      L(CYAN, 2, circle(60, 32, 5)),
      L(CYAN, 2, circle(78, 22, 7)),
      L(CYAN, 2, circle(126, 30, 6)),
    ],
    { colors: [PINK, CYAN, SILVER] },
  ),
  sk(
    ['Schaukel'],
    [
      L(BROWN, 4, [24, 132, 44, 20]),
      L(BROWN, 4, [64, 132, 44, 20]),
      L(BROWN, 4, [128, 132, 148, 20]),
      L(BROWN, 4, [168, 132, 148, 20]),
      L(BROWN, 4, [40, 20, 152, 20]),
      L(GREY, 2, [84, 20, 84, 98]),
      L(GREY, 2, [108, 20, 108, 98]),
      L(RED, 8, [78, 100, 114, 100]),
    ],
  ),
  sk(
    ['Rutsche'],
    [
      L(GREY, 4, [36, 130, 36, 40]),
      L(GREY, 4, [60, 130, 60, 40]),
      [56, 72, 88, 104, 120].map((y) => L(GREY, 2, [36, y, 60, y])),
      L(GREY, 4, [36, 40, 76, 40]),
      L(X, 4, [76, 40, ...bez(76, 40, 112, 40, 126, 118, 176, 122)]),
      L(X, 4, [60, 52, ...bez(60, 52, 104, 52, 116, 130, 176, 134)]),
      L(X, 4, [176, 122, 176, 134]),
    ],
    { colors: [RED, BLUE, YELLOW, GREEN] },
  ),
  sk(
    ['Kreisel'],
    [
      L(BLACK, 2, poly(...arc(96, 60, 56, 22, 180, 360), 96, 128)),
      F(X, 96, 70),
      L(YELLOW, 4, [54, 74, 138, 74]),
      L(WHITE, 4, [68, 90, 124, 90]),
      L(BROWN, 4, [96, 38, 96, 14]),
      L(GREY, 2, [40, 126, 70, 126]),
      L(GREY, 2, [122, 126, 152, 126]),
    ],
    { colors: [RED, BLUE, GREEN, PURPLE, ORANGE] },
  ),
  sk(
    ['Kamm'],
    moved(
      [
        L(BLACK, 2, rect(28, 50, 136, 18)),
        F(X, 96, 59),
        Array.from({ length: 22 }, (_, i) => L(X, 2, [33 + i * 6, 68, 33 + i * 6, 100])),
      ].flat(),
      -10,
    ),
    { colors: [BLACK, PINK, BLUE, BROWN, PURPLE] },
  ),
  sk(
    ['Teddy', 'Teddybär', 'Kuscheltier'],
    [
      L(BLACK, 2, arc(96, 106, 30, 32)),
      L(BLACK, 2, arc(96, 110, 16, 18)),
      F(X, 96, 82),
      F(SAND, 96, 110),
      L(BLACK, 2, arc(66, 96, 10, 16)),
      L(BLACK, 2, arc(126, 96, 10, 16)),
      F(X, 61, 96),
      F(X, 131, 96),
      L(BLACK, 2, arc(76, 134, 14, 9)),
      L(BLACK, 2, arc(116, 134, 14, 9)),
      F(X, 76, 139),
      F(X, 116, 139),
      L(BLACK, 2, circle(72, 34, 10)),
      L(BLACK, 2, circle(120, 34, 10)),
      F(X, 72, 34),
      F(X, 120, 34),
      L(BLACK, 2, circle(96, 52, 26)),
      L(BLACK, 2, arc(96, 62, 12, 9)),
      F(X, 96, 40),
      F(SAND, 96, 64),
      disc(SAND, 72, 34, 4),
      disc(SAND, 120, 34, 4),
      disc(BLACK, 86, 46, 3),
      disc(BLACK, 106, 46, 3),
      disc(BLACK, 96, 58, 3),
      L(BLACK, 1, [96, 60, 96, 66]),
    ],
    { colors: [BROWN, ORANGE] },
  ),
  sk(
    ['Bauklotz', 'Bauklötze'],
    [
      L(BLACK, 2, rect(48, 52, 64, 64)),
      L(BLACK, 2, [48, 52, 72, 32, 136, 32, 112, 52]),
      L(BLACK, 2, [136, 32, 136, 96, 112, 116]),
      F(X, 80, 84),
      F(YELLOW, 92, 42),
      F(GREY, 124, 74),
      L(WHITE, 4, [64, 104, 80, 62, 96, 104]),
      L(WHITE, 4, [70, 90, 90, 90]),
    ],
    { colors: [RED, BLUE, GREEN] },
  ),
  // ---------------------------------------------------------------- round 2: food
  sk(
    ['Gabel'],
    moved(
      [
        [82, 91, 101, 110].map((x) => L(GREY, 4, [x, 8, x, 36])),
        L(GREY, 4, bez(82, 34, 82, 50, 110, 50, 110, 34)),
        L(GREY, 4, [96, 46, 96, 60]),
        L(GREY, 2, poly(90, 60, 102, 60, 104, 132, 88, 132)),
        F(SILVER, 96, 96),
      ].flat(),
      20,
    ),
  ),
  sk(
    ['Löffel'],
    moved(
      [
        L(GREY, 2, arc(96, 38, 20, 30)),
        F(SILVER, 96, 38),
        L(WHITE, 2, [88, 26, 86, 44]),
        L(GREY, 4, [96, 68, 96, 80]),
        L(GREY, 2, poly(91, 80, 101, 80, 104, 134, 88, 134)),
        F(SILVER, 96, 110),
      ],
      -20,
    ),
  ),
  sk(
    ['Teller'],
    [
      L(BLACK, 2, arc(96, 72, 60, 36)),
      L(BLACK, 2, arc(96, 72, 40, 22)),
      F(X, 96, 43),
      [18, 23, 28].map((x) => L(GREY, 2, [x, 40, x, 60])),
      L(GREY, 4, [18, 60, 28, 60, 23, 66, 23, 108]),
      L(GREY, 2, poly(166, 40, 174, 40, 174, 108, 168, 108, 166, 76)),
      F(SILVER, 170, 60),
    ],
    { colors: [BLUE, CYAN, YELLOW, PINK] },
  ),
  sk(
    ['Topf', 'Kochtopf', 'Kochen'],
    [
      L(BLACK, 2, poly(46, 60, 146, 60, 146, 112, 134, 126, 58, 126, 46, 112)),
      F(X, 96, 92),
      L(BLACK, 4, [40, 60, 152, 60]),
      L(BLACK, 4, [46, 72, 32, 72, 32, 84, 46, 84]),
      L(BLACK, 4, [146, 72, 160, 72, 160, 84, 146, 84]),
      L(SILVER, 2, wavy(78, 22, 50, 3, 14)),
      L(SILVER, 2, wavy(96, 14, 50, 3, 14)),
      L(SILVER, 2, wavy(114, 22, 50, 3, 14)),
    ],
    { colors: [GREY, RED, BLUE] },
  ),
  sk(
    ['Pfanne', 'Bratpfanne'],
    [
      L(BLACK, 2, arc(76, 80, 54, 38)),
      L(BLACK, 2, arc(76, 80, 44, 30)),
      F(BLACK, 76, 46),
      F(GREY, 76, 80),
      L(WHITE, 2, arc(76, 80, 34, 22, 200, 250)),
      L(BLACK, 8, [128, 78, 184, 66]),
    ],
  ),
  sk(
    ['Käse'],
    [
      L(ORANGE, 2, poly(20, 120, 172, 120, 172, 40)),
      L(ORANGE, 2, circle(130, 92, 8)),
      L(ORANGE, 2, circle(150, 66, 6)),
      L(ORANGE, 2, circle(96, 108, 6)),
      L(ORANGE, 2, circle(152, 104, 7)),
      F(YELLOW, 110, 104),
      F(ORANGE, 130, 92),
      F(ORANGE, 150, 66),
      F(ORANGE, 96, 108),
      F(ORANGE, 152, 104),
    ],
  ),
  sk(
    ['Würstchen', 'Wurst', 'Bratwurst'],
    [
      L(
        BLACK,
        2,
        poly(
          ...arc(96, 150, 90, 90, -150, -30),
          ...arc(163.5, 111, 12, 12, -30, 150),
          ...arc(96, 150, 66, 66, -30, -150),
          ...arc(28.5, 111, 12, 12, 30, 210),
        ),
      ),
      F(X, 96, 72),
      L(WHITE, 2, arc(96, 150, 84, 84, -125, -95)),
    ],
    { colors: [RED, BROWN, ORANGE] },
  ),
  sk(
    ['Hotdog', 'Hot Dog'],
    [
      L(BLACK, 2, poly(...arc(36, 72, 10, 10, 90, 270), ...arc(156, 72, 10, 10, 270, 450))),
      F(RED, 96, 70),
      L(BLACK, 2, [24, 76, 168, 76, ...bez(168, 76, 168, 106, 24, 106, 24, 76)]),
      F(SAND, 96, 92),
      L(YELLOW, 2, wave(36, 156, 68, 3, 14)),
    ],
  ),
  sk(
    ['Gurke', 'Essiggurke'],
    [
      L(FOREST, 2, arc(96, 72, 80, 22, 0, 360, -20)),
      F(GREEN, 96, 72),
      [-56, -32, -8, 16, 40, 60].map((d, i) => {
        const [x, y] = at(96, 72, d, -20);
        const [px, py] = at(x, y, i % 2 ? 9 : -9, 70);
        return disc(FOREST, px, py, 2);
      }),
      L(BROWN, 4, [...at(96, 72, 78, -20), ...at(96, 72, 88, -20)]),
    ],
  ),
  sk(
    ['Bonbon', 'Süßigkeit'],
    [
      L(BLACK, 2, circle(96, 72, 24)),
      L(BLACK, 2, poly(73, 72, 38, 50, 46, 72, 38, 94)),
      L(BLACK, 2, poly(119, 72, 154, 50, 146, 72, 154, 94)),
      F(X, 96, 72),
      F(X, 58, 72),
      F(X, 134, 72),
      L(WHITE, 2, arc(96, 72, 16, 16, 200, 300)),
    ],
    { colors: [RED, PINK, PURPLE, ORANGE, GREEN] },
  ),
  sk(
    ['Muffin', 'Cupcake'],
    [
      L(BLACK, 2, poly(...arc(96, 82, 46, 38, 180, 360))),
      L(BLACK, 2, poly(58, 82, 134, 82, 122, 128, 70, 128)),
      F(BROWN, 96, 62),
      F(X, 96, 106),
      [74, 85, 96, 107, 118].map((x) => L(BLACK, 1, [x, 84, 96 + (x - 96) * 0.8, 126])),
      [
        [80, 60],
        [100, 52],
        [116, 66],
        [86, 74],
        [108, 76],
        [68, 72],
      ].map(([x, y]) => disc(BLACK, x, y, 2)),
    ],
    { colors: [PINK, BLUE, YELLOW, RED] },
  ),
  sk(
    ['Teekanne', 'Kanne'],
    [
      L(BLACK, 2, arc(92, 84, 44, 36)),
      L(BLACK, 2, poly(130, 72, 160, 46, 170, 48, 136, 94)),
      F(X, 92, 92),
      F(X, 150, 62),
      L(BLACK, 2, poly(...arc(92, 50, 22, 12, 180, 360))),
      F(X, 92, 43),
      disc(BLACK, 92, 35, 4),
      L(BLACK, 4, arc(58, 84, 18, 20, 90, 270)),
      L(WHITE, 2, arc(92, 84, 30, 24, 200, 250)),
    ],
    { colors: [BLUE, RED, PINK, GREEN, YELLOW] },
  ),
  sk(
    ['Pommes', 'Pommes frites'],
    [
      L(BLACK, 2, poly(56, 70, 136, 70, 124, 132, 68, 132)),
      F(RED, 96, 104),
      [
        [60, 30],
        [74, 20],
        [88, 28],
        [102, 18],
        [116, 26],
      ].flatMap(([x, y]) => [L(ORANGE, 2, rect(x, y, 10, 72 - y)), F(YELLOW, x + 5, y + 8)]),
    ],
  ),
  sk(
    ['Popcorn'],
    [
      L(BLACK, 2, poly(56, 62, 136, 62, 124, 132, 68, 132)),
      [1, 2, 3, 4].map((i) => L(BLACK, 2, [56 + 16 * i, 62, 68 + 11.2 * i, 132])),
      F(RED, 69, 100),
      F(RED, 96, 100),
      F(RED, 123, 100),
      L(ORANGE, 2, cloud(96, 62, 46, 22, 6)),
      F(YELLOW, 96, 50),
      L(ORANGE, 1, arc(78, 50, 5, 4, 180, 360)),
      L(ORANGE, 1, arc(110, 46, 5, 4, 180, 360)),
    ],
  ),
  sk(
    ['Mais', 'Maiskolben'],
    moved(
      [
        L(ORANGE, 2, arc(96, 60, 20, 50)),
        F(YELLOW, 96, 60),
        [24, 33, 42, 51, 60, 69, 78, 87, 96].map((y) => {
          const w = 20 * Math.sqrt(1 - ((y - 60) / 50) ** 2) - 2;
          return L(ORANGE, 1, [96 - w, y, 96 + w, y]);
        }),
        [-10, 0, 10].map((dx) => {
          const h = 50 * Math.sqrt(1 - (dx / 20) ** 2) - 3;
          return L(ORANGE, 1, [96 + dx, 60 - h, 96 + dx, 60 + h]);
        }),
        L(
          FOREST,
          2,
          poly(...bez(96, 136, 70, 120, 66, 90, 72, 70), ...bez(72, 70, 80, 96, 86, 116, 96, 136)),
        ),
        F(GREEN, 77, 105),
        L(
          FOREST,
          2,
          poly(
            ...bez(96, 136, 122, 120, 126, 90, 120, 70),
            ...bez(120, 70, 112, 96, 106, 116, 96, 136),
          ),
        ),
        F(GREEN, 115, 105),
      ].flat(),
      -25,
    ),
  ),
  sk(
    ['Paprika'],
    [
      L(
        BLACK,
        2,
        poly(
          ...bez(96, 34, 62, 22, 44, 60, 56, 100),
          ...bez(56, 100, 64, 130, 88, 128, 96, 118),
          ...bez(96, 118, 104, 128, 128, 130, 136, 100),
          ...bez(136, 100, 148, 60, 130, 22, 96, 34),
        ),
      ),
      F(X, 76, 70),
      L(BLACK, 1, bez(96, 44, 92, 70, 92, 96, 96, 116)),
      L(WHITE, 2, bez(66, 56, 62, 70, 62, 82, 66, 92)),
      L(FOREST, 4, [96, 34, 96, 20, 106, 12]),
    ],
    { colors: [RED, YELLOW, GREEN, ORANGE] },
  ),
  sk(
    ['Brokkoli'],
    [
      L(FOREST, 2, poly(84, 72, 80, 130, 112, 130, 108, 72)),
      F(GREEN, 96, 110),
      L(FOREST, 2, cloud(96, 74, 50, 40, 5)),
      F(FOREST, 96, 50),
      [
        [70, 52],
        [96, 40],
        [120, 52],
        [84, 62],
        [110, 64],
      ].map(([x, y]) => L(GREEN, 1, arc(x, y, 7, 5, 180, 360))),
    ],
  ),
  sk(
    ['Kartoffel'],
    [
      L(BROWN, 2, arc(96, 72, 54, 34, 0, 360, -10)),
      F(SAND, 96, 72),
      [
        [70, 60],
        [104, 56],
        [126, 76],
        [88, 86],
        [60, 82],
      ].map(([x, y]) => L(BROWN, 2, arc(x, y, 3, 2, 180, 360))),
    ],
  ),
  sk(
    ['Zwiebel'],
    [
      L(
        BROWN,
        2,
        poly(
          ...bez(96, 24, 104, 44, 142, 60, 142, 92),
          ...bez(142, 92, 142, 124, 50, 124, 50, 92),
          ...bez(50, 92, 50, 60, 88, 44, 96, 24),
        ),
      ),
      F(X, 96, 90),
      L(BROWN, 1, bez(96, 30, 118, 54, 128, 80, 112, 116)),
      L(BROWN, 1, bez(96, 30, 74, 54, 64, 80, 80, 116)),
      L(BROWN, 1, [96, 30, 96, 118]),
      [84, 92, 100, 108].map((x) => L(BROWN, 2, [x, 118, x + (x - 96) / 2, 130])),
      L(GREEN, 4, [96, 24, 92, 8]),
      L(GREEN, 4, [96, 24, 104, 10]),
    ],
    { colors: [SAND, PURPLE, ORANGE] },
  ),
  sk(
    ['Schokolade', 'Tafel Schokolade'],
    [
      L(BLACK, 2, rect(48, 20, 96, 100)),
      L(BLACK, 2, [48, 84, 144, 84]),
      F(BROWN, 96, 50),
      F(X, 96, 102),
      [80, 112].map((x) => L(BLACK, 1, [x, 20, x, 84])),
      [42, 63].map((y) => L(BLACK, 1, [48, y, 144, y])),
      L(WHITE, 2, [64, 102, 128, 102]),
    ],
    { colors: [RED, PURPLE, BLUE] },
  ),
  sk(
    ['Spaghetti', 'Nudeln'],
    [
      L(BLACK, 2, arc(96, 88, 76, 30)),
      L(BLACK, 2, arc(96, 88, 56, 20)),
      F(X, 96, 63),
      [0, 1, 2, 3, 4, 5].map((i) =>
        L(YELLOW, 2, wave(54 + (i % 2) * 6, 138 - (i % 2) * 6, 76 + i * 4, 4, 14 + i)),
      ),
      disc(RED, 96, 86, 14),
      disc(BROWN, 86, 84, 4),
      disc(BROWN, 104, 88, 4),
      L(GREY, 4, [130, 92, 160, 40]),
    ],
    { colors: [BLUE, CYAN, YELLOW] },
  ),
  sk(
    ['Suppe', 'Eintopf'],
    [
      L(BLACK, 2, poly(...arc(96, 64, 56, 54, 0, 180))),
      F(X, 96, 90),
      L(BLACK, 4, [36, 64, 156, 64]),
      L(SILVER, 4, [120, 60, 154, 18]),
      L(SILVER, 2, wavy(72, 18, 50, 3, 12)),
      L(SILVER, 2, wavy(92, 12, 50, 3, 12)),
      L(WHITE, 2, [52, 80, 60, 100]),
    ],
    { colors: [RED, BLUE, YELLOW, GREEN] },
  ),
  sk(
    ['Honig', 'Honigglas'],
    [
      L(BLACK, 2, rect(56, 46, 80, 84)),
      F(ORANGE, 96, 90),
      L(BLACK, 2, rect(52, 30, 88, 16)),
      F(BROWN, 96, 38),
      L(
        YELLOW,
        4,
        [
          58, 48, 62, 62, 70, 66, 78, 56, 86, 66, 94, 58, 102, 64, 110, 54, 118, 66, 126, 56, 134,
          48,
        ],
      ),
      L(WHITE, 2, [66, 80, 66, 116]),
      disc(YELLOW, 150, 24, 7),
      L(BLACK, 2, [146, 18, 146, 30]),
      L(BLACK, 2, [152, 18, 152, 30]),
      L(CYAN, 2, arc(146, 12, 6, 5, 180, 360)),
      L(CYAN, 2, arc(156, 12, 6, 5, 180, 360)),
    ],
  ),
  sk(
    ['Bier'],
    [
      L(BLACK, 2, rect(58, 40, 64, 92)),
      F(YELLOW, 90, 90),
      L(BLACK, 4, [122, 58, 146, 58, 146, 110, 122, 110]),
      L(GREY, 2, cloud(90, 42, 38, 16, 5)),
      [70, 86, 102].map((x) => L(WHITE, 2, circle(x, 104 - (x % 3) * 8, 3))),
    ],
  ),
  sk(
    ['Wein', 'Weinglas', 'Rotwein'],
    [
      L(BLACK, 2, arc(96, 40, 30, 36, 0, 180)),
      L(BLACK, 2, [66, 40, 66, 16, 126, 16, 126, 40]),
      L(BLACK, 2, [66, 46, 126, 46]),
      F(X, 96, 60),
      L(BLACK, 2, [96, 76, 96, 122]),
      L(BLACK, 2, arc(96, 126, 26, 6)),
      L(WHITE, 2, [76, 54, 80, 66]),
    ],
    { colors: [RED, PURPLE] },
  ),
  sk(
    ['Cocktail'],
    [
      L(BLACK, 2, poly(48, 30, 144, 30, 96, 84)),
      L(BLACK, 2, [56, 40, 136, 40]),
      F(X, 96, 56),
      L(BLACK, 2, [96, 84, 96, 124]),
      L(BLACK, 4, [70, 126, 122, 126]),
      L(RED, 4, [112, 36, 140, 4]),
      L(BLACK, 2, circle(60, 28, 12)),
      F(YELLOW, 60, 24),
      L(BLACK, 1, [60, 16, 60, 40]),
      disc(RED, 104, 36, 5),
    ],
    { colors: [PINK, ORANGE, CYAN, YELLOW] },
  ),
  sk(
    ['Vulkan'],
    [
      L(BLACK, 2, poly(80, 46, 112, 46, 120, 74, 106, 64, 96, 86, 88, 62, 74, 70)),
      L(BLACK, 2, poly(28, 130, 78, 46, 114, 46, 164, 130)),
      F(BROWN, 60, 116),
      F(RED, 96, 56),
      L(RED, 4, [74, 70, 64, 100]),
      L(RED, 4, [120, 74, 130, 104]),
      L(GREY, 2, cloud(82, 30, 22, 12, 3)),
      F(SILVER, 82, 24),
      L(GREY, 2, cloud(116, 18, 18, 10, 3)),
      F(SILVER, 116, 13),
    ],
  ),
  // ---------------------------------------------------------------- round 2: clothes
  sk(
    ['Kleid', 'Sommerkleid'],
    [
      L(
        BLACK,
        2,
        poly(
          80,
          8,
          88,
          8,
          96,
          20,
          104,
          8,
          112,
          8,
          110,
          34,
          106,
          56,
          140,
          128,
          52,
          128,
          86,
          56,
          82,
          34,
        ),
      ),
      F(X, 96, 90),
      L(WHITE, 4, [86, 56, 106, 56]),
      L(BLACK, 1, [90, 62, 78, 124]),
      L(BLACK, 1, [102, 62, 114, 124]),
    ],
    { colors: [RED, PINK, BLUE, PURPLE, YELLOW] },
  ),
  sk(
    ['Rock', 'Minirock'],
    [
      L(BLACK, 2, rect(66, 22, 60, 10)),
      L(BLACK, 2, poly(66, 32, 126, 32, 156, 116, 36, 116)),
      F(X, 96, 27),
      F(X, 96, 74),
      L(BLACK, 1, [78, 34, 66, 114]),
      L(BLACK, 1, [96, 34, 96, 114]),
      L(BLACK, 1, [114, 34, 126, 114]),
      disc(WHITE, 116, 27, 2),
    ],
    { colors: [RED, BLUE, PINK, PURPLE, GREEN] },
  ),
  sk(
    ['Hose', 'Jeans'],
    [
      L(BLACK, 2, poly(62, 14, 130, 14, 136, 128, 104, 128, 96, 60, 88, 128, 56, 128)),
      F(X, 96, 34),
      L(BLACK, 2, [61, 24, 131, 24]),
      L(BLACK, 1, [96, 24, 96, 50]),
      L(BLACK, 1, [66, 26, 76, 36]),
      L(BLACK, 1, [126, 26, 116, 36]),
      disc(YELLOW, 96, 19, 2),
    ],
    { colors: [BLUE, NAVY, BROWN, GREY, GREEN] },
  ),
  sk(
    ['Schuh', 'Turnschuh', 'Sportschuh'],
    [
      L(BLACK, 2, poly(30, 60, 70, 60, 82, 74, 140, 86, 164, 96, 166, 116, 30, 116)),
      L(BLACK, 2, [29, 104, 167, 104]),
      F(X, 60, 86),
      L(WHITE, 2, [86, 82, 94, 76]),
      L(WHITE, 2, [98, 85, 106, 79]),
      L(WHITE, 2, [110, 88, 118, 82]),
      L(WHITE, 4, [44, 92, 70, 96]),
    ],
    { colors: [RED, BLUE, GREEN, ORANGE, PURPLE] },
  ),
  sk(
    ['Stiefel', 'Gummistiefel', 'Nikolausstiefel'],
    [
      L(BLACK, 2, poly(60, 10, 104, 10, 104, 92, 150, 104, 158, 132, 56, 132)),
      L(BLACK, 2, [54, 122, 157, 122]),
      L(BLACK, 2, [58, 26, 106, 26]),
      F(X, 80, 60),
      F(BLACK, 100, 127),
    ],
    { colors: [RED, GREEN, YELLOW, BLUE, BROWN] },
  ),
  sk(
    ['Pullover', 'Pulli', 'Sweatshirt'],
    [
      L(
        BLACK,
        2,
        poly(
          82,
          30,
          110,
          30,
          126,
          38,
          150,
          92,
          136,
          98,
          126,
          62,
          126,
          120,
          66,
          120,
          66,
          62,
          56,
          98,
          42,
          92,
          66,
          38,
        ),
      ),
      F(X, 96, 80),
      L(BLACK, 2, arc(96, 30, 14, 6, 0, 180)),
      L(BLACK, 2, [66, 112, 126, 112]),
      L(WHITE, 4, [68, 74, 124, 74]),
    ],
    { colors: [RED, GREEN, BLUE, PURPLE, ORANGE] },
  ),
  sk(
    ['Handschuh', 'Handschuhe', 'Fäustling'],
    [
      L(
        BLACK,
        2,
        poly(
          64,
          130,
          64,
          64,
          ...bez(64, 64, 62, 18, 128, 18, 128, 64),
          140,
          50,
          152,
          56,
          148,
          70,
          130,
          98,
          128,
          130,
        ),
      ),
      L(BLACK, 2, [63, 112, 130, 112]),
      F(X, 96, 70),
      [72, 80, 88, 96, 104, 112, 120].map((x) => L(GREY, 1, [x, 114, x, 128])),
    ],
    { colors: [RED, BLUE, GREEN, PURPLE, ORANGE] },
  ),
  sk(
    ['Ring', 'Ehering', 'Verlobungsring'],
    [
      L(ORANGE, 2, circle(96, 88, 38)),
      L(ORANGE, 2, circle(96, 88, 28)),
      F(YELLOW, 96, 55),
      L(GREY, 2, [86, 44, 88, 51]),
      L(GREY, 2, [106, 44, 104, 51]),
      L(BLACK, 2, poly(80, 44, 112, 44, 120, 34, 108, 22, 84, 22, 72, 34)),
      F(CYAN, 96, 38),
      L(BLACK, 1, [72, 34, 120, 34]),
      L(BLACK, 1, [84, 22, 96, 44, 108, 22]),
      L(GREY, 2, [136, 10, 136, 26]),
      L(GREY, 2, [128, 18, 144, 18]),
    ],
  ),
  sk(
    ['Knopf'],
    [
      L(BLACK, 2, circle(96, 72, 44)),
      L(BLACK, 2, circle(96, 72, 34)),
      [
        [84, 60],
        [108, 60],
        [84, 84],
        [108, 84],
      ].map(([x, y]) => L(BLACK, 2, circle(x, y, 6))),
      F(X, 96, 33),
      F(X, 96, 72),
      L(WHITE, 2, [84, 60, 108, 84]),
      L(WHITE, 2, [108, 60, 84, 84]),
    ],
    { colors: [RED, BLUE, BROWN, PURPLE, GREEN] },
  ),
  sk(
    ['Fliege'],
    [
      L(BLACK, 2, poly(96, 72, 40, 42, 34, 72, 40, 102)),
      L(BLACK, 2, poly(96, 72, 152, 42, 158, 72, 152, 102)),
      F(X, 60, 72),
      F(X, 132, 72),
      L(BLACK, 1, [48, 56, 76, 68]),
      L(BLACK, 1, [48, 88, 76, 76]),
      L(BLACK, 1, [144, 56, 116, 68]),
      L(BLACK, 1, [144, 88, 116, 76]),
      disc(X, 96, 72, 11),
      L(BLACK, 2, circle(96, 72, 11)),
    ],
    { colors: [RED, BLUE, PURPLE, PINK, GREEN] },
  ),
  sk(
    ['Armbanduhr'],
    [
      L(BLACK, 2, rect(82, 4, 28, 40)),
      F(X, 96, 20),
      L(BLACK, 2, rect(82, 100, 28, 40)),
      F(X, 96, 124),
      L(BLACK, 2, circle(96, 72, 30)),
      L(BLACK, 2, circle(96, 72, 22)),
      F(SILVER, 70, 72),
      [0, 90, 180, 270].map((d) => L(BLACK, 2, ray(96, 72, 15, 19, d))),
      L(BLACK, 2, [96, 72, 96, 58]),
      L(BLACK, 2, [96, 72, 106, 78]),
      disc(BLACK, 96, 114, 2),
      disc(BLACK, 96, 124, 2),
    ],
    { colors: [BROWN, BLACK, BLUE, RED] },
  ),
  sk(
    ['Baseballkappe', 'Kappe', 'Basecap'],
    [
      L(BLACK, 2, poly(...arc(86, 84, 48, 46, 180, 360))),
      F(X, 86, 64),
      L(BLACK, 2, poly(134, 84, 180, 92, 176, 100, 132, 94)),
      F(X, 154, 92),
      disc(BLACK, 86, 38, 3),
      L(BLACK, 1, bez(60, 84, 62, 60, 74, 44, 86, 38)),
      L(BLACK, 1, bez(112, 84, 110, 60, 98, 44, 86, 38)),
    ],
    { colors: [RED, BLUE, GREEN, ORANGE] },
  ),
  sk(
    ['Strohhut', 'Sonnenhut', 'Hut'],
    [
      L(BROWN, 2, arc(96, 96, 84, 20)),
      L(BROWN, 2, bez(56, 96, 56, 40, 136, 40, 136, 96)),
      F(YELLOW, 96, 66),
      F(YELLOW, 24, 96),
      L(RED, 4, [59, 74, 133, 74]),
    ],
  ),
  // ---------------------------------------------------------------- round 2: animals and plants
  sk(
    ['Hai', 'Haifisch'],
    [
      L(
        BLACK,
        2,
        poly(
          ...bez(16, 80, 36, 62, 64, 56, 80, 55),
          96,
          22,
          110,
          54,
          ...bez(110, 54, 128, 56, 142, 62, 150, 72),
          176,
          46,
          168,
          80,
          178,
          110,
          150,
          86,
          ...bez(150, 86, 118, 104, 52, 104, 16, 80),
        ),
      ),
      F(GREY, 90, 76),
      L(BLACK, 2, poly(70, 94, 62, 118, 96, 96)),
      F(GREY, 70, 106),
      disc(BLACK, 40, 72, 3),
      [56, 62, 68].map((x) => L(BLACK, 1, [x, 70, x - 2, 84])),
      L(BLACK, 2, [22, 86, 34, 90, 44, 88]),
      L(BLUE, 2, wave(10, 180, 132, 3, 24)),
    ],
  ),
  sk(
    ['Krabbe', 'Krebs'],
    [
      L(BLACK, 2, arc(96, 88, 38, 24)),
      F(RED, 96, 88),
      [0, 1, 2].flatMap((i) => [
        L(RED, 4, [64, 92 + i * 6, 46, 98 + i * 9, 38, 110 + i * 8]),
        L(RED, 4, [128, 92 + i * 6, 146, 98 + i * 9, 154, 110 + i * 8]),
      ]),
      L(RED, 4, [70, 76, 52, 56]),
      L(RED, 4, [122, 76, 140, 56]),
      L(BLACK, 2, poly(...arc(46, 44, 14, 14, -20, 250), 46, 44)),
      L(BLACK, 2, poly(...arc(146, 44, 14, 14, 290, 560), 146, 44)),
      F(RED, 40, 50),
      F(RED, 152, 50),
      L(BLACK, 2, [86, 66, 82, 52]),
      L(BLACK, 2, [106, 66, 110, 52]),
      disc(BLACK, 82, 50, 3),
      disc(BLACK, 110, 50, 3),
      L(BLACK, 2, arc(96, 92, 10, 6, 20, 160)),
    ],
  ),
  sk(
    ['Maus'],
    [
      L(
        BLACK,
        2,
        poly(...bez(30, 98, 56, 62, 118, 56, 148, 90), ...bez(148, 90, 152, 112, 70, 118, 30, 98)),
      ),
      F(GREY, 100, 92),
      L(BLACK, 2, circle(84, 62, 13)),
      F(PINK, 84, 56),
      disc(BLACK, 50, 86, 3),
      disc(PINK, 32, 98, 3),
      L(BLACK, 1, [32, 96, 14, 90]),
      L(BLACK, 1, [32, 100, 14, 106]),
      L(PINK, 2, bez(148, 96, 172, 100, 160, 126, 184, 128)),
      L(PINK, 4, [70, 112, 66, 118]),
      L(PINK, 4, [112, 110, 116, 118]),
    ],
  ),
  sk(
    ['Hase', 'Kaninchen', 'Osterhase'],
    [
      L(BLACK, 2, arc(96, 116, 30, 24)),
      F(X, 96, 116),
      L(BLACK, 2, circle(96, 68, 24)),
      F(X, 96, 70),
      L(BLACK, 2, arc(84, 26, 8, 22)),
      L(BLACK, 2, arc(108, 26, 8, 22)),
      F(X, 84, 22),
      F(X, 108, 22),
      L(PINK, 4, [84, 14, 84, 38]),
      L(PINK, 4, [108, 14, 108, 38]),
      disc(BLACK, 87, 64, 3),
      disc(BLACK, 105, 64, 3),
      disc(PINK, 96, 74, 3),
      L(BLACK, 1, [96, 76, 96, 80]),
      L(BLACK, 1, [90, 76, 70, 72]),
      L(BLACK, 1, [102, 76, 122, 72]),
      L(BLACK, 2, arc(80, 138, 10, 5)),
      L(BLACK, 2, arc(112, 138, 10, 5)),
    ],
    { colors: [SAND, GREY, BROWN] },
  ),
  sk(
    ['Schaf', 'Lamm'],
    [
      [60, 76, 104, 120].map((x) => L(BLACK, 4, [x, 80, x, 110])),
      L(GREY, 2, cloud(88, 80, 46, 30, 5)),
      L(BLACK, 2, arc(158, 64, 11, 15)),
      F(BLACK, 158, 64),
      L(BLACK, 4, [141, 74, 150, 68]),
      L(BLACK, 4, [150, 54, 138, 50]),
      disc(WHITE, 162, 60, 2),
      [
        [66, 64],
        [88, 58],
        [108, 66],
        [78, 72],
      ].map(([x, y]) => L(GREY, 1, arc(x, y, 5, 4, 180, 360))),
      L(GREEN, 2, [30, 112, 176, 112]),
    ],
  ),
  sk(
    ['Igel'],
    (() => {
      const back: number[] = [];
      for (let i = 0; i <= 14; i++)
        back.push(...at(86, 104, i % 2 ? 50 : 38, 180 + (i * 150) / 14));
      return [
        L(BLACK, 2, poly(...back, 158, 100, 150, 108, 118, 112, 48, 108)),
        L(BLACK, 2, [back[28], back[29], 118, 112]),
        F(BROWN, 86, 96),
        F(SAND, 140, 102),
        disc(BLACK, 134, 96, 2),
        disc(BLACK, 157, 100, 3),
        L(BROWN, 4, [70, 110, 70, 118]),
        L(BROWN, 4, [100, 112, 100, 120]),
      ];
    })(),
  ),
  sk(
    ['Frosch'],
    [
      L(BLACK, 2, arc(96, 86, 52, 32)),
      F(GREEN, 96, 96),
      L(BLACK, 2, circle(72, 52, 14)),
      L(BLACK, 2, circle(120, 52, 14)),
      F(GREEN, 72, 44),
      F(GREEN, 120, 44),
      disc(WHITE, 72, 50, 8),
      disc(WHITE, 120, 50, 8),
      disc(BLACK, 72, 50, 4),
      disc(BLACK, 120, 50, 4),
      L(FOREST, 2, arc(96, 86, 32, 16, 20, 160)),
      disc(PINK, 58, 92, 4),
      disc(PINK, 134, 92, 4),
      L(FOREST, 4, [52, 114, 40, 126, 54, 126]),
      L(FOREST, 4, [140, 114, 152, 126, 138, 126]),
    ],
  ),
  sk(
    ['Elefant'],
    [
      L(BLACK, 2, arc(84, 80, 46, 30)),
      F(GREY, 84, 80),
      [
        [50, 64],
        [68, 82],
        [94, 108],
        [112, 124],
      ].flatMap(([a, b]) => leg(GREY, a, b, 90, 128)),
      L(BLACK, 2, arc(124, 62, 16, 22)),
      L(BLACK, 2, circle(136, 60, 24)),
      F(GREY, 150, 56),
      F(GREY, 118, 52),
      L(
        BLACK,
        2,
        poly(
          154,
          70,
          ...bez(154, 70, 170, 80, 176, 100, 168, 122),
          160,
          120,
          ...bez(160, 120, 164, 100, 158, 86, 144, 80),
        ),
      ),
      F(GREY, 166, 100),
      disc(BLACK, 144, 52, 2),
      L(BLACK, 2, [38, 78, 30, 96]),
    ],
  ),
  sk(
    ['Giraffe'],
    [
      L(BLACK, 2, arc(70, 84, 38, 20)),
      F(YELLOW, 70, 84),
      [
        [40, 48],
        [56, 64],
        [80, 88],
        [96, 104],
      ].flatMap(([a, b]) => leg(YELLOW, a, b, 90, 136)),
      L(BLACK, 2, poly(94, 74, 106, 80, 144, 24, 132, 18)),
      F(YELLOW, 122, 44),
      L(BLACK, 2, arc(146, 18, 15, 9, 0, 360, 20)),
      F(YELLOW, 156, 22),
      L(BROWN, 2, [140, 10, 138, 2]),
      L(BROWN, 2, [148, 10, 148, 2]),
      disc(BLACK, 150, 15, 2),
      [
        [54, 80],
        [72, 90],
        [88, 78],
        [64, 72],
        [116, 56],
        [126, 40],
        [132, 30],
      ].map(([x, y]) => disc(BROWN, x, y, 3)),
      L(BLACK, 2, [32, 80, 24, 100]),
    ],
  ),
  sk(
    ['Löwe', 'Löwin'],
    [
      L(BROWN, 2, star(96, 70, 58, 46, 16, 0)),
      L(BROWN, 2, circle(96, 74, 34)),
      F(ORANGE, 96, 20),
      F(YELLOW, 96, 80),
      disc(BLACK, 84, 68, 3),
      disc(BLACK, 108, 68, 3),
      L(BROWN, 4, [91, 80, 101, 80, 96, 86]),
      L(BROWN, 2, [96, 86, 96, 92]),
      L(BROWN, 2, arc(90, 92, 6, 4, 0, 180)),
      L(BROWN, 2, arc(102, 92, 6, 4, 0, 180)),
    ],
  ),
  sk(
    ['Affe', 'Schimpanse'],
    [
      L(BLACK, 2, circle(56, 64, 14)),
      L(BLACK, 2, circle(136, 64, 14)),
      F(SAND, 56, 64),
      F(SAND, 136, 64),
      L(BLACK, 2, circle(96, 60, 36)),
      L(BLACK, 2, arc(96, 72, 26, 22)),
      F(BROWN, 96, 32),
      F(SAND, 96, 76),
      disc(BLACK, 86, 64, 4),
      disc(BLACK, 106, 64, 4),
      disc(BLACK, 92, 78, 1),
      disc(BLACK, 100, 78, 1),
      L(BLACK, 2, arc(96, 84, 10, 5, 20, 160)),
      L(BLACK, 2, [90, 24, 94, 16, 98, 24, 102, 18]),
    ],
  ),
  sk(
    ['Huhn', 'Henne'],
    [
      L(RED, 4, bez(50, 80, 36, 70, 28, 56, 30, 40)),
      L(BROWN, 4, bez(52, 84, 36, 80, 24, 72, 18, 60)),
      L(BLACK, 4, bez(54, 76, 46, 60, 44, 48, 48, 36)),
      L(BLACK, 2, arc(88, 88, 42, 32)),
      F(X, 88, 96),
      L(BLACK, 2, arc(84, 90, 22, 14, 0, 180)),
      L(BLACK, 2, circle(124, 60, 16)),
      F(X, 126, 52),
      L(RED, 2, poly(112, 46, 114, 34, 120, 40, 124, 30, 130, 38, 136, 34, 136, 46)),
      F(RED, 124, 40),
      L(ORANGE, 4, [138, 56, 150, 60, 138, 64]),
      disc(RED, 136, 72, 4),
      disc(BLACK, 128, 54, 2),
      L(ORANGE, 4, [80, 118, 78, 134]),
      L(ORANGE, 4, [98, 118, 100, 134]),
      L(ORANGE, 2, [70, 136, 86, 136]),
      L(ORANGE, 2, [92, 136, 108, 136]),
    ],
    { colors: [SAND, BROWN, ORANGE] },
  ),
  sk(
    ['Hund'],
    [
      L(BLACK, 2, arc(86, 86, 42, 22)),
      F(X, 86, 86),
      [
        [52, 62],
        [68, 78],
        [100, 110],
        [114, 124],
      ].flatMap(([a, b]) => leg(X, a, b, 92, 124)),
      L(X, 4, bez(46, 80, 34, 70, 30, 56, 36, 46)),
      L(BLACK, 2, circle(134, 60, 20)),
      F(X, 140, 56),
      L(BLACK, 2, arc(154, 68, 14, 9)),
      F(X, 162, 68),
      disc(BLACK, 167, 65, 3),
      L(BLACK, 8, [124, 48, 118, 70]),
      disc(BLACK, 140, 54, 2),
      L(BLACK, 1, [156, 75, 148, 77]),
      L(RED, 4, [120, 74, 128, 82]),
    ],
    { colors: [BROWN, SAND, ORANGE, GREY] },
  ),
  sk(
    ['Flamingo'],
    [
      L(BLACK, 2, arc(84, 64, 34, 20, 0, 360, -10)),
      F(PINK, 84, 64),
      L(PINK, 4, bez(112, 54, 132, 40, 118, 20, 132, 12)),
      L(BLACK, 2, circle(138, 14, 7)),
      F(PINK, 138, 14),
      L(BLACK, 4, [144, 14, 154, 22, 150, 28]),
      L(PINK, 2, [84, 84, 84, 138]),
      L(PINK, 2, [84, 108, 70, 98, 76, 120]),
      L(BLACK, 2, [76, 138, 92, 138]),
      L(BLUE, 2, wave(40, 140, 140, 2, 16)),
    ],
  ),
  sk(
    ['Regenwurm', 'Wurm'],
    [
      L(PINK, 8, wave(28, 156, 92, 12, 64)),
      [44, 76, 108, 140].map((x) =>
        L(RED, 2, [
          x,
          92 + 12 * Math.sin(((x - 28) / 64) * Math.PI * 2) - 4,
          x,
          92 + 12 * Math.sin(((x - 28) / 64) * Math.PI * 2) + 4,
        ]),
      ),
      disc(BLACK, 156, 90, 2),
      L(BROWN, 2, wave(10, 182, 120, 2, 20)),
    ],
  ),
  sk(
    ['Tulpe'],
    [
      L(
        FOREST,
        2,
        poly(...bez(96, 136, 72, 124, 62, 104, 64, 86), ...bez(64, 86, 80, 100, 90, 116, 96, 136)),
      ),
      F(GREEN, 77, 111),
      L(
        FOREST,
        2,
        poly(
          ...bez(96, 136, 120, 124, 130, 104, 128, 86),
          ...bez(128, 86, 112, 100, 102, 116, 96, 136),
        ),
      ),
      F(GREEN, 115, 111),
      L(GREEN, 4, [96, 66, 96, 136]),
      L(
        BLACK,
        2,
        poly(
          76,
          28,
          86,
          42,
          96,
          24,
          106,
          42,
          116,
          28,
          ...bez(116, 28, 120, 56, 110, 70, 96, 70),
          ...bez(96, 70, 82, 70, 72, 56, 76, 28),
        ),
      ),
      F(X, 96, 54),
      L(BLACK, 1, [86, 42, 88, 64]),
      L(BLACK, 1, [106, 42, 104, 64]),
    ],
    { colors: [RED, PINK, YELLOW, PURPLE, ORANGE] },
  ),
  sk(
    ['Kleeblatt', 'Glücksklee', 'Klee'],
    [
      [45, 135, 225, 315].flatMap((deg) =>
        moved(
          [L(FOREST, 2, heart(96, 72 - 17 * 1.3, 1.3)), F(GREEN, 96, 72 - 17 * 1.3)],
          deg,
          1,
          96,
          72,
        ),
      ),
      L(FOREST, 4, bez(96, 72, 98, 100, 110, 120, 124, 138)),
    ],
  ),
  sk(
    ['Rose'],
    [
      L(
        FOREST,
        2,
        poly(...bez(96, 120, 76, 112, 66, 96, 70, 84), ...bez(70, 84, 84, 92, 92, 104, 96, 120)),
      ),
      F(GREEN, 80, 100),
      L(FOREST, 4, [96, 70, 96, 138]),
      L(FOREST, 2, [96, 92, 102, 88]),
      L(FOREST, 2, [96, 112, 90, 108]),
      L(
        BLACK,
        2,
        poly(
          ...bez(64, 30, 60, 62, 80, 74, 96, 74),
          ...bez(96, 74, 112, 74, 132, 62, 128, 30),
          ...bez(128, 30, 116, 14, 76, 14, 64, 30),
        ),
      ),
      F(RED, 96, 60),
      L(BLACK, 2, spiral(96, 40, 18, 2, 90)),
      L(BLACK, 1, bez(70, 40, 76, 56, 88, 64, 96, 64)),
      L(BLACK, 1, bez(122, 40, 116, 56, 104, 64, 96, 64)),
    ],
  ),
  // ---------------------------------------------------------------- round 2: things to draw
  sk(
    ['Glocke', 'Kirchenglocke'],
    [
      L(
        BROWN,
        2,
        poly(
          ...bez(96, 22, 70, 22, 66, 50, 64, 80),
          ...bez(64, 80, 62, 100, 48, 108, 44, 114),
          148,
          114,
          ...bez(148, 114, 144, 108, 130, 100, 128, 80),
          ...bez(128, 80, 126, 50, 122, 22, 96, 22),
        ),
      ),
      F(YELLOW, 96, 70),
      L(BROWN, 4, [42, 114, 150, 114]),
      disc(BROWN, 96, 124, 8),
      L(BROWN, 2, circle(96, 15, 6)),
      L(WHITE, 2, bez(78, 34, 74, 54, 74, 76, 70, 96)),
      L(GREY, 2, arc(96, 90, 70, 40, 160, 200)),
      L(GREY, 2, arc(96, 90, 70, 40, -20, 20)),
    ],
  ),
  sk(
    ['Pokal', 'Siegerpokal'],
    [
      L(ORANGE, 2, star(96, 42, 12, 5)),
      L(
        ORANGE,
        2,
        poly(
          58,
          20,
          134,
          20,
          ...bez(134, 20, 134, 58, 116, 72, 96, 72),
          ...bez(96, 72, 76, 72, 58, 58, 58, 20),
        ),
      ),
      F(YELLOW, 70, 30),
      F(ORANGE, 96, 42),
      L(ORANGE, 4, arc(58, 38, 14, 14, 90, 270)),
      L(ORANGE, 4, arc(134, 38, 14, 14, -90, 90)),
      L(ORANGE, 2, rect(90, 72, 12, 22)),
      F(YELLOW, 96, 83),
      L(ORANGE, 2, poly(74, 94, 118, 94, 124, 106, 68, 106)),
      F(YELLOW, 96, 100),
      L(BLACK, 2, rect(62, 106, 68, 18)),
      F(BROWN, 96, 115),
      L(WHITE, 2, [66, 28, 68, 50]),
    ],
  ),
  sk(
    ['Medaille', 'Goldmedaille', 'Orden'],
    [
      L(BLUE, 8, [76, 4, 92, 62]),
      L(RED, 8, [116, 4, 100, 62]),
      L(ORANGE, 2, circle(96, 90, 30)),
      L(ORANGE, 2, star(96, 90, 16, 7)),
      F(YELLOW, 96, 70),
      F(ORANGE, 96, 90),
    ],
  ),
  sk(
    ['Schwert'],
    moved(
      [
        L(BLACK, 2, poly(88, 96, 88, 18, 96, 4, 104, 18, 104, 96)),
        F(SILVER, 96, 50),
        L(GREY, 1, [96, 14, 96, 92]),
        L(BLACK, 2, rect(62, 96, 68, 10)),
        F(YELLOW, 96, 101),
        L(BLACK, 2, rect(90, 106, 12, 26)),
        F(BROWN, 96, 119),
        disc(YELLOW, 96, 136, 6),
        L(BLACK, 2, circle(96, 136, 6)),
      ],
      35,
    ),
  ),
  sk(
    ['Schild', 'Wappen'],
    [
      L(
        BLACK,
        2,
        poly(
          52,
          20,
          140,
          20,
          ...bez(140, 20, 140, 80, 124, 108, 96, 124),
          ...bez(96, 124, 68, 108, 52, 80, 52, 20),
        ),
      ),
      F(X, 96, 50),
      L(YELLOW, 8, [96, 30, 96, 110]),
      L(YELLOW, 8, [64, 56, 128, 56]),
    ],
    { colors: [BLUE, RED, GREEN, PURPLE] },
  ),
  sk(
    ['Saturn', 'Planet'],
    [
      L(BROWN, 2, circle(96, 72, 30)),
      F(SAND, 96, 72),
      L(ORANGE, 2, [70, 60, 122, 60]),
      L(ORANGE, 2, [70, 82, 122, 82]),
      L(BROWN, 4, arc(96, 72, 74, 18, 0, 180, -12)),
      L(BROWN, 4, arc(96, 72, 74, 18, 180, 196, -12)),
      L(BROWN, 4, arc(96, 72, 74, 18, 344, 360, -12)),
      [
        [24, 24],
        [170, 30],
        [160, 120],
        [30, 118],
      ].map(([x, y]) => disc(YELLOW, x, y, 2)),
    ],
  ),
  sk(
    ['Globus', 'Weltkugel', 'Erde'],
    [
      L(NAVY, 2, circle(96, 62, 44)),
      L(FOREST, 2, poly(70, 36, 88, 30, 98, 42, 88, 56, 94, 72, 82, 84, 70, 72, 64, 52)),
      L(FOREST, 2, poly(108, 60, 126, 52, 134, 68, 124, 90, 110, 84)),
      F(BLUE, 96, 98),
      F(GREEN, 78, 56),
      F(GREEN, 120, 70),
      L(BROWN, 4, arc(96, 62, 52, 52, 100, 260)),
      L(BROWN, 4, [96, 114, 96, 128]),
      L(BROWN, 4, [74, 130, 118, 130]),
    ],
  ),
  sk(
    ['Laptop', 'Computer', 'Notebook'],
    [
      L(BLACK, 2, rect(48, 16, 96, 66)),
      L(BLACK, 2, rect(56, 24, 80, 50)),
      F(GREY, 52, 50),
      F(CYAN, 96, 50),
      L(WHITE, 2, [64, 34, 100, 34]),
      L(WHITE, 2, [64, 42, 116, 42]),
      L(WHITE, 2, [64, 50, 92, 50]),
      L(BLACK, 2, poly(48, 82, 144, 82, 164, 112, 28, 112)),
      F(SILVER, 40, 106),
      L(GREY, 2, [52, 88, 140, 88]),
      L(GREY, 2, [48, 94, 144, 94]),
      L(GREY, 2, rect(80, 100, 32, 8)),
    ],
  ),
  sk(
    ['Spiegel', 'Handspiegel'],
    [
      L(BLACK, 2, arc(96, 56, 38, 48)),
      L(BLACK, 2, arc(96, 56, 30, 40)),
      F(X, 96, 12),
      F(CYAN, 96, 56),
      L(WHITE, 2, [80, 40, 96, 24]),
      L(WHITE, 2, [82, 56, 108, 30]),
      L(BLACK, 2, rect(90, 104, 12, 36)),
      F(X, 96, 122),
    ],
    { colors: [PINK, PURPLE, BROWN, YELLOW] },
  ),
  sk(
    ['Kissen', 'Kopfkissen'],
    [
      L(
        BLACK,
        2,
        poly(
          ...bez(40, 36, 76, 46, 116, 46, 152, 36),
          ...bez(152, 36, 144, 60, 144, 84, 152, 108),
          ...bez(152, 108, 116, 98, 76, 98, 40, 108),
          ...bez(40, 108, 48, 84, 48, 60, 40, 36),
        ),
      ),
      F(X, 96, 72),
      [
        [70, 60],
        [96, 72],
        [122, 60],
        [70, 86],
        [122, 86],
      ].map(([x, y]) => disc(WHITE, x, y, 3)),
    ],
    { colors: [PINK, BLUE, PURPLE, YELLOW, GREEN] },
  ),
  sk(
    ['Tafel', 'Schultafel', 'Kreidetafel'],
    [
      L(BLACK, 2, rect(24, 14, 144, 80)),
      L(BLACK, 2, rect(32, 22, 128, 64)),
      F(BROWN, 28, 56),
      F(FOREST, 96, 56),
      L(WHITE, 2, [46, 42, 52, 36, 52, 64]),
      L(WHITE, 2, [62, 50, 76, 50]),
      L(WHITE, 2, [69, 43, 69, 57]),
      L(WHITE, 2, [84, 42, 90, 36, 90, 64]),
      L(WHITE, 2, [100, 46, 114, 46]),
      L(WHITE, 2, [100, 54, 114, 54]),
      L(WHITE, 2, [122, 40, 128, 36, 136, 38, 138, 44, 124, 64, 140, 64]),
      L(BROWN, 4, [40, 94, 30, 134]),
      L(BROWN, 4, [152, 94, 162, 134]),
    ],
  ),
  sk(
    ['Lagerfeuer', 'Feuer', 'Osterfeuer'],
    [
      L(
        RED,
        2,
        poly(
          ...bez(60, 112, 48, 82, 76, 62, 74, 30),
          ...bez(74, 30, 88, 50, 92, 40, 96, 6),
          ...bez(96, 6, 108, 40, 112, 30, 122, 36),
          ...bez(122, 36, 124, 60, 144, 82, 132, 112),
        ),
      ),
      L(
        ORANGE,
        2,
        poly(
          ...bez(78, 112, 70, 92, 86, 82, 88, 60),
          ...bez(88, 60, 98, 76, 104, 70, 108, 58),
          ...bez(108, 58, 116, 80, 124, 96, 116, 112),
        ),
      ),
      F(ORANGE, 66, 100),
      F(YELLOW, 98, 100),
      L(BROWN, 8, [44, 128, 148, 108]),
      L(BROWN, 8, [48, 108, 150, 128]),
      disc(GREY, 34, 130, 6),
      disc(GREY, 160, 130, 6),
    ],
  ),
  sk(
    ['Skateboard'],
    [
      L(BLACK, 2, poly(...arc(40, 70, 10, 10, 90, 270), ...arc(152, 70, 10, 10, 270, 450))),
      F(X, 96, 70),
      L(YELLOW, 4, [56, 70, 136, 70]),
      wheel(60, 89, 9),
      wheel(132, 89, 9),
    ],
    { colors: [RED, BLUE, GREEN, PURPLE, ORANGE] },
  ),
  sk(
    ['Sternschnuppe', 'Komet'],
    [
      L(ORANGE, 2, star(132, 48, 26, 11)),
      F(YELLOW, 132, 48),
      L(YELLOW, 4, [112, 66, 30, 120]),
      L(ORANGE, 2, [108, 56, 24, 100]),
      L(ORANGE, 2, [120, 74, 52, 134]),
      [
        [40, 30],
        [170, 110],
        [160, 18],
        [80, 20],
      ].map(([x, y]) => disc(YELLOW, x, y, 2)),
    ],
  ),
  sk(
    ['Tornado', 'Wirbelsturm'],
    [
      [0, 4, -4, 6, -2, 4, 0, -4].map((dx, i) =>
        L(GREY, 2, arc(96 + dx + i * 2, 16 + i * 15, 60 - i * 7, 7 - i * 0.5, 160, 380)),
      ),
      L(GREY, 2, [110, 126, 104, 140]),
      disc(BROWN, 40, 110, 3),
      disc(BROWN, 150, 60, 3),
      L(BROWN, 2, [30, 80, 38, 72]),
      L(BROWN, 2, [160, 96, 168, 104]),
    ],
  ),
  sk(
    ['Pinsel', 'Malen'],
    moved(
      [
        L(BLACK, 2, rect(88, 66, 16, 72)),
        F(BROWN, 96, 100),
        L(BLACK, 2, rect(86, 48, 20, 18)),
        F(SILVER, 96, 57),
        L(
          BLACK,
          2,
          poly(
            86,
            48,
            ...bez(86, 48, 84, 32, 90, 18, 96, 6),
            ...bez(96, 6, 102, 18, 108, 32, 106, 48),
          ),
        ),
        F(X, 96, 34),
        L(BLACK, 1, [86, 54, 106, 54]),
      ],
      35,
    ),
    { colors: [RED, BLUE, GREEN, YELLOW, PURPLE] },
  ),
  sk(
    ['Gießkanne'],
    [
      L(BLACK, 2, poly(50, 56, 120, 56, 124, 120, 46, 120)),
      F(X, 84, 90),
      L(BLACK, 2, poly(121, 90, 164, 46, 170, 52, 123, 106)),
      F(X, 140, 78),
      L(BLACK, 4, [160, 40, 176, 56]),
      L(BLACK, 4, arc(86, 56, 28, 24, 180, 360)),
      L(WHITE, 4, [52, 80, 120, 80]),
      L(BLUE, 2, [178, 62, 182, 72]),
      L(BLUE, 2, [172, 66, 174, 78]),
      L(BLUE, 2, [184, 56, 188, 64]),
    ],
    { colors: [GREEN, BLUE, RED, ORANGE] },
  ),
  sk(['Burg', 'Schloss', 'Ritterburg'], castle(GREY)),
  sk(['Sandburg'], [castle(SAND), L(BLUE, 2, wave(10, 182, 138, 3, 24))]),
  sk(
    ['Traktor', 'Trecker'],
    [
      wheel(64, 104, 30),
      wheel(150, 112, 20),
      L(BLACK, 2, poly(40, 90, 40, 24, 94, 24, 94, 62, 166, 62, 170, 90)),
      L(BLACK, 2, rect(50, 32, 36, 24)),
      F(X, 130, 76),
      F(CYAN, 68, 44),
      L(BLACK, 4, [150, 62, 150, 46]),
      L(BLACK, 4, [36, 24, 98, 24]),
    ],
    { colors: [RED, GREEN, BLUE] },
  ),
  sk(
    ['Feuerwehrauto', 'Feuerwehr'],
    [
      L(BLACK, 2, poly(20, 104, 20, 56, 124, 56, 124, 36, 156, 36, 172, 70, 172, 104)),
      L(BLACK, 2, poly(130, 42, 152, 42, 162, 66, 130, 66)),
      F(RED, 60, 80),
      F(CYAN, 142, 54),
      L(SILVER, 2, [24, 48, 116, 48]),
      L(SILVER, 2, [24, 40, 116, 40]),
      [32, 48, 64, 80, 96, 112].map((x) => L(SILVER, 2, [x, 40, x, 48])),
      L(BLUE, 4, rect(136, 28, 10, 6)),
      L(WHITE, 4, [28, 80, 112, 80]),
      wheel(48, 106, 14),
      wheel(146, 106, 14),
    ],
  ),
  sk(
    ['Hubschrauber', 'Helikopter'],
    [
      L(BLACK, 2, arc(80, 80, 40, 28)),
      L(BLACK, 2, circle(64, 74, 14)),
      F(X, 100, 84),
      F(CYAN, 64, 74),
      L(BLACK, 2, poly(116, 72, 176, 66, 176, 76, 118, 90)),
      F(X, 150, 75),
      L(BLACK, 4, [176, 56, 176, 86]),
      L(BLACK, 4, [80, 52, 80, 40]),
      L(BLACK, 4, [24, 40, 140, 40]),
      L(BLACK, 2, [64, 106, 60, 118]),
      L(BLACK, 2, [96, 106, 100, 118]),
      L(BLACK, 4, [44, 118, 116, 118]),
    ],
    { colors: [RED, BLUE, YELLOW, GREEN] },
  ),
  sk(
    ['U-Boot', 'Unterseeboot'],
    [
      L(BLACK, 2, arc(92, 84, 68, 24)),
      F(X, 92, 96),
      L(BLACK, 2, rect(76, 46, 34, 20)),
      F(X, 92, 54),
      L(BLACK, 4, [100, 46, 100, 28, 114, 28]),
      [60, 92, 124].flatMap((x) => [disc(CYAN, x, 84, 6), L(BLACK, 2, circle(x, 84, 6))]),
      L(BLACK, 4, [24, 72, 24, 96]),
      L(BLUE, 2, circle(170, 56, 4)),
      L(BLUE, 2, circle(178, 42, 3)),
      L(BLUE, 2, circle(166, 28, 5)),
    ],
    { colors: [YELLOW, ORANGE, GREY, RED] },
  ),
  sk(
    ['Kanu', 'Paddelboot', 'Kajak'],
    [
      L(BLACK, 2, poly(20, 76, 172, 76, ...bez(172, 76, 150, 104, 42, 104, 20, 76))),
      F(X, 96, 88),
      L(BLACK, 1, [34, 82, 158, 82]),
      L(BROWN, 4, [128, 24, 84, 116]),
      L(BLACK, 2, arc(80, 124, 7, 14, 0, 360, 25)),
      F(BROWN, 80, 124),
      L(BLUE, 2, wave(8, 70, 108, 3, 24)),
      L(BLUE, 2, wave(96, 184, 108, 3, 24)),
    ],
    { colors: [RED, ORANGE, GREEN, YELLOW] },
  ),
  sk(
    ['Roller', 'Tretroller', 'Scooter'],
    [
      wheel(44, 116, 14),
      wheel(150, 116, 14),
      L(X, 8, [52, 104, 148, 104]),
      L(X, 4, [150, 116, 136, 22]),
      L(BLACK, 4, [122, 22, 150, 22]),
    ],
    { colors: [RED, BLUE, GREEN, PINK] },
  ),
  sk(
    ['Einkaufswagen'],
    [
      L(GREY, 2, poly(40, 40, 164, 40, 150, 96, 56, 96)),
      [62, 84, 106, 128, 150].map((x) => L(GREY, 1, [x, 40, x - 4 + (x - 106) * -0.04, 96])),
      [54, 68, 82].map((y) => L(GREY, 1, [40 + (y - 40) * 0.29, y, 164 - (y - 40) * 0.25, y])),
      L(GREY, 4, [40, 40, 24, 22, 12, 22]),
      L(GREY, 4, [56, 96, 64, 116, 150, 116]),
      wheel(68, 124, 7),
      wheel(140, 124, 7),
    ],
  ),
  sk(
    ['Hundehütte'],
    [
      L(BLACK, 2, rect(48, 68, 96, 60)),
      L(BLACK, 2, [76, 128, 76, 100, ...arc(96, 100, 20, 20, 180, 360), 116, 128]),
      F(X, 60, 90),
      F(BLACK, 96, 114),
      L(BLACK, 2, poly(36, 72, 96, 22, 156, 72)),
      F(BROWN, 96, 52),
    ],
    { colors: [RED, BLUE, GREEN] },
  ),
  sk(
    ['Vogelhaus', 'Vogelhäuschen'],
    [
      L(BROWN, 8, [96, 106, 96, 140]),
      L(BLACK, 2, rect(64, 58, 64, 48)),
      L(BLACK, 2, circle(96, 80, 9)),
      F(X, 74, 70),
      F(BLACK, 96, 80),
      L(BLACK, 2, poly(52, 62, 96, 24, 140, 62)),
      F(BROWN, 96, 46),
      L(BROWN, 4, [88, 96, 104, 96]),
    ],
    { colors: [YELLOW, BLUE, GREEN, RED] },
  ),
  sk(
    ['Fußabdruck', 'Fußspur'],
    moved(
      [
        L(
          BLACK,
          2,
          poly(
            ...bez(96, 136, 70, 136, 66, 100, 72, 76),
            ...bez(72, 76, 78, 50, 84, 42, 100, 42),
            ...bez(100, 42, 120, 42, 124, 70, 118, 96),
            ...bez(118, 96, 114, 116, 122, 136, 96, 136),
          ),
        ),
        F(X, 96, 90),
        disc(X, 110, 24, 8),
        disc(X, 92, 22, 6),
        disc(X, 78, 26, 5),
        disc(X, 68, 34, 4),
        disc(X, 62, 44, 4),
      ],
      15,
    ),
    { colors: [BROWN, BLACK, GREY] },
  ),
  sk(
    ['Totenkopf', 'Schädel'],
    [
      L(BLACK, 2, poly(...arc(96, 60, 44, 44, 130, 410), 118, 120, 74, 120)),
      L(BLACK, 2, circle(78, 62, 11)),
      L(BLACK, 2, circle(114, 62, 11)),
      L(BLACK, 2, poly(96, 76, 89, 90, 103, 90)),
      F(BLACK, 78, 62),
      F(BLACK, 114, 62),
      F(BLACK, 96, 85),
      L(BLACK, 2, [74, 106, 118, 106]),
      [84, 96, 108].map((x) => L(BLACK, 2, [x, 100, x, 120])),
    ],
  ),
  sk(
    ['Kristallkugel'],
    [
      L(BLACK, 2, circle(96, 58, 42)),
      F(X, 96, 58),
      L(BLACK, 2, poly(64, 96, 128, 96, 138, 122, 54, 122)),
      F(BROWN, 96, 112),
      L(WHITE, 2, arc(96, 58, 30, 30, 200, 250)),
      L(WHITE, 2, [114, 36, 114, 50]),
      L(WHITE, 2, [107, 43, 121, 43]),
      L(PINK, 2, spiral(92, 64, 16, 1.5)),
    ],
    { colors: [PURPLE, CYAN, BLUE, PINK] },
  ),
  sk(
    ['Bogen und Pfeil', 'Pfeil und Bogen', 'Bogenschießen'],
    [
      L(BROWN, 4, arc(64, 72, 40, 64, -90, 90)),
      L(GREY, 1, [64, 8, 64, 136]),
      L(BLACK, 2, [36, 72, 162, 72]),
      L(BLACK, 2, poly(176, 72, 162, 64, 162, 80)),
      F(BLACK, 167, 72),
      L(RED, 2, [36, 72, 28, 64]),
      L(RED, 2, [36, 72, 28, 80]),
      L(RED, 2, [44, 72, 36, 64]),
      L(RED, 2, [44, 72, 36, 80]),
    ],
  ),
  sk(
    ['Tipi', 'Indianerzelt'],
    [
      L(BROWN, 2, [84, 6, 102, 34]),
      L(BROWN, 2, [108, 6, 90, 34]),
      L(BLACK, 2, poly(44, 128, 96, 26, 148, 128)),
      L(BLACK, 2, poly(84, 128, 96, 100, 108, 128)),
      F(SAND, 70, 112),
      F(BROWN, 96, 120),
      L(RED, 2, [72, 84, 78, 76, 84, 84, 90, 76, 96, 84, 102, 76, 108, 84, 114, 76, 120, 84]),
    ],
  ),
  sk(
    ['Basketball'],
    [
      L(BLACK, 2, circle(96, 72, 48)),
      F(ORANGE, 96, 72),
      L(BLACK, 2, [48, 72, 144, 72]),
      L(BLACK, 2, [96, 24, 96, 120]),
      L(BLACK, 2, bez(77, 28, 92, 54, 92, 90, 77, 116)),
      L(BLACK, 2, bez(115, 28, 100, 54, 100, 90, 115, 116)),
    ],
  ),
  sk(
    ['Mikrofon', 'Singen'],
    moved(
      [
        L(BLACK, 2, circle(96, 36, 22)),
        F(GREY, 96, 36),
        [28, 36, 44].map((y) => {
          const w = Math.sqrt(22 * 22 - (y - 36) ** 2) - 2;
          return L(BLACK, 1, [96 - w, y, 96 + w, y]);
        }),
        [88, 96, 104].map((x) => {
          const h = Math.sqrt(22 * 22 - (x - 96) ** 2) - 2;
          return L(BLACK, 1, [x, 36 - h, x, 36 + h]);
        }),
        L(BLACK, 2, poly(84, 56, 108, 56, 102, 120, 90, 120)),
        F(X, 96, 86),
        L(BLACK, 2, bez(96, 120, 96, 140, 130, 130, 150, 140)),
      ].flat(),
      25,
    ),
    { colors: [BLACK, RED, BLUE, SILVER] },
  ),
  sk(
    ['Tennisschläger', 'Tennis'],
    [
      moved(
        [
          L(X, 4, arc(96, 48, 28, 38)),
          [0, 8, -8, 16, -16, 22, -22].map((dx) => {
            const h = 38 * Math.sqrt(1 - (dx / 28) ** 2) - 3;
            return L(GREY, 1, [96 + dx, 48 - h, 96 + dx, 48 + h]);
          }),
          [0, 10, -10, 20, -20, 30, -30].map((dy) => {
            const w = 28 * Math.sqrt(1 - (dy / 38) ** 2) - 3;
            return L(GREY, 1, [96 - w, 48 + dy, 96 + w, 48 + dy]);
          }),
          L(X, 4, [96, 86, 96, 104]),
          L(BLACK, 8, [96, 104, 96, 136]),
        ].flat(),
        30,
      ),
      disc(YELLOW, 36, 36, 10),
      L(GREEN, 2, circle(36, 36, 10)),
      L(WHITE, 2, arc(28, 36, 7, 9, -60, 60)),
    ],
    { colors: [RED, BLUE, PURPLE] },
  ),
  // ---------------------------------------------------------------- round 2: festivals and sky
  sk(
    ['Hochzeitstorte'],
    [
      L(BLACK, 2, rect(36, 100, 120, 30)),
      L(BLACK, 2, rect(52, 72, 88, 28)),
      L(BLACK, 2, rect(68, 46, 56, 26)),
      L(PINK, 2, wave(38, 154, 106, 3, 12)),
      L(PINK, 2, wave(54, 138, 78, 3, 12)),
      L(PINK, 2, wave(70, 122, 52, 3, 12)),
      [48, 72, 96, 120, 144].map((x) => disc(PINK, x, 120, 2)),
      L(RED, 2, heart(96, 34, 0.5)),
      F(RED, 96, 34),
      L(GREY, 4, [24, 132, 168, 132]),
    ],
  ),
  sk(
    ['Christbaumkugel', 'Weihnachtskugel'],
    [
      L(BLACK, 2, circle(96, 84, 44)),
      F(X, 96, 100),
      L(BLACK, 2, rect(84, 32, 24, 10)),
      F(YELLOW, 96, 36),
      L(GREY, 2, circle(96, 26, 6)),
      L(YELLOW, 4, wave(56, 136, 84, 6, 40)),
      disc(WHITE, 78, 66, 5),
    ],
    { colors: [RED, BLUE, PURPLE, GREEN] },
  ),
  sk(
    ['Wunderkerze'],
    [
      L(GREY, 2, [56, 138, 116, 50]),
      Array.from({ length: 12 }, (_, i) =>
        L(i % 2 ? YELLOW : ORANGE, 2, ray(120, 44, 6, i % 2 ? 28 : 18, i * 30)),
      ),
      disc(YELLOW, 120, 44, 5),
      [20, 80, 140, 200, 260, 320].map((d) => {
        const [x, y] = at(120, 44, 36, d);
        return disc(YELLOW, x, y, 2);
      }),
    ],
  ),
  sk(
    ['Sonnenuntergang', 'Sonnenaufgang'],
    [
      L(NAVY, 2, [8, 88, 184, 88]),
      L(ORANGE, 2, arc(96, 88, 38, 38, 180, 360)),
      F(ORANGE, 96, 70),
      [200, 225, 250, 270, 290, 315, 340].map((d) => L(ORANGE, 2, ray(96, 88, 46, 60, d))),
      L(ORANGE, 2, [70, 98, 122, 98]),
      L(ORANGE, 2, [78, 108, 114, 108]),
      L(ORANGE, 2, [88, 118, 104, 118]),
      L(BLUE, 2, wave(14, 60, 104, 2, 16)),
      L(BLUE, 2, wave(132, 178, 104, 2, 16)),
      L(BLUE, 2, wave(20, 70, 124, 2, 16)),
      L(BLUE, 2, wave(122, 172, 124, 2, 16)),
      L(BLACK, 2, [138, 32, 145, 26, 152, 32, 159, 26, 166, 32]),
    ],
  ),
  sk(
    ['Sternenhimmel'],
    [
      [
        [40, 40, 16],
        [100, 28, 12],
        [152, 52, 18],
        [70, 96, 12],
        [130, 108, 14],
      ].flatMap(([x, y, r]) => [L(ORANGE, 2, star(x, y, r, r * 0.45)), F(YELLOW, x, y)]),
      [
        [20, 80],
        [96, 64],
        [176, 96],
        [40, 128],
        [170, 16],
        [60, 14],
      ].map(([x, y]) => disc(YELLOW, x, y, 2)),
    ],
  ),
  sk(
    ['Darts', 'Dartscheibe', 'Zielscheibe'],
    [
      [48, 38, 28, 18, 8].map((r) => L(BLACK, 2, circle(96, 72, r))),
      F(RED, 96, 29),
      F(RED, 96, 49),
      F(RED, 96, 72),
      L(GREY, 2, [96, 72, 104, 64]),
      L(BLACK, 4, [104, 64, 136, 32]),
      L(BLACK, 2, [136, 32, 150, 34]),
      L(BLACK, 2, [136, 32, 134, 18]),
    ],
  ),
  sk(
    ['Billard', 'Billardkugel'],
    [
      L(BLACK, 2, circle(96, 70, 40)),
      L(BLACK, 2, circle(96, 62, 16)),
      F(BLACK, 96, 100),
      L(BLACK, 2, circle(96, 56, 4)),
      L(BLACK, 2, circle(96, 67, 5)),
      disc(WHITE, 74, 52, 3),
      L(BROWN, 4, [16, 138, 58, 106]),
      L(BLUE, 4, [58, 106, 62, 103]),
    ],
  ),
];

const BY_NAME = new Map<string, Sketch>(
  SKETCHES.flatMap((s) => s.names.map((n) => [n.toLowerCase(), s] as const)),
);

/** The sketch for a word, or null. */
export const sketchFor = (word: string): Sketch | null =>
  BY_NAME.get(word.trim().toLowerCase()) ?? null;

// ------------------------------------------------------------------ placing

/** Where a sketch goes this time: scale, offset of its centre, mirrored, the colour for X. */
export interface Placement {
  k: number;
  dx: number;
  dy: number;
  flip: boolean;
  color: number;
}

function bounds(steps: Step[]): [number, number, number, number] {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const st of steps) {
    if (!('p' in st)) continue;
    for (let i = 0; i < st.p.length; i += 2) {
      x0 = Math.min(x0, st.p[i] - st.s / 2);
      x1 = Math.max(x1, st.p[i] + st.s / 2);
      y0 = Math.min(y0, st.p[i + 1] - st.s / 2);
      y1 = Math.max(y1, st.p[i + 1] + st.s / 2);
    }
  }
  return [x0, y0, x1, y1];
}

/** The biggest scale that fits the canvas (4 px margin, never more than 1.1×). */
export function fitScale(sk: Sketch): number {
  const [x0, y0, x1, y1] = bounds(sk.steps);
  return Math.min((DRAW_W - 8) / (x1 - x0), (DRAW_H - 8) / (y1 - y0), 1.1);
}

/** A random placement: 80–100 % of the fitting size, somewhere in the free space, maybe mirrored. */
export function randomPlacement(sk: Sketch, rnd = Math.random): Placement {
  const [x0, y0, x1, y1] = bounds(sk.steps);
  const k = fitScale(sk) * (0.8 + 0.2 * rnd());
  const freeX = Math.max(0, (DRAW_W - 8 - (x1 - x0) * k) / 2);
  const freeY = Math.max(0, (DRAW_H - 8 - (y1 - y0) * k) / 2);
  const colors = sk.colors ?? [BLACK];
  return {
    k,
    dx: (rnd() * 2 - 1) * freeX * 0.8,
    dy: (rnd() * 2 - 1) * freeY * 0.8,
    flip: sk.flip !== false && rnd() < 0.5,
    color: colors[Math.floor(rnd() * colors.length)],
  };
}

/** The steps of a sketch in canvas pixels (whole numbers), placed as told. */
export function place(sk: Sketch, at: Placement = randomPlacement(sk)): Step[] {
  const [x0, y0, x1, y1] = bounds(sk.steps);
  const mx = (x0 + x1) / 2;
  const my = (y0 + y1) / 2;
  const tx = (x: number) => Math.round(DRAW_W / 2 + at.dx + (at.flip ? -1 : 1) * (x - mx) * at.k);
  const ty = (y: number) => Math.round(DRAW_H / 2 + at.dy + (y - my) * at.k);
  const col = (c: number) => (c === X ? at.color : c);
  return sk.steps.map((st) => {
    if (!('p' in st)) return { c: col(st.c), x: tx(st.x), y: ty(st.y) };
    const p: number[] = [];
    for (let i = 0; i < st.p.length; i += 2) {
      const x = tx(st.p[i]);
      const y = ty(st.p[i + 1]);
      // whole pixels: neighbouring points often fall together
      if (p.length && p[p.length - 2] === x && p[p.length - 1] === y) continue;
      p.push(x, y);
    }
    return { c: col(st.c), s: st.s, p };
  });
}
