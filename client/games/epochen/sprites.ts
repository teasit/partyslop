/**
 * The pixel art of Epochenschlacht, drawn in code: troops (32×32), the special troops (up to
 * 72×60), the turrets (34×28) and the bases (128×168, a tower with four turret slots on top of
 * each other), for all five ages. Everything faces right (the left team); the right team flips.
 *
 * A drawing is a grid of palette keys; `canvas(drawing, teamColor)` paints it, the team's ramp
 * (t1 / t / t2) made from the lobby's team colour.
 */
import { hexToRgb } from '/js/common/pixel.js';
import { AGES, type AgeId } from '/shared/games/epochen.js';

type Ramp = readonly [string, string, string];
type Rgb = readonly [number, number, number];

const P: Record<string, Rgb> = {
  k: [26, 22, 38],
  s1: [244, 202, 158],
  s: [222, 164, 120],
  s2: [176, 118, 84],
  h1: [128, 84, 50],
  h: [92, 58, 34],
  h2: [58, 36, 22],
  f1: [218, 176, 116],
  f: [186, 138, 82],
  f2: [138, 98, 56],
  w1: [200, 146, 86],
  w: [164, 110, 60],
  w2: [118, 76, 40],
  w3: [80, 50, 28],
  g1: [214, 216, 224],
  g: [170, 172, 184],
  g2: [126, 128, 142],
  g3: [88, 90, 106],
  m1: [232, 236, 244],
  m: [184, 190, 205],
  m2: [128, 135, 152],
  m3: [82, 88, 106],
  y1: [255, 224, 128],
  y: [232, 176, 74],
  y2: [168, 116, 38],
  r1: [232, 100, 84],
  r: [196, 64, 56],
  r2: [134, 38, 36],
  e1: [138, 200, 92],
  e: [92, 160, 70],
  e2: [60, 116, 50],
  e3: [38, 78, 42],
  n1: [132, 140, 98],
  n: [96, 104, 74],
  n2: [64, 70, 52],
  d1: [96, 102, 128],
  d: [64, 70, 92],
  d2: [40, 44, 62],
  c1: [196, 252, 255],
  c: [84, 226, 240],
  c2: [40, 152, 196],
  p: [150, 96, 220],
  o: [242, 136, 40],
  O: [255, 214, 96],
  x: [248, 244, 234],
  x2: [212, 206, 192],
  x3: [170, 164, 150],
  b1: [166, 120, 74],
  b: [132, 92, 54],
  b2: [96, 64, 36],
  sand1: [226, 198, 140],
  sand: [196, 166, 108],
  sand2: [150, 124, 78],
};

const T: Ramp = ['t1', 't', 't2'];
const SK: Ramp = ['s1', 's', 's2'];
const WOOD: Ramp = ['w1', 'w', 'w2'];
const STONE: Ramp = ['g1', 'g', 'g2'];
const METAL: Ramp = ['m1', 'm', 'm2'];
const FUR: Ramp = ['f1', 'f', 'f2'];
const OLIVE: Ramp = ['n1', 'n', 'n2'];
const DARK: Ramp = ['d1', 'd', 'd2'];
const LEATHER: Ramp = ['b1', 'b', 'b2'];
const back = (r: Ramp): Ramp => [r[1], r[2], r[2]];
const rad = (a: number) => (a * Math.PI) / 180;

/** a drawing: palette keys on a grid */
export class Pix {
  /** row by row; undefined: nothing there */
  p: (string | undefined)[];
  w: number;
  h: number;
  constructor(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.p = new Array<string | undefined>(w * h).fill(undefined);
  }
  px(x: number, y: number, c: string) {
    x = Math.round(x);
    y = Math.round(y);
    if (x >= 0 && x < this.w && y >= 0 && y < this.h) this.p[y * this.w + x] = c;
  }
  rect(x: number, y: number, w: number, h: number, c: string) {
    for (let i = x; i < x + w; i++) for (let j = y; j < y + h; j++) this.px(i, j, c);
  }
  /** a shaded rect: light top / left, dark bottom / right */
  srect(x: number, y: number, w: number, h: number, r: Ramp) {
    this.rect(x, y, w, h, r[1]);
    this.rect(x, y, w, 1, r[0]);
    this.rect(x, y, 1, h, r[0]);
    this.rect(x, y + h - 1, w, 1, r[2]);
    this.rect(x + w - 1, y + 1, 1, h - 1, r[2]);
  }
  line(x0: number, y0: number, x1: number, y1: number, c: string, th = 1) {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let t = 0; t <= n; t++)
      this.rect(
        Math.round(x0 + ((x1 - x0) * t) / n),
        Math.round(y0 + ((y1 - y0) * t) / n),
        th,
        th,
        c,
      );
  }
  disc(cx: number, cy: number, r: number, c: string, ry = r) {
    for (let i = Math.floor(cx - r - 1); i < cx + r + 2; i++)
      for (let j = Math.floor(cy - ry - 1); j < cy + ry + 2; j++)
        if (((i - cx) / (r + 0.4)) ** 2 + ((j - cy) / (ry + 0.4)) ** 2 <= 1) this.px(i, j, c);
  }
  /** a shaded ellipse */
  sdisc(cx: number, cy: number, r: number, ramp: Ramp, ry = r) {
    for (let i = Math.floor(cx - r - 1); i < cx + r + 2; i++)
      for (let j = Math.floor(cy - ry - 1); j < cy + ry + 2; j++) {
        const u = (i - cx) / (r + 0.4),
          v = (j - cy) / (ry + 0.4);
        if (u * u + v * v <= 1)
          this.px(i, j, u + v < -0.75 ? ramp[0] : u + v > 0.55 ? ramp[2] : ramp[1]);
      }
  }
  /** a dark outline around everything */
  outline() {
    const { p, w, h } = this;
    const body = (x: number, y: number) => {
      if (x < 0 || y < 0 || x >= w || y >= h) return false;
      const c = p[y * w + x];
      return c !== undefined && c !== 'k';
    };
    const add: number[] = [];
    for (let y = 0, i = 0; y < h; y++)
      for (let x = 0; x < w; x++, i++)
        if (
          p[i] === undefined &&
          (body(x - 1, y) || body(x + 1, y) || body(x, y - 1) || body(x, y + 1))
        )
          add.push(i);
    for (const i of add) p[i] = 'k';
    return this;
  }
  blit(o: Pix, x0: number, y0: number) {
    for (let k = 0; k < o.p.length; k++) {
      const c = o.p[k];
      if (c !== undefined) this.px(x0 + (k % o.w), y0 + Math.floor(k / o.w), c);
    }
  }
}

