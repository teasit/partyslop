/**
 * The sky around a 3D world, as plain data and maths (the client's sky3d.ts puts it on the screen):
 *
 * - `paintSky`: the gradient in bands with the glow around the sun and nebulae, dithered, as pixels
 *   of an all-round picture (x: the direction, y: from straight up to straight down)
 * - `skyBodies`, `horizon` (./horizon.ts), `cloudMesh`, `starMesh`: low-poly things on a ball of
 *   radius 1 around the eye
 *
 * Directions are azimuth and elevation in degrees: azimuth 0 looks along +x, 90 along +z (as the
 * yaw of the games), −90 along −z.
 */
import { Mesh, rgbOf, shade, type RGB } from '../models/mesh.ts';
import { rng } from '../rng.ts';
import { lerp as mix, smoothstep } from '../kit/geom.ts';
import { hash2 } from '../kit/noise.ts';
import { bayer, lerpColor } from './tiles.ts';

const D2R = Math.PI / 180;

export interface SkyColors {
  /** colours by elevation (degrees), from the horizon up */
  stops: [number, number][];
  /** under the horizon: the colour of the haze (default: the first stop) */
  below?: number;
  /** how many bands from the horizon to straight up */
  bands?: number;
  /** light around a direction (the sun) */
  glow?: { az: number; el: number; color: number; size: number; strength?: number };
  /** coloured gas between the stars, and how much of the sky it fills (0 … 1) */
  nebula?: { colors: number[]; fill?: number; seed?: number };
}

export type SkyBody = {
  az: number;
  el: number;
  /** the diameter (degrees; the real moon has 0.5, a pretty one 8 – 20) */
  size: number;
} & (
  | { kind: 'sun'; color: number; rim?: number }
  /** the striped sun of the eighties */
  | { kind: 'retro'; top: number; bottom: number }
  /** `phase`: how much is dark, 0 full … 0.7 a crescent */
  | { kind: 'moon'; color: number; phase?: number }
  | { kind: 'planet'; colors: number[]; ring?: number; tilt?: number }
);

export interface CloudLook {
  count: number;
  light: number;
  dark: number;
  /** elevations (degrees) */
  el?: [number, number];
  /** widths (degrees) */
  size?: [number, number];
  /** degrees per second */
  speed?: number;
  /** flat streaks (0.4) … towers (1.4) */
  puff?: number;
  seed?: number;
}

/** A unit vector. */
export function skyDir(az: number, el: number): [number, number, number] {
  const c = Math.cos(el * D2R);
  return [Math.cos(az * D2R) * c, Math.sin(el * D2R), Math.sin(az * D2R) * c];
}

/** The colour of the plain gradient at an elevation. */
export function skyColor(stops: [number, number][], el: number): number {
  if (el <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) {
    const [e1, c1] = stops[i],
      [e0, c0] = stops[i - 1];
    if (el <= e1) return lerpColor(c0, c1, (el - e0) / (e1 - e0));
  }
  return stops[stops.length - 1][1];
}

/** smooth noise in space, so that a nebula has no seam */
function noise3(x: number, y: number, z: number, seed: number) {
  const iz = Math.floor(z),
    fz = smoothstep(0, 1, z - iz);
  const plane = (k: number) => {
    const ix = Math.floor(x),
      iy = Math.floor(y);
    const u = smoothstep(0, 1, x - ix),
      v = smoothstep(0, 1, y - iy);
    const s = seed + k * 131;
    return mix(
      mix(hash2(ix, iy, s), hash2(ix + 1, iy, s), u),
      mix(hash2(ix, iy + 1, s), hash2(ix + 1, iy + 1, s), u),
      v,
    );
  };
  return mix(plane(iz), plane(iz + 1), fz);
}

