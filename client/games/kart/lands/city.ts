/**
 * Skyline: a big city at dusk as meshes – towers with lit windows, a television tower, a station
 * over the tunnel, the motorway on its columns, a suspension bridge, cranes and a ship in the dock,
 * the water round it; a train, blinking lights and cars on the bridge far out. Where everything is:
 * PLAN and the blocks in shared/games/kart/lands/city.ts.
 */
import { Container3D, Geo, Mesh3D, rgbOf, rotate, shade, type RGB } from '/js/common/3d/index.js';
import { faceted } from '../lowpoly.js';
import { TUNNEL_H } from '../tunnels.js';
import type { Land, LandCtx, LandLive, Mouth } from './index.js';
import { blocksOf, PLAN, wet, type Block } from '/shared/games/kart/lands/city.js';
import { TAU } from '/shared/games/kart/planner.js';
import { CUT, DS, F_GAP, newFrame, type Track } from '/shared/games/kart/track.js';
import { textRows } from '/shared/models/font.js';
import { rng } from '/shared/rng.js';

type P = number[];
/** a place in the space of a thing: to its right, up, to its front */
type At = (u: number, v: number, w: number) => P;

const WARM = rgbOf(0xffd98a),
  AMBER = rgbOf(0xffb04a),
  CYAN = rgbOf(0x9fe8ff),
  PINK = rgbOf(0xff4f9a),
  TEAL = rgbOf(0x3ef2ff),
  LIME = rgbOf(0x9dff6a),
  RED = rgbOf(0xff3a4a),
  WHITE = rgbOf(0xf4f0ff),
  INK = rgbOf(0x1c1830),
  STEEL = rgbOf(0x3c3a56),
  CONCRETE = rgbOf(0x4c4864),
  PAVING = rgbOf(0x343044),
  KERB = rgbOf(0x5f5a78),
  ASPHALT = rgbOf(0x18162a),
  LAWN = rgbOf(0x1f5636),
  SEA = rgbOf(0x0e2244),
  SEA2 = rgbOf(0x17335c),
  BRIDGE = rgbOf(0xf0523c);

const frameAt =
  (x: number, y: number, z: number, turn = 0): At =>
  (u, v, w) => {
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    return [x + u * c + w * s, y + v, z - u * s + w * c];
  };

/** A box in the space of `at`: u0 … u1, v0 … v1, w0 … w1 (no bottom). */
function box(g: Geo, at: At, [u0, u1, v0, v1, w0, w1]: number[], c: RGB, top: RGB | null = c) {
  const p = (i: number, j: number, k: number) => at(i ? u1 : u0, j ? v1 : v0, k ? w1 : w0);
  g.poly([p(0, 0, 1), p(1, 0, 1), p(1, 1, 1), p(0, 1, 1)], c);
  g.poly([p(1, 0, 0), p(0, 0, 0), p(0, 1, 0), p(1, 1, 0)], c);
  g.poly([p(1, 0, 1), p(1, 0, 0), p(1, 1, 0), p(1, 1, 1)], c);
  g.poly([p(0, 0, 0), p(0, 0, 1), p(0, 1, 1), p(0, 1, 0)], c);
  if (top) g.poly([p(0, 1, 1), p(1, 1, 1), p(1, 1, 0), p(0, 1, 0)], top);
}

/** A flat piece of a wall at w. */
const pane = (g: Geo, at: At, u0: number, u1: number, v0: number, v1: number, w: number, c: RGB) =>
  g.poly([at(u0, v0, w), at(u1, v0, w), at(u1, v1, w), at(u0, v1, w)], c);

/** A four-sided bar from a to b. */
function bar(g: Geo, a: P, b: P, r: number, c: RGB) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const l = Math.hypot(d[0], d[1], d[2]) || 1;
  const flat = Math.hypot(d[0], d[2]);
  const side = flat < 1e-3 * l ? [1, 0, 0] : [-d[2] / flat, 0, d[0] / flat];
  const up = [
    (d[1] * side[2] - d[2] * side[1]) / l,
    (d[2] * side[0] - d[0] * side[2]) / l,
    (d[0] * side[1] - d[1] * side[0]) / l,
  ];
  const at = (p: P, k: number) => {
    const [s, u] = [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
    ][k % 4];
    return p.map((x, i) => x + (side[i] * s + up[i] * u) * r);
  };
  for (let k = 0; k < 4; k++) g.poly([at(a, k), at(b, k), at(b, k + 1), at(a, k + 1)], c);
}

/** A round shape from rings [radius, height]. */
function turned(g: Geo, at: At, rings: [number, number][], n: number, c: (k: number) => RGB) {
  const p = (r: number, v: number, i: number) => {
    const a = (i / n) * TAU;
    return at(Math.sin(a) * r, v, Math.cos(a) * r);
  };
  for (let k = 0; k + 1 < rings.length; k++) {
    const [[r0, v0], [r1, v1]] = [rings[k], rings[k + 1]];
    for (let i = 0; i < n; i++) {
      if (r0 < 0.01) g.poly([p(0, v0, 0), p(r1, v1, i + 1), p(r1, v1, i)], c(k));
      else if (r1 < 0.01) g.poly([p(r0, v0, i), p(r0, v0, i + 1), p(0, v1, 0)], c(k));
      else g.poly([p(r0, v0, i), p(r0, v0, i + 1), p(r1, v1, i + 1), p(r1, v1, i)], c(k));
    }
  }
}

/** Pixels on a wall, `px` metres each, from the top left corner (u, v): runs become one piece. */
function pixels(
  g: Geo,
  at: At,
  rows: string[],
  px: number,
  u: number,
  v: number,
  w: number,
  colour: (ch: string) => RGB | null,
) {
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length;) {
      let e = x + 1;
      while (e < row.length && row[e] === row[x]) e++;
      const c = colour(row[x]);
      if (c) pane(g, at, u + x * px, u + e * px, v - (y + 1) * px, v - y * px, w, c);
      x = e;
    }
  });
}

/** Windows on a wall of `width` metres from v0 to v1: what is lit in a floor and side by side is one. */
function windows(
  glow: Geo,
  at: At,
  width: number,
  [v0, v1]: [number, number],
  w: number,
  o: { floor: number; col: number; lit: number; fill: number; c: RGB[] },
  rnd: () => number,
) {
  const cols = Math.max(2, Math.round((width - 1.2) / o.col));
  const step = (width - 1.2) / cols;
  const gap = (step * (1 - o.fill)) / 2;
  for (let v = v0; v + o.floor <= v1 + 0.01; v += o.floor)
    for (let i = 0; i < cols;) {
      if (rnd() > o.lit) {
        i++;
        continue;
      }
      let e = i + 1;
      while (e < cols && rnd() < o.lit + 0.15) e++;
      const c = o.c[Math.floor(rnd() * o.c.length)];
      const u = -width / 2 + 0.6;
      pane(
        glow,
        at,
        u + i * step + gap,
        u + e * step - gap,
        v + o.floor * 0.3,
        v + o.floor * 0.78,
        w,
        shade(c, 0.72 + rnd() * 0.28),
      );
      i = e + 1;
    }
}

const GLASS_WALLS = [0x17244a, 0x141c40, 0x241c50, 0x123048].map(rgbOf),
  DECO_WALLS = [0x44264a, 0x33244e, 0x56303c, 0x24284e].map(rgbOf),
  BRICKS = [0x5a2228, 0x6a2e24, 0x4a2034, 0x583222].map(rgbOf),
  AWNINGS = [0xff4057, 0xffd23f, 0x3aa0c8, 0x6fdc4a, 0xff8a3a].map(rgbOf);

