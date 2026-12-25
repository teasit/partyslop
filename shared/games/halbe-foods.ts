/**
 * The food of Halbe-Halbe: every kind has its shape, and every piece of it is a little different –
 * drawn from a seed, so that the server measures exactly what all screens paint
 * (client/games/halbe/paint.ts).
 */
import { TAU, dist, lerp, segDist, smooth, type Pt } from '../kit/geom.ts';
import { rng } from '../rng.ts';

export const FOODS = [
  'steak',
  'banana',
  'schnitzel',
  'pizza',
  'donut',
  'egg',
  'avocado',
  'fish',
  'cheese',
  'ginger',
  'melon',
  'croissant',
  'carrot',
  'sausage',
  'toast',
] as const;
export type FoodKind = (typeof FOODS)[number];

export interface Food {
  kind: FoodKind;
  seed: number;
}

/** Something round on the food: a yolk, a stone, a slice of salami. */
export interface Dot extends Pt {
  r: number;
}

/** A food as it is drawn, about −1 … 1. */
interface Sketch {
  outline: Pt[];
  holes?: Pt[][];
  dots?: Dot[];
  /** its middle line, for long things: from one end to the other */
  spine?: Pt[];
}

/** … and as it lies on the board (outline and holes in board units). */
export interface FoodShape extends Required<Sketch> {
  /** from the board back to the sketch, where `dots` and `spine` are */
  local(x: number, y: number): Pt;
  /** board units per unit of the sketch */
  scale: number;
}

/** it reaches this far from the middle of the board, across or down */
export const REACH = 36;

type Rnd = () => number;
const between = (r: Rnd, a: number, b: number) => lerp(a, b, r());
const pt = (x: number, y: number): Pt => ({ x, y });

/** A smooth closed line through some points (Catmull-Rom). */
function spline(p: readonly Pt[], per = 6): Pt[] {
  const n = p.length;
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const [a, b, c, d] = [p[(i + n - 1) % n], p[i], p[(i + 1) % n], p[(i + 2) % n]];
    for (let k = 0; k < per; k++) {
      const t = k / per;
      const at = (a: number, b: number, c: number, d: number) =>
        0.5 *
        (2 * b +
          (c - a) * t +
          (2 * a - 5 * b + 4 * c - d) * t * t +
          (3 * b - a - 3 * c + d) * t * t * t);
      out.push(pt(at(a.x, b.x, c.x, d.x), at(a.y, b.y, c.y, d.y)));
    }
  }
  return out;
}

/** The points, each a little off. */
const jitter = (r: Rnd, p: readonly Pt[], by: number): Pt[] =>
  p.map(({ x, y }) => pt(x + between(r, -by, by), y + between(r, -by, by)));

/** Something round: an ellipse with bumps, `rough` 0 (none) … 0.3. */
function blob(r: Rnd, rx: number, ry: number, rough: number, n = 72): Pt[] {
  const waves = [2, 3, 4, 5, 7].map((k) => ({
    k,
    a: (rough * between(r, 0.3, 1)) / Math.sqrt(k),
    at: r() * TAU,
  }));
  return Array.from({ length: n }, (_, i) => {
    const w = (i / n) * TAU;
    const k = waves.reduce((s, v) => s + v.a * Math.cos(v.k * w + v.at), 1);
    return pt(Math.cos(w) * rx * k, Math.sin(w) * ry * k);
  });
}

/** An arc around (0, 0), its middle at the bottom. */
const arc =
  (radius: number, span: number) =>
  (t: number): Pt => {
    const w = Math.PI / 2 + (0.5 - t) * span;
    return pt(Math.cos(w) * radius, Math.sin(w) * radius);
  };

/** Round at both ends: 0 at the end, 1 from `c` on. */
const cap = (t: number, c: number) => {
  const k = Math.min(1, Math.min(t, 1 - t) / c);
  return Math.sqrt(1 - (1 - k) * (1 - k));
};

/** Something long: a line and how wide it is to both sides along it (t: 0 … 1). */
function strip(at: (t: number) => Pt, half: (t: number) => number, n = 44): Sketch {
  const [one, two, spine]: Pt[][] = [[], [], []];
  for (let i = 0; i <= n; i++) {
    // closer together at the ends, which are round
    const t = (1 - Math.cos((Math.PI * i) / n)) / 2;
    const p = at(t);
    const [a, b] = [at(Math.max(0, t - 0.01)), at(Math.min(1, t + 0.01))];
    const l = dist(a, b) || 1;
    const [nx, ny] = [(-(b.y - a.y) / l) * half(t), ((b.x - a.x) / l) * half(t)];
    one.push(pt(p.x + nx, p.y + ny));
    two.push(pt(p.x - nx, p.y - ny));
    spine.push(p);
  }
  // both sides meet at the ends
  return { outline: [...one, ...two.slice(1, -1).reverse()], spine };
}

