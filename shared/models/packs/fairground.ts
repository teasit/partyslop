/**
 * Fairground: a funfair at night – a bumper car, a Ferris wheel, a carousel, the big top, a stall and
 * the ticket booth. Everything carries its own lights. More that fits: `hotdogStand` (city),
 * `popcornMachine` (retro), `lanternGarland` and `bouncyCastle` (seasons), `balloon` (pickups).
 */
import type { Mesh } from '../mesh.ts';
import { model, type ModelPack } from '../model.ts';
import { C } from '../palette.ts';
import { ferrisCabin, ferrisRim } from '../parts/ferris.ts';
import { mixColor, rgb, tone, type Color, type Sculpt, type V3 } from '../sculpt.ts';

const TAU = Math.PI * 2;
const LIGHTS = [C.pink, C.yellow, C.cyan, C.green];
const WARM = 0xffd98a;

/** a finished mesh into a sculpt */
function pour(to: Mesh, from: Mesh) {
  const base = to.count;
  for (const k of ['pos', 'nor', 'col', 'uv'] as const) for (const v of from[k]) to[k].push(v);
  for (const i of from.idx) to.idx.push(base + i);
}

/** light bulbs in a circle, in the colours of the fair */
const bulbs = (s: Sculpt, n: number, r: number, y: number, size = 0.16) =>
  s.glow(() =>
    s.ring(n, r, (i) => s.block(size, size, size, i % 2 ? C.yellow : C.white, { y: y - size / 2 })),
  );

/** a round roof in stripes: a cone from `r` at y0 to the tip at y1, with a hanging edge */
function stripes(
  s: Sculpt,
  n: number,
  r: number,
  y0: number,
  y1: number,
  a: Color,
  b: Color,
  edge: number,
) {
  const p = (i: number, q: number, y: number): V3 => {
    const t = (i / n) * TAU;
    return [Math.sin(t) * q, y, Math.cos(t) * q];
  };
  for (let i = 0; i < n; i++) {
    const c = i % 2 ? a : b;
    // (a little sag: canvas, not tin)
    const m = y0 + (y1 - y0) * 0.42;
    s.poly([p(i, r, y0), p(i + 1, r, y0), p(i + 1, r * 0.5, m), p(i, r * 0.5, m)], rgb(c));
    s.poly([p(i, r * 0.5, m), p(i + 1, r * 0.5, m), [0, y1, 0]], tone(c, 1.06));
    if (edge > 0)
      s.sheet(
        [p(i, r, y0 - edge), p(i + 1, r, y0 - edge), p(i + 1, r, y0), p(i, r, y0)],
        tone(c, 0.86),
      );
  }
}

export const bumperCar = model('bumper-car', {
  tags: ['dodgem', 'vehicle', 'fair', 'autoscooter', 'player'],
  solid: { r: 0.85, h: 1 },
  tint: C.pink,
  build(s, { tint }) {
    const dark = tone(tint, 0.62);
    // the rubber all around, a white line on it
    s.scaled([0.84, 1, 1], () => {
      s.torus(0.78, 0.15, C.coal, { sides: 16, tube: 6, y: 0.24 });
      s.lathe(
        [
          [0.9, 0.2],
          [0.945, 0.24],
          [0.9, 0.28],
        ],
        C.white,
        { sides: 16, cap: false, base: false },
      );
      s.lathe(
        [
          [0.74, 0.08],
          [0.74, 0.36],
          [0.66, 0.46],
        ],
        [dark, tint],
        { sides: 16, cap: C.dark },
      );
    });
    // the nose, round and high, with a stripe down the middle
    s.at(0, 0.36, 0.42, () => {
      s.scaled([1, 0.72, 0.62], () => s.dome(0.52, tint, { sides: 12, rings: 4, base: false }));
      s.block(0.16, 0.035, 0.3, C.white, { y: 0.355, z: -0.05 });
    });
    // the body beside the driver, the back rest, the deck behind
    s.mirror(() => s.block(0.17, 0.24, 0.62, tint, { x: 0.47, y: 0.42, z: 0.02, bevel: 0.05 }));
    s.block(0.92, 0.5, 0.2, tint, { y: 0.42, z: -0.38, bevel: 0.08 });
    s.block(0.66, 0.36, 0.05, C.ink, { y: 0.46, z: -0.265 });
    s.block(0.7, 0.16, 0.2, dark, { y: 0.42, z: -0.56, bevel: 0.05 });
    s.block(0.66, 0.05, 0.42, C.ink, { y: 0.45, z: -0.05 });
    // the wheel
    s.beam([0, 0.55, 0.32], [0, 0.72, 0.2], 0.05, C.steel);
    s.put({ y: 0.73, z: 0.19, tilt: 0.7 }, () =>
      s.torus(0.13, 0.028, C.dark, { sides: 10, tube: 4 }),
    );
    // the pole with its pennant
    s.block(0.05, 1.3, 0.05, C.silver, { x: 0.36, y: 0.5, z: -0.5 });
    s.sheet(
      [
        [0.36, 1.78, -0.5],
        [0.36, 1.48, -0.5],
        [0.36, 1.63, -0.95],
      ],
      tint,
    );
    s.glow(() => {
      s.at(0.36, 1.82, -0.5, () => s.ball(0.06, C.yellow, { sides: 6, rings: 4 }));
      s.mirror(() =>
        s.put({ x: 0.27, y: 0.5, z: 0.72, tilt: -0.25 }, () =>
          s.disc(0.085, 0xfff3c0, { sides: 8 }),
        ),
      );
      s.mirror(() => s.block(0.14, 0.07, 0.03, C.red, { x: 0.24, y: 0.47, z: -0.67 }));
    });
  },
});

