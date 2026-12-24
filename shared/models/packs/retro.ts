/**
 * Retro & Arcade: the arcade hall, the things of the 80s and 90s, an 8-bit world of cubes, and
 * synthwave. The app's own look: neon pink, cyan and yellow on deep purple. No real brands and no
 * characters of others: titles, pictures and monsters are our own.
 *
 * Sizes: machines are as big as they are; a thing that fits into a hand (cassette, joystick, phone)
 * is blown up to about a metre – a landmark in a toy world, or a prop on a table with `scale: 0.3`.
 * In the 8-bit world a block is 1 m.
 */
import { model, type Model, type ModelPack, type ModelPart, type Placed } from '../model.ts';
import { C } from '../palette.ts';
import {
  K,
  SCREENS,
  arcLine,
  frameLine,
  neon,
  picture,
  profile,
  puff,
  relief,
  round,
  voxels,
} from '../parts/retro-kit.ts';
import { mixColor, rgb, tone, type Color, type Sculpt, type V2, type V3 } from '../sculpt.ts';

const TAU = Math.PI * 2;
/** the plastic of old computers */
const BEIGE = 0xe0d3bd;
const PLASTIC = 0x4a3a78;

// ---- the arcade hall --------------------------------------------------------------------------

/** the lines of a cabinet from the side: [z, y] */
const CABINET: V2[] = [
  [-0.42, 0],
  [0.32, 0],
  [0.32, 0.74],
  [0.46, 0.82],
  [0.46, 0.92],
  [0.24, 1.0],
  [0.12, 1.5],
  [0.36, 1.6],
  [0.36, 1.9],
  [-0.42, 1.9],
];

/** a round button, or the ball of a stick */
const knob = (s: Sculpt, x: number, z: number, c: Color, r = 0.032, h = 0.03) =>
  s.at(x, 0, z, () => s.cyl(r, h, c, { sides: 6, top: r * 0.8 }));

const stick = (s: Sculpt, x: number, z: number, c: Color, k = 1) =>
  s.put({ x, z, scale: k }, () => {
    s.cyl(0.05, 0.02, C.ink, { sides: 8 });
    s.cyl(0.018, 0.13, C.silver, { sides: 5 });
    s.at(0, 0.14, 0, () => s.ball(0.045, c, { sides: 6, rings: 4 }));
  });

export const arcadeCabinet = model('arcade-cabinet', {
  tags: ['arcade', 'machine', 'game', 'screen', 'neon', 'cover', '80s'],
  solid: { w: 0.8, d: 0.9, h: 1.9 },
  tint: C.pink,
  variants: 4,
  build(s, { tint, variant }) {
    const [title, screen, neonC] = (
      [
        ['ZAPP', SCREENS.rocket, C.cyan],
        ['HOPP', SCREENS.jumper, C.yellow],
        ['VROOM', SCREENS.racer, C.pink],
        ['BLOX', SCREENS.blocks, C.green],
      ] as const
    )[variant];
    for (const x of [-0.37, 0.37]) profile(s, CABINET, 0.07, tint, x, C.yellow);
    // side art: a zigzag that gets darker
    s.mirror(() =>
      s.put({ x: 0.407, turn: Math.PI / 2 }, () => {
        for (const [i, c] of [tone(tint, 0.72), neonC].entries())
          s.extrude(
            (
              [
                [-0.3, 0.12],
                [0.05, 0.62],
                [-0.12, 0.7],
                [0.3, 1.38],
                [0.3, 1.18],
                [0.1, 0.8],
                [0.24, 0.72],
                [-0.18, 0.12],
              ] as V2[]
            ).map(([z, y]) => [z + i * 0.06, y + 0.06 + i * 0.06]),
            0.012 + i * 0.012,
            c,
          );
      }),
    );
    // the body between the sides
    const inner = CABINET.map(([z, y]): V2 => [
      z > 0 ? z - 0.035 : z + 0.03,
      y > 1.8 ? y - 0.03 : y,
    ]);
    profile(s, inner, 0.68, C.dark);
    // the roof: what one sees of it from above
    s.block(0.6, 0.02, 0.62, tone(tint, 0.8), { y: 1.868, z: -0.04 });
    for (const x of [-0.12, 0, 0.12]) s.block(0.05, 0.012, 0.4, C.dark, { x, y: 1.888, z: -0.04 });
    s.at(0, 1.2, -0.39, () =>
      s.turn(Math.PI, () => {
        for (let i = 0; i < 4; i++) s.panel(0.4, 0.05, C.purple, { y: i * 0.1, z: 0.008 });
      }),
    );
    // coin door
    s.at(0, 0.16, 0.285, () => {
      s.block(0.34, 0.4, 0.03, C.coal, { z: 0.01 });
      s.glow(() => {
        for (const x of [-0.08, 0.08]) s.panel(0.05, 0.09, C.orange, { x, y: 0.22, z: 0.032 });
      });
      s.panel(0.2, 0.07, C.ink, { y: 0.06, z: 0.03 });
    });
    // the board with stick and buttons
    s.put({ y: 0.962, z: 0.315, tilt: 0.35 }, () => {
      s.block(0.66, 0.025, 0.2, PLASTIC);
      s.at(0, 0.025, 0, () => {
        stick(s, -0.18, 0, neonC);
        for (const [x, z, c] of [
          [0.02, 0.03, C.red],
          [0.12, -0.01, C.yellow],
          [0.22, -0.03, C.cyan],
        ] as const)
          knob(s, x, z, c);
      });
    });
    // the screen leans back
    s.put({ y: 1.03, z: 0.2, tilt: -0.236 }, () => {
      s.block(0.68, 0.47, 0.02, C.ink, { z: 0.004 });
      s.glow(() => s.at(0, 0.03, 0.02, () => picture(s, screen, 0.58, 0.41)));
    });
    // the sign on top
    s.at(0, 1.6, 0.33, () =>
      s.glow(() => {
        s.panel(0.66, 0.25, tone(neonC, 0.42), { y: 0.015 });
        const px = title.length > 4 ? 0.032 : 0.04;
        s.at(0, 0.14 - px * 2.5, 0, () =>
          s.label(title, px, mixColor(neonC, C.white, 0.35), { z: 0.012 }),
        );
      }),
    );
  },
  parts: [
    {
      // "insert coin"
      at: [0, 1.03, 0.2],
      motion: { kind: 'blink', period: 1.2, on: 0.6 },
      build: (s) =>
        s.glow(() => s.tilt(-0.236, () => s.panel(0.29, 0.034, C.yellow, { y: 0.048, z: 0.032 }))),
    },
  ],
});

export const arcadeRacer = model('arcade-racer', {
  tags: ['arcade', 'machine', 'racing', 'car', 'seat', 'screen', 'cover'],
  solid: { w: 1, d: 2, h: 1.9 },
  tint: C.red,
  build(s, { tint }) {
    s.block(1, 0.12, 2, C.dark, { top: C.purple });
    // the front with the screen
    s.at(0, 0.12, -0.62, () => {
      s.block(1, 1.05, 0.66, tint, { top: tone(tint, 1.15) });
      s.block(1, 0.7, 0.45, C.dark, { y: 1.05, z: -0.1 });
      s.at(0, 1.1, 0.135, () => s.glow(() => picture(s, SCREENS.racer, 0.86, 0.6)));
      s.block(1.04, 0.24, 0.5, C.yellow, { y: 1.75, z: -0.06 });
      s.at(0, 1.77, 0.2, () =>
        s.glow(() => {
          s.panel(0.94, 0.2, 0x7a2030);
          s.at(0, 0.025, 0.012, () => s.label('TURBO', 0.03, C.yellow));
        }),
      );
      // dashboard and wheel
      s.block(0.8, 0.1, 0.24, C.coal, { y: 0.78, z: 0.42 });
      s.put({ y: 0.86, z: 0.58, tilt: Math.PI / 2 - 0.35 }, () => {
        s.torus(0.17, 0.03, C.ink, { sides: 10, tube: 5 });
        s.block(0.32, 0.03, 0.06, C.silver);
        s.at(0, 0.01, 0, () => s.cyl(0.05, 0.06, C.yellow, { sides: 6 }));
      });
      s.at(0, 0.6, 0, () => {
        for (const x of [-0.16, 0.16]) s.block(0.1, 0.03, 0.14, C.silver, { x, y: -0.48, z: 0.42 });
      });
    });
    // side walls like a car, with stripes and wheels
    s.mirror(() => {
      profile(
        s,
        [
          [-0.93, 0.12],
          [0.95, 0.12],
          [0.95, 0.52],
          [0.4, 0.6],
          [-0.3, 0.72],
          [-0.93, 0.72],
        ],
        0.08,
        tint,
        0.5,
        tone(tint, 1.15),
      );
      s.put({ x: 0.55, turn: Math.PI / 2 }, () => {
        s.extrude(
          [
            [-0.8, 0.5],
            [0.85, 0.5],
            [0.85, 0.6],
            [0.3, 0.6],
          ],
          0.02,
          C.yellow,
        );
        for (const x of [-0.6, 0.62])
          s.at(x, 0.24, 0, () => {
            round(s, 0.22, 0.06, C.ink);
            s.at(0, 0, 0.02, () => round(s, 0.11, 0.05, C.silver, { sides: 8 }));
          });
      });
    });
    // the seat
    s.at(0, 0.12, 0.45, () => {
      s.block(0.5, 0.22, 0.5, C.dark, { top: C.slate });
      s.put({ y: 0.2, z: 0.24, tilt: 0.2 }, () => {
        s.block(0.5, 0.75, 0.14, C.dark, { bevel: 0.05 });
        s.block(0.2, 0.6, 0.02, tint, { y: 0.06, z: -0.076 });
      });
    });
  },
});

export const cocktailCabinet = model('cocktail-cabinet', {
  tags: ['arcade', 'machine', 'table', 'screen', 'game', 'cover'],
  solid: { w: 1.1, d: 0.8, h: 0.75 },
  tint: C.violet,
  build(s, { tint }) {
    s.block(0.8, 0.62, 0.52, C.dark);
    for (const x of [-0.41, 0.41]) s.block(0.05, 0.66, 0.6, tint, { x });
    s.block(1.14, 0.07, 0.8, C.purple, { y: 0.66, top: C.ink });
    s.block(1.18, 0.035, 0.84, C.silver, { y: 0.685, top: C.silver });
    s.block(1.1, 0.02, 0.76, C.ink, { y: 0.715 });
    s.glow(() =>
      s.put({ y: 0.745, z: 0.24, tilt: -Math.PI / 2 }, () =>
        picture(s, SCREENS.blocks, 0.66, 0.48),
      ),
    );
    // a board for each of the two players
    s.ring(2, 0.36, () => {
      s.block(0.7, 0.1, 0.2, tint, { y: 0.5, z: 0.06, top: tone(tint, 1.2) });
      s.at(0, 0.6, 0.08, () => {
        stick(s, -0.18, 0, C.yellow, 0.9);
        knob(s, 0.06, 0, C.red);
        knob(s, 0.18, 0, C.cyan);
      });
    });
    s.glow(() =>
      s.at(0.26, 0.2, 0.264, () => {
        s.panel(0.05, 0.1, C.orange);
        s.panel(0.05, 0.1, C.orange, { x: -0.12 });
      }),
    );
  },
});

export const pinballTable = model('pinball-table', {
  tags: ['arcade', 'machine', 'pinball', 'flipper', 'table', 'cover'],
  solid: { w: 0.8, d: 1.5, h: 1.9 },
  tint: C.cyan,
  build(s, { tint }) {
    for (const [x, z, h] of [
      [-0.32, 0.62, 0.7],
      [0.32, 0.62, 0.7],
      [-0.32, -0.6, 0.8],
      [0.32, -0.6, 0.8],
    ])
      s.block(0.07, h, 0.07, C.silver, { x, z });
    // the table: the sides, and the field a little lower between them
    const side: V2[] = [
      [-0.75, 0.66],
      [0.75, 0.6],
      [0.75, 0.86],
      [-0.75, 1.1],
    ];
    s.mirror(() => {
      profile(s, side, 0.06, C.purple, 0.37, C.silver);
      s.put({ x: 0.402, turn: Math.PI / 2 }, () =>
        s.extrude(
          [
            [-0.6, 0.76],
            [-0.1, 0.72],
            [-0.2, 0.86],
            [0.6, 0.9],
            [0.1, 1.0],
            [0.2, 0.84],
          ],
          0.016,
          tint,
        ),
      );
    });
    profile(
      s,
      [
        [-0.74, 0.64],
        [0.73, 0.58],
        [0.73, 0.8],
        [-0.74, 1.035],
      ],
      0.7,
      C.navy,
    );
    s.block(0.83, 0.28, 0.05, C.purple, { y: 0.6, z: 0.75, top: C.silver });
    s.block(0.12, 0.1, 0.03, C.coal, { x: 0.2, y: 0.68, z: 0.78 });
    s.glow(() => s.panel(0.05, 0.05, C.red, { x: 0.2, y: 0.705, z: 0.8 }));
    s.put({ y: 0.918, tilt: 0.158 }, () => {
      const field = (x: number, z: number, fn: () => void) => s.at(x, 0.003, z, fn);
      s.glow(() => {
        // arrows and lights on the field
        for (const [i, c] of [C.yellow, C.orange, C.pink].entries())
          for (const x of [-0.07, 0.03])
            field(x + 0.02, 0.08 + i * 0.09, () =>
              s.poly(
                [
                  [-0.035, 0.006, 0.03],
                  [0.035, 0.006, 0.03],
                  [0, 0.006, -0.03],
                ],
                rgb(c),
              ),
            );
      });
      for (const [x, z, c] of [
        [-0.16, -0.38, C.pink],
        [0.12, -0.46, C.yellow],
        [0, -0.2, tint],
      ] as const)
        field(x, z, () => {
          s.cyl(0.085, 0.05, C.white, { sides: 8 });
          s.glow(() => s.at(0, 0.05, 0, () => s.cyl(0.095, 0.035, c, { sides: 8, top: 0.06 })));
        });
      // the lane of the ball, and the guides to the flippers
      s.block(0.025, 0.06, 1.0, C.silver, { x: 0.27, z: 0.15 });
      s.mirror((m) => {
        s.beam([0.3 - (m > 0 ? 0.05 : 0), 0.03, 0.25], [0.15, 0.03, 0.48], 0.05, C.lilac);
        s.beam([0.15, 0.03, 0.5], [0.03, 0.03, 0.57], 0.05, C.red);
      });
    });
    // the head
    s.at(0, 1.02, -0.62, () => {
      s.block(0.6, 0.16, 0.2, C.dark);
      s.block(0.88, 0.76, 0.24, C.purple, { y: 0.14, top: tint });
      s.at(0, 0.18, 0.125, () =>
        s.glow(() => {
          picture(s, SCREENS.smile, 0.8, 0.52, { ...K, n: C.purple });
          s.panel(0.8, 0.14, C.ink, { y: 0.53 });
          s.at(0, 0.56, 0.01, () => s.label('777000', 0.016, C.orange));
        }),
      );
    });
  },
  parts: [
    {
      at: [-0.2, 0.975, -0.12],
      motion: { kind: 'slide', to: [0.36, 0.045, -0.4], period: 1.7 },
      build: (s) => s.ball(0.035, C.white, { sides: 6, rings: 4 }),
    },
  ],
});

/** little toys for shelves and claw machines; `i` picks one */
function toy(s: Sculpt, i: number, c: Color) {
  const k = i % 4;
  if (k === 0) {
    // a bear, more or less
    s.ball(0.1, c, { sides: 5, rings: 3, y: 0.09 });
    s.at(0, 0.2, 0, () => {
      s.ball(0.075, tone(c, 1.12), { sides: 5, rings: 3 });
      s.mirror(() => s.at(0.06, 0.06, 0, () => s.ball(0.035, c, { sides: 4, rings: 2 })));
    });
  } else if (k === 1) {
    s.block(0.16, 0.16, 0.16, c, { top: tone(c, 1.2) });
    s.block(0.17, 0.165, 0.04, C.white);
  } else if (k === 2) {
    s.at(0, 0.09, 0, () => s.ball(0.09, c, { sides: 6, rings: 4 }));
  } else {
    s.put({ y: 0.02, tilt: -0.3 }, () => relief(s, ['.#.', '###', '#.#'], 0.06, 0.06, { '#': c }));
  }
}

/** a star, 9 × 9 */
const STAR = [
  '....#....',
  '....#....',
  '...###...',
  '#########',
  '.#######.',
  '..#####..',
  '..#####..',
  '.###.###.',
  '.#.....#.',
];

const TOYS = [C.pink, C.yellow, C.cyan, C.green, C.violet, C.orange];

export const clawMachine = model('claw-machine', {
  tags: ['arcade', 'machine', 'claw', 'prize', 'toys', 'neon', 'cover'],
  solid: { w: 1, d: 1, h: 2.1 },
  tint: C.pink,
  build(s, { tint, rnd }) {
    s.block(1, 0.78, 1, tint, { top: C.ink });
    s.block(1.04, 0.08, 1.04, C.purple);
    s.block(1.06, 0.07, 1.06, C.yellow, { y: 0.72, top: C.yellow });
    // the flap and the board
    s.at(-0.22, 0.14, 0.5, () => {
      s.block(0.4, 0.4, 0.03, C.purple, { z: 0.01 });
      s.panel(0.3, 0.3, C.ink, { y: 0.05, z: 0.03 });
    });
    s.at(0.24, 0.5, 0.5, () => {
      s.block(0.38, 0.12, 0.18, C.dark, { z: 0.09, top: C.purple });
      s.at(-0.08, 0.12, 0.1, () => stick(s, 0, 0, C.cyan, 0.9));
      s.at(0.09, 0.12, 0.1, () => knob(s, 0, 0, C.red, 0.04));
      s.glow(() => s.panel(0.05, 0.1, C.orange, { y: -0.2, z: 0.012 }));
    });
    // the box: posts, a mirror at the back, light in the edges
    s.at(0, 0.79, 0, () => {
      s.block(0.94, 0.02, 0.94, C.purple);
      s.block(0.9, 1.0, 0.04, C.lilac, { z: -0.46 });
      for (const x of [-0.46, 0.46])
        for (const z of [-0.46, 0.46]) s.block(0.07, 1.02, 0.07, tint, { x, z });
      s.glow(() => {
        for (const x of [-0.46, 0.46]) s.block(0.03, 1.0, 0.02, C.cyan, { x, z: 0.5, y: 0.01 });
        s.at(0, 0, -0.435, () => {
          for (const [x, y] of [
            [-0.25, 0.5],
            [0.2, 0.75],
            [0.28, 0.4],
          ])
            s.at(x, y, 0, () => relief(s, ['.#.', '###', '.#.'], 0.035, 0.01, { '#': C.white }));
        });
      });
      // a heap of toys, higher at the back
      for (let i = 0; i < 13; i++) {
        const [x, z] = [
          ((i % 4) - 1.5) * 0.23 + (rnd() - 0.5) * 0.06,
          (Math.floor(i / 4) - 1) * 0.24,
        ];
        if (x < 0 && z > 0.2) continue; // the hole
        s.put({ x, y: 0.02 + (z < 0 ? 0.1 : 0), z: z - 0.06, turn: (rnd() - 0.5) * 1.6 }, () =>
          toy(s, i + Math.floor(rnd() * 2), TOYS[i % 6]),
        );
      }
    });
    s.at(0, 1.79, 0, () => {
      s.block(1.02, 0.3, 1.02, C.purple, { top: tint });
      s.block(1.06, 0.05, 1.06, C.yellow);
      s.put({ y: 0.31, z: 0.34, tilt: -Math.PI / 2 }, () =>
        relief(s, STAR, 0.075, 0.03, { '#': C.yellow }),
      );
      s.at(0, 0.07, 0.522, () =>
        s.glow(() => {
          s.panel(0.94, 0.2, 0x7a1f52);
          s.at(0, 0.035, 0.012, () => s.label('GRAB!', 0.026, C.yellow));
        }),
      );
    });
  },
  parts: [
    {
      at: [-0.24, 1.7, 0.02],
      motion: [
        { kind: 'slide', to: [0.5, 0, -0.1], period: 6 },
        { kind: 'bob', height: 0.09, period: 2.3 },
      ],
      build(s) {
        s.cyl(0.02, 0.3, C.silver, { sides: 5 });
        s.at(0, -0.12, 0, () => {
          s.cyl(0.07, 0.12, C.yellow, { sides: 6, top: 0.05 });
          s.ring(3, 0.05, () => {
            s.beam([0, 0, 0], [0, -0.09, 0.07], 0.03, C.silver);
            s.beam([0, -0.09, 0.07], [0, -0.2, 0.01], 0.03, C.silver);
          });
        });
      },
    },
  ],
});

