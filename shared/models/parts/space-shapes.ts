/**
 * Shapes that the space pack (../packs/space.ts) uses again and again: glass one can look through,
 * portholes, globes, hoses, fins, dishes, flames, an astronaut. Fronts look to +z.
 */
import { C } from '../palette.ts';
import { rgb, tone, type Color, type Sculpt, type V2, type V3 } from '../sculpt.ts';

const TAU = Math.PI * 2;

/**
 * A glass dome one can look into. There is no transparency in the kit, so only the far side of the
 * glass is drawn (faces that look inwards), with ribs all round and two streaks of light in front.
 */
export function glassDome(
  s: Sculpt,
  r: number,
  {
    sides = 12,
    rings = 3,
    squash = 1,
    glass = 0x4f6fb8,
    rib = C.white,
    wide = 0.1,
    /** a rib on every n-th corner */
    every = 2,
    shine = true,
  }: {
    sides?: number;
    rings?: number;
    squash?: number;
    glass?: Color;
    rib?: Color;
    wide?: number;
    every?: number;
    shine?: boolean;
  } = {},
) {
  const p = (a: number, e: number, k: number, side = 0): V3 => [
    Math.sin(a) * Math.cos(e) * r * k + Math.cos(a) * side,
    Math.sin(e) * r * k * squash,
    Math.cos(a) * Math.cos(e) * r * k - Math.sin(a) * side,
  ];
  const up = (i: number) => (i / rings) * (Math.PI / 2);
  const line: V2[] = Array.from({ length: rings + 1 }, (_, i) => [
    i === rings ? 0 : Math.cos(up(i)) * r,
    Math.sin(up(i)) * r * squash,
  ]);
  s.lathe(
    [...line].reverse(),
    line.map((_, i) => tone(glass, 1.25 - i * 0.12)),
    { sides, cap: false, base: false },
  );
  const h = wide / 2;
  const phase = Math.PI / sides;
  for (let i = 0; i < sides; i += every) {
    const a = phase + (i / sides) * TAU;
    for (let k = 0; k < rings; k++) {
      const [e0, e1] = [up(k), up(k + 1) - (k + 1 === rings ? 0.06 : 0)];
      const strip = (q: number) => [
        p(a, e0, q, -h),
        p(a, e0, q, h),
        p(a, e1, q, h),
        p(a, e1, q, -h),
      ];
      s.poly(strip(1.02), rgb(rib));
      s.poly(strip(0.985).reverse(), tone(rib, 0.8));
    }
  }
  if (rings > 1) {
    // one band half way up
    const e = up(1);
    const w = h / r;
    const band = (q: number): V2[] =>
      [e - w, e + w].map((v) => [Math.cos(v) * r * q, Math.sin(v) * r * q * squash]);
    s.lathe(band(1.03), rib, { sides, cap: false, base: false });
    s.lathe(band(0.98).reverse(), tone(rib, 0.8), { sides, cap: false, base: false });
  }
  s.at(0, r * squash * 0.985, 0, () => s.cyl(wide * 1.6, wide * 0.7, rib, { sides: 6 }));
  if (!shine) return;
  const streak = (a: number, w: number, e0: number, e1: number) =>
    s.poly(
      [p(a, e0, 1.005), p(a + w, e0, 1.005), p(a + w * 0.7, e1, 1.005), p(a - w * 0.3, e1, 1.005)],
      rgb(0xe4f6ff),
    );
  s.glow(() => {
    streak(-0.62, 0.16, 0.62, 0.95);
    streak(-0.36, 0.07, 0.62, 0.95);
  });
}

/** A round window: a thick frame along +z from the origin, a shining pane in it. */
export function porthole(
  s: Sculpt,
  r: number,
  { frame = C.steel, pane = C.yellow, d = 0.12 }: { frame?: Color; pane?: Color; d?: number } = {},
) {
  s.cyl(r, d, frame, { axis: 'z', sides: 10, top: r * 0.92 });
  s.glow(() => {
    s.disc(r * 0.68, pane, { z: d + 0.012 });
    s.poly(
      [
        [-r * 0.42, r * 0.02, d + 0.024],
        [-r * 0.2, -r * 0.1, d + 0.024],
        [r * 0.2, r * 0.44, d + 0.024],
        [-r * 0.06, r * 0.5, d + 0.024],
      ],
      tone(pane, 1.5),
    );
  });
}

