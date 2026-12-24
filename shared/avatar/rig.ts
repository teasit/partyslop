/**
 * The avatar rig: where head, torso, arms and legs are for a clip (a pose or a motion) at a time,
 * and how that looks from each of the four views. No DOM – the client paints it
 * (client/js/avatar/paint.ts), games and tests can ask where a hand is.
 *
 * Space: art pixels of the body grid (56 × 88, the feet stand on y = 88), seen from the front:
 *   x  to the right of the viewer (the character's own right hand is on the left, small x)
 *   y  down
 *   z  towards the viewer (the character's forward)
 * Views project it: front (x, y), back (56 − x, y), side – facing right – (28 + z, y), top – the
 * face down – (x, TOP_Y + z). Each joint also gets a depth (bigger = nearer the viewer).
 *
 * Limbs are tubes between joints, `ARM_W` / `LEG_W` wide (square brush, so the tube from (11, 45)
 * to (11, 59) covers x 8–14, y 42–62 – exactly the arm of the old box poses). Hands are boxes
 * around the hand joint.
 */
import type { Emotion, Pose, View } from '../items.ts';

export type V3 = [number, number, number];
export type V2 = [number, number];
/** The character's own right (R, on the left in the front view) and left side. */
export type Side = 'R' | 'L';
export const SIDES: Side[] = ['R', 'L'];

/** the body grid (art pixels) */
export const GRID_W = 56;
export const GRID_H = 88;
export const MID = GRID_W / 2;
/** the top view: y of the body's centre */
export const TOP_Y = 62;
export const ARM_W = 6;
export const LEG_W = 8;
export const HEAD = 40;
/** the head seen from the side (front to back) */
export const HEAD_DEPTH = 36;
export const TORSO_W = 24;
export const TORSO_H = 28;
export const TORSO_DEPTH = 14;
/** upper arm and forearm (shoulder → elbow → hand joint) */
export const UPPER_ARM = 8;
export const FOREARM = 10;

export interface Arm {
  shoulder: V3;
  elbow: V3;
  hand: V3;
  /** the hand box (w, h) */
  size: V2;
}
export interface Leg {
  hip: V3;
  knee: V3;
  /** the bottom centre of the leg (the sole) */
  foot: V3;
}
export interface Body {
  /** the centre of the head */
  head: V3;
  /** the top centre of the torso */
  torso: V3;
  arms: Record<Side, Arm>;
  legs: Record<Side, Leg>;
}

const v = (x: number, y: number, z = 0): V3 => [x, y, z];
/** mirror x (the other side of the body) */
const mx = ([x, y, z]: V3): V3 => [GRID_W - x, y, z];
const arm = (shoulder: V3, elbow: V3, hand: V3, size: V2 = [6, 6]): Arm => ({
  shoulder,
  elbow,
  hand,
  size,
});
const mirrorArm = (a: Arm): Arm => ({
  shoulder: mx(a.shoulder),
  elbow: mx(a.elbow),
  hand: mx(a.hand),
  size: a.size,
});
const leg = (hip: V3, knee: V3, foot: V3): Leg => ({ hip, knee, foot });
const mirrorLeg = (l: Leg): Leg => ({ hip: mx(l.hip), knee: mx(l.knee), foot: mx(l.foot) });
const both = (a: Arm) => ({ R: a, L: mirrorArm(a) });
const bothLegs = (l: Leg) => ({ R: l, L: mirrorLeg(l) });
/** a straight leg from the hip down to the sole */
const straight = (x: number, hip: number, sole = GRID_H) =>
  leg(v(x, hip), v(x, (hip + sole - 4) / 2), v(x, sole - 4));

/** The resting body: arms hanging, legs straight (the old idle box pose, pixel for pixel). */
export const REST: Body = {
  head: v(MID, 20),
  torso: v(MID, 40),
  arms: both(arm(v(11, 45), v(11, 52), v(11, 63))),
  legs: bothLegs(straight(22, 72)),
};

/**
 * The emotions as bodies – the old box poses (pixel.ts POSES) turned into joints. `z` puts hands
 * in front of the body (on the belly, the chin).
 */
