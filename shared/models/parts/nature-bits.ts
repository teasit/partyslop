/**
 * Building blocks of the outdoor packs (../packs/nature.ts, ../packs/seasons.ts): crowns, bare
 * branches, snow, grass, flowers, ponds, cliffs, logs and roofs. Everything draws into the current
 * frame of a `Sculpt`.
 */
import { Mesh } from '../mesh.ts';
import { C } from '../palette.ts';
import { type Model, type Placed } from '../model.ts';
import { mixColor, rgb, tone, type Color, type Sculpt, type V2, type V3 } from '../sculpt.ts';
import { blob } from '../trees.ts';

const TAU = Math.PI * 2;
type Rnd = () => number;

/** Which season a tree's `variant` is: the same for every tree of these packs. */
export const SEASON = { summer: 0, autumn: 1, winter: 2, spring: 3 } as const;

/** autumn leaves: a wood of many trees gets all of them */
export const AUTUMN = [0xe8862a, 0xd9542e, 0xe8b02e, 0xc8442e] as const;

/** draws flat things (water, paths) without the contact shadow, which would make them murky */
export function flat(s: Sculpt, fn: () => void) {
  const was = s.ground;
  s.ground = false;
  fn();
  s.ground = was;
}

/** whether y = 0 of the current frame is the ground of the model */
const onGround = (s: Sculpt) => s.ground && Math.abs(s.where([0, 0, 0])[1]) < 1e-6;

/**
 * A lump of leaves (or snow, or hay): a jittered ball around (x, y, z). One that stands on the
 * ground is cut off there (`sit`), so that nothing of it is below.
 */
export function crown(
  s: Sculpt,
  [x, y, z]: V3,
  r: number,
  c: Color,
  rnd: Rnd,
  {
    squash = 0.85,
    seg = 7,
    rings = 2,
    jitter = 0.16,
    deep = r,
    sit = onGround(s),
  }: {
    squash?: number;
    seg?: number;
    rings?: number;
    jitter?: number;
    deep?: number;
    sit?: boolean;
  } = {},
) {
  const to = new Mesh();
  blob(to, x, y, z, r, r * squash, deep, rgb(c), rnd, { seg, rings, jitter });
  for (let i = 0; i < to.idx.length; i += 3) {
    const pts = [0, 1, 2].map((k) => {
      const v = to.idx[i + k] * 3;
      return [to.pos[v], sit ? Math.max(0, to.pos[v + 1]) : to.pos[v + 1], to.pos[v + 2]];
    });
    if (sit && pts.every((p) => p[1] === 0)) continue;
    const v = to.idx[i] * 4;
    s.poly(pts, [to.col[v], to.col[v + 1], to.col[v + 2]]);
  }
}

/** A lump of snow: as `crown`, but bright down to the ground. */
export function drift(s: Sculpt, p: V3, r: number, rnd: Rnd, o: Parameters<typeof crown>[5] = {}) {
  const sit = onGround(s);
  flat(s, () => crown(s, p, r, tone(C.snow, 1.22), rnd, { sit, ...o }));
}

/** A tapered branch from a to b, open at both ends (they end in something). */
export function limb(s: Sculpt, a: V3, b: V3, r0: number, r1: number, c: Color, sides = 5) {
  s.along(a, b, (len) =>
    s.lathe(
      [
        [r0, 0],
        [r1, len],
      ],
      c,
      { sides, cap: false, base: false },
    ),
  );
}

