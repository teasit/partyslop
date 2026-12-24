/**
 * City & Survival: a street that works intact and abandoned – vehicles, street furniture, fences and
 * barricades, houses, a graveyard and a secret lab. For zombie survival, chases, hide and seek.
 *
 * Seen slanted from above (view 'field') the tops matter most: roofs, bonnets and lids carry
 * markings and things to look at. Streets are built from `road` and `sidewalk` tiles (4 m), walls
 * and fences from 2 m pieces, houses stand wall to wall.
 */
import { model, type ModelPack, type ModelPart, type Placed } from '../model.ts';
import { C } from '../palette.ts';
import { mixColor, rgb, tone, type Color, type Sculpt, type V2 } from '../sculpt.ts';
import {
  aircon,
  bag,
  blob,
  boarded,
  bricks,
  crack,
  flame,
  flat,
  frustum,
  GLASS,
  LAMP,
  mesh,
  pane,
  plank,
  prism,
  profile,
  riser,
  SLIME,
  stripes,
  tyre,
  weeds,
  wheel,
  ZOMBIE,
} from '../parts/city-bits.ts';

// ------------------------------------------------------------------------------- vehicles

/** the side of a car (z, y): two wheel arches, a sloping bonnet */
const CAR: V2[] = [
  [-1.95, 0.3],
  [-1.64, 0.3],
  [-1.52, 0.6],
  [-1.22, 0.72],
  [-0.92, 0.6],
  [-0.8, 0.3],
  [0.82, 0.3],
  [0.94, 0.6],
  [1.24, 0.72],
  [1.54, 0.6],
  [1.66, 0.3],
  [1.97, 0.3],
  [2.02, 0.6],
  [1.92, 0.8],
  [0.95, 0.96],
  [-1.72, 1],
  [-2, 0.84],
];

const POLICE = 0x35509e;

export const car = model('car', {
  tags: ['vehicle', 'street', 'cover', 'taxi', 'police', 'wreck', 'abandoned'],
  solid: { w: 1.85, d: 4, h: 1.5 },
  tint: C.red,
  // intact, burnt out, taxi, patrol car
  variants: 4,
  build(s, { variant, tint, rnd }) {
    const wreck = variant === 1;
    const paint: Color = [
      tint,
      mixColor(mixColor(tint, C.rust, 0.6), C.coal, 0.35),
      C.yellow,
      POLICE,
    ][variant];
    const roof: Color = variant === 3 ? C.white : wreck ? tone(C.rust, 0.75) : tone(paint, 1.12);
    if (!wreck)
      for (const z of [-1.22, 1.24])
        s.mirror(() => s.at(0.79, 0.34, z, () => wheel(s, 0.34, 0.26)));
    else {
      // one wheel left, the axle on bricks, one tyre lies beside it
      s.at(0.79, 0.3, -1.22, () => wheel(s, 0.33, 0.26, C.slate));
      s.at(-0.79, 0.22, 1.24, () => wheel(s, 0.24, 0.2, C.rust));
      s.block(0.4, 0.2, 0.3, C.brick, { x: 0.7, z: 1.2 });
      s.block(0.36, 0.14, 0.3, tone(C.brick, 0.8), { x: 0.72, y: 0.2, z: 1.2 });
      s.at(-0.7, 0.05, -1.24, () => s.cyl(0.2, 0.18, C.slate, { sides: 6 }));
    }
    s.put({ roll: wreck ? 0.03 : 0 }, () => {
      profile(s, CAR, 1.72, paint);
      // the dark underside between the wheels
      s.block(1.4, 0.5, 3.2, C.ink, { y: 0.16 });
      s.block(1.78, 0.17, 0.2, wreck ? C.slate : C.silver, { y: 0.34, z: 1.98 });
      s.block(1.78, 0.17, 0.2, wreck ? C.slate : C.silver, { y: 0.38, z: -1.98 });
      s.panel(0.7, 0.14, C.dark, { y: 0.6, z: 2.05 });
      // the cabin: glass all around, posts, a roof
      s.at(0, 0.95, -0.38, () => {
        frustum(s, [1.56, 2.36], [1.26, 1.4], 0.5, wreck ? C.ink : GLASS, {
          dz: -0.12,
          front: wreck ? C.ink : tone(GLASS, 1.35),
        });
        s.mirror(() => {
          s.beam([0.77, 0, 1.16], [0.62, 0.52, 0.56], 0.1, paint);
          s.beam([0.77, 0, -1.16], [0.62, 0.52, -0.8], 0.14, paint);
          s.beam([0.79, 0, -0.1], [0.64, 0.52, -0.14], 0.1, paint);
        });
        s.block(1.36, 0.1, 1.52, roof, { y: 0.48, z: -0.12, bevel: 0.05 });
      });
      // door lines and handles
      s.mirror(() => {
        for (const z of [-0.45, 0.62])
          s.block(0.02, 0.5, 0.05, tone(paint, 0.7), { x: 0.86, y: 0.4, z });
        s.block(0.05, 0.06, 0.2, wreck ? C.coal : C.silver, { x: 0.87, y: 0.76, z: -0.22 });
        if (!wreck) s.block(0.2, 0.14, 0.12, paint, { x: 0.92, y: 0.98, z: 0.72 });
      });
      const hood = (fn: () => void) => s.put({ y: 0.965, z: 0.95, tilt: 0.163 }, fn);
      if (wreck) {
        // an open bonnet, the engine below, weeds growing out of it
        hood(() => {
          s.block(1.3, 0.05, 0.8, C.ink, { z: 0.46 });
          s.block(0.6, 0.16, 0.45, C.slate, { z: 0.45, top: C.stone });
          s.at(0.42, 0.05, 0.3, () => weeds(s, rnd, 6, 0.55));
          s.put({ tilt: -1.02, z: 0.02 }, () =>
            s.block(1.5, 0.05, 0.92, paint, { z: 0.46, top: C.coal }),
          );
        });
        s.at(-0.3, 1.52, -0.7, () => blob(s, 0.4, C.coal, rnd, { y: 0.02 }));
        s.at(0.3, 1, -1.6, () => blob(s, 0.36, C.coal, rnd, { y: 0.02 }));
        s.mirror((k) => {
          s.disc(0.13, k > 0 ? C.ink : C.stone, { sides: 6, x: 0.62, y: 0.68, z: 2.03 });
          s.panel(0.3, 0.14, tone(C.red, 0.5), { x: 0.62, y: 0.68, z: 2.03 });
        });
        s.put({ x: 0.87, y: 0.45, z: 0.1, turn: Math.PI / 2 }, () =>
          crack(s, 0.4, rnd, C.coal, 0.01),
        );
        return;
      }
      s.glow(() =>
        s.mirror(() => {
          s.disc(0.15, 0xfff2c0, { sides: 8, x: 0.63, y: 0.68, z: 2.04 });
          s.turn(Math.PI, () => s.panel(0.34, 0.15, C.red, { x: 0.62, y: 0.68, z: 2.01 }));
        }),
      );
      s.panel(0.5, 0.13, C.white, { y: 0.36, z: 2.09 });
      s.turn(Math.PI, () => s.panel(0.5, 0.13, C.white, { y: 0.4, z: 2.09 }));
      if (variant === 0) {
        // racing stripes from nose to tail
        hood(() => s.mirror(() => s.block(0.2, 0.02, 0.94, C.white, { x: 0.2, z: 0.49 })));
        s.mirror(() => {
          s.block(0.2, 0.02, 1.4, C.white, { x: 0.2, y: 1.53, z: -0.5 });
          s.block(0.2, 0.02, 0.18, C.white, { x: 0.2, y: 0.995, z: -1.68 });
        });
      } else if (variant === 2) {
        const check = ['#.#.#.#.#.#.#', '.#.#.#.#.#.#.'];
        s.mirror(() =>
          s.put({ x: 0.875, y: 0.5, z: 0, turn: Math.PI / 2 }, () =>
            s.pixels(check, 0.115, { '#': C.ink }),
          ),
        );
        hood(() =>
          flat(s, 0.012, () =>
            s.at(0, -0.62, 0, () => s.pixels(['#.#.#.#', '.#.#.#.'], 0.18, { '#': C.ink })),
          ),
        );
        s.at(0, 1.53, -0.5, () => {
          s.block(0.9, 0.24, 0.3, C.ink, { bevel: 0.03 });
          s.glow(() => {
            for (const a of [0, Math.PI])
              s.turn(a, () => s.panel(0.8, 0.16, C.white, { y: 0.04, z: 0.16 }));
            flat(s, 0.25, () => s.panel(0.8, 0.2, C.white, { y: -0.1 }));
          });
          s.at(0, 0.055, 0.17, () => s.label('TAXI', 0.045, C.ink));
        });
      } else {
        // a patrol car: white doors, a star on the bonnet, its number on the roof for the helicopter
        s.mirror(() => s.block(0.03, 0.44, 1, C.white, { x: 0.865, y: 0.42, z: 0.08 }));
        hood(() =>
          flat(s, 0.012, () =>
            s.at(0, -0.72, 0, () =>
              s.pixels(['..#..', '#####', '.###.', '##.##'], 0.13, { '#': C.yellow }),
            ),
          ),
        );
        s.at(0, 0, -0.66, () => flat(s, 1.545, () => s.label('07', 0.105, C.ink)));
        s.block(1.2, 0.06, 0.26, C.coal, { y: 1.53, z: -0.08 });
        s.block(0.18, 0.12, 0.22, C.silver, { y: 1.59, z: -0.08 });
        s.mirror((k) =>
          s.block(0.44, 0.13, 0.22, tone(k > 0 ? C.red : C.blue, 0.55), {
            x: 0.34,
            y: 1.585,
            z: -0.08,
          }),
        );
      }
    });
  },
  // the patrol car's two flashing lamps
  parts: ([1, -1] as const).map((side) => ({
    at: [side * 0.34, 1.58, -0.08],
    motion: { kind: 'blink', period: 0.7, on: 0.5, phase: side > 0 ? 0 : 0.5 },
    build(s, { variant }) {
      if (variant === 3)
        s.glow(() => s.block(0.46, 0.16, 0.24, side > 0 ? C.red : 0x5a9cff, { bevel: 0.04 }));
    },
  })),
});

/** the side of a van: a short nose, a tall box */
const VAN: V2[] = [
  [-2.15, 0.34],
  [-1.82, 0.34],
  [-1.7, 0.64],
  [-1.4, 0.76],
  [-1.1, 0.64],
  [-0.98, 0.34],
  [0.98, 0.34],
  [1.1, 0.64],
  [1.4, 0.76],
  [1.7, 0.64],
  [1.82, 0.34],
  [2.15, 0.34],
  [2.2, 0.95],
  [1.75, 1.15],
  [1.15, 2.05],
  [-2.05, 2.05],
  [-2.2, 1.9],
];

export const van = model('van', {
  tags: ['vehicle', 'street', 'cover', 'delivery', 'ambulance', 'ice cream'],
  solid: { w: 2, d: 4.4, h: 2.1 },
  tint: C.teal,
  // delivery, ambulance, ice cream
  variants: 3,
  build(s, { variant, tint }) {
    const paint: Color = [tint, C.white, 0xff9ac4][variant];
    for (const z of [-1.4, 1.4]) s.mirror(() => s.at(0.84, 0.37, z, () => wheel(s, 0.37, 0.28)));
    profile(s, VAN, 1.9, paint);
    s.block(1.5, 0.5, 3.6, C.ink, { y: 0.2 });
    s.block(1.98, 0.2, 0.22, C.slate, { y: 0.36, z: 2.14 });
    s.block(1.98, 0.2, 0.22, C.slate, { y: 0.36, z: -2.14 });
    // windscreen and side windows
    s.poly(
      [
        [-0.8, 1.24, 1.71],
        [0.8, 1.24, 1.71],
        [0.74, 1.9, 1.27],
        [-0.74, 1.9, 1.27],
      ],
      tone(GLASS, 1.4),
    );
    s.mirror(() => {
      s.poly(
        [
          [0.965, 1.2, 1.55],
          [0.965, 1.2, 0.5],
          [0.965, 1.86, 0.5],
          [0.965, 1.86, 1.12],
        ],
        rgb(GLASS),
      );
      s.block(0.2, 0.3, 0.12, C.coal, { x: 1.04, y: 1.2, z: 1.5 });
      s.block(0.02, 1.3, 0.05, tone(paint, 0.72), { x: 0.955, y: 0.6, z: 0.36 });
    });
    s.panel(1, 0.2, C.dark, { y: 0.66, z: 2.2 });
    s.glow(() =>
      s.mirror(() => {
        s.disc(0.15, 0xfff2c0, { sides: 8, x: 0.72, y: 0.78, z: 2.21 });
        s.turn(Math.PI, () => s.panel(0.16, 0.36, C.red, { x: 0.8, y: 0.8, z: 2.23 }));
      }),
    );
    s.turn(Math.PI, () => {
      s.panel(0.05, 1.3, tone(paint, 0.7), { y: 0.62, z: 2.23 });
      s.mirror(() => s.panel(0.5, 0.36, GLASS, { x: 0.42, y: 1.42, z: 2.23 }));
    });
    const side = (z: number, y: number, fn: () => void) => {
      for (const k of [1, -1]) s.put({ x: k * 0.965, y, z, turn: (k * Math.PI) / 2 }, fn);
    };
    if (variant === 0) {
      // a parcel with a bow on the sides and, big, on the roof
      const parcel = ['.##.##.', '..###..', 'wwwrwww', 'wwwrwww', 'rrrrrrr', 'wwwrwww', 'wwwrwww'];
      const colors = { '#': C.pink, r: C.pink, w: C.woodLight };
      side(-0.95, 0.85, () => s.pixels(parcel, 0.13, colors));
      s.at(0, 0, -0.5, () =>
        flat(s, 2.065, () => {
          s.panel(1.5, 2.6, tone(paint, 1.25), { y: -1.45 });
          s.at(0, -0.85, 0.012, () => s.pixels(parcel, 0.18, colors));
        }),
      );
    } else if (variant === 1) {
      const plus = ['.##.', '####', '####', '.##.'];
      s.mirror(() => {
        s.block(0.03, 0.2, 4.1, C.orange, { x: 0.955, y: 0.94, z: -0.05 });
      });
      side(-0.95, 1.22, () => s.pixels(plus, 0.15, { '#': C.teal }));
      s.at(0, 0, -0.6, () =>
        flat(s, 2.065, () => {
          s.panel(1.74, 0.16, C.orange, { y: 0.98 });
          s.panel(1.74, 0.16, C.orange, { y: -1.36 });
          s.at(0, -0.78, 0, () => s.pixels(plus, 0.3, { '#': C.teal }));
        }),
      );
      s.block(1.3, 0.08, 0.3, C.coal, { y: 2.05, z: 0.85 });
      s.mirror(() => s.block(0.4, 0.14, 0.24, C.navy, { x: 0.4, y: 2.12, z: 0.85 }));
    } else {
      // a serving hatch with an awning, sprinkles, and the cone everybody runs after
      side(-0.7, 1.05, () => {
        s.panel(1.6, 0.66, C.dark, { z: 0.005 });
        s.glow(() => s.panel(1.5, 0.4, LAMP, { y: 0.2, z: 0.02 }));
        s.block(1.7, 0.08, 0.24, C.white, { z: 0.1, y: -0.05 });
        for (let i = 0; i < 6; i++)
          s.put({ x: -0.75 + i * 0.3, y: 0.76, z: 0, tilt: 0.45 }, () =>
            s.block(0.3, 0.05, 0.5, i % 2 ? C.white : C.pink, { z: 0.25 }),
          );
      });
      s.mirror(() => s.block(0.03, 0.18, 4.1, C.white, { x: 0.955, y: 0.72, z: -0.05 }));
      s.at(0, 0, -1.3, () =>
        flat(s, 2.065, () => {
          for (let i = 0; i < 12; i++)
            s.put({ x: ((i * 0.37) % 1.5) - 0.7, y: ((i * 0.83) % 2.6) - 1.9, roll: i }, () =>
              s.panel(0.2, 0.08, [C.yellow, C.teal, C.white][i % 3]),
            );
        }),
      );
      s.put({ y: 2.05, z: -0.5, tilt: 0.3 }, () => {
        s.lathe(
          [
            [0.12, 0],
            [0.48, 0.95],
            [0.55, 1.05],
          ],
          [C.woodLight, C.straw],
          { sides: 8 },
        );
        s.lathe(
          [
            [0.62, 1.05],
            [0.6, 1.3],
            [0.42, 1.36],
            [0.44, 1.58],
            [0.24, 1.64],
            [0.24, 1.8],
            [0, 2],
          ],
          [C.white, C.pink, C.white, C.pink, C.white, C.pink],
          { sides: 9 },
        );
        s.at(0, 2.02, 0, () => s.ball(0.14, C.red, { sides: 6, rings: 4 }));
      });
    }
  },
  // the ambulance's lamps, one after the other
  parts: ([1, -1] as const).map((side) => ({
    at: [side * 0.4, 2.11, 0.85],
    motion: { kind: 'blink', period: 0.8, on: 0.5, phase: side > 0 ? 0 : 0.5 },
    build(s, { variant }) {
      if (variant === 1) s.glow(() => s.block(0.44, 0.18, 0.28, 0x5a9cff, { bevel: 0.05 }));
    },
  })),
});

/** the side of a bus (z, y) */
const BUS: V2[] = [
  [-4, 0.36],
  [-3.1, 0.36],
  [-2.98, 0.7],
  [-2.65, 0.84],
  [-2.32, 0.7],
  [-2.2, 0.36],
  [1.9, 0.36],
  [2.02, 0.7],
  [2.35, 0.84],
  [2.68, 0.7],
  [2.8, 0.36],
  [4, 0.36],
  [4.05, 1.2],
  [3.9, 2.7],
  [-3.95, 2.7],
];

export const bus = model('bus', {
  tags: ['vehicle', 'street', 'landmark', 'cover', 'wreck', 'abandoned', 'school'],
  solid: { w: 2.5, d: 8, h: 2.8 },
  tint: C.orange,
  // intact, abandoned
  variants: 2,
  build(s, { variant, tint, rnd }) {
    const wreck = variant === 1;
    const paint: Color = wreck ? mixColor(tint, C.rust, 0.5) : tint;
    const pale: Color = wreck ? C.bone : C.white;
    for (const z of [-2.65, 2.35])
      s.mirror((k) => {
        if (wreck && k < 0 && z > 0) s.block(0.4, 0.3, 0.6, C.brick, { x: 1, z });
        else s.at(1.06, 0.42, z, () => wheel(s, 0.42, 0.3, wreck ? C.rust : C.silver));
      });
    profile(s, BUS, 2.4, paint);
    s.block(2, 0.5, 7, C.ink, { y: 0.22 });
    s.block(2.5, 0.2, 0.2, C.slate, { y: 0.4, z: 4 });
    s.block(2.5, 0.2, 0.2, C.slate, { y: 0.4, z: -4 });
    s.mirror((k) => {
      s.block(0.03, 0.14, 7.8, pale, { x: 1.205, y: 1.12 });
      // windows; the door is at the front on one side
      s.put({ x: 1.21, turn: Math.PI / 2 }, () => {
        s.panel(7.5, 0.94, C.dark, { y: 1.42, z: 0.01 });
        for (let i = 0; i < 6; i++) {
          const broken = wreck && rnd() < 0.5;
          const x = 3 - i * 1.22;
          s.panel(1.04, 0.78, broken ? C.ink : tone(GLASS, 1.1), { x, y: 1.5, z: 0.025 });
          if (!broken)
            s.poly(
              [
                [x - 0.3, 1.55, 0.032],
                [x - 0.1, 1.55, 0.032],
                [x + 0.2, 2.22, 0.032],
                [x, 2.22, 0.032],
              ],
              tone(GLASS, 1.6),
            );
          else if (i % 2) s.at(x, 1.46, 0.02, () => boarded(s, 0.9, 0.8, rnd, 2));
        }
      });
      if (k > 0) {
        s.block(0.04, 1.9, 0.95, C.dark, { x: 1.21, y: 0.42, z: 3.3 });
        for (const z of [3.08, 3.52])
          s.block(0.05, 1.7, 0.36, tone(GLASS, 1.3), { x: 1.22, y: 0.52, z });
      }
    });
    s.put({ y: 1.2, z: 4.06, tilt: -0.1 }, () => {
      s.panel(2.1, 1.1, C.dark, { z: 0.005 });
      for (const x of [-0.52, 0.52])
        s.panel(0.96, 0.98, wreck && x > 0 ? C.ink : tone(GLASS, 1.4), { x, y: 0.06, z: 0.02 });
      if (wreck) s.at(-0.55, 0.3, 0.01, () => crack(s, 0.7, rnd, C.white, 0.03));
    });
    s.panel(1.2, 0.26, C.dark, { y: 0.72, z: 4.05 });
    // where it goes
    s.block(1.7, 0.36, 0.16, C.dark, { y: 2.36, z: 3.94 });
    const sign = () =>
      s.at(0, 2.4, 4.035, () =>
        s.label(wreck ? 'NOPE' : 'CITY', 0.055, wreck ? C.slate : C.yellow),
      );
    if (wreck) sign();
    else s.glow(sign);
    if (wreck) s.mirror(() => s.disc(0.17, C.slate, { sides: 8, x: 0.88, y: 0.84, z: 4.07 }));
    else
      s.glow(() =>
        s.mirror(() => {
          s.disc(0.17, 0xfff2c0, { sides: 8, x: 0.88, y: 0.84, z: 4.07 });
          s.turn(Math.PI, () => s.panel(0.3, 0.2, C.red, { x: 0.9, y: 0.9, z: 4.05 }));
        }),
      );
    s.turn(Math.PI, () => s.panel(1.9, 0.8, wreck ? C.ink : GLASS, { y: 1.55, z: 4.01 }));
    // the roof: a pale field with the line number, hatches, a cooler
    s.block(2.1, 0.08, 7.6, pale, { y: 2.68, bevel: 0.05 });
    if (wreck) {
      s.at(0.3, 0, 0.9, () => blob(s, 0.7, C.ink, rnd, { y: 2.78 }));
      s.at(-0.35, 0, -3.1, () => blob(s, 0.62, C.rust, rnd, { y: 2.78 }));
      for (const [x, z] of [
        [0.75, 1.5],
        [0.1, 0.5],
        [-0.8, -3],
        [0.6, -1.5],
      ])
        s.at(x, 2.76, z, () => weeds(s, rnd, 6, 0.5));
      // somebody camped up here
      s.put({ x: -0.45, y: 2.76, z: 2.6, turn: 0.15 }, () => {
        s.block(0.8, 0.12, 1.6, C.violet, { bevel: 0.04 });
        s.block(0.6, 0.1, 0.36, C.white, { y: 0.1, z: -0.55, bevel: 0.04 });
      });
    } else {
      s.at(0, 0, 2.2, () => flat(s, 2.775, () => s.label('42', 0.24, paint)));
      s.block(0.8, 0.12, 0.8, C.steel, { y: 2.76, z: 0.2, top: C.silver });
      s.block(0.5, 0.05, 0.08, C.slate, { y: 2.88, z: 0.2 });
    }
    s.at(0, 2.76, -2.1, () => {
      s.block(1.4, 0.28, 1.5, wreck ? C.stone : C.steel, {
        bevel: 0.06,
        top: wreck ? C.steel : C.silver,
      });
      for (const z of [-0.4, 0, 0.4]) s.block(1, 0.03, 0.14, C.slate, { y: 0.275, z });
    });
  },
});

export const motorbike = model('motorbike', {
  tags: ['vehicle', 'street', 'chase', 'player'],
  solid: { w: 0.8, d: 2, h: 1.1 },
  tint: C.violet,
  build(s, { tint }) {
    s.put({ roll: 0.1 }, () => {
      s.at(0, 0.34, 0.76, () => wheel(s, 0.34, 0.18, C.silver, 12));
      s.at(0, 0.34, -0.72, () => wheel(s, 0.34, 0.24, C.silver, 12));
      s.mirror(() => {
        s.beam([0.15, 0.34, 0.78], [0.13, 0.95, 0.5], 0.07, C.silver);
        s.beam([0.18, 0.34, -0.74], [0.12, 0.5, -0.1], 0.08, C.coal);
      });
      // the engine, two exhausts
      s.block(0.4, 0.34, 0.56, C.slate, { y: 0.24, z: 0.02, top: C.steel, bevel: 0.05 });
      s.block(0.46, 0.06, 0.4, C.silver, { y: 0.36, z: 0.02 });
      s.pipe(
        [
          [0.22, 0.3, 0.2],
          [0.26, 0.26, -0.3],
          [0.27, 0.34, -1],
        ],
        0.06,
        C.silver,
        { r2: 0.08 },
      );
      // tank, seat, tail, front mudguard
      profile(
        s,
        [
          [-0.22, 0.56],
          [0.5, 0.62],
          [0.56, 0.86],
          [0.36, 1],
          [-0.02, 0.9],
          [-0.24, 0.76],
        ],
        0.4,
        tint,
      );
      s.block(0.14, 0.015, 0.4, C.white, { y: 0.97, z: 0.18 });
      profile(
        s,
        [
          [-0.98, 0.78],
          [-0.2, 0.62],
          [-0.18, 0.78],
          [-0.7, 0.84],
          [-0.96, 0.94],
        ],
        0.34,
        C.dark,
      );
      s.block(0.26, 0.08, 0.36, tint, { y: 0.72, z: -0.96, bevel: 0.03 });
      s.block(0.22, 0.05, 0.44, tint, { y: 0.69, z: 0.82 });
      // handlebar, lamp
      s.beam([-0.42, 1.06, 0.36], [0.42, 1.06, 0.36], 0.07, C.coal);
      s.mirror(() => s.block(0.16, 0.1, 0.1, C.ink, { x: 0.4, y: 1.01, z: 0.35 }));
      s.at(0, 0.9, 0.52, () => s.cyl(0.14, 0.14, C.silver, { axis: 'z', sides: 8 }));
      s.glow(() => {
        s.disc(0.12, 0xfff2c0, { sides: 8, y: 0.9, z: 0.68 });
        s.turn(Math.PI, () => s.panel(0.2, 0.08, C.red, { y: 0.72, z: 1.15 }));
      });
    });
    s.beam([-0.08, 0.3, -0.1], [-0.4, 0.02, -0.2], 0.05, C.slate);
  },
});

export const bicycle = model('bicycle', {
  tags: ['vehicle', 'street', 'clutter'],
  solid: { w: 0.6, d: 1.7, h: 1 },
  tint: C.cyan,
  build(s, { tint }) {
    s.put({ roll: 0.13 }, () => {
      for (const z of [-0.54, 0.56])
        s.put({ y: 0.34, z, roll: Math.PI / 2 }, () => {
          s.torus(0.3, 0.045, C.coal, { sides: 12, tube: 4, y: 0 });
          for (const a of [0, 1.05, 2.1])
            s.turn(a, () => s.block(0.03, 0.02, 0.56, C.silver, { y: -0.01 }));
        });
      const t = 0.065;
      s.beam([0, 0.34, -0.54], [0, 0.36, -0.02], t, tint);
      s.beam([0, 0.34, -0.54], [0, 0.78, -0.2], t, tint);
      s.beam([0, 0.36, -0.02], [0, 0.86, -0.24], t, tint);
      s.beam([0, 0.36, -0.02], [0, 0.76, 0.38], t, tint);
      s.beam([0, 0.76, -0.2], [0, 0.8, 0.38], t, tint);
      s.beam([0, 0.34, 0.56], [0, 0.98, 0.34], t, tint);
      s.beam([-0.28, 0.98, 0.32], [0.28, 0.98, 0.32], 0.06, C.silver);
      s.mirror(() => s.block(0.08, 0.08, 0.2, C.ink, { x: 0.27, y: 0.94, z: 0.24 }));
      s.block(0.2, 0.08, 0.32, C.dark, { y: 0.86, z: -0.25, bevel: 0.03 });
      s.put({ x: 0.06, y: 0.36, z: -0.02 }, () => {
        s.cyl(0.1, 0.03, C.silver, { axis: 'x', sides: 8 });
        s.block(0.14, 0.05, 0.1, C.coal, { x: 0.08, y: -0.2 });
      });
      // a basket with a loaf of bread
      s.block(0.34, 0.22, 0.24, C.straw, { y: 0.72, z: 0.56, top: C.woodDark });
      s.put({ y: 0.92, z: 0.56, roll: 0.4 }, () =>
        s.block(0.44, 0.1, 0.1, C.woodLight, { bevel: 0.04 }),
      );
    });
    s.beam([0, 0.34, -0.1], [-0.28, 0.02, -0.16], 0.05, C.slate);
  },
});

