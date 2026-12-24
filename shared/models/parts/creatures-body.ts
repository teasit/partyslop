/**
 * How the creatures (../packs/creatures.ts) are put together: rounded bodies, eyes that blink, and
 * legs, wings and tails that all keep the same time. For another animal or a boss of your own, too:
 *
 *   export const calf = model('calf', {
 *     tags: ['animal', 'walks'],
 *     build: none,
 *     parts: [
 *       trunk((s) => hull(s, C.wood, [-0.4, 0.6, 0.3, 0.3], [0.4, 0.6, 0.4, 0.4])),
 *       ...head([0, 0.8, 0.45], (s) => …, (s) => lids(s, EYES, C.wood)),
 *       ...fourLegs({ x: 0.14, front: 0.3, back: -0.3, h: 0.45 }, (s) => paw(s, 0.45, 0.1, C.wood)),
 *     ],
 *   });
 *
 * **Time.** One stride (left and right) takes `WALK_PERIOD`, for all of them. Whatever else moves
 * takes a whole fraction of it, or `SLOW_PERIOD` (floating, breathing, tails). At t = 0 every
 * creature stands at rest; a game that stops its creature stops the time there. Eyes are shut for a
 * moment only at the end of every fourth stride, so a sprite sheet of one loop never catches it.
 */
import type { BuildContext, Model, ModelPart, Motion } from '../model.ts';
import { C } from '../palette.ts';
import { rgb, tone, type Color, type Sculpt, type V3 } from '../sculpt.ts';

/** one stride (left and right), s */
export const WALK_PERIOD = 0.8;
/** what floats, breathes or wags takes its time: two strides, s */
export const SLOW_PERIOD = WALK_PERIOD * 2;
/** so many frames make a smooth loop of `loopOf` seconds in a sprite sheet (4 will do for a crowd that walks) */
export const FRAMES = 8;
/** how often the eyes blink, s */
const BLINK_PERIOD = WALK_PERIOD * 4;

const TAU = Math.PI * 2;

/**
 * After how many seconds the creature looks the same again: the length of its sprite sheet.
 *
 *   modelFrames(cow, { view: 'side', turn: Math.PI / 2 }, FRAMES, loopOf(cow))
 */
export const loopOf = (m: Model): number =>
  (m.parts ?? []).some((p) =>
    [p.motion].flat().some((q) => {
      if (q.kind === 'blink') return false;
      const n = q.kind === 'spin' ? (q.speed * WALK_PERIOD) / TAU : WALK_PERIOD / q.period;
      return Math.abs(n - Math.round(n)) > 1e-6 || Math.round(n) === 0;
    }),
  )
    ? SLOW_PERIOD
    : WALK_PERIOD;

/** a model of moving parts only */
export const none = () => {};

export type Draw = (s: Sculpt, c: BuildContext) => void;

// ------------------------------------------------------------------ motions

/** the leg's swing around the hip; `phase` 0.5: the other leg */
export const swing = (angle: number, phase = 0): Motion => ({
  kind: 'sway',
  axis: 'x',
  angle,
  period: WALK_PERIOD,
  phase,
});
/** the body's little bounce: twice per stride */
export const bounce = (height: number, phase = 0): Motion => ({
  kind: 'bob',
  height,
  period: WALK_PERIOD / 2,
  phase,
});
/** hovering, swimming */
export const float = (height: number, phase = 0): Motion => ({
  kind: 'bob',
  height,
  period: SLOW_PERIOD,
  phase,
});
/** a slow swing: tails, tentacles, heads that look about */
export const wag = (
  axis: 'x' | 'y' | 'z',
  angle: number,
  phase = 0,
  period = SLOW_PERIOD,
): Motion => ({ kind: 'sway', axis, angle, period, phase });
/** off the ground and back once per stride */
export const hop = (height: number, phase = 0): Motion => ({
  kind: 'slide',
  to: [0, height, 0],
  period: WALK_PERIOD,
  phase,
});
/** a rotor, a wheel: whole turns per stride (sheets close) */
export const whirl = (turns: number, axis: 'x' | 'y' | 'z' = 'y'): Motion => ({
  kind: 'spin',
  axis,
  speed: (turns * TAU) / WALK_PERIOD,
});
const SHUT: Motion = { kind: 'blink', period: BLINK_PERIOD, on: 0.045, phase: 0.06 };

