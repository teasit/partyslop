/**
 * Vollgas – Frostgipfel, drawn: hills of blue-white snow with rock on their steep faces, peaks, firs,
 * chalets with light in their windows, the ice over the cave, the walls of the crevasse, the frozen
 * lake, the ski jump, the lift and the yeti. Moving: the gondolas, a sleigh, and the snow.
 */
import { Container3D, Geo, Mesh3D, rgbOf, rotate, shade, type RGB } from '/js/common/3d/index.js';
import { faceted } from '../lowpoly.js';
import { TUNNEL_H } from '../tunnels.js';
import type { Land, LandCtx, LandLive, Mouth } from './index.js';
import { snowPlan, type SnowPlan } from '/shared/games/kart/lands/snow.js';
import { cutPool, TAU } from '/shared/games/kart/planner.js';
import { CUT, newFrame, type Cut, type Track } from '/shared/games/kart/track.js';
import { mergePlaced } from '/shared/models/model.js';
import { deer } from '/shared/models/packs/creatures.js';
import { sledge } from '/shared/models/packs/seasons.js';
import { rng } from '/shared/rng.js';

type P = number[];

const SNOW = rgbOf(0xe4eefa),
  SHADE = rgbOf(0xa9c2ea),
  BLUE = rgbOf(0x86a4dc),
  ROCK = rgbOf(0x3e4678),
  ROCK2 = rgbOf(0x2c3260),
  ICE = rgbOf(0x74ccff),
  ICE2 = rgbOf(0x3f9cf0),
  DEEP = rgbOf(0x2a64c8),
  FROST = rgbOf(0xbcf0ff),
  WHITE = rgbOf(0xf6faff),
  WOOD = rgbOf(0x7a4a34),
  DARK = rgbOf(0x2c2440),
  LIGHT = rgbOf(0xffcf5a);

const mix = (a: RGB, b: RGB, k: number): RGB => [
  a[0] + (b[0] - a[0]) * k,
  a[1] + (b[1] - a[1]) * k,
  a[2] + (b[2] - a[2]) * k,
];
/** a number 0 … 1 that belongs to a place in a pattern */
const hash = (a: number, b: number, c = 0) => {
  const x = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
  return x - Math.floor(x);
};

/** A thing with a front (+z) that stands at (x, y, z), turned: its points → the world's. */
const placed =
  (x: number, y: number, z: number, turn: number, k = 1) =>
  (a: number, b: number, c: number): P => [
    x + (a * Math.cos(turn) + c * Math.sin(turn)) * k,
    y + b * k,
    z + (c * Math.cos(turn) - a * Math.sin(turn)) * k,
  ];
type At = ReturnType<typeof placed>;

/** a box of a turned thing (no bottom) */
function block(g: Geo, at: At, [x0, y0, z0]: P, [x1, y1, z1]: P, c: RGB, top = c) {
  const q = (a: P, b: P, d: P, e: P, col: RGB) => g.poly([a, b, d, e], col);
  const [a, b, d, e] = [at(x0, y0, z0), at(x1, y0, z0), at(x1, y0, z1), at(x0, y0, z1)];
  const [A, B, D, E] = [at(x0, y1, z0), at(x1, y1, z0), at(x1, y1, z1), at(x0, y1, z1)];
  q(A, E, D, B, top);
  q(e, d, D, E, c);
  q(b, a, A, B, shade(c, 0.92));
  q(d, b, B, D, shade(c, 0.85));
  q(a, e, E, A, shade(c, 0.8));
}

/** A limb from a to b, `n` sides, thinner or thicker at its ends. */
function limb(g: Geo, a: P, b: P, r0: number, r1: number, n: number, c: (i: number) => RGB) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const l = Math.hypot(...d) || 1;
  const up = Math.abs(d[1] / l) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  const cross = (u: P, v: P) => [
    u[1] * v[2] - u[2] * v[1],
    u[2] * v[0] - u[0] * v[2],
    u[0] * v[1] - u[1] * v[0],
  ];
  const u = cross(d, up);
  const k = Math.hypot(...u);
  const e = u.map((x) => x / k);
  const w = cross(d, e).map((x) => x / l);
  const ring = (o: P, r: number, i: number) => {
    const t = (i / n) * TAU;
    return [0, 1, 2].map((j) => o[j] + (e[j] * Math.cos(t) + w[j] * Math.sin(t)) * r);
  };
  for (let i = 0; i < n; i++)
    g.poly([ring(a, r0, i), ring(a, r0, i + 1), ring(b, r1, i + 1), ring(b, r1, i)], c(i));
}

/** A ball with corners. */
function ball(
  g: Geo,
  [x, y, z]: P,
  r: number,
  c: (ring: number, i: number) => RGB,
  n = 8,
  tall = 1,
) {
  const R = 5;
  const at = (j: number, i: number) => {
    const v = (j / R) * Math.PI,
      a = ((i + (j % 2) / 2) / n) * TAU;
    return [
      x + Math.sin(v) * Math.cos(a) * r,
      y - Math.cos(v) * r * tall,
      z + Math.sin(v) * Math.sin(a) * r,
    ];
  };
  for (let j = 0; j < R; j++)
    for (let i = 0; i < n; i++) {
      const col = c(j, i);
      const [a, b, d, e] = [at(j, i), at(j, i + 1), at(j + 1, i + 1), at(j + 1, i)];
      if (j) g.poly([a, b, j % 2 ? e : d], col);
      if (j < R - 1) g.poly(j % 2 ? [b, d, e] : [a, d, e], shade(col, 0.96));
    }
}

/** An icicle that hangs down from `p`. */
function icicle(g: Geo, p: P, r: number, l: number, c: RGB) {
  const N = 4;
  const at = (i: number) => {
    const a = p[0] + (i / N) * TAU;
    return [p[0] + Math.cos(a) * r, p[1], p[2] + Math.sin(a) * r];
  };
  for (let i = 0; i < N; i++)
    g.poly([at(i), at(i + 1), [p[0], p[1] - l, p[2]]], shade(c, 0.8 + 0.1 * (i % 3)));
}