/** the Ferris wheel: how big, how many cabins, how fast (rad / s) */
const WHEEL = { r: 7, h: 9.2, seats: 8, speed: 0.22 };

export const ferrisWheel = model('ferris-wheel', {
  tags: ['fair', 'ride', 'landmark', 'big wheel', 'riesenrad', 'night'],
  solid: { w: 5, d: 9, h: 16 },
  // (its axle runs along x: it shows its full face to ±x)
  build(s) {
    const { h } = WHEEL;
    s.block(5, 0.5, 9, C.purple, { top: C.lilac });
    s.glow(() => {
      for (const x of [-1, 1]) s.block(0.06, 0.16, 8.8, C.pink, { x: x * 2.5, y: 0.22 });
      for (const z of [-1, 1]) s.block(4.8, 0.16, 0.06, C.pink, { z: z * 4.5, y: 0.22 });
    });
    for (const x of [-2.1, 2.1]) {
      for (const z of [-3.8, 3.8]) s.beam([x, 0.5, z], [x * 0.95, h, 0], 0.32, C.white);
      s.beam([x, h * 0.5, -1.9], [x, h * 0.5, 1.9], 0.18, C.silver);
    }
    s.at(-2.4, h, 0, () => s.cyl(0.42, 4.8, C.slate, { axis: 'x', sides: 8 }));
  },
  parts: [
    {
      at: [0, WHEEL.h, 0],
      motion: { kind: 'spin', axis: 'x', speed: WHEEL.speed },
      build(s) {
        const { solid, glow } = ferrisRim(WHEEL.r, WHEEL.seats, LIGHTS.map(rgb));
        pour(s, solid);
        pour(s.lit, glow);
      },
    },
    ...Array.from({ length: WHEEL.seats }, (_, i) => ({
      at: [0, WHEEL.h, 0] as V3,
      motion: {
        kind: 'orbit' as const,
        axis: 'x' as const,
        r: WHEEL.r,
        speed: WHEEL.speed,
        phase: i / WHEEL.seats,
      },
      build(s: Sculpt) {
        const { solid, glow } = ferrisCabin(tone(LIGHTS[i % 4], 0.85), rgb(WARM));
        pour(s, solid);
        pour(s.lit, glow);
      },
    })),
  ],
});

/** a wooden horse on its pole, looking to +x */
function horse(s: Sculpt, c: Color, saddle: Color) {
  s.block(0.05, 3, 0.05, C.gold, { y: -1.1 });
  s.block(0.85, 0.34, 0.3, c, { bevel: 0.08 });
  s.beam([0.34, 0.2, 0], [0.58, 0.72, 0], 0.2, c, 0.2);
  s.block(0.36, 0.18, 0.18, c, { x: 0.7, y: 0.66 });
  s.beam([0.26, 0.34, 0], [0.46, 0.84, 0], 0.09, saddle, 0.08);
  s.block(0.3, 0.08, 0.34, saddle, { x: -0.04, y: 0.33 });
  for (const x of [-0.32, 0.32])
    for (const z of [-0.1, 0.1]) s.beam([x, 0.05, z], [x * 1.5, -0.42, z], 0.09, tone(c, 0.9));
  s.beam([-0.42, 0.28, 0], [-0.66, -0.06, 0], 0.09, saddle);
}

