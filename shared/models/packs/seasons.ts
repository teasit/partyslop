/**
 * Farm & Seasons: a farm with its fields and animals' things, and what belongs to winter, spring,
 * summer and autumn. Trees and bushes are in ./nature.ts; `variant` is the season there too.
 */
import { model, type ModelPack } from '../model.ts';
import { C } from '../palette.ts';
import {
  AUTUMN,
  bareTree,
  blade,
  blossom,
  crown,
  drift,
  flat,
  gable,
  gableWall,
  grow,
  lid,
  limb,
  litWindow,
  logCabin,
  outline,
  pond,
  SEASON,
  spots,
  stack,
  tuft,
} from '../parts/nature-bits.ts';
import { mixColor, rgb, tone, type Color, type Sculpt, type V2, type V3 } from '../sculpt.ts';
import { leafy } from '../trees.ts';

const TAU = Math.PI * 2;
const HAY = 0xe8b84a;
const BARN = 0xc8453a;

/** upright boards on a wall that looks to +z: w wide, h high, n of them, two tones */
function boardWall(s: Sculpt, w: number, h: number, n: number, c: Color, d = 0.05) {
  for (let i = 0; i < n; i++)
    s.block(w / n - 0.015, h, d, tone(c, i % 2 ? 0.9 : 1.04), { x: ((i + 0.5) / n - 0.5) * w });
}

/** a wheel standing across x (it rolls along z), its middle at the origin */
function wheel(s: Sculpt, r: number, w: number, tyre: Color, rim: Color, sides = 12) {
  s.at(-w / 2, 0, 0, () => s.cyl(r, w, tyre, { axis: 'x', sides }));
  s.mirror(() =>
    s.put({ x: w / 2 + 0.01, turn: Math.PI / 2 }, () => {
      s.disc(r * 0.62, rim, { sides: 10 });
      s.disc(r * 0.2, tone(rim, 0.6), { sides: 6, z: 0.02 });
    }),
  );
}

// ---------------------------------------------------------------- the farm

export const farmBarn = model('farm-barn', {
  tags: ['barn', 'farm', 'building', 'landmark', 'house'],
  solid: { w: 4.6, d: 5.2, h: 5 },
  tint: BARN,
  build(s, { tint }) {
    const [w, d, h] = [4.4, 5, 2.3];
    const c = tint;
    s.block(w + 0.16, 0.24, d + 0.16, C.stone, { top: C.steel });
    s.block(w, h, d, c);
    // boards: darker stripes on the long sides
    for (const side of [1, -1])
      s.put({ x: (side * w) / 2, turn: (side * Math.PI) / 2 }, () => {
        for (let i = 0; i < 10; i++)
          s.block(0.24, h - 0.24, 0.03, tone(c, 0.86), { x: ((i + 0.5) / 10 - 0.5) * d, y: 0.24 });
        for (const x of [-1.3, 1.3]) s.at(x, 1.35, 0.03, () => litWindow(s, 0.6, 0.6, C.white));
      });
    // the gable with its bent roof
    const bend: V2[] = [
      [w / 2 + 0.3, -0.28],
      [w / 2 - 0.5, 1.45],
      [0, 2.35],
    ];
    s.at(0, h, 0, () => {
      s.extrude(
        [
          [-w / 2, 0],
          [w / 2, 0],
          [bend[1][0] - 0.06, 1.36],
          [0, 2.24],
          [-bend[1][0] + 0.06, 1.36],
        ],
        d,
        c,
        { back: tone(c, 0.92) },
      );
      s.mirror(() => {
        for (let k = 0; k < 2; k++) {
          const [a, b] = [bend[k], bend[k + 1]];
          const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
          const [nx, ny] = [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
          for (let i = 0; i < 3; i++) {
            const p = (u: number, t: number): V2 => [
              a[0] + (b[0] - a[0]) * u + nx * t,
              a[1] + (b[1] - a[1]) * u + ny * t,
            ];
            const q = tone(C.slate, (k ? 1.2 : 0.98) * (i % 2 ? 0.92 : 1.04));
            s.extrude(
              [p(i / 3, 0), p(i / 3, 0.14), p((i + 1) / 3, 0.06), p((i + 1) / 3, 0)],
              d + 0.6,
              tone(C.white, 0.95),
              { side: q },
            );
          }
        }
      });
      s.beam([0, 2.42, -d / 2 - 0.33], [0, 2.42, d / 2 + 0.33], 0.16, tone(C.slate, 0.8));
    });
    // front: a big double door with crosses, the hay loft above it
    s.at(0, 0, d / 2, () => {
      boardWall(s, 2.3, 2.1, 8, tone(c, 0.8), 0.06);
      for (const x of [-0.58, 0.58])
        s.at(x, 0, 0.07, () => {
          for (const y of [0.02, 1.92]) s.block(1.1, 0.16, 0.05, C.white, { y });
          for (const q of [-0.48, 0.48]) s.block(0.14, 1.94, 0.05, C.white, { x: q, y: 0.1 });
          s.beam([-0.42, 0.18, 0], [0.42, 1.92, 0], 0.045, C.white, 0.14);
          s.beam([0.42, 0.18, 0.012], [-0.42, 1.92, 0.012], 0.045, C.white, 0.14);
        });
      s.at(0, 2.62, 0, () => {
        s.block(1.24, 1.14, 0.07, C.white);
        s.block(1, 0.92, 0.05, C.dark, { y: 0.11, z: 0.03 });
        s.block(0.9, 0.4, 0.26, HAY, { y: 0.11, top: C.straw, bevel: 0.08 });
      });
      s.beam([0, 4.2, -0.1], [0, 4.2, 0.62], 0.12, C.woodDark);
      s.at(0, 3.95, 0.54, () => s.cyl(0.09, 0.2, C.steel, { sides: 6 }));
      for (const x of [-1, 1]) s.block(0.18, 2.3, 0.08, C.white, { x: x * (w / 2 - 0.09) });
    });
    s.put({ z: -d / 2, turn: Math.PI }, () => {
      for (const x of [-1, 1]) s.block(0.18, 2.3, 0.04, C.white, { x: x * (w / 2 - 0.09) });
      s.at(0, 1.4, 0, () => litWindow(s, 0.9, 0.7, C.white));
    });
  },
  parts: [
    {
      // the weathercock
      at: [0, 4.75, 1.9],
      motion: { kind: 'sway', axis: 'y', angle: 0.7, period: 7 },
      build(s) {
        s.block(0.05, 0.55, 0.05, C.coal);
        s.beam([-0.32, 0.3, 0], [0.32, 0.3, 0], 0.05, C.coal);
        s.at(0, 0.5, 0, () =>
          s.extrude(
            [
              [-0.12, 0],
              [0.12, 0],
              [0.24, 0.16],
              [0.36, 0.17],
              [0.25, 0.27],
              [0.2, 0.4],
              [0.1, 0.24],
              [-0.1, 0.2],
              [-0.3, 0.42],
              [-0.34, 0.2],
            ],
            0.06,
            C.gold,
          ),
        );
      },
    },
  ],
});

export const farmhouse = model('farmhouse', {
  tags: ['house', 'farm', 'building', 'landmark', 'village', 'home'],
  solid: { w: 5, d: 4, h: 5 },
  tint: 0xb0503c,
  build(s, { tint, rnd }) {
    const [w, d, h] = [4.8, 3.6, 2.4];
    const wall = 0xf4e4c4;
    s.block(w + 0.14, 0.3, d + 0.14, C.stone, { top: C.steel });
    s.block(w, h, d, wall);
    // half-timbered
    const post = (x: number) => s.block(0.15, h - 0.3, 0.05, C.woodDark, { x, y: 0.3 });
    for (const f of [0, Math.PI])
      s.put({ turn: f }, () =>
        s.at(0, 0, d / 2 + 0.02, () => {
          for (const x of [-2.32, -0.72, 0.72, 2.32]) post(x);
          s.block(w, 0.16, 0.06, C.woodDark, { y: h - 0.16 });
        }),
      );
    for (const f of [1, -1])
      s.put({ turn: (f * Math.PI) / 2 }, () =>
        s.at(0, 0, w / 2 + 0.02, () => {
          for (const x of [-1.72, 0, 1.72]) post(x);
          s.block(d, 0.16, 0.06, C.woodDark, { y: h - 0.16 });
          s.beam([-1.6, 0.35, 0.01], [-0.1, h - 0.2, 0.01], 0.05, C.woodDark, 0.13);
          s.beam([1.6, 0.35, 0.01], [0.1, h - 0.2, 0.01], 0.05, C.woodDark, 0.13);
        }),
      );
    // windows with shutters and flowers
    const window = (x: number, y: number) =>
      s.at(x, y, d / 2 + 0.03, () => {
        litWindow(s, 0.66, 0.74, C.white);
        s.mirror(() => s.block(0.27, 0.86, 0.06, 0x4a9a6a, { x: 0.56, y: -0.43, z: 0.02 }));
        s.block(0.95, 0.16, 0.22, C.wood, { y: -0.62, z: 0.13 });
        for (let i = 0; i < 5; i++)
          s.at(-0.36 + i * 0.18, -0.4, 0.15, () =>
            s.ball(0.1, [C.pink, C.red, C.white][i % 3], { sides: 5, rings: 3 }),
          );
      });
    window(-1.52, 1.45);
    window(1.52, 1.45);
    // the door under a little roof
    s.at(0, 0, d / 2, () => {
      s.block(1.08, 1.98, 0.1, C.white, { y: 0.12 });
      s.block(0.86, 1.86, 0.08, 0x3f7a5a, { y: 0.12, z: 0.05 });
      s.glow(() => s.panel(0.5, 0.42, 0xffd98a, { y: 1.36, z: 0.095 }));
      s.at(0.3, 1, 0.12, () => s.ball(0.05, C.gold, { sides: 5, rings: 3 }));
      s.block(1.3, 0.15, 0.55, C.stone, { z: 0.3, top: C.steel });
    });
    // the roof: its ridge along x, a dormer to the front
    s.at(0, h, 0, () => {
      s.turn(Math.PI / 2, () => {
        gableWall(s, d - 0.02, 1.62, w - 0.02, wall);
        s.at(0, -0.24, 0, () => gable(s, d + 0.7, 2.02, w + 0.6, tint, { rows: 5, thick: 0.12 }));
        for (const f of [1, -1])
          s.put({ turn: f > 0 ? 0 : Math.PI }, () =>
            s.at(0, 0.72, w / 2, () => litWindow(s, 0.5, 0.5, C.woodDark)),
          );
      });
      s.at(0, 0.2, 1.15, () => {
        s.block(1.3, 0.95, 1.3, wall);
        s.at(0, 0.95, 0, () => {
          gableWall(s, 1.28, 0.6, 1.28, wall);
          s.at(0, -0.1, 0.02, () => gable(s, 1.75, 0.82, 1.5, tint, { rows: 2, thick: 0.1 }));
        });
        s.at(0, 0.62, 0.66, () => litWindow(s, 0.66, 0.6, C.woodDark));
      });
      s.at(-1.5, 0.9, -0.6, () => {
        s.block(0.6, 1.5, 0.6, C.brick, { top: C.dark });
        s.block(0.74, 0.18, 0.74, tone(C.brick, 0.8), { y: 1.34, top: C.dark });
      });
    });
    for (const [x, r] of [
      [-2.2, 0.36],
      [-1.55, 0.3],
      [2.15, 0.36],
    ])
      crown(s, [x, r * 0.7, d / 2 + 0.38], r, 0x4aa03c, rnd, { seg: 7 });
  },
  parts: [
    {
      at: [-1.5, 5.05, -0.6],
      motion: [
        { kind: 'bob', height: 0.12, period: 3.4 },
        { kind: 'pulse', amount: 0.1, period: 2.7 },
      ],
      build(s, { rnd }) {
        crown(s, [0, 0, 0], 0.22, C.white, rnd, { seg: 6 });
        crown(s, [0.15, 0.4, 0], 0.3, C.white, rnd, { seg: 6 });
        crown(s, [0.05, 0.9, 0], 0.38, C.white, rnd, { seg: 6 });
      },
    },
  ],
});

export const farmWindmill = model('farm-windmill', {
  tags: ['windmill', 'pump', 'farm', 'western', 'desert', 'landmark', 'moving'],
  solid: { w: 1.7, d: 1.7, h: 6 },
  build(s) {
    // a wind pump: a lattice tower, a tank at its foot
    const top = 5;
    const at = (y: number, x: number, z: number): V3 => {
      const k = 0.85 - (y / top) * 0.67;
      return [x * k, y, z * k];
    };
    for (const x of [-1, 1])
      for (const z of [-1, 1]) s.beam(at(0, x, z), at(top, x, z), 0.11, C.steel);
    for (const y of [1.3, 2.7, 3.9])
      for (let i = 0; i < 4; i++) {
        const q = [
          [-1, 1],
          [1, 1],
          [1, -1],
          [-1, -1],
          [-1, 1],
        ];
        s.beam(at(y, q[i][0], q[i][1]), at(y, q[i + 1][0], q[i + 1][1]), 0.08, C.silver);
        const y0 = y === 1.3 ? 0.1 : y === 2.7 ? 1.3 : 2.7;
        s.beam(at(y0, q[i][0], q[i][1]), at(y, q[i + 1][0], q[i + 1][1]), 0.06, C.slate);
      }
    s.block(0.8, 0.1, 0.8, C.wood, { y: 4.3, top: C.woodLight });
    s.block(0.42, 0.42, 0.62, C.brick, { y: top - 0.08, top: tone(C.brick, 1.2), bevel: 0.06 });
    s.block(0.09, 4.3, 0.09, C.rust);
    // the tank
    s.at(1.35, 0, 0.55, () => {
      s.lathe(
        [
          [0.62, 0],
          [0.62, 0.75],
          [0.55, 0.75],
          [0.55, 0.62],
        ],
        [C.wood, C.woodLight, C.woodDark],
        { sides: 12, cap: C.water },
      );
      for (const y of [0.14, 0.5])
        s.lathe(
          [
            [0.635, y],
            [0.635, y + 0.08],
          ],
          C.steel,
          { sides: 12, cap: false, base: false },
        );
    });
    s.beam([0.05, 0.98, 0], [1.2, 0.98, 0.5], 0.09, C.rust);
    s.beam([1.2, 1.02, 0.5], [1.2, 0.82, 0.5], 0.09, C.rust);
  },
  parts: [
    {
      at: [0, 5.12, 0.46],
      motion: { kind: 'spin', axis: 'z', speed: -1.8 },
      build(s) {
        const n = 12;
        for (let i = 0; i < n; i++)
          s.roll((i / n) * TAU, () => {
            const c = i % 3 === 0 ? C.red : C.white;
            s.sheet(
              [
                [-0.09, 0.3, 0.05],
                [0.09, 0.3, -0.05],
                [0.24, 1.3, -0.1],
                [-0.2, 1.3, 0.1],
              ],
              c,
              tone(c, 0.85),
            );
          });
        s.at(0, 0, -0.06, () => s.cyl(0.17, 0.16, C.gold, { axis: 'z', sides: 8 }));
        s.tilt(Math.PI / 2, () => s.torus(0.82, 0.03, C.steel, { sides: 16, tube: 4, y: 0 }));
      },
    },
    {
      at: [0, 5.12, -0.3],
      motion: { kind: 'sway', axis: 'y', angle: 0.12, period: 5 },
      build(s) {
        s.beam([0, 0, 0], [0, 0.1, -0.9], 0.08, C.steel);
        s.turn(-Math.PI / 2, () =>
          s.extrude(
            [
              [-1.5, -0.28],
              [-0.7, -0.1],
              [-0.7, 0.3],
              [-1.5, 0.55],
            ],
            0.05,
            C.red,
            { back: C.red },
          ),
        );
      },
    },
  ],
});

export const farmSilo = model('farm-silo', {
  tags: ['silo', 'farm', 'building', 'landmark', 'tower'],
  solid: { r: 1.1, h: 6 },
  tint: C.red,
  build(s, { tint }) {
    const [r, h] = [1.1, 4.6];
    s.cyl(r + 0.12, 0.25, C.stone, { sides: 14, cap: C.steel });
    const line: V2[] = [];
    for (let i = 0; i < 5; i++) line.push([r, 0.25 + i * 0.87], [r, 0.25 + i * 0.87 + 0.79]);
    s.lathe(
      line,
      line.map((_, i) => (i % 2 ? C.steel : tone(C.silver, 1.04))),
      { sides: 14, cap: false, base: false },
    );
    for (let i = 0; i < 5; i++) {
      const y = 0.25 + i * 0.87 + 0.76;
      s.lathe(
        [
          [r, y],
          [r + 0.05, y + 0.03],
          [r + 0.05, y + 0.1],
          [r, y + 0.13],
        ],
        C.steel,
        { sides: 14, cap: false, base: false },
      );
    }
    // a coloured dome with a little hat
    s.at(0, h, 0, () => {
      s.lathe(
        [
          [r + 0.12, 0],
          [r + 0.1, 0.12],
          [r * 0.82, 0.62],
          [r * 0.4, 0.98],
          [0.2, 1.05],
        ],
        [tone(tint, 0.8), tint, tone(tint, 1.12), tone(tint, 1.2)],
        { sides: 14, base: tone(tint, 0.6) },
      );
      s.at(0, 1.02, 0, () => s.cyl(0.2, 0.18, C.white, { sides: 8 }));
      s.at(0, 1.2, 0, () => s.cyl(0.3, 0.16, tint, { top: 0.05, sides: 8 }));
    });
    // the ladder in its cage, the hatch
    s.turn(0.7, () =>
      s.at(0, 0, r + 0.1, () => {
        s.mirror(() => s.block(0.06, h - 0.3, 0.06, C.coal, { x: 0.22, y: 0.4 }));
        for (let i = 0; i < 11; i++) s.block(0.44, 0.06, 0.05, C.slate, { y: 0.6 + i * 0.38 });
      }),
    );
    s.turn(-0.45, () =>
      s.at(0, 0.25, r - 0.02, () => {
        s.block(0.85, 1.25, 0.14, C.coal, { bevel: 0.05 });
        s.block(0.65, 1.05, 0.1, tint, { y: 0.08, z: 0.06 });
        s.block(0.36, 0.1, 0.06, C.white, { y: 0.55, z: 0.13 });
      }),
    );
  },
});

export const farmTractor = model('farm-tractor', {
  tags: ['tractor', 'vehicle', 'farm', 'machine', 'cover'],
  solid: { w: 1.7, d: 2.9, h: 2 },
  tint: 0x4aa848,
  build(s, { tint }) {
    const c = tint;
    // it drives to +z
    s.mirror(() => {
      s.at(0.72, 0.72, -0.62, () => {
        wheel(s, 0.72, 0.4, C.coal, C.yellow, 14);

        for (let i = 0; i < 12; i++)
          s.put({ tilt: (i / 12) * TAU }, () => s.block(0.42, 0.07, 0.14, C.dark, { y: 0.69 }));
      });
      s.at(0.62, 0.42, 1, () => wheel(s, 0.42, 0.26, C.coal, C.yellow, 12));
      // the mudguard
      s.at(0.72, 0.72, -0.62, () => {
        const arc = (r: number): V2[] =>
          Array.from({ length: 6 }, (_, i) => {
            const a = -0.15 + (i / 5) * 2.2;
            return [-Math.cos(a) * r, Math.sin(a) * r];
          });
        s.turn(Math.PI / 2, () =>
          s.extrude([...arc(0.92), ...arc(0.82).reverse()], 0.46, tone(c, 0.9), {
            side: tone(c, 1.1),
          }),
        );
      });
    });
    s.block(0.5, 0.3, 2.5, C.coal, { y: 0.45, z: 0.1 });
    // the bonnet with its grille and lamps
    s.block(0.72, 0.62, 1.35, c, { y: 0.72, z: 0.72, top: tone(c, 1.18), bevel: 0.1 });
    s.block(0.56, 0.46, 0.06, C.coal, { y: 0.76, z: 1.4 });
    for (const y of [0.86, 0.98, 1.1]) s.block(0.5, 0.05, 0.03, C.silver, { y, z: 1.44 });
    s.glow(() => {
      for (const x of [-0.25, 0.25])
        s.at(x, 1.24, 1.41, () => s.disc(0.07, 0xfff2b0, { sides: 7 }));
    });
    s.mirror(() => {
      for (let i = 0; i < 3; i++)
        s.block(0.03, 0.08, 0.7, tone(c, 0.65), { x: 0.365, y: 0.84 + i * 0.13, z: 0.75 });
    });
    s.at(0.2, 1.3, 1, () => {
      s.cyl(0.055, 0.55, C.coal, { sides: 6 });
      s.at(0, 0.5, 0, () => s.cyl(0.075, 0.14, C.steel, { sides: 6 }));
    });
    // seat, wheel, roof on four posts
    s.block(0.95, 0.14, 1.15, C.coal, { y: 0.74, z: -0.55 });
    s.block(0.5, 0.14, 0.45, C.woodDark, { y: 0.98, z: -0.72 });
    s.put({ y: 1.1, z: -0.94, tilt: -0.15 }, () =>
      s.block(0.5, 0.46, 0.1, C.woodDark, { bevel: 0.04 }),
    );
    s.beam([0, 1.05, 0.02], [0, 1.4, -0.16], 0.06, C.coal);
    s.put({ y: 1.42, z: -0.17, tilt: 0.55 }, () =>
      s.torus(0.19, 0.035, C.ink, { sides: 10, tube: 4, y: 0 }),
    );
    for (const x of [-0.5, 0.5]) {
      s.beam([x, 0.8, 0], [x * 0.95, 2.05, -0.12], 0.07, C.coal);
      s.beam([x, 0.9, -1.08], [x * 0.95, 2.05, -1], 0.07, C.coal);
    }
    s.block(1.2, 0.12, 1.2, C.white, { y: 2.03, z: -0.55, top: tone(C.white, 1.05), bevel: 0.05 });
    s.block(0.3, 0.1, 0.4, C.coal, { y: 0.4, z: -1.3 });
  },
  parts: [
    {
      at: [0.2, 2.05, 1],
      motion: [
        { kind: 'pulse', amount: 0.2, period: 0.8 },
        { kind: 'bob', height: 0.06, period: 0.8 },
      ],
      build(s, { rnd }) {
        crown(s, [0, 0, 0], 0.1, C.stone, rnd, { seg: 6 });
        crown(s, [-0.04, 0.2, -0.06], 0.14, C.stone, rnd, { seg: 6 });
      },
    },
  ],
});

export const hayBale = model('hay-bale', {
  tags: ['hay', 'straw', 'farm', 'cover', 'obstacle', 'western'],
  solid: { w: 1.3, d: 1.2, h: 1.2 },
  variants: 3,
  build(s, { variant, rnd }) {
    if (variant === 0) {
      // a big round one, lying on its side, its spiral looks to +z
      s.at(0, 0.64, -0.6, () => s.cyl(0.66, 1.2, HAY, { axis: 'z', sides: 14, cap: C.straw }));
      for (const z of [-0.3, 0, 0.3])
        s.put({ y: 0.64, z, tilt: Math.PI / 2 }, () =>
          s.lathe(
            [
              [0.675, -0.03],
              [0.675, 0.03],
            ],
            0xb8842c,
            { sides: 14, cap: false, base: false },
          ),
        );
      for (const f of [1, -1])
        s.put({ y: 0.64, turn: f > 0 ? 0 : Math.PI }, () => {
          s.disc(0.5, tone(HAY, 0.86), { sides: 12, z: 0.612 });
          s.disc(0.42, C.straw, { sides: 12, z: 0.624, x: 0.03 });
          s.disc(0.27, tone(HAY, 0.86), { sides: 10, z: 0.636 });
          s.disc(0.19, C.straw, { sides: 9, z: 0.648, x: 0.02 });
        });
    } else {
      const bale = (x: number, y: number, z: number, turn: number) =>
        s.put({ x, y, z, turn }, () => {
          s.block(1.26, 0.55, 0.62, HAY, { top: C.straw, bevel: 0.05 });
          for (const q of [-0.32, 0.32]) s.block(0.05, 0.565, 0.645, C.red, { x: q });
        });
      if (variant === 1) {
        bale(0, 0, -0.32, 0.03);
        bale(0.02, 0, 0.34, -0.04);
        bale(-0.04, 0.55, 0, 0.24);
      } else {
        // a loose heap with a fork in it
        crown(s, [0, 0.3, 0], 0.82, HAY, rnd, { squash: 0.72, seg: 9, rings: 3 });
        crown(s, [0.1, 0.72, 0], 0.5, C.straw, rnd, { squash: 0.7, seg: 8 });
        s.put({ x: 0.35, y: 0.5, z: 0.25, roll: -0.5, tilt: 0.2 }, () => {
          s.block(0.07, 1.25, 0.07, C.wood);
          s.block(0.34, 0.06, 0.06, C.steel, { y: 0.1 });
        });
      }
    }
    // loose straws on the ground
    for (let i = 0; i < 6; i++)
      s.put({ x: (rnd() - 0.5) * 1.7, y: 0.03, z: 0.66 + rnd() * 0.24, turn: rnd() * 3 }, () =>
        s.block(0.32, 0.03, 0.05, i % 2 ? HAY : C.straw),
      );
  },
});

export const wheatField = model('wheat-field', {
  tags: ['wheat', 'corn', 'field', 'farm', 'plant', 'hideout', 'modular'],
  variants: 3,
  build(s, { variant, rnd }) {
    // 2 × 2 m, they fit together; ripe, green, harvested
    s.block(2, 0.08, 2, 0x8a5a34, { top: variant === 2 ? 0xc89a50 : 0x9a6a3a });
    if (variant === 2) {
      for (let i = 0; i < 7; i++)
        for (let j = 0; j < 7; j++)
          s.block(0.09, 0.16 + rnd() * 0.1, 0.09, i % 2 ? HAY : C.straw, {
            x: -0.86 + i * 0.285,
            z: -0.86 + j * 0.285 + (rnd() - 0.5) * 0.08,
            y: 0.07,
          });
      return;
    }
    const c = variant ? 0x7ab844 : 0xe0a838;
    s.block(1.94, 0.3, 1.94, tone(c, 0.62), { y: 0.06 });
    const n = 8;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const x = ((i + 0.5) / n - 0.5) * 1.92 + (rnd() - 0.5) * 0.1;
        const z = ((j + 0.5) / n - 0.5) * 1.92 + (rnd() - 0.5) * 0.1;
        s.put(
          {
            x,
            z,
            y: 0.06,
            turn: (rnd() - 0.5) * 1.6 + ((i + j) % 2) * 0.9,
            tilt: (rnd() - 0.5) * 0.2,
          },
          () => {
            // a sheaf of stalks, on it a broad ear
            const [w, h] = [0.16, 0.6 + rnd() * 0.2];
            s.sheet(
              [
                [-w * 0.7, 0, 0],
                [w * 0.7, 0, 0],
                [w, h, 0],
                [-w, h, 0],
              ],
              tone(c, 0.84),
              tone(c, 0.76),
            );
            s.sheet(
              [
                [-w, h, 0],
                [w, h, 0],
                [w * 0.45, h + 0.3, 0.03],
                [-w * 0.2, h + 0.38, 0.03],
              ],
              tone(c, 1.08 + rnd() * 0.16),
              tone(c, 1),
            );
          },
        );
      }
  },
});

