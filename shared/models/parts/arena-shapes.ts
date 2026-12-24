/**
 * The shapes of the arena pack (../packs/arena.ts): blown-up cushions and tubes, hazard stripes,
 * chequers, chevrons. Everything here looks like a toy made of tarpaulin and foam: edges are cut
 * off, tubes have seams, and a dark foot keeps the pieces apart from the floor.
 */
import { C } from '../palette.ts';
import { mixColor, rgb, tone, type Color, type Sculpt, type V2, type V3 } from '../sculpt.ts';

const TAU = Math.PI * 2;

/** a colour with some white in it: the upper side of plastic and tarpaulin */
export const light = (c: Color, k = 0.28) => mixColor(c, C.white, k);
/** a colour with some deep purple in it: the shady side, a line in the same material */
export const deep = (c: Color, k = 0.3) => mixColor(c, C.ink, k);

/**
 * A skin over rings of points, from the bottom to the top. Every ring has the same number of
 * points, counter-clockwise seen from above. `c`: one colour or one per section.
 */
export function loft(
  s: Sculpt,
  rings: V3[][],
  c: (k: number, i: number) => Color,
  { cap, base }: { cap?: Color; base?: Color } = {},
) {
  const n = rings[0].length;
  for (let k = 0; k + 1 < rings.length; k++)
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      s.poly([rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i]], rgb(c(k, i)));
    }
  if (cap !== undefined) s.poly(rings[rings.length - 1], rgb(cap));
  if (base !== undefined) s.poly([...rings[0]].reverse(), rgb(base));
}

/** The outline (x, z) of a regular polygon; with 4 sides and `cut` a square with cut corners. */
export const polygon = (sides: number, r: number, phase = Math.PI / sides): V2[] =>
  Array.from({ length: sides }, (_, i) => {
    const a = phase + (i / sides) * TAU;
    return [Math.sin(a) * r, Math.cos(a) * r];
  });
export const rectangle = (w: number, d: number, cut: number): V2[] => {
  const [x, z, a, b] = [w / 2, d / 2, w / 2 - cut, d / 2 - cut];
  return [
    [-a, z],
    [a, z],
    [x, b],
    [x, -b],
    [a, -z],
    [-a, -z],
    [-x, -b],
    [-x, b],
  ];
};

/** the same outline, smaller by the factor k */
export const shrink = (line: V2[], k: number): V2[] => line.map(([x, z]) => [x * k, z * k]);
/** a ring of an outline at height y, made smaller by the factor k */
export const at = (line: V2[], y: number, k = 1): V3[] => line.map(([x, z]) => [x * k, y, z * k]);

/** A flat, straight-sided piece with any convex outline. */
export function prism(s: Sculpt, line: V2[], y0: number, y1: number, side: Color, top: Color) {
  loft(s, [at(line, y0), at(line, y1)], () => side, { cap: top, base: tone(side, 0.6) });
}

/** A foam cushion: a box whose twelve edges are cut off by `b`. */
export function cushion(
  s: Sculpt,
  w: number,
  h: number,
  d: number,
  c: Color,
  {
    x = 0,
    y = 0,
    z = 0,
    b = Math.min(0.12, h / 3, w / 3, d / 3),
    top = light(c),
  }: { x?: number; y?: number; z?: number; b?: number; top?: Color } = {},
) {
  const [out, small] = [rectangle(w, d, b), rectangle(w - 2 * b, d - 2 * b, b * 0.5)];
  s.at(x, y, z, () =>
    loft(
      s,
      [at(small, 0), at(out, b), at(out, h - b), at(small, h)],
      (k) => (k === 2 ? mixColor(c, top, 0.6) : k ? c : tone(c, 0.8)),
      { cap: top, base: tone(c, 0.6) },
    ),
  );
}

/** One blown-up section of a tube, standing on the ground: thin at the seams. */
export function puff(s: Sculpt, r: number, h: number, c: Color, sides = 8, closed = true) {
  s.lathe(
    [
      [r * 0.8, 0],
      [r, h * 0.24],
      [r, h * 0.76],
      [r * 0.8, h],
    ],
    c,
    { sides, cap: closed ? undefined : false, base: closed ? undefined : false },
  );
}

/** A blown-up tube through points, a section between each two, the colours taking turns. */
export function hose(s: Sculpt, pts: V3[], r: number, colors: Color[], sides = 8) {
  for (let i = 0; i + 1 < pts.length; i++)
    s.along(pts[i], pts[i + 1], (len) => puff(s, r, len, colors[i % colors.length], sides));
}

/** Points on an arc in the x-y plane, from the right over the top to the left. */
export const arch = (r: number, n: number, { y = 0, h = r, from = 0, to = Math.PI } = {}): V3[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / n;
    return [Math.cos(a) * r, y + Math.sin(a) * h, 0];
  });

/** the part of a convex polygon between two x */
function clip(pts: V2[], x0: number, x1: number): V2[] {
  const cut = (list: V2[], x: number, keep: 1 | -1) => {
    const out: V2[] = [];
    list.forEach((a, i) => {
      const b = list[(i + 1) % list.length];
      const [p, q] = [(a[0] - x) * keep, (b[0] - x) * keep];
      if (p >= 0) out.push(a);
      if (p * q < 0) out.push([x, a[1] + ((b[1] - a[1]) * p) / (p - q)]);
    });
    return out;
  };
  const left = cut(pts, x0, 1);
  return left.length ? cut(left, x1, -1) : left;
}

