/**
 * Effects as frames: explosions, sparks, smoke, magic – small films in the avatars' pixel size.
 * Every frame of an effect has the same size and the same anchor (the place where it happens):
 *
 *   const boom = effect('explosion', { seed: 2 });
 *   const pic = boom.frames[Math.floor(age * boom.fps)];          // undefined: it is over
 *   out.lay(pic, x - boom.ax, y - boom.ay, 1, boom.add);
 *
 * In a game: `FxPlayer` in /js/common/pixel-art.js. Effects with a direction (muzzle, slash, laser,
 * arc) point to the right: turn the sprite.
 */
import { C } from '../models/palette.ts';
import {
  Field,
  Raster,
  SHADE,
  TAU,
  bayer,
  clamp,
  hashSeed,
  mix,
  mod,
  rnd,
  smooth,
  stamp,
  type Color,
  type Rnd,
} from './paint.ts';

export interface FxOptions {
  seed?: number;
  /** the main colour, for effects that have one (shield, portal, laser, level-up …) */
  color?: Color;
}

/** What an effect paints with. */
interface Shot {
  d: Raster;
  /** 0 … 1 through the film (loops: 1 would be 0 again) */
  t: number;
  /** the number of the frame */
  i: number;
  /** starts anew for every frame: the same numbers each time */
  r: Rnd;
  color: Color;
  /** its lighter and its darker tone */
  lite: Color;
  deep: Color;
  seed: number;
}

interface FxDef {
  about: string;
  w: number;
  h: number;
  /** the anchor (default: the middle) */
  ax?: number;
  ay?: number;
  n: number;
  fps: number;
  loop?: boolean;
  /** light: draw it with the blend mode "add" */
  add?: boolean;
  color?: Color;
  draw(s: Shot): void;
}

export interface Fx {
  w: number;
  h: number;
  ax: number;
  ay: number;
  fps: number;
  loop: boolean;
  add: boolean;
  frames: Raster[];
}

/** fire, from the hottest to the smoke */
const FIRE = [0xfff8d8, 0xffe27a, 0xffb02e, 0xff6a24, 0xd0342c, 0x7a2440, 0x43284e];
const SMOKE = [0xd8d0e4, 0xaaa0bc, 0x7d7494, 0x564c70];

interface Puff {
  x: number;
  y: number;
  r: number;
}
/**
 * A cloud of balls, painted from its rim (last colour) to its core (first). `eat` (0 … 1) lets
 * holes grow into it until nothing is left; the light comes from the top left.
 */
function cloud(
  d: Raster,
  puffs: Puff[],
  colors: readonly Color[],
  eat: number,
  seed: number,
  lit = 0.25,
) {
  const f = new Field(seed);
  for (let y = 0; y < d.h; y++)
    for (let x = 0; x < d.w; x++) {
      let deep = 0;
      let light = 0;
      for (const p of puffs) {
        if (p.r <= 0) continue;
        const [dx, dy] = [x + 0.5 - p.x, y + 0.5 - p.y];
        const q = 1 - Math.hypot(dx, dy) / p.r;
        if (q > deep) {
          deep = q;
          light = (-dx - dy * 1.3) / p.r;
        }
      }
      if (deep <= 0) continue;
      const holes = f.value(x, y, 8, 1) * 0.6 + f.value(x, y, 4, 2) * 0.4;
      const v = deep * 1.5 - eat * 1.9 * (0.25 + holes);
      if (v <= 0) continue;
      const tone = clamp(v * 0.9 + light * lit, 0.001, 0.999);
      d.px(x, y, colors[Math.floor((1 - tone) * colors.length)]);
    }
}

/** Sparks that fly from a point: short lines that get shorter. */
function sparks(
  s: Shot,
  n: number,
  reach: number,
  colors: readonly Color[],
  { x = s.d.w / 2, y = s.d.h / 2, from = 0, to = TAU, len = 5, fall = 0, thick = 1 } = {},
) {
  const r = rnd(s.seed * 7 + 5);
  const go = 1 - (1 - s.t) ** 2;
  for (let k = 0; k < n; k++) {
    const a = from + ((k + r() * 0.9) / n) * (to - from);
    const far = reach * (0.55 + r() * 0.45);
    const l = len * (1 - s.t) * (0.6 + r() * 0.6);
    const c = colors[Math.min(colors.length - 1, Math.floor(s.t * colors.length + r() * 0.6))];
    if (l < 0.5) continue;
    for (let q = 0; q <= l; q++) {
      const f = far * go - q;
      if (f < 0) continue;
      s.d.rect(
        Math.round(x + Math.cos(a) * f - thick / 2),
        Math.round(y + Math.sin(a) * f + fall * s.t * s.t - thick / 2),
        q < l / 2 ? thick : 1,
        q < l / 2 ? thick : 1,
        c,
      );
    }
  }
}