export const cornRow = model('corn-row', {
  tags: ['corn', 'maize', 'field', 'farm', 'plant', 'hideout', 'maze', 'modular'],
  solid: { w: 1.8, d: 0.4, h: 2.2 },
  build(s, { rnd }) {
    s.block(2, 0.1, 0.62, 0x8a5a34, { top: 0x9a6a3a, bevel: 0.05 });
    for (let i = 0; i < 4; i++)
      s.put({ x: -0.75 + i * 0.5, z: i % 2 ? 0.08 : -0.08, y: 0.05, turn: rnd() * 6 }, () => {
        const h = 1.95 + rnd() * 0.3;
        limb(s, [0, 0, 0], [0, h, 0], 0.055, 0.035, 0x6aa83a);
        for (let k = 0; k < 6; k++) {
          const a = k * 2.6 + rnd() * 0.5;
          const y = 0.25 + k * 0.26;
          blade(
            s,
            [0, y, 0],
            [Math.cos(a) * 0.58, y + 0.22 - k * 0.02, Math.sin(a) * 0.58],
            0.18,
            k % 2 ? 0x58a03a : 0x6cb844,
            0.18,
          );
        }
        for (const [y, a] of [
          [0.95, 0.6],
          [1.25, 3.6],
        ])
          s.put({ y, turn: a, tilt: 0.42 }, () =>
            s.at(0, 0, 0.05, () => {
              s.lathe(
                [
                  [0.05, 0],
                  [0.095, 0.1],
                  [0.075, 0.3],
                  [0, 0.4],
                ],
                [C.leaf, C.yellow, 0xffe06a],
                { sides: 6 },
              );
            }),
          );
        // the tassel
        s.at(0, h - 0.04, 0, () => {
          for (let k = 0; k < 4; k++)
            blade(
              s,
              [0, 0, 0],
              [Math.cos(k * 1.6) * 0.2, 0.3, Math.sin(k * 1.6) * 0.2],
              0.07,
              C.straw,
            );
        });
      });
  },
});

export const vegetablePatch = model('vegetable-patch', {
  tags: ['garden', 'vegetables', 'carrot', 'cabbage', 'farm', 'field', 'loot'],
  variants: 3,
  build(s, { variant, rnd }) {
    // a bed framed by boards; carrots, cabbages, tomatoes
    s.block(2.2, 0.2, 1.5, C.woodDark, { top: C.woodLight });
    s.block(2.04, 0.02, 1.34, 0x5a3424, { y: 0.2 });
    for (const z of [-0.4, 0, 0.4]) {
      s.at(0, 0.2, z, () =>
        s.turn(Math.PI / 2, () =>
          s.extrude(
            [
              [-0.17, 0],
              [0.17, 0],
              [0.08, 0.1],
              [-0.08, 0.1],
            ],
            1.95,
            0x6b3f2a,
            { side: 0x7a4a30 },
          ),
        ),
      );
      for (let i = 0; i < 5; i++) {
        if (variant === 2 && z === 0) continue;
        const x = -0.78 + i * 0.39 + (rnd() - 0.5) * 0.06;
        s.put({ x, y: 0.28, z, turn: rnd() * 3 }, () => {
          if (variant === 0) {
            s.lathe(
              [
                [0.075, -0.03],
                [0.085, 0.07],
                [0.03, 0.1],
              ],
              C.orange,
              { sides: 6 },
            );
            for (let k = 0; k < 4; k++)
              blade(
                s,
                [0, 0.08, 0],
                [Math.cos(k * 1.57) * 0.14, 0.38, Math.sin(k * 1.57) * 0.14],
                0.09,
                k % 2 ? 0x58b03c : 0x74c84a,
              );
          } else if (variant === 1) {
            for (let k = 0; k < 5; k++)
              blade(
                s,
                [0, 0, 0],
                [Math.cos(k * 1.26) * 0.21, 0.15, Math.sin(k * 1.26) * 0.21],
                0.2,
                i % 2 ? 0x6a5ab0 : 0x5aa84a,
                0.05,
              );
            s.ball(0.125, i % 2 ? 0x9a7ad0 : 0x9ad86a, { sides: 7, rings: 4, y: 0.1 });
          } else {
            s.block(0.05, 0.85, 0.05, C.straw);
            crown(s, [0, 0.25, 0], 0.17, 0x4a9a3c, rnd, { squash: 1.1, seg: 6 });
            crown(s, [0, 0.55, 0], 0.14, 0x5aac48, rnd, { squash: 1.1, seg: 6 });
            for (let k = 0; k < 3; k++)
              s.at(Math.sin(k * 2.1) * 0.16, 0.2 + k * 0.17, Math.cos(k * 2.1) * 0.16, () =>
                s.ball(0.065, C.red, { sides: 6, rings: 3 }),
              );
          }
        });
      }
    }
  },
});

