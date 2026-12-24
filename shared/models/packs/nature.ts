/**
 * Nature: forest, meadow, desert, water and rock, and what people leave out there. The trees' and
 * bushes' `variant` is the season (0 summer, 1 autumn, 2 winter, 3 spring), so a whole scene
 * changes its season with one number.
 */
import { model, type ModelPack } from '../model.ts';
import { C } from '../palette.ts';
import {
  AUTUMN,
  bareTree,
  blade,
  blossom,
  cliff,
  CLIFFS,
  cornerPath,
  crown,
  drift,
  flame,
  flat,
  gable,
  grow,
  lid,
  limb,
  logCabin,
  logX,
  outline,
  pond,
  ribbon,
  SEASON,
  spots,
  stack,
  straightPath,
  tuft,
} from '../parts/nature-bits.ts';
import { mixColor, rgb, tone, type Color, type Sculpt, type V2, type V3 } from '../sculpt.ts';
import { birch, fir, leafy, poplar } from '../trees.ts';

const TAU = Math.PI * 2;
const BARK = 0x6b4630;
const GRASS = [0x58b03c, 0x74c84a, 0x479a38] as const;

// ---------------------------------------------------------------- trees

export const firTree = model('fir-tree', {
  tags: ['tree', 'fir', 'forest', 'winter', 'snow', 'season'],
  solid: { r: 0.35, h: 5 },
  variants: 4,
  build(s, { variant, rnd }) {
    const o = { height: 5, radius: 1.45, seed: Math.floor(rnd() * 1e6), trunk: rgb(BARK) };
    const leaf = [0x2f7d46, 0xd9a02e, 0x2c6a50, 0x5cae4a][variant];
    fir(s, 0, 0, 0, { ...o, leaf: rgb(leaf) });
    if (variant !== SEASON.winter) return;
    // the same tree in white, a little higher and narrower: snow on every tier
    s.at(0, 0.2, 0, () => fir(s, 0, 0, 0, { ...o, radius: 1.3, leaf: rgb(0xd8e4f8) }));
    flat(s, () => s.dome(0.75, C.snow, { sides: 8, rings: 2, squash: 0.22 }));
  },
});

export const leafyTree = model('leafy-tree', {
  tags: ['tree', 'leafy', 'forest', 'park', 'season', 'blossom'],
  solid: { r: 0.3, h: 4 },
  variants: 4,
  build(s, { variant, rnd, pick }) {
    if (variant === SEASON.winter) {
      bareTree(s, rnd, { height: 4, radius: 1.5, bark: BARK, snow: true });
      return;
    }
    const leaf = variant === SEASON.autumn ? pick(AUTUMN) : variant ? 0xf79ac0 : 0x4aa83e;
    leafy(s, 0, 0, 0, {
      height: 4.2,
      radius: 1.6,
      seed: Math.floor(rnd() * 1e6),
      leaf: rgb(leaf),
      trunk: rgb(BARK),
    });
  },
});

export const poplarTree = model('poplar-tree', {
  tags: ['tree', 'poplar', 'avenue', 'park', 'season'],
  solid: { r: 0.25, h: 6 },
  variants: 4,
  build(s, { variant, rnd }) {
    const o = { height: 6, radius: 0.95, seed: Math.floor(rnd() * 1e6), trunk: rgb(BARK) };
    const leaf = [0x3a9444, 0xe8b02e, 0x4a7a68, 0xa8d85a][variant];
    poplar(s, 0, 0, 0, { ...o, leaf: rgb(leaf) });
    if (variant !== SEASON.winter) return;
    for (const [y, r] of [
      [6.05, 0.5],
      [4.6, 0.72],
      [3.1, 0.84],
    ])
      drift(s, [0, y - 0.35, 0], r, rnd, { squash: 0.6, seg: 8 });
    flat(s, () => s.dome(0.6, C.snow, { sides: 8, rings: 2, squash: 0.25 }));
  },
});

export const birchTree = model('birch-tree', {
  tags: ['tree', 'birch', 'forest', 'season'],
  solid: { r: 0.2, h: 5 },
  variants: 4,
  build(s, { variant, rnd }) {
    if (variant === SEASON.winter) {
      bareTree(s, rnd, { height: 4.8, radius: 1.3, bark: 0xe8e4d8, snow: true, arms: 6 });
      for (const y of [0.5, 0.95, 1.5])
        s.at(0, y, 0, () => s.cyl(0.2 - y * 0.02, 0.1, C.coal, { sides: 6, cap: false }));
      return;
    }
    birch(s, 0, 0, 0, {
      height: 4.9,
      radius: 1.5,
      seed: Math.floor(rnd() * 1e6),
      leaf: rgb([0x8cc84a, 0xf0c030, 0, 0xbfe05a][variant]),
    });
  },
});

export const willowTree = model('willow-tree', {
  tags: ['tree', 'willow', 'lake', 'park', 'hideout', 'season'],
  solid: { r: 0.4, h: 3.8 },
  variants: 4,
  build(s, { variant, rnd }) {
    const leaf = [0x7ab648, 0xe0b438, 0xe4ecf8, 0xf4a8c8][variant];
    s.cyl(0.6, 0.4, BARK, { top: 0.34, sides: 7, cap: false });
    limb(s, [0, 0.3, 0], [0.15, 1.6, 0], 0.36, 0.27, BARK, 7);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + 0.4;
      limb(s, [0.13, 1.45, 0], [Math.cos(a) * 0.9, 2.7, Math.sin(a) * 0.9], 0.2, 0.1, BARK);
    }
    crown(s, [0, 3, 0], 1.65, tone(leaf, 0.95), rnd, { squash: 0.52, seg: 10, rings: 3 });
    crown(s, [0.1, 3.55, 0], 1, tone(leaf, 1.1), rnd, { squash: 0.5, seg: 8 });
  },
  // two curtains of hanging branches that swing in the wind
  parts: [0, 1].map((k) => ({
    at: [0, 3, 0],
    motion: { kind: 'sway', axis: k ? 'x' : 'z', angle: 0.035, period: 4.4, phase: k * 0.3 },
    build(s, { rnd, variant }) {
      const leaf = [0x7ab648, 0xe0b438, 0xa8b8c8, 0xf08ab4][variant];
      s.ring(
        11,
        1.42,
        () => {
          const [w, low, out] = [0.5 + rnd() * 0.16, -2.35 + rnd() * 0.8, rnd() * 0.16];
          const c = tone(leaf, 0.82 + rnd() * 0.28);
          s.sheet(
            [
              [-w / 2, -1.1, 0.26 + out],
              [w / 2, -1.1, 0.26 + out],
              [w / 2, 0.25, -0.1],
              [-w / 2, 0.25, -0.1],
            ],
            c,
          );
          s.sheet(
            [
              [-w / 2, -1.1, 0.26 + out],
              [0, low, 0.22 + out],
              [w / 2, -1.1, 0.26 + out],
            ],
            tone(c, 0.9),
          );
        },
        (k * TAU) / 22,
      );
    },
  })),
});

export const acaciaTree = model('acacia-tree', {
  tags: ['tree', 'savanna', 'desert', 'africa'],
  solid: { r: 0.3, h: 4 },
  build(s, { rnd }) {
    const bark = 0x7a5238;
    s.cyl(0.34, 0.3, bark, { top: 0.24, sides: 6, cap: false });
    limb(s, [0, 0.1, 0], [0.25, 1.5, 0], 0.25, 0.18, bark, 6);
    for (const [x, y, z, r] of [
      [-1.25, 3.05, 0.2, 1.05],
      [1.35, 3.45, -0.2, 1.2],
      [0.1, 3.8, 0.35, 1.3],
      [0.35, 2.95, -1.05, 0.85],
    ]) {
      const m: V3 = [0.25 + x * 0.35, 2.3, z * 0.4];
      limb(s, [0.22, 1.4, 0], m, 0.16, 0.12, bark);
      limb(s, m, [x, y, z], 0.12, 0.07, bark);
      crown(s, [x, y + 0.1, z], r, mixColor(0x7a9a3a, 0x94b446, rnd()), rnd, {
        squash: 0.26,
        seg: 8,
      });
    }
  },
});

export const giantTree = model('giant-tree', {
  tags: ['tree', 'landmark', 'forest', 'hideout', 'swing', 'season'],
  solid: { r: 1.2, h: 9 },
  variants: 4,
  build(s, { rnd, variant }) {
    const bark = 0x74503a;
    // roots that stand out like walls, a knotty trunk
    s.ring(
      7,
      0,
      (i) => {
        const l = 2 + (i % 3) * 0.28;
        s.beam([0, 0.72, 0.5], [0, -0.1, l], 0.3, tone(bark, 0.88 + (i % 2) * 0.1), 0.36);
      },
      0.45,
    );
    s.lathe(
      [
        [1.45, 0],
        [1.08, 0.6],
        [0.86, 1.8],
        [0.8, 3.3],
        [1.05, 4.4],
      ],
      [tone(bark, 0.86), bark, tone(bark, 1.06), tone(bark, 1.12)],
      { sides: 9, cap: false },
    );
    // the hollow
    s.at(0, 0.02, 1.06, () => {
      s.tilt(-0.2, () => {
        s.scaled([0.85, 1.2, 1], () => {
          s.disc(0.62, tone(bark, 1.3), { sides: 9, y: 0.62, z: 0.14 });
          s.disc(0.49, C.dark, { sides: 9, y: 0.6, z: 0.16 });
        });
      });
    });
    for (const [a, y, l] of [
      [0.35, 4.9, 2.7],
      [2.2, 5.3, 2.5],
      [4.1, 5, 2.6],
    ])
      limb(s, [0, 3.6, 0], [Math.sin(a) * l, y, Math.cos(a) * l], 0.46, 0.24, bark, 6);
    // the branch of the swing
    limb(s, [0.4, 3.5, 0], [3.1, 4.05, 0.2], 0.3, 0.16, bark, 6);
    const leaf = [0x43a03c, 0xe08a2a, 0xe6eefa, 0xf6a0c4][variant];
    crown(s, [0, 6.7, 0], 2.6, tone(leaf, 0.86), rnd, { squash: 0.66, seg: 10, rings: 3 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + 0.3;
      const c = variant === SEASON.autumn ? AUTUMN[i % 4] : tone(leaf, 0.84 + (i % 3) * 0.12);
      crown(
        s,
        [Math.cos(a) * 2.1, 5.7 + (i % 2) * 0.6, Math.sin(a) * 2.1],
        1.4 + rnd() * 0.25,
        c,
        rnd,
        { squash: 0.8, seg: 8, rings: 3 },
      );
    }
    crown(s, [0.3, 8, 0.1], 1.6, tone(leaf, 1.14), rnd, { squash: 0.75, seg: 8, rings: 3 });
  },
  parts: [
    {
      at: [2.6, 3.95, 0.15],
      motion: { kind: 'sway', axis: 'x', angle: 0.32, period: 2.6 },
      build(s) {
        for (const x of [-0.32, 0.32]) s.block(0.05, 3.3, 0.05, C.straw, { x, y: -3.3 });
        s.block(0.9, 0.09, 0.36, C.red, { y: -3.36, top: tone(C.red, 1.15) });
      },
    },
  ],
});

export const oldTree = model('old-tree', {
  tags: ['tree', 'dead', 'spooky', 'swamp', 'halloween'],
  solid: { r: 0.4, h: 3.6 },
  variants: 2,
  build(s, { variant, rnd }) {
    const bark = variant ? 0x4a3a5a : 0x8a7264;
    s.ring(
      5,
      0,
      (i) => s.beam([0, 0.35, 0.15], [0, -0.05, 0.75 + (i % 2) * 0.2], 0.16, tone(bark, 0.9), 0.2),
      0.3,
    );
    limb(s, [0, 0, 0], [0.18, 1.1, 0.05], 0.42, 0.3, bark, 7);
    limb(s, [0.18, 1.05, 0.05], [-0.12, 2.1, 0], 0.31, 0.2, tone(bark, 1.06), 7);
    s.at(0.18, 1.08, 0.05, () => s.ball(0.315, tone(bark, 1.03), { sides: 7, rings: 4 }));
    // crooked arms with claws
    const arm = (a: V3, b: V3, c: V3, r: number) => {
      limb(s, a, b, r, r * 0.7, tone(bark, 1.06));
      limb(s, b, c, r * 0.7, 0.03, tone(bark, 1.14));
      const d: V3 = [b[0] + (c[0] - b[0]) * 0.2, b[1] + 0.55, b[2] + 0.3 * Math.sign(c[2] + 0.01)];
      limb(s, b, d, r * 0.5, 0.025, tone(bark, 1.14));
    };
    arm([-0.1, 1.95, 0], [-1, 2.35, 0.2], [-1.35, 3.2, 0.1], 0.17);
    arm([-0.1, 2, 0], [0.45, 2.9, -0.2], [0.2, 3.75, -0.3], 0.17);
    arm([0.1, 1.45, 0], [1.05, 1.85, 0.15], [1.6, 2.6, 0.5], 0.16);
    arm([0, 1.8, 0], [0.1, 2.3, -0.8], [-0.3, 2.9, -1.2], 0.13);
    // a knothole; the spooky one has eyes in it
    s.put({ x: 0.13, y: 0.98, z: 0.33, tilt: -0.05 }, () => {
      s.scaled([0.8, 1.2, 1], () => {
        s.disc(0.23, tone(bark, 1.25), { sides: 8 });
        s.disc(0.17, C.ink, { sides: 8, z: 0.02 });
      });
      if (variant)
        s.glow(() => {
          for (const x of [-0.055, 0.055]) s.disc(0.04, C.yellow, { sides: 6, x, z: 0.035 });
        });
    });
    for (let i = 0; i < 3; i++)
      crown(s, [(rnd() - 0.5) * 0.9, 0.05, 0.45 + rnd() * 0.3], 0.18, C.moss, rnd, {
        squash: 0.6,
        seg: 5,
      });
  },
});

export const treeStump = model('tree-stump', {
  tags: ['stump', 'wood', 'forest', 'seat', 'cover'],
  solid: { r: 0.45, h: 0.55 },
  variants: 2,
  build(s, { variant, rnd }) {
    s.ring(
      5,
      0,
      (i) =>
        s.beam([0, 0.28, 0.25], [0, -0.04, 0.68 + (i % 2) * 0.12], 0.16, tone(BARK, 0.92), 0.2),
      0.2,
    );
    s.lathe(
      [
        [0.52, 0],
        [0.42, 0.22],
        [0.42, 0.55],
      ],
      [tone(BARK, 0.92), BARK],
      { sides: 9, cap: C.woodLight },
    );
    s.at(0, 0.565, 0, () =>
      s.tilt(-Math.PI / 2, () => {
        s.disc(0.28, tone(C.woodLight, 0.82), { sides: 9 });
        s.disc(0.21, C.woodLight, { sides: 9, z: 0.01 });
        s.disc(0.08, tone(C.woodLight, 0.78), { sides: 7, z: 0.02 });
      }),
    );
    if (variant) {
      // somebody was about to make firewood
      s.put({ x: 0.06, y: 0.5, z: 0, roll: -0.62, turn: 0.3 }, () => {
        s.block(0.07, 0.95, 0.07, C.wood);
        s.extrude(
          [
            [-0.05, 0.02],
            [0.3, -0.08],
            [0.3, 0.3],
            [-0.05, 0.2],
          ],
          0.08,
          C.red,
          { side: C.silver },
        );
      });
      return;
    }
    crown(s, [-0.3, 0.12, 0.42], 0.17, C.moss, rnd, { squash: 0.7, seg: 6 });
    s.at(0.42, 0.1, 0.34, () => toadstool(s, 0.2, 0.13, C.orange));
    s.at(0.54, 0.02, 0.2, () => toadstool(s, 0.15, 0.1, C.orange));
  },
});

/** a mushroom: h high, its cap r wide */
function toadstool(s: Sculpt, h: number, r: number, c: Color, dots?: Color) {
  s.cyl(r * 0.42, h * 0.75, C.bone, { top: r * 0.3, sides: 6 });
  s.at(0, h * 0.62, 0, () => {
    s.lathe(
      [
        [r * 0.9, 0],
        [r, h * 0.08],
        [r * 0.72, h * 0.28],
        [0, h * 0.42],
      ],
      [tone(c, 0.8), c, tone(c, 1.12)],
      { sides: 7, base: C.straw },
    );
    if (dots)
      s.ring(4, 0, (i) =>
        s.put(
          {
            y: h * (0.18 + (i % 2) * 0.13),
            z: r * (0.8 - (i % 2) * 0.32),
            tilt: 0.8,
            scale: [1, 0.6, 1],
          },
          () => s.ball(r * 0.2, dots, { sides: 6, rings: 3 }),
        ),
      );
  });
}

export const hollowLog = model('hollow-log', {
  tags: ['log', 'wood', 'forest', 'hideout', 'obstacle', 'tunnel'],
  solid: { w: 2.4, d: 0.9, h: 0.9 },
  build(s, { rnd }) {
    const [n, r, q] = [9, 0.47, 0.34];
    // a tube: outside, inside and the light rings of the cut ends
    const p = (i: number, k: number, x: number): V3 => {
      const a = (i / n) * TAU;
      return [x, 0.45 + Math.cos(a) * k, Math.sin(a) * k];
    };
    const end = Array.from({ length: n }, () => (rnd() - 0.5) * 0.24);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const [a, b] = [1.2 + end[i], 1.2 + end[j]];
      const [e, f] = [-1.2 + end[(i + 3) % n], -1.2 + end[(j + 3) % n]];
      const c = tone(BARK, i % 2 ? 1.08 : 0.94);
      s.poly([p(i, r, a), p(j, r, b), p(j, r, f), p(i, r, e)].reverse(), c);
      s.poly([p(i, q, a), p(j, q, b), p(j, q, f), p(i, q, e)], tone(BARK, 0.5));
      s.poly([p(i, q, a), p(j, q, b), p(j, r, b), p(i, r, a)].reverse(), rgb(C.woodLight));
      s.poly([p(i, q, e), p(j, q, f), p(j, r, f), p(i, r, e)], rgb(C.woodLight));
    }
    // a broken branch, moss on top, mushrooms
    limb(s, [0.45, 0.8, 0.1], [0.72, 1.22, 0.28], 0.12, 0.09, BARK);
    s.put({ x: 0.72, y: 1.22, z: 0.28, tilt: -1.05, turn: 0.6 }, () =>
      s.disc(0.1, C.woodLight, { sides: 6 }),
    );
    for (const [x, z] of [
      [-0.75, 0.02],
      [-0.3, -0.12],
      [0.05, 0.1],
    ])
      crown(s, [x, 0.88, z], 0.27, tone(C.moss, 1 + rnd() * 0.3), rnd, { squash: 0.38, seg: 7 });
    for (const [x, k] of [
      [-0.62, 1],
      [-0.4, 0.75],
      [0.95, 0.8],
    ])
      s.at(x, 0, 0.5, () => s.scaled(k, () => toadstool(s, 0.26, 0.15, C.red, C.white)));
  },
});

