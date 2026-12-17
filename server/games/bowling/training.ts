/**
 * Bowling training data: in training mode every throw is saved (server/kit/training.ts, in
 * <DATA_DIR>/bowling-training/) – the raw sensor data from the phone, what the player should try,
 * what the swing model made of it, what happened on the lane and (later) how the player felt it
 * went. The admin page lists them (`trainingRow`) and downloads them all at once (to tune the
 * model, see shared/bowling-swing.ts; test fixtures can be made from them).
 */
import {
  cleanEvents,
  cleanNum as num,
  cleanSamples,
  labelTraining as labelFile,
  saveTraining as saveFile,
} from '../../kit/training.ts';
import type { TrainingRow } from '../../types.ts';
import {
  RECORDING_MAX_SAMPLES,
  type TrainingLabel,
  type TrainingRecording,
  type TrainingTarget,
} from '../../../shared/games/bowling.ts';
import type { SwingThrow } from '../../../shared/bowling-swing.ts';
import type { Launch } from '../../../shared/games/bowling.ts';

export interface TrainingFile {
  v: 1;
  /** ISO time */
  at: string;
  player: { id: string; name: string };
  device: { ua: string };
  target: TrainingTarget | null;
  frame: number;
  roll: number;
  /** the start position (◀ ▶) */
  pos: number;
  /** what the phone measured */
  swing: SwingThrow;
  /** what the lane made of it, and what happened */
  launch: Launch;
  knocked: number;
  gutter: boolean;
  /** where the ball crossed the head pin line (m, + = right; null: it didn't get there) */
  atPins: number | null;
  label: TrainingLabel | null;
  recording: TrainingRecording;
}

/** Checks a recording from a phone (shape, sizes, numbers only). */
export function cleanRecording(raw: unknown): TrainingRecording | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const samples = cleanSamples(r.samples, 7, RECORDING_MAX_SAMPLES);
  if (!samples || samples.length < 2) return null;
  const events = cleanEvents(r.events);
  const point = (p: unknown) =>
    Array.isArray(p) && p.length === 3 && p.every((v) => num(v) !== null) ? (p as number[]) : null;
  const x1s = (Array.isArray(r.x1s) ? r.x1s : []).slice(0, 50).flatMap((x) => {
    const q = x as { t?: unknown; p?: unknown };
    const p = point(q?.p);
    return num(q?.t) !== null && p ? [{ t: q.t as number, p }] : [];
  });
  const ua = typeof r.ua === 'string' ? r.ua.slice(0, 300) : '';
  const rec: TrainingRecording = {
    v: r.v === 2 ? 2 : 1,
    interval: num(r.interval) ?? 0,
    samples,
    events,
    x1s,
    x2: point(r.x2),
    ua,
  };
  if (r.v === 2) {
    if (r.order === 'spec' || r.order === 'xyz') rec.order = r.order;
    const tilt = r.tilt as Record<string, unknown> | undefined;
    if (tilt && typeof tilt === 'object') rec.tilt = { spec: num(tilt.spec), xyz: num(tilt.xyz) };
  }
  return rec;
}

/** Saves a throw; resolves with the file name. */
export function saveTraining(dataDir: string, rec: TrainingFile): Promise<string> {
  return saveFile(dataDir, 'bowling', rec, `f${rec.frame + 1}r${rec.roll + 1}`);
}

/** Sets the player's label of a saved throw (the full label). */
export function labelTraining(dataDir: string, file: string, label: TrainingLabel): Promise<void> {
  return labelFile(dataDir, 'bowling', file, { ...label });
}

/** A throw on the admin page. */
export function trainingRow(r: TrainingFile): TrainingRow {
  return {
    cols: {
      target: r.target || '–',
      measured: `${r.swing.angle}° (${r.swing.method || 'plane'})`,
      pins: r.knocked,
      samples: r.recording.samples.length,
    },
    felt: [r.label?.dir, r.label?.timing].filter(Boolean).join(' · ') || null,
  };
}
