import {
  alienCrystal,
  alienMushroom,
  asteroid,
  astronaut,
  blackHole,
  bubbleTree,
  cargoContainer,
  cargoShip,
  habitatModule,
  landingPad,
  launchTower,
  littleAlien,
  meteor,
  moonCrater,
  moonDome,
  moonFlag,
  moonLander,
  moonRock,
  moonRover,
  planet,
  rocketFuel,
  satellite,
  smallSun,
  solarPanel,
  spaceAntenna,
  spaceRocket,
  starFighter,
  ufo,
  warningBeacon,
} from '../../../models/packs/space.ts';
import type { Model } from '../../../models/model.ts';
import { TAU, type Planner, type Put } from '../planner.ts';
import { CUT, newFrame, type Track } from '../track.ts';

/** A big rock with a flat top that floats beside the road: its top, and how far down it reaches. */
export interface Isle {
  x: number;
  y: number;
  z: number;
  r: number;
  deep: number;
}

/** A place beside the road at `s`: `d` metres to the left, `h` over it. */
export const placeAt = (t: Track, s: number, d: number, h = 0) => {
  const f = t.frame(s, newFrame());
  // (level, whatever the bank)
  const l = Math.hypot(f.bx, f.bz);
  return { x: f.x + (f.bx / l) * d, y: f.y + h, z: f.z + (f.bz / l) * d };
};

const GEMS = [0x3ef2ff, 0xff4fd8, 0xb36bff, 0xffd23f];

/** the station's middle along the lap, and the wheel that turns round the road there (m) */
export const STATION = { s: 540, wheel: 533, r: 21 };

/** The rocks people and others live on. */
export const islesOf = (t: Track) => ({
  /** ahead on the left of the start straight */
  launch: { ...placeAt(t, 88, 44, -3), r: 17, deep: 20 },
  /** beside the straight after the hairpin */
  base: { ...placeAt(t, 1078, 41, -1.2), r: 31, deep: 30 },
  /** straight ahead when the road comes down to the hairpin */
  garden: { ...placeAt(t, 1012, 46, -2), r: 21, deep: 24 },
});

/** the sun in the middle of the spiral */
export const sunAt = (t: Track) => {
  const [a, b] = [t.frame(230, newFrame()), t.frame(430, newFrame())];
  return { x: (a.x + b.x) / 2, y: -1, z: (a.z + b.z) / 2, r: 15 };
};

/** the black hole between the start straight and the way back */
export const holeAt = (t: Track) => {
  const { x, z } = t.frame(0, newFrame());
  return { x: x - 6, y: -13, z: z + 84, r: 34 };
};