export const logPile = model('log-pile', {
  tags: ['log', 'wood', 'forest', 'sawmill', 'cover', 'firewood'],
  solid: { w: 2.4, d: 1.6, h: 1.2 },
  build(s, { rnd }) {
    for (const [z, y] of [
      [-0.52, 0.27],
      [0, 0.27],
      [0.52, 0.27],
      [-0.26, 0.72],
      [0.26, 0.72],
      [0, 1.17],
    ])
      s.put({ x: (rnd() - 0.5) * 0.24, y, z, tilt: rnd() }, () =>
        logX(s, 0.265, 2.4, tone(BARK, 0.88 + rnd() * 0.3), 8),
      );
    for (const x of [-0.75, 0.75])
      for (const z of [-0.86, 0.86])
        s.block(0.1, 0.95, 0.1, C.woodDark, { x, z, top: C.woodLight });
  },
});

// ---------------------------------------------------------------- bushes, grass, flowers

export const berryBush = model('berry-bush', {
  tags: ['bush', 'berries', 'forest', 'garden', 'hideout', 'season'],
  solid: { r: 0.6, h: 1 },
  variants: 4,
  build(s, { variant, rnd }) {
    const leaf = [0x3f9a40, 0xd9702a, 0x4a8a5e, 0x6cba48][variant];
    crown(s, [0, 0.5, 0], 0.68, leaf, rnd, { squash: 0.8, seg: 8, rings: 3 });
    crown(s, [0.48, 0.36, 0.2], 0.42, tone(leaf, 0.9), rnd, { seg: 7 });
    crown(s, [-0.46, 0.38, 0.14], 0.46, tone(leaf, 1.1), rnd, { seg: 7 });
    if (variant === SEASON.winter) {
      drift(s, [0, 0.86, 0], 0.5, rnd, { squash: 0.42, seg: 8 });
      drift(s, [-0.48, 0.64, 0.14], 0.32, rnd, { squash: 0.45, seg: 7 });
      drift(s, [0.5, 0.58, 0.2], 0.28, rnd, { squash: 0.45, seg: 7 });
    }
    // berries (in spring: blossoms) that stick out all around
    const c = [C.red, C.violet, C.red, C.white][variant];
    for (let i = 0; i < 13; i++) {
      const a = i * 2.4 + rnd() * 0.4;
      const up = 0.15 + ((i * 7) % 13) / 17;
      const d = Math.cos(up) * 0.8;
      s.at(Math.sin(a) * d, 0.26 + Math.sin(up) * 0.75, Math.cos(a) * d * 0.86, () =>
        s.ball(0.075, c, { sides: 5, rings: 3 }),
      );
    }
  },
});

const hedgeColor = (variant: number) => [0x3b8f3f, 0xc8702c, 0x3f7f56, 0x5fae44][variant];
/** a clipped hedge: a block with chamfered edges, darker below, tufts on it */
function hedgeBlock(s: Sculpt, w: number, d: number, variant: number, rnd: () => number) {
  const c = hedgeColor(variant);
  s.block(w, 1.15, d, c, { top: tone(c, 1.2), bevel: 0.12 });
  s.block(w + 0.05, 0.4, d + 0.05, tone(c, 0.86), { bevel: 0.03 });
  const n = Math.round(w * d * 5);
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n - 0.5) * (w - 0.4);
    crown(s, [x, 1.13, (rnd() - 0.5) * (d - 0.4)], 0.17, tone(c, 1.1 + rnd() * 0.25), rnd, {
      squash: 0.5,
      seg: 5,
    });
  }
  // leaves on the walls: little lighter and darker patches
  for (let i = 0; i < w * 5; i++) {
    const [x, y] = [(rnd() - 0.5) * (w - 0.3), 0.48 + rnd() * 0.38];
    const f = i % 2 ? 1 : -1;
    s.put({ z: (f * d) / 2, turn: f > 0 ? 0 : Math.PI }, () =>
      s.panel(0.16, 0.12, tone(c, rnd() < 0.5 ? 1.16 : 0.88), { x, y, z: 0.012 }),
    );
  }
  if (variant === SEASON.winter) s.block(w - 0.06, 0.2, d - 0.06, C.snow, { y: 1.1, bevel: 0.1 });
}

export const hedge = model('hedge', {
  tags: ['hedge', 'garden', 'maze', 'wall', 'cover', 'modular', 'season'],
  solid: { w: 2, d: 0.7, h: 1.2 },
  variants: 4,
  build: (s, { variant, rnd }) => hedgeBlock(s, 2, 0.7, variant, rnd),
});

export const hedgeEnd = model('hedge-end', {
  tags: ['hedge', 'garden', 'maze', 'corner', 'topiary', 'modular', 'season'],
  solid: { w: 0.8, d: 0.8, h: 1.9 },
  variants: 4,
  build(s, { variant, rnd }) {
    // a post of hedge with a ball on it: corners, ends and crossings of the maze
    const c = hedgeColor(variant);
    s.block(0.84, 1.3, 0.84, c, { top: tone(c, 1.2), bevel: 0.12 });
    s.block(0.89, 0.4, 0.89, tone(c, 0.86), { bevel: 0.03 });
    crown(s, [0, 1.65, 0], 0.43, tone(c, 1.12), rnd, {
      squash: 0.95,
      seg: 9,
      rings: 3,
      jitter: 0.07,
    });
    if (variant === SEASON.winter)
      drift(s, [0, 1.86, 0], 0.35, rnd, { squash: 0.6, seg: 8, jitter: 0.08 });
  },
});

export const hedgeArch = model('hedge-arch', {
  tags: ['hedge', 'garden', 'maze', 'gate', 'arch', 'start', 'season'],
  variants: 4,
  build(s, { variant, rnd }) {
    const c = hedgeColor(variant);
    s.mirror(() => {
      s.block(0.6, 1.75, 0.8, c, { x: 1.1, bevel: 0.03 });
      s.block(0.66, 0.4, 0.86, tone(c, 0.86), { x: 1.1, bevel: 0.03 });
    });
    const ring = (r: number, k = 1): V2[] =>
      Array.from({ length: 9 }, (_, i) => {
        const a = (i / 8) * Math.PI;
        return [Math.cos(a) * r, Math.sin(a) * r * k];
      });
    s.at(0, 1.75, 0, () =>
      s.extrude([...ring(1.42, 0.9), ...ring(0.8).reverse()], 0.82, tone(c, 1.04), {
        side: tone(c, 1.14),
      }),
    );
    for (let i = 0; i < 9; i++) {
      const a = (i / 8) * Math.PI;
      const p: V3 = [Math.cos(a) * 1.36, 1.75 + Math.sin(a) * 1.22, (rnd() - 0.5) * 0.5];
      crown(s, p, 0.22, variant === SEASON.winter ? C.snow : tone(c, 1.25), rnd, {
        seg: 5,
        squash: 0.7,
      });
      if (variant !== SEASON.winter)
        for (const f of [1, -1])
          s.put(
            {
              x: p[0] * 0.82,
              y: 1.75 + (p[1] - 1.75) * 0.84,
              z: f * 0.42,
              tilt: (f * Math.PI) / 2,
            },
            () => blossom(s, 0.13, [C.pink, C.yellow, 0, C.white][variant], C.yellow),
          );
    }
  },
});

export const grassTuft = model('grass-tuft', {
  tags: ['grass', 'meadow', 'plant', 'clutter', 'season'],
  variants: 4,
  build(s, { variant, rnd }) {
    const colors = [
      GRASS,
      [0xd8b04a, 0xe8c86a, 0xb88a3a],
      [0xc8d8e8, 0xf0f4ff, 0x9ab0b8],
      [0x8ad84a, 0x6cc044, 0xa8e85a],
    ][variant];
    tuft(s, rnd, { n: 11, r: 0.24, h: 0.46, w: 0.1, colors });
  },
});

export const tallGrass = model('tall-grass', {
  tags: ['grass', 'savanna', 'hideout', 'meadow', 'season'],
  variants: 4,
  build(s, { variant, rnd }) {
    const colors = [
      GRASS,
      [0xe0b850, 0xf0d070, 0xc09840],
      [0xc8d8e8, 0xf0f4ff, 0x9ab0b8],
      [0x8ad84a, 0x6cc044, 0xa8e85a],
    ][variant];
    s.dome(0.5, tone(colors[2], 0.75), { sides: 7, rings: 2, squash: 0.4 });
    tuft(s, rnd, { n: 34, r: 0.6, h: 1.25, w: 0.15, colors, lean: 0.22 });
  },
});

