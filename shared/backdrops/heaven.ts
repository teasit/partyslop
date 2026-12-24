/** Parts of a backdrop, above: skies, suns, moons, planets, stars, clouds, light. */
import { hash2, mix, ramp, type Brush, type Color } from './paint.ts';

/** A sky in bands from the top down to y1 (then the last colour), their edges woven. */
export function sky(b: Brush, stops: readonly Color[], { bands = 15, y1 = b.h } = {}) {
  const band = y1 / bands;
  for (let y = 0; y < b.h; y++) {
    const i = Math.min(bands - 1, Math.floor(y / band));
    const c = ramp(stops, i / (bands - 1));
    const next = ramp(stops, Math.min(1, (i + 1) / (bands - 1)));
    // the last row of a band mixes with the next one like a checkerboard
    const edge = i < bands - 1 && Math.floor((y + 1) / band) > i;
    for (let x = 0; x < b.w; x++) b.px(x, y, edge && (x + y) % 2 ? next : c);
  }
}

/** The sun with rings of light around it. */
export function sun(
  b: Brush,
  x: number,
  y: number,
  r: number,
  c: Color,
  { glow = c, rings = 3 } = {},
) {
  for (let i = rings; i > 0; i--) disc(b, x, y, r + i * i * 3 + i * 3, glow, 0.13);
  b.disk(x, y, r, c);
}

/** A disc laid over the picture (light, haze). */
export function disc(b: Brush, cx: number, cy: number, r: number, c: Color, a: number) {
  for (let y = -Math.floor(r); y <= r; y++) {
    const w = Math.floor(Math.sqrt(r * r - y * y));
    for (let x = -w; x <= w; x++) b.blend(cx + x, cy + y, c, a);
  }
}

/** The big sun of the eighties: yellow to pink, cut into stripes that get wider. */
export function stripedSun(b: Brush, cx: number, cy: number, r: number, stops: readonly Color[]) {
  for (let i = 3; i > 0; i--) disc(b, cx, cy, r + i * i * 3 + 3, stops[stops.length - 1], 0.1);
  for (let y = -r; y <= r; y++) {
    const w = Math.floor(Math.sqrt(r * r - y * y));
    const f = (y + r) / (2 * r);
    if (f > 0.42) {
      const every = 11;
      const gap = 1 + Math.floor((f - 0.42) * 10);
      if ((y + r) % every < gap) continue;
    }
    b.rect(cx - w, cy + y, w * 2 + 1, 1, ramp(stops, Math.floor(f * 10) / 10));
  }
}

/** The moon: full with craters, or a crescent (`phase` 0 … 1: how much is cut away). */
export function moon(
  b: Brush,
  cx: number,
  cy: number,
  r: number,
  { color = 0xfff4c8, crater = 0xe0d0a8, phase = 0, glow = true } = {},
) {
  if (glow) for (let i = 3; i > 0; i--) disc(b, cx, cy, r + i * i * 2 + i * 3, color, 0.07);
  const cut = (x: number, y: number) =>
    phase > 0 && Math.hypot(x - r * (1 - phase) * 1.3, y + r * 0.35) < r * 0.95;
  const holes = [
    [-0.35, -0.25, 0.22],
    [0.3, 0.35, 0.26],
    [-0.2, 0.45, 0.13],
    [0.35, -0.4, 0.12],
  ];
  for (let y = -r; y <= r; y++)
    for (let x = -r; x <= r; x++) {
      if (x * x + y * y > r * r + r * 0.4 || cut(x, y)) continue;
      const hole = holes.some(([hx, hy, hr]) => Math.hypot(x / r - hx, y / r - hy) < hr);
      b.px(cx + x, cy + y, hole ? crater : color);
    }
}

export interface PlanetLook {
  /** light → dark */
  tones: readonly [Color, Color, Color];
  /** stripes of clouds, spots of land or craters */
  skin?: 'bands' | 'land' | 'craters' | 'plain';
  accent?: Color;
  ring?: Color;
}

