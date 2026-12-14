/**
 * The phone as a paddle: gravity from the motion sensors (accelerationIncludingGravity, the phone's
 * own axes – it doesn't matter how the screen is turned), a calibration of three poses (in front of
 * the chest, stroke left, stroke right) and the stroke detection of shared/games/kanu.ts.
 *
 * The calibration is kept for the page (all races of a game, and the next game).
 */
import {
  angleDeg,
  ENTER,
  LEAVE,
  MIN_CALIB_DEG,
  REC_CHUNK,
  REC_MAX_SAMPLES,
  STROKE_ALPHA,
  STROKE_GAP_MS,
  StrokeDetector,
  type Calibration,
  type KanuMark,
  type KanuRecHead,
  type KanuSample,
  type Vec3,
} from '/shared/games/kanu.js';

let saved: Calibration | null = null;
export const savedCalibration = () => saved;
export const setCalibration = (c: Calibration | null) => {
  saved = c;
};

/** Gravity samples (m/s², phone axes); returns the function that stops listening. */
export function gravityStream(fn: (t: number, g: Vec3) => void): () => void {
  const h = (e: DeviceMotionEvent) => {
    const a = e.accelerationIncludingGravity;
    if (!a || a.x == null || a.y == null || a.z == null) return;
    fn(e.timeStamp || performance.now(), [a.x, a.y, a.z]);
  };
  window.addEventListener('devicemotion', h);
  return () => window.removeEventListener('devicemotion', h);
}

export type CalibStep = 'mid' | 'left' | 'right';

/** how long the phone must be held still for a pose (ms) */
const HOLD_MS = 900;
/** still: the gravity direction moves less than this (degrees) within the hold time */
const STILL_DEG = 6;

/**
 * Captures one pose: waits until the phone is held still for a moment (and, for the sides, far
 * enough from the other poses). `progress` 0 … 1 fills a ring; `far` false: tilt further.
 */
export class PoseCatcher {
  buf: { t: number; g: Vec3 }[] = [];
  away: Vec3[];
  constructor(away: Vec3[]) {
    this.away = away;
  }

  push(t: number, g: Vec3): { progress: number; far: boolean; pose: Vec3 | null } {
    this.buf.push({ t, g });
    while (this.buf.length && t - this.buf[0].t > HOLD_MS) this.buf.shift();
    const first = this.buf[0];
    const span = t - first.t;
    const mean: Vec3 = [0, 0, 0];
    for (const s of this.buf) for (let i = 0; i < 3; i++) mean[i] += s.g[i] / this.buf.length;
    const far = this.away.every((a) => angleDeg(a, mean) >= MIN_CALIB_DEG);
    // the still part from the end backwards
    let stillFrom = t;
    for (let i = this.buf.length - 1; i >= 0; i--) {
      if (angleDeg(this.buf[i].g, g) > STILL_DEG) break;
      stillFrom = this.buf[i].t;
    }
    const progress = far ? Math.min(1, (t - stillFrom) / HOLD_MS) : 0;
    return { progress, far, pose: progress >= 1 && span >= HOLD_MS * 0.8 ? mean : null };
  }
}

/** Live strokes from the sensors with a calibration; returns the stop function. */
export function paddleStream(
  cal: Calibration,
  on: { stroke(side: -1 | 1): void; lean(v: number): void },
): () => void {
  const det = new StrokeDetector(cal);
  return gravityStream((t, g) => {
    const s = det.push(t, g);
    on.lean(det.lean);
    if (s) on.stroke(s);
  });
}

/** A piece of a recording, as sent to the server (KanuMsg 'rec' without `a` and `race`). */
export interface RecPiece {
  part: number;
  last?: boolean;
  head?: KanuRecHead;
  cal?: Calibration;
  samples: KanuSample[];
  events: { t: number; e: KanuMark }[];
}

const r3 = (n: number | null | undefined) => Math.round((n ?? 0) * 1000) / 1000;

/**
 * Training mode: records the motion sensors (gravity and gyro, every event) and markers from now
 * on and hands them out in pieces of REC_CHUNK samples; `end()` sends the rest as the last piece.
 * Times are ms since the start (`head.clock`: the server's clock then).
 */
export class MotionRecorder {
  private t0 = performance.now();
  private part = 0;
  private total = 0;
  private samples: KanuSample[] = [];
  private events: { t: number; e: KanuMark }[] = [];
  private cal: Calibration | undefined;
  private head: KanuRecHead | undefined;
  private ended = false;
  private stop: () => void;
  private send: (p: RecPiece) => void;

  constructor(
    opts: { buttons: boolean; cal: Calibration | null; clock: number },
    send: (p: RecPiece) => void,
  ) {
    this.send = send;
    this.head = {
      ua: navigator.userAgent,
      interval: 0,
      buttons: opts.buttons,
      cal: opts.cal,
      clock: opts.clock,
      detector: { alpha: STROKE_ALPHA, enter: ENTER, leave: LEAVE, gap: STROKE_GAP_MS },
    };
    const h = (e: DeviceMotionEvent) => {
      if (this.total >= REC_MAX_SAMPLES) return;
      const a = e.accelerationIncludingGravity;
      if (!a || a.x == null) return;
      if (this.head && !this.head.interval) this.head.interval = e.interval || 0;
      const r = e.rotationRate;
      this.samples.push([
        Math.round(((e.timeStamp || performance.now()) - this.t0) * 10) / 10,
        r3(a.x),
        r3(a.y),
        r3(a.z),
        r3(r?.alpha),
        r3(r?.beta),
        r3(r?.gamma),
      ]);
      this.total++;
      if (this.samples.length >= REC_CHUNK) this.flush(false);
    };
    window.addEventListener('devicemotion', h);
    this.stop = () => window.removeEventListener('devicemotion', h);
  }

  /** A marker now (a stroke, "that was wrong" …); `cal`: a new calibration. */
  mark(e: KanuMark, cal?: Calibration) {
    if (this.ended) return;
    this.events.push({ t: Math.round((performance.now() - this.t0) * 10) / 10, e });
    if (cal) this.cal = cal;
    if (this.events.length >= 90) this.flush(false);
  }

  private flush(last: boolean) {
    const piece: RecPiece = {
      part: this.part++,
      samples: this.samples,
      events: this.events,
    };
    if (last) piece.last = true;
    if (this.head) piece.head = this.head;
    if (this.cal) piece.cal = this.cal;
    this.head = undefined;
    this.cal = undefined;
    this.samples = [];
    this.events = [];
    this.send(piece);
  }

  /** Stops recording and sends the rest. */
  end() {
    if (this.ended) return;
    this.stop();
    this.flush(true);
    this.ended = true;
  }
}
