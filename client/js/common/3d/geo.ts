/**
 * Low-poly geometry for PixiJS 3D: collect triangles with flat normals and vertex colours, then
 * turn them into one Geometry3D (one draw call for a whole static scene).
 *
 * Axes: x right, y up, z towards the viewer at yaw 0 … in the games: map x → x, map y → z.
 */
import { Mesh } from '/shared/models/mesh.js';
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
}

/** A terrain mesh over a height function, with smooth normals and texture coordinates. */
export function heightGrid(o: HeightGrid): Geometry3D {
  const step = o.step ?? 1;
  const nx = Math.round((o.x1 - o.x0) / step) + 1,
    nz = Math.round((o.z1 - o.z0) / step) + 1;
  const pos = new Float32Array(nx * nz * 3);
  const uv = new Float32Array(nx * nz * 2);
  const nor = new Float32Array(nx * nz * 3);
  const uvOf =
    o.uv ?? ((x: number, z: number) => [(x - o.x0) / (o.x1 - o.x0), (z - o.z0) / (o.z1 - o.z0)]);
  const h = o.height;
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const x = o.x0 + i * step,
        z = o.z0 + j * step;
      const k = j * nx + i;
      pos[k * 3] = x;
      pos[k * 3 + 1] = h(x, z);
      pos[k * 3 + 2] = z;
      const [u, v] = uvOf(x, z);
      uv[k * 2] = u;
      uv[k * 2 + 1] = v;
      const gx = h(x + step / 2, z) - h(x - step / 2, z),
        gz = h(x, z + step / 2) - h(x, z - step / 2);
      const l = Math.hypot(gx, step, gz);
      nor[k * 3] = -gx / l;
      nor[k * 3 + 1] = step / l;
      nor[k * 3 + 2] = -gz / l;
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
      idx.set([a, c, b, b, c, d], n);
      n += 6;
    }
  }
  return new Geometry3D({ positions: pos, uvs: uv, normals: nor, indices: idx });
}
