/**
 * Things painted on the floor: cracks, puddles, tracks, splats, papers, signs of the road – small
 * pictures with soft parts that lie flat on any ground. Each is drawn for a seed (another seed, another
 * shape) and is centred on its place:
 *
 *   const d = decal('puddle', { seed: 3, size: 40 });
 *   ground.lay(d, x - d.w / 2, y - d.h / 2);           // for good, in the picture of the floor
 *   scatter(12, w, h, ['leaves', 'crack'], seed, free).forEach((s) => …);     // here and there
 *
 * In a running game: `decalCanvas` in /js/common/pixel-art.js.
 */
import { C } from '../models/palette.ts';
import {
  Raster,
  SHADE,
  TAU,
  bayer,
  hash2,
  hashSeed,
  mix,
  mod,
  quarter,
  rnd,
  stamp,
  type Color,
  type Rnd,
} from './paint.ts';
import { TILE } from './tiles.ts';

export interface DecalOptions {
  seed?: number;
  /** about how wide, px (default: what fits a tile) */
  size?: number;
  /** its main colour, where it has one */
  color?: Color;
  /** quarter turns clockwise (arrows, tracks, roads) */
  turn?: number;
}

interface Decal {
  about: string;
  size: number;
  color?: Color;
  /** how high it is, in times of its width (default 1) */
  ratio?: number;
  draw(d: Raster, r: Rnd, color: Color): void;
}

/**
 * An irregular round shape: calls `each` for every pixel with its depth inside the rim (px).
 * `flat`: seen at a slant, wider than high.
 */
function blob(
  d: Raster,
  r: Rnd,
  { cx = d.w / 2, cy = d.h / 2, s = Math.min(d.w, d.h) / 2 - 1, wild = 0.22, waves = 3 },
  each: (x: number, y: number, deep: number) => void,
) {
  const w = Array.from({ length: 3 }, (_, i) => ({
    n: i + 2 + r.int(0, waves - 1),
    a: (wild * (0.5 + r() * 0.5)) / (i + 1),
    p: r() * TAU,
  }));
  const kx = d.w / Math.max(1, Math.min(d.w, d.h));
  for (let y = 0; y < d.h; y++)
    for (let x = 0; x < d.w; x++) {
      const [dx, dy] = [(x + 0.5 - cx) / kx, y + 0.5 - cy];
      const a = Math.atan2(dy, dx);
      const rim = s * (1 - wild * 0.7 + w.reduce((q, v) => q + Math.sin(a * v.n + v.p) * v.a, 0));
      const deep = rim - Math.hypot(dx, dy);
      if (deep > 0) each(x, y, deep);
    }
}

/** Painted lines on a road: worn, some pixels are missing. */
function worn(d: Raster, r: Rnd, x: number, y: number, w: number, h: number, c: Color) {
  const seed = r.int(0, 1e6);
  for (let j = y; j < y + h; j++)
    for (let i = x; i < x + w; i++) {
      const q = hash2(i, j, seed);
      if (q > 0.95 || (hash2(i >> 1, j >> 1, seed + 1) > 0.95 && q > 0.2)) continue;
      d.over(i, j, q > 0.7 ? mix(c, SHADE, 0.1) : c, 0.92);
    }
}