export const airHockey = model('air-hockey', {
  tags: ['arcade', 'table', 'game', 'sport', 'neon', 'cover'],
  solid: { w: 2.3, d: 1.3, h: 0.85 },
  build(s) {
    s.block(1.7, 0.6, 0.8, C.purple);
    for (const x of [-0.7, 0.7]) s.block(0.24, 0.12, 0.95, C.ink, { x });
    s.block(2.3, 0.2, 1.3, C.navy, { y: 0.58, top: C.ice });
    // the boards around it, a slot for the puck at each end
    s.at(0, 0.78, 0, () => {
      for (const z of [-0.61, 0.61]) s.block(2.3, 0.09, 0.08, C.pink, { z, top: 0xff86bb });
      s.ring(
        2,
        1.11,
        () => {
          s.mirror(() => s.block(0.4, 0.09, 0.08, C.cyan, { x: 0.37, top: 0x9af8ff }));
        },
        Math.PI / 2,
      );
      s.glow(() => {
        const flat = (w: number, d: number, x: number, z: number, c: Color) =>
          s.put({ x, y: 0.012, z: z + d / 2, tilt: -Math.PI / 2 }, () => s.panel(w, d, c));
        flat(0.03, 1.12, 0, 0, C.pink);
        for (const x of [-0.62, 0.62]) flat(0.03, 1.12, x, 0, C.blue);
        s.torus(0.22, 0.014, C.pink, { sides: 14, tube: 3, y: 0.004 });
      });
    });
    s.glow(() => {
      for (const z of [-0.655, 0.655])
        s.put({ y: 0.66, z, turn: z < 0 ? Math.PI : 0 }, () => s.panel(2.1, 0.04, C.cyan));
    });
    s.at(-0.86, 0.79, -0.18, () => mallet(s, C.red));
    s.at(0.84, 0.79, 0.2, () => mallet(s, C.yellow));
    // the score above the table
    s.mirror(() => s.beam([0.5, 0.7, -0.66], [0.5, 1.75, -0.66], 0.05, C.silver));
    s.at(0, 1.55, -0.6, () => {
      s.block(1.15, 0.36, 0.1, C.dark, { top: C.purple });
      s.glow(() => {
        s.at(-0.3, 0.07, 0.056, () => s.label('3', 0.045, C.red));
        s.at(0, 0.07, 0.056, () => s.label(':', 0.045, C.white));
        s.at(0.3, 0.07, 0.056, () => s.label('2', 0.045, C.yellow));
      });
    });
  },
  parts: [
    {
      at: [-0.72, 0.795, -0.1],
      motion: { kind: 'slide', to: [1.42, 0, 0.24], period: 1.6 },
      build: (s) => s.glow(() => s.cyl(0.06, 0.03, C.green, { sides: 8 })),
    },
  ],
});

function mallet(s: Sculpt, c: Color) {
  s.cyl(0.1, 0.04, c, { sides: 8 });
  s.cyl(0.035, 0.12, tone(c, 0.85), { sides: 6, cap: tone(c, 1.2) });
}

export const jukebox = model('jukebox', {
  tags: ['music', 'machine', 'neon', 'bar', 'retro', '50s', 'cover'],
  solid: { w: 1.1, d: 0.7, h: 1.7 },
  tint: C.orange,
  build(s, { tint }) {
    const arch = (w: number, y0: number, y1: number): V2[] => [
      [-w / 2, y0],
      [w / 2, y0],
      ...arcLine(0, y1 - w / 2, w / 2, w / 2, 0, Math.PI, 8),
    ];
    s.block(1.14, 0.12, 0.72, C.ink);
    s.extrude(arch(1.06, 0.12, 1.7), 0.6, C.woodDark, { side: C.wood });
    s.extrude(arch(0.9, 0.12, 1.62), 0.66, C.dark);
    // the tubes: two arches of light
    for (const [w, y, c] of [
      [0.98, 1.66, tint],
      [0.8, 1.57, C.pink],
    ] as const) {
      const line = arch(w, 0.2, y);
      neon(s, [...line.slice(1), line[0]], c, { r: 0.05, z: 0.33 });
    }
    s.at(0, 0, 0.335, () => {
      // the window with the record
      s.glow(() => {
        s.at(0, 1.1, 0.004, () => s.disc(0.31, 0x7a1f52, { sides: 14 }));
        s.panel(0.62, 0.3, 0x7a1f52, { y: 0.84, z: 0.002 });
      });
      s.at(0, 1.1, 0.03, () => {
        round(s, 0.22, 0.03, C.ink, { sides: 14 });
        s.at(0, 0, 0.012, () => round(s, 0.085, 0.03, C.yellow, { sides: 10 }));
      });
      // keys and the grille
      s.block(0.66, 0.16, 0.1, C.silver, { y: 0.68, z: 0.03, top: C.white });
      s.glow(() => {
        for (let i = 0; i < 6; i++)
          s.panel(0.07, 0.07, [C.red, C.yellow, C.cyan][i % 3], {
            x: -0.25 + i * 0.1,
            y: 0.725,
            z: 0.085,
          });
      });
      s.block(0.6, 0.4, 0.03, C.gold, { y: 0.2, z: 0.012 });
      for (let i = 0; i < 5; i++)
        s.panel(0.06, 0.34, C.ink, { x: -0.22 + i * 0.11, y: 0.23, z: 0.03 });
    });
  },
  parts: [-0.18, -0.06, 0.06, 0.18].map((x, i) => ({
    // bars that dance to the music
    at: [x, 0.4, 0.372] as V3,
    motion: { kind: 'pulse', amount: 0.55, period: 0.55 + i * 0.13, phase: i * 0.3 } as const,
    build: (s) =>
      s.glow(() => s.panel(0.045, 0.2, [C.pink, C.yellow, C.cyan, C.green][i], { y: -0.1 })),
  })),
});

/** an arrow pointing up, 5 × 5 */
const ARROW = ['..#..', '.###.', '#####', '..#..', '..#..'];

export const danceMachine = model('dance-machine', {
  tags: ['arcade', 'machine', 'dance', 'music', 'neon', 'stage', 'cover'],
  solid: { w: 2.2, d: 2, h: 2.3 },
  build(s) {
    // the pads: 3 × 3 fields for each of two players
    s.block(2.2, 0.16, 1.4, C.purple, { z: 0.3, top: C.dark });
    s.glow(() => s.at(0, 0.05, 1.008, () => s.panel(2.1, 0.05, C.pink)));
    for (const [px, c] of [
      [-0.54, C.pink],
      [0.54, C.cyan],
    ] as const)
      s.at(px, 0.16, 0.34, () => {
        for (let i = 0; i < 9; i++) {
          const [x, z] = [((i % 3) - 1) * 0.33, (Math.floor(i / 3) - 1) * 0.33];
          s.block(0.3, 0.02, 0.3, i % 2 ? C.navy : C.lilac, {
            x,
            z,
            top: i % 2 ? C.navy : C.steel,
          });
        }
        s.glow(() =>
          s.ring(4, 0.33, (i) =>
            s.put({ y: 0.034, z: 0.12, tilt: -Math.PI / 2 }, () =>
              s.at(0, 0.24, 0, () =>
                s.roll(Math.PI, () => s.pixels(ARROW, 0.046, { '#': i % 2 ? c : C.yellow })),
              ),
            ),
          ),
        );
      });
    // bars to hold on to
    for (const x of [-0.54, 0.54]) {
      s.mirror(() => s.beam([0.4 + x, 0.1, -0.22], [0.4 + x, 1.05, -0.22], 0.06, C.silver));
      s.block(0.9, 0.08, 0.08, C.red, { x, y: 1.03, z: -0.22 });
    }
    // the tower
    s.at(0, 0, -0.68, () => {
      s.block(1.5, 1.0, 0.6, C.dark, { top: C.purple });
      s.block(1.3, 0.9, 0.45, C.purple, { y: 1 });
      s.at(0, 1.06, 0.235, () => {
        s.block(1.06, 0.76, 0.02, C.ink);
        s.glow(() =>
          s.at(0, 0.04, 0.02, () => {
            s.panel(0.98, 0.68, 0x33206a);
            // arrows that fly up
            for (const [x, y, r, c] of [
              [-0.36, 0.4, 1, C.pink],
              [-0.12, 0.12, 2, C.yellow],
              [0.12, 0.42, 0, C.green],
              [0.36, 0.2, 3, C.cyan],
            ] as const)
              s.put({ x, y: y + 0.09, z: 0.01, roll: (r * Math.PI) / 2 }, () =>
                s.at(0, -0.09, 0, () => s.pixels(ARROW, 0.036, { '#': c })),
              );
          }),
        );
      });
      s.block(1.6, 0.34, 0.5, C.pink, { y: 1.92, top: 0xff86bb });
      s.at(0, 1.96, 0.255, () =>
        s.glow(() => {
          s.panel(1.5, 0.26, 0x33206a);
          s.at(0, 0.04, 0.012, () => s.label('DANCE!', 0.036, C.yellow));
        }),
      );
      // speakers left and right
      s.mirror(() =>
        s.at(0.5, 0.5, 0.305, () => {
          round(s, 0.2, 0.03, C.coal);
          s.at(0, 0, 0.012, () => round(s, 0.13, 0.02, C.lilac));
          s.at(0, 0, 0.022, () => round(s, 0.05, 0.02, C.ink, { sides: 8 }));
        }),
      );
      neon(
        s,
        [
          [-0.68, 0.9],
          [-0.68, 0.12],
        ],
        C.cyan,
        { z: 0.31 },
      );
      neon(
        s,
        [
          [0.68, 0.12],
          [0.68, 0.9],
        ],
        C.cyan,
        { z: 0.31 },
      );
      s.at(0, 0.36, 0.302, () => s.glow(() => s.label('STEP', 0.03, C.pink, { z: 0.004 })));
    });
  },
  parts: [0, 1, 2].map((i) => ({
    // the field to step on
    at: [[-0.54, 0.185, 0.01] as V3, [0.21, 0.185, 0.34] as V3, [-0.21, 0.185, 0.34] as V3][i],
    motion: { kind: 'blink', period: 1.5, on: 0.34, phase: i / 3 } as const,
    build: (s) =>
      s.glow(() =>
        s.put({ y: 0.005, z: 0.14, tilt: -Math.PI / 2 }, () => s.panel(0.28, 0.28, C.white)),
      ),
  })),
});

export const prizeCounter = model('prize-counter', {
  tags: ['arcade', 'shop', 'prize', 'toys', 'counter', 'bar', 'cover', 'landmark'],
  solid: { w: 3, d: 1.7, h: 2.4 },
  build(s, { rnd }) {
    // the counter: a glass case full of small things
    s.at(0, 0, 0.6, () => {
      s.block(3, 0.3, 0.6, C.purple, { top: C.dark });
      s.block(2.9, 0.5, 0.06, C.lilac, { y: 0.3, z: -0.24 });
      for (const x of [-1.46, 0, 1.46]) s.block(0.08, 0.6, 0.6, C.pink, { x, y: 0.3 });
      s.block(3.08, 0.08, 0.68, C.yellow, { y: 0.9, top: C.white });
      s.glow(() => s.at(0, 0.84, 0.31, () => s.panel(2.8, 0.05, C.cyan)));
      for (let i = 0; i < 9; i++)
        s.put(
          { x: -1.24 + i * 0.31, y: 0.3, z: 0.06, turn: (rnd() - 0.5) * 0.8, scale: 1.15 },
          () => toy(s, i, TOYS[(i * 5 + 1) % 6]),
        );
      s.glow(() => {
        s.at(0, 0.1, 0.306, () => s.label('WIN!', 0.026, C.pink));
      });
    });
    // the wall with the big prizes
    s.at(0, 0, -0.6, () => {
      s.block(3, 2, 0.12, C.purple, { z: -0.16 });
      for (const [y, c] of [
        [0, C.dark],
        [0.75, C.pink],
        [1.35, C.pink],
      ] as const)
        s.block(2.9, y ? 0.07 : 0.7, 0.42, c, { y, z: 0.08 });
      for (let i = 0; i < 12; i++) {
        const row = i < 6 ? 0 : 1;
        s.put(
          {
            x: -1.2 + (i % 6) * 0.48,
            y: 0.82 + row * 0.6,
            z: 0.1,
            turn: (rnd() - 0.5) * 0.6,
            scale: 1.55,
          },
          () => toy(s, i + row * 3, TOYS[(i + row * 2) % 6]),
        );
      }
      s.at(0, 1.98, 0.02, () => {
        s.block(2.3, 0.52, 0.16, C.dark, { top: C.purple });
        s.glow(() => s.at(0, 0.12, 0.09, () => s.label('PRIZES', 0.056, C.yellow, { d: 0.02 })));
        s.at(0, 0.03, 0, () =>
          neon(s, frameLine(2.2, 0.46, 0.08), C.pink, { closed: true, z: 0.09, r: 0.03 }),
        );
      });
      s.mirror(() => s.block(0.1, 2.05, 0.5, C.violet, { x: 1.5, z: 0.05 }));
    });
  },
});

export const tokenMachine = model('token-machine', {
  tags: ['arcade', 'machine', 'coins', 'money', 'neon', 'cover'],
  solid: { w: 0.7, d: 0.6, h: 1.8 },
  tint: C.yellow,
  build(s, { tint, rnd }) {
    s.block(0.7, 1.5, 0.55, C.purple, { top: C.lilac });
    s.block(0.74, 0.1, 0.59, C.ink);
    for (const x of [-0.34, 0.34]) s.block(0.05, 1.42, 0.58, tint, { x, y: 0.09 });
    s.at(0, 0, 0.276, () => {
      s.block(0.5, 0.36, 0.03, C.coal, { y: 1.0, z: 0.01 });
      s.glow(() => {
        s.panel(0.4, 0.14, 0x123a4a, { y: 1.17, z: 0.03 });
        s.at(0, 1.195, 0.036, () => s.label('1 > 4', 0.018, C.cyan));
        s.panel(0.16, 0.03, C.green, { x: -0.1, y: 1.07, z: 0.03 });
      });
      s.panel(0.03, 0.09, C.ink, { x: 0.12, y: 1.04, z: 0.03 });
      // the tray, and what came out
      s.block(0.44, 0.34, 0.03, C.ink, { y: 0.36, z: 0.008 });
      s.block(0.5, 0.06, 0.2, C.silver, { y: 0.36, z: 0.1 });
      s.block(0.5, 0.12, 0.03, C.silver, { y: 0.36, z: 0.19 });
      for (let i = 0; i < 7; i++)
        s.put(
          {
            x: -0.16 + rnd() * 0.32,
            y: 0.42 + (i % 3) * 0.025,
            z: 0.05 + rnd() * 0.08,
            tilt: rnd() * 0.7,
          },
          () => s.cyl(0.05, 0.025, C.yellow, { sides: 6, cap: C.gold }),
        );
      s.at(0, 0.8, 0.004, () => s.glow(() => s.label('TOKENS', 0.021, tint)));
    });
    // a big token on top
    s.at(0, 1.8, 0, () => {
      round(s, 0.3, 0.16, tint, { side: C.gold });
      s.glow(() => {
        for (const t of [0, Math.PI])
          s.turn(t, () =>
            s.at(0, -0.15, 0.085, () =>
              s.pixels(['..#..', '.###.', '#####', '.###.', '..#..'], 0.06, { '#': C.white }),
            ),
          );
      });
    });
    s.block(0.2, 0.06, 0.2, C.dark, { y: 1.49 });
  },
});

export const arcadeStool = model('arcade-stool', {
  tags: ['arcade', 'bar', 'seat', 'chair', 'stool'],
  solid: { r: 0.24, h: 0.75 },
  tint: C.pink,
  build(s, { tint }) {
    s.cyl(0.25, 0.05, C.silver, { top: 0.2, sides: 10 });
    s.cyl(0.05, 0.62, C.steel, { sides: 6 });
    s.torus(0.17, 0.025, C.silver, { sides: 10, tube: 4, y: 0.26 });
    s.beam([-0.17, 0.26, 0], [0.17, 0.26, 0], 0.03, C.silver);
    s.at(0, 0.6, 0, () =>
      s.lathe(
        [
          [0.2, 0],
          [0.25, 0.02],
          [0.25, 0.07],
          [0.26, 0.09],
          [0.25, 0.14],
          [0.18, 0.17],
        ],
        [C.silver, C.silver, tint, tint, tone(tint, 1.15)],
        { sides: 10, cap: tone(tint, 1.1) },
      ),
    );
  },
});

/** the pictures of neon signs: tubes in a box about 1.2 m wide, from y = 0 up */
const NEON_PICTURES: ((s: Sculpt) => void)[] = [
  // an arrow
  (s) => {
    neon(
      s,
      [
        [-0.6, 0.35],
        [0.05, 0.35],
        [0.05, 0.1],
        [0.62, 0.55],
        [0.05, 1.0],
        [0.05, 0.75],
        [-0.6, 0.75],
      ],
      C.yellow,
      { closed: true, r: 0.045 },
    );
    neon(
      s,
      [
        [-0.42, 0.55],
        [0.3, 0.55],
      ],
      C.pink,
      { r: 0.045 },
    );
  },
  // a star
  (s) =>
    [1, 0.5].forEach((k, j) =>
      neon(
        s,
        Array.from({ length: 10 }, (_, i): V2 => {
          const a = Math.PI / 2 + (i / 10) * TAU;
          const r = (i % 2 ? 0.27 : 0.62) * k;
          return [Math.cos(a) * r, 0.58 + Math.sin(a) * r];
        }),
        [C.yellow, C.orange][j],
        { closed: true, r: 0.045 },
      ),
    ),
  // a heart
  (s) =>
    [1, 0.6].forEach((k, j) =>
      neon(
        s,
        Array.from({ length: 16 }, (_, i): V2 => {
          const a = (i / 16) * TAU;
          const y = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a);
          return [0.6 * k * Math.sin(a) ** 3, 0.6 + 0.036 * k * y];
        }).reverse(),
        [C.pink, C.red][j],
        { closed: true, r: 0.045 },
      ),
    ),
  // lightning
  (s) =>
    neon(
      s,
      [
        [-0.12, 0],
        [0.42, 0.72],
        [0.08, 0.72],
        [0.3, 1.25],
        [-0.2, 1.25],
        [-0.42, 0.55],
        [-0.08, 0.55],
      ],
      C.cyan,
      { closed: true, r: 0.045 },
    ),
  // a palm at sunset
  (s) => {
    neon(s, arcLine(0.05, 0.62, 0.55, 0.55, -0.35, Math.PI + 0.35, 12), C.orange, {
      r: 0.04,
      z: -0.06,
    });
    neon(
      s,
      [
        [-0.02, 0.02],
        [0.06, 0.4],
        [0.02, 0.8],
      ],
      C.pink,
      { r: 0.05 },
    );
    for (const [x, y, dx] of [
      [-0.45, 0.72, -0.26],
      [-0.36, 1.02, -0.2],
      [0.46, 0.7, 0.28],
      [0.38, 1.02, 0.22],
    ])
      neon(
        s,
        [
          [0.02, 0.82],
          [dx, (y + 0.82) / 2 + 0.12],
          [x, y],
        ],
        C.green,
        { r: 0.045, z: 0.02 },
      );
    neon(
      s,
      [
        [-0.55, 0.02],
        [0.6, 0.02],
      ],
      C.cyan,
      { r: 0.04 },
    );
  },
  // a drink with a straw
  (s) => {
    neon(
      s,
      [
        [-0.45, 1.0],
        [0, 0.45],
        [0.45, 1.0],
      ],
      C.cyan,
      { closed: true, r: 0.045 },
    );
    neon(
      s,
      [
        [0, 0.45],
        [0, 0.04],
      ],
      C.cyan,
      { r: 0.045 },
    );
    neon(
      s,
      [
        [-0.28, 0.02],
        [0.28, 0.02],
      ],
      C.cyan,
      { r: 0.045 },
    );
    neon(
      s,
      [
        [-0.05, 0.72],
        [0.2, 1.25],
        [0.36, 1.3],
      ],
      C.pink,
      { r: 0.04, z: 0.05 },
    );
    neon(s, arcLine(-0.42, 1.04, 0.14, 0.14, 0, TAU, 8).slice(0, 8), C.yellow, {
      closed: true,
      r: 0.04,
      z: 0.05,
    });
  },
];