/** A tree without leaves; with snow on its branches in winter. */
export function bareTree(
  s: Sculpt,
  rnd: Rnd,
  {
    height,
    radius,
    bark,
    snow = false,
    arms = 5,
  }: { height: number; radius: number; bark: Color; snow?: boolean; arms?: number },
) {
  const [H, R] = [height, radius];
  const fork = H * 0.42;
  s.cyl(R * 0.2, 0.3, tone(bark, 0.9), { top: R * 0.13, sides: 6, cap: false });
  limb(s, [0, 0, 0], [0, fork, 0], R * 0.14, R * 0.1, bark, 6);
  limb(s, [0, fork - 0.05, 0], [R * 0.08, H, 0], R * 0.1, 0.025, bark);
  const phase = rnd() * TAU;
  for (let i = 0; i < arms; i++) {
    const a = phase + (i / arms) * TAU + (rnd() - 0.5) * 0.5;
    const y0 = fork * (0.82 + 0.3 * (i % 2)) + (i / arms) * H * 0.12;
    const d = R * (0.75 + rnd() * 0.25);
    const [ca, sa] = [Math.cos(a), Math.sin(a)];
    const mid: V3 = [ca * d * 0.55, y0 + H * 0.14, sa * d * 0.55];
    const tip: V3 = [ca * d, y0 + H * (0.3 + rnd() * 0.12), sa * d];
    limb(s, [0, y0, 0], mid, R * 0.075, R * 0.055, bark);
    limb(s, mid, tip, R * 0.055, 0.025, tone(bark, 1.12));
    const b = a + (i % 2 ? 0.8 : -0.8);
    const twig: V3 = [
      mid[0] + Math.cos(b) * R * 0.4,
      mid[1] + H * 0.09,
      mid[2] + Math.sin(b) * R * 0.4,
    ];
    limb(s, mid, twig, R * 0.045, 0.02, tone(bark, 1.12));
    if (snow) {
      drift(s, [tip[0], tip[1] + 0.02, tip[2]], R * 0.26, rnd, { squash: 0.55, seg: 6 });
      drift(s, [twig[0], twig[1] + 0.02, twig[2]], R * 0.2, rnd, { squash: 0.55, seg: 5 });
      drift(s, [mid[0], mid[1] + R * 0.06, mid[2]], R * 0.15, rnd, { squash: 0.5, seg: 5 });
    }
  }
  if (snow) {
    drift(s, [R * 0.08, H, 0], R * 0.24, rnd, { squash: 0.7, seg: 6 });
    flat(s, () => s.dome(R * 0.42, C.snow, { sides: 8, rings: 2, squash: 0.3 }));
  }
}

/** A wavy outline around the origin, [x, z] points in the order `stack` and `lid` want. */
export function outline(
  n: number,
  r: number,
  rnd: Rnd,
  { rough = 0.12, sx = 1, sz = 1 }: { rough?: number; sx?: number; sz?: number } = {},
): V2[] {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * TAU;
    const q = r * (1 + (rnd() * 2 - 1) * rough);
    return [Math.sin(a) * q * sx, Math.cos(a) * q * sz];
  });
}
export const grow = (line: V2[], k: number, by = 0): V2[] =>
  line.map(([x, z]) => {
    const l = Math.hypot(x, z) || 1;
    return [x * k + (x / l) * by, z * k + (z / l) * by];
  });

/** A flat face looking up inside an outline (seen from its middle, every corner is in sight). */
export function lid(s: Sculpt, line: V2[], y: number, c: Color, mid?: V3) {
  const n = line.length;
  const m: V3 = mid ?? [
    line.reduce((q, p) => q + p[0], 0) / n,
    y,
    line.reduce((q, p) => q + p[1], 0) / n,
  ];
  line.forEach((a, i) => {
    const b = line[(i + 1) % n];
    s.poly([[a[0], y, a[1]], [b[0], y, b[1]], m], rgb(c));
  });
}

/**
 * Outlines above each other joined by walls (a plateau, a bank, a mound), each band in its colour.
 * `rnd`: the facets differ a little, as on a rock. `top`: closed there.
 */
export function stack(
  s: Sculpt,
  rings: { line: V2[]; y: number }[],
  colors: Color[],
  { top, rnd }: { top?: Color; rnd?: Rnd } = {},
) {
  const k = () => (rnd ? 0.92 + rnd() * 0.16 : 1);
  for (let j = 0; j + 1 < rings.length; j++) {
    const [lo, hi] = [rings[j], rings[j + 1]];
    const c = colors[Math.min(j, colors.length - 1)];
    const n = lo.line.length;
    for (let i = 0; i < n; i++) {
      const p = (r: { line: V2[]; y: number }, q: number): V3 => {
        const [x, z] = r.line[q % n];
        return [x, r.y, z];
      };
      s.poly([p(lo, i), p(lo, i + 1), p(hi, i + 1)], tone(c, k()));
      s.poly([p(lo, i), p(hi, i + 1), p(hi, i)], tone(c, k()));
    }
  }
  const last = rings[rings.length - 1];
  if (top !== undefined) lid(s, last.line, last.y, top);
}