/** A building of the plan. */
function building(c: LandCtx, b: Block) {
  const { g, glow, y, lean } = c;
  const rnd = rng(b.seed);
  const pick = <T>(l: T[]) => l[Math.floor(rnd() * l.length)];
  const mid = frameAt(b.x, y, b.z, b.turn);
  /** the four walls of a box w × d: 0 the front */
  const wall = (k: number, w: number, d: number): [At, number] => {
    const turn = (k * Math.PI) / 2;
    const half = k % 2 ? w / 2 : d / 2;
    const [s, q] = [Math.sin(turn), Math.cos(turn)];
    return [(u, v, o) => mid(u * q + (half + o) * s, v, -u * s + (half + o) * q), k % 2 ? d : w];
  };
  const sides = b.far ? [0] : [0, 1, 3, 2];
  const H = b.h;
  if (b.kind === 'round') {
    // a round tower of rings, each floor band lit in pieces
    const R = b.w / 2,
      N = 12;
    const body = rgbOf(0x2c3a6a);
    turned(
      g,
      mid,
      [
        [R, 0],
        [R, H],
        [R * 0.7, H + 5],
        [R * 0.7, H + 8],
        [0, H + 11],
      ],
      N,
      (k) => (k === 0 ? body : [STEEL, body, shade(TEAL, 0.5)][k - 1]),
    );
    for (let v = 6, f = 0; v < H - 2; v += 4, f++)
      for (let i = 0; i < N; i++) {
        if (rnd() < 0.42) continue;
        const p = (j: number, h: number) => {
          const a = ((i + j) / N) * TAU;
          return mid(Math.sin(a) * (R + 0.08), h, Math.cos(a) * (R + 0.08));
        };
        const col = f % 5 === 4 ? TEAL : shade(pick([WARM, WARM, CYAN]), 0.6 + rnd() * 0.4);
        glow.poly([p(0.06, v), p(0.94, v), p(0.94, v + 2.1), p(0.06, v + 2.1)], col);
      }
    // the lobby: light all round
    turned(
      glow,
      mid,
      [
        [R + 0.1, 0.6],
        [R + 0.1, 4],
      ],
      N,
      () => shade(WARM, 0.9),
    );
    turned(
      g,
      mid,
      [
        [R + 1.6, 4.4],
        [R + 1.6, 5],
      ],
      N,
      () => rgbOf(0x4a5a9a),
    );
    turned(
      g,
      mid,
      [
        [R, 4.6],
        [R + 1.6, 5],
      ],
      N,
      () => rgbOf(0x4a5a9a),
    );
    return;
  }
  if (b.kind === 'ware') {
    // a warehouse: brick, a saw of gables, a big gate, a row of small windows
    const col = pick(BRICKS);
    const n = Math.max(2, Math.round(b.w / 7));
    box(g, mid, [-b.w / 2, b.w / 2, 0, H, -b.d / 2, b.d / 2], col, null);
    for (let i = 0; i < n; i++) {
      const [a, e] = [-b.w / 2 + (i * b.w) / n, -b.w / 2 + ((i + 1) * b.w) / n];
      const m = (a + e) / 2;
      const [f, r] = [b.d / 2, -b.d / 2];
      for (const w of [f, r]) g.poly([mid(a, H, w), mid(e, H, w), mid(m, H + 2.6, w)], col);
      g.poly([mid(a, H, f), mid(m, H + 2.6, f), mid(m, H + 2.6, r), mid(a, H, r)], INK);
      g.poly([mid(m, H + 2.6, f), mid(e, H, f), mid(e, H, r), mid(m, H + 2.6, r)], STEEL);
      const [at] = wall(0, b.w, b.d);
      if (i % 2 === b.seed % 2) {
        pane(g, at, m - 2, m + 2, 0, 4, 0.05, shade(pick(AWNINGS), 0.6));
        for (const v of [1, 2, 3]) pane(g, at, m - 2, m + 2, v, v + 0.12, 0.08, INK);
        pane(glow, at, m - 0.5, m + 0.5, 4.5, 4.9, 0.1, AMBER);
      } else pane(glow, at, m - 1.6, m + 1.6, 2, 3.4, 0.06, shade(WARM, rnd() < 0.7 ? 0.85 : 0.3));
      if (H > 7) pane(glow, at, m - 1.3, m + 1.3, H - 3, H - 1.6, 0.06, shade(AMBER, 0.75));
    }
    for (const k of [1, 3]) {
      const [at, w] = wall(k, b.w, b.d);
      windows(
        glow,
        at,
        w,
        [1, H],
        0.06,
        { floor: 4, col: 3.2, lit: 0.4, fill: 0.5, c: [AMBER, WARM] },
        rnd,
      );
    }
    return;
  }
  if (b.kind === 'brick') {
    // a town house: windows one by one, a shop, a cornice, a water tank or a hut on the roof
    const col = pick(BRICKS);
    box(g, mid, [-b.w / 2, b.w / 2, 0, H, -b.d / 2, b.d / 2], col, INK);
    box(
      g,
      mid,
      [-b.w / 2 - 0.3, b.w / 2 + 0.3, H - 0.6, H + 0.4, -b.d / 2 - 0.3, b.d / 2 + 0.3],
      shade(col, 1.35),
      INK,
    );
    for (const k of sides) {
      const [at, w] = wall(k, b.w, b.d);
      windows(
        glow,
        at,
        w,
        [k ? 1 : 4.4, H - 1],
        0.06,
        {
          floor: 3.4,
          col: 2.8,
          lit: k === 2 ? 0.25 : 0.42,
          fill: 0.48,
          c: [WARM, WARM, AMBER, PINK],
        },
        rnd,
      );
    }
    shop(c, wall(0, b.w, b.d)[0], b.w, rnd);
    const at = frameAt(...(mid(b.w * 0.2, H, 0) as [number, number, number]), b.turn);
    if (rnd() < 0.5) {
      turned(
        g,
        at,
        [
          [1.5, 1.6],
          [1.5, 4],
          [0, 5],
        ],
        7,
        (k) => (k ? INK : rgbOf(0x7a5a4a)),
      );
      for (const [u, w] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ])
        bar(g, at(u, 0, w), at(u, 1.7, w), 0.12, INK);
    } else box(g, at, [-1.6, 1.6, 0, 2.2, -1.4, 1.4], shade(col, 0.8), STEEL);
    return;
  }
  const deco = b.kind === 'deco';
  const col = pick(deco ? DECO_WALLS : GLASS_WALLS);
  const trim = deco ? shade(col, 1.7) : pick([TEAL, PINK, AMBER, LIME]);
  /** the storeys: wide below, narrower above */
  const parts: [number, number, number][] =
    deco && H > 24
      ? [
          [1, 0, H * 0.58],
          [0.76, H * 0.58, H * 0.84],
          [0.5, H * 0.84, H],
        ]
      : [[1, 0, H]];
  const lit = b.far ? 0.3 : 0.4;
  for (const [k, v0, v1] of parts) {
    const [w, d] = [b.w * k, b.d * k];
    box(g, mid, [-w / 2, w / 2, v0, v1, -d / 2, d / 2], col, shade(col, 0.6));
    if (deco) {
      box(g, mid, [-w / 2 - 0.3, w / 2 + 0.3, v1 - 0.7, v1 + 0.3, -d / 2 - 0.3, d / 2 + 0.3], trim);
      // ribs up the front
      if (!b.far)
        for (const u of [-0.5, -0.17, 0.17, 0.5])
          pane(g, wall(0, w, d)[0], u * (w - 0.8) - 0.3, u * (w - 0.8) + 0.3, v0, v1, 0.1, trim);
    }
    for (const s of sides) {
      const [at, len] = wall(s, w, d);
      windows(
        glow,
        at,
        len,
        [v0 ? v0 + 0.6 : 5, v1 - 1],
        0.07,
        deco
          ? {
              floor: b.far ? 5 : 3.8,
              col: 2.9,
              lit: s === 2 ? 0.2 : lit,
              fill: 0.5,
              c: [WARM, WARM, AMBER],
            }
          : {
              floor: b.far || lean ? 5 : 4,
              col: 2.4,
              lit: s === 2 ? 0.2 : lit,
              fill: 0.86,
              c: [CYAN, WARM, shade(CYAN, 0.7)],
            },
        rnd,
      );
    }
  }
  if (b.far) return;
  shop(c, wall(0, b.w, b.d)[0], b.w, rnd);
  if (deco) {
    const top = mid(0, H, 0);
    const w = b.w * 0.25;
    turned(
      g,
      frameAt(top[0], top[1], top[2], b.turn + Math.PI / 4),
      [
        [w * 1.2, 0],
        [w * 0.5, 3],
        [0, 9],
      ],
      4,
      () => trim,
    );
    return;
  }
  // a glass tower: an edge of light round the roof, machines on it
  for (const s of [0, 1, 2, 3]) {
    const [at, len] = wall(s, b.w, b.d);
    pane(glow, at, -len / 2, len / 2, H - 0.7, H - 0.2, 0.09, shade(trim, 0.85));
  }
  box(g, mid, [-b.w * 0.3, b.w * 0.1, H, H + 2.4, -b.d * 0.25, b.d * 0.2], STEEL);
  if (H > 40) bar(g, mid(b.w * 0.3, H, 0), mid(b.w * 0.3, H + 9, 0), 0.16, WHITE);
}

/** The ground floor to the street: a band of light, doors, an awning, a sign over it. */
function shop({ g, glow }: LandCtx, at: At, w: number, rnd: () => number) {
  const c = AWNINGS[Math.floor(rnd() * AWNINGS.length)];
  const half = w / 2 - 0.8;
  pane(glow, at, -half, half, 0.6, 2.9, 0.08, shade(WARM, 0.8));
  for (let u = -half + 2.4; u < half - 1; u += 2.6) pane(g, at, u, u + 0.3, 0.2, 3, 0.12, INK);
  g.poly([at(-half, 3.6, 0.1), at(half, 3.6, 0.1), at(half, 3, 1.5), at(-half, 3, 1.5)], c);
  g.poly([at(-half, 3, 1.5), at(half, 3, 1.5), at(half, 2.6, 1.5), at(-half, 2.6, 1.5)], WHITE);
}

const SIGNS = [
  'RAMEN',
  'KINO',
  'HOTEL',
  'KARAOKE',
  'TAXI',
  'DISCO',
  'PIZZA',
  'BAR',
  'KIOSK',
  'SPIELE',
];