const splat = (d: Raster, r: Rnd, c: Color, shiny: boolean) => {
  const s = Math.min(d.w, d.h) / 2;
  const shape = r.int(1, 1e6);
  const [lite, dark] = [mix(c, 0xffffff, 0.55), mix(c, SHADE, 0.42)];
  const drops = Array.from({ length: 7 }, () => {
    const a = r() * TAU;
    const far = s * (0.62 + r() * 0.26);
    return {
      x: s + Math.cos(a) * far,
      y: s + Math.sin(a) * far * 0.9,
      r: 1 + r() * s * 0.09,
      a,
      far,
    };
  });
  const paint = (dy: number, color: Color, inset: number) => {
    blob(d, rnd(shape), { s: s * 0.68, wild: 0.2, waves: 3, cy: d.h / 2 + dy }, (x, y, deep) => {
      if (deep > inset) d.px(x, y, color);
    });
    for (const q of drops) {
      // a thread to the drop
      for (let k = 0.4; k < 1; k += 0.03)
        if (q.far > s * 0.72)
          d.px(s + Math.cos(q.a) * q.far * k, s + Math.sin(q.a) * q.far * 0.9 * k + dy, color);
      d.disk(q.x, q.y + dy, q.r + 0.6 - inset, color);
    }
  };
  paint(1, dark, 0);
  paint(0, c, 0.8);
  if (!shiny) return;
  blob(d, rnd(shape), { s: s * 0.68, wild: 0.2, waves: 3 }, (x, y, deep) => {
    if (deep > 2.2 && deep < 3.6 && x + y < d.w * 0.86) d.px(x, y, lite);
  });
};

const ring = (
  d: Raster,
  r0: number,
  r1: number,
  put: (x: number, y: number, a: number) => void,
) => {
  for (let y = 0; y < d.h; y++)
    for (let x = 0; x < d.w; x++) {
      const [dx, dy] = [x + 0.5 - d.w / 2, y + 0.5 - d.h / 2];
      const q = Math.hypot(dx, dy);
      if (q >= r0 && q < r1) put(x, y, Math.atan2(dy, dx));
    }
};

