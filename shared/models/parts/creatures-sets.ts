/**
 * What stands around the creatures in the pack's own scenes (../packs/creatures.ts): a few trees,
 * stones and plants. Only stage dressing – for games there are real packs with scenery.
 */
import { model } from '../model.ts';
import { C } from '../palette.ts';
import { mixColor, tone } from '../sculpt.ts';
import { tree as growTree } from '../trees.ts';
import { blade, column, lump, spike, tube } from './creatures-body.ts';

/** 0 leafy, 1 fir, 2 birch */
export const setTree = model('set-tree', {
  tags: ['set'],
  variants: 3,
  build(s, { variant, rnd }) {
    const kind = (['leafy', 'fir', 'birch'] as const)[variant];
    growTree(s, kind, 0, 0, 0, {
      height: 3.6 + rnd() * 0.8,
      radius: 1.3,
      seed: Math.floor(rnd() * 1e6),
    });
  },
});

/** grass, some of it with flowers */
export const setGrass = model('set-grass', {
  tags: ['set'],
  variants: 2,
  build(s, { variant, range, pick }) {
    for (let i = 0; i < 6; i++)
      s.put(
        { x: range(-0.25, 0.25), z: range(-0.25, 0.25), turn: range(0, 6), tilt: range(0.1, 0.4) },
        () => blade(s, 0.09, range(0.2, 0.36), mixColor(C.grass, C.leaf, range(0, 0.8)), C.leaf),
      );
    if (variant)
      for (let i = 0; i < 3; i++)
        s.at(range(-0.3, 0.3), 0, range(-0.3, 0.3), () => {
          s.block(0.03, 0.26, 0.03, C.leaf);
          s.at(0, 0.29, 0, () =>
            lump(s, 0.15, 0.09, 0.15, pick([C.pink, C.yellow, C.white, C.violet])),
          );
          s.at(0, 0.33, 0, () => lump(s, 0.06, 0.06, 0.06, C.orange, 5, 3));
        });
  },
});

export const setFence = model('set-fence', {
  tags: ['set'],
  build(s) {
    for (const x of [-0.95, 0])
      s.at(x, 0, 0, () => s.block(0.13, 0.85, 0.13, C.wood, { top: C.woodLight }));
    for (const y of [0.32, 0.62]) s.at(0, y, 0.08, () => s.block(1.98, 0.12, 0.05, C.woodLight));
  },
});

/** 0 grey, 1 of the moon, 2 of the sea floor, 3 dark */
export const setRock = model('set-rock', {
  tags: ['set'],
  variants: 4,
  build(s, { variant, rnd }) {
    s.rock(0.6, [C.stone, 0x9a92b4, 0x5a7a9a, 0x4a4260][variant], rnd);
  },
});

/** 0 branching coral, 1 seaweed, 2 a fan */
export const setCoral = model('set-coral', {
  tags: ['set'],
  variants: 3,
  build(s, { variant, range, pick }) {
    const c = pick([C.coral, C.pink, C.orange, C.violet]);
    if (variant === 1) {
      for (let i = 0; i < 5; i++) {
        const [x, z, h] = [range(-0.25, 0.25), range(-0.25, 0.25), range(0.8, 1.7)];
        const w = range(-0.12, 0.12);
        tube(
          s,
          mixColor(C.leaf, C.teal, range(0, 0.6)),
          [0.06, 0.02],
          [x, 0, z],
          [x + w, h * 0.35, z],
          [x - w, h * 0.7, z],
          [x + w * 0.5, h, z],
        );
      }
      return;
    }
    if (variant === 2) {
      s.at(0, 0, 0, () => s.block(0.1, 0.2, 0.08, tone(c, 0.7)));
      s.at(0, 0.15, 0, () =>
        s.extrude(
          [
            [-0.06, 0],
            [0.06, 0],
            [0.5, 0.35],
            [0.46, 0.8],
            [0.16, 1.0],
            [-0.2, 0.96],
            [-0.52, 0.7],
            [-0.46, 0.3],
          ],
          0.07,
          c,
        ),
      );
      for (const a of [-0.8, -0.4, 0, 0.4, 0.8])
        s.put({ y: 0.2, roll: a }, () => s.block(0.035, 0.68, 0.1, tone(c, 0.75)));
      return;
    }
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + range(-0.3, 0.3);
      const [x, z, h] = [Math.sin(a) * 0.35, Math.cos(a) * 0.35, range(0.5, 0.95)];
      tube(
        s,
        tone(c, range(0.85, 1.1)),
        [0.11, 0.07],
        [x * 0.2, 0, z * 0.2],
        [x * 0.7, h * 0.5, z * 0.7],
        [x, h, z],
      );
      tube(
        s,
        tone(c, 1.1),
        [0.07, 0.05],
        [x * 0.6, h * 0.4, z * 0.6],
        [x * 0.2, h * 0.85, z * 0.3],
      );
    }
  },
});