/** A fir with snow on every tier. */
function fir(g: Geo, x: number, y: number, z: number, s: number, k: number) {
  const green = [rgbOf(0x2c5f66), rgbOf(0x28536a), rgbOf(0x346a5e)][k % 3];
  g.cone(x, y - 0.4, z, 0.3 * s, 0.22 * s, 1.5 * s, 4, WOOD, k);
  for (let i = 0; i < 3; i++) {
    const r = (1.75 - i * 0.42) * s,
      h = (2.1 - i * 0.2) * s,
      up = y + (0.9 + i * 1.25) * s;
    g.cone(x, up, z, r, 0, h, 6, green, k + i);
    g.cone(x, up + h * 0.2, z, r * 0.86, 0, h * 0.84, 6, i ? WHITE : SNOW, k + i);
  }
}

/** A rocky peak with snow on it. */
function peak(g: Geo, c: LandCtx, { x, z, r, h }: SnowPlan['peaks'][number]) {
  const N = 9;
  const rings: [number, number][] = [
    [1, 0],
    [0.74, 0.2],
    [0.5, 0.48],
    [0.27, 0.76],
    [0, 1],
  ];
  const y = c.floor(x, z);
  const at = (j: number, i: number) => {
    i %= N;
    const [q, up] = rings[j];
    const a = ((i + (j % 2) * 0.5) / N) * TAU + x;
    const o = q * r * (0.82 + 0.3 * hash(i, j, x));
    const [px, pz] = [x + Math.cos(a) * o, z + Math.sin(a) * o];
    return [
      px,
      j ? y + h * (up + (j < 4 ? 0.1 * (hash(j, i, z) - 0.5) : 0)) : c.floor(px, pz) - 2,
      pz,
    ];
  };
  for (let j = 0; j < 4; j++)
    for (let i = 0; i < N; i++) {
      const col = (k: number) => {
        const v = hash(i, j * 2 + k, r);
        // (more snow the higher it gets)
        if (v < [0.12, 0.35, 0.72, 1][j]) return v < 0.3 ? SHADE : j > 2 ? WHITE : SNOW;
        return v > 0.75 ? ROCK2 : ROCK;
      };
      const [a, b, d, e] = [at(j, i), at(j, i + 1), at(j + 1, i + 1), at(j + 1, i)];
      if (j % 2) {
        g.poly([a, b, d], col(0));
        if (j < 3) g.poly([a, d, e], col(1));
      } else {
        g.poly([a, b, e], col(0));
        g.poly([b, d, e], col(1));
      }
    }
}

/** A chalet: stone, wood, a thick white roof, and somebody is at home. */
function chalet(g: Geo, glow: Geo, at: At, k: number) {
  const wood = [WOOD, rgbOf(0x8e5638), rgbOf(0x6a4030)][k % 3];
  const [W, D, H, TOP] = [3, 3.4, 3.6, 6.2];
  block(g, at, [-W, -1.5, -D], [W, 1, D], rgbOf(0x6f7196));
  block(g, at, [-W, 1, -D], [W, H, D], wood);
  for (const z of [-D, D])
    g.poly([at(-W, H, z), at(W, H, z), at(0, TOP, z)], shade(wood, z > 0 ? 1.12 : 0.9));
  for (const s of [1, -1]) {
    // the roof, and the snow on it
    const e = (x: number, y: number, z: number) => at(s * x, y, z);
    const [o, low, D2] = [W + 0.9, H - 0.75, D + 0.9];
    g.poly([e(o, low, D2), e(o, low, -D2), e(0, TOP, -D2), e(0, TOP, D2)], DARK);
    g.poly(
      [e(o, low + 0.5, D2), e(o, low + 0.5, -D2), e(0, TOP + 0.6, -D2), e(0, TOP + 0.6, D2)],
      s > 0 ? WHITE : SNOW,
    );
    g.poly([e(o, low, D2), e(o, low, -D2), e(o, low + 0.5, -D2), e(o, low + 0.5, D2)], SHADE);
    for (const z of [D2, -D2])
      g.poly([e(o, low, z), e(0, TOP, z), e(0, TOP + 0.6, z), e(o, low + 0.5, z)], SHADE);
    // windows all round
    const pane = (a: P, b: P, c: P, d: P) =>
      glow.poly([a, b, c, d], hash(k, s) < 0.15 ? DEEP : LIGHT);
    const front = D + 0.04;
    pane(
      at(s * 1.5 - 0.5, 1.6, front),
      at(s * 1.5 + 0.5, 1.6, front),
      at(s * 1.5 + 0.5, 2.7, front),
      at(s * 1.5 - 0.5, 2.7, front),
    );
    for (const z of [-1.7, 1.5])
      pane(
        e(W + 0.04, 1.6, z - 0.5),
        e(W + 0.04, 1.6, z + 0.5),
        e(W + 0.04, 2.6, z + 0.5),
        e(W + 0.04, 2.6, z - 0.5),
      );
  }
  const f = D + 0.05;
  g.poly([at(-0.5, 0.2, f), at(0.5, 0.2, f), at(0.5, 2.5, f), at(-0.5, 2.5, f)], DARK);
  glow.poly([at(-0.45, 3.7, f), at(0.45, 3.7, f), at(0.45, 4.7, f), at(-0.45, 4.7, f)], LIGHT);
  block(g, at, [1.2, 4, -2], [2, 6.6, -1.2], rgbOf(0x6f7196), WHITE);
}