// ------------------------------------------------------------------ shapes

/** One rib of a `hull`: where along z, the height of its middle, its width and height. */
export type Rib = [z: number, y: number, w: number, h: number];
export interface Coat {
  top: Color;
  side?: Color;
  belly?: Color;
  /** how much the corners are cut off (0: a box, 0.586: round; default 0.5) */
  cut?: number;
  /** no lids at the ends: they are inside something else */
  open?: boolean;
}

/**
 * A rounded body lying along z, skinned over ribs from the back to the front: animals, fish, heads.
 * The back, the sides and the belly may have their own colours. A rib without size is a point.
 */
export function hull(s: Sculpt, c: Color | Coat, ...ribs: Rib[]) {
  const coat: Coat = typeof c === 'object' && 'top' in c ? c : { top: c };
  const [top, side, belly] = [
    rgb(coat.top),
    rgb(coat.side ?? coat.top),
    rgb(coat.belly ?? tone(coat.side ?? coat.top, 0.86)),
  ];
  // from the lower right corner round to the left
  const face = [side, top, top, top, side, belly, belly, belly];
  const k = 1 - (coat.cut ?? 0.5);
  const corner = ([z, y, w, h]: Rib, i: number): V3 => {
    const [a, b] = [w / 2, h / 2];
    const [px, py] = [
      [a, -b * k],
      [a, b * k],
      [a * k, b],
      [-a * k, b],
      [-a, b * k],
      [-a, -b * k],
      [-a * k, -b],
      [a * k, -b],
    ][i % 8];
    return [px, y + py, z];
  };
  const point = (r: Rib) => r[2] < 1e-4 && r[3] < 1e-4;
  for (let j = 0; j + 1 < ribs.length; j++) {
    const [p, q] = [ribs[j], ribs[j + 1]];
    for (let i = 0; i < 8; i++) {
      const [q0, p0, p1, q1] = [corner(q, i), corner(p, i), corner(p, i + 1), corner(q, i + 1)];
      s.poly(point(q) ? [q0, p0, p1] : point(p) ? [q0, p0, q1] : [q0, p0, p1, q1], face[i]);
    }
  }
  if (coat.open) return;
  const ring = (r: Rib) => Array.from({ length: 8 }, (_, i) => corner(r, i));
  const [first, last] = [ribs[0], ribs[ribs.length - 1]];
  if (!point(first)) s.poly(ring(first).reverse(), side);
  if (!point(last)) s.poly(ring(last), side);
}

/** One rib of a `column`: its height, the z of its middle, its width and depth. */
export type Slab = [y: number, z: number, w: number, d: number];
export interface Clothes {
  back: Color;
  side?: Color;
  front?: Color;
  cut?: number;
  open?: boolean;
}

/** A `hull` that stands: slabs from the bottom up. Torsos, necks, legs, birds. */
export function column(s: Sculpt, c: Color | Clothes, ...slabs: Slab[]) {
  const coat: Coat =
    typeof c === 'object' && 'back' in c
      ? { top: c.back, side: c.side, belly: c.front ?? c.side ?? c.back, cut: c.cut, open: c.open }
      : { top: c, belly: c };
  s.tilt(-Math.PI / 2, () => hull(s, coat, ...slabs.map(([y, z, w, d]): Rib => [y, -z, w, d])));
}

/**
 * A round, bent thing through points, getting thinner from r to r2: tails, horns, arms, tentacles.
 * One skin with a ring at every bend, so it needs far fewer triangles than `Sculpt.pipe`.
 */