export const neonSymbol = model('neon-symbol', {
  tags: [
    'neon',
    'sign',
    'light',
    'arrow',
    'star',
    'heart',
    'lightning',
    'palm',
    'cocktail',
    'wall',
  ],
  variants: NEON_PICTURES.length,
  free: true,
  build(s, { variant }) {
    // two bars hold it, a little behind the tubes
    for (const y of [0.42, 0.78]) s.block(0.5, 0.05, 0.04, C.dark, { y, z: 0.02 });
    s.at(0, 0, 0.12, () => NEON_PICTURES[variant](s));
  },
});

export const neonSign = model('neon-sign', {
  tags: ['neon', 'sign', 'light', 'arcade', 'open', 'text', 'wall', 'bar'],
  variants: 6,
  free: true,
  build(s, { variant }) {
    const [lines, c, frame] = (
      [
        [['ARCADE'], C.pink, C.cyan],
        [['OPEN'], C.cyan, C.pink],
        [['GAME', 'OVER'], C.red, C.violet],
        [['HIGH', 'SCORE'], C.yellow, C.orange],
        [['PLAY'], C.green, C.yellow],
        [['BAR'], C.orange, C.violet],
      ] as [string[], number, number][]
    )[variant];
    const px = 0.1;
    const w = Math.max(...lines.map((l) => l.length * 4 - 1)) * px + 0.44;
    const h = lines.length * 0.66 + 0.24;
    s.extrude(
      frameLine(w + 0.1, h + 0.1, 0.16).map(([x, y]): V2 => [x, y - 0.05]),
      0.08,
      C.dark,
      { side: C.purple },
    );
    neon(
      s,
      frameLine(w - 0.06, h - 0.06, 0.12).map(([x, y]): V2 => [x, y + 0.03]),
      frame,
      { closed: true, r: 0.04, z: 0.08 },
    );
    lines.forEach((l, i) =>
      s.at(0, h - 0.7 - i * 0.66, 0.05, () =>
        s.glow(() => {
          s.label(l, px, tone(c, 0.62), { d: 0.05 });
          // the hot front
          s.at(0, 0, 0.056, () => s.label(l, px, mixColor(c, C.white, 0.3)));
        }),
      ),
    );
  },
});

export const discoBall = model('disco-ball', {
  tags: ['disco', 'party', 'dance', 'light', 'mirror', 'hanging'],
  free: true,
  build(s) {
    s.at(0, 1.02, 0, () => {
      s.cyl(0.1, 0.1, C.silver, { sides: 8, top: 0.07 });
      s.cyl(0.025, 0.75, C.steel, { sides: 5 });
      s.at(0, 0.72, 0, () => s.cyl(0.14, 0.05, C.dark, { sides: 8 }));
    });
  },
  parts: [
    {
      at: [0, 0.55, 0],
      motion: { kind: 'spin', speed: 0.7 },
      build(s, { rnd, pick }) {
        const [n, rows] = [14, 9];
        const at = (i: number, k: number): V3 => {
          const [a, b] = [(i / n) * TAU, -Math.PI / 2 + (k / rows) * Math.PI];
          return [
            Math.sin(a) * Math.cos(b) * 0.5,
            Math.sin(b) * 0.5,
            Math.cos(a) * Math.cos(b) * 0.5,
          ];
        };
        for (let k = 0; k < rows; k++)
          for (let i = 0; i < n; i++) {
            const q = [at(i, k), at(i + 1, k), at(i + 1, k + 1), at(i, k + 1)];
            if (k === 0) q.splice(1, 1);
            if (k === rows - 1) q.pop();
            const c = rgb(pick([C.silver, C.lilac, C.steel, C.white, C.lilac, C.stone]));
            // some mirrors catch a lamp
            if (rnd() < 0.16)
              s.glow(() => s.poly(q, rgb(pick([C.pink, C.cyan, C.yellow, C.white]))));
            else s.poly(q, c);
          }
      },
    },
    ...(
      [
        [0.3, 0.85, 0.42],
        [-0.42, 0.62, 0.36],
        [0.46, 0.4, 0.3],
        [-0.1, 0.25, 0.55],
      ] as V3[]
    ).map((at, i): ModelPart => ({
      at,
      motion: { kind: 'blink', period: 1.4 + i * 0.3, on: 0.35, phase: i * 0.31 },
      build: (s) =>
        s.glow(() => {
          const star: V2[] = Array.from({ length: 8 }, (_, j) => {
            const a = (j / 8) * TAU;
            const r = j % 2 ? 0.035 : 0.15;
            return [Math.cos(a) * r, Math.sin(a) * r];
          });
          for (const t of [0, Math.PI / 2])
            s.turn(t, () => s.extrude(star, 0.01, C.white, { side: C.white, back: C.white }));
        }),
    })),
  ],
});

/** a loudspeaker's cone facing +z */
function cone(s: Sculpt, r: number, c: Color) {
  s.put({ tilt: Math.PI / 2 }, () =>
    s.lathe(
      [
        [r, 0],
        [r, 0.04],
        [r * 0.84, 0.05],
        [r * 0.34, 0.012],
        [r * 0.3, 0.05],
        [0, 0.075],
      ],
      [C.silver, C.silver, c, C.ink, C.steel],
      { sides: 10 },
    ),
  );
}

export const speakerTower = model('speaker-tower', {
  tags: ['music', 'speaker', 'stage', 'party', 'club', 'cover'],
  solid: { w: 0.9, d: 0.75, h: 2.3 },
  tint: C.violet,
  build(s, { tint }) {
    s.block(0.9, 0.95, 0.75, C.dark, { top: C.purple, bevel: 0.03 });
    s.at(0, 0.96, 0, () => s.block(0.84, 0.85, 0.7, C.dark, { top: C.purple, bevel: 0.03 }));
    s.at(0, 1.82, 0.02, () => {
      s.block(0.8, 0.46, 0.6, C.purple, { top: tint, bevel: 0.03 });
      s.at(0, 0.08, 0.302, () => {
        s.block(0.66, 0.26, 0.03, C.ink, { z: 0.012 });
        s.glow(() =>
          [1, 2, 3, 4, 3, 2, 1].forEach((h, i) =>
            s.panel(0.06, h * 0.05, [C.cyan, C.green, C.yellow, C.pink][h - 1], {
              x: -0.27 + i * 0.09,
              y: 0.02,
              z: 0.03,
            }),
          ),
        );
      });
    });
    s.mirror(() => {
      neon(
        s,
        [
          [0.4, 0.06],
          [0.4, 0.88],
        ],
        tint,
        { z: 0.385, r: 0.03 },
      );
      s.block(0.04, 0.08, 0.2, C.silver, { x: 0.46, y: 0.55 });
      s.block(0.04, 0.08, 0.2, C.silver, { x: 0.43, y: 1.4 });
    });
    s.at(-0.32, 1.02, 0.355, () => s.glow(() => s.panel(0.05, 0.05, C.red)));
  },
  parts: [
    {
      at: [0, 0.47, 0.375],
      motion: { kind: 'pulse', amount: 0.05, period: 0.5 },
      build: (s, { tint }) => cone(s, 0.33, tint),
    },
    {
      at: [0, 1.4, 0.352],
      motion: { kind: 'pulse', amount: 0.05, period: 0.5, phase: 0.5 },
      build: (s, { tint }) => cone(s, 0.28, tint),
    },
  ],
});

export const djDesk = model('dj-desk', {
  tags: ['music', 'party', 'club', 'stage', 'disco', 'records', 'cover', 'landmark'],
  solid: { w: 2.3, d: 0.9, h: 1.1 },
  tint: C.cyan,
  build(s, { tint }) {
    s.block(2.2, 0.95, 0.8, C.dark);
    s.block(2.34, 0.08, 0.9, C.purple, { y: 0.95, top: C.slate });
    s.mirror(() =>
      s.put({ x: 1.12, z: 0.32, turn: 0.5 }, () => s.block(0.3, 0.945, 0.3, C.purple)),
    );
    // the front: a wall of lights, like an equalizer
    s.at(0, 0.1, 0.405, () => {
      s.block(1.7, 0.78, 0.02, C.ink, { y: -0.02, z: 0.004 });
      s.glow(() =>
        [2, 4, 3, 5, 6, 4, 6, 5, 3, 5, 2, 3].forEach((h, i) => {
          for (let k = 0; k < h; k++)
            s.panel(0.105, 0.09, k > 4 ? C.pink : k > 2 ? C.yellow : tint, {
              x: (i - 5.5) * 0.135,
              y: 0.03 + k * 0.12,
              z: 0.02,
            });
        }),
      );
    });
    s.at(0, 1.03, 0, () => {
      s.mirror(() => {
        s.block(0.62, 0.1, 0.58, C.silver, { x: 0.68, top: C.steel });
        s.beam([0.93, 0.15, -0.18], [0.82, 0.16, 0.1], 0.035, C.white);
        s.at(0.93, 0.1, -0.18, () => s.cyl(0.05, 0.07, C.coal, { sides: 6 }));
      });
      // the mixer
      s.block(0.6, 0.12, 0.6, C.coal, { top: C.dark });
      s.glow(() => {
        for (let i = 0; i < 8; i++)
          s.block(0.07, 0.025, 0.07, [C.pink, C.yellow, C.green, C.orange][i % 4], {
            x: -0.21 + (i % 4) * 0.14,
            y: 0.12,
            z: -0.18 + Math.floor(i / 4) * 0.13,
          });
      });
      for (const [x, z] of [
        [-0.14, 0.18],
        [0.02, 0.12],
        [0.16, 0.2],
      ])
        s.block(0.06, 0.05, 0.09, C.white, { x, y: 0.12, z });
    });
  },
  parts: [-0.68, 0.68].map((x, i) => ({
    at: [x, 1.13, 0] as V3,
    motion: { kind: 'spin', speed: i ? -3.5 : 3.5 } as const,
    build(s) {
      s.cyl(0.25, 0.03, C.ink, { sides: 14 });
      s.at(0, 0.03, 0, () => s.cyl(0.09, 0.012, i ? C.pink : C.yellow, { sides: 8 }));
      // a stripe, so that one sees it turn
      s.block(0.03, 0.036, 0.13, C.lilac, { z: 0.165 });
    },
  })),
});

export const arcadeVending = model('arcade-vending', {
  tags: ['vending', 'machine', 'drinks', 'snacks', 'neon', 'cover'],
  solid: { w: 1, d: 0.8, h: 2 },
  tint: C.teal,
  build(s, { tint, rnd }) {
    s.block(1, 1.96, 0.78, tint, { top: tone(tint, 1.15) });
    s.block(1.03, 0.1, 0.8, C.ink);
    s.block(0.7, 0.05, 0.4, C.purple, { y: 1.96, top: C.lilac });
    s.put({ y: 0.4, z: -0.39, turn: Math.PI }, () => {
      for (let i = 0; i < 5; i++) s.panel(0.6, 0.06, tone(tint, 0.5), { y: i * 0.12, z: 0.008 });
    });
    s.at(-0.13, 0.52, 0.39, () => {
      s.block(0.66, 1.2, 0.03, C.ink, { z: 0.01 });
      s.glow(() => s.panel(0.6, 1.12, 0x2b3a7a, { y: 0.04, z: 0.028 }));
      for (let row = 0; row < 4; row++) {
        const y = 0.08 + row * 0.27;
        s.block(0.6, 0.03, 0.06, C.silver, { y, z: 0.056 });
        for (let i = 0; i < 4; i++) {
          const c = TOYS[Math.floor(rnd() * 6)];
          s.at(-0.21 + i * 0.14, y + 0.03, 0.07, () => {
            if (row % 2) s.cyl(0.05, 0.16, c, { sides: 6, cap: C.white });
            else s.block(0.1, 0.16, 0.04, c, { top: C.white });
          });
        }
      }
    });
    s.at(0.36, 0, 0.39, () => {
      s.block(0.2, 0.62, 0.03, C.purple, { y: 0.9, z: 0.01 });
      s.glow(() => {
        s.panel(0.14, 0.09, C.green, { y: 1.38, z: 0.03 });
        for (let i = 0; i < 6; i++)
          s.panel(0.05, 0.05, C.yellow, {
            x: ((i % 2) - 0.5) * 0.08,
            y: 1.08 + Math.floor(i / 2) * 0.08,
            z: 0.03,
          });
      });
      s.panel(0.03, 0.09, C.ink, { y: 0.94, z: 0.03 });
    });
    s.block(0.66, 0.24, 0.04, C.ink, { x: -0.13, y: 0.18, z: 0.39 });
    s.block(0.6, 0.12, 0.02, C.slate, { x: -0.13, y: 0.28, z: 0.415 });
    s.at(0, 1.75, 0.402, () =>
      s.glow(() => {
        s.panel(0.94, 0.17, 0x3a1c66);
        s.at(0, 0.025, 0.01, () => s.label('YUM YUM', 0.024, C.pink));
      }),
    );
  },
});

/** A lathe whose sides take turns in two colours, like the panels of a ball. */
function gores(s: Sculpt, line: V2[], sides: number, colors: Color[]) {
  const p = (i: number, k: number): V3 => {
    const a = (i / sides) * TAU;
    return [Math.sin(a) * line[k][0], line[k][1], Math.cos(a) * line[k][0]];
  };
  for (let i = 0; i < sides; i++)
    for (let k = 0; k + 1 < line.length; k++) {
      const q = [p(i, k), p(i + 1, k), p(i + 1, k + 1), p(i, k + 1)];
      if (line[k + 1][0] < 0.001) q.pop();
      s.poly(q, rgb(colors[i % colors.length]));
    }
}

export const beanBag = model('bean-bag', {
  tags: ['seat', 'chair', 'lounge', 'soft', 'arcade'],
  solid: { r: 0.45, h: 0.6 },
  tint: C.pink,
  build(s, { tint }) {
    const two = [tint, tone(tint, 0.78)];
    gores(
      s,
      [
        [0.44, 0],
        [0.56, 0.12],
        [0.53, 0.28],
        [0.36, 0.38],
        [0, 0.32],
      ],
      10,
      two,
    );
    // the back, leaning, with a loop to carry it
    s.put({ y: 0.12, z: -0.24, tilt: -0.28, scale: [1, 1, 0.6] }, () => {
      gores(
        s,
        [
          [0.48, 0],
          [0.5, 0.3],
          [0.38, 0.52],
          [0.17, 0.62],
          [0, 0.64],
        ],
        10,
        two,
      );
      s.put({ y: 0.6, turn: Math.PI / 2, tilt: -Math.PI / 2 }, () =>
        s.torus(0.09, 0.03, C.yellow, { sides: 8, tube: 4, y: 0 }),
      );
    });
  },
});

export const popcornMachine = model('popcorn-machine', {
  tags: ['food', 'snack', 'cinema', 'fair', 'cart', 'machine', 'cover'],
  solid: { w: 1, d: 0.7, h: 1.95 },
  tint: C.red,
  build(s, { tint, rnd }) {
    // the cart
    s.at(0, 0.3, 0, () => {
      s.block(0.95, 0.5, 0.62, tint);
      for (let i = 0; i < 4; i++)
        s.panel(0.12, 0.38, C.white, { x: -0.36 + i * 0.24, y: 0.06, z: 0.322 });
      s.mirror(() =>
        s.put({ x: 0.487, turn: Math.PI / 2 }, () => {
          for (const x of [-0.18, 0, 0.18]) s.panel(0.09, 0.38, C.white, { x, y: 0.06 });
        }),
      );
      s.block(1.05, 0.06, 0.72, C.yellow, { y: 0.5 });
    });
    s.mirror(() => {
      s.put({ x: 0.54, y: 0.26, z: -0.12, turn: Math.PI / 2 }, () => {
        round(s, 0.26, 0.05, C.yellow, { sides: 10 });
        s.at(0, 0, 0.012, () => round(s, 0.18, 0.05, tint, { sides: 10 }));
        s.at(0, 0, 0.024, () => round(s, 0.06, 0.06, C.yellow, { sides: 6 }));
      });
      s.block(0.06, 0.3, 0.06, C.gold, { x: 0.4, z: 0.26 });
    });
    // the case: posts, a warm back, the kettle, the heap
    s.at(0, 0.86, 0, () => {
      s.glow(() => s.block(0.82, 0.66, 0.02, 0xffc46a, { z: -0.27 }));
      for (const x of [-0.42, 0.42])
        for (const z of [-0.27, 0.27]) s.block(0.05, 0.7, 0.05, C.gold, { x, z });
      s.at(0, 0.44, -0.02, () => {
        s.cyl(0.17, 0.16, C.silver, { sides: 8, top: 0.14 });
        s.cyl(0.03, 0.28, C.steel, { sides: 5 });
      });
      s.block(0.76, 0.1, 0.46, 0xffe9a0);
      for (let i = 0; i < 26; i++) {
        const [x, z] = [(rnd() - 0.5) * 0.66, (rnd() - 0.45) * 0.36];
        const y = 0.04 + Math.max(0, 0.24 - Math.abs(x) * 0.6) * (0.4 + 0.6 * rnd());
        s.put({ x, y, z, turn: rnd() * 3, tilt: rnd() }, () =>
          s.block(0.11, 0.1, 0.11, i % 3 ? 0xfff2c0 : C.yellow, { top: C.white }),
        );
      }
    });
    // the roof with its sign (a square: a lathe with four sides, a little deeper than wide)
    s.put({ y: 1.56, scale: [1, 1, 0.76] }, () =>
      s.lathe(
        [
          [0.76, 0],
          [0.76, 0.08],
          [0.36, 0.3],
        ],
        [C.yellow, tint],
        { sides: 4, cap: C.yellow },
      ),
    );
    s.at(0, 1.62, 0.43, () => {
      s.block(0.8, 0.26, 0.05, C.white);
      s.glow(() => s.at(0, 0.06, 0.03, () => s.label('POP!', 0.028, tint)));
    });
  },
});

// ---- things of the 80s and 90s ------------------------------------------------------------------

export const crtTv = model('crt-tv', {
  tags: ['tv', 'screen', 'retro', '80s', 'living-room', 'electronics', 'cover'],
  solid: { w: 1.1, d: 0.8, h: 1 },
  tint: C.wood,
  variants: 4,
  build(s, { tint, variant }) {
    for (const x of [-0.36, 0.36]) s.block(0.12, 0.09, 0.5, C.ink, { x });
    s.block(1.1, 0.84, 0.55, tint, { y: 0.08, z: 0.08, top: tone(tint, 1.2), bevel: 0.03 });
    // the tube at the back
    s.put({ y: 0.5, z: -0.18, tilt: -Math.PI / 2 }, () =>
      s.lathe(
        [
          [0.56, 0],
          [0.36, 0.28],
        ],
        C.dark,
        { sides: 4 },
      ),
    );
    s.at(-0.13, 0.17, 0.36, () => {
      s.block(0.76, 0.66, 0.05, C.ink, { z: 0.02 });
      s.glow(() =>
        s.at(0, 0.06, 0.05, () =>
          picture(
            s,
            [SCREENS.bars, SCREENS.racer, SCREENS.smile, SCREENS.jumper][variant],
            0.66,
            0.54,
          ),
        ),
      );
    });
    s.at(0.4, 0, 0.36, () => {
      s.block(0.22, 0.66, 0.02, C.silver, { y: 0.17, z: 0.006 });
      for (const y of [0.7, 0.54])
        s.at(0, y, 0.02, () => round(s, 0.07, 0.07, C.ink, { sides: 8 }));
      for (let i = 0; i < 4; i++) s.panel(0.15, 0.025, C.ink, { y: 0.22 + i * 0.055, z: 0.028 });
    });
    // rabbit ears
    s.at(0, 0.91, 0, () => {
      s.dome(0.11, C.dark, { sides: 8, rings: 2 });
      s.mirror(() => {
        s.beam([0, 0.06, 0], [0.34, 0.5, 0], 0.04, C.silver);
        s.at(0.34, 0.5, 0, () => s.ball(0.05, C.red, { sides: 5, rings: 3 }));
      });
    });
  },
});

