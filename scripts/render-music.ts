// Renders every song of the chiptune engine to audio files (docs/dev/audio-performance.md):
//
//   npm run music                          every song – only what changed since the last run
//   npm run music -- tension hotSeat       only these songs
//   npm run music -- --force               render again even if nothing changed
//   npm run music -- --zip music.zip       afterwards: the files and the manifest in a ZIP
//   npm run music -- --hash                only print the input hash (the CI cache key)
//   npm run music -- -j 4                  4 songs at once (default: half the CPU cores)
//
// The songs play on the engine's own synth (client/js/common/audio/synth.ts) in an
// OfflineAudioContext of headless Chromium (playwright-core; CHROMIUM_PATH or the usual places),
// 48 kHz stereo; ffmpeg (on the PATH) encodes them to Opus in WebM and AAC in MP4. Out come
// public/music/<song>[.<variant>].<hash>.webm|m4a and public/music/manifest.json (MusicManifest in
// shared/music-manifest.ts). The folder is not in git: CI renders it for the Docker image and the
// release ZIP.
//
// A song is rendered again when its input changed: a hash of the bundled engine + songs + render
// settings (client/js/common/audio/plan.ts) and of the encoder settings below.
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as esbuild from 'esbuild';
import { chromium, type Page } from 'playwright-core';
import { findChromium } from './chromium.ts';
import {
  MUSIC_MANIFEST,
  type MusicFormat,
  type MusicFormatInfo,
  type MusicManifest,
  type MusicRender,
  type MusicTrack,
  type MusicVariant,
} from '../shared/music-manifest.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const OUT = path.join(ROOT, 'public', 'music');
const AUDIO = path.join(ROOT, 'client', 'js', 'common', 'audio');

/** The encodings: Opus first (better at this rate), AAC for the browsers without Opus. */
const FORMATS: (MusicFormatInfo & { args: string[] })[] = [
  {
    id: 'opus',
    ext: 'webm',
    mime: 'audio/webm; codecs="opus"',
    kbps: 96,
    args: ['-c:a', 'libopus', '-b:a', '96k', '-vbr', 'constrained', '-compression_level', '10'],
  },
  {
    id: 'aac',
    ext: 'm4a',
    mime: 'audio/mp4; codecs="mp4a.40.2"',
    kbps: 128,
    args: ['-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', '-f', 'mp4'],
  },
];

/** What plan.ts says about the songs (imported at run time: it is browser code, see below). */
interface RenderPlan {
  track: string;
  variant: MusicVariant;
  intensity: number;
  from: number;
  bpm: number;
  d: number;
  steps: number;
  bars: number;
  loopStart: number;
  loopEnd: number;
}
interface Plan {
  RENDER: { rate: number; channels: number; gain: number; peakLimit: number };
  BPM_AT: number[];
  planTrack(name: string): RenderPlan[];
  trackBpm(name: string): number[];
  songNames(): string[];
}
interface RenderResult {
  frames: number;
  peak: number;
  capped: boolean;
  ms: number;
}
/** What render-page.ts puts on the page's window (page.evaluate runs in the page: no closures). */
interface RenderPage {
  psRender(plan: RenderPlan): Promise<RenderResult>;
  psFrames(from: number, count: number): string;
}

/** The render page: plan, songs and synth in one script (and the hash of what goes into it). */
async function bundle(): Promise<string> {
  const out = await esbuild.build({
    entryPoints: [path.join(AUDIO, 'render-page.ts')],
    absWorkingDir: ROOT,
    bundle: true,
    write: false,
    format: 'iife',
    target: 'chrome111',
    tsconfig: path.join(ROOT, 'client', 'tsconfig.json'),
    // without comments and whitespace: a changed comment does not render everything again (the
    // names stay, for readable errors)
    minifyWhitespace: true,
    minifySyntax: true,
    logLevel: 'warning',
  });
  return out.outputFiles[0].text;
}

export const inputHash = (code: string) =>
  crypto
    .createHash('sha256')
    .update(code)
    .update(JSON.stringify(FORMATS))
    .digest('hex')
    .slice(0, 16);

const sha = (data: Buffer | string) =>
  crypto.createHash('sha256').update(data).digest('hex').slice(0, 10);