export function tube(s: Sculpt, c: Color, [r, r2]: [number, number], ...pts: V3[]) {
  const SIDES = 6;
  const n = pts.length - 1;
  const minus = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const norm = (a: V3): V3 => {
    const l = Math.hypot(...a) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  };
  const cross = (a: V3, b: V3): V3 => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  // a side axis that turns with the bends, without a twist
  let u: V3 = [1, 0, 0];
  const rings = pts.map((p, i) => {
    const t = norm(minus(pts[Math.min(n, i + 1)], pts[Math.max(0, i - 1)]));
    if (!i && Math.abs(t[0]) > 0.9) u = [0, 0, 1];
    const v = norm(cross(t, u));
    u = cross(v, t);
    const q = r + ((r2 - r) * i) / n;
    return Array.from({ length: SIDES }, (_, k): V3 => {
      const a = ((k + 0.5) / SIDES) * TAU;
      const [x, y] = [Math.cos(a) * q, Math.sin(a) * q];
      return [p[0] + u[0] * x + v[0] * y, p[1] + u[1] * x + v[1] * y, p[2] + u[2] * x + v[2] * y];
    });
  });
  const col = rgb(c);
  for (let i = 0; i < n; i++)
    for (let k = 0; k < SIDES; k++) {
      const j = (k + 1) % SIDES;
      s.poly([rings[i][k], rings[i][j], rings[i + 1][j], rings[i + 1][k]], col);
    }
  s.poly([...rings[0]].reverse(), col);
  s.poly(rings[n], col);
}

/** An egg-shaped lump, its middle at the origin: cheeks, noses, tufts of wool. */
export const lump = (s: Sculpt, w: number, h: number, d: number, c: Color, sides = 6, rings = 4) =>
  s.scaled([w, h, d], () => s.ball(0.5, c, { sides, rings }));

/** A flat, pointed leaf standing on the origin, seen from both sides: ears, fins, feathers. */
export function blade(
  s: Sculpt,
  w: number,
  h: number,
  c: Color,
  back: Color = tone(c, 0.8),
  d = 0,
) {
  const half = w / 2;
  s.sheet(
    [
      [-half * 0.7, 0, 0],
      [half * 0.7, 0, 0],
      [half, h * 0.45, d],
      [0, h, d * 0.4],
      [-half, h * 0.45, d],
    ],
    c,
    back,
  );
}

/** A pointed ear standing on the origin, open to +z (a tooth, a spike, a beak: without `inner`). */
export function spike(s: Sculpt, w: number, h: number, d: number, c: Color, inner?: Color) {
  const [a, f, b] = [w / 2, d * 0.35, -d * 0.65];
  const tip = [0, h, 0];
  s.poly([[-a, 0, f], [a, 0, f], tip], rgb(c));
  s.poly([[a, 0, f], [0, 0, b], tip], tone(c, 0.88));
  s.poly([[0, 0, b], [-a, 0, f], tip], tone(c, 0.94));
  s.poly(
    [
      [-a, 0, f],
      [0, 0, b],
      [a, 0, f],
    ],
    tone(c, 0.6),
  );
  if (inner !== undefined)
    s.poly(
      [
        [-a * 0.6, h * 0.06, f * 0.94 + 0.012],
        [a * 0.6, h * 0.06, f * 0.94 + 0.012],
        [0, h * 0.72, f * 0.28 + 0.012],
      ],
      rgb(inner),
    );
}

export type Look = 'dark' | 'white' | Color;
/**
 * An eye looking to +z, its middle at the origin. `'dark'`: one big, friendly button with a glint
 * (animals). `'white'` or a colour: with a pupil (monsters); they are seen from further away.
 */
export function eye(s: Sculpt, r: number, look: Look = 'dark', { x = 0, y = 0 } = {}) {
  const white = look !== 'dark';
  const c = look === 'white' ? C.white : look === 'dark' ? C.ink : look;
  s.scaled([1, 1.15, 1], () => s.cyl(r, r * 0.5, c, { axis: 'z', top: r * 0.78, sides: 8 }));
  if (white) {
    s.disc(r * 0.42, C.ink, { sides: 6, x: x * r, y: y * r, z: r * 0.5 + 0.012 });
    s.disc(r * 0.15, C.white, { sides: 4, x: (x - 0.16) * r, y: (y + 0.2) * r, z: r * 0.5 + 0.02 });
  } else s.disc(r * 0.3, C.white, { sides: 5, x: -0.22 * r, y: 0.34 * r, z: r * 0.5 + 0.012 });
}