export const pumpkin = model('pumpkin', {
  tags: ['pumpkin', 'autumn', 'halloween', 'farm', 'loot', 'night'],
  solid: { r: 0.4, h: 0.7 },
  variants: 3,
  tint: 0xff8a2a,
  build(s, { variant, tint, rnd }) {
    const body = (r: number, c: Color) => {
      const n = 8;
      s.ring(
        n,
        r * 0.42,
        (i) =>
          s.scaled([0.62, 1, 0.78], () =>
            s.ball(r * 0.76, tone(c, i % 2 ? 0.92 : 1.04), {
              sides: 7,
              rings: 5,
              squash: 0.86,
              y: r * 0.62,
            }),
          ),
        TAU / 16,
      );
      s.at(0, r * 1.18, 0, () =>
        limb(s, [0, -0.04, 0], [r * 0.14, r * 0.42, 0], r * 0.15, r * 0.1, 0x5a8a3a),
      );
      s.put({ x: r * 0.14, y: r * 1.6 }, () =>
        s.block(r * 0.18, 0.03, r * 0.18, 0x7aa84a, { y: -0.02 }),
      );
    };
    if (variant === 2) {
      body(0.5, tint);
      s.put({ x: 0.62, z: 0.3, turn: 1 }, () => body(0.3, tone(tint, 1.12)));
      s.put({ x: -0.5, z: 0.45, turn: 2 }, () => body(0.24, 0xf0d060));
      for (const [x, z] of [
        [0.1, 0.62],
        [-0.65, -0.1],
      ])
        crown(s, [x, 0.06, z], 0.2, 0x4a9a3c, rnd, { squash: 0.5, seg: 6 });
      return;
    }
    body(0.52, tint);
    if (!variant) {
      blade(s, [0.05, 0.62, 0], [0.42, 0.68, 0.24], 0.26, 0x58a03a);
      return;
    }
    // the face, bent around the front
    const bit = (turn: number, y: number, z: number, tilt: number, pts: V2[]) =>
      s.turn(turn, () =>
        s.put({ y, z, tilt }, () => {
          s.at(0, 0, 0, () =>
            s.extrude(
              pts.map(([x, q]): V2 => [x * 1.25, q * 1.25 - 0.01]),
              0.03,
              tone(tint, 0.45),
            ),
          );
          s.glow(() => s.at(0, 0, 0.022, () => s.extrude(pts, 0, 0xffe04a)));
        }),
      );
    for (const f of [-1, 1])
      bit(f * 0.39, 0.4, 0.525, -0.42, [
        [-0.09, 0],
        [0.09, 0],
        [f * -0.03, 0.15],
      ]);
    bit(0, 0.33, 0.5, 0, [
      [-0.04, 0],
      [0.04, 0],
      [0, 0.07],
    ]);
    for (const f of [-1, 0, 1])
      bit(f * 0.32, 0.17 + Math.abs(f) * 0.03, 0.485 + Math.abs(f) * 0.015, 0.2, [
        [-0.085, 0.09],
        [-0.06, 0],
        [0, 0.045],
        [0.06, 0],
        [0.085, 0.09],
      ]);
  },
});

export const scarecrow = model('scarecrow', {
  tags: ['scarecrow', 'farm', 'field', 'halloween', 'target', 'funny'],
  solid: { r: 0.25, h: 2.1 },
  tint: C.blue,
  build(s, { tint }) {
    s.block(0.1, 1.9, 0.1, C.woodDark);
    s.beam([-0.95, 1.4, 0], [0.95, 1.4, 0], 0.09, C.wood);
    // trousers, a coat with patches, straw out of the sleeves
    s.mirror(() => {
      s.beam([0.13, 0.95, 0], [0.18, 0.42, 0.03], 0.2, 0x6a5a90, 0.22);
      for (const q of [-0.07, 0, 0.07])
        s.beam([0.18 + q, 0.46, 0.03], [0.19 + q * 1.6, 0.27, 0.05], 0.05, C.straw);
      s.beam([0.2, 1.4, 0], [0.8, 1.38, 0], 0.22, tone(tint, 0.92), 0.24);
      for (const q of [-0.08, 0, 0.08])
        s.beam([0.76, 1.38 + q * 0.6, q], [1.02, 1.36 + q * 1.6, q * 1.4], 0.05, C.straw);
    });
    s.at(0, 0.86, 0, () =>
      s.lathe(
        [
          [0.31, 0],
          [0.24, 0.3],
          [0.27, 0.62],
          [0.12, 0.74],
        ],
        [tint, tint, tone(tint, 1.1)],
        { sides: 8 },
      ),
    );
    s.block(0.13, 0.13, 0.03, C.red, { x: 0.1, y: 1, z: 0.245 });
    s.block(0.12, 0.12, 0.03, C.yellow, { x: -0.11, y: 1.22, z: 0.235 });
    s.at(0, 1.08, 0, () =>
      s.lathe(
        [
          [0.275, 0],
          [0.275, 0.08],
        ],
        C.straw,
        { sides: 8, cap: false, base: false },
      ),
    );
    // a sack as its head
    s.at(0, 1.6, 0, () => {
      s.ball(0.235, 0xe8c890, { sides: 9, rings: 6, y: 0.2 });
      s.at(0, 0, 0, () =>
        s.lathe(
          [
            [0.22, -0.06],
            [0.12, 0.02],
          ],
          C.straw,
          { sides: 8 },
        ),
      );
      for (const x of [-0.08, 0.08])
        s.put({ x, y: 0.23, z: 0.225, roll: 0.78 }, () => {
          s.block(0.1, 0.03, 0.02, C.ink, { y: -0.015 });
          s.block(0.03, 0.1, 0.021, C.ink, { y: -0.05 });
        });
      s.at(0, 0.17, 0.2, () => s.cyl(0.04, 0.14, C.orange, { axis: 'z', top: 0, sides: 5 }));
      s.block(0.15, 0.03, 0.02, C.ink, { y: 0.09, z: 0.21 });
      // the hat
      s.put({ y: 0.32, tilt: -0.1, roll: 0.08 }, () => {
        s.lathe(
          [
            [0.42, 0],
            [0.4, 0.04],
            [0.22, 0.06],
            [0.19, 0.22],
            [0.05, 0.4],
          ],
          [0x8a5a34, 0xa8703c, 0x9a6438, 0x8a5a34],
          { sides: 9 },
        );
        s.lathe(
          [
            [0.226, 0.06],
            [0.21, 0.13],
          ],
          C.red,
          { sides: 9, cap: false, base: false },
        );
      });
    });
  },
  parts: [
    {
      // a crow that is not scared at all
      at: [0.62, 1.51, 0],
      motion: { kind: 'sway', axis: 'x', angle: 0.18, period: 1.3 },
      build(s) {
        s.put({ turn: -0.6 }, () => {
          s.scaled([0.8, 0.9, 1.25], () => s.ball(0.13, 0x3a3060, { sides: 7, rings: 4, y: 0.14 }));
          s.at(0, 0.22, 0.12, () => s.ball(0.09, 0x443a70, { sides: 6, rings: 4, y: 0.05 }));
          s.at(0, 0.27, 0.19, () => s.cyl(0.035, 0.13, C.orange, { axis: 'z', top: 0, sides: 4 }));
          for (const x of [-0.05, 0.05])
            s.block(0.03, 0.03, 0.03, C.white, { x, y: 0.29, z: 0.185 });
          s.beam([0, 0.12, -0.12], [0, 0.08, -0.3], 0.04, 0x2a2248, 0.13);
          for (const x of [-0.05, 0.05]) s.block(0.03, 0.06, 0.03, C.orange, { x });
        });
      },
    },
  ],
});

export const farmStall = model('farm-stall', {
  tags: ['stall', 'market', 'shop', 'fruit', 'farm', 'food'],
  solid: { w: 2.6, d: 1.4, h: 2.6 },
  tint: C.red,
  build(s, { tint, rnd }) {
    for (const x of [-1.25, 1.25]) {
      s.block(0.11, 2.12, 0.11, C.wood, { x, z: 0.5 });
      s.block(0.11, 2.5, 0.11, C.wood, { x, z: -0.55 });
    }
    // the counter, sloping crates full of fruit on it
    s.block(2.5, 0.8, 0.85, C.wood, { z: -0.02 });
    s.at(0, 0, 0.41, () => boardWall(s, 2.44, 0.72, 7, C.woodLight, 0.05));
    s.block(2.7, 0.08, 1.05, C.woodLight, { y: 0.8, top: tone(C.woodLight, 1.1) });
    const fruits: [number, Color, number][] = [
      [-0.88, C.red, 0.1],
      [-0.29, C.orange, 0.105],
      [0.3, C.green, 0.1],
      [0.89, C.violet, 0.09],
    ];
    for (const [x, c, r] of fruits)
      s.put({ x, y: 0.9, z: 0.02, tilt: 0.3 }, () => {
        s.block(0.54, 0.18, 0.72, C.woodDark, { top: 0x5a3424 });
        for (const q of [-0.26, 0.26]) s.block(0.05, 0.24, 0.74, C.straw, { x: q });
        for (const q of [-0.36, 0.36]) s.block(0.5, 0.24, 0.05, C.straw, { z: q });
        for (let i = 0; i < 6; i++)
          s.at(-0.13 + (i % 2) * 0.26, 0.2 + rnd() * 0.02, -0.23 + Math.floor(i / 2) * 0.23, () =>
            s.ball(r * 1.15, tone(c, 0.92 + rnd() * 0.16), { sides: 6, rings: 3 }),
          );
      });
    // the striped awning with its scalloped edge
    const n = 8;
    const [y0, z0, y1, z1] = [2.62, -0.72, 2.12, 0.86];
    for (let i = 0; i < n; i++) {
      const [a, b] = [-1.5 + (i / n) * 3, -1.5 + ((i + 1) / n) * 3];
      const c = i % 2 ? C.white : tint;
      s.sheet(
        [
          [a, y1, z1],
          [b, y1, z1],
          [b, y0, z0],
          [a, y0, z0],
        ],
        c,
        tone(c, 0.7),
      );
      const m = (a + b) / 2;
      s.sheet(
        [
          [a, y1 - 0.12, z1 + 0.02],
          [m, y1 - 0.26, z1 + 0.02],
          [b, y1 - 0.12, z1 + 0.02],
          [b, y1, z1],
          [a, y1, z1],
        ],
        tone(c, 0.92),
        tone(c, 0.7),
      );
      s.sheet(
        [
          [b, y0 - 0.2, z0 - 0.02],
          [a, y0 - 0.2, z0 - 0.02],
          [a, y0, z0],
          [b, y0, z0],
        ],
        tone(c, 0.85),
      );
    }
    s.beam([-1.3, 2.1, 0.5], [1.3, 2.1, 0.5], 0.08, C.woodDark);
    // a price board
    s.at(0.95, 0, 0.62, () =>
      s.tilt(-0.12, () => {
        s.block(0.5, 0.6, 0.06, C.wood);
        s.block(0.4, 0.44, 0.03, C.dark, { y: 0.1, z: 0.03 });
        s.at(0, 0.17, 0.052, () =>
          s.pixels(['.#.#.', '#####', '#####', '.###.', '..#..'], 0.055, { '#': C.pink }),
        );
      }),
    );
  },
});

export const hayCart = model('hay-cart', {
  tags: ['cart', 'wagon', 'farm', 'hay', 'vehicle', 'western', 'medieval'],
  solid: { w: 1.7, d: 2.6, h: 1.6 },
  variants: 3,
  build(s, { variant, rnd }) {
    const [y, w, d] = [0.62, 1.15, 2.1];
    s.mirror(() => {
      s.at(w / 2 + 0.17, 0.55, -0.05, () => {
        // a spoked wheel
        s.put({ roll: Math.PI / 2 }, () =>
          s.torus(0.48, 0.065, C.woodDark, { sides: 14, tube: 4, y: 0 }),
        );
        for (let i = 0; i < 4; i++)
          s.tilt((i / 4) * Math.PI, () => s.block(0.06, 0.94, 0.07, C.woodLight, { y: -0.47 }));
        s.at(-0.12, 0, 0, () => s.cyl(0.11, 0.24, C.coal, { axis: 'x', sides: 7 }));
      });
      // sides of two boards, the shafts
      for (const [q, k] of [
        [0.06, 0.95],
        [0.32, 1.08],
      ])
        s.put({ x: w / 2 - 0.03 + q * 0.2, y: y + q, roll: -0.2 }, () =>
          s.block(0.06, 0.22, d, tone(C.wood, k)),
        );
      for (const z of [-0.85, 0, 0.85])
        s.put({ x: w / 2 + 0.03, y, z, roll: -0.2 }, () => s.block(0.08, 0.62, 0.1, C.woodDark));
      s.beam([0.42, y - 0.02, 0.9], [0.36, 0.42, 2.2], 0.09, C.woodDark);
    });
    s.block(w, 0.1, d, C.wood, { y: y - 0.04, top: C.woodLight });
    s.block(0.1, 0.1, 1.3, C.woodDark, { y: 0.5 });
    s.beam([-0.6, 0.55, -0.05], [0.6, 0.55, -0.05], 0.1, C.coal);
    for (const z of [-d / 2, d / 2])
      for (const q of [0.06, 0.32])
        s.block(w + q * 0.4, 0.22, 0.06, tone(C.wood, 0.9 + q * 0.4), { y: y + q, z });
    s.beam([-0.4, 0.45, 2.1], [0.4, 0.45, 2.1], 0.07, C.woodLight);
    if (variant === 0) {
      crown(s, [0, 1.12, -0.35], 0.72, HAY, rnd, { squash: 0.75, seg: 8, rings: 3, deep: 0.75 });
      crown(s, [0.05, 1.08, 0.45], 0.62, tone(HAY, 1.08), rnd, { squash: 0.72, seg: 8, deep: 0.6 });
      crown(s, [-0.05, 1.5, -0.1], 0.42, C.straw, rnd, { squash: 0.7, seg: 7 });
      s.put({ x: 0.3, y: 1.2, z: 0.4, roll: -0.45, tilt: 0.25 }, () =>
        s.block(0.06, 1.05, 0.06, C.wood),
      );
    } else if (variant === 1) {
      // the harvest
      for (let i = 0; i < 10; i++)
        s.at(
          -0.34 + (i % 3) * 0.34,
          y + 0.2 + (i > 8 ? 0.24 : 0),
          i > 8 ? 0 : -0.7 + Math.floor(i / 3) * 0.66,
          () =>
            s.scaled([1, 0.82, 1], () =>
              s.ball(0.25, i % 4 === 3 ? 0xf0c84a : tone(0xff8a2a, 0.9 + rnd() * 0.2), {
                sides: 8,
                rings: 4,
              }),
            ),
        );
    }
  },
});

/** a hen about 0.4 m tall, looking to +z */
function hen(s: Sculpt, c: Color) {
  s.at(0, 0.12, 0, () => {
    s.scaled([0.85, 0.9, 1.15], () => s.ball(0.17, c, { sides: 7, rings: 5, y: 0.15 }));
    s.at(0, 0.24, 0.14, () => s.ball(0.095, tone(c, 1.06), { sides: 7, rings: 4, y: 0.06 }));
    s.at(0, 0.29, 0.21, () => s.cyl(0.035, 0.09, C.orange, { axis: 'z', top: 0, sides: 4 }));
    s.block(0.04, 0.09, 0.12, C.red, { y: 0.38, z: 0.13 });
    s.block(0.04, 0.07, 0.04, C.red, { y: 0.2, z: 0.235 });
    s.beam([0, 0.16, -0.12], [0, 0.36, -0.26], 0.06, tone(c, 0.85), 0.16);
    s.mirror(() => {
      s.block(0.03, 0.035, 0.03, C.ink, { x: 0.075, y: 0.31, z: 0.185 });
      s.scaled([0.4, 0.8, 1], () =>
        s.at(0.36, 0.2, 0, () => s.ball(0.11, tone(c, 0.86), { sides: 6, rings: 3 })),
      );
    });
  });
  for (const x of [-0.06, 0.06]) s.block(0.035, 0.14, 0.05, C.orange, { x });
}