// ------------------------------------------------------------------ troops (32×32)

interface HumanOpts {
  boots?: Ramp;
  sleeve?: Ramp;
  skin?: Ramp;
  hair?: string | null;
  beard?: string | null;
  pose?: 'melee' | 'aim' | 'low';
  belt?: string;
  helmet?: (c: Pix) => void;
  behind?: (c: Pix) => void;
  front?: (c: Pix) => void;
}

function human(torso: Ramp, legs: Ramp, o: HumanOpts = {}) {
  const c = new Pix(32, 32);
  const boots = o.boots ?? DARK;
  const sleeve = o.sleeve ?? torso;
  const skin = o.skin ?? SK;
  const hair = o.hair === undefined ? 'h' : o.hair;
  const pose = o.pose ?? 'melee';
  o.behind?.(c);
  c.srect(8, 13, 3, 7, back(sleeve));
  c.rect(8, 20, 3, 2, skin[2]);
  c.srect(10, 22, 4, 6, back(legs));
  c.rect(9, 27, 5, 3, boots[2]);
  c.srect(15, 22, 4, 6, legs);
  c.srect(15, 27, 6, 3, boots);
  c.srect(10, 12, 10, 10, torso);
  c.rect(10, 19, 10, 2, o.belt ?? 'b2');
  c.px(15, 19, 'y');
  c.px(16, 19, 'y');
  c.srect(11, 3, 9, 9, skin);
  c.rect(13, 7, 2, 2, skin[2]);
  c.rect(17, 6, 1, 2, 'k');
  c.px(18, 6, 'x');
  c.px(20, 7, skin[1]);
  c.px(20, 8, skin[2]);
  c.rect(17, 10, 2, 1, skin[2]);
  if (hair) {
    c.rect(10, 2, 10, 2, hair);
    c.rect(10, 4, 4, 5, hair);
    c.rect(11, 2, 6, 1, hair === 'h' ? 'h1' : hair);
    c.rect(16, 5, 3, 1, hair);
  }
  if (o.beard) {
    c.rect(15, 9, 5, 3, o.beard);
    c.rect(17, 10, 2, 1, skin[2]);
    c.rect(14, 8, 1, 3, o.beard);
  }
  o.helmet?.(c);
  if (pose === 'melee') {
    c.srect(19, 10, 3, 5, sleeve);
    c.srect(21, 7, 3, 3, skin);
  } else if (pose === 'aim') {
    c.srect(19, 13, 7, 3, sleeve);
    c.srect(26, 13, 3, 3, skin);
  } else {
    c.srect(19, 13, 3, 7, sleeve);
    c.srect(19, 20, 3, 2, skin);
  }
  o.front?.(c);
  return c;
}

function clubman() {
  const c = human(FUR, SK, {
    boots: FUR,
    beard: 'h',
    belt: 'w2',
    front(c) {
      c.line(22, 10, 27, 2, 'w2', 2);
      c.line(22, 9, 26, 2, 'w1');
      c.sdisc(27, 2, 3, WOOD, 3);
      c.px(25, 0, 'x2');
      c.px(30, 3, 'x2');
      c.px(28, 5, 'x2');
    },
  });
  c.rect(10, 12, 3, 4, 's');
  c.px(13, 12, 's');
  c.rect(16, 13, 1, 6, 'f2');
  c.rect(12, 21, 8, 2, 'f2');
  c.rect(10, 18, 10, 1, 't');
  c.rect(10, 17, 10, 1, 't1');
  for (const x of [11, 14, 17]) c.px(x, 22, 'f');
  return c;
}