/** The metre of the lap that is closest to a place. */
function nearest(t: Track, x: number, z: number): number {
  let best = 0,
    q = Infinity;
  for (let i = 0; i < t.n; i += 4) {
    const d = (t.px[i] - x) ** 2 + (t.pz[i] - z) ** 2;
    if (d < q) [best, q] = [i, d];
  }
  return best * DS;
}

/** Is a place more than `r` metres behind the barriers of the lap? */
function offRoad(t: Track, [x, , z]: P, r: number): boolean {
  const i = nearest(t, x, z) / DS;
  return Math.hypot(t.px[i] - x, t.pz[i] - z) > t.wall + r;
}

/** A sign that stands out from a front, its letters one below the other: read by who drives past. */
function neonSign(c: LandCtx, b: Block, k: number) {
  const { g, glow, y } = c;
  const at = frameAt(b.x, y, b.z, b.turn);
  const word = SIGNS[k % SIGNS.length];
  const col = [PINK, TEAL, AMBER, LIME][k % 4];
  const px = 0.34,
    H = word.length * 6 * px + 0.6;
  const v = Math.min(b.h - 1, 8.5 + H);
  // (on the corner the drivers come to first, its face to them)
  const f = c.t.frame(nearest(c.t, b.x, b.z), newFrame());
  const side = f.tx * Math.cos(b.turn) - f.tz * Math.sin(b.turn) > 0 ? -1 : 1;
  const u = side * (b.w / 2 - 1.2);
  const [w0, w1] = [b.d / 2 + 0.2, b.d / 2 + 0.2 + 3 * px + 0.7];
  box(g, at, [u - 0.16, u + 0.16, v - H, v, w0, w1], INK);
  /** the board's face: x to the right as seen from this side */
  const face: At = (x, h, o) => at(u + side * (0.17 + o), h, (w0 + w1) / 2 - side * x);
  [...word].forEach((ch, i) =>
    pixels(glow, face, textRows(ch), px, -1.5 * px, v - 0.4 - i * 6 * px, 0.03, (q) =>
      q === '#' ? col : null,
    ),
  );
  for (const x of [-(w1 - w0) / 2, (w1 - w0) / 2 - 0.12])
    pane(glow, face, x, x + 0.12, v - H, v, 0.02, shade(col, 0.6));
}

/** Flat pieces of ground, water and what lies on it. */
function ground(c: LandCtx) {
  const { g, glow, t, y, rnd } = c;
  const { dock, coast, lake, tower, station } = PLAN;
  const b = t.box;
  const FAR = 262;
  const flat = (x0: number, z0: number, x1: number, z1: number, h: number, col: RGB, to = g) =>
    to.poly(
      [
        [x0, y + h, z0],
        [x0, y + h, z1],
        [x1, y + h, z1],
        [x1, y + h, z0],
      ],
      col,
    );
  const disc = (x: number, z: number, rx: number, rz: number, h: number, col: RGB, n = 20) =>
    g.poly(
      Array.from({ length: n }, (_, i) => {
        const a = (-i / n) * TAU;
        return [x + Math.cos(a) * rx, y + h, z + Math.sin(a) * rz];
      }),
      col,
    );
  // the sea, the river and the dock with its round end
  const mid = (dock.z0 + dock.z1) / 2,
    half = (dock.z1 - dock.z0) / 2;
  const [X, Z] = [b.x1 + FAR, b.z1 + FAR];
  flat(coast.sea2, b.z0 - FAR, X, coast.cape, 0.05, SEA);
  flat(coast.sea, coast.cape, X, Z, 0.05, SEA);
  flat(b.x0 - FAR, coast.river, coast.sea, coast.bank, 0.05, SEA);
  flat(coast.mole, dock.z0, coast.sea, coast.river, 0.05, SEA);
  flat(dock.x0, dock.z0, coast.mole, dock.z1, 0.05, SEA);
  const round = (k: number, r = half) => {
    const a = Math.PI / 2 + (k / 10) * Math.PI;
    return [dock.x0 + Math.cos(a) * r, y + 0.05, mid + Math.sin(a) * r];
  };
  g.poly(
    Array.from({ length: 11 }, (_, k) => round(k)),
    SEA,
  );
  // the quay wall: a kerb round the water, with lamps on it
  const edge = (pts: P[]) => {
    for (let i = 0; i + 1 < pts.length; i++) {
      const [a, e] = [pts[i], pts[i + 1]];
      const l = Math.hypot(e[0] - a[0], e[2] - a[2]);
      const at = frameAt(a[0], y, a[2], Math.atan2(-(e[2] - a[2]), e[0] - a[0]));
      box(g, at, [-0.3, l + 0.3, 0, 0.5, -0.5, 0.5], KERB);
      for (let u = 4; u < l - 2; u += 14)
        box(glow, at, [u, u + 0.5, 0.5, 0.95, -0.25, 0.25], AMBER);
    }
  };
  edge([
    [coast.sea2, 0, b.z0 - 60],
    [coast.sea2, 0, coast.cape],
    [coast.sea, 0, coast.cape],
    [coast.sea, 0, dock.z0],
    [dock.x0, 0, dock.z0],
    ...Array.from({ length: 9 }, (_, k) => round(9 - k)),
    [dock.x0, 0, dock.z1],
    [coast.mole, 0, dock.z1],
    [coast.mole, 0, coast.river],
    [b.x0 - 120, 0, coast.river],
  ]);
  edge([
    [b.x0 - 120, 0, coast.bank],
    [coast.sea, 0, coast.bank],
  ]);
  // light on the water: stripes, longer towards the middle
  for (let k = 0, n = 0; k < 900 && n < (c.lean ? 60 : 150); k++) {
    const x = b.x0 - 40 + rnd() * (b.x1 - b.x0 + 130),
      z = b.z0 + 20 + rnd() * (coast.bank - b.z0 - 24);
    if (!wet(x, z, -3) || (z < 60 && x < 100)) continue;
    n++;
    const l = 2 + rnd() * 5;
    if (n % 3) flat(x, z, x + l, z + 0.35, 0.09, SEA2);
    else
      flat(
        x,
        z,
        x + 0.4,
        z + l * 0.8,
        0.1,
        shade([AMBER, PINK, CYAN][n % 9 === 0 ? 1 : n % 2 ? 0 : 2], 0.55),
        glow,
      );
  }
  // the quays: big slabs
  for (let x = -40; x < coast.sea - 6; x += 12)
    flat(x, 66, x + 11.6, dock.z0 - 0.5, 0.04, x % 24 ? PAVING : shade(PAVING, 0.9));
  // rails of the cranes
  for (const z of [PLAN.craneZ - 5, PLAN.craneZ + 5])
    flat(-14, z - 0.15, 112, z + 0.15, 0.08, STEEL);
  // the park: lawn, a path round the lake, the water with a rim of stone
  flat(-172, -96, -60, -33, 0.04, LAWN);
  flat(-172, -33, station.x0 - 2, -11, 0.04, LAWN);
  disc(lake.x, lake.z, lake.rx + 7.5, lake.rz + 7.5, 0.07, rgbOf(0xa08a78));
  disc(lake.x, lake.z, lake.rx + 5, lake.rz + 5, 0.1, shade(LAWN, 1.15));
  disc(lake.x, lake.z, lake.rx + 0.8, lake.rz + 0.8, 0.13, KERB);
  disc(lake.x, lake.z, lake.rx, lake.rz, 0.16, SEA2);
  disc(lake.x - 4, lake.z + 3, lake.rx * 0.55, lake.rz * 0.5, 0.19, SEA);
  // … and a fountain, lit from below
  for (const [q, h, col] of [
    [1.5, 5, CYAN],
    [2.6, 2.6, TEAL],
  ] as const)
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU;
      const at = frameAt(lake.x, y, lake.z, a);
      glow.poly(
        [at(-0.25, 0.2, 0), at(0.25, 0.2, 0), at(0.18, h, q * 0.6), at(-0.18, h, q * 0.6)],
        shade(col, 0.9),
      );
      glow.poly(
        [at(-0.18, h, q * 0.6), at(0.18, h, q * 0.6), at(0, 0.2, q * 1.7)],
        shade(col, 0.7),
      );
    }
  // the square of the television tower: a lane round it
  disc(tower.x, tower.z, tower.r, tower.r, 0.04, PAVING, 24);
  disc(tower.x, tower.z, tower.lane + 2.6, tower.lane + 2.6, 0.08, ASPHALT, 24);
  disc(tower.x, tower.z, tower.lane - 2.6, tower.lane - 2.6, 0.12, KERB, 24);
  disc(tower.x, tower.z, tower.lane - 3.2, tower.lane - 3.2, 0.15, PAVING, 24);
  // the building site
  disc(PLAN.site.x + 6, PLAN.site.z - 2, 15, 17, 0.04, rgbOf(0x6a5444), 9);
}