export function inside(poly: readonly Pt[], x: number, y: number): boolean {
  let is = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [a, b] = [poly[i], poly[j]];
    if (a.y > y !== b.y > y && x < a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x)) is = !is;
  }
  return is;
}

/** How far a point is from the nearest edge of a polygon. */
export function rimDist(poly: readonly Pt[], x: number, y: number): number {
  let d = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++)
    d = Math.min(d, segDist(x, y, poly[j].x, poly[j].y, poly[i].x, poly[i].y));
  return d;
}

/** Up to `n` round things on the food, `gap` from its edge and from each other. */
function scatter(r: Rnd, on: readonly Pt[], n: number, size: [number, number], gap: number): Dot[] {
  const out: Dot[] = [];
  for (let k = 0; k < 160 && out.length < n; k++) {
    const d = { x: between(r, -1, 1), y: between(r, -1, 1), r: between(r, ...size) };
    if (!inside(on, d.x, d.y) || rimDist(on, d.x, d.y) < d.r + gap) continue;
    if (out.every((o) => dist(o, d) > o.r + d.r + gap)) out.push(d);
  }
  return out;
}

const round = (r: Rnd, d: Dot, rough = 0.05) =>
  blob(r, d.r, d.r, rough, 28).map((p) => pt(p.x + d.x, p.y + d.y));