/**
 * A ball whose radius and colour depend on the direction: planets, asteroids, eggs. Its middle is
 * the origin. `lit`: these faces glow.
 */
export function globe(
  s: Sculpt,
  {
    sides = 12,
    rings = 8,
    r,
    color,
    lit,
  }: {
    sides?: number;
    rings?: number;
    r: (dir: V3) => number;
    color: (dir: V3) => Color;
    lit?: (dir: V3) => boolean;
  },
) {
  const at = (i: number, k: number): { d: V3; p: V3 } => {
    const e = -Math.PI / 2 + (k / rings) * Math.PI;
    // every other ring is turned by half a side: triangles instead of a grid
    const a = (((i % sides) + (k % 2) * 0.5) / sides) * TAU;
    const pole = k === 0 || k === rings;
    const d: V3 = pole
      ? [0, k ? 1 : -1, 0]
      : [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)];
    const q = r(d);
    return { d, p: [d[0] * q, d[1] * q, d[2] * q] };
  };
  const tri = (...c: { d: V3; p: V3 }[]) => {
    const m = [0, 1, 2].map((j) => (c[0].d[j] + c[1].d[j] + c[2].d[j]) / 3);
    const l = Math.hypot(...m);
    const d: V3 = [m[0] / l, m[1] / l, m[2] / l];
    const draw = () =>
      s.poly(
        c.map((v) => v.p),
        rgb(color(d)),
      );
    if (lit?.(d)) s.glow(draw);
    else draw();
  };
  for (let k = 0; k < rings; k++)
    for (let i = 0; i < sides; i++) {
      const [a, b, c, d] = [at(i, k), at(i + 1, k), at(i, k + 1), at(i + 1, k + 1)];
      if (k === 0) tri(a, d, c);
      else if (k === rings - 1) tri(a, b, c);
      else if (k % 2) {
        tri(a, b, d);
        tri(a, d, c);
      } else {
        tri(a, b, c);
        tri(b, d, c);
      }
    }
}

