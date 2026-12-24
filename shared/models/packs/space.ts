/**
 * Space: a retro future as in old comics – round rockets, glass domes, ray guns – with a moon base
 * that fits together on a grid, an alien garden, and planets for the sky.
 *
 * - **The base** stands on a grid of 4 m: `habitat-module`, `hab-tunnel`, `airlock` have their ports
 *   in the middle of the sides of a 4 × 4 m field; `moon-dome` fills 8 × 8 m (2 × 2 fields).
 * - **Moon or Mars**: rocks and craters take the colour of the ground as their `tint`.
 * - **The sky**: `planet`, `small-sun`, `asteroid`, `space-star`, `black-hole` have their middle at
 *   the origin; scale them as you like.
 * - Ships (`star-fighter`, `cargo-ship`) stand on the ground as variant 0 and fly as variant 1.
 */
import { model, type ModelPack } from '../model.ts';
import { C } from '../palette.ts';
import { mixColor, tone, type Color, type Sculpt, type V2, type V3 } from '../sculpt.ts';
import {
  directions,
  dish,
  dot,
  fins,
  flame,
  gem,
  glassDome,
  globe,
  hazard,
  helmet,
  hose,
  landingLegs,
  porthole,
  rayGunShape,
  slab,
  spaceman,
  star,
  washer,
  wheel,
} from '../parts/space-shapes.ts';

const TAU = Math.PI * 2;
const HULL = C.white;
const FOIL = 0xe0a83a;

// ── Things that fly ──────────────────────────────────────────────────────────────────────────────

export const spaceRocket = model('space-rocket', {
  tags: ['rocket', 'spaceship', 'landmark', 'retro', 'start', 'goal', 'vehicle'],
  solid: { r: 1.3, h: 7 },
  tint: C.red,
  variants: 2,
  build(s, { tint, variant }) {
    // variant 1 takes off: it stands on its fire
    const y = variant ? 1.7 : 0;
    s.at(0, y, 0, () => {
      s.lathe(
        [
          [0.62, 0.75],
          [0.98, 1.5],
          [1.12, 2.5],
          [1.08, 3.4],
          [0.9, 4.4],
          [0.68, 5.1],
          [0.3, 6.1],
          [0, 6.7],
        ],
        [tone(tint, 0.9), HULL, HULL, HULL, HULL, tint, tone(tint, 1.12)],
        { sides: 12 },
      );
      for (const [r, h] of [
        [1.0, 1.44],
        [0.71, 5.0],
      ])
        s.lathe(
          [
            [r + 0.02, h],
            [r + 0.05, h + 0.1],
            [r, h + 0.2],
          ],
          C.yellow,
          { sides: 12, cap: false, base: false },
        );
      s.at(0, 0.42, 0, () =>
        s.cyl(0.52, 0.36, C.coal, { top: 0.36, sides: 10, cap: C.coal, base: C.ink }),
      );
      s.at(0, 6.6, 0, () => {
        s.cyl(0.05, 0.5, C.steel, { sides: 5 });
        s.glow(() => s.at(0, 0.55, 0, () => s.ball(0.12, C.yellow, { sides: 6, rings: 4 })));
      });
      fins(
        s,
        4,
        [
          [0.7, 1.0],
          [1.55, 0.0],
          [1.95, 0.0],
          [1.95, 0.9],
          [1.5, 1.9],
          [1.0, 2.7],
        ],
        0.2,
        tint,
        TAU / 8,
      );
      s.at(0, 3.75, 0.82, () => porthole(s, 0.42, { d: 0.2, frame: C.gold, pane: C.cyan }));
      s.at(0, 2.75, 0.92, () => porthole(s, 0.26, { d: 0.2, frame: C.gold, pane: C.cyan }));
      // the hatch
      s.at(0, 1.62, 0.9, () => {
        s.block(0.62, 0.72, 0.2, C.steel, { top: C.silver });
        s.block(0.46, 0.58, 0.05, tone(C.slate, 0.9), { y: 0.07, z: 0.11 });
      });
    });
    if (!variant) return;
    s.at(0, y + 0.42, 0, () => flame(s, 0.62, 2.05));
    s.at(0, y + 0.44, 0, () => flame(s, 0.4, 1.3, C.white, C.yellow));
    s.ring(
      9,
      0.95,
      (i) =>
        s.scaled([1, 0.8, 1], () =>
          s.ball(0.42 + (i % 3) * 0.1, i % 2 ? C.silver : HULL, { sides: 7, rings: 5, y: 0.3 }),
        ),
      0.2,
    );
  },
});

export const launchTower = model('launch-tower', {
  tags: ['tower', 'rocket', 'landmark', 'launch', 'climb', 'platform'],
  solid: { w: 1.8, d: 1.8, h: 8 },
  build(s) {
    s.block(2.4, 0.3, 2.4, C.concrete, { top: tone(C.concrete, 1.1), bevel: 0.08 });
    const [w, h] = [0.75, 1.9];
    for (let f = 0; f < 4; f++) {
      const y = 0.3 + f * h;
      const c = f % 2 ? HULL : C.red;
      for (const x of [-w, w]) for (const z of [-w, w]) s.block(0.16, h, 0.16, c, { x, z, y });
      s.ring(4, 0, () => {
        s.beam([-w, y + 0.1, w], [w, y + h - 0.1, w], 0.08, tone(c, 0.9));
        s.block(w * 2, 0.12, 0.12, tone(c, 0.92), { y: y + h - 0.12, z: w });
      });
      if (f === 1 || f === 2) s.block(1.4, 0.06, 1.4, C.slate, { y: y + h - 0.02, top: C.steel });
    }
    // the platform on top with its rail, the crane, and two arms for the rocket
    s.at(0, 7.9, 0, () => {
      s.block(2, 0.14, 2, C.slate, { top: C.steel });
      s.ring(4, 0.94, () => {
        s.block(1.94, 0.07, 0.07, C.yellow, { y: 0.52 });
        s.block(0.08, 0.5, 0.08, C.yellow, { x: 0.94, y: 0.1 });
      });
      s.block(0.24, 1.2, 0.24, C.red, { y: 0.14, x: -0.5 });
      s.beam([-1.4, 1.35, 0], [2.4, 1.35, 0], 0.18, C.red);
      s.block(0.5, 0.42, 0.4, C.slate, { x: -1.3, y: 1.0 });
      s.beam([2.2, 0.55, 0], [2.2, 1.3, 0], 0.05, C.coal);
      s.block(0.2, 0.18, 0.12, C.yellow, { x: 2.2, y: 0.4 });
    });
    for (const [y, len] of [
      [3.6, 1.5],
      [5.5, 1.7],
    ]) {
      s.beam([w, y, 0.3], [w + len, y, 0.3], 0.1, C.yellow);
      s.beam([w, y, -0.3], [w + len, y, -0.3], 0.1, C.yellow);
      s.block(len, 0.05, 0.6, C.slate, { x: w + len / 2, y: y - 0.02, top: C.steel });
      s.block(0.22, 0.44, 0.9, C.coal, { x: w + len, y: y - 0.22, top: C.slate });
    }
    // the control cabin at its foot
    s.block(0.9, 1.1, 0.5, C.steel, { y: 0.3, z: 0.98, top: C.silver, bevel: 0.06 });
    s.glow(() => s.panel(0.6, 0.36, C.cyan, { y: 0.85, z: 1.245 }));
  },
  parts: [0, 1].map((i) => ({
    at: [i ? -0.5 : 0.94, i ? 9.4 : 8.6, i ? 0 : 0.94] as V3,
    motion: { kind: 'blink', period: 1.6, on: 0.5, phase: i * 0.5 },
    build(s) {
      s.glow(() => s.ball(0.15, C.red, { sides: 7, rings: 5 }));
    },
  })),
});

export const moonLander = model('moon-lander', {
  tags: ['spaceship', 'lander', 'landmark', 'moon', 'retro', 'vehicle', 'start'],
  solid: { r: 1.7, h: 3.8 },
  build(s) {
    landingLegs(s, 4, 1.05, 1.35, 2.05, C.steel, TAU / 8);
    // the lower stage in gold foil
    s.at(0, 0.75, 0, () => {
      s.lathe(
        [
          [1.02, 0],
          [1.25, 0.18],
          [1.25, 0.85],
          [1.05, 1.0],
        ],
        [tone(FOIL, 0.8), FOIL, C.yellow],
        { sides: 8, cap: C.slate },
      );
      s.ring(8, 1.16, (i) =>
        i % 2 ? undefined : s.block(0.6, 0.42, 0.04, tone(FOIL, 1.2), { y: 0.3 }),
      );
    });
    s.at(0, 0.3, 0, () => s.cyl(0.55, 0.5, C.coal, { top: 0.28, sides: 10, base: C.ink }));
    // the cabin: corners cut off, two sad windows, a hatch
    s.at(0, 1.78, 0, () => {
      s.lathe(
        [
          [0.7, 0],
          [0.98, 0.3],
          [0.98, 0.95],
          [0.62, 1.4],
        ],
        [C.steel, HULL, C.silver],
        { sides: 8, cap: C.steel },
      );
      s.mirror(() =>
        s.at(0.33, 0.62, 0.92, () => {
          s.block(0.5, 0.44, 0.1, C.coal);
          s.glow(() =>
            s.poly(
              [
                [-0.18, 0.06, 0.062],
                [0.2, 0.1, 0.062],
                [0.2, 0.32, 0.062],
                [-0.18, 0.38, 0.062],
              ],
              tone(C.yellow, 1),
            ),
          );
        }),
      );
      s.at(0, 0.12, 0.9, () => s.block(0.56, 0.4, 0.14, C.slate, { top: C.steel }));
      s.mirror(() => {
        s.at(0.98, 0.62, 0, () => {
          s.ball(0.24, tone(FOIL, 1.1), { sides: 7, rings: 5 });
          s.block(0.12, 0.12, 0.5, C.slate, { x: 0.22, y: -0.06 });
        });
      });
      s.put({ x: 0.34, y: 1.36, z: -0.1 }, () => {
        s.cyl(0.05, 0.42, C.slate, { sides: 5 });
        s.put({ y: 0.42, tilt: 0.7, turn: 0.5 }, () => dish(s, 0.4, HULL, { sides: 10 }));
      });
      s.at(-0.35, 1.36, 0.1, () => {
        s.cyl(0.03, 0.7, C.steel, { sides: 5 });
        s.glow(() => s.at(0, 0.74, 0, () => s.ball(0.08, C.red, { sides: 6, rings: 4 })));
      });
    });
    // the ladder and a little porch
    s.block(0.7, 0.08, 0.5, C.steel, { y: 1.7, z: 1.2, top: C.silver });
    s.mirror(() => s.beam([0.24, 0.08, 1.95], [0.24, 1.72, 1.42], 0.07, C.steel));
    for (let i = 0; i < 5; i++) {
      const k = 0.14 + i * 0.18;
      s.block(0.44, 0.06, 0.08, C.silver, { y: 0.08 + 1.64 * k, z: 1.95 - 0.53 * k });
    }
  },
});

export const escapePod = model('escape-pod', {
  tags: ['spaceship', 'capsule', 'start', 'loot', 'crash'],
  solid: { r: 1, h: 2 },
  tint: C.orange,
  variants: 2,
  build(s, { tint, variant, rnd }) {
    const pod = () => {
      s.lathe(
        [
          [0.55, 0.1],
          [1.02, 0.3],
          [1.08, 0.5],
          [0.95, 0.95],
          [0.7, 1.6],
          [0.42, 1.95],
          [0.3, 2.0],
        ],
        [C.coal, C.slate, tint, HULL, HULL, tint],
        { sides: 12, cap: C.steel },
      );
      s.at(0, 2, 0, () => s.cyl(0.2, 0.14, C.slate, { sides: 8 }));
      s.at(0, 1.18, 0.7, () => s.tilt(-0.36, () => porthole(s, 0.34, { d: 0.18, pane: C.cyan })));
      s.ring(3, 0.93, () => s.block(0.3, 0.16, 0.16, C.slate, { y: 0.62 }), Math.PI);
      // rungs up the back
      s.turn(Math.PI, () => {
        for (let i = 0; i < 4; i++)
          s.block(0.42, 0.07, 0.12, C.slate, { y: 0.92 + i * 0.22, z: 0.93 - i * 0.075 });
      });
    };
    if (!variant) {
      s.at(0, 0.18, 0, pod);
      s.ring(
        4,
        0.85,
        () => s.block(0.26, 0.4, 0.3, C.coal, { bevel: 0.05, top: C.slate }),
        TAU / 8,
      );
      return;
    }
    // crashed: dug into the ground, a furrow of dirt, the hatch in the dust
    s.put({ y: 0.82, z: -0.2, tilt: 0.75, roll: 0.22 }, () => s.at(0, -0.5, 0, pod));
    s.ring(
      8,
      1.15,
      () => {
        s.scaled([1.4, 0.7, 1], () => s.rock(0.42 + rnd() * 0.2, C.moon, rnd, { sides: 6 }));
      },
      0.3,
    );
    s.put({ x: 1.7, z: 1.1, y: 0.05, tilt: -1.2, turn: 0.6 }, () =>
      porthole(s, 0.36, { d: 0.12, pane: C.slate }),
    );
  },
});

export const ufo = model('ufo', {
  tags: ['ufo', 'saucer', 'alien', 'spaceship', 'landmark', 'retro', 'enemy', 'flying'],
  free: true,
  tint: C.violet,
  variants: 2,
  build(s, { variant }) {
    if (!variant) return;
    // the tractor beam: the far side of a cone of light, rings that seem to rise
    s.glow(() => {
      s.lathe(
        [
          [0.5, 1.75],
          [1.25, 0.02],
        ],
        0x2a7f8f,
        { sides: 14, cap: false, base: false },
      );
      washer(s, 0.02, 1.2, 0x3aa7a8, { y: 0.02, sides: 14 });
      for (const [r, y] of [
        [1.22, 0.05],
        [1.02, 0.5],
        [0.84, 0.92],
        [0.7, 1.28],
      ])
        s.torus(r, 0.03, C.teal, { sides: 14, tube: 4, y });
    });
  },
  parts: [
    {
      at: [0, 1.7, 0],
      motion: { kind: 'bob', height: 0.12, period: 2.6 },
      build(s, { tint }) {
        s.lathe(
          [
            [0.45, 0],
            [0.75, 0.08],
            [2.0, 0.5],
            [2.12, 0.62],
            [2.0, 0.74],
            [1.0, 1.02],
          ],
          [C.dark, tint, C.steel, C.silver, tone(C.silver, 1.05)],
          { sides: 16, cap: C.slate },
        );
        s.glow(() => {
          s.at(0, -0.03, 0, () => s.cyl(0.4, 0.05, C.teal, { sides: 12, base: C.teal }));
          s.poly(
            Array.from({ length: 12 }, (_, i) => [
              Math.cos((i / 12) * TAU) * 0.38,
              -0.045,
              Math.sin((i / 12) * TAU) * 0.38,
            ]),
            [0.75, 1, 0.98],
          );
        });
        s.at(0, 1.0, 0, () => {
          s.torus(0.98, 0.09, tint, { sides: 16, tube: 5, y: 0.03 });
          // the pilot
          s.at(0, 0.02, 0.05, () => alienHead(s, C.green, 0.42));
          glassDome(s, 0.92, {
            squash: 0.95,
            rib: C.silver,
            wide: 0.07,
            every: 3,
            glass: 0x4d5fc0,
          });
        });
      },
    },
    {
      at: [0, 1.7, 0],
      motion: [
        { kind: 'bob', height: 0.12, period: 2.6 },
        { kind: 'spin', speed: 1.1 },
      ],
      build(s) {
        s.glow(() =>
          s.ring(12, 2.1, (i) =>
            s.at(0, 0.62, 0, () =>
              s.ball(0.14, [C.yellow, C.pink, C.cyan][i % 3], { sides: 6, rings: 4 }),
            ),
          ),
        );
      },
    },
  ],
});

export const starFighter = model('star-fighter', {
  tags: ['spaceship', 'fighter', 'vehicle', 'team', 'shooter', 'flying'],
  solid: { w: 3, d: 4, h: 1.3 },
  tint: C.cyan,
  variants: 2,
  build(s, { tint, variant }) {
    const y = variant ? 0.4 : 0.75;
    s.at(0, y, 0, () => {
      // the body runs along z, a little flat
      s.scaled([1, 0.78, 1], () =>
        s.put({ tilt: Math.PI / 2 }, () =>
          s.lathe(
            [
              [0.42, -1.6],
              [0.56, -1.3],
              [0.58, -0.2],
              [0.42, 0.9],
              [0.2, 2.0],
              [0.06, 2.5],
            ],
            [C.slate, HULL, HULL, HULL, tint],
            { sides: 10, base: C.coal },
          ),
        ),
      );
      // wings: swept back, coloured tips with cannons
      s.mirror(() => {
        s.at(0, -0.06, 0, () => {
          slab(
            s,
            [
              [0.35, 0.75],
              [1.5, -0.55],
              [1.5, -1.45],
              [0.35, -1.2],
            ],
            0.13,
            HULL,
          );
          slab(
            s,
            [
              [1.5, -0.45],
              [2.0, -1.0],
              [2.0, -1.65],
              [1.5, -1.5],
            ],
            0.17,
            tint,
          );
          s.at(0.95, 0.07, -0.55, () => s.block(0.3, 0.02, 0.9, tone(tint, 0.95)));
        });
        s.at(1.62, 0, -0.7, () => {
          s.cyl(0.1, 0.9, C.slate, { axis: 'z', sides: 7 });
          s.at(0, 0, 0.9, () => s.cyl(0.055, 0.5, C.steel, { axis: 'z', sides: 6 }));
          s.glow(() => s.at(0, 0, 1.41, () => s.ball(0.075, C.pink, { sides: 6, rings: 4 })));
        });
        // the engines beside the body
        s.at(0.52, 0.14, -1.75, () => {
          s.cyl(0.27, 1.5, tone(C.steel, 1.05), { axis: 'z', sides: 9, top: 0.18, base: C.ink });
          s.at(0, 0, 0.95, () => s.cyl(0.255, 0.16, tint, { axis: 'z', sides: 9 }));
          s.glow(() =>
            s.put({ turn: Math.PI }, () =>
              s.disc(0.19, variant ? C.yellow : C.orange, { z: 0.012 }),
            ),
          );
          if (variant) s.tilt(Math.PI / 2, () => flame(s, 0.2, 1.15, C.white, C.cyan));
        });
        s.put({ x: 0.42, y: 0.3, z: -1.2, roll: -0.3, turn: 0 }, () =>
          s.turn(-Math.PI / 2, () =>
            s.extrude(
              [
                [-0.55, 0.75],
                [-0.62, 0],
                [0.45, 0],
                [-0.2, 0.75],
              ].map(([x, h]) => [x, h]) as V2[],
              0.09,
              tint,
            ),
          ),
        );
      });
      // the cockpit
      s.at(0, 0.3, 0.35, () => {
        s.scaled([0.62, 0.62, 1.35], () => s.dome(0.55, C.navy, { sides: 10, rings: 3 }));
        s.glow(() =>
          s.poly(
            [
              [-0.12, 0.27, 0.42],
              [0.05, 0.24, 0.5],
              [0.04, 0.33, 0.28],
              [-0.1, 0.34, 0.24],
            ],
            tone(C.cyan, 1),
          ),
        );
        s.at(0, -0.02, 0, () =>
          s.scaled([0.66, 0.4, 1.4], () => s.torus(0.55, 0.07, C.slate, { sides: 10, tube: 4 })),
        );
      });
    });
    if (variant) return;
    // three skids
    for (const [x, z] of [
      [0, 1.1],
      [-0.75, -0.8],
      [0.75, -0.8],
    ]) {
      s.block(0.09, y - 0.2, 0.12, C.slate, { x, z });
      s.block(0.22, 0.09, 0.5, C.coal, { x, z, top: C.slate });
    }
  },
});

