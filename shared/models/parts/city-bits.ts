/**
 * Building blocks of the city pack (../packs/city.ts): wheels, windows, bricks, planks, fences, and
 * parts that rise, flicker and blink. Everything draws into the current frame of a `Sculpt`.
 */
import type { ModelPart } from '../model.ts';
import { C } from '../palette.ts';
import { mixColor, rgb, tone, type Color, type Sculpt, type V2, type V3 } from '../sculpt.ts';

/** a dark window: the evening sky in it */
export const GLASS = 0x34467e;
/** a lit window, a bulb */
export const LAMP = 0xffe08a;
/** the green of slime and of zombie skin */
export const SLIME = 0x7dff4a;
export const ZOMBIE = 0x8cc068;

type Rnd = () => number;

/** draws `fn` lying on a surface at height y: what faces +z looks up, its top points to −z */
export const flat = (s: Sculpt, y: number, fn: () => void) => s.put({ y, tilt: -Math.PI / 2 }, fn);

/** a side outline (z, y), w wide in x: car bodies, barriers, roofs */
export function profile(s: Sculpt, line: V2[], w: number, c: Color, side: Color = c) {
  s.turn(-Math.PI / 2, () => s.extrude(line, w, tone(c, 0.92), { side, back: tone(c, 0.86) }));
}

/** a box that gets narrower: w0 × d0 on the ground, w1 × d1 at the top, which is moved by dz */
export function frustum(
  s: Sculpt,
  [w0, d0]: V2,
  [w1, d1]: V2,
  h: number,
  c: Color,
  { top = c, dz = 0, front = c }: { top?: Color; dz?: number; front?: Color } = {},
) {
  const at = (x: number, z: number, up: boolean): V3 =>
    up ? [(x * w1) / 2, h, (z * d1) / 2 + dz] : [(x * w0) / 2, 0, (z * d0) / 2];
  const wall = (a: V2, b: V2, k: Color) =>
    s.poly([at(...a, false), at(...b, false), at(...b, true), at(...a, true)], rgb(k));
  wall([-1, 1], [1, 1], front);
  wall([1, 1], [1, -1], tone(c, 0.9));
  wall([1, -1], [-1, -1], tone(front, 0.92));
  wall([-1, -1], [-1, 1], tone(c, 0.85));
  s.poly([at(-1, 1, true), at(1, 1, true), at(1, -1, true), at(-1, -1, true)], rgb(top));
}

/** an upright prism over a convex plan (x, z) */
export function prism(s: Sculpt, plan: V2[], h: number, c: Color, top: Color = c) {
  const area = plan.reduce((sum, p, i) => {
    const q = plan[(i + 1) % plan.length];
    return sum + p[0] * q[1] - q[0] * p[1];
  }, 0);
  // seen from above (z down the page) the front side runs against the clock
  const p = area > 0 ? [...plan].reverse() : plan;
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length];
    s.poly(
      [
        [a[0], 0, a[1]],
        [b[0], 0, b[1]],
        [b[0], h, b[1]],
        [a[0], h, a[1]],
      ],
      rgb(c),
    );
  });
  s.poly(
    p.map(([x, z]) => [x, h, z]),
    rgb(top),
  );
}

/** a flat blob on the ground: puddles, dirt, oil (`edge`: a darker rim) */
export function blob(
  s: Sculpt,
  r: number,
  c: Color,
  rnd: Rnd,
  { y = 0.03, sides = 11, rough = 0.3, squash = 1 } = {},
) {
  const p = Array.from({ length: sides }, (_, i) => {
    const a = (i / sides) * Math.PI * 2;
    const q = r * (1 - rough * rnd());
    return [Math.sin(a) * q, y, Math.cos(a) * q * squash];
  });
  for (let i = 0; i < sides; i++) s.poly([p[i], p[(i + 1) % sides], [0, y + 0.01, 0]], rgb(c));
}

/** a wheel around the x axis, its middle at the origin */
export function wheel(s: Sculpt, r: number, w: number, hub: Color = C.silver, sides = 10) {
  s.at(-w / 2, 0, 0, () => s.cyl(r, w, C.dark, { axis: 'x', sides, cap: C.coal, base: C.coal }));
  s.at(-w / 2 - 0.02, 0, 0, () =>
    s.cyl(r * 0.55, w + 0.04, hub, { axis: 'x', sides: 6, base: tone(hub, 1.5) }),
  );
}

/** an old car tyre lying flat, its lower side at y = 0 */
export function tyre(s: Sculpt, R = 0.34, c: Color = C.coal) {
  s.lathe(
    [
      [R * 0.55, 0.05],
      [R * 0.9, 0],
      [R, 0.06],
      [R, 0.17],
      [R * 0.9, 0.23],
      [R * 0.55, 0.18],
    ],
    [tone(c, 0.7), c, tone(c, 0.85), tone(c, 1.15), tone(c, 1.45)],
    { sides: 11, cap: false, base: false },
  );
  // the inner side
  s.lathe(
    [
      [R * 0.55, 0.18],
      [R * 0.55, 0.05],
    ],
    C.ink,
    { sides: 11, cap: false, base: false },
  );
}