/** The yeti of the summit: it is about to throw. */
function yeti(g: Geo, glow: Geo, c: LandCtx, p: SnowPlan['yeti']) {
  const K = 1.5;
  const at = placed(p.x, c.floor(p.x, p.z) - 0.6, p.z, p.turn, K);
  const fur = (i: number) => [WHITE, SNOW, SHADE][Math.floor(hash(i, 3, p.x) * 3)];
  const skin = rgbOf(0x5a86d8);
  /** a piece of its body: an eight-sided slice between two heights */
  const slice = (y0: number, y1: number, r0: number, r1: number, flat = 0.75, z = 0) => {
    const N = 10;
    const q = (i: number, y: number, r: number) =>
      at(Math.cos((i / N) * TAU) * r, y, z + Math.sin((i / N) * TAU) * r * flat);
    for (let i = 0; i < N; i++)
      g.poly([q(i, y0, r0), q(i + 1, y0, r0), q(i + 1, y1, r1), q(i, y1, r1)], fur(i + y0 * 7));
  };
  for (const s of [1, -1]) {
    limb(g, at(s * 1.7, 3.4, 0), at(s * 2, 0.6, 0.2), 1.5, 1.35, 7, (i) => fur(i + s));
    block(g, at, [s * 2 - 1.2, 0, -1.2], [s * 2 + 1.2, 0.9, 2.2], skin);
    for (let i = 0; i < 3; i++) {
      const x = s * 2 - 0.75 + i * 0.75;
      block(g, at, [x - 0.28, 0, 2.2], [x + 0.28, 0.5, 2.75], WHITE);
    }
    // the arms, up to the snowball
    limb(g, at(s * 2.9, 7.6, 0), at(s * 4.7, 9.9, 0.4), 1.25, 1.05, 7, (i) => fur(i + 11 * s));
    limb(g, at(s * 4.6, 9.6, 0.4), at(s * 2.9, 13, 0.8), 1.05, 0.8, 7, (i) => fur(i + 17 * s));
    ball(g, at(s * 2.6, 13.5, 0.9), 1 * K, () => skin, 6);
    // eyes, brows, horns, teeth
    glow.poly(
      [
        at(s * 0.95 - 0.42, 9.3, 2.42),
        at(s * 0.95 + 0.42, 9.3, 2.42),
        at(s * 0.95 + 0.42, 10.1, 2.42),
        at(s * 0.95 - 0.42, 10.1, 2.42),
      ],
      rgbOf(0xffe14a),
    );
    glow.poly(
      [
        at(s * 0.8 - 0.18, 9.4, 2.47),
        at(s * 0.8 + 0.18, 9.4, 2.47),
        at(s * 0.8 + 0.18, 9.9, 2.47),
        at(s * 0.8 - 0.18, 9.9, 2.47),
      ],
      DARK,
    );
    g.poly(
      [
        at(s * 0.2, 9.95, 2.6),
        at(s * 1.7, 10.5, 2.5),
        at(s * 1.7, 10.95, 2.4),
        at(s * 0.2, 10.3, 2.6),
      ],
      SHADE,
    );
    limb(g, at(s * 1.5, 11, 0), at(s * 2.5, 11.7, 0), 0.5, 0.36, 5, () => rgbOf(0xc9b48e));
    limb(g, at(s * 2.5, 11.7, 0), at(s * 2.55, 12.7, 0.1), 0.36, 0.04, 5, () => rgbOf(0xe8d8b0));
    g.poly(
      [at(s * 0.95 - 0.25, 7.9, 2.62), at(s * 0.95 + 0.25, 7.9, 2.62), at(s * 0.95, 8.6, 2.66)],
      WHITE,
    );
  }
  slice(2.6, 4.6, 2.6, 3.2);
  slice(4.6, 6.6, 3.2, 3.35);
  slice(6.6, 8, 3.35, 2.7);
  slice(8, 8.4, 2.7, 1.9);
  slice(7.6, 9, 1.9, 2.3, 0.9, 0.3);
  slice(9, 10.6, 2.3, 2, 0.9, 0.3);
  slice(10.6, 11.6, 2, 0.5, 0.9, 0.3);
  // the face
  block(g, at, [-1.55, 7.8, 1.6], [1.55, 10.4, 2.4], skin);
  g.poly(
    [at(-1.2, 7.95, 2.45), at(1.2, 7.95, 2.45), at(1.35, 8.75, 2.45), at(-1.35, 8.75, 2.45)],
    DARK,
  );
  block(g, at, [-0.3, 8.95, 2.4], [0.3, 9.4, 2.8], rgbOf(0x3a5ca8));
  ball(
    g,
    at(0, 15.6, 0.9),
    3.1 * K,
    (j, i) => (j < 2 ? SHADE : hash(i, j) < 0.3 ? SNOW : WHITE),
    9,
  );
}