const EMOTES: Record<Emotion, Body> = {
  happy: {
    head: v(MID, 20),
    torso: v(MID, 40),
    arms: both(arm(v(12, 43), v(7, 34, 3), v(4, 19, 6), [6, 7])),
    legs: bothLegs(leg(v(21, 72), v(21, 77), v(17, 82))),
  },
  proud: {
    head: v(MID, 20),
    torso: v(MID, 40),
    arms: both(arm(v(11, 45), v(7, 51), v(14, 57))),
    legs: bothLegs(straight(20, 72)),
  },
  laughing: {
    head: v(MID, 22),
    torso: v(MID, 42),
    arms: both(arm(v(11, 47), v(12, 54, 4), v(20, 55, 8))),
    legs: bothLegs(straight(22, 74)),
  },
  thinking: {
    head: v(MID, 20),
    torso: v(MID, 40),
    arms: {
      R: arm(v(11, 45), v(12, 50, 8), v(17.5, 38, 20), [7, 6]),
      L: mirrorArm(REST.arms.R),
    },
    legs: bothLegs(straight(22, 72)),
  },
  surprised: {
    head: v(MID, 20),
    torso: v(MID, 40),
    arms: both(arm(v(11, 43), v(6, 40, 3), v(6, 25.5, 6), [6, 7])),
    legs: bothLegs(straight(24, 72)),
  },
  angry: {
    head: v(MID, 22, 2),
    torso: v(MID, 42),
    arms: both(arm(v(10.5, 47), v(8, 52, 2), v(6, 59.5, 4), [8, 7])),
    legs: bothLegs(leg(v(20, 74), v(20, 78), v(16, 84))),
  },
  disappointed: {
    head: v(MID + 2, 24, 1),
    torso: v(MID, 42),
    arms: both(arm(v(11, 49), v(11, 56), v(11, 66.5), [6, 5])),
    legs: bothLegs(straight(22, 74)),
  },
  sad: {
    head: v(MID, 28, 3),
    torso: v(MID, 46),
    arms: both(arm(v(11, 53), v(11, 59), v(11, 68.5), [6, 5])),
    legs: bothLegs(straight(22, 76)),
  },
};

export const CLIPS = [
  'idle',
  'happy',
  'laughing',
  'proud',
  'thinking',
  'surprised',
  'angry',
  'disappointed',
  'sad',
  'walk',
  'run',
  'sit',
  'swing',
  'throw',
  'aim',
  'hold',
  'hug',
] as const;
export type Clip = (typeof CLIPS)[number];
export const isClip = (x: unknown): x is Clip => CLIPS.includes(x as Clip);

export interface ClipState {
  clip?: Clip;
  /** seconds (loops for idle / walk / run); swing: the club angle in degrees; throw: 0 … 1;
   * sit: the steering wheel, −1 (full right) … 1 (full left) */
  t?: number;
  /** walk / run: 1 = walking, 2 = running (blends the stride) */
  speed?: number;
  /** idle breathing (a pixel of bob every 1.2 s), on by default */
  breathe?: boolean;
  /** a seed so that avatars side by side don't breathe in step */
  phase?: number;
}