/** The television tower: a shaft, a ball with a restaurant, a striped mast. */
function tvTower({ g, glow, y }: LandCtx) {
  const { x, z } = PLAN.tower;
  const at = frameAt(x, y, z);
  const N = 10;
  const pale = rgbOf(0xc8c4e0);
  turned(
    g,
    at,
    [
      [9, 0],
      [9, 3.4],
      [6, 4.6],
      [3.4, 7],
      [2.5, 20],
      [2, 48],
    ],
    N,
    (k) => (k === 1 ? rgbOf(0xff4f9a) : k < 3 ? CONCRETE : shade(pale, 1 - 0.06 * (k % 2))),
  );
  turned(
    glow,
    at,
    [
      [9.06, 0.6],
      [9.06, 2.8],
    ],
    N,
    () => shade(WARM, 0.9),
  );
  for (const v of [14, 24, 34, 42])
    turned(
      glow,
      at,
      [
        [3.05 - v * 0.017, v],
        [3.02 - v * 0.017, v + 0.6],
      ],
      N,
      () => TEAL,
    );
  // the ball
  const R = 6.6,
    V = 52;
  const rings = Array.from({ length: 9 }, (_, i): [number, number] => {
    const a = -Math.PI / 2 + (i / 8) * Math.PI;
    return [Math.cos(a) * R, V + Math.sin(a) * R];
  });
  turned(g, at, rings, 12, (k) => (k % 2 ? rgbOf(0xa8a4cc) : pale));
  turned(
    glow,
    at,
    [
      [R + 0.05, V - 0.9],
      [R + 0.05, V + 0.9],
    ],
    12,
    () => WARM,
  );
  turned(
    glow,
    at,
    [
      [R * 0.95, V + 2.2],
      [R * 0.93, V + 2.9],
    ],
    12,
    () => PINK,
  );
  for (let k = 0; k < 6; k++)
    turned(
      g,
      at,
      [
        [1.3 - k * 0.17, V + 6 + k * 4],
        [1.13 - k * 0.17, V + 10 + k * 4],
      ],
      6,
      () => (k % 2 ? WHITE : rgbOf(0xe03a4a)),
    );
}

/** The station: a hall over the tunnel, a glass roof over the platform, a clock on its front. */
function stationHall({ g, glow, t, y }: LandCtx) {
  const { x0, x1, z0, z1, h, rail, railY } = PLAN.station;
  const at = frameAt(0, y, 0);
  const stone = rgbOf(0x8a6a78),
    trim = rgbOf(0xc89a94);
  const road = 0.4;
  const split = -11.5;
  // the walls along it, the roof over the road
  for (const z of [split, z1]) pane(g, (u, v, w) => at(u, v, w), x0, x1, 0, h, z, stone);
  g.poly([at(x0, h, split), at(x1, h, split), at(x1, h, z1), at(x0, h, z1)], INK);
  // its fronts: open where the tunnel comes out
  for (const [x, way] of [
    [x1, 1],
    [x0, -1],
  ]) {
    const face: At = (u, v, w) => at(x + way * w, v, u);
    const arch = (k: number) => {
      const a = (k / 10) * Math.PI;
      return [Math.cos(a) * (t.wall + 0.5), road + Math.sin(a) ** 0.8 * (TUNNEL_H + 0.2)];
    };
    for (let k = 0; k < 10; k++) {
      const [[u0, v0], [u1, v1]] = [arch(k), arch(k + 1)];
      g.poly([face(u0, v0, 0), face(u0, h, 0), face(u1, h, 0), face(u1, v1, 0)], stone);
      const rim = (u: number, v: number, w: number) => face(u * 1.05, road + (v - road) * 1.06, w);
      glow.poly(
        [face(u0, v0, 0.12), rim(u0, v0, 0.12), rim(u1, v1, 0.12), face(u1, v1, 0.12)],
        k % 2 ? AMBER : WARM,
      );
    }
    const w = t.wall + 0.5;
    for (const [u0, u1] of [
      [split, -w],
      [w, z1],
    ])
      pane(g, face, u0, u1, 0, h, 0, stone);
    for (const u of [split, -w - 0.9, w + 0.1, z1 - 1])
      box(g, face, [u, u + 1, 0, h + 1.5, -0.4, 0.5], trim);
    // the gable with the clock
    g.poly([face(-7, h, 0.1), face(7, h, 0.1), face(4, h + 6, 0.1), face(-4, h + 6, 0.1)], trim);
    const dial = (r: number, o: number, c: RGB, to: Geo) =>
      to.poly(
        Array.from({ length: 12 }, (_, i) => {
          const a = (i / 12) * TAU;
          return face(Math.cos(a) * r, h + 2.6 + Math.sin(a) * r, o);
        }),
        c,
      );
    dial(2.7, 0.2, INK, g);
    dial(2.3, 0.3, rgbOf(0xfff2cc), glow);
    pane(glow, face, -0.12, 0.12, h + 2.6, h + 4.5, 0.4, INK);
    pane(glow, (u, v, o) => face(-way * u, v, o), 0, 1.3, h + 2.5, h + 2.75, 0.4, INK);
    const word = textRows('CITY');
    pixels(
      glow,
      (u, v, o) => face(-way * u, v, o),
      word,
      0.42,
      -word[0].length * 0.21,
      h - 1.1,
      0.35,
      (q) => (q === '#' ? TEAL : null),
    );
  }
  // windows along the south side
  for (let x = x0 + 4; x < x1 - 3; x += 6.6) {
    const face = frameAt(x, y, z1);
    pane(glow, face, -1.7, 1.7, 2, 9, 0.08, shade(AMBER, 0.75));
    for (const u of [-1.75, 0, 1.55]) pane(g, face, u - 0.1, u + 0.25, 2, 9, 0.14, trim);
  }
  // the platform hall: a round roof of glass on ribs, the train stands inside
  const [za, zb] = [z0, split - 0.2];
  const zm = (za + zb) / 2,
    r = (zb - za) / 2;
  const hoop = (x: number, k: number, o = 0) => {
    const a = (k / 8) * Math.PI;
    return at(x, 7 + Math.sin(a) * (r * 0.95 + o), zm + Math.cos(a) * (r + o));
  };
  box(g, at, [x0, x1, 0, 7, za, zb], stone, PAVING);
  for (let x = x0, i = 0; x < x1 - 0.1; x += (x1 - x0) / 6, i++)
    for (let k = 0; k < 8; k++) {
      const e = x + (x1 - x0) / 6;
      const c = shade(k % 2 ? CYAN : WARM, 0.34 + 0.08 * ((i + k) % 3));
      glow.poly([hoop(x, k), hoop(x, k + 1), hoop(e, k + 1), hoop(e, k)], c);
      for (const q of i === 5 ? [x, e - 0.5] : [x])
        g.poly(
          [
            hoop(q, k, 0.25),
            hoop(q, k + 1, 0.25),
            hoop(q + 0.5, k + 1, 0.25),
            hoop(q + 0.5, k, 0.25),
          ],
          trim,
        );
    }
  for (let u = x0 + 4; u < x1 - 2; u += 6.6)
    pane(glow, frameAt(u, y, za, Math.PI), -1.3, 1.3, 2, 5, 0.08, shade(AMBER, 0.7));
  // the railway on its columns, to the house where it ends
  const { end } = PLAN.station;
  box(g, at, [x1 - 0.5, end, railY - 1.1, railY - 0.2, rail - 1.7, rail + 1.7], CONCRETE, INK);
  g.poly(
    [
      at(x1, railY - 1.1, rail - 1.7),
      at(end, railY - 1.1, rail - 1.7),
      at(end, railY - 1.1, rail + 1.7),
      at(x1, railY - 1.1, rail + 1.7),
    ],
    shade(CONCRETE, 0.6),
  );
  for (const z of [rail - 0.9, rail + 0.9])
    box(g, at, [x1, end, railY - 0.2, railY, z - 0.1, z + 0.1], KERB);
  for (let x = x1 + 10; x < end - 3; x += 15) {
    box(g, at, [x - 0.8, x + 0.8, 0, railY - 1.1, rail - 0.7, rail + 0.7], CONCRETE);
    pane(glow, frameAt(x, y, rail + 0.7), -0.6, 0.6, 5.6, 6.2, 0.06, TEAL);
  }
  // the house where the line ends: open to the train
  box(g, at, [end, end + 13, 0, 22, rail - 6, rail + 6], rgbOf(0x4c4a78), INK);
  const mouth: At = (u, v, w) => at(end - w, v, rail + u);
  pane(g, mouth, -2.6, 2.6, railY - 0.2, railY + 4.6, 0.05, INK);
  for (const u of [-2.9, 2.6]) pane(glow, mouth, u, u + 0.3, railY - 0.2, railY + 4.6, 0.1, AMBER);
  pane(glow, mouth, -2.9, 2.9, railY + 4.6, railY + 4.9, 0.1, AMBER);
  windows(
    glow,
    (u, v, w) => at(end + 6.5 + u, v, rail + 6 + w),
    13,
    [2, 21],
    0.07,
    { floor: 3.8, col: 2.6, lit: 0.5, fill: 0.6, c: [WARM, CYAN] },
    rng(3),
  );
}

