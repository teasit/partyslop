/**
 * Low-poly trees for 3D party games (Golf, Schnappschuss Spektakel …): built into a `Geo`, so a
 * whole forest stays one mesh, or turned into a few shapes for `Props` (one draw call, single
 * trees can be hidden).
 *
 * - `fir`: tiers with a ragged, drooping star outline and a dark underside, a root flare
 * - `leafy`: a round crown of jittered blobs on a forked trunk
 * - `poplar`: a tall, narrow crown of stacked blobs
 * - `birch`: a white trunk with dark marks and a loose, light crown
 *
 * Everything is deterministic from `seed` (no Math.random): the same tree on every screen. Colours
 * get a lighter top and a darker underside baked in; the scene's light does the rest.
 */
import { Geo, rgbOf, shade, type RGB } from './geo.js';
import type { Geometry3D } from './pixi3d.js';

type V3 = [number, number, number];

/** A small deterministic random source (mulberry32). */
export function treeRng(seed: number): () => number {
  let a = (seed | 0) + 0x6d2b79f5;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const mixRGB = (a: RGB, b: RGB, k: number): RGB => [
  a[0] + (b[0] - a[0]) * k,
  a[1] + (b[1] - a[1]) * k,
  a[2] + (b[2] - a[2]) * k,
];

/** A triangle whose front faces away from `center` (Geo.poly takes the normal from the corners). */
function tri(g: Geo, a: V3, b: V3, c: V3, col: RGB, center: V3) {
  const ux = b[0] - a[0],
    uy = b[1] - a[1],
    uz = b[2] - a[2];
  const vx = c[0] - a[0],
    vy = c[1] - a[1],
    vz = c[2] - a[2];
  const nx = uy * vz - uz * vy,
    ny = uz * vx - ux * vz,
    nz = ux * vy - uy * vx;
  const mx = (a[0] + b[0] + c[0]) / 3 - center[0],
    my = (a[1] + b[1] + c[1]) / 3 - center[1],
    mz = (a[2] + b[2] + c[2]) / 3 - center[2];
  if (nx * mx + ny * my + nz * mz >= 0) g.poly([a, b, c], col);
  else g.poly([a, c, b], col);
}

/** light from above and one side: the colour of a face by its height in the shape and direction */
function lit(c: RGB, up: number, side: number): RGB {
  return shade(c, 0.72 + 0.28 * up + 0.12 * side);
}

/**
 * A jittered low-poly ball (a crown, a bush, a rock …): `rings` latitude rings of `seg` corners,
 * each corner pushed in or out by up to `jitter` (share of the radius).
 */
export function blob(
  g: Geo,
  x: number,
  y: number,
  z: number,
  rx: number,
  ry: number,
  rz: number,
  c: RGB,
  rnd: () => number,
  { seg = 7, rings = 3, jitter = 0.18, phase = rnd() * 6 } = {},
) {
  const center: V3 = [x, y, z];
  const top: V3 = [x, y + ry * (1 - jitter * 0.3 * rnd()), z];
  const bottom: V3 = [x, y - ry * (0.85 + 0.1 * rnd()), z];
  const ring: V3[][] = [];
  for (let j = 1; j <= rings; j++) {
    const lat = Math.PI / 2 - (j / (rings + 1)) * Math.PI;
    const row: V3[] = [];
    for (let i = 0; i < seg; i++) {
      const a = phase + ((i + (j % 2) * 0.5) / seg) * Math.PI * 2;
      const k = 1 + (rnd() * 2 - 1) * jitter;
      row.push([
        x + Math.cos(lat) * Math.cos(a) * rx * k,
        y + Math.sin(lat) * ry * k,
        z + Math.cos(lat) * Math.sin(a) * rz * k,
      ]);
    }
    ring.push(row);
  }
  const col = (p: V3[]) => {
    const my = (p.reduce((s, v) => s + v[1], 0) / p.length - (y - ry)) / (2 * ry);
    const mx = p.reduce((s, v) => s + v[0] - x, 0) / p.length / rx;
    const mz = p.reduce((s, v) => s + v[2] - z, 0) / p.length / rz;
    return lit(c, Math.max(0, Math.min(1, my)), -(mx * 0.6 + mz * 0.8));
  };
  for (let i = 0; i < seg; i++) {
    const n = (i + 1) % seg;
    tri(g, top, ring[0][i], ring[0][n], col([top, ring[0][i], ring[0][n]]), center);
    const last = ring[rings - 1];
    tri(g, bottom, last[n], last[i], col([bottom, last[i], last[n]]), center);
  }
  for (let j = 0; j < rings - 1; j++) {
    const a = ring[j],
      b = ring[j + 1];
    // neighbouring rings are offset by half a segment (ring j+1 = j+1 in the loop above): two
    // triangles per step make a band of diamonds. The corner of the next ring between a[i] and
    // a[i+1] is b[i] when that ring is shifted forward, b[i+1] when it is shifted back.
    const fwd = (j + 2) % 2 === 1;
    for (let i = 0; i < seg; i++) {
      const n = (i + 1) % seg;
      const mid = fwd ? b[i] : b[n];
      tri(g, a[i], a[n], mid, col([a[i], a[n], mid]), center);
      if (fwd) tri(g, a[n], b[n], b[i], col([a[n], b[n], b[i]]), center);
      else tri(g, a[i], b[n], b[i], col([a[i], b[n], b[i]]), center);
    }
  }
}

/**
 * One tier of a fir: a cone whose base is a ragged star (long points droop), closed underneath
 * with a darker, slightly hollow face.
 */
function firTier(
  g: Geo,
  x: number,
  y: number,
  z: number,
  r: number,
  h: number,
  c: RGB,
  rnd: () => number,
  phase: number,
  points = 9,
) {
  const apex: V3 = [x + (rnd() - 0.5) * r * 0.08, y + h, z + (rnd() - 0.5) * r * 0.08];
  const center: V3 = [x, y + h * 0.35, z];
  const base: V3[] = [];
  for (let i = 0; i < points * 2; i++) {
    const a = phase + (i / (points * 2)) * Math.PI * 2;
    const long = i % 2 === 0;
    const k = long ? 1 + (rnd() - 0.5) * 0.18 : 0.72 + rnd() * 0.08;
    const droop = long ? h * (0.08 + rnd() * 0.06) : -h * 0.02;
    base.push([x + Math.cos(a) * r * k, y - droop, z + Math.sin(a) * r * k]);
  }
  const under: V3 = [x, y + h * 0.18, z];
  for (let i = 0; i < base.length; i++) {
    const a = base[i],
      b = base[(i + 1) % base.length];
    const side = Math.cos(phase + ((i + 0.5) / base.length) * Math.PI * 2 - 2.2);
    tri(g, a, apex, b, lit(c, 0.55 + (i % 2) * 0.2, side), center);
    // underneath: the dark inside of the branches (front faces down)
    g.poly([a, b, under], shade(c, 0.45));
  }
}

export interface TreeOptions {
  /** total height (m) */
  height: number;
  /** crown radius (m) */
  radius: number;
  seed: number;
  leaf?: RGB;
  trunk?: RGB;
  /** far scenery (a rim of forest): fewer corners */
  low?: boolean;
}

const FIR_GREEN = rgbOf(0x24663a);
const LEAF_GREEN = rgbOf(0x3d9c3c);
const BARK = rgbOf(0x5a3a22);

/** A fir: 4–5 tiers getting smaller to a light tip, a short trunk with a root flare. */
export function fir(g: Geo, x: number, y: number, z: number, o: TreeOptions) {
  const rnd = treeRng(o.seed);
  const leaf = o.leaf ?? FIR_GREEN;
  const trunk = o.trunk ?? BARK;
  const H = o.height,
    R = o.radius;
  // the trunk (root flare under the ground line)
  g.cone(x, y - 0.3, z, R * 0.2, R * 0.12, H * 0.3 + 0.3, o.low ? 4 : 6, trunk, rnd() * 6);
  if (!o.low) g.cone(x, y - 0.05, z, R * 0.32, R * 0.15, 0.35, 6, shade(trunk, 0.85), rnd() * 6);
  const tiers = o.low ? 3 : H > 6 ? 5 : 4;
  const start = H * 0.16;
  let ty = start;
  for (let i = 0; i < tiers; i++) {
    const k = i / (tiers - 1);
    const r = R * (1 - k * 0.72);
    const h = ((H - start) / tiers) * (1.75 - k * 0.25);
    const col = mixRGB(shade(leaf, 0.85 + (rnd() - 0.5) * 0.08), shade(leaf, 1.25), k * 0.8);
    firTier(g, x, y + ty, z, r, h, col, rnd, rnd() * 6, o.low ? 6 : i < 2 ? 9 : 7);
    ty += ((H - start) / tiers) * (o.low ? 0.8 : 0.86);
  }
}

/** A leafy tree: a forked trunk and a crown of 4–6 overlapping blobs. */
export function leafy(g: Geo, x: number, y: number, z: number, o: TreeOptions) {
  const rnd = treeRng(o.seed);
  const leaf = o.leaf ?? LEAF_GREEN;
  const trunk = o.trunk ?? BARK;
  const H = o.height,
    R = o.radius;
  const fork = H * 0.42;
  g.cone(x, y - 0.4, z, R * 0.13, R * 0.08, fork + 0.4, 6, trunk, rnd() * 6);
  // two branches into the crown
  for (let i = 0; i < 2; i++) {
    const a = rnd() * Math.PI * 2;
    const bx = x + Math.cos(a) * R * 0.35,
      bz = z + Math.sin(a) * R * 0.35;
    g.poly(
      [
        [x - R * 0.05, y + fork - 0.1, z],
        [x + R * 0.05, y + fork - 0.1, z],
        [bx, y + fork + H * 0.2, bz],
      ],
      shade(trunk, 0.9),
    );
    g.poly(
      [
        [x + R * 0.05, y + fork - 0.1, z],
        [x - R * 0.05, y + fork - 0.1, z],
        [bx, y + fork + H * 0.2, bz],
      ],
      shade(trunk, 0.75),
    );
  }
  const cy = y + H - R * 0.95;
  // the big middle, then smaller ones around and on top
  blob(g, x, cy, z, R * 0.82, R * 0.72, R * 0.82, shade(leaf, 0.92), rnd, { seg: 8 });
  const n = 4 + Math.floor(rnd() * 3);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rnd() * 0.6;
    const d = R * (0.45 + rnd() * 0.15);
    const s = R * (0.42 + rnd() * 0.18);
    const up = (rnd() - 0.3) * R * 0.5;
    const tint = mixRGB(shade(leaf, 0.85), shade(leaf, 1.18), rnd());
    blob(g, x + Math.cos(a) * d, cy + up, z + Math.sin(a) * d, s, s * 0.85, s, tint, rnd, {
      seg: 6,
      rings: 2,
    });
  }
  blob(g, x, cy + R * 0.55, z, R * 0.5, R * 0.42, R * 0.5, shade(leaf, 1.2), rnd, {
    seg: 6,
    rings: 2,
  });
}

