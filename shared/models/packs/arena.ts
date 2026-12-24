/**
 * Arena & Obstacle Course: what game shows, obstacle courses, platformers and race tracks are made
 * of. Everything looks blown up, padded or bolted together, and says by shape and colour what it does:
 *
 *   yellow and black stripes  danger, keep moving      red       stop, or it throws you off
 *   cyan chevrons             faster, that way         green     safe: checkpoint, goal, on
 *   pink                      you bounce               orange    machinery that carries you
 *   violet, blue (tint)       ground to stand on, walls to run around
 *
 * The grid – pieces fit together when they stand on whole metres:
 *
 *   - A course runs away from the viewer, from +z to −z: ramps and stairs rise to −z, chevrons
 *     point to −z, gates and signs show their face to the runner (+z). Turn pieces by 90°.
 *   - One field is 2 × 2 m. Tiles, stairs, short ramps and pads take one field, long ramps, belts,
 *     bridges and beams 2 × 4 m, pits and bases 4 × 4 m. A 4 m lane is two fields wide: gates and
 *     swinging things span it (their legs stand just outside, |x| > 2).
 *   - Heights go in steps of 0.5 m: a tile is 0.5 m high (put `y: 0.5` on what stands on it),
 *     stairs and ramps climb 1 m, walls are 2 m high, the slide comes down from 2 m.
 *   - Curved walls and curbs fill one field too: they turn by 90° around its corner at (−1, +1),
 *     and their ends meet the straight ones that run through the middle of the next fields.
 *
 * Moving things stand still in `scenery` sets; add them with `ModelKit.add`. `solid` is the still
 * part of a trap – where its blade or hammer is, the game knows from the same `Motion` (poseAt).
 */
import { model, type BuildContext, type ModelPack, type Placed } from '../model.ts';
import { C } from '../palette.ts';
import { rgb, tone, type Color, type Sculpt, type V2, type V3 } from '../sculpt.ts';
import {
  arch,
  at,
  checker,
  chevron,
  cushion,
  deep,
  fan as spectator,
  hazard,
  hazardBox,
  hose,
  light,
  loft,
  lying,
  polygon,
  prism,
  puff,
  rectangle,
  shrink,
  spike,
  star,
  strip,
  tyre,
} from '../parts/arena-shapes.ts';
import { barrel, crate, flag } from './basics.ts';

const TAU = Math.PI * 2;
/** how high a tile is (m) */
const DECK = 0.5;

/** A broad arrow head facing +z, its bottom middle at the origin; it points along x (`dir`). */
function arrow(s: Sculpt, w: number, h: number, dir: 1 | -1, c: Color) {
  s.scaled([dir, 1, 1], () => {
    const [a, b, t] = [-w / 2, w / 2, w * 0.58];
    for (const [y0, y1, x0, x1] of [
      [0, h / 2, a, b - t],
      [h / 2, h, b - t, a],
    ])
      s.poly(
        [
          [x0, y0, 0],
          [x0 + t, y0, 0],
          [x1 + t, y1, 0],
          [x1, y1, 0],
        ],
        rgb(c),
      );
  });
}

/** A tick facing +z, its middle at the origin: done, open, safe. */
const tick = (s: Sculpt, r: number, c: Color) =>
  s.extrude(
    [
      [-0.2 * r, -0.75 * r],
      [0.95 * r, 0.5 * r],
      [0.6 * r, 0.8 * r],
      [-0.22 * r, -0.12 * r],
      [-0.6 * r, 0.28 * r],
      [-0.95 * r, -0.05 * r],
    ],
    0.02,
    c,
  );

// ── ground to stand on ──────────────────────────────────────────────────────────────────────────

/** two shiny streaks on glass and ice, facing up */
function gleam(s: Sculpt, r: number, y: number, c: Color) {
  for (const [x, w] of [
    [-0.28, 0.2],
    [0.12, 0.1],
  ])
    s.poly(
      [
        [(x - 0.3) * r, y, 0.5 * r],
        [(x - 0.3 + w) * r, y, 0.5 * r],
        [(x + 0.3 + w) * r, y, -0.5 * r],
        [(x + 0.3) * r, y, -0.5 * r],
      ],
      rgb(c),
    );
}

/** A tile with any outline in four kinds: solid, crumbling, ice, glass. */
function tile(s: Sculpt, line: V2[], { variant, tint, rnd, range }: BuildContext) {
  const r = Math.min(...line.map(([x, z]) => Math.hypot(x, z)));
  if (variant === 1) {
    // broken into wedges around a point off the middle, those into two: a little sunk, a little tilted
    const mid: V2 = [range(-0.3, 0.3) * r, range(-0.3, 0.3) * r];
    prism(s, shrink(line, 0.62), 0, 0.2, C.dark, C.ink);
    const lump = (pts: V2[]) => {
      const [cx, cz] = [0, 1].map((k) => pts.reduce((n, p) => n + p[k], 0) / pts.length);
      const c = tone(light(tint, 0.1 + rnd() * 0.25), 0.82 + rnd() * 0.2);
      const y = 0.16 - rnd() * 0.07;
      s.put({ x: cx, z: cz, y, tilt: range(-0.09, 0.09), roll: range(-0.09, 0.09) }, () =>
        prism(
          s,
          pts.map(([x, z]) => [(x - cx) * 0.91, (z - cz) * 0.91]),
          0,
          0.32,
          tone(c, 0.68),
          c,
        ),
      );
    };
    const step = line.length > 6 ? 2 : 1;
    const to = (p: V2, k: number): V2 => [
      mid[0] + (p[0] - mid[0]) * k,
      mid[1] + (p[1] - mid[1]) * k,
    ];
    for (let i = 0; i < line.length; i += step) {
      const edge = line.slice(i, i + step + 1);
      if (i + step >= line.length) edge.push(line[0]);
      const [m0, m1] = [to(edge[0], range(0.4, 0.62)), to(edge[edge.length - 1], range(0.4, 0.62))];
      lump([mid, m0, m1]);
      lump([m0, ...edge, m1]);
    }
    for (let i = 0; i < 4; i++) {
      const a = rnd() * TAU;
      s.at(Math.sin(a) * r * 0.98, 0, Math.cos(a) * r * 0.98, () =>
        s.rock(0.12, tone(tint, 0.8), rnd, { sides: 5 }),
      );
    }
    return;
  }
  if (variant === 2) {
    loft(
      s,
      [at(line, 0, 0.84), at(line, 0.3, 0.96), at(line, 0.44, 1), at(line, DECK, 0.92)],
      (k) => [tone(C.water, 1.05), C.ice, C.snow][k],
      { cap: C.ice, base: C.water },
    );
    prism(s, shrink(line, 0.78), 0.49, 0.515, C.snow, light(C.glass, 0.25));
    gleam(s, r, 0.53, C.white);
    return;
  }
  if (variant === 3) {
    // a pane in a frame: you see that there is nothing below it
    const inner = 0.8;
    loft(
      s,
      [
        at(line, 0, 0.92),
        at(line, 0.08),
        at(line, 0.44),
        at(line, DECK, 0.95),
        at(line, DECK, inner),
      ],
      (k) => (k > 1 ? light(tint) : tint),
    );
    loft(s, [at(line, DECK, inner), at(line, 0.36, inner)], () => deep(tint, 0.35), {
      cap: C.glass,
    });
    prism(s, shrink(line, 0.45), 0.365, 0.372, C.water, tone(C.glass, 0.86));
    gleam(s, r * 0.95, 0.39, C.foam);
    return;
  }
  loft(
    s,
    [at(line, 0, 0.86), at(line, 0.1, 0.9), at(line, 0.14), at(line, 0.4), at(line, DECK, 0.92)],
    (k) => [C.dark, C.dark, tint, light(tint, 0.35)][k],
    { cap: light(tint, 0.18), base: C.ink },
  );
  prism(s, shrink(line, 0.7), 0.49, 0.515, tint, light(tint, 0.42));
}

const TILE = ['platform', 'tile', 'ground', 'course', 'jump', 'ice', 'glass', 'crumbling'];

/** variants: solid, crumbling, ice, glass */
export const platformTile = model('platform-tile', {
  tags: [...TILE, 'square'],
  solid: { w: 2, d: 2, h: DECK },
  tint: C.violet,
  variants: 4,
  build: (s, c) => tile(s, rectangle(2, 2, 0.16), c),
});

/** variants: solid, crumbling, ice, glass */
export const platformRound = model('platform-round', {
  tags: [...TILE, 'round', 'disc'],
  solid: { r: 1, h: DECK },
  tint: C.blue,
  variants: 4,
  build: (s, c) => tile(s, polygon(14, 1), c),
});

/**
 * Variants: solid, crumbling, ice, glass. The corners point to ±z; neighbours stand 1.73 m apart
 * in x, the next row 1.5 m further in z and moved by half.
 */
export const platformHex = model('platform-hex', {
  tags: [...TILE, 'hexagon', 'honeycomb'],
  solid: { r: 0.86, h: DECK },
  tint: C.orange,
  variants: 4,
  build: (s, c) => tile(s, polygon(6, 0.985, 0), c),
});

/** a floating slab, 2 m wide, with a thruster below */
function hover(s: Sculpt, tint: Color) {
  const line = rectangle(1.9, 1.9, 0.3);
  loft(
    s,
    [at(line, 0, 0.5), at(line, 0.16, 0.9), at(line, 0.22), at(line, 0.38), at(line, 0.46, 0.92)],
    (k) => [C.coal, C.slate, tint, light(tint, 0.35)][k],
    { cap: light(tint, 0.18) },
  );
  s.at(0, 0.462, 0, () => {
    chevron(s, 0.9, 0.5, C.white, { z: -0.25 });
    s.turn(Math.PI, () => chevron(s, 0.9, 0.5, C.white, { z: -0.25 }));
  });
  s.glow(() =>
    s.at(0, -0.14, 0, () =>
      s.lathe(
        [
          [0.2, 0],
          [0.42, 0.14],
        ],
        C.cyan,
        { sides: 8, cap: false, base: C.white },
      ),
    ),
  );
}

/** Goes to and fro over 4 m along x: at x = 0 in the middle of its way. */
export const platformMoving = model('platform-moving', {
  tags: ['platform', 'moving', 'lift', 'course', 'jump', 'hover'],
  tint: C.teal,
  build(s) {
    // the rail that shows where it goes
    s.block(5.2, 0.08, 0.3, C.dark, { top: C.coal });
    s.glow(() => {
      for (let i = -5; i <= 5; i++) s.block(0.2, 0.02, 0.1, C.cyan, { x: i * 0.44, y: 0.08 });
    });
    for (const x of [-1, 1]) {
      hazardBox(s, 0.3, 0.3, 0.6, { x: x * 2.6, step: 0.15 });
      s.at(x * 2.6, 0.3, 0, () => s.dome(0.13, C.red, { sides: 6, rings: 2 }));
    }
  },
  parts: [
    {
      at: [-2, 0.55, 0],
      motion: { kind: 'slide', to: [4, 0, 0], period: 6 },
      build: (s, { tint }) => hover(s, tint),
    },
  ],
});

/** Climbs 1 m (two tiles) over one field. */
export const arenaStairs = model('arena-stairs', {
  tags: ['stairs', 'steps', 'course', 'climb'],
  tint: C.violet,
  build(s, { tint }) {
    for (let i = 0; i < 4; i++) {
      const h = (i + 1) * 0.25;
      const c = i % 2 ? tone(tint, 0.88) : tint;
      cushion(s, 1.72, h, 0.5, c, { z: 0.75 - i * 0.5, b: 0.05, top: light(c, 0.35) });
    }
    for (const x of [-0.93, 0.93])
      s.at(x, 0, 0, () =>
        s.turn(Math.PI / 2, () =>
          s.extrude(
            [
              [-1, 0],
              [1, 0],
              [1, 1.12],
              [0.86, 1.12],
              [-1, 0.24],
            ],
            0.14,
            deep(tint, 0.25),
            { side: light(tint, 0.6), back: deep(tint, 0.25) },
          ),
        ),
      );
  },
});

/** Climbs 1 m; variants: over 2 m, over 4 m. */
export const arenaRamp = model('arena-ramp', {
  tags: ['ramp', 'slope', 'jump', 'course', 'race'],
  tint: C.violet,
  variants: 2,
  build(s, { tint, variant }) {
    const d = variant ? 4 : 2;
    s.wedge(2, 1, d, tint, light(tint, 0.3));
    // a border and chevrons, lying on the slope
    s.put({ z: d / 2, tilt: Math.atan(1 / d) }, () => {
      const len = Math.hypot(1, d);
      for (const x of [-0.9, 0.9]) s.block(0.18, 0.05, len, C.white, { x, z: -len / 2, y: -0.01 });
      const n = variant ? 4 : 2;
      for (let i = 0; i < n; i++)
        chevron(s, 1.1, 0.62, tint, { y: 0.02, z: -((i + 0.5) / n) * len });
    });
  },
});

/** A chute from 2 m down to the ground, towards the viewer; wet. */
export const slipSlide = model('slip-slide', {
  tags: ['slide', 'slippery', 'water', 'inflatable', 'course', 'fun'],
  tint: C.blue,
  build(s, { tint }) {
    const line: V2[] = [
      [-2, 0.12],
      [-1.5, 0.16],
      [-0.9, 0.42],
      [0.9, 1.72],
      [1.3, 1.95],
      [2, 2],
    ];
    s.turn(Math.PI / 2, () => {
      s.extrude([[-2, 0], [2, 0], ...[...line].reverse()], 1.7, tint, { back: tint });
      const up = line.map(([x, y]): V2 => [x, y + 0.02]);
      strip(s, up, 1.5, (i) => (i > 3 ? C.white : i % 2 ? C.water : light(C.water, 0.2)));
      for (const z of [-0.4, 0.1, 0.45])
        strip(
          s,
          up.slice(0, 5).map(([x, y]): V2 => [x, y + 0.02]),
          0.1,
          () => C.foam,
          { z },
        );
      // fat tubes keep the slider in
      for (const z of [-0.85, 0.85])
        s.at(0, 0, z, () =>
          hose(
            s,
            line.map(([x, y]): V3 => [x, y + 0.16, 0]),
            0.2,
            [C.yellow, C.coral],
            7,
          ),
        );
    });
    s.at(0, 0, 2.05, () =>
      s.scaled([1, 0.35, 0.4], () => s.dome(0.9, C.foam, { sides: 9, rings: 2 })),
    );
  },
});

/** the round part of a ramp for skaters: from flat to steep, over 1.6 m, up to `h` */
const rise = (h: number, n = 6): V2[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = (i / n) * 1.4;
    return [Math.sin(a) * 1.64, 0.1 + (1 - Math.cos(a)) * ((h - 0.1) / (1 - Math.cos(1.4)))];
  });
const lanes = (tint: Color) => (i: number) => (i % 2 ? light(tint, 0.3) : light(tint, 0.5));

/** 4 m wide, 2 m long: rows of them make a gutter to swing through. */
export const halfPipe = model('half-pipe', {
  tags: ['ramp', 'skate', 'halfpipe', 'race', 'course'],
  tint: C.orange,
  build(s, { tint }) {
    const right = rise(1.6);
    const left = right.map(([x, y]): V2 => [-x, y]).reverse();
    const line = [...left.slice(0, -1), ...right];
    s.extrude([[-2, 0], [2, 0], [2, 1.6], ...[...line].reverse(), [-2, 1.6]], 1.98, tint, {
      back: tint,
    });
    strip(
      s,
      line.map(([x, y]): V2 => [x, y + 0.02]),
      1.98,
      lanes(tint),
    );
    for (const x of [-1.68, 1.68])
      s.at(x, 1.6, -1, () => s.cyl(0.07, 2, C.white, { axis: 'z', sides: 6 }));
  },
});

/** 4 m wide, 2 m deep, 2 m high, with a deck to stand on at the back. */
export const quarterPipe = model('quarter-pipe', {
  tags: ['ramp', 'skate', 'jump', 'race', 'course'],
  tint: C.orange,
  build(s, { tint }) {
    const line = rise(2).map(([x, y]): V2 => [x - 1, y]);
    s.turn(Math.PI / 2, () => {
      s.extrude([[-1, 0], [1, 0], [1, 2], ...[...line].reverse()], 3.98, tint, { back: tint });
      strip(
        s,
        line.map(([x, y]): V2 => [x, y + 0.02]),
        3.98,
        lanes(tint),
      );
      s.at(0.66, 2, -2, () => s.cyl(0.07, 4, C.white, { axis: 'z', sides: 6 }));
    });
  },
});

/** a padded wall w wide, standing on a foot: two rows of cushions */
function padded(s: Sculpt, w: number, tint: Color, { h = 2, x = 0 } = {}) {
  s.at(x, 0, 0, () => {
    s.block(w, 0.14, 0.44, C.dark);
    const rows = Math.max(1, Math.round((h - 0.14) / 0.62));
    const k = (h - 0.14) / rows;
    for (let i = 0; i < rows; i++)
      cushion(s, w, k, 0.36, i % 2 ? light(tint, 0.35) : tint, { y: 0.14 + i * k, b: 0.08 });
  });
}