function slinger() {
  const c = human(FUR, SK, {
    boots: FUR,
    belt: 'w2',
    front(c) {
      c.line(23, 7, 27, 1, 'w3');
      c.line(27, 1, 30, 4, 'w3');
      c.sdisc(29, 5, 2, STONE);
    },
  });
  c.rect(11, 4, 9, 1, 't');
  c.px(10, 3, 'y');
  c.px(9, 2, 'y');
  c.px(9, 1, 'r');
  c.rect(10, 17, 10, 1, 't');
  c.rect(10, 18, 10, 1, 't2');
  c.sdisc(8, 20, 2, LEATHER);
  return c;
}

function warrior() {
  const c = human(STONE, LEATHER, {
    hair: null,
    beard: 'h',
    helmet(c) {
      c.srect(10, 1, 10, 4, METAL);
      c.rect(18, 5, 2, 3, 'm2');
      c.px(15, 0, 'm1');
      c.px(14, 0, 'm1');
    },
    front(c) {
      c.srect(22, 0, 2, 8, METAL);
      c.px(22, 0, 'm1');
      c.rect(20, 7, 6, 1, 'y');
      c.rect(22, 8, 2, 2, 'w2');
    },
  });
  c.srect(11, 12, 8, 9, T);
  c.rect(14, 13, 2, 7, 'y');
  c.sdisc(8, 16, 5, WOOD);
  c.sdisc(8, 16, 1, METAL);
  c.rect(4, 15, 9, 2, 't');
  return c;
}

function archer() {
  const c = human(T, ['e1', 'e', 'e2'], {
    boots: LEATHER,
    hair: null,
    pose: 'aim',
    helmet(c) {
      c.rect(10, 1, 10, 3, 't');
      c.rect(9, 3, 5, 8, 't');
      c.rect(10, 2, 8, 1, 't1');
      c.px(20, 3, 't2');
    },
    behind(c) {
      c.srect(6, 10, 3, 11, LEATHER);
      c.rect(6, 8, 1, 3, 'x');
      c.rect(8, 7, 1, 4, 'x');
      c.px(7, 9, 'r');
    },
    front(c) {
      c.line(28, 4, 30, 8, 'w2', 2);
      c.rect(30, 9, 2, 10, 'w');
      c.line(30, 19, 28, 24, 'w2', 2);
      c.line(28, 5, 28, 23, 'x2');
      c.rect(18, 14, 12, 1, 'w1');
      c.px(30, 14, 'm2');
      c.px(31, 14, 'm2');
      c.px(18, 13, 'x');
      c.px(18, 15, 'x');
    },
  });
  c.rect(10, 12, 10, 2, 'e2');
  c.rect(10, 12, 10, 1, 'e');
  return c;
}

function pikeman() {
  const c = human(T, ['r1', 'r', 'r2'], {
    beard: 'h2',
    pose: 'low',
    belt: 'y2',
    helmet(c) {
      c.srect(10, 1, 11, 3, METAL);
      c.rect(14, 0, 3, 1, 'm1');
      c.rect(9, 4, 13, 1, 'm2');
      c.rect(14, 0, 1, 1, 'r1');
    },
    front(c) {
      c.line(10, 28, 31, 0, 'w2');
      c.line(11, 28, 31, 1, 'w');
      c.rect(29, 0, 3, 3, 'm1');
    },
  });
  for (const y of [13, 15, 17]) c.rect(11, y, 8, 1, 'x');
  c.rect(19, 14, 3, 1, 'x');
  c.rect(19, 16, 3, 1, 'x');
  return c;
}

function musketeer() {
  const c = human(T, DARK, {
    boots: LEATHER,
    pose: 'aim',
    belt: 'y2',
    helmet(c) {
      c.rect(7, 3, 17, 2, 'h2');
      c.srect(11, 0, 8, 3, ['h1', 'h', 'h2']);
      c.rect(11, 2, 8, 1, 't');
      c.line(10, 1, 5, -1, 'x');
      c.line(10, 2, 5, 1, 'x2');
    },
    front(c) {
      c.rect(14, 15, 18, 2, 'w');
      c.rect(14, 15, 18, 1, 'w1');
      c.rect(24, 14, 8, 1, 'm2');
      c.rect(30, 13, 1, 1, 'm2');
      c.rect(15, 17, 3, 2, 'w2');
    },
  });
  c.rect(10, 12, 10, 2, 'x');
  c.rect(14, 14, 1, 5, 'y');
  c.rect(17, 14, 1, 5, 'y');
  return c;
}

function rifleman() {
  const c = human(OLIVE, OLIVE, {
    hair: null,
    pose: 'aim',
    belt: 'n2',
    helmet(c) {
      c.sdisc(15, 3, 6, OLIVE, 3);
      c.rect(9, 5, 13, 1, 'n2');
      c.rect(11, 7, 1, 4, 'n2');
    },
    front(c) {
      c.rect(15, 15, 17, 2, 'd');
      c.rect(15, 15, 17, 1, 'd1');
      c.rect(16, 17, 4, 2, 'w2');
      c.rect(23, 17, 2, 3, 'd2');
      c.rect(29, 14, 1, 1, 'd');
    },
  });
  c.rect(19, 13, 3, 3, 't');
  c.rect(11, 14, 3, 3, 'n2');
  c.rect(16, 14, 3, 3, 'n2');
  return c;
}

