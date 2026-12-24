/**
 * Creatures & robots: animals, monsters and machines as opponents, NPCs and decoration.
 *
 * How they all work (the helpers are in ../parts/creatures-body.ts):
 *
 * - **The front is +z**, the feet are on y = 0. What flies or swims has y = 0 just under its belly:
 *   place it higher (or deeper) yourself, and draw its shadow where it is over the ground.
 * - **One stride is `WALK_PERIOD`** (0.8 s), for all of them. At t = 0 everyone stands at rest.
 *   A creature that stops: stop its time (3D: `cow.update(dt)` only while it walks, or slower and
 *   faster with its speed; 2D: frame 0).
 * - **Sprite sheets**: `modelFrames(cow, { view: 'field', turn }, FRAMES, loopOf(cow))`. `loopOf` is
 *   one stride for what walks and two for what floats. Bake one sheet per direction (`turn`: 0 looks
 *   down, π / 2 to the right, π up); left is right mirrored.
 * - Small animals are bigger than life (a bee is half a metre), so that they can be seen.
 * - `tint` is the team or player colour, `variant` another coat or kind.
 */
import {
  model,
  type Model,
  type ModelPack,
  type ModelPart,
  type Motion,
  type Placed,
} from '../model.ts';
import { C } from '../palette.ts';
import {
  blade,
  bounce,
  column,
  eye,
  eyes,
  float,
  fourLegs,
  figure,
  FRAMES,
  head,
  hop,
  hull,
  lids,
  loopOf,
  lump,
  none,
  paw,
  SLOW_PERIOD,
  swing,
  spike,
  tail,
  trunk,
  tube,
  twoArms,
  twoLegs,
  wag,
  WALK_PERIOD,
  whirl,
  wings,
  type Eyes,
  type Slab,
} from '../parts/creatures-body.ts';
import { lantern } from './basics.ts';
import {
  setCoral,
  setFence,
  setGrass,
  setGrave,
  setMoon,
  setRock,
  setTree,
} from '../parts/creatures-sets.ts';
import { mixColor, rgb, tone, type Color, type Sculpt, type V3 } from '../sculpt.ts';

const TAU = Math.PI * 2;

export { FRAMES, loopOf, SLOW_PERIOD, WALK_PERIOD };

// ================================================================== on the farm

const COW = [
  { a: C.white, b: 0x43335f },
  { a: 0xb0683c, b: C.bone },
] as const;
const COW_EYES: Eyes = { x: 0.2, y: 0.16, z: 0.2, r: 0.075, turn: 0.7 };
export const cow = model('cow', {
  tags: ['animal', 'farm', 'walks', 'meadow'],
  solid: { w: 0.7, d: 1.8, h: 1.4 },
  variants: 2,
  build: none,
  parts: [
    trunk((s, { variant }) => {
      const { a, b } = COW[variant];
      const coat = { top: a, belly: tone(a, 0.86) };
      hull(
        s,
        coat,
        [-0.72, 0.9, 0.5, 0.52],
        [-0.62, 0.9, 0.7, 0.7],
        [0.3, 0.9, 0.72, 0.72],
        [0.52, 0.94, 0.64, 0.66],
        [0.66, 0.98, 0.44, 0.46],
      );
      // patches: the same body again, pushed out of one side
      const patch = { top: b, belly: b, open: false };
      s.at(0.03, 0.02, 0, () =>
        hull(
          s,
          patch,
          [0.02, 0.98, 0.5, 0.4],
          [0.12, 0.92, 0.7, 0.7],
          [0.36, 0.92, 0.7, 0.7],
          [0.5, 0.96, 0.62, 0.62],
        ),
      );
      s.at(-0.03, 0.02, 0, () =>
        hull(
          s,
          patch,
          [-0.6, 0.98, 0.6, 0.5],
          [-0.52, 0.92, 0.7, 0.68],
          [-0.28, 0.92, 0.7, 0.68],
          [-0.16, 1, 0.56, 0.48],
        ),
      );
      s.at(0, 0.5, -0.32, () => lump(s, 0.36, 0.2, 0.34, C.coral));
    }),
    ...head(
      [0, 1.12, 0.6],
      (s, { variant }) => {
        const { a, b } = COW[variant];
        hull(
          s,
          a,
          [-0.12, 0.02, 0.34, 0.36],
          [0.08, 0.1, 0.48, 0.5],
          [0.3, 0.08, 0.42, 0.46],
          [0.42, 0.02, 0.36, 0.34],
        );
        // one side of the face is dark
        s.at(0.02, 0.012, 0, () =>
          hull(s, b, [-0.1, 0.1, 0.32, 0.3], [0.07, 0.14, 0.46, 0.44], [0.25, 0.14, 0.41, 0.4]),
        );
        hull(
          s,
          0xf0a8b0,
          [0.3, -0.04, 0.42, 0.28],
          [0.52, -0.05, 0.44, 0.3],
          [0.6, -0.05, 0.34, 0.2],
        );
        s.mirror(() => {
          s.disc(0.045, C.woodDark, { x: 0.09, y: -0.02, z: 0.612, sides: 6 });
          s.put({ x: 0.2, y: 0.24, z: 0.02, roll: -1.4 }, () =>
            spike(s, 0.2, 0.32, 0.1, b, 0xf0a8b0),
          );
          tube(s, C.bone, [0.055, 0.02], [0.14, 0.3, 0.04], [0.24, 0.42, 0.04], [0.22, 0.54, 0.08]);
        });
        eyes(s, COW_EYES);
      },
      (s, { variant }) => lids(s, COW_EYES, COW[variant].b),
    ),
    ...fourLegs(
      { x: 0.22, h: 0.62, front: 0.42, back: -0.5, angle: 0.4 },
      (s, { variant }, { front }) =>
        paw(s, 0.62, 0.1, COW[variant].a, { foot: C.coal, top: front ? 0.12 : 0.15 }),
    ),
    tail(
      [0, 1.14, -0.7],
      (s, { variant }) => {
        const { a, b } = COW[variant];
        tube(s, a, [0.03, 0.03], [0, 0, 0], [0, -0.04, -0.12], [0, -0.5, -0.16]);
        s.at(0, -0.56, -0.16, () => lump(s, 0.13, 0.26, 0.13, b));
      },
      { axis: 'z', angle: 0.4 },
    ),
  ],
});

const PIG_EYES: Eyes = { x: 0.17, y: 0.12, z: 0.2, r: 0.06, turn: 0.45 };
const PIG = [0xf79ab0, 0xa8705a];
export const pig = model('pig', {
  tags: ['animal', 'farm', 'walks', 'meadow'],
  solid: { w: 0.6, d: 1.1, h: 0.8 },
  variants: 2,
  build: none,
  parts: [
    trunk((s, { variant }) => {
      const c = PIG[variant];
      hull(
        s,
        { top: c, belly: tone(c, 0.85) },
        [-0.5, 0.5, 0.36, 0.34],
        [-0.4, 0.5, 0.58, 0.54],
        [0, 0.48, 0.66, 0.6],
        [0.32, 0.5, 0.58, 0.54],
        [0.42, 0.52, 0.4, 0.4],
      );
      if (variant) hull(s, C.skin, [-0.02, 0.49, 0.67, 0.61], [0.2, 0.5, 0.63, 0.58]);
    }),
    ...head(
      [0, 0.6, 0.34],
      (s, { variant }) => {
        const c = PIG[variant];
        hull(
          s,
          c,
          [-0.06, 0, 0.36, 0.36],
          [0.08, 0.04, 0.48, 0.46],
          [0.24, 0.02, 0.4, 0.38],
          [0.28, 0, 0.26, 0.26],
        );
        s.at(0, -0.03, 0.26, () =>
          s.scaled([1.25, 1, 1], () => s.cyl(0.11, 0.13, tone(c, 1.12), { axis: 'z', sides: 8 })),
        );
        s.mirror(() => {
          s.panel(0.04, 0.08, C.woodDark, { x: 0.05, y: -0.07, z: 0.402 });
          s.put({ x: 0.15, y: 0.2, z: 0.1, roll: -0.45, tilt: 0.5 }, () =>
            spike(s, 0.2, 0.22, 0.1, tone(c, 0.9), tone(c, 0.7)),
          );
        });
        eyes(s, PIG_EYES);
      },
      (s, { variant }) => lids(s, PIG_EYES, PIG[variant]),
    ),
    ...fourLegs({ x: 0.18, h: 0.32, front: 0.28, back: -0.3 }, (s, { variant }) =>
      paw(s, 0.32, 0.08, PIG[variant], { foot: C.woodDark }),
    ),
    tail(
      [0, 0.6, -0.48],
      (s, { variant }) =>
        tube(
          s,
          tone(PIG[variant], 0.85),
          [0.03, 0.025],
          [0, 0, 0],
          [0.05, 0.06, -0.06],
          [-0.04, 0.12, -0.08],
          [0.02, 0.18, -0.12],
        ),
      { axis: 'z', angle: 0.5, period: WALK_PERIOD / 2 },
    ),
  ],
});

const SHEEP_EYES: Eyes = { x: 0.13, y: 0.03, z: 0.2, r: 0.06, turn: 0.45 };
export const sheep = model('sheep', {
  tags: ['animal', 'farm', 'walks', 'meadow'],
  solid: { w: 0.8, d: 1.1, h: 0.95 },
  variants: 2,
  build: none,
  parts: [
    trunk((s, { variant }) => {
      const c = variant ? C.slate : C.white;
      const wool = (x: number, y: number, z: number, k: number, t: number) =>
        s.at(x, y, z, () => lump(s, k, k * 0.95, k, tone(c, t), 7, 5));
      wool(0, 0.62, 0, 0.74, 1);
      wool(0, 0.66, -0.28, 0.6, 0.97);
      wool(0, 0.68, 0.26, 0.58, 1);
      s.mirror(() => {
        wool(0.24, 0.56, 0.14, 0.44, 0.94);
        wool(0.24, 0.58, -0.18, 0.46, 0.96);
      });
      wool(0, 0.86, -0.06, 0.44, 1.03);
      wool(0, 0.62, -0.56, 0.22, 0.95);
    }),
    ...head(
      [0, 0.74, 0.42],
      (s, { variant }) => {
        const f = variant ? C.dark : 0x4a3f5c;
        hull(
          s,
          f,
          [-0.06, 0, 0.26, 0.3],
          [0.1, 0, 0.34, 0.36],
          [0.26, -0.05, 0.26, 0.28],
          [0.34, -0.07, 0.17, 0.17],
        );
        s.mirror(() =>
          s.put({ x: 0.14, y: 0.08, z: 0.04, roll: -1.8 }, () =>
            spike(s, 0.14, 0.26, 0.1, f, C.skin),
          ),
        );
        s.at(0, 0.2, 0.02, () => lump(s, 0.38, 0.22, 0.3, variant ? C.slate : C.white, 7));
        eyes(s, SHEEP_EYES, 'white', 0.3);
      },
      (s) => lids(s, SHEEP_EYES, C.slate),
    ),
    ...fourLegs({ x: 0.17, h: 0.4, front: 0.24, back: -0.26 }, (s) =>
      paw(s, 0.4, 0.065, 0x4a3f5c, { foot: C.dark }),
    ),
  ],
});

const HORSE = [
  { c: 0xa0582e, mane: C.dark, sock: C.bone },
  { c: C.bone, mane: C.straw, sock: C.white },
  { c: 0x4a3a5c, mane: C.ink, sock: C.white },
] as const;
const HORSE_EYES: Eyes = { x: 0.155, y: 0.5, z: 0.2, r: 0.065, turn: 0.95 };
export const horse = model('horse', {
  tags: ['animal', 'farm', 'walks', 'western', 'ride'],
  solid: { w: 0.6, d: 1.9, h: 1.9 },
  variants: 3,
  build: none,
  parts: [
    trunk((s, { variant }) => {
      const { c } = HORSE[variant];
      hull(
        s,
        { top: c, belly: tone(c, 0.82) },
        [-0.72, 1.12, 0.36, 0.4],
        [-0.6, 1.1, 0.56, 0.6],
        [-0.1, 1.06, 0.56, 0.58],
        [0.4, 1.1, 0.56, 0.64],
        [0.6, 1.16, 0.36, 0.46],
      );
    }),
    ...head(
      [0, 1.24, 0.46],
      (s, { variant }) => {
        const { c, mane, sock } = HORSE[variant];
        // the neck, leaning forward, the mane behind it
        s.tilt(0.42, () => {
          column(s, c, [-0.16, 0, 0.38, 0.56], [0.3, 0, 0.28, 0.38], [0.58, 0, 0.24, 0.3]);
          column(
            s,
            mane,
            [-0.05, -0.27, 0.1, 0.14],
            [0.35, -0.2, 0.12, 0.16],
            [0.7, -0.14, 0.12, 0.2],
          );
        });
        hull(
          s,
          c,
          [0.04, 0.54, 0.2, 0.24],
          [0.16, 0.52, 0.3, 0.36],
          [0.34, 0.45, 0.26, 0.3],
          [0.58, 0.36, 0.22, 0.22],
        );
        hull(
          s,
          variant === 1 ? 0xe0a898 : tone(c, 0.7),
          [0.56, 0.35, 0.23, 0.23],
          [0.7, 0.31, 0.25, 0.23],
          [0.75, 0.3, 0.18, 0.16],
        );
        s.put({ y: 0.68, z: 0.22, tilt: 0.45 }, () => lump(s, 0.14, 0.1, 0.32, mane));
        hull(s, sock, [0.3, 0.605, 0.09, 0.02], [0.54, 0.478, 0.08, 0.02]);
        s.mirror(() => {
          s.put({ x: 0.09, y: 0.67, z: 0.1, roll: -0.2 }, () =>
            spike(s, 0.12, 0.22, 0.1, c, C.skin),
          );
          s.disc(0.028, C.ink, { x: 0.06, y: 0.33, z: 0.755, sides: 6 });
        });
        eyes(s, HORSE_EYES);
      },
      (s, { variant }) => lids(s, HORSE_EYES, HORSE[variant].c),
    ),
    ...fourLegs(
      { x: 0.17, h: 0.92, front: 0.42, back: -0.5, angle: 0.42 },
      (s, { variant }, { front }) => {
        const { c, sock } = HORSE[variant];
        paw(s, 0.92, 0.085, c, { foot: C.dark, top: front ? 0.12 : 0.16, footH: 0.1 });
        s.at(0, -0.82, 0, () => s.block(0.185, 0.16, 0.185, sock));
      },
    ),
    tail(
      [0, 1.26, -0.68],
      (s, { variant }) =>
        tube(
          s,
          HORSE[variant].mane,
          [0.09, 0.05],
          [0, 0, 0.04],
          [0, -0.02, -0.14],
          [0, -0.3, -0.24],
          [0, -0.72, -0.22],
        ),
      { axis: 'z', angle: 0.3 },
    ),
  ],
});

const HEN = [
  { c: C.white, dark: C.silver },
  { c: 0xb0683c, dark: C.woodDark },
] as const;
const HEN_EYES: Eyes = { x: 0.085, y: 0.17, z: 0.09, r: 0.045, turn: 0.75 };
/** 0 a white hen, 1 a brown one, 2 a chick */
export const chicken = model('chicken', {
  tags: ['animal', 'farm', 'bird', 'walks'],
  solid: { r: 0.2, h: 0.7 },
  variants: 3,
  build: none,
  parts: [
    trunk((s, { variant }) => {
      if (variant === 2) {
        s.at(0, 0.26, 0, () => lump(s, 0.36, 0.34, 0.4, C.yellow, 8, 5));
        return;
      }
      const { c, dark } = HEN[variant];
      hull(
        s,
        { top: c, belly: tone(c, 0.88) },
        [-0.3, 0.5, 0.1, 0.16],
        [-0.16, 0.4, 0.34, 0.34],
        [0.06, 0.37, 0.4, 0.4],
        [0.2, 0.42, 0.28, 0.34],
        [0.25, 0.44, 0.16, 0.2],
      );
      // a fan of tail feathers
      for (const a of [-0.35, 0, 0.35])
        s.put({ y: 0.5, z: -0.24, turn: a, tilt: -0.5 }, () =>
          spike(s, 0.13, 0.32, 0.08, a ? dark : c),
        );
    }, 0.025),
    ...head(
      [0, 0.5, 0.17],
      (s, { variant }) => {
        const chick = variant === 2;
        const c = chick ? 0xffe066 : HEN[variant].c;
        s.at(0, chick ? -0.13 : 0, chick ? -0.1 : 0, () => {
          if (chick) s.at(0, 0.15, 0, () => lump(s, 0.27, 0.27, 0.27, c, 8, 5));
          else
            column(
              s,
              c,
              [-0.12, -0.04, 0.24, 0.24],
              [0.08, 0, 0.2, 0.2],
              [0.2, 0.02, 0.22, 0.24],
              [0.28, 0.01, 0.14, 0.15],
            );
          s.put({ y: 0.13, z: 0.1, tilt: Math.PI / 2 }, () => spike(s, 0.1, 0.15, 0.1, C.orange));
          if (!chick) {
            for (const [z, h] of [
              [0.09, 0.09],
              [0.01, 0.12],
              [-0.07, 0.09],
            ])
              s.block(0.05, h, 0.075, C.red, { y: 0.26, z });
            s.at(0, 0.04, 0.13, () => lump(s, 0.07, 0.12, 0.06, C.red));
          }
          eyes(s, HEN_EYES);
        });
      },
      (s, { variant }) => {
        const chick = variant === 2;
        s.at(0, chick ? -0.13 : 0, chick ? -0.1 : 0, () =>
          lids(s, HEN_EYES, chick ? C.yellow : HEN[variant].c),
        );
      },
      [
        bounce(0.025),
        wag('x', 0.18, 0.25, WALK_PERIOD / 2),
        wag('x', 0.18, 0.75, WALK_PERIOD / 2),
        { kind: 'sway', axis: 'x', angle: 0.14, period: WALK_PERIOD / 2 },
      ],
    ),
    ...twoLegs({ x: 0.09, h: 0.24, angle: 0.6 }, (s) => {
      s.block(0.045, 0.24, 0.045, C.orange, { y: -0.24 });
      s.block(0.12, 0.035, 0.15, C.orange, { y: -0.24, z: 0.045 });
    }),
    ...wings(
      [0.17, 0.46, 0.02],
      (s, { variant }) => {
        const chick = variant === 2;
        const c = chick ? C.gold : HEN[variant].dark;
        s.put(
          { y: chick ? -0.14 : 0.02, z: 0.02, roll: 0.1, turn: 0.1, scale: chick ? 0.6 : 1 },
          () =>
            hull(
              s,
              { top: c, cut: 0.4 },
              [-0.22, -0.02, 0.03, 0.06],
              [-0.06, -0.1, 0.06, 0.2],
              [0.08, -0.08, 0.05, 0.18],
            ),
        );
      },
      { angle: 0.12, motion: [bounce(0.025)] },
    ),
  ],
});

const DUCK = [
  { c: C.white, h: C.white, wing: C.silver, ring: null },
  { c: 0x9a8a80, h: 0x2f8a5a, wing: C.woodDark, ring: C.white },
  { c: C.yellow, h: C.yellow, wing: C.gold, ring: null },
] as const;
const DUCK_EYES: Eyes = { x: 0.12, y: 0.2, z: 0.09, r: 0.045, turn: 0.75 };
/** 0 white, 1 a mallard, 2 yellow (a rubber duck nearly). It swims, too: put it 0.2 m lower. */
export const duck = model('duck', {
  tags: ['animal', 'farm', 'bird', 'walks', 'swims', 'water'],
  solid: { r: 0.2, h: 0.7 },
  variants: 3,
  build: none,
  parts: [
    trunk(
      (s, { variant }) => {
        const { c, wing } = DUCK[variant];
        hull(
          s,
          { top: c, belly: tone(c, 0.9) },
          [-0.42, 0.44, 0.08, 0.06],
          [-0.26, 0.32, 0.32, 0.26],
          [0, 0.29, 0.44, 0.34],
          [0.2, 0.33, 0.34, 0.34],
          [0.28, 0.36, 0.18, 0.2],
        );
        s.mirror(() =>
          s.at(0.2, 0.34, 0, () =>
            hull(
              s,
              { top: wing, cut: 0.4 },
              [-0.3, 0.06, 0.03, 0.04],
              [-0.12, 0.01, 0.08, 0.18],
              [0.1, 0, 0.06, 0.18],
            ),
          ),
        );
      },
      0.015,
      { kind: 'sway', axis: 'z', angle: 0.1, period: WALK_PERIOD },
    ),
    ...head(
      [0, 0.42, 0.18],
      (s, { variant }) => {
        const { c, h, ring } = DUCK[variant];
        column(s, c, [-0.1, 0, 0.22, 0.22], [0.08, 0.02, 0.16, 0.17]);
        if (ring) column(s, ring, [0.03, 0.02, 0.19, 0.2], [0.07, 0.02, 0.19, 0.2]);
        column(
          s,
          h,
          [0.07, 0.02, 0.17, 0.18],
          [0.14, 0.04, 0.26, 0.28],
          [0.26, 0.04, 0.26, 0.28],
          [0.33, 0.03, 0.15, 0.16],
        );
        hull(
          s,
          { top: C.orange, cut: 0.4 },
          [0.14, 0.15, 0.16, 0.1],
          [0.24, 0.13, 0.17, 0.07],
          [0.33, 0.13, 0.18, 0.04],
        );
        eyes(s, DUCK_EYES);
      },
      (s, { variant }) => lids(s, DUCK_EYES, DUCK[variant].h),
      [bounce(0.015), wag('z', 0.08, 0, WALK_PERIOD)],
    ),
    ...twoLegs({ x: 0.1, h: 0.18, angle: 0.55 }, (s) => {
      s.block(0.05, 0.18, 0.05, C.orange, { y: -0.18 });
      s.at(0, -0.18, 0.06, () => s.block(0.16, 0.035, 0.18, C.orange));
    }),
  ],
});

// ================================================================== at home, in the woods

type Dog = { c: Color; belly: Color; ear: Color; paw: Color; k?: Color };
/** Dogs, wolves and foxes: a long muzzle, two ears, a tail. `h`: how high the back is. */
const canine = (
  coats: readonly Dog[],
  o: {
    h: number;
    w: number;
    len: number;
    e: Eyes;
    headAt: V3;
    muzzle: number;
    look?: Color;
    flop?: boolean;
  },
) => {
  const at = (v: number) => coats[v];
  const leg = o.h * 0.56;
  const body = o.h * 0.44;
  const y = leg + body * 0.4;
  return [
    trunk((s, { variant }) => {
      const { c, belly } = at(variant);
      const [L, w] = [o.len / 2, o.w];
      hull(
        s,
        { top: c, belly },
        [-L, y + 0.02, w * 0.6, body * 0.7],
        [-L * 0.75, y, w * 0.9, body],
        [0, y, w * 0.86, body * 0.92],
        [L * 0.6, y + 0.02, w * 1.04, body * 1.12],
        [L, y + 0.06, w * 0.66, body * 0.8],
      );
    }),
    ...head(
      o.headAt,
      (s, { variant }) => {
        const { c, belly, ear } = at(variant);
        const m = o.muzzle;
        const w = o.w * 1.25;
        hull(
          s,
          { top: c, belly },
          [-0.1, 0, w * 0.6, w * 0.6],
          [0.04, 0.05, w, w * 0.86],
          [0.2, 0.04, w * 0.92, w * 0.78],
          [0.26, 0.01, w * 0.5, w * 0.5],
        );
        // the muzzle and the nose
        hull(
          s,
          { top: c, side: belly, belly },
          [0.2, -0.04, w * 0.5, w * 0.38],
          [0.24 + m, -0.055, w * 0.34, w * 0.27],
        );
        s.at(0, -0.02, 0.25 + m, () => lump(s, w * 0.2, w * 0.16, 0.08, C.ink));
        s.mirror(() => {
          if (o.flop)
            s.put({ x: w * 0.44, y: 0.16, z: 0.06, roll: -2.75 }, () =>
              hull(s, { top: ear, cut: 0.4 }, [-0.08, 0.14, 0.07, 0.3], [0.08, 0.14, 0.05, 0.26]),
            );
          else
            s.put({ x: w * 0.3, y: w * 0.4, z: 0.05, roll: -0.18 }, () =>
              spike(s, w * 0.36, w * 0.56, 0.13, ear, belly),
            );
        });
        eyes(s, o.e, o.look);
      },
      (s, { variant }) => lids(s, o.e, at(variant).c),
    ),
    ...fourLegs(
      { x: o.w * 0.3, h: leg + 0.04, front: o.len * 0.34, back: -o.len * 0.36, angle: 0.55 },
      (s, { variant }) =>
        paw(s, leg + 0.04, o.w * 0.17, at(variant).c, { foot: at(variant).paw, toe: 0.6 }),
    ),
  ];
};

const DOG = [
  { c: 0xc88a4a, belly: C.bone, ear: C.woodDark, paw: C.bone },
  { c: C.white, belly: C.white, ear: 0x43335f, paw: C.silver, k: 0x43335f },
  { c: 0x5a4a5c, belly: 0xb0683c, ear: C.dark, paw: 0xb0683c },
] as const;
const DOG_EYES: Eyes = { x: 0.12, y: 0.1, z: 0.22, r: 0.05, turn: 0.35 };
/** 0 brown, 1 white with dark patches, 2 black and tan */
export const dog = model('dog', {
  tags: ['animal', 'pet', 'walks', 'home'],
  solid: { w: 0.35, d: 0.9, h: 0.8 },
  variants: 3,
  build: none,
  parts: [
    ...canine(DOG, {
      h: 0.58,
      w: 0.32,
      len: 0.72,
      e: DOG_EYES,
      headAt: [0, 0.6, 0.3],
      muzzle: 0.1,
      flop: true,
    }),
    trunk((s, { variant }) => {
      const k = (DOG[variant] as Dog).k;
      if (k !== undefined)
        s.at(0.02, 0.02, 0, () =>
          hull(s, k, [-0.24, 0.45, 0.25, 0.2], [-0.12, 0.44, 0.27, 0.24], [0.04, 0.45, 0.24, 0.2]),
        );
      hull(s, C.red, [0.27, 0.54, 0.29, 0.27], [0.32, 0.56, 0.28, 0.27]);
      s.at(0, 0.41, 0.33, () => s.cyl(0.04, 0.03, C.yellow, { axis: 'z', sides: 6 }));
    }),
    tail(
      [0, 0.54, -0.33],
      (s, { variant }) =>
        tube(s, DOG[variant].c, [0.05, 0.03], [0, 0, 0], [0, 0.12, -0.12], [0, 0.28, -0.13]),
      { axis: 'z', angle: 0.6, period: WALK_PERIOD / 2 },
    ),
  ],
});

const WOLF = [
  { c: 0x6a6a88, belly: C.silver, ear: C.slate, paw: C.silver },
  { c: C.snow, belly: C.white, ear: C.silver, paw: C.silver },
] as const;
const WOLF_EYES: Eyes = { x: 0.13, y: 0.1, z: 0.235, r: 0.05, turn: 0.3 };
export const wolf = model('wolf', {
  tags: ['animal', 'forest', 'walks', 'snow', 'enemy'],
  solid: { w: 0.45, d: 1.3, h: 1.1 },
  variants: 2,
  build: none,
  parts: [
    ...canine(WOLF, {
      h: 0.86,
      w: 0.38,
      len: 1.04,
      e: WOLF_EYES,
      headAt: [0, 0.9, 0.48],
      muzzle: 0.17,
      look: C.yellow,
    }),
    trunk((s, { variant }) => {
      // the shaggy neck, and fangs would be too much
      const { c, belly } = WOLF[variant];
      hull(
        s,
        { top: tone(c, 0.85), belly },
        [0.14, 0.7, 0.4, 0.42],
        [0.36, 0.78, 0.5, 0.56],
        [0.52, 0.84, 0.4, 0.44],
      );
    }),
    tail([0, 0.72, -0.5], (s, { variant }) => {
      const { c, belly } = WOLF[variant];
      s.tilt(-0.75, () =>
        hull(s, tone(c, 0.9), [-0.5, 0, 0.14, 0.14], [-0.3, 0, 0.2, 0.2], [0.04, 0, 0.1, 0.1]),
      );
      s.tilt(-0.75, () => hull(s, belly, [-0.6, 0, 0, 0], [-0.5, 0, 0.14, 0.14]));
    }),
  ],
});

const FOX = [
  { c: 0xe8743a, belly: C.white, ear: 0xe8743a, paw: C.dark },
  { c: C.snow, belly: C.white, ear: C.silver, paw: C.silver },
] as const;
const FOX_EYES: Eyes = { x: 0.115, y: 0.075, z: 0.215, r: 0.045, turn: 0.35 };
/** 0 red, 1 an arctic fox */
export const fox = model('fox', {
  tags: ['animal', 'forest', 'walks', 'snow'],
  solid: { w: 0.35, d: 1, h: 0.8 },
  variants: 2,
  build: none,
  parts: [
    ...canine(FOX, {
      h: 0.54,
      w: 0.29,
      len: 0.7,
      e: FOX_EYES,
      headAt: [0, 0.55, 0.32],
      muzzle: 0.13,
    }),
    tail([0, 0.44, -0.33], (s, { variant }) => {
      const { c, belly } = FOX[variant];
      s.tilt(0.35, () => {
        hull(
          s,
          c,
          [-0.42, 0, 0.24, 0.24],
          [-0.24, 0, 0.26, 0.26],
          [-0.08, 0, 0.14, 0.14],
          [0.04, 0, 0.08, 0.08],
        );
        hull(s, belly, [-0.62, 0, 0, 0], [-0.42, 0, 0.24, 0.24]);
      });
    }),
  ],
});

const CAT = [
  { c: 0xf0963c, belly: C.white, mark: 0xb85a20 },
  { c: 0x43335f, belly: 0x5f4a80, mark: 0x33254a },
  { c: 0xa9a3c4, belly: C.white, mark: C.slate },
] as const;
const CAT_EYES: Eyes = { x: 0.1, y: 0.06, z: 0.185, r: 0.055, turn: 0.35 };
/** 0 ginger, 1 black, 2 grey */
export const cat = model('cat', {
  tags: ['animal', 'pet', 'walks', 'home', 'city'],
  solid: { w: 0.3, d: 0.7, h: 0.6 },
  variants: 3,
  build: none,
  parts: [
    trunk((s, { variant }) => {
      const { c, belly, mark } = CAT[variant];
      hull(
        s,
        { top: c, belly },
        [-0.3, 0.33, 0.18, 0.18],
        [-0.22, 0.32, 0.26, 0.26],
        [0.1, 0.31, 0.24, 0.24],
        [0.24, 0.34, 0.16, 0.18],
      );
      for (const z of [-0.18, -0.04, 0.1])
        hull(
          s,
          { top: mark, belly: mark },
          [z - 0.03, 0.37, 0.265, 0.17],
          [z + 0.03, 0.37, 0.262, 0.17],
        );
    }),
    ...head(
      [0, 0.44, 0.22],
      (s, { variant }) => {
        const { c, belly, mark } = CAT[variant];
        hull(
          s,
          { top: c, belly },
          [-0.08, 0.02, 0.26, 0.24],
          [0.04, 0.04, 0.37, 0.31],
          [0.15, 0.03, 0.34, 0.28],
          [0.2, 0.01, 0.2, 0.17],
        );
        hull(s, belly, [0.16, -0.04, 0.17, 0.12], [0.235, -0.045, 0.13, 0.08]);
        s.at(0, -0.005, 0.235, () => lump(s, 0.05, 0.04, 0.03, C.pink));
        s.mirror(() => {
          s.put({ x: 0.115, y: 0.16, z: 0.05, roll: -0.15 }, () =>
            spike(s, 0.14, 0.16, 0.1, c, 0xf0a8b0),
          );
          s.put({ x: 0.175, y: 0, z: 0.11, turn: Math.PI / 2 }, () =>
            s.panel(0.09, 0.03, mark, { z: 0.014 }),
          );
        });
        hull(s, mark, [0.0, 0.19, 0.06, 0.03], [0.14, 0.165, 0.05, 0.03]);
        eyes(s, CAT_EYES, variant === 1 ? 0xffe066 : 0x9fe07a, 0.1);
      },
      (s, { variant }) => lids(s, CAT_EYES, CAT[variant].c),
    ),
    ...fourLegs({ x: 0.075, h: 0.26, front: 0.16, back: -0.2, angle: 0.55 }, (s, { variant }) =>
      paw(s, 0.26, 0.042, CAT[variant].c, { foot: CAT[variant].belly, toe: 0.6, footH: 0.06 }),
    ),
    tail(
      [0, 0.4, -0.28],
      (s, { variant }) =>
        tube(
          s,
          CAT[variant].c,
          [0.045, 0.035],
          [0, 0, 0],
          [0, 0.04, -0.14],
          [0, 0.2, -0.22],
          [0, 0.4, -0.16],
        ),
      { axis: 'z', angle: 0.35 },
    ),
  ],
});

