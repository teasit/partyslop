/**
 * The ground of side-view games as a cross-section: `paintTerrain` paints any solid mask – hills,
 * caves, craters, floating islands – in a material (materials.ts): a fringe on top (grass, snow,
 * icing …), a rim of light, darker layers further in, a texture and things buried in it.
 *
 * What a pixel looks like depends only on its place in the world, the seed and the ground around it
 * (`REACH` px), so a game that blows a hole into the ground repaints only that `area` – and the
 * bones, pipes and stones around the hole stay where they were.
 */
import { C } from '../models/palette.ts';
import { find, type Find, type FindId } from './finds.ts';
import { Raster, hash2, mix, type Color } from './paint.ts';

export type TopKind =
  | 'grass'
  | 'snow'
  | 'sand'
  | 'crust'
  | 'road'
  | 'planks'
  | 'paving'
  | 'metal'
  | 'neon'
  | 'icing'
  | 'moss'
  | 'carpet';

export type BodyKind =
  'earth' | 'strata' | 'rock' | 'bricks' | 'plates' | 'planks' | 'grid' | 'cake' | 'cracks' | 'ice';

export interface Material {
  id: string;
  title: string;
  /** the inside, from the edge inwards */
  body: readonly [Color, Color, Color];
  texture: BodyKind;
  /** seams, specks (dark) */
  seam: Color;
  /** the fringe: light, middle, dark; how thick (px) */
  top: { kind: TopKind; tones: readonly [Color, Color, Color]; depth: number };
  /** little things on the fringe (flowers, sprinkles, shells) */
  dots?: readonly Color[];
  /** stones in the ground: light, middle, dark */
  stones: readonly [Color, Color, Color];
  /** what is buried; what is in the list twice is there twice as often */
  finds: readonly FindId[];
  /** share of the places (one in 56 × 42 px) with something in it */
  dense?: number;
  /** light out of the seams, deep inside */
  glow?: Color;
}

/** how far around a pixel the ground matters: a change shows up to this far away */
export const REACH = 28;

export interface TerrainOptions {
  /** the fringe goes all the way round (little planets) */
  around?: boolean;
  /** only this part has changed (it is grown by `REACH` by itself) */
  area?: { x: number; y: number; w: number; h: number };
  /** paint into this picture */
  out?: Raster;
  /** where the mask's left upper corner is in the world (scrolling worlds painted in pieces) */
  at?: [number, number];
}

const { floor } = Math;
const mod = (v: number, n: number) => ((v % n) + n) % n;

/** smooth noise 0 … 1 with lumps of `s` px */
function lumps(x: number, y: number, s: number, seed: number): number {
  const [fx, fy] = [x / s, y / s];
  const [ix, iy] = [floor(fx), floor(fy)];
  const [u, v] = [fx - ix, fy - iy];
  const [a, b] = [u * u * (3 - 2 * u), v * v * (3 - 2 * v)];
  const p = hash2(ix, iy, seed) * (1 - a) + hash2(ix + 1, iy, seed) * a;
  const q = hash2(ix, iy + 1, seed) * (1 - a) + hash2(ix + 1, iy + 1, seed) * a;
  return p * (1 - b) + q * b;
}

/** Cells of stone: px to the seam, a number of the cell, where in the cell we are (−1 … 1). */
function cells(x: number, y: number, sx: number, sy: number, seed: number) {
  const [cx, cy] = [floor(x / sx), floor(y / sy)];
  let [d1, d2, id, ox, oy] = [1e9, 1e9, 0, 0, 0];
  for (let j = -1; j <= 1; j++)
    for (let i = -1; i <= 1; i++) {
      const px = (cx + i + 0.15 + hash2(cx + i, cy + j, seed) * 0.7) * sx;
      const py = (cy + j + 0.15 + hash2(cx + i, cy + j, seed + 1) * 0.7) * sy;
      const d = Math.hypot((x - px) / sx, (y - py) / sy) * sx;
      if (d < d1) {
        d2 = d1;
        d1 = d;
        id = hash2(cx + i, cy + j, seed + 2);
        ox = (x - px) / sx;
        oy = (y - py) / sy;
      } else if (d < d2) d2 = d;
    }
  return { edge: d2 - d1, id, ox, oy };
}