/** where a pair of eyes sits: x (the left one mirrored), y, z, and how far they look outwards */
export interface Eyes {
  x: number;
  y: number;
  z: number;
  r: number;
  turn?: number;
  tilt?: number;
}
const pair = (s: Sculpt, e: Eyes, fn: (side: number) => void) => {
  for (const side of [1, -1])
    s.put({ x: e.x * side, y: e.y, z: e.z, turn: (e.turn ?? 0) * side, tilt: e.tilt }, () =>
      fn(side),
    );
};
/** Both eyes (`squint`: how far the pupils look to the nose). */
export const eyes = (s: Sculpt, e: Eyes, look?: Look, squint = 0.15) =>
  pair(s, e, (side) => eye(s, e.r, look, { x: -side * squint }));
/** The same eyes shut: a lid over each, and the line where it meets. */
export const lids = (s: Sculpt, e: Eyes, c: Color) =>
  pair(s, e, () => {
    s.scaled([1, 1.15, 1], () =>
      s.cyl(e.r * 1.12, e.r * 0.62, tone(c, 0.92), { axis: 'z', top: e.r * 0.85, sides: 8 }),
    );
    s.panel(e.r * 1.5, e.r * 0.28, C.ink, { y: -e.r * 0.4, z: e.r * 0.62 + 0.012 });
  });

// ------------------------------------------------------------------ parts

/** The body, bouncing a little with every step. */
export const trunk = (build: Draw, bob = 0.02, ...more: Motion[]): ModelPart => ({
  build,
  motion: [bounce(bob), ...more],
});

/** A head on its neck joint: it bounces with the body and nods. `shut`: its closed eyes. */
export function head(
  at: V3,
  build: Draw,
  shut?: Draw,
  motion: Motion[] = [bounce(0.02), wag('x', 0.05, 0, WALK_PERIOD)],
): ModelPart[] {
  const parts: ModelPart[] = [{ at, build, motion }];
  if (shut) parts.push({ at, build: shut, motion: [...motion, SHUT] });
  return parts;
}

export interface Legs {
  /** from the middle to the leg, m */
  x: number;
  /** the hip's height: `build` draws down from the origin to −h */
  h: number;
  /** how far the leg swings (rad) */
  angle?: number;
}

/** Four legs that trot: the diagonal ones together. `side` 1 is the creature's left (+x). */
export const fourLegs = (
  { x, h, front, back, angle = 0.45 }: Legs & { front: number; back: number },
  build: (s: Sculpt, c: BuildContext, leg: { front: boolean; side: 1 | -1 }) => void,
): ModelPart[] =>
  ([1, -1] as const).flatMap((side) =>
    [true, false].map((isFront) => ({
      at: [x * side, h, isFront ? front : back] as V3,
      build: (s: Sculpt, c: BuildContext) =>
        s.scaled([side, 1, 1], () => build(s, c, { front: isFront, side })),
      motion: swing(angle, isFront === (side === 1) ? 0 : 0.5),
    })),
  );

/** Two legs, one after the other. */
export const twoLegs = (
  { x, h, z = 0, angle = 0.5 }: Legs & { z?: number },
  build: (s: Sculpt, c: BuildContext, side: 1 | -1) => void,
): ModelPart[] =>
  ([1, -1] as const).map((side) => ({
    at: [x * side, h, z],
    build: (s, c) => s.scaled([side, 1, 1], () => build(s, c, side)),
    motion: swing(angle, side === 1 ? 0 : 0.5),
  }));

/** Two arms hanging from the shoulders, against the legs; drawn like `twoLegs`. */
export const twoArms = (
  { x, h, z = 0, angle = 0.4, bob = 0.02 }: Legs & { z?: number; bob?: number },
  build: (s: Sculpt, c: BuildContext, side: 1 | -1) => void,
): ModelPart[] =>
  ([1, -1] as const).map((side) => ({
    at: [x * side, h, z],
    build: (s, c) => s.scaled([side, 1, 1], () => build(s, c, side)),
    motion: [bounce(bob), swing(angle, side === 1 ? 0.5 : 0)],
  }));

