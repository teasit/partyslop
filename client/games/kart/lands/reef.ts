/**
 * Vollgas – Korallenriff: the sea as a sheet with holes where the glass tunnel goes through it, the
 * piers, the rock of the lighthouse, and the sea floor: corals, kelp, the pillars of a temple and the
 * galleon that lies over the secret shortcut. Whoever has the camera under water sees blue haze,
 * the bright surface from below and shafts of light; fish, bubbles and a whale move by themselves.
 */
import {
  asWritten,
  Container3D,
  FlatMaterial,
  Geo,
  Mesh3D,
  rgbOf,
  rotate,
  shade,
  shaderBit,
  type RGB,
  type View3D,
} from '/js/common/3d/index.js';
import { rng } from '/shared/rng.js';
import { reefPlan, SEA } from '/shared/games/kart/lands/reef.js';
import { CELL, terrainOf } from '/shared/games/kart/terrain.js';
import { CUT, DS, F_GAP, F_PIER, newFrame, type Track } from '/shared/games/kart/track.js';
import { faceted } from '../lowpoly.js';
import { palm, parasol } from '../plants.js';
import { TUNNEL_H } from '../tunnels.js';
import type { Land, LandCtx, LandLive, Mouth } from './index.js';

type P = number[];
const TAU = Math.PI * 2;
const mix = (a: RGB, b: RGB, k: number): RGB => [
  a[0] + (b[0] - a[0]) * k,
  a[1] + (b[1] - a[1]) * k,
  a[2] + (b[2] - a[2]) * k,
];

const SAND = rgbOf(0xf2dba4),
  WET = rgbOf(0xcfae72),
  BED = [rgbOf(0xcdbc84), rgbOf(0xc2b07a), rgbOf(0xd8c890)],
  WOOD = [rgbOf(0x9a6a3c), rgbOf(0x8a5c32), rgbOf(0xa87846)],
  HULL = [rgbOf(0x6b4a30), rgbOf(0x7a5638), rgbOf(0x5c3e28), rgbOf(0x85603e)],
  DARK = rgbOf(0x3e2a1e),
  GOLD = rgbOf(0xffcf3a),
  KELP = [rgbOf(0x3f8a3a), rgbOf(0x5aa53c), rgbOf(0x2f7048)],
  ROCK = [rgbOf(0x7a8490), rgbOf(0x6a7482), rgbOf(0x8a929a)],
  MARBLE = rgbOf(0xe4e0d0),
  CORAL = [0xff5a7a, 0xff8a3a, 0xffd23f, 0xb45cff, 0xff4f9a, 0x3ee0c0, 0xff6a5a].map((c) =>
    rgbOf(c),
  );

// ------------------------------------------------------------------ shapes

/** a bar from a to b with `n` sides, thinner (or pointed) at its end */
function bar(g: Geo, a: P, b: P, r: number, r1: number, c: RGB, n = 4) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const l = Math.hypot(d[0], d[1], d[2]) || 1;
  const w = d.map((x) => x / l);
  // two directions across it
  const e = Math.abs(w[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  let u = [w[1] * e[2] - w[2] * e[1], w[2] * e[0] - w[0] * e[2], w[0] * e[1] - w[1] * e[0]];
  const k = Math.hypot(u[0], u[1], u[2]);
  u = u.map((x) => x / k);
  const v = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]];
  const on = (p: P, q: number, i: number) => {
    const t = ((i + 0.5) / n) * TAU;
    const [x, y] = [Math.cos(t) * q, Math.sin(t) * q];
    return [0, 1, 2].map((j) => p[j] + u[j] * x + v[j] * y);
  };
  for (let i = 0; i < n; i++) {
    const col = shade(c, 0.82 + 0.09 * (i % 3));
    if (r1 > 0.01) g.poly([on(a, r, i), on(a, r, i + 1), on(b, r1, i + 1), on(b, r1, i)], col);
    else g.poly([on(a, r, i), on(a, r, i + 1), b], col);
  }
}

/** a round lump: a rock, a brain coral, a heap of gold */
function lump(g: Geo, x: number, y: number, z: number, r: number, h: number, c: RGB, n = 6) {
  g.cone(x, y - 0.2, z, r, r * 0.78, h * 0.6 + 0.2, n, c, x);
  g.cone(x, y + h * 0.6, z, r * 0.78, 0, h * 0.4, n, shade(c, 1.12), x);
}

/** One coral, `s` metres high or so: a bush, a fan, a brain, pipes, a table, an anemone. */
function coral(g: Geo, x: number, y: number, z: number, s: number, rnd: () => number, kind = -1) {
  const c = CORAL[Math.floor(rnd() * CORAL.length)];
  const turn = rnd() * TAU;
  const out = (a: number, q: number, h: number): P => [
    x + Math.cos(a) * q * s,
    y + h * s,
    z + Math.sin(a) * q * s,
  ];
  const k = kind < 0 ? Math.floor(rnd() * 6) : kind;
  if (k === 0) {
    for (let i = 0; i < 3; i++) {
      const a = turn + (i / 3) * TAU;
      const knee = out(a, 0.3 + rnd() * 0.15, 0.45);
      bar(g, out(a, 0.05, -0.1), knee, 0.13 * s, 0.1 * s, c, 3);
      for (const w of [-0.6, 0.6]) {
        const tip = out(a + w, 0.45 + rnd() * 0.25, 0.9 + rnd() * 0.3);
        bar(g, knee, tip, 0.1 * s, 0, shade(c, 1.15), 3);
      }
    }
  } else if (k === 1) {
    for (const [w, m] of [
      [0, 1],
      [0.9, 0.72],
    ]) {
      const [cx, cz] = [Math.cos(turn + w), Math.sin(turn + w)];
      const at = (u: number, h: number) => [x + cx * u * s * m, y + h * s * m, z + cz * u * s * m];
      g.poly([at(-0.08, -0.1), at(-0.75, 0.65), at(-0.55, 1.1), at(0, 0.35)], shade(c, 0.9));
      g.poly([at(0, 0.35), at(-0.55, 1.1), at(0, 1.3), at(0.5, 1.12)], c);
      g.poly([at(0.08, -0.1), at(0, 0.35), at(0.5, 1.12), at(0.78, 0.7)], shade(c, 1.12));
    }
  } else if (k === 2) lump(g, x, y, z, 0.62 * s, 0.7 * s, c, 7);
  else if (k === 3) {
    for (let i = 0; i < 4; i++) {
      const h = (0.5 + rnd() * 0.75) * s,
        a = turn + i * 1.5;
      const [px, , pz] = out(a, i ? 0.32 : 0, 0);
      g.cone(px, y - 0.1, pz, 0.13 * s, 0.19 * s, h, 4, c, i);
      const rim = (q: number) => [
        px + Math.cos(i - q * 1.5708) * 0.17 * s,
        y + h - 0.12,
        pz + Math.sin(i - q * 1.5708) * 0.17 * s,
      ];
      g.poly([rim(0), rim(1), rim(2), rim(3)], shade(c, 0.35));
    }
  } else if (k === 4) {
    for (const [h, r] of [
      [0.55, 0.85],
      [0.95, 0.55],
    ]) {
      g.cone(x, y + (h - 0.5) * s, z, 0.14 * s, 0.24 * s, 0.5 * s, 3, shade(c, 0.7), turn);
      const ring = Array.from({ length: 7 }, (_, i) => out(turn - (i / 7) * TAU, r, h));
      const low = Array.from({ length: 7 }, (_, i) => out(turn - (i / 7) * TAU, r * 0.8, h - 0.1));
      g.poly(ring, c);
      g.poly(low, shade(c, 0.7));
    }
  } else {
    lump(g, x, y, z, 0.32 * s, 0.35 * s, shade(c, 0.7), 5);
    for (let i = 0; i < 7; i++) {
      const a = turn + i * 2.4,
        q = 0.12 + (i % 3) * 0.16;
      bar(g, out(a, q, 0.2), out(a, q * 2, 0.95 - (i % 3) * 0.14), 0.11 * s, 0, c, 3);
    }
  }
}