const copy3 = (p: V3): V3 => [p[0], p[1], p[2]];
const cloneArm = (a: Arm): Arm => ({
  shoulder: copy3(a.shoulder),
  elbow: copy3(a.elbow),
  hand: copy3(a.hand),
  size: [a.size[0], a.size[1]],
});
const cloneLeg = (l: Leg): Leg => ({
  hip: copy3(l.hip),
  knee: copy3(l.knee),
  foot: copy3(l.foot),
});
/** A body of its own to move (many times faster than structuredClone: walking figures need it often). */
export const cloneBody = (b: Body): Body => ({
  head: copy3(b.head),
  torso: copy3(b.torso),
  arms: { R: cloneArm(b.arms.R), L: cloneArm(b.arms.L) },
  legs: { R: cloneLeg(b.legs.R), L: cloneLeg(b.legs.L) },
});
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const lerp3 = (a: V3, b: V3, t: number): V3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** Turns a point around a pivot in the y–z plane (positive: swings forward / up in front). */
function swingYZ(p: V3, pivot: V3, deg: number): V3 {
  const a = (deg * Math.PI) / 180;
  const dy = p[1] - pivot[1];
  const dz = p[2] - pivot[2];
  return [
    p[0],
    pivot[1] + dy * Math.cos(a) - dz * Math.sin(a),
    pivot[2] + dy * Math.sin(a) + dz * Math.cos(a),
  ];
}
/** Swings a whole arm / leg around its root (elbow / knee bend added on top, `bend` degrees). */
export function swingArm(a: Arm, deg: number, bend = 0): Arm {
  const elbow = swingYZ(a.elbow, a.shoulder, deg);
  const hand = swingYZ(swingYZ(a.hand, a.shoulder, deg), elbow, bend);
  return { ...a, elbow, hand };
}
function swingLeg(l: Leg, deg: number, bend = 0): Leg {
  const knee = swingYZ(l.knee, l.hip, deg);
  const foot = swingYZ(swingYZ(l.foot, l.hip, deg), knee, -bend);
  return { ...l, knee, foot };
}
/** rounds every joint to half art pixels (crisp tubes, no shimmer between frames) */
function snap(b: Body): Body {
  const r = (p: V3): V3 => p.map((n) => Math.round(n * 2) / 2) as V3;
  for (const s of SIDES) {
    const a = b.arms[s];
    a.shoulder = r(a.shoulder);
    a.elbow = r(a.elbow);
    a.hand = r(a.hand);
    const l = b.legs[s];
    l.hip = r(l.hip);
    l.knee = r(l.knee);
    l.foot = r(l.foot);
  }
  b.head = r(b.head);
  b.torso = r(b.torso);
  return b;
}

/** How much of a run a walk at this speed is: 0 … 1. */
const runOf = (speed: number) => Math.max(0, Math.min(1, speed - 1));
/** Steps of the walk cycle: 4 per stride (contact, passing, contact, passing). */
const walkStep = (t: number, speed: number) => Math.floor(t * 4 * (1.6 + runOf(speed) * 1.2)) % 4;

function walkBody(t: number, speed: number): Body {
  const run = runOf(speed);
  const step = walkStep(t, speed);
  const s = [1, 0, -1, 0][step];
  const b = cloneBody(REST);
  const stride = 26 + run * 14;
  const lift = 18 + run * 30;
  for (const side of SIDES) {
    const dir = side === 'R' ? s : -s;
    // the leg passing under the body is lifted (knee bent)
    const passing = s === 0 && (step === 1 ? side === 'R' : side === 'L');
    b.legs[side] = swingLeg(b.legs[side], dir * stride, passing ? lift : 0);
    // arms swing against the legs, bent more when running
    b.arms[side] = swingArm(b.arms[side], -dir * (22 + run * 18), 20 + run * 60);
  }
  if (run) {
    b.head = add(b.head, [0, 1, 3 * run]);
    b.torso = add(b.torso, [0, 0, 1.5 * run]);
  }
  // a pixel of bounce on the passing steps
  if (s === 0) {
    b.head = add(b.head, [0, -1, 0]);
  }
  return b;
}

/**
 * The holding arm of a gadget: low in front of the belly, or raised ("cheers!"). `side`: which arm
 * holds it (the left one; from the side the near one, so the head doesn't hide it).
 */
export function holdArm(rest: 'low' | 'high', torso: V3, side: Side = 'L'): Arm {
  const dy = torso[1] - 40;
  const at = (x: number, y: number, z: number): V3 =>
    side === 'L' ? [x, y + dy, z] : [GRID_W - x, y + dy, z];
  return rest === 'high'
    ? arm(at(45, 45, 0), at(47, 40, 6), at(47, 26.5, 20), [6, 7])
    : arm(at(45, 45, 0), at(45, 51, 3), at(35, 51, 8));
}

/**
 * Golf: where the hands are on the grip for a club angle (degrees: 0 address, + backswing,
 * − follow-through) – in body space. The hands lag the club (the wrist hinge sets on the way back
 * and releases through the ball): at the top of the backswing they are high behind the head.
 */