export const chickenCoop = model('chicken-coop', {
  tags: ['chicken', 'hen', 'farm', 'animals', 'building', 'eggs', 'moving'],
  solid: { w: 1.8, d: 1.4, h: 1.9 },
  tint: 0x5a9ac8,
  build(s, { tint }) {
    for (const x of [-0.72, 0.72])
      for (const z of [-0.5, 0.5]) s.block(0.13, 0.5, 0.13, C.woodDark, { x, z });
    s.at(0, 0.48, 0, () => {
      s.block(1.75, 0.09, 1.35, C.wood);
      s.block(1.6, 0.85, 1.2, tint, { y: 0.09 });
      for (let i = 0; i < 6; i++)
        s.block(0.04, 0.83, 1.22, tone(tint, 0.86), { x: -0.67 + i * 0.268, y: 0.09 });
      s.mirror(() => {
        for (const z of [-0.57, 0.57]) s.block(0.1, 0.86, 0.1, C.white, { x: 0.77, y: 0.09, z });
      });
      // the door for hens, a heart in the gable, a window
      s.at(-0.32, 0.09, 0.6, () => {
        s.extrude(
          [
            [-0.24, 0],
            [0.24, 0],
            [0.24, 0.4],
            [0.12, 0.55],
            [-0.12, 0.55],
            [-0.24, 0.4],
          ],
          0.07,
          C.white,
        );
        s.extrude(
          [
            [-0.17, 0],
            [0.17, 0],
            [0.17, 0.36],
            [0.09, 0.47],
            [-0.09, 0.47],
            [-0.17, 0.36],
          ],
          0.1,
          C.dark,
        );
      });
      s.at(0.38, 0.62, 0.61, () => litWindow(s, 0.36, 0.32, C.white));
      s.at(0, 0.94, 0, () =>
        s.turn(Math.PI / 2, () => {
          gableWall(s, 1.2, 0.5, 1.58, tint);
          s.at(0, -0.12, 0, () => gable(s, 1.75, 0.74, 2, 0xb0503c, { rows: 3, thick: 0.09 }));
        }),
      );
      // the hens' ladder
      s.beam([-0.32, 0.1, 0.66], [-0.32, -0.46, 1.45], 0.06, C.woodLight, 0.34);
      for (let i = 1; i < 5; i++)
        s.block(0.34, 0.05, 0.05, C.woodDark, {
          x: -0.32,
          y: 0.12 - i * 0.112,
          z: 0.68 + i * 0.158,
        });
    });
    // the nest box at its side
    s.at(1.02, 0.6, 0, () => {
      s.block(0.44, 0.36, 0.9, tone(tint, 0.9));
      s.put({ y: 0.36, roll: -0.35 }, () => s.block(0.56, 0.06, 1, 0xb0503c));
    });
    s.put({ x: -0.8, z: 1.1, turn: -0.5 }, () => hen(s, 0xb8683c));
  },
  parts: [
    {
      at: [0.62, 0, 1.05],
      motion: { kind: 'sway', axis: 'x', angle: 0.22, period: 1.1 },
      build: (s) => s.turn(0.7, () => hen(s, C.white)),
    },
  ],
});

export const feedTrough = model('feed-trough', {
  tags: ['trough', 'water', 'farm', 'animals', 'western', 'cover'],
  solid: { w: 1.9, d: 0.7, h: 0.6 },
  variants: 2,
  build(s, { variant, rnd }) {
    for (const x of [-0.68, 0.68]) {
      s.beam([x, 0, 0.36], [x, 0.44, -0.2], 0.1, C.woodDark);
      s.beam([x + 0.02, 0, -0.36], [x + 0.02, 0.44, 0.2], 0.1, C.woodDark);
    }
    const [out, inn] = [
      [
        [-0.22, 0.2],
        [0.22, 0.2],
        [0.38, 0.62],
        [-0.38, 0.62],
      ] as V2[],
      variant ? HAY : C.water,
    ];
    s.turn(Math.PI / 2, () => {
      s.extrude(out, 1.9, C.wood, { side: tone(C.wood, 1.02) });
      for (const z of [-0.95, 0.95])
        s.at(0, 0, z, () =>
          s.extrude(
            [
              [-0.27, 0.16],
              [0.27, 0.16],
              [0.44, 0.68],
              [-0.44, 0.68],
            ],
            0.09,
            C.woodLight,
            { back: C.woodLight },
          ),
        );
      for (const x of [-0.385, 0.385]) s.block(0.08, 0.1, 1.86, C.woodLight, { x, y: 0.57 });
    });
    s.block(1.8, 0.02, 0.66, inn, { y: 0.62, top: tone(inn, 1.1) });
    if (variant) {
      for (let i = 0; i < 5; i++)
        crown(
          s,
          [-0.65 + i * 0.32, 0.66, (i % 2) * 0.1 - 0.05],
          0.27,
          tone(HAY, 0.95 + rnd() * 0.2),
          rnd,
          { squash: 0.5, seg: 6 },
        );
      return;
    }
    s.block(0.5, 0.012, 0.05, C.foam, { x: -0.35, y: 0.642, z: 0.12 });
    s.block(0.3, 0.012, 0.05, C.foam, { x: 0.3, y: 0.642, z: -0.12 });
    // the pump
    s.at(0.6, 0, -0.62, () => {
      s.block(0.17, 1.25, 0.17, C.leaf, { top: C.green });
      s.beam([0, 1.02, 0], [0, 0.92, 0.36], 0.1, C.leaf);
      s.beam([-0.05, 1.18, 0], [-0.52, 0.88, -0.04], 0.06, C.coal);
      s.at(0, 1.25, 0, () => s.dome(0.12, C.green, { sides: 6, rings: 2 }));
    });
  },
});

export const appleTree = model('apple-tree', {
  tags: ['tree', 'apple', 'fruit', 'farm', 'garden', 'season', 'blossom'],
  solid: { r: 0.3, h: 3.4 },
  variants: 4,
  build(s, { variant, rnd }) {
    const bark = 0x7a5238;
    if (variant === SEASON.winter) {
      bareTree(s, rnd, { height: 3.3, radius: 1.35, bark, snow: true });
      return;
    }
    const leaf = [0x4fae3c, 0xe0902e, 0, 0xf8bcd6][variant];
    leafy(s, 0, 0, 0, {
      height: 3.4,
      radius: 1.45,
      seed: Math.floor(rnd() * 1e6),
      leaf: rgb(leaf),
      trunk: rgb(bark),
    });
    const spring = variant === SEASON.spring;
    const n = variant === SEASON.spring ? 26 : 15;
    for (let i = 0; i < n; i++) {
      const a = i * 2.4;
      const up = -0.5 + ((i * 7) % n) / (n - 2);
      const d = Math.cos(up) * 1.27;
      s.at(Math.sin(a) * d, 2.05 + Math.sin(up) * 0.98, Math.cos(a) * d, () => {
        if (spring)
          s.put({ turn: a, tilt: Math.PI / 2 - up }, () => blossom(s, 0.17, C.white, C.pink));
        else s.ball(0.12, i % 4 ? C.red : 0xffb03c, { sides: 6, rings: 4 });
      });
    }
    if (spring) return;
    // a basket of windfalls
    s.at(0.85, 0, 0.75, () => {
      s.cyl(0.24, 0.28, 0xb8803c, { top: 0.32, sides: 9, cap: C.woodDark });
      s.at(0, 0.2, 0, () => s.torus(0.31, 0.04, 0xd8a058, { sides: 9, tube: 4 }));
      for (let i = 0; i < 5; i++)
        s.at(Math.sin(i * 1.3) * 0.15, 0.32, Math.cos(i * 1.3) * 0.15, () =>
          s.ball(0.105, i % 2 ? C.red : 0xe84a3c, { sides: 6, rings: 4 }),
        );
    });
    s.at(-0.7, 0.08, 0.7, () => s.ball(0.1, C.red, { sides: 6, rings: 4 }));
  },
});

export const greenhouse = model('greenhouse', {
  tags: ['greenhouse', 'glass', 'garden', 'farm', 'building', 'night'],
  solid: { w: 3, d: 4, h: 2.7 },
  build(s) {
    const [w, d, h] = [3, 4, 1.65];
    const [frame, glass] = [C.white, 0xa8e4e8];
    s.block(w + 0.1, 0.42, d + 0.1, C.brick, { top: tone(C.brick, 1.2) });
    // panes; what grows behind them is painted on the glass
    const panes = (len: number, n: number, door: boolean) => {
      const pw = len / n;
      for (let i = 0; i < n; i++) {
        const x = (i + 0.5) * pw - len / 2;
        if (door && i === (n - 1) / 2) continue;
        s.panel(pw, h - 0.42, tone(glass, i % 2 ? 0.94 : 1.02), { x, y: 0.42 });
        const c = [0x5ab84a, 0x3f9a44, 0x7ac85a][i % 3];
        const k = 0.42 + ((i * 5) % 4) * 0.13;
        s.at(x, 0.42, 0.012, () => {
          s.poly(
            [
              [-pw * 0.42, 0, 0],
              [pw * 0.42, 0, 0],
              [pw * 0.3, k * 0.7, 0],
              [0, k + 0.12, 0],
              [-pw * 0.34, k * 0.6, 0],
            ],
            rgb(c),
          );
          s.disc(0.075, [C.red, C.yellow, C.pink][i % 3], {
            sides: 6,
            x: pw * 0.12,
            y: k * 0.45,
            z: 0.01,
          });
          s.disc(0.06, [C.red, C.yellow, C.pink][i % 3], {
            sides: 6,
            x: -pw * 0.16,
            y: k * 0.2 + 0.08,
            z: 0.01,
          });
        });
      }
      for (let i = 0; i <= n; i++)
        s.block(0.09, h - 0.42, 0.1, frame, { x: i * pw - len / 2, y: 0.42 });
      s.block(len + 0.1, 0.1, 0.12, frame, { y: h });
    };
    s.at(0, 0, d / 2, () => panes(w, 3, true));
    s.put({ z: -d / 2, turn: Math.PI }, () => panes(w, 4, false));
    s.mirror(() => s.put({ x: w / 2, turn: Math.PI / 2 }, () => panes(d, 5, false)));
    // the door
    s.at(0, 0, d / 2 + 0.03, () => {
      s.block(0.98, 1.72, 0.1, 0x3f9a6a);
      s.block(0.74, 1.05, 0.05, glass, { y: 0.52, z: 0.045 });
      s.block(0.06, 1.05, 0.03, 0x3f9a6a, { y: 0.52, z: 0.08 });
      s.block(0.74, 0.06, 0.032, 0x3f9a6a, { y: 1, z: 0.08 });
      s.at(0.4, 0.85, 0.08, () => s.ball(0.05, C.gold, { sides: 5, rings: 3 }));
    });
    // the glass roof
    const [rise, half] = [0.95, w / 2 + 0.12];
    for (const f of [1, -1])
      s.put({ y: h + 0.08, z: (f * d) / 2, turn: f > 0 ? 0 : Math.PI }, () => {
        s.poly(
          [
            [-half, 0, 0],
            [half, 0, 0],
            [0, rise, 0],
          ],
          tone(glass, 0.9),
        );
        s.beam([0, 0, 0.02], [0, rise, 0.02], 0.08, frame);
      });
    s.mirror(() => {
      const n = 5;
      for (let i = 0; i < n; i++) {
        const [a, b] = [(i / n - 0.5) * d, ((i + 1) / n - 0.5) * d];
        s.poly(
          [
            [half, h + 0.08, b],
            [half, h + 0.08, a],
            [0, h + 0.08 + rise, a],
            [0, h + 0.08 + rise, b],
          ],
          tone(glass, i % 2 ? 1.04 : 1.12),
        );
        // a shine across the pane
        s.poly(
          [
            [half * 0.8, h + 0.1 + rise * 0.2, a + 0.42],
            [half * 0.8, h + 0.1 + rise * 0.2, a + 0.24],
            [half * 0.25, h + 0.1 + rise * 0.75, a + 0.42],
            [half * 0.25, h + 0.1 + rise * 0.75, a + 0.6],
          ],
          rgb(C.white),
        );
      }
      for (let i = 0; i <= n; i++) {
        const z = (i / n - 0.5) * d;
        s.beam([half + 0.02, h + 0.1, z], [0, h + 0.1 + rise, z], 0.08, frame);
      }
      s.beam([half, h + 0.08, -d / 2 - 0.04], [half, h + 0.08, d / 2 + 0.04], 0.1, frame);
    });
    s.beam([0, h + 0.12 + rise, -d / 2 - 0.06], [0, h + 0.12 + rise, d / 2 + 0.06], 0.13, frame);
    // pots beside the door
    for (const x of [-1, 1.05])
      s.at(x, 0, d / 2 + 0.42, () => {
        s.cyl(0.15, 0.28, 0xc86a44, { top: 0.21, sides: 8, cap: 0x5a3424 });
        for (let i = 0; i < 6; i++)
          blade(
            s,
            [0, 0.27, 0],
            [Math.cos(i) * 0.22, 0.62, Math.sin(i) * 0.22],
            0.12,
            i % 2 ? 0x58b03c : 0x74c84a,
          );
      });
  },
});

export const farmFence = model('farm-fence', {
  tags: ['fence', 'wood', 'farm', 'garden', 'border', 'modular', 'western'],
  solid: { w: 2, d: 0.2, h: 1 },
  variants: 4,
  build(s, { variant, rnd }) {
    // 2 m, a post at each end; rails, white pickets, broken, snowed in
    if (variant === 1) {
      for (const y of [0.25, 0.68]) s.block(2, 0.1, 0.06, tone(C.white, 0.86), { y, z: -0.05 });
      for (let i = 0; i < 7; i++)
        s.at(-0.86 + i * 0.287, 0, 0.02, () =>
          s.extrude(
            [
              [-0.085, 0],
              [0.085, 0],
              [0.085, 0.82],
              [0, 0.97],
              [-0.085, 0.82],
            ],
            0.07,
            C.white,
          ),
        );
      return;
    }
    const snow = variant === 3;
    for (const x of [-0.93, 0.93]) {
      s.put({ x, roll: variant === 2 && x > 0 ? -0.22 : 0 }, () => {
        s.block(0.16, 1.05, 0.16, C.woodDark, { top: C.woodLight, bevel: 0.03 });
        if (snow) s.block(0.21, 0.12, 0.21, C.snow, { y: 1.03, bevel: 0.06 });
      });
    }
    if (variant === 2) {
      s.beam([-1, 0.78, 0.09], [0.1, 0.72, 0.09], 0.07, C.wood, 0.14);
      s.beam([-1, 0.38, 0.09], [0.96, 0.03, 0.22], 0.07, tone(C.wood, 1.1), 0.14);
      s.beam([1.08, 0.66, 0.1], [0.55, 0.52, 0.1], 0.07, C.wood, 0.14);
      return;
    }
    for (const y of [0.34, 0.74]) {
      s.put({ y, z: 0.1, roll: (rnd() - 0.5) * 0.04 }, () => {
        s.block(2, 0.15, 0.07, y > 0.5 ? C.woodLight : C.wood);
        if (snow) s.block(1.9, 0.08, 0.12, C.snow, { y: 0.145, bevel: 0.04 });
      });
    }
  },
});

export const farmGate = model('farm-gate', {
  tags: ['gate', 'fence', 'wood', 'farm', 'door', 'start', 'goal', 'western'],
  variants: 2,
  build(s, { variant }) {
    // 3 m between two high posts; closed or open
    for (const x of [-1.6, 1.6]) {
      s.block(0.24, 2.5, 0.24, C.woodDark, { x });
      s.block(0.34, 0.2, 0.34, C.stone, { x, bevel: 0.05 });
    }
    s.beam([-1.95, 2.5, 0], [1.95, 2.5, 0], 0.22, C.wood);
    s.mirror(() => s.beam([1.55, 2, 0], [1.1, 2.45, 0], 0.12, C.woodDark));
    // the sign: a horse shoe
    for (const x of [-0.5, 0.5]) s.block(0.05, 0.24, 0.05, C.coal, { x, y: 2.18 });
    s.block(1.3, 0.46, 0.09, C.woodLight, { y: 1.74 });
    for (const f of [0, Math.PI])
      s.put({ turn: f }, () =>
        s.at(0, 1.79, 0.05, () =>
          s.pixels(
            ['##.##', '#...#', '#...#', '##.##', '.###.'],
            0.07,
            { '#': C.gold },
            { d: 0.02 },
          ),
        ),
      );
    s.mirror(() =>
      s.put({ x: 1.46, turn: variant ? 1.15 : 0 }, () => {
        // a leaf of the gate, its hinge at the post
        for (const x of [-0.08, -1.36]) s.block(0.13, 1.1, 0.09, C.wood, { x, y: 0.12 });
        for (const y of [0.24, 0.62, 1])
          s.block(1.3, 0.14, 0.06, C.woodLight, { x: -0.72, y, z: 0.05 });
        s.beam([-0.12, 0.25, 0.1], [-1.32, 1.08, 0.1], 0.05, C.wood, 0.12);
        s.block(0.18, 0.06, 0.12, C.coal, { x: -0.02, y: 0.3 });
        s.block(0.18, 0.06, 0.12, C.coal, { x: -0.02, y: 1.04 });
      }),
    );
  },
});

