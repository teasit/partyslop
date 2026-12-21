/**
 * The pre-rendered music: every song of the chiptune engine (client/js/common/audio/songs.ts)
 * rendered to audio files by `npm run music` (scripts/render-music.ts) into public/music/, which the
 * server serves at MUSIC_URL. `manifest.json` there describes the files (MusicManifest).
 *
 * How a file is laid out: a short pre-roll (some songs play a note a moment before its step), the
 * music proper from `loopStart` (step 0) to `loopEnd` (where the step after the last one would be),
 * then only the `tail` – what was playing rings out (reverb, long notes), no new notes. So:
 * - a playlist that moves on after its bars plays a file to its end, and starts the next track at
 *   `loopEnd` (plus the engine's short breath) while this one rings out;
 * - a track that plays until the round ends loops: when an element is at `loopEnd − loopStart`, a
 *   second element starts the same file from 0 (its step 0 then sounds at the first one's
 *   `loopEnd`) while the first plays on to the end of the file. The two overlap, so there is no gap
 *   and no click even when the second one starts a few milliseconds late: the tail dies away by
 *   itself and the file starts in silence. Every file is rendered so that the music at `loopEnd`
 *   goes on exactly as it does from `loopStart` (its length is a whole number of the song's
 *   patterns), so any track can loop.
 */

/** The URL the files are served at (public/music/). */
export const MUSIC_URL = '/music/';
/** The manifest's file name in MUSIC_URL. */
export const MUSIC_MANIFEST = 'manifest.json';

/** The encodings of every render (see MusicManifest.formats). */
export type MusicFormat = 'opus' | 'aac';

export interface MusicFormatInfo {
  id: MusicFormat;
  /** file extension, e.g. "webm" */
  ext: string;
  /** for HTMLMediaElement.canPlayType() */
  mime: string;
  /** target bit rate (kbit/s) */
  kbps: number;
}

export interface MusicManifest {
  version: 1;
  /** sample rate of every file (Hz) */
  rate: number;
  /** channels of every file (stereo) */
  channels: number;
  /**
   * The files are the synth's output × `gain`: the music at full volume (MUSIC_VOL, the master
   * gain, lowpass and compressor of Synth.build), scaled by this one factor for every track – the
   * level the music had when it was synthesized live, so at element volume 1 it keeps its balance
   * with the live sound effects (SFX_VOL through the same master chain); with another `gain` the
   * sound effects would need the same factor.
   */
  gain: number;
  /** the encodings, in order of preference: play the first one the browser can play */
  formats: MusicFormatInfo[];
  /** the intensities `MusicTrack.bpm` is sampled at: 0, 0.1, …, 1 */
  bpmAt: number[];
  /** by song name (the keys of SONGS) */
  tracks: Record<string, MusicTrack>;
}

export interface MusicTrack {
  /**
   * The song's tempo at the intensities of `MusicManifest.bpmAt` (the same value throughout for most
   * songs). A render plays at `MusicRender.bpm`; to follow the intensity, set
   * playbackRate = bpm(intensity) / render.bpm (interpolate between the samples).
   */
  bpm: number[];
  /**
   * One render for most songs (`main`). The suspense songs (playlists `stakes`, `countdown`) build
   * up layer by layer with the intensity, so they have two: `calm` and `tense`; play the last one
   * whose `from` is at most the intensity.
   */
  renders: MusicRender[];
}

/** The renders of a track: one (`main`), or `calm` and `tense` for the suspense tracks. */
export const MUSIC_VARIANTS = ['main', 'calm', 'tense'] as const;
export type MusicVariant = (typeof MUSIC_VARIANTS)[number];

export interface MusicRender {
  variant: MusicVariant;
  /** the intensity it was rendered at */
  intensity: number;
  /** used from this intensity on (the first render: 0) */
  from: number;
  /** its tempo (the song's bpm at `intensity`) */
  bpm: number;
  /** the music proper in 16th notes (steps) and bars of 16 steps */
  steps: number;
  bars: number;
  /** where step 0 is (seconds, after the pre-roll), see the top of this file */
  loopStart: number;
  /** where the music proper ends and the tail begins (seconds): loopStart + steps × 16th */
  loopEnd: number;
  /** the length of the tail after loopEnd (seconds) */
  tail: number;
  /** the length of the file: loopEnd + tail (seconds) */
  duration: number;
  /** the loudest sample (dBFS) */
  peak: number;
  /** a hash of the rendered audio (also in the file names) */
  hash: string;
  /** a hash of what it was rendered from (engine, songs, settings): unchanged → not rendered again */
  input: string;
  /** the file (a name in MUSIC_URL) and its size per encoding */
  files: Record<MusicFormat, { name: string; bytes: number }>;
}
