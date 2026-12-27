import {
  Container3D,
  Geo,
  Mesh3D,
  rgbOf,
  shade,
  type Container3D as Node,
  type RGB,
} from '/js/common/3d/index.js';
import type { Land, LandCtx, Mouth } from './index.js';
import { faceted } from '../lowpoly.js';
import { islesOf, placeAt, STATION, sunAt, type Isle } from '/shared/games/kart/lands/space.js';
import { CUT, F_GAP, newFrame, type Track } from '/shared/games/kart/track.js';
import { rng } from '/shared/rng.js';

const TAU = Math.PI * 2;
const ROCK = [0x6a5c92, 0x5c4f86, 0x776aa0].map(rgbOf);
const HULL = [0xc8cce8, 0xb4b8dc].map(rgbOf);
const STEEL = rgbOf(0x4a4680),
  DARK = rgbOf(0x2a2454),
  CYAN = rgbOf(0x3ef2ff),
  PINK = rgbOf(0xff4fd8),
  GOLD = rgbOf(0xffd23f);

/** a bright colour of the rainbow, 0 … 1 */
const hue = (h: number): RGB => {
  const c = (o: number) =>
    Math.max(0, Math.min(1, Math.abs(((((h + o) % 1) + 1) % 1) * 6 - 3) - 1));
  return [0.25 + 0.75 * c(0), 0.25 + 0.75 * c(2 / 3), 0.35 + 0.65 * c(1 / 3)];
};

type P = number[];

/** A rock of 20 faces round (x, y, z), `s` metres big, stretched and dented a little. */
function boulder(g: Geo, x: number, y: number, z: number, s: number, c: RGB, rnd: () => number) {
  const q = (1 + Math.sqrt(5)) / 2;
  const at: P[] = [];
  const [sx, sy, sz] = [0.75 + rnd() * 0.5, 0.65 + rnd() * 0.4, 0.75 + rnd() * 0.5];
  for (const [i, j, k] of [
    [0, 1, 2],
    [1, 2, 0],
    [2, 0, 1],
  ])
    for (const [a, b] of [
      [1, q],
      [1, -q],
      [-1, q],
      [-1, -q],
    ]) {
      const v = [0, 0, 0];
      const l = (s * (0.8 + rnd() * 0.35)) / Math.hypot(1, q);
      [v[i], v[j], v[k]] = [0, a * l, b * l];
      at.push([x + v[0] * sx, y + v[1] * sy, z + v[2] * sz]);
    }
  // the faces: every three corners that are neighbours of each other (told by their even shape)
  for (const [k, [a, b, d]] of TWENTY.entries())
    g.poly([at[a], at[b], at[d]], shade(c, 0.72 + 0.4 * ((k * 7) % 5) * 0.2));
}
/** the 20 faces between the 12 corners as `boulder` numbers them */
const TWENTY: [number, number, number][] = (() => {
  const q = (1 + Math.sqrt(5)) / 2;
  const v: P[] = [];
  for (const [i, j, k] of [
    [0, 1, 2],
    [1, 2, 0],
    [2, 0, 1],
  ])
    for (const [a, b] of [
      [1, q],
      [1, -q],
      [-1, q],
      [-1, -q],
    ]) {
      const p = [0, 0, 0];
      [p[i], p[j], p[k]] = [0, a, b];
      v.push(p);
    }
  const near = (a: number, b: number) =>
    Math.abs(Math.hypot(...v[a].map((x, i) => x - v[b][i])) - 2) < 0.01;
  const out: [number, number, number][] = [];
  for (let a = 0; a < 12; a++)
    for (let b = a + 1; b < 12; b++)
      for (let c = b + 1; c < 12; c++)
        if (near(a, b) && near(b, c) && near(a, c)) out.push([a, b, c]);
  return out;
})();