/** a window facing +z, its lower middle at the origin; `lit`: light inside */
export function pane(
  s: Sculpt,
  w: number,
  h: number,
  {
    lit = false,
    frame = C.white as Color,
    glass = GLASS as Color,
    bars = true,
    light = LAMP as Color,
  } = {},
) {
  s.panel(w + 0.16, h + 0.16, frame, { y: -0.08, z: 0.015 });
  if (lit) s.glow(() => s.panel(w, h, light, { z: 0.03 }));
  else {
    s.panel(w, h, glass, { z: 0.03 });
    // a slanted reflection
    s.poly(
      [
        [-w * 0.35, h * 0.35, 0.036],
        [-w * 0.05, h * 0.35, 0.036],
        [w * 0.25, h * 0.9, 0.036],
        [-w * 0.05, h * 0.9, 0.036],
      ],
      tone(glass, 1.45),
    );
  }
  if (bars) s.panel(0.08, h, frame, { z: 0.045 });
}

/** boards nailed across an opening w × h that faces +z */
export function boarded(s: Sculpt, w: number, h: number, rnd: Rnd, n = 3) {
  for (let i = 0; i < n; i++)
    s.put({ y: ((i + 0.5) / n) * h, z: 0.07 + i * 0.012, roll: (rnd() - 0.5) * 0.3 }, () =>
      s.block(w + 0.25, Math.min(0.24, (h / n) * 0.7), 0.05, [C.wood, C.woodLight, C.dirt][i % 3], {
        y: -0.1,
      }),
    );
}

/** one plank from a to b, w wide, with a nail at both ends (they face +z) */
export function plank(s: Sculpt, a: V3, b: V3, w: number, c: Color, nails = true) {
  s.along(a, b, (len) => s.block(w, len, 0.07, c));
  if (!nails) return;
  for (const k of [0.1, 0.9])
    s.put(
      { x: a[0] + (b[0] - a[0]) * k, y: a[1] + (b[1] - a[1]) * k, z: a[2] + (b[2] - a[2]) * k },
      () => s.panel(0.06, 0.06, C.silver, { y: -0.03, z: 0.05 }),
    );
}

/**
 * A wall of single bricks along x, w × h, its middle at the origin. `top(x)`: how high it still is
 * there (a broken wall).
 */
export function bricks(
  s: Sculpt,
  w: number,
  h: number,
  d: number,
  c: Color,
  rnd: Rnd,
  top: (x: number) => number = () => h,
) {
  const [bw, bh] = [0.5, 0.25];
  const rows = Math.round(h / bh);
  for (let j = 0; j < rows; j++) {
    const off = j % 2 ? bw / 2 : 0;
    for (let x0 = -w / 2 - off; x0 < w / 2 - 0.01; x0 += bw) {
      const [a, b] = [Math.max(x0, -w / 2), Math.min(x0 + bw, w / 2)];
      const x = (a + b) / 2;
      if (b - a < 0.05 || (j + 1) * bh > top(x) + 0.06) continue;
      const k = 0.86 + rnd() * 0.26;
      s.block(b - a - 0.035, bh - 0.035, d, tone(c, k), { x, y: j * bh, top: tone(c, k * 1.12) });
      // the mortar behind it
      s.block(b - a, bh, d - 0.07, C.steel, { x, y: j * bh, top: C.stone });
    }
  }
}

/** wire mesh facing both ways, w × h, its lower middle at the origin; `hole`: a cut (x, y, r) */
export function mesh(s: Sculpt, w: number, h: number, c: Color, hole?: [number, number, number]) {
  const gap = 0.56;
  const inside = (x: number, y: number) =>
    !!hole && Math.hypot(x - hole[0], (y - hole[1]) * 0.8) < hole[2];
  const line = (x0: number, y0: number, x1: number, y1: number, dir: number) => {
    const t = 0.028;
    s.sheet(
      [
        [x0 + t, y0 - t * dir, 0],
        [x1 + t, y1 - t * dir, 0],
        [x1 - t, y1 + t * dir, 0],
        [x0 - t, y0 + t * dir, 0],
      ],
      c,
      c,
    );
  };
  for (const dir of [1, -1])
    for (let k = -h + gap / 2; k < w; k += gap) {
      // y rises with x, clipped to the frame; mirrored for the other direction
      const [a, b] = [Math.max(0, k), Math.min(w, k + h)];
      let from = a;
      const step = (b - a) / 12;
      const px = (x: number) => (x - w / 2) * dir;
      for (let i = 0; i < 12; i++) {
        const x = a + (i + 0.5) * step;
        if (inside(px(x), x - k)) {
          if (from < a + i * step - 0.05)
            line(px(from), from - k, px(a + i * step), a + i * step - k, dir);
          from = a + (i + 1) * step;
        }
      }
      if (b - from > 0.05) line(px(from), from - k, px(b), b - k, dir);
    }
}