/** The motorway: a deck with a parapet of light, columns under it, lamps along it. */
function motorway({ g, glow, t, y }: LandCtx) {
  const f = newFrame();
  const at = (s: number, d: number, h: number) => {
    const p = t.toWorld(s, d, h, f);
    return [p.x, p.y, p.z];
  };
  const slab = (a: number, b: number, half: number, k: number) => {
    const deep = (s: number) => Math.min(1.1, Math.max(0.2, t.frame(s, f).y - y - 0.2));
    const [p, q] = [deep(a), deep(b)];
    g.poly(
      [at(a, -half + 1, -p), at(b, -half + 1, -q), at(b, half - 1, -q), at(a, half - 1, -p)],
      shade(CONCRETE, 0.72),
    );
    for (const s of [1, -1]) {
      const d = s * half;
      // (open where the unfinished exit leaves or joins)
      if ([a, b].some((x) => t.across(x, s * (half - 0.4), 'wall'))) continue;
      g.poly(
        [at(a, d, 0.1), at(b, d, 0.1), at(b, d - s, -q), at(a, d - s, -p)],
        k % 2 ? CONCRETE : shade(CONCRETE, 0.9),
      );
      glow.poly(
        [
          at(a, d + s * 0.05, -0.25),
          at(b, d + s * 0.05, -0.25),
          at(b, d + s * 0.05, 0.05),
          at(a, d + s * 0.05, 0.05),
        ],
        k % 2 ? AMBER : shade(PINK, 0.8),
      );
    }
  };
  const up = (s: number) => t.frame(s, f).y - y;
  const STEP = 5;
  for (let s = 0, k = 0; s < t.L; s += STEP, k++)
    if (up(s) > 2.4 && up(s + STEP) > 2.4) slab(s, s + STEP, t.wall + 0.35, k);
  const c = t.cuts[0];
  const s0 = CUT;
  for (let m = 26, k = 0; m < c.len - 24; m += 2, k++)
    if (!((t.flagsAt(s0 + m) | t.flagsAt(s0 + m + 1.9)) & F_GAP))
      slab(s0 + m, s0 + m + 2, c.wall + 0.3, k >> 1);
  // columns: under the middle, where no road is below; the bridge hangs on its ropes there
  /** another road below, or in the way? */
  const blocked = (s: number, r: number) => {
    const o = t.frame(s, newFrame());
    for (let i = 0; i < t.n; i += 3)
      if (t.py[i] < o.y - 3 && Math.hypot(t.px[i] - o.x, t.pz[i] - o.z) < t.wall + r) return true;
    return false;
  };
  const column = (s: number, half: number) => {
    const o = t.frame(s, f);
    const h = o.y - y - 1;
    if (h < 2) return;
    const q = frameAt(o.x, y, o.z, Math.atan2(o.tx, o.tz));
    box(g, q, [-1.1, 1.1, 0, h, -0.8, 0.8], CONCRETE);
    const w = half - 1.4;
    for (const z of [0.9, -0.9])
      g.poly([q(-1.1, h - 2.6, z), q(1.1, h - 2.6, z), q(w, h - 0.2, z), q(-w, h - 0.2, z)], KERB);
    for (const k of [1, -1])
      g.poly(
        [
          q(k * 1.1, h - 2.6, 0.9),
          q(k * 1.1, h - 2.6, -0.9),
          q(k * w, h - 0.2, -0.9),
          q(k * w, h - 0.2, 0.9),
        ],
        shade(CONCRETE, 0.8),
      );
    for (const z of [0.86, -0.86]) pane(glow, q, -0.25, 0.25, 1, Math.max(1.5, h - 3.4), z, TEAL);
  };
  const { from, to } = SPAN;
  for (let s = 8; s < t.L; s += 24) {
    const { z, x } = t.frame(s, f);
    if (up(s) < 2.4 || blocked(s, 2.5) || (x > 80 && z < from && z > to)) continue;
    column(s, t.wall);
  }
  for (const m of [34, c.gap[0] - 3, c.gap[1] + 4, c.len - 30])
    if (!blocked(s0 + m, 1)) column(s0 + m, c.wall + 1);
  // lamps lean over the road from both sides in turn
  for (let s = 20, k = 0; s < t.L; s += 26, k++) {
    if (up(s) < 5.2) continue;
    const side = k % 2 ? 1 : -1;
    // (no lamp where the unfinished exit leaves or joins)
    if (t.across(s, side * t.wall, 'wall')) continue;
    const d = side * (t.wall + 0.45);
    bar(g, at(s, d, -0.6), at(s, d, 6.6), 0.13, STEEL);
    bar(g, at(s, d, 6.6), at(s, d - side * 2.6, 7.2), 0.1, STEEL);
    const p = at(s, d - side * 2.7, 7.05);
    box(
      glow,
      frameAt(p[0], p[1], p[2], Math.atan2(t.frame(s, f).tx, f.tz)),
      [-0.7, 0.7, 0, 0.22, -0.28, 0.28],
      WARM,
    );
  }
  // the exit that nobody finished: bare iron at the edge of the hole, planks, a barrier with lamps
  for (const [m, way] of [
    [c.gap[0], 1],
    [c.gap[1], -1],
  ])
    for (let d = -c.wall + 0.4; d < c.wall; d += 0.95)
      bar(
        g,
        at(s0 + m - way * 0.2, d, -0.55),
        at(s0 + m - way * 0.2, d, -0.55).map(
          (v, i) => v + [f.tx, 0.12, f.tz][i] * way * (1 + ((((d * 7.3) % 1) + 1) % 1)),
        ),
        0.06,
        rgbOf(0xa8583a),
      );
}

/** The main span of the bridge: from the tower in the dock to the one at the start straight (z). */
const SPAN = { from: 112, to: 28, x: 94.6, top: 37, low: 11.5 };

/** The suspension bridge: two red towers, ropes with bulbs, hangers down to the deck. */
function bridge({ g, glow, y, lean }: LandCtx) {
  const { from, to, x, top, low } = SPAN;
  const D = 9.7;
  for (const z of [from, to]) {
    const at = frameAt(x, y, z);
    for (const k of [1, -1]) {
      box(g, at, [k * D - 1.9, k * D + 1.9, 0, 2.2, -2.8, 2.8], CONCRETE);
      box(g, at, [k * D - 1, k * D + 1, 2.2, 20, -1.4, 1.4], BRIDGE, null);
      box(g, at, [k * D - 0.8, k * D + 0.8, 20, top + 1, -1.1, 1.1], BRIDGE);
      box(glow, at, [k * D - 0.35, k * D + 0.35, top + 1, top + 1.7, -0.35, 0.35], WARM);
      for (const w of [1.45, -1.45])
        pane(glow, at, k * D - 0.2, k * D + 0.2, 10, 19, w, shade(AMBER, 0.8));
    }
    for (const [v, h] of [
      [5.6, 1.3],
      [19, 1.8],
      [27, 1.4],
      [35, 1.8],
    ])
      box(g, at, [-D + 0.8, D - 0.8, v, v + h, -0.9, 0.9], shade(BRIDGE, 0.92));
    for (const [v0, v1] of [
      [20.8, 27],
      [28.4, 35],
    ])
      for (const k of [1, -1])
        bar(g, at(-D * k * 0.9, v0, 0), at(D * k * 0.9, v1, 0), 0.3, shade(BRIDGE, 0.8));
  }
  const bulb = (p: P) =>
    box(glow, frameAt(p[0], p[1], p[2]), [-0.16, 0.16, 0, 0.32, -0.16, 0.16], WARM);
  for (const k of [1, -1]) {
    const X = x + k * D;
    const N = 14;
    const rope = (i: number): P => {
      const q = (i / N) * 2 - 1;
      return [X, y + low + (top - low) * q * q, from + ((to - from) * i) / N];
    };
    for (let i = 0; i < N; i++) {
      bar(g, rope(i), rope(i + 1), 0.26, BRIDGE);
      if (!i) continue;
      const p = rope(i);
      bar(g, p, [X, y + 8, p[2]], 0.07, rgbOf(0xffa088));
      if (!lean) bulb(p);
    }
    // the ends: down to the edge of the road, and to a block on the river bank
    for (const [z, h, z1] of [
      [to, 8.6, -7],
      [from, 1.2, 166],
    ]) {
      const point = (i: number): P => [
        X,
        y + top + (h - top) * (i / 6) ** 0.9,
        z + ((z1 - z) * i) / 6,
      ];
      for (let i = 0; i < 6; i++) {
        bar(g, point(i), point(i + 1), 0.26, BRIDGE);
        if (i && !lean) bulb(point(i));
      }
    }
    box(g, frameAt(X, y, 167), [-1.8, 1.8, 0, 3, -2.4, 2.4], CONCRETE);
  }
}

const BOXES = [0xd8483a, 0x2f7fb8, 0xe8a030, 0x3f9a62, 0xb8b4c8, 0x8a4a9a].map(rgbOf);

/** A shipping container. */
function container(g: Geo, at: At, c: RGB) {
  box(g, at, [-3, 3, 0, 2.5, -1.2, 1.2], c, shade(c, 1.15));
  for (const w of [1.23, -1.23])
    for (let u = -2.4; u < 2.6; u += 2.3) pane(g, at, u, u + 0.6, 0.25, 2.3, w, shade(c, 0.72));
}