const BEAR = [
  { c: 0x8a5530, belly: 0xb07a48, ear: C.woodLight, limb: 0x7a4828 },
  { c: C.snow, belly: C.white, ear: C.silver, limb: C.snow },
  { c: C.white, belly: C.white, ear: C.dark, limb: 0x33284a },
] as const;
const BEAR_EYES: Eyes = { x: 0.19, y: 0.14, z: 0.335, r: 0.06, turn: 0.3 };
/** 0 brown, 1 a polar bear, 2 a panda */
export const bear = model('bear', {
  tags: ['animal', 'forest', 'snow', 'walks', 'enemy'],
  solid: { w: 0.8, d: 1.6, h: 1.3 },
  variants: 3,
  build: none,
  parts: [
    trunk((s, { variant }) => {
      const { c, belly, limb } = BEAR[variant];
      hull(
        s,
        { top: c, belly },
        [-0.76, 0.76, 0.4, 0.46],
        [-0.6, 0.76, 0.76, 0.74],
        [-0.05, 0.76, 0.84, 0.82],
        [0.4, 0.84, 0.76, 0.8],
        [0.58, 0.88, 0.5, 0.56],
      );
      if (variant === 2) hull(s, limb, [0.12, 0.82, 0.835, 0.85], [0.42, 0.85, 0.775, 0.815]);
      s.at(0, 0.88, -0.78, () => lump(s, 0.18, 0.18, 0.16, variant === 2 ? limb : c));
    }, 0.025),
    ...head(
      [0, 1, 0.54],
      (s, { variant }) => {
        const { c, belly, ear } = BEAR[variant];
        hull(
          s,
          c,
          [-0.12, 0, 0.44, 0.44],
          [0.06, 0.05, 0.62, 0.56],
          [0.26, 0.05, 0.6, 0.52],
          [0.35, 0.03, 0.4, 0.36],
        );
        hull(s, belly, [0.28, -0.07, 0.32, 0.25], [0.5, -0.08, 0.26, 0.2]);
        s.at(0, -0.01, 0.5, () => lump(s, 0.15, 0.1, 0.09, C.ink));
        s.mirror(() => {
          s.at(0.24, 0.32, 0.06, () => {
            lump(s, 0.2, 0.2, 0.12, variant === 2 ? C.dark : c, 7);
            s.at(0, 0, 0.035, () => lump(s, 0.11, 0.11, 0.08, ear, 7));
          });
          // the panda's dark eye patches
          if (variant === 2)
            s.put({ x: 0.2, y: 0.12, z: 0.315, turn: 0.3, roll: -0.5 }, () =>
              lump(s, 0.17, 0.22, 0.08, C.dark, 7),
            );
        });
        eyes(s, BEAR_EYES, variant === 2 ? 'white' : 'dark', 0);
      },
      (s, { variant }) => lids(s, BEAR_EYES, variant === 2 ? C.dark : BEAR[variant].c),
    ),
    ...fourLegs({ x: 0.24, h: 0.56, front: 0.38, back: -0.42, angle: 0.42 }, (s, { variant }) =>
      paw(s, 0.56, 0.135, BEAR[variant].limb, { foot: tone(BEAR[variant].limb, 0.82), toe: 0.6 }),
    ),
  ],
});

const RABBIT = [
  { c: 0xb8917a, belly: C.white },
  { c: C.white, belly: C.white },
  { c: 0x6a5a78, belly: C.silver },
] as const;
const RABBIT_EYES: Eyes = { x: 0.115, y: 0.31, z: 0.27, r: 0.05, turn: 0.7 };
const HOP = hop(0.16);
export const rabbit = model('rabbit', {
  tags: ['animal', 'forest', 'meadow', 'pet', 'hops', 'easter'],
  solid: { r: 0.2, h: 0.7 },
  variants: 3,
  build: none,
  parts: [
    ...head(
      [0, 0.14, 0],
      (s, { variant }) => {
        const { c, belly } = RABBIT[variant];
        hull(
          s,
          { top: c, belly },
          [-0.28, 0.1, 0.2, 0.2],
          [-0.18, 0.12, 0.34, 0.36],
          [0.02, 0.1, 0.32, 0.34],
          [0.18, 0.1, 0.2, 0.24],
        );
        hull(
          s,
          { top: c, belly },
          [0.02, 0.26, 0.2, 0.2],
          [0.12, 0.29, 0.28, 0.27],
          [0.25, 0.28, 0.25, 0.24],
          [0.31, 0.26, 0.15, 0.15],
        );
        s.at(0, 0.27, 0.32, () => lump(s, 0.05, 0.04, 0.04, C.pink));
        s.at(0, 0.14, -0.31, () => lump(s, 0.17, 0.17, 0.14, C.white));
        eyes(s, RABBIT_EYES);
        // forepaws
        s.mirror(() =>
          s.at(0.08, 0, 0.14, () => paw(s, 0.14, 0.042, c, { foot: belly, toe: 0.7, footH: 0.05 })),
        );
      },
      (s, { variant }) => lids(s, RABBIT_EYES, RABBIT[variant].c),
      [HOP, wag('x', 0.16, 0, WALK_PERIOD)],
    ),
    // the ears lag behind
    ...([1, -1] as const).map((side) => ({
      at: [0.065 * side, 0.53, 0.1] as V3,
      build: (s: Sculpt, { variant }: { variant: number }) => {
        const { c } = RABBIT[variant];
        s.put({ roll: -0.12 * side, tilt: -0.2 }, () => {
          hull(s, c, [-0.03, 0.12, 0.09, 0.32], [0.03, 0.12, 0.07, 0.28]);
          s.at(0, 0.02, 0.036, () => s.panel(0.045, 0.2, 0xf0a8b0));
        });
      },
      motion: [HOP, wag('x', 0.3, -0.12, WALK_PERIOD)],
    })),
    {
      at: [0, 0.16, -0.12],
      build: (s, { variant }) => {
        const { c, belly } = RABBIT[variant];
        s.mirror(() =>
          s.at(0.15, 0, 0, () => {
            lump(s, 0.13, 0.26, 0.28, tone(c, 0.92));
            s.at(0, -0.16, 0.06, () => s.block(0.09, 0.06, 0.28, belly));
          }),
        );
      },
      motion: [HOP, wag('x', 0.45, 0, WALK_PERIOD)],
    },
  ],
});

const DEER_EYES: Eyes = { x: 0.13, y: 0.42, z: 0.2, r: 0.06, turn: 0.8 };
/** 0 a stag with antlers, 1 a doe, 2 a reindeer with a red nose */
export const deer = model('deer', {
  tags: ['animal', 'forest', 'walks', 'snow', 'christmas'],
  solid: { w: 0.45, d: 1.3, h: 1.6 },
  variants: 3,
  build: none,
  parts: [
    trunk((s, { variant }) => {
      const c = variant === 2 ? 0x8a6250 : 0xb87440;
      hull(
        s,
        { top: c, belly: C.bone },
        [-0.54, 0.98, 0.26, 0.3],
        [-0.44, 0.96, 0.4, 0.42],
        [0, 0.94, 0.38, 0.4],
        [0.34, 0.98, 0.4, 0.46],
        [0.48, 1.02, 0.26, 0.32],
      );
      if (variant === 1)
        s.mirror(() => {
          for (const [y, z] of [
            [1.02, -0.3],
            [0.94, -0.12],
            [1.03, 0.04],
            [0.94, 0.2],
          ])
            s.put({ x: 0.192, y, z, turn: Math.PI / 2 }, () =>
              s.disc(0.035, C.bone, { z: 0.012, sides: 6 }),
            );
        });
      s.put({ y: 1.06, z: -0.52, tilt: -0.7 }, () => lump(s, 0.14, 0.2, 0.1, C.white));
    }),
    ...head(
      [0, 1.08, 0.38],
      (s, { variant }) => {
        const c = variant === 2 ? 0x8a6250 : 0xb87440;
        s.tilt(0.3, () =>
          column(s, { back: c, front: C.bone }, [-0.12, 0, 0.26, 0.34], [0.36, 0, 0.18, 0.2]),
        );
        if (variant === 2)
          s.tilt(0.3, () => column(s, C.red, [0.1, 0, 0.26, 0.3], [0.2, 0, 0.24, 0.27]));
        hull(
          s,
          { top: c, belly: C.bone },
          [0.02, 0.42, 0.18, 0.2],
          [0.12, 0.43, 0.27, 0.28],
          [0.26, 0.4, 0.22, 0.22],
          [0.42, 0.35, 0.15, 0.14],
        );
        s.at(0, 0.38, 0.43, () => lump(s, 0.09, 0.08, 0.07, C.ink));
        if (variant === 2)
          s.glow(() => s.at(0, 0.39, 0.45, () => lump(s, 0.13, 0.12, 0.11, C.red)));
        s.mirror(() => {
          s.put({ x: 0.11, y: 0.5, z: 0.08, roll: -1.1 }, () =>
            spike(s, 0.13, 0.24, 0.1, c, C.skin),
          );
          if (variant === 1) return;
          const a = variant === 2 ? C.straw : C.bone;
          tube(
            s,
            a,
            [0.035, 0.025],
            [0.06, 0.54, 0.08],
            [0.2, 0.74, 0.02],
            [0.32, 0.9, 0.04],
            [0.3, 1.1, 0.1],
          );
          tube(s, a, [0.028, 0.02], [0.19, 0.73, 0.02], [0.14, 0.92, 0.1]);
          tube(s, a, [0.028, 0.02], [0.31, 0.89, 0.04], [0.44, 1.0, 0.02]);
        });
        eyes(s, DEER_EYES);
      },
      (s, { variant }) => lids(s, DEER_EYES, variant === 2 ? 0x8a6250 : 0xb87440),
    ),
    ...fourLegs(
      { x: 0.12, h: 0.84, front: 0.32, back: -0.36, angle: 0.45 },
      (s, { variant }, { front }) =>
        paw(s, 0.84, 0.055, variant === 2 ? 0x8a6250 : 0xb87440, {
          foot: C.dark,
          top: front ? 0.085 : 0.11,
          footH: 0.1,
        }),
    ),
  ],
});

const ELEPHANT = 0x8f8fb4;
const ELEPHANT_EYES: Eyes = { x: 0.38, y: 0.12, z: 0.5, r: 0.075, turn: 0.6 };
export const elephant = model('elephant', {
  tags: ['animal', 'safari', 'jungle', 'circus', 'walks', 'big'],
  solid: { w: 1.4, d: 2.4, h: 2.3 },
  tint: C.pink,
  variants: 2,
  build: none,
  parts: [
    trunk((s, { variant, tint }) => {
      const c = ELEPHANT;
      hull(
        s,
        { top: c, belly: tone(c, 0.82) },
        [-1.12, 1.36, 0.8, 0.8],
        [-0.9, 1.38, 1.3, 1.22],
        [-0.1, 1.42, 1.42, 1.38],
        [0.6, 1.46, 1.24, 1.2],
        [0.84, 1.5, 0.8, 0.8],
      );
      if (!variant) return;
      // a saddle cloth with a golden hem
      hull(s, C.yellow, [-0.62, 1.5, 1.41, 1.28], [0.3, 1.52, 1.4, 1.26]);
      hull(s, tint, [-0.54, 1.52, 1.44, 1.29], [0.22, 1.54, 1.43, 1.27]);
    }, 0.025),
    ...head(
      [0, 1.7, 0.72],
      (s, { variant, tint }) => {
        const c = ELEPHANT;
        hull(
          s,
          c,
          [-0.16, 0, 0.66, 0.7],
          [0.14, 0.08, 0.94, 0.96],
          [0.46, 0.04, 0.84, 0.84],
          [0.62, -0.02, 0.5, 0.5],
        );
        if (variant) {
          hull(s, tint, [0.0, 0.18, 0.7, 0.84], [0.2, 0.2, 0.78, 0.86], [0.44, 0.2, 0.66, 0.7]);
          s.glow(() => s.at(0, 0.45, 0.52, () => lump(s, 0.13, 0.16, 0.08, C.cyan)));
        }
        s.mirror(() => {
          tube(
            s,
            C.bone,
            [0.075, 0.03],
            [0.26, -0.28, 0.5],
            [0.32, -0.46, 0.7],
            [0.3, -0.42, 0.92],
          );
        });
        eyes(s, ELEPHANT_EYES);
      },
      (s) => lids(s, ELEPHANT_EYES, ELEPHANT),
      [bounce(0.025), wag('x', 0.04, 0, WALK_PERIOD)],
    ),
    ...wings(
      [0.42, 1.86, 0.82],
      (s) => {
        const c = ELEPHANT;
        // the ears: big flat leaves
        s.turn(0.35, () => {
          s.extrude(
            [
              [0, -0.4],
              [0.24, -0.6],
              [0.58, -0.36],
              [0.68, 0.06],
              [0.5, 0.36],
              [0.1, 0.34],
              [-0.06, 0.1],
            ],
            0.09,
            tone(c, 1.06),
            { back: tone(c, 0.9) },
          );
          s.at(0, 0, 0.052, () =>
            s.extrude(
              [
                [0.08, -0.3],
                [0.25, -0.46],
                [0.49, -0.28],
                [0.56, 0.03],
                [0.42, 0.24],
                [0.12, 0.22],
              ],
              0,
              0xc49ab8,
            ),
          );
        });
      },
      { angle: 0, motion: [bounce(0.025)] },
    ).map((p, i) => ({
      ...p,
      motion: [bounce(0.025), wag('y', i ? 0.22 : -0.22, 0, WALK_PERIOD)],
    })),
    {
      at: [0, 1.64, 1.26],
      build: (s) =>
        tube(
          s,
          tone(ELEPHANT, 1.04),
          [0.2, 0.1],
          [0, 0.04, -0.06],
          [0, -0.36, 0.14],
          [0, -0.84, 0.16],
          [0, -1.18, 0.24],
          [0, -1.24, 0.42],
        ),
      motion: [bounce(0.025), wag('z', 0.16, 0, WALK_PERIOD)],
    },
    ...fourLegs({ x: 0.4, h: 0.98, front: 0.56, back: -0.66, angle: 0.3 }, (s) => {
      paw(s, 0.98, 0.21, tone(ELEPHANT, 0.94), {
        foot: tone(ELEPHANT, 0.8),
        toe: 0.15,
        footH: 0.14,
      });
      for (const x of [-0.12, 0, 0.12])
        s.at(x, -0.92, 0.235, () => lump(s, 0.09, 0.09, 0.06, C.bone));
    }),
    tail(
      [0, 1.6, -1.08],
      (s) => {
        tube(s, ELEPHANT, [0.05, 0.035], [0, 0, 0], [0, -0.3, -0.16], [0, -0.7, -0.16]);
        s.at(0, -0.76, -0.16, () => lump(s, 0.12, 0.2, 0.12, C.dark));
      },
      { axis: 'z', angle: 0.35 },
    ),
  ],
});

// ================================================================== jungle, swamp, garden

const APE = 0x7a4a34;
const APE_EYES: Eyes = { x: 0.08, y: 0.13, z: 0.155, r: 0.05, turn: 0.15 };
export const monkey = model('monkey', {
  tags: ['animal', 'jungle', 'island', 'walks'],
  solid: { r: 0.22, h: 1.05 },
  build: none,
  parts: [
    trunk((s) =>
      column(
        s,
        { back: APE, side: APE, front: C.woodLight },
        [0.26, 0, 0.26, 0.24],
        [0.36, 0, 0.36, 0.32],
        [0.58, 0, 0.32, 0.28],
        [0.68, 0, 0.2, 0.2],
      ),
    ),
    ...head(
      [0, 0.7, 0.02],
      (s) => {
        const face = 0xe8b080;
        hull(
          s,
          APE,
          [-0.16, 0.12, 0.26, 0.24],
          [-0.06, 0.13, 0.4, 0.36],
          [0.08, 0.13, 0.38, 0.34],
          [0.13, 0.12, 0.26, 0.24],
        );
        s.mirror(() => {
          s.at(0.07, 0.13, 0.12, () => lump(s, 0.17, 0.2, 0.08, face, 7));
          s.at(0.22, 0.12, -0.02, () => {
            lump(s, 0.14, 0.17, 0.08, APE, 7);
            s.at(0.005, 0, 0.03, () => lump(s, 0.08, 0.1, 0.05, face, 6));
          });
        });
        s.at(0, 0.02, 0.13, () => lump(s, 0.24, 0.16, 0.17, face, 7));
        s.panel(0.12, 0.022, C.woodDark, { y: -0.02, z: 0.214 });
        s.at(0, 0.31, -0.02, () => spike(s, 0.1, 0.1, 0.1, APE));
        eyes(s, APE_EYES);
      },
      (s) => lids(s, APE_EYES, 0xe8b080),
      [bounce(0.02), wag('z', 0.1, 0, WALK_PERIOD)],
    ),
    ...twoLegs({ x: 0.11, h: 0.32 }, (s) =>
      paw(s, 0.32, 0.055, APE, { foot: 0xe8b080, toe: 1, footH: 0.06 }),
    ),
    ...twoArms({ x: 0.17, h: 0.6, angle: 0.6 }, (s) => {
      tube(s, APE, [0.055, 0.05], [0, 0, 0], [0.12, -0.2, 0.02], [0.13, -0.4, 0.07]);
      s.at(0.13, -0.43, 0.08, () => lump(s, 0.11, 0.11, 0.11, 0xe8b080));
    }),
    tail(
      [0, 0.34, -0.12],
      (s) =>
        tube(
          s,
          APE,
          [0.04, 0.035],
          [0, 0, 0],
          [0, -0.04, -0.24],
          [0, 0.16, -0.4],
          [0, 0.4, -0.34],
          [0, 0.44, -0.2],
        ),
      { axis: 'z', angle: 0.35 },
    ),
  ],
});

const CROC = 0x5f9a3c;
const CROC_COAT = { top: CROC, side: tone(CROC, 0.92), belly: 0xd8d08a };
export const crocodile = model('crocodile', {
  tags: ['animal', 'swamp', 'jungle', 'water', 'walks', 'enemy'],
  solid: { w: 0.8, d: 1.6, h: 0.6 },
  build: none,
  parts: [
    trunk((s) => {
      hull(
        s,
        CROC_COAT,
        [-0.74, 0.32, 0.36, 0.26],
        [-0.5, 0.33, 0.62, 0.36],
        [0.2, 0.34, 0.66, 0.38],
        [0.5, 0.35, 0.5, 0.32],
        [0.66, 0.36, 0.4, 0.26],
      );
      // two rows of plates
      for (const z of [-0.6, -0.36, -0.12, 0.12, 0.36])
        s.mirror(() =>
          s.put({ x: 0.1, y: 0.49, z }, () => spike(s, 0.12, 0.12, 0.2, tone(CROC, 0.75))),
        );
      // the lower jaw
      hull(
        s,
        { top: 0xd86a6a, side: 0xd8d08a },
        [0.56, 0.27, 0.4, 0.12],
        [1.0, 0.25, 0.3, 0.09],
        [1.38, 0.25, 0.24, 0.08],
      );
      s.mirror(() => {
        for (const z of [0.9, 1.08, 1.26])
          s.at(0.125 - (z - 0.9) * 0.05, 0.28, z, () => spike(s, 0.05, 0.09, 0.05, C.white));
      });
    }, 0.012),
    // the upper jaw snaps
    {
      at: [0, 0.36, 0.56],
      build: (s) => {
        hull(
          s,
          { top: CROC, belly: 0xd86a6a },
          [0, 0.06, 0.44, 0.26],
          [0.2, 0.06, 0.44, 0.24],
          [0.42, 0.01, 0.32, 0.14],
          [0.76, 0, 0.28, 0.12],
          [0.86, 0.01, 0.22, 0.1],
        );
        s.mirror(() => {
          s.at(0.13, 0.17, 0.14, () => lump(s, 0.17, 0.17, 0.17, CROC, 7));
          s.put({ x: 0.15, y: 0.19, z: 0.2, turn: 0.35 }, () => eye(s, 0.065, C.yellow));
          s.at(0.07, 0.07, 0.8, () => lump(s, 0.08, 0.07, 0.08, tone(CROC, 0.85)));
          for (const z of [0.44, 0.6, 0.76])
            s.put({ x: 0.13 - (z - 0.44) * 0.05, y: -0.04, z, roll: Math.PI }, () =>
              spike(s, 0.05, 0.09, 0.05, C.white),
            );
        });
      },
      motion: [
        bounce(0.012),
        { kind: 'sway', axis: 'x', angle: 0.12, period: SLOW_PERIOD, phase: 0.5 },
        { kind: 'slide', to: [0, 0.05, 0], period: SLOW_PERIOD },
      ],
    },
    ...fourLegs({ x: 0.3, h: 0.3, front: 0.36, back: -0.44, angle: 0.5 }, (s) => {
      s.roll(0.35, () => tube(s, tone(CROC, 0.9), [0.1, 0.075], [0, 0, 0], [0, -0.22, 0]));
      s.at(0.09, -0.3, 0.04, () => s.block(0.17, 0.08, 0.24, tone(CROC, 0.8)));
    }),
    tail(
      [0, 0.33, -0.66],
      (s) => {
        hull(
          s,
          CROC_COAT,
          [-1.1, -0.06, 0.02, 0.06],
          [-0.7, -0.05, 0.14, 0.16],
          [-0.3, 0, 0.26, 0.24],
          [0.06, 0, 0.36, 0.26],
        );
        for (const z of [-0.12, -0.34, -0.56, -0.78])
          s.at(0, 0.1 + z * 0.09, z, () => spike(s, 0.08, 0.14, 0.18, tone(CROC, 0.75)));
      },
      { angle: 0.3, bob: 0.012 },
    ),
  ],
});

const FROG = [0x6fc93a, 0xff8a3c, 0x4a8cff];
const FROG_EYES: Eyes = { x: 0.14, y: 0.28, z: 0.12, r: 0.075, turn: 0.4, tilt: -0.1 };
export const frog = model('frog', {
  tags: ['animal', 'swamp', 'pond', 'hops', 'water'],
  solid: { r: 0.25, h: 0.5 },
  variants: 3,
  build: none,
  parts: [
    ...head(
      [0, 0.08, 0],
      (s, { variant }) => {
        const c = FROG[variant];
        hull(
          s,
          { top: c, belly: variant ? C.dark : 0xe8f0a0 },
          [-0.26, 0.05, 0.2, 0.1],
          [-0.12, 0.12, 0.38, 0.24],
          [0.1, 0.15, 0.46, 0.28],
          [0.24, 0.13, 0.36, 0.2],
          [0.28, 0.12, 0.24, 0.12],
        );
        s.mirror(() => {
          s.at(0.14, 0.27, 0.06, () => lump(s, 0.2, 0.2, 0.18, c, 7));
          s.put({ x: 0.17, y: 0.08, z: 0.14, roll: 0.2 }, () =>
            paw(s, 0.16, 0.045, tone(c, 0.9), { foot: tone(c, 1.1), toe: 1.2, footH: 0.04 }),
          );
          if (variant)
            for (const [x, z] of [
              [0.08, -0.02],
              [0.1, -0.13],
            ])
              s.at(x, 0.262 + z * 0.25, z, () => lump(s, 0.09, 0.05, 0.09, C.dark));
        });
        // a wide smile
        s.panel(0.26, 0.022, tone(c, 0.5), { y: 0.1, z: 0.292 });
        eyes(s, FROG_EYES, 'white', 0);
      },
      (s, { variant }) => lids(s, FROG_EYES, FROG[variant]),
      [hop(0.24), wag('x', 0.2, 0.5, WALK_PERIOD)],
    ),
    ...([1, -1] as const).map((side) => ({
      at: [0.2 * side, 0.12, -0.14] as V3,
      build: (s: Sculpt, { variant }: { variant: number }) => {
        const c = FROG[variant];
        s.put({ turn: 0.5 * side }, () => {
          s.tilt(-0.5, () => lump(s, 0.14, 0.17, 0.32, tone(c, 0.94)));
          s.at(0, -0.12, 0.06, () => s.block(0.15, 0.045, 0.3, tone(c, 1.1)));
        });
      },
      motion: [
        hop(0.24),
        { kind: 'slide' as const, to: [0, -0.06, -0.1] as V3, period: WALK_PERIOD },
        wag('x', 0.35, 0, WALK_PERIOD),
      ],
    })),
  ],
});

const TURTLE_EYES: Eyes = { x: 0.09, y: 0.09, z: 0.16, r: 0.05, turn: 0.6 };
/** 0 a tortoise, 1 a sea turtle (it paddles: put it into the water) */
export const turtle = model('turtle', {
  tags: ['animal', 'island', 'beach', 'water', 'walks', 'swims'],
  solid: { r: 0.4, h: 0.6 },
  variants: 2,
  build: none,
  parts: [
    trunk((s, { variant }) => {
      const [shell, rim, skin] = variant
        ? [0x2f8a7a, 0x7ad0a0, 0x9ae07a]
        : [0x9a6a3a, 0xd0a050, 0x8abf4a];
      s.at(0, 0.16, 0, () => {
        s.scaled([1, 1, 1.18], () => {
          s.lathe(
            [
              [0.34, 0],
              [0.42, 0.04],
              [0.41, 0.1],
            ],
            rim,
            { sides: 10, base: tone(skin, 0.9), cap: false },
          );
          s.lathe(
            [
              [0.4, 0.09],
              [0.35, 0.24],
              [0.2, 0.36],
              [0, 0.4],
            ],
            [shell, tone(shell, 1.1), tone(shell, 1.2)],
            { sides: 10, base: false },
          );
          // light plates on the shell
          s.ring(5, 0, () =>
            s.put({ y: 0.26, z: 0.245, tilt: 0.76 - Math.PI / 2 }, () =>
              s.disc(0.085, rim, { sides: 6, z: 0.05 }),
            ),
          );
          s.put({ y: 0.4, tilt: -Math.PI / 2 }, () => s.disc(0.09, rim, { sides: 6, z: 0.008 }));
        });
      });
    }, 0.012),
    ...head(
      [0, 0.26, 0.42],
      (s, { variant }) => {
        const skin = variant ? 0x9ae07a : 0x8abf4a;
        hull(
          s,
          skin,
          [-0.12, -0.02, 0.15, 0.14],
          [0.02, 0.06, 0.22, 0.22],
          [0.14, 0.07, 0.24, 0.22],
          [0.22, 0.05, 0.14, 0.13],
        );
        eyes(s, TURTLE_EYES);
      },
      (s, { variant }) => lids(s, TURTLE_EYES, variant ? 0x9ae07a : 0x8abf4a),
      [bounce(0.012), { kind: 'slide', to: [0, 0.02, 0.06], period: SLOW_PERIOD }],
    ),
    ...fourLegs(
      { x: 0.27, h: 0.24, front: 0.27, back: -0.28, angle: 0.4 },
      (s, { variant }, { front }) => {
        if (!variant) paw(s, 0.24, 0.075, 0x8abf4a, { foot: 0x6a9a3a, toe: 0.4, footH: 0.06 });
        else
          s.put({ turn: front ? 0.4 : -0.5, roll: -0.35, y: -0.06 }, () =>
            s.put({ tilt: -Math.PI / 2 }, () =>
              s.extrude(
                front
                  ? [
                      [0, -0.09],
                      [0.3, -0.12],
                      [0.46, -0.24],
                      [0.4, -0.02],
                      [0.2, 0.1],
                      [0, 0.09],
                    ]
                  : [
                      [0, -0.07],
                      [0.2, -0.12],
                      [0.26, 0],
                      [0.14, 0.08],
                      [0, 0.07],
                    ],
                0.05,
                0x7ac45a,
              ),
            ),
          );
      },
    ),
    tail(
      [0, 0.2, -0.44],
      (s, { variant }) =>
        s.tilt(-1.9, () => spike(s, 0.1, 0.16, 0.08, variant ? 0x9ae07a : 0x8abf4a)),
      { bob: 0.012 },
    ),
  ],
});

const SNAKE = [
  { c: 0x8ac43a, band: 0x3f7a34, belly: 0xe8f0a0 },
  { c: 0xff7a4a, band: C.dark, belly: C.bone },
  { c: 0xe0b860, band: 0xa8602a, belly: C.bone },
] as const;
const SNAKE_EYES: Eyes = { x: 0.085, y: 0.09, z: 0.12, r: 0.045, turn: 0.6 };
const SNAKE_N = 8;
/** how the snake's piece i (0: behind the head) swings to the side */
const slither = (i: number): Motion => ({
  kind: 'slide',
  to: [0.3, 0, 0],
  period: WALK_PERIOD,
  phase: 0.25 - i * 0.16,
});
/** 0 green, 1 coral, 2 sand */
export const snake = model('snake', {
  tags: ['animal', 'jungle', 'desert', 'swamp', 'crawls', 'enemy'],
  solid: { w: 0.3, d: 1.2, h: 0.3 },
  variants: 3,
  build: none,
  parts: [
    ...Array.from({ length: SNAKE_N }, (_, i) => ({
      at: [-0.15, 0, 0.42 - i * 0.17] as V3,
      build: (s: Sculpt, { variant }: { variant: number }) => {
        const { c, band, belly } = SNAKE[variant];
        const w = 0.2 * (i > SNAKE_N - 4 ? (SNAKE_N - i + 0.5) / 4.5 : 1);
        const coat = { top: i % 2 ? band : c, belly };
        if (i === SNAKE_N - 1) hull(s, coat, [-0.26, w * 0.4, 0, 0], [0.13, w / 2 + 0.01, w, w]);
        else
          hull(
            s,
            coat,
            [-0.14, w / 2, w * 0.8, w * 0.84],
            [-0.02, w / 2 + 0.01, w * 1.1, w * 1.06],
            [0.13, w / 2, w * 0.86, w * 0.9],
          );
      },
      motion: slither(i),
    })),
    ...head(
      [-0.15, 0.06, 0.56],
      (s, { variant }) => {
        const { c, belly } = SNAKE[variant];
        hull(
          s,
          { top: c, belly },
          [-0.14, -0.01, 0.16, 0.14],
          [0.02, 0.05, 0.25, 0.18],
          [0.14, 0.05, 0.22, 0.15],
          [0.24, 0.04, 0.12, 0.09],
        );
        s.at(0, 0.025, 0.24, () => {
          s.block(0.03, 0.02, 0.12, C.red, { z: 0.05 });
          s.mirror(() =>
            s.put({ x: 0.02, z: 0.13, turn: 0.4 }, () => s.block(0.025, 0.02, 0.08, C.red)),
          );
        });
        eyes(s, SNAKE_EYES);
      },
      (s, { variant }) => lids(s, SNAKE_EYES, SNAKE[variant].c),
      [slither(-0.8)],
    ),
  ],
});

const SNAIL_EYES: Eyes = { x: 0.09, y: 0.36, z: 0.24, r: 0.045, turn: 0.25 };
export const snail = model('snail', {
  tags: ['animal', 'garden', 'meadow', 'crawls', 'slow'],
  solid: { r: 0.22, h: 0.55 },
  tint: 0xe07a4a,
  build: none,
  parts: [
    trunk((s) => {
      const c = 0xe8c890;
      hull(
        s,
        { top: c, belly: tone(c, 0.8) },
        [-0.46, 0.03, 0.06, 0.05],
        [-0.26, 0.05, 0.22, 0.1],
        [0.1, 0.06, 0.24, 0.12],
        [0.26, 0.07, 0.2, 0.14],
      );
    }, 0),
    // the shell: a coil of tubes, leaning back
    {
      at: [0, 0.08, -0.08],
      build: (s, { tint }) =>
        s.put({ y: 0.21, tilt: -0.15, roll: 0 }, () =>
          s.roll(Math.PI / 2, () => {
            s.torus(0.15, 0.115, tint, { sides: 10, tube: 7, y: 0 });
            for (const k of [1, -1]) {
              s.scaled([1, k, 1], () => {
                s.at(0, 0.05, 0, () =>
                  s.lathe(
                    [
                      [0.13, 0],
                      [0.1, 0.09],
                      [0, 0.13],
                    ],
                    [tone(tint, 1.25), C.bone],
                    { sides: 8, base: false },
                  ),
                );
              });
            }
          }),
        ),
      motion: wag('x', 0.07, 0, WALK_PERIOD),
    },
    ...head(
      [0, 0.06, 0.2],
      (s) => {
        const c = 0xe8c890;
        column(s, c, [-0.04, 0, 0.18, 0.18], [0.12, 0.08, 0.17, 0.17], [0.2, 0.1, 0.1, 0.1]);
        s.mirror(() => {
          tube(s, c, [0.022, 0.022], [0.04, 0.17, 0.1], [0.09, 0.36, 0.22]);
          s.at(0.09, 0.37, 0.21, () => lump(s, 0.11, 0.11, 0.1, c));
        });
        s.panel(0.08, 0.02, C.woodDark, { y: 0.09, z: 0.158 });
        eyes(s, SNAIL_EYES);
      },
      (s) => lids(s, SNAIL_EYES, 0xe8c890),
      [{ kind: 'slide', to: [0, 0, 0.06], period: WALK_PERIOD }, wag('x', 0.06, 0, WALK_PERIOD)],
    ),
  ],
});