/** The colour of the inside at (x, y); `t`: 0 rim … 2 deep, `deep`: px from the air. */
function inside(m: Material, x: number, y: number, t: number, deep: number, seed: number): Color {
  const base = m.body[t];
  const { seam } = m;
  const lift = mix(base, 0xffffff, 0.09);
  switch (m.texture) {
    case 'earth': {
      // clods: a light back, a dark foot
      const c = cells(x, y, 13, 10, seed + 5);
      if (c.id >= 0.34) return base;
      const d = Math.hypot(c.ox * 13, c.oy * 15);
      return d >= 1.6 + c.id * 6 ? base : c.oy < -0.02 ? lift : mix(base, seam, 0.42);
    }
    case 'strata': {
      const q =
        y + Math.sin(x / 31 + seed) * 3 + Math.sin(x / 13) * 1.3 + lumps(x, y, 40, seed) * 9;
      const row = floor(q / 9);
      if (mod(floor(q), 9) === 0 && lumps(x, row * 40, 9, seed) > 0.32)
        return mix(base, seam, 0.55);
      const h = hash2(row, 7, seed);
      return h < 0.3 ? mix(base, seam, 0.2) : h > 0.72 ? lift : base;
    }
    case 'rock':
    case 'cracks': {
      const wide = m.texture === 'cracks';
      const c = cells(x, y, wide ? 27 : 21, wide ? 19 : 15, seed + 3);
      const hot =
        wide && m.glow !== undefined && deep > 11 && lumps(x, y, 46, seed + 9) > 0.46
          ? m.glow
          : undefined;
      if (hot !== undefined && c.edge < 3)
        return c.edge < 0.8 ? mix(hot, 0xffffff, 0.35) : c.edge < 1.6 ? hot : mix(base, hot, 0.35);
      if (c.edge < 1.5) return mix(base, seam, 0.6);
      if (c.edge < 3.4 && c.ox + c.oy * 1.4 < -0.12) return lift;
      return c.id < 0.3 ? mix(base, seam, 0.18) : base;
    }
    case 'bricks': {
      const row = floor(y / 8);
      const bx = x + (row % 2 ? 8 : 0);
      const [u, v] = [mod(bx, 16), mod(y, 8)];
      if (v === 7 || u === 15) return mix(base, seam, 0.6);
      const h = hash2(floor(bx / 16), row, seed);
      const c = h < 0.18 ? mix(base, seam, 0.24) : h > 0.86 ? lift : base;
      return v === 0 || u === 0 ? mix(c, 0xffffff, 0.12) : c;
    }
    case 'plates': {
      const row = floor(y / 24);
      const bx = x + (row % 2 ? 14 : 0);
      const [u, v] = [mod(bx, 34), mod(y, 24)];
      if (v === 23 || u === 33) return mix(base, seam, 0.75);
      const h = hash2(floor(bx / 34), row, seed);
      // rivets in the corners, slits on some plates, a lamp on a few
      if ((u === 3 || u === 29) && (v === 3 || v === 19)) return mix(base, 0xffffff, 0.3);
      if ((u === 3 || u === 29) && (v === 4 || v === 20)) return mix(base, seam, 0.6);
      if (h < 0.24 && u > 8 && u < 25 && v > 5 && v < 18 && v % 3 === 0)
        return mix(base, seam, 0.8);
      if (m.glow !== undefined && h > 0.93 && u > 12 && u < 21 && v > 8 && v < 14)
        return u > 13 && u < 20 && v > 9 && v < 13 ? m.glow : mix(base, seam, 0.7);
      const c = h > 0.7 ? mix(base, seam, 0.16) : base;
      return v === 0 || u === 0 ? mix(c, 0xffffff, 0.16) : c;
    }
    case 'planks': {
      const row = floor(y / 9);
      const bx = x + floor(hash2(row, 1, seed) * 60);
      const [u, v] = [mod(bx, 46), mod(y, 9)];
      if (v === 8 || u === 45) return mix(base, seam, 0.75);
      if ((u === 3 || u === 41) && v === 4) return mix(base, seam, 0.6);
      const c = hash2(floor(bx / 46), row, seed) < 0.35 ? mix(base, seam, 0.18) : base;
      if (v === 0) return mix(c, 0xffffff, 0.14);
      return lumps(x, y * 6, 11, seed) > 0.78 ? mix(c, seam, 0.22) : c;
    }
    case 'grid': {
      const [u, v] = [mod(x, 16), mod(y, 16)];
      const line = m.glow ?? seam;
      if (u === 0 || v === 0) return mix(base, line, (u === v ? 0.95 : 0.6) - t * 0.13);
      return hash2(floor(x / 16), floor(y / 16), seed) < 0.07 ? mix(base, line, 0.22) : base;
    }
    case 'cake': {
      const v = mod(y + Math.sin(x / 17 + seed) * 1.6 + Math.sin(x / 7) * 0.7, 30);
      if (v < 5) return v < 1.2 ? 0xffffff : 0xfff0f4;
      if (v < 8) return v < 6 ? 0xff8ab0 : seam;
      // pores
      const c = cells(x, y, 7, 6, seed + 5);
      return c.id < 0.4 && Math.hypot(c.ox * 7, c.oy * 6) < 1.2 ? mix(base, 0x8a4a30, 0.35) : base;
    }
    case 'ice': {
      const s = (x + y * 1.1 + lumps(x, y, 30, seed) * 14) / 23;
      const f = s - floor(s);
      const h = hash2(floor(s), 3, seed);
      if (f < 0.07 + h * 0.1) return mix(base, 0xffffff, 0.38);
      if (f > 0.93) return mix(base, seam, 0.3);
      return h < 0.4 ? mix(base, m.body[0], 0.35) : base;
    }
  }
}