/** A big rock with a flat top; round its edge a line of light. */
function isle(g: Geo, { x, y, z, r, deep }: Isle, rnd: () => number, stretch?: P) {
  const N = 14;
  const wob = Array.from({ length: N }, () => 0.88 + rnd() * 0.2);
  const [ux, uz, k] = stretch ?? [1, 0, 1];
  const ring = (q: number, h: number, wild: number) =>
    wob.map((w, i): P => {
      const a = (-i / N) * TAU;
      const e = r * q * (1 + (w - 1) * wild);
      const [p, o] = [Math.cos(a) * e * k, Math.sin(a) * e];
      return [x + p * ux - o * uz, y + h * (1 + (w - 1) * 2 * wild), z + p * uz + o * ux];
    });
  const rings = [
    ring(1, 0, 0.6),
    ring(1.04, -deep * 0.13, 1),
    ring(0.8, -deep * 0.4, 1.8),
    ring(0.42, -deep * 0.75, 2.4),
  ];
  const mid = ring(0.55, 0.02, 1.4);
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N;
    g.poly([[x, y + 0.02, z], mid[i], mid[j]], shade(ROCK[0], 1.12));
    g.poly([mid[i], rings[0][i], rings[0][j], mid[j]], shade(ROCK[i % 2], 1.05));
    for (let q = 0; q + 1 < rings.length; q++)
      g.poly(
        [rings[q][i], rings[q + 1][i], rings[q + 1][j], rings[q][j]],
        shade(ROCK[(i + q) % 3], [0.95, 0.72, 0.52][q]),
      );
    g.poly([rings[3][i], [x, y - deep, z], rings[3][j]], shade(ROCK[i % 3], 0.42));
  }
}

/** a six-cornered bar from a to b, `r` thick */
function bar(g: Geo, a: P, b: P, r: number, c: RGB, sides = 4) {
  const d = [0, 1, 2].map((i) => b[i] - a[i]);
  const l = Math.hypot(...d);
  const t = d.map((v) => v / l);
  const h = Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  const u = [t[1] * h[2] - t[2] * h[1], t[2] * h[0] - t[0] * h[2], t[0] * h[1] - t[1] * h[0]];
  const ul = Math.hypot(...u);
  const v = [
    (t[1] * u[2] - t[2] * u[1]) / ul,
    (t[2] * u[0] - t[0] * u[2]) / ul,
    (t[0] * u[1] - t[1] * u[0]) / ul,
  ];
  const at = (p: P, i: number) => {
    const w = ((i + 0.5) / sides) * TAU;
    return [0, 1, 2].map(
      (k) => p[k] + ((u[k] / ul) * Math.cos(w) + v[k] * Math.sin(w)) * r * Math.SQRT2,
    );
  };
  for (let i = 0; i < sides; i++)
    g.poly([at(a, i), at(b, i), at(b, i + 1), at(a, i + 1)], shade(c, 0.85 + 0.1 * (i % 3)));
}

/**
 * The road is a slab of light: its flanks and its belly in the colours of the rainbow, seen where it
 * crosses over itself.
 */