export const shoppingCart = model('shopping-cart', {
  tags: ['street', 'clutter', 'loot', 'shop'],
  solid: { w: 0.7, d: 1.1, h: 1.05 },
  tint: C.red,
  // empty, full of supplies
  variants: 2,
  build(s, { variant, tint }) {
    const bar = C.silver;
    s.mirror(() => {
      for (const z of [-0.36, 0.4]) s.at(0.24, 0.09, z, () => wheel(s, 0.09, 0.07, C.slate, 6));
      s.beam([0.24, 0.16, 0.44], [0.26, 0.2, -0.4], 0.06, C.steel);
      s.beam([0.26, 0.2, -0.4], [0.3, 0.98, -0.5], 0.06, C.steel);
      s.beam([0.24, 0.18, 0.3], [0.26, 0.5, -0.3], 0.05, C.steel);
    });
    // the basket: rails and bars, wider at the top
    const rail = (y: number, k: number, c: Color, t: number) => {
      const [x, z0, z1] = [0.26 + k * 0.08, -0.42 - k * 0.04, 0.42 + k * 0.16];
      s.mirror(() => s.beam([x, y, z0], [x, y, z1], t, c));
      s.beam([-x, y, z1], [x, y, z1], t, c);
      s.beam([-x, y, z0], [x, y, z0], t, c);
    };
    rail(0.48, 0, bar, 0.05);
    rail(0.68, 0.5, bar, 0.05);
    rail(0.9, 1, tint, 0.07);
    s.block(0.52, 0.03, 0.84, C.slate, { y: 0.45 });
    for (const z of [-0.2, 0.05, 0.3])
      s.mirror(() => s.beam([0.26, 0.48, z], [0.34, 0.9, z * 1.25], 0.045, bar));
    for (const x of [-0.13, 0.13]) {
      s.beam([x, 0.48, 0.42], [x * 1.2, 0.9, 0.58], 0.045, bar);
      s.beam([x, 0.48, -0.42], [x * 1.2, 0.9, -0.46], 0.045, bar);
    }
    s.beam([-0.36, 1.02, -0.56], [0.36, 1.02, -0.56], 0.1, tint);
    if (variant === 0) return;
    s.block(0.3, 0.42, 0.26, C.orange, { x: -0.13, y: 0.5, z: 0.32, top: C.yellow });
    s.block(0.26, 0.5, 0.2, C.blue, { x: 0.15, y: 0.5, z: 0.28, top: C.cyan });
    s.at(-0.13, 0.5, -0.02, () => s.cyl(0.12, 0.46, C.white, { sides: 8, cap: C.pink }));
    s.at(0.15, 0.5, -0.02, () => s.cyl(0.11, 0.36, C.green, { sides: 8, cap: C.silver }));
    s.at(0, 0.82, -0.25, () => s.ball(0.21, C.leaf, { sides: 8, rings: 5 }));
    s.at(0.1, 0.92, 0.1, () =>
      s.put({ roll: 1.2, turn: 0.5 }, () => s.cyl(0.07, 0.42, C.straw, { sides: 6 })),
    );
  },
});

// ------------------------------------------------------------------------- roads and streets

export const road = model('road', {
  tags: ['street', 'tile', 'ground', 'asphalt', 'floor'],
  // lane marks along z, zebra crossing, plain (junction), broken up; 4 × 4 m
  variants: 4,
  build(s, { variant, rnd, range }) {
    s.block(4, 0.03, 4, tone(C.asphalt, 1.15));
    flat(s, 0.045, () => {
      if (variant === 0) for (const y of [-1.7, 0.3]) s.panel(0.2, 1.3, C.yellow, { y });
      if (variant === 1)
        for (let i = 0; i < 5; i++) s.panel(0.44, 2.4, C.silver, { x: -1.6 + i * 0.8, y: -1.2 });
      if (variant === 3)
        for (const [y, h] of [
          [-1.7, 0.7],
          [0.8, 0.5],
        ])
          s.panel(0.2, h, tone(C.yellow, 0.75), { y });
      // patched asphalt
      for (let i = 0; i < 3; i++)
        s.panel(range(0.4, 0.9), range(0.3, 0.7), tone(C.asphalt, range(1.25, 1.45)), {
          x: (i % 2 ? 1 : -1) * range(0.9, 1.4),
          y: range(-1.6, 1),
          z: variant === 1 ? -0.008 : 0.004,
        });
    });
    if (variant !== 3) return;
    s.at(-0.5, 0, -0.4, () => blob(s, 0.95, C.ink, rnd, { y: 0.055 }));
    s.at(1.2, 0, 1.2, () => blob(s, 0.45, C.dirt, rnd, { y: 0.055 }));
    for (let i = 0; i < 8; i++)
      s.put(
        { x: -0.5 + Math.sin(i * 0.8) * 0.95, z: -0.4 + Math.cos(i * 0.8) * 0.9, y: 0.02 },
        () => s.rock(range(0.1, 0.2), C.slate, rnd, { sides: 5 }),
      );
    for (const [x, z] of [
      [1.2, 1.2],
      [-0.9, 0.35],
      [0.35, -0.8],
    ])
      s.at(x, 0.05, z, () => weeds(s, rnd, 6, 0.45));
  },
});

export const sidewalk = model('sidewalk', {
  tags: ['street', 'tile', 'ground', 'pavement', 'floor'],
  // straight (the kerb towards +z), corner (+z and +x), broken; 4 × 2 m, the corner 2 × 2 m
  variants: 3,
  build(s, { variant, rnd }) {
    const w = variant === 1 ? 2 : 4;
    s.block(w - 0.02, 0.12, 1.96, C.stone, { top: C.slate, z: -0.01 });
    const slab = 0.85;
    const nx = variant === 1 ? 2 : 4;
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < 2; j++) {
        const x = -w / 2 + (variant === 1 ? 0.42 : 0.5) + i * (variant === 1 ? 0.84 : 1);
        const z = -0.55 + j * 0.86;
        if (variant === 2 && (i * 2 + j) % 5 === 1) {
          s.at(x, 0.12, z, () => {
            blob(s, 0.45, C.dirt, rnd, { y: 0.015 });
            weeds(s, rnd, 7, 0.5);
          });
          continue;
        }
        const k = 0.94 + rnd() * 0.14;
        const tip = variant === 2 ? (rnd() - 0.5) * 0.1 : 0;
        s.put({ x, y: 0.1 + Math.abs(tip) * 0.4, z, tilt: tip, roll: tip }, () =>
          s.block(
            variant === 1 ? slab * 0.92 : slab + 0.08,
            0.05,
            slab * 0.92,
            tone(C.concrete, k),
            {
              top: tone(C.steel, k * 0.92),
            },
          ),
        );
      }
    s.block(w, 0.17, 0.2, C.steel, { z: 0.9, top: C.silver });
    if (variant === 1) s.block(0.2, 0.165, 1.8, C.steel, { x: 0.9, z: -0.1, top: C.silver });
  },
});

export const trafficLight = model('traffic-light', {
  tags: ['street', 'light', 'signal', 'night'],
  solid: { r: 0.2, h: 3.3 },
  // for cars, for walkers
  variants: 2,
  build(s, { variant }) {
    s.cyl(0.22, 0.2, C.slate, { top: 0.16, sides: 8, cap: C.stone });
    s.cyl(0.075, variant ? 2.3 : 3.2, C.coal, { sides: 6 });
    if (variant === 0) {
      s.block(0.74, 1.44, 0.06, C.yellow, { y: 1.92, z: 0.1 });
      s.block(0.58, 1.32, 0.3, C.dark, { y: 1.98, z: 0.29, bevel: 0.05, top: C.slate });
      [C.red, C.yellow, C.green].forEach((c, i) => {
        const y = 3.06 - i * 0.42;
        s.disc(0.19, tone(c, 0.35), { sides: 8, y, z: 0.45 });
        s.block(0.42, 0.04, 0.06, C.coal, { y: y + 0.18, z: 0.47 });
      });
      return;
    }
    s.block(0.52, 0.98, 0.3, C.dark, { y: 1.6, z: 0.1, bevel: 0.05, top: C.slate });
    s.panel(0.4, 0.4, C.ink, { y: 2.08, z: 0.258 });
    s.panel(0.4, 0.4, C.ink, { y: 1.64, z: 0.258 });
    s.block(0.22, 0.3, 0.16, C.yellow, { y: 1, z: 0.1 });
    s.disc(0.06, C.red, { sides: 6, y: 1.15, z: 0.19 });
  },
  // red, green, amber, one after the other (8 s)
  parts: (
    [
      [C.red, 3.06, 0, 0.5],
      [C.green, 2.22, 0.5, 0.4],
      [C.yellow, 2.64, 0.1, 0.1],
    ] as const
  ).map(([c, y, phase, on], i) => ({
    at: [0, 0, 0],
    motion: { kind: 'blink', period: 8, on, phase },
    build(s, { variant }) {
      s.glow(() => {
        if (variant === 0) {
          s.disc(0.2, c, { sides: 8, y, z: 0.46 });
          s.disc(0.09, tone(c, 1.5), { sides: 6, x: -0.05, y: y + 0.05, z: 0.47 });
        } else if (i === 0)
          s.at(0, 2.1, 0.27, () =>
            s.pixels(['.##.', '.##.', '....', '####', '####', '.##.', '.##.'], 0.055, {
              '#': C.red,
            }),
          );
        else if (i === 1)
          s.at(0, 1.66, 0.27, () =>
            s.pixels(
              ['..##..', '..##..', '......', '.####.', '#.##.#', '.##.##', '##...#'],
              0.055,
              { '#': C.green },
            ),
          );
      });
    },
  })),
});

export const streetLamp = model('street-lamp', {
  tags: ['street', 'light', 'lamp', 'night', 'abandoned'],
  solid: { r: 0.2, h: 4.2 },
  // shining, flickering, broken
  variants: 3,
  build(s, { variant, rnd }) {
    const c = variant === 2 ? mixColor(C.slate, C.rust, 0.5) : C.slate;
    s.cyl(0.24, 0.3, C.coal, { top: 0.15, sides: 8 });
    const head = (on: boolean) => {
      s.block(0.44, 0.16, 0.9, C.coal, { y: -0.02, z: 0.35, bevel: 0.06, top: C.stone });
      const bulb = () => s.block(0.52, 0.1, 0.98, on ? LAMP : C.dark, { y: -0.11, z: 0.36 });
      if (on) s.glow(bulb);
      else bulb();
    };
    if (variant === 2) {
      // bent over by something big
      s.pipe(
        [
          [0, 0, 0],
          [0, 1.5, 0],
          [0.12, 2.3, 0.3],
          [0.2, 2.5, 1.1],
        ],
        0.085,
        c,
      );
      s.put({ x: 0.2, y: 2.46, z: 1.1, tilt: 1.15, roll: 0.3 }, () => head(false));
      s.at(0, 1.5, 0, () => s.cyl(0.13, 0.12, C.coal, { sides: 6 }));
      s.at(0.1, 0, 0.15, () => weeds(s, rnd, 6, 0.5));
      return;
    }
    s.pipe(
      [
        [0, 0, 0],
        [0, 3.6, 0],
        [0, 4.05, 0.3],
        [0, 4.15, 0.75],
      ],
      0.075,
      c,
    );
    s.at(0, 1.1, 0, () => s.cyl(0.12, 0.14, C.coal, { sides: 6 }));
    s.at(0, 4.12, 0.7, () => {
      head(variant === 0);
      // a small bird rests here
      s.at(0, 0.14, 0.25, () => {
        s.block(0.14, 0.16, 0.26, C.lilac, { bevel: 0.05 });
        s.block(0.12, 0.12, 0.12, C.lilac, { y: 0.14, z: 0.1, bevel: 0.03 });
        s.block(0.05, 0.05, 0.08, C.orange, { y: 0.17, z: 0.18 });
      });
    });
  },
  parts: [
    {
      at: [0, 4.12, 0.7],
      motion: [
        { kind: 'blink', period: 1.7, on: 0.8 },
        { kind: 'blink', period: 0.43, on: 0.75, phase: 0.1 },
      ],
      build(s, { variant }) {
        if (variant === 1) s.glow(() => s.block(0.54, 0.12, 1, LAMP, { y: -0.13, z: 0.36 }));
      },
    },
  ],
});

export const hydrant = model('hydrant', {
  tags: ['street', 'water', 'clutter'],
  solid: { r: 0.25, h: 1 },
  tint: C.red,
  // intact, knocked open and spraying
  variants: 2,
  build(s, { variant, tint, rnd }) {
    const open = variant === 1;
    s.cyl(0.28, 0.1, tone(tint, 0.7), { sides: 8, cap: tone(tint, 0.9) });
    s.cyl(0.19, 0.66, tint, { sides: 8 });
    s.at(0, 0.62, 0, () => s.cyl(0.25, 0.08, tone(tint, 1.2), { sides: 8 }));
    s.mirror(() => s.at(0.15, 0.46, 0, () => s.cyl(0.1, 0.18, C.yellow, { axis: 'x', sides: 6 })));
    s.at(0, 0.42, 0.14, () => s.cyl(0.13, 0.14, C.yellow, { axis: 'z', sides: 8, cap: C.gold }));
    if (!open) {
      s.at(0, 0.7, 0, () => {
        s.dome(0.21, tint, { sides: 8, rings: 2 });
        s.at(0, 0.18, 0, () => s.cyl(0.08, 0.1, C.yellow, { sides: 5 }));
      });
      return;
    }
    s.at(-0.62, 0.02, 0.4, () =>
      s.put({ tilt: 0.5, y: 0.08 }, () => s.dome(0.21, tint, { sides: 8, rings: 2 })),
    );
    blob(s, 1.1, C.water, rnd, { sides: 13, y: 0.02 });
    s.at(0.1, 0, 0.1, () => blob(s, 0.75, tone(C.water, 1.25), rnd, { sides: 11, y: 0.035 }));
    // the fountain: a column that opens into falling jets
    s.at(0, 0.7, 0, () => s.cyl(0.13, 1.2, C.foam, { top: 0.17, sides: 6 }));
    s.ring(6, 0, (i) => {
      const k = i % 2 ? 1 : 0.8;
      s.pipe(
        [
          [0, 1.75, 0],
          [0, 2.05 * k + 0.15, 0.3 * k],
          [0, 1.75, 0.62 * k],
          [0, 0.9, 0.85 * k],
        ],
        0.09,
        i % 2 ? C.foam : C.ice,
        { sides: 4, r2: 0.05 },
      );
    });
  },
  parts: [0, 1, 2, 3, 4].map((i) => ({
    at: [Math.sin(i * 1.3) * 0.75, 0.3, Math.cos(i * 1.3) * 0.75],
    motion: [
      { kind: 'slide', to: [0, 0.75, 0], period: 0.9, phase: i * 0.23 },
      { kind: 'pulse', amount: 0.4, period: 0.7, phase: i * 0.4 },
    ],
    build(s, { variant }) {
      if (variant === 1) s.ball(0.08, C.white, { sides: 5, rings: 3 });
    },
  })),
});

export const dumpster = model('dumpster', {
  tags: ['street', 'trash', 'cover', 'hide', 'loot'],
  solid: { w: 1.9, d: 1.15, h: 1.3 },
  tint: C.leaf,
  // closed, open and full
  variants: 2,
  build(s, { variant, tint, rnd }) {
    const open = variant === 1;
    const d = tone(tint, 0.78);
    s.mirror(() => {
      for (const z of [-0.36, 0.36]) s.at(0.74, 0.1, z, () => wheel(s, 0.1, 0.1, C.steel, 6));
    });
    s.at(0, 0.16, 0, () => {
      frustum(s, [1.6, 0.9], [1.84, 1.1], 0.96, tint, { top: C.ink });
      for (const x of [-0.6, 0, 0.6]) s.beam([x * 0.92, 0.04, 0.46], [x, 0.92, 0.55], 0.1, d);
      // a rim, handles for the lorry
      for (const z of [-0.52, 0.52])
        s.block(1.92, 0.1, 0.1, d, { y: 0.9, z, top: tone(tint, 1.2) });
      s.mirror(() => {
        s.block(0.1, 0.1, 1.14, d, { x: 0.91, y: 0.9, top: tone(tint, 1.2) });
        s.block(0.16, 0.12, 0.6, C.slate, { x: 0.96, y: 0.6, top: C.stone });
      });
      s.panel(0.42, 0.34, C.white, { x: 0.3, y: 0.32, z: 0.54 });
      s.at(0.3, 0.35, 0.552, () =>
        s.pixels(['.###.', '#.#.#', '#####', '.#.#.'], 0.066, { '#': C.ink }),
      );
    });
    const lid = () => {
      for (const x of [-0.46, 0.46]) {
        s.block(0.88, 0.07, 1.12, C.coal, { x, z: 0.56, top: C.slate });
        for (const z of [0.3, 0.8])
          s.block(0.6, 0.05, 0.1, C.coal, { x, y: 0.06, z, top: C.stone });
      }
    };
    s.put({ y: 1.15, z: -0.55, tilt: open ? -1.85 : 0.02 }, lid);
    if (!open) return;
    for (const [x, z, r, c] of [
      [-0.55, 0.05, 0.36, C.coal],
      [0.1, -0.15, 0.4, C.purple],
      [0.62, 0.1, 0.3, C.coal],
    ])
      s.at(x, 0.92, z, () => bag(s, r, c, rnd));
    // the finest fish bone in town
    s.put({ x: 0.18, y: 1.2, z: 0.4, tilt: -0.8, roll: 0.2 }, () =>
      s.pixels(
        ['.....#.#', '##.#.#.#', '#o######', '##.#.#.#', '.....#.#'],
        0.1,
        { '#': C.bone, o: C.ink },
        { d: 0.05 },
      ),
    );
    s.put({ x: -0.62, y: 1, z: 0.4, roll: 1.2 }, () =>
      s.cyl(0.07, 0.42, C.red, { sides: 6, cap: C.silver }),
    );
  },
});

export const trashCan = model('trash-can', {
  tags: ['street', 'trash', 'clutter', 'hide', 'spooky'],
  solid: { r: 0.33, h: 1 },
  // closed, knocked over, somebody lives in it
  variants: 3,
  build(s, { variant, rnd }) {
    const can = () => {
      s.lathe(
        [
          [0.27, 0],
          [0.33, 0.8],
        ],
        C.stone,
        { sides: 10, cap: C.ink },
      );
      for (const y of [0.18, 0.52])
        s.lathe(
          [
            [0.3 + y * 0.03, y],
            [0.34 + y * 0.03, y + 0.04],
            [0.3 + y * 0.03, y + 0.08],
          ],
          C.slate,
          { sides: 10, cap: false, base: false },
        );
      s.torus(0.33, 0.035, C.silver, { sides: 10, tube: 4, y: 0.8 });
      s.mirror(() => s.block(0.08, 0.06, 0.2, C.coal, { x: 0.36, y: 0.6 }));
    };
    const lid = () => {
      s.lathe(
        [
          [0.38, 0],
          [0.36, 0.06],
          [0.12, 0.15],
        ],
        [C.steel, C.silver],
        { sides: 10, cap: C.white },
      );
      s.block(0.22, 0.05, 0.07, C.coal, { y: 0.19 });
      s.mirror(() => s.block(0.05, 0.08, 0.07, C.coal, { x: 0.09, y: 0.13 }));
    };
    if (variant === 1) {
      s.put({ y: 0.32, z: -0.35, tilt: Math.PI / 2 + 0.05, turn: 0.3 }, can);
      s.put({ x: -0.55, y: 0.02, z: 0.5 }, lid);
      s.at(0.35, 0, 0.75, () => bag(s, 0.24, C.coal, rnd));
      s.put({ x: 0.05, y: 0.03, z: 0.62, turn: 0.6 }, () => s.block(0.3, 0.02, 0.22, C.white));
      s.put({ x: 0.75, y: 0.07, z: 0.3, roll: 1.57, turn: 0.4 }, () =>
        s.cyl(0.07, 0.2, C.red, { sides: 6, cap: C.silver }),
      );
      s.put({ x: -0.15, y: 0.02, z: 0.95 }, () => {
        s.lathe(
          [
            [0.09, 0],
            [0.04, 0.08],
            [0.09, 0.2],
          ],
          C.leaf,
          { sides: 5 },
        );
        s.at(0, 0.2, 0, () => s.ball(0.05, C.leaf, { sides: 5, rings: 3 }));
      });
      return;
    }
    can();
    if (variant === 0) s.at(0, 0.81, 0, lid);
  },
  parts: [
    {
      // the lid lifts a little, two eyes look around
      at: [0, 0.83, -0.3],
      motion: { kind: 'sway', axis: 'x', angle: 0.12, period: 2.6 },
      build(s, { variant }) {
        if (variant !== 2) return;
        s.put({ tilt: -0.42, z: 0.3, y: 0.12 }, () => {
          s.lathe(
            [
              [0.38, 0],
              [0.36, 0.06],
              [0.12, 0.15],
            ],
            [C.steel, C.silver],
            { sides: 10, cap: C.white },
          );
          s.block(0.24, 0.08, 0.08, C.coal, { y: 0.15 });
        });
      },
    },
    {
      at: [0, 0.86, 0.12],
      motion: [
        { kind: 'blink', period: 3.1, on: 0.93 },
        { kind: 'sway', axis: 'y', angle: 0.35, period: 4.3 },
      ],
      build(s, { variant }) {
        if (variant !== 2) return;
        s.at(0, -0.16, -0.05, () => s.ball(0.24, C.dark, { sides: 8, rings: 4 }));
        s.glow(() =>
          s.mirror(() => {
            s.at(0.1, 0.02, 0.14, () => s.ball(0.085, C.yellow, { sides: 6, rings: 4 }));
          }),
        );
        s.mirror(() => s.panel(0.05, 0.09, C.ink, { x: 0.1, y: -0.02, z: 0.235 }));
      },
    },
  ],
});

export const trashBags = model('trash-bags', {
  tags: ['street', 'trash', 'clutter', 'cover'],
  solid: { r: 0.6, h: 0.7 },
  build(s, { rnd, range, pick }) {
    const colors = [C.coal, C.purple, C.slate];
    for (const [x, z, r] of [
      [-0.36, -0.12, 0.38],
      [0.34, -0.2, 0.42],
      [0.04, 0.36, 0.32],
    ])
      s.at(x + range(-0.06, 0.06), 0, z, () => bag(s, r, pick(colors), rnd));
    s.put({ x: -0.55, y: 0.02, z: 0.42, turn: range(0, 2) }, () => {
      s.block(0.32, 0.2, 0.26, C.woodLight, { top: C.wood });
      s.put({ x: 0.16, y: 0.2, roll: -0.7 }, () => s.block(0.18, 0.02, 0.26, C.straw, { x: 0.09 }));
    });
    s.put({ x: 0.55, y: 0.07, z: 0.4, roll: Math.PI / 2 }, () =>
      s.cyl(0.07, 0.18, C.teal, { sides: 6, cap: C.silver }),
    );
  },
});

export const cityBench = model('city-bench', {
  tags: ['bench', 'seat', 'park', 'street', 'cover'],
  solid: { w: 1.9, d: 0.7, h: 0.9 },
  tint: C.woodLight,
  // whole, broken
  variants: 2,
  build(s, { variant, tint, rnd }) {
    const broken = variant === 1;
    s.mirror(() => {
      s.block(0.1, 0.42, 0.56, C.coal, { x: 0.78, z: 0, top: C.slate });
      s.beam([0.78, 0.4, -0.24], [0.78, 0.95, -0.36], 0.1, C.coal);
      s.block(0.1, 0.06, 0.56, C.coal, { x: 0.84, y: 0.62, z: 0, top: C.slate });
      s.block(0.08, 0.24, 0.08, C.coal, { x: 0.84, y: 0.4, z: 0.22 });
    });
    [0.2, 0.01, -0.18].forEach((z, i) => {
      if (broken && i === 1) {
        s.put({ x: -0.5, y: 0.44, z, roll: -0.35 }, () =>
          s.block(0.8, 0.07, 0.15, tone(tint, 0.9)),
        );
        return;
      }
      s.block(1.9, 0.08, 0.14, tone(tint, 1 - i * 0.1), { y: 0.42, z });
    });
    [0.6, 0.8].forEach((y, i) => {
      if (broken && i) {
        s.put({ x: 0.4, y: 0.62, z: -0.28, roll: 0.6 }, () => s.block(0.9, 0.15, 0.06, tint));
        s.put({ x: -0.5, y: 0.03, z: 0.6, turn: 0.5 }, () => s.block(0.7, 0.06, 0.15, tint));
        s.at(0.3, 0, 0.1, () => weeds(s, rnd, 7, 0.6));
        return;
      }
      s.put({ y, z: -0.24 - i * 0.05, tilt: -0.2 }, () =>
        s.block(1.9, 0.15, 0.07, tone(tint, 1.05), {}),
      );
    });
  },
});

export const busStop = model('bus-stop', {
  tags: ['street', 'cover', 'hide', 'light', 'night', 'building'],
  solid: { w: 3.2, d: 1.3, h: 2.5 },
  tint: C.cyan,
  build(s, { tint }) {
    s.block(3.3, 0.08, 1.5, C.stone, { top: C.steel });
    s.at(0, 0.07, 0, () => {
      // posts, glass at the back
      s.mirror(() => {
        s.block(0.12, 2.2, 0.12, C.slate, { x: 1.5, z: -0.5 });
        s.block(0.12, 2.2, 0.12, C.slate, { x: 1.5, z: 0.45 });
      });
      for (const x of [-1, 0, 1]) {
        s.block(0.92, 1.5, 0.05, tone(C.glass, 0.9), { x, y: 0.42, z: -0.5, top: C.white });
        s.put({ x: x - 0.1, y: 0.7, z: -0.46, roll: -0.4 }, () => s.panel(0.12, 0.9, C.foam));
      }
      s.block(3, 0.08, 0.08, C.slate, { y: 0.32, z: -0.5 });
      // the bench
      s.block(1.6, 0.08, 0.4, C.yellow, { x: -0.5, y: 0.44, z: -0.2 });
      s.block(0.1, 0.44, 0.3, C.slate, { x: -1.1, z: -0.2 });
      s.block(0.1, 0.44, 0.3, C.slate, { x: 0.1, z: -0.2 });
      // a glowing poster at the side
      s.block(0.16, 1.8, 0.95, C.dark, { x: 1.5, y: 0.3, z: -0.03 });
      for (const k of [1, -1])
        s.put({ x: 1.5 + k * 0.09, y: 0.4, z: -0.03, turn: (k * Math.PI) / 2 }, () =>
          s.glow(() => {
            s.panel(0.78, 1.6, C.violet);
            s.at(0, 0.62, 0.01, () =>
              s.pixels(['.###.', '#####', '#o#o#', '#####', '#.#.#'], 0.13, {
                '#': C.white,
                o: C.ink,
              }),
            );
            s.at(0, 0.2, 0.01, () => s.label('BOO', 0.06, C.yellow));
          }),
        );
      // the roof: a frame with panes, its colour is the line
      s.block(3.4, 0.1, 1.5, tint, { y: 2.2, top: tone(tint, 0.75) });
      for (const x of [-1.08, 0, 1.08]) {
        s.block(0.96, 0.03, 1.2, C.glass, { x, y: 2.29, top: C.foam });
        s.put({ x: x - 0.1, y: 2.33, turn: 0.5 }, () =>
          flat(s, 0, () => s.panel(0.12, 0.8, C.white, { y: -0.4 })),
        );
      }
    });
    // the sign in front
    s.at(-1.85, 0, 0.5, () => {
      s.cyl(0.05, 2.7, C.silver, { sides: 6 });
      s.at(0, 2.3, 0, () => {
        s.block(0.62, 0.62, 0.1, C.yellow, { top: C.white });
        for (const a of [0, Math.PI])
          s.turn(a, () => s.at(0, 0.18, 0.06, () => s.label('BUS', 0.05, C.ink)));
      });
    });
  },
});