/** A ring with soft pixels on both sides; `squash` < 1: it lies on the floor. */
function ring(
  d: Raster,
  cx: number,
  cy: number,
  r: number,
  w: number,
  c: Color,
  a = 1,
  squash = 1,
) {
  if (r <= 0) return;
  for (let y = 0; y < d.h; y++)
    for (let x = 0; x < d.w; x++) {
      const e = Math.abs(Math.hypot(x + 0.5 - cx, (y + 0.5 - cy) / squash) - r);
      if (e < w / 2) d.over(x, y, c, a);
      else if (e < w / 2 + 1.5 && bayer(x, y) < 0.5) d.over(x, y, c, a * 0.4);
    }
}

/** A twinkle: a cross of light with `s` px long arms. */
function twinkle(d: Raster, x: number, y: number, s: number, c: Color) {
  [x, y] = [Math.round(x), Math.round(y)];
  if (s < 0.5) return;
  for (let k = 1; k <= s; k++)
    for (const [i, j] of [
      [k, 0],
      [-k, 0],
      [0, k],
      [0, -k],
    ])
      d.px(x + i, y + j, k > s * 0.6 ? c : mix(c, 0xffffff, 0.5));
  if (s > 2)
    for (const [i, j] of [
      [1, 1],
      [-1, 1],
      [1, -1],
      [-1, -1],
    ])
      d.px(x + i, y + j, c);
  d.px(x, y, 0xffffff);
}

/** A crooked line of lightning. */
function bolt(
  d: Raster,
  r: Rnd,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  wild: number,
  s: Shot,
  thick = true,
) {
  const n = Math.max(3, Math.round(Math.hypot(x1 - x0, y1 - y0) / 7));
  const [nx, ny] = [-(y1 - y0), x1 - x0].map((v) => v / Math.max(1, Math.hypot(x1 - x0, y1 - y0)));
  const pts = Array.from({ length: n + 1 }, (_, i) => {
    const off = i && i < n ? (r() - 0.5) * wild * 2 : 0;
    return [x0 + ((x1 - x0) * i) / n + nx * off, y0 + ((y1 - y0) * i) / n + ny * off];
  });
  if (thick)
    for (let i = 0; i < n; i++)
      d.line(pts[i][0] - 1, pts[i][1] - 1, pts[i + 1][0] - 1, pts[i + 1][1] - 1, s.color, 3);
  for (let i = 0; i < n; i++)
    d.line(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], thick ? 0xffffff : s.lite);
  return pts;
}

function boom(s: Shot, size: number, puffs: number) {
  const { d, t, seed } = s;
  const m = d.w / 2;
  if (s.i === 0) {
    d.disk(m, m, size * 0.5, 0xffffff);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * TAU + seed;
      d.line(m, m, m + Math.cos(a) * size * 0.95, m + Math.sin(a) * size * 0.95, FIRE[0], 2);
    }
    return;
  }
  const r = rnd(seed * 13 + 1);
  const grow = 1 - (1 - Math.min(1, t * 1.9)) ** 3;
  const list: Puff[] = [{ x: m, y: m - t * size * 0.12, r: size * (0.35 + grow * 0.4) }];
  for (let k = 0; k < puffs; k++) {
    const a = ((k + r() * 0.7) / puffs) * TAU;
    const far = size * (0.45 + r() * 0.25) * grow;
    list.push({
      x: m + Math.cos(a) * far,
      y: m + Math.sin(a) * far - t * t * size * 0.35,
      r: size * (0.26 + r() * 0.2) * (0.6 + grow * 0.5),
    });
  }
  // the colours cool down: from white-hot to smoke
  const cold = Math.floor(smooth(0.08, 0.72, t) * (FIRE.length - 1) * 0.72);
  cloud(d, list, FIRE.slice(cold, cold + 4), smooth(0.38, 1.02, t), seed, 0.3);
  if (t < 0.75)
    sparks(s, Math.round(puffs * 1.4), size * 1.5, FIRE.slice(0, 4), {
      thick: size > 20 ? 2 : 1,
      len: size * 0.28,
    });
}

const HEART = ['.##.##.', '#wh####', '#h#####', '.#####.', '..###..', '...#...'];