export const reeds = model('reeds', {
  tags: ['reeds', 'pond', 'swamp', 'lake', 'plant', 'hideout'],
  build(s, { rnd, range }) {
    tuft(s, rnd, {
      n: 15,
      r: 0.42,
      h: 1.35,
      w: 0.12,
      colors: [0x6aa83a, 0x86c04a, 0x4f8f3a],
      lean: 0.2,
    });
    for (let i = 0; i < 6; i++) {
      const a = i * 2.4;
      const d = 0.1 + i * 0.055;
      const h = range(1.3, 1.75);
      const [x, z] = [Math.cos(a) * d, Math.sin(a) * d];
      s.put({ x, z, roll: -x * 0.25, tilt: z * 0.25 }, () => {
        s.block(0.05, h, 0.05, 0x8fb04a);
        s.at(0, h - 0.34, 0, () => s.cyl(0.08, 0.34, 0x7a4a2a, { sides: 6, cap: 0x9a6438 }));
        s.block(0.03, 0.12, 0.03, C.straw, { y: h });
      });
    }
  },
});

export const waterLily = model('water-lily', {
  tags: ['lily', 'pond', 'water', 'plant', 'platform', 'frog'],
  variants: 3,
  build(s, { rnd, variant }) {
    flat(s, () => {
      const pad = (x: number, z: number, r: number, turn: number, c: Color) =>
        s.put({ x, z, turn }, () => {
          // a round leaf with a notch
          const n = 11;
          const p = (i: number, k: number, y: number): V3 => {
            const a = 0.25 + (i / n) * (TAU - 0.5);
            return [Math.sin(a) * k, y, Math.cos(a) * k];
          };
          for (let i = 0; i < n; i++) {
            s.poly([p(i, r, 0.07), p(i + 1, r, 0.07), [0, 0.04, 0]], tone(c, i % 2 ? 1 : 1.08));
            s.poly(
              [p(i, r * 0.94, 0), p(i + 1, r * 0.94, 0), p(i + 1, r, 0.07), p(i, r, 0.07)],
              tone(c, 0.7),
            );
          }
        });
      pad(0, 0, 0.55, 0.4, 0x4aa84a);
      pad(0.78, 0.28, 0.34, 2.2, 0x5cba52);
      pad(-0.3, 0.76, 0.28, 4 + rnd(), 0x3f9a48);
      if (variant === 2) return;
      const c = variant ? C.white : 0xff7ab8;
      s.at(0.05, 0.07, 0.02, () => {
        blossom(s, 0.34, tone(c, 0.9), C.yellow, { petals: 7, cup: 0.45 });
        s.put({ y: 0.03, turn: 0.4 }, () =>
          blossom(s, 0.24, tone(c, 1.1), C.yellow, { petals: 6, cup: 0.85 }),
        );
      });
    });
  },
});

export const wildFlowers = model('wild-flowers', {
  tags: ['flowers', 'meadow', 'garden', 'plant', 'spring', 'clutter'],
  variants: 4,
  build(s, { variant, rnd, pick }) {
    tuft(s, rnd, { n: 10, r: 0.42, h: 0.34, w: 0.1, colors: GRASS });
    const heads = [
      [C.white, C.yellow, C.pink, 0x9a7cff],
      [0xff4a3c, 0xff4a3c, 0xff6a4a],
      [0x5a8cff, 0x7a6cff, 0x8ab8ff],
      [C.yellow, C.orange, C.pink, C.red],
    ][variant];
    for (let i = 0; i < 8; i++) {
      const a = i * 2.4 + rnd() * 0.5;
      const d = 0.1 + 0.42 * Math.sqrt(i / 8);
      const h = 0.36 + rnd() * 0.26;
      const c = pick(heads);
      const [x, z] = [Math.cos(a) * d, Math.sin(a) * d];
      s.put({ x, z, tilt: 0.16 + z * 0.3, roll: -x * 0.3 }, () => {
        s.block(0.05, h, 0.05, 0x4c9a3a);
        s.at(0, h, 0, () => {
          if (variant === 3)
            // tulips
            s.lathe(
              [
                [0.05, -0.02],
                [0.11, 0.07],
                [0.08, 0.2],
              ],
              [tone(c, 0.85), c],
              { sides: 5, cap: tone(c, 0.6) },
            );
          else
            s.tilt(0.3, () =>
              blossom(s, 0.15, c, variant === 1 ? C.ink : c === C.yellow ? C.orange : C.yellow),
            );
        });
      });
    }
  },
});

export const sunflower = model('sunflower', {
  tags: ['flower', 'garden', 'farm', 'plant', 'summer'],
  build(s, { rnd, range }) {
    const h = range(1.55, 1.85);
    limb(s, [0, 0, 0], [0.05, h * 0.6, 0], 0.06, 0.05, 0x4c9a3a);
    limb(s, [0.05, h * 0.6, 0], [0, h, 0.06], 0.05, 0.045, 0x5caa44);
    for (const [y, a] of [
      [0.35, 0.3],
      [0.6, 3.2],
      [0.85, 1.4],
      [1.05, 4.6],
    ]) {
      const [x, z] = [Math.cos(a), Math.sin(a)];
      blade(
        s,
        [0.03, y, 0],
        [x * 0.55, y + 0.12, z * 0.55],
        0.26,
        tone(0x58b03c, 0.9 + rnd() * 0.2),
        0.05,
      );
    }
    s.put({ y: h, z: 0.08, tilt: 0.12 }, () => {
      const n = 12;
      for (let i = 0; i < n; i++)
        s.roll((i / n) * TAU, () =>
          s.sheet(
            [
              [-0.09, 0.15, 0.02],
              [0.09, 0.15, 0.02],
              [0, 0.43, i % 2 ? 0.05 : -0.01],
            ],
            i % 2 ? C.yellow : 0xffb82e,
          ),
        );
      s.at(0, 0, -0.04, () =>
        s.cyl(0.22, 0.12, 0x7a4a26, { axis: 'z', top: 0.17, sides: 10, cap: 0x5a3420 }),
      );
      s.disc(0.09, 0x8a5a30, { sides: 7, z: 0.095 });
    });
  },
});

export const mushrooms = model('mushrooms', {
  tags: ['mushroom', 'forest', 'fairy', 'clutter', 'night'],
  variants: 3,
  build(s, { variant, rnd }) {
    const list: V3[] = [
      [0, 0, 0.5],
      [0.3, 0.12, 0.34],
      [-0.26, 0.18, 0.28],
      [0.1, 0.36, 0.2],
      [-0.12, -0.3, 0.3],
    ];
    for (const [x, z, h] of list)
      s.put({ x, z, roll: -x * 0.5, tilt: z * 0.3, turn: rnd() * 3 }, () => {
        if (variant < 2)
          toadstool(
            s,
            h,
            h * (variant ? 0.62 : 0.52),
            variant ? 0xa8683a : C.red,
            variant ? undefined : C.white,
          );
        else {
          s.cyl(h * 0.13, h * 0.8, 0x7a6cc0, { top: h * 0.1, sides: 6 });
          s.at(0, h * 0.6, 0, () =>
            s.glow(() =>
              s.lathe(
                [
                  [h * 0.46, 0],
                  [h * 0.36, h * 0.24],
                  [0, h * 0.48],
                ],
                [C.teal, mixColor(C.teal, C.white, 0.35)],
                { sides: 7, base: C.blue },
              ),
            ),
          );
        }
      });
  },
});

export const giantMushroom = model('giant-mushroom', {
  tags: ['mushroom', 'fairy', 'forest', 'landmark', 'jump', 'platform', 'night'],
  solid: { r: 0.45, h: 2.6 },
  variants: 3,
  build(s, { variant, rnd }) {
    const c = [C.red, 0x8a5cff, C.orange][variant];
    const stem = variant === 1 ? 0xb8a8e8 : C.bone;
    s.lathe(
      [
        [0.62, 0],
        [0.42, 0.5],
        [0.34, 1.2],
        [0.4, 1.75],
      ],
      [tone(stem, 0.9), stem, tone(stem, 1.05)],
      { sides: 9, cap: false },
    );
    // the ring on the stem
    s.lathe(
      [
        [0.58, 1.18],
        [0.35, 1.42],
      ],
      tone(stem, 1.1),
      { sides: 9, cap: false, base: tone(stem, 0.7) },
    );
    s.at(0, 1.7, 0, () => {
      s.lathe(
        [
          [0.42, 0.06],
          [1.4, 0],
          [1.5, 0.16],
          [1.24, 0.62],
          [0.7, 0.95],
          [0, 1.06],
        ],
        [tone(C.straw, 0.9), tone(c, 0.78), c, tone(c, 1.1), tone(c, 1.2)],
        { sides: 12, base: false },
      );
      // the gills
      s.ring(
        12,
        0,
        () => s.beam([0, 0.03, 0.45], [0, 0, 1.32], 0.05, tone(C.straw, 0.7), 0.05),
        0.1,
      );
      const dot = (a: number, up: number, r: number) => {
        // on the cap's bands: how far out, how high, how steep
        const [d, y, t] = up === 0 ? [1.38, 0.4, 1.02] : [0.98, 0.79, 0.55];
        const draw = () =>
          s.turn(a, () =>
            s.put({ y, z: d, tilt: t }, () =>
              s.cyl(r, 0.07, variant === 1 ? C.cyan : C.white, {
                sides: 7,
                top: r * 0.8,
                base: false,
              }),
            ),
          );
        if (variant === 1) s.glow(draw);
        else draw();
      };
      for (let i = 0; i < 6; i++) dot((i / 6) * TAU + 0.26, 0, 0.14 + (i % 2) * 0.07);
      for (let i = 0; i < 4; i++) dot((i / 4) * TAU + 0.8, 1, 0.13 + (i % 2) * 0.05);
      s.at(0, 1.02, 0, () =>
        s.cyl(0.2, 0.07, variant === 1 ? C.cyan : C.white, { sides: 7, top: 0.15 }),
      );
    });
    // a little door for whoever lives there
    if (variant === 2) {
      s.at(0, 0.02, 0.5, () =>
        s.tilt(-0.18, () => {
          s.extrude(arch(0.28, 0.66), 0.1, C.woodDark);
          s.extrude(arch(0.21, 0.58), 0.15, C.wood);
          s.at(0.11, 0.3, 0.09, () => s.ball(0.035, C.gold, { sides: 5, rings: 3 }));
        }),
      );
      s.put({ y: 1.02, z: 0.39 }, () => s.glow(() => s.disc(0.12, 0xffd98a, { sides: 8 })));
    } else s.at(0.72, 0, 0.5, () => toadstool(s, 0.4, 0.24, c, C.white));
    crown(s, [-0.6, 0.05, 0.35], 0.24, C.moss, rnd, { squash: 0.6, seg: 6 });
  },
});

/** a door's outline: r wide to each side, h high, round at the top */
const arch = (r: number, h: number): V2[] => [
  [-r, 0],
  [r, 0],
  ...Array.from({ length: 7 }, (_, i): V2 => {
    const a = (i / 6) * Math.PI;
    return [Math.cos(a) * r, h - r + Math.sin(a) * r];
  }),
];

// ---------------------------------------------------------------- desert

export const cactus = model('cactus', {
  tags: ['cactus', 'desert', 'western', 'plant', 'obstacle'],
  solid: { r: 0.35, h: 2.2 },
  variants: 3,
  build(s, { variant, rnd }) {
    const c = 0x3f9a58;
    // a ribbed column: every second side is darker
    const column = (r: number, h: number) => {
      s.lathe(
        [
          [r * 0.86, 0],
          [r, h * 0.3],
          [r, h - r * 0.8],
          [r * 0.66, h - r * 0.2],
          [0, h],
        ],
        [tone(c, 0.9), c, tone(c, 1.08), tone(c, 1.2)],
        { sides: 8 },
      );
      s.ring(4, r * 0.93, () =>
        s.block(r * 0.24, h - r * 0.9, r * 0.12, tone(c, 1.3), { y: 0.02 }),
      );
    };
    const bloom = (x: number, y: number, z: number, k = 1) =>
      s.at(x, y, z, () => blossom(s, 0.17 * k, C.pink, C.yellow, { cup: 0.7 }));
    if (variant === 0) {
      column(0.27, 2.3);
      bloom(0, 2.27, 0);
      s.mirror((side) => {
        const y = side > 0 ? 0.85 : 1.15;
        limb(s, [0.2, y, 0], [0.56, y + 0.05, 0], 0.15, 0.17, c, 7);
        s.at(0.6, y - 0.12, 0, () => column(0.18, side > 0 ? 1.05 : 0.75));
        if (side > 0) bloom(0.6, y + 0.9, 0, 0.8);
      });
    } else if (variant === 1) {
      // round ones
      for (const [x, z, r] of [
        [0, 0, 0.46],
        [0.52, 0.24, 0.27],
        [-0.4, 0.4, 0.22],
      ])
        s.at(x, 0, z, () => {
          // ribs: twenty corners, every second one further in
          const line: V2[] = [
            [r * 0.72, 0],
            [r, r * 0.6],
            [r * 0.92, r * 1.15],
            [r * 0.45, r * 1.6],
            [0, r * 1.62],
          ];
          const n = 20;
          const p = (i: number, k: number): V3 => {
            const q = line[k][0] * (i % 2 ? 0.84 : 1.04);
            return [Math.sin((i / n) * TAU) * q, line[k][1], Math.cos((i / n) * TAU) * q];
          };
          for (let k = 0; k < 4; k++)
            for (let i = 0; i < n; i++) {
              const pts = [p(i, k), p(i + 1, k), p(i + 1, k + 1), p(i, k + 1)];
              if (k === 3) pts.length = 3;
              s.poly(pts, tone(c, (0.88 + k * 0.1) * (i % 2 ? 1.18 : 0.92)));
            }
          bloom(0, r * 1.6, 0, r * 2.4);
        });
    } else {
      // a prickly pear: flat pads on pads
      const pad = (
        x: number,
        y: number,
        z: number,
        r: number,
        roll: number,
        turn: number,
        k: number,
      ) =>
        s.put({ x, y, z, turn, roll }, () =>
          s.at(0, r * 1.1, 0, () => {
            s.scaled([1, 1.25, 0.34], () => s.ball(r, tone(c, k), { sides: 8, rings: 6 }));
            if (r < 0.3)
              for (const q of [-0.5, 0.15, 0.7])
                s.put({ x: Math.sin(q) * r * 0.92, y: Math.cos(q) * r * 1.16, roll: -q }, () =>
                  s.lathe(
                    [
                      [0.05, 0],
                      [0.075, 0.09],
                      [0, 0.17],
                    ],
                    [C.pink, tone(C.pink, 1.2)],
                    { sides: 5 },
                  ),
                );
          }),
        );
      pad(0, 0.06, 0, 0.4, 0, 0, 0.9);
      pad(0.24, 0.68, 0.03, 0.29, -0.6, 0.2, 1.05);
      pad(-0.24, 0.7, 0, 0.28, 0.65, -0.25, 1.12);
      pad(0.02, 0.92, 0, 0.26, 0.04, 0.5, 1.2);
      pad(0.42, 0.12, 0.12, 0.25, -0.9, 0.5, 1.08);
    }
    // sand and pebbles at the foot
    s.dome(0.62, C.sand, { sides: 8, rings: 2, squash: 0.14 });
    s.at(0.5, 0, 0.42, () => s.rock(0.12, 0xc09070, rnd, { sides: 5 }));
  },
});