export const DECALS = {
  // ---------------------------------------------------------------- damage and dirt
  crack: {
    about: 'A crack that branches',
    size: 30,
    draw(d, r) {
      const run = (x: number, y: number, a: number, n: number) => {
        for (let i = 0; i < n; i++) {
          d.over(x, y + 1, 0xffffff, 0.16);
          d.px(x, y, 0x241434);
          if (i < n * 0.4) d.over(x + 1, y, 0x241434, 0.6);
          a += (r() - 0.5) * 0.9;
          x += Math.cos(a);
          y += Math.sin(a);
          if (r.chance(0.1)) run(x, y, a + (r.chance(0.5) ? 0.9 : -0.9), Math.floor((n - i) * 0.6));
        }
      };
      const a = r() * TAU;
      const m = d.w / 2;
      for (let k = 0; k < 3; k++) run(m, m, a + (k * TAU) / 3 + (r() - 0.5) * 0.6, m * 0.95);
    },
  },
  scorch: {
    about: 'Where something exploded',
    size: 44,
    ratio: 0.85,
    draw(d, r) {
      const s = d.h / 2;
      const rays = Array.from({ length: 11 }, (_, i) => ({
        a: ((i + r() * 0.8) / 11) * TAU,
        n: s * (0.8 + r() * 0.2),
      }));
      for (const q of rays)
        for (let k = s * 0.3; k < q.n; k++)
          d.over(d.w / 2 + (Math.cos(q.a) * k * d.w) / d.h, s + Math.sin(q.a) * k, SHADE, 0.5);
      blob(d, r, { s: s * 0.92, wild: 0.12 }, (x, y, deep) => {
        const q = deep / s;
        const a = q > 0.42 ? 0.8 : q > 0.2 ? 0.58 : bayer(x, y) < q * 5 ? 0.42 : 0.16;
        d.over(x, y, SHADE, a);
      });
      for (let k = 0; k < 9; k++) {
        const a = r() * TAU;
        const f = r() * s * 0.55;
        d.px(
          d.w / 2 + Math.cos(a) * f,
          s + Math.sin(a) * f,
          r.pick([0x6a5a72, 0x8a4a3a, C.orange]),
        );
      }
    },
  },
  tyres: {
    about: 'Two tyre tracks (32 px long, they join)',
    size: 32,
    draw(d) {
      for (const x of [5, 20])
        for (let y = 0; y < d.h; y++)
          for (let u = 0; u < 7; u++) {
            const v = mod(y + (u < 3 ? u : 6 - u), 4);
            if (u === 3) continue;
            d.over(x + u, y, SHADE, v < 2 ? 0.46 : 0.2);
          }
    },
  },
  skid: {
    about: 'Black rubber of a car that braked',
    size: 48,
    ratio: 0.7,
    draw(d, r) {
      const bend = (r() - 0.5) * 16;
      for (const o of [0, 14])
        for (let x = 1; x < d.w - 1; x++) {
          const k = x / d.w;
          const y = 5 + o + bend * k * k + (bend < 0 ? -bend : 0);
          for (let v = 0; v < 5; v++) {
            const a = Math.min(1, k * 3) * (v === 0 || v === 4 ? 0.3 : 0.55);
            if (hash2(x >> 2, v + o, 5) > 0.12) d.over(x, y + v, SHADE, a);
          }
        }
    },
  },
  footprints: {
    about: 'Footprints of someone who went by (32 px long, they join)',
    size: 32,
    color: SHADE,
    draw(d, _r, c) {
      for (const [x, y] of [
        [9, 3],
        [18, 11],
        [9, 19],
        [18, 27],
      ]) {
        stamp(
          d,
          x,
          y - 2,
          ['.##.', '####', '####', '.##.', '....', '.##.', '.##.'],
          { '#': c },
          { a: 0.34 },
        );
      }
    },
  },
  paws: {
    about: 'Paw prints (32 px long, they join)',
    size: 32,
    color: SHADE,
    draw(d, _r, c) {
      for (const [x, y] of [
        [7, 1],
        [17, 9],
        [7, 17],
        [17, 25],
      ])
        stamp(d, x, y, ['.#.#..', '#.#.#.', '..#...', '.###..', '.###..'], { '#': c }, { a: 0.4 });
    },
  },

  // ---------------------------------------------------------------- wet
  puddle: {
    about: 'A puddle that mirrors the sky',
    size: 40,
    ratio: 0.62,
    color: 0x3f7fc4,
    draw(d, r, c) {
      const seed = r.int(0, 1e6);
      const shape = (each: (x: number, y: number, deep: number) => void) =>
        blob(d, rnd(seed), { wild: 0.15, waves: 2 }, each);
      shape((x, y, deep) => {
        if (deep < 1.1) d.over(x, y, SHADE, 0.45);
        else {
          const s = mod(x + y * 2, 23);
          const sky = deep > 2.4 && (s < 4 || s === 6);
          d.over(x, y, sky ? mix(c, 0xffffff, 0.55) : deep < 2.4 ? mix(c, SHADE, 0.3) : c, 0.78);
        }
      });
    },
  },
  oil: {
    about: 'An oil stain with a rainbow',
    size: 34,
    ratio: 0.7,
    draw(d, r) {
      const seed = r.int(0, 1e6);
      blob(d, rnd(seed), { wild: 0.16, waves: 2 }, (x, y, deep) => {
        const band = Math.floor(deep * 0.9);
        const film = [undefined, 0x8a5cff, 0x3f8ad0, 0x3fae9a, 0xc0508a][band];
        d.over(
          x,
          y,
          film && hash2(x >> 1, y >> 1, seed) > 0.25 ? mix(0x241434, film, 0.5) : 0x1c1030,
          0.85,
        );
      });
    },
  },
  slime: {
    about: 'A splat of slime (or paint, jam, ink: by its colour)',
    size: 36,
    color: 0x5fd83c,
    draw: (d, r, c) => splat(d, r, c, true),
  },
  paint: {
    about: 'A dry splash of paint',
    size: 36,
    color: C.pink,
    draw: (d, r, c) => splat(d, r, c, false),
  },

  // ---------------------------------------------------------------- lying around
  leaves: {
    about: 'Fallen leaves',
    size: 40,
    draw(d, r) {
      const n = Math.round((d.w * d.h) / 150);
      for (let k = 0; k < n; k++) {
        const c = r.pick([0xd8702c, 0xe8a030, 0xb8482c, 0xc8b03c, 0x9a5a30]);
        const [x, y] = [r.int(1, d.w - 7), r.int(1, d.h - 6)];
        const o = { a: c, b: mix(c, SHADE, 0.3), s: SHADE };
        stamp(
          d,
          x + 1,
          y + 1,
          r.pick([
            ['.ss.', 'sss.'],
            ['.sss', '.ss.'],
          ]),
          o,
          { a: 0.25 },
        );
        stamp(
          d,
          x,
          y,
          r.pick([
            ['.aa', 'aab', 'b..'],
            ['aa..', 'abba', '..a.'],
            ['.a.', 'aab', '.ab'],
          ]),
          o,
          {
            flip: r.chance(0.5),
          },
        );
      }
    },
  },
  petals: {
    about: 'Petals',
    size: 40,
    color: 0xffa8cc,
    draw(d, r, c) {
      for (let k = 0; k < (d.w * d.h) / 110; k++) {
        const [x, y] = [r.int(1, d.w - 4), r.int(1, d.h - 4)];
        d.over(x + 1, y + 1, SHADE, 0.2);
        d.px(x, y, c);
        d.px(x + (r.chance(0.5) ? 1 : -1), y, mix(c, 0xffffff, 0.45));
        if (r.chance(0.4)) d.px(x, y - 1, mix(c, SHADE, 0.12));
      }
    },
  },
  papers: {
    about: 'Sheets of paper',
    size: 40,
    draw(d, r) {
      for (let k = 0; k < 4; k++) {
        const [x, y] = [r.int(1, d.w - 15), r.int(1, d.h - 15)];
        const a = (r() - 0.5) * 1.4;
        const [c, s] = [Math.cos(a), Math.sin(a)];
        const [w, h] = [8.5, 11];
        for (const pass of [1, 0])
          for (let j = -8; j < 9; j++)
            for (let i = -8; i < 9; i++) {
              const [u, v] = [i * c + j * s + w / 2, -i * s + j * c + h / 2];
              if (u < 0 || v < 0 || u >= w || v >= h) continue;
              const [px, py] = [x + 7 + i, y + 7 + j];
              if (pass) d.over(px + 1, py + 1, SHADE, 0.3);
              else {
                const line =
                  Math.floor(v) % 2 === 1 &&
                  v > 1.5 &&
                  v < h - 1.5 &&
                  u > 1.2 &&
                  u < w - 1.5 - (v > 7 ? 2 : 0);
                d.px(px, py, line ? 0xa79cc4 : u < 1 || v < 1 ? 0xffffff : 0xefe9f8);
              }
            }
      }
    },
  },
  confetti: {
    about: 'Confetti after the party',
    size: 48,
    draw(d, r) {
      for (let k = 0; k < (d.w * d.h) / 55; k++) {
        const c = r.pick([C.pink, C.yellow, C.cyan, C.green, C.violet, C.orange]);
        const [x, y] = [r.int(1, d.w - 4), r.int(1, d.h - 4)];
        d.over(x + 1, y + 1, SHADE, 0.25);
        d.px(x, y, c);
        if (r.chance(0.6))
          d.px(r.chance(0.5) ? x + 1 : x, r.chance(0.5) ? y + 1 : y, mix(c, SHADE, 0.18));
      }
    },
  },
  rubble: {
    about: 'Broken stones and dust',
    size: 36,
    color: C.stone,
    draw(d, r, c) {
      for (let k = 0; k < 40; k++) d.over(r.int(2, d.w - 3), r.int(2, d.h - 3), SHADE, 0.22);
      for (let k = 0; k < 10; k++) {
        const a = r() * TAU;
        const f = r() * d.w * 0.38;
        const o = { a: mix(c, 0xffffff, 0.35), b: c, c: mix(c, SHADE, 0.35), s: SHADE };
        const p = r.pick([
          ['.aab', 'abbc', '.ccs'],
          ['.ab', 'bbc', '.ss'],
          ['ab', 'cs'],
        ]);
        stamp(d, d.w / 2 + Math.cos(a) * f - 2, d.h / 2 + Math.sin(a) * f - 1, p, o);
      }
    },
  },
  bones: {
    about: 'An old skull and two bones (friendly)',
    size: 24,
    draw(d) {
      const o = { w: C.bone, l: 0xffffff, d: 0xb8a8b0, k: 0x2a1838, s: SHADE };
      stamp(
        d,
        3,
        6,
        ['..lww..', '.lwwww.', 'lkkwkkw', 'wkkwkkd', '.wwkwd.', '.wdwdw.', '..ssss.'],
        o,
      );
      stamp(d, 11, 14, ['lw.....lw', 'wwwwwwwwd', '.wdddddw.', 'wd.....wd'], o);
      stamp(d, 13, 5, ['lw..', 'wwl.', '.dww', '..wd'], o);
    },
  },

  // ---------------------------------------------------------------- marks
  arrow: {
    about: 'A painted arrow, up (turn it)',
    size: 28,
    color: C.yellow,
    draw(d, r, c) {
      const m = Math.floor(d.w / 2);
      const seed = r.int(0, 1e6);
      for (let y = 2; y < d.h - 2; y++) {
        const w = y < d.h * 0.5 ? y - 1 : d.w * 0.16;
        for (let x = Math.ceil(m - w); x < m + w; x++)
          if (hash2(x, y, seed) < 0.92) d.over(x, y, c, 0.9);
      }
    },
  },
  hazard: {
    about: 'A strip of hazard stripes (32 px, they join)',
    size: 32,
    ratio: 0.25,
    color: C.yellow,
    draw(d, r, c) {
      const seed = r.int(0, 1e6);
      for (let y = 0; y < d.h; y++)
        for (let x = 0; x < d.w; x++) {
          const on = mod(x + y, 8) < 4;
          if (hash2(x, y, seed) < 0.94) d.over(x, y, on ? c : 0x241a33, 0.92);
        }
    },
  },
  hazardZone: {
    about: 'A square with a border of hazard stripes (gates, lifts, danger)',
    size: 32,
    color: C.yellow,
    draw(d, _r, c) {
      for (let y = 0; y < d.h; y++)
        for (let x = 0; x < d.w; x++) {
          const rim = Math.min(x, y, d.w - 1 - x, d.h - 1 - y);
          if (rim < 4) d.px(x, y, rim === 0 ? 0x241a33 : mod(x + y, 8) < 4 ? c : 0x241a33);
          else d.over(x, y, SHADE, 0.3);
        }
    },
  },
  target: {
    about: 'Rings of a target: a drop zone, an attack that is about to land',
    size: 48,
    color: C.red,
    draw(d, _r, c) {
      const s = d.w / 2;
      ring(d, 0, s, (x, y) => d.over(x, y, c, 0.2));
      ring(d, s - 3, s - 0.5, (x, y, a) => mod(a / TAU, 0.125) < 0.08 && d.px(x, y, c));
      ring(d, s * 0.55, s * 0.55 + 2, (x, y) => d.px(x, y, mix(c, 0xffffff, 0.25)));
      ring(d, 0, 2.5, (x, y) => d.px(x, y, 0xffffff));
    },
  },
  chalkCircle: {
    about: 'A magic circle drawn with chalk',
    size: 64,
    color: 0xe8dcff,
    draw(d, r, c) {
      const s = d.w / 2;
      const seed = r.int(0, 1e6);
      const chalk = (x: number, y: number) => {
        const q = hash2(Math.round(x), Math.round(y), seed);
        if (q < 0.86) d.over(Math.round(x), Math.round(y), c, q > 0.5 ? 0.95 : 0.7);
      };
      for (const f of [s - 1.5, s - 6])
        for (let a = 0; a < TAU; a += 0.6 / f)
          chalk(s + Math.cos(a) * f - 0.5, s + Math.sin(a) * f - 0.5);
      // two squares, turned against each other
      for (const o of [0, TAU / 8])
        for (let i = 0; i < 4; i++) {
          const at = (n: number) => [
            s + Math.cos(o + (n / 4) * TAU) * (s - 6) - 0.5,
            s + Math.sin(o + (n / 4) * TAU) * (s - 6) - 0.5,
          ];
          const [a, b] = [at(i), at(i + 1)];
          for (let k = 0; k <= 40; k++)
            chalk(a[0] + ((b[0] - a[0]) * k) / 40, a[1] + ((b[1] - a[1]) * k) / 40);
        }
      for (let a = 0; a < TAU; a += 0.07)
        chalk(s + Math.cos(a) * s * 0.3 - 0.5, s + Math.sin(a) * s * 0.3 - 0.5);
      // little runes between the two rings
      for (let i = 0; i < 10; i++) {
        const a = ((i + 0.5) / 10) * TAU;
        const [x, y] = [s + Math.cos(a) * (s - 4), s + Math.sin(a) * (s - 4)];
        chalk(x, y);
        chalk(x + (i % 2 ? 1 : 0), y + (i % 2 ? 0 : 1));
      }
    },
  },
  hopscotch: {
    about: 'Hopscotch squares in chalk',
    size: 28,
    ratio: 2,
    draw(d, r) {
      const seed = r.int(0, 1e6);
      const box = (x: number, y: number, c: Color) => {
        for (let i = 0; i < 13; i++)
          for (const [u, v] of [
            [i, 0],
            [i, 12],
            [0, i],
            [12, i],
          ])
            if (hash2(x + u, y + v, seed) < 0.88) d.over(x + u, y + v, c, 0.85);
        d.over(x + 6, y + 4, c, 0.8);
        for (let k = 4; k < 9; k++) d.over(x + 6, y + k, c, 0.8);
      };
      const cs = [C.pink, C.yellow, C.cyan, C.green, C.white];
      box(8, 42, cs[0]);
      box(8, 29, cs[1]);
      box(1, 16, cs[2]);
      box(14, 16, cs[3]);
      box(8, 3, cs[4]);
    },
  },
  manhole: {
    about: 'A manhole cover',
    size: 26,
    draw(d) {
      const s = d.w / 2;
      ring(d, 0, s, (x, y) => d.px(x, y, 0x2a2038));
      ring(d, 0, s - 1, (x, y) => d.px(x, y, x + y < d.w - 1 ? 0x8a84a0 : 0x5a5472));
      ring(d, 0, s - 2.4, (x, y) => {
        const on = mod(x - 1, 4) < 2 !== mod(y - 1, 4) < 2;
        d.px(x, y, on ? 0x6e6888 : 0x4c4662);
      });
      for (const x of [s - 6, s + 4]) d.rect(x, s - 1, 2, 2, 0x1c1430);
    },
  },
  grate: {
    about: 'A drain grate',
    size: 24,
    ratio: 0.75,
    draw(d) {
      d.rect(0, 0, d.w, d.h, 0x2a2038);
      d.rect(1, 1, d.w - 2, d.h - 2, 0x7a7492);
      d.rect(1, 1, d.w - 2, 1, 0xa9a3c4);
      for (let x = 3; x < d.w - 3; x += 3) d.rect(x, 3, 2, d.h - 6, 0x120a20);
    },
  },
  cable: {
    about: 'A cable across the floor (32 px, it joins)',
    size: 32,
    ratio: 0.5,
    color: C.coal,
    draw(d, _r, c) {
      for (let x = 0; x < d.w; x++) {
        const y = Math.round(d.h / 2 - 1 + Math.sin((x / 32) * TAU) * 4);
        d.over(x, y + 2, SHADE, 0.35);
        d.px(x, y, mix(c, 0xffffff, 0.25));
        d.px(x, y + 1, c);
      }
    },
  },
  rug: {
    about: 'A rug with fringes',
    size: 60,
    ratio: 0.62,
    color: 0xb03a5a,
    draw(d, _r, c) {
      const [w, h] = [d.w, d.h];
      const gold = C.gold;
      for (let y = 1; y < h; y += 1) {
        d.over(w - 1, y, SHADE, 0.25);
        if (y % 2) for (const x of [0, w - 2]) d.px(x, y, C.straw);
      }
      for (let y = 0; y < h - 1; y++)
        for (let x = 1; x < w - 2; x++) {
          const rim = Math.min(x - 1, y, w - 3 - x, h - 2 - y);
          let q = rim < 2 ? mix(c, SHADE, 0.3) : rim === 2 ? gold : c;
          if (rim === 5 && (x + y) % 4 < 2) q = mix(c, 0xffe0b0, 0.45);
          const e = Math.abs(x - w / 2 + 0.5) * 0.55 + Math.abs(y - h / 2 + 1);
          if (rim > 6 && e < 9)
            q = e > 7.6 ? gold : e > 4 ? mix(c, SHADE, 0.35) : e > 2.4 ? gold : c;
          if ((x + y) % 2 && rim > 2) q = mix(q, SHADE, 0.06);
          d.px(x, y, q);
        }
      for (let x = 2; x < w; x++) d.over(x, h - 1, SHADE, 0.3);
    },
  },
  stairs: {
    about: 'Stairs that lead down',
    size: 32,
    draw(d) {
      for (let y = 0; y < d.h; y++)
        for (let x = 0; x < d.w; x++) {
          const step = Math.floor(y / 5);
          const v = y % 5;
          const c = mix(0xa9a3c4, 0x1a0d2e, Math.min(1, 0.12 + (6 - step) * 0.16));
          d.px(x, y, v === 0 ? mix(c, 0xffffff, 0.22) : v === 4 ? mix(c, SHADE, 0.5) : c);
          if (x < 2 || x > d.w - 3) d.px(x, y, x < 2 ? 0x3a2e50 : 0x6a6484);
        }
    },
  },

  // ---------------------------------------------------------------- roads (on asphalt, 32 px, they join)
  roadDash: {
    about: 'Road: the dashes in the middle, along ↕',
    size: 32,
    color: C.white,
    draw: (d, r, c) => worn(d, r, 14, 6, 4, 20, c),
  },
  roadLine: {
    about: 'Road: a solid line, along ↕',
    size: 32,
    color: C.yellow,
    draw: (d, r, c) => worn(d, r, 14, 0, 3, 32, c),
  },
  roadZebra: {
    about: 'Road: a zebra crossing, to walk ↔',
    size: 32,
    color: C.white,
    draw(d, r, c) {
      for (const y of [2, 18]) worn(d, r, 1, y, 30, 9, c);
    },
  },
  roadStop: {
    about: 'Road: the stop line across the lane',
    size: 32,
    color: C.white,
    draw: (d, r, c) => worn(d, r, 0, 12, 32, 6, c),
  },
  roadArrow: {
    about: 'Road: straight on, and to the right',
    size: 32,
    ratio: 1.25,
    color: C.white,
    draw(d, r, c) {
      worn(d, r, 13, 10, 4, 28, c);
      for (let k = 0; k < 8; k++) worn(d, r, 15 - k, 2 + k, 2 * k + 1, 1, c);
      worn(d, r, 17, 22, 5, 4, c);
      for (let k = 0; k < 6; k++) worn(d, r, 22 + k, 19 + k - (k > 5 ? 1 : 0), 1, 11 - 2 * k, c);
    },
  },
  roadPark: {
    about: 'Road: the lines of a parking space (open to the south)',
    size: 32,
    ratio: 2,
    color: C.white,
    draw(d, r, c) {
      worn(d, r, 0, 0, 32, 3, c);
      worn(d, r, 0, 0, 2, 64, c);
      worn(d, r, 30, 0, 2, 64, c);
    },
  },

  // ---------------------------------------------------------------- light and shadow
  glow: {
    about: 'A glowing disc on the floor (blend mode "add" makes it shine)',
    size: 48,
    ratio: 0.7,
    color: C.cyan,
    draw(d, _r, c) {
      for (let y = 0; y < d.h; y++)
        for (let x = 0; x < d.w; x++) {
          const q = 1 - Math.hypot((x + 0.5) / d.w - 0.5, (y + 0.5) / d.h - 0.5) * 2;
          const band = Math.floor(q * 5 + (bayer(x, y) - 0.5) * 0.6);
          if (q > 0 && band >= 0)
            d.over(x, y, mix(c, 0xffffff, band > 3 ? 0.35 : 0), 0.09 + band * 0.1);
        }
    },
  },
  glowRing: {
    about: 'A glowing ring: a checkpoint, a chosen place, a base',
    size: 48,
    ratio: 0.7,
    color: C.pink,
    draw(d, _r, c) {
      for (let y = 0; y < d.h; y++)
        for (let x = 0; x < d.w; x++) {
          const q = Math.hypot((x + 0.5) / d.w - 0.5, (y + 0.5) / d.h - 0.5) * 2 * (d.h / 2);
          const e = Math.abs(q - d.h / 2 + 4);
          if (e < 1) d.px(x, y, mix(c, 0xffffff, 0.45));
          else if (e < 2) d.over(x, y, c, 0.75);
          else if (e < 4) d.over(x, y, c, 0.32);
          else if (q < d.h / 2 - 4) d.over(x, y, c, bayer(x, y) < 0.5 ? 0.12 : 0.06);
        }
    },
  },
  shadow: {
    about: 'The round shadow below a figure or a thing in the air',
    size: 24,
    ratio: 0.42,
    draw(d) {
      for (let y = 0; y < d.h; y++)
        for (let x = 0; x < d.w; x++) {
          const q = Math.hypot((x + 0.5) / d.w - 0.5, (y + 0.5) / d.h - 0.5) * 2;
          if (q < 1) d.over(x, y, SHADE, q < 0.72 ? 0.46 : 0.26);
        }
    },
  },
} satisfies Record<string, Decal>;