function starfish(g: Geo, x: number, y: number, z: number, s: number, c: RGB, turn: number) {
  for (let i = 0; i < 5; i++) {
    const p = (a: number, q: number) => [
      x + Math.cos(a) * q * s,
      y + 0.06,
      z + Math.sin(a) * q * s,
    ];
    const a = turn + (i / 5) * TAU;
    const top = [x, y + 0.06 + 0.28 * s, z];
    g.poly([top, p(a - 0.63, 0.36), p(a, 1)], shade(c, 1.1));
    g.poly([top, p(a, 1), p(a + 0.63, 0.36)], shade(c, 0.85));
  }
}

/** Strips of kelp; `uv` of every point: its own number, how far it swings (the `sway` shader). */
function kelp(g: Geo, x: number, y: number, z: number, h: number, rnd: () => number, n = 3) {
  for (let j = 0; j < n; j++) {
    const a = rnd() * TAU,
      own = rnd() * TAU,
      tall = h * (0.65 + rnd() * 0.45);
    const [bx, bz] = [
      x + Math.cos(a) * 0.5 * Math.min(j, 1),
      z + Math.sin(a) * 0.5 * Math.min(j, 1),
    ];
    const c = KELP[Math.floor(rnd() * 3)];
    const N = 4;
    const edge = (k: number, side: number) => {
      const u = k / N,
        w = k === N ? 0.04 : 0.34 * (1 - u * 0.4);
      const curl = Math.sin(u * 5 + own) * 0.35 * u;
      return [
        bx + Math.cos(a) * curl - Math.sin(a) * w * side,
        y + tall * u,
        bz + Math.sin(a) * curl + Math.cos(a) * w * side,
      ];
    };
    for (let k = 0; k < N; k++) {
      const v = g.count;
      g.poly([edge(k, -1), edge(k, 1), edge(k + 1, 1), edge(k + 1, -1)], shade(c, 0.7 + k * 0.1));
      for (let i = 0; i < 4; i++) {
        g.uv[(v + i) * 2] = own;
        g.uv[(v + i) * 2 + 1] = (((i < 2 ? k : k + 1) / N) ** 2 * h) / 9;
      }
    }
  }
}

// ------------------------------------------------------------------ the piers

/** Posts, beams and ropes along a road on posts; its legs end where another road runs below. */
function pier(
  { t, g, glow, floor }: LandCtx,
  at: (m: number, d: number, h: number) => P,
  wall: number,
  len: number,
  on: (m: number) => boolean,
) {
  const STEP = 9.5;
  const road = (x: number, z: number, y: number) => {
    for (let i = 0; i < t.n; i += 2)
      if (t.py[i] < y - 3 && Math.hypot(t.px[i] - x, t.pz[i] - z) < t.wall + 2) return true;
    return false;
  };
  let old: { m: number; tops: P[] } | null = null;
  for (let m = 0, k = 0; m <= len; m += STEP, k++) {
    if (!on(m)) {
      old = null;
      continue;
    }
    const tops: P[] = [];
    for (const side of [1, -1]) {
      const d = side * (wall + 0.35);
      const top = at(m, d, 1.7),
        foot = at(m, d, 0);
      const ground = floor(foot[0], foot[2]) - 0.3;
      const y = road(foot[0], foot[2], foot[1]) ? foot[1] - 1.2 : ground;
      bar(g, [top[0], y, top[2]], top, 0.26, 0.22, WOOD[k % 3]);
      g.cone(top[0], top[1], top[2], 0.34, 0, 0.22, 4, MARBLE, 0.8);
      tops.push(at(m, d, 1.45));
      if (k % 4 === 0) {
        const [x, h, z] = top;
        glow.box(x - 0.2, h + 0.2, z - 0.2, x + 0.2, h + 0.62, z + 0.2, rgbOf(0xffe08a));
        g.cone(x, h + 0.6, z, 0.4, 0, 0.3, 4, DARK);
      }
    }
    bar(g, at(m, wall + 0.6, -0.55), at(m, -wall - 0.6, -0.55), 0.24, 0.24, WOOD[(k + 1) % 3]);
    if (old) {
      const from = old;
      for (const [i, side] of [1, -1].entries()) {
        // the rope hangs through, and a board along the edge of the road
        const [a, b] = [from.tops[i], tops[i]];
        const low = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 0.4, (a[2] + b[2]) / 2];
        const rope = (p: P, q: P) =>
          g.poly([p, q, [q[0], q[1] + 0.11, q[2]], [p[0], p[1] + 0.11, p[2]]], rgbOf(0xe8d2a0));
        rope(a, low);
        rope(low, b);
        const d = side * (wall + 0.05);
        const M = 2;
        for (let x = from.m; x < m; x += STEP / M) {
          const e = x + STEP / M;
          g.poly([at(x, d, 0.02), at(e, d, 0.02), at(e, d, -0.6), at(x, d, -0.6)], WOOD[k % 3]);
        }
        // planks beside the barrier
        g.poly(
          [
            at(from.m, d, -0.02),
            at(m, d, -0.02),
            at(m, d + side * 0.9, -0.1),
            at(from.m, d + side * 0.9, -0.1),
          ],
          WOOD[(k + 2) % 3],
        );
      }
    }
    old = { m, tops };
  }
}

// ------------------------------------------------------------------ the galleon

/** Its own axes: `u` metres along it (+: the stern), `v` to the left, `h` up. */
type Hull = (u: number, v: number, h: number) => P;

/** Planks and ribs from u0 to u1; `half`: how wide it is there, `high`: up to the deck. */
function planks(
  g: Geo,
  on: Hull,
  [u0, u1]: [number, number],
  half: (u: number) => number,
  high: (u: number) => number,
  rnd: () => number,
  hole: (u: number) => number,
) {
  /** the side of the hull: how far out at k (0 the keel … 5 the rail) */
  const SIDE = [
    [0.8, -0.03],
    [0.93, 0.2],
    [1, 0.42],
    [0.99, 0.64],
    [0.93, 0.84],
    [0.9, 1],
  ];
  const at = (u: number, side: number, k: number, out = 0) =>
    on(u, side * (half(u) * SIDE[k][0] + out), high(u) * SIDE[k][1]);
  const N = Math.round((u1 - u0) / 3);
  for (let i = 0; i <= N; i++) {
    const a = u0 + ((u1 - u0) * i) / N,
      b = u0 + ((u1 - u0) * (i + 1)) / N;
    for (const side of [1, -1]) {
      for (let k = 0; k < 5; k++) {
        // the ribs show where planks are missing
        g.poly(
          [at(a, side, k), at(a, side, k + 1), at(a, side, k + 1, -0.4), at(a, side, k, -0.4)],
          DARK,
        );
        if (i === N || rnd() < hole((a + b) / 2) * (k ? 1 : 0.3)) continue;
        const c =
          k === 4 ? rgbOf(0xb03a32) : k === 3 ? rgbOf(0xc89a4a) : HULL[Math.floor(rnd() * 4)];
        // every plank ends a little further or earlier
        const e = b + (hole(b) > 0.3 ? rnd() * 1.2 : 0.05);
        const mid = 0.5;
        const h = (u: number, q: number) => {
          const [x, y] = [at(u, side, k), at(u, side, k + 1)];
          return x.map((p, j) => p + (y[j] - p) * q);
        };
        g.poly([h(a, 0), h(b, 0), h(b, mid), h(a, mid)], c);
        g.poly([h(a, mid), h(e, mid), h(e, 1), h(a, 1)], shade(c, 0.86));
      }
      if (i < N) bar(g, at(a, side, 5), at(b, side, 5), 0.24, 0.24, rgbOf(0xc89a4a));
    }
  }
}