function slab({ t, g, glow, lean }: LandCtx) {
  const f = newFrame();
  const run = (from: number, to: number, w: number, step: number) => {
    const at = (s: number, d: number, h: number) => {
      const p = t.toWorld(Math.min(s, to), d, h, f);
      return [p.x, p.y, p.z];
    };
    for (let s = from, i = 0; s < to - 0.5; s += step, i++) {
      if (t.flagsAt(s) & F_GAP) continue;
      const e = Math.min(to, s + step);
      const c = hue(s / 96);
      for (const side of [1, -1]) {
        // (open where a shortcut leaves or joins)
        if (t.across(s, side * w, 'wall') || t.across(e, side * w, 'wall')) continue;
        const q = (at0: number, d0: number, h0: number, d1: number, h1: number) => [
          at(at0, side * d0, h0),
          at(at0, side * d1, h1),
        ];
        const band = (d0: number, h0: number, d1: number, h1: number, col: RGB, m: Geo) => {
          const [a, b] = q(s, d0, h0, d1, h1),
            [a2, b2] = q(e, d0, h0, d1, h1);
          m.poly([a, a2, b2, b], col);
        };
        band(w + 0.15, 0.05, w + 0.15, -0.35, c, glow);
        band(w + 0.15, -0.35, w - 2, -1.1, i % 2 ? STEEL : DARK, g);
        if (!lean) band(0.9, -1.13, 0.35, -1.13, c, glow);
      }
      g.poly(
        [at(s, w - 2, -1.1), at(e, w - 2, -1.1), at(e, 2 - w, -1.1), at(s, 2 - w, -1.1)],
        DARK,
      );
      if (i % 3 === 0)
        glow.poly(
          [
            at(s, w - 2.2, -1.14),
            at(s + 0.7, w - 2.2, -1.14),
            at(s + 0.7, 2.2 - w, -1.14),
            at(s, 2.2 - w, -1.14),
          ],
          shade(c, 0.8),
        );
    }
  };
  run(0, t.L - 0.01, t.wall, 4);
  for (const c of t.cuts) {
    // (its ends lie in the track's own road)
    const s0 = CUT * (c.i + 1);
    run(s0 + 26, s0 + c.len - 26, c.wall, 3);
  }
}

/** The rock over the secret way: a cave that opens into a den full of crystals. */
function cave(t: Track, g: Geo, glow: Geo) {
  const c = t.cuts.find((x) => x.secret)!;
  const rnd = rng(77);
  const f = newFrame();
  // it begins where the shortcut's own barriers do (and the curtain, see world.ts)
  const alone = (m: number) =>
    [1, -1].every((side) => !t.across(CUT * (c.i + 1) + m, side * c.wall, 'wall'));
  let [from, to] = [0, c.len];
  while (!alone(from)) from++;
  while (!alone(to)) to--;
  from += 3.2;
  to -= 3.2;
  const N = 14,
    A = 9;
  const s0 = CUT * (c.i + 1);
  /** 0 at the ends … 1 in the den */
  const wide = (u: number) => Math.sin(Math.max(0, Math.min(1, u)) * Math.PI) ** 1.5;
  const dent = Array.from({ length: (N + 1) * 24 }, () => rnd());
  const inner = (i: number, k: number): P => {
    const u = i / N,
      a = (k / A) * Math.PI;
    const w = 5 + 7.6 * wide(u),
      h = 6 + 5.5 * wide(u);
    const q = 1 + (dent[i * 24 + k] - 0.5) * 0.16;
    const p = t.toWorld(
      s0 + from + (to - from) * u,
      Math.cos(a) * w * q,
      Math.sin(a) ** 0.7 * h * q - 0.45,
      f,
    );
    return [p.x, p.y, p.z];
  };
  const outer = (i: number, k: number): P => {
    const u = i / N,
      a = (k / 12) * TAU;
    const q = 1 + (dent[i * 24 + 11 + k] - 0.5) * 0.3;
    const w = (6.5 + 12 * wide(u)) * q,
      h = Math.sin(a) > 0 ? 8.6 + 10 * wide(u) : 4 + 16 * wide(u);
    const p = t.toWorld(
      s0 + from + (to - from) * u + (i === 0 ? -1 : i === N ? 1 : 0) * 1.5 * dent[k],
      Math.cos(a) * w,
      Math.sin(a) * h * q - 0.6,
      f,
    );
    return [p.x, p.y, p.z];
  };
  const wall = [0x3c2f6e, 0x463880, 0x34285f].map(rgbOf);
  for (let i = 0; i < N; i++) {
    for (let k = 0; k < A; k++)
      g.poly(
        [inner(i, k), inner(i + 1, k), inner(i + 1, k + 1), inner(i, k + 1)],
        wall[(i * 2 + k) % 3],
      );
    // the floor beside the road
    g.poly([inner(i, 0), inner(i + 1, 0), inner(i + 1, A), inner(i, A)], shade(wall[i % 3], 1.2));
    for (let k = 0; k < 12; k++) {
      const k1 = (k + 1) % 12;
      g.poly(
        [outer(i, k), outer(i, k1), outer(i + 1, k1), outer(i + 1, k)],
        shade(ROCK[(i + k * 2) % 3], k < 6 ? 1 : 0.65),
      );
    }
    // veins of light along the walls
    if (i > 0 && i < N - 1)
      for (const k of [2, 7]) {
        const [a, b, d] = [inner(i, k), inner(i + 1, k), inner(i + 1, k + 1)];
        const m = a.map((v, j) => v + (d[j] - v) * 0.16);
        glow.poly([a, b, m], i % 2 ? CYAN : PINK);
      }
  }
  // the ends: rock between the inside and the outside
  for (const i of [0, N])
    for (let k = 0; k < A; k++) {
      const o = (x: number) => Math.min(6, Math.round((x / A) * 6));
      const [a, b] = [inner(i, k), inner(i, k + 1)];
      const [p, q] = [outer(i, o(k)), outer(i, o(k + 1))];
      g.poly(p === q ? [a, b, p] : [a, b, q, p], shade(ROCK[k % 3], 0.9));
    }
  // crystals from the roof
  for (let i = 2; i < N - 1; i++)
    for (const k of [3, 5, 6]) {
      const p = inner(i, k);
      const s = 0.3 + rnd() * 0.45;
      const tip = [p[0] + (rnd() - 0.5), p[1] - 1.4 - rnd() * 1.6, p[2] + (rnd() - 0.5)];
      const c3 = [CYAN, PINK, rgbOf(0xb36bff)][(i + k) % 3];
      const ring = [0, 1, 2, 3].map((j) => [
        p[0] + Math.cos((j / 4) * TAU) * s,
        p[1] + 0.3,
        p[2] + Math.sin((j / 4) * TAU) * s,
      ]);
      for (let j = 0; j < 4; j++)
        glow.poly([ring[j], ring[(j + 1) % 4], tip], shade(c3, 0.7 + j * 0.1));
    }
}

