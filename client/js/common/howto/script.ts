/**
 * How-to animations: what the phone and the hands do, as a list of steps. Pure (no DOM, no
 * WebGL): `poseAt(script, seconds)` says where everything is at a moment; the rig (rig.ts) draws
 * it in 3D and `<HowTo>` (/js/ui/howto.tsx) plays it with a caption per step.
 *
 *   const script = howto(screen, [
 *     ...sideways('common.howto.sideways'),
 *     stick('left', 2, 'snake.howto.steer'),
 *     tap('right', 3, 'snake.howto.boost'),
 *   ], { loop: 2 });
 *
 * Units: the phone is 2 wide (sideways), y is up, z points at the viewer (the screen faces them).
 */

/** A thumb on the screen: `x`, `y` from -1 to 1 over the sideways screen (x right, y up). */
export interface Thumb {
  x: number;
  y: number;
  /** 0 hovering a little above the screen … 1 pressed down */
  press: number;
}

export interface Pose {
  /** where the phone's middle is */
  x: number;
  y: number;
  z: number;
  /** 0 upright (portrait) … 1 sideways (landscape, top edge on the left) */
  turn: number;
  /** degrees, turned in the screen's plane: + the left end goes down */
  tilt: number;
  /** degrees, the top edge tips away from the viewer */
  pitch: number;
  /** degrees, turned about the upright axis: + the right end comes closer */
  yaw: number;
  /** 0 no hands … 1 both hands hold the phone (they come up from below) */
  grip: number;
  left: Thumb;
  right: Thumb;
}

/** What a step moves to: any pose field, a thumb's fields one by one. */
export type PoseTarget = Partial<Omit<Pose, 'left' | 'right'>> & {
  left?: Partial<Thumb>;
  right?: Partial<Thumb>;
};

/**
 * A movement on top of the step's pose (a circling thumb, strokes): `k` 0…1 through the step,
 * `sec` seconds into it. It changes `p` in place.
 */
export type Move = (p: Pose, k: number, sec: number) => void;

export interface Step {
  /** seconds */
  dur: number;
  /** where the step ends (eased from where the last one ended) */
  to?: PoseTarget;
  ease?: (k: number) => number;
  /** movements on top, all applied */
  moves?: Move[];
  /** i18n key of the caption from this step on (it stays until a step brings another one) */
  say?: string;
}

/** What is on the phone's screen (sideways): game-pad sticks and buttons, x/y as in Thumb. */
export interface PadLayout {
  sticks?: { x: number; y: number }[];
  buttons?: { x: number; y: number; color?: number; r?: number }[];
}

export interface Script {
  steps: Step[];
  /** after the last step it goes on from this one (its start pose must be the last step's end) */
  loop: number;
  screen: PadLayout;
  /** a paddle through the hands and water below (Kanu-Cup) */
  paddle?: boolean;
  /** sleeve colour */
  sleeve?: number;
  /** the start pose (default: upright in front, no hands) */
  start?: PoseTarget;
}

export const ease = {
  linear: (k: number) => k,
  inOut: (k: number) => k * k * (3 - 2 * k),
  out: (k: number) => 1 - (1 - k) * (1 - k),
};

const REST_L: Thumb = { x: -0.78, y: -0.35, press: 0 };
const REST_R: Thumb = { x: 0.78, y: -0.35, press: 0 };

export const START: Pose = {
  x: 0,
  y: 0,
  z: 0,
  turn: 0,
  tilt: 0,
  pitch: 12,
  yaw: 0,
  grip: 0,
  left: REST_L,
  right: REST_R,
};

const copy = (p: Pose): Pose => ({ ...p, left: { ...p.left }, right: { ...p.right } });

function apply(p: Pose, to: PoseTarget = {}): Pose {
  const { left, right, ...rest } = to;
  return { ...p, ...rest, left: { ...p.left, ...left }, right: { ...p.right, ...right } };
}

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

function mix(a: Pose, b: Pose, k: number): Pose {
  const out = copy(a);
  for (const key of ['x', 'y', 'z', 'turn', 'tilt', 'pitch', 'yaw', 'grip'] as const)
    out[key] = lerp(a[key], b[key], k);
  for (const hand of ['left', 'right'] as const)
    for (const key of ['x', 'y', 'press'] as const)
      out[hand][key] = lerp(a[hand][key], b[hand][key], k);
  return out;
}