/** A planet, lit from the left above. */
export function planet(b: Brush, cx: number, cy: number, r: number, o: PlanetLook) {
  const seed = Math.floor(b.r() * 1e6);
  const { tones, skin = 'plain', accent = tones[0], ring } = o;
  const wob = b.r() * 6;
  // two bands of a tilted ring, behind the ball or in front of it
  const ringAt = (front: boolean) => {
    if (ring === undefined) return;
    const R = Math.ceil(r * 2);
    for (let y = -R; y <= R; y++)
      for (let x = -R; x <= R; x++) {
        const [u, v] = [(x * 0.97 - y * 0.24) / r, (x * 0.24 + y * 0.97) / (r * 0.26)];
        if (v > 0 !== front) continue;
        const d = Math.hypot(u, v);
        if (d < 1.3 || d > 1.92 || (d > 1.6 && d < 1.68)) continue;
        const c = d < 1.6 ? ring : mix(ring, tones[1], 0.4);
        b.px(cx + x, cy + y, u > 0.7 ? mix(c, tones[2], 0.35) : c);
      }
  };
  ringAt(false);
  const blobs = Array.from({ length: 9 }, (_, i) => [
    (hash2(i, 1, seed) * 2 - 1) * 0.9,
    (hash2(i, 2, seed) * 2 - 1) * 0.9,
    0.1 + hash2(i, 3, seed) * (skin === 'land' ? 0.26 : 0.13),
  ]);
  for (let y = -r; y <= r; y++)
    for (let x = -r; x <= r; x++) {
      if (x * x + y * y > r * r + r * 0.4) continue;
      const [u, v] = [x / r, y / r];
      let c = tones[0];
      if (skin === 'bands') {
        const s = Math.sin((v + u * 0.18) * 11 + Math.sin(u * 3 + wob) * 0.7);
        c = s > 0.55 ? accent : s < -0.4 ? mix(tones[0], tones[1], 0.7) : tones[0];
      } else if (skin !== 'plain')
        for (const [bx, by, br] of blobs) {
          const d = Math.hypot(u - bx + Math.sin(v * 9 + wob) * 0.05, v - by);
          if (d < br) c = skin === 'craters' && u - bx < -br * 0.35 ? tones[2] : accent;
        }
      // three tones of shade, the dark side to the right below
      const s = Math.hypot(u + 0.42, v + 0.42);
      if (s > 1.28) c = mix(c, tones[2], 0.85);
      else if (s > 0.98) c = mix(c, tones[1], 0.7);
      else if (s < 0.34) c = mix(c, 0xffffff, 0.16);
      b.px(cx + x, cy + y, c);
    }
  ringAt(true);
}

/** Stars down to y1: most of them stand still, some twinkle (they are lights). */
export function stars(
  b: Brush,
  n: number,
  y1: number,
  { colors = [0xffffff, 0xc9bfe8, 0x9ad8f0], twinkle = 0.3, y0 = 0 } = {},
) {
  const count = Math.round((n * b.w * b.k) / 640);
  for (let i = 0; i < count; i++) {
    const [x, y] = [b.r.int(0, b.w - 1), Math.floor(y0 + b.r() ** 1.3 * (y1 - y0))];
    const c = b.r.pick(colors);
    if (b.r() < twinkle) b.light(x, y, 1, 1, c, { period: 2 + b.r() * 4 });
    else b.blend(x, y, c, 0.35 + b.r() * 0.5);
    if (i % 24 === 0) {
      // a big one: a small cross
      b.px(x, y, 0xffffff);
      b.light(x - 1, y, 3, 1, c, { period: 5, phase: (i / count) % 1 });
      b.light(x, y - 1, 1, 3, c, { period: 5, phase: (i / count) % 1 });
    }
  }
}

