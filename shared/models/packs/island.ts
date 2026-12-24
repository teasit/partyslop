/**
 * Island: beach, jungle edge, harbour and pirates. Things that swim (boats, raft, buoy, ship, sea
 * rocks) have the waterline at y = 0 and reach a little below it: place them at the height of the
 * water. `sand-island` and `palm-islet` are ground to put in the sea; their heights are `ISLAND`.
 */
import { model, type BuildContext, type ModelPack, type Motion, type Placed } from '../model.ts';
import { C } from '../palette.ts';
import { mixColor, rgb, tone, type Color, type Sculpt, type V2, type V3 } from '../sculpt.ts';
import { blob } from '../trees.ts';
import {
  blossom,
  crag,
  face,
  flame,
  frond,
  gores,
  hull,
  paddle,
  prism,
  rope,
  rockTube,
  squareSail,
  stream,
  thatch,
} from '../parts/island-shapes.ts';
import { barrel, chest, crate } from './basics.ts';

const PI = Math.PI;
const PALM = 0x4bab34;
const TRUNK = 0xa8764a;
const ROPE = 0xd8b878;
const BAMBOO = 0xd8b25e;
const ROCK = 0x8d86a0;
const WET = 0xd9b874;

// ---- plants -------------------------------------------------------------------------------------

interface PalmShape {
  h: number;
  lean: number;
  fronds?: number;
  len?: number;
  nuts?: number;
}

/** A palm that leans to +x, from its foot in the current frame. */
function drawPalm(s: Sculpt, { rnd, range }: BuildContext, o: PalmShape) {
  const { h, lean, fronds = 8, len = 1.9, nuts = 3 } = o;
  const n = 6;
  const at = (t: number): V3 => [lean * t ** 1.7, h * t, Math.sin(t * PI) * 0.12];
  // each piece widens to the top and holds the next one: the rings of a palm trunk
  for (let i = 0; i < n; i++) {
    const r = 0.2 - 0.085 * (i / n) + (i === 0 ? 0.05 : 0);
    s.along(at(i / n), at((i + 1) / n), (l) =>
      s.cyl(r * (i ? 0.8 : 1.15), l + 0.03, tone(TRUNK, i % 2 ? 0.86 : 1.04), {
        top: r,
        sides: 6,
        cap: C.woodDark,
        base: false,
      }),
    );
  }
  const [x, y, z] = at(1);
  s.at(x, y, z, () => {
    const phase = rnd() * 6;
    for (let i = 0; i < fronds; i++)
      s.turn(phase + ((i + (rnd() - 0.5) * 0.45) / fronds) * PI * 2, () =>
        frond(s, mixColor(C.leaf, PALM, rnd()), {
          len: len * range(0.92, 1.1),
          w: 0.36,
          a0: range(0.45, 0.75),
          a1: range(-1.35, -0.95),
        }),
      );
    for (let i = 0; i < 4; i++)
      s.turn(phase + 0.4 + (i / 4) * PI * 2, () =>
        frond(s, mixColor(PALM, C.green, 0.55), {
          len: len * 0.62,
          w: 0.26,
          a0: 1.25,
          a1: -0.35,
          n: 4,
        }),
      );
    for (let i = 0; i < nuts; i++)
      s.turn(phase + i * 2.1, () =>
        s.at(0, -0.2, 0.2, () => s.ball(0.16, i % 2 ? 0x7a4a2a : 0x8a5a30, { sides: 6, rings: 4 })),
      );
  });
}

export const palm = model('palm', {
  tags: ['tree', 'palm', 'plant', 'beach', 'jungle', 'coconut'],
  solid: { r: 0.3, h: 4 },
  variants: 3,
  build(s, c) {
    const { variant, range } = c;
    if (variant === 0) drawPalm(s, c, { h: range(3.5, 4.1), lean: range(0.7, 1.2) });
    // one that hangs far over the water
    else if (variant === 1) drawPalm(s, c, { h: range(2.3, 2.7), lean: range(1.7, 2.1), nuts: 4 });
    else {
      // two from one foot
      drawPalm(s, c, { h: 3.9, lean: 0.9, fronds: 7 });
      s.put({ turn: 2.5, z: -0.12 }, () =>
        drawPalm(s, c, { h: 2.9, lean: 1.1, fronds: 7, len: 1.6 }),
      );
    }
    for (let i = 0; i < 5; i++)
      s.turn(i * 1.3 + 0.3, () =>
        s.at(0, 0, 0.2, () => frond(s, C.grass, { len: 0.6, w: 0.11, a0: 1.25, a1: 0.7, n: 2 })),
      );
  },
});

export const palmBush = model('palm-bush', {
  tags: ['bush', 'palm', 'plant', 'jungle', 'cover'],
  solid: { r: 0.45, h: 1 },
  build(s, { rnd, range }) {
    s.cyl(0.15, 0.26, C.woodDark, { top: 0.1, sides: 6 });
    for (let i = 0; i < 11; i++)
      s.put({ y: 0.2, turn: i * 2.4 + rnd() * 0.5 }, () =>
        frond(s, mixColor(C.leaf, C.green, 0.1 + (i / 10) * 0.5), {
          len: range(1, 1.25) * (1 - i * 0.02),
          w: 0.24,
          a0: 0.95 + (i / 10) * 0.5,
          a1: -0.75 + (i / 10) * 0.95,
          n: 4,
        }),
      );
  },
});

export const jungleFern = model('jungle-fern', {
  tags: ['fern', 'plant', 'jungle', 'clutter'],
  build(s, { rnd, range }) {
    for (let i = 0; i < 9; i++)
      s.turn((i / 9) * PI * 2 + rnd() * 0.4, () =>
        frond(s, mixColor(C.moss, 0x7ccf3f, rnd() * 0.7 + 0.15), {
          len: range(0.62, 0.85),
          w: 0.17,
          a0: range(0.95, 1.25),
          a1: -0.75,
          n: 4,
          fold: 0.1,
        }),
      );
    // two young ones, still rolled up
    for (const a of [0.7, 3.4])
      s.turn(a, () => {
        s.pipe(
          [
            [0, 0, 0.02],
            [0, 0.34, 0.08],
            [0, 0.48, 0.18],
          ],
          0.028,
          0x9be05a,
          { sides: 4 },
        );
        s.put({ y: 0.46, z: 0.23, x: -0.03, roll: -PI / 2 }, () =>
          s.cyl(0.075, 0.06, 0x9be05a, { sides: 7 }),
        );
      });
  },
});

export const bananaPlant = model('banana-plant', {
  tags: ['banana', 'fruit', 'plant', 'jungle', 'tree'],
  solid: { r: 0.25, h: 2.4 },
  build(s, { rnd, range }) {
    s.cyl(0.2, 0.7, 0x8fae4a, { top: 0.16, sides: 7, cap: false });
    s.at(0, 0.66, 0, () => s.cyl(0.17, 0.95, 0xa6c458, { top: 0.1, sides: 7 }));
    for (let i = 0; i < 8; i++) {
      const up = i > 5;
      s.put(
        { y: 1.45 + (i % 3) * 0.05, turn: 0.45 + (i / (up ? 2 : 6)) * PI * 2 + rnd() * 0.3 },
        () =>
          paddle(s, mixColor(0x4fb83a, 0x8fe04a, up ? 0.7 : rnd() * 0.45), {
            len: up ? 1.25 : range(1.4, 1.65),
            w: up ? 0.2 : 0.27,
            a0: up ? 1.45 : 1,
            a1: up ? 0.7 : range(-0.95, -0.6),
          }),
      );
    }
    // the bunch: two rows of bananas on a bent stalk, the purple flower below
    s.pipe(
      [
        [0, 1.5, 0.05],
        [0, 1.6, 0.3],
        [0, 1.42, 0.45],
        [0, 0.8, 0.47],
      ],
      0.04,
      0x7d9a40,
      { sides: 5 },
    );
    s.at(0, 0, 0.47, () => {
      for (const [y, n, r] of [
        [1.27, 7, 0.17],
        [1.08, 6, 0.15],
        [0.92, 5, 0.12],
      ])
        s.ring(
          n,
          0,
          (i) => {
            const c = i % 2 ? C.yellow : 0xf0bc2a;
            s.along([0, y - 0.08, 0.03], [0, y - 0.03, r], (l) =>
              s.cyl(0.05, l, tone(c, 0.9), { top: 0.062, sides: 5, cap: false }),
            );
            s.along([0, y - 0.04, r - 0.01], [0, y + 0.13, r + 0.05], (l) =>
              s.cyl(0.062, l, c, { top: 0.025, sides: 5, cap: C.woodDark }),
            );
          },
          y * 4,
        );
      s.at(0, 0.6, 0, () =>
        s.lathe(
          [
            [0, 0],
            [0.1, 0.13],
            [0.04, 0.26],
          ],
          0xa03a7a,
          { sides: 6 },
        ),
      );
    });
  },
});

export const hibiscus = model('hibiscus', {
  tags: ['bush', 'flower', 'plant', 'garden'],
  solid: { r: 0.5, h: 0.9 },
  tint: C.pink,
  build(s, { rnd, tint }) {
    for (const [x, y, z, r] of [
      [0, 0.5, 0, 0.5],
      [0.4, 0.32, 0.14, 0.36],
      [-0.38, 0.34, 0.1, 0.38],
      [0.02, 0.3, -0.36, 0.34],
      [0.05, 0.28, 0.36, 0.3],
    ])
      blob(s, x, y, z, r, r * 0.86, r, rgb(mixColor(C.leaf, C.moss, rnd() * 0.6)), rnd, {
        seg: 7,
        rings: 2,
      });
    const spots: V3[] = [
      [0.1, 0.62, 0.42],
      [-0.42, 0.5, 0.42],
      [0.5, 0.48, 0.44],
      [0.12, 0.3, 0.68],
      [0.76, 0.36, 0.02],
      [-0.76, 0.42, -0.02],
      [-0.1, 0.87, 0.05],
      [0.3, 0.72, -0.36],
      [-0.34, 0.6, -0.4],
    ];
    spots.forEach(([x, y, z], i) =>
      s.put(
        {
          x: x * 0.99,
          y: y - 0.01,
          z: z * 0.96,
          turn: Math.atan2(x, z),
          tilt: -Math.atan2(y - 0.25, Math.hypot(x, z)) * 0.9,
        },
        () =>
          s.roll(rnd() * 2, () =>
            blossom(s, 0.19, i % 3 === 1 ? mixColor(tint, C.white, 0.35) : tint, C.yellow),
          ),
      ),
    );
  },
});

// ---- buildings ----------------------------------------------------------------------------------

/** a bamboo wall facing +z: canes in two tones */
function canes(s: Sculpt, w: number, h: number, c: Color, n = Math.round(w / 0.2)) {
  for (let i = 0; i < n; i++)
    s.panel(w / n, h, tone(c, i % 2 ? 0.84 : 1), { x: ((i + 0.5) / n - 0.5) * w });
}

export const hut = model('hut', {
  tags: ['house', 'building', 'beach', 'stilts', 'landmark'],
  solid: { w: 3.2, d: 3.2, h: 4.2 },
  build(s) {
    const F = 0.95;
    for (const x of [-1.4, 0, 1.4])
      for (const z of [-1.3, 1.3])
        s.at(x, 0, z, () => s.cyl(0.13, F, C.woodDark, { top: 0.11, sides: 6 }));
    s.block(3.3, 0.14, 3.2, C.wood, { y: F });
    for (let i = 0; i < 6; i++)
      s.block(0.5, 0.05, 3.3, i % 2 ? C.woodLight : 0xb98650, { x: (i - 2.5) * 0.55, y: F + 0.14 });
    const y0 = F + 0.19;
    // the room, at the back of the deck
    s.at(0, y0, -0.45, () => {
      const [w, d, h] = [2.7, 2, 1.75];
      for (const [turn, l, r] of [
        [0, w, d],
        [PI / 2, d, w],
        [PI, w, d],
        [-PI / 2, d, w],
      ])
        s.turn(turn, () => s.at(0, 0, r / 2, () => canes(s, l, h, BAMBOO)));
      for (const x of [-1, 1])
        for (const z of [-1, 1]) s.block(0.16, h, 0.16, C.wood, { x: (x * w) / 2, z: (z * d) / 2 });
      s.at(0.55, 0, d / 2, () => {
        s.block(0.86, 1.5, 0.06, C.woodDark, { z: 0.02 });
        s.panel(0.66, 1.4, C.dark, { z: 0.06 });
        // a curtain of beads
        for (const [i, c] of [C.coral, C.yellow, C.teal, C.coral].entries())
          s.block(0.09, i % 3 ? 0.8 : 1.05, 0.04, c, {
            x: -0.25 + i * 0.165,
            y: i % 3 ? 0.6 : 0.35,
            z: 0.09,
          });
      });
      const win = () => {
        s.block(0.72, 0.62, 0.06, C.woodDark, { y: 0.68, z: 0.02 });
        s.glow(() => s.panel(0.54, 0.44, 0xffcf6a, { y: 0.77, z: 0.06 }));
        s.block(0.05, 0.44, 0.03, C.woodDark, { y: 0.77, z: 0.07 });
        // the shutter is propped open
        s.put({ y: 1.33, z: 0.06, tilt: 2.35 }, () => s.block(0.7, 0.55, 0.05, C.teal));
      };
      s.at(-0.65, 0, d / 2, win);
      s.turn(PI / 2, () => s.at(0.1, 0, w / 2, win));
      s.turn(-PI / 2, () => s.at(0, 0, w / 2, win));
    });
    // two posts carry the roof over the porch
    for (const x of [-1.45, 1.45]) s.at(x, y0, 1.4, () => s.cyl(0.08, 1.75, C.wood, { sides: 6 }));
    s.at(0, y0 + 1.7, 0, () => thatch(s, 4.1, 3.9, 1.75, C.straw));
    s.beam([-1.45, y0 + 0.62, 1.42], [-0.1, y0 + 0.62, 1.42], 0.08, C.woodLight);
    s.at(-0.1, y0, 1.42, () => s.block(0.1, 0.72, 0.1, C.wood));
    // stairs down to the sand
    for (let i = 0; i < 4; i++)
      s.block(1, 0.09, 0.32, i % 2 ? C.woodLight : 0xb98650, {
        x: 0.65,
        y: 0.16 + i * 0.24,
        z: 2.62 - i * 0.28,
      });
    for (const x of [0.16, 1.14]) s.beam([x, 0, 2.75], [x, F + 0.05, 1.62], 0.09, C.woodDark, 0.07);
    s.at(-1.45, y0 + 1.1, 1.62, () => {
      s.cyl(0.1, 0.05, C.dark, { sides: 6 });
      s.glow(() => s.at(0, 0.05, 0, () => s.cyl(0.08, 0.17, 0xffe08a, { sides: 6 })));
      s.at(0, 0.22, 0, () => s.cyl(0.11, 0.1, C.dark, { top: 0.03, sides: 6 }));
    });
  },
});

export const tikiBar = model('tiki-bar', {
  tags: ['bar', 'building', 'shop', 'party', 'beach', 'sign'],
  solid: { w: 3, d: 2, h: 3 },
  build(s, { pick }) {
    for (const x of [-1.35, 1.35])
      for (const z of [-0.85, 0.75])
        s.at(x, 0, z, () => s.cyl(0.09, 2.15, C.wood, { top: 0.08, sides: 6 }));
    s.at(0, 2.05, -0.05, () => thatch(s, 3.7, 2.7, 1.1, C.straw, { tiers: 2, ridge: 0.45 }));
    // the counter
    s.block(2.9, 0.98, 0.5, C.woodDark, { z: 0.72 });
    s.at(0, 0.06, 0.985, () => canes(s, 2.84, 0.86, BAMBOO, 15));
    for (const x of [-1, 1])
      s.turn((x * PI) / 2, () =>
        s.at(-x * 0.72, 0.06, 1.465, () => canes(s, 0.46, 0.86, BAMBOO, 3)),
      );
    s.block(3.1, 0.1, 0.74, C.woodLight, { y: 0.98, z: 0.74, top: 0xe0b070 });
    // the shelf with bottles
    s.block(2.6, 1.9, 0.08, C.wood, { z: -0.86 });
    for (const y of [0.95, 1.45]) {
      s.block(2.4, 0.06, 0.26, C.woodLight, { y, z: -0.7 });
      for (let i = 0; i < 5; i++)
        s.at(-0.96 + i * 0.48, y + 0.06, -0.68, () =>
          s.lathe(
            [
              [0.085, 0],
              [0.085, 0.2],
              [0.035, 0.34],
            ],
            pick([C.teal, C.coral, C.yellow, C.green, C.violet]),
            { sides: 5, base: false },
          ),
        );
    }
    for (const [x, c] of [
      [-0.95, C.coral],
      [0, C.teal],
      [0.95, C.yellow],
    ] as const)
      s.at(x, 0, 1.5, () => {
        s.cyl(0.2, 0.06, C.woodDark, { sides: 7 });
        s.cyl(0.05, 0.62, C.wood, { sides: 5 });
        s.at(0, 0.6, 0, () => s.cyl(0.2, 0.12, c, { top: 0.23, sides: 8 }));
      });
    // a coconut with a straw, a pineapple
    s.at(-0.55, 1.08, 0.8, () => {
      s.dome(0.13, 0x7a4a2a, { sides: 7, rings: 2, squash: -1 });
      s.ball(0.13, 0x8a5a30, { y: 0.11, sides: 7, rings: 4 });
      s.beam([0.04, 0.2, 0], [0.12, 0.42, 0.04], 0.035, C.pink);
    });
    s.at(0.75, 1.08, 0.75, () => {
      s.lathe(
        [
          [0.08, 0],
          [0.13, 0.12],
          [0.07, 0.3],
        ],
        C.orange,
        { sides: 7 },
      );
      for (let i = 0; i < 5; i++)
        s.put({ y: 0.28, turn: i * 1.26 }, () =>
          paddle(s, C.leaf, { len: 0.24, w: 0.05, a0: 1.3, a1: 0.5, n: 2 }),
        );
    });
    // the sign
    s.at(0, 2.42, 1.32, () => {
      s.block(1.4, 0.66, 0.1, C.woodDark, { bevel: 0.03 });
      s.at(0, 0.09, 0.05, () => s.glow(() => s.label('BAR', 0.1, C.pink, { z: 0.015 })));
      for (const x of [-0.5, 0.5]) s.beam([x, 0.1, -0.05], [x, 0.1, -0.5], 0.08, C.wood);
    });
    // a string of lights under the edge
    const lamps = [C.yellow, C.pink, C.cyan, C.yellow, C.green, C.pink, C.yellow];
    s.glow(() =>
      lamps.forEach((c, i) => {
        const f = (i + 0.5) / lamps.length;
        s.at(-1.3 + f * 2.6, 1.86 - 0.7 * f * (1 - f), 0.86, () =>
          s.ball(0.055, c, { sides: 5, rings: 3 }),
        );
      }),
    );
    rope(s, [-1.35, 1.95, 0.86], [1.35, 1.95, 0.86], 0.17, C.dark, 0.018, 5);
  },
});

