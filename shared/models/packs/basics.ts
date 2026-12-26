/**
 * Basics: the things every game can use – boxes, barrels, chests, lamps, signs, flags. Also the
 * example of how a pack is made (../README.md).
 */
import { model, type ModelPack } from '../model.ts';
import { C } from '../palette.ts';
import { mixColor, tone, type Color, type Sculpt } from '../sculpt.ts';

/** a crate's side: a frame of boards around a darker middle */
function boards(s: Sculpt, w: number, h: number, c: Color, frame: Color) {
  const b = w * 0.14;
  s.block(w - 0.04, h - 0.04, w - 0.04, c, { y: 0.02 });
  for (const y of [0, h - b]) s.block(w, b, w, frame, { y });
  for (const x of [-1, 1])
    for (const z of [-1, 1])
      s.block(b, h - 2 * b, b, tone(frame, 0.94), {
        x: (x * (w - b)) / 2,
        y: b,
        z: (z * (w - b)) / 2,
      });
}

/** an army's supply crate: rough planks in a frame, steel corners with bolts, room for a stencil */
function supplyBox(s: Sculpt) {
  const tones = [1, 0.86, 1.08, 0.92];
  const b = 0.13;
  // the planks with dark gaps between them
  s.block(0.9, 0.96, 0.9, C.woodDark, { y: 0.02 });
  s.ring(4, 0.45, (side) => {
    for (let i = 0; i < 4; i++)
      s.block(0.78, 0.168, 0.03, tone(C.wood, tones[(i + side) % 4]), { y: 0.142 + i * 0.183 });
  });
  for (let i = 0; i < 4; i++)
    s.block(0.168, 0.02, 0.78, tone(C.wood, tones[i]), { x: (i - 1.5) * 0.183, y: 0.97 });
  // the frame
  for (const y of [0, 1 - b])
    s.ring(4, 0.5 - b / 2, () => s.block(1, b, b, C.woodLight, { y, top: tone(C.woodLight, 1.1) }));
  s.ring(
    4,
    Math.SQRT2 * (0.5 - b / 2),
    () => s.turn(Math.PI / 4, () => s.block(b, 1 - 2 * b, b, tone(C.woodLight, 0.92), { y: b })),
    Math.PI / 4,
  );
  // the corners
  for (const y of [-0.012, 0.832])
    s.ring(
      4,
      Math.SQRT2 * 0.422,
      () => s.turn(Math.PI / 4, () => s.block(0.18, 0.18, 0.18, C.slate, { y, top: C.stone })),
      Math.PI / 4,
    );
  s.ring(4, 0.513, () => {
    for (const x of [-0.42, 0.42])
      for (const y of [0.05, 0.89]) s.block(0.06, 0.06, 0.02, C.silver, { x, y });
  });
}

export const crate = model('crate', {
  tags: ['box', 'wood', 'cover', 'loot', 'supply', 'army'],
  solid: { w: 1, d: 1, h: 1 },
  variants: 4,
  build(s, { variant }) {
    if (variant === 3) return supplyBox(s);
    const [c, f] = (
      [
        [C.wood, C.woodLight],
        [C.slate, C.steel],
        [C.olive, 0x7d8a4e],
      ] as const
    )[variant];
    boards(s, 1, 1, c, f);
    // a diagonal board on every side, planks on the lid
    s.ring(4, 0.485, () =>
      s.at(0, 0.5, 0, () =>
        s.roll(0.72, () => s.block(0.13, 0.96, 0.03, tone(f, 0.9), { y: -0.48 })),
      ),
    );
    for (const x of [-0.24, 0, 0.24])
      s.block(0.19, 0.02, 0.72, mixColor(c, f, 0.4), { x, y: 0.985 });
  },
});

export const barrel = model('barrel', {
  tags: ['barrel', 'wood', 'metal', 'cover', 'explosive'],
  solid: { r: 0.4, h: 1 },
  variants: 3,
  tint: C.red,
  build(s, { variant, tint }) {
    if (variant === 0) {
      s.lathe(
        [
          [0.32, 0],
          [0.4, 0.3],
          [0.41, 0.5],
          [0.4, 0.7],
          [0.32, 1],
        ],
        C.wood,
        { sides: 10, cap: C.woodDark },
      );
      for (const y of [0.14, 0.76])
        s.lathe(
          [
            [0.385, y],
            [0.41, y + 0.05],
            [0.385, y + 0.1],
          ],
          C.steel,
          { sides: 10, cap: false, base: false },
        );
      return;
    }
    // an oil drum: two ribs, a lid with a cap; the third one is explosive
    const c = tint;
    s.lathe(
      [
        [0.37, 0],
        [0.37, 0.32],
        [0.4, 0.35],
        [0.37, 0.38],
        [0.37, 0.64],
        [0.4, 0.67],
        [0.37, 0.7],
        [0.37, 1],
      ],
      c,
      {
        sides: 12,
        cap: tone(c, 0.7),
      },
    );
    s.torus(0.35, 0.03, tone(c, 1.15), { sides: 12, tube: 4, y: 1 });
    s.at(0.16, 1, 0.1, () => s.cyl(0.06, 0.05, C.steel, { sides: 6 }));
    if (variant === 2)
      s.at(0, 0.38, 0.385, () => {
        s.pixels(['..#..', '..#..', '.#o#.', '.#o#.', '#####'], 0.052, { '#': C.yellow, o: C.ink });
      });
  },
});

