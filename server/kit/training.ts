/**
 * Training data of the games with sensor controls (Bowling, Kanu-Cup …): in a game's training
 * mode every throw / race is saved as one JSON file in <DATA_DIR>/<game>-training/ – the raw
 * sensor data from the phone with what the game made of it and (later) how the player felt it
 * went. The admin page lists them per game (GameDef.training), downloads them all at once, to
 * tune the detection, and deletes them; test fixtures can be made from them.
 */
import fs from 'node:fs';
import path from 'node:path';

/** What every training file has; the game adds the rest. */
export interface TrainingBase {
  /** ISO time */
  at: string;
  player: { id: string; name: string };
  label: unknown;
}

const GAME_RE = /^[a-z0-9-]{1,32}$/;
const FILE_RE = /^[\w.-]+\.json$/;

export function trainingDir(dataDir: string, game: string): string {
  if (!GAME_RE.test(game)) throw new Error(`bad game id: ${game}`);
  return path.join(dataDir, `${game}-training`);
}

/** Writes atomically (temp file + rename): the admin page never reads a half-written file. */
async function writeAtomic(file: string, data: string) {
  const tmp = `${file}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
  await fs.promises.writeFile(tmp, data);
  await fs.promises.rename(tmp, file);
}

const stamp = (d: Date) => d.toISOString().replace(/[:T]/g, '-').replace(/\..*$/, '');

/**
 * Saves a record; resolves with the file name (<time>-<player>-<tag>-<random>.json). `tag` says
 * which throw / race it was (letters, digits, dashes).
 */
export async function saveTraining(
  dataDir: string,
  game: string,
  rec: TrainingBase,
  tag: string,
): Promise<string> {
  const dir = trainingDir(dataDir, game);
  await fs.promises.mkdir(dir, { recursive: true });
  const who = rec.player.id.replace(/[^\w-]/g, '').slice(0, 12);
  const what = tag.replace(/[^\w-]/g, '').slice(0, 24);
  const name = `${stamp(new Date(rec.at))}-${who}-${what}-${Math.random().toString(36).slice(2, 6)}.json`;
  await writeAtomic(path.join(dir, name), JSON.stringify(rec));
  return name;
}

/** Sets the player's label of a saved record (the full label). */
export async function labelTraining(
  dataDir: string,
  game: string,
  file: string,
  label: unknown,
): Promise<void> {
  if (!FILE_RE.test(file)) return;
  const p = path.join(trainingDir(dataDir, game), file);
  const rec = JSON.parse(await fs.promises.readFile(p, 'utf8')) as TrainingBase;
  rec.label = label;
  await writeAtomic(p, JSON.stringify(rec));
}

/** All saved records of a game, newest first (unreadable files are left out). */
export function readTraining<T extends TrainingBase>(
  dataDir: string,
  game: string,
): { file: string; rec: T }[] {
  const dir = trainingDir(dataDir, game);
  let files: string[];
  try {
    files = fs.readdirSync(dir).filter((f) => FILE_RE.test(f));
  } catch {
    return [];
  }
  return files
    .sort()
    .reverse()
    .flatMap((file) => {
      try {
        return [{ file, rec: JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as T }];
      } catch {
        return [];
      }
    });
}

/** Everything of a game in one JSON array (the download on the admin page). */
export function exportTraining(dataDir: string, game: string): string {
  const dir = trainingDir(dataDir, game);
  const parts = readTraining(dataDir, game).map((s) =>
    fs.readFileSync(path.join(dir, s.file), 'utf8'),
  );
  return `[${parts.join(',\n')}]`;
}

/** Deletes all saved records of a game (nothing else in the folder); how many there were. */
export async function clearTraining(dataDir: string, game: string): Promise<number> {
  const dir = trainingDir(dataDir, game);
  let files: string[];
  try {
    files = (await fs.promises.readdir(dir)).filter((f) => FILE_RE.test(f));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return 0;
    throw e;
  }
  await Promise.all(files.map((f) => fs.promises.rm(path.join(dir, f), { force: true })));
  return files.length;
}

// ------------------------------------------------------------------ checking phone data

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Rows of `width` finite numbers (sensor samples), at least 1 and at most `max`; else null. */
export function cleanSamples(raw: unknown, width: number, max: number): number[][] | null {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > max) return null;
  const rows: number[][] = [];
  for (const row of raw) {
    if (!Array.isArray(row) || row.length !== width) return null;
    const vals = row.map(num);
    if (vals.some((v) => v === null)) return null;
    rows.push(vals as number[]);
  }
  return rows;
}

/** Markers `{ t, e }` (e: a short word); broken ones are dropped, at most `max`. */
export function cleanEvents(raw: unknown, max = 200): { t: number; e: string }[] {
  return (Array.isArray(raw) ? raw : []).slice(0, max).flatMap((x) => {
    const ev = x as { t?: unknown; e?: unknown };
    return num(ev?.t) !== null && typeof ev?.e === 'string' && /^[a-z0-9]{1,16}$/i.test(ev.e)
      ? [{ t: ev.t as number, e: ev.e }]
      : [];
  });
}

/** A finite number, or null. */
export const cleanNum = num;
