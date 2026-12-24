/**
 * Low-poly geometry for PixiJS 3D: collect triangles with flat normals and vertex colours, then
 * turn them into one Geometry3D (one draw call for a whole static scene).
 *
 * Axes: x right, y up, z towards the viewer at yaw 0 … in the games: map x → x, map y → z.
 */
import { Mesh, type RGB } from '/shared/models/mesh.js';
import { Geometry3D } from './pixi3d.js';

export { rgbOf, shade, type RGB } from '/shared/models/mesh.js';

/** A mesh as PixiJS 3D wants it. */
export function geometryOf(m: Mesh): Geometry3D {
  return new Geometry3D({
    positions: new Float32Array(m.pos),
    normals: new Float32Array(m.nor),
    colors: new Float32Array(m.col),
    uvs: new Float32Array(m.uv),
    indices: new Uint32Array(m.idx),
  });
}

/** Collects triangles with normals and colours, then becomes one Geometry3D. */
export class Geo extends Mesh {
  build(): Geometry3D {
    return geometryOf(this);
  }
}

export interface GridOptions {
  height(x: number, z: number): number;
  /** texture coordinates of a point */
  uv(x: number, z: number): [number, number];
  /** colours for a material with `vertexColors` (1, 1, 1: as the texture is) */
  color?(x: number, z: number): RGB;
  /** every other square is cut the other way: no stripes on wide calm surfaces */
  alternate?: boolean;
  /**
   * for a FlatMaterial, which ignores normals: they all point up, and `height` is asked once per
   * point instead of five times
   */
  flat?: boolean;
}

/**
 * Grid lines around 0 for `lineGrid`: every `step` metres up to ± `core`, then further and further
 * apart up to ± `far` – small triangles where the game is, big ones at the horizon.
 */
export function gridLines(core: number, step: number, far: number): number[] {
  const half: number[] = [];
  const n = Math.max(1, Math.round(core / step));
  for (let i = 1; i <= n; i++) half.push((i / n) * core);
  for (let x = core, d = step; x < far;) half.push((x = Math.min(far, x + (d *= 1.32))));
  return [...half.map((v) => -v).reverse(), 0, ...half];
}

/** A terrain mesh with its lines at the given x and z, smooth normals and texture coordinates. */
export function lineGrid(xs: number[], zs: number[], o: GridOptions): Geometry3D {
  const nx = xs.length,
    nz = zs.length;
  const pos = new Float32Array(nx * nz * 3);
  const uv = new Float32Array(nx * nz * 2);
  const nor = new Float32Array(nx * nz * 3);
  const col = o.color && new Float32Array(nx * nz * 4);
  const h = o.height;
  const size = (l: number[], i: number) => (i ? l[i] - l[i - 1] : l[1] - l[0]);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const x = xs[i],
        z = zs[j];
      const k = j * nx + i;
      pos[k * 3] = x;
      pos[k * 3 + 1] = h(x, z);
      pos[k * 3 + 2] = z;
      const [u, v] = o.uv(x, z);
      uv[k * 2] = u;
      uv[k * 2 + 1] = v;
      if (o.flat) nor[k * 3 + 1] = 1;
      else {
        const sx = size(xs, i),
          sz = size(zs, j);
        const gx = (h(x + sx / 2, z) - h(x - sx / 2, z)) / sx,
          gz = (h(x, z + sz / 2) - h(x, z - sz / 2)) / sz;
        const l = Math.hypot(gx, 1, gz);
        nor[k * 3] = -gx / l;
        nor[k * 3 + 1] = 1 / l;
        nor[k * 3 + 2] = -gz / l;
      }
      if (col) col.set([...o.color!(x, z), 1], k * 4);
    }
  }
  const idx = new Uint32Array((nx - 1) * (nz - 1) * 6);
  let n = 0;
  for (let j = 0; j < nz - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i,
        b = a + 1,
        c = a + nx,
        d = c + 1;
      idx.set(o.alternate && (i + j) % 2 ? [a, c, d, a, d, b] : [a, c, b, b, c, d], n);
      n += 6;
    }
  }
  return new Geometry3D({
    positions: pos,
    uvs: uv,
    normals: nor,
    indices: idx,
    ...(col ? { colors: col } : {}),
  });
}

export interface HeightGrid {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  /** cell size (m), default 1 */
  step?: number;
  height(x: number, z: number): number;
  /** texture coordinates of a point (default: 0…1 over the grid) */
  uv?(x: number, z: number): [number, number];
  color?(x: number, z: number): RGB;
  /** for a FlatMaterial: no normals (see GridOptions) */
  flat?: boolean;
}

/** A terrain mesh over a height function, with smooth normals and texture coordinates. */
export function heightGrid(o: HeightGrid): Geometry3D {
  const step = o.step ?? 1;
  const lines = (a: number, b: number) =>
    Array.from({ length: Math.round((b - a) / step) + 1 }, (_, i) => a + i * step);
  return lineGrid(lines(o.x0, o.x1), lines(o.z0, o.z1), {
    ...o,
    uv: o.uv ?? ((x, z) => [(x - o.x0) / (o.x1 - o.x0), (z - o.z0) / (o.z1 - o.z0)]),
  });
}