export const cargoShip = model('cargo-ship', {
  tags: ['spaceship', 'freighter', 'landmark', 'vehicle', 'transport', 'flying'],
  solid: { w: 3.4, d: 7, h: 3.2 },
  tint: C.orange,
  variants: 2,
  build(s, { tint, variant }) {
    const y = variant ? 0.2 : 0.75;
    s.at(0, y, 0, () => {
      // the spine, the bridge in front, engines at the back, boxes between
      s.block(1.5, 0.6, 5, C.slate, { z: -0.4, top: C.steel, bevel: 0.08 });
      s.at(0, -0.05, 2.45, () => {
        s.block(2.4, 1.15, 1.7, HULL, { bevel: 0.25, top: C.silver });
        s.at(0, 0.02, 1.15, () => s.wedge(1.9, 0.75, 0.62, tint, tone(tint, 1.1)));
        s.at(0, 1.1, -0.2, () => {
          s.block(1.7, 0.66, 1.05, HULL, { bevel: 0.2, top: tint });
          s.glow(() => {
            for (const x of [-0.5, 0, 0.5]) s.panel(0.4, 0.26, C.cyan, { x, y: 0.14, z: 0.54 });
          });
          s.mirror(() =>
            s.at(0.855, 0.14, 0.1, () =>
              s.turn(Math.PI / 2, () => s.glow(() => s.panel(0.6, 0.26, C.cyan))),
            ),
          );
          s.at(0.5, 0.64, -0.2, () => s.cyl(0.035, 0.6, C.steel, { sides: 5 }));
          s.at(-0.45, 0.64, -0.2, () => s.tilt(-0.5, () => dish(s, 0.32, HULL, { sides: 8 })));
        });
        s.mirror(() => s.block(0.06, 0.24, 1.2, tint, { x: 1.215, y: 0.36 }));
      });
      const boxes: [number, number, Color][] = [
        [-0.78, 0.7, tint],
        [0.78, 0.7, C.lilac],
        [-0.78, -1.05, C.teal],
        [0.78, -1.05, tint],
      ];
      for (const [x, z, c] of boxes)
        s.at(x, 0.3, z, () => {
          s.block(1.48, 1.3, 1.62, c, { bevel: 0.1, top: tone(c, 1.12) });
          for (const q of [-0.5, 0, 0.5])
            s.block(1.52, 1.0, 0.14, tone(c, 0.82), { y: 0.14, z: q });
        });
      s.block(0.14, 0.12, 3.6, C.yellow, { y: 1.6, z: -0.2 });
      s.at(0, 0, -3.1, () => {
        s.block(2.7, 1.3, 1.2, C.steel, { bevel: 0.2, top: C.silver, z: 0.45 });
        s.mirror(() =>
          s.at(0.72, 0.62, 0, () => {
            s.put({ turn: Math.PI }, () => {
              s.at(0, 0, 0, () =>
                s.cyl(0.42, 0.62, C.coal, { axis: 'z', top: 0.56, sides: 10, cap: C.ink }),
              );
              s.glow(() => s.disc(0.42, C.orange, { z: 0.635 }));
              s.glow(() => s.disc(0.24, C.yellow, { z: 0.65 }));
            });
            if (variant)
              s.at(0, 0, -0.6, () =>
                s.tilt(Math.PI / 2, () => flame(s, 0.42, 1.6, C.white, C.orange)),
              );
          }),
        );
        s.at(0, 1.28, 0.5, () =>
          s.turn(-Math.PI / 2, () =>
            s.extrude(
              [
                [-0.62, 0.95],
                [-0.5, 0],
                [0.5, 0],
                [-0.15, 0.95],
              ],
              0.16,
              tint,
            ),
          ),
        );
      });
    });
    if (variant) return;
    s.mirror(() => {
      for (const z of [2.3, -2.6]) {
        s.beam([1.0, 0.1, z], [0.8, y + 0.1, z], 0.16, C.slate);
        s.block(0.45, 0.12, 0.6, C.coal, { x: 1.02, z, top: C.slate });
      }
    });
  },
});

export const satellite = model('satellite', {
  tags: ['satellite', 'orbit', 'flying', 'sky', 'target'],
  free: true,
  build() {},
  parts: [
    {
      at: [0, 0, 0],
      motion: [
        { kind: 'spin', speed: 0.25 },
        { kind: 'bob', height: 0.1, period: 5 },
      ],
      build(s) {
        s.block(0.7, 0.9, 0.7, FOIL, { y: -0.45, top: C.yellow, bevel: 0.08 });
        for (const y of [-0.3, 0.12]) s.block(0.74, 0.1, 0.74, C.slate, { y });
        s.mirror(() => {
          s.beam([0.3, 0, 0], [0.75, 0, 0], 0.09, C.steel);
          for (const x of [0.75, 1.5])
            s.put({ x: x + 0.34, tilt: -0.35 }, () => {
              s.block(0.7, 0.96, 0.06, C.silver, { y: -0.48 });
              for (const cx of [-0.16, 0.16])
                for (const cy of [-0.43, -0.13, 0.17])
                  for (const side of [0, Math.PI])
                    s.turn(side, () =>
                      s.panel(0.28, 0.26, cy > 0 ? 0x3a62d8 : C.navy, { x: cx, y: cy, z: 0.042 }),
                    );
            });
        });
        s.put({ y: 0.46, tilt: 0.55 }, () => {
          s.cyl(0.07, 0.2, C.slate, { sides: 6 });
          s.at(0, 0.18, 0, () => dish(s, 0.52, HULL));
        });
        s.beam([0, -0.45, 0], [0, -0.95, 0], 0.05, C.steel);
        s.glow(() => s.at(0, -0.98, 0, () => s.ball(0.1, C.red, { sides: 6, rings: 4 })));
      },
    },
  ],
});

export const spaceStation = model('space-station', {
  tags: ['station', 'orbit', 'landmark', 'sky', 'flying', 'retro'],
  free: true,
  tint: C.orange,
  build(s, { tint }) {
    // the hub: docks above and below, solar wings on a mast
    s.lathe(
      [
        [0.3, -1.5],
        [0.5, -1.3],
        [0.5, -0.7],
        [0.8, -0.45],
        [0.8, 0.45],
        [0.5, 0.7],
        [0.5, 1.1],
        [0.24, 1.35],
      ],
      [C.slate, C.steel, tint, HULL, HULL, C.silver, C.steel],
      { sides: 10, cap: C.coal },
    );
    s.at(0, 1.35, 0, () => {
      s.cyl(0.06, 0.5, C.slate, { sides: 6 });
      s.put({ y: 0.46, tilt: 0.5 }, () => dish(s, 0.5, HULL));
    });
    s.beam([-1.0, -1.1, 0], [1.0, -1.1, 0], 0.14, C.slate);
    s.mirror(() =>
      s.put({ x: 1.7, y: -1.1, tilt: -0.9 }, () => {
        s.block(1.5, 1.5, 0.08, C.silver, { y: -0.75 });
        for (const cx of [-0.48, 0, 0.48])
          for (const cy of [-0.7, 0.03])
            for (const side of [0, Math.PI])
              s.turn(side, () =>
                s.panel(0.42, 0.66, cy > 0 ? 0x3a62d8 : C.navy, { x: cx, y: cy, z: 0.055 }),
              );
      }),
    );
  },
  parts: [
    {
      motion: { kind: 'spin', speed: 0.3 },
      build(s, { tint }) {
        s.torus(2.6, 0.42, HULL, { sides: 20, tube: 8, y: 0 });
        s.ring(4, 0, () =>
          s.at(0, 0, 0.7, () => s.cyl(0.18, 1.6, C.steel, { axis: 'z', sides: 6 })),
        );
        // coloured sleeves, lit windows outside
        s.ring(4, 2.6, () =>
          s.block(0.7, 0.92, 0.92, tint, { y: -0.46, bevel: 0.16, top: tone(tint, 1.1) }),
        );
        s.glow(() =>
          s.ring(
            20,
            2.6,
            (i) => (i % 5 ? s.panel(0.42, 0.17, C.yellow, { y: -0.085, z: 0.415 }) : undefined),
            0,
          ),
        );
      },
    },
    {
      at: [0, -1.6, 0],
      motion: { kind: 'blink', period: 1.4 },
      build: (s) => s.glow(() => s.ball(0.14, C.red, { sides: 6, rings: 4 })),
    },
  ],
});

// ── The moon base ────────────────────────────────────────────────────────────────────────────────

/** A port of the base at the edge of a field (+z): a thick collar, a hatch with a wheel in it. */
function dock(s: Sculpt, z = 1.62, d = 0.38) {
  const e = d - 0.04;
  s.at(0, 1.05, z, () => {
    s.cyl(1.12, e, C.steel, { axis: 'z', sides: 12, cap: C.slate, base: false });
    s.at(0, 0, d * 0.28, () => s.cyl(1.17, d * 0.4, C.orange, { axis: 'z', sides: 12 }));
    s.disc(0.86, C.coal, { z: e + 0.012, sides: 12 });
    s.at(0, 0, e + 0.012, () => {
      s.disc(0.72, tone(C.slate, 1.15), { z: 0.01, sides: 12 });
      for (const a of [0, Math.PI / 2])
        s.roll(a, () => s.panel(0.09, 0.62, C.orange, { y: -0.31, z: 0.018 }));
      s.disc(0.13, C.yellow, { z: 0.026, sides: 8 });
    });
  });
}
/** a sliding door in a port, facing +z */
function door(s: Sculpt, z: number, lamp: Color = C.green) {
  s.at(0, 0.14, z, () => {
    s.block(1.3, 1.8, 0.06, C.coal);
    s.mirror(() => s.block(0.54, 1.62, 0.08, C.slate, { x: 0.29, y: 0.06, top: C.steel }));
    s.at(0, 0.5, 0.048, () => hazard(s, 1.12, 0.22, 6));
    s.glow(() => s.panel(0.5, 0.12, lamp, { y: 1.71, z: 0.05 }));
  });
}
/** A tube of the base from z0 to z1, half sunk into the ground. */
function tube(s: Sculpt, z0: number, z1: number, r = 0.98) {
  s.at(0, 1.05, z0, () =>
    s.cyl(r, z1 - z0, HULL, { axis: 'z', sides: 12, cap: C.slate, base: C.slate }),
  );
}

export const habitatModule = model('habitat-module', {
  tags: ['base', 'building', 'house', 'moon', 'modular', 'cover', 'grid'],
  solid: { w: 3.6, d: 3.6, h: 3 },
  tint: C.orange,
  variants: 3,
  build(s, { tint, variant }) {
    s.lathe(
      [
        [1.78, 0],
        [1.78, 0.3],
        [1.7, 0.36],
        [1.7, 1.8],
        [1.5, 2.3],
        [1.0, 2.62],
      ],
      [C.slate, C.steel, HULL, HULL, C.silver],
      { sides: 12, cap: C.steel },
    );
    s.lathe(
      [
        [1.71, 1.52],
        [1.74, 1.56],
        [1.74, 1.72],
        [1.71, 1.76],
      ],
      tint,
      { sides: 12, cap: false, base: false },
    );
    s.ring(4, 0, () => dock(s, 1.52, 0.47));
    // the front port leads out; windows sit between the ports
    door(s, 2.0);
    s.ring(4, 1.58, () => s.at(0, 1.08, 0, () => porthole(s, 0.3, { d: 0.14 })), TAU / 8);
    s.at(0, 2.62, 0, () => {
      if (variant === 0) {
        s.cyl(0.6, 0.18, tint, { sides: 10, top: 0.5 });
        s.at(0.0, 0.18, 0, () => s.cyl(0.3, 0.12, C.slate, { sides: 8 }));
      } else if (variant === 1) {
        // a lookout
        s.cyl(0.95, 0.16, C.steel, { sides: 12 });
        s.glow(() => s.at(0, 0.16, 0, () => s.cyl(0.78, 0.42, C.cyan, { sides: 12, top: 0.72 })));
        s.ring(6, 0.77, () => s.beam([0, 0.14, 0], [0, 0.6, -0.05], 0.09, C.slate));
        s.at(0, 0.56, 0, () => s.cyl(0.9, 0.16, tint, { sides: 12, top: 0.6 }));
      } else {
        // solar cells and a mast
        s.block(1.0, 0.1, 1.0, C.slate, { top: C.steel });
        s.put({ y: 0.32, tilt: 0.5 }, () => {
          s.block(1.5, 0.07, 1.1, C.silver);
          for (const x of [-0.48, 0, 0.48])
            for (const z of [-0.26, 0.26])
              s.block(0.42, 0.02, 0.46, C.navy, { x, z, y: 0.075, top: z < 0 ? 0x3a62d8 : C.navy });
        });
        s.beam([0, 0, -0.1], [0, 0.4, -0.1], 0.14, C.slate);
      }
    });
  },
});

export const habTunnel = model('hab-tunnel', {
  tags: ['base', 'tunnel', 'corridor', 'moon', 'modular', 'grid', 'cover'],
  solid: { w: 2, d: 4, h: 2 },
  variants: 4,
  build(s, { variant }) {
    // 0 straight (z), 1 a corner (+z to +x), 2 a T (z and +x), 3 a crossing: every end at 2 m
    const arms = [
      [0, 2],
      [0, 1],
      [0, 1, 2],
      [0, 1, 2, 3],
    ][variant];
    if (variant === 0) {
      tube(s, -1.9, 1.9);
      for (const z of [-0.95, 0, 0.95])
        s.at(0, 1.05, z - 0.09, () => s.cyl(1.05, 0.18, C.steel, { axis: 'z', sides: 12 }));
      s.mirror(() =>
        s.turn(Math.PI / 2, () => {
          for (const x of [-0.48, 0.48])
            s.at(x, 1.15, 0.9, () => s.block(0.6, 0.38, 0.1, C.slate, { y: -0.12 }));
          s.glow(() => {
            for (const x of [-0.48, 0.48]) s.panel(0.46, 0.24, C.yellow, { x, y: 1.1, z: 0.962 });
          });
        }),
      );
    } else {
      s.lathe(
        [
          [1.2, 0],
          [1.2, 1.6],
          [0.95, 2.05],
          [0.5, 2.28],
        ],
        [HULL, HULL, C.silver],
        { sides: 12, cap: C.steel },
      );
      s.at(0, 2.26, 0, () => s.cyl(0.36, 0.14, C.orange, { sides: 8 }));
      for (const a of arms) s.turn((a * Math.PI) / 2, () => tube(s, 0.6, 1.9));
      // a window in the sides that lead nowhere
      for (let a = 0; a < 4; a++)
        if (!arms.includes(a))
          s.turn((a * Math.PI) / 2, () => s.at(0, 1.15, 1.1, () => porthole(s, 0.36, { d: 0.14 })));
    }
    for (const a of arms) s.turn((a * Math.PI) / 2, () => dock(s, 1.7, 0.29));
  },
});

export const airlock = model('airlock', {
  tags: ['base', 'door', 'entrance', 'moon', 'modular', 'grid', 'goal'],
  solid: { w: 2.8, d: 3.2, h: 2.8 },
  build(s) {
    // docks at −z, leads out at +z
    s.turn(Math.PI, () => {
      tube(s, 1.0, 1.95);
      dock(s, 1.7, 0.29);
    });
    s.block(2.7, 2.5, 2.3, HULL, { z: -0.1, bevel: 0.3, top: C.silver });
    s.block(2.8, 0.28, 2.4, C.slate, { z: -0.1, top: C.steel });
    s.at(0, 0, 1.05, () => {
      // the frame of the door, striped at the sides
      s.block(2.1, 2.2, 0.24, C.slate, { bevel: 0.12, top: C.steel });
      s.at(0, 0, 0.13, () => {
        s.block(1.4, 1.9, 0.04, C.coal);
        s.mirror(() => {
          s.block(0.62, 1.78, 0.09, C.steel, { x: 0.33, y: 0.04, top: C.silver });
          s.at(0.32, 1.12, 0.045, () => {
            s.block(0.36, 0.4, 0.03, C.coal);
            s.glow(() => s.panel(0.26, 0.3, C.cyan, { y: 0.05, z: 0.027 }));
          });
          s.at(0.86, 0.1, 0, () => hazard(s, 0.26, 1.7, 1, C.yellow));
        });
        s.at(0, 0.45, 0.05, () => hazard(s, 1.2, 0.26, 5));
      });
      s.at(0, 2.2, 0.05, () => {
        s.block(0.9, 0.24, 0.3, C.coal);
        s.glow(() => s.panel(0.74, 0.12, C.green, { y: 0.06, z: 0.163 }));
      });
    });
    s.at(0, 0, 1.62, () => s.wedge(1.7, 0.14, 0.75, C.slate, C.steel));
    // tanks on the sides
    s.mirror(() =>
      s.at(1.42, 0.35, -0.3, () => {
        for (const z of [-0.35, 0.25])
          s.at(0, 0, z, () =>
            s.lathe(
              [
                [0.14, 0],
                [0.24, 0.12],
                [0.24, 1.0],
                [0.14, 1.15],
              ],
              [C.teal, C.teal, C.steel],
              { sides: 8 },
            ),
          );
      }),
    );
  },
  parts: [
    {
      at: [0, 2.62, -0.1],
      motion: { kind: 'blink', period: 1.2 },
      build: (s) => s.glow(() => s.dome(0.2, C.orange, { sides: 8 })),
    },
  ],
});

export const moonDome = model('moon-dome', {
  tags: ['base', 'dome', 'glass', 'building', 'landmark', 'garden', 'moon', 'modular', 'grid'],
  solid: { r: 3.5, h: 4 },
  variants: 3,
  build(s, { variant, rnd, range }) {
    s.lathe(
      [
        [3.6, 0],
        [3.6, 0.35],
        [3.35, 0.75],
      ],
      [C.steel, HULL],
      { sides: 16, cap: false },
    );
    // inside of the wall, the floor
    s.lathe(
      [
        [3.3, 0.75],
        [3.2, 0.3],
      ],
      C.slate,
      { sides: 16, cap: false, base: false },
    );
    washer(s, 3.25, 3.36, C.silver, { y: 0.75 });
    const floor = [0x4f9a3c, C.lilac, C.slate][variant];
    washer(s, 0, 3.25, floor, { y: 0.3 });
    s.glow(() =>
      s.lathe(
        [
          [3.62, 0.12],
          [3.62, 0.24],
        ],
        C.cyan,
        { sides: 16, cap: false, base: false },
      ),
    );
    s.at(0, 0.75, 0, () => glassDome(s, 3.28, { sides: 16, rings: 4, wide: 0.15, squash: 0.98 }));
    // ports on all four sides, their ends at 4 m
    s.ring(4, 0, (i) => {
      s.at(0, 0, 1.95, () => {
        tube(s, 1.15, 1.85);
        dock(s, 1.7, 0.33);
        if (!i) door(s, 2.03);
      });
    });
    if (variant === 0) {
      // the garden: beds, two trees, a pond, a lamp
      s.at(1.2, 0.3, -1.0, () => leafTree(s, 1.9, rnd));
      s.at(-1.4, 0.3, -0.7, () => leafTree(s, 1.45, rnd));
      s.at(0.1, 0.3, 0.6, () => {
        s.cyl(0.95, 0.12, C.stone, { sides: 10, cap: C.water });
        s.glow(() => washer(s, 0.3, 0.4, C.foam, { y: 0.135, sides: 10 }));
      });
      for (let i = 0; i < 14; i++) {
        const a = range(0, TAU);
        const r = range(1.5, 2.8);
        s.put({ x: Math.sin(a) * r, y: 0.3, z: Math.cos(a) * r }, () => {
          s.cyl(0.24, 0.34, C.leaf, { top: 0.05, sides: 5 });
          if (i % 2)
            s.at(0, 0.36, 0, () =>
              s.ball(0.12, [C.pink, C.yellow, C.coral][i % 3], { sides: 5, rings: 4 }),
            );
        });
      }
    } else if (variant === 1) {
      // the common room: a round table, seats, screens
      s.at(0, 0.3, 0, () => {
        washer(s, 1.3, 2.0, C.pink, { y: 0.02 });
        s.cyl(0.14, 0.7, C.steel, { sides: 8 });
        s.at(0, 0.7, 0, () => s.cyl(0.8, 0.1, HULL, { sides: 12 }));
        s.glow(() => s.at(0, 0.95, 0, () => s.ball(0.22, C.teal, { sides: 8, rings: 6 })));
        s.ring(6, 1.55, (i) => {
          s.cyl(0.34, 0.42, i % 2 ? C.orange : C.teal, { sides: 8, cap: HULL });
        });
        s.ring(
          3,
          2.5,
          () => {
            s.block(1.1, 1.2, 0.2, C.dark, { bevel: 0.05 });
            s.turn(Math.PI, () => s.glow(() => s.panel(0.9, 0.7, C.cyan, { y: 0.38, z: 0.115 })));
          },
          Math.PI,
        );
      });
    }
  },
});