/** Slanted stripes facing +z, the bottom middle at the origin: the sign for danger. */
export function hazard(
  s: Sculpt,
  w: number,
  h: number,
  { z = 0, y = 0, a = C.yellow as Color, b = C.ink as Color, step = 0.26 } = {},
) {
  const n = Math.max(2, Math.round(w / step / 2) * 2);
  const k = w / n;
  for (let i = -Math.ceil(h / k); i < n; i++) {
    const x = -w / 2 + i * k;
    const band = clip(
      [
        [x, 0],
        [x + k, 0],
        [x + k + h, h],
        [x + h, h],
      ],
      -w / 2,
      w / 2,
    );
    if (band.length > 2)
      s.poly(
        band.map(([p, q]) => [p, y + q, z]),
        rgb(i % 2 ? b : a),
      );
  }
}

/** A box with hazard stripes all around. */
export function hazardBox(
  s: Sculpt,
  w: number,
  h: number,
  d: number,
  { x = 0, y = 0, z = 0, top = C.coal as Color, step = 0.26, b = C.ink as Color } = {},
) {
  s.at(x, y, z, () => {
    s.block(w, h, d, C.dark, { top });
    for (const [turn, wide, far] of [
      [0, w, d],
      [1, d, w],
      [2, w, d],
      [3, d, w],
    ])
      s.turn((turn * Math.PI) / 2, () =>
        hazard(s, wide - 0.02, h - 0.02, { z: far / 2 + 0.01, y: 0.01, step, b }),
      );
  });
}

/** A chequered field facing +z, the bottom middle at the origin. */
export function checker(
  s: Sculpt,
  nx: number,
  ny: number,
  px: number,
  { z = 0, y = 0, a = C.white as Color, b = C.ink as Color } = {},
) {
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < ny; j++)
      s.panel(px, px, (i + j) % 2 ? b : a, { x: (i - (nx - 1) / 2) * px, y: y + j * px, z });
}

/** An arrow head lying flat (y: how high) that points away from the viewer, to −z. */
export function chevron(s: Sculpt, w: number, d: number, c: Color, { y = 0, z = 0, t = 0.5 } = {}) {
  const k = d * t;
  s.mirror(() =>
    s.poly(
      [
        [0, y, z - d / 2],
        [0, y, z - d / 2 + k],
        [w / 2, y, z + d / 2],
        [w / 2, y, z + d / 2 - k],
      ],
      rgb(c),
    ),
  );
}

/** A flat star outline (x, y), its middle at the origin. */
export const star = (r: number, inner = 0.45, n = 5): V2[] =>
  Array.from({ length: n * 2 }, (_, i) => {
    const a = Math.PI / 2 + (i / (n * 2)) * TAU;
    const q = i % 2 ? r * inner : r;
    return [Math.cos(a) * q, Math.sin(a) * q];
  });

/** draws `fn` (made to face +z) lying on its back, facing up; its top points to −z */
export const lying = (s: Sculpt, y: number, fn: () => void) => s.put({ y, tilt: -Math.PI / 2 }, fn);

/** A strip d wide (in z) along a line in the x-y plane (x going up), seen from above. */
export function strip(
  s: Sculpt,
  line: V2[],
  d: number,
  color: (i: number) => Color,
  { z = 0 } = {},
) {
  for (let i = 0; i + 1 < line.length; i++) {
    const [[x0, y0], [x1, y1]] = [line[i], line[i + 1]];
    s.poly(
      [
        [x0, y0, z - d / 2],
        [x0, y0, z + d / 2],
        [x1, y1, z + d / 2],
        [x1, y1, z - d / 2],
      ],
      rgb(color(i)),
    );
  }
}

/** A spike standing on the ground: dark at the foot, a bright tip. */
export function spike(s: Sculpt, r: number, h: number, c: Color = C.silver, tip: Color = C.red) {
  s.lathe(
    [
      [r, 0],
      [r * 0.38, h * 0.62],
      [0, h],
    ],
    [c, tip],
    { sides: 5, base: false },
  );
}

/** A little spectator: a skittle in a jersey. */
export function fan(s: Sculpt, jersey: Color, skin: Color, arms: boolean) {
  s.lathe(
    [
      [0.17, 0],
      [0.2, 0.3],
      [0.09, 0.5],
    ],
    jersey,
    { sides: 5, base: false, cap: false },
  );
  s.at(0, 0.6, 0, () => s.ball(0.15, skin, { sides: 5, rings: 3 }));
  if (arms)
    for (const x of [-1, 1])
      s.beam([x * 0.14, 0.36, 0], [x * 0.27, 0.74, 0.02], 0.08, tone(jersey, 0.85));
}

/** A car tyre lying flat. */
export function tyre(s: Sculpt, r: number, h: number, c: Color) {
  s.lathe(
    [
      [r * 0.92, 0],
      [r, h * 0.25],
      [r, h * 0.75],
      [r * 0.86, h],
      [r * 0.52, h * 0.94],
    ],
    [c, c, light(c, 0.12), deep(c, 0.4)],
    { sides: 9, cap: C.ink, base: false },
  );
}
