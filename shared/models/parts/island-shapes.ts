/**
 * Shapes of the island pack (../packs/island.ts) that `Sculpt` does not have: palm fronds, broad
 * leaves, thatched roofs, ragged rock with coloured bands, boat hulls, sails, flames. They draw
 * into the current frame of a `Sculpt`, like its own shapes.
 */
import { tone, type Color, type Sculpt, type V2, type V3 } from '../sculpt.ts';

const TAU = Math.PI * 2;
export type Rnd = () => number;

/** A flat polygon that looks away from `from` (or towards it): nobody has to count corners. */
export function face(s: Sculpt, pts: V3[], c: Color, from: V3, towards = false) {
  const [a, b, d] = pts;
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const mid = [0, 1, 2].map((k) => pts.reduce((q, p) => q + p[k], 0) / pts.length - from[k]);
  const out = n[0] * mid[0] + n[1] * mid[1] + n[2] * mid[2] >= 0;
  s.poly(out !== towards ? pts : [...pts].reverse(), tone(c, 1));
}

/** An upright prism over a convex outline (x, z), closed at the top and the bottom. */
export function prism(
  s: Sculpt,
  line: V2[],
  y0: number,
  y1: number,
  c: Color,
  { top = c, flare = 1 }: { top?: Color; flare?: number } = {},
) {
  const cx = line.reduce((q, p) => q + p[0], 0) / line.length;
  const cz = line.reduce((q, p) => q + p[1], 0) / line.length;
  const mid: V3 = [cx, (y0 + y1) / 2, cz];
  const up = line.map(([x, z]): V3 => [cx + (x - cx) * flare, y1, cz + (z - cz) * flare]);
  const low = line.map(([x, z]): V3 => [x, y0, z]);
  line.forEach((_, i) => {
    const n = (i + 1) % line.length;
    face(s, [low[i], low[n], up[n], up[i]], c, mid);
  });
  face(s, up, top, mid);
  face(s, low, tone(c, 0.6), mid);
}

/**
 * A solid of revolution whose columns have colours of their own (parasols, balls): `[radius,
 * height]` points from the bottom to the top, ends open unless their radius is 0.
 */
export function gores(
  s: Sculpt,
  line: V2[],
  color: (column: number, row: number) => Color,
  { sides = 8, inside }: { sides?: number; inside?: Color } = {},
) {
  const p = (i: number, k: number): V3 => {
    const a = (i / sides) * TAU;
    return [Math.sin(a) * line[k][0], line[k][1], Math.cos(a) * line[k][0]];
  };
  for (let k = 0; k + 1 < line.length; k++)
    for (let i = 0; i < sides; i++) {
      const pts = [p(i, k), p(i + 1, k), p(i + 1, k + 1), p(i, k + 1)];
      if (line[k + 1][0] < 0.001) pts.length = 3;
      else if (line[k][0] < 0.001) pts.splice(1, 1);
      s.poly(pts, tone(color(i, k), 1));
      if (inside !== undefined) s.poly([...pts].reverse(), tone(inside, i % 2 ? 1 : 0.92));
    }
}

/** the middle line of a leaf that starts at the origin towards +z and bends from angle a0 to a1 */
function rib(len: number, a0: number, a1: number, n: number): V3[] {
  const out: V3[] = [[0, 0, 0]];
  for (let i = 0; i < n; i++) {
    const a = a0 + (a1 - a0) * (i / Math.max(1, n - 1));
    const [, y, z] = out[i];
    out.push([0, y + (Math.sin(a) * len) / n, z + (Math.cos(a) * len) / n]);
  }
  return out;
}

export interface LeafOptions {
  len: number;
  /** half the width at the widest place */
  w: number;
  /** how steeply it starts and ends (rad, up is +) */
  a0: number;
  a1: number;
  n?: number;
  /** how far the edges hang below the rib (share of the width) */
  fold?: number;
}

/** A palm or fern leaf towards +z: saw-toothed on both sides of a rib, folded like a roof. */
export function frond(s: Sculpt, c: Color, { len, w, a0, a1, n = 5, fold = 0.45 }: LeafOptions) {
  const r = rib(len, a0, a1, n);
  for (const side of [1, -1])
    for (let i = 0; i < n; i++) {
      const k = (i + 0.5) / n;
      const out = w * (0.55 + 0.75 * Math.sin(Math.min(1, k * 1.15) * Math.PI * 0.78 + 0.35)) * 0.8;
      const [p, q] = [r[i], r[i + 1]];
      const step: V3 = [0, q[1] - p[1], q[2] - p[2]];
      const pts: V3[] = [
        p,
        q,
        // the tooth reaches past the end of its piece
        [side * out, q[1] + step[1] * 0.45 - out * fold, q[2] + step[2] * 0.45],
        [side * out * 0.62, p[1] + step[1] * 0.35 - out * fold * 0.62, p[2] + step[2] * 0.35],
      ];
      s.sheet(side > 0 ? pts : pts.reverse(), tone(c, (side > 0 ? 1 : 0.86) * (0.9 + k * 0.22)));
    }
}