/** variants: closed, with a window, with a door, low (1 m) */
export const arenaWall = model('arena-wall', {
  tags: ['wall', 'padded', 'cover', 'maze', 'window', 'course'],
  solid: { w: 2, d: 0.4, h: 2 },
  tint: C.blue,
  variants: 4,
  build(s, { tint, variant }) {
    if (variant === 0) return padded(s, 2, tint);
    if (variant === 3) return padded(s, 2, tint, { h: 1 });
    for (const x of [-0.8, 0.8]) padded(s, 0.4, tint, { x });
    cushion(s, 1.2, 0.38, 0.36, light(tint, 0.35), { y: 1.62, b: 0.08 });
    if (variant === 1) {
      padded(s, 1.2, tint, { h: 0.76 });
      for (const x of [-0.57, 0.57]) s.block(0.07, 0.86, 0.42, C.white, { x, y: 0.76 });
      for (const y of [0.75, 1.56]) s.block(1.2, 0.07, 0.44, C.white, { y });
    }
  },
});

/** A quarter circle around a middle at (−1, +1): its ends meet straight walls at the field's edges. */
export const arenaWallCurved = model('arena-wall-curved', {
  tags: ['wall', 'padded', 'curve', 'corner', 'maze', 'cover', 'course'],
  // roughly: the arc is not in the middle of its field
  solid: { r: 0.55, h: 2 },
  tint: C.blue,
  build(s, { tint }) {
    const n = 5;
    const [r, t] = [1, 0.18];
    const p = (a: number, q: number, y: number): V3 => [
      -1 + Math.sin(a) * q,
      y,
      1 - Math.cos(a) * q,
    ];
    const piece = (a0: number, a1: number, y: number, h: number, c: Color, fat: number) => {
      const ring = (yy: number, f: number): V3[] => [
        p(a0, r - f, yy),
        p(a1, r - f, yy),
        p(a1, r + f, yy),
        p(a0, r + f, yy),
      ];
      const b = Math.min(0.08, h / 3);
      loft(
        s,
        [ring(y, fat - b), ring(y + b, fat), ring(y + h - b, fat), ring(y + h, fat - b)],
        (k) => (k === 2 ? light(c, 0.2) : k ? c : tone(c, 0.8)),
        { cap: light(c), base: tone(c, 0.6) },
      );
    };
    for (let i = 0; i < n; i++) {
      const [a0, a1] = [(i / n) * (Math.PI / 2), ((i + 1) / n) * (Math.PI / 2)];
      piece(a0, a1, 0, 0.14, C.dark, 0.22);
      for (let j = 0; j < 3; j++)
        piece(a0, a1, 0.14 + j * 0.62, 0.62, j % 2 ? light(tint, 0.35) : tint, t);
    }
  },
});

/** 2 m long, wide enough to run through; variants: tarpaulin, glass with hoops. */
export const tunnelTube = model('tunnel-tube', {
  tags: ['tunnel', 'tube', 'pipe', 'inflatable', 'crawl', 'course'],
  solid: { w: 2.2, d: 2, h: 2.2 },
  tint: C.orange,
  variants: 2,
  build(s, { tint, variant }) {
    const n = 12;
    const ring = (r: number, z: number): V3[] =>
      Array.from({ length: n }, (_, i) => {
        const a = ((i + 0.5) / n) * TAU;
        return [Math.sin(a) * r, 1.05 - Math.cos(a) * r, z];
      });
    /** a hoop between z0 and z1: outside, inside and the two rims */
    const hoop = (
      z0: number,
      z1: number,
      r: number,
      c: Color,
      inside: Color,
      open?: Set<number>,
    ) => {
      const [out0, out, out1, in0, in1] = [
        ring(r * 0.95, z0),
        ring(r, (z0 + z1) / 2),
        ring(r * 0.95, z1),
        ring(0.92, z0),
        ring(0.92, z1),
      ];
      for (let i = 0; i < n; i++) {
        if (open?.has(i)) continue;
        const j = (i + 1) % n;
        s.poly([out0[i], out0[j], out[j], out[i]].reverse(), rgb(c));
        s.poly([out[i], out[j], out1[j], out1[i]].reverse(), rgb(c));
        s.poly([in0[i], in0[j], in1[j], in1[i]], rgb(inside));
        s.poly([out1[i], out1[j], in1[j], in1[i]].reverse(), rgb(light(c, 0.4)));
        s.poly([out0[i], out0[j], in0[j], in0[i]], rgb(light(c, 0.2)));
      }
    };
    if (variant === 1) {
      // glass: only hoops and the ribs between them, a pane at the bottom to walk on
      for (const z of [-0.9, 0, 0.9]) hoop(z - 0.1, z + 0.1, 1.08, tint, deep(tint));
      const upper = new Set([3, 4, 5, 6, 7, 8]);
      for (const z of [-0.45, 0.45]) hoop(z - 0.35, z + 0.35, 1.0, C.glass, C.ice, upper);
    } else {
      const k = 0.5;
      for (let i = 0; i < 4; i++) {
        const c = i % 2 ? C.white : tint;
        hoop(-1 + i * k, -1 + (i + 1) * k, 1.1, c, deep(c, i % 2 ? 0.35 : 0.3));
      }
    }
    for (const x of [-1, 1])
      for (const z of [-0.8, 0.8]) s.block(0.36, 0.28, 0.24, C.dark, { x: x * 0.7, z });
  },
});

/** 4 m long; its two ends are as high as a tile. */
export const swingBridge = model('swing-bridge', {
  tags: ['bridge', 'rope', 'moving', 'swing', 'course', 'wood'],
  build(s) {
    for (const z of [-1, 1]) {
      cushion(s, 2, DECK, 0.5, C.violet, { z: z * 1.75 });
      for (const x of [-0.85, 0.85])
        s.at(x, 0, z * 1.75, () => {
          s.cyl(0.11, 1.5, C.yellow, { sides: 7, top: 0.09 });
          s.at(0, 1.56, 0, () => s.ball(0.15, C.pink, { sides: 7, rings: 4 }));
        });
    }
  },
  parts: [
    {
      at: [0, 1.35, 0],
      motion: { kind: 'sway', axis: 'z', angle: 0.12, period: 3.2 },
      build(s) {
        const y = (z: number) => -0.92 - 0.26 * (1 - (z / 1.5) ** 2);
        const rope = (z: number) => -0.02 - 0.3 * (1 - (z / 1.7) ** 2);
        for (let i = 0; i < 8; i++) {
          const z = -1.33 + i * 0.38;
          const c = i % 2 ? C.woodLight : C.straw;
          s.put({ y: y(z), z, tilt: (z / 1.5) * -0.32 }, () =>
            s.block(1.6, 0.09, 0.3, tone(c, 0.85), { top: c }),
          );
        }
        for (const x of [-0.82, 0.82]) {
          for (let i = 0; i < 6; i++) {
            const [a, b] = [-1.7 + i * (3.4 / 6), -1.7 + (i + 1) * (3.4 / 6)];
            s.beam([x, rope(a), a], [x, rope(b), b], 0.07, C.bone);
          }
          for (const z of [-0.95, -0.2, 0.55, 1.3])
            s.beam([x * 0.96, y(z), z], [x, rope(z), z], 0.05, C.bone);
        }
      },
    },
  ],
});

/** A log 4 m long, its back 1 m above the ground. */
export const balanceBeam = model('balance-beam', {
  tags: ['beam', 'balance', 'log', 'inflatable', 'course'],
  solid: { w: 0.5, d: 4, h: 1 },
  tint: C.coral,
  build(s, { tint }) {
    hose(
      s,
      Array.from({ length: 7 }, (_, i): V3 => [0, 0.74, 2 - (i * 4) / 6]),
      0.26,
      [tint, C.white],
      9,
    );
    for (const z of [-1.33, 1.33]) {
      cushion(s, 1.1, 0.2, 0.56, C.navy, { z, top: C.blue });
      s.at(0, 0.18, z, () =>
        s.extrude(
          [
            [-0.42, 0],
            [0.42, 0],
            [0.34, 0.56],
            [0.2, 0.4],
            [-0.2, 0.4],
            [-0.34, 0.56],
          ],
          0.34,
          C.blue,
        ),
      );
    }
  },
});

// ── pads: what the ground does to you ───────────────────────────────────────────────────────────

/** 2 m across; the mat works up and down. */
export const trampoline = model('trampoline', {
  tags: ['bounce', 'jump', 'pad', 'pink', 'course', 'fun'],
  solid: { r: 1, h: 0.6 },
  build(s) {
    s.ring(6, 0.84, () => {
      s.beam([0, 0, 0.06], [0, 0.5, 0], 0.1, C.slate);
      s.block(0.24, 0.07, 0.24, C.dark, { z: 0.06 });
    });
    s.torus(0.72, 0.045, C.ink, { sides: 12, tube: 4, y: 0.46 });
    // the padded rim, its sections in pink and white
    const n = 12;
    for (let i = 0; i < n; i++) {
      const [a0, a1] = [(i / n) * TAU, ((i + 1) / n) * TAU];
      const p = (a: number, r: number, y: number): V3 => [Math.sin(a) * r, y, Math.cos(a) * r];
      const c = i % 2 ? C.white : C.pink;
      const profile: V2[] = [
        [1, 0.44],
        [1, 0.56],
        [0.92, 0.62],
        [0.76, 0.6],
        [0.74, 0.5],
        [0.8, 0.42],
      ];
      profile.forEach(([r0, y0], k) => {
        const [r1, y1] = profile[(k + 1) % profile.length];
        s.poly([p(a0, r0, y0), p(a1, r0, y0), p(a1, r1, y1), p(a0, r1, y1)], rgb(c));
      });
    }
  },
  parts: [
    {
      at: [0, 0.5, 0],
      motion: { kind: 'bob', height: 0.07, period: 1.1 },
      build(s) {
        s.lathe(
          [
            [0.6, -0.05],
            [0.75, 0],
            [0.4, -0.02],
          ],
          [C.dark, C.purple],
          { sides: 12, cap: C.purple, base: C.dark },
        );
        lying(s, 0.005, () => s.extrude(star(0.42), 0.02, C.pink));
      },
    },
  ],
});

/** One field; a plate on a spring throws you up. */
export const jumpPad = model('jump-pad', {
  tags: ['bounce', 'jump', 'spring', 'pad', 'pink', 'platformer'],
  build(s) {
    cushion(s, 1.9, 0.16, 1.9, C.purple, { b: 0.06, top: C.lilac });
    s.at(0, 0.16, 0, () => s.cyl(0.62, 0.05, C.dark, { sides: 12 }));
    // four pink corners
    s.ring(
      4,
      1.05,
      () => s.at(0, 0.16, 0, () => s.dome(0.13, C.pink, { sides: 6, rings: 2 })),
      Math.PI / 4,
    );
  },
  parts: [
    // the spring's coils, and the plate they carry
    ...[0, 1, 2].map((i) => ({
      at: [0, 0.24 + i * 0.09, 0] as V3,
      motion: { kind: 'bob', height: 0.015 + i * 0.03, period: 1.2 } as const,
      build: (s: Sculpt) => s.torus(0.4, 0.045, C.silver, { sides: 10, tube: 4, y: 0 }),
    })),
    {
      at: [0, 0.5, 0],
      motion: { kind: 'bob', height: 0.11, period: 1.2 },
      build(s) {
        s.lathe(
          [
            [0.62, 0],
            [0.72, 0.05],
            [0.72, 0.11],
            [0.62, 0.17],
          ],
          [tone(C.pink, 0.8), C.pink, light(C.pink, 0.4)],
          { sides: 12, cap: C.pink },
        );
        s.glow(() => {
          s.at(0, 0.18, 0, () => {
            chevron(s, 0.8, 0.42, C.white, { z: -0.16 });
            chevron(s, 0.8, 0.42, C.white, { z: 0.2 });
          });
        });
      },
    },
  ],
});

/** One field, flat: faster to −z. The chevrons light up one after the other. */
export const boostPad = model('boost-pad', {
  tags: ['boost', 'speed', 'pad', 'arrow', 'race', 'platformer'],
  build(s) {
    prism(s, rectangle(1.9, 1.96, 0.18), 0, 0.07, C.dark, C.navy);
    s.glow(() => {
      for (const x of [-0.88, 0.88]) s.block(0.07, 0.03, 1.5, C.cyan, { x, y: 0.06 });
    });
    s.at(0, 0.08, 0, () => {
      for (const z of [-0.55, 0, 0.55]) chevron(s, 1.4, 0.66, C.blue, { z });
    });
  },
  parts: [0, 1, 2].map((i) => ({
    at: [0, 0.095, 0.55 - i * 0.55],
    motion: { kind: 'blink', period: 0.75, on: 0.67, phase: -i / 3 },
    build: (s) => s.glow(() => chevron(s, 1.4, 0.66, C.cyan)),
  })),
});

/** 2 × 4 m, as high as a tile: carries what stands on it to −z. */
export const conveyorBelt = model('conveyor-belt', {
  tags: ['conveyor', 'belt', 'factory', 'moving', 'course', 'platformer'],
  solid: { w: 2, d: 4, h: DECK },
  build(s) {
    for (const x of [-0.92, 0.92]) {
      s.block(0.16, 0.44, 3.7, C.orange, { x, y: 0.1, top: light(C.orange, 0.4) });
      for (const z of [-1.4, 0, 1.4]) s.block(0.26, 0.24, 0.34, C.dark, { x, z });
      for (const z of [-1.6, 1.6])
        s.at(x > 0 ? 0.98 : -1.06, 0.32, z, () =>
          s.cyl(0.1, 0.08, C.yellow, { axis: 'x', sides: 7 }),
        );
    }
    s.block(1.68, 0.3, 3.7, C.coal, { y: 0.19, top: C.slate });
    s.at(0, 0.5, 0, () => {
      for (let i = 0; i < 5; i++) chevron(s, 1.3, 0.62, C.coal, { z: 1.5 - i * 0.75 });
    });
  },
  parts: [
    ...[1, -1].map((z) => ({
      at: [0, 0.32, z * 1.85] as V3,
      motion: { kind: 'spin', axis: 'x', speed: -3 } as const,
      build: (s: Sculpt) => {
        s.at(-0.83, 0, 0, () => s.cyl(0.17, 1.66, C.steel, { axis: 'x', sides: 8 }));
        for (let i = 0; i < 4; i++)
          s.put({ tilt: (i * Math.PI) / 2 }, () => s.block(1.64, 0.04, 0.07, C.dark, { y: 0.15 }));
      },
    })),
    ...[0, 1, 2, 3, 4].map((i) => ({
      at: [0, 0.515, 1.5 - i * 0.75] as V3,
      motion: { kind: 'blink', period: 1, on: 0.4, phase: -i / 5 } as const,
      build: (s: Sculpt) => s.glow(() => chevron(s, 1.3, 0.62, C.orange)),
    })),
  ],
});

/** 4 m across, as high as a tile: carries you round. */
export const spinningDisc = model('spinning-disc', {
  tags: ['disc', 'turntable', 'moving', 'spin', 'course'],
  solid: { r: 2, h: DECK },
  build(s) {
    s.cyl(1.7, 0.2, C.dark, { sides: 16 });
    s.at(0, 0.2, 0, () => s.cyl(0.6, 0.1, C.coal, { sides: 10 }));
  },
  parts: [
    {
      at: [0, 0.26, 0],
      motion: { kind: 'spin', speed: 0.9 },
      build(s) {
        const n = 16;
        const out = polygon(n, 2, 0);
        const c = (i: number) => (Math.floor(i / 2) % 2 ? C.orange : C.white);
        loft(
          s,
          [at(out, 0, 0.94), at(out, 0.06), at(out, 0.18), at(out, 0.24, 0.96)],
          (k, i) => (k ? c(i) : tone(c(i), 0.7)),
          { base: C.ink },
        );
        // the sectors wind around the middle
        const inner = at(polygon(n, 1.1, -0.35), 0.24);
        const core = at(polygon(n, 0.4, -0.9), 0.24);
        loft(s, [at(out, 0.24, 0.96), inner, core], (_, i) => c(i));
        s.at(0, 0.23, 0, () =>
          s.dome(0.42, C.pink, { sides: 12, rings: 2, squash: 0.6, base: false }),
        );
      },
    },
  ],
});

/** 4 × 4 m: soft landing. */
export const foamPit = model('foam-pit', {
  tags: ['pit', 'foam', 'soft', 'landing', 'safe', 'course'],
  tint: C.blue,
  build(s, { tint, rnd, pick }) {
    for (let i = 0; i < 4; i++)
      s.turn((i * Math.PI) / 2, () => {
        for (const x of [-1.15, 0, 1.15])
          cushion(s, 1.15, 0.6, 0.4, x ? tint : light(tint, 0.5), { x, z: 1.8, b: 0.09 });
        cushion(s, 0.4, 0.66, 0.4, C.white, { x: 1.8, z: 1.8, b: 0.09 });
      });
    s.block(3.2, 0.1, 3.2, C.dark, { top: C.purple });
    // cubes on a loose grid, so that they fill it without gaps
    const n = 6;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++)
        s.put(
          {
            x: (i - (n - 1) / 2) * 0.52 + (rnd() - 0.5) * 0.12,
            z: (j - (n - 1) / 2) * 0.52 + (rnd() - 0.5) * 0.12,
            y: 0.17 + rnd() * 0.1,
            turn: rnd() * TAU,
            tilt: (rnd() - 0.5) * 0.9,
            roll: (rnd() - 0.5) * 0.9,
          },
          () => {
            const c = pick([C.pink, C.yellow, C.teal, C.violet, C.orange, C.green]);
            s.block(0.42, 0.42, 0.42, c, { top: light(c) });
          },
        );
  },
});