function run(cmd: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    p.stdout.on('data', (b) => (out += b));
    p.stderr.on('data', (b) => (out += b));
    p.on('error', reject);
    p.on('close', (code) =>
      code === 0 ? resolve(out) : reject(new Error(`${cmd} ${args.join(' ')}:\n${out}`)),
    );
  });
}

/** ffmpeg with libopus and its own AAC encoder, or an error that says what is missing. */
async function checkFfmpeg() {
  let list: string;
  try {
    list = await run('ffmpeg', ['-hide_banner', '-encoders']);
  } catch {
    throw new Error(
      'ffmpeg not found: the music renderer needs ffmpeg on the PATH (e.g. apt install ffmpeg)',
    );
  }
  for (const enc of ['libopus', 'aac'])
    if (!new RegExp(`^\\s*A\\S*\\s+${enc}\\s`, 'm').test(list))
      throw new Error(`ffmpeg has no ${enc} encoder: the music renderer needs it`);
}

/** Writes a ZIP (stored, not compressed: the audio is compressed already) of `files`. */
export function writeZip(file: string, files: { name: string; data: Buffer }[]) {
  const local: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  // 1 Jan 2020, 00:00: the same bytes for the same files
  const date = ((2020 - 1980) << 9) | (1 << 5) | 1;
  for (const { name, data } of files) {
    const n = Buffer.from(name);
    const crc = zlib.crc32(data);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt16LE(20, 4);
    head.writeUInt16LE(date, 12);
    head.writeUInt32LE(crc, 14);
    head.writeUInt32LE(data.length, 18);
    head.writeUInt32LE(data.length, 22);
    head.writeUInt16LE(n.length, 26);
    local.push(head, n, data);
    const dir = Buffer.alloc(46);
    dir.writeUInt32LE(0x02014b50, 0);
    dir.writeUInt16LE(20, 4);
    dir.writeUInt16LE(20, 6);
    dir.writeUInt16LE(date, 14);
    dir.writeUInt32LE(crc, 16);
    dir.writeUInt32LE(data.length, 20);
    dir.writeUInt32LE(data.length, 24);
    dir.writeUInt16LE(n.length, 28);
    dir.writeUInt32LE(offset, 42);
    central.push(dir, n);
    offset += head.length + n.length + data.length;
  }
  const size = central.reduce((s, b) => s + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(size, 12);
  end.writeUInt32LE(offset, 16);
  fs.writeFileSync(file, Buffer.concat([...local, ...central, end]));
}

function readManifest(): MusicManifest | null {
  try {
    const m = JSON.parse(fs.readFileSync(path.join(OUT, MUSIC_MANIFEST), 'utf8')) as MusicManifest;
    return m.version === 1 ? m : null;
  } catch {
    return null;
  }
}

/** The files the manifest names. */
const filesOf = (m: MusicManifest) =>
  Object.values(m.tracks).flatMap((t) =>
    t.renders.flatMap((r) => Object.values(r.files).map((f) => f.name)),
  );

const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/** Renders `plan` in `page` and encodes it: its manifest entry. */
async function renderOne(
  page: Page,
  plan: RenderPlan,
  P: Plan,
  input: string,
  tmp: string,
): Promise<{ render: MusicRender; ms: number } | { clipped: number }> {
  const { rate, channels, peakLimit } = P.RENDER;
  const res = await page.evaluate((p) => (globalThis as unknown as RenderPage).psRender(p), plan);
  if (res.peak > peakLimit) return { clipped: res.peak };
  // the samples, in pieces of a million frames (a page hands over strings, not buffers)
  const raw = path.join(tmp, `${plan.track}.${plan.variant}.f32`);
  const fd = fs.openSync(raw, 'w');
  const pcm = crypto.createHash('sha256');
  for (let i = 0; i < res.frames; i += 1 << 20) {
    const b64 = await page.evaluate(
      ([from, count]) => (globalThis as unknown as RenderPage).psFrames(from, count),
      [i, Math.min(1 << 20, res.frames - i)] as const,
    );
    const buf = Buffer.from(b64, 'base64');
    pcm.update(buf);
    fs.writeSync(fd, buf);
  }
  fs.closeSync(fd);
  const hash = pcm.digest('hex').slice(0, 10);
  const stem = plan.track + (plan.variant === 'main' ? '' : `.${plan.variant}`);
  const files = {} as MusicRender['files'];
  await Promise.all(
    FORMATS.map(async (f) => {
      const tmpOut = path.join(tmp, `${stem}.${f.ext}`);
      await run('ffmpeg', [
        ...['-hide_banner', '-loglevel', 'error', '-y'],
        ...['-f', 'f32le', '-ar', String(rate), '-ac', String(channels), '-i', raw],
        ...['-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact'],
        ...f.args,
        tmpOut,
      ]);
      const data = fs.readFileSync(tmpOut);
      const name = `${stem}.${sha(data)}.${f.ext}`;
      fs.writeFileSync(path.join(OUT, name), data);
      fs.rmSync(tmpOut);
      files[f.id] = { name, bytes: data.length };
    }),
  );
  fs.rmSync(raw);
  const r3 = (x: number) => Math.round(x * 1000) / 1000;
  const duration = res.frames / rate;
  return {
    ms: res.ms,
    render: {
      variant: plan.variant,
      intensity: plan.intensity,
      from: plan.from,
      bpm: r3(plan.bpm),
      steps: plan.steps,
      bars: plan.bars,
      loopStart: plan.loopStart,
      loopEnd: plan.loopEnd,
      tail: r3(duration - plan.loopEnd),
      duration,
      peak: Math.round(res.peak * 10) / 10,
      hash,
      input,
      files,
    },
  };
}

async function main() {
  const args = process.argv.slice(2);
  const take = (name: string) => {
    const i = args.indexOf(name);
    return i >= 0 ? args.splice(i, 2)[1] : undefined;
  };
  const flag = (name: string) => {
    const i = args.indexOf(name);
    return i >= 0 ? (args.splice(i, 1), true) : false;
  };
  const zip = take('--zip');
  const jobs = Math.max(1, Number(take('-j')) || Math.floor(os.availableParallelism() / 2));
  const force = flag('--force');
  const hashOnly = flag('--hash');
  const unknownFlag = args.find((a) => a.startsWith('-'));
  if (unknownFlag) throw new Error(`unknown option ${unknownFlag}`);

  const code = await bundle();
  const input = inputHash(code);
  if (hashOnly) return console.log(input);

  // browser code (DOM types), so not a static import: tsc checks the scripts without the DOM
  const P = (await import(pathToFileURL(path.join(AUDIO, 'plan.ts')).href)) as Plan;
  const songs = P.songNames();
  const unknown = args.filter((a) => !songs.includes(a));
  if (unknown.length) throw new Error(`unknown songs: ${unknown.join(', ')}`);
  const names = args.length ? args : songs;

  fs.mkdirSync(OUT, { recursive: true });
  const old = readManifest();
  const manifest: MusicManifest = {
    version: 1,
    rate: P.RENDER.rate,
    channels: P.RENDER.channels,
    gain: P.RENDER.gain,
    formats: FORMATS.map(({ id, ext, mime, kbps }) => ({ id, ext, mime, kbps })),
    bpmAt: P.BPM_AT,
    tracks: {},
  };
  // songs that are gone go from the manifest; a partial run keeps the others as they are
  for (const name of songs) if (old?.tracks[name]) manifest.tracks[name] = old.tracks[name];

  const fresh = (name: string, plan: RenderPlan) => {
    const r = old?.tracks[name]?.renders.find((x) => x.variant === plan.variant);
    return (
      !!r &&
      r.input === input &&
      Object.values(r.files).every((f) => fs.existsSync(path.join(OUT, f.name)))
    );
  };
  const todo = names.flatMap((n) => P.planTrack(n)).filter((p) => force || !fresh(p.track, p));
  const started = performance.now();
  const done = new Map<string, MusicRender>();
  /** The renders so far into the manifest, in the order of the plan (after every one: a run that
   * is stopped halfway keeps what it did). */
  const save = () => {
    for (const name of names) {
      const renders = P.planTrack(name)
        .map(
          (p) =>
            done.get(`${name}/${p.variant}`) ??
            old?.tracks[name]?.renders.find((r) => r.variant === p.variant),
        )
        .filter((r): r is MusicRender => !!r);
      if (renders.length) manifest.tracks[name] = { bpm: P.trackBpm(name), renders } as MusicTrack;
    }
    // in the order of the songs
    manifest.tracks = Object.fromEntries(
      songs.filter((n) => manifest.tracks[n]).map((n) => [n, manifest.tracks[n]]),
    );
    fs.writeFileSync(path.join(OUT, MUSIC_MANIFEST), JSON.stringify(manifest, null, 2) + '\n');
  };
  const clipped: string[] = [];
  let renderMs = 0;

  if (todo.length) {
    await checkFfmpeg();
    const executablePath = findChromium();
    const browser = await chromium.launch({ executablePath }).catch((e: Error) => {
      throw new Error(
        `Chromium could not start (set CHROMIUM_PATH${executablePath ? '' : ', none found'}): ${e.message}`,
      );
    });
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'partyslop-music-'));
    try {
      const queue = [...todo];
      let n = 0;
      const worker = async () => {
        const page = await browser.newPage();
        page.on('pageerror', (e) => console.error(`page error: ${e.message}`));
        await page.setContent('<!doctype html><title>music</title>');
        await page.addScriptTag({ content: code });
        for (let plan = queue.shift(); plan; plan = queue.shift()) {
          const label = `${plan.track}${plan.variant === 'main' ? '' : ` (${plan.variant})`}`;
          const r = await renderOne(page, plan, P, input, tmp);
          n++;
          if ('clipped' in r) {
            clipped.push(`${label}: ${r.clipped.toFixed(1)} dBFS`);
            console.error(`[${n}/${todo.length}] ${label}: CLIPS (${r.clipped.toFixed(1)} dBFS)`);
            continue;
          }
          renderMs += r.ms;
          done.set(`${plan.track}/${plan.variant}`, r.render);
          save();
          console.log(
            `[${n}/${todo.length}] ${label}: ${r.render.duration.toFixed(1)} s, peak ${r.render.peak} dBFS, rendered in ${(r.ms / 1000).toFixed(1)} s`,
          );
        }
        await page.close();
      };
      await Promise.all(Array.from({ length: Math.min(jobs, todo.length) }, worker));
    } finally {
      await browser.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }

  save();
  // files of earlier renders that nothing names any more
  const keep = new Set(filesOf(manifest));
  for (const f of fs.readdirSync(OUT))
    if (/\.(webm|m4a)$/.test(f) && !keep.has(f)) fs.rmSync(path.join(OUT, f));

  const all = Object.values(manifest.tracks).flatMap((t) => t.renders);
  const size = (id: MusicFormat) => all.reduce((s, r) => s + (r.files[id]?.bytes ?? 0), 0);
  console.log(
    `music: ${done.size} rendered, ${names.flatMap((n) => P.planTrack(n)).length - todo.length} unchanged` +
      ` in ${((performance.now() - started) / 1000).toFixed(1)} s` +
      (done.size ? ` (offline rendering ${(renderMs / 1000).toFixed(1)} s of it, summed)` : '') +
      `\nmusic: ${Object.keys(manifest.tracks).length} songs, ${all.length} files per format, ` +
      FORMATS.map((f) => `${f.id} ${mb(size(f.id))}`).join(', ') +
      ` → ${path.relative(ROOT, OUT)}/`,
  );
  if (zip) {
    const files = [MUSIC_MANIFEST, ...filesOf(manifest)].map((name) => ({
      name,
      data: fs.readFileSync(path.join(OUT, name)),
    }));
    writeZip(path.resolve(zip), files);
    console.log(`music: ${files.length} files → ${zip} (${mb(fs.statSync(zip).size)})`);
  }
  if (clipped.length) {
    console.error(
      `music: ${clipped.length} render(s) peak above ${P.RENDER.peakLimit} dBFS and were not written:\n  ` +
        clipped.join('\n  ') +
        '\nLower RENDER.gain in client/js/common/audio/plan.ts (one gain for every track).',
    );
    process.exitCode = 1;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch((e: Error) => {
    console.error(`music: ${e.message}`);
    process.exit(1);
  });