export const agave = model('agave', {
  tags: ['agave', 'aloe', 'desert', 'plant', 'garden', 'island'],
  solid: { r: 0.4, h: 0.6 },
  variants: 2,
  build(s, { variant, rnd }) {
    const c = variant ? 0x9ab84a : 0x4fae8c;
    const leaf = (a: number, out: number, up: number, w: number, k: number) => {
      const [x, z] = [Math.cos(a), Math.sin(a)];
      blade(s, [x * 0.08, 0.04, z * 0.08], [x * out, up, z * out], w, tone(c, k), 0.06);
    };
    for (let i = 0; i < 9; i++) leaf((i / 9) * TAU, 0.82 + rnd() * 0.1, 0.42, 0.26, 0.88);
    for (let i = 0; i < 7; i++) leaf((i / 7) * TAU + 0.3, 0.56 + rnd() * 0.08, 0.7, 0.23, 1.02);
    for (let i = 0; i < 5; i++) leaf((i / 5) * TAU + 0.1, 0.24, 0.92, 0.19, 1.14);
    if (variant) {
      // it blooms once in its life
      s.block(0.07, 2.1, 0.07, 0x9ab84a);
      for (let i = 0; i < 6; i++)
        s.put({ y: 1.25 + i * 0.16, turn: i * 2.4 }, () => {
          const l = 0.42 - i * 0.05;
          limb(s, [0, 0, 0], [0, 0.08, l], 0.03, 0.03, 0x9ab84a, 4);
          s.at(0, 0.02, l, () =>
            s.scaled([1, 0.7, 1], () => s.ball(0.14, C.yellow, { sides: 6, rings: 3 })),
          );
        });
      s.at(0, 2.15, 0, () => s.ball(0.12, C.yellow, { sides: 6, rings: 3 }));
    }
  },
});

export const tumbleweed = model('tumbleweed', {
  tags: ['tumbleweed', 'desert', 'western', 'moving', 'obstacle'],
  solid: { r: 0.4, h: 0.9 },
  build(s) {
    // the ball itself is the part that rolls; a wisp of dust stays on the ground
    s.dome(0.3, C.sand, { sides: 7, rings: 2, squash: 0.12 });
  },
  parts: [
    {
      at: [0, 0.48, 0],
      motion: [
        { kind: 'spin', axis: 'z', speed: -3 },
        { kind: 'bob', height: 0.05, period: 0.9 },
      ],
      build(s, { rnd }) {
        for (let i = 0; i < 9; i++)
          s.put({ turn: i * 1.1 + rnd(), tilt: rnd() * 3, roll: rnd() * 3 }, () =>
            s.torus(0.36 + rnd() * 0.07, 0.028, [0xb8854a, 0xd8a860, 0x94683a][i % 3], {
              sides: 9,
              tube: 3,
              y: (rnd() - 0.5) * 0.34,
            }),
          );
        s.ball(0.3, 0x8a6038, { sides: 7, rings: 4 });
        // loose twigs stick out
        for (let i = 0; i < 9; i++)
          s.put({ turn: i * 2.4, tilt: i * 0.9 + rnd() }, () =>
            s.beam([0.1, 0, 0.25], [-0.12, 0.1, 0.47], 0.05, i % 2 ? 0xd8a860 : 0x94683a),
          );
      },
    },
  ],
});

// ---------------------------------------------------------------- rocks

/** the rocks' colours: grey, mossy, desert, snowy (the `variant` of all of them) */
const ROCKS = [0x9088a4, 0x7f7a92, 0xc97a4a, 0x8a90b0] as const;
/** moss, sand or snow lying on a rock */
const cover = (s: Sculpt, variant: number, p: V3, r: number, rnd: () => number) => {
  if (variant === 0) return;
  const c = [0, 0x5a9e40, 0xe8b070, C.snow][variant];
  crown(s, p, r, c, rnd, { squash: 0.42, seg: 8 });
};

export const fieldRock = model('field-rock', {
  tags: ['rock', 'stone', 'forest', 'desert', 'mossy', 'cover'],
  solid: { r: 0.5, h: 0.6 },
  variants: 4,
  build(s, { variant, rnd }) {
    const c = ROCKS[variant];
    s.rock(0.62, c, rnd, { squash: 0.85 });
    s.at(0.58, 0, 0.28, () => s.rock(0.32, tone(c, 0.94), rnd, { sides: 6 }));
    s.at(-0.52, 0, 0.38, () => s.rock(0.2, tone(c, 1.08), rnd, { sides: 6 }));
    cover(s, variant, [-0.05, 0.55, -0.02], 0.44, rnd);
    if (variant) cover(s, variant, [0.58, 0.25, 0.28], 0.22, rnd);
  },
});

export const bigBoulder = model('big-boulder', {
  tags: ['rock', 'boulder', 'landmark', 'cover', 'mountain', 'hideout'],
  solid: { r: 1.3, h: 2 },
  variants: 4,
  build(s, { variant, rnd }) {
    const c = ROCKS[variant];
    s.rock(1.6, c, rnd, { squash: 1, sides: 9, rough: 0.18 });
    s.at(1.35, 0, 0.7, () => s.rock(0.7, tone(c, 0.92), rnd, { sides: 7 }));
    s.at(-1.25, 0, 0.75, () => s.rock(0.5, tone(c, 1.06), rnd, { sides: 6 }));
    s.at(-0.3, 0, 1.55, () => s.rock(0.28, tone(c, 0.96), rnd, { sides: 6 }));
    cover(s, variant, [-0.05, 1.78, 0], 0.85, rnd);
    if (variant) cover(s, variant, [1.35, 0.58, 0.7], 0.45, rnd);
    if (variant === 1) s.at(-0.62, 0, 1.5, () => toadstool(s, 0.3, 0.17, C.red, C.white));
  },
});

export const cliffWall = model('cliff-wall', {
  tags: ['cliff', 'rock', 'wall', 'mountain', 'canyon', 'modular', 'border'],
  solid: { w: 4, d: 2, h: 3 },
  variants: 3,
  build: (s, { variant, rnd }) =>
    cliff(
      s,
      straightPath(4, 0.8, 7),
      [
        [2, -1],
        [-2, -1],
      ],
      3,
      rnd,
      CLIFFS[variant],
    ),
});

export const cliffCorner = model('cliff-corner', {
  tags: ['cliff', 'rock', 'corner', 'mountain', 'canyon', 'modular', 'border'],
  solid: { w: 2, d: 2, h: 3 },
  variants: 3,
  // fills the cell to the right of a cliff-wall; turned by a quarter, the next wall goes on
  build: (s, { variant, rnd }) =>
    cliff(s, cornerPath(-1, 0.8), [[-1, -1]], 3, rnd, CLIFFS[variant]),
});

export const cliffRamp = model('cliff-ramp', {
  tags: ['cliff', 'ramp', 'rock', 'way', 'mountain', 'modular'],
  variants: 3,
  build(s, { variant, rnd }) {
    // a way up between two rows of rocks: 3 m high, as the walls
    const look = CLIFFS[variant];
    const path = [0xc09058, 0xf0c890, 0xdce6f8][variant];
    s.at(0, 0, 0, () => s.wedge(2.7, 3, 5, look.rock, look.top));
    const slope = Math.atan2(3, 5);
    s.put({ y: 1.5, tilt: slope }, () => {
      for (let i = 0; i < 6; i++)
        s.block(1.5 + rnd() * 0.3, 0.05, 0.5, tone(path, 0.94 + rnd() * 0.12), {
          x: (rnd() - 0.5) * 0.2,
          y: 0.0,
          z: 2.45 - i * 0.95,
        });
    });
    for (const side of [-1, 1])
      for (let i = 0; i < 5; i++) {
        const z = 2.2 - i * 1.08;
        s.at(side * 1.3, Math.max(0, (2.5 - z) * 0.6 - 0.35), z, () =>
          s.rock(0.46 + rnd() * 0.12, i % 2 ? look.layer : look.rock, rnd, { squash: 1, sides: 6 }),
        );
      }
  },
});

export const rockPlateau = model('rock-plateau', {
  tags: ['plateau', 'rock', 'platform', 'hill', 'canyon', 'stage'],
  solid: { r: 1.9, h: 1.4 },
  variants: 3,
  build(s, { variant, rnd }) {
    const look = CLIFFS[variant];
    const line = outline(12, 2, rnd, { rough: 0.1 });
    stack(
      s,
      [
        { line: grow(line, 1.12), y: 0 },
        { line: grow(line, 1.02), y: 0.5 },
        { line: grow(line, 1.07), y: 0.58 },
        { line: grow(line, 0.95), y: 1.2 },
      ],
      [look.rock, tone(look.layer, 1.15), look.layer],
      { rnd },
    );
    // the grass hangs over the edge
    const lip = grow(line, 1.03);
    for (let i = 0; i < 12; i++) {
      const [a, b] = [lip[i], lip[(i + 1) % 12]];
      const m: V2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const [la, lm] = [1.2, 0.92 + rnd() * 0.12];
      s.sheet(
        [
          [a[0], la, a[1]],
          [m[0], lm, m[1]],
          [m[0], 1.4, m[1]],
          [a[0], 1.4, a[1]],
        ],
        tone(look.top, 0.82),
      );
      s.sheet(
        [
          [m[0], lm, m[1]],
          [b[0], la, b[1]],
          [b[0], 1.4, b[1]],
          [m[0], 1.4, m[1]],
        ],
        tone(look.top, 0.82),
      );
    }
    lid(s, lip, 1.4, look.top);
    lid(s, grow(line, 0.7), 1.415, tone(look.top, 1.08));
    // a step to climb up
    s.at(0.5, 0, 2.35, () => s.rock(0.62, look.rock, rnd, { squash: 0.9, sides: 7 }));
    s.at(-1.6, 0, 1.75, () => s.rock(0.36, look.layer, rnd, { sides: 6 }));
  },
});

export const canyonArch = model('canyon-arch', {
  tags: ['arch', 'rock', 'desert', 'canyon', 'landmark', 'gate'],
  variants: 3,
  build(s, { variant, rnd }) {
    // a thick bow of layered rock: rings of corners along a half ellipse
    const look = CLIFFS[[1, 0, 2][variant]];
    const [n, m] = [12, 7];
    const ring = Array.from({ length: n + 1 }, (_, i) => {
      const a = (i / n) * Math.PI;
      const [cx, cy] = [-Math.cos(a) * 2.2, Math.sin(a) * 2.9];
      const thick = 1 - Math.sin(a) * 0.36;
      const l = Math.hypot(Math.cos(a) / 2.2, Math.sin(a) / 2.9);
      const [nx, ny] = [-Math.cos(a) / 2.2 / l, Math.sin(a) / 2.9 / l];
      return Array.from({ length: m }, (_, j): V3 => {
        const b = (j / m) * TAU;
        const q = thick * (0.86 + rnd() * 0.3);
        const o = Math.cos(b) * q * 0.85;
        return [cx + nx * o, Math.max(0, cy + ny * o), Math.sin(b) * q * 0.78];
      });
    });
    const c = [look.rock, tone(look.layer, 1.05), tone(look.rock, 1.1), look.layer];
    for (let i = 0; i < n; i++)
      for (let j = 0; j < m; j++) {
        const k = (j + 1) % m;
        const y = (ring[i][j][1] + ring[i + 1][k][1]) / 2;
        const col = c[Math.floor(y / 0.62) % 4];
        s.poly([ring[i][j], ring[i][k], ring[i + 1][k]], tone(col, 0.94 + rnd() * 0.12));
        s.poly([ring[i][j], ring[i + 1][k], ring[i + 1][j]], tone(col, 0.94 + rnd() * 0.12));
      }
    for (const [x, z, r] of [
      [-2.9, 0.7, 0.5],
      [2.75, 0.85, 0.62],
      [3.15, -0.3, 0.4],
      [-1.5, 0.85, 0.3],
    ])
      s.at(x, 0, z, () => s.rock(r, look.rock, rnd, { sides: 6 }));
    if (variant)
      for (const [x, y, r] of [
        [0, 3.38, 0.75],
        [-1.15, 3.08, 0.55],
        [1.2, 3.02, 0.55],
      ])
        crown(s, [x, y, 0], r, look.top, rnd, { squash: 0.36, seg: 7 });
  },
});