/** a little tree with round leaves (the garden under glass) */
function leafTree(s: Sculpt, h: number, rnd: () => number) {
  s.cyl(0.13, h * 0.6, C.wood, { top: 0.08, sides: 6 });
  s.at(0, h * 0.55, 0, () => {
    s.scaled([1, 0.85, 1], () => s.rock(h * 0.42, C.grass, rnd, { sides: 7, rough: 0.18 }));
    s.at(h * 0.22, h * 0.3, 0.1, () => s.rock(h * 0.24, tone(C.grass, 1.15), rnd, { sides: 6 }));
  });
}

export const solarPanel = model('solar-panel', {
  tags: ['solar', 'energy', 'machine', 'base', 'moon'],
  solid: { r: 0.5, h: 2 },
  build(s) {
    s.cyl(0.55, 0.18, C.slate, { top: 0.42, sides: 8, cap: C.steel });
    s.cyl(0.12, 1.5, C.steel, { sides: 8 });
    s.block(0.36, 0.5, 0.26, C.orange, { y: 0.16, z: 0.24, bevel: 0.04 });
    s.glow(() => s.panel(0.18, 0.1, C.green, { y: 0.44, z: 0.38 }));
  },
  parts: [
    {
      at: [0, 1.5, 0],
      motion: { kind: 'sway', axis: 'y', angle: 0.7, period: 14 },
      build(s) {
        s.ball(0.2, C.slate, { sides: 8 });
        s.put({ y: 0.12, tilt: -0.75 }, () => {
          s.beam([-1.5, 0, -0.06], [1.5, 0, -0.06], 0.12, C.steel);
          s.mirror(() =>
            s.at(0.88, -0.82, 0.03, () => {
              s.block(1.56, 1.64, 0.08, C.silver);
              for (const x of [-0.5, 0, 0.5])
                for (let k = 0; k < 3; k++)
                  s.panel(0.44, 0.46, (k + Math.round(x * 2)) % 2 ? C.navy : 0x2f4fb8, {
                    x,
                    y: 0.08 + k * 0.51,
                    z: 0.053,
                  });
              // the sky in the glass
              s.poly(
                [
                  [-0.3, 0.1, 0.066],
                  [-0.12, 0.1, 0.066],
                  [0.56, 1.5, 0.066],
                  [0.38, 1.5, 0.066],
                ],
                tone(C.blue, 1.2),
              );
              s.turn(Math.PI, () => s.block(0.2, 1.4, 0.05, C.slate, { y: 0.12, z: 0.05 }));
            }),
          );
        });
      },
    },
  ],
});

export const spaceRadar = model('space-radar', {
  tags: ['radar', 'dish', 'antenna', 'machine', 'base', 'objective'],
  solid: { w: 1.6, d: 1.6, h: 3 },
  build(s) {
    s.block(1.7, 0.7, 1.7, C.steel, { bevel: 0.12, top: C.silver });
    s.block(1.76, 0.16, 1.76, C.slate);
    s.at(0, 0.24, 0.86, () => {
      s.block(0.9, 0.3, 0.04, C.coal);
      s.glow(() => {
        for (const [x, c] of [
          [-0.28, C.cyan],
          [0, C.green],
          [0.28, C.pink],
        ] as const)
          s.panel(0.18, 0.16, c, { x, y: 0.07, z: 0.032 });
      });
    });
    s.at(0, 0.7, 0, () => s.cyl(0.5, 0.36, C.orange, { top: 0.38, sides: 10, cap: C.slate }));
  },
  parts: [
    {
      at: [0, 1.06, 0],
      motion: { kind: 'spin', speed: 0.7 },
      build(s) {
        s.cyl(0.3, 0.2, C.slate, { sides: 8 });
        s.mirror(() => s.block(0.14, 0.9, 0.34, C.steel, { x: 0.3, y: 0.1, bevel: 0.05 }));
        s.at(-0.3, 0.82, 0, () => s.cyl(0.1, 0.6, C.slate, { axis: 'x', sides: 7 }));
        s.put({ y: 0.85, tilt: 1.0 }, () => {
          s.cyl(0.2, 0.34, C.slate, { sides: 8 });
          s.at(0, 0.3, 0, () => dish(s, 1.35, HULL, { sides: 14 }));
        });
      },
    },
  ],
});

export const spaceAntenna = model('space-antenna', {
  tags: ['antenna', 'mast', 'tower', 'base', 'signal', 'objective'],
  solid: { r: 0.6, h: 5 },
  build(s) {
    s.block(1.3, 0.24, 1.3, C.slate, { top: C.steel, bevel: 0.06 });
    const at = (i: number, y: number): V3 => {
      const a = (i / 3) * TAU;
      const r = 0.55 - (y / 4) * 0.42;
      return [Math.sin(a) * r, 0.2 + y, Math.cos(a) * r];
    };
    for (let i = 0; i < 3; i++) {
      s.beam(at(i, 0), at(i, 4), 0.1, HULL);
      for (let k = 0; k < 4; k++) {
        s.beam(at(i, k), at(i + 1, k + 1), 0.06, C.red);
        if (k) s.beam(at(i, k), at(i + 1, k), 0.06, C.steel);
      }
    }
    s.at(0, 4.15, 0, () => {
      s.cyl(0.22, 0.14, C.slate, { sides: 8 });
      s.cyl(0.05, 1.0, C.silver, { sides: 6 });
    });
    for (const [y, r] of [
      [4.55, 0.3],
      [4.8, 0.22],
    ])
      s.torus(r, 0.035, C.yellow, { sides: 10, tube: 4, y });
    s.put({ x: 0, y: 2.7, z: 0.35, tilt: 1.35 }, () => dish(s, 0.45, HULL, { sides: 10 }));
    s.put({ x: -0.3, y: 1.8, z: -0.12, turn: -2.0, tilt: 1.3 }, () =>
      dish(s, 0.36, C.silver, { sides: 10 }),
    );
  },
  parts: [
    {
      at: [0, 5.25, 0],
      motion: { kind: 'blink', period: 1.5, on: 0.55 },
      build: (s) => s.glow(() => s.ball(0.15, C.red, { sides: 7, rings: 5 })),
    },
  ],
});

// ── On the ground ────────────────────────────────────────────────────────────────────────────────

export const moonRover = model('moon-rover', {
  tags: ['rover', 'car', 'vehicle', 'moon', 'team', 'retro'],
  solid: { w: 2.2, d: 3.2, h: 1.8 },
  tint: C.orange,
  build(s, { tint }) {
    for (const z of [-1.15, 0, 1.15])
      s.mirror(() => {
        s.at(0.98, 0.42, z, () => wheel(s, 0.42, 0.34, C.silver));
        s.beam([0.4, 0.62, z], [0.85, 0.44, z], 0.12, C.slate);
      });
    s.block(1.3, 0.3, 3.0, C.slate, { y: 0.52, top: C.steel, bevel: 0.05 });
    // the tub, coloured, with mudguards over the wheels
    s.at(0, 0.8, 0.5, () => {
      s.block(1.5, 0.42, 1.7, tint, { bevel: 0.1, top: tone(tint, 1.12) });
      s.block(1.1, 0.08, 0.9, C.coal, { y: 0.4, z: -0.12 });
      s.mirror(() => {
        s.block(0.46, 0.18, 0.5, C.dark, { x: 0.29, y: 0.46, z: -0.15, top: C.slate });
        s.put({ x: 0.29, y: 0.5, z: -0.42, tilt: -0.15 }, () =>
          s.block(0.46, 0.62, 0.14, C.dark, { bevel: 0.05, top: C.slate }),
        );
      });
      s.beam([0, 0.4, 0.62], [0, 0.72, 0.38], 0.07, C.steel);
      s.put({ y: 0.72, z: 0.38, tilt: 0.9 }, () =>
        s.torus(0.16, 0.035, C.dark, { sides: 8, tube: 4 }),
      );
    });
    s.mirror(() => {
      for (const z of [-1.15, 1.15])
        s.block(0.44, 0.09, 0.8, HULL, { x: 0.98, y: 0.9, z, bevel: 0.03 });
      s.at(0.5, 0.92, 1.36, () => {
        s.cyl(0.17, 0.12, C.slate, { axis: 'z', sides: 8 });
        s.glow(() => s.disc(0.12, C.yellow, { z: 0.132 }));
      });
    });
    // the load bed: a box, bottles, the dish on its mast
    s.at(0, 0.82, -0.95, () => {
      s.block(1.4, 0.14, 1.0, C.steel, { top: C.slate });
      s.block(0.56, 0.44, 0.6, C.silver, { x: -0.36, y: 0.14, bevel: 0.05, top: HULL });
      for (const x of [0.12, 0.4])
        s.at(x, 0.14, 0.16, () =>
          s.lathe(
            [
              [0.13, 0],
              [0.13, 0.5],
              [0.05, 0.62],
            ],
            [C.teal, C.steel],
            { sides: 8 },
          ),
        );
      s.at(0.46, 0.14, -0.32, () => {
        s.cyl(0.05, 1.25, C.silver, { sides: 6 });
        s.put({ y: 1.2, tilt: 0.7 }, () => dish(s, 0.45, HULL, { sides: 10 }));
      });
      s.beam([-0.6, 0.1, -0.42], [-0.6, 1.5, -0.42], 0.05, C.silver);
      s.sheet(
        [
          [-0.6, 1.12, -0.42],
          [-0.1, 1.2, -0.42],
          [-0.1, 1.46, -0.42],
          [-0.6, 1.5, -0.42],
        ],
        tint,
      );
    });
  },
});

export const astronaut = model('astronaut', {
  tags: ['person', 'figure', 'astronaut', 'team', 'statue', 'moon'],
  solid: { r: 0.4, h: 1.8 },
  tint: C.orange,
  variants: 3,
  build(s, { tint, variant }) {
    if (variant < 2) {
      spaceman(s, HULL, tint, { wave: variant === 1 });
      return;
    }
    // a monument to the first one who stood here
    s.block(1.5, 0.3, 1.5, C.stone, { bevel: 0.06, top: tone(C.stone, 1.15) });
    s.block(1.1, 0.5, 1.1, C.steel, { y: 0.3, bevel: 0.06, top: C.silver });
    s.at(0, 0.36, 0.55, () => {
      s.block(0.76, 0.34, 0.05, C.gold);
      s.at(0, 0.17, 0.04, () => s.extrude(star(0.13), 0.03, C.yellow));
    });
    s.at(0, 0.8, 0, () => spaceman(s, C.stone, C.stone, { wave: true, stone: 0xa9a3c4 }));
  },
});

/** a rim of dirt in a circle, seen from above: rows of [radius, height] from outside to inside */
function rim(
  s: Sculpt,
  rows: V2[],
  sides: number,
  colors: Color[],
  rnd: () => number,
  rough = 0.1,
) {
  const wob = Array.from({ length: sides }, () => 1 + (rnd() - 0.5) * 2 * rough);
  const lift = Array.from({ length: sides }, () => 1 + (rnd() - 0.5) * 5 * rough);
  const p = (i: number, k: number): V3 => {
    const j = i % sides;
    const a = ((j + (k % 2) * 0.5) / sides) * TAU;
    const [r, y] = rows[k];
    return [
      Math.sin(a) * r * wob[j],
      y > 0.05 ? y * lift[(j * 3 + k) % sides] : y,
      Math.cos(a) * r * wob[j],
    ];
  };
  for (let k = 0; k + 1 < rows.length; k++)
    for (let i = 0; i < sides; i++) {
      const c = () => tone(colors[k], 0.95 + rnd() * 0.1);
      if (k % 2) {
        s.poly([p(i, k), p(i + 1, k), p(i + 1, k + 1)], c());
        s.poly([p(i, k), p(i + 1, k + 1), p(i, k + 1)], c());
      } else {
        s.poly([p(i, k), p(i + 1, k), p(i, k + 1)], c());
        s.poly([p(i + 1, k), p(i + 1, k + 1), p(i, k + 1)], c());
      }
    }
  const last = rows.length - 1;
  s.poly(
    Array.from({ length: sides }, (_, i) => p(i, last)),
    tone(colors[last], 1),
  );
}

export const moonCrater = model('moon-crater', {
  tags: ['crater', 'ground', 'moon', 'mars', 'hazard', 'terrain'],
  tint: C.moon,
  variants: 3,
  build(s, { tint, variant, rnd, range }) {
    const c = (k: number) => tone(tint, k);
    const r = [1.9, 0.95, 2.2][variant];
    const h = [0.42, 0.24, 0.8][variant];
    rim(
      s,
      [
        [r * 1.32, 0.0],
        [r * 1.08, h * 0.62],
        [r * 0.92, h],
        [r * 0.74, h * 0.4],
        [r * 0.55, 0.045],
      ],
      variant === 1 ? 10 : 14,
      [c(0.98), c(1.12), c(0.8), c(0.66), c(0.56)],
      rnd,
      0.07,
    );
    if (variant === 2) {
      // a hot spring of light in a high crater: a pool that glows
      s.glow(() => {
        s.lathe(
          [
            [r * 0.6, 0.12],
            [0, 0.125],
          ],
          C.teal,
          { sides: 12, cap: false, base: false },
        );
        for (let i = 0; i < 5; i++)
          s.at(range(-0.8, 0.8), 0.13, range(-0.8, 0.8), () =>
            s.dome(range(0.1, 0.2), C.foam, { sides: 7, rings: 2, base: false }),
          );
      });
      return;
    }
    for (let i = 0; i < (variant ? 3 : 7); i++) {
      const a = range(0, TAU);
      const q = r * range(1.15, 1.4);
      s.at(Math.sin(a) * q, 0, Math.cos(a) * q, () =>
        s.rock(range(0.1, 0.24), c(1.02), rnd, { sides: 6 }),
      );
    }
  },
});

export const moonRock = model('moon-rock', {
  tags: ['rock', 'boulder', 'moon', 'mars', 'cover', 'terrain'],
  solid: { r: 0.7, h: 1 },
  tint: C.moon,
  variants: 3,
  build(s, { tint, variant, rnd, range }) {
    const c = (k: number) => tone(tint, k);
    if (variant === 0) {
      s.rock(0.85, c(0.95), rnd, { squash: 0.85, sides: 8 });
      s.at(0.75, 0, 0.45, () => s.rock(0.32, c(1.02), rnd));
      return;
    }
    if (variant === 1) {
      for (const [x, z, r] of [
        [0, -0.1, 0.62],
        [0.62, 0.2, 0.42],
        [-0.55, 0.32, 0.38],
        [-0.1, 0.62, 0.24],
      ])
        s.at(x, 0, z, () => s.rock(r, c(range(0.88, 1.05)), rnd, { squash: 0.9 }));
      return;
    }
    // a needle in layers
    let y = 0;
    for (const [r, h, k] of [
      [0.85, 0.5, 0.88],
      [0.62, 0.6, 1.04],
      [0.7, 0.35, 0.8],
      [0.48, 0.7, 1.0],
      [0.56, 0.3, 0.84],
    ]) {
      s.put({ y, x: range(-0.07, 0.07), z: range(-0.07, 0.07), turn: rnd() * 3 }, () =>
        s.lathe(
          [
            [r * 0.9, 0],
            [r, h * 0.45],
            [r * 0.8, h],
          ],
          [c(k * 0.94), c(k * 1.06)],
          { sides: 7, cap: c(k * 1.12) },
        ),
      );
      y += h - 0.02;
    }
  },
});

export const moonArch = model('moon-arch', {
  // no `solid`: the way through it is what it is for (its feet are 1.7 m from the middle)
  tags: ['rock', 'arch', 'gate', 'landmark', 'moon', 'mars', 'terrain'],
  tint: C.moon,
  build(s, { tint, rnd, range }) {
    const c = (k: number) => tone(tint, k);
    // a natural arch to drive or walk through: rough rings of stone along a bow
    const [n, m] = [9, 7];
    const p = Array.from({ length: n + 1 }, (_, i) => {
      const a = (i / n) * Math.PI;
      const [cx, cy] = [Math.cos(a) * 1.7, Math.sin(a) * 2.2];
      const q = 0.88 - Math.sin(a) * 0.4;
      return Array.from({ length: m }, (_, k): V3 => {
        const b = ((k + (i % 2) * 0.5) / m) * TAU;
        const w = q * range(0.82, 1.16);
        // the ring stands across the bow; the feet lie flat on the ground
        const y = i === 0 || i === n ? 0 : cy + Math.sin(a) * Math.cos(b) * w * 0.8;
        return [cx + Math.cos(a) * Math.cos(b) * w * 0.8, Math.max(0, y), Math.sin(b) * w];
      });
    });
    const tri = (...v: V3[]) => s.poly(v, c(range(0.88, 1.06)));
    for (let i = 0; i < n; i++)
      for (let k = 0; k < m; k++) {
        const e = (k + 1) % m;
        if (i % 2) {
          tri(p[i][k], p[i + 1][e], p[i][e]);
          tri(p[i][k], p[i + 1][k], p[i + 1][e]);
        } else {
          tri(p[i][k], p[i + 1][k], p[i][e]);
          tri(p[i][e], p[i + 1][k], p[i + 1][e]);
        }
      }
    for (const x of [-1.9, 1.75])
      s.at(x, 0, 0.75, () => s.rock(range(0.3, 0.42), c(0.98), rnd, { sides: 6 }));
  },
});

export const landingPad = model('landing-pad', {
  tags: ['pad', 'landing', 'start', 'goal', 'platform', 'floor', 'landmark', 'spawn'],
  variants: 2,
  tint: C.orange,
  build(s, { variant, tint }) {
    const r = 3.8;
    s.lathe(
      [
        [r + 0.2, 0],
        [r + 0.1, 0.2],
        [r - 0.15, 0.24],
      ],
      [C.slate, C.steel],
      { sides: 8, cap: C.coal },
    );
    const o = { sides: 24, y: 0.258 };
    washer(s, r * 0.66, r * 0.75, HULL, o);
    washer(s, r * 0.0, r * 0.4, tint, o);
    s.at(0, 0.258, 0, () =>
      s.tilt(-Math.PI / 2, () => {
        if (variant === 0) s.at(0, 0, 0.015, () => flatStar(s, r * 0.33, HULL));
        else s.at(0, -0.85, 0.016, () => s.label('H', 0.34, HULL));
      }),
    );
    // four arrows that point inwards, a dark stripe between them
    s.ring(
      4,
      0,
      () => {
        s.poly(
          [
            [0, 0.262, r * 0.46],
            [-0.34, 0.262, r * 0.6],
            [0.34, 0.262, r * 0.6],
          ],
          tone(C.yellow, 1),
        );
      },
      0,
    );
    s.ring(
      8,
      0,
      () => {
        s.block(0.5, 0.16, 0.3, C.yellow, { y: 0.1, z: r * 0.955, bevel: 0.04 });
      },
      0,
    );
  },
  // the lights run round
  parts: [0, 1, 2, 3].map((k) => ({
    motion: { kind: 'blink', period: 1.6, on: 0.5, phase: -k * 0.25 },
    build: (s) =>
      s.glow(() =>
        s.ring(
          2,
          3.7,
          () =>
            s.at(0, 0.25, 0, () => s.dome(0.15, k % 2 ? C.cyan : C.pink, { sides: 7, rings: 2 })),
          TAU / 16 + (k * TAU) / 8,
        ),
      ),
  })),
});

/** a flat star facing +z */
function flatStar(s: Sculpt, r: number, c: Color) {
  const line = star(r);
  // five kites around the middle: a fan of a concave outline would fold
  for (let i = 0; i < 5; i++) {
    const at = (k: number) => [...line[(k + 10) % 10], 0];
    s.poly([[0, 0, 0], at(i * 2 + 1), at(i * 2), at(i * 2 - 1)], tone(c, 1));
  }
}