/** A band of glowing dust along a wave: soft lumps in a few steps, no noise. */
export function nebula(
  b: Brush,
  y: number,
  height: number,
  colors: readonly Color[],
  { strength = 0.5, lumps = 26 } = {},
) {
  const line = b.wave([
    [1, height * 0.45],
    [2, height * 0.2],
  ]);
  const puffs: [number, number, number, number][] = [];
  b.along(b.w / lumps, (x, i) => {
    const r = height * (0.28 + b.r() * 0.4);
    puffs.push([x, y + line(x) + (b.r() - 0.5) * height * 0.5, r, i % colors.length]);
  });
  // the light of all lumps of one colour together, cut into steps
  for (let k = 0; k < colors.length; k++)
    for (let yy = Math.floor(y - height * 1.6); yy < y + height * 1.6; yy++)
      for (let x = 0; x < b.w; x++) {
        // the lumps have curls at their edges
        const cy = yy + Math.sin(x / 9 + k) * 3 + Math.sin(x / 23 + yy / 17) * 5;
        let sum = 0;
        for (const [px, py, r, c] of puffs) {
          if (c !== k) continue;
          let dx = Math.abs(x - px);
          if (dx > b.w / 2) dx = b.w - dx;
          const q = 1 - (dx * dx * 0.45 + (cy - py) ** 2) / (r * r);
          if (q > 0) sum += q * q;
        }
        // few steps, a woven edge between them
        const lvl = Math.floor(Math.min(1, sum * 0.8) * 4 + ((x + yy) % 2 ? 0.16 : 0));
        if (lvl > 0) b.blend(x, yy, colors[k], (lvl / 4) * strength);
      }
}

export interface CloudTones {
  light: Color;
  mid: Color;
  shade: Color;
}
export const WHITE_CLOUD: CloudTones = { light: 0xffffff, mid: 0xe4f0fc, shade: 0xc0d6f0 };

/** A heap cloud: a flat foot, round heads, light from the left above. */
export function cloud(b: Brush, cx: number, foot: number, w: number, h: number, t: CloudTones) {
  const n = Math.max(3, Math.round(w / (h * 0.42)));
  const heads: [number, number, number][] = [];
  for (let i = 0; i < n; i++) {
    const f = (i + 0.5) / n;
    const env = Math.sin(f * Math.PI) ** 0.7;
    const r = h * (0.2 + 0.24 * env) * (0.85 + b.r() * 0.3);
    heads.push([cx + (f - 0.5) * (w - r), foot - r * 0.55 - env * h * 0.42 * b.r(), r]);
  }
  const top = heads.map(([x, y, r]) => [x, y, r] as const);
  const blob = (dx: number, dy: number, k: number, c: Color, low: number) => {
    for (const [x, y, r] of top) {
      const rr = Math.max(1, r * k);
      for (let yy = Math.floor(y + dy - rr); yy <= Math.min(foot - low, y + dy + rr); yy++) {
        const q = rr * rr - (yy + 0.5 - y - dy) ** 2;
        if (q <= 0) continue;
        const hw = Math.sqrt(q);
        b.rect(Math.round(x + dx - hw), yy, Math.max(1, Math.round(hw * 2)), 1, c);
      }
    }
  };
  // a foot that joins the heads, rounded at its ends
  const fh = Math.max(3, Math.round(h * 0.16));
  for (let i = 0; i < fh; i++) {
    const half = Math.round(w * 0.46 - (i === 0 ? 3 : i === 1 ? 1 : 0));
    b.rect(Math.round(cx) - half, foot - i, half * 2, 1, t.shade);
  }
  blob(0, 0, 1, t.shade, 0);
  blob(-h * 0.03, -h * 0.07, 0.94, t.mid, h * 0.12);
  blob(-h * 0.08, -h * 0.15, 0.72, t.light, h * 0.24);
}

/** A row of heap clouds between two heights. */
export function clouds(
  b: Brush,
  o: { n: number; y: [number, number]; w: [number, number]; tones?: CloudTones; flat?: number },
) {
  b.along(b.w / o.n, (x) => {
    const w = (o.w[0] + b.r() * (o.w[1] - o.w[0])) * b.k;
    const foot = Math.round(o.y[0] + b.r() * (o.y[1] - o.y[0]));
    cloud(b, x, foot, w, w * (o.flat ?? 0.42), o.tones ?? WHITE_CLOUD);
  });
}

