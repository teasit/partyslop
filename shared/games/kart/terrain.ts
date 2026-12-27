/**
 * Vollgas – hills that carry the road (`relief: 'hills'`): a grid of heights made from the track
 * alone. Near a road the ground lies just under it, between two roads somewhere between them, and
 * far out it goes down to the level of the lowest road. Where one road crosses over another the
 * lower one wins, so the upper one becomes a bridge. It does not rise to a road on posts (`piers`).
 *
 * The scene draws the same triangles that `at` measures: what stands on a hill touches it.
 */
import { DS, F_GAP, F_LOOP, F_PIER, GROUND_UNDER, type Track } from './track.ts';

/** the squares of the grid (m) */
export const CELL = 6;
/** the hills end this far outside the track's bounds (m) */
const MARGIN = 72;
/** … and go down to the lowest level over this distance from the road (m) */
const FALL = 62;
/** every so many samples of the road count */
const EVERY = 6;

export interface Terrain {
  x0: number;
  z0: number;
  /** points of the grid along x and z */
  nx: number;
  nz: number;
  /** their heights, row by row (z) */
  h: Float32Array;
  /** the height of the ground at a place */
  at(x: number, z: number): number;
}

function build(t: Track): Terrain {
  const b = t.box;
  const x0 = b.x0 - MARGIN,
    z0 = b.z0 - MARGIN;
  const nx = Math.ceil((b.x1 + MARGIN - x0) / CELL) + 1,
    nz = Math.ceil((b.z1 + MARGIN - z0) / CELL) + 1;
  const base = t.minY - GROUND_UNDER;
  const h = new Float32Array(nx * nz);
  const ribbons: [number, number, number][] = [
    [0, t.n, t.wall],
    ...t.cuts.map((c): [number, number, number] => [c.base, c.base + c.n, c.wall]),
  ];
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const x = x0 + i * CELL,
        z = z0 + j * CELL;
      let sum = 0,
        weight = 0,
        near = Infinity,
        top = Infinity;
      for (const [i0, i1, wall] of ribbons)
        for (let k = i0; k < i1; k += EVERY) {
          const dx = x - t.px[k],
            dz = z - t.pz[k];
          const q = dx * dx + dz * dz;
          const hole = (t.flags[k] & F_GAP) !== 0;
          if (!hole && !(t.flags[k] & (F_LOOP | F_PIER))) {
            const w = 1 / (q + 30) ** 2;
            sum += w * t.py[k];
            weight += w;
            near = Math.min(near, q);
          }
          // under every road, with its slope and its bank
          const reach = wall + CELL * 1.5;
          if (q > reach * reach * 2) continue;
          const flat = Math.hypot(t.tx[k], t.tz[k]) || 1;
          const along = (dx * t.tx[k] + dz * t.tz[k]) / flat,
            side = Math.abs(dx * t.tz[k] - dz * t.tx[k]) / flat;
          if (Math.abs(along) > CELL * 1.5 || side > reach) continue;
          const low = Math.abs(t.by[k]) * wall + GROUND_UNDER + (hole ? 7 : 0);
          top = Math.min(top, t.py[k] + (t.ty[k] / flat) * along - low);
        }
      const out = Math.min(1, Math.max(0, (Math.sqrt(near) - t.wall - CELL) / FALL));
      const up = 1 - out * out * (3 - 2 * out);
      const y = base + Math.max(0, sum / weight - GROUND_UNDER - base) * up;
      h[j * nx + i] = Math.max(base - (top < Infinity ? 7 : 0), Math.min(y, top));
    }
  const at = (x: number, z: number) => {
    const u = (x - x0) / CELL,
      v = (z - z0) / CELL;
    const i = Math.floor(u),
      j = Math.floor(v);
    if (i < 0 || j < 0 || i >= nx - 1 || j >= nz - 1) return base;
    const [p, q] = [u - i, v - j];
    const a = h[j * nx + i],
      e = h[(j + 1) * nx + i + 1];
    // each square is two triangles, cut from (0, 0) to (1, 1)
    if (p > q) {
      const m = h[j * nx + i + 1];
      return a + (m - a) * p + (e - m) * q;
    }
    const m = h[(j + 1) * nx + i];
    return a + (m - a) * q + (e - m) * p;
  };
  return { x0, z0, nx, nz, h, at };
}

const cache = new WeakMap<Track, Terrain>();

/** The hills of a track (made once per track). */
export function terrainOf(t: Track): Terrain {
  let x = cache.get(t);
  if (!x) cache.set(t, (x = build(t)));
  return x;
}
