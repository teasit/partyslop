/**
 * Shapes the battlefield pack (../packs/battlefield.ts) builds its things from: side silhouettes for
 * vehicles, wheels and tracks, round bodies with a belly of another colour, hulls and walls lofted
 * from outlines, jagged walls, lattices and sandbags. All draw into the current frame of a `Sculpt`.
 */
import { rgb, tone, type Color, type Sculpt, type V2, type V3 } from '../sculpt.ts';
import { C } from '../palette.ts';

const TAU = Math.PI * 2;

/** toy soldier green, and the sand of its desert cousins */
export const ARMY = 0x86a04c;
export const KHAKI = 0xc9b06c;

/**
 * A side silhouette: the outline in (z, y) – forwards, up – `w` wide along x, its middle at x. What
 * drives is drawn like this: its side view is exactly this outline.
 */
export function profile(
  s: Sculpt,
  line: V2[],
  w: number,
  c: Color,
  { x = 0, y = 0, z = 0, rim = c }: { x?: number; y?: number; z?: number; rim?: Color } = {},
) {
  s.put({ x, y, z, turn: -Math.PI / 2 }, () => s.extrude(line, w, c, { side: rim, back: c }));
}

/** A flat plate: the outline in (x, z), `d` thick, its middle at y = 0 (wings, floors, rotor blades). */
export function plate(s: Sculpt, line: V2[], d: number, c: Color, under: Color = tone(c, 0.75)) {
  s.tilt(Math.PI / 2, () => s.extrude(line, d, under, { side: tone(c, 0.9), back: c }));
}

/** A wheel at x > 0, seen from outside (+x); draw it inside `s.mirror` for the pair. */
export function wheel(
  s: Sculpt,
  x: number,
  y: number,
  z: number,
  r: number,
  w: number,
  hub: Color = C.steel,
  { sides = 10, tyre = C.dark }: { sides?: number; tyre?: Color } = {},
) {
  s.at(x - w / 2, y, z, () => {
    s.cyl(r, w, tyre, { axis: 'x', sides });
    s.cyl(r * 0.55, w + 0.03, hub, { axis: 'x', sides: 8, base: false });
  });
}

/** A spoked cart wheel at x, both sides alike. */
export function cartWheel(
  s: Sculpt,
  x: number,
  y: number,
  z: number,
  r: number,
  c: Color = C.woodLight,
  rim: Color = C.woodDark,
) {
  s.put({ x, y, z, turn: Math.PI / 2 }, () => {
    const n = 10;
    const p = (i: number, q: number, d: number): V3 => [
      Math.cos((i / n) * TAU) * q,
      Math.sin((i / n) * TAU) * q,
      d,
    ];
    const [q, h] = [r * 0.78, 0.06];
    for (let i = 0; i < n; i++) {
      s.poly([p(i, q, h), p(i, r, h), p(i + 1, r, h), p(i + 1, q, h)], rgb(rim));
      s.poly([p(i + 1, q, -h), p(i + 1, r, -h), p(i, r, -h), p(i, q, -h)], rgb(rim));
      s.poly([p(i, r, h), p(i, r, -h), p(i + 1, r, -h), p(i + 1, r, h)], tone(rim, 0.9));
      s.poly([p(i + 1, q, h), p(i + 1, q, -h), p(i, q, -h), p(i, q, h)], tone(rim, 0.7));
    }
    for (let i = 0; i < 3; i++)
      s.roll((i / 3) * Math.PI, () => s.block(0.07, 2 * q + 0.02, 0.07, c, { y: -q - 0.01 }));
    s.at(0, 0, -0.1, () => s.cyl(r * 0.2, 0.2, c, { axis: 'z', sides: 8 }));
  });
}