export const homeComputer = model('home-computer', {
  tags: ['computer', 'keyboard', 'screen', '80s', 'office', 'hacker', 'electronics'],
  solid: { w: 1.1, d: 1, h: 1.1 },
  build(s) {
    // the case with its drive, the monitor on it, the keyboard in front
    s.at(0, 0, -0.16, () => {
      s.block(1.1, 0.24, 0.66, BEIGE, { top: tone(BEIGE, 1.06) });
      s.at(0.26, 0.07, 0.33, () => {
        s.block(0.44, 0.11, 0.02, tone(BEIGE, 0.8), { z: 0.004 });
        s.panel(0.36, 0.03, C.ink, { y: 0.05, z: 0.026 });
      });
      s.glow(() => s.panel(0.05, 0.05, C.green, { x: -0.44, y: 0.1, z: 0.336 }));
      for (const y of [0.05, 0.11, 0.17])
        s.panel(0.24, 0.025, tone(BEIGE, 0.6), { x: -0.22, y, z: 0.336 });
      s.at(0, 0.24, 0, () => {
        s.cyl(0.2, 0.05, tone(BEIGE, 0.7), { sides: 8 });
        s.at(0, 0.05, 0, () => {
          s.block(0.86, 0.7, 0.4, BEIGE, { z: 0.06, top: tone(BEIGE, 1.06), bevel: 0.03 });
          s.block(0.6, 0.5, 0.2, tone(BEIGE, 0.85), { y: 0.08, z: -0.23 });
          s.at(0, 0.1, 0.262, () => {
            s.block(0.72, 0.54, 0.02, C.ink, { z: 0.002 });
            s.glow(() => {
              s.panel(0.64, 0.46, 0x10302a, { y: 0.04, z: 0.016 });
              s.at(-0.02, 0.33, 0.022, () => s.label('HELLO!', 0.024, C.green));
              s.at(-0.1, 0.15, 0.022, () => s.label('> 42', 0.024, C.green));
            });
          });
        });
      });
    });
    s.put({ y: 0.02, z: 0.44, tilt: 0.12 }, () => {
      s.block(1.0, 0.07, 0.34, BEIGE, { top: tone(BEIGE, 0.75) });
      for (let row = 0; row < 4; row++)
        for (let i = 0; i < 9; i++) {
          if (row === 3 && i > 1 && i < 7) continue;
          const c = i === 8 ? C.orange : i === 0 ? C.lilac : C.white;
          s.block(0.085, 0.035, 0.058, tone(c, 0.92), {
            x: (i - 4) * 0.106,
            y: 0.07,
            z: (row - 1.5) * 0.077,
            top: c,
          });
        }
      s.block(0.5, 0.035, 0.058, C.white, { y: 0.07, z: 0.1155 });
    });
  },
  parts: [
    {
      at: [0.13, 0.54, 0.126],
      motion: { kind: 'blink', period: 1 },
      build: (s) => s.glow(() => s.panel(0.07, 0.12, C.green)),
    },
  ],
});

const CROSS = ['.#.', '###', '.#.'];

/** a small pad with a cross and two buttons, lying: about 0.4 m wide */
function smallPad(s: Sculpt, c: Color, a: Color) {
  s.block(0.44, 0.06, 0.2, c, { top: tone(c, 1.12), bevel: 0.015 });
  s.put({ y: 0.075, x: -0.13, z: 0.07, tilt: -Math.PI / 2 }, () =>
    relief(s, CROSS, 0.046, 0.03, { '#': C.ink }),
  );
  s.at(0, 0.06, 0, () => {
    knob(s, 0.09, 0.03, a, 0.04, 0.025);
    knob(s, 0.17, -0.03, a, 0.04, 0.025);
  });
}

export const gameConsole = model('game-console', {
  tags: ['console', 'gamepad', 'video-game', '90s', 'electronics', 'living-room'],
  solid: { w: 0.95, d: 0.7, h: 0.4 },
  tint: C.violet,
  build(s, { tint }) {
    s.at(0, 0, -0.18, () => {
      s.block(0.95, 0.12, 0.66, C.dark);
      s.block(0.9, 0.14, 0.62, C.silver, { y: 0.12, top: C.white, bevel: 0.03 });
      s.block(0.5, 0.05, 0.3, tint, { y: 0.25, z: -0.08, top: tone(tint, 1.15) });
      // the cartridge
      s.at(0, 0.28, -0.08, () => {
        s.block(0.38, 0.28, 0.1, C.coal, { top: C.slate });
        s.at(0, 0.05, 0.056, () => picture(s, SCREENS.rocket, 0.3, 0.19));
      });
      for (const [x, c] of [
        [-0.34, C.pink],
        [0.34, C.cyan],
      ] as const)
        s.block(0.12, 0.04, 0.16, c, { x, y: 0.25, z: 0.12 });
      s.at(0, 0.03, 0.336, () => {
        for (const x of [-0.24, 0.24]) s.panel(0.2, 0.06, C.slate, { x });
        s.glow(() => s.panel(0.05, 0.05, C.red));
      });
    });
    for (const [x, turn, c] of [
      [-0.34, 0.25, C.pink],
      [0.32, -0.3, C.cyan],
    ] as const) {
      s.put({ x, z: 0.5, turn }, () => smallPad(s, tint, c));
      s.pipe(
        [
          [x * 0.72, 0.045, 0.14],
          [x * 0.6, 0.03, 0.28],
          [x * 1.06, 0.03, 0.36],
          [x, 0.035, 0.43],
        ],
        0.025,
        C.ink,
        { sides: 4 },
      );
    }
  },
});

export const gamePad = model('game-pad', {
  tags: ['gamepad', 'controller', 'video-game', 'buttons', 'giant', 'landmark'],
  solid: { w: 1.5, d: 0.4, h: 1 },
  tint: C.violet,
  build(s, { tint }) {
    // standing on its grips, leaning back
    s.put({ y: 0.04, z: 0.06, tilt: -0.22 }, () => {
      const half: V2[] = [
        [0, 0.34],
        [0.3, 0.32],
        [0.46, 0.02],
        [0.66, 0],
        [0.78, 0.18],
        [0.74, 0.72],
        [0.56, 0.92],
        [0.3, 0.95],
        [0, 0.9],
      ];
      const left = half.slice(1, -1).reverse();
      const line: V2[] = [...half, ...left.map(([x, y]): V2 => [-x, y])];
      s.extrude(line, 0.24, tint, { side: tone(tint, 0.72) });
      // shoulder keys
      s.mirror(() => s.block(0.3, 0.08, 0.16, C.ink, { x: 0.44, y: 0.9, z: -0.01, top: C.slate }));
      s.at(-0.42, 0.52, 0.12, () => {
        round(s, 0.24, 0.03, tone(tint, 0.7), { sides: 12 });
        s.at(0, -0.165, 0.03, () => relief(s, CROSS, 0.11, 0.06, { '#': C.ink }));
      });
      s.at(0.42, 0.6, 0.15, () => {
        for (const [x, y, c] of [
          [0, 0.14, C.yellow],
          [0.16, 0, C.pink],
          [0, -0.14, C.green],
          [-0.16, 0, C.cyan],
        ] as const)
          s.at(x, y, 0, () => round(s, 0.08, 0.08, c, { sides: 8 }));
      });
      s.mirror(() =>
        s.put({ x: 0.14, y: 0.45, z: 0.12, tilt: Math.PI / 2 }, () => {
          s.cyl(0.05, 0.08, C.dark, { sides: 6 });
          s.at(0, 0.08, 0, () => s.cyl(0.085, 0.05, C.coal, { sides: 8, cap: C.slate }));
        }),
      );
      s.glow(() => {
        s.at(0, 0.7, 0.13, () => s.label('GO', 0.032, C.white));
        s.panel(0.2, 0.035, C.cyan, { y: 0.63, z: 0.13 });
      });
    });
  },
});

export const joystick = model('joystick', {
  tags: ['joystick', 'controller', 'video-game', '80s', 'giant'],
  solid: { w: 0.8, d: 0.8, h: 1 },
  tint: C.red,
  build(s, { tint }) {
    s.block(0.84, 0.08, 0.84, C.ink);
    s.block(0.8, 0.22, 0.8, C.dark, { y: 0.06, top: C.purple, bevel: 0.05 });
    s.at(-0.22, 0.28, 0.24, () => {
      s.cyl(0.13, 0.03, C.silver, { sides: 10 });
      s.cyl(0.1, 0.09, tint, { sides: 10, top: 0.09, cap: tone(tint, 1.2) });
    });
    s.glow(() => s.block(0.2, 0.02, 0.06, C.cyan, { x: 0.22, y: 0.28, z: 0.26 }));
  },
  parts: [
    {
      at: [0.02, 0.28, -0.06],
      motion: [
        { kind: 'sway', axis: 'z', angle: 0.22, period: 2.4 },
        { kind: 'sway', axis: 'x', angle: 0.16, period: 3.1 },
      ],
      build(s, { tint }) {
        s.lathe(
          [
            [0.22, -0.02],
            [0.2, 0.05],
            [0.14, 0.07],
            [0.15, 0.12],
            [0.08, 0.15],
          ],
          [C.coal, C.ink, C.coal, C.ink],
          { sides: 9 },
        );
        s.cyl(0.05, 0.5, C.silver, { sides: 7 });
        s.at(0, 0.6, 0, () => s.ball(0.16, tint, { sides: 9, rings: 6 }));
      },
    },
  ],
});

export const cassette = model('cassette', {
  tags: ['cassette', 'tape', 'music', 'mixtape', '80s', 'giant'],
  solid: { w: 1.2, d: 0.2, h: 0.78 },
  tint: C.pink,
  variants: 2,
  build(s, { tint, variant }) {
    const body = variant ? C.silver : C.coal;
    s.block(1.2, 0.78, 0.16, body, { top: tone(body, 1.3), bevel: 0.03 });
    s.ring(2, 0.08, () => {
      // the label, its stripes, the window
      s.block(1.04, 0.5, 0.02, C.white, { y: 0.2, z: 0.004 });
      s.panel(1.04, 0.1, tint, { y: 0.2, z: 0.018 });
      s.panel(1.04, 0.05, C.yellow, { y: 0.32, z: 0.018 });
      s.panel(1.04, 0.05, C.cyan, { y: 0.4, z: 0.018 });
      s.block(0.6, 0.17, 0.02, C.ink, { y: 0.25, z: 0.018 });
      s.at(0, 0.53, 0.018, () => s.label('MIX 1', 0.027, C.navy));
      // the thicker foot where the tape runs
      s.extrude(
        [
          [-0.42, 0.01],
          [0.42, 0.01],
          [0.36, 0.16],
          [-0.36, 0.16],
        ],
        0.05,
        tone(body, variant ? 0.8 : 1.3),
      );
      for (const x of [-0.24, 0, 0.24]) s.disc(0.035, C.ink, { x, y: 0.08, z: 0.032, sides: 6 });
    });
  },
  parts: [-0.18, 0.18].map((x) => ({
    at: [x, 0.335, 0] as V3,
    motion: { kind: 'spin', axis: 'z', speed: -1.6 } as const,
    build(s) {
      round(s, 0.068, 0.24, C.white, { sides: 6 });
      s.block(0.05, 0.026, 0.256, C.ink, { x: 0.03, y: -0.013 });
    },
  })),
});

export const floppyDisk = model('floppy-disk', {
  tags: ['floppy', 'disk', 'save', 'computer', '90s', 'giant', 'pickup'],
  solid: { w: 1, d: 0.12, h: 1 },
  tint: C.blue,
  build(s, { tint }) {
    s.extrude(
      [
        [-0.5, 0],
        [0.5, 0],
        [0.5, 0.88],
        [0.38, 1],
        [-0.5, 1],
      ],
      0.12,
      tint,
      { side: tone(tint, 0.75) },
    );
    s.at(0, 0, 0.06, () => {
      s.block(0.76, 0.5, 0.02, C.white, { y: 0.03, z: 0.004 });
      for (const y of [0.09, 0.18]) s.panel(0.6, 0.04, C.lilac, { y, z: 0.018 });
      s.at(0, 0.28, 0.018, () => s.label('SAVE', 0.036, C.pink));
      s.block(0.5, 0.36, 0.03, C.silver, { x: 0.02, y: 0.62, z: 0.006, top: C.white });
      s.panel(0.12, 0.26, tone(tint, 0.6), { x: 0.13, y: 0.67, z: 0.026 });
    });
    s.put({ z: -0.06, turn: Math.PI }, () => {
      s.block(0.5, 0.36, 0.03, C.silver, { x: -0.02, y: 0.62, z: 0.006, top: C.white });
      s.at(0, 0.36, 0.004, () => {
        round(s, 0.15, 0.03, C.steel, { sides: 10 });
        s.panel(0.05, 0.05, C.ink, { y: 0.03, z: 0.022 });
      });
    });
  },
});

export const vhsTape = model('vhs-tape', {
  tags: ['vhs', 'video', 'tape', 'film', '80s', 'giant'],
  solid: { w: 1.4, d: 0.26, h: 0.78 },
  tint: C.orange,
  build(s, { tint }) {
    s.block(1.4, 0.78, 0.26, C.coal, { top: C.slate, bevel: 0.025 });
    s.block(1.42, 0.14, 0.28, C.slate, { top: C.stone });
    s.at(0, 0, 0.13, () => {
      s.block(0.5, 0.42, 0.02, C.white, { y: 0.22, z: 0.004 });
      s.panel(0.5, 0.09, tint, { y: 0.22, z: 0.018 });
      s.at(0, 0.44, 0.018, () => s.label('MOVIE', 0.024, C.navy));
      s.panel(0.4, 0.035, C.pink, { y: 0.36, z: 0.018 });
      s.mirror(() => {
        s.block(0.36, 0.42, 0.02, C.ink, { x: 0.46, y: 0.22, z: 0.002 });
        s.at(0.46, 0.43, 0.01, () => {
          round(s, 0.16, 0.03, C.rust, { sides: 12 });
          s.at(0, 0, 0.01, () => round(s, 0.08, 0.03, C.white, { sides: 6 }));
          s.disc(0.035, C.ink, { z: 0.034, sides: 6 });
        });
      });
    });
    // the long label at the back
    s.put({ z: -0.13, turn: Math.PI }, () => {
      s.block(1.1, 0.34, 0.02, C.white, { y: 0.3, z: 0.004 });
      s.panel(1.1, 0.08, tint, { y: 0.3, z: 0.018 });
      s.at(0, 0.44, 0.018, () => s.label('BEST OF 1987', 0.021, C.navy));
    });
  },
});

export const boombox = model('boombox', {
  tags: ['music', 'radio', 'speaker', 'party', '80s', 'electronics'],
  solid: { w: 1.4, d: 0.36, h: 0.9 },
  tint: C.pink,
  build(s, { tint }) {
    s.block(1.4, 0.72, 0.34, C.silver, { top: C.white, bevel: 0.03 });
    s.block(1.42, 0.1, 0.36, tint, { top: tone(tint, 1.2) });
    // handle and aerial
    s.mirror(() => s.beam([0.52, 0.66, -0.06], [0.52, 0.96, -0.06], 0.07, C.coal));
    s.block(1.11, 0.08, 0.08, C.coal, { y: 0.93, z: -0.06, top: C.slate });
    s.beam([0.6, 0.7, -0.12], [0.84, 1.2, -0.12], 0.035, C.steel);
    s.at(0, 0, 0.172, () => {
      s.block(1.3, 0.13, 0.02, C.dark, { y: 0.55, z: 0.002 });
      s.glow(() => {
        s.panel(0.5, 0.06, 0x9a4a14, { y: 0.585, z: 0.016 });
        s.panel(0.03, 0.06, C.yellow, { x: 0.1, y: 0.585, z: 0.022 });
        for (let i = 0; i < 4; i++)
          s.panel(0.05, 0.05, [C.green, C.green, C.yellow, C.red][i], {
            x: 0.36 + i * 0.075,
            y: 0.59,
            z: 0.016,
          });
      });
      for (const x of [-0.56, -0.42])
        s.at(x, 0.615, 0.02, () => round(s, 0.05, 0.05, C.white, { sides: 6 }));
      // the tape deck
      s.block(0.38, 0.36, 0.03, C.coal, { y: 0.14, z: 0.006 });
      s.block(0.3, 0.19, 0.02, tint, { y: 0.27, z: 0.022 });
      for (const x of [-0.07, 0.07]) s.disc(0.035, C.white, { x, y: 0.36, z: 0.036, sides: 6 });
      for (let i = 0; i < 4; i++)
        s.block(0.07, 0.06, 0.04, C.silver, {
          x: -0.13 + i * 0.087,
          y: 0.165,
          z: 0.03,
          top: C.white,
        });
    });
  },
  parts: [-0.45, 0.45].map((x) => ({
    at: [x, 0.33, 0.172] as V3,
    motion: { kind: 'pulse', amount: 0.05, period: 0.46 } as const,
    build: (s, { tint }) => cone(s, 0.21, tone(tint, 0.8)),
  })),
});

export const handheld = model('handheld', {
  tags: ['handheld', 'console', 'video-game', 'screen', '90s', 'giant'],
  solid: { w: 1.4, d: 0.2, h: 0.7 },
  tint: C.teal,
  variants: 2,
  build(s, { tint, variant }) {
    s.put({ y: 0.02, tilt: -0.18 }, () => {
      s.extrude(frameLine(1.4, 0.72, 0.16), 0.18, tint, { side: tone(tint, 0.72) });
      s.at(0, 0, 0.09, () => {
        s.block(0.74, 0.62, 0.03, C.ink, { y: 0.05, z: 0.008 });
        s.glow(() =>
          s.at(0, 0.11, 0.028, () =>
            picture(s, variant ? SCREENS.blocks : SCREENS.jumper, 0.64, 0.5),
          ),
        );
        s.at(-0.53, 0.27, 0.02, () => relief(s, CROSS, 0.08, 0.05, { '#': C.dark }));
        for (const [x, y, c] of [
          [0.47, 0.32, C.yellow],
          [0.59, 0.46, C.pink],
        ] as const)
          s.at(x, y, 0.02, () => round(s, 0.07, 0.06, c, { sides: 8 }));
        for (let i = 0; i < 3; i++)
          s.panel(0.12, 0.025, tone(tint, 0.55), { x: 0.52, y: 0.1 + i * 0.05, z: 0.006 });
        s.glow(() => s.panel(0.05, 0.05, C.red, { x: -0.53, y: 0.57, z: 0.006 }));
      });
    });
  },
});

export const rollerSkate = model('roller-skate', {
  tags: ['skate', 'sport', 'disco', '80s', 'shoe', 'giant'],
  solid: { w: 0.4, d: 1.1, h: 1 },
  tint: C.pink,
  build(s, { tint }) {
    // the wheels and their plate; the toe looks to +z
    s.block(0.26, 0.06, 0.92, C.steel, { y: 0.24, top: C.silver });
    for (const z of [-0.3, 0.3]) {
      s.block(0.24, 0.12, 0.14, C.steel, { y: 0.12, z });
      s.mirror(() =>
        s.put({ x: 0.19, y: 0.14, z, turn: Math.PI / 2 }, () => {
          round(s, 0.14, 0.13, C.yellow, { sides: 10, side: C.orange });
          s.at(0, 0, 0.01, () => round(s, 0.05, 0.13, C.silver, { sides: 6 }));
        }),
      );
    }
    s.at(0, 0.1, 0.46, () => s.cyl(0.07, 0.16, C.red, { sides: 7, top: 0.09 }));
    // the boot
    profile(
      s,
      [
        [-0.42, 0.3],
        [0.46, 0.3],
        [0.5, 0.42],
        [0.4, 0.56],
        [0.14, 0.64],
        [0.04, 0.76],
        [0.04, 1.02],
        [-0.42, 1.02],
        [-0.44, 0.7],
      ],
      0.3,
      C.white,
      0,
      C.white,
    );
    s.block(0.34, 0.09, 0.5, tint, { y: 0.98, z: -0.19, top: tone(tint, 1.2) });
    s.block(0.33, 0.07, 0.94, tint, { y: 0.3, z: 0.02 });
    // a lightning bolt on both sides, and the laces
    s.mirror(() =>
      s.put({ x: 0.158, y: 0.42, z: -0.2, turn: Math.PI / 2 }, () =>
        s.extrude(
          [
            [-0.05, 0],
            [0.14, 0.26],
            [0.03, 0.26],
            [0.1, 0.48],
            [-0.12, 0.48],
            [-0.16, 0.2],
            [-0.05, 0.2],
          ],
          0.02,
          tint,
        ),
      ),
    );
    for (const [y, z, t] of [
      [0.59, 0.33, 0.35],
      [0.63, 0.2, 0.35],
      [0.75, 0.05, 1.5],
      [0.87, 0.04, 1.57],
    ])
      s.put({ y, z, tilt: t }, () => s.block(0.22, 0.03, 0.06, C.cyan));
  },
});