/** A script from its steps; `loop`: the step to go on from after the last one. */
export function howto(
  screen: PadLayout,
  steps: (Step | Step[])[],
  o: Omit<Script, 'steps' | 'screen' | 'loop'> & { loop?: number } = {},
): Script {
  return { ...o, screen, steps: steps.flat(), loop: o.loop ?? 0 };
}

/** Seconds from the start to the end of the last step. */
export const duration = (s: Script) => s.steps.reduce((sum, st) => sum + st.dur, 0);

/** The pose at the start of each step (before its movements) and the caption in force there. */
function keyframes(s: Script): { pose: Pose; say: string | null }[] {
  let pose = apply(START, s.start);
  let say: string | null = null;
  return s.steps.map((st) => {
    const at = { pose, say };
    pose = apply(pose, st.to);
    if (st.say !== undefined) say = st.say;
    return at;
  });
}

const cache = new WeakMap<Script, ReturnType<typeof keyframes>>();

export interface Frame {
  pose: Pose;
  /** the step playing */
  step: number;
  /** the caption's i18n key (null: none yet) */
  say: string | null;
}

/** Where everything is `sec` seconds after the start; it loops for ever. */
export function poseAt(s: Script, sec: number): Frame {
  let frames = cache.get(s);
  if (!frames) cache.set(s, (frames = keyframes(s)));
  if (!s.steps.length) return { pose: apply(START, s.start), step: -1, say: null };
  const total = duration(s);
  let t = Math.max(0, sec);
  if (t >= total) {
    const from = s.steps.slice(0, s.loop).reduce((sum, st) => sum + st.dur, 0);
    const span = total - from;
    t = span > 0 ? from + ((t - total) % span) : total - 1e-9;
  }
  let i = 0;
  while (i < s.steps.length - 1 && t >= s.steps[i].dur) t -= s.steps[i++].dur;
  const st = s.steps[i];
  const k = st.dur > 0 ? Math.min(1, t / st.dur) : 1;
  const start = frames[i].pose;
  const pose = mix(start, apply(start, st.to), (st.ease ?? ease.inOut)(k));
  for (const m of st.moves ?? []) m(pose, k, t);
  return { pose, step: i, say: st.say ?? frames[i].say };
}

// ------------------------------------------------------------------ steps

/** Stays as it is. */
export const hold = (dur: number, say?: string): Step => ({ dur, say });

/**
 * The phone turns from upright to sideways, then both hands take it. `say`: the caption while it
 * turns; `gripSay`: while the hands come.
 */
export function sideways(say?: string, gripSay?: string): Step[] {
  return [
    { dur: 0.9, say },
    { dur: 1.1, to: { turn: 1, pitch: 18 } },
    { dur: 0.8, to: { grip: 1 }, ease: ease.out, say: gripSay },
    { dur: 0.6 },
  ];
}

/** A thumb moves to (x, y) on the screen (pressed down by default). */
export const thumbTo = (hand: 'left' | 'right', x: number, y: number, press = 1): Step => ({
  dur: 0.4,
  to: { [hand]: { x, y, press } },
});

/** Turns a ramp 0 → 1 → 0 at the ends of a step, so movements start and end softly. */
const soft = (k: number, edge = 0.15) => Math.min(1, k / edge, (1 - k) / edge);

/** The thumb circles `turns` times around where it is (a stick), radius `r` of the screen height. */
export const circle =
  (hand: 'left' | 'right', turns: number, r = 0.28): Move =>
  (p, k) => {
    const a = k * turns * Math.PI * 2;
    const rr = r * soft(k);
    p[hand].x += Math.cos(a) * rr * 0.5;
    p[hand].y += Math.sin(a) * rr;
  };

/** The thumb presses `n` times, lifted in between to where it was. */
export const presses =
  (hand: 'left' | 'right', n: number): Move =>
  (p, k) => {
    const s = Math.sin(k * n * Math.PI);
    const base = p[hand].press;
    p[hand].press = Math.min(1, base + (1 - base) * s * s * 1.6);
  };

