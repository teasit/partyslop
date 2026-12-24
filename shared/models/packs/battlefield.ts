/**
 * Battlefield & industry: toy soldiers' vehicles, field fortifications, ruins, a castle set with
 * siege engines, and heavy industry – chunky, with silhouettes that read from the side.
 *
 * What drives or flies looks to +z as every model does; for a side view turn it by a quarter:
 *
 *   modelSprite(tank, { view: 'side', scale: 10, ...FACE_RIGHT, tint })   // drives to the right
 *
 * What is built in pieces (walls, bridges, rails, pipes, girders, belts) runs along x, so its side
 * view needs no turn; `GRID` says how long the pieces are.
 */
import { model, type ModelPack } from '../model.ts';
import { C } from '../palette.ts';
import { mixColor, tone, type Color, type Sculpt, type V2, type V3 } from '../sculpt.ts';
import {
  ARMY,
  KHAKI,
  bentPipe,
  brokenWall,
  cartWheel,
  hullLine,
  lattice,
  loft,
  plate,
  profile,
  puffs,
  rect,
  ringWall,
  sandbag,
  spindle,
  stones,
  taper,
  track,
  wheel,
} from '../parts/battlefield-shapes.ts';
import { barrel, chest, crate, lantern } from './basics.ts';

/** the turn that shows a vehicle from its side, driving to the right (left: the negative) */
export const FACE_RIGHT = { turn: Math.PI / 2 };
/** the length along x (m) of the pieces that fit together */
export const GRID = { castle: 3, bridge: 4, rail: 3, pipe: 2, belt: 3, girder: 3 } as const;
/** the top of the rails: put locomotives and wagons at this height */
export const RAIL_TOP = 0.2;
/** where the parts of a tank sit: `tank-top` on `tank-base`, `tank-barrel` in the top (m) */
export const TANK_MOUNT = { turret: 0.98, gun: 0.3 } as const;

/** headlamps on the front, a pair */
const lamps = (s: Sculpt, x: number, y: number, z: number, r = 0.08) =>
  s.mirror(() => {
    s.at(x, y, z - 0.05, () => s.cyl(r * 1.25, 0.06, C.slate, { axis: 'z', sides: 8 }));
    s.glow(() => s.disc(r, 0xfff0b0, { x, y, z: z + 0.02, sides: 8 }));
  });

// ---- vehicles ---------------------------------------------------------------------------------

/** a tank's hull: light, heavy (skirts, exhausts) or the carrier of the rockets */
function tankHull(s: Sculpt, variant: number, c: Color) {
  const heavy = variant === 1;
  const [w, z0, z1] = heavy ? [0.86, -1.45, 1.4] : [0.74, -1.3, 1.3];
  s.mirror(() => {
    track(s, w, z0, z1, 0.66, 0.42, tone(c, 0.95), heavy ? 5 : 4);
    // the fender, bent down in front
    profile(
      s,
      [
        [z0 - 0.02, 0.68],
        [z1 - 0.15, 0.68],
        [z1 + 0.1, 0.52],
        [z1 + 0.14, 0.58],
        [z1 - 0.12, 0.76],
        [z0 - 0.02, 0.76],
      ],
      0.48,
      tone(c, 1.1),
      { x: w },
    );
    if (heavy)
      for (let i = 0; i < 3; i++)
        s.block(0.05, 0.34, 0.74, tone(c, i % 2 ? 0.82 : 0.92), {
          x: w + 0.27,
          y: 0.4,
          z: i * 0.78 - 0.8,
        });
    // exhausts at the back
    s.at(w * 0.55, 0.86, z0 - 0.02, () => s.cyl(0.09, 0.3, C.rust, { axis: 'z', sides: 6 }));
  });
  profile(
    s,
    [
      [z0 + 0.1, 0.3],
      [z1 - 0.35, 0.22],
      [z1 + 0.02, 0.6],
      [z1 - 0.42, 0.98],
      [z0 + 0.15, 0.98],
      [z0 - 0.04, 0.8],
    ],
    w * 2 - 0.44,
    c,
    { rim: tone(c, 0.96) },
  );
  // the engine's grille, a tow bar, the driver's slit
  for (let i = 0; i < 3; i++)
    s.block(0.8, 0.05, 0.08, tone(c, 0.6), { y: 0.97, z: z0 + 0.28 + i * 0.16 });
  s.put({ y: 0.8, z: z1 - 0.21, tilt: 0.71 }, () =>
    s.block(0.5, 0.05, 0.16, C.dark, { y: 0, z: 0 }),
  );
  lamps(s, w - 0.02, 0.86, z1 - 0.16, 0.09);
}

/** its turret, standing on y = 0 */
function tankTurret(s: Sculpt, variant: number, c: Color) {
  if (variant === 2) {
    // a turntable with two arms that hold the launcher
    s.cyl(0.58, 0.14, tone(c, 0.75), { top: 0.52, sides: 10 });
    s.mirror(() =>
      profile(
        s,
        [
          [-0.3, 0.12],
          [0.3, 0.12],
          [0.12, 0.62],
          [-0.12, 0.62],
        ],
        0.12,
        c,
        { x: 0.56 },
      ),
    );
    return;
  }
  const k = variant === 1 ? 1.15 : 1;
  const o = (w: number, z0: number, z1: number, y: number): V3[] =>
    [
      [-w * 0.55, y, z1],
      [w * 0.55, y, z1],
      [w, y, z1 - 0.3],
      [w, y, z0 + 0.25],
      [w * 0.6, y, z0],
      [-w * 0.6, y, z0],
      [-w, y, z0 + 0.25],
      [-w, y, z1 - 0.3],
    ].map(([x, h, z]) => [x * k, h, z * k]);
  s.cyl(0.5 * k, 0.08, C.dark, { sides: 10 });
  loft(
    s,
    [o(0.62, -0.8, 0.6, 0.06), o(0.68, -0.9, 0.64, 0.22), o(0.46, -0.62, 0.36, 0.62)],
    [tone(c, 0.9), c],
    tone(c, 1.12),
  );
  // the hatch with its rim, a box at the back, an aerial with a pennant
  s.at(-0.16, 0.62, -0.2, () => {
    s.cyl(0.25, 0.1, tone(c, 0.8), { sides: 8, cap: tone(c, 1.02) });
    if (variant === 1) {
      s.at(0, 0.1, 0, () => s.cyl(0.18, 0.12, tone(c, 0.7), { sides: 8 }));
      s.at(0, 0.2, 0.05, () => s.cyl(0.05, 0.5, C.coal, { axis: 'z', sides: 6 }));
    }
  });
  s.beam([0.34, 0.5, -0.5], [0.34, 1.25, -0.66], 0.05, C.coal);
  s.sheet(
    [
      [0.34, 1.0, -0.62],
      [0.34, 1.13, -1.0],
      [0.34, 1.25, -0.66],
    ],
    C.yellow,
  );
}

/** its gun, along +z from the mount: a long one, a fat one, or six rockets */
function tankGun(s: Sculpt, variant: number, c: Color) {
  if (variant === 2) {
    s.block(0.94, 0.62, 1.5, c, { y: 0.02, z: 0.05, top: tone(c, 1.12) });
    for (const z of [-0.5, 0.6]) s.block(0.98, 0.66, 0.12, tone(c, 0.8), { y: 0, z });
    for (const x of [-0.29, 0, 0.29])
      for (const y of [0.18, 0.47])
        s.at(x, y, 0.72, () => {
          s.cyl(0.13, 0.1, C.ink, { axis: 'z', sides: 8 });
          s.at(0, 0, 0.08, () => s.cyl(0.1, 0.24, C.red, { axis: 'z', sides: 8, top: 0.02 }));
        });
    return;
  }
  const [r, l] = variant === 1 ? [0.15, 1.95] : [0.105, 1.65];
  s.at(0, 0, 0.3, () => {
    s.block(r * 4, r * 3, 0.4, tone(c, 0.8), { y: -r * 1.5, z: 0.1 });
    s.cyl(r * 1.25, l * 0.45, tone(c, 0.9), { axis: 'z', sides: 8 });
    s.cyl(r, l, tone(c, 1.02), { axis: 'z', sides: 8 });
    s.at(0, 0, l - 0.05, () => s.cyl(r * 1.55, 0.3, C.coal, { axis: 'z', sides: 8 }));
    s.disc(r * 0.8, C.ink, { z: l + 0.262, sides: 8 });
  });
}

/** the turret looks round, the gun goes along and nods */
const LOOK = { kind: 'sway', axis: 'y', angle: 0.35, period: 7 } as const;

export const tank = model('tank', {
  tags: ['tank', 'vehicle', 'army', 'artillery', 'team', 'war', 'rocket'],
  solid: { w: 2.1, d: 2.7, h: 1.7 },
  tint: ARMY,
  variants: 3,
  build: (s, { variant, tint }) => tankHull(s, variant, tint),
  parts: [
    {
      at: [0, TANK_MOUNT.turret, 0],
      motion: LOOK,
      build: (s, { variant, tint }) => tankTurret(s, variant, tint),
    },
    {
      at: [0, TANK_MOUNT.turret + TANK_MOUNT.gun, 0],
      motion: [LOOK, { kind: 'sway', axis: 'x', angle: 0.09, period: 4.5 }],
      build: (s, { variant, tint }) =>
        s.tilt(variant === 2 ? -0.42 : -0.16, () => tankGun(s, variant, tint)),
    },
  ],
});

/** The parts of a tank one by one, for games that aim: see TANK_MOUNT for where they sit. */
export const tankBase = model('tank-base', {
  tags: ['tank', 'vehicle', 'part', 'artillery', 'team'],
  solid: { w: 2.1, d: 2.7, h: 1 },
  tint: ARMY,
  variants: 3,
  build: (s, { variant, tint }) => tankHull(s, variant, tint),
});
export const tankTop = model('tank-top', {
  tags: ['tank', 'turret', 'part', 'defence', 'team'],
  solid: { r: 0.55, h: 0.7 },
  tint: ARMY,
  variants: 3,
  build: (s, { variant, tint }) => tankTurret(s, variant, tint),
});
export const tankBarrel = model('tank-barrel', {
  tags: ['tank', 'gun', 'part', 'artillery', 'rocket', 'team'],
  free: true,
  tint: ARMY,
  variants: 3,
  build: (s, { variant, tint }) => tankGun(s, variant, tint),
});

export const jeep = model('jeep', {
  tags: ['car', 'vehicle', 'army', 'scout', 'team'],
  solid: { w: 1.5, d: 2.5, h: 1.4 },
  tint: ARMY,
  build(s, { tint }) {
    s.mirror(() => {
      for (const z of [-0.78, 0.82]) wheel(s, 0.66, 0.36, z, 0.36, 0.26, tone(tint, 0.9));
      // fenders over the front wheels
      profile(
        s,
        [
          [0.34, 0.66],
          [1.22, 0.66],
          [1.22, 0.74],
          [1.1, 0.82],
          [0.5, 0.82],
          [0.34, 0.74],
        ],
        0.36,
        tone(tint, 1.1),
        { x: 0.62 },
      );
      s.block(0.32, 0.34, 0.4, tone(tint, 0.72), {
        x: 0.27,
        y: 0.62,
        z: -0.16,
        top: tone(tint, 0.8),
      });
      s.block(0.32, 0.42, 0.1, tone(tint, 0.72), { x: 0.27, y: 0.86, z: -0.36 });
    });
    // floor, bonnet, tub
    s.block(1.1, 0.22, 2.36, tone(tint, 0.8), { y: 0.4 });
    s.block(0.8, 0.34, 0.92, tint, { y: 0.6, z: 0.74, top: tone(tint, 1.12), bevel: 0.05 });
    s.mirror(() =>
      profile(
        s,
        [
          [-1.2, 0.6],
          [0.3, 0.6],
          [0.3, 0.98],
          [0.1, 0.74],
          [-0.42, 0.74],
          [-0.56, 0.98],
          [-1.2, 0.98],
        ],
        0.09,
        tint,
        { x: 0.58 },
      ),
    );
    s.block(1.08, 0.38, 0.09, tint, { y: 0.6, z: -1.16 });
    // the grille and its lamps
    for (const x of [-0.18, -0.06, 0.06, 0.18])
      s.block(0.05, 0.2, 0.03, C.dark, { x, y: 0.64, z: 1.21 });
    lamps(s, 0.44, 0.74, 1.24, 0.09);
    s.block(1.3, 0.12, 0.1, C.coal, { y: 0.42, z: 1.27 });
    // the windscreen, folded back a little
    s.put({ y: 0.94, z: 0.28, tilt: -0.25 }, () => {
      s.block(1.06, 0.07, 0.07, C.coal, {});
      s.block(1.06, 0.07, 0.07, C.coal, { y: 0.44 });
      for (const x of [-0.5, 0, 0.5]) s.block(0.06, 0.4, 0.06, C.coal, { x, y: 0.05 });
      s.sheet(
        [
          [-0.5, 0.06, 0],
          [0.5, 0.06, 0],
          [0.5, 0.46, 0],
          [-0.5, 0.46, 0],
        ],
        C.glass,
      );
    });
    s.put({ x: 0.27, y: 0.92, z: 0.12, tilt: -0.9 }, () =>
      s.torus(0.15, 0.03, C.dark, { sides: 8, tube: 4 }),
    );
    // the spare wheel, a jerrycan, an aerial
    s.at(-0.18, 0.72, -1.36, () => {
      s.cyl(0.32, 0.18, C.dark, { axis: 'z', sides: 10, base: C.coal });
      s.at(0, 0, -0.03, () => s.cyl(0.16, 0.1, C.steel, { axis: 'z', sides: 8 }));
    });
    s.block(0.22, 0.34, 0.16, C.red, { x: 0.36, y: 0.56, z: -1.3, top: C.coral });
    s.beam([0.48, 0.95, -1.05], [0.48, 1.85, -1.25], 0.05, C.coal);
    s.sheet(
      [
        [0.48, 1.62, -1.2],
        [0.48, 1.74, -1.56],
        [0.48, 1.85, -1.25],
      ],
      C.yellow,
    );
  },
});

/** a snub-nosed lorry's cab and frame; the bed starts at z = 0.35 and is 1.02 m high */
function lorry(s: Sculpt, c: Color) {
  s.mirror(() => {
    for (const z of [-1.55, -0.7, 1.35]) wheel(s, 0.72, 0.42, z, 0.42, 0.32, C.steel);
    // mudguards over the front wheels
    profile(
      s,
      [
        [0.82, 0.62],
        [0.98, 0.9],
        [1.72, 0.9],
        [1.95, 0.62],
        [1.95, 0.74],
        [1.8, 1.0],
        [0.92, 1.0],
        [0.72, 0.62],
      ],
      0.4,
      tone(c, 0.85),
      { x: 0.7 },
    );
    s.block(0.12, 0.1, 0.5, C.coal, { x: 0.84, y: 0.42, z: 0.55 });
  });
  s.block(0.9, 0.24, 3.9, C.coal, { y: 0.44, z: -0.05 });
  // bonnet and cab as one silhouette
  profile(
    s,
    [
      [0.42, 0.68],
      [2.0, 0.68],
      [2.02, 1.16],
      [1.4, 1.28],
      [1.2, 1.98],
      [0.42, 2.0],
    ],
    1.24,
    c,
    { rim: tone(c, 1.04) },
  );
  s.block(1.36, 0.09, 0.98, tone(c, 0.8), { y: 1.99, z: 0.82, top: tone(c, 1.1) });
  s.mirror(() =>
    s.sheet(
      [
        [0.632, 1.34, 1.2],
        [0.632, 1.34, 0.62],
        [0.632, 1.82, 0.62],
        [0.632, 1.82, 1.06],
      ],
      C.glass,
    ),
  );
  s.sheet(
    [
      [-0.52, 1.36, 1.396],
      [0.52, 1.36, 1.396],
      [0.52, 1.88, 1.25],
      [-0.52, 1.88, 1.25],
    ],
    C.glass,
  );
  s.block(0.06, 0.6, 0.05, tone(c, 0.8), { y: 1.32, z: 1.34 });
  for (const y of [0.78, 0.9, 1.02]) s.block(0.6, 0.06, 0.04, C.dark, { y, z: 2.03 });
  lamps(s, 0.5, 0.96, 2.06, 0.1);
  s.block(1.5, 0.16, 0.12, C.steel, { y: 0.5, z: 2.06 });
}

export const armyTruck = model('army-truck', {
  tags: ['truck', 'vehicle', 'army', 'supply', 'rocket', 'launcher', 'team'],
  solid: { w: 1.7, d: 4.1, h: 2.3 },
  tint: ARMY,
  variants: 3,
  build(s, { tint, variant, rnd }) {
    lorry(s, tint);
    const bed = tone(tint, 0.85);
    s.block(1.6, 0.14, 2.4, C.woodDark, { y: 0.88, z: -0.88, top: C.wood });
    if (variant === 0) {
      // a canvas tilt over hoops, open at the back
      const arch: V2[] = [
        [-0.78, 0],
        [0.78, 0],
        [0.78, 0.82],
        [0.56, 1.14],
        [-0.56, 1.14],
        [-0.78, 0.82],
      ];
      s.block(1.66, 0.3, 2.42, bed, { y: 0.96, z: -0.88 });
      s.at(0, 1.2, -0.88, () => {
        s.extrude(arch, 2.3, KHAKI, { side: KHAKI, back: C.ink });
        for (const z of [-1.12, -0.38, 0.38, 1.1])
          s.at(0, -0.02, z, () =>
            s.scaled([1.035, 1.03, 1], () =>
              s.extrude(arch, 0.09, tone(KHAKI, 0.82), { side: tone(KHAKI, 0.86) }),
            ),
          );
      });
      return;
    }
    if (variant === 1) {
      // rockets on a tilted rack
      s.at(0, 1.02, -1.0, () => {
        s.cyl(0.55, 0.16, C.coal, { sides: 10 });
        s.mirror(() => s.beam([0.4, 0.1, -0.1], [0.4, 0.98, 0.5], 0.14, C.slate));
        s.put({ y: 0.32, z: -0.55, tilt: -0.5 }, () => {
          for (const z of [0.12, 1.0, 1.7]) s.block(1.42, 0.62, 0.1, bed, { z, y: -0.02 });
          for (const x of [-0.52, -0.17, 0.17, 0.52])
            for (const y of [0.14, 0.44])
              s.at(x, y, -0.05, () => {
                s.cyl(0.13, 1.95, C.bone, { axis: 'z', sides: 7, base: C.dark });
                s.at(0, 0, 1.95, () => s.cyl(0.13, 0.3, C.red, { axis: 'z', sides: 7, top: 0.02 }));
              });
        });
      });
      return;
    }
    // open: boards around, crates and a drum
    s.mirror(() => {
      for (const y of [1.06, 1.3]) s.block(0.07, 0.18, 2.4, C.woodLight, { x: 0.79, y, z: -0.88 });
      for (const z of [-2.02, -0.88, 0.26]) s.block(0.1, 0.56, 0.1, bed, { x: 0.82, y: 0.98, z });
    });
    s.block(1.5, 0.42, 0.07, C.woodLight, { y: 1.04, z: -2.08 });
    for (const [x, z, h, c] of [
      [-0.35, -0.2, 0.7, C.wood],
      [0.38, -0.25, 0.5, C.olive],
      [-0.3, -1.6, 0.55, C.olive],
    ] as const) {
      s.block(0.66, h, 0.66, c, { x, z, y: 1.02, top: tone(c, 1.2) });
      s.block(0.7, 0.09, 0.7, tone(c, 1.25), { x, z, y: 1.02 + h * 0.6 });
    }
    s.at(0.36, 1.02, -1.35, () => s.cyl(0.3, 0.8, C.red, { sides: 10, cap: tone(C.red, 0.7) }));
    s.put({ x: -0.3, y: 1.57, z: -1.6, turn: rnd() }, () =>
      s.block(0.4, 0.3, 0.4, C.wood, { top: C.woodLight }),
    );
  },
});

export const halfTrack = model('half-track', {
  tags: ['vehicle', 'army', 'transport', 'team'],
  solid: { w: 1.9, d: 3.8, h: 1.8 },
  tint: ARMY,
  build(s, { tint }) {
    const c = tint;
    s.mirror(() => {
      track(s, 0.76, -1.95, 0.35, 0.68, 0.42, tone(c, 0.95), 4);
      wheel(s, 0.76, 0.4, 1.4, 0.4, 0.3, tone(c, 0.95));
      profile(
        s,
        [
          [0.92, 0.6],
          [1.06, 0.9],
          [1.74, 0.9],
          [1.92, 0.6],
          [1.94, 0.74],
          [1.8, 1.0],
          [0.98, 1.0],
          [0.8, 0.7],
        ],
        0.4,
        tone(c, 1.1),
        { x: 0.74 },
      );
      // sloped sides of the open box
      profile(
        s,
        [
          [-2.0, 0.74],
          [0.5, 0.74],
          [0.5, 1.55],
          [-0.1, 1.42],
          [-2.05, 1.42],
        ],
        0.1,
        c,
        { x: 0.88, rim: tone(c, 1.15) },
      );
    });
    s.block(1.1, 0.3, 3.7, C.coal, { y: 0.36, z: -0.1 });
    s.block(1.7, 0.1, 2.5, tone(c, 0.6), { y: 0.72, z: -0.77 });
    s.block(1.7, 0.64, 0.1, c, { y: 0.76, z: -1.96 });
    // bonnet, armoured cab with slits
    profile(
      s,
      [
        [0.45, 0.6],
        [1.98, 0.6],
        [2.0, 1.02],
        [0.95, 1.2],
        [0.78, 1.56],
        [0.45, 1.56],
      ],
      1.16,
      c,
      { rim: tone(c, 1.06) },
    );
    s.block(1.72, 0.48, 0.08, tone(c, 0.92), { y: 1.06, z: 0.6 });
    s.mirror(() => {
      s.block(0.34, 0.1, 0.05, C.ink, { x: 0.32, y: 1.32, z: 0.86 });
      s.block(0.03, 0.12, 0.3, C.ink, { x: 0.935, y: 1.26, z: 0.2 });
    });
    for (const y of [0.68, 0.8, 0.92]) s.block(0.64, 0.06, 0.05, C.dark, { y, z: 1.985 });
    lamps(s, 0.74, 1.08, 1.8, 0.09);
    // benches, and a machine gun behind a shield
    s.mirror(() =>
      s.block(0.3, 0.3, 1.7, C.wood, { x: 0.62, y: 0.82, z: -0.95, top: C.woodLight }),
    );
    s.at(0, 0.8, -0.35, () => {
      s.cyl(0.08, 1.05, C.coal, { sides: 6 });
      s.at(0, 1.1, 0, () => {
        s.block(0.2, 0.2, 0.7, C.slate, { y: -0.1 });
        s.at(0, 0.02, 0.3, () => s.cyl(0.065, 0.95, C.coal, { axis: 'z', sides: 6 }));
        s.mirror(() => s.block(0.3, 0.56, 0.06, tone(c, 0.85), { x: 0.26, y: -0.22, z: 0.4 }));
      });
    });
  },
});
// ---- aircraft ---------------------------------------------------------------------------------

/** `n` blades around +z (a propeller), or around y with `flat` (a rotor) */
function blades(s: Sculpt, n: number, r: number, w: number, c: Color, tip: Color, flat = false) {
  const one = (i: number) => {
    const at = (a: number, b: number, q: Color) => {
      if (flat)
        plate(
          s,
          [
            [-w / 2, a],
            [w / 2, a],
            [w / 2, b],
            [-w / 2, b],
          ],
          0.05,
          q,
          tone(q, 0.8),
        );
      else s.block(w, b - a, 0.05, q, { y: a });
    };
    const turned = (i / n) * Math.PI * 2;
    s.put(flat ? { turn: turned } : { roll: turned }, () => {
      at(0.02, r * 0.82, c);
      at(r * 0.82, r, tip);
    });
  };
  for (let i = 0; i < n; i++) one(i);
}

export const armyHelicopter = model('army-helicopter', {
  tags: ['helicopter', 'aircraft', 'rotor', 'army', 'rescue', 'team'],
  solid: { w: 1.6, d: 3.4, h: 2.2 },
  tint: ARMY,
  variants: 2,
  build(s, { tint, variant }) {
    const c = tint;
    const belly = tone(c, 0.78);
    const slim = variant === 1;
    s.at(0, 1.18, 0.35, () => {
      // the cabin: glass in front, a belly in a darker tone
      const line: V2[] = slim
        ? [
            [0.24, -1.25],
            [0.5, -0.8],
            [0.56, 0.1],
            [0.5, 0.75],
            [0.3, 1.25],
            [0, 1.42],
          ]
        : [
            [0.26, -1.3],
            [0.66, -0.85],
            [0.78, -0.1],
            [0.74, 0.45],
            [0.46, 0.98],
            [0, 1.16],
          ];
      spindle(
        s,
        line,
        (up, k) =>
          k > 2 && up > -0.35
            ? up > 0.8 && k === 3
              ? c
              : C.glass
            : up < -0.35
              ? belly
              : up > 0.5
                ? tone(c, 1.08)
                : c,
        { sides: 10, squash: slim ? 1.15 : 0.95 },
      );
      // window frames
      s.block(0.07, 0.07, slim ? 0.8 : 0.6, c, { y: slim ? 0.42 : 0.5, z: slim ? 0.85 : 0.72 });
      if (!slim)
        s.mirror(() => {
          // the sliding door, a round window
          s.block(0.06, 0.72, 0.7, tone(c, 0.88), { x: 0.74, y: -0.36, z: -0.15 });
          s.block(0.05, 0.34, 0.42, C.glass, { x: 0.765, y: -0.06, z: -0.13 });
        });
      else
        s.mirror(() => {
          // stub wings with rocket pods, a gun under the nose
          s.block(0.62, 0.1, 0.42, tone(c, 0.9), { x: 0.78, y: -0.16, z: -0.15 });
          s.at(0.98, -0.32, -0.55, () => {
            s.cyl(0.17, 0.86, C.slate, { axis: 'z', sides: 8 });
            s.at(0, 0, 0.86, () => s.cyl(0.13, 0.14, C.red, { axis: 'z', sides: 8, top: 0.03 }));
          });
        });
      if (slim)
        s.at(0, -0.56, 0.7, () => {
          s.ball(0.17, C.coal, { sides: 7, rings: 4 });
          s.cyl(0.06, 0.7, C.coal, { axis: 'z', sides: 6 });
        });
      // engine hump and exhausts
      s.block(slim ? 0.6 : 0.8, 0.34, 1.2, tone(c, 0.92), {
        y: slim ? 0.5 : 0.56,
        z: -0.35,
        bevel: 0.12,
        top: tone(c, 1.05),
      });
      s.mirror(() =>
        s.at(slim ? 0.24 : 0.3, slim ? 0.68 : 0.74, -1.1, () =>
          s.cyl(0.11, 0.3, C.rust, { axis: 'z', sides: 6, base: C.ink }),
        ),
      );
      s.at(0, 0.84, -0.2, () => s.cyl(0.1, 0.36, C.coal, { sides: 6 }));
      // the boom with its fins
      s.at(0, 0.12, 0, () => {
        s.put({ z: -1.2, tilt: Math.PI }, () =>
          s.cyl(0.26, 1.9, c, { axis: 'z', top: 0.13, sides: 8 }),
        );
        profile(
          s,
          [
            [-3.35, 0.95],
            [-3.02, 0.95],
            [-2.6, 0.02],
            [-3.0, -0.12],
          ],
          0.1,
          tone(c, 0.9),
        );
        profile(
          s,
          [
            [-3.18, 0.62],
            [-2.86, 0.62],
            [-2.78, 0.44],
            [-3.1, 0.44],
          ],
          0.13,
          C.yellow,
        );
        s.block(1.1, 0.07, 0.34, tone(c, 0.9), { y: 0, z: -2.55 });
      });
    });
    // skids
    s.mirror(() => {
      s.beam([0.62, 0.05, -0.75], [0.62, 0.05, 1.25], 0.1, C.coal);
      s.beam([0.62, 0.05, 1.25], [0.62, 0.22, 1.5], 0.1, C.coal);
      for (const z of [-0.3, 0.85]) s.beam([0.62, 0.08, z], [0.3, 0.72, z], 0.09, C.slate);
    });
  },
  parts: [
    {
      at: [0, 2.42, 0.15],
      motion: { kind: 'spin', speed: 13 },
      build(s) {
        s.at(0, -0.08, 0, () => s.cyl(0.16, 0.14, C.coal, { sides: 8 }));
        s.turn(0.35, () => blades(s, 4, 2.1, 0.2, C.coal, C.yellow, true));
      },
    },
    {
      at: [0.14, 1.92, -2.62],
      motion: { kind: 'spin', axis: 'x', speed: 17 },
      build: (s) => s.turn(Math.PI / 2, () => blades(s, 3, 0.52, 0.12, C.coal, C.yellow)),
    },
  ],
});

/** wheels under a plane */
const gear = (s: Sculpt, x: number, y: number, z: number, r: number, spat: Color) =>
  s.mirror(() => {
    s.beam([x * 0.75, y, z], [x, r, z], 0.09, C.slate);
    wheel(s, x, r, z, r, 0.16, spat, { sides: 8 });
  });