export const lifeguardTower = model('lifeguard-tower', {
  tags: ['tower', 'building', 'beach', 'lookout', 'rescue'],
  solid: { w: 1.9, d: 1.9, h: 3.8 },
  tint: C.red,
  build(s, { tint }) {
    const F = 1.5;
    for (const x of [-1, 1])
      for (const z of [-1, 1])
        s.beam([x * 1.05, 0, z * 1.05], [x * 0.85, F, z * 0.85], 0.15, C.white);
    for (const z of [-1, 1]) {
      s.beam([-1, 0.25, z * 0.99], [0.88, F - 0.1, z * 0.89], 0.08, C.silver);
      s.beam([1, 0.25, z * 1.02], [-0.88, F - 0.1, z * 0.92], 0.08, C.silver);
    }
    s.block(2.1, 0.12, 2.3, C.woodLight, { y: F, z: 0.1 });
    // the cabin, striped, open to the sea
    s.at(0, F + 0.12, -0.25, () => {
      const [w, d, h] = [1.6, 1.3, 1.35];
      for (const [turn, l, r] of [
        [PI / 2, d, w],
        [PI, w, d],
        [-PI / 2, d, w],
      ])
        s.turn(turn, () =>
          s.at(0, 0, r / 2 - 0.05, () => {
            const n = 5;
            for (let i = 0; i < n; i++)
              s.block(l / n, h, 0.09, i % 2 ? C.white : tint, { x: ((i + 0.5) / n - 0.5) * l });
          }),
        );
      s.block(w - 0.1, 0.62, 0.1, tint, { z: d / 2 - 0.035, top: C.white });
      s.panel(w - 0.18, h - 0.6, C.navy, { y: 0.6, z: -d / 2 + 0.11 });
      s.put({ y: h, tilt: 0.12 }, () => {
        s.block(w + 0.5, 0.1, d + 0.7, C.white, { top: tint });
        for (const x of [-0.5, 0.5]) s.block(0.24, 0.03, d + 0.72, C.white, { x, y: 0.09 });
      });
      // a lifebuoy on the parapet
      s.put({ y: 0.3, z: d / 2 + 0.06, tilt: PI / 2 }, () => {
        for (let i = 0; i < 4; i++)
          s.turn(i * (PI / 2), () => {
            s.torus(0.19, 0.065, C.orange, { sides: 2, tube: 5, arc: PI / 3, y: 0 });
            s.turn(PI / 3, () =>
              s.torus(0.19, 0.065, C.white, { sides: 1, tube: 5, arc: PI / 6, y: 0 }),
            );
          });
      });
    });
    // rail and ladder at the front
    for (const x of [-1, 1]) {
      s.beam([x, F + 0.12, 1.15], [x, F + 0.7, 1.15], 0.08, C.white);
      s.beam([x, F + 0.62, 1.15], [x, F + 0.62, 0.3], 0.07, C.white);
    }
    for (const x of [-0.32, 0.32]) s.beam([x, 0, 2], [x, F + 0.12, 1.28], 0.09, C.white);
    for (let i = 0; i < 5; i++)
      s.block(0.6, 0.07, 0.14, C.woodLight, { y: 0.2 + i * 0.28, z: 1.92 - i * 0.135 });
    s.beam([-0.95, F, -1.05], [-0.95, F + 2.3, -1.05], 0.07, C.silver);
  },
  parts: [
    {
      at: [-0.95, 3.55, -1.05],
      motion: { kind: 'sway', axis: 'y', angle: 0.35, period: 2.2 },
      build(s, { tint }) {
        s.sheet(
          [
            [0.03, -0.2, 0],
            [0.75, 0, 0],
            [0.03, 0.2, 0],
          ],
          tint,
        );
      },
    },
  ],
});

export const lighthouse = model('lighthouse', {
  tags: ['tower', 'building', 'landmark', 'light', 'harbour', 'night'],
  solid: { r: 1.5, h: 7.2 },
  tint: C.red,
  build(s, { rnd, tint }) {
    crag(
      s,
      [
        [1.9, 0],
        [1.75, 0.35],
        [1.35, 0.62],
      ],
      (k) => (k ? tone(ROCK, 1.1) : ROCK),
      rnd,
      { sides: 11, cap: C.grass, roughY: 0.3 },
    );
    // the tower: red and white rings
    const r = (y: number) => 0.98 - (y - 0.55) * 0.092;
    const edges = [0.55, 1.45, 2.35, 3.25, 4.15, 5.05];
    for (let i = 0; i < 5; i++)
      s.lathe(
        [
          [r(edges[i]), edges[i]],
          [r(edges[i + 1]), edges[i + 1]],
        ],
        i % 2 ? tint : C.white,
        { sides: 12, cap: false, base: false },
      );
    // door and windows
    s.at(0, 0.6, 0.88, () => {
      s.block(0.62, 0.98, 0.2, C.stone, { top: C.silver });
      s.block(0.44, 0.84, 0.05, C.woodDark, { z: 0.11 });
      s.block(0.06, 0.06, 0.04, C.yellow, { x: 0.12, y: 0.4, z: 0.15 });
      s.block(0.7, 0.1, 0.4, C.stone, { y: -0.06, z: 0.22 });
    });
    for (const [a, y] of [
      [0, 2.6],
      [PI / 2, 1.8],
      [-PI / 2, 3.4],
      [PI, 2.6],
      [0, 4.35],
    ])
      s.turn(a, () =>
        s.at(0, y, r(y) - 0.06, () => {
          s.block(0.34, 0.46, 0.1, C.stone);
          s.glow(() => s.panel(0.2, 0.3, 0xffcf6a, { y: 0.08, z: 0.06 }));
        }),
      );
    // the gallery
    s.at(0, 5.05, 0, () => {
      s.cyl(0.6, 0.18, C.dark, { top: 0.86, sides: 12 });
      s.ring(8, 0.8, () => s.block(0.05, 0.36, 0.05, C.silver, { y: 0.18 }));
      s.torus(0.8, 0.035, C.silver, { sides: 12, tube: 4, y: 0.55 });
      s.at(0, 0.18, 0, () => {
        s.cyl(0.46, 0.14, tint, { sides: 10 });
        s.ring(5, 0.42, () => s.block(0.06, 0.66, 0.06, C.dark, { y: 0.14 }), 0.3);
        s.at(0, 0.8, 0, () => {
          s.lathe(
            [
              [0.56, 0],
              [0.5, 0.12],
              [0.3, 0.36],
              [0.06, 0.48],
            ],
            [C.dark, tint, tint],
            { sides: 10 },
          );
          s.at(0, 0.52, 0, () => s.ball(0.09, C.yellow, { sides: 6, rings: 4 }));
        });
      });
    });
  },
  parts: [
    {
      at: [0, 5.68, 0],
      motion: { kind: 'spin', speed: 0.9 },
      build(s) {
        // the lamp and its two beams: slim wedges that fade out in length
        s.glow(() => {
          s.ball(0.2, 0xfff3b0, { sides: 8, rings: 5 });
          for (const a of [0, PI])
            s.turn(a, () =>
              s.put({ z: 0.15, tilt: PI / 2, scale: [1, 1, 0.55] }, () =>
                s.lathe(
                  [
                    [0.09, 0],
                    [0.22, 1],
                    [0.34, 2],
                  ],
                  [0xffe98a, 0xfff3b0],
                  { sides: 6, cap: 0xfffbe0 },
                ),
              ),
            );
        });
      },
    },
  ],
});

// ---- tiki ---------------------------------------------------------------------------------------

/** teeth facing +z: a dark mouth with a row above and below */
function grin(s: Sculpt, w: number, h: number, n: number, teeth: Color = C.bone) {
  s.panel(w, h, C.ink);
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n - 0.5) * w;
    s.block((w / n) * 0.78, h * 0.36, 0.05, teeth, { x, y: h * 0.62, z: 0.02 });
    s.block((w / n) * 0.78, h * 0.3, 0.05, tone(teeth, 0.9), { x, y: h * 0.04, z: 0.02 });
  }
}

export const tikiStatue = model('tiki-statue', {
  tags: ['statue', 'mask', 'jungle', 'temple', 'wood', 'stone'],
  solid: { r: 0.5, h: 2.1 },
  variants: 2,
  build(s, { variant }) {
    if (variant === 1) {
      // a great stone head: long nose, heavy brow, sunk a little to one side
      s.put({ roll: 0.05 }, () => {
        const c = 0x9a92ac;
        prism(
          s,
          [
            [-0.55, 0.42],
            [-0.6, -0.42],
            [0.6, -0.42],
            [0.55, 0.42],
          ],
          -0.05,
          1.5,
          c,
          { flare: 0.92 },
        );
        prism(
          s,
          [
            [-0.56, 0.46],
            [-0.58, -0.42],
            [0.58, -0.42],
            [0.56, 0.46],
          ],
          1.5,
          2.05,
          tone(c, 1.05),
          { top: tone(c, 1.2), flare: 0.82 },
        );
        s.block(1.02, 0.17, 0.22, tone(c, 1.15), { y: 1.42, z: 0.48 });
        s.put({ y: 0.82, z: 0.38 }, () =>
          prism(
            s,
            [
              [-0.17, 0],
              [-0.19, 0.3],
              [0.19, 0.3],
              [0.17, 0],
            ],
            0,
            0.66,
            tone(c, 1.1),
            { flare: 0.72 },
          ),
        );
        for (const x of [-1, 1]) {
          s.block(0.26, 0.15, 0.03, C.dark, { x: x * 0.32, y: 1.24, z: 0.4 });
          s.block(0.12, 0.72, 0.24, tone(c, 0.92), { x: x * 0.6, y: 0.72 });
        }
        s.block(0.56, 0.11, 0.1, tone(c, 1.12), { y: 0.6, z: 0.43 });
        s.block(0.5, 0.09, 0.08, tone(c, 0.95), { y: 0.45, z: 0.43 });
        s.block(0.7, 0.2, 0.12, tone(c, 1.05), { y: 0.16, z: 0.42 });
        // moss on top
        s.at(-0.2, 2.03, -0.1, () =>
          s.scaled([1, 0.35, 0.8], () => s.dome(0.3, C.leaf, { sides: 7, rings: 2 })),
        );
        s.at(0.52, 0, 0.35, () =>
          s.scaled([1, 0.6, 1], () => s.dome(0.2, C.moss, { sides: 6, rings: 2 })),
        );
      });
      return;
    }
    s.cyl(0.55, 0.16, C.slate, { top: 0.5, sides: 8, cap: C.stone });
    // short legs and arms on the belly
    for (const x of [-0.24, 0.24]) s.block(0.3, 0.3, 0.42, C.woodDark, { x, y: 0.16, z: 0.03 });
    s.at(0, 0.44, 0, () =>
      s.lathe(
        [
          [0.36, 0],
          [0.42, 0.22],
          [0.36, 0.44],
        ],
        C.wood,
        { sides: 8, cap: false },
      ),
    );
    for (const x of [-1, 1]) {
      s.beam([x * 0.4, 0.84, 0], [x * 0.5, 0.6, 0.1], 0.16, C.woodDark);
      s.beam([x * 0.48, 0.62, 0.1], [x * 0.14, 0.62, 0.42], 0.15, C.woodDark);
    }
    // the head is a mask as big as the rest
    s.at(0, 0.86, 0, () => {
      s.lathe(
        [
          [0.42, 0],
          [0.5, 0.35],
          [0.48, 0.8],
          [0.4, 1],
        ],
        [C.wood, C.wood, tone(C.wood, 1.1)],
        { sides: 8, cap: C.woodDark },
      );
      s.block(0.74, 0.5, 0.3, C.wood, { z: 0.3, bevel: 0.05 });
      s.at(0, 0.07, 0.455, () => grin(s, 0.62, 0.32, 5));
      for (const x of [-1, 1]) {
        s.put({ x: x * 0.23, y: 0.66, z: 0.44 }, () => {
          s.put({ tilt: PI / 2 }, () => s.cyl(0.17, 0.08, C.straw, { sides: 8 }));
          s.glow(() => s.disc(0.09, C.green, { sides: 6, z: 0.09 }));
        });
        s.put({ x: x * 0.24, y: 0.83, z: 0.48, roll: x * 0.3 }, () =>
          s.block(0.42, 0.1, 0.16, C.coral),
        );
        s.put({ x: x * 0.5, y: 0.45, roll: -x * 0.2 }, () => s.block(0.12, 0.36, 0.2, C.woodLight));
      }
      s.put({ y: 0.46, z: 0.46 }, () => s.wedge(0.2, 0.32, 0.18, C.woodLight));
      // the crown of leaves
      for (let i = 0; i < 7; i++)
        s.put({ y: 0.97, turn: (i - 3) * 0.75 }, () =>
          s.at(0, 0, 0.16, () =>
            paddle(s, [C.teal, C.yellow, C.coral][i % 3], {
              len: 0.55,
              w: 0.12,
              a0: 1.45,
              a1: 0.7,
              n: 3,
            }),
          ),
        );
    });
  },
});

export const islandTotem = model('island-totem', {
  tags: ['totem', 'statue', 'landmark', 'temple', 'jungle'],
  solid: { r: 0.55, h: 3.6 },
  build(s, { rnd }) {
    s.rock(0.75, ROCK, rnd, { squash: 0.35, sides: 8 });
    const eyes = (y: number, z: number, gap: number, c: Color = C.white) => {
      for (const x of [-1, 1])
        s.at(x * gap, y, z, () => {
          s.disc(0.13, c, { sides: 8 });
          s.disc(0.06, C.ink, { sides: 6, z: 0.012, x: -x * 0.02 });
        });
    };
    // below: a broad frog
    s.at(0, 0.15, 0, () => {
      s.block(0.96, 0.95, 0.84, C.leaf, { bevel: 0.08, top: C.green });
      s.panel(0.8, 0.2, C.ink, { y: 0.24, z: 0.43 });
      s.block(0.8, 0.06, 0.05, 0x9be05a, { y: 0.18, z: 0.44 });
      s.block(0.3, 0.14, 0.05, C.pink, { y: 0.22, z: 0.45 });
      for (const x of [-0.27, 0.27])
        s.block(0.34, 0.34, 0.16, C.green, { x, y: 0.54, z: 0.42, bevel: 0.05 });
      eyes(0.71, 0.51, 0.27, C.yellow);
    });
    // the middle: a laughing sun
    s.at(0, 1.1, 0, () => {
      s.block(0.86, 0.95, 0.76, C.coral, { bevel: 0.06 });
      s.at(0, 0.12, 0.39, () => grin(s, 0.6, 0.26, 4, C.white));
      eyes(0.62, 0.395, 0.21);
      s.block(0.7, 0.1, 0.12, C.yellow, { y: 0.78, z: 0.4 });
      s.put({ y: 0.4, z: 0.46 }, () => s.wedge(0.16, 0.2, 0.14, C.yellow));
      for (const x of [-1, 1]) {
        s.put({ x: x * 0.42, y: 0.3 }, () => s.block(0.16, 0.4, 0.3, C.yellow, { x: x * 0.07 }));
      }
    });
    // on top: a bird with spread wings
    s.at(0, 2.05, 0, () => {
      s.block(0.78, 0.8, 0.7, C.blue, { bevel: 0.1, top: C.cyan });
      eyes(0.52, 0.36, 0.2);
      s.put({ y: 0.42, z: 0.34, tilt: PI / 2 + 0.25 }, () =>
        s.lathe(
          [
            [0.17, 0],
            [0.13, 0.22],
            [0, 0.44],
          ],
          C.orange,
          { sides: 4, phase: PI / 4 },
        ),
      );
      for (const x of [-1, 1])
        s.put({ x: x * 0.36, y: 0.2, z: -0.05, roll: -x * 0.16 }, () => {
          const wing: V2[] = [
            [0, 0],
            [0.7, 0.16],
            [1, 0.42],
            [0.72, 0.42],
            [0.8, 0.62],
            [0, 0.5],
          ];
          s.extrude(
            wing.map(([a, b]): V2 => [a * x, b]),
            0.12,
            C.blue,
          );
          s.extrude(
            (
              [
                [0.05, 0.12],
                [0.6, 0.24],
                [0.5, 0.4],
                [0.05, 0.38],
              ] as V2[]
            ).map(([a, b]): V2 => [a * x, b]),
            0.17,
            C.yellow,
          );
        });
      for (let i = 0; i < 3; i++)
        s.put({ x: (i - 1) * 0.16, y: 0.78, roll: (1 - i) * 0.35 }, () =>
          s.block(0.12, 0.34 + (i % 2) * 0.1, 0.12, [C.pink, C.yellow, C.pink][i]),
        );
    });
  },
});

/** two flames in each other's way: together they flicker */
const fire = (at: V3, r: number, h: number) =>
  [0, 1, 2].map((i) => ({
    at: [at[0] + [0, r * 0.45, -r * 0.4][i], at[1], at[2] + [0, r * 0.3, r * 0.35][i]] as V3,
    motion: [
      { kind: 'pulse', amount: 0.12 + i * 0.04, period: 0.55 + i * 0.13, phase: i * 0.3 },
      { kind: 'sway', angle: 0.12, period: 0.9 + i * 0.21, phase: i * 0.4 },
    ] as Motion[],
    build: (s: Sculpt) => flame(s, r * [1, 0.62, 0.55][i], h * [1, 0.66, 0.55][i]),
  }));

export const tikiTorch = model('tiki-torch', {
  tags: ['light', 'fire', 'lamp', 'night', 'path'],
  solid: { r: 0.12, h: 2 },
  build(s) {
    s.cyl(0.06, 1.5, BAMBOO, { sides: 6 });
    for (const y of [0.45, 0.95]) s.at(0, y, 0, () => s.cyl(0.08, 0.07, C.wood, { sides: 6 }));
    s.at(0, 1.4, 0, () => {
      s.lathe(
        [
          [0.06, 0],
          [0.16, 0.2],
          [0.13, 0.42],
        ],
        C.woodDark,
        { sides: 6, cap: C.ink },
      );
      s.lathe(
        [
          [0.15, 0.13],
          [0.185, 0.19],
          [0.16, 0.26],
        ],
        C.straw,
        { sides: 6, cap: false, base: false },
      );
    });
    s.scaled([1, 0.4, 1], () => s.dome(0.2, C.sand, { sides: 7, rings: 2 }));
  },
  parts: fire([0, 1.8, 0], 0.14, 0.45),
});

export const driftwoodFire = model('driftwood-fire', {
  tags: ['campfire', 'fire', 'light', 'camp', 'night'],
  solid: { r: 0.6, h: 0.6 },
  build(s, { rnd }) {
    s.cyl(0.5, 0.03, C.coal, { sides: 9 });
    s.ring(8, 0.55, (i) =>
      s.scaled([1, 1, 0.9], () => s.rock(0.16, i % 2 ? ROCK : tone(ROCK, 0.85), rnd, { sides: 5 })),
    );
    for (let i = 0; i < 5; i++)
      s.turn(i * 1.257 + 0.2, () => {
        s.along([0, 0.03, 0.4], [0.03, 0.46, 0.02], (l) =>
          s.cyl(0.065, l, i % 2 ? C.wood : C.woodDark, { sides: 5, cap: C.woodLight }),
        );
      });
    s.glow(() => s.scaled([1, 0.35, 1], () => s.dome(0.27, C.lava, { sides: 7, rings: 2 })));
  },
  parts: fire([0, 0.12, 0], 0.24, 0.85),
});

// ---- the beach ----------------------------------------------------------------------------------