export const forestCave = model('forest-cave', {
  tags: ['cave', 'entrance', 'rock', 'mountain', 'landmark', 'hideout', 'spawn', 'mine'],
  solid: { w: 4.4, d: 2.6, h: 3 },
  variants: 4,
  build(s, { variant, rnd }) {
    const c = ROCKS[variant];
    // the hill behind, the dark hole, a bow of boulders around it
    s.put({ z: -0.5, scale: [2.4, 2.6, 1.6] }, () =>
      s.rock(1, tone(c, 0.9), rnd, { squash: 1, sides: 10, rough: 0.12 }),
    );
    s.at(0, 0, 0.75, () => s.extrude(arch(1.3, 2.2), 1, C.dark, { side: C.dark }));
    s.at(0, 0, 1.26, () => s.extrude(arch(0.95, 1.75), 0.012, C.ink));
    for (let i = 0; i < 11; i++) {
      const a = (i / 10) * Math.PI;
      const [x, y] = [-Math.cos(a) * 1.5, Math.sin(a) * 1.75 + (i % 10 ? 0.3 : 0)];
      s.put({ x, y: Math.max(0, y - 0.2), z: 1.15 + rnd() * 0.12, turn: rnd() * 3 }, () =>
        s.rock(0.42 + rnd() * 0.1, tone(c, 0.94 + rnd() * 0.18), rnd, { squash: 0.95, sides: 7 }),
      );
    }
    for (const [x, z, r] of [
      [-2.1, 0.9, 0.62],
      [2.2, 0.8, 0.7],
      [1.7, 1.7, 0.32],
    ])
      s.at(x, 0, z, () => s.rock(r, tone(c, 0.96), rnd, { sides: 7 }));
    cover(s, variant, [0, 2.88, -0.45], 1.35, rnd);
    cover(s, variant, [-1.5, 2.15, -0.3], 0.8, rnd);
    cover(s, variant, [1.55, 2.1, -0.4], 0.78, rnd);
    // two eyes look out of the dark
    s.glow(() => {
      for (const x of [0.2, 0.42])
        s.at(x, 0.8, 1.29, () =>
          s.scaled([0.8, 1.2, 1], () => s.disc(0.055, C.yellow, { sides: 6 })),
        );
    });
  },
});

export const crystalRock = model('crystal-rock', {
  tags: ['crystal', 'gem', 'rock', 'cave', 'loot', 'night', 'magic'],
  solid: { r: 0.6, h: 1.4 },
  tint: C.teal,
  build(s, { rnd, tint }) {
    s.rock(0.75, 0x6a6284, rnd, { squash: 0.55, sides: 8 });
    s.at(0.62, 0, 0.42, () => s.rock(0.3, 0x7a7294, rnd, { sides: 6 }));
    s.glow(() => {
      for (const [x, z, h, r, k] of [
        [0, 0, 1.35, 0.2, 1],
        [0.3, 0.12, 0.95, 0.15, 0.85],
        [-0.3, 0.1, 0.85, 0.15, 1.1],
        [0.05, 0.36, 0.62, 0.12, 0.92],
        [-0.12, -0.32, 0.8, 0.14, 0.8],
        [0.62, 0.45, 0.42, 0.09, 1.05],
      ])
        s.put({ x, y: 0.12, z, roll: -x * 0.9, tilt: z * 0.9 }, () =>
          facet(s, r, h, tone(tint, k)),
        );
    });
  },
});
/** a crystal whose sides differ, so that it does not look flat when it glows */
function facet(s: Sculpt, r: number, h: number, c: Color) {
  const n = 6;
  const p = (i: number, k: number, y: number): V3 => [
    Math.sin((i / n) * TAU) * k,
    y,
    Math.cos((i / n) * TAU) * k,
  ];
  for (let i = 0; i < n; i++) {
    const k = [1, 0.78, 0.62, 0.7, 0.86, 1.12][i];
    s.poly(
      [p(i, r * 0.75, 0), p(i + 1, r * 0.75, 0), p(i + 1, r, h * 0.7), p(i, r, h * 0.7)],
      tone(c, k),
    );
    s.poly([p(i, r, h * 0.7), p(i + 1, r, h * 0.7), [0, h, 0]], mixColor(tone(c, k), C.white, 0.3));
  }
}

export const steamGeyser = model('steam-geyser', {
  tags: ['geyser', 'water', 'steam', 'volcano', 'hazard', 'jump', 'moving'],
  solid: { r: 0.7, h: 0.5 },
  build(s, { rnd }) {
    const line = outline(10, 1, rnd, { rough: 0.1 });
    stack(
      s,
      [
        { line: grow(line, 1.15), y: 0 },
        { line: grow(line, 0.85), y: 0.14 },
        { line: grow(line, 0.8), y: 0.14 },
        { line: grow(line, 0.6), y: 0.36 },
        { line: grow(line, 0.42), y: 0.5 },
        { line: grow(line, 0.3), y: 0.36 },
      ],
      [0xe8a860, 0xf0d890, 0xc8885a, 0xe0b080, 0x8a5a70],
      { top: C.foam },
    );
    for (let i = 0; i < 4; i++)
      s.put({ turn: i * 1.7 + 0.4 }, () =>
        s.at(0, 0, 1.12, () => s.rock(0.15 + rnd() * 0.1, 0xb08070, rnd, { sides: 5 })),
      );
  },
  parts: [
    {
      // the column of water shoots up and falls back
      at: [0, -0.35, 0],
      motion: { kind: 'slide', to: [0, 0.75, 0], period: 1.7 },
      build(s, { rnd }) {
        s.lathe(
          [
            [0.2, 0.3],
            [0.15, 1.3],
            [0.24, 2],
          ],
          [tone(C.water, 1.35), C.foam],
          { sides: 7, base: false, cap: false },
        );
        crown(s, [0, 2.1, 0], 0.46, C.foam, rnd, { squash: 0.75, seg: 7 });
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * TAU;
          crown(
            s,
            [Math.cos(a) * 0.4, 1.95 - (i % 2) * 0.15, Math.sin(a) * 0.4],
            0.24,
            C.white,
            rnd,
            { seg: 5 },
          );
          s.at(Math.cos(a + 0.5) * 0.62, 1.55 - (i % 2) * 0.35, Math.sin(a + 0.5) * 0.62, () =>
            s.lathe(
              [
                [0, 0],
                [0.08, 0.08],
                [0, 0.26],
              ],
              C.ice,
              { sides: 5 },
            ),
          );
        }
      },
    },
    {
      at: [0, 2.75, 0],
      motion: { kind: 'pulse', amount: 0.16, period: 1.7, phase: -0.2 },
      build(s, { rnd }) {
        crown(s, [0.12, 0.2, 0], 0.34, C.white, rnd, { seg: 6 });
        crown(s, [-0.2, 0.5, 0.1], 0.24, C.white, rnd, { seg: 6 });
      },
    },
  ],
});

// ---------------------------------------------------------------- water

export const steppingStones = model('stepping-stones', {
  tags: ['stones', 'way', 'path', 'river', 'pond', 'garden', 'jump'],
  build(s, { rnd }) {
    // a way of five flat stones along z, 4 m
    for (let i = 0; i < 5; i++) {
      const line = outline(8, 0.36 + rnd() * 0.06, rnd, { rough: 0.12, sx: 1.12 });
      s.put(
        { x: (i % 2 ? 0.16 : -0.16) + (rnd() - 0.5) * 0.08, z: 1.65 - i * 0.82, turn: rnd() * 3 },
        () =>
          flat(s, () =>
            stack(
              s,
              [
                { line: grow(line, 1.05), y: 0 },
                { line, y: 0.12 },
                { line: grow(line, 0.86), y: 0.18 },
              ],
              [0x6a6480, 0x9a94ac],
              { top: tone(0xb0aac0, 0.95 + rnd() * 0.1) },
            ),
          ),
      );
    }
  },
});

const lilyPad = (s: Sculpt, x: number, z: number, r: number, turn: number) =>
  s.put({ x, y: 0.085, z, turn }, () => {
    for (let i = 0; i < 8; i++) {
      const p = (k: number): V3 => {
        const a = 0.3 + (k / 8) * (TAU - 0.6);
        return [Math.sin(a) * r, 0.025, Math.cos(a) * r];
      };
      s.poly([p(i), p(i + 1), [0, 0.01, 0]], tone(0x4aa84a, i % 2 ? 1 : 1.12));
    }
  });

export const forestPond = model('forest-pond', {
  tags: ['pond', 'water', 'lake', 'forest', 'garden', 'hazard'],
  build(s, { rnd }) {
    const line = outline(14, 1.75, rnd, { rough: 0.1, sx: 1.25 });
    pond(s, line);
    flat(s, () => {
      lilyPad(s, -0.8, 0.5, 0.3, 0.4);
      lilyPad(s, -0.35, 0.85, 0.22, 2);
      lilyPad(s, 1, -0.6, 0.28, 4);
      s.at(-0.78, 0.13, 0.48, () => blossom(s, 0.17, 0xff7ab8, C.yellow, { petals: 6, cup: 0.6 }));
    });
    // stones on the bank, reeds at the back
    for (const i of [1, 2, 5, 9, 12]) {
      const [x, z] = grow(line, 1.05, 0.08)[i];
      s.at(x, 0.02, z, () =>
        s.rock(0.2 + rnd() * 0.16, tone(0x9088a4, 0.9 + rnd() * 0.2), rnd, { sides: 6 }),
      );
    }
    for (const i of [7, 8]) {
      const [x, z] = grow(line, 0.95)[i];
      s.at(x, 0.04, z, () => {
        tuft(s, rnd, { n: 7, r: 0.22, h: 0.95, w: 0.1, colors: [0x6aa83a, 0x86c04a], lean: 0.2 });
        s.block(0.05, 1.1, 0.05, 0x8fb04a);
        s.at(0, 0.95, 0, () => s.cyl(0.07, 0.28, 0x7a4a2a, { sides: 6 }));
      });
    }
  },
  // rings on the water, as if a fish had been there
  parts: [0, 1].map((i) => ({
    at: [0.35, 0.1, 0.35],
    motion: [
      { kind: 'pulse', amount: 0.35, period: 3 },
      { kind: 'blink', period: 3, on: 0.55, phase: i * 0.12 },
    ],
    build(s) {
      const r = 0.2 + i * 0.22;
      const n = 12;
      const p = (k: number, q: number): V3 => [
        Math.sin((k / n) * TAU) * q,
        0,
        Math.cos((k / n) * TAU) * q,
      ];
      for (let k = 0; k < n; k++)
        s.poly([p(k, r), p(k + 1, r), p(k + 1, r - 0.05), p(k, r - 0.05)], rgb(C.foam));
    },
  })),
});

/** stations of a bend from the front edge (+z) to the right edge (+x) of a 4 × 4 m cell */
const streamPath = (bend: boolean): { p: V2; n: V2 }[] =>
  Array.from({ length: bend ? 8 : 5 }, (_, i) => {
    if (!bend) return { p: [0, -2 + i], n: [-1, 0] };
    // around the corner (2, 2), from (2, 0) to (0, 2)
    const a = (i / 7) * (Math.PI / 2);
    return { p: [2 - Math.sin(a) * 2, 2 - Math.cos(a) * 2], n: [-Math.sin(a), -Math.cos(a)] };
  });

function streamBed(s: Sculpt, bend: boolean, rnd: () => number) {
  const path = streamPath(bend);
  flat(s, () => {
    for (const k of [-1, 1]) {
      const band = (a: V2, b: V2, c: Color) =>
        k > 0 ? ribbon(s, path, a, b, c) : ribbon(s, path, [-b[0], b[1]], [-a[0], a[1]], c);
      band([0.62, 0.04], [0.74, 0.13], C.dirt);
      band([0.74, 0.13], [0.98, 0.13], tone(C.grass, 1.05));
      band([0.98, 0.13], [1.2, 0], tone(C.grass, 0.86));
    }
    ribbon(s, path, [-0.66, 0.05], [0.66, 0.05], tone(C.water, 1.22));
    ribbon(s, path, [-0.48, 0.062], [0.48, 0.062], C.water);
    // the cut banks at both ends (seen where no other piece follows)
    for (const [i, f] of [
      [0, 1],
      [path.length - 1, -1],
    ]) {
      const { p, n } = path[i];
      const at = (o: number, y: number): V3 => [p[0] + n[0] * o, y, p[1] + n[1] * o];
      const line = [
        at(-1.2, 0),
        at(1.2, 0),
        at(0.98, 0.13),
        at(0.74, 0.13),
        at(0.62, 0.05),
        at(-0.62, 0.05),
        at(-0.74, 0.13),
        at(-0.98, 0.13),
      ];
      for (const q of [
        [0, 5, 6, 7],
        [0, 1, 4, 5],
        [1, 2, 3, 4],
      ])
        s.poly(
          (f > 0 ? q : [...q].reverse()).map((k) => line[k]),
          rgb(C.dirt),
        );
    }
    // stones along the banks
    for (let i = 0; i < 6; i++) {
      const { p, n } = path[Math.min(path.length - 2, 1 + Math.floor(rnd() * (path.length - 2)))];
      const o = (i % 2 ? 0.8 : -0.8) + (rnd() - 0.5) * 0.12;
      s.at(p[0] + n[0] * o, 0.03, p[1] + n[1] * o, () =>
        s.rock(0.12 + rnd() * 0.12, tone(0x9088a4, 0.9 + rnd() * 0.2), rnd, { sides: 6 }),
      );
    }
  });
}
/** three sets of foam that take turns: the water runs */
const streamFoam = (bend: boolean) =>
  [0, 1, 2].map((k) => ({
    at: [0, 0.075, 0] as V3,
    motion: { kind: 'blink' as const, period: 0.9, on: 0.34, phase: -k / 3 },
    build(s: Sculpt) {
      const m = 4;
      for (let i = 0; i < m; i++) {
        const u = (i + k / 3 + 0.12) / m;
        const o = i % 2 ? 0.24 : -0.2;
        const [w, l] = [0.09, 0.34];
        s.put(bend ? { x: 2, z: 2, turn: (u * Math.PI) / 2 } : { x: o, z: -2 + u * 4 }, () =>
          s.at(0, 0, bend ? -(2 + o) : 0, () =>
            s.turn(bend ? Math.PI / 2 : 0, () =>
              s.tilt(-Math.PI / 2, () => s.panel(w, l, C.foam, { y: -l / 2 })),
            ),
          ),
        );
      }
    },
  }));

export const streamStraight = model('stream-straight', {
  tags: ['stream', 'river', 'water', 'modular', 'forest', 'garden', 'hazard'],
  build: (s, { rnd }) => streamBed(s, false, rnd),
  parts: streamFoam(false),
});

export const streamBend = model('stream-bend', {
  tags: ['stream', 'river', 'water', 'corner', 'modular', 'forest', 'garden', 'hazard'],
  build: (s, { rnd }) => streamBed(s, true, rnd),
  parts: streamFoam(true),
});