export const propPlane = model('prop-plane', {
  tags: ['plane', 'aircraft', 'propeller', 'fighter', 'biplane', 'team'],
  solid: { w: 3.6, d: 3.2, h: 1.5 },
  tint: C.red,
  variants: 2,
  build(s, { tint, variant }) {
    const c = tint;
    const belly = mixColor(c, C.white, 0.72);
    const bi = variant === 1;
    s.put({ y: 1.0, tilt: 0 }, () => {
      spindle(
        s,
        bi
          ? [
              [0.1, -1.75],
              [0.34, -0.7],
              [0.42, 0.2],
              [0.44, 0.8],
              [0.3, 1.05],
            ]
          : [
              [0.08, -1.85],
              [0.32, -0.8],
              [0.43, 0.1],
              [0.44, 0.75],
              [0.27, 1.15],
            ],
        (up, k) =>
          k === 3 ? (bi ? C.silver : C.yellow) : up < -0.35 ? belly : up > 0.75 ? tone(c, 1.1) : c,
        { sides: 10, squash: 1.08 },
      );
      if (bi) {
        // two wings with struts, an open cockpit with a windscreen
        for (const [y, z, k] of [
          [-0.24, 0.32, 0.92],
          [0.92, 0.46, 1],
        ] as const)
          s.at(0, y, z, () =>
            plate(
              s,
              [
                [-1.95 * k, -0.3],
                [-1.8 * k, -0.4],
                [1.8 * k, -0.4],
                [1.95 * k, -0.3],
                [1.95 * k, 0.25],
                [1.75 * k, 0.4],
                [-1.75 * k, 0.4],
                [-1.95 * k, 0.25],
              ],
              0.1,
              c,
              belly,
            ),
          );
        s.mirror(() => {
          for (const z of [0.12, 0.62]) {
            s.beam([1.4, -0.2, z], [1.4, 0.88, z + 0.12], 0.07, C.woodLight);
            s.beam([0.26, 0.3, z], [0.4, 0.88, z + 0.12], 0.07, C.woodLight);
          }
          s.block(0.36, 0.02, 0.74, C.white, { x: 1.3, y: 0.965, z: 0.46 });
        });
        s.at(0, 0.36, -0.25, () => s.cyl(0.24, 0.1, C.woodDark, { sides: 8, cap: C.ink }));
        s.sheet(
          [
            [-0.2, 0.42, 0.02],
            [0.2, 0.42, 0.02],
            [0.17, 0.64, -0.06],
            [-0.17, 0.64, -0.06],
          ],
          C.glass,
        );
      } else {
        // a low wing with bent-up tips, a glass canopy
        s.mirror(() =>
          s.put({ x: 0.2, y: -0.2, z: 0.2, roll: 0.1 }, () =>
            plate(
              s,
              [
                [0, -0.5],
                [1.55, -0.3],
                [1.75, -0.05],
                [1.65, 0.25],
                [0, 0.45],
              ],
              0.11,
              c,
              belly,
            ),
          ),
        );
        s.mirror(() =>
          s.put({ x: 1.35, y: -0.02, z: 0.2, roll: 0.1 }, () =>
            s.block(0.3, 0.02, 0.44, C.white, { y: 0.01 }),
          ),
        );
        profile(
          s,
          [
            [-0.75, 0.3],
            [0.38, 0.4],
            [0.14, 0.72],
            [-0.3, 0.74],
          ],
          0.42,
          C.glass,
          { rim: tone(C.glass, 1.1) },
        );
        s.block(0.46, 0.4, 0.07, tone(c, 0.85), { y: 0.36, z: -0.1 });
        s.mirror(() => s.at(0.3, 0.16, 0.7, () => s.block(0.16, 0.12, 0.4, C.coal)));
      }
      // tail
      plate(
        s,
        [
          [-0.8, -1.72],
          [0.8, -1.72],
          [0.72, -1.36],
          [0.1, -1.18],
          [-0.1, -1.18],
          [-0.72, -1.36],
        ],
        0.08,
        c,
        belly,
      );
      profile(
        s,
        [
          [-1.9, 0.05],
          [-1.2, 0.18],
          [-1.55, 0.78],
          [-1.86, 0.84],
        ],
        0.1,
        c,
      );
      profile(
        s,
        [
          [-1.9, 0.45],
          [-1.38, 0.45],
          [-1.5, 0.64],
          [-1.89, 0.64],
        ],
        0.13,
        C.white,
      );
    });
    gear(s, 0.52, 0.76, 0.6, 0.24, C.yellow);
    s.beam([0, 0.86, -1.55], [0, 0.6, -1.72], 0.08, C.slate);
  },
  parts: [
    {
      at: [0, 1.0, 1.2],
      motion: { kind: 'spin', axis: 'z', speed: 15 },
      build(s) {
        s.at(0, 0, -0.08, () => s.cyl(0.17, 0.34, C.coal, { axis: 'z', sides: 8, top: 0.03 }));
        blades(s, 3, 0.76, 0.16, C.dark, C.yellow);
      },
    },
  ],
});

/** the engines of the bomber: x, y, z of the propellers */
const ENGINES: V3[] = [
  [-2.15, 1.36, 0.92],
  [-1.12, 1.3, 1.02],
  [1.12, 1.3, 1.02],
  [2.15, 1.36, 0.92],
];

export const bomber = model('bomber', {
  tags: ['plane', 'aircraft', 'propeller', 'airstrike', 'big', 'team'],
  solid: { w: 5.6, d: 5, h: 2 },
  tint: ARMY,
  build(s, { tint }) {
    const c = tint;
    const belly = mixColor(c, C.bone, 0.55);
    s.at(0, 1.2, 0, () => {
      spindle(
        s,
        [
          [0.14, -2.75],
          [0.4, -1.5],
          [0.56, -0.2],
          [0.58, 1.1],
          [0.46, 1.75],
          [0.2, 2.1],
        ],
        (up, k, i) =>
          k >= 4
            ? i % 2
              ? C.glass
              : tone(C.glass, 0.8)
            : up < -0.35
              ? belly
              : up > 0.75
                ? tone(c, 1.08)
                : c,
        { sides: 10, squash: 1.1 },
      );
      // cockpit, a turret on the back, bomb bay doors
      profile(
        s,
        [
          [0.75, 0.52],
          [1.62, 0.4],
          [1.3, 0.86],
          [0.85, 0.9],
        ],
        0.56,
        C.glass,
      );
      s.block(0.62, 0.07, 0.6, c, { y: 0.87, z: 1.04 });
      s.at(0, 0.5, -0.75, () => s.dome(0.3, C.glass, { sides: 8, rings: 3 }));
      s.at(0, 0.66, -0.8, () =>
        s.put({ tilt: Math.PI + 0.2 }, () => s.cyl(0.05, 0.7, C.coal, { axis: 'z', sides: 5 })),
      );
      s.block(0.42, 0.06, 1.3, C.coal, { y: -0.66, z: 0 });
      s.mirror(() => {
        s.put({ x: 0.3, y: 0, z: 0.35, roll: 0.05 }, () => {
          plate(
            s,
            [
              [0, -0.75],
              [2.45, -0.35],
              [2.8, -0.12],
              [2.7, 0.18],
              [0, 0.6],
            ],
            0.16,
            c,
            belly,
          );
          plate(
            s,
            [
              [2.2, -0.37],
              [2.45, -0.33],
              [2.45, 0.24],
              [2.2, 0.28],
            ],
            0.18,
            C.yellow,
          );
        });
        // tail with two fins
        plate(
          s,
          [
            [0, -2.7],
            [1.2, -2.6],
            [1.2, -2.2],
            [0, -1.95],
          ].map(([x, z]) => [x, z] as V2),
          0.1,
          c,
          belly,
        );
        profile(
          s,
          [
            [-2.85, -0.2],
            [-2.35, -0.25],
            [-2.2, 0.2],
            [-2.5, 0.8],
            [-2.85, 0.8],
          ],
          0.12,
          tone(c, 0.95),
          { x: 1.2 },
        );
        profile(
          s,
          [
            [-2.87, 0.36],
            [-2.28, 0.36],
            [-2.36, 0.56],
            [-2.87, 0.56],
          ],
          0.15,
          C.yellow,
          { x: 1.2 },
        );
        s.block(0.05, 0.16, 1.2, C.glass, { x: 0.53, y: 0.12, z: -0.2 });
      });
    });
    for (const [x, y, z] of ENGINES)
      s.at(x, y, z, () =>
        spindle(
          s,
          [
            [0.1, -1.1],
            [0.25, -0.6],
            [0.28, -0.2],
            [0.2, -0.04],
          ],
          (_, k) => (k === 2 ? C.slate : tone(c, 0.86)),
          { sides: 8 },
        ),
      );
    gear(s, 1.12, 1.1, 0.55, 0.32, C.steel);
    s.beam([0, 0.9, -2.3], [0, 0.16, -2.45], 0.1, C.slate);
    s.mirror(() => wheel(s, 0.06, 0.16, -2.45, 0.16, 0.1, C.steel, { sides: 8 }));
  },
  parts: ENGINES.map((at, i) => ({
    at,
    motion: { kind: 'spin', axis: 'z', speed: i % 2 ? 14 : -14 },
    build(s) {
      s.at(0, 0, -0.05, () => s.cyl(0.12, 0.24, C.yellow, { axis: 'z', sides: 6, top: 0.02 }));
      s.roll(i, () => blades(s, 3, 0.52, 0.12, C.dark, C.yellow));
    },
  })),
});

export const jet = model('jet', {
  tags: ['plane', 'aircraft', 'fast', 'airstrike', 'team'],
  solid: { w: 2.8, d: 4, h: 1.4 },
  tint: C.blue,
  build(s, { tint }) {
    const c = C.silver;
    const belly = tone(C.steel, 0.85);
    s.at(0, 0.95, 0, () => {
      spindle(
        s,
        [
          [0.34, -1.75],
          [0.46, -0.9],
          [0.46, 0.3],
          [0.34, 1.3],
          [0.16, 2.0],
          [0, 2.45],
        ],
        (up, k) => (k >= 4 ? tint : up < -0.35 ? belly : c),
        { sides: 8, squash: 0.9 },
      );
      profile(
        s,
        [
          [-0.35, 0.36],
          [1.35, 0.26],
          [0.85, 0.66],
          [0.2, 0.74],
        ],
        0.4,
        C.glass,
        { rim: tone(C.glass, 1.08) },
      );
      s.block(0.44, 0.3, 0.07, c, { y: 0.4, z: 0.5 });
      s.mirror(() => {
        // delta wings with a coloured edge and a missile at the tip
        s.at(0.3, -0.06, 0, () => {
          plate(
            s,
            [
              [0, -1.35],
              [1.45, -1.3],
              [1.45, -0.85],
              [0, 0.95],
            ],
            0.1,
            c,
            belly,
          );
          plate(
            s,
            [
              [0.95, -1.34],
              [1.47, -1.32],
              [1.47, -0.83],
              [0.95, -0.2],
            ],
            0.13,
            tint,
          );
          s.at(1.5, 0, -1.5, () => {
            s.cyl(0.09, 1.0, C.white, { axis: 'z', sides: 6 });
            s.at(0, 0, 1.0, () => s.cyl(0.09, 0.24, C.red, { axis: 'z', sides: 6, top: 0.01 }));
          });
        });
        // air intakes, tail planes, leaning fins
        s.block(0.26, 0.42, 1.3, tone(c, 0.86), { x: 0.5, y: -0.28, z: -0.1 });
        s.block(0.2, 0.34, 0.03, C.ink, { x: 0.5, y: -0.24, z: 0.56 });
        s.at(0.3, -0.05, -1.65, () =>
          plate(
            s,
            [
              [0, -0.42],
              [0.85, -0.55],
              [0.85, -0.25],
              [0, 0.3],
            ],
            0.08,
            c,
            belly,
          ),
        );
        s.put({ x: 0.26, y: 0.24, roll: -0.22 }, () => {
          profile(
            s,
            [
              [-2.0, 0.95],
              [-1.65, 0.95],
              [-0.95, 0],
              [-1.8, 0],
            ],
            0.09,
            c,
          );
          profile(
            s,
            [
              [-2.02, 0.97],
              [-1.63, 0.97],
              [-1.42, 0.68],
              [-1.96, 0.68],
            ],
            0.12,
            tint,
          );
        });
      });
      s.at(0, 0, -1.72, () =>
        s.put({ turn: Math.PI }, () => {
          s.cyl(0.36, 0.26, C.coal, { axis: 'z', sides: 8, top: 0.3 });
          s.glow(() => {
            s.disc(0.24, C.orange, { z: 0.275, sides: 8 });
            s.disc(0.13, C.yellow, { z: 0.29, sides: 8 });
          });
        }),
      );
    });
    gear(s, 0.55, 0.7, -0.5, 0.19, C.steel);
    s.beam([0, 0.75, 1.3], [0, 0.2, 1.3], 0.09, C.slate);
    s.mirror(() => wheel(s, 0.07, 0.17, 1.3, 0.17, 0.1, C.steel, { sides: 8 }));
  },
});

export const airship = model('airship', {
  tags: ['airship', 'zeppelin', 'aircraft', 'big', 'landmark', 'team'],
  free: true,
  tint: C.orange,
  build(s, { tint }) {
    // the envelope in gores; bands at both ends in the tint
    s.at(0, 2.5, 0, () => {
      spindle(
        s,
        [
          [0, -4.2],
          [0.62, -3.6],
          [1.2, -2.4],
          [1.52, -0.9],
          [1.55, 0.7],
          [1.28, 2.2],
          [0.72, 3.4],
          [0, 4.0],
        ],
        (up, k, i) => {
          const c = k < 2 || k > 4 ? tint : C.bone;
          return tone(c, i % 2 ? 0.93 : 1.05);
        },
        { sides: 14 },
      );
      for (const [z, r] of [
        [-1.65, 1.4],
        [1.45, 1.46],
      ])
        s.at(0, 0, z, () =>
          s.tilt(Math.PI / 2, () =>
            s.torus(r, 0.07, tone(tint, 0.8), { sides: 14, tube: 4, y: 0 }),
          ),
        );
      s.at(0, 0, 3.92, () => s.ball(0.16, C.gold, { sides: 6, rings: 4 }));
      for (let i = 0; i < 4; i++)
        s.roll((i * Math.PI) / 2, () =>
          profile(
            s,
            [
              [-4.5, 1.55],
              [-3.75, 1.5],
              [-2.7, 0.7],
              [-3.9, 0.25],
              [-4.35, 0.5],
            ],
            0.12,
            tone(tint, i % 2 ? 0.9 : 0.8),
          ),
        );
    });
    // the gondola on its struts
    s.mirror(() => {
      for (const z of [-0.85, 1.05]) s.beam([0.36, 0.72, z], [0.62, 1.2, z], 0.08, C.woodDark);
      s.glow(() => {
        for (const z of [-0.65, -0.1, 0.45, 1.0])
          s.block(0.03, 0.26, 0.34, 0xffe08a, { x: 0.46, y: 0.4, z });
      });
      s.beam([0.4, 0.45, -0.95], [0.95, 0.62, -0.95], 0.08, C.coal);
      s.at(0.95, 0.62, -1.3, () =>
        s.cyl(0.18, 0.7, C.slate, { axis: 'z', sides: 8, base: C.coal }),
      );
    });
    loft(
      s,
      [rect(0.5, 2.3, 0, 0.1), rect(0.92, 2.9, 0.25, 0.15), rect(0.92, 2.9, 0.78, 0.15)],
      [C.woodDark, C.wood],
      C.woodLight,
    );
    s.block(1.04, 0.09, 3.05, tone(tint, 0.85), { y: 0.78, z: 0.15 });
    s.sheet(
      [
        [-0.36, 0.34, 1.62],
        [0.36, 0.34, 1.62],
        [0.36, 0.7, 1.62],
        [-0.36, 0.7, 1.62],
      ],
      C.glass,
    );
  },
  parts: ([-1, 1] as const).map((x) => ({
    at: [x * 0.95, 0.62, -1.36],
    motion: { kind: 'spin', axis: 'z', speed: x * 11 },
    build: (s) => blades(s, 4, 0.5, 0.13, C.woodDark, C.yellow),
  })),
});
// ---- on the water: y = 0 is the water line -------------------------------------------------------

/** a round hole in a hull */
const porthole = (s: Sculpt, x: number, y: number, z: number, r = 0.11, c: Color = 0xffe08a) =>
  s.put({ x, y, z, turn: Math.PI / 2 }, () => {
    s.cyl(r * 1.4, 0.04, C.gold, { axis: 'z', sides: 8 });
    s.glow(() => s.disc(r, c, { z: 0.05, sides: 8 }));
  });

export const landingCraft = model('landing-craft', {
  tags: ['boat', 'ship', 'army', 'beach', 'transport', 'team'],
  solid: { w: 2.4, d: 5, h: 1.6 },
  free: true,
  tint: C.steel,
  variants: 2,
  build(s, { tint }) {
    const c = tint;
    // the flat bottom rises at the bow
    profile(
      s,
      [
        [-2.5, -0.1],
        [-2.2, -0.35],
        [1.6, -0.35],
        [2.4, 0.12],
        [2.4, 0.2],
        [-2.5, 0.2],
      ],
      2.3,
      C.rust,
    );
    s.block(2.2, 0.06, 4.5, C.wood, { y: 0.19, z: 0.05, top: C.woodLight });
    s.mirror(() => {
      profile(
        s,
        [
          [-2.53, 0.16],
          [2.42, 0.16],
          [2.42, 1.3],
          [1.7, 1.3],
          [1.3, 1.02],
          [-1.1, 1.02],
          [-1.3, 1.3],
          [-2.53, 1.3],
        ],
        0.16,
        c,
        { x: 1.1, rim: tone(c, 1.14) },
      );
      for (const z of [-0.6, 0.3, 1.2])
        s.block(0.09, 0.7, 0.12, tone(c, 0.8), { x: 1.2, y: 0.2, z });
      // tyres as fenders
      for (const z of [-1.7, 1.75])
        s.put({ x: 1.24, y: 0.62, z, roll: Math.PI / 2 }, () =>
          s.torus(0.23, 0.08, C.dark, { sides: 8, tube: 5, y: 0 }),
        );
    });
    s.block(2.1, 1.1, 0.14, c, { y: 0.18, z: -2.42, top: tone(c, 1.14) });
    // the helmsman's stand
    s.block(1.0, 1.35, 0.9, tone(c, 0.92), { x: 0, y: 0.24, z: -1.85, top: C.coal });
    s.block(1.12, 0.1, 1.05, tone(c, 1.1), { y: 1.95, z: -1.85 });
    s.mirror(() => {
      for (const z of [-2.2, -1.5]) s.block(0.09, 0.4, 0.09, tone(c, 0.8), { x: 0.42, y: 1.57, z });
    });
    s.sheet(
      [
        [-0.4, 1.6, -1.44],
        [0.4, 1.6, -1.44],
        [0.4, 1.94, -1.44],
        [-0.4, 1.94, -1.44],
      ],
      C.glass,
    );
    s.beam([0.4, 2.02, -2.2], [0.4, 2.9, -2.35], 0.06, C.coal);
    s.sheet(
      [
        [0.4, 2.55, -2.3],
        [0.4, 2.7, -2.75],
        [0.4, 2.88, -2.34],
      ],
      C.yellow,
    );
  },
  // the ramp: closed, or let down on the beach (variant 1)
  parts: [
    {
      at: [0, 0.2, 2.42],
      motion: { kind: 'sway', axis: 'x', angle: 0.025, period: 3 },
      build: (s, { variant, tint }) =>
        s.tilt(variant ? 1.68 : 0.12, () => {
          s.block(2.02, 1.5, 0.12, tone(tint, 0.88), { top: tone(tint, 1.1) });
          for (const y of [0.25, 0.6, 0.95, 1.3]) s.block(1.8, 0.09, 0.17, tone(tint, 1.12), { y });
        }),
    },
  ],
});

export const submarine = model('submarine', {
  tags: ['boat', 'ship', 'underwater', 'periscope', 'team'],
  solid: { w: 1.4, d: 6, h: 1.6 },
  free: true,
  tint: C.slate,
  build(s, { tint }) {
    const c = tint;
    s.at(0, 0.1, 0, () => {
      spindle(
        s,
        [
          [0.1, -3.1],
          [0.42, -2.3],
          [0.74, -1.1],
          [0.8, 0.5],
          [0.72, 1.9],
          [0.45, 2.75],
          [0, 3.05],
        ],
        (up, k) => (up < -0.2 ? tone(C.rust, k % 2 ? 0.95 : 1.05) : up > 0.75 ? tone(c, 1.2) : c),
        { sides: 12, squash: 0.95 },
      );
      s.block(0.72, 0.12, 4.3, C.coal, { y: 0.7, z: 0.1, top: tone(C.woodDark, 1.15) });
      s.mirror(() => {
        for (const z of [-1.0, -0.35, 0.95, 1.6]) porthole(s, 0.72, 0.16, z, 0.1);
        s.at(0.62, -0.05, 2.2, () =>
          plate(
            s,
            [
              [-0.2, -0.3],
              [0.45, -0.2],
              [0.45, 0.05],
              [-0.2, 0.3],
            ],
            0.09,
            tone(c, 0.85),
          ),
        );
        plate(
          s,
          [
            [0.1, -3.0],
            [0.95, -2.95],
            [0.95, -2.65],
            [0.1, -2.2],
          ],
          0.1,
          tone(c, 0.85),
        );
      });
      profile(
        s,
        [
          [-3.2, -0.75],
          [-2.8, -0.75],
          [-2.3, 0],
          [-2.8, 0.75],
          [-3.2, 0.75],
        ],
        0.12,
        tone(c, 0.85),
      );
    });
    // the tower: rounded, with a band
    s.at(0, 0.85, 0.3, () => {
      const o = (w: number, z0: number, z1: number, y: number): V3[] => [
        [-w * 0.4, y, z1],
        [w * 0.4, y, z1],
        [w, y, z1 - 0.32],
        [w, y, z0 + 0.4],
        [w * 0.25, y, z0],
        [-w * 0.25, y, z0],
        [-w, y, z0 + 0.4],
        [-w, y, z1 - 0.32],
      ];
      loft(
        s,
        [
          o(0.42, -0.85, 0.75, 0),
          o(0.38, -0.75, 0.62, 0.62),
          o(0.42, -0.82, 0.68, 0.64),
          o(0.4, -0.78, 0.66, 0.86),
        ],
        [tone(c, 1.05), C.yellow, C.yellow],
        C.coal,
      );
      porthole(s, 0.4, 0.34, -0.02, 0.1);
      s.put({ turn: Math.PI }, () => porthole(s, 0.4, 0.34, -0.02, 0.1));
      s.beam([-0.15, 0.8, -0.35], [-0.15, 1.75, -0.35], 0.05, C.coal);
    });
    // rails along the deck
    for (const z of [1.3, 2.1]) s.beam([0, 0.85, z], [0, 1.25, z], 0.06, C.steel);
    s.beam([0, 1.25, 1.3], [0, 1.22, 2.1], 0.05, C.steel);
  },
  parts: [
    {
      at: [0.1, 1.7, 0.45],
      motion: { kind: 'sway', axis: 'y', angle: 1.1, period: 8 },
      build(s) {
        s.cyl(0.075, 0.85, C.steel, { sides: 6 });
        s.at(0, 0.85, -0.08, () => s.cyl(0.11, 0.34, C.steel, { axis: 'z', sides: 6 }));
        s.glow(() => s.disc(0.075, C.cyan, { y: 0.85, z: 0.275, sides: 6 }));
      },
    },
    {
      at: [0, 0.1, -3.25],
      motion: { kind: 'spin', axis: 'z', speed: 6 },
      build(s) {
        s.at(0, 0, -0.1, () => s.cyl(0.12, 0.26, C.gold, { axis: 'z', sides: 6 }));
        blades(s, 4, 0.52, 0.22, C.gold, C.yellow);
      },
    },
  ],
});

/** a ship's gun turret with two barrels, standing on y = 0 */
function shipTurret(s: Sculpt, c: Color) {
  s.cyl(0.4, 0.12, C.coal, { sides: 10 });
  const o = (w: number, z0: number, z1: number, y: number): V3[] => [
    [-w * 0.7, y, z1],
    [w * 0.7, y, z1],
    [w, y, z1 - 0.3],
    [w, y, z0],
    [-w, y, z0],
    [-w, y, z1 - 0.3],
  ];
  loft(s, [o(0.42, -0.45, 0.45, 0.1), o(0.36, -0.4, 0.3, 0.46)], c, tone(c, 1.15));
  s.mirror(() =>
    s.put({ x: 0.16, y: 0.28, z: 0.3, tilt: -0.18 }, () => {
      s.cyl(0.075, 0.95, C.coal, { axis: 'z', sides: 6 });
      s.at(0, 0, 0.86, () => s.cyl(0.1, 0.14, C.dark, { axis: 'z', sides: 6 }));
    }),
  );
}

export const gunboat = model('gunboat', {
  tags: ['boat', 'ship', 'warship', 'navy', 'big', 'landmark', 'team'],
  solid: { w: 2, d: 7, h: 2.5 },
  free: true,
  tint: C.red,
  build(s, { tint }) {
    const c = C.steel;
    loft(
      s,
      [
        hullLine(1.5, -3.3, 2.9, -0.4),
        hullLine(1.86, -3.4, 3.15, 0.02),
        hullLine(1.94, -3.42, 3.25, 0.14),
        hullLine(2.16, -3.5, 3.7, 0.72),
      ],
      [C.rust, C.dark, c],
      C.wood,
    );
    // the bulwark at the bow, portholes
    s.mirror(() => {
      s.sheet(
        [
          [1.08, 0.7, 1.25],
          [0.69, 0.7, 2.76],
          [0.73, 1.06, 2.86],
          [1.12, 0.94, 1.2],
        ],
        tone(c, 1.08),
      );
      s.sheet(
        [
          [0.69, 0.7, 2.76],
          [0, 0.7, 3.7],
          [0, 1.16, 3.86],
          [0.73, 1.06, 2.86],
        ],
        tone(c, 1.08),
      );
      for (const z of [-1.6, -0.8, 0, 0.8]) porthole(s, 1.02, 0.45, z, 0.08);
      // an anchor
      s.block(0.07, 0.3, 0.09, C.coal, { x: 0.82, y: 0.24, z: 2.4 });
      s.block(0.08, 0.09, 0.32, C.coal, { x: 0.8, y: 0.2, z: 2.4 });
    });
    // superstructure, bridge with lit windows
    s.block(1.5, 0.55, 2.7, C.silver, { y: 0.7, z: -0.55, top: C.stone });
    s.block(1.2, 0.5, 1.3, C.silver, { y: 1.25, z: 0.05, top: C.stone });
    loft(s, [rect(1.36, 0.9, 1.75, 0.2), rect(1.5, 1.05, 2.15, 0.22)], C.silver, C.stone);
    s.glow(() => {
      for (const x of [-0.42, 0, 0.42]) s.panel(0.3, 0.2, 0xffe08a, { x, y: 1.85, z: 0.745 });
      s.mirror(() => {
        for (const z of [-0.02, 0.34]) s.block(0.02, 0.2, 0.26, 0xffe08a, { x: 0.735, y: 1.85, z });
      });
    });
    s.block(1.6, 0.08, 1.15, tone(C.silver, 0.9), { y: 2.15, z: 0.22 });
    // the funnel in the tint, a mast
    s.at(0, 1.25, -1.15, () => {
      const f = (r: number, y: number, z: number): V3[] =>
        Array.from({ length: 8 }, (_, i) => {
          const a = ((i + 0.5) / 8) * Math.PI * 2;
          return [Math.sin(a) * r * 0.8, y, z + Math.cos(a) * r * 1.25];
        });
      loft(
        s,
        [f(0.42, 0, 0), f(0.4, 0.75, -0.12), f(0.39, 1.0, -0.17), f(0.38, 1.25, -0.22)],
        [tint, C.white, C.coal],
        C.ink,
      );
    });
    shipMast(s);
    // lifebelts, a rope drum
    s.mirror(() =>
      s.put({ x: 0.77, y: 0.98, z: -1.45, roll: Math.PI / 2 }, () =>
        s.torus(0.15, 0.05, C.orange, { sides: 8, tube: 4, y: 0 }),
      ),
    );
  },
  parts: [
    {
      at: [0, 0.72, 1.75],
      motion: { kind: 'sway', axis: 'y', angle: 0.5, period: 9 },
      build: (s) => shipTurret(s, C.steel),
    },
    {
      at: [0, 0.72, -2.5],
      motion: { kind: 'sway', axis: 'y', angle: 0.5, period: 11 },
      build: (s) => s.turn(Math.PI, () => shipTurret(s, C.steel)),
    },
    {
      at: [0, 3.28, -0.1],
      motion: { kind: 'spin', speed: 2 },
      build(s) {
        s.block(0.9, 0.2, 0.08, C.coal);
        s.block(0.94, 0.06, 0.1, C.yellow, { y: 0.07 });
      },
    },
  ],
});

/** the ship's mast with its yard */
function shipMast(s: Sculpt) {
  s.beam([0, 2.2, -0.1], [0, 3.28, -0.1], 0.1, C.coal);
  s.mirror(() => s.beam([0.3, 2.2, -0.2], [0.03, 2.95, -0.1], 0.06, C.coal));
  s.block(0.9, 0.06, 0.06, C.coal, { y: 2.85, z: -0.1 });
}

export const seaMine = model('sea-mine', {
  tags: ['mine', 'explosive', 'water', 'danger', 'trap'],
  solid: { r: 0.5, h: 1 },
  free: true,
  build: () => {},
  parts: [
    {
      at: [0, 0.1, 0],
      motion: [
        { kind: 'bob', height: 0.07, period: 2.6 },
        { kind: 'sway', angle: 0.12, period: 3.4 },
      ],
      build(s) {
        s.ball(0.5, C.coal, { sides: 10, rings: 6 });
        s.at(0, -0.04, 0, () => s.cyl(0.515, 0.08, C.red, { sides: 10 }));
        const spike = (tilt: number) =>
          s.tilt(tilt, () =>
            s.at(0, 0.44, 0, () => {
              s.cyl(0.075, 0.16, C.slate, { sides: 6 });
              s.at(0, 0.16, 0, () => s.cyl(0.05, 0.08, C.steel, { sides: 6 }));
            }),
          );
        spike(0);
        s.ring(6, 0, () => spike(Math.PI / 2 - 0.42), Math.PI / 6);
        s.ring(6, 0, () => spike(Math.PI / 2 + 0.5));
      },
    },
    {
      at: [0, 0.1, 0],
      motion: [
        { kind: 'bob', height: 0.07, period: 2.6 },
        { kind: 'sway', angle: 0.12, period: 3.4 },
        { kind: 'blink', period: 1.2, on: 0.4 },
      ],
      build: (s) => s.glow(() => s.ball(0.09, C.red, { sides: 6, rings: 4, y: 0.72 })),
    },
  ],
});
// ---- guns and ammunition ------------------------------------------------------------------------