export const farmWell = model('farm-well', {
  tags: ['well', 'water', 'farm', 'village', 'medieval', 'heal', 'wish'],
  solid: { r: 0.8, h: 2.4 },
  tint: 0xb0503c,
  build(s, { rnd, tint }) {
    // a ring of stones in three courses
    for (let k = 0; k < 3; k++)
      s.ring(
        9,
        0.7,
        () =>
          s.block(0.52, 0.26, 0.26, tone(0x9088a4, 0.86 + rnd() * 0.3), {
            y: k * 0.25,
            bevel: 0.04,
          }),
        (k % 2) * 0.35,
      );
    s.cyl(0.62, 0.02, C.dark, { sides: 10 });
    s.at(0, 0.42, 0, () => s.cyl(0.62, 0.02, tone(C.water, 0.75), { sides: 10 }));
    s.mirror(() => s.block(0.14, 2, 0.14, C.woodDark, { x: 0.78 }));
    s.at(0, 1.9, 0, () =>
      s.turn(Math.PI / 2, () => {
        gableWall(s, 1, 0.45, 1.6, C.wood);
        s.at(0, -0.1, 0, () => gable(s, 1.6, 0.72, 2.1, tint, { rows: 3, thick: 0.09 }));
      }),
    );
    s.at(-0.9, 1.42, 0, () => s.cyl(0.075, 1.8, C.wood, { axis: 'x', sides: 6 }));
    s.at(-0.2, 1.42, 0, () => s.cyl(0.14, 0.4, C.straw, { axis: 'x', sides: 8 }));
    s.beam([0.95, 1.42, 0], [0.95, 1.12, 0.12], 0.06, C.coal);
    s.beam([0.93, 1.12, 0.12], [1.16, 1.12, 0.12], 0.07, C.woodLight);
    s.at(-0.95, 0, 0.62, () => crown(s, [0, 0.1, 0], 0.2, C.moss, rnd, { squash: 0.7, seg: 6 }));
  },
  parts: [
    {
      at: [0, 1.32, 0],
      motion: { kind: 'slide', to: [0, -0.42, 0], period: 6 },
      build(s) {
        // the rope is inside the drum when the bucket is up
        s.block(0.05, 0.42, 0.05, C.straw, { y: -0.32 });
        s.at(0, -0.62, 0, () => {
          s.cyl(0.14, 0.26, C.wood, { top: 0.18, sides: 8, cap: C.water });
          s.at(0, 0.1, 0, () =>
            s.lathe(
              [
                [0.17, 0],
                [0.18, 0.06],
              ],
              C.steel,
              { sides: 8, cap: false, base: false },
            ),
          );
        });
      },
    },
  ],
});

export const beeHive = model('bee-hive', {
  tags: ['bees', 'honey', 'farm', 'garden', 'nest', 'moving', 'hazard'],
  solid: { r: 0.45, h: 1.4 },
  variants: 2,
  build(s, { variant }) {
    if (variant) {
      // a modern one: stacked coloured boxes
      for (const x of [-0.24, 0.24]) s.block(0.1, 0.3, 0.6, C.woodDark, { x });
      const c = [C.white, C.yellow, 0x7ac0e0];
      for (let i = 0; i < 3; i++) {
        s.block(0.72, 0.31, 0.66, c[i], { y: 0.3 + i * 0.32, top: tone(c[i], 1.05) });
        s.block(0.24, 0.05, 0.03, tone(c[i], 0.6), { y: 0.45 + i * 0.32, z: 0.34 });
      }
      s.block(0.84, 0.1, 0.78, C.steel, { y: 1.26, top: C.silver });
      s.block(0.5, 0.05, 0.16, C.wood, { y: 0.3, z: 0.4 });
      s.block(0.36, 0.06, 0.02, C.dark, { y: 0.35, z: 0.335 });
      return;
    }
    // a straw skep on a little table
    s.ring(4, 0.36, () => s.beam([0, 0, 0.06], [0, 0.48, -0.04], 0.09, C.woodDark), Math.PI / 4);
    s.block(0.95, 0.09, 0.95, C.wood, { y: 0.46, top: C.woodLight });
    s.at(0, 0.55, 0, () => {
      const line: V2[] = [];
      const r = [0.4, 0.43, 0.42, 0.37, 0.28, 0.15];
      r.forEach((q, i) => line.push([q - 0.035, i * 0.135], [q + 0.02, i * 0.135 + 0.065]));
      line.push([0, r.length * 0.135]);
      s.lathe(
        line,
        line.map((_, i) => (i % 2 ? tone(HAY, 0.86) : tone(HAY, 1.08))),
        { sides: 10 },
      );
      s.at(0, 0.02, 0.4, () =>
        s.extrude(
          [
            [-0.1, 0],
            [0.1, 0],
            [0.1, 0.09],
            [0, 0.17],
            [-0.1, 0.09],
          ],
          0.08,
          C.dark,
        ),
      );
    });
  },
  parts: [0, 1, 2].map((i) => ({
    at: [0, 0.8 + i * 0.28, 0],
    motion: [
      { kind: 'spin', speed: [1.5, -1.9, 2.2][i] },
      { kind: 'bob', height: 0.12, period: 1.1 + i * 0.3 },
    ],
    build(s) {
      s.put({ turn: i * 2.1 }, () =>
        s.put({ z: 0.72 - i * 0.06, turn: ((i === 1 ? -1 : 1) * Math.PI) / 2 }, () => {
          // three stripes and a pair of wings
          for (const [z, r, c] of [
            [-0.07, 0.055, C.yellow],
            [0, 0.07, C.ink],
            [0.07, 0.06, C.yellow],
          ])
            s.at(0, 0, z, () => s.ball(r, c, { sides: 6, rings: 3 }));
          s.mirror(() =>
            s.sheet(
              [
                [0.02, 0.05, 0],
                [0.15, 0.14, -0.05],
                [0.13, 0.15, 0.06],
              ],
              C.white,
            ),
          );
        }),
      );
    },
  })),
});

// ---------------------------------------------------------------- winter

export const snowman = model('snowman', {
  tags: ['snowman', 'winter', 'snow', 'christmas', 'cover', 'funny'],
  solid: { r: 0.5, h: 1.9 },
  tint: C.red,
  variants: 2,
  build(s, { tint, variant }) {
    flat(s, () => s.dome(0.75, C.snow, { sides: 10, rings: 2, squash: 0.18 }));
    s.ball(0.54, C.snow, { sides: 10, rings: 7, y: 0.5 });
    s.ball(0.39, C.snow, { sides: 10, rings: 6, y: 1.14 });
    s.ball(0.28, C.snow, { sides: 10, rings: 6, y: 1.62 });
    const dot = (x: number, y: number, z: number, r = 0.045) =>
      s.at(x, y, z, () => s.ball(r, C.ink, { sides: 6, rings: 3 }));
    for (const x of [-0.1, 0.1]) dot(x, 1.68, 0.25);
    [-0.13, -0.065, 0, 0.065, 0.13].forEach((x) => dot(x, 1.49 + x * x * 3, 0.245, 0.026));
    for (const y of [0.98, 1.14, 1.3]) dot(0, y, 0.37 - Math.abs(y - 1.14) * 0.3);
    s.at(0, 1.6, 0.24, () => s.cyl(0.055, 0.36, C.orange, { axis: 'z', top: 0, sides: 6 }));
    // the scarf
    s.at(0, 1.33, 0, () =>
      s.lathe(
        [
          [0.27, 0],
          [0.33, 0.06],
          [0.27, 0.13],
        ],
        [tone(tint, 0.9), tint],
        { sides: 10, base: tone(tint, 0.6), cap: false },
      ),
    );
    s.put({ x: 0.16, y: 0.92, z: 0.34, tilt: 0.06, roll: 0.12 }, () => {
      s.block(0.14, 0.46, 0.07, tint);
      s.block(0.15, 0.07, 0.08, C.white, { y: 0.08 });
    });
    // arms of twigs
    s.mirror((side) => {
      const y = side > 0 ? 1.62 : 1;
      limb(s, [0.33, 1.2, 0.02], [0.82, y, 0.1], 0.035, 0.028, C.woodDark, 5);
      s.beam(
        [0.72, 1.2 + (y - 1.2) * 0.8, 0.08],
        [0.9, 1.2 + (y - 1.2) * 0.75, 0.16],
        0.04,
        C.woodDark,
      );
      s.beam([0.8, y, 0.1], [0.86, y + 0.15, 0.06], 0.04, C.woodDark);
    });
    if (variant) {
      // a pot as its hat
      s.put({ y: 1.8, roll: 0.14 }, () => {
        s.lathe(
          [
            [0.24, 0],
            [0.26, 0.26],
            [0.29, 0.29],
          ],
          [C.slate, C.steel],
          { sides: 10, cap: C.steel },
        );
        s.beam([0.24, 0.2, 0], [0.55, 0.26, 0], 0.06, C.coal);
      });
      return;
    }
    s.put({ y: 1.84, roll: -0.1, tilt: -0.05 }, () => {
      s.cyl(0.36, 0.05, C.dark, { sides: 10, cap: C.coal });
      s.cyl(0.23, 0.38, C.dark, { top: 0.25, sides: 10, cap: C.coal });
      s.at(0, 0.05, 0, () =>
        s.lathe(
          [
            [0.245, 0],
            [0.25, 0.09],
          ],
          tint,
          { sides: 10, cap: false, base: false },
        ),
      );
    });
  },
});

export const igloo = model('igloo', {
  tags: ['igloo', 'winter', 'snow', 'building', 'hideout', 'landmark', 'spawn', 'arctic'],
  solid: { r: 1.6, h: 1.9 },
  build(s, { rnd }) {
    // courses of ice blocks, each a little further in; every block its own tone
    const [R, rows] = [1.65, 5];
    const ring = (k: number): V2 => {
      const a = (k / rows) * 1.35;
      return [Math.cos(a) * R, Math.sin(a) * R * 1.1];
    };
    for (let k = 0; k < rows; k++) {
      const n = 14 - k * 2;
      const [r0, y0] = ring(k);
      const [r1, y1] = ring(k + 1);
      for (let i = 0; i < n; i++) {
        const [a, b] = [((i + (k % 2) * 0.5) / n) * TAU, ((i + 1 + (k % 2) * 0.5) / n) * TAU];
        const p = (q: number, r: number, y: number): V3 => [Math.sin(q) * r, y, Math.cos(q) * r];
        // the joint is a dark line below and beside each block
        const [m, g] = [0.018, 0.035];
        s.poly([p(a, r0, y0), p(b, r0, y0), p(b, r1, y1), p(a, r1, y1)], rgb(0x9ab8dc));
        const out = 0.05;
        const q: V3[] = [
          p(a + m, r0 + out, y0 + g),
          p(b - m, r0 + out, y0 + g),
          p(b - m, r1 + out, y1),
          p(a + m, r1 + out, y1),
        ];
        s.poly(q, tone(0xe6f0ff, 0.93 + rnd() * 0.1));
        s.poly([p(a + m, r1, y1), q[3], q[2], p(b - m, r1, y1)], rgb(C.white));
      }
    }
    const [r, y] = ring(rows);
    s.at(0, y - 0.02, 0, () => s.cyl(r + 0.05, 0.12, C.snow, { top: r * 0.6, sides: 8 }));
    // the way in
    s.at(0, 0, 1.72, () => {
      const bow = (q: number): V2[] =>
        Array.from({ length: 9 }, (_, i) => [
          Math.cos((i / 8) * Math.PI) * q,
          Math.sin((i / 8) * Math.PI) * q * 1.15,
        ]);
      s.extrude([...bow(0.82), ...bow(0.55).reverse()], 1, 0xdce8fc, { side: 0xeaf2ff });
      s.extrude([...bow(0.88), ...bow(0.55).reverse()], 0.24, C.white, { side: 0xc8d8f0 });
      s.at(0, 0, 0.42, () =>
        s.extrude([...bow(0.88), ...bow(0.55).reverse()], 0.24, C.white, { side: 0xc8d8f0 }),
      );
      s.at(0, 0, 0.2, () => s.extrude(bow(0.56), 0.02, C.navy));
      s.glow(() => s.at(0, 0, 0.225, () => s.extrude(bow(0.34), 0, 0xffb84a)));
    });
    for (const [x, z, q] of [
      [-1.5, 1.1, 0.4],
      [1.6, 0.9, 0.48],
      [1.1, -1.4, 0.45],
      [-1.4, -1.1, 0.4],
    ])
      drift(s, [x, 0.04, z], q, rnd, { squash: 0.4, seg: 7 });
  },
});

export const iceBlock = model('ice-block', {
  tags: ['ice', 'winter', 'arctic', 'cover', 'wall', 'fish', 'modular'],
  solid: { w: 1, d: 1, h: 1 },
  variants: 3,
  build(s, { variant, rnd }) {
    const cube = (w: number, k = 1) => {
      s.block(w, w, w, tone(0x8accf4, k), { top: tone(0xd8f2ff, k), bevel: 0.1 * w });
      // shines on every side
      s.ring(4, w / 2 + 0.012, () => {
        s.poly(
          [
            [-0.36 * w, 0.42 * w, 0],
            [-0.36 * w, 0.28 * w, 0],
            [0.02 * w, 0.8 * w, 0],
            [-0.12 * w, 0.8 * w, 0],
          ],
          tone(0xd8f2ff, 1),
        );
        s.poly(
          [
            [-0.1 * w, 0.42 * w, 0],
            [-0.1 * w, 0.34 * w, 0],
            [0.22 * w, 0.8 * w, 0],
            [0.14 * w, 0.8 * w, 0],
          ],
          tone(0xc0e6fc, 1),
        );
      });
    };
    if (variant === 0) cube(1);
    else if (variant === 1) {
      // a fish frozen in it
      cube(1);
      for (const f of [0, 1, 2, 3])
        s.put({ turn: (f * Math.PI) / 2 }, () =>
          s.at(0.02, 0.2, 0.53, () =>
            s.pixels(
              [
                '.....##...',
                '#..######.',
                '##########',
                '.#######o#',
                '##########',
                '#..######.',
                '.....##...',
              ],
              0.075,
              { '#': f % 2 ? 0x3a78c8 : 0xff8a4a, o: C.ink },
            ),
          ),
        );
    } else {
      s.put({ x: -0.26, z: 0.1, turn: 0.1 }, () => cube(0.52));
      s.put({ x: 0.3, z: 0.06, turn: -0.2 }, () => cube(0.5, 0.95));
      s.put({ x: 0, z: -0.42, turn: 0.4 }, () => cube(0.46, 0.92));
      s.put({ x: 0.02, y: 0.51, z: -0.02, turn: 0.5 }, () => cube(0.48, 1.04));
    }
    for (let i = 0; i < 3; i++)
      s.put({ turn: i * 2.2 + 0.5 }, () =>
        s.at(0, 0, 0.78, () => drift(s, [0, 0.02, 0], 0.17, rnd, { squash: 0.5, seg: 6 })),
      );
  },
});

export const snowFort = model('snow-fort', {
  tags: ['snow', 'winter', 'wall', 'cover', 'snowball', 'modular', 'base'],
  solid: { w: 2.2, d: 0.7, h: 1 },
  tint: C.cyan,
  build(s, { rnd, tint }) {
    s.block(2.2, 0.72, 0.6, 0xdce8fc, { top: C.snow, bevel: 0.08 });
    for (const x of [-0.8, 0, 0.8])
      s.block(0.5, 0.36, 0.56, 0xe6f0ff, { x, y: 0.7, top: C.white, bevel: 0.08 });
    for (const [x, y] of [
      [-0.7, 0.12],
      [0.05, 0.12],
      [0.75, 0.12],
      [-0.35, 0.42],
      [0.4, 0.42],
    ])
      for (const f of [0, Math.PI])
        s.put({ turn: f }, () => s.block(0.62, 0.22, 0.04, C.white, { x, y, z: 0.3 }));
    for (let i = 0; i < 5; i++)
      drift(s, [-1 + i * 0.5, 0.03, 0.38], 0.24, rnd, { squash: 0.5, seg: 6 });
    // snowballs, ready to be thrown
    for (const [x, y, z] of [
      [0.62, 0.12, -0.52],
      [0.86, 0.12, -0.5],
      [0.74, 0.12, -0.72],
      [0.74, 0.31, -0.58],
    ])
      s.at(x, y, z, () => s.ball(0.125, C.white, { sides: 7, rings: 5 }));
    s.block(0.05, 1.2, 0.05, C.woodDark, { x: -0.95, y: 0.6 });
    s.at(-0.93, 1.45, 0, () =>
      s.sheet(
        [
          [0, 0, 0],
          [0.5, 0.17, 0],
          [0, 0.34, 0],
        ],
        tint,
      ),
    );
  },
});