/** One track of a tank at x > 0 from z0 to z1, `h` high, with road wheels; inside `s.mirror`. */
export function track(
  s: Sculpt,
  x: number,
  z0: number,
  z1: number,
  h: number,
  w: number,
  hub: Color,
  wheels = 4,
) {
  const e = h * 0.5;
  profile(
    s,
    [
      [z0 + e * 0.75, 0],
      [z1 - e * 0.9, 0],
      [z1, h * 0.52],
      [z1 - e * 0.15, h * 0.86],
      [z1 - e * 0.55, h],
      [z0 + e * 0.5, h],
      [z0, h * 0.75],
      [z0, h * 0.42],
    ],
    w,
    C.coal,
    { x, rim: C.dark },
  );
  const r = Math.min(h * 0.36, (z1 - z0 - h * 0.7) / wheels / 2.1);
  for (let i = 0; i < wheels; i++) {
    const z = z0 + h * 0.62 + ((z1 - z0 - h * 1.3) * i) / Math.max(1, wheels - 1);
    s.at(x + w / 2 - 0.02, h * 0.46, z, () => {
      s.cyl(r, 0.06, hub, { axis: 'x', sides: 8, base: false });
      s.cyl(r * 0.4, 0.09, tone(hub, 0.6), { axis: 'x', sides: 6, base: false });
    });
  }
}

/**
 * A round body along +z: `[radius, z]` points from the back to the front. `color` gets how far up a
 * strip looks (1 top … −1 belly), its segment and its number going round.
 */
export function spindle(
  s: Sculpt,
  line: V2[],
  color: Color | ((up: number, k: number, i: number) => Color),
  { sides = 10, squash = 1 }: { sides?: number; squash?: number } = {},
) {
  const col = typeof color === 'function' ? color : () => color;
  const p = (i: number, k: number): V3 => {
    const a = ((i + 0.5) / sides) * TAU;
    return [Math.sin(a) * line[k][0], Math.cos(a) * line[k][0] * squash, line[k][1]];
  };
  for (let k = 0; k + 1 < line.length; k++)
    for (let i = 0; i < sides; i++) {
      const pts = [p(i + 1, k), p(i, k), p(i, k + 1), p(i + 1, k + 1)];
      if (line[k + 1][0] < 0.001) pts.length = 3;
      else if (line[k][0] < 0.001) pts.splice(1, 1);
      s.poly(pts, rgb(col(Math.cos(((i + 1) / sides) * TAU), k, i)));
    }
  const ring = (k: number) => Array.from({ length: sides }, (_, i) => p(i, k));
  const end = line.length - 1;
  if (line[end][0] > 0.001) s.poly(ring(end).reverse(), tone(col(0, end - 1, 0), 0.92));
  if (line[0][0] > 0.001) s.poly(ring(0), tone(col(0, 0, 0), 0.75));
}

/**
 * A body between outlines (each with as many corners, counter-clockwise seen from above, from the
 * bottom up): hulls, sloped walls, turrets. `c`: one colour, or one per storey.
 */
export function loft(s: Sculpt, rings: V3[][], c: Color | Color[], top?: Color) {
  const list = Array.isArray(c) && typeof c[0] === 'number' && c[0] <= 1 ? [c as Color] : c;
  const col = (k: number): Color =>
    Array.isArray(list) ? (list as Color[])[Math.min(k, list.length - 1)] : (list as Color);
  for (let k = 0; k + 1 < rings.length; k++) {
    const n = rings[k].length;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      s.poly([rings[k][i], rings[k][j], rings[k + 1][j]], rgb(col(k)));
      s.poly([rings[k][i], rings[k + 1][j], rings[k + 1][i]], rgb(col(k)));
    }
  }
  s.poly(rings[rings.length - 1], rgb(top ?? col(rings.length - 2)));
  s.poly([...rings[0]].reverse(), tone(col(0), 0.6));
}

/** a rectangle as an outline for `loft` */
export const rect = (w: number, d: number, y: number, z = 0, x = 0): V3[] => [
  [x - w / 2, y, z + d / 2],
  [x + w / 2, y, z + d / 2],
  [x + w / 2, y, z - d / 2],
  [x - w / 2, y, z - d / 2],
];