export const hammock = model('hammock', {
  tags: ['bed', 'rest', 'beach', 'camp'],
  solid: { w: 3.2, d: 0.8, h: 1.7 },
  tint: C.coral,
  build(s) {
    s.mirror(() => {
      s.beam([1.35, 0, 0], [1.62, 1.6, 0], 0.13, C.wood);
      s.beam([0.95, 0.03, 0], [1.42, 0.62, 0], 0.09, C.woodDark);
      s.block(0.14, 0.1, 1, C.woodDark, { x: 1.35 });
    });
    s.block(2.9, 0.09, 0.14, C.woodDark, { y: 0.01 });
  },
  parts: [
    {
      at: [0, 1.5, 0],
      motion: { kind: 'sway', axis: 'x', angle: 0.13, period: 3.2 },
      build(s, { tint }) {
        const n = 8;
        const half = 1.15;
        const y = (f: number) => -0.88 + 0.62 * (2 * f - 1) ** 2;
        const p = (i: number, side: number): V3 => {
          const f = i / n;
          const wide = 0.24 + 0.2 * Math.sin(f * PI);
          return [(f * 2 - 1) * half, y(f) + Math.abs(side) * 0.17, side * wide];
        };
        for (let i = 0; i < n; i++) {
          const c = [tint, C.white, tint, C.yellow][i % 4];
          for (const [a, b, k] of [
            [-1, 0, 0.92],
            [0, 1, 1],
          ])
            s.sheet(
              [p(i, a), p(i, b), p(i + 1, b), p(i + 1, a)].map((q) => [...q]),
              tone(c, k),
              tone(c, 0.72),
            );
        }
        s.mirror(() => {
          s.beam([half, y(1) + 0.16, -0.3], [half, y(1) + 0.16, 0.3], 0.06, C.woodLight);
          for (const z of [-0.26, 0, 0.26])
            s.beam([half, y(1) + 0.16, z], [1.57, 0, 0], 0.035, ROPE);
        });
        // a pillow
        s.put({ x: -0.78, y: y(0.16) + 0.1, roll: -0.75 }, () =>
          s.block(0.34, 0.13, 0.46, C.teal, { bevel: 0.04 }),
        );
      },
    },
  ],
});

export const parasol = model('parasol', {
  tags: ['umbrella', 'beach', 'shade', 'cafe'],
  solid: { r: 0.15, h: 2.3 },
  variants: 2,
  tint: C.red,
  build(s, { variant, tint }) {
    s.scaled([1, 0.45, 1], () => s.dome(0.28, C.sand, { sides: 8, rings: 2 }));
    s.put({ roll: variant ? 0 : -0.1 }, () => {
      s.cyl(0.045, 2.3, variant ? C.wood : C.white, { sides: 6 });
      if (variant) {
        s.at(0, 1.72, 0, () => {
          for (const [r0, r1, y, c] of [
            [1.25, 0.7, 0, 0.9],
            [0.85, 0, 0.28, 1.06],
          ]) {
            s.lathe(
              [
                [r0, y],
                [r1, y + 0.36],
              ],
              tone(C.straw, c),
              { sides: 10, base: tone(C.straw, 0.9), cap: false },
            );
            s.ring(14, r0 - 0.04, (i) => {
              const w = (r0 * PI) / 14;
              const drop = 0.13 + (i % 3) * 0.04;
              s.sheet(
                [
                  [-w, y, 0],
                  [-w * 0.6, y - drop, 0.03],
                  [w * 0.6, y - drop, 0.03],
                  [w, y, 0],
                ],
                tone(C.straw, i % 2 ? c : c * 0.84),
              );
            });
          }
          s.at(0, 0.6, 0, () => s.cyl(0.08, 0.14, C.woodDark, { sides: 6 }));
        });
        return;
      }
      const col = (i: number) => (i % 2 ? C.white : tint);
      s.at(0, 1.68, 0, () => {
        gores(
          s,
          [
            [1.3, 0],
            [0.95, 0.32],
            [0.5, 0.52],
            [0, 0.62],
          ],
          (i) => col(i),
          { sides: 10, inside: tone(tint, 0.6) },
        );
        for (let i = 0; i < 10; i++) {
          // the valance: one rounded flap per gore
          const at = (f: number, y: number, r: number): V3 => {
            const a = ((i + f) / 10) * PI * 2;
            return [Math.sin(a) * r, y, Math.cos(a) * r];
          };
          s.sheet(
            [at(0, 0, 1.3), at(0.2, -0.16, 1.27), at(0.8, -0.16, 1.27), at(1, 0, 1.3)],
            tone(col(i), 0.92),
          );
        }
        s.at(0, 0.62, 0, () => s.ball(0.07, C.yellow, { sides: 6, rings: 4 }));
      });
    });
  },
});

export const deckChair = model('deck-chair', {
  tags: ['chair', 'seat', 'beach', 'rest'],
  solid: { w: 0.8, d: 1.1, h: 1 },
  tint: C.blue,
  build(s, { tint }) {
    s.mirror(() => {
      s.beam([0.36, 0, 0.62], [0.36, 1.08, -0.6], 0.07, C.woodLight);
      s.beam([0.31, 0, -0.62], [0.31, 0.5, 0.55], 0.07, C.wood);
      s.beam([0.4, 0.62, -0.1], [0.4, 0.62, 0.42], 0.06, C.woodLight, 0.09);
      s.beam([0.4, 0.62, 0.36], [0.35, 0.3, 0.12], 0.05, C.wood);
    });
    for (const [y, z] of [
      [1.05, -0.57],
      [0.47, 0.52],
      [0.07, -0.55],
    ])
      s.beam([-0.37, y, z], [0.37, y, z], 0.07, C.woodLight);
    // the cloth hangs between the upper and the front bar
    const line: V2[] = [
      [1.09, -0.59],
      [0.74, -0.32],
      [0.42, -0.06],
      [0.3, 0.16],
      [0.37, 0.38],
      [0.51, 0.54],
    ];
    const edge = [-0.29, -0.17, -0.06, 0.06, 0.17, 0.29];
    for (let i = 0; i + 1 < line.length; i++)
      for (let k = 0; k < 5; k++)
        s.sheet(
          [
            [edge[k], ...line[i + 1]],
            [edge[k + 1], ...line[i + 1]],
            [edge[k + 1], ...line[i]],
            [edge[k], ...line[i]],
          ],
          k % 2 ? C.white : tint,
        );
  },
});

export const beachTowel = model('beach-towel', {
  tags: ['towel', 'beach', 'rest', 'floor'],
  variants: 3,
  tint: C.pink,
  build(s, { variant, tint }) {
    s.ground = false; // too flat for a contact shadow
    s.block(1, 0.03, 2, C.white);
    s.at(0, 0.035, 0, () => {
      const lay = (w: number, d: number, x: number, z: number, c: Color, h = 0.01) =>
        s.block(w, h, d, c, { x, z });
      if (variant === 0)
        for (let i = 0; i < 5; i++) lay(0.96, 0.22, 0, -0.78 + i * 0.39, i % 2 ? C.yellow : tint);
      else {
        lay(0.96, 1.8, 0, 0, tint);
        if (variant === 2)
          for (const z of [-0.6, 0.82]) s.at(0, 0.01, 0, () => lay(0.96, 0.1, 0, z, C.yellow));
        const up = () =>
          s.put({ y: 0.016, z: 0.12, tilt: -PI / 2 }, () =>
            variant === 1
              ? s.at(0, -0.36, 0, () =>
                  s.pixels(
                    ['...#...', '.#.#.#.', '..ooo..', '##ooo##', '..ooo..', '.#.#.#.', '...#...'],
                    0.1,
                    { '#': C.orange, o: C.yellow },
                  ),
                )
              : s.at(0, -0.4, 0, () =>
                  s.pixels(
                    ['.##.##.', '#######', '##ooo##', '.#ooo#.', '##ooo##', '#######', '.##.##.'],
                    0.11,
                    { '#': C.white, o: C.yellow },
                  ),
                ),
          );
        up();
      }
    });
    // a rolled end as a pillow, a book
    s.put({ x: -0.52, y: 0.12, z: -0.9 }, () =>
      s.cyl(0.11, 1.04, tone(tint, 0.85), { axis: 'x', sides: 7, cap: C.white }),
    );
    s.put({ x: 0.28, y: 0.045, z: 0.72, turn: 0.4 }, () =>
      s.block(0.2, 0.05, 0.27, C.violet, { top: C.cyan }),
    );
  },
});

export const surfboard = model('surfboard', {
  tags: ['surf', 'sport', 'beach', 'board'],
  solid: { r: 0.25, h: 2 },
  variants: 3,
  tint: C.teal,
  build(s, { variant, tint }) {
    const line = (k: number, cut = 0): V2[] => {
      // pointed nose, rounded tail
      const side: V2[] = [
        [0.13, 0],
        [0.24, 0.22],
        [0.31, 0.75],
        [0.3, 1.3],
        [0.2, 1.8],
        [0, 2.15],
      ];
      const pts = [
        ...side,
        ...side
          .slice(0, 5)
          .reverse()
          .map(([x, y]): V2 => [-x, y]),
      ];
      return pts.map(([x, y]): V2 => [x * k, 1.05 + (y - 1.05) * (k - cut)]);
    };
    const board = () => {
      s.extrude(line(1), 0.09, C.white, { side: tint });
      if (variant === 1) {
        s.extrude(line(0.84), 0.11, tint);
        s.extrude(
          [
            [-0.06, 0.2],
            [0.06, 0.2],
            [0.06, 1.8],
            [-0.06, 1.8],
          ],
          0.13,
          C.yellow,
        );
      } else if (variant === 2) {
        s.extrude(line(0.84), 0.11, C.yellow);
        for (const [y, c] of [
          [0.55, C.pink],
          [1.05, tint],
          [1.5, C.pink],
        ] as const)
          for (const z of [0, PI])
            s.turn(z, () => s.at(0, y, 0.062, () => blossom(s, 0.2, c, C.white)));
      } else
        for (const [y, w, c] of [
          [0.42, 0.5, tint],
          [0.68, 0.56, C.orange],
          [0.94, 0.57, C.yellow],
        ] as const)
          s.extrude(
            [
              [-w / 2, y],
              [w / 2, y + 0.18],
              [w / 2, y + 0.4],
              [-w / 2, y + 0.22],
            ],
            0.11,
            c,
          );
      // fins at the back

      for (const x of [-0.12, 0, 0.12])
        s.put({ x, y: 0.24, z: -0.05, turn: PI / 2 }, () =>
          s.extrude(
            [
              [0, 0],
              [0.2, -0.1],
              [0.12, 0.12],
              [0, 0.18],
            ],
            0.035,
            tone(tint, 0.7),
          ),
        );
    };
    // stuck in the sand
    s.put({ tilt: -0.14, roll: 0.06, y: -0.14 }, board);
    s.scaled([1, 0.5, 0.8], () => s.dome(0.36, C.sand, { sides: 8, rings: 2 }));
  },
});

export const sandcastle = model('sandcastle', {
  tags: ['castle', 'sand', 'beach', 'toy'],
  solid: { r: 0.75, h: 0.9 },
  tint: C.pink,
  build(s, { rnd }) {
    const c = 0xecc97a;
    s.scaled([1, 0.28, 1], () => s.rock(0.98, tone(c, 0.92), rnd, { sides: 10, rough: 0.1 }));
    const tower = (x: number, z: number, r: number, h: number) =>
      s.at(x, 0.14, z, () => {
        s.lathe(
          [
            [r, 0],
            [r * 0.86, h],
            [r * 1.12, h + 0.05],
            [r * 1.12, h + 0.13],
          ],
          c,
          { sides: 8, cap: tone(c, 0.8) },
        );
        s.ring(
          4,
          r * 0.86,
          () => s.block(r * 0.62, 0.1, r * 0.42, tone(c, 1.05), { y: h + 0.12 }),
          PI / 4,
        );
      });
    for (const x of [-0.5, 0.5])
      for (const z of [-0.45, 0.45]) tower(x, z, 0.19, z < 0 ? 0.48 : 0.36);
    tower(0, -0.08, 0.27, 0.72);
    for (const [x, z, w, d] of [
      [-0.5, 0, 0.16, 0.9],
      [0.5, 0, 0.16, 0.9],
      [0, -0.45, 1, 0.16],
      [0, 0.45, 1, 0.16],
    ])
      s.block(w, 0.42, d, tone(c, 0.95), { x, z, top: tone(c, 1.06) });
    // the gate, shells as windows
    s.panel(0.26, 0.24, C.woodDark, { y: 0.16, z: 0.54 });
    s.put({ y: 0.4, z: 0.536 }, () => s.disc(0.13, C.woodDark, { sides: 8 }));
    for (const x of [-0.3, 0.3]) s.at(x, 0.32, 0.545, () => s.disc(0.055, C.coral, { sides: 6 }));
    s.at(0, 0.66, 0.2, () => s.disc(0.07, C.teal, { sides: 6 }));
    s.cyl(0.025, 1.42, C.wood, { sides: 4 });
    // bucket and spade
    s.put({ x: 0.92, z: 0.62, y: 0.02 }, () => {
      s.cyl(0.13, 0.28, C.red, { top: 0.18, sides: 8, cap: c });
      s.at(0, 0.2, 0, () =>
        s.lathe(
          [
            [0.17, 0],
            [0.19, 0.03],
            [0.19, 0.07],
          ],
          C.yellow,
          { sides: 8, cap: false, base: false },
        ),
      );
    });
    s.put({ x: -0.88, z: 0.72, turn: 0.5, tilt: -0.35 }, () => {
      s.block(0.17, 0.2, 0.04, C.blue);
      s.block(0.05, 0.42, 0.05, C.yellow, { y: 0.2 });
      s.block(0.18, 0.05, 0.06, C.yellow, { y: 0.6 });
    });
  },
  parts: [
    {
      at: [0, 1.32, -0.0],
      motion: { kind: 'sway', axis: 'y', angle: 0.4, period: 1.7 },
      build: (s, { tint }) =>
        s.sheet(
          [
            [0.02, -0.12, 0],
            [0.38, 0, 0],
            [0.02, 0.12, 0],
          ],
          tint,
        ),
    },
  ],
});

export const beachBall = model('beach-ball', {
  tags: ['ball', 'toy', 'beach', 'sport'],
  solid: { r: 0.32, h: 0.7 },
  tint: C.red,
  build(s, { tint }) {
    const n = 6;
    const line = Array.from({ length: n + 1 }, (_, i): V2 => {
      const a = -PI / 2 + (i / n) * PI;
      return [i % n ? Math.cos(a) * 0.36 : 0, Math.sin(a) * 0.36];
    });
    const cols = [tint, C.white, C.yellow, C.white, C.blue, C.white];
    s.put({ y: 0.36, roll: 0.45, tilt: 0.25 }, () => {
      gores(s, line, (i) => cols[Math.floor(i / 2) % 6], { sides: 12 });
      for (const k of [1, -1])
        s.scaled([1, k, 1], () =>
          s.at(0, 0.335, 0, () => s.cyl(0.08, 0.035, C.white, { sides: 8 })),
        );
    });
  },
});

export const swimRing = model('swim-ring', {
  tags: ['float', 'toy', 'water', 'rescue', 'bonus'],
  tint: C.pink,
  build() {},
  parts: [
    {
      motion: [
        { kind: 'bob', height: 0.04, period: 2.4 },
        { kind: 'sway', angle: 0.06, period: 3.1 },
      ],
      build(s, { tint }) {
        for (let i = 0; i < 8; i++)
          s.turn((i * PI) / 4, () =>
            s.torus(0.42, 0.17, i % 2 ? C.white : tint, {
              sides: 2,
              tube: 7,
              arc: PI / 4,
              y: 0.09,
            }),
          );
        s.at(0.42, 0.25, 0, () => s.cyl(0.04, 0.06, C.yellow, { sides: 5 }));
      },
    },
  ],
});

// ---- the harbour --------------------------------------------------------------------------------

/** the height of the jetty's deck (m above the water) */
export const JETTY = { grid: 2, deck: 0.7 };

export const jetty = model('jetty', {
  tags: ['pier', 'bridge', 'dock', 'harbour', 'wood', 'tile', 'path'],
  variants: 4,
  // 2 m tiles that join along z: 0 straight, 1 the end (+z), 2 a crossing (joins on all sides), 3 broken
  build(s, { variant, rnd }) {
    const Y = JETTY.deck;
    const post = (x: number, z: number, h: number) =>
      s.at(x, -0.5, z, () => {
        s.cyl(0.13, h + 0.5, C.woodDark, { top: 0.115, sides: 6, cap: C.woodLight });
        s.at(0, 0.5, 0, () =>
          s.lathe(
            [
              [0.135, 0],
              [0.145, 0.07],
              [0.135, 0.14],
            ],
            0x5a7a5a,
            { sides: 6, cap: false, base: false },
          ),
        );
      });
    const cross = variant === 2;
    const w = cross ? 2 : 1.6;
    for (const x of [-0.55, 0.55]) s.block(0.14, 0.14, 2, C.woodDark, { x, y: Y - 0.21 });
    if (cross) for (const z of [-0.55, 0.55]) s.block(2, 0.12, 0.14, C.woodDark, { z, y: Y - 0.2 });
    const n = 6;
    for (let i = 0; i < n; i++) {
      const z = ((i + 0.5) / n - 0.5) * 2;
      const c = [C.wood, 0xb98650, C.woodLight, 0xae7844][Math.floor(rnd() * 4)];
      const y = Y - 0.07 + (rnd() - 0.5) * 0.015;
      if (variant === 3 && (i === 2 || i === 3)) {
        // one board is gone, one hangs down
        if (i === 3)
          s.put({ x: -0.45, y: Y - 0.15, z, roll: -0.7 }, () =>
            s.block(0.9, 0.07, 0.29, c, { x: 0.3 }),
          );
        continue;
      }
      s.put({ z, y, turn: cross ? 0 : (rnd() - 0.5) * 0.03 }, () =>
        s.block(w + (cross ? 0 : (rnd() - 0.5) * 0.1), 0.07, 2 / n - 0.03, c, {
          top: tone(c, 1.12),
        }),
      );
    }
    if (cross) {
      for (const x of [-0.86, 0.86]) for (const z of [-0.86, 0.86]) post(x, z, Y + 0.25);
      return;
    }
    if (variant === 1) {
      for (const x of [-0.72, 0.72]) post(x, 0.84, Y + 0.6);
      s.beam([-0.72, Y + 0.38, 0.84], [0.72, Y + 0.38, 0.84], 0.09, C.woodLight);
      // a ladder into the water, a tyre as a fender
      for (const x of [0.3, 0.62]) s.beam([x, -0.4, 1.09], [x, Y + 0.02, 1.05], 0.06, C.silver);
      for (const y of [-0.05, 0.2, 0.45]) s.beam([0.3, y, 1.08], [0.62, y, 1.08], 0.05, C.silver);
      s.put({ x: -0.25, y: 0.25, z: 1.1, tilt: PI / 2 }, () =>
        s.torus(0.2, 0.08, C.coal, { sides: 8, tube: 5, y: 0 }),
      );
      return;
    }
    const tall = [Y + 0.55, variant === 3 ? Y + 0.2 : Y + 0.55];
    post(-0.9, 0, tall[0]);
    post(0.9, 0, tall[1]);
    // ropes to the next tile's posts, half of each
    for (const x of variant === 3 ? [-0.9] : [-0.9, 0.9])
      for (const z of [-1, 1]) rope(s, [x, Y + 0.45, 0], [x, Y + 0.28, z], 0.02, ROPE, 0.035, 3);
  },
});