// ================================================================== birds

const PENGUIN_EYES: Eyes = { x: 0.1, y: 0.74, z: 0.165, r: 0.045, turn: 0.35 };
/** it waddles: the whole bird leans from foot to foot */
const WADDLE = [bounce(0.012), wag('z', 0.12, 0, WALK_PERIOD)];
/** 0 a penguin, 1 a fluffy chick, 2 a king with a crown (a boss, a mascot) */
export const penguin = model('penguin', {
  tags: ['animal', 'bird', 'snow', 'ice', 'walks'],
  solid: { r: 0.25, h: 0.95 },
  variants: 3,
  build: none,
  parts: [
    ...head(
      [0, 0, 0],
      (s, { variant }) => {
        const chick = variant === 1;
        const back = chick ? C.stone : 0x33335c;
        column(
          s,
          { back, front: C.white, cut: 0.55 },
          [0.07, 0, 0.3, 0.3],
          [0.16, 0, 0.46, 0.44],
          [0.38, 0, 0.46, 0.44],
          [0.58, 0, 0.34, 0.32],
        );
        column(
          s,
          { back: chick ? C.dark : back, front: C.white, cut: 0.55 },
          [0.57, 0, 0.34, 0.32],
          [0.68, 0.01, 0.38, 0.36],
          [0.82, 0.01, 0.34, 0.33],
          [0.92, 0, 0.18, 0.18],
        );
        if (!chick) hull(s, C.yellow, [0.13, 0.55, 0.26, 0.09], [0.2, 0.52, 0.2, 0.09]);
        s.put({ y: 0.7, z: 0.17, tilt: Math.PI / 2 }, () => spike(s, 0.12, 0.16, 0.09, C.orange));
        s.put({ y: 0.12, z: -0.2, tilt: -1.9 }, () => spike(s, 0.16, 0.16, 0.08, back));
        if (variant === 2)
          s.at(0, 0.88, 0, () => {
            s.cyl(0.13, 0.08, C.yellow, { top: 0.15, sides: 8 });
            s.ring(5, 0.12, () => s.at(0, 0.07, 0, () => spike(s, 0.09, 0.11, 0.05, C.yellow)));
            s.at(0, 0.04, 0.14, () => lump(s, 0.06, 0.06, 0.04, C.red));
          });
        eyes(s, PENGUIN_EYES);
      },
      (s) => lids(s, PENGUIN_EYES, C.silver),
      WADDLE,
    ),
    ...wings(
      [0.22, 0.56, 0],
      (s, { variant }) => {
        const back = variant === 1 ? C.stone : 0x33335c;
        s.put({ roll: 0.32 }, () =>
          hull(
            s,
            { top: tone(back, 1.15), cut: 0.4 },
            [-0.1, -0.2, 0.05, 0.26],
            [0.02, -0.16, 0.07, 0.36],
            [0.09, -0.1, 0.05, 0.24],
          ),
        );
      },
      { angle: 0.2, motion: [bounce(0.012)] },
    ),
    ...twoLegs({ x: 0.11, h: 0.1, angle: 0.45 }, (s) =>
      s.at(0, -0.1, 0.05, () => s.block(0.17, 0.06, 0.24, C.orange, { bevel: 0.02 })),
    ),
  ],
});

const PARROT_EYES: Eyes = { x: 0.1, y: 0.13, z: 0.07, r: 0.05, turn: 0.9 };
/** sits; its wings flutter. Put it on a shoulder, a branch, a chest. */
export const parrot = model('parrot', {
  tags: ['animal', 'bird', 'pirate', 'jungle', 'island'],
  solid: { r: 0.15, h: 0.7 },
  tint: C.red,
  build: none,
  parts: [
    trunk((s, { tint }) => {
      column(
        s,
        { back: tint, front: tone(tint, 1.12), cut: 0.55 },
        [0.05, -0.06, 0.16, 0.16],
        [0.16, -0.02, 0.28, 0.27],
        [0.34, 0.02, 0.27, 0.26],
        [0.46, 0.03, 0.18, 0.18],
      );
      // a long tail in three colours
      s.put({ y: 0.14, z: -0.1, tilt: -2.55 }, () => {
        hull(s, { top: C.blue, cut: 0.3 }, [-0.02, 0.18, 0.12, 0.4], [0.03, 0.18, 0.1, 0.36]);
        s.at(0, 0.36, 0, () =>
          hull(
            s,
            { top: C.yellow, cut: 0.3 },
            [-0.018, 0.08, 0.09, 0.2],
            [0.026, 0.08, 0.07, 0.18],
          ),
        );
      });
      s.mirror(() => s.at(0.07, 0, 0.03, () => s.block(0.06, 0.09, 0.12, C.slate)));
    }, 0.01),
    ...head(
      [0, 0.44, 0.03],
      (s, { tint }) => {
        column(
          s,
          tint,
          [-0.04, 0, 0.2, 0.2],
          [0.05, 0.01, 0.27, 0.28],
          [0.17, 0.01, 0.26, 0.27],
          [0.25, 0, 0.14, 0.14],
        );
        s.mirror(() =>
          s.put({ x: 0.105, y: 0.1, z: 0.07, turn: 0.9 }, () =>
            lump(s, 0.17, 0.19, 0.07, C.white, 7),
          ),
        );
        // the hooked beak
        hull(
          s,
          C.yellow,
          [0.1, 0.1, 0.12, 0.13],
          [0.2, 0.09, 0.09, 0.11],
          [0.24, 0.02, 0.04, 0.06],
        );
        s.at(0, 0.02, 0.15, () => lump(s, 0.08, 0.06, 0.09, C.slate));
        for (const z of [0.04, -0.05])
          s.put({ y: 0.23, z, tilt: -0.5 - z * -4 }, () =>
            spike(s, 0.06, 0.15, 0.06, z > 0 ? C.yellow : tint),
          );
        eyes(s, PARROT_EYES);
      },
      (s) => lids(s, PARROT_EYES, C.white),
      [
        bounce(0.01),
        wag('z', 0.16),
        wag('y', 0.3, 0.25),
        { kind: 'sway', axis: 'y', angle: -0.3, period: SLOW_PERIOD, phase: 0.25 },
      ],
    ),
    ...wings(
      [0.12, 0.38, 0],
      (s, { tint }) => {
        s.put({ roll: 0.16, tilt: 0.3 }, () => {
          hull(
            s,
            { top: tone(tint, 0.86), cut: 0.4 },
            [-0.12, -0.06, 0.05, 0.18],
            [0.1, -0.06, 0.06, 0.2],
          );
          hull(
            s,
            { top: C.yellow, cut: 0.3 },
            [-0.13, -0.17, 0.05, 0.08],
            [0.08, -0.17, 0.06, 0.08],
          );
          hull(s, { top: C.blue, cut: 0.4 }, [-0.16, -0.32, 0.03, 0.16], [0.04, -0.28, 0.055, 0.2]);
        });
      },
      { angle: 0.14, period: WALK_PERIOD / 2, motion: [bounce(0.01)] },
    ),
  ],
});

const GULL_EYES: Eyes = { x: 0.085, y: 0.05, z: 0.08, r: 0.042, turn: 0.8 };
/** in flight, gliding with slow beats */
export const seagull = model('seagull', {
  tags: ['animal', 'bird', 'beach', 'harbour', 'sea', 'flies'],
  build: none,
  parts: [
    trunk(
      (s) => {
        hull(
          s,
          { top: C.white, belly: C.silver },
          [-0.36, 0.2, 0.06, 0.05],
          [-0.18, 0.17, 0.2, 0.18],
          [0.06, 0.16, 0.26, 0.25],
          [0.24, 0.19, 0.18, 0.19],
        );
        s.put({ y: 0.2, z: -0.28, tilt: -Math.PI / 2 }, () =>
          s.extrude(
            [
              [-0.07, 0],
              [0.07, 0],
              [0.16, 0.24],
              [-0.16, 0.24],
            ],
            0.03,
            C.white,
          ),
        );
        s.mirror(() =>
          s.put({ x: 0.05, y: 0.05, z: -0.12, tilt: 0.3 }, () =>
            s.block(0.04, 0.05, 0.16, C.orange),
          ),
        );
      },
      0,
      float(0.04, 0.5),
    ),
    ...head(
      [0, 0.22, 0.22],
      (s) => {
        hull(
          s,
          C.white,
          [-0.08, 0, 0.16, 0.16],
          [0.03, 0.03, 0.22, 0.21],
          [0.13, 0.02, 0.17, 0.16],
        );
        hull(
          s,
          { top: C.yellow, cut: 0.35 },
          [0.1, 0, 0.09, 0.08],
          [0.24, -0.01, 0.07, 0.07],
          [0.29, -0.03, 0.03, 0.05],
        );
        s.at(0, -0.045, 0.24, () => lump(s, 0.05, 0.03, 0.05, C.red));
        eyes(s, GULL_EYES);
      },
      (s) => lids(s, GULL_EYES, C.silver),
      [float(0.04, 0.5), wag('x', 0.08)],
    ),
    ...wings(
      [0.08, 0.24, 0.06],
      (s) => {
        const wing = (pts: [number, number][], y: number, c: Color) =>
          s.put({ y, tilt: -Math.PI / 2 }, () => s.extrude(pts, 0.035, c, { back: C.white }));
        wing(
          [
            [0, -0.13],
            [0.4, -0.15],
            [0.4, 0.13],
            [0, 0.12],
          ],
          0,
          C.stone,
        );
        s.put({ x: 0.4, roll: -0.22 }, () => {
          wing(
            [
              [0, -0.15],
              [0.34, -0.2],
              [0.34, 0],
              [0, 0.13],
            ],
            0,
            C.stone,
          );
          wing(
            [
              [0.33, -0.2],
              [0.58, -0.26],
              [0.33, 0],
            ],
            0.002,
            C.ink,
          );
        });
      },
      { angle: 0.38, period: SLOW_PERIOD / 2, motion: [float(0.04, 0.5)] },
    ),
  ],
});

const OWL_EYES: Eyes = { x: 0.105, y: 0.13, z: 0.165, r: 0.095, turn: 0.18 };
export const owl = model('owl', {
  tags: ['animal', 'bird', 'forest', 'night', 'halloween', 'wizard'],
  solid: { r: 0.2, h: 0.75 },
  variants: 2,
  build: none,
  parts: [
    trunk((s, { variant }) => {
      const [c, f] = variant ? [C.snow, C.white] : [0x8a5a3c, C.straw];
      column(
        s,
        { back: c, front: f, cut: 0.55 },
        [0.05, -0.02, 0.26, 0.24],
        [0.16, 0, 0.42, 0.36],
        [0.36, 0, 0.42, 0.36],
        [0.5, 0, 0.32, 0.28],
      );
      // a speckled chest
      for (const [x, y] of [
        [-0.08, 0.36],
        [0.08, 0.36],
        [0, 0.29],
        [-0.09, 0.22],
        [0.09, 0.22],
      ])
        s.put({ x, y, z: 0.183, roll: Math.PI }, () =>
          s.poly(
            [
              [-0.035, 0, 0.012],
              [0.035, 0, 0.012],
              [0, 0.06, 0.012],
            ],
            tone(c, variant ? 0.7 : 1),
          ),
        );
      s.mirror(() => s.at(0.09, 0, 0.08, () => s.block(0.11, 0.06, 0.16, C.orange)));
      s.put({ y: 0.12, z: -0.12, tilt: -2.2 }, () =>
        s.extrude(
          [
            [-0.09, 0],
            [0.09, 0],
            [0.11, 0.24],
            [-0.11, 0.24],
          ],
          0.05,
          tone(c, 0.8),
        ),
      );
    }, 0.008),
    ...head(
      [0, 0.48, 0],
      (s, { variant }) => {
        const [c, f] = variant ? [C.snow, C.white] : [0x8a5a3c, C.straw];
        column(
          s,
          c,
          [-0.03, 0, 0.36, 0.3],
          [0.05, 0, 0.44, 0.34],
          [0.22, 0, 0.42, 0.33],
          [0.3, 0, 0.28, 0.22],
        );
        s.mirror((side) => {
          s.put({ x: 0.105, y: 0.13, z: 0.135, turn: 0.18 * side }, () =>
            s.scaled([1, 1.05, 1], () => s.cyl(0.135, 0.04, f, { axis: 'z', sides: 9 })),
          );
          s.put({ x: 0.15, y: 0.24, z: 0.02, roll: -0.35 }, () => spike(s, 0.13, 0.18, 0.1, c, f));
        });
        s.put({ y: 0.09, z: 0.18, tilt: 2.4 }, () => spike(s, 0.08, 0.11, 0.07, C.orange));
        eyes(s, OWL_EYES, C.yellow, 0);
      },
      (s, { variant }) => lids(s, OWL_EYES, variant ? C.silver : 0xb07a48),
      [bounce(0.008), wag('y', 0.5)],
    ),
    ...wings(
      [0.19, 0.42, -0.02],
      (s, { variant }) =>
        s.put({ roll: 0.12 }, () =>
          hull(
            s,
            { top: variant ? C.silver : 0x6b4028, cut: 0.45 },
            [-0.13, -0.16, 0.04, 0.24],
            [0, -0.13, 0.08, 0.36],
            [0.1, -0.1, 0.05, 0.26],
          ),
        ),
      { angle: 0.1, period: WALK_PERIOD, motion: [bounce(0.008)] },
    ),
  ],
});

// ================================================================== the sea and its shore

const CRAB_EYES: Eyes = { x: 0.13, y: 0.5, z: 0.21, r: 0.06, turn: 0.1 };
/** legs of crabs and spiders in two groups that step in turn (they swing around the middle) */
const crawl = (
  draw: (s: Sculpt, c: { variant: number; tint: Color }, i: number, side: number) => void,
  n: number,
  angle = 0.16,
) =>
  [0, 1].map((group) => ({
    build: (s: Sculpt, c: { variant: number; tint: Color }) => {
      for (const side of [1, -1])
        for (let i = 0; i < n; i++)
          if ((i + (side > 0 ? 0 : 1)) % 2 === group)
            s.scaled([side, 1, 1], () => draw(s, c, i, side));
    },
    motion: [
      wag('y', group ? -angle : angle, 0, WALK_PERIOD),
      { kind: 'slide' as const, to: [0, 0.03, 0] as V3, period: WALK_PERIOD, phase: group / 2 },
    ],
  }));
export const crab = model('crab', {
  tags: ['animal', 'beach', 'island', 'water', 'walks'],
  solid: { r: 0.4, h: 0.45 },
  tint: 0xff5a3c,
  build: none,
  parts: [
    ...head(
      [0, 0, 0],
      (s, { tint }) => {
        hull(
          s,
          { top: tint, belly: C.bone },
          [-0.24, 0.22, 0.34, 0.16],
          [-0.1, 0.24, 0.66, 0.28],
          [0.1, 0.24, 0.68, 0.28],
          [0.22, 0.21, 0.46, 0.18],
        );
        s.mirror(() => {
          tube(s, tint, [0.035, 0.035], [0.1, 0.28, 0.16], [0.13, 0.48, 0.19]);
          s.at(0.19, 0.35, -0.02, () => lump(s, 0.12, 0.07, 0.12, tone(tint, 1.2)));
        });
        s.at(0, 0.365, -0.1, () => lump(s, 0.14, 0.06, 0.12, tone(tint, 1.2)));
        s.panel(0.16, 0.03, C.dark, { y: 0.2, z: 0.232 });
        eyes(s, CRAB_EYES, 'white', 0.1);
      },
      (s, { tint }) => lids(s, CRAB_EYES, tint),
      [bounce(0.02), wag('z', 0.05, 0, WALK_PERIOD)],
    ),
    ...([1, -1] as const).map((side) => ({
      at: [0.28 * side, 0.22, 0.14] as V3,
      build: (s: Sculpt, { tint }: { tint: Color }) =>
        s.scaled([side, 1, 1], () => {
          tube(s, tone(tint, 0.88), [0.05, 0.05], [0, 0, 0], [0.2, 0.06, 0.12], [0.2, 0.14, 0.28]);
          // the claw: a big and a small finger
          s.put({ x: 0.18, y: 0.18, z: 0.3, tilt: -0.5 }, () => {
            hull(
              s,
              { top: tint, belly: C.bone },
              [-0.04, 0, 0.12, 0.12],
              [0.08, 0.02, 0.27, 0.2],
              [0.2, 0.03, 0.24, 0.16],
            );
            s.put({ x: 0.06, y: 0.03, z: 0.17, turn: 0.12 }, () =>
              hull(s, tint, [0, 0, 0.13, 0.14], [0.13, 0, 0.1, 0.11], [0.24, 0, 0.03, 0.05]),
            );
            s.put({ x: -0.075, y: 0.02, z: 0.17, turn: 0.18 }, () =>
              hull(
                s,
                tone(tint, 1.15),
                [0, 0, 0.08, 0.11],
                [0.12, 0, 0.06, 0.08],
                [0.2, 0, 0.02, 0.04],
              ),
            );
          });
        }),
      motion: [
        bounce(0.02),
        wag('x', 0.22, side > 0 ? 0 : 0.5, WALK_PERIOD),
        wag('y', 0.14 * side, 0.25, WALK_PERIOD),
        {
          kind: 'sway' as const,
          axis: 'y' as const,
          angle: -0.14 * side,
          period: WALK_PERIOD,
          phase: 0.25,
        },
      ],
    })),
    ...crawl((s, { tint }, i) => {
      const z = 0.1 - i * 0.13;
      tube(
        s,
        tone(tint, 0.85),
        [0.045, 0.028],
        [0.28, 0.2, z],
        [0.48, 0.24, z * 1.6 - 0.02],
        [0.6, 0.02, z * 2.1 - 0.03],
      );
    }, 3),
  ],
});

const SEAL_EYES: Eyes = { x: 0.115, y: 0.13, z: 0.19, r: 0.055, turn: 0.45 };
/** 0 grey, 1 a white pup; with a ball on the nose: put a `ball` there */
export const seal = model('seal', {
  tags: ['animal', 'ice', 'snow', 'water', 'sea', 'circus'],
  solid: { w: 0.6, d: 1.1, h: 0.8 },
  variants: 2,
  build: none,
  parts: [
    trunk((s, { variant }) => {
      const c = variant ? C.snow : 0x75759c;
      hull(
        s,
        { top: c, belly: variant ? C.white : C.silver },
        [-0.66, 0.12, 0.14, 0.12],
        [-0.4, 0.17, 0.34, 0.28],
        [0, 0.25, 0.54, 0.46],
        [0.26, 0.38, 0.46, 0.5],
        [0.36, 0.48, 0.32, 0.38],
      );
      if (!variant)
        for (const [x, y, z] of [
          [0.12, 0.44, -0.08],
          [-0.1, 0.38, -0.22],
          [0.04, 0.53, 0.12],
        ])
          s.at(x, y, z, () => lump(s, 0.13, 0.05, 0.13, tone(c, 0.75)));
    }, 0.02),
    ...head(
      [0, 0.6, 0.3],
      (s, { variant }) => {
        const c = variant ? C.snow : 0x75759c;
        column(s, c, [-0.18, 0, 0.36, 0.34], [0, 0.04, 0.32, 0.3]);
        hull(
          s,
          c,
          [-0.1, 0.08, 0.24, 0.24],
          [0.04, 0.12, 0.33, 0.32],
          [0.18, 0.11, 0.29, 0.27],
          [0.22, 0.1, 0.18, 0.17],
        );
        s.mirror(() => s.at(0.06, 0.05, 0.22, () => lump(s, 0.14, 0.12, 0.13, C.white, 7)));
        s.at(0, 0.11, 0.27, () => lump(s, 0.08, 0.07, 0.06, C.ink));
        eyes(s, SEAL_EYES);
      },
      (s, { variant }) => lids(s, SEAL_EYES, variant ? C.silver : 0x75759c),
      [bounce(0.02), wag('x', 0.12, 0, WALK_PERIOD), wag('z', 0.1)],
    ),
    ...([1, -1] as const).map((side) => ({
      at: [0.22 * side, 0.22, 0.2] as V3,
      build: (s: Sculpt, { variant }: { variant: number }) =>
        s.scaled([side, 1, 1], () =>
          s.put({ roll: -0.55, turn: 0.4 }, () =>
            s.put({ tilt: -Math.PI / 2 }, () =>
              s.extrude(
                [
                  [0, -0.1],
                  [0.3, -0.16],
                  [0.42, -0.06],
                  [0.3, 0.08],
                  [0, 0.1],
                ],
                0.07,
                variant ? C.silver : 0x5f5f84,
              ),
            ),
          ),
        ),
      motion: wag('z', 0.3 * side, 0, WALK_PERIOD),
    })),
    tail(
      [0, 0.12, -0.62],
      (s, { variant }) =>
        s.mirror(() =>
          s.put({ turn: -0.35, tilt: -Math.PI / 2 }, () =>
            s.extrude(
              [
                [-0.05, 0.05],
                [0.07, 0.05],
                [0.2, -0.1],
                [0.13, 0.32],
                [0.02, 0.26],
              ].map(([x, y]): [number, number] => [x, y]),
              0.06,
              variant ? C.silver : 0x5f5f84,
            ),
          ),
        ),
      { axis: 'x', angle: 0.3 },
    ),
  ],
});

const DOLPHIN = { top: 0x5a7ad0, side: 0x7a9ae0, belly: C.white };
const DOLPHIN_EYES: Eyes = { x: 0.185, y: 0.0, z: 0.2, r: 0.045, turn: 1.25 };
export const dolphin = model('dolphin', {
  tags: ['animal', 'sea', 'water', 'swims', 'jumps', 'fish'],
  solid: { w: 0.5, d: 1.6, h: 0.7 },
  build: none,
  parts: [
    trunk(
      (s) => {
        hull(s, DOLPHIN, [-0.36, 0.42, 0.34, 0.38], [0, 0.42, 0.48, 0.5], [0.4, 0.42, 0.46, 0.48]);
        s.at(0, 0.64, -0.02, () =>
          s.turn(-Math.PI / 2, () =>
            s.extrude(
              [
                [-0.2, 0],
                [0.14, 0],
                [-0.1, 0.2],
                [-0.24, 0.27],
              ],
              0.06,
              DOLPHIN.top,
            ),
          ),
        );
        s.mirror(() =>
          s.put({ x: 0.2, y: 0.3, z: 0.24, turn: 0.5, roll: -0.5 }, () =>
            s.tilt(-Math.PI / 2, () =>
              s.extrude(
                [
                  [0, -0.1],
                  [0.26, -0.2],
                  [0.34, -0.18],
                  [0.16, 0.08],
                  [0, 0.1],
                ],
                0.05,
                DOLPHIN.top,
              ),
            ),
          ),
        );
      },
      0,
      float(0.03),
    ),
    ...head(
      [0, 0.42, 0.38],
      (s) => {
        hull(s, DOLPHIN, [0, 0, 0.46, 0.48], [0.18, 0.02, 0.4, 0.42], [0.32, 0, 0.26, 0.28]);
        hull(
          s,
          { ...DOLPHIN, side: DOLPHIN.top },
          [0.28, -0.05, 0.2, 0.15],
          [0.56, -0.08, 0.11, 0.08],
        );
        eyes(s, DOLPHIN_EYES);
      },
      (s) => lids(s, DOLPHIN_EYES, DOLPHIN.side),
      [float(0.03), wag('x', 0.08, 0.5, WALK_PERIOD)],
    ),
    {
      at: [0, 0.42, -0.34],
      build: (s) => {
        hull(s, DOLPHIN, [-0.62, 0.01, 0.07, 0.1], [-0.3, 0, 0.2, 0.24], [0.02, 0, 0.35, 0.39]);
        s.put({ z: -0.56, tilt: -Math.PI / 2 }, () =>
          s.extrude(
            [
              [0, 0],
              [0.32, -0.2],
              [0.3, -0.06],
              [0.1, 0.12],
              [-0.1, 0.12],
              [-0.3, -0.06],
              [-0.32, -0.2],
            ],
            0.05,
            DOLPHIN.top,
          ),
        );
      },
      motion: [float(0.03), wag('x', 0.32, 0, WALK_PERIOD)],
    },
  ],
});

const SHARK = { top: 0x5f7298, side: 0x72869e, belly: C.white };
const SHARK_EYES: Eyes = { x: 0.345, y: 0.12, z: 0.56, r: 0.095, turn: 0.95, tilt: 0.05 };
export const shark = model('shark', {
  tags: ['animal', 'sea', 'water', 'swims', 'enemy', 'fish'],
  solid: { w: 0.9, d: 2.6, h: 1.1 },
  build: none,
  parts: [
    ...head(
      [0, 0.6, 0],
      (s) => {
        hull(
          s,
          SHARK,
          [-0.5, 0, 0.56, 0.6],
          [0, 0, 0.84, 0.84],
          [0.5, 0.02, 0.76, 0.74],
          [0.86, 0.1, 0.5, 0.42],
          [1.06, 0.14, 0.26, 0.2],
        );
        // an open mouth with a row of teeth
        hull(
          s,
          { top: 0xa03050 },
          [0.3, -0.27, 0.68, 0.24],
          [0.56, -0.24, 0.6, 0.23],
          [0.82, -0.13, 0.44, 0.12],
        );
        hull(
          s,
          { top: C.white },
          [0.3, -0.37, 0.7, 0.12],
          [0.6, -0.36, 0.52, 0.1],
          [0.74, -0.34, 0.36, 0.08],
        );
        s.mirror(() => {
          for (const [x, z, k] of [
            [0.06, 0.84, 0],
            [0.17, 0.78, 0.4],
            [0.25, 0.66, 0.9],
            [0.3, 0.5, 1.1],
          ])
            s.put({ x, y: -0.12 - (0.84 - z) * 0.18, z, turn: k, roll: Math.PI }, () =>
              spike(s, 0.1, 0.13, 0.05, C.white),
            );
          for (const [x, z, k] of [
            [0.08, 0.68, 0.2],
            [0.2, 0.58, 0.8],
          ])
            s.put({ x, y: -0.32, z, turn: k }, () => spike(s, 0.09, 0.1, 0.05, C.white));
          for (const z of [0.16, 0.05, -0.06])
            s.put({ x: 0.425 - Math.abs(z) * 0.06, y: -0.06, z, turn: Math.PI / 2 }, () =>
              s.panel(0.04, 0.22, SHARK.top, { z: 0.008 }),
            );
          s.put({ x: 0.34, y: -0.2, z: 0.02, turn: 0.45, roll: -0.42 }, () =>
            s.tilt(-Math.PI / 2, () =>
              s.extrude(
                [
                  [0, -0.18],
                  [0.5, -0.4],
                  [0.62, -0.36],
                  [0.34, 0.06],
                  [0, 0.18],
                ],
                0.08,
                SHARK.top,
                { back: C.silver },
              ),
            ),
          );
        });
        s.at(0, 0.38, -0.12, () =>
          s.turn(-Math.PI / 2, () =>
            s.extrude(
              [
                [-0.3, 0],
                [0.26, 0],
                [-0.1, 0.44],
                [-0.26, 0.52],
              ],
              0.09,
              SHARK.top,
            ),
          ),
        );
        eyes(s, SHARK_EYES, 'white', -0.2);
      },
      (s) => lids(s, SHARK_EYES, SHARK.top),
      [float(0.03), wag('y', -0.08, 0, WALK_PERIOD)],
    ),
    {
      at: [0, 0.6, -0.46],
      build: (s) => {
        hull(s, SHARK, [-0.86, 0.04, 0.1, 0.16], [-0.44, 0.02, 0.3, 0.34], [0.03, 0, 0.58, 0.62]);
        s.at(0, 0.04, -0.78, () =>
          s.turn(-Math.PI / 2, () =>
            s.extrude(
              [
                [-0.1, -0.08],
                [0.06, 0.08],
                [-0.34, 0.6],
                [-0.5, 0.6],
                [-0.24, 0.02],
                [-0.42, -0.34],
                [-0.3, -0.36],
              ],
              0.08,
              SHARK.top,
            ),
          ),
        );
      },
      motion: [float(0.03), wag('y', 0.36, 0, WALK_PERIOD)],
    },
  ],
});

/** Only the fin, cutting through the water (y = 0: the surface): somebody is down there. */
export const sharkFin = model('shark-fin', {
  tags: ['sea', 'water', 'swims', 'danger', 'enemy'],
  build(s) {
    // foam on the water and a bow wave to both sides
    const lie = (pts: [number, number][], y: number, c: Color) =>
      s.poly(
        pts.map(([x, z]) => [x, y, z]),
        rgb(c),
      );
    lie(
      [
        [0, 0.56],
        [0.2, 0.34],
        [0.3, -0.1],
        [0.2, -0.5],
        [0, -0.62],
        [-0.2, -0.5],
        [-0.3, -0.1],
        [-0.2, 0.34],
      ],
      0.012,
      C.foam,
    );
    s.mirror(() =>
      lie(
        [
          [0, 0.66],
          [0.46, -0.3],
          [0.3, -0.24],
          [0, 0.46],
        ],
        0.026,
        C.white,
      ),
    );
  },
  parts: [
    {
      build: (s) =>
        s.turn(-Math.PI / 2, () =>
          s.extrude(
            [
              [-0.34, -0.05],
              [0.38, -0.05],
              [0.28, 0.12],
              [-0.02, 0.5],
              [-0.26, 0.64],
              [-0.2, 0.3],
            ],
            0.12,
            SHARK.top,
            { side: 0x8296b0, back: SHARK.top },
          ),
        ),
      motion: [
        { kind: 'bob', height: 0.04, period: WALK_PERIOD },
        wag('y', 0.14, 0, WALK_PERIOD),
        wag('z', 0.08),
      ],
    },
  ],
});

