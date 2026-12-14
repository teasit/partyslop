/**
 * Kanu-Cup training data: in training mode every phone records its motion sensors during a race
 * and sends them in pieces; at the end of the race the server saves one file per player and race
 * (server/kit/training.ts, in <DATA_DIR>/kanu-training/) – the raw samples, the calibration, what
 * the phone detected, what the server did with every stroke, how the boat did and (later) how
 * paddling felt to the player. The admin page lists them (`trainingRow`) and downloads them all,
 * to tune the stroke detection (StrokeDetector in shared/games/kanu.ts).
 */
import { cleanEvents, cleanNum, cleanSamples, type TrainingBase } from '../../kit/training.ts';
import type { TrainingRow } from '../../types.ts';
import {
  KANU_FEELS,
  REC_CHUNK,
  REC_MAX_EVENTS,
  type Calibration,
  type KanuFeel,
  type KanuRecHead,
  type KanuSettings,
  type RaceResult,
  type Vec3,
} from '../../../shared/games/kanu.ts';

/** What the server did with a stroke message: applied, or why not. */
export type StrokeFate = 'ok' | 'early' | 'gap' | 'finished';

export interface KanuTrainingFile extends TrainingBase {
  v: 1;
  game: 'kanu';
  device: { ua: string };
  race: number;
  settings: KanuSettings;
  /** the boat: its crew size and how the race went for it */
  boat: { team: number; crew: number; result: RaceResult | null };
  head: KanuRecHead;
  /** new calibrations during the race (`t` as the samples) */
  cals: { t: number; cal: Calibration }[];
  /** the start, in the recording's time (ms) */
  goAt: number;
  samples: number[][];
  events: { t: number; e: string }[];
  /** every stroke message as the server saw it: [t (recording time, ms), side, fate] */
  strokes: [number, number, StrokeFate][];
  /** true: the race ended before the phone's last piece came (the end is missing) */
  cut: boolean;
  label: { feel: KanuFeel } | null;
}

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
  const d = (r.detector ?? {}) as Record<string, unknown>;
  return {
    ua: typeof r.ua === 'string' ? r.ua.slice(0, 300) : '',
    interval: cleanNum(r.interval) ?? 0,
    buttons: r.buttons === true,
    cal: cleanCal(r.cal),
    clock,
    detector: {
      alpha: cleanNum(d.alpha) ?? 0,
      enter: cleanNum(d.enter) ?? 0,
      leave: cleanNum(d.leave) ?? 0,
      gap: cleanNum(d.gap) ?? 0,
    },
  };
}

/** A piece of a recording from a phone, checked; null: broken. */
export function cleanPiece(msg: Record<string, unknown>) {
  const part = cleanNum(msg.part);
  const race = cleanNum(msg.race);
  if (part === null || race === null || part < 0 || !Number.isInteger(part)) return null;
  const samples = Array.isArray(msg.samples) && msg.samples.length === 0 ? [] : null;
  const rows = samples ?? cleanSamples(msg.samples, 7, REC_CHUNK);
  if (!rows) return null;
  const head = part === 0 ? cleanHead(msg.head) : null;
  if (part === 0 && !head) return null;
  return {
    race,
    part,
    last: msg.last === true,
    head,
    cal: cleanCal(msg.cal),
    samples: rows,
    events: cleanEvents(msg.events, REC_MAX_EVENTS),
  };
}

export const isFeel = (v: unknown): v is KanuFeel => KANU_FEELS.includes(v as KanuFeel);

/** A race on the admin page. */
export function trainingRow(r: KanuTrainingFile): TrainingRow {
  const count = (...e: string[]) => r.events.filter((x) => e.includes(x.e)).length;
  const last = r.samples.length ? r.samples[r.samples.length - 1][0] : 0;
  return {
    cols: {
      race: r.race,
      mode: r.head.buttons ? 'buttons' : 'sensors',
      seconds: Math.round(last / 100) / 10,
      samples: r.samples.length,
      detected: count('strokeL', 'strokeR', 'btnL', 'btnR'),
      applied: r.strokes.filter((s) => s[2] === 'ok').length,
      glitches: count('glitch'),
    },
    felt: r.label?.feel ?? null,
  };
}