/** `n` random directions, evenly spread enough (craters, continents). */
export const directions = (n: number, rnd: () => number): V3[] =>
  Array.from({ length: n }, (_, i) => {
    const y = 1 - ((i + 0.5) / n) * 2;
    const a = i * 2.4 + rnd() * 1.4;
    const q = Math.sqrt(1 - y * y);
    return [Math.sin(a) * q, y, Math.cos(a) * q];
  });
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** A smooth tube through points that gets thinner: tentacles, stems, hoses. Few triangles. */
export function hose(
  s: Sculpt,
  pts: V3[],
  r0: number,
  r1: number,
  c: Color | ((i: number) => Color),
  sides = 6,
) {
  const n = pts.length - 1;
  const norm = (v: V3): V3 => {
    const l = Math.hypot(...v) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  const cross = (a: V3, b: V3): V3 => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  // carried along the curve, so that the tube does not twist
  let side: V3 = [1, 0, 0.013];
  const rows = pts.map((p, i) => {
    const [a, b] = [pts[Math.max(0, i - 1)], pts[Math.min(n, i + 1)]];
    const u = norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    const k = dot(side, u);
    let v: V3 = [side[0] - u[0] * k, side[1] - u[1] * k, side[2] - u[2] * k];
    if (Math.hypot(...v) < 0.05) v = cross(u, [0, 0.1, 1]);
    side = norm(v);
    const f = cross(side, u);
    const r = r0 + ((r1 - r0) * i) / n;
    return Array.from({ length: sides }, (_, j): V3 => {
      const t = (j / sides) * TAU;
      const [x, z] = [Math.sin(t) * r, Math.cos(t) * r];
      return [
        p[0] + side[0] * x + f[0] * z,
        p[1] + side[1] * x + f[1] * z,
        p[2] + side[2] * x + f[2] * z,
      ];
    });
  });
  const col = (i: number) => rgb(typeof c === 'function' ? c(i) : c);
  for (let i = 0; i < n; i++)
    for (let j = 0; j < sides; j++) {
      const q = (j + 1) % sides;
      s.poly([rows[i][j], rows[i][q], rows[i + 1][q], rows[i + 1][j]], col(i));
    }
  s.poly(rows[n], col(n - 1));
  s.poly([...rows[0]].reverse(), tone(col(0), 0.7));
}

/** Flat plates standing out around y: the outline is [distance from the axis, height]. */
export function fins(s: Sculpt, n: number, line: V2[], d: number, c: Color, phase = 0) {
  for (let i = 0; i < n; i++)
    s.turn(phase + (i / n) * TAU - Math.PI / 2, () =>
      s.extrude(line, d, c, { side: tone(c, 0.85) }),
    );
}

/** An outline lying flat, [x, z], its middle at y = 0: wings. `c` is the colour from above. */
export function slab(s: Sculpt, line: V2[], d: number, c: Color, under: Color = tone(c, 0.6)) {
  s.tilt(Math.PI / 2, () => s.extrude(line, d, under, { side: tone(c, 0.82), back: c }));
}

/** A ring lying flat, from radius a to b, seen from above (and with `both` from below). */
export function washer(
  s: Sculpt,
  a: number,
  b: number,
  c: Color,
  { y = 0, sides = 16, both = false }: { y?: number; sides?: number; both?: boolean } = {},
) {
  const o = { sides, cap: false, base: false } as const;
  s.lathe(
    [
      [b, y],
      [a, y],
    ],
    c,
    o,
  );
  if (both)
    s.lathe(
      [
        [a, y],
        [b, y],
      ],
      tone(c, 0.8),
      o,
    );
}

/** A round dish that opens to +y, with the little horn in its middle. */
export function dish(s: Sculpt, r: number, c: Color, { sides = 12, horn = C.pink as Color } = {}) {
  const line: V2[] = [
    [r * 0.12, 0],
    [r * 0.62, r * 0.13],
    [r, r * 0.4],
  ];
  s.lathe(line, tone(c, 0.8), { sides, cap: false });
  s.lathe(
    [
      [r * 1.0, r * 0.4],
      [r * 0.6, r * 0.17],
      [0, r * 0.05],
    ],
    [tone(c, 0.96), tone(c, 1.06)],
    { sides, base: false },
  );
  s.torus(r, r * 0.045, tone(c, 1.1), { sides, tube: 4, y: r * 0.4 });
  for (let i = 0; i < 3; i++)
    s.turn((i / 3) * TAU, () =>
      s.beam([0, r * 0.18, r * 0.62], [0, r * 0.72, 0.02], Math.max(0.035, r * 0.05), C.slate),
    );
  s.glow(() => s.at(0, r * 0.74, 0, () => s.ball(r * 0.11, horn, { sides: 6, rings: 4 })));
}

/** The fire of an engine: from the origin down to −y, white hot to orange. */
export function flame(
  s: Sculpt,
  r: number,
  h: number,
  hot: Color = C.yellow,
  cool: Color = C.orange,
) {
  s.glow(() =>
    s.lathe(
      [
        [0, -h],
        [r * 0.62, -h * 0.55],
        [r, -h * 0.2],
        [r * 0.8, 0],
      ],
      [cool, tone(cool, 1.15), hot],
      { sides: 8 },
    ),
  );
}

/** Slanted yellow and dark stripes on a board w × h facing +z, its bottom middle at the origin. */
export function hazard(s: Sculpt, w: number, h: number, n: number, c: Color = C.yellow, z = 0) {
  s.panel(w, h, c, { z });
  const step = w / n;
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + i * step;
    s.poly(
      [
        [x, 0, z + 0.012],
        [x + step * 0.5, 0, z + 0.012],
        [x + step, h, z + 0.012],
        [x + step * 0.5, h, z + 0.012],
      ],
      rgb(C.dark),
    );
  }
}