type Fish = { top: Color; belly: Color; fin: Color; band?: Color; k: V3 };
const FISH: readonly Fish[] = [
  { top: C.orange, belly: 0xffc07a, fin: 0xff7a2a, band: C.white, k: [1, 1, 1] },
  { top: C.blue, belly: C.navy, fin: C.yellow, k: [0.8, 1.2, 0.95] },
  { top: 0x5fb8a8, belly: C.white, fin: 0x3f8a88, k: [0.85, 0.75, 1.35] },
  { top: C.violet, belly: C.pink, fin: C.yellow, band: C.yellow, k: [0.7, 1.45, 0.9] },
];
const FISH_EYES: Eyes = { x: 0.105, y: 0.05, z: 0.17, r: 0.055, turn: 1.05 };
/** 0 orange with white bands, 1 blue and yellow, 2 a trout, 3 a tall reef fish */
export const fish = model('fish', {
  tags: ['animal', 'sea', 'water', 'reef', 'pond', 'swims', 'food'],
  variants: 4,
  build: none,
  parts: [
    ...head(
      [0, 0.24, 0],
      (s, { variant }) => {
        const { top, belly, fin, band, k } = FISH[variant];
        s.scaled(k, () => {
          hull(
            s,
            { top, belly },
            [-0.2, 0, 0.1, 0.16],
            [-0.06, 0, 0.21, 0.32],
            [0.1, 0, 0.24, 0.34],
            [0.22, -0.01, 0.17, 0.22],
            [0.28, -0.02, 0.09, 0.1],
          );
          if (band !== undefined) {
            hull(s, band, [0.03, 0, 0.243, 0.347], [0.1, 0, 0.252, 0.352]);
            hull(s, band, [-0.14, 0, 0.17, 0.25], [-0.08, 0, 0.215, 0.315]);
          }
          s.turn(-Math.PI / 2, () => {
            s.at(0, 0.13, 0, () =>
              s.extrude(
                [
                  [-0.16, 0],
                  [0.12, 0],
                  [0.02, 0.13],
                  [-0.18, 0.15],
                ],
                0.04,
                fin,
              ),
            );
            s.at(0, -0.13, 0, () =>
              s.extrude(
                [
                  [-0.12, 0],
                  [0.04, 0],
                  [-0.04, -0.09],
                  [-0.15, -0.1],
                ],
                0.04,
                fin,
              ),
            );
          });
          s.mirror(() =>
            s.put({ x: 0.115, y: -0.05, z: 0.05, turn: 1 }, () =>
              s.extrude(
                [
                  [0, -0.04],
                  [-0.15, -0.09],
                  [-0.15, 0.05],
                  [0, 0.05],
                ].map(([x, y]): [number, number] => [-x, y]),
                0.03,
                fin,
              ),
            ),
          );
          eyes(s, FISH_EYES, 'white', 0);
        });
      },
      undefined,
      [float(0.03), wag('y', -0.12, 0, WALK_PERIOD / 2)],
    ),
    {
      at: [0, 0.24, -0.14],
      build: (s, { variant }) => {
        const { top, fin, k } = FISH[variant];
        s.scaled(k, () => {
          hull(s, top, [-0.12, 0, 0.05, 0.09], [0.02, 0, 0.13, 0.2]);
          s.turn(-Math.PI / 2, () =>
            s.extrude(
              [
                [-0.08, -0.04],
                [-0.08, 0.04],
                [-0.28, 0.19],
                [-0.22, 0],
                [-0.28, -0.19],
              ],
              0.04,
              fin,
            ),
          );
        });
      },
      motion: [float(0.03), wag('y', 0.45, 0, WALK_PERIOD / 2)],
    },
  ],
});

const OCTO_EYES: Eyes = { x: 0.15, y: 0.5, z: 0.29, r: 0.09, turn: 0.35 };
export const octopus = model('octopus', {
  tags: ['animal', 'sea', 'water', 'reef', 'enemy', 'walks'],
  solid: { r: 0.4, h: 0.9 },
  tint: 0xe0559a,
  build: none,
  parts: [
    ...head(
      [0, 0.1, 0],
      (s, { tint }) => {
        column(
          s,
          tint,
          [0.04, 0, 0.44, 0.44],
          [0.2, 0, 0.62, 0.6],
          [0.38, 0, 0.58, 0.56],
          [0.52, -0.02, 0.66, 0.64],
          [0.72, -0.05, 0.62, 0.62],
          [0.88, -0.09, 0.38, 0.4],
        );
        for (const [x, y, z, r] of [
          [0.12, 0.85, 0.08, 0.13],
          [-0.16, 0.78, 0.14, 0.1],
          [0, 0.72, -0.34, 0.14],
        ])
          s.at(x, y, z, () => lump(s, r, r * 0.8, r, tone(tint, 1.25)));
        s.at(0, 0.3, 0.3, () => lump(s, 0.13, 0.1, 0.12, tone(tint, 0.7)));
        eyes(s, OCTO_EYES, 'white');
      },
      (s, { tint }) => lids(s, OCTO_EYES, tint),
      [float(0.03), wag('z', 0.05)],
    ),
    // eight arms in four pairs
    ...[0, 1, 2, 3].map((i) => ({
      at: [Math.sin((i * TAU) / 4) * 0.18, 0.26, Math.cos((i * TAU) / 4) * 0.18] as V3,
      build: (s: Sculpt, { tint }: { tint: Color }) => {
        for (const a of [-0.4, 0.4])
          s.turn((i * TAU) / 4 + a, () => {
            tube(
              s,
              a < 0 ? tint : tone(tint, 0.9),
              [0.1, 0.045],
              [0, 0, 0],
              [0, -0.13, 0.16],
              [0, -0.2, 0.34],
              [0, -0.16, 0.5],
              [0.06, -0.06, 0.58],
            );
            s.at(0, -0.12, 0.555, () => lump(s, 0.06, 0.07, 0.05, 0xffc0d8, 5, 3));
          });
      },
      motion: [
        { kind: 'slide' as const, to: [0, 0.04, 0] as V3, period: SLOW_PERIOD, phase: i / 4 },
        wag(i % 2 ? 'z' : 'x', 0.16 * (i === 1 || i === 2 ? 1 : -1), i / 4),
      ],
    })),
  ],
});

/** It glows in the dark. */
export const jellyfish = model('jellyfish', {
  tags: ['animal', 'sea', 'water', 'reef', 'swims', 'night', 'glow', 'alien'],
  tint: 0xc08aff,
  build: none,
  parts: [
    {
      at: [0, 0.62, 0],
      build: (s, { tint }) => {
        s.lathe(
          [
            [0.34, -0.06],
            [0.37, 0.04],
            [0.31, 0.2],
            [0.17, 0.32],
            [0, 0.36],
          ],
          [tone(tint, 1.2), tint, tone(tint, 1.1), tone(tint, 1.2)],
          { sides: 10, base: tone(tint, 0.8) },
        );
        s.glow(() => {
          s.ring(
            5,
            0,
            () =>
              s.put({ y: 0.12, z: 0.352, tilt: -0.35 }, () =>
                lump(s, 0.09, 0.1, 0.05, 0xf0d8ff, 6, 4),
              ),
            0.3,
          );
          s.ring(
            10,
            0.345,
            () => s.at(0, -0.05, 0, () => lump(s, 0.07, 0.07, 0.07, 0xf0d8ff, 4, 2)),
            0.3,
          );
        });
      },
      motion: [float(0.06), { kind: 'pulse', amount: 0.09, period: WALK_PERIOD }],
    },
    ...[0, 1, 2].map((i) => ({
      at: [Math.sin((i * TAU) / 3) * 0.15, 0.6, Math.cos((i * TAU) / 3) * 0.15] as V3,
      build: (s: Sculpt, { tint }: { tint: Color }) => {
        tube(
          s,
          tone(tint, 1.15),
          [0.055, 0.03],
          [0, 0, 0],
          [0.04, -0.2, 0.02],
          [-0.03, -0.38, -0.02],
          [0.03, -0.54, 0],
        );
        s.at(0.1, 0, 0.05, () =>
          tube(
            s,
            tone(tint, 0.85),
            [0.035, 0.025],
            [0, 0, 0],
            [-0.03, -0.18, 0],
            [0.03, -0.34, 0.03],
          ),
        );
      },
      motion: [float(0.06), wag('x', 0.2, 0.25 + i * 0.33), wag('z', 0.16, i * 0.33)],
    })),
  ],
});

// ================================================================== insects and other small folk

const BEE_EYES: Eyes = { x: 0.1, y: 0.05, z: 0.1, r: 0.05, turn: 0.55 };
export const bee = model('bee', {
  tags: ['animal', 'insect', 'garden', 'meadow', 'flies', 'enemy'],
  build: none,
  parts: [
    trunk(
      (s) => {
        hull(s, C.dark, [-0.42, 0.18, 0, 0], [-0.3, 0.19, 0.1, 0.1]);
        hull(s, C.yellow, [-0.31, 0.19, 0.16, 0.16], [-0.2, 0.21, 0.29, 0.29]);
        hull(s, C.dark, [-0.2, 0.21, 0.29, 0.29], [-0.1, 0.22, 0.34, 0.34]);
        hull(s, C.yellow, [-0.1, 0.22, 0.34, 0.34], [0.02, 0.23, 0.35, 0.34]);
        hull(s, C.dark, [0.02, 0.23, 0.34, 0.33], [0.11, 0.24, 0.31, 0.3]);
        hull(s, C.gold, [0.11, 0.24, 0.29, 0.29], [0.2, 0.25, 0.24, 0.25]);
        s.mirror(() => {
          for (const z of [-0.02, 0.1])
            s.put({ x: 0.08, y: 0.03, z, tilt: 0.4 }, () => s.block(0.04, 0.1, 0.04, C.dark));
        });
      },
      0,
      float(0.05),
    ),
    ...head(
      [0, 0.27, 0.2],
      (s) => {
        hull(s, C.yellow, [-0.04, 0, 0.2, 0.2], [0.05, 0.01, 0.28, 0.26], [0.13, 0, 0.18, 0.17]);
        s.mirror(() => {
          tube(
            s,
            C.dark,
            [0.018, 0.018],
            [0.05, 0.11, 0.06],
            [0.07, 0.23, 0.1],
            [0.11, 0.28, 0.17],
          );
          s.at(0.11, 0.28, 0.17, () => lump(s, 0.06, 0.06, 0.06, C.dark));
        });
        s.panel(0.07, 0.02, C.woodDark, { y: -0.055, z: 0.142 });
        eyes(s, BEE_EYES);
      },
      (s) => lids(s, BEE_EYES, C.gold),
      [float(0.05), wag('z', 0.08)],
    ),
    ...wings(
      [0.06, 0.4, 0.02],
      (s) => {
        for (const [a, l, k] of [
          [0.35, 0.36, 1],
          [-0.35, 0.26, 0.92],
        ])
          s.put({ turn: a, roll: 0.25 }, () =>
            s.put({ tilt: -Math.PI / 2 }, () =>
              s.extrude(
                [
                  [0, -0.03],
                  [l * 0.6, -0.11],
                  [l, -0.05],
                  [l, 0.06],
                  [l * 0.6, 0.11],
                  [0, 0.04],
                ],
                0.02,
                tone(C.ice, k),
                { back: tone(C.ice, 0.9) },
              ),
            ),
          );
      },
      { angle: 0.5, period: WALK_PERIOD / 4, motion: [float(0.05)] },
    ),
  ],
});

const FLUTTER_EYES: Eyes = { x: 0.055, y: 0.06, z: 0.045, r: 0.035, turn: 0.5 };
export const butterfly = model('butterfly', {
  tags: ['animal', 'insect', 'garden', 'meadow', 'flies', 'fairy'],
  tint: C.pink,
  build: none,
  parts: [
    trunk(
      (s) => {
        hull(
          s,
          C.dark,
          [-0.24, 0.25, 0.03, 0.03],
          [-0.08, 0.3, 0.09, 0.09],
          [0.1, 0.32, 0.1, 0.1],
          [0.16, 0.32, 0.06, 0.06],
        );
      },
      0,
      float(0.06, 0.25),
    ),
    ...head(
      [0, 0.32, 0.17],
      (s) => {
        s.at(0, 0.04, 0, () => lump(s, 0.16, 0.15, 0.14, 0x4a3a5c, 7));
        s.mirror(() => {
          tube(
            s,
            C.dark,
            [0.014, 0.014],
            [0.03, 0.1, 0.02],
            [0.07, 0.22, 0.09],
            [0.13, 0.26, 0.12],
          );
          s.at(0.13, 0.26, 0.12, () => lump(s, 0.05, 0.05, 0.05, C.yellow));
        });
        eyes(s, FLUTTER_EYES, 'white', 0);
      },
      undefined,
      [float(0.06, 0.25)],
    ),
    ...wings(
      [0.03, 0.33, 0.03],
      (s, { tint }) =>
        s.put({ tilt: -Math.PI / 2, roll: 0.0 }, () => {
          const wing = (pts: [number, number][], k: number, z: number, c: Color) =>
            s.at(0, 0, z, () =>
              s.extrude(
                pts.map(([x, y]): [number, number] => [x * k, y * k]),
                k < 1 ? 0.05 : 0.025,
                c,
                { back: c },
              ),
            );
          const fore: [number, number][] = [
            [0, 0.02],
            [0.18, -0.02],
            [0.46, 0.1],
            [0.5, 0.28],
            [0.36, 0.38],
            [0.14, 0.26],
          ].map(([x, y]) => [x, -y]);
          const hind: [number, number][] = [
            [0, 0],
            [0.2, -0.02],
            [0.38, 0.1],
            [0.32, 0.3],
            [0.18, 0.34],
            [0.04, 0.16],
          ];
          // flat pieces on the ground of the tilted frame: +y is backwards
          wing(fore, 1, 0, C.dark);
          wing(hind, 1, -0.02, C.dark);
          s.at(0.045, 0.0, 0, () => {
            wing(fore, 0.78, 0, tint);
            wing(hind, 0.74, -0.02, tone(tint, 0.82));
            for (const [x, y, r] of [
              [0.29, -0.2, 0.055],
              [0.2, 0.13, 0.05],
            ])
              for (const z of [0.034, -0.054])
                s.put({ x, y, z, tilt: z > 0 ? 0 : Math.PI }, () =>
                  s.disc(r, C.white, { sides: 6 }),
                );
          });
        }),
      { angle: 0.85, period: WALK_PERIOD / 2, motion: [float(0.06, 0.25)] },
    ),
  ],
});

const SPIDER: readonly [Color, Color][] = [
  [0x4a3a78, C.pink],
  [0x7a5238, C.straw],
  [0x2f4a4a, C.green],
];
const SPIDER_EYES: Eyes = { x: 0.1, y: 0.05, z: 0.15, r: 0.075, turn: 0.35 };
/** 0 dark violet, 1 a brown house spider, 2 poison green stripes */
export const spider = model('spider', {
  tags: ['animal', 'insect', 'cave', 'halloween', 'walks', 'enemy'],
  solid: { r: 0.35, h: 0.6 },
  variants: 3,
  build: none,
  parts: [
    trunk((s, { variant }) => {
      const [c, mark] = SPIDER[variant];
      s.at(0, 0.42, -0.26, () => {
        s.tilt(-0.2, () =>
          hull(
            s,
            c,
            [-0.32, -0.02, 0.12, 0.14],
            [-0.22, 0, 0.38, 0.36],
            [0, 0, 0.48, 0.44],
            [0.18, -0.03, 0.32, 0.3],
            [0.24, -0.04, 0.16, 0.16],
          ),
        );
        s.put({ y: 0.22, z: -0.04, tilt: -0.2 }, () => {
          for (const [z, w] of [
            [-0.12, 0.12],
            [0, 0.2],
            [0.12, 0.12],
          ])
            hull(s, mark, [z - 0.035, 0, w, 0.04], [z + 0.035, 0, w * 0.8, 0.04]);
        });
      });
    }, 0.02),
    ...head(
      [0, 0.36, 0.06],
      (s, { variant }) => {
        const c = tone(SPIDER[variant][0], 1.15);
        hull(
          s,
          c,
          [-0.08, 0, 0.2, 0.2],
          [0.04, 0.02, 0.36, 0.28],
          [0.17, 0.01, 0.3, 0.22],
          [0.2, 0, 0.2, 0.14],
        );
        s.mirror(() => {
          s.put({ x: 0.05, y: -0.08, z: 0.18, roll: Math.PI, tilt: 0.3 }, () =>
            spike(s, 0.05, 0.1, 0.05, C.white),
          );
          s.put({ x: 0.17, y: 0.13, z: 0.08, turn: 0.6 }, () => eye(s, 0.035, 'white'));
        });
        eyes(s, SPIDER_EYES, 'white', 0.2);
      },
      (s, { variant }) => lids(s, SPIDER_EYES, SPIDER[variant][0]),
    ),
    ...crawl(
      (s, { variant }, i) => {
        const a = 0.62 - i * 0.62;
        s.put({ y: 0.36, z: 0.04, turn: -a }, () =>
          tube(
            s,
            tone(SPIDER[variant][0], 0.9),
            [0.04, 0.02],
            [0.1, 0, 0],
            [0.38, 0.26, 0],
            [0.56, 0.12, 0],
            [0.68, -0.35, 0],
          ),
        );
      },
      4,
      0.2,
    ),
  ],
});

const BAT_EYES: Eyes = { x: 0.085, y: 0.03, z: 0.14, r: 0.05, turn: 0.25 };
/** a bat's body and head around the origin (also for the swarm) */
function batBody(s: Sculpt, c: Color) {
  hull(
    s,
    { top: c, belly: tone(c, 1.35) },
    [-0.2, -0.05, 0.1, 0.12],
    [-0.06, -0.02, 0.26, 0.26],
    [0.08, 0.01, 0.31, 0.29],
    [0.16, 0.01, 0.2, 0.19],
  );
  s.mirror(() => {
    s.put({ x: 0.095, y: 0.12, z: 0.05, roll: -0.25 }, () =>
      spike(s, 0.15, 0.22, 0.08, c, 0xd08ab0),
    );
    s.put({ x: 0.035, y: -0.05, z: 0.165, roll: Math.PI }, () =>
      spike(s, 0.04, 0.07, 0.03, C.white),
    );
  });
}
/** one bat wing along +x: three fingers with skin between them */
function batWing(s: Sculpt, c: Color, k = 1) {
  s.scaled(k, () =>
    s.tilt(-Math.PI / 2, () => {
      s.extrude(
        [
          [0, -0.1],
          [0.28, -0.24],
          [0.62, -0.16],
          [0.7, 0.08],
          [0.5, 0.02],
          [0.42, 0.16],
          [0.26, 0.06],
          [0.16, 0.18],
          [0, 0.1],
        ],
        0.025,
        c,
        { back: c },
      );
      s.at(0, 0, 0, () => s.beam([0, -0.1, 0], [0.28, -0.24, 0], 0.045, tone(c, 0.7)));
      s.beam([0.28, -0.24, 0], [0.62, -0.16, 0], 0.045, tone(c, 0.7));
    }),
  );
}
const BAT = 0x5a4590;
export const bat = model('bat', {
  tags: ['animal', 'cave', 'halloween', 'night', 'flies', 'enemy'],
  build: none,
  parts: [
    ...head(
      [0, 0.3, 0],
      (s) => {
        batBody(s, BAT);
        eyes(s, BAT_EYES, C.yellow, 0.1);
      },
      (s) => lids(s, BAT_EYES, BAT),
      [{ kind: 'bob', height: 0.05, period: WALK_PERIOD / 2, phase: 0.5 }],
    ),
    ...wings([0.1, 0.32, -0.02], (s) => batWing(s, 0x7a5cb8), {
      angle: 0.7,
      motion: [{ kind: 'bob', height: 0.05, period: WALK_PERIOD / 2, phase: 0.5 }],
    }),
  ],
});

// ================================================================== a long time ago

const RAPTOR = [
  { c: 0x4fa884, stripe: 0x2a5f6a, belly: 0xe8e0a0 },
  { c: 0xe08a3c, stripe: 0x8a3a3a, belly: C.bone },
] as const;
const RAPTOR_EYES: Eyes = { x: 0.145, y: 0.13, z: 0.2, r: 0.065, turn: 0.75 };
export const raptor = model('raptor', {
  tags: ['animal', 'dinosaur', 'jungle', 'walks', 'enemy', 'fast'],
  solid: { w: 0.5, d: 1.3, h: 1.5 },
  variants: 2,
  build: none,
  parts: [
    trunk((s, { variant }) => {
      const { c, stripe, belly } = RAPTOR[variant];
      hull(
        s,
        { top: c, belly },
        [-0.42, 0.88, 0.28, 0.32],
        [-0.24, 0.88, 0.46, 0.5],
        [0.12, 0.92, 0.44, 0.48],
        [0.36, 1.04, 0.3, 0.36],
        [0.44, 1.12, 0.2, 0.26],
      );
      for (const [z, w] of [
        [-0.24, 0.3],
        [-0.06, 0.32],
        [0.12, 0.3],
      ])
        hull(s, stripe, [z - 0.04, 1.0, w + 0.18, 0.28], [z + 0.04, 1.005, w + 0.18, 0.28]);
      // small arms with claws
      s.mirror(() => {
        tube(
          s,
          tone(c, 0.9),
          [0.05, 0.035],
          [0.18, 0.9, 0.3],
          [0.24, 0.76, 0.36],
          [0.2, 0.74, 0.52],
        );
        s.put({ x: 0.2, y: 0.74, z: 0.51, tilt: 1.9 }, () => spike(s, 0.08, 0.1, 0.05, C.bone));
      });
    }, 0.03),
    ...head(
      [0, 1.12, 0.38],
      (s, { variant }) => {
        const { c, stripe, belly } = RAPTOR[variant];
        s.tilt(0.5, () =>
          column(s, { back: c, front: belly }, [-0.1, 0, 0.26, 0.32], [0.3, 0, 0.18, 0.22]),
        );
        hull(
          s,
          { top: c, side: c, belly },
          [0.0, 0.32, 0.2, 0.22],
          [0.12, 0.33, 0.3, 0.3],
          [0.28, 0.32, 0.27, 0.25],
          [0.56, 0.26, 0.2, 0.15],
          [0.6, 0.25, 0.12, 0.1],
        );
        hull(s, { top: 0xc0506a, side: belly }, [0.18, 0.17, 0.2, 0.09], [0.53, 0.13, 0.14, 0.06]);
        s.mirror(() => {
          for (const z of [0.32, 0.42, 0.52])
            s.put(
              { x: 0.115 - (z - 0.3) * 0.12, y: 0.215 - (z - 0.3) * 0.08, z, roll: Math.PI },
              () => spike(s, 0.05, 0.07, 0.04, C.white),
            );
          s.at(0.05, 0.31, 0.575, () => s.disc(0.02, C.ink, { z: 0.02, sides: 5 }));
        });
        for (const [y, z, k] of [
          [0.46, 0.1, -0.6],
          [0.4, 0, -0.9],
        ])
          s.put({ y, z, tilt: k }, () => spike(s, 0.1, 0.2, 0.08, stripe));
        s.at(0, 0.24, 0, () => eyes(s, RAPTOR_EYES, C.yellow));
      },
      (s, { variant }) => s.at(0, 0.24, 0, () => lids(s, RAPTOR_EYES, RAPTOR[variant].c)),
      [bounce(0.03), wag('x', 0.09, 0, WALK_PERIOD / 2)],
    ),
    ...twoLegs({ x: 0.2, h: 0.84, z: -0.1, angle: 0.55 }, (s, { variant }) => {
      const { c } = RAPTOR[variant];
      s.tilt(0.25, () =>
        column(s, c, [-0.36, 0.02, 0.15, 0.18], [-0.1, 0.02, 0.22, 0.32], [0.1, 0, 0.16, 0.26]),
      );
      tube(s, tone(c, 0.85), [0.075, 0.05], [0, -0.32, -0.05], [0, -0.5, -0.16], [0, -0.79, 0]);
      s.at(0, -0.84, 0.08, () => s.block(0.16, 0.07, 0.26, tone(c, 0.75)));
      s.mirror(() =>
        s.put({ x: 0.045, y: -0.82, z: 0.2, tilt: 1.7 }, () => spike(s, 0.06, 0.1, 0.05, C.bone)),
      );
    }),
    tail(
      [0, 0.92, -0.36],
      (s, { variant }) => {
        const { c, stripe, belly } = RAPTOR[variant];
        hull(
          s,
          { top: c, belly },
          [-1.02, 0.2, 0, 0],
          [-0.5, 0.08, 0.14, 0.15],
          [0.02, -0.04, 0.27, 0.31],
        );
        for (const z of [-0.18, -0.4, -0.62])
          hull(
            s,
            stripe,
            [z - 0.04, 0.045 - z * 0.12, 0.2 + z * 0.21, 0.22 + z * 0.22],
            [z + 0.04, 0.035 - z * 0.12, 0.225 + z * 0.21, 0.25 + z * 0.22],
          );
      },
      { angle: 0.3, bob: 0.03 },
    ),
  ],
});

const LONG = { top: 0x6a9ad0, side: 0x7aaad8, belly: 0xe0e0f0 };
const LONG_EYES: Eyes = { x: 0.2, y: 0.13, z: 0.2, r: 0.08, turn: 0.8 };
/** a gentle giant with a neck like a crane */
export const longNeck = model('long-neck', {
  tags: ['animal', 'dinosaur', 'jungle', 'walks', 'big', 'landmark'],
  solid: { w: 1.3, d: 2.6, h: 2 },
  build: none,
  parts: [
    trunk((s) => {
      hull(
        s,
        LONG,
        [-1.2, 1.36, 0.6, 0.62],
        [-0.86, 1.4, 1.12, 1.1],
        [0, 1.46, 1.4, 1.36],
        [0.7, 1.52, 1.12, 1.14],
        [1.0, 1.62, 0.66, 0.74],
      );
      s.mirror(() => {
        for (const [x, y, z, r] of [
          [0.42, 2, 0.1, 0.3],
          [0.36, 1.92, -0.5, 0.24],
          [0.4, 1.96, 0.56, 0.2],
        ])
          s.put({ x, y, z, roll: -0.75 }, () => lump(s, r, 0.05, r, 0x4a72b0, 7));
      });
    }, 0.03),
    ...head(
      [0, 1.72, 0.8],
      (s) => {
        tube(
          s,
          LONG.top,
          [0.36, 0.17],
          [0, -0.1, -0.1],
          [0, 0.4, 0.3],
          [0, 1.1, 0.52],
          [0, 1.7, 0.56],
          [0, 1.96, 0.66],
        );
        for (const [y, z] of [
          [0.46, 0.0],
          [0.84, 0.18],
          [1.2, 0.27],
          [1.55, 0.33],
        ])
          s.put({ y, z, tilt: -1 }, () => spike(s, 0.14, 0.18, 0.14, 0x4a72b0));
        s.at(0, 2, 0.56, () => {
          hull(
            s,
            LONG,
            [-0.14, 0, 0.26, 0.26],
            [0.06, 0.05, 0.42, 0.4],
            [0.3, 0.02, 0.38, 0.33],
            [0.5, -0.03, 0.34, 0.24],
            [0.56, -0.03, 0.24, 0.16],
          );
          s.mirror(() => s.disc(0.03, C.ink, { x: 0.07, y: 0.0, z: 0.572, sides: 6 }));
          s.panel(0.2, 0.025, 0x3f5f9a, { y: -0.085, z: 0.572 });
          eyes(s, LONG_EYES);
        });
      },
      (s) => s.at(0, 2, 0.56, () => lids(s, LONG_EYES, LONG.top)),
      [bounce(0.03), wag('x', 0.05, 0, WALK_PERIOD), wag('z', 0.03)],
    ),
    ...fourLegs({ x: 0.4, h: 1.1, front: 0.6, back: -0.7, angle: 0.28 }, (s) => {
      paw(s, 1.1, 0.19, LONG.top, { foot: 0x4a72b0, toe: 0.2, top: 0.25, footH: 0.14 });
      for (const x of [-0.11, 0, 0.11])
        s.at(x, -1.05, 0.225, () => lump(s, 0.08, 0.08, 0.06, C.bone));
    }),
    tail(
      [0, 1.4, -1.06],
      (s) => {
        hull(
          s,
          LONG,
          [-1.9, -0.5, 0, 0],
          [-1.3, -0.5, 0.16, 0.16],
          [-0.6, -0.24, 0.34, 0.34],
          [0.02, 0, 0.62, 0.64],
        );
      },
      { angle: 0.24, bob: 0.03 },
    ),
  ],
});

// ================================================================== monsters

const SLIME_EYES: Eyes = { x: 0.16, y: 0.3, z: 0.36, r: 0.1, turn: 0.35 };
/** 0 a slime, 1 the king with a crown, 2 a cube with somebody's bone inside; `scale` makes small and big ones */
export const slime = model('slime', {
  tags: ['monster', 'enemy', 'cave', 'dungeon', 'hops', 'alien'],
  solid: { r: 0.4, h: 0.7 },
  tint: 0x5fd86a,
  variants: 3,
  build: none,
  parts: head(
    [0, 0, 0],
    (s, { tint, variant }) => {
      const light = tone(tint, 1.25);
      if (variant === 2)
        hull(
          s,
          { top: light, side: tint, cut: 0.2 },
          [-0.36, 0.34, 0.64, 0.6],
          [-0.3, 0.35, 0.76, 0.7],
          [0.34, 0.35, 0.76, 0.7],
          [0.4, 0.34, 0.64, 0.6],
        );
      else {
        s.lathe(
          [
            [0.45, 0],
            [0.5, 0.08],
            [0.46, 0.27],
            [0.37, 0.43],
            [0.22, 0.55],
            [0.1, 0.63],
            [0.05, 0.71],
            [0, 0.75],
          ],
          [tone(tint, 0.85), tint, tint, tone(tint, 1.12), light, light, light],
          { sides: 10 },
        );
        // drops at its foot
        s.ring(3, 0.47, (i) => lump(s, 0.22, 0.12, 0.16 - i * 0.02, tone(tint, 0.9), 6, 4), 0.9);
      }
      // a wet shine
      if (variant !== 2)
        s.put({ x: -0.22, y: 0.5, z: 0.2, turn: -0.8, tilt: -0.8 }, () =>
          lump(s, 0.17, 0.1, 0.05, C.white),
        );
      else s.put({ x: -0.22, y: 0.58, z: 0.402 }, () => s.block(0.16, 0.05, 0.02, C.white));
      const z = variant === 2 ? 0.05 : 0;
      s.at(0, 0, z, () => {
        eyes(s, SLIME_EYES, 'white', 0.1);
        s.put(
          { y: 0.15, z: variant === 2 ? 0.412 : 0.478, tilt: variant === 2 ? 0 : -0.16 },
          () => {
            s.scaled([1.5, 0.8, 1], () => s.disc(0.07, C.ink, { sides: 8 }));
            s.panel(0.09, 0.03, C.coral, { y: -0.05, z: 0.008 });
          },
        );
      });
      if (variant === 1)
        s.put({ y: 0.6, roll: 0.12 }, () => {
          s.cyl(0.19, 0.1, C.yellow, { top: 0.22, sides: 8 });
          s.ring(5, 0.18, () => s.at(0, 0.09, 0, () => spike(s, 0.13, 0.16, 0.07, C.yellow)));
          s.glow(() => s.at(0, 0.06, 0.2, () => lump(s, 0.08, 0.08, 0.05, C.pink)));
        });
      if (variant === 2)
        s.put({ y: 0.72, x: 0.1, z: -0.1, roll: 0.9, turn: 0.4 }, () => {
          s.cyl(0.035, 0.3, C.bone, { sides: 6 });
          for (const x of [-0.04, 0.04]) s.at(x, 0.31, 0, () => lump(s, 0.09, 0.09, 0.08, C.bone));
        });
    },
    (s, { tint, variant }) => s.at(0, 0, variant === 2 ? 0.05 : 0, () => lids(s, SLIME_EYES, tint)),
    [hop(0.3), { kind: 'pulse', amount: 0.08, period: WALK_PERIOD, phase: 0.5 }],
  ),
});

const GHOST_EYES: Eyes = { x: 0.13, y: 0.98, z: 0.29, r: 0.085, turn: 0.3 };
/** 0 friendly, 1 it wants to scare you, 2 under a bed sheet; it hovers over the ground */
export const ghost = model('ghost', {
  tags: ['monster', 'enemy', 'halloween', 'night', 'flies', 'spooky'],
  solid: { r: 0.35, h: 1.4 },
  tint: C.white,
  variants: 3,
  build: none,
  parts: [
    ...head(
      [0, 0, 0],
      (s, { tint, variant }) => {
        const dim = tone(tint, 0.86);
        s.lathe(
          [
            [0.4, 0.34],
            [0.37, 0.6],
            [0.35, 0.9],
            [0.29, 1.12],
            [0.17, 1.27],
            [0, 1.32],
          ],
          [dim, tone(tint, 0.95), tint, tint, tint],
          { sides: 10, base: C.lilac },
        );
        // the ragged hem
        s.ring(5, 0.27, () =>
          s.put({ y: 0.36, roll: Math.PI }, () => spike(s, 0.26, 0.26, 0.24, dim)),
        );
        if (variant === 1) {
          s.mirror(() =>
            s.put({ x: 0.13, y: 1.07, z: 0.31, roll: -0.35, turn: 0.3 }, () =>
              s.block(0.2, 0.06, 0.05, C.ink),
            ),
          );
          s.glow(() => eyes(s, GHOST_EYES, C.red, 0.1));
          s.at(0, 0.78, 0.352, () => {
            s.scaled([1.3, 1, 1], () => s.disc(0.12, C.ink, { sides: 9 }));
            for (const x of [-0.07, 0.07])
              s.put({ x, y: 0.09, z: 0.01, roll: Math.PI }, () =>
                spike(s, 0.07, 0.1, 0.03, C.white),
              );
          });
        } else {
          eyes(s, GHOST_EYES);
          s.at(0, 0.8, 0.352, () => s.disc(0.055, C.ink, { sides: 8 }));
          s.mirror(() =>
            s.put({ x: 0.215, y: 0.84, z: 0.29, turn: 0.6 }, () =>
              s.scaled([1.4, 0.8, 1], () => s.disc(0.05, 0xffa0c0, { sides: 7, z: 0.012 })),
            ),
          );
        }
        if (variant === 2)
          s.at(0, 1.3, 0, () =>
            s.put({ roll: 0.15 }, () => {
              s.cyl(0.24, 0.04, C.ink, { sides: 9 });
              s.at(0, 0.03, 0, () => s.cyl(0.15, 0.2, C.dark, { sides: 9 }));
              s.at(0, 0.05, 0, () => s.cyl(0.158, 0.05, C.violet, { sides: 9 }));
            }),
          );
      },
      (s, { tint, variant }) => {
        if (variant !== 1) lids(s, GHOST_EYES, tint);
      },
      [float(0.08), wag('z', 0.05, 0.2)],
    ),
    ...([1, -1] as const).map((side) => ({
      at: [0.32 * side, 0.92, 0.06] as V3,
      build: (s: Sculpt, { tint, variant }: { tint: Color; variant: number }) =>
        s.scaled([side, 1, 1], () =>
          s.put({ roll: variant === 1 ? 1.1 : -0.35, tilt: -0.5 }, () =>
            hull(
              s,
              tone(tint, 0.94),
              [-0.08, 0, 0.16, 0.16],
              [0.14, 0, 0.17, 0.17],
              [0.27, 0.01, 0.09, 0.1],
            ),
          ),
        ),
      motion: [float(0.08), wag('z', 0.05, 0.2), wag('x', 0.35, side > 0 ? 0 : 0.3)],
    })),
  ],
});