/** A broad, smooth leaf towards +z (banana, monstera): two tones, a light rib. */
export function paddle(s: Sculpt, c: Color, { len, w, a0, a1, n = 5, fold = -0.25 }: LeafOptions) {
  const r = rib(len, a0, a1, n);
  const half = (i: number) =>
    i === 0 || i === n ? 0.02 : w * Math.sin((i / n) ** 0.8 * Math.PI) ** 0.6;
  for (const side of [1, -1])
    for (let i = 0; i < n; i++) {
      const [p, q, a, b] = [r[i], r[i + 1], half(i), half(i + 1)];
      const pts: V3[] = [
        p,
        q,
        [side * b, q[1] - b * fold, q[2]],
        [side * a, p[1] - a * fold, p[2]],
      ];
      s.sheet(
        side > 0 ? pts : pts.reverse(),
        tone(c, (side > 0 ? 1.04 : 0.84) * (i % 2 ? 1 : 0.95)),
      );
    }
}

/**
 * A thatched hip roof over w × d, h high: `tiers` layers of straw, each with a ragged fringe. Its
 * lower edge is at y = 0.
 */
export function thatch(
  s: Sculpt,
  w: number,
  d: number,
  h: number,
  c: Color,
  {
    tiers = 3,
    ridge = 0.25,
    fringe = 0.22,
  }: { tiers?: number; ridge?: number; fringe?: number } = {},
) {
  const step = h / tiers;
  for (let k = 0; k < tiers; k++) {
    // each layer starts wider than the one below ends
    const low = 1 - k / tiers;
    const up = Math.max(0, 1 - (k + 1) / tiers - (k < tiers - 1 ? 0.06 : 0));
    const at = (f: number): V2 => [
      (w / 2) * (ridge + (1 - ridge) * f),
      Math.max(0.05, (d / 2) * f),
    ];
    const [a, b] = [at(low), at(up)];
    const [y0, y1] = [k * step, (k + 1) * step + (k < tiers - 1 ? 0.02 : 0)];
    const col = tone(c, 0.88 + k * 0.1);
    const p = (q: V2, y: number, i: number): V3 => [
      i === 0 || i === 3 ? -q[0] : q[0],
      y,
      i < 2 ? q[1] : -q[1],
    ];
    const mid: V3 = [0, (y0 + y1) / 2, 0];
    for (let i = 0; i < 4; i++) {
      const n = (i + 1) % 4;
      const [p0, p1] = [p(a, y0, i), p(a, y0, n)];
      face(s, [p0, p1, p(b, y1, n), p(b, y1, i)], tone(col, i % 2 ? 0.92 : 1), mid);
      // the fringe: teeth of uneven length that hang down from the edge
      const len = Math.hypot(p1[0] - p0[0], p1[2] - p0[2]);
      const m = Math.max(3, Math.round(len / 0.3));
      for (let j = 0; j < m; j++) {
        const on = (f: number, y: number, out: number): V3 => [
          (p0[0] + (p1[0] - p0[0]) * f) * out,
          y,
          (p0[2] + (p1[2] - p0[2]) * f) * out,
        ];
        const drop = fringe * (0.7 + 0.3 * Math.sin(j * 2.4 + i + k * 1.7));
        const t: V3[] = [
          on(j / m, y0, 1),
          on((j + 1) / m, y0, 1),
          on((j + 0.78) / m, y0 - drop, 1.03),
          on((j + 0.22) / m, y0 - drop, 1.03),
        ];
        const shadeOf = (j + k) % 2 ? 0.84 : 0.97;
        face(s, t, tone(col, shadeOf), mid);
        if (k === 0) face(s, t, tone(col, 0.6), mid, true);
      }
    }
    face(
      s,
      [0, 1, 2, 3].map((i) => p(a, y0, i)),
      tone(c, 0.5),
      mid,
    );
  }
}

export interface CragOptions {
  sides?: number;
  /** how far corners are pushed in and out (share of the radius) */
  rough?: number;
  /** the same for heights (share of the distance to the next row) */
  roughY?: number;
  sx?: number;
  sz?: number;
  /** the outline: a factor for the radius at an angle */
  shape?: (angle: number) => number;
  /** the colour of the flat top (none: open) */
  cap?: Color;
}