export const jettyPost = model('jetty-post', {
  tags: ['post', 'harbour', 'dock', 'wood', 'light', 'gull'],
  solid: { r: 0.2, h: 1.3 },
  variants: 3,
  build(s, { variant, range }) {
    // 0 with a rope, 1 with a lamp, 2 with a gull
    s.put({ roll: range(-0.05, 0.05), y: -0.45 }, () => {
      s.cyl(0.21, 1.6, C.woodDark, { top: 0.18, sides: 7, cap: C.woodLight });
      s.at(0, 1.38, 0, () =>
        s.cyl(0.2, 0.13, C.white, { top: 0.197, sides: 7, cap: false, base: false }),
      );
      s.at(0, 0.45, 0, () =>
        s.lathe(
          [
            [0.21, 0],
            [0.225, 0.08],
            [0.205, 0.16],
          ],
          0x5a7a5a,
          { sides: 7, cap: false, base: false },
        ),
      );
      for (const y of [0.9, 1, 1.1])
        s.at(0, y, 0, () =>
          s.torus(0.2, 0.05, y === 1 ? ROPE : tone(ROPE, 0.85), { sides: 7, tube: 4, y: 0 }),
        );
      s.pipe(
        [
          [0.18, 0.95, 0.1],
          [0.26, 0.7, 0.16],
          [0.22, 0.42, 0.2],
        ],
        0.045,
        ROPE,
        { sides: 4 },
      );
      if (variant === 1)
        s.at(0, 1.6, 0, () => {
          s.cyl(0.13, 0.06, C.dark, { sides: 6 });
          s.glow(() => s.at(0, 0.06, 0, () => s.cyl(0.095, 0.24, 0xffe08a, { sides: 6 })));
          s.ring(3, 0.12, () => s.block(0.035, 0.24, 0.035, C.dark, { y: 0.06 }));
          s.at(0, 0.3, 0, () => s.cyl(0.17, 0.12, C.dark, { top: 0.04, sides: 6 }));
        });
      if (variant === 2)
        s.put({ y: 1.6, turn: 0.4 }, () => {
          for (const x of [-0.05, 0.05]) s.block(0.03, 0.12, 0.03, C.orange, { x });
          // the body lies along z
          s.at(0, 0.23, -0.02, () =>
            s.scaled([0.72, 0.72, 1.35], () => s.ball(0.17, C.white, { sides: 8, rings: 5 })),
          );
          for (const x of [-1, 1])
            s.put({ x: x * 0.115, y: 0.24, z: -0.08, turn: x * 0.08 }, () =>
              s.extrude(
                [
                  [-0.02, -0.07],
                  [0.02, -0.07],
                  [0.02, 0.07],
                  [-0.02, 0.07],
                ],
                0.34,
                C.stone,
              ),
            );
          s.put({ y: 0.25, z: -0.24, tilt: 0.1 }, () => s.block(0.11, 0.035, 0.18, C.slate));
          s.at(0, 0.42, 0.15, () => {
            s.ball(0.1, C.white, { sides: 7, rings: 4 });
            s.put({ z: 0.08, tilt: PI / 2 + 0.15 }, () =>
              s.cyl(0.035, 0.13, C.orange, { top: 0.01, sides: 4 }),
            );
            for (const x of [-0.08, 0.08])
              s.block(0.03, 0.035, 0.035, C.ink, { x, y: 0.01, z: 0.045 });
          });
        });
    });
  },
});

export const rowboat = model('rowboat', {
  tags: ['boat', 'vehicle', 'water', 'harbour', 'wood'],
  solid: { w: 1.2, d: 2.8, h: 0.6 },
  variants: 2,
  tint: C.teal,
  // 0 afloat (or in the sand up to its waterline), 1 upside down on the beach
  build(s, { variant, tint }) {
    const boat = () =>
      hull(s, {
        len: 2.9,
        w: 1.25,
        h: 0.38,
        keel: 0.18,
        floor: -0.06,
        bow: 0.24,
        stern: 0.08,
        back: 0.62,
        rake: 0.22,
        n: 7,
        c: C.white,
        band: tint,
        rim: C.woodLight,
        inside: C.wood,
        deck: 0xb98650,
      });
    if (variant === 1) {
      s.put({ y: 0.54, roll: PI, tilt: -0.04 }, boat);
      s.put({ y: 0.05, x: 1, z: 0.2, turn: 0.15, tilt: PI / 2 }, () => oar(s));
      return;
    }
    const line = boat();
    for (const t of [0.24, 0.55])
      s.block(line.hw(t) * 2 - 0.08, 0.07, 0.24, C.woodLight, { y: 0.2, z: line.z(t) });
    s.mirror((side) => {
      s.block(0.07, 0.12, 0.07, C.steel, { x: line.hw(0.45), y: 0.38, z: -0.12 });
      s.put({ x: 0.42, y: 0.42, z: -0.05, turn: side > 0 ? 0.5 : 0.42, tilt: PI / 2 + 0.22 }, () =>
        s.at(0, -0.65, 0, () => oar(s)),
      );
    });
  },
});

/** an oar standing on its handle, 1.9 m */
function oar(s: Sculpt) {
  s.cyl(0.035, 1.45, C.woodLight, { sides: 5 });
  s.block(0.17, 0.46, 0.05, C.woodLight, { y: 1.42 });
  s.block(0.18, 0.14, 0.06, C.coral, { y: 1.66 });
}

/** the slow roll of everything that floats */
const afloat = (height: number, angle: number, period: number): Motion[] => [
  { kind: 'bob', height, period },
  { kind: 'sway', axis: 'z', angle, period: period * 1.37 },
  { kind: 'sway', axis: 'x', angle: angle * 0.5, period: period * 1.9, phase: 0.3 },
];

export const sailboat = model('sailboat', {
  tags: ['boat', 'vehicle', 'water', 'harbour', 'sail', 'race'],
  solid: { w: 1.3, d: 3.4, h: 4 },
  tint: C.red,
  build() {},
  parts: [
    {
      motion: afloat(0.06, 0.06, 2.8),
      build(s, { tint }) {
        const line = hull(s, {
          len: 3.6,
          w: 1.4,
          h: 0.48,
          keel: 0.3,
          floor: 0.3,
          bow: 0.22,
          stern: 0.06,
          back: 0.66,
          rake: 0.35,
          n: 7,
          c: C.white,
          band: tint,
          rim: C.woodLight,
          inside: C.woodLight,
          deck: C.wood,
        });
        // a deck over the bow half, a mast with a boom
        const deck: V2[] = [0.56, 0.7, 0.85, 0.97].map((t) => [
          line.hw(t) - 0.03,
          line.z(t) - 0.05,
        ]);
        prism(
          s,
          [...deck, ...deck.map(([x, z]): V2 => [-x, z]).reverse()],
          0.3,
          0.52,
          C.woodLight,
          { top: 0xe0b070 },
        );
        s.block(0.8, 0.07, 0.26, C.woodLight, { y: 0.4, z: -1.1 });
        s.at(0, 0.4, 0.35, () => s.cyl(0.06, 3.75, C.wood, { top: 0.04, sides: 6 }));
        const [z0, y0] = [0.27, 0.95];
        s.beam([0.05, y0, z0], [0.33, y0, -1.55], 0.07, C.wood);
        // the big sail: strips between mast and boom, bellied to one side
        const p = (f: number, k: number): V3 => {
          const wide = (1 - k) * f;
          const out = Math.sin(f * PI) * Math.sin((k * 0.8 + 0.2) * PI) * 0.22 + 0.28 * wide;
          return [0.05 + out, y0 + 0.1 + k * 2.85, z0 - wide * 1.75];
        };
        for (let k = 0; k < 5; k++)
          for (let i = 0; i < 2; i++) {
            const c = k === 1 || k === 3 ? C.white : tint;
            s.sheet(
              [
                p(i / 2, k / 5),
                p((i + 1) / 2, k / 5),
                p((i + 1) / 2, (k + 1) / 5),
                p(i / 2, (k + 1) / 5),
              ],
              tone(c, i ? 1 : 0.92),
              tone(c, 0.82),
            );
          }
        s.sheet(
          [
            [0.02, 0.75, 1.85],
            [0.24, 0.95, 0.5],
            [0.02, 3.5, 0.45],
          ],
          C.white,
        );
        s.beam([0, 0.62, 1.9], [0, 4, 0.37], 0.03, ROPE);
        s.sheet(
          [
            [0, 4.15, 0.33],
            [0, 3.95, 0.33],
            [0.05, 4.05, -0.15],
          ],
          C.pink,
        );
        // the rudder
        s.block(0.07, 0.6, 0.26, C.wood, { y: -0.2, z: -1.95 });
      },
    },
  ],
});

export const logRaft = model('log-raft', {
  tags: ['raft', 'boat', 'vehicle', 'water', 'castaway', 'wood'],
  solid: { w: 2, d: 2.6, h: 0.3 },
  tint: C.bone,
  build(s, { rnd, tint }) {
    for (let i = 0; i < 6; i++) {
      const len = 2.6 + rnd() * 0.4;
      s.put({ x: (i - 2.5) * 0.36, y: 0.08, z: -len / 2 + (rnd() - 0.5) * 0.15 }, () =>
        s.cyl(0.19, len, tone(i % 2 ? C.wood : 0xb07a48, 0.95 + rnd() * 0.1), {
          axis: 'z',
          sides: 7,
          cap: C.woodLight,
          base: 0xf0c890,
        }),
      );
    }
    for (const z of [-0.85, 0.85]) s.block(2.24, 0.1, 0.16, C.woodDark, { y: 0.25, z });
    for (const z of [-0.85, 0.85])
      for (let i = 0; i < 5; i++)
        s.block(0.08, 0.13, 0.26, ROPE, { x: (i - 2) * 0.36, y: 0.25, z });
    s.at(0, 0.2, -0.1, () => {
      s.cyl(0.075, 2.7, C.wood, { top: 0.055, sides: 6 });
      s.beam([-0.85, 2.35, 0.1], [0.85, 2.35, 0.1], 0.08, C.woodDark);
      s.at(0, 0.95, 0.12, () => {
        squareSail(s, 1.55, 1.38, 0.3, [tint], { rows: 3, top: 0.95 });
        // patches
        s.put({ x: 0.11, y: 0.16, z: 0.225, tilt: 0.24 }, () => s.block(0.32, 0.28, 0.06, C.coral));
        s.put({ x: -0.1, y: 0.78, z: 0.285, roll: 0.2, tilt: -0.24 }, () =>
          s.block(0.26, 0.26, 0.06, C.teal),
        );
      });
      for (const x of [-0.8, 0.8]) s.beam([x, 2.3, 0.08], [x, 0.12, 0.95], 0.03, ROPE);
    });
    s.put({ x: -0.62, y: 0.26, z: -0.95, turn: 0.4 }, () =>
      s.scaled(0.5, () =>
        crate.build(s, { rnd, range: () => 0, pick: (l) => l[0], tint: rgb(C.white), variant: 0 }),
      ),
    );
    s.at(0.65, 0.26, -0.9, () =>
      s.scaled(0.5, () =>
        barrel.build(s, { rnd, range: () => 0, pick: (l) => l[0], tint: rgb(C.white), variant: 0 }),
      ),
    );
  },
  parts: [
    {
      at: [0, 2.78, -0.1],
      motion: { kind: 'sway', axis: 'y', angle: 0.4, period: 1.9 },
      build: (s) =>
        s.sheet(
          [
            [0.04, -0.14, 0],
            [0.55, 0, 0],
            [0.04, 0.14, 0],
          ],
          C.pink,
        ),
    },
  ],
});

const buoyWaves = afloat(0.08, 0.13, 2.2);
export const buoy = model('buoy', {
  tags: ['float', 'water', 'marker', 'checkpoint', 'light', 'race'],
  solid: { r: 0.5, h: 1.8 },
  variants: 2,
  tint: C.red,
  build() {},
  parts: [
    {
      motion: buoyWaves,
      build(s, { tint, variant }) {
        if (variant === 1) {
          // a round marker with a flag stick
          s.lathe(
            [
              [0, -0.3],
              [0.42, -0.1],
              [0.5, 0.12],
            ],
            C.white,
            { sides: 10, cap: false },
          );
          s.lathe(
            [
              [0.5, 0.12],
              [0.42, 0.4],
              [0.2, 0.58],
              [0.08, 0.62],
            ],
            tint,
            { sides: 10, base: false },
          );
          s.at(0, 0.6, 0, () => s.cyl(0.04, 1.1, C.silver, { sides: 5 }));
          s.sheet(
            [
              [0.04, 1.25, 0],
              [0.62, 1.45, 0],
              [0.04, 1.68, 0],
            ],
            tint,
          );
          return;
        }
        s.lathe(
          [
            [0.36, -0.32],
            [0.56, -0.1],
            [0.58, 0.1],
            [0.46, 0.26],
            [0.3, 0.34],
          ],
          [C.dark, tint, C.white, tint],
          { sides: 10, cap: tone(tint, 0.8) },
        );
        for (const a of [0, 1, 2, 3])
          s.turn((a * PI) / 2 + PI / 4, () => {
            s.beam([0, 0.3, 0.3], [0, 1.25, 0.13], 0.06, tint);
          });
        for (const y of [0.62, 0.95])
          s.at(0, y, 0, () =>
            s.torus(0.245 - (y - 0.62) * 0.18, 0.03, C.white, { sides: 8, tube: 4, y: 0 }),
          );
        s.at(0, 1.22, 0, () => s.cyl(0.2, 0.08, C.dark, { sides: 8 }));
        s.at(0, 1.3, 0, () => s.cyl(0.09, 0.05, C.coal, { sides: 6 }));
      },
    },
    {
      motion: [...buoyWaves, { kind: 'blink', period: 1.8, on: 0.55 }],
      build: (s, { variant }) => {
        s.glow(() =>
          variant
            ? s.at(0, 1.72, 0, () => s.ball(0.09, 0xfff3b0, { sides: 6, rings: 4 }))
            : s.at(0, 1.32, 0, () =>
                s.lathe(
                  [
                    [0.13, 0],
                    [0.13, 0.16],
                    [0.06, 0.27],
                  ],
                  0xfff08a,
                  { sides: 7 },
                ),
              ),
        );
      },
    },
  ],
});

export const anchor = model('anchor', {
  tags: ['harbour', 'pirate', 'metal', 'deco'],
  solid: { r: 0.45, h: 1.6 },
  build(s) {
    s.put({ y: -0.12, tilt: -0.16, roll: 0.16 }, () => {
      s.beam([0, 0.2, 0], [0, 1.45, 0], 0.13, C.slate, 0.16);
      // the wooden stock runs across the arms
      s.beam([-0.42, 1.24, 0], [0.42, 1.24, 0], 0.15, C.wood);
      for (const x of [-0.36, 0.36])
        s.beam([x - 0.04, 1.24, 0], [x + 0.04, 1.24, 0], 0.19, C.steel);
      s.put({ y: 1.58, turn: PI / 2, tilt: PI / 2 }, () =>
        s.torus(0.14, 0.045, C.steel, { sides: 8, tube: 5, y: 0 }),
      );
      const arm: V2[] = [
        [0, 0.16],
        [0.3, 0.24],
        [0.52, 0.42],
        [0.59, 0.57],
      ];
      s.mirror(() => {
        for (let i = 0; i < 3; i++)
          s.beam(
            [...arm[i], 0],
            [...arm[i + 1], 0],
            0.13,
            i % 2 ? tone(C.slate, 1.1) : C.slate,
            0.15 - i * 0.02,
          );
        s.put({ x: 0.6, y: 0.6, roll: 0.35 }, () =>
          s.extrude(
            [
              [-0.2, -0.04],
              [0.1, -0.12],
              [0.02, 0.3],
            ],
            0.2,
            C.steel,
          ),
        );
      });
    });
    s.scaled([1.2, 0.36, 0.8], () => s.dome(0.48, C.sand, { sides: 9, rings: 2 }));
    // the chain lies in the sand
    for (let i = 0; i < 6; i++)
      s.put(
        {
          x: 0.3 + i * 0.14,
          y: 0.05 + (i ? 0 : 0.1),
          z: 0.42 + Math.sin(i * 1.3) * 0.12,
          turn: i * 0.5,
          roll: i % 2 ? PI / 3 : 0,
        },
        () =>
          s.scaled([1.35, 1, 1], () => s.torus(0.075, 0.03, C.steel, { sides: 6, tube: 4, y: 0 })),
      );
  },
});

export const fishingRack = model('fishing-rack', {
  tags: ['net', 'fish', 'harbour', 'drying', 'cover'],
  solid: { w: 2.4, d: 0.8, h: 1.7 },
  build(s) {
    s.mirror(() => {
      s.beam([1.2, 0, 0.42], [1.05, 1.75, -0.03], 0.09, C.wood);
      s.beam([1.2, 0, -0.42], [1.05, 1.75, 0.03], 0.09, C.woodDark);
    });
    s.beam([-1.25, 1.62, 0], [1.25, 1.62, 0], 0.09, C.woodLight);
    // the net hangs over the left half, down to the ground
    const net = (u: number, v: number): V3 => [
      -0.98 + u * 1.15 + Math.sin(v * 5) * 0.04,
      1.6 - v * 1.45 - Math.sin(u * PI) * 0.12 * (1 - v),
      0.07 + v * 0.42 + Math.sin(u * 7) * 0.05 * v,
    ];
    const n = 5;
    for (let i = 0; i <= n; i++)
      for (let k = 0; k < n; k++) {
        s.beam(net(i / n, k / n), net(i / n, (k + 1) / n), 0.035, C.teal);
        s.beam(net(k / n, i / n), net((k + 1) / n, i / n), 0.035, tone(C.teal, 0.85));
      }
    for (const u of [0, 0.33, 0.67, 1]) {
      const [x, y, z] = net(u, 1);
      s.at(x, y, z + 0.02, () => s.ball(0.085, C.coral, { sides: 6, rings: 4 }));
    }
    // fish hang from the right half
    for (const [i, c] of [C.steel, C.orange, C.blue].entries())
      s.put({ x: 0.36 + i * 0.29, y: 1.56, turn: 0.35 + i * 0.3 }, () => {
        s.beam([0, 0, 0], [0, -0.14, 0], 0.03, ROPE);
        s.extrude(
          [
            [0, -0.68],
            [0.11, -0.46],
            [0.09, -0.24],
            [0, -0.12],
            [-0.09, -0.24],
            [-0.11, -0.46],
          ],
          0.09,
          c,
        );
        s.extrude(
          [
            [0, -0.62],
            [0.13, -0.82],
            [0, -0.76],
            [-0.13, -0.82],
          ],
          0.06,
          tone(c, 0.8),
        );
        for (const z of [0, PI])
          s.turn(z, () => s.block(0.04, 0.04, 0.02, C.ink, { x: 0.035, y: -0.26, z: 0.05 }));
      });
  },
});