export const sledge = model('sledge', {
  tags: ['sledge', 'sleigh', 'winter', 'snow', 'vehicle', 'christmas'],
  solid: { w: 0.8, d: 1.7, h: 0.6 },
  tint: C.red,
  variants: 2,
  build(s, { tint, variant, rnd }) {
    // two runners bent up at the front (+z)
    s.mirror(() => {
      s.at(0.32, 0, 0, () => {
        const pts: V3[] = [
          [0, 0.04, -0.85],
          [0, 0.04, 0.5],
          [0, 0.12, 0.75],
          [0, 0.32, 0.9],
          [0, 0.5, 0.82],
        ];
        for (let i = 0; i < 4; i++) s.beam(pts[i], pts[i + 1], 0.07, tint, 0.07);
        for (const z of [-0.6, 0.3]) s.block(0.07, 0.28, 0.09, C.wood, { y: 0.06, z });
      });
    });
    for (const z of [-0.6, 0.3]) s.block(0.76, 0.07, 0.1, C.wood, { y: 0.3, z });
    for (let i = 0; i < 4; i++)
      s.block(0.16, 0.05, 1.5, tone(C.woodLight, i % 2 ? 0.94 : 1.06), {
        x: -0.285 + i * 0.19,
        y: 0.37,
        z: -0.1,
      });
    s.beam([-0.34, 0.48, 0.82], [0.34, 0.48, 0.82], 0.07, tint);
    if (!variant) {
      // the rope lies in a bow
      s.beam([-0.3, 0.5, 0.84], [-0.1, 0.05, 1.25], 0.05, C.straw);
      s.beam([0.3, 0.5, 0.84], [0.1, 0.05, 1.25], 0.05, C.straw);
      s.beam([-0.12, 0.04, 1.25], [0.12, 0.04, 1.25], 0.06, C.wood);
      return;
    }
    // loaded with presents and a sack
    crown(s, [0, 0.75, -0.45], 0.4, 0x8a5a34, rnd, { squash: 1, seg: 8, rings: 3 });
    s.at(0, 1.02, -0.45, () => s.cyl(0.13, 0.2, 0x9a6a3c, { top: 0.22, sides: 7 }));
    s.at(0, 1.03, -0.45, () => s.cyl(0.16, 0.05, C.yellow, { sides: 7 }));
    s.put({ x: -0.14, y: 0.42, z: 0.2, turn: 0.2 }, () => parcel(s, 0.4, 0.34, C.teal, C.white));
    s.put({ x: 0.2, y: 0.42, z: 0.34, turn: -0.3 }, () => parcel(s, 0.28, 0.26, C.pink, C.yellow));
  },
});

/** a parcel with a ribbon and a bow */
function parcel(s: Sculpt, w: number, h: number, c: Color, ribbon: Color) {
  s.block(w, h * 0.78, w, c);
  s.block(w * 1.08, h * 0.24, w * 1.08, tone(c, 1.08), { y: h * 0.76, top: tone(c, 1.22) });
  const b = w * 0.18;
  s.block(b, h * 1.012, w * 1.11, ribbon);
  s.block(w * 1.11, h * 1.015, b, ribbon);
  s.at(0, h * 1.01, 0, () => {
    s.mirror(() =>
      s.roll(0.5, () =>
        s.extrude(
          [
            [0, 0],
            [w * 0.36, -w * 0.12],
            [w * 0.36, w * 0.18],
          ],
          w * 0.18,
          ribbon,
        ),
      ),
    );
    s.ball(w * 0.1, ribbon, { sides: 6, rings: 3, y: w * 0.05 });
  });
}

export const snowCabin = model('snow-cabin', {
  tags: ['cabin', 'house', 'winter', 'snow', 'landmark', 'ski', 'christmas', 'night'],
  solid: { w: 3.8, d: 3.2, h: 4 },
  build(s, { rnd }) {
    logCabin(s, { roof: 0x8a4a3a, snow: rnd, wood: 0x9a5f3a });
    // a wreath on the door, icicles, drifts of snow, skis at the wall
    s.at(-0.55, 1.5, 1.74, () => {
      s.tilt(Math.PI / 2, () => s.torus(0.18, 0.06, 0x3f8a48, { sides: 9, tube: 5, y: 0 }));
      s.block(0.14, 0.1, 0.06, C.red, { y: -0.24, z: 0.05 });
    });
    for (const x of [-1, 1])
      for (let i = 0; i < 6; i++)
        s.put({ x: x * 2.13, y: 1.84, z: -1.6 + i * 0.62 }, () =>
          s.scaled([1, -1, 1], () =>
            s.lathe(
              [
                [0.055, 0],
                [0, 0.2 + rnd() * 0.24],
              ],
              0xc8ecff,
              { sides: 5 },
            ),
          ),
        );
    for (const [x, z, r] of [
      [-1.75, 1.75, 0.55],
      [1.1, 1.85, 0.6],
      [2.05, 1.1, 0.6],
      [2.1, -0.9, 0.65],
      [-2, -1, 0.65],
      [0, -1.85, 0.7],
    ])
      drift(s, [x, 0.03, z], r, rnd, { squash: 0.45, seg: 7 });
    for (const [x, c] of [
      [1.62, C.red],
      [1.82, C.red],
    ])
      s.put({ x, y: 0.1, z: 1.92, tilt: -0.1 }, () => {
        s.block(0.13, 1.5, 0.05, c);
        s.put({ y: 1.49, tilt: 0.45 }, () => s.block(0.13, 0.2, 0.05, tone(c, 1.2)));
        s.block(0.14, 0.12, 0.06, C.white, { y: 0.7 });
      });
  },
  parts: [
    {
      at: [1, 4.3, -0.7],
      motion: [
        { kind: 'bob', height: 0.12, period: 3.2 },
        { kind: 'pulse', amount: 0.1, period: 2.6 },
      ],
      build(s, { rnd }) {
        for (const [x, y, r] of [
          [0, 0, 0.2],
          [0.14, 0.36, 0.27],
          [0.02, 0.8, 0.34],
        ])
          crown(s, [x, y, 0], r, C.white, rnd, { seg: 6, squash: 0.85 });
      },
    },
  ],
});

export const skiGate = model('ski-gate', {
  tags: ['ski', 'gate', 'slalom', 'winter', 'sport', 'checkpoint', 'race'],
  tint: C.red,
  build(s, { rnd }) {
    // two poles 2.4 m apart in little heaps of snow; the cloths are parts
    for (const x of [-1.52, -0.88, 0.88, 1.52])
      drift(s, [x, 0.02, 0], 0.19, rnd, { squash: 0.6, seg: 7 });
  },
  parts: [-1, 1].map((k) => ({
    at: [k * 1.2, 0, 0],
    motion: { kind: 'sway', axis: 'z', angle: 0.05, period: 1.9, phase: k * 0.2 },
    build(s, { tint }) {
      for (const x of [-0.32, 0.32]) {
        s.at(x * 1, 0, 0, () => s.cyl(0.04, 1.75, tint, { sides: 6, cap: C.white }));
      }
      s.block(0.62, 0.72, 0.04, tint, { y: 0.92 });
      s.block(0.62, 0.16, 0.05, C.white, { y: 1.2 });
      s.block(0.62, 0.09, 0.05, C.white, { y: 0.98 });
    },
  })),
});

export const frozenPond = model('frozen-pond', {
  tags: ['pond', 'ice', 'winter', 'skating', 'lake', 'fishing', 'hazard'],
  build(s, { rnd }) {
    const line = outline(14, 1.75, rnd, { rough: 0.1, sx: 1.25 });
    pond(s, line, { bank: 0xc8d8f0, rim: C.snow, water: 0x9ad4f0 });
    flat(s, () => {
      // cracks and traces of skates
      const crack = (a: V2, b: V2, w: number, c: Color) =>
        s.along([a[0], 0.092, a[1]], [b[0], 0.092, b[1]], (len) =>
          s.sheet(
            [
              [-w, 0, 0],
              [w, 0, 0],
              [w * 0.4, len, 0],
              [-w * 0.4, len, 0],
            ],
            c,
            c,
          ),
        );
      for (const [a, b] of [
        [
          [0.8, 0.5],
          [1.2, 0.05],
        ],
        [
          [0.8, 0.5],
          [0.35, 0.95],
        ],
        [
          [0.8, 0.5],
          [0.25, 0.3],
        ],
        [
          [0.8, 0.5],
          [1.05, 0.95],
        ],
      ] as [V2, V2][])
        crack(a, b, 0.035, C.white);
      for (let i = 0; i < 7; i++) {
        const [a, b] = [i * 0.42, (i + 1) * 0.42];
        crack(
          [-0.75 + Math.sin(a) * 0.62, -0.3 - Math.cos(a) * 0.5],
          [-0.75 + Math.sin(b) * 0.62, -0.3 - Math.cos(b) * 0.5],
          0.022,
          0xe4f6ff,
        );
      }
    });
    // a hole for ice fishing, a stool, a rod
    s.put({ x: -0.75, y: 0.085, z: -0.3 }, () => {
      flat(s, () => {
        s.cyl(0.25, 0.04, C.white, { sides: 9 });
        s.cyl(0.19, 0.05, 0x1f5a9a, { sides: 9 });
      });
      s.at(-0.72, 0, 0.1, () => {
        s.cyl(0.05, 0.3, C.woodDark, { sides: 5 });
        s.at(0, 0.3, 0, () => s.cyl(0.19, 0.07, C.red, { sides: 8 }));
      });
      s.beam([-0.52, 0.02, 0.12], [-0.1, 0.62, 0.02], 0.05, C.wood);
      s.beam([-0.09, 0.62, 0.02], [0, 0.04, 0], 0.03, C.white);
    });
    for (const i of [0, 2, 3, 5, 7, 8, 10, 12]) {
      const [x, z] = grow(line, 1.02, 0.12)[i];
      drift(s, [x, 0.08, z], 0.24 + rnd() * 0.14, rnd, { squash: 0.55, seg: 7 });
    }
  },
});

export const xmasTree = model('xmas-tree', {
  tags: ['christmas', 'tree', 'winter', 'light', 'landmark', 'night', 'holiday'],
  solid: { r: 0.9, h: 4.4 },
  variants: 2,
  build(s, { variant, rnd }) {
    // clean tiers, so that garlands and balls sit well; variant 1: snowed in
    const green = 0x2f8048;
    s.cyl(0.34, 0.42, C.red, { top: 0.4, sides: 8, cap: C.woodDark });
    s.at(0, 0.16, 0, () =>
      s.lathe(
        [
          [0.375, 0],
          [0.39, 0.1],
        ],
        C.yellow,
        { sides: 8, cap: false, base: false },
      ),
    );
    s.at(0, 0.3, 0, () => s.cyl(0.16, 0.5, 0x5a3a26, { sides: 6 }));
    const tiers: V3[] = [
      [0.72, 1.35, 1.15],
      [1.38, 1.1, 1.05],
      [1.98, 0.84, 0.95],
      [2.54, 0.6, 0.95],
    ];
    tiers.forEach(([y, r, h], k) =>
      s.at(0, y, 0, () => {
        const n = 9;
        const p = (i: number): V3 => {
          const q = i % 2 ? r * 0.84 : r;
          const a = ((i + k) / (2 * n)) * TAU;
          return [Math.sin(a) * q, i % 2 ? 0.06 : -0.08, Math.cos(a) * q];
        };
        for (let i = 0; i < 2 * n; i++) {
          s.poly(
            [p(i), p(i + 1), [0, h, 0]],
            tone(green, (0.92 + k * 0.08) * (i % 2 ? 0.92 : 1.06)),
          );
          s.poly([p(i + 1), p(i), [0, 0.2, 0]], tone(green, 0.5));
        }
        if (variant) {
          // snow on the upper half of each tier
          for (let i = 0; i < 2 * n; i++) {
            const m = (q: V3, f: number): V3 => [
              q[0] * f,
              h * (1 - f) + q[1] * f + 0.035,
              q[2] * f,
            ];
            s.poly(
              [m(p(i), i % 2 ? 0.62 : 0.84), m(p(i + 1), i % 2 ? 0.84 : 0.62), [0, h + 0.06, 0]],
              tone(C.snow, i % 2 ? 0.96 : 1),
            );
          }
        }
        // balls on the tips
        for (let i = 0; i < 2 * n; i += 4) {
          const q = p(i);
          s.at(q[0], q[1] - 0.05, q[2], () =>
            s.ball(0.095, [C.red, C.yellow, C.violet, C.cyan][(i / 4 + k) % 4], {
              sides: 6,
              rings: 4,
            }),
          );
        }
      }),
    );
    // the star
    s.at(0, 3.62, 0, () =>
      s.glow(() => {
        const star: V2[] = Array.from({ length: 10 }, (_, i) => {
          const a = (i / 10) * TAU;
          const q = i % 2 ? 0.13 : 0.31;
          return [Math.sin(a) * q, Math.cos(a) * q];
        });
        s.extrude(star, 0.12, C.yellow, { side: C.orange, back: C.yellow });
      }),
    );
    for (const [x, z, w, c, r] of [
      [0.85, 0.75, 0.4, C.pink, C.white],
      [-0.75, 0.9, 0.48, C.blue, C.yellow],
      [0.2, 1.2, 0.32, C.teal, C.red],
    ])
      s.put({ x, z, turn: x }, () => parcel(s, w, w * 0.85, c, r));
    if (variant) drift(s, [-0.9, 0.02, -0.4], 0.5, rnd, { squash: 0.35, seg: 7 });
  },
  // two sets of lights that take turns
  parts: [0, 1].map((k) => ({
    at: [0, 0, 0],
    motion: { kind: 'blink', period: 1.4, on: 0.62, phase: k * 0.5 },
    build(s) {
      const n = 17;
      for (let i = k; i < n * 2; i += 2) {
        // a spiral up the tree
        const u = i / (n * 2);
        const y = 0.95 + u * 2.25;
        const tier =
          y < 1.5
            ? [0.72, 1.35, 1.15]
            : y < 2.1
              ? [1.38, 1.1, 1.05]
              : y < 2.65
                ? [1.98, 0.84, 0.95]
                : [2.54, 0.6, 0.95];
        const r = tier[1] * (1 - (y - tier[0]) / tier[2]) * 0.95 + 0.05;
        const a = u * TAU * 4.2;
        s.glow(() =>
          s.at(Math.sin(a) * r, y, Math.cos(a) * r, () =>
            s.ball(0.062, [C.yellow, 0xff6a8a, 0x7af0ff, 0x9aff7a][i % 4], { sides: 5, rings: 3 }),
          ),
        );
      }
    },
  })),
});

export const xmasPresent = model('xmas-present', {
  tags: ['present', 'gift', 'christmas', 'birthday', 'loot', 'reward', 'pickup'],
  solid: { r: 0.35, h: 0.7 },
  variants: 3,
  tint: C.pink,
  build(s, { variant, tint }) {
    if (variant === 0) parcel(s, 0.75, 0.66, tint, C.yellow);
    else if (variant === 1) {
      // tall, with stripes
      parcel(s, 0.52, 0.95, tint, C.white);
      s.ring(4, 0.262, () => {
        for (const x of [-0.17, 0.17]) s.block(0.05, 0.72, 0.012, tone(tint, 1.35), { x });
      });
    } else {
      parcel(s, 0.8, 0.5, tint, C.white);
      s.put({ y: 0.52, turn: 0.4 }, () => parcel(s, 0.55, 0.4, C.teal, C.yellow));
      s.put({ y: 0.93, turn: -0.3 }, () => parcel(s, 0.34, 0.3, C.yellow, C.red));
    }
  },
});

export const candyCane = model('candy-cane', {
  tags: ['candy', 'christmas', 'winter', 'sweet', 'border', 'post'],
  solid: { r: 0.15, h: 2 },
  tint: C.red,
  build(s, { tint, rnd }) {
    // short pieces of a bent pipe in two colours
    const pts: V3[] = [];
    for (let i = 0; i <= 7; i++) pts.push([0, i * 0.2, 0]);
    for (let i = 1; i <= 7; i++) {
      const a = (i / 7) * Math.PI * 1.06;
      pts.push([0.36 - Math.cos(a) * 0.36, 1.4 + Math.sin(a) * 0.42, 0]);
    }
    for (let i = 0; i + 1 < pts.length; i++) {
      const c = i % 2 ? C.white : tint;
      limb(s, pts[i], pts[i + 1], 0.13, 0.13, c, 8);
      if (i > 6) s.at(...pts[i], () => s.ball(0.13, c, { sides: 8, rings: 4 }));
    }
    const e = pts[pts.length - 1];
    s.at(...e, () => s.ball(0.13, pts.length % 2 ? C.white : tint, { sides: 8, rings: 4 }));
    drift(s, [0, 0.02, 0], 0.34, rnd, { squash: 0.5, seg: 8 });
    // a bow
    s.at(0, 0.98, 0.13, () => {
      s.mirror(() =>
        s.extrude(
          [
            [0, 0],
            [0.26, -0.12],
            [0.26, 0.14],
          ],
          0.07,
          C.leaf,
          { side: 0x4ab04a },
        ),
      );
      s.ball(0.065, C.green, { sides: 6, rings: 3 });
    });
  },
});