/** A wheel: its axle runs along x, its middle is the origin. */
export function wheel(s: Sculpt, r: number, w: number, hub: Color) {
  s.at(-w / 2, 0, 0, () => s.cyl(r, w, C.coal, { axis: 'x', sides: 10, base: C.coal }));
  s.at(-w / 2 - 0.03, 0, 0, () =>
    s.cyl(r * 0.55, w + 0.06, hub, { axis: 'x', sides: 8, base: hub }),
  );
  // chunky treads
  for (let i = 0; i < 6; i++)
    s.put({ tilt: (i / 6) * TAU }, () =>
      s.block(w + 0.02, 0.06, r * 0.26, tone(C.slate, 0.85), { y: r * 0.93 }),
    );
}

/** A crystal with facets in two tones, so that it still has edges when it glows. */
export function gem(s: Sculpt, r: number, h: number, c: Color, sides = 6) {
  const p = (i: number, q: number, y: number): V3 => {
    const a = (i / sides) * TAU;
    return [Math.sin(a) * q, y, Math.cos(a) * q];
  };
  const tones = [1, 0.72, 0.88, 0.62, 0.95, 0.76];
  for (let i = 0; i < sides; i++) {
    const k = tones[i % tones.length];
    s.poly(
      [p(i, r * 0.72, 0), p(i + 1, r * 0.72, 0), p(i + 1, r, h * 0.62), p(i, r, h * 0.62)],
      tone(c, k),
    );
    s.poly([p(i, r, h * 0.62), p(i + 1, r, h * 0.62), [0, h, 0]], tone(c, k * 1.35));
  }
}

/** A five-pointed star outline, its middle at the origin. */
export const star = (r: number, inner = 0.45, points = 5): V2[] =>
  Array.from({ length: points * 2 }, (_, i) => {
    const a = (i / (points * 2)) * TAU;
    const q = i % 2 ? r * inner : r;
    return [Math.sin(a) * q, Math.cos(a) * q];
  });

/** Legs of a lander: n struts from (r, h) out to feet at radius `out`. */
export function landingLegs(
  s: Sculpt,
  n: number,
  r: number,
  h: number,
  out: number,
  c: Color,
  phase = 0,
) {
  s.ring(
    n,
    0,
    () => {
      s.beam([0, h, r], [0, 0.12, out], 0.1, c);
      s.beam([0, h * 0.45, r * 0.8], [0, 0.35, out - (out - r) * 0.28], 0.07, tone(c, 0.85));
      s.at(0, 0, out, () => s.cyl(0.24, 0.1, C.steel, { top: 0.16, sides: 8 }));
    },
    phase,
  );
}

/** An astronaut, 1.8 m tall. `color` maps the usual colours (a statue is all stone). */
export function spaceman(
  s: Sculpt,
  suit: Color,
  accent: Color,
  { wave = false, stone }: { wave?: boolean; stone?: Color } = {},
) {
  const k = (c: Color, shade = 1) => (stone === undefined ? c : tone(stone, shade));
  const cloth = k(suit);
  s.mirror((side) => {
    s.block(0.24, 0.2, 0.38, k(C.slate, 0.85), { x: 0.16, z: 0.04, top: k(C.steel), bevel: 0.05 });
    s.at(0.16, 0.18, 0, () => s.cyl(0.13, 0.5, k(suit, 0.95), { top: 0.15, sides: 7 }));
    s.at(0.16, 0.36, 0, () => s.cyl(0.155, 0.07, k(accent, 0.85), { sides: 7 }));
    const up = wave && side === 1;
    const [elbow, hand]: [V3, V3] = up
      ? [
          [0.55, 1.2, 0.04],
          [0.62, 1.55, 0.1],
        ]
      : [
          [0.44, 0.93, 0.02],
          [0.42, 0.68, 0.14],
        ];
    hose(s, [[0.24, 1.17, 0], elbow, hand], 0.13, 0.1, cloth, 6);
    s.at(...hand, () => s.ball(0.115, k(accent, 0.85), { sides: 6, rings: 4 }));
  });
  s.scaled([1, 1, 0.8], () =>
    s.lathe(
      [
        [0.25, 0.6],
        [0.31, 0.74],
        [0.34, 1.05],
        [0.29, 1.22],
        [0.2, 1.3],
      ],
      cloth,
      { sides: 8 },
    ),
  );
  s.scaled([1, 1, 0.82], () =>
    s.lathe(
      [
        [0.335, 0.7],
        [0.345, 0.78],
      ],
      k(accent, 0.85),
      { sides: 8, cap: false, base: false },
    ),
  );
  // the pack on the back, the panel on the chest
  s.block(0.5, 0.62, 0.22, k(C.steel, 0.9), { y: 0.68, z: -0.33, top: k(C.silver), bevel: 0.05 });
  s.block(0.26, 0.2, 0.08, k(C.slate, 0.9), { y: 0.92, z: 0.27 });
  if (stone === undefined)
    s.glow(() => {
      s.panel(0.08, 0.08, C.cyan, { x: -0.06, y: 0.98, z: 0.315 });
      s.panel(0.06, 0.08, C.pink, { x: 0.06, y: 0.98, z: 0.315 });
    });
  s.at(0, 1.5, 0, () => helmet(s, 0.3, cloth, k(accent, 0.85), stone));
}