function galleon({ t, g, glow, rnd }: LandCtx) {
  const { wreck: w } = reefPlan(t);
  const on: Hull = (u, v, h) => [w.x + w.dx * u + w.dz * v, w.y + h, w.z + w.dz * u - w.dx * v];
  const L = 21;
  const half = (u: number) => 7.5 - Math.max(0, u - 12) * 0.04;
  // the stern is a castle, the front is broken off
  const high = (u: number) =>
    7 + Math.max(0, u - 9) ** 1.4 * 0.13 + (u < -14 ? (u + 14) * 0.12 : 0);
  planks(g, on, [-L, L], half, high, rnd, (u) => (u < -16 ? 0.55 : u < -9 ? 0.25 : 0.1));
  // the deck: beams, and what is left of its boards
  for (let u = -18; u <= L; u += 3) {
    const h = Math.min(6.7, high(u) - 0.3);
    bar(g, on(u, 6.6, h), on(u, -6.6, h), 0.2, 0.2, DARK);
    if (u >= L) continue;
    for (let v = -6.4; v < 6.3; v += 1.6)
      if (rnd() < (u > 9 ? 0.85 : Math.abs(v + 0.8) > 4 ? 0.75 : 0.2))
        g.poly(
          [
            on(u, v, h + 0.2),
            on(u + 3, v, h + 0.2),
            on(u + 3, v + 1.5, h + 0.2),
            on(u, v + 1.5, h + 0.2),
          ],
          HULL[Math.floor(rnd() * 4)],
        );
  }
  // the stern: windows that still shine over a big hole
  const top = high(L);
  const pane = (v0: number, v1: number, h0: number, h1: number, c: RGB, to = g, out = 0) =>
    to.poly(
      [on(L + out, v0, h0), on(L + out, v1, h0), on(L + out, v1, h1), on(L + out, v0, h1)],
      c,
    );
  pane(-6.3, 6.3, 6.6, top + 0.8, HULL[0]);
  for (const s of [1, -1]) {
    g.poly(
      [on(L, s * 7, 6.6), on(L, s * 4.9, 6.6), on(L, s * 5.7, 3.4), on(L, s * 7.2, 3)],
      HULL[2],
    );
    g.poly([on(L, s * 7.2, 3), on(L, s * 5.7, 3.4), on(L, s * 5.9, 0), on(L, s * 6.2, 0)], HULL[1]);
  }
  for (let k = -2; k <= 2; k++)
    for (const out of [0.08, -0.08]) {
      pane(k * 2.3 - 0.85, k * 2.3 + 0.85, 7.5, 9.6, GOLD, g, out);
      pane(k * 2.3 - 0.65, k * 2.3 + 0.65, 7.7, 9.4, rgbOf(0xffe9a0), glow, out * 1.8);
    }
  bar(g, on(L, 6.6, 7), on(L, -6.6, 7), 0.26, 0.26, GOLD);
  bar(g, on(L, 6.4, top + 0.8), on(L, -6.4, top + 0.8), 0.3, 0.3, GOLD);
  // the masts: they reach out of the water
  for (const [u, h, tilt] of [
    [-9, SEA - w.y + 5.5, 2.2],
    [7, SEA - w.y + 9, 3],
  ]) {
    const p = (q: number, v = 0) => on(u - 1.5 * q, tilt * q + v, 6.4 + (h - 6.4) * q);
    bar(g, p(0), p(1), 0.5, 0.24, HULL[1], 6);
    for (const [q, r] of [
      [0.42, 5.4],
      [0.76, 3.8],
    ]) {
      bar(g, p(q, r), p(q + 0.02, -r), 0.2, 0.2, HULL[3]);
      // a torn sail
      const cloth = rgbOf(0xd9d0b8);
      for (let v = -r; v < r - 0.5; v += r / 3) {
        const l = 1.2 + rnd() * 2.6;
        const [a, b] = [p(q, v), p(q, v + r / 3 - 0.12)];
        g.poly(
          [
            a,
            b,
            [b[0], b[1] - l, b[2]],
            [(a[0] + b[0]) / 2, a[1] - l * 1.25, (a[2] + b[2]) / 2],
            [a[0], a[1] - l * 0.8, a[2]],
          ],
          shade(cloth, 0.85 + rnd() * 0.15),
        );
      }
    }
    const nest = p(0.9);
    g.cone(nest[0], nest[1], nest[2], 0.8, 1.15, 0.9, 7, HULL[3]);
  }
  // the pirate's flag over the waves
  {
    const [x, y, z] = on(7 - 1.5, 3, SEA - w.y + 9);
    const q = (a: number, b: number, o = 0) => [x + a, y + b, z + o + Math.sin(a * 1.6) * 0.25];
    for (let a = 0; a < 3; a++)
      g.poly([q(a, 0), q(a + 1, 0), q(a + 1, -1.8), q(a, -1.8)], rgbOf(0x221a28));
    for (const o of [0.06, -0.06]) {
      g.poly([q(1.1, -0.4, o), q(1.9, -0.4, o), q(1.9, -1, o), q(1.1, -1, o)], MARBLE);
      g.poly([q(1.3, -1, o), q(1.7, -1, o), q(1.7, -1.4, o), q(1.3, -1.4, o)], MARBLE);
    }
  }
  // gold along both sides of the hold, chests, and what grows on the planks
  for (let u = -15; u < 19; u += 3.4)
    for (const s of [1, -1]) {
      const [x, y, z] = on(u + rnd(), s * 5.3, 0);
      lump(glow, x, y - 0.4, z, 0.75, 0.8 + rnd() * 0.7, shade(GOLD, 0.9 + rnd() * 0.15), 5);
    }
  for (const [u, s] of [
    [-6, 1],
    [3, -1],
    [12, 1],
  ]) {
    const e = on(u, s * 5.4, 0.7);
    bar(g, on(u - 0.8, s * 5.4, 0.8), on(u + 0.8, s * 5.4, 0.8), 0.6, 0.6, rgbOf(0xa8642c), 6);
    glow.box(e[0] - 0.3, e[1] + 0.4, e[2] - 0.3, e[0] + 0.3, e[1] + 0.9, e[2] + 0.3, GOLD);
  }
  for (let k = 0; k < 12; k++) {
    const u = -17 + rnd() * 36,
      s = rnd() < 0.5 ? 1 : -1;
    const [x, y, z] = on(u, s * 8.6, -0.3);
    coral(g, x, y, z, 1.3 + rnd() * 1.4, rnd);
  }
}

/** The bow, broken off and turned over, with the gold that fell out of it. */
function brokenBow({ t, g, glow, floor }: LandCtx) {
  const { bow, wreck } = reefPlan(t);
  const rnd = rng(21);
  const a = Math.atan2(wreck.dz, wreck.dx) + 0.7;
  const y = floor(bow.x, bow.z);
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const [cr, sr] = [Math.cos(0.5), Math.sin(0.5)];
  // (it leans on its side, the point up)
  const on: Hull = (u, v, h) => {
    const [v1, h1] = [v * cr - h * sr, v * sr + h * cr];
    return [bow.x + c * u + s * v1, y + h1 + 1.2 - u * 0.28, bow.z + s * u - c * v1];
  };
  const half = (u: number) => 5.2 * Math.max(0.05, 1 - (Math.max(0, 4 - u) / 14) ** 2.2);
  planks(
    g,
    on,
    [-9, 5],
    half,
    (u) => 5.6 + (4 - u) * 0.12,
    rnd,
    (u) => (u > 2 ? 0.5 : 0.08),
  );
  bar(g, on(-8, 0, 6.4), on(-13, 0, 8.4), 0.4, 0.18, HULL[3], 5);
  // the hoard
  for (const [u, v, r, h] of [
    [9, 0, 2.6, 2.4],
    [11.5, 2.4, 1.7, 1.2],
    [7.4, -3.2, 1.6, 1.4],
  ]) {
    const [x, z] = [bow.x + c * u * 0.8 + s * v, bow.z + s * u * 0.8 - c * v];
    lump(glow, x, y, z, r, h, GOLD, 7);
    lump(glow, x + 0.5, y + h * 0.5, z + 0.3, r * 0.5, h * 0.7, rgbOf(0xffe27a), 5);
  }
}