export const floorPlate = model('floor-plate', {
  tags: ['floor', 'tile', 'platform', 'grid', 'base', 'modular'],
  variants: 5,
  tint: C.cyan,
  build(s, { variant, tint }) {
    // 2 × 2 m, 10 cm high: plain, grating, hazard, with a light, cracked
    const top = 0.1;
    s.block(2, top, 2, C.slate, { top: variant === 1 ? C.dark : C.steel, bevel: 0.03 });
    const tile = (x: number, z: number, w: number, d: number, c: Color) =>
      s.block(w, 0.03, d, tone(c, 0.8), { x, z, y: top - 0.012, top: c });
    if (variant === 0 || variant === 4) {
      for (const x of [-0.47, 0.47])
        for (const z of [-0.47, 0.47])
          if (variant === 0 || x < 0 || z < 0)
            tile(x, z, 0.84, 0.84, x > 0 === z > 0 ? C.silver : tone(C.silver, 0.92));
      if (variant === 4) {
        // the fourth plate is gone: wires and a spark
        s.block(0.84, 0.02, 0.84, C.ink, { x: 0.47, z: 0.47, y: top - 0.008 });
        hose(
          s,
          [
            [0.2, 0.1, 0.3],
            [0.4, 0.24, 0.5],
            [0.62, 0.12, 0.62],
          ],
          0.045,
          0.045,
          C.red,
          5,
        );
        hose(
          s,
          [
            [0.75, 0.1, 0.25],
            [0.6, 0.3, 0.32],
            [0.45, 0.2, 0.55],
          ],
          0.045,
          0.045,
          C.yellow,
          5,
        );
        s.glow(() => s.at(0.45, 0.2, 0.56, () => s.ball(0.08, C.cyan, { sides: 5, rings: 4 })));
      }
    } else if (variant === 1) {
      for (let i = 0; i < 6; i++) tile(0, -0.75 + i * 0.3, 1.7, 0.14, C.steel);
      for (const x of [-0.85, 0.85])
        s.block(0.14, 0.05, 1.8, C.slate, { x, y: top - 0.012, top: C.silver });
    } else if (variant === 2) {
      tile(0, 0, 1.3, 1.3, C.silver);
      s.ring(4, 0, () =>
        s.put({ y: top + 0.004, z: 0.96, tilt: -Math.PI / 2 }, () => hazard(s, 1.62, 0.26, 7)),
      );
    } else {
      tile(0, 0, 1.76, 1.76, C.slate);
      s.glow(() => {
        s.at(0, top + 0.03, 0, () => {
          washer(s, 0.62, 0.74, tint, { sides: 4 });
          washer(s, 0, 0.3, tint, { sides: 4 });
        });
      });
    }
  },
});

export const moonFlag = model('moon-flag', {
  tags: ['flag', 'moon', 'team', 'goal', 'capture'],
  solid: { r: 0.12, h: 2.6 },
  tint: C.violet,
  build(s, { tint, rnd }) {
    s.scaled([1, 0.7, 1], () => s.rock(0.34, C.moon, rnd, { sides: 7 }));
    s.cyl(0.045, 2.6, C.silver, { sides: 6 });
    s.at(0, 2.6, 0, () => s.ball(0.08, C.yellow, { sides: 6, rings: 4 }));
    // no wind up here: a rod holds the cloth out, a few folds stay in it
    s.beam([0, 2.5, 0], [1.42, 2.5, 0], 0.05, C.silver);
    const z = [0, 0.09, -0.02, 0.08, 0.0];
    for (let i = 0; i < 4; i++) {
      const [x0, x1] = [0.05 + i * 0.34, 0.05 + (i + 1) * 0.34];
      s.sheet(
        [
          [x0, 1.55 + (i % 2) * 0.03, z[i]],
          [x1, 1.55 + ((i + 1) % 2) * 0.03, z[i + 1]],
          [x1, 2.48, z[i + 1] * 0.4],
          [x0, 2.48, z[i] * 0.4],
        ],
        tone(tint, i % 2 ? 1.12 : 0.94),
        tone(tint, i % 2 ? 0.9 : 1.05),
      );
    }
    for (const side of [0, 1])
      s.put({ x: 0.72, y: 2.02, turn: side * Math.PI }, () =>
        s.at(0, 0, 0.1, () => flatStar(s, 0.3, C.yellow)),
      );
  },
});

// ── Alien life ───────────────────────────────────────────────────────────────────────────────────

/** A big friendly head with one eye and two feelers, standing on the origin; r: its radius. */
function alienHead(s: Sculpt, c: Color, r: number) {
  s.lathe(
    [
      [r * 0.45, 0],
      [r * 0.85, r * 0.35],
      [r, r * 0.85],
      [r * 0.78, r * 1.4],
      [0, r * 1.66],
    ],
    [tone(c, 0.85), c, tone(c, 1.06), tone(c, 1.14)],
    { sides: 9 },
  );
  s.at(0, r * 0.98, r * 0.64, () => {
    s.ball(r * 0.46, HULL, { sides: 9, rings: 7 });
    s.at(0, 0, r * 0.39, () => {
      s.disc(r * 0.27, C.navy, { sides: 9, z: r * 0.07 });
      s.disc(r * 0.1, C.white, { sides: 6, x: -r * 0.09, y: r * 0.1, z: r * 0.07 + 0.012 });
    });
  });
  s.put({ y: r * 0.27, z: r * 0.7, tilt: 0.55 }, () =>
    s.block(r * 0.5, r * 0.09, r * 0.1, tone(C.purple, 0.8)),
  );
  s.mirror(() => {
    hose(
      s,
      [
        [r * 0.35, r * 1.3, 0],
        [r * 0.55, r * 1.85, 0],
        [r * 0.85, r * 2.1, r * 0.08],
      ],
      r * 0.1,
      r * 0.06,
      c,
      5,
    );
    s.glow(() =>
      s.at(r * 0.88, r * 2.14, r * 0.08, () => s.ball(r * 0.17, C.yellow, { sides: 6, rings: 4 })),
    );
  });
}

export const littleAlien = model('little-alien', {
  tags: ['alien', 'person', 'figure', 'enemy', 'funny', 'npc'],
  solid: { r: 0.4, h: 1.5 },
  tint: C.green,
  variants: 2,
  build(s, { tint, variant }) {
    s.mirror((side) => {
      s.at(0.17, 0, 0, () => {
        s.cyl(0.1, 0.26, tone(tint, 0.85), { top: 0.12, sides: 6 });
        s.at(0, 0, 0.07, () =>
          s.scaled([1, 0.6, 1.4], () => s.dome(0.15, tone(tint, 0.9), { sides: 7, rings: 2 })),
        );
      });
      const up = variant === 1;
      hose(
        s,
        up
          ? [
              [0.2, 0.52, 0],
              [0.46, 0.7, 0.04],
              [0.62, 1.05 + side * 0.05, 0.06],
            ]
          : [
              [0.2, 0.52, 0],
              [0.42, 0.42, 0.06],
              [0.45, 0.2, 0.14],
            ],
        0.07,
        0.055,
        tint,
        5,
      );
      s.at(up ? 0.62 : 0.45, up ? 1.07 + side * 0.05 : 0.18, up ? 0.06 : 0.14, () =>
        s.ball(0.1, tone(tint, 1.1), { sides: 6, rings: 4 }),
      );
    });
    s.lathe(
      [
        [0.2, 0.2],
        [0.29, 0.34],
        [0.24, 0.6],
        [0.16, 0.7],
      ],
      [C.violet, C.violet, tone(C.violet, 1.2)],
      { sides: 8 },
    );
    s.at(0, 0.66, 0, () => alienHead(s, tint, 0.4));
  },
});

export const alienCrystal = model('alien-crystal', {
  tags: ['crystal', 'glow', 'alien', 'loot', 'resource', 'night', 'objective'],
  solid: { r: 0.6, h: 1.6 },
  tint: C.cyan,
  variants: 3,
  build(s, { tint, variant, rnd, range }) {
    const dark = 0x4a4066;
    if (variant === 0) {
      s.scaled([1, 0.5, 1], () => s.rock(0.75, dark, rnd, { sides: 8 }));
      s.glow(() => {
        s.at(0, 0.1, 0, () => gem(s, 0.27, 1.65, tint));
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * TAU + range(-0.2, 0.2);
          s.put(
            {
              x: Math.sin(a) * 0.3,
              y: 0.08,
              z: Math.cos(a) * 0.3,
              turn: a,
              tilt: range(0.35, 0.65),
            },
            () => gem(s, range(0.13, 0.19), range(0.7, 1.15), tone(tint, range(0.85, 1.05))),
          );
        }
      });
    } else if (variant === 1) {
      // one tall spire that leans, small ones at its foot
      s.scaled([1.1, 0.45, 1], () => s.rock(0.7, dark, rnd, { sides: 8 }));
      s.glow(() => {
        s.put({ y: 0.1, roll: -0.16 }, () => gem(s, 0.4, 3.0, tint));
        s.put({ x: 0.42, y: 0.08, z: 0.2, roll: -0.5 }, () => gem(s, 0.2, 1.2, tone(tint, 0.9)));
        s.put({ x: -0.42, y: 0.08, z: 0.25, roll: 0.42, tilt: 0.2 }, () =>
          gem(s, 0.17, 0.85, tone(tint, 1.05)),
        );
      });
    } else {
      // a geode: a broken stone, all light inside
      const r = 0.85;
      s.at(0, 0.5, 0, () =>
        s.tilt(0.95, () => {
          s.lathe(
            [
              [0, -r * 0.8],
              [r * 0.62, -r * 0.62],
              [r * 0.96, -r * 0.1],
              [r, r * 0.12],
              [r * 0.8, r * 0.14],
              [r * 0.55, -r * 0.2],
              [0, -r * 0.3],
            ],
            [dark, tone(dark, 1.1), tone(dark, 1.2), C.silver, tone(tint, 0.45), tone(tint, 0.35)],
            { sides: 9 },
          );
          s.glow(() => {
            gemsIn(s, tint, rnd);
          });
        }),
      );
      s.at(-0.75, 0, 0.5, () => s.rock(0.24, dark, rnd, { sides: 6 }));
      s.at(0.72, 0, -0.5, () => s.rock(0.36, dark, rnd, { sides: 6 }));
    }
  },
});
function gemsIn(s: Sculpt, c: Color, rnd: () => number) {
  s.at(0, -0.24, 0, () => gem(s, 0.15, 0.7, c));
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU;
    s.put({ x: Math.sin(a) * 0.34, y: -0.2, z: Math.cos(a) * 0.34, turn: a, tilt: 0.25 }, () =>
      gem(s, 0.11, 0.34 + rnd() * 0.2, tone(c, 0.8 + rnd() * 0.3)),
    );
  }
}

/** the arms of a plant: curls that lean outwards, with suckers that shine */
function tentacle(s: Sculpt, len: number, c: Color, dot: Color, bend: number) {
  const pts: V3[] = [];
  let [y, z, a] = [0, 0, 0.15];
  const n = 8;
  for (let i = 0; i <= n; i++) {
    pts.push([0, y, z]);
    y += (Math.cos(a) * len) / n;
    z += (Math.sin(a) * len) / n;
    a += i < 3 ? bend * 0.45 : i < 5 ? -bend * 0.1 : bend * 1.25;
  }
  hose(s, pts, 0.17, 0.05, (i) => tone(c, 0.86 + i * 0.05), 6);
  s.glow(() => {
    for (const i of [2, 4, 6])
      s.at(pts[i][0], pts[i][1], pts[i][2] - 0.11 + i * 0.008, () =>
        s.ball(0.075, dot, { sides: 5, rings: 3 }),
      );
    s.at(...pts[n], () => s.ball(0.085, dot, { sides: 6, rings: 4 }));
  });
}

export const tentaclePlant = model('tentacle-plant', {
  tags: ['plant', 'alien', 'hazard', 'enemy', 'glow', 'jungle'],
  solid: { r: 0.6, h: 1.8 },
  tint: C.violet,
  build(s, { tint }) {
    s.lathe(
      [
        [0.62, 0],
        [0.7, 0.22],
        [0.5, 0.5],
        [0.3, 0.62],
      ],
      [tone(tint, 0.55), tone(tint, 0.7), tone(tint, 0.85)],
      { sides: 10, cap: C.dark },
    );
    s.glow(() =>
      s.ring(5, 0.655, () => s.at(0, 0.24, 0, () => s.ball(0.075, C.teal, { sides: 5, rings: 4 }))),
    );
    s.ring(
      5,
      0.55,
      () =>
        s.at(0, 0, 0, () =>
          s.tilt(1.15, () =>
            s.extrude(
              [
                [-0.2, 0],
                [0.2, 0],
                [0, 0.75],
              ],
              0.06,
              C.moss,
            ),
          ),
        ),
      0.3,
    );
  },
  parts: Array.from({ length: 6 }, (_, i) => {
    const a = (i / 6) * TAU + 0.3;
    return {
      at: [Math.sin(a) * 0.24, 0.45, Math.cos(a) * 0.24] as V3,
      motion: [
        {
          kind: 'sway' as const,
          axis: 'z' as const,
          angle: 0.11,
          period: 3.1 + (i % 3) * 0.4,
          phase: i * 0.21,
        },
        {
          kind: 'sway' as const,
          axis: 'x' as const,
          angle: 0.09,
          period: 2.6 + (i % 2) * 0.5,
          phase: i * 0.37,
        },
      ],
      build(s: Sculpt, { tint }: { tint: Color }) {
        s.turn(a, () => tentacle(s, i % 2 ? 1.7 : 2.15, tint, C.pink, i % 2 ? 0.55 : 0.42));
      },
    };
  }),
});

export const alienMushroom = model('alien-mushroom', {
  tags: ['mushroom', 'plant', 'alien', 'glow', 'night', 'light', 'jungle'],
  solid: { r: 0.3, h: 2.4 },
  tint: C.pink,
  variants: 3,
  build(s, { tint, variant, rnd, range }) {
    const cap = (r: number, h: number, lean: number) => {
      hose(
        s,
        [
          [0, 0, 0],
          [lean * 0.3, h * 0.5, 0],
          [lean, h, 0],
        ],
        r * 0.28,
        r * 0.17,
        C.lilac,
        7,
      );
      s.put({ x: lean, y: h - r * 0.16, roll: -lean * 0.6 }, () => {
        s.lathe(
          [
            [r * 0.16, r * 0.12],
            [r * 0.96, 0],
            [r, r * 0.12],
            [r * 0.74, r * 0.5],
            [r * 0.35, r * 0.72],
            [0, r * 0.78],
          ],
          [tone(tint, 0.5), tone(tint, 0.8), tone(tint, 0.86), tint, tone(tint, 1.15)],
          { sides: 10, base: false },
        );
        s.glow(() => {
          // light from below, spots on top
          s.lathe(
            [
              [r * 0.2, r * 0.085],
              [r * 0.86, -0.005],
            ],
            C.teal,
            { sides: 10, cap: false, base: false },
          );
          for (let i = 0; i < 6; i++) {
            const a = (i / 6) * TAU + 0.3;
            const [q, y] = i % 2 ? [0.55, 0.61] : [0.86, 0.32];
            s.put({ x: Math.sin(a) * r * q, y: r * y, z: Math.cos(a) * r * q }, () =>
              s.ball(r * (i % 2 ? 0.1 : 0.14), C.foam, { sides: 5, rings: 3 }),
            );
          }
        });
      });
    };
    if (variant === 0) {
      cap(0.95, 1.9, 0.18);
      s.at(0.62, 0, 0.42, () => cap(0.4, 0.75, 0.12));
      s.at(-0.5, 0, 0.5, () => cap(0.28, 0.45, -0.08));
    } else if (variant === 1) {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + rnd();
        const q = i ? range(0.28, 0.6) : 0;
        s.at(Math.sin(a) * q, 0, Math.cos(a) * q, () =>
          cap(range(0.18, 0.32), range(0.3, 0.8), range(-0.1, 0.1)),
        );
      }
    } else {
      // a stack of three roofs
      hose(
        s,
        [
          [0, 0, 0],
          [0.1, 1.5, 0],
          [-0.05, 3, 0],
        ],
        0.24,
        0.12,
        C.lilac,
        7,
      );
      for (const [y, r] of [
        [0.9, 1.0],
        [1.8, 0.78],
        [2.6, 0.55],
      ])
        s.at(0, y - 0.3, 0, () => cap(r, 0.3, 0.02));
    }
  },
});

export const eyeFlower = model('eye-flower', {
  tags: ['flower', 'plant', 'alien', 'funny', 'guard', 'jungle'],
  solid: { r: 0.25, h: 1.9 },
  tint: C.pink,
  build(s) {
    s.ring(5, 0.06, (i) =>
      s.tilt(0.95 + (i % 2) * 0.2, () =>
        s.extrude(
          [
            [-0.07, 0],
            [0.07, 0],
            [0.2, 0.42],
            [0, 0.85],
            [-0.2, 0.42],
          ],
          0.05,
          i % 2 ? C.teal : 0x2fa89a,
        ),
      ),
    );
  },
  parts: [
    {
      motion: [
        { kind: 'sway', axis: 'z', angle: 0.09, period: 3.4 },
        { kind: 'sway', axis: 'y', angle: 0.4, period: 5.3 },
      ],
      build(s, { tint }) {
        hose(
          s,
          [
            [0, 0, 0],
            [0.12, 0.4, -0.04],
            [0.05, 0.85, -0.1],
            [-0.05, 1.2, -0.05],
            [0, 1.45, 0.02],
          ],
          0.1,
          0.07,
          (i) => (i % 2 ? 0x2fa89a : C.teal),
          6,
        );
        s.put({ y: 1.5, z: 0.06, tilt: -0.18 }, () => {
          // petals around the eye, in two rows
          for (const [n, len, w, z, c, ph] of [
            [8, 0.72, 0.19, -0.1, tone(tint, 0.78), 0.39],
            [8, 0.6, 0.17, -0.03, tint, 0],
          ] as const)
            for (let i = 0; i < n; i++)
              s.roll(ph + (i / n) * TAU, () =>
                s.at(0, 0, z, () =>
                  s.extrude(
                    [
                      [-0.07, 0.15],
                      [0.07, 0.15],
                      [w, len * 0.65],
                      [0, len],
                      [-w, len * 0.65],
                    ],
                    0.05,
                    c,
                  ),
                ),
              );
          s.at(0, 0, 0.04, () => {
            s.ball(0.33, HULL, { sides: 10, rings: 8 });
            s.disc(0.19, C.yellow, { z: 0.305, sides: 12 });
            s.disc(0.17, C.orange, { z: 0.318, sides: 12 });
            s.glow(() => {
              s.scaled([0.5, 1, 1], () => s.disc(0.15, C.ink, { z: 0.332, sides: 10 }));
              s.disc(0.045, C.white, { x: -0.07, y: 0.07, z: 0.345, sides: 6 });
            });
          });
        });
      },
    },
  ],
});

export const bubbleTree = model('bubble-tree', {
  tags: ['tree', 'plant', 'alien', 'glow', 'landmark', 'jungle', 'night'],
  solid: { r: 0.45, h: 4 },
  tint: C.teal,
  variants: 2,
  build(s, { tint, variant, range }) {
    const bark = variant ? 0x6a4a9a : 0x7a5aa8;
    const h = variant ? 1.7 : 2.7;
    s.ring(
      5,
      0,
      () =>
        hose(
          s,
          [
            [0, 0.5, 0.12],
            [0, 0.18, 0.36],
            [0, 0.03, 0.72],
          ],
          0.14,
          0.05,
          tone(bark, 0.85),
          5,
        ),
      0.4,
    );
    const trunk: V3[] = [
      [0, 0, 0],
      [0.14, h * 0.3, 0.06],
      [-0.1, h * 0.65, -0.06],
      [0.05, h, 0],
    ];
    hose(s, trunk, 0.36, 0.2, (i) => tone(bark, 0.9 + i * 0.08), 8);
    const ends: [V3, number][] = [[[0.1, h + 0.75, 0], variant ? 0.55 : 0.72]];
    const n = variant ? 4 : 6;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + range(-0.2, 0.2);
      const q = range(0.9, 1.3) * (variant ? 0.75 : 1);
      const y = h + (i % 2 ? 0.05 : 0.5) + range(-0.1, 0.1);
      const end: V3 = [Math.sin(a) * q, y, Math.cos(a) * q];
      hose(s, [trunk[3], [end[0] * 0.55, h + 0.05, end[2] * 0.55], end], 0.13, 0.06, bark, 5);
      ends.push([end, range(0.34, 0.56) * (variant ? 0.85 : 1)]);
    }
    hose(s, [trunk[3], ends[0][0]], 0.14, 0.09, bark, 5);
    ends.forEach(([p, r], i) =>
      bubble(s, p, r, i % 3 === 1 ? C.pink : i % 3 === 2 ? C.violet : tint),
    );
  },
});
/** a fruit like a bubble: three tones of light and a highlight */
function bubble(s: Sculpt, [x, y, z]: V3, r: number, c: Color) {
  s.glow(() =>
    s.at(x, y, z, () => {
      s.lathe(
        [
          [0, -r],
          [r * 0.62, -r * 0.78],
          [r * 0.97, -r * 0.25],
          [r * 0.95, r * 0.32],
          [r * 0.58, r * 0.82],
          [0, r],
        ],
        [tone(c, 0.55), tone(c, 0.68), tone(c, 0.82), tone(c, 0.98), tone(c, 1.2)],
        { sides: 9 },
      );
      s.put({ x: -r * 0.42, y: r * 0.5, z: r * 0.68 }, () =>
        s.ball(r * 0.17, C.white, { sides: 6, rings: 4 }),
      );
    }),
  );
}