export const magicCube = model('magic-cube', {
  tags: ['cube', 'puzzle', 'toy', 'colours', '80s', 'giant', 'cover'],
  solid: { w: 1, d: 1, h: 1 },
  build(s, { rnd }) {
    const colors = [C.pink, C.cyan, C.yellow, C.green, C.violet, C.white];
    const u = 1 / 3;
    // three layers; the top one is just being turned
    for (let k = 0; k < 3; k++)
      s.put({ y: k * u, turn: k === 2 ? 0.42 : 0 }, () => {
        s.block(1, u - 0.008, 1, C.ink);
        s.ring(4, 0.5, (side) => {
          for (let i = 0; i < 3; i++) {
            const c = colors[rnd() < 0.45 ? side : Math.floor(rnd() * 6)];
            s.block(u - 0.06, u - 0.07, 0.016, c, { x: (i - 1) * (u - 0.004), y: 0.03, z: 0.006 });
          }
        });
        if (k < 2) return;
        for (let i = 0; i < 9; i++)
          s.block(u - 0.06, 0.016, u - 0.06, colors[rnd() < 0.5 ? 2 : Math.floor(rnd() * 6)], {
            x: ((i % 3) - 1) * (u - 0.004),
            y: u - 0.01,
            z: (Math.floor(i / 3) - 1) * (u - 0.004),
          });
      });
  },
});

export const brickPhone = model('brick-phone', {
  tags: ['phone', 'mobile', '90s', 'electronics', 'giant'],
  solid: { w: 0.5, d: 0.3, h: 1.2 },
  tint: C.slate,
  build(s, { tint }) {
    s.put({ y: 0.02, tilt: -0.08 }, () => {
      s.block(0.52, 1.1, 0.28, tint, { top: tone(tint, 1.3), bevel: 0.04 });
      s.at(-0.15, 1.08, -0.04, () => {
        s.cyl(0.055, 0.12, C.ink, { sides: 7 });
        s.cyl(0.035, 0.42, C.ink, { sides: 6, cap: C.slate });
      });
      s.at(0, 0, 0.14, () => {
        s.block(0.42, 0.32, 0.03, C.ink, { y: 0.65, z: 0.004 });
        s.glow(() => {
          s.panel(0.36, 0.25, 0x9be86a, { y: 0.685, z: 0.022 });
          s.at(0.03, 0.79, 0.028, () => s.label('HI!', 0.022, 0x1f4a2a));
          for (let i = 0; i < 4; i++)
            s.panel(0.04, 0.025 + i * 0.018, 0x1f4a2a, { x: -0.1 + i * 0.06, y: 0.7, z: 0.028 });
        });
        s.block(0.18, 0.03, 0.02, C.ink, { y: 1.0, z: 0.002 });
        for (const [x, c] of [
          [-0.13, C.green],
          [0.13, C.red],
        ] as const)
          s.block(0.14, 0.075, 0.05, c, { x, y: 0.545, z: 0.012 });
        for (let i = 0; i < 12; i++)
          s.block(0.1, 0.075, 0.05, C.silver, {
            x: ((i % 3) - 1) * 0.14,
            y: 0.07 + Math.floor(i / 3) * 0.112,
            z: 0.012,
            top: C.white,
          });
      });
      s.block(0.44, 0.7, 0.05, tone(tint, 0.8), { y: 0.1, z: -0.15 });
    });
  },
});

export const instantCamera = model('instant-camera', {
  tags: ['camera', 'photo', 'picture', '80s', 'giant'],
  solid: { w: 1, d: 0.8, h: 0.9 },
  tint: C.cyan,
  build(s, { tint }) {
    // a wide foot with the slot, the head above it
    profile(
      s,
      [
        [-0.4, 0],
        [0.4, 0],
        [0.4, 0.3],
        [0.16, 0.42],
        [0.16, 0.84],
        [-0.3, 0.84],
        [-0.4, 0.4],
      ],
      0.96,
      C.white,
      0,
      C.white,
    );
    s.block(1.0, 0.09, 0.84, C.dark);
    s.block(0.98, 0.09, 0.3, tint, { y: 0.835, z: -0.06, top: tone(tint, 1.15) });
    s.at(0, 0, 0.16, () => {
      s.at(0, 0.6, 0.03, () => {
        round(s, 0.23, 0.09, C.dark, { sides: 12 });
        s.at(0, 0, 0.06, () => round(s, 0.17, 0.08, tint, { sides: 12 }));
        s.disc(0.13, C.navy, { z: 0.104, sides: 10 });
        s.glow(() => s.disc(0.035, C.white, { x: -0.04, y: 0.05, z: 0.11, sides: 6 }));
      });
      s.at(0.36, 0.7, 0, () => {
        s.block(0.2, 0.14, 0.04, C.ink, { y: -0.05, z: 0.016 });
        s.glow(() => s.panel(0.15, 0.09, 0xfff0c0, { y: -0.025, z: 0.04 }));
      });
      s.at(-0.36, 0.7, 0.02, () => round(s, 0.06, 0.05, C.ink, { sides: 8 }));
      s.at(-0.36, 0.52, 0.02, () => round(s, 0.06, 0.07, C.pink, { sides: 8 }));
    });
    // the picture that comes out: its face up
    s.block(0.66, 0.06, 0.03, C.ink, { y: 0.14, z: 0.4 });
    s.put({ y: 0.17, z: 0.88, tilt: -Math.PI / 2 + 0.12 }, () => {
      s.block(0.56, 0.5, 0.02, C.white);
      s.at(0, 0.11, 0.016, () => picture(s, SCREENS.racer, 0.46, 0.34));
    });
  },
});

export const robotToy = model('robot-toy', {
  tags: ['robot', 'toy', 'wind-up', 'figure', '80s', 'giant'],
  solid: { w: 0.7, d: 0.5, h: 1.35 },
  tint: C.teal,
  build(s, { tint }) {
    s.mirror(() => {
      s.block(0.24, 0.13, 0.4, tint, { x: 0.16, z: 0.04, top: tone(tint, 1.2) });
      s.block(0.15, 0.22, 0.18, C.steel, { x: 0.16, y: 0.12 });
    });
    s.block(0.66, 0.5, 0.42, C.silver, { y: 0.32, top: C.white, bevel: 0.03 });
    s.block(0.7, 0.08, 0.46, tint, { y: 0.31 });
    s.at(0, 0.44, 0.212, () => {
      s.block(0.44, 0.29, 0.02, C.dark, { z: 0.004 });
      s.glow(() => {
        s.panel(0.16, 0.05, C.cyan, { x: -0.1, y: 0.19, z: 0.02 });
        for (let i = 0; i < 3; i++)
          s.panel(0.07, 0.07, [C.red, C.yellow, C.green][i], {
            x: -0.13 + i * 0.13,
            y: 0.05,
            z: 0.02,
          });
      });
      s.disc(0.055, C.white, { x: 0.12, y: 0.21, z: 0.02, sides: 7 });
    });
    s.at(0, 0.8, 0, () => s.cyl(0.1, 0.09, C.steel, { sides: 6 }));
    s.at(0, 0.87, 0, () => {
      s.block(0.5, 0.34, 0.36, C.silver, { top: C.white, bevel: 0.03 });
      s.at(0, 0.05, 0.182, () => {
        s.block(0.4, 0.24, 0.02, C.dark, { z: 0.002 });
        s.glow(() => {
          for (const x of [-0.1, 0.1]) s.panel(0.1, 0.09, C.yellow, { x, y: 0.12, z: 0.018 });
          for (const x of [-0.12, -0.04, 0.04, 0.12])
            s.panel(0.05, 0.045, C.pink, { x, y: 0.03, z: 0.018 });
        });
      });
      s.mirror(() => s.at(0.24, 0.17, 0, () => s.cyl(0.07, 0.07, tint, { axis: 'x', sides: 7 })));
      s.cyl(0.025, 0.5, C.steel, { sides: 5 });
      s.glow(() => s.at(0, 0.52, 0, () => s.ball(0.06, C.red, { sides: 6, rings: 4 })));
    });
  },
  parts: [
    ...[-1, 1].map((m): ModelPart => ({
      at: [m * 0.37, 0.72, 0],
      motion: { kind: 'sway', axis: 'x', angle: 0.5, period: 1.4, phase: m > 0 ? 0.5 : 0 },
      build(s, { tint }) {
        s.at(-0.06, 0, 0, () => s.cyl(0.08, 0.12, tint, { axis: 'x', sides: 7 }));
        s.beam([0.02 * m, 0, 0], [0.06 * m, -0.28, 0.06], 0.09, C.steel);
        s.at(0.06 * m, -0.38, 0.07, () => {
          s.block(0.14, 0.07, 0.13, tint, { y: 0.05 });
          for (const x of [-0.05, 0.05]) s.block(0.04, 0.11, 0.09, tint, { x, y: -0.05 });
        });
      },
    })),
    {
      // the key in its back
      at: [0, 0.6, -0.36],
      motion: { kind: 'spin', axis: 'z', speed: 1.8 },
      build(s) {
        s.cyl(0.03, 0.18, C.gold, { axis: 'z', sides: 5 });
        s.mirror(() => s.at(0.09, 0, 0, () => round(s, 0.1, 0.05, C.yellow, { sides: 7 })));
      },
    },
  ],
});

export const retroSkateboard = model('retro-skateboard', {
  tags: ['skateboard', 'sport', 'vehicle', '90s', 'street'],
  solid: { w: 0.4, d: 1.5, h: 0.25 },
  tint: C.yellow,
  build(s, { tint }) {
    // the deck along z, both ends bent up
    const deck: V2[] = [
      [-0.78, 0.33],
      [-0.52, 0.2],
      [0.52, 0.2],
      [0.78, 0.33],
      [0.78, 0.37],
      [0.51, 0.25],
      [-0.51, 0.25],
      [-0.78, 0.37],
    ];
    profile(s, deck, 0.4, C.violet, 0, C.pink);
    // the grip on top, a stripe and a star of the tint
    s.block(0.36, 0.012, 1.0, C.dark, { y: 0.25 });
    s.block(0.08, 0.012, 0.98, tint, { y: 0.258 });
    s.put({ y: 0.272, z: 0.16, tilt: -Math.PI / 2 }, () =>
      relief(s, STAR, 0.036, 0.012, { '#': tint }),
    );
    for (const z of [-0.42, 0.42]) {
      s.block(0.28, 0.06, 0.07, C.silver, { y: 0.07, z });
      s.block(0.12, 0.09, 0.16, C.steel, { y: 0.115, z });
      s.mirror(() =>
        s.put({ x: 0.17, y: 0.1, z, turn: Math.PI / 2 }, () => {
          round(s, 0.1, 0.1, C.white, { sides: 9, side: C.silver });
          s.at(0, 0, 0.01, () => round(s, 0.04, 0.1, tint, { sides: 6 }));
        }),
      );
    }
  },
});

// ---- the 8-bit world: a block is 1 m ------------------------------------------------------------

/** A cube with pixel art on its four sides and on top. */
function cubeArt(
  s: Sculpt,
  side: string[],
  top: string[],
  colors: Record<string, Color> = K,
  size = 1,
) {
  const h = size / 2;
  s.ring(4, h, () => picture(s, side, size, size, colors));
  s.put({ y: size, z: h, tilt: -Math.PI / 2 }, () => picture(s, top, size, size, colors));
  s.put({ y: 0, z: -h, tilt: Math.PI / 2 }, () => s.panel(size, size, C.ink));
}

// 6 × 6: whole pixels at the sprites' 24 px per metre, also where the field view halves heights
const BRICKS = ['mmmkmm', 'rrrkrr', 'kkkkkk', 'kmmmmm', 'krrrrr', 'kkkkkk'];
const CRACKED = ['mmkkmm', 'rkkrkr', 'kkkkkk', 'kmmkmk', 'krkrrr', 'kkkkkk'];
const PLATE = ['mmmmmr', 'mwrrwk', 'mrrrrk', 'mrrrrk', 'mwrrwk', 'rkkkkk'];

export const pixelBrick = model('pixel-brick', {
  tags: ['8-bit', 'pixel', 'block', 'wall', 'platform', 'cover', 'brick'],
  solid: { w: 1, d: 1, h: 1 },
  variants: 4,
  build(s, { variant }) {
    const [r, m, k] = [
      [C.brick, C.coral, C.dark],
      [C.lilac, C.silver, C.purple],
      [0x7a4a9a, 0xa678c8, 0x46286a],
      [C.slate, C.steel, C.dark],
    ][variant];
    const art = [BRICKS, BRICKS, CRACKED, PLATE][variant];
    cubeArt(s, art, art, { r, m, k, w: C.yellow });
  },
});

export const pixelGround = model('pixel-ground', {
  tags: ['8-bit', 'pixel', 'block', 'ground', 'grass', 'platform', 'sand', 'snow', 'tile'],
  solid: { w: 1, d: 1, h: 1 },
  variants: 5,
  build(s, { variant }) {
    // l, m: what grows on top · e, r, k: cobbles of earth, their shadow, the joints
    const [l, m, e, r, k] = [
      [C.green, C.leaf, 0xb8688a, 0x8f4a72, 0x5c2f5e],
      [C.sand, C.straw, 0xd88a5a, 0xb0603c, 0x7a3a3a],
      [C.snow, C.ice, C.lilac, 0x5f5298, C.purple],
      [C.pink, 0xb82a72, C.cyan, C.blue, C.navy],
      [0xb8688a, 0x8f4a72, 0xb8688a, 0x8f4a72, 0x5c2f5e],
    ][variant];
    const cobbles = ['eekeek', 'rrkrrk', 'kkkkkk', 'keekee', 'krrkrr', 'kkkkkk'];
    // variant 4 is the earth below the first layer
    const side =
      variant === 4 ? cobbles : ['llllll', 'llmllm', 'mmkmmk', 'keekee', 'krrkrr', 'kkkkkk'];
    const top =
      variant === 4 ? cobbles : ['llllll', 'lmllll', 'llllml', 'llllll', 'llmlll', 'llllll'];
    cubeArt(s, side, top, { l, m, r, k, e });
  },
});

const GLYPHS: string[][] = [
  // a star, a question, a heart, asleep
  ['...y...', '...y...', 'yyyyyyy', '.yyyyy.', '..yyy..', '.yy.yy.', '.y...y.'],
  ['.yyyy.', 'yy..yy', '...yy.', '..yy..', '......', '..yy..'],
  ['yy..yy', 'yyyyyy', 'yyyyyy', '.yyyy.', '..yy..', '......'],
  ['......', '......', '.y..y.', '......', '..yy..', '......'],
];

export const pixelBonus = model('pixel-bonus', {
  tags: ['8-bit', 'pixel', 'block', 'bonus', 'question', 'surprise', 'pickup', 'glow'],
  solid: { w: 1, d: 1, h: 1 },
  tint: C.pink,
  variants: 4,
  // only the shadowy core stands still, the block dances around it
  build: (s) => s.block(0.5, 0.5, 0.5, C.ink, { y: 0.25 }),
  parts: [
    {
      at: [0, 0.06, 0],
      motion: { kind: 'bob', height: 0.05, period: 1.6 },
      build(s, { tint, variant }) {
        const used = variant === 3;
        const [c, frame] = used ? [C.coal, C.slate] : [C.purple, tint];
        s.block(0.96, 0.96, 0.96, c, { y: 0.02 });
        // the frame along the edges, lights in the corners
        for (const y of [0, 0.87]) {
          s.ring(4, 0.435, () => s.block(0.74, 0.13, 0.13, frame, { y, top: tone(frame, 1.15) }));
        }
        s.ring(
          4,
          0.435 * Math.SQRT2,
          () =>
            s.turn(Math.PI / 4, () => {
              s.block(0.13, 0.74, 0.13, tone(frame, 0.94), { y: 0.13 });
              const lamp = () => {
                for (const y of [-0.015, 0.855])
                  s.block(0.16, 0.16, 0.16, used ? C.steel : C.cyan, { y });
              };
              if (used) lamp();
              else s.glow(lamp);
            }),
          Math.PI / 4,
        );
        const glyph = () => {
          s.ring(4, 0.488, () =>
            s.at(0, 0.23, 0, () =>
              picture(s, GLYPHS[variant], 0.54, 0.54, { y: used ? C.steel : C.yellow }),
            ),
          );
          s.put({ y: 0.988, z: 0.27, tilt: -Math.PI / 2 }, () =>
            picture(s, GLYPHS[variant], 0.54, 0.54, { y: used ? C.steel : C.yellow }),
          );
        };
        if (used) glyph();
        else s.glow(glyph);
      },
    },
  ],
});

export const pixelPipe = model('pixel-pipe', {
  tags: ['8-bit', 'pixel', 'pipe', 'warp', 'portal', 'tunnel', 'cover', 'glow'],
  solid: { w: 1.6, d: 1.6, h: 1.4 },
  tint: C.cyan,
  variants: 3,
  build(s, { tint, variant }) {
    // a square shaft, a wide rim with warning stripes, light from below
    const h = [1.4, 2.4, 0.7][variant];
    const rim = 0.42;
    s.block(1.3, h - rim, 1.3, C.purple, { top: C.dark });
    s.ring(4, 0.651, () => {
      s.block(0.16, h - rim, 0.03, tint, { x: -0.36, z: 0.01 });
      s.block(0.08, h - rim, 0.03, tone(tint, 0.7), { x: -0.16, z: 0.01 });
    });
    s.at(0, h - rim, 0, () => {
      s.ring(4, 0.69, (i) => {
        s.block(i % 2 ? 1.16 : 1.6, rim, 0.22, C.dark, { top: C.lilac });
        s.at(0, 0.08, 0.116, () =>
          s.pixels(['yy.yy.yy.yy.yy', '.yy.yy.yy.yy.y'], 0.112, { y: C.yellow }),
        );
      });
      s.glow(() => {
        s.put({ y: 0.12, z: 0.58, tilt: -Math.PI / 2 }, () =>
          picture(
            s,
            [
              'cccccccc',
              'cwwwwwwc',
              'cwccccwc',
              'cwcwwcwc',
              'cwcwwcwc',
              'cwccccwc',
              'cwwwwwwc',
              'cccccccc',
            ],
            1.16,
            1.16,
            {
              c: tint,
              w: mixColor(tint, C.white, 0.6),
            },
          ),
        );
      });
    });
  },
  parts: [
    {
      // sparks rise from it
      at: [0, 0.4, 0],
      motion: { kind: 'bob', height: 0.12, period: 2.2 },
      build(s, { tint, variant }) {
        const h = [1.4, 2.4, 0.7][variant];
        s.glow(() => {
          for (const [x, y, z, k] of [
            [-0.3, 0, 0.2, 0.1],
            [0.25, 0.25, -0.1, 0.13],
            [0.05, 0.05, 0.3, 0.08],
            [-0.12, 0.45, -0.2, 0.08],
          ])
            s.block(k, k, k, tint, { x, y: h - 0.25 + y, z });
        });
      },
    },
  ],
});

/** a stepped spike of cubes, pointing up, 0.6 m high */
const spike = (s: Sculpt, k: number) => {
  for (const [i, c] of [C.stone, C.steel, C.silver, C.white].entries())
    s.block((0.44 - i * 0.12) * k, 0.15 * k, (0.44 - i * 0.12) * k, c, {
      y: i * 0.15 * k,
      top: tone(c, 1.1),
    });
};

export const pixelSpikes = model('pixel-spikes', {
  tags: ['8-bit', 'pixel', 'spikes', 'trap', 'hazard', 'danger', 'block'],
  solid: { w: 1, d: 1, h: 0.6 },
  variants: 2,
  build(s, { variant }) {
    if (variant === 0) {
      s.block(1, 0.16, 1, C.purple, { top: C.dark });
      for (const x of [-0.25, 0.25])
        for (const z of [-0.25, 0.25]) s.at(x, 0.16, z, () => spike(s, 1));
      return;
    }
    // a mean cube: a big spike on every side, red lights in its corners
    s.at(0, 0.4, 0, () => {
      s.block(0.9, 0.9, 0.9, C.dark, { top: C.purple });
      const big = () => s.scaled([1.5, 0.85, 1.5], () => spike(s, 1));
      s.at(0, 0.9, 0, big);
      s.ring(4, 0.45, () => {
        s.put({ y: 0.45, tilt: Math.PI / 2 }, big);
        s.glow(() => {
          for (const x of [-0.36, 0.36])
            for (const y of [0.04, 0.76]) s.panel(0.1, 0.1, C.red, { x, y, z: 0.012 });
        });
      });
    });
    s.block(0.6, 0.4, 0.6, C.purple);
  },
});