export function swingGrip3(deg: number): V3 {
  const handA =
    (deg >= 0 ? Math.min(140, deg * 0.72) : Math.max(-150, deg * 0.82)) * (Math.PI / 180);
  return [MID - Math.sin(handA) * 25, 46 + Math.cos(handA) * 23, 2 + Math.cos(handA) * 10];
}
/** The grip of swingGrip3 seen in a view (body grid art pixels). */
export const swingGrip = (view: View, deg: number): V2 => project(view, swingGrip3(deg)).p;

/** breathing: 1 while the head is a pixel lower */
const breath = (t: number) => (Math.floor(t / 1.2) % 2 ? 1 : 0);

/**
 * Which step of a clip shows at a time: as long as it (and the rest of the state) stays the same,
 * so does the body – to find out without making one that there is nothing to paint.
 */
export function clipStep(state: ClipState = {}): number {
  const { clip = 'idle', t = 0, speed = 1, breathe = true, phase = 0 } = state;
  switch (clip) {
    case 'idle':
      return breathe ? breath(t + phase) : 0;
    case 'walk':
      return walkStep(t + phase, speed);
    case 'run':
      return walkStep(t + phase, Math.max(2, speed));
    case 'sit':
      return Math.max(-1, Math.min(1, t));
    case 'throw':
      return Math.max(0, Math.min(1, t));
    case 'swing':
      return t;
    default:
      return 0;
  }
}

/**
 * The body of a clip at a time. Hand targets (IK) are applied by the caller in view space, see
 * `reach`. Emotions, idle and the tool poses stand still (idle breathes); walk / run loop.
 */
export function bodyAt(state: ClipState = {}): Body {
  const { clip = 'idle', t = 0, speed = 1, breathe = true, phase = 0 } = state;
  let b: Body;
  switch (clip) {
    case 'idle': {
      b = cloneBody(REST);
      if (breathe && breath(t + phase)) b.head = add(b.head, [0, 1, 0]);
      break;
    }
    case 'walk':
      b = walkBody(t + phase, speed);
      break;
    case 'run':
      b = walkBody(t + phase, Math.max(2, speed));
      break;
    case 'sit': {
      // in a seat: legs forward, both hands on a wheel in front of the chest that turns
      b = cloneBody(REST);
      const k = Math.max(-1, Math.min(1, t));
      for (const side of SIDES) {
        const out = side === 'R' ? 1 : -1;
        const x = side === 'R' ? 19 : GRID_W - 19;
        // turning left, the right hand goes up and the left one down
        const hand = v(x + 2.5 * Math.abs(k) * out, 53 - 5 * k * out, 15);
        b.arms[side] = { ...b.arms[side], elbow: v(x - 7 * out, 55 - 2 * k * out, 6), hand };
      }
      b.legs = bothLegs(leg(v(21, 72), v(20, 72, 11), v(20, 80, 19)));
      b.head = add(b.head, [-k, 0, 0]);
      break;
    }
    case 'swing': {
      // both hands on the grip: the arms reach for it (IK, face-on), the knees flex a little
      b = cloneBody(REST);
      const grip = swingGrip3(t);
      for (const side of SIDES) {
        const a = reach('front', b.arms[side], [grip[0], grip[1]], side);
        b.arms[side] = { ...a, hand: grip, elbow: [a.elbow[0], a.elbow[1], grip[2] / 2] };
      }
      b.legs = bothLegs(leg(v(21, 72), v(21, 78, 1), v(19, 84)));
      break;
    }
    case 'throw': {
      // wind-up (arm back), release (low in front), follow-through (up in front)
      b = cloneBody(REST);
      const k = Math.max(0, Math.min(1, t));
      const deg = k < 0.45 ? -110 * (k / 0.45) : -110 + 240 * ((k - 0.45) / 0.55);
      b.arms.R = swingArm(b.arms.R, deg, k > 0.45 ? 10 : 0);
      b.arms.L = swingArm(b.arms.L, -deg * 0.3, 10);
      b.legs.R = swingLeg(b.legs.R, k > 0.4 ? -18 : 0);
      b.legs.L = swingLeg(b.legs.L, k > 0.4 ? 26 : 0, k > 0.4 ? 30 : 0);
      if (k > 0.4) b.head = add(b.head, [0, 2, 3]);
      break;
    }
    case 'aim': {
      b = cloneBody(REST);
      b.arms.R = arm(v(11, 45), v(10, 49, 6), v(9, 51, 14));
      b.arms.L = arm(v(45, 45), v(42, 50, 6), v(30, 52, 12));
      break;
    }
    case 'hold': {
      b = cloneBody(REST);
      b.arms.R = arm(v(11, 45), v(13, 52, 4), v(21, 54, 9));
      b.arms.L = mirrorArm(b.arms.R);
      break;
    }
    case 'hug': {
      b = cloneBody(REST);
      b.arms.R = arm(v(11, 45), v(16, 50, 7), v(36, 50, 9));
      b.arms.L = arm(v(45, 45), v(40, 54, 7), v(20, 54, 8));
      break;
    }
    default:
      b = cloneBody(EMOTES[clip as Emotion] ?? REST);
  }
  return snap(b);
}