export const EFFECTS = {
  explosion: {
    about: 'A big explosion: flash, fireball, smoke',
    w: 96,
    h: 96,
    n: 14,
    fps: 18,
    draw: (s) => boom(s, 30, 8),
  },
  explosionSmall: {
    about: 'A small explosion',
    w: 48,
    h: 48,
    n: 10,
    fps: 20,
    draw: (s) => boom(s, 15, 6),
  },
  shockwave: {
    about: 'A ring that runs over the floor',
    w: 112,
    h: 72,
    n: 9,
    fps: 20,
    color: 0xfff0c0,
    draw({ d, t, color }) {
      const go = 1 - (1 - t) ** 2;
      ring(d, 56, 36, 6 + go * 46, 5 * (1 - t) + 1, color, 1 - t * 0.75, 0.62);
      if (t > 0.2) ring(d, 56, 36, go * 34, 1, color, (1 - t) * 0.6, 0.62);
    },
  },
  smoke: {
    about: 'A puff of smoke that rises',
    w: 48,
    h: 56,
    ay: 42,
    n: 12,
    fps: 14,
    color: SMOKE[1],
    draw({ d, t, seed, color }) {
      const r = rnd(seed);
      const go = 1 - (1 - t) ** 2;
      const list = Array.from({ length: 6 }, (_, k) => {
        const a = r() * TAU;
        return {
          x: 24 + Math.cos(a) * go * 11,
          y: 42 - go * (10 + r() * 14) + Math.sin(a) * go * 5,
          r: (4 + r() * 4) * (0.55 + go * 0.9) * (k ? 1 : 1.3),
        };
      });
      const tones = [
        mix(color, 0xffffff, 0.5),
        mix(color, 0xffffff, 0.2),
        color,
        mix(color, SHADE, 0.35),
      ];
      cloud(d, list, tones, smooth(0.35, 1.05, t), seed, 0.45);
    },
  },
  dust: {
    about: 'Dust at the feet: a landing, a start, a skid',
    w: 48,
    h: 24,
    ay: 19,
    n: 8,
    fps: 16,
    color: 0xc8b49a,
    draw({ d, t, seed, color }) {
      const r = rnd(seed);
      const go = 1 - (1 - t) ** 2;
      const list = Array.from({ length: 8 }, (_, k) => {
        const side = k % 2 ? 1 : -1;
        const far = 4 + r() * 13;
        return {
          x: 24 + side * far * go,
          y: 18 - r() * 7 * go,
          r: (3 + r() * 2.6) * (1 - t * 0.35),
        };
      });
      const tones = [mix(color, 0xffffff, 0.45), color, mix(color, SHADE, 0.28)];
      cloud(d, list, tones, smooth(0.25, 1.05, t), seed, 0.4);
    },
  },
  fire: {
    about: 'A fire that burns (loop)',
    w: 32,
    h: 48,
    ay: 44,
    n: 10,
    fps: 12,
    loop: true,
    draw({ d, t, seed }) {
      const f = new Field(seed);
      const N = 16;
      for (let y = 0; y < 46; y++)
        for (let x = 0; x < 32; x++) {
          const up = (44 - y) / 42;
          if (up < 0) continue;
          // the noise runs upwards and comes round: two pictures of it, faded into each other
          const at = (q: number) => {
            const yy = y + q * N * 2;
            return f.value(x, yy, 8, 1) * 0.6 + f.value(x, yy, 4, 2) * 0.4;
          };
          const n = at(t) * (1 - t) + at(t - 1) * t;
          const sway = Math.sin((t + up * 0.8) * TAU) * up * 3;
          const side =
            Math.abs(x + 0.5 - 16 - sway) / (11.5 * (1 - up * 0.62) * smooth(-0.12, 0.13, up));
          const v =
            1.12 - side * side * 0.75 - up * 0.95 + (n - 0.5) * 1.3 * (0.35 + up) - up ** 6 * 0.8;
          if (v <= 0.18) continue;
          d.px(
            x,
            y,
            v > 0.98
              ? FIRE[0]
              : v > 0.78
                ? FIRE[1]
                : v > 0.56
                  ? FIRE[2]
                  : v > 0.34
                    ? FIRE[3]
                    : FIRE[4],
          );
        }
      // sparks above it
      const r = rnd(seed + 3);
      for (let k = 0; k < 4; k++) {
        const q = mod(t + r(), 1);
        d.px(16 + (r() - 0.5) * 14 + Math.sin(q * 6 + k) * 2, 22 - q * 21, FIRE[q > 0.5 ? 3 : 1]);
      }
    },
  },
  muzzle: {
    about: 'The flash of a gun, to the right',
    w: 40,
    h: 32,
    ax: 4,
    n: 4,
    fps: 30,
    draw({ d, i, seed }) {
      const r = rnd(seed + i);
      const s = [1, 0.85, 0.5, 0.25][i];
      const tongue = (a: number, len: number, w: number, c: Color) => {
        for (let k = 0; k < len; k++) {
          const q = k / len;
          const h = w * Math.sin(Math.min(1, q * 2.4 + 0.25) * Math.PI * 0.5) * (1 - q ** 1.6);
          for (let v = -h; v <= h; v++)
            d.px(4 + Math.cos(a) * k - Math.sin(a) * v, 16 + Math.sin(a) * k + Math.cos(a) * v, c);
        }
      };
      const j = (r() - 0.5) * 0.2;
      for (const [k, c] of [
        [1, FIRE[3]],
        [0.8, FIRE[1]],
        [0.55, 0xffffff],
      ] as const) {
        tongue(j, 34 * s * k, 6 * s * k, c);
        if (i < 3) for (const a of [-0.75, 0.75]) tongue(a + j, 17 * s * k, 3.4 * s * k, c);
      }
    },
  },
  spark: {
    about: 'A hit: a flash and sparks',
    w: 40,
    h: 40,
    n: 7,
    fps: 24,
    color: C.yellow,
    draw(s) {
      const { d, t, i, lite, color } = s;
      if (i < 2) {
        const r = rnd(s.seed);
        const k = i ? 0.7 : 1;
        for (let q = 0; q < 6; q++) {
          const a = (q / 6) * TAU + r() * 0.6;
          d.line(20, 20, 20 + Math.cos(a) * 11 * k, 20 + Math.sin(a) * 11 * k, color, 2);
        }
        d.disk(20, 20, 5 * k, lite);
        d.disk(20, 20, 3.4 * k, 0xffffff);
      }
      sparks({ ...s, t: t * 0.95 }, 9, 18, [0xffffff, lite, color, s.deep], { len: 7 });
    },
  },
  slash: {
    about: 'The arc of a blade, to the right',
    w: 56,
    h: 64,
    ax: 12,
    n: 7,
    fps: 24,
    color: 0xd8f4ff,
    draw({ d, t, color, lite, deep }) {
      const [cx, cy] = [10, 32];
      const head = -1.25 + smooth(0, 0.55, t + 0.14) * 2.5;
      const tail = -1.25 + smooth(0.3, 1.05, t + 0.05) * 2.5;
      for (let y = 0; y < d.h; y++)
        for (let x = 0; x < d.w; x++) {
          const [dx, dy] = [x + 0.5 - cx, y + 0.5 - cy];
          const a = Math.atan2(dy, dx);
          if (a > head || a < tail) continue;
          const q = clamp((a - tail) / Math.max(0.01, head - tail));
          const r = Math.hypot(dx, dy);
          // a sickle: thick in the middle, pointed at its ends
          const w = 13 * Math.sin(Math.min(1, q * 1.05) * Math.PI) ** 0.8 * (1 - t * 0.45);
          const e = 29 - r;
          if (e < 0 || e > w) continue;
          d.px(
            x,
            y,
            e < 2 ? 0xffffff : e < w * 0.4 ? lite : e < w * 0.75 ? color : mix(color, deep, 0.6),
          );
        }
    },
  },
  laser: {
    about: 'Where a beam of light hits',
    w: 40,
    h: 40,
    n: 6,
    fps: 24,
    color: C.cyan,
    add: true,
    draw(s) {
      const { d, t, color, lite } = s;
      const k = 1 - t;
      for (let y = 0; y < 40; y++)
        for (let x = 0; x < 40; x++) {
          const q = Math.hypot(x + 0.5 - 20, y + 0.5 - 20);
          if (q < 4.5 * k) d.px(x, y, 0xffffff);
          else if (q < 7 * k) d.px(x, y, lite);
          else if (q < 10 * k && bayer(x, y) < 0.6) d.px(x, y, color);
        }
      ring(d, 20, 20, 5 + t * 12, 1.2, color, 1 - t * 0.6);
      sparks(s, 7, 18, [0xffffff, lite, color], { len: 6 });
    },
  },
  arc: {
    about: 'A flash of electricity, 64 px to the right (loop)',
    w: 68,
    h: 32,
    ax: 2,
    n: 6,
    fps: 16,
    loop: true,
    color: 0x6ab8ff,
    draw(s) {
      const r = rnd(s.seed * 31 + s.i * 7);
      const pts = bolt(s.d, r, 2, 16, 65, 16, 8, s);
      for (let k = 0; k < 2; k++) {
        const p = pts[r.int(1, pts.length - 2)];
        bolt(
          s.d,
          r,
          p[0],
          p[1],
          p[0] + r.int(5, 13),
          p[1] + (r.chance(0.5) ? 1 : -1) * r.int(6, 12),
          3,
          s,
          false,
        );
      }
      for (const x of [2, 65]) s.d.disk(x, 16, 2.5, 0xffffff);
    },
  },
  shocked: {
    about: 'Electricity around a figure (loop)',
    w: 48,
    h: 56,
    n: 6,
    fps: 14,
    loop: true,
    color: 0xffe14d,
    draw(s) {
      const r = rnd(s.seed * 17 + s.i * 5);
      for (let k = 0; k < 5; k++) {
        const a = ((k + r()) / 5) * TAU;
        const b = a + 0.8 + r() * 0.7;
        const p = (q: number) => [24 + Math.cos(q) * 18, 28 + Math.sin(q) * 22];
        bolt(s.d, r, p(a)[0], p(a)[1], p(b)[0], p(b)[1], 4, s, k % 2 === 0);
      }
    },
  },
  freeze: {
    about: 'Frost: crystals shoot up around a figure and melt',
    w: 56,
    h: 56,
    ay: 44,
    n: 12,
    fps: 16,
    draw({ d, t, seed }) {
      const r = rnd(seed);
      const up = smooth(0, 0.3, t + 0.08) * (1 - smooth(0.72, 1, t) * 0.75);
      const list = Array.from({ length: 9 }, (_, k) => {
        const a = (k / 9) * TAU + r() * 0.4;
        return {
          x: 28 + Math.cos(a) * 17,
          y: 44 + Math.sin(a) * 7,
          h: 13 + r() * 13,
          w: 3 + r() * 1.6,
          lean: Math.cos(a) * 6,
        };
      }).sort((a, b) => a.y - b.y);
      for (const c of list) {
        const h = c.h * up;
        for (let k = 0; k < h; k++) {
          const q = k / h;
          const w = c.w * (q < 0.3 ? 0.75 + q * 0.8 : (1 - q) / 0.7);
          const [x, y] = [c.x + c.lean * q, c.y - k];
          for (let u = -w; u <= w; u++) {
            const v = u / Math.max(0.5, w);
            d.px(
              x + u,
              y,
              Math.abs(v) > 0.78 || k < 1
                ? 0x4a8ad8
                : v < -0.1
                  ? 0xeafaff
                  : v < 0.35
                    ? 0xb8e6ff
                    : 0x7cc0f4,
            );
          }
        }
      }
      // flakes
      for (let k = 0; k < 7; k++) {
        const q = mod(t + r(), 1);
        if (t < 0.12 || t > 0.94) continue;
        d.px(28 + (r() - 0.5) * 44, 6 + q * 34, q > 0.6 ? 0xb8e6ff : 0xffffff);
      }
    },
  },
  sparkle: {
    about: 'Something was picked up: twinkles fly apart',
    w: 40,
    h: 40,
    n: 9,
    fps: 18,
    color: C.yellow,
    draw({ d, t, seed, color }) {
      const r = rnd(seed);
      const go = 1 - (1 - t) ** 2;
      for (let k = 0; k < 7; k++) {
        const a = ((k + r() * 0.5) / 7) * TAU;
        const far = (8 + r() * 8) * go;
        const s = Math.sin(Math.min(1, t + 0.08 + r() * 0.06) * Math.PI) * (2 + r() * 2.4);
        twinkle(d, 20 + Math.cos(a) * far, 20 + Math.sin(a) * far - go * 3, s, color);
      }
      if (t < 0.3) twinkle(d, 20, 20, 9 * (1 - t * 2), color);
    },
  },
  heal: {
    about: 'Healing: hearts and crosses rise',
    w: 48,
    h: 56,
    ay: 46,
    n: 14,
    fps: 14,
    color: 0x6fef6a,
    draw({ d, t, seed, color, lite, deep }) {
      const r = rnd(seed);
      ring(d, 24, 46, 8 + smooth(0, 0.6, t) * 12, 2 * (1 - t) + 0.6, color, 1 - t, 0.42);
      const o = { '#': color, h: lite, w: 0xffffff, d: deep };
      const cross = ['..w#..', '..##..', 'h#####', '######', '..##..', '..##..'];
      for (let k = 0; k < 6; k++) {
        const q = t * 1.5 - (k / 6) * 0.5;
        const [x, sway] = [5 + [0, 3, 5, 1, 4, 2][k] * 6.8 + r() * 2, r() * TAU];
        if (q <= 0 || q >= 1) continue;
        const pic = k % 2 ? HEART : cross;
        const [px, py] = [Math.round(x + Math.sin(q * 5 + sway) * 2), Math.round(40 - q * 36)];
        if (q > 0.86) twinkle(d, px + 2, py + 2, 1.5, color);
        else {
          stamp(d, px + 1, py + 1, pic, { '#': deep, h: deep, w: deep });
          stamp(d, px, py, pic, k % 2 ? { ...o, '#': 0xff6a9a, h: 0xffb0cc } : o);
        }
      }
    },
  },
  levelUp: {
    about: 'Level up: a pillar of light, rings and stars',
    w: 64,
    h: 80,
    ay: 66,
    n: 16,
    fps: 16,
    color: C.yellow,
    draw({ d, t, seed, color, lite }) {
      const open = Math.sin(clamp(t * 1.08 + 0.07) * Math.PI);
      const w = 17 * open;
      for (let y = 0; y < 66; y++)
        for (let x = 0; x < 64; x++) {
          const e = Math.abs(x + 0.5 - 32) / Math.max(0.1, w);
          if (e > 1) continue;
          const v =
            (1 - e * 0.5) * Math.pow(y / 66, 1.1) * open + (mod(y + t * 60, 11) < 2 ? 0.14 : 0);
          const band = Math.floor(v * 5 + (bayer(x, y) - 0.5));
          if (band > 0)
            d.over(x, y, band > 3 ? 0xffffff : band > 1 ? lite : color, 0.36 + band * 0.13);
        }
      for (const o of [0, 0.28]) {
        const q = (t - o) * 1.4;
        if (q > 0 && q < 1)
          ring(d, 32, 66 - q * 40, 10 + q * 15, 2.4 * (1 - q) + 0.8, lite, 1 - q * 0.6, 0.36);
      }
      const r = rnd(seed);
      for (let k = 0; k < 8; k++) {
        const q = clamp(t * 1.4 - r() * 0.4);
        const x = 32 + (r() - 0.5) * 50;
        twinkle(d, x, 62 - q * (34 + r() * 24), Math.sin(q * Math.PI) * 3.4, color);
      }
    },
  },
  shield: {
    about: 'A bubble around a figure (loop)',
    w: 60,
    h: 60,
    n: 10,
    fps: 10,
    loop: true,
    color: C.cyan,
    draw({ d, t, color, lite }) {
      const m = 30;
      const R = 27 + Math.sin(t * TAU) * 0.7;
      for (let y = 0; y < 60; y++)
        for (let x = 0; x < 60; x++) {
          const [dx, dy] = [x + 0.5 - m, y + 0.5 - m];
          const q = Math.hypot(dx, dy) / R;
          if (q > 1) continue;
          const rim = (1 - q) * R;
          const band = mod(dx + dy + t * 74, 74);
          if (rim < 1.2) d.px(x, y, lite);
          else if (rim < 2.4) d.over(x, y, color, 0.85);
          else {
            // hexagons shine up where the light runs over it
            const hy = Math.floor((y + 1) / 7);
            const hx = mod(x + (hy % 2) * 4, 8);
            const net = hx === 0 || mod(y + 1, 7) === 0;
            const glow = band < 9 ? 0.34 : 0;
            d.over(x, y, color, (rim < 6 ? 0.34 : 0.12) + glow + (net ? 0.13 + glow * 0.6 : 0));
          }
        }
      // the reflection
      for (let a = 3.6; a < 4.5; a += 0.03)
        for (const k of [0, 1, 2])
          d.px(m + Math.cos(a) * (R - 5 - k), m + Math.sin(a) * (R - 5 - k), 0xffffff);
      d.disk(m + Math.cos(3.35) * (R - 6), m + Math.sin(3.35) * (R - 6), 1.4, 0xffffff);
    },
  },
  portal: {
    about: 'A portal that turns (loop)',
    w: 56,
    h: 64,
    n: 12,
    fps: 12,
    loop: true,
    color: C.violet,
    draw({ d, t, color, lite, deep, seed }) {
      const f = new Field(seed);
      for (let y = 0; y < 64; y++)
        for (let x = 0; x < 56; x++) {
          const [dx, dy] = [(x + 0.5 - 28) / 21, (y + 0.5 - 32) / 26];
          const q = Math.hypot(dx, dy);
          const a = Math.atan2(dy, dx) / TAU;
          const edge = 1 + (f.value(Math.round(mod(a + t / 1, 1) * 32), 0, 4, 3) - 0.5) * 0.1;
          if (q > edge + 0.12) continue;
          if (q > edge) {
            if (bayer(x, y) < 0.5) d.over(x, y, color, 0.6);
          } else if (q > edge - 0.1) d.px(x, y, lite);
          else if (q > edge - 0.19) d.px(x, y, color);
          else {
            // three arms, wound around the middle
            const arm = mod(a * 3 + Math.log(q + 0.08) * 1.1 + t, 1);
            const c =
              arm < 0.16
                ? lite
                : arm < 0.42
                  ? color
                  : arm < 0.7
                    ? mix(color, deep, 0.6)
                    : mix(deep, SHADE, 0.45);
            d.px(x, y, q < 0.13 ? 0xffffff : q < 0.22 ? lite : c);
          }
        }
      const r = rnd(seed);
      for (let k = 0; k < 6; k++) {
        const a = r() * TAU;
        const v = 1.22 - mod(t + r(), 1) * 0.9;
        twinkle(d, 28 + Math.cos(a) * 21 * v, 32 + Math.sin(a) * 26 * v, v > 0.6 ? 1.4 : 0.6, lite);
      }
    },
  },
  teleport: {
    about: 'Beamed away: a column of light that becomes a line',
    w: 48,
    h: 72,
    ay: 64,
    n: 12,
    fps: 20,
    color: C.teal,
    draw({ d, t, seed, color, lite }) {
      const w = t < 0.25 ? 4 + t * 52 : 17 * (1 - smooth(0.25, 0.85, t));
      const r = rnd(seed);
      for (let y = 2; y < 66; y++)
        for (let x = 0; x < 48; x++) {
          const e = Math.abs(x + 0.5 - 24);
          if (e > w + 0.5) continue;
          const stripe = mod(y * 1 + Math.floor(t * 90), 7) < 2;
          const c = e < w * 0.4 ? 0xffffff : e < w * 0.75 ? lite : color;
          d.over(
            x,
            y,
            stripe ? mix(c, color, 0.4) : c,
            e < w * 0.4 ? 0.95 : e < w * 0.75 ? 0.75 : 0.5,
          );
        }
      for (let k = 0; k < 14; k++) {
        const [x, v] = [24 + (r() - 0.5) * 36, r()];
        const q = clamp(t * 1.3 - v * 0.3);
        const y = 62 - q * (30 + v * 32);
        if (q > 0 && q < 1)
          d.rect(Math.round(x), Math.round(y), 1, Math.ceil((1 - q) * 6), q < 0.5 ? lite : color);
      }
      ring(d, 24, 64, 5 + t * 16, 2 * (1 - t) + 0.6, lite, 1 - t, 0.4);
    },
  },
  splash: {
    about: 'Something falls into water (or slime, lava: by its colour)',
    w: 48,
    h: 48,
    ay: 36,
    n: 10,
    fps: 16,
    color: 0x5ab8f0,
    draw({ d, t, seed, color, lite }) {
      const r = rnd(seed);
      ring(d, 24, 36, 4 + t * 17, 2.2 * (1 - t) + 0.7, lite, 1 - t * 0.7, 0.45);
      if (t > 0.25) ring(d, 24, 36, (t - 0.25) * 16, 1, lite, 1 - t, 0.45);
      // the crown
      const up = Math.sin(clamp(t * 1.7) * Math.PI);
      if (up > 0.05)
        for (let k = 0; k < 9; k++) {
          const a = (k / 9) * TAU + 0.2;
          const h = (9 + (k % 3) * 4) * up;
          const [x, y] = [24 + Math.cos(a) * (6 + t * 7), 36 + Math.sin(a) * (2.6 + t * 3)];
          for (let q = 0; q < h; q++)
            d.rect(
              x + Math.cos(a) * q * 0.32,
              y - q,
              q < h * 0.6 ? 2 : 1,
              1,
              q > h - 2.5 ? 0xffffff : q > h * 0.5 ? lite : color,
            );
        }
      for (let k = 0; k < 8; k++) {
        const [a, v] = [r() * TAU, 0.6 + r() * 0.6];
        const y = 34 + Math.sin(a) * 4 - (t * 62 * v - t * t * 74 * v);
        if (y < 37)
          d.rect(
            24 + Math.cos(a) * t * 22,
            y,
            t < 0.6 ? 2 : 1,
            t < 0.6 ? 2 : 1,
            k % 2 ? lite : 0xffffff,
          );
      }
    },
  },
  bubbles: {
    about: 'Bubbles rise and pop (loop)',
    w: 32,
    h: 40,
    ay: 36,
    n: 12,
    fps: 10,
    loop: true,
    color: 0x86e04a,
    draw({ d, t, seed, color, lite }) {
      const r = rnd(seed);
      for (let k = 0; k < 6; k++) {
        const [x, o, s] = [5 + k * 4.4, r(), 1.6 + r() * 2];
        const q = mod(t + o, 1);
        const y = 36 - q * 30;
        const px = x + Math.sin(q * 7 + k) * 1.6;
        if (q > 0.92) {
          for (let i = 0; i < 6; i++)
            d.px(
              px + Math.cos((i / 6) * TAU) * (s + 1.6),
              y + Math.sin((i / 6) * TAU) * (s + 1.6),
              lite,
            );
          continue;
        }
        d.disk(px, y, s + 0.6, color);
        d.disk(px, y, s - 0.5, mix(color, SHADE, 0.25));
        d.px(px - s * 0.4, y - s * 0.5, 0xffffff);
      }
    },
  },
  stars: {
    about: 'Dizzy: stars circle above a head (loop)',
    w: 44,
    h: 24,
    n: 12,
    fps: 12,
    loop: true,
    color: C.yellow,
    draw({ d, t, color, deep }) {
      const list = [0, 1, 2, 3]
        .map((k) => ((k + t) / 4) * TAU)
        .sort((a, b) => Math.sin(a) - Math.sin(b));
      for (const a of list) {
        const [x, y] = [Math.round(22 + Math.cos(a) * 16), Math.round(12 + Math.sin(a) * 6)];
        if (Math.sin(a) < -0.35) {
          stamp(d, x - 1, y - 1, ['.#.', '###', '.#.'], { '#': mix(color, deep, 0.5) });
          continue;
        }
        const p = ['...#...', '..###..', '#######', '.##w##.', '.#####.', '##...##'];
        stamp(d, x - 3, y - 2, p, { '#': deep, w: deep });
        stamp(d, x - 3, y - 3, p, { '#': color, w: 0xffffff });
      }
    },
  },
  coin: {
    about: 'A coin pops up, turns and twinkles',
    w: 32,
    h: 48,
    ay: 42,
    n: 14,
    fps: 18,
    color: C.yellow,
    draw({ d, t, color, deep }) {
      const y = 38 - Math.sin(Math.min(1, t * 1.2) * Math.PI * 0.62) * 28;
      if (t > 0.86) {
        twinkle(d, 16, y, 5 * (1 - (t - 0.86) * 5), color);
        return;
      }
      const w = Math.abs(Math.cos(t * TAU * 1.6)) * 6;
      const e = Math.max(1, w);
      d.ellipse(16, y, e + 1, 7.4, SHADE);
      d.ellipse(16, y, e, 6.4, color);
      if (w > 2.6) {
        d.ellipse(16.3, y + 0.4, e - 1.4, 5, mix(color, deep, 0.7));
        d.ellipse(16.3, y + 0.4, e - 2.2, 4.2, color);
        d.rect(15, y - 2, w > 4 ? 2 : 1, 5, mix(color, deep, 0.7));
        d.rect(16 - w * 0.6, y - 4, 1, 3, 0xffffff);
      }
      if (t > 0.2) twinkle(d, 23, y - 6, Math.sin((t - 0.2) * 9) * 2.4, 0xfff0b0);
    },
  },
  confetti: {
    about: 'Confetti pops up and rains down',
    w: 96,
    h: 96,
    ay: 80,
    n: 20,
    fps: 16,
    draw({ d, t, seed }) {
      const r = rnd(seed);
      const colors = [C.pink, C.yellow, C.cyan, C.green, C.violet, C.orange, C.white];
      for (let k = 0; k < 46; k++) {
        const c = r.pick(colors);
        const a = -Math.PI / 2 + (r() - 0.5) * 1.5;
        const v = 48 + r() * 44;
        const spin = r() * TAU;
        const go = 1 - (1 - Math.min(1, t * 1.6)) ** 3;
        const x = 48 + Math.cos(a) * v * go * 0.9 + Math.sin(t * 9 + spin) * 3;
        const y = 80 + Math.sin(a) * v * go * 0.92 + t * t * (52 + r() * 34);
        if (y > 92 || (t > 0.8 && r() < (t - 0.8) * 5)) continue;
        const flip = Math.sin(t * 22 + spin);
        const col = flip > 0 ? c : mix(c, SHADE, 0.3);
        if (Math.abs(flip) > 0.6) d.rect(Math.round(x), Math.round(y), 3, 2, col);
        else if (Math.abs(flip) > 0.25) d.rect(Math.round(x), Math.round(y), 2, 2, col);
        else d.rect(Math.round(x), Math.round(y), 3, 1, mix(c, 0xffffff, 0.4));
      }
      if (t < 0.12) twinkle(d, 48, 78, 12 - t * 90, C.yellow);
    },
  },
  poof: {
    about: 'A magic cloud: something appears or vanishes',
    w: 56,
    h: 56,
    n: 10,
    fps: 16,
    color: 0xe8d8ff,
    draw({ d, t, seed, color }) {
      const r = rnd(seed);
      const go = 1 - (1 - t) ** 3;
      const list = Array.from({ length: 9 }, (_, k) => {
        const a = (k / 9) * TAU + r() * 0.3;
        return {
          x: 28 + Math.cos(a) * 16 * go,
          y: 28 + Math.sin(a) * 14 * go,
          r: (7 + r() * 3) * (0.8 + go * 0.25),
        };
      });
      if (t < 0.4) list.push({ x: 28, y: 28, r: 13 });
      cloud(
        d,
        list,
        [0xffffff, color, mix(color, 0x8a5cff, 0.3), mix(color, 0x5a3a9a, 0.6)],
        smooth(0.2, 1.02, t),
        seed,
        0.5,
      );
      for (let k = 0; k < 5; k++) {
        const a = ((k + 0.4) / 5) * TAU;
        twinkle(
          d,
          28 + Math.cos(a) * 24 * go,
          28 + Math.sin(a) * 24 * go,
          Math.sin(t * Math.PI) * 3,
          k % 2 ? C.yellow : C.pink,
        );
      }
    },
  },
} satisfies Record<string, FxDef>;

export type FxId = keyof typeof EFFECTS;
export const FX_IDS = Object.keys(EFFECTS) as FxId[];
export const effectOf = (id: FxId): FxDef => EFFECTS[id];

/** Paints all frames of an effect; the same options give the same film. */
export function effect(id: FxId, o: FxOptions = {}): Fx {
  const m = effectOf(id);
  const color = o.color ?? m.color ?? C.white;
  const seed = (o.seed ?? 1) + (hashSeed(id) % 1000);
  const frames = Array.from({ length: m.n }, (_, i) => {
    const d = new Raster(m.w, m.h);
    m.draw({
      d,
      i,
      t: i / m.n,
      r: rnd(seed),
      seed,
      color,
      lite: mix(color, 0xffffff, 0.55),
      deep: mix(color, 0x3a1450, 0.55),
    });
    return d;
  });
  return {
    w: m.w,
    h: m.h,
    ax: m.ax ?? m.w / 2,
    ay: m.ay ?? m.h / 2,
    fps: m.fps,
    loop: !!m.loop,
    add: !!m.add,
    frames,
  };
}