/** The harbour: container cranes over a ship, stacks on the quay. */
function harbour(c: LandCtx) {
  const { g, glow, y, rnd } = c;
  const yellow = rgbOf(0xffb52e);
  for (const [k, x] of PLAN.cranes.entries()) {
    const at = frameAt(x, y, PLAN.craneZ);
    const col = k % 2 ? rgbOf(0x3aa0c8) : yellow;
    for (const u of [-4.5, 4.5]) {
      for (const w of [-5, 5]) {
        box(g, at, [u - 0.55, u + 0.55, 0.9, 21, w - 0.55, w + 0.55], col);
        box(g, at, [u - 1.2, u + 1.2, 0, 0.9, w - 0.7, w + 0.7], INK);
      }
      box(g, at, [u - 0.4, u + 0.4, 9, 10, -5, 5], col);
      bar(g, at(u, 10, -5), at(u, 20, 5), 0.25, col);
      // the boom: far out over the ship, held by ropes from the peak
      box(g, at, [u * 0.4 - 0.4, u * 0.4 + 0.4, 21, 22.2, -9, 33], col);
      bar(g, at(u * 0.4, 31, 1), at(u * 0.4, 22, 30), 0.14, WHITE);
      bar(g, at(u * 0.4, 31, 1), at(u * 0.4, 22, 16), 0.14, WHITE);
      bar(g, at(u * 0.4, 31, 1), at(u * 0.4, 22, -8), 0.14, WHITE);
      bar(g, at(u, 21, 5), at(u * 0.4, 31, 1), 0.35, col);
      bar(g, at(u, 21, -5), at(u * 0.4, 31, 1), 0.35, col);
    }
    for (const w of [-5, 5]) box(g, at, [-4.5, 4.5, 20, 21, w - 0.4, w + 0.4], col);
    for (let w = -8; w < 33; w += 8) box(g, at, [-1.8, 1.8, 21.3, 21.8, w, w + 0.6], col);
    // the cabin, the hook with a box
    const w = 14 + k * 6;
    box(g, at, [-1.3, 1.3, 18.8, 21, w - 1.5, w + 1.5], WHITE);
    pane(glow, (a, v, o) => at(a, v, w - 1.55 - o), -1, 1, 19.2, 20.4, 0, CYAN);
    const drop = 11 + k * 1.5;
    for (const u of [-1, 1]) bar(g, at(u, 18.8, w), at(u, drop + 2.5, w), 0.06, WHITE);
    const p = at(0, drop, w);
    container(g, frameAt(p[0], p[1], p[2]), BOXES[(k * 2) % 6]);
    for (const u of [-2.6, 2.6]) box(glow, at, [u - 0.3, u + 0.3, 20.8, 21.1, 4.6, 5.6], WARM);
  }
  // the ship: a black hull with a red foot, the bridge at its stern, boxes in rows
  const { x, z, len, w } = PLAN.ship;
  const at = frameAt(x, y, z);
  const [a, b, h] = [-len / 2, len / 2, w / 2];
  const hull = (v0: number, v1: number, col: RGB, out: number) => {
    const ring = (v: number, k: number) => [
      at(a, v, -h + k),
      at(b - 10, v, -h + k),
      at(b + out * (v / 6), v, 0),
      at(b - 10, v, h - k),
      at(a, v, h - k),
    ];
    const [p, q] = [ring(v0, v0 < 1 ? 0.8 : 0), ring(v1, 0)];
    for (let i = 0; i < 5; i++) g.poly([p[i], p[(i + 1) % 5], q[(i + 1) % 5], q[i]], col);
    return q;
  };
  hull(0, 1.4, rgbOf(0xc8403a), 2);
  hull(1.4, 1.9, WHITE, 3);
  g.poly(hull(1.9, 6, rgbOf(0x283058), 4), PAVING);
  box(g, at, [a + 2, a + 9, 6, 17, -h + 1, h - 1], WHITE, rgbOf(0xe0604a));
  for (const v of [7.6, 10.2, 12.8])
    pane(glow, (u, q, o) => at(a + 9 + o, q, -u), -h + 2, h - 2, v, v + 1, 0.08, WARM);
  for (const s of [1, -1])
    for (const v of [7.6, 10.2, 12.8, 15])
      pane(glow, at, a + 3, a + 8, v, v + 1, s * (h - 0.92), v > 14 ? CYAN : WARM);
  box(g, at, [a + 3.5, a + 6.5, 17, 21, -1.6, 1.6], rgbOf(0xff4f9a), INK);
  for (let i = 0; i < 6; i++)
    for (let j = 0; j < 4; j++) {
      const high = 1 + Math.floor(rnd() * (i === 5 ? 2 : 4));
      for (let k = 0; k < high; k++) {
        const p = at(a + 14 + i * 6.3, 6 + k * 2.55, (j - 1.5) * 2.75);
        // (only the outer rows and the top ones are seen)
        const col = BOXES[Math.floor(rnd() * 6)];
        if (j === 0 || j === 3) container(g, frameAt(p[0], p[1], p[2]), col);
        else if (k === high - 1) box(g, frameAt(p[0], p[1], p[2]), [-3, 3, 0, 2.5, -1.2, 1.2], col);
      }
    }
  // stacks: on the quay, by the bend, on the river bank
  const stack = (sx: number, sz: number, turn: number, n: number, high: number) => {
    if (!c.free(sx, sz, 8 + 4)) return;
    for (let j = 0; j < n; j++)
      for (let k = 0; k < high - (j % 2); k++) {
        const p = frameAt(sx, y, sz, turn)(k % 2 ? 0.3 : 0, k * 2.52, (j - (n - 1) / 2) * 2.7);
        container(g, frameAt(p[0], p[1], p[2], turn), BOXES[Math.floor(rnd() * 6)]);
      }
  };
  for (const sx of [-6, 21, 47, 72]) stack(sx, 78.5, Math.PI / 2, 2, 2 + (sx & 1));
  for (let sx = -52; sx < 86; sx += 17)
    stack(sx, 167.5, sx % 2 ? 0 : 0.06, 2, 2 + (Math.abs(sx) % 3 ? 1 : 0));
  for (const [sx, sz] of [
    [-64, 72],
    [-66, 140],
    [-46, 160],
  ])
    stack(sx, sz, 0.8, 2, 3);
}

/** The building site under the exit: a tower crane that swings its load over the hole. */
function site({ g, glow, y }: LandCtx) {
  const { x, z } = PLAN.site;
  const at = frameAt(x, y, z, 0.35);
  const col = rgbOf(0xffc23a);
  box(g, at, [-2.4, 2.4, 0, 1, -2.4, 2.4], CONCRETE);
  const top = 32;
  for (const u of [-0.9, 0.9])
    for (const w of [-0.9, 0.9]) bar(g, at(u, 1, w), at(u, top, w), 0.17, col);
  for (let v = 1, k = 0; v < top - 1; v += 3.1, k++)
    for (const s of [1, -1]) {
      bar(g, at(-0.9 * s, v, 0.9), at(0.9 * s, v + 3.1, 0.9), 0.09, col);
      bar(g, at(0.9, v, -0.9 * s), at(0.9, v + 3.1, 0.9 * s), 0.09, col);
    }
  box(g, at, [0.9, 2.9, top - 3, top - 0.6, -1, 1], WHITE);
  pane(glow, (u, v, o) => at(2.95 + o, v, u), -0.8, 0.8, top - 2.2, top - 1, 0, CYAN);
  const jib = 27;
  for (const w of [-0.6, 0.6]) bar(g, at(-10, top, w), at(jib, top, w), 0.16, col);
  bar(g, at(-10, top + 1.8, 0), at(jib - 4, top + 1.8, 0), 0.14, col);
  for (let u = -10; u < jib - 3; u += 3)
    bar(g, at(u, top, 0.6), at(u + 1.5, top + 1.8, 0), 0.08, col);
  bar(g, at(0, top + 7, 0), at(18, top + 1.8, 0), 0.08, WHITE);
  bar(g, at(0, top + 7, 0), at(-9, top + 1.8, 0), 0.08, WHITE);
  bar(g, at(0, top, 0), at(0, top + 7, 0), 0.3, col);
  box(g, at, [-10.5, -7, top - 2.6, top, -1, 1], CONCRETE);
  // a girder for the exit on the hook
  bar(g, at(17, top, 0), at(17, 23, 0), 0.06, WHITE);
  bar(g, at(17, 23, 0), at(14, 20.4, 0), 0.05, WHITE);
  bar(g, at(17, 23, 0), at(20, 20.4, 0), 0.05, WHITE);
  box(g, at, [12.5, 21.5, 19.6, 20.4, -0.5, 0.5], rgbOf(0xe0604a));
  // girders and planks on the ground
  for (let k = 0; k < 4; k++)
    box(
      g,
      frameAt(x + 6, y, z + 12, 0.4),
      [-4, 4, k * 0.5, k * 0.5 + 0.35, -0.9 + (k % 2) * 0.5, 0.3 + (k % 2) * 0.5],
      k % 2 ? rgbOf(0xe0604a) : rgbOf(0xc89a62),
    );
}

