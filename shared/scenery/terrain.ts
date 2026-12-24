/**
 * Landscapes as height functions (metres, x and z on the ground): pure maths, so a server can use
 * the same ground for its collisions that client/js/common/3d/ground.ts draws.
 *
 *   const isle = islandShape({ size: 40, seed: 3 });
 *   isle.height(x, z)            // below 0: under water (the water level is 0)
 *   const land = hills({ height: 4, flat: 12, seed: 7 });      // flat around the middle: the arena
 */
import { lerp as mix, smoothstep } from '../kit/geom.ts';
import { fractal, hash2, noise } from '../kit/noise.ts';

export type HeightFn = (x: number, z: number) => number;

export interface LandOptions {
  seed?: number;
  /** the highest hills (m) */
  height?: number;
  /** from hill to hill (m) */
  scale?: number;
  /** the radius around the middle that stays level (y = 0), where the game is played */
  flat?: number;
}

/** 0 on the level middle … 1 out in the hills */
const outside = (x: number, z: number, flat: number) =>
  flat ? smoothstep(flat, flat * 1.9, Math.hypot(x, z)) : 1;

export const level: HeightFn = () => 0;

/** Rolling hills. */
export function hills({ seed = 1, height = 4, scale = 26, flat = 0 }: LandOptions = {}): HeightFn {
  return (x, z) => {
    const k = outside(x, z, flat);
    return k && k * height * smoothstep(0.25, 0.85, fractal(x / scale, z / scale, 1, seed));
  };
}

/** Dunes: long ridges, soft on the side of the wind and steep behind. */
export function dunes({ seed = 1, height = 3, scale = 22, flat = 0 }: LandOptions = {}): HeightFn {
  return (x, z) => {
    const k = outside(x, z, flat);
    if (!k) return 0;
    const bend = noise(x / scale / 1.6, z / scale / 1.6, 1, seed) * 2.2;
    const p = (x * 0.35 + z) / scale + bend;
    const f = p - Math.floor(p);
    const ridge = f < 0.72 ? smoothstep(0, 1, f / 0.72) : 1 - smoothstep(0, 1, (f - 0.72) / 0.28);
    return k * height * ridge * (0.35 + 0.65 * noise(x / scale + 40, z / scale, 1, seed + 9));
  };
}

/** A moon: craters of all sizes with a rim, on a slightly uneven plain. */
export function craters({ seed = 1, height = 1.6, scale = 17, flat = 0 }: LandOptions = {}) {
  const one = (x: number, z: number, cell: number, deep: number, s: number) => {
    let h = 0;
    const ix = Math.floor(x / cell),
      iz = Math.floor(z / cell);
    for (let i = ix - 1; i <= ix + 1; i++)
      for (let j = iz - 1; j <= iz + 1; j++) {
        const r = cell * mix(0.14, 0.42, hash2(i, j, s) ** 2);
        const cx = (i + 0.3 + 0.4 * hash2(i, j, s + 1)) * cell,
          cz = (j + 0.3 + 0.4 * hash2(i, j, s + 2)) * cell;
        const q = Math.hypot(x - cx, z - cz) / r;
        if (q > 1.6) continue;
        const d = deep * (r / cell) * 2.6;
        // a bowl, and a rim that slopes away
        h += q < 1 ? d * (1.35 * q ** 3 - 1) : d * 0.35 * (1 - smoothstep(1, 1.6, q));
      }
    return h;
  };
  const f: HeightFn = (x, z) => {
    const k = outside(x, z, flat);
    if (!k) return 0;
    const h =
      one(x, z, scale, height, seed) +
      one(x + 31, z + 7, scale * 0.36, height * 0.36, seed + 5) +
      (fractal(x / 30, z / 30, 1, seed + 11) - 0.5) * height * 0.9;
    return k * h;
  };
  return f;
}

export interface IslandOptions {
  /** from shore to shore, about (m) */
  size?: number;
  seed?: number;
  /** the hills in the middle (m), default a twelfth of the size */
  height?: number;
  /** the share of the radius that is beach */
  beach?: number;
  /** the radius around the middle that stays level, for buildings and a game */
  flat?: number;
}

export interface IslandShape {
  size: number;
  /** the ground above the water level (0); the sea floor is negative */
  height: HeightFn;
  /** 1 in the middle, 0 at the shore, negative out at sea */
  inland: HeightFn;
  /** how far inland (see there) the beach reaches */
  beach: number;
}

/** An island in the sea: a wavy shore, a beach, a green top with hills. */
export function islandShape({
  size = 40,
  seed = 1,
  height = size / 12,
  beach = 0.24,
  flat = 0,
}: IslandOptions = {}): IslandShape {
  const top = 0.55 + size * 0.006;
  // the radius over the angle: a few bays and headlands (whole waves: it closes)
  const ph = [0, 1, 2, 3].map((i) => hash2(i, 7, seed) * Math.PI * 2);
  const radius = (a: number) =>
    size *
    0.5 *
    (0.86 +
      0.075 * Math.sin(2 * a + ph[0]) +
      0.055 * Math.sin(3 * a + ph[1]) +
      0.04 * Math.sin(5 * a + ph[2]) +
      0.02 * Math.sin(9 * a + ph[3]));
  const inland: HeightFn = (x, z) => 1 - Math.hypot(x, z) / radius(Math.atan2(z, x));
  return {
    size,
    beach,
    inland,
    height(x, z) {
      const e = inland(x, z);
      if (e < 0) return Math.max(-size * 0.12, e * size * 0.16);
      const sand = top * smoothstep(0, beach * 1.15, e) * 0.9 + e * 0.1;
      const k = smoothstep(beach * 1.1, beach + 0.45, e);
      if (!k) return sand;
      const calm = flat ? smoothstep(flat, flat * 1.8, Math.hypot(x, z)) : 1;
      return sand + k * calm * height * smoothstep(0.25, 0.8, fractal(x / 13, z / 13, 1, seed + 3));
    },
  };
}

/** Levels the ground under buildings: `y` (default: the height in the middle) within `r`, soft edges. */
export function levelled(
  f: HeightFn,
  spots: { x: number; z: number; r: number; y?: number }[],
): HeightFn {
  const list = spots.map((s) => ({ ...s, y: s.y ?? f(s.x, s.z) }));
  return (x, z) => {
    let h = f(x, z);
    for (const s of list) {
      const d = Math.hypot(x - s.x, z - s.z);
      if (d < s.r * 1.6) h = mix(s.y, h, smoothstep(s.r, s.r * 1.6, d));
    }
    return h;
  };
}

/** Distance of a point to a line of points (m): paths, roads, rivers. */
export function pathDistance(path: readonly (readonly [number, number])[], x: number, z: number) {
  let best = Infinity;
  for (let i = 0; i < path.length - 1; i++) {
    const [ax, az] = path[i],
      dx = path[i + 1][0] - ax,
      dz = path[i + 1][1] - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(ax + dx * t - x, az + dz * t - z));
  }
  return best;
}