/** one egg on the ground: leathery, with spots that shine */
function egg(s: Sculpt, r: number, c: Color, spot: Color, open = false) {
  const h = r * 2.5;
  s.lathe(
    open
      ? [
          [r * 0.6, 0],
          [r, h * 0.3],
          [r * 0.9, h * 0.58],
          [r * 0.72, h * 0.7],
        ]
      : [
          [r * 0.6, 0],
          [r, h * 0.32],
          [r * 0.86, h * 0.64],
          [r * 0.45, h * 0.92],
          [0, h],
        ],
    [tone(c, 0.7), tone(c, 0.86), c, tone(c, 1.16)],
    { sides: 9, cap: C.dark },
  );
  s.glow(() => {
    for (let i = 0; i < 5; i++) {
      const a = i * 1.35 + 0.3;
      const y = h * (i % 2 ? 0.5 : 0.27);
      const q = r * (i % 2 ? 0.9 : 0.93);
      s.at(Math.sin(a) * q, y, Math.cos(a) * q, () =>
        s.ball(r * (i % 2 ? 0.15 : 0.22), spot, { sides: 5, rings: 3 }),
      );
    }
  });
  if (open)
    s.ring(6, r * 0.72, () =>
      s.at(0, h * 0.68, 0, () =>
        s.tilt(0.55, () =>
          s.sheet(
            [
              [-r * 0.36, 0, 0],
              [r * 0.36, 0, 0],
              [0, r * 0.75, 0],
            ],
            tone(c, 1.15),
            C.pink,
          ),
        ),
      ),
    );
}

export const alienEggs = model('alien-eggs', {
  tags: ['egg', 'alien', 'nest', 'spawn', 'hazard', 'glow'],
  solid: { r: 0.8, h: 1.2 },
  tint: C.violet,
  variants: 2,
  build(s, { tint, variant, range }) {
    // a nest of slime threads
    s.lathe(
      [
        [1.15, 0],
        [0.95, 0.12],
        [0.6, 0.16],
      ],
      [0x3f7a5c, 0x4f9a70],
      { sides: 11 },
    );
    s.ring(
      6,
      0.8,
      () =>
        hose(
          s,
          [
            [0, 0.1, 0],
            [range(-0.1, 0.1), 0.1, 0.3],
            [range(-0.2, 0.2), 0.03, 0.62],
          ],
          0.09,
          0.04,
          0x4f9a70,
          5,
        ),
      0.4,
    );
    const eggs = [
      [-0.55, 0.15, 0.3],
      [0.5, 0.3, 0.34],
      [-0.12, 0.62, 0.24],
      [0.42, -0.45, 0.28],
      [-0.4, -0.5, 0.33],
    ];
    eggs.forEach(([x, z, r], i) =>
      s.put({ x, y: 0.08, z, tilt: z * 0.25, roll: -x * 0.25 }, () => {
        const open = variant === 1 && i === 1;
        egg(s, r, tint, C.teal, open);
        if (open) s.at(0, r * 1.55, 0.02, () => alienHead(s, C.green, 0.24));
      }),
    );
  },
  parts: [
    {
      at: [0, 0.1, 0],
      motion: { kind: 'pulse', amount: 0.045, period: 1.8 },
      build(s, { tint }) {
        egg(s, 0.44, tint, C.pink);
      },
    },
  ],
});

// ── The sky (their middle is the origin) ─────────────────────────────────────────────────────────

/** a crater on a ball of radius 1: a rim and a dark floor, r wide, in the direction d */
function pit(s: Sculpt, d: V3, r: number, c: Color, floor: Color = c) {
  s.along([d[0] * 0.8, d[1] * 0.8, d[2] * 0.8], d, () =>
    s.lathe(
      [
        [r * 1.5, -0.08],
        [r * 1.08, 0.27],
        [r * 0.82, 0.28],
        [r * 0.6, 0.225],
      ],
      [tone(c, 1.02), tone(c, 1.16), tone(c, 0.62)],
      { sides: 8, cap: tone(floor, 0.55), base: false },
    ),
  );
}

export const asteroid = model('asteroid', {
  tags: ['asteroid', 'rock', 'sky', 'hazard', 'obstacle', 'flying', 'target'],
  free: true,
  tint: 0x8f80a8,
  variants: 4,
  build(s, { tint, variant, rnd }) {
    const long: V3 = (
      [
        [1, 0.85, 0.95],
        [1.35, 0.75, 0.85],
        [0.8, 0.8, 0.8],
        [1, 0.9, 1],
      ] as V3[]
    )[variant];
    const holes = directions(7, rnd).map((d) => ({
      d,
      w: 0.86 + rnd() * 0.08,
    }));
    const veins = directions(5, rnd);
    const deep = (d: V3) => {
      let k = 0;
      for (const h of holes) k = Math.max(k, (dot(h.d, d) - h.w) / (1 - h.w));
      return Math.max(0, k);
    };
    s.scaled(long, () =>
      globe(s, {
        sides: 12,
        rings: 9,
        r: (d) => {
          const k = deep(d);
          const lump = Math.sin(d[0] * 4 + 1) * Math.cos(d[1] * 3 + d[2] * 2.5) * 0.09;
          return 1 + lump - (k > 0 ? 0.04 : 0);
        },
        color: (d) => {
          if (variant === 3 && veins.some((v) => Math.abs(dot(v, d)) < 0.07)) return C.lava;
          const k = deep(d);
          return tone(tint, k > 0 ? 0.86 : 0.98 + Math.sin(d[0] * 9 + d[1] * 7) * 0.08);
        },
        lit: (d) => variant === 3 && veins.some((v) => Math.abs(dot(v, d)) < 0.07),
      }),
    );
    if (variant !== 2)
      s.scaled(long, () =>
        holes.forEach(({ d, w }, i) =>
          pit(s, d, 0.17 + (w - 0.86) * 2.2 + (i % 3) * 0.05, tint, variant === 3 ? C.rust : tint),
        ),
      );
    // one with crystals in it: worth a shot
    if (variant === 2)
      s.glow(() =>
        holes.forEach(({ d }) =>
          s.along([d[0] * 0.45, d[1] * 0.45, d[2] * 0.45], d, () => {
            gem(s, 0.17, 0.78, C.pink);
            s.put({ x: 0.13, roll: -0.4 }, () => gem(s, 0.11, 0.64, C.violet));
          }),
        ),
      );
  },
});

/** how a planet looks: the colour of a direction, and which of it glows */
interface Surface {
  color: (d: V3) => Color;
  lit?: (d: V3) => boolean;
  /** radius: 1, or with mountains */
  r?: (d: V3) => number;
}
function surfaceOf(variant: number, rnd: () => number): Surface {
  const spots = directions(9, rnd).map((d) => ({ d, w: 0.76 + rnd() * 0.18 }));
  // how far inside a patch a direction is (0: outside)
  const patch = (d: V3, n = spots.length) =>
    spots.slice(0, n).reduce((k, q) => Math.max(k, (dot(q.d, d) - q.w) / (1 - q.w)), 0);
  const wave = (d: V3, f: number) => Math.sin(d[0] * f + 1.7) * Math.cos(d[2] * f + d[1] * f * 0.6);
  switch (variant) {
    case 0: // blue and green, white caps
      return {
        color: (d) =>
          Math.abs(d[1]) > 0.9
            ? C.snow
            : patch(d) > 0.5
              ? C.leaf
              : patch(d) > 0
                ? C.grass
                : wave(d, 6) > 0.72
                  ? C.foam
                  : tone(C.water, 0.95 + wave(d, 3) * 0.08),
        r: (d) => (patch(d) > 0 ? 1.035 : 1),
      };
    case 1: // gas in bands
      return {
        color: (d) =>
          [C.straw, C.orange, C.sand, C.coral, C.straw, C.orange, C.sand, C.gold, C.straw][
            Math.min(8, Math.floor(((d[1] + 1) / 2) * 9))
          ],
      };
    case 2: // the red one
      return {
        color: (d) =>
          d[1] > 0.88
            ? C.snow
            : patch(d) > 0.3
              ? tone(C.mars, 0.68)
              : patch(d) > 0
                ? tone(C.mars, 0.84)
                : tone(C.mars, 1.08 + wave(d, 5) * 0.08),
      };
    case 3: // ice with cracks
      return {
        color: (d) =>
          Math.abs(wave(d, 4)) < 0.1
            ? C.blue
            : patch(d) > 0
              ? C.white
              : tone(C.ice, 0.97 + wave(d, 7) * 0.06),
      };
    case 4: // a crust over fire
      return {
        color: (d) =>
          Math.abs(wave(d, 3.4)) < 0.17
            ? Math.abs(wave(d, 3.4)) < 0.08
              ? C.yellow
              : C.lava
            : tone(0x5a2f4a, 0.9 + patch(d) * 0.35),
        lit: (d) => Math.abs(wave(d, 3.4)) < 0.17,
        r: (d) => (Math.abs(wave(d, 3.4)) < 0.17 ? 0.98 : 1.02),
      };
    case 5: // strange: violet, with a sea that shines
      return {
        color: (d) =>
          patch(d, 5) > 0.15
            ? C.teal
            : patch(d, 5) > 0
              ? 0xc77af0
              : tone(C.violet, 0.9 + wave(d, 5) * 0.12),
        lit: (d) => patch(d, 5) > 0.15,
      };
    default: // a moon
      return {
        color: (d) =>
          tone(C.moon, patch(d) > 0.45 ? 0.68 : patch(d) > 0 ? 0.84 : 1 + wave(d, 6) * 0.06),
        r: (d) => 1 - Math.min(0.05, patch(d) * 0.12),
      };
  }
}

export const planet = model('planet', {
  tags: ['planet', 'moon', 'sky', 'landmark', 'orbit', 'board', 'golf', 'background'],
  free: true,
  variants: 7,
  build(s, { variant }) {
    if (variant === 1)
      s.put({ tilt: 0.42, roll: 0.24 }, () => {
        for (const [a, b, c] of [
          [1.28, 1.5, C.sand],
          [1.54, 1.82, C.coral],
          [1.86, 2.0, C.straw],
        ] as const)
          washer(s, a, b, c, { sides: 28, both: true });
      });
    // a little moon beside the blue one
    if (variant === 0)
      s.at(1.35, 0.62, 0.3, () =>
        globe(s, {
          sides: 7,
          rings: 5,
          r: () => 0.17,
          color: (d) => tone(C.moon, 1 - Math.abs(d[0]) * 0.15),
        }),
      );
  },
  parts: [
    {
      motion: { kind: 'spin', speed: 0.12 },
      build(s, { variant, rnd }) {
        const { color, lit, r = () => 1 } = surfaceOf(variant, rnd);
        // bands need even rows, continents small triangles
        if (variant === 1)
          s.lathe(
            bands(),
            [C.straw, C.orange, C.sand, C.coral, C.straw, C.orange, C.sand, C.gold, C.straw],
            { sides: 16 },
          );
        else globe(s, { sides: 18, rings: 13, r, color, lit });
        if (variant === 6)
          directions(9, rnd).forEach((d, i) => pit(s, d, [0.3, 0.14, 0.2][i % 3], C.moon));
        if (variant === 2)
          directions(5, rnd).forEach((d, i) => pit(s, d, [0.13, 0.2][i % 2], C.mars));
        if (variant === 1)
          s.glow(() =>
            s.put({ y: -0.32, turn: 0.4 }, () =>
              s.at(0, 0, 0.93, () =>
                s.scaled([1.7, 1, 0.6], () => s.ball(0.14, C.red, { sides: 8, rings: 5 })),
              ),
            ),
          );
      },
    },
  ],
});
const bands = (): V2[] =>
  Array.from({ length: 10 }, (_, i) => {
    const a = -Math.PI / 2 + (i / 9) * Math.PI;
    return [i % 9 ? Math.cos(a) : 0, Math.sin(a)];
  });

export const smallSun = model('small-sun', {
  tags: ['sun', 'star', 'sky', 'glow', 'light', 'hazard', 'background'],
  free: true,
  tint: C.yellow,
  build(s, { tint }) {
    s.glow(() =>
      globe(s, {
        sides: 14,
        rings: 10,
        r: () => 1,
        color: (d) => {
          const k = Math.sin(d[0] * 5 + d[1] * 4) * Math.cos(d[2] * 6 - d[1] * 2);
          return k > 0.45
            ? tone(mixColor(tint, C.white, 0.6), 1)
            : k < -0.4
              ? mixColor(tint, C.orange, 0.7)
              : tint;
        },
      }),
    );
  },
  parts: [0, 1].map((k) => ({
    motion: [
      { kind: 'spin', axis: k ? 'y' : 'z', speed: k ? -0.16 : 0.2 },
      { kind: 'pulse', amount: 0.05, period: 2.2, phase: k * 0.5 },
    ],
    build(s, { rnd }) {
      // tongues of fire all round, in two sets that turn against each other
      s.glow(() =>
        directions(k ? 16 : 13, rnd).forEach((d, i) =>
          s.along([d[0] * 0.9, d[1] * 0.9, d[2] * 0.9], d, () => {
            const h = 0.4 + (i % 3) * 0.12;
            const c = k ? C.lava : C.orange;
            const [a, b] = [0.17, 0.02];
            const base: V3[] = [
              [-a, 0, b],
              [0, 0, a],
              [a, 0, -b],
              [0, 0, -a],
            ];
            base.forEach((q, e) =>
              s.poly([q, base[(e + 1) % 4], [0.05, h, 0]], tone(c, 1.12 - e * 0.1)),
            );
          }),
        ),
      );
    },
  })),
});

export const meteor = model('meteor', {
  tags: ['meteor', 'comet', 'fire', 'hazard', 'weapon', 'sky', 'flying', 'projectile'],
  free: true,
  variants: 2,
  build(s, { variant, rnd }) {
    // it falls towards +z and down: the tail points up and back; variant 1 is a comet of ice
    const [hot, mid, cool] = variant ? [C.white, C.foam, C.cyan] : [C.yellow, C.orange, C.red];
    const veins = directions(4, rnd);
    const vein = (d: V3) => veins.some((v) => Math.abs(dot(v, d)) < 0.1);
    globe(s, {
      sides: 9,
      rings: 7,
      r: (d) => 0.5 * (1 + Math.sin(d[0] * 5) * Math.cos(d[2] * 4 + d[1] * 3) * 0.12),
      color: (d) => (vein(d) ? hot : tone(variant ? C.ice : 0x5a3f58, 0.95 + d[1] * 0.1)),
      lit: vein,
    });
    s.along([0, 0, 0], [0, 0.75, -1], () =>
      s.glow(() => {
        const tail = (r: number, y0: number, len: number, c: Color, x = 0, z = 0) =>
          s.at(x, 0, z, () =>
            s.lathe(
              [
                [r, y0],
                [r * 0.86, y0 + len * 0.3],
                [r * 0.4, y0 + len * 0.68],
                [0, y0 + len],
              ],
              [tone(c, 1.12), c, tone(c, 0.86)],
              { sides: 8, base: false },
            ),
          );
        tail(0.5, 0.08, 1.4, hot);
        tail(0.4, 0.3, 2.2, mid, 0.14, 0.1);
        tail(0.34, 0.25, 2.7, cool, -0.15, -0.1);
        tail(0.24, 0.2, 1.9, mid, -0.05, 0.3);
      }),
    );
    s.glow(() => {
      for (let i = 0; i < 5; i++)
        s.put({ x: (rnd() - 0.5) * 1.1, y: 1 + rnd() * 1.1, z: -1.4 - rnd() * 1.3 }, () =>
          gem(s, 0.06, 0.16, i % 2 ? hot : cool, 4),
        );
    });
  },
});

export const spaceStar = model('space-star', {
  tags: ['star', 'sky', 'glow', 'background', 'loot', 'collect'],
  free: true,
  tint: C.yellow,
  variants: 3,
  build() {},
  parts: [
    {
      motion: { kind: 'pulse', amount: 0.14, period: 2.4 },
      build(s, { tint, variant, range }) {
        s.glow(() => {
          if (variant === 2) {
            // a handful of far ones, for the background
            for (let i = 0; i < 12; i++) {
              const r = range(0.025, 0.065);
              const c = i % 4 ? C.white : i % 8 ? C.pink : C.cyan;
              s.at(range(-2, 2), range(-1.3, 1.3), range(-0.6, 0.6), () =>
                s.lathe(
                  [
                    [0, -r * 1.4],
                    [r, 0],
                    [0, r * 1.4],
                  ],
                  [tone(c, 0.8), c],
                  { sides: 4 },
                ),
              );
            }
            return;
          }
          const k = variant ? 0.62 : 0.28;
          const points = variant ? 5 : 4;
          const line = star(0.5, k * 0.9, points);
          // a star with a ridge on both sides
          for (const side of [1, -1])
            for (let i = 0; i < line.length; i++) {
              const [a, b] = [line[i], line[(i + 1) % line.length]];
              const pts = [
                [0, 0, side * 0.17],
                [...b, 0],
                [...a, 0],
              ];
              s.poly(
                side > 0 ? pts : pts.reverse(),
                tone(i % 2 ? tint : mixColor(tint, C.white, 0.45), i % 2 ? 0.86 : 1),
              );
            }
        });
      },
    },
  ],
});

export const blackHole = model('black-hole', {
  tags: ['black-hole', 'sky', 'hazard', 'landmark', 'gravity', 'glow'],
  free: true,
  build(s) {
    s.glow(() => {
      // truly dark, whatever the light, in a halo of bent light
      s.ball(0.95, 0x05020a, { sides: 16, rings: 10 });
      s.tilt(Math.PI / 2, () => {
        washer(s, 1.0, 1.12, C.white, { sides: 24, both: true });
        washer(s, 1.12, 1.26, C.orange, { sides: 24, both: true });
      });
    });
  },
  parts: [0, 1].map((k) => ({
    motion: { kind: 'spin', speed: k ? 0.9 : 0.5 },
    build(s) {
      s.glow(() => {
        const n = 30;
        const rows = k ? [1.12, 1.34, 1.6] : [1.6, 1.95, 2.35, 2.8];
        const cols = k ? [C.white, C.yellow, C.orange] : [C.orange, C.pink, C.violet, C.purple];
        for (let q = 0; q + 1 < rows.length; q++)
          for (let i = 0; i < n; i++) {
            // spiral arms: brighter and darker shares, the outer edge in tatters
            const arm = ((i + q * 3) % 10) / 10;
            if (!k && q === 2 && arm > 0.55) continue;
            const c = tone(mixColor(cols[q], cols[q + 1], arm), 1.05 - arm * 0.15);
            const p = (j: number, r: number): V3 => {
              const a = (j / n) * TAU - r * 0.5;
              return [Math.sin(a) * r, (r - 1.1) * 0.09, Math.cos(a) * r];
            };
            const pts = [
              p(i, rows[q + 1]),
              p(i + 1, rows[q + 1]),
              p(i + 1, rows[q]),
              p(i, rows[q]),
            ];
            s.poly(pts, c);
            s.poly([...pts].reverse(), tone(c, 0.9));
          }
      });
    },
  })),
});