export const carousel = model('carousel', {
  tags: ['fair', 'ride', 'merry-go-round', 'horses', 'karussell', 'night'],
  solid: { r: 4, h: 6.5 },
  tint: C.red,
  build(s) {
    s.cyl(4.2, 0.35, C.purple, { sides: 20, cap: C.lilac });
    s.glow(() => s.torus(4.2, 0.07, C.yellow, { sides: 20, tube: 4, y: 0.3 }));
  },
  parts: [
    {
      at: [0, 0.35, 0],
      motion: { kind: 'spin', speed: -0.5 },
      build(s, { tint }) {
        s.cyl(3.9, 0.14, C.woodLight, { sides: 16, cap: C.straw });
        s.cyl(0.95, 3.6, C.white, { sides: 8 });
        s.glow(() => s.ring(8, 0.93, (i) => s.panel(0.42, 2, LIGHTS[i % 4], { y: 0.9 })));
        s.ring(8, 2.9, (i) => {
          s.at(0, 1.15 + (i % 2) * 0.35, 0, () =>
            horse(s, [C.white, C.lilac, C.straw, C.ice][i % 4], LIGHTS[(i + 1) % 4]),
          );
        });
        stripes(s, 16, 4.3, 3.75, 5.6, tint, C.white, 0.45);
        bulbs(s, 16, 4.32, 3.72);
        s.at(0, 5.55, 0, () => s.ball(0.24, C.gold, { sides: 6, rings: 4 }));
      },
    },
  ],
});

export const bigTop = model('big-top', {
  tags: ['fair', 'circus', 'tent', 'zelt', 'zirkus', 'building', 'night'],
  solid: { r: 4.5, h: 7 },
  tint: C.red,
  build(s, { tint }) {
    const n = 16;
    const wall = (i: number, y: number): V3 => {
      const t = (i / n) * TAU;
      return [Math.sin(t) * 4.6, y, Math.cos(t) * 4.6];
    };
    for (let i = 0; i < n; i++)
      s.poly(
        [wall(i, 0), wall(i + 1, 0), wall(i + 1, 2.7), wall(i, 2.7)],
        tone(i % 2 ? tint : C.white, 0.85),
      );
    stripes(s, n, 5, 2.7, 6.4, tint, C.white, 0.5);
    bulbs(s, 24, 5.02, 2.68);
    // the way in: warm light, two curtains
    s.glow(() => s.panel(1.7, 2.1, WARM, { z: 4.56 }));
    s.mirror(() => s.beam([0.95, 0, 4.66], [0.5, 2.2, 4.66], 0.1, C.gold, 0.5));
    s.block(0.09, 1.3, 0.09, C.gold, { y: 6.3 });
    s.sheet(
      [
        [0, 7.6, 0],
        [0, 7, 0],
        [1, 7.3, 0],
      ],
      C.yellow,
    );
  },
});

const STALLS: [Color, string][] = [
  [C.red, 'WIN'],
  [C.blue, 'TOYS'],
  [C.orange, 'FOOD'],
];

