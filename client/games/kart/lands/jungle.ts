/**
 * Dschungeltempel: the jungle as meshes – trees whose crowns meet over the road, ferns, bananas,
 * mushrooms, the cliff with the stone face that spits the waterfall (behind it: the secret way), the
 * rope bridge over the gorge and the stepped pyramid that the road goes through.
 * shared/games/kart/lands/jungle.ts says where they are, and places the models.
 */
import { Geo, Mesh3D, rgbOf, shade, type RGB } from '/js/common/3d/index.js';
import { bridgeOf, CAVE, cliffOf, RIVER, templeOf } from '/shared/games/kart/lands/jungle.js';
import { CUT, DS, newFrame, type Track } from '/shared/games/kart/track.js';
import { TUNNEL_H } from '../tunnels.js';
import type { Land, LandCtx, Mouth } from './index.js';

type V3 = number[];
/** a point of a thing: x to its left, y up, z out of its front → world */
type On = (x: number, y: number, z: number) => V3;

const TAU = Math.PI * 2;
const STONE = [rgbOf(0x9a9a80), rgbOf(0x8b8c74), rgbOf(0xa6a58a)];
const ROCK = [rgbOf(0x857c64), rgbOf(0x6a6a58), rgbOf(0x9a9074)];
const MOSS = [rgbOf(0x5f9440), rgbOf(0x4d8238), rgbOf(0x73a648)];
const DARK = rgbOf(0x1c1a20),
  GOLD = rgbOf(0xffd23f),
  RED = rgbOf(0xc8442e),
  JADE = rgbOf(0x2fb39a),
  IVORY = rgbOf(0xf4ecd0),
  FIRE = rgbOf(0xff9a2a),
  WOOD = rgbOf(0x8a5a30),
  ROPE = rgbOf(0xd8b878);
const WATER = [rgbOf(0x2fa8c0), rgbOf(0x3ab6cc)],
  FALL = [rgbOf(0x6fd4ea), rgbOf(0x8fe2f2), rgbOf(0x54c2de)],
  FOAM = rgbOf(0xf2fdff);

/** a block in the axes of `on` (its foot is never seen) */
function block(g: Geo, on: On, [x0, y0, z0]: V3, [x1, y1, z1]: V3, c: RGB, top = shade(c, 1.12)) {
  const q = (a: V3, b: V3, d: V3, e: V3, k: RGB) =>
    g.poly([on(...p3(a)), on(...p3(b)), on(...p3(d)), on(...p3(e))], k);
  q([x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], top);
  q([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], c);
  q([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], shade(c, 0.9));
  q([x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], shade(c, 0.84));
  q([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], shade(c, 0.8));
}
const p3 = (p: V3) => p as [number, number, number];