export const lobsterTrap = model('lobster-trap', {
  tags: ['trap', 'cage', 'fish', 'harbour', 'clutter'],
  solid: { w: 1, d: 0.6, h: 0.5 },
  build(s) {
    s.block(1.04, 0.07, 0.62, C.wood, { top: C.woodDark });
    const arch = (x: number, c: Color) => {
      const p = (i: number): V3 => [
        x,
        0.07 + Math.sin((i / 6) * PI) * 0.46,
        Math.cos((i / 6) * PI) * 0.29,
      ];
      for (let i = 0; i < 6; i++) s.beam(p(i), p(i + 1), 0.055, c);
    };
    for (const x of [-0.48, 0, 0.48]) arch(x, C.woodLight);
    for (let i = 0; i <= 6; i++)
      s.put(
        {
          y: 0.07 + Math.sin((i / 6) * PI) * 0.49,
          z: Math.cos((i / 6) * PI) * 0.32,
          tilt: -(i / 6) * PI,
        },
        () => s.block(1.04, 0.07, 0.03, i % 2 ? C.wood : 0xb98650, { y: -0.03 }),
      );
    // somebody is at home
    s.at(0.02, 0.07, 0, () => {
      s.at(0, 0.13, 0, () =>
        s.scaled([1.7, 0.8, 0.9], () => s.ball(0.14, C.red, { sides: 7, rings: 4 })),
      );
      for (const z of [-0.07, 0.07])
        s.at(0.22, 0.22, z, () => s.ball(0.035, C.ink, { sides: 5, rings: 3 }));
    });
    const claw = () => {
      s.pipe(
        [
          [0, 0, 0],
          [0.02, 0.06, 0.16],
        ],
        0.05,
        C.red,
        { sides: 5 },
      );
      s.put({ y: 0.07, z: 0.19, tilt: 0.5, scale: 1.15 }, () => {
        s.extrude(
          [
            [-0.08, 0],
            [0.02, 0],
            [-0.01, 0.13],
            [-0.1, 0.27],
            [-0.14, 0.12],
          ],
          0.08,
          C.red,
        );
        s.extrude(
          [
            [0.03, 0],
            [0.09, 0.03],
            [0.09, 0.15],
            [0.02, 0.24],
            [0.04, 0.12],
          ],
          0.07,
          C.coral,
        );
      });
    };
    s.put({ x: 0.24, y: 0.14, z: 0.2 }, claw);
    s.put({ x: -0.2, y: 0.12, z: 0.18, turn: -0.3 }, claw);
    // rope and float
    s.put({ x: -0.72, y: 0.11, z: 0.34 }, () => s.ball(0.12, C.yellow, { sides: 7, rings: 4 }));
    rope(s, [-0.5, 0.1, 0.1], [-0.68, 0.1, 0.3], 0.02, ROPE, 0.03, 2);
  },
});

// ---- pirates ------------------------------------------------------------------------------------

const SKULL = ['.#####.', '#######', '#..#..#', '#..#..#', '###.###', '.#####.', '.#.#.#.'];

/** a cheerful skull on both sides of a cloth in the x-y plane, its middle at the origin */
function skull(s: Sculpt, px: number, c: Color = C.white, z = 0.015) {
  for (const a of [0, PI])
    s.turn(a, () => s.at(0, -3.5 * px, 0, () => s.pixels(SKULL, px, { '#': c }, { z })));
}

export const pirateFlag = model('pirate-flag', {
  tags: ['flag', 'pirate', 'goal', 'capture', 'team'],
  solid: { r: 0.15, h: 2.9 },
  tint: 0x3a2a55,
  build(s, { rnd }) {
    s.rock(0.34, ROCK, rnd, { squash: 0.7, sides: 6 });
    s.pipe(
      [
        [0, 0, 0],
        [0.05, 1, 0],
        [-0.02, 2, 0],
        [0, 2.95, 0],
      ],
      0.055,
      C.wood,
      { sides: 5, r2: 0.045 },
    );
    s.at(0, 2.98, 0, () => s.ball(0.09, C.gold, { sides: 6, rings: 4 }));
  },
  // three strips, each swinging a little later; the skull is on the middle one
  parts: [0, 1, 2].map((i) => ({
    at: [0, 0, 0] as V3,
    motion: {
      kind: 'sway',
      axis: 'y',
      angle: 0.06 + i * 0.045,
      period: 1.7,
      phase: -i * 0.12,
    } as Motion,
    build(s: Sculpt, { tint }: BuildContext) {
      const [x0, x1] = [
        [0.03, 0.42],
        [0.4, 1.1],
        [1.08, 1.5],
      ][i];
      const c = tone(tint, i === 1 ? 1.12 : 0.95);
      const [y0, y1] = [1.86, 2.82];
      if (i < 2)
        s.sheet(
          [
            [x0, y0, 0],
            [x1, y0, 0],
            [x1, y1, 0],
            [x0, y1, 0],
          ],
          c,
          tone(c, 0.9),
        );
      else
        // the torn end
        for (let k = 0; k < 3; k++) {
          const h = (y1 - y0) / 3;
          s.sheet(
            [
              [x0, y0 + k * h, 0],
              [x1 - (k % 2) * 0.14, y0 + (k + 0.35) * h, 0],
              [x0, y0 + (k + 1) * h, 0],
            ],
            c,
            tone(c, 0.9),
          );
        }
      if (i === 1) s.at(0.74, 2.34, 0, () => skull(s, 0.095));
    },
  })),
});

export const pirateShip = model('pirate-ship', {
  tags: ['ship', 'boat', 'pirate', 'vehicle', 'water', 'landmark', 'sail'],
  solid: { w: 2.8, d: 8.4, h: 7 },
  tint: C.bone,
  build(s, { tint }) {
    const line = hull(s, {
      len: 8.2,
      w: 2.8,
      h: 1.3,
      keel: 0.45,
      floor: 0.95,
      bow: 0.55,
      stern: 0.35,
      back: 0.78,
      rake: 0.9,
      n: 8,
      c: C.woodDark,
      band: C.wood,
      rim: C.gold,
      inside: C.wood,
      deck: C.woodLight,
    });
    const outline = (t0: number, t1: number, k: number): V2[] => {
      const ts = [0, 0.5, 1].map((f) => t0 + (t1 - t0) * f);
      return [
        ...ts.map((t): V2 => [line.hw(t) * k, line.z(t)]),
        ...ts.reverse().map((t): V2 => [-line.hw(t) * k, line.z(t)]),
      ];
    };
    // the castle at the stern with the captain's windows, the low one at the bow
    prism(s, outline(0.005, 0.27, 0.95), 0.95, 2.35, C.wood, { top: C.woodLight, flare: 1.06 });
    prism(s, outline(0.79, 0.94, 0.82), 1.25, 1.95, C.wood, { top: C.woodLight });
    const back = line.z(0) - 0.16;
    s.put({ z: back + 0.04, turn: PI }, () => {
      s.block(1.9, 0.14, 0.12, C.gold, { y: 1.5 });
      s.block(1.9, 0.14, 0.12, C.gold, { y: 2.12 });
      for (const x of [-0.6, 0, 0.6]) {
        s.block(0.46, 0.5, 0.1, C.woodDark, { x, y: 1.63 });
        s.glow(() => s.panel(0.34, 0.38, 0xffcf6a, { x, y: 1.69, z: 0.056 }));
      }
    });
    // door of the cabin
    s.at(0, 0.97, line.z(0.27) + 0.02, () => {
      s.block(0.62, 1, 0.08, C.woodDark, { z: 0.03 });
      s.block(0.44, 0.85, 0.04, C.coral, { z: 0.08 });
    });
    // rails on both castles
    for (const [t0, t1, y] of [
      [0.02, 0.27, 2.35],
      [0.8, 0.93, 1.95],
    ])
      s.mirror(() => {
        for (const t of [t0, (t0 + t1) / 2, t1])
          s.block(0.09, 0.4, 0.09, C.woodDark, { x: line.hw(t) * 0.93, y, z: line.z(t) });
        s.beam(
          [line.hw(t0) * 0.93, y + 0.42, line.z(t0)],
          [line.hw(t1) * 0.93, y + 0.42, line.z(t1)],
          0.1,
          C.gold,
        );
      });
    // gun ports with guns
    for (const t of [0.36, 0.5, 0.64])
      s.mirror(() =>
        s.put({ x: line.hw(t) - 0.09, y: 0.62, z: line.z(t), turn: PI / 2 }, () => {
          s.block(0.44, 0.4, 0.1, C.coral, { y: -0.2 });
          s.block(0.3, 0.28, 0.12, C.ink, { y: -0.14 });
          s.cyl(0.105, 0.42, C.slate, { axis: 'z', sides: 6, cap: C.ink, base: false });
        }),
      );
    // masts, yards and sails
    const mast = (z: number, h: number, w: number, sails: [number, number, number][]) =>
      s.at(0, 0.9, z, () => {
        s.cyl(0.13, h, C.wood, { top: 0.08, sides: 7 });
        for (const [y, sh, k] of sails) {
          s.beam([-w * k * 0.56, y + sh, 0.16], [w * k * 0.56, y + sh, 0.16], 0.11, C.woodDark);
          s.at(0, y, 0.2, () =>
            squareSail(s, w * k, sh - 0.02, 0.42, [tint, tone(tint, 0.9)], { rows: 4 }),
          );
        }
      });
    mast(-0.55, 5.6, 2.9, [
      [1.05, 1.85, 1],
      [3.1, 1.35, 0.78],
    ]);
    mast(2.05, 4.7, 2.4, [
      [1.15, 1.6, 1],
      [2.95, 1.15, 0.76],
    ]);
    // the emblem on the big sail
    s.put({ y: 2.95, z: 0.13 }, () =>
      s.at(0, -0.35, 0, () => s.pixels(SKULL, 0.135, { '#': 0x3a2a55 }, { z: 0.02 })),
    );
    // the crow's nest
    s.at(0, 5.55, -0.55, () => s.cyl(0.26, 0.34, C.woodDark, { top: 0.36, sides: 8, cap: C.wood }));
    // bowsprit, jib and stays
    const bow = line.z(1);
    s.beam([0, 1.72, bow - 0.5], [0, 2.5, bow + 1.15], 0.12, C.wood);
    s.sheet(
      [
        [0.02, 2.45, bow + 0.95],
        [0.2, 2.35, 2.6],
        [0.02, 4.9, 2.3],
      ],
      tone(tint, 1.02),
    );
    for (const x of [-1, 1]) {
      s.beam([x * 1.3, 1.35, -1.1], [x * 0.1, 5.4, -0.58], 0.045, C.dark);
      s.beam([x * 1.3, 1.35, -0.2], [x * 0.1, 5.4, -0.52], 0.045, C.dark);
      s.beam([x * 1.12, 1.45, 1.6], [x * 0.1, 4.7, 2.02], 0.045, C.dark);
    }
    // lanterns at the stern
    for (const x of [-0.85, 0.85])
      s.at(x, 2.75, line.z(0) + 0.08, () => {
        s.cyl(0.04, 0.2, C.gold, { sides: 4 });
        s.glow(() => s.at(0, 0.2, 0, () => s.cyl(0.1, 0.2, 0xffe08a, { sides: 6 })));
        s.at(0, 0.4, 0, () => s.cyl(0.14, 0.12, C.gold, { top: 0.03, sides: 6 }));
      });
    // the wheel on the stern castle
    s.at(0, 2.35, -2.35, () => {
      s.block(0.14, 0.5, 0.14, C.woodDark);
      s.put({ y: 0.62, z: 0.1, tilt: PI / 2 }, () =>
        s.torus(0.24, 0.045, C.gold, { sides: 8, tube: 4, y: 0 }),
      );
    });
  },
  parts: [
    {
      at: [0, 6.45, -0.55],
      motion: { kind: 'sway', axis: 'y', angle: 0.22, period: 2 },
      build(s) {
        // the wind comes from behind, as in the sails
        s.turn(-PI / 2, () => {
          s.sheet(
            [
              [0.05, -0.45, 0],
              [1.15, -0.45, 0],
              [1.15, 0.45, 0],
              [0.05, 0.45, 0],
            ],
            0x3a2a55,
          );
          for (const y of [-0.45, 0])
            s.sheet(
              [
                [1.15, y, 0],
                [1.42, y + 0.22, 0],
                [1.15, y + 0.45, 0],
              ],
              0x3a2a55,
            );
          s.at(0.62, 0, 0, () => skull(s, 0.1));
        });
      },
    },
  ],
});

export const shipwreck = model('shipwreck', {
  tags: ['ship', 'wreck', 'pirate', 'ruin', 'beach', 'landmark', 'cover'],
  solid: { w: 2.4, d: 5, h: 2 },
  build(s, { rnd }) {
    const wood = [C.woodDark, 0x7d5238, 0x8c6448];
    s.put({ roll: -0.24, y: 0.02 }, () => {
      const L = 5.2;
      const width = (t: number) => 1.15 * Math.max(0.06, Math.sin((0.2 + t * 0.8) * PI) ** 0.75);
      const rib = (t: number, f: number): V3 => {
        const w = width(t);
        return [
          w * Math.sin(Math.min(1, f * 1.3) * (PI / 2)),
          0.1 + f ** 1.7 * (1.45 + t * 0.5),
          (t - 0.5) * L + (t > 0.85 ? f * 0.4 : 0),
        ];
      };
      s.beam([0, 0.08, -L / 2], [0, 0.08, L / 2], 0.2, C.woodDark);
      s.pipe(
        [
          [0, 0.05, L / 2 - 0.1],
          [0, 0.9, L / 2 + 0.2],
          [0, 2.05, L / 2 + 0.42],
        ],
        0.13,
        C.woodDark,
        { sides: 5 },
      );
      for (const side of [1, -1])
        s.scaled([side, 1, 1], () => {
          for (let i = 0; i < 7; i++) {
            const t = 0.04 + i * 0.145;
            const end = i < 3 ? 0.62 + rnd() * 0.38 : 0.95 + rnd() * 0.1;
            for (let k = 0; k < 4; k++)
              s.beam(
                rib(t, (k / 4) * end),
                rib(t, ((k + 1) / 4) * end),
                0.13,
                tone(0x9a7458, 1 - k * 0.03),
              );
          }
          // planks from the bow back, each one broken off somewhere
          for (let r = 0; r < 6; r++) {
            const [f0, f1] = [0.12 + r * 0.142, 0.12 + (r + 1) * 0.142 - 0.02];
            const from = [0.18, 0.4, 0.33, 0.55, 0.47, 0.64][(r + (side > 0 ? 0 : 2)) % 6];
            const n = 4;
            for (let i = 0; i < n; i++) {
              const [t0, t1] = [
                from + ((0.99 - from) * i) / n,
                from + ((0.99 - from) * (i + 1)) / n,
              ];
              if (side > 0 && r > 1 && r < 4 && i === 2) continue; // the hole
              const grow = (p: V3): V3 => [p[0] + 0.07, p[1], p[2]];
              const q = [rib(t0, f0), rib(t1, f0), rib(t1, f1), rib(t0, f1)].map(grow);
              const c = wood[(r + i) % 3];
              face(s, q, c, [0, 0.8, 0]);
              face(s, q, tone(c, 0.7), [0, 0.8, 0], true);
            }
          }
        });
      // what is left of the deck and the mast
      for (let i = 0; i < 4; i++)
        s.block(1.75 - i * 0.22, 0.07, 0.24, i % 2 ? C.woodLight : C.wood, {
          y: 1.12 + i * 0.05,
          z: 0.75 + i * 0.3,
        });
      s.put({ z: -0.35, y: 0.1, tilt: -0.22, roll: 0.12 }, () => {
        s.cyl(0.14, 2.9, C.wood, { top: 0.1, sides: 6, cap: C.woodLight });
        s.beam([-0.95, 2.1, 0.12], [0.75, 2.35, 0.12], 0.1, C.woodDark);
        // a rag of the sail
        s.sheet(
          [
            [-0.85, 1.25, 0.24],
            [-0.4, 0.95, 0.3],
            [-0.2, 2.18, 0.14],
            [-0.85, 2.09, 0.14],
          ],
          C.bone,
        );
        s.sheet(
          [
            [-0.2, 1.5, 0.28],
            [0.35, 1.2, 0.3],
            [0.6, 2.29, 0.14],
            [-0.2, 2.18, 0.14],
          ],
          tone(C.bone, 0.9),
        );
      });
    });
    for (const [x, z, r] of [
      [0.7, -1.2, 0.7],
      [-0.8, 0.4, 0.75],
      [0.85, 1.5, 0.6],
      [-0.3, -2.3, 0.6],
      [0, 2.4, 0.5],
    ])
      s.put({ x, z, turn: x }, () =>
        s.scaled([1.5, 0.22, 1.15], () => s.rock(r * 1.1, C.sand, rnd, { sides: 9, rough: 0.12 })),
      );
    s.put({ x: -1.45, z: -1.3, turn: 0.7, y: 0.04, roll: 0.06 }, () =>
      s.block(1, 0.08, 0.2, C.wood),
    );
  },
});

export const shipCannon = model('ship-cannon', {
  tags: ['cannon', 'weapon', 'pirate', 'fort', 'cover'],
  solid: { w: 0.9, d: 1.5, h: 0.9 },
  variants: 2,
  build(s, { variant }) {
    const [c, ring] = variant ? [C.gold, C.yellow] : [C.coal, C.slate];
    // the carriage: two stepped cheeks on four small wheels
    s.mirror(() => {
      s.block(0.13, 0.26, 1.05, C.wood, { x: 0.27, y: 0.16, z: -0.12, top: C.woodLight });
      s.block(0.13, 0.17, 0.62, C.wood, { x: 0.27, y: 0.42, z: 0.09, top: C.woodLight });
      for (const z of [-0.45, 0.22]) {
        s.at(0.34, 0.18, z, () => s.cyl(0.18, 0.11, C.woodDark, { axis: 'x', sides: 9 }));
        s.at(0.45, 0.18, z, () => s.cyl(0.06, 0.04, C.steel, { axis: 'x', sides: 6 }));
      }
    });
    s.block(0.46, 0.12, 0.9, C.woodDark, { y: 0.17, z: -0.12 });
    s.put({ y: 0.66, z: 0.05, tilt: PI / 2 - 0.12 }, () => {
      s.lathe(
        [
          [0, -0.72],
          [0.09, -0.68],
          [0.06, -0.58],
          [0.23, -0.5],
          [0.21, 0.1],
          [0.155, 0.78],
          [0.205, 0.82],
          [0.205, 0.93],
        ],
        c,
        { sides: 10, cap: C.ink },
      );
      for (const y of [-0.42, 0.06, 0.45])
        s.at(0, y, 0, () => s.cyl(0.245 - Math.max(0, y) * 0.12, 0.08, ring, { sides: 10 }));
      s.at(-0.3, 0.02, 0, () => s.cyl(0.07, 0.6, ring, { axis: 'x', sides: 6 }));
    });
    // the fuse
    s.beam([0, 0.8, -0.36], [0.06, 0.98, -0.42], 0.035, ROPE);
  },
  parts: [
    {
      at: [0.06, 1, -0.42],
      motion: { kind: 'pulse', amount: 0.3, period: 0.35 },
      build: (s) => s.glow(() => s.ball(0.055, C.orange, { sides: 5, rings: 3 })),
    },
  ],
});