// ------------------------------------------------------------------ the sea floor

/** An arch of coral over the open end of the glass. */
function gate({ t, g, rnd }: LandCtx, s: number, k: number) {
  const f = newFrame();
  const c = CORAL[[0, 3, 1, 4][k % 4]];
  const N = 9;
  const at = (i: number) => {
    const a = (i / N) * Math.PI;
    const p = t.toWorld(
      s + Math.sin(i * 2.3 + k) * 0.7,
      Math.cos(a) * (t.wall + 2.6),
      Math.sin(a) ** 0.75 * (TUNNEL_H + 1.2) - 0.5,
      f,
    );
    return [p.x, p.y, p.z];
  };
  const thick = (i: number) => 1.5 - 0.75 * Math.sin((i / N) * Math.PI) + 0.15 * (i % 2);
  for (let i = 0; i < N; i++)
    bar(g, at(i), at(i + 1), thick(i), thick(i + 1), shade(c, 0.8 + 0.1 * (i % 3)), 6);
  for (let i = 1; i < N; i++) {
    const [x, y, z] = at(i);
    const a = (i / N) * Math.PI;
    const lift = Math.sin(a) * 0.7;
    const side = Math.cos(a) * 0.9;
    const q = [x + f.bx * side, y + lift, z + f.bz * side];
    coral(g, q[0], q[1], q[2], 0.9 + rnd() * 0.7, rnd, [0, 5, 3, 1][i % 4]);
  }
  for (const d of [t.wall + 4.4, -t.wall - 4.4]) {
    const p = t.toWorld(s, d, -0.4, f);
    if (roadNear(t, p.x, p.z, 6)) continue;
    coral(g, p.x, p.y, p.z, 2.6, rnd, 4);
  }
}

/** Is a shortcut's road within `r` metres? */
function roadNear(t: Track, x: number, z: number, r: number) {
  for (const c of t.cuts)
    for (let i = c.base; i < c.base + c.n; i += 4)
      if (Math.hypot(t.px[i] - x, t.pz[i] - z) < r) return true;
  return false;
}

/** the pieces of the lap that lie on the sea floor: [from, to] */
function deepRoad(t: Track): [number, number] {
  let from = -1,
    to = 0;
  for (let i = 0; i < t.n; i++)
    if (t.py[i] < SEA - 6) {
      if (from < 0) from = i;
      to = i;
    }
  return [from * DS, to * DS];
}

function seaFloor(c: LandCtx) {
  const { t, g, rnd, lean, free, floor } = c;
  const f = newFrame();
  const plan = reefPlan(t);
  const [s0, s1] = deepRoad(t);
  // the coral garden beside the road: groups of one to four, the tall ones further out
  const STEP = lean ? 8 : 5;
  for (let s = s0 - 6; s < s1 + 6; s += STEP)
    for (const side of [1, -1]) {
      const out = 1.6 + rnd() ** 1.5 * 9;
      const p = t.toWorld(s, side * (t.wall + out), 0, f);
      const y = floor(p.x, p.z);
      if (y > SEA - 4 || !free(p.x, p.z, t.wall + Math.min(out, 3) - 0.4)) continue;
      const k = rnd();
      const size = (0.9 + out * 0.22) * (0.8 + rnd() * 0.6);
      if (k < 0.14) {
        const r = 0.8 + out * 0.16;
        lump(g, p.x, y, p.z, r, r * 1.1, ROCK[Math.floor(rnd() * 3)]);
        coral(g, p.x, y + r, p.z, size * 0.7, rnd);
      } else if (k < 0.24)
        starfish(g, p.x, y, p.z, 0.8 + rnd() * 0.5, CORAL[Math.floor(rnd() * 7)], rnd() * 6);
      else coral(g, p.x, y - 0.1, p.z, size, rnd);
    }
  // further out: rocks with corals on them, as blue shapes in the haze
  for (let k = 0; k < (lean ? 16 : 34); k++) {
    const s = s0 + rnd() * (s1 - s0);
    const side = rnd() < 0.5 ? 1 : -1;
    const p = t.toWorld(s, side * (t.wall + 13 + rnd() * 26), 0, f);
    const y = floor(p.x, p.z);
    const r = 1.8 + rnd() * 3.4;
    if (y > SEA - 6 || !free(p.x, p.z, t.wall + r + 1.5)) continue;
    const h = Math.min(SEA - 1.5 - y, r * (0.8 + rnd() * 1.1));
    lump(g, p.x, y, p.z, r, h, ROCK[k % 3], 7);
    const a = rnd() * TAU;
    const [cx, cz] = [p.x + Math.cos(a) * r * 0.75, p.z + Math.sin(a) * r * 0.75];
    coral(g, cx, y + h * 0.45, cz, 1.4 + rnd(), rnd);
  }
  t.tunnels.forEach((q, i) => {
    if (i > 0) gate(c, q.s0 - 1.6, i * 2 - 1);
    if (i < t.tunnels.length - 1) gate(c, q.s1 + 1.6, i * 2);
  });
  // the temple: fluted pillars, some broken, a beam over the first pairs
  const { pillars } = plan;
  for (const [i, { x, z, h }] of pillars.entries()) {
    const y = floor(x, z);
    g.box(x - 1.3, y - 0.3, z - 1.3, x + 1.3, y + 0.6, z + 1.3, shade(MARBLE, 0.85));
    for (let k = 0; k * 2.4 < h - 0.6; k++)
      g.cone(
        x + Math.sin(i * 3 + k) * 0.08,
        y + 0.6 + k * 2.4,
        z,
        0.95,
        0.88,
        Math.min(2.32, h - 0.6 - k * 2.4),
        8,
        shade(MARBLE, 0.82 + 0.1 * (k % 2)),
        k,
        false,
      );
    if (h > 8) g.box(x - 1.25, y + h, z - 1.25, x + 1.25, y + h + 0.6, z + 1.25, MARBLE);
    else {
      // what fell off lies beside it
      const a = i * 1.7;
      const [cx, cz] = [x + Math.cos(a) * 0.9, z + Math.sin(a) * 0.9];
      coral(g, cx, y + h - 0.2, cz, 1, rnd, 1);
    }
    coral(g, x + 1.5, y, z + 1.4, 1.1, rnd);
  }
  // coins in the sand show the way to the galleon
  const w = CUT * (t.cuts.findIndex((q) => q.secret) + 1);
  for (let m = 19; m < 47; m += 1.7) {
    const p = t.toWorld(w + m, Math.sin(m * 2.1) * 2.3 - 1.2, 0.05, f);
    if (t.across(w + m, Math.sin(m * 2.1) * 2.3 - 1.2, 'road')) continue;
    c.glow.cone(p.x, p.y, p.z, 0.34, 0.3, 0.14, 6, GOLD, m);
    c.glow.cone(p.x, p.y + 0.14, p.z, 0.3, 0, 0.02, 6, rgbOf(0xffe88a), m);
  }
}

// ------------------------------------------------------------------ the island