/** The hill of ice over the cave, with its two mouths. */
function glacier(g: Geo, glow: Geo, c: LandCtx) {
  const { t } = c;
  const f = newFrame();
  const N = 10,
    STEP = 5;
  for (const { s0, s1 } of t.tunnels) {
    const n = Math.round((s1 - s0) / STEP);
    const sAt = (j: number) => s0 + ((s1 - s0) * j) / n;
    /** a point of its outside */
    const out = (j: number, k: number) => {
      const a = (k / N) * Math.PI;
      const w = hash(j, k, 5);
      const foot = k === 0 || k === N;
      const p = t.toWorld(
        sAt(j) + (j === 0 ? -1.2 : j === n ? 1.2 : 0),
        Math.cos(a) * (t.wall + 1.4 + w * 2.6),
        Math.sin(a) ** 0.7 * (TUNNEL_H + 1.2 + w * 3.4),
        f,
      );
      return [p.x, foot ? Math.min(p.y, c.floor(p.x, p.z)) - 1.5 : p.y, p.z];
    };
    const inner = (j: number, k: number, r = 0) => {
      const a = (k / N) * Math.PI;
      const p = t.toWorld(
        sAt(j),
        Math.cos(a) * (t.wall + 0.3 - r),
        Math.sin(a) ** 0.8 * (TUNNEL_H - r),
        f,
      );
      return [p.x, p.y, p.z];
    };
    for (let j = 0; j < n; j++)
      for (let k = 0; k < N; k++) {
        const [a, b, d, e] = [out(j, k), out(j + 1, k), out(j + 1, k + 1), out(j, k + 1)];
        const top = k > 2 && k < N - 3;
        const col = (v: number) =>
          top
            ? v < 0.35
              ? SNOW
              : WHITE
            : v < 0.35
              ? ICE2
              : v < 0.7
                ? ICE
                : k % (N - 1)
                  ? SHADE
                  : ROCK;
        if (k && k < N - 1) {
          g.poly([a, b, d], col(hash(j, k, 1)));
          g.poly([a, d, e], col(hash(j, k, 2)));
          continue;
        }
        // its foot, down to the ground: in slabs, darker the lower
        const R = 3;
        const [lo, hi] = k ? [e, a] : [a, e];
        const [lo1, hi1] = k ? [d, b] : [b, d];
        const slab = (p: P, q: P, u: number, i: number) => {
          const o = u % R ? (hash(i, u, k) - 0.5) * 1.6 : 0;
          return p.map((v, x) => v + ((q[x] - v) * u) / R + (x === 1 ? o : o * 0.4));
        };
        const rock = (v: number, u: number) =>
          v < 0.22 ? SNOW : u ? (v < 0.6 ? ICE2 : v < 0.8 ? DEEP : ICE) : v < 0.6 ? ROCK : ROCK2;
        for (let u = 0; u < R; u++) {
          const [p, q] = [slab(lo, hi, u, j), slab(lo1, hi1, u, j + 1)];
          const [r, w] = [slab(lo1, hi1, u + 1, j + 1), slab(lo, hi, u + 1, j)];
          g.poly([p, q, r], rock(hash(j, u, k + 1), u));
          g.poly([p, r, w], rock(hash(j, u, k + 2), u));
        }
      }
    for (const j of [0, n])
      for (let k = 0; k < N; k++)
        g.poly([inner(j, k), inner(j, k + 1), out(j, k + 1), out(j, k)], [ICE2, DEEP, ICE][k % 3]);
    // icicles at its mouths and along its roof, some of them full of light
    for (let j = 0; j <= n; j++)
      for (let k = 2; k <= N - 2; k++) {
        const end = j === 0 || j === n;
        const v = hash(j, k, 9);
        if (!end && v > (c.lean ? 0.18 : 0.3)) continue;
        const l = end ? 0.9 + v * 1.9 : 0.8 + v * 4;
        icicle(v < 0.12 ? glow : g, inner(j, k, 0.15), 0.18 + l * 0.1, l, v < 0.12 ? ICE : FROST);
      }
  }
}

/** The part of a shortcut that runs alone, between its own barriers: from … to (m). */
function lonely(t: Track, c: Cut): [number, number] {
  const free = (m: number) =>
    !t.across(CUT * (c.i + 1) + m, c.wall, 'wall') &&
    !t.across(CUT * (c.i + 1) + m, -c.wall, 'wall');
  let [a, b] = [0, c.len];
  while (a < c.len / 2 && !free(a)) a++;
  while (b > c.len / 2 && !free(b)) b--;
  return [a, b];
}