/**
 * Two wings beating together: `build` draws the left one along +x from its joint. Fast ones start
 * raised, so that a sheet of a few frames shows them up and down.
 */
export const wings = (
  at: V3,
  build: Draw,
  {
    angle = 0.6,
    period = WALK_PERIOD / 2,
    phase = period < WALK_PERIOD ? 0.25 : 0,
    motion = [],
  }: { angle?: number; period?: number; phase?: number; motion?: Motion[] } = {},
): ModelPart[] =>
  ([1, -1] as const).map((side) => ({
    at: [at[0] * side, at[1], at[2]],
    build: (s, c) => s.scaled([side, 1, 1], () => build(s, c)),
    motion: [...motion, { kind: 'sway', axis: 'z', angle: angle * side, period, phase }],
  }));

/** A tail wagging from its root. */
export const tail = (
  at: V3,
  build: Draw,
  {
    axis = 'y',
    angle = 0.35,
    period = WALK_PERIOD,
    bob = 0.02,
  }: {
    axis?: 'x' | 'y' | 'z';
    angle?: number;
    period?: number;
    bob?: number;
  } = {},
): ModelPart => ({ at, build, motion: [bounce(bob), wag(axis, angle, 0, period)] });

/** A sturdy leg from the hip (the origin) down to a hoof or paw at −h. */
export function paw(
  s: Sculpt,
  h: number,
  r: number,
  c: Color,
  {
    foot = tone(c, 0.7),
    toe = 0.3,
    top = r * 1.15,
    footH = Math.min(0.12, h * 0.3),
  }: { foot?: Color; toe?: number; top?: number; footH?: number } = {},
) {
  s.at(0, -h, 0, () => {
    column(
      s,
      { back: foot, cut: 0.4 },
      [0, r * toe, r * 2.1, r * (2.1 + toe)],
      [footH, r * toe * 0.5, r * 1.9, r * (1.9 + toe * 0.5)],
    );
    column(
      s,
      { back: c, cut: 0.4, open: true },
      [footH, 0, r * 1.7, r * 1.7],
      [h, 0, top * 2, top * 2],
    );
  });
}

/**
 * A figure on two legs, 1.8 m tall: feet at 0, hips at 0.56, shoulders at 1.06, the head from 1.12
 * to 1.75 – a big head, short legs, like the avatars. `leg` and `arm` hang down from the origin and
 * are drawn for the left side; `torso` is drawn from the ground, `head` from the neck.
 */
export interface Figure {
  /** another size: 0.8 is a child, 1.4 a giant */
  k?: number;
  torso: Draw;
  head: Draw;
  /** the closed eyes */
  shut?: Draw;
  leg: (s: Sculpt, c: BuildContext, side: 1 | -1) => void;
  arm: (s: Sculpt, c: BuildContext, side: 1 | -1) => void;
  /** from the middle to a leg and to a shoulder, m */
  hip?: number;
  shoulder?: number;
  /** how far the legs and arms swing (rad) */
  stride?: number;
  reach?: number;
  /** the whole upper body tips from side to side (rad) */
  sway?: number;
}
export function figure({
  k = 1,
  torso,
  head: top,
  shut,
  leg,
  arm,
  hip = 0.13,
  shoulder = 0.31,
  stride = 0.5,
  reach = 0.4,
  sway = 0.03,
}: Figure): ModelPart[] {
  const big =
    (fn: Draw): Draw =>
    (s, c) =>
      s.scaled(k, () => fn(s, c));
  const upper = [bounce(0.02 * k), wag('z', sway, 0, WALK_PERIOD)];
  return [
    { build: big(torso), motion: upper },
    ...head([0, 1.12 * k, 0], big(top), shut && big(shut), [
      ...upper,
      wag('y', sway * 1.5, 0.1, WALK_PERIOD),
    ]),
    ...twoLegs({ x: hip * k, h: 0.56 * k, angle: stride }, (s, c, side) =>
      s.scaled(k, () => leg(s, c, side)),
    ),
    ...twoArms({ x: shoulder * k, h: 1.06 * k, angle: reach, bob: 0.02 * k }, (s, c, side) =>
      s.scaled(k, () => arm(s, c, side)),
    ),
  ];
}