/**
 * Rock (or an island) from a profile of `[radius, height]` rows, outside to inside: triangles with
 * uneven corners, one colour per band. Returns the corners row by row, to lay things on them.
 */
export function crag(
  s: Sculpt,
  line: V2[],
  paint: (row: number, column: number) => Color,
  rnd: Rnd,
  { sides = 9, rough = 0.14, roughY = 0.4, sx = 1, sz = 1, shape = () => 1, cap }: CragOptions = {},
): V3[][] {
  const p = line.map(([r, y], k) =>
    Array.from({ length: sides }, (_, i): V3 => {
      const a = ((i + (k % 2) * 0.5) / sides) * TAU;
      const q = r * shape(a) * (1 + (rnd() * 2 - 1) * rough);
      const dy = k ? Math.abs(y - line[k - 1][1]) : 0;
      return [Math.sin(a) * q * sx, y + (rnd() - 0.5) * dy * roughY, Math.cos(a) * q * sz];
    }),
  );
  const tri = (a: V3, b: V3, e: V3, c: Color) => s.poly([a, b, e], tone(c, 0.93 + rnd() * 0.12));
  for (let k = 0; k + 1 < p.length; k++)
    for (let i = 0; i < sides; i++) {
      const n = (i + 1) % sides;
      const c = paint(k, i);
      if (k % 2) {
        tri(p[k][i], p[k][n], p[k + 1][n], c);
        tri(p[k][i], p[k + 1][n], p[k + 1][i], c);
      } else {
        tri(p[k][i], p[k][n], p[k + 1][i], c);
        tri(p[k][n], p[k + 1][n], p[k + 1][i], c);
      }
    }
  if (cap !== undefined) {
    const lid = p[p.length - 1];
    const mid = [0, 1, 2].map((q) => lid.reduce((t, v) => t + v[q], 0) / sides) as V3;
    for (let i = 0; i < sides; i++) tri(lid[i], lid[(i + 1) % sides], mid, cap);
  }
  return p;
}

/** A band that runs down a `crag` along one column (lava, water), `w` wide, just above the rock. */
export function stream(
  s: Sculpt,
  p: V3[][],
  column: number,
  w: (row: number) => number,
  color: (row: number) => Color,
  { from = 0, to = p.length - 1, lift = 0.06 }: { from?: number; to?: number; lift?: number } = {},
) {
  const sides = p[0].length;
  const at = (k: number, side: -1 | 0 | 1): V3 => {
    // odd rows stand half a column further: step back, so that it runs down with a slight bend only
    const half = p[k][1];
    const width = Math.hypot(half[0] - p[k][0][0], half[2] - p[k][0][2]) || 1;
    const u = column + sides - (k % 2 ? 0.35 : 0) + (side * w(k)) / 2 / width;
    const [i, f] = [Math.floor(u), u - Math.floor(u)];
    const [a, b] = [p[k][i % sides], p[k][(i + 1) % sides]];
    const q = [0, 1, 2].map((j) => a[j] + (b[j] - a[j]) * f);
    const r = Math.hypot(q[0], q[2]) || 1;
    const up = lift * (side ? 0.6 : 1);
    return [q[0] + (q[0] / r) * up, q[1] + up, q[2] + (q[2] / r) * up];
  };
  for (let k = from; k < to; k++) {
    s.poly([at(k, -1), at(k, 0), at(k + 1, 0), at(k + 1, -1)], tone(color(k), 1));
    s.poly([at(k, 0), at(k, 1), at(k + 1, 1), at(k + 1, 0)], tone(color(k), 0.94));
  }
}

export interface HullOptions {
  len: number;
  /** the widest place */
  w: number;
  /** the edge amidships, above the water (y = 0) */
  h: number;
  /** how deep it reaches under the water */
  keel: number;
  /** how much the edge rises to the bow and to the stern */
  bow?: number;
  stern?: number;
  /** width of the stern (share) */
  back?: number;
  /** how far the bow leans forward */
  rake?: number;
  /** height of the floor inside */
  floor: number;
  n?: number;
  /** planks: under water and lower half, upper half */
  c: Color;
  band?: Color;
  rim: Color;
  inside: Color;
  deck?: Color;
}

/** Where a hull's edge is, along its length (t: 0 stern … 1 bow). */
export interface HullLine {
  /** half the width at the edge */
  hw(t: number): number;
  top(t: number): number;
  z(t: number): number;
}