/** A pond in its bank; `ice`: frozen. The water is at y = 0.05. */
export function pond(
  s: Sculpt,
  line: V2[],
  {
    bank = C.dirt as Color,
    rim = C.grass as Color,
    water = C.water as Color,
    height = 0.13,
  }: { bank?: Color; rim?: Color; water?: Color; height?: number } = {},
) {
  flat(s, () => {
    stack(
      s,
      [
        { line: grow(line, 1, 0.34), y: 0 },
        { line: grow(line, 1, 0.16), y: height },
        { line: grow(line, 1, 0.02), y: height },
        { line: grow(line, 1, -0.06), y: 0.04 },
      ],
      [tone(rim, 0.86), rim, bank],
    );
    lid(s, line, 0.05, tone(water, 1.2));
    lid(s, grow(line, 0.84), 0.065, water);
    lid(s, grow(line, 0.55), 0.08, tone(water, 0.84));
  });
}

/** One blade of grass (a reed's leaf, an agave's): a pointed leaf seen from both sides. */
export function blade(s: Sculpt, a: V3, b: V3, w: number, c: Color, bend = 0.12) {
  // broad side across the direction it leans to
  const [dx, dz] = [b[0] - a[0], b[2] - a[2]];
  const l = Math.hypot(dx, dz) || 1;
  const [sx, sz] = l < 1e-3 ? [1, 0] : [-dz / l, dx / l];
  const m: V3 = [
    a[0] + dx * (0.5 - bend),
    a[1] + (b[1] - a[1]) * (0.5 + bend),
    a[2] + dz * (0.5 - bend),
  ];
  const h = w / 2;
  s.sheet(
    [
      [a[0] + sx * h * 0.7, a[1], a[2] + sz * h * 0.7],
      [a[0] - sx * h * 0.7, a[1], a[2] - sz * h * 0.7],
      [m[0] - sx * h, m[1], m[2] - sz * h],
      [m[0] + sx * h, m[1], m[2] + sz * h],
    ],
    c,
    tone(c, 0.9),
  );
  s.sheet(
    [[m[0] + sx * h, m[1], m[2] + sz * h], [m[0] - sx * h, m[1], m[2] - sz * h], b],
    tone(c, 1.2),
    tone(c, 1.06),
  );
}

/** Blades standing together in a circle of radius r, leaning outwards. */
export function tuft(
  s: Sculpt,
  rnd: Rnd,
  {
    n,
    r,
    h,
    w,
    colors,
    lean = 0.35,
  }: { n: number; r: number; h: number; w: number; colors: readonly Color[]; lean?: number },
) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU * 2.4 + rnd() * 0.8;
    const d = r * Math.sqrt((i + 0.5) / n);
    const k = h * (0.72 + rnd() * 0.4) * (1 - (d / r) * 0.25);
    const out = d + k * lean * (0.3 + d / r);
    blade(
      s,
      [Math.cos(a) * d, 0, Math.sin(a) * d],
      [Math.cos(a) * out, k, Math.sin(a) * out],
      w,
      colors[i % colors.length],
    );
  }
}

/** A blossom looking up (y): a star of petals, a bump in the middle. */
export function blossom(
  s: Sculpt,
  r: number,
  c: Color,
  eye: Color,
  { petals = 5, cup = 0.25 }: { petals?: number; cup?: number } = {},
) {
  const n = petals * 2;
  const p = (i: number): V3 => {
    const a = (i / n) * TAU;
    const q = i % 2 ? r * 0.5 : r;
    return [Math.sin(a) * q, i % 2 ? r * cup * 0.35 : r * cup, Math.cos(a) * q];
  };
  for (let i = 0; i < n; i++) s.sheet([p(i), p(i + 1), [0, 0, 0]], tone(c, i % 2 ? 0.93 : 1));
  s.lathe(
    [
      [r * 0.36, r * 0.1],
      [0, r * 0.42],
    ],
    eye,
    { sides: 5, base: false },
  );
}

/** A log lying along x, its middle at the origin, with light cut ends. */
export function logX(s: Sculpt, r: number, len: number, bark: Color, sides = 7) {
  s.at(-len / 2, 0, 0, () => s.cyl(r, len, bark, { axis: 'x', sides, cap: false, base: false }));
  s.mirror(() =>
    s.put({ x: len / 2, turn: Math.PI / 2 }, () => {
      s.disc(r, C.woodLight, { sides });
      s.disc(r * 0.55, tone(C.woodLight, 0.84), { sides, z: 0.012 });
    }),
  );
}