/** A boat's outline at height y for `loft`: a pointed bow at +z, a cut-off stern. */
export const hullLine = (w: number, z0: number, z1: number, y: number, stern = 0.75): V3[] => {
  const l = z1 - z0;
  return [
    [0, y, z1],
    [w * 0.32, y, z1 - l * 0.13],
    [w / 2, y, z1 - l * 0.34],
    [w / 2, y, z0 + l * 0.15],
    [(w / 2) * stern, y, z0],
    [(-w / 2) * stern, y, z0],
    [-w / 2, y, z0 + l * 0.15],
    [-w / 2, y, z1 - l * 0.34],
    [-w * 0.32, y, z1 - l * 0.13],
  ];
};

/** One piece of a jagged wall: from where to where along x, and its heights at both ends. */
export interface WallPiece {
  w: number;
  h0: number;
  h1: number;
  /** a hole (window, door) from … to (m) */
  gap?: [number, number];
}

/** A wall along x (from x = 0), `d` thick, made of pieces whose tops may be broken. */
export function brokenWall(s: Sculpt, pieces: WallPiece[], d: number, c: Color, edge: Color) {
  let x = 0;
  for (const { w, h0, h1, gap } of pieces) {
    const [a, b] = [x, x + w];
    x = b;
    const part = (y0: number, p: number, q: number) =>
      s.extrude(
        [
          [a, y0],
          [b, y0],
          [b, q],
          [a, p],
        ],
        d,
        c,
        { side: edge, back: tone(c, 0.94) },
      );
    if (!gap) part(0, h0, h1);
    else {
      if (gap[0] > 0) part(0, gap[0], gap[0]);
      if (Math.min(h0, h1) > gap[1] + 0.02) part(gap[1], h0, h1);
    }
  }
}

/** A round wall (radius R outside, `d` thick), one height per side: ruins, gun nests, crowns. */
export function ringWall(
  s: Sculpt,
  R: number,
  d: number,
  heights: number[],
  c: Color | ((i: number) => Color),
  { r2 = R, inner = 0.75 }: { r2?: number; inner?: number } = {},
) {
  const n = heights.length;
  const top = Math.max(...heights);
  const p = (i: number, y: number, cut: number): V3 => {
    const a = ((i + 0.5) / n) * TAU;
    const r = R + ((r2 - R) * y) / top - cut;
    return [Math.sin(a) * r, y, Math.cos(a) * r];
  };
  for (let i = 0; i < n; i++) {
    const h = heights[i];
    if (h <= 0) continue;
    const col = typeof c === 'function' ? c(i) : c;
    const j = i + 1;
    s.poly([p(i, 0, 0), p(j, 0, 0), p(j, h, 0), p(i, h, 0)], rgb(col));
    s.poly([p(j, 0, d), p(i, 0, d), p(i, h, d), p(j, h, d)], tone(col, inner));
    s.poly([p(i, h, 0), p(j, h, 0), p(j, h, d), p(i, h, d)], tone(col, 1.12));
    // the ends show where the neighbour is lower
    if (heights[(i + 1) % n] < h)
      s.poly([p(j, 0, 0), p(j, 0, d), p(j, h, d), p(j, h, 0)], rgb(col));
    if (heights[(i + n - 1) % n] < h)
      s.poly([p(i, 0, d), p(i, 0, 0), p(i, h, 0), p(i, h, d)], tone(col, 0.9));
  }
}