/** 4 m across, full of balls. */
export const ballPit = model('ball-pit', {
  tags: ['pit', 'balls', 'inflatable', 'soft', 'kids', 'fun'],
  tint: C.coral,
  build(s, { tint, rnd, pick }) {
    const n = 12;
    const p = (i: number): V3 => {
      const a = (i / n) * TAU;
      return [Math.sin(a) * 1.72, 0.3, Math.cos(a) * 1.72];
    };
    for (let i = 0; i < n; i++)
      s.along(p(i), p(i + 1), (len) =>
        s.at(0, -0.03, 0, () => puff(s, 0.29, len + 0.06, i % 2 ? C.white : tint, 8, false)),
      );
    s.cyl(1.5, 0.22, C.purple, { sides: 12 });
    const balls = (r: number, m: number, y: number) =>
      s.ring(
        m,
        r,
        () => {
          const c = pick([C.pink, C.yellow, C.cyan, C.blue, C.green, C.orange]);
          s.at((rnd() - 0.5) * 0.1, y + rnd() * 0.1, (rnd() - 0.5) * 0.1, () =>
            s.scaled(0.21, () =>
              s.lathe(
                [
                  [0.9, 0],
                  [0.95, 0.5],
                  [0, 1.05],
                ],
                [c, light(c, 0.25)],
                { sides: 6, base: false },
              ),
            ),
          );
        },
        rnd() * TAU,
      );
    balls(1.3, 20, 0.2);
    balls(0.95, 15, 0.26);
    balls(0.58, 9, 0.3);
    balls(0.22, 4, 0.34);
  },
});

// ── traps: keep moving ──────────────────────────────────────────────────────────────────────────

/** Two A-shaped legs beside a 4 m lane and a striped bar across, `h` high. */
function gantry(s: Sculpt, h: number, w = 2.5) {
  s.mirror(() => {
    for (const z of [-0.75, 0.75]) {
      s.beam([w, 0.1, z], [w, h, z * 0.12], 0.2, C.violet);
      cushion(s, 0.5, 0.2, 0.5, C.dark, { x: w, z, top: C.purple });
    }
    s.beam([w, h * 0.42, -0.5], [w, h * 0.42, 0.5], 0.13, C.lilac);
  });
  hazardBox(s, w * 2 + 0.5, 0.32, 0.34, { y: h - 0.12, step: 0.3 });
}

/** A mallet that swings across a 4 m lane; it hits from 0.3 m to 1.5 m above the ground. */
export const swingingHammer = model('swinging-hammer', {
  tags: ['hammer', 'trap', 'swing', 'moving', 'danger', 'course'],
  build: (s) => gantry(s, 3.5),
  parts: [
    {
      at: [0, 3.5, 0],
      motion: { kind: 'sway', axis: 'z', angle: 0.68, period: 2.4 },
      build(s) {
        s.at(0, 0, -0.26, () => s.cyl(0.2, 0.52, C.coal, { axis: 'z', sides: 8 }));
        s.at(0, -2.2, 0, () => s.cyl(0.09, 2.1, C.woodLight, { sides: 7 }));
        s.at(0, -2.55, 0, () =>
          s.roll(Math.PI / 2, () =>
            s.lathe(
              [
                [0.44, -0.62],
                [0.56, -0.54],
                [0.56, -0.36],
                [0.44, -0.3],
                [0.44, 0.3],
                [0.56, 0.36],
                [0.56, 0.54],
                [0.44, 0.62],
              ],
              [C.white, C.red, C.red, C.yellow, C.red, C.red, C.white],
              { sides: 10, cap: C.white, base: C.steel },
            ),
          ),
        );
      },
    },
  ],
});

/** A spiked ball on a chain that swings across a 4 m lane; the mast stands left of it. */
export const pendulumBall = model('pendulum-ball', {
  tags: ['wrecking ball', 'pendulum', 'trap', 'swing', 'moving', 'danger', 'spikes'],
  build(s) {
    s.at(-2.5, 0, 0, () => {
      hazardBox(s, 0.9, 0.4, 0.9, { step: 0.2 });
      s.block(0.36, 3.7, 0.36, C.violet, { y: 0.4 });
      s.beam([0.1, 2.9, 0], [1.1, 3.85, 0], 0.18, C.lilac);
      s.block(3.1, 0.3, 0.32, C.violet, { x: 1.2, y: 3.85, top: C.lilac });
      s.block(0.7, 0.56, 0.6, C.slate, { x: -0.55, y: 3.72, top: C.steel });
      s.block(0.3, 0.2, 0.4, C.dark, { x: 2.5, y: 3.68 });
    });
  },
  parts: [
    {
      at: [0, 3.7, 0],
      motion: { kind: 'sway', axis: 'z', angle: 0.7, period: 3 },
      build(s) {
        for (let i = 0; i < 7; i++)
          s.put({ y: -0.3 - i * 0.27, turn: i % 2 ? Math.PI / 2 : 0 }, () =>
            s.block(i % 2 ? 0.2 : 0.16, 0.29, 0.07, i % 2 ? C.steel : C.slate),
          );
        s.at(0, -2.62, 0, () => {
          s.ball(0.58, C.coal, { sides: 10, rings: 6 });
          s.at(0, 0.5, 0, () => s.cyl(0.2, 0.14, C.steel, { sides: 7 }));
          const out = (yaw: number, lift: number) =>
            s.put({ turn: yaw, tilt: Math.PI / 2 - lift }, () =>
              s.at(0, 0.54, 0, () => spike(s, 0.13, 0.32, C.silver, C.red)),
            );
          for (let i = 0; i < 6; i++) out((i / 6) * TAU, 0);
          for (let i = 0; i < 4; i++) {
            out(((i + 0.5) / 4) * TAU, 0.8);
            out((i / 4) * TAU, -0.8);
          }
          out(0, -Math.PI / 2);
        });
      },
    },
  ],
});

/** Lies across a 4 m lane and rolls towards the runner. */
export const spikedRoller = model('spiked-roller', {
  tags: ['roller', 'spikes', 'trap', 'moving', 'danger', 'course'],
  solid: { w: 4, d: 0.9, h: 1.1 },
  build(s) {
    s.mirror(() => {
      hazardBox(s, 0.3, 0.3, 1.1, { x: 1.95, step: 0.2 });
      s.at(1.95, 0.3, 0, () =>
        s.turn(Math.PI / 2, () =>
          s.extrude(
            [
              [-0.4, 0],
              [0.4, 0],
              [0.2, 0.52],
              [-0.2, 0.52],
            ],
            0.22,
            C.violet,
          ),
        ),
      );
    });
  },
  parts: [
    {
      at: [0, 0.6, 0],
      motion: { kind: 'spin', axis: 'x', speed: 2.4 },
      build(s) {
        s.at(-2.12, 0, 0, () => s.cyl(0.1, 4.24, C.steel, { axis: 'x', sides: 6 }));
        const n = 6;
        const w = 3.5 / n;
        for (let i = 0; i < n; i++)
          s.at(-1.75 + i * w, 0, 0, () => {
            s.cyl(0.36, w, i % 2 ? C.coal : C.yellow, {
              axis: 'x',
              sides: 10,
              cap: i === n - 1 ? C.coal : false,
              base: i ? false : C.yellow,
            });
            for (let j = 0; j < 4; j++)
              s.put({ x: w / 2, tilt: ((j + (i % 2) / 2) / 4) * TAU }, () =>
                s.at(0, 0.32, 0, () => spike(s, 0.11, 0.27)),
              );
          });
      },
    },
  ],
});

/** A saw that runs to and fro in a 4 m slot across the lane; its lower third is below the ground. */
export const sawBlade = model('saw-blade', {
  tags: ['saw', 'blade', 'trap', 'moving', 'danger', 'factory'],
  build(s) {
    for (const z of [-0.21, 0.21]) hazardBox(s, 4, 0.16, 0.26, { z, step: 0.2, top: C.slate });
    s.block(4, 0.05, 0.16, C.ink);
    for (const x of [-1.96, 1.96]) cushion(s, 0.24, 0.26, 0.8, C.violet, { x, b: 0.06 });
  },
  parts: [
    {
      at: [-1.15, 0.4, 0],
      motion: [
        { kind: 'spin', axis: 'z', speed: -9 },
        { kind: 'slide', to: [2.3, 0, 0], period: 3.4 },
      ],
      build(s) {
        const n = 12;
        const line: V2[] = [];
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU;
          line.push([Math.cos(a) * 0.56, Math.sin(a) * 0.56]);
          line.push([Math.cos(a + 0.12) * 0.74, Math.sin(a + 0.12) * 0.74]);
        }
        s.extrude(line, 0.07, C.silver, { side: C.white, back: C.silver });
        for (const k of [0, Math.PI])
          s.turn(k, () => {
            s.disc(0.42, C.steel, { sides: 12, z: 0.05 });
            s.disc(0.22, C.red, { sides: 8, z: 0.065 });
            // two holes show how fast it turns
            for (const x of [-0.31, 0.31]) s.disc(0.06, C.ink, { sides: 6, x, z: 0.06 });
          });
      },
    },
  ],
});

/** One field; spikes come out of its holes. In a side view cut the sprite at its foot: they hide below. */
export const spikeField = model('spike-field', {
  tags: ['spikes', 'trap', 'floor', 'moving', 'danger', 'dungeon', 'platformer'],
  build(s) {
    hazardBox(s, 1.96, 0.14, 1.96, { step: 0.14, top: C.slate });
    s.block(1.6, 0.02, 1.6, C.coal, { y: 0.135 });
    for (const x of [-0.52, 0, 0.52])
      for (const z of [-0.52, 0, 0.52])
        s.at(x, 0.157, z, () => lying(s, 0.005, () => s.disc(0.18, C.ink, { sides: 6 })));
  },
  parts: [
    {
      at: [0, -0.45, 0],
      motion: { kind: 'slide', to: [0, 0.6, 0], period: 2.4, phase: 0.2 },
      build(s) {
        for (const x of [-0.52, 0, 0.52])
          for (const z of [-0.52, 0, 0.52])
            s.at(x, 0, z, () => spike(s, 0.13, 0.58, C.steel, C.red));
      },
    },
  ],
});

/** A press over one field: comes down to the ground and goes up again. */
export const crusher = model('crusher', {
  tags: ['press', 'crusher', 'trap', 'moving', 'danger', 'factory'],
  build(s) {
    s.mirror(() => {
      hazardBox(s, 0.42, 0.44, 0.9, { x: 1.3, step: 0.22 });
      s.block(0.3, 3.1, 0.5, C.violet, { x: 1.3, y: 0.44 });
      s.block(0.1, 2.9, 0.2, C.dark, { x: 1.12, y: 0.44 });
    });
    cushion(s, 3.1, 0.6, 1, C.violet, { y: 3.4, b: 0.1 });
    s.at(0, 3.7, 0, () => s.cyl(0.42, 0.6, C.steel, { sides: 10, top: 0.36 }));
    s.glow(() => {
      for (const x of [-0.95, 0.95])
        s.at(x, 3.7, 0.49, () => s.disc(0.13, C.red, { sides: 8, z: 0.02 }));
    });
    // where it hits
    s.at(0, 0.02, 0, () => {
      for (const [x, z, w, d] of [
        [0, 0.92, 2, 0.14],
        [0, -0.92, 2, 0.14],
        [-0.93, 0, 0.14, 1.7],
        [0.93, 0, 0.14, 1.7],
      ])
        s.block(w, 0.01, d, C.yellow, { x, z });
    });
  },
  parts: [
    {
      at: [0, 0.06, 0],
      motion: { kind: 'slide', to: [0, 1.75, 0], period: 2.8, phase: 0.18 },
      build(s) {
        hazardBox(s, 1.9, 0.5, 1.6, { step: 0.24, top: C.steel });
        s.block(1.7, 0.22, 1.4, C.steel, { y: 0.5, top: C.silver });
        s.at(0, 0.72, 0, () => s.cyl(0.26, 1.2, C.silver, { sides: 8 }));
        s.mirror(() => s.block(0.16, 0.3, 0.3, C.orange, { x: 0.99, y: 0.56 }));
      },
    },
    {
      // the thinner half of the piston goes half the way
      at: [0, 1.7, 0],
      motion: { kind: 'slide', to: [0, 0.85, 0], period: 2.8, phase: 0.18 },
      build: (s) => s.cyl(0.2, 1.74, C.steel, { sides: 8 }),
    },
  ],
});

/** Blows to +z. */
export const giantFan = model('giant-fan', {
  tags: ['fan', 'wind', 'blower', 'moving', 'push', 'factory', 'course'],
  solid: { w: 2.2, d: 0.7, h: 2.4 },
  build(s) {
    s.mirror(() => cushion(s, 0.6, 0.36, 1, C.navy, { x: 0.7, top: C.blue }));
    s.at(0, 1.35, -0.3, () =>
      s.tilt(Math.PI / 2, () => {
        const n = 14;
        s.lathe(
          [
            [0.92, 0],
            [1.08, 0.04],
            [1.08, 0.5],
            [1, 0.6],
            [0.92, 0.6],
            [0.9, 0.12],
          ],
          [C.blue, C.blue, C.white, C.white, C.navy],
          { sides: n, cap: C.dark, base: C.navy },
        );
      }),
    );
    // the guard: a cross and a ring, and the motor behind
    s.at(0, 1.35, 0.3, () => {
      for (let i = 0; i < 4; i++)
        s.roll((i * Math.PI) / 4, () => s.block(0.05, 1.86, 0.05, C.silver, { y: -0.93 }));
      s.tilt(Math.PI / 2, () => s.torus(0.5, 0.035, C.silver, { sides: 12, tube: 4, y: 0 }));
      s.tilt(Math.PI / 2, () => s.cyl(0.16, 0.08, C.yellow, { sides: 8 }));
    });
    s.at(0, 1.35, -0.62, () => s.cyl(0.4, 0.34, C.slate, { axis: 'z', sides: 9 }));
  },
  parts: [
    {
      at: [0, 1.35, 0.08],
      motion: { kind: 'spin', axis: 'z', speed: -7 },
      build(s) {
        s.at(0, 0, -0.12, () => s.cyl(0.2, 0.24, C.yellow, { axis: 'z', sides: 8 }));
        for (let i = 0; i < 4; i++)
          s.roll((i / 4) * TAU, () =>
            s.sheet(
              [
                [-0.1, 0.14, -0.06],
                [0.12, 0.14, 0.06],
                [0.36, 0.8, 0.09],
                [-0.2, 0.84, -0.09],
              ],
              C.cyan,
              C.teal,
            ),
          );
      },
    },
  ],
});

/** Beams across a 4 m lane that go off for a moment; the tint is their colour. */
export const laserBarrier = model('laser-barrier', {
  tags: ['laser', 'barrier', 'trap', 'light', 'gate', 'danger', 'space'],
  tint: C.red,
  build(s, { tint }) {
    s.mirror(() => {
      s.at(2.15, 0, 0, () => {
        cushion(s, 0.6, 0.3, 0.7, C.dark, { top: C.coal });
        s.block(0.34, 1.75, 0.4, C.slate, { y: 0.3, bevel: 0.08, top: C.steel });
        hazard(s, 0.32, 0.28, { y: 0.34, z: 0.215, step: 0.12 });
        s.glow(() => {
          for (const y of [0.72, 1.17, 1.62])
            s.at(-0.17, y + 0.05, 0, () =>
              s.turn(-Math.PI / 2, () => s.disc(0.12, tint, { sides: 8, z: 0.02 })),
            );
          s.at(0, 2.05, 0, () => s.dome(0.12, tint, { sides: 7, rings: 2 }));
        });
      });
    });
  },
  parts: [0.77, 1.22, 1.67].map((y) => ({
    at: [0, y, 0],
    motion: { kind: 'blink', period: 3, on: 0.68 },
    build: (s, { tint }) =>
      s.glow(() => {
        s.at(-1.98, 0, 0, () => s.cyl(0.05, 3.96, light(tint, 0.65), { axis: 'x', sides: 5 }));
        // a wider, darker ribbon behind it: the shine
        s.sheet(
          [
            [-1.98, -0.1, -0.06],
            [1.98, -0.1, -0.06],
            [1.98, 0.1, -0.06],
            [-1.98, 0.1, -0.06],
          ],
          tint,
          tint,
        );
      }),
  })),
});

/** variants: a low bar with two arms, a turnstile with four, two bars at two heights */
export const sweeperBar = model('sweeper-bar', {
  tags: ['turnstile', 'spinning bar', 'trap', 'moving', 'danger', 'course', 'jump'],
  solid: { r: 0.5, h: 1.4 },
  variants: 3,
  build(s) {
    s.cyl(0.62, 0.16, C.dark, { sides: 12, top: 0.56 });
    s.at(0, 0.16, 0, () => puff(s, 0.42, 0.24, C.violet, 10));
    s.at(0, 0.4, 0, () => s.cyl(0.2, 1, C.lilac, { sides: 8 }));
    s.at(0, 1.4, 0, () => s.dome(0.3, C.yellow, { sides: 8, rings: 2 }));
  },
  parts: [
    {
      at: [0, 0, 0],
      motion: { kind: 'spin', speed: 1.3 },
      build(s, { variant }) {
        const arm = (y: number, turn: number) =>
          s.put({ y, turn }, () => {
            s.at(0, -0.24, 0, () => s.cyl(0.32, 0.48, C.coal, { sides: 8 }));
            hose(
              s,
              [0.28, 0.72, 1.16, 1.6, 2].map((z): V3 => [0, 0, z]),
              0.2,
              [C.red, C.white],
              8,
            );
          });
        if (variant === 1) for (let i = 0; i < 4; i++) arm(0.9, (i * Math.PI) / 2);
        else for (const a of [0, Math.PI]) arm(0.66, a);
        if (variant === 2) for (const a of [0.5, 1.5]) arm(1.16, a * Math.PI);
      },
    },
  ],
});