/** The crevasse: walls of ice on both sides of the secret way, bridges of snow over it. */
function crevasse(g: Geo, glow: Geo, c: LandCtx, cut: Cut) {
  const { t } = c;
  const f = newFrame();
  const [m0, m1] = lonely(t, cut);
  const [a, b] = [m0 + 2.5, m1 - 2.5];
  const n = Math.round((b - a) / 3.5);
  const at = (m: number, d: number, h: number) => {
    const p = t.toWorld(CUT * (cut.i + 1) + m, d, h, f);
    return [p.x, p.y, p.z];
  };
  /** metres of room behind the barrier before the track's own begins */
  const room = (m: number, side: number) => {
    let w = 0;
    for (; w < 9; w += 0.5) {
      const p = at(m, side * (cut.wall + w + 0.5), 0);
      for (let i = 0; i < t.n; i += 2)
        if ((t.px[i] - p[0]) ** 2 + (t.pz[i] - p[2]) ** 2 < (t.wall + 0.6) ** 2) return w;
    }
    return w;
  };
  const col = (j: number, k: number, v: number): RGB =>
    k === 0
      ? v < 0.5
        ? DEEP
        : ICE2
      : k === 1
        ? v < 0.45
          ? ICE2
          : v < 0.8
            ? ICE
            : FROST
        : k === 2
          ? WHITE
          : v < 0.3
            ? SHADE
            : v < 0.75
              ? SNOW
              : ROCK;
  /** the ledge over the road on either side, for the bridges */
  const ledge = new Map<string, P[]>();
  for (const side of [1, -1]) {
    let last: P[] | null = null;
    for (let j = 0; j <= n; j++) {
      const m = a + ((b - a) * j) / n;
      const w = room(m, side);
      const v = (k: number) => hash(j, k, side + 3);
      const h = 4.8 + Math.min(4, w * 0.45) + v(0) * 1.6;
      const o = (x: number) => side * (cut.wall + Math.min(x, w));
      const foot = at(m, o(1.6 + w), 0);
      const now = [
        at(m, o(0.2), -0.6),
        at(m, o(0.45 + v(1) * 0.9), h * 0.5),
        at(m, o(0.2 + v(2) * 0.8), h),
        at(m, o(1.4 + w * 0.4), h + 0.7),
        [foot[0], Math.min(foot[1] + h, c.floor(foot[0], foot[2]) - 0.8), foot[2]],
      ];
      ledge.set(`${j}|${side}`, [now[2], now[3]]);
      if (last)
        for (let k = 0; k < 4; k++) {
          g.poly([last[k], now[k], now[k + 1]], col(j, k, v(k + 4)));
          g.poly([last[k], now[k + 1], last[k + 1]], col(j, k, v(k + 9)));
        }
      if (j === 0 || j === n) {
        g.poly([now[0], now[1], now[4]], ICE2);
        g.poly([now[1], now[2], now[3], now[4]], ICE);
      }
      // light in the ice
      if (v(7) < 0.35 && j && j < n) {
        const p = at(m, o(0.1), 0.2 + v(8) * 1.6);
        for (const q of [-0.5, 0.2])
          glow.poly(
            [
              at(m + q - 0.35, o(0.12), p[1] - at(m, 0, 0)[1]),
              at(m + q + 0.35, o(0.12), p[1] - at(m, 0, 0)[1]),
              at(m + q * 1.6, o(0.35), 2.6 + v(6) * 1.4),
            ],
            q < 0 ? ICE : rgbOf(0x7af0ff),
          );
      }
      last = now;
    }
  }
  // bridges of snow (one over each mouth: the curtain hangs from it)
  const spans = [0, Math.round(n * 0.3), Math.round(n * 0.52), Math.round(n * 0.78), n - 1];
  for (const j of spans) {
    const [l0, r0, l1, r1] = [`${j}|1`, `${j}|-1`, `${j + 1}|1`, `${j + 1}|-1`].map(
      (k) => ledge.get(k)![0],
    );
    const sag = (p: P, q: P, k: number, up: number) => [
      p[0] + (q[0] - p[0]) * k,
      p[1] + (q[1] - p[1]) * k + up - Math.sin(k * Math.PI) * 0.4,
      p[2] + (q[2] - p[2]) * k,
    ];
    const K = 4;
    for (let k = 0; k < K; k++) {
      const [u, v] = [k / K, (k + 1) / K];
      const [a0, b0, a1, b1] = [
        sag(l0, r0, u, -0.5),
        sag(l0, r0, v, -0.5),
        sag(l1, r1, u, -0.5),
        sag(l1, r1, v, -0.5),
      ];
      const [A0, B0, A1, B1] = [
        sag(l0, r0, u, 0.8),
        sag(l0, r0, v, 0.8),
        sag(l1, r1, u, 0.8),
        sag(l1, r1, v, 0.8),
      ];
      g.poly([A0, B0, B1, A1], k % 2 ? WHITE : SNOW);
      g.poly([a0, b0, b1, a1], ICE2);
      g.poly([a0, b0, B0, A0], SHADE);
      g.poly([a1, b1, B1, A1], SHADE);
      icicle(g, a0, 0.22, 0.8 + hash(j, k) * 1.2, FROST);
    }
  }
}

/** The curtain of the crevasse: icicles from the bridge of snow down to the road. */
function icicles({ g, at, half, rnd }: Mouth) {
  const W = 0.62,
    TOP = 7;
  for (let row = 0; row < 3; row++)
    for (let d = -half + row * 0.2; d < half; d += W) {
      const low = 0.05 + rnd() * [0.9, 1.8, 0.3][row],
        m = row * 0.6 + rnd() * 0.3;
      const c = [FROST, ICE, WHITE, ICE2][Math.floor(rnd() * 4)];
      const mid = d + W / 2;
      const [a, b, e] = [at(m, d - 0.05, TOP), at(m, d + W + 0.05, TOP), at(m - 0.3, mid, TOP)];
      // (the last row is a sheet of ice, down to a hand's breadth over the road)
      const [y, in_] = row < 2 ? [2 + rnd(), 0.1] : [low + 0.4, 0];
      const [f, h] = [at(m, d + in_, y), at(m, d + W - in_, y)];
      const [k, tip] = [at(m - 0.2, mid, y), at(m, mid, low)];
      g.poly([a, e, k, f], c);
      g.poly([e, b, h, k], shade(c, 0.86));
      g.poly([f, k, tip], c);
      g.poly([k, h, tip], shade(c, 0.86));
    }
}

/** The ice of the lake between the road and the deep snow: plates, cracks, snow at its edge. */
function lake(g: Geo, c: LandCtx, cut: Cut) {
  const { t } = c;
  const y = t.minY - 0.12;
  /** both ends of a row pulled in to the barriers */
  const rows = cutPool(t, cut).rows.flatMap(([a, b]) => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const at = (k: number) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
    /** is this point behind the barriers of the ribbon at `base`? */
    const off = ([x, z]: number[], base: number, n: number, w: number) => {
      for (let i = base; i < base + n; i += 2)
        if ((t.px[i] - x) ** 2 + (t.pz[i] - z) ** 2 < w * w) return false;
      return true;
    };
    let [k0, k1] = [0, 1];
    while (k0 < 1 && !off(at(k0), 0, t.n, t.wall + 1.6)) k0 += 0.5 / l;
    while (k1 > 0 && !off(at(k1), cut.base, cut.n, cut.wall + 1.4)) k1 -= 0.5 / l;
    if (k1 - k0 < 0.08) return [];
    return [[at(k0), at(k1)]];
  });
  const N = 6;
  const p = (i: number, k: number, h = 0) => {
    const [a, b] = rows[i];
    return [a[0] + ((b[0] - a[0]) * k) / N, y + h, a[1] + ((b[1] - a[1]) * k) / N];
  };
  const plate = [rgbOf(0x7cc4ee), rgbOf(0x8ed0f4), rgbOf(0x6db6e6), rgbOf(0xa8def8)];
  for (let i = 0; i + 1 < rows.length; i++)
    for (let k = 0; k < N; k++) {
      const v = hash(i, k, 3);
      const q = [p(i, k), p(i + 1, k), p(i + 1, k + 1), p(i, k + 1)];
      g.poly([q[0], q[1], q[2]], plate[Math.floor(v * 4)]);
      g.poly([q[0], q[2], q[3]], plate[Math.floor(hash(i, k, 8) * 4)]);
      // the marks of skates
      if (v < 0.4) {
        const [s, e] = [p(i, k + v, 0.03), p(i + 1, k + 1 - v, 0.03)];
        g.poly([s, e, [e[0] + 0.14, e[1], e[2] + 0.1], [s[0] + 0.14, s[1], s[2] + 0.1]], WHITE);
      }
    }
  // a rim of snow
  for (let i = 0; i + 1 < rows.length; i++)
    for (const [k, o] of [
      [0, -0.35],
      [N, N + 0.35],
    ]) {
      const [a, b, d, e] = [p(i, k, 0.05), p(i + 1, k, 0.05), p(i + 1, o, 0.4), p(i, o, 0.4)];
      g.poly([a, b, d, e], WHITE);
    }
}