export const fieldGun = model('field-gun', {
  tags: ['gun', 'artillery', 'cannon', 'army', 'defence', 'team'],
  solid: { w: 1.7, d: 2.4, h: 1.4 },
  tint: ARMY,
  build(s, { tint }) {
    const c = tint;
    s.mirror(() => {
      wheel(s, 0.72, 0.5, 0.1, 0.5, 0.22, tone(c, 0.95), { sides: 12 });
      // the split trail with its spades
      s.beam([0.3, 0.52, 0], [0.72, 0.1, -2.0], 0.16, tone(c, 0.85));
      s.put({ x: 0.74, z: -2.04, turn: -0.2 }, () => s.block(0.3, 0.4, 0.09, C.slate));
      // the shield, bent back at the sides
      s.put({ x: 0.3, y: 0.5, z: 0.36, turn: 0.18 }, () =>
        s.extrude(
          [
            [-0.13, 0],
            [0.46, 0],
            [0.46, 0.75],
            [0.3, 0.98],
            [-0.13, 0.98],
          ],
          0.08,
          c,
        ),
      );
    });
    s.at(-0.72, 0.5, 0.1, () => s.cyl(0.1, 1.44, C.coal, { axis: 'x', sides: 6 }));
    s.block(0.44, 0.44, 0.7, tone(c, 0.8), { y: 0.44, z: -0.05 });
  },
  // the barrel runs back and out again
  parts: [
    {
      at: [0, 1.0, 0],
      motion: { kind: 'slide', to: [0, -0.07, -0.24], period: 4 },
      build(s, { tint }) {
        s.tilt(-0.3, () => {
          s.block(0.34, 0.34, 0.5, C.slate, { y: -0.17, z: -0.42 });
          s.at(0, -0.17, -0.18, () => s.cyl(0.1, 1.2, C.coal, { axis: 'z', sides: 6 }));
          s.at(0, 0.02, -0.2, () => {
            s.cyl(0.15, 1.0, tone(tint, 0.92), { axis: 'z', sides: 8 });
            s.cyl(0.105, 2.19, tone(tint, 1.05), { axis: 'z', sides: 8 });
            s.at(0, 0, 2.1, () => s.cyl(0.17, 0.3, C.coal, { axis: 'z', sides: 8 }));
            s.disc(0.09, C.ink, { z: 2.412, sides: 8 });
          });
        });
      },
    },
  ],
});

/** one round standing on its base: brass case, red or yellow head */
const round = (s: Sculpt, r: number, h: number, head: Color = C.red) =>
  s.lathe(
    [
      [r * 1.12, 0],
      [r * 1.12, h * 0.05],
      [r, h * 0.08],
      [r, h * 0.62],
      [r * 0.86, h * 0.68],
      [r * 0.82, h * 0.78],
      [0, h],
    ],
    [C.gold, C.gold, C.gold, C.yellow, head, head],
    { sides: 8 },
  );

export const mortar = model('mortar', {
  tags: ['gun', 'artillery', 'army', 'grenade', 'team'],
  solid: { r: 0.5, h: 1.3 },
  tint: ARMY,
  build(s, { tint }) {
    s.cyl(0.42, 0.1, tone(tint, 0.8), { top: 0.36, sides: 8, cap: tint });
    s.at(0, 0.14, -0.08, () =>
      s.tilt(0.42, () => {
        s.at(0, -0.02, 0, () => s.ball(0.17, C.slate, { sides: 8, rings: 4 }));
        s.cyl(0.14, 1.3, tone(tint, 1.05), { sides: 10, cap: C.ink });
        for (const y of [0.42, 1.2])
          s.at(0, y, 0, () =>
            s.cyl(0.175, 0.12, C.coal, { sides: 10, cap: y > 1 ? C.ink : C.coal }),
          );
      }),
    );
    s.mirror(() => s.beam([0.42, 0, 0.86], [0.05, 0.92, 0.42], 0.09, C.slate));
    s.block(0.52, 0.07, 0.07, C.slate, { y: 0.36, z: 0.69 });
    // three grenades wait beside it
    for (const [x, z, lie] of [
      [0.72, -0.2, 0],
      [0.78, 0.16, 0],
      [-0.7, 0.05, 1],
    ] as const)
      s.put({ x, z, y: lie ? 0.12 : 0, roll: lie * 1.45 }, () => grenade(s));
  },
});

/** a mortar grenade standing on its fins */
function grenade(s: Sculpt) {
  s.ring(4, 0, () => s.block(0.03, 0.14, 0.11, C.slate, { z: 0.055 }));
  s.lathe(
    [
      [0.04, 0.1],
      [0.05, 0.2],
      [0.12, 0.34],
      [0.11, 0.44],
      [0, 0.6],
    ],
    [C.slate, C.olive, C.olive, C.yellow],
    { sides: 8 },
  );
}

export const radar = model('radar', {
  tags: ['radar', 'antenna', 'army', 'tech', 'science', 'team'],
  solid: { w: 1.5, d: 2, h: 2.6 },
  tint: ARMY,
  variants: 2,
  build(s, { tint, variant }) {
    if (variant === 0) {
      // a trailer with a cabin
      s.mirror(() => {
        wheel(s, 0.66, 0.32, 0, 0.32, 0.22, C.steel);
        for (const z of [-0.8, 0.8]) s.beam([0.6, 0.5, z], [0.86, 0.02, z * 1.15], 0.1, C.slate);
      });
      s.block(1.3, 0.16, 1.9, C.coal, { y: 0.44 });
      s.block(1.1, 0.7, 1.5, tint, { y: 0.6, top: tone(tint, 1.15), bevel: 0.08 });
      s.block(0.5, 0.26, 0.04, C.dark, { x: 0.18, y: 0.9, z: 0.76 });
      s.glow(() => {
        s.panel(0.4, 0.16, C.green, { x: 0.18, y: 0.95, z: 0.785 });
        s.panel(0.09, 0.09, C.red, { x: -0.3, y: 1.0, z: 0.77 });
      });
      s.beam([0, 0.5, 0.9], [0, 0.3, 1.55], 0.12, C.coal);
    } else {
      lattice(s, 1.5, 0.8, 1.2, 1, 0.12, tint);
      s.block(1.0, 0.12, 1.0, C.coal, { y: 1.2 });
    }
    s.at(0, 1.28, 0, () => s.cyl(0.26, 0.2, C.slate, { sides: 8 }));
  },
  parts: [
    {
      at: [0, 1.46, 0],
      motion: { kind: 'spin', speed: 1.1 },
      build(s, { variant }) {
        s.cyl(0.14, 0.3, C.coal, { sides: 8 });
        if (variant === 0) {
          // a dish of six flat gores, hollow in front, with its horn
          s.put({ y: 0.82, z: 0.12, tilt: -0.3 }, () => {
            const n = 10;
            const p = (i: number, r: number, z: number): V3 => [
              Math.cos((i / n) * 6.2832) * r * 1.15,
              Math.sin((i / n) * 6.2832) * r * 0.85,
              z,
            ];
            for (let i = 0; i < n; i++)
              for (const [r0, z0, r1, z1, k] of [
                [0, 0, 0.55, 0.08, 1],
                [0.55, 0.08, 0.95, 0.3, 1.08],
              ] as const) {
                const q = [p(i, r0, z0), p(i, r1, z1), p(i + 1, r1, z1), p(i + 1, r0, z0)];
                if (!r0) q.pop();
                s.sheet(q, tone(C.silver, i % 2 ? k : k * 0.92), C.slate);
              }
            for (let i = 0; i < 3; i++)
              s.beam(p(i * 3.33 + 1, 0.8, 0.22), [0, 0, 0.72], 0.05, C.coal);
            s.at(0, 0, 0.64, () => s.cyl(0.1, 0.2, C.red, { axis: 'z', sides: 6 }));
            s.block(0.3, 0.4, 0.16, C.slate, { y: -0.3, z: -0.12 });
          });
          s.block(0.18, 0.5, 0.2, C.slate, { y: 0.24, z: -0.1 });
        } else {
          // a wide bent grid
          for (const y of [0.25, 0.55, 0.85]) {
            s.block(1.3, 0.08, 0.1, C.silver, { y });
            s.mirror(() => s.beam([0.64, y + 0.04, 0], [1.15, y + 0.04, 0.25], 0.08, C.silver));
          }
          for (const x of [-0.6, 0, 0.6])
            s.block(0.09, 0.74, 0.07, C.steel, { x, y: 0.22, z: -0.07 });
          s.mirror(() => s.beam([1.13, 0.24, 0.24], [1.13, 0.94, 0.24], 0.08, C.steel));
          s.beam([0, 0.3, 0], [0, 0.45, 0.7], 0.07, C.coal);
          s.at(0, 0.46, 0.66, () => s.cyl(0.11, 0.18, C.red, { axis: 'z', sides: 6 }));
        }
      },
    },
  ],
});

export const airBomb = model('air-bomb', {
  tags: ['bomb', 'explosive', 'projectile', 'airstrike'],
  free: true,
  tint: ARMY,
  variants: 3,
  build(s, { variant, tint }) {
    // flies to +z, its middle at the origin: a fat one, a slim one, a cartoon ball with a fuse
    if (variant === 2) {
      s.ball(0.5, C.dark, { sides: 12, rings: 8 });
      s.put({ tilt: -0.5 }, () => {
        s.at(0, 0.45, 0, () => s.cyl(0.17, 0.16, C.slate, { sides: 8 }));
        s.pipe(
          [
            [0, 0.58, 0],
            [0.02, 0.74, 0.02],
            [0.14, 0.86, 0.02],
          ],
          0.04,
          C.straw,
          { sides: 5 },
        );
        s.glow(() =>
          s.at(0.18, 0.9, 0.02, () => {
            s.ball(0.11, C.orange, { sides: 6, rings: 4 });
            s.crystal(0.06, 0.24, C.yellow, { sides: 4 });
          }),
        );
      });
      s.put({ x: -0.2, y: 0.24, z: 0.33, turn: -0.5, tilt: -0.5 }, () =>
        s.panel(0.12, 0.16, C.white, { z: 0.045 }),
      );
      return;
    }
    const slim = variant === 1;
    const c = slim ? C.slate : tint;
    const r = slim ? 0.28 : 0.5;
    spindle(
      s,
      [
        [r * 0.32, -0.95],
        [r * 0.8, -0.4],
        [r, 0.05],
        [r, 0.4],
        [r * 0.74, 0.8],
        [0, 1.1],
      ],
      (_, k) => (k === 2 ? C.yellow : k === 4 ? C.red : c),
      { sides: 10 },
    );
    const b = slim ? 0.42 : 0.62;
    for (let i = 0; i < 4; i++)
      s.roll((i * Math.PI) / 2 + Math.PI / 4, () =>
        profile(
          s,
          [
            [-1.2, r * 0.2],
            [-0.45, r * 0.6],
            [-0.8, b],
            [-1.2, b],
          ],
          0.07,
          tone(c, 0.72),
        ),
      );
    s.at(0, 0, -1.2, () =>
      s.tilt(Math.PI / 2, () => {
        ringWall(s, b, 0.06, Array(8).fill(0.24), tone(c, 0.9));
      }),
    );
  },
});

export const missile = model('missile', {
  tags: ['rocket', 'missile', 'explosive', 'launch', 'landmark', 'team'],
  solid: { r: 0.7, h: 4.4 },
  tint: C.red,
  variants: 2,
  build(s, { tint, variant }) {
    // on its pad (variant 1: a small one on a slanted launch rail)
    const body = (r: number, h: number) => {
      s.lathe(
        [
          [r * 0.7, 0],
          [r, h * 0.08],
          [r, h * 0.26],
          [r, h * 0.32],
          [r, h * 0.62],
          [r, h * 0.68],
          [r * 0.82, h * 0.8],
          [r * 0.45, h * 0.92],
          [0, h],
        ],
        [C.slate, C.white, tint, C.white, C.dark, C.white, tint, tint],
        { sides: 12 },
      );
      for (let i = 0; i < 4; i++)
        s.turn((i * Math.PI) / 2, () => {
          s.at(0, 0, 0, () =>
            profile(
              s,
              [
                [r * 0.9, h * 0.04],
                [r * 2.1, -h * 0.02],
                [r * 2.1, h * 0.1],
                [r * 0.9, h * 0.27],
              ],
              0.08,
              tint,
            ),
          );
          s.at(0, 0, 0, () =>
            profile(
              s,
              [
                [r * 0.95, h * 0.5],
                [r * 1.5, h * 0.48],
                [r * 0.95, h * 0.6],
              ],
              0.07,
              tint,
            ),
          );
        });
    };
    if (variant === 1) {
      s.block(1.4, 0.2, 1.7, C.coal, { top: C.slate });
      s.mirror(() => s.beam([0.3, 0.2, 0.35], [0.12, 1.4, 0.55], 0.14, C.steel));
      s.beam([0, 0.3, -0.75], [0, 2.4, 1.35], 0.16, C.yellow, 0.3);
      s.put({ y: 0.72, z: -0.75, tilt: Math.PI / 4 }, () => s.scaled(0.72, () => body(0.3, 3.2)));
      return;
    }
    s.cyl(1.0, 0.22, C.concrete, { top: 0.92, sides: 8, cap: C.stone });
    s.at(0, 0.22, 0, () => s.cyl(0.5, 0.05, C.yellow, { sides: 8, cap: C.dark }));
    s.ring(4, 0.38, () => s.beam([0, 0.2, 0.14], [0, 0.6, -0.06], 0.11, C.coal), Math.PI / 4);
    s.at(0, 0.5, 0, () => body(0.42, 3.9));
  },
});

export const projectile = model('projectile', {
  tags: ['shell', 'grenade', 'rocket', 'torpedo', 'explosive', 'projectile'],
  free: true,
  tint: C.red,
  variants: 4,
  build(s, { tint, variant }) {
    // flies to +z: a shell, a mortar grenade, a rocket with its flame, a torpedo
    if (variant === 0) {
      spindle(
        s,
        [
          [0.13, -0.32],
          [0.15, -0.28],
          [0.15, -0.16],
          [0.15, 0.08],
          [0.1, 0.26],
          [0, 0.42],
        ],
        (_, k) => [C.gold, C.gold, C.slate, tint, tint][k],
        { sides: 8 },
      );
      return;
    }
    if (variant === 1) {
      s.put({ z: -0.3, tilt: Math.PI / 2 }, () => grenade(s));
      return;
    }
    const rocket = variant === 2;
    const l = rocket ? 0.5 : 0.8;
    const r = rocket ? 0.12 : 0.18;
    spindle(
      s,
      [
        [r * 0.7, -l],
        [r, -l * 0.8],
        [r, l * 0.4],
        [r, l * 0.55],
        [r * 0.7, l * 0.85],
        [0, l * 1.1],
      ],
      (_, k) =>
        k === 0 ? C.slate : k === 1 ? (rocket ? C.white : C.steel) : k === 2 ? C.dark : tint,
      { sides: 8 },
    );
    for (let i = 0; i < 4; i++)
      s.roll((i * Math.PI) / 2, () =>
        profile(
          s,
          [
            [-l * 1.05, r * 0.8],
            [-l * 0.45, r * 0.8],
            [-l * 0.8, r * 2.1],
            [-l * 1.05, r * 2.1],
          ],
          0.05,
          rocket ? tint : C.slate,
        ),
      );
    if (rocket)
      s.glow(() => {
        spindle(
          s,
          [
            [0, -1.05],
            [0.1, -0.66],
            [0.07, -l],
          ],
          C.orange,
          { sides: 6 },
        );
        spindle(
          s,
          [
            [0, -0.85],
            [0.112, -0.62],
            [0.05, -l + 0.01],
          ],
          (_, k) => (k ? C.yellow : C.orange),
          { sides: 6 },
        );
      });
  },
});

export const ammoShells = model('ammo-shells', {
  tags: ['ammo', 'shell', 'explosive', 'supply', 'pile'],
  solid: { w: 1.2, d: 0.8, h: 0.9 },
  variants: 2,
  build(s, { variant, rnd }) {
    if (variant === 1) {
      // a pyramid of cannonballs in a frame
      s.block(1.24, 0.14, 1.24, C.woodDark, { top: C.wood });
      const r = 0.19;
      for (let k = 0; k < 3; k++)
        for (let i = 0; i < 3 - k; i++)
          for (let j = 0; j < 3 - k; j++)
            s.at((i - (2 - k) / 2) * r * 2, 0.3 + k * r * 1.45, (j - (2 - k) / 2) * r * 2, () =>
              s.ball(r, (i + j + k) % 2 ? C.coal : C.slate, { sides: 7, rings: 5 }),
            );
      return;
    }
    // rounds standing on a pallet, one has fallen over
    for (const z of [-0.3, 0.3]) s.block(1.4, 0.1, 0.16, C.woodDark, { z });
    for (let i = 0; i < 4; i++)
      s.block(0.31, 0.05, 0.84, C.woodLight, { x: (i - 1.5) * 0.355, y: 0.1 });
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 2; j++) {
        if (i === 3 && j === 1) continue;
        s.at((i - 1.5) * 0.33, 0.15, (j - 0.5) * 0.36, () =>
          round(s, 0.13, 0.85 + rnd() * 0.04, (i + j) % 3 ? C.red : C.teal),
        );
      }
    s.put({ x: 0.2, y: 0.14, z: 0.62, turn: 1.3, tilt: Math.PI / 2 }, () => round(s, 0.13, 0.86));
  },
});

export const supplyCrate = model('supply-crate', {
  tags: ['box', 'crate', 'supply', 'ammo', 'medic', 'fuel', 'loot', 'army'],
  solid: { w: 1.3, d: 0.7, h: 0.6 },
  tint: ARMY,
  variants: 4,
  build(s, { variant, tint }) {
    // closed · ammunition, open · medicine with a heart · fuel cans
    if (variant === 3) {
      s.block(1.4, 0.12, 0.8, C.woodDark, { top: C.wood });
      for (const [i, x] of [-0.44, 0, 0.44].entries())
        s.at(x, 0.12, 0, () => {
          const c = i === 1 ? C.red : tint;
          s.block(0.36, 0.72, 0.62, c, { bevel: 0.07, top: tone(c, 1.15) });
          s.block(0.39, 0.09, 0.66, tone(c, 0.75), { y: 0.3 });
          s.block(0.08, 0.1, 0.36, tone(c, 0.7), { y: 0.74 });
          s.at(0, 0.7, 0.2, () => s.cyl(0.08, 0.13, C.steel, { sides: 6 }));
        });
      return;
    }
    const med = variant === 2;
    const c = med ? C.white : tint;
    const f = med ? C.steel : tone(tint, 1.25);
    s.block(1.3, 0.5, 0.7, c, { y: 0.03, top: variant === 1 ? C.dark : tone(c, 1.05) });
    for (const x of [-0.6, 0.6]) s.block(0.14, 0.55, 0.78, f, { x });
    s.mirror(() =>
      s.put({ x: 0.7, y: 0.3 }, () => {
        s.block(0.06, 0.06, 0.4, C.straw);
      }),
    );
    const lid = () => {
      s.block(1.38, 0.13, 0.8, tone(c, 0.92), { top: tone(c, 1.12), z: 0.4 });
      for (const x of [-0.45, 0.45]) s.block(0.1, 0.17, 0.84, C.coal, { x, z: 0.4, y: -0.01 });
    };
    if (variant === 1) {
      s.put({ y: 0.56, z: -0.36, tilt: -1.9 }, lid);
      for (let i = 0; i < 6; i++)
        for (const z of [-0.14, 0.14])
          s.at((i - 2.5) * 0.18, 0.3, z, () => round(s, 0.08, 0.42, i % 2 ? C.red : C.orange));
      s.at(0, 0.16, 0.36, () =>
        s.pixels(['#.#.#', 'o.o.o', 'o.o.o'], 0.075, { '#': C.red, o: C.yellow }),
      );
      return;
    }
    s.at(0, 0.53, -0.4, lid);
    if (med) {
      const heart = ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...'];
      s.at(0, 0.09, 0.36, () => s.pixels(heart, 0.062, { '#': C.pink }));
      s.put({ y: 0.667, z: 0.2, tilt: -Math.PI / 2 }, () => s.pixels(heart, 0.07, { '#': C.pink }));
    } else {
      s.block(0.16, 0.2, 0.05, C.gold, { y: 0.4, z: 0.395 });
      s.at(0, 0.1, 0.36, () => s.pixels(['#.#.#.#'], 0.09, { '#': C.yellow }));
    }
  },
});

export const airDrop = model('air-drop', {
  tags: ['parachute', 'crate', 'supply', 'loot', 'falling', 'team'],
  free: true,
  tint: C.orange,
  variants: 2,
  build(s, { tint }) {
    // the canopy: gores in two colours, open below
    s.at(0, 2.35, 0, () => {
      const n = 10;
      const p = (i: number, k: number): V3 => {
        const [r, y] = (
          [
            [1.5, 0],
            [1.32, 0.5],
            [0.8, 0.92],
            [0, 1.08],
          ] as const
        )[k];
        const a = ((i + 0.5) / n) * Math.PI * 2;
        return [Math.sin(a) * r, y - (k ? 0 : i % 2 ? 0 : 0.0), Math.cos(a) * r];
      };
      for (let i = 0; i < n; i++)
        for (let k = 0; k < 3; k++) {
          const q = [p(i, k), p(i + 1, k), p(i + 1, k + 1), p(i, k + 1)];
          if (k === 2) q.length = 3;
          const c = i % 2 ? tint : C.white;
          s.sheet(q, c, tone(c, 0.6));
        }
    });
  },
  parts: [
    {
      at: [0, 2.6, 0],
      motion: { kind: 'sway', axis: 'z', angle: 0.07, period: 2.8 },
      build(s, { variant }) {
        s.ring(4, 0, () => s.beam([0, -1.62, 0.12], [0, -0.22, 1.42], 0.04, C.straw), Math.PI / 5);
        s.at(0, -2.6, 0, () => {
          if (variant === 1) {
            s.cyl(0.36, 0.95, C.red, { sides: 10, cap: tone(C.red, 0.7) });
            for (const y of [0.28, 0.62])
              s.at(0, y, 0, () => s.cyl(0.4, 0.07, C.coral, { sides: 10 }));
          } else {
            s.block(0.86, 0.82, 0.86, C.wood, { y: 0.02, top: C.woodLight });
            for (const x of [-0.4, 0.4])
              for (const z of [-0.4, 0.4]) s.block(0.14, 0.86, 0.14, C.woodLight, { x, z });
            for (const y of [0, 0.74]) s.block(0.92, 0.12, 0.92, C.woodLight, { y });
          }
          // straps up to the lines
          for (const t of [0, Math.PI / 2])
            s.turn(t, () => s.block(0.1, 0.9, 0.96, C.yellow, { y: 0 }));
          s.at(0, 0.88, 0, () => s.cyl(0.14, 0.12, C.coal, { sides: 6 }));
        });
      },
    },
  ],
});

export const landMine = model('land-mine', {
  tags: ['mine', 'explosive', 'trap', 'danger', 'blinking'],
  tint: ARMY,
  build(s, { tint }) {
    s.lathe(
      [
        [0.4, 0],
        [0.44, 0.08],
        [0.38, 0.18],
      ],
      tint,
      { sides: 10, cap: tone(tint, 0.85) },
    );
    s.at(0, 0.18, 0, () => s.cyl(0.22, 0.07, C.coal, { sides: 8 }));
    s.ring(4, 0.3, () => s.block(0.09, 0.05, 0.09, C.yellow, { y: 0.18 }));
    s.at(0, 0.24, 0, () => s.ball(0.07, tone(C.red, 0.5), { sides: 6, rings: 4 }));
  },
  parts: [
    {
      at: [0, 0.27, 0],
      motion: { kind: 'blink', period: 1, on: 0.45 },
      build: (s) => s.glow(() => s.ball(0.1, C.red, { sides: 7, rings: 4 })),
    },
  ],
});
// ---- field works and ruins ------------------------------------------------------------------------

export const bunker = model('bunker', {
  tags: ['bunker', 'pillbox', 'cover', 'defence', 'concrete', 'army'],
  solid: { w: 3.2, d: 2.6, h: 1.7 },
  tint: ARMY,
  variants: 3,
  build(s, { variant, tint, rnd }) {
    const c = C.concrete;
    if (variant === 1) {
      // a round pillbox: a slit all round under a flat dome
      const n = 12;
      const o = (r: number, y: number): V3[] =>
        Array.from({ length: n }, (_, i) => {
          const a = ((i + 0.5) / n) * Math.PI * 2;
          return [Math.sin(a) * r, y, Math.cos(a) * r];
        });
      loft(s, [o(1.75, 0), o(1.55, 0.85)], c, tone(c, 1.1));
      s.at(0, 0.85, 0, () => s.cyl(1.32, 0.32, C.ink, { sides: n }));
      s.ring(6, 1.4, () => s.block(0.34, 0.34, 0.2, tone(c, 0.9), { y: 0.84 }), Math.PI / 6);
      loft(
        s,
        [o(1.72, 1.16), o(1.78, 1.36), o(1.3, 1.72), o(0.5, 1.88)],
        [tone(c, 0.92), c, tone(tint, 0.9)],
        tint,
      );
      s.at(0, 1.02, 1.1, () => s.cyl(0.09, 1.1, C.coal, { axis: 'z', sides: 6 }));
    } else {
      loft(s, [rect(3.8, 3.1, 0), rect(3.3, 2.6, 0.92, -0.05)], c, tone(c, 1.1));
      // the slit between body and roof, held by blocks at the corners
      s.block(2.8, 0.32, 2.2, C.ink, { y: 0.92, z: -0.05 });
      for (const x of [-1.32, 1.32])
        for (const z of [-1.0, 0.92]) s.block(0.62, 0.34, 0.62, tone(c, 0.92), { x, z, y: 0.91 });
      s.block(3.2, 0.33, 0.4, tone(c, 0.92), { y: 0.9, z: -1.1 });
      loft(
        s,
        [rect(3.55, 2.9, 1.24, -0.05), rect(3.5, 2.85, 1.45, -0.05), rect(2.7, 2.1, 1.78, -0.15)],
        [tone(c, 0.94), c],
        tone(c, 1.1),
      );
      // earth and grass on the roof
      s.at(0.1, 1.74, -0.2, () =>
        s.scaled([1.7, 0.42, 1.25], () => s.rock(0.68, tone(tint, 0.9), rnd, { sides: 9 })),
      );
      if (variant === 2) {
        // a gun looks out
        s.at(0, 1.08, 0.7, () => {
          s.block(0.6, 0.3, 0.6, C.slate, { y: -0.15, z: 0.1 });
          s.cyl(0.11, 1.75, C.coal, { axis: 'z', sides: 8 });
          s.at(0, 0, 1.6, () => s.cyl(0.16, 0.26, C.dark, { axis: 'z', sides: 8 }));
        });
      } else s.glow(() => s.panel(0.9, 0.1, C.orange, { x: 0.35, y: 1.02, z: 1.055 }));
      // the armoured door at the side
      s.put({ x: 1.86, z: -0.1, turn: Math.PI / 2 }, () => {
        s.tilt(-0.26, () => {
          s.block(0.86, 0.86, 0.1, tone(c, 0.7), { z: 0.02, y: 0.06 });
          s.block(0.7, 0.78, 0.1, C.rust, { z: 0.06, y: 0.07 });
        });
      });
    }
    // sandbags in front, camouflage patches
    for (let i = 0; i < 4; i++)
      s.put(
        {
          x: (i - 1.5) * 0.62,
          z: variant === 1 ? 1.95 - Math.abs(i - 1.5) * 0.28 : 1.72,
          turn: (rnd() - 0.5) * 0.3 + (variant === 1 ? (i - 1.5) * 0.35 : 0),
        },
        () => sandbag(s, 0.62, 0.24, 0.36, tone(KHAKI, 0.9 + rnd() * 0.15)),
      );
  },
});

export const hangar = model('hangar', {
  tags: ['hangar', 'building', 'garage', 'army', 'airfield', 'landmark', 'team'],
  solid: { w: 6, d: 5, h: 3.3 },
  tint: ARMY,
  variants: 2,
  build(s, { variant, tint }) {
    const n = 10;
    const [R, H, D] = [3, 3.1, 2.5];
    const p = (i: number, k: number, z: number): V3 => {
      const a = (i / n) * Math.PI;
      return [Math.cos(a) * R * k, 0.3 + Math.sin(a) * (H - 0.3) * k, z];
    };
    // the corrugated arch, dark inside
    for (let i = 0; i < n; i++) {
      s.poly(
        [p(i, 1, D), p(i, 1, -D), p(i + 1, 1, -D), p(i + 1, 1, D)],
        tone(tint, i % 2 ? 1.0 : 0.88),
      );
      s.poly(
        [p(i + 1, 0.95, D), p(i + 1, 0.95, -D), p(i, 0.95, -D), p(i, 0.95, D)],
        tone(C.dark, 1.3),
      );
      s.poly(
        [p(i, 0.95, D), p(i, 1.05, D), p(i + 1, 1.05, D), p(i + 1, 0.95, D)],
        tone(C.steel, 1.05),
      );
      s.poly(
        [p(i, 1.05, D), p(i, 1.05, D - 0.2), p(i + 1, 1.05, D - 0.2), p(i + 1, 1.05, D)],
        tone(C.steel, 1.05),
      );
      s.poly(
        [
          p(i, 1.05, D - 0.2),
          p(i, 0.99, D - 0.2),
          p(i + 1, 0.99, D - 0.2),
          p(i + 1, 1.05, D - 0.2),
        ],
        tone(C.steel, 0.8),
      );
    }
    for (const z of [-1.2, 0.4])
      for (let i = 0; i < n; i++)
        s.poly(
          [
            p(i, 1.025, z + 0.1),
            p(i, 1.025, z - 0.1),
            p(i + 1, 1.025, z - 0.1),
            p(i + 1, 1.025, z + 0.1),
          ],
          tone(tint, 0.72),
        );
    s.mirror(() =>
      s.block(0.24, 0.34, 2 * D - 0.04, C.concrete, { x: R - 0.02, top: tone(C.concrete, 1.1) }),
    );
    s.block(5.7, 0.05, 2 * D - 0.1, C.slate);
    s.block(0.2, 0.012, 1.4, C.yellow, { y: 0.05, z: 1.2 });
    // the back wall
    const arch = (k: number): V2[] => [
      [-R * k, 0],
      [R * k, 0],
      ...Array.from({ length: n + 1 }, (_, i) => p(i, k, 0)).map(([x, y]) => [x, y] as V2),
    ];
    s.at(0, 0, -D + 0.06, () =>
      s.extrude(arch(0.99), 0.1, tone(C.dark, 1.5), { back: tone(tint, 0.8) }),
    );
    // sliding doors: open to the sides, or closed
    const door = (x: number) => {
      s.block(1.4, 2.3, 0.1, C.steel, { x, y: 0.02, z: D + 0.1, top: C.silver });
      for (let i = 0; i < 3; i++)
        s.block(0.1, 2.2, 0.14, tone(C.steel, 0.8), { x: x + (i - 1) * 0.5, y: 0.05, z: D + 0.1 });
      s.block(1.42, 0.2, 0.17, C.yellow, { x, y: 1.0, z: D + 0.105 });
    };
    if (variant === 0) {
      s.mirror(() => door(2.62));
      s.block(6.4, 0.14, 0.26, C.coal, { y: 2.32, z: D + 0.14 });
    } else {
      s.at(0, 0, D - 0.12, () => s.extrude(arch(0.96), 0.1, C.steel));
      for (const [x, h] of [
        [0, 3.0],
        [0.7, 2.86],
        [1.4, 2.5],
        [2.1, 2.05],
      ] as const)
        for (const k of x ? [-1, 1] : [1])
          s.block(x ? 0.1 : 0.06, h - 0.1, 0.06, x ? tone(C.steel, 0.8) : C.dark, {
            x: x * k,
            y: 0.04,
            z: D - 0.06,
          });
      s.block(5.4, 0.2, 0.09, C.yellow, { y: 0.95, z: D - 0.05 });
      s.mirror(() => s.block(0.08, 0.4, 0.1, C.coal, { x: 0.18, y: 1.3, z: D - 0.03 }));
    }
    // a lamp and a wind-sock on top
    s.glow(() =>
      s.at(0, variant ? 3.25 : 2.75, D + 0.08, () =>
        s.ball(0.12, C.yellow, { sides: 6, rings: 4 }),
      ),
    );
    s.at(0, 3.12, 0, () => {
      s.cyl(0.4, 0.18, C.slate, { sides: 8 });
      s.at(0, 0.18, 0, () => s.cyl(0.55, 0.16, C.steel, { top: 0.1, sides: 8 }));
    });
  },
});