export const wormhole = model('wormhole', {
  tags: ['portal', 'gate', 'teleport', 'goal', 'landmark', 'glow'],
  // no `solid`: one walks into it
  tint: C.violet,
  build(s, { tint }) {
    const R = 2;
    s.block(2.4, 0.4, 1.8, C.slate, { bevel: 0.1, top: C.steel });
    s.at(0, 0, 1.15, () => s.wedge(1.8, 0.38, 0.6, C.slate, C.steel));
    s.at(0, 0, -1.15, () => s.turn(Math.PI, () => s.wedge(1.8, 0.38, 0.6, C.slate, C.steel)));
    s.at(0, R + 0.35, 0, () => {
      s.tilt(Math.PI / 2, () => {
        s.lathe(
          [
            [R - 0.28, -0.3],
            [R + 0.12, -0.36],
            [R + 0.32, 0],
            [R + 0.12, 0.36],
            [R - 0.28, 0.3],
            [R - 0.28, -0.3],
          ],
          [C.steel, C.lilac, C.lilac, C.silver, C.slate],
          { sides: 20, cap: false, base: false },
        );
      });
      // clamps with lamps
      for (let i = 0; i < 8; i++)
        s.roll(((i + 0.5) / 8) * TAU, () =>
          s.at(0, R - 0.36, 0, () => {
            s.block(0.44, 0.78, 0.9, C.coal, { bevel: 0.1, top: C.slate });
            s.glow(() => {
              for (const z of [0, Math.PI])
                s.turn(z, () => s.panel(0.2, 0.36, tint, { y: 0.2, z: 0.465 }));
            });
          }),
        );
    });
  },
  parts: [
    {
      at: [0, 2.35, 0],
      motion: { kind: 'spin', axis: 'z', speed: -0.8 },
      build(s, { tint }) {
        // a whirl: spiral arms that sink towards the middle, on both sides
        s.glow(() => {
          const [n, m] = [20, 5];
          const p = (i: number, k: number, side: number): V3 => {
            const f = k / m;
            const r = 1.74 * (1 - f) ** 0.9;
            const a = (i / n) * TAU + f * 1.7;
            return [Math.cos(a) * r, Math.sin(a) * r, side * (0.03 + 0.2 * (1 - f))];
          };
          const ramp = [tone(tint, 0.5), tone(tint, 0.85), C.blue, C.cyan, C.white];
          for (const side of [1, -1])
            for (let k = 0; k < m; k++)
              for (let i = 0; i < n; i++) {
                const arm = (i % 5) / 5;
                const c = tone(ramp[k], k === m - 1 ? 1 : arm < 0.25 ? 1.45 : 1.02 - arm * 0.45);
                const quad = [
                  p(i, k, side),
                  p(i + 1, k, side),
                  p(i + 1, k + 1, side),
                  p(i, k + 1, side),
                ];
                if (k === m - 1) quad.pop();
                s.poly(side > 0 ? quad : quad.reverse(), c);
              }
        });
      },
    },
  ],
});

// ── Machines ─────────────────────────────────────────────────────────────────────────────────────

export const plasmaGenerator = model('plasma-generator', {
  tags: ['generator', 'reactor', 'energy', 'machine', 'objective', 'glow'],
  solid: { r: 1, h: 2.7 },
  tint: C.pink,
  build(s, { tint }) {
    s.lathe(
      [
        [1.1, 0],
        [1.1, 0.3],
        [0.85, 0.5],
        [0.7, 0.62],
      ],
      [C.slate, C.steel, C.silver],
      { sides: 12, cap: C.coal },
    );
    s.at(0, 2.05, 0, () =>
      s.lathe(
        [
          [0.7, 0],
          [0.85, 0.12],
          [0.85, 0.34],
          [0.4, 0.62],
        ],
        [C.coal, C.steel, C.silver],
        { sides: 12, cap: C.orange },
      ),
    );
    s.ring(
      3,
      0.84,
      () => {
        s.block(0.2, 2.0, 0.2, C.slate, { y: 0.3 });
        s.block(0.24, 0.5, 0.26, C.orange, { y: 0.95, bevel: 0.05 });
      },
      Math.PI / 3,
    );
    // the pillar of plasma, hot in the middle
    s.glow(() => {
      s.lathe(
        [
          [0.5, 0.62],
          [0.3, 0.95],
          [0.42, 1.35],
          [0.28, 1.75],
          [0.5, 2.05],
        ],
        [tone(tint, 0.85), tone(tint, 1.25), tone(tint, 1.05), tone(tint, 0.8)],
        { sides: 10, cap: false, base: false },
      );
      s.ring(3, 1.115, () => s.panel(0.4, 0.12, C.cyan, { y: 0.09, z: -0.03 }));
    });
    // thick cables
    s.mirror(() =>
      hose(
        s,
        [
          [0.85, 0.4, -0.3],
          [1.25, 0.3, -0.35],
          [1.35, 0.06, -0.1],
          [1.3, 0.06, 0.4],
        ],
        0.09,
        0.09,
        C.dark,
        6,
      ),
    );
  },
  parts: [0, 1, 2].map((i) => ({
    at: [0, 1.35, 0],
    motion: [
      { kind: 'bob', height: 0.5, period: 3, phase: i / 3 },
      { kind: 'spin', speed: 1.5 },
    ],
    build(s) {
      s.torus(0.6, 0.055, C.gold, { sides: 12, tube: 5, y: 0 });
      s.glow(() => s.ring(4, 0.65, () => s.ball(0.075, C.cyan, { sides: 5, rings: 4 })));
    },
  })),
});

export const shieldGenerator = model('shield-generator', {
  tags: ['shield', 'energy', 'machine', 'defence', 'powerup', 'objective', 'glow'],
  solid: { r: 0.6, h: 1.4 },
  tint: C.cyan,
  variants: 2,
  build(s, { tint }) {
    s.lathe(
      [
        [0.75, 0],
        [0.7, 0.2],
        [0.42, 0.42],
        [0.34, 0.8],
        [0.48, 0.95],
      ],
      [C.slate, C.steel, HULL, C.slate],
      { sides: 10, cap: C.coal },
    );
    s.ring(
      4,
      0.6,
      () => {
        s.block(0.24, 0.5, 0.3, C.orange, { bevel: 0.06 });
        s.beam([0, 0.45, 0], [0, 1.25, -0.22], 0.09, C.steel);
      },
      TAU / 8,
    );
    s.glow(() => {
      s.at(0, 0.24, 0, () =>
        s.lathe(
          [
            [0.7, 0],
            [0.63, 0.06],
          ],
          tint,
          { sides: 10, cap: false, base: false },
        ),
      );
      s.at(0, 1.22, 0, () => s.ball(0.27, tint, { sides: 9, rings: 6 }));
      s.at(-0.1, 1.36, 0.2, () => s.ball(0.06, C.white, { sides: 5, rings: 4 }));
    });
  },
  parts: [
    {
      at: [0, 0.05, 0],
      motion: [
        { kind: 'pulse', amount: 0.035, period: 1.6 },
        { kind: 'spin', speed: 0.25 },
      ],
      build(s, { tint, variant }) {
        // the shield: a net of light one can look through (variant 1: switched off)
        if (variant) return;
        s.glow(() =>
          glassDome(s, 2.1, {
            sides: 12,
            rings: 4,
            every: 1,
            wide: 0.045,
            rib: tint,
            glass: tone(tint, 0.36),
            shine: false,
          }),
        );
      },
    },
    {
      at: [0, 1.22, 0],
      motion: [
        { kind: 'spin', speed: 2 },
        { kind: 'pulse', amount: 0.08, period: 1.6 },
      ],
      build(s) {
        s.tilt(0.4, () => s.torus(0.42, 0.04, C.yellow, { sides: 12, tube: 4, y: 0 }));
      },
    },
  ],
});

export const forceGate = model('force-gate', {
  tags: ['gate', 'door', 'laser', 'barrier', 'hazard', 'energy', 'glow', 'modular'],
  // blocks while it is closed; for variant 1 (open) only the posts at x = ±1.6 stand in the way
  solid: { w: 3.6, d: 0.5, h: 2.6 },
  tint: C.pink,
  variants: 2,
  build(s, { tint }) {
    s.mirror(() =>
      s.at(1.6, 0, 0, () => {
        s.block(0.7, 0.26, 0.9, C.slate, { bevel: 0.06, top: C.steel });
        s.block(0.42, 2.2, 0.5, HULL, { y: 0.24, bevel: 0.05, top: C.silver });
        s.block(0.46, 0.2, 0.54, C.orange, { y: 1.9 });
        s.block(0.12, 1.9, 0.36, C.coal, { x: -0.2, y: 0.4 });
        s.at(0, 2.44, 0, () => s.cyl(0.2, 0.2, C.slate, { top: 0.12, sides: 8 }));
        s.glow(() => {
          s.at(0, 2.62, 0, () => s.dome(0.13, tint, { sides: 7, rings: 2 }));
          for (const z of [0, Math.PI])
            s.turn(z, () => s.panel(0.12, 1.1, tint, { y: 0.6, z: 0.262 }));
        });
      }),
    );
    // the sill
    s.block(2.5, 0.07, 0.6, C.slate, { top: C.coal });
  },
  parts: [0, 1, 2, 3, 4].map((i) => ({
    at: [0, 0.5 + i * 0.4, 0],
    motion: { kind: 'bob', height: 0.04, period: 0.9, phase: i * 0.2 },
    build(s, { tint, variant }) {
      // variant 1 is open
      if (variant) return;
      s.glow(() => {
        s.at(-1.34, 0, 0, () =>
          s.cyl(0.055, 2.68, i % 2 ? tint : tone(tint, 1.35), { axis: 'x', sides: 6 }),
        );
        s.mirror(() => s.at(1.32, 0, 0, () => s.ball(0.1, C.white, { sides: 6, rings: 4 })));
      });
    },
  })),
});

export const laserTurret = model('laser-turret', {
  tags: ['turret', 'weapon', 'laser', 'defence', 'enemy', 'tower', 'team'],
  solid: { r: 0.7, h: 1.8 },
  tint: C.red,
  build(s, { tint }) {
    s.lathe(
      [
        [0.85, 0],
        [0.85, 0.2],
        [0.55, 0.45],
        [0.42, 0.85],
      ],
      [C.slate, C.steel, HULL],
      { sides: 8, cap: C.slate },
    );
    s.ring(4, 0.72, () => s.block(0.3, 0.28, 0.34, tint, { bevel: 0.06 }), 0);
    s.at(0, 0.85, 0, () => s.cyl(0.36, 0.1, C.coal, { sides: 10 }));
  },
  parts: [
    {
      at: [0, 0.95, 0],
      motion: { kind: 'sway', axis: 'y', angle: 0.7, period: 6 },
      build(s, { tint }) {
        s.block(0.9, 0.62, 1.0, HULL, { bevel: 0.16, top: C.silver, z: -0.12 });
        s.block(0.94, 0.14, 1.04, tint, { y: 0.16, z: -0.12 });
        s.mirror(() =>
          s.at(0.25, 0.34, 0.3, () => {
            s.cyl(0.13, 0.5, C.slate, { axis: 'z', sides: 8 });
            s.at(0, 0, 0.45, () => s.cyl(0.075, 0.75, C.steel, { axis: 'z', sides: 7 }));
            s.glow(() => {
              for (const z of [0.6, 0.78, 0.96])
                s.at(0, 0, z, () => s.cyl(0.115, 0.07, tint, { axis: 'z', sides: 8 }));
              s.at(0, 0, 1.22, () => s.ball(0.085, C.white, { sides: 6, rings: 4 }));
            });
          }),
        );
        s.at(0, 0.62, -0.1, () => {
          s.cyl(0.2, 0.12, C.slate, { sides: 8 });
          s.glow(() => s.at(0, 0.12, 0, () => s.dome(0.15, tint, { sides: 8 })));
        });
        s.at(0, 0.1, -0.66, () => {
          s.block(0.5, 0.36, 0.16, C.slate, { bevel: 0.05 });
          s.turn(Math.PI, () => s.glow(() => s.panel(0.3, 0.08, C.yellow, { y: 0.12, z: 0.09 })));
        });
        s.at(0, 0.14, 0.4, () => s.glow(() => s.panel(0.16, 0.16, C.yellow, { y: 0.2, z: 0.012 })));
      },
    },
  ],
});

export const teleporter = model('teleporter', {
  tags: ['teleporter', 'pad', 'portal', 'spawn', 'goal', 'machine', 'glow'],
  tint: C.teal,
  build(s, { tint }) {
    s.lathe(
      [
        [1.2, 0],
        [1.2, 0.14],
        [1.05, 0.24],
      ],
      [C.slate, C.steel],
      { sides: 12, cap: C.coal },
    );
    s.glow(() => {
      washer(s, 0.78, 0.92, tint, { y: 0.258 });
      washer(s, 0, 0.42, tone(tint, 0.6), { y: 0.258 });
      washer(s, 0, 0.22, C.white, { y: 0.272 });
    });
    // three horns that bend over the pad
    s.ring(
      3,
      0,
      () => {
        hose(
          s,
          [
            [0, 0.05, 1.12],
            [0, 0.9, 1.3],
            [0, 1.75, 1.15],
            [0, 2.3, 0.72],
          ],
          0.17,
          0.08,
          (i) => [C.steel, HULL, C.silver][i],
          7,
        );
        s.glow(() => s.at(0, 2.33, 0.68, () => s.ball(0.13, tint, { sides: 7, rings: 5 })));
        s.block(0.44, 0.3, 0.4, C.orange, { z: 1.14, bevel: 0.07 });
      },
      Math.PI,
    );
  },
  parts: [0, 1, 2].map((i) => ({
    at: [0, 1.15, 0],
    motion: { kind: 'bob', height: 0.75, period: 2.4, phase: i / 3 },
    build(s, { tint }) {
      s.glow(() => s.torus(0.62, 0.035, i === 1 ? C.white : tint, { sides: 14, tube: 4, y: 0 }));
    },
  })),
});

export const rocketFuel = model('rocket-fuel', {
  tags: ['tank', 'fuel', 'explosive', 'cover', 'machine', 'base'],
  solid: { r: 0.9, h: 2 },
  tint: C.orange,
  variants: 2,
  build(s, { tint, variant }) {
    if (variant === 0) {
      // a ball on legs
      s.ring(
        4,
        0.72,
        () => {
          s.block(0.14, 1.0, 0.14, C.slate);
          s.block(0.3, 0.08, 0.3, C.coal);
        },
        TAU / 8,
      );
      s.at(0, 1.2, 0, () => {
        s.ball(0.95, HULL, { sides: 12, rings: 8 });
        s.lathe(
          [
            [0.96, -0.14],
            [0.98, 0],
            [0.96, 0.14],
          ],
          tint,
          { sides: 12, cap: false, base: false },
        );
        s.at(0, 0.9, 0, () => {
          s.cyl(0.26, 0.16, C.steel, { sides: 8 });
          s.at(0, 0.16, 0, () => s.torus(0.2, 0.04, C.red, { sides: 8, tube: 4 }));
        });
      });
      hose(
        s,
        [
          [0, 0.4, 0.4],
          [0, 0.25, 0.85],
          [0.3, 0.08, 1.15],
          [0.8, 0.08, 1.2],
        ],
        0.09,
        0.09,
        C.dark,
        6,
      );
      drop(s, 0.36, 0.97, 1.42);
      return;
    }
    // a tank lying on two cradles
    for (const x of [-0.75, 0.75]) s.block(0.3, 0.55, 1.1, C.slate, { x, bevel: 0.05 });
    s.at(0, 0.95, 0, () => {
      s.roll(-Math.PI / 2, () =>
        s.lathe(
          [
            [0.3, -1.45],
            [0.62, -1.25],
            [0.7, -0.95],
            [0.7, -0.3],
            [0.7, 0.3],
            [0.7, 0.95],
            [0.62, 1.25],
            [0.3, 1.45],
          ],
          [C.silver, C.silver, HULL, tint, HULL, C.silver, C.silver],
          { sides: 12, cap: C.steel },
        ),
      );
      s.at(0.55, 0.62, 0, () => {
        s.cyl(0.12, 0.24, C.steel, { sides: 7 });
        s.at(0, 0.22, 0, () => s.torus(0.15, 0.035, C.red, { sides: 8, tube: 4 }));
      });
    });
    drop(s, 0.26, 0.72, 0.8);
  },
});
/** a flame on a sign: this burns; standing out in front (+z) */
function drop(s: Sculpt, r: number, z: number, y: number) {
  s.at(0, y, z, () => {
    s.roll(Math.PI / 4, () => s.block(r * 1.5, r * 1.5, 0.05, C.yellow, { y: -r * 0.75 }));
    s.extrude(
      [
        [-r * 0.36, -r * 0.35],
        [0, -r * 0.55],
        [r * 0.36, -r * 0.35],
        [r * 0.34, r * 0.1],
        [r * 0.05, r * 0.62],
        [-r * 0.08, r * 0.2],
        [-r * 0.3, r * 0.22],
      ],
      0.09,
      C.red,
    );
  });
}

export const oxygenBottles = model('oxygen-bottles', {
  tags: ['oxygen', 'bottle', 'supply', 'loot', 'health', 'base', 'refill'],
  solid: { w: 1.3, d: 0.6, h: 1.5 },
  tint: C.teal,
  build(s, { tint }) {
    s.block(1.4, 0.14, 0.66, C.slate, { top: C.steel });
    for (const x of [-0.42, 0, 0.42])
      s.at(x, 0.14, 0.02, () => {
        s.lathe(
          [
            [0.17, 0],
            [0.19, 0.05],
            [0.19, 0.55],
            [0.19, 0.78],
            [0.19, 0.95],
            [0.08, 1.12],
          ],
          [tone(tint, 0.8), tint, HULL, tint, tone(tint, 1.15)],
          { sides: 9, cap: C.steel },
        );
        s.at(0, 1.12, 0, () => {
          s.cyl(0.06, 0.12, C.gold, { sides: 6 });
          s.at(0, 0.12, 0, () => s.cyl(0.11, 0.05, C.red, { sides: 7 }));
        });
      });
    s.mirror(() => s.block(0.1, 1.25, 0.1, C.slate, { x: 0.68, y: 0.12, z: -0.2 }));
    s.block(1.46, 0.12, 0.1, C.slate, { y: 1.28, z: -0.2 });
    s.block(1.44, 0.1, 0.06, C.orange, { y: 0.52, z: 0.24 });
    s.mirror(() => s.block(0.07, 0.1, 0.44, tone(C.orange, 0.9), { x: 0.685, y: 0.52, z: 0.0 }));
    s.block(0.44, 0.28, 0.05, C.dark, { y: 0.62, z: 0.25 });
    s.glow(() => s.at(0, 0.66, 0.282, () => s.label('O2', 0.04, C.cyan)));
  },
});

export const cargoContainer = model('cargo-container', {
  tags: ['container', 'box', 'cargo', 'cover', 'loot', 'base', 'stackable'],
  solid: { w: 2, d: 1.6, h: 1.6 },
  tint: C.orange,
  variants: 2,
  build(s, { tint, variant, rnd }) {
    const [w, h, d] = [2, 1.6, 1.6];
    if (variant === 0) s.block(w - 0.1, h - 0.1, d - 0.1, tint, { y: 0.05, top: tone(tint, 1.1) });
    else {
      // open in front: goods inside
      s.block(w - 0.1, h - 0.1, 0.1, tint, { y: 0.05, z: -d / 2 + 0.1 });
      s.block(w - 0.1, 0.1, d - 0.12, C.slate, { y: 0.05 });
      s.block(w - 0.1, 0.1, d - 0.1, tint, { y: h - 0.15, top: tone(tint, 1.1) });
      s.mirror(() => s.block(0.1, h - 0.2, d - 0.12, tint, { x: w / 2 - 0.1, y: 0.1 }));
      s.at(-0.42, 0.15, -0.1, () =>
        s.block(0.6, 0.55, 0.6, C.steel, { bevel: 0.05, top: C.silver }),
      );
      s.at(-0.42, 0.7, -0.15, () =>
        s.turn(0.4, () => s.block(0.42, 0.36, 0.42, C.teal, { bevel: 0.04 })),
      );
      s.at(0.38, 0.15, -0.1, () => {
        s.scaled([1, 0.5, 1], () => s.rock(0.42, 0x4a4066, rnd));
        s.glow(() => {
          s.at(0, 0.1, 0, () => gem(s, 0.15, 0.85, C.pink));
          s.put({ x: 0.16, y: 0.08, roll: -0.5 }, () => gem(s, 0.1, 0.55, C.violet));
          s.put({ x: -0.16, y: 0.08, roll: 0.5 }, () => gem(s, 0.1, 0.5, C.pink));
        });
      });
      s.glow(() => s.panel(1.3, 0.06, C.white, { y: h - 0.24, z: 0.6 }));
      // the flaps lie to the sides
      s.mirror(() =>
        s.put({ x: w / 2 - 0.04, z: d / 2 - 0.04, turn: 1.25 }, () =>
          s.block(0.07, h - 0.2, 0.85, tone(tint, 0.9), { y: 0.1, z: 0.42 }),
        ),
      );
    }
    // the frame with its corners
    for (const x of [-1, 1])
      for (const z of [-1, 1]) {
        s.block(0.18, h, 0.18, C.slate, {
          x: x * (w / 2 - 0.09),
          z: z * (d / 2 - 0.09),
          top: C.steel,
        });
        for (const y of [0, h - 0.26])
          s.block(0.26, 0.26, 0.26, C.steel, {
            x: x * (w / 2 - 0.115),
            z: z * (d / 2 - 0.115),
            y: y + (y ? 0.015 : 0),
            top: C.silver,
          });
      }
    for (const y of [0.0, h - 0.14])
      for (const z of [-1, 1])
        s.block(w - 0.3, 0.14, 0.12, C.slate, { y, z: z * (d / 2 - 0.07), top: C.steel });
    if (variant) return;
    // ribs, a plate with stripes and a lamp
    for (const z of [0, Math.PI])
      s.turn(z, () => {
        for (const x of [-0.6, 0.6])
          s.block(0.16, h - 0.3, 0.06, tone(tint, 0.82), { x, y: 0.15, z: d / 2 - 0.04 });
        s.at(0, 0.5, d / 2 - 0.05, () => {
          s.block(0.78, 0.6, 0.05, C.coal);
          s.at(0, 0.06, 0.04, () => hazard(s, 0.66, 0.18, 4));
          s.glow(() => s.panel(0.5, 0.16, C.cyan, { y: 0.34, z: 0.04 }));
        });
      });
    s.mirror(() => {
      for (const z of [-0.4, 0, 0.4])
        s.block(0.06, h - 0.3, 0.14, tone(tint, 0.82), { x: w / 2 - 0.04, z, y: 0.15 });
    });
  },
});