/** The station: a tube round the road with windows, wings of solar cells, a dish on top. */
function station({ t, g, glow }: LandCtx) {
  const f = newFrame();
  const R = 10.8,
    UP = 2.6,
    N = 12;
  const [s0, s1] = [STATION.s - 14, STATION.s + 5];
  const at = (s: number, k: number, r = R): P => {
    const a = ((k + 0.5) / N) * TAU;
    const p = t.toWorld(s, Math.cos(a) * r, UP + Math.sin(a) * r, f);
    return [p.x, p.y, p.z];
  };
  const ring = (a: number, b: number, ra: number, rb: number, c: (k: number) => RGB, m: Geo) => {
    for (let k = 0; k < N; k++)
      m.poly([at(a, k, ra), at(b, k, rb), at(b, k + 1, rb), at(a, k + 1, ra)], c(k));
  };
  const orange = rgbOf(0xff7a3c);
  // the mouth, with a rim of light
  ring(s0 - 1.5, s0, R + 1.4, R, () => orange, g);
  ring(s0 - 1.5, s0 - 1.5, R + 1.4, R + 0.7, () => GOLD, glow);
  ring(s1, s1 + 1.5, R, R + 1.4, () => orange, g);
  ring(s1 + 1.5, s1 + 1.5, R + 1.4, R + 0.7, () => GOLD, glow);
  const P = 5;
  for (let i = 0; i < P; i++) {
    const [a, b] = [s0 + ((s1 - s0) * i) / P, s0 + ((s1 - s0) * (i + 1)) / P];
    // (where the wheel turns: a collar)
    ring(a, b, R, R, (k) => (i === 2 ? STEEL : HULL[(k + i) % 2]), g);
    ring(a, b, R - 0.25, R - 0.25, (k) => ((k + i) % 2 ? STEEL : DARK), g);
    if (i !== 2)
      for (let k = 0; k < N; k += 1) {
        const m = (a + b) / 2;
        const lamp = (r: number, c: RGB) =>
          glow.poly(
            [
              at(m - 0.9, k + 0.3, r),
              at(m + 0.9, k + 0.3, r),
              at(m + 0.9, k + 0.7, r),
              at(m - 0.9, k + 0.7, r),
            ],
            c,
          );
        if (k % 3 !== 1) lamp(R + 0.02, k % 2 ? GOLD : CYAN);
        if (k < 6 && k % 2 === 0) lamp(R - 0.4, i % 2 ? PINK : CYAN);
      }
  }
  // the wings, before the mouth so that they are seen from the way up
  const w = (d: number, h: number, s: number) => {
    const p = t.toWorld(s, d, UP + h, f);
    return [p.x, p.y, p.z];
  };
  const S = s0 + 2;
  const cell = [0x2f5ae0, 0x2448b8].map(rgbOf);
  for (const side of [1, -1]) {
    bar(g, w(side * R, 0, S), w(side * 38, 0, S), 0.35, STEEL);
    for (const up of [1, -1])
      for (let i = 0; i < 4; i++) {
        const d0 = side * (15 + i * 6),
          d1 = side * (15 + i * 6 + 5.4);
        g.poly(
          [w(d0, up * 0.8, S), w(d1, up * 0.8, S), w(d1, up * 7.4, S - 1), w(d0, up * 7.4, S - 1)],
          rgbOf(0xe8e4ff),
        );
        for (const [j, z] of [0.12, -0.12].entries())
          for (let q = 0; q < 3; q++) {
            const [h0, h1] = [1.1 + q * 2.1, 2.9 + q * 2.1];
            const m = side * 0.35;
            const y = (h: number) => S - ((h - 0.8) / 6.6) * 1 + z;
            g.poly(
              [
                w(d0 + m, up * h0, y(h0)),
                w(d1 - m, up * h0, y(h0)),
                w(d1 - m, up * h1, y(h1)),
                w(d0 + m, up * h1, y(h1)),
              ],
              cell[(i + q + j) % 2],
            );
          }
      }
  }
  // the mast with its dish
  const [foot, top] = [w(0, R, s1 - 3), w(0, R + 9, s1 - 3)];
  bar(g, foot, top, 0.3, STEEL);
  glow.poly(
    [w(-0.5, R + 9, s1 - 3), w(0, R + 9.6, s1 - 3), w(0.5, R + 9, s1 - 3), w(0, R + 8.4, s1 - 3)],
    rgbOf(0xff4057),
  );
}