const SKETCHES: Record<FoodKind, (r: Rnd) => Sketch> = {
  steak(r) {
    // thick on one side, slim on the other, with a dent – and the round bone
    const reach = [1, 0.95, 0.86, 0.74, 0.66, 0.72, 0.9, 1.02, 0.98, 0.8, 0.78, 0.92];
    const flat = between(r, 0.62, 0.82);
    const outline = spline(
      reach.map((k, i) => {
        const w = (i / reach.length) * TAU;
        const at = k * between(r, 0.86, 1.14);
        return pt(Math.cos(w) * at, Math.sin(w) * at * flat);
      }),
    );
    return { outline, dots: scatter(r, outline, 1, [0.13, 0.17], 0.14) };
  },
  banana(r) {
    const [span, fat] = [between(r, 1.7, 2.5), between(r, 0.2, 0.26)];
    return strip(arc(1, span), (t) => {
      // the stalk, the belly, the tip
      if (t < 0.1) return 0.075 * cap(t, 0.02);
      const belly = Math.sqrt(Math.sin(Math.PI * Math.min(1, (t - 0.1) / 0.94)));
      return Math.max(0.075, fat * belly) * cap(t, 0.02);
    });
  },
  schnitzel: (r) => ({ outline: blob(r, 1, between(r, 0.62, 0.85), 0.17) }),
  pizza(r) {
    const half = between(r, 0.33, 0.48);
    const side = (s: number) =>
      [0.3, 0.6, 0.9].map((k) =>
        pt(s * Math.sin(half) * k * 1.8 + between(r, -0.03, 0.03), 0.95 - Math.cos(half) * k * 1.8),
      );
    const crust = Array.from({ length: 7 }, (_, i) => {
      const w = lerp(half * 1.1, -half * 1.1, i / 6);
      const at = 1.98 + between(r, -0.04, 0.06);
      return pt(Math.sin(w) * at, 0.95 - Math.cos(w) * at);
    });
    const outline = spline([pt(0, 0.95), ...side(1), ...crust, ...side(-1).reverse()]);
    // the salami keeps off the crust
    const cheese = outline.map((p) => pt(p.x, Math.max(p.y, -0.72)));
    return { outline, dots: scatter(r, cheese, 5, [0.11, 0.17], 0.03) };
  },
  donut(r) {
    const hole = {
      x: between(r, -0.14, 0.14),
      y: between(r, -0.14, 0.14),
      r: between(r, 0.26, 0.4),
    };
    return {
      outline: blob(r, 1, between(r, 0.86, 1), 0.05),
      holes: [round(r, hole)],
      dots: [hole],
    };
  },
  egg(r) {
    const outline = blob(r, 1, between(r, 0.74, 0.95), 0.2);
    const w = r() * TAU;
    const off = between(r, 0.1, 0.34);
    return {
      outline,
      dots: [{ x: Math.cos(w) * off, y: Math.sin(w) * off * 0.7, r: between(r, 0.27, 0.34) }],
    };
  },
  avocado(r) {
    const [slim, fat, lean] = [
      between(r, 0.14, 0.3),
      between(r, 0.6, 0.72),
      between(r, -0.16, 0.16),
    ];
    const outline = Array.from({ length: 64 }, (_, i) => {
      const w = (i / 64) * TAU;
      const y = -Math.cos(w);
      return pt(Math.sin(w) * (fat + slim * y) + lean * y * y, y);
    });
    return { outline, dots: [{ x: lean * 0.2, y: 0.32, r: between(r, 0.27, 0.34) }] };
  },
  fish(r) {
    const [fat, tail] = [between(r, 0.8, 1.2), between(r, 0.75, 1.25)];
    const body = [
      [-1, 0],
      [-0.82, -0.22 * fat],
      [-0.42, -0.4 * fat],
      [-0.12, -0.42 * fat - 0.2],
      [0.16, -0.36 * fat],
      [0.5, -0.16 * fat],
      [0.68, -0.11],
      [1, -0.44 * tail],
      [0.88, 0],
      [1, 0.42 * tail],
      [0.68, 0.12],
      [0.42, 0.22 * fat],
      [0.12, 0.38 * fat],
      [0, 0.4 * fat + 0.14],
      [-0.2, 0.42 * fat],
      [-0.5, 0.36 * fat],
      [-0.82, 0.2 * fat],
    ];
    const outline = spline(
      jitter(
        r,
        body.map(([x, y]) => pt(x, y)),
        0.02,
      ),
    );
    return { outline, dots: [{ x: -0.72, y: -0.07 * fat, r: 0.07 }] };
  },
  cheese(r) {
    const corners = [
      pt(-1, between(r, 0.1, 0.4)),
      pt(between(r, 0.3, 0.8), between(r, -0.8, -0.55)),
      pt(1, between(r, -0.1, 0.25)),
      pt(between(r, 0.7, 1), between(r, 0.5, 0.75)),
      pt(between(r, -0.8, -0.5), between(r, 0.62, 0.8)),
    ];
    // straight sides, only the corners are round
    const outline = corners.flatMap((c, i) => {
      const [a, b] = [corners[(i + 4) % 5], corners[(i + 1) % 5]];
      const to = (p: Pt) => {
        const k = 0.09 / dist(c, p);
        return pt(lerp(c.x, p.x, k), lerp(c.y, p.y, k));
      };
      const [p, q] = [to(a), to(b)];
      return [0, 0.25, 0.5, 0.75, 1].map((t) =>
        pt(
          lerp(lerp(p.x, c.x, t), lerp(c.x, q.x, t), t),
          lerp(lerp(p.y, c.y, t), lerp(c.y, q.y, t), t),
        ),
      );
    });
    const dots = scatter(r, outline, 2 + Math.floor(r() * 4), [0.08, 0.21], 0.07);
    return { outline, dots, holes: dots.map((d) => round(r, d)) };
  },
  ginger(r) {
    const [arm, leg, fat] = [between(r, -0.18, 0.22), between(r, 0, 0.16), between(r, 0.92, 1.15)];
    const half = [
      [0.21, -0.98],
      [0.33, -0.77],
      [0.27, -0.55],
      [0.24, -0.44],
      [0.5, -0.4 + arm * 0.5],
      [0.8, -0.42 + arm],
      [0.94, -0.26 + arm],
      [0.8, -0.1 + arm],
      [0.44, -0.04 + arm * 0.3],
      [0.37, 0.24],
      [0.46 + leg, 0.6],
      [0.56 + leg, 0.88],
      [0.4 + leg, 1.04],
      [0.2 + leg, 0.94],
      [0.09, 0.56],
    ].map(([x, y]) => pt(x * fat, y));
    const left = half.map(({ x, y }) => pt(-x, y)).reverse();
    return { outline: spline([pt(0, -1.05), ...jitter(r, half, 0.03), ...jitter(r, left, 0.03)]) };
  },
  melon(r) {
    // a slice; somebody had a bite already
    const span = between(r, 2.7, 3.1);
    const rind = Array.from({ length: 34 }, (_, i) => arc(1, span)(i / 33));
    const [a, b] = [rind[33], rind[0]];
    const [bite, wide] = [between(r, 0.3, 0.7), between(r, 0.2, 0.3)];
    const top: Pt[] = [];
    for (let i = 1; i < 40; i++) {
      const t = i / 40;
      const k = Math.abs(t - bite) / (wide / 2);
      // three teeth
      const deep = k < 1 ? 0.2 * Math.sqrt(1 - k * k) + 0.03 * Math.abs(Math.sin(k * 4.7)) : 0;
      top.push(pt(lerp(a.x, b.x, t), lerp(a.y, b.y, t) + deep));
    }
    return { outline: [...rind, ...top] };
  },
  croissant(r) {
    const [span, fat] = [between(r, 2.5, 3.3), between(r, 0.32, 0.4)];
    const rolls = 6;
    return strip(
      arc(0.74, span),
      (t) =>
        (fat * Math.sin(Math.PI * t) ** 0.75 + 0.05) *
        (0.92 + 0.1 * Math.abs(Math.sin(t * rolls * Math.PI))) *
        cap(t, 0.03),
      72,
    );
  },
  carrot(r) {
    const [bend, fat] = [between(r, -0.3, 0.3), between(r, 0.22, 0.31)];
    const shift = r() * TAU;
    return strip(
      (t) => pt(lerp(-1, 1, t), bend * (1 - (2 * t - 1) ** 2)),
      (t) => {
        // the green first, then the root
        if (t < 0.17) return (0.1 + 0.05 * Math.abs(Math.sin(t * 60))) * cap(t, 0.03);
        const k = (t - 0.17) / 0.83;
        const root = fat * smooth(Math.min(1, k * 9)) * (1 - k * 0.86);
        return Math.max(0.05, root + 0.012 * Math.sin(k * 26 + shift)) * cap(t, 0.02);
      },
      64,
    );
  },
  sausage(r) {
    const [span, fat] = [between(r, 0.5, 1.7), between(r, 0.17, 0.23)];
    const [thick, at] = [between(r, 0.04, 0.12), r()];
    return strip(arc(1.7 / Math.max(1, span), span), (t) => {
      const bulge = 1 + thick * Math.cos((t - at) * 5);
      return fat * bulge * cap(t, 0.09);
    });
  },
  toast(r) {
    const slice = [
      [-0.72, -0.9],
      [0, -0.96],
      [0.72, -0.9],
      [1, -0.62],
      [0.86, -0.3],
      [0.84, 0.3],
      [0.82, 0.86],
      [0, 0.92],
      [-0.82, 0.86],
      [-0.84, 0.3],
      [-0.86, -0.3],
      [-1, -0.62],
    ].map(([x, y]) => pt(x, y));
    // cut crooked by the baker
    const lean = between(r, -0.18, 0.18);
    return {
      outline: spline(jitter(r, slice, 0.06)).map((p) => pt(p.x * (1 + lean * p.y), p.y)),
    };
  },
};