export const icicleRock = model('icicle-rock', {
  tags: ['ice', 'rock', 'winter', 'crystal', 'arctic', 'cave', 'hazard', 'cover'],
  solid: { r: 0.9, h: 2 },
  build(s, { rnd }) {
    s.rock(1.05, 0x7a84a8, rnd, { squash: 0.8, sides: 8 });
    s.at(0.95, 0, 0.45, () => s.rock(0.45, 0x8a94b8, rnd, { sides: 6 }));
    drift(s, [-0.15, 0.95, -0.1], 0.72, rnd, { squash: 0.42, seg: 8 });
    // spikes of ice that grow out of it, each with a bright and a dark side
    const spike = (
      x: number,
      y: number,
      z: number,
      h: number,
      r: number,
      roll: number,
      tilt: number,
    ) =>
      s.put({ x, y, z, roll, tilt }, () => {
        const n = 5;
        for (let i = 0; i < n; i++) {
          const p = (k: number, q: number, v: number): V3 => [
            Math.sin((k / n) * TAU) * q,
            v,
            Math.cos((k / n) * TAU) * q,
          ];
          const c = tone(0x9adcff, [1.1, 0.88, 0.74, 0.82, 1.2][i]);
          s.poly(
            [p(i, r * 0.8, 0), p(i + 1, r * 0.8, 0), p(i + 1, r, h * 0.3), p(i, r, h * 0.3)],
            c,
          );
          s.poly([p(i, r, h * 0.3), p(i + 1, r, h * 0.3), [0, h, 0]], tone(c, 1.12));
        }
      });
    spike(0.1, 0.5, -0.05, 1.75, 0.28, -0.08, 0.02);
    spike(-0.4, 0.45, 0.1, 1.25, 0.22, 0.32, 0.1);
    spike(0.5, 0.4, 0.05, 1.15, 0.2, -0.42, 0.05);
    spike(0.05, 0.35, 0.5, 0.95, 0.18, 0.05, 0.5);
    spike(-0.1, 0.4, -0.5, 1, 0.18, 0.1, -0.45);
    spike(1, 0.2, 0.5, 0.65, 0.13, -0.3, 0.2);
    for (const [x, z] of [
      [-0.95, 0.5],
      [0.35, 1.05],
    ])
      drift(s, [x, 0.02, z], 0.32, rnd, { squash: 0.5, seg: 7 });
  },
});

// ---------------------------------------------------------------- autumn

export const leafPile = model('leaf-pile', {
  tags: ['leaves', 'autumn', 'park', 'hideout', 'jump', 'clutter'],
  variants: 2,
  build(s, { variant, rnd, pick }) {
    crown(s, [0, 0.1, 0], 0.95, 0xc8602a, rnd, { squash: 0.55, seg: 10, rings: 3 });
    crown(s, [0.2, 0.35, 0.1], 0.55, 0xe08a2e, rnd, { squash: 0.55, seg: 8 });
    // leaves on it and around it: little bent diamonds
    for (let i = 0; i < 46; i++) {
      const a = i * 2.4;
      const d = 0.12 + (i / 46) * 1.12;
      const y = d < 0.92 ? Math.sqrt(1 - (d / 0.95) ** 2) * 0.52 + 0.13 : 0.04;
      s.put(
        {
          x: Math.sin(a) * d,
          y,
          z: Math.cos(a) * d,
          turn: rnd() * 6,
          tilt: (rnd() - 0.5) * 0.7 + (d < 0.92 ? 0.3 : 0),
        },
        () => {
          const c = pick(AUTUMN);
          const k = 0.13 + rnd() * 0.05;
          s.sheet(
            [
              [0, 0, k * 1.3],
              [k, 0.04, 0],
              [0, 0, -k],
              [-k, 0.04, 0],
            ],
            c,
            tone(c, 0.75),
          );
        },
      );
    }
    if (variant)
      // the rake is still there
      s.put({ x: 0.55, y: 0.05, z: 0.75, roll: 0.5, tilt: -0.25 }, () => {
        s.block(0.06, 1.7, 0.06, C.woodLight);
        s.block(0.6, 0.07, 0.07, C.green, { y: 1.66 });
        for (let i = 0; i < 6; i++)
          s.beam([-0.25 + i * 0.1, 1.7, 0], [-0.32 + i * 0.128, 1.95, 0.09], 0.05, C.leaf);
      });
  },
});

export const lanternGarland = model('lantern-garland', {
  tags: ['lantern', 'garland', 'light', 'festival', 'autumn', 'summer', 'garden', 'night', 'party'],
  variants: 2,
  build(s) {
    // 4 m between two posts; lanterns of paper or a string of bulbs
    for (const x of [-2, 2]) {
      s.block(0.13, 2.7, 0.13, C.woodDark, { x });
      s.block(0.4, 0.14, 0.4, C.wood, { x, top: C.woodLight, bevel: 0.04 });
      s.at(x, 2.7, 0, () => s.ball(0.1, C.gold, { sides: 6, rings: 4 }));
    }
    for (let i = 0; i < 10; i++) {
      const p = (k: number): V3 => {
        const u = -1 + k / 5;
        return [u * 2, 2.05 + u * u * 0.55, 0];
      };
      s.beam(p(i), p(i + 1), 0.05, C.dark);
    }
  },
  parts: [0, 1, 2, 3, 4].map((i) => {
    const u = -0.8 + i * 0.4;
    return {
      at: [u * 2, 2.05 + u * u * 0.55, 0],
      motion: { kind: 'sway', axis: 'x', angle: 0.12, period: 2.4, phase: i * 0.17 },
      build(s, { variant }) {
        const c = [C.red, C.orange, C.yellow, C.green, C.violet][i];
        s.block(0.03, 0.1, 0.03, C.dark, { y: -0.1 });
        if (variant) {
          s.at(0, -0.16, 0, () => s.cyl(0.06, 0.08, C.dark, { sides: 6 }));
          s.glow(() =>
            s.at(0, -0.26, 0, () =>
              s.ball(0.12, mixColor(c, C.yellow, 0.4), { sides: 7, rings: 5 }),
            ),
          );
          return;
        }
        s.at(0, -0.14, 0, () => s.cyl(0.11, 0.05, C.dark, { sides: 8 }));
        // ribs of paper: lighter towards the middle, where the candle is
        s.glow(() =>
          s.at(0, -0.55, 0, () =>
            s.lathe(
              [
                [0.11, 0],
                [0.21, 0.09],
                [0.245, 0.2],
                [0.21, 0.32],
                [0.11, 0.41],
              ],
              [tone(c, 0.82), mixColor(c, C.yellow, 0.3), mixColor(c, C.yellow, 0.2), tone(c, 0.9)],
              { sides: 8 },
            ),
          ),
        );
        s.at(0, -0.6, 0, () => s.cyl(0.11, 0.05, C.dark, { sides: 8 }));
        s.block(0.04, 0.16, 0.04, C.gold, { y: -0.76 });
      },
    };
  }),
});

// ---------------------------------------------------------------- spring, summer

export const easterEgg = model('easter-egg', {
  tags: ['egg', 'easter', 'spring', 'loot', 'pickup', 'hidden', 'collect'],
  solid: { r: 0.25, h: 0.7 },
  variants: 4,
  tint: C.pink,
  build(s, { variant, tint, rnd }) {
    // painted in bands: stripes, zigzag, dots; variant 3: a nest full of them
    const line: V2[] = [
      [0.12, 0],
      [0.24, 0.1],
      [0.28, 0.24],
      [0.265, 0.38],
      [0.2, 0.52],
      [0.1, 0.62],
      [0, 0.65],
    ];
    const shell = (c: Color[], k = 1) => s.scaled(k, () => s.lathe(line, c, { sides: 10 }));
    if (variant === 3) {
      s.lathe(
        [
          [0.36, 0],
          [0.55, 0.18],
          [0.5, 0.28],
          [0.38, 0.2],
        ],
        [0xb8803c, 0xd8a058, 0x8a5a2c],
        { sides: 10, cap: 0x58b03c },
      );
      tuft(s, rnd, { n: 16, r: 0.46, h: 0.36, w: 0.09, colors: [0x74c84a, 0x58b03c], lean: 0.5 });
      [C.pink, C.yellow, C.cyan, C.violet].forEach((c, i) =>
        s.put(
          {
            x: Math.sin(i * 1.57 + 0.5) * 0.2,
            y: 0.18,
            z: Math.cos(i * 1.57 + 0.5) * 0.2,
            roll: -Math.sin(i * 1.57 + 0.5) * 0.4,
            tilt: Math.cos(i * 1.57 + 0.5) * 0.4,
          },
          () => shell([c, tone(c, 1.1), C.white, tone(c, 1.1), c, c], 0.62),
        ),
      );
      return;
    }
    const t = tone(tint, 1.05);
    if (variant === 0) shell([tint, C.white, t, C.yellow, t, C.white]);
    else shell([tint, tint, t, t, tint, tint]);
    const at = (a: number, y: number, r: number, fn: () => void) =>
      s.turn(a, () => s.put({ y, z: r }, fn));
    if (variant === 1)
      for (let i = 0; i < 10; i++) {
        // zigzag: diamonds side by side
        const a = ((i + 0.0) / 10) * TAU;
        at(a, 0.31, 0.266, () =>
          s.sheet(
            [
              [-0.085, 0, -0.01],
              [0, -0.075, 0.018],
              [0.085, 0, -0.01],
              [0, 0.075, 0.018],
            ],
            i % 2 ? C.yellow : C.white,
          ),
        );
      }
    if (variant === 2)
      for (let i = 0; i < 14; i++) {
        const y = [0.17, 0.34, 0.49][i % 3];
        const r = [0.262, 0.27, 0.215][i % 3];
        at(i * 2.4, y, r - 0.012, () =>
          s.tilt([0.25, -0.1, -0.5][i % 3], () =>
            s.cyl(0.055, 0.03, [C.white, C.yellow, C.cyan][i % 3], { axis: 'z', sides: 7 }),
          ),
        );
      }
  },
});

export const mayTree = model('may-tree', {
  tags: ['maypole', 'festival', 'spring', 'village', 'landmark', 'party', 'moving'],
  solid: { r: 0.5, h: 7 },
  tint: C.blue,
  build(s, { tint, rnd }) {
    // a high pole in a spiral of two colours, a green top
    s.block(1.2, 0.3, 1.2, C.stone, { top: C.steel, bevel: 0.06 });
    s.block(0.8, 0.3, 0.8, C.wood, { y: 0.3, top: C.woodLight, bevel: 0.05 });
    const n = 14;
    for (let i = 0; i < n; i++)
      s.put({ y: 0.6 + i * 0.4, turn: i * 0.4 }, () =>
        s.cyl(0.13 - i * 0.003, 0.4, i % 2 ? C.white : tint, { sides: 7, cap: false, base: false }),
      );
    s.at(0, 6.2, 0, () => {
      for (let k = 0; k < 3; k++)
        s.at(0, k * 0.38, 0, () =>
          s.cyl(0.62 - k * 0.16, 0.62, tone(0x3f9a48, 1 + k * 0.12), {
            top: 0,
            sides: 8,
            base: C.moss,
          }),
        );
    });
    // signs on both sides: what people do here
    const sign = (x: number, y: number, c: Color, rows: string[]) => {
      s.beam([0, y + 0.38, 0], [x * 1.25, y + 0.38, 0], 0.07, C.woodDark);
      s.block(0.66, 0.6, 0.08, C.white, { x, y: y - 0.26 });
      for (const f of [0, Math.PI])
        s.put({ x, turn: f }, () =>
          s.at(0, y - 0.18, 0.045, () => s.pixels(rows, 0.085, { '#': c }, { d: 0.015 })),
        );
    };
    sign(-0.72, 3.4, C.red, ['.#.#.', '#####', '#####', '.###.', '..#..']);
    sign(0.72, 3.4, C.gold, ['..##.', '..#.#', '..#..', '###..', '##...']);
    sign(-0.72, 2.45, C.leaf, ['..#..', '.###.', '#####', '..#..', '..#..']);
    sign(0.72, 2.45, C.orange, ['#.#.#', '.###.', '#####', '.###.', '#.#.#']);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      s.at(Math.sin(a) * 0.72, 0, Math.cos(a) * 0.72, () =>
        crown(
          s,
          [0, 0.08, 0],
          0.17,
          i % 2 ? 0x58b03c : [C.pink, C.yellow, C.white, C.red][i / 2],
          rnd,
          { seg: 5 },
        ),
      );
    }
  },
  parts: [
    {
      // the wreath turns, its ribbons fly
      at: [0, 5.35, 0],
      motion: { kind: 'spin', speed: 0.5 },
      build(s, { tint }) {
        s.torus(0.95, 0.12, 0x3f9a48, { sides: 14, tube: 5, y: 0 });
        s.ring(7, 0.95, (i) =>
          s.at(0, 0.1, 0.03, () =>
            s.ball(0.1, [C.pink, C.yellow, C.white][i % 3], { sides: 5, rings: 3 }),
          ),
        );
        s.ring(4, 0, () => s.beam([0, 0.62, 0.08], [0, 0.05, 0.9], 0.05, C.straw));
        s.ring(
          8,
          0.95,
          (i) => {
            const c = [tint, C.white, C.red, C.yellow][i % 4];
            s.sheet(
              [
                [-0.07, -0.75, 0.16],
                [0.07, -0.75, 0.16],
                [0.07, -0.05, 0],
                [-0.07, -0.05, 0],
              ],
              c,
            );
            s.sheet(
              [
                [-0.07, -1.5, 0.12],
                [0.07, -1.38, 0.12],
                [0.07, -0.75, 0.16],
                [-0.07, -0.75, 0.16],
              ],
              tone(c, 0.88),
            );
          },
          0.2,
        );
      },
    },
  ],
});

export const bouncyCastle = model('bouncy-castle', {
  tags: ['castle', 'bouncy', 'party', 'fair', 'summer', 'landmark', 'jump', 'playground'],
  solid: { w: 4.4, d: 4, h: 3.4 },
  tint: C.pink,
  build(s, { tint }) {
    const [w, d] = [4, 3.6];
    // a puffed-up cushion: rolls beside each other
    s.block(w + 0.3, 0.5, d + 0.2, C.blue, { top: tone(C.blue, 1.2), bevel: 0.14 });
    const roll = (r: number, len: number, c: Color) =>
      s.turn(Math.PI / 2, () =>
        s.at(0, 0, -len / 2, () => s.cyl(r, len, c, { axis: 'z', sides: 8 })),
      );
    for (let i = 0; i < 6; i++)
      s.at(0, 0.46, -1.35 + i * 0.52, () => roll(0.27, w - 0.7, i % 2 ? C.yellow : 0xffe26a));
    // walls of upright tubes: the back and the sides
    const tube = (x: number, z: number, h: number, c: Color) =>
      s.at(x, 0.4, z, () =>
        s.lathe(
          [
            [0.24, 0],
            [0.27, h * 0.5],
            [0.24, h - 0.12],
            [0.1, h],
          ],
          [c, c, tone(c, 1.15)],
          { sides: 6, base: false },
        ),
      );
    for (let i = 0; i < 6; i++) tube(-1.3 + i * 0.52, -d / 2 + 0.2, 1.75, i % 2 ? C.white : tint);
    for (let i = 0; i < 5; i++)
      s.mirror(() => tube(w / 2 - 0.12, -1.12 + i * 0.52, 0.95, i % 2 ? C.white : tint));
    // four towers with pointed roofs
    for (const [x, z, h] of [
      [-1.85, -1.6, 2.2],
      [1.85, -1.6, 2.2],
      [-1.85, 1.55, 1.55],
      [1.85, 1.55, 1.55],
    ])
      s.at(x, 0.1, z, () => {
        s.lathe(
          [
            [0.37, 0],
            [0.42, h * 0.3],
            [0.36, h * 0.55],
            [0.42, h * 0.8],
            [0.37, h],
          ],
          [C.violet, tone(C.violet, 1.12), C.violet, tone(C.violet, 1.12)],
          { sides: 8, base: false, cap: false },
        );
        s.at(0, h, 0, () => {
          s.torus(0.4, 0.11, C.yellow, { sides: 8, tube: 4 });
          s.at(0, 0.14, 0, () => s.cyl(0.4, 0.75, tint, { top: 0, sides: 9 }));
          s.at(0, 0.88, 0, () => s.ball(0.1, C.yellow, { sides: 6, rings: 4 }));
        });
      });
    // the arch at the back, a step to climb in
    s.at(0, 2.1, -d / 2 + 0.2, () =>
      s.tilt(-Math.PI / 2, () =>
        s.turn(-Math.PI / 2, () =>
          s.torus(1.35, 0.2, C.teal, { sides: 10, tube: 6, arc: Math.PI, y: 0 }),
        ),
      ),
    );
    s.at(0, 0.2, d / 2 + 0.32, () => roll(0.24, 1.9, C.green));
    s.at(0, 2.35, -d / 2 + 0.42, () =>
      s.pixels(
        ['.#...#.', '#######', '#######', '.#####.', '..###..', '...#...'],
        0.13,
        { '#': C.red },
        { d: 0.1 },
      ),
    );
  },
});