/**
 * A gable roof, its ridge along z at height h over the eaves: rows of shingles, each lying over the
 * next. `snow`: a thick cover with a wavy edge.
 */
export function gable(
  s: Sculpt,
  w: number,
  h: number,
  d: number,
  c: Color,
  { rows = 4, thick = 0.1, snow }: { rows?: number; thick?: number; snow?: Rnd } = {},
) {
  const l = Math.hypot(w / 2, h);
  const [nx, ny] = [h / l, w / 2 / l];
  const line = (u: number, lift: number): V2 => [(w / 2) * u + nx * lift, h * (1 - u) + ny * lift];
  s.mirror(() => {
    for (let i = 0; i < rows; i++) {
      const [u0, u1] = [i / rows, (i + 1) / rows];
      const q = tone(c, i % 2 ? 0.9 : 1.04);
      s.extrude(
        [line(u0, 0), line(u1, 0), line(u1, thick), line(u0, thick * 0.35)],
        d,
        tone(c, 0.8),
        {
          side: q,
        },
      );
    }
    if (snow) {
      const n = 5;
      for (let i = 0; i < n; i++) {
        const u = 0.62 + snow() * 0.36;
        const t = thick * 0.6 + 0.14;
        s.at(0, 0, ((i + 0.5) / n - 0.5) * (d + 0.06), () =>
          s.extrude(
            [
              line(-0.02, 0),
              line(u, thick * 0.3),
              line(u, t * 0.8),
              line(u - 0.08, t),
              line(-0.02, t),
            ],
            (d + 0.06) / n + 0.005,
            tone(C.snow, 0.95),
            { side: tone(C.snow, 0.98 + snow() * 0.04) },
          ),
        );
      }
    }
  });
  if (!snow)
    s.beam(
      [0, h + thick * 0.5, -d / 2 - 0.03],
      [0, h + thick * 0.5, d / 2 + 0.03],
      0.13,
      tone(c, 0.72),
    );
}

/** the triangle under a gable roof (both sides), as wide as the walls */
export function gableWall(s: Sculpt, w: number, h: number, d: number, c: Color) {
  s.extrude(
    [
      [-w / 2, 0],
      [w / 2, 0],
      [0, h],
    ],
    d,
    c,
    { back: tone(c, 0.92) },
  );
}

/** A lit window with a cross, looking to +z, its middle at the origin. */
export function litWindow(s: Sculpt, w: number, h: number, frame: Color, light: Color = 0xffd98a) {
  s.block(w + 0.14, h + 0.14, 0.06, frame, { y: -h / 2 - 0.07, z: 0.02 });
  s.glow(() => s.panel(w, h, light, { y: -h / 2, z: 0.062 }));
  s.block(0.05, h, 0.02, frame, { y: -h / 2, z: 0.072 });
  s.block(w, 0.05, 0.02, frame, { y: -0.025, z: 0.074 });
}

/**
 * A little log cabin (w × d, its door looks to +z), as it stands in the forest or under snow. The
 * walls are lying logs that cross at the corners.
 */