/** a thin post or rope from a to b */
function stick(g: Geo, a: V3, b: V3, r: number, c: RGB) {
  const [dx, dy, dz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const flat = Math.hypot(dx, dz);
  // three sides are enough: one axis level, one across both
  const u = flat > 1e-3 ? [-dz / flat, 0, dx / flat] : [1, 0, 0];
  const l = Math.hypot(flat, dy) || 1;
  const v = [(dy * u[2] - dz * u[1]) / l, (dz * u[0] - dx * u[2]) / l, (dx * u[1] - dy * u[0]) / l];
  const at = (p: V3, k: number) => {
    const w = (k / 3) * TAU + 0.5;
    const [s, q] = [Math.sin(w) * r, Math.cos(w) * r];
    return [0, 1, 2].map((i) => p[i] + u[i] * s + v[i] * q);
  };
  for (let k = 0; k < 3; k++)
    g.poly([at(a, k), at(b, k), at(b, k + 1), at(a, k + 1)], shade(c, 0.8 + 0.14 * k));
}

/** the axes of something that stands at a point and looks where `turn` says (as the models do) */
const facing = (x: number, y: number, z: number, turn: number, s = 1): On => {
  const [c, q] = [Math.cos(turn) * s, Math.sin(turn) * s];
  return (a, b, d) => [x + a * c + d * q, y + b * s, z - a * q + d * c];
};

// ------------------------------------------------------------------ plants

type Rnd = () => number;
const pick = <T>(rnd: Rnd, list: readonly T[]) => list[Math.floor(rnd() * list.length)];
const LEAF = [0x358a30, 0x47a038, 0x287834, 0x5fae3c].map(rgbOf);
const DEEP = [0x276b34, 0x1f5c32, 0x2f7a38].map(rgbOf);
const BOG = [0x3f8a5a, 0x2c7458, 0x5a9a4a].map(rgbOf);

/** a dome of leaves */
function crown(g: Geo, x: number, y: number, z: number, r: number, h: number, c: RGB, a: number) {
  const N = 5;
  const p = (i: number, q: number, up: number) => {
    const w = a + (i / N) * TAU;
    return [x + Math.cos(w) * r * q, y + up, z + Math.sin(w) * r * q];
  };
  for (let i = 0; i < N; i++) {
    const k = 0.84 + 0.1 * ((i * 2) % 3);
    g.poly([p(i, 1, 0), p(i + 1, 1, 0), p(i + 1, 0.7, h * 0.72), p(i, 0.7, h * 0.72)], shade(c, k));
    g.poly([p(i, 0.7, h * 0.72), p(i + 1, 0.7, h * 0.72), [x, y + h, z]], shade(c, k * 1.16));
    g.poly([p(i, 1, 0), p(i + 1, 1, 0), [x, y - h * 0.3, z]], shade(c, k * 0.6));
  }
}

/** A tree of the rain forest: roots like walls, a long trunk, flat crowns, lianas. */
function jungleTree(g: Geo, x: number, y: number, z: number, s: number, rnd: Rnd, leaf = LEAF) {
  const bark = pick(rnd, [rgbOf(0x7a5a40), rgbOf(0x6b5a44), rgbOf(0x8a6a4a)]);
  const a = rnd() * TAU,
    h = (10.5 + rnd() * 2.5) * s;
  const [tx, tz] = [x + Math.cos(a) * 0.9 * s, z + Math.sin(a) * 0.9 * s];
  const N = 4;
  for (let i = 0; i < N; i++) {
    const [w0, w1] = [a + (i / N) * TAU, a + ((i + 1) / N) * TAU];
    const p = (w: number, r: number, cx: number, cz: number, up: number) => [
      cx + Math.cos(w) * r * s,
      y + up,
      cz + Math.sin(w) * r * s,
    ];
    g.poly(
      [
        p(w0, 0.62, x, z, -1),
        p(w1, 0.62, x, z, -1),
        p(w1, 0.34, tx, tz, h),
        p(w0, 0.34, tx, tz, h),
      ],
      shade(bark, 0.8 + 0.08 * i),
    );
    if (i % 2 === 0)
      g.poly(
        [p(w0, 2, x, z, -0.6), p(w0, 0.2, x, z, 3 * s), p(w0, 0.2, x, z, -0.6)],
        shade(bark, 0.9),
      );
  }
  crown(g, tx, y + h - 0.6 * s, tz, (3.7 + rnd()) * s, 3 * s, pick(rnd, leaf), a);
  for (let i = 0; i < (rnd() < 0.4 ? 2 : 1); i++) {
    const w = a + 1.6 + i * 2.4;
    const o = (2.4 + rnd()) * s;
    const [cx, cz] = [tx + Math.cos(w) * o, tz + Math.sin(w) * o];
    const cy = y + h - (1.6 + i * 1.3) * s;
    crown(g, cx, cy, cz, (2.5 + rnd() * 0.9) * s, 2.1 * s, pick(rnd, leaf), w);
    // a liana hangs from it
    const l = (2.5 + rnd() * 3) * s;
    g.poly(
      [
        [cx - 0.12, cy, cz],
        [cx + 0.12, cy, cz],
        [cx + 0.3, cy - l, cz + 0.2],
      ],
      shade(DEEP[1], 1.1),
    );
  }
}

/** Far away a trunk and one crown will do. */
function farTree(g: Geo, x: number, y: number, z: number, s: number, rnd: Rnd) {
  g.cone(x, y - 1, z, 0.7 * s, 0.4 * s, 9 * s, 3, rgbOf(0x6b5a44), rnd() * 3);
  crown(g, x, y + 7 * s, z, 4.4 * s, 3.8 * s, pick(rnd, DEEP), rnd() * 6);
}

/** Long leaves in a ring: a fern, a palm's top, a banana (`w`: how wide, `up`: how steep). */
function fronds(
  g: Geo,
  [x, y, z]: V3,
  n: number,
  l: number,
  w: number,
  up: number,
  c: RGB,
  a: number,
) {
  for (let i = 0; i < n; i++) {
    const t = a + (i / n) * TAU;
    const [cx, cz] = [Math.cos(t), Math.sin(t)];
    const p = (o: number, h: number, side: number) => [
      x + (cx * o - cz * side) * l,
      y + h * l,
      z + (cz * o + cx * side) * l,
    ];
    const k = i % 2 ? 1 : 0.86;
    g.poly([p(0, 0, 0), p(0.55, up, -w), p(0.55, up, w)], shade(c, k));
    g.poly([p(0.55, up, -w), p(1, up * 0.35 - 0.1, 0), p(0.55, up, w)], shade(c, k * 0.86));
  }
}

function palm(g: Geo, x: number, y: number, z: number, s: number, rnd: Rnd) {
  const bark = rgbOf(0xa9743c),
    a = rnd() * TAU;
  const at = (u: number): V3 => [
    x + Math.cos(a) * 1.6 * s * u * u,
    y + 6 * s * u - 0.4,
    z + Math.sin(a) * 1.6 * s * u * u,
  ];
  for (let k = 0; k < 3; k++)
    stick(g, at(k / 3), at((k + 1) / 3), (0.3 - k * 0.05) * s, shade(bark, k % 2 ? 1 : 0.86));
  const top = at(1);
  fronds(g, top, 7, 3.2 * s, 0.14, 0.18, pick(rnd, LEAF), a);
}

function banana(g: Geo, x: number, y: number, z: number, s: number, rnd: Rnd) {
  const a = rnd() * TAU;
  stick(g, [x, y - 0.3, z], [x, y + 1.9 * s, z], 0.2 * s, rgbOf(0x8aa04a));
  fronds(g, [x, y + 1.8 * s, z], 6, 2 * s, 0.17, 0.42, pick(rnd, [LEAF[1], LEAF[3]]), a);
  // the fruit
  const [bx, bz] = [x + Math.cos(a) * 0.55 * s, z + Math.sin(a) * 0.55 * s];
  g.cone(bx, y + 0.95 * s, bz, 0.4 * s, 0.18 * s, 0.8 * s, 4, GOLD, a);
}

/** big leaves on stalks, and maybe a flower between them */
function broadleaf(g: Geo, x: number, y: number, z: number, s: number, rnd: Rnd, leaf: RGB[]) {
  const a = rnd() * TAU;
  for (let i = 0; i < 4; i++) {
    const w = a + i * 1.6,
      up = (0.7 + 0.35 * (i % 2)) * s;
    const [cx, cz] = [Math.cos(w), Math.sin(w)];
    const p = (o: number, h: number, side: number) => [
      x + (cx * o - cz * side) * s,
      y + h,
      z + (cz * o + cx * side) * s,
    ];
    g.poly(
      [p(0.1, 0, 0), p(0.6, up, -0.42), p(1.25, up * 0.75, 0), p(0.6, up, 0.42)],
      shade(leaf[i % leaf.length], 0.9 + 0.1 * (i % 2)),
    );
  }
}

function flower(g: Geo, x: number, y: number, z: number, s: number, rnd: Rnd) {
  const c = pick(rnd, [rgbOf(0xff4f9a), rgbOf(0xff7a2a), rgbOf(0xffd23f), rgbOf(0xd05aff)]);
  const a = rnd() * TAU;
  stick(g, [x, y - 0.2, z], [x, y + 0.9 * s, z], 0.05 * s, LEAF[2]);
  fronds(g, [x, y + 0.8 * s, z], 4, 0.75 * s, 0.3, 0.4, c, a);
}

function mushroom(g: Geo, glow: Geo, x: number, y: number, z: number, s: number, rnd: Rnd) {
  const c = pick(rnd, [rgbOf(0xe0503c), rgbOf(0xa050d0), rgbOf(0x2fb39a), rgbOf(0xf08a30)]);
  const a = rnd() * TAU,
    N = 6;
  g.cone(x, y - 0.3, z, 0.42 * s, 0.26 * s, 2 * s, 4, IVORY, a);
  const p = (i: number, r: number, h: number) => [
    x + Math.cos(a + (i / N) * TAU) * r * s,
    y + h * s,
    z + Math.sin(a + (i / N) * TAU) * r * s,
  ];
  for (let i = 0; i < N; i++) {
    const k = 0.84 + 0.08 * (i % 3);
    g.poly(
      [p(i, 1.35, 1.5), p(i + 1, 1.35, 1.5), p(i + 1, 0.75, 2.25), p(i, 0.75, 2.25)],
      shade(c, k),
    );
    g.poly([p(i, 0.75, 2.25), p(i + 1, 0.75, 2.25), [x, y + 2.5 * s, z]], shade(c, k * 1.1));
    g.poly([p(i, 1.35, 1.5), p(i + 1, 1.35, 1.5), [x, y + 1.65 * s, z]], shade(IVORY, 0.72));
    // spots that glow a little
    if (i % 2 === 0)
      glow.poly([p(i + 0.3, 1.22, 1.72), p(i + 0.7, 1.22, 1.72), p(i + 0.5, 0.94, 2.08)], IVORY);
  }
}

/** a bowl of fire on a stone post */
function fire(g: Geo, glow: Geo, [x, y, z]: V3, s: number) {
  g.cone(x, y, z, 0.3 * s, 0.6 * s, 0.5 * s, 5, STONE[1]);
  glow.cone(x, y + 0.45 * s, z, 0.46 * s, 0, 1.3 * s, 4, FIRE, 0.4);
  glow.cone(x, y + 0.45 * s, z, 0.26 * s, 0, 0.8 * s, 3, GOLD);
}

/** One of the old stone heads: a painted helmet, wide eyes, broad nose, thick lips, moss. */
function stoneHead(g: Geo, on: On, c: RGB) {
  block(g, on, [-1.35, -0.8, -1.2], [1.35, 2.7, 0.9], c);
  block(g, on, [-1.5, 2.2, -1.35], [1.5, 2.75, 1.15], RED);
  block(g, on, [-1.35, 2.75, -1.2], [1.35, 3.5, 0.95], shade(c, 0.88), MOSS[0]);
  block(g, on, [-0.5, 2.7, 0.9], [0.5, 3.8, 1.25], JADE);
  block(g, on, [-0.45, 0.95, 0.85], [0.45, 2, 1.5], shade(c, 1.1));
  block(g, on, [-0.9, 0.5, 0.85], [0.9, 0.78, 1.3], shade(c, 0.72));
  block(g, on, [-0.8, 0.14, 0.85], [0.8, 0.44, 1.2], shade(c, 0.78));
  for (const side of [1, -1]) {
    const q = (x: number, y: number, z = 0.95) => on(side * x, y, z);
    g.poly([q(0.5, 1.4), q(1.2, 1.5), q(1.2, 1.9), q(0.5, 2)], IVORY);
    g.poly([q(0.68, 1.42, 1), q(0.98, 1.46, 1), q(0.98, 1.93, 1), q(0.68, 1.97, 1)], DARK);
    block(g, on, [side * 1.35, 0.7, -0.5], [side * 1.75, 1.9, 0.3], GOLD);
  }
}

// ------------------------------------------------------------------ water

/** Water that falls: the middle of its lip, how wide, to where it falls. */
interface Fall {
  /** left end and right end of the lip */
  a: V3;
  b: V3;
  /** out of the rock: which way the water bulges */
  out: [number, number];
  foot: number;
}

/** the streaks in the falls repeat after this many metres */
const BEAT = 3.2;

/** The falls of the cliff's flank and of the pool (the one over the secret way: `mouthFall`). */
function fallsOf(t: Track): Fall[] {
  const list: Fall[] = [];
  const f = newFrame();
  // out of the flank, where the road goes round it
  const cliff = cliffOf(t);
  for (const [i, top] of [
    [7, 17.5],
    [12, 13],
  ]) {
    const [p, q] = [cliff[i], cliff[i + 1]];
    const at = (x: typeof p) => t.toWorld(CUT + x.m, -(x.right + 0.35), 0, f);
    const [a, b] = [at(p), at(q)];
    const l = Math.hypot(b.x - a.x, b.z - a.z);
    t.frame(CUT + p.m, f);
    list.push({
      a: [a.x, a.y + top, a.z],
      b: [b.x, b.y + top, b.z],
      out: [((b.z - a.z) / l) * -1, (b.x - a.x) / l],
      foot: a.y - 0.4,
    });
    const o = list[list.length - 1];
    if (o.out[0] * f.bx + o.out[1] * f.bz > 0) o.out = [-o.out[0], -o.out[1]];
  }
  // into the pool under the jump
  const c = t.cuts[2];
  const s = CUT * 3 + (c.gap[0] + c.gap[1]) / 2;
  t.frame(CUT * 3 + c.gap[0] - 2, f);
  const [bx, bz, tx, tz] = [f.bx, f.bz, f.tx, f.tz];
  const mid = t.frame(s, newFrame());
  const [x, z] = [mid.x + bx * 11.6, mid.z + bz * 11.6];
  list.push({
    a: [x + tx * 4.5, f.y + 1.1, z + tz * 4.5],
    b: [x - tx * 4.5, f.y + 1.1, z - tz * 4.5],
    out: [-bx, -bz],
    foot: POOL_Y,
  });
  return list;
}

/** the water of the pool under the jump: this high (m; the road beside it: 0) */
const POOL_Y = -2.6;

/** The one that hides the secret way: out of the mouth of the stone face. */
function mouthFall(t: Track): Fall {
  const f = newFrame();
  const m = CUT + cliffOf(t)[0].m - 3.1;
  const [a, b] = [1, -1].map((side) => {
    const p = t.toWorld(m, side * 4.7, LIP, f);
    return [p.x, p.y, p.z];
  });
  return { a, b, out: [-f.tx, -f.tz], foot: f.y };
}
/** the height of its lip over the road (m) */
const LIP = 11;

/** the sheet of water: strips in three blues, foam at its lip and its foot */
function sheet(glow: Geo, f: Fall, rnd: Rnd, foam = 1) {
  const w = Math.hypot(f.b[0] - f.a[0], f.b[2] - f.a[2]);
  const N = Math.max(4, Math.round(w / 0.9));
  const at = (u: number, y: number, o: number) => [
    f.a[0] + (f.b[0] - f.a[0]) * u + f.out[0] * o,
    y,
    f.a[2] + (f.b[2] - f.a[2]) * u + f.out[1] * o,
  ];
  const top = f.a[1];
  for (let i = 0; i < N; i++) {
    const o = 0.12 + rnd() * 0.25;
    const [u, v] = [i / N, (i + 1.02) / N];
    const c = FALL[Math.floor(rnd() * 3)];
    const knee = top - 1.2;
    glow.poly([at(u, top, -0.6), at(v, top, -0.6), at(v, knee, o), at(u, knee, o)], shade(c, 1.1));
    glow.poly(
      [at(u, knee, o), at(v, knee, o), at(v, f.foot, o + 0.25), at(u, f.foot, o + 0.25)],
      c,
    );
    // foam that boils at the foot (nothing that looks hard in front of the secret way)
    const h = 0.5 + rnd() * 0.8;
    if (i % 2 === 0) {
      const p = at((u + v) / 2, f.foot, 0.9);
      glow.cone(p[0], p[1] - 0.1, p[2], 0.8 * foam, 0.3 * foam, h * foam, 5, FOAM, rnd() * 3);
    }
  }
}

/** white streaks in front of the sheets, that move down by one BEAT and start again */
function streaks(g: Geo, f: Fall, rnd: Rnd) {
  const w = Math.hypot(f.b[0] - f.a[0], f.b[2] - f.a[2]);
  const N = Math.round(w / 1.05);
  for (let i = 0; i < N; i++) {
    const u = (i + 0.2 + rnd() * 0.5) / N,
      half = (0.1 + rnd() * 0.12) / w,
      o = 0.5 + rnd() * 0.12,
      l = 1 + rnd() * 1.1;
    const at = (q: number, y: number) => [
      f.a[0] + (f.b[0] - f.a[0]) * q + f.out[0] * o,
      y,
      f.a[2] + (f.b[2] - f.a[2]) * q + f.out[1] * o,
    ];
    for (let y = f.a[1] - 0.9 - rnd() * BEAT; y > f.foot; y -= BEAT)
      g.poly([at(u - half, y), at(u, y + 0.5), at(u + half, y), at(u, y - l)], FOAM);
  }
}

// ------------------------------------------------------------------ the cliff with the secret way

function cliffShapes({ t, g, glow, rnd }: LandCtx) {
  const slices = cliffOf(t);
  const f = newFrame();
  const P = (m: number, d: number, h: number) => {
    const p = t.toWorld(CUT + m, d, h, f);
    return [p.x, p.y, p.z];
  };
  // the flanks: three steps of rock, each a bit further in; moss on the steps, jungle on top
  const STEP: [up: number, inward: number][] = [
    [-0.08, 0],
    [0.36, 1.4],
    [0.4, 3.6],
    [0.7, 4.6],
    [0.74, 7],
    [1, 8],
  ];
  const wob = slices.map(() => STEP.map(() => [rnd() - 0.5, rnd() - 0.5]));
  const flank = (i: number, side: number, k: number) => {
    const x = slices[i];
    const w = side > 0 ? x.left : x.right;
    const [up, inward] = STEP[k];
    const [n, q] = wob[i][k];
    const least = up * x.h > 7.8 ? 1.5 : CAVE + 0.8;
    const d = Math.max(least, w - inward * Math.min(1, w / 14) + (k ? n * 1.6 : 0));
    return { d: side * d, h: up * x.h + (k ? q * 1.4 : 0) };
  };
  const N = slices.length - 1;
  for (let i = 0; i < N; i++) {
    const [a, b] = [slices[i].m, slices[i + 1].m];
    for (const side of [1, -1])
      for (let k = 0; k + 1 < STEP.length; k++) {
        const [p, q, r, s] = [
          flank(i, side, k),
          flank(i + 1, side, k),
          flank(i + 1, side, k + 1),
          flank(i, side, k + 1),
        ];
        const c = k % 2 ? MOSS[(i + k) % 3] : shade(ROCK[(i * 2 + k) % 3], 0.92 + rnd() * 0.16);
        const [A, B, C, D] = [P(a, p.d, p.h), P(b, q.d, q.h), P(b, r.d, r.h), P(a, s.d, s.h)];
        g.poly([A, B, C], c);
        g.poly([A, C, D], shade(c, 0.94));
      }
    const [l0, l1, r0, r1] = [
      flank(i, 1, 5),
      flank(i + 1, 1, 5),
      flank(i, -1, 5),
      flank(i + 1, -1, 5),
    ];
    g.poly([P(a, l0.d, l0.h), P(b, l1.d, l1.h), P(b, r1.d, r1.h), P(a, r0.d, r0.h)], MOSS[i % 3]);
  }
  // curtains of leaves that hang down from the steps
  for (let i = 1; i < N; i++)
    for (const side of [1, -1])
      for (const k of [2, 4]) {
        if (rnd() < 0.35) continue;
        const [p, q] = [flank(i, side, k), flank(i + 1, side, k)];
        const [a, b] = [slices[i].m, slices[i + 1].m];
        const w = 0.35 + rnd() * 0.5;
        g.poly(
          [
            P(a, p.d + side * 0.5, p.h + 0.4),
            P(a + (b - a) * w, p.d + (q.d - p.d) * w + side * 0.5, p.h + (q.h - p.h) * w + 0.4),
            P(a + (b - a) * w * 0.5, p.d + side * 2.6, p.h - 1.5 - rnd() * 4.5),
          ],
          pick(rnd, LEAF),
        );
      }
  // the cave: an arch, its two ends closed up to the flanks
  const K = 8,
    HIGH = 7.2;
  const arch = (k: number) => {
    const w = (k / K) * Math.PI;
    return { d: Math.cos(w) * CAVE, h: Math.max(-0.3, Math.sin(w) ** 0.75 * HIGH) };
  };
  const SHELL = [rgbOf(0x35565a), rgbOf(0x2c4850), rgbOf(0x40665e)];
  for (let i = 0; i < N; i++)
    for (let k = 0; k < K; k++) {
      const [a, b] = [slices[i].m, slices[i + 1].m];
      const [p, q] = [arch(k), arch(k + 1)];
      g.poly(
        [P(a, p.d, p.h), P(b, p.d, p.h), P(b, q.d, q.h), P(a, q.d, q.h)],
        shade(SHELL[(i + k * 2) % 3], 0.85 + 0.05 * (k % 4)),
      );
    }
  for (const i of [0, N]) {
    const m = slices[i].m;
    for (const side of [1, -1]) {
      // from the foot of the arch to its top, and from the foot of the flank to the middle of the top
      const rim = [...STEP.map((_, k) => flank(i, side, k)), { d: 0, h: slices[i].h }];
      const M = rim.length - 1;
      for (let k = 0; k < M; k++) {
        const u = (x: number) => arch(side > 0 ? (x / M) * (K / 2) : K - (x / M) * (K / 2));
        const [p, q, r, s] = [u(k), u(k + 1), rim[k + 1], rim[k]];
        g.poly(
          [P(m, p.d, p.h), P(m, q.d, q.h), P(m, r.d, r.h), P(m, s.d, s.h)],
          shade(ROCK[k % 3], 0.95),
        );
      }
    }
  }
  // damp stone beside the way, crystals and mushrooms that shine, an idol of gold halfway
  for (let i = 0; i < N; i++)
    for (const side of [1, -1]) {
      const [a, b] = [slices[i].m, slices[i + 1].m];
      g.poly(
        [
          P(a, side * 3.15, 0.03),
          P(b, side * 3.15, 0.03),
          P(b, side * CAVE, 0.03),
          P(a, side * CAVE, 0.03),
        ],
        shade(SHELL[i % 3], 0.7),
      );
    }
  const BLUE = [rgbOf(0x3ef2ff), rgbOf(0x8a6aff), rgbOf(0x58ffb0)];
  for (let i = 1; i < N; i++) {
    const m = slices[i].m,
      side = i % 2 ? 1 : -1;
    const n = i % 3 === 0 ? 2 : 1;
    for (let k = 0; k <= n; k++) {
      const p = P(m + k * 0.7, side * (4.15 - k * 0.1), 0.02);
      glow.cone(p[0], p[1], p[2], 0.2 + 0.1 * k, 0, 0.9 + 0.7 * k, 4, BLUE[(i + k) % 3], i);
    }
    // … and from the roof
    const r = P(m, -side * 1.6, 6.9);
    glow.cone(r[0], r[1] - 1.2, r[2], 0, 0.26, 1.3, 4, BLUE[i % 3], i);
  }
  // before it: the pool of the waterfall, and what the water did to the grass
  const m0 = slices[0].m;
  const pond = [
    [-9, 6],
    [-10, 11],
    [-6, 15.5],
    [-0.5, 16.5],
    [0.6, 10],
    [0.6, 5],
    [-4, 4.6],
  ];
  g.poly(
    pond.map(([m, d]) => P(m0 + m, d, -0.31)),
    WATER[1],
  );
  g.poly(
    [P(m0 - 5.2, -4.2, 0.03), P(m0 - 5.8, 4.2, 0.03), P(m0, 4.4, 0.03), P(m0, -4.4, 0.03)],
    WATER[0],
  );
  for (let k = 0; k < 7; k++) {
    const [m, d] = pond[k];
    const p = P(m0 + m, d + 0.5, -0.5);
    if (k < 4)
      g.cone(p[0], p[1], p[2], 1 + (k % 2) * 0.5, 0.6, 1 + (k % 3) * 0.4, 5, ROCK[k % 3], k);
  }
  face(g, glow, (x, y, z) => P(m0 - z, x, y));
  for (const x of fallsOf(t)) {
    sheet(glow, x, rnd);
    // (the last one has its rock at the pool)
    if (x.foot < -1) continue;
    // a shoulder of the cliff that it comes over, and a pool at its foot
    const w = Math.hypot(x.b[0] - x.a[0], x.b[2] - x.a[2]) / 2;
    const [ux, uz] = [(x.b[0] - x.a[0]) / 2 / w, (x.b[2] - x.a[2]) / 2 / w];
    const on: On = (a, b, z) => [
      (x.a[0] + x.b[0]) / 2 + ux * a + x.out[0] * z,
      b,
      (x.a[2] + x.b[2]) / 2 + uz * a + x.out[1] * z,
    ];
    const top = x.a[1];
    block(g, on, [-w - 0.6, -1, -11], [w + 0.6, top - 0.05, -0.15], ROCK[1], WATER[0]);
    for (const [e, h] of [
      [1, 1.8],
      [-1, 0.9],
    ])
      block(
        g,
        on,
        [e * (w + 0.2), -1, -10],
        [e * (w + 2), top + h, 0.7],
        ROCK[e > 0 ? 0 : 2],
        MOSS[0],
      );
    g.poly(
      Array.from({ length: 8 }, (_, i) =>
        on(Math.cos((i / 8) * TAU) * (w + 0.9), x.foot + 0.09, 1.3 + Math.sin((i / 8) * TAU) * 1.7),
      ),
      WATER[1],
    );
  }
  // trees on the top
  for (let i = 3; i < N - 1; i += 4) {
    const x = slices[i];
    const p = P(x.m, i % 8 === 3 ? -x.right * 0.35 : x.left * 0.2, x.h - 0.4);
    jungleTree(g, p[0], p[1], p[2], 0.75, rnd);
  }
}

/** The face in the rock over the waterfall (x left, y up, z out of the cliff). */
function face(g: Geo, glow: Geo, on: On) {
  const c = STONE[0];
  block(g, on, [-7, 9, -3], [7, 23, 1.6], c);
  // the lower lip, over which the water comes, and the mouth
  block(g, on, [-5.7, 8.4, -1], [5.7, LIP, 2.9], shade(c, 0.95));
  g.poly([on(-5, LIP, 1.65), on(5, LIP, 1.65), on(5, 14.2, 1.65), on(-5, 14.2, 1.65)], DARK);
  block(g, on, [-5.7, 14, 0], [5.7, 15.3, 2.7], shade(c, 1.04));
  // nose, eyes that glow, brow
  block(g, on, [-1.5, 15.2, 0], [1.5, 19.4, 3.1], shade(c, 1.08));
  for (const side of [1, -1]) {
    const e = (x: number, y: number, z: number) => on(side * x, y, z);
    g.poly([e(2, 16.4, 1.65), e(5.6, 16.7, 1.65), e(5.6, 19, 1.65), e(2, 19, 1.65)], DARK);
    glow.poly([e(2.8, 16.9, 1.7), e(4.8, 17.1, 1.7), e(4.6, 18.6, 1.7), e(3, 18.6, 1.7)], GOLD);
    g.poly([e(3.5, 17.2, 1.75), e(4.1, 17.2, 1.75), e(4.1, 18.4, 1.75), e(3.5, 18.4, 1.75)], DARK);
    // cheeks with paint, plugs in the ears
    block(g, on, [side * 5.6, 12, 0], [side * 7.4, 16, 2.1], RED);
    block(g, on, [side * 7, 15.5, -1.5], [side * 8.8, 18.5, 0.8], JADE);
  }
  block(g, on, [-6.4, 19.2, 0], [6.4, 20.6, 2.8], shade(c, 0.9), MOSS[2]);
  // the headdress: a band of stones, feathers
  block(g, on, [-7.7, 21, -2], [7.7, 23.2, 2.3], shade(c, 0.86), MOSS[0]);
  for (let i = 0; i < 7; i++) {
    const x = (i - 3) * 2.1;
    const k = [RED, GOLD, JADE][i % 3];
    g.poly(
      [
        on(x - 0.6, 21.4, 2.36),
        on(x + 0.6, 21.4, 2.36),
        on(x + 0.6, 22.8, 2.36),
        on(x - 0.6, 22.8, 2.36),
      ],
      k,
    );
    const up = 27.5 - Math.abs(i - 3) * 1.1;
    g.poly(
      [
        on(x - 0.95, 23, 0.8),
        on(x + 0.95, 23, 0.8),
        on(x * 1.18 + 0.7, up - 1.4, 0.3),
        on(x * 1.25, up, 0.2),
        on(x * 1.18 - 0.7, up - 1.4, 0.3),
      ],
      shade(k, 0.94),
    );
  }
  // moss and lianas
  for (const [x, y, l] of [
    [-6.3, 20.6, 5],
    [-5.2, 20.6, 2.4],
    [6, 20.6, 4],
    [5.1, 20.6, 1.8],
  ])
    g.poly([on(x - 0.5, y, 2.85), on(x + 0.5, y, 2.85), on(x + 0.1, y - l, 2.9)], MOSS[1]);
}

// ------------------------------------------------------------------ the pyramid

function templeShapes({ t, g, glow, floor }: LandCtx) {
  const { s, deep, wide } = templeOf(t);
  const f = t.frame(s, newFrame());
  /** a: along the road, d: to the left, h: over it */
  const P = (a: number, d: number, h: number) => [
    f.x + f.tx * a + f.bx * d,
    f.y + h,
    f.z + f.tz * a + f.bz * d,
  ];
  const HIGH = 5.2,
    GATE = 11.6,
    ROOF = 13.4;
  const down = floor(P(0, wide, 0)[0], P(0, wide, 0)[2]) - f.y;
  const foot = Math.min(-2, down - 3);
  const step = (k: number) => ({ a: deep - k * 3.6, d: wide - k * 4.5 });
  const wall = (p: V3, q: V3, h0: number, h1: number, n: number, k: number) => {
    for (let i = 0; i < n; i++) {
      const at = (u: number, h: number) => P(p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u, h);
      g.poly(
        [at(i / n, h0), at((i + 1) / n, h0), at((i + 1) / n, h1), at(i / n, h1)],
        shade(STONE[(i + k) % 3], 0.9 + 0.05 * ((i * 7 + k) % 3)),
      );
    }
  };
  for (let k = 0; k < 5; k++) {
    const { a, d } = step(k),
      n = step(k + 1);
    const [h0, h1] = [k ? k * HIGH : foot, (k + 1) * HIGH];
    // (the hall of the road cuts through the two lowest)
    const parts =
      k < 2
        ? [
            [GATE, d],
            [-d, -GATE],
          ]
        : [[-d, d]];
    for (const [d0, d1] of parts)
      for (const e of [a, -a]) {
        wall([e, d0], [e, d1], h0, h1, k < 2 ? 3 : 5 - (k >> 1), k + (e > 0 ? 1 : 0));
        const i = e > 0 ? n.a : -n.a;
        g.poly([P(e, d0, h1), P(e, d1, h1), P(i, d1, h1), P(i, d0, h1)], k % 2 ? MOSS[0] : MOSS[2]);
        // the edge of every step: a band of light stone that sticks out
        const o = e + Math.sign(e) * 0.35;
        g.poly(
          [P(o, d0, h1 - 0.9), P(o, d1, h1 - 0.9), P(o, d1, h1 + 0.12), P(o, d0, h1 + 0.12)],
          shade(STONE[2], 1.15),
        );
        g.poly(
          [P(o, d0, h1 + 0.12), P(o, d1, h1 + 0.12), P(e, d1, h1 + 0.12), P(e, d0, h1 + 0.12)],
          shade(STONE[2], 1.2),
        );
      }
    for (const e of [d, -d]) {
      wall([-a, e], [a, e], h0, h1, 4 - (k >> 1), k);
      const i = e > 0 ? n.d : -n.d;
      g.poly([P(-a, e, h1), P(a, e, h1), P(a, i, h1), P(-a, i, h1)], k % 2 ? MOSS[1] : MOSS[2]);
      const o = e + Math.sign(e) * 0.35;
      g.poly(
        [P(-a, o, h1 - 0.9), P(a, o, h1 - 0.9), P(a, o, h1 + 0.12), P(-a, o, h1 + 0.12)],
        shade(STONE[2], 1.15),
      );
    }
  }
  // the hall of the road through it, and at both ends the head of a serpent with its mouth open
  const long = deep + 0.9;
  for (const e of [GATE, -GATE]) wall([-long, e], [long, e], foot, ROOF, 6, 1);
  g.poly(
    [P(-long, -GATE, ROOF), P(long, -GATE, ROOF), P(long, GATE, ROOF), P(-long, GATE, ROOF)],
    MOSS[0],
  );
  for (const way of [-1, 1]) {
    const on: On = (x, y, z) => P(way * (long + z), x * -way, y);
    serpent(g, glow, on, t.wall + 0.3, GATE, ROOF);
    // the great stairs up to the shrine
    const N = 9;
    const [a0, a1, h1] = [long, step(4).a - 1.6, HIGH * 5];
    for (let i = 0; i < N; i++) {
      const at = (u: number) => way * (a0 + (a1 - a0) * u);
      const h = (u: number) => ROOF + (h1 - ROOF) * u;
      const [u, v] = [i / N, (i + 1) / N];
      g.poly(
        [P(at(u), -3.4, h(u)), P(at(u), 3.4, h(u)), P(at(u), 3.4, h(v)), P(at(u), -3.4, h(v))],
        shade(STONE[1], 0.86),
      );
      g.poly(
        [P(at(u), -3.4, h(v)), P(at(u), 3.4, h(v)), P(at(v), 3.4, h(v)), P(at(v), -3.4, h(v))],
        shade(STONE[2], 1.14),
      );
    }
    for (const side of [1, -1])
      g.poly(
        [
          P(way * a0, side * 3.5, ROOF),
          P(way * a0, side * 3.5, ROOF + 1.8),
          P(way * a1, side * 3.5, h1 + 1),
          P(way * a1, side * 3.5, h1 - 3),
        ],
        RED,
      );
  }
  // the shrine on top: doors, a painted roof, a sun of gold on its comb
  const top = HIGH * 5;
  const up: On = (x, y, z) => P(z, x, top + y);
  block(g, up, [-6, 0, -4.4], [6, 5, 4.4], STONE[2]);
  block(g, up, [-6.8, 5, -5.2], [6.8, 6.4, 5.2], RED, shade(RED, 1.1));
  block(g, up, [-4.6, 6.4, -1], [4.6, 11.4, 1], JADE);
  for (const way of [-1, 1]) {
    const z = way * 4.46;
    g.poly([up(-1.5, 0, z), up(1.5, 0, z), up(1.2, 3.8, z), up(-1.2, 3.8, z)], DARK);
    const sun = (r: number, n: number, o: number, c: RGB) =>
      glow.poly(
        Array.from({ length: n }, (_, i) =>
          up(Math.cos((i / n) * TAU) * r, 9 + Math.sin((i / n) * TAU) * r, way * o),
        ),
        c,
      );
    sun(1.9, 10, 1.06, GOLD);
    sun(1.1, 8, 1.12, FIRE);
    for (const side of [1, -1]) fire(g, glow, up(side * 8, 0.2, way * 5.4), 1.7);
  }
  // inside: painted stones and torches on the walls
  for (let a = -deep + 0.6, i = 0; a < deep - 3; a += 4.6, i++)
    for (const side of [1, -1]) {
      const q = (u: number, d: number, h: number) => P(a + 0.9 + u, side * d, h);
      const c = [RED, JADE, shade(GOLD, 0.85)][i % 3];
      g.poly([q(0, 7.45, 3.6), q(2.6, 7.45, 3.6), q(2.6, 6.8, 5.3), q(0, 6.8, 5.3)], c);
      g.poly([q(0.8, 7.2, 4), q(1.8, 7.2, 4), q(1.3, 6.8, 5)], i % 2 ? IVORY : DARK);
    }
  for (let a = -deep + 5; a < deep - 2; a += 9)
    for (const side of [1, -1]) {
      const p = P(a, side * 7.35, 2.7);
      g.cone(p[0], p[1] - 0.7, p[2], 0.1, 0.24, 0.7, 4, WOOD);
      glow.cone(p[0], p[1], p[2], 0.26, 0, 1, 4, FIRE);
    }
}

/** the head of a serpent round a gate: the arch (`half` wide) is its mouth */
function serpent(g: Geo, glow: Geo, on: On, half: number, wide: number, roof: number) {
  // the wall round the arch
  const K = 12;
  for (let k = 0; k < K; k++) {
    const p = (i: number) => {
      const w = (i / K) * Math.PI;
      return [Math.cos(w) * half, Math.max(-0.4, Math.sin(w) ** 0.8 * TUNNEL_H)];
    };
    const q = (i: number) => {
      const w = (i / K) * Math.PI;
      const [c, s] = [Math.cos(w), Math.sin(w)];
      const l = Math.min(wide / Math.max(1e-6, Math.abs(c)), roof / Math.max(1e-6, s));
      return [c * l, i === 0 || i === K ? -3 : s * l];
    };
    const [a, b, c, d] = [p(k), p(k + 1), q(k + 1), q(k)];
    g.poly(
      [on(a[0], a[1], 0), on(b[0], b[1], 0), on(c[0], c[1], 0), on(d[0], d[1], 0)],
      shade(JADE, 0.72 + 0.09 * (k % 3)),
    );
  }
  // the snout, its teeth, nostrils
  block(g, on, [-5, TUNNEL_H - 0.1, 0], [5, 10.4, 2.6], shade(JADE, 0.95), shade(JADE, 1.1));
  for (let i = 0; i < 8; i++) {
    const x = -4.4 + (i * 8.8) / 7;
    g.poly([on(x - 0.55, 8.45, 2.5), on(x + 0.55, 8.45, 2.5), on(x, 7.1, 2.2)], IVORY);
  }
  for (const side of [1, -1]) {
    const e = (x: number, y: number, z: number) => on(side * x, y, z);
    g.poly([e(0.7, 9.2, 2.65), e(1.7, 9.4, 2.65), e(1.5, 9.9, 2.65), e(0.8, 9.8, 2.65)], DARK);
    // eyes under a red brow
    g.poly([e(5.3, 9.6, 0.06), e(9.4, 9.6, 0.06), e(9.4, 12.5, 0.06), e(5.3, 12.2, 0.06)], DARK);
    glow.poly([e(5.9, 9.9, 0.1), e(8.7, 9.9, 0.1), e(8.7, 12, 0.1), e(5.9, 11.7, 0.1)], GOLD);
    g.poly([e(7, 9.9, 0.14), e(7.6, 9.9, 0.14), e(7.6, 11.9, 0.14), e(7, 11.8, 0.14)], DARK);
    block(g, on, [side * 4.8, 12.2, 0], [side * 10.4, 13.6, 1.5], RED);
    // the fangs on the sides, the claws beside the road
    g.poly([e(8.9, 7.6, 0.3), e(10.6, 7.6, 0.3), e(9.4, 3.2, 0.9)], IVORY);
    block(g, on, [side * 8.7, -1.5, 0], [side * 11.8, 2, 4.4], shade(JADE, 0.85));
    for (let i = 0; i < 3; i++)
      g.poly([e(8.9 + i, 0.8, 4.45), e(9.8 + i, 0.8, 4.45), e(9.35 + i, -0.4, 5.3)], IVORY);
    fire(g, glow, e(10.2, 2, 2.4), 1.2);
  }
  // a crest of feathers
  for (let i = 0; i < 9; i++) {
    const x = (i - 4) * 2.5;
    const top = 18.5 - Math.abs(i - 4) * 0.8;
    g.poly(
      [
        on(x - 1, roof, 0.1),
        on(x + 1, roof, 0.1),
        on(x * 1.12 + 0.8, top - 1.6, 0.1),
        on(x * 1.18, top, 0.1),
        on(x * 1.12 - 0.8, top - 1.6, 0.1),
      ],
      [RED, GOLD, JADE][i % 3],
    );
  }
}

/** Ruins on the way to the temple, and the stone serpent stairs down from it. */
function templeRoad({ t, g, glow, floor, free }: LandCtx) {
  const { s0, s1 } = t.tunnels[0];
  const f = newFrame();
  for (let s = s0 - 50, k = 0; s < s0 - 6; s += 11, k++)
    for (const side of [1, -1]) {
      const p = t.toWorld(s, side * (t.wall + 2.2), 0, f);
      if (!free(p.x, p.z, 0)) continue;
      const y = floor(p.x, p.z),
        h = [5, 3.2, 5, 1.8, 4.4][(k + (side > 0 ? 2 : 0)) % 5];
      const on = facing(p.x, y, p.z, Math.atan2(f.tx, f.tz));
      block(g, on, [-1, -1, -1], [1, 0.6, 1], STONE[1]);
      g.cone(p.x, y + 0.6, p.z, 0.72, 0.62, h, 6, STONE[k % 3], 0.3);
      if (h > 4) {
        block(g, on, [-1, h + 0.5, -1], [1, h + 1.2, 1], STONE[2], MOSS[1]);
        fire(g, glow, [p.x, y + h + 1.2, p.z], 1.1);
      }
    }
  // on both sides of the road down: steps of stone
  const STEP = 3.4;
  for (let s = s1 + 6, k = 0; s < s1 + 56; s += STEP, k++)
    for (const side of [1, -1]) {
      const p = t.toWorld(s, side * (t.wall + 0.5), 0, f);
      const on: On = (x, y, z) => [
        p.x + f.bx * side * x + f.tx * z,
        p.y + y,
        p.z + f.bz * side * x + f.tz * z,
      ];
      block(
        g,
        on,
        [0, -4, 0],
        [2.6, 1.1, STEP],
        STONE[k % 3],
        k % 3 ? shade(STONE[2], 1.1) : MOSS[0],
      );
      if (k % 4 === 1) fire(g, glow, on(1.3, 1.1, STEP / 2), 1.3);
      // the tail of the serpent runs down on them
      block(
        g,
        on,
        [0.7, 1, 0],
        [1.9, 2 + 0.35 * Math.sin(k * 1.7), STEP - 0.2],
        shade(JADE, k % 2 ? 0.95 : 0.78),
      );
    }
}

// ------------------------------------------------------------------ the rope bridge and the river

function bridgeShapes({ t, g, glow, y, floor, rnd }: LandCtx) {
  const { s0, s1, under } = bridgeOf(t);
  const f = newFrame();
  const P = (s: number, d: number, h: number) => {
    const p = t.toWorld(s, d, h, f);
    return [p.x, p.y, p.z];
  };
  // planks over the road, no two alike
  const plank = [rgbOf(0xa9743c), rgbOf(0x96652f), rgbOf(0xb98448), rgbOf(0x8a5a2c)];
  for (let s = s0; s < s1; s += 1) {
    const [a, b] = [7.6 + rnd() * 0.3, -7.6 - rnd() * 0.3];
    g.poly(
      [P(s, a, 0.04), P(s, b, 0.04), P(s + 0.93, b, 0.04), P(s + 0.93, a, 0.04)],
      pick(rnd, plank),
    );
  }
  // ropes from tower to tower, down to the deck; what hangs below it
  const E = 9.2;
  const mid = (s0 + s1) / 2;
  const sag = (s: number) => 2.2 + 5.6 * ((s - mid) / (mid - s0)) ** 2;
  const N = 10;
  for (const side of [1, -1])
    for (let i = 0; i < N; i++) {
      const [a, b] = [s0 + ((s1 - s0) * i) / N, s0 + ((s1 - s0) * (i + 1)) / N];
      stick(g, P(a, side * E, sag(a)), P(b, side * E, sag(b)), 0.13, ROPE);
      stick(g, P(a, side * E, 0.1), P(b, side * E, 0.1), 0.16, shade(WOOD, 0.8));
      if (i) stick(g, P(a, side * E, sag(a)), P(a, side * E, 0), 0.08, ROPE);
    }
  // the towers: logs, a beam over the road, a mask on it
  for (const [s, way] of [
    [s0, -1],
    [s1, 1],
  ]) {
    for (const side of [1, -1]) {
      const p = P(s, side * E, 0);
      const low = Math.min(floor(p[0], p[2]) - 1, p[1] - 1);
      stick(g, [p[0], low, p[2]], P(s, side * E, 9), 0.55, WOOD);
      stick(g, P(s + way * 5, side * (E + 0.6), -3), P(s, side * E, 7.6), 0.22, ROPE);
      const l = P(s, side * (E - 1.6), 6);
      glow.cone(l[0], l[1], l[2], 0.3, 0.42, 0.8, 5, GOLD);
      stick(g, P(s, side * (E - 1.6), 6.7), P(s, side * (E - 1.6), 7.6), 0.05, ROPE);
    }
    stick(g, P(s, E + 1.4, 7.8), P(s, -E - 1.4, 7.8), 0.42, shade(WOOD, 1.1));
    stick(g, P(s, E + 0.8, 9), P(s, -E - 0.8, 9), 0.3, WOOD);
    const c = P(s, 0, 0);
    const on = facing(c[0], c[1], c[2], Math.atan2(way * f.tx, way * f.tz));
    for (const out of [1, -1]) {
      const m: On = (x, h, z) => on(x, h, z * out);
      block(g, m, [-1.5, 6.9, 0], [1.5, 10, 0.7], out > 0 ? RED : JADE);
      for (const e of [1, -1])
        glow.poly(
          [
            m(e * 0.4, 8.7, 0.74),
            m(e * 1.1, 8.9, 0.74),
            m(e * 1.1, 9.4, 0.74),
            m(e * 0.4, 9.3, 0.74),
          ],
          GOLD,
        );
      g.poly([m(-0.9, 7.3, 0.74), m(0.9, 7.3, 0.74), m(0.9, 8, 0.74), m(-0.9, 8, 0.74)], IVORY);
    }
    for (let i = -2; i <= 2; i++)
      g.poly(
        [
          on(i * 0.6 - 0.35, 10, 0),
          on(i * 0.6 + 0.35, 10, 0),
          on(i * 0.95, 12 - Math.abs(i) * 0.4, 0),
        ],
        [GOLD, JADE, RED][(i + 3) % 3],
      );
  }
  // the pillars of world.ts become trunks
  for (let i = 0; i < t.n; i += 12 / DS) {
    if (t.def.theme.relief !== 'hills' || t.tunnelAt(i * DS)) continue;
    const p = P(i * DS, 0, -0.15);
    const low = floor(p[0], p[2]);
    if (p[1] - low < 1.1) continue;
    let near = Infinity;
    for (let j = 0; j < t.n; j += 4)
      if (t.py[j] < p[1] - 2) near = Math.min(near, Math.hypot(t.px[j] - p[0], t.pz[j] - p[2]));
    if (near > t.wall + 1)
      g.cone(p[0], low - 0.5, p[2], 0.95, 0.8, p[1] - low + 0.45, 6, WOOD, 0.5);
  }
  // the river beside the lower road, with a wavy bank; stones and lilies in it
  const W = 4;
  const bank = (s: number, k: number) =>
    -(k ? RIVER.far + Math.sin(s * 0.21) * 1.1 : RIVER.near + Math.sin(s * 0.17) * 0.6);
  let n = 0;
  for (let s = under - RIVER.before; s < under + RIVER.after; s += W, n++) {
    const q = (at: number, k: number, more = 0) => {
      const p = t.toWorld(at, bank(at, k) + more, 0, f);
      return [p.x, y + 0.07 - (more ? 0.03 : 0), p.z];
    };
    g.poly([q(s, 0), q(s, 1), q(s + W, 1), q(s + W, 0)], WATER[n % 2]);
    g.poly([q(s, 0, 0.9), q(s, 1, -0.9), q(s + W, 1, -0.9), q(s + W, 0, 0.9)], rgbOf(0xc8a868));
    if (n % 4 === 1) {
      const p = t.toWorld(s, -13.5 + (n % 3), 0, f);
      g.cone(p.x, y - 0.2, p.z, 0.9, 0.5, 0.8, 5, ROCK[n % 3], n);
    }
    if (n % 4 === 3) {
      const p = t.toWorld(s, -12 - (n % 3), 0, f);
      g.poly(
        Array.from({ length: 6 }, (_, i) => [
          p.x + Math.cos(i) * 0.9,
          y + 0.14,
          p.z + Math.sin(i) * 0.9,
        ]),
        LEAF[1],
      );
      fronds(g, [p.x, y + 0.14, p.z], 4, 0.5, 0.3, 0.6, rgbOf(0xff8ac0), n);
    }
  }
}

/** the pool under the jump: water deep in the pit, a rock that the stream falls from */
function poolShapes({ t, g }: LandCtx) {
  const c = t.cuts[2];
  const f = t.frame(CUT * 3 + c.gap[0] - 3, newFrame());
  const mid = t.frame(CUT * 3 + (c.gap[0] + c.gap[1]) / 2, newFrame());
  const P = (a: number, d: number, h: number) => [
    mid.x + f.tx * a + f.bx * d,
    f.y + h,
    mid.z + f.tz * a + f.bz * d,
  ];
  const X = 20;
  for (let i = -3; i < 3; i++) {
    const [a, b] = [(i * X) / 3, ((i + 1) * X) / 3];
    g.poly(
      [P(a, -17, POOL_Y), P(a, 17, POOL_Y), P(b, 17, POOL_Y), P(b, -17, POOL_Y)],
      WATER[(i + 3) % 2],
    );
  }
  const on: On = (x, y, z) => P(-x, 11.4 - z, y);
  block(g, on, [-6, -6, -6], [6, 0.9, -0.5], ROCK[0], WATER[1]);
  for (const [x, w, h, z] of [
    [-6.8, 2.4, 2.8, 0],
    [6.6, 2, 3.6, -1],
    [-7.6, 1.6, 5, -4],
    [8, 1.8, 2, -4.5],
  ])
    block(g, on, [x - w, -6, z - 3], [x + w, h, z + 0.4], ROCK[w > 1.9 ? 1 : 2], MOSS[1]);
  // stones in the water
  for (const [a, d, r] of [
    [-7, 6, 1.5],
    [4, -8, 1.3],
    [8, 5, 1.1],
  ]) {
    const p = P(a, d, POOL_Y - 0.4);
    g.cone(p[0], p[1], p[2], r, r * 0.6, 1.2, 5, ROCK[1], a);
  }
}

// ------------------------------------------------------------------ the forest

/** Lianas across the road between two trees, with leaves that hang from them. */
function garland(c: LandCtx, s: number) {
  const { t, g, floor, rnd, free } = c;
  const f = newFrame();
  const out = t.wall + 2.8;
  const foot = [1, -1].map((side) => {
    const p = t.toWorld(s, side * out, 0, f);
    return { x: p.x, z: p.z, y: floor(p.x, p.z) };
  });
  if (!foot.every((p) => free(p.x, p.z, 0))) return;
  for (const p of foot) jungleTree(g, p.x, p.y, p.z, 1.12, rnd);
  const N = 8;
  const at = (k: number, more = 0) => {
    const u = k / N;
    const p = t.toWorld(s + Math.sin(k * 2) * 0.4, out - 2 * out * u, 0, f);
    return [p.x, p.y + 6.4 + 3.4 * (2 * u - 1) ** 2 - more, p.z];
  };
  for (let k = 0; k < N; k++) {
    stick(g, at(k), at(k + 1), 0.12, DEEP[1]);
    if (!k) continue;
    // (leaves of all sizes, not a row of pennants)
    const l = 0.5 + rnd() * 2.2,
      w = 0.3 + rnd() * 0.3,
      [p, q, e] = [at(k), at(k, l * 0.5), at(k, l)];
    const [x, z] = [(f.bx + f.tx * rnd()) * w, (f.bz + f.tz * rnd()) * w];
    g.poly([p, [q[0] - x, q[1], q[2] - z], e, [q[0] + x, q[1], q[2] + z]], pick(rnd, LEAF));
  }
}

/** A serpent of stone that dives in and out of the ground beside the road. */
function seaSerpent(c: LandCtx, s: number, side: number) {
  const { t, g, glow, floor, free } = c;
  const f = newFrame();
  const at = (a: number) => t.toWorld(s + a, side * (t.wall + 3.4), 0, f);
  const skin = [shade(JADE, 0.8), shade(JADE, 0.95)];
  const N = 6;
  for (let hump = 0; hump < 3; hump++) {
    const r = 2.6 - hump * 0.5,
      a0 = hump * 6.4;
    const mid = at(a0 + r);
    if (!free(mid.x, mid.z, 0)) return;
    const p = (i: number, k: number) => {
      const w = (i / N) * Math.PI,
        thick = 0.75 - hump * 0.14;
      const q = at(a0 + r - Math.cos(w) * (r + thick * Math.cos((k / 5) * TAU)));
      const o = Math.sin((k / 5) * TAU) * thick;
      return [
        q.x + f.bx * o,
        floor(mid.x, mid.z) - 0.3 + Math.sin(w) * (r + thick * Math.cos((k / 5) * TAU)) * 1.15,
        q.z + f.bz * o,
      ];
    };
    for (let i = 0; i < N; i++)
      for (let k = 0; k < 5; k++)
        g.poly(
          [p(i, k), p(i + 1, k), p(i + 1, k + 1), p(i, k + 1)],
          k === 2 || k === 3 ? shade(GOLD, 0.8) : skin[(i + hump) % 2],
        );
  }
  // the head looks at who comes
  const h = at(-2.6);
  if (!free(h.x, h.z, 0)) return;
  const on = facing(h.x, floor(h.x, h.z), h.z, Math.atan2(-f.tx, -f.tz), 1);
  block(g, on, [-0.7, -0.5, -1.2], [0.7, 2.6, 0], skin[0]);
  block(g, on, [-1, 2.2, -1.4], [1, 3.6, 1.6], skin[1], shade(JADE, 1.1));
  for (const e of [1, -1]) {
    glow.poly(
      [
        on(e * 1.03, 2.9, 0.4),
        on(e * 1.03, 2.9, 1.1),
        on(e * 1.03, 3.4, 1),
        on(e * 1.03, 3.4, 0.4),
      ],
      GOLD,
    );
    g.poly([on(e * 0.75, 2.2, 1.55), on(e * 0.45, 2.2, 1.6), on(e * 0.6, 1.5, 1.5)], IVORY);
  }
  g.poly([on(-0.12, 2.35, 1.6), on(0.12, 2.35, 1.6), on(0.2, 1.9, 3)], RED);
}

/** What grows beside the road: low leaves at the barrier, bushes behind them, trees over both. */
function forest(c: LandCtx) {
  const { t, g, glow, y, floor, rnd, lean, free } = c;
  const f = newFrame();
  const [cliff, swamp, river] = t.cuts;
  const bridge = bridgeOf(t);
  const { s0: t0, s1: t1 } = t.tunnels[0];
  const roads: [number, number, number][] = [
    [0, t.n, t.wall],
    ...t.cuts.map((x): [number, number, number] => [x.base, x.base + x.n, x.wall]),
  ];
  const own: V3[] = [];
  /** at least `pad` metres from every barrier, and not in something else? */
  const clear = (x: number, z: number, pad: number, room: number) => {
    for (const [a, b, wall] of roads) {
      const q = (wall + pad) ** 2;
      for (let i = a; i < b; i += 4) if ((t.px[i] - x) ** 2 + (t.pz[i] - z) ** 2 < q) return false;
    }
    return free(x, z, 0) && !own.some((o) => Math.hypot(o[0] - x, o[1] - z) < Math.min(o[2], room));
  };
  type Zone = 'village' | 'cliff' | 'hill' | 'swamp' | 'river';
  const zone = (s: number): Zone => {
    s = t.progress(s);
    if (s > river.s0 - 12 && s < t.L - 40) return 'river';
    if (s > swamp.s0 - 14 && s < river.s0) return 'swamp';
    if (s > cliff.s0 + cliff.span - 10 && s < swamp.s0) return 'hill';
    return s > cliff.s0 - 30 && s < swamp.s0 ? 'cliff' : 'village';
  };
  const MUSH = { village: 0, cliff: 0.05, hill: 0, swamp: 0.5, river: 0 };
  /** one plant of a kind that fits the place */
  const low = (x: number, h: number, z: number, at: Zone) => {
    const k = rnd(),
      s = 0.9 + rnd() * 0.6;
    if (at === 'swamp') {
      if (k < 0.25) mushroom(g, glow, x, h, z, 0.4 + rnd() * 0.35, rnd);
      else if (k < 0.65) broadleaf(g, x, h, z, s * 1.1, rnd, BOG);
      else fronds(g, [x, h, z], 6, 1.5 * s, 0.13, 0.4, pick(rnd, BOG), rnd() * 6);
    } else if (k < 0.45) fronds(g, [x, h, z], 6, 1.6 * s, 0.12, 0.42, pick(rnd, LEAF), rnd() * 6);
    else if (k < (at === 'cliff' ? 0.95 : 0.75)) broadleaf(g, x, h, z, s * 1.15, rnd, LEAF);
    else flower(g, x, h, z, s * 1.2, rnd);
  };
  const middle = (x: number, h: number, z: number, at: Zone) => {
    const k = rnd(),
      s = 1 + rnd() * 0.5;
    if (k < MUSH[at]) mushroom(g, glow, x, h, z, 1.1 + rnd() * 1.3, rnd);
    else if (at === 'swamp') broadleaf(g, x, h, z, 2 + rnd(), rnd, BOG);
    else if (k < (at === 'cliff' ? 0.3 : 0.55)) banana(g, x, h, z, s, rnd);
    else if (k < 0.8) palm(g, x, h, z, s * 0.95, rnd);
    else broadleaf(g, x, h, z, 2 + rnd(), rnd, LEAF);
  };
  const lines: [from: number, len: number, wall: number][] = [
    [0, t.L, t.wall],
    [CUT * 2, swamp.len, swamp.wall],
    [CUT * 3, river.len, river.wall],
  ];
  // lianas over the road
  for (const s of [
    cliff.s0 + 62,
    cliff.s0 + 160,
    bridge.s0 - 44,
    bridge.s0 - 14,
    bridge.s1 + 38,
    bridge.s1 + 74,
    swamp.s0 + 60,
    river.s0 + river.span * 0.5,
  ])
    garland(c, s);
  for (const [s, side] of [
    [swamp.s0 + 118, -1],
    [river.s0 + 30, 1],
  ])
    seaSerpent(c, s, side);
  // the old heads
  for (const [s, side, size, out] of [
    [t.L - 46, -1, 1.7, 4],
    [96, 1, 1.5, 3.6],
    [cliff.s0 - 22, 1, 1.8, 4],
    [cliff.s0 + 112, -1, 1.9, 4.4],
    [bridge.s1 + 56, 1, 1.8, 4.2],
    [swamp.s0 + 30, 1, 1.7, 4],
    [river.s0 + river.span * 0.72, -1, 1.7, 4.4],
  ]) {
    const p = t.toWorld(s, side * (t.wall + out), 0, f);
    if (!clear(p.x, p.z, 2.6, 3)) continue;
    const turn = Math.atan2(-f.tx - side * 0.5 * f.bx, -f.tz - side * 0.5 * f.bz);
    stoneHead(g, facing(p.x, floor(p.x, p.z), p.z, turn, size), STONE[Math.round(s) % 3]);
    own.push([p.x, p.z, size * 2.2]);
  }
  const row = (
    every: number,
    near: number,
    far: number,
    room: number,
    put: (x: number, h: number, z: number, at: Zone) => void,
    trees = false,
  ) => {
    for (const [from, len, wall] of lines)
      for (let m = rnd() * every; m < len; m += every)
        for (const side of [1, -1]) {
          const s = from + m + rnd() * every * 0.6;
          if (from ? m > len - 2 : m > t0 - 2 && m < t1 + 2) continue;
          const d = side * (wall + near + rnd() * (far - near));
          const p = t.toWorld(s, d, 0, f);
          if (!clear(p.x, p.z, near * 0.85, room)) continue;
          const h = floor(p.x, p.z);
          // (in the pool; or deep under the bridge, where only trees come up again)
          if (h < y - 0.8 || (!trees && p.y - h > 4)) continue;
          put(p.x, h, p.z, zone(s));
          own.push([p.x, p.z, room]);
        }
  };
  // a green wall behind it all: big dark leaves side by side, higher further back
  for (const [from, len, wall] of lines)
    for (const [out, high, every] of lean
      ? [[7, 4.4, 5.2]]
      : [
          [6.2, 3, 4],
          [9.6, 5.4, 5.8],
        ])
      for (let m = 0; m < len; m += every)
        for (const side of [1, -1]) {
          const s = from + m;
          if (!from && m > t0 - 4 && m < t1 + 4) continue;
          // (where the river runs beside the road: on its other bank)
          const more = rnd() * 1.4;
          const o = [out, out + 8].find((x) => {
            const p = t.toWorld(s, side * (wall + x + more), 0, f);
            return clear(p.x, p.z, x - 1.6, 2);
          });
          if (o === undefined) continue;
          const p = t.toWorld(s, side * (wall + o + more), 0, f);
          const h0 = floor(p.x, p.z);
          if (h0 < y - 0.8 || p.y - h0 > 7) continue;
          const w = every * (0.62 + rnd() * 0.2),
            h = high * (0.75 + rnd() * 0.6),
            tip = (rnd() - 0.5) * w;
          const q = (a: number, up: number, b = 0) => [
            p.x + f.tx * a + f.bx * side * b,
            h0 - 0.3 + up,
            p.z + f.tz * a + f.bz * side * b,
          ];
          const c1 = shade(
            pick(rnd, zone(s) === 'swamp' ? BOG : DEEP),
            out > 8 ? 0.72 : 0.86 + rnd() * 0.16,
          );
          const top = q(tip, h, 1.4);
          if (out > 8)
            g.poly(
              [q(-w, 0), q(w, 0), q(w * 0.95, h * 0.7, 0.7), top, q(-w * 0.95, h * 0.65, 0.7)],
              c1,
            );
          else {
            // (close to the road one sees that it is a leaf: its halves, folded along the rib)
            g.poly([q(tip * 0.3, 0, -0.5), q(w, 0), q(w * 0.95, h * 0.68, 0.7), top], c1);
            g.poly(
              [q(tip * 0.3, 0, -0.5), q(-w, 0), q(-w * 0.95, h * 0.62, 0.7), top],
              shade(c1, 1.17),
            );
          }
        }
  row(
    lean ? 26 : 20,
    3,
    9,
    4.6,
    (x, h, z, at) => jungleTree(g, x, h, z, 0.85 + rnd() * 0.4, rnd, at === 'swamp' ? BOG : LEAF),
    true,
  );
  row(lean ? 16 : 11.5, 1.7, 5.5, 2.2, middle);
  row(lean ? 9 : 5.5, 0.7, 1.5, 1.3, low);
  c.scatter(14, 9, (x, z) => {
    if (clear(x, z, 9, 6) && floor(x, z) > y - 0.8) {
      farTree(g, x, floor(x, z), z, 1 + rnd() * 0.7, rnd);
      own.push([x, z, 6]);
    }
  });
}

/** dark water and lilies between the swamp's trail and the road */
function swampShapes({ t, g, y, floor, free, rnd }: LandCtx) {
  const c = t.cuts[1];
  const f = newFrame();
  const mud = rgbOf(0x5a5a34),
    wet = [rgbOf(0x3f7a5a), rgbOf(0x4a8a62)];
  for (let k = 0, n = 0; k < 160 && n < 13; k++) {
    // somewhere between the trail and the road round it
    const u = 0.15 + rnd() * 0.7,
      v = 0.2 + rnd() * 0.6;
    const a = t.toWorld(c.s0 + c.span * u, 0, 0, f),
      b = t.toWorld(CUT * 2 + c.len * u, 0, 0, f);
    const [x, z] = [a.x + (b.x - a.x) * v, a.z + (b.z - a.z) * v];
    const r = 2.4 + rnd() * 2.6;
    if (!free(x, z, t.wall + r) || Math.abs(floor(x, z) - y) > 0.03) continue;
    n++;
    const disc = (q: number, h: number, col: RGB) =>
      g.poly(
        Array.from({ length: 9 }, (_, i) => {
          const o = q * (1 + 0.16 * Math.sin(i * 2.6 + n));
          return [x + Math.cos((i / 9) * TAU) * o, y + h, z + Math.sin((i / 9) * TAU) * o];
        }),
        col,
      );
    disc(r + 0.7, 0.04 + n * 0.003, mud);
    disc(r, 0.09 + n * 0.003, wet[n % 2]);
    for (let i = 0; i < 2; i++) {
      const w = rnd() * TAU;
      const [px, pz] = [x + Math.cos(w) * r * 0.5, z + Math.sin(w) * r * 0.5];
      g.poly(
        Array.from({ length: 6 }, (_, j) => [
          px + Math.cos(j) * 0.7,
          y + 0.17,
          pz + Math.sin(j) * 0.7,
        ]),
        LEAF[3],
      );
    }
  }
}

export const jungle: Land = {
  hill: (y, steep, rnd) => {
    // the banks of the gorge and the pool: earth and rock
    if (y < -1.2) return shade(rnd < 0.5 ? rgbOf(0x8a7a58) : rgbOf(0x786a50), 0.86 + rnd * 0.2);
    if (steep > 0.62) return shade(rgbOf(0x8a7450), 0.85 + rnd * 0.2);
    const c = steep > 0.35 ? rgbOf(0x3f6a2e) : rnd < 0.33 ? rgbOf(0x2f7030) : rgbOf(0x387a32);
    return shade(c, 0.93 + rnd * 0.12);
  },

  shapes(c) {
    cliffShapes(c);
    templeShapes(c);
    templeRoad(c);
    bridgeShapes(c);
    poolShapes(c);
    swampShapes(c);
    forest(c);
  },

  curtain(m: Mouth) {
    const { t, g, glow, at, half, rnd } = m;
    const here = at(0, 0, 0),
      f = t.frame(CUT, newFrame());
    const first = Math.hypot(here[0] - f.x, here[2] - f.z) < t.cuts[0].len / 2;
    if (first) return sheet(glow, mouthFall(t), rnd, 0.35);
    // out again: lianas and leaves in front of the cave
    const W = 0.62;
    for (let row = 0; row < 2; row++)
      for (let d = -half; d < half; d += W) {
        const low = 0.3 + rnd() * 1.1,
          k = -0.8 - row * 0.8;
        g.poly(
          [
            at(k, d, 7.4),
            at(k, d + W * 1.15, 7.4),
            at(k, d + W * 0.8, low),
            at(k, d + W * 0.3, low),
          ],
          shade(pick(rnd, LEAF), 0.6 + 0.25 * row + rnd() * 0.15),
        );
      }
  },

  live({ root, mat, t }) {
    const g = new Geo();
    let k = 1;
    const rnd = () => ((k = (k * 16807) % 2147483647) % 1000) / 1000;
    for (const f of [mouthFall(t), ...fallsOf(t)]) streaks(g, f, rnd);
    // (it shines: no light on it)
    for (let i = 3; i < g.col.length; i += 4) g.col[i] = 0;
    const node = root.addChild(new Mesh3D({ geometry: g.build(), material: mat }));
    let y = 0;
    return {
      tick(dt) {
        y = (y + dt * 11) % BEAT;
        node.y = -y;
      },
    };
  },
};