/** a picture of light: a graph, a map, a warning */
const SCREENS = [
  ['.......#.', '..#...##.', '.###.####', '.########', '#########'],
  ['...###...', '..#...#..', '.#..#..#.', '..#...#..', '...###...'],
  ['....#....', '...###...', '..##.##..', '.#######.', '####.####'],
];

export const controlConsole = model('control-console', {
  tags: ['console', 'computer', 'screen', 'machine', 'objective', 'base', 'glow'],
  solid: { w: 1.8, d: 0.9, h: 1.4 },
  tint: C.cyan,
  variants: 3,
  build(s, { tint, variant }) {
    if (variant === 2) {
      // a tower of blinking lights and turning reels
      s.block(1.3, 2.1, 0.8, C.steel, { bevel: 0.1, top: C.silver });
      s.block(1.4, 0.16, 0.9, C.slate);
      s.at(0, 1.28, 0.4, () => {
        s.block(1.1, 0.62, 0.04, C.dark);
        s.mirror(() =>
          s.at(0.27, 0.31, 0.02, () => {
            s.cyl(0.23, 0.05, C.silver, { axis: 'z', sides: 10 });
            s.disc(0.09, C.slate, { z: 0.062, sides: 6 });
            for (let i = 0; i < 3; i++)
              s.roll((i / 3) * TAU, () => s.panel(0.05, 0.07, C.coal, { y: 0.12, z: 0.064 }));
          }),
        );
      });
      s.at(0, 0.36, 0.4, () => {
        s.block(1.1, 0.78, 0.04, C.dark);
        s.glow(() => {
          for (let x = 0; x < 5; x++)
            for (let y = 0; y < 3; y++) {
              const c = [C.pink, C.yellow, tint, C.green][(x * 3 + y * 5) % 4];
              if ((x + y * 2) % 5)
                s.panel(0.12, 0.12, c, { x: -0.4 + x * 0.2, y: 0.12 + y * 0.21, z: 0.034 });
            }
        });
      });
      return;
    }
    // a desk with a slanted top, screens behind it
    const profile = (w: number, line: V2[], c: Color, side: Color) =>
      s.turn(-Math.PI / 2, () => s.extrude(line, w, side, { side: c, back: side }));
    profile(
      1.7,
      [
        [-0.35, 0],
        [0.3, 0],
        [0.2, 0.5],
        [0.5, 0.74],
        [0.5, 0.84],
        [-0.12, 1.08],
        [-0.35, 1.08],
      ],
      HULL,
      C.steel,
    );
    s.block(1.74, 0.12, 0.72, C.slate, { z: -0.02 });
    // vents in its back
    s.put({ z: -0.35, turn: Math.PI }, () => {
      s.block(1.0, 0.56, 0.03, C.slate, { y: 0.3 });
      for (let i = 0; i < 3; i++) s.block(0.8, 0.08, 0.06, C.coal, { y: 0.38 + i * 0.16 });
    });
    // buttons on the slope (from z 0.5 y 0.84 to z −0.12 y 1.08)
    s.put({ y: 0.84, z: 0.5, tilt: -Math.PI / 2 + 0.37 }, () => {
      s.at(0, 0.06, 0.006, () => s.block(1.5, 0.5, 0.02, C.dark));
      s.glow(() => {
        for (let i = 0; i < 6; i++)
          s.panel(0.11, 0.11, [C.pink, C.yellow, C.green, C.orange, C.cyan, C.violet][i], {
            x: -0.6 + (i % 3) * 0.17,
            y: 0.14 + Math.floor(i / 3) * 0.19,
            z: 0.03,
          });
        s.panel(0.42, 0.32, tint, { x: 0.16, y: 0.13, z: 0.03 });
      });
      // a lever and a big red button
      s.at(0.52, 0.32, 0.02, () => s.cyl(0.11, 0.05, C.yellow, { axis: 'z', sides: 8 }));
      s.glow(() =>
        s.at(0.52, 0.32, 0.07, () => s.cyl(0.075, 0.05, C.red, { axis: 'z', sides: 8 })),
      );
    });
    s.at(0, 1.08, -0.24, () => {
      const big = variant === 1;
      const [w, h] = big ? [1.9, 1.12] : [1.0, 0.7];
      s.block(0.3, 0.2, 0.14, C.slate);
      s.put({ y: 0.12, tilt: -0.1 }, () => {
        s.block(w, h, 0.14, C.slate, { bevel: 0.05, top: C.steel });
        s.glow(() => {
          s.panel(w - 0.16, h - 0.16, mixColor(tint, C.navy, 0.72), { y: 0.08, z: 0.08 });
          const px = (h - 0.3) / 5;
          s.at(big ? -0.36 : 0, 0.15, 0.09, () =>
            s.pixels(SCREENS[big ? 1 : 0], big ? px * 0.62 : px * 0.92, { '#': tint }),
          );
          if (big) {
            s.at(0.45, 0.2, 0.09, () => s.pixels(SCREENS[0], 0.075, { '#': C.pink }));
            s.at(-0.36, 0.76, 0.09, () => s.label('SCAN', 0.035, C.yellow));
            s.panel(0.66, 0.05, C.yellow, { x: 0.45, y: 0.72, z: 0.09 });
            s.panel(0.42, 0.05, C.yellow, { x: 0.33, y: 0.84, z: 0.09 });
          }
        });
      });
      if (!big)
        s.mirror(() =>
          s.put({ x: 0.68, y: 0.02, turn: -0.35 }, () => {
            s.block(0.36, 0.42, 0.12, C.slate, { bevel: 0.04 });
            s.glow(() => s.disc(0.12, C.green, { y: 0.21, z: 0.075, sides: 8 }));
          }),
        );
    });
  },
});

export const holoTable = model('holo-table', {
  tags: ['table', 'hologram', 'screen', 'map', 'machine', 'objective', 'glow'],
  solid: { r: 0.9, h: 1 },
  tint: C.cyan,
  variants: 2,
  build(s, { tint }) {
    s.lathe(
      [
        [0.75, 0],
        [0.7, 0.14],
        [0.36, 0.28],
        [0.36, 0.55],
        [0.98, 0.78],
        [1.05, 0.95],
      ],
      [C.slate, C.steel, C.slate, C.steel, HULL],
      { sides: 8, cap: C.coal },
    );
    s.glow(() => {
      s.lathe(
        [
          [1.062, 0.82],
          [1.055, 0.89],
        ],
        C.orange,
        { sides: 8, cap: false, base: false },
      );
      washer(s, 0.72, 0.8, tint, { y: 0.965, sides: 8 });
      washer(s, 0, 0.3, tint, { y: 0.965, sides: 8 });
      // the light that carries the picture: its far side only
      s.lathe(
        [
          [1.0, 1.75],
          [0.32, 0.97],
        ],
        tone(tint, 0.33),
        { sides: 12, cap: false, base: false },
      );
    });
  },
  parts: [
    {
      at: [0, 1.62, 0],
      motion: [
        { kind: 'spin', speed: 0.6 },
        { kind: 'bob', height: 0.04, period: 3 },
      ],
      build(s, { tint, variant }) {
        s.glow(() => {
          if (!variant) {
            // a planet of light with its ring
            globe(s, {
              sides: 10,
              rings: 7,
              r: () => 0.42,
              color: (d) =>
                tone(
                  tint,
                  Math.sin(d[0] * 5) * Math.cos(d[1] * 4 + d[2] * 3) > 0.15 ? 1 : 0.62 + d[1] * 0.1,
                ),
            });
            s.tilt(0.35, () => washer(s, 0.56, 0.74, C.pink, { sides: 16, both: true }));
          } else {
            // the plan of a ship
            s.put({ y: -0.45 }, () => {
              s.lathe(
                [
                  [0.1, 0.1],
                  [0.2, 0.3],
                  [0.21, 0.55],
                  [0.13, 0.85],
                  [0, 1.1],
                ],
                [tone(tint, 0.6), tint, tone(tint, 0.8), C.pink],
                { sides: 8 },
              );
              fins(
                s,
                4,
                [
                  [0.14, 0.2],
                  [0.4, 0],
                  [0.4, 0.22],
                  [0.18, 0.5],
                ],
                0.04,
                C.pink,
              );
            });
          }
        });
      },
    },
  ],
});

export const robotArm = model('robot-arm', {
  tags: ['robot', 'arm', 'crane', 'machine', 'factory', 'base'],
  solid: { r: 0.7, h: 2.4 },
  tint: C.orange,
  build(s) {
    s.block(1.5, 0.2, 1.5, C.slate, { bevel: 0.06, top: C.steel });
    s.ring(4, 0.76, () => hazard(s, 1.2, 0.13, 6, C.yellow));
    s.at(0, 0.2, 0, () => s.cyl(0.58, 0.24, C.coal, { top: 0.5, sides: 10 }));
  },
  parts: [
    {
      at: [0, 0.44, 0],
      motion: { kind: 'sway', axis: 'y', angle: 0.9, period: 7 },
      build(s, { tint }) {
        s.cyl(0.46, 0.3, tint, { top: 0.4, sides: 10, cap: tone(tint, 0.8) });
        s.mirror(() => s.block(0.14, 0.62, 0.5, tone(tint, 0.9), { x: 0.27, y: 0.2, bevel: 0.08 }));
        const joint = (y: number, z: number, r: number, w: number) =>
          s.at(-w / 2, y, z, () => {
            s.cyl(r, w, C.slate, { axis: 'x', sides: 10, base: C.slate });
            s.at(-0.03, 0, 0, () =>
              s.cyl(r * 0.5, w + 0.06, C.yellow, { axis: 'x', sides: 8, base: C.yellow }),
            );
          });
        joint(0.62, 0, 0.27, 0.62);
        s.beam([0, 0.62, 0], [0, 1.95, -0.42], 0.34, tint, 0.36);
        s.beam([0, 0.95, -0.02], [0, 1.6, -0.22], 0.12, C.steel, 0.4);
        joint(1.95, -0.42, 0.25, 0.56);
        s.beam([0, 1.95, -0.42], [0, 1.98, 0.85], 0.27, tint, 0.28);
        joint(1.98, 0.92, 0.18, 0.42);
        // wrist and claw, with a bit of loot
        s.beam([0, 1.95, 0.92], [0, 1.5, 0.95], 0.2, C.steel);
        s.at(0, 1.42, 0.95, () => {
          s.cyl(0.22, 0.12, C.slate, { sides: 8 });
          s.ring(3, 0.15, () => {
            s.beam([0, 0.02, 0], [0, -0.2, 0.17], 0.09, C.silver);
            s.beam([0, -0.2, 0.17], [0, -0.48, 0.05], 0.08, C.silver);
          });
          s.glow(() => {
            s.at(0, -0.62, 0, () => gem(s, 0.13, 0.48, C.pink));
          });
        });
        hose(
          s,
          [
            [0.2, 0.8, -0.24],
            [0.26, 1.4, -0.56],
            [0.22, 2.12, -0.62],
            [0.18, 2.22, -0.1],
            [0.12, 2.12, 0.4],
          ],
          0.05,
          0.05,
          C.dark,
          5,
        );
      },
    },
  ],
});

export const warningBeacon = model('warning-beacon', {
  tags: ['beacon', 'lamp', 'warning', 'light', 'alarm', 'glow'],
  solid: { r: 0.3, h: 1.4 },
  tint: C.orange,
  build(s, { tint }) {
    s.ring(3, 0, () => {
      s.beam([0, 0.62, 0.06], [0, 0.05, 0.42], 0.09, C.slate);
      s.block(0.16, 0.06, 0.2, C.coal, { z: 0.43 });
    });
    s.at(0, 0.55, 0, () => {
      s.cyl(0.2, 0.3, C.yellow, { sides: 8 });
      s.at(0, 0.3, 0, () => s.cyl(0.3, 0.09, C.slate, { sides: 8, cap: C.coal }));
      s.at(0, 0.86, 0, () => s.cyl(0.29, 0.1, C.slate, { top: 0.16, sides: 8 }));
      s.ring(4, 0.255, () => s.beam([0, 0.38, 0], [0, 0.87, 0], 0.045, C.slate), TAU / 8);
      s.glow(() => s.at(0, 0.39, 0, () => s.cyl(0.13, 0.47, tone(tint, 1.35), { sides: 7 })));
    });
  },
  parts: [
    {
      at: [0, 1.18, 0],
      motion: { kind: 'spin', speed: 4 },
      build(s, { tint }) {
        // two beams that sweep round, a mirror between them
        s.block(0.05, 0.4, 0.34, C.steel, { y: -0.2 });
        s.glow(() =>
          s.mirror(() =>
            s.at(0.12, 0, 0, () =>
              s.cyl(0.13, 0.95, tint, {
                axis: 'x',
                top: 0.26,
                sides: 7,
                cap: tone(tint, 1.3),
                base: tint,
              }),
            ),
          ),
        );
      },
    },
  ],
});

export const spaceBarrier = model('space-barrier', {
  tags: ['barrier', 'cover', 'wall', 'fence', 'warning', 'modular', 'base'],
  solid: { w: 2, d: 0.5, h: 1 },
  tint: C.orange,
  variants: 2,
  build(s, { tint, variant }) {
    s.mirror(() => {
      s.block(0.26, 0.98, 0.42, C.steel, { x: 0.87, bevel: 0.07, top: C.silver });
      s.block(0.36, 0.14, 0.7, C.slate, { x: 0.82 });
    });
    if (variant === 0) {
      s.block(1.5, 0.5, 0.22, HULL, { y: 0.4, bevel: 0.05 });
      for (const side of [0, Math.PI])
        s.turn(side, () => s.at(0, 0.48, 0.115, () => hazard(s, 1.48, 0.3, 6, tint)));
      s.block(1.5, 0.12, 0.14, C.slate, { y: 0.16 });
    } else {
      // thick cover with a slit of light
      s.block(1.52, 1.16, 0.34, HULL, { bevel: 0.1, top: C.silver });
      s.block(1.54, 0.2, 0.38, tint, { y: 0.2 });
      for (const side of [0, Math.PI])
        s.turn(side, () => {
          s.at(0, 0.62, 0.172, () => {
            s.block(1.1, 0.24, 0.02, C.dark);
            s.glow(() => s.panel(0.96, 0.1, C.cyan, { y: 0.07, z: 0.024 }));
          });
        });
    }
  },
  parts: [1, -1].map((k) => ({
    at: [0.87 * k, 0.98, 0] as V3,
    motion: { kind: 'blink', period: 1, on: 0.5, phase: k > 0 ? 0 : 0.5 },
    build: (s: Sculpt) => s.glow(() => s.dome(0.12, C.yellow, { sides: 7, rings: 2 })),
  })),
});

export const spaceLamp = model('space-lamp', {
  tags: ['lamp', 'light', 'night', 'base', 'glow', 'street'],
  solid: { r: 0.25, h: 3 },
  tint: C.cyan,
  variants: 3,
  build(s, { tint, variant }) {
    if (variant === 0) {
      // a swan neck
      s.cyl(0.32, 0.2, C.slate, { top: 0.22, sides: 8, cap: C.steel });
      hose(
        s,
        [
          [0, 0.15, 0],
          [0, 1.6, 0],
          [0, 2.5, 0.08],
          [0, 2.95, 0.45],
          [0, 2.92, 0.85],
        ],
        0.1,
        0.07,
        (i) => (i ? HULL : C.steel),
        7,
      );
      s.block(0.24, 0.34, 0.24, C.orange, { y: 0.7, bevel: 0.05 });
      s.at(0, 2.72, 0.9, () => {
        s.at(0, 0.02, 0, () => s.cyl(0.42, 0.24, HULL, { top: 0.14, sides: 10, base: false }));
        s.glow(() =>
          s.at(0, 0.03, 0, () =>
            s.scaled([1, 0.55, 1], () => s.ball(0.33, tint, { sides: 9, rings: 6 })),
          ),
        );
      });
    } else if (variant === 1) {
      // a post for paths, knee high
      s.cyl(0.24, 0.12, C.slate, { sides: 8 });
      s.at(0, 0.12, 0, () => s.cyl(0.15, 0.55, HULL, { sides: 8 }));
      s.glow(() => s.at(0, 0.67, 0, () => s.cyl(0.14, 0.2, tint, { sides: 8 })));
      s.at(0, 0.87, 0, () => s.cyl(0.22, 0.14, C.steel, { top: 0.1, sides: 8 }));
    } else {
      // a mast with rings of light
      s.lathe(
        [
          [0.42, 0],
          [0.36, 0.25],
          [0.14, 0.45],
          [0.1, 3.3],
        ],
        [C.slate, C.steel, HULL],
        { sides: 8, cap: C.steel },
      );
      for (const [y, r] of [
        [2.3, 0.52],
        [2.72, 0.42],
        [3.1, 0.3],
      ]) {
        s.ring(3, 0, () => s.block(0.07, 0.07, r, C.slate, { y: y - 0.035, z: r / 2 }));
        s.glow(() => s.torus(r, 0.075, tint, { sides: 12, tube: 5, y }));
      }
      s.glow(() => s.at(0, 3.42, 0, () => s.ball(0.17, C.white, { sides: 7, rings: 5 })));
    }
  },
});