function island(c: LandCtx) {
  const { t, g, rnd, lean, free, floor } = c;
  const { rock } = reefPlan(t);
  /** `n` places behind the barriers of the dry road, `out` metres and more from them */
  const beach = (
    n: number,
    r: number,
    out: number,
    put: (x: number, y: number, z: number) => void,
  ) => {
    const f = newFrame();
    for (let k = 0, done = 0; k < n * 9 && done < n; k++) {
      const s = rnd() * t.L;
      if (t.flagsAt(s) & F_PIER || t.frame(s, f).y < SEA + 1.6) continue;
      const d = (rnd() < 0.5 ? 1 : -1) * (t.wall + r + rnd() * out);
      const [x, z] = [f.x + f.bx * d, f.z + f.bz * d];
      const y = floor(x, z);
      if (y < SEA + 0.35 || !free(x, z, t.wall + r - 0.2)) continue;
      const taken = here.some((q) => Math.hypot(q[0] - x, q[1] - z) < r + 1);
      if (taken) continue;
      here.push([x, z]);
      put(x, y, z);
      done++;
    }
  };
  const here: P[] = [];
  beach(lean ? 22 : 34, 2.4, 15, (x, y, z) => palm(g, x, y - 0.2, z, 1.2 + rnd() * 0.9, rnd));
  beach(12, 2.6, 13, (x, y, z) => parasol(g, x, y, z, rnd));
  // bushes with flowers
  beach(lean ? 14 : 26, 1.3, 9, (x, y, z) => {
    const s = 0.8 + rnd() * 0.7;
    lump(g, x, y, z, 1.1 * s, 1.1 * s, shade(KELP[1], 0.9 + rnd() * 0.25), 6);
    for (let i = 0; i < 2; i++) {
      const a = x + i * 2.5;
      const [cx, cz] = [x + Math.cos(a) * 0.7 * s, z + Math.sin(a) * 0.7 * s];
      g.cone(cx, y + 0.65 * s, cz, 0.05, 0.36, 0.25, 4, CORAL[Math.floor(rnd() * 5)]);
    }
  });
  // the rock of the lighthouse, from the sea floor up
  const foot = floor(rock.x, rock.z);
  const top = SEA + 2;
  const N = 9;
  const ring = (r: number, y: number, k: number) =>
    Array.from({ length: N }, (_, i) => {
      const a = -(i / N) * TAU;
      const q = r * (1 + 0.14 * Math.sin(i * 2.4 + k));
      return [rock.x + Math.cos(a) * q, y, rock.z + Math.sin(a) * q];
    });
  const rings = [
    ring(16, foot - 0.3, 1),
    ring(13, SEA - 2, 2),
    ring(10, SEA + 0.6, 3),
    ring(8, top, 4),
  ];
  for (let k = 0; k < 3; k++)
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      g.poly(
        [rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i]],
        shade(ROCK[(i + k) % 3], k === 1 ? 0.8 : 1),
      );
    }
  g.poly(rings[3], rgbOf(0x7cc45a));
  for (let i = 0; i < 4; i++) {
    const a = 0.4 + i * 1.7;
    palm(
      g,
      rock.x + Math.cos(a) * 5.9,
      top - 0.1,
      rock.z + Math.sin(a) * 5.9,
      0.9 + 0.2 * (i % 2),
      rnd,
    );
  }
}

// ------------------------------------------------------------------ the water

/** What is left of a flat polygon (x, z) outside a convex one, in convex pieces. */
function cutOut(poly: P[], hole: P[]): P[][] {
  let area = 0;
  hole.forEach((p, i) => {
    const q = hole[(i + 1) % hole.length];
    area += p[0] * q[1] - q[0] * p[1];
  });
  const out: P[][] = [];
  let rest = poly;
  for (let i = 0; i < hole.length && rest.length > 2; i++) {
    const [a, b] = [hole[i], hole[(i + 1) % hole.length]];
    const side = (p: P) =>
      ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) * Math.sign(area);
    const [inn, off]: [P[], P[]] = [[], []];
    rest.forEach((p, k) => {
      const q = rest[(k + 1) % rest.length];
      const [x, y] = [side(p), side(q)];
      if (x >= 0) inn.push(p);
      if (x <= 0) off.push(p);
      if ((x > 0 && y < 0) || (x < 0 && y > 0)) {
        const u = x / (x - y);
        const m = [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u];
        inn.push(m);
        off.push(m);
      }
    });
    if (off.length > 2) out.push(off);
    rest = inn;
  }
  return out;
}

/** The part of a flat polygon that lies under the height `y`. */
function below(poly: P[], y: number): P[] {
  const out: P[] = [];
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length];
    if (p[1] <= y) out.push(p);
    if (p[1] < y !== q[1] < y) {
      const u = (y - p[1]) / (q[1] - p[1]);
      out.push(p.map((v, k) => v + (q[k] - v) * u));
    }
  });
  return out;
}

/** Where the glass goes through the surface: slices of it across the road, as (x, z). */
function holes(t: Track): P[][] {
  const out: P[][] = [];
  const f = newFrame();
  const half = t.wall + 0.45;
  for (const { s0, s1 } of t.tunnels) {
    let old: P[] | null = null;
    for (let s = s0; s <= s1; s += 3.2) {
      t.frame(s, f);
      const up = (SEA - f.y) / f.uy;
      if (up < -1 || up > TUNNEL_H) {
        old = null;
        continue;
      }
      const h = Math.max(0, up);
      // (the same arch as in tunnels.ts)
      const w = Math.cos(Math.asin((h / TUNNEL_H) ** 1.25)) * half;
      const row = [1, -1].map((k) => [
        f.x + f.ux * h + f.bx * w * k,
        f.z + f.uz * h + f.bz * w * k,
      ]);
      if (old) out.push([old[0], old[1], row[1], row[0]]);
      old = row;
    }
  }
  return out;
}

/** The surface of the sea; `uv`: every facet has its own number, for the light that plays on it. */
function surface(t: Track, lean: boolean): Geo {
  const g = new Geo();
  const { at, x0, z0, nx, nz } = terrainOf(t);
  const rnd = rng(5);
  const b = t.box;
  const base = t.minY;
  const [x1, z1] = [x0 + (nx - 1) * CELL, z0 + (nz - 1) * CELL];
  const shallow = rgbOf(0x7ff0e0),
    mid = rgbOf(0x35c6dc),
    deep = rgbOf(0x1b93cc);
  const put = (p: P[], own: number, tone: number) => {
    // (deep water is not as clear)
    const cx = p.reduce((a, q) => a + q[0], 0) / p.length,
      cz = p.reduce((a, q) => a + q[1], 0) / p.length;
    const d = (SEA - Math.min(SEA, at(cx, cz))) / (SEA - base);
    const c = d < 0.35 ? mix(shallow, mid, d / 0.35) : mix(mid, deep, (d - 0.35) / 0.65);
    const from = g.count;
    g.poly(
      p.map(([x, z]) => [x, SEA, z]),
      shade(c, tone),
    );
    for (let i = from; i < g.count; i++) {
      g.uv[i * 2] = own;
      g.col[i * 4 + 3] = 0.5 + 0.36 * Math.min(1, d * 1.6);
    }
  };
  const cut = holes(t);
  const size = lean ? 22 : 16;
  const [n, m] = [Math.ceil((x1 - x0) / size), Math.ceil((z1 - z0) / size)];
  const [sx, sz] = [(x1 - x0) / n, (z1 - z0) / m];
  // (the corners are pushed about, so that it is no chessboard)
  const corner = (i: number, j: number) => {
    const edge = i === 0 || j === 0 || i === n || j === m;
    const [p, q] = edge
      ? [0, 0]
      : [Math.sin(i * 12.9 + j * 78.2) * 0.3, Math.sin(i * 39.3 + j * 11.1) * 0.3];
    return [x0 + (i + p) * sx, z0 + (j + q) * sz];
  };
  for (let i = 0; i < n; i++)
    for (let j = 0; j < m; j++) {
      const q = [corner(i, j), corner(i, j + 1), corner(i + 1, j + 1), corner(i + 1, j)];
      const land = [...q, [(q[0][0] + q[2][0]) / 2, (q[0][1] + q[2][1]) / 2]];
      if (land.every(([x, z]) => at(x, z) > SEA + 0.4)) continue;
      const parts =
        (i + j) % 2
          ? [
              [q[0], q[1], q[2]],
              [q[0], q[2], q[3]],
            ]
          : [
              [q[0], q[1], q[3]],
              [q[1], q[2], q[3]],
            ];
      for (const part of parts) {
        let list: P[][] = [part];
        for (const h of cut)
          if (Math.hypot(h[0][0] - part[0][0], h[0][1] - part[0][1]) < 48)
            list = list.flatMap((p) => cutOut(p, h));
        const [own, tone] = [rnd() * TAU, 0.95 + rnd() * 0.1];
        for (const p of list) put(p, own, tone);
      }
    }
  // out to the horizon
  const M = 262;
  for (const [a, c, d, e] of [
    [b.x0 - M, b.z0 - M, b.x1 + M, z0],
    [b.x0 - M, z1, b.x1 + M, b.z1 + M],
    [b.x0 - M, z0, x0, z1],
    [x1, z0, b.x1 + M, z1],
  ])
    put(
      [
        [a, c],
        [a, e],
        [d, e],
        [d, c],
      ],
      0,
      1,
    );
  return g;
}