/** The fringe: colour of the pixel `d` px below the surface (negative: above it), or −1. */
function fringe(m: Material, x: number, d: number, seed: number): number {
  const { kind, tones, depth } = m.top;
  const [light, mid, dark] = tones;
  const h = (n: number, k: number) => hash2(floor(x / n), k, seed);
  const dot = (share: number) =>
    m.dots && hash2(x, 31, seed) < share ? m.dots[floor(hash2(x, 32, seed) * m.dots.length)] : -1;
  switch (kind) {
    case 'grass':
    case 'moss': {
      if (kind === 'moss' && lumps(x, 0, 19, seed) < 0.4) return d < 0 ? -1 : d < 1 ? dark : -1;
      if (d < 0) {
        const c = dot(0.045);
        if (c >= 0 && d >= -3) return d === -3 ? c : dark;
        const tall = h(1, 1) < 0.42 ? 1 + floor(h(1, 2) * 2.6) : 0;
        return -d <= tall ? (-d === tall ? light : mid) : -1;
      }
      // it hangs down in points
      const u = mod(x, 5);
      const hang = floor(h(5, 3) * 4.5) * (u === 2 ? 1 : u === 1 || u === 3 ? 0.6 : 0);
      const end = depth + hang;
      if (d >= end) return -1;
      if (d < 1 || (d < 2 && h(2, 5) < 0.35)) return light;
      return d < end - 1 ? mid : dark;
    }
    case 'snow': {
      const swell = lumps(x, 0, 15, seed);
      if (d < 0) return -d <= floor(swell * 3.2) ? light : -1;
      const end = depth + swell * 5 + (h(3, 4) < 0.3 ? 2 : 0);
      return d < end - 3 ? light : d < end - 1 ? mid : d < end ? dark : -1;
    }
    case 'icing': {
      if (d < 0) return -d <= floor(lumps(x, 0, 21, seed) * 2.6) ? light : -1;
      // round drops of different length
      const cell = floor(x / 11);
      const u = (x - cell * 11 - 5) / 5.6;
      const end = depth + Math.sqrt(Math.max(0, 1 - u * u)) * (3 + hash2(cell, 8, seed) * 11);
      if (d >= end) return -1;
      const c = dot(0.16);
      if (c >= 0 && d >= 2 && d < 4) return c;
      if (d < 1) return light;
      if (d > end - 2) return dark;
      return u < -0.3 && u > -0.65 && d > 2 && d < end - 3 ? light : mid;
    }
    case 'sand': {
      if (d < 0) return -1;
      const c = dot(0.03);
      if (c >= 0 && d < 2) return c;
      if (d < 1) return light;
      const end = depth + lumps(x, 0, 12, seed) * 5;
      if (d >= end) return -1;
      // it trickles into the ground
      if (d > end - 2) return mod(x + floor(d), 2) ? dark : -1;
      return hash2(floor(x / 4), floor(d), seed) < 0.12 ? dark : mid;
    }
    case 'crust': {
      if (d < 0) return h(3, 1) < 0.1 && d >= -1 ? mid : -1;
      const end = depth + lumps(x, 0, 7, seed) * 5 - 1;
      if (d >= end) return -1;
      if (d < 1) return light;
      return d < end - 1.5 ? (h(5, 3) < 0.16 && d < 3 ? dark : mid) : dark;
    }
    case 'road': {
      if (d < 0) return -1;
      if (d < 1) return light;
      if (d < depth) return hash2(x, floor(d), seed) < 0.08 ? mix(mid, light, 0.5) : mid;
      if (d < depth + 1) return dark;
      // gravel under it
      if (d >= depth + 4) return -1;
      return hash2(floor(x / 2), floor(d), seed) < 0.5 ? m.stones[1] : m.stones[2];
    }
    case 'planks': {
      if (d < 0 || d >= depth + 2) return -1;
      const u = mod(x, 14);
      if (d >= depth || u === 13 || (d === 2 && (u === 2 || u === 10))) return dark;
      return d < 1 ? light : h(14, 6) < 0.4 ? mix(mid, dark, 0.25) : mid;
    }
    case 'paving': {
      if (d < 0 || d >= depth) return -1;
      const u = mod(x + 3, 12);
      if (u === 11 || d >= depth - 1) return dark;
      if (d < 1 || u === 0) return light;
      return hash2(floor((x + 3) / 12), 6, seed) < 0.35 ? mix(mid, dark, 0.2) : mid;
    }
    case 'metal': {
      if (d < 0 || d >= depth + 1) return -1;
      if (d < 1) return light;
      if (d < 3) return mod(x, 6) === 0 ? dark : mid;
      if (d < 4 || d >= depth) return dark;
      // warning stripes
      return mod(floor(x + d), 10) < 5 ? C.yellow : 0x2a2438;
    }
    case 'neon':
      return d < 0 || d >= depth ? -1 : d < 2 ? light : d < 3 ? mid : dark;
    case 'carpet': {
      if (d < 0 || d >= depth + 1) return -1;
      if (d < 2 || d >= depth) return light;
      if (d < 3) return dark;
      return mod(floor(x / 4) + floor((d - 3) / 4), 2) ? mid : dark;
    }
  }
}