/** The bumper of a pinball table: throws back what touches it. */
export const bumper = model('bumper', {
  tags: ['bumper', 'pinball', 'bounce', 'light', 'arcade', 'fun'],
  solid: { r: 0.8, h: 1 },
  tint: C.pink,
  build(s, { tint }) {
    s.lathe(
      [
        [0.8, 0],
        [0.84, 0.1],
        [0.62, 0.2],
        [0.55, 0.62],
      ],
      [C.dark, C.coal, C.white],
      { sides: 14, cap: C.coal },
    );
    // the rubber ring
    s.torus(0.72, 0.13, tint, { sides: 14, tube: 6, y: 0.4 });
    s.glow(() => s.torus(0.58, 0.05, light(tint, 0.5), { sides: 14, tube: 4, y: 0.62 }));
  },
  parts: [
    {
      at: [0, 0.68, 0],
      motion: { kind: 'pulse', amount: 0.05, period: 0.8 },
      build(s, { tint }) {
        s.lathe(
          [
            [0.6, 0],
            [0.76, 0.06],
            [0.74, 0.18],
            [0.5, 0.31],
          ],
          [tone(tint, 0.7), tint, light(tint, 0.35)],
          { sides: 14, cap: C.white },
        );
        s.glow(() => lying(s, 0.325, () => s.extrude(star(0.42), 0.02, C.yellow)));
      },
    },
  ],
});

/** where the bags of a thicket stand: the first one is the one that stands alone */
const BAGS: V2[] = [
  [0, 0],
  [-1.15, -0.55],
  [1.15, 0.55],
];

/** variants: a thicket of three, one alone. Soft, but they push. */
export const bopBag = model('bop-bag', {
  tags: ['inflatable', 'obstacle', 'wobble', 'moving', 'slalom', 'course', 'fun'],
  solid: { r: 0.4, h: 2 },
  tint: C.coral,
  variants: 2,
  build(s, { variant }) {
    for (const [x, z] of variant ? BAGS.slice(0, 1) : BAGS)
      s.at(x, 0, z, () => s.cyl(0.46, 0.1, C.dark, { sides: 10, top: 0.4 }));
  },
  parts: [0, 1, 2].map((i) => ({
    at: [BAGS[i][0], 0.06, BAGS[i][1]],
    motion: [
      { kind: 'sway', axis: 'z', angle: 0.16, period: 2.1 + i * 0.35, phase: i * 0.4 },
      { kind: 'sway', axis: 'x', angle: 0.07, period: 2.9, phase: i * 0.3 },
    ],
    build(s, { tint, variant }) {
      if (variant && i) return;
      const c = i === 1 ? C.yellow : i === 2 ? C.teal : tint;
      [0.4, 0.38, 0.34].forEach((r, k) =>
        s.at(0, k * 0.52, 0, () => puff(s, r, 0.54, k % 2 ? C.white : c, 9)),
      );
      s.at(0, 1.56, 0, () => s.dome(0.3, c, { sides: 9, rings: 3 }));
      // a face on the bag that stands in front
      s.mirror(() =>
        s.put({ x: 0.13, y: 1.28, z: 0.325, turn: 0.36 }, () => s.block(0.1, 0.16, 0.05, C.ink)),
      );
      s.put({ y: 1.11, z: 0.315 }, () =>
        s.pixels(['#..#', '.##.'], 0.06, { '#': C.ink }, { d: 0.05 }),
      );
    },
  })),
});

/** 4 m wide; variants: two holes to dive through, steps to climb over. */
export const inflatableWall = model('inflatable-wall', {
  tags: ['inflatable', 'obstacle', 'wall', 'climb', 'crawl', 'course', 'fun'],
  solid: { w: 4, d: 0.9, h: 2 },
  tint: C.coral,
  variants: 2,
  build(s, { tint, variant }) {
    const post = (x: number, h: number, c: Color, r = 0.34) =>
      s.at(x, 0, 0, () => {
        const n = Math.round(h / 0.55);
        for (let k = 0; k < n; k++)
          s.at(0, (k * h) / n, 0, () => puff(s, r, h / n + 0.01, k % 2 ? C.white : c, 8));
        s.at(0, h, 0, () => s.dome(r * 0.8, c, { sides: 8, rings: 2 }));
      });
    if (variant) {
      const c = [tint, C.yellow, C.teal];
      for (let i = 0; i < 3; i++) {
        const [w, y] = [3.4, i * 0.62];
        cushion(s, w, 0.62, 1.6 - i * 0.45, c[i], { y, z: -0.2 * i, b: 0.16 });
      }
      for (const x of [-1.85, 1.85]) post(x, 2.1, tint, 0.3);
      // holds to climb
      for (const [x, y, z] of [
        [-0.9, 0.3, 0.8],
        [0.6, 0.3, 0.8],
        [-0.2, 0.92, 0.375],
        [1, 0.92, 0.375],
        [-1.1, 1.54, -0.05],
        [0.5, 1.54, -0.05],
      ])
        s.at(x, y, z, () => s.block(0.3, 0.12, 0.14, C.white));
      return;
    }
    for (const x of [-1.8, 0, 1.8]) post(x, 2, x ? tint : C.yellow);
    for (const x of [-0.9, 0.9]) {
      hose(
        s,
        [
          [x - 0.65, 0.22, 0],
          [x, 0.22, 0],
          [x + 0.65, 0.22, 0],
        ],
        0.24,
        [C.teal, C.white],
        8,
      );
      // the upper half: an arch over the hole, filled up
      s.at(x, 0, 0, () => {
        const half = arch(0.62, 8, { y: 0.98, h: 0.48 }).map(([a, b]): V2 => [a, b]);
        s.extrude(
          [[-0.66, 2], [-0.66, 1.05], ...[...half].reverse(), [0.66, 1.05], [0.66, 2]],
          0.3,
          light(tint, 0.3),
        );
      });
    }
    hose(
      s,
      [
        [-1.55, 2.02, 0],
        [-0.8, 2.02, 0],
        [0, 2.02, 0],
        [0.8, 2.02, 0],
        [1.55, 2.02, 0],
      ],
      0.24,
      [C.teal, C.white],
      8,
    );
  },
});

/** A rainbow to run through: 4 m inside. */
export const inflatableArch = model('inflatable-arch', {
  tags: ['inflatable', 'arch', 'rainbow', 'gate', 'entrance', 'fun'],
  tint: C.pink,
  build(s, { tint }) {
    const n = 9;
    const line = arch(2.3, n, { y: 0.9, h: 2.1 });
    const pts: V3[] = [[2.3, 0.1, 0], ...line, [-2.3, 0.1, 0]];
    hose(s, pts, 0.42, [tint, C.orange, C.yellow, C.green, C.cyan, C.violet], 9);
    s.mirror(() => {
      cushion(s, 1.1, 0.24, 1.2, C.navy, { x: 2.3, top: C.blue });
      // held by ropes and weights
      s.beam([2.4, 1.5, -0.2], [2.7, 0.2, -1.05], 0.06, C.bone);
      s.block(0.36, 0.3, 0.36, C.slate, { x: 2.7, z: -1.05, top: C.steel });
    });
    s.at(0, 3.4, 0, () => {
      s.extrude(star(0.5), 0.3, C.yellow, { side: C.gold });
    });
  },
});

// ── goals and places: where to go ───────────────────────────────────────────────────────────────

/** A ring that shines, standing up in a foot; what goes in comes out of the other one's tint. */
export const portal = model('portal', {
  tags: ['portal', 'teleport', 'door', 'magic', 'space', 'light'],
  solid: { w: 2.6, d: 0.5, h: 3 },
  tint: C.cyan,
  build(s, { tint }) {
    cushion(s, 2, 0.3, 0.9, C.dark, { top: C.coal });
    s.mirror(() => s.beam([0.95, 0.2, 0], [1.3, 1.1, 0], 0.34, C.purple));
    s.at(0, 1.62, 0, () =>
      s.scaled([1, 1.12, 1], () =>
        s.tilt(Math.PI / 2, () => {
          s.torus(1.2, 0.17, C.purple, { sides: 18, tube: 6, y: 0 });
          s.glow(() => s.torus(1.03, 0.07, tint, { sides: 18, tube: 4, y: 0 }));
        }),
      ),
    );
    // clamps
    s.at(0, 1.62, 0, () => {
      for (let i = 0; i < 6; i++)
        s.roll(((i + 0.5) / 6) * TAU, () =>
          s.block(0.3, 0.28, 0.46, C.lilac, { y: 1.12 + (i % 3 === 1 ? 0 : 0.1), bevel: 0.06 }),
        );
      s.glow(() => {
        for (const k of [0, Math.PI])
          s.turn(k, () => s.disc(1.02, tone(tint, 0.42), { sides: 18, z: 0.01 }));
      });
    });
  },
  parts: [0, 1].map((i) => ({
    at: [0, 1.62, 0],
    motion: { kind: 'spin', axis: 'z', speed: i ? 0.8 : 1.6 },
    build(s, { tint }) {
      // arms of a whirl, seen from both sides
      const n = i ? 3 : 4;
      const [r0, r1, z] = i ? [0.05, 0.6, 0.05] : [0.3, 0.95, 0.03];
      const c = i ? light(tint, 0.75) : tint;
      s.glow(() => {
        for (const side of [1, -1])
          for (let j = 0; j < n; j++) {
            const p = (k: number, w: number): V3 => {
              const a = (j / n) * TAU + k * 1.7 + w * (1 - k) * 0.9;
              const r = r0 + (r1 - r0) * k;
              return [Math.cos(a) * r, Math.sin(a) * r, z * side];
            };
            for (let k = 0; k < 4; k++) {
              const q = [p(k / 4, 0), p((k + 1) / 4, 0), p((k + 1) / 4, 1), p(k / 4, 1)];
              if (k === 3) q.splice(2, 1);
              s.poly(side > 0 ? q : q.reverse(), rgb(c));
            }
          }
      });
    },
  })),
});

/** One field, flat, with rings of light that rise. */
export const teleportPad = model('teleport-pad', {
  tags: ['teleport', 'pad', 'beam', 'space', 'light'],
  tint: C.violet,
  build(s, { tint }) {
    s.lathe(
      [
        [0.98, 0],
        [1, 0.08],
        [0.86, 0.18],
      ],
      [C.dark, C.slate],
      { sides: 16, cap: C.coal },
    );
    s.glow(() => {
      const ring = (r0: number, r1: number, c: Color) =>
        loft(s, [at(polygon(16, r1), 0.19), at(polygon(16, r0), 0.19)], () => c);
      ring(0.62, 0.74, tint);
      ring(0.18, 0.42, light(tint, 0.6));
    });
    s.ring(4, 0.88, () => s.block(0.26, 0.32, 0.2, C.lilac, { bevel: 0.06, top: C.silver }));
    s.glow(() => s.ring(4, 0.88, () => s.block(0.12, 0.05, 0.1, tint, { y: 0.32 })));
  },
  parts: [0, 1, 2].map((i) => ({
    at: [0, 0.55 + i * 0.5, 0],
    motion: { kind: 'bob', height: 0.22, period: 2.4, phase: -i * 0.14 },
    build: (s, { tint }) =>
      s.glow(() =>
        s.torus(0.72 - i * 0.14, 0.035, light(tint, i * 0.3), { sides: 14, tube: 4, y: 0 }),
      ),
  })),
});

/** One field, flat: where a player (tint) starts or comes back. */
export const spawnPad = model('spawn-pad', {
  tags: ['spawn', 'start', 'pad', 'player', 'respawn', 'light'],
  tint: C.green,
  build(s, { tint }) {
    prism(s, polygon(6, 1), 0, 0.08, C.dark, C.coal);
    prism(s, polygon(6, 0.8), 0.07, 0.12, tint, light(tint, 0.2));
    // a figure on the ground: somebody appears here
    lying(s, 0.135, () => {
      s.disc(0.17, C.white, { sides: 8, y: 0.27 });
      s.poly(
        [
          [-0.34, -0.42, 0],
          [0.34, -0.42, 0],
          [0.3, -0.12, 0],
          [0.14, 0.04, 0],
          [-0.14, 0.04, 0],
          [-0.3, -0.12, 0],
        ],
        rgb(C.white),
      );
    });
    s.glow(() =>
      s.ring(6, 0.77, () => s.block(0.6, 0.05, 0.06, light(tint, 0.35), { y: 0.08 }), 0),
    );
    s.ring(3, 0.86, () => s.cyl(0.09, 0.3, C.slate, { sides: 6, top: 0.07 }), Math.PI);
    s.glow(() =>
      s.ring(
        3,
        0.86,
        () => s.at(0, 0.3, 0, () => s.ball(0.08, tint, { sides: 6, rings: 3 })),
        Math.PI,
      ),
    );
  },
});

/** A ring to hold, 4 m across; the tint is who has it. */
export const capturePoint = model('capture-point', {
  tags: ['capture', 'zone', 'point', 'team', 'domination', 'light'],
  tint: C.cyan,
  build(s, { tint }) {
    s.lathe(
      [
        [2, 0],
        [1.92, 0.08],
        [1.6, 0.08],
      ],
      [C.dark, C.slate],
      { sides: 24, cap: deep(tint, 0.62) },
    );
    s.glow(() => loft(s, [at(polygon(24, 1.78), 0.09), at(polygon(24, 1.66), 0.09)], () => tint));
    // the middle: a hexagon with a star
    prism(s, polygon(6, 0.62), 0.06, 0.16, C.slate, C.coal);
    s.glow(() => lying(s, 0.17, () => s.extrude(star(0.42), 0.02, tint)));
    s.ring(
      4,
      1.8,
      () => {
        s.block(0.36, 0.5, 0.26, C.slate, { bevel: 0.08, top: C.steel });
        s.glow(() => s.block(0.16, 0.3, 0.02, tint, { y: 0.1, z: 0.14 }));
      },
      Math.PI / 4,
    );
  },
  parts: [
    {
      at: [0, 1.15, 0],
      motion: [
        { kind: 'spin', speed: 1.2 },
        { kind: 'bob', height: 0.1, period: 2.2 },
      ],
      build: (s, { tint }) => {
        s.glow(() => {
          s.lathe(
            [
              [0, -0.42],
              [0.26, 0],
              [0, 0.42],
            ],
            [tone(tint, 0.8), light(tint, 0.3)],
            { sides: 6 },
          );
        });
      },
    },
  ],
});

/** 4 × 4 m: a team's corner with a stand for its flag; the open side is +z. */
export const teamBase = model('team-base', {
  tags: ['team', 'base', 'home', 'capture the flag', 'castle', 'goal'],
  solid: { w: 4, d: 4, h: 0.25 },
  tint: C.pink,
  build(s, { tint }) {
    prism(s, rectangle(4, 4, 0.5), 0, 0.14, C.dark, C.coal);
    prism(s, rectangle(3.7, 3.7, 0.45), 0.13, 0.25, tone(tint, 0.8), light(tint, 0.45));
    s.at(0, 0.255, 0.3, () => {
      prism(s, polygon(16, 1.25), 0, 0.015, tint, tint);
      prism(s, polygon(16, 0.95), 0.01, 0.03, C.white, C.white);
      s.cyl(0.42, 0.2, C.slate, { top: 0.34, sides: 10 });
      s.at(0, 0.2, 0, () => s.cyl(0.14, 0.12, C.dark, { sides: 8 }));
    });
    // battlements around the back
    const wall = (x: number, z: number, turn: number, w: number) =>
      s.put({ x, z, y: 0.2, turn }, () => {
        cushion(s, w, 0.75, 0.34, tint, { b: 0.09 });
        const n = Math.round(w / 0.75);
        for (let i = 0; i < n; i++)
          cushion(s, 0.42, 0.34, 0.34, C.white, { x: ((i + 0.5) / n - 0.5) * w, y: 0.75, b: 0.07 });
      });
    wall(0, -1.72, 0, 2.7);
    wall(-1.72, -0.5, Math.PI / 2, 2);
    wall(1.72, -0.5, -Math.PI / 2, 2);
    for (const [x, z, h] of [
      [-1.6, -1.6, 1.9],
      [1.6, -1.6, 1.9],
      [-1.65, 0.75, 1.1],
      [1.65, 0.75, 1.1],
    ])
      s.at(x, 0.2, z, () => {
        s.cyl(0.32, h, light(tint, 0.2), { sides: 9, top: 0.28 });
        s.at(0, h, 0, () =>
          s.lathe(
            [
              [0.42, 0],
              [0, 0.55],
            ],
            C.white,
            { sides: 9 },
          ),
        );
      });
  },
});

/** 4 m inside, green: you come back here when you fall. */
export const checkpointGate = model('checkpoint-gate', {
  tags: ['checkpoint', 'gate', 'save', 'race', 'course', 'green', 'light'],
  tint: C.green,
  build(s, { tint }) {
    s.mirror(() => {
      cushion(s, 0.8, 0.3, 0.9, C.dark, { x: 2.3, top: C.coal });
      s.at(2.3, 0.28, 0, () =>
        [0, 1, 2, 3].forEach((k) =>
          s.at(0, k * 0.62, 0, () => puff(s, 0.28, 0.64, k % 2 ? C.white : tint, 9)),
        ),
      );
      s.glow(() => s.at(2.3, 3.22, 0, () => s.ball(0.2, light(tint, 0.4), { sides: 8, rings: 4 })));
      s.at(2.3, 2.76, 0, () => s.cyl(0.3, 0.3, C.dark, { sides: 9, top: 0.2 }));
    });
    cushion(s, 4.1, 0.72, 0.3, tint, { y: 2.1, b: 0.1 });
    for (const k of [0, Math.PI])
      s.turn(k, () => {
        s.at(0, 1.98, 0.16, () => {
          s.at(0, 0.02, 0, () => s.disc(0.62, C.dark, { sides: 12, y: 0.46 }));
          s.glow(() => s.at(0, 0.48, 0.02, () => tick(s, 0.42, C.white)));
        });
        for (const x of [-1.6, -1.15, 1.15, 1.6])
          s.at(x, 2.24, 0.165, () => arrow(s, 0.36, 0.44, x > 0 ? -1 : 1, C.white));
      });
  },
});