export const phoneBooth = model('phone-booth', {
  tags: ['street', 'hide', 'light', 'night', 'cover'],
  solid: { w: 1.1, d: 1.1, h: 2.5 },
  tint: C.violet,
  build(s, { tint }) {
    s.block(1.14, 0.12, 1.14, C.slate, { top: C.stone });
    s.mirror(() => {
      for (const z of [-0.47, 0.47]) s.block(0.14, 2.2, 0.14, tint, { x: 0.47, y: 0.1, z });
    });
    for (const a of [Math.PI / 2, Math.PI, -Math.PI / 2])
      s.turn(a, () => {
        s.at(0, 0, 0.47, () => {
          s.block(0.8, 0.5, 0.08, tone(tint, 0.85), { y: 0.1 });
          s.block(0.8, 1.44, 0.05, C.glass, { y: 0.66 });
          s.panel(0.1, 1.3, C.foam, { x: -0.18, y: 0.72, z: 0.035 });
          s.block(0.82, 0.06, 0.07, tint, { y: 1.34 });
        });
      });
    // inside: the phone, its receiver hangs down
    s.block(0.8, 0.02, 0.8, C.woodLight, { y: 0.12 });
    s.block(0.4, 0.55, 0.18, C.dark, { y: 1.15, z: -0.34, top: C.slate });
    s.block(0.26, 0.2, 0.04, C.silver, { x: 0.04, y: 1.2, z: -0.24 });
    s.block(0.2, 0.08, 0.05, C.yellow, { x: 0.04, y: 1.55, z: -0.24 });
    s.pipe(
      [
        [-0.14, 1.3, -0.24],
        [-0.2, 0.9, -0.1],
        [-0.1, 0.75, 0],
      ],
      0.03,
      C.ink,
      { sides: 4 },
    );
    s.put({ x: -0.1, y: 0.5, z: 0, roll: 0.2 }, () => s.block(0.1, 0.3, 0.1, C.red));
    s.block(1.14, 0.3, 1.14, tint, { y: 2.26, top: tone(tint, 1.15), bevel: 0.06 });
    s.block(0.7, 0.12, 0.7, tone(tint, 0.8), { y: 2.55, top: tone(tint, 1.3), bevel: 0.05 });
    s.glow(() => {
      for (let i = 0; i < 4; i++)
        s.turn((i * Math.PI) / 2, () => {
          s.panel(0.94, 0.2, LAMP, { y: 2.29, z: 0.585 });
        });
      s.panel(0.6, 0.06, C.white, { y: 2.2, z: 0.3 });
    });
    for (let i = 0; i < 4; i++)
      s.turn((i * Math.PI) / 2, () => s.at(0, 2.32, 0.6, () => s.label('PHONE', 0.028, C.ink)));
    // a receiver on the roof, so that it is known from above
    s.at(0, 2.68, 0, () => {
      s.block(0.5, 0.06, 0.12, C.white);
      s.mirror(() => s.block(0.14, 0.09, 0.24, C.white, { x: 0.22 }));
    });
  },
});

export const mailbox = model('mailbox', {
  tags: ['street', 'post', 'clutter'],
  solid: { r: 0.35, h: 1.3 },
  tint: C.blue,
  build(s, { tint }) {
    s.mirror(() => {
      for (const z of [-0.2, 0.2]) s.block(0.09, 0.22, 0.09, C.coal, { x: 0.24, z });
    });
    const n = 6;
    const line: V2[] = [
      [-0.32, 0.2],
      [0.32, 0.2],
      ...Array.from({ length: n + 1 }, (_, i): V2 => {
        const a = (i / n) * Math.PI;
        return [Math.cos(a) * 0.32, 0.98 + Math.sin(a) * 0.32];
      }),
    ];
    profile(s, line, 0.66, tint, tone(tint, 1.05));
    // the flap with a letter half in, a letter as its sign, also on top
    s.block(0.52, 0.06, 0.1, tone(tint, 0.6), { y: 1.02, z: 0.33 });
    s.put({ x: 0.03, y: 1.06, z: 0.36, tilt: 0.7, roll: 0.15 }, () =>
      s.block(0.34, 0.2, 0.03, C.white),
    );
    const letter = ['#######', '#o###o#', '##o#o##', '###o###', '#######'];
    s.at(0, 0.45, 0.335, () => s.pixels(letter, 0.065, { '#': C.white, o: C.red }));
    s.at(0, 0, -0.02, () =>
      flat(s, 1.312, () => s.pixels(['#####', '#o#o#', '##o##'], 0.08, { '#': C.white, o: C.red })),
    );
    s.block(0.7, 0.07, 0.68, tone(tint, 0.65), { y: 0.26 });
  },
});

export const newsBox = model('news-box', {
  tags: ['street', 'clutter', 'newspaper'],
  solid: { w: 0.6, d: 0.6, h: 1.15 },
  tint: C.orange,
  build(s, { tint, rnd }) {
    s.cyl(0.22, 0.05, C.slate, { sides: 8 });
    s.block(0.12, 0.3, 0.12, C.coal);
    s.at(0, 0.28, 0, () => {
      s.block(0.6, 0.62, 0.5, tint, { top: tone(tint, 1.2) });
      profile(
        s,
        [
          [-0.25, 0.6],
          [0.25, 0.6],
          [0.05, 0.88],
          [-0.25, 0.88],
        ],
        0.6,
        tint,
        tone(tint, 1.2),
      );
      s.panel(0.46, 0.4, C.dark, { y: 0.14, z: 0.262 });
      s.panel(0.4, 0.34, C.white, { y: 0.17, z: 0.275 });
      s.at(0, 0.36, 0.285, () => s.label('OH NO', 0.02, C.ink));
      s.panel(0.16, 0.14, C.slate, { x: -0.09, y: 0.2, z: 0.285 });
      for (const y of [0.2, 0.27]) s.panel(0.14, 0.035, C.stone, { x: 0.1, y, z: 0.285 });
      s.block(0.3, 0.05, 0.05, C.silver, { y: 0.57, z: 0.27 });
      // today's papers on top
      s.put({ x: 0.02, y: 0.88, z: -0.1, turn: 0.2 }, () => {
        s.block(0.4, 0.07, 0.26, C.white);
        s.block(0.36, 0.015, 0.05, C.ink, { y: 0.07, z: -0.07 });
        s.block(0.16, 0.015, 0.09, C.slate, { x: -0.08, y: 0.07, z: 0.04 });
      });
    });
    s.put({ x: 0.5, y: 0.02, z: 0.3, turn: rnd() * 3 }, () => {
      s.block(0.34, 0.02, 0.26, C.bone);
      s.block(0.28, 0.01, 0.05, C.slate, { y: 0.02, z: -0.06 });
    });
  },
});

export const parkingMeter = model('parking-meter', {
  tags: ['street', 'clutter'],
  solid: { r: 0.15, h: 1.5 },
  tint: C.teal,
  build(s, { tint }) {
    s.cyl(0.16, 0.08, C.slate, { sides: 6 });
    s.cyl(0.055, 0.95, C.stone, { sides: 6 });
    s.at(0, 0.92, 0, () => {
      s.block(0.34, 0.3, 0.26, tint, { bevel: 0.03 });
      s.put({ y: 0.36 }, () =>
        s.at(0, 0, -0.12, () =>
          s.cyl(0.22, 0.24, tone(tint, 0.85), { axis: 'z', sides: 10, cap: C.white }),
        ),
      );
      s.at(0, 0.36, 0.13, () => {
        s.put({ roll: -0.7 }, () => s.panel(0.04, 0.14, C.red, { z: 0.01 }));
        s.disc(0.04, C.ink, { sides: 6, z: 0.015 });
      });
      s.panel(0.05, 0.12, C.ink, { x: -0.05, y: 0.08, z: 0.14 });
      s.panel(0.08, 0.08, C.yellow, { x: 0.08, y: 0.1, z: 0.14 });
    });
  },
});

export const roadCone = model('road-cone', {
  tags: ['street', 'barrier', 'traffic', 'track', 'clutter'],
  solid: { r: 0.22, h: 0.75 },
  tint: C.orange,
  // standing, tipped over
  variants: 2,
  build(s, { variant, tint }) {
    const cone = () => {
      s.block(0.5, 0.07, 0.5, C.coal, { bevel: 0.02, top: C.slate });
      s.lathe(
        [
          [0.19, 0.06],
          [0.155, 0.24],
          [0.12, 0.42],
          [0.09, 0.56],
          [0.05, 0.76],
        ],
        [tint, C.white, tint, C.white],
        { sides: 8, cap: tone(tint, 0.6) },
      );
    };
    if (variant === 0) cone();
    else s.put({ y: 0.24, z: -0.2, tilt: 1.32, roll: 0.2, turn: 0.7 }, cone);
  },
});

export const roadBarrier = model('road-barrier', {
  tags: ['street', 'barrier', 'traffic', 'light', 'track'],
  solid: { w: 1.9, d: 0.6, h: 1.1 },
  tint: C.red,
  build(s, { tint }) {
    s.mirror(() => {
      s.beam([0.78, 0, 0.3], [0.78, 1.05, 0.02], 0.09, C.steel);
      s.beam([0.78, 0, -0.3], [0.78, 1.05, -0.02], 0.09, C.steel);
      s.block(0.14, 0.08, 0.76, C.coal, { x: 0.78, top: C.slate });
    });
    s.at(0, 0.68, 0.09, () => stripes(s, 1.9, 0.28, 0.08, [C.white, tint], 5));
    s.at(0, 0.3, 0.2, () => stripes(s, 1.7, 0.18, 0.07, [C.white, tint], 5));
    s.mirror(() => {
      s.block(0.2, 0.08, 0.2, C.coal, { x: 0.78, y: 1.02 });
      s.at(0.78, 1.1, 0, () => s.cyl(0.11, 0.18, tone(C.orange, 0.5), { sides: 6 }));
    });
  },
  parts: ([1, -1] as const).map((k) => ({
    at: [0.78 * k, 1.09, 0],
    motion: { kind: 'blink', period: 1.2, on: 0.5, phase: k > 0 ? 0 : 0.5 },
    build: (s) => s.glow(() => s.cyl(0.13, 0.22, C.orange, { sides: 6, cap: C.yellow, top: 0.11 })),
  })),
});

/** the cross-section of a concrete barrier (z, y) */
const JERSEY: V2[] = [
  [-0.34, 0],
  [0.34, 0],
  [0.32, 0.14],
  [0.17, 0.36],
  [0.12, 0.9],
  [-0.12, 0.9],
  [-0.17, 0.36],
  [-0.32, 0.14],
];

export const concreteBarrier = model('concrete-barrier', {
  tags: ['street', 'barrier', 'cover', 'wall', 'track'],
  solid: { w: 2, d: 0.6, h: 0.9 },
  // plain, warning stripes, broken with graffiti; 2 m pieces
  variants: 3,
  build(s, { variant, rnd }) {
    const side = tone(C.concrete, 1.05);
    if (variant < 2) {
      profile(s, JERSEY, 2, C.concrete, side);
      if (variant === 1) s.at(0, 0.62, 0, () => stripes(s, 1.98, 0.26, 0.3, [C.yellow, C.ink], 6));
      else {
        s.block(1.9, 0.02, 0.16, C.silver, { y: 0.9 });
        s.put({ x: -0.3, y: 0.42, z: 0.165, tilt: -0.09 }, () => crack(s, 0.4, rnd));
      }
      for (const x of [-0.6, 0.6]) s.block(0.3, 0.1, 0.72, C.ink, { x, y: 0 });
      return;
    }
    // a bite out of the top, iron rods stick out
    s.at(-0.55, 0, 0, () => profile(s, JERSEY, 0.9, C.concrete, side));
    s.at(0.72, 0, 0, () => profile(s, JERSEY, 0.55, C.concrete, side));
    s.at(0.17, 0, 0, () =>
      profile(
        s,
        [
          [-0.33, 0],
          [0.33, 0],
          [0.31, 0.14],
          [0.17, 0.36],
          [0.05, 0.45],
          [-0.17, 0.33],
          [-0.31, 0.14],
        ],
        0.56,
        tone(C.concrete, 0.85),
        C.stone,
      ),
    );
    s.beam([-0.15, 0.7, 0.03], [0.2, 0.78, 0.05], 0.05, C.rust);
    s.beam([0.48, 0.6, -0.03], [0.15, 0.66, -0.06], 0.05, C.rust);
    s.put({ x: -0.52, y: 0.4, z: 0.175, tilt: -0.09 }, () =>
      s.pixels(['.###.', '#o#o#', '#####', '.#.#.'], 0.1, { '#': C.pink, o: C.ink }),
    );
    for (const [x, z, r] of [
      [0.2, 0.55, 0.16],
      [-0.1, 0.62, 0.1],
      [0.45, 0.5, 0.09],
    ])
      s.at(x, 0, z, () => s.rock(r, C.concrete, rnd, { sides: 5 }));
  },
});

export const manhole = model('manhole', {
  tags: ['street', 'ground', 'steam', 'hide', 'spawn', 'spooky'],
  // steaming, open with a lid beside it and somebody inside
  variants: 2,
  build(s, { variant }) {
    s.cyl(0.56, 0.05, C.slate, { sides: 14, cap: C.stone });
    const lid = () => {
      s.cyl(0.46, 0.05, C.slate, { sides: 14, cap: C.coal });
      flat(s, 0.06, () => {
        for (const [y, w] of [
          [-0.3, 0.44],
          [-0.13, 0.66],
          [0.05, 0.66],
          [0.22, 0.44],
        ])
          s.panel(w, 0.08, C.stone, { y });
      });
    };
    if (variant === 0) {
      s.at(0, 0.03, 0, lid);
      return;
    }
    flat(s, 0.06, () => s.disc(0.46, C.ink, { sides: 14 }));
    s.put({ x: 0.95, z: 0.15, y: 0.06, roll: 0.12, turn: 0.6 }, lid);
    // the top rungs of a ladder
    s.mirror(() => s.beam([0.14, 0.05, -0.36], [0.14, 0.32, -0.4], 0.06, C.steel));
    s.beam([-0.14, 0.22, -0.39], [0.14, 0.22, -0.39], 0.05, C.steel);
  },
  parts: [
    ...[0, 1, 2].map((i) =>
      riser(
        [(i - 1) * 0.16, 0.1, (i % 2) * 0.12 - 0.06],
        [0.12, 1.5, 0],
        3.4,
        i / 3,
        (s, { variant }) => {
          if (variant !== 0) return;
          s.ball(0.22, C.white, { sides: 6, rings: 4 });
          s.at(0.18, -0.08, 0.06, () => s.ball(0.15, C.silver, { sides: 6, rings: 4 }));
          s.at(-0.16, 0.08, -0.04, () => s.ball(0.13, C.silver, { sides: 6, rings: 4 }));
        },
      ),
    ),
    {
      at: [0, 0.04, 0.04],
      motion: [
        { kind: 'bob', height: 0.05, period: 2.4 },
        { kind: 'blink', period: 2.9, on: 0.92 },
      ],
      build(s, { variant }) {
        if (variant !== 1) return;
        s.glow(() =>
          s.mirror(() => s.at(0.14, 0.06, 0, () => s.ball(0.1, C.yellow, { sides: 7, rings: 4 }))),
        );
        s.mirror(() => s.at(0.14, 0.13, 0.05, () => s.ball(0.045, C.ink, { sides: 5, rings: 3 })));
      },
    },
  ],
});

export const streetSign = model('street-sign', {
  tags: ['street', 'sign', 'way', 'danger', 'traffic', 'zombie'],
  solid: { r: 0.12, h: 2.6 },
  // stop, one way, walkers, beware of zombies, street names
  variants: 5,
  build(s, { variant }) {
    s.cyl(0.14, 0.06, C.slate, { sides: 6 });
    s.cyl(0.05, variant === 4 ? 2.75 : 2.5, C.stone, { sides: 6 });
    const back = C.steel;
    /** a plate with a rim: an outline scaled down for the inner field */
    const plate = (line: V2[], rim: Color, face: Color) => {
      s.extrude(line, 0.05, rim, { back });
      s.at(0, 0, 0.034, () =>
        s.poly(
          line.map(([x, y]) => [x * 0.86, y * 0.86, 0]),
          rgb(face),
        ),
      );
    };
    const round = (n: number, r: number, phase = 0): V2[] =>
      Array.from({ length: n }, (_, i) => {
        const a = ((i + phase) / n) * Math.PI * 2;
        return [Math.cos(a) * r, Math.sin(a) * r];
      });
    s.at(0, 2.12, 0.08, () => {
      if (variant === 0) {
        plate(round(8, 0.46, 0.5), C.white, C.red);
        s.at(0, -0.12, 0.045, () => s.label('STOP', 0.047, C.white));
      } else if (variant === 1) {
        plate(
          [
            [-0.5, -0.3],
            [0.5, -0.3],
            [0.5, 0.3],
            [-0.5, 0.3],
          ],
          C.white,
          C.blue,
        );
        s.at(0, -0.17, 0.045, () =>
          s.pixels(['...#..', '...##.', '######', '...##.', '...#..'], 0.07, { '#': C.white }),
        );
      } else if (variant === 2) {
        plate(round(4, 0.6), C.white, C.blue);
        s.at(0, -0.26, 0.045, () =>
          s.pixels(
            ['..##..', '..##..', '......', '.####.', '#.##.#', '..##..', '.#..#.', '##..##'],
            0.068,
            { '#': C.white },
          ),
        );
      } else if (variant === 3) {
        plate(round(4, 0.62), C.ink, C.yellow);
        s.at(0, -0.24, 0.045, () =>
          s.pixels(['.####.', '######', '#o##o#', '######', '#o#o##', '.####.'], 0.08, {
            '#': C.ink,
            o: C.yellow,
          }),
        );
      }
    });
    if (variant === 4) {
      s.put({ y: 2.42, turn: 0.35 }, () => {
        s.block(1.5, 0.28, 0.06, C.leaf, { top: C.green });
        for (const a of [0, Math.PI])
          s.turn(a, () => s.at(0, 0.055, 0.04, () => s.label('ELM ROAD', 0.036, C.white)));
      });
      s.put({ y: 2.1, turn: 0.35 + Math.PI / 2 }, () => {
        s.block(1.2, 0.28, 0.06, C.leaf, { top: C.green });
        for (const a of [0, Math.PI])
          s.turn(a, () => s.at(0, 0.055, 0.04, () => s.label('MAIN', 0.036, C.white)));
      });
    }
  },
});

export const billboard = model('billboard', {
  tags: ['street', 'sign', 'light', 'night', 'landmark', 'advert'],
  solid: { w: 4.2, d: 0.5, h: 4.4 },
  // burger, "run", soda, torn
  variants: 4,
  build(s, { variant, rnd }) {
    s.mirror(() => {
      s.block(0.2, 2, 0.2, C.slate, { x: 1.4 });
      s.beam([1.4, 0.2, -0.75], [1.4, 1.9, -0.12], 0.12, C.coal);
      s.block(0.4, 0.12, 0.4, C.stone, { x: 1.4 });
    });
    s.block(4.4, 2.3, 0.24, C.dark, { y: 1.85, top: C.stone });
    // struts at the back, a catwalk with lamps in front
    for (const x of [-2, -0.7, 0.7, 2]) s.block(0.1, 2.1, 0.1, C.slate, { x, y: 1.95, z: -0.16 });
    for (const y of [2.2, 3.6]) s.block(4.2, 0.1, 0.08, C.coal, { y, z: -0.24, top: C.slate });
    s.block(4.4, 0.08, 0.5, C.slate, { y: 1.75, z: 0.35, top: C.stone });
    const art = (
      bg: Color,
      rows: string[],
      colors: Record<string, Color>,
      px: number,
      x: number,
    ) => {
      s.panel(4.1, 2, bg, { y: 2, z: 0.135 });
      s.at(x, 2 + (2 - rows.length * px) / 2, 0.15, () => s.pixels(rows, px, colors));
    };
    const words = (list: [string, number, number, Color][], px: number) => {
      for (const [w, x, y, c] of list) s.at(x, y, 0.152, () => s.label(w, px, c));
    };
    if (variant === 3) {
      s.panel(4.1, 2, C.bone, { y: 2, z: 0.135 });
      s.panel(1.3, 2, C.slate, { x: 1.4, y: 2, z: 0.142 });
      s.put({ x: 0.75, y: 2, z: 0.18, tilt: 0.12 }, () =>
        s.sheet(
          [
            [-0.35, 0, 0],
            [0.5, 0, 0.35],
            [0.4, 0.9, 0.3],
            [0, 1.5, 0],
          ],
          C.bone,
        ),
      );
      s.at(-0.75, 2.5, 0.15, () => s.label('HELP', 0.13, C.violet));
      s.panel(1.9, 0.1, C.violet, { x: -0.75, y: 2.25, z: 0.15 });
      s.at(0.9, 1.83, 0.4, () => weeds(s, rnd, 6, 0.5));
      return;
    }
    s.glow(() => {
      if (variant === 0) {
        art(
          C.navy,
          [
            '..bbbbbbb..',
            '.bbwbbwbbb.',
            'bbbbwbbbbwb',
            'ggggggggggg',
            'mmmmmmmmmmm',
            'yyyyryyyyry',
            '.bbbbbbbbb.',
          ],
          { b: C.orange, w: C.straw, g: C.green, m: C.dirt, y: C.yellow, r: C.red },
          0.18,
          -0.85,
        );
        words(
          [
            ['EAT', 1.2, 2.95, C.yellow],
            ['NOW', 1.2, 2.2, C.pink],
          ],
          0.12,
        );
      } else if (variant === 1) {
        art(
          C.purple,
          [
            '.gggggg.',
            'gggggggg',
            'gwwggwwg',
            'gwkggkwg',
            'gggggggg',
            'gkwkwkkg',
            'gkkkkkkg',
            '.gggggg.',
          ],
          { g: ZOMBIE, w: C.white, k: C.ink },
          0.21,
          -1,
        );
        words([['RUN!', 0.95, 2.65, C.yellow]], 0.13);
      } else {
        art(
          C.pink,
          ['.ssss.', 'cccccc', 'cwwccc', 'wwwwcc', 'ccwwww', 'cccwwc', 'cccccc', '.ssss.'],
          { s: C.white, c: C.cyan, w: C.blue },
          0.22,
          -1.1,
        );
        words(
          [
            ['SLURP', 0.8, 2.95, C.white],
            ['SODA', 0.8, 2.25, C.yellow],
          ],
          0.105,
        );
      }
    });
    for (const x of [-1.3, 0, 1.3]) {
      s.block(0.34, 0.12, 0.2, C.coal, { x, y: 1.83, z: 0.5 });
      s.glow(() => s.block(0.3, 0.04, 0.16, LAMP, { x, y: 1.95, z: 0.5 }));
    }
  },
});

export const rubble = model('rubble', {
  tags: ['ruin', 'stone', 'cover', 'abandoned', 'street'],
  solid: { r: 0.9, h: 0.8 },
  // concrete, bricks
  variants: 2,
  build(s, { variant, rnd, range }) {
    const c = variant ? C.brick : C.concrete;
    s.scaled([1.15, 0.6, 1], () => s.rock(0.85, tone(c, 0.62), rnd, { sides: 9, rough: 0.35 }));
    const big = variant ? 0 : 7;
    for (let i = 0; i < big; i++)
      s.put(
        {
          x: Math.sin(i * 1.7) * (0.35 + i * 0.1),
          y: 0.36 - i * 0.05,
          z: Math.cos(i * 1.7) * (0.3 + i * 0.09),
          turn: range(0, 3),
          tilt: range(-0.7, 0.7),
          roll: range(-0.6, 0.6),
        },
        () =>
          s.block(range(0.55, 0.85), 0.2, range(0.4, 0.6), tone(c, range(0.95, 1.15)), {
            top: tone(c, 1.25),
          }),
      );
    for (let i = 0; i < (variant ? 24 : 9); i++) {
      const a = i * 2.4;
      const r = 0.25 + (i / (variant ? 24 : 9)) * 1.05;
      s.put(
        {
          x: Math.sin(a) * r * 1.1,
          y: Math.max(0, 0.52 - r * 0.42),
          z: Math.cos(a) * r,
          turn: range(0, 3),
          tilt: range(-0.5, 0.5),
          roll: range(-0.4, 0.4),
        },
        () => s.block(0.42, 0.2, 0.22, tone(variant || i % 3 ? C.brick : C.stone, range(0.9, 1.3))),
      );
    }
    if (variant) return;
    for (const [x, z, a] of [
      [0.2, 0, 0.4],
      [-0.3, 0.2, -0.5],
      [0, -0.3, 0.1],
    ])
      s.pipe(
        [
          [x, 0.3, z],
          [x + a * 0.5, 0.85, z],
          [x + a * 1.4, 1.02, z + 0.1],
        ],
        0.035,
        C.rust,
        { sides: 4 },
      );
  },
});

// ------------------------------------------------------------------ walls, fences, defences

/** a fence post with a cap */
const post = (s: Sculpt, x: number, z: number, h = 2.1, c: Color = C.stone) =>
  s.at(x, 0, z, () => {
    s.cyl(0.07, h, c, { sides: 6 });
    s.at(0, h, 0, () => s.cyl(0.1, 0.07, C.silver, { sides: 6 }));
    s.cyl(0.14, 0.08, C.concrete, { sides: 6 });
  });

export const chainFence = model('chain-fence', {
  tags: ['fence', 'barrier', 'street', 'wall', 'gate'],
  solid: { w: 2, d: 0.16, h: 2.1 },
  // straight (2 m along x), corner (from the middle to +x and +z), cut open, gate
  variants: 4,
  build(s, { variant, rnd }) {
    const wire = C.silver;
    const field = (w: number, hole?: [number, number, number]) => {
      s.at(0, 0.12, 0, () => mesh(s, w, 1.8, wire, hole));
      s.beam([-w / 2, 1.96, 0], [w / 2, 1.96, 0], 0.08, C.steel);
      s.beam([-w / 2, 0.12, 0], [w / 2, 0.12, 0], 0.06, C.stone);
    };
    if (variant === 1) {
      post(s, 0, 0);
      post(s, 0.95, 0);
      post(s, 0, 0.95);
      s.at(0.5, 0, 0, () => field(0.9));
      s.put({ z: 0.5, turn: Math.PI / 2 }, () => field(0.9));
      return;
    }
    if (variant === 3) {
      // a double gate, one wing ajar, a chain hangs down
      post(s, -1, 0, 2.3, C.yellow);
      post(s, 1, 0, 2.3, C.yellow);
      const wing = () =>
        s.at(0.47, 0, 0, () => {
          s.at(0, 0.2, 0, () => mesh(s, 0.84, 1.66, wire));
          for (const y of [0.17, 1.04, 1.86]) s.beam([-0.42, y, 0], [0.42, y, 0], 0.08, C.steel);
          for (const x of [-0.42, 0.42]) s.beam([x, 0.13, 0], [x, 1.9, 0], 0.08, C.steel);
        });
      s.at(-0.96, 0, 0, wing);
      s.put({ x: 0.96, turn: Math.PI + 0.55 }, wing);
      s.at(-0.08, 1, 0.06, () => s.torus(0.1, 0.03, C.gold, { sides: 6, tube: 3, y: 0 }));
      s.block(0.5, 0.3, 0.04, C.yellow, { x: -0.5, y: 1.2, z: 0.05 });
      s.at(-0.5, 1.26, 0.08, () => s.pixels(['#.#', '.#.', '#.#'], 0.06, { '#': C.ink }));
      return;
    }
    post(s, -0.96, 0);
    if (variant === 0) {
      post(s, 0.96, 0);
      field(1.92);
      return;
    }
    // a hole to crawl through, the wire bent outwards, the post leans
    s.put({ x: 0.96, roll: -0.12 }, () => post(s, 0, 0));
    field(1.92, [0.15, 0.55, 0.68]);
    s.put({ x: -0.35, y: 0.95, z: 0.02, tilt: 0.9, roll: 0.3 }, () => mesh(s, 0.5, 0.5, wire));
    s.at(0.5, 0, 0.2, () => weeds(s, rnd, 6, 0.45));
  },
});