function flamer() {
  const RED: Ramp = ['r1', 'r', 'r2'];
  const c = human(OLIVE, OLIVE, {
    hair: null,
    pose: 'aim',
    belt: 'n2',
    helmet(c) {
      c.sdisc(15, 3, 6, OLIVE, 3);
      c.rect(9, 5, 13, 1, 'n2');
      c.rect(16, 6, 4, 3, 'd2');
      c.px(17, 7, 'c');
      c.px(19, 7, 'c');
      c.srect(18, 9, 3, 3, DARK);
    },
    behind(c) {
      c.srect(4, 11, 4, 11, RED);
      c.srect(7, 11, 4, 11, RED);
      c.rect(4, 11, 7, 1, 'm2');
    },
    front(c) {
      c.rect(19, 15, 9, 2, 'm2');
      c.rect(19, 15, 9, 1, 'm');
      c.line(10, 20, 19, 17, 'd2');
      c.disc(29, 15, 2, 'o');
      c.disc(30, 15, 1, 'O');
      c.px(31, 13, 'o');
      c.px(31, 17, 'o');
    },
  });
  c.rect(19, 13, 3, 3, 't');
  return c;
}

const VISOR = (c: Pix) => {
  c.sdisc(15, 6, 5, ['m1', 'm1', 'm'], 5);
  c.rect(15, 5, 6, 3, 'c');
  c.rect(15, 5, 6, 1, 'c1');
  c.rect(10, 3, 3, 6, 't');
};

function bladeguard() {
  const c = human(['m1', 'm1', 'm'], ['m', 'm2', 'm3'], {
    hair: null,
    belt: 't',
    helmet: VISOR,
    front(c) {
      c.rect(22, 9, 2, 3, 'm3');
      c.line(23, 8, 30, 0, 'c', 2);
      c.line(23, 7, 29, 0, 'c1');
    },
  });
  c.srect(11, 13, 7, 5, T);
  c.rect(13, 15, 3, 1, 'c');
  return c;
}

function plasma() {
  const c = human(['m1', 'm1', 'm'], ['m', 'm2', 'm3'], {
    hair: null,
    pose: 'aim',
    belt: 't',
    helmet: VISOR,
    behind(c) {
      c.srect(6, 12, 4, 9, DARK);
      c.px(7, 14, 'c');
      c.px(7, 16, 'c');
    },
    front(c) {
      c.srect(16, 13, 12, 5, DARK);
      c.rect(28, 14, 3, 3, 'c');
      c.px(31, 15, 'c1');
      c.rect(18, 14, 6, 1, 'c2');
      c.rect(18, 18, 3, 2, 'd2');
    },
  });
  c.srect(11, 13, 5, 5, T);
  return c;
}

// ------------------------------------------------------------------ specials

function mammoth() {
  const c = new Pix(64, 48);
  for (const x of [12, 38]) {
    c.srect(x, 32, 7, 12, back(FUR));
    c.rect(x, 42, 7, 2, 'f2');
  }
  c.sdisc(28, 26, 19, FUR, 12);
  c.sdisc(47, 22, 10, FUR, 10);
  c.sdisc(42, 12, 6, ['f1', 'f1', 'f'], 4);
  for (const x of [18, 44]) {
    c.srect(x, 32, 7, 13, FUR);
    c.rect(x, 43, 7, 2, 'x2');
  }
  c.line(54, 26, 58, 36, 'f', 4);
  c.line(58, 36, 60, 43, 'f', 3);
  c.rect(59, 44, 3, 1, 'f2');
  c.line(49, 29, 53, 37, 'x', 2);
  c.line(53, 37, 58, 39, 'x', 2);
  c.line(58, 39, 61, 36, 'x', 2);
  c.rect(51, 20, 2, 2, 'k');
  c.px(52, 20, 'x');
  for (let i = 0; i < 8; i++) c.line(14 + i * 4, 32, 13 + i * 4, 38, 'f2');
  c.srect(18, 12, 18, 8, T);
  c.rect(18, 19, 18, 1, 'y');
  c.rect(20, 14, 14, 1, 'y');
  c.srect(23, 2, 7, 7, SK);
  c.rect(22, 1, 8, 2, 'h');
  c.rect(22, 3, 2, 4, 'h');
  c.rect(28, 4, 1, 2, 'k');
  c.srect(22, 9, 8, 5, FUR);
  c.rect(22, 11, 8, 1, 't');
  c.line(30, 10, 37, 0, 'w2', 2);
  c.px(37, 0, 'g1');
  c.px(38, 0, 'g1');
  return c;
}