/** The all-round sky, `w` × `w / 2` pixels, RGBA. */
export function paintSky(
  sky: SkyColors,
  w = 1024,
): { w: number; h: number; data: Uint8ClampedArray<ArrayBuffer> } {
  const h = w / 2;
  const data = new Uint8ClampedArray(w * h * 4);
  const bands = sky.bands ?? 12;
  const { stops, glow, nebula } = sky;
  const top = 90;
  // one colour per band; more of them near the horizon, where the games look
  const at = (b: number) => skyColor(stops, (Math.max(0, Math.min(bands, b)) / bands) ** 1.7 * top);
  const colors = Array.from({ length: bands + 1 }, (_, b) => at(b));
  // the gas is worked out on a coarse grid and blended in between
  const G = 128;
  const gas = nebula && new Float32Array((G + 1) * (G / 2 + 1));
  if (gas)
    for (let j = 0; j <= G / 2; j++)
      for (let i = 0; i <= G; i++) {
        const [x, y, z] = skyDir((i / G) * 360, 90 - (j / (G / 2)) * 180);
        const s = nebula.seed ?? 3;
        const warp = noise3(x * 2 + 9, y * 2 + 9, z * 2 + 9, s + 40) * 1.6;
        gas[j * (G + 1) + i] =
          0.55 * noise3(x * 2.2 + 20 + warp, y * 3.4 + 20, z * 2.2 + 20, s) +
          0.3 * noise3(x * 5 + 20, y * 6 + 20 + warp, z * 5 + 20, s + 7) +
          0.15 * noise3(x * 11 + 20, y * 11 + 20, z * 11 + 20, s + 9);
      }
  const gc = glow && Math.cos(glow.size * D2R);
  for (let j = 0; j < h; j++) {
    const el = 90 - ((j + 0.5) / h) * 180;
    const v = (Math.max(0, el) / top) ** (1 / 1.7) * bands;
    const ce = Math.cos(el * D2R),
      se = Math.sin(el * D2R);
    for (let i = 0; i < w; i++) {
      const d = bayer(i, j);
      let c =
        el < 0 && sky.below !== undefined
          ? sky.below
          : colors[Math.max(0, Math.min(bands, Math.round(v + d * 0.8)))];
      if (gas) {
        const gx = (i / w) * G,
          gy = (j / h) * (G / 2);
        const ix = Math.floor(gx),
          iy = Math.floor(gy);
        const k = iy * (G + 1) + ix;
        const n = mix(
          mix(gas[k], gas[k + 1], gx - ix),
          mix(gas[k + G + 1], gas[k + G + 2], gx - ix),
          gy - iy,
        );
        const m = nebula.colors.length;
        const lvl = ((n - 1 + (nebula.fill ?? 0.5)) / 0.32) * m + d;
        const q = Math.min(m, Math.floor(lvl));
        if (q > 0) c = lerpColor(c, nebula.colors[q - 1], 0.55);
      }
      if (glow && gc !== undefined) {
        const cos =
          ce * Math.cos(((i + 0.5) / w) * 2 * Math.PI - glow.az * D2R) * Math.cos(glow.el * D2R) +
          se * Math.sin(glow.el * D2R);
        if (cos > gc) {
          const a = 1 - Math.acos(Math.min(1, cos)) / (glow.size * D2R);
          const g = Math.round(a * a * 7 + d * 0.9) / 7;
          c = lerpColor(c, glow.color, Math.max(0, Math.min(1, g)) * (glow.strength ?? 0.8));
        }
      }
      const o = (j * w + i) * 4;
      data[o] = c >> 16;
      data[o + 1] = (c >> 8) & 255;
      data[o + 2] = c & 255;
      data[o + 3] = 255;
    }
  }
  return { w, h, data };
}

/** Draws flat shapes onto the sky around a direction; u right, v up, in degrees; `r`: how far out. */
export function decal(g: Mesh, az: number, el: number, tilt = 0) {
  const c = skyDir(az, el),
    e = skyDir(az + 90, 0),
    up = skyDir(az, el + 90);
  const [ct, st] = [Math.cos(tilt * D2R), Math.sin(tilt * D2R)];
  const at = (u: number, v: number, r: number) => {
    const p = Math.tan((u * ct - v * st) * D2R),
      q = Math.tan((u * st + v * ct) * D2R);
    return [0, 1, 2].map((i) => (c[i] + e[i] * p + up[i] * q) * r);
  };
  return {
    poly: (pts: [number, number][], color: RGB, r: number) =>
      g.poly(
        pts.map(([u, v]) => at(u, v, r)),
        color,
      ),
    /** a disc, or the part of it between two heights (−1 … 1), or a crescent cut off by `cut` */
    disc(rad: number, color: RGB, r: number, from = -1, to = 1, x = 0, y = 0) {
      const [a0, a1] = [Math.asin(from), Math.asin(to)];
      const n = Math.max(2, Math.round((a1 - a0) * 6));
      const side = (s: number) =>
        Array.from({ length: n + 1 }, (_, i): [number, number] => {
          const a = mix(a0, a1, s > 0 ? i / n : 1 - i / n);
          return [x + s * Math.cos(a) * rad, y + Math.sin(a) * rad];
        });
      this.poly([...side(1), ...side(-1)], color, r);
    },
  };
}