/** Sternenstraße: a rocket base, a sun with planets, a black hole, a moon base, friendly aliens. */
export function space(p: Planner) {
  const { t } = p;
  const b = t.box;
  const mid = { x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2 };
  const { launch, base, garden } = islesOf(t);
  const sun = sunAt(t),
    hole = holeAt(t);
  /** on a rock: `out` metres from its middle, to the side `a` (rad) */
  const on = (i: Isle, m: Model, out: number, a: number, turn: number, o: Put = {}) =>
    p.put(m, { x: i.x + Math.cos(a) * out, z: i.z + Math.sin(a) * out }, turn, { y: i.y, ...o });

  // ---- the landmarks
  p.put(smallSun, sun, 0, { scale: sun.r, y: sun.y, moves: true, r: sun.r * 1.5 });
  for (const [variant, r, scale, speed, y] of [
    [0, 28, 2.6, 0.22, 1],
    [1, 38, 2.8, -0.13, -4],
  ])
    p.put(planet, sun, 0, { variant, scale, y: sun.y + y, orbit: { r, speed } });
  p.put(blackHole, hole, 0, { scale: hole.r / 2.8, y: hole.y, moves: true, r: hole.r });

  // ---- the launch pad
  on(launch, spaceRocket, 0, 0, 0.6, { scale: 2.7, variant: 1, r: 5 });
  on(launch, launchTower, 8, 2.6, 0.6, { scale: 2.6, r: 5, extra: true });
  on(launch, rocketFuel, 10, 0.4, 1, { scale: 2, r: 3, extra: true });
  on(launch, cargoContainer, 11, 1.5, 0.5, { scale: 1.8, r: 2.5, extra: true });

  // ---- the moon base
  const toRoad = Math.PI / 2;
  on(base, moonDome, 12, 2.7, toRoad, { scale: 2.1, r: 9 });
  on(base, habitatModule, 13, -1.9, toRoad, { scale: 1.9, variant: 1, r: 5 });
  on(base, habitatModule, 13, -1.25, toRoad, { scale: 1.9, r: 5, extra: true });
  on(base, landingPad, 13, 0.15, 0, { scale: 1.7, r: 7 });
  on(base, moonLander, 13, 0.15, 0.7, { scale: 1.7, r: 1, extra: true });
  on(base, moonRover, 23, -0.45, 2.6, { scale: 1.7, r: 3, extra: true });
  on(base, spaceAntenna, 23, 2.0, 1, { scale: 2.6, r: 2, extra: true });
  on(base, solarPanel, 24, 1.35, toRoad, { scale: 3, r: 2 });
  on(base, solarPanel, 24, 1.1, toRoad, { scale: 3, r: 2 });
  on(base, moonFlag, 27, 0.35, toRoad, { scale: 1.8, r: 1 });
  on(base, astronaut, 26, 0.2, toRoad, { scale: 1.8, r: 1 });
  on(base, moonCrater, 24, -2.4, 0, { scale: 1.6, r: 4, extra: true });
  on(base, moonCrater, 4, 1.7, 1, { scale: 1.8, r: 4, extra: true });

  // ---- the garden of the others
  on(garden, bubbleTree, 7, 0.4, 0, { scale: 2.6, r: 4 });
  on(garden, bubbleTree, 11, 2.4, 1, { scale: 2.2, variant: 1, r: 3, extra: true });
  on(garden, alienMushroom, 10, -1.4, 0, { scale: 2.6, r: 3 });
  on(garden, littleAlien, 17, 0.05, 1.2, { scale: 2, r: 1 });

  // ---- the ways off the road
  const [jump, secret] = t.cuts;
  // somebody waves beside the gap in the barrier, as if there was something to see
  const hint = p.beside(secret.s0 + 17, -1, 1.7, 1.3);
  if (hint) p.put(littleAlien, hint, p.toDrivers(hint, 0.8), { scale: 2, tint: 0x6fdc4a, r: 1.3 });
  // … and lives in there, with a treasure of crystals
  const den = CUT * (secret.i + 1) + secret.len / 2;
  for (const [s, side, m, scale] of [
    [-7, 1, alienCrystal, 2.6],
    [1, 1, littleAlien, 2],
    [8, 1, alienCrystal, 2],
    [-9, -1, alienCrystal, 2.1],
    [0, -1, alienCrystal, 3],
    [8, -1, alienCrystal, 1.8],
  ] as const) {
    const at = placeAt(t, den + s, side * 9.6);
    p.put(m, at, side > 0 ? Math.PI / 2 : -Math.PI / 2, {
      scale,
      y: at.y - 0.45,
      variant: m === alienCrystal ? 1 : 0,
      tint: m === alienCrystal ? GEMS[(s + 9) % GEMS.length] : 0x6fdc4a,
      r: 1,
    });
  }
  // the edge of the void
  for (const side of [1, -1]) {
    const at = placeAt(t, CUT * (jump.i + 1) + jump.gap[0] - 5, side * 10);
    p.put(warningBeacon, at, 0, { scale: 2, y: at.y - 1.3, r: 1.2 });
  }

  // ---- close to the road, on little rocks of their own
  p.along(5, 1.5, [0.6, 4], (at) =>
    p.put(littleAlien, at, p.toDrivers(at, 0.7), {
      scale: 1.9,
      variant: p.rnd() < 0.5 ? 1 : 0,
      tint: [0x6fdc4a, 0xff8ad8, 0x3ef2ff, 0xffd23f][Math.floor(p.rnd() * 4)],
      r: 1.5,
    }),
  );
  p.along(20, 2, [0.6, 6], (at) =>
    p.put(alienCrystal, at, p.range(0, TAU), {
      scale: p.range(1.8, 3),
      variant: 1,
      tint: GEMS[Math.floor(p.rnd() * GEMS.length)],
      r: 2,
    }),
  );
  p.along(14, 2, [1, 9], (at) =>
    p.put(moonRock, at, p.range(0, TAU), { scale: p.range(1.8, 3), r: 2, extra: true }),
  );
  // satellites look in; big asteroids with crystals or fire in them
  p.along(2, 4, [3, 7], (at) =>
    p.put(satellite, at, p.range(0, TAU), { scale: 2.4, y: at.y + p.range(3, 6), moves: true }),
  );
  p.scatter(5, 12, 30, (x, z) =>
    p.put(asteroid, { x, z }, p.range(0, TAU), {
      scale: p.range(5, 9),
      y: p.range(-22, 14),
      variant: 2 + Math.floor(p.rnd() * 2),
      r: 11,
      extra: true,
    }),
  );

  // ---- traffic
  p.put(ufo, hole, 0, { scale: 3.4, y: 13, orbit: { r: 40, speed: 0.3 } });
  for (const [i, r] of [104, 113].entries())
    p.put(starFighter, mid, 0, {
      scale: 2.2,
      y: 37 + i * 1.5,
      variant: 1,
      tint: i ? 0xff4fd8 : 0x3ef2ff,
      orbit: { r, speed: 0.24 },
    });
  p.put(cargoShip, mid, 0, { scale: 3, y: 46, variant: 1, orbit: { r: 150, speed: -0.05 } });
  p.put(meteor, mid, 0, { scale: 9, y: 26, variant: 1, orbit: { r: 215, speed: 0.06 } });
}