/** A poplar: a tall, narrow crown of three stacked blobs. */
export function poplar(g: Geo, x: number, y: number, z: number, o: TreeOptions) {
  const rnd = treeRng(o.seed);
  const leaf = o.leaf ?? rgbOf(0x2f8a3a);
  const trunk = o.trunk ?? BARK;
  const H = o.height,
    R = o.radius;
  g.cone(x, y - 0.4, z, R * 0.2, R * 0.12, H * 0.3, 5, trunk, rnd() * 6);
  const parts = 3;
  for (let i = 0; i < parts; i++) {
    const k = i / (parts - 1);
    const ry = (H * 0.78) / parts / 1.5;
    const cy = y + H * 0.2 + ry + i * ry * 1.45;
    const r = R * (1 - k * 0.45);
    blob(g, x, cy, z, r, ry * 1.1, r, mixRGB(shade(leaf, 0.85), shade(leaf, 1.2), k), rnd, {
      seg: 7,
      rings: 3,
      jitter: 0.14,
    });
  }
}

/** A birch: a white trunk with dark marks, a loose, light green crown. */
export function birch(g: Geo, x: number, y: number, z: number, o: TreeOptions) {
  const rnd = treeRng(o.seed);
  const leaf = o.leaf ?? rgbOf(0x7cb342);
  const bark = rgbOf(0xe8e4d8);
  const H = o.height,
    R = o.radius;
  const tall = H * 0.62;
  g.cone(x, y - 0.4, z, R * 0.1, R * 0.06, tall + 0.4, 6, bark, rnd() * 6);
  // the dark marks: short dark bands
  for (let i = 0; i < 4; i++) {
    const my = y + tall * (0.15 + i * 0.2 + rnd() * 0.08);
    const r = R * (0.1 - (my - y) / tall / 25) + 0.01;
    g.cone(x, my, z, r, r, 0.08, 6, rgbOf(0x2a2622), rnd() * 6);
  }
  for (let i = 0; i < 5; i++) {
    const a = rnd() * Math.PI * 2;
    const d = R * rnd() * 0.45;
    const s = R * (0.38 + rnd() * 0.2);
    const cy = y + tall + (rnd() - 0.2) * R * 0.9;
    blob(
      g,
      x + Math.cos(a) * d,
      cy,
      z + Math.sin(a) * d,
      s,
      s * 1.05,
      s,
      shade(leaf, 0.85 + rnd() * 0.35),
      rnd,
      {
        seg: 6,
        rings: 2,
        jitter: 0.25,
      },
    );
  }
}

export type TreeKind = 'fir' | 'leafy' | 'poplar' | 'birch';
const BUILD = { fir, leafy, poplar, birch } as const;

/** One tree into a Geo by kind. */
export function tree(g: Geo, kind: TreeKind, x: number, y: number, z: number, o: TreeOptions) {
  BUILD[kind](g, x, y, z, o);
}

/**
 * Shapes for `Props` (at the origin, the ground at y = 0): one per entry, e.g. three firs with
 * different seeds so a forest doesn't repeat itself.
 */
export function treeShapes(list: ({ kind: TreeKind } & TreeOptions)[]): Geometry3D[] {
  return list.map(({ kind, ...o }) => {
    const g = new Geo();
    tree(g, kind, 0, 0, 0, o);
    return g.build();
  });
}
