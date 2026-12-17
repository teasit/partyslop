/**
 * The phone as a paddle: the motion sensors (gyro and acceleration incl. gravity, the phone's own
 * axes – it doesn't matter how the screen is turned), a calibration of three poses (in front of the
 * chest, stroke left, stroke right) and the live strokes (shared/kanu-paddle.ts).
 *
 * The calibration is kept for the page (all races of a game, and the next game).
 */
import { axisOrder, motionStream } from '/js/common/motion.js';
import type { ImuSample } from '/shared/bowling-swing.js';
import { PADDLE, PaddleTracker } from '/shared/kanu-paddle.js';
import {
  REC_CHUNK,
  REC_MAX_SAMPLES,
  type Calibration,
  type KanuMark,
  type KanuRecHead,
  type KanuSample,
} from '/shared/games/kanu.js';

let saved: Calibration | null = null;
export const savedCalibration = () => saved;
export const setCalibration = (c: Calibration | null) => {
  saved = c;
};

/** the running sensor streams */
const streams = new Set<object>();
/** The phone is being moved as a paddle (calibration, paddling): nothing may cover the screen. */
export const moving = () => streams.size > 0;

/** The sensors while the phone is a paddle; returns the function that stops listening. */
export function paddleSensors(fn: (s: ImuSample) => void): () => void {
  const stop = motionStream(fn);
  streams.add(stop);
  return () => {
    streams.delete(stop);
    stop();
  };
}

export type CalibStep = 'mid' | 'left' | 'right';

/** the pieces of a stroke go to the server this often (ms) */
const PULL_EVERY = 100;

/**
 * Live strokes from the sensors with a calibration; returns the stop function. `pull`: the paddle
 * went `d` metres through the water (about 10×/s during a stroke, at once when it begins or ends).
 */
export function paddleStream(
  cal: Calibration,
  on: { pull(side: -1 | 1, d: number, start: boolean): void; lean(v: number): void },
): () => void {
  const tracker = new PaddleTracker(cal);
  let side: -1 | 0 | 1 = 0;
  let sum = 0;
  let sentAt = 0;
  const flush = (t: number, start = false) => {
    if (side && sum > 0) on.pull(side, Math.round(sum * 1000) / 1000, start);
    sum = 0;
    sentAt = t;
  };
  return paddleSensors((s) => {
    const step = tracker.push(s);
    on.lean(tracker.lean);
    if (step.start) {
      flush(s.t);
      side = step.start;
    }
    sum += step.d;
    if (step.start) flush(s.t, true);
    else if (sum > 0 && (tracker.state !== 'pull' || s.t - sentAt >= PULL_EVERY)) flush(s.t);
  });
}

/** A piece of a recording, as sent to the server (KanuMsg 'rec' without `a` and `run`). */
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
      order: axisOrder(),
      detector: { ...PADDLE },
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

  /** A marker now (a stroke …); `cal`: a new calibration. */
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