/** A boat's hull with its bow to +z, the waterline at y = 0: planks outside, a floor, a thick rim. */
export function hull(s: Sculpt, o: HullOptions): HullLine {
  const { len, w, h, keel, floor, bow = 0.25, stern = 0.1, back = 0.6, rake = 0.2, n = 7 } = o;
  const hw = (t: number) =>
    (w / 2) *
    (t < 0.45
      ? back + (1 - back) * Math.sin(((t / 0.45) * Math.PI) / 2)
      : Math.max(0.03, Math.cos((((t - 0.45) / 0.55) * Math.PI) / 2) ** 0.7));
  const top = (t: number) =>
    h + (t > 0.4 ? bow * ((t - 0.4) / 0.6) ** 2 : stern * ((0.4 - t) / 0.4) ** 2);
  const z0 = (t: number) => (t - 0.5) * len;
  const lean = (t: number, y: number) => rake * t ** 3 * ((y + keel) / (h + keel));
  const low = (t: number) => -keel + (t > 0.72 ? ((t - 0.72) / 0.28) ** 2 * (keel + h * 0.35) : 0);
  // a cross-section: from the keel's edge up to the rim
  const at = (t: number, f: number, inset = 0): V3 => {
    const y = low(t) + (top(t) - low(t)) * f;
    const x = Math.max(0.01, hw(t) * (0.55 + 0.45 * Math.min(1, f * 1.25) ** 0.7) - inset);
    return [x, y, z0(t) + lean(t, y)];
  };
  const wall = Math.min(0.09, w * 0.05);
  // the floor follows the outline at its own height
  const inner = (t: number): V3 => {
    const y = Math.max(floor, low(t) + 0.04);
    const p = at(t, (y - low(t)) / (top(t) - low(t)), wall);
    return [p[0], y, p[2]];
  };
  s.mirror(() => {
    for (let i = 0; i < n; i++) {
      const [t, u] = [i / n, (i + 1) / n];
      const mid: V3 = [0, h / 2, z0((t + u) / 2)];
      const k = i % 2 ? 1 : 0.95;
      const rows = [0, 0.38, 0.72, 1];
      for (let r = 0; r < 3; r++)
        face(
          s,
          [at(t, rows[r]), at(u, rows[r]), at(u, rows[r + 1]), at(t, rows[r + 1])],
          tone(r === 2 ? (o.band ?? o.c) : o.c, k * (r === 0 ? 0.82 : 1)),
          mid,
        );
      // the bottom, half of it
      const [a, b] = [at(t, 0), at(u, 0)];
      face(s, [a, b, [0, b[1], b[2]], [0, a[1], a[2]]], tone(o.c, 0.7), [0, 9, 0]);
      const [e, g] = [inner(t), inner(u)];
      face(s, [e, g, at(u, 1, wall), at(t, 1, wall)], tone(o.inside, k), mid, true);
      face(
        s,
        [e, g, [0, g[1], g[2]], [0, e[1], e[2]]],
        tone(o.deck ?? o.inside, k * 1.05),
        [0, -9, 0],
      );
      const [p, q] = [at(t, 1, wall / 2), at(u, 1, wall / 2)];
      s.beam([p[0], p[1] - 0.02, p[2]], [q[0], q[1] - 0.02, q[2]], wall * 1.3, o.rim, wall * 1.7);
    }
    // the flat stern, outside and inside
    const rows = [0, 0.38, 0.72, 1].map((f) => at(0, f));
    for (let r = 0; r < 3; r++)
      face(
        s,
        [rows[r], rows[r + 1], [0, rows[r + 1][1], rows[r + 1][2]], [0, rows[r][1], rows[r][2]]],
        tone(r === 2 ? (o.band ?? o.c) : o.c, 0.88),
        [0, 0, 9],
      );
    const [e, g] = [inner(0), at(0, 1, wall)];
    face(
      s,
      [e, g, [0, g[1], g[2]], [0, e[1], e[2]]].map(([x, y, z]): V3 => [x, y, z + 0.05]),
      tone(o.inside, 0.8),
      [0, 0, -9],
    );
  });
  const b = at(0, 1);
  s.beam([-b[0], b[1] - 0.02, b[2]], [b[0], b[1] - 0.02, b[2]], wall * 1.7, o.rim, wall * 1.3);
  return { hw, top, z: (t) => z0(t) + lean(t, top(t)) };
}