/** weeds: a few pointed leaves */
export function weeds(s: Sculpt, rnd: Rnd, n = 5, h = 0.35, c: Color = C.leaf) {
  for (let i = 0; i < n; i++)
    s.put({ turn: (i / n) * 6.28 + rnd(), tilt: 0.25 + rnd() * 0.5 }, () => {
      const q = h * (0.6 + rnd() * 0.5);
      s.sheet(
        [
          [-0.05, 0, 0],
          [0.05, 0, 0],
          [0, q, 0],
        ],
        mixColor(c, C.green, rnd() * 0.5),
      );
    });
}

/** a crack: a dark zigzag facing +z */
export function crack(s: Sculpt, h: number, rnd: Rnd, c: Color = C.slate, z = 0.02) {
  let [x, y] = [0, 0];
  for (let i = 0; i < 4; i++) {
    const [nx, ny] = [x + (i % 2 ? -1 : 1) * (0.08 + rnd() * 0.14), y + h / 4];
    const t = 0.045 * (1 - i * 0.16);
    s.poly(
      [
        [x - t, y, z],
        [x + t, y, z],
        [nx + t * 0.8, ny, z],
        [nx - t * 0.8, ny, z],
      ],
      rgb(c),
    );
    [x, y] = [nx, ny];
  }
}

/** a bin bag, tied at the top */
export function bag(s: Sculpt, r: number, c: Color, rnd: Rnd) {
  s.put({ turn: rnd() * 3, scale: [1, 0.9 + rnd() * 0.3, 0.85 + rnd() * 0.2] }, () =>
    s.lathe(
      [
        [r * 0.8, 0],
        [r, r * 0.45],
        [r * 0.72, r * 1.05],
        [r * 0.16, r * 1.4],
        [r * 0.3, r * 1.68],
      ],
      [c, tone(c, 1.15), tone(c, 1.35), tone(c, 1.6)],
      { sides: 7, cap: tone(c, 0.8) },
    ),
  );
}

/** an air conditioner for roofs, w × w, with its fan */
export function aircon(s: Sculpt, w = 1.2, c: Color = C.steel) {
  s.block(w, w * 0.6, w, c, { top: tone(c, 1.15), bevel: 0.05 });
  flat(s, w * 0.6 + 0.02, () => {
    s.disc(w * 0.38, C.coal, { sides: 8 });
    for (const a of [0.4, 0.4 + Math.PI / 2])
      s.roll(a, () => s.panel(w * 0.66, w * 0.12, C.silver, { y: -w * 0.06, z: 0.02 }));
  });
  s.panel(w * 0.7, w * 0.08, C.slate, { y: w * 0.18, z: w / 2 + 0.015 });
  s.panel(w * 0.7, w * 0.08, C.slate, { y: w * 0.34, z: w / 2 + 0.015 });
}

/** a black and yellow (or any two colours) striped bar along x, facing +z and −z */
export function stripes(s: Sculpt, w: number, h: number, d: number, [a, b]: [Color, Color], n = 6) {
  s.block(w, h, d, a);
  const k = w / n;
  const lean = Math.min(h * 0.6, k * 0.5);
  for (const side of [0, Math.PI])
    s.turn(side, () => {
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + i * k;
        s.poly(
          [
            [x, 0.004, d / 2 + 0.012],
            [x + k / 2, 0.004, d / 2 + 0.012],
            [x + k / 2 + lean, h - 0.004, d / 2 + 0.012],
            [x + lean, h - 0.004, d / 2 + 0.012],
          ],
          rgb(b),
        );
      }
    });
  // and on top, for the view from above
  flat(s, h + 0.012, () => {
    for (let i = 0; i < n; i++)
      s.panel(k / 2, d, b, { x: -w / 2 + (i + 0.25) * k + lean, y: -d / 2 });
  });
}

/**
 * Something that rises from `at` by `to`, fades away and starts again (smoke, bubbles, drops): it
 * slides up and is hidden on the way back.
 */
export const riser = (
  at: V3,
  to: V3,
  period: number,
  phase: number,
  build: ModelPart['build'],
): ModelPart => ({
  at,
  motion: [
    { kind: 'slide', to, period, phase },
    { kind: 'blink', period, on: 0.48, phase },
    { kind: 'pulse', amount: 0.35, period, phase },
  ],
  build,
});

/** a tongue of flame that grows and shrinks from its foot */
export const flame = (
  at: V3,
  h: number,
  c: Color,
  period: number,
  only: (variant: number) => boolean = () => true,
): ModelPart => ({
  at,
  motion: [
    { kind: 'pulse', amount: 0.22, period, phase: at[0] },
    { kind: 'sway', angle: 0.16, period: period * 1.7, phase: at[2] },
  ],
  build(s, { variant }) {
    if (!only(variant)) return;
    s.glow(() =>
      s.lathe(
        [
          [h * 0.2, 0],
          [h * 0.3, h * 0.28],
          [h * 0.14, h * 0.68],
          [0, h],
        ],
        [c, tone(c, 1.05), tone(c, 1.12)],
        { sides: 6 },
      ),
    );
  },
});