function knight() {
  const c = new Pix(64, 52);
  const WH: Ramp = ['x', 'x2', 'x3'];
  for (const x of [14, 36]) {
    c.srect(x, 34, 4, 14, back(WH));
    c.rect(x, 46, 4, 3, 'g3');
  }
  c.sdisc(28, 30, 16, WH, 8);
  c.line(40, 26, 47, 14, 'x2', 7);
  c.sdisc(51, 15, 6, WH, 4);
  c.rect(53, 15, 6, 5, 'x2');
  c.rect(56, 18, 3, 2, 'x3');
  c.rect(52, 12, 2, 2, 'k');
  c.rect(47, 7, 3, 4, 'x2');
  c.line(42, 12, 47, 8, 'h', 3);
  c.line(12, 26, 7, 38, 'h', 3);
  for (const x of [19, 41]) {
    c.srect(x, 34, 4, 14, WH);
    c.rect(x, 46, 4, 3, 'g3');
  }
  c.srect(13, 24, 32, 12, T);
  for (let x = 14; x < 44; x += 6) c.rect(x, 35, 3, 2, 'y');
  c.rect(13, 24, 32, 1, 'y');
  c.srect(23, 12, 10, 12, METAL);
  c.srect(23, 1, 9, 10, METAL);
  c.rect(27, 5, 5, 1, 'k');
  c.rect(25, 0, 3, 1, 'r');
  c.srect(18, 12, 7, 12, T);
  c.rect(21, 14, 1, 8, 'y');
  c.rect(19, 17, 5, 1, 'y');
  c.line(31, 17, 63, 12, 'w', 2);
  c.line(31, 16, 62, 11, 'w1');
  c.rect(33, 14, 3, 6, 'm2');
  return c;
}

function cannon() {
  const c = new Pix(64, 44);
  const IRON: Ramp = ['m2', 'm3', 'd2'];
  c.line(10, 34, 34, 30, 'w2', 4);
  c.srect(18, 22, 36, 8, IRON);
  c.rect(18, 22, 36, 2, 'm2');
  c.srect(52, 20, 5, 12, IRON);
  c.rect(14, 24, 5, 4, 'm3');
  c.rect(28, 21, 2, 10, 'y2');
  c.rect(42, 21, 2, 10, 'y2');
  c.sdisc(34, 34, 9, WOOD);
  c.sdisc(34, 34, 6, ['w', 'w2', 'w2']);
  for (let a = 0; a < 360; a += 45)
    c.line(
      34,
      34,
      Math.round(34 + 7 * Math.cos(rad(a))),
      Math.round(34 + 7 * Math.sin(rad(a))),
      'w1',
    );
  c.sdisc(34, 34, 2, METAL);
  const g = human(T, DARK, { boots: LEATHER, pose: 'low', belt: 'y2' });
  g.rect(10, 12, 10, 2, 'x');
  c.blit(g, -6, 12);
  c.line(14, 22, 20, 14, 'w2', 2);
  c.rect(20, 12, 3, 3, 'o');
  c.px(21, 11, 'O');
  return c;
}

function tank() {
  const c = new Pix(72, 40);
  c.srect(6, 27, 60, 11, DARK);
  c.rect(4, 29, 2, 7, 'd');
  c.rect(66, 29, 2, 7, 'd');
  for (let x = 10; x < 64; x += 8) c.sdisc(x, 32, 3, ['d1', 'm2', 'd2']);
  for (let x = 7; x < 65; x += 3) {
    c.px(x, 27, 'd2');
    c.px(x, 37, 'd1');
  }
  c.srect(8, 18, 56, 9, OLIVE);
  c.rect(8, 23, 56, 2, 't');
  c.srect(20, 8, 26, 10, OLIVE);
  c.rect(24, 6, 14, 2, 'n');
  c.srect(46, 11, 24, 4, ['n1', 'n2', 'd2']);
  c.rect(66, 10, 5, 6, 'n2');
  c.srect(27, 3, 7, 4, DARK);
  c.rect(32, 0, 1, 4, 'd2');
  c.rect(36, 12, 4, 3, 't');
  return c;
}

function mech() {
  const c = new Pix(64, 60);
  const ARM: Ramp = ['m1', 'm', 'm2'];
  c.srect(16, 40, 7, 14, back(ARM));
  c.srect(14, 52, 12, 5, DARK);
  c.srect(8, 12, 10, 18, DARK);
  c.srect(6, 4, 8, 9, DARK);
  c.rect(7, 1, 2, 4, 'd');
  c.px(7, 0, 'r');
  c.srect(16, 14, 30, 22, ARM);
  c.rect(18, 22, 26, 4, 't');
  c.srect(32, 16, 10, 6, ['c1', 'c', 'c2']);
  c.srect(22, 6, 16, 9, ARM);
  c.rect(30, 9, 7, 2, 'c');
  c.srect(32, 40, 7, 14, ARM);
  c.srect(30, 52, 14, 5, DARK);
  c.srect(20, 34, 22, 6, DARK);
  c.srect(40, 24, 20, 7, DARK);
  c.rect(58, 25, 5, 5, 'c');
  c.px(63, 27, 'c1');
  c.rect(44, 26, 10, 1, 'c2');
  c.px(35, 45, 'c');
  c.px(19, 45, 'c');
  return c;
}

// ------------------------------------------------------------------ turrets (34×28)