export const drillRig = model('drill-rig', {
  tags: ['drill', 'mine', 'machine', 'resource', 'landmark', 'objective', 'base'],
  solid: { w: 2.4, d: 2.4, h: 5 },
  tint: C.yellow,
  variants: 2,
  build(s, { tint, variant, rnd, range }) {
    // the dirt of the moon, or of Mars
    const dirt = variant ? C.mars : C.moon;
    const corner = (i: number, y: number): V3 => {
      const a = ((i + 0.5) / 4) * TAU;
      const r = 1.75 - (y / 4) * 1.15;
      return [Math.sin(a) * r, y, Math.cos(a) * r];
    };
    for (let i = 0; i < 4; i++) {
      s.beam(corner(i, 0), corner(i, 4), 0.17, tint);
      const f = corner(i, 0);
      s.block(0.5, 0.14, 0.5, C.slate, { x: f[0], z: f[2], top: C.steel });
      for (const [y0, y1] of [
        [1.35, 2.7],
        [2.7, 4.0],
      ]) {
        s.beam(corner(i, y0), corner(i + 1, y1), 0.08, C.slate);
        s.beam(corner(i, y0), corner(i + 1, y0), 0.1, tone(tint, 0.85));
      }
    }
    // the head with its motor
    s.at(0, 3.95, 0, () => {
      s.block(1.1, 0.18, 1.1, C.slate, { top: C.steel });
      s.block(0.72, 0.62, 0.72, HULL, { y: 0.18, bevel: 0.1, top: C.silver });
      s.at(0.5, 0.45, 0, () => s.cyl(0.2, 0.3, C.orange, { axis: 'x', sides: 8 }));
      s.glow(() => s.at(0, 0.8, 0, () => s.dome(0.15, C.red, { sides: 7 })));
    });
    // the hole and what came out of it
    rim(
      s,
      [
        [1.15, 0],
        [0.85, 0.24],
        [0.6, 0.3],
        [0.42, 0.1],
      ],
      9,
      [dirt, tone(dirt, 1.08), tone(dirt, 0.7), C.dark],
      rnd,
      0.09,
    );
    s.glow(() => {
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU + 0.4;
        s.put({ x: Math.sin(a) * 0.9, y: 0.12, z: Math.cos(a) * 0.9, turn: a, tilt: 0.4 }, () =>
          gem(s, 0.08, range(0.2, 0.36), C.cyan),
        );
      }
    });
    // the switch box in front
    s.at(1.0, 0, 1.25, () => {
      s.block(0.5, 0.95, 0.36, C.steel, { bevel: 0.05, top: C.silver });
      s.glow(() => {
        s.panel(0.32, 0.2, C.green, { y: 0.6, z: 0.192 });
        s.panel(0.12, 0.12, C.red, { y: 0.36, z: 0.192 });
      });
    });
  },
  parts: [
    {
      at: [0, 0.25, 0],
      motion: [
        { kind: 'spin', speed: 5 },
        { kind: 'slide', to: [0, 0.85, 0], period: 7 },
      ],
      build(s) {
        s.lathe(
          [
            [0.02, -0.15],
            [0.3, 0.35],
            [0.24, 0.42],
            [0.36, 0.8],
            [0.18, 0.86],
          ],
          [C.steel, C.slate, C.steel, C.slate],
          { sides: 7, cap: C.coal },
        );
        s.at(0, 0.85, 0, () => s.cyl(0.12, 2.5, C.silver, { sides: 6 }));
        // the screw
        for (let i = 0; i < 9; i++)
          s.put({ y: 0.95 + i * 0.14, turn: i * 0.95 }, () => s.block(0.5, 0.08, 0.16, C.orange));
      },
    },
  ],
});

// ── Small things ─────────────────────────────────────────────────────────────────────────────────

export const spaceHelmet = model('space-helmet', {
  tags: ['helmet', 'loot', 'item', 'astronaut', 'hat', 'collect'],
  tint: C.orange,
  build(s, { tint }) {
    s.at(0, 0.38, 0, () => helmet(s, 0.36, HULL, tint));
  },
});

export const rayGun = model('ray-gun', {
  tags: ['weapon', 'gun', 'retro', 'loot', 'item', 'powerup'],
  free: true,
  tint: C.red,
  build() {},
  parts: [
    {
      // floats and turns like loot does
      at: [0, 0.45, 0],
      motion: [
        { kind: 'spin', speed: 1 },
        { kind: 'bob', height: 0.07, period: 2.2 },
      ],
      build: (s, { tint }) =>
        s.put({ scale: 1.25, turn: Math.PI / 2 }, () =>
          s.at(0, -0.2, -0.1, () => rayGunShape(s, tint)),
        ),
    },
  ],
});

export const rayGunRack = model('ray-gun-rack', {
  tags: ['weapon', 'rack', 'gun', 'armory', 'loot', 'retro', 'base'],
  solid: { w: 1.5, d: 0.5, h: 1.8 },
  build(s) {
    s.block(1.6, 0.16, 0.62, C.slate, { top: C.steel });
    s.block(1.5, 1.65, 0.14, C.steel, { y: 0.14, z: -0.16, bevel: 0.05, top: C.silver });
    s.block(1.34, 1.36, 0.02, C.dark, { y: 0.3, z: -0.085 });
    s.mirror(() => s.block(0.12, 1.72, 0.26, HULL, { x: 0.74, y: 0.14, z: -0.12 }));
    s.glow(() => {
      s.panel(1.1, 0.07, C.cyan, { y: 1.55, z: -0.06 });
    });
    (
      [
        [1.06, C.red, C.cyan],
        [0.66, C.violet, C.green],
        [0.26, C.orange, C.pink],
      ] as const
    ).forEach(([y, c, beam]) =>
      s.at(-0.24, y, 0.05, () => {
        for (const x of [0.02, 0.46]) s.block(0.07, 0.07, 0.26, C.silver, { x, y: 0.14, z: -0.06 });
        s.put({ x: -0.06, y: -0.06, z: 0.03, turn: Math.PI / 2, scale: 1.4 }, () =>
          rayGunShape(s, c, beam),
        );
      }),
    );
  },
});

export const serviceDroid = model('service-droid', {
  tags: ['robot', 'droid', 'figure', 'npc', 'funny', 'helper', 'retro'],
  solid: { r: 0.4, h: 1.5 },
  tint: C.teal,
  variants: 2,
  build(s, { tint, variant }) {
    // one wheel, a barrel of a body, a screen for a face
    s.at(0, 0.24, 0, () => wheel(s, 0.24, 0.24, C.silver));
    s.mirror(() => s.block(0.08, 0.36, 0.2, C.slate, { x: 0.2, y: 0.22 }));
    s.at(0, 0.5, 0, () =>
      s.lathe(
        [
          [0.24, 0],
          [0.36, 0.14],
          [0.38, 0.42],
          [0.26, 0.58],
        ],
        [C.slate, HULL, tint],
        { sides: 10, cap: C.slate },
      ),
    );
    s.at(0, 0.66, 0.33, () => {
      s.block(0.32, 0.2, 0.08, C.coal);
      s.glow(() => {
        [C.pink, C.yellow, C.green].forEach((c, i) =>
          s.panel(0.07, 0.1, c, { x: -0.1 + i * 0.1, y: 0.05, z: 0.052 }),
        );
      });
    });
    s.at(0, 1.08, 0, () => {
      s.cyl(0.1, 0.1, C.slate, { sides: 6 });
      s.at(0, 0.1, 0, () => {
        s.block(0.66, 0.46, 0.46, tint, { bevel: 0.09, top: tone(tint, 1.12) });
        s.block(0.54, 0.34, 0.03, C.dark, { y: 0.05, z: 0.235 });
        s.glow(() =>
          s.at(0, 0.1, 0.262, () =>
            s.pixels(
              variant
                ? ['.#...#.', '#.#.#.#', '.......', '..###..']
                : ['.#...#.', '.#...#.', '.......', '.#####.', '..###..'],
              0.055,
              { '#': variant ? C.pink : C.cyan },
            ),
          ),
        );
        s.mirror(() =>
          s.at(0.33, 0.24, 0, () => s.cyl(0.09, 0.07, C.yellow, { axis: 'x', sides: 7 })),
        );
        s.at(0.12, 0.46, 0, () => {
          s.cyl(0.03, 0.22, C.steel, { sides: 5 });
          s.glow(() => s.at(0, 0.26, 0, () => s.ball(0.07, C.pink, { sides: 6, rings: 4 })));
        });
      });
    });
    s.mirror((side) => {
      const up = variant === 1 && side === 1;
      const hand: V3 = up ? [0.62, 1.3, 0.1] : [0.52, 0.52, 0.2];
      hose(s, [[0.36, 0.86, 0], [0.56, up ? 0.95 : 0.76, 0.04], hand], 0.055, 0.055, C.steel, 6);
      s.at(hand[0], hand[1], hand[2], () => s.ball(0.095, C.yellow, { sides: 6, rings: 4 }));
    });
  },
});

export const PACK: ModelPack = {
  id: 'space',
  title: 'Space',
  about: 'Retro rockets, a moon base on a grid, alien life and planets for the sky.',
  models: [
    spaceRocket,
    launchTower,
    moonLander,
    escapePod,
    ufo,
    starFighter,
    cargoShip,
    satellite,
    spaceStation,
    habitatModule,
    habTunnel,
    airlock,
    moonDome,
    solarPanel,
    spaceRadar,
    spaceAntenna,
    landingPad,
    floorPlate,
    moonRover,
    astronaut,
    moonFlag,
    moonCrater,
    moonRock,
    moonArch,
    littleAlien,
    alienCrystal,
    tentaclePlant,
    alienMushroom,
    eyeFlower,
    bubbleTree,
    alienEggs,
    planet,
    smallSun,
    spaceStar,
    asteroid,
    meteor,
    blackHole,
    wormhole,
    plasmaGenerator,
    shieldGenerator,
    forceGate,
    laserTurret,
    teleporter,
    drillRig,
    robotArm,
    controlConsole,
    holoTable,
    rocketFuel,
    oxygenBottles,
    cargoContainer,
    spaceBarrier,
    warningBeacon,
    spaceLamp,
    serviceDroid,
    spaceHelmet,
    rayGun,
    rayGunRack,
  ],
  scenes: [
    {
      id: 'moon-base',
      title: 'Mondbasis',
      size: 12,
      ground: C.moon,
      sky: 0x1b1238,
      view: { yaw: 0.5, pitch: 0.4, dist: 25 },
      items: [
        // the base: everything on the 4 m grid
        { model: moonDome, x: -2, z: -3 },
        { model: habitatModule, x: 4, z: -3, variant: 1 },
        { model: airlock, x: 4, z: 1 },
        { model: habTunnel, x: -8, z: -3, variant: 1 },
        { model: habitatModule, x: -8, z: 1, variant: 2 },
        { model: spaceLamp, x: 2.2, z: 3.4, turn: 0.7 },
        { model: spaceLamp, x: 5.9, z: 3.2, variant: 1 },
        { model: oxygenBottles, x: 6.6, z: 1.2, turn: 0.3 },
        // power and signals behind it
        { model: solarPanel, x: 8.6, z: -3.4, turn: 0.5 },
        { model: solarPanel, x: 8.6, z: -6.6, turn: 0.5 },
        { model: spaceRadar, x: 3.8, z: -8.4, turn: 0.2 },
        { model: spaceAntenna, x: -7, z: -8 },
        // outside
        { model: moonRover, x: 1.8, z: 6.6, turn: 1.0 },
        { model: astronaut, x: 4.4, z: 5.6, variant: 1, turn: 0.3 },
        { model: astronaut, x: -4.4, z: 6.2, turn: 0.9, tint: C.cyan },
        { model: serviceDroid, x: -2.9, z: 5.8, turn: -0.3 },
        { model: moonFlag, x: -5.4, z: 7.6, turn: 0.35 },
        { model: moonCrater, x: 8.2, z: 7.2 },
        { model: moonCrater, x: -9.6, z: 7.4, variant: 1, seed: 4 },
        { model: moonCrater, x: -2.2, z: 9.8, variant: 1, seed: 2, scale: 1.2 },
        { model: moonRock, x: 10.4, z: 1.6, variant: 2 },
        { model: moonRock, x: -10.6, z: 5, seed: 3 },
        { model: moonRock, x: 4.2, z: 9.6, variant: 1, seed: 5, scale: 0.8 },
        { model: moonRock, x: -10.4, z: -9.6, variant: 1, seed: 2, scale: 1.7 },
        { model: moonRock, x: 10, z: -10, seed: 6, scale: 1.8 },
        { model: planet, x: -9, y: 5.4, z: -14, scale: 2.4 },
        { model: spaceStar, x: 2, y: 9.5, z: -14, variant: 2, scale: 1.6, seed: 2 },
        { model: spaceStar, x: 9, y: 6.5, z: -16, variant: 2, scale: 1.6, seed: 5 },
        { model: satellite, x: 6.5, y: 6.8, z: -9, turn: 0.4, scale: 0.8 },
      ],
    },
    {
      id: 'mars',
      title: 'Startplatz auf dem Mars',
      size: 11,
      ground: C.mars,
      sky: 0xf4b48a,
      view: { yaw: 0.55, pitch: 0.36, dist: 26 },
      items: [
        { model: landingPad, x: -2, z: -2, variant: 1 },
        { model: spaceRocket, x: -2, y: 0.25, z: -2 },
        { model: launchTower, x: -6.2, z: -2 },
        { model: moonLander, x: 7.8, z: 1.0, turn: 0.4 },
        { model: drillRig, x: 6.4, z: -5.6, turn: 0.3, variant: 1 },
        { model: rocketFuel, x: -7.6, z: 3 },
        { model: rocketFuel, x: -4.6, z: 4.2, variant: 1, turn: 0.4 },
        { model: cargoContainer, x: 4.3, z: 5.2, turn: 0.2 },
        { model: cargoContainer, x: 4.4, y: 1.6, z: 5.1, turn: 0.35, tint: C.teal },
        { model: cargoContainer, x: 7.0, z: 5.6, variant: 1, turn: 0.3, tint: C.violet },
        { model: moonRover, x: -1.2, z: 6, turn: 0.9, tint: C.cyan },
        { model: robotArm, x: 2.0, z: 6.0, turn: 0.9 },
        { model: astronaut, x: 5.4, z: 8.0, turn: 0.4, variant: 1, tint: C.pink },
        { model: warningBeacon, x: 2.9, z: 0.2 },
        { model: warningBeacon, x: -3.2, z: 2.6 },
        { model: spaceBarrier, x: -7.4, z: 6.4, turn: 0.2 },
        { model: spaceBarrier, x: -5.1, z: 6.9, turn: 0.2, variant: 1 },
        { model: moonArch, x: 1.4, z: -8.8, tint: C.mars, scale: 1.7, turn: 0.35 },
        { model: moonRock, x: 9.2, z: -9.0, variant: 2, tint: C.mars, scale: 1.8 },
        { model: moonRock, x: -9.4, z: -8.6, variant: 2, tint: C.mars, scale: 1.4, seed: 4 },
        { model: moonRock, x: 9.8, z: 5.2, tint: C.mars, seed: 3 },
        { model: moonRock, x: -9.6, z: 9.4, variant: 1, tint: C.mars, seed: 2 },
        { model: moonCrater, x: 9.2, z: -2.6, variant: 1, tint: C.mars },
        { model: moonCrater, x: 0.2, z: 9.3, variant: 1, tint: C.mars, seed: 3 },
        { model: cargoShip, x: 7.4, y: 6.0, z: -9, variant: 1, turn: 1.0, scale: 0.8 },
      ],
    },
    {
      id: 'alien-night',
      title: 'Fremder Planet bei Nacht',
      size: 8,
      ground: 0x5a4a90,
      sky: 0x1a0f33,
      night: true,
      view: { yaw: 0.55, pitch: 0.36, dist: 18 },
      items: [
        { model: ufo, x: 0.4, y: 0.5, z: -0.6, variant: 1 },
        { model: littleAlien, x: -1.7, z: 1.9, variant: 1, turn: 0.4 },
        { model: littleAlien, x: 2.1, z: 0.9, turn: -0.2, tint: C.coral, seed: 2 },
        { model: astronaut, x: 0.4, y: 1.0, z: -0.6, variant: 1, turn: 0.6, scale: 0.62 },
        { model: escapePod, x: 5.0, z: -3.6, variant: 1, turn: 0.5 },
        { model: bubbleTree, x: -4.8, z: -3.4 },
        { model: bubbleTree, x: -6.4, z: 0.4, variant: 1, tint: C.pink, seed: 3 },
        { model: wormhole, x: 2.6, z: -6.2, turn: 0.35 },
        { model: alienMushroom, x: -2.6, z: -5.8, variant: 2, tint: C.violet },
        { model: alienMushroom, x: 6.2, z: 1.0, tint: C.pink, seed: 2 },
        { model: alienMushroom, x: 4.2, z: 5.6, variant: 1, tint: C.orange },
        { model: alienMushroom, x: -6.4, z: 4.8, variant: 1, tint: C.teal, seed: 4 },
        { model: tentaclePlant, x: -4.2, z: 3.4 },
        { model: tentaclePlant, x: 6.8, z: -6.4, tint: C.coral },
        { model: eyeFlower, x: 3.3, z: 4.2, turn: 0.4, scale: 0.9 },
        { model: eyeFlower, x: -2.8, z: 5.4, turn: 0.6, tint: C.yellow, scale: 0.8 },
        { model: eyeFlower, x: 4.5, z: 3.6, turn: 0.2, tint: C.violet, scale: 0.75 },
        { model: alienEggs, x: 0.6, z: 5.2, variant: 1 },
        { model: alienCrystal, x: -7, z: -6.4, variant: 1, tint: C.pink },
        { model: alienCrystal, x: 7, z: 4.0, tint: C.cyan },
        { model: alienCrystal, x: -0.9, z: 7.2, variant: 2, tint: C.green, turn: 0.4 },
        { model: alienCrystal, x: 5.4, z: -7, tint: C.green, seed: 3 },
        { model: moonCrater, x: -2.0, z: -2.6, variant: 2, tint: 0x6a5aa0, scale: 0.55 },
        { model: moonRock, x: -7, z: 7, tint: 0x6a5aa0, seed: 2 },
        { model: planet, x: -8.5, y: 4.9, z: -10, variant: 1, scale: 1.4 },
        { model: planet, x: 8, y: 4.4, z: -12, variant: 3, scale: 0.8 },
        { model: spaceStar, x: -1, y: 5.6, z: -10, variant: 2, scale: 1.7 },
        { model: meteor, x: 2.6, y: 4.6, z: -11, scale: 0.6, turn: -0.9 },
      ],
    },
    {
      id: 'orbit',
      title: 'Kommandodeck im All',
      size: 9,
      ground: 0x070412,
      sky: 0x070412,
      view: { yaw: 0.6, pitch: 0.5, dist: 21 },
      items: [
        // a deck of floor plates, 2 m each
        ...[-4, -2, 0, 2, 4].flatMap((x) =>
          [-3, -1, 1, 3].map((z) => ({
            model: floorPlate,
            x,
            z,
            y: 0.6,
            variant:
              Math.abs(x) === 4 && Math.abs(z) === 3
                ? 2
                : x === 0 && z === 1
                  ? 3
                  : (x + z + 7) % 4
                    ? 0
                    : 1,
          })),
        ),
        { model: holoTable, x: 0, y: 0.7, z: 1 },
        { model: controlConsole, x: -2.4, y: 0.7, z: -3.2, variant: 1 },
        { model: controlConsole, x: -0.2, y: 0.7, z: -3.3 },
        { model: controlConsole, x: 1.7, y: 0.7, z: -3.4, variant: 2 },
        { model: plasmaGenerator, x: 3.8, y: 0.7, z: -2.6 },
        { model: teleporter, x: -3.8, y: 0.7, z: -0.2 },
        { model: rayGunRack, x: -4.5, y: 0.7, z: 2.8, turn: Math.PI / 2 },
        { model: shieldGenerator, x: 4, y: 0.7, z: 2.8, variant: 1 },
        { model: laserTurret, x: -2.4, y: 0.7, z: 3.2, turn: -0.2 },
        { model: astronaut, x: 1.6, y: 0.7, z: 0.8, turn: -1.4 },
        { model: astronaut, x: -1.5, y: 0.7, z: 0.6, turn: 1.3, tint: C.violet },
        { model: serviceDroid, x: 2.2, y: 0.7, z: 2.8, turn: 0.5, variant: 1 },
        // around it
        { model: spaceStation, x: -9, y: 2.4, z: -5, scale: 0.8 },
        { model: blackHole, x: 3, y: 3.6, z: -13, scale: 1.3 },
        { model: planet, x: -5, y: 3.9, z: -12, variant: 1, scale: 1.5 },
        { model: planet, x: 9.6, y: 1.6, z: -6.4, variant: 4, scale: 1.3 },
        { model: planet, x: -9, y: 1, z: 6, variant: 5, scale: 1.1 },
        { model: smallSun, x: 8.0, y: 4.8, z: -12.5, scale: 1.1 },
        { model: starFighter, x: 8.8, y: 2.2, z: 0.4, variant: 1, turn: 0.85, scale: 0.85 },
        {
          model: starFighter,
          x: 6.6,
          y: 0.4,
          z: 4.9,
          variant: 1,
          turn: 0.75,
          tint: C.pink,
          scale: 0.85,
        },
        { model: asteroid, x: -5, y: 1, z: 7, variant: 2, scale: 0.7 },
        { model: asteroid, x: -2, y: 0.8, z: 8.4, scale: 0.45, variant: 1 },
        { model: asteroid, x: 1.4, y: 0.8, z: 8, scale: 0.5 },
        { model: asteroid, x: -7.6, y: 1, z: 1.6, scale: 0.5, variant: 3 },
        { model: spaceStar, x: 0, y: 1, z: 7, variant: 2, scale: 2, seed: 4 },
        { model: spaceStar, x: 2, y: 5, z: -9, variant: 2, scale: 2, seed: 6 },
        { model: spaceStar, x: -9, y: 4, z: -9, variant: 2, scale: 2, seed: 8 },
      ],
    },
  ],
};