/** Foam where the water meets the land: a strip along the line at the height of the sea. */
function foam({ t, glow }: LandCtx) {
  const { x0, z0, nx, nz, h } = terrainOf(t);
  const white = rgbOf(0xf4ffff);
  for (let j = 0; j + 1 < nz; j++)
    for (let i = 0; i + 1 < nx; i++) {
      const p = (a: number, b: number) => [x0 + a * CELL, h[b * nx + a] - SEA, z0 + b * CELL];
      const [a, e] = [p(i, j), p(i + 1, j + 1)];
      for (const m of [p(i + 1, j), p(i, j + 1)]) {
        const tri = [a, m, e];
        const line: P[] = [];
        tri.forEach((q, k) => {
          const r = tri[(k + 1) % 3];
          if (q[1] > 0 === r[1] > 0) return;
          const u = q[1] / (q[1] - r[1]);
          line.push([q[0] + (r[0] - q[0]) * u, q[2] + (r[2] - q[2]) * u]);
        });
        if (line.length < 2) continue;
        // towards the land it goes up: the strip lies on the side of the water
        const wet = tri.reduce((x, y) => (y[1] < x[1] ? y : x));
        const [[ax, az], [bx, bz]] = line;
        const l = Math.hypot(bx - ax, bz - az);
        if (l < 0.01) continue;
        let [ox, oz] = [-(bz - az) / l, (bx - ax) / l];
        if ((wet[0] - ax) * ox + (wet[2] - az) * oz < 0) [ox, oz] = [-ox, -oz];
        const W = 1.1,
          y = SEA + 0.05;
        glow.poly(
          [
            [ax - ox * 0.5, y, az - oz * 0.5],
            [bx - ox * 0.5, y, bz - oz * 0.5],
            [bx + ox * W, y, bz + oz * W],
            [ax + ox * W, y, az + oz * W],
          ],
          white,
        );
      }
    }
}

// ------------------------------------------------------------------ what moves

/** every facet glitters for itself */
const glitter = shaderBit({
  name: 'reefGlitter',
  uniforms: { time: 'f32', amount: 'f32' },
  fragment: `
    float k = sin(material.time * 1.7 + vUV.x) * sin(material.time * 0.6 + vUV.x * 3.0);
    albedo = albedo * (1.0 + material.amount * k);
  `,
});

/** uv: its own number, how far it swings */
const sway = shaderBit({
  name: 'reefSway',
  uniforms: { time: 'f32', fast: 'f32' },
  vertex: `
    float a = sin(material.time * material.fast + uv.x) * uv.y;
    position = vec4(position.x + a, position.y, position.z + a * 0.6, 1.0);
  `,
});

/** uv: its own number, how high it rises (m) */
const rise = shaderBit({
  name: 'reefRise',
  uniforms: { time: 'f32' },
  vertex: `
    float a = fract(material.time * 0.11 * (0.8 + fract(uv.x * 7.0) * 0.5) + uv.x);
    float w = sin(material.time * 2.0 + uv.x * 40.0) * 0.25;
    position = vec4(position.x + w, position.y + a * uv.y, position.z + w, 1.0);
  `,
});

/** A fish `s` long that looks along +z; `uv` lets its tail beat. */
function fish(g: Geo, x: number, y: number, z: number, s: number, c: RGB, c2: RGB, own: number) {
  const p = (a: number, b: number, d: number) => [x + a * s, y + b * s, z + d * s];
  const from = g.count;
  for (const k of [1, -1]) {
    g.poly([p(0, 0, 0.5), p(k * 0.13, 0, 0.12), p(0, 0.27, 0.05)], c);
    g.poly([p(0, 0, 0.5), p(0, -0.24, 0.05), p(k * 0.13, 0, 0.12)], shade(c, 0.8));
    g.poly([p(k * 0.13, 0, 0.12), p(0, 0, -0.3), p(0, 0.27, 0.05)], c2);
    g.poly([p(k * 0.13, 0, 0.12), p(0, -0.24, 0.05), p(0, 0, -0.3)], shade(c2, 0.8));
  }
  g.poly([p(0, 0, -0.24), p(0, 0.24, -0.55), p(0, 0, -0.45), p(0, -0.24, -0.55)], c);
  for (let i = from; i < g.count; i++) {
    g.uv[i * 2] = own;
    g.uv[i * 2 + 1] = Math.max(0, z + 0.1 * s - g.pos[i * 3 + 2]) * 0.35;
  }
}

/** The whale: rings from the nose (+z) to the tail; its fluke is a mesh of its own. */
function whale() {
  const body = new Geo(),
    fluke = new Geo();
  const back = rgbOf(0x2f5f94),
    belly = rgbOf(0xd8e8f0);
  const RINGS = [
    [7.6, 0.3, 0.2, 0.2],
    [6.6, 1.5, 1.2, 0],
    [4, 2.3, 2, 0],
    [0.5, 2.5, 2.2, 0.1],
    [-3, 1.9, 1.7, 0.3],
    [-6, 0.9, 0.9, 0.6],
    [-8, 0.4, 0.4, 0.8],
  ];
  const N = 9;
  const at = ([z, w, h, y]: number[], i: number) => {
    const a = ((i + 0.5) / N) * TAU - Math.PI / 2;
    return [Math.cos(a) * w, y + Math.sin(a) * h, z];
  };
  for (let k = 0; k + 1 < RINGS.length; k++)
    for (let i = 0; i < N; i++) {
      const low = i <= 1 || i >= N - 2;
      body.poly(
        [at(RINGS[k], i), at(RINGS[k + 1], i), at(RINGS[k + 1], i + 1), at(RINGS[k], i + 1)],
        shade(low && k < 4 ? belly : back, 0.92 + 0.08 * ((i + k) % 2)),
      );
    }
  for (const s of [1, -1]) {
    // flippers, eyes
    body.poly(
      [
        [s * 2, -0.9, 3.4],
        [s * 5, -2.2, 1],
        [s * 4.4, -2.3, 0],
        [s * 1.9, -1, 1.6],
      ],
      shade(back, 0.8),
    );
    body.box(s * 2.02 - 0.18, 0, 4.6, s * 2.02 + 0.18, 0.4, 5, rgbOf(0x10141c));
    fluke.poly(
      [
        [0, 0, 0.6],
        [s * 3, 0.2, -1.6],
        [s * 2.2, 0.1, -2.2],
        [0, 0, -1],
      ],
      back,
    );
  }
  body.poly(
    [
      [0, 2.1, -1.4],
      [0, 3.1, -3.2],
      [0, 1.9, -3.4],
    ],
    shade(back, 0.85),
  );
  return { body, fluke };
}