export const commandTent = model('command-tent', {
  tags: ['tent', 'camp', 'army', 'headquarters', 'medic', 'team'],
  solid: { w: 3, d: 2.4, h: 2.2 },
  tint: ARMY,
  variants: 2,
  build(s, { variant, tint }) {
    const c = tint;
    // walls and a ridge roof along z, a striped or marked canvas
    const [W, D, H, T] = [1.5, 1.35, 1.25, 2.25];
    const inside = tone(C.dark, 1.4);
    s.mirror(() => {
      s.sheet(
        [
          [W, 0, D],
          [W, 0, -D],
          [W, H, -D],
          [W, H, D],
        ],
        tone(c, 0.88),
        inside,
      );
      for (const [z0, z1, k] of [
        [-D - 0.12, -0.45, 1],
        [-0.45, 0.45, 1.14],
        [0.45, D + 0.12, 1],
      ] as const)
        s.sheet(
          [
            [W + 0.22, H - 0.16, z1],
            [W + 0.22, H - 0.16, z0],
            [0, T, z0],
            [0, T, z1],
          ],
          tone(c, k),
          inside,
        );
      // a scalloped edge
      s.sheet(
        [
          [W + 0.22, H - 0.34, D + 0.12],
          [W + 0.22, H - 0.34, -D - 0.12],
          [W + 0.22, H - 0.16, -D - 0.12],
          [W + 0.22, H - 0.16, D + 0.12],
        ],
        tone(c, 0.75),
        inside,
      );
      // the front, folded open
      s.sheet(
        [
          [0.62, 0, D + 0.02],
          [W, 0, D],
          [W, H, D],
          [0.34, T - 0.35, D],
        ],
        tone(c, 1.02),
        inside,
      );
      s.sheet(
        [
          [0.34, T - 0.35, D],
          [W, H, D],
          [0, T, D],
        ],
        tone(c, 1.02),
        inside,
      );
      s.put({ x: 0.62, z: D + 0.04, turn: 0.5 }, () => s.block(0.16, 1.3, 0.1, KHAKI));
      // poles, ropes and pegs
      for (const z of [-D, D]) {
        s.beam([W + 0.2, H - 0.18, z], [W + 0.75, 0.05, z * 1.12], 0.045, C.straw);
        s.block(0.09, 0.2, 0.09, C.woodDark, { x: W + 0.76, z: z * 1.12 });
      }
    });
    s.sheet(
      [
        [W, 0, -D],
        [-W, 0, -D],
        [-W, H, -D],
        [W, H, -D],
      ],
      tone(c, 0.92),
      inside,
    );
    s.sheet(
      [
        [W, H, -D],
        [-W, H, -D],
        [0, T, -D],
      ],
      tone(c, 0.92),
      inside,
    );
    s.block(2 * W - 0.05, 0.03, 2 * D - 0.05, C.dirt);
    for (const z of [-D, D])
      s.at(0, 0, z * 0.98, () => s.cyl(0.05, T + 0.22, C.woodLight, { sides: 6 }));
    if (variant === 0) {
      // the map table and a lamp
      s.block(1.1, 0.07, 0.75, C.wood, { y: 0.62, z: 0.35, top: C.sand });
      s.block(0.5, 0.01, 0.3, C.grass, { x: -0.1, y: 0.69, z: 0.35 });
      s.block(0.14, 0.03, 0.14, C.red, { x: 0.2, y: 0.69, z: 0.45 });
      for (const x of [-0.45, 0.45])
        for (const z of [0.05, 0.65]) s.block(0.07, 0.62, 0.07, C.woodDark, { x, z });
      s.glow(() => s.at(0, 1.6, 0.3, () => s.cyl(0.1, 0.18, 0xffe08a, { sides: 6 })));
    } else {
      // first aid: a heart on the roof and one over the entrance, a camp bed
      const heart = ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...'];
      const slope = Math.atan2(T - H + 0.16, W + 0.22);
      s.mirror(() =>
        s.put({ x: 0.88, y: T - 0.88 * Math.tan(slope) + 0.02 }, () =>
          s.turn(Math.PI / 2, () =>
            s.tilt(slope - Math.PI / 2, () => {
              s.at(0, -0.42, 0, () =>
                s.pixels(
                  heart.map((r) => r.replace(/\./g, 'o')),
                  0.115,
                  { o: C.white, '#': C.pink },
                ),
              );
            }),
          ),
        ),
      );
      s.block(0.7, 0.3, 1.6, C.steel, { x: -0.7, z: -0.3, top: C.white });
      s.block(0.6, 0.12, 0.35, C.white, { x: -0.7, y: 0.3, z: -0.9 });
      s.glow(() => s.at(0, 1.6, 0.3, () => s.cyl(0.1, 0.18, C.teal, { sides: 6 })));
    }
  },
});

export const watchtower = model('watchtower', {
  tags: ['tower', 'watch', 'searchlight', 'army', 'camp', 'defence', 'landmark'],
  solid: { w: 1.9, d: 1.9, h: 5.2 },
  build(s) {
    lattice(s, 2.1, 1.5, 2.7, 2, 0.17, C.wood, { brace: C.woodDark });
    s.block(2.3, 0.16, 2.3, C.woodDark, { y: 2.7, top: C.woodLight });
    // the parapet of boards, posts, a roof
    s.ring(4, 1.04, () => {
      s.block(2.1, 0.74, 0.08, C.wood, { y: 2.86 });
      s.block(2.2, 0.1, 0.16, C.woodLight, { y: 3.56 });
      for (const x of [-0.5, 0.02, 0.54])
        s.block(0.06, 0.62, 0.1, C.woodDark, { x, y: 2.9, z: 0.005 });
    });
    for (const x of [-0.98, 0.98])
      for (const z of [-0.98, 0.98]) s.block(0.14, 1.72, 0.14, C.woodDark, { x, z, y: 2.86 });
    s.at(0, 4.5, 0, () => {
      s.cyl(1.95, 0.9, ARMY, { top: 0.2, sides: 4, base: C.woodDark });
      s.cyl(2.0, 0.1, tone(ARMY, 0.75), { sides: 4 });
      s.at(0, 0.88, 0, () => s.cyl(0.05, 0.6, C.coal, { sides: 5 }));
      s.sheet(
        [
          [0.04, 1.2, 0],
          [0.5, 1.33, 0],
          [0.04, 1.46, 0],
        ],
        C.yellow,
      );
    });
    // the ladder at the back
    s.put({ z: -1.32, tilt: 0.1 }, () => {
      for (const x of [-0.24, 0.24]) s.block(0.08, 3.0, 0.08, C.woodLight, { x });
      for (let i = 0; i < 7; i++) s.block(0.42, 0.07, 0.07, C.straw, { y: 0.3 + i * 0.4 });
    });
  },
  parts: [
    {
      at: [0, 3.66, 1.04],
      motion: { kind: 'sway', axis: 'y', angle: 0.7, period: 8 },
      build(s) {
        s.cyl(0.1, 0.2, C.coal, { sides: 6 });
        s.put({ y: 0.42, tilt: 0.3 }, () => {
          s.at(0, 0, -0.22, () => s.cyl(0.2, 0.46, C.slate, { axis: 'z', sides: 10, top: 0.3 }));
          s.glow(() => s.disc(0.25, 0xfff0b0, { z: 0.25, sides: 10 }));
        });
      },
    },
  ],
});

export const camoNet = model('camo-net', {
  tags: ['net', 'camouflage', 'cover', 'army', 'roof'],
  tint: ARMY,
  build(s, { tint, rnd }) {
    // leaves of cloth over four poles and a middle one; walk (or park) under it
    const [nx, nz] = [7, 6];
    const at = (i: number, j: number): V3 => {
      const [u, v] = [i / nx, j / nz];
      const [x, z] = [(u - 0.5) * 5, (v - 0.5) * 4];
      const edge = Math.max(Math.abs(u - 0.5), Math.abs(v - 0.5)) * 2;
      const corner = Math.min(Math.abs(u - 0.5), Math.abs(v - 0.5)) * 2;
      return [x, 1.62 + 0.75 * (1 - edge) ** 1.3 + 0.25 * corner * edge + h[i * 11 + j] * 0.14, z];
    };
    const h = Array.from({ length: 99 }, () => rnd() - 0.5);
    const colors = [tone(tint, 1.05), tone(tint, 0.85), tone(tint, 0.66), KHAKI, tone(tint, 1.2)];
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < nz; j++) {
        const [a, b, c, d] = [at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)];
        // some cells are torn: only half of them is there
        const c1 = colors[Math.floor(rnd() * colors.length)];
        const c2 = colors[Math.floor(rnd() * colors.length)];
        if (rnd() < 0.88) s.sheet([a, b, c], c1, tone(c1, 0.55));
        if (rnd() < 0.88) s.sheet([a, c, d], c2, tone(c2, 0.55));
      }
    // rags hang from the edges
    for (let i = 0; i < nx; i++)
      for (const j of [0, nz]) {
        const [p, q] = [at(i, j), at(i + 1, j)];
        if (rnd() < 0.7)
          s.sheet(
            [p, [p[0] + 0.3, p[1] - 0.25 - rnd() * 0.35, p[2]], q],
            colors[i % 3],
            tone(colors[i % 3], 0.7),
          );
      }
    for (const [i, j] of [
      [0, 0],
      [nx, 0],
      [0, nz],
      [nx, nz],
    ]) {
      const p = at(i, j);
      s.beam([p[0], 0, p[2]], [p[0], p[1] + 0.12, p[2]], 0.1, C.woodDark);
      s.beam([p[0] * 1.18, 0, p[2] * 1.18], [p[0], p[1], p[2]], 0.045, C.straw);
    }
    s.block(0.1, 2.36, 0.1, C.woodDark);
  },
});

export const sandbags = model('sandbags', {
  tags: ['sandbag', 'cover', 'wall', 'defence', 'army', 'trench'],
  solid: { w: 2, d: 0.5, h: 0.8 },
  variants: 3,
  build(s, { variant, rnd }) {
    const bag = (w = 0.6) => sandbag(s, w, 0.28, 0.44, tone(KHAKI, 0.88 + rnd() * 0.24));
    if (variant === 0) {
      // a straight wall, 2 m, that joins its neighbours
      for (let k = 0; k < 3; k++) {
        const n = k === 1 ? 3 : 4;
        const w = k === 1 ? 0.62 : 0.52;
        for (let i = 0; i < n; i++)
          s.put(
            {
              x: (i - (n - 1) / 2) * w,
              y: k * 0.25,
              z: (rnd() - 0.5) * 0.05,
              turn: (rnd() - 0.5) * 0.16,
            },
            () => bag(w + 0.05),
          );
      }
      return;
    }
    // a corner, or a nest around a gun (open at the back)
    const [n, from, step, R] =
      variant === 1 ? [4, 0, Math.PI / 2 / 3.4, 1.35] : [9, -2.2, 4.4 / 8, 1.3];
    for (let k = 0; k < 3; k++) {
      const m = n - (k % 2);
      for (let i = 0; i < m; i++) {
        if (variant === 2 && k === 2 && Math.abs(i - 4) < 1) continue;
        const a = from + (i + (k % 2) * 0.5) * step - (variant === 1 ? 0.1 : 0);
        s.turn(a, () =>
          s.put({ y: k * 0.25, z: R - k * 0.03, turn: (rnd() - 0.5) * 0.14 }, () => bag(0.74)),
        );
      }
    }
  },
});

export const tankTrap = model('tank-trap', {
  tags: ['hedgehog', 'barrier', 'obstacle', 'cover', 'army', 'dragon-teeth'],
  solid: { r: 0.6, h: 1.1 },
  variants: 3,
  build(s, { variant, rnd }) {
    if (variant === 0) {
      // three girders crossed
      const bar = () => {
        for (const x of [-0.12, 0.12])
          s.block(0.06, 2.1, 0.28, C.rust, { x, y: -1.05, top: C.orange });
        s.block(0.2, 2.06, 0.07, tone(C.rust, 0.75), { y: -1.03 });
      };
      s.at(0, 0.62, 0, () => {
        for (let i = 0; i < 3; i++)
          s.put({ turn: 0.3 + (i / 3) * Math.PI * 2 }, () => s.tilt(0.94, bar));
        s.turn(0.3, () => s.block(0.42, 0.42, 0.42, C.slate, { y: -0.21, top: C.steel }));
      });
      return;
    }
    if (variant === 1) {
      // dragon's teeth
      for (const [x, z, k] of [
        [-0.95, 0.1, 1],
        [0, -0.12, 1.1],
        [0.95, 0.1, 0.95],
      ] as const)
        s.at(x, 0, z, () => {
          s.block(0.86, 0.14, 0.86, tone(C.concrete, 0.8));
          s.at(0, 0.14, 0, () =>
            taper(s, 0.72, 0.24, 0.82 * k, C.concrete, tone(C.concrete, 1.15)),
          );
          s.block(0.3, 0.1, 0.02, C.moss, { x: (rnd() - 0.5) * 0.3, y: 0.05, z: 0.435 });
        });
      return;
    }
    // sharpened logs on a beam
    s.at(-1.05, 0.62, 0, () => s.cyl(0.11, 2.1, C.woodDark, { axis: 'x', sides: 7 }));
    for (let i = 0; i < 5; i++)
      s.put({ x: (i - 2) * 0.46, y: 0.62, turn: i % 2 ? Math.PI : 0, tilt: 0.86 }, () => {
        s.at(0, -0.92, 0, () => s.cyl(0.085, 1.62, C.wood, { sides: 6 }));
        s.at(0, 0.7, 0, () => s.cyl(0.085, 0.3, C.woodLight, { top: 0, sides: 6 }));
      });
  },
});

export const barbedWire = model('barbed-wire', {
  tags: ['wire', 'barrier', 'obstacle', 'fence', 'army', 'trench'],
  solid: { w: 2.2, d: 0.7, h: 0.9 },
  build(s, { rnd }) {
    // crossed posts at the ends, a coil between them
    for (const x of [-1.05, 1.05])
      for (const t of [-0.55, 0.55])
        s.put({ x: x + t * 0.06, y: 0.48, tilt: t }, () =>
          s.block(0.1, 1.24, 0.1, t < 0 ? C.wood : C.woodDark, { y: -0.58, top: C.woodLight }),
        );
    s.block(2.1, 0.06, 0.06, C.wood, { y: 0.5 });
    const [turns, m, R] = [6, 7, 0.4];
    const p = (i: number): V3 => {
      const a = (i / m) * Math.PI * 2;
      return [-1.05 + (2.1 * i) / (turns * m), 0.46 + Math.cos(a) * R, Math.sin(a) * R];
    };
    for (let i = 0; i < turns * m; i++) {
      const [a, b] = [p(i), p(i + 1)];
      s.along(a, b, (l) =>
        s.cyl(0.028, l, i % 2 ? C.steel : C.silver, { sides: 3, cap: false, base: false }),
      );
      // barbs
      if (i % 2)
        s.put({ x: a[0], y: a[1], z: a[2], roll: rnd() * 3, tilt: rnd() * 3 }, () =>
          s.block(0.035, 0.18, 0.035, C.silver, { y: -0.09 }),
        );
    }
  },
});

export const flagPole = model('flag-pole', {
  tags: ['flag', 'team', 'camp', 'base', 'goal'],
  solid: { r: 0.3, h: 4.6 },
  tint: C.pink,
  build(s) {
    s.cyl(0.5, 0.18, C.concrete, { sides: 8, cap: tone(C.concrete, 1.1) });
    s.at(0, 0.18, 0, () => s.cyl(0.2, 0.3, C.coal, { top: 0.12, sides: 8 }));
    s.at(0, 0.4, 0, () => s.cyl(0.075, 4.2, C.white, { top: 0.05, sides: 6 }));
    s.at(0, 4.62, 0, () => s.ball(0.12, C.yellow, { sides: 8, rings: 5 }));
    // the rope on its cleat
    s.beam([0.11, 1.1, 0.0], [0.09, 4.5, 0.0], 0.035, C.straw);
    s.block(0.12, 0.2, 0.09, C.coal, { x: 0.1, y: 0.95 });
  },
  // the cloth in five strips; each swings a little later than the one before it
  parts: [0, 1, 2, 3, 4].map((i) => ({
    at: [0, 0, 0] as V3,
    motion: {
      kind: 'sway',
      axis: 'y',
      angle: 0.03 + i * 0.03,
      period: 2,
      phase: -i * 0.13,
    } as const,
    build(s: Sculpt, { tint }: { tint: Color }) {
      const [x0, x1] = [0.07 + i * 0.36, 0.07 + (i + 1) * 0.36 + 0.015];
      const sag = i * 0.03;
      const [lo, mid, hi] = [3.05 - sag, 3.72 - sag, 4.4 - sag];
      const notch = i === 4 ? 0.3 : 0;
      const c = i === 1 ? tone(C.white, 0.95) : tone(tint, i % 2 ? 0.86 : 1.04);
      s.sheet(
        [
          [x0, lo, 0],
          [x1, lo - 0.03, 0],
          [x1 - notch, mid, 0],
          [x0, mid, 0],
        ],
        c,
      );
      s.sheet(
        [
          [x0, mid, 0],
          [x1 - notch, mid, 0],
          [x1, hi - 0.03, 0],
          [x0, hi, 0],
        ],
        tone(c, 1.06),
      );
    },
  })),
});

export const fieldKitchen = model('field-kitchen', {
  tags: ['food', 'kitchen', 'camp', 'army', 'pot', 'fire'],
  solid: { w: 1.5, d: 2.2, h: 1.7 },
  tint: ARMY,
  build(s, { tint }) {
    const c = tint;
    s.mirror(() => wheel(s, 0.74, 0.42, -0.1, 0.42, 0.18, C.yellow));
    s.beam([0, 0.55, 1.0], [0, 0.12, 1.95], 0.12, C.coal);
    s.block(1.2, 0.72, 1.9, c, { y: 0.4, bevel: 0.08, top: tone(c, 1.15) });
    s.block(1.32, 0.09, 2.02, tone(c, 0.72), { y: 0.62 });
    // the fire behind its door, two pots
    s.mirror(() => {
      s.block(0.05, 0.3, 0.44, C.coal, { x: 0.61, y: 0.74, z: 0.5 });
      s.glow(() => s.block(0.03, 0.16, 0.3, C.orange, { x: 0.63, y: 0.8, z: 0.5 }));
    });
    s.at(0, 1.1, 0.42, () => {
      s.lathe(
        [
          [0.42, 0],
          [0.5, 0.3],
          [0.46, 0.36],
        ],
        C.steel,
        { sides: 10, cap: C.orange },
      );
      s.torus(0.46, 0.05, C.silver, { sides: 10, tube: 4, y: 0.36 });
      for (const [x, z, q] of [
        [0.15, 0.1, C.green],
        [-0.18, 0.05, C.yellow],
        [0.02, -0.2, C.red],
      ] as const)
        s.at(x, 0.34, z, () => s.ball(0.08, q, { sides: 6, rings: 4 }));
      s.beam([-0.1, 0.3, 0.1], [-0.42, 0.95, -0.05], 0.06, C.woodLight);
    });
    s.at(0, 1.1, -0.42, () => {
      s.cyl(0.34, 0.34, C.slate, { sides: 10, cap: C.steel });
      s.at(0, 0.34, 0, () => {
        s.cyl(0.37, 0.08, C.steel, { top: 0.2, sides: 10 });
        s.at(0, 0.08, 0, () => s.ball(0.07, C.red, { sides: 6, rings: 4, y: 0.03 }));
      });
    });
    // the chimney
    s.at(0.38, 1.05, -0.78, () => {
      s.cyl(0.11, 1.25, C.coal, { sides: 8 });
      s.at(0, 1.3, 0, () => s.cyl(0.2, 0.12, C.slate, { top: 0.04, sides: 8 }));
    });
    // a ladle rack and a stool beside it
    s.at(1.15, 0, 0.75, () => {
      s.cyl(0.24, 0.42, C.wood, { sides: 8, cap: C.woodLight });
      s.at(0, 0.42, 0, () => s.cyl(0.13, 0.1, C.bone, { top: 0.2, sides: 8, cap: C.orange }));
    });
  },
  parts: [
    {
      at: [0.38, 2.62, -0.78],
      motion: [
        { kind: 'bob', height: 0.09, period: 3 },
        { kind: 'pulse', amount: 0.12, period: 2.2 },
      ],
      build: (s) =>
        puffs(
          s,
          [
            [0, 0, 0, 0.17],
            [0.12, 0.3, -0.05, 0.23],
            [0.02, 0.62, -0.12, 0.16],
          ],
          C.silver,
        ),
    },
  ],
});

// ---- ruins

/** broken bricks around a ruin */
function rubble(s: Sculpt, rnd: () => number, n: number, w: number, d: number, colors: Color[]) {
  for (let i = 0; i < n; i++) {
    const k = 0.14 + rnd() * 0.2;
    s.put({ x: (rnd() - 0.5) * w, z: (rnd() - 0.5) * d, turn: rnd() * 6, y: 0 }, () =>
      i % 3
        ? s.rock(k, colors[i % colors.length], rnd, { sides: 5 })
        : s.block(k * 1.8, k * 0.8, k, colors[i % colors.length], {
            top: tone(colors[i % colors.length], 1.15),
          }),
    );
  }
}

export const ruinedHouse = model('ruined-house', {
  tags: ['ruin', 'house', 'building', 'cover', 'war', 'landmark'],
  solid: { w: 3.8, d: 3, h: 3 },
  variants: 3,
  build(s, { variant, rnd, pick }) {
    const c = pick([C.sand, 0xd9b0a0, C.bone, 0xb9c4c0]);
    const brick = C.brick;
    const inner = tone(mixColor(c, C.lilac, 0.35), 0.9);
    const wall = (p: Parameters<typeof brokenWall>[1], x: number, z: number, turn = 0) =>
      s.put({ x, z, turn }, () => brokenWall(s, p, 0.24, c, brick));
    // patches where the plaster fell off
    const patch = (x: number, y: number, w: number, z: number) => {
      s.block(w, 0.2, 0.03, brick, { x, y, z });
      s.block(w * 0.6, 0.18, 0.03, tone(brick, 0.9), { x: x + 0.08, y: y + 0.2, z });
    };
    const frame = (x: number, y: number, w: number, h: number, z: number) => {
      s.block(w + 0.16, 0.09, 0.32, C.bone, { x, y: y - 0.08, z });
      s.block(0.07, h, 0.1, C.woodDark, { x, y, z });
      s.block(w, 0.07, 0.1, C.woodDark, { x, y: y + h * 0.5, z });
    };
    if (variant === 0) {
      // two storeys, the right corner is gone, the roof's beams stick out
      wall(
        [
          { w: 0.5, h0: 4.1, h1: 4.3 },
          { w: 0.7, h0: 4.3, h1: 4.0, gap: [2.5, 3.4] },
          { w: 0.5, h0: 4.0, h1: 3.5 },
          { w: 0.8, h0: 3.5, h1: 2.75, gap: [0, 1.75] },
          { w: 0.4, h0: 2.75, h1: 2.0 },
          { w: 0.6, h0: 2.0, h1: 1.5, gap: [0.8, 1.7] },
          { w: 0.5, h0: 1.5, h1: 0.5 },
        ],
        -2,
        1.4,
      );
      wall(
        [
          { w: 0.7, h0: 1.2, h1: 2.2 },
          { w: 0.7, h0: 2.2, h1: 3.2, gap: [0.8, 1.75] },
          { w: 0.8, h0: 3.2, h1: 4.4 },
          { w: 0.5, h0: 4.4, h1: 4.2 },
        ],
        -1.89,
        -1.5 + 0.22,
        -Math.PI / 2,
      );
      wall(
        [
          { w: 0.9, h0: 3.3, h1: 2.6 },
          { w: 0.8, h0: 2.6, h1: 1.4, gap: [0.8, 1.5] },
          { w: 1.2, h0: 1.4, h1: 0.7 },
        ],
        -2,
        -1.28,
      );
      // what is left of the upper floor
      s.block(1.6, 0.13, 2.5, C.woodDark, { x: -1.02, y: 2.05, z: 0.06, top: C.wood });
      for (const z of [-0.8, 0, 0.8])
        s.block(2.5 - z * 0.5, 0.14, 0.16, C.wood, { x: -0.6 - z * 0.25, y: 1.91, z });
      frame(-1.15, 2.5, 0.7, 0.9, 1.4);
      frame(0.7, 0.8, 0.6, 0.9, 1.4);
      patch(-0.55, 2.13, 0.46, 1.525);
      patch(-1.6, 0.6, 0.55, 1.525);
      patch(1.25, 0.25, 0.4, 1.525);
      for (const [z, l] of [
        [-0.7, 1.7],
        [0.1, 1.2],
        [0.9, 0.8],
      ])
        s.beam([-1.85, 3.7, z], [-1.85 + l, 3.7 + l * 0.62, z], 0.14, C.woodDark);
      s.block(0.86, 0.1, 0.34, C.stone, { x: 0.1, y: 0, z: 1.5 });
      s.at(1.2, 0, 0.4, () => rubble(s, rnd, 9, 1.8, 1.7, [brick, c, C.stone]));
    } else if (variant === 1) {
      // a gable with an empty window, the roof hangs down behind it
      wall(
        [
          { w: 0.7, h0: 1.7, h1: 2.35 },
          { w: 0.5, h0: 2.35, h1: 2.85, gap: [0.8, 1.7] },
          { w: 0.4, h0: 2.85, h1: 3.25 },
          { w: 0.75, h0: 3.25, h1: 3.3, gap: [0, 1.75] },
          { w: 0.55, h0: 3.0, h1: 2.4 },
          { w: 0.5, h0: 2.4, h1: 1.9, gap: [0.8, 1.7] },
          { w: 0.45, h0: 1.6, h1: 1.0 },
        ],
        -1.95,
        1.4,
      );
      wall(
        [
          { w: 1.0, h0: 0.7, h1: 1.1 },
          { w: 1.7, h0: 1.2, h1: 1.7 },
        ],
        -1.83,
        -1.42,
        -Math.PI / 2,
      );
      wall(
        [
          { w: 0.7, h0: 0.8, h1: 0.5 },
          { w: 1.3, h0: 0.5, h1: 1.2 },
        ],
        1.75,
        -0.72,
        -Math.PI / 2,
      );
      // roof slab: tiles on beams
      s.put({ x: -0.78, y: 1.48, z: -0.02, roll: 0.62 }, () => {
        s.block(1.9, 0.1, 2.5, C.woodDark, { x: 0 });
        for (let i = 0; i < 5; i++)
          s.block(0.36, 0.1, 2.4 - i * 0.28, i % 2 ? tone(C.brick, 1.1) : C.brick, {
            x: -0.74 + i * 0.37,
            y: 0.1,
            z: -0.1 + i * 0.1,
            top: tone(C.coral, i % 2 ? 0.85 : 0.95),
          });
      });
      frame(-1.0, 0.8, 0.5, 0.9, 1.4);
      frame(1.2, 0.8, 0.5, 0.9, 1.4);
      patch(-0.2, 2.1, 0.5, 1.525);
      patch(-1.55, 0.35, 0.45, 1.525);
      s.at(0.7, 0, -0.3, () => rubble(s, rnd, 10, 2, 1.6, [brick, C.stone, c]));
    } else {
      // low walls and the chimney that stayed
      wall(
        [
          { w: 0.8, h0: 1.3, h1: 0.9 },
          { w: 0.5, h0: 0.9, h1: 0.7 },
          { w: 0.9, h0: 0, h1: 0 },
          { w: 0.7, h0: 0.5, h1: 0.9 },
          { w: 0.9, h0: 0.9, h1: 1.5 },
        ],
        -1.95,
        1.4,
      );
      wall(
        [
          { w: 1.2, h0: 1.6, h1: 0.6 },
          { w: 1.5, h0: 0.6, h1: 1.2 },
        ],
        -1.83,
        -1.42,
        -Math.PI / 2,
      );
      wall(
        [
          { w: 1, h0: 1.7, h1: 1.1 },
          { w: 1.7, h0: 1.0, h1: 1.4 },
        ],
        1.74,
        -1.42,
        -Math.PI / 2,
      );
      s.at(-0.2, 0, -1.1, () => {
        s.block(1.5, 1.3, 0.7, brick, { top: tone(brick, 1.15) });
        s.block(0.7, 0.75, 0.06, C.ink, { y: 0.1, z: 0.345 });
        s.block(1.64, 0.14, 0.86, C.stone, { y: 1.24, top: tone(C.stone, 1.15) });
        s.at(0, 1.38, 0, () => taper(s, 1.0, 0.68, 0.6, tone(brick, 0.95)));
        s.block(0.66, 1.9, 0.6, brick, { y: 1.9 });
        s.block(0.8, 0.16, 0.74, C.stone, { y: 3.6 });
        for (const [x, h] of [
          [-0.18, 0.3],
          [0.16, 0.22],
        ])
          s.at(x, 3.76, 0, () => s.cyl(0.12, h, tone(brick, 1.2), { sides: 6, cap: C.ink }));
        for (let i = 0; i < 5; i++)
          s.block(0.2, 0.09, 0.64, tone(brick, i % 2 ? 0.8 : 1.2), {
            x: (i % 2 ? -1 : 1) * 0.2,
            y: 2.05 + i * 0.3,
          });
      });
      s.at(0.4, 0, 0.3, () => rubble(s, rnd, 11, 2.2, 1.6, [brick, C.stone, c]));
      s.beam([1.4, 0.1, 0.8], [-0.3, 0.55, -0.3], 0.16, C.woodDark);
    }
    s.block(4.1, 0.05, 3.1, tone(inner, 0.7), { top: tone(C.stone, 0.75) });
  },
});