/** A lattice mast: four legs from w0 to w1 wide, h high, with `n` storeys of crossed bars. */
export function lattice(
  s: Sculpt,
  w0: number,
  w1: number,
  h: number,
  n: number,
  thick: number,
  c: Color,
  { cross = true, brace = tone(c, 0.85) }: { cross?: boolean; brace?: Color } = {},
) {
  const at = (y: number) => (w0 + ((w1 - w0) * y) / h) / 2;
  for (const x of [-1, 1])
    for (const z of [-1, 1]) s.beam([x * at(0), 0, z * at(0)], [x * at(h), h, z * at(h)], thick, c);
  s.ring(4, 0, () => {
    for (let k = 0; k < n; k++) {
      const [y0, y1] = [(h * k) / n, (h * (k + 1)) / n];
      const [a, b] = [at(y0), at(y1)];
      const flip = k % 2 ? -1 : 1;
      if (cross) s.beam([-a * flip, y0, a], [b * flip, y1, b], thick * 0.7, brace);
      s.beam([-b, y1, b - 0.01], [b, y1, b - 0.01], thick * 0.8, brace);
    }
  });
}

/** A sandbag lying along x, its middle at the origin, standing on y = 0. */
export function sandbag(s: Sculpt, w: number, h: number, d: number, c: Color) {
  const [a, b, e] = [w / 2, d / 2, h * 0.5];
  const cut = 0.72;
  loft(
    s,
    [rect(w * cut, d * cut, 0), rect(2 * a, 2 * b, e), rect(w * 0.8, d * 0.6, h)],
    [tone(c, 0.82), c],
    tone(c, 1.08),
  );
}

/** A dashed row of small raised stones on a wall facing +z, for texture that reads from afar. */
export function stones(
  s: Sculpt,
  w: number,
  h: number,
  z: number,
  n: number,
  c: Color,
  rnd: () => number,
) {
  for (let i = 0; i < n; i++) {
    const [bw, bh] = [0.28 + rnd() * 0.2, 0.18];
    s.block(bw, bh, 0.045 + (i % 6) * 0.007, tone(c, rnd() < 0.5 ? 0.84 : 1.12), {
      x: (rnd() - 0.5) * (w - bw - 0.1),
      y: 0.1 + rnd() * (h - bh - 0.15),
      z,
    });
  }
}

/** A square tower or post that gets thinner: w0 wide below, w1 above. */
export const taper = (s: Sculpt, w0: number, w1: number, h: number, c: Color, cap: Color = c) =>
  s.cyl(w0 * Math.SQRT1_2, h, c, { top: w1 * Math.SQRT1_2, sides: 4, cap });

/** A heap of puffs: smoke, steam, dust. */
export function puffs(s: Sculpt, list: [number, number, number, number][], c: Color) {
  for (const [x, y, z, r] of list) s.at(x, y, z, () => s.ball(r, c, { sides: 7, rings: 4 }));
}

/** A thick pipe round a bend without bulges: its middle line lies in the plane with the normal `n`. */
export function bentPipe(s: Sculpt, pts: V3[], n: V3, r: number, c: Color, sides = 10) {
  const unit = (v: V3): V3 => {
    const l = Math.hypot(...v) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  const rings = pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    // the direction at a corner is the mean of both sides
    const [u, v] = [
      unit([p[0] - a[0], p[1] - a[1], p[2] - a[2]]),
      unit([b[0] - p[0], b[1] - p[1], b[2] - p[2]]),
    ];
    const t = unit([u[0] + v[0], u[1] + v[1], u[2] + v[2]]);
    const q: V3 = [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]];
    return Array.from({ length: sides }, (_, k): V3 => {
      const w = ((k + 0.5) / sides) * TAU;
      const [x, y] = [Math.cos(w) * r, Math.sin(w) * r];
      return [p[0] + q[0] * x + n[0] * y, p[1] + q[1] * x + n[1] * y, p[2] + q[2] * x + n[2] * y];
    });
  });
  for (let i = 0; i + 1 < rings.length; i++)
    for (let k = 0; k < sides; k++) {
      const j = (k + 1) % sides;
      s.poly([rings[i][k], rings[i][j], rings[i + 1][j], rings[i + 1][k]], rgb(c));
    }
  s.poly([...rings[0]].reverse(), tone(c, 0.7));
  s.poly(rings[rings.length - 1], tone(c, 0.7));
}