/** A round helmet with a wide visor, its middle at the origin. */
export function helmet(s: Sculpt, r: number, c: Color, accent: Color, stone?: Color) {
  const own = (usual: Color, k: number) => (stone === undefined ? usual : tone(stone, k));
  // turned on its axis along z: the back, the bowl, a rim, the visor – all clean circles
  const line = (from: number, to: number, n: number, k = 1): V2[] =>
    Array.from({ length: n + 1 }, (_, i) => {
      const a = from + ((to - from) * i) / n;
      return [Math.max(0, Math.cos(a) * r * k), Math.sin(a) * r * k];
    });
  const rim = 0.36;
  s.scaled([1, 1, 0.96], () =>
    s.tilt(Math.PI / 2, () => {
      s.lathe(line(-Math.PI / 2, rim, 5), c, { sides: 12 });
      s.lathe(line(rim - 0.04, rim + 0.24, 1, 1.09), own(C.gold, 0.88), { sides: 12 });
      s.lathe(line(rim + 0.12, Math.PI / 2, 3, 1.05), own(C.navy, 0.62), { sides: 12 });
    }),
  );
  s.at(0, -r, 0, () => s.cyl(r * 0.72, r * 0.3, accent, { sides: 10 }));
  if (stone === undefined)
    s.glow(() =>
      s.put({ x: -r * 0.36, y: r * 0.36, z: r * 0.885, turn: -0.38, tilt: -0.38 }, () => {
        s.panel(r * 0.13, r * 0.26, C.foam, { x: -r * 0.12, y: -r * 0.13 });
        s.panel(r * 0.09, r * 0.17, C.foam, { x: r * 0.06, y: -r * 0.04 });
      }),
    );
  s.mirror(() =>
    s.at(r * 0.86, -r * 0.02, -r * 0.12, () =>
      s.cyl(r * 0.26, r * 0.2, accent, { axis: 'x', sides: 7 }),
    ),
  );
}

/** A ray gun, 0.7 m long, pointing to +z; the grip ends at the origin. */
export function rayGunShape(s: Sculpt, c: Color, beam: Color = C.cyan) {
  s.tilt(-0.25, () => s.block(0.09, 0.26, 0.13, C.dark, { bevel: 0.02 }));
  s.at(0, 0.32, -0.2, () => {
    s.tilt(Math.PI / 2, () => {
      s.lathe(
        [
          [0.03, -0.06],
          [0.13, 0.04],
          [0.14, 0.2],
          [0.07, 0.34],
          [0.045, 0.62],
        ],
        [tone(c, 0.8), c, tone(c, 1.12), C.silver],
        { sides: 8 },
      );
      for (const [y, r] of [
        [0.38, 0.12],
        [0.47, 0.1],
        [0.56, 0.08],
      ])
        s.at(0, y, 0, () => s.cyl(r, 0.03, C.yellow, { sides: 8 }));
      s.glow(() => s.at(0, 0.66, 0, () => s.ball(0.065, beam, { sides: 6, rings: 4 })));
    });
    s.glow(() => s.at(0, 0.12, 0.1, () => s.ball(0.06, beam, { sides: 6, rings: 4 })));
  });
}