/** The legs of the Ferris wheel and its platform; the wheel itself turns (`live`). */
function wheelLegs({ g, glow, y }: LandCtx) {
  const { x, z, h, r } = PLAN.wheel;
  const at = frameAt(x, y, z);
  box(g, at, [-6, 6, 0, 1, -9, 9], rgbOf(0x5a2a5e), PAVING);
  for (const w of [9.05, -9.05]) pane(glow, at, -6, 6, 0.6, 0.95, w, PINK);
  pane(glow, (u, v, w) => at(-6.05 - w, v, u), -9, 9, 0.6, 0.95, 0, PINK);
  for (const u of [-2.6, 2.6]) {
    for (const w of [-7.5, 7.5]) bar(g, at(u * 1.6, 1, w), at(u * 0.7, h, 0), 0.42, WHITE);
    bar(g, at(u * 1.25, h * 0.45, -4.3), at(u * 1.25, h * 0.45, 4.3), 0.2, WHITE);
  }
  bar(g, at(-2.4, h, 0), at(2.4, h, 0), 0.6, STEEL);
  // the ticket booth
  box(g, at, [-9.5, -7, 0, 3, -r * 0.1, r * 0.1], rgbOf(0xe03a5a), WHITE);
  pane(glow, (u, v, w) => at(-9.55 - w, v, u), -1, 1, 1.2, 2.4, 0, WARM);
}

/** The turning part of the wheel round its axle (along x): two rims, spokes of light. */
function wheelRim(r: number, seats: number) {
  const g = new Geo(),
    glow = new Geo();
  const N = seats * 2;
  const p = (i: number, q: number, u: number): P => {
    const a = (i / N) * TAU;
    return [u, Math.cos(a) * q, Math.sin(a) * q];
  };
  for (let i = 0; i < N; i++) {
    const c = [PINK, AMBER, TEAL, LIME][(i >> 1) % 4];
    for (const u of [-1.5, 1.5]) {
      bar(glow, p(i, r, u), p(i + 1, r, u), 0.17, c);
      bar(g, p(i, r * 0.72, u), p(i + 1, r * 0.72, u), 0.1, WHITE);
    }
    if (i % 2) continue;
    for (const u of [-1.5, 1.5])
      bar(i % 4 ? g : glow, p(i, 0.6, u * 0.8), p(i, r, u), 0.11, i % 4 ? WHITE : shade(c, 0.9));
    bar(g, p(i, r, -1.5), p(i, r, 1.5), 0.1, WHITE);
  }
  return faceted([{ mesh: g }, { mesh: glow, glow: true }])[0];
}

/** A cabin that hangs from the rim. */
function cabin(c: RGB) {
  const g = new Geo(),
    glow = new Geo();
  const at = frameAt(0, 0, 0);
  box(g, at, [-1, 1, -2.6, -1.7, -1.1, 1.1], c);
  box(glow, at, [-0.9, 0.9, -1.7, -0.9, -1, 1], WARM, null);
  box(g, at, [-1.15, 1.15, -0.9, -0.6, -1.25, 1.25], shade(c, 1.2));
  bar(g, [0, -0.6, 0], [0, 0, 0], 0.12, WHITE);
  return faceted([{ mesh: g }, { mesh: glow, glow: true }])[0];
}

/** The back alley: washing and strings of lanterns from wall to wall, pipes, a door with a lamp. */
function alley({ g, glow, t, rnd }: LandCtx) {
  const c = t.cuts[1];
  const s0 = CUT * 2;
  const f = newFrame();
  const at = (m: number, d: number, h: number) => {
    const p = t.toWorld(s0 + m, d, h, f);
    return [p.x, p.y, p.z];
  };
  const W = c.wall + 0.45;
  const [from, to] = [38, c.len - 38];
  // walls behind the barriers, where no house stands close enough
  for (const side of [1, -1])
    for (let m = from - 8, k = 0; m < to + 8; m += 6, k++) {
      const h = 5 + (k % 3) * 0.8;
      if ([m, m + 6].some((x) => !offRoad(t, at(x, side * (W + 0.4), 0), 0.8))) continue;
      const [a, b] = [side * W, side * (W + 0.35)];
      const col = shade(BRICKS[k % 4], 0.85);
      g.poly([at(m, a, -0.4), at(m + 6, a, -0.4), at(m + 6, a, h), at(m, a, h)], col);
      g.poly([at(m, a, h), at(m + 6, a, h), at(m + 6, b, h), at(m, b, h)], KERB);
      g.poly([at(m, b, -0.4), at(m + 6, b, -0.4), at(m + 6, b, h), at(m, b, h)], col);
      for (const x of [m, m + 6])
        g.poly([at(x, a, -0.4), at(x, b, -0.4), at(x, b, h), at(x, a, h)], col);
      const i = side * (W - 0.05);
      const patch = (m0: number, m1: number, h0: number, h1: number, q: RGB, to2 = g) =>
        to2.poly([at(m0, i, h0), at(m1, i, h0), at(m1, i, h1), at(m0, i, h1)], q);
      if ((k + (side > 0 ? 0 : 1)) % 3 === 0) {
        patch(m + 2, m + 3.6, 0, 2.6, INK);
        patch(m + 2.1, m + 3.5, 2.8, 3.1, [AMBER, TEAL, PINK][k % 3], glow);
      } else if (k % 3 === 1) {
        // somebody painted the wall
        const q = [PINK, TEAL, LIME, AMBER][k % 4];
        patch(m + 1, m + 4.6, 1, 1.6, shade(q, 0.8));
        patch(m + 1.6, m + 3.8, 1.6, 2.4, shade(q, 0.8));
        patch(m + 2.2, m + 2.8, 1.8, 2.2, INK);
      } else patch(m + 4.6, m + 4.9, 0, h, STEEL);
    }
  // from wall to wall: washing, and lanterns
  for (let m = from, k = 0; m < to; m += 7, k++) {
    const h = 5 + (k % 2) * 0.8;
    const sag = (q: number) => h - 0.7 * (1 - q * q);
    const N = 6;
    for (let i = 0; i < N; i++) {
      const [a, b] = [-1 + (i * 2) / N, -1 + ((i + 1) * 2) / N];
      bar(g, at(m, a * W, sag(a)), at(m, b * W, sag(b)), 0.03, WHITE);
      if (i === N - 1) continue;
      const p = at(m, b * W, sag(b) - 0.5);
      if (k % 2)
        box(
          glow,
          frameAt(p[0], p[1], p[2], 0.4),
          [-0.2, 0.2, 0, 0.42, -0.2, 0.2],
          [PINK, AMBER, TEAL][i % 3],
        );
      else {
        const col = AWNINGS[Math.floor(rnd() * 5)];
        const [e, w, l] = [b * W, 0.42, 0.8 + rnd() * 0.5];
        g.poly(
          [
            at(m, e - w, sag(b)),
            at(m, e + w, sag(b)),
            at(m, e + w * 0.9, sag(b) - l),
            at(m, e - w * 0.9, sag(b) - l),
          ],
          shade(i % 2 ? WHITE : col, 0.9),
        );
      }
    }
  }
}

/** A holiday poster on a scaffold, cut in strips: whoever drives at it is through. */
const POSTER = [
  'ssssssssssss',
  'sssssssyysss',
  'ppppppyyyypp',
  'ppgggpyyyypp',
  'pgggggppyypp',
  'oogtgooooooo',
  'oootoooooooo',
  'wwwtwwwwwwww',
  'wwbbbbwwwfww',
  'bbbbbbbbwwww',
  'bbbbbbbbbbww',
];
const PAINT: Record<string, RGB> = {
  s: rgbOf(0x5a3fb0),
  p: rgbOf(0xff5f8f),
  o: rgbOf(0xff9a4a),
  y: rgbOf(0xffe06a),
  g: rgbOf(0x35c06a),
  t: rgbOf(0x7a4a34),
  w: rgbOf(0x2fc4d8),
  b: rgbOf(0xffe2a0),
  f: rgbOf(0xf4f0ff),
};