function tRock() {
  const c = new Pix(34, 28);
  c.srect(4, 20, 24, 5, WOOD);
  c.sdisc(8, 25, 3, WOOD);
  c.sdisc(24, 25, 3, WOOD);
  c.line(9, 20, 14, 12, 'w2', 2);
  c.line(23, 20, 18, 12, 'w2', 2);
  c.rect(13, 11, 7, 2, 'w3');
  c.line(16, 16, 29, 4, 'w', 2);
  c.sdisc(29, 4, 4, ['w1', 'w2', 'w3'], 3);
  c.sdisc(29, 2, 3, STONE);
  c.rect(6, 21, 20, 1, 't');
  return c;
}

function tBallista() {
  const c = new Pix(34, 28);
  c.srect(8, 18, 16, 8, WOOD);
  c.rect(8, 20, 16, 1, 't');
  c.srect(12, 13, 10, 5, ['w', 'w2', 'w3']);
  c.line(20, 14, 16, 3, 'w', 2);
  c.line(20, 16, 16, 26, 'w', 2);
  c.line(16, 3, 8, 14, 'x2');
  c.line(16, 26, 8, 15, 'x2');
  c.rect(8, 14, 25, 2, 'w1');
  c.rect(30, 13, 3, 4, 'm');
  return c;
}

function tCannon() {
  const c = new Pix(34, 28);
  const IRON: Ramp = ['m2', 'm3', 'd2'];
  c.srect(4, 19, 22, 7, WOOD);
  c.rect(4, 21, 22, 1, 't');
  c.srect(6, 11, 26, 7, IRON);
  c.rect(6, 11, 26, 2, 'm2');
  c.srect(29, 9, 4, 11, IRON);
  c.rect(14, 10, 2, 9, 'y2');
  c.sdisc(10, 22, 4, ['w', 'w2', 'w3']);
  return c;
}

function tMg() {
  const c = new Pix(34, 28);
  const SAND: Ramp = ['sand1', 'sand', 'sand2'];
  for (let x = 2; x < 30; x += 7) c.sdisc(x + 3, 23, 4, SAND, 3);
  for (let x = 5; x < 27; x += 7) c.sdisc(x + 3, 18, 4, SAND, 3);
  c.srect(12, 6, 6, 10, ['m2', 'm3', 'd2']);
  c.rect(16, 9, 17, 2, 'd');
  c.rect(16, 9, 17, 1, 'd1');
  c.rect(20, 11, 3, 3, 'd2');
  c.rect(12, 8, 6, 2, 't');
  return c;
}

function tLaser() {
  const c = new Pix(34, 28);
  const L: Ramp = ['m1', 'm', 'm2'];
  c.srect(8, 20, 18, 6, L);
  c.rect(10, 22, 14, 1, 't');
  c.srect(13, 15, 8, 5, DARK);
  c.sdisc(17, 11, 6, L);
  c.sdisc(17, 11, 2, ['c1', 'c', 'c2']);
  c.srect(21, 8, 11, 5, L);
  c.rect(31, 9, 3, 3, 'c');
  c.rect(23, 10, 7, 1, 'c2');
  return c;
}

// ------------------------------------------------------------------ bases (128×168)

/** the turret slots: their platform's top, top to bottom; turrets are drawn at SLOT_X - 2 */
export const SLOT_Y = [36, 68, 100, 132];
export const SLOT_X = 90;
export const BASE_W = 128;
export const BASE_H = 168;

function ground(c: Pix, col: Ramp = LEATHER) {
  c.rect(0, 162, c.w, 6, col[1]);
  c.rect(0, 162, c.w, 1, col[0]);
}

function baseStone(c: Pix) {
  c.sdisc(40, 128, 40, STONE, 36);
  c.sdisc(22, 140, 22, ['g', 'g2', 'g3'], 22);
  c.sdisc(58, 110, 20, STONE, 18);
  c.sdisc(36, 98, 16, ['g1', 'g', 'g2'], 12);
  c.disc(40, 150, 14, 'k', 16);
  c.rect(26, 150, 29, 14, 'k');
  c.sdisc(40, 146, 9, ['o', 'o', 'y2'], 6);
  c.disc(40, 147, 5, 'O', 3);
  for (const [x, y] of [
    [20, 120],
    [52, 96],
    [62, 132],
    [30, 104],
  ])
    c.line(x, y, x + 5, y + 2, 'g3');
  c.srect(84, 120, 30, 44, ['g', 'g2', 'g3']);
  for (const x of [88, 108]) c.srect(x, 30, 4, 92, WOOD);
  for (let y = 40; y < 124; y += 16) {
    c.line(88, y, 110, y + 14, 'w2', 2);
    c.line(110, y, 88, y + 14, 'w3');
  }
  for (const y of SLOT_Y) {
    c.srect(SLOT_X - 6, y, 42, 4, WOOD);
    c.rect(SLOT_X - 6, y + 4, 42, 1, 'w3');
    c.rect(90, y - 1, 2, 6, 'f');
    c.rect(108, y - 1, 2, 6, 'f');
    c.line(SLOT_X + 34, y + 4, 112, y + 14, 'w2', 2);
  }
  c.srect(2, 82, 14, 82, WOOD);
  c.srect(0, 70, 18, 14, ['x', 'x2', 'x3']);
  c.rect(4, 75, 3, 3, 'k');
  c.rect(11, 75, 3, 3, 'k');
  c.line(9, 4, 9, 30, 'w2', 2);
  c.srect(11, 4, 20, 14, T);
  c.rect(15, 8, 4, 4, 'x');
  c.line(9, 30, 9, 72, 'w2', 2);
  ground(c);
}