/** The emotion pose names (every pose except idle) as clips. */
export const poseClip = (p: Pose): Clip => p;

// -------------------------------------------------------------------- views

/** A joint seen in a view: screen position (art pixels of the body grid) and depth. */
export function project(view: View, [x, y, z]: V3): { p: V2; d: number } {
  switch (view) {
    case 'back':
      return { p: [GRID_W - x, y], d: -z };
    case 'side':
      return { p: [MID + z, y], d: MID - x };
    case 'top':
      return { p: [x, TOP_Y + z], d: -y };
    default:
      return { p: [x, y], d: z };
  }
}
/** The other way round: a screen point of a view back into the body space (keeps the hidden axis of `like`). */
export function unproject(view: View, [sx, sy]: V2, like: V3): V3 {
  switch (view) {
    case 'back':
      return [GRID_W - sx, sy, like[2]];
    case 'side':
      return [like[0], sy, sx - MID];
    case 'top':
      return [sx, like[1], sy - TOP_Y];
    default:
      return [sx, sy, like[2]];
  }
}

/**
 * Two-bone IK in the view's plane: moves the elbow and hand of an arm so that the hand reaches
 * `target` (a screen point of the view), the elbow bent outwards (front, back, top) or downwards
 * (side). Out of reach: the arm points at the target, stretched.
 */
export function reach(view: View, a: Arm, target: V2, side: Side, stretch = 0): Arm {
  const S = project(view, a.shoulder).p;
  const l1 = UPPER_ARM + 1;
  const l2 = FOREARM + stretch;
  let dx = target[0] - S[0];
  let dy = target[1] - S[1];
  let d = Math.hypot(dx, dy) || 0.001;
  const max = l1 + l2 - 0.01;
  if (d > max) {
    dx *= max / d;
    dy *= max / d;
    d = max;
  }
  const T: V2 = [S[0] + dx, S[1] + dy];
  // angle at the shoulder between the line to the target and the upper arm; two elbows possible
  const cosA = Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)));
  const A = Math.acos(cosA);
  const base = Math.atan2(dy, dx);
  const elbows = [base + A, base - A].map((ea): V2 => [
    S[0] + Math.cos(ea) * l1,
    S[1] + Math.sin(ea) * l1,
  ]);
  // outwards (away from the body's middle) – from the side: downwards
  const score = ([ex, ey]: V2) => (view === 'side' ? ey : Math.abs(ex - MID) + ey * 0.01);
  const E = score(elbows[0]) >= score(elbows[1]) ? elbows[0] : elbows[1];
  void side;
  return {
    ...a,
    elbow: unproject(view, E, a.elbow),
    hand: unproject(view, T, a.hand),
  };
}

/** Where a hand is in a view (screen point of the body grid), e.g. to put a ball or a gun there. */
export const handIn = (view: View, b: Body, side: Side): V2 => project(view, b.arms[side].hand).p;

/**
 * The side a mirrored view shows nearest: from the side the character's right is near the viewer
 * (facing right); a mirrored side view (facing left) shows the left side near.
 */