// ── race track ──────────────────────────────────────────────────────────────────────────────────

/** A mast of steel tubes: four posts, braces in front and behind */
function truss(s: Sculpt, w: number, h: number, c: Color) {
  const q = w / 2 - 0.05;
  for (const x of [-q, q]) for (const z of [-q, q]) s.block(0.1, h, 0.1, c, { x, z });
  const n = Math.round(h / (w * 1.15));
  for (let i = 0; i < n; i++) {
    const [y0, y1] = [(i / n) * h, ((i + 1) / n) * h];
    for (const z of [-q, q])
      s.beam([i % 2 ? q : -q, y0, z], [i % 2 ? -q : q, y1, z], 0.06, tone(c, 0.85));
  }
}

/** 6 m inside, for a road; steel masts and a board. */
export const startArch = model('start-arch', {
  tags: ['start', 'arch', 'gate', 'race', 'track', 'banner', 'text'],
  tint: C.blue,
  build(s, { tint }) {
    s.mirror(() => {
      cushion(s, 1, 0.3, 1, C.dark, { x: 3.4, top: C.coal });
      s.at(3.4, 0.3, 0, () => truss(s, 0.6, 3.6, C.silver));
      s.at(3.4, 3.9, 0, () => s.dome(0.24, C.yellow, { sides: 8, rings: 2 }));
    });
    s.block(7.4, 1.05, 0.7, tint, { y: 2.75, top: light(tint) });
    s.block(7.44, 0.12, 0.76, C.white, { y: 2.68 });
    s.block(7.44, 0.12, 0.76, C.white, { y: 3.76 });
    for (const k of [0, Math.PI])
      s.turn(k, () => {
        s.at(0, 2.94, 0.36, () => s.label('START', 0.145, C.white, { d: 0.04 }));
        for (const x of [-1, 1])
          for (let i = 0; i < 3; i++)
            s.at(x * (2.1 + i * 0.44), 2.98, 0.365, () =>
              arrow(s, 0.4, 0.64, -x as 1 | -1, C.yellow),
            );
      });
  },
});

/** 6 m inside, for a road: chequered from top to toe. */
export const finishArch = model('finish-arch', {
  tags: ['finish', 'goal', 'arch', 'gate', 'race', 'track', 'chequered', 'banner'],
  tint: C.green,
  build(s, { tint }) {
    s.mirror(() => {
      s.at(3.4, 0, 0, () => {
        cushion(s, 1.1, 0.3, 1.1, C.dark, { top: C.coal });
        s.block(0.72, 2.6, 0.72, C.ink, { y: 0.28 });
        for (const k of [0, 1, 2, 3])
          s.turn((k * Math.PI) / 2, () => checker(s, 2, 7, 0.36, { y: 0.3, z: 0.37 }));
        s.at(0, 3.95, 0, () => s.cyl(0.05, 0.9, C.silver, { sides: 6 }));
      });
    });
    s.block(7.5, 1.08, 0.5, C.ink, { y: 2.86, top: C.white });
    for (const k of [0, Math.PI])
      s.turn(k, () => {
        for (const side of [-1, 1])
          s.at(side * 2.52, 0, 0, () => checker(s, 7, 3, 0.36, { y: 2.86, z: 0.26 }));
        // a cup in the middle
        s.at(0, 2.8, 0.26, () => {
          s.at(0, 0.62, 0, () => s.disc(0.86, tint, { sides: 14, z: 0.02 }));
          s.at(0, 0.16, 0.03, () =>
            s.pixels(
              ['#######', '#.###.#', '#.###.#', '.#####.', '...#...', '...#...', '..###..'],
              0.125,
              { '#': C.yellow },
              { d: 0.05 },
            ),
          );
        });
      });
    s.block(7.54, 0.1, 0.56, tint, { y: 3.92 });
  },
  parts: [-1, 1].map((x) => ({
    at: [x * 3.4, 0, 0],
    motion: { kind: 'sway', axis: 'y', angle: 0.18, period: 1.5, phase: x * 0.1 },
    build: (s, { tint }) =>
      s.sheet(
        [
          [0.05, 4.3, 0],
          [0.95, 4.55, 0],
          [0.05, 4.82, 0],
        ],
        tint,
      ),
  })),
});

/** Five red lamps go on one after another, then all green. */
export const startLights = model('start-lights', {
  tags: ['start', 'traffic light', 'countdown', 'race', 'track', 'light'],
  solid: { w: 2.4, d: 0.6, h: 3 },
  build(s) {
    s.mirror(() => {
      hazardBox(s, 0.5, 0.24, 0.7, { x: 0.85, step: 0.16 });
      s.block(0.16, 1.7, 0.16, C.steel, { x: 0.85, y: 0.24 });
    });
    s.block(2.9, 1.2, 0.36, C.dark, { y: 1.8, bevel: 0.07, top: C.slate });
    s.block(2.96, 0.1, 0.44, C.yellow, { y: 1.74 });
    for (let i = 0; i < 5; i++)
      for (const y of [2.14, 2.66]) {
        s.at((i - 2) * 0.54, y, 0.19, () => {
          s.disc(0.23, C.ink, { sides: 10 });
          s.disc(0.17, y > 2.4 ? deep(C.red, 0.7) : deep(C.green, 0.75), { sides: 10, z: 0.01 });
        });
        // a little roof over each lamp
        s.block(0.4, 0.05, 0.18, C.coal, { x: (i - 2) * 0.54, y: y + 0.19, z: 0.26 });
      }
  },
  parts: [
    ...[0, 1, 2, 3, 4].map((i) => ({
      at: [(i - 2) * 0.54, 2.66, 0.215] as V3,
      motion: { kind: 'blink', period: 6, on: 0.72 - i * 0.12, phase: -0.05 - i * 0.12 } as const,
      build: (s: Sculpt) =>
        s.glow(() => {
          s.disc(0.18, C.red, { sides: 10 });
          s.disc(0.08, 0xffb0a0, { sides: 6, x: -0.03, y: 0.04, z: 0.01 });
        }),
    })),
    {
      at: [0, 2.14, 0.215],
      motion: { kind: 'blink', period: 6, on: 0.23, phase: -0.77 },
      build: (s) =>
        s.glow(() => {
          for (let i = 0; i < 5; i++) s.disc(0.18, C.green, { sides: 10, x: (i - 2) * 0.54 });
        }),
    },
  ],
});

/** A pylon with the order of the race: a row of colours and places, on both sides. */
export const lapTower = model('lap-tower', {
  tags: ['tower', 'ranking', 'lap', 'race', 'track', 'screen', 'landmark', 'light'],
  solid: { w: 1.4, d: 1, h: 6 },
  build(s) {
    cushion(s, 2, 0.4, 1.6, C.slate, { top: C.steel });
    s.block(1.3, 4.6, 0.8, C.dark, { y: 0.4 });
    s.mirror(() => s.block(0.12, 4.7, 0.9, C.violet, { x: 0.68, y: 0.4, top: C.lilac }));
    s.block(1.8, 0.95, 1, C.violet, { y: 5, bevel: 0.12, top: C.lilac });
    const colors = [C.yellow, C.cyan, C.pink, C.green, C.orange, C.blue];
    for (const k of [0, Math.PI])
      s.turn(k, () => {
        s.at(0, 5.2, 0.51, () => s.glow(() => s.label('LAP', 0.12, C.white)));
        colors.forEach((c, i) =>
          s.at(0, 4.28 - i * 0.74, 0.405, () => {
            s.panel(1.16, 0.64, C.coal);
            s.glow(() => {
              s.at(-0.32, 0.07, 0.02, () => s.label(String(i + 1), 0.1, c));
              s.panel(0.5, 0.3, c, { x: 0.24, y: 0.17, z: 0.02 });
            });
          }),
        );
      });
  },
});

/** 2 m of stacked tyres. */
export const tyreWall = model('tyre-wall', {
  tags: ['tyres', 'barrier', 'race', 'track', 'cover', 'crash'],
  solid: { w: 2, d: 0.66, h: 1 },
  build(s, { rnd }) {
    const r = 0.335;
    for (let i = 0; i < 3; i++)
      for (let k = 0; k < 4; k++) {
        const c = i === 1 ? C.white : k % 2 ? C.white : C.red;
        const dark = k === 1 || k === 3 ? i !== 1 : i === 1 && k === 2;
        s.put(
          {
            x: (i - 1) * 0.665 + (rnd() - 0.5) * 0.03,
            z: (rnd() - 0.5) * 0.07,
            y: k * 0.25,
            turn: rnd(),
          },
          () => tyre(s, r, 0.245, dark ? C.coal : c),
        );
      }
  },
});

/** 2 m long, they join end to end; variants: plastic, concrete, steel rail, foam with arrows. */
export const raceBarrier = model('race-barrier', {
  tags: ['barrier', 'jersey', 'guard rail', 'race', 'track', 'cover', 'road'],
  solid: { w: 2, d: 0.6, h: 0.9 },
  tint: C.red,
  variants: 4,
  build(s, { tint, variant }) {
    if (variant === 2) {
      for (const x of [-0.7, 0.7]) s.block(0.16, 0.8, 0.2, C.slate, { x, z: -0.12 });
      for (const y of [0.3, 0.58])
        s.at(0, y, 0.02, () => {
          s.block(2, 0.2, 0.1, C.steel, { top: C.silver });
          s.block(2, 0.08, 0.06, C.silver, { y: 0.06, z: 0.07 });
        });
      for (const x of [-0.7, 0.7]) s.block(0.14, 0.09, 0.03, C.red, { x, y: 0.43, z: 0.09 });
      return;
    }
    if (variant === 3) {
      cushion(s, 2, 0.95, 0.5, C.blue, { b: 0.12 });
      for (const k of [0, Math.PI])
        s.turn(k, () => {
          for (const x of [-0.6, 0, 0.6])
            s.at(x, 0.2, 0.26, () => arrow(s, 0.46, 0.55, k ? -1 : 1, C.white));
        });
      return;
    }
    // the jersey shape, in one piece (concrete) or in two halves of plastic, red and white
    const part = (x: number, w: number, c: Color) =>
      s.at(x, 0, 0, () =>
        s.turn(Math.PI / 2, () =>
          s.extrude(
            [
              [-0.3, 0],
              [0.3, 0],
              [0.3, 0.16],
              [0.15, 0.38],
              [0.11, 0.9],
              [-0.11, 0.9],
              [-0.15, 0.38],
              [-0.3, 0.16],
            ],
            w,
            c,
            { side: light(c, 0.12), back: tone(c, 0.85) },
          ),
        ),
      );
    if (variant === 1) {
      part(0, 1.98, C.concrete);
      for (const x of [-0.6, 0.6]) s.block(0.34, 0.1, 0.64, C.ink, { x });
      return;
    }
    for (let i = 0; i < 2; i++) {
      const c = i ? C.white : tint;
      part(i - 0.5, 0.97, c);
      s.at(i - 0.5, 0.88, 0, () => s.cyl(0.08, 0.07, C.dark, { sides: 6 }));
      for (const z of [-1, 1])
        s.put({ x: i - 0.5, y: 0.5, z: z * 0.115, tilt: z * -0.077 }, () =>
          s.block(0.6, 0.2, 0.05, i ? tint : C.white),
        );
    }
  },
});

/** variants: cone, flat marker, slalom pole */
export const trackCone = model('track-cone', {
  tags: ['cone', 'pylon', 'marker', 'slalom', 'race', 'road', 'training'],
  solid: { r: 0.2, h: 0.7 },
  tint: C.orange,
  variants: 3,
  build(s, { tint, variant }) {
    if (variant === 1) {
      s.lathe(
        [
          [0.3, 0],
          [0.28, 0.05],
          [0.12, 0.17],
        ],
        [tone(tint, 0.8), tint],
        { sides: 12, cap: C.ink },
      );
      return;
    }
    if (variant === 2) {
      s.lathe(
        [
          [0.26, 0],
          [0.24, 0.1],
          [0.08, 0.16],
        ],
        [C.dark, C.coal],
        { sides: 10 },
      );
      for (let i = 0; i < 5; i++)
        s.at(0, 0.14 + i * 0.32, 0, () => s.cyl(0.06, 0.32, i % 2 ? C.white : tint, { sides: 7 }));
      s.sheet(
        [
          [0.05, 1.36, 0],
          [0.62, 1.54, 0],
          [0.05, 1.74, 0],
        ],
        tint,
      );
      s.at(0, 1.74, 0, () => s.ball(0.075, C.yellow, { sides: 6, rings: 3 }));
      return;
    }
    s.block(0.56, 0.07, 0.56, C.dark, { top: tone(tint, 0.8), bevel: 0.02 });
    s.at(0, 0.07, 0, () =>
      s.lathe(
        [
          [0.21, 0],
          [0.17, 0.17],
          [0.13, 0.33],
          [0.09, 0.47],
          [0.05, 0.66],
        ],
        [tint, C.white, tint, C.white],
        { sides: 10, cap: C.ink },
      ),
    );
  },
});

/** Shows the way round a bend; variants: right, left. */
export const cornerSign = model('corner-sign', {
  tags: ['sign', 'arrow', 'bend', 'direction', 'race', 'track', 'course'],
  solid: { w: 2, d: 0.4, h: 1.5 },
  tint: C.red,
  variants: 2,
  build(s, { tint, variant }) {
    const dir = variant ? -1 : 1;
    for (const x of [-0.7, 0.7]) {
      s.block(0.13, 1.4, 0.13, C.slate, { x, z: -0.12 });
      s.block(0.3, 0.12, 0.6, C.dark, { x, z: -0.06 });
    }
    s.block(2, 0.86, 0.1, C.white, { y: 0.5, top: C.white });
    s.block(2.08, 0.07, 0.14, tint, { y: 0.45 });
    s.block(2.08, 0.07, 0.14, tint, { y: 1.34 });
    // three broad arrow heads
    s.at(0, 0.52, 0.06, () => {
      for (const x of [-0.62, 0, 0.62]) s.at(x, 0.02, 0, () => arrow(s, 0.58, 0.78, dir, tint));
    });
  },
});

/**
 * Road on a field of 8 × 8 m, 6 m wide between its curbs, 4 cm high. Variants: straight (along z),
 * with the start line and its boxes, a bend around the corner at (−4, +4).
 */
export const trackRoad = model('track-road', {
  tags: ['road', 'track', 'race', 'asphalt', 'bend', 'start', 'ground'],
  variants: 3,
  build(s, { variant }) {
    const y = 0.04;
    /** a flat piece between two lines, seen from above */
    const flat = (a: V2, b: V2, c: V2, d: V2, h: number, col: Color) =>
      s.poly(
        [a, b, c, d].map(([x, z]) => [x, h, z]),
        rgb(col),
      );
    if (variant === 2) {
      const n = 10;
      const p = (i: number, r: number): V2 => {
        const a = (i / n) * (Math.PI / 2);
        return [-4 + Math.sin(a) * r, 4 - Math.cos(a) * r];
      };
      const band = (i: number, r0: number, r1: number, h: number, c: Color, to = i + 1) =>
        flat(p(i, r1), p(i, r0), p(to, r0), p(to, r1), h, c);
      for (let i = 0; i < n; i++) {
        band(i, 1, 7, y, C.asphalt);
        band(i, 6.9, 7.3, y + 0.04, i % 2 ? C.red : C.white);
        if (i % 2 === 0) band(i, 0.65, 1.1, y + 0.04, i % 4 ? C.red : C.white, i + 2);
        if (i % 2) band(i, 3.93, 4.07, y + 0.012, C.silver);
      }
      return;
    }
    flat([-3, -4], [-3, 4], [3, 4], [3, -4], y, C.asphalt);
    for (let i = 0; i < 8; i++)
      s.mirror(() => s.block(0.4, 0.08, 1, i % 2 ? C.red : C.white, { x: 3.1, z: -3.5 + i }));
    if (variant === 1) {
      const px = 0.5;
      for (let i = 0; i < 11; i++)
        for (let j = 0; j < 3; j++) {
          const [x, z] = [-2.75 + i * px, -2.5 + j * px];
          const c = (i + j) % 2 ? C.white : C.ink;
          flat([x, z], [x, z + px], [x + px, z + px], [x + px, z], y + 0.012, c);
        }
      // boxes to start from, left and right in turn
      for (const [x, z] of [
        [-1.4, -0.4],
        [1.4, 0.8],
        [-1.4, 2],
        [1.4, 3.2],
      ]) {
        flat(
          [x - 0.8, z],
          [x - 0.8, z + 0.14],
          [x + 0.8, z + 0.14],
          [x + 0.8, z],
          y + 0.012,
          C.white,
        );
        for (const k of [x - 0.8, x + 0.66])
          flat(
            [k, z + 0.14],
            [k, z + 0.7],
            [k + 0.14, z + 0.7],
            [k + 0.14, z + 0.14],
            y + 0.012,
            C.white,
          );
      }
      return;
    }
    for (let i = 0; i < 4; i++) {
      const z = -3.5 + i * 2;
      flat([-0.07, z], [-0.07, z + 1], [0.07, z + 1], [0.07, z], y + 0.012, C.silver);
    }
  },
});