/** The ski jump: the gate on the crest, its tower with the run, lines down the slope. */
function skiJump(g: Geo, glow: Geo, c: LandCtx, plan: SnowPlan) {
  const { t } = c;
  const f = newFrame();
  const [s0, s1] = plan.jump;
  const pink = rgbOf(0xff4f9a),
    blue = rgbOf(0x4a8cff),
    red = rgbOf(0xff4057);
  // the gate: two posts and a board with chevrons that point over the edge
  const on = (s: number, d: number, h: number) => {
    const p = t.toWorld(s, d, h, f);
    return [p.x, p.y, p.z];
  };
  const G = s0 - 3,
    W = t.wall + 0.7;
  const bar = (d0: number, d1: number, h0: number, h1: number, col: RGB, to = g, s = 0.35) => {
    for (const e of [-s, s])
      to.poly([on(G + e, d0, h0), on(G + e, d1, h0), on(G + e, d1, h1), on(G + e, d0, h1)], col);
    for (const h of [h0, h1])
      to.poly(
        [on(G - s, d0, h), on(G - s, d1, h), on(G + s, d1, h), on(G + s, d0, h)],
        shade(col, 0.8),
      );
    for (const d of [d0, d1])
      to.poly(
        [on(G - s, d, h0), on(G + s, d, h0), on(G + s, d, h1), on(G - s, d, h1)],
        shade(col, 0.8),
      );
  };
  for (const side of [W, -W]) bar(side - 0.4, side + 0.4, -1.5, 8.6, blue);
  bar(-W, W, 6.2, 8.4, DARK);
  bar(-W - 0.6, W + 0.6, 8.4, 8.8, WHITE, g, 0.6);
  for (let i = -2; i <= 2; i++) {
    const d = i * 3.1;
    const e = G - 0.42;
    for (const w of [1, -1])
      glow.poly(
        [on(e, d, 6.6), on(e, d, 7.2), on(e, d + w * 1.1, 8.1), on(e, d + w * 1.1, 7.5)],
        i % 2 ? LIGHT : pink,
      );
  }
  // lines on the snow beside the road, where a jumper would land
  for (let s = s0 + 20, i = 0; s < s1 - 4; s += 7, i++)
    for (const side of [1, -1]) {
      const [a, b] = [side * (t.road + 0.8), side * (t.wall - 0.1)];
      glow.poly(
        [on(s, a, 0.05), on(s, b, 0.05), on(s + 0.8, b, 0.05), on(s + 0.8, a, 0.05)],
        i < 3 ? blue : i < 5 ? LIGHT : red,
      );
    }
  // the tower
  const { x, y, z, h, dx, dz, run } = plan.tower;
  const at = placed(x, y, z, Math.atan2(dx, dz));
  const grey = rgbOf(0x8088b4);
  block(g, at, [-1.7, -4, -2], [1.7, h, 1], grey);
  block(g, at, [-3.4, h, -4], [3.4, h + 1, 2.4], DARK);
  block(glow, at, [-3.1, h + 1, -3.7], [3.1, h + 2.6, 2.1], LIGHT);
  block(g, at, [-3.7, h + 2.6, -4.3], [3.7, h + 3.4, 2.7], blue, WHITE);
  for (let i = 0; i < 4; i++)
    block(glow, at, [-0.35, 4 + i * 5, 1], [0.35, 6.4 + i * 5, 1.06], i % 2 ? pink : LIGHT);
  // its run: steep first, level at the end, a few metres over the snow
  const M = 9;
  const end = c.floor(x + dx * run, z + dz * run) - y + 4.5;
  const rail = (k: number) => [1 + (run * k) / M, end + (h - 0.5 - end) * (1 - k / M) ** 2.1];
  for (let k = 0; k < M; k++) {
    const [[m0, h0], [m1, h1]] = [rail(k), rail(k + 1)];
    g.poly(
      [at(-1.8, h0, m0), at(1.8, h0, m0), at(1.8, h1, m1), at(-1.8, h1, m1)],
      k % 2 ? WHITE : SNOW,
    );
    g.poly(
      [at(-1.8, h0 - 1, m0), at(1.8, h0 - 1, m0), at(1.8, h1 - 1, m1), at(-1.8, h1 - 1, m1)],
      DARK,
    );
    for (const s of [-1.8, 1.8]) {
      const q = (hh: number, m: number, o: number) => at(s, hh + o, m);
      g.poly([q(h0, m0, -1), q(h1, m1, -1), q(h1, m1, 0), q(h0, m0, 0)], blue);
      glow.poly([q(h0, m0, 0), q(h1, m1, 0), q(h1, m1, 0.4), q(h0, m0, 0.4)], k % 2 ? pink : WHITE);
    }
    if (k === 3 || k === 6) block(g, at, [-0.5, h1 - 26, m1 - 0.5], [0.5, h1 - 1, m1 + 0.5], grey);
  }
}