export const fairStall = model('fair-stall', {
  tags: ['fair', 'market', 'shop', 'stand', 'prizes', 'bude', 'night'],
  solid: { w: 3.4, d: 2, h: 3 },
  variants: STALLS.length,
  build(s, { variant, pick, range }) {
    const [c, text] = STALLS[variant];
    // counter, back wall and posts
    s.block(3.4, 1, 0.5, tone(c, 0.9), { z: 0.75, top: C.woodLight });
    for (const x of [-1.2, -0.4, 0.4, 1.2])
      s.block(0.4, 0.8, 0.03, C.white, { x, y: 0.1, z: 1.005 });
    s.block(3.4, 2.6, 0.12, C.purple, { z: -0.94 });
    s.mirror(() => {
      s.block(0.12, 2.6, 1.8, tone(C.purple, 0.85), { x: 1.64, z: -0.05 });
      s.block(0.12, 2.6, 0.12, C.white, { x: 1.64, z: 0.94 });
    });
    // what there is to win
    for (const y of [1.1, 1.75]) {
      s.block(3.1, 0.07, 0.4, C.wood, { y, z: -0.68 });
      for (let i = 0; i < 6; i++)
        s.at(-1.25 + i * 0.5, y + 0.07, -0.66, () => {
          const p = pick(LIGHTS);
          s.block(0.26, range(0.22, 0.32), 0.22, p, { bevel: 0.06 });
          s.block(0.17, 0.15, 0.17, tone(p, 1.1), { y: 0.3, bevel: 0.04 });
        });
    }
    // the striped roof: it leans to the front
    const n = 8;
    for (let i = 0; i < n; i++) {
      const [x0, x1] = [-1.85 + (i * 3.7) / n, -1.85 + ((i + 1) * 3.7) / n];
      const q = i % 2 ? c : C.white;
      s.poly(
        [
          [x0, 2.6, 1.5],
          [x1, 2.6, 1.5],
          [x1, 3.15, -1.05],
          [x0, 3.15, -1.05],
        ],
        rgb(q),
      );
      s.sheet(
        [
          [x0, 2.3, 1.5],
          [x1, 2.3, 1.5],
          [x1, 2.6, 1.5],
          [x0, 2.6, 1.5],
        ],
        tone(q, 0.85),
      );
    }
    s.glow(() => {
      for (let i = 0; i < 7; i++)
        s.block(0.13, 0.13, 0.13, i % 2 ? C.yellow : WARM, {
          x: -1.65 + i * 0.55,
          y: 2.15,
          z: 1.45,
        });
      s.at(0, 3.3, -0.9, () => s.label(text, 0.12, C.yellow, { d: 0.08 }));
    });
  },
});

export const ticketBooth = model('ticket-booth', {
  tags: ['fair', 'cashier', 'tickets', 'kasse', 'building', 'night'],
  solid: { r: 0.9, h: 3 },
  tint: C.violet,
  build(s, { tint }) {
    s.cyl(1.05, 0.15, C.purple, { sides: 8 });
    s.cyl(0.95, 1, tint, { sides: 8 });
    s.at(0, 1, 0, () => s.cyl(1.05, 0.08, C.woodLight, { sides: 8 }));
    s.glow(() =>
      s.at(0, 1.08, 0, () => s.cyl(0.8, 0.95, WARM, { sides: 8, cap: false, base: false })),
    );
    s.ring(8, 0.93, () => s.block(0.09, 0.95, 0.09, C.white, { y: 1.08 }), Math.PI / 8);
    stripes(s, 8, 1.35, 2.05, 3, mixColor(tint, C.yellow, 0.1), C.white, 0.24);
    bulbs(s, 8, 1.3, 2.02, 0.12);
    s.at(0, 3, 0, () => s.ball(0.12, C.gold, { sides: 6, rings: 4 }));
  },
});

export const PACK: ModelPack = {
  id: 'fairground',
  title: 'Jahrmarkt',
  about: 'A funfair at night: for races, bumper cars, mini games around a fair.',
  models: [bumperCar, ferrisWheel, carousel, bigTop, fairStall, ticketBooth],
  scenes: [
    {
      id: 'fair',
      title: 'Jahrmarkt bei Nacht',
      size: 15,
      ground: 0x2c2450,
      sky: 0x171a4a,
      night: true,
      view: { yaw: 0.35, pitch: 0.4, dist: 40 },
      items: [
        { model: ferrisWheel, x: 0, z: -9, turn: Math.PI / 2 },
        { model: carousel, x: -8.5, z: -1 },
        { model: bigTop, x: 9, z: -2.5, tint: C.blue },
        { model: fairStall, x: -5, z: 7.5, turn: 0.4 },
        { model: fairStall, x: 9.5, z: 6.5, turn: -0.5, variant: 1 },
        { model: fairStall, x: -11.5, z: 6, turn: 0.7, variant: 2 },
        { model: ticketBooth, x: 0.5, z: 0 },
        { model: bumperCar, x: 0.5, z: 7, turn: 0.5 },
        { model: bumperCar, x: 3.4, z: 8.5, turn: -0.9, tint: C.cyan },
        { model: bumperCar, x: 4.5, z: 5, turn: 2.6, tint: C.yellow },
      ],
    },
  ],
};