export function logCabin(
  s: Sculpt,
  { roof, snow, wood = C.wood }: { roof: Color; snow?: Rnd; wood?: Color },
) {
  const [w, d, r, n] = [3.6, 3, 0.17, 6];
  const wall = n * r * 2 * 0.92;
  s.block(w + 0.3, 0.14, d + 0.3, C.stone, { top: C.steel });
  s.at(0, 0.14, 0, () => {
    s.block(w - 0.2, wall, d - 0.2, tone(wood, 0.55));
    for (let i = 0; i < n; i++) {
      const y = r + i * r * 2 * 0.92;
      const c = tone(wood, i % 2 ? 0.92 : 1.06);
      for (const z of [-1, 1]) s.at(0, y, (z * (d - 0.2)) / 2, () => logX(s, r, w + 0.3, c, 6));
      s.turn(Math.PI / 2, () => {
        for (const x of [-1, 1])
          s.at(0, y + r * 0.3, (x * (w - 0.2)) / 2, () => logX(s, r, d + 0.3, tone(c, 0.94), 6));
      });
    }
    // the door, two windows
    s.at(-0.55, 0, d / 2 + 0.05, () => {
      s.block(1, 1.72, 0.12, C.woodDark);
      s.block(0.8, 1.6, 0.06, C.woodLight, { z: 0.06 });
      for (const x of [-0.2, 0, 0.2]) s.block(0.05, 1.56, 0.02, C.wood, { x, z: 0.1 });
      s.at(0.28, 0.8, 0.11, () => s.ball(0.055, C.gold, { sides: 5, rings: 3 }));
    });
    s.at(0.95, 1.1, d / 2 + 0.06, () => litWindow(s, 0.7, 0.6, C.woodDark));
    s.put({ x: w / 2 + 0.06, y: 1.1, turn: Math.PI / 2 }, () => litWindow(s, 0.7, 0.6, C.woodDark));
    s.at(0, wall, 0, () => {
      s.block(w, 0.1, d, tone(wood, 0.8));
      gableWall(s, w - 0.1, 1.42, d - 0.12, tone(wood, 0.95));
      s.at(0, -0.24, 0, () => gable(s, w + 0.7, 1.72, d + 0.8, roof, { snow, thick: 0.1 }));
      s.at(0, 0.62, d / 2 - 0.02, () => s.glow(() => s.disc(0.2, 0xffd98a, { sides: 8 })));
    });
    // the chimney
    s.at(1, wall + 0.6, -0.7, () => {
      s.block(0.55, 1.45, 0.55, C.brick, { top: C.dark });
      s.block(0.68, 0.16, 0.68, tone(C.brick, 0.8), { y: 1.3, top: C.dark });
      if (snow) s.block(0.6, 0.12, 0.6, C.snow, { y: 1.46, bevel: 0.05 });
    });
  });
  // the step
  s.block(1.1, 0.12, 0.5, C.stone, { x: -0.55, z: d / 2 + 0.35, top: C.steel });
}

/** The flames of a camp fire: three pointed tongues, the light one inside. */
export function flame(s: Sculpt, h: number, r: number, rnd: Rnd, c: Color = C.orange) {
  s.glow(() =>
    s.lathe(
      [
        [r * 0.55, 0],
        [r, h * 0.28],
        [r * 0.62, h * 0.6],
        [0, h * (0.95 + rnd() * 0.1)],
      ],
      [tone(c, 1), tone(c, 1.08), mixColor(c, C.yellow, 0.35)],
      { sides: 5, phase: rnd() * 2, base: false },
    ),
  );
}

/** A ribbon between two offsets of a path on the ground (a stream, its banks, a road). */
export function ribbon(s: Sculpt, path: { p: V2; n: V2 }[], [a, ya]: V2, [b, yb]: V2, c: Color) {
  const at = (i: number, o: number, y: number): V3 => {
    const { p, n } = path[i];
    return [p[0] + n[0] * o, y, p[1] + n[1] * o];
  };
  for (let i = 0; i + 1 < path.length; i++)
    s.poly([at(i, a, ya), at(i, b, yb), at(i + 1, b, yb), at(i + 1, a, ya)], rgb(c));
}

/** What a cliff is made of: its rock, a second layer, what grows (or lies) on top. */
export const CLIFFS = [
  { rock: 0x8d839c, layer: 0x756b88, top: C.grass },
  { rock: 0xc9703f, layer: 0xe0935a, top: 0xe8b070 },
  { rock: 0x7f86a6, layer: 0x99a2c2, top: C.snow },
] as const;

/**
 * A cliff along a path of stations (`p`, its outward direction `n`; from left to right seen from
 * the front), closed at the ends and towards the corners `back`. The first and the last station
 * always look the same, so that pieces fit together.
 */
