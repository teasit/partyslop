/**
 * What `npm run music` (scripts/render-music.ts) renders of each song and how long: the pure part
 * of the renderer, shared by the render page (render-page.ts) and the tests. See
 * shared/music-manifest.ts for the layout of a file.
 */
import type { MusicVariant } from '/shared/music-manifest.js';
import { PLAYLISTS, SONGS, trackSteps, type Song } from './songs.ts';

/** The render settings: a change renders every track again (they are part of the input hash). */
export const RENDER = {
  /** sample rate (Hz) and channels of the files */
  rate: 48000,
  channels: 2,
  /**
   * The files are the engine's output × this. 1: the level the engine plays at today; the loudest
   * render peaks at about −6 dBFS (Dec 2026).
   */
  gain: 1,
  /** a render that peaks above this (dBFS) fails: lossy encoding adds a little on top */
  peakLimit: -1,
  /** the tail ends where the sound stays below this (dBFS) ... */
  tailFloor: -70,
  /** ... at most this long (seconds); a longer one (a drone) fades out over `tailFade` */
  tailMax: 8,
  tailFade: 1.5,
  /**
   * Silence before step 0 (seconds): some songs play a note a little before its step (loose
   * timing), the first step too.
   */
  preroll: 0.05,
  /** the last bit of every tail fades out (seconds): no click at the end of a file */
  endFade: 0.05,
  /** bars of a song that no playlist moves on from: a whole number of every song's patterns */
  loopBars: 32,
  /** the intensity of a single render of a song whose tempo follows the intensity (techno) */
  refIntensity: 0.3,
  /**
   * The suspense songs build up with the intensity (layers come in from 0.12 to 0.85): a calm and a
   * tense render, played from `from` on.
   */
  variants: {
    playlists: ['stakes', 'countdown'],
    calm: { intensity: 0.35, from: 0 },
    tense: { intensity: 0.9, from: 0.6 },
  },
};

/** The intensities the tempo is sampled at (MusicManifest.bpmAt). */
export const BPM_AT = Array.from({ length: 11 }, (_, k) => k / 10);

/** One render of one song. */
export interface RenderPlan {
  track: string;
  variant: MusicVariant;
  intensity: number;
  from: number;
  bpm: number;
  /** length of a 16th (seconds) */
  d: number;
  steps: number;
  bars: number;
  /** where step 0 is in the file (RENDER.preroll) */
  loopStart: number;
  /** loopStart + steps × d: where step `steps` would be */
  loopEnd: number;
}

/** The song's tempo at BPM_AT (rounded to 1/1000 bpm). */
export function bpmCurve(song: Song): number[] {
  return BPM_AT.map((i) => Math.round(song.bpm(i) * 1000) / 1000);
}

/** Every song (the keys of SONGS). */
export const songNames = () => Object.keys(SONGS);

/** bpmCurve of a song by name. */
export const trackBpm = (name: string) => bpmCurve(SONGS[name]);

/**
 * How many steps of a song a file holds: as long as the song plays before its playlist moves on
 * (the engine's trackSteps), or RENDER.loopBars for a song that plays until the round ends.
 */
export function renderSteps(name: string): number {
  const song = SONGS[name];
  if (!song) throw new Error(`unknown song ${name}`);
  return trackSteps({ song, list: null, track: name, name }) || RENDER.loopBars * 16;
}

/** The renders of one song (see RENDER.variants and refIntensity). */
export function planTrack(name: string): RenderPlan[] {
  const song = SONGS[name];
  if (!song) throw new Error(`unknown song ${name}`);
  const steps = renderSteps(name);
  const { variants } = RENDER;
  const suspense = variants.playlists.some((p) => PLAYLISTS[p]?.tracks.includes(name));
  const adaptive = song.bpm(0) !== song.bpm(1);
  const takes: { variant: MusicVariant; intensity: number; from: number }[] = suspense
    ? [
        { variant: 'calm', ...variants.calm },
        { variant: 'tense', ...variants.tense },
      ]
    : [{ variant: 'main', intensity: adaptive ? RENDER.refIntensity : 0, from: 0 }];
  return takes.map((x) => {
    const bpm = song.bpm(x.intensity);
    const d = 60 / bpm / 4;
    const loopStart = RENDER.preroll;
    return {
      track: name,
      ...x,
      bpm,
      d,
      steps,
      bars: steps / 16,
      loopStart,
      loopEnd: loopStart + steps * d,
    };
  });
}

/** Every render of every song (or of `names`). */
export function planAll(names: string[] = Object.keys(SONGS)): RenderPlan[] {
  return names.flatMap(planTrack);
}

/**
 * Where the file ends (in frames): after `from`, where every channel stays below RENDER.tailFloor
 * (plus RENDER.endFade), at most RENDER.tailMax seconds after `from`. `capped`: the sound went on
 * longer (it needs the long fade).
 */
export function tailEnd(
  channels: Float32Array[],
  from: number,
  rate: number,
): { end: number; capped: boolean } {
  const floor = 10 ** (RENDER.tailFloor / 20);
  const max = Math.min(channels[0].length, from + Math.round(RENDER.tailMax * rate));
  let last = from;
  for (const ch of channels)
    for (let i = max - 1; i > last; i--)
      if (Math.abs(ch[i]) > floor) {
        last = i;
        break;
      }
  const end = Math.min(max, last + 1 + Math.round(RENDER.endFade * rate));
  return { end, capped: last + 1 >= max - Math.round(RENDER.endFade * rate) };
}

/** Fades the frames before `end` out over `sec` seconds (a straight line down to 0). */
export function fadeOut(channels: Float32Array[], end: number, sec: number, rate: number) {
  const n = Math.min(end, Math.round(sec * rate));
  for (const ch of channels) for (let k = 0; k < n; k++) ch[end - n + k] *= 1 - (k + 1) / n;
}