export const cannonballs = model('cannonballs', {
  tags: ['ammo', 'pirate', 'fort', 'pickup', 'clutter'],
  solid: { r: 0.4, h: 0.7 },
  build(s) {
    const r = 0.17;
    s.ring(3, 0.37, () => s.block(1.3, 0.1, 0.09, C.wood, { top: C.woodLight }));
    for (const [k, n] of [3, 2, 1].entries())
      for (let i = 0; i < n; i++)
        for (let j = 0; j < n - i; j++)
          s.at(
            (j - (n - 1 - i) / 2) * 2 * r,
            r + 0.02 + k * r * 1.633,
            ((n - 1) / 3 - i) * r * 1.732,
            () => {
              s.ball(r, (i + j + k) % 2 ? C.coal : 0x433f52, { sides: 7, rings: 5 });
            },
          );
  },
});

export const shipWheel = model('ship-wheel', {
  tags: ['wheel', 'helm', 'pirate', 'ship', 'deco'],
  solid: { w: 1, d: 0.6, h: 1.6 },
  build(s) {
    s.block(0.8, 0.1, 0.62, C.woodDark, { bevel: 0.03 });
    s.at(0, 0.1, -0.12, () =>
      prism(
        s,
        [
          [-0.2, 0.16],
          [-0.2, -0.16],
          [0.2, -0.16],
          [0.2, 0.16],
        ],
        0,
        1.05,
        C.wood,
        { flare: 0.7 },
      ),
    );
    s.block(0.36, 0.09, 0.3, C.gold, { y: 1.13, z: -0.12, top: C.yellow });
    s.at(0, 0.98, -0.02, () => s.cyl(0.08, 0.16, C.gold, { axis: 'z', sides: 7 }));
  },
  parts: [
    {
      at: [0, 0.98, 0.17],
      motion: { kind: 'sway', axis: 'z', angle: 0.7, period: 5 },
      build(s) {
        s.put({ tilt: PI / 2 }, () => s.torus(0.42, 0.06, C.wood, { sides: 12, tube: 5, y: 0 }));
        for (let i = 0; i < 4; i++)
          s.roll((i * PI) / 4 + 0.2, () => {
            s.block(0.055, 1.3, 0.055, i ? C.woodLight : C.coral, { y: -0.65 });
          });
        for (let i = 0; i < 8; i++)
          s.roll((i * PI) / 4 + 0.2, () =>
            s.block(0.09, 0.16, 0.09, i ? C.woodLight : C.red, { y: 0.55 }),
          );
        s.at(0, 0, -0.06, () => s.cyl(0.13, 0.13, C.gold, { axis: 'z', sides: 8, cap: C.yellow }));
      },
    },
  ],
});

export const treasureMark = model('treasure-mark', {
  tags: ['x', 'treasure', 'pirate', 'goal', 'target', 'marker', 'floor'],
  variants: 2,
  tint: C.red,
  // 0 the X on the ground, 1 somebody dug already: a hole and a spade
  build(s, { variant, tint, rnd }) {
    if (variant === 0) {
      s.ground = false; // too flat for a contact shadow
      s.put({ turn: PI / 4 + 0.06 }, () => s.block(0.28, 0.05, 1.5, tint));
      s.put({ turn: -PI / 4 }, () =>
        s.block(0.28, 0.075, 1.5, tone(tint, 1.1), { top: tone(tint, 1.12) }),
      );
      // the last dashes of the way on the map
      for (let i = 0; i < 3; i++)
        s.put({ x: -0.75 - i * 0.36, z: 0.62 + i * 0.12, turn: PI / 2 - 0.35 }, () =>
          s.block(0.11, 0.04, 0.24, C.woodDark),
        );
      return;
    }
    s.lathe(
      [
        [0.95, 0],
        [0.7, 0.2],
        [0.55, 0.16],
        [0.42, 0.03],
      ],
      [C.sand, WET, C.dirt],
      { sides: 11, cap: C.woodDark },
    );
    s.at(0.95, 0, -0.35, () => s.scaled([1, 0.75, 1], () => s.rock(0.5, WET, rnd, { sides: 7 })));
    s.put({ x: 0.95, y: 0.24, z: -0.3, roll: -0.25, tilt: 0.1 }, () => {
      s.block(0.24, 0.3, 0.05, C.steel);
      s.at(0, 0.28, 0, () => s.cyl(0.035, 0.75, C.woodLight, { sides: 5 }));
      s.block(0.26, 0.07, 0.07, C.wood, { y: 1.02 });
    });
    s.put({ x: -0.75, y: 0.08, z: 0.72, turn: 0.7, roll: 0.3, tilt: 0.2 }, () => {
      s.block(0.12, 0.04, 0.6, tint);
      s.turn(PI / 2, () => s.block(0.12, 0.055, 0.6, tone(tint, 1.1)));
    });
  },
});

export const buriedChest = model('buried-chest', {
  tags: ['treasure', 'chest', 'loot', 'pirate', 'reward', 'beach'],
  solid: { r: 0.7, h: 1 },
  build(s, c) {
    s.put({ y: 0.12, tilt: -0.18, roll: 0.14 }, () => chest.build(s, { ...c, variant: 1 }));
    s.at(0, 0, 0.1, () =>
      s.scaled([1.25, 0.42, 0.95], () => s.rock(0.85, C.sand, c.rnd, { sides: 10, rough: 0.1 })),
    );
    s.at(-0.55, 0, -0.3, () => s.scaled([1, 0.6, 1], () => s.rock(0.4, WET, c.rnd, { sides: 7 })));
    // coins and a pearl necklace have rolled out
    for (const [x, z, y, t] of [
      [0.55, 0.72, 0.06, 0.3],
      [0.86, 0.5, 0.05, -0.4],
      [0.2, 0.86, 0.05, 0.1],
      [-0.4, 0.84, 0.04, 0.5],
      [0.95, 0.85, 0.02, 0.2],
    ])
      s.put({ x, y, z, tilt: t }, () =>
        s.cyl(0.09, 0.035, x > 0.5 ? C.yellow : C.gold, { sides: 8 }),
      );
    for (let i = 0; i < 6; i++)
      s.at(-0.85 + i * 0.09, 0.09 - Math.abs(i - 2) * 0.01, 0.55 + Math.sin(i) * 0.07, () =>
        s.ball(0.05, C.white, { sides: 5, rings: 3 }),
      );
  },
});

export const messageBottle = model('message-bottle', {
  tags: ['bottle', 'letter', 'pickup', 'hint', 'beach', 'castaway'],
  build(s, { rnd }) {
    s.scaled([1.25, 0.35, 0.9], () => s.rock(0.36, C.sand, rnd, { sides: 8, rough: 0.12 }));
    s.put({ x: 0.2, y: 0.12, z: 0.02, roll: 1.05, turn: 0.25 }, () => {
      const g = 0x57c9b0;
      // the letter shows through the glass
      s.lathe(
        [
          [0.12, 0],
          [0.15, 0.03],
          [0.15, 0.1],
          [0.15, 0.34],
          [0.14, 0.4],
          [0.06, 0.52],
          [0.055, 0.64],
          [0.08, 0.65],
          [0.08, 0.7],
        ],
        [g, g, C.bone, g, tone(g, 1.15), g, tone(g, 1.2), tone(g, 1.2)],
        { sides: 8 },
      );
      s.at(0, 0.16, 0, () => s.cyl(0.158, 0.05, C.coral, { sides: 8 }));
      s.at(0, 0.69, 0, () => s.cyl(0.05, 0.1, C.woodLight, { top: 0.06, sides: 6 }));
    });
  },
});

// ---- rock and fire ------------------------------------------------------------------------------

export const skullRock = model('skull-rock', {
  tags: ['rock', 'cave', 'pirate', 'landmark', 'secret'],
  solid: { r: 1.9, h: 3.6 },
  build(s, { rnd }) {
    const c = 0xa8a0ba;
    crag(
      s,
      [
        [2.3, -0.1],
        [2.1, 0.35],
        [1.55, 0.6],
      ],
      () => ROCK,
      rnd,
      { sides: 11, cap: ROCK, roughY: 0.3 },
    );
    // the skull: a big round head that narrows to the jaw
    s.at(0, 0, -0.15, () => {
      crag(
        s,
        [
          [1.05, 0.4],
          [1.2, 1],
          [1.62, 1.55],
          [1.8, 2.2],
          [1.62, 2.95],
          [1.05, 3.45],
        ],
        (k) => tone(c, 0.9 + k * 0.05),
        rnd,
        { sides: 12, rough: 0.05, roughY: 0.25, cap: tone(c, 1.18), sz: 0.95 },
      );
    });
    for (const x of [-1, 1]) {
      // eye sockets under a heavy brow, a light deep inside
      s.at(x * 0.66, 2.02, 1.2, () => {
        s.scaled([1, 1.05, 0.7], () => s.ball(0.5, C.dark, { sides: 9, rings: 6 }));
        s.glow(() => s.at(0, -0.02, 0.35, () => s.ball(0.12, C.teal, { sides: 6, rings: 4 })));
      });
      s.put({ x: x * 0.68, y: 2.42, z: 1.36, roll: x * 0.2, turn: x * 0.35 }, () =>
        s.block(1.05, 0.28, 0.5, tone(c, 1.12), { bevel: 0.1 }),
      );
      s.put({ x: x * 1.12, y: 1.28, z: 0.9, turn: x * 0.65 }, () =>
        s.block(0.72, 0.34, 0.5, tone(c, 1.06), { bevel: 0.12 }),
      );
    }
    s.put({ y: 1.42, z: 1.48 }, () =>
      s.extrude(
        [
          [-0.2, 0],
          [0.2, 0],
          [0, 0.42],
        ],
        0.24,
        C.dark,
      ),
    );
    // the mouth is a cave with teeth
    s.block(1.35, 0.85, 0.5, C.ink, { y: 0.38, z: 0.92 });
    for (let i = 0; i < 5; i++) {
      const x = (i - 2) * 0.275;
      s.put({ x, y: 1.32, z: 1.17 - Math.abs(i - 2) * 0.04 }, () =>
        s.block(0.23, 0.3, 0.17, C.bone, { y: i % 2 ? -0.36 : -0.32 }),
      );
      if (i !== 2)
        s.block(0.23, i % 2 ? 0.24 : 0.32, 0.17, tone(C.bone, 0.9), {
          x,
          y: 0.36,
          z: 1.2 - Math.abs(i - 2) * 0.04,
        });
    }
    // green on top
    s.at(-0.3, 3.38, -0.2, () =>
      s.scaled([1.2, 0.3, 1], () => s.rock(0.85, C.leaf, rnd, { sides: 8 })),
    );
    for (let i = 0; i < 6; i++)
      s.put({ x: 0.45, y: 3.45, z: 0, turn: i * 1.05 }, () =>
        frond(s, C.grass, { len: 0.75, w: 0.18, a0: 0.9, a1: -0.8, n: 3 }),
      );
    for (const [x, z, h] of [
      [-0.95, 1.12, 0.9],
      [-1.5, 0.45, 1.2],
    ])
      s.pipe(
        [
          [x * 0.85, 3.2, z * 0.8],
          [x * 1.12, 2.9, z * 1.15],
          [x * 1.18, 3 - h, z * 1.22],
        ],
        0.055,
        C.moss,
        { sides: 4 },
      );
  },
});

export const volcano = model('volcano', {
  tags: ['mountain', 'lava', 'landmark', 'danger', 'jungle'],
  solid: { r: 3.6, h: 4.6 },
  build(s, { rnd }) {
    const rock = 0x6a5470;
    const p = crag(
      s,
      [
        [4, 0],
        [3.55, 0.45],
        [2.95, 1.15],
        [2.3, 2.1],
        [1.75, 3.1],
        [1.4, 4.1],
        [1.28, 4.55],
        [0.95, 4.45],
        [0.85, 3.95],
      ],
      (k, i) =>
        k === 0
          ? 0x5fae3c
          : k === 1
            ? i % 3
              ? C.leaf
              : 0x4f8a3a
            : k === 2
              ? i % 4
                ? tone(rock, 1.05)
                : C.moss
              : k < 6
                ? tone(rock, 1.05 - (k - 3) * 0.13)
                : 0x3a2a3c,
      rnd,
      { sides: 13, rough: 0.075, roughY: 0.35 },
    );
    s.glow(() => {
      s.at(0, 4.12, 0, () => s.put({ tilt: -PI / 2 }, () => s.disc(0.95, C.lava, { sides: 11 })));
      s.at(0, 4.15, 0, () => s.put({ tilt: -PI / 2 }, () => s.disc(0.5, C.yellow, { sides: 7 })));
      // rivers of lava, one of them down to the sea
      const col = (k: number) =>
        [C.orange, C.orange, C.orange, C.lava, C.orange, C.lava, C.yellow, C.lava][k];
      stream(s, p, 0, (k) => [0.95, 0.75, 0.6, 0.55, 0.45, 0.5, 0.6, 0.5, 0.4][k], col, {
        lift: 0.09,
      });
      stream(s, p, 4, (k) => [0.6, 0.6, 0.35, 0.5, 0.42, 0.45, 0.5, 0.4, 0.4][k], col, {
        from: 2,
        lift: 0.09,
      });
      stream(s, p, 9, (k) => [0.6, 0.6, 0.35, 0.3, 0.4, 0.45, 0.5, 0.4, 0.4][k], col, {
        from: 3,
        lift: 0.09,
      });
    });
    // bushes at the foot
    for (let i = 0; i < 9; i++) {
      const a = 0.75 + i * 0.62;
      const r = 3.35 + rnd() * 0.3;
      blob(
        s,
        Math.sin(a) * r,
        0.62,
        Math.cos(a) * r,
        0.42,
        0.36,
        0.42,
        rgb(i % 2 ? C.leaf : PALM),
        rnd,
        { seg: 6, rings: 2 },
      );
    }
  },
  parts: [0, 1, 2].map((i) => ({
    at: [
      [0.1, 5.2, 0],
      [0.45, 5.9, -0.1],
      [0.15, 6.6, 0.05],
    ][i] as V3,
    motion: [
      { kind: 'bob', height: 0.16, period: 3.4 + i * 0.7, phase: i * 0.3 },
      { kind: 'pulse', amount: 0.09, period: 2.7 + i * 0.5, phase: i * 0.4 },
    ] as Motion[],
    build(s: Sculpt, { rnd }: BuildContext) {
      const r = [0.62, 0.5, 0.36][i];
      blob(s, 0, 0, 0, r, r * 0.85, r, rgb([0x8a7a98, 0xa99bb8, 0xc6bcd2][i]), rnd, {
        seg: 7,
        rings: 3,
      });
      blob(
        s,
        r * 0.7,
        -r * 0.25,
        r * 0.2,
        r * 0.6,
        r * 0.5,
        r * 0.6,
        rgb([0x7a6a8a, 0x998aaa, 0xb8accb][i]),
        rnd,
        { seg: 6, rings: 2 },
      );
    },
  })),
});

export const waterfallRock = model('waterfall-rock', {
  tags: ['rock', 'waterfall', 'water', 'cliff', 'landmark', 'jungle'],
  solid: { w: 3.4, d: 2.4, h: 2.9 },
  build(s, { rnd }) {
    const water = 0x4cc0f0;
    s.at(0, 0, -0.5, () => {
      crag(
        s,
        [
          [1.95, -0.1],
          [1.8, 0.8],
          [1.72, 1.7],
          [1.62, 2.45],
          [1.5, 2.75],
        ],
        (k) => (k === 3 ? C.leaf : tone(ROCK, 0.92 + k * 0.07)),
        rnd,
        { sides: 11, rough: 0.08, sz: 0.72, cap: C.grass, roughY: 0.3 },
      );
      // a second, higher step at the back
      s.at(-0.65, 2.6, -0.4, () =>
        crag(
          s,
          [
            [0.95, 0],
            [0.85, 0.55],
            [0.7, 0.75],
          ],
          (k) => (k ? C.leaf : ROCK),
          rnd,
          { sides: 8, sz: 0.75, cap: C.grass, roughY: 0.2 },
        ),
      );
    });
    // the water comes over the edge and falls into a pool
    const line: V2[] = [
      [2.84, -0.6],
      [2.88, 0.55],
      [2.62, 0.86],
      [1.4, 1.02],
      [0.12, 1.1],
    ];
    const w = [0.32, 0.4, 0.46, 0.5, 0.56];
    for (let i = 0; i + 1 < line.length; i++) {
      const [[y0, z0], [y1, z1]] = [line[i], line[i + 1]];
      const q = (x: number, y: number, z: number): V3 => [x, y, z];
      s.poly(
        [q(-w[i], y0, z0), q(-w[i + 1], y1, z1), q(w[i + 1], y1, z1), q(w[i], y0, z0)],
        tone(i ? water : 0x7fdcff, 1),
      );
      for (const x of [-1, 1])
        face(
          s,
          [
            q(x * w[i], y0, z0),
            q(x * w[i + 1], y1, z1),
            q(x * w[i + 1], y1 - 0.1, z1 - 0.4),
            q(x * w[i], y0 - 0.12, z0 - 0.4),
          ],
          tone(water, 0.8),
          [0, y0, z0],
        );
    }
    s.at(0.12, 2.66, -0.78, () =>
      s.scaled([1.5, 1, 1], () => s.rock(0.36, ROCK, rnd, { sides: 6 })),
    );
    s.at(0, 0, 1.45, () => {
      s.cyl(1.05, 0.12, C.water, { sides: 11, cap: water });
      s.ring(
        9,
        1.12,
        (i) => s.rock(0.26 + (i % 3) * 0.05, i % 2 ? ROCK : tone(ROCK, 1.12), rnd, { sides: 6 }),
        0.52,
      );
    });
    for (const [x, y, z] of [
      [-1.5, 0, 0.85],
      [1.55, 0, 0.75],
      [1.05, 2.75, -0.3],
    ])
      s.at(x, y, z, () => {
        for (let i = 0; i < 6; i++)
          s.turn(i * 1.05 + x, () =>
            frond(s, i % 2 ? C.leaf : PALM, { len: 0.65, w: 0.16, a0: 1.1, a1: -0.6, n: 3 }),
          );
      });
    for (const [x, y] of [
      [-0.95, 1.4],
      [0.95, 1.1],
    ])
      s.pipe(
        [
          [x, 2.75, 0.62],
          [x * 1.05, 2.4, 0.86],
          [x * 1.05, y, 0.92],
        ],
        0.06,
        C.moss,
        { sides: 4 },
      );
  },
  parts: [
    // streaks that light up one after the other: they seem to fall
    ...[0, 1, 2].map((j) => ({
      at: [0, 0, 0] as V3,
      motion: { kind: 'blink', period: 0.6, on: 1 / 3, phase: -j / 3 } as Motion,
      build(s: Sculpt) {
        for (let i = 0; i < 6; i++) {
          const y = 0.25 + ((((i * 0.83 - j * 0.28) % 2.25) + 2.25) % 2.25);
          const z = 1.13 - (y > 1.4 ? ((y - 1.4) / 1.22) * 0.16 : ((y - 0.12) / 1.28) * 0.08);
          s.panel(0.09, 0.34, C.foam, {
            x: [-0.32, 0.12, 0.34, -0.12, -0.26, 0.24][i],
            y: y - 0.1,
            z: z + 0.03,
          });
        }
      },
    })),
    ...[0, 1].map((j) => ({
      at: [j ? 0.3 : -0.3, 0.16, 1.2] as V3,
      motion: { kind: 'pulse', amount: 0.14, period: 0.8, phase: j * 0.5 } as Motion,
      build(s: Sculpt) {
        for (const [x, z, r] of [
          [0, 0, 0.2],
          [0.22, 0.1, 0.13],
          [-0.18, 0.12, 0.14],
        ])
          s.at(x, 0, z, () => s.ball(r, C.foam, { sides: 7, rings: 4, squash: 0.7 }));
      },
    })),
  ],
});