const kept = new Map<string, FoodShape>();

/** The food on its board: turned any way, always about as big. */
export function foodShape({ kind, seed }: Food): FoodShape {
  const id = `${kind}:${seed}`;
  let shape = kept.get(id);
  if (shape) return shape;
  const r = rng(seed);
  const { outline, holes = [], dots = [], spine = [] } = SKETCHES[kind](r);
  const w = r() * TAU;
  const [cos, sin] = [Math.cos(w), Math.sin(w)];
  const turn = (p: Pt) => pt(p.x * cos - p.y * sin, p.x * sin + p.y * cos);
  const turned = outline.map(turn);
  const xs = turned.map((p) => p.x);
  const ys = turned.map((p) => p.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const scale = (2 * REACH) / Math.max(x1 - x0, y1 - y0);
  const [mx, my] = [(x0 + x1) / 2, (y0 + y1) / 2];
  const board = (p: Pt) => {
    const q = turn(p);
    return pt(50 + (q.x - mx) * scale, 50 + (q.y - my) * scale);
  };
  shape = {
    outline: outline.map(board),
    holes: holes.map((h) => h.map(board)),
    dots,
    spine,
    scale,
    local(x, y) {
      const [qx, qy] = [(x - 50) / scale + mx, (y - 50) / scale + my];
      return pt(qx * cos + qy * sin, -qx * sin + qy * cos);
    },
  };
  // only the last few are ever asked for again
  if (kept.size > 24) kept.clear();
  kept.set(id, shape);
  return shape;
}