/** The wheel of the station round the x axis: spokes, cabins, windows. */
function wheel(): { solid: Geo; glow: Geo } {
  const g = new Geo(),
    glow = new Geo();
  const { r } = STATION;
  const N = 20,
    T = 6;
  const at = (i: number, k: number, q = 2.4): P => {
    const a = (i / N) * TAU,
      b = (k / T) * TAU;
    const e = r + Math.cos(b) * q;
    return [Math.sin(b) * q * 1.2, Math.cos(a) * e, Math.sin(a) * e];
  };
  const orange = rgbOf(0xff7a3c);
  for (let i = 0; i < N; i++) {
    for (let k = 0; k < T; k++)
      g.poly(
        [at(i, k), at(i, k + 1), at(i + 1, k + 1), at(i + 1, k)],
        shade(i % 5 === 0 ? orange : HULL[i % 2], 0.85 + 0.05 * k),
      );
    if (i % 5)
      for (const [k0, k1] of [
        [1.15, 1.6],
        [4.4, 4.85],
      ])
        glow.poly(
          [at(i + 0.2, k0, 2.5), at(i + 0.2, k1, 2.5), at(i + 0.8, k1, 2.5), at(i + 0.8, k0, 2.5)],
          i % 2 ? GOLD : CYAN,
        );
  }
  for (let i = 0; i < 4; i++) {
    const a = ((i + 0.5) / 4) * TAU;
    const p = (q: number) => [0, Math.cos(a) * q, Math.sin(a) * q];
    bar(g, p(11.2), p(r - 2), 0.7, HULL[1]);
  }
  // the hub that turns on the tube
  for (let i = 0; i < N; i++)
    for (const [x0, x1, r0, r1] of [
      [-1.6, 1.6, 11.9, 11.9],
      [-1.6, -1.6, 10.9, 11.9],
      [1.6, 1.6, 11.9, 10.9],
    ]) {
      const p = (x: number, q: number, j: number) => {
        const a = (j / N) * TAU;
        return [x, Math.cos(a) * q, Math.sin(a) * q];
      };
      g.poly(
        [p(x0, r0, i), p(x1, r1, i), p(x1, r1, i + 1), p(x0, r0, i + 1)],
        i % 2 ? orange : STEEL,
      );
    }
  return { solid: g, glow };
}