/** the falling water: height and distance from the cliff's middle, from the top down */
const FALL: V2[] = [
  [3.08, -0.9],
  [3.08, 1.14],
  [2.84, 1.36],
  [1.6, 1.46],
  [0.1, 1.56],
];
export const rockWaterfall = model('rock-waterfall', {
  tags: ['waterfall', 'water', 'cliff', 'rock', 'landmark', 'mountain', 'modular', 'moving'],
  solid: { w: 4, d: 2, h: 3 },
  variants: 3,
  build(s, { rnd, variant }) {
    const look = CLIFFS[variant];
    cliff(
      s,
      straightPath(4, 0.8, 7),
      [
        [2, -1],
        [-2, -1],
      ],
      3,
      rnd,
      look,
    );
    flat(s, () => {
      for (let i = 0; i + 1 < FALL.length; i++) {
        const [a, b] = [FALL[i], FALL[i + 1]];
        const strip = (x0: number, x1: number, lift: number, c: Color) =>
          s.poly(
            [
              [x0, b[0], b[1] + lift],
              [x1, b[0], b[1] + lift],
              [x1, a[0], a[1] + lift],
              [x0, a[0], a[1] + lift],
            ],
            rgb(c),
          );
        strip(-0.8, 0.8, 0, tone(C.water, 1.2));
        if (i) strip(-0.55, 0.55, 0.012, C.water);
      }
      // it is thick: its sides
      s.mirror(() => {
        for (let i = 1; i + 1 < FALL.length; i++) {
          const [a, b] = [FALL[i], FALL[i + 1]];
          s.poly(
            [
              [0.8, b[0], b[1]],
              [0.8, b[0], 0.6],
              [0.8, a[0], 0.6],
              [0.8, a[0], a[1]],
            ],
            tone(C.water, 0.95),
          );
        }
      });
    });
    // stones that hold the water at the edge, and the pool below
    for (const x of [-1.02, 1.02]) {
      s.at(x, 2.86, 0.78, () => s.rock(0.36, look.rock, rnd, { squash: 1, sides: 6 }));
      s.at(x * 1.02, 2.9, -0.2, () => s.rock(0.26, look.layer, rnd, { squash: 0.9, sides: 6 }));
      s.at(x * 1.15, 0, 1.5, () => s.rock(0.5, look.rock, rnd, { sides: 7 }));
    }
    s.at(0, 0, 2.15, () => {
      const line = outline(12, 1.1, rnd, { rough: 0.06, sx: 1.35 });
      pond(s, line, { rim: variant === 1 ? 0xe8b070 : look.top });
      for (const i of [1, 4, 9, 11]) {
        const [x, z] = grow(line, 1, 0.12)[i];
        s.at(x, 0.02, z, () => s.rock(0.18 + rnd() * 0.12, look.layer, rnd, { sides: 6 }));
      }
    });
    for (let i = 0; i < 6; i++)
      crown(s, [-0.75 + i * 0.3, 0.12, 1.62 + (i % 2) * 0.12], 0.24, C.foam, rnd, {
        squash: 0.7,
        seg: 6,
      });
  },
  parts: [
    ...[0, 1, 2].map((k) => ({
      at: [0, 0, 0] as V3,
      motion: { kind: 'blink' as const, period: 0.54, on: 0.34, phase: -k / 3 },
      build(s: Sculpt) {
        // streaks of foam: each set a third of a step lower
        for (let i = 0; i < 9; i++) {
          const x = -0.62 + i * 0.155;
          const top = 2.75 - [0.1, 0.62, 0.3, 0.84, 0, 0.5, 0.2, 0.72, 0.4][i] - k * 0.3;
          for (const y of [top, top - 0.9, top - 1.8]) {
            if (y < 0.55) continue;
            const z = (q: number) =>
              q > 1.6
                ? 1.36 + ((2.84 - q) / 1.24) * 0.1 + 0.03
                : 1.46 + ((1.6 - q) / 1.5) * 0.1 + 0.03;
            s.poly(
              [
                [x - 0.04, y - 0.42, z(y - 0.42)],
                [x + 0.04, y - 0.42, z(y - 0.42)],
                [x + 0.04, y, z(y)],
                [x - 0.04, y, z(y)],
              ],
              rgb(C.foam),
            );
          }
        }
      },
    })),
    {
      at: [0, 0.16, 1.85],
      motion: { kind: 'pulse' as const, amount: 0.12, period: 0.7 },
      build(s: Sculpt, { rnd }: { rnd: () => number }) {
        for (let i = 0; i < 5; i++)
          crown(s, [-0.6 + i * 0.3, (i % 2) * 0.12, (i % 2) * 0.1], 0.2, C.white, rnd, {
            squash: 0.8,
            seg: 6,
          });
      },
    },
  ],
});

export const footBridge = model('foot-bridge', {
  tags: ['bridge', 'wood', 'river', 'way', 'garden', 'park'],
  variants: 2,
  build(s, { variant }) {
    // it goes along x over a stream (3.4 m), with an arch; variant 1: painted red
    const [rail, plank] = variant ? [0xd8433c, 0xa8663c] : [C.wood, C.woodLight];
    const y = (x: number) => 0.62 * (1 - (x / 1.8) ** 2) + 0.06;
    const n = 11;
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) / n - 0.5) * 3.5;
      const slope = Math.atan((-2 * 0.62 * x) / 1.8 ** 2);
      s.put({ x, y: y(x), roll: slope }, () =>
        s.block(0.29, 0.08, 1.3, tone(plank, i % 2 ? 0.92 : 1.06)),
      );
    }
    for (const z of [-0.6, 0.6]) {
      const pts = [-1.75, -0.9, 0, 0.9, 1.75];
      for (let i = 0; i < 4; i++) {
        const [a, b] = [pts[i], pts[i + 1]];
        s.beam([a, y(a) - 0.1, z], [b, y(b) - 0.1, z], 0.13, tone(rail, 0.78), 0.18);
        s.beam([a, y(a) + 0.78, z], [b, y(b) + 0.78, z], 0.09, tone(rail, 1.12), 0.1);
        s.beam([a, y(a) + 0.42, z], [b, y(b) + 0.42, z], 0.05, rail, 0.07);
      }
      for (const x of pts) {
        const low = Math.abs(x) > 1.5 ? 0 : y(x) - 0.1;
        s.block(0.14, y(x) + 0.9 - low, 0.14, rail, { x, y: low, z, top: tone(rail, 1.2) });
      }
    }
  },
});

// ---------------------------------------------------------------- animals' homes

export const birdNest = model('bird-nest', {
  tags: ['nest', 'bird', 'eggs', 'loot', 'forest', 'clutter'],
  solid: { r: 0.35, h: 0.4 },
  variants: 2,
  build(s, { variant, rnd }) {
    // big enough to be found: a bowl of twigs
    s.lathe(
      [
        [0.3, 0],
        [0.46, 0.2],
        [0.44, 0.3],
        [0.34, 0.3],
        [0.26, 0.14],
      ],
      [0x7a5230, 0x9a6c40, 0xb88a54, 0x5a3a24],
      { sides: 10, cap: 0x6b4630 },
    );
    for (let i = 0; i < 13; i++)
      s.put({ y: 0.12 + (i % 4) * 0.06, turn: i * 2.4, tilt: (rnd() - 0.5) * 0.3 }, () =>
        s.beam(
          [-0.3, 0, 0.4],
          [0.32, 0.04 + rnd() * 0.08, 0.4],
          0.05,
          [0xb88a54, 0x8a6038, 0xd8b070][i % 3],
        ),
      );
    const egg = (x: number, z: number, c: Color) =>
      s.put({ x, y: 0.13, z, roll: x * 1.4, tilt: z }, () =>
        s.lathe(
          [
            [0.07, 0],
            [0.115, 0.1],
            [0.09, 0.2],
            [0, 0.27],
          ],
          [c, c, tone(c, 1.12)],
          { sides: 7 },
        ),
      );
    if (variant === 0) {
      egg(-0.12, 0.05, 0x8ad8e0);
      egg(0.12, 0.08, 0x9ae4e8);
      egg(0, -0.12, 0x7ccad8);
      return;
    }
    // three hungry beaks
    for (const [x, z, c] of [
      [-0.15, 0.04, C.yellow],
      [0.15, 0.06, 0xffc83c],
      [0, -0.12, C.yellow],
    ])
      s.at(x, 0.19, z, () => {
        s.ball(0.12, c, { sides: 7, rings: 5, y: 0.14 });
        s.put({ y: 0.17, z: 0.08, tilt: 0.95 }, () =>
          s.cyl(0.055, 0.15, C.orange, { top: 0, sides: 4 }),
        );
        s.put({ y: 0.12, z: 0.08, tilt: 1.5 }, () =>
          s.cyl(0.045, 0.11, C.red, { top: 0, sides: 4 }),
        );
        for (const e of [-0.06, 0.06]) s.disc(0.022, C.ink, { x: e, y: 0.17, z: 0.115, sides: 5 });
      });
  },
});

export const antHill = model('ant-hill', {
  tags: ['ants', 'hill', 'forest', 'savanna', 'nest', 'cover'],
  solid: { r: 0.8, h: 1.2 },
  variants: 2,
  build(s, { variant, rnd }) {
    if (variant) {
      // a termites' castle
      const c = 0xb8683c;
      for (const [x, z, h, r] of [
        [0, 0, 2.3, 0.5],
        [0.5, 0.2, 1.4, 0.36],
        [-0.45, 0.25, 1.65, 0.36],
        [0.1, -0.45, 1.2, 0.36],
        [0.05, 0.55, 0.8, 0.3],
      ])
        s.at(x, 0, z, () =>
          stack(
            s,
            [1.25, 0.95, 0.75, 0.3].map((k, i) => ({
              line: outline(7, r * k, rnd, { rough: 0.14 }),
              y: [0, 0.35, 0.72, 1][i] * h,
            })),
            [tone(c, 0.88), c, tone(c, 1.12)],
            { top: tone(c, 1.2), rnd },
          ),
        );
      for (const [x, y, z] of [
        [0.05, 0.42, 0.88],
        [-0.42, 0.75, 0.64],
        [0.52, 0.62, 0.56],
      ])
        s.at(x, y, z, () => s.ball(0.07, C.dark, { sides: 6, rings: 4 }));
      return;
    }
    const c = 0x8a5a38;
    stack(
      s,
      [
        { line: outline(10, 1, rnd), y: 0 },
        { line: outline(10, 0.74, rnd), y: 0.42 },
        { line: outline(10, 0.42, rnd), y: 0.86 },
        { line: outline(10, 0.14, rnd), y: 1.12 },
      ],
      [tone(c, 0.9), c, tone(c, 1.14)],
      { top: tone(c, 1.2), rnd },
    );
    // needles and little sticks, an entrance
    for (let i = 0; i < 14; i++) {
      const [a, y] = [i * 2.4, 0.12 + ((i * 5) % 14) / 17];
      s.turn(a, () =>
        s.put({ y, z: 0.97 - y * 0.78, tilt: -0.85, roll: rnd() * 3 }, () =>
          s.block(0.05, 0.3, 0.04, i % 2 ? 0xc89058 : 0x5a3a26, { y: -0.15 }),
        ),
      );
    }
    s.put({ y: 0.3, z: 0.8, tilt: -0.6 }, () => s.disc(0.13, C.dark, { sides: 7, z: 0.03 }));
  },
  // two ants on their way up and down (big ones: they are seen from the sofa)
  parts: [0, 1].map((i) => ({
    at: i ? [0.3, 0.14, 0.95] : [-0.3, 0.1, 1],
    motion: {
      kind: 'slide',
      to: i ? [-0.22, 0.6, -0.5] : [0.1, 0.72, -0.6],
      period: 6,
      phase: i * 0.5,
    },
    build(s) {
      s.tilt(-0.85, () => {
        for (const [y, r] of [
          [-0.09, 0.065],
          [0, 0.045],
          [0.08, 0.055],
        ])
          s.at(0, y, 0.05, () => s.ball(r, 0x5a1f2a, { sides: 5, rings: 3 }));
        for (const y of [-0.05, 0, 0.05]) s.block(0.24, 0.025, 0.025, 0x3a1420, { y, z: 0.03 });
      });
    },
  })),
});

// ---------------------------------------------------------------- camping, hiking