/** how far a fringe can stand above the ground */
const OVER = 4;
/** the places for finds: one in each cell of the world */
const [GX, GY] = [56, 42];

/** Paints the solid parts of a mask (non-zero = solid, row by row) as ground of this material. */
export function paintTerrain(
  mask: ArrayLike<number>,
  w: number,
  h: number,
  m: Material,
  seed = 1,
  o: TerrainOptions = {},
): Raster {
  const out = o.out ?? new Raster(w, h);
  const [wx, wy] = o.at ?? [0, 0];
  const a = o.area;
  // what may look different, and what has to be known for it
  const x0 = Math.max(0, floor(a ? a.x - REACH : 0));
  const y0 = Math.max(0, floor(a ? a.y - REACH : 0));
  const x1 = Math.min(w, Math.ceil(a ? a.x + a.w + REACH : w));
  const y1 = Math.min(h, Math.ceil(a ? a.y + a.h + REACH : h));
  const [bx, by] = [Math.max(0, x0 - REACH), Math.max(0, y0 - REACH)];
  const [bw, bh] = [Math.min(w, x1 + REACH) - bx, Math.min(h, y1 + REACH) - by];
  if (bw <= 0 || bh <= 0) return out;
  // outside of the picture the ground goes on as at its edge
  const solid = (x: number, y: number) =>
    mask[Math.max(0, Math.min(h - 1, y)) * w + Math.max(0, Math.min(w - 1, x))] !== 0;

  // px to the air in any direction (thirds of a px: a chamfer distance) and straight up
  const FAR = REACH * 3;
  const dist = new Uint8Array(bw * bh);
  const up = new Uint8Array(bw * bh);
  const get = (x: number, y: number) =>
    x < 0 || y < 0 || x >= bw || y >= bh ? FAR : dist[y * bw + x];
  for (let y = 0; y < bh; y++)
    for (let x = 0; x < bw; x++) {
      const i = y * bw + x;
      if (!solid(bx + x, by + y)) continue;
      up[i] = y ? Math.min(REACH, up[i - bw] + 1) : REACH;
      dist[i] = Math.min(
        FAR,
        get(x - 1, y) + 3,
        get(x, y - 1) + 3,
        get(x - 1, y - 1) + 4,
        get(x + 1, y - 1) + 4,
      );
    }
  for (let y = bh - 1; y >= 0; y--)
    for (let x = bw - 1; x >= 0; x--) {
      const i = y * bw + x;
      if (dist[i])
        dist[i] = Math.min(
          dist[i],
          get(x + 1, y) + 3,
          get(x, y + 1) + 3,
          get(x + 1, y + 1) + 4,
          get(x - 1, y + 1) + 4,
        );
    }

  const put = (x: number, y: number, c: number) => {
    if (c < 0) out.data.fill(0, (y * w + x) * 4, (y * w + x) * 4 + 4);
    else out.px(x, y, c);
  };
  const dark = mix(m.body[2], m.seam, 0.7);
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const i = (y - by) * bw + x - bx;
      const [px, py] = [x + wx, y + wy];
      if (!dist[i]) {
        // air: blades of grass, a cap of snow
        let c = -1;
        for (let d = 1; d <= OVER && c < 0; d++)
          if (y + d < h && solid(x, y + d)) {
            c = fringe(m, px, -d, seed);
            break;
          }
        put(x, y, c);
        continue;
      }
      const deep = dist[i] / 3;
      const d = o.around ? deep - 1 : up[i] - 1;
      const f = d < REACH - 1 ? fringe(m, px, d, seed) : -1;
      if (f >= 0) {
        put(x, y, f);
        continue;
      }
      const wob = lumps(px, py, 17, seed + 4) * 9;
      const t = deep < 7 + wob ? 0 : deep < 15 + wob ? 1 : 2;
      let c = inside(m, px, py, t, deep, seed);
      // the edge: light from the left, dark on the right and below
      if (deep < 2.7) {
        if (!solid(x, y + 1) || !solid(x, y + 2) || !solid(x + 1, y)) c = mix(c, dark, 0.62);
        else if (!solid(x - 1, y)) c = mix(c, 0xffffff, 0.22);
      }
      put(x, y, c);
    }

  // what is buried
  const pics = new Map<FindId, Find>();
  const dense = m.dense ?? 0.5;
  for (let gy = floor((y0 + wy) / GY) - 1; gy * GY < y1 + wy; gy++)
    for (let gx = floor((x0 + wx) / GX) - 1; gx * GX < x1 + wx; gx++) {
      if (!m.finds.length || hash2(gx, gy, seed + 11) >= dense) continue;
      const id = m.finds[floor(hash2(gx, gy, seed + 12) * m.finds.length)];
      const p = pics.get(id) ?? find(id, m.stones);
      pics.set(id, p);
      const flip = hash2(gx, gy, seed + 13) < 0.5;
      const fx = gx * GX + floor(hash2(gx, gy, seed + 14) * Math.max(1, GX - p.w - 2)) - wx;
      const fy = gy * GY + floor(hash2(gx, gy, seed + 15) * Math.max(1, GY - p.h - 2)) - wy;
      const at = (qx: number, qy: number) =>
        qx < 0 || qy < 0 || qx >= p.w || qy >= p.h
          ? -1
          : p.px[qy * p.w + (flip ? p.w - 1 - qx : qx)];
      for (let qy = -1; qy <= p.h; qy++)
        for (let qx = -1; qx <= p.w; qx++) {
          const [x, y] = [fx + qx, fy + qy];
          if (x < x0 || y < y0 || x >= x1 || y >= y1) continue;
          const i = (y - by) * bw + x - bx;
          // only inside, below the fringe
          if (dist[i] < 9 || (!o.around && up[i] < m.top.depth + 7)) continue;
          const c = at(qx, qy);
          if (c >= 0) out.px(x, y, c);
          else if (
            at(qx - 1, qy) >= 0 ||
            at(qx + 1, qy) >= 0 ||
            at(qx, qy - 1) >= 0 ||
            at(qx, qy + 1) >= 0
          )
            out.px(x, y, dark);
        }
    }
  return out;
}