export const pixelCoin = model('pixel-coin', {
  tags: ['8-bit', 'pixel', 'coin', 'money', 'pickup', 'points', 'gold'],
  free: true,
  tint: C.yellow,
  build() {},
  parts: [
    {
      motion: [
        { kind: 'spin', speed: 2.6 },
        { kind: 'bob', height: 0.06, period: 1.8 },
      ],
      build(s, { tint }) {
        relief(
          s,
          [
            '...aaaa...',
            '.aayyyyaa.',
            '.ayyyyyya.',
            'ayyyyyyyya',
            'ayyyyyyyya',
            'ayyyyyyyya',
            'ayyyyyyyya',
            '.ayyyyyya.',
            '.aayyyyaa.',
            '...aaaa...',
          ],
          0.09,
          0.14,
          { a: tone(tint, 0.78), y: tint },
        );
        // a bolt, a little raised on both faces
        s.at(0, 0.18, 0, () =>
          relief(s, ['..ww', '.ww.', 'wwww', '..ww', '.ww.', 'ww..'], 0.09, 0.2, {
            w: mixColor(tint, C.white, 0.75),
          }),
        );
      },
    },
  ],
});

/** a big pixel thing that stands on the ground, plump like a cushion */
const icon = (
  id: string,
  tags: string[],
  rows: string[],
  {
    px = 0.12,
    max = 3,
    tint,
    colors,
    back,
  }: {
    px?: number;
    max?: number;
    tint?: number;
    colors?: (tint: Color) => Record<string, Color>;
    back?: Record<string, string>;
  } = {},
): Model => {
  const w = Math.max(...rows.map((r) => r.length)) * px;
  return model(id, {
    tags: ['8-bit', 'pixel', 'giant', ...tags],
    solid: { w: w * 0.8, d: px * (2 * max - 1), h: rows.length * px },
    tint,
    build: (s, c) => puff(s, rows, px, max, { ...K, ...colors?.(c.tint) }, back),
  });
};

/** the letters p (the colour), i (its shade) and m (its light) in the tint */
const tinted = (t: Color) => ({ p: t, i: tone(t, 0.72), m: mixColor(t, C.white, 0.6) });

export const pixelHeart = icon(
  'pixel-heart',
  ['heart', 'life', 'health', 'love', 'pickup'],
  [
    '..ppp...ppp..',
    '.ppppp.ppppp.',
    'ppmmpppppppii',
    'ppmppppppppii',
    'ppppppppppiii',
    '.pppppppppii.',
    '..pppppppii..',
    '...pppppii...',
    '....pppii....',
    '.....pii.....',
    '......i......',
  ],
  { px: 0.1, tint: C.pink, colors: tinted },
);

export const pixelStar = icon(
  'pixel-star',
  ['star', 'power', 'points', 'pickup'],
  [
    '......p......',
    '.....ppp.....',
    '.....ppp.....',
    '....pmppi....',
    'ppppmmpppiiii',
    '.pppmppppiii.',
    '..pppppppii..',
    '...pppppii...',
    '...pppppii...',
    '..ppppppiii..',
    '..pppp.piii..',
    '.ppp.....iii.',
    '.pp.......ii.',
  ],
  { px: 0.1, tint: C.yellow, colors: (t) => ({ ...tinted(t), i: tone(t, 0.82) }) },
);

export const pixelSkull = icon(
  'pixel-skull',
  ['skull', 'danger', 'game-over', 'halloween', 'boss'],
  [
    '...wwwwwww...',
    '..wwwwwwwwl..',
    '.wwwwwwwwwll.',
    '.wwwwwwwwwll.',
    '.wkkkwwwkkkl.',
    '.wkpkwwwkpkl.',
    '.wkkkwkwkkkl.',
    '.wwwwkkkwwll.',
    '..wwwwwwwll..',
    '...wwwwwwl...',
    '...wkwkwkl...',
    '...wkwkwkl...',
  ],
  { px: 0.11, max: 4, back: { k: 'w', p: 'w' }, colors: () => ({ l: C.silver }) },
);

export const pixelSword = icon(
  'pixel-sword',
  ['sword', 'weapon', 'knight', 'fantasy', 'pickup'],
  [
    '....w....',
    '...wws...',
    '...wcs...',
    '...wcs...',
    '...wcs...',
    '...wcs...',
    '...wcs...',
    '...wcs...',
    '...wcs...',
    '...wcs...',
    'y..wcs..a',
    'yyyyyyyaa',
    '.yyypyaa.',
    '...vvu...',
    '...uvv...',
    '...vvu...',
    '..yypaa..',
    '...yaa...',
  ],
  { px: 0.1, max: 2 },
);

export const pixelPotion = icon(
  'pixel-potion',
  ['potion', 'bottle', 'magic', 'health', 'fantasy', 'pickup'],
  [
    '....ooo....',
    '....ooa....',
    '...wwwws...',
    '....wcs....',
    '....wcs....',
    '...wccss...',
    '..wccccss..',
    '.wmmmmmmms.',
    '.wpmpppppi.',
    '.wmpppmppi.',
    '.wppppppii.',
    '.wpppmpiii.',
    '..wppppii..',
    '...ssiii...',
  ],
  { px: 0.1, max: 4, tint: C.pink, colors: (t) => ({ ...tinted(t), a: C.rust }) },
);

export const pixelKey = icon(
  'pixel-key',
  ['key', 'door', 'secret', 'treasure', 'pickup'],
  [
    '..ppppp..',
    '.ppmmppi.',
    'ppp...pii',
    'pp.....ii',
    'pp.....ii',
    'ppp...pii',
    '.ppppiii.',
    '..ppiii..',
    '...ppi...',
    '...ppi...',
    '...ppi...',
    '...ppiii.',
    '...ppiii.',
    '...ppi...',
    '...ppiiii',
    '...ppiiii',
  ],
  { px: 0.1, max: 2, tint: C.yellow, colors: tinted },
);

/**
 * Something grown out of cubes: `solid(x, y, z)` with its colours from light (top) to dark, and a
 * few cubes one shade off.
 */
function clump(
  s: Sculpt,
  size: V3,
  px: number,
  rnd: () => number,
  shades: (y: number) => Color[],
  solid: (x: number, y: number, z: number) => boolean,
  other: (x: number, y: number, z: number) => Color | undefined = () => undefined,
) {
  const [nx, ny, nz] = size;
  const speck = Array.from({ length: nx * ny * nz }, () => rnd() < 0.09);
  voxels(s, size, px, (x, y, z) => {
    if (!solid(x, y, z)) return other(x, y, z);
    // how many cubes lie above: the light only reaches the first ones
    let up = 0;
    while (up < 3 && y + up + 1 < ny && solid(x, y + up + 1, z)) up++;
    const list = shades(y);
    const i = Math.min(
      list.length - 1,
      (up > 0 ? 1 : 0) + (up > 2 ? 1 : 0) + (speck[(y * nz + z) * nx + x] ? 1 : 0),
    );
    return list[i];
  });
}

/** inside an egg around the middle of nx × nz, from y0 to y1? */
const egg =
  (nx: number, nz: number, y0: number, y1: number, k = 1.05) =>
  (x: number, y: number, z: number) =>
    y >= y0 &&
    y < y1 &&
    ((x + 0.5 - nx / 2) / (nx / 2)) ** 2 +
      ((z + 0.5 - nz / 2) / (nz / 2)) ** 2 +
      ((y + 0.5 - (y0 + y1) / 2) / ((y1 - y0) / 2)) ** 2 <
      k;

/** the storeys of the fir, from below: the higher, the lighter */
const FIR: Color[][] = [
  [0x239a82, 0x1c7a70, 0x175a5c],
  [0x2fbfa4, 0x1f8a7a, 0x1a6a66],
  [C.teal, 0x27a58c, 0x1c7a70],
];

export const pixelTree = model('pixel-tree', {
  tags: ['8-bit', 'pixel', 'tree', 'plant', 'forest', 'cover', 'nature'],
  solid: { r: 0.4, h: 2.8 },
  variants: 4,
  build(s, { rnd, variant }) {
    const px = 0.25;
    const bark = (x: number, y: number, z: number) =>
      x > 2 && x < 5 && z > 2 && z < 5 ? (y % 3 === 1 && x === 3 ? C.woodDark : C.wood) : undefined;
    if (variant === 1) {
      // a fir: three storeys, each getting narrower
      clump(
        s,
        [8, 14, 8],
        px,
        rnd,
        (y) => FIR[y < 6 ? 0 : y < 10 ? 1 : 2],
        (x, y, z) => {
          const r = [0, 0, 4, 4, 3, 2, 3, 3, 2, 2, 2, 1, 1, 1][y];
          return r > 0 && Math.max(Math.abs(x - 3.5), Math.abs(z - 3.5)) < r;
        },
        (x, y, z) => (y < 2 ? bark(x, y, z) : undefined),
      );
      return;
    }
    const shades = [
      [C.green, C.leaf, 0x2c7a34],
      [],
      [0xff9ac8, C.pink, 0xb82a72],
      [C.yellow, C.orange, C.rust],
    ][variant];
    clump(
      s,
      [8, 11, 8],
      px,
      rnd,
      () => shades,
      egg(8, 8, 4, 11, 1.12),
      (x, y, z) => (y < 5 ? bark(x, y, z) : undefined),
    );
  },
});

export const pixelBush = model('pixel-bush', {
  tags: ['8-bit', 'pixel', 'bush', 'plant', 'nature', 'hide'],
  solid: { w: 1.8, d: 1, h: 1 },
  variants: 2,
  build(s, { rnd, variant }) {
    const a = egg(6, 5, -4, 4);
    const b = egg(6, 5, -3, 3);
    clump(
      s,
      [10, 4, 5],
      0.22,
      rnd,
      () => (variant ? [0xff9ac8, C.pink, 0xb82a72] : [C.green, C.leaf, 0x2c7a34]),
      (x, y, z) => a(x, y, z) || b(x - 4, y, z),
    );
    // berries
    for (const [x, y, z] of [
      [-0.55, 0.3, 0.55],
      [-0.1, 0.52, 0.55],
      [0.55, 0.28, 0.55],
    ])
      s.block(0.12, 0.12, 0.08, variant ? C.yellow : C.red, { x, y, z });
  },
});

export const pixelCloud = model('pixel-cloud', {
  tags: ['8-bit', 'pixel', 'cloud', 'sky', 'platform'],
  free: true,
  variants: 2,
  build(s, { variant }) {
    const [a, b, c] = [egg(8, 6, -4, 4), egg(8, 6, -5, 6), egg(7, 6, -3, 3)];
    clump(
      s,
      [15, 6, 6],
      0.25,
      () => 1,
      // a shady underside
      (y) => [variant ? (y ? 0xffc0dc : 0xd890d0) : y ? C.white : C.ice],
      (x, y, z) => a(x, y, z) || b(x - 4, y, z) || c(x - 8, y, z),
    );
  },
});

export const pixelFlower = model('pixel-flower', {
  tags: ['8-bit', 'pixel', 'flower', 'plant', 'nature', 'meadow'],
  tint: C.pink,
  build(s) {
    s.block(0.1, 0.5, 0.1, C.leaf);
    s.mirror((m) => {
      s.block(0.2, 0.1, 0.1, C.green, { x: 0.15, y: m > 0 ? 0.1 : 0.2 });
      s.block(0.1, 0.1, 0.1, C.green, { x: 0.25, y: m > 0 ? 0.2 : 0.3 });
    });
  },
  parts: [
    {
      at: [0, 0.4, 0],
      motion: { kind: 'sway', angle: 0.12, period: 2.6 },
      build: (s, { tint }) => {
        s.block(0.12, 0.15, 0.12, C.leaf);
        s.at(0, 0.1, 0.02, () =>
          puff(
            s,
            ['.pp.pp.', 'ppppppp', 'ppyyypp', '.pyyyp.', 'ppyyypp', 'ppppppp', '.pp.pp.'],
            0.1,
            2,
            {
              ...K,
              ...tinted(tint),
            },
          ),
        );
      },
    },
  ],
});

/** colours of voxels are compared by identity: the same shade must be the same object */
const shades = new Map<number, Color>();
const rim = (c: number): Color => {
  let q = shades.get(c);
  if (!q) shades.set(c, (q = tone(c, 0.93)));
  return q;
};

export const pixelHill = model('pixel-hill', {
  tags: ['8-bit', 'pixel', 'hill', 'mountain', 'landscape', 'background', 'landmark'],
  solid: { w: 6, d: 4, h: 3 },
  variants: 3,
  build(s, { variant }) {
    // terraces: each step a light lawn on a striped slope
    const [top, a, b] = [
      [C.green, C.leaf, 0x2c7a34],
      [C.snow, C.lilac, 0x6a5aa8],
      [0xff9ac8, C.violet, 0x5a3ac0],
    ][variant];
    const size: V3 = [28, 12, 20];
    // two heights of cubes to a terrace: the lower one is the slope
    const inside = (x: number, y: number, z: number) => {
      const [dx, dz] = [(Math.floor(x / 2) + 0.5) / 7 - 1, (Math.floor(z / 2) + 0.5) / 5 - 1];
      return dx * dx + dz * dz < (1 - (Math.floor(y / 2) / 6) ** 1.5) * 0.98;
    };
    voxels(s, size, 0.25, (x, y, z) => {
      if (!inside(x, y, z)) return undefined;
      if (y % 2) return y % 4 === 1 ? rim(top) : top;
      return (x + z) % 5 === 0 ? b : a;
    });
  },
});

export const pixelCastle = model('pixel-castle', {
  tags: ['8-bit', 'pixel', 'castle', 'fortress', 'goal', 'tower', 'landmark', 'cover'],
  solid: { w: 6.5, d: 4.5, h: 6 },
  tint: C.pink,
  build(s, { tint }) {
    const [stone, light, dark] = [C.lilac, C.steel, 0x5f5298];
    /** battlements along the four edges */
    const teeth = (w: number, d: number, y: number) => {
      s.block(w + 0.24, 0.25, d + 0.24, light, { y });
      s.ring(4, 0, (i) => {
        const [len, off] = i % 2 ? [d, w / 2] : [w, d / 2];
        const n = Math.max(2, Math.round((len + 0.24) / 0.7));
        // the corners belong to the front and the back
        for (let k = i % 2; k < n - (i % 2); k++)
          s.block(0.3, 0.26, 0.25, light, {
            x: (k / (n - 1) - 0.5) * (len - 0.06),
            y: y + 0.25,
            z: off - 0.005,
          });
      });
    };
    const window = (x: number, y: number, z: number) =>
      s.at(x, y, z, () => {
        s.panel(0.5, 0.75, C.dark, { y: -0.06, z: 0.01 });
        s.glow(() => s.pixels(['.y.', 'yyy', 'yyy', 'yoy'], 0.125, K, { z: 0.02 }));
      });
    const bricks = (w: number, h: number, z: number, seed: number) => {
      for (let i = 0; i < 6; i++)
        s.block(0.5, 0.2, 0.02, i % 2 ? dark : light, {
          x: (((i * 37 + seed * 13) % 10) / 9 - 0.5) * (w - 0.6),
          y: 0.35 + ((i * 53 + seed * 29) % 10) * (h / 11),
          z,
        });
    };
    // the keep
    s.at(0, 0, -0.5, () => {
      s.block(3, 3.9, 2.4, stone);
      bricks(3, 3.6, 1.204, 1);
      teeth(3, 2.4, 3.9);
      window(-0.75, 2.75, 1.2);
      window(0.75, 2.75, 1.2);
    });
    // the gate
    s.at(0, 0, 0.9, () => {
      s.block(2, 2, 1.4, light);
      teeth(2, 1.4, 2);
      s.at(0, 0, 0.71, () => {
        relief(s, ['..ddd..', '.ddddd.', 'dd...dd', 'dd...dd', 'dd...dd', 'dd...dd'], 0.24, 0.12, {
          d: dark,
        });
        s.glow(() => s.at(0, 0, 0.004, () => s.panel(0.72, 0.96, 0x7a2f1a)));
        // the portcullis
        for (const x of [-0.24, 0, 0.24]) s.block(0.07, 0.96, 0.05, C.ink, { x, z: 0.035 });
        for (const y of [0.3, 0.65]) s.block(0.72, 0.07, 0.07, C.ink, { y, z: 0.035 });
      });
    });
    // walls and towers
    s.mirror((m) => {
      s.block(1.6, 1.9, 1.2, stone, { x: 2.1, z: 0.3 });
      for (let i = 0; i < 2; i++)
        s.block(0.35, 0.28, 1.24, light, { x: 1.65 + i * 0.6, y: 1.9, z: 0.3 });
      s.at(2.6, 0, 0.85, () => {
        s.block(1.5, 3, 1.5, stone);
        bricks(1.5, 2.8, 0.754, m > 0 ? 4 : 7);
        window(0, 1.9, 0.75);
        s.block(1.75, 0.25, 1.75, light, { y: 3 });
        roof(s, 1.75, 3.25, tint);
      });
      s.at(2.3, 0, -1.4, () => {
        s.block(1.3, 3.6, 1.3, dark);
        s.block(1.5, 0.25, 1.5, stone, { y: 3.6 });
        roof(s, 1.5, 3.85, tone(tint, 0.85));
      });
    });
  },
  parts: [
    {
      at: [0, 4.4, -0.5],
      motion: { kind: 'sway', axis: 'y', angle: 0.18, period: 2 },
      build(s, { tint }) {
        s.cyl(0.05, 1.5, C.silver, { sides: 5 });
        s.at(0.45, 0.9, 0, () =>
          relief(s, ['ppppp.', 'ppwppp', 'ppppp.'], 0.15, 0.06, { p: tint, w: C.white }),
        );
      },
    },
  ],
});

/** a stepped roof, `w` wide at its foot */
function roof(s: Sculpt, w: number, y: number, c: Color) {
  for (let i = 0; i < 4; i++) {
    const q = w * (1 - i * 0.25);
    s.block(q, 0.3, q, tone(c, 0.86 + i * 0.06), { y: y + i * 0.3, top: tone(c, 1.1) });
  }
  s.glow(() => s.block(0.16, 0.2, 0.16, C.yellow, { y: y + 1.2 }));
}

export const pixelMonster = model('pixel-monster', {
  tags: ['8-bit', 'pixel', 'monster', 'enemy', 'creature', 'boss', 'cyclops', 'toast', 'cactus'],
  solid: { w: 1, d: 0.5, h: 1.3 },
  variants: 3,
  build(s, { variant }) {
    // its feet stand still, the rest wobbles
    const c = [C.yellow, C.red, C.leaf][variant];
    for (const x of [-0.25, 0.25]) s.block(0.24, 0.16, 0.36, c, { x, z: 0.05 });
  },
  parts: [
    {
      at: [0, 0.12, 0],
      motion: [
        { kind: 'sway', angle: 0.09, period: 0.9 },
        { kind: 'bob', height: 0.025, period: 0.45 },
      ],
      build(s, { variant }) {
        if (variant === 0)
          // a cyclops with horns
          puff(
            s,
            [
              'y...........y',
              'yy.........yy',
              '.yvvvvvvvvvy.',
              '.vvvvvvvvvvu.',
              'vvvvwwwwwvvvu',
              'vvvwwwwwwwvvu',
              'vvvwwwkkwwvvu',
              'vvvwwwkkwwvvu',
              'vvvvwwwwwvvvu',
              'vvvvvvvvvvvvu',
              'vvkwkkkkwkvuu',
              '.vvkkkkkkvuu.',
              '..vvvvvvvuu..',
            ],
            0.1,
            4,
            K,
            { w: 'v', k: 'v' },
          );
        else if (variant === 1)
          // a slice of toast in a bad mood
          puff(
            s,
            [
              '..oooooooo..',
              '.oyyyyyyyyo.',
              'oyyyyyyyyyyo',
              'oykkyyyykkyo',
              'oyykkyykkyyo',
              'oyywkyykwyyo',
              '.oyyyyyyyyo.',
              '.oykkkkkkyo.',
              '.oykwkkwkyo.',
              '.oyyyyyyyyo.',
              '.oyyyyyyyyo.',
              '..oooooooo..',
            ],
            0.1,
            3,
            { ...K, o: C.rust, y: 0xf0d08a },
            { w: 'y', k: 'y' },
          );
        else
          // a cactus that needs a hug
          puff(
            s,
            [
              '.....p.y.....',
              '....ppypp....',
              '....gpppf....',
              '....ggggf....',
              'gf..ggggf..gf',
              'gf..kkgkk..gf',
              'gf..kwgkw..gf',
              'gggggggggggff',
              '.ggggkkkgfff.',
              '....ggggf....',
              '....ggggf....',
              '....ggggf....',
              '....ggggf....',
            ],
            0.1,
            3,
            K,
            { k: 'g', w: 'g' },
          );
      },
    },
  ],
});