/** The land as it moves, and what changes when the camera goes under water. */
function live({ stage, root, mat, t, lean }: Parameters<NonNullable<Land['live']>>[0]): LandLive {
  const plan = reefPlan(t);
  const rnd = rng(31);
  const f = newFrame();
  const [s0, s1] = deepRoad(t);
  const floor = terrainOf(t).at;
  const node = new Container3D();
  root.addChild(node);
  const timed: FlatMaterial[] = [];
  const add = (g: Geo, material: FlatMaterial, parent: Container3D = node) => {
    const m = new Mesh3D({ geometry: g.build(), material });
    parent.addChild(m);
    if ('time' in material.data) timed.push(material);
    return m;
  };
  const flat = (o: ConstructorParameters<typeof FlatMaterial>[0], ...bits: (typeof sway)[]) =>
    new FlatMaterial({ doubleSided: true, extraBits: [asWritten, ...bits], ...o });

  // ---- the surface: clear from above, a bright ceiling from below
  const sheet = surface(t, lean);
  const above = flat({ alphaMode: 'blend' }, glitter);
  above.data.amount = 0.09;
  const sea = add(sheet, above);
  const under = new Geo();
  Object.assign(under, { pos: sheet.pos, nor: sheet.nor, uv: sheet.uv, idx: sheet.idx });
  const light = rgbOf(0x9af0f4),
    blue = rgbOf(0x3fb8dc);
  for (let i = 0; i < sheet.count; i++)
    under.col.push(...mix(light, blue, 0.5 + 0.5 * Math.sin(sheet.uv[i * 2])), 1);
  const shine = flat({}, glitter);
  shine.data.amount = 0.3;
  const ceiling = add(under, shine);

  // ---- behind the haze there is only water: a wall far round the camera hides the sky from the sea
  // floor up to the surface (through the holes in it the sky is seen)
  const BLUE = 0x1f8ec4;
  const FAR = 118;
  const ball = new Geo();
  for (let i = 0; i < 24; i++) {
    const p = (k: number, y: number) => {
      const a = (k / 24) * TAU;
      return [Math.cos(a) * (FAR + 30), y, Math.sin(a) * (FAR + 30)];
    };
    ball.poly(
      [p(i, t.minY - 8), p(i + 1, t.minY - 8), p(i + 1, SEA + 0.1), p(i, SEA + 0.1)],
      rgbOf(BLUE),
    );
  }
  const haze = add(ball, flat({ fog: false }));

  // ---- the glass itself (from above the sea the water stands blue behind it), and shafts of light
  const wall = new Geo();
  {
    const glass = new Geo();
    const skin = rgbOf(0xc8f6ff);
    const half = t.wall + 0.4;
    for (const { s0: a, s1: b } of t.tunnels) {
      const N = Math.round((b - a) / 8);
      const at = (i: number, k: number) => {
        const w = (k / 10) * Math.PI;
        const p = t.toWorld(
          a + ((b - a) * i) / N,
          Math.cos(w) * half,
          Math.sin(w) ** 0.8 * TUNNEL_H,
          f,
        );
        return [p.x, p.y, p.z];
      };
      for (let i = 0; i < N; i++)
        for (let k = 0; k < 10; k++) {
          const from = glass.count;
          const pane = [at(i, k), at(i + 1, k), at(i + 1, k + 1), at(i, k + 1)];
          glass.poly(pane, skin);
          const wet = below(pane, SEA);
          if (wet.length > 2) wall.poly(wet, rgbOf(0x2aa6d4));
          // (the light catches in some panes)
          const lit = k === 7 && i % 2 ? 0.26 : k === 3 && i % 5 === 1 ? 0.2 : 0.07;
          for (let q = from; q < glass.count; q++) glass.col[q * 4 + 3] = lit;
        }
    }
    if (!lean) add(glass, flat({ alphaMode: 'blend' }));
  }
  const behind = add(wall, flat({ alphaMode: 'blend', alpha: 0.62 }));
  const rays = new Geo();
  for (let s = s0; s < s1; s += lean ? 26 : 11) {
    const side = rnd() < 0.5 ? 1 : -1;
    const p = t.toWorld(s, side * (t.wall + 3 + rnd() * 16), 0, f);
    const w = 1 + rnd() * 1.8,
      l = 8 + rnd() * 3,
      own = rnd() * TAU;
    for (const [dx, dz] of [
      [1, 0.2],
      [-0.2, 1],
    ]) {
      const from = rays.count;
      const y = SEA - 0.1;
      rays.poly(
        [
          [p.x - dx * w, y, p.z - dz * w],
          [p.x + dx * w, y, p.z + dz * w],
          [p.x + dx * w * 1.8 + 3, y - l, p.z + dz * w * 1.8 + 2],
          [p.x - dx * w * 1.8 + 3, y - l, p.z - dz * w * 1.8 + 2],
        ],
        rgbOf(0xd8fff8),
      );
      for (let i = 0; i < 4; i++) {
        rays.uv[(from + i) * 2] = own;
        rays.col[(from + i) * 4 + 3] = i < 2 ? 0.3 : 0;
      }
    }
  }
  const shafts = add(rays, flat({ alphaMode: 'blend' }, glitter));
  (shafts.material as FlatMaterial).data.amount = 0.3;

  // ---- kelp and bubbles
  const weed = new Geo();
  const clear = (x: number, z: number, r: number) => {
    for (let i = 0; i < t.px.length; i += 4)
      if (Math.hypot(t.px[i] - x, t.pz[i] - z) < r) return false;
    const { wreck: w, bow } = plan;
    const [dx, dz] = [x - w.x, z - w.z];
    const [u, v] = [dx * w.dx + dz * w.dz, dx * w.dz - dz * w.dx];
    return (Math.abs(u) > 24 || Math.abs(v) > 9.5) && Math.hypot(x - bow.x, z - bow.z) > 7;
  };
  for (let k = 0; k < (lean ? 30 : 84); k++) {
    // most of it grows round the galleon
    const s = k % 3 ? t.tunnels[0].s1 - 6 + rnd() * 230 : s0 + rnd() * (s1 - s0);
    const p = t.toWorld(s, (rnd() < 0.5 ? 1 : -1) * (t.wall + 3 + rnd() * 15), 0, f);
    const y = floor(p.x, p.z);
    if (y < SEA - 7 && clear(p.x, p.z, t.wall + 1.8))
      kelp(weed, p.x, y, p.z, Math.min(SEA - 1 - y, 5 + rnd() * 5), rnd);
  }
  const swing = flat({}, sway);
  swing.data.fast = 0.9;
  add(weed, swing);
  const air = new Geo();
  const bubble = (x: number, y: number, z: number) => {
    const r = 0.07 + rnd() ** 3 * 0.24;
    const from = air.count;
    for (const h of [1, -1]) air.cone(x, y, z, r, 0, h * r, 3, rgbOf(0xe8ffff), 0.4);
    const own = rnd();
    for (let i = from; i < air.count; i++) {
      air.uv[i * 2] = own;
      air.uv[i * 2 + 1] = SEA - 0.3 - y;
    }
  };
  for (let k = 0; k < (lean ? 8 : 18); k++) {
    const s = s0 + ((k + rnd()) / (lean ? 8 : 18)) * (s1 - s0);
    const p = t.toWorld(s, (k % 2 ? 1 : -1) * (t.wall + 1.6 + rnd() * 4), 0, f);
    const y = floor(p.x, p.z);
    for (let i = 0; i < 7; i++) bubble(p.x + rnd() * 1.4, y, p.z + rnd() * 1.4);
  }
  const { wreck: w } = plan;
  for (let i = 0; i < 18; i++) {
    const [u, v] = [rnd() * 38 - 19, (rnd() < 0.5 ? 1 : -1) * (4.8 + rnd() * 3)];
    bubble(w.x + w.dx * u + w.dz * v, w.y, w.z + w.dz * u - w.dx * v);
  }
  add(air, flat({ alphaMode: 'blend', alpha: 0.7 }, rise));

  // ---- shoals beside the glass: along it, a turn, and back further out
  const tail = flat({}, sway);
  tail.data.fast = 9;
  const last = t.tunnels[t.tunnels.length - 1];
  const reefBit = t.tunnels[1];
  const COLORS = [
    [0xffd23f, 0x2a6adf],
    [0xff7a2c, 0xf8f4ff],
    [0xd8e8f8, 0x7ab0e0],
    [0xff5a9a, 0xffd23f],
    [0x3ee0c0, 0x2a5ac0],
  ].map((c) => c.map((x) => rgbOf(x)));
  const shoals = [
    [last.s0 + 24, last.s0 + 84, 1, 13, 21, 5, 1.1],
    [last.s0 + 60, last.s1 - 74, -1, 12.6, 22, 6, 1],
    [reefBit.s0 + 4, reefBit.s1 - 6, 1, 13, 22, 5, 1.2],
    [reefBit.s0 + 14, reefBit.s1 - 16, -1, 12, 16, 7, 0.9],
    [s0 + 2, t.tunnels[0].s1 + 34, 1, 13, 20, 6, 1.1],
    [last.s0 + 6, last.s0 + 50, 1, 15, 25, 7.5, 0.8],
  ].map(([a, b, side, near, wide, h, size], k) => {
    const g = new Geo();
    const [c, c2] = COLORS[k % COLORS.length];
    for (let i = 0; i < (lean ? 8 : 14); i++) {
      const q = i * 2.4,
        r = Math.sqrt(i) * 0.75;
      fish(
        g,
        Math.cos(q) * r,
        Math.sin(q) * r * 0.6,
        Math.sin(q * 1.7) * r,
        size * (0.8 + rnd() * 0.4),
        c,
        c2,
        rnd() * TAU,
      );
    }
    return { mesh: add(g, tail), a, b, side, near, wide, h, at: rnd(), len: 2 * (b - a) };
  });
  /** a place on the way of a shoal: `u` 0 … 1 round */
  const way = (q: (typeof shoals)[number], u: number) => {
    const w = u * TAU;
    // (an ellipse in the road's coordinates)
    const s = (q.a + q.b) / 2 - (Math.cos(w) * (q.b - q.a)) / 2;
    const d = (q.near + q.wide) / 2 - (Math.sin(w) * (q.wide - q.near)) / 2;
    return t.toWorld(s, q.side * d, q.h + Math.sin(w * 3) * 0.6, f);
  };

  // ---- the whale
  const { body, fluke } = whale();
  const big = new Container3D();
  for (const geometry of faceted([{ mesh: body }]))
    big.addChild(new Mesh3D({ geometry, material: mat }));
  const back = new Container3D();
  back.position.set(0, 0.8, -7.8);
  for (const geometry of faceted([{ mesh: fluke }]))
    back.addChild(new Mesh3D({ geometry, material: mat }));
  big.addChild(back);
  node.addChild(big);

  // ---- the camera above or below: haze, light, and what there is to see
  const view: View3D = stage.view;
  const day = view.fog;
  const wet = { type: 'linear' as const, color: BLUE, near: 6, far: FAR };
  const data = mat.data as unknown as Record<string, number[]>;
  const sun = {
    litSky: [...data.litSky],
    litGround: [...data.litGround],
    litSun: [...data.litSun],
  };
  const tint = (c: number[], k: number[]) => [c[0] * k[0], c[1] * k[1], c[2] * k[2], c[3]];
  const dim = {
    litSky: tint(sun.litSky, [0.5, 0.86, 1.02]),
    litGround: tint(sun.litGround, [0.75, 1.5, 1.6]),
    litSun: tint(sun.litSun, [0.6, 0.85, 0.85]),
  };
  let time = 0;
  const look = (deep: boolean) => {
    view.fog = deep ? wet : day;
    Object.assign(data, deep ? dim : sun);
    sea.visible = behind.visible = !deep;
    ceiling.visible = haze.visible = shafts.visible = deep;
  };
  look(false);
  return {
    tick(dt) {
      time += dt;
      for (const m of timed) m.data.time = time % 3600;
      for (const q of shoals) {
        q.at = (q.at + (dt * 5) / q.len) % 1;
        const p = way(q, q.at),
          e = way(q, q.at + 0.01);
        q.mesh.position.set(p.x, p.y, p.z);
        rotate(q.mesh, 0, Math.atan2(e.x - p.x, e.z - p.z), 0);
      }
      const a = time * 0.09;
      const { x, z, r } = plan.whale;
      big.position.set(
        x + Math.cos(a) * r,
        t.minY + 6.2 + Math.sin(time * 0.5) * 0.7,
        z + Math.sin(a) * r,
      );
      rotate(big, Math.cos(time * 0.5) * 0.06, Math.atan2(-Math.sin(a), Math.cos(a)), 0);
      rotate(back, Math.sin(time * 1.6) * 0.35, 0, 0);
    },
    view(x, y, z) {
      const deep = y < SEA;
      look(deep);
      if (deep) haze.position.set(x, 0, z);
    },
  };
}