/** Suns, moons and planets. */
export function skyBodies(g: Mesh, bodies: readonly SkyBody[]) {
  bodies.forEach((b, k) => {
    const q = b.size / 2;
    const r = 0.975 - k * 0.004;
    const near = (i: number) => r - i * 0.0006;
    const d = decal(g, b.az, b.el, 'tilt' in b ? b.tilt : 0);
    if (b.kind === 'sun') {
      d.disc(q * 1.14, rgbOf(b.rim ?? b.color), near(0));
      d.disc(q, rgbOf(b.color), near(1));
    } else if (b.kind === 'retro') {
      const N = 22;
      for (let i = 0; i < N; i++) {
        // the stripes get wider towards the bottom
        const v0 = -1 + (2 * i) / N,
          v1 = -1 + (2 * (i + 1)) / N;
        const c = rgbOf(lerpColor(b.bottom, b.top, i / (N - 1)));
        const gap = i % 2 === 0 && i < 13 ? 0.95 - i * 0.055 : 0;
        if (gap < 0.9) d.disc(q, c, r, v0 + (v1 - v0) * gap, v1);
      }
    } else if (b.kind === 'moon') {
      const c = b.color;
      d.disc(q, rgbOf(c), near(0));
      const spot = rgbOf(lerpColor(c, 0x3e2d72, 0.2));
      for (const [x, y, s] of [
        [-0.3, 0.32, 0.24],
        [0.2, -0.32, 0.3],
        [0.42, 0.28, 0.15],
        [-0.42, -0.3, 0.13],
        [0.02, 0.05, 0.1],
      ])
        d.disc(q * s, spot, near(1), -1, 1, x * q, y * q);
      if (b.phase) {
        // the dark part: a lens over the left side
        const n = 16;
        const edge = 1 - 2 * b.phase;
        const pts = Array.from({ length: n + 1 }, (_, i) => -1 + (2 * i) / n);
        const w = (v: number) => Math.sqrt(Math.max(0, 1 - v * v));
        const dim = rgbOf(lerpColor(c, 0x241a4a, 0.82));
        for (let i = 0; i < n; i++) {
          const [a, e] = [pts[i], pts[i + 1]];
          d.poly(
            [
              [-w(a) * q * 1.01, a * q],
              [-w(a) * edge * q, a * q],
              [-w(e) * edge * q, e * q],
              [-w(e) * q * 1.01, e * q],
            ],
            dim,
            near(2),
          );
        }
      }
    } else {
      const m = 9;
      for (let i = 0; i < m; i++) {
        const c = rgbOf(b.colors[i % b.colors.length]);
        d.disc(q, c, near(0), -1 + (2 * i) / m, -1 + (2 * (i + 1)) / m);
      }
      // the night side: a lens on the right
      const n = 16;
      const w = (v: number) => Math.sqrt(Math.max(0, 1 - v * v));
      for (let i = 0; i < n; i++)
        for (const [from, to, dark] of [
          [0.3, 0.66, 0.72],
          [0.66, 1.005, 0.45],
        ]) {
          const v0 = -1 + (2 * i) / n,
            v1 = -1 + (2 * (i + 1)) / n;
          const mid = Math.floor(((v0 + v1) / 2 + 1) * 0.5 * m);
          const c = shade(rgbOf(b.colors[mid % b.colors.length]), dark);
          d.poly(
            [
              [w(v0) * from * q, v0 * q],
              [w(v0) * to * q, v0 * q],
              [w(v1) * to * q, v1 * q],
              [w(v1) * from * q, v1 * q],
            ],
            c,
            near(2),
          );
        }
      if (b.ring !== undefined) {
        const N = 40;
        for (const [r0, r1, k2] of [
          [1.35, 1.66, 1],
          [1.72, 2.05, 0.72],
        ]) {
          const c = shade(rgbOf(b.ring), k2);
          for (let i = 0; i < N; i++) {
            const [a, e] = [(i / N) * 2 * Math.PI, ((i + 1) / N) * 2 * Math.PI];
            const at = (t: number, s: number): [number, number] => [
              Math.cos(t) * s * q,
              Math.sin(t) * s * q * 0.26,
            ];
            // the far half passes behind the planet
            d.poly(
              [at(a, r0), at(a, r1), at(e, r1), at(e, r0)],
              c,
              i < N / 2 ? r + 0.001 : near(3),
            );
          }
        }
      }
    }
  });
}