export const pixelSlime = model('pixel-slime', {
  tags: ['8-bit', 'pixel', 'monster', 'enemy', 'slime', 'blob', 'creature'],
  solid: { w: 1, d: 0.6, h: 0.9 },
  tint: C.green,
  build() {},
  parts: [
    {
      motion: { kind: 'pulse', amount: 0.07, period: 1.1 },
      build: (s, { tint }) =>
        puff(
          s,
          [
            '....pppp....',
            '..pppppppp..',
            '.ppmmpppppp.',
            '.pmmpppppppi',
            '.pmppppppppi',
            'ppppkkppkkpi',
            'ppppkwppkwpi',
            'ppppppppppii',
            'pppppkkkpiii',
            '.ppppppppii.',
          ],
          0.1,
          4,
          { ...K, ...tinted(tint) },
          { k: 'p', w: 'p', m: 'p' },
        ),
    },
  ],
});

export const pixelBat = model('pixel-bat', {
  tags: ['8-bit', 'pixel', 'monster', 'enemy', 'bat', 'flying', 'creature', 'night'],
  free: true,
  tint: C.violet,
  build() {},
  parts: [
    {
      motion: { kind: 'bob', height: 0.1, period: 0.6 },
      build: (s, { tint }) =>
        puff(
          s,
          ['pp...pp', 'ppp.ppi', 'ppppppi', 'pykpykp', 'pyypyyi', 'ppppppi', '.wkkkw.', '..kkk..'],
          0.1,
          3,
          { ...K, ...tinted(tint) },
          { k: 'p', y: 'p', w: 'p' },
        ),
    },
    ...[-1, 1].map((m): ModelPart => ({
      at: [m * 0.32, 0.4, 0],
      motion: [
        { kind: 'sway', angle: 0.55 * m, period: 0.6, phase: 0.25 },
        { kind: 'bob', height: 0.1, period: 0.6 },
      ],
      build(s, { tint }) {
        s.put({ x: m * 0.4, y: -0.25, scale: [m, 1, 1] }, () =>
          relief(
            s,
            ['...ii...', '.iippii.', 'ippppppi', 'pppppppi', 'pp.pp.pi', 'p..p...i'],
            0.1,
            0.08,
            tinted(tint),
          ),
        );
      },
    })),
  ],
});

/** the seven ways four cubes hold together, as cells [x, y] */
const PIECES: V2[][] = [
  [
    [0, 0],
    [1, 0],
    [2, 0],
    [1, 1],
  ],
  [
    [0, 0],
    [1, 0],
    [2, 0],
    [0, 1],
  ],
  [
    [0, 0],
    [1, 0],
    [2, 0],
    [2, 1],
  ],
  [
    [0, 0],
    [1, 0],
    [1, 1],
    [2, 1],
  ],
  [
    [1, 0],
    [2, 0],
    [0, 1],
    [1, 1],
  ],
  [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ],
  [
    [0, 0],
    [1, 0],
    [2, 0],
    [3, 0],
  ],
];

export const blockPiece = model('block-piece', {
  tags: ['8-bit', 'block', 'puzzle', 'cubes', 'falling', 'cover', 'polyomino'],
  solid: { w: 1, d: 0.5, h: 0.5 },
  tint: C.cyan,
  variants: PIECES.length,
  build(s, { tint, variant }) {
    const cells = PIECES[variant];
    const w = Math.max(...cells.map((c) => c[0])) + 1;
    const u = 0.5;
    for (const [x, y] of cells)
      s.at((x + 0.5 - w / 2) * u, y * u, 0, () => {
        s.block(u - 0.02, u - 0.01, u, tone(tint, 0.82), { top: tone(tint, 1.12) });
        // a lighter stamp on both faces, a spark in its corner
        s.ring(2, u / 2, () => {
          s.block(u - 0.14, u - 0.14, 0.03, tint, { y: 0.065, z: 0.01, top: tone(tint, 1.2) });
          s.panel(0.1, 0.1, mixColor(tint, C.white, 0.75), { x: -0.1, y: 0.28, z: 0.032 });
        });
      });
  },
});

export const pixelExplosion = model('pixel-explosion', {
  tags: ['8-bit', 'pixel', 'explosion', 'boom', 'fire', 'effect', 'glow'],
  free: true,
  build() {},
  parts: [
    {
      at: [0, 1, 0],
      motion: { kind: 'pulse', amount: 0.14, period: 0.5 },
      build(s, { rnd }) {
        const n = 13;
        // rays into all 26 directions, the straight ones longest
        const ray = Array.from({ length: 27 }, (_, i) => {
          const d = [(i % 3) - 1, (Math.floor(i / 3) % 3) - 1, Math.floor(i / 9) - 1];
          return [6.4, 6.4, 7.2, 5.6][d.filter(Boolean).length] - rnd() * 1.3;
        });
        const spark = Array.from({ length: n ** 3 }, () => rnd());
        s.at(0, -n * 0.075, 0, () =>
          s.glow(() =>
            voxels(s, [n, n, n], 0.15, (x, y, z) => {
              const d = [x - 6, y - 6, z - 6];
              const r = Math.hypot(...d);
              if (r < 2.9) return spark[(z * n + y) * n + x] < 0.3 ? C.yellow : 0xfff2b0;
              const big = Math.max(...d.map(Math.abs));
              const q = d.map((v) => Math.sign(Math.round(v / big)));
              const off = d.reduce((sum, v, i) => sum + Math.abs(v - q[i] * big), 0);
              const i = q[0] + 1 + (q[1] + 1) * 3 + (q[2] + 1) * 9;
              if (off > (r < 4.3 ? 1 : 0) || r > ray[i]) return undefined;
              return r < 4 ? C.yellow : r < 5.2 ? C.orange : C.red;
            }),
          ),
        );
      },
    },
    ...[0, 1].map((i): ModelPart => ({
      at: [0, 1, 0],
      motion: [
        { kind: 'blink', period: 0.5, on: 0.55, phase: i * 0.5 },
        { kind: 'spin', speed: 1 },
      ],
      build: (s, { rnd }) =>
        s.glow(() => {
          for (let k = 0; k < 9; k++) {
            const [a, b, q] = [rnd() * TAU, (rnd() - 0.5) * 2.2, 0.12 + rnd() * 0.08];
            const r = 1.05 + rnd() * 0.25;
            s.block(q, q, q, [C.yellow, C.orange, C.pink][k % 3], {
              x: Math.sin(a) * Math.cos(b) * r,
              y: Math.sin(b) * r - q / 2,
              z: Math.cos(a) * Math.cos(b) * r,
            });
          }
        }),
    })),
  ],
});

export const pixelSign = model('pixel-sign', {
  tags: ['8-bit', 'pixel', 'sign', 'text', 'level-up', 'bonus', 'finish', 'start', 'neon'],
  solid: { w: 2.4, d: 0.3, h: 2.3 },
  tint: C.pink,
  variants: 5,
  build(s, { tint, variant }) {
    const text = ['LEVEL UP', 'BONUS!', 'START', 'FINISH', 'BOSS!'][variant];
    const px = 0.066;
    const w = 2.4;
    s.mirror(() => {
      s.block(0.16, 1.35, 0.16, C.steel, { x: 0.85 });
      s.block(0.4, 0.16, 0.4, C.dark, { x: 0.85, top: C.purple });
    });
    s.at(0, 1.3, 0, () => {
      s.block(w, 0.86, 0.22, C.dark, { top: C.purple });
      for (const y of [-0.05, 0.79]) s.block(w + 0.1, 0.12, 0.3, tint, { y, top: tone(tint, 1.2) });
      s.mirror(() => s.block(0.12, 0.72, 0.3, tone(tint, 0.94), { x: w / 2 - 0.01, y: 0.07 }));
      s.ring(2, 0.11, () =>
        s.glow(() => {
          s.panel(w - 0.2, 0.66, 0x33206a, { y: 0.1, z: 0.01 });
          s.at(0, 0.43 - px * 2.5, 0.022, () => s.label(text, px, C.white));
        }),
      );
    });
  },
  // the bulbs of the frame, by turns
  parts: [0, 1].map((i) => ({
    at: [0, 1.3, 0] as V3,
    motion: { kind: 'blink', period: 0.9, phase: i * 0.5 } as const,
    build: (s) =>
      s.glow(() =>
        s.ring(2, 0.155, () => {
          for (const y of [-0.03, 0.81])
            for (let k = i; k < 10; k += 2)
              s.block(0.09, 0.08, 0.04, C.yellow, { x: (k - 4.5) * 0.25, y, z: 0.01 });
        }),
      ),
  })),
});

// ---- synthwave ------------------------------------------------------------------------------------

export const neonPalm = model('neon-palm', {
  tags: ['synthwave', 'neon', 'palm', 'tree', 'plant', 'beach', 'night', 'glow'],
  solid: { r: 0.25, h: 4 },
  tint: C.teal,
  build(s, { tint, range }) {
    // the trunk leans; rings of light around it
    const n = 7;
    const at = (k: number): V3 => [0.75 * k * k, 3.4 * k, 0];
    for (let i = 0; i < n; i++) {
      s.along(at(i / n), at((i + 1) / n), (len) => {
        s.cyl(0.19 - i * 0.012, len, C.purple, { top: 0.14 - i * 0.008, sides: 7, cap: false });
        s.glow(() => s.cyl(0.2 - i * 0.012, 0.06, C.pink, { sides: 7 }));
      });
    }
    s.cyl(0.45, 0.07, C.dark, { top: 0.36, sides: 8, cap: C.purple });
    // the fronds: a dark leaf with a bright rib and a bright rim
    s.at(0.75, 3.38, 0, () => {
      const m = 8;
      for (let i = 0; i < m; i++)
        s.turn((i / m) * TAU + range(-0.12, 0.12), () => {
          const len = range(1.35, 1.7);
          const up = i % 2 ? 0.55 : 0.3;
          const p = (k: number): V3 => [0, up * Math.sin(k * 2.4) - 0.75 * k * k * k, len * k];
          const wide = [0.04, 0.26, 0.3, 0.2, 0];
          for (let k = 0; k < 4; k++) {
            const [a, b] = [p(k / 4), p((k + 1) / 4)];
            const [wa, wb] = [wide[k], wide[k + 1]];
            s.mirror(() => {
              const q = [a, [wa, a[1] - wa * 0.5, a[2]], [wb, b[1] - wb * 0.5, b[2]], b];
              if (wb === 0) q.splice(2, 1);
              s.sheet(q, tone(tint, 0.5), tone(tint, 0.32));
              // the rim: a thin strip further out
              s.glow(() =>
                s.sheet(
                  [
                    [wa, a[1] - wa * 0.5, a[2]],
                    [wa + 0.05, a[1] - wa * 0.5 - 0.05, a[2]],
                    [wb + 0.05, b[1] - wb * 0.5 - 0.05, b[2]],
                    [wb, b[1] - wb * 0.5, b[2]],
                  ],
                  tint,
                  tint,
                ),
              );
            });
            s.glow(() =>
              s.beam(
                [a[0], a[1] + 0.02, a[2]],
                [b[0], b[1] + 0.02, b[2]],
                0.05,
                mixColor(tint, C.white, 0.5),
              ),
            );
          }
        });
      s.glow(() => {
        for (const [x, z] of [
          [0.14, 0.1],
          [-0.12, 0.13],
          [0, -0.16],
        ])
          s.at(x, -0.08, z, () => s.ball(0.13, C.orange, { sides: 6, rings: 4 }));
      });
    });
  },
});

export const retroSun = model('retro-sun', {
  tags: ['synthwave', 'sun', 'sunset', 'sky', 'background', 'neon', 'glow', 'landmark'],
  free: true,
  build(s) {
    // stripes: whole at the top, thinner and thinner towards the horizon
    const R = 3;
    const cuts = [6, 3.75, 3.6, 3.05, 2.85, 2.4, 2.15, 1.8, 1.5, 1.25, 0.9, 0.75, 0.35, 0.25];
    const color = (y: number) => {
      const k = y / (2 * R);
      return k > 0.5
        ? mixColor(C.orange, C.yellow, (k - 0.5) * 2)
        : mixColor(C.pink, C.orange, k * 2);
    };
    const x = (y: number) => Math.sqrt(Math.max(0, R * R - (y - R) ** 2));
    s.glow(() => {
      for (let i = 0; i < cuts.length; i += 2) {
        const [hi, lo] = [cuts[i], cuts[i + 1]];
        const n = i ? 1 : 7;
        for (let k = 0; k < n; k++) {
          const [a, b] = [lo + ((hi - lo) * k) / n, lo + ((hi - lo) * (k + 1)) / n];
          const c = rgb(color((a + b) / 2));
          const side = tone(c, 0.8);
          const [p, q, z] = [x(a), x(b), 0.1];
          // front and back, the rim, and a floor and a lid only where the stripe ends
          s.poly(
            [
              [-p, a, z],
              [p, a, z],
              [q, b, z],
              [-q, b, z],
            ],
            c,
          );
          s.poly(
            [
              [p, a, -z],
              [-p, a, -z],
              [-q, b, -z],
              [q, b, -z],
            ],
            c,
          );
          s.poly(
            [
              [p, a, z],
              [p, a, -z],
              [q, b, -z],
              [q, b, z],
            ],
            side,
          );
          s.poly(
            [
              [-p, a, -z],
              [-p, a, z],
              [-q, b, z],
              [-q, b, -z],
            ],
            side,
          );
          if (k === 0)
            s.poly(
              [
                [-p, a, -z],
                [p, a, -z],
                [p, a, z],
                [-p, a, z],
              ],
              side,
            );
          if (i && k === n - 1)
            s.poly(
              [
                [-q, b, z],
                [q, b, z],
                [q, b, -z],
                [-q, b, -z],
              ],
              side,
            );
        }
      }
    });
  },
});

export const wireMountains = model('wire-mountains', {
  tags: [
    'synthwave',
    'mountain',
    'background',
    'neon',
    'wireframe',
    'landscape',
    'glow',
    'landmark',
  ],
  solid: { w: 8, d: 3, h: 3 },
  tint: C.cyan,
  build(s, { tint, rnd }) {
    const [nx, nz] = [8, 4];
    const h = Array.from({ length: nz + 1 }, (_, j) =>
      Array.from({ length: nx + 1 }, (_, i) => {
        if (i === 0 || i === nx || j === 0 || j === nz) return 0;
        const ridge = [0, 0.55, 1, 0.5, 0][j];
        return ridge * (i % 2 ? 1.6 + rnd() * 1.6 : 0.7 + rnd() * 0.8);
      }),
    );
    const p = (i: number, j: number): V3 => [
      i - nx / 2 + (h[j][i] ? (j % 2) * 0.25 - 0.12 : 0),
      h[j][i],
      (nz / 2 - j) * 0.85,
    ];
    const face = (a: V3, b: V3, c: V3) => {
      const high = Math.max(a[1], b[1], c[1]) / 3.2;
      s.poly([a, b, c], mixColor(C.dark, 0x5a2a8a, high));
    };
    // a line of light on an edge, a little above the faces
    const wire = (a: V3, b: V3, c: Color) => {
      if (a[1] + b[1] === 0 && a[2] === b[2] && Math.abs(a[2]) > 1.6) c = tone(c, 0.8);
      s.beam([a[0], a[1] + 0.012, a[2]], [b[0], b[1] + 0.012, b[2]], 0.06, c);
    };
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const [a, b, c, d] = [p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1)];
        if ((i + j) % 2) {
          face(a, b, c);
          face(a, c, d);
        } else {
          face(a, b, d);
          face(b, c, d);
        }
        s.glow(() => {
          wire(a, b, tint);
          wire(a, d, tint);
          if ((i + j) % 2) wire(a, c, tone(tint, 0.62));
          else wire(b, d, tone(tint, 0.62));
        });
      }
    s.glow(() => wire(p(0, nz), p(nx, nz), tint));
    s.glow(() => wire(p(nx, 0), p(nx, nz), tint));
  },
});

export const neonArch = model('neon-arch', {
  tags: ['synthwave', 'neon', 'arch', 'gate', 'portal', 'finish', 'start', 'glow', 'landmark'],
  tint: C.cyan,
  build(s, { tint }) {
    // three arches of light, one behind the other, on dark feet
    const arch = (w: number, h: number): V2[] => [
      [w, 0.2],
      ...arcLine(0, h - w, w, w, 0, Math.PI, 10),
      [-w, 0.2],
    ];
    for (const [w, h, z, c] of [
      [1.75, 3.4, 0.28, tint],
      [1.95, 3.6, 0, C.pink],
      [2.15, 3.8, -0.28, C.violet],
    ] as const)
      neon(s, arch(w, h), c, { r: 0.075, z });
    s.mirror(() => {
      s.block(0.8, 0.26, 1, C.dark, { x: 1.95, top: C.purple, bevel: 0.05 });
      s.glow(() => s.panel(0.6, 0.05, C.yellow, { x: 1.95, y: 0.09, z: 0.512 }));
    });
  },
});

export const synthColumn = model('synth-column', {
  tags: ['vaporwave', 'column', 'pillar', 'marble', 'ruin', 'classical', 'temple', 'cover'],
  solid: { r: 0.45, h: 3 },
  tint: 0xf4d4ea,
  variants: 3,
  build(s, { tint, variant }) {
    const h = [2.4, 1.15, 0][variant];
    /** a fluted shaft: a star with many shallow teeth */
    const shaft = (len: number) => {
      const n = 20;
      const ring = (y: number, k: number) =>
        Array.from({ length: n }, (_, i): V3 => {
          const a = (i / n) * TAU;
          const r = (i % 2 ? 0.3 : 0.35) * k;
          return [Math.sin(a) * r, y, Math.cos(a) * r];
        });
      const [a, b] = [ring(0, 1), ring(len, 0.88)];
      for (let i = 0; i < n; i++) {
        const q = (i + 1) % n;
        s.poly([a[i], a[q], b[q], b[i]], tone(tint, i % 2 ? 1 : 0.9));
      }
      return b;
    };
    const capital = () => {
      s.cyl(0.33, 0.12, tint, { top: 0.44, sides: 10 });
      s.block(1, 0.16, 1, tint, { y: 0.12, top: tone(tint, 1.1) });
      // the scrolls, left and right
      s.ring(2, 0.36, () =>
        s.mirror(() => s.at(0.42, 0.08, 0, () => round(s, 0.17, 0.3, tint, { sides: 8 }))),
      );
    };
    if (variant === 2) {
      // fallen over
      s.put({ x: -1.1, y: 0.35, roll: -Math.PI / 2 }, () => {
        const end = shaft(1.9);
        s.poly(
          end.map((p) => p),
          tone(tint, 0.8),
        );
        s.poly([...end].map(([x, , z]): V3 => [x * 1.13, 0, z * 1.13]).reverse(), tone(tint, 0.75));
      });
      s.put({ x: 1.25, y: 0.48, z: 0.1, roll: -Math.PI / 2 - 0.2, turn: 0.25 }, capital);
      s.at(0.3, 0, 0.75, () => s.block(0.3, 0.2, 0.24, tone(tint, 0.9), { bevel: 0.05 }));
      return;
    }
    s.block(1, 0.16, 1, tint, { top: tone(tint, 1.1) });
    s.at(0, 0.16, 0, () => {
      s.torus(0.34, 0.09, tint, { sides: 12, tube: 5 });
      s.at(0, 0.14, 0, () => {
        const end = shaft(h);
        if (variant === 0) {
          s.at(0, h, 0, capital);
          return;
        }
        // broken off: jagged pieces
        s.poly(
          end.map((p) => p),
          tone(tint, 0.82),
        );
        for (const [x, z, k, t] of [
          [-0.1, -0.08, 0.34, 0.3],
          [0.12, 0.02, 0.2, 1.1],
          [-0.02, 0.14, 0.12, 0.7],
        ])
          s.put({ x, y: h, z, turn: t }, () =>
            s.block(0.26, k, 0.24, tone(tint, 0.95), { bevel: 0.08 }),
          );
        s.block(0.24, 0.16, 0.2, tint, { x: 0.62, y: -0.3, z: 0.3, bevel: 0.04 });
      });
    });
  },
});

