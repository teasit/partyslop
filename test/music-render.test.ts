// The pure part of the music renderer (npm run music): what is rendered of each song, how long,
// where its loop ends and where a tail is cut. The rendering itself needs Chromium and ffmpeg.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { writeZip } from '../scripts/render-music.ts';

// not a static import: plan.ts is browser code (DOM types), which the test project does not have
const PLAN = '../client/js/common/audio/plan.ts';
const P = await import(PLAN);
const SONGS_MOD = '../client/js/common/audio/songs.ts';
const { SONGS, PLAYLISTS } = await import(SONGS_MOD);

interface RenderPlan {
  track: string;
  variant: string;
  intensity: number;
  from: number;
  bpm: number;
  d: number;
  steps: number;
  bars: number;
  loopStart: number;
  loopEnd: number;
}
interface Playlist {
  tracks: string[];
  bars: number;
}
const playlists = PLAYLISTS as Record<string, Playlist>;
const songs = SONGS as Record<string, { bpm(i: number): number; bars?: number }>;
const plans = P.planAll() as RenderPlan[];

test('music render: every song is rendered, the suspense songs calm and tense', () => {
  assert.deepEqual([...new Set(plans.map((p) => p.track))], Object.keys(songs));
  const suspense = new Set([...playlists.stakes.tracks, ...playlists.countdown.tracks]);
  for (const name of Object.keys(songs)) {
    const variants = plans.filter((p) => p.track === name).map((p) => p.variant);
    assert.deepEqual(variants, suspense.has(name) ? ['calm', 'tense'] : ['main'], name);
  }
  for (const p of plans.filter((x) => x.variant === 'tense'))
    assert.ok(p.intensity > 0.85 && p.intensity < 0.92 && p.from > 0, p.track);
});

test('music render: a song lasts until its playlist moves on, else a loop of whole patterns', () => {
  for (const p of plans) {
    const song = songs[p.track];
    const list = Object.values(playlists).find((l) => l.tracks.includes(p.track));
    const bars = song.bars ?? list?.bars ?? 0;
    assert.equal(p.steps, (bars || P.RENDER.loopBars) * 16, p.track);
    assert.equal(p.bars, p.steps / 16);
    // a loop of 32 bars holds every 1-, 2-, 4- and 8-bar pattern a whole number of times
    if (!bars) assert.equal(P.RENDER.loopBars % 8, 0);
  }
  assert.equal(plans.find((p) => p.track === 'sunny')!.bars, playlists.menu.bars);
  assert.equal(plans.find((p) => p.track === 'bassBunker')!.bars, 64);
  assert.equal(plans.find((p) => p.track === 'casino')!.bars, 32);
});

test('music render: the loop is the steps after a short pre-roll, at the tempo of the render', () => {
  for (const p of plans) {
    const song = songs[p.track];
    assert.equal(p.bpm, song.bpm(p.intensity), p.track);
    assert.ok(Math.abs(p.d - 60 / p.bpm / 4) < 1e-12);
    assert.equal(p.loopStart, P.RENDER.preroll);
    assert.ok(Math.abs(p.loopEnd - p.loopStart - p.steps * p.d) < 1e-9, p.track);
  }
  // sunny: 40 bars at 126 bpm
  const sunny = plans.find((p) => p.track === 'sunny')!;
  assert.ok(Math.abs(sunny.loopEnd - sunny.loopStart - (40 * 4 * 60) / 126) < 1e-9);
});

test('music render: tempo curves – fixed songs stay, tension and techno speed up', () => {
  assert.equal(P.BPM_AT.length, 11);
  assert.deepEqual(P.trackBpm('sunny'), Array(11).fill(126));
  const tension = P.trackBpm('tension') as number[];
  assert.equal(tension[0], 92);
  assert.equal(tension[10], 188);
  const techno = P.trackBpm('bassBunker') as number[];
  assert.ok(techno[10] > techno[0]);
  const main = plans.find((p) => p.track === 'bassBunker')!;
  assert.equal(main.intensity, P.RENDER.refIntensity);
  assert.equal(plans.find((p) => p.track === 'sunny')!.intensity, 0);
});

test('music render: the tail ends where the sound has died away, at most tailMax later', () => {
  const rate = 1000;
  const n = 20 * rate;
  const quiet = [new Float32Array(n), new Float32Array(n)];
  for (let i = 0; i < 2500; i++) quiet[1][i] = 0.5 * Math.exp(-i / 200);
  // the music ends at 1 s, the right channel rings until ~2.9 s (−70 dB at 0.5·e^(−x/200))
  const ring = P.tailEnd(quiet, 1000, rate);
  assert.equal(ring.capped, false);
  const last = Math.floor(200 * Math.log(0.5 / 10 ** (-70 / 20)));
  assert.equal(ring.end, last + 1 + P.RENDER.endFade * rate);
  // a drone that goes on: cut at tailMax
  const drone = [new Float32Array(n).fill(0.1), new Float32Array(n)];
  const cut = P.tailEnd(drone, 1000, rate);
  assert.equal(cut.capped, true);
  assert.equal(cut.end, 1000 + P.RENDER.tailMax * rate);
  // fadeOut: down to 0 at the end, untouched before the fade
  P.fadeOut(drone, cut.end, 1, rate);
  assert.equal(drone[0][cut.end - 1], 0);
  assert.ok(Math.abs(drone[0][cut.end - 1001] - 0.1) < 1e-7);
  assert.ok(Math.abs(drone[0][cut.end - 500] - 0.05) < 0.001);
});

test('music render: the ZIP holds the files as they are', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'music-zip-'));
  const file = path.join(dir, 'm.zip');
  const files = [
    { name: 'manifest.json', data: Buffer.from('{"version":1}') },
    { name: 'a.1234.webm', data: Buffer.from([1, 2, 3, 4, 5]) },
  ];
  writeZip(file, files);
  const zip = fs.readFileSync(file);
  // end of central directory: 2 entries
  const end = zip.length - 22;
  assert.equal(zip.readUInt32LE(end), 0x06054b50);
  assert.equal(zip.readUInt16LE(end + 10), 2);
  let at = 0;
  for (const f of files) {
    assert.equal(zip.readUInt32LE(at), 0x04034b50);
    assert.equal(zip.readUInt32LE(at + 14), zlib.crc32(f.data));
    const nameLen = zip.readUInt16LE(at + 26);
    assert.equal(zip.toString('utf8', at + 30, at + 30 + nameLen), f.name);
    const start = at + 30 + nameLen;
    assert.deepEqual(zip.subarray(start, start + f.data.length), f.data);
    at = start + f.data.length;
  }
  fs.rmSync(dir, { recursive: true });
});