function baseMedieval(c: Pix) {
  c.srect(8, 92, 64, 40, WOOD);
  for (let i = 0; i < 36; i++)
    if (72 - 2 * i > 0) c.rect(4 + i, 92 - i, 72 - 2 * i, 1, i % 4 ? 'r' : 'r2');
  for (let x = 0; x < 86; x += 6) {
    const h = 44 + ((x * 7) % 5);
    c.srect(x, 164 - h, 6, h, WOOD);
    c.rect(x + 2, 164 - h - 2, 2, 2, 'w');
  }
  c.rect(0, 134, 86, 2, 'w3');
  c.rect(0, 150, 86, 2, 'w3');
  c.srect(84, 24, 30, 140, ['w', 'w2', 'w3']);
  for (let y = 28; y < 164; y += 8) c.rect(84, y, 30, 1, 'w3');
  for (const y of SLOT_Y) {
    c.srect(SLOT_X - 8, y, 44, 4, WOOD);
    for (let x = SLOT_X - 8; x < SLOT_X + 36; x += 6) c.rect(x, y - 6, 1, 6, 'w2');
    c.rect(SLOT_X - 8, y - 6, 44, 1, 'w2');
    c.line(SLOT_X + 30, y + 4, 112, y + 16, 'w3', 2);
  }
  c.srect(92, 4, 14, 20, ['r1', 'r', 'r2']);
  c.line(99, 0, 99, 4, 'w3');
  c.srect(100, 0, 14, 8, T);
  c.rect(94, 142, 16, 22, 'k');
  c.srect(96, 144, 12, 20, ['w2', 'w3', 'w3']);
  ground(c);
}

function baseCastle(c: Pix) {
  c.srect(6, 84, 84, 80, STONE);
  for (let x = 6; x < 90; x += 10) c.srect(x, 78, 6, 7, STONE);
  c.srect(0, 60, 26, 104, STONE);
  for (let x = 0; x < 26; x += 8) c.srect(x, 54, 5, 7, STONE);
  c.srect(4, 46, 18, 10, ['r1', 'r', 'r2']);
  for (let y = 92; y < 164; y += 9)
    for (let x = 8 + (Math.floor(y / 9) % 2) * 6; x < 88; x += 12) c.rect(x, y, 8, 1, 'g2');
  c.rect(10, 80, 4, 10, 'k');
  c.rect(40, 100, 4, 10, 'k');
  c.rect(60, 100, 4, 10, 'k');
  c.srect(84, 20, 34, 144, STONE);
  for (let y = 26; y < 164; y += 10) {
    const o = (Math.floor(y / 10) % 2) * 6;
    c.rect(86 + o, y, 10, 1, 'g2');
    c.rect(104 - o, y + 5, 10, 1, 'g2');
  }
  for (const y of SLOT_Y) {
    c.srect(SLOT_X - 6, y, 44, 5, ['g1', 'g1', 'g2']);
    for (let x = SLOT_X - 6; x < SLOT_X + 38; x += 8) c.srect(x, y - 5, 5, 5, STONE);
    for (let i = 0; i < 3; i++) c.rect(SLOT_X + 26, y + 5 + i * 2, 12 - i * 4, 2, 'g2');
  }
  c.srect(88, 2, 26, 18, T);
  c.line(101, 0, 101, 4, 'w3');
  c.disc(102, 152, 9, 'k', 10);
  c.rect(93, 152, 19, 12, 'k');
  c.rect(95, 150, 15, 14, 'w2');
  for (let x = 96; x < 110; x += 3) c.rect(x, 150, 1, 14, 'w3');
  ground(c);
}

function baseBunker(c: Pix) {
  const SAND: Ramp = ['sand1', 'sand', 'sand2'];
  c.srect(2, 110, 86, 54, STONE);
  c.srect(8, 102, 74, 9, STONE);
  c.rect(14, 124, 56, 6, 'k');
  c.rect(14, 124, 56, 1, 'd');
  c.rect(2, 140, 86, 2, 'g2');
  for (let x = 0; x < 90; x += 9) {
    c.sdisc(x + 4, 158, 5, SAND, 3);
    c.sdisc(x + 8, 152, 5, SAND, 3);
  }
  for (const x of [88, 110]) c.srect(x, 24, 4, 140, ['m2', 'm3', 'd2']);
  for (let y = 28; y < 160; y += 14) {
    c.line(90, y, 110, y + 14, 'm3', 2);
    c.line(110, y, 90, y + 14, 'm3');
  }
  for (const y of SLOT_Y) {
    c.srect(SLOT_X - 8, y, 46, 5, STONE);
    c.rect(SLOT_X - 8, y + 5, 46, 1, 'g3');
  }
  c.srect(94, 8, 12, 16, DARK);
  c.rect(98, 4, 2, 6, 'd2');
  c.disc(99, 3, 2, 'r');
  c.line(80, 0, 80, 24, 'd2');
  c.srect(66, 0, 14, 9, T);
  c.rect(36, 150, 18, 14, 'k');
  c.srect(38, 152, 14, 12, ['m2', 'm3', 'd2']);
  ground(c, SAND);
}