export const ruinedTower = model('ruined-tower', {
  tags: ['ruin', 'tower', 'castle', 'cover', 'landmark'],
  solid: { r: 1.5, h: 4 },
  variants: 2,
  build(s, { variant, rnd }) {
    const n = 12;
    const low = variant === 1;
    const h = [4.6, 4.9, 4.2, 3.5, 2.6, 1.7, 0.9, 1.3, 2.2, 3.0, 3.9, 4.3].map(
      (v) => (low ? v * 0.42 : v) + (rnd() - 0.5) * 0.3,
    );
    const c = C.stone;
    ringWall(s, 1.62, 0.34, h, (i) => tone(c, i % 2 ? 0.94 : 1.04), { r2: 1.42, inner: 0.65 });
    s.cyl(1.35, 0.06, C.slate, { sides: n });
    // storeys of darker stones, a window, a floor beam
    const facet = (i: number, fn: () => void) => s.turn(((i + 1) / n) * Math.PI * 2, fn);
    for (let i = 0; i < n; i++)
      facet(i, () => {
        for (let k = 0; k < h[i] / 0.7 - 1; k++) {
          const y = 0.25 + k * 0.7 + (i % 2) * 0.34;
          if (y + 0.24 > h[i] || rnd() < 0.35) continue;
          s.block(0.3 + rnd() * 0.16, 0.2, 0.06, tone(c, rnd() < 0.5 ? 0.78 : 1.16), {
            x: (rnd() - 0.5) * 0.25,
            y,
            z: 1.565 - 0.042 * y * (low ? 2.2 : 1),
          });
        }
      });
    if (!low) {
      facet(11, () => {
        s.block(0.44, 0.9, 0.06, C.ink, { y: 2.5, z: 1.42 });
        s.block(0.64, 0.14, 0.22, tone(c, 1.15), { y: 3.38, z: 1.44 });
        s.block(0.6, 0.1, 0.24, tone(c, 1.15), { y: 2.42, z: 1.45 });
      });
      for (const x of [-0.5, 0.2]) s.beam([x, 2.5, -1.1], [x + 0.1, 2.42, 0.8], 0.16, C.woodDark);
      facet(0, () => {
        s.block(0.8, 1.3, 0.09, C.woodDark, { z: 1.56, y: 0.02 });
        s.block(0.96, 0.18, 0.2, tone(c, 1.15), { y: 1.3, z: 1.52 });
        s.block(0.12, 0.12, 0.04, C.gold, { x: 0.22, y: 0.62, z: 1.62 });
      });
    }
    // ivy, and what fell down on the open side
    for (const i of [1, 9])
      facet(i, () => {
        for (let k = 0; k < 5; k++)
          s.block(0.34 - k * 0.04, 0.3, 0.07, k % 2 ? C.moss : C.leaf, {
            x: (rnd() - 0.5) * 0.25,
            y: k * 0.28,
            z: 1.6 - k * 0.012,
          });
      });
    facet(6, () => s.at(0, 0, 1.7, () => rubble(s, rnd, 8, 1.7, 1.2, [c, tone(c, 0.85), C.moon])));
  },
});

export const bridge = model('bridge', {
  tags: ['bridge', 'road', 'river', 'modular', 'ruin', 'army'],
  solid: { w: 4, d: 2.4, h: 1.6 },
  variants: 4,
  build(s, { variant, rnd }) {
    // 4 m along x, the deck at 1.6 m: a stone arch · its broken end · planks on trestles · a steel truss
    const [H, D] = [1.6, 2.4];
    if (variant < 2) {
      const c = C.stone;
      const n = 8;
      const arc = (i: number): V2 => {
        const a = Math.PI * (1 - i / n);
        return [Math.cos(a) * 1.45, Math.sin(a) * 1.12];
      };
      // pier, vault, pier: upright strips, so that the shadow at the ground stays at the ground
      const strip = (line: V2[]) => s.extrude(line, D, c, { side: tone(c, 0.72), back: c });
      strip([
        [-2, 0],
        [-1.45, 0],
        [-1.45, H],
        [-2, H],
      ]);
      for (let i = 0; i < (variant ? 5 : n); i++) {
        const [p, q] = [arc(i), arc(i + 1)];
        strip([p, q, [q[0], H], [p[0], H]]);
      }
      if (variant) strip([arc(5), [0.72, 1.2], [0.62, 1.38], [0.88, H], [arc(5)[0], H]]);
      else
        strip([
          [1.45, 0],
          [2, 0],
          [2, H],
          [1.45, H],
        ]);
      const end = variant ? 0.8 : 2;
      for (const z of [-1, 1]) {
        // parapets, and the arch stones in two tones
        s.block(end + 2, 0.34, 0.24, tone(c, 1.06), {
          x: (end - 2) / 2,
          y: H,
          z: z * (D / 2 - 0.12),
          top: tone(c, 1.2),
        });
        for (let i = 0; i < (variant ? 5 : 9); i++) {
          const a = Math.PI * (1 - (i + 0.5) / 9);
          s.put(
            { x: Math.cos(a) * 1.58, y: Math.sin(a) * 1.25, z: z * D * 0.5, roll: a - Math.PI / 2 },
            () => s.block(0.4, 0.28, 0.1, tone(c, i % 2 ? 1.2 : 0.8), { y: -0.14 }),
          );
        }
      }
      s.block(end + 2, 0.05, D - 0.5, C.dirt, {
        x: (end - 2) / 2,
        y: H,
        top: mixColor(C.dirt, C.stone, 0.45),
      });
      if (variant) s.at(1.1, 0, 0, () => rubble(s, rnd, 8, 1.2, 2.2, [c, tone(c, 0.85), C.moon]));
      return;
    }
    if (variant === 2) {
      for (let i = 0; i < 10; i++)
        s.block(0.37, 0.11, D, tone(C.wood, i % 3 ? 1 : 1.18), {
          x: -1.8 + i * 0.4,
          y: H - 0.11,
          top: tone(C.woodLight, i % 2 ? 1 : 0.9),
        });
      for (const z of [-0.85, 0.85]) s.block(4, 0.2, 0.18, C.woodDark, { y: H - 0.31, z });
      for (const x of [-1.2, 1.2]) {
        for (const z of [-0.95, 0.95])
          s.beam([x, 0, z * 1.15], [x, H - 0.3, z * 0.85], 0.18, C.woodDark);
        s.beam([x + 0.11, 0.25, -0.95], [x + 0.11, H - 0.4, 0.8], 0.11, C.wood);
        s.block(0.16, 0.16, 2.2, C.wood, { x, y: H - 0.47 });
      }
      for (const z of [-1.12, 1.12]) {
        for (const x of [-1.8, -0.6, 0.6, 1.8])
          s.block(0.12, 0.78, 0.12, C.woodDark, { x, y: H, z });
        s.block(4, 0.09, 0.08, C.woodLight, { y: H + 0.68, z });
        s.block(4, 0.07, 0.06, C.straw, { y: H + 0.36, z });
      }
      return;
    }
    const c = C.rust;
    s.block(3.98, 0.12, D - 0.3, C.coal, { y: H - 0.12, top: C.slate });
    for (const x of [-1.5, -0.5, 0.5, 1.5]) s.block(0.5, 0.012, 0.1, C.yellow, { x, y: H });
    for (const z of [-1.12, 1.12]) {
      s.block(4, 0.2, 0.18, c, { y: H - 0.22, z });
      s.block(4, 0.16, 0.16, tone(c, 1.15), { y: H + 1.3, z });
      for (const x of [-1.92, 0, 1.92]) s.block(0.15, 1.3, 0.13, c, { x, y: H, z });
      s.beam([-1.85, H, z], [-0.05, H + 1.3, z], 0.11, tone(c, 1.1));
      s.beam([1.85, H, z], [0.05, H + 1.3, z], 0.11, tone(c, 1.1));
    }
    for (const x of [-1.92, 1.92]) s.block(0.12, 0.12, 2.1, tone(c, 0.9), { x, y: H + 1.31 });
    // a concrete pier in the middle
    s.block(0.7, H - 0.4, 1.9, C.concrete);
    s.block(0.95, 0.2, 2.3, tone(C.concrete, 1.1), { y: H - 0.4 });
  },
});
// ---- castle set: pieces of GRID.castle (3 m); the tint colours banners and roofs ------------------

const ROCK = 0x9b98ae;

/** battlements along x, w wide */
function merlons(s: Sculpt, w: number, y: number, z: number, n: number, c: Color, d = 0.3) {
  const u = w / (2 * n);
  for (let i = 0; i < n; i++)
    s.block(u, 0.46, d, c, { x: (i * 2 + 1) * u - w / 2, y, z, top: tone(c, 1.16) });
}

/** a hanging banner facing +z, its top at the origin */
function banner(s: Sculpt, w: number, h: number, c: Color) {
  s.block(w + 0.2, 0.09, 0.09, C.gold, { y: -0.04, z: 0.03 });
  s.at(0, 0, 0.05, () => {
    s.sheet(
      [
        [-w / 2, -h, 0],
        [0, -h + w * 0.35, 0],
        [0, 0, 0],
        [-w / 2, 0, 0],
      ],
      c,
    );
    s.sheet(
      [
        [0, -h + w * 0.35, 0],
        [w / 2, -h, 0],
        [w / 2, 0, 0],
        [0, 0, 0],
      ],
      tone(c, 0.92),
    );
    // a crown, the same for everybody
    s.at(0, -h * 0.55, 0.012, () =>
      s.pixels(['#.#.#', '#####', '#####'], w * 0.13, { '#': C.yellow }),
    );
  });
}

/** an arrow slit in a wall facing +z */
const slit = (s: Sculpt, x: number, y: number, z: number, h = 0.62) => {
  s.block(0.36, h + 0.2, 0.06, tone(ROCK, 0.82), { x, y: y - 0.1, z });
  s.block(0.13, h, 0.05, C.ink, { x, y, z: z + 0.02 });
};

export const castleWall = model('castle-wall', {
  tags: ['castle', 'wall', 'modular', 'medieval', 'stone', 'defence', 'team'],
  solid: { w: 3, d: 1, h: 3 },
  tint: C.red,
  variants: 4,
  build(s, { variant, tint, rnd }) {
    // plain · with a banner · breached · with stairs behind it
    const c = ROCK;
    if (variant === 2) {
      const h = [
        [2.95, 2.8],
        [2.3, 2.0],
        [1.4, 1.15],
        [0.6, 0.75],
        [1.0, 1.25],
        [1.9, 2.2],
        [2.7, 2.95],
      ];
      for (let i = 0; i < 7; i++) {
        const [a, b] = [-1.5 + (i * 3) / 7, -1.5 + ((i + 1) * 3) / 7];
        s.extrude(
          [
            [a, 0],
            [b, 0],
            [b, h[i][1]],
            [a, h[i][0]],
          ],
          1,
          c,
          { side: tone(c, 0.78), back: tone(c, 0.92) },
        );
      }
      s.block(0.4, 0.46, 0.3, c, { x: -1.28, y: 2.78, z: 0.34, top: tone(c, 1.16) });
      for (const x of [-1.1, 1.15]) s.at(x, 0, 0.5, () => stones(s, 0.7, 1.7, 0, 4, c, rnd));
      s.at(0.1, 0, 0.75, () => rubble(s, rnd, 9, 1.9, 1.0, [c, tone(c, 0.82), C.moon]));
      s.at(0.1, 0, -0.75, () => rubble(s, rnd, 5, 1.7, 0.8, [c, tone(c, 0.82)]));
      return;
    }
    s.block(3, 2.75, 1, c, { top: C.stone });
    s.block(3.02, 0.32, 1.14, tone(c, 0.85));
    s.block(3.02, 0.2, 1.16, tone(c, 1.1), { y: 2.62, top: tone(c, 0.9) });
    merlons(s, 3, 2.82, 0.42, 3, c);
    s.block(3, 0.22, 0.24, c, { y: 2.82, z: -0.45, top: tone(c, 1.12) });
    s.at(0, 0.35, 0.5, () => stones(s, 3, 2.2, 0, variant === 1 ? 9 : 12, c, rnd));
    s.put({ y: 0.35, z: -0.5, turn: Math.PI }, () =>
      stones(s, 3, 2.2, 0, variant === 3 ? 0 : 9, c, rnd),
    );
    if (variant === 1) s.at(0, 2.45, 0.56, () => banner(s, 0.95, 1.75, tint));
    else slit(s, 0, 1.2, 0.505);
    if (variant === 3)
      for (let i = 0; i < 8; i++)
        s.block(0.38, 0.34 * (i + 1), 0.95, tone(c, i % 2 ? 0.92 : 1), {
          x: -1.31 + i * 0.372,
          z: -0.97,
          top: tone(c, 1.16),
        });
  },
});

export const castleTower = model('castle-tower', {
  tags: ['castle', 'tower', 'modular', 'medieval', 'stone', 'defence', 'landmark', 'team'],
  solid: { r: 1.25, h: 5 },
  tint: C.red,
  variants: 2,
  build(s, { variant, tint, rnd }) {
    // fits on corners and between walls: battlements, or a pointed roof
    const c = ROCK;
    const n = 12;
    s.lathe(
      [
        [1.5, 0],
        [1.42, 0.35],
        [1.32, 0.4],
        [1.26, 4.0],
        [1.55, 4.35],
        [1.55, 4.62],
      ],
      [tone(c, 0.85), tone(c, 0.9), c, tone(c, 0.8), tone(c, 1.08)],
      { sides: n, cap: C.stone },
    );
    for (let i = 0; i < 20; i++) {
      const y = 0.6 + rnd() * 3.1;
      s.turn((Math.floor(rnd() * n) / n) * Math.PI * 2, () =>
        s.block(0.3 + rnd() * 0.14, 0.18, 0.05, tone(c, rnd() < 0.5 ? 0.84 : 1.12), {
          x: (rnd() - 0.5) * 0.16,
          y,
          z: 1.272 - 0.0161 * y,
        }),
      );
    }
    s.ring(4, 0, () => slit(s, 0, 2.4, 1.24), 0);
    if (variant === 0) {
      s.ring(
        6,
        1.4,
        () => s.block(0.62, 0.5, 0.28, c, { y: 4.62, top: tone(c, 1.16) }),
        Math.PI / 6,
      );
      s.at(0, 4.62, 0, () => {
        s.cyl(0.05, 1.7, C.woodDark, { sides: 5 });
        s.sheet(
          [
            [0.04, 1.1, 0],
            [0.95, 1.38, 0],
            [0.04, 1.66, 0],
          ],
          tint,
        );
      });
    } else {
      s.at(0, 4.62, 0, () => {
        s.cyl(1.3, 0.75, tone(c, 0.96), { sides: n });
        s.ring(
          6,
          1.235,
          () => {
            s.block(0.34, 0.4, 0.06, C.ink, { y: 0.18 });
            s.glow(() => s.panel(0.22, 0.28, 0xffd070, { y: 0.24, z: 0.035 }));
          },
          0,
        );
        s.at(0, 0.7, 0, () =>
          s.lathe(
            [
              [1.75, 0],
              [1.05, 1.0],
              [0.45, 2.1],
              [0, 3.0],
            ],
            [tint, tone(tint, 1.05), tone(tint, 1.1)],
            { sides: n, base: C.woodDark },
          ),
        );
        s.at(0, 3.6, 0, () => s.cyl(0.05, 0.75, C.gold, { sides: 5 }));
        s.at(0, 4.38, 0, () => s.ball(0.11, C.yellow, { sides: 6, rings: 4 }));
      });
    }
  },
});

export const castleGate = model('castle-gate', {
  tags: ['castle', 'gate', 'door', 'portcullis', 'modular', 'medieval', 'defence', 'team'],
  solid: { w: 3, d: 1.5, h: 4 },
  tint: C.red,
  variants: 2,
  build(s, { variant, tint, rnd }) {
    // the portcullis is down, or up (variant 1: walk through)
    const c = ROCK;
    const D = 1.5;
    const n = 6;
    const arc = (i: number): V2 => {
      const a = Math.PI * (1 - i / n);
      return [Math.cos(a) * 0.85, 1.6 + Math.sin(a) * 0.75];
    };
    const strip = (line: V2[]) =>
      s.extrude(line, D, c, { side: tone(c, 0.7), back: tone(c, 0.95) });
    strip([
      [-1.5, 0],
      [-0.85, 0],
      [-0.85, 3.6],
      [-1.5, 3.6],
    ]);
    strip([
      [0.85, 0],
      [1.5, 0],
      [1.5, 3.6],
      [0.85, 3.6],
    ]);
    for (let i = 0; i < n; i++) {
      const [p, q] = [arc(i), arc(i + 1)];
      strip([p, q, [q[0], 3.6], [p[0], 3.6]]);
    }
    s.block(3.02, 0.2, D + 0.24, tone(c, 1.1), { y: 3.5, top: C.stone });
    s.mirror(() => {
      s.block(0.63, 0.34, D + 0.16, tone(c, 0.85), { x: 1.195 });
    });
    for (const z of [0.72, -0.72]) merlons(s, 3, 3.7, z, 3, c);
    // arch stones, torches, a shield over the gate
    for (let i = 0; i < 7; i++) {
      const a = Math.PI * (1 - (i + 0.5) / 7);
      s.put(
        { x: Math.cos(a) * 0.98, y: 1.6 + Math.sin(a) * 0.88, z: D / 2, roll: a - Math.PI / 2 },
        () => s.block(0.38, 0.26, 0.12, tone(c, i % 2 ? 1.18 : 0.8), { y: -0.13 }),
      );
    }
    s.mirror(() => {
      s.at(1.2, 0.4, D / 2, () => stones(s, 0.62, 1.1, 0, 3, c, rnd));
      s.at(1.2, 1.75, D / 2 + 0.08, () => {
        s.put({ tilt: 0.3 }, () => s.cyl(0.06, 0.42, C.woodDark, { sides: 6, top: 0.08 }));
        s.glow(() =>
          s.at(0, 0.38, 0.12, () => {
            s.crystal(0.13, 0.4, C.orange, { sides: 5 });
            s.at(0, 0, 0.05, () => s.crystal(0.09, 0.26, C.yellow, { sides: 4 }));
          }),
        );
      });
    });
    s.at(0, 2.72, D / 2 + 0.05, () => {
      s.extrude(
        [
          [0, -0.1],
          [0.34, 0.2],
          [0.34, 0.68],
          [-0.34, 0.68],
          [-0.34, 0.2],
        ],
        0.1,
        C.gold,
      );
      s.extrude(
        [
          [0, 0.02],
          [0.24, 0.24],
          [0.24, 0.58],
          [-0.24, 0.58],
          [-0.24, 0.24],
        ],
        0.16,
        tint,
      );
    });
    // the portcullis in its slot
    const y = variant ? 1.7 : 0.02;
    s.at(0, y, 0.35, () => {
      for (let i = 0; i < 5; i++) {
        const x = (i - 2) * 0.35;
        const h = 1.6 + Math.sqrt(Math.max(0, 1 - (x / 0.85) ** 2)) * 0.72 - (variant ? 1.45 : 0);
        s.block(0.1, h - 0.12, 0.1, C.coal, { x, y: 0.12 });
        s.put({ x, y: 0.13, roll: Math.PI }, () =>
          s.cyl(0.07, 0.13, C.steel, { top: 0, sides: 4 }),
        );
      }
      for (const v of variant ? [0.3] : [0.35, 0.85, 1.35, 1.85])
        s.block(v > 1.7 ? 1.3 : 1.66, 0.1, 0.07, C.slate, { y: v });
    });
    s.block(1.68, 0.03, D - 0.1, C.slate);
    if (variant) return;
    // wooden doors stand open behind it
    s.mirror(() =>
      s.put({ x: 0.8, z: -0.75, turn: -0.1 }, () => {
        s.block(0.1, 1.6, 0.75, C.wood, { y: 0.03, z: -0.36 });
        for (const v of [0.3, 1.2]) s.block(0.14, 0.12, 0.76, C.coal, { y: v, z: -0.36 });
      }),
    );
  },
});

export const castleKeep = model('castle-keep', {
  tags: ['castle', 'keep', 'building', 'medieval', 'landmark', 'big', 'team'],
  solid: { w: 5, d: 4, h: 7 },
  tint: C.red,
  build(s, { tint, rnd }) {
    const c = ROCK;
    loft(s, [rect(5.3, 4.3, 0), rect(5, 4, 0.5)], tone(c, 0.85), tone(c, 0.95));
    s.block(4.8, 4.0, 3.8, c, { y: 0.48, top: C.stone });
    s.block(5.1, 0.26, 4.1, tone(c, 1.1), { y: 4.4, top: C.stone });
    for (const t of [0, 1, 2, 3])
      s.turn((t * Math.PI) / 2, () =>
        merlons(s, t % 2 ? 3.4 : 4.5, 4.66, t % 2 ? 2.38 : 1.88, t % 2 ? 3 : 4, c),
      );
    for (const [t, w, d, n] of [
      [0, 4.4, 1.9, 12],
      [1, 3.4, 2.4, 7],
      [2, 4.4, 1.9, 10],
      [3, 3.4, 2.4, 7],
    ] as const)
      s.turn((t * Math.PI) / 2, () => s.at(0, 0.6, d, () => stones(s, w, 3.6, 0, n, c, rnd)));
    // the upper house with a hipped roof in the tint
    s.block(3.0, 1.4, 2.2, tone(c, 1.04), { y: 4.6 });
    loft(
      s,
      [rect(3.5, 2.7, 6.0), rect(3.5, 2.7, 6.1), rect(1.3, 0.3, 7.5)],
      [tone(tint, 0.75), tint],
      tone(tint, 1.1),
    );
    s.mirror(() =>
      s.at(0.65, 7.45, 0, () => {
        s.cyl(0.05, 0.6, C.gold, { sides: 5 });
        s.at(0, 0.6, 0, () => s.ball(0.1, C.yellow, { sides: 6, rings: 4 }));
      }),
    );
    // corner turrets
    for (const x of [-1, 1])
      s.at(x * 2.35, 0, 1.75, () => {
        s.lathe(
          [
            [0.72, 0],
            [0.62, 0.5],
            [0.58, 4.6],
            [0.78, 4.9],
            [0.78, 5.5],
          ],
          [tone(c, 0.85), tone(c, 0.96), tone(c, 0.8), tone(c, 1.06)],
          { sides: 8, cap: C.stone },
        );
        s.at(0, 5.48, 0, () => s.cyl(0.96, 1.6, tint, { top: 0, sides: 8, base: C.woodDark }));
        s.block(0.12, 0.5, 0.05, C.ink, { y: 3.0, z: 0.56 });
        s.at(0, 7.0, 0, () => s.ball(0.09, C.yellow, { sides: 6, rings: 4 }));
      });
    // lit windows, the door with its steps, banners
    const window = (x: number, y: number, z: number) => {
      s.block(0.62, 0.95, 0.08, tone(c, 0.8), { x, y, z });
      s.glow(() => {
        s.panel(0.36, 0.6, 0xffd070, { x, y: y + 0.12, z: z + 0.05 });
        s.disc(0.18, 0xffd070, { x, y: y + 0.72, z: z + 0.051, sides: 8 });
      });
      s.block(0.05, 0.75, 0.05, C.ink, { x, y: y + 0.12, z: z + 0.045 });
    };
    window(0, 3.05, 1.91);
    window(-0.7, 4.85, 1.11);
    window(0.7, 4.85, 1.11);
    for (const [x, y] of [
      [-0.9, 1.6],
      [0.9, 1.6],
    ] as const)
      s.at(x * 1.35, y + 2.2, 1.93, () => banner(s, 0.7, 1.9, tint));
    s.at(0, 0, 1.95, () => {
      s.block(1.5, 2.1, 0.2, tone(c, 0.8), { y: 0.3 });
      s.block(1.06, 1.75, 0.12, C.wood, { y: 0.42, z: 0.08 });
      for (const y of [0.7, 1.6]) s.block(1.08, 0.12, 0.05, C.coal, { y, z: 0.15 });
      s.block(0.05, 1.75, 0.02, C.woodDark, { y: 0.42, z: 0.145 });
      for (let i = 0; i < 3; i++)
        s.block(1.9 - i * 0.2, 0.14 * (i + 1), 0.3, tone(c, 1.05), {
          z: 0.94 - i * 0.29,
          top: tone(c, 1.18),
        });
    });
  },
});

export const siegeTower = model('siege-tower', {
  tags: ['siege', 'tower', 'medieval', 'wood', 'attack', 'team'],
  solid: { w: 2, d: 2.4, h: 5 },
  tint: C.red,
  build(s, { tint }) {
    // rolls towards +z, where the drawbridge is
    s.mirror(() => {
      for (const z of [-0.85, 0.85]) cartWheel(s, 1.12, 0.48, z, 0.48);
      for (const z of [-1.05, 1.05])
        s.beam([0.9, 0.35, z], [0.74, 4.9, z * 0.82], 0.17, C.woodDark);
    });
    s.block(1.9, 0.24, 2.5, C.woodDark, { y: 0.44, top: C.wood });
    // boarded storeys, hides on the front and the sides
    const storey = (y: number, w: number, d: number, h: number, k: number) => {
      s.block(w, h, d, tone(C.wood, k), { y });
      s.block(w + 0.24, 0.13, d + 0.24, C.woodDark, { y: y + h, top: C.woodLight });
      for (const t of [0, 1, 2, 3])
        s.turn((t * Math.PI) / 2, () => {
          const [a, b] = t % 2 ? [d, w] : [w, d];
          for (let i = 1; i < 4; i++)
            s.block(0.05, h, 0.03, tone(C.woodDark, 1.1), {
              x: a * (i / 4 - 0.5),
              y,
              z: b / 2 + 0.005,
            });
        });
    };
    storey(0.68, 1.62, 2.0, 1.25, 1);
    storey(2.06, 1.5, 1.85, 1.25, 1.06);
    storey(3.44, 1.4, 1.72, 0.55, 1);
    s.mirror(() => {
      for (const [x, y, w, h, z] of [[0.86, 2.2, 1.1, 0.95, 0.1]] as const)
        s.put({ x: x - 0.06, y, z, turn: Math.PI / 2 }, () =>
          s.extrude(
            [
              [-w / 2, h],
              [-w * 0.42, 0.12],
              [-w * 0.1, 0.25],
              [w * 0.14, 0],
              [w * 0.46, 0.2],
              [w / 2, h],
            ],
            0.06,
            tint,
          ),
        );
      s.block(0.08, 0.9, 0.6, C.straw, { x: 0.82, y: 0.85, z: -0.4 });
    });
    // battlements on top, a pennant
    for (const z of [-0.88, 0.88])
      for (const x of [-0.5, 0, 0.5]) s.block(0.32, 0.5, 0.12, C.woodLight, { x, y: 4.12, z });
    s.mirror(() => {
      for (const z of [-0.45, 0.05, 0.5])
        s.block(0.12, 0.5, 0.32, C.woodLight, { x: 0.72, y: 4.12, z });
    });
    s.at(0, 4.12, -0.55, () => {
      s.cyl(0.05, 1.5, C.woodDark, { sides: 5 });
      s.sheet(
        [
          [0, 1.0, -0.04],
          [0, 1.25, -0.95],
          [0, 1.48, -0.04],
        ],
        tint,
      );
    });
    // the drawbridge, half down on its ropes; the ram below
    s.put({ y: 3.42, z: 0.95, tilt: 0.95 }, () => {
      s.block(1.2, 1.35, 0.1, C.woodLight);
      for (const y of [0.2, 0.95]) s.block(1.26, 0.12, 0.16, C.woodDark, { y });
    });
    s.mirror(() => s.beam([0.55, 4.5, 0.85], [0.55, 4.15, 1.95], 0.045, C.straw));
    s.at(0, 1.2, 0.9, () => {
      s.cyl(0.2, 0.85, C.woodDark, { axis: 'z', sides: 8 });
      s.at(0, 0, 0.8, () => s.cyl(0.25, 0.3, C.slate, { axis: 'z', sides: 8, top: 0.12 }));
    });
  },
});