export const synthBust = model('synth-bust', {
  tags: ['vaporwave', 'statue', 'bust', 'head', 'marble', 'museum', 'sunglasses', 'landmark'],
  solid: { w: 0.9, d: 0.8, h: 2.3 },
  tint: 0xf4d4ea,
  build(s, { tint }) {
    const [m, shadeC] = [tint, tone(tint, 0.86)];
    // the pedestal with a band of light
    s.block(0.9, 0.12, 0.9, C.violet, { top: C.lilac });
    s.block(0.7, 0.86, 0.7, C.lilac, { y: 0.12 });
    s.block(0.88, 0.1, 0.88, C.violet, { y: 0.96, top: C.lilac });
    s.glow(() => s.ring(4, 0.362, () => s.panel(0.56, 0.05, C.cyan, { y: 0.8 })));
    s.ring(4, 0.362, () =>
      s.at(0, 0.3, 0, () =>
        s.pixels(['##.##.##', '.#.##.#.', '###..###'], 0.065, { '#': C.violet }),
      ),
    );
    s.at(0, 1.06, 0, () => {
      s.cyl(0.2, 0.1, shadeC, { top: 0.14, sides: 8 });
      // chest and shoulders, cut off as busts are
      s.put({ y: 0.08, scale: [1, 1, 0.62] }, () =>
        s.lathe(
          [
            [0.2, 0],
            [0.44, 0.2],
            [0.42, 0.32],
            [0.2, 0.42],
            [0.14, 0.44],
          ],
          [shadeC, m, tone(m, 1.05), m],
          { sides: 10 },
        ),
      );
      s.at(0, 0.44, 0.01, () => s.cyl(0.135, 0.22, m, { top: 0.12, sides: 8 }));
      // the head: a face in planes, seen from the front an egg
      s.put({ y: 0.6, z: 0.03, scale: [0.88, 1, 1] }, () => {
        s.lathe(
          [
            [0.1, 0],
            [0.19, 0.1],
            [0.24, 0.26],
            [0.25, 0.42],
            [0.19, 0.56],
            [0, 0.62],
          ],
          [shadeC, m, m, m, m],
          { sides: 10 },
        );
        // nose, brow, lips, chin
        s.poly(
          [
            [-0.045, 0.2, 0.225],
            [0.045, 0.2, 0.225],
            [0, 0.19, 0.33],
          ].reverse(),
          tone(m, 0.7),
        );
        s.poly(
          [
            [-0.045, 0.2, 0.225],
            [0, 0.19, 0.33],
            [0, 0.38, 0.25],
          ],
          tone(m, 1.05),
        );
        s.poly(
          [
            [0.045, 0.2, 0.225],
            [0, 0.38, 0.25],
            [0, 0.19, 0.33],
          ],
          tone(m, 0.9),
        );
        s.block(0.12, 0.035, 0.06, tone(m, 0.8), { y: 0.12, z: 0.2 });
        s.at(0, 0.03, 0.12, () => s.ball(0.07, m, { sides: 6, rings: 4 }));
        s.mirror(() => s.block(0.05, 0.12, 0.09, shadeC, { x: 0.255, y: 0.24, z: 0 }));
        // curls: rows of knobs around the head
        s.at(0, 0.43, -0.03, () => {
          s.dome(0.265, shadeC, { sides: 9, rings: 3, squash: 0.9 });
          for (const [r, y, n] of [
            [0.25, 0.03, 11],
            [0.19, 0.15, 8],
            [0.08, 0.23, 4],
          ])
            s.ring(
              n,
              r,
              (i) =>
                s.at(0, y, 0, () =>
                  s.ball(0.075, i % 2 ? m : tone(m, 0.93), { sides: 5, rings: 3 }),
                ),
              y,
            );
        });
        s.ring(
          5,
          0.22,
          () => s.at(0, 0.3, 0, () => s.ball(0.08, shadeC, { sides: 5, rings: 3 })),
          Math.PI - 1.1,
        );
      });
      // cool sunglasses, in pixels
      s.at(0, 0.88, 0.3, () => {
        relief(s, ['kkkkkkkkkkk', 'kkkkk.kkkkk', '.kkk...kkk.'], 0.046, 0.05);
        s.glow(() =>
          s.pixels(['...........', '.pmp...pmp.', '..i.....i..'], 0.046, K, { z: 0.032 }),
        );
        s.mirror(() => s.beam([0.24, 0.115, 0], [0.235, 0.115, -0.28], 0.045, C.ink));
      });
    });
  },
});

export const neonTriangle = model('neon-triangle', {
  tags: ['synthwave', 'neon', 'triangle', 'portal', 'gate', 'glow', 'landmark'],
  tint: C.pink,
  build(s, { tint }) {
    const tri = (r: number): V2[] =>
      [0, 1, 2].map((i): V2 => {
        const a = Math.PI / 2 + (i / 3) * TAU;
        return [Math.cos(a) * r, 1.32 + Math.sin(a) * r];
      });
    // three triangles into the depth
    neon(s, tri(2.25), tint, { closed: true, r: 0.08, z: 0.2 });
    neon(s, tri(1.95), C.cyan, { closed: true, r: 0.065, z: 0 });
    neon(s, tri(1.65), C.violet, { closed: true, r: 0.05, z: -0.2 });
    s.block(4.4, 0.1, 0.9, C.dark, { top: C.purple });
    s.mirror(() => s.block(0.5, 0.28, 0.75, C.dark, { x: 1.85, top: C.purple, bevel: 0.06 }));
  },
  parts: [
    {
      // a shimmer within
      at: [0, 1.32, -0.05],
      motion: { kind: 'pulse', amount: 0.12, period: 2.4 },
      build: (s) =>
        s.glow(() => {
          for (const [r, k] of [
            [0.42, 0],
            [0.22, 0.03],
          ]) {
            const p = [0, 1, 2, 3].map((i): V3 => {
              const a = (i / 4) * TAU;
              return [Math.cos(a) * r * 0.62, Math.sin(a) * r, k];
            });
            const c = rgb(k ? C.white : C.yellow);
            s.poly(p, c);
            s.poly(
              [...p].reverse().map(([x, y]) => [x, y, -k - 0.01]),
              c,
            );
          }
        }),
    },
  ],
});

export const gridFloor = model('grid-floor', {
  tags: ['synthwave', 'floor', 'tile', 'grid', 'ground', 'neon', 'glow'],
  tint: C.pink,
  build(s, { tint }) {
    // 4 × 4 m; the lines on the rim are half as wide, so that two tiles make one line
    s.block(4, 0.04, 4, 0x1a1030);
    s.glow(() => {
      for (let i = 0; i <= 4; i++) {
        const [w, x] = i === 0 ? [0.03, -1.985] : i === 4 ? [0.03, 1.985] : [0.06, i - 2];
        const line = (lift: number) =>
          s.put({ y: 0.046 + lift, z: 2, tilt: -Math.PI / 2 }, () => s.panel(w, 4, tint, { x }));
        line(0);
        s.turn(Math.PI / 2, () => line(0.002));
      }
    });
  },
});

/** `n` × `n` grid tiles as a floor, their middle at the origin */
const gridOf = (n: number, tint: number): Placed[] =>
  Array.from({ length: n * n }, (_, i) => ({
    model: gridFloor,
    x: ((i % n) - (n - 1) / 2) * 4,
    z: (Math.floor(i / n) - (n - 1) / 2) * 4,
    tint,
  }));

/** a row of blocks along x, from (x, y, z) */
const row = (model: Model, n: number, x: number, y: number, z: number, variant = 0): Placed[] =>
  Array.from({ length: n }, (_, i) => ({ model, x: x + i, y, z, variant }));

const LEFT = Math.PI / 2;

export const PACK: ModelPack = {
  id: 'retro',
  title: 'Retro & Arcade',
  about:
    'Arcade hall, things of the 80s and 90s, an 8-bit world of cubes, and synthwave: for neon levels, jump and runs, menus and prizes.',
  models: [
    // the arcade hall
    arcadeCabinet,
    arcadeRacer,
    cocktailCabinet,
    pinballTable,
    clawMachine,
    airHockey,
    danceMachine,
    jukebox,
    prizeCounter,
    tokenMachine,
    arcadeVending,
    popcornMachine,
    djDesk,
    speakerTower,
    discoBall,
    neonSign,
    neonSymbol,
    arcadeStool,
    beanBag,
    // things of the 80s and 90s
    crtTv,
    homeComputer,
    gameConsole,
    gamePad,
    joystick,
    handheld,
    cassette,
    vhsTape,
    floppyDisk,
    boombox,
    brickPhone,
    instantCamera,
    robotToy,
    magicCube,
    rollerSkate,
    retroSkateboard,
    // the 8-bit world
    pixelGround,
    pixelBrick,
    pixelBonus,
    pixelPipe,
    pixelSpikes,
    pixelCoin,
    pixelHeart,
    pixelStar,
    pixelKey,
    pixelPotion,
    pixelSword,
    pixelSkull,
    pixelMonster,
    pixelSlime,
    pixelBat,
    blockPiece,
    pixelExplosion,
    pixelSign,
    pixelTree,
    pixelBush,
    pixelFlower,
    pixelCloud,
    pixelHill,
    pixelCastle,
    // synthwave
    neonPalm,
    retroSun,
    wireMountains,
    neonArch,
    neonTriangle,
    synthColumn,
    synthBust,
    gridFloor,
  ],
  scenes: [
    {
      id: 'arcade',
      title: 'Spielhalle',
      size: 6,
      ground: 0x1a1030,
      sky: 0x0e0818,
      night: true,
      view: { yaw: 0.72, pitch: 0.5, dist: 13.5 },
      items: [
        ...gridOf(3, 0x5a3aa8),
        // along the back wall
        { model: jukebox, x: -4.6, z: -5.1, turn: 0.35 },
        { model: arcadeCabinet, x: -3, z: -5.2, tint: C.pink },
        { model: arcadeCabinet, x: -2, z: -5.2, variant: 1, tint: C.violet },
        { model: arcadeCabinet, x: -1, z: -5.2, variant: 2, tint: C.blue },
        { model: arcadeCabinet, x: 0, z: -5.2, variant: 3, tint: C.teal },
        { model: neonSign, x: -1.5, y: 2.35, z: -5.5 },
        { model: danceMachine, x: 2.3, z: -4.5 },
        { model: arcadeVending, x: 4.4, z: -5.2 },
        { model: neonSymbol, x: 4.4, y: 2.4, z: -5.4, variant: 5 },
        // along the left wall
        { model: prizeCounter, x: -4.9, z: -1.9, turn: LEFT },
        { model: clawMachine, x: -5, z: 1, turn: LEFT, tint: C.cyan },
        { model: clawMachine, x: -5, z: 2.3, turn: LEFT, tint: C.pink, seed: 3 },
        { model: tokenMachine, x: -5.2, z: 3.6, turn: LEFT },
        { model: neonSymbol, x: -5.6, y: 2.5, z: 1.6, turn: LEFT, variant: 1 },
        // on the floor
        { model: airHockey, x: 0.2, z: -1, turn: 0.2 },
        { model: pinballTable, x: -1.6, z: 1.9, turn: 0.72 },
        { model: pinballTable, x: -2.7, z: 2.9, turn: 0.72, tint: C.orange },
        { model: arcadeRacer, x: 3.7, z: -0.9, turn: -0.5 },
        { model: arcadeRacer, x: 5, z: -0.2, turn: -0.5, tint: C.blue },
        { model: cocktailCabinet, x: 2.1, z: 2.3, turn: 0.4 },
        { model: arcadeStool, x: 2.45, z: 3.2, tint: C.yellow },
        { model: arcadeStool, x: 1.75, z: 1.4, tint: C.cyan },
        { model: beanBag, x: 4.6, z: 2.6, turn: -0.6, tint: C.violet },
        { model: beanBag, x: 3.4, z: 3.5, turn: 0.4, tint: C.orange },
        { model: popcornMachine, x: -0.6, z: 4.7, turn: 0.75 },
        { model: discoBall, x: 0.2, y: 3.2, z: 0.6 },
      ],
    },
    {
      id: 'overworld',
      title: '8-Bit-Welt',
      size: 8,
      ground: 0x58b84c,
      sky: 0x74c0f8,
      view: { yaw: 0.3, pitch: 0.3, dist: 17.5 },
      items: [
        { model: pixelCastle, x: 2.6, z: -4.6, turn: -0.08 },
        { model: pixelHill, x: -5, z: -5.6, scale: 0.85 },
        { model: pixelHill, x: 7, z: -6.2, scale: 0.6 },
        { model: pixelCloud, x: -5.5, y: 4.6, z: -4.5 },
        { model: pixelCloud, x: 6, y: 5.4, z: -9, variant: 1 },
        { model: pixelCloud, x: -1.8, y: 5.3, z: -7.5, scale: 0.7 },
        // a flight of blocks in the air
        ...row(pixelBrick, 1, -4.5, 1.9, 0.4),
        { model: pixelBonus, x: -3.5, y: 1.9, z: 0.4 },
        ...row(pixelBrick, 1, -2.5, 1.9, 0.4),
        { model: pixelBonus, x: -1.5, y: 1.9, z: 0.4, variant: 1, tint: C.orange },
        ...row(pixelBrick, 1, -0.5, 1.9, 0.4),
        { model: pixelStar, x: -2.5, y: 3, z: 0.4 },
        ...[-4.5, -3.5, -1.5, -0.5].map((x) => ({ model: pixelCoin, x, y: 3.1, z: 0.4 })),
        // steps up to the right
        ...row(pixelGround, 3, 3.6, 0, 1),
        ...row(pixelGround, 2, 4.6, 1, 1),
        { model: pixelKey, x: 5.6, y: 2, z: 1, turn: 0.2 },
        { model: pixelSlime, x: 3.6, y: 1, z: 1, scale: 0.8, tint: C.cyan },
        { model: pixelPipe, x: -6.4, z: 1.2 },
        { model: pixelPipe, x: 1.6, z: 0.4, variant: 2, tint: C.pink },
        { model: pixelSpikes, x: 0.2, z: 3.9 },
        { model: pixelSpikes, x: 1.2, z: 3.9 },
        { model: pixelMonster, x: -3.3, z: 2.6, turn: 0.3 },
        { model: pixelMonster, x: -1.2, z: 3.6, turn: 0.5, variant: 1 },
        { model: pixelMonster, x: 4.6, z: 3.4, turn: 0.1, variant: 2 },
        { model: pixelBat, x: 2.2, y: 3.1, z: 0.6, turn: 0.4 },
        { model: pixelHeart, x: 2.9, z: 4.6, turn: 0.35, scale: 0.8 },
        { model: pixelSign, x: -5.6, z: 4.2, turn: 0.5, variant: 2 },
        { model: pixelTree, x: -7.2, z: -1.6 },
        { model: pixelTree, x: 7.4, z: -2.6, variant: 1, seed: 3 },
        { model: pixelTree, x: 7.3, z: 0.2, variant: 2, seed: 2, scale: 0.9 },
        { model: pixelTree, x: -7, z: -3.6, variant: 3, seed: 5 },
        { model: pixelBush, x: -1.6, z: -1.2 },
        { model: pixelBush, x: 6.6, z: 3.2, variant: 1 },
        ...[
          [-2.2, 5.2],
          [-3.4, 4.8],
          [0.4, 5.6],
          [5.4, 5.6],
        ].map(([x, z], i) => ({
          model: pixelFlower,
          x,
          z,
          scale: 0.7,
          turn: 0.3,
          tint: [C.pink, C.yellow, C.cyan, C.orange][i],
        })),
      ],
    },
    {
      id: 'synthwave',
      title: 'Synthwave',
      size: 8,
      ground: 0x1a1030,
      sky: 0x2a1248,
      night: true,
      view: { yaw: 0.12, pitch: 0.17, dist: 14 },
      items: [
        ...gridOf(4, C.pink),
        { model: retroSun, x: -0.8, y: -1.4, z: -9.5, scale: 1.4 },
        { model: wireMountains, x: -6.4, z: -7 },
        { model: wireMountains, x: 6, z: -7, seed: 4, tint: C.violet },
        { model: neonTriangle, x: 0, z: -4.4, tint: C.cyan },
        { model: neonPalm, x: -5, z: -2.6 },
        { model: neonPalm, x: 5.4, z: -2.8, turn: Math.PI, seed: 3 },
        { model: neonPalm, x: -6.8, z: 1.6, seed: 5, turn: 0.4, scale: 0.8 },
        { model: synthColumn, x: -2.9, z: -2 },
        { model: synthColumn, x: 2.9, z: -2 },
        { model: synthColumn, x: -3.3, z: 1.4, variant: 1 },
        { model: synthColumn, x: 3.6, z: 2.2, variant: 2, turn: 0.5 },
        { model: synthBust, x: 0, z: 0.8, turn: 0.1 },
        { model: cassette, x: -1.7, z: 3.8, turn: 0.4 },
        { model: boombox, x: 1.5, z: 4, turn: -0.3 },
        { model: arcadeCabinet, x: 5.4, z: 0.4, turn: -0.5, variant: 2 },
        { model: magicCube, x: -4.4, z: 3, turn: 0.4, scale: 0.8 },
      ],
    },
    {
      id: 'toys',
      title: 'Kinderzimmer 1989',
      size: 4,
      ground: 0x7a5ac0,
      sky: 0xffb8a0,
      view: { yaw: 0.45, pitch: 0.42, dist: 11 },
      items: [
        // the big ones at the back, the toys in front
        { model: speakerTower, x: -3.2, z: -2.9, turn: 0.35, tint: C.orange },
        { model: crtTv, x: -1.1, y: 0.5, z: -2.6, turn: 0.1, variant: 1 },
        { model: pixelGround, x: -1.1, z: -2.6, variant: 3, scale: 0.5 },
        { model: gameConsole, x: -0.9, z: -1, turn: 0.1 },
        { model: homeComputer, x: 1.3, z: -2.6, turn: -0.1 },
        { model: djDesk, x: 3, z: -1, turn: -0.9, scale: 0.8, tint: C.pink },
        { model: robotToy, x: 0.7, z: -0.5, turn: 0.2 },
        { model: beanBag, x: -3, z: -0.5, turn: 1 },
        { model: boombox, x: -2.9, z: 1.4, turn: 0.7 },
        { model: joystick, x: -1.4, z: 0.8, turn: 0.3 },
        { model: magicCube, x: 2.1, z: 0.9, turn: 0.2, scale: 0.75 },
        { model: gamePad, x: 0.4, z: 1.2, turn: 0.2, scale: 0.8, tint: C.cyan },
        { model: rollerSkate, x: 3.2, z: 1.6, turn: -0.4, scale: 0.8 },
        { model: rollerSkate, x: 3.4, z: 2.5, turn: 0.2, scale: 0.8 },
        { model: cassette, x: -1.6, z: 2.3, turn: 0.5, scale: 0.7 },
        { model: vhsTape, x: -0.4, z: 2.8, turn: 0.1, scale: 0.7 },
        { model: floppyDisk, x: 0.8, z: 2.5, turn: 0.1, scale: 0.7 },
        { model: handheld, x: 1.9, z: 2.6, turn: 0.4, scale: 0.7, variant: 1 },
        { model: brickPhone, x: 2.7, z: 0.3, turn: 0.1, scale: 0.8 },
        { model: instantCamera, x: -2.9, z: 2.8, turn: 0.7, scale: 0.7 },
        { model: retroSkateboard, x: 1.6, z: 3.5, turn: 1.3, scale: 0.9 },
        { model: neonSign, x: 0.4, y: 2.2, z: -3.4, variant: 4 },
        { model: blockPiece, x: 2.8, z: -3.2, tint: C.yellow, turn: -0.2 },
        {
          model: blockPiece,
          x: 2.8,
          y: 0.5,
          z: -3.2,
          variant: 5,
          tint: C.pink,
          turn: 0.1,
          scale: 0.8,
        },
      ],
    },
  ],
};