export const brickWall = model('brick-wall', {
  tags: ['wall', 'brick', 'cover', 'ruin', 'street'],
  solid: { w: 2, d: 0.4, h: 2 },
  tint: C.brick,
  // straight (2 m along x), corner (from the middle to +x and +z), broken, low stump
  variants: 4,
  build(s, { variant, tint, rnd }) {
    const cap = (w: number, x = 0, z = 0) =>
      s.block(w, 0.12, 0.46, C.stone, { x, y: 1.75, z, top: C.silver, bevel: 0.03 });
    if (variant === 0) {
      bricks(s, 2, 1.75, 0.34, tint, rnd);
      for (const x of [-0.5, 0.5]) cap(0.98, x);
      return;
    }
    if (variant === 1) {
      s.at(0.585, 0, 0, () => bricks(s, 0.83, 1.75, 0.34, tint, rnd));
      s.put({ z: 0.585, turn: Math.PI / 2 }, () => bricks(s, 0.83, 1.75, 0.34, tint, rnd));
      // a pillar at the corner
      s.block(0.46, 1.95, 0.46, tone(tint, 0.95));
      for (const y of [0, 0.62, 1.24]) s.block(0.5, 0.12, 0.5, C.stone, { y, top: C.steel });
      s.block(0.58, 0.14, 0.58, C.stone, { y: 1.95, top: C.silver, bevel: 0.04 });
      cap(0.76, 0.62);
      s.put({ z: 0.62, turn: Math.PI / 2 }, () => cap(0.76));
      return;
    }
    const top =
      variant === 2
        ? (x: number) => 1.75 - 1.45 * Math.exp(-(((x - 0.25) / 0.5) ** 2))
        : (x: number) => 0.66 + 0.36 * Math.sin(x * 3 + 1);
    bricks(s, 2, 1.75, 0.34, tint, rnd, top);
    if (variant === 2) s.put({ x: -0.72, roll: 0.02 }, () => cap(0.5));
    for (let i = 0; i < 6; i++)
      s.put(
        {
          x: 0.1 + (rnd() - 0.3) * 1.1,
          z: (i % 2 ? 1 : -1) * (0.35 + rnd() * 0.3),
          turn: rnd() * 3,
        },
        () => s.block(0.36, 0.17, 0.2, tone(tint, 0.85 + rnd() * 0.3)),
      );
    s.at(-0.7, 0, 0.25, () => weeds(s, rnd, 5, 0.4));
  },
});

export const barricade = model('barricade', {
  tags: ['barrier', 'wood', 'cover', 'survival', 'defence'],
  solid: { w: 2.2, d: 0.6, h: 1.4 },
  // planks, with a door and a table, smashed
  variants: 3,
  build(s, { variant, rnd }) {
    const woods = [C.wood, C.woodLight, C.dirt, C.straw];
    s.mirror(() => {
      s.beam([0.85, 0, 0.02], [0.8, variant === 2 ? 0.8 : 1.45, 0], 0.13, C.woodDark);
      s.beam([0.8, 1, -0.02], [0.95, 0, -0.6], 0.11, C.woodDark);
    });
    if (variant === 2) {
      plank(s, [-1.05, 0.3, 0.1], [0.3, 0.42, 0.1], 0.22, C.wood);
      plank(s, [0.25, 0.75, 0.12], [1.05, 0.55, 0.12], 0.2, C.woodLight);
      plank(s, [-0.9, 0.05, 0.5], [0.1, 0.05, 0.85], 0.2, C.dirt, false);
      plank(s, [0.3, 0.05, 0.75], [1, 0.05, 0.4], 0.2, C.straw, false);
      for (let i = 0; i < 6; i++)
        s.put({ x: rnd() * 1.6 - 0.8, y: 0.02, z: 0.3 + rnd() * 0.7, turn: rnd() * 3 }, () =>
          s.block(0.24, 0.04, 0.07, woods[i % 4]),
        );
      return;
    }
    if (variant === 1) {
      // somebody's front door, with its number
      s.put({ x: -0.35, y: 0.02, z: 0.12, roll: 0.08 }, () => {
        s.block(0.95, 1.6, 0.09, C.teal, { top: C.foam });
        for (const y of [0.2, 0.9]) s.block(0.6, 0.5, 0.03, tone(C.teal, 0.8), { y, z: 0.05 });
        s.at(0.36, 0.8, 0.09, () => s.ball(0.06, C.yellow, { sides: 6, rings: 4 }));
        s.at(0, 1.08, 0.07, () => s.label('13', 0.05, C.yellow));
      });
      // a table on its side
      s.put({ x: 0.55, y: 0.42, z: 0.26, tilt: Math.PI / 2 - 0.15 }, () => {
        s.block(1, 0.09, 0.8, C.woodLight);
        s.mirror(() => {
          for (const z of [-0.3, 0.3]) s.at(0.4, -0.45, z, () => s.block(0.1, 0.46, 0.1, C.wood));
        });
      });
      plank(s, [-1.1, 1.25, 0.24], [1.1, 1.05, 0.24], 0.2, C.dirt);
      return;
    }
    const rows: [number, number, number][] = [
      [0.22, 0.3, 0.1],
      [0.55, 0.46, 0.13],
      [0.78, 0.92, 0.1],
      [1.22, 1.12, 0.13],
    ];
    rows.forEach(([a, b, z], i) =>
      plank(s, [-1.05 - (i % 2) * 0.08, a, z], [1.08, b, z], 0.24, woods[i]),
    );
    plank(s, [-0.75, 0.12, 0.2], [0.55, 1.36, 0.2], 0.2, C.woodLight);
  },
});

/** a filled sack, 0.6 m long */
const sack = (s: Sculpt, c: Color) =>
  s.block(0.6, 0.24, 0.36, c, { bevel: 0.09, top: tone(c, 1.1) });

export const sandbagWall = model('sandbag-wall', {
  tags: ['cover', 'barrier', 'military', 'survival', 'defence'],
  solid: { w: 2, d: 0.7, h: 0.9 },
  // straight (2 m), a half circle to shoot from, low
  variants: 3,
  build(s, { variant, rnd }) {
    const c = () => tone(C.straw, 0.72 + rnd() * 0.16);
    const jig = () => (rnd() - 0.5) * 0.12;
    if (variant === 1) {
      for (let j = 0; j < 4; j++) {
        const n = 7 - (j === 3 ? 3 : 0);
        for (let i = 0; i < n; i++) {
          if (j === 2 && i === 3) continue;
          const a = -1.55 + ((i + (j % 2) * 0.5 + (j === 3 ? 1.5 : 0)) / 6.5) * 3.1;
          if (a > 1.6) continue;
          s.put({ turn: a }, () =>
            s.put({ y: j * 0.21, z: 1.15, turn: jig() }, () => sack(s, c())),
          );
        }
      }
      return;
    }
    const rows = variant === 0 ? 4 : 2;
    for (let j = 0; j < rows; j++) {
      const n = j % 2 ? 3 : 4;
      for (let i = 0; i < n; i++)
        for (const z of j < 2 ? [-0.18, 0.18] : [0])
          s.put({ x: (i - (n - 1) / 2) * 0.52, y: j * 0.21, z, turn: jig() }, () => sack(s, c()));
    }
  },
});

export const razorWire = model('razor-wire', {
  tags: ['barrier', 'military', 'survival', 'defence', 'trap'],
  solid: { w: 2, d: 0.8, h: 0.9 },
  build(s, { range }) {
    for (const x of [-0.92, 0.92]) {
      s.beam([x, 0, -0.42], [x, 0.98, 0.34], 0.09, C.woodDark);
      s.beam([x + 0.08, 0, 0.42], [x + 0.08, 0.98, -0.34], 0.09, C.wood);
    }
    s.beam([-1, 0.56, 0], [1.05, 0.56, 0], 0.07, C.woodDark);
    // the coil
    const [turns, seg] = [6, 9];
    const p = (i: number): [number, number, number] => {
      const a = (i / seg) * Math.PI * 2;
      return [-0.95 + (i / (turns * seg)) * 1.95, 0.44 + Math.cos(a) * 0.38, Math.sin(a) * 0.38];
    };
    for (let i = 0; i < turns * seg; i++) {
      s.beam(p(i), p(i + 1), 0.045, C.silver);
      if (i % 3) continue;
      const [x, y, z] = p(i);
      s.put({ x, y, z, turn: range(0, 3), roll: range(0, 3) }, () =>
        s.sheet(
          [
            [-0.11, 0, 0],
            [0, -0.03, 0],
            [0.11, 0, 0],
            [0, 0.03, 0],
          ],
          C.white,
          C.white,
        ),
      );
    }
  },
});

export const spikeTrap = model('spike-trap', {
  tags: ['trap', 'survival', 'defence', 'danger', 'floor'],
  build(s) {
    stripedFrame(s, 1.5, 0.12);
    s.block(1.2, 0.1, 1.2, C.slate, { top: C.stone });
    flat(s, 0.112, () => {
      for (const x of [-0.38, 0, 0.38])
        for (const y of [-0.38, 0, 0.38]) s.at(x, y, 0, () => s.disc(0.13, C.ink, { sides: 6 }));
    });
  },
  parts: [
    {
      at: [0, -0.28, 0],
      motion: { kind: 'slide', to: [0, 0.38, 0], period: 2.4 },
      build(s) {
        for (const x of [-0.38, 0, 0.38])
          for (const z of [-0.38, 0, 0.38])
            s.at(x, 0, z, () =>
              s.lathe(
                [
                  [0.09, 0],
                  [0.085, 0.14],
                  [0, 0.42],
                ],
                [C.stone, C.white],
                { sides: 5 },
              ),
            );
      },
    },
  ],
});

/** a square frame with warning stripes, w wide */
function stripedFrame(s: Sculpt, w: number, h: number) {
  for (let i = 0; i < 4; i++)
    s.turn((i * Math.PI) / 2, () =>
      s.at(0, 0, w / 2 - 0.08, () =>
        stripes(s, w - (i % 2 ? 0.32 : 0), h, 0.16, [C.yellow, C.ink], 5),
      ),
    );
}

export const tyreStack = model('tyre-stack', {
  tags: ['cover', 'track', 'street', 'garage', 'barrier'],
  solid: { r: 0.4, h: 0.9 },
  tint: C.red,
  // a stack, painted for a race track, scattered
  variants: 3,
  build(s, { variant, tint, rnd }) {
    if (variant === 2) {
      tyre(s, 0.38);
      s.put({ x: 0.52, y: 0.33, z: -0.1, roll: 1.25, turn: 0.4 }, () => tyre(s, 0.36, C.slate));
      s.at(-0.45, 0, 0.55, () => tyre(s, 0.34, C.slate));
      s.at(-0.45, 0.05, 0.55, () => weeds(s, rnd, 6, 0.5));
      return;
    }
    for (let i = 0; i < 4; i++)
      s.put({ x: (rnd() - 0.5) * 0.1, y: i * 0.225, z: (rnd() - 0.5) * 0.1, turn: rnd() }, () =>
        tyre(
          s,
          0.4,
          variant === 1 ? (i % 2 ? C.white : tone(tint, 0.95)) : i % 2 ? C.slate : C.coal,
        ),
      );
  },
});

export const pallet = model('pallet', {
  tags: ['wood', 'warehouse', 'clutter', 'cover'],
  solid: { w: 1.2, d: 1, h: 0.6 },
  // a stack, one, goods under a net
  variants: 3,
  build(s, { variant, rnd }) {
    const one = (k: number) => {
      const c = tone(C.woodLight, k);
      for (const x of [-0.5, 0, 0.5]) s.block(0.12, 0.1, 0.96, tone(C.wood, k), { x });
      for (let i = 0; i < 5; i++)
        s.block(1.2, 0.05, 0.15, tone(c, 0.94 + (i % 2) * 0.1), { y: 0.1, z: -0.41 + i * 0.205 });
    };
    if (variant === 1) return one(1);
    if (variant === 0) {
      for (let i = 0; i < 4; i++)
        s.put(
          { x: (rnd() - 0.5) * 0.08, y: i * 0.155, turn: (rnd() - 0.5) * (i === 3 ? 0.5 : 0.14) },
          () => one(0.9 + rnd() * 0.15),
        );
      return;
    }
    one(1);
    for (const [x, z, h, c] of [
      [-0.29, -0.23, 0.45, C.sand],
      [0.29, -0.23, 0.45, C.straw],
      [-0.29, 0.23, 0.45, C.straw],
      [0.29, 0.23, 0.32, C.sand],
    ] as const) {
      s.block(0.55, h, 0.44, tone(c, 0.85), { x, y: 0.15, z, top: c });
      s.block(0.1, 0.012, 0.44, C.orange, { x, y: 0.15 + h, z });
    }
    for (const x of [-0.3, 0.3]) s.block(0.06, 0.48, 1, C.teal, { x: x + 0.02, y: 0.14, z: 0 });
  },
});

export const fireBarrel = model('fire-barrel', {
  tags: ['fire', 'light', 'night', 'survival', 'street'],
  solid: { r: 0.42, h: 1 },
  build(s, { rnd }) {
    const c = mixColor(C.rust, C.coal, 0.25);
    s.lathe(
      [
        [0.36, 0],
        [0.36, 0.3],
        [0.39, 0.33],
        [0.36, 0.36],
        [0.36, 0.62],
        [0.39, 0.65],
        [0.36, 0.68],
        [0.37, 0.95],
      ],
      [tone(c, 0.85), C.rust, C.rust, c, C.rust, C.rust, tone(c, 0.8)],
      { sides: 12, cap: C.lava },
    );
    s.torus(0.36, 0.035, C.coal, { sides: 12, tube: 4, y: 0.95 });
    s.glow(() => {
      flat(s, 0.965, () => s.disc(0.31, C.lava, { sides: 10 }));
      s.ring(
        6,
        0.352,
        (i) => {
          if (i % 3 !== 2)
            s.panel(0.1, 0.13, i % 2 ? C.orange : C.yellow, { y: i % 2 ? 0.12 : 0.44, z: 0.012 });
        },
        0.26,
      );
    });
    // planks to burn
    s.beam([-0.3, 0.8, 0.1], [0.22, 1.3, -0.12], 0.1, C.woodDark);
    s.beam([0.26, 0.8, 0.12], [-0.12, 1.22, -0.2], 0.09, C.wood);
    s.at(0.6, 0, 0.25, () => s.rock(0.12, C.slate, rnd, { sides: 5 }));
  },
  parts: [
    flame([0, 0.94, -0.03], 0.85, C.lava, 0.9),
    flame([0.13, 0.94, 0.08], 0.6, C.orange, 0.7),
    flame([-0.14, 0.94, 0.06], 0.5, C.orange, 0.8),
    flame([0, 0.95, 0.14], 0.4, C.yellow, 0.6),
  ],
});

export const powerGenerator = model('power-generator', {
  tags: ['machine', 'survival', 'objective', 'light'],
  solid: { w: 1.6, d: 1, h: 1.2 },
  tint: C.yellow,
  build(s, { tint }) {
    s.mirror(() => s.block(0.12, 0.12, 1.06, C.coal, { x: 0.66, top: C.slate }));
    s.block(1.6, 0.86, 0.9, tint, { y: 0.12, bevel: 0.08, top: tone(tint, 1.15) });
    s.block(1.62, 0.1, 0.92, C.dark, { y: 0.2 });
    // the control panel
    s.panel(0.62, 0.42, C.dark, { x: 0.38, y: 0.42, z: 0.462 });
    s.disc(0.12, C.white, { sides: 8, x: 0.24, y: 0.68, z: 0.475 });
    s.put({ x: 0.24, y: 0.68, z: 0.485, roll: -0.6 }, () => s.panel(0.03, 0.1, C.red));
    s.glow(() => s.disc(0.05, C.green, { sides: 6, x: 0.46, y: 0.72, z: 0.475 }));
    s.block(0.12, 0.06, 0.05, C.silver, { x: 0.52, y: 0.5, z: 0.48 });
    // cooling slots, a lightning bolt
    for (let i = 0; i < 4; i++)
      s.panel(0.5, 0.05, C.dark, { x: -0.4, y: 0.42 + i * 0.1, z: 0.462 });
    // on top: the fan's grille, exhaust, tank cap, a handle, a bolt
    s.at(-0.38, 0.98, -0.02, () => {
      s.cyl(0.34, 0.06, C.coal, { sides: 10, cap: C.ink });
      s.torus(0.33, 0.035, C.slate, { sides: 10, tube: 4, y: 0.06 });
    });
    s.at(0.62, 0.95, -0.28, () => {
      s.cyl(0.07, 0.42, C.steel, { sides: 6, cap: C.ink });
    });
    s.at(0.24, 0.965, 0, () =>
      flat(s, 0.025, () =>
        s.pixels(['...##', '..##.', '.##..', '#####', '..##.', '.##..', '##...'], 0.08, {
          '#': C.ink,
        }),
      ),
    );
    // the cable
    s.pipe(
      [
        [-0.8, 0.3, 0.1],
        [-1, 0.06, 0.25],
        [-0.95, 0.05, 0.6],
        [-0.6, 0.05, 0.75],
      ],
      0.045,
      C.ink,
      { sides: 5 },
    );
    s.block(0.2, 0.12, 0.14, C.orange, { x: -0.5, z: 0.77 });
  },
  parts: [
    {
      at: [-0.38, 1.06, -0.02],
      motion: { kind: 'spin', speed: 9 },
      build(s) {
        s.ring(3, 0, () => s.block(0.12, 0.03, 0.26, C.silver, { z: 0.14 }));
        s.cyl(0.07, 0.05, C.red, { sides: 6 });
      },
    },
    ...[0, 1].map((i) =>
      riser([0.62, 1.42, -0.28], [0.15, 0.7, 0], 1.5, i / 2, (s) =>
        s.ball(0.1, C.stone, { sides: 6, rings: 4 }),
      ),
    ),
  ],
});

export const workLight = model('work-light', {
  tags: ['light', 'lamp', 'night', 'survival', 'building site'],
  solid: { r: 0.45, h: 2.2 },
  build(s) {
    s.ring(3, 0, () => s.beam([0, 0.75, 0.03], [0, 0, 0.55], 0.07, C.yellow));
    s.cyl(0.05, 1.75, C.slate, { sides: 6 });
    s.at(0, 0.7, 0, () => s.cyl(0.09, 0.12, C.coal, { sides: 6 }));
    s.block(1.15, 0.08, 0.08, C.yellow, { y: 1.72 });
    s.mirror(() =>
      s.put({ x: 0.36, y: 1.95, z: 0.05, turn: 0.18, tilt: 0.3 }, () => {
        s.block(0.6, 0.42, 0.2, C.yellow, { y: -0.21, top: C.straw });
        s.block(0.5, 0.05, 0.1, C.coal, { y: 0.2, z: 0 });
        s.glow(() => s.block(0.5, 0.32, 0.05, 0xfffbe0, { y: -0.16, z: 0.11 }));
      }),
    );
    s.pipe(
      [
        [0, 1, -0.03],
        [0.1, 0.4, -0.25],
        [0.25, 0.04, -0.4],
        [0.6, 0.04, -0.35],
      ],
      0.035,
      C.ink,
      { sides: 4 },
    );
  },
});

export const ammoCrate = model('ammo-crate', {
  tags: ['loot', 'military', 'survival', 'reward', 'box'],
  solid: { w: 1.1, d: 0.7, h: 0.6 },
  tint: C.olive,
  // closed, open
  variants: 2,
  build(s, { variant, tint }) {
    const light = tone(tint, 1.35);
    s.block(1.1, 0.44, 0.66, tint, { top: C.ink });
    s.mirror(() => {
      s.block(0.09, 0.46, 0.7, light, { x: 0.36 });
      s.block(0.1, 0.07, 0.32, C.straw, { x: 0.58, y: 0.26 });
    });
    const shells = ['.#.#.#.', '.#.#.#.', 'o#o#o#o'];
    s.at(0, 0.12, 0.34, () => s.pixels(shells, 0.07, { '#': C.yellow, o: C.gold }));
    const lid = () => {
      s.block(1.14, 0.12, 0.7, tone(tint, 1.12), { z: 0.35, top: light });
      s.mirror(() => s.block(0.1, 0.14, 0.72, light, { x: 0.36, z: 0.35, top: tone(light, 1.15) }));
      s.at(0, 0, 0.35, () =>
        flat(s, 0.128, () =>
          s.at(0, -0.14, 0, () =>
            s.pixels(['#.#.#', '#.#.#', '#.#.#', 'o.o.o'], 0.075, { '#': C.yellow, o: C.gold }),
          ),
        ),
      );
    };
    s.put({ y: 0.44, z: -0.35, tilt: variant ? -1.9 : 0 }, lid);
    if (!variant) {
      s.block(0.16, 0.14, 0.06, C.silver, { y: 0.38, z: 0.35 });
      return;
    }
    // full of big brass shells
    for (let i = 0; i < 7; i++)
      for (const z of [-0.14, 0.12])
        s.at(-0.43 + i * 0.143, 0.36, z, () =>
          s.lathe(
            [
              [0.055, 0],
              [0.055, 0.16],
              [0.02, 0.27],
            ],
            [C.yellow, C.red],
            { sides: 5, cap: C.coral },
          ),
        );
  },
});

export const medTent = model('med-tent', {
  tags: ['tent', 'survival', 'military', 'health', 'building', 'landmark'],
  solid: { w: 3.8, d: 4, h: 2.6 },
  build(s) {
    const [w, d, eave, top] = [3.8, 4, 1.35, 2.6];
    const [x, z] = [w / 2, d / 2];
    const cloth = C.white;
    s.mirror(() => {
      // wall and roof, the seams darker
      s.sheet(
        [
          [x, 0, z],
          [x, 0, -z],
          [x, eave, -z],
          [x, eave, z],
        ],
        C.bone,
      );
      s.sheet(
        [
          [x + 0.12, eave - 0.08, z + 0.12],
          [x + 0.12, eave - 0.08, -z - 0.12],
          [0, top, -z - 0.12],
          [0, top, z + 0.12],
        ],
        cloth,
        C.bone,
      );
      for (const q of [z + 0.1, -z - 0.1])
        s.beam([x + 0.12, eave - 0.07, q], [0, top + 0.03, q], 0.1, C.steel, 0.1);
      // the plus on the roof
      s.put(
        {
          x: x / 2 + 0.06,
          y: (eave + top) / 2 + 0.0,
          z: 0.98,
          roll: -Math.atan2(top - eave + 0.08, x + 0.12),
        },
        () =>
          flat(s, 0.05, () =>
            s.at(0, 0.98 - 0.56, 0, () =>
              s.pixels(['.##.', '####', '####', '.##.'], 0.28, { '#': C.teal }),
            ),
          ),
      );
      // ropes and pegs
      for (const q of [z, -z]) {
        s.beam([x + 0.1, eave, q], [x + 0.65, 0.05, q], 0.05, C.straw);
        s.block(0.1, 0.16, 0.1, C.woodDark, { x: x + 0.65, z: q });
      }
    });
    // gables; the front stands open
    s.sheet(
      [
        [x, 0, -z],
        [-x, 0, -z],
        [-x, eave, -z],
        [0, top, -z],
        [x, eave, -z],
      ],
      C.bone,
    );
    s.mirror(() => {
      s.sheet(
        [
          [x, 0, z],
          [x, eave, z],
          [0, top, z],
          [0.45, 1.5, z],
          [0.7, 0, z],
        ].reverse(),
        C.bone,
      );
      s.poly(
        [
          [0.45, 1.5, z + 0.02],
          [0.7, 0, z + 0.02],
          [1.1, 0, z + 0.25],
          [0.8, 1.45, z + 0.06],
        ],
        tone(cloth, 0.98),
      );
    });
    s.block(3.5, 0.05, 3.8, C.stone, { top: C.steel });
    // inside: a stretcher, a crate; a lamp above the door
    s.block(0.75, 0.4, 1.8, C.olive, { y: 0.1, z: 0.6, top: C.teal });
    s.block(0.6, 0.12, 0.36, C.white, { y: 0.5, z: -0.1 });
    s.block(0.12, 0.12, 0.1, C.coal, { y: 2.16, z: z + 0.08 });
    s.glow(() => s.block(0.26, 0.22, 0.2, LAMP, { y: 1.94, z: z + 0.14, bevel: 0.05 }));
  },
});

export const guardTower = model('guard-tower', {
  tags: ['tower', 'survival', 'military', 'light', 'landmark', 'lookout'],
  solid: { w: 2.2, d: 2.2, h: 5.2 },
  build(s) {
    const h = 2.9;
    s.ring(4, 0, () => {
      s.beam([1.05, 0, 1.05], [0.85, h, 0.85], 0.17, C.wood);
      s.beam([-0.98, 0.7, 0.99], [0.88, 2.4, 0.9], 0.1, C.woodDark);
    });
    s.block(2.4, 0.16, 2.4, C.woodDark, { y: h });
    for (let i = 0; i < 6; i++)
      s.block(0.36, 0.05, 2.36, tone(C.woodLight, 0.9 + (i % 2) * 0.14), {
        x: -1 + i * 0.4,
        y: h + 0.15,
      });
    s.at(0, h + 0.2, 0, () => {
      s.ring(4, 0, (i) => {
        s.block(0.14, 1.85, 0.14, C.wood, { x: 1.05, z: 1.05 });
        if (i === 0) {
          // the front has a gap for the ladder
          s.block(1.1, 0.7, 0.08, C.steel, { x: 0.5, z: 1.12, top: C.white });
          return;
        }
        for (let k = 0; k < 4; k++)
          s.block(0.5, 0.7 + (k % 2) * 0.07, 0.08, k % 2 ? C.steel : C.stone, {
            x: -0.78 + k * 0.52,
            z: 1.12,
            top: C.white,
          });
      });
      // the roof: corrugated iron, patched
      s.put({ y: 1.95, tilt: 0.14 }, () => {
        for (let i = 0; i < 7; i++)
          s.block(
            0.38,
            0.08,
            2.9,
            [C.steel, C.stone, C.rust, C.steel, C.stone, C.steel, C.stone][i],
            {
              x: -1.14 + i * 0.38,
              y: (i % 2) * 0.05,
              top: tone([C.steel, C.stone, C.rust, C.steel, C.stone, C.steel, C.stone][i], 1.2),
            },
          );
        s.put({ x: 0.55, y: 0.13, z: 0.6, turn: 0.2 }, () => s.block(0.9, 0.05, 0.8, C.teal));
      });
    });
    // the ladder
    for (const x of [-0.82, -0.3]) s.beam([x, 0, 1.75], [x, h + 0.75, 1.26], 0.09, C.woodLight);
    for (let i = 0; i < 7; i++)
      s.beam(
        [-0.82, 0.35 + i * 0.42, 1.7 - i * 0.056],
        [-0.3, 0.35 + i * 0.42, 1.7 - i * 0.056],
        0.07,
        C.wood,
      );
    s.block(0.3, 0.12, 0.3, C.coal, { x: 0.6, y: h + 0.9, z: 1.12 });
  },
  parts: [
    {
      // the searchlight sweeps the street
      at: [0.6, 4.15, 1.14],
      motion: { kind: 'sway', axis: 'y', angle: 0.8, period: 7 },
      build(s) {
        s.block(0.08, 0.18, 0.08, C.coal, { y: -0.16 });
        s.put({ y: 0.14, tilt: 0.3 }, () => {
          s.at(0, 0, -0.18, () => s.cyl(0.2, 0.42, C.slate, { axis: 'z', sides: 8, top: 0.27 }));
          s.glow(() => {
            s.disc(0.24, 0xfffbe0, { sides: 8, z: 0.255 });
          });
        });
      },
    },
  ],
});

// --------------------------------------------------------------------------------- houses

/** a flat roof with a parapet on a w × d house, h high; the roof's floor ends up at h − 0.3 */
function flatRoof(s: Sculpt, w: number, d: number, h: number, rim: Color, floor: Color) {
  s.at(0, h - 0.34, 0, () => {
    flat(s, 0.04, () => s.panel(w - 0.2, d - 0.2, floor, { y: -(d - 0.2) / 2 }));
    for (const z of [-1, 1])
      s.block(w + 0.12, 0.42, 0.26, rim, { z: z * (d / 2 - 0.07), top: tone(rim, 1.2) });
    for (const x of [-1, 1])
      s.block(0.26, 0.42, d - 0.4, rim, { x: x * (w / 2 - 0.07), top: tone(rim, 1.2) });
  });
}