// ------------------------------------------------------------------ the land

/** Kelp hangs before the gap in the barrier. */
function curtain({ g, at, half, rnd }: Mouth) {
  const W = 0.62;
  for (let row = 0; row < 3; row++)
    for (let d = -half - 0.4; d < half + 0.4; d += W) {
      const c = shade(KELP[Math.floor(rnd() * 3)], 0.75 + rnd() * 0.4);
      const h = 5 + rnd() * 2.4,
        m = row * 0.9 + rnd() * 0.4,
        own = rnd() * TAU;
      const N = 4;
      const p = (k: number, side: number) => {
        const u = k / N;
        return at(
          m + Math.sin(u * 4 + own) * 0.3,
          d + Math.sin(u * 5 + own) * 0.25 + side * W * 0.6 * (1.05 - u * 0.75),
          h * u,
        );
      };
      for (let k = 0; k < N; k++)
        g.poly([p(k, -1), p(k, 1), p(k + 1, 1), p(k + 1, -1)], shade(c, 0.8 + 0.09 * k));
    }
}

/** Korallenriff */
export const reef: Land = {
  hill(y, steep, rnd) {
    if (y > 0.5) return shade(rgbOf(0x7cc45a), 0.92 + rnd * 0.14 - steep * 0.2);
    if (y > SEA + 0.6) return shade(SAND, 0.96 + rnd * 0.05 - steep * 0.15);
    if (y > SEA - 0.7) return shade(WET, 0.97 + rnd * 0.06);
    return shade(BED[Math.floor(rnd * 3)], 1 - steep * 0.25);
  },
  curtain,
  // (posts under the piers, blocks under the glass)
  ownPillars: true,
  shapes(c) {
    const { t } = c;
    const f = newFrame();
    const at =
      (base: number) =>
      (m: number, d: number, h: number): P => {
        const p = t.toWorld(base + m, d, h, f);
        return [p.x, p.y, p.z];
      };
    pier(
      c,
      at(0),
      t.wall,
      t.L - 8,
      (m) =>
        (t.flagsAt(m) & F_PIER) !== 0 && t.frame(m, f).y > SEA + 1.4 && !roadNear(t, f.x, f.z, 5.6),
    );
    for (const q of t.cuts) {
      if (!t.def.cuts![q.i].pier) continue;
      const s = CUT * (q.i + 1);
      const alone = (m: number) =>
        [1, -1].every((k) => !t.across(s + m, k * (q.wall + 1), 'wall')) &&
        !(t.flagsAt(s + m) & F_GAP);
      pier(c, at(s), q.wall, q.len, alone);
    }
    // the glass on its way down stands on blocks of stone
    for (const { s0, s1 } of t.tunnels)
      for (let s = s0 + 4; s < s1; s += 12) {
        const p = t.toWorld(s, 0, -0.75, f);
        const y = c.floor(p.x, p.z);
        if (p.y - y < 1.2) continue;
        c.g.cone(p.x, y - 0.3, p.z, 2.4, 1.5, p.y - y + 0.3, 6, ROCK[(s | 0) % 3], s);
      }
    foam(c);
    island(c);
    seaFloor(c);
    galleon(c);
    brokenBow(c);
  },
  live,
};