/**
 * Stars as little squares and crosses; for the twinkling, uv = (its phase, how much it twinkles).
 * `low`: down to this elevation (−90: all round).
 */
export function starMesh(count: number, seed = 1, low = 2): Mesh {
  const g = new Mesh();
  const r = rng(seed);
  const tones = [0xffffff, 0xffffff, 0xbfe4ff, 0xffe6b0, 0xffc8e8].map(rgbOf);
  for (let i = 0; i < count; i++) {
    const az = r() * 360;
    const el =
      low < 0
        ? Math.asin(mix(Math.sin(low * D2R), 1, r())) / D2R
        : low + (Math.asin(r()) / D2R) * ((90 - low) / 90);
    const s = r() < 0.86 ? 0.07 + r() * 0.08 : 0.16;
    const c = shade(tones[Math.floor(r() * tones.length)], 0.6 + r() * 0.4);
    const from = g.count;
    const d = decal(g, az, el);
    const box = (w: number, h: number) =>
      d.poly(
        [
          [-w, -h],
          [w, -h],
          [w, h],
          [-w, h],
        ],
        c,
        0.985,
      );
    if (s < 0.16) box(s, s);
    else {
      box(0.09, 0.42);
      box(0.42, 0.09);
      box(0.17, 0.17);
    }
    const [phase, amount] = [r() * 6.28, r() < 0.6 ? 0.25 + r() * 0.65 : 0.1];
    for (let v = from; v < g.count; v++) {
      g.uv[v * 2] = phase;
      g.uv[v * 2 + 1] = amount;
    }
  }
  return g;
}

/** Low-poly clouds all around: a few flat-bottomed puffs each, lit from `sun`. */
export function cloudMesh(o: CloudLook, sun: { az: number; el: number }): Mesh {
  const g = new Mesh();
  const r = rng((o.seed ?? 1) * 977 + 5);
  const [e0, e1] = o.el ?? [9, 34];
  const [s0, s1] = o.size ?? [9, 20];
  const tones = [0, 0.4, 0.75, 1].map((k) => rgbOf(lerpColor(o.dark, o.light, k)));
  const L = skyDir(sun.az, Math.max(35, sun.el));
  for (let i = 0; i < o.count; i++) {
    const az = ((i + r() * 0.8) / o.count) * 360;
    const el = mix(e0, e1, r() ** 1.3);
    const w = mix(s0, s1, r()) * mix(0.75, 1, r());
    const c = skyDir(az, el),
      right = skyDir(az + 90, 0),
      up = skyDir(az, el + 90);
    const n = 3 + Math.floor(r() * 3);
    for (let k = 0; k < n; k++) {
      // big in the middle, small at the ends
      const t = n > 1 ? (k / (n - 1)) * 2 - 1 : 0;
      const q = (w / n) * mix(0.62, 1, 1 - Math.abs(t)) * mix(0.8, 1.15, r()) * D2R;
      const cx = t * w * 0.36 * D2R,
        high = (o.puff ?? 0.8) * mix(0.8, 1.2, r());
      const U = 8,
        V = 5;
      const turn = r() * 6;
      const p = (a: number, b: number) => {
        const f = (b / V) * Math.PI - Math.PI / 2,
          t2 = (a / U) * 2 * Math.PI + turn;
        const x = Math.cos(f) * Math.cos(t2),
          y = Math.sin(f),
          z = Math.cos(f) * Math.sin(t2);
        const [dx, dy, dz] = [cx + x * q, Math.max(-0.12, y) * q * high, z * q * 0.12];
        return {
          n: [0, 1, 2].map((m) => right[m] * x + up[m] * y + c[m] * z),
          at: [0, 1, 2].map((m) => (c[m] * (1 + dz) + right[m] * dx + up[m] * dy) * 0.94),
        };
      };
      for (let b = 0; b < V; b++)
        for (let a = 0; a < U; a++) {
          const f = [p(a, b), p(a + 1, b), p(a + 1, b + 1), p(a, b + 1)];
          const mid = [0, 1, 2].map((m) => f.reduce((s, v) => s + v.n[m], 0) / 4);
          // the far side of a puff is never seen
          if (mid[0] * c[0] + mid[1] * c[1] + mid[2] * c[2] > 0.3) continue;
          const lit = mid[0] * L[0] + mid[1] * L[1] + mid[2] * L[2];
          const upness = mid[0] * up[0] + mid[1] * up[1] + mid[2] * up[2];
          const v = 0.42 + lit * 0.3 + upness * 0.45;
          const pts = f.map((v2) => v2.at);
          g.poly(b === V - 1 ? pts.slice(0, 3) : b ? pts : [pts[0], pts[2], pts[3]], [
            ...tones[Math.max(0, Math.min(3, Math.floor(v * 4)))],
          ] as RGB);
        }
    }
  }
  return g;
}