/** The way of the gondolas: up on one side of the posts, down on the other. */
function rope(plan: SnowPlan) {
  const { lift } = plan;
  const [a, b] = [lift[0], lift[lift.length - 1]];
  const l = Math.hypot(b.x - a.x, b.z - a.z);
  const [ux, uz] = [(b.x - a.x) / l, (b.z - a.z) / l];
  const SIDE = 2.6;
  const at = (i: number, side: number): P => [
    lift[i].x + uz * SIDE * side,
    lift[i].y + lift[i].rope,
    lift[i].z - ux * SIDE * side,
  ];
  return { at, turn: Math.atan2(ux, uz), side: SIDE };
}

/** The lift's posts, stations and ropes. */
function lift(g: Geo, glow: Geo, plan: SnowPlan) {
  const { at, turn, side } = rope(plan);
  const steel = rgbOf(0x6a76a8);
  plan.lift.forEach((p, i) => {
    const q = placed(p.x, p.y, p.z, turn);
    const end = i === 0 || i === plan.lift.length - 1;
    if (end) {
      // a station: a roof on four posts, open to the slope
      for (const x of [-3.9, 3.9])
        for (const z of [-3, 3])
          block(g, q, [x - 0.25, -2, z - 0.25], [x + 0.25, p.rope + 1, z + 0.25], steel);
      block(g, q, [-4.6, p.rope + 1, -4], [4.6, p.rope + 1.6, 4], rgbOf(0xff4057), WHITE);
      block(g, q, [-4.4, p.rope + 1.6, -3.8], [4.4, p.rope + 2.2, 3.8], WHITE);
      block(g, q, [-4.2, -2, -3.6], [4.2, 0.5, 3.6], rgbOf(0x6f7196), SNOW);
      const back = i ? 3.2 : -3.2;
      block(g, q, [-3.6, 0.5, back - 0.2], [3.6, 3.4, back + 0.2], WOOD);
      for (const z of [back - 0.24, back + 0.24])
        glow.poly([q(-2.6, 1.4, z), q(2.6, 1.4, z), q(2.6, 2.6, z), q(-2.6, 2.6, z)], LIGHT);
    } else {
      g.cone(p.x, p.y - 2, p.z, 0.8, 0.45, p.rope + 2.4, 6, steel);
      block(
        g,
        q,
        [-side - 0.5, p.rope + 0.1, -0.35],
        [side + 0.5, p.rope + 0.6, 0.35],
        steel,
        WHITE,
      );
      block(glow, q, [-0.3, p.rope + 0.6, -0.3], [0.3, p.rope + 1.1, 0.3], rgbOf(0xff4057));
    }
  });
  for (const s of [1, -1])
    for (let i = 0; i + 1 < plan.lift.length; i++) {
      const [a, b] = [at(i, s), at(i + 1, s)];
      for (const [x, y] of [
        [0.06, 0],
        [0, 0.06],
      ])
        g.poly(
          [
            [a[0] - x, a[1] - y, a[2]],
            [b[0] - x, b[1] - y, b[2]],
            [b[0] + x, b[1] + y, b[2]],
            [a[0] + x, a[1] + y, a[2]],
          ],
          DARK,
        );
    }
}

/** A gondola that hangs under its rope (its origin is the rope). */
function gondola(tint: number) {
  const g = new Geo(),
    glow = new Geo();
  const at = placed(0, 0, 0, 0);
  const c = rgbOf(tint);
  block(g, at, [-0.09, -1.5, -0.09], [0.09, 0.15, 0.09], DARK);
  block(g, at, [-1.05, -4.1, -1.25], [1.05, -3, 1.25], c);
  block(glow, at, [-1, -3, -1.2], [1, -2, 1.2], rgbOf(0xffe9a8));
  for (const x of [-1, 1])
    for (const z of [-1.2, 0, 1.2]) block(g, at, [x - 0.1, -3, z - 0.1], [x + 0.1, -2, z + 0.1], c);
  block(g, at, [-1.15, -2, -1.35], [1.15, -1.7, 1.35], c, WHITE);
  g.poly(
    [at(-1.05, -4.1, -1.25), at(1.05, -4.1, -1.25), at(1.05, -4.1, 1.25), at(-1.05, -4.1, 1.25)],
    shade(c, 0.6),
  );
  return faceted([{ mesh: g }, { mesh: glow, glow: true }])[0];
}

/** the snow around a camera: one mesh that repeats every so many metres */
const FALL = 24;