/** A square sail that bellies towards +z, its lower edge at y = 0; `stripes`: rows in turn. */
export function squareSail(
  s: Sculpt,
  w: number,
  h: number,
  belly: number,
  colors: Color[],
  { rows = 4, top = 0.86 }: { rows?: number; top?: number } = {},
) {
  const x = [-0.5, -0.2, 0.2, 0.5];
  const p = (i: number, k: number): V3 => {
    const f = k / rows;
    const side = i === 0 || i === 3 ? 0.45 : 1;
    return [
      x[i] * w * (1 - (1 - top) * f),
      f * h + (i === 1 || i === 2 ? (1 - f) * h * 0.06 : 0),
      Math.sin(Math.min(1, f * 0.85 + 0.15) * Math.PI) * belly * side,
    ];
  };
  for (let k = 0; k < rows; k++)
    for (let i = 0; i < 3; i++)
      s.sheet(
        [p(i, k), p(i + 1, k), p(i + 1, k + 1), p(i, k + 1)],
        tone(colors[k % colors.length], [0.93, 1, 0.88][i]),
      );
}

/** A flame, standing: yellow at the bottom, red at the tip. Draw it in a moving part. */
export function flame(s: Sculpt, r: number, h: number) {
  s.glow(() =>
    s.lathe(
      [
        [r * 0.55, 0],
        [r, h * 0.28],
        [r * 0.62, h * 0.6],
        [0, h],
      ],
      [0xffe98a, 0xffc23c, 0xff7a2a],
      { sides: 6 },
    ),
  );
}

/** A rope that hangs between two points. */
export function rope(s: Sculpt, a: V3, b: V3, sag: number, c: Color, r = 0.03, n = 4) {
  const pts = Array.from({ length: n + 1 }, (_, i): V3 => {
    const f = i / n;
    return [
      a[0] + (b[0] - a[0]) * f,
      a[1] + (b[1] - a[1]) * f - sag * 4 * f * (1 - f),
      a[2] + (b[2] - a[2]) * f,
    ];
  });
  for (let i = 0; i < n; i++)
    s.along(pts[i], pts[i + 1], (l) =>
      s.cyl(r, l + r * 0.5, c, { sides: 4, cap: false, base: false }),
    );
}

/** A five-petal flower facing +z. */
export function blossom(s: Sculpt, r: number, c: Color, heart: Color) {
  for (let i = 0; i < 5; i++)
    s.roll((i / 5) * TAU, () =>
      s.sheet(
        [
          [0, 0, 0],
          [r * 0.42, r * 0.55, r * 0.12],
          [0, r, r * 0.2],
          [-r * 0.42, r * 0.55, r * 0.12],
        ],
        tone(c, i % 2 ? 0.9 : 1.05),
      ),
    );
  s.put({ z: r * 0.05, tilt: Math.PI / 2 }, () => s.cyl(r * 0.16, r * 0.4, heart, { sides: 5 }));
}

/**
 * A crooked tube of rock through points in the x-y plane (an arch, a horn): `radii` per point.
 * `paint` gets how much a face looks up (−1 … 1) and its height.
 */
export function rockTube(
  s: Sculpt,
  pts: V2[],
  radii: number[],
  paint: (up: number, y: number) => Color,
  rnd: Rnd,
  { sides = 7, rough = 0.16, depth = 1 }: { sides?: number; rough?: number; depth?: number } = {},
) {
  const rings = pts.map(([x, y], k) => {
    const [a, b] = [pts[Math.max(0, k - 1)], pts[Math.min(pts.length - 1, k + 1)]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const [tx, ty] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    return Array.from({ length: sides }, (_, i): V3 => {
      const f = ((i + (k % 2) * 0.5) / sides) * TAU;
      const r = radii[k] * (1 + (rnd() * 2 - 1) * rough);
      return [x - ty * Math.cos(f) * r, y + tx * Math.cos(f) * r, Math.sin(f) * r * depth];
    });
  });
  const tri = (a: V3, b: V3, c: V3, mid: V3) => {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const out = [0, 1, 2].reduce((q, k) => q + n[k] * (a[k] - mid[k]), 0) < 0 ? -1 : 1;
    const up = (n[1] * out) / (Math.hypot(...n) || 1);
    face(s, [a, b, c], tone(paint(up, (a[1] + b[1] + c[1]) / 3), 0.93 + rnd() * 0.12), mid);
  };
  for (let k = 0; k + 1 < rings.length; k++) {
    const mid: V3 = [(pts[k][0] + pts[k + 1][0]) / 2, (pts[k][1] + pts[k + 1][1]) / 2, 0];
    for (let i = 0; i < sides; i++) {
      const n = (i + 1) % sides;
      const [a, b] = [rings[k], rings[k + 1]];
      if (k % 2) {
        tri(a[i], a[n], b[n], mid);
        tri(a[i], b[n], b[i], mid);
      } else {
        tri(a[i], a[n], b[i], mid);
        tri(a[n], b[n], b[i], mid);
      }
    }
  }
}