/** Along the edge of a road; variants: 2 m straight (along x), a bend on one field. */
export const trackCurb = model('track-curb', {
  tags: ['curb', 'kerb', 'edge', 'race', 'track', 'road'],
  tint: C.red,
  variants: 2,
  build(s, { tint, variant }) {
    const half = (a: V3, b: V3, a2: V3, b2: V3, c: Color) => {
      // a wedge from the road (a, b: low) up to the outer edge (a2, b2)
      const up = (p: V3, y: number): V3 => [p[0], y, p[2]];
      loft(
        s,
        [
          [a, b, b2, a2].map((p) => up(p, 0)),
          [up(a, 0.03), up(b, 0.03), up(b2, 0.13), up(a2, 0.13)],
        ],
        () => tone(c, 0.8),
        { cap: c, base: tone(c, 0.6) },
      );
    };
    const color = (i: number) => (i % 2 ? C.white : tint);
    if (!variant) {
      for (let i = 0; i < 4; i++) {
        const [x0, x1] = [-1 + i * 0.5, -0.5 + i * 0.5];
        half([x0, 0, 0.22], [x1, 0, 0.22], [x0, 0, -0.22], [x1, 0, -0.22], color(i));
      }
      return;
    }
    const p = (i: number, r: number): V3 => {
      const a = (i / 4) * (Math.PI / 2);
      return [-1 + Math.sin(a) * r, 0, 1 - Math.cos(a) * r];
    };
    for (let i = 0; i < 4; i++)
      half(p(i, 0.78), p(i + 1, 0.78), p(i, 1.22), p(i + 1, 1.22), color(i));
  },
});

// ── the show around it ──────────────────────────────────────────────────────────────────────────

/** where the spectators of the stand sit: [x, row] */
const SEATS: V2[] = Array.from({ length: 4 }, (_, row) =>
  Array.from({ length: 6 }, (_, i): V2 => [(i - 2.5) * 0.62 + (row % 2 ? 0.12 : -0.12), row]),
).flat();

/** 4 m wide, full of spectators; every third one jumps. The tint is their team. */
export const grandstand = model('grandstand', {
  tags: ['stand', 'crowd', 'audience', 'tribune', 'stadium', 'race', 'sports', 'landmark'],
  solid: { w: 4, d: 3, h: 3.6 },
  tint: C.pink,
  build(s, { tint, rnd, pick }) {
    for (let i = 0; i < 4; i++)
      s.block(4, 0.45 + i * 0.42, 0.72, i % 2 ? C.lilac : C.violet, {
        z: 1.1 - i * 0.72,
        top: i % 2 ? C.silver : C.lilac,
      });
    // the fence in front, the back and the roof
    s.block(4, 0.7, 0.1, tint, { z: 1.52, top: C.white });
    s.at(0, 0, 1.575, () =>
      s.at(0, 0.16, 0, () => checker(s, 16, 2, 0.24, { a: C.white, b: tone(tint, 0.8) })),
    );
    s.block(4, 3.3, 0.14, C.purple, { z: -1.48 });
    s.mirror(() => s.beam([1.9, 3.3, -1.42], [1.9, 3.7, 0.9], 0.12, C.silver));
    for (let i = 0; i < 6; i++)
      s.put({ x: (i - 2.5) * 0.7, y: 3.38, z: -1.5, tilt: -0.17 }, () =>
        s.block(0.7, 0.08, 2.5, i % 2 ? C.white : tint, { z: 1.25 }),
      );
    SEATS.forEach(([x, row], i) => {
      const jersey = pick([tint, tint, C.white, C.yellow]);
      const skin = pick([C.skin, 0x8a5a3c, 0xd89a70]);
      if (i % 3 === 0) return;
      s.at(x, 0.45 + row * 0.42, 1.08 - row * 0.72, () => spectator(s, jersey, skin, rnd() < 0.12));
    });
  },
  parts: [0, 1].map((k) => ({
    at: [0, 0.5, 0],
    motion: { kind: 'bob', height: 0.08, period: 0.9 + k * 0.17, phase: k * 0.4 },
    build(s, { tint, pick }) {
      SEATS.forEach(([x, row], i) => {
        if (i % 3 || (i / 3) % 2 !== k) return;
        const jersey = pick([tint, C.yellow, C.cyan]);
        const skin = pick([C.skin, 0x8a5a3c, 0xd89a70]);
        s.at(x, row * 0.42, 1.08 - row * 0.72, () => spectator(s, jersey, skin, true));
      });
    },
  })),
});

/** 3 m wide: places for the first three. */
export const winnerPodium = model('winner-podium', {
  tags: ['podium', 'winner', 'ceremony', 'stage', 'first', 'reward'],
  solid: { w: 3, d: 1.2, h: 1 },
  build(s) {
    s.block(3.3, 0.1, 1.5, C.dark, { top: C.purple });
    for (const [n, x, h, c] of [
      ['1', 0, 1, C.yellow],
      ['2', -1, 0.7, C.silver],
      ['3', 1, 0.45, C.orange],
    ] as const) {
      s.at(x, 0.1, 0, () => {
        s.block(0.98, h - 0.1, 1.2, C.violet, { top: C.violet });
        cushion(s, 1, 0.16, 1.24, c, { y: h - 0.16, b: 0.05, top: light(c, 0.35) });
        const px = Math.min(0.1, (h - 0.2) / 6);
        s.at(0, (h - 0.16 - px * 5) / 2, 0.61, () => s.label(n, px, C.white, { d: 0.03 }));
      });
    }
  },
});

/** variants: gold, silver, bronze */
export const winnerCup = model('winner-cup', {
  tags: ['trophy', 'cup', 'winner', 'gold', 'reward', 'pickup'],
  solid: { r: 0.3, h: 1.1 },
  variants: 3,
  build(s, { variant }) {
    const c = [C.yellow, C.silver, 0xe08a4a][variant];
    const dark = [C.gold, C.steel, C.rust][variant];
    s.block(0.56, 0.12, 0.56, C.dark, { top: C.coal });
    s.block(0.46, 0.2, 0.46, C.purple, { y: 0.12, bevel: 0.04, top: C.lilac });
    s.block(0.26, 0.1, 0.02, c, { y: 0.17, z: 0.24 });
    s.at(0, 0.32, 0, () =>
      s.lathe(
        [
          [0.18, 0],
          [0.07, 0.1],
          [0.07, 0.2],
          [0.2, 0.3],
          [0.32, 0.5],
          [0.34, 0.78],
          [0.38, 0.82],
          [0.32, 0.84],
          [0.27, 0.6],
        ],
        [dark, dark, dark, c, c, light(c, 0.5), light(c, 0.3), dark],
        { sides: 12, cap: tone(dark, 0.7) },
      ),
    );
    s.mirror(() =>
      s.pipe(
        [
          [0.32, 1.08, 0],
          [0.52, 1.06, 0],
          [0.55, 0.88, 0],
          [0.44, 0.74, 0],
          [0.28, 0.72, 0],
        ],
        0.045,
        c,
        { sides: 5 },
      ),
    );
    s.put({ y: 0.97, z: 0.325, tilt: 0.06 }, () => s.extrude(star(0.15), 0.05, C.white));
  },
});

/** 5.5 m high; it turns its lamps to and fro. */
export const spotlightTower = model('spotlight-tower', {
  tags: ['light', 'floodlight', 'stadium', 'tower', 'stage', 'night', 'landmark'],
  solid: { w: 1, d: 1, h: 5.5 },
  tint: C.foam,
  build(s) {
    cushion(s, 1.4, 0.3, 1.4, C.dark, { top: C.coal });
    s.at(0, 0.3, 0, () => truss(s, 0.7, 3.8, C.lilac));
    s.block(0.95, 0.14, 0.95, C.dark, { y: 4.1, top: C.slate });
  },
  parts: [
    {
      at: [0, 4.24, 0],
      motion: { kind: 'sway', axis: 'y', angle: 0.5, period: 7 },
      build(s, { tint }) {
        s.cyl(0.16, 0.3, C.slate, { sides: 8 });
        s.put({ y: 0.95, tilt: 0.3 }, () => {
          s.block(2, 1.3, 0.2, C.coal, { y: -0.7, z: -0.1, top: C.slate });
          for (const x of [-0.64, 0, 0.64])
            for (const y of [-0.36, 0.28])
              s.at(x, y, 0, () => {
                s.cyl(0.28, 0.2, C.slate, { axis: 'z', sides: 8, cap: C.ink });
                s.glow(() => {
                  s.disc(0.24, tint, { sides: 8, z: 0.215 });
                  s.disc(0.12, C.white, { sides: 8, z: 0.225 });
                });
              });
        });
      },
    },
  ],
});

/** variants: firing, loaded */
export const confettiCannon = model('confetti-cannon', {
  tags: ['confetti', 'party', 'winner', 'cannon', 'celebration', 'fun'],
  solid: { r: 0.45, h: 1 },
  tint: C.violet,
  variants: 2,
  build(s, { tint, variant }) {
    cushion(s, 0.9, 0.18, 0.9, C.dark, { top: C.coal });
    s.mirror(() => s.beam([0.34, 0.15, 0], [0.34, 0.62, 0], 0.12, C.slate, 0.2));
    s.put({ y: 0.58, tilt: 0.3 }, () => {
      s.at(0, -0.24, 0, () => {
        s.lathe(
          [
            [0.16, 0],
            [0.24, 0.1],
            [0.26, 0.3],
            [0.24, 0.62],
            [0.36, 0.78],
            [0.36, 0.86],
            [0.27, 0.86],
            [0.2, 0.62],
          ],
          [tint, tint, C.white, tint, C.yellow, C.yellow, C.gold],
          { sides: 10, cap: C.ink },
        );
        s.at(0.24, 0.3, 0, () => s.cyl(0.08, 0.12, C.yellow, { axis: 'x', sides: 6 }));
        if (variant) return;
        // paper streamers shoot out in bows
        for (let i = 0; i < 6; i++)
          s.put({ y: 0.7, turn: (i / 6) * TAU + 0.3 }, () => {
            const c = [C.pink, C.yellow, C.cyan, C.green, C.orange, C.white][i];
            const n = 5;
            const q = (k: number): V2 => [
              0.12 + (k / n) ** 1.6 * 0.6,
              Math.sin((k / n) * 2.1) * 0.95,
            ];
            for (let k = 0; k < n; k++) {
              const [[z0, y0], [z1, y1]] = [q(k), q(k + 1)];
              s.sheet(
                [
                  [-0.05, y0, z0],
                  [0.05, y0, z0],
                  [0.05, y1, z1],
                  [-0.05, y1, z1],
                ],
                k % 2 ? light(c) : c,
              );
            }
          });
      });
    });
  },
  parts: [0, 1, 2].map((k) => ({
    at: [0, 0.9, 0.2],
    motion: [
      { kind: 'bob', height: 0.12, period: 1.3 + k * 0.3, phase: k * 0.3 },
      { kind: 'sway', axis: 'y', angle: 0.3, period: 2.3 + k * 0.4 },
    ],
    build(s, { rnd, variant }) {
      if (variant) return;
      const colors = [C.pink, C.yellow, C.cyan, C.green, C.orange, C.violet];
      for (let i = 0; i < 13; i++) {
        const [a, up] = [rnd() * TAU, 0.35 + rnd() * 1.7];
        const r = up * (0.15 + rnd() * 0.42);
        s.put(
          {
            x: Math.sin(a) * r,
            y: up,
            z: Math.cos(a) * r + up * 0.32,
            turn: rnd() * TAU,
            tilt: rnd() * 3,
          },
          () => {
            const c = colors[(i + k) % 6];
            const w = 0.06 + rnd() * 0.04;
            s.sheet(
              [
                [-w, -w * 0.8, 0],
                [w, -w * 0.8, 0],
                [w, w * 0.8, 0],
                [-w, w * 0.8, 0],
              ],
              c,
              light(c),
            );
          },
        );
      }
    },
  })),
});

/** 4 m wide: guests against hosts; the tint is the hosts' colour. */
export const scoreBoard = model('score-board', {
  tags: ['scoreboard', 'screen', 'display', 'stadium', 'sports', 'points', 'light', 'landmark'],
  solid: { w: 3.4, d: 0.7, h: 4 },
  tint: C.pink,
  build(s, { tint }) {
    s.mirror(() => {
      s.block(0.3, 2, 0.3, C.violet, { x: 1.35 });
      cushion(s, 0.7, 0.22, 0.9, C.dark, { x: 1.35, top: C.coal });
    });
    s.block(4, 2.2, 0.4, C.dark, { y: 1.7, bevel: 0.08, top: C.violet });
    s.block(4.16, 0.16, 0.5, C.violet, { y: 1.66, top: C.lilac });
    s.block(4.16, 0.16, 0.5, C.violet, { y: 3.82, top: C.lilac });
    s.at(0, 1.92, 0.205, () => {
      s.panel(3.7, 1.8, C.ink);
      s.glow(() => {
        s.at(-1.1, 0.42, 0.02, () => s.label('3', 0.22, tint));
        s.at(1.1, 0.42, 0.02, () => s.label('2', 0.22, C.cyan));
        s.panel(1.5, 0.12, tint, { x: -1, y: 0.12, z: 0.02 });
        s.panel(1.5, 0.12, C.cyan, { x: 1, y: 0.12, z: 0.02 });
      });
    });
    // the back: braces and a star
    s.turn(Math.PI, () =>
      s.at(0, 1.92, 0.2, () => {
        for (const x of [-1.5, 1.5]) s.block(0.16, 1.8, 0.1, C.slate, { x, z: 0.04 });
        s.at(0, 0.88, 0.02, () => s.extrude(star(0.62), 0.08, tint));
      }),
    );
    for (const x of [-1.6, -0.8, 0, 0.8, 1.6])
      s.at(x, 3.98, 0.1, () => s.glow(() => s.dome(0.1, C.yellow, { sides: 6, rings: 2 })));
  },
  parts: [
    {
      at: [0, 0, 0.23],
      motion: { kind: 'blink', period: 1, on: 0.7 },
      build: (s) =>
        s.glow(() => {
          for (const y of [2.62, 3.06]) s.panel(0.2, 0.2, C.white, { y });
        }),
    },
  ],
});

// ── sports ──────────────────────────────────────────────────────────────────────────────────────

/** 3 m wide, 2 m high, open to +z. */
export const soccerGoal = model('soccer-goal', {
  tags: ['goal', 'football', 'net', 'sports', 'ball'],
  solid: { w: 3.2, d: 1.2, h: 2 },
  build(s) {
    const [w, h, d] = [1.5, 2, 1.1];
    const net = (a: V3, b: V3) => s.beam(a, b, 0.035, C.silver);
    // the net: strips on the slanted back, the roof and the sides
    for (let i = -3; i <= 3; i++) {
      const x = (i / 4) * w;
      net([x, h, -0.35], [x, 0.06, -d]);
      net([x, h, 0], [x, h, -0.35]);
    }
    const back = (y: number) => -d + ((d - 0.35) * y) / h;
    for (const y of [0.4, 0.8, 1.2, 1.6]) {
      net([-w, y, back(y)], [w, y, back(y)]);
      for (const x of [-w, w]) net([x, y, 0], [x, y, back(y)]);
    }
    for (const x of [-w, w]) {
      for (const z of [-0.35, -0.7]) net([x, 0.05, z], [x, z < -0.4 ? 1.05 : h, z]);
      s.beam([x, 0.05, 0], [x, 0.05, -d], 0.09, C.steel);
      s.beam([x, 0, -d], [x, h, -0.35], 0.09, C.steel);
      s.beam([x, h, -0.35], [x, h, 0], 0.08, C.steel);
    }
    s.beam([-w, 0.05, -d], [w, 0.05, -d], 0.09, C.steel);
    s.beam([-w, h - 0.01, -0.35], [w, h - 0.01, -0.35], 0.08, C.steel);
    // posts and bar, with red ends as in a toy
    for (const x of [-w, w]) {
      s.at(x, 0, 0, () => s.cyl(0.09, h - 0.3, C.white, { sides: 8 }));
      s.at(x, h - 0.3, 0, () => s.cyl(0.095, 0.4, C.red, { sides: 8 }));
      s.at(x > 0 ? w - 0.4 : -w, h, 0, () => s.cyl(0.092, 0.4, C.red, { axis: 'x', sides: 8 }));
    }
    s.at(-w + 0.4, h, 0, () => s.cyl(0.09, w * 2 - 0.8, C.white, { axis: 'x', sides: 8 }));
  },
});

