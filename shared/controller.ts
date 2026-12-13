/**
 * The generic phone controller: what a game pad on the phone sends to the server, and the maths
 * both sides share. The browser parts (joystick, buttons, tilt) live in client/js/common/controller/.
 *
 * A pad message is a plain game message (`{ a: 'pad', … }`), so it goes through the normal
 * `onPlayer` path of a game module; `cleanPad` checks it there.
 */

/** The state of a controller as the phone sends it. */
export interface PadState {
  /** left stick, −1 … 1 (x: + = right, y: + = down, as on the screen) */
  x: number;
  y: number;
  /** tilt of the phone in degrees (+ = camera points up), relative to how it was held at the start */
  p: number;
  /** pressed buttons (bit mask, see the game) */
  b: number;
  /**
   * Optional: the heading the phone chose (degrees, −180 … 180, 0 = +x, 90 = +y). Games with a
   * camera behind the player let the phone own the turning (stick and drag-to-look act at once
   * there) and only take the heading on the server; without it the server turns from the stick.
   */
  h?: number;
}

export type PadMsg = { a: 'pad' } & PadState;

export const NEUTRAL_PAD: PadState = { x: 0, y: 0, p: 0, b: 0 };

/** The tilt range a game can rely on (degrees up and down). */
export const TILT_MAX = 45;

const num = (v: unknown, lo: number, hi: number, d = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d;
};

/** Checks a pad message from a phone (every field clamped; a stick longer than 1 is shortened). */
export function cleanPad(raw: unknown): PadState | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  let x = num(r.x, -1, 1);
  let y = num(r.y, -1, 1);
  const len = Math.hypot(x, y);
  if (len > 1) {
    x /= len;
    y /= len;
  }
  const s: PadState = {
    x,
    y,
    p: num(r.p, -TILT_MAX, TILT_MAX),
    b: Math.floor(num(r.b, 0, 0xffff)),
  };
  const h = Number(r.h);
  if (r.h != null && Number.isFinite(h)) s.h = wrapDeg(h);
  return s;
}

/** Rounds a pad state for the wire (two decimals for the stick, half degrees for the tilt). */
export function packPad(s: PadState): PadState {
  return {
    x: Math.round(s.x * 100) / 100,
    y: Math.round(s.y * 100) / 100,
    p: Math.round(s.p * 2) / 2,
    b: s.b | 0,
    ...(s.h == null ? {} : { h: Math.round(wrapDeg(s.h) * 2) / 2 }),
  };
}

/** Did the state change enough to be worth sending? */
export function padChanged(a: PadState, b: PadState): boolean {
  return (
    a.b !== b.b ||
    Math.abs(a.x - b.x) > 0.04 ||
    Math.abs(a.y - b.y) > 0.04 ||
    Math.abs(a.p - b.p) > 0.75 ||
    (a.h == null) !== (b.h == null) ||
    (a.h != null && b.h != null && Math.abs(wrapDeg(a.h - b.h)) > 0.75)
  );
}

/**
 * One stick axis with a dead zone and a response curve: small pushes are fine (aiming), a full
 * push is full speed. Returns −1 … 1 (0 inside the dead zone).
 */
export function stickAxis(v: number, dead = 0.15, curve = 1.6): number {
  const a = Math.abs(v);
  if (a <= dead) return 0;
  return Math.sign(v) * Math.pow(Math.min(1, (a - dead) / (1 - dead)), curve);
}

/** Angle difference a − b, wrapped to −180 … 180 degrees. */
export function wrapDeg(d: number): number {
  return ((((d + 180) % 360) + 360) % 360) - 180;
}

/**
 * How far the phone leans back, from the gravity it measures (DeviceMotionEvent
 * `accelerationIncludingGravity`, m/s²): 0° = upright with the screen towards the player, 90° =
 * lying flat with the screen up. `screenAngle` is `screen.orientation.angle` (0, 90, 180, 270): the
 * axis that points up on the screen differs between portrait and landscape.
 *
 * Some browsers (older iOS) report gravity with the opposite sign. That turns the result by 180°,
 * which is why games use the difference to a neutral position (`tiltPitch`), never the raw value.
 */
export function leanOf(ax: number, ay: number, az: number, screenAngle: number): number {
  const a = (screenAngle * Math.PI) / 180;
  const up = ay * Math.cos(a) + ax * Math.sin(a);
  return (Math.atan2(az, up) * 180) / Math.PI;
}

/**
 * The camera pitch from the lean of the phone and its neutral lean (+ = up): leaning the top of
 * the phone away from you points the camera on its back down, like a real camera.
 */
export function tiltPitch(lean: number, neutral: number, max = TILT_MAX): number {
  return Math.max(-max, Math.min(max, -wrapDeg(lean - neutral)));
}

/**
 * The "One Euro" low-pass filter (Casiez et al. 2012) for noisy sensor readings: while the value
 * barely changes it smooths hard (cut-off `minCutoff` Hz – a phone held still stops trembling),
 * the faster it changes the higher the cut-off (`beta` per unit/s – a real turn of the wrist comes
 * through without lag). `dCutoff` smooths the speed estimate. Angles: pass `angle: true`, the
 * input may then jump at ±180° and the output is wrapped too.
 */
export class OneEuro {
  minCutoff: number;
  beta: number;
  dCutoff: number;
  angle: boolean;
  #x: number | null = null;
  #dx = 0;
  #t = 0;

  constructor(o: { minCutoff?: number; beta?: number; dCutoff?: number; angle?: boolean } = {}) {
    this.minCutoff = o.minCutoff ?? 1;
    this.beta = o.beta ?? 0;
    this.dCutoff = o.dCutoff ?? 1;
    this.angle = o.angle ?? false;
  }

  /** The filtered value (null before the first reading). */
  get value(): number | null {
    return this.#x;
  }

  /** Starts over at the next reading. */
  reset() {
    this.#x = null;
    this.#dx = 0;
  }

  /** A new reading at time `ms` (milliseconds, e.g. event.timeStamp); returns the filtered value. */
  filter(v: number, ms: number): number {
    if (this.#x === null) {
      this.#x = v;
      this.#t = ms;
      return v;
    }
    // a gap (tab in the background) or a clock going backwards: no huge steps
    const dt = Math.min(0.25, Math.max(0.001, (ms - this.#t) / 1000));
    this.#t = ms;
    const diff = this.angle ? wrapDeg(v - this.#x) : v - this.#x;
    const alpha = (cutoff: number) => {
      const tau = 1 / (2 * Math.PI * cutoff);
      return 1 / (1 + tau / dt);
    };
    this.#dx += (diff / dt - this.#dx) * alpha(this.dCutoff);
    const cutoff = this.minCutoff + this.beta * Math.abs(this.#dx);
    const x = this.#x + diff * alpha(cutoff);
    this.#x = this.angle ? wrapDeg(x) : x;
    return this.#x;
  }
}