export type DecalId = keyof typeof DECALS;
export const DECAL_IDS = Object.keys(DECALS) as DecalId[];
export const decalOf = (id: DecalId): Decal => DECALS[id];

/** Paints a decal; the same options give the same picture. */
export function decal(id: DecalId, o: DecalOptions = {}): Raster {
  const m = decalOf(id);
  const w = Math.max(4, Math.round(o.size ?? m.size));
  const d = new Raster(w, Math.max(4, Math.round(w * (m.ratio ?? 1))));
  m.draw(d, rnd((o.seed ?? 1) * 7919 + hashSeed(id)), o.color ?? m.color ?? C.white);
  return o.turn ? quarter(d, o.turn) : d;
}

export interface Scattered {
  id: DecalId;
  seed: number;
  /** its middle, px */
  x: number;
  y: number;
}

/**
 * Places for `n` decals on a map of w × h cells: never two on one cell, only where `free` says so
 * (default everywhere). The same on every screen.
 */
export function scatter(
  n: number,
  w: number,
  h: number,
  ids: readonly DecalId[],
  seed: number,
  free: (x: number, y: number) => boolean = () => true,
): Scattered[] {
  const r = rnd(seed * 31 + 7);
  const out: Scattered[] = [];
  const taken = new Set<number>();
  if (!ids.length) return out;
  for (let k = 0; k < n * 12 && out.length < n; k++) {
    const [x, y] = [r.int(0, w - 1), r.int(0, h - 1)];
    if (taken.has(y * w + x) || !free(x, y)) continue;
    taken.add(y * w + x);
    out.push({
      id: r.pick(ids),
      seed: r.int(1, 9999),
      x: Math.round((x + 0.35 + r() * 0.3) * TILE),
      y: Math.round((y + 0.35 + r() * 0.3) * TILE),
    });
  }
  return out;
}