/** Thin streaks high up. */
export function streaks(b: Brush, n: number, y: [number, number], c: Color, a = 0.5) {
  b.along(b.w / n, (x) => {
    const yy = Math.round(y[0] + b.r() * (y[1] - y[0]));
    const w = 30 + b.r() * 60;
    for (let i = 0; i < 3; i++) {
      const [sw, sx] = [w * (1 - i * 0.28), (b.r() - 0.5) * 20];
      for (let q = 0; q < sw; q++) b.blend(x + sx + q - sw / 2, yy + i * 2, c, a - i * 0.12);
    }
  });
}

/** A ceiling of heavy clouds from the top edge down to about y: rows of billows, darker above. */
export function cloudBank(b: Brush, y: number, depth: number, t: CloudTones, step = 46) {
  const rows = 3;
  b.rect(0, 0, b.w, Math.max(1, y - step * b.k * 0.8), mix(t.shade, 0x140c1c, 0.25));
  for (let i = 0; i < rows; i++) {
    const night = 0.32 * (1 - (i + 1) / rows);
    const [light, mid, shade] = [t.light, t.mid, t.shade].map((c) => mix(c, 0x140c1c, night));
    const soft = mix(mid, light, 0.5);
    const lumps: [number, number, number][] = [];
    b.along(step * b.k * 0.5, (x) => {
      const r = step * b.k * (0.36 + b.r() * 0.36);
      const foot = y * ((i + 1) / rows) + (b.r() - 0.5) * depth;
      lumps.push([x, foot - r, r]);
    });
    for (const [x, cy, r] of lumps) b.disk(x, cy, r, shade);
    for (const [x, cy, r] of lumps) b.disk(x - r * 0.08, cy - r * 0.14, r * 0.88, mid);
    for (const [x, cy, r] of lumps) b.disk(x - r * 0.16, cy - r * 0.3, r * 0.68, soft);
    for (const [x, cy, r] of lumps)
      if (r > step * b.k * 0.5) b.disk(x - r * 0.26, cy - r * 0.44, r * 0.4, light);
  }
}

/** Curtains of northern light. */
export function aurora(b: Brush, y: number, height: number, colors: readonly Color[]) {
  colors.forEach((c, k) => {
    const line = b.wave([
      [1 + k, height * 0.3],
      [3, height * 0.1],
    ]);
    const fold = b.wave([
      [13, 0.5],
      [23, 0.5],
    ]);
    for (let x = 0; x < b.w; x++) {
      const foot = y + k * height * 0.25 + line(x);
      const len = height * (0.75 + fold(x) * 0.3);
      const a = 0.32 + fold(x + 5) * 0.12;
      for (let i = 0; i < len; i++) {
        const f = Math.floor((1 - i / len) * 5) / 5;
        b.blend(x, foot - i, c, a * f);
      }
    }
  });
}

/** Slanted rays of light from the top (under water, through trees). */
export function rays(b: Brush, n: number, y1: number, c: Color, a = 0.12, slant = 0.35) {
  b.along(b.w / n, (x) => {
    const w = (10 + b.r() * 26) * b.k;
    const len = y1 * (0.6 + b.r() * 0.4);
    for (let y = 0; y < len; y++) {
      const f = 1 - Math.floor((y / len) * 6) / 6;
      for (let i = 0; i < w + y * 0.12; i++) b.blend(x + i - y * slant, y, c, a * f);
    }
  });
}

/** A lightning bolt from (x, y0) down to y1. It is made of lights: it flashes now and then. */
export function bolt(b: Brush, x: number, y0: number, y1: number, c: Color, period: number) {
  const phase = b.r();
  const run = (sx: number, from: number, to: number, w: number) => {
    let at = sx;
    for (let y = Math.floor(from); y < to;) {
      const len = 3 + Math.floor(b.r() * 6);
      const dir = b.r() < 0.5 ? -1 : 1;
      for (let i = 0; i < len && y < to; i++, y++) {
        b.light(at, y, w, 1, c, { kind: 'flash', period, phase });
        if (i % 2) at += dir;
      }
    }
    return at;
  };
  const fork = y0 + (y1 - y0) * 0.45;
  const at = run(x, y0, fork, 2);
  run(at + 2, fork, fork + (y1 - y0) * 0.3, 1);
  run(at, fork, y1, 2);
}