/** 0 a gravestone, 1 a cross, 2 a bare tree */
export const setGrave = model('set-grave', {
  tags: ['set'],
  variants: 3,
  build(s, { variant, range }) {
    if (variant === 2) {
      const c = 0x4a3548;
      tube(s, c, [0.22, 0.1], [0, 0, 0], [0.08, 1.0, 0], [-0.05, 1.9, 0.05], [0.1, 2.6, 0]);
      for (const [y, a, l] of [
        [1.1, 0.4, 0.9],
        [1.6, 2.6, 0.8],
        [2.0, 4.4, 0.7],
        [2.3, 1.2, 0.5],
      ])
        s.put({ y, turn: a }, () =>
          tube(
            s,
            c,
            [0.08, 0.025],
            [0, 0, 0],
            [0, 0.25, l * 0.6],
            [0, 0.3 + l * 0.5, l * 0.9],
            [0.1, 0.4 + l * 0.8, l],
          ),
        );
      return;
    }
    s.scaled([1, 0.35, 1.5], () => s.dome(0.42, C.dirt, { sides: 8, rings: 2 }));
    s.put({ z: -0.5, roll: range(-0.12, 0.12), tilt: range(-0.1, 0.05) }, () => {
      if (variant) {
        s.block(0.16, 1.1, 0.14, C.stone);
        s.at(0, 0.66, 0, () => s.block(0.64, 0.16, 0.13, C.stone));
      } else {
        s.extrude(
          [
            [-0.34, 0],
            [0.34, 0],
            [0.34, 0.6],
            [0.22, 0.84],
            [0, 0.93],
            [-0.22, 0.84],
            [-0.34, 0.6],
          ],
          0.18,
          C.stone,
        );
        s.at(0, 0.45, 0.1, () => s.label('RIP', 0.05, C.dark, {}));
      }
    });
  },
});

/** 0 a crater, 1 a landing light, 2 crystals */
export const setMoon = model('set-moon', {
  tags: ['set'],
  variants: 3,
  build(s, { variant, range, pick }) {
    if (variant === 0) {
      s.lathe(
        [
          [1.1, 0],
          [0.85, 0.16],
          [0.7, 0.14],
          [0.55, 0.03],
        ],
        [0x9a92b4, 0xa8a0c0, 0x7a7298],
        { sides: 12, cap: 0x6a6288, base: false },
      );
      return;
    }
    if (variant === 1) {
      column(s, C.slate, [0, 0, 0.34, 0.34], [0.12, 0, 0.24, 0.24]);
      s.glow(() => s.at(0, 0.18, 0, () => lump(s, 0.18, 0.16, 0.18, C.cyan)));
      return;
    }
    const c = pick([C.cyan, C.violet, C.pink]);
    s.glow(() => {
      for (let i = 0; i < 4; i++)
        s.put(
          {
            x: range(-0.25, 0.25),
            z: range(-0.25, 0.25),
            tilt: range(-0.4, 0.4),
            roll: range(-0.4, 0.4),
          },
          () => s.crystal(range(0.1, 0.18), range(0.5, 1.1), c),
        );
    });
    s.ring(4, 0.3, () => spike(s, 0.2, 0.16, 0.2, 0x7a7298));
  },
});