/**
 * The whole phone is pulled towards the viewer `n` times (a paddle stroke): reach forward, pull
 * back, `depth` far.
 */
export const strokes =
  (n: number, depth = 0.9): Move =>
  (p, k) => {
    const c = (k * n) % 1;
    // reach (forward, short) and pull (back, long)
    const z = c < 0.35 ? -ease.inOut(c / 0.35) : -1 + ease.inOut((c - 0.35) / 0.65);
    p.z += z * depth * soft(k, 0.05);
    p.y += Math.sin(c * Math.PI) * 0.08;
  };

/**
 * A thumb on a stick: it goes there, circles, comes back. `at`: where the stick is (the thumb's
 * position on it).
 */
export function stick(
  hand: 'left' | 'right',
  at: { x: number; y: number },
  turns: number,
  say?: string,
  also: Move[] = [],
): Step[] {
  const rest = hand === 'left' ? REST_L : REST_R;
  return [
    { ...thumbTo(hand, at.x, at.y), say },
    { dur: turns * 1.1, moves: [circle(hand, turns), ...also] },
    { dur: 0.35, to: { [hand]: rest } },
  ];
}

/** A thumb on a button: it goes there, presses `n` times, comes back. */
export function tap(
  hand: 'left' | 'right',
  at: { x: number; y: number },
  n: number,
  say?: string,
): Step[] {
  const rest = hand === 'left' ? REST_L : REST_R;
  return [
    { ...thumbTo(hand, at.x, at.y, 0.2), say },
    { dur: n * 0.55, moves: [presses(hand, n)] },
    { dur: 0.35, to: { [hand]: rest } },
  ];
}

/** Both thumbs at once: a stick on the left, presses on the right (playing). */
export function together(
  stickAt: { x: number; y: number },
  rightAt: { x: number; y: number },
  turns: number,
  rightStick: boolean,
  say?: string,
): Step[] {
  return [
    {
      dur: 0.4,
      to: {
        left: { ...stickAt, press: 1 },
        right: { ...rightAt, press: rightStick ? 1 : 0.2 },
      },
      say,
    },
    {
      dur: turns * 1.1,
      moves: [
        circle('left', turns),
        rightStick ? circle('right', turns * 0.7, 0.22) : presses('right', Math.round(turns * 2)),
      ],
    },
    { dur: 0.35, to: { left: REST_L, right: REST_R } },
  ];
}

// ------------------------------------------------------------------ ready-made scripts

/** Where the sticks and buttons sit on the shared game pad (.pp-pad), sideways. */
export const PAD = {
  stick: { x: -0.55, y: -0.25 },
  button: { x: 0.6, y: -0.25 },
  button2: { x: 0.3, y: 0.3 },
  rightStick: { x: 0.55, y: -0.25 },
};

/**
 * A game played with the game pad held sideways: turn it, take it, the left thumb steers, the
 * right one presses (or steers too: `right: 'stick'`). Captions: `steer` for the left thumb,
 * `press` for the right, `both` for both at once (default: "both at once").
 */
export function padHowto(o: {
  right: 'button' | 'stick';
  steer: string;
  press: string;
  both?: string;
  /** a second, smaller button above (Bombenstimmung's fuse, Schnappschuss' item) */
  second?: boolean;
  /** the colour of the main button */
  color?: number;
  sleeve?: number;
}): Script {
  const rightAt = o.right === 'stick' ? PAD.rightStick : PAD.button;
  const screen: PadLayout =
    o.right === 'stick'
      ? { sticks: [PAD.stick, PAD.rightStick] }
      : {
          sticks: [PAD.stick],
          buttons: [
            { ...PAD.button, color: o.color },
            ...(o.second ? [{ ...PAD.button2, r: 0.17, color: 0x6a5acd }] : []),
          ],
        };
  return howto(
    screen,
    [
      sideways('common.howto.sideways', 'common.howto.grip'),
      stick('left', PAD.stick, 2, o.steer),
      o.right === 'stick' ? stick('right', rightAt, 2, o.press) : tap('right', rightAt, 3, o.press),
      together(PAD.stick, rightAt, 2, o.right === 'stick', o.both ?? 'common.howto.both'),
      hold(0.3),
    ],
    { loop: 4, sleeve: o.sleeve },
  );
}