/** the four walls of a house without a lid (the roof is `flatRoof`) */
const walls = (s: Sculpt, w: number, d: number, h: number, c: Color) =>
  s.block(w, h - 0.32, d, c, { top: C.coal });

export const cornerShop = model('corner-shop', {
  tags: ['building', 'house', 'shop', 'street', 'loot', 'abandoned'],
  solid: { w: 5.6, d: 5, h: 3.7 },
  tint: C.red,
  // groceries, tools, given up
  variants: 3,
  build(s, { variant, tint, rnd }) {
    const [w, d, h] = [5.6, 5, 3.7];
    const old = variant === 2;
    const wall: Color = old ? mixColor(C.concrete, C.dirt, 0.25) : variant ? C.lilac : C.bone;
    walls(s, w, d, h, wall);
    s.block(w + 0.06, 0.35, d + 0.06, C.slate);
    flatRoof(s, w, d, h, old ? C.stone : C.silver, old ? C.slate : C.stone);
    s.at(0, 0, d / 2, () => {
      // the shop window
      s.block(3.3, 1.75, 0.1, C.coal, { x: -0.85, y: 0.4, z: 0.03 });
      if (old) {
        s.panel(3.1, 1.55, C.ink, { x: -0.85, y: 0.5, z: 0.09 });
        s.at(-0.85, 0.5, 0.05, () => boarded(s, 3.1, 1.5, rnd, 4));
      } else {
        s.glow(() => s.panel(3.1, 1.55, LAMP, { x: -0.85, y: 0.5, z: 0.09 }));
        for (const x of [-1.62, -0.08]) s.block(0.08, 1.6, 0.06, C.coal, { x, y: 0.48, z: 0.1 });
        // what is on offer
        const goods = variant
          ? [C.steel, C.yellow, C.red, C.stone, C.orange, C.blue]
          : [C.red, C.orange, C.green, C.yellow, C.violet, C.leaf];
        goods.forEach((c, i) => {
          const x = -2.15 + i * 0.52;
          s.block(0.44, 0.14, 0.2, C.woodLight, { x, y: 0.5, z: 0.2 });
          if (variant) s.block(0.14, 0.4 + (i % 2) * 0.2, 0.1, c, { x, y: 0.64, z: 0.2 });
          else
            for (const [dx, dy] of [
              [-0.11, 0.06],
              [0.11, 0.06],
              [0, 0.2],
            ])
              s.at(x + dx, 0.66 + dy, 0.2, () => s.ball(0.12, c, { sides: 6, rings: 4 }));
        });
      }
      // the door
      s.block(1.05, 2.15, 0.12, old ? C.woodDark : C.white, { x: 1.75, y: 0.1, z: 0.03 });
      s.panel(0.8, 1.5, old ? C.ink : tone(GLASS, 1.4), { x: 1.75, y: 0.55, z: 0.1 });
      s.at(1.75, 0.5, 0.04, () => {
        if (old) boarded(s, 0.9, 1.6, rnd, 3);
        else s.block(0.08, 0.3, 0.1, C.yellow, { x: -0.3, y: 0.4, z: 0.1 });
      });
      s.block(1.2, 0.1, 0.5, C.stone, { x: 1.75, z: 0.2 });
      // the awning, striped
      const n = 12;
      for (let i = 0; i < n; i++) {
        if (old && (i === 4 || i === 5 || i === 9)) continue;
        const hang = old ? 0.55 + (i % 3) * 0.12 : 0.42;
        s.put({ x: -w / 2 + 0.24 + i * ((w - 0.48) / (n - 1)), y: 2.62, z: 0, tilt: hang }, () => {
          const c = i % 2 ? C.white : tint;
          s.block(0.47, 0.07, 1.15, old ? mixColor(c, C.dirt, 0.35) : c, { z: 0.57 });
          s.block(0.47, 0.24, 0.06, old ? mixColor(c, C.dirt, 0.45) : tone(c, 0.9), {
            y: -0.2,
            z: 1.12,
          });
        });
      }
      // the sign above it
      s.put({ y: 2.78, z: 0.1, roll: old ? -0.05 : 0 }, () => {
        s.block(3.4, 0.72, 0.18, C.dark, { top: C.slate });
        const text = () =>
          s.at(0, 0.1, 0.1, () =>
            s.label(
              ['FOOD', 'TOOLS', 'GONE'][variant],
              0.105,
              old ? C.slate : [C.yellow, C.teal][variant],
            ),
          );
        if (old) text();
        else s.glow(text);
      });
    });
    // side windows
    for (const k of [-1, 1])
      s.put({ x: (k * w) / 2, turn: (k * Math.PI) / 2 }, () => {
        for (const x of [-1.2, 1.2])
          s.at(x, 1.3, 0, () =>
            old ? boarded(s, 1, 0.9, rnd, 3) : pane(s, 1, 0.9, { lit: x > 0 }),
          );
      });
    // the back door, a lamp, a window
    s.put({ z: -d / 2, turn: Math.PI }, () => {
      s.block(1.1, 2.1, 0.1, C.slate, { x: -1.5, z: 0.03 });
      s.panel(0.9, 1.9, old ? C.woodDark : C.teal, { x: -1.5, y: 0.08, z: 0.09 });
      s.at(1.3, 1.5, 0, () => (old ? boarded(s, 1.4, 0.8, rnd, 3) : pane(s, 1.4, 0.8)));
      s.block(1.3, 0.14, 0.6, C.stone, { x: -1.5, z: 0.25, top: C.steel });
      if (!old) s.glow(() => s.block(0.3, 0.14, 0.16, LAMP, { x: -1.5, y: 2.3, z: 0.1 }));
    });
    // the roof
    s.at(0, h - 0.29, 0, () => {
      if (old) {
        // someone waited here for help
        s.at(0.35, 0, 0.1, () => flat(s, 0.03, () => s.label('SOS', 0.27, C.white)));
        s.at(-1.9, 0, 1.2, () => weeds(s, rnd, 7, 0.6));
        s.put({ x: -1.7, z: -1.3, turn: 0.3 }, () => {
          s.block(1.5, 0.12, 0.7, C.orange, { bevel: 0.04 });
          s.block(0.35, 0.12, 0.6, C.white, { x: -0.52, y: 0.08, bevel: 0.04 });
        });
        s.at(1.7, 0, -1.6, () => s.cyl(0.2, 0.36, C.red, { sides: 8, cap: C.coal }));
        return;
      }
      s.at(-1.5, 0, -0.9, () => aircon(s, 1.4));
      s.at(1.4, 0, 0.6, () => {
        s.block(1.7, 0.3, 1.2, C.slate, { top: C.dark });
        s.glow(() => {
          for (const x of [-0.4, 0.4]) flat(s, 0.32, () => s.panel(0.68, 1, LAMP, { x, y: -0.5 }));
        });
      });
      s.at(1.6, 0, -1.3, () => {
        s.cyl(0.18, 0.6, C.steel, { sides: 8 });
        s.at(0, 0.6, 0, () => s.cyl(0.3, 0.16, C.silver, { sides: 8, top: 0.08 }));
      });
      s.put({ x: -1.6, y: 0, z: 1.1 }, () =>
        flat(s, 0.02, () => s.panel(1.2, 0.8, tone(C.stone, 0.86), { y: -0.4 })),
      );
    });
  },
});

export const diner = model('diner', {
  tags: ['building', 'landmark', 'shop', 'light', 'night', 'retro', 'street'],
  solid: { w: 8, d: 4.6, h: 3.4 },
  tint: C.red,
  build(s, { tint }) {
    const [w, d] = [8, 4.6];
    /** a rounded floor plan */
    const plan = (gw: number, gd: number, r: number): V2[] =>
      [
        [1, 1],
        [-1, 1],
        [-1, -1],
        [1, -1],
      ].flatMap(([sx, sz], q) =>
        [0, 1, 2, 3].map((i): V2 => {
          const a = ((q + i / 3) * Math.PI) / 2;
          return [sx * (gw / 2 - r) + Math.cos(a) * r, sz * (gd / 2 - r) + Math.sin(a) * r];
        }),
      );
    const layer = (y: number, h: number, grow: number, c: Color, top: Color = c) =>
      s.at(0, y, 0, () => prism(s, plan(w + grow, d + grow, 0.9 + grow / 2), h, c, top));
    layer(0, 0.25, 0.1, C.slate);
    layer(0.25, 0.8, 0, C.silver);
    layer(0.45, 0.14, 0.06, tint);
    layer(0.75, 0.14, 0.06, tint);
    // one long lit window around three sides
    s.glow(() => layer(1.05, 1.05, -0.06, LAMP));
    for (let i = 0; i < 8; i++) {
      const x = -3.05 + i * 0.87;
      if (Math.abs(x - 0.4) > 0.6) s.block(0.1, 1.05, 0.08, C.steel, { x, y: 1.05, z: d / 2 });
      s.block(0.1, 1.05, 0.08, C.steel, { x, y: 1.05, z: -d / 2 });
    }
    s.mirror(() => {
      for (const z of [-0.9, 0, 0.9]) s.block(0.08, 1.05, 0.1, C.steel, { x: w / 2, y: 1.05, z });
      s.block(0.16, 1.05, 0.16, C.steel, { x: w / 2 - 0.27, y: 1.05, z: d / 2 - 0.27 });
      s.block(0.16, 1.05, 0.16, C.steel, { x: w / 2 - 0.27, y: 1.05, z: -d / 2 + 0.27 });
    });
    // guests: heads behind the window
    for (const [x, c] of [
      [-2.6, C.violet],
      [-1.75, ZOMBIE],
      [2.2, C.teal],
    ] as const) {
      s.block(0.42, 0.3, 0.04, c, { x, y: 1.05, z: d / 2 - 0.02 });
      s.block(0.28, 0.3, 0.05, c === ZOMBIE ? c : C.skin, { x, y: 1.38, z: d / 2 - 0.02 });
    }
    layer(2.1, 0.3, 0.16, C.silver);
    layer(2.4, 0.3, 0.3, tint, tone(tint, 0.8));
    s.at(0, 2.7, 0, () => prism(s, plan(w - 0.4, d - 0.4, 0.8), 0.08, C.white, C.bone));
    // the door with its steps
    s.at(0.4, 0, d / 2, () => {
      s.block(1.1, 2.1, 0.3, C.silver, { y: 0.15, z: 0.05 });
      s.panel(0.76, 1.6, tone(GLASS, 1.5), { y: 0.4, z: 0.215 });
      s.disc(0.17, C.white, { sides: 8, y: 1.5, z: 0.225 });
      s.block(0.08, 0.4, 0.1, C.yellow, { x: -0.28, y: 0.8, z: 0.23 });
      s.block(1.4, 0.14, 0.7, C.stone, { z: 0.4, top: C.steel });
    });
    // big letters on the edge of the roof
    s.at(-1.1, 2.72, d / 2 - 0.35, () => {
      for (const x of [-1.9, 0, 1.9]) s.block(0.08, 0.5, 0.08, C.coal, { x, z: -0.1 });
      s.glow(() => s.at(0, 0.22, 0, () => s.label('DINER', 0.2, C.pink, { d: 0.14 })));
    });
    // a giant cup of coffee, the thing to meet at
    s.at(2.3, 2.76, -0.35, () => {
      s.cyl(1.25, 0.14, C.white, { sides: 14, top: 1.35, cap: C.silver });
      s.lathe(
        [
          [0.55, 0.14],
          [0.95, 0.6],
          [1.02, 1.3],
        ],
        [C.teal, C.white],
        { sides: 12, cap: C.dirt },
      );
      s.torus(0.98, 0.07, C.white, { sides: 12, tube: 4, y: 1.3 });
      s.put({ x: 1.1, y: 0.85, tilt: Math.PI / 2 }, () =>
        s.torus(0.34, 0.09, C.white, { sides: 8, tube: 4, y: 0 }),
      );
      flat(s, 1.33, () =>
        s.at(0, -0.42, 0, () =>
          s.pixels(['.#.#.', '#####', '#####', '.###.', '..#..'], 0.17, { '#': C.sand }),
        ),
      );
    });
    s.at(-2.6, 2.78, -1, () => aircon(s, 1.2));
    s.at(-0.6, 2.78, -1.2, () => s.cyl(0.2, 0.5, C.steel, { sides: 8, cap: C.ink }));
  },
  parts: [0, 1, 2].map((i) =>
    riser([2.1 + i * 0.25, 4.3, -0.5 + i * 0.12], [0.2, 1.3, 0], 3, i / 3, (s) =>
      s.ball(0.2, C.white, { sides: 6, rings: 4 }),
    ),
  ),
});

/** a petrol pump, 1.7 m; its two sides are +z and −z */
function pump(s: Sculpt, tint: Color, dead = false) {
  s.block(0.9, 0.14, 0.7, C.stone, { top: C.steel });
  s.block(0.7, 1.4, 0.44, tint, { y: 0.14, bevel: 0.06, top: tone(tint, 1.2) });
  s.block(0.72, 0.12, 0.46, C.white, { y: 0.7 });
  for (const a of [0, Math.PI])
    s.turn(a, () => {
      s.panel(0.5, 0.36, C.dark, { y: 1, z: 0.23 });
      const digits = () => {
        s.at(0, 1.18, 0.24, () => s.label(dead ? '---' : '042', 0.035, dead ? C.slate : C.green));
        s.panel(0.3, 0.06, dead ? C.slate : C.orange, { y: 1.06, z: 0.24 });
      };
      if (dead) digits();
      else s.glow(digits);
    });
  // the nozzle and its hose
  s.block(0.12, 0.34, 0.16, C.ink, { x: 0.4, y: 0.85 });
  s.pipe(
    [
      [0.42, 0.9, 0.05],
      [0.62, 0.55, 0.12],
      [0.6, 0.25, 0.16],
      [0.4, 0.3, 0.18],
    ],
    0.045,
    C.ink,
    { sides: 5 },
  );
}

export const gasPump = model('gas-pump', {
  tags: ['street', 'garage', 'cover', 'explosive', 'light'],
  solid: { w: 0.9, d: 0.7, h: 1.6 },
  tint: C.red,
  // working, dead
  variants: 2,
  build(s, { tint, variant }) {
    pump(s, variant ? mixColor(tint, C.rust, 0.5) : tint, variant === 1);
  },
});

export const gasStation = model('gas-station', {
  tags: ['building', 'landmark', 'garage', 'light', 'night', 'street', 'abandoned'],
  solid: { w: 1.2, d: 4.4, h: 3.6 },
  tint: C.red,
  // open, abandoned
  variants: 2,
  build(s, { variant, tint, rnd }) {
    const old = variant === 1;
    const paint: Color = old ? mixColor(tint, C.rust, 0.45) : tint;
    // the island with two pumps, the pillars
    s.block(1.3, 0.16, 5, C.stone, { top: C.steel, bevel: 0.04 });
    for (const z of [-0.95, 0.95])
      s.put({ z, y: 0.15, turn: Math.PI / 2 }, () => pump(s, paint, old));
    for (const z of [-2.1, 2.1]) {
      s.block(0.32, 3, 0.32, C.silver, { y: 0.15, z });
      s.block(0.4, 0.8, 0.4, C.yellow, { y: 0.15, z });
      s.block(0.42, 0.14, 0.42, C.ink, { y: 0.45, z });
    }
    // the canopy
    s.put({ y: old ? 2.95 : 3.05, roll: old ? 0.06 : 0 }, () => {
      const [w, d] = [6.4, 6];
      s.block(w, 0.55, d, C.white, { top: old ? C.stone : C.silver });
      s.block(w + 0.06, 0.24, d + 0.06, paint, { y: 0.16, top: paint });
      for (const z of [-1, 1])
        s.block(w + 0.08, 0.14, 0.22, C.white, { y: 0.52, z: z * (d / 2 - 0.08) });
      for (const x of [-1, 1])
        s.block(0.22, 0.14, d - 0.3, C.white, { y: 0.52, x: x * (w / 2 - 0.08) });
      flat(s, 0.565, () => {
        s.panel(w - 0.8, 0.3, paint, { y: 2.1 });
        s.panel(w - 0.8, 0.3, paint, { y: -2.4 });
        s.at(0, -0.95, 0.01, () => s.label('GAS', 0.38, paint));
      });
      const sign = () =>
        s.at(0, 0.05, d / 2 + 0.06, () => s.label('GAS', 0.09, old ? C.slate : C.yellow));
      if (old) sign();
      else {
        s.glow(() => {
          for (const a of [0, Math.PI])
            s.turn(a, () => s.at(0, 0.05, d / 2 + 0.06, () => s.label('GAS', 0.09, C.yellow)));
          // lamps below
          for (const x of [-1.8, 1.8])
            for (const z of [-1.6, 1.6]) s.block(0.9, 0.05, 0.4, LAMP, { x, y: -0.05, z });
        });
        return;
      }
      s.at(2.1, 0, 1.7, () => blob(s, 0.75, C.ink, rnd, { y: 0.58 }));
      for (const [x, z] of [
        [2.3, 1.4],
        [-2.4, -1.6],
        [-2.2, 1.9],
      ])
        s.at(x, 0.55, z, () => weeds(s, rnd, 7, 0.6));
    });
    if (old) {
      s.at(0.9, 0, 1.6, () => weeds(s, rnd, 7, 0.6));
      s.at(-1.6, 0, 0.6, () => blob(s, 0.8, C.ink, rnd));
    }
    // the price board at the road
    s.put({ x: -2.6, z: 3.5, turn: 0.25, roll: old ? 0.09 : 0 }, () => {
      s.mirror(() => s.block(0.12, 3.1, 0.12, C.slate, { x: 0.5 }));
      s.block(1.4, 1.7, 0.24, C.dark, { y: 1.3, top: paint });
      s.block(1.44, 0.4, 0.28, paint, { y: 2.6, top: tone(paint, 1.2) });
      const rows = () => {
        s.at(0, 2.68, 0.15, () => s.label('GAS', 0.05, C.white));
        s.at(0, 2.12, 0.13, () => s.label(old ? '9.99' : '1.49', 0.065, old ? C.slate : C.yellow));
        s.at(0, 1.6, 0.13, () => s.label(old ? 'SOLD' : '1.59', 0.065, old ? C.slate : C.green));
      };
      if (old) rows();
      else s.glow(rows);
    });
  },
});

export const hotdogStand = model('hotdog-stand', {
  tags: ['shop', 'street', 'food', 'clutter', 'cover'],
  solid: { w: 1.6, d: 0.9, h: 2.4 },
  tint: C.orange,
  build(s, { tint }) {
    s.mirror(() =>
      s.at(0.62, 0.26, 0, () =>
        s.turn(Math.PI / 2, () => s.at(0, 0, 0, () => wheel(s, 0.26, 0.1, C.yellow))),
      ),
    );
    s.block(1.5, 0.7, 0.8, tint, { y: 0.3, top: C.steel });
    s.block(1.6, 0.08, 0.9, C.silver, { y: 0.98, top: C.white });
    s.mirror(() => s.block(0.1, 0.1, 0.5, C.coal, { x: 0.82, y: 0.8 }));
    // a sausage on the front, buns, mustard
    s.at(0, 0.62, 0.42, () => {
      s.block(0.9, 0.2, 0.05, C.straw, { y: -0.1 });
      s.block(1.06, 0.12, 0.08, C.red, { y: -0.04, bevel: 0.03 });
      for (let i = 0; i < 5; i++)
        s.panel(0.08, 0.05, C.yellow, { x: -0.36 + i * 0.18, y: i % 2 ? 0 : 0.03, z: 0.05 });
    });
    for (let i = 0; i < 3; i++)
      s.block(0.12, 0.1, 0.34, C.straw, { x: -0.58 + i * 0.16, y: 1.06, z: 0.12, bevel: 0.03 });
    s.at(0.4, 1.06, 0.2, () => s.cyl(0.06, 0.24, C.yellow, { sides: 6, top: 0.03 }));
    s.at(0.58, 1.06, 0.2, () => s.cyl(0.06, 0.24, C.red, { sides: 6, top: 0.03 }));
    // the umbrella: eight fields
    s.at(0, 1, -0.2, () => s.cyl(0.04, 1.5, C.white, { sides: 6 }));
    s.at(0, 2.05, -0.2, () => {
      const p = (i: number, r: number, y: number) => [
        Math.sin((i / 8) * Math.PI * 2) * r,
        y,
        Math.cos((i / 8) * Math.PI * 2) * r,
      ];
      for (let i = 0; i < 8; i++) {
        const c = i % 2 ? C.white : tint;
        s.sheet([p(i, 1.15, 0), p(i + 1, 1.15, 0), p(i + 1, 0.7, 0.3), p(i, 0.7, 0.3)], c);
        s.sheet([p(i, 0.7, 0.3), p(i + 1, 0.7, 0.3), [0, 0.46, 0]], tone(c, 1.05));
        s.sheet(
          [p(i, 1.15, -0.14), p(i + 1, 1.15, -0.14), p(i + 1, 1.15, 0), p(i, 1.15, 0)],
          tone(c, 0.85),
        );
      }
      s.at(0, 0.44, 0, () => s.ball(0.08, C.yellow, { sides: 6, rings: 4, y: 0.05 }));
    });
  },
  parts: [
    riser([0.05, 1.05, 0.05], [0.05, 0.6, 0], 2.2, 0, (s) =>
      s.ball(0.1, C.white, { sides: 6, rings: 4 }),
    ),
  ],
});

export const apartmentHouse = model('apartment-house', {
  tags: ['building', 'house', 'street', 'tile', 'night', 'abandoned'],
  solid: { w: 6, d: 6, h: 8.4 },
  tint: C.brick,
  // brick with a fire escape, balconies and a roof garden, abandoned; stands wall to wall (6 m)
  variants: 3,
  build(s, { variant, tint, rnd, pick }) {
    const [w, d, fh, floors] = [6, 6, 2.4, 3];
    const h = 0.6 + floors * fh + 0.6;
    const old = variant === 2;
    const wall: Color =
      variant === 1 ? mixColor(tint, C.sand, 0.72) : old ? mixColor(tint, C.slate, 0.55) : tint;
    const trim: Color = old ? C.stone : C.bone;
    walls(s, w, d, h, wall);
    s.block(w + 0.08, 0.5, d + 0.08, C.slate, { top: C.stone });
    for (let f = 1; f < floors; f++) s.block(w + 0.08, 0.14, d + 0.08, trim, { y: 0.55 + f * fh });
    flatRoof(s, w, d, h, trim, variant === 1 ? C.moss : C.slate);
    /** a wall's windows; the front has the door */
    const side = (front: boolean) => {
      for (let f = 0; f < floors; f++)
        for (const x of [-1.95, 0, 1.95]) {
          if (front && f === 0 && x === 0) continue;
          s.at(x, 1.2 + f * fh, 0, () => {
            const lit = !old && rnd() < 0.45;
            if (old && rnd() < 0.45) {
              s.panel(1.1, 1.3, C.ink, { z: 0.02 });
              boarded(s, 1, 1.2, rnd, 3);
            } else
              pane(s, 0.95, 1.15, {
                lit,
                frame: trim,
                glass: old ? C.dark : GLASS,
                light: pick([LAMP, LAMP, 0xffc46a, 0x9fe8ff]),
              });
            s.block(1.2, 0.1, 0.2, trim, { y: -0.16, z: 0.08 });
            // a cat, a plant, a curtain
            if (front && f === 1 && x > 0 && !old) {
              s.block(0.24, 0.24, 0.1, C.ink, { x: 0.2, y: -0.04, z: 0.12 });
              s.mirror((k) =>
                s.block(0.07, 0.08, 0.06, C.ink, { x: 0.2 * k + 0.07, y: 0.2, z: 0.12 }),
              );
            } else if (front && f === 2 && !old && x < 0) {
              s.block(0.9, 0.18, 0.22, C.rust, { y: -0.06, z: 0.2 });
              for (let i = 0; i < 4; i++)
                s.at(-0.32 + i * 0.21, 0.16, 0.2, () =>
                  s.ball(0.12, i % 2 ? C.pink : C.leaf, { sides: 5, rings: 3 }),
                );
            }
          });
        }
    };
    s.at(0, 0, d / 2, () => side(true));
    for (const a of [Math.PI / 2, Math.PI, -Math.PI / 2])
      s.turn(a, () => s.at(0, 0, d / 2, () => side(false)));
    s.at(0, 0, d / 2, () => {
      s.block(1.5, 2.3, 0.16, trim, { z: 0.04 });
      s.block(1.05, 1.95, 0.1, old ? C.woodDark : C.teal, { z: 0.1, y: 0.1 });
      if (old) s.at(0, 0.3, 0.1, () => boarded(s, 1.1, 1.6, rnd, 3));
      else {
        s.panel(0.7, 0.6, tone(GLASS, 1.4), { y: 1.25, z: 0.165 });
        s.glow(() => s.block(0.3, 0.16, 0.16, LAMP, { y: 2.4, z: 0.16 }));
      }
      s.block(1.7, 0.18, 0.7, C.stone, { z: 0.4, top: C.steel });
      if (variant === 0) {
        // the fire escape
        for (let f = 1; f < floors; f++)
          s.at(1.2, 0.55 + f * fh, 0, () => {
            s.block(2.9, 0.08, 0.95, C.coal, { y: 0.16, z: 0.52, top: C.slate });
            for (const y of [0.55, 0.95]) {
              s.block(2.9, 0.06, 0.06, C.coal, { y, z: 0.98, top: C.slate });
              s.mirror(() =>
                s.block(0.06, 0.06, 0.95, C.coal, { x: 1.42, y, z: 0.5, top: C.slate }),
              );
            }
            for (const x of [-1.42, -0.48, 0.48, 1.42])
              s.block(0.07, 0.82, 0.07, C.coal, { x, y: 0.18, z: 0.98 });
          });
        s.beam([0.1, 3.2, 0.6], [2, 5.45, 0.6], 0.09, C.slate, 0.4);
        s.beam([2.3, 0.8, 0.8], [2.3, 3.1, 0.8], 0.08, C.slate, 0.4);
      }
      if (variant === 1)
        for (let f = 1; f < floors; f++)
          for (const x of [-1.95, 1.95])
            s.at(x, 0.62 + f * fh, 0, () => {
              s.block(1.7, 0.12, 0.8, C.white, { z: 0.4 });
              s.block(1.7, 0.6, 0.08, [C.teal, C.coral][f % 2], { y: 0.12, z: 0.78, top: C.white });
              s.mirror(() =>
                s.block(0.08, 0.6, 0.76, [C.teal, C.coral][f % 2], {
                  x: 0.81,
                  y: 0.12,
                  z: 0.4,
                  top: C.white,
                }),
              );
            });
      if (old) {
        // ivy from the roof
        for (const [x, n] of [
          [-2.75, 5],
          [-1, 3],
          [2.8, 7],
        ])
          for (let i = 0; i < n; i++)
            s.put(
              { x: x + (rnd() - 0.5) * 0.5, y: h - 0.5 - i * 0.55, z: 0.1, roll: rnd() * 3 },
              () => s.block(0.62, 0.62, 0.12, i % 2 ? C.moss : C.leaf, { y: -0.31 }),
            );
      }
    });
    // the roof
    s.at(0, h - 0.29, 0, () => {
      const hut = (c: Color) => {
        s.block(1.7, 1.5, 1.7, c, { top: C.stone });
        s.block(1.9, 0.12, 1.9, trim, { y: 1.5, top: C.silver });
        s.panel(0.7, 1.15, old ? C.ink : C.teal, { y: 0.05, z: 0.87 });
      };
      s.at(-1.7, 0, -1.6, () => hut(wall));
      if (variant === 1) {
        // vegetable beds, a deck chair, a paddling pool
        for (const x of [0.5, 1.9]) {
          s.block(1, 0.24, 2, C.wood, { x, z: -1.4, top: C.dirt });
          for (let i = 0; i < 6; i++)
            s.at(x + (i % 2 ? 0.24 : -0.24), 0.28, -2 + Math.floor(i / 2) * 0.62, () =>
              s.ball(0.2, x < 1 ? C.green : C.orange, { sides: 6, rings: 4 }),
            );
        }
        s.at(1.3, 0, 1.4, () => {
          s.cyl(0.95, 0.26, C.cyan, { sides: 10, cap: C.water });
          s.torus(0.92, 0.09, C.pink, { sides: 10, tube: 4, y: 0.27 });
          s.at(0.2, 0.3, 0.1, () => s.torus(0.24, 0.09, C.yellow, { sides: 8, tube: 4, y: 0 }));
        });
        s.put({ x: -1.5, z: 1.3, turn: 0.3 }, () => {
          for (let i = 0; i < 4; i++)
            s.block(0.75, 0.08, 0.36, i % 2 ? C.white : C.red, { y: 0.24, z: -0.3 + i * 0.38 });
          s.put({ y: 0.24, z: -0.48, tilt: -0.9 }, () =>
            s.block(0.75, 0.08, 0.7, C.red, { z: -0.35 }),
          );
          s.mirror(() => s.block(0.08, 0.26, 1.4, C.wood, { x: 0.36, z: 0.25 }));
        });
        return;
      }
      if (variant === 0) {
        // laundry between two poles, a chimney, an air conditioner
        s.mirror(() => s.block(0.09, 1.3, 0.09, C.woodDark, { x: 0.2 + 1.55, z: 1.3 }));
        s.mirror(() => s.block(0.09, 0.09, 1, C.woodDark, { x: 1.75, y: 1.25, z: 1.3 }));
        for (const [z, list] of [
          [0.95, [C.white, C.pink, C.cyan, C.yellow]],
          [1.65, [C.violet, C.white, C.orange]],
        ] as const) {
          s.beam([-1.75, 1.28, z], [1.75, 1.28, z], 0.05, C.bone);
          list.forEach((c, i) => {
            const x = -1.25 + i * 0.8;
            s.block(0.6, i % 2 ? 0.75 : 0.5, 0.1, c, { x, y: i % 2 ? 0.52 : 0.77, z });
          });
        }
        s.at(1.7, 0, -1.7, () => aircon(s, 1.3));
        s.at(0.2, 0, -2, () => {
          s.block(0.6, 1, 0.6, tone(wall, 0.85));
          s.block(0.72, 0.14, 0.72, trim, { y: 1, top: C.ink });
        });
        return;
      }
      // abandoned: a hole, a little camp with a tent
      s.at(1.3, 0, -1.4, () => blob(s, 1.1, C.ink, rnd, { y: 0.03 }));
      for (let i = 0; i < 6; i++)
        s.put({ x: 1.3 + Math.sin(i) * 1.1, z: -1.4 + Math.cos(i) * 1 }, () =>
          s.rock(0.2, C.stone, rnd, { sides: 5 }),
        );
      s.put({ x: 0.9, z: 1.3, turn: 0.4 }, () => {
        s.mirror(() =>
          s.sheet(
            [
              [0.75, 0, 0.8],
              [0.75, 0, -0.8],
              [0, 0.95, -0.8],
              [0, 0.95, 0.8],
            ],
            C.orange,
            C.dirt,
          ),
        );
        s.sheet(
          [
            [0.75, 0, -0.78],
            [-0.75, 0, -0.78],
            [0, 0.93, -0.78],
          ],
          C.dirt,
        );
      });
      s.at(-1.5, 0, 1.2, () =>
        flat(s, 0.03, () => s.at(0, -0.4, 0, () => s.label('HI', 0.2, C.white))),
      );
      for (const [x, z] of [
        [-2.4, 0.2],
        [2.4, 0.2],
        [-0.4, 2.2],
      ])
        s.at(x, 0, z, () => weeds(s, rnd, 7, 0.7));
    });
  },
});