export const picnicBlanket = model('picnic-blanket', {
  tags: ['picnic', 'food', 'park', 'meadow', 'summer', 'camping'],
  tint: C.red,
  build(s, { tint }) {
    // a checked blanket: 6 × 5 squares
    flat(s, () => {
      s.block(2.1, 0.03, 1.75, C.white);
      for (let i = 0; i < 6; i++)
        for (let j = 0; j < 5; j++) {
          // where two stripes cross it is the full colour
          const n = (i % 2) + (j % 2);
          if (!n) continue;
          const c = n === 2 ? tint : mixColor(tint, C.white, 0.5);
          s.put({ x: -0.875 + i * 0.35, y: 0.042, z: -0.7 + j * 0.35, tilt: -Math.PI / 2 }, () =>
            s.panel(0.35, 0.35, c, { y: -0.175 }),
          );
        }
    });
    s.at(0, 0.03, 0, () => {
      // the basket, half open
      s.put({ x: -0.5, z: -0.4, turn: 0.3 }, () => {
        s.cyl(0.28, 0.32, 0xb8803c, { top: 0.34, sides: 4, phase: Math.PI / 4, cap: 0x6b3f22 });
        s.at(0, 0.32, 0, () => s.torus(0.33, 0.035, 0xd8a058, { sides: 4, tube: 4 }));
        limb(s, [-0.24, 0.33, 0], [-0.17, 0.62, 0], 0.035, 0.035, 0xd8a058, 4);
        limb(s, [0.24, 0.33, 0], [0.17, 0.62, 0], 0.035, 0.035, 0xd8a058, 4);
        s.beam([-0.19, 0.61, 0], [0.19, 0.61, 0], 0.06, 0xd8a058);
        s.put({ x: 0.05, y: 0.3, z: 0.06, roll: -0.5 }, () =>
          s.cyl(0.07, 0.42, 0xd8a868, { sides: 6, top: 0.05 }),
        );
        s.at(-0.1, 0.36, -0.06, () => s.ball(0.1, C.green, { sides: 6, rings: 4 }));
      });
      // a melon, a cake, two plates, a bottle
      s.put({ x: 0.45, z: -0.42, turn: -0.5 }, () => {
        const p = (r: number): V2[] =>
          Array.from({ length: 7 }, (_, i) => [
            Math.cos(Math.PI + (i / 6) * Math.PI) * r,
            Math.sin(Math.PI + (i / 6) * Math.PI) * r + 0.3,
          ]);
        s.extrude(p(0.3), 0.14, C.leaf);
        s.extrude(p(0.26), 0.155, C.white);
        s.extrude(p(0.225), 0.17, C.red);
        for (const [x, y] of [
          [-0.1, 0.22],
          [0.02, 0.16],
          [0.11, 0.23],
        ])
          s.panel(0.03, 0.05, C.ink, { x, y, z: 0.092 });
      });
      for (const [x, z] of [
        [-0.45, 0.45],
        [0.5, 0.35],
      ])
        s.at(x, 0.01, z, () => s.cyl(0.15, 0.04, C.white, { top: 0.2, sides: 9, cap: C.silver }));
      s.at(-0.45, 0.04, 0.45, () =>
        s.extrude(
          [
            [-0.1, 0],
            [0.13, 0],
            [0, 0.17],
          ],
          0.13,
          C.straw,
          { side: C.orange },
        ),
      );
      s.at(0.5, 0.04, 0.35, () => {
        s.cyl(0.09, 0.09, 0xb0703c, { top: 0.12, sides: 7 });
        s.at(0, 0.09, 0, () => s.dome(0.12, C.pink, { sides: 7, rings: 2 }));
        s.at(0, 0.2, 0, () => s.ball(0.04, C.red, { sides: 5, rings: 3 }));
      });
      s.at(0.04, 0, 0.02, () =>
        s.lathe(
          [
            [0.09, 0],
            [0.09, 0.24],
            [0.035, 0.34],
            [0.035, 0.44],
          ],
          [C.teal, C.teal, C.yellow],
          { sides: 7 },
        ),
      );
    });
  },
});

export const forestTent = model('forest-tent', {
  tags: ['tent', 'camping', 'hideout', 'base', 'spawn', 'team'],
  solid: { w: 2.2, d: 2.6, h: 1.6 },
  tint: C.orange,
  build(s, { tint }) {
    // an A-frame tent, its door looks to +z
    const [w, h, l] = [1.15, 1.6, 1.3];
    const c = tint;
    const floor = tone(c, 0.55);
    s.block(2 * w + 0.1, 0.05, 2 * l, floor);
    s.mirror(() => {
      // two panels per side, the seam between them darker
      for (const [z0, z1, k] of [
        [-l, -0.06, 0.96],
        [0.06, l, 1],
      ])
        s.sheet(
          [
            [w, 0, z1],
            [w, 0, z0],
            [0, h, z0],
            [0, h, z1],
          ],
          tone(c, k),
          tone(c, 0.5),
        );
      s.sheet(
        [
          [w, 0, 0.06],
          [w, 0, -0.06],
          [0, h, -0.06],
          [0, h, 0.06],
        ],
        tone(c, 1.35),
        floor,
      );
      // a white band at the foot
      s.poly(
        [
          [w + 0.015, 0.02, l],
          [w + 0.015, 0.02, -l],
          [w * 0.86 + 0.015, 0.24, -l],
          [w * 0.86 + 0.015, 0.24, l],
        ],
        rgb(C.white),
      );
      // the flaps of the door, rolled open
      s.sheet(
        [
          [w, 0, l],
          [0, h, l],
          [0.42, 0, l + 0.16],
        ],
        tone(c, 1.15),
        floor,
      );
      // ropes and pegs
      s.beam([0.62 * w, h * 0.4, l * 0.6], [w + 0.5, 0, l * 0.75], 0.05, C.straw);
      s.beam([0.62 * w, h * 0.4, -l * 0.6], [w + 0.5, 0, -l * 0.75], 0.05, C.straw);
    });
    s.poly(
      [
        [w, 0, -l],
        [-w, 0, -l],
        [0, h, -l],
      ],
      tone(c, 0.9),
    );
    // dark inside, a lamp
    s.poly(
      [
        [-w * 0.94, 0.05, l - 0.5],
        [w * 0.94, 0.05, l - 0.5],
        [0, h * 0.95, l - 0.5],
      ],
      rgb(C.dark),
    );
    s.glow(() => s.at(0, 0.72, l - 0.42, () => s.ball(0.11, 0xffe08a, { sides: 6, rings: 4 })));
    // the ridge pole
    s.beam([0, h + 0.03, -l - 0.12], [0, h + 0.03, l + 0.12], 0.09, C.woodLight);
    s.block(0.08, h, 0.08, C.woodLight, { z: l + 0.07 });
    s.block(0.08, h, 0.08, C.woodLight, { z: -l - 0.07 });
  },
});

export const forestCampfire = model('forest-campfire', {
  tags: ['fire', 'camping', 'light', 'night', 'cooking', 'moving'],
  solid: { r: 0.5, h: 0.4 },
  variants: 2,
  build(s, { rnd, variant }) {
    flat(s, () => s.cyl(0.62, 0.03, 0x3a2a38, { sides: 9 }));
    s.ring(9, 0.6, () =>
      s.rock(0.15 + rnd() * 0.04, tone(0x9088a4, 0.85 + rnd() * 0.25), rnd, { sides: 5 }),
    );
    for (let i = 0; i < 5; i++)
      s.put({ turn: (i / 5) * TAU + 0.3 }, () => {
        s.beam([0, 0.06, 0.46], [0, 0.42, -0.04], 0.12, tone(BARK, 0.9 + (i % 2) * 0.2));
      });
    s.glow(() => s.cyl(0.3, 0.09, C.red, { top: 0.2, sides: 7, cap: C.lava }));
    if (variant === 0) return;
    // a pot over the fire
    for (const x of [-0.82, 0.82]) {
      s.beam([x, 0, 0.16], [x, 1.18, 0], 0.07, C.wood);
      s.beam([x, 0, -0.16], [x, 1.18, 0], 0.07, C.wood);
    }
    s.beam([-0.95, 1.14, 0], [0.95, 1.14, 0], 0.07, C.woodLight);
    s.block(0.05, 0.3, 0.05, C.coal, { y: 0.84 });
    s.at(0, 0.62, 0, () => {
      s.lathe(
        [
          [0.12, 0],
          [0.26, 0.08],
          [0.28, 0.22],
          [0.24, 0.32],
          [0.29, 0.35],
        ],
        C.slate,
        { sides: 9, cap: C.orange },
      );
    });
  },
  parts: [
    [0, 0.62, 0.2, C.orange, 0.5],
    [0.12, 0.44, 0.13, C.lava, 0.37],
    [-0.13, 0.4, 0.13, C.red, 0.43],
    [0.02, 0.36, 0.13, C.yellow, 0.31],
  ].map(([x, h, r, c, period], i) => ({
    at: [x, 0.08, i === 3 ? 0.14 : i ? 0.05 : 0],
    motion: [
      { kind: 'pulse', amount: 0.14, period, phase: i * 0.3 },
      { kind: 'sway', angle: 0.12, period: period * 2.1, phase: i * 0.2 },
      { kind: 'sway', axis: 'x', angle: 0.08, period: period * 1.7 },
    ],
    build: (s, { rnd }) => flame(s, h * 1.25, r, rnd, c),
  })),
});

export const sleepingBag = model('sleeping-bag', {
  tags: ['camping', 'bed', 'clutter', 'heal', 'team'],
  tint: C.blue,
  build(s, { tint }) {
    const bag: V2[] = [
      [0.4, 0],
      [0.42, 0.12],
      [0.34, 0.26],
      [0, 0.32],
      [-0.34, 0.26],
      [-0.42, 0.12],
      [-0.4, 0],
    ];
    // quilted: five rolls, narrower towards the feet
    for (let i = 0; i < 5; i++)
      s.put({ z: 0.88 - i * 0.33, scale: [0.72 + i * 0.07, 0.78 + (i % 2) * 0.09, 1] }, () =>
        s.extrude(bag, 0.33, tone(tint, i % 2 ? 0.9 : 1.05), {
          side: tone(tint, i % 2 ? 0.94 : 1.1),
        }),
      );
    // the open top: its lining and the pillow
    s.at(0, 0, -0.8, () =>
      s.block(0.86, 0.12, 0.42, tone(tint, 0.7), { top: C.straw, bevel: 0.04 }),
    );
    s.put({ y: 0.11, z: -0.78, tilt: 0.12 }, () =>
      s.block(0.62, 0.16, 0.34, C.white, { bevel: 0.07 }),
    );
    s.put({ y: 0.21, z: -0.52, tilt: 0.1 }, () =>
      s.block(0.8, 0.09, 0.2, C.straw, { bevel: 0.03 }),
    );
    s.block(0.05, 0.02, 1.1, C.yellow, { x: 0.18, y: 0.3, z: 0.25 });
  },
});

export const huntingStand = model('hunting-stand', {
  tags: ['tower', 'lookout', 'forest', 'hunter', 'hideout', 'landmark'],
  solid: { w: 2, d: 2, h: 5 },
  build(s) {
    const y0 = 2.6;
    for (const x of [-1, 1])
      for (const z of [-1, 1])
        s.beam([x * 1.05, 0, z * 1.05], [x * 0.72, y0, z * 0.72], 0.17, C.woodDark);
    // crossed struts on every side
    s.ring(4, 0, (i) => {
      if (i === 0) return;
      s.beam([-0.95, 0.5, 0.98], [0.8, 2.2, 0.77], 0.09, C.wood);
      s.beam([0.95, 0.5, 0.93], [-0.8, 2.2, 0.72], 0.09, tone(C.wood, 0.9));
    });
    s.block(2.1, 0.14, 2.1, C.wood, { y: y0, top: C.woodLight });
    s.at(0, y0 + 0.14, 0, () => {
      // walls of upright boards with a slot to look out of
      s.ring(4, 0.82, (i) => {
        for (let k = 0; k < 5; k++) {
          const x = -0.66 + k * 0.33;
          if (i === 0 && k === 2) continue;
          s.block(0.31, 0.78, 0.08, tone(C.wood, 0.9 + ((k * 3 + i) % 4) * 0.09), { x });
        }
        s.block(1.72, 0.1, 0.12, C.woodDark, { y: 0.78 });
        s.block(1.72, 0.16, 0.1, C.woodDark, { y: 1.42 });
      });
      for (const x of [-0.82, 0.82])
        for (const z of [-0.82, 0.82]) s.block(0.13, 1.58, 0.13, C.woodDark, { x, z });
      s.block(1.5, 0.5, 1.5, C.dark, { y: 0.9 });
      s.put({ y: 1.66, tilt: 0.12 }, () => {
        for (let i = 0; i < 4; i++)
          s.block(2.3, 0.1, 0.6, tone(C.moss, i % 2 ? 1 : 1.18), {
            y: 0.02 * (i % 2),
            z: -0.84 + i * 0.56,
          });
      });
    });
    // the ladder to the front
    s.mirror(() => s.beam([0.3, 0, 1.95], [0.26, y0 + 0.9, 0.95], 0.09, C.woodLight));
    for (let i = 1; i < 8; i++) {
      const k = i / 8.4;
      s.block(0.6, 0.07, 0.08, C.straw, { y: k * (y0 + 0.9), z: 1.95 - k });
    }
  },
});