type Rags = { skin: Color; shirt: Color; pants: Color };
/** A zombie's shape: torn clothes, arms stretched out, one eye bigger than the other, a tongue. */
const zombie = (o: {
  k: number;
  rags: readonly Rags[];
  eye: Color;
  stride: number;
  /** the upper body: broader (1: the walker) */
  wide?: number;
  lean?: number;
  sway: number;
  extra?: (s: Sculpt, variant: number, skin: Color) => void;
  belly?: (s: Sculpt, variant: number) => void;
}) => {
  const w = o.wide ?? 1;
  const lean = o.lean ?? 0.08;
  const small: Eyes = { x: 0.115, y: 0.3, z: 0.262, r: 0.075, turn: 0.12 };
  return figure({
    k: o.k,
    stride: o.stride,
    reach: 0.16,
    sway: o.sway,
    hip: 0.13 * w,
    shoulder: 0.29 * w,
    torso: (s, { variant }) => {
      const { skin, shirt, pants } = o.rags[variant];
      column(s, pants, [0.48, 0, 0.4 * w, 0.28 * w], [0.62, 0, 0.43 * w, 0.31 * w]);
      s.put({ y: 0.58, tilt: lean }, () => {
        column(
          s,
          { back: tone(shirt, 0.92), front: shirt },
          [0, 0, 0.45 * w, 0.32 * w],
          [0.36, 0, 0.55 * w, 0.36 * w],
          [0.52, 0, 0.5 * w, 0.32 * w],
          [0.58, 0, 0.26 * w, 0.22],
        );
        // the torn hem, a hole with skin behind it, a patch
        s.ring(
          6,
          0.17 * w,
          (i) =>
            s.put({ y: 0.03, roll: Math.PI }, () =>
              spike(s, 0.2 * w, 0.1 + (i % 3) * 0.035, 0.1, tone(shirt, 0.88)),
            ),
          0.3,
        );
        s.put({ x: -0.13 * w, y: 0.17, z: 0.172 * w, tilt: 0.05 }, () =>
          s.poly(
            [
              [-0.05, -0.03, 0.01],
              [0.06, -0.05, 0.01],
              [0.04, 0.05, 0.01],
              [-0.04, 0.06, 0.01],
            ],
            rgb(skin),
          ),
        );
        o.belly?.(s, variant);
      });
    },
    head: (s, { variant }) => {
      const { skin } = o.rags[variant];
      const hair = tone(skin, 0.45);
      s.put({ z: 0.05 + lean * 0.5, y: 0.02 }, () => {
        hull(
          s,
          { top: skin, belly: tone(skin, 0.75), cut: 0.35 },
          [-0.24, 0.27, 0.42, 0.4],
          [-0.16, 0.28, 0.56, 0.52],
          [0.17, 0.28, 0.56, 0.52],
          [0.25, 0.26, 0.48, 0.44],
        );
        // dark sockets, one big eye and a small one
        s.at(small.x, small.y, 0.246, () => lump(s, 0.23, 0.23, 0.05, tone(skin, 0.6), 7));
        s.at(-small.x, small.y, 0.246, () => lump(s, 0.18, 0.18, 0.05, tone(skin, 0.6), 7));
        s.at(small.x, small.y, 0.262, () => eye(s, 0.085, C.white, { x: -0.15, y: 0.1 }));
        s.at(-small.x, small.y, 0.262, () => eye(s, 0.06, o.eye, { x: 0.1, y: -0.1 }));
        // a crooked mouth, one tooth, the tongue out
        s.put({ y: 0.1, z: 0.256, roll: 0.1 }, () => {
          s.panel(0.27, 0.085, 0x3a1c34);
          s.panel(0.05, 0.05, C.bone, { x: -0.07, y: 0.035, z: 0.012 });
          s.put({ x: 0.06, y: 0.045, tilt: 0.25 }, () =>
            s.block(0.08, 0.02, 0.1, C.coral, { z: 0.04 }),
          );
        });
        s.mirror(() => s.at(0.29, 0.26, -0.02, () => lump(s, 0.08, 0.15, 0.13, tone(skin, 0.9))));
        if (o.extra) o.extra(s, variant, skin);
        else
          for (const [x, r] of [
            [-0.08, 0.3],
            [0.04, -0.1],
            [0.12, -0.5],
          ])
            s.put({ x, y: 0.52, z: 0, roll: r }, () => spike(s, 0.12, 0.17, 0.12, hair));
      });
    },
    shut: (s, { variant }) => {
      const { skin } = o.rags[variant];
      s.put({ z: 0.05 + lean * 0.5, y: 0.02 }, () => lids(s, { ...small, r: 0.082 }, skin));
    },
    leg: (s, { variant }, side) => {
      const { skin, pants } = o.rags[variant];
      column(
        s,
        { back: pants, cut: 0.35 },
        [-0.4, 0, 0.17 * w, 0.18 * w],
        [0.04, 0, 0.21 * w, 0.23 * w],
      );
      s.ring(4, 0.05 * w, () =>
        s.put({ y: -0.38, roll: Math.PI }, () => spike(s, 0.14 * w, 0.09, 0.1, tone(pants, 0.9))),
      );
      column(s, skin, [-0.5, 0, 0.13 * w, 0.13 * w], [-0.36, 0, 0.13 * w, 0.13 * w]);
      // one shoe is lost
      s.at(0, -0.56, 0.05, () =>
        s.block(0.18 * w, side > 0 ? 0.13 : 0.08, 0.3, side > 0 ? C.dark : skin, { bevel: 0.03 }),
      );
    },
    arm: (s, { variant }, side) => {
      const { skin, shirt } = o.rags[variant];
      // stretched out to the front, one higher than the other
      s.put({ tilt: side > 0 ? 0.05 : -0.14, x: 0.03 * w }, () => {
        hull(
          s,
          { top: shirt, cut: 0.35 },
          [-0.1, -0.02, 0.19 * w, 0.2 * w],
          [0.18, 0, 0.18 * w, 0.18 * w],
        );
        for (const x of [-0.05, 0.05])
          s.put({ x: x * w, y: -0.03, z: 0.17, tilt: Math.PI / 2 }, () =>
            spike(s, 0.1 * w, 0.09, 0.16 * w, tone(shirt, 0.9)),
          );
        hull(
          s,
          { top: skin, cut: 0.35 },
          [0.1, 0, 0.125 * w, 0.125 * w],
          [0.44, 0, 0.13 * w, 0.12 * w],
        );
        s.put({ z: 0.44, tilt: 0.25 }, () => {
          hull(
            s,
            { top: skin, cut: 0.35 },
            [-0.02, 0, 0.16 * w, 0.1 * w],
            [0.09, 0, 0.17 * w, 0.09 * w],
          );
          for (const x of [-0.055, 0, 0.055])
            s.at(x * w, 0, 0.13, () =>
              s.block(0.04 * w, 0.045, 0.1, tone(skin, 0.9), { y: -0.03 }),
            );
        });
      });
    },
  });
};

/** 0 the classic one, 1 a cook, 2 from the office with a tie. All three zombies have the colours of Hordenalarm. */
export const zombieWalker = model('zombie-walker', {
  tags: ['monster', 'enemy', 'zombie', 'halloween', 'walks', 'horde'],
  solid: { r: 0.3, h: 1.8 },
  variants: 3,
  build: none,
  parts: zombie({
    k: 1,
    stride: 0.38,
    sway: 0.07,
    eye: 0xff6a5a,
    rags: [
      { skin: 0x8fbf6a, shirt: 0x4f6a9a, pants: 0x3f3a50 },
      { skin: 0x9ac47a, shirt: C.white, pants: 0x4f6a9a },
      { skin: 0x7fb070, shirt: 0xc9bfe8, pants: C.dark },
    ],
    extra: (s, variant, skin) => {
      if (variant === 1)
        s.put({ y: 0.5, x: 0.04, roll: -0.15 }, () => {
          s.cyl(0.23, 0.14, C.white, { sides: 9 });
          s.at(0, 0.13, 0, () =>
            s.lathe(
              [
                [0.22, 0],
                [0.33, 0.1],
                [0.3, 0.2],
                [0.14, 0.27],
              ],
              C.snow,
              { sides: 9 },
            ),
          );
        });
      else
        for (const [x, r] of [
          [-0.1, 0.35],
          [0.02, 0],
          [0.13, -0.5],
        ])
          s.put({ x, y: 0.51, z: 0.02, roll: r }, () =>
            spike(s, 0.15, 0.2, 0.15, tone(skin, 0.42)),
          );
    },
    belly: (s, variant) => {
      if (variant === 1) s.at(0, 0.05, 0.172, () => s.panel(0.3, 0.36, C.silver, { z: 0.012 }));
      if (variant === 2)
        s.put({ y: 0.55, z: 0.17, tilt: 0.1, roll: Math.PI + 0.12 }, () =>
          s.extrude(
            [
              [-0.03, 0],
              [0.03, 0],
              [0.06, 0.3],
              [0, 0.37],
              [-0.06, 0.3],
            ],
            0.03,
            C.red,
          ),
        );
    },
  }),
});

/** thin and quick, leaning forward, with a sweatband: play it faster than the others */
export const zombieRunner = model('zombie-runner', {
  tags: ['monster', 'enemy', 'zombie', 'halloween', 'walks', 'fast', 'horde'],
  solid: { r: 0.28, h: 1.6 },
  variants: 2,
  build: none,
  parts: zombie({
    k: 0.9,
    stride: 0.85,
    wide: 0.86,
    lean: 0.34,
    sway: 0.05,
    eye: 0xffe14d,
    rags: [
      { skin: 0xb0c88a, shirt: 0xa03a3a, pants: 0x33283f },
      { skin: 0xa0d0a0, shirt: C.orange, pants: C.navy },
    ],
    extra: (s, variant, skin) => {
      const band = variant ? C.cyan : C.white;
      hull(
        s,
        { top: band, belly: band, cut: 0.35 },
        [-0.17, 0.44, 0.585, 0.09],
        [0.18, 0.44, 0.585, 0.09],
        [0.262, 0.43, 0.5, 0.09],
      );
      s.at(0, 0.44, -0.2, () => {
        for (const r of [-0.5, 0.5])
          s.put({ roll: Math.PI + r, tilt: 0.5 }, () => spike(s, 0.1, 0.28, 0.05, band));
      });
      for (const z of [-0.12, 0.02, 0.14])
        s.put({ y: 0.53, z, tilt: -0.5 }, () => spike(s, 0.12, 0.2, 0.14, tone(skin, 0.42)));
    },
    belly: (s) => s.at(0, 0.2, 0.156, () => s.panel(0.2, 0.22, C.bone, { z: 0.02 })),
  }),
});

/** big, slow, with braces over a round belly */
export const zombieBrute = model('zombie-brute', {
  tags: ['monster', 'enemy', 'zombie', 'halloween', 'walks', 'big', 'horde', 'boss'],
  solid: { r: 0.5, h: 2.3 },
  variants: 2,
  build: none,
  parts: zombie({
    k: 1.28,
    stride: 0.32,
    wide: 1.5,
    sway: 0.09,
    eye: 0xff6a5a,
    rags: [
      { skin: 0x6f9a6a, shirt: 0x5a4a7a, pants: 0x3f3048 },
      { skin: 0x7a9a90, shirt: C.rust, pants: 0x3f3a50 },
    ],
    extra: (s, _, skin) => {
      // a bandage on the head, tusks
      s.put({ x: 0.13, y: 0.5, z: 0.08, roll: -0.25, turn: 0.3 }, () => {
        s.block(0.26, 0.05, 0.1, C.bone);
        s.turn(Math.PI / 2, () => s.block(0.26, 0.06, 0.1, C.silver));
      });
      s.mirror(() =>
        s.put({ x: 0.13, y: 0.1, z: 0.265 }, () => spike(s, 0.07, 0.13, 0.05, C.bone)),
      );
      s.at(0, 0.415, 0.23, () => s.block(0.44, 0.07, 0.07, tone(skin, 0.8)));
    },
    belly: (s, variant) => {
      s.at(0, 0.17, 0.12, () => lump(s, 0.66, 0.5, 0.5, variant ? C.rust : 0x5a4a7a, 9, 6));
      s.mirror(() => {
        tube(
          s,
          C.woodDark,
          [0.04, 0.04],
          [0.22, 0.02, 0.33],
          [0.25, 0.3, 0.33],
          [0.24, 0.55, 0.17],
          [0.22, 0.56, -0.16],
        );
        s.at(0.23, 0.05, 0.36, () => s.block(0.09, 0.09, 0.04, C.yellow));
      });
    },
  }),
});

const SKULL: Eyes = { x: 0.12, y: 0.3, z: 0.215, r: 0.085, turn: 0.15 };
/** 0 bare bones, 1 a warrior with helmet, sword and shield */
export const skeleton = model('skeleton', {
  tags: ['monster', 'enemy', 'halloween', 'dungeon', 'pirate', 'walks'],
  solid: { r: 0.28, h: 1.7 },
  variants: 2,
  build: none,
  parts: figure({
    stride: 0.55,
    reach: 0.5,
    shoulder: 0.27,
    hip: 0.12,
    torso: (s) => {
      const c = C.bone;
      column(s, c, [0.5, 0, 0.3, 0.16], [0.6, 0, 0.36, 0.2], [0.66, 0, 0.16, 0.12]);
      s.at(0, 0.6, -0.03, () => s.cyl(0.05, 0.54, tone(c, 0.9), { sides: 6 }));
      // three pairs of ribs as hoops
      for (const [y, w] of [
        [0.76, 0.32],
        [0.87, 0.4],
        [0.98, 0.42],
      ])
        column(s, { back: c, cut: 0.45 }, [y, 0, w, 0.24], [y + 0.065, 0, w, 0.24]);
      column(s, 0x4a3a5c, [0.74, 0, 0.26, 0.19], [1.0, 0, 0.32, 0.19]);
      s.at(0, 1.07, 0, () => s.beam([-0.29, 0, 0], [0.29, 0, 0], 0.075, c));
    },
    head: (s, { variant }) => {
      const c = C.bone;
      hull(
        s,
        { top: c, cut: 0.45 },
        [-0.24, 0.33, 0.36, 0.34],
        [-0.14, 0.34, 0.5, 0.46],
        [0.14, 0.34, 0.5, 0.44],
        [0.22, 0.3, 0.42, 0.34],
      );
      hull(s, { top: c, cut: 0.3 }, [0.0, 0.09, 0.28, 0.12], [0.19, 0.09, 0.3, 0.14]);
      for (const x of [-0.09, -0.03, 0.03, 0.09])
        s.panel(0.016, 0.1, C.dark, { x, y: 0.04, z: 0.202 });
      // hollow eyes with a spark in them
      s.mirror(() => {
        s.put({ x: 0.115, y: 0.31, z: 0.222 }, () =>
          s.scaled([1, 1.1, 1], () => s.disc(0.085, C.ink, { sides: 8, z: 0.01 })),
        );
        s.glow(() => s.at(0.105, 0.31, 0.222, () => s.disc(0.028, C.cyan, { sides: 5, z: 0.026 })));
      });
      s.at(0, 0.19, 0.225, () =>
        s.poly(
          [
            [-0.035, 0, 0.008],
            [0.035, 0, 0.008],
            [0, 0.07, 0.008],
          ],
          rgb(C.ink),
        ),
      );
      if (!variant) return;
      s.at(0, 0.42, -0.02, () => {
        s.dome(0.3, C.steel, { sides: 9, rings: 3, squash: 0.75 });
        s.at(0, -0.02, 0, () => s.cyl(0.315, 0.07, C.gold, { sides: 9 }));
        s.mirror(() =>
          tube(s, C.bone, [0.06, 0.015], [0.27, 0.08, 0], [0.42, 0.14, 0], [0.46, 0.32, 0]),
        );
      });
    },
    shut: (s) =>
      s.mirror(() =>
        s.put({ x: 0.115, y: 0.31, z: 0.25 }, () => s.disc(0.05, C.ink, { sides: 6 })),
      ),
    leg: (s) => {
      const c = C.bone;
      s.at(0, -0.26, 0, () => s.cyl(0.045, 0.28, c, { sides: 6 }));
      s.at(0, -0.27, 0, () => lump(s, 0.13, 0.12, 0.13, c));
      s.at(0, -0.52, 0, () => s.cyl(0.04, 0.26, c, { sides: 6 }));
      s.at(0, -0.56, 0.05, () => s.block(0.13, 0.07, 0.26, c, { bevel: 0.02 }));
    },
    arm: (s, { variant }, side) => {
      const c = C.bone;
      s.at(0.05, 0, 0, () => {
        lump(s, 0.13, 0.13, 0.13, c);
        tube(s, c, [0.042, 0.038], [0, 0, 0], [0.04, -0.24, -0.01]);
        s.at(0.04, -0.25, -0.01, () => lump(s, 0.11, 0.11, 0.11, c));
        tube(s, c, [0.038, 0.036], [0.04, -0.25, -0.01], [0.03, -0.42, 0.14]);
        s.at(0.03, -0.45, 0.17, () => lump(s, 0.12, 0.12, 0.12, c));
        if (!variant) return;
        if (side < 0) s.put({ x: 0.03, y: -0.45, z: 0.17, tilt: 0.9 }, () => sword(s));
        else
          s.put({ x: 0.1, y: -0.36, z: 0.2, turn: 0.35 }, () =>
            s.at(0, 0, 0.03, () => {
              s.cyl(0.27, 0.05, C.wood, { axis: 'z', sides: 9, cap: C.wood });
              s.at(0, 0, 0.03, () => s.cyl(0.1, 0.07, C.steel, { axis: 'z', top: 0.05, sides: 7 }));
            }),
          );
      });
    },
  }),
});

/** a short sword, its grip at the origin, the blade up */
function sword(s: Sculpt, steel: Color = C.silver, hilt: Color = C.gold) {
  s.at(0, -0.1, 0, () => s.block(0.05, 0.2, 0.05, C.woodDark));
  s.at(0, -0.14, 0, () => lump(s, 0.08, 0.08, 0.08, hilt));
  s.at(0, 0.09, 0, () => s.block(0.26, 0.05, 0.07, hilt));
  s.at(0, 0.14, 0, () =>
    s.extrude(
      [
        [-0.05, 0],
        [0.05, 0],
        [0.05, 0.56],
        [0, 0.68],
        [-0.05, 0.56],
      ],
      0.03,
      steel,
      { side: C.white },
    ),
  );
}

const MUMMY_EYES: Eyes = { x: 0.11, y: 0.31, z: 0.235, r: 0.07, turn: 0.1 };
export const mummy = model('mummy', {
  tags: ['monster', 'enemy', 'desert', 'halloween', 'dungeon', 'walks'],
  solid: { r: 0.3, h: 1.8 },
  build: none,
  parts: [
    ...figure({
      stride: 0.36,
      reach: 0.2,
      sway: 0.08,
      torso: (s) =>
        wraps(s, 6, [0.5, 0.36, 0.28], [0.62, 0.44, 0.31], [0.92, 0.52, 0.34], [1.08, 0.42, 0.28]),
      head: (s) => {
        wraps(s, 6, [-0.02, 0.3, 0.28], [0.1, 0.46, 0.42], [0.42, 0.48, 0.44], [0.56, 0.3, 0.3]);
        s.at(0, 0.53, 0, () => lump(s, 0.32, 0.16, 0.32, C.bone, 8));
        // the slit it looks through
        s.at(0, 0.25, 0.2, () => s.block(0.36, 0.14, 0.05, C.ink));
        s.glow(() =>
          s.mirror(() =>
            s.at(MUMMY_EYES.x - 0.02, MUMMY_EYES.y + 0.005, 0.24, () =>
              s.disc(0.045, C.yellow, { sides: 7 }),
            ),
          ),
        );
        s.put({ x: -0.2, y: 0.12, z: 0.12, roll: Math.PI + 0.3 }, () =>
          spike(s, 0.1, 0.3, 0.04, 0xd8ccb0),
        );
      },
      shut: (s) => s.at(0, 0.25, 0.215, () => s.block(0.35, 0.13, 0.05, tone(C.bone, 0.85))),
      leg: (s) => {
        wraps(s, 4, [-0.52, 0.16, 0.17], [0.04, 0.2, 0.22]);
        s.at(0, -0.56, 0.05, () => s.block(0.17, 0.1, 0.28, tone(C.bone, 0.86), { bevel: 0.03 }));
      },
      arm: (s, _, side) =>
        s.put({ tilt: Math.PI + 1.35 - (side > 0 ? 0 : 0.25), x: 0.02 }, () => {
          s.tilt(Math.PI, () => wraps(s, 4, [-0.08, 0.16, 0.17], [0.44, 0.13, 0.13]));
          s.at(0, -0.5, 0, () => lump(s, 0.17, 0.18, 0.13, tone(C.bone, 0.9)));
        }),
    }),
    // a loose end flutters behind
    {
      at: [0.1, 0.86, -0.17],
      build: (s) =>
        s.sheet(
          [
            [-0.05, -0.5, -0.34],
            [0.05, -0.46, -0.36],
            [0.05, 0, 0],
            [-0.05, 0.02, 0],
          ],
          C.bone,
        ),
      motion: [bounce(0.02), wag('x', 0.25, 0, WALK_PERIOD), wag('z', 0.2, 0.25, WALK_PERIOD)],
    },
  ],
});