export const highRise = model('high-rise', {
  tags: ['building', 'skyscraper', 'landmark', 'night', 'tile', 'skyline', 'abandoned'],
  solid: { w: 7, d: 7, h: 16 },
  tint: C.blue,
  // glass office with a helipad, stepped tower with a spire, overgrown and broken
  variants: 3,
  build(s, { variant, tint, rnd }) {
    const old = variant === 2;
    const wall: Color = old
      ? C.slate
      : variant
        ? mixColor(C.sand, C.coral, 0.25)
        : mixColor(tint, C.navy, 0.62);
    const rib: Color = old ? C.stone : variant ? C.bone : tone(tint, 0.9);
    /** a storey block: walls, ribs, rows of windows */
    const tower = (w: number, floors: number, fh: number, n: number) => {
      const h = floors * fh;
      s.block(w, h, w, wall, { top: C.coal });
      for (let a = 0; a < 4; a++)
        s.turn((a * Math.PI) / 2, () =>
          s.at(0, 0, w / 2, () => {
            const k = (w - 0.5) / n;
            for (let i = 0; i <= n; i++)
              s.block(0.18, h, 0.16, rib, { x: -w / 2 + 0.25 + i * k, z: 0.06 });
            for (let f = 0; f < floors; f++)
              for (let i = 0; i < n; i++) {
                const x = -w / 2 + 0.25 + (i + 0.5) * k;
                const y = f * fh + fh * 0.28;
                const lit = rnd() < (old ? 0.03 : 0.42);
                if (lit)
                  s.glow(() =>
                    s.panel(k - 0.24, fh * 0.55, rnd() < 0.8 ? LAMP : 0x9fe8ff, { x, y, z: 0.03 }),
                  );
                else
                  s.panel(
                    k - 0.24,
                    fh * 0.55,
                    old && rnd() < 0.5 ? C.ink : tone(GLASS, 0.9 + rnd() * 0.5),
                    { x, y, z: 0.03 },
                  );
              }
          }),
        );
      return h;
    };
    // the entrance
    s.block(7, 1.5, 7, variant ? C.stone : C.slate, { top: C.stone });
    s.at(0, 0, 3.5, () => {
      s.block(2.8, 1.3, 0.12, C.dark, { z: 0.02 });
      if (old) s.at(0, 0.1, 0.08, () => boarded(s, 2.4, 1.1, rnd, 3));
      else s.glow(() => s.mirror(() => s.panel(1.05, 1.05, LAMP, { x: 0.6, y: 0.05, z: 0.09 })));
      s.block(3.4, 0.16, 1, rib, { y: 1.35, z: 0.45, top: tone(rib, 1.2) });
    });
    if (variant === 1) {
      s.at(0, 1.5, 0, () => {
        const h1 = tower(6.4, 3, 2, 4);
        s.block(6.7, 0.3, 6.7, rib, { y: h1, top: C.silver });
        s.at(0, h1 + 0.3, 0, () => {
          // potted trees on the terrace
          for (const x of [-2.7, 2.7])
            for (const z of [-2.7, 2.7]) {
              s.block(0.6, 0.35, 0.6, C.rust, { x, z });
              s.at(x, 0.6, z, () => s.ball(0.42, C.leaf, { sides: 7, rings: 4 }));
            }
          const h2 = tower(4.5, 3, 1.9, 3);
          s.block(4.8, 0.3, 4.8, rib, { y: h2, top: C.silver });
          s.at(0, h2 + 0.3, 0, () => {
            s.block(2.8, 1.3, 2.8, wall, { top: C.coal });
            for (let a = 0; a < 4; a++)
              s.turn((a * Math.PI) / 2, () =>
                s.glow(() => s.panel(1.8, 0.6, LAMP, { y: 0.35, z: 1.42 })),
              );
            s.at(0, 1.3, 0, () => {
              s.lathe(
                [
                  [2.1, 0],
                  [1.25, 0.7],
                  [0.4, 1.3],
                  [0.12, 2.6],
                ],
                [C.teal, tone(C.teal, 0.85), C.gold],
                { sides: 4, cap: C.yellow },
              );
              s.cyl(0.06, 3.3, C.yellow, { sides: 5 });
            });
          });
        });
      });
      return;
    }
    s.at(0, 1.5, 0, () => {
      const h = tower(6.6, old ? 5 : 6, 2.2, 5);
      if (old) {
        // the top is broken off: two floors stand open
        s.at(0, h, 0, () => {
          s.block(6.7, 0.24, 6.7, C.stone, { top: C.concrete });
          s.at(-1.65, 0.24, -1.65, () => {
            s.block(3.3, 2, 3.3, wall, { top: C.ink });
            s.block(3.5, 0.24, 3.5, C.stone, { y: 2, top: C.concrete });
            s.panel(1.6, 1.3, C.ink, { y: 0.3, z: 1.66 });
            s.at(0, 2.24, 0, () => {
              s.at(-0.6, 0, -0.5, () => aircon(s, 1.2, C.stone));
              s.at(0.9, 0, 0.8, () => weeds(s, rnd, 8, 0.8));
            });
          });
          for (const [x, z, k] of [
            [2.9, 2.9, 1.4],
            [2.9, 0.4, 0.8],
            [-0.6, 2.9, 1.1],
            [2.9, -2.6, 1.9],
          ]) {
            s.block(0.4, k, 0.4, C.concrete, { x, y: 0.2, z, top: C.silver });
            s.beam([x, k, z], [x + 0.15, k + 0.7, z + 0.1], 0.07, C.rust);
          }
          s.at(1.4, 0.24, 1.3, () => blob(s, 1.2, C.moss, rnd, { y: 0.03 }));
          for (const [x, z] of [
            [1, 1.6],
            [2, 0.8],
            [1.6, -1.8],
          ])
            s.at(x, 0.24, z, () => weeds(s, rnd, 8, 1));
          s.at(1.5, 0.3, 1.1, () => {
            s.cyl(0.12, 1.1, C.woodDark, { sides: 5 });
            s.at(0, 1.4, 0, () => s.ball(0.75, C.leaf, { sides: 7, rings: 4 }));
          });
        });
        // ivy down the front
        for (let i = 0; i < 16; i++)
          s.put(
            {
              x: 2 + (i % 3) * 0.5 + rnd() * 0.3,
              y: h - Math.floor(i / 3) * 0.95 - rnd() * 0.4,
              z: 3.42,
              roll: rnd() * 3,
            },
            () => s.block(0.95, 0.95, 0.16, i % 2 ? C.moss : C.leaf, { y: -0.45 }),
          );
        return;
      }
      s.at(0, h + 0.55, 0, () => flatRoof(s, 6.9, 6.9, 0, rib, C.slate));
      s.block(6.9, 0.55, 6.9, rib, { y: h - 0.35 });
      s.at(0, h + 0.26, 0, () => {
        // the helipad
        s.at(0.75, 0, 0.75, () => {
          s.cyl(2.2, 0.2, C.coal, { sides: 16, cap: C.stone });
          flat(s, 0.215, () => {
            s.disc(1.95, C.yellow, { sides: 16 });
            s.at(0, 0, 0.012, () => s.disc(1.65, C.stone, { sides: 16 }));
            s.at(0, -0.95, 0.024, () =>
              s.pixels(['#..#', '#..#', '####', '#..#', '#..#'], 0.38, { '#': C.white }),
            );
          });
        });
        s.at(-2.3, 0, -2.2, () => aircon(s, 1.4));
        s.at(-0.5, 0, -2.4, () => aircon(s, 1.2));
        s.at(-2.4, 0, -0.3, () => s.cyl(0.05, 2.6, C.white, { sides: 5 }));
      });
    });
  },
  parts: [
    {
      // the red lamp for aeroplanes
      at: [0, 0, 0],
      motion: { kind: 'blink', period: 2, on: 0.5 },
      build(s, { variant }) {
        s.glow(() => {
          if (variant === 0)
            s.at(-2.4, 17.65, -0.3, () => s.ball(0.17, C.red, { sides: 6, rings: 4 }));
          if (variant === 1) s.at(0, 18.5, 0, () => s.ball(0.2, C.red, { sides: 6, rings: 4 }));
        });
      },
    },
  ],
});

export const waterTower = model('water-tower', {
  tags: ['tower', 'landmark', 'water', 'skyline', 'building'],
  solid: { w: 3, d: 3, h: 7.5 },
  tint: C.wood,
  build(s, { tint }) {
    const h = 3.6;
    s.ring(4, 0, () => {
      s.beam([1.45, 0, 1.45], [1.15, h, 1.15], 0.2, C.slate);
      s.beam([-1.38, 0.5, 1.38], [1.2, h - 0.4, 1.2], 0.09, C.stone);
      s.beam([1.38, 0.5, 1.4], [-1.2, h - 0.4, 1.22], 0.09, C.stone);
      s.block(0.5, 0.2, 0.5, C.concrete, { x: 1.45, z: 1.45 });
    });
    s.cyl(0.16, h, C.steel, { sides: 6 });
    s.at(0, h, 0, () => {
      s.cyl(2.05, 0.18, C.slate, { sides: 14, cap: C.stone });
      // staves in two tones, iron hoops
      const n = 14;
      const p = (i: number, y: number) => [
        Math.sin((i / n) * Math.PI * 2) * 1.65,
        y,
        Math.cos((i / n) * Math.PI * 2) * 1.65,
      ];
      for (let i = 0; i < n; i++)
        s.poly(
          [p(i, 0.18), p(i + 1, 0.18), p(i + 1, 2.5), p(i, 2.5)],
          tone(tint, i % 2 ? 1.1 : 0.88),
        );
      for (const y of [0.45, 1.2, 1.95])
        s.lathe(
          [
            [1.66, y],
            [1.73, y + 0.06],
            [1.66, y + 0.12],
          ],
          C.steel,
          { sides: 14, phase: 0, cap: false, base: false },
        );
      s.lathe(
        [
          [1.95, 2.44],
          [1.02, 3.1],
          [0, 3.7],
        ],
        [C.teal, tone(C.teal, 1.15)],
        { sides: 14, phase: 0, base: C.slate },
      );
      s.at(0, 3.62, 0, () => s.ball(0.18, C.yellow, { sides: 6, rings: 4 }));
      // a hatch and a big drop as its sign
      s.at(0, 0.95, 1.68, () =>
        s.pixels(['..#..', '.###.', '#####', '##o##', '.###.'], 0.2, { '#': C.cyan, o: C.white }),
      );
    });
    // the ladder
    s.mirror(() => s.beam([0.22, 0, 2.05], [0.22, h + 0.9, 1.95], 0.07, C.steel));
    for (let i = 0; i < 9; i++)
      s.block(0.44, 0.06, 0.06, C.steel, { y: 0.4 + i * 0.45, z: 2.03 - i * 0.012 });
  },
});

export const subwayEntrance = model('subway-entrance', {
  tags: ['building', 'street', 'hide', 'spawn', 'light', 'landmark', 'exit'],
  solid: { w: 2.8, d: 3.8, h: 2.6 },
  tint: C.leaf,
  build(s, { tint }) {
    // steps that sink into the dark (painted: the ground stays closed)
    const n = 9;
    for (let i = 0; i < n; i++) {
      const k = i / (n - 1);
      const z = 1.7 - i * 0.38;
      flat(s, 0.03 + i * 0.002, () => {
        s.panel(2, 0.3, mixColor(C.steel, C.ink, Math.min(1, k * 1.1)), { y: -z });
        s.panel(2, 0.08, mixColor(C.slate, C.ink, Math.min(1, 0.25 + k)), { y: -z - 0.08 });
      });
    }
    // the walls around, tiled, with a rail
    const wall = (w: number) => {
      s.block(w, 0.75, 0.24, C.stone, { top: C.silver });
      s.block(w - 0.1, 0.14, 0.28, tint, { y: 0.46 });
      for (let x = -w / 2 + 0.15; x <= w / 2 - 0.1; x += (w - 0.3) / Math.round(w / 0.6))
        s.block(0.06, 0.42, 0.06, tint, { x, y: 0.75 });
      s.block(w, 0.08, 0.1, tint, { y: 1.15, top: tone(tint, 1.3) });
    };
    s.mirror(() => s.put({ x: 1.15, turn: Math.PI / 2 }, () => wall(3.7)));
    s.at(0, 0, -1.74, () => wall(2.06));
    // lamps at the way in, the sign over it
    s.mirror(() => {
      s.block(0.26, 0.9, 0.26, C.slate, { x: 1.15, z: 1.82, top: C.stone });
      s.at(1.15, 0.9, 1.82, () => {
        s.cyl(0.06, 1.2, tint, { sides: 6 });
        s.glow(() => s.at(0, 1.4, 0, () => s.ball(0.24, LAMP, { sides: 8, rings: 5 })));
      });
    });
    s.at(0, 1.95, -1.72, () => {
      s.mirror(() => s.block(0.1, 1, 0.1, tint, { x: 0.8, y: -0.9 }));
      s.block(2.2, 0.62, 0.16, C.dark, { top: tint });
      s.glow(() => {
        for (const a of [0, Math.PI])
          s.turn(a, () => s.at(0, 0.14, 0.09, () => s.label('METRO', 0.075, C.yellow)));
      });
    });
    // glowing arrow on the first steps
    s.glow(() =>
      flat(s, 0.06, () =>
        s.at(0, -1.45, 0, () => s.pixels(['.#.', '###', '.#.', '.#.'], 0.12, { '#': C.yellow })),
      ),
    );
  },
});

// ------------------------------------------------------------------------------ graveyard

export const gravestone = model('gravestone', {
  tags: ['graveyard', 'spooky', 'halloween', 'stone', 'cover'],
  solid: { w: 0.8, d: 0.3, h: 1.1 },
  // round top, cross, pillar with a ball, broken, with a skull and candles
  variants: 5,
  build(s, { variant, rnd, range }) {
    const c = tone(C.stone, range(0.95, 1.12));
    // the mound in front of it
    s.put({ z: 0.72, scale: [0.8, 0.28, 1.25] }, () =>
      s.rock(0.62, C.dirt, rnd, { sides: 8, rough: 0.12 }),
    );
    s.at(0.42, 0, 0.12, () => weeds(s, rnd, 5, 0.32));
    s.block(0.95, 0.16, 0.4, C.slate, { top: C.stone, bevel: 0.04 });
    const arch = (w: number, h: number): V2[] => [
      [-w / 2, 0],
      [w / 2, 0],
      ...Array.from({ length: 7 }, (_, i): V2 => {
        const a = (i / 6) * Math.PI;
        return [(Math.cos(a) * w) / 2, h - w / 2 + (Math.sin(a) * w) / 2];
      }),
    ];
    const slab = (w: number, h: number) => s.extrude(arch(w, h), 0.24, c, { side: tone(c, 1.18) });
    s.put({ y: 0.14, tilt: range(-0.1, 0.06), roll: range(-0.06, 0.06) }, () => {
      if (variant === 0) {
        slab(0.78, 1.05);
        s.at(0, 0.5, 0.13, () => s.label('RIP', 0.055, C.dark));
        for (const y of [0.24, 0.36]) s.panel(0.4, 0.05, C.slate, { y, z: 0.13 });
      } else if (variant === 1) {
        s.block(0.24, 1.25, 0.22, c, { top: tone(c, 1.2) });
        s.block(0.86, 0.24, 0.215, c, { y: 0.72, top: tone(c, 1.2) });
      } else if (variant === 2) {
        s.block(0.62, 0.3, 0.34, c, { top: tone(c, 1.15) });
        frustum(s, [0.44, 0.3], [0.3, 0.24], 1.05, c);
        s.block(0.5, 0.1, 0.4, tone(c, 1.1), { y: 1.05 });
        s.at(0, 1.33, 0, () => s.ball(0.2, tone(c, 1.15), { sides: 8, rings: 5 }));
      } else if (variant === 3) {
        s.extrude(
          [
            [-0.4, 0],
            [0.4, 0],
            [0.4, 0.5],
            [0.14, 0.62],
            [0.02, 0.48],
            [-0.22, 0.74],
            [-0.4, 0.66],
          ],
          0.24,
          c,
          { side: tone(c, 1.18) },
        );
        s.put({ x: 0.05, y: 0.12, z: 0.13 }, () => crack(s, 0.42, rnd, C.dark, 0.005));
      } else {
        slab(0.86, 1.15);
        s.at(0, 0.4, 0.13, () =>
          s.pixels(['.###.', '#####', '#o#o#', '#####', '.#.#.'], 0.1, { '#': C.bone, o: C.dark }),
        );
      }
    });
    if (variant === 3)
      s.put({ x: 0.2, y: 0.17, z: 0.7, turn: 0.5, tilt: -1.3 }, () =>
        s.extrude(
          [
            [-0.3, 0.1],
            [0.1, 0],
            [0.38, 0.12],
            [0.3, 0.45],
            [0, 0.56],
            [-0.28, 0.42],
          ],
          0.2,
          c,
          { side: tone(c, 1.1) },
        ),
      );
    if (variant === 4)
      for (const [x, h] of [
        [-0.36, 0.26],
        [0.3, 0.18],
      ])
        s.at(x, 0.1, 0.32, () => {
          s.cyl(0.07, h, C.bone, { sides: 6 });
          s.glow(() =>
            s.at(0, h, 0, () =>
              s.lathe(
                [
                  [0.03, 0],
                  [0.055, 0.06],
                  [0, 0.18],
                ],
                [C.orange, C.yellow],
                { sides: 5 },
              ),
            ),
          );
        });
    if (variant === 0)
      for (const [x, z, col] of [
        [-0.15, 0.95, C.pink],
        [0.05, 1.05, C.yellow],
        [0.18, 0.9, C.violet],
      ] as const) {
        s.beam([x, 0.12, z - 0.15], [x, 0.26, z], 0.04, C.leaf);
        s.at(x, 0.28, z, () => s.ball(0.085, col, { sides: 6, rings: 3 }));
      }
  },
});

/** a flat skull with two eyes, for gables and lids */
const SKULL = ['.#####.', '#######', '#oo#oo#', '#oo#oo#', '###o###', '.#####.', '.#.#.#.'];

export const crypt = model('crypt', {
  tags: ['graveyard', 'spooky', 'halloween', 'building', 'landmark', 'spawn'],
  solid: { w: 3.6, d: 4.4, h: 3.9 },
  build(s, { rnd }) {
    const c = tone(C.stone, 1.05);
    s.block(4, 0.22, 4.8, C.slate, { top: C.stone });
    s.block(3.7, 0.2, 4.3, C.stone, { y: 0.2, z: -0.1, top: C.steel });
    s.at(0, 0.4, 0, () => {
      s.block(3, 2.1, 3.1, tone(c, 0.9), { z: -0.45 });
      s.mirror(() => {
        for (const z of [-1.75, -0.45, 0.85])
          s.block(0.34, 2.1, 0.34, c, { x: 1.46, z, top: C.steel });
        // columns at the front
        s.at(1.3, 0, 1.6, () => {
          s.block(0.52, 0.16, 0.52, C.steel);
          s.cyl(0.2, 1.8, C.steel, { sides: 8, top: 0.17 });
          s.block(0.5, 0.18, 0.5, C.steel, { y: 1.92, top: C.silver });
        });
      });
      // a green light burns behind the door, which stands ajar, and falls on the porch
      s.at(0.1, 0, 1.15, () =>
        flat(s, 0.02, () =>
          s.poly(
            [
              [-0.55, 0, 0],
              [-0.8, -0.8, 0],
              [0.8, -0.8, 0],
              [0.5, 0, 0],
            ],
            mixColor(C.steel, SLIME, 0.6),
          ),
        ),
      );
      s.block(1.5, 1.85, 0.12, C.slate, { z: 1.12 });
      s.glow(() => s.panel(1.16, 1.64, SLIME, { z: 1.19 }));
      s.put({ x: -0.58, z: 1.22, turn: -0.85 }, () => {
        s.block(0.84, 1.62, 0.09, C.woodDark, { x: 0.42 });
        for (const y of [0.3, 1.2]) s.block(0.86, 0.12, 0.12, C.coal, { x: 0.42, y });
      });
      // the gabled roof with a ridge
      s.at(0, 2.1, -0.02, () => {
        const [w, d, h] = [2.05, 2.25, 1.15];
        s.block(w * 2 - 0.05, 0.16, d * 2 - 0.05, C.steel, { top: C.slate });
        s.at(0, 0.16, 0, () => {
          s.mirror((k) => {
            const rows = 4;
            for (let i = 0; i < rows; i++) {
              const [a, b] = [i / rows, (i + 1) / rows];
              const p = (q: number, z: number, up = 0) => [w * (1 - q), h * q + up, z];
              const t = tone(C.purple, (k > 0 ? 1.15 : 1) * (1.05 + (i % 2) * 0.28));
              s.poly([p(a, d, 0.07), p(a, -d, 0.07), p(b, -d), p(b, d)], t);
              s.poly([p(a, d, 0), p(a, -d, 0), p(a, -d, 0.07), p(a, d, 0.07)], tone(t, 0.7));
            }
          });
          const gable = (z: number, col: Color) =>
            s.poly(
              [
                [-w + 0.1, 0, z],
                [w - 0.1, 0, z],
                [0, h - 0.06, z],
              ],
              rgb(col),
            );
          gable(d - 0.12, c);
          s.turn(Math.PI, () => gable(d - 0.12, tone(c, 0.9)));
          s.block(0.22, 0.16, d * 2 + 0.1, C.steel, { y: h - 0.06, top: C.silver });
          s.at(0, 0.12, d - 0.1, () => s.pixels(SKULL, 0.095, { '#': C.bone, o: C.dark }));
        });
      });
    });
    // steps, cobweb, moss, two lamps
    s.block(1.7, 0.2, 0.5, C.stone, { z: 2.5, top: C.steel });
    s.mirror(() => {
      s.block(0.3, 0.7, 0.3, C.slate, { x: 1.75, z: 2.45, top: C.stone });
      s.glow(() =>
        s.at(1.75, 0.7, 2.45, () =>
          s.lathe(
            [
              [0.1, 0],
              [0.13, 0.12],
              [0, 0.42],
            ],
            [C.green, SLIME],
            { sides: 6 },
          ),
        ),
      );
    });
    for (const [x, z] of [
      [-1.9, 1.2],
      [1.95, -0.6],
      [-1.95, -1.6],
    ])
      s.at(x, 0, z, () => weeds(s, rnd, 7, 0.6));
  },
});

export const graveTree = model('grave-tree', {
  tags: ['tree', 'graveyard', 'spooky', 'halloween', 'dead', 'nature'],
  solid: { r: 0.35, h: 4 },
  // bare, with a face
  variants: 2,
  build(s, { variant, rnd, range }) {
    const c = mixColor(C.woodDark, C.purple, 0.45);
    const limb = (len: number, r: number, depth: number) => {
      s.cyl(r, len, tone(c, 1.35 - depth * 0.05), { top: r * 0.62, sides: depth > 1 ? 4 : 6 });
      if (depth === 3) return;
      const n = depth === 0 ? 4 : 2;
      for (let i = 0; i < n; i++)
        s.put(
          {
            y: len * (depth === 0 ? 0.72 + i * 0.09 : 0.95),
            turn: (i / n) * 6.28 + range(-0.3, 0.3) + depth,
          },
          () => s.tilt(range(0.6, 0.95), () => limb(len * range(0.52, 0.66), r * 0.55, depth + 1)),
        );
    };
    s.roll(0.05, () => limb(2.1, 0.32, 0));
    // roots
    s.ring(
      5,
      0.18,
      () => s.beam([0, 0.3, 0], [0, 0, 0.55 + rnd() * 0.25], 0.17, tone(c, 1.2)),
      0.4,
    );
    if (variant === 1) {
      s.glow(() => {
        s.at(0, 1.1, 0.3, () =>
          s.pixels(['#...#', '##.##', '.....', '#.#.#', '.###.'], 0.085, { '#': C.orange }),
        );
      });
      return;
    }
    // a crow
    s.put({ x: 0.03, y: 2.16, z: 0.05, turn: 0.6 }, () => {
      s.block(0.16, 0.2, 0.34, C.ink, { bevel: 0.06, top: C.dark });
      s.block(0.14, 0.15, 0.15, C.ink, { y: 0.17, z: 0.13, top: C.dark });
      s.block(0.06, 0.06, 0.12, C.orange, { y: 0.21, z: 0.25 });
      s.block(0.1, 0.05, 0.2, C.ink, { y: 0.1, z: -0.22 });
    });
  },
});