export const catapult = model('catapult', {
  tags: ['siege', 'catapult', 'medieval', 'wood', 'artillery', 'attack', 'team'],
  solid: { w: 1.7, d: 2.6, h: 1.8 },
  tint: C.red,
  build(s, { tint }) {
    s.mirror(() => {
      for (const z of [-0.95, 0.95]) cartWheel(s, 0.86, 0.42, z, 0.42);
      s.block(0.2, 0.24, 2.7, C.wood, { x: 0.6, y: 0.36, top: C.woodLight });
      // the A of the frame with its cross bar
      s.beam([0.6, 0.5, -0.35], [0.6, 1.85, 0.32], 0.17, C.woodDark);
      s.beam([0.6, 0.5, 1.0], [0.6, 1.85, 0.36], 0.15, C.wood);
      s.at(0.7, 0.6, -0.25, () => s.cyl(0.17, 0.12, C.gold, { axis: 'x', sides: 8 }));
    });
    s.block(1.5, 0.22, 0.24, C.woodDark, { y: 1.72, z: 0.34, top: C.wood });
    s.block(1.0, 0.26, 0.14, tint, { y: 1.7, z: 0.22 });
    for (const z of [-1.2, 0.2, 1.2]) s.block(1.2, 0.2, 0.2, C.woodDark, { y: 0.37, z });
    // the twisted ropes that throw, a windlass at the back
    s.at(-0.55, 0.6, -0.25, () => {
      s.cyl(0.13, 1.1, C.straw, { axis: 'x', sides: 7 });
    });
    s.at(-0.75, 0.66, -1.05, () => s.cyl(0.08, 1.5, C.woodLight, { axis: 'x', sides: 6 }));
    s.mirror(() =>
      s.put({ x: 0.78, y: 0.66, z: -1.05, tilt: 0.5 }, () => {
        for (const r of [0, Math.PI / 2])
          s.tilt(r, () => s.block(0.06, 0.6, 0.06, C.woodLight, { y: -0.3 }));
      }),
    );
    // stones wait beside it
    for (const [x, z, r] of [
      [1.3, 0.2, 0.2],
      [1.35, 0.62, 0.17],
      [1.28, 0.42, 0.15],
    ] as const)
      s.at(x, r + (r < 0.16 ? 0.27 : 0), z, () => s.ball(r, C.stone, { sides: 7, rings: 5 }));
  },
  // the arm swings a little, as if it were being wound
  parts: [
    {
      at: [0, 0.6, -0.25],
      motion: { kind: 'sway', axis: 'x', angle: 0.13, period: 3.5 },
      build: (s) =>
        s.tilt(-0.78, () => {
          s.block(0.17, 1.75, 0.17, C.woodLight, { y: -0.1 });
          s.at(0, 1.72, 0.02, () => {
            s.put({ tilt: Math.PI / 2 }, () => {
              s.lathe(
                [
                  [0.16, -0.16],
                  [0.33, 0.0],
                  [0.34, 0.1],
                ],
                C.woodDark,
                { sides: 8, cap: tone(C.woodDark, 0.7) },
              );
              s.ball(0.24, C.stone, { sides: 7, rings: 5, y: 0.17 });
            });
          });
        }),
    },
  ],
});

export const ballista = model('ballista', {
  tags: ['siege', 'ballista', 'crossbow', 'medieval', 'wood', 'defence', 'team'],
  solid: { w: 1.6, d: 1.8, h: 1.4 },
  tint: C.red,
  build(s) {
    // a tripod; the bow on it turns
    s.ring(3, 0, () => s.beam([0, 0.05, 0.75], [0, 0.85, 0.08], 0.16, C.woodDark), 0);
    s.cyl(0.13, 0.95, C.wood, { sides: 6 });
    s.at(0, 0.88, 0, () => s.cyl(0.24, 0.12, C.coal, { sides: 8 }));
  },
  parts: [
    {
      at: [0, 1.06, 0],
      motion: { kind: 'sway', axis: 'y', angle: 0.4, period: 6 },
      build: (s, { tint }) =>
        s.tilt(-0.14, () => {
          s.block(0.26, 0.2, 2.1, C.wood, { y: -0.06, top: C.woodLight });
          s.block(0.36, 0.1, 0.5, tint, { y: 0.0, z: -0.62 });
          s.block(0.62, 0.42, 0.18, C.woodDark, { y: -0.12, z: 0.72 });
          s.mirror(() => {
            // the bow in three pieces, and the string pulled back
            s.beam([0.2, 0.1, 0.78], [0.72, 0.1, 0.72], 0.16, C.coal);
            s.beam([0.7, 0.1, 0.73], [1.12, 0.1, 0.46], 0.13, C.slate);
            s.beam([1.1, 0.1, 0.48], [1.3, 0.1, 0.16], 0.1, C.gold);
            s.beam([1.27, 0.12, 0.2], [0.02, 0.2, -0.5], 0.045, C.straw);
          });
          // the bolt with its fins
          s.at(0, 0.23, -0.5, () => {
            s.cyl(0.055, 1.75, C.woodLight, { axis: 'z', sides: 6 });
            s.at(0, 0, 1.72, () => s.cyl(0.14, 0.34, C.steel, { axis: 'z', sides: 4, top: 0 }));
            for (const r of [0.8, -0.8, Math.PI])
              s.roll(r, () =>
                profile(
                  s,
                  [
                    [0.02, 0.03],
                    [0.4, 0.03],
                    [0.3, 0.2],
                    [0.0, 0.2],
                  ],
                  0.045,
                  tint,
                ),
              );
          });
          // crank at the back
          s.at(-0.3, 0.02, -0.92, () => s.cyl(0.09, 0.6, C.coal, { axis: 'x', sides: 6 }));
          s.mirror(() =>
            s.put({ x: 0.32, y: 0.02, z: -0.92, tilt: 0.4 }, () =>
              s.block(0.06, 0.5, 0.07, C.woodLight, { y: -0.25 }),
            ),
          );
        }),
    },
  ],
});

export const oldCannon = model('old-cannon', {
  tags: ['cannon', 'gun', 'medieval', 'pirate', 'artillery', 'castle', 'team'],
  solid: { w: 1.4, d: 2, h: 1.2 },
  tint: C.red,
  variants: 2,
  build(s, { variant, tint }) {
    const ship = variant === 1;
    const y = ship ? 0.66 : 0.78;
    if (ship) {
      // a ship's carriage in the tint on four little wheels
      s.mirror(() => {
        profile(
          s,
          [
            [-0.95, 0.2],
            [0.6, 0.2],
            [0.6, 0.72],
            [0.1, 0.72],
            [-0.1, 0.56],
            [-0.5, 0.56],
            [-0.6, 0.4],
            [-0.95, 0.4],
          ],
          0.16,
          tint,
          { x: 0.3, rim: tone(tint, 1.15) },
        );
        for (const z of [-0.7, 0.4])
          wheel(s, 0.46, 0.2, z, 0.2, 0.13, C.gold, { sides: 8, tyre: C.woodDark });
      });
      s.block(0.6, 0.12, 1.4, C.woodDark, { y: 0.24, z: -0.2 });
    } else {
      // a field carriage on two big wheels
      s.mirror(() => {
        cartWheel(s, 0.6, 0.55, 0.1, 0.55, tint, C.woodDark);
        s.beam([0.24, 0.68, 0.25], [0.16, 0.14, -1.55], 0.17, C.wood);
      });
      s.at(-0.62, 0.55, 0.1, () => s.cyl(0.08, 1.24, C.coal, { axis: 'x', sides: 6 }));
      s.block(0.5, 0.16, 0.24, C.woodDark, { y: 0.06, z: -1.5 });
    }
    // the barrel: fat at the back, rings, a flared mouth
    s.put({ y, z: 0.05, tilt: ship ? -0.1 : -0.24 }, () => {
      spindle(
        s,
        [
          [0, -0.92],
          [0.12, -0.86],
          [0.11, -0.76],
          [0.26, -0.7],
          [0.29, -0.55],
          [0.27, -0.1],
          [0.3, -0.08],
          [0.3, 0.02],
          [0.25, 0.04],
          [0.2, 0.86],
          [0.27, 1.02],
          [0.27, 1.14],
        ],
        (_, k) => (k === 6 || k === 9 || k === 10 ? C.gold : k < 3 ? C.slate : C.coal),
        { sides: 10 },
      );
      s.disc(0.18, C.ink, { z: 1.145, sides: 8 });
      s.beam([0, 0.2, -0.5], [0, 0.46, -0.58], 0.05, C.straw);
      s.glow(() => s.at(0, 0.48, -0.58, () => s.ball(0.06, C.orange, { sides: 5, rings: 3 })));
    });
    if (!ship) return;
    for (const [x, z, q] of [
      [0.85, 0.3, 0],
      [0.98, 0.0, 0],
      [0.72, 0.02, 0],
      [0.85, 0.12, 0.21],
    ] as const)
      s.at(x, 0.14 + q, z, () => s.ball(0.14, C.coal, { sides: 7, rings: 5 }));
  },
});
// ---- industry ------------------------------------------------------------------------------------

const DRIFT = [
  { kind: 'bob', height: 0.12, period: 4 },
  { kind: 'pulse', amount: 0.1, period: 3 },
] as const;

export const factory = model('factory', {
  tags: ['factory', 'building', 'industry', 'smoke', 'chimney', 'landmark', 'big', 'team'],
  solid: { w: 7, d: 4.4, h: 3.4 },
  tint: C.teal,
  build(s, { tint }) {
    const c = C.brick;
    // the hall with a saw-tooth roof, windows lit from inside
    s.block(5.2, 2.3, 4.2, c, { x: 0.9 });
    s.block(5.3, 0.36, 4.3, tone(C.concrete, 0.9), { x: 0.9 });
    s.block(5.3, 0.14, 4.3, C.bone, { x: 0.9, y: 2.3 });
    for (let i = 0; i < 4; i++)
      s.at(-0.99 + i * 1.29, 2.42, 0, () => {
        s.extrude(
          [
            [-0.62, 0],
            [0.62, 0],
            [0.62, 0.12],
            [-0.5, 0.95],
            [-0.62, 0.95],
          ],
          4.1,
          tone(c, 0.9),
          { side: C.slate },
        );
        s.glow(() =>
          s.poly(
            [
              [-0.632, 0.18, -1.9],
              [-0.632, 0.18, 1.9],
              [-0.632, 0.8, 1.9],
              [-0.632, 0.8, -1.9],
            ],
            tone(0xffd070, 1),
          ),
        );
      });
    const win = (x: number, z: number, y: number, w: number, h: number) => {
      s.block(w + 0.14, h + 0.14, 0.07, C.bone, { x, y: y - 0.07, z });
      s.glow(() => s.panel(w, h, 0xffd070, { x, y, z: z + 0.045 }));
      for (let i = 1; i < 3; i++)
        s.block(0.05, h, 0.03, C.coal, { x: x + (i / 3 - 0.5) * w, y, z: z + 0.05 });
      s.block(w, 0.05, 0.03, C.coal, { x, y: y + h * 0.5, z: z + 0.052 });
    };
    for (const x of [-0.95, 2.75]) win(x, 2.1, 1.05, 0.95, 0.8);
    s.put({ x: 0.9, turn: Math.PI }, () => {
      for (const x of [-1.7, 0, 1.7]) win(x, 2.1, 1.05, 1.1, 0.8);
    });
    s.put({ x: 3.5, turn: Math.PI / 2 }, () => {
      for (const x of [-1.1, 1.1]) win(x, 0, 1.05, 1.1, 0.8);
    });
    // the gate with a striped lintel, a sign with a gear in the tint
    s.at(0.9, 0, 2.12, () => {
      s.block(1.7, 1.75, 0.08, C.coal);
      for (let i = 0; i < 5; i++)
        s.block(1.46, 0.24, 0.06, i % 2 ? C.steel : tone(C.steel, 0.86), {
          y: 0.05 + i * 0.27,
          z: 0.04,
        });
      for (let i = 0; i < 6; i++)
        s.block(0.285, 0.18, 0.16, i % 2 ? C.dark : C.yellow, {
          x: (i - 2.5) * 0.285,
          y: 1.45,
          z: 0.04,
        });
    });
    s.at(0.9, 2.05, 2.24, () => {
      s.block(1.9, 0.62, 0.12, tint);
      s.at(0, 0.31, 0.05, () => cog(s, 0.25, 8, 0.08, C.white, tint));
    });
    // the boiler house with the chimneys
    s.block(1.75, 3.0, 3.6, tone(C.concrete, 0.95), { x: -2.6, top: C.slate });
    s.block(1.85, 0.2, 3.7, tint, { x: -2.6, y: 2.55 });
    s.at(-2.6, 0, 1.8, () => {
      s.block(0.6, 1.2, 0.07, C.rust, { y: 0.02, x: -0.35 });
      s.block(0.5, 0.5, 0.07, C.dark, { x: 0.42, y: 1.35 });
      for (let i = 0; i < 3; i++) s.block(0.5, 0.06, 0.1, C.steel, { x: 0.42, y: 1.42 + i * 0.15 });
    });
    for (const [z, h] of [
      [-1.05, 3.1],
      [0.45, 2.4],
    ] as const)
      s.at(-2.6, 3.0, z, () => {
        const r = (y: number) => 0.5 - (y / h) * 0.14;
        const y = [0, h * 0.5, h * 0.62, h * 0.74, h * 0.86, h];
        s.lathe(
          y.map((v) => [r(v), v]),
          [c, C.white, C.red, C.white, C.red],
          { sides: 10, cap: C.ink },
        );
        s.at(0, h - 0.04, 0, () => s.torus(0.37, 0.06, C.coal, { sides: 10, tube: 4, y: 0 }));
        s.cyl(0.62, 0.22, tone(c, 0.8), { sides: 10 });
      });
    // a pipe from the boiler house to the hall, tanks at the back
    s.pipe(
      [
        [-2.0, 2.0, 1.95],
        [-2.0, 2.0, 2.3],
        [-1.75, 1.9, 2.3],
        [-1.75, 0.0, 2.3],
      ],
      0.13,
      C.steel,
      { sides: 7 },
    );
  },
  parts: [
    {
      at: [-2.6, 6.35, -1.05],
      motion: [...DRIFT],
      build: (s) =>
        puffs(
          s,
          [
            [0, 0, 0, 0.36],
            [0.35, 0.5, -0.05, 0.48],
            [0.85, 0.95, -0.1, 0.4],
          ],
          C.silver,
        ),
    },
    {
      at: [-2.6, 5.65, 0.45],
      motion: [
        { kind: 'bob', height: 0.1, period: 3.3, phase: 0.4 },
        { kind: 'pulse', amount: 0.12, period: 2.5 },
      ],
      build: (s) =>
        puffs(
          s,
          [
            [0, 0, 0, 0.32],
            [0.38, 0.42, 0.08, 0.38],
          ],
          C.white,
        ),
    },
  ],
});

/** a cog facing +z, its middle at the origin: a toothed rim, spokes or a disc with a hub */
function cog(s: Sculpt, r: number, teeth: number, d: number, c: Color, hole: Color, spokes = 0) {
  const q = r * 0.8;
  const step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++)
    s.roll(i * step, () => {
      const w = q * Math.sin(step / 2) * 2;
      s.extrude(
        [
          [-w * 0.36, q * 0.94],
          [w * 0.36, q * 0.94],
          [w * 0.24, r],
          [-w * 0.24, r],
        ],
        d * 0.88,
        tone(c, 1.06),
        { side: tone(c, 0.82), back: tone(c, 1.0) },
      );
    });
  const n = teeth * 2;
  const p = (i: number, k: number, z: number): V3 => [
    Math.cos((i / n) * Math.PI * 2) * k,
    Math.sin((i / n) * Math.PI * 2) * k,
    z,
  ];
  const inner = spokes ? q * 0.7 : 0;
  for (let i = 0; i < n; i++) {
    const h = d / 2;
    s.poly([p(i, q, h), p(i, q, -h), p(i + 1, q, -h), p(i + 1, q, h)], tone(c, 0.7));
    for (const side of [1, -1]) {
      const ring = [
        p(i, inner, h * side),
        p(i, q, h * side),
        p(i + 1, q, h * side),
        p(i + 1, inner, h * side),
      ];
      if (!inner) ring.splice(3, 1);
      s.poly(side > 0 ? ring : ring.reverse(), tone(c, side > 0 ? 1 : 0.94));
    }
    if (inner)
      s.poly(
        [p(i + 1, inner, h), p(i + 1, inner, -h), p(i, inner, -h), p(i, inner, h)],
        tone(c, 0.6),
      );
  }
  for (let i = 0; i < spokes; i++)
    s.roll((i / spokes) * Math.PI * 2, () =>
      s.block(r * 0.2, inner + 0.02, d * 0.7, tone(c, 0.88), {}),
    );
  s.at(0, 0, -d * 0.75, () =>
    s.cyl(r * 0.28, d * 1.5, hole, { axis: 'z', sides: 8, base: tone(hole, 1.4) }),
  );
}

export const gearWheel = model('gear-wheel', {
  tags: ['gear', 'cog', 'machine', 'industry', 'clockwork', 'steampunk'],
  solid: { w: 1.8, d: 0.6, h: 2.2 },
  tint: C.gold,
  variants: 3,
  build(s, { variant }) {
    // on a stand · with a small one that meshes · alone, for walls and machines (its axle at y = 1.2)
    if (variant === 2) return;
    s.block(1.7, 0.16, 0.8, C.coal, { top: C.slate });
    s.mirror(() => {
      for (const z of [-0.26, 0.26]) s.beam([0.6, 0.1, z], [0.05, 1.2, z], 0.13, C.slate);
    });
    s.at(0, 1.2, -0.36, () => s.cyl(0.13, 0.72, C.steel, { axis: 'z', sides: 8 }));
    if (variant === 1) {
      s.block(0.5, 0.16, 0.8, C.coal, { x: 1.22, top: C.slate });
      for (const z of [-0.26, 0.26]) s.block(0.14, 0.6, 0.12, C.slate, { x: 1.27, y: 0.1, z });
      s.at(1.27, 0.68, -0.36, () => s.cyl(0.1, 0.72, C.steel, { axis: 'z', sides: 8 }));
    }
  },
  parts: [
    {
      at: [0, 1.2, 0],
      motion: { kind: 'spin', axis: 'z', speed: 0.8 },
      build: (s, { tint }) => cog(s, 1.0, 12, 0.26, tint, C.coal, 5),
    },
    {
      at: [1.27, 0.68, 0],
      motion: { kind: 'spin', axis: 'z', speed: -1.6 },
      build(s, { variant }) {
        if (variant === 1) s.roll(0.3, () => cog(s, 0.5, 6, 0.24, C.steel, C.coal));
      },
    },
  ],
});

/** once round in this many seconds (oil-pump: crank and beam together) */
const PUMP = 3.6;
export const oilPump = model('oil-pump', {
  tags: ['oil', 'pump', 'desert', 'industry', 'machine', 'team'],
  solid: { w: 4, d: 1.4, h: 2.6 },
  tint: C.red,
  build(s, { tint }) {
    // the horse head is at −x, the motor at +x
    s.block(4.4, 0.18, 1.3, C.concrete, { x: 0.2, top: tone(C.concrete, 1.1) });
    s.block(3.6, 0.14, 0.7, C.coal, { x: 0.45, y: 0.17 });
    for (const z of [-0.36, 0.36]) {
      s.beam([-0.6, 0.28, z * 1.3], [0, 2.5, z * 0.5], 0.15, tint);
      s.beam([0.6, 0.28, z * 1.3], [0, 2.5, z * 0.5], 0.15, tone(tint, 0.86));
    }
    s.block(0.9, 0.11, 0.8, tone(tint, 0.8), { y: 1.1 });
    s.at(0, 2.52, -0.3, () => s.cyl(0.15, 0.6, C.coal, { axis: 'z', sides: 8 }));
    // gear box and motor
    s.block(0.66, 0.85, 0.5, tone(tint, 0.9), { x: 1.45, y: 0.3, bevel: 0.08, top: tint });
    s.at(2.05, 0.3, 0, () => {
      s.block(0.5, 0.42, 0.5, C.yellow, { bevel: 0.08 });
      s.at(0, 0.24, 0.24, () => s.cyl(0.17, 0.08, C.dark, { axis: 'z', sides: 8 }));
    });
    // the well head
    s.at(-1.72, 0.16, 0, () => {
      s.cyl(0.22, 0.4, C.slate, { sides: 8 });
      s.at(0, 0.4, 0, () => s.cyl(0.13, 0.3, C.steel, { sides: 8 }));
      s.at(-0.45, 0.24, 0, () => s.cyl(0.09, 0.9, C.gold, { axis: 'x', sides: 6 }));
    });
    // a fence of warning colours
    s.block(0.09, 0.6, 0.09, C.yellow, { x: 2.38, y: 0.1, z: 0.6 });
  },
  parts: [
    {
      at: [0, 2.52, 0],
      motion: { kind: 'sway', axis: 'z', angle: 0.2, period: PUMP },
      build(s, { tint }) {
        s.extrude(
          [
            [-1.5, -0.1],
            [1.55, -0.12],
            [1.55, 0.1],
            [0.2, 0.2],
            [-1.5, 0.12],
          ],
          0.24,
          tint,
          { side: tone(tint, 1.1) },
        );
        // the head, a slice of a wheel, and the rod that hangs from it
        s.extrude(
          [
            [-1.45, 0.42],
            [-1.76, 0.28],
            [-1.88, 0],
            [-1.84, -0.35],
            [-1.68, -0.66],
            [-1.42, -0.5],
          ],
          0.34,
          C.yellow,
          { side: C.gold },
        );
        s.block(0.07, 1.4, 0.07, C.coal, { x: -1.84, y: -1.72 });
        s.at(1.5, -0.02, -0.18, () => s.cyl(0.13, 0.36, C.coal, { axis: 'z', sides: 6 }));
      },
    },
    {
      at: [1.45, 0.92, 0],
      motion: { kind: 'spin', axis: 'z', speed: (Math.PI * 2) / PUMP },
      build(s) {
        for (const z of [-0.36, 0.36])
          s.at(0, 0, z, () =>
            s.extrude(
              [
                [-0.12, -0.1],
                [0.2, -0.1],
                [0.42, -0.4],
                [0.7, -0.3],
                [0.78, 0],
                [0.7, 0.3],
                [0.42, 0.4],
                [0.2, 0.1],
                [-0.12, 0.1],
              ],
              0.14,
              C.slate,
              { side: C.coal },
            ),
          );
        s.at(0, 0, -0.46, () => s.cyl(0.1, 0.92, C.steel, { axis: 'z', sides: 8 }));
      },
    },
    {
      // the rods between crank and beam go up and down
      at: [1.5, 1.7, 0],
      motion: { kind: 'bob', height: 0.28, period: PUMP },
      build(s) {
        for (const z of [-0.24, 0.24]) s.block(0.09, 1.3, 0.07, C.steel, { y: -0.55, z });
      },
    },
  ],
});

export const towerCrane = model('tower-crane', {
  tags: ['crane', 'construction', 'industry', 'harbour', 'landmark', 'big', 'team'],
  solid: { w: 1.8, d: 1.8, h: 6 },
  tint: C.yellow,
  build(s, { tint }) {
    s.block(2.4, 0.3, 2.4, C.concrete, { top: tone(C.concrete, 1.1) });
    for (const x of [-0.85, 0.85])
      for (const z of [-0.85, 0.85]) s.block(0.5, 0.3, 0.5, C.slate, { x, z, y: 0.3 });
    s.at(0, 0.3, 0, () => lattice(s, 0.95, 0.95, 5.3, 6, 0.15, tint));
    s.at(0, 5.6, 0, () => s.cyl(0.68, 0.18, C.coal, { sides: 10 }));
  },
  parts: [
    {
      at: [0, 5.78, 0],
      motion: { kind: 'sway', axis: 'y', angle: 0.6, period: 16 },
      build(s, { tint }) {
        const c = tint;
        // the cabin, the top, the jib along +x and the short arm with its weights
        s.block(0.7, 0.8, 0.8, C.white, { x: 0.1, z: 0.62, y: -0.1, top: C.steel });
        s.glow(() => s.block(0.04, 0.44, 0.6, C.glass, { x: 0.46, z: 0.62, y: 0.16 }));
        s.block(0.5, 0.44, 0.04, C.glass, { x: 0.1, z: 1.03, y: 0.16 });
        lattice(s, 0.8, 0.2, 1.75, 2, 0.13, c);
        const chord = (y: number, z: number, a: number, b: number, t: number) =>
          s.beam([a, y, z], [b, y, z], t, c);
        for (const z of [-0.3, 0.3]) {
          chord(0.35, z, -2.1, 4.9, 0.13);
        }
        s.beam([0.3, 0.95, 0], [4.7, 0.72, 0], 0.13, tone(c, 1.1));
        for (let i = 0; i < 9; i++) {
          const x = 0.4 + i * 0.5;
          const up = (v: number) => 0.95 - ((v - 0.3) / 4.4) * 0.23;
          for (const z of [-0.3, 0.3])
            s.beam(
              [x, 0.36, z],
              [x + (i % 2 ? 0 : 0.5), up(x + (i % 2 ? 0 : 0.5)), 0],
              0.08,
              tone(c, 0.82),
            );
          s.block(0.08, 0.08, 0.5, tone(c, 0.82), { x, y: 0.31 });
        }
        s.beam([0, 1.75, 0], [3.4, 0.82, 0], 0.06, C.coal);
        s.beam([0, 1.75, 0], [-1.95, 0.42, 0], 0.06, C.coal);
        for (const x of [-1.95, -1.5])
          s.block(0.36, 0.85, 0.8, C.concrete, { x, y: -0.25, top: tone(C.concrete, 1.15) });
        s.glow(() => s.at(0, 1.85, 0, () => s.ball(0.11, C.red, { sides: 6, rings: 4 })));
        // the trolley
        s.block(0.5, 0.16, 0.7, C.coal, { x: 3.5, y: 0.14 });
        s.beam([3.5, 0.2, 0], [3.5, -1.6, 0], 0.05, C.coal);
        s.at(3.5, -1.85, 0, () => {
          s.block(0.2, 0.3, 0.2, C.red);
          // girders on the hook
          s.beam([0, 0, 0], [-0.8, -0.5, 0], 0.045, C.coal);
          s.beam([0, 0, 0], [0.8, -0.5, 0], 0.045, C.coal);
          for (const z of [-0.13, 0.13])
            s.block(2.1, 0.22, 0.2, z > 0 ? C.rust : tone(C.rust, 1.2), { y: -0.72, z });
        });
      },
    },
  ],
});

export const conveyor = model('conveyor', {
  tags: ['conveyor', 'belt', 'factory', 'industry', 'modular', 'machine'],
  solid: { w: 3, d: 1, h: 0.9 },
  tint: C.yellow,
  variants: 3,
  build(s, { variant, tint }) {
    // 3 m along x: level · uphill (+1 m to the right) · level with parcels on it
    const up = variant === 1 ? 1 : 0;
    const a = Math.atan2(up, 3);
    const L = Math.hypot(3, up);
    s.put({ y: 0.75 + up / 2, roll: a }, () => {
      s.block(L, 0.1, 0.72, C.dark, { y: -0.02, top: C.coal });
      s.block(L - 0.1, 0.08, 0.7, C.dark, { y: -0.28 });
      if (up)
        for (const x of [-L / 2, L / 2])
          s.at(x, -0.04, -0.35, () => s.cyl(0.1, 0.7, C.slate, { axis: 'z', sides: 8 }));
      // cleats on the belt show which way it runs
      for (let i = 0; i < 6; i++)
        s.at((i - 2.5) * (L / 6), 0.09, 0, () =>
          s.extrude(
            [
              [-0.1, 0],
              [0.1, 0],
              [0.1, 0.012],
              [-0.1, 0.012],
            ],
            0.5,
            C.slate,
          ),
        );
      for (const z of [-0.42, 0.42]) {
        s.block(L, 0.28, 0.1, tint, { y: -0.18, z, top: tone(tint, 1.15) });
        for (let i = 0; i < 6; i++)
          s.block(0.14, 0.14, 0.13, C.dark, { x: (i - 2.5) * (L / 6), y: -0.11, z });
      }
    });
    for (const x of [-1.15, 1.15])
      for (const z of [-0.36, 0.36]) {
        s.block(0.13, 0.52 + up / 2 + (x * up) / 3, 0.13, C.slate, { x, z });
        s.block(0.26, 0.06, 0.24, C.coal, { x, z });
      }
    if (up) for (const z of [-0.36, 0.36]) s.beam([-1.1, 0.15, z], [1.1, 0.85, z], 0.08, C.slate);
    if (variant === 2) {
      for (const [x, c, w, h] of [
        [-0.95, C.woodLight, 0.52, 0.42],
        [0.05, C.pink, 0.44, 0.5],
        [0.95, C.woodLight, 0.46, 0.34],
      ] as const)
        s.put({ x, y: 0.84, turn: x * 0.2 }, () => {
          s.block(w, h, 0.46, c, { top: tone(c, 1.12) });
          s.block(0.1, h + 0.012, 0.472, c === C.pink ? C.white : C.straw);
        });
    }
  },
  // the drums at the ends turn
  parts: ([-1, 1] as const).map((side) => ({
    at: [side * 1.5, 0.71, 0] as V3,
    motion: { kind: 'spin', axis: 'z', speed: -3 } as const,
    build(s: Sculpt, { variant }: { variant: number }) {
      if (variant === 1) return;
      s.at(0, 0, -0.35, () => s.cyl(0.1, 0.7, C.slate, { axis: 'z', sides: 8 }));
      for (const z of [-0.36, 0.36]) s.block(0.16, 0.05, 0.03, C.steel, { y: -0.025, z });
    },
  })),
});