/** The ring is 3 m high, a good metre in front of the post. */
export const basketballHoop = model('basketball-hoop', {
  tags: ['basketball', 'hoop', 'basket', 'sports', 'ball', 'street'],
  solid: { r: 0.4, h: 3.9 },
  tint: C.red,
  build(s, { tint }) {
    cushion(s, 0.9, 0.3, 0.9, C.dark, { z: -0.3, top: C.coal });
    s.at(0, 0.3, -0.3, () => {
      s.block(0.42, 1.4, 0.42, tint, { bevel: 0.05, top: light(tint) });
      s.block(0.2, 2.8, 0.2, C.slate);
    });
    s.beam([0, 2.6, -0.3], [0, 3.3, 0.35], 0.14, C.slate);
    s.beam([0, 3.06, -0.3], [0, 3.4, 0.35], 0.14, C.slate);
    s.at(0, 2.85, 0.42, () => {
      s.block(1.8, 1.15, 0.1, C.white);
      const frame = (w: number, h: number, y: number, c: Color, t: number, z: number) => {
        for (const x of [-1, 1]) s.panel(t, h, c, { x: (x * (w - t)) / 2, y, z });
        for (const q of [y, y + h - t]) s.panel(w - 2 * t, t, c, { y: q, z });
      };
      frame(1.78, 1.13, 0.01, tint, 0.08, 0.062);
      frame(0.66, 0.5, 0.26, tint, 0.07, 0.062);
    });
    s.block(0.2, 0.16, 0.16, C.orange, { y: 2.96, z: 0.52 });
    s.at(0, 3.02, 0.85, () => {
      s.torus(0.28, 0.035, C.orange, { sides: 12, tube: 5, y: 0 });
      const n = 8;
      for (let i = 0; i < n; i++) {
        const p = (k: number, r: number, y: number): V3 => [
          Math.sin((k / n) * TAU) * r,
          y,
          Math.cos((k / n) * TAU) * r,
        ];
        for (const d of [0.5, -0.5]) {
          s.beam(p(i, 0.27, 0), p(i + d, 0.21, -0.24), 0.035, C.white);
          s.beam(p(i + d, 0.21, -0.24), p(i, 0.16, -0.46), 0.035, C.white);
        }
      }
    });
  },
});

/** variants: hit by arrows, untouched */
export const archeryTarget = model('archery-target', {
  tags: ['target', 'archery', 'aim', 'shoot', 'arrow', 'sports', 'fair'],
  solid: { w: 1.4, d: 0.7, h: 1.9 },
  variants: 2,
  build(s, { variant }) {
    s.beam([-0.62, 0, 0.16], [-0.2, 1.9, -0.12], 0.11, C.wood);
    s.beam([0.62, 0, 0.16], [0.2, 1.9, -0.12], 0.11, C.wood);
    s.beam([0, 0, -0.75], [0, 1.8, -0.16], 0.11, C.woodDark);
    s.block(1.15, 0.1, 0.16, C.woodLight, { y: 0.36, z: 0.14 });
    s.put({ y: 1.12, z: 0.05, tilt: -0.13 }, () => {
      s.cyl(0.74, 0.18, C.straw, { axis: 'z', sides: 14, cap: C.white, base: C.straw });
      [
        [0.7, C.white],
        [0.56, C.navy],
        [0.42, C.blue],
        [0.28, C.red],
        [0.13, C.yellow],
      ].forEach(([r, c], i) => s.disc(r, c, { sides: 14, z: 0.19 + i * 0.012 }));
      if (variant) return;
      for (const [x, y, a, b] of [
        [0.04, 0.03, 0.1, 0.05],
        [-0.24, 0.2, -0.12, 0.14],
        [0.3, -0.3, 0.16, -0.1],
      ])
        s.put({ x, y, z: 0.2, tilt: Math.PI / 2 + a, roll: b }, () => {
          s.cyl(0.028, 0.62, C.woodLight, { sides: 5 });
          for (const t of [0, Math.PI / 2])
            s.turn(t, () =>
              s.sheet(
                [
                  [-0.09, 0.44, 0],
                  [0.09, 0.44, 0],
                  [0.09, 0.64, 0],
                  [-0.09, 0.64, 0],
                ],
                C.pink,
              ),
            );
        });
    });
  },
});

/** variants: one pin as tall as a child, a rack of six with a ball */
export const bowlingPin = model('bowling-pin', {
  tags: ['bowling', 'pin', 'skittle', 'sports', 'obstacle', 'fun'],
  solid: { r: 0.25, h: 1.5 },
  tint: C.red,
  variants: 2,
  build(s, { tint, variant }) {
    const pin = (k: number, sides: number) =>
      s.scaled(k, () =>
        s.lathe(
          [
            [0.17, 0],
            [0.29, 0.34],
            [0.27, 0.62],
            [0.13, 0.98],
            [0.125, 1.06],
            [0.12, 1.14],
            [0.17, 1.32],
            [0.11, 1.46],
            [0, 1.5],
          ],
          [C.white, C.white, C.white, tint, C.white, tint, C.white, C.white],
          { sides },
        ),
      );
    if (!variant) return pin(1, 10);
    s.block(1.7, 0.04, 2, C.woodLight, { top: C.straw });
    for (const [x, z] of [
      [0, 0.1],
      [-0.27, -0.36],
      [0.27, -0.36],
      [-0.54, -0.82],
      [0, -0.82],
      [0.54, -0.82],
    ])
      s.at(x, 0.04, z, () => pin(0.6, 7));
    s.at(0.36, 0.27, 0.72, () => {
      s.ball(0.23, C.violet, { sides: 10, rings: 6 });
      for (const [x, y] of [
        [-0.05, 0.1],
        [0.06, 0.1],
        [0, 0],
      ])
        s.put({ tilt: -0.5 }, () => s.disc(0.03, C.ink, { sides: 5, x, y, z: 0.222 }));
    });
  },
});

/** Hangs in the air, its middle at the origin: fly, jump or drive through along z. */
export const flightRing = model('flight-ring', {
  tags: ['ring', 'hoop', 'fly', 'air', 'race', 'checkpoint', 'light', 'points'],
  free: true,
  tint: C.yellow,
  build() {},
  parts: [
    {
      motion: { kind: 'bob', height: 0.1, period: 2.6 },
      build(s, { tint }) {
        s.tilt(Math.PI / 2, () => {
          s.torus(1.35, 0.13, tint, { sides: 20, tube: 6, y: 0 });
          s.glow(() => s.torus(1.2, 0.05, light(tint, 0.6), { sides: 20, tube: 4, y: 0 }));
        });
        for (let i = 0; i < 4; i++)
          s.roll((i * Math.PI) / 2, () => {
            s.block(0.42, 0.34, 0.36, C.violet, { y: 1.22, bevel: 0.07, top: C.lilac });
            s.glow(() => s.block(0.18, 0.12, 0.38, C.white, { y: 1.32 }));
          });
      },
    },
    {
      motion: [
        { kind: 'bob', height: 0.1, period: 2.6 },
        { kind: 'spin', axis: 'z', speed: 0.9 },
      ],
      build(s, { tint }) {
        // four pointers run around inside the ring
        s.glow(() => {
          for (let i = 0; i < 4; i++)
            s.roll(((i + 0.5) * Math.PI) / 2, () =>
              s.sheet(
                [
                  [-0.14, 1.08, 0],
                  [0, 0.84, 0],
                  [0.14, 1.08, 0],
                ],
                light(tint, 0.3),
                light(tint, 0.3),
              ),
            );
        });
      },
    },
  ],
});

/** A cannon for people: aims over its front (+z), 45° up. */
export const launchCannon = model('launch-cannon', {
  tags: ['cannon', 'launcher', 'circus', 'shoot', 'jump', 'platformer', 'fun'],
  solid: { r: 0.9, h: 1.6 },
  tint: C.red,
  build(s, { tint }) {
    cushion(s, 1.1, 0.34, 1.8, C.navy, { y: 0.18, top: C.blue });
    s.mirror(() => {
      s.at(0.56, 0.5, 0.25, () => {
        s.cyl(0.5, 0.18, C.yellow, { axis: 'x', sides: 12, cap: C.gold });
        s.at(0.18, 0, 0, () => {
          s.cyl(0.14, 0.08, tint, { axis: 'x', sides: 8 });
          for (let i = 0; i < 3; i++)
            s.tilt((i * Math.PI) / 3, () => s.block(0.04, 0.8, 0.09, C.white, { y: -0.4 }));
        });
      });
      s.at(0.4, 0.22, -0.75, () => s.cyl(0.22, 0.14, C.yellow, { axis: 'x', sides: 8 }));
    });
    s.put({ y: 0.92, z: 0, tilt: Math.PI / 4 }, () => {
      s.at(0, -0.6, 0, () =>
        s.lathe(
          [
            [0.22, -0.16],
            [0.44, 0],
            [0.5, 0.3],
            [0.48, 0.66],
            [0.44, 1.02],
            [0.42, 1.38],
            [0.56, 1.5],
            [0.56, 1.7],
            [0.4, 1.7],
            [0.37, 1.3],
          ],
          [tint, tint, C.white, tint, C.white, C.yellow, C.yellow, light(C.yellow, 0.4), C.dark],
          { sides: 12, cap: C.ink },
        ),
      );
      // a star on its back, which looks up
      s.put({ y: 0.24, z: -0.47, turn: Math.PI }, () => s.extrude(star(0.26), 0.08, C.yellow));
    });
  },
});

// ── switches and doors ──────────────────────────────────────────────────────────────────────────

/** 1 m, flat: something happens while somebody stands on it. Variants: up, pressed. */
export const pressurePlate = model('pressure-plate', {
  tags: ['switch', 'plate', 'button', 'floor', 'puzzle', 'dungeon', 'trigger'],
  tint: C.orange,
  variants: 2,
  build(s, { tint, variant }) {
    for (let i = 0; i < 4; i++)
      s.turn((i * Math.PI) / 2, () => {
        s.block(1, 0.1, 0.12, C.slate, { z: 0.44, x: 0, top: C.steel });
        s.at(0.44, 0, 0.44, () => s.cyl(0.09, 0.14, C.dark, { sides: 6 }));
      });
    s.block(0.78, 0.03, 0.78, C.ink);
    const y = variant ? 0.05 : 0.16;
    const c = variant ? C.green : tint;
    s.at(0, y - 0.04, 0, () => cushion(s, 0.74, 0.07, 0.74, c, { b: 0.03 }));
    if (!variant) s.block(0.5, 0.1, 0.5, C.dark, { y: 0.03 });
    const ring = () =>
      loft(s, [at(polygon(10, 0.24), y + 0.04), at(polygon(10, 0.14), y + 0.04)], () =>
        variant ? C.white : deep(c, 0.4),
      );
    if (variant) s.glow(ring);
    else ring();
  },
});

/** variants: off (to the left, red), on (to the right, green) */
export const floorLever = model('floor-lever', {
  tags: ['switch', 'lever', 'puzzle', 'machine', 'trigger'],
  solid: { w: 0.8, d: 0.5, h: 0.4 },
  variants: 2,
  build(s, { variant }) {
    const on = variant === 1;
    cushion(s, 0.9, 0.3, 0.56, C.violet, { b: 0.08 });
    s.block(0.56, 0.02, 0.14, C.ink, { y: 0.295 });
    s.glow(() => {
      s.at(0.3, 0.17, 0.285, () => s.disc(0.075, on ? C.green : deep(C.green, 0.7), { sides: 8 }));
      s.at(-0.3, 0.17, 0.285, () => s.disc(0.075, on ? deep(C.red, 0.7) : C.red, { sides: 8 }));
    });
    s.put({ y: 0.24, roll: on ? -0.6 : 0.6 }, () => {
      s.cyl(0.055, 0.72, C.silver, { sides: 6 });
      s.at(0, 0.78, 0, () => s.ball(0.16, on ? C.green : C.red, { sides: 8, rings: 5 }));
    });
  },
});

/** The big red one. Variants: ready, pressed. */
export const bigButton = model('big-button', {
  tags: ['button', 'buzzer', 'switch', 'quiz', 'alarm', 'trigger', 'fun'],
  solid: { r: 0.5, h: 1 },
  tint: C.red,
  variants: 2,
  build(s, { tint, variant }) {
    hazardBox(s, 1, 0.56, 1, { step: 0.18, top: C.dark });
    cushion(s, 0.9, 0.12, 0.9, C.yellow, { y: 0.55, b: 0.04 });
    s.at(0, 0.66, 0, () => {
      s.cyl(0.38, 0.09, C.steel, { sides: 14, top: 0.35, cap: C.dark });
      s.at(0, variant ? -0.02 : 0.08, 0, () => {
        const dome = () =>
          s.lathe(
            [
              [0.31, 0],
              [0.32, 0.12],
              [0.24, 0.24],
              [0.1, 0.29],
            ],
            [tone(tint, 0.75), tint, light(tint, 0.25)],
            { sides: 14, cap: light(tint, 0.45) },
          );
        if (variant) s.glow(dome);
        else dome();
      });
    });
  },
});

/** Two metres wide; needs the key of its colour (tint). Variants: locked, open. */
export const colorDoor = model('color-door', {
  tags: ['door', 'lock', 'key', 'gate', 'puzzle', 'dungeon', 'color'],
  solid: { w: 2, d: 0.5, h: 2.6 },
  tint: C.yellow,
  variants: 2,
  build(s, { tint, variant }) {
    s.mirror(() => {
      s.block(0.34, 2.2, 0.5, C.violet, { x: 0.83, y: 0.1 });
      cushion(s, 0.46, 0.3, 0.64, C.dark, { x: 0.83, top: C.coal });
      s.glow(() => {
        for (const z of [-0.26, 0.26])
          s.block(0.1, 1.5, 0.02, variant ? C.green : tint, { x: 0.83, y: 0.55, z });
      });
    });
    cushion(s, 2.1, 0.42, 0.6, C.violet, { y: 2.25, b: 0.08 });
    s.at(0, 2.46, 0.31, () => s.glow(() => s.disc(0.12, variant ? C.green : tint, { sides: 8 })));
    s.block(1.4, 0.05, 0.5, C.dark, { top: C.slate });
    // the leaf; open: gone up, only its lower edge hangs out
    if (variant) {
      s.block(1.32, 0.24, 0.2, tint, { y: 2.03, top: tint });
      return;
    }
    for (let i = 0; i < 4; i++)
      cushion(s, 1.34, 0.55, 0.22, i % 2 ? light(tint, 0.25) : tint, {
        y: 0.05 + i * 0.55,
        b: 0.05,
      });
    for (const k of [0, Math.PI])
      s.turn(k, () =>
        s.at(0, 1.16, 0.12, () => {
          s.cyl(0.42, 0.07, C.dark, { axis: 'z', sides: 12, cap: C.slate });
          s.disc(0.13, C.ink, { sides: 10, y: 0.09, z: 0.085 });
          s.poly(
            [
              [-0.13, -0.24, 0.085],
              [0.13, -0.24, 0.085],
              [0.05, 0.06, 0.085],
              [-0.05, 0.06, 0.085],
            ],
            rgb(C.ink),
          );
        }),
      );
  },
});

/** Reads key cards; the tint is the card it wants. Variants: locked, free. */
export const keyTerminal = model('key-terminal', {
  tags: ['terminal', 'console', 'key card', 'lock', 'computer', 'puzzle', 'space', 'light'],
  solid: { w: 0.7, d: 0.6, h: 1.2 },
  tint: C.cyan,
  variants: 2,
  build(s, { tint, variant }) {
    cushion(s, 0.8, 0.16, 0.7, C.dark, { top: C.coal });
    s.block(0.42, 0.72, 0.34, C.slate, { y: 0.16, z: -0.04 });
    s.put({ y: 0.95, tilt: 0.62 }, () => s.block(0.38, 0.3, 0.34, C.coal, { y: -0.3 }));
    s.block(0.12, 0.6, 0.03, tint, { y: 0.2, z: 0.14 });
    s.put({ y: 1.05, tilt: 0.62 }, () => {
      s.block(0.8, 0.14, 0.72, C.violet, { y: -0.1, bevel: 0.04, top: C.lilac });
      lying(s, 0.05, () => {
        s.at(0, -0.04, 0, () => {
          s.panel(0.64, 0.34, C.ink);
          s.glow(() =>
            s.at(0, 0.05, 0.012, () =>
              variant
                ? s.at(0, 0.12, 0, () => tick(s, 0.15, C.green))
                : s.pixels(['.###.', '.#.#.', '#####', '##.##', '#####'], 0.048, { '#': tint }),
            ),
          );
        });
        // the slot, a card in it
        s.block(0.5, 0.07, 0.05, C.ink, { y: -0.26 });
        s.block(0.34, 0.12, 0.035, tint, { y: -0.25, z: 0.045 });
      });
    });
  },
});

/** 2 × 4 m, as high as a tile. Variants: on (light to walk on), off (nothing between its ends). */
export const lightBridge = model('light-bridge', {
  tags: ['bridge', 'switch', 'hologram', 'puzzle', 'space', 'light', 'platformer'],
  tint: C.green,
  variants: 2,
  build(s, { tint, variant }) {
    const on = !variant;
    for (const z of [-1, 1]) {
      s.at(0, 0, z * 1.75, () => {
        s.block(2, 0.44, 0.5, C.slate, { top: C.coal, bevel: 0.06 });
        s.mirror(() => {
          s.block(0.24, 0.86, 0.36, C.violet, { x: 0.86, bevel: 0.05, top: C.lilac });
          s.glow(() =>
            s.at(0.86, 0.86, 0, () => s.dome(0.1, on ? tint : C.red, { sides: 6, rings: 2 })),
          );
        });
        const lamp = () =>
          s.block(1.4, 0.1, 0.03, on ? tint : deep(tint, 0.7), { y: 0.36, z: -z * 0.26 });
        if (on) s.glow(lamp);
        else lamp();
      });
    }
    if (!on) return;
    s.glow(() => {
      const n = 7;
      for (let i = 0; i < n; i++)
        s.block(1.44, 0.04, 2.94 / n - 0.07, i % 2 ? light(tint, 0.35) : tone(tint, 0.8), {
          y: 0.44,
          z: ((i + 0.5) / n - 0.5) * 2.94,
        });
      s.mirror(() => s.block(0.06, 0.1, 2.98, C.white, { x: 0.76, y: 0.42 }));
    });
  },
});

// ── toys ────────────────────────────────────────────────────────────────────────────────────────