export const forestCabin = model('forest-cabin', {
  tags: ['cabin', 'house', 'wood', 'forest', 'landmark', 'camping', 'night'],
  solid: { w: 3.8, d: 3.2, h: 4 },
  tint: 0x3f7a5a,
  build(s, { tint, rnd }) {
    logCabin(s, { roof: tint });
    // firewood at the wall, moss on the roof
    s.put({ x: -2.02, z: 0.1, turn: Math.PI / 2 }, () => {
      for (let i = 0; i < 7; i++)
        s.at(-0.45 + (i % 4) * 0.3 + (i > 3 ? 0.15 : 0), 0.14 + (i > 3 ? 0.24 : 0), -0.12, () =>
          s.turn(Math.PI / 2, () => logX(s, 0.14, 0.42, tone(BARK, 0.9 + rnd() * 0.3), 6)),
        );
    });
    for (const [x, y, z, r] of [
      [-1.2, 2.68, 0.6, 0.4],
      [-1.75, 2.24, -0.5, 0.32],
    ])
      s.put({ x, y, z, roll: 0.67 }, () =>
        crown(s, [0, 0, 0], r, tone(C.moss, 1.5 - r), rnd, { squash: 0.3, seg: 7 }),
      );
  },
  parts: [
    {
      at: [1, 4.1, -0.7],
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

export const parkBench = model('park-bench', {
  tags: ['bench', 'park', 'seat', 'city', 'garden', 'cover'],
  solid: { w: 1.8, d: 0.7, h: 0.9 },
  variants: 2,
  build(s, { variant }) {
    if (variant) {
      // half a tree trunk on two stones
      for (const x of [-0.6, 0.6])
        s.block(0.3, 0.3, 0.42, C.stone, { x, top: C.steel, bevel: 0.05 });
      s.at(0, 0.28, 0, () =>
        s.turn(Math.PI / 2, () =>
          s.extrude(
            [
              [0.3, 0.24],
              [-0.3, 0.24],
              [-0.24, 0.06],
              [-0.1, -0.02],
              [0.1, -0.02],
              [0.24, 0.06],
            ],
            1.9,
            C.woodLight,
            { side: BARK },
          ),
        ),
      );
      s.block(1.9, 0.015, 0.56, tone(C.woodLight, 1.05), { y: 0.525 });
      for (const [x, w] of [
        [-0.3, 0.9],
        [0.35, 0.7],
      ])
        s.block(w, 0.012, 0.04, C.wood, { x, y: 0.535, z: x * 0.3 });
      return;
    }
    s.mirror(() => {
      // iron sides with an arm rest
      s.at(0.72, 0, 0, () => {
        s.beam([0, 0, 0.27], [0, 0.44, 0.22], 0.08, C.coal);
        s.beam([0, 0, -0.32], [0, 0.46, -0.2], 0.08, C.coal);
        s.beam([0, 0.42, -0.22], [0, 0.95, -0.36], 0.08, C.coal);
        s.beam([0, 0.41, 0.26], [0, 0.41, -0.24], 0.08, C.coal);
        s.beam([0, 0.44, 0.24], [0, 0.68, 0.24], 0.07, C.coal);
        s.beam([0, 0.67, 0.3], [0, 0.67, -0.28], 0.07, C.slate);
      });
    });
    for (let i = 0; i < 3; i++)
      s.block(1.8, 0.06, 0.15, tone(C.wood, 1 + i * 0.1), {
        y: 0.45,
        z: 0.18 - i * 0.18,
        top: C.woodLight,
      });
    for (let i = 0; i < 2; i++)
      s.put({ y: 0.6 + i * 0.2, z: -0.21 - i * 0.055, tilt: -0.26 }, () =>
        s.block(1.8, 0.16, 0.06, tone(C.woodLight, 0.95 + i * 0.1)),
      );
  },
});

// ---------------------------------------------------------------- scenes

export const PACK: ModelPack = {
  id: 'nature',
  title: 'Nature',
  about: 'Trees in four seasons, plants, rocks, cliffs, water and a camp: any landscape.',
  models: [
    firTree,
    leafyTree,
    poplarTree,
    birchTree,
    willowTree,
    acaciaTree,
    giantTree,
    oldTree,
    treeStump,
    hollowLog,
    logPile,
    berryBush,
    hedge,
    hedgeEnd,
    hedgeArch,
    grassTuft,
    tallGrass,
    reeds,
    waterLily,
    wildFlowers,
    sunflower,
    mushrooms,
    giantMushroom,
    cactus,
    agave,
    tumbleweed,
    fieldRock,
    bigBoulder,
    cliffWall,
    cliffCorner,
    cliffRamp,
    rockPlateau,
    canyonArch,
    forestCave,
    crystalRock,
    steamGeyser,
    steppingStones,
    forestPond,
    streamStraight,
    streamBend,
    rockWaterfall,
    footBridge,
    birdNest,
    antHill,
    picnicBlanket,
    forestTent,
    forestCampfire,
    sleepingBag,
    huntingStand,
    forestCabin,
    parkBench,
  ],
  scenes: [
    {
      id: 'camp',
      title: 'Lager im Wald',
      size: 9,
      ground: 0x3f7a3c,
      sky: 0x1c1f4a,
      night: true,
      view: { yaw: 0.5, pitch: 0.4, dist: 18.5 },
      items: [
        ...spots(forestCampfire, [[0, 0.6, 0.3, 1.25, 1]]),
        ...spots(forestTent, [[-3, -0.6, 0.9, 1.15]], { tint: C.orange }),
        ...spots(forestTent, [[0.4, -3, 0.05, 1.15]], { tint: C.teal }),
        ...spots(forestCabin, [[4.6, -4.2, -0.45, 1.05]]),
        ...spots(hollowLog, [[2.6, 1.2, 1.3, 0.85]]),
        ...spots(treeStump, [
          [-1.9, 2.4, 0.4],
          [4.4, 0.4, 0, 1, 1],
        ]),
        ...spots(sleepingBag, [[-1.6, 1.2, 1.1]], { tint: C.violet }),
        ...spots(logPile, [[7, -1.2, 1.3, 0.8]]),
        ...spots(huntingStand, [[-7, -3.4, 0.8, 1.1]]),
        ...spots(firTree, [
          [-8, 0.8, 0, 1.1],
          [-5.6, -5.4, 0, 1.3],
          [-3.2, -6.4, 0, 1.05],
          [-0.8, -7.4, 0, 1.4],
          [1.8, -6.6, 0, 1.15],
          [7.6, -7, 0, 1.35],
          [8.2, -3.6, 0, 1.05],
          [-8, -7.8, 0, 1.4],
          [-7.2, 4.6, 0, 0.7],
          [4.2, -8, 0, 1.2],
        ]),
        ...spots(birchTree, [
          [-5.6, 1.8, 0, 0.9],
          [7.6, 2.6, 0, 0.85],
        ]),
        ...spots(berryBush, [
          [-4.9, -2.6, 0, 1.1],
          [2.6, -4.6],
          [6.6, 4.6, 1, 0.9],
        ]),
        ...spots(mushrooms, [
          [-4.4, 3.6, 0, 1.3, 2],
          [5.4, 2.6, 0, 1.2, 2],
          [2.4, 4.4, 1, 1, 0],
          [-7.4, -1.4, 0, 1.4, 2],
        ]),
        ...spots(tallGrass, [
          [-6.4, 6.4],
          [3.6, 6.8, 1, 0.8],
          [7.8, 7],
        ]),
        ...spots(grassTuft, [
          [-2.8, 4.8],
          [0.6, 5.4],
          [-4.8, 5.2, 2],
          [4.4, 4.4],
          [1.6, 3],
          [6, 0.8],
          [-0.6, 7],
        ]),
        ...spots(fieldRock, [
          [-3.4, 6.8, 1, 0.9, 1],
          [8, 0.6, 2, 0.9, 1],
        ]),
      ],
    },
    {
      id: 'waterfall',
      title: 'Am Wasserfall',
      size: 10,
      ground: C.grass,
      sky: 0x9ad8f4,
      view: { yaw: 0.42, pitch: 0.44, dist: 19 },
      items: [
        ...spots(rockWaterfall, [[0, -6]]),
        ...spots(cliffWall, [
          [-4, -6],
          [-8, -6],
          [4, -6],
          [8, -6],
        ]),
        ...spots(streamStraight, [
          [0, -1.2],
          [0, 2.8],
          [0, 6.8],
          [0, 8],
        ]),
        ...spots(footBridge, [[0, 3.2, 0, 1.25, 1]]),
        ...spots(forestPond, [[-6, 4.4, 0.4, 0.95]]),
        ...spots(willowTree, [[-4.4, 0.2, 0, 1.05]]),
        ...spots(leafyTree, [
          [5.2, -1.6, 0, 1.15],
          [8, 1.6, 0, 1],
        ]),
        { model: leafyTree, x: 3, y: 3, z: -6.4, seed: 9, scale: 0.75 },
        { model: firTree, x: -3.4, y: 3, z: -6.3, seed: 4, scale: 0.8 },
        { model: firTree, x: -6, y: 3, z: -6.2, seed: 7, scale: 0.95 },
        { model: birchTree, x: 7.2, y: 3, z: -6.3, seed: 3, scale: 0.85 },
        { model: berryBush, x: -8.4, y: 3, z: -6, seed: 2, scale: 0.9 },
        { model: grassTuft, x: 5, y: 3, z: -5.6, seed: 2 },
        ...spots(poplarTree, [[-8.8, -2.8, 0, 0.95]]),
        ...spots(bigBoulder, [[3, -1, 0.5, 0.45, 1]]),
        ...spots(fieldRock, [
          [-2.8, -3.2, 0, 1, 1],
          [2.9, -3.6, 1, 1.1, 1],
          [-8.6, 7.6, 2, 1, 1],
        ]),
        ...spots(reeds, [
          [-1.6, 5.6],
          [1.7, 0.6, 1, 0.9],
          [-1.7, -0.4, 2, 0.8],
        ]),
        ...spots(wildFlowers, [
          [2.6, 5, 0, 1.2, 0],
          [6.2, 3.6, 1, 1.3, 1],
          [-3.2, 7.4, 2, 1.2, 0],
          [7.6, 5, 0, 1.2, 2],
          [-3.4, 3, 0, 1.1, 3],
          [3.6, 1.6, 0, 1.2, 3],
          [8.4, 8, 0, 1.2, 0],
        ]),
        ...spots(grassTuft, [
          [2.4, 7.8],
          [5.8, 1],
          [-6.6, 1.6],
          [-4.6, 8.4],
          [6.6, 7.8],
          [-8.8, 1.4],
        ]),
        ...spots(parkBench, [[4.4, 2.6, 0.2]]),
      ],
    },
    {
      id: 'canyon',
      title: 'Canyon',
      size: 10,
      ground: 0xe0a060,
      sky: 0xffc890,
      view: { yaw: 0.55, pitch: 0.38, dist: 19 },
      items: [
        ...spots(canyonArch, [[-0.8, -1.8, 0.35, 1.3, 0]]),
        ...spots(cliffWall, [
          [-6, -8, 0, 1, 1],
          [-2, -8, 0, 1, 1],
          [2, -8, 0, 1, 1],
          [-9, -1.8, Math.PI / 2, 1, 1],
          [-9, -5.8, Math.PI / 2, 1, 1],
        ]),
        ...spots(cliffCorner, [
          [5, -8, 0, 1, 1],
          [-9, 1.2, -Math.PI / 2 + Math.PI / 2, 1, 1],
        ]),
        { model: cactus, x: -5.4, y: 3, z: -8, seed: 5 },
        { model: agave, x: 0.6, y: 3, z: -7.8, seed: 2, variant: 1 },
        ...spots(rockPlateau, [[6.4, -3.4, 0.6, 1.1, 1]]),
        { model: acaciaTree, x: 6.4, y: 1.54, z: -3.6, seed: 3, scale: 0.85 },
        ...spots(steamGeyser, [[-5.4, 2.8, 0, 1.05]]),
        ...spots(cactus, [
          [2.9, 1.4, 0.3, 1.15, 0],
          [-2.8, 5.4, 0.4, 1.2, 1],
          [7.4, 2.4, 0.6, 1.15, 2],
          [-6.6, -3.4, 0.2, 1.1, 0],
          [3.4, -5.4, 0.2, 0.9, 2],
        ]),
        ...spots(agave, [
          [4.8, 4.4, 0, 1.1, 1],
          [-1, 2.6, 1, 0.9, 0],
          [8.4, 6.4, 1, 1, 0],
        ]),
        ...spots(tumbleweed, [
          [1.2, 4.4, 0.3, 1.1],
          [5.8, 7, 1, 0.9],
        ]),
        ...spots(antHill, [[-7.6, 6.6, 0.4, 1, 1]]),
        ...spots(bigBoulder, [[8.4, -7.2, 1, 1, 2]]),
        ...spots(fieldRock, [
          [4.4, -1, 1, 1, 2],
          [-4.4, 7.6, 2, 1.1, 2],
          [1.4, 7.8, 0, 0.8, 2],
          [-3.6, -5.2, 0, 1.2, 2],
        ]),
        ...spots(tallGrass, [
          [-8.2, 4, 0, 0.7, 1],
          [6.8, 0, 1, 0.8, 1],
          [0.6, -5.8, 1, 0.8, 1],
          [3.2, 6.4, 0, 0.6, 1],
        ]),
      ],
    },
    {
      id: 'fairy-wood',
      title: 'Zauberwald',
      size: 9,
      ground: 0x2c5a4a,
      sky: 0x2a1c56,
      night: true,
      view: { yaw: 0.45, pitch: 0.34, dist: 20 },
      items: [
        ...spots(giantTree, [[-1.4, -4.4, 0.5, 0.72]]),
        ...spots(giantMushroom, [
          [3.6, -2.2, -0.3, 1.25, 2],
          [-5.2, -0.6, 0.4, 1.05, 1],
          [6.6, -5, 0.4, 1.4, 1],
          [6.6, 1.8, 0.9, 0.75, 1],
        ]),
        ...spots(forestCave, [[-7, -5.6, 0.7, 0.8, 1]]),
        ...spots(oldTree, [
          [-7.6, 2.4, 0.5, 1, 1],
          [7.8, -1.6, -0.4, 0.95, 1],
        ]),
        ...spots(crystalRock, [[-3.2, 3.2, 0.4, 1.1]], { tint: C.pink }),
        ...spots(crystalRock, [
          [1.4, -6.8, 0, 1.4],
          [5.2, 4.6, 1, 0.8],
        ]),
        ...spots(mushrooms, [
          [0.4, 1.4, 0, 1.5, 2],
          [-1.8, 5.6, 1, 1.3, 2],
          [3.2, 6.2, 2, 1.4, 2],
          [-5.4, 4.8, 0, 1.2, 0],
          [4.8, -0.4, 1, 1.1, 0],
          [-4, -3, 0, 1.5, 2],
          [7.6, 6.4, 1, 1.2, 2],
        ]),
        ...spots(steppingStones, [
          [1.9, 4, -0.35, 1.05],
          [2.9, 0.2, -0.1, 0.9],
        ]),
        ...spots(tallGrass, [
          [-6.8, 6.2, 0, 0.8],
          [6.4, 7.2, 1, 0.8],
        ]),
        ...spots(grassTuft, [
          [-0.4, 3.2],
          [-3.6, 6.8],
          [1.2, 7.2],
          [4.2, 2.6],
          [-6.4, 0.8],
          [7.4, 1.8],
          [-2.6, 1.2],
        ]),
        ...spots(wildFlowers, [
          [-1, 7, 0, 1.1, 2],
          [3.6, 3.8, 1, 1, 2],
          [-5, 2.2, 0, 1.1, 0],
        ]),
        ...spots(fieldRock, [
          [-8, 5, 0, 1, 1],
          [5.4, -6.8, 0, 1.2, 1],
        ]),
        ...spots(firTree, [
          [-4.6, -8, 0, 1.3],
          [3.8, -8, 0, 1.4],
          [8.2, -8, 0, 1.2],
          [-8.4, -1.6, 0, 1],
        ]),
        ...spots(tallGrass, [[-6, -3.4, 0, 0.9]]),
        ...spots(treeStump, [[-0.6, 5, 0.6, 0.9]]),
      ],
    },
  ],
};