export const nearSide = (mirror = false): Side => (mirror ? 'L' : 'R');

/** Linear blend of two bodies (for smooth transitions between poses). */
export function blend(a: Body, b: Body, t: number): Body {
  const out = cloneBody(a);
  out.head = lerp3(a.head, b.head, t);
  out.torso = lerp3(a.torso, b.torso, t);
  for (const s of SIDES) {
    for (const k of ['shoulder', 'elbow', 'hand'] as const)
      out.arms[s][k] = lerp3(a.arms[s][k], b.arms[s][k], t);
    for (const k of ['hip', 'knee', 'foot'] as const)
      out.legs[s][k] = lerp3(a.legs[s][k], b.legs[s][k], t);
  }
  return out;
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/**
 * The angle for viewFor() of a figure that faces `fwd` with its head towards `up` (unit vectors at
 * right angles, any orientation: upside down in a loop too); `eye` = from the figure to the camera.
 */
export function eyeAngle(fwd: Vec3, up: Vec3, eye: Vec3): number {
  // the figure's left = up × fwd
  const lx = up.y * fwd.z - up.z * fwd.y,
    ly = up.z * fwd.x - up.x * fwd.z,
    lz = up.x * fwd.y - up.y * fwd.x;
  return Math.atan2(
    -(eye.x * lx + eye.y * ly + eye.z * lz),
    eye.x * fwd.x + eye.y * fwd.y + eye.z * fwd.z,
  );
}

/**
 * Picks the view for a 3D stage: `rel` = the angle (radians) between where the camera looks from
 * and where the avatar faces (0: the camera is in front of it). Four 90° buckets; `prev` keeps the
 * current view within ±10° of a border so the sprite doesn't flicker. `mirror`: seen from the
 * character's left (the side view, mirrored).
 */
export function viewFor(
  rel: number,
  prev?: { view: View; mirror: boolean },
  hysteresis = (10 * Math.PI) / 180,
): { view: View; mirror: boolean } {
  const a = Math.atan2(Math.sin(rel), Math.cos(rel));
  const pick = (x: number) => {
    const q = Math.round(x / (Math.PI / 2));
    if (q === 0) return { view: 'front' as View, mirror: false };
    if (q === 1) return { view: 'side' as View, mirror: false };
    if (q === -1) return { view: 'side' as View, mirror: true };
    return { view: 'back' as View, mirror: false };
  };
  const next = pick(a);
  if (!prev || (prev.view === next.view && prev.mirror === next.mirror)) return next;
  // stay unless clearly past the border
  const centre = { front: 0, back: Math.PI, side: prev.mirror ? -Math.PI / 2 : Math.PI / 2 }[
    prev.view === 'top' ? 'front' : prev.view
  ];
  const off = Math.abs(Math.atan2(Math.sin(a - centre), Math.cos(a - centre)));
  return off < Math.PI / 4 + hysteresis ? prev : next;
}

// ------------------------------------------------------------------ turning round

/**
 * A figure that turns its upper body round to the camera: `rel` as for viewFor(), `look` 0 (faces
 * where it faces) … 1 (looks into the camera). `side`: over which shoulder (±1, picked when the
 * turn begins: from straight behind both are the same way, and the sign of `rel` may flip on it).
 * `width`: the figure gets this much narrower while it is between two of the four views – the turn
 * reads as one movement instead of three pictures.
 */
export function turnRound(rel: number, look: number, side: 1 | -1): { rel: number; width: number } {
  if (look <= 0) return { rel, width: 1 };
  let a = Math.atan2(Math.sin(rel), Math.cos(rel));
  if (Math.abs(a) > Math.PI / 2 && Math.sign(a) !== side) a += side * 2 * Math.PI;
  a *= 1 - Math.min(1, look);
  return { rel: a, width: 1 - 0.3 * Math.sin(2 * a) ** 2 };
}

/** `look` of turnRound() `t` seconds into a turn that is over after `total`: round, hold, back. */
export function turnAt(t: number, total: number, turn = 0.3): number {
  const k = Math.max(0, Math.min(1, t / turn, (total - t) / turn));
  return k * k * (3 - 2 * k);
}