/** Rounded, 1 m; `variant` 0–5: 1 to 6 on its upper side. */
export const giantDice = model('giant-dice', {
  tags: ['dice', 'die', 'random', 'board game', 'casino', 'cover', 'fun'],
  solid: { w: 1, d: 1, h: 1 },
  tint: C.white,
  variants: 6,
  build(s, { tint, variant }) {
    const up = variant + 1;
    // the numbers around it: opposite sides make 7
    const side = [1, 2, 3, 4, 5, 6].filter((n) => n !== up && n !== 7 - up);
    const faces = [side[0], side[1], 7 - side[0], 7 - side[1]];
    const pips = (n: number) => {
      const q = 0.24;
      const at2 = (list: V2[]) =>
        list.forEach(([x, y]) =>
          s.disc(0.09, n === 1 ? C.pink : C.purple, { sides: 8, x: x * q, y: y * q }),
        );
      if (n % 2) at2([[0, 0]]);
      if (n > 1)
        at2([
          [-1, 1],
          [1, -1],
        ]);
      if (n > 3)
        at2([
          [1, 1],
          [-1, -1],
        ]);
      if (n === 6)
        at2([
          [-1, 0],
          [1, 0],
        ]);
    };
    cushion(s, 1, 1, 1, tint, { b: 0.13, top: light(tint, 0.5) });
    lying(s, 1.012, () => pips(up));
    faces.forEach((n, i) => s.turn((i * Math.PI) / 2, () => s.at(0, 0.5, 0.512, () => pips(n))));
  },
});

/** Floats and turns, its rim at the origin: over a head, a podium, a chest. */
export const royalCrown = model('royal-crown', {
  tags: ['crown', 'king', 'winner', 'gold', 'pickup', 'reward'],
  free: true,
  build() {},
  parts: [
    {
      at: [0, 0, 0],
      motion: [
        { kind: 'spin', speed: 1.2 },
        { kind: 'bob', height: 0.07, period: 2 },
      ],
      build(s) {
        const n = 6;
        const p = (i: number, r: number, y: number): V3 => {
          const a = (i / (n * 2)) * TAU;
          return [Math.sin(a) * r, y, Math.cos(a) * r];
        };
        s.lathe(
          [
            [0.38, 0],
            [0.41, 0.03],
            [0.41, 0.1],
            [0.37, 0.13],
          ],
          C.gold,
          { sides: 12, phase: 0, cap: C.red, base: C.gold },
        );
        s.at(0, 0.12, 0, () =>
          s.dome(0.33, C.red, { sides: 10, rings: 3, squash: 0.8, base: false }),
        );
        for (let i = 0; i < n * 2; i++) {
          // even corners are peaks, odd ones valleys
          const h = (k: number) => (k % 2 ? 0.24 : 0.5);
          const q = [
            p(i, 0.38, 0.12),
            p(i + 1, 0.38, 0.12),
            p(i + 1, 0.42, h(i + 1)),
            p(i, 0.42, h(i)),
          ];
          s.sheet(q, C.yellow, C.gold);
        }
        s.ring(n, 0.42, (i) => {
          s.at(0, 0.53, 0, () => s.ball(0.06, C.white, { sides: 6, rings: 4 }));
          s.glow(() =>
            s.at(0, 0.065, -0.005, () =>
              s.ball(0.05, i % 2 ? C.cyan : C.pink, { sides: 6, rings: 4 }),
            ),
          );
        });
      },
    },
  ],
});

// ── scenes ──────────────────────────────────────────────────────────────────────────────────────

/** pieces that lead to the right, to the left (from −z) */
const RIGHT = -Math.PI / 2;
const LEFT = Math.PI / 2;

/** a floor of tiles at every x and z */
const floor = (xs: number[], zs: number[], tints: number[], y = 0): Placed[] =>
  xs.flatMap((x, i) =>
    zs.map((z, j) => ({ model: platformTile, x, y, z, tint: tints[(i + j) % tints.length] })),
  );

const course: Placed[] = [
  // to the right along the front
  ...floor([-11, -9, -7, -5], [7, 9], [C.violet, C.blue]),
  { model: spawnPad, x: -10.6, y: DECK, z: 8, turn: RIGHT },
  { model: inflatableArch, x: -8.4, y: DECK, z: 8, turn: RIGHT },
  { model: bopBag, x: -5.8, y: DECK, z: 8, turn: RIGHT },
  { model: flightRing, x: -0.6, y: 2.6, z: 7.8, turn: RIGHT },
  { model: platformRound, x: -1.6, z: 4.2, tint: C.yellow },
  { model: giantFan, x: -1.6, y: DECK, z: 4.2, turn: 0.2, scale: 0.8 },
  { model: platformHex, x: -2.6, z: 8.8 },
  { model: platformHex, x: -1.2, z: 7, variant: 1, seed: 3 },
  { model: platformRound, x: 0.5, z: 8.9, tint: C.teal },
  ...floor([3, 5], [7, 9], [C.violet, C.blue]),
  { model: sweeperBar, x: 4, y: DECK, z: 8, turn: 0.4 },
  { model: swingBridge, x: 8, z: 8, turn: RIGHT },
  ...floor([11], [7, 9], [C.violet, C.blue]),
  // back and to the left through the middle
  { model: conveyorBelt, x: 11, z: 4 },
  ...floor([11, 9], [-1, 1], [C.blue, C.violet]),
  { model: checkpointGate, x: 9, y: DECK, z: 0, turn: LEFT },
  { model: balanceBeam, x: 6, z: 0.6, turn: LEFT },
  { model: swingingHammer, x: 5.6, z: 0.4, turn: LEFT },
  ...floor([3], [-1, 1], [C.violet, C.blue]),
  { model: ballPit, x: 0, z: 0 },
  ...floor([-3, -5, -7], [-1, 1], [C.blue, C.violet]),
  { model: inflatableWall, x: -4, y: DECK, z: 0, turn: LEFT },
  { model: spikeField, x: -7, y: DECK, z: 1 },
  { model: jumpPad, x: -7, y: DECK, z: -1 },
  ...floor([-10], [0], [C.pink]),
  { model: platformMoving, x: -10, z: -4, turn: LEFT },
  // the last bit: up, through the tube, down the slide
  ...floor([-10, -8], [-8], [C.violet, C.blue]),
  { model: arenaStairs, x: -6, y: 0, z: -8, turn: RIGHT },
  ...floor([-4, -2, 0], [-8], [C.violet, C.blue]),
  ...floor([-4, -2, 0], [-8], [C.blue, C.violet], DECK),
  { model: tunnelTube, x: -2, y: 1, z: -8, turn: RIGHT },
  { model: slipSlide, x: 3, y: -0.4, z: -8, turn: LEFT },
  ...floor([6, 8, 10], [-9, -7], [C.green, C.white]),
  { model: finishArch, x: 7.4, y: DECK, z: -8, turn: RIGHT, scale: 0.8 },
  { model: winnerCup, x: 10.2, y: DECK, z: -8, turn: 0.4, scale: 1.7 },
  { model: platformRound, x: 4, z: -4.2, tint: C.yellow },
  { model: launchCannon, x: 4, y: DECK, z: -4.2, turn: 2.4 },
  { model: scoreBoard, x: -8.8, z: -11.6, turn: 0.15 },
  { model: grandstand, x: -4.4, z: -11.4, seed: 2 },
  { model: grandstand, x: 0, z: -11.4, seed: 5, tint: C.cyan },
];

const track: Placed[] = [
  // a ring of eight fields
  { model: trackRoad, x: 0, z: 8, turn: RIGHT, variant: 1 },
  { model: trackRoad, x: 0, z: -8, turn: RIGHT },
  { model: trackRoad, x: 8, z: 0 },
  { model: trackRoad, x: -8, z: 0 },
  { model: trackRoad, x: 8, z: -8, variant: 2 },
  { model: trackRoad, x: -8, z: -8, variant: 2, turn: Math.PI / 2 },
  { model: trackRoad, x: -8, z: 8, variant: 2, turn: Math.PI },
  { model: trackRoad, x: 8, z: 8, variant: 2, turn: -Math.PI / 2 },
  { model: startArch, x: 2, z: 8, turn: RIGHT },
  { model: startLights, x: 5, z: 3.2, turn: -1.1 },
  { model: grandstand, x: -2.3, z: 2.4, seed: 3 },
  { model: grandstand, x: 1.9, z: 2.4, seed: 8, tint: C.cyan },
  { model: lapTower, x: 3.6, z: -0.6, turn: 0.3 },
  { model: spotlightTower, x: -4, z: -1.6, turn: 0.2 },
  { model: winnerPodium, x: -0.4, z: -2.8, turn: Math.PI },
  { model: checkpointGate, x: -8, z: 0.4, scale: 1.45 },
  { model: boostPad, x: 9.3, z: 1.6 },
  { model: boostPad, x: 6.8, z: -1.6 },
  { model: arenaRamp, x: 0, z: -8, turn: LEFT, tint: C.orange, scale: 1.3 },
  { model: cornerSign, x: 12.6, z: -12.2, turn: -0.75, variant: 1 },
  { model: cornerSign, x: 10.4, z: -13.2, turn: -0.35, variant: 1 },
  { model: cornerSign, x: 13.3, z: -9.8, turn: -1.2, variant: 1 },
  ...[-6, -4, -2, 0, 2, 4, 6].map((x) => ({ model: raceBarrier, x, z: 12.6, variant: 0 })),
  ...[-5, -3, -1, 1, 3, 5].map((x) => ({ model: raceBarrier, x, z: -12.6, variant: 3 })),
  ...[-3, -1, 1, 3].map((z) => ({ model: tyreWall, x: 12.6, z, turn: Math.PI / 2, seed: z + 5 })),
  ...[-2, 0, 2].map((z) => ({ model: raceBarrier, x: -12.6, z, turn: Math.PI / 2, variant: 2 })),
  { model: tyreWall, x: -11.6, z: -11.6, turn: 0.78, seed: 2 },
  { model: tyreWall, x: -11.6, z: 11.6, turn: -0.78, seed: 4 },
  { model: trackCone, x: 6.2, z: 5.6 },
  { model: trackCone, x: 5.4, z: 6.4 },
  { model: trackCone, x: -5.6, z: 6.2 },
  { model: trackCone, x: -6.4, z: 5.4 },
  { model: flag, x: -4.4, z: 4.2, tint: C.yellow },
  { model: flag, x: 4.6, z: -4.4, tint: C.green },
];

const finale: Placed[] = [
  ...floor([-3, -1, 1, 3], [-1, 1], [C.violet, C.blue]),
  { model: winnerPodium, x: 0, y: DECK, z: -0.3 },
  { model: winnerCup, x: 0, y: 1.5, z: -0.3 },
  { model: royalCrown, x: 0, y: 2.95, z: -0.3 },
  { model: winnerCup, x: -1, y: 1.2, z: -0.3, variant: 1, scale: 0.75 },
  { model: winnerCup, x: 1, y: 0.95, z: -0.3, variant: 2, scale: 0.65 },
  { model: confettiCannon, x: -3.2, y: DECK, z: 0.6, turn: 0.5, scale: 1.2 },
  { model: confettiCannon, x: 3.2, y: DECK, z: 0.6, turn: -0.5, tint: C.pink, seed: 4, scale: 1.2 },
  { model: arenaStairs, x: 0, z: 2.8, y: -0.52 },
  { model: scoreBoard, x: 0, z: -4 },
  { model: grandstand, x: -6, z: -2.2, turn: 0.75, seed: 4 },
  { model: grandstand, x: 6, z: -2.2, turn: -0.75, seed: 6, tint: C.cyan },
  { model: spotlightTower, x: -3.4, z: -5.4, turn: 0.35 },
  { model: spotlightTower, x: 3.4, z: -5.4, turn: -0.5, tint: C.yellow },
  { model: flag, x: -4.6, z: 1.9, tint: C.pink },
  { model: flag, x: 4.6, z: 1.9, tint: C.cyan },
  { model: bigButton, x: 2.3, z: 4.2, turn: -0.2 },
  { model: giantDice, x: -2.7, z: 4, turn: 0.5, variant: 5 },
  { model: giantDice, x: -3.8, z: 3.3, turn: 0.2, variant: 2, scale: 0.75, tint: C.yellow },
  { model: launchCannon, x: 5.4, z: 4, turn: -0.8 },
  { model: bowlingPin, x: -5.2, z: 3.9, turn: 0.3 },
  { model: bowlingPin, x: -6.3, z: 3.1, turn: 0.3, tint: C.blue },
  { model: crate, x: 6.4, z: 1.6, turn: 0.3, variant: 1 },
];

const neon: Placed[] = [
  { model: capturePoint, x: 0, z: 0 },
  { model: teamBase, x: -7.4, z: 0, turn: Math.PI / 2, tint: C.pink },
  { model: teamBase, x: 7.4, z: 0, turn: -Math.PI / 2, tint: C.cyan },
  { model: flag, x: -7.1, y: 0.4, z: 0, tint: C.pink },
  { model: flag, x: 7.1, y: 0.4, z: 0, tint: C.cyan },
  { model: boostPad, x: -3.7, z: 0, turn: RIGHT },
  { model: boostPad, x: 3.7, z: 0, turn: LEFT },
  { model: portal, x: -4.4, z: -6.4, turn: 0.3, tint: C.orange },
  { model: portal, x: 4.4, z: -6.4, turn: -0.3, tint: C.cyan },
  { model: laserBarrier, x: 0, z: -4.6 },
  { model: bumper, x: -2.4, z: 3.6 },
  { model: bumper, x: 0, z: 4.6, tint: C.yellow },
  { model: bumper, x: 2.4, z: 3.6, tint: C.green },
  { model: teleportPad, x: -6.4, z: 5 },
  { model: teleportPad, x: 7.4, z: -5.6, tint: C.green },
  { model: lightBridge, x: 5.6, z: 5.6, turn: LEFT },
  { model: arenaWall, x: -4.6, z: 2.8, turn: 0.4, tint: C.pink, variant: 3 },
  { model: arenaWall, x: 4.6, z: -2.8, turn: 0.4, variant: 3, tint: C.cyan },
  { model: arenaWall, x: -4.6, z: -3, turn: -0.4, tint: C.pink, variant: 1 },
  { model: arenaWall, x: 4.8, z: 3, turn: -0.4, tint: C.cyan, variant: 1 },
  { model: colorDoor, x: 0, z: -8 },
  { model: keyTerminal, x: 1.8, z: -7, turn: -0.3, tint: C.yellow },
  { model: crusher, x: -7.6, z: -5.6, turn: 0.5 },
  { model: flightRing, x: 0, y: 2.7, z: 2 },
  { model: pressurePlate, x: -2.6, z: 6.6, variant: 1 },
  { model: spawnPad, x: 0, z: 7.4, scale: 0.9 },
  { model: barrel, x: -5, z: 6.6, variant: 2 },
  { model: barrel, x: -4.2, z: 7, variant: 1, tint: C.blue },
];

export const PACK: ModelPack = {
  id: 'arena',
  title: 'Arena & Obstacle Course',
  about: 'Platforms, traps, pads, gates and track pieces for game shows, platformers and races.',
  models: [
    platformTile,
    platformRound,
    platformHex,
    platformMoving,
    arenaStairs,
    arenaRamp,
    slipSlide,
    halfPipe,
    quarterPipe,
    arenaWall,
    arenaWallCurved,
    tunnelTube,
    swingBridge,
    balanceBeam,
    lightBridge,
    trampoline,
    jumpPad,
    boostPad,
    conveyorBelt,
    spinningDisc,
    foamPit,
    ballPit,
    swingingHammer,
    pendulumBall,
    spikedRoller,
    sawBlade,
    spikeField,
    crusher,
    giantFan,
    laserBarrier,
    sweeperBar,
    bumper,
    bopBag,
    inflatableWall,
    inflatableArch,
    launchCannon,
    portal,
    teleportPad,
    spawnPad,
    capturePoint,
    teamBase,
    checkpointGate,
    startArch,
    finishArch,
    startLights,
    lapTower,
    tyreWall,
    raceBarrier,
    trackCone,
    cornerSign,
    trackRoad,
    trackCurb,
    grandstand,
    winnerPodium,
    winnerCup,
    spotlightTower,
    confettiCannon,
    scoreBoard,
    soccerGoal,
    basketballHoop,
    archeryTarget,
    bowlingPin,
    flightRing,
    pressurePlate,
    floorLever,
    bigButton,
    colorDoor,
    keyTerminal,
    giantDice,
    royalCrown,
  ],
  scenes: [
    {
      id: 'course',
      title: 'Hindernisparcours',
      size: 13,
      ground: C.water,
      sky: 0xffc8dc,
      view: { yaw: 0.5, pitch: 0.7, dist: 33 },
      items: course,
    },
    {
      id: 'track',
      title: 'Rennstrecke',
      size: 14,
      ground: C.grass,
      sky: 0x9adcf0,
      view: { yaw: -0.62, pitch: 0.68, dist: 31 },
      items: track,
    },
    {
      id: 'finale',
      title: 'Siegerehrung',
      size: 8,
      ground: C.purple,
      sky: C.ink,
      night: true,
      view: { yaw: 0.25, pitch: 0.3, dist: 17 },
      // a little towards the camera: the lamps are high
      items: finale.map((p) => ({ ...p, z: p.z + 1.4 })),
    },
    {
      id: 'neon',
      title: 'Neon-Arena',
      size: 10,
      ground: 0x2a2140,
      sky: C.ink,
      night: true,
      view: { yaw: 0.25, pitch: 0.6, dist: 20.5 },
      items: neon,
    },
  ],
};