function baseDome(c: Pix) {
  const L: Ramp = ['m1', 'm', 'm2'];
  c.sdisc(42, 160, 42, L, 50);
  for (const r of [34, 26])
    for (let a = 200; a < 341; a += 4)
      c.px(
        Math.round(42 + r * Math.cos(rad(a))),
        Math.round(160 + r * 1.2 * Math.sin(rad(a))),
        'c',
      );
  c.rect(0, 150, 86, 14, 'm2');
  c.rect(0, 152, 86, 2, 't');
  c.rect(32, 140, 20, 24, 'd2');
  c.rect(34, 142, 16, 2, 'c');
  c.srect(96, 20, 10, 144, L);
  c.rect(100, 24, 2, 136, 'c2');
  for (const y of SLOT_Y) {
    c.srect(SLOT_X - 6, y, 42, 4, L);
    c.rect(SLOT_X - 4, y + 4, 38, 1, 'c');
    c.rect(SLOT_X - 2, y + 5, 34, 1, 'c2');
  }
  c.sdisc(101, 12, 7, L);
  c.sdisc(101, 12, 3, ['c1', 'c', 'c2']);
  c.line(101, 0, 101, 5, 'm2');
  c.px(101, 0, 'p');
  c.srect(60, 4, 14, 9, T);
  c.line(59, 4, 59, 40, 'm2');
  ground(c, ['m1', 'm2', 'm3']);
}

const TURRETS: Record<AgeId, () => Pix> = {
  stone: tRock,
  medieval: tBallista,
  gunpowder: tCannon,
  modern: tMg,
  future: tLaser,
};
const BASES: Record<AgeId, (c: Pix) => void> = {
  stone: baseStone,
  medieval: baseMedieval,
  gunpowder: baseCastle,
  modern: baseBunker,
  future: baseDome,
};
const UNITS: Record<AgeId, [() => Pix, () => Pix, () => Pix]> = {
  stone: [clubman, slinger, mammoth],
  medieval: [warrior, archer, knight],
  gunpowder: [pikeman, musketeer, cannon],
  modern: [rifleman, flamer, tank],
  future: [bladeguard, plasma, mech],
};

/** a troop: age index, kind index (melee, ranged, special) */
export const unitPix = (age: number, kind: number) => UNITS[AGES[age]][kind]().outline();
export const turretPix = (age: number) => TURRETS[AGES[age]]().outline();

/** a base without turrets, with dashed gold frames on the given free slots */
export function basePix(age: number, free: boolean[] = []) {
  const c = new Pix(BASE_W, BASE_H);
  BASES[AGES[age]](c);
  c.outline();
  SLOT_Y.forEach((y, i) => {
    if (!free[i]) return;
    for (let k = 0; k < 30; k += 4) {
      c.rect(SLOT_X + k, y - 26, 2, 1, 'y');
      c.rect(SLOT_X + k, y - 2, 2, 1, 'y');
    }
    for (let j = 0; j < 24; j += 4) {
      c.rect(SLOT_X, y - 26 + j, 1, 2, 'y');
      c.rect(SLOT_X + 30, y - 26 + j, 1, 2, 'y');
    }
  });
  return c;
}

// ------------------------------------------------------------------ painting

const mix = (a: Rgb, b: Rgb, f: number): Rgb => [
  Math.round(a[0] + (b[0] - a[0]) * f),
  Math.round(a[1] + (b[1] - a[1]) * f),
  Math.round(a[2] + (b[2] - a[2]) * f),
];

/** an opaque colour as one 32-bit pixel of an ImageData */
export const abgr = (c: Rgb): number => ((255 << 24) | (c[2] << 16) | (c[1] << 8) | c[0]) >>> 0;

/** the team ramp from a lobby colour */
export function teamRamp(color: string): Record<'t1' | 't' | 't2', Rgb> {
  const c = hexToRgb(color) as Rgb;
  return { t1: mix(c, [255, 255, 255], 0.35), t: c, t2: mix(c, [0, 0, 0], 0.4) };
}

/** Paints a drawing (mirrored: facing left) onto a new canvas. */
export function canvas(d: Pix, color: string, mirror = false): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = d.w;
  cv.height = d.h;
  const g = cv.getContext('2d')!;
  const img = g.createImageData(d.w, d.h);
  const px = new Uint32Array(img.data.buffer);
  const pal = new Map<string, number>();
  for (const [key, c] of Object.entries({ ...P, ...teamRamp(color) })) pal.set(key, abgr(c));
  for (let y = 0, k = 0; y < d.h; y++)
    for (let x = 0; x < d.w; x++, k++) {
      const key = d.p[k];
      if (key === undefined) continue;
      px[y * d.w + (mirror ? d.w - 1 - x : x)] = pal.get(key) ?? abgr(P.k);
    }
  g.putImageData(img, 0, 0);
  return cv;
}

export { P as PALETTE, type Rgb };