export const chest = model('chest', {
  tags: ['treasure', 'loot', 'pirate', 'reward'],
  solid: { w: 1.1, d: 0.7, h: 0.8 },
  variants: 2,
  build(s, { variant, rnd }) {
    const open = variant === 1;
    s.block(1.02, 0.46, 0.64, C.wood, { top: C.woodDark });
    for (const x of [-0.46, 0, 0.46]) s.block(0.12, 0.48, 0.68, C.gold, { x, top: C.yellow });
    const lid = () => {
      // half a barrel lying along x
      const n = 5;
      const p = (i: number, x: number) => {
        const a = (i / n) * Math.PI;
        return [x, Math.sin(a) * 0.3, 0.32 + Math.cos(a) * 0.32];
      };
      for (const [x0, x1, c, k] of [
        [-0.51, 0.51, C.woodLight, 1],
        [-0.52, -0.4, C.yellow, 1.06],
        [-0.06, 0.06, C.yellow, 1.06],
        [0.4, 0.52, C.yellow, 1.06],
      ] as const)
        s.at(0, 0, 0.32 - 0.32 * k, () =>
          s.scaled([1, k, k], () => {
            for (let i = 0; i < n; i++)
              s.poly([p(i, x0), p(i, x1), p(i + 1, x1), p(i + 1, x0)], tone(c, 1 - i * 0.05));
            s.poly(Array.from({ length: n + 1 }, (_, i) => p(i, x1)).reverse(), tone(c, 0.8));
            s.poly(
              Array.from({ length: n + 1 }, (_, i) => p(i, x0)),
              tone(c, 0.75),
            );
          }),
        );
      s.poly(
        [
          [-0.52, 0, 0],
          [0.52, 0, 0],
          [0.52, 0, 0.64],
          [-0.52, 0, 0.64],
        ],
        tone(C.woodDark, 0.8),
      );
    };
    s.put({ y: 0.47, z: -0.32, tilt: open ? -1.15 : 0 }, lid);
    if (!open) {
      s.block(0.2, 0.2, 0.06, C.yellow, { y: 0.36, z: 0.36 });
      s.block(0.05, 0.09, 0.02, C.ink, { y: 0.41, z: 0.39 });
      return;
    }
    // full to the brim: a heap of coins, two gems
    s.at(0, 0.42, 0, () =>
      s.scaled([1.45, 0.5, 0.8], () => s.rock(0.32, C.yellow, rnd, { sides: 9 })),
    );
    for (let i = 0; i < 9; i++)
      s.put(
        {
          x: (rnd() - 0.5) * 0.8,
          y: 0.5 + rnd() * 0.07,
          z: (rnd() - 0.4) * 0.36,
          tilt: rnd() * 0.8,
          roll: rnd() * 0.8,
        },
        () => s.cyl(0.07, 0.025, i % 3 ? C.yellow : C.gold, { sides: 7 }),
      );
    s.glow(() => {
      s.put({ x: 0.2, y: 0.52, z: 0.12, roll: 0.4 }, () => s.crystal(0.07, 0.17, C.pink));
      s.put({ x: -0.22, y: 0.52, z: 0.08, roll: -0.5 }, () => s.crystal(0.07, 0.17, C.cyan));
    });
  },
});

export const lantern = model('lantern', {
  tags: ['light', 'lamp', 'night'],
  solid: { r: 0.15, h: 2.6 },
  build(s) {
    s.cyl(0.2, 0.12, C.dark, { top: 0.14, sides: 8 });
    s.at(0, 0.12, 0, () => s.cyl(0.055, 2.05, C.coal, { sides: 6 }));
    s.at(0, 1.5, 0, () => s.cyl(0.085, 0.08, C.slate, { sides: 6 }));
    s.at(0, 2.17, 0, () => {
      s.cyl(0.1, 0.08, C.dark, { top: 0.2, sides: 6 });
      s.glow(() => s.at(0, 0.08, 0, () => s.cyl(0.13, 0.3, 0xffe08a, { top: 0.17, sides: 6 })));
      s.ring(6, 0.165, () => s.beam([0, 0.08, -0.01], [0, 0.38, 0.03], 0.03, C.dark), Math.PI / 6);
      s.at(0, 0.38, 0, () => s.cyl(0.25, 0.17, C.dark, { top: 0.05, sides: 6 }));
      s.at(0, 0.54, 0, () => s.ball(0.045, C.yellow, { sides: 6, rings: 4 }));
    });
  },
});