/** Curtains of northern light; uv = (along, up) for their movement. */
export function auroraMesh(colors: [number, number], seed = 1): Mesh {
  const g = new Mesh();
  const r = rng(seed * 31 + 7);
  const [low, high] = colors.map(rgbOf);
  for (let k = 0; k < 3; k++) {
    const from = -170 + k * 45 + r() * 14,
      wide = 95 + r() * 40;
    const N = 46;
    const el = (t: number) => 15 + k * 7 + Math.sin(t * 5 + k * 2) * 4 + Math.sin(t * 13 + k) * 1.6;
    const az = (t: number) => from + t * wide + Math.sin(t * 9 + k) * 5;
    const tall = 15 + k * 5;
    const rad = 0.968 - k * 0.003;
    for (let i = 0; i < N; i++) {
      const [t0, t1] = [i / N, (i + 1) / N];
      const ends = (t: number) => Math.sin(t * Math.PI);
      const steps = [0, 0.16, 0.5, 1];
      const alpha = [0, 0.75, 0.4, 0];
      for (let s = 0; s < 3; s++) {
        const i0 = g.count;
        for (const [t, q] of [
          [t0, s],
          [t1, s],
          [t1, s + 1],
          [t0, s + 1],
        ]) {
          const p = skyDir(az(t), el(t) + steps[q] * tall);
          const c = [0, 1, 2].map((m) => mix(low[m], high[m], steps[q])) as RGB;
          const v = g.vert(p[0] * rad, p[1] * rad, p[2] * rad, [0, 1, 0], c, t * wide, steps[q]);
          g.col[v * 4 + 3] = alpha[q] * ends(t);
        }
        g.idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
      }
    }
  }
  return g;
}

/** Shafts of light from above (under water, through a hole in the roof); uv as in auroraMesh. */
export function rayMesh(color: number, seed = 1): Mesh {
  const g = new Mesh();
  const r = rng(seed * 17 + 3);
  const c = rgbOf(color);
  for (let i = 0; i < 26; i++) {
    const az = (i / 26) * 360 + r() * 10,
      w = 1.6 + r() * 4,
      lean = 9;
    const i0 = g.count;
    for (const [a, el, al] of [
      [az - w * 0.5, 62, 0.5],
      [az + w * 0.5, 62, 0.5],
      [az + lean + w * 1.4, 4, 0],
      [az + lean - w * 1.4, 4, 0],
    ]) {
      const p = skyDir(a, el);
      const v = g.vert(p[0] * 0.86, p[1] * 0.86, p[2] * 0.86, [0, 1, 0], c, i * 7, 0.5);
      g.col[v * 4 + 3] = al;
    }
    g.idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
  }
  return g;
}