/** What moves: the gondolas, a sleigh with its deer in the sky, and the snow. */
function live({ root, mat, t, lean }: Parameters<NonNullable<Land['live']>>[0]): LandLive {
  const plan = snowPlan(t);
  const all = new Container3D();
  root.addChild(all);
  const add = (geometry: ReturnType<typeof gondola>) =>
    all.addChild(new Mesh3D({ geometry, material: mat }));
  let time = 0;

  // the gondolas: along the rope up, and back down on its other side
  const cabins: Mesh3D[] = [];
  const way: P[] = [];
  const long: number[] = [0];
  if (plan) {
    const { at, turn } = rope(plan);
    const n = plan.lift.length;
    for (let i = 0; i < n; i++) way.push(at(i, 1));
    for (let i = n - 1; i >= 0; i--) way.push(at(i, -1));
    way.push(way[0]);
    for (let i = 1; i < way.length; i++)
      long.push(long[i - 1] + Math.hypot(...way[i].map((v, k) => v - way[i - 1][k])));
    const looks = [0xff4057, 0xffd23f, 0x3ee0d0].map(gondola);
    for (let i = 0; i < (lean ? 6 : 12); i++) {
      const m = add(looks[i % 3]);
      rotate(m, 0, turn, 0);
      cabins.push(m);
    }
  }
  const ride = () => {
    const L = long[long.length - 1];
    cabins.forEach((m, k) => {
      const x = (time * 3.2 + (k * L) / cabins.length) % L;
      let i = 1;
      while (long[i] < x) i++;
      const u = (x - long[i - 1]) / (long[i] - long[i - 1] || 1);
      const [a, b] = [way[i - 1], way[i]];
      m.position.set(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u);
    });
  };

  // the sleigh: two deer before it, a round over the valley
  let sleigh: Mesh3D | null = null;
  const mid = { x: (t.box.x0 + t.box.x1) / 2, z: t.box.z1 - 130 };
  if (!lean) {
    const { solid, glow } = mergePlaced([
      { model: sledge, x: 0, z: -2.2, variant: 1, scale: 1.5 },
      { model: deer, x: -0.8, z: 1.6, variant: 2 },
      { model: deer, x: 0.8, z: 1.6, variant: 0 },
      { model: deer, x: 0, z: 4, variant: 2 },
    ]);
    sleigh = add(faceted([{ mesh: solid }, { mesh: glow, glow: true }])[0]);
    sleigh.scale.set(2.2);
  }

  // flakes in a box of FALL metres, eight times: wherever the camera is, it is in their middle
  const flakes = new Geo();
  const rnd = rng(11);
  for (let i = 0; i < (lean ? 60 : 160); i++) {
    const p = [rnd() * FALL, rnd() * FALL, rnd() * FALL];
    const r = 0.05 + rnd() * 0.08;
    const [a, b] = [rnd() * 3, rnd() * 3];
    for (let k = 0; k < 8; k++) {
      const [x, y, z] = p.map((v, j) => v + ((k >> j) & 1) * FALL);
      const [cx, cz] = [Math.cos(a) * r, Math.sin(a) * r];
      flakes.poly(
        [
          [x - cx, y, z - cz],
          [x, y - r, z],
          [x + cx, y, z + cz],
          [x, y + r, z],
        ],
        b < 2 ? WHITE : FROST,
      );
    }
  }
  const fall = add(faceted([{ mesh: flakes, glow: true }])[0]);
  /** no snow under a roof */
  const roofs: P[] = [];
  for (const { s0, s1 } of t.tunnels)
    for (let s = s0 + 2; s < s1 - 4; s += 4) {
      const p = t.frame(s, newFrame());
      roofs.push([p.x, p.y, p.z]);
    }

  ride();
  return {
    tick(dt) {
      time += dt;
      ride();
      if (sleigh) {
        const a = time * 0.14;
        const R = 62;
        sleigh.position.set(
          mid.x + Math.cos(a) * R,
          38 + Math.sin(a * 3) * 4,
          mid.z + Math.sin(a) * R,
        );
        rotate(sleigh, 0, Math.atan2(-Math.sin(a), Math.cos(a)), 0);
      }
    },
    view(x, y, z) {
      fall.visible = !roofs.some(
        (p) => Math.hypot(p[0] - x, p[2] - z) < 7 && Math.abs(p[1] + 4 - y) < 6,
      );
      const near = (v: number, off: number) => {
        const o = ((off % FALL) + FALL) % FALL;
        return Math.floor((v - o) / FALL - 0.5) * FALL + o;
      };
      fall.position.set(
        near(x, time * 0.9 + Math.sin(time * 0.7) * 0.6),
        near(y, -time * 2.1),
        near(z, time * 0.4),
      );
    },
    destroy() {
      all.destroy({ children: true });
    },
  };
}

/** Frostgipfel */
export const snow: Land = {
  hill(y, steep, rnd) {
    // rock where nothing can lie, blue shade on the slopes, whiter towards the summit
    if (steep > 0.65) return rnd < 0.12 ? SHADE : rnd < 0.55 ? ROCK : ROCK2;
    if (steep > 0.4) return rnd < 0.3 ? ROCK : mix(BLUE, SHADE, rnd);
    const flat = mix(rgbOf(0xbfd2f2), WHITE, Math.min(1, Math.max(0, y / 20)));
    // (drifts: some lie in their own shade)
    const drift = rnd < 0.2 ? 0.55 : rnd < 0.45 ? 0.25 : 0;
    return mix(flat, SHADE, Math.min(1, drift + steep * 1.5));
  },
  mud: [0xb8ccee, 0xa6bee6, 0xd0def6],
  curtain: icicles,
  live,
  shapes(c) {
    const { t, g, glow, lean } = c;
    const plan = snowPlan(t);
    if (!plan) return;
    for (const p of plan.peaks) peak(g, c, p);
    for (const cut of t.cuts) cut.secret ? crevasse(g, glow, c, cut) : lake(g, c, cut);
    glacier(g, glow, c);
    skiJump(g, glow, c, plan);
    lift(g, glow, plan);
    yeti(g, glow, c, plan.yeti);
    plan.chalets.forEach((h, i) => {
      const y = Math.max(c.floor(h.x, h.z), c.floor(h.x + 2.5, h.z), c.floor(h.x - 2.5, h.z));
      chalet(g, glow, placed(h.x, y - 0.1, h.z, h.turn, 1.15), i);
    });
    // the wood: thick by the road and down in the valley, thinner up at the summit
    // (most of it close to the road)
    const f = newFrame();
    for (let k = 0; k < (lean ? 60 : 120); k++) {
      const at = t.toWorld(c.rnd() * t.L, (k % 2 ? 1 : -1) * (t.wall + 3 + c.rnd() * 9), 0, f);
      if (c.free(at.x, at.z, t.wall + 2.2))
        fir(g, at.x, c.floor(at.x, at.z), at.z, 0.8 + c.rnd() * 0.7, k);
    }
    c.scatter(lean ? 100 : 200, 2.6, (x, z, k) => {
      const y = c.floor(x, z);
      if (y > 14 && k % 3) return;
      fir(g, x, y, z, 0.9 + c.rnd() * 0.9, k);
    });
  },
};