export const partyBalloonArch = model('party-balloon-arch', {
  tags: ['balloon', 'arch', 'party', 'gate', 'start', 'goal', 'birthday', 'summer'],
  tint: C.pink,
  build(s, { tint, rnd }) {
    // a bow of balloons in fours, 3 m wide inside
    const c = [tint, C.white, tone(tint, 1.35), C.yellow];
    const n = 13;
    for (let i = 0; i < n; i++) {
      const a = (i / (n - 1)) * Math.PI;
      const [x, y] = [-Math.cos(a) * 1.75, 0.28 + Math.sin(a) * 2.45];
      for (let k = 0; k < 3; k++) {
        const b = i * 0.7 + (k / 3) * TAU;
        const o = Math.cos(b) * 0.2;
        s.at(x - Math.cos(a) * o, y + Math.sin(a) * o, Math.sin(b) * 0.22, () =>
          s.ball(0.25 + rnd() * 0.04, c[(k + i) % 4], { sides: 6, rings: 4 }),
        );
      }
    }
    for (const x of [-1.75, 1.75]) s.block(0.6, 0.12, 0.6, C.dark, { x, top: C.purple });
  },
  parts: [-1, 1].map((k) => ({
    at: [k * 1.75, 0.2, 0.42],
    motion: { kind: 'sway', angle: 0.09, period: 2.8, phase: k * 0.2 },
    build(s) {
      // two that fly at the foot
      s.block(0.03, 1.25, 0.03, C.white, { x: k * 0.3 });
      s.at(k * 0.3, 1.25, 0, () => {
        s.lathe(
          [
            [0.03, 0],
            [0.19, 0.18],
            [0.23, 0.36],
            [0.17, 0.53],
            [0, 0.6],
          ],
          [C.cyan, C.cyan, tone(C.cyan, 1.1), C.white],
          { sides: 8 },
        );
      });
    },
  })),
});

export const picnicParasol = model('picnic-parasol', {
  tags: ['parasol', 'umbrella', 'table', 'garden', 'summer', 'cafe', 'park', 'cover'],
  solid: { r: 0.8, h: 2.6 },
  tint: C.orange,
  build(s, { tint }) {
    // a table with two benches under a striped parasol
    s.block(1.7, 0.09, 0.85, C.woodLight, { y: 0.74, top: tone(C.woodLight, 1.08) });
    for (const x of [-0.6, 0.6]) {
      s.beam([x, 0, 0.72], [x, 0.76, -0.2], 0.09, C.wood);
      s.beam([x + 0.02, 0, -0.72], [x + 0.02, 0.76, 0.2], 0.09, C.wood);
      s.block(0.08, 0.09, 1.7, C.wood, { x: x + 0.09, y: 0.36 });
    }
    for (const z of [-0.78, 0.78])
      s.block(1.7, 0.08, 0.32, C.woodLight, { y: 0.45, z, top: tone(C.woodLight, 1.08) });
    s.at(0, 0, 0, () => s.cyl(0.055, 2.55, C.white, { sides: 6 }));
    const n = 10;
    s.at(0, 2.02, 0, () => {
      const p = (i: number, r: number, y: number): V3 => [
        Math.sin((i / n) * TAU) * r,
        y,
        Math.cos((i / n) * TAU) * r,
      ];
      for (let i = 0; i < n; i++) {
        const c = i % 2 ? C.white : tint;
        s.sheet(
          [p(i, 1.45, 0), p(i + 1, 1.45, 0), p(i + 1, 0.8, 0.36), p(i, 0.8, 0.36)],
          c,
          tone(c, 0.7),
        );
        s.sheet([p(i, 0.8, 0.36), p(i + 1, 0.8, 0.36), [0, 0.58, 0]], tone(c, 1.06), tone(c, 0.7));
        s.sheet(
          [p(i, 1.47, -0.17), p(i + 1, 1.47, -0.17), p(i + 1, 1.45, 0), p(i, 1.45, 0)],
          tone(c, 0.9),
          tone(c, 0.65),
        );
      }
      s.at(0, 0.56, 0, () => s.ball(0.075, C.yellow, { sides: 6, rings: 4 }));
    });
    // two glasses and a bowl
    for (const [x, z, c] of [
      [-0.45, 0.2, C.red],
      [0.55, -0.15, C.green],
    ]) {
      s.at(x, 0.83, z, () => s.cyl(0.05, 0.17, c, { top: 0.07, sides: 7, cap: C.white }));
      s.beam([x, 0.95, z], [x + 0.07, 1.1, z], 0.03, C.yellow);
    }
    s.at(0.3, 0.83, 0.2, () => {
      s.cyl(0.1, 0.09, C.white, { top: 0.17, sides: 8, cap: C.orange });
      for (const [x, z] of [
        [0.05, 0.04],
        [-0.06, 0.03],
        [0, -0.06],
      ])
        s.at(x, 0.12, z, () => s.ball(0.065, C.yellow, { sides: 6, rings: 3 }));
    });
  },
});

// ---------------------------------------------------------------- scenes

export const PACK: ModelPack = {
  id: 'seasons',
  title: 'Farm & Seasons',
  about: 'A farm with fields and machines, and what belongs to winter, spring, summer and autumn.',
  models: [
    farmBarn,
    farmhouse,
    farmWindmill,
    farmSilo,
    farmTractor,
    hayBale,
    wheatField,
    cornRow,
    vegetablePatch,
    pumpkin,
    scarecrow,
    farmStall,
    hayCart,
    chickenCoop,
    feedTrough,
    appleTree,
    greenhouse,
    farmFence,
    farmGate,
    farmWell,
    beeHive,
    snowman,
    igloo,
    iceBlock,
    snowFort,
    sledge,
    snowCabin,
    skiGate,
    frozenPond,
    xmasTree,
    xmasPresent,
    candyCane,
    icicleRock,
    leafPile,
    lanternGarland,
    easterEgg,
    mayTree,
    bouncyCastle,
    partyBalloonArch,
    picnicParasol,
  ],
  scenes: [
    {
      id: 'farm',
      title: 'Auf dem Bauernhof',
      size: 12,
      ground: C.grass,
      sky: 0x9ad8f4,
      view: { yaw: 0.5, pitch: 0.42, dist: 23 },
      items: [
        ...spots(farmBarn, [[-3.4, -5.6, 0.35, 1.1]]),
        ...spots(farmSilo, [
          [-8, -7, 0.3, 1.1],
          [-10, -4.8, 0.8, 0.95],
        ]),
        ...spots(farmhouse, [[5, -6.6, -0.1, 1.05]]),
        ...spots(farmWindmill, [[10.2, -9, 0.1, 1.05]]),
        ...spots(farmTractor, [[1, -0.8, 0.9, 1.05]]),
        ...spots(hayBale, [
          [-6.6, -1.6, 0.5, 1, 1],
          [-8.4, -0.6, 0.9, 1, 0],
          [-9.8, 0.4, 0.4, 1, 0],
        ]),
        ...spots(wheatField, [
          [-9.6, 4, 0, 1, 0],
          [-7.6, 4, 0, 1, 0],
          [-5.6, 4, 0, 1, 0],
          [-9.6, 6, 0, 1, 0],
          [-7.6, 6, 0, 1, 0],
          [-5.6, 6, 0, 1, 0],
          [-9.6, 8, 0, 1, 2],
          [-7.6, 8, 0, 1, 2],
          [-5.6, 8, 0, 1, 2],
        ]),
        ...spots(scarecrow, [[-3.6, 5.4, 0.5, 1.1]]),
        ...spots(cornRow, [
          [-1.4, 7.6],
          [0.6, 7.6],
          [-1.4, 8.6],
          [0.6, 8.6],
        ]),
        ...spots(vegetablePatch, [
          [4.6, 5.6, 0.1, 1, 0],
          [7.4, 5.4, 0.1, 1, 1],
          [5, 8, 0.1, 1, 2],
        ]),
        ...spots(chickenCoop, [[7.8, 0.6, -0.2, 1.1]]),
        ...spots(farmWell, [[2.6, -3.2, 0.4]]),
        ...spots(feedTrough, [[-1, 2.4, 0.25]]),
        ...spots(hayCart, [[-3.4, 1.4, 0.8]]),
        ...spots(appleTree, [
          [10, -3.6],
          [10.2, 4.4, 1, 0.9],
        ]),
        ...spots(farmFence, [
          [-10.8, 2.4],
          [-8.8, 2.4],
          [-6.8, 2.4],
          [-11.8, 3.4, Math.PI / 2],
          [-11.8, 5.4, Math.PI / 2],
          [-1.6, -8.6, 0, 1, 0],
          [3.2, -8.6, 0, 1, 0],
        ]),
        ...spots(farmGate, [[0.8, -8.6, 0, 1, 1]]),
        ...spots(beeHive, [[9.6, 1, 0.2]]),
      ],
    },
    {
      id: 'winter',
      title: 'Winterdorf',
      size: 10,
      ground: 0xdce8fa,
      sky: 0x232a5e,
      night: true,
      view: { yaw: 0.48, pitch: 0.38, dist: 19.5 },
      items: [
        ...spots(xmasTree, [[0.2, -1.4, 0.2, 1.35, 1]]),
        ...spots(snowCabin, [
          [-5.2, -4.8, 0.4, 1.05],
          [5.6, -5.4, -0.1, 1.05],
        ]),
        ...spots(igloo, [[-6.4, 2.6, 0.9]]),
        ...spots(frozenPond, [[5.4, 3.6, 0.3, 1.05]]),
        ...spots(snowman, [[-2.4, 2.4, 0.4, 1.1]]),
        ...spots(snowman, [[2.6, 0.6, 0.1, 0.8, 1]], { tint: C.teal }),
        ...spots(sledge, [[-0.6, 4.2, 0.7, 1.1, 1]]),
        ...spots(candyCane, [
          [-2.2, -2.4, 0.4],
          [2.6, -2.8, Math.PI - 0.4],
        ]),
        ...spots(xmasPresent, [[2.2, -0.8, 0.4, 0.8, 1]], { tint: C.violet }),
        ...spots(xmasPresent, [[-1.8, 0, 0.3, 0.9, 0]], { tint: C.teal }),
        ...spots(lanternGarland, [[0.3, -5.4, 0.05, 1.1, 1]]),
        ...spots(snowFort, [[-4.4, 6.8, 0.35]]),
        ...spots(iceBlock, [
          [-8.4, 5.4, 0.3, 1, 1],
          [2.4, 6.4, 0.2, 0.85, 2],
        ]),
        ...spots(icicleRock, [[8.6, -0.8, 0.4]]),
        ...spots(skiGate, [[-0.6, 7, 0.3, 0.9]]),
        ...spots(appleTree, [
          [9, -8, 0, 1.1, 2],
          [-8.8, -1.4, 1, 0.95, 2],
        ]),
        ...spots(farmFence, [
          [-1, -7.6, 0, 1, 3],
          [1, -7.6, 0, 1, 3],
          [3, -8, 0.1, 1, 3],
          [-3, -7.6, 0, 1, 3],
        ]),
      ],
    },
    {
      id: 'harvest',
      title: 'Erntefest',
      size: 9,
      ground: 0x9a8a44,
      sky: 0x4a2a5e,
      night: true,
      view: { yaw: 0.45, pitch: 0.4, dist: 17.5 },
      items: [
        ...spots(farmStall, [[-3.6, -2.6, 0.45, 1.1]]),
        ...spots(farmStall, [[1.2, -3.8, 0.05, 1.1]], { tint: C.violet }),
        ...spots(lanternGarland, [
          [-0.6, 0.6, 0.15, 1.15],
          [4.6, -1.2, -0.35, 1.15],
        ]),
        ...spots(hayCart, [[5.2, -4, -0.5, 1.15, 1]]),
        ...spots(pumpkin, [
          [0, 2.8, 0.35, 1.5, 1],
          [1.7, 3.2, 0.5, 1.05, 1],
          [-1.6, 3, 0.1, 1.1, 1],
          [3.6, 1.4, 0.6, 1.2, 2],
          [-5.6, 0.8, 0.8, 1.1, 2],
          [6.8, 0.6, 0.3, 1, 1],
        ]),
        ...spots(scarecrow, [[-6.4, -1.4, 0.7, 1.15]], { tint: C.violet }),
        ...spots(leafPile, [
          [-4.4, 4.2, 0, 1, 1],
          [5.2, 4.6, 1, 0.95, 0],
        ]),
        ...spots(hayBale, [
          [2.6, -0.6, 0.3, 0.9, 1],
          [-7.6, 2.8, 0.7, 1, 0],
          [7.6, -1.8, 0.2, 1, 1],
        ]),
        ...spots(appleTree, [
          [-6.6, -5.6, 0, 1.3, 1],
          [-2.4, -6.8, 0, 1.45, 1],
          [4.4, -7.4, 0, 1.4, 1],
          [8, -5.6, 0, 1.2, 1],
        ]),
        ...spots(cornRow, [
          [-8, 6.2, 0.3],
          [-6, 6.6, 0.1],
        ]),
        ...spots(picnicParasol, [[7.4, 3.4, 0.4, 0.9]], { tint: C.red }),
        ...spots(farmFence, [
          [-0.2, -6.6],
          [1.8, -6.6],
        ]),
      ],
    },
    {
      id: 'spring-party',
      title: 'Frühlingsfest',
      size: 10,
      ground: 0x74c84a,
      sky: 0xb0e4fa,
      view: { yaw: 0.45, pitch: 0.4, dist: 20 },
      items: [
        ...spots(mayTree, [[0, -2.6, 0.2, 0.95]]),
        ...spots(bouncyCastle, [[-5.6, -4, 0.55, 1.1]]),
        ...spots(greenhouse, [[6.6, -5, -0.2, 1]]),
        ...spots(partyBalloonArch, [[0.6, 5.4, 0.25, 1.05]]),
        ...spots(picnicParasol, [[4.4, 0.4, 0.3]]),
        ...spots(picnicParasol, [[-3.4, 1.8, -0.3, 0.95]], { tint: C.teal }),
        ...spots(easterEgg, [
          [-2, 5.4, 0, 1.3, 1],
          [3.8, 6, 0, 1.4, 3],
        ]),
        ...spots(easterEgg, [[-3.2, 6.4, 0, 1.2, 2]], { tint: C.violet }),
        ...spots(easterEgg, [[4, 4.2, 0, 1.3, 0]], { tint: C.cyan }),
        ...spots(easterEgg, [[-6, 1, 0, 1.3, 2]], { tint: C.orange }),
        ...spots(appleTree, [
          [-9, -7.6, 0, 1.3, 3],
          [2.6, -8, 1, 1.35, 3],
          [-1.8, -8.2, 2, 1.2, 3],
          [9, 1, 3, 1.1, 3],
          [-8.6, 3.2, 1, 1.05, 3],
        ]),
        ...spots(farmFence, [
          [2, -6.4, 0, 1, 1],
          [4, -6.4, 0, 1, 1],
          [-2.4, -6.4, 0, 1, 1],
        ]),
        ...spots(beeHive, [[7.4, 3.4, 0.3, 1.1, 1]]),
        ...spots(vegetablePatch, [[7.2, 5.8, 0.2, 0.9, 1]]),
        ...spots(farmStall, [[-7.4, 6, 0.8, 0.95]], { tint: C.yellow }),
        ...spots(xmasPresent, [[1.6, 0.2, 0.3, 0.8, 2]], { tint: C.violet }),
      ],
    },
  ],
};