export const rockArch = model('rock-arch', {
  tags: ['rock', 'arch', 'gate', 'sea', 'landmark', 'checkpoint'],
  variants: 2,
  // open below: 2.2 m wide and 2 m high; no `solid`, the feet are at x = ±1.75
  build(s, { rnd, variant }) {
    const c = variant ? 0xd09a6a : ROCK;
    const pts: V2[] = [
      [-1.95, -0.25],
      [-1.85, 0.7],
      [-1.6, 1.7],
      [-0.95, 2.45],
      [0, 2.75],
      [0.95, 2.55],
      [1.55, 1.8],
      [1.75, 0.8],
      [1.8, -0.25],
    ];
    rockTube(
      s,
      pts,
      [0.85, 0.66, 0.62, 0.6, 0.52, 0.56, 0.56, 0.6, 0.78],
      (up, y) => (up > 0.55 && y > 1.9 ? C.leaf : tone(c, y < 0.35 ? 0.8 : 0.95 + y * 0.06)),
      rnd,
      { sides: 8, depth: 1.05 },
    );
    for (const [x, z, r] of [
      [-2.35, 0.65, 0.42],
      [2.3, 0.5, 0.36],
      [1.5, -0.75, 0.4],
    ])
      s.at(x, -0.05, z, () => s.rock(r, tone(c, 0.92), rnd, { sides: 6 }));
    for (let i = 0; i < 5; i++)
      s.put({ x: -0.6, y: 3, z: 0.1, turn: i * 1.26 }, () =>
        frond(s, C.grass, { len: 0.6, w: 0.15, a0: 1, a1: -0.7, n: 3 }),
      );
  },
});

export const beachRocks = model('beach-rocks', {
  tags: ['rock', 'stone', 'sea', 'cliff', 'cover', 'clutter'],
  solid: { r: 0.75, h: 0.9 },
  variants: 3,
  // 0 a group, 1 a tide pool, 2 a sea stack (3 m)
  build(s, { variant, rnd }) {
    if (variant === 2) {
      crag(
        s,
        [
          [1.15, -0.2],
          [0.98, 0.35],
          [0.68, 1.1],
          [0.74, 1.8],
          [0.62, 2.5],
          [0.7, 2.75],
          [0.55, 2.95],
        ],
        (k) =>
          k === 0 ? 0x5f5a72 : k > 4 ? C.leaf : tone(k % 2 ? ROCK : 0xb09a9a, 0.95 + k * 0.03),
        rnd,
        { sides: 9, rough: 0.1, cap: C.grass },
      );
      s.at(0.95, -0.1, 0.5, () => s.rock(0.42, tone(ROCK, 0.9), rnd));
      s.at(-0.2, 2.9, 0, () => {
        for (let i = 0; i < 5; i++)
          s.turn(i * 1.26, () => frond(s, PALM, { len: 0.5, w: 0.13, a0: 1, a1: -0.7, n: 3 }));
      });
      return;
    }
    if (variant === 1) {
      s.ring(9, 0.78, (i) =>
        s.rock(0.27 + (i % 3) * 0.05, i % 2 ? ROCK : tone(ROCK, 1.1), rnd, {
          sides: 6,
          squash: 0.6,
        }),
      );
      s.cyl(0.72, 0.12, C.water, { sides: 9, cap: 0x4cc0f0 });
      s.put({ x: 0.1, y: 0.13, z: 0.12, turn: 0.3 }, () => star(s, 0.24, C.coral));
      s.put({ x: -0.25, y: 0.12, z: -0.18 }, () =>
        s.scaled([1, 0.7, 1], () => s.ball(0.1, C.violet, { sides: 7, rings: 4 })),
      );
      return;
    }
    s.rock(0.72, ROCK, rnd, { sides: 8, squash: 0.95 });
    s.at(0.72, 0, 0.32, () => s.rock(0.46, tone(ROCK, 1.1), rnd));
    s.at(-0.58, 0, 0.5, () => s.rock(0.36, tone(ROCK, 0.88), rnd, { sides: 6 }));
    s.at(0.15, 0, 0.85, () => s.rock(0.2, 0xb09a9a, rnd, { sides: 6 }));
    // seaweed and barnacles
    s.at(-0.15, 0.6, 0.35, () =>
      s.scaled([1, 0.4, 0.8], () => s.rock(0.3, C.moss, rnd, { sides: 6 })),
    );
    for (const [x, y, z] of [
      [0.62, 0.42, 0.68],
      [0.8, 0.36, 0.72],
      [0.72, 0.28, 0.8],
    ])
      s.at(x, y, z, () => s.ball(0.06, C.bone, { sides: 5, rings: 3 }));
  },
});

// ---- small things from the sea ------------------------------------------------------------------

/** a starfish on the ground: five ridged arms */
function star(s: Sculpt, r: number, c: Color) {
  for (let i = 0; i < 5; i++)
    s.turn((i / 5) * PI * 2, () => {
      const [k, h] = [r * 0.42, r * 0.34];
      const a = PI / 5;
      const top: V3 = [0, h, 0];
      const tip: V3 = [0, r * 0.06, r];
      for (const x of [-1, 1]) {
        const dent: V3 = [Math.sin(a) * k * x, 0.005, Math.cos(a) * k];
        face(s, [top, tip, dent], tone(c, x > 0 ? 1.08 : 0.86), [0, -1, r * 0.3]);
      }
      for (const f of [0.35, 0.62])
        s.at(0, h * (1 - f) + 0.01, r * f, () =>
          s.scaled([1, 0.5, 1], () => s.ball(r * 0.075, tone(c, 1.35), { sides: 5, rings: 3 })),
        );
    });
}

export const starfish = model('starfish', {
  tags: ['sea', 'beach', 'animal', 'pickup', 'clutter'],
  tint: C.orange,
  build(s, { tint, rnd }) {
    s.ground = false; // too flat for a contact shadow
    s.turn(rnd() * 1.2, () => star(s, 0.36, tint));
  },
});

export const seaShell = model('sea-shell', {
  tags: ['shell', 'beach', 'sea', 'pickup', 'clutter'],
  variants: 2,
  tint: C.coral,
  build(s, { variant, tint }) {
    if (variant === 1) {
      // a snail's shell: whorls that get smaller, an opening
      s.put({ y: 0.15, x: 0.16, roll: 1.25, turn: -0.5 }, () => {
        let y = -0.05;
        for (let i = 0; i < 6; i++) {
          const r = 0.17 * 0.76 ** i;
          s.lathe(
            [
              [r * 0.72, y],
              [r, y + r * 0.42],
              [r * 0.7, y + r * 0.95],
            ],
            i % 2 ? tone(tint, 1.1) : C.bone,
            { sides: 8, phase: i * 0.4 },
          );
          y += r * 0.82;
        }
        s.put({ x: 0.02, y: 0.02, z: 0.13, turn: 0.3 }, () =>
          s.scaled([0.8, 1.25, 1], () => s.disc(0.1, 0xffc0b0, { sides: 8, z: 0.02 })),
        );
      });
      return;
    }
    // a scallop leaning in the sand: ribs like a fan
    s.scaled([1.2, 0.3, 0.8], () => s.dome(0.3, C.sand, { sides: 8, rings: 2 }));
    s.put({ y: 0.04, z: 0.08, tilt: -0.5 }, () => {
      const n = 7;
      for (let i = 0; i < n; i++) {
        const edge = (k: number, r: number, z: number): V3 => {
          const a = ((k / n) * 2 - 1) * 1.15;
          return [Math.sin(a) * r, Math.cos(a) * r, z];
        };
        const c = i % 2 ? C.white : tint;
        const mid = [edge(i, 0.26, 0.1), edge(i + 1, 0.26, 0.1)];
        const far = [
          edge(i + 0.08, 0.45, 0.02),
          edge(i + 0.5, 0.5, 0.05),
          edge(i + 0.92, 0.45, 0.02),
        ];
        s.sheet([[0, 0, 0.02], mid[1], mid[0]], tone(c, 0.9), tone(c, 0.7));
        s.sheet([mid[0], mid[1], far[2], far[1], far[0]], c, tone(c, 0.7));
      }
      s.block(0.24, 0.09, 0.07, tone(tint, 0.8), { y: -0.02, z: 0.02 });
    });
  },
});

/** one half of a clam, hinged at the origin, open upwards, towards +z */
function valve(s: Sculpt, r: number, c: Color, inside: Color) {
  const n = 10;
  const p = (i: number, f: number, y: number): V3 => {
    const a = ((i / n) * 2 - 1) * 1.45;
    return [
      Math.sin(a) * r * 0.62 * f,
      y,
      r * 0.52 + Math.cos(a) * r * 0.5 * f - (1 - f) * 0.02 - 0.02,
    ];
  };
  const mid: V3 = [0, 0, r * 0.5];
  for (let i = 0; i < n; i++) {
    // fluted: every second corner of the edge is higher and further out
    const [a, b] = [i % 2 ? 1 : 0, i % 2 ? 0 : 1];
    const rim = (k: number, up: number) => p(k, 1 + up * 0.12, 0.02 + up * 0.13);
    const low = (k: number, up: number) => p(k, 0.72 + up * 0.08, -0.2 + up * 0.03);
    const wall: V3[] = [low(i, a), low(i + 1, b), rim(i + 1, b), rim(i, a)];
    const col = tone(c, i % 2 ? 0.88 : 1.06);
    face(s, wall, col, [0, 0.1, r * 0.5]);
    face(
      s,
      wall.map(([x, y, z]): V3 => [x * 0.95, y + 0.02, mid[2] + (z - mid[2]) * 0.95]),
      tone(inside, i % 2 ? 0.92 : 1),
      [0, 0.1, r * 0.5],
      true,
    );
    const foot: V3[] = [low(i, a), low(i + 1, b), [0, -0.27, r * 0.35]];
    face(s, foot, tone(col, 0.8), [0, 9, 0]);
    face(
      s,
      foot.map(([x, y, z]): V3 => [x, y + 0.03, z]),
      tone(inside, 0.85),
      [0, -9, 0],
    );
  }
  // the straight side at the hinge
  const [e, f] = [p(0, 0.72, -0.2), p(n, 0.72, -0.2)];
  const [g, h] = [p(0, 1, 0.02), p(n, 1, 0.02)];
  face(s, [e, f, h, g], tone(c, 0.8), mid);
  face(
    s,
    [e, f, h, g].map(([x, y, z]): V3 => [x, y, z + 0.02]),
    tone(inside, 0.8),
    mid,
    true,
  );
}

export const pearlClam = model('pearl-clam', {
  tags: ['shell', 'pearl', 'treasure', 'sea', 'reward', 'trap'],
  solid: { r: 0.45, h: 0.7 },
  tint: 0x9a6ae0,
  build(s, { tint, rnd }) {
    s.scaled([1.3, 0.25, 1.05], () => s.rock(0.62, C.sand, rnd, { sides: 9 }));
    s.at(0, 0.3, -0.42, () => valve(s, 1, tint, 0xffb8d0));
    s.glow(() => s.at(0, 0.27, 0.06, () => s.ball(0.17, 0xfff6ff, { sides: 9, rings: 6 })));
  },
  parts: [
    {
      at: [0, 0.34, -0.42],
      motion: { kind: 'sway', axis: 'x', angle: 0.16, period: 4 },
      build: (s, { tint }) =>
        s.tilt(-0.75, () => s.scaled([1, -1, 1], () => valve(s, 1, tone(tint, 1.1), 0xffc8dc))),
    },
  ],
});

export const coral = model('coral', {
  tags: ['reef', 'sea', 'underwater', 'plant', 'deco'],
  solid: { r: 0.35, h: 0.9 },
  variants: 3,
  tint: C.coral,
  // 0 branches, 1 a fan, 2 tubes (shining inside)
  build(s, { variant, tint, rnd, range }) {
    s.scaled([1, 0.5, 1], () => s.rock(0.42, ROCK, rnd, { sides: 7 }));
    if (variant === 1) {
      // a flat fan, branching twice
      const limb = (x: number, y: number, a: number, len: number, r: number, deep: number) => {
        const to: V3 = [x + Math.sin(a) * len, y + Math.cos(a) * len, (rnd() - 0.5) * 0.08];
        s.along([x, y, 0], to, (l) =>
          s.cyl(r, l + 0.02, deep ? tint : tone(tint, 1.25), { top: r * 0.8, sides: 5 }),
        );
        if (deep)
          for (const k of deep > 2 ? [-0.62, 0, 0.62] : [-0.36, 0.36])
            limb(to[0], to[1], a + k, len * 0.8, r * 0.78, deep - 1);
      };
      s.at(0, 0.1, 0, () => limb(0, 0, 0, 0.3, 0.09, 3));
      return;
    }
    if (variant === 2) {
      for (const [x, z, r, h] of [
        [0, -0.06, 0.15, 0.95],
        [0.25, 0.06, 0.12, 0.66],
        [-0.24, 0.05, 0.13, 0.74],
        [0.04, 0.24, 0.1, 0.46],
        [-0.14, -0.24, 0.1, 0.55],
      ])
        s.put({ x, z, y: 0.08, roll: -x * 0.5, tilt: z * 0.5 }, () => {
          s.lathe(
            [
              [r * 0.7, 0],
              [r * 0.85, h * 0.7],
              [r * 1.2, h],
              [r * 0.8, h + 0.02],
              [r * 0.7, h - 0.12],
            ],
            [tone(tint, 0.85), tint, tone(tint, 1.3), C.dark],
            { sides: 7, cap: false },
          );
          s.glow(() =>
            s.at(0, h - 0.05, 0, () =>
              s.put({ tilt: -PI / 2 }, () => s.disc(r * 0.72, C.teal, { sides: 7 })),
            ),
          );
        });
      return;
    }
    for (let i = 0; i < 6; i++) {
      const out = i ? range(0.28, 0.5) : 0;
      s.turn(i * 1.257 + rnd() * 0.4, () => {
        const h = range(0.55, 0.75) + (i ? 0 : 0.25);
        s.pipe(
          [
            [0, 0.12, 0.04],
            [0.04, h * 0.55, out * 0.6],
            [0, h, out],
          ],
          0.09,
          tint,
          { sides: 5, r2: 0.055 },
        );
        s.at(0, h, out, () => s.ball(0.075, tone(tint, 1.3), { sides: 5, rings: 4 }));
        s.along([0.04, h * 0.5, out * 0.55], [0.22, h * 0.86, out * 0.6], (l) =>
          s.cyl(0.055, l, tint, { sides: 5, top: 0.045 }),
        );
        s.at(0.22, h * 0.87, out * 0.6, () =>
          s.ball(0.06, tone(tint, 1.3), { sides: 5, rings: 3 }),
        );
      });
    }
  },
});

export const beachCrab = model('beach-crab', {
  tags: ['animal', 'crab', 'beach', 'enemy', 'critter'],
  solid: { r: 0.35, h: 0.45 },
  tint: C.red,
  build(s, { tint }) {
    s.at(0, 0.23, 0, () =>
      s.scaled([1.35, 0.72, 1], () => s.ball(0.24, tint, { sides: 9, rings: 5 })),
    );
    s.at(0, 0.2, 0, () =>
      s.scaled([1.25, 0.5, 0.95], () => s.ball(0.24, C.bone, { sides: 9, rings: 4 })),
    );
    s.mirror(() => {
      for (let i = 0; i < 3; i++)
        s.pipe(
          [
            [0.24, 0.2, 0.08 - i * 0.12],
            [0.42, 0.25, 0.1 - i * 0.17],
            [0.5, 0, 0.13 - i * 0.2],
          ],
          0.036,
          tone(tint, 0.82),
          { sides: 4 },
        );
      s.at(0.09, 0.34, 0.14, () => {
        s.cyl(0.028, 0.13, tint, { sides: 4 });
        s.at(0, 0.17, 0, () => s.ball(0.07, C.white, { sides: 6, rings: 4 }));
        s.block(0.055, 0.07, 0.03, C.ink, { y: 0.135, z: 0.065 });
      });
    });
    s.block(0.16, 0.035, 0.03, C.ink, { y: 0.21, z: 0.232 });
  },
  // the claws wave
  parts: [1, -1].map((side) => ({
    at: [side * 0.3, 0.24, 0.12] as V3,
    motion: {
      kind: 'sway',
      axis: 'z',
      angle: 0.25,
      period: 1.3,
      phase: side > 0 ? 0 : 0.5,
    } as Motion,
    build(s: Sculpt, { tint }: BuildContext) {
      s.scaled([side, 1, 1], () => {
        s.pipe(
          [
            [0, 0, 0],
            [0.16, 0.06, 0.1],
            [0.2, 0.2, 0.14],
          ],
          0.045,
          tone(tint, 0.85),
          { sides: 5 },
        );
        s.put({ x: 0.2, y: 0.2, z: 0.14 }, () => {
          s.extrude(
            [
              [-0.03, -0.02],
              [0.08, 0],
              [0.13, 0.13],
              [0.07, 0.27],
              [0.05, 0.13],
            ],
            0.1,
            tone(tint, 1.1),
          );
          s.extrude(
            [
              [-0.04, 0],
              [0.03, 0.04],
              [0.0, 0.13],
              [-0.01, 0.23],
              [-0.09, 0.12],
            ],
            0.09,
            tone(tint, 1.1),
          );
        });
      });
    },
  })),
});

export const circlingShark = model('circling-shark', {
  tags: ['animal', 'shark', 'water', 'danger', 'enemy'],
  build() {},
  // swims in a circle of 1.2 m around its place, half a turn in 3 s
  parts: [
    {
      motion: [
        { kind: 'spin', speed: 1 },
        { kind: 'bob', height: 0.05, period: 1.9 },
      ],
      build(s) {
        s.put({ x: 1.2, scale: 1.5 }, () => {
          // turning left (−y … +y): it heads for −z
          s.turn(PI / 2, () => {
            s.extrude(
              [
                [0.42, -0.12],
                [-0.4, -0.12],
                [-0.3, 0.2],
                [-0.42, 0.75],
                [-0.08, 0.52],
              ],
              0.2,
              0x74728e,
              { side: C.steel },
            );
            s.at(-1.15, 0, 0, () =>
              s.extrude(
                [
                  [0.16, -0.12],
                  [-0.16, -0.12],
                  [-0.22, 0.36],
                  [0, 0.2],
                ],
                0.14,
                0x74728e,
                { side: C.steel },
              ),
            );
          });
          for (const x of [-1, 1])
            for (const [z0, k] of [
              [-0.42, 1],
              [0.35, 0.7],
            ])
              face(
                s,
                [
                  [x * 0.05, 0.02, z0],
                  [x * 0.38 * k, 0.02, z0 + 0.75],
                  [x * 0.22 * k, 0.02, z0 + 0.8],
                ],
                C.foam,
                [0, -9, 0],
              );
        });
      },
    },
  ],
});

// ---- ground and ways ----------------------------------------------------------------------------