/** bandages: `n` bands of two shades around slabs [y, width, depth], each a little askew */
function wraps(s: Sculpt, n: number, ...slabs: [number, number, number][]) {
  const [y0, y1] = [slabs[0][0], slabs[slabs.length - 1][0]];
  const at = (y: number) => {
    let i = 0;
    while (i + 2 < slabs.length && y > slabs[i + 1][0]) i++;
    const [a, b] = [slabs[i], slabs[i + 1]];
    const k = (y - a[0]) / (b[0] - a[0]);
    return [a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  };
  column(s, 0x6a5a78, ...slabs.map(([y, w, d]): Slab => [y, 0, w * 0.93, d * 0.93]));
  for (let i = 0; i < n; i++) {
    const [a, b] = [y0 + ((y1 - y0) * (i + 0.04)) / n, y0 + ((y1 - y0) * (i + 0.9)) / n];
    const [p, q] = [at(a), at(b)];
    s.put({ y: (a + b) / 2, roll: i % 2 ? 0.07 : -0.05 }, () =>
      column(
        s,
        tone(C.bone, i % 2 ? 0.86 : 1),
        [(a - b) / 2, 0, p[0], p[1]],
        [(b - a) / 2, 0, q[0], q[1]],
      ),
    );
  }
}

const SWARM: readonly [x: number, y: number, z: number, turn: number, phase: number][] = [
  [0, 0.3, 0.45, 0, 0.25],
  [0.62, 0.8, 0.05, -0.25, 0.5],
  [-0.62, 0.6, -0.1, 0.3, 0.75],
  [0.05, 1.25, -0.45, 0.1, 0],
];
/** four at once, flapping out of step: one opponent, or a cloud in the distance */
export const batSwarm = model('bat-swarm', {
  tags: ['monster', 'enemy', 'cave', 'halloween', 'night', 'flies', 'swarm'],
  build: none,
  parts: SWARM.flatMap(([x, y, z, turn, phase], i): ModelPart[] => {
    const up: Motion = { kind: 'bob', height: 0.05, period: WALK_PERIOD / 2, phase: phase + 0.25 };
    const c = tone(BAT, 1 - i * 0.07);
    return [
      {
        at: [x, y, z],
        build: (s) =>
          s.put({ turn, scale: 0.85 }, () => {
            batBody(s, c);
            s.glow(() =>
              s.mirror(() => s.at(0.07, 0.04, 0.168, () => s.disc(0.038, C.yellow, { sides: 6 }))),
            );
          }),
        motion: up,
      },
      ...([1, -1] as const).map((side): ModelPart => ({
        at: [x + Math.cos(turn) * 0.08 * side, y + 0.02, z - Math.sin(turn) * 0.08 * side],
        build: (s) => s.turn(turn, () => s.scaled([side, 1, 1], () => batWing(s, 0x7a5cb8, 0.72))),
        motion: [
          up,
          { kind: 'sway', axis: 'z', angle: 0.7 * side, period: WALK_PERIOD / 2, phase },
        ],
      })),
    ];
  }),
});

/** a big eye on two small wings; `tint` is the iris */
export const eyeballMonster = model('eyeball-monster', {
  tags: ['monster', 'enemy', 'cave', 'dungeon', 'flies', 'alien', 'halloween'],
  solid: { r: 0.4, h: 1.2 },
  tint: C.teal,
  build: none,
  parts: [
    ...head(
      [0, 0.72, 0],
      (s, { tint }) => {
        const skin = 0xb0508a;
        s.ball(0.4, C.white, { sides: 10, rings: 7 });
        // the lids lie around the eye, open in front
        s.tilt(-Math.PI / 2, () =>
          s.lathe(
            [
              [0.36, -0.12],
              [0.425, 0.0],
              [0.4, 0.17],
              [0.25, 0.34],
              [0, 0.42],
            ].map(([r, y]): [number, number] => [r, y]),
            [tone(skin, 1.15), skin, tone(skin, 0.9), tone(skin, 0.8)],
            { sides: 10, base: false },
          ),
        );
        s.at(0, 0.0, 0.33, () => {
          s.cyl(0.2, 0.055, tone(tint, 0.6), { axis: 'z', top: 0.17, sides: 9 });
          s.disc(0.14, tint, { sides: 9, z: 0.065 });
          s.scaled([0.55, 1.2, 1], () => s.disc(0.09, C.ink, { sides: 7, z: 0.075 }));
          s.disc(0.04, C.white, { sides: 5, x: -0.06, y: 0.08, z: 0.09 });
        });
        // horns, and nerves hanging from the back
        s.mirror(() =>
          s.put({ x: 0.2, y: 0.33, z: -0.06, roll: -0.45 }, () =>
            spike(s, 0.13, 0.22, 0.12, C.bone),
          ),
        );
        for (const [x, z, h] of [
          [0, -0.12, 0.34],
          [0.14, -0.05, 0.24],
          [-0.14, -0.05, 0.27],
        ])
          tube(
            s,
            tone(skin, 0.85),
            [0.055, 0.02],
            [x, -0.33, z],
            [x * 1.2, -0.36 - h * 0.5, z - 0.06],
            [x * 1.1, -0.36 - h, z + 0.03],
          );
      },
      (s) => {
        const skin = 0xb0508a;
        s.tilt(Math.PI / 2, () =>
          s.lathe(
            [
              [0.43, 0.04],
              [0.43, 0.2],
              [0.31, 0.4],
              [0, 0.47],
            ],
            [skin, tone(skin, 1.1), tone(skin, 1.15)],
            { sides: 10, base: false },
          ),
        );
        s.at(0, -0.03, 0.45, () => s.block(0.36, 0.035, 0.03, C.ink));
      },
      [float(0.07), wag('y', 0.22, 0.2), wag('x', 0.08)],
    ),
    ...wings([0.34, 0.82, -0.1], (s) => batWing(s, 0xc86aa0, 0.62), {
      angle: 0.6,
      motion: [float(0.07)],
    }),
  ],
});

/** a hungry flower in its bed: does not walk, but snaps */
export const plantMonster = model('plant-monster', {
  tags: ['monster', 'enemy', 'plant', 'jungle', 'garden', 'swamp', 'trap'],
  solid: { r: 0.45, h: 1.7 },
  tint: C.violet,
  build(s) {
    s.scaled([1, 0.5, 1], () => s.dome(0.45, C.dirt, { sides: 9, rings: 2 }));
    // big leaves around the root
    s.ring(
      5,
      0.16,
      (i) =>
        s.put({ y: 0.16, tilt: 0.3 + (i % 2) * 0.12 }, () => {
          const [a, b] = i % 2 ? [C.leaf, C.moss] : [C.grass, C.leaf];
          s.poly(
            [
              [0, 0, 0],
              [0.18, 0.12, 0.26],
              [0, 0.1, 0.62],
            ],
            rgb(a),
          );
          s.poly(
            [
              [0, 0, 0],
              [0, 0.1, 0.62],
              [-0.18, 0.12, 0.26],
            ],
            tone(a, 0.86),
          );
          s.poly(
            [
              [0, 0, 0],
              [0, 0.1, 0.62],
              [0.18, 0.12, 0.26],
            ],
            rgb(b),
          );
          s.poly(
            [
              [0, 0, 0],
              [-0.18, 0.12, 0.26],
              [0, 0.1, 0.62],
            ],
            tone(b, 0.86),
          );
        }),
      0.4,
    );
  },
  parts: [
    // stem and head sway together around the root
    ...['lower', 'upper'].map((jaw): ModelPart => ({
      at: [0, 0.18, 0],
      build(s, { tint }) {
        const inside = 0xd8507a;
        if (jaw === 'lower') {
          tube(
            s,
            C.leaf,
            [0.1, 0.08],
            [0, 0, 0],
            [0, 0.35, -0.16],
            [0, 0.7, -0.14],
            [0, 0.95, 0.02],
          );
          s.mirror(() =>
            s.put({ x: 0.06, y: 0.42, z: -0.14, roll: -1.1 }, () =>
              blade(s, 0.16, 0.36, C.grass, C.leaf, 0.05),
            ),
          );
          // petals like a collar
          s.put({ y: 0.98, z: -0.02, tilt: 0.7 }, () =>
            s.ring(8, 0.24, (i) =>
              s.tilt(1.25, () => blade(s, 0.24, 0.3, i % 2 ? C.yellow : C.orange, C.gold, 0.02)),
            ),
          );
        }
        const up = jaw === 'upper';
        s.put({ y: 1.0, z: 0.0, tilt: up ? -0.42 : 0.3 }, () => {
          const c = up ? tint : tone(tint, 0.86);
          s.scaled([1, up ? 1 : -1, 1], () => {
            s.at(0, 0, 0.26, () => {
              s.scaled([0.92, 0.85, 1.12], () =>
                s.dome(0.38, c, { sides: 10, rings: 3, base: inside }),
              );
              // teeth along the rim
              for (const a of [-1.25, -0.75, -0.25, 0.25, 0.75, 1.25])
                s.put({ x: Math.sin(a) * 0.3, z: Math.cos(a) * 0.37, turn: a, roll: Math.PI }, () =>
                  spike(s, 0.13, 0.16, 0.08, C.white),
                );
              if (up)
                for (const [x, y, z] of [
                  [0.17, 0.24, 0.1],
                  [-0.14, 0.27, -0.06],
                  [0.02, 0.24, 0.24],
                  [-0.23, 0.15, 0.17],
                ])
                  s.at(x, y, z, () => lump(s, 0.13, 0.09, 0.13, tone(tint, 1.35)));
            });
          });
          if (!up)
            s.put({ y: 0.03, z: 0.35, tilt: 0.1 }, () =>
              hull(
                s,
                C.coral,
                [-0.2, 0, 0.18, 0.05],
                [0.2, 0.02, 0.2, 0.05],
                [0.4, -0.01, 0.12, 0.04],
              ),
            );
        });
      },
      motion: [
        wag('z', 0.1),
        ...(jaw === 'upper'
          ? [
              wag('x', 0.05, 0, WALK_PERIOD),
              { kind: 'slide', to: [0, 0.07, -0.02], period: WALK_PERIOD } as Motion,
            ]
          : []),
      ],
    })),
  ],
});

/** the treasure chest of `basics` – until somebody comes close */
export const mimic = model('mimic', {
  tags: ['monster', 'enemy', 'treasure', 'dungeon', 'pirate', 'trap', 'hops'],
  solid: { w: 1, d: 0.7, h: 1 },
  build: none,
  parts: [
    {
      build(s) {
        s.at(0, 0.1, 0, () => {
          s.block(1.02, 0.42, 0.64, C.wood, { top: 0x5a2048 });
          for (const x of [-0.46, 0, 0.46]) s.block(0.12, 0.44, 0.68, C.gold, { x, top: C.gold });
          // teeth and a long tongue over the rim
          for (const x of [-0.36, -0.22, 0.22, 0.36])
            s.at(x, 0.42, 0.3, () => spike(s, 0.13, 0.17, 0.08, C.white));
          for (const z of [-0.1, 0.12])
            s.mirror(() =>
              s.put({ x: 0.49, y: 0.42, z, turn: Math.PI / 2 }, () =>
                spike(s, 0.13, 0.15, 0.06, C.white),
              ),
            );
        });
        // small feet
        for (const x of [-0.36, 0.36])
          for (const z of [-0.2, 0.22])
            s.at(x, 0, z, () => s.block(0.16, 0.12, 0.2, C.woodDark, { bevel: 0.03 }));
      },
      motion: hop(0.12),
    },
    {
      at: [0, 0.55, 0.1],
      build: (s) => {
        s.tilt(0.15, () =>
          hull(s, { top: C.coral, cut: 0.35 }, [-0.2, 0, 0.26, 0.07], [0.28, 0.02, 0.28, 0.07]),
        );
        s.put({ y: -0.03, z: 0.25, tilt: 1.3 }, () =>
          hull(
            s,
            { top: C.coral, cut: 0.35 },
            [0, 0, 0.28, 0.07],
            [0.26, -0.01, 0.26, 0.06],
            [0.36, 0, 0.14, 0.05],
          ),
        );
      },
      motion: [hop(0.12), wag('y', 0.16, 0, WALK_PERIOD), wag('x', 0.06, 0.25, WALK_PERIOD)],
    },
    // the lid: hinged at the back
    {
      at: [0, 0.56, -0.31],
      build(s) {
        s.tilt(-0.62, () => {
          const n = 5;
          const p = (i: number, x: number, k: number): V3 => {
            const a = (i / n) * Math.PI;
            return [x, Math.sin(a) * 0.3 * k, 0.32 + Math.cos(a) * 0.32 * k];
          };
          for (const [x0, x1, c, k] of [
            [-0.51, 0.51, C.woodLight, 1],
            [-0.52, -0.4, C.yellow, 1.07],
            [-0.06, 0.06, C.yellow, 1.07],
            [0.4, 0.52, C.yellow, 1.07],
          ] as const) {
            for (let i = 0; i < n; i++)
              s.poly(
                [p(i, x0, k), p(i, x1, k), p(i + 1, x1, k), p(i + 1, x0, k)],
                tone(c, 1 - i * 0.05),
              );
            s.poly(Array.from({ length: n + 1 }, (_, i) => p(i, x1, k)).reverse(), tone(c, 0.8));
            s.poly(
              Array.from({ length: n + 1 }, (_, i) => p(i, x0, k)),
              tone(c, 0.75),
            );
          }
          s.poly(
            [
              [-0.51, 0, 0],
              [0.51, 0, 0],
              [0.51, 0, 0.64],
              [-0.51, 0, 0.64],
            ],
            rgb(0x5a2048),
          );
          for (const x of [-0.38, -0.19, 0, 0.19, 0.38])
            s.put({ x, z: 0.6, roll: Math.PI }, () => spike(s, 0.13, 0.17, 0.08, C.white));
          for (const z of [0.2, 0.42])
            s.mirror(() =>
              s.put({ x: 0.47, z, turn: Math.PI / 2, roll: Math.PI }, () =>
                spike(s, 0.13, 0.15, 0.06, C.white),
              ),
            );
          // two eyes looking out of the lid
          s.mirror((side) =>
            s.put({ x: 0.22, y: 0.24, z: 0.5, tilt: -0.1, turn: 0.1 }, () => {
              lump(s, 0.27, 0.27, 0.24, C.woodLight, 8);
              s.at(0, 0.02, 0.075, () => eye(s, 0.1, C.yellow, { x: -0.1 * side, y: -0.1 }));
            }),
          );
        });
      },
      motion: [hop(0.12), wag('x', 0.16, 0.5, WALK_PERIOD)],
    },
  ],
});

const SHROOM_EYES: Eyes = { x: 0.1, y: 0.36, z: 0.205, r: 0.05, turn: 0.25 };
/** a mushroom that got up and left; `tint` is the cap */
export const mushroomCreature = model('mushroom-creature', {
  tags: ['monster', 'enemy', 'forest', 'cave', 'fairy', 'walks', 'npc'],
  solid: { r: 0.3, h: 1 },
  tint: 0x3aa8b8,
  build: none,
  parts: [
    ...head(
      [0, 0.02, 0],
      (s, { tint }) => {
        column(
          s,
          { back: 0xe8d0b0, front: 0xf4e4c8, cut: 0.55 },
          [0.08, 0, 0.36, 0.34],
          [0.2, 0, 0.48, 0.44],
          [0.42, 0, 0.42, 0.38],
          [0.58, 0, 0.36, 0.34],
        );
        // the cap with its gills
        s.put({ y: 0.56, roll: 0.06, tilt: -0.04 }, () => {
          s.lathe(
            [
              [0.2, 0.02],
              [0.5, -0.02],
              [0.53, 0.06],
              [0.46, 0.22],
              [0.27, 0.38],
              [0, 0.44],
            ],
            [0xd8b8a0, tone(tint, 0.8), tint, tone(tint, 1.1), tone(tint, 1.2)],
            { sides: 11, base: false },
          );
          for (const [a, y, r, k] of [
            [0.35, 0.18, 0.445, 0.17],
            [-0.65, 0.23, 0.41, 0.13],
            [1.6, 0.2, 0.43, 0.15],
            [2.7, 0.17, 0.45, 0.17],
            [-1.9, 0.2, 0.43, 0.14],
            [-2.9, 0.34, 0.27, 0.12],
            [0.6, 0.39, 0.16, 0.12],
          ])
            s.put(
              { x: Math.sin(a) * r, y, z: Math.cos(a) * r, turn: a, tilt: y > 0.3 ? -1.1 : -0.55 },
              () => lump(s, k * 1.45, k * 1.3, 0.07, C.straw, 7),
            );
        });
        s.at(0, 0.27, 0.215, () => lump(s, 0.09, 0.07, 0.07, 0xe8a890));
        s.panel(0.13, 0.025, C.woodDark, { y: 0.17, z: 0.226 });
        eyes(s, SHROOM_EYES);
      },
      (s) => lids(s, SHROOM_EYES, 0xe8d0b0),
      [bounce(0.02), wag('z', 0.09, 0, WALK_PERIOD)],
    ),
    ...twoLegs({ x: 0.11, h: 0.14, angle: 0.55 }, (s) =>
      s.at(0, -0.14, 0.04, () => s.block(0.17, 0.13, 0.25, 0xa8785a, { bevel: 0.04 })),
    ),
    ...twoArms({ x: 0.22, h: 0.36, angle: 0.6 }, (s) => {
      tube(s, 0xe8d0b0, [0.045, 0.04], [0, 0, 0], [0.08, -0.12, 0.04]);
      s.at(0.09, -0.15, 0.05, () => lump(s, 0.12, 0.12, 0.12, 0xf4e4c8));
    }),
  ],
});

const GOLEM = [
  { a: 0x7a7a94, b: 0x64647e, glow: C.cyan },
  { a: C.snow, b: 0xd0dcf4, glow: C.ice },
  { a: 0x54405a, b: 0x3f3048, glow: C.lava },
] as const;
/** 0 rock with shining runes, 1 a snow golem with a carrot nose, 2 lava; a mini boss */
export const golem = model('golem', {
  tags: ['monster', 'enemy', 'boss', 'cave', 'snow', 'lava', 'dungeon', 'walks', 'big'],
  solid: { r: 0.8, h: 2.4 },
  variants: 3,
  build: none,
  parts: [
    trunk(
      (s, { variant, rnd }) => {
        const { a, b, glow } = GOLEM[variant];
        const snow = variant === 1;
        if (snow) {
          s.at(0, 1.4, 0, () => lump(s, 1.5, 1.24, 1.16, a, 9, 6));
          s.at(0, 0.82, 0, () => lump(s, 1.0, 0.7, 0.86, b, 9, 5));
          for (const y of [1.24, 1.5])
            s.at(0, y, 0.57 - Math.abs(y - 1.4) * 0.12, () => lump(s, 0.15, 0.15, 0.1, C.dark));
          column(s, C.red, [1.84, 0, 0.8, 0.72], [1.98, 0, 0.7, 0.62]);
          s.put({ x: 0.24, y: 1.86, z: 0.34, roll: Math.PI + 0.15, tilt: 0.12 }, () =>
            s.extrude(
              [
                [-0.09, 0],
                [0.09, 0],
                [0.1, 0.5],
                [-0.1, 0.5],
              ],
              0.07,
              C.red,
            ),
          );
          return;
        }
        s.at(0, 0.6, 0, () => s.rock(0.5, b, rnd, { squash: 0.8, sides: 7 }));
        s.put({ y: 0.92, z: -0.02 }, () =>
          s.scaled([1.24, 1.05, 1], () =>
            s.rock(0.66, a, rnd, { squash: 0.95, sides: 8, rough: 0.16 }),
          ),
        );
        s.mirror(() =>
          s.at(0.56, 1.5, -0.06, () => s.rock(0.3, b, rnd, { squash: 0.9, sides: 6 })),
        );
        // what holds it together
        s.at(0, 1.58, 0.1, () => s.rock(0.36, b, rnd, { squash: 1, sides: 6 }));
        column(
          s,
          { back: tone(a, 1.08), cut: 0.35 },
          [0.96, 0.46, 0.5, 0.42],
          [1.12, 0.52, 0.66, 0.46],
          [1.5, 0.48, 0.62, 0.42],
          [1.62, 0.4, 0.44, 0.34],
        );
        s.glow(() => {
          s.put({ y: 1.12, z: 0.752, tilt: -0.09 }, () => {
            if (variant)
              s.pixels(
                ['.#..#', '.##.#', '..###', '###..', '#.#..'],
                0.072,
                { '#': glow },
                { d: 0.03 },
              );
            else
              s.pixels(
                ['..#..', '.#.#.', '#.#.#', '.#.#.', '..#..'],
                0.072,
                { '#': glow },
                { d: 0.03 },
              );
          });
          if (variant)
            s.at(0, 0.98, 0, () =>
              s.scaled([1, 1, 0.9], () => s.cyl(0.52, 0.09, glow, { sides: 8 })),
            );
        });
      },
      0.03,
      wag('z', 0.04, 0, WALK_PERIOD),
    ),
    ...head(
      [0, 1.94, 0.14],
      (s, { variant, rnd }) => {
        const { a, glow } = GOLEM[variant];
        if (variant === 1) {
          s.at(0, 0.2, 0, () => lump(s, 0.76, 0.68, 0.7, a, 9, 6));
          s.at(0, 0.18, 0.32, () =>
            s.cyl(0.075, 0.4, C.orange, { axis: 'z', top: 0.01, sides: 7 }),
          );
          s.mirror(() => {
            s.put({ x: 0.15, y: 0.27, z: 0.31, turn: 0.35 }, () => eye(s, 0.065));
            s.put({ x: 0.16, y: 0.39, z: 0.29, roll: 0.35, turn: 0.4 }, () =>
              s.block(0.18, 0.045, 0.06, C.woodDark),
            );
            for (const [x, y] of [
              [0.05, 0.03],
              [0.14, 0.06],
            ])
              s.at(x, y, 0.33 - x * 0.4, () => lump(s, 0.055, 0.055, 0.05, C.dark));
          });
          // an old bucket for a hat
          s.put({ y: 0.48, x: 0.03, roll: -0.18 }, () => {
            s.cyl(0.27, 0.32, C.slate, { top: 0.2, sides: 9 });
            s.cyl(0.29, 0.05, C.steel, { sides: 9 });
          });
          return;
        }
        s.at(0, -0.06, -0.02, () =>
          s.scaled([1.1, 1, 1], () =>
            s.rock(0.36, a, rnd, { squash: 1.05, sides: 7, rough: 0.12 }),
          ),
        );
        hull(s, tone(a, 0.8), [0.08, 0.26, 0.6, 0.13], [0.4, 0.27, 0.5, 0.12]);
        hull(s, tone(a, 0.9), [0.0, -0.02, 0.54, 0.16], [0.4, -0.02, 0.44, 0.15]);
        s.at(0, 0.05, 0.28, () => s.block(0.42, 0.17, 0.08, C.ink));
        s.glow(() =>
          s.mirror(() =>
            s.put({ x: 0.11, y: 0.13, z: 0.362 }, () =>
              s.poly(
                [
                  [-0.05, -0.04, 0],
                  [0.06, -0.04, 0],
                  [0.07, 0.045, 0],
                  [-0.05, 0.015, 0],
                ],
                rgb(glow),
              ),
            ),
          ),
        );
      },
      undefined,
      [bounce(0.03), wag('z', 0.05, 0, WALK_PERIOD)],
    ),
    ...twoArms({ x: 0.74, h: 1.68, angle: 0.4, bob: 0.03 }, (s, { variant, rnd }) => {
      const { a, b, glow } = GOLEM[variant];
      if (variant === 1) {
        s.at(0.08, -0.3, 0, () => lump(s, 0.4, 0.74, 0.42, b, 8));
        s.at(0.12, -0.86, 0.05, () => lump(s, 0.54, 0.56, 0.54, a, 8));
        s.ring(4, 0.16, () =>
          s.put({ x: 0.03, y: -1.0, roll: Math.PI }, () => spike(s, 0.1, 0.22, 0.1, C.ice)),
        );
        return;
      }
      s.at(0.06, -0.56, 0, () => s.rock(0.21, b, rnd, { squash: 1.8, sides: 6 }));
      if (variant) s.glow(() => s.at(0.08, -0.62, 0.02, () => lump(s, 0.3, 0.2, 0.3, glow, 7)));
      s.at(0.1, -1.18, 0.04, () => s.rock(0.34, a, rnd, { squash: 1.2, sides: 7 }));
      for (const x of [-0.12, 0.06, 0.24])
        s.at(x, -1.24, 0.24, () => s.block(0.15, 0.24, 0.2, b, { bevel: 0.04 }));
    }),
    ...twoLegs({ x: 0.3, h: 0.7, angle: 0.36 }, (s, { variant, rnd }) => {
      const { a, b } = GOLEM[variant];
      if (variant === 1) {
        s.at(0, -0.4, 0, () => lump(s, 0.48, 0.6, 0.48, b, 8));
        s.at(0, -0.56, 0.06, () => lump(s, 0.52, 0.28, 0.62, a, 8));
        return;
      }
      s.at(0, -0.44, 0, () => s.rock(0.24, b, rnd, { squash: 1.5, sides: 6 }));
      s.at(0, -0.7, 0.06, () => s.rock(0.32, a, rnd, { squash: 0.75, sides: 7 }));
    }),
  ],
});

const DRAGON_EYES: Eyes = { x: 0.31, y: 0.24, z: 0.36, r: 0.12, turn: 0.75, tilt: -0.05 };
/** the last boss: rears up on two legs, beats its wings, snaps; `tint` is its skin */
export const dragon = model('dragon', {
  tags: ['monster', 'enemy', 'boss', 'landmark', 'castle', 'cave', 'fairy', 'big', 'walks'],
  solid: { r: 1.2, h: 4 },
  tint: 0xd0483c,
  build: none,
  parts: [
    trunk((s, { tint }) => {
      const belly = 0xf0c878;
      column(
        s,
        { back: tint, front: belly, side: tone(tint, 0.95) },
        [0.62, -0.18, 0.9, 0.9],
        [0.95, -0.1, 1.42, 1.42],
        [1.5, 0, 1.46, 1.44],
        [2.1, 0.12, 1.16, 1.08],
        [2.5, 0.2, 0.8, 0.76],
      );
      // bars across the belly
      for (const [y, z, w] of [
        [1.0, 0.66, 0.6],
        [1.32, 0.73, 0.68],
        [1.64, 0.74, 0.66],
        [1.96, 0.7, 0.54],
      ])
        s.put({ y, z, tilt: y > 1.5 ? -0.22 : 0.06 }, () =>
          s.block(w, 0.06, 0.05, tone(belly, 0.78)),
        );
      for (const [y, z] of [
        [1.25, -0.78],
        [1.7, -0.7],
        [2.1, -0.46],
        [2.45, -0.22],
      ])
        s.put({ y, z, tilt: -1.1 }, () => spike(s, 0.2, 0.32, 0.3, C.gold));
      // small arms
      s.mirror(() => {
        tube(
          s,
          tone(tint, 0.88),
          [0.14, 0.1],
          [0.56, 1.98, 0.3],
          [0.76, 1.66, 0.6],
          [0.58, 1.6, 0.92],
        );
        for (const x of [-0.1, 0, 0.1])
          s.put({ x: 0.57 + x, y: 1.6, z: 0.92, tilt: 1.9 }, () =>
            spike(s, 0.08, 0.17, 0.08, C.bone),
          );
      });
    }, 0.05),
    ...head(
      [0, 2.42, 0.3],
      (s, { tint }) => {
        const belly = 0xf0c878;
        s.tilt(0.35, () => {
          column(
            s,
            { back: tint, front: belly },
            [-0.2, 0, 0.72, 0.7],
            [0.4, 0, 0.48, 0.5],
            [0.9, 0.02, 0.4, 0.42],
          );
          for (const y of [0.2, 0.52, 0.84])
            s.put({ y, z: -0.26, tilt: -1.0 }, () => spike(s, 0.15, 0.24, 0.2, C.gold));
        });
        s.at(0, 0.9, 0.34, () => {
          hull(
            s,
            { top: tint, belly: 0xa03050 },
            [-0.3, 0.08, 0.42, 0.44],
            [0.0, 0.14, 0.74, 0.6],
            [0.36, 0.12, 0.7, 0.5],
            [0.7, 0.03, 0.5, 0.32],
            [1.02, 0.03, 0.46, 0.3],
            [1.1, 0.02, 0.34, 0.2],
          );
          s.mirror(() => {
            // brows, nostrils, horns, ears, teeth
            s.put({ x: 0.27, y: 0.38, z: 0.4, roll: -0.35, turn: 0.35 }, () =>
              s.block(0.3, 0.1, 0.22, tone(tint, 0.8), { bevel: 0.03 }),
            );
            s.at(0.13, 0.17, 1.0, () => lump(s, 0.15, 0.13, 0.17, tone(tint, 1.12)));
            s.disc(0.035, C.ink, { x: 0.13, y: 0.18, z: 1.112, sides: 6 });
            tube(
              s,
              C.bone,
              [0.11, 0.02],
              [0.2, 0.38, 0.0],
              [0.34, 0.6, -0.24],
              [0.42, 0.74, -0.58],
              [0.38, 0.96, -0.78],
            );
            s.put({ x: 0.36, y: 0.14, z: -0.08, roll: -1.5, tilt: -0.4 }, () =>
              spike(s, 0.24, 0.42, 0.1, tone(tint, 0.85), belly),
            );
            for (const [x, z] of [
              [0.18, 1.04],
              [0.22, 0.86],
              [0.24, 0.68],
              [0.29, 0.5],
            ])
              s.put({ x, y: -0.08, z, turn: 1, roll: Math.PI }, () =>
                spike(s, 0.1, 0.17, 0.07, C.white),
              );
          });
          eyes(s, DRAGON_EYES, C.yellow, 0.05);
        });
      },
      (s, { tint }) => s.at(0, 0.9, 0.34, () => lids(s, DRAGON_EYES, tint)),
      [bounce(0.05), wag('y', 0.14), wag('x', 0.05, 0, WALK_PERIOD)],
    ),
    // the lower jaw
    {
      at: [0, 2.42, 0.3],
      build: (s, { tint }) =>
        s.at(0, 0.76, 0.42, () =>
          s.tilt(0.3, () => {
            hull(
              s,
              { top: 0xa03050, side: tone(tint, 0.85), belly: 0xf0c878 },
              [0, 0, 0.6, 0.22],
              [0.5, 0, 0.44, 0.17],
              [0.86, 0.02, 0.36, 0.13],
            );
            hull(
              s,
              C.coral,
              [0.1, 0.1, 0.22, 0.05],
              [0.6, 0.12, 0.2, 0.05],
              [0.74, 0.13, 0.08, 0.04],
            );
            s.mirror(() => {
              for (const [x, z] of [
                [0.13, 0.8],
                [0.18, 0.6],
                [0.22, 0.4],
              ])
                s.put({ x, y: 0.05, z, turn: 1 }, () => spike(s, 0.09, 0.15, 0.07, C.white));
            });
          }),
        ),
      motion: [
        bounce(0.05),
        wag('y', 0.14),
        wag('x', 0.05, 0, WALK_PERIOD),
        { kind: 'slide', to: [0, 0.09, 0.02], period: SLOW_PERIOD },
      ],
    },
    ...wings(
      [0.4, 2.2, -0.3],
      (s, { tint }) =>
        s.put({ turn: 0.35, roll: 0.35 }, () => {
          // the arm, then a skin with three points
          const skin = 0xf0a050;
          s.extrude(
            [
              [0, -0.1],
              [0.5, -0.62],
              [0.78, -0.3],
              [1.22, -0.62],
              [1.42, -0.12],
              [1.96, -0.28],
              [1.86, 0.52],
              [1.3, 1.02],
              [0.72, 0.62],
              [0, 0.18],
            ],
            0.05,
            skin,
            { back: tone(skin, 0.86) },
          );
          tube(s, tone(tint, 0.9), [0.11, 0.08], [0, 0.1, 0], [0.7, 0.64, 0], [1.3, 1.06, 0]);
          tube(s, tone(tint, 0.9), [0.08, 0.03], [1.3, 1.06, 0], [1.88, 0.54, 0], [2.0, -0.32, 0]);
          tube(s, tone(tint, 0.8), [0.06, 0.03], [1.3, 1.04, 0], [1.36, 0.4, 0], [1.24, -0.64, 0]);
          tube(s, tone(tint, 0.8), [0.06, 0.03], [0.72, 0.64, 0], [0.66, 0.1, 0], [0.5, -0.64, 0]);
          s.put({ x: 1.3, y: 1.06 }, () => spike(s, 0.13, 0.26, 0.13, C.bone));
        }),
      { angle: 0.28, period: SLOW_PERIOD, motion: [bounce(0.05), wag('y', 0.0)] },
    ),
    ...twoLegs({ x: 0.56, h: 0.9, z: -0.1, angle: 0.26 }, (s, { tint }) => {
      s.at(0.04, -0.1, 0, () => lump(s, 0.62, 0.84, 0.86, tone(tint, 0.92), 8, 5));
      column(s, tone(tint, 0.85), [-0.78, 0.06, 0.34, 0.36], [-0.3, 0.02, 0.46, 0.5]);
      s.at(0, -0.9, 0.18, () => s.block(0.5, 0.17, 0.72, tone(tint, 0.8), { bevel: 0.06 }));
      for (const x of [-0.16, 0, 0.16])
        s.put({ x, y: -0.84, z: 0.5, tilt: 1.5 }, () => spike(s, 0.13, 0.22, 0.12, C.bone));
    }),
    tail(
      [0, 0.98, -0.6],
      (s, { tint }) => {
        const coat = { top: tint, belly: 0xf0c878 };
        hull(
          s,
          coat,
          [-2.1, -0.42, 0.12, 0.12],
          [-1.4, -0.66, 0.3, 0.3],
          [-0.7, -0.46, 0.56, 0.52],
          [0.1, 0, 0.94, 0.9],
        );
        for (const [z, y] of [
          [-0.3, 0.13],
          [-0.72, -0.18],
          [-1.1, -0.36],
          [-1.5, -0.46],
        ])
          s.put({ z, y, tilt: -0.5 }, () => spike(s, 0.14, 0.27, 0.26, C.gold));
        s.at(0, -0.42, -2.1, () =>
          s.put({ tilt: -Math.PI / 2 }, () =>
            s.extrude(
              [
                [-0.08, -0.05],
                [0.08, -0.05],
                [0.28, 0.12],
                [0, 0.55],
                [-0.28, 0.12],
              ],
              0.1,
              C.gold,
            ),
          ),
        );
      },
      { angle: 0.26, period: SLOW_PERIOD, bob: 0.05 },
    ),
  ],
});

const GIANT_EYES: Eyes = { x: 0.42, y: 1.76, z: 0.86, r: 0.19, turn: 0.12 };
/** a boss that carries half a reef on its back, with one claw much too big */
export const giantCrab = model('giant-crab', {
  tags: ['monster', 'enemy', 'boss', 'beach', 'sea', 'island', 'big', 'walks', 'landmark'],
  solid: { r: 1.6, h: 2 },
  tint: 0x7a4ab8,
  build: none,
  parts: [
    ...head(
      [0, 0, 0],
      (s, { tint, rnd }) => {
        hull(
          s,
          { top: tint, side: tone(tint, 0.9), belly: 0xf0c8a0 },
          [-1.0, 1.0, 1.3, 0.6],
          [-0.6, 1.08, 2.3, 1.0],
          [0.2, 1.08, 2.6, 1.06],
          [0.74, 1.0, 2.1, 0.84],
          [0.96, 0.94, 1.5, 0.5],
        );
        // spikes on the rim, a reef on the shell
        s.mirror(() => {
          for (const [x, z, a] of [
            [1.2, 0.36, -1.2],
            [1.24, -0.1, -1.3],
            [1.12, -0.52, -1.35],
          ])
            s.put({ x, y: 1.2, z, roll: a }, () => spike(s, 0.24, 0.4, 0.24, C.bone));
          tube(s, tint, [0.11, 0.1], [0.32, 1.2, 0.72], [0.42, 1.7, 0.78]);
          s.at(0.42, 1.76, 0.78, () => lump(s, 0.4, 0.42, 0.3, tint, 8));
          for (const x of [0.12, 0.32])
            s.put({ x, y: 0.86, z: 0.95, roll: Math.PI }, () => spike(s, 0.16, 0.2, 0.08, C.white));
        });
        s.at(0, 0.84, 0.965, () => s.block(0.98, 0.1, 0.03, C.ink));
        s.at(-0.45, 1.5, -0.1, () => s.rock(0.45, C.stone, rnd, { squash: 0.7 }));
        s.at(0.5, 1.5, -0.35, () => s.rock(0.34, C.slate, rnd, { squash: 0.8 }));
        for (const [x, z, h, c] of [
          [0.1, -0.2, 0.6, C.coral],
          [0.72, 0.14, 0.44, C.orange],
          [-0.85, 0.24, 0.4, C.pink],
        ] as const)
          s.at(x, 1.5, z, () => {
            tube(s, c, [0.1, 0.07], [0, 0, 0], [0.02, h, 0]);
            tube(s, c, [0.07, 0.05], [0, h * 0.4, 0], [0.18, h * 0.6, 0], [0.2, h * 0.95, 0.02]);
            tube(
              s,
              c,
              [0.07, 0.05],
              [0, h * 0.55, 0],
              [-0.16, h * 0.75, 0.05],
              [-0.18, h * 1.1, 0.05],
            );
          });
        for (const [x, z] of [
          [-0.35, 0.42],
          [0.25, 0.34],
        ])
          s.put({ x, y: 1.58, z, tilt: 0.12 }, () =>
            s.cyl(0.14, 0.14, C.bone, { top: 0.08, sides: 7, cap: C.dark }),
          );
        s.at(0, 0, 0, () => eyes(s, GIANT_EYES, C.yellow, 0.1));
      },
      (s, { tint }) => lids(s, GIANT_EYES, tint),
      [bounce(0.04), wag('z', 0.03, 0, WALK_PERIOD)],
    ),
    ...([1, -1] as const).map((side): ModelPart => ({
      at: [1.0 * side, 0.95, 0.6],
      build: (s, { tint }) => {
        const k = side > 0 ? 1.5 : 1;
        s.scaled([side, 1, 1], () => {
          tube(s, tone(tint, 0.88), [0.2, 0.17], [-0.1, 0, 0], [0.5, 0.1, 0.36], [0.5, 0.3, 0.8]);
          s.put({ x: 0.46, y: 0.38, z: 0.86, tilt: -0.45, turn: -0.35, scale: k }, () => {
            hull(
              s,
              { top: tone(tint, 1.12), belly: 0xf0c8a0 },
              [-0.1, 0, 0.32, 0.3],
              [0.2, 0.04, 0.74, 0.54],
              [0.46, 0.06, 0.66, 0.44],
            );
            s.put({ x: 0.15, y: 0.06, z: 0.4, turn: 0.12 }, () =>
              hull(
                s,
                { top: tone(tint, 1.12), belly: 0xf0c8a0 },
                [0, 0, 0.36, 0.4],
                [0.36, 0, 0.27, 0.3],
                [0.64, 0.02, 0.06, 0.1],
              ),
            );
            s.put({ x: -0.2, y: 0.04, z: 0.4, turn: 0.2 }, () =>
              hull(s, tint, [0, 0, 0.22, 0.3], [0.32, 0, 0.17, 0.22], [0.54, 0, 0.05, 0.08]),
            );
            for (const z of [0.5, 0.68])
              s.put({ x: 0.0, y: 0.05, z, roll: 1.4 }, () => spike(s, 0.1, 0.12, 0.1, C.white));
          });
        });
      },
      motion: [
        bounce(0.04),
        wag('x', 0.14, side > 0 ? 0 : 0.5, WALK_PERIOD),
        wag('z', 0.05, 0.25, WALK_PERIOD),
      ],
    })),
    ...crawl(
      (s, { tint }, i) => {
        const z = 0.36 - i * 0.44;
        tube(
          s,
          tone(tint, 0.82),
          [0.17, 0.12],
          [1.0, 0.9, z],
          [1.7, 1.18, z * 1.5 - 0.06],
          [2.0, 0.55, z * 1.8 - 0.08],
        );
        s.put({ x: 2.0, y: 0.62, z: z * 1.8 - 0.08, roll: Math.PI + 0.12 }, () =>
          spike(s, 0.26, 0.66, 0.26, C.bone),
        );
      },
      3,
      0.1,
    ),
  ],
});

const ARM_H = 0.42;
const ARM_N = 6;
/** One arm reaching out of the water, a hole or a portal: three around a ship make a kraken. */
export const tentacle = model('tentacle', {
  tags: ['monster', 'enemy', 'sea', 'water', 'pirate', 'swamp', 'alien'],
  solid: { r: 0.35, h: 2.4 },
  tint: 0xd0508a,
  build(s, { tint }) {
    // the ring it makes where it comes out
    s.scaled([1, 0.5, 1], () => s.torus(0.44, 0.09, C.foam, { sides: 11, tube: 4, y: 0.05 }));
    s.cyl(0.36, 0.12, tone(tint, 0.8), { top: 0.31, sides: 8 });
  },
  // links that swing further the higher they are, each a little later
  parts: Array.from({ length: ARM_N }, (_, i): ModelPart => {
    const far = (k: number) => 0.62 * (k / ARM_N) ** 1.8;
    const r = (k: number) => 0.3 * (1 - k / (ARM_N + 0.6)) + 0.045;
    const lean = Math.atan2(far(i + 1) - far(i), ARM_H);
    const phase = -i * 0.022;
    // curls to the front at the tip
    const front = (k: number) => 0.05 * k + (k > 4 ? (k - 4) * 0.12 : 0);
    return {
      at: [-far(i), 0.04 + i * ARM_H, front(i)],
      build(s, { tint }) {
        const last = i === ARM_N - 1;
        const dz = front(i + 1) - front(i);
        s.tilt(Math.atan2(dz, ARM_H), () => {
          column(
            s,
            { back: tint, front: 0xffb0c8, cut: 0.58 },
            [-0.06, 0, r(i) * 2.08, r(i) * 2.08],
            [ARM_H * 0.5, 0, r(i + 0.5) * 2.06, r(i + 0.5) * 2.06],
            ...((last
              ? [
                  [ARM_H, 0.06, 0.16, 0.16],
                  [ARM_H + 0.2, 0.2, 0.1, 0.1],
                  [ARM_H + 0.22, 0.34, 0.05, 0.05],
                ]
              : [[ARM_H + 0.1, 0, r(i + 1) * 1.9, r(i + 1) * 1.9]]) as Slab[]),
          );
          for (const y of [0.1, 0.3])
            s.at(0, y, r(i + y / ARM_H) * 1.0, () =>
              s.scaled(r(i) * 3.4, () =>
                s.cyl(0.16, 0.06, C.white, { axis: 'z', top: 0.1, sides: 6, cap: 0xe080a0 }),
              ),
            );
          if (i % 2)
            s.at(0.0, 0.2, -r(i) * 0.95, () => lump(s, r(i) * 0.8, 0.14, 0.08, tone(tint, 1.25)));
        });
      },
      motion: [
        { kind: 'slide', to: [far(i) * 2, 0, 0], period: SLOW_PERIOD, phase: phase + 0.25 },
        { kind: 'sway', axis: 'z', angle: -lean, period: SLOW_PERIOD, phase },
      ],
    };
  }),
});

// ================================================================== machines

/** 0 a helper with two arms, 1 a tin toy with a key in its back, 2 a rusty one that went bad (red eyes) */
export const robot = model('robot', {
  tags: ['robot', 'machine', 'space', 'retro', 'npc', 'enemy', 'walks', 'player'],
  solid: { r: 0.35, h: 1.8 },
  tint: C.teal,
  variants: 3,
  build: none,
  parts: [
    ...figure({
      stride: 0.42,
      reach: 0.42,
      hip: 0.15,
      shoulder: 0.34,
      torso: (s, { tint, variant }) => {
        const c = variant === 2 ? mixColor(tint, C.rust, 0.7) : tint;
        column(s, { back: C.slate, cut: 0.35 }, [0.5, 0, 0.32, 0.26], [0.6, 0, 0.36, 0.3]);
        column(
          s,
          { back: c, side: tone(c, 0.92), front: tone(c, 1.05), cut: 0.28 },
          [0.6, 0, 0.5, 0.36],
          [0.68, 0, 0.6, 0.42],
          [1.0, 0, 0.62, 0.42],
          [1.08, 0, 0.44, 0.32],
        );
        s.at(0, 0.7, 0.212, () => {
          s.block(0.36, 0.25, 0.03, C.dark);
          s.glow(() => {
            if (variant === 1)
              for (const [x, k] of [
                [-0.1, C.red],
                [0, C.yellow],
                [0.1, C.green],
              ] as const)
                s.disc(0.036, k, { x, y: 0.16, z: 0.022, sides: 7 });
            else
              s.pixels(
                variant
                  ? ['#...#', '.#.#.', '..#..', '.#.#.', '#...#']
                  : ['.#.#.', '#####', '#####', '.###.', '..#..'],
                0.04,
                { '#': variant ? C.red : C.pink },
                { z: 0.022 },
              );
          });
          if (variant === 1) s.panel(0.26, 0.05, C.steel, { y: 0.05, z: 0.022 });
        });
        s.at(0, 1.05, 0, () => s.cyl(0.1, 0.12, C.slate, { sides: 7 }));
      },
      head: (s, { tint, variant }) => {
        const c = variant === 2 ? mixColor(tint, C.rust, 0.55) : variant ? C.steel : C.silver;
        if (variant === 1)
          s.at(0, 0.03, 0, () =>
            s.lathe(
              [
                [0.26, 0],
                [0.27, 0.3],
                [0.21, 0.44],
                [0.08, 0.5],
              ],
              c,
              { sides: 10 },
            ),
          );
        else
          hull(
            s,
            { top: c, belly: tone(c, 0.8), cut: 0.28 },
            [-0.22, 0.27, 0.46, 0.38],
            [-0.16, 0.27, 0.6, 0.48],
            [0.17, 0.27, 0.6, 0.48],
            [0.23, 0.27, 0.5, 0.4],
          );
        // a screen for a face
        s.at(0, 0.13, variant === 1 ? 0.255 : 0.205, () => {
          s.block(0.44, 0.27, 0.06, C.ink, { bevel: 0.02 });
          s.glow(() => {
            const k = variant === 2 ? C.red : C.cyan;
            s.at(0, 0, 0.042, () =>
              s.pixels(
                variant === 2
                  ? ['#.....#', '##...##', '.##.##.', '.......', '.#.#.#.', '#.#.#.#']
                  : ['.......', '.#...#.', '.#...#.', '.......', '.#...#.', '..###..'],
                0.045,
                { '#': k },
              ),
            );
          });
        });
        s.mirror(() =>
          s.at(0.29, 0.26, 0, () =>
            s.roll(-Math.PI / 2, () => s.cyl(0.085, 0.07, C.slate, { top: 0.06, sides: 7 })),
          ),
        );
        // the aerial; the bad one has bent it
        const tip: V3 = variant === 2 ? [0.16, 0.6, 0] : [0, 0.68, 0];
        tube(s, C.slate, [0.025, 0.02], [0, 0.46, 0], [0, 0.57, 0], tip);
        s.glow(() =>
          s.at(...tip, () => lump(s, 0.11, 0.11, 0.11, variant === 2 ? C.red : C.yellow)),
        );
      },
      leg: (s, { tint }) => {
        tube(s, C.slate, [0.07, 0.06], [0, 0.02, 0], [0, -0.42, 0]);
        for (const y of [-0.14, -0.26])
          s.at(0, y, 0, () => s.cyl(0.085, 0.05, C.steel, { sides: 7 }));
        s.at(0, -0.56, 0.04, () => s.block(0.22, 0.17, 0.34, tint, { bevel: 0.05 }));
      },
      arm: (s, { tint, variant }, side) => {
        const c = variant === 2 && side < 0 ? C.rust : tint;
        s.at(0.05, 0, 0, () => {
          lump(s, 0.2, 0.2, 0.22, c, 7);
          tube(s, C.slate, [0.05, 0.05], [0.02, 0, 0], [0.06, -0.24, 0], [0.05, -0.34, 0.06]);
          s.at(0.05, -0.36, 0.07, () => {
            s.put({ tilt: Math.PI - 0.3 }, () => {
              s.cyl(0.075, 0.13, c, { top: 0.09, sides: 7 });
              // a gripper
              for (const x of [-0.06, 0.06])
                s.at(x, 0.13, 0, () => s.block(0.04, 0.11, 0.09, C.steel));
            });
          });
        });
      },
    }),
    // the key of the tin toy
    {
      at: [0, 0.86, -0.2],
      build(s, { variant }) {
        if (variant !== 1) return;
        s.cyl(0.03, 0.14, C.gold, { axis: 'z', sides: 6 });
        s.at(0, 0, -0.14, () => {
          s.cyl(0.03, 0.14, C.gold, { axis: 'z', sides: 6 });
          for (const x of [-0.11, 0.11])
            s.at(x, 0, -0.01, () => s.cyl(0.1, 0.05, C.yellow, { axis: 'z', sides: 8 }));
        });
      },
      motion: [bounce(0.02), whirl(0.5, 'z')],
    },
  ],
});

/** four rotors and one eye; the paint is the `tint` */
export const drone = model('drone', {
  tags: ['robot', 'machine', 'space', 'modern', 'flies', 'enemy', 'camera'],
  tint: C.orange,
  build: none,
  parts: [
    trunk(
      (s, { tint }) => {
        hull(
          s,
          { top: tint, side: C.silver, belly: C.slate, cut: 0.4 },
          [-0.28, 0.3, 0.22, 0.12],
          [-0.2, 0.3, 0.38, 0.22],
          [0.16, 0.3, 0.4, 0.24],
          [0.28, 0.28, 0.26, 0.16],
        );
        s.at(0, 0.26, 0.24, () => {
          s.cyl(0.12, 0.09, C.dark, { axis: 'z', top: 0.1, sides: 9 });
          s.glow(() => s.disc(0.07, C.cyan, { z: 0.1, sides: 8 }));
          s.disc(0.025, C.white, { x: -0.025, y: 0.03, z: 0.118, sides: 5 });
        });
        for (const [x, z] of [
          [1, 1],
          [-1, 1],
          [1, -1],
          [-1, -1],
        ]) {
          s.beam([x * 0.12, 0.31, z * 0.12], [x * 0.42, 0.35, z * 0.36], 0.06, C.slate);
          s.at(x * 0.42, 0.3, z * 0.36, () =>
            s.cyl(0.07, 0.13, tone(tint, 0.85), { top: 0.055, sides: 7 }),
          );
        }
        s.mirror(() => {
          tube(s, C.slate, [0.022, 0.022], [0.14, 0.24, 0.12], [0.19, 0.06, 0.14]);
          s.beam([0.19, 0.05, -0.18], [0.19, 0.05, 0.22], 0.045, C.slate);
          tube(s, C.slate, [0.022, 0.022], [0.14, 0.24, -0.1], [0.19, 0.06, -0.12]);
        });
      },
      0,
      float(0.04),
      wag('z', 0.05, 0.3),
    ),
    // blinking lights
    {
      build: (s) =>
        s.glow(() => {
          s.at(0.14, 0.36, -0.27, () => lump(s, 0.06, 0.05, 0.05, C.red));
          s.at(-0.14, 0.36, -0.27, () => lump(s, 0.06, 0.05, 0.05, C.green));
        }),
      motion: [float(0.04), wag('z', 0.05, 0.3), { kind: 'blink', period: WALK_PERIOD, on: 0.5 }],
    },
    ...[
      [1, 1],
      [-1, 1],
      [1, -1],
      [-1, -1],
    ].map(([x, z]): ModelPart => ({
      at: [x * 0.42, 0.44, z * 0.36],
      build(s) {
        s.scaled([1, 0.5, 1], () => lump(s, 0.08, 0.08, 0.08, C.dark));
        for (const a of [0, Math.PI])
          s.turn(a + x * 0.4, () =>
            s.put({ x: 0.14, roll: 0.0, tilt: 0.25 }, () => s.block(0.26, 0.015, 0.06, C.silver)),
          );
      },
      motion: [float(0.04), whirl(3 * x * z)],
    })),
  ],
});

/** a boss on two legs: a round cockpit, a gun on each side; the paint is the `tint` */
export const walkerMech = model('walker-mech', {
  tags: ['robot', 'machine', 'boss', 'space', 'military', 'enemy', 'walks', 'big', 'landmark'],
  solid: { r: 1.1, h: 3.6 },
  tint: C.yellow,
  build: none,
  parts: [
    ...head(
      [0, 2.0, 0],
      (s, { tint }) => {
        s.at(0, -0.34, 0, () => s.cyl(0.42, 0.4, C.slate, { top: 0.5, sides: 9, cap: C.coal }));
        hull(
          s,
          { top: tint, side: tone(tint, 0.94), belly: C.slate, cut: 0.42 },
          [-0.92, 0.66, 0.9, 0.7],
          [-0.7, 0.7, 1.4, 1.12],
          [0.3, 0.68, 1.56, 1.24],
          [0.72, 0.62, 1.3, 0.96],
          [0.86, 0.6, 1.0, 0.7],
        );
        // the hazard belt
        for (let i = 0; i < 6; i++)
          s.at(-0.375 + i * 0.15, 0.36, 0.862, () =>
            s.poly(
              [
                [-0.075, 0, 0.012],
                [0, 0, 0.012],
                [0.075, 0.12, 0.012],
                [0, 0.12, 0.012],
              ],
              rgb(C.ink),
            ),
          );
        // the window: angry eyes on a dark screen
        s.put({ y: 0.56, z: 0.8, tilt: -0.05 }, () => {
          s.block(0.92, 0.36, 0.12, C.ink, { bevel: 0.05 });
          s.glow(() =>
            s.mirror(() =>
              s.put({ x: 0.23, y: 0.2, z: 0.075 }, () =>
                s.poly(
                  [
                    [-0.16, -0.05, 0],
                    [0.13, -0.08, 0],
                    [0.16, 0.1, 0],
                    [-0.13, 0.0, 0],
                  ],
                  rgb(C.red),
                ),
              ),
            ),
          );
        });
        s.mirror(() => {
          // headlights, exhausts, a shoulder joint
          s.at(0.56, 0.98, 0.52, () => {
            s.cyl(0.13, 0.16, C.slate, { axis: 'z', top: 0.15, sides: 8 });
            s.glow(() => s.disc(0.11, 0xfff0b0, { z: 0.172, sides: 8 }));
          });
          s.put({ x: 0.4, y: 1.0, z: -0.72, tilt: -0.35 }, () => {
            s.cyl(0.13, 0.6, C.coal, { sides: 8, cap: C.ink });
            s.at(0, 0.46, 0, () => s.cyl(0.155, 0.08, C.steel, { sides: 8 }));
          });
          s.at(0.72, 0.62, 0, () => s.cyl(0.22, 0.24, C.slate, { axis: 'x', sides: 9 }));
        });
        s.at(0, 1.26, -0.1, () => {
          s.cyl(0.34, 0.1, C.slate, { top: 0.28, sides: 9 });
          s.at(-0.1, 0.08, -0.1, () => tube(s, C.steel, [0.03, 0.02], [0, 0, 0], [0, 0.55, -0.06]));
          s.glow(() => s.at(-0.1, 0.66, -0.16, () => lump(s, 0.12, 0.12, 0.12, C.red)));
        });
      },
      undefined,
      [bounce(0.06), wag('z', 0.045, 0, WALK_PERIOD), wag('y', 0.07)],
    ),
    // the guns: a rotary one on its right, rockets on its left
    {
      at: [-1.12, 2.6, 0],
      build(s) {
        s.at(0, 0, 0, () =>
          hull(
            s,
            { top: C.steel, cut: 0.35 },
            [-0.42, 0, 0.36, 0.4],
            [0.3, 0, 0.42, 0.46],
            [0.38, 0, 0.32, 0.34],
          ),
        );
        s.at(0, 0, 0.36, () => {
          for (let i = 0; i < 5; i++)
            s.at(Math.sin((i / 5) * TAU) * 0.11, Math.cos((i / 5) * TAU) * 0.11, 0, () =>
              s.cyl(0.05, 0.74, C.coal, { axis: 'z', sides: 6, cap: C.ink }),
            );
          for (const z of [0.18, 0.56])
            s.at(0, 0, z, () => s.cyl(0.185, 0.07, C.slate, { axis: 'z', sides: 9 }));
        });
      },
      motion: [bounce(0.06), wag('x', 0.07, 0.25, WALK_PERIOD)],
    },
    {
      at: [1.14, 2.6, 0],
      build(s, { tint }) {
        s.at(0, -0.3, 0, () =>
          s.block(0.5, 0.6, 0.86, tint, { bevel: 0.06, top: tone(tint, 1.1) }),
        );
        for (const x of [-0.12, 0.12])
          for (const y of [-0.13, 0.13])
            s.at(x, y, 0.432, () => {
              s.disc(0.1, C.ink, { sides: 8, z: 0.008 });
              s.at(0, 0, -0.06, () =>
                s.cyl(0.075, 0.14, C.red, { axis: 'z', top: 0.02, sides: 7 }),
              );
            });
      },
      motion: [bounce(0.06), wag('x', 0.07, 0.75, WALK_PERIOD)],
    },
    ...twoLegs({ x: 0.52, h: 1.78, angle: 0.32 }, (s, { tint }) => {
      s.at(-0.12, 0, 0, () => s.cyl(0.24, 0.32, C.coal, { axis: 'x', sides: 9 }));
      // the thigh goes back, the shin comes forward
      s.beam([0.06, 0, 0], [0.06, -0.72, -0.42], 0.34, tint, 0.26);
      s.at(-0.1, -0.74, -0.42, () => s.cyl(0.2, 0.32, C.slate, { axis: 'x', sides: 9 }));
      s.beam([0.06, -0.76, -0.42], [0.06, -1.56, 0.0], 0.2, C.steel, 0.2);
      s.beam([0.06, -0.9, -0.5], [0.06, -1.5, -0.14], 0.09, C.coal, 0.12);
      s.at(0.06, -1.78, 0.08, () => {
        s.block(0.5, 0.2, 0.72, C.slate, { bevel: 0.07 });
        for (const x of [-0.15, 0.15])
          s.at(x, 0, 0.42, () => s.block(0.17, 0.15, 0.24, tint, { bevel: 0.05 }));
      });
    }),
  ],
});

/** stands where it is put, looks about and blinks; the head turns by itself */
export const turretBot = model('turret-bot', {
  tags: ['robot', 'machine', 'space', 'military', 'enemy', 'trap', 'defence'],
  solid: { r: 0.4, h: 1.2 },
  tint: C.red,
  build(s, { tint }) {
    s.cyl(0.24, 0.1, C.slate, { top: 0.18, sides: 8 });
    s.at(0, 0.08, 0, () => s.cyl(0.09, 0.5, C.coal, { sides: 7 }));
    s.ring(3, 0.12, () => {
      s.beam([0, 0.34, 0], [0, 0.06, 0.32], 0.09, C.steel, 0.1);
      s.at(0, 0, 0.34, () => s.block(0.2, 0.08, 0.22, tint, { bevel: 0.03 }));
    });
  },
  parts: [
    {
      at: [0, 0.58, 0],
      build(s, { tint }) {
        s.cyl(0.17, 0.1, C.slate, { sides: 9 });
        s.at(0, 0.3, 0, () => {
          hull(
            s,
            { top: tint, side: C.silver, belly: C.steel, cut: 0.45 },
            [-0.3, 0, 0.3, 0.26],
            [-0.18, 0, 0.52, 0.44],
            [0.12, 0, 0.52, 0.44],
            [0.24, 0, 0.36, 0.3],
          );
          s.at(0, 0.02, 0.2, () => {
            s.cyl(0.13, 0.08, C.ink, { axis: 'z', sides: 9 });
            s.glow(() => s.disc(0.075, C.red, { z: 0.092, sides: 8 }));
          });
          s.mirror(() => {
            s.at(0.24, -0.02, 0, () => s.cyl(0.11, 0.12, C.slate, { axis: 'x', sides: 8 }));
            s.at(0.33, -0.02, -0.12, () => {
              s.block(0.13, 0.16, 0.3, C.steel, { y: -0.08, z: 0.06, bevel: 0.02 });
              s.at(0, 0, 0.2, () => s.cyl(0.045, 0.4, C.coal, { axis: 'z', sides: 6, cap: C.ink }));
              s.at(0, 0, 0.54, () =>
                s.cyl(0.065, 0.08, C.slate, { axis: 'z', sides: 6, cap: C.ink }),
              );
            });
          });
          s.put({ x: 0.12, y: 0.2, z: -0.1 }, () =>
            tube(s, C.coal, [0.02, 0.015], [0, 0, 0], [0.03, 0.3, -0.03]),
          );
        });
      },
      motion: wag('y', 0.7),
    },
    {
      at: [0, 0.58, 0],
      build: (s) =>
        s.glow(() => s.at(0.15, 0.82, -0.13, () => lump(s, 0.08, 0.08, 0.08, C.yellow))),
      motion: [wag('y', 0.7), { kind: 'blink', period: WALK_PERIOD, on: 0.5 }],
    },
  ],
});

/** cleans the floor; 1 has cat ears, 2 has armed itself with a fork */
export const vacuumBot = model('vacuum-bot', {
  tags: ['robot', 'machine', 'home', 'modern', 'funny', 'enemy'],
  solid: { r: 0.35, h: 0.3 },
  tint: C.violet,
  variants: 3,
  build(s, { tint, variant }) {
    s.cyl(0.38, 0.07, C.coal, { top: 0.4, sides: 14 });
    s.at(0, 0.07, 0, () =>
      s.lathe(
        [
          [0.41, 0],
          [0.42, 0.06],
          [0.4, 0.13],
        ],
        [C.silver, tint],
        { sides: 14, cap: false, base: false },
      ),
    );
    s.at(0, 0.2, 0, () => s.cyl(0.4, 0.035, C.white, { top: 0.36, sides: 14 }));
    s.at(0, 0.235, -0.1, () => s.cyl(0.13, 0.045, tint, { sides: 10 }));
    // its face at the front edge
    s.at(0, 0.09, 0.385, () => {
      s.block(0.34, 0.12, 0.05, C.ink, { bevel: 0.02 });
      s.glow(() =>
        s.mirror(() => {
          if (variant === 2)
            s.at(0.085, 0.06, 0.03, () =>
              s.poly(
                [
                  [-0.05, -0.02, 0],
                  [0.04, -0.035, 0],
                  [0.05, 0.04, 0],
                  [-0.045, 0.0, 0],
                ],
                rgb(C.red),
              ),
            );
          else s.disc(0.033, C.cyan, { x: 0.085, y: 0.06, z: 0.03, sides: 7 });
        }),
      );
    });
    if (variant === 1)
      s.mirror(() =>
        s.put({ x: 0.2, y: 0.22, z: 0.14, roll: -0.15 }, () =>
          spike(s, 0.17, 0.2, 0.12, tint, C.pink),
        ),
      );
    if (variant === 2)
      s.put({ x: 0.0, y: 0.26, z: -0.08, tilt: 1.05 }, () => {
        s.block(0.05, 0.62, 0.035, C.silver);
        s.at(0, 0.6, 0, () => {
          s.block(0.18, 0.06, 0.035, C.silver);
          for (const x of [-0.07, 0, 0.07])
            s.at(x, 0.05, 0, () => s.block(0.035, 0.2, 0.03, C.silver));
        });
        s.at(0, 0.02, 0, () => s.block(0.12, 0.12, 0.08, C.yellow));
      });
  },
  parts: [
    // side brushes
    ...([1, -1] as const).map((side): ModelPart => ({
      at: [0.3 * side, 0.03, 0.27],
      build: (s) => s.ring(5, 0.02, () => s.block(0.03, 0.02, 0.17, C.yellow, { z: 0.08 })),
      motion: whirl(side),
    })),
    {
      at: [0, 0.28, -0.1],
      build: (s) => s.glow(() => s.cyl(0.05, 0.015, C.green, { sides: 8 })),
      motion: { kind: 'blink', period: WALK_PERIOD, on: 0.6 },
    },
  ],
});

/** brass and cogs, wound up with a key */
export const clockworkSpider = model('clockwork-spider', {
  tags: ['robot', 'machine', 'steampunk', 'insect', 'enemy', 'walks', 'dungeon'],
  solid: { r: 0.4, h: 0.7 },
  tint: C.gold,
  build: none,
  parts: [
    trunk((s, { tint }) => {
      s.at(0, 0.42, -0.1, () => {
        s.lathe(
          [
            [0.16, -0.17],
            [0.32, -0.1],
            [0.36, 0.02],
            [0.3, 0.17],
            [0.16, 0.25],
          ],
          [tone(tint, 0.7), tone(tint, 0.9), tint, tone(tint, 1.15)],
          { sides: 10 },
        );
        s.at(0, -0.005, 0, () => s.cyl(0.38, 0.05, C.rust, { sides: 10 }));
        s.ring(10, 0.378, () => s.at(0, 0.02, 0, () => lump(s, 0.05, 0.05, 0.04, C.bone, 4, 2)));
      });
      // the head: one lens in a brass ring
      s.at(0, 0.42, 0.24, () => {
        s.cyl(0.18, 0.12, tint, { axis: 'z', top: 0.15, sides: 9 });
        s.at(0, 0, 0.1, () => s.cyl(0.115, 0.05, C.dark, { axis: 'z', sides: 9 }));
        s.glow(() => s.disc(0.085, C.teal, { z: 0.162, sides: 8 }));
        s.disc(0.03, C.white, { x: -0.03, y: 0.035, z: 0.176, sides: 5 });
        s.mirror(() =>
          s.put({ x: 0.08, y: -0.12, z: 0.1, roll: Math.PI + 0.25 }, () =>
            spike(s, 0.06, 0.15, 0.05, C.steel),
          ),
        );
      });
    }, 0.02),
    // the cog on the back and the key
    {
      at: [0, 0.68, -0.1],
      build(s) {
        s.cyl(0.13, 0.05, C.rust, { sides: 10 });
        s.ring(8, 0.14, () => s.block(0.055, 0.05, 0.06, C.rust));
        s.at(0, 0.04, 0, () => s.cyl(0.03, 0.12, C.steel, { sides: 6 }));
        s.mirror(() =>
          s.at(0.09, 0.2, -0.02, () => s.cyl(0.08, 0.04, C.steel, { axis: 'z', sides: 8 })),
        );
      },
      motion: [bounce(0.02), whirl(0.5)],
    },
    ...crawl(
      (s, { tint }, i) => {
        const a = 0.75 - i * 0.6;
        s.put({ y: 0.42, z: -0.02, turn: -a }, () => {
          s.beam([0.26, 0, 0], [0.5, 0.22, 0], 0.06, C.steel);
          s.beam([0.5, 0.24, 0], [0.7, -0.4, 0], 0.05, tone(tint, 0.85));
          s.at(0.5, 0.22, 0, () => lump(s, 0.11, 0.11, 0.11, tint));
        });
      },
      4,
      0.17,
    ),
  ],
});

const ALIEN = [
  { c: 0x7ad04a, belly: 0xc0f090, suit: C.violet },
  { c: 0xb09ae0, belly: 0xd8c8ff, suit: C.navy },
  { c: 0xff8a5a, belly: 0xffd0a0, suit: C.teal },
] as const;
const ALIEN_EYES: readonly Eyes[] = [
  { x: 0.16, y: 0.33, z: 0.24, r: 0.08, turn: 0.25 },
  { x: 0.15, y: 0.3, z: 0.24, r: 0.12, turn: 0.35 },
  { x: 0, y: 0.31, z: 0.265, r: 0.18 },
];
/** the head of a visitor from outside, on its neck: 0 three eyes, 1 big black eyes, 2 a single eye */
function alienHead(s: Sculpt, variant: number) {
  const { c, belly } = ALIEN[variant];
  if (variant === 1)
    column(
      s,
      c,
      [0, 0.03, 0.2, 0.2],
      [0.12, 0.03, 0.4, 0.38],
      [0.34, 0, 0.66, 0.54],
      [0.54, -0.02, 0.56, 0.48],
      [0.64, -0.02, 0.28, 0.26],
    );
  else
    column(
      s,
      { back: c, front: c },
      [0, 0, 0.3, 0.26],
      [0.1, 0, 0.52, 0.44],
      [0.4, 0, 0.56, 0.48],
      [0.54, 0, 0.36, 0.32],
    );
  if (variant === 0) {
    s.at(0, 0.46, 0.225, () => eye(s, 0.075, 'white'));
    eyes(s, ALIEN_EYES[0], 'white');
    s.mirror(() => {
      tube(s, c, [0.035, 0.03], [0.12, 0.5, 0], [0.18, 0.68, 0], [0.27, 0.74, 0.03]);
      s.at(0.28, 0.75, 0.03, () => lump(s, 0.11, 0.11, 0.11, C.yellow));
    });
    s.scaled([1, 1, 1], () => s.at(0, 0.16, 0.232, () => s.panel(0.2, 0.045, C.ink, { z: 0.002 })));
    s.at(-0.04, 0.17, 0.236, () => s.panel(0.04, 0.035, C.white, { z: 0.01 }));
  } else if (variant === 1) {
    s.mirror(() =>
      s.put({ x: 0.155, y: 0.3, z: 0.24, turn: 0.35, roll: 0.45 }, () => {
        s.scaled([0.8, 1.25, 1], () => s.cyl(0.13, 0.05, C.ink, { axis: 'z', top: 0.1, sides: 9 }));
        s.disc(0.03, C.white, { x: -0.03, y: 0.06, z: 0.062, sides: 5 });
      }),
    );
    s.panel(0.1, 0.022, 0x5f4a8a, { y: 0.11, z: 0.228 });
  } else {
    eyes(s, { ...ALIEN_EYES[2] }, 'white', 0);
    s.mirror(() =>
      s.put({ x: 0.27, y: 0.24, z: 0, roll: -1.25 }, () => spike(s, 0.2, 0.28, 0.1, c, belly)),
    );
    for (const [z, h] of [
      [0.1, 0.12],
      [-0.02, 0.17],
      [-0.14, 0.12],
    ])
      s.at(0, 0.5, z, () => spike(s, 0.09, h + 0.04, 0.12, belly));
    s.at(0, 0.09, 0.222, () => s.panel(0.22, 0.04, C.ink, { z: 0.004 }));
    s.mirror(() =>
      s.put({ x: 0.06, y: 0.1, z: 0.236 }, () => spike(s, 0.045, 0.07, 0.03, C.white)),
    );
  }
}
/** 0 green with three eyes, 1 lilac with big black eyes, 2 orange with one eye */
export const alien = model('alien', {
  tags: ['alien', 'space', 'enemy', 'npc', 'walks', 'player'],
  solid: { r: 0.28, h: 1.5 },
  variants: 3,
  build: none,
  parts: figure({
    k: 0.84,
    stride: 0.5,
    reach: 0.45,
    shoulder: 0.24,
    hip: 0.12,
    torso: (s, { variant }) => {
      const { c, suit } = ALIEN[variant];
      column(
        s,
        { back: suit, cut: 0.45 },
        [0.46, 0, 0.36, 0.28],
        [0.62, 0.01, 0.46, 0.36],
        [0.96, 0, 0.4, 0.28],
        [1.08, 0, 0.26, 0.2],
      );
      column(s, C.yellow, [0.6, 0.01, 0.47, 0.37], [0.67, 0.01, 0.468, 0.365]);
      s.at(0, 0.6, 0.2, () => s.block(0.11, 0.09, 0.03, C.white));
      s.at(0, 1.04, 0, () => s.cyl(0.09, 0.14, c, { sides: 7 }));
      // a badge
      s.put({ x: 0.1, y: 0.86, z: 0.168 }, () => s.disc(0.045, C.yellow, { sides: 5, z: 0.012 }));
    },
    head: (s, { variant }) => alienHead(s, variant),
    shut: (s, { variant }) => {
      const e = ALIEN_EYES[variant];
      if (variant === 2)
        s.at(e.x, e.y, e.z, () => {
          s.cyl(e.r * 1.12, e.r * 0.62, tone(ALIEN[2].c, 0.92), {
            axis: 'z',
            top: e.r * 0.85,
            sides: 8,
          });
          s.panel(e.r * 1.4, 0.035, C.ink, { y: -0.05, z: e.r * 0.62 + 0.012 });
        });
      else lids(s, e, ALIEN[variant].c);
    },
    leg: (s, { variant }) => {
      const { suit } = ALIEN[variant];
      column(
        s,
        { back: tone(suit, 0.85), cut: 0.4, open: true },
        [-0.42, 0, 0.14, 0.15],
        [0.04, 0, 0.18, 0.2],
      );
      s.at(0, -0.56, 0.04, () => s.block(0.19, 0.16, 0.3, C.white, { bevel: 0.05 }));
    },
    arm: (s, { variant }) => {
      const { c, suit } = ALIEN[variant];
      tube(s, suit, [0.07, 0.06], [0.02, 0, 0], [0.12, -0.24, 0.02]);
      tube(s, c, [0.045, 0.04], [0.12, -0.22, 0.02], [0.14, -0.42, 0.1]);
      for (const x of [-0.045, 0.045])
        s.put({ x: 0.14 + x, y: -0.42, z: 0.11, tilt: 2.4, roll: -x * 5 }, () =>
          s.block(0.045, 0.14, 0.05, c),
        );
    },
  }),
});

/** sits in a small saucer of its own and hovers; the hull is the `tint` */
export const alienPilot = model('alien-pilot', {
  tags: ['alien', 'space', 'enemy', 'flies', 'ufo', 'vehicle'],
  solid: { r: 0.8, h: 1.6 },
  tint: C.silver,
  variants: 3,
  build: none,
  parts: [
    ...head(
      [0, 0.24, 0],
      (s, { tint, variant }) => {
        s.lathe(
          [
            [0.26, -0.1],
            [0.6, 0.06],
            [0.86, 0.16],
            [0.86, 0.22],
            [0.58, 0.36],
            [0.42, 0.42],
          ],
          [tone(tint, 0.7), tone(tint, 0.8), C.violet, tint, tone(tint, 1.1)],
          { sides: 14, cap: C.dark, base: C.dark },
        );
        s.lathe(
          [
            [0.44, 0.41],
            [0.47, 0.46],
            [0.42, 0.5],
          ],
          C.slate,
          { sides: 14, cap: false, base: false },
        );
        s.at(0, 0.42, 0, () => {
          column(s, ALIEN[variant].suit, [0, 0, 0.34, 0.26], [0.12, 0, 0.3, 0.22]);
          s.put({ y: 0.1, scale: 0.82 }, () => alienHead(s, variant));
        });
        // half a windscreen and the engine's glow
        s.glow(() => {
          s.at(0, -0.13, 0, () => s.cyl(0.2, 0.05, C.cyan, { top: 0.24, sides: 10 }));
        });
        for (const a of [-0.55, 0, 0.55])
          s.put({ turn: a }, () =>
            s.put({ y: 0.46, z: 0.43, tilt: 0.12 }, () =>
              s.block(0.24, 0.12, 0.025, C.glass, { top: C.white }),
            ),
          );
      },
      undefined,
      [float(0.07), wag('z', 0.07, 0.25)],
    ),
    // the lights run around
    ...[0, 1].map((k): ModelPart => ({
      at: [0, 0.24, 0],
      build: (s) =>
        s.glow(() =>
          s.ring(
            5,
            0.855,
            () => s.at(0, 0.19, 0, () => lump(s, 0.12, 0.09, 0.07, k ? C.pink : C.yellow)),
            (k * TAU) / 10,
          ),
        ),
      motion: [
        float(0.07),
        wag('z', 0.07, 0.25),
        { kind: 'blink', period: WALK_PERIOD / 2, on: 0.5, phase: k / 2 },
      ],
    })),
  ],
});

const FACE: Eyes = { x: 0.105, y: 0.27, z: 0.225, r: 0.05, turn: 0.15 };
/** a human face looking to +z, from the neck up: friendly, big, without hair */
function face(s: Sculpt, skin: Color) {
  hull(
    s,
    { top: skin, belly: tone(skin, 0.85), cut: 0.4 },
    [-0.22, 0.27, 0.38, 0.38],
    [-0.14, 0.28, 0.52, 0.5],
    [0.14, 0.28, 0.52, 0.5],
    [0.23, 0.26, 0.42, 0.42],
  );
  s.at(0, 0.21, 0.23, () => lump(s, 0.09, 0.09, 0.1, tone(skin, 0.92)));
  eyes(s, FACE);
}

/** the suit's stripes are the `tint` */
export const astronautWalker = model('astronaut-walker', {
  tags: ['person', 'space', 'moon', 'npc', 'player', 'walks'],
  solid: { r: 0.32, h: 1.85 },
  tint: C.orange,
  variants: 2,
  build: none,
  parts: figure({
    stride: 0.4,
    reach: 0.4,
    hip: 0.15,
    shoulder: 0.32,
    torso: (s, { tint }) => {
      column(
        s,
        { back: C.white, cut: 0.45 },
        [0.46, 0, 0.42, 0.34],
        [0.6, 0, 0.52, 0.4],
        [0.98, 0, 0.58, 0.42],
        [1.1, 0, 0.4, 0.34],
      );
      column(s, { back: tint, cut: 0.45 }, [0.6, 0, 0.535, 0.415], [0.68, 0, 0.545, 0.42]);
      // the pack on the back with its tanks, the box on the chest
      s.at(0, 0.62, -0.32, () => {
        s.block(0.5, 0.56, 0.26, C.silver, { bevel: 0.05 });
        s.mirror(() => s.at(0.14, 0.1, -0.13, () => s.cyl(0.08, 0.5, tint, { sides: 8 })));
      });
      s.at(0, 0.76, 0.2, () => {
        s.block(0.3, 0.2, 0.09, C.slate, { bevel: 0.02 });
        s.glow(() => lamps(s));
      });
      column(s, C.slate, [1.08, 0, 0.44, 0.4], [1.15, 0, 0.42, 0.38]);
    },
    head: (s, { tint, variant }) => {
      hull(
        s,
        { top: C.white, cut: 0.5 },
        [-0.3, 0.3, 0.4, 0.42],
        [-0.2, 0.31, 0.62, 0.62],
        [0.06, 0.31, 0.66, 0.64],
        [0.18, 0.3, 0.6, 0.58],
      );
      if (variant) {
        // the visor is up: a face
        hull(s, { top: C.dark, cut: 0.5 }, [0.17, 0.29, 0.5, 0.46], [0.19, 0.29, 0.5, 0.46]);
        s.put({ y: 0.04, z: 0.02, scale: 0.86 }, () => face(s, 0xc88a5a));
        s.put({ y: 0.56, z: 0.16, tilt: -0.35 }, () =>
          hull(s, { top: C.gold, cut: 0.45 }, [0, 0, 0.5, 0.14], [0.13, -0.03, 0.42, 0.1]),
        );
      } else {
        hull(
          s,
          { top: C.gold, side: C.gold, belly: 0xb87820, cut: 0.5 },
          [0.14, 0.29, 0.54, 0.46],
          [0.26, 0.29, 0.44, 0.36],
          [0.31, 0.29, 0.26, 0.2],
        );
        s.put({ x: -0.13, y: 0.4, z: 0.262, turn: -0.4, tilt: -0.5 }, () =>
          lump(s, 0.13, 0.08, 0.03, C.white),
        );
      }
      s.mirror(() => s.at(0.3, 0.29, 0, () => s.cyl(0.11, 0.06, tint, { axis: 'x', sides: 8 })));
      tube(s, C.slate, [0.02, 0.02], [0.31, 0.38, -0.05], [0.33, 0.68, -0.05]);
      s.glow(() => s.at(0.33, 0.7, -0.05, () => lump(s, 0.07, 0.07, 0.07, C.red)));
    },
    shut: (s, { variant }) => {
      if (variant) s.put({ y: 0.04, z: 0.02, scale: 0.86 }, () => lids(s, FACE, 0xc88a5a));
    },
    leg: (s, { tint }) => {
      column(
        s,
        { back: C.white, cut: 0.45, open: true },
        [-0.42, 0, 0.21, 0.22],
        [0.04, 0, 0.25, 0.27],
      );
      column(s, { back: tint, cut: 0.45 }, [-0.32, 0, 0.235, 0.245], [-0.25, 0, 0.24, 0.25]);
      s.at(0, -0.56, 0.05, () => s.block(0.25, 0.17, 0.38, C.slate, { bevel: 0.05 }));
    },
    arm: (s, { tint }) => {
      lump(s, 0.24, 0.24, 0.26, C.white, 7);
      tube(s, C.white, [0.1, 0.09], [0.02, 0, 0], [0.11, -0.24, 0.02], [0.12, -0.4, 0.08]);
      s.put({ x: 0.075, y: -0.13, roll: -0.35 }, () =>
        s.at(0, -0.03, 0, () => s.cyl(0.108, 0.07, tint, { sides: 7 })),
      );
      s.at(0.12, -0.45, 0.1, () => lump(s, 0.19, 0.19, 0.19, C.slate, 7));
    },
  }),
});
/** three little lamps in a row */
function lamps(s: Sculpt) {
  for (const [x, c] of [
    [-0.08, C.red],
    [0, C.yellow],
    [0.08, C.green],
  ] as const)
    s.disc(0.026, c, { x, y: 0.11, z: 0.052, sides: 6 });
}

/** 0 the captain with hat, hook and wooden leg, 1 a sailor with a headscarf; the coat is the `tint` */
export const pirate = model('pirate', {
  tags: ['person', 'pirate', 'island', 'sea', 'npc', 'enemy', 'player', 'walks'],
  solid: { r: 0.3, h: 1.9 },
  tint: 0xb8324a,
  variants: 2,
  build: none,
  parts: figure({
    stride: 0.45,
    reach: 0.35,
    torso: (s, { tint, variant }) => {
      if (variant) {
        // a striped shirt
        for (let i = 0; i < 6; i++)
          column(
            s,
            i % 2 ? tint : C.white,
            [0.58 + i * 0.08, 0, 0.42 + i * 0.012, 0.3 + i * 0.005],
            [0.66 + i * 0.08, 0, 0.43 + i * 0.012, 0.305 + i * 0.005],
          );
        column(s, C.white, [1.06, 0, 0.42, 0.28], [1.12, 0, 0.24, 0.2]);
        column(s, C.navy, [0.46, 0, 0.38, 0.29], [0.6, 0, 0.44, 0.32]);
      } else {
        column(
          s,
          { back: tint, side: tint, front: C.bone },
          [0.56, 0, 0.44, 0.32],
          [0.94, 0, 0.52, 0.34],
          [1.12, 0, 0.32, 0.26],
        );
        // the long coat, open at the front
        s.mirror(() => {
          s.put({ x: 0.17, y: 0.34, z: 0.17 }, () =>
            s.extrude(
              [
                [0, 0],
                [0.13, 0.02],
                [0.09, 0.72],
                [-0.03, 0.72],
              ],
              0.05,
              tint,
            ),
          );
          s.put({ x: 0.115, y: 0.62, z: 0.202 }, () => {
            for (const y of [0, 0.14, 0.28])
              s.disc(0.026, C.yellow, { x: 0.05, y, z: 0.0, sides: 6 });
          });
        });
        column(
          s,
          { back: tint, front: tone(tint, 0.6) },
          [0.32, -0.06, 0.58, 0.26],
          [0.62, -0.02, 0.5, 0.32],
        );
      }
      column(s, C.woodDark, [0.6, 0, 0.48, 0.36], [0.68, 0, 0.48, 0.36]);
      s.at(0, 0.59, 0.185, () => s.block(0.13, 0.1, 0.03, C.yellow));
    },
    head: (s, { tint, variant }) => {
      face(s, C.skin);
      // an eye patch, a beard or stubble
      s.put({ x: 0.105, y: 0.28, z: 0.25 }, () =>
        s.block(0.15, 0.13, 0.05, C.ink, { y: -0.06, z: 0.015 }),
      );
      s.put({ y: 0.36, z: 0.02, roll: 0.3 }, () => s.block(0.535, 0.03, 0.46, C.ink));
      if (variant) {
        column(s, tint, [0.38, 0, 0.55, 0.52], [0.5, 0, 0.5, 0.46], [0.57, 0, 0.3, 0.28]);
        s.put({ x: -0.22, y: 0.4, z: -0.2, turn: 0.5 }, () => {
          for (const r of [-0.4, 0.3])
            s.put({ roll: Math.PI + r }, () => spike(s, 0.12, 0.26, 0.06, tint));
        });
        s.panel(0.16, 0.03, C.woodDark, { y: 0.12, z: 0.232 });
        s.at(-0.28, 0.18, 0, () => lump(s, 0.05, 0.08, 0.08, C.yellow));
        return;
      }
      const beard = C.dark;
      s.at(0, 0.1, 0.16, () => lump(s, 0.44, 0.24, 0.26, beard, 8));
      s.put({ y: -0.02, z: 0.24, roll: Math.PI, tilt: 0.15 }, () =>
        spike(s, 0.26, 0.24, 0.14, beard),
      );
      s.mirror(() =>
        s.put({ x: 0.08, y: 0.155, z: 0.28, roll: 1.35 }, () =>
          lump(s, 0.08, 0.2, 0.08, tone(beard, 1.4)),
        ),
      );
      // the hat, turned up in front
      s.at(0, 0.42, 0, () => {
        column(s, C.ink, [0, 0, 0.52, 0.48], [0.22, 0, 0.36, 0.34]);
        const brim = (z: number, k: number) =>
          s.at(0, 0, z, () =>
            s.extrude(
              [
                [-0.46, 0.02],
                [-0.24, -0.06],
                [0.24, -0.06],
                [0.46, 0.02],
                [0.3, 0.2 * k],
                [0, 0.32 * k],
                [-0.3, 0.2 * k],
              ],
              0.07,
              C.dark,
              { side: C.yellow },
            ),
          );
        s.put({ tilt: -0.12 }, () => brim(0.25, 1));
        s.put({ tilt: 0.12 }, () => brim(-0.25, 0.9));
        s.at(0, 0.0, 0.29, () =>
          s.tilt(-0.12, () =>
            s.pixels(
              ['.###.', '#o#o#', '#####', '.#.#.'],
              0.045,
              { '#': C.white, o: C.ink },
              { d: 0.02 },
            ),
          ),
        );
      });
    },
    shut: (s) =>
      s.put({ x: -0.105, y: 0.27, z: 0.225, turn: -0.15 }, () => {
        s.cyl(0.056, 0.031, tone(C.skin, 0.92), { axis: 'z', top: 0.043, sides: 8 });
        s.panel(0.075, 0.016, C.ink, { y: -0.02, z: 0.044 });
      }),
    leg: (s, { variant }, side) => {
      const pants = variant ? C.navy : 0x4a3a5c;
      column(s, { back: pants, cut: 0.4 }, [-0.3, 0, 0.19, 0.2], [0.04, 0, 0.21, 0.23]);
      if (!variant && side < 0) {
        s.at(0, -0.56, 0, () => s.cyl(0.05, 0.3, C.wood, { top: 0.075, sides: 7 }));
        return;
      }
      column(s, C.dark, [-0.46, 0, 0.18, 0.19], [-0.24, 0, 0.23, 0.24]);
      s.at(0, -0.56, 0.05, () => s.block(0.19, 0.12, 0.32, C.dark, { bevel: 0.03 }));
    },
    arm: (s, { tint, variant }, side) => {
      tube(
        s,
        variant ? C.white : tint,
        [0.09, 0.085],
        [0, 0, 0],
        [0.1, -0.24, 0.02],
        [0.1, -0.34, 0.08],
      );
      s.at(0.1, -0.38, 0.1, () => {
        if (!variant && side > 0) {
          s.at(0, 0.02, -0.01, () => lump(s, 0.17, 0.11, 0.17, C.yellow));
          tube(
            s,
            C.silver,
            [0.03, 0.022],
            [0, 0, 0],
            [0, -0.12, 0.02],
            [0, -0.19, 0.09],
            [0, -0.13, 0.16],
            [0, -0.06, 0.15],
          );
          return;
        }
        lump(s, 0.15, 0.15, 0.15, C.skin, 7);
        if (side < 0)
          s.put({ y: 0, z: 0.03, tilt: 1.0 }, () => {
            // a sabre
            s.at(0, 0.08, 0, () => lump(s, 0.2, 0.06, 0.2, C.yellow, 7));
            s.turn(-Math.PI / 2, () =>
              s.extrude(
                [
                  [-0.035, 0.08],
                  [0.045, 0.08],
                  [0.08, 0.4],
                  [0.17, 0.72],
                  [0.02, 0.5],
                ],
                0.035,
                C.silver,
                { side: C.white },
              ),
            );
          });
      });
    },
  }),
});

/** the plume and the shield are the `tint` */
export const knight = model('knight', {
  tags: ['person', 'castle', 'medieval', 'dungeon', 'npc', 'enemy', 'player', 'walks'],
  solid: { r: 0.32, h: 1.9 },
  tint: C.blue,
  variants: 2,
  build: none,
  parts: figure({
    stride: 0.4,
    reach: 0.3,
    shoulder: 0.32,
    torso: (s, { tint, variant }) => {
      const steel = variant ? 0x4a3f66 : C.steel;
      column(
        s,
        { back: steel, cut: 0.45 },
        [0.6, 0, 0.42, 0.32],
        [0.92, 0, 0.56, 0.4],
        [1.12, 0, 0.34, 0.28],
      );
      // the tabard in the team's colour
      s.at(0, 0.38, 0.19, () =>
        s.extrude(
          [
            [-0.16, 0.06],
            [0, 0],
            [0.16, 0.06],
            [0.17, 0.62],
            [-0.17, 0.62],
          ],
          0.05,
          tint,
        ),
      );
      s.at(0, 0.38, -0.19, () =>
        s.extrude(
          [
            [-0.16, 0.06],
            [0, 0],
            [0.16, 0.06],
            [0.17, 0.62],
            [-0.17, 0.62],
          ],
          0.05,
          tint,
        ),
      );
      column(s, tone(steel, 0.75), [0.44, 0, 0.4, 0.3], [0.6, 0, 0.42, 0.33]);
      column(s, C.woodDark, [0.6, 0, 0.47, 0.46], [0.68, 0, 0.47, 0.46]);
      s.at(0, 0.76, 0.217, () =>
        s.pixels(
          ['..#..', '..#..', '#####', '..#..', '..#..'],
          0.04,
          { '#': C.yellow },
          { d: 0.015 },
        ),
      );
    },
    head: (s, { tint, variant }) => {
      const steel = variant ? 0x4a3f66 : C.silver;
      column(
        s,
        { back: steel, front: tone(steel, 1.08), cut: 0.5 },
        [0, 0, 0.42, 0.42],
        [0.1, 0.01, 0.52, 0.52],
        [0.4, 0, 0.52, 0.52],
        [0.54, 0, 0.32, 0.32],
      );
      // the visor: a dark slit with eyes behind, breathing holes
      s.at(0, 0.27, 0.262, () => s.block(0.4, 0.1, 0.05, C.ink));
      s.glow(() =>
        s.mirror(() =>
          s.disc(0.03, variant ? C.red : C.yellow, { x: 0.1, y: 0.32, z: 0.3, sides: 6 }),
        ),
      );
      s.at(0, 0.02, 0.28, () => s.block(0.05, 0.44, 0.045, variant ? C.rust : C.gold));
      s.mirror(() => {
        for (const y of [0.11, 0.18]) s.disc(0.02, C.dark, { x: 0.1, y, z: 0.284, sides: 5 });
      });
      // the plume
      s.at(0, 0.52, 0, () => {
        hull(
          s,
          { top: tint, cut: 0.4 },
          [-0.42, -0.12, 0.07, 0.2],
          [-0.32, 0.06, 0.12, 0.28],
          [-0.1, 0.14, 0.13, 0.26],
          [0.12, 0.1, 0.1, 0.18],
          [0.2, 0.04, 0.05, 0.08],
        );
      });
      if (variant)
        s.mirror(() =>
          tube(s, C.bone, [0.06, 0.015], [0.22, 0.42, 0], [0.38, 0.5, 0], [0.44, 0.7, 0]),
        );
    },
    leg: (s, { variant }) => {
      const steel = variant ? 0x4a3f66 : C.steel;
      column(
        s,
        { back: tone(steel, 0.8), cut: 0.4, open: true },
        [-0.44, 0, 0.17, 0.18],
        [0.04, 0, 0.21, 0.22],
      );
      s.at(0, -0.24, 0.06, () => lump(s, 0.19, 0.16, 0.16, steel));
      s.at(0, -0.56, 0.05, () => s.block(0.2, 0.14, 0.34, steel, { bevel: 0.05 }));
    },
    arm: (s, { tint, variant }, side) => {
      const steel = variant ? 0x4a3f66 : C.steel;
      s.at(0.02, 0.02, 0, () => lump(s, 0.29, 0.26, 0.32, steel, 8));
      tube(
        s,
        tone(steel, 0.8),
        [0.075, 0.07],
        [0.03, -0.04, 0],
        [0.1, -0.26, 0.02],
        [0.08, -0.36, 0.14],
      );
      s.at(0.08, -0.38, 0.17, () => lump(s, 0.16, 0.16, 0.16, steel));
      if (side < 0)
        s.put({ x: 0.08, y: -0.36, z: 0.18, tilt: 0.55, scale: 1.15 }, () =>
          sword(s, variant ? 0xb08ae0 : C.silver),
        );
      else
        s.put({ x: 0.14, y: -0.62, z: 0.26, turn: 0.4 }, () => {
          const line: [number, number][] = [
            [0, 0],
            [0.2, 0.18],
            [0.24, 0.52],
            [-0.24, 0.52],
            [-0.2, 0.18],
          ];
          s.extrude(line, 0.05, C.gold, { back: C.wood });
          s.at(0, 0.04, 0.012, () =>
            s.extrude(
              line.map(([x, y]): [number, number] => [x * 0.82, y * 0.86]),
              0.05,
              tint,
            ),
          );
          s.at(0, 0.18, 0.04, () =>
            s.pixels(['.#.', '###', '###', '.#.'], 0.055, { '#': C.yellow }, { d: 0.012 }),
          );
        });
    },
  }),
});

/** copies of a piece of scenery: [x, z, variant, scale, turn] */
const around = (m: Model, list: readonly (readonly number[])[]): Placed[] =>
  list.map(([x, z, variant = 0, scale = 1, turn], i) => ({
    model: m,
    x,
    z,
    variant,
    scale,
    turn: turn ?? i * 1.7,
    seed: i + 1,
  }));

export const PACK: ModelPack = {
  id: 'creatures',
  title: 'Creatures & Robots',
  about: 'Animals, monsters and machines that walk, fly and swim: opponents, NPCs and decoration.',
  models: [
    cow,
    pig,
    sheep,
    horse,
    chicken,
    duck,
    dog,
    wolf,
    fox,
    cat,
    bear,
    rabbit,
    deer,
    elephant,
    monkey,
    crocodile,
    frog,
    turtle,
    snake,
    snail,
    penguin,
    parrot,
    seagull,
    owl,
    crab,
    seal,
    dolphin,
    shark,
    sharkFin,
    fish,
    octopus,
    jellyfish,
    bee,
    butterfly,
    spider,
    bat,
    raptor,
    longNeck,
    slime,
    ghost,
    zombieWalker,
    zombieRunner,
    zombieBrute,
    skeleton,
    mummy,
    batSwarm,
    eyeballMonster,
    plantMonster,
    mimic,
    mushroomCreature,
    golem,
    dragon,
    giantCrab,
    tentacle,
    robot,
    drone,
    walkerMech,
    turretBot,
    vacuumBot,
    clockworkSpider,
    alien,
    alienPilot,
    astronautWalker,
    pirate,
    knight,
  ],
  scenes: [
    {
      id: 'meadow',
      title: 'Auf der Weide',
      size: 8,
      ground: C.grass,
      sky: 0x8ac8e8,
      view: { yaw: 0.5, pitch: 0.42, dist: 12 },
      items: [
        ...around(setTree, [
          [-6.4, -5.6, 0, 1.2],
          [-3.4, -6.8, 1, 1.3],
          [0.2, -7, 0, 1.1],
          [3.4, -6.6, 2, 1.1],
          [6.4, -6.2, 1, 1.2],
          [-7.2, -2, 1, 1],
          [-7.2, 2.4, 0, 0.9],
        ]),
        ...around(setFence, [
          [-3, -3.6, 0, 1, 0],
          [-1, -3.6, 0, 1, 0],
          [1, -3.6, 0, 1, 0],
          [3, -3.6, 0, 1, 0],
          [5, -3.6, 0, 1, 0],
        ]),
        ...around(setGrass, [
          [-2.6, 3.2, 1],
          [0.9, 3.6, 0],
          [2.8, 2.9, 1],
          [4.6, 0.6, 1],
          [-4.8, 0.6, 1],
          [-1.4, 0.2, 0],
          [1.6, -0.6, 1],
          [-5.4, 4, 0],
          [5.6, 3.6, 0],
          [-0.4, 5, 1],
          [3.6, 5, 0],
        ]),
        ...around(setRock, [
          [-6.6, -0.2, 0, 1],
          [6.2, -1.4, 0, 0.8],
        ]),
        { model: horse, x: -3.1, z: -1.7, turn: 0.75 },
        { model: horse, x: 4.8, z: -5, turn: -0.5, variant: 1 },
        { model: cow, x: 0.7, z: -1.6, turn: 0.35 },
        { model: cow, x: 3.7, z: -1.3, turn: -0.35, variant: 1 },
        { model: sheep, x: -1.4, z: 1.6, turn: 0.9 },
        { model: sheep, x: -2.9, z: 2, turn: 0.1, variant: 1 },
        { model: pig, x: 1.2, z: 1.5, turn: 0.2 },
        { model: chicken, x: 2.7, z: 1.4, turn: -0.4 },
        { model: chicken, x: 3.4, z: 2.1, turn: 0.4, variant: 2 },
        { model: chicken, x: 2.9, z: 2.6, turn: 0.9, variant: 2 },
        { model: chicken, x: 4.2, z: 1.7, turn: 0, variant: 1 },
        { model: dog, x: 0.1, z: 3.5, turn: 0.3 },
        { model: cat, x: 1.7, z: 3.8, turn: -0.2, variant: 1 },
        { model: duck, x: -4.4, z: 3.6, turn: 0.9, variant: 1 },
        { model: rabbit, x: -1.7, z: 4.4, turn: 0.6 },
        { model: butterfly, x: -0.7, y: 1.5, z: 2.6, turn: 0.5 },
        { model: bee, x: 2.3, y: 1.3, z: 0.3, turn: 0.8 },
        { model: elephant, x: -5.9, z: -2.9, turn: 0.8, variant: 1 },
      ],
    },
    {
      id: 'reef',
      title: 'Im Riff',
      size: 8,
      ground: 0x3f8fae,
      sky: 0x0f4a80,
      view: { yaw: 0.45, pitch: 0.3, dist: 11.5 },
      items: [
        ...around(setRock, [
          [-5.6, -4.4, 2, 2.6],
          [-2.4, -6.2, 2, 2],
          [5.6, -4.6, 2, 2.4],
          [2.4, -6, 2, 1.7],
          [6.4, 1.6, 2, 1.2],
          [-6.2, 1.8, 2, 1.3],
          [0.4, 0.6, 2, 0.9],
        ]),
        ...around(setCoral, [
          [-4.4, -2.6, 0, 1.3],
          [-6, -1.2, 1, 1.5],
          [-3.4, -4.4, 1, 1.7],
          [4.2, -3, 2, 1.4],
          [5.4, -1.2, 1, 1.4],
          [3.2, -4.8, 1, 1.8],
          [-0.2, -5, 0, 1.5],
          [1.1, 0.9, 0, 0.9],
          [-3.4, 3.4, 2, 1],
          [4.4, 3, 0, 1],
          [-5.6, 3.8, 1, 1.1],
        ]),
        { model: shark, x: 0.4, y: 2.1, z: -2.4, turn: 0.75 },
        { model: dolphin, x: -4.2, y: 3, z: -2.6, turn: 1, scale: 1.1 },
        { model: octopus, x: -1.8, z: 1.4, turn: 0.4, scale: 1.2 },
        { model: turtle, x: 2.9, y: 1.1, z: 0.4, turn: -0.35, variant: 1, scale: 1.2 },
        { model: crab, x: 1.4, z: 3, turn: 0.2 },
        { model: jellyfish, x: 4.4, y: 2.3, z: -2.2 },
        { model: jellyfish, x: 5.5, y: 1.4, z: -0.4, tint: 0xff8ad0, scale: 0.8 },
        { model: jellyfish, x: -5.6, y: 1.8, z: 0.2, tint: C.teal, scale: 0.9 },
        { model: tentacle, x: 3.4, z: -5.4, turn: 0.4, scale: 1.3 },
        { model: seal, x: -4.4, y: 1.3, z: 1.6, turn: 0.9 },
        ...[0, 1, 2, 3, 0, 1, 0, 2, 3].map((variant, i) => ({
          model: fish,
          variant,
          x: -1.6 + ((i * 37) % 11) * 0.42,
          y: 0.8 + ((i * 5) % 7) * 0.24,
          z: 0.4 + ((i * 3) % 5) * 0.75,
          turn: 1.1 - (i % 3) * 0.2,
          scale: 1.15,
        })),
      ],
    },
    {
      id: 'graveyard',
      title: 'Um Mitternacht',
      size: 8,
      ground: 0x4a5a58,
      sky: 0x1c1440,
      night: true,
      view: { yaw: 0.42, pitch: 0.32, dist: 11.5 },
      items: [
        ...around(setGrave, [
          [-3, -2.6, 0, 1, 0.2],
          [-1, -3.1, 1, 1, 0],
          [3.4, -2.2, 0, 1, -0.3],
          [4.8, 0.4, 1, 1, -0.4],
          [-4.8, 0.4, 0, 1, 0.5],
          [-5.4, -3.6, 2, 1.2],
          [5.2, -4.4, 2, 1.3],
          [1.2, -5.4, 2, 1],
        ]),
        ...around(setRock, [
          [-6, 2.2, 3, 0.8],
          [5.8, 2.8, 3, 0.9],
          [2.6, -4.2, 3, 0.8],
        ]),
        { model: lantern, x: -2, z: -1.2 },
        { model: lantern, x: 6, z: 1 },
        { model: dragon, x: -0.9, z: -5, turn: 0.4 },
        { model: golem, x: 2.6, z: -2.9, turn: 0.1, variant: 2 },
        { model: zombieWalker, x: -0.8, z: 1, turn: 0.2 },
        { model: zombieWalker, x: -3.2, z: 0.6, turn: 0.55, variant: 1 },
        { model: zombieRunner, x: 0.9, z: 2.2, turn: 0.1 },
        { model: zombieBrute, x: -4, z: -1.5, turn: 0.6 },
        { model: skeleton, x: 2.4, z: 0.6, turn: -0.1, variant: 1 },
        { model: mummy, x: 3.6, z: -0.7, turn: -0.2 },
        { model: ghost, x: -1.8, y: 0.2, z: 2.7, turn: 0.4 },
        { model: ghost, x: 3.9, y: 1.9, z: -2.4, turn: 0, variant: 1 },
        { model: batSwarm, x: -4.6, y: 2.2, z: -2.2, turn: 0.5 },
        { model: slime, x: 2.5, z: 2.9, turn: 0.1, variant: 1 },
        { model: slime, x: 3.6, z: 3.2, turn: 0.4, scale: 0.6, tint: C.pink },
        { model: mimic, x: -3.4, z: 3.1, turn: 0.7 },
        { model: spider, x: 0.2, z: 3.9, turn: 0.3 },
        { model: owl, x: 4.9, y: 1.1, z: -0.1, turn: 0 },
        { model: eyeballMonster, x: -1, y: 2.7, z: -0.7, turn: 0.4 },
      ],
    },
    {
      id: 'moonbase',
      title: 'Besuch auf dem Mond',
      size: 8,
      ground: 0x8a82a6,
      sky: 0x140c2c,
      night: true,
      view: { yaw: 0.5, pitch: 0.36, dist: 11.8 },
      items: [
        ...around(setMoon, [
          [-4.6, -4, 0, 1.4],
          [4.6, -4.8, 0, 1.8],
          [5.4, 2.8, 0, 0.9],
          [-6, 1.2, 0, 1],
          [-2.6, -2.4, 1],
          [2.6, -2.4, 1],
          [-2.6, 2, 1],
          [2.6, 2, 1],
          [-6.6, -0.6, 2, 1.1],
          [6, -1.2, 2, 1.4],
          [1.6, -6, 2, 1.5],
        ]),
        ...around(setRock, [
          [-6.4, -5.4, 1, 1.8],
          [-1, -6.4, 1, 1.5],
          [6.8, -3, 1, 1.3],
          [-5.4, 3.8, 1, 0.8],
          [4.4, 4.6, 1, 0.6],
        ]),
        { model: walkerMech, x: 0, z: -2, turn: 0.35 },
        { model: robot, x: 1.6, z: 1.2, turn: 0.1 },
        { model: robot, x: 3, z: 0.4, turn: 0.2, variant: 1, tint: C.pink },
        { model: robot, x: 4.4, z: -0.6, turn: 0, variant: 2, tint: C.orange },
        { model: astronautWalker, x: -0.9, z: 1.9, turn: 0.5 },
        { model: astronautWalker, x: -2.8, z: 0.1, turn: 0.7, variant: 1, tint: C.blue },
        { model: alien, x: 1.2, z: 4, turn: 0.4 },
        { model: alien, x: -3.9, z: 1.9, turn: 0.9, variant: 2 },
        { model: alien, x: -4.4, z: 0.4, turn: 0.8, variant: 1 },
        { model: alienPilot, x: -3.4, y: 2.6, z: -2.6, turn: 0.6, tint: C.pink },
        { model: alienPilot, x: 4, y: 2.8, z: -3.4, turn: 0.2, variant: 2 },
        { model: drone, x: 2.6, y: 2.2, z: -0.2, turn: 0.4 },
        { model: drone, x: -1.9, y: 2.1, z: 0.6, turn: 0.7, tint: C.cyan },
        { model: turretBot, x: -5.2, z: -1.2, turn: 0.6 },
        { model: clockworkSpider, x: 2.3, z: 3.2, turn: 0.2 },
        { model: vacuumBot, x: -1.6, z: 3.6, turn: 0.8, variant: 1 },
      ],
    },
  ],
};
