/**
 * Kanu-Cup training data: in training mode (practice.ts) the tester's phone records its motion
 * sensors during a test ("paddle left") and sends them in pieces; once the tester has confirmed it
 * the server saves one file per test (server/kit/training.ts, in <DATA_DIR>/kanu-training/) – the
 * raw samples, what the tester was asked to do, the calibration, what the phone detected and what
 * the server did with every stroke. The admin page lists them (`trainingRow`), downloads and
 * deletes them, to tune the paddle (PADDLE in shared/kanu-paddle.ts).
 */
import { cleanEvents, cleanNum, cleanSamples, type TrainingBase } from '../../kit/training.ts';
import type { TrainingRow } from '../../types.ts';
import {
  REC_CHUNK,
  REC_MAX_EVENTS,
  type Calibration,
  type KanuRecHead,
  type KanuTest,
  type Vec3,
} from '../../../shared/games/kanu.ts';

/** What the server did with a stroke message: applied, or why not. */
export type StrokeFate = 'ok' | 'early' | 'gap' | 'late';

export interface KanuTrainingFile extends TrainingBase {
  v: 2;
  game: 'kanu';
  device: { ua: string };
  /** what the tester was asked to do, and which attempt of this training it was */
  test: KanuTest;
  run: number;
  head: KanuRecHead;
  /** new calibrations during the test (`t` as the samples) */
  cals: { t: number; cal: Calibration }[];
  /** the tester paddles between these, in the recording's time (ms) */
  goAt: number;
  endsAt: number;
  samples: number[][];
  events: { t: number; e: string }[];
  /** every stroke message as the server saw it: [t (recording time, ms), side, fate] */
  strokes: [number, number, StrokeFate][];
  /** sensors: every piece of a stroke that moved the boat: [t, side, metres] (not in old files) */
  pulls?: [number, number, number][];
  /** true: the recording started after `goAt` (the page was reloaded), the beginning is missing */
  cut: boolean;
  /** only confirmed recordings are saved */
  label: { confirmed: true };
}

/** A file of the first training mode (v 1: one per race, labelled with how paddling felt). */
type OldFile = Omit<KanuTrainingFile, 'v' | 'test' | 'label'> & {
  v: 1;
  label: { feel: string } | null;
};

const vec = (v: unknown): Vec3 | null =>
  Array.isArray(v) && v.length === 3 && v.every((x) => cleanNum(x) !== null) ? (v as Vec3) : null;

export function cleanCal(raw: unknown): Calibration | null {
  const r = raw as Record<string, unknown> | null;
  if (!r || typeof r !== 'object') return null;
  const mid = vec(r.mid),
    left = vec(r.left),
    right = vec(r.right);
  return mid && left && right ? { mid, left, right } : null;
}

export function cleanHead(raw: unknown): KanuRecHead | null {
  const r = raw as Record<string, unknown> | null;
  if (!r || typeof r !== 'object') return null;
  const clock = cleanNum(r.clock);
  if (clock === null) return null;
  const detector: Record<string, number> = {};
  for (const [k, v] of Object.entries((r.detector ?? {}) as object).slice(0, 30)) {
    const n = cleanNum(v);
    if (n !== null && /^[a-z]{1,20}$/i.test(k)) detector[k] = n;
  }
  return {
    ua: typeof r.ua === 'string' ? r.ua.slice(0, 300) : '',
    interval: cleanNum(r.interval) ?? 0,
    buttons: r.buttons === true,
    cal: cleanCal(r.cal),
    clock,
    order: r.order === 'spec' || r.order === 'xyz' ? r.order : undefined,
    detector,
  };
}

/** A piece of a recording from a phone, checked; null: broken. */
export function cleanPiece(msg: Record<string, unknown>) {
  const part = cleanNum(msg.part);
  const run = cleanNum(msg.run);
  if (part === null || run === null || part < 0 || !Number.isInteger(part)) return null;
  const samples = Array.isArray(msg.samples) && msg.samples.length === 0 ? [] : null;
  const rows = samples ?? cleanSamples(msg.samples, 7, REC_CHUNK);
  if (!rows) return null;
  const head = part === 0 ? cleanHead(msg.head) : null;
  if (part === 0 && !head) return null;
  return {
    run,
    part,
    last: msg.last === true,
    head,
    cal: cleanCal(msg.cal),
    samples: rows,
    events: cleanEvents(msg.events, REC_MAX_EVENTS),
  };
}

/** A recording on the admin page. */
export function trainingRow(r: KanuTrainingFile | OldFile): TrainingRow {
  const count = (...e: string[]) => r.events.filter((x) => e.includes(x.e)).length;
  const last = r.samples.length ? r.samples[r.samples.length - 1][0] : 0;
  return {
    cols: {
      test: r.v === 1 ? 'race' : r.test,
      mode: r.head.buttons ? 'buttons' : 'sensors',
      seconds: Math.round(last / 100) / 10,
      samples: r.samples.length,
      detected: count('strokeL', 'strokeR', 'btnL', 'btnR'),
      applied: r.strokes.filter((s) => s[2] === 'ok').length,
    },
    felt: r.v === 1 ? (r.label?.feel ?? null) : 'confirmed',
  };
}