export const openGrave = model('open-grave', {
  tags: ['graveyard', 'spooky', 'halloween', 'trap', 'spawn', 'hide'],
  build(s, { rnd, range }) {
    // the pit: a painted hole with earth walls (the ground stays closed)
    flat(s, 0.035, () => {
      s.panel(1.3, 2.3, tone(C.dirt, 0.55), { y: -1.15 });
      s.panel(1.06, 1.8, C.ink, { y: -1.13, z: 0.008 });
    });
    const clods = (n: number, x0: number, z0: number, x1: number, z1: number) => {
      for (let i = 0; i < n; i++) {
        const k = (i + 0.5) / n;
        s.at(x0 + (x1 - x0) * k + range(-0.05, 0.05), 0, z0 + (z1 - z0) * k, () =>
          s.rock(range(0.15, 0.22), i % 3 ? C.dirt : tone(C.dirt, 1.25), rnd, { sides: 5 }),
        );
      }
    };
    clods(7, -0.74, -1.15, -0.74, 1.2);
    clods(7, 0.74, -1.15, 0.74, 1.2);
    clods(4, -0.6, 1.24, 0.6, 1.24);
    // the heap with a spade in it
    s.put({ x: 1.55, z: 0.1, scale: [0.85, 0.75, 1.25] }, () =>
      s.rock(0.75, C.dirt, rnd, { sides: 9 }),
    );
    s.put({ x: 1.5, y: 0.35, z: -0.1, roll: -0.35, tilt: 0.12 }, () => {
      s.cyl(0.045, 1.15, C.woodLight, { sides: 5 });
      s.block(0.32, 0.07, 0.08, C.red, { y: 1.13 });
      s.block(0.3, 0.3, 0.06, C.steel, { y: -0.12 });
    });
    // a wooden cross for whoever comes next, a ladder
    s.at(0, 0, -1.4, () => {
      s.block(0.14, 1.05, 0.1, C.wood);
      s.put({ y: 0.68, roll: 0.09 }, () => s.block(0.62, 0.15, 0.13, C.woodLight));
      s.at(0, 0.69, 0.07, () => s.label('?', 0.026, C.ink));
    });
    s.mirror(() => s.beam([0.17, 0.05, 0.85], [0.17, 0.62, 1.22], 0.07, C.wood));
    for (const k of [0.3, 0.8])
      s.block(0.34, 0.06, 0.06, C.woodLight, { y: 0.05 + k * 0.57, z: 0.85 + k * 0.37 });
  },
});

export const coffin = model('coffin', {
  tags: ['graveyard', 'spooky', 'halloween', 'loot', 'hide'],
  solid: { w: 0.9, d: 2.1, h: 0.6 },
  // closed, open with a sleeper
  variants: 2,
  build(s, { variant }) {
    const plan = (k: number): V2[] =>
      (
        [
          [-0.27, 1.05],
          [0.27, 1.05],
          [0.46, -0.45],
          [0.28, -1.05],
          [-0.28, -1.05],
          [-0.46, -0.45],
        ] as V2[]
      ).map(([x, z]) => [x * k, z * (1 - (1 - k) * 0.45)]);
    const lid = () => {
      prism(s, plan(1.06), 0.1, C.woodDark, C.wood);
      s.at(0, 0.1, 0, () => prism(s, plan(0.8), 0.07, C.wood, C.woodLight));
      s.block(0.12, 0.04, 1.1, C.yellow, { y: 0.17, z: -0.15, top: C.yellow });
      s.block(0.44, 0.04, 0.12, C.yellow, { y: 0.17, z: -0.38 });
    };
    prism(s, plan(1), 0.42, C.wood, variant ? C.violet : C.woodDark);
    for (const z of [-0.7, 0.5])
      s.mirror(() => s.block(0.06, 0.08, 0.26, C.yellow, { x: z > 0 ? 0.36 : 0.42, y: 0.2, z }));
    if (variant === 0) {
      s.at(0, 0.42, 0, lid);
      return;
    }
    // somebody in a nightcap, with a teddy: do not wake
    s.put({ x: 0.82, y: 0.3, z: 0.1, roll: -1.1 }, lid);
    s.at(0, 0.42, 0, () => {
      s.block(0.5, 0.1, 0.36, C.white, { z: -0.72, bevel: 0.04 });
      s.at(0, 0.18, -0.66, () => s.ball(0.17, C.bone, { sides: 8, rings: 5 }));
      s.mirror(() => s.at(0.065, 0.31, -0.58, () => flat(s, 0, () => s.panel(0.07, 0.035, C.ink))));
      s.put({ y: 0.2, z: -0.78, tilt: -1.1 }, () =>
        s.lathe(
          [
            [0.18, 0],
            [0.13, 0.18],
            [0.04, 0.4],
          ],
          [C.white, C.cyan],
          { sides: 8 },
        ),
      );
      s.at(0.02, 0.36, -1.14, () => s.ball(0.075, C.white, { sides: 6, rings: 4 }));
      s.block(0.64, 0.14, 1.2, C.cyan, { z: 0.22, bevel: 0.06, top: C.teal });
      s.block(0.68, 0.16, 0.16, C.white, { z: -0.36, bevel: 0.05 });
      s.put({ x: 0.13, y: 0.14, z: -0.1, turn: 0.3 }, () => {
        s.at(0, 0.08, 0, () => s.ball(0.12, C.wood, { sides: 6, rings: 4 }));
        s.at(0, 0.1, -0.17, () => s.ball(0.09, C.woodLight, { sides: 6, rings: 4 }));
      });
    });
  },
  parts: [0, 1].map((i) =>
    riser([0.12 + i * 0.1, 0.85, -0.75], [0.25, 0.7, 0], 3, i / 2, (s, { variant }) => {
      if (variant === 1)
        s.at(0, 0, 0, () =>
          s.pixels(
            ['####', '..#.', '.#..', '####'],
            0.05 + i * 0.015,
            { '#': C.white },
            { d: 0.04 },
          ),
        );
    }),
  ),
});

export const churchRuin = model('church-ruin', {
  tags: ['ruin', 'building', 'landmark', 'graveyard', 'spooky', 'cover'],
  solid: { w: 7, d: 9, h: 8 },
  build(s, { rnd, range }) {
    const c = C.stone;
    // the floor with its carpet; nave along z, the tower at the front left
    s.block(6.6, 0.14, 8.6, C.slate, { top: tone(C.concrete, 0.85) });
    flat(s, 0.155, () => {
      for (let i = 0; i < 6; i++)
        for (let j = 0; j < 8; j++)
          if ((i + j) % 2 && rnd() < 0.85)
            s.panel(1, 1, tone(C.steel, 0.85), { x: -2.5 + i, y: -4 + j });
      s.panel(1.2, 5.4, tone(C.red, 0.75), { x: 0.6, y: -3.4, z: 0.008 });
    });
    /** a wall along x from the origin, broken off in steps; `holes`: where pointed windows are */
    const wall = (tops: number[], step: number, holes: number[]) => {
      tops.forEach((h, i) => {
        const x = (i + 0.5) * step;
        const k = tone(c, 0.92 + (i % 3) * 0.07);
        if (holes.includes(i)) {
          s.block(step, 1.1, 0.4, k, { x, top: C.silver });
          if (h > 2.6) {
            s.at(x, 0, 0, () =>
              s.extrude(
                [
                  [-step / 2, 2.2],
                  [0, 2.75],
                  [step / 2, 2.2],
                  [step / 2, h],
                  [-step / 2, h],
                ],
                0.4,
                k,
                { side: tone(k, 1.1) },
              ),
            );
            s.block(0.09, 1.65, 0.1, C.dark, { x, y: 1.1 });
            s.block(step, 0.09, 0.1, C.dark, { x, y: 1.75 });
          }
        } else s.block(step, h, 0.4, k, { x, top: C.silver });
      });
    };
    s.put({ x: -3.1, z: -4.1 }, () => wall([3.6, 4.2, 4.8, 5.3, 4.6, 3.4, 2.6], 0.886, []));
    // the round window over the altar, its glass still glows
    s.at(0, 3.4, -3.88, () => {
      s.disc(0.92, C.slate, { sides: 10, z: 0.005 });
      s.glow(() => {
        const col = [C.pink, C.yellow, C.cyan, C.violet, C.orange];
        for (let i = 0; i < 8; i++) {
          if (i === 6) continue;
          const [a, b] = [(i / 8) * 6.283, ((i + 0.84) / 8) * 6.283];
          s.poly(
            [
              [Math.cos(a) * 0.18, Math.sin(a) * 0.18, 0.02],
              [Math.cos(a) * 0.76, Math.sin(a) * 0.76, 0.02],
              [Math.cos(b) * 0.76, Math.sin(b) * 0.76, 0.02],
              [Math.cos(b) * 0.18, Math.sin(b) * 0.18, 0.02],
            ],
            rgb(col[i % 5]),
          );
        }
      });
    });
    s.put({ x: 3.1, z: -4.1, turn: -Math.PI / 2 }, () =>
      wall([3.4, 3.3, 3.5, 3.1, 1.9, 1.3, 2.9, 1.5, 0.8, 0.5], 0.82, [1, 3, 6]),
    );
    s.put({ x: -3.1, z: -4.1, turn: -Math.PI / 2 }, () =>
      wall([3.6, 3.4, 3.6, 3.3, 3.5, 2.6], 0.82, [1, 3]),
    );
    s.put({ x: 0.4, z: 4.1 }, () => wall([1.4, 0, 0, 0.9], 0.68, []));
    // buttresses outside
    for (const z of [-3, -1.3, 1.9]) {
      s.block(0.5, 1.9, 0.5, tone(c, 0.85), { x: 3.45, z, top: C.silver });
      if (z < 1) s.block(0.5, 2.3, 0.5, tone(c, 0.85), { x: -3.45, z, top: C.silver });
    }
    // two rafters are left
    for (const z of [-2.7, -1.2]) {
      s.beam([-3.1, 3.4, z], [0, 5.3, z], 0.2, C.woodDark);
      if (z < -2) s.beam([3.1, 3.3, z], [0, 5.3, z], 0.2, C.woodDark);
      else s.beam([3.0, 0.2, z + 0.8], [1.3, 2.7, z], 0.2, C.woodDark);
    }
    // the tower with its bell, the spire is tilted
    s.at(-2.15, 0, 3.1, () => {
      s.block(2.3, 4, 2.3, tone(c, 1.02), { top: C.slate });
      s.block(2.5, 0.2, 2.5, C.steel, { y: 2.5, top: C.silver });
      s.block(2.6, 0.22, 2.6, C.steel, { y: 4, top: C.slate });
      s.at(0, 0, 1.15, () => {
        s.extrude(
          [
            [-0.55, 0.05],
            [0.55, 0.05],
            [0.55, 1.4],
            [0, 2.05],
            [-0.55, 1.4],
          ],
          0.12,
          C.dark,
        );
        s.extrude(
          [
            [-0.3, 2.9],
            [0.3, 2.9],
            [0.3, 3.4],
            [0, 3.75],
            [-0.3, 3.4],
          ],
          0.08,
          C.dark,
        );
      });
      s.ring(4, 0, (i) =>
        s.block(0.36, i === 1 ? 0.8 : 1.5, 0.36, c, { x: 0.95, y: 4.2, z: 0.95, top: C.silver }),
      );
      s.beam([-1, 5.4, 0], [1, 5.4, 0], 0.16, C.woodDark);
      s.put({ y: 5.68, roll: 0.12, x: 0.1 }, () => {
        s.lathe(
          [
            [1.6, 0],
            [0.8, 1],
            [0, 2.4],
          ],
          [C.purple, tone(C.purple, 1.35)],
          { sides: 4, base: C.dark },
        );
        s.block(0.08, 0.7, 0.08, C.yellow, { y: 2.3 });
        s.block(0.36, 0.08, 0.08, C.yellow, { y: 2.68 });
      });
    });
    // inside: an altar with candles, pews, fallen stones, weeds
    s.block(1.7, 0.75, 0.7, C.steel, { x: 0.6, y: 0.14, z: -3.1, top: C.white });
    s.glow(() => {
      for (const x of [0.05, 1.15])
        s.at(x, 1.1, -3.1, () =>
          s.lathe(
            [
              [0.05, 0],
              [0.08, 0.1],
              [0, 0.28],
            ],
            [C.orange, C.yellow],
            { sides: 5 },
          ),
        );
    });
    for (const x of [0.05, 1.15])
      s.at(x, 0.89, -3.1, () => s.cyl(0.07, 0.22, C.bone, { sides: 6 }));
    for (const [x, z, a] of [
      [-1.4, -1.8, 0],
      [-1.4, -0.7, 0.05],
      [2.3, -1.7, 0],
      [2.2, -0.4, 0.4],
    ])
      s.put({ x, y: 0.14, z, turn: a }, () => {
        s.block(1.3, 0.38, 0.42, C.wood, { top: C.woodLight });
        s.block(1.3, 0.85, 0.12, C.wood, { z: 0.26, top: C.woodLight });
      });
    for (let i = 0; i < 9; i++)
      s.at(range(1, 2.9), 0.1, range(1, 3.8), () =>
        s.rock(range(0.18, 0.42), i % 3 ? c : C.steel, rnd, { sides: 6 }),
      );
    for (const [x, z] of [
      [-0.8, 1.6],
      [1.9, 0.6],
      [-2.7, 0.6],
      [2.8, 4],
      [-2.6, -3.4],
    ])
      s.at(x, 0.12, z, () => weeds(s, rnd, 8, 0.8));
  },
  parts: [
    {
      // the bell still swings in the wind
      at: [-2.15, 5.36, 3.1],
      motion: { kind: 'sway', angle: 0.3, period: 2.4 },
      build(s) {
        s.at(0, -0.95, 0, () => {
          s.lathe(
            [
              [0.5, 0],
              [0.38, 0.18],
              [0.3, 0.6],
              [0.12, 0.85],
            ],
            [C.yellow, C.gold, C.gold],
            { sides: 9 },
          );
          s.at(0, -0.1, 0, () => s.ball(0.12, C.coal, { sides: 6, rings: 4 }));
        });
      },
    },
  ],
});

export const zombieHand = model('zombie-hand', {
  tags: ['graveyard', 'spooky', 'halloween', 'zombie', 'spawn', 'danger'],
  // waving, holding a flower
  variants: 2,
  build(s, { rnd }) {
    blob(s, 0.62, tone(C.dirt, 0.75), rnd, { y: 0.03 });
    for (let i = 0; i < 8; i++)
      s.put({ x: Math.sin(i * 0.8) * 0.4, z: Math.cos(i * 0.8) * 0.36 }, () =>
        s.rock(0.13 + rnd() * 0.09, i % 3 ? C.dirt : tone(C.dirt, 1.25), rnd, { sides: 5 }),
      );
  },
  parts: [
    {
      at: [0, -0.05, 0],
      motion: { kind: 'sway', angle: 0.22, period: 1.5 },
      build(s, { variant }) {
        const z = ZOMBIE;
        s.cyl(0.13, 0.62, z, { sides: 7, top: 0.11 });
        // a torn sleeve
        s.lathe(
          [
            [0.17, 0],
            [0.19, 0.24],
            [0.165, 0.36],
          ],
          [C.purple, C.violet],
          { sides: 7, cap: false },
        );
        s.at(0, 0.6, 0, () => {
          s.block(0.36, 0.3, 0.17, z, { bevel: 0.04, top: tone(z, 1.15) });
          if (variant === 0) {
            [-0.135, -0.045, 0.045, 0.135].forEach((x, i) =>
              s.put({ x, y: 0.27, roll: -x * 1.4 }, () => {
                s.block(0.078, [0.22, 0.28, 0.26, 0.17][i], 0.11, z, { top: C.bone });
              }),
            );
            s.put({ x: 0.17, y: 0.08, roll: -0.9 }, () =>
              s.block(0.09, 0.24, 0.11, z, { top: C.bone }),
            );
          } else {
            for (let i = 0; i < 4; i++)
              s.block(0.24, 0.068, 0.1, tone(z, i % 2 ? 1.1 : 0.95), {
                x: -0.05,
                y: 0.01 + i * 0.072,
                z: 0.12,
              });
            // a daisy, held out to whoever comes by
            s.put({ x: 0.02, y: -0.12, z: 0.1, roll: 0.2 }, () => {
              s.cyl(0.035, 0.75, C.leaf, { sides: 5 });
              s.at(0, 0.8, 0.02, () => {
                s.ring(6, 0, () => s.block(0.13, 0.05, 0.22, C.white, { z: 0.15, top: C.white }));
                s.at(0, 0, 0, () => s.ball(0.11, C.yellow, { sides: 7, rings: 4, y: 0.03 }));
              });
            });
          }
        });
      },
    },
  ],
});

// ------------------------------------------------------------------------------------ lab

export const slimeTank = model('slime-tank', {
  tags: ['lab', 'slime', 'light', 'science', 'machine', 'spooky', 'objective'],
  solid: { r: 0.75, h: 2.7 },
  tint: SLIME,
  // somebody floats in it, burst
  variants: 2,
  build(s, { variant, tint, rnd }) {
    const burst = variant === 1;
    s.cyl(0.82, 0.16, C.slate, { sides: 12, cap: C.stone });
    s.at(0, 0.16, 0, () => s.cyl(0.74, 0.34, C.coal, { sides: 12, top: 0.68, cap: C.slate }));
    stripesRing(s, 0.79, 0.28);
    s.block(0.5, 0.22, 0.1, C.dark, { y: 0.24, z: 0.74 });
    s.glow(() => {
      [C.red, C.yellow, C.cyan].forEach((c, i) =>
        s.panel(0.08, 0.08, burst && i ? C.slate : c, { x: -0.15 + i * 0.15, y: 0.31, z: 0.8 }),
      );
    });
    const posts = (h: number) =>
      s.ring(4, 0.62, () => s.block(0.1, h, 0.08, C.steel, { y: 0.48 }), Math.PI / 4);
    const lid = () => {
      s.cyl(0.72, 0.24, C.coal, { sides: 12, cap: C.slate });
      s.at(0, 0.24, 0, () => s.cyl(0.46, 0.14, C.steel, { sides: 8, cap: C.stone }));
      s.at(0, 0.38, 0, () => s.torus(0.2, 0.045, C.red, { sides: 8, tube: 4 }));
      flat(s, 0.395, () => s.panel(0.36, 0.07, C.red, { y: -0.035 }));
      for (const a of [0.8, 2.4, 4.4])
        s.turn(a, () => s.at(0, 0.24, 0.58, () => s.cyl(0.06, 0.07, C.yellow, { sides: 6 })));
    };
    if (burst) {
      posts(1.1);
      s.glow(() =>
        s.at(0, 0.5, 0, () => s.cyl(0.55, 0.42, tint, { sides: 12, cap: tone(tint, 1.2) })),
      );
      // splinters of glass all around, the lid beside it, the slime ran out
      s.ring(9, 0.6, (i) => {
        const h = [0.7, 0.35, 0.9, 0.5, 0.3, 0.6, 1, 0.4, 0.55][i];
        s.sheet(
          [
            [-0.2, 0.5, 0],
            [0.2, 0.5, 0],
            [0.12, 0.5 + h * 0.6, 0],
            [-0.1, 0.5 + h, 0],
          ],
          C.glass,
          C.foam,
        );
      });
      s.glow(() => {
        s.at(0.3, 0, 0.95, () => blob(s, 0.85, tone(tint, 0.85), rnd, { y: 0.03 }));
        s.at(0.35, 0, 1, () => blob(s, 0.5, tint, rnd, { y: 0.045 }));
      });
      s.put({ x: -1.05, y: 0.42, z: 0.5, roll: 0.75, turn: 0.4 }, lid);
      s.pipe(
        [
          [0.5, 0.35, -0.5],
          [0.95, 0.3, -0.6],
          [1.05, 0.06, -0.35],
        ],
        0.07,
        C.coal,
        { sides: 6 },
      );
      return;
    }
    posts(1.75);
    s.glow(() => {
      s.at(0, 0.5, 0, () =>
        s.lathe(
          [
            [0.55, 0],
            [0.57, 0.5],
            [0.57, 1.2],
            [0.55, 1.72],
          ],
          [tone(tint, 0.62), tone(tint, 0.78), tone(tint, 0.95)],
          { sides: 12, cap: tint },
        ),
      );
      // the glass shines
      for (const [a, w, h, y] of [
        [-0.55, 0.09, 1.1, 0.9],
        [-0.32, 0.05, 0.6, 1.3],
      ])
        s.turn(a, () => s.panel(w, h, tone(tint, 1.5), { y, z: 0.585 }));
    });
    // a shy something with big eyes, front and back
    for (const a of [0.1, Math.PI + 0.3])
      s.turn(a, () => {
        s.at(0, 0.82, 0.565, () =>
          s.pixels(
            ['..###..', '.#####.', '.#####.', '#######', '#.###.#', '..#.#..', '.#..#..'],
            0.115,
            { '#': tone(C.moss, 0.75) },
          ),
        );
        s.glow(() =>
          s.mirror(() => s.disc(0.09, C.white, { sides: 6, x: 0.11, y: 1.42, z: 0.58 })),
        );
        s.mirror(() => s.disc(0.04, C.ink, { sides: 5, x: 0.1, y: 1.4, z: 0.592 }));
      });
    s.at(0, 2.22, 0, lid);
    // pipes to the machine behind it
    s.pipe(
      [
        [0.35, 2.35, -0.45],
        [0.55, 2.3, -0.85],
        [0.55, 0.1, -0.85],
      ],
      0.08,
      C.steel,
      { sides: 6 },
    );
    s.pipe(
      [
        [-0.35, 2.35, -0.45],
        [-0.5, 2.1, -0.8],
        [-0.5, 0.1, -0.8],
      ],
      0.06,
      C.orange,
      { sides: 6 },
    );
  },
  parts: [0, 1, 2, 3].map((i) => ({
    at: [Math.sin(i * 1.7 + 0.6) * 0.56, 0.62, Math.cos(i * 1.7 + 0.6) * 0.56],
    motion: [
      { kind: 'slide', to: [0, 1.45, 0], period: 3.2 + i * 0.5, phase: i * 0.27 },
      { kind: 'blink', period: 3.2 + i * 0.5, on: 0.47, phase: i * 0.27 },
    ],
    build(s, { variant, tint }) {
      if (variant === 0)
        s.glow(() => s.ball(0.07 + (i % 2) * 0.035, tone(tint, 1.6), { sides: 6, rings: 4 }));
    },
  })),
});

/** a yellow and black ring around a round base */
function stripesRing(s: Sculpt, r: number, y: number) {
  s.ring(12, 0, (i) => {
    const a = Math.PI / 12;
    const p = (q: number, h: number) => [Math.sin(q) * r, h, Math.cos(q) * r];
    s.poly(
      [p(-a, y - 0.09), p(a, y - 0.09), p(a, y + 0.09), p(-a, y + 0.09)],
      rgb(i % 2 ? C.yellow : C.ink),
    );
    s.poly([p(-a, y + 0.09), p(a, y + 0.09), [0, y + 0.09, 0]], rgb(i % 2 ? C.yellow : C.ink));
  });
}

export const labDesk = model('lab-desk', {
  tags: ['lab', 'table', 'science', 'cover', 'loot', 'furniture'],
  solid: { w: 2.2, d: 0.9, h: 1 },
  build(s) {
    s.block(2.2, 0.09, 0.9, C.silver, { y: 0.86, top: C.white });
    s.block(0.7, 0.82, 0.78, C.lilac, { x: -0.68, y: 0.04 });
    for (let i = 0; i < 3; i++) {
      s.panel(0.6, 0.22, C.steel, { x: -0.68, y: 0.1 + i * 0.25, z: 0.402 });
      s.block(0.2, 0.05, 0.05, C.slate, { x: -0.68, y: 0.2 + i * 0.25, z: 0.42 });
    }
    s.block(0.09, 0.86, 0.78, C.lilac, { x: 1, top: C.steel });
    s.block(1.3, 0.06, 0.6, C.steel, { x: 0.33, y: 0.3 });
    s.block(0.4, 0.34, 0.4, C.straw, { x: 0.2, y: 0.36, top: C.sand });
    s.at(0.72, 0.36, 0, () => s.cyl(0.14, 0.4, C.orange, { sides: 8, cap: C.coal }));
    s.at(0, 0.95, 0, () => {
      // flasks: a big round one over a burner, a cone, a rack of tubes
      s.at(-0.72, 0, -0.08, () => {
        s.ring(3, 0, () => s.beam([0, 0.3, 0.17], [0, 0, 0.24], 0.05, C.slate));
        s.cyl(0.07, 0.14, C.coal, { sides: 6 });
        s.glow(() => {
          s.at(0, 0.14, 0, () =>
            s.lathe(
              [
                [0.04, 0],
                [0.06, 0.05],
                [0, 0.16],
              ],
              [C.cyan, C.blue],
              { sides: 5 },
            ),
          );
          s.at(0, 0.5, 0, () => s.ball(0.24, SLIME, { sides: 9, rings: 6 }));
        });
        s.at(0, 0.7, 0, () => s.cyl(0.07, 0.26, C.glass, { sides: 7, top: 0.09, cap: C.foam }));
        s.pipe(
          [
            [0.04, 0.9, 0],
            [0.3, 1.02, 0],
            [0.42, 0.7, 0.02],
            [0.42, 0.42, 0.02],
          ],
          0.035,
          C.glass,
          { sides: 5 },
        );
      });
      s.at(-0.28, 0, -0.04, () => {
        s.glow(() =>
          s.lathe(
            [
              [0.2, 0],
              [0.12, 0.24],
            ],
            C.pink,
            { sides: 8, cap: tone(C.pink, 1.3) },
          ),
        );
        s.at(0, 0.24, 0, () =>
          s.lathe(
            [
              [0.12, 0],
              [0.06, 0.12],
              [0.08, 0.2],
            ],
            C.glass,
            { sides: 8, cap: C.foam },
          ),
        );
      });
      s.at(0.16, 0, -0.22, () => {
        s.block(0.5, 0.06, 0.16, C.wood);
        s.block(0.5, 0.05, 0.16, C.woodLight, { y: 0.17 });
        s.glow(() =>
          [C.cyan, C.yellow, C.orange, SLIME].forEach((c, i) =>
            s.at(-0.18 + i * 0.12, 0.05, 0, () => s.cyl(0.042, 0.28, c, { sides: 6 })),
          ),
        );
      });
      // the microscope
      s.put({ x: 0.72, z: -0.02, turn: -0.5 }, () => {
        s.block(0.3, 0.06, 0.4, C.coal, { top: C.slate });
        s.block(0.12, 0.42, 0.12, C.dark, { y: 0.05, z: -0.13 });
        s.block(0.24, 0.04, 0.24, C.slate, { y: 0.17, z: 0.05 });
        s.put({ y: 0.26, z: 0.08, tilt: -0.35 }, () => {
          s.cyl(0.06, 0.4, C.silver, { sides: 7 });
          s.at(0, 0.38, 0, () => s.cyl(0.08, 0.08, C.ink, { sides: 7 }));
        });
      });
      // notes with a mug on them
      s.put({ x: 0.22, z: 0.24, turn: 0.25 }, () => {
        s.block(0.4, 0.02, 0.28, C.white);
        for (const z of [-0.06, 0, 0.06]) s.block(0.28, 0.01, 0.025, C.blue, { y: 0.02, z });
      });
      s.at(0.5, 0, 0.26, () => s.cyl(0.07, 0.14, C.red, { sides: 7, cap: C.dirt }));
    });
  },
});