export function cliff(
  s: Sculpt,
  path: { p: V2; n: V2 }[],
  back: V2[],
  h: number,
  rnd: Rnd,
  look: (typeof CLIFFS)[number],
) {
  // height (share of h) and how far it stands out (m): layers with ledges
  const steps: V2[] = [
    [0, 0.34],
    [0.3, 0.2],
    [0.36, 0.3],
    [0.64, 0.1],
    [0.7, 0.2],
    [0.94, 0],
    [1, 0],
  ];
  const last = path.length - 1;
  const off = path.map((_, i) =>
    steps.map(([, o]) => (i === 0 || i === last ? o : o + (rnd() - 0.4) * 0.42)),
  );
  const at = (i: number, k: number): V3 => {
    const { p, n } = path[i];
    const o = off[i][k];
    return [p[0] + n[0] * o, steps[k][0] * h, p[1] + n[1] * o];
  };
  for (let i = 0; i < last; i++)
    for (let k = 0; k + 1 < steps.length; k++) {
      const c = k % 2 ? tone(look.layer, 1.12) : k === 2 ? look.layer : look.rock;
      s.poly([at(i, k), at(i + 1, k), at(i + 1, k + 1)], tone(c, 0.9 + rnd() * 0.18));
      s.poly([at(i, k), at(i + 1, k + 1), at(i, k + 1)], tone(c, 0.9 + rnd() * 0.18));
    }
  // the ends
  const [b0, b1] = [back[back.length - 1], back[0]];
  const all = steps.map((_, k) => k);
  s.poly(
    [[b0[0], 0, b0[1]], ...all.map((k) => at(0, k)), [b0[0], h, b0[1]]],
    tone(look.rock, 0.85),
  );
  s.poly(
    [[b1[0], 0, b1[1]], [b1[0], h, b1[1]], ...all.map((k) => at(last, k)).reverse()],
    tone(look.rock, 0.85),
  );
  for (let i = 0; i + 1 < back.length; i++) {
    const [a, b] = [back[i], back[i + 1]];
    s.poly(
      [
        [a[0], 0, a[1]],
        [b[0], 0, b[1]],
        [b[0], h, b[1]],
        [a[0], h, a[1]],
      ],
      tone(look.rock, 0.8),
    );
  }
  // the cover hangs over the edge in tongues
  const lip = path.map(({ p, n }, i) => {
    const o = 0.24 + (i === 0 || i === last ? 0 : rnd() * 0.1);
    const low = h - (i === 0 || i === last ? 0.3 : i % 2 ? 0.46 + rnd() * 0.2 : 0.18);
    return { x: p[0] + n[0] * o, z: p[1] + n[1] * o, low, p };
  });
  for (let i = 0; i < last; i++) {
    const [a, b] = [lip[i], lip[i + 1]];
    s.poly(
      [
        [a.x, a.low, a.z],
        [b.x, b.low, b.z],
        [b.x, h, b.z],
        [a.x, h, a.z],
      ],
      tone(look.top, 0.8),
    );
    s.poly(
      [
        [b.x, b.low, b.z],
        [a.x, a.low, a.z],
        [a.p[0], a.low, a.p[1]],
        [b.p[0], b.low, b.p[1]],
      ],
      tone(look.top, 0.5),
    );
  }
  lid(s, [...lip.map((q): V2 => [q.x, q.z]), ...back], h, look.top);
}

/** Stations along a straight line of width w at z, for `cliff`. */
export const straightPath = (w: number, z: number, n: number) =>
  Array.from({ length: n + 1 }, (_, i) => ({
    p: [-w / 2 + (i / n) * w, z] as V2,
    n: [0, 1] as V2,
  }));

/**
 * Stations around a corner: from the front (z = `half`) to the right side (x = `half`), starting at
 * x = `from` and ending at z = `from`.
 */
export const cornerPath = (from: number, half: number) =>
  (
    [
      [from, half, 0, 1],
      [from * 0.35, half, 0, 1],
      [half * 0.35, half, 0.2, 0.98],
      [half * 0.8, half * 0.8, 0.71, 0.71],
      [half, half * 0.35, 0.98, 0.2],
      [half, from * 0.35, 1, 0],
      [half, from, 1, 0],
    ] as const
  ).map(([x, z, nx, nz]) => ({ p: [x, z] as V2, n: [nx, nz] as V2 }));

/** For the packs' scenes: a model at several spots, `[x, z, turn, scale, variant]` each. */
export const spots = (
  model: Model,
  list: [x: number, z: number, turn?: number, scale?: number, variant?: number][],
  more: Partial<Placed> = {},
): Placed[] =>
  list.map(([x, z, turn = 0, scale = 1, variant], i) => ({
    model,
    x,
    z,
    turn,
    scale,
    variant,
    seed: i + 1,
    ...more,
  }));