export const signpost = model('signpost', {
  tags: ['sign', 'wood', 'way', 'text'],
  solid: { r: 0.12, h: 1.7 },
  variants: 3,
  build(s, { variant, rnd }) {
    s.cyl(0.08, 1.75, C.woodDark, { top: 0.065, sides: 6 });
    if (variant === 2) {
      // a danger board
      s.at(0, 0.95, 0.08, () => {
        s.block(1, 0.7, 0.07, C.yellow, { bevel: 0 });
        s.at(0, 0.09, 0.036, () =>
          s.pixels(
            ['.#####.', '#.###.#', '#..#..#', '###.###', '.#####.', '.#.#.#.'],
            0.088,
            { '#': C.ink },
            { z: 0.004 },
          ),
        );
      });
      return;
    }
    const arrow = (y: number, dir: number, c: number) =>
      s.put({ y, z: 0.1, roll: (rnd() - 0.5) * 0.14, turn: (rnd() - 0.5) * 0.3 }, () =>
        s.extrude(
          [
            [-0.5, -0.13],
            [0.42, -0.13],
            [0.62, 0],
            [0.42, 0.13],
            [-0.5, 0.13],
            [-0.42, 0],
          ].map(([x, h]) => [x * dir, h]),
          0.06,
          c,
        ),
      );
    arrow(1.5, 1, C.woodLight);
    if (variant === 1) {
      arrow(1.18, -1, C.straw);
      arrow(0.86, 1, C.wood);
    }
  },
});

export const flag = model('flag', {
  tags: ['flag', 'team', 'goal', 'capture'],
  solid: { r: 0.1, h: 2.6 },
  tint: C.pink,
  build(s) {
    s.cyl(0.22, 0.14, C.stone, { top: 0.16, sides: 8 });
    s.cyl(0.035, 2.6, C.silver, { sides: 6 });
    s.at(0, 2.6, 0, () => s.ball(0.07, C.yellow, { sides: 6, rings: 4 }));
  },
  // the cloth in three strips, each swinging a little later than the one before
  parts: [0, 1, 2].map((i) => ({
    at: [0, 0, 0],
    motion: { kind: 'sway', axis: 'y', angle: 0.06 + i * 0.05, period: 1.6, phase: -i * 0.12 },
    build(s, { tint }) {
      const [x0, x1] = [0.03 + i * 0.4, 0.03 + (i + 1) * 0.4 + (i < 2 ? 0.02 : 0)];
      const tail = i === 2 ? 0.16 : 0;
      const c = tone(tint, i === 1 ? 0.86 : 1);
      s.sheet(
        [
          [x0, 1.72, 0],
          [x1, 1.72, 0],
          [x1 - tail, 2.1, 0],
          [x0, 2.1, 0],
        ],
        c,
      );
      s.sheet(
        [
          [x0, 2.1, 0],
          [x1 - tail, 2.1, 0],
          [x1, 2.48, 0],
          [x0, 2.48, 0],
        ],
        tone(c, 1.06),
      );
    },
  })),
});

export const PACK: ModelPack = {
  id: 'basics',
  title: 'Basics',
  about: 'Boxes, barrels, chests, lamps, signs and flags for any game.',
  models: [crate, barrel, chest, lantern, signpost, flag],
  scenes: [
    {
      id: 'camp',
      title: 'Lager',
      size: 4,
      ground: C.grass,
      sky: 0x8ac8e8,
      items: [
        { model: crate, x: -2, z: -1.4, turn: 0.1 },
        { model: crate, x: -2.1, y: 1, z: -1.4, turn: 0.5, scale: 0.8 },
        { model: crate, x: -0.8, z: -1.9, variant: 2 },
        { model: barrel, x: 0.4, z: -1.8 },
        { model: barrel, x: 1.3, z: -2, variant: 2 },
        { model: chest, x: 0.2, z: 0.9, variant: 1, turn: 0.2 },
        { model: lantern, x: 2.4, z: 0 },
        { model: signpost, x: -2.2, z: 1.6, variant: 1 },
        { model: flag, x: 2.6, z: -2.4, tint: C.cyan },
      ],
    },
  ],
};
