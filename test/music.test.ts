import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// Chip reads its settings from localStorage – the tests run without a browser
Object.defineProperty(globalThis, 'localStorage', {
  value: { getItem: () => null, setItem: () => {} },
  configurable: true,
});
// not a static import: audio.ts needs the DOM types, which the test project does not have
const AUDIO = '../client/js/common/audio.ts';
const { Chip, PLAYLISTS, SONGS } = await import(AUDIO);

interface Playlist {
  tracks: string[];
  bars: number;
}
interface Song {
  bpm(i: number): number;
  step(a: unknown, s: number, t: number, i: number, d: number): void;
}
const playlists = PLAYLISTS as Record<string, Playlist>;
const songs = SONGS as Record<string, Song>;

const i18n = (lang: string) =>
  JSON.parse(fs.readFileSync(new URL(`../i18n/${lang}.json`, import.meta.url), 'utf8'));

test('music: every playlist track exists and every track has a name', () => {
  for (const [name, list] of Object.entries(playlists))
    for (const tr of list.tracks) assert.ok(songs[tr], `${name}: unknown track ${tr}`);
  for (const lang of ['de', 'en']) {
    const names = i18n(lang).music.tracks;
    for (const key of Object.keys(songs)) assert.ok(names[key], `${lang}: no name for ${key}`);
  }
});

/** Counts what a song plays in some bars at one intensity (a fake engine, no WebAudio). */
function notes(key: string, intensity: number, bars = 4) {
  let n = 0;
  const count = () => {
    n++;
  };
  const fake = { tone: count, noise: count, kick: count, musicBus: {}, pulse12: {}, pulse25: {} };
  const song = songs[key];
  const d = 60 / song.bpm(intensity) / 4;
  for (let s = 0; s < bars * 16; s++) song.step(fake, s, s * d, intensity, d);
  return n;
}

test('music: the suspense tracks build up with the stakes', () => {
  for (const key of [...playlists.stakes.tracks, ...playlists.countdown.tracks]) {
    if (key === 'tension') continue;
    const song = songs[key];
    assert.ok(song.bpm(1) > song.bpm(0), `${key}: faster at the top`);
    const calm = notes(key, 0);
    const mid = notes(key, 0.5);
    const top = notes(key, 1);
    assert.ok(calm > 0 && calm < mid && mid < top, `${key}: ${calm} < ${mid} < ${top}`);
  }
});

test('music: each round plays the next track of the rotation, never one twice in a row', () => {
  const chip = new Chip();
  const list = playlists.stakes;
  const played: string[] = [];
  // a new Music object per round, like playMusic() after the music stopped
  for (let round = 0; round < list.tracks.length * 4; round++) {
    const m = { name: 'stakes', song: null, list, step: 0, next: 0, track: '' };
    chip.nextTrack(m);
    played.push(m.track);
  }
  for (let i = 1; i < played.length; i++) assert.notEqual(played[i], played[i - 1]);
  // every shuffled round plays all tracks once
  for (let i = 0; i < played.length; i += list.tracks.length)
    assert.deepEqual(played.slice(i, i + list.tracks.length).sort(), [...list.tracks].sort());
});