export const computerRack = model('computer-rack', {
  tags: ['lab', 'computer', 'machine', 'science', 'light', 'cover', 'objective'],
  solid: { w: 1.8, d: 0.8, h: 2.1 },
  build(s) {
    for (const [x, c] of [
      [-0.46, C.slate],
      [0.46, C.lilac],
    ] as const)
      s.at(x, 0, 0, () => {
        s.block(0.9, 2, 0.75, c, { y: 0.08, bevel: 0.05, top: tone(c, 1.35) });
        s.block(0.8, 0.1, 0.65, C.ink);
        s.panel(0.76, 1.8, C.dark, { y: 0.16, z: 0.385 });
        flat(s, 2.095, () => {
          for (let i = 0; i < 4; i++) s.panel(0.6, 0.06, C.ink, { y: -0.24 + i * 0.14 });
        });
      });
    // left: two tape reels and switches; right: a screen and rows of units
    s.at(-0.46, 0, 0.4, () => {
      for (const y of [1.6, 1.12]) {
        s.disc(0.21, C.silver, { sides: 10, y });
        s.disc(0.07, C.red, { sides: 6, y, z: 0.03 });
      }
      for (let i = 0; i < 5; i++)
        s.block(0.07, 0.14, 0.05, [C.white, C.yellow, C.white, C.red, C.white][i], {
          x: -0.26 + i * 0.13,
          y: 0.6 + (i % 2) * 0.03,
          z: 0.02,
        });
      s.panel(0.6, 0.18, C.slate, { y: 0.28 });
    });
    s.at(0.46, 0, 0.4, () => {
      s.glow(() => {
        s.panel(0.64, 0.46, tone(C.leaf, 0.55), { y: 1.4 });
        s.at(0, 1.45, 0.01, () =>
          s.pixels(['.####.', '#o##o#', '######', '#o#o##', '.####.'], 0.07, {
            '#': C.green,
            o: C.dark,
          }),
        );
      });
      for (let i = 0; i < 4; i++)
        s.block(0.66, 0.2, 0.04, i % 2 ? C.slate : C.coal, { y: 0.24 + i * 0.27 });
    });
    // cables from the lid down the back
    for (const [x, c] of [
      [-0.6, C.orange],
      [-0.3, C.yellow],
      [0.55, C.orange],
    ])
      s.pipe(
        [
          [x, 2, -0.26],
          [x, 2.2, -0.34],
          [x + 0.06, 2, -0.46],
          [x - 0.04, 0.06, -0.46],
        ],
        0.05,
        c,
        { sides: 5 },
      );
  },
  parts: [
    ...[0, 1, 2, 3].map((i): ModelPart => ({
      at: [0.46, 0.3 + i * 0.27, 0.45],
      motion: { kind: 'blink', period: 0.9 + i * 0.37, on: 0.6, phase: i * 0.3 },
      build(s) {
        s.glow(() => {
          for (let k = 0; k < 4; k++)
            s.panel(0.07, 0.08, [C.green, C.yellow, C.cyan, C.red][(k + i) % 4], {
              x: -0.24 + k * 0.13,
            });
        });
      },
    })),
    ...[1.6, 1.12].map((y): ModelPart => ({
      at: [-0.46, y, 0.415],
      motion: { kind: 'spin', axis: 'z', speed: 1.6 },
      build(s) {
        for (let k = 0; k < 3; k++)
          s.roll((k * Math.PI * 2) / 3, () => s.disc(0.05, C.dark, { sides: 6, y: 0.13 }));
      },
    })),
  ],
});

export const hospitalBed = model('hospital-bed', {
  tags: ['hospital', 'lab', 'furniture', 'cover', 'spooky'],
  solid: { w: 1.1, d: 2.2, h: 1 },
  tint: C.teal,
  // made, left in a hurry
  variants: 2,
  build(s, { variant, tint }) {
    s.mirror(() => {
      for (const z of [-0.85, 0.85]) {
        s.at(0.42, 0.09, z, () => wheel(s, 0.09, 0.07, C.steel, 6));
        s.block(0.07, 0.4, 0.07, C.steel, { x: 0.42, y: 0.14, z });
      }
    });
    s.block(1, 0.1, 2.05, C.steel, { y: 0.46, top: C.slate });
    s.block(0.94, 0.18, 1.96, C.white, { y: 0.56, bevel: 0.05 });
    // head and foot boards
    for (const [z, h] of [
      [-1.06, 0.62],
      [1.06, 0.42],
    ]) {
      s.block(1.06, h, 0.08, C.silver, { y: 0.5, z, top: C.white });
      s.panel(0.8, h * 0.5, tint, { y: 0.5 + h * 0.3, z: z + 0.045 });
    }
    s.put({ y: 0.72, z: -0.72, turn: variant ? 0.3 : 0 }, () =>
      s.block(0.66, 0.15, 0.4, C.foam, { bevel: 0.06, top: C.white }),
    );
    if (variant === 0) {
      s.block(1, 0.15, 1.24, tint, { y: 0.66, z: 0.34, bevel: 0.05, top: tone(tint, 1.1) });
      s.block(1.01, 0.16, 0.24, C.white, { y: 0.665, z: -0.26, bevel: 0.05 });
    } else {
      // the blanket hangs down, slippers wait, green footprints lead away
      s.put({ x: 0.2, y: 0.7, z: 0.5, turn: 0.25 }, () =>
        s.block(0.8, 0.12, 0.85, tint, { bevel: 0.05, top: tone(tint, 1.1) }),
      );
      s.put({ x: 0.56, y: 0.12, z: 0.55, roll: -0.12 }, () =>
        s.block(0.08, 0.66, 0.8, tone(tint, 0.9)),
      );
      s.put({ x: -0.8, z: 0.2, turn: -0.3 }, () =>
        s.mirror(() => s.block(0.13, 0.1, 0.3, C.pink, { x: 0.1, bevel: 0.04 })),
      );
      for (let i = 0; i < 4; i++)
        s.put({ x: -1 - i * 0.05 + (i % 2) * 0.24, z: 0.7 + i * 0.34 }, () =>
          flat(s, 0.025, () => s.panel(0.13, 0.26, ZOMBIE)),
        );
    }
    // the drip stand
    s.at(0.72, 0, -0.85, () => {
      s.ring(3, 0, () => s.beam([0, 0.08, 0], [0, 0.03, 0.22], 0.05, C.slate));
      s.cyl(0.035, 1.9, C.silver, { sides: 5 });
      s.block(0.4, 0.05, 0.05, C.silver, { y: 1.88 });
      s.glow(() => s.block(0.2, 0.32, 0.1, SLIME, { x: 0.14, y: 1.5, bevel: 0.03 }));
      s.pipe(
        [
          [0.14, 1.5, 0],
          [0.1, 1, 0.1],
          [-0.2, 0.85, 0.2],
        ],
        0.025,
        C.foam,
        { sides: 4 },
      );
    });
  },
});

export const lockerRow = model('locker-row', {
  tags: ['lab', 'school', 'furniture', 'hide', 'loot', 'cover'],
  solid: { w: 1.7, d: 0.6, h: 2 },
  tint: C.blue,
  // closed, one open
  variants: 2,
  build(s, { variant, tint }) {
    s.block(1.74, 0.1, 0.6, C.ink);
    for (let i = 0; i < 3; i++) {
      const x = -0.57 + i * 0.57;
      const c = tone(tint, 1 - i * 0.07);
      const open = variant === 1 && i === 1;
      s.at(x, 0.1, 0, () => {
        s.block(0.56, 1.9, 0.56, tone(c, 0.85), { top: tone(c, 1.25) });
        s.block(0.4, 0.05, 0.4, tone(c, 1.05), { y: 1.9 });
        const door = () => {
          s.block(0.5, 1.8, 0.05, c, { y: 0.05 });
          for (const y of [1.5, 1.6, 1.7]) s.panel(0.28, 0.045, C.dark, { y, z: 0.03 });
          s.block(0.05, 0.2, 0.06, C.silver, { x: 0.17, y: 0.9, z: 0.03 });
        };
        if (!open) {
          s.at(0, 0, 0.29, door);
          if (i === 0)
            s.at(-0.02, 1.15, 0.32, () =>
              s.pixels(['##.##', '#####', '.###.', '..#..'], 0.055, { '#': C.pink }),
            );
          if (i === 2)
            s.put({ y: 0.9, z: 0.335, roll: 0.2 }, () =>
              s.panel(0.2, 0.24, C.yellow, { x: -0.08 }),
            );
          return;
        }
        // a coat, a ball and a skull that says hello
        s.panel(0.48, 1.8, C.ink, { y: 0.05, z: 0.285 });
        s.put({ x: -0.25, z: 0.3, turn: -1.9 }, () => s.at(0.25, 0, 0, door));
        s.block(0.46, 0.05, 0.12, C.steel, { y: 1.35, z: 0.3 });
        s.at(0, 1.52, 0.3, () => s.ball(0.14, C.bone, { sides: 7, rings: 5 }));
        s.mirror(() => s.disc(0.04, C.ink, { sides: 5, x: 0.055, y: 1.54, z: 0.445 }));
        s.block(0.3, 0.7, 0.1, C.white, { y: 0.55, z: 0.31, top: C.silver });
        s.block(0.05, 0.6, 0.02, C.steel, { y: 0.55, z: 0.37 });
        s.at(0.08, 0.2, 0.33, () => s.ball(0.15, C.orange, { sides: 7, rings: 5 }));
      });
    }
  },
});

export const snackMachine = model('snack-machine', {
  tags: ['machine', 'light', 'loot', 'cover', 'food', 'abandoned'],
  solid: { w: 1.1, d: 0.85, h: 2 },
  tint: C.pink,
  // shining, smashed
  variants: 2,
  build(s, { variant, tint, rnd }) {
    const old = variant === 1;
    const c: Color = old ? mixColor(tint, C.rust, 0.45) : tint;
    s.put({ roll: old ? 0.07 : 0, y: old ? 0.02 : 0 }, () => {
      s.block(1.1, 1.95, 0.8, c, { y: 0.06, bevel: 0.06, top: tone(c, 1.2) });
      s.block(1, 0.1, 0.7, C.ink);
      s.panel(0.7, 1.24, C.ink, { x: -0.13, y: 0.55, z: 0.412 });
      const goods = [C.yellow, C.cyan, C.orange, C.green, C.violet, C.red, C.white, C.teal];
      for (let r = 0; r < 4; r++) {
        s.block(0.68, 0.04, 0.05, C.steel, { x: -0.13, y: 0.6 + r * 0.29, z: 0.425 });
        for (let i = 0; i < 4; i++) {
          if (old && (r * 3 + i * 5) % 4) continue;
          const item = () =>
            s.block(0.12, 0.19, 0.04, goods[(r * 3 + i) % 8], {
              x: -0.38 + i * 0.165,
              y: 0.64 + r * 0.29,
              z: 0.425,
            });
          if (old) item();
          else s.glow(item);
        }
      }
      s.panel(0.8, 0.2, C.dark, { x: -0.08, y: 0.22, z: 0.412 });
      // buttons, coin slot
      s.panel(0.2, 0.3, C.dark, { x: 0.38, y: 1.3, z: 0.412 });
      const pad = () => {
        for (let i = 0; i < 4; i++)
          s.panel(0.06, 0.06, old ? C.slate : C.green, {
            x: 0.34 + (i % 2) * 0.09,
            y: 1.36 + Math.floor(i / 2) * 0.1,
            z: 0.42,
          });
      };
      if (old) pad();
      else s.glow(pad);
      s.panel(0.05, 0.14, C.yellow, { x: 0.38, y: 1.02, z: 0.415 });
      const name = () => {
        s.panel(1, 0.2, old ? C.slate : C.white, { y: 1.77, z: 0.412 });
      };
      if (old) name();
      else s.glow(name);
      s.at(0, 1.795, 0.42, () => s.label('SNACK', 0.03, old ? C.coal : C.red));
      // a sweet on top, for the view from above
      s.at(0, 2.03, 0, () => {
        s.put({ y: 0.1 }, () => s.ball(0.19, C.yellow, { sides: 8, rings: 5 }));
        s.mirror(() =>
          s.put({ x: 0.17, y: 0.1, roll: -Math.PI / 2 }, () =>
            s.cyl(0.03, 0.2, C.orange, { top: 0.14, sides: 5 }),
          ),
        );
      });
    });
    if (!old) return;
    s.sheet(
      [
        [-0.4, 0.75, 0.44],
        [0, 0.6, 0.44],
        [0.1, 1, 0.44],
      ],
      C.glass,
      C.glass,
    );
    s.sheet(
      [
        [-0.47, 1.7, 0.44],
        [-0.45, 1.3, 0.44],
        [-0.2, 1.72, 0.44],
      ],
      C.glass,
      C.glass,
    );
    for (const [x, z, col] of [
      [-0.4, 0.8, C.yellow],
      [0.2, 0.95, C.cyan],
      [0.55, 0.7, C.red],
    ])
      s.put({ x, y: 0.01, z, turn: rnd() * 3 }, () =>
        s.block(0.26, 0.09, 0.16, col, { bevel: 0.03 }),
      );
    for (const [x, z] of [
      [-0.1, 0.65],
      [0.42, 1.05],
      [-0.65, 0.65],
    ])
      s.put({ x, z, turn: rnd() * 3 }, () =>
        s.sheet(
          [
            [-0.1, 0.03, 0.06],
            [0.12, 0.03, 0.05],
            [0.02, 0.06, -0.1],
          ],
          C.foam,
        ),
      );
  },
});

export const slimePuddle = model('slime-puddle', {
  tags: ['lab', 'slime', 'trap', 'danger', 'ground', 'light'],
  tint: SLIME,
  // a puddle, a trail of splashes
  variants: 2,
  build(s, { variant, tint, rnd, range }) {
    s.glow(() => {
      if (variant === 0) {
        blob(s, 1.1, tone(tint, 0.55), rnd, { sides: 13, y: 0.02 });
        blob(s, 0.9, tone(tint, 0.8), rnd, { sides: 12, y: 0.035 });
        s.at(-0.1, 0, 0.05, () => blob(s, 0.55, tint, rnd, { sides: 10, y: 0.05 }));
        s.put({ x: -0.35, z: -0.25, turn: 0.6 }, () =>
          flat(s, 0.075, () => s.panel(0.3, 0.09, tone(tint, 1.7))),
        );
      } else
        for (let i = 0; i < 5; i++)
          s.at(Math.sin(i * 1.3) * 0.35, 0, -1.2 + i * 0.6, () => {
            const r = range(0.2, 0.42);
            blob(s, r + 0.09, tone(tint, 0.55), rnd, { sides: 9, y: 0.02 });
            blob(s, r, tone(tint, 0.95), rnd, { sides: 9, y: 0.035 });
          });
    });
  },
  parts: [0, 1, 2].map((i) => ({
    at: [Math.sin(i * 2.2 + 0.5) * 0.45, 0.04, Math.cos(i * 2.2 + 0.5) * 0.4],
    motion: [
      { kind: 'pulse', amount: 0.75, period: 1.8 + i * 0.4, phase: i * 0.3 },
      { kind: 'blink', period: 1.8 + i * 0.4, on: 0.7, phase: i * 0.3 + 0.3 },
    ],
    build(s, { variant, tint }) {
      if (variant === 0) s.glow(() => s.dome(0.13, tone(tint, 1.35), { sides: 7, rings: 2 }));
    },
  })),
});

// ----------------------------------------------------------------------------------- pack

/** a colour as 0xrrggbb, lighter or darker (scenes want numbers) */
const tone16 = (c: number, k: number) =>
  tone(c, k).reduce((n, v) => n * 256 + Math.round(v * 255), 0);

/** a street along x at z: one `variant` of `road` per tile */
const street = (z: number, x0: number, x1: number, tiles: number[], first = 0): Placed[] =>
  Array.from({ length: Math.round((x1 - x0) / 4) }, (_, i) => ({
    model: road,
    x: x0 + 2 + i * 4,
    z,
    turn: Math.PI / 2,
    seed: i + 1 + first,
    variant: tiles[i % tiles.length],
  }));

/** a whole scene moved towards the viewer, to leave room for what is tall at the back */
const moved = (dz: number, list: Placed[]): Placed[] => list.map((p) => ({ ...p, z: p.z + dz }));

/** a pavement along x */
const pavement = (z: number, x0: number, x1: number, turn = 0, variant = 0): Placed[] =>
  Array.from({ length: Math.round((x1 - x0) / 4) }, (_, i) => ({
    model: sidewalk,
    x: x0 + 2 + i * 4,
    z,
    turn,
    seed: i + 1,
    variant,
  }));

export const PACK: ModelPack = {
  id: 'city',
  title: 'City & Survival',
  about:
    'A street that works intact and abandoned: vehicles, fences, houses, a graveyard and a secret lab.',
  models: [
    car,
    van,
    bus,
    motorbike,
    bicycle,
    shoppingCart,
    road,
    sidewalk,
    trafficLight,
    streetLamp,
    hydrant,
    dumpster,
    trashCan,
    trashBags,
    cityBench,
    busStop,
    phoneBooth,
    mailbox,
    newsBox,
    parkingMeter,
    roadCone,
    roadBarrier,
    concreteBarrier,
    manhole,
    streetSign,
    billboard,
    rubble,
    chainFence,
    brickWall,
    barricade,
    sandbagWall,
    razorWire,
    spikeTrap,
    tyreStack,
    pallet,
    fireBarrel,
    powerGenerator,
    workLight,
    ammoCrate,
    medTent,
    guardTower,
    cornerShop,
    diner,
    gasPump,
    gasStation,
    hotdogStand,
    apartmentHouse,
    highRise,
    waterTower,
    subwayEntrance,
    gravestone,
    crypt,
    graveTree,
    openGrave,
    coffin,
    churchRuin,
    zombieHand,
    slimeTank,
    labDesk,
    computerRack,
    hospitalBed,
    lockerRow,
    snackMachine,
    slimePuddle,
  ],
  scenes: [
    {
      id: 'downtown',
      title: 'Innenstadt',
      size: 13,
      ground: tone16(C.concrete, 0.62),
      sky: 0x1c1440,
      night: true,
      view: { yaw: 0.5, pitch: 0.5, dist: 33 },
      items: moved(3, [
        ...street(3, -12, 12, [0, 0, 1, 0, 0, 0]),
        ...pavement(0, -12, 12),
        ...pavement(6, -12, 12, Math.PI),
        { model: apartmentHouse, x: -9.6, z: -4.1, seed: 4 },
        { model: diner, x: -2, z: -3.5 },
        { model: cornerShop, x: 5.4, z: -3.6, seed: 2 },
        { model: highRise, x: -2.5, z: -10.2, variant: 1, seed: 3, scale: 0.8 },
        { model: highRise, x: 5.2, z: -10.4, seed: 8, scale: 0.75 },
        { model: waterTower, x: 10.8, z: -9 },
        { model: subwayEntrance, x: 10.6, z: -2.6 },
        { model: car, x: -8, z: 2, turn: Math.PI / 2, variant: 2 },
        { model: car, x: 5.4, z: 2, turn: Math.PI / 2, variant: 3 },
        { model: car, x: 0.6, z: 4, turn: -Math.PI / 2, tint: C.cyan },
        { model: bus, x: 9, z: 4.1, turn: -Math.PI / 2 },
        { model: van, x: -10, z: 4.05, turn: -Math.PI / 2, variant: 2 },
        { model: trafficLight, x: -4.7, y: 0.14, z: 6, turn: 0.4 },
        { model: trafficLight, x: 0.4, y: 0.14, z: 0.4, variant: 1 },
        { model: streetLamp, x: -7.2, y: 0.14, z: 0.5 },
        { model: streetLamp, x: 3, y: 0.14, z: 0.5 },
        { model: streetLamp, x: 5.4, y: 0.14, z: 6.5, turn: Math.PI },
        { model: billboard, x: -9.6, z: 9.4, turn: 0.35, variant: 2, scale: 0.85 },
        { model: busStop, x: 9.6, y: 0.1, z: 6.7, turn: Math.PI, tint: C.pink },
        { model: hotdogStand, x: 1.6, y: 0.14, z: 6.4, turn: 0.2 },
        { model: phoneBooth, x: 7.9, y: 0.14, z: 0 },
        { model: hydrant, x: -5.6, y: 0.14, z: 0.4 },
        { model: mailbox, x: 1.6, y: 0.14, z: -0.2 },
        { model: newsBox, x: -1.4, y: 0.14, z: 6, turn: 0.5 },
        { model: cityBench, x: -7.4, y: 0.14, z: 6.4, turn: Math.PI },
        { model: trashCan, x: -6, y: 0.14, z: 6.4, variant: 2 },
        { model: motorbike, x: 4.3, y: 0.1, z: 0.2, turn: 1.2 },
        { model: parkingMeter, x: 11.6, y: 0.14, z: 0.6 },
        { model: manhole, x: -1.7, y: 0.03, z: 2.1 },
        { model: streetSign, x: 3.4, y: 0.14, z: 6.7, variant: 4 },
      ]),
    },
    {
      id: 'last-stand',
      title: 'Letzte Bastion',
      size: 11,
      ground: 0x77755f,
      sky: 0xf0a878,
      view: { yaw: 0.55, pitch: 0.55, dist: 26 },
      items: moved(1.6, [
        ...street(2.4, -10, 10, [3, 0, 3, 0, 2], 2),
        ...pavement(-0.6, -10, 10, 0, 2),
        { model: cornerShop, x: 7.6, z: -4.2, variant: 2 },
        { model: apartmentHouse, x: -7.8, z: -4.7, variant: 2, seed: 2 },
        { model: guardTower, x: 2.4, z: -5.6, turn: 0.2 },
        { model: medTent, x: -1.9, z: -5.4, turn: 0.1 },
        { model: bus, x: -6.6, z: 3.2, turn: 1.25, variant: 1 },
        { model: car, x: 6.7, z: 3.4, turn: -1.1, variant: 1, tint: C.cyan },
        { model: sandbagWall, x: 0.4, z: 3.4, variant: 1 },
        { model: sandbagWall, x: 3.4, z: 3.9, turn: 0.15 },
        { model: barricade, x: -2.9, z: 5.2, turn: -0.15, variant: 1 },
        { model: barricade, x: 5.9, z: 0.9, turn: -0.2 },
        { model: razorWire, x: -1.2, z: 6.8, turn: 0.1 },
        { model: razorWire, x: 1.2, z: 7, turn: -0.05 },
        { model: razorWire, x: 3.6, z: 6.7, turn: -0.12 },
        { model: spikeTrap, x: 5.4, z: 6.4, turn: 0.2 },
        { model: powerGenerator, x: 5, z: -1.2, turn: -0.4 },
        { model: workLight, x: 3.3, z: 1.4, turn: 0.2 },
        { model: workLight, x: -2.7, z: 1.4, turn: -0.3 },
        { model: fireBarrel, x: 1.4, z: 0.2 },
        { model: ammoCrate, x: 0.3, z: 1.4, turn: 0.4, variant: 1 },
        { model: ammoCrate, x: -1, z: 0.6, turn: -0.3 },
        { model: pallet, x: -3.4, z: -1.2, variant: 2, turn: 0.2 },
        { model: tyreStack, x: 9.2, z: 0.4, variant: 2 },
        { model: rubble, x: -9.2, z: 0.6, seed: 2 },
        { model: rubble, x: 9.4, z: 2.6, variant: 1, seed: 5 },
        { model: concreteBarrier, x: -8.4, z: 7.4, turn: 0.4, variant: 2 },
        { model: concreteBarrier, x: -5.7, z: 7.9, turn: 0.05, variant: 1 },
        { model: streetLamp, x: 5.1, z: 1, variant: 2, turn: 0.5 },
        { model: streetSign, x: -3.7, z: 7.4, variant: 3, turn: 0.2 },
        { model: shoppingCart, x: 3.1, z: -1.4, turn: 2, variant: 1 },
        { model: roadCone, x: 7.6, z: 5.6, variant: 1 },
        { model: roadBarrier, x: 8.6, z: 5.7, turn: 0.3 },
        { model: chainFence, x: 10, z: -1.4, turn: 0 },
        { model: trashBags, x: 4.6, z: -3.4 },
        { model: manhole, x: 1.4, y: 0.02, z: 8.9, variant: 1 },
      ]),
    },
    {
      id: 'graveyard',
      title: 'Friedhof',
      size: 9,
      ground: 0x3c5f44,
      sky: 0x201848,
      night: true,
      view: { yaw: 0.45, pitch: 0.48, dist: 23 },
      items: moved(1.2, [
        { model: churchRuin, x: -4.4, z: -3.9, turn: 0.12 },
        { model: crypt, x: 4.4, z: -4.6, turn: -0.35 },
        { model: graveTree, x: 0.9, z: -5.6, scale: 1.2, seed: 3 },
        { model: graveTree, x: 7.6, z: 1.2, variant: 1, seed: 5, turn: -0.3, scale: 0.95 },
        ...[0, 4, 2].map((variant, i) => ({
          model: gravestone,
          x: 0.8 + i * 1.8,
          z: 0.2 + (i % 2) * 0.2,
          variant,
          seed: i + 1,
          turn: (i - 1) * 0.08,
        })),
        ...[3, 0, 1, 4].map((variant, i) => ({
          model: gravestone,
          x: -4.4 + i * 1.9,
          z: 4.6 - (i % 2) * 0.25,
          variant,
          seed: i + 5,
          turn: (1 - i) * 0.07,
        })),
        { model: openGrave, x: 5, z: 4.4, turn: -0.2 },
        { model: coffin, x: 2.5, z: 6.6, turn: 1.2, variant: 1 },
        { model: coffin, x: 7.9, z: 4.4, turn: 0.4 },
        { model: zombieHand, x: -4.3, z: 6.3, seed: 2 },
        { model: zombieHand, x: 0.9, z: 2, variant: 1, turn: 0.2 },
        { model: zombieHand, x: -0.6, z: 6.6, seed: 4, turn: -0.3 },
        ...[-7.8, -5.7, -3.6].map((x, i) => ({
          model: brickWall,
          x: x - 0.1,
          z: 8.4,
          variant: i === 1 ? 2 : 0,
          seed: i + 1,
          tint: C.stone,
        })),
        { model: streetLamp, x: -1.9, z: 8, variant: 1, turn: 0.4, scale: 0.85 },
        { model: cityBench, x: -7.4, z: 5.8, turn: 0.9, variant: 1 },
        { model: rubble, x: 0.3, z: -3.1, scale: 0.6 },
      ]),
    },
    {
      id: 'lab',
      title: 'Geheimlabor',
      size: 6.5,
      ground: tone16(C.lilac, 0.62),
      sky: 0x141030,
      night: true,
      view: { yaw: 0.6, pitch: 0.55, dist: 16 },
      items: [
        ...Array.from({ length: 6 }, (_, i) => [
          { model: brickWall, x: -5.4 + i * 2.1, z: -6.3, seed: i + 1, tint: C.lilac, scale: 1.05 },
          {
            model: brickWall,
            x: -6.6,
            z: -5.4 + i * 2.1,
            seed: i + 8,
            tint: C.lilac,
            turn: Math.PI / 2,
            scale: 1.05,
          },
        ]).flat(),
        { model: slimeTank, x: -4.6, z: -4.8, scale: 1.15 },
        { model: slimeTank, x: -2.4, z: -4.9, tint: C.pink, scale: 1.15 },
        { model: slimeTank, x: -0.2, z: -4.8, variant: 1, scale: 1.1 },
        { model: slimeTank, x: 2.4, z: -4.9, tint: C.cyan, scale: 1.15 },
        { model: computerRack, x: -5.5, z: -2.2, turn: Math.PI / 2 },
        { model: computerRack, x: -5.5, z: -0.1, turn: Math.PI / 2 },
        { model: labDesk, x: -1.6, z: -1.2, turn: 0.1 },
        { model: labDesk, x: 1.7, z: -1.6, turn: -0.15 },
        { model: lockerRow, x: 5, z: -5.2, variant: 1 },
        { model: hospitalBed, x: 4.9, z: -1.2, turn: -0.2, variant: 1 },
        { model: hospitalBed, x: 5, z: 2.6, turn: -0.1, tint: C.violet },
        { model: snackMachine, x: -5.4, z: 2.4, turn: 1.4 },
        { model: slimePuddle, x: 0.4, z: 1.4, scale: 1.2 },
        { model: slimePuddle, x: 0.5, z: -2.7, variant: 1, seed: 3, turn: 0.2 },
        { model: zombieHand, x: 0.4, z: 1.5, y: 0.02, scale: 0.9 },
        { model: powerGenerator, x: -4.6, z: 5, turn: 0.4 },
        { model: spikeTrap, x: 2.4, z: 3.9, turn: 0.1 },
        { model: roadBarrier, x: -0.6, z: 3.5, turn: 0.15 },
        { model: trashCan, x: 3, z: 0.9, variant: 1, turn: 0.8 },
        { model: workLight, x: -2.6, z: 2.6, turn: 0.7, scale: 0.9 },
      ],
    },
  ],
};