export const silo = model('silo', {
  tags: ['silo', 'tank', 'grain', 'industry', 'farm', 'landmark', 'team'],
  solid: { w: 3, d: 1.8, h: 4.6 },
  tint: C.red,
  variants: 2,
  build(s, { variant, tint }) {
    // two silos with a catwalk · one on legs with a funnel to fill lorries
    const body = (r: number, h: number, band: Color) => {
      s.lathe(
        [
          [r, 0],
          [r, h * 0.33],
          [r + 0.03, h * 0.34],
          [r + 0.03, h * 0.36],
          [r, h * 0.37],
          [r, h * 0.7],
          [r, h * 0.84],
          [r, h],
        ],
        [C.silver, C.steel, C.steel, C.steel, C.silver, band, C.silver],
        { sides: 12 },
      );
      s.at(0, h - 0.01, 0, () =>
        s.lathe(
          [
            [r + 0.08, 0],
            [r * 0.6, 0.35],
            [0.12, 0.55],
          ],
          C.steel,
          { sides: 12, cap: C.coal },
        ),
      );
    };
    if (variant === 0) {
      s.block(3.6, 0.16, 2.1, C.concrete, { top: tone(C.concrete, 1.1) });
      s.at(-0.85, 0.16, 0, () => body(0.82, 4.1, tint));
      s.at(0.9, 0.16, 0, () => body(0.76, 3.2, tint));
      s.block(1.3, 0.09, 0.5, C.yellow, { x: 0.35, y: 3.86 });
      s.block(0.08, 0.5, 0.08, C.yellow, { x: 0.94, y: 3.9, z: 0.2 });
      s.pipe(
        [
          [-0.85, 4.75, 0],
          [-0.85, 5.0, 0],
          [1.75, 3.9, 0],
          [1.75, 0.2, 0],
        ],
        0.09,
        C.gold,
        { sides: 6 },
      );
      // a ladder
      s.at(-0.85, 0.16, 0.86, () => {
        for (const x of [-0.17, 0.17]) s.block(0.06, 4.1, 0.06, C.coal, { x });
        for (let i = 0; i < 10; i++) s.block(0.3, 0.06, 0.05, C.coal, { y: 0.25 + i * 0.4 });
      });
      s.at(0.9, 0.16, 0.74, () => s.block(0.5, 0.85, 0.08, C.coal));
      return;
    }
    s.ring(
      4,
      1.0,
      () => {
        s.block(0.17, 2.0, 0.17, C.slate);
        s.block(0.4, 0.1, 0.4, C.concrete);
      },
      Math.PI / 4,
    );
    s.at(0, 1.95, 0, () => s.torus(1.0, 0.09, C.slate, { sides: 12, tube: 4, y: 0 }));
    s.at(0, 1.15, 0, () =>
      s.lathe(
        [
          [0.2, 0],
          [0.22, 0.2],
          [1.0, 0.85],
        ],
        C.steel,
        { sides: 12, base: C.ink },
      ),
    );
    s.at(0, 2.0, 0, () => body(1.0, 2.4, tint));
    s.block(3.0, 0.06, 1.8, C.concrete);
    s.at(0, 1.95, 1.02, () => {
      for (const x of [-0.17, 0.17]) s.block(0.06, 2.4, 0.06, C.coal, { x });
      for (let i = 0; i < 6; i++) s.block(0.3, 0.06, 0.05, C.coal, { y: 0.2 + i * 0.4 });
    });
  },
});

export const waterTank = model('water-tank', {
  tags: ['water', 'tank', 'tower', 'industry', 'gas', 'fuel', 'landmark', 'team'],
  solid: { w: 2, d: 2, h: 5 },
  tint: C.blue,
  variants: 3,
  build(s, { variant, tint }) {
    // a water tower · a gas ball · a lying fuel tank
    if (variant === 0) {
      lattice(s, 2.0, 1.5, 2.6, 2, 0.15, C.slate);
      s.cyl(0.13, 2.7, C.steel, { sides: 8 });
      s.at(0, 2.6, 0, () => {
        s.cyl(1.3, 0.12, C.coal, { sides: 12 });
        s.at(0, 0.12, 0, () =>
          s.lathe(
            [
              [1.12, 0],
              [1.15, 0.5],
              [1.15, 1.05],
              [1.12, 1.55],
            ],
            [C.silver, tint, C.silver],
            { sides: 12 },
          ),
        );
        s.at(0, 1.66, 0, () => s.cyl(1.32, 0.7, tone(tint, 0.85), { top: 0.1, sides: 12 }));
        s.at(0, 2.34, 0, () => s.ball(0.13, C.yellow, { sides: 6, rings: 4 }));
        s.ring(12, 1.25, () => s.block(0.05, 0.42, 0.05, C.coal, { y: 0.1 }));
        s.torus(1.25, 0.035, C.yellow, { sides: 12, tube: 4, y: 0.52 });
        // a drop on the front
        s.at(0, 0.66, 1.125, () =>
          s.pixels(['..#..', '.###.', '#####', '#####', '.###.'], 0.085, { '#': C.white }),
        );
      });
      return;
    }
    if (variant === 1) {
      s.ring(
        6,
        1.15,
        () => {
          s.beam([0, 0, 0.1], [0, 1.7, -0.05], 0.16, C.white);
        },
        0,
      );
      s.at(0, 1.75, 0, () => {
        s.ball(1.25, C.bone, { sides: 14, rings: 9 });
        s.at(0, -0.1, 0, () => s.cyl(1.275, 0.22, tint, { sides: 14 }));
        s.at(0, 1.2, 0, () => {
          s.cyl(0.3, 0.16, C.slate, { sides: 8 });
          s.at(0, 0.16, 0, () => s.cyl(0.06, 0.35, C.red, { sides: 6 }));
        });
      });
      s.pipe(
        [
          [0, 0.6, 0],
          [0, 0.35, 0],
          [1.6, 0.35, 0],
          [1.6, 0.0, 0],
        ],
        0.1,
        C.yellow,
        { sides: 6 },
      );
      return;
    }
    for (const x of [-0.85, 0.85])
      s.at(x, 0, 0, () => {
        s.block(0.34, 0.75, 1.3, C.concrete, { top: C.stone });
        s.block(0.5, 0.12, 1.6, tone(C.concrete, 0.85));
      });
    s.put({ x: -1.6, y: 1.15, turn: Math.PI / 2 }, () =>
      spindle(
        s,
        [
          [0.45, 0],
          [0.8, 0.22],
          [0.84, 0.3],
          [0.84, 1.2],
          [0.84, 2.0],
          [0.84, 2.9],
          [0.8, 2.98],
          [0.45, 3.2],
        ],
        (_, k) => (k === 3 ? tint : k === 0 || k === 6 ? C.steel : C.white),
        { sides: 12 },
      ),
    );
    s.at(0.5, 1.95, 0, () => s.cyl(0.24, 0.2, C.slate, { sides: 8 }));
    s.pipe(
      [
        [-1.3, 0.7, 0.4],
        [-1.3, 0.5, 0.95],
        [-1.3, 0.05, 0.95],
      ],
      0.08,
      C.red,
      { sides: 6 },
    );
    s.put({ x: -0.3, z: 0.92 }, () => {
      for (const x of [-0.17, 0.17]) s.block(0.06, 1.95, 0.06, C.coal, { x });
      for (let i = 0; i < 5; i++) s.block(0.3, 0.06, 0.05, C.coal, { y: 0.2 + i * 0.38 });
    });
  },
});
export const powerPylon = model('power-pylon', {
  tags: ['power', 'electricity', 'pylon', 'mast', 'industry', 'landmark'],
  solid: { w: 1.8, d: 1.8, h: 7.5 },
  build(s) {
    const c = C.steel;
    lattice(s, 2.2, 0.7, 4.6, 3, 0.16, c);
    s.at(0, 4.6, 0, () => lattice(s, 0.7, 0.34, 2.6, 3, 0.13, c, { cross: true }));
    for (const x of [-1, 1])
      for (const z of [-1, 1]) s.block(0.42, 0.18, 0.42, C.concrete, { x, z });
    // two arms along x with their insulators; wires hang between pylons 8 m apart
    for (const [y, r] of [
      [4.75, 2.1],
      [6.1, 1.55],
    ] as const) {
      s.mirror(() => {
        for (const z of [-0.2, 0.2]) s.beam([0.25, y, z], [r, y + 0.12, z * 0.2], 0.12, c);
        s.beam([0.2, y + 0.6, 0], [r, y + 0.2, 0], 0.11, tone(c, 0.9));
        for (const x of [r - 0.08, r * 0.55])
          s.at(x, y - 0.52, 0, () => {
            s.cyl(0.035, 0.6, C.coal, { sides: 5 });
            for (let k = 0; k < 3; k++)
              s.at(0, 0.06 + k * 0.15, 0, () =>
                s.cyl(0.13, 0.09, k % 2 ? C.teal : C.cyan, { top: 0.07, sides: 7 }),
              );
          });
      });
    }
    s.glow(() => s.at(0, 7.3, 0, () => s.ball(0.13, C.red, { sides: 6, rings: 4 })));
    // the warning plate
    s.at(0, 1.55, 0.9, () => {
      s.block(0.6, 0.5, 0.05, C.yellow);
      s.pixels(['..##', '.##.', '####', '..#.', '.#..'], 0.075, { '#': C.ink }, { z: 0.035 });
    });
  },
});

export const windTurbine = model('wind-turbine', {
  tags: ['wind', 'turbine', 'energy', 'turning', 'landmark', 'big'],
  solid: { r: 0.6, h: 7 },
  tint: C.red,
  build(s) {
    s.cyl(0.95, 0.2, C.concrete, { top: 0.85, sides: 10, cap: tone(C.concrete, 1.1) });
    s.lathe(
      [
        [0.48, 0.2],
        [0.38, 2.5],
        [0.24, 6.9],
      ],
      C.white,
      { sides: 10 },
    );
    s.at(0, 0.2, 0, () => s.block(0.4, 0.85, 0.12, C.slate, { z: 0.43 }));
    // the nacelle
    s.at(0, 7.0, 0, () => {
      loft(
        s,
        [rect(0.5, 1.5, -0.24, -0.2), rect(0.66, 1.7, 0.0, -0.22), rect(0.6, 1.62, 0.34, -0.22)],
        [tone(C.white, 0.85), C.white],
        C.white,
      );
      s.block(0.06, 0.4, 0.3, C.steel, { y: 0.32, z: -0.8 });
      s.glow(() => s.at(0, 0.42, -0.2, () => s.ball(0.09, C.red, { sides: 6, rings: 4 })));
    });
  },
  parts: [
    {
      at: [0, 7.05, 0.72],
      motion: { kind: 'spin', axis: 'z', speed: -1.1 },
      build(s, { tint }) {
        s.at(0, 0, -0.1, () => {
          s.cyl(0.24, 0.24, C.steel, { axis: 'z', sides: 8 });
          s.at(0, 0, 0.24, () => s.cyl(0.24, 0.26, C.white, { axis: 'z', sides: 8, top: 0.08 }));
        });
        for (let i = 0; i < 3; i++)
          s.roll((i / 3) * Math.PI * 2, () => {
            s.extrude(
              [
                [-0.1, 0.15],
                [0.1, 0.15],
                [0.3, 0.75],
                [0.16, 2.35],
                [-0.03, 2.35],
                [-0.12, 0.7],
              ],
              0.09,
              C.white,
            );
            s.extrude(
              [
                [-0.03, 2.35],
                [0.16, 2.35],
                [0.12, 2.75],
                [0.0, 2.95],
              ],
              0.09,
              tint,
            );
          });
      },
    },
  ],
});

export const windmill = model('windmill', {
  tags: ['windmill', 'building', 'farm', 'turning', 'wood', 'landmark', 'team'],
  solid: { r: 1.5, h: 5 },
  tint: C.red,
  build(s, { tint }) {
    // eight-sided: a stone foot, white walls, a cap in the tint
    s.lathe(
      [
        [1.75, 0],
        [1.62, 0.9],
        [1.72, 0.92],
        [1.72, 1.04],
      ],
      [C.stone, C.woodDark, C.wood],
      { sides: 8, cap: C.woodLight },
    );
    s.lathe(
      [
        [1.42, 1.04],
        [1.2, 2.4],
        [1.02, 3.7],
      ],
      [C.bone, tone(C.white, 0.98)],
      { sides: 8 },
    );
    s.lathe(
      [
        [1.24, 3.68],
        [1.24, 3.84],
        [0.85, 4.55],
        [0, 5.0],
      ],
      [C.woodDark, tint, tone(tint, 1.1)],
      { sides: 8, base: C.woodDark },
    );
    // a railing round the gallery, door, lit windows
    s.ring(8, 1.52, () => s.block(0.09, 0.5, 0.09, C.wood, { y: 1.02 }), Math.PI / 8);
    s.ring(8, 1.41, () => s.block(1.2, 0.08, 0.07, C.woodLight, { y: 1.46 }));
    s.put({ z: 1.58, tilt: -0.135 }, () => {
      s.block(0.86, 0.86, 0.08, C.woodDark, { z: -0.03 });
      s.block(0.62, 0.8, 0.1, C.wood, {});
      s.block(0.08, 0.08, 0.05, C.gold, { x: 0.2, y: 0.4, z: 0.06 });
    });
    for (const t of [0, Math.PI / 2, -Math.PI / 2])
      s.turn(t, () =>
        s.put({ y: 1.85, z: 1.21, tilt: -0.15 }, () => {
          s.block(0.56, 0.72, 0.09, C.woodDark, { y: -0.08 });
          s.glow(() => s.panel(0.38, 0.5, 0xffd070, { y: 0.02, z: 0.052 }));
          s.block(0.05, 0.5, 0.03, C.woodDark, { y: 0.02, z: 0.06 });
        }),
      );
    // sacks of flour by the door
    for (const [x, z] of [
      [1.0, 1.75],
      [1.4, 1.5],
    ])
      s.at(x, 0, z, () => {
        s.lathe(
          [
            [0.2, 0],
            [0.25, 0.2],
            [0.1, 0.46],
            [0.15, 0.54],
          ],
          C.sand,
          { sides: 7 },
        );
      });
    s.at(0, 3.55, 0.8, () => s.cyl(0.13, 0.7, C.woodDark, { axis: 'z', sides: 8 }));
  },
  parts: [
    {
      at: [0, 3.55, 1.52],
      motion: { kind: 'spin', axis: 'z', speed: -0.7 },
      build(s, { tint }) {
        s.at(0, 0, -0.12, () =>
          s.cyl(0.22, 0.26, C.woodDark, { axis: 'z', sides: 8, cap: C.gold }),
        );
        for (let i = 0; i < 4; i++)
          s.roll((i * Math.PI) / 2 + 0.35, () => {
            s.block(0.11, 2.6, 0.1, C.woodDark, { y: 0.1 });
            // the lattice with its cloth
            for (let k = 0; k < 5; k++)
              s.block(0.66, 0.07, 0.07, C.wood, { x: 0.36, y: 0.75 + k * 0.46 });
            s.block(0.07, 1.98, 0.07, C.wood, { x: 0.68, y: 0.72 });
            s.extrude(
              [
                [0.06, 0.78],
                [0.62, 0.78],
                [0.62, 2.6],
                [0.06, 2.6],
              ],
              0.02,
              i % 2 ? C.white : tint,
            );
          });
      },
    },
  ],
});

/** the pipes' radius, and how high their middle is (m) */
const PIPE = { r: 0.27, y: 0.6 };
/** what every piece of pipe has: flanges and feet */
function pipeParts(s: Sculpt, tint: Color) {
  const { r: R, y: Y } = PIPE;
  const flange = (x: number, z = 0, turn = 0) =>
    s.put({ x, y: Y, z, turn }, () =>
      s.at(-0.06, 0, 0, () =>
        s.cyl(R + 0.09, 0.12, tone(tint, 0.8), { axis: 'x', sides: 10, base: tone(tint, 1.3) }),
      ),
    );
  const foot = (x: number) => {
    s.block(0.26, Y - R + 0.07, 0.42, C.slate, { x });
    s.block(0.44, 0.09, 0.74, C.concrete, { x });
  };
  return { flange, foot };
}

export const pipeline = model('pipeline', {
  tags: ['pipe', 'pipeline', 'oil', 'industry', 'modular', 'valve'],
  solid: { w: 2, d: 0.7, h: 1 },
  tint: C.grass,
  variants: 2,
  build(s, { variant, tint }) {
    // straight · with a valve
    const { flange, foot } = pipeParts(s, tint);
    const [R, Y] = [PIPE.r, PIPE.y];
    s.at(-1, Y, 0, () => s.cyl(R, 2, tint, { axis: 'x', sides: 10 }));
    flange(-0.92);
    flange(0.92);
    if (variant === 0) {
      flange(0);
      foot(0);
      return;
    }
    foot(-0.62);
    foot(0.62);
    s.at(0, Y, 0, () => {
      s.ball(R + 0.13, C.slate, { sides: 10, rings: 5 });
      s.cyl(0.1, 0.72, C.steel, { sides: 7 });
      s.at(0, 0.66, 0, () => {
        s.torus(0.34, 0.055, C.red, { sides: 10, tube: 4, y: 0.03 });
        for (const r of [0, 1])
          s.turn((r * Math.PI) / 2, () => s.block(0.66, 0.05 + r * 0.02, 0.08, C.red));
      });
      s.at(0, 0.05, 0.36, () => {
        s.cyl(0.13, 0.07, C.white, { axis: 'z', sides: 8 });
        s.beam([0, 0, 0.08], [0.06, 0.08, 0.08], 0.03, C.red);
      });
    });
  },
});

export const pipeBend = model('pipe-bend', {
  tags: ['pipe', 'pipeline', 'bend', 'oil', 'industry', 'modular'],
  solid: { w: 1.2, d: 1, h: 1 },
  tint: C.grass,
  variants: 2,
  build(s, { variant, tint }) {
    // joins a pipeline at x = −1: round the corner to +z · down into the ground
    const { flange, foot } = pipeParts(s, tint);
    const [R, Y] = [PIPE.r, PIPE.y];
    if (variant === 0) {
      bentPipe(
        s,
        [
          [-1, Y, 0],
          [-0.5, Y, 0],
          [-0.3, Y, 0.03],
          [-0.13, Y, 0.13],
          [-0.03, Y, 0.3],
          [0, Y, 0.5],
          [0, Y, 1],
        ],
        [0, 1, 0],
        R,
        tint,
      );
      flange(-0.92);
      flange(0, 0.92, Math.PI / 2);
      foot(-0.6);
      return;
    }
    bentPipe(
      s,
      [
        [-1, Y, 0],
        [0.12, Y, 0],
        [0.31, Y - 0.05, 0],
        [0.45, Y - 0.19, 0],
        [0.5, Y - 0.38, 0],
        [0.5, 0, 0],
      ],
      [0, 0, 1],
      R,
      tint,
    );
    flange(-0.92);
    foot(-0.55);
    s.at(0.5, 0, 0, () => {
      s.cyl(0.52, 0.12, C.concrete, { sides: 10 });
      s.at(0, 0.12, 0, () => s.cyl(R + 0.1, 0.1, tone(tint, 0.8), { sides: 10 }));
    });
  },
});

export const excavator = model('excavator', {
  tags: ['excavator', 'digger', 'construction', 'vehicle', 'industry', 'team'],
  solid: { w: 2, d: 2.6, h: 2.4 },
  tint: C.orange,
  build(s, { tint }) {
    s.mirror(() => track(s, 0.74, -1.25, 1.25, 0.62, 0.46, C.steel, 4));
    s.block(1.1, 0.34, 1.5, tone(tint, 0.7), { y: 0.3 });
    s.at(0, 0.62, 0, () => s.cyl(0.55, 0.16, C.coal, { sides: 10 }));
  },
  parts: [
    {
      at: [0, 0.78, 0],
      motion: { kind: 'sway', axis: 'y', angle: 0.5, period: 9 },
      build(s, { tint }) {
        const c = tint;
        s.block(1.76, 0.16, 2.1, C.coal, { z: -0.25 });
        // engine and counterweight, rounded at the back
        profile(
          s,
          [
            [-1.45, 0.12],
            [-0.2, 0.12],
            [-0.2, 0.92],
            [-1.1, 0.92],
            [-1.42, 0.7],
          ],
          1.7,
          c,
          { rim: tone(c, 1.06) },
        );
        s.block(1.72, 0.14, 0.7, C.dark, { y: 0.34, z: -0.62 });
        s.at(0.5, 0.9, -0.8, () => s.cyl(0.09, 0.42, C.coal, { sides: 6 }));
        // the cab at the left with big windows
        s.at(-0.46, 0.14, 0.32, () => {
          s.block(0.78, 0.5, 1.02, c);
          s.block(0.7, 0.86, 0.94, C.glass, { y: 0.48 });
          for (const x of [-0.35, 0.35])
            for (const z of [-0.47, 0.47]) s.block(0.1, 0.9, 0.1, C.coal, { x, z, y: 0.48 });
          s.block(0.86, 0.11, 1.12, c, { y: 1.36, top: tone(c, 1.15) });
          s.glow(() => s.at(0, 1.46, -0.3, () => s.cyl(0.09, 0.14, C.yellow, { sides: 6 })));
        });
        // boom, stick and bucket as one bent arm in front
        const x = 0.32;
        profile(
          s,
          [
            [0.3, 0.2],
            [0.62, 0.2],
            [1.25, 1.35],
            [2.05, 1.68],
            [2.05, 1.92],
            [1.05, 1.68],
            [0.3, 0.5],
          ],
          0.3,
          tone(c, 1.05),
          { x },
        );
        profile(
          s,
          [
            [1.86, 1.98],
            [2.1, 1.98],
            [2.72, 0.62],
            [2.56, 0.5],
            [2.34, 0.62],
          ],
          0.24,
          tone(c, 0.92),
          { x },
        );
        s.at(x - 0.2, 1.8, 2.0, () =>
          s.cyl(0.13, 0.4, C.coal, { axis: 'x', sides: 7, base: C.slate }),
        );
        s.beam([x, 0.55, 0.85], [x, 1.42, 1.3], 0.13, C.silver, 0.4);
        s.beam([x, 1.95, 1.3], [x, 2.1, 1.98], 0.11, C.silver);
        profile(
          s,
          [
            [2.72, 0.72],
            [2.4, 0.6],
            [2.02, 0.3],
            [2.0, -0.1],
            [2.3, -0.28],
            [2.52, -0.22],
            [2.36, 0.0],
            [2.5, 0.3],
            [2.76, 0.46],
          ],
          0.66,
          C.slate,
          { x, rim: C.steel },
        );
        for (const d of [-0.24, 0, 0.24])
          s.beam([x + d, -0.24, 2.4], [x + d, -0.2, 2.68], 0.1, C.silver);
      },
    },
  ],
});

export const bulldozer = model('bulldozer', {
  tags: ['bulldozer', 'construction', 'vehicle', 'industry', 'team'],
  solid: { w: 2, d: 2.6, h: 2.2 },
  tint: C.yellow,
  build(s, { tint }) {
    const c = tint;
    s.mirror(() => {
      track(s, 0.72, -1.3, 1.05, 0.74, 0.46, c, 4);
      s.block(0.5, 0.09, 2.0, tone(c, 0.85), { x: 0.7, y: 0.76, z: -0.15 });
      s.beam([0.98, 0.42, -0.3], [0.86, 0.36, 1.5], 0.17, tone(c, 0.8));
      s.beam([0.34, 0.95, 0.9], [0.4, 0.62, 1.46], 0.1, C.silver);
    });
    // engine hood, seat and roof
    profile(
      s,
      [
        [-1.2, 0.35],
        [1.12, 0.35],
        [1.16, 1.2],
        [0.1, 1.34],
        [-0.1, 1.0],
        [-1.2, 1.0],
      ],
      0.94,
      c,
      { rim: tone(c, 1.06) },
    );
    for (const y of [0.55, 0.72, 0.89]) s.block(0.66, 0.08, 0.05, C.dark, { y, z: 1.16 });
    s.at(0.22, 1.24, 0.62, () => {
      s.cyl(0.08, 0.55, C.coal, { sides: 6 });
      s.put({ y: 0.55 }, () => s.cyl(0.11, 0.08, C.slate, { sides: 6 }));
    });
    s.block(0.56, 0.2, 0.5, C.dark, { y: 1.0, z: -0.62, top: C.coal });
    s.block(0.56, 0.5, 0.14, C.dark, { y: 1.1, z: -0.9 });
    for (const x of [-0.41, 0.41])
      for (const z of [-1.08, 0.0]) s.block(0.1, 1.2, 0.1, C.coal, { x, z, y: 1.0 });
    s.block(1.14, 0.12, 1.4, c, { y: 2.18, z: -0.54, top: tone(c, 1.15) });
    s.glow(() => s.at(0, 2.3, -0.4, () => s.cyl(0.1, 0.16, C.orange, { sides: 6 })));
    lamps(s, 0.34, 1.08, 1.2, 0.08);
    // the blade: curved, with a cutting edge
    profile(
      s,
      [
        [1.62, 0.02],
        [1.76, 0.0],
        [1.62, 0.36],
        [1.6, 0.7],
        [1.78, 1.05],
        [1.66, 1.08],
        [1.46, 0.75],
        [1.46, 0.3],
      ],
      2.3,
      C.steel,
      { rim: C.silver },
    );
    s.block(2.32, 0.1, 0.1, C.yellow, { y: 0.0, z: 1.74 });
    // the ripper behind
    s.beam([0, 0.6, -1.2], [0, 0.62, -1.62], 0.22, C.slate);
    s.beam([0, 0.72, -1.6], [0, 0.05, -1.8], 0.15, C.steel);
  },
});

/** the driving wheels of the locomotive (z) */
const DRIVERS = [-0.95, -0.05, 0.85];
export const steamLocomotive = model('steam-locomotive', {
  tags: ['train', 'locomotive', 'steam', 'rail', 'vehicle', 'landmark', 'team'],
  solid: { w: 1.5, d: 4.4, h: 2.6 },
  tint: C.red,
  build(s, { tint }) {
    const c = tint;
    // frame, buffers, cowcatcher
    s.block(0.82, 0.24, 3.9, C.dark, { y: 0.5, z: -0.1 });
    s.block(1.4, 0.26, 0.16, c, { y: 0.52, z: 1.9 });
    s.block(1.4, 0.26, 0.16, c, { y: 0.52, z: -2.08 });
    s.mirror(() => {
      for (const [z, turn] of [
        [1.96, 0],
        [-2.14, Math.PI],
      ] as const)
        s.put({ x: 0.46, y: 0.65, z, turn }, () => {
          s.cyl(0.07, 0.16, C.coal, { axis: 'z', sides: 6 });
          s.at(0, 0, 0.14, () => s.cyl(0.14, 0.06, C.steel, { axis: 'z', sides: 8 }));
        });
      wheel(s, 0.5, 0.24, 1.55, 0.24, 0.12, c, { sides: 10, tyre: C.coal });
      s.block(0.26, 0.3, 0.62, C.coal, { x: 0.62, y: 0.36, z: 1.44 });
      s.at(0.62, 0.52, 1.74, () => s.cyl(0.11, 0.05, C.gold, { axis: 'z', sides: 8 }));
      // the running board and the coupling rod
      s.block(0.32, 0.08, 3.0, C.coal, { x: 0.6, y: 0.86, z: 0.4, top: C.gold });
      s.beam([0.66, 0.36, -0.95], [0.66, 0.36, 0.85], 0.09, C.silver);
      s.beam([0.7, 0.36, -0.05], [0.7, 0.5, 1.2], 0.08, C.silver);
    });
    loft(s, [rect(1.1, 0.1, 0.06, 2.4), rect(1.2, 0.5, 0.5, 2.18)], C.gold);
    // the boiler with its brass bands, the smoke box, a lamp
    s.at(0, 1.3, 0, () => {
      spindle(
        s,
        [
          [0.52, -1.0],
          [0.52, -0.42],
          [0.545, -0.41],
          [0.545, -0.31],
          [0.52, -0.3],
          [0.52, 0.5],
          [0.545, 0.51],
          [0.545, 0.61],
          [0.52, 0.62],
          [0.52, 1.1],
          [0.56, 1.11],
          [0.56, 1.72],
        ],
        (_, k) => (k === 2 || k === 6 ? C.gold : k >= 9 ? C.coal : c),
        { sides: 12 },
      );
      s.disc(0.4, C.slate, { z: 1.735, sides: 10 });
      s.disc(0.1, C.gold, { z: 1.75, sides: 8 });
      s.at(0, 0.56, 1.45, () => {
        s.block(0.26, 0.3, 0.26, C.gold);
        s.glow(() => s.disc(0.1, 0xfff0b0, { y: 0.15, z: 0.14, sides: 8 }));
      });
      // chimney, domes, whistle
      s.at(0, 0.48, 1.12, () =>
        s.lathe(
          [
            [0.2, 0],
            [0.15, 0.12],
            [0.16, 0.52],
            [0.3, 0.72],
            [0.3, 0.82],
          ],
          [C.coal, C.coal, C.dark, C.gold],
          { sides: 10, cap: C.ink },
        ),
      );
      s.at(0, 0.45, 0.2, () =>
        s.lathe(
          [
            [0.22, 0],
            [0.22, 0.2],
            [0.12, 0.36],
            [0, 0.4],
          ],
          C.gold,
          { sides: 10 },
        ),
      );
      s.at(0, 0.45, -0.62, () => {
        s.cyl(0.14, 0.26, c, { sides: 8, cap: C.gold });
        s.at(0, 0.26, 0, () => s.cyl(0.05, 0.16, C.gold, { sides: 6 }));
      });
    });
    // the cab with a round roof
    s.block(1.36, 0.95, 0.95, c, { y: 0.74, z: -1.5 });
    s.mirror(() => {
      for (const z of [-1.92, -1.08]) s.block(0.1, 0.62, 0.11, c, { x: 0.63, y: 1.69, z });
      s.block(0.03, 0.4, 0.5, C.gold, { x: 0.685, y: 0.98, z: -1.5 });
      s.block(0.03, 0.3, 0.4, tone(c, 0.8), { x: 0.695, y: 1.03, z: -1.5 });
    });
    s.block(1.3, 0.62, 0.06, c, { y: 1.69, z: -1.08 });
    s.block(1.2, 0.1, 0.8, C.dark, { y: 1.69, z: -1.5 });
    s.at(0, 2.3, -1.5, () =>
      s.extrude(
        [
          [-0.82, 0],
          [0.82, 0],
          [0.62, 0.18],
          [0.25, 0.27],
          [-0.25, 0.27],
          [-0.62, 0.18],
        ],
        1.24,
        C.coal,
        { side: C.slate },
      ),
    );
  },
  parts: [
    ...DRIVERS.map((z) => ({
      at: [0, 0.4, z] as V3,
      motion: { kind: 'spin', axis: 'x', speed: 3 } as const,
      build: (s: Sculpt, { tint }: { tint: Color }) =>
        s.mirror(() => {
          s.at(0.44, 0, 0, () => s.cyl(0.4, 0.13, C.coal, { axis: 'x', sides: 10 }));
          s.put({ x: 0.585, turn: Math.PI / 2 }, () => s.disc(0.31, tint, { sides: 10 }));
          for (const r of [0, Math.PI / 2])
            s.tilt(r, () => s.block(0.02, 0.6, 0.08, C.coal, { x: 0.595, y: -0.3 }));
          s.at(0.44, 0, 0, () => s.cyl(0.1, 0.18, C.gold, { axis: 'x', sides: 6, base: false }));
        }),
    })),
    {
      at: [0, 2.85, 1.05],
      motion: [
        { kind: 'bob', height: 0.08, period: 1.4 },
        { kind: 'pulse', amount: 0.12, period: 0.9 },
      ],
      build: (s) =>
        puffs(
          s,
          [
            [0, 0, 0, 0.24],
            [0.03, 0.34, -0.34, 0.33],
            [-0.05, 0.62, -0.85, 0.26],
          ],
          C.white,
        ),
    },
  ],
});