export const ropeBridge = model('rope-bridge', {
  tags: ['bridge', 'jungle', 'canyon', 'path', 'rope', 'tile'],
  variants: 2,
  free: true,
  // spans 4 m along z, both ends at y = 0 (the edge of a cliff); 1: some boards are missing
  build(s, { rnd, variant }) {
    const sag = (z: number) => -0.34 * (1 - (z / 2) ** 2);
    const n = 12;
    for (let i = 0; i < n; i++) {
      if (variant && [3, 7, 8].includes(i)) continue;
      const z = ((i + 0.5) / n - 0.5) * 3.9;
      const slope = (sag(z + 0.1) - sag(z - 0.1)) / 0.2;
      s.put(
        {
          z,
          y: sag(z) - 0.05,
          tilt: -Math.atan(slope),
          roll: (rnd() - 0.5) * (variant ? 0.22 : 0.07),
          turn: (rnd() - 0.5) * 0.08,
        },
        () =>
          s.block(1.15, 0.07, 0.25, [C.wood, 0xb98650, C.woodLight][i % 3], {
            top: tone([C.wood, 0xb98650, C.woodLight][i % 3], 1.1),
          }),
      );
    }
    for (const x of [-0.66, 0.66]) {
      for (const z of [-2, 2]) {
        s.at(x, -0.3, z, () =>
          s.cyl(0.1, 1.45, C.woodDark, { top: 0.085, sides: 6, cap: C.woodLight }),
        );
        s.at(x, 0.95, z, () => s.cyl(0.115, 0.09, ROPE, { sides: 6 }));
      }
      const top = (z: number): V3 => [x, sag(z) * 1.25 + 0.98, z];
      const low = (z: number): V3 => [x * 0.88, sag(z) - 0.01, z];
      for (let i = 0; i < 6; i++) {
        const [a, b] = [-2 + (i * 4) / 6, -2 + ((i + 1) * 4) / 6];
        s.beam(top(a), top(b), 0.055, ROPE);
        s.beam(low(a), low(b), 0.05, tone(ROPE, 0.8));
        if (i) s.beam(low(a), top(a), 0.04, tone(ROPE, 0.9));
      }
    }
  },
});

/** What a game needs to put things on the islands: heights and radii (m, scale 1). */
export const ISLAND = {
  /** the beach: this high, from r = 4 to 5.4 */
  beach: 0.2,
  /** the green in the middle: this high, up to r = 3.7 */
  top: 0.55,
  /** the sea begins about here */
  r: 6,
};

/** the coast: round with a few bays */
const coast = (a: number) => 1 + 0.055 * Math.sin(3 * a + 0.6) + 0.035 * Math.sin(5 * a + 2);

/** a ring of surf that breathes, just above the water */
const surf = (r: number, sides: number) => ({
  at: [0, 0.02, 0] as V3,
  motion: { kind: 'pulse', amount: 0.014, period: 3.6 } as Motion,
  build(s: Sculpt) {
    const p = (i: number, k: number): V3 => {
      const a = (i / sides) * PI * 2;
      const q = r * coast(a) * k * (i % 2 ? 1.012 : 1);
      return [Math.sin(a) * q, 0, Math.cos(a) * q];
    };
    for (let i = 0; i < sides; i++)
      s.poly(
        [p(i, 0.95), p(i, 1.035), p(i + 1, 1.035), p(i + 1, 0.95)],
        rgb(i % 4 ? C.foam : 0xe4fbff),
      );
  },
});

export const sandIsland = model('sand-island', {
  tags: ['island', 'ground', 'beach', 'sea', 'level'],
  variants: 2,
  // 12 m across: 0 with grass in the middle, 1 only sand. For the heights see ISLAND.
  build(s, { rnd, variant }) {
    const o = { sides: 20, rough: 0.008, roughY: 0, shape: coast };
    if (variant) {
      crag(
        s,
        [
          [6, -0.25],
          [5.75, 0.04],
          [5.4, 0.2],
          [3.2, 0.24],
          [2.2, 0.4],
        ],
        (k) => [WET, tone(C.sand, 0.94), C.sand, tone(C.sand, 1.04)][k],
        rnd,
        { ...o, cap: tone(C.sand, 1.06) },
      );
      return;
    }
    crag(
      s,
      [
        [6, -0.25],
        [5.75, 0.04],
        [5.4, 0.2],
        [4, 0.21],
        [3.85, 0.45],
        [3.7, 0.55],
        [2.2, 0.55],
      ],
      (k) => [WET, tone(C.sand, 0.94), C.sand, C.dirt, C.leaf, C.grass][k],
      rnd,
      { ...o, cap: tone(C.grass, 1.04) },
    );
  },
  parts: [surf(5.95, 40)],
});

export const palmIslet = model('palm-islet', {
  tags: ['island', 'ground', 'sea', 'palm', 'castaway', 'landmark'],
  solid: { r: 1.9, h: 3 },
  build(s, c) {
    crag(
      s,
      [
        [2, -0.25],
        [1.88, 0.04],
        [1.55, 0.24],
        [0.8, 0.36],
      ],
      (k) => [WET, tone(C.sand, 0.94), C.sand][k],
      c.rnd,
      { sides: 14, rough: 0.01, roughY: 0, shape: coast, cap: tone(C.sand, 1.05) },
    );
    s.put({ x: -0.35, y: 0.3, z: -0.2, turn: -0.35 }, () =>
      drawPalm(s, c, { h: 2.7, lean: 1.3, len: 1.6 }),
    );
    for (let i = 0; i < 7; i++)
      s.put({ x: -0.4, y: 0.3, z: -0.15, turn: i * 0.9 }, () =>
        s.at(0, 0, 0.18, () => frond(s, C.grass, { len: 0.42, w: 0.1, a0: 1.2, a1: 0, n: 2 })),
      );
    s.at(-1.15, 0.12, 0.55, () => s.rock(0.34, ROCK, c.rnd, { sides: 6 }));
    s.at(-0.85, 0.16, 0.95, () => s.rock(0.18, tone(ROCK, 1.1), c.rnd, { sides: 5 }));
    s.put({ x: 0.7, y: 0.32, z: 0.6 }, () => star(s, 0.26, C.coral));
  },
  parts: [surf(1.97, 28)],
});

/** scene items that stand on something `y` high (their own `y` is added) */
const at = (y: number, items: Placed[]): Placed[] =>
  items.map((i) => ({ ...i, y: y + (i.y ?? 0) }));

export const PACK: ModelPack = {
  id: 'island',
  title: 'Island',
  about: 'Tropical islands, beach life, a harbour, tiki temples and pirates – on land and at sea.',
  models: [
    palm,
    palmBush,
    jungleFern,
    bananaPlant,
    hibiscus,
    hut,
    tikiBar,
    lifeguardTower,
    lighthouse,
    tikiStatue,
    islandTotem,
    tikiTorch,
    driftwoodFire,
    hammock,
    parasol,
    deckChair,
    beachTowel,
    surfboard,
    sandcastle,
    beachBall,
    swimRing,
    jetty,
    jettyPost,
    rowboat,
    sailboat,
    logRaft,
    buoy,
    anchor,
    fishingRack,
    lobsterTrap,
    pirateShip,
    shipwreck,
    shipCannon,
    cannonballs,
    pirateFlag,
    shipWheel,
    treasureMark,
    buriedChest,
    messageBottle,
    skullRock,
    volcano,
    waterfallRock,
    rockArch,
    beachRocks,
    ropeBridge,
    sandIsland,
    palmIslet,
    coral,
    seaShell,
    starfish,
    pearlClam,
    beachCrab,
    circlingShark,
  ],
  scenes: [
    {
      id: 'lagoon',
      title: 'Lagune',
      size: 11,
      ground: C.water,
      sky: 0x8fdcf5,
      view: { yaw: 0.55, pitch: 0.5, dist: 25 },
      items: [
        { model: sandIsland, x: 0, z: 0, scale: 1.25 },
        ...at(0.69, [
          { model: hut, x: -1.3, z: -1.6, turn: 0.35 },
          { model: palm, x: -4, z: -0.6, turn: 2.6, seed: 3 },
          { model: palm, x: 1.9, z: -3.4, turn: 0.5, seed: 5, variant: 2 },
          { model: palm, x: -2.6, z: -3.6, turn: 1.9, seed: 8, scale: 1.1 },
          { model: hibiscus, x: 1.3, z: -0.3, scale: 0.9 },
          { model: hibiscus, x: -3.2, z: 0.9, seed: 4, tint: C.yellow, scale: 0.8 },
          { model: bananaPlant, x: 3.3, z: -1.7, turn: 0.4 },
          { model: palmBush, x: 0.6, z: -4, seed: 2 },
          { model: hammock, x: 1.7, z: 1.9, turn: 0.5 },
        ]),
        ...at(0.25, [
          { model: lifeguardTower, x: 5.4, z: -0.4, turn: 0.9 },
          { model: parasol, x: -3.6, z: 4 },
          { model: deckChair, x: -4.3, z: 4.4, turn: 0.35 },
          { model: deckChair, x: -2.8, z: 4.7, turn: 0.2, tint: C.coral },
          { model: beachTowel, x: -1.3, z: 5.2, turn: 0.2, variant: 1 },
          { model: parasol, x: -0.5, z: 4.6, variant: 1, scale: 0.9 },
          { model: sandcastle, x: 0.9, z: 5.5, turn: 0.4, tint: C.cyan },
          { model: beachBall, x: 0.1, z: 6.2 },
          { model: surfboard, x: 4.2, z: 2.6, turn: 0.5 },
          { model: surfboard, x: 4.8, z: 2.1, turn: 0.6, variant: 2, tint: C.blue },
          { model: rowboat, x: -5.6, z: 1.9, turn: 1.1, variant: 1, tint: C.coral },
          { model: starfish, x: 3.4, z: 5.1 },
          { model: beachCrab, x: 3.8, z: 4.3, turn: 0.7 },
          { model: palm, x: 4.4, z: -3.8, turn: 0.4, variant: 1, seed: 6 },
        ]),
        { model: jetty, x: 2.2, z: 7.1 },
        { model: jetty, x: 2.2, z: 9.1, variant: 1 },
        { model: rowboat, x: 4, z: 8.4, turn: 0.2 },
        { model: sailboat, x: 8.2, z: 4.4, turn: -0.75 },
        { model: buoy, x: 6.6, z: 8.4 },
        { model: swimRing, x: -1.6, z: 8.7 },
        { model: circlingShark, x: -6.6, z: 7.6 },
        { model: lighthouse, x: 8.2, z: -7.6, turn: 0.5 },
        { model: palmIslet, x: -8.4, z: -5.4, turn: 2.4, seed: 2 },
        { model: beachRocks, x: -8.7, z: 3.4, variant: 2, seed: 3, scale: 0.8 },
      ],
    },
    {
      id: 'pirates',
      title: 'Piratenbucht',
      size: 12,
      ground: 0x2a86c4,
      sky: 0xf7a8a0,
      view: { yaw: 0.6, pitch: 0.42, dist: 26 },
      items: [
        { model: pirateShip, x: 6, z: 1.6, turn: -0.22 },
        { model: sandIsland, x: -4.2, z: -1.6, variant: 1, turn: 0.7, scale: 1.12 },
        { model: skullRock, x: -5.2, y: 0.2, z: -3.8, turn: 0.55, scale: 1.25 },
        ...at(0.24, [
          { model: palm, x: -8.6, z: -1.8, turn: 2.8, seed: 2 },
          { model: palm, x: -1.4, z: -4.6, turn: 0.3, seed: 7, variant: 2 },
          { model: palm, x: -8, z: 1.4, turn: 3, seed: 9, variant: 1 },
          { model: buriedChest, x: -3.6, z: 0.4, turn: 0.6 },
          { model: treasureMark, x: -6.2, z: 1.5, turn: 0.3, variant: 1 },
          { model: pirateFlag, x: -2.2, z: -1.6, turn: 0.4 },
          { model: shipCannon, x: -0.4, z: 0.4, turn: 0.9 },
          { model: shipCannon, x: 0.2, z: -1.3, turn: 1.1, variant: 1 },
          { model: cannonballs, x: -0.9, z: -0.8, turn: 0.6 },
          { model: barrel, x: -1.2, z: 1.6 },
          { model: barrel, x: -1.9, z: 1.9, seed: 2 },
          { model: crate, x: -2.8, z: 2.4, turn: 0.4, scale: 0.8 },
          { model: driftwoodFire, x: -4.6, z: 2.6 },
          { model: anchor, x: -6.6, z: 3.4, turn: 0.4 },
          { model: tikiTorch, x: -3, z: -2.2 },
          { model: tikiTorch, x: -6.6, z: 0 },
          { model: messageBottle, x: -2.9, z: 3.9, turn: 0.3 },
        ]),
        { model: rowboat, x: -0.9, z: 5.4, turn: 2.2, tint: C.coral },
        { model: rockArch, x: 3, z: -8.6, turn: 0.3, scale: 1.25 },
        { model: shipwreck, x: -9.2, y: -0.25, z: 5.4, turn: 0.95 },
        { model: beachRocks, x: 6.7, z: -8.4, variant: 2 },
        { model: beachRocks, x: 10, z: -5, seed: 4 },
        { model: circlingShark, x: -2.6, z: 9.6 },
        { model: logRaft, x: 2.6, z: 8.6, turn: 0.9 },
        { model: buoy, x: -6.4, z: 9.4, variant: 1 },
      ],
    },
    {
      id: 'tiki-night',
      title: 'Tiki-Nacht',
      size: 7.5,
      ground: 0xb08c5c,
      sky: 0x1a1440,
      night: true,
      view: { yaw: 0.6, pitch: 0.42, dist: 15.5 },
      items: [
        { model: tikiBar, x: -2.6, z: -3, turn: 0.45 },
        { model: driftwoodFire, x: 0.6, z: 1.6, scale: 1.2 },
        { model: islandTotem, x: 2.4, z: -3.6, turn: 0.55, scale: 1.1 },
        { model: tikiStatue, x: 4.5, z: -2.6, turn: 0.45, scale: 1.1 },
        { model: tikiStatue, x: 0.5, z: -5, turn: 0.6, variant: 1 },
        { model: tikiTorch, x: 1.1, z: -2.2 },
        { model: tikiTorch, x: 3.7, z: -1 },
        { model: tikiTorch, x: -4.4, z: 0.4 },
        { model: tikiTorch, x: -1.4, z: 4.4 },
        { model: tikiTorch, x: 4.4, z: 3.2 },
        { model: hammock, x: -4.6, z: 2.8, turn: 0.75 },
        { model: deckChair, x: 2.5, z: 1.5, turn: -1.4, tint: C.pink },
        { model: deckChair, x: 0.4, z: 3.6, turn: 2.9, tint: C.teal },
        { model: deckChair, x: -1.2, z: 1.9, turn: 1.5, tint: C.orange },
        { model: palm, x: -5.8, z: -4.6, turn: 0.2, seed: 3, scale: 1.15 },
        { model: palm, x: 5.8, z: -5, turn: 2.6, seed: 5, variant: 2 },
        { model: palm, x: 6.8, z: -0.9, turn: 0.4, seed: 8 },
        { model: palm, x: -6.4, z: 0.6, turn: 5.6, seed: 11, variant: 1 },
        { model: palmBush, x: -5, z: -2.6 },
        { model: palmBush, x: 5.8, z: -3, seed: 3 },
        { model: jungleFern, x: 3.4, z: -4.8 },
        { model: jungleFern, x: 1.5, z: -4.4, seed: 2 },
        { model: hibiscus, x: -0.9, z: -5.8 },
        { model: hibiscus, x: 5.6, z: 1, tint: C.orange, scale: 0.8 },
        { model: surfboard, x: -5.2, z: -0.9, turn: 0.4, variant: 1, tint: C.pink },
        { model: surfboard, x: -5.9, z: -0.5, turn: 0.5 },
        { model: seaShell, x: 3, z: 4.4, scale: 0.8 },
        { model: seaShell, x: -2.6, z: 5.2, variant: 1, tint: C.violet },
        { model: beachCrab, x: 1.6, z: 5.5, turn: 0.4 },
        { model: crate, x: -5.1, z: -3.7, turn: 0.3, scale: 0.8 },
        { model: barrel, x: 0.1, z: -3.6 },
      ],
    },
    {
      id: 'volcano',
      title: 'Vulkaninsel',
      size: 12,
      ground: C.water,
      sky: 0xf7c8a0,
      view: { yaw: 0.6, pitch: 0.46, dist: 26 },
      items: [
        { model: sandIsland, x: 0, z: 0, scale: 1.65, turn: 1.2 },
        ...at(0.9, [
          { model: volcano, x: 0.6, z: -3.1, scale: 1.1 },
          { model: waterfallRock, x: -4.4, z: 1.3, turn: 0.3 },
          { model: ropeBridge, x: -1.1, y: 2.74, z: 0.1, turn: PI / 2 + 0.24 },
          { model: beachRocks, x: 1.1, z: -0.42, variant: 2, seed: 2 },
          { model: tikiStatue, x: 2.3, z: 2.8, turn: 0.5, variant: 1 },
          { model: tikiStatue, x: 3.8, z: 1.5, turn: 0.7, variant: 1, scale: 0.8 },
          { model: islandTotem, x: 0.9, z: 3.9, turn: 0.55 },
          { model: palm, x: -5.6, z: -1.6, turn: 2.8, seed: 3 },
          { model: palm, x: 4.8, z: -0.8, turn: 0.4, seed: 4, variant: 2 },
          { model: palm, x: -5.6, z: 0.4, turn: 3.6, seed: 6 },
          { model: bananaPlant, x: 5.2, z: 0.6 },
          { model: bananaPlant, x: 4.9, z: 2, turn: 0.5, seed: 3 },
          { model: palmBush, x: 2.9, z: 3.9, seed: 5 },
          { model: palmBush, x: -0.8, z: 2.9 },
          { model: jungleFern, x: 1.2, z: 2.2 },
          { model: jungleFern, x: -3.4, z: 4.2, seed: 3 },
          { model: hibiscus, x: -4.9, z: 3.4, scale: 0.8 },
          { model: tikiTorch, x: -0.1, z: 4 },
          { model: tikiTorch, x: 1.9, z: 3.8 },
        ]),
        ...at(0.33, [
          { model: palm, x: 7.6, z: 1.6, turn: 5.9, variant: 1, seed: 2 },
          { model: palm, x: -7.4, z: 3, turn: 3.6, variant: 1, seed: 5 },
          { model: driftwoodFire, x: 5.4, z: 5 },
          { model: beachCrab, x: 1.4, z: 7.4, turn: 0.6 },
          { model: treasureMark, x: -2.6, z: 7.2, turn: 0.4 },
          { model: pearlClam, x: 4, z: 7.2, turn: 0.6 },
          { model: seaShell, x: 6.6, z: 4.4, turn: 0.5 },
        ]),
        { model: coral, x: 9.6, z: 6.6 },
        { model: coral, x: 10.3, z: 5.6, variant: 1, tint: C.pink },
        { model: beachRocks, x: -9.8, z: 6.6, seed: 5 },
        { model: rockArch, x: 9.4, z: -6.6, turn: 0.7, variant: 1 },
        { model: logRaft, x: -7.4, z: 9.8, turn: 0.7 },
        { model: circlingShark, x: 8.6, z: 9.8 },
        { model: sailboat, x: -10.4, z: -5.4, turn: 0.2, tint: C.violet },
      ],
    },
  ],
};