/** The rift under the jump: a whirl of light, flat round the y axis, that sinks to its middle. */
function rift(): Geo {
  const g = new Geo();
  const N = 24,
    M = 6;
  const ramp = [0x3a1f78, 0x7a2f9c, 0xc84a9a, 0xff8a7a, 0xffe0b0, 0xffffff].map(rgbOf);
  const at = (i: number, k: number): P => {
    const q = 1 - k / M;
    const a = (i / N) * TAU + (1 - q) * 2.6;
    return [Math.cos(a) * q, -((1 - q) ** 2) * 0.5, Math.sin(a) * q];
  };
  for (let k = 0; k < M; k++)
    for (let i = 0; i < N; i++) {
      const arm = (i % 6) / 6;
      if (k < 2 && arm > (k ? 0.7 : 0.45)) continue;
      const pts = [at(i, k), at(i + 1, k), at(i + 1, k + 1)];
      if (k + 1 < M) pts.push(at(i, k + 1));
      g.poly(pts, shade(ramp[k], 1.15 - arm * 0.5));
    }
  return g;
}

/** Sternenstraße: rocks and light, and nothing under them. */
export const space: Land = {
  shapes(c) {
    const { t, g, glow, rnd, lean, free } = c;
    slab(c);
    station(c);
    cave(t, g, glow);
    for (const i of Object.values(islesOf(t))) isle(g, i, rnd);
    // the two rocks the jump goes from and to
    const jump = t.cuts.find((x) => x.gap[1])!;
    for (const m of [jump.gap[0] - 15, jump.gap[1] + 15]) {
      const s = CUT * (jump.i + 1) + m;
      const p = placeAt(t, s, 0, -1.25);
      const f = t.frame(s, newFrame());
      isle(g, { ...p, r: 11.5, deep: 17 }, rnd, [f.tx, f.tz, 1.25]);
    }
    // the belt: rocks at every height, small ones near the road, big ones further off
    const b = t.box;
    const M = 95;
    const sun = sunAt(t);
    const n = lean ? 90 : 210;
    for (let k = 0, done = 0; k < n * 4 && done < n; k++) {
      const [x, z] = [
        b.x0 - M + rnd() * (b.x1 - b.x0 + 2 * M),
        b.z0 - M + rnd() * (b.z1 - b.z0 + 2 * M),
      ];
      const s = 0.6 + rnd() ** 3 * 6;
      const y = -30 + rnd() * 52;
      if (!free(x, z, t.wall + s * 1.3 + 1)) continue;
      if (Math.hypot(x - sun.x, y - sun.y, z - sun.z) < 24) continue;
      done++;
      boulder(g, x, y, z, s, ROCK[done % 3], rnd);
    }
    // stars that are near enough to drive past
    for (let k = 0; k < (lean ? 60 : 160); k++) {
      const [x, z] = [
        b.x0 - 60 + rnd() * (b.x1 - b.x0 + 120),
        b.z0 - 60 + rnd() * (b.z1 - b.z0 + 120),
      ];
      const y = -34 + rnd() * 22;
      const s = 0.25 + rnd() * 0.35;
      const c2 = [rgbOf(0xffffff), CYAN, GOLD, PINK][k % 4];
      for (const [dx, dz] of [
        [1, 0],
        [0, 1],
      ])
        glow.poly(
          [
            [x - dx * s, y, z - dz * s],
            [x, y - s * 1.6, z],
            [x + dx * s, y, z + dz * s],
            [x, y + s * 1.6, z],
          ],
          c2,
        );
    }
  },

  /**
   * The rock seems to go on over the mouth of the cave, but it is a picture of light: lines of it
   * flicker. From inside a whirl shows the way out.
   */
  curtain({ g, glow, at, rnd }: Mouth) {
    const N = 10;
    const edge = Array.from({ length: N + 1 }, (_, i) => {
      const a = (i / N) * Math.PI;
      return [Math.cos(a) * 5.9, Math.sin(a) ** 0.7 * 7 - 0.4];
    });
    const [d0, h0] = [0.7, 3.2];
    const inner = edge.map(([d, h]) => [
      d0 + (d - d0) * (0.4 + rnd() * 0.25),
      h0 + (h - h0) * (0.4 + rnd() * 0.25),
      -0.6 - rnd() * 0.7,
    ]);
    const mid = at(-1.2, d0, h0);
    // (round once: the last piece is the foot of it)
    for (let i = 0; i <= N; i++) {
      const j = (i + 1) % (N + 1);
      const [a, b] = [edge[i], edge[j]],
        [p, q] = [inner[i], inner[j]];
      const [P1, Q1] = [at(p[2], p[0], p[1]), at(q[2], q[0], q[1])];
      g.poly([at(0, a[0], a[1]), at(0, b[0], b[1]), Q1, P1], shade(ROCK[i % 3], 0.86));
      g.poly([P1, Q1, mid], shade(ROCK[(i + 1) % 3], 0.95));
    }
    for (let i = 0; i < 6; i++) {
      const h = 0.7 + i * 0.85 + rnd() * 0.4,
        w = 1 + rnd() * 2.2,
        d = (rnd() - 0.5) * 3;
      glow.poly(
        [
          at(-1.35, d - w, h),
          at(-1.35, d + w, h),
          at(-1.35, d + w, h + 0.1),
          at(-1.35, d - w, h + 0.1),
        ],
        i % 3 ? CYAN : PINK,
      );
    }
    for (let k = 0; k < 5; k++) {
      const M = 14,
        r = 0.4 + k * 0.85;
      for (let i = 0; i < M - 3; i++) {
        const p = (j: number, q: number) => {
          const a = (j / M) * TAU + k * 1.9;
          return at(0.4, Math.cos(a) * q, 3 + Math.sin(a) * q * 0.8);
        };
        glow.poly([p(i, r), p(i + 1, r), p(i + 1, r + 0.22), p(i, r + 0.22)], hue(0.5 + k * 0.09));
      }
    }
  },

  live({ root, mat, t }) {
    const add = (parent: Node, solid: Geo | null, glow: Geo) => {
      const shapes = [...(solid ? [{ mesh: solid }] : []), { mesh: glow, glow: true }];
      for (const geometry of faceted(shapes))
        parent.addChild(new Mesh3D({ geometry, material: mat }));
    };
    const f = newFrame();
    const hub = new Container3D();
    const w = t.toWorld(STATION.wheel, 0, 2.6, f);
    hub.position.set(w.x, w.y, w.z);
    hub.rotation.y = Math.atan2(-f.tz, f.tx);
    const turning = new Container3D();
    const { solid, glow } = wheel();
    add(turning, solid, glow);
    hub.addChild(turning);
    const whirl = new Container3D();
    const jump = t.cuts.find((x) => x.gap[1])!;
    const j = placeAt(t, CUT * (jump.i + 1) + (jump.gap[0] + jump.gap[1]) / 2, 0, -17);
    whirl.position.set(j.x, j.y, j.z);
    whirl.scale.set(19);
    add(whirl, null, rift());
    root.addChild(hub, whirl);
    return {
      tick(dt) {
        turning.rotation.x += dt * 0.22;
        whirl.rotation.y += dt * 0.5;
      },
    };
  },
};