export const railWagon = model('rail-wagon', {
  tags: ['train', 'wagon', 'rail', 'vehicle', 'transport', 'coal', 'team'],
  solid: { w: 1.4, d: 3, h: 1.8 },
  tint: C.blue,
  variants: 4,
  build(s, { variant, tint, rnd }) {
    // coal · a closed van · a tank · flat with logs
    const c = tint;
    s.block(0.9, 0.18, 3.0, C.dark, { y: 0.46 });
    s.mirror(() => {
      for (const z of [-0.95, 0.95]) {
        wheel(s, 0.5, 0.28, z, 0.28, 0.12, C.steel, { sides: 10, tyre: C.coal });
        s.block(0.1, 0.18, 0.44, C.slate, { x: 0.63, y: 0.28, z });
      }
      for (const [z, turn] of [
        [1.46, 0],
        [-1.46, Math.PI],
      ] as const)
        s.put({ x: 0.46, y: 0.58, z, turn }, () => {
          s.cyl(0.07, 0.16, C.coal, { axis: 'z', sides: 6 });
          s.at(0, 0, 0.13, () => s.cyl(0.14, 0.06, C.steel, { axis: 'z', sides: 8 }));
        });
    });
    if (variant !== 2) s.block(1.34, 0.14, 3.02, C.woodDark, { y: 0.62, top: C.wood });
    if (variant === 0) {
      loft(s, [rect(1.2, 2.7, 0.74), rect(1.5, 3.0, 1.4)], c, C.ink);
      for (const [w, d, x, z] of [
        [1.6, 0.12, 0, 1.47],
        [1.6, 0.12, 0, -1.47],
        [0.12, 2.84, 0.74, 0],
        [0.12, 2.84, -0.74, 0],
      ] as const)
        s.block(w, 0.14, d, tone(c, 1.15), { x, y: 1.36, z });
      for (const z of [-0.75, 0, 0.75])
        s.mirror(() => s.beam([0.62, 0.74, z], [0.79, 1.4, z], 0.1, tone(c, 0.75)));
      s.at(0, 1.38, 0, () =>
        s.scaled([0.62, 0.34, 1.28], () => s.rock(1.05, C.coal, rnd, { sides: 9, rough: 0.3 })),
      );
      for (let i = 0; i < 7; i++)
        s.at((rnd() - 0.5) * 0.8, 1.52, (rnd() - 0.5) * 2, () =>
          s.rock(0.15, i % 2 ? C.dark : C.slate, rnd, { sides: 5 }),
        );
    } else if (variant === 1) {
      s.block(1.32, 1.3, 2.86, c, { y: 0.76 });
      s.mirror(() => {
        for (let i = 0; i < 7; i++)
          s.block(0.03, 1.28, 0.06, tone(c, 0.8), { x: 0.665, y: 0.77, z: (i - 3) * 0.44 });
        s.block(0.06, 1.1, 0.95, tone(c, 1.2), { x: 0.68, y: 0.8 });
        s.block(0.08, 0.1, 0.95, C.white, { x: 0.68, y: 1.3 });
        s.block(0.05, 0.08, 1.9, C.coal, { x: 0.7, y: 1.94, z: 0.3 });
      });
      s.at(0, 2.04, 0, () =>
        s.extrude(
          [
            [-0.76, 0],
            [0.76, 0],
            [0.55, 0.17],
            [0.2, 0.25],
            [-0.2, 0.25],
            [-0.55, 0.17],
          ],
          3.06,
          C.slate,
          { side: C.steel },
        ),
      );
    } else if (variant === 2) {
      for (const z of [-0.9, 0.9]) s.block(0.96, 0.3, 0.3, C.slate, { y: 0.6, z });
      s.at(0, 1.35, 0, () => {
        spindle(
          s,
          [
            [0.36, -1.45],
            [0.62, -1.3],
            [0.62, -0.35],
            [0.62, 0.35],
            [0.62, 1.3],
            [0.36, 1.45],
          ],
          (_, k) => (k === 2 ? c : k === 0 || k === 4 ? C.steel : C.white),
          { sides: 12 },
        );
        s.at(0, 0.58, 0, () => s.cyl(0.24, 0.2, C.slate, { sides: 8 }));
      });
      s.mirror(() => s.block(0.06, 0.06, 2.4, C.coal, { x: 0.62, y: 1.32 }));
    } else {
      for (const z of [-1.05, 0, 1.05])
        s.mirror(() => s.block(0.1, 0.85, 0.12, c, { x: 0.63, y: 0.74, z }));
      for (const [x, y] of [
        [-0.36, 0.98],
        [0, 0.98],
        [0.36, 0.98],
        [-0.18, 1.29],
        [0.18, 1.29],
      ])
        s.at(x, y, -1.4, () =>
          s.cyl(0.185, 2.8 - (x === 0 ? 0.1 : 0), tone(C.woodDark, 1 + y * 0.15), {
            axis: 'z',
            sides: 7,
            cap: C.woodLight,
            base: tone(C.woodLight, 1.4),
          }),
        );
      for (const z of [-0.55, 0.55])
        s.at(0, 0.76, z, () => {
          s.mirror(() => s.beam([0.6, 0, 0], [0.4, 0.72, 0], 0.05, C.yellow));
          s.block(0.84, 0.05, 0.05, C.yellow, { y: 0.7 });
        });
    }
  },
});

export const railTrack = model('rail-track', {
  tags: ['rail', 'track', 'train', 'modular', 'way'],
  variants: 4,
  build(s, { variant, rnd }) {
    // 3 m along x: straight · a quarter bend (from −x to +z, radius 3) · with a buffer stop · a level crossing
    const GAUGE = 0.5;
    const sleeper = () =>
      s.block(0.26, 0.1, 1.6, tone(C.woodDark, 0.95 + rnd() * 0.2), {
        y: 0.03,
        top: tone(C.wood, 0.9 + rnd() * 0.15),
      });
    if (variant === 1) {
      const n = 9;
      // its centre is at (−1.5, 3)
      const at = (i: number, r: number): [number, number] => {
        const a = (i / n) * (Math.PI / 2);
        return [-1.5 + Math.sin(a) * r, 3 - Math.cos(a) * r];
      };
      for (let i = 0; i < n; i++) {
        const quad = (r0: number, r1: number, y0: number, y1: number, c: Color, top: Color) => {
          const [p, q, u, v] = [at(i, r1), at(i + 1, r1), at(i + 1, r0), at(i, r0)];
          const o = (y: number): V3[] => [
            [v[0], y, v[1]],
            [u[0], y, u[1]],
            [q[0], y, q[1]],
            [p[0], y, p[1]],
          ];
          loft(s, [o(y0), o(y1)], c, top);
        };
        quad(2.05, 3.95, 0, 0.04, C.stone, tone(C.stone, 0.95));
        for (const r of [3 - GAUGE, 3 + GAUGE]) {
          quad(r - 0.045, r + 0.045, 0.12, RAIL_TOP, C.slate, C.silver);
          quad(r - 0.09, r + 0.09, 0.12, 0.14, C.rust, C.rust);
        }
        const a = ((i + 0.5) / n) * (Math.PI / 2);
        s.put({ x: -1.5 + Math.sin(a) * 3, z: 3 - Math.cos(a) * 3, turn: -a }, sleeper);
      }
      return;
    }
    loft(s, [rect(3, 2.0, 0), rect(3, 1.7, 0.05)], C.stone, tone(C.stone, 0.95));
    for (let i = 0; i < 6; i++) s.at(-1.25 + i * 0.5, 0, 0, sleeper);
    for (const z of [-GAUGE, GAUGE]) {
      s.block(3, RAIL_TOP - 0.12, 0.09, C.slate, { y: 0.12, z, top: C.silver });
      s.block(3, 0.025, 0.18, C.rust, { y: 0.12, z });
    }
    if (variant === 2) {
      for (const z of [-GAUGE, GAUGE]) {
        s.beam([0.95, 0.15, z], [0.95, 0.95, z], 0.15, C.coal);
        s.beam([1.42, 0.15, z], [0.98, 0.85, z], 0.12, C.coal);
      }
      s.block(0.16, 0.28, 1.7, C.red, { x: 0.86, y: 0.62, top: tone(C.red, 1.2) });
      for (const z of [-0.6, 0, 0.6])
        s.block(0.17, 0.285, 0.26, C.white, { x: 0.858, y: 0.618, z });
      s.glow(() => s.at(0.9, 1.0, 0, () => s.ball(0.1, C.red, { sides: 6, rings: 4 })));
    }
    if (variant === 3) {
      s.block(2.4, 0.13, 0.84, C.wood, { y: 0.05, top: C.woodLight });
      for (const z of [-0.82, 0.82])
        s.block(2.4, 0.13, 0.42, C.wood, { y: 0.05, z, top: C.woodLight });
      for (const [x, z] of [
        [1.35, 1.2],
        [-1.35, -1.2],
      ])
        s.at(x, 0, z, () => {
          s.cyl(0.07, 1.9, C.white, { sides: 6 });
          for (const r of [0.8, -0.8])
            s.put({ y: 1.6, z: Math.sign(z) * (0.09 + (r > 0 ? 0.05 : 0)), roll: r }, () => {
              s.block(0.15, 1.1, 0.05, C.white, { y: -0.55 });
              for (const y of [-0.55, 0.33]) s.block(0.17, 0.23, 0.065, C.red, { y: y - 0.005 });
            });
          s.glow(() => s.disc(0.09, C.red, { y: 1.12, z: 0.1, sides: 8 }));
          s.block(0.34, 0.3, 0.15, C.dark, { y: 0.98 });
        });
    }
  },
});

/** an I-beam along x from −l/2 to l/2, h high, standing on y = 0 */
function iBeam(s: Sculpt, l: number, h: number, c: Color) {
  const w = h * 0.7;
  s.block(l, h * 0.18, w, c, { top: tone(c, 1.12) });
  s.block(l, h * 0.18, w, c, { y: h * 0.82, top: tone(c, 1.18) });
  s.block(l - 0.02, h * 0.66, w * 0.22, tone(c, 0.72), { y: h * 0.17 });
}

export const girder = model('girder', {
  tags: ['girder', 'beam', 'steel', 'platform', 'construction', 'modular', 'industry'],
  solid: { w: 3, d: 0.4, h: 0.5 },
  tint: C.rust,
  variants: 3,
  build(s, { variant, tint }) {
    // 3 m along x: an I-beam to stand on · a truss · a pile
    if (variant === 0) {
      iBeam(s, 3, 0.5, tint);
      for (const x of [-1.3, -0.65, 0, 0.65, 1.3])
        for (const z of [0.13, -0.13])
          s.block(0.09, 0.32, 0.12, tone(tint, 0.88), { x, y: 0.09, z: z * 0.8 });
      return;
    }
    if (variant === 1) {
      for (const z of [-0.2, 0.2]) {
        for (const y of [0, 0.62]) s.block(3, 0.12, 0.12, tint, { y, z, top: tone(tint, 1.15) });
        for (let i = 0; i < 6; i++) {
          const x = -1.5 + i * 0.5;
          s.beam(
            [x + (i % 2 ? 0.46 : 0.04), 0.1, z],
            [x + (i % 2 ? 0.04 : 0.46), 0.64, z],
            0.085,
            tone(tint, 1.12),
          );
        }
      }
      for (const x of [-1.44, -0.5, 0.5, 1.44]) {
        s.block(0.1, 0.1, 0.32, tone(tint, 0.85), { x, y: 0.63 });
        s.block(0.1, 0.1, 0.32, tone(tint, 0.85), { x, y: 0.01 });
      }
      return;
    }
    for (const x of [-0.9, 0.9]) s.block(0.2, 0.14, 1.3, C.woodDark, { x, top: C.wood });
    for (const [y, z, dx, k] of [
      [0.14, -0.42, 0, 0.92],
      [0.14, 0, 0.1, 1],
      [0.14, 0.42, -0.06, 0.95],
      [0.49, -0.2, -0.1, 1.08],
      [0.49, 0.22, 0.05, 1],
      [0.84, 0.0, 0.02, 1.1],
    ] as const)
      s.at(dx, y, z, () => iBeam(s, 2.9, 0.34, tone(tint, k)));
  },
});

/** a post that carries girders and roofs: its top is at 3.04 m */
export const steelPost = model('steel-post', {
  tags: ['post', 'column', 'beam', 'steel', 'construction', 'modular', 'industry'],
  solid: { w: 0.5, d: 0.5, h: 3 },
  tint: C.rust,
  build(s, { tint }) {
    s.block(0.7, 0.1, 0.7, C.slate);
    for (const x of [-0.24, 0.24])
      for (const z of [-0.24, 0.24])
        s.at(x, 0.1, z, () => s.cyl(0.05, 0.07, C.steel, { sides: 6 }));
    s.put({ x: 0, y: 1.55, roll: Math.PI / 2 }, () =>
      s.at(0, -0.22, 0, () => iBeam(s, 2.9, 0.44, tint)),
    );
    s.block(0.8, 0.1, 0.5, tone(tint, 0.85), { y: 2.94, top: tone(tint, 1.15) });
  },
});

export const scaffolding = model('scaffolding', {
  tags: ['scaffold', 'construction', 'platform', 'ladder', 'industry', 'modular', 'team'],
  solid: { w: 2.4, d: 1, h: 4 },
  tint: C.teal,
  variants: 2,
  build(s, { variant, tint }) {
    // two storeys, 2.4 m along x; variant 1 with a sheet and a hoist
    const [W, D, H] = [1.2, 0.5, 2];
    for (const x of [-W, W])
      for (const z of [-D, D]) {
        s.block(0.09, 4.9, 0.09, C.steel, { x, z });
        s.block(0.24, 0.07, 0.24, C.slate, { x, z });
        s.block(0.13, 0.12, 0.13, C.orange, { x, z, y: H - 0.2 });
      }
    for (const y of [H, 2 * H]) {
      for (const z of [-0.33, 0, 0.33])
        s.block(2.5, 0.09, 0.3, z ? C.wood : C.woodLight, {
          y,
          z,
          top: tone(C.woodLight, z ? 1 : 0.92),
        });
      for (const x of [-W, W]) s.block(0.07, 0.08, 1.0, C.steel, { x, y: y - 0.09 });
      for (const z of [-D, D]) {
        s.block(2.4, 0.07, 0.07, C.steel, { y: y - 0.08, z });
        if (y > H || z < 0) s.block(2.4, 0.07, 0.07, C.yellow, { y: y + 0.75, z });
      }
    }
    s.beam([-W, 0.1, -D], [W, H - 0.1, -D], 0.07, C.steel);
    s.beam([W, H + 0.1, -D - 0.02], [-W, 2 * H - 0.1, -D - 0.02], 0.07, C.steel);
    // a ladder leans between the storeys
    s.put({ x: -0.55, z: 0.62, tilt: -0.12 }, () => {
      for (const x of [-0.2, 0.2]) s.block(0.07, 2.65, 0.07, C.straw, { x });
      for (let i = 0; i < 6; i++) s.block(0.34, 0.06, 0.06, C.straw, { y: 0.3 + i * 0.4 });
    });
    // a bucket, bricks
    s.at(0.75, H + 0.09, 0.1, () => {
      s.cyl(0.13, 0.26, C.blue, { top: 0.17, sides: 8, cap: C.stone });
    });
    for (const [x, y, z] of [
      [0.1, 0, 0],
      [0.36, 0, 0.05],
      [0.22, 0.13, 0.02],
    ])
      s.block(0.24, 0.12, 0.14, C.brick, { x, y: 2 * H + 0.09 + y, z, top: tone(C.brick, 1.2) });
    if (variant === 0) return;
    for (let i = 0; i < 4; i++) {
      const [a, b] = [-W + i * 0.6, -W + (i + 1) * 0.6];
      const z = (k: number) => D + 0.1 + (k % 2) * 0.09;
      s.sheet(
        [
          [a, H + 0.15 + (i % 2) * 0.12, z(i)],
          [b, H + 0.27 - (i % 2) * 0.12, z(i + 1)],
          [b, 2 * H + 0.78, D + 0.06],
          [a, 2 * H + 0.78, D + 0.06],
        ],
        tone(tint, i % 2 ? 0.88 : 1),
        tone(tint, 0.6),
      );
    }
    s.beam([W, 4.85, 0.4], [W, 4.85, 1.2], 0.11, C.steel);
    s.beam([W, 4.85, 1.1], [W, 1.5, 1.1], 0.045, C.straw);
    s.at(W, 1.1, 1.1, () => {
      s.cyl(0.2, 0.4, C.red, { top: 0.25, sides: 8, cap: C.sand });
    });
  },
});
export const PACK: ModelPack = {
  id: 'battlefield',
  title: 'Battlefield & Industry',
  about:
    'Toy tanks and planes, trenches, ruins, castles with siege engines, factories, cranes and rails – for artillery duels, sieges, tower defence and shooters.',
  models: [
    tank,
    tankBase,
    tankTop,
    tankBarrel,
    jeep,
    armyTruck,
    halfTrack,
    armyHelicopter,
    propPlane,
    bomber,
    jet,
    airship,
    landingCraft,
    submarine,
    gunboat,
    seaMine,
    fieldGun,
    mortar,
    radar,
    airBomb,
    missile,
    projectile,
    ammoShells,
    supplyCrate,
    airDrop,
    landMine,
    bunker,
    hangar,
    commandTent,
    watchtower,
    camoNet,
    sandbags,
    tankTrap,
    barbedWire,
    flagPole,
    fieldKitchen,
    ruinedHouse,
    ruinedTower,
    bridge,
    castleWall,
    castleTower,
    castleGate,
    castleKeep,
    siegeTower,
    catapult,
    ballista,
    oldCannon,
    factory,
    gearWheel,
    oilPump,
    towerCrane,
    conveyor,
    silo,
    waterTank,
    powerPylon,
    windTurbine,
    windmill,
    pipeline,
    pipeBend,
    excavator,
    bulldozer,
    steamLocomotive,
    railWagon,
    railTrack,
    girder,
    steelPost,
    scaffolding,
  ],
  scenes: [
    {
      id: 'outpost',
      title: 'Vorposten',
      size: 11,
      ground: 0x9aa85a,
      sky: 0xa8d4e8,
      view: { yaw: 0.55, pitch: 0.44, dist: 25 },
      items: [
        // the village that was here
        { model: ruinedHouse, x: -6.6, z: -6.6, turn: 0.1 },
        { model: ruinedHouse, x: -1.4, z: -8, variant: 1, seed: 3, turn: -0.06 },
        { model: ruinedHouse, x: -8.4, z: -1.2, variant: 2, seed: 5, turn: 1.4 },
        { model: ruinedTower, x: 8, z: -7.6, turn: 0.5 },
        // the camp
        { model: watchtower, x: 3.8, z: -6.4, turn: 0.5 },
        { model: commandTent, x: 0.6, z: -3.4, turn: 0.35 },
        { model: commandTent, x: 7.6, z: -2.6, turn: -0.5, variant: 1, tint: KHAKI },
        { model: camoNet, x: 5.6, z: 2, turn: -0.2 },
        { model: jeep, x: 5.4, z: 2, turn: 0.5 },
        { model: flagPole, x: 3.4, z: -2.6, tint: C.cyan },
        { model: fieldKitchen, x: 9.4, z: 0.8, turn: -0.7 },
        { model: supplyCrate, x: 2.4, z: 0.4, turn: 0.2 },
        { model: supplyCrate, x: 2.5, y: 0.66, z: 0.4, turn: 0.45, variant: 2 },
        { model: supplyCrate, x: 1.2, z: 0.9, turn: -0.6, variant: 1 },
        { model: supplyCrate, x: 9.2, z: 3.9, turn: 0.9, variant: 3 },
        { model: radar, x: -4, z: -2.8, turn: 0.6 },
        { model: armyTruck, x: -5.4, z: 1.2, turn: 2.2, tint: KHAKI },
        // the line in front
        { model: tank, x: -1.2, z: 2.6, turn: 0.45, tint: C.cyan },
        { model: tank, x: 2.8, z: 5.6, turn: 0.1, variant: 1 },
        { model: tank, x: -5.6, z: 5.4, turn: 0.75, variant: 2 },
        { model: sandbags, x: -2.2, z: 7.4, variant: 2 },
        { model: fieldGun, x: -2.2, z: 6.9, turn: 0.1 },
        { model: ammoShells, x: -3.9, z: 8.2, turn: 0.4 },
        { model: sandbags, x: 5.2, z: 8.3, turn: 0.05 },
        { model: sandbags, x: 7.25, z: 8.2, turn: 0.05, seed: 4 },
        { model: mortar, x: 6.4, z: 7.1, turn: 0.1 },
        { model: barbedWire, x: 0.8, z: 9.6, turn: 0.05 },
        { model: barbedWire, x: 3.1, z: 9.7, turn: -0.08, seed: 3 },
        { model: tankTrap, x: -7.4, z: 9.2 },
        { model: tankTrap, x: -5.4, z: 9.8, turn: 1 },
        { model: tankTrap, x: -9.4, z: 7.2, turn: 0.4 },
        { model: landMine, x: 9.4, z: 6.4 },
        { model: airDrop, x: -8.6, y: 2.2, z: 3.8, turn: 0.4 },
        { model: armyHelicopter, x: -1.6, y: 5.4, z: -2.6, turn: 0.9 },
        { model: crate, x: 3.5, z: 1.4, variant: 2, turn: 0.3 },
        { model: barrel, x: 9.7, z: 2.4, variant: 1 },
      ],
    },
    {
      id: 'siege',
      title: 'Belagerung',
      size: 12,
      ground: 0x6fa84a,
      sky: 0xf0b890,
      view: { yaw: 0.5, pitch: 0.42, dist: 28 },
      items: [
        // the castle on its grid
        { model: castleGate, x: 0, z: 0 },
        { model: castleWall, x: -3, z: 0, variant: 1 },
        { model: castleWall, x: 3, z: 0, variant: 2 },
        { model: castleTower, x: -5.6, z: 0, variant: 1 },
        { model: castleTower, x: 5.6, z: 0, seed: 2 },
        { model: castleWall, x: -5.6, z: -2.9, turn: -Math.PI / 2 },
        { model: castleWall, x: -5.6, z: -5.9, turn: -Math.PI / 2, seed: 2 },
        { model: castleWall, x: 5.6, z: -2.9, turn: Math.PI / 2, seed: 3 },
        { model: castleWall, x: 5.6, z: -5.9, turn: Math.PI / 2, variant: 1 },
        { model: castleTower, x: -5.6, z: -8.8, seed: 3 },
        { model: castleTower, x: 5.6, z: -8.8, variant: 1, seed: 4 },
        { model: castleWall, x: -3, z: -8.8, turn: Math.PI },
        { model: castleWall, x: 0, z: -8.8, turn: Math.PI, seed: 2 },
        { model: castleWall, x: 3, z: -8.8, turn: Math.PI, seed: 3 },
        { model: castleKeep, x: -0.2, z: -5 },
        { model: windmill, x: 10, z: -9.4, turn: 0.3, scale: 0.9, tint: C.orange },
        // the besiegers
        { model: siegeTower, x: -3, z: 4.2, turn: Math.PI, tint: C.blue },
        { model: catapult, x: 3.2, z: 6.6, turn: Math.PI + 0.1, tint: C.blue },
        { model: catapult, x: 7.4, z: 5.4, turn: Math.PI + 0.35, tint: C.blue, seed: 2 },
        { model: ballista, x: 0.4, z: 5.2, turn: Math.PI, tint: C.blue },
        { model: oldCannon, x: -6.4, z: 5.4, turn: Math.PI - 0.2, tint: C.blue },
        { model: oldCannon, x: -8.6, z: 4.6, turn: Math.PI - 0.35, tint: C.blue, seed: 2 },
        { model: ammoShells, x: -7.6, z: 7.6, variant: 1, turn: 0.4 },
        { model: commandTent, x: -4.2, z: 9.2, turn: Math.PI - 0.3, tint: C.blue },
        { model: commandTent, x: 5.4, z: 10, turn: Math.PI + 0.35, tint: C.white, scale: 0.8 },
        { model: flagPole, x: 0.6, z: 9.4, tint: C.blue },
        { model: tankTrap, x: 8.6, z: 1.8, variant: 2, turn: 0.2 },
        { model: tankTrap, x: -9.2, z: 1.4, variant: 2, turn: -0.2 },
        { model: barrel, x: -1.2, z: 8.4 },
        { model: barrel, x: -0.6, z: 9.1, seed: 2 },
        { model: crate, x: 9.8, z: 8.2, turn: 0.4 },
        { model: chest, x: 2.6, z: 9.7, variant: 1, turn: 2.8 },
      ],
    },
    {
      id: 'works',
      title: 'Industriegebiet',
      size: 13,
      ground: 0x4a4458,
      sky: 0x1c1838,
      night: true,
      view: { yaw: 0.5, pitch: 0.46, dist: 29 },
      items: [
        { model: factory, x: -5, z: -5.4 },
        { model: towerCrane, x: 4, z: -2.6, turn: 0.25 },
        { model: silo, x: 9.6, z: -9.4, tint: C.pink },
        { model: silo, x: 5.8, z: -9.8, variant: 1, tint: C.teal },
        { model: waterTank, x: 1.2, z: -10, tint: C.teal },
        { model: waterTank, x: 10, z: -4.6, variant: 1, tint: C.pink },
        { model: powerPylon, x: -11, z: -10.6 },
        { model: oilPump, x: -9.6, z: 2, turn: 0.3 },
        { model: gearWheel, x: -10.8, z: -1.4, variant: 1, turn: 0.4 },
        // a train goes by: x runs along the rails
        ...[-12, -9, -6, -3, 0, 3, 6, 9].map((x, i) => ({
          model: railTrack,
          x: x + 1.5,
          z: 5.6,
          seed: i + 1,
          variant: i === 5 ? 3 : 0,
        })),
        { model: steamLocomotive, x: 4.4, y: RAIL_TOP, z: 5.6, turn: Math.PI / 2 },
        { model: railWagon, x: 0.4, y: RAIL_TOP, z: 5.6, turn: Math.PI / 2, tint: C.teal },
        {
          model: railWagon,
          x: -2.95,
          y: RAIL_TOP,
          z: 5.6,
          turn: Math.PI / 2,
          variant: 2,
          tint: C.pink,
        },
        {
          model: railWagon,
          x: -6.3,
          y: RAIL_TOP,
          z: 5.6,
          turn: Math.PI / 2,
          variant: 3,
          tint: C.yellow,
        },
        // the yard
        { model: conveyor, x: -1.4, z: 0.4, variant: 2 },
        { model: conveyor, x: -4.4, z: 0.4 },
        { model: excavator, x: 7.6, z: 1.2, turn: -0.7 },
        { model: bulldozer, x: 3.4, z: 10, turn: 1.1 },
        { model: scaffolding, x: 11.2, z: 0.6, variant: 1, turn: -0.4 },
        { model: girder, x: 4.6, z: 1.9, variant: 2, turn: 0.15 },
        ...[-10.5, -8.5, -6.5, -4.5].map((x, i) => ({
          model: pipeline,
          x,
          z: 9.8,
          variant: i === 2 ? 1 : 0,
          tint: C.teal,
        })),
        { model: pipeBend, x: -2.5, z: 9.8, variant: 1, tint: C.teal },
        { model: lantern, x: 0.8, z: 3.4 },
        { model: lantern, x: 8.8, z: 8.8 },
        { model: lantern, x: -7.4, z: 3.6 },
        { model: barrel, x: 10.9, z: 7.9, variant: 2 },
        { model: barrel, x: 11.7, z: 8.4, variant: 1, tint: C.teal },
        { model: crate, x: 6.6, z: 8.6, turn: 0.3 },
      ],
    },
    {
      id: 'sea',
      title: 'Seegebiet',
      size: 13,
      ground: 0x2f8ac8,
      sky: 0xbfe4f4,
      view: { yaw: 0.65, pitch: 0.42, dist: 28 },
      items: [
        { model: gunboat, x: -2.4, z: -0.6, turn: 1.25 },
        { model: gunboat, x: 6.6, z: -8.6, turn: 0.9, tint: C.cyan, scale: 0.9 },
        { model: submarine, x: 5.2, z: 3.6, turn: 1.9 },
        { model: landingCraft, x: -8, z: 5.4, turn: 0.5 },
        { model: landingCraft, x: -3, z: 8.2, turn: 0.6, variant: 1, tint: ARMY },
        { model: tank, x: -3.1, y: 0.25, z: 8.1, turn: 0.6, scale: 0.8, tint: C.pink },
        ...[
          [-10.4, -3.4],
          [-7.6, -7.2],
          [1.8, 6.6],
          [10.4, 0.4],
          [9.6, 8.6],
          [0.6, -8.4],
          [3.4, 10.8],
        ].map(([x, z], i) => ({ model: seaMine, x, z, turn: i })),
        { model: bridge, x: -11, y: -0.4, z: -10.6, variant: 3 },
        { model: bridge, x: -7, y: -0.4, z: -10.6, variant: 3 },
        { model: bridge, x: -3, y: -0.4, z: -10.6, variant: 3 },
        { model: airship, x: 1, y: 5, z: -5.6, turn: 1.3, tint: C.pink },
        { model: bomber, x: -7.4, y: 5.2, z: -3.2, turn: 1.1 },
        { model: propPlane, x: 7.6, y: 4, z: -1.6, turn: 1.7 },
        { model: propPlane, x: 10.6, y: 5, z: -4.4, turn: 1.7, variant: 1, tint: C.yellow },
        { model: jet, x: 3, y: 3, z: 9.4, turn: 1.2 },
        { model: airDrop, x: 9.4, y: 1.6, z: 4.8, variant: 1, tint: C.cyan },
      ],
    },
  ],
};