function curtain({ g, glow, t, at, half, rnd }: Mouth) {
  const H = 6.4,
    cols = POSTER[0].length;
  const w = (2 * half) / cols;
  const row = (H - 0.15) / POSTER.length;
  for (let i = 0; i < cols; i++) {
    // every strip hangs a little otherwise; the light of the alley shines through between them
    const m = (i % 2) * 0.22,
      low = rnd() * 0.35;
    const d = half - i * w;
    for (let k = 0; k < POSTER.length;) {
      let e = k + 1;
      while (e < POSTER.length && POSTER[e][i] === POSTER[k][i]) e++;
      const [v1, v0] = [H - k * row, e === POSTER.length ? 0.1 + low : H - e * row];
      g.poly(
        [
          at(m, d - 0.03, v1),
          at(m, d - w + 0.03, v1),
          at(m, d - w + 0.03, v0),
          at(m, d - 0.03, v0),
        ],
        PAINT[POSTER[k][i]],
      );
      k = e;
    }
  }
  // the house it hangs on: its gate is behind the poster, its walls go on as far as the road lets them
  const brick = BRICKS[0];
  const top = H + 5.5;
  const wall = (d0: number, d1: number, v0: number, v1: number) =>
    g.poly([at(0.7, d0, v0), at(0.7, d1, v0), at(0.7, d1, v1), at(0.7, d0, v1)], brick);
  wall(-half - 0.3, half + 0.3, H, top);
  for (const side of [1, -1]) {
    let d = half + 0.3;
    while (d < half + 11 && offRoad(t, at(0.7, side * (d + 1.2), 0), 0.8)) d += 1;
    wall(side * (half + 0.3), side * d, -0.4, top);
    g.poly(
      [
        at(0.7, side * d, -0.4),
        at(6, side * d, -0.4),
        at(6, side * d, top),
        at(0.7, side * d, top),
      ].filter((q) => offRoad(t, q, 0)),
      shade(brick, 0.8),
    );
    for (let u = half + 1.6; u < d - 1.4; u += 3)
      for (const v of [2, 7.6]) {
        const lit = rnd() < 0.7 ? WARM : AMBER;
        glow.poly(
          [
            at(0.62, side * u, v),
            at(0.62, side * (u + 1.4), v),
            at(0.62, side * (u + 1.4), v + 2),
            at(0.62, side * u, v + 2),
          ],
          shade(lit, 0.9),
        );
      }
    g.poly(
      [
        at(0.4, 0, top),
        at(0.4, side * d, top),
        at(0.4, side * d, top + 0.7),
        at(0.4, 0, top + 0.7),
      ],
      shade(brick, 1.5),
    );
  }
  for (const u of [-2.6, 0, 2.6])
    glow.poly(
      [
        at(0.62, u - 0.7, 8.4),
        at(0.62, u + 0.7, 8.4),
        at(0.62, u + 0.7, 10.4),
        at(0.62, u - 0.7, 10.4),
      ],
      u ? WARM : PINK,
    );
  // the scaffold round it, one lamp of its row is dark
  for (const d of [-half - 0.1, half + 0.1])
    bar(g, at(-0.1, d, -0.3), at(-0.1, d, H + 1.2), 0.14, STEEL);
  bar(g, at(-0.1, -half - 0.1, H + 0.1), at(-0.1, half + 0.1, H + 0.1), 0.12, STEEL);
  bar(g, at(0.4, -half - 0.1, H + 0.7), at(-0.1, half + 0.1, H + 0.7), 0.08, STEEL);
  for (const [i, k] of [-0.75, -0.25, 0.25, 0.75].entries()) {
    const [a, b] = [at(-0.1, k * half, H + 0.1), at(-1, k * half, H + 0.9)];
    bar(g, a, b, 0.05, STEEL);
    if (i !== 2) box(glow, frameAt(b[0], b[1], b[2]), [-0.3, 0.3, -0.15, 0.1, -0.3, 0.3], WARM);
  }
}

function shapes(c: LandCtx) {
  const { t } = c;
  ground(c);
  const blocks = blocksOf(t);
  let signs = 0,
    n = 0;
  for (const b of blocks) {
    if (c.lean && b.far && b.seed % 3 === 0) continue;
    building(c, b);
    // neon in the canyon and at the interchange
    if (!b.far && b.h > 18 && b.z < -88 && b.kind !== 'round' && b.kind !== 'brick' && n++ % 3 < 2)
      neonSign(c, b, signs++);
  }
  tvTower(c);
  stationHall(c);
  motorway(c);
  bridge(c);
  harbour(c);
  site(c);
  wheelLegs(c);
  alley(c);
}

/** One carriage of the train, its nose along +x. */
function carriage(end: number) {
  const g = new Geo(),
    glow = new Geo();
  const at = frameAt(0, 0, 0);
  const red = rgbOf(0xe8483e);
  box(g, at, [-6.2, 6.2, 0.3, 1.4, -1.45, 1.45], red);
  box(g, at, [-6.2, 6.2, 1.4, 3.5, -1.4, 1.4], WHITE, STEEL);
  for (const s of [1, -1]) {
    const face: At = (u, v, w) => at(u * s, v, s * (1.42 + w));
    pane(glow, face, -5.6, -1.2, 1.7, 2.9, 0.05, WARM);
    pane(glow, face, 1.2, 5.6, 1.7, 2.9, 0.05, WARM);
    pane(g, face, -0.8, 0.8, 0.5, 3, 0.05, red);
  }
  if (end) {
    const nose: At = (u, v, w) => at(end * (6.2 + w), v, u);
    pane(g, nose, -1.2, 1.2, 1.7, 3.1, 0.05, INK);
    for (const u of [-1, 0.7]) pane(glow, nose, u, u + 0.35, 0.8, 1.15, 0.06, WARM);
  }
  return faceted([{ mesh: g }, { mesh: glow, glow: true }])[0];
}

function live({ root, mat, t, lean }: Parameters<NonNullable<Land['live']>>[0]): LandLive {
  const all = new Container3D();
  root.addChild(all);
  const y = t.minY - 0.4;
  const { station } = PLAN;
  // the train: out of the hall, into the house at the end of the line, and back
  const cars = [1, 0, -1].map((end) => {
    const m = new Mesh3D({ geometry: carriage(end), material: mat });
    all.addChild(m);
    return m;
  });
  // (it stands wholly out of sight at both ends)
  const [a, b] = [station.x1 - 21, station.end + 21];
  // the Ferris wheel: its cabins hang straight down
  const { wheel } = PLAN;
  const SEATS = 10;
  const rim = new Mesh3D({ geometry: wheelRim(wheel.r, SEATS), material: mat });
  rim.position.set(wheel.x, y + wheel.h, wheel.z);
  all.addChild(rim);
  const looks = [PINK, AMBER, TEAL, LIME].map((c) => cabin(shade(c, 0.85)));
  const cabins = Array.from({ length: SEATS }, (_, i) => {
    const m = new Mesh3D({ geometry: looks[i % 4], material: mat });
    all.addChild(m);
    return m;
  });
  const turn = (a: number) => {
    rotate(rim, a, 0, 0);
    cabins.forEach((m, i) => {
      const q = a + (i / SEATS) * TAU;
      m.position.set(wheel.x, y + wheel.h + Math.cos(q) * wheel.r, wheel.z + Math.sin(q) * wheel.r);
    });
  };
  /** the lamps for aeroplanes: two groups that take turns */
  const lamps = [new Geo(), new Geo()];
  const lamp = (x: number, h: number, z: number, r: number, k: number) =>
    turned(
      lamps[k % 2],
      frameAt(x, y + h, z),
      [
        [0, -r],
        [r, 0],
        [0, r],
      ],
      5,
      () => RED,
    );
  const { tower, cranes, craneZ, site: hole } = PLAN;
  lamp(tower.x, 82.6, tower.z, 0.9, 0);
  for (const s of [-1, 1]) lamp(tower.x + s * 6.9, 52, tower.z, 0.45, 1);
  lamp(hole.x, 39.4, hole.z, 0.5, 1);
  cranes.forEach((x, k) => {
    lamp(x, 31.5, craneZ + 1, 0.5, k);
    lamp(x, 22.6, craneZ + 33, 0.4, k + 1);
  });
  for (const [k, q] of blocksOf(t).entries())
    if (q.h > 40 && q.kind !== 'deco')
      lamp(q.x, q.h + (q.kind === 'round' ? 11.4 : 3), q.z, 0.5, k);
  const lights = lamps.map((g) => {
    const m = new Mesh3D({ geometry: faceted([{ mesh: g, glow: true }])[0], material: mat });
    all.addChild(m);
    return m;
  });
  // cars on the far bank: beads of light, white one way and red the other
  const beads = [WARM, RED].map((c, k) => {
    const g = new Geo();
    for (let i = 0; i < 14; i++)
      for (const d of [0, 1.3])
        box(g, frameAt(i * 32 + (i % 3) * 7, 0, 0), [0, 0.5, 0, 0.4, d, d + 0.5], c);
    const m = new Mesh3D({ geometry: faceted([{ mesh: g, glow: true }])[0], material: mat });
    m.position.set(0, y + 1.2, PLAN.coast.bank + 3 + k * 4);
    all.addChild(m);
    return m;
  });
  // (the race starts with the train on its way)
  let time = 9;
  const tick = (dt: number) => {
    time += dt;
    // there and back in 40 s, a stop at either end
    const q = (time / 40) % 1;
    const k = q < 0.5 ? q * 2 : 2 - q * 2;
    const u = Math.min(1, Math.max(0, (k - 0.1) / 0.8));
    const x = a + (b - a) * u * u * (3 - 2 * u);
    cars.forEach((m, i) => {
      const at = x + (1 - i) * 12.8;
      m.position.set(at, y + station.railY, station.rail);
      m.visible = at > station.x1 - 5 && at < station.end + 5.5;
    });
    turn(time * 0.16);
    lights.forEach((m, i) => (m.visible = (time * 0.8 + i * 0.5) % 1 < 0.6));
    if (!lean)
      beads.forEach(
        (m, i) =>
          (m.position.x = t.box.x0 - 90 + (i ? -((time * 9) % 60) : ((time * 9) % 60) - 60)),
      );
  };
  tick(0);
  return { tick, destroy: () => all.destroy({ children: true }) };
}

/** Skyline */
export const city: Land = { shapes, curtain, live, ownPillars: true };
