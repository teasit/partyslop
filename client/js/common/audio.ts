/**
 * Tiny procedural chiptune engine (WebAudio). No audio files – everything is synthesized
 * with pulse/triangle oscillators and noise, NES style (the techno tracks add filtered saws and a
 * distorted kick, the Nordic ambience of Besiedeln a long hall).
 */
import { PUZZLE_CAFE, PUZZLE_JAZZ, PUZZLE_LOFI, PUZZLE_SONGS } from './music-puzzle.ts';
import { MARS_SONGS, MARS_TRACKS } from './music-mars.ts';
import { AGE_BARS, AGE_PLAYLISTS, AGE_SONGS } from './music-ages.ts';
import { playThroughSilentMode, wakeAudio } from './audio-wake.ts';
import { every } from './every.ts';

/**
 * How far ahead the music is scheduled (seconds). WebAudio plays the notes on time, but the
 * scheduler that hands them over runs on the page's main thread: a game loading its screen, a
 * busy render or the PC's TV picture in a frame can hold it up for a moment, and whatever wasn't
 * handed over by then comes too late. The price: tempo and suspense follow the intensity up to this
 * much later. A hidden tab gets the scheduler's ticks late (the browser
 * throttles it): a long buffer keeps it playing on.
 */
export const MUSIC_AHEAD = 1;
export const MUSIC_AHEAD_HIDDEN = 2;
/** how often the scheduler looks (ms; from a worker, see every()) */
const MUSIC_TICK_MS = 25;

/**
 * The engine's sample rate (Hz). Everything it plays goes through a 9 kHz lowpass (see unlock), so
 * 24 kHz – sound up to 12 kHz – loses nothing you hear and halves what the audio thread computes:
 * a slow TV box (Android TV) lagged with the music on. Recorded audio played through the engine is
 * cut at 12 kHz too (the Piper voices are 22 kHz anyway): clips that must sound like the original
 * play in an <audio> element of their own, like the Song Quiz clips (song-player.ts).
 * See docs/dev/audio-performance.md.
 */
export const MUSIC_RATE = 24000;

const midi = (m: number) => 440 * 2 ** ((m - 69) / 12);

type Wave = OscillatorType | PeriodicWave;

/** A song: tempo for an intensity (0..1) and a function that plays one 16th note. */
export interface Song {
  bpm(intensity: number): number;
  /** a: the engine, s: step number, t: start time, i: intensity, d: length of a 16th */
  step(a: Chip, s: number, t: number, i: number, d: number): void;
  /** its length in bars when a playlist rotates (instead of the playlist's bars) */
  bars?: number;
  /** its drones start with the track and last for minutes: who joins later plays it from the top */
  drones?: boolean;
}

interface Chord {
  root: number;
  notes: number[];
}

// ----------------------------------------------------------------- songs
// Each song: bpm(intensity) and step(a, s, t, intensity, dur16) called per 16th note.

const LOBBY_CHORDS: Chord[] = [
  { root: 48, notes: [60, 64, 67] }, // C
  { root: 45, notes: [57, 60, 64] }, // Am
  { root: 41, notes: [57, 60, 65] }, // F
  { root: 43, notes: [55, 59, 62] }, // G
];
const LOBBY_MELODY = [
  [72, 0, 76, 0, 79, 0, 76, 0, 77, 0, 76, 0, 72, 0, 0, 0],
  [72, 0, 74, 0, 76, 0, 72, 0, 69, 0, 0, 0, 0, 0, 0, 0],
  [69, 0, 72, 0, 77, 0, 76, 0, 74, 0, 72, 0, 74, 0, 0, 0],
  [74, 0, 79, 0, 77, 0, 76, 0, 74, 0, 0, 0, 71, 0, 74, 0],
  [76, 0, 76, 79, 0, 79, 76, 0, 77, 0, 77, 0, 76, 0, 72, 0],
  [72, 0, 72, 0, 76, 0, 74, 0, 72, 0, 69, 0, 0, 0, 0, 0],
  [69, 0, 72, 0, 77, 0, 81, 0, 79, 0, 77, 0, 76, 0, 77, 0],
  [79, 0, 0, 0, 74, 0, 0, 0, 71, 0, 74, 0, 79, 0, 0, 0],
];

function lobbyLike(bpm: number, melody: number[][], transpose = 0): Song {
  return {
    bpm: () => bpm,
    step(a, s, t, i, d) {
      const bar = Math.floor(s / 16);
      const st = s % 16;
      const ch = LOBBY_CHORDS[bar % 4];
      const tr = transpose;
      if (st % 4 === 0)
        a.tone({
          freq: midi(ch.root - 12 + tr),
          t,
          dur: d * 2.5,
          wave: 'triangle',
          vol: 0.32,
          bus: a.musicBus,
        });
      if (st % 4 === 2)
        a.tone({
          freq: midi(ch.root + tr),
          t,
          dur: d * 1.5,
          wave: 'triangle',
          vol: 0.25,
          bus: a.musicBus,
        });
      if (st % 2 === 0)
        a.tone({
          freq: midi(ch.notes[(st / 2) % 3] + 12 + tr),
          t,
          dur: d * 0.9,
          wave: a.pulse12,
          vol: 0.045,
          bus: a.musicBus,
        });
      const mel = melody[bar % melody.length][st];
      if (mel)
        a.tone({
          freq: midi(mel + tr),
          t,
          dur: d * 1.8,
          wave: a.pulse25,
          vol: 0.08,
          bus: a.musicBus,
          vibrato: true,
        });
      if (st % 8 === 0) a.kick(t, 0.5);
      if (st % 8 === 4) a.noise({ t, dur: 0.08, vol: 0.12, hp: 1800, bus: a.musicBus });
      if (st % 2 === 1) a.noise({ t, dur: 0.025, vol: 0.05, hp: 7000, bus: a.musicBus });
    },
  };
}

const TENSION_BARS: Chord[] = [
  { root: 45, notes: [57, 60, 64] }, // Am
  { root: 45, notes: [57, 60, 64] }, // Am
  { root: 41, notes: [53, 57, 60] }, // F
  { root: 40, notes: [52, 56, 59] }, // E
];

const tension: Song = {
  bpm: (i) => 92 + 96 * i,
  step(a, s, t, i, d) {
    const bar = Math.floor(s / 16);
    const st = s % 16;
    const ch = TENSION_BARS[bar % 4];
    const tr = i > 0.92 ? 1 : 0; // the last seconds: a semitone higher
    // heartbeat kick
    if (st % 4 === 0) a.kick(t, 0.55);
    if (i < 0.25 && st % 4 === 1) a.kick(t, 0.25);
    // bass on 8ths
    if (st % 2 === 0) {
      const oct = st % 4 === 2 ? 0 : -12;
      a.tone({
        freq: midi(ch.root + oct + tr),
        t,
        dur: d * 1.6,
        wave: 'triangle',
        vol: 0.34,
        bus: a.musicBus,
      });
    }
    if (i >= 0.2 && st % 4 === 2) a.noise({ t, dur: 0.03, vol: 0.06, hp: 7000, bus: a.musicBus });
    if (i >= 0.4) {
      a.tone({
        freq: midi(ch.notes[st % 3] + 12 + tr),
        t,
        dur: d * 0.8,
        wave: a.pulse12,
        vol: 0.035,
        bus: a.musicBus,
      });
      if (st % 8 === 4) a.noise({ t, dur: 0.09, vol: 0.13, hp: 1500, bus: a.musicBus });
    }
    if (i >= 0.65) {
      if (st % 2 === 1) a.noise({ t, dur: 0.02, vol: 0.05, hp: 8000, bus: a.musicBus });
      if ([0, 3, 6, 10, 12].includes(st))
        a.tone({
          freq: midi(ch.notes[2] + 24 + tr),
          t,
          dur: d * 0.9,
          wave: a.pulse25,
          vol: 0.05,
          bus: a.musicBus,
        });
    }
    if (i >= 0.85 && st % 4 === 0) {
      a.tone({
        freq: midi((st % 8 === 0 ? 88 : 87) + tr),
        t,
        dur: d * 1.2,
        wave: 'square',
        vol: 0.035,
        bus: a.musicBus,
      });
    }
  },
};

const thinking: Song = {
  bpm: () => 100,
  step(a, s, t, i, d) {
    const st = s % 32;
    const notes = [69, 72, 76, 72, 71, 74, 77, 74];
    if (st % 4 === 0)
      a.tone({
        freq: midi(notes[(st / 4) % 8] - 12),
        t,
        dur: d * 3,
        wave: a.pulse12,
        vol: 0.05,
        bus: a.musicBus,
      });
    if (st % 8 === 0)
      a.tone({ freq: midi(45), t, dur: d * 6, wave: 'triangle', vol: 0.25, bus: a.musicBus });
    if (st % 8 === 6) a.noise({ t, dur: 0.02, vol: 0.04, hp: 8000, bus: a.musicBus });
  },
};

// smoky casino swing: walking bass, off-beat chord stabs, brushed hats
const CASINO_CHORDS = [
  { walk: [45, 48, 50, 52], notes: [57, 60, 64, 67] }, // Am7
  { walk: [50, 53, 55, 57], notes: [57, 60, 62, 65] }, // Dm7
  { walk: [43, 47, 50, 53], notes: [55, 59, 62, 65] }, // G7
  { walk: [48, 52, 55, 52], notes: [55, 60, 64, 67] }, // Cmaj
];
const casino: Song = {
  bpm: () => 92,
  step(a, s, t, i, d) {
    const bar = Math.floor(s / 16) % 4;
    const st = s % 16;
    const ch = CASINO_CHORDS[bar];
    if (st % 4 === 0)
      a.tone({
        freq: midi(ch.walk[st / 4] - 12),
        t,
        dur: d * 3.2,
        wave: 'triangle',
        vol: 0.3,
        bus: a.musicBus,
      });
    // swung stabs on the "and" of 2 and 4
    if (st === 6 || st === 14)
      for (const n of ch.notes)
        a.tone({
          freq: midi(n),
          t: t + d * 0.33,
          dur: d * 1.2,
          wave: a.pulse12,
          vol: 0.025,
          bus: a.musicBus,
        });
    if (st % 4 === 0) a.noise({ t, dur: 0.05, vol: 0.035, hp: 6000, bus: a.musicBus });
    if (st % 4 === 3)
      a.noise({ t: t + d * 0.33, dur: 0.03, vol: 0.025, hp: 8000, bus: a.musicBus });
    if (st === 4 || st === 12) a.noise({ t, dur: 0.12, vol: 0.05, hp: 2500, bus: a.musicBus });
    // lazy melody every other loop
    const mel = [
      [76, 0, 0, 74, 0, 0, 72, 0, 0, 0, 69, 0, 0, 0, 0, 0],
      [0, 0, 77, 0, 76, 0, 74, 0, 0, 0, 0, 0, 72, 0, 0, 0],
      [71, 0, 0, 72, 0, 0, 74, 0, 77, 0, 0, 0, 76, 0, 74, 0],
      [72, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    ][bar][st];
    if (mel && Math.floor(s / 64) % 2 === 1)
      a.tone({
        freq: midi(mel),
        t: t + (st % 2 ? d * 0.33 : 0),
        dur: d * 2.5,
        wave: a.pulse25,
        vol: 0.05,
        bus: a.musicBus,
        vibrato: true,
      });
  },
};

// ------------------------------------------------- more tracks for the rotations
// A generic band: chords (one per bar), a 16-step melody per bar (0 = rest), a bass style,
// a drum style and an optional arpeggio. Enough knobs to make tracks sound clearly different.
const C = (root: number, ...notes: number[]): Chord => ({ root, notes });

interface BandOptions {
  bpm: number;
  chords: Chord[];
  /** 16 steps per bar, 0 = rest */
  melody: number[][];
  bass?: 'pump' | 'walk' | 'funk' | 'long';
  drums?: 'rock' | 'four' | 'shuffle' | 'soft';
  arp?: 'up' | 'fast' | 'stab' | 'none';
  lead?: 'pulse25' | 'square';
  swing?: number;
  /** the melody starts in this bar (the track builds up) */
  melodyFrom?: number;
}

function band({
  bpm,
  chords,
  melody,
  bass = 'pump',
  drums = 'rock',
  arp = 'up',
  lead = 'pulse25',
  swing = 0,
  melodyFrom = 0,
}: BandOptions): Song {
  return {
    bpm: () => bpm,
    step(a, s, t, i, d) {
      const bar = Math.floor(s / 16);
      const st = s % 16;
      const ch = chords[bar % chords.length];
      const sw = st % 2 ? d * swing : 0;
      const tt = t + sw;
      const bus = a.musicBus;
      // bass
      if (bass === 'pump' && st % 2 === 0)
        a.tone({
          freq: midi(ch.root - 12 + (st % 4 === 2 ? 12 : 0)),
          t: tt,
          dur: d * 1.4,
          wave: 'triangle',
          vol: 0.3,
          bus,
        });
      if (bass === 'walk' && st % 4 === 0)
        a.tone({
          freq: midi(ch.root - 12 + [0, 4, 7, 9][st / 4]),
          t: tt,
          dur: d * 3.4,
          wave: 'triangle',
          vol: 0.3,
          bus,
        });
      if (bass === 'funk' && [0, 3, 6, 10, 11, 14].includes(st))
        a.tone({
          freq: midi(ch.root - 12 + (st === 10 ? 12 : st === 14 ? 7 : 0)),
          t: tt,
          dur: d * 1.1,
          wave: 'triangle',
          vol: 0.32,
          bus,
        });
      if (bass === 'long' && st % 8 === 0)
        a.tone({ freq: midi(ch.root - 12), t: tt, dur: d * 7, wave: 'triangle', vol: 0.26, bus });
      // arpeggio
      if (arp === 'up' && st % 2 === 0)
        a.tone({
          freq: midi(ch.notes[(st / 2) % ch.notes.length] + 12),
          t: tt,
          dur: d * 0.9,
          wave: a.pulse12,
          vol: 0.04,
          bus,
        });
      if (arp === 'fast')
        a.tone({
          freq: midi(ch.notes[st % ch.notes.length] + 12),
          t: tt,
          dur: d * 0.8,
          wave: a.pulse12,
          vol: 0.03,
          bus,
        });
      if (arp === 'stab' && (st === 4 || st === 12))
        for (const n of ch.notes)
          a.tone({ freq: midi(n), t: tt, dur: d * 1.5, wave: a.pulse12, vol: 0.022, bus });
      // melody (optionally only from a later loop on, so the track builds up)
      const mel = s >= melodyFrom * 16 ? melody[bar % melody.length][st] : 0;
      if (mel)
        a.tone({
          freq: midi(mel),
          t: tt,
          dur: d * 1.7,
          wave: lead === 'square' ? 'square' : a.pulse25,
          vol: lead === 'square' ? 0.045 : 0.075,
          bus,
          vibrato: true,
        });
      // drums
      if (drums === 'rock') {
        if (st % 8 === 0) a.kick(t, 0.5);
        if (st % 8 === 4) a.noise({ t, dur: 0.08, vol: 0.12, hp: 1800, bus });
        if (st % 2 === 1) a.noise({ t: tt, dur: 0.025, vol: 0.045, hp: 7000, bus });
      } else if (drums === 'four') {
        if (st % 4 === 0) a.kick(t, 0.5);
        if (st % 4 === 2) a.noise({ t, dur: 0.03, vol: 0.06, hp: 8000, bus });
        if (st % 8 === 4) a.noise({ t, dur: 0.07, vol: 0.09, hp: 2000, bus });
      } else if (drums === 'shuffle') {
        if (st % 8 === 0) a.kick(t, 0.45);
        if (st % 8 === 4) a.noise({ t, dur: 0.07, vol: 0.1, hp: 2200, bus });
        if (st % 2 === 0) a.noise({ t, dur: 0.02, vol: 0.04, hp: 7000, bus });
        if (st % 4 === 3) a.noise({ t: tt, dur: 0.02, vol: 0.035, hp: 7000, bus });
      } else if (drums === 'soft') {
        if (st === 0) a.kick(t, 0.3);
        if (st % 4 === 2) a.noise({ t, dur: 0.02, vol: 0.025, hp: 9000, bus });
      }
    },
  };
}

const sunny = band({
  bpm: 126,
  chords: [C(41, 57, 60, 65), C(48, 55, 60, 64), C(50, 57, 62, 65), C(46, 58, 62, 65)], // F C Dm Bb
  melody: [
    [77, 0, 77, 0, 81, 0, 79, 77, 0, 0, 74, 0, 72, 0, 0, 0],
    [76, 0, 76, 0, 79, 0, 77, 76, 0, 0, 72, 0, 0, 0, 0, 0],
    [74, 0, 77, 0, 81, 0, 84, 0, 81, 0, 77, 0, 74, 0, 77, 0],
    [74, 0, 72, 0, 70, 0, 72, 0, 74, 0, 0, 0, 0, 0, 0, 0],
  ],
  bass: 'pump',
  drums: 'four',
  arp: 'up',
  melodyFrom: 4,
});

const groove = band({
  bpm: 104,
  chords: [C(50, 60, 65, 69), C(43, 59, 62, 65), C(48, 59, 64, 67), C(45, 60, 64, 67)], // Dm7 G7 Cmaj7 Am7
  melody: [
    [0, 0, 74, 0, 0, 77, 0, 74, 0, 72, 0, 0, 69, 0, 0, 0],
    [0, 0, 71, 0, 74, 0, 0, 77, 0, 0, 79, 0, 77, 0, 0, 0],
    [76, 0, 0, 74, 0, 72, 0, 0, 71, 0, 72, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 72, 0, 74, 0, 76, 0, 79, 0, 76, 0, 74, 0],
  ],
  bass: 'funk',
  drums: 'shuffle',
  arp: 'stab',
  swing: 0.3,
  melodyFrom: 2,
});

const chase = band({
  bpm: 146,
  chords: [C(40, 55, 59, 64), C(36, 55, 60, 64), C(38, 57, 62, 66), C(35, 54, 59, 63)], // Em C D B
  melody: [
    [76, 0, 79, 0, 83, 0, 79, 0, 76, 0, 79, 0, 83, 0, 84, 0],
    [84, 0, 83, 0, 79, 0, 76, 0, 72, 0, 76, 0, 79, 0, 0, 0],
    [78, 0, 81, 0, 86, 0, 81, 0, 78, 0, 81, 0, 86, 0, 88, 0],
    [87, 0, 86, 0, 83, 0, 78, 0, 75, 0, 0, 0, 71, 0, 75, 0],
  ],
  bass: 'pump',
  drums: 'rock',
  arp: 'fast',
  lead: 'square',
  melodyFrom: 2,
});

const dreamy = band({
  bpm: 84,
  chords: [
    C(41, 57, 60, 64, 67),
    C(40, 55, 59, 62, 67),
    C(38, 57, 60, 65, 69),
    C(36, 55, 59, 64, 67),
  ], // Fmaj7 Em7 Dm9 Cmaj7
  melody: [
    [0, 0, 0, 0, 81, 0, 0, 0, 79, 0, 0, 0, 76, 0, 0, 0],
    [0, 0, 0, 0, 74, 0, 0, 0, 76, 0, 79, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 77, 0, 0, 0, 76, 0, 0, 0, 74, 0, 72, 0],
    [0, 0, 0, 0, 71, 0, 0, 0, 72, 0, 0, 0, 0, 0, 0, 0],
  ],
  bass: 'long',
  drums: 'soft',
  arp: 'fast',
  melodyFrom: 4,
});

const boogie = band({
  bpm: 132,
  chords: [
    C(43, 59, 62, 65),
    C(43, 59, 62, 65),
    C(48, 60, 64, 70),
    C(43, 59, 62, 65),
    C(50, 62, 66, 72),
    C(48, 60, 64, 70),
    C(43, 59, 62, 65),
    C(50, 62, 66, 72),
  ], // G7 G7 C7 G7 D7 C7 G7 D7
  melody: [
    [79, 0, 0, 82, 0, 83, 0, 0, 86, 0, 0, 0, 83, 0, 79, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    [84, 0, 0, 87, 0, 88, 0, 0, 91, 0, 0, 0, 88, 0, 84, 0],
    [83, 0, 79, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    [86, 0, 0, 0, 84, 0, 0, 0, 81, 0, 0, 0, 78, 0, 0, 0],
    [84, 0, 0, 0, 82, 0, 0, 0, 79, 0, 0, 0, 76, 0, 0, 0],
    [79, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    [74, 0, 78, 0, 81, 0, 84, 0, 86, 0, 0, 0, 0, 0, 0, 0],
  ],
  bass: 'walk',
  drums: 'shuffle',
  arp: 'stab',
  swing: 0.33,
  melodyFrom: 8,
});

// two more calm background variants (for answering/guessing)
const ponder = band({
  bpm: 96,
  chords: [C(45, 57, 60, 64), C(41, 57, 60, 65), C(43, 55, 59, 62), C(40, 56, 59, 64)], // Am F G E
  melody: [[0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]],
  bass: 'long',
  drums: 'soft',
  arp: 'up',
});
const tiptoe = band({
  bpm: 108,
  chords: [C(48, 60, 64, 67), C(45, 57, 60, 64), C(50, 57, 62, 65), C(43, 55, 59, 62)], // C Am Dm G
  melody: [
    [0, 0, 72, 0, 0, 0, 74, 0, 0, 0, 76, 0, 0, 0, 0, 0],
    [0, 0, 72, 0, 0, 0, 69, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 74, 0, 0, 0, 77, 0, 0, 0, 74, 0, 0, 0, 0, 0],
    [0, 0, 71, 0, 0, 0, 0, 0, 74, 0, 0, 0, 0, 0, 0, 0],
  ],
  bass: 'walk',
  drums: 'soft',
  arp: 'stab',
  lead: 'square',
  melodyFrom: 4,
});

// ------------------------------------------------- boom bap (Reimschlacht)
// Hip-hop beats at a fixed tempo (the game times its lines to whole bars): a dusty kick/snare
// pattern with swung hats, a bass that follows the kick and a looped two-bar "sample".
interface BeatOptions {
  bpm: number;
  chords: Chord[];
  /** a looped figure per bar (16 steps, 0 = rest) */
  sample: number[][];
  /** kick steps in a bar */
  kicks?: number[];
  swing?: number;
}

function boomBap({ bpm, chords, sample, kicks = [0, 7, 10], swing = 0.22 }: BeatOptions): Song {
  return {
    bpm: () => bpm,
    step(a, s, t, i, d) {
      const bar = Math.floor(s / 16);
      const st = s % 16;
      const ch = chords[bar % chords.length];
      const bus = a.musicBus;
      const tt = t + (st % 2 ? d * swing : 0);
      if (kicks.includes(st)) {
        a.kick(t, 0.6);
        a.tone({
          freq: midi(ch.root - 12),
          t,
          dur: d * (st === 0 ? 3.5 : 1.8),
          wave: 'triangle',
          vol: 0.36,
          bus,
        });
      }
      // snare on 2 and 4: noise burst plus a short body
      if (st === 4 || st === 12) {
        a.noise({ t, dur: 0.14, vol: 0.17, hp: 1400, bus });
        a.tone({ freq: 190, slide: 140, t, dur: 0.06, vol: 0.12, wave: 'triangle', bus });
      }
      if (st % 2 === 0 || st === 15)
        a.noise({ t: tt, dur: 0.02, vol: st % 4 === 2 ? 0.06 : 0.035, hp: 8000, bus });
      if (st === 0)
        for (const n of ch.notes)
          a.tone({ freq: midi(n), t, dur: d * 6, wave: a.pulse12, vol: 0.02, bus });
      const n = sample[bar % sample.length][st];
      if (n) a.tone({ freq: midi(n), t: tt, dur: d * 1.6, wave: a.pulse25, vol: 0.05, bus });
    },
  };
}

const beatDusty = boomBap({
  bpm: 90,
  chords: [C(45, 57, 60, 64), C(41, 57, 60, 65), C(43, 55, 59, 62), C(40, 55, 59, 64)], // Am F G Em
  sample: [
    [76, 0, 0, 72, 0, 0, 69, 0, 0, 0, 72, 0, 0, 0, 0, 0],
    [77, 0, 0, 72, 0, 0, 69, 0, 0, 0, 0, 0, 65, 0, 0, 0],
    [74, 0, 0, 71, 0, 0, 67, 0, 0, 0, 71, 0, 0, 0, 0, 0],
    [71, 0, 0, 67, 0, 0, 64, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  ],
});

const beatStreet = boomBap({
  bpm: 90,
  chords: [C(38, 57, 62, 65), C(46, 58, 62, 65), C(36, 55, 60, 64), C(45, 57, 61, 64)], // Dm Bb C A
  sample: [
    [0, 0, 74, 0, 77, 0, 0, 0, 81, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 74, 0, 77, 0, 0, 0, 82, 0, 81, 0, 0, 0, 0, 0],
    [0, 0, 72, 0, 76, 0, 0, 0, 79, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 73, 0, 76, 0, 0, 0, 81, 0, 0, 0, 76, 0, 0, 0],
  ],
  kicks: [0, 3, 8, 10],
  swing: 0.28,
});

// ------------------------------------------------------- suspense (high stakes)
// Quiz-show suspense: a held chord pad and a low pulse that stay out of the way at intensity 0,
// then heartbeat, ticking clock, arpeggio, motif and snare come in as the stakes rise. Near the
// top the tempo climbs, a fill rolls into every 4th bar and the key moves up a semitone.

interface SuspenseOptions {
  /** tempo at intensity 0 and at intensity 1 */
  bpm: [number, number];
  /** one chord per bar (bass = root an octave down: keep roots around 40..52) */
  chords: Chord[];
  /** 16 steps per bar, 0 = rest; long notes – a note lasts until the next one */
  motif: number[][];
  bass?: 'pulse' | 'gallop' | 'ostinato' | 'drone';
  beat?: 'heart' | 'four' | 'half';
  pad?: 'pulse' | 'triangle';
  /** the intensity from which the motif plays */
  motifAt?: number;
}

/** Steps until the next note of a 16-step bar (how long a motif note is held). */
function holdSteps(bar: number[], st: number): number {
  let n = 1;
  while (st + n < 16 && !bar[st + n] && n < 8) n++;
  return n;
}

function suspense({
  bpm: [slow, fast],
  chords,
  motif,
  bass = 'pulse',
  beat = 'heart',
  pad = 'pulse',
  motifAt = 0.6,
}: SuspenseOptions): Song {
  return {
    // the tempo mostly rises at the top end
    bpm: (i) => slow + (fast - slow) * i * i,
    step(a, s, t, i, d) {
      const bar = Math.floor(s / 16);
      const st = s % 16;
      const ch = chords[bar % chords.length];
      // the last stretch: a semitone higher
      const tr = i > 0.92 ? 1 : 0;
      const bus = a.musicBus;
      const lastBar = bar % 4 === 3;

      // pad: the chord held over the whole bar, swelling in
      if (st === 0)
        for (const n of ch.notes)
          a.tone({
            freq: midi(n + tr),
            t,
            dur: d * 16,
            attack: d * 4,
            wave: pad === 'triangle' ? 'triangle' : a.pulse12,
            vol: (pad === 'triangle' ? 0.06 : 0.016) * (1 + i * 0.5),
            bus,
          });

      // bass
      const root = ch.root - 12 + tr;
      const b = (n: number, len: number, vol = 0.3) =>
        a.tone({ freq: midi(n), t, dur: d * len, wave: 'triangle', vol, bus });
      if (bass === 'drone') {
        if (st % 8 === 0) b(root, 8, 0.28);
        if (i >= 0.5 && st % 2 === 1) b(root + 12, 0.9, 0.16);
      } else if (i < 0.3) {
        // calm: only on the beat
        if (st % 4 === 0) b(root, 3, 0.28);
      } else if (bass === 'pulse') {
        if (st % 2 === 0) b(root + (i >= 0.75 && st % 4 === 2 ? 12 : 0), 1.5);
        if (i >= 0.85 && st % 2 === 1) b(root, 0.8, 0.18);
      } else if (bass === 'gallop') {
        if (st % 4 !== 1) b(root + (st % 4 === 3 ? 7 : 0), st % 4 === 0 ? 1.6 : 0.9);
      } else if (bass === 'ostinato') {
        if (st % 2 === 0) b(root + [0, 7, 12, 7][(st / 2) % 4], 1.6);
      }

      // beat
      if (beat === 'heart') {
        // lub-dub
        if (i >= 0.12 && (st === 0 || st === 8)) a.kick(t, 0.5);
        if (i >= 0.12 && (st === 2 || st === 10)) a.kick(t, 0.3);
        if (i >= 0.7 && (st === 4 || st === 12)) a.kick(t, 0.4);
      } else if (beat === 'four') {
        if (i >= 0.2 && st % 4 === 0) a.kick(t, 0.45);
      } else if (beat === 'half') {
        if (i >= 0.15 && (st === 0 || st === 8)) a.kick(t, 0.5);
        if (i >= 0.6 && st === 11) a.kick(t, 0.35);
      }

      // the clock: tick – tock, later on every 8th
      if (i >= 0.3 && st % (i >= 0.65 ? 2 : 4) === 0)
        a.noise({ t, dur: 0.018, vol: 0.035, hp: st % 8 === 0 ? 9000 : 6000, bus });

      // arpeggio
      if (i >= 0.5)
        a.tone({
          freq: midi(ch.notes[st % ch.notes.length] + 12 + tr),
          t,
          dur: d * 0.8,
          wave: a.pulse12,
          vol: 0.018 + 0.012 * i,
          bus,
        });

      // motif
      const m = motif[bar % motif.length];
      if (i >= motifAt && m[st])
        a.tone({
          freq: midi(m[st] + tr),
          t,
          dur: d * holdSteps(m, st) * 0.95,
          wave: a.pulse25,
          vol: 0.05,
          bus,
          vibrato: true,
        });

      // snare on 2 and 4
      if (i >= 0.7 && (st === 4 || st === 12) && !(i >= 0.85 && lastBar && st >= 8))
        a.noise({ t, dur: 0.08, vol: 0.1, hp: 1600, bus });

      // the top: tremolo, a rising snare roll into every 4th bar, a crash on the downbeat
      if (i >= 0.85) {
        a.tone({
          freq: midi(ch.notes[2] + 24 + tr),
          t,
          dur: d * 0.5,
          wave: a.pulse12,
          vol: 0.014,
          bus,
        });
        if (lastBar && st >= 8)
          a.noise({ t, dur: 0.05, vol: 0.04 + 0.012 * (st - 8), hp: 1600, bus });
        if (st === 0 && bar % 4 === 0) a.noise({ t, dur: 0.7, vol: 0.06, hp: 4000, bus });
      }
    },
  };
}

// poker: one of these per hand (playlist "stakes")
const hotSeat = suspense({
  bpm: [84, 128],
  chords: [C(45, 57, 60, 64), C(41, 57, 60, 65), C(50, 57, 62, 65), C(40, 56, 59, 64)], // Am F Dm E
  motif: [
    [76, 0, 0, 0, 0, 0, 77, 0, 76, 0, 0, 0, 0, 0, 0, 0],
    [72, 0, 0, 0, 0, 0, 0, 0, 69, 0, 0, 0, 72, 0, 0, 0],
    [74, 0, 0, 0, 0, 0, 77, 0, 76, 0, 0, 0, 74, 0, 0, 0],
    [71, 0, 0, 0, 0, 0, 0, 0, 68, 0, 0, 0, 71, 0, 74, 0],
  ],
});

const lastCard = suspense({
  bpm: [80, 124],
  chords: [C(40, 55, 59, 64), C(48, 55, 60, 64), C(45, 57, 60, 64), C(47, 54, 59, 63)], // Em C Am B
  motif: [
    [71, 0, 0, 0, 72, 0, 71, 0, 0, 0, 0, 0, 67, 0, 0, 0],
    [67, 0, 0, 0, 0, 0, 0, 0, 64, 0, 0, 0, 67, 0, 0, 0],
    [69, 0, 0, 0, 72, 0, 0, 0, 76, 0, 0, 0, 72, 0, 0, 0],
    [71, 0, 0, 0, 0, 0, 0, 0, 75, 0, 0, 0, 0, 0, 0, 0],
  ],
  bass: 'gallop',
  beat: 'half',
});

const straightFace = suspense({
  bpm: [88, 132],
  chords: [C(50, 57, 62, 65), C(46, 58, 62, 65), C(43, 55, 58, 62), C(45, 57, 61, 64)], // Dm Bb Gm A
  motif: [
    [74, 0, 0, 77, 0, 0, 74, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    [74, 0, 0, 77, 0, 0, 82, 0, 0, 0, 81, 0, 0, 0, 0, 0],
    [79, 0, 0, 0, 77, 0, 0, 0, 74, 0, 0, 0, 0, 0, 0, 0],
    [73, 0, 0, 0, 0, 0, 0, 0, 76, 0, 0, 0, 73, 0, 0, 0],
  ],
  bass: 'ostinato',
  motifAt: 0.5,
});

const theVault = suspense({
  bpm: [76, 120],
  chords: [C(48, 55, 60, 63), C(44, 56, 60, 63), C(41, 56, 60, 65), C(43, 55, 59, 62)], // Cm Ab Fm G
  motif: [
    [72, 0, 0, 0, 0, 0, 0, 0, 75, 0, 0, 0, 0, 0, 0, 0],
    [72, 0, 0, 0, 0, 0, 0, 0, 68, 0, 0, 0, 0, 0, 0, 0],
    [68, 0, 0, 0, 0, 0, 72, 0, 77, 0, 0, 0, 0, 0, 0, 0],
    [74, 0, 0, 0, 0, 0, 0, 0, 71, 0, 0, 0, 0, 0, 0, 0],
  ],
  bass: 'drone',
  pad: 'triangle',
  motifAt: 0.7,
});

const allOrNothing = suspense({
  bpm: [96, 140],
  chords: [C(42, 57, 61, 66), C(50, 57, 62, 66), C(40, 56, 59, 64), C(49, 56, 61, 65)], // F#m D E C#
  motif: [
    [73, 0, 0, 0, 73, 0, 0, 0, 74, 0, 73, 0, 0, 0, 69, 0],
    [69, 0, 0, 0, 0, 0, 0, 0, 66, 0, 0, 0, 69, 0, 0, 0],
    [71, 0, 0, 0, 71, 0, 0, 0, 73, 0, 71, 0, 0, 0, 68, 0],
    [68, 0, 0, 0, 0, 0, 0, 0, 73, 0, 0, 0, 77, 0, 0, 0],
  ],
  beat: 'four',
});

const nightShift = suspense({
  bpm: [72, 116],
  chords: [C(43, 55, 58, 62), C(51, 55, 58, 63), C(48, 55, 60, 63), C(50, 54, 57, 62)], // Gm Eb Cm D
  motif: [
    [70, 0, 0, 0, 0, 0, 0, 0, 74, 0, 0, 0, 0, 0, 70, 0],
    [70, 0, 0, 0, 0, 0, 67, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    [72, 0, 0, 0, 0, 0, 75, 0, 0, 0, 74, 0, 72, 0, 0, 0],
    [69, 0, 0, 0, 0, 0, 0, 0, 66, 0, 0, 0, 69, 0, 0, 0],
  ],
  bass: 'gallop',
  pad: 'triangle',
});

// quiz countdowns: one of these per question (playlist "countdown")
const clockTicking = suspense({
  bpm: [90, 140],
  chords: [C(45, 57, 60, 64), C(45, 57, 60, 64), C(50, 57, 62, 65), C(40, 56, 59, 64)], // Am Am Dm E
  motif: [
    [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    [76, 0, 0, 0, 0, 0, 0, 0, 75, 0, 0, 0, 76, 0, 0, 0],
    [77, 0, 0, 0, 0, 0, 0, 0, 74, 0, 0, 0, 0, 0, 0, 0],
    [76, 0, 0, 0, 0, 0, 0, 0, 80, 0, 0, 0, 0, 0, 0, 0],
  ],
  beat: 'four',
  motifAt: 0.7,
});

const finalQuestion = suspense({
  bpm: [86, 134],
  chords: [C(47, 59, 62, 66), C(43, 59, 62, 67), C(45, 57, 61, 64), C(42, 58, 61, 66)], // Bm G A F#
  motif: [
    [74, 0, 0, 0, 73, 0, 74, 0, 0, 0, 0, 0, 71, 0, 0, 0],
    [71, 0, 0, 0, 0, 0, 0, 0, 67, 0, 0, 0, 0, 0, 0, 0],
    [69, 0, 0, 0, 73, 0, 0, 0, 76, 0, 0, 0, 0, 0, 0, 0],
    [73, 0, 0, 0, 0, 0, 0, 0, 70, 0, 0, 0, 73, 0, 0, 0],
  ],
  bass: 'ostinato',
});

const knifeEdge = suspense({
  bpm: [92, 138],
  chords: [C(49, 56, 61, 64), C(45, 57, 61, 64), C(47, 59, 63, 66), C(44, 56, 60, 63)], // C#m A B G#
  motif: [
    [76, 0, 0, 0, 0, 0, 73, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    [76, 0, 0, 0, 0, 0, 73, 0, 0, 0, 69, 0, 0, 0, 0, 0],
    [75, 0, 0, 0, 0, 0, 71, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    [72, 0, 0, 0, 0, 0, 0, 0, 75, 0, 0, 0, 80, 0, 0, 0],
  ],
  bass: 'gallop',
  beat: 'half',
});

const spotlight = suspense({
  bpm: [84, 130],
  chords: [C(43, 55, 58, 62), C(51, 55, 58, 63), C(41, 57, 60, 65), C(50, 54, 57, 62)], // Gm Eb F D
  motif: [
    [74, 0, 0, 0, 0, 0, 0, 0, 79, 0, 0, 0, 0, 0, 0, 0],
    [75, 0, 0, 0, 0, 0, 0, 0, 70, 0, 0, 0, 0, 0, 0, 0],
    [72, 0, 0, 0, 0, 0, 0, 0, 77, 0, 0, 0, 0, 0, 0, 0],
    [74, 0, 0, 0, 0, 0, 0, 0, 78, 0, 0, 0, 81, 0, 0, 0],
  ],
  bass: 'drone',
  pad: 'triangle',
  motifAt: 0.55,
});

// ------------------------------------------------------------------ techno (rave)
// Club techno for the action games (and the lobby): a distorted four-on-the-floor kick, a rolling,
// off-beat, acid or reese bass (or an industrial rumble after every kick), a riff of stabs, an
// acid line, plucks, sirens or a hoover, and a lead in the drop. Every track runs 64 bars:
//   0–7 intro (kick, hats, bass) · 8–27 groove (clap, open hats, the riff's filter opens)
//   28–31 breakdown and build-up (pad, riser, snare roll, no kick) · 32–55 drop (lead, ride)
//   56–63 outro – then the playlist moves on.
// Intensity adds layers: 16th hats from 0.5, the lead in the whole drop from 0.6, and from 0.85
// the kick never stops (no breakdown) and the lead comes in at bar 16. The tempo climbs a little.

interface TechnoOptions {
  bpm: number;
  /** bass bars: 16 steps each, midi notes, 0 = rest (reese notes are held until the next one) */
  bass?: number[][];
  bassSound?: 'roll' | 'hard' | 'acid' | 'reese';
  /** a distorted low note (midi) after every kick: the industrial rumble */
  rumble?: number;
  /** riff bars (16 steps, 0 = rest); hoover and siren notes are held until the next one */
  riff: number[][];
  riffSound: 'stab' | 'acid' | 'hoover' | 'pluck' | 'siren';
  /** the chord a stab plays on each riff note (semitones), default a minor triad */
  stab?: number[];
  /** lead bars of the drop (notes are held until the next one) */
  lead?: number[][];
  leadSound?: 'saw' | 'square' | 'hoover';
  /** the chord of the breakdown pad */
  pad: number[];
  /** transposition per bar in semitones, cycling: moves bass, riff, lead and pad together */
  prog?: number[];
  /** steps of a metallic hit (from bar 16 on) */
  perc?: number[];
}

const TECHNO_BARS = 64;

/** The rave hoover: three detuned saws swooping up into the note. */
function hoover(a: Chip, freq: number, t: number, dur: number, open: number, bus: AudioNode) {
  a.synth({
    freq,
    from: freq * 0.75,
    glide: 0.12,
    t,
    dur,
    detune: 28,
    voices: 3,
    cutoff: 900 + 3600 * open,
    q: 2,
    vol: 0.1,
    attack: 0.015,
    bus,
  });
}

function techno({
  bpm,
  bass,
  bassSound = 'roll',
  rumble,
  riff,
  riffSound,
  stab = [0, 3, 7],
  lead,
  leadSound = 'saw',
  pad,
  prog = [0],
  perc = [],
}: TechnoOptions): Song {
  return {
    bars: TECHNO_BARS,
    bpm: (i) => bpm + 10 * i * i,
    step(a, s, t, i, d) {
      const bus = a.musicBus;
      const bar = Math.floor(s / 16) % TECHNO_BARS;
      const st = s % 16;
      const tr = prog[bar % prog.length];
      const hot = i >= 0.85;
      const brk = bar >= 28 && bar < 32;
      // the kick and the bass pause in the breakdown – not at the top, then the kick goes on
      const quiet = brk && !hot;
      // the last beat before the drop: silence
      const gap = quiet && bar === 31 && st >= 12;
      const drop = bar >= 32 && bar < 56;
      const hats16 = drop || i >= 0.5;
      // how far the riff's filter is open: it opens over the groove and again in the build-up
      const open =
        bar < 16
          ? 0.25 + (0.75 * Math.max(0, bar - 8 + st / 16)) / 8
          : brk
            ? 0.1 + (0.9 * ((bar - 28) * 16 + st)) / 64
            : bar >= 60
              ? 0.6
              : 1;
      // acid: a slow sweep over 16 bars, accents on the off-beats
      const wob = 0.5 - 0.5 * Math.cos(((s % 256) / 256) * Math.PI * 2);
      const accent = st % 4 === 2 || st % 8 === 7 ? 1 : 0.7;

      // kick, and the rumble after it
      if (!quiet && st % 4 === 0) a.punch(t, 0.5);
      if (rumble && !quiet && st % 4)
        a.synth({
          freq: midi(rumble + tr),
          t,
          dur: d * 0.95,
          wave: 'triangle',
          cutoff: 320,
          vol: [0, 0.18, 0.13, 0.09][st % 4],
          bus: a.driveBus,
        });

      // bass
      const bb = bass?.[bar % bass.length];
      const bn = bb && !quiet ? bb[st] : 0;
      if (bb && bn) {
        const freq = midi(bn + tr);
        if (bassSound === 'roll')
          a.synth({ freq, t, dur: d * 0.85, cutoff: 1100, cutoffEnd: 180, q: 4, vol: 0.24, bus });
        else if (bassSound === 'hard')
          a.synth({
            freq,
            from: freq * 2,
            glide: 0.03,
            t,
            dur: d * 1.8,
            detune: 12,
            cutoff: 2600,
            cutoffEnd: 260,
            q: 6,
            vol: 0.23,
            bus,
          });
        else if (bassSound === 'acid')
          a.synth({
            freq,
            t,
            dur: d * 0.9,
            cutoff: 250 + 2600 * accent * Math.max(wob, drop ? 0.7 : 0.2),
            cutoffEnd: 200,
            q: 14,
            vol: 0.15,
            bus,
          });
        else
          a.synth({
            freq,
            t,
            dur: d * holdSteps(bb, st) * 0.95,
            detune: 22,
            cutoff: 700,
            q: 2,
            vol: 0.23,
            bus,
          });
      }

      // riff
      const rb = riff[bar % riff.length];
      const rn = bar >= 8 && !gap ? rb[st] : 0;
      if (rn) {
        const freq = midi(rn + tr);
        const hold = d * holdSteps(rb, st) * 0.95;
        if (riffSound === 'stab')
          for (const c of stab)
            a.synth({
              freq: midi(rn + tr + c),
              t,
              dur: d * 1.5,
              detune: 9,
              cutoff: 500 + 4500 * open,
              cutoffEnd: 350 + 1500 * open,
              q: 5,
              vol: 0.075,
              bus,
            });
        else if (riffSound === 'acid')
          a.synth({
            freq,
            t,
            dur: d * 0.9,
            cutoff: 300 + 3200 * open * accent * Math.max(wob, 0.4),
            cutoffEnd: 220,
            q: 15,
            vol: 0.13,
            bus,
          });
        else if (riffSound === 'hoover') hoover(a, freq, t, hold, open, bus);
        else if (riffSound === 'pluck')
          a.synth({
            freq,
            t,
            dur: d * 1.3,
            wave: a.pulse25,
            cutoff: 600 + 5000 * open,
            cutoffEnd: 500,
            q: 7,
            vol: 0.1,
            bus,
          });
        // siren: swoops up an octave into the note
        else
          a.synth({
            freq,
            from: freq / 2,
            glide: d * 2,
            t,
            dur: hold,
            wave: 'square',
            detune: 8,
            cutoff: 1200 + 3000 * open,
            q: 3,
            vol: 0.07,
            bus,
          });
      }

      // lead: in the second half of the drop – earlier when it gets hot
      const lb = lead?.[bar % lead.length];
      const leadOn =
        !gap && bar < 56 && (bar >= 40 || (i >= 0.6 && bar >= 32) || (hot && bar >= 16));
      const ln = lb && leadOn ? lb[st] : 0;
      if (lb && ln) {
        const freq = midi(ln + tr);
        const dur = d * holdSteps(lb, st) * 0.92;
        if (leadSound === 'saw')
          a.synth({
            freq,
            t,
            dur,
            detune: 16,
            cutoff: 5000,
            cutoffEnd: 2200,
            q: 1,
            vol: 0.08,
            attack: 0.01,
            bus,
          });
        else if (leadSound === 'square')
          a.tone({ freq, t, dur, wave: a.pulse25, vol: 0.075, bus, vibrato: true });
        else hoover(a, freq, t, dur, 1, bus);
      }

      // drums: off-beat open hats from bar 4, closed hats in between (16ths in the drop)
      const openHat = bar >= 4 && !quiet && st % 4 === 2;
      if (openHat) a.noise({ t, dur: 0.3, vol: 0.1, hp: 6000, bus });
      if (!quiet && !openHat && (hats16 || (bar < 4 ? st % 4 === 2 : st % 2 === 1)))
        a.noise({ t, dur: 0.06, vol: st % 2 ? 0.05 : 0.065, hp: 7000, bus });
      if (bar >= 4 && !quiet && (st === 4 || st === 12)) {
        // clap: a few hands at once, then the room
        for (const x of [0, 0.011, 0.022])
          a.noise({ t: t + x, dur: 0.012, vol: 0.15, hp: 1100, bus });
        a.noise({ t: t + 0.03, dur: 0.16, vol: 0.17, hp: 1300, bus });
      }
      if ((drop || hot) && st % 4 === 0) a.noise({ t, dur: 0.3, vol: 0.04, hp: 5000, bus });
      if (bar >= 16 && !quiet && perc.includes(st)) {
        a.tone({ freq: 1220, t, dur: 0.05, wave: a.pulse12, vol: 0.06, bus });
        a.tone({ freq: 1790, t, dur: 0.04, wave: a.pulse12, vol: 0.04, bus });
      }
      if (st === 0 && bar % 16 === 0) a.noise({ t, dur: 1.6, vol: 0.09, hp: 3500, bus });

      // breakdown: a pad swells, a riser climbs, the snare rolls into the drop
      if (brk && st === 0 && bar % 2 === 0)
        for (const n of pad)
          a.synth({
            freq: midi(n + tr),
            t,
            dur: d * 32,
            attack: d * 6,
            detune: 14,
            cutoff: 600 + 900 * (bar - 28),
            cutoffEnd: 1500 + 1500 * (bar - 28),
            q: 2,
            vol: 0.07,
            bus,
          });
      if (brk && st % 4 === 0 && !gap) {
        const p0 = ((bar - 28) * 16 + st) / 64;
        const p1 = p0 + 4 / 64;
        a.riser({
          t,
          dur: d * 4,
          from: 250 * 40 ** p0,
          to: 250 * 40 ** p1,
          vol: 0.01 + 0.14 * p0 * p0,
          volEnd: 0.01 + 0.14 * p1 * p1,
          bus,
        });
      }
      if (bar >= 30 && bar < 32 && !gap && (bar === 31 || st % 2 === 0)) {
        const p = ((bar - 30) * 16 + st) / 32;
        a.noise({ t, dur: 0.07, vol: 0.05 + 0.15 * p, hp: 1400, bus });
      }
    },
  };
}

// A minor, rolling bass, dark stabs moving A – C – G
const bassBunker = techno({
  bpm: 132,
  bass: [[0, 33, 33, 33, 0, 33, 33, 33, 0, 33, 33, 33, 0, 33, 45, 33]],
  riff: [
    [57, 0, 0, 57, 0, 0, 57, 0, 0, 0, 57, 0, 0, 57, 0, 0],
    [57, 0, 0, 57, 0, 0, 57, 0, 0, 0, 60, 0, 0, 0, 59, 0],
  ],
  riffSound: 'stab',
  lead: [
    [69, 0, 0, 0, 0, 0, 72, 0, 71, 0, 0, 0, 67, 0, 0, 0],
    [69, 0, 0, 0, 0, 0, 0, 0, 64, 0, 0, 0, 0, 0, 0, 0],
    [69, 0, 0, 0, 0, 0, 72, 0, 74, 0, 0, 0, 76, 0, 0, 0],
    [74, 0, 0, 0, 72, 0, 0, 0, 71, 0, 0, 0, 67, 0, 0, 0],
  ],
  pad: [57, 60, 64],
  prog: [0, 0, 0, 0, 3, 3, -2, -2],
  perc: [3, 11],
});

// E minor acid: the 303 line is the bass, a sweep over 16 bars
const acidRain = techno({
  bpm: 136,
  bass: [
    [40, 40, 52, 40, 0, 40, 50, 40, 40, 0, 52, 43, 40, 47, 40, 52],
    [40, 40, 52, 40, 0, 40, 55, 40, 40, 0, 52, 43, 45, 43, 40, 38],
  ],
  bassSound: 'acid',
  riff: [
    [0, 0, 64, 0, 0, 0, 0, 0, 0, 0, 64, 0, 0, 0, 0, 0],
    [0, 0, 64, 0, 0, 0, 0, 0, 0, 0, 62, 0, 0, 0, 0, 0],
  ],
  riffSound: 'stab',
  stab: [0, 7, 12],
  lead: [
    [76, 0, 0, 0, 79, 0, 0, 0, 78, 0, 76, 0, 74, 0, 71, 0],
    [76, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    [72, 0, 0, 0, 74, 0, 0, 0, 76, 0, 0, 0, 79, 0, 0, 0],
    [78, 0, 0, 0, 0, 0, 74, 0, 71, 0, 0, 0, 0, 0, 0, 0],
  ],
  leadSound: 'square',
  pad: [52, 55, 59],
  perc: [6, 14],
});

// F# minor hard bass: bouncing off-beat bass, a pluck melody, hoovers in the drop
const plattenbau = techno({
  bpm: 146,
  bass: [
    [0, 0, 42, 0, 0, 0, 42, 0, 0, 0, 42, 0, 0, 0, 42, 0],
    [0, 0, 42, 0, 0, 0, 42, 0, 0, 0, 42, 0, 0, 0, 45, 0],
    [0, 0, 38, 0, 0, 0, 38, 0, 0, 0, 38, 0, 0, 0, 38, 0],
    [0, 0, 40, 0, 0, 0, 40, 0, 0, 0, 40, 0, 0, 0, 44, 0],
  ],
  bassSound: 'hard',
  riff: [
    [66, 0, 0, 69, 0, 0, 73, 0, 0, 69, 0, 0, 66, 0, 69, 0],
    [66, 0, 0, 69, 0, 0, 73, 0, 0, 76, 0, 0, 73, 0, 69, 0],
    [62, 0, 0, 66, 0, 0, 69, 0, 0, 66, 0, 0, 62, 0, 66, 0],
    [64, 0, 0, 68, 0, 0, 71, 0, 0, 68, 0, 0, 64, 0, 68, 0],
  ],
  riffSound: 'pluck',
  lead: [
    [78, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 76, 0, 0, 0],
    [73, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    [74, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 73, 0, 0, 0],
    [71, 0, 0, 0, 0, 0, 0, 0, 68, 0, 0, 0, 0, 0, 0, 0],
  ],
  leadSound: 'hoover',
  pad: [54, 57, 61],
  perc: [7, 15],
});

// D minor industrial: rumble after every kick, tritone stabs
const leadRain = techno({
  bpm: 138,
  rumble: 38,
  riff: [
    [62, 0, 0, 0, 0, 0, 62, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 62, 0, 0, 62, 0, 0, 0, 0],
  ],
  riffSound: 'stab',
  stab: [0, 6, 12],
  lead: [
    [74, 0, 0, 74, 0, 0, 72, 0, 0, 0, 69, 0, 0, 0, 0, 0],
    [74, 0, 0, 74, 0, 0, 77, 0, 0, 0, 76, 0, 0, 0, 0, 0],
    [74, 0, 0, 74, 0, 0, 72, 0, 0, 0, 69, 0, 0, 0, 67, 0],
    [69, 0, 0, 0, 0, 0, 0, 0, 73, 0, 0, 0, 0, 0, 0, 0],
  ],
  pad: [50, 53, 57],
  perc: [3, 11],
});

// G minor: a 16th pluck arpeggio through G – Eb – C – D
const strobe = techno({
  bpm: 130,
  bass: [[0, 0, 43, 43, 0, 0, 43, 43, 0, 0, 43, 43, 0, 0, 43, 46]],
  riff: [[67, 70, 74, 70, 67, 70, 74, 79, 67, 70, 74, 70, 67, 70, 74, 77]],
  riffSound: 'pluck',
  lead: [
    [79, 0, 0, 0, 0, 0, 77, 0, 0, 0, 74, 0, 0, 0, 0, 0],
    [72, 0, 0, 0, 0, 0, 74, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  ],
  leadSound: 'square',
  pad: [55, 58, 62],
  prog: [0, 0, -4, -4, -7, -7, -5, -5],
});

// C minor alarm: sirens and a bouncing off-beat bass, C – Ab – Bb
const codeRed = techno({
  bpm: 140,
  bass: [[0, 0, 36, 0, 0, 0, 36, 0, 0, 0, 36, 0, 0, 0, 36, 39]],
  bassSound: 'hard',
  riff: [
    [72, 0, 0, 0, 0, 0, 0, 0, 72, 0, 0, 0, 0, 0, 0, 0],
    [75, 0, 0, 0, 0, 0, 0, 0, 74, 0, 0, 0, 0, 0, 0, 0],
  ],
  riffSound: 'siren',
  lead: [
    [72, 0, 0, 72, 0, 0, 70, 0, 0, 0, 67, 0, 0, 0, 0, 0],
    [68, 0, 0, 0, 0, 0, 67, 0, 0, 0, 63, 0, 0, 0, 0, 0],
    [72, 0, 0, 72, 0, 0, 75, 0, 0, 0, 74, 0, 0, 0, 72, 0],
    [71, 0, 0, 0, 0, 0, 0, 0, 67, 0, 0, 0, 0, 0, 0, 0],
  ],
  pad: [60, 63, 67],
  prog: [0, 0, 0, 0, -4, -4, -2, -2],
  perc: [3, 11],
});

// B minor, hypnotic: rumble, dub chords on the off-beats, a slow hoover
const fogMachine = techno({
  bpm: 128,
  rumble: 35,
  riff: [
    [0, 0, 0, 59, 0, 0, 0, 0, 0, 0, 59, 0, 0, 0, 0, 0],
    [0, 0, 0, 59, 0, 0, 0, 0, 0, 0, 59, 0, 0, 0, 59, 0],
  ],
  riffSound: 'stab',
  stab: [0, 3, 7, 10],
  lead: [
    [71, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    [74, 0, 0, 0, 0, 0, 0, 0, 73, 0, 0, 0, 0, 0, 0, 0],
    [71, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    [69, 0, 0, 0, 0, 0, 0, 0, 66, 0, 0, 0, 0, 0, 0, 0],
  ],
  leadSound: 'hoover',
  pad: [59, 62, 66, 69],
  prog: [0, 0, 0, 0, -2, -2, -2, -2],
  perc: [6, 14],
});

// C# minor rave: reese bass, a hoover riff, a saw lead
const blackout = techno({
  bpm: 142,
  bass: [
    [37, 0, 0, 0, 0, 0, 0, 0, 37, 0, 0, 0, 0, 0, 40, 0],
    [36, 0, 0, 0, 0, 0, 0, 0, 36, 0, 0, 0, 0, 0, 32, 0],
  ],
  bassSound: 'reese',
  riff: [
    [61, 0, 0, 0, 0, 0, 0, 64, 0, 0, 0, 0, 63, 0, 0, 0],
    [61, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 56, 0, 59, 0],
  ],
  riffSound: 'hoover',
  lead: [
    [73, 0, 73, 0, 76, 0, 73, 0, 80, 0, 78, 0, 76, 0, 75, 0],
    [73, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    [73, 0, 73, 0, 76, 0, 73, 0, 80, 0, 81, 0, 80, 0, 78, 0],
    [76, 0, 0, 0, 75, 0, 0, 0, 71, 0, 0, 0, 0, 0, 0, 0],
  ],
  pad: [61, 64, 68],
  perc: [3, 11],
});

// F minor: a rolling bass under an acid riff
const afterHours = techno({
  bpm: 134,
  bass: [[0, 41, 41, 41, 0, 41, 41, 41, 0, 41, 41, 41, 0, 41, 44, 41]],
  riff: [
    [53, 53, 65, 53, 0, 53, 63, 0, 53, 0, 60, 53, 0, 65, 53, 56],
    [53, 53, 65, 53, 0, 53, 63, 0, 51, 0, 58, 51, 0, 63, 51, 55],
  ],
  riffSound: 'acid',
  lead: [
    [77, 0, 0, 0, 0, 0, 80, 0, 0, 0, 79, 0, 0, 0, 75, 0],
    [77, 0, 0, 0, 0, 0, 0, 0, 72, 0, 0, 0, 0, 0, 0, 0],
  ],
  leadSound: 'square',
  pad: [53, 56, 60],
  perc: [7, 15],
});

// Bb minor hard techno: fast, rumble, power stabs, hoovers
const crosshair = techno({
  bpm: 148,
  rumble: 34,
  riff: [
    [58, 0, 0, 58, 0, 0, 58, 0, 0, 58, 0, 0, 58, 0, 61, 0],
    [58, 0, 0, 58, 0, 0, 58, 0, 0, 58, 0, 0, 56, 0, 53, 0],
  ],
  riffSound: 'stab',
  stab: [0, 7, 12],
  lead: [
    [70, 0, 0, 0, 0, 0, 0, 0, 73, 0, 0, 0, 0, 0, 0, 0],
    [72, 0, 0, 0, 0, 0, 0, 0, 68, 0, 0, 0, 0, 0, 0, 0],
  ],
  leadSound: 'hoover',
  pad: [58, 61, 65],
  perc: [3, 7, 11, 15],
});

// ------------------------------------------------- Nordic ambience (Besiedeln)
// Slow and cold: a drone under it all, pads that swell into each other, a flute, a fiddle or a
// horn far away, wind, now and then a frame drum – all of it in a long hall (Chip.hall). Each track
// is written out (intro, sections, outro) instead of looping a pattern, and fades in and out by
// itself. The intensity changes nothing: this is the background of a long, calm game.

/** One note of an instrument: n = MIDI note, t = start, dur = length in seconds, v = level. */
type Voice = (a: Chip, n: number, t: number, dur: number, v: number) => void;

const NORDIC_VOICES = {
  /** a wooden flute: a triangle with vibrato and a breath at the start */
  flute(a, n, t, dur, v) {
    a.tone({
      freq: midi(n),
      t,
      dur: dur + 0.2,
      attack: 0.08,
      wave: 'triangle',
      vol: 0.16 * v,
      bus: a.hall,
      vibrato: dur > 0.6,
    });
    a.noise({ t, dur: 0.16, vol: 0.025 * v, hp: 1800, bus: a.hall });
  },
  /** a bowed folk fiddle: two saws a little apart, a resonant body, vibrato */
  fiddle(a, n, t, dur, v) {
    a.synth({
      freq: midi(n),
      t,
      dur: dur + 0.15,
      attack: 0.14,
      hold: 0.75,
      detune: 6,
      cutoff: 1400,
      cutoffEnd: 2000,
      q: 2.5,
      vibrato: 14,
      vol: 0.105 * v,
      bus: a.hall,
    });
  },
  /** a horn far away: scoops into the note and opens up as it is blown */
  horn(a, n, t, dur, v) {
    const freq = midi(n);
    a.synth({
      freq,
      from: freq * 0.97,
      glide: 0.18,
      t,
      dur: dur + 0.3,
      attack: 0.3,
      hold: 0.65,
      detune: 5,
      cutoff: 500,
      cutoffEnd: 1700,
      q: 1.2,
      vol: 0.17 * v,
      bus: a.hall,
    });
  },
  /** low voices chanting "oh": saws through a vowel-like resonance, a slow vibrato, a soft body */
  chant(a, n, t, dur, v) {
    const freq = midi(n);
    a.synth({
      freq,
      t,
      dur: dur + 0.3,
      attack: 0.2,
      hold: 0.7,
      detune: 9,
      voices: 3,
      cutoff: 620,
      cutoffEnd: 780,
      q: 3.5,
      vibrato: 10,
      vol: 0.11 * v,
      bus: a.hall,
    });
    a.synth({
      freq,
      t,
      dur: dur + 0.3,
      attack: 0.2,
      hold: 0.7,
      wave: 'triangle',
      detune: 6,
      cutoff: 1400,
      vol: 0.07 * v,
      bus: a.hall,
    });
  },
  /** a plucked lyre: bright at first, quickly darker */
  pluck(a, n, t, _dur, v) {
    a.synth({
      freq: midi(n),
      t,
      dur: 1.8,
      attack: 0.002,
      hold: 0,
      cutoff: 2600,
      cutoffEnd: 280,
      q: 1.5,
      vol: 0.085 * v,
      bus: a.hall,
    });
  },
  /** a short low string: the rowing figure */
  cello(a, n, t, dur, v) {
    a.synth({
      freq: midi(n),
      t,
      dur: Math.max(dur, 0.3) + 0.1,
      attack: 0.025,
      hold: 0.3,
      detune: 6,
      cutoff: 950,
      cutoffEnd: 300,
      q: 2,
      vol: 0.085 * v,
      bus: a.hall,
    });
  },
  /** a bell: a sine and two inharmonic partials that die away sooner */
  bell(a, n, t, _dur, v) {
    for (const [mul, lvl, len] of [
      [1, 1, 3.5],
      [2.76, 0.3, 1.6],
      [5.4, 0.1, 0.7],
    ])
      a.synth({
        freq: midi(n) * mul,
        t,
        dur: len,
        attack: 0.003,
        hold: 0,
        wave: 'sine',
        cutoff: 12000,
        vol: 0.07 * lvl * v,
        bus: a.hall,
      });
  },
  /** a frame drum: a sine that drops (dry, so it stays round), the skin in the hall */
  drum(a, _n, t, _dur, v) {
    a.synth({
      freq: 50,
      from: 120,
      glide: 0.08,
      t,
      dur: 1,
      attack: 0.003,
      hold: 0,
      wave: 'sine',
      cutoff: 2000,
      vol: 0.4 * v,
      bus: a.musicBus,
    });
    a.noise({ t, dur: 0.12, vol: 0.12 * v, lp: 1000, bus: a.hall });
  },
} satisfies Record<string, Voice>;
type NordicVoice = keyof typeof NORDIC_VOICES;

/** A held chord tone: the drone (dark saws), strings (soft saws) or a choir ("ah" on triangles). */
function nordicPad(
  a: Chip,
  kind: 'drone' | 'strings' | 'choir',
  n: number,
  t: number,
  dur: number,
  attack: number,
  hold: number,
  v: number,
) {
  const freq = midi(n);
  const bus = a.hall;
  // the drone has the bass: low chord tones stay soft, or it all turns to mud
  if (kind !== 'drone' && n < 48) v *= 0.6;
  if (kind === 'drone')
    a.synth({ freq, t, dur, attack, hold, detune: 5, voices: 3, cutoff: 330, vol: 0.09 * v, bus });
  else if (kind === 'strings')
    a.synth({
      freq,
      t,
      dur,
      attack,
      hold,
      detune: 12,
      voices: 3,
      cutoff: 800,
      cutoffEnd: 1400,
      q: 0.7,
      vol: 0.04 * v,
      bus,
    });
  else {
    a.synth({
      freq,
      t,
      dur,
      attack,
      hold,
      wave: 'triangle',
      detune: 10,
      voices: 3,
      cutoff: 2400,
      vol: 0.062 * v,
      bus,
    });
    a.synth({ freq, t, dur, attack, hold, detune: 7, cutoff: 850, q: 5, vol: 0.018 * v, bus });
  }
}

const PITCH: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** 'F#4' → 66, 'Bb2' → 46 (C4 = 60) */
function note(name: string): number {
  const m = /^([A-G])([#b]?)(\d)$/.exec(name);
  if (!m) throw new Error(`not a note: ${name}`);
  return 12 * (Number(m[3]) + 1) + PITCH[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}

/** 'D3 A3 D4 F4' → MIDI notes */
const chord = (s: string) => s.trim().split(/\s+/).map(note);

/**
 * A melody as text, one token per few steps: a note ('D5', 'F#4', 'Bb3'), '-' holds the note
 * before, '.' rests; '|' is a bar line for the eye. Notes come back as [token, note, tokens long].
 */
function phrase(text: string) {
  const notes: [number, number, number][] = [];
  const tokens = text.split(/\s+/).filter((x) => x && x !== '|');
  let open: [number, number, number] | null = null;
  tokens.forEach((tok, i) => {
    if (tok === '.') open = null;
    else if (tok === '-') {
      if (!open) throw new Error(`nothing to hold at token ${i}`);
      open[2]++;
    } else notes.push((open = [i, note(tok), 1]));
  });
  return { notes, tokens: tokens.length };
}

/** A small seeded random generator: the "random" wind, bells and embers are the same every time. */
function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/** Plays at one step of a track: t = start, d = length of a 16th. */
type Cue = (a: Chip, t: number, d: number) => void;

/** Writes a Nordic track bar by bar (bars count from 0). */
interface Arranger {
  /** a held drone from `bar` for `bars` bars, swelling in over `fade` bars, out over the last 2 */
  drone(bar: number, bars: number, notes: number[], v?: number, fade?: number): void;
  /** chords one after another, `each` bars long, each swelling into the next */
  pads(bar: number, chords: number[][], each: number, kind: 'strings' | 'choir', v?: number): void;
  /** a melody (see phrase): `unit` steps per token (default 2, an 8th), `shift` semitones */
  play(
    bar: number,
    voice: NordicVoice,
    text: string,
    o?: { v?: number; unit?: number; shift?: number },
  ): void;
  /** chord tones by pattern (index into the chord per token, -1 = rest), a chord per `each` bars */
  arp(
    bar: number,
    chords: number[][],
    each: number,
    pattern: number[],
    o?: { voice?: NordicVoice; v?: number; shift?: number },
  ): void;
  /** frame drum hits in every bar: [step, level] */
  drums(bar: number, bars: number, hits: [number, number][]): void;
  /** wind in overlapping gusts, a band of noise between `lo` and `hi` Hz */
  wind(bar: number, bars: number, v?: number, lo?: number, hi?: number): void;
  /** bells now and then on the 8ths (chance per 8th), from `notes` */
  bells(bar: number, bars: number, notes: number[], chance: number, v?: number): void;
  /** a fire crackling */
  embers(bar: number, bars: number): void;
  /** anything at one step (counted from the start of the track) */
  at(step: number, cue: Cue): void;
}

/** The first note of a slow track: how fast it is there (seconds), and how loud (of the drone). */
const OPENING = 0.15;
const OPENING_LEVEL = 2;

function nordic(
  { bpm, bars, meter = 16, seed }: { bpm: number; bars: number; meter?: number; seed: number },
  write: (b: Arranger) => void,
): Song {
  const S = meter;
  const total = bars * S;
  const cues: Cue[][] = Array.from({ length: total }, () => []);
  const rnd = seeded(seed);
  const at = (step: number, cue: Cue) => {
    const s = Math.round(step);
    if (!(s >= 0 && s < total)) throw new Error(`nordic: step ${s} is outside the track`);
    cues[s].push(cue);
  };
  const voice = (name: NordicVoice) => NORDIC_VOICES[name] as Voice;
  write({
    at,
    drone(bar, len, notes, v = 1, fade = 3) {
      at(bar * S, (a, t, d) => {
        for (const n of notes)
          nordicPad(a, 'drone', n, t, len * S * d, fade * S * d, 1 - 2 / len, v);
        // the track opens with it: heard at once, making room while the long ones swell in
        const top = notes.at(-1)!;
        if (bar === 0) nordicPad(a, 'drone', top, t, fade * S * d, OPENING, 0.1, OPENING_LEVEL * v);
      });
    },
    pads(bar, chords, each, kind, v = 1) {
      chords.forEach((c, k) =>
        at((bar + k * each) * S, (a, t, d) => {
          const attack = Math.min(each * 0.45 * S * d, 3);
          for (const n of c)
            nordicPad(a, kind, n, t, (each + 1) * S * d, attack, each / (each + 1), v);
        }),
      );
    },
    play(bar, name, text, { v = 1, unit = 2, shift = 0 } = {}) {
      const { notes, tokens } = phrase(text);
      if ((tokens * unit) % S) throw new Error(`nordic: a melody of ${tokens} tokens ends mid-bar`);
      const fn = voice(name);
      for (const [tok, n, len] of notes)
        at(bar * S + tok * unit, (a, t, d) => fn(a, n + shift, t, len * unit * d, v));
    },
    arp(bar, chords, each, pattern, { voice: name = 'pluck', v = 1, shift = 12 } = {}) {
      const unit = S / pattern.length;
      const fn = voice(name);
      chords.forEach((c, k) => {
        for (let r = 0; r < each; r++)
          pattern.forEach((idx, j) => {
            if (idx < 0) return;
            const n = c[idx % c.length] + shift;
            at((bar + k * each + r) * S + j * unit, (a, t, d) => fn(a, n, t, unit * d, v));
          });
      });
    },
    drums(bar, len, hits) {
      for (let r = 0; r < len; r++)
        for (const [st, lvl] of hits)
          at((bar + r) * S + st, (a, t) => NORDIC_VOICES.drum(a, 0, t, 0, lvl));
    },
    wind(bar, len, v = 1, lo = 300, hi = 900) {
      const end = bar + len;
      for (let x = bar; x < end - 1;) {
        const g = Math.min(1.5 + 1.5 * rnd(), end - x);
        const from = lo * (0.8 + 0.4 * rnd());
        const to = hi * (0.8 + 0.5 * rnd());
        const peak = 0.045 * v * (0.6 + 0.4 * rnd());
        // a swell up and back down
        at(x * S, (a, t, d) => {
          const half = (g * S * d) / 2;
          a.riser({ t, dur: half, from, to, vol: 0, volEnd: peak, bus: a.musicBus });
          a.riser({
            t: t + half,
            dur: half,
            from: to,
            to: from,
            vol: peak,
            volEnd: 0,
            bus: a.musicBus,
          });
        });
        x += g * (0.5 + 0.3 * rnd());
      }
    },
    bells(bar, len, notes, chance, v = 1) {
      for (let s = bar * S; s < (bar + len) * S; s += 2)
        if (rnd() < chance) {
          const n = notes[Math.floor(rnd() * notes.length)];
          const lvl = v * (0.5 + 0.5 * rnd());
          at(s, (a, t) => NORDIC_VOICES.bell(a, n, t, 0, lvl));
        }
    },
    embers(bar, len) {
      for (let s = bar * S; s < (bar + len) * S; s++)
        if (rnd() < 0.2) {
          const off = rnd();
          const vol = 0.008 + 0.03 * rnd() ** 2;
          const hp = 2500 + 4000 * rnd();
          at(s, (a, t, d) =>
            a.noise({ t: t + off * d, dur: 0.006 + 0.02 * off, vol, hp, bus: a.musicBus }),
          );
        }
    },
  });
  return {
    bars: total / 16,
    drones: true,
    bpm: () => bpm,
    step(a, s, t, _i, d) {
      for (const cue of cues[s % total]) cue(a, t, d);
    },
  };
}

// D minor, Dorian in the middle: a flute over a drone and strings, a lyre joins, the fiddle takes
// the tune over
const FJORD_A = [
  chord('D3 A3 D4 F4'),
  chord('C3 G3 D4 E4'),
  chord('Bb2 F3 A3 D4'),
  chord('C3 G3 C4 E4'),
];
const FJORD_B = [
  chord('D3 A3 D4 F4'),
  chord('D3 G3 B3 D4'),
  chord('D3 A3 D4 F4'),
  chord('C3 A3 C4 E4'),
];
const FJORD_TUNE = `
  A4 - - - D5 - E5 - | F5 - - - - - E5 - | D5 - - - C5 - D5 - | E5 - - - - - - - |
  F5 - - - E5 - D5 - | D5 - - - A4 - - - | C5 - - - E5 - - - | D5 - - - - - - . `;
const UP_DOWN = [0, 1, 2, 3, 2, 1, -1, -1];
const fjordMist = nordic({ bpm: 62, bars: 44, seed: 1 }, (b) => {
  b.wind(0, 44);
  b.drone(0, 44, chord('D2 A2'), 1, 4);
  for (const bar of [4, 12, 28]) b.pads(bar, FJORD_A, 2, 'strings');
  b.pads(20, FJORD_B, 2, 'strings');
  b.pads(36, [chord('D3 A3 D4 F4')], 4, 'strings');
  b.pads(40, [chord('D3 A3 D4 E4')], 3, 'strings', 0.8);
  b.play(12, 'flute', FJORD_TUNE);
  b.play(
    20,
    'flute',
    `A5 - - - - - G5 - | F5 - - - E5 - D5 - | D5 - - - B4 - - - | G4 - - - - - A4 - |
     D5 - - - F5 - - - | A5 - - - G5 - F5 - | E5 - - - C5 - D5 - | E5 - - - - - - . `,
  );
  b.arp(20, FJORD_B, 2, UP_DOWN, { v: 0.8 });
  b.arp(28, FJORD_A, 2, UP_DOWN, { v: 0.8 });
  b.play(28, 'fiddle', FJORD_TUNE, { shift: -12 });
  b.play(
    36,
    'flute',
    `A4 - - - D5 - E5 - | F5 - - - - - - - | E5 - - - - - - - | D5 - - - - - - . `,
    { v: 0.7 },
  );
});

// A minor: horn calls from far away, a choir, war drums coming closer, a fiddle in between
const HORN_A = [
  chord('A2 E3 A3 C4'),
  chord('F2 C3 A3 C4'),
  chord('C3 G3 C4 E4'),
  chord('G2 D3 B3 D4'),
];
const HORN_B = [
  chord('D3 A3 D4 F4'),
  chord('A2 E3 A3 C4'),
  chord('F2 C3 A3 C4'),
  chord('E3 B3 E4 G4'),
];
const HORN_CALL = `A2 - - - - - E3 - | E3 - - - - - - - | G3 - - - F3 - E3 - | E3 - - - - - - . `;
const hornCall = nordic({ bpm: 58, bars: 40, seed: 2 }, (b) => {
  b.wind(0, 40, 1.2);
  b.drone(0, 40, chord('E2 A2'), 1, 4);
  b.play(2, 'horn', HORN_CALL);
  b.pads(6, HORN_A, 2, 'choir', 0.8);
  b.drums(10, 4, [[0, 0.5]]);
  b.pads(14, HORN_A, 2, 'choir');
  b.drums(14, 8, [
    [0, 0.8],
    [8, 0.5],
  ]);
  b.play(
    14,
    'fiddle',
    `A4 - - - C5 - E5 - | E5 - - - D5 C5 D5 - | C5 - - - A4 - - - | F4 - - - G4 - A4 - |
     G4 - - - C5 - E5 - | G5 - - - - - E5 - | D5 - - - B4 - G4 - | A4 - - - - - - . `,
  );
  b.pads(22, HORN_B, 2, 'choir');
  b.drums(22, 8, [
    [0, 0.9],
    [6, 0.35],
    [8, 0.6],
    [14, 0.3],
  ]);
  b.play(
    22,
    'horn',
    `D3 - - - - - A3 - | A3 - - - - - - - | C4 - - - B3 - A3 - | A3 - - - - - - . |
     F3 - - - - - C4 - | C4 - - - - - - - | B3 - - - G3 - E3 - | E3 - - - - - - . `,
  );
  b.pads(30, HORN_A.slice(0, 3), 2, 'choir');
  b.drums(30, 4, [[0, 0.6]]);
  b.play(30, 'horn', HORN_CALL, { v: 0.8 });
  b.pads(36, [chord('A2 E3 A3 C4')], 3, 'choir', 0.8);
});

// E Dorian in 3/4: a lyre by the fire, a fiddle tune, a flute later on, a soft frame drum
const HEARTH_A = [
  chord('E3 B3 E4 G4'),
  chord('D3 A3 D4 F#4'),
  chord('A2 A3 C#4 E4'),
  chord('E3 B3 E4 G4'),
];
const HEARTH_B = [
  chord('B2 F#3 D4 F#4'),
  chord('G2 G3 D4 G4'),
  chord('D3 A3 D4 F#4'),
  chord('A2 E3 C#4 E4'),
];
const HEARTH_TUNE_A = `
  B4 - - - E5 - | G5 - F#5 - E5 - | D5 - - - F#5 - | A5 - G5 - F#5 - |
  E5 - - - C#5 - | E5 - - - A4 - | G4 - A4 - B4 - | E4 - - - - . `;
const HEARTH_TUNE_B = `
  F#5 - - - D5 - | B4 - - - - - | B4 - D5 - G5 - | F#5 - - - D5 - |
  A5 - - - F#5 - | D5 - - - E5 - | C#5 - - - - - | E5 - - - - . `;
const longhouse = nordic({ bpm: 84, bars: 72, meter: 12, seed: 3 }, (b) => {
  const lyre = [0, 1, 2, 3, 2, 1];
  const drum: [number, number][] = [
    [0, 0.45],
    [8, 0.18],
  ];
  // eight 8-bar sections (A or B chords), then the outro
  const plan = 'AABABABA';
  const chords = (bar: number) => (plan[bar / 8] === 'B' ? HEARTH_B : HEARTH_A);
  b.embers(0, 72);
  b.drone(0, 72, chord('E2 B2'), 0.7, 6);
  for (let bar = 0; bar < 64; bar += 8) b.arp(bar, chords(bar), 2, lyre);
  for (let bar = 24; bar < 56; bar += 8) b.pads(bar, chords(bar), 2, 'strings', 0.7);
  b.arp(64, [chord('E3 B3 E4 G4')], 6, [0, -1, 2, -1, 3, -1], { v: 0.7 });
  b.play(8, 'fiddle', HEARTH_TUNE_A);
  b.play(16, 'fiddle', HEARTH_TUNE_B);
  b.play(24, 'flute', HEARTH_TUNE_A);
  b.play(32, 'fiddle', HEARTH_TUNE_B);
  b.drums(32, 24, drum);
  b.play(40, 'fiddle', HEARTH_TUNE_A, { shift: -12, v: 0.8 });
  b.play(40, 'flute', HEARTH_TUNE_A, { v: 0.8 });
  b.play(48, 'flute', HEARTH_TUNE_B);
  b.play(56, 'fiddle', HEARTH_TUNE_A, { v: 0.7 });
  b.pads(64, [chord('E3 B3 E4 G4')], 6, 'strings', 0.6);
});

// B minor, nearly still: a choir and bells under the northern lights, a flute high above
const AURORA = [
  chord('B2 F#3 C#4 D4'),
  chord('G2 F#3 B3 C#4'),
  chord('D3 A3 C#4 E4'),
  chord('A2 E3 B3 E4'),
];
const northernLights = nordic({ bpm: 54, bars: 40, seed: 4 }, (b) => {
  b.wind(0, 40, 0.7, 700, 1900);
  b.drone(0, 40, chord('F#2 B2'), 0.9, 6);
  b.pads(2, AURORA, 4, 'choir');
  b.pads(18, AURORA, 4, 'choir');
  b.pads(34, [chord('B2 F#3 C#4 D4')], 5, 'choir', 0.8);
  b.bells(4, 34, chord('B4 D5 E5 F#5 A5 B5 D6 E6'), 0.18);
  b.play(
    18,
    'flute',
    `F#5 - - - | - - E5 - | D5 - - - | C#5 - - . |
     B4 - - - | - - - - | C#5 - D5 - | E5 - - . |
     F#5 - - - | E5 - - - | A5 - - - | - - - . |
     E5 - - - | - - D5 - | B4 - - - | - - - . `,
    { unit: 4, v: 0.9 },
  );
});

// C minor with a Phrygian turn: rowing strings, war drums, a horn against the storm, thunder
const STORM_A = [
  chord('C3 G3 C4 Eb4'),
  chord('Ab2 Eb3 C4 Eb4'),
  chord('Eb3 Bb3 Eb4 G4'),
  chord('Bb2 F3 Bb3 D4'),
];
const STORM_B = [
  chord('C3 G3 C4 Eb4'),
  chord('Db3 Ab3 Db4 F4'),
  chord('C3 G3 C4 Eb4'),
  chord('Bb2 F3 Bb3 D4'),
];
/** root, fifth, octave: the rowing figure */
const row = (chords: number[][]) => chords.map((c) => [c[0], c[1], c[0] + 12]);
const stormCoast = nordic({ bpm: 70, bars: 40, seed: 5 }, (b) => {
  const rowing = [0, 1, 2, 1, 0, 1, 2, 1];
  const cello = { voice: 'cello', shift: 0 } as const;
  const thunder = (bar: number) =>
    b.at(bar * 16, (a, t) => a.noise({ t, dur: 5, vol: 0.18, lp: 140, bus: a.hall }));
  b.wind(0, 40, 1.5, 250, 1100);
  b.wind(0, 40, 1.2, 110, 380);
  b.drone(0, 40, chord('C2 G2'), 1, 3);
  b.drums(0, 1, [[0, 0.6]]);
  b.drums(2, 1, [[0, 0.6]]);
  b.arp(4, row(STORM_A), 2, rowing, { ...cello, v: 0.8 });
  b.drums(4, 8, [[0, 0.7]]);
  b.arp(12, row(STORM_A), 2, rowing, cello);
  b.pads(12, STORM_A, 2, 'choir', 0.8);
  b.drums(12, 8, [
    [0, 0.8],
    [8, 0.5],
  ]);
  b.play(
    12,
    'horn',
    `C3 - - - - - G3 - | G3 - - - - - - - | Ab3 - - - G3 - F3 - | Eb3 - - - - - - - |
     G3 - - - - - Bb3 - | Bb3 - - - - - G3 - | F3 - - - Eb3 - - - | D3 - - - - - - . `,
  );
  thunder(20);
  b.arp(20, row(STORM_B), 2, rowing, cello);
  b.pads(20, STORM_B, 2, 'choir');
  b.drums(20, 8, [
    [0, 0.9],
    [6, 0.35],
    [8, 0.6],
    [14, 0.3],
  ]);
  thunder(28);
  b.arp(28, row(STORM_A), 2, rowing, cello);
  b.pads(28, STORM_A, 2, 'strings');
  b.drums(28, 8, [
    [0, 0.8],
    [8, 0.5],
  ]);
  b.play(
    28,
    'fiddle',
    `G5 - - - - - F5 Eb5 | D5 - - - C5 - - - | C5 - - - Eb5 - Ab5 - | G5 - - - - - - - |
     Bb5 - - - - - G5 - | Eb5 - - - F5 - G5 - | F5 - - - D5 - Bb4 - | D5 - - - - - - . `,
  );
  b.arp(36, [[48, 55, 60]], 4, [0, -1, -1, -1, 0, -1, -1, -1], { ...cello, v: 0.6 });
  b.pads(36, [chord('C3 G3 C4 Eb4')], 3, 'choir', 0.7);
});

// D minor with a Phrygian Eb: low voices chant by the runestone, a heartbeat drum, a choir, a horn
// answers
const RUNE_A = [
  chord('D3 A3 D4 F4'),
  chord('Bb2 F3 Bb3 D4'),
  chord('C3 G3 C4 E4'),
  chord('A2 E3 A3 C4'),
];
const RUNE_B = [
  chord('D3 A3 D4 F4'),
  chord('Eb3 Bb3 Eb4 G4'),
  chord('D3 A3 D4 F4'),
  chord('C3 G3 C4 E4'),
];
const RUNE_CHANT = `D3 - - F3 | E3 - D3 - | D3 - - - | Bb2 - - . |
                    C3 - E3 G3 | G3 - - - | E3 - C3 - | A2 - - . `;
const runestone = nordic({ bpm: 60, bars: 40, seed: 6 }, (b) => {
  const heartbeat: [number, number][] = [
    [0, 0.45],
    [3, 0.25],
  ];
  b.wind(0, 40, 0.9, 180, 650);
  b.drone(0, 40, chord('D2 A2'), 1, 4);
  b.drums(2, 10, heartbeat);
  b.play(4, 'chant', RUNE_CHANT, { unit: 4, v: 0.8 });
  b.pads(4, RUNE_A, 2, 'choir', 0.5);
  b.play(12, 'chant', RUNE_CHANT, { unit: 4 });
  b.pads(12, RUNE_A, 2, 'choir', 0.9);
  b.drums(12, 16, [...heartbeat, [8, 0.35]]);
  b.bells(12, 16, chord('D5 F5 A5'), 0.05, 0.6);
  b.pads(20, RUNE_B, 2, 'choir');
  b.play(
    20,
    'horn',
    `A3 - - - | D4 - - - | Eb4 - - D4 | Bb3 - - . |
     A3 - - F3 | D3 - - . | E3 - G3 - | C4 - - . `,
    { unit: 4 },
  );
  // the voices again, now in octaves, over strings
  b.play(28, 'chant', RUNE_CHANT, { unit: 4 });
  b.play(28, 'chant', RUNE_CHANT, { unit: 4, shift: 12, v: 0.45 });
  b.pads(28, RUNE_A, 2, 'strings', 0.8);
  b.drums(28, 10, heartbeat);
  b.pads(36, [chord('D3 A3 D4 F4')], 3, 'choir', 0.6);
  b.play(36, 'chant', `D3 - - - | A2 - - - | D3 - - - | - - - . `, { unit: 4, v: 0.6 });
});

// E minor, swaying in 6/8: setting sail – a cello rocks like a boat, waves, gulls, the fiddle and
// the flute sing out over the sea
const SEA_A = [
  chord('E3 B3 E4 G4'),
  chord('C3 G3 C4 E4'),
  chord('G2 D3 G3 B3'),
  chord('D3 A3 D4 F#4'),
];
const SEA_B = [
  chord('C3 G3 C4 E4'),
  chord('G2 D3 G3 B3'),
  chord('A2 E3 A3 C4'),
  chord('B2 F#3 B3 D4'),
];
const SEA_TUNE_A = `
  B4 - - E5 - F#5 | G5 - - - - . | E5 - - G5 - E5 | C5 - - - - . |
  D5 - - G5 - B5 | A5 - G5 - D5 - | F#5 - - E5 - D5 | E5 - - - - . `;
const SEA_TUNE_B = `
  G5 - - - E5 - | C5 - D5 - E5 - | D5 - - - B4 - | G4 - - - - . |
  A4 - - C5 - E5 | A5 - - G5 - E5 | F#5 - - - D5 - | B4 - - - - . `;
const seaward = nordic({ bpm: 78, bars: 64, meter: 12, seed: 7 }, (b) => {
  // root, fifth, octave, fifth, octave, fifth: the boat rocking
  const sway = [0, 1, 2, 1, 2, 1];
  const cello = { voice: 'cello', shift: 0 } as const;
  const gull = (bar: number) =>
    b.at(bar * 12 + 3, (a, t) => {
      for (const [dt, f] of [
        [0, 1900],
        [0.32, 1750],
      ])
        a.tone({
          freq: f,
          slide: f * 0.72,
          t: t + dt,
          dur: 0.24,
          wave: 'triangle',
          vol: 0.018,
          bus: a.hall,
        });
    });
  b.wind(0, 64, 1.1, 90, 320);
  b.wind(0, 64, 0.45, 600, 1500);
  b.drone(0, 64, chord('E2 B2'), 0.8, 6);
  b.arp(0, row(SEA_A), 2, [0, -1, -1, 1, -1, -1], { ...cello, v: 0.5 });
  b.arp(8, row(SEA_A), 2, sway, { ...cello, v: 0.8 });
  b.pads(8, SEA_A, 2, 'choir', 0.5);
  b.arp(16, row(SEA_A), 2, sway, cello);
  b.pads(16, SEA_A, 2, 'choir', 0.7);
  b.play(16, 'fiddle', SEA_TUNE_A);
  b.arp(24, row(SEA_B), 2, sway, cello);
  b.pads(24, SEA_B, 2, 'strings');
  b.play(24, 'flute', SEA_TUNE_B);
  b.arp(32, row(SEA_A), 2, sway, cello);
  b.arp(32, SEA_A, 2, [-1, 2, -1, 3, -1, 2], { v: 0.5 });
  b.pads(32, SEA_A, 2, 'strings', 0.7);
  b.play(32, 'fiddle', SEA_TUNE_A);
  b.drums(32, 24, [
    [0, 0.35],
    [6, 0.2],
  ]);
  b.arp(40, row(SEA_B), 2, sway, cello);
  b.pads(40, SEA_B, 2, 'choir');
  b.play(40, 'fiddle', SEA_TUNE_B);
  b.play(40, 'flute', SEA_TUNE_B, { shift: -12, v: 0.6 });
  b.arp(48, row(SEA_A), 2, sway, { ...cello, v: 0.7 });
  b.pads(48, SEA_A, 2, 'strings', 0.6);
  b.play(48, 'flute', SEA_TUNE_A, { v: 0.7 });
  b.arp(56, [row(SEA_A)[0]], 6, [0, -1, -1, 1, -1, -1], { ...cello, v: 0.5 });
  b.pads(56, [chord('E3 B3 E4 G4')], 6, 'strings', 0.5);
  for (const bar of [6, 21, 37, 52]) gull(bar);
});

// A Lydian, nearly still: a lake frozen over – glassy lyre, the raised fourth shimmering over the
// A, bells, a flute, now and then the ice cracks
const ICE_A = [
  chord('A2 E3 A3 C#4'),
  chord('A2 F#3 B3 D#4'),
  chord('A2 E3 A3 C#4'),
  chord('A2 F#3 B3 D#4'),
];
const ICE_B = [
  chord('F#2 C#3 F#3 A3'),
  chord('C#3 G#3 C#4 E4'),
  chord('B2 F#3 B3 D#4'),
  chord('E3 B3 E4 G#4'),
];
const ICE_TUNE = `E5 - - - | C#5 - E5 - | D#5 - - - | B4 - - . |
                  C#5 - E5 - | A5 - - G#5 | F#5 - E5 - | D#5 - - . `;
const frozenLake = nordic({ bpm: 52, bars: 38, seed: 8 }, (b) => {
  const glass = [0, 2, 3, -1, 1, 3, -1, -1];
  const ice = chord('A5 B5 C#6 E6 F#6 G#6');
  const crack = (bar: number) =>
    b.at(bar * 16 + 6, (a, t) => {
      a.noise({ t, dur: 0.7, vol: 0.05, lp: 160, bus: a.hall });
      a.noise({ t, dur: 0.025, vol: 0.025, hp: 3500, bus: a.hall });
    });
  b.wind(0, 38, 0.75, 900, 2400);
  b.drone(0, 38, chord('A2 E3'), 0.9, 5);
  b.arp(2, ICE_A, 2, glass, { v: 0.7 });
  b.bells(4, 6, ice, 0.06, 0.6);
  b.arp(10, ICE_A, 2, glass, { v: 0.75 });
  b.pads(10, ICE_A, 2, 'strings', 0.8);
  b.play(10, 'flute', ICE_TUNE, { unit: 4 });
  b.arp(18, ICE_B, 2, glass, { v: 0.75 });
  b.pads(18, ICE_B, 2, 'choir', 0.8);
  b.play(
    18,
    'flute',
    `C#5 - - - | A4 - F#4 - | G#4 - - - | E4 - - . |
     F#4 - B4 - | D#5 - - - | E5 - - - | G#4 - - . `,
    { unit: 4 },
  );
  b.bells(18, 8, ice, 0.1, 0.6);
  b.arp(26, ICE_A, 2, glass, { v: 0.75 });
  b.pads(26, ICE_A, 2, 'strings', 0.9);
  b.play(26, 'fiddle', ICE_TUNE, { unit: 4, v: 0.75 });
  b.bells(26, 8, ice, 0.12, 0.6);
  b.arp(34, [ICE_A[0]], 3, [0, -1, -1, -1, 3, -1, -1, -1], { v: 0.5 });
  b.pads(34, [ICE_A[0]], 3, 'strings', 0.5);
  b.bells(34, 3, ice, 0.08, 0.5);
  for (const bar of [7, 15, 23, 31]) crack(bar);
});

// G Mixolydian: the harvest is in – a village dance with the fiddle and the flute, a lyre, a
// frame drum and a cello stepping along, a drone like a bagpipe under it
const DANCE_A = [
  chord('G2 D3 G3 B3'),
  chord('F2 C3 F3 A3'),
  chord('C3 G3 C4 E4'),
  chord('G2 D3 G3 B3'),
];
const DANCE_B = [
  chord('E3 B3 E4 G4'),
  chord('C3 G3 C4 E4'),
  chord('D3 A3 D4 F4'),
  chord('G2 D3 G3 B3'),
];
const DANCE_TUNE_A = `
  G4 - B4 D5 G5 - D5 B4 | A4 - B4 C5 D5 - B4 G4 | F5 - E5 D5 C5 - A4 C5 | F5 - - - E5 D5 C5 A4 |
  G4 - C5 E5 G5 - E5 C5 | D5 - E5 F5 E5 D5 C5 E5 | D5 - B4 G4 A4 - F4 A4 | G4 - - - - - . . `;
const DANCE_TUNE_B = `
  E5 - G5 - B5 - G5 E5 | D5 - E5 - G5 - E5 D5 | C5 - E5 - G5 - E5 C5 | E5 - D5 - C5 - - - |
  D5 - F5 - A5 - F5 D5 | C5 - D5 F5 E5 - D5 C5 | B4 - D5 - G5 - F5 D5 | G5 - - - - - . . `;
const harvestDance = nordic({ bpm: 88, bars: 48, seed: 9 }, (b) => {
  const strum = [0, 2, 1, 2, 3, 2, 1, 2];
  const step = { voice: 'cello', shift: 0 } as const;
  const dance: [number, number][] = [
    [0, 0.55],
    [6, 0.25],
    [8, 0.4],
    [12, 0.2],
  ];
  b.drone(0, 48, chord('G2 D3'), 0.6, 3);
  b.arp(0, [DANCE_A[0]], 4, [0, -1, 2, -1, 1, -1, 2, -1], { v: 0.6 });
  b.drums(2, 2, [
    [0, 0.4],
    [8, 0.25],
  ]);
  b.arp(4, DANCE_A, 2, strum, { v: 0.7 });
  b.play(4, 'fiddle', DANCE_TUNE_A);
  b.drums(4, 40, dance);
  b.arp(12, DANCE_B, 2, strum, { v: 0.7 });
  b.pads(12, DANCE_B, 2, 'strings', 0.5);
  b.play(12, 'flute', DANCE_TUNE_B);
  b.arp(20, DANCE_A, 2, strum, { v: 0.7 });
  b.play(20, 'fiddle', DANCE_TUNE_A, { shift: -12, v: 0.8 });
  b.play(20, 'flute', DANCE_TUNE_A);
  b.arp(28, DANCE_B, 2, strum, { v: 0.7 });
  b.arp(28, DANCE_B, 2, [0, -1, -1, -1, 1, -1, -1, -1], step);
  b.pads(28, DANCE_B, 2, 'strings', 0.6);
  b.play(28, 'fiddle', DANCE_TUNE_B);
  b.arp(36, DANCE_A, 2, strum, { v: 0.7 });
  b.arp(36, DANCE_A, 2, [0, -1, -1, -1, 1, -1, -1, -1], step);
  b.play(36, 'fiddle', DANCE_TUNE_A, { shift: -12, v: 0.8 });
  b.play(36, 'flute', DANCE_TUNE_A);
  b.arp(44, [DANCE_A[0]], 4, [0, -1, 2, -1, 1, -1, -1, -1], { v: 0.5 });
  b.pads(44, [DANCE_A[0]], 4, 'strings', 0.5);
  b.play(44, 'fiddle', `D5 - B4 G4 A4 - F4 A4 | G4 - - - - - - . `, { v: 0.7 });
});

// F major: home at last – a chorale of strings, a warm horn, the lyre, a choir at the top; it ends
// in the light with the village bells
const HOME_A = [
  chord('F2 C3 F3 A3'),
  chord('C3 G3 C4 E4'),
  chord('D3 A3 D4 F4'),
  chord('Bb2 F3 Bb3 D4'),
];
const HOME_B = [
  chord('Bb2 F3 Bb3 D4'),
  chord('F2 C3 F3 A3'),
  chord('G2 D3 Bb3 D4'),
  chord('C3 G3 C4 E4'),
];
const HOME_TUNE_B = `D5 - F5 - | Bb5 - A5 - | A5 - - - | F5 - - . |
                     G5 - Bb5 - | D5 - - - | E5 - G5 - | C5 - - . `;
const homecoming = nordic({ bpm: 64, bars: 40, seed: 10 }, (b) => {
  const lyre = [0, 1, 2, 3, 2, 1, -1, -1];
  b.wind(0, 12, 0.6, 400, 1200);
  b.drone(0, 40, chord('F2 C3'), 0.8, 4);
  b.arp(2, [HOME_A[0]], 2, [0, -1, -1, -1, 2, -1, -1, -1], { v: 0.5 });
  b.pads(4, HOME_A, 2, 'strings', 0.6);
  b.arp(4, HOME_A, 2, lyre, { v: 0.6 });
  b.pads(12, HOME_A, 2, 'strings', 0.8);
  b.arp(12, HOME_A, 2, lyre, { v: 0.6 });
  b.play(
    12,
    'horn',
    `C4 - - A3 | F3 - G3 A3 | G3 - - - | E3 - - . |
     F3 - A3 - | D4 - - C4 | Bb3 - - A3 | F3 - - . `,
    { unit: 4 },
  );
  b.pads(20, HOME_B, 2, 'choir', 0.7);
  b.arp(20, HOME_B, 2, lyre, { v: 0.6 });
  b.play(20, 'flute', HOME_TUNE_B, { unit: 4 });
  b.drums(20, 16, [[0, 0.35]]);
  b.pads(28, HOME_B, 2, 'choir');
  b.arp(28, HOME_B, 2, lyre, { v: 0.6 });
  b.play(28, 'fiddle', HOME_TUNE_B, { unit: 4, v: 0.9 });
  b.play(28, 'horn', HOME_TUNE_B, { unit: 4, shift: -24, v: 0.7 });
  b.pads(36, [HOME_A[0]], 3, 'strings', 0.6);
  b.play(36, 'pluck', `F3 A3 C4 F4 A4 C5 F5 - | - - - - - - - . `, { v: 0.7 });
  b.play(36, 'horn', `F3 - - - | - - - . `, { unit: 4, v: 0.6 });
  b.bells(36, 3, chord('F4 A4 C5 F5'), 0.12, 0.7);
});

/** Besiedeln: ten slow Nordic tracks, each with its own length */
const NORDIC = [
  'fjordMist',
  'hornCall',
  'longhouse',
  'northernLights',
  'stormCoast',
  'runestone',
  'seaward',
  'frozenLake',
  'harvestDance',
  'homecoming',
];

const RAVE = [
  'bassBunker',
  'acidRain',
  'plattenbau',
  'leadRain',
  'strobe',
  'codeRed',
  'fogMachine',
  'blackout',
  'afterHours',
  'crosshair',
];

/**
 * Playlists: playMusic(name) shuffles through the tracks and switches every `bars` bars.
 * menu = lobby rotation, thinking = calm background while players answer,
 * stakes = poker (one track per hand), countdown = a quiz question (one track per question),
 * rave = techno for the action games (Bombenstimmung, Hordenalarm, Schlangengrube, Panzerschlacht),
 * nordic = slow Nordic ambience for Besiedeln (ten tracks),
 * mars = slow electric ambience for Besiedeln on Mars (ten tracks, see music-mars.ts),
 * puzzle = smooth thinking music for the calm board and puzzle games (Mühle, Pärchenjagd, Kritzeln):
 * jazz, lofi and puzzle café, five tracks each (see music-puzzle.ts).
 * The rotation goes on where it stopped: playing a playlist again (the next round) starts its
 * next track.
 */
export interface Playlist {
  tracks: string[];
  /** bars per track, 0 = the track only changes with the round (playMusic again / nextRound) */
  bars: number;
}

/**
 * How many steps the track that `m` plays lasts before a playlist moves on: its own bars, else the
 * bars of its playlist – a single track of a playlist (a phone playing the TV's track) too.
 * 0: it only changes with the round.
 */
function trackSteps(m: { song: Song | null; list: Playlist | null; track?: string; name: string }) {
  const name = m.track ?? m.name;
  const list = m.list ?? Object.values(PLAYLISTS).find((l) => l.tracks.includes(name));
  return (m.song?.bars ?? list?.bars ?? 0) * 16;
}

export const PLAYLISTS: Record<string, Playlist> = {
  menu: { tracks: ['sunny', 'groove', 'chase', 'dreamy', 'boogie', ...RAVE], bars: 40 },
  thinking: { tracks: ['think', 'ponder', 'tiptoe'], bars: 24 },
  stakes: {
    tracks: ['hotSeat', 'lastCard', 'straightFace', 'theVault', 'allOrNothing', 'nightShift'],
    bars: 0,
  },
  countdown: {
    tracks: ['tension', 'clockTicking', 'finalQuestion', 'knifeEdge', 'spotlight'],
    bars: 0,
  },
  rave: { tracks: RAVE, bars: TECHNO_BARS },
  // every Nordic track has its own length (Song.bars)
  nordic: { tracks: NORDIC, bars: 44 },
  // the same for Mars: every track has its own length (Song.bars)
  mars: { tracks: MARS_TRACKS, bars: 44 },
  // every track plays to its end (Song.bars)
  puzzle: { tracks: [...PUZZLE_JAZZ, ...PUZZLE_LOFI, ...PUZZLE_CAFE], bars: 64 },
  // the ages of Epochenschlacht (music-ages.ts); the future plays `rave`
  stoneAge: { tracks: AGE_PLAYLISTS.stoneAge, bars: AGE_BARS },
  medieval: { tracks: AGE_PLAYLISTS.medieval, bars: AGE_BARS },
  gunpowder: { tracks: AGE_PLAYLISTS.gunpowder, bars: AGE_BARS },
  modern: { tracks: AGE_PLAYLISTS.modern, bars: AGE_BARS },
};

export const SONGS: Record<string, Song> = {
  casino,
  sunny,
  groove,
  chase,
  dreamy,
  boogie,
  ponder,
  tiptoe,
  victory: lobbyLike(138, LOBBY_MELODY.slice(4).concat(LOBBY_MELODY.slice(0, 4)), 2),
  tension,
  think: thinking,
  beatDusty,
  beatStreet,
  hotSeat,
  lastCard,
  straightFace,
  theVault,
  allOrNothing,
  nightShift,
  clockTicking,
  finalQuestion,
  knifeEdge,
  spotlight,
  bassBunker,
  acidRain,
  plattenbau,
  leadRain,
  strobe,
  codeRed,
  fogMachine,
  blackout,
  afterHours,
  crosshair,
  fjordMist,
  hornCall,
  longhouse,
  northernLights,
  stormCoast,
  runestone,
  seaward,
  frozenLake,
  harvestDance,
  homecoming,
  ...PUZZLE_SONGS,
  ...MARS_SONGS,
  ...AGE_SONGS,
};

// ---------------------------------------------------------------- engine

const MUSIC_VOL = 0.55;
/** how hard the drive bus clips, and its level after the clipper */
const DRIVE = 3;
const DRIVE_OUT = 0.5;
/** tracks remembered per playlist for skipping back */
const HISTORY = 20;
/** speech of the AI moderator (straight to the speakers, not through the master bus) */
const VOICE_VOL = 1;
const SFX_VOL = 0.9;
/** the hall of the Nordic tracks: reverb time (seconds) and the level of its tail */
const HALL_SEC = 3.4;
const HALL_WET = 0.55;
/** the part of its tail that is convolved, the rest is its echo (see Chip.reverb) */
const HALL_PART = 0.6;
/** the small room of the jazz, lofi and puzzle tracks */
const ROOM_SEC = 1.2;
const ROOM_WET = 0.3;
/** the echoes of the hall's tail get darker: the cutoff of what is fed back (Hz) */
const ECHO_DAMP = 3500;

/** The level of a reverb tail (1 at its start, −60 dB at its end) after the fraction `x` of it. */
const tailLevel = (x: number) => Math.exp(-6.9 * x);

/**
 * The first `part` seconds of a stereo impulse response: noise that dies away over `sec` and gets
 * darker as it does.
 */
function hallImpulse(c: BaseAudioContext, sec: number, part: number): AudioBuffer {
  const rate = c.sampleRate;
  const len = Math.floor(rate * sec);
  const n = Math.floor(rate * part);
  const buf = c.createBuffer(2, n, rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const x = i / len;
      // a lowpass that closes over the tail (7 kHz → 400 Hz), -60 dB at the end, a soft onset
      lp += (0.6 - 0.55 * x) * (Math.random() * 2 - 1 - lp);
      data[i] = lp * tailLevel(x) * Math.min(1, i / (rate * 0.012));
    }
  }
  return buf;
}

export interface ToneOptions {
  freq: number;
  /** start (AudioContext time), default now */
  t?: number;
  dur: number;
  /** fade-in time in seconds (pads swell in), default a click-free 4 ms */
  attack?: number;
  wave?: Wave;
  vol?: number;
  /** glide to this frequency */
  slide?: number | null;
  bus?: AudioNode | null;
  vibrato?: boolean;
}

export interface NoiseOptions {
  t?: number;
  dur?: number;
  vol?: number;
  hp?: number;
  lp?: number | null;
  bus?: AudioNode | null;
}

/** A synth voice: oscillators through a resonant lowpass (acid lines, stabs, hoovers, bass). */
export interface SynthOptions {
  freq: number;
  t: number;
  dur: number;
  /** default sawtooth */
  wave?: Wave;
  vol?: number;
  bus?: AudioNode | null;
  /** fade-in time in seconds, default a click-free 4 ms */
  attack?: number;
  /** lowpass cutoff at the start of the note (Hz) */
  cutoff?: number;
  /** the cutoff glides to this by the end of the note (the filter envelope) */
  cutoffEnd?: number;
  /** filter resonance (high = acid squelch) */
  q?: number;
  /** two (or `voices`) oscillators detuned by ± this many cents: fat saws */
  detune?: number;
  voices?: 2 | 3;
  /** the pitch starts here and glides to freq within `glide` seconds (hoover swoop, bounce) */
  from?: number;
  glide?: number;
  /** the pitch glides to this over the whole note (sirens) */
  slide?: number;
  /** the part of the note held at full level before it fades out, default 0.6 (0: a pluck) */
  hold?: number;
  /** vibrato depth in cents: a 5 Hz wobble that comes in after the attack (bowed strings) */
  vibrato?: number;
}

/** A filtered noise sweep (the riser of a build-up), played in pieces of a beat or so. */
export interface RiserOptions {
  t: number;
  dur: number;
  /** filter frequency at the start and the end (Hz) */
  from: number;
  to: number;
  /** volume at the start and the end */
  vol: number;
  volEnd: number;
  bus?: AudioNode | null;
}

/** Where a track is: `step` starts at `t` (s on this device's clock, performance.now()). */
interface Place {
  step: number;
  t: number;
}

/** The music that is playing: a song, or a playlist moving through its tracks. */
interface Music {
  name: string;
  song: Song | null;
  list: Playlist | null;
  track?: string;
  step: number;
  next: number;
  /** fadeOutMusic() is about to stop it: over so many seconds */
  fading?: number;
  /** what plays once this track has ended, and from where (followMusic: the TV's track moved on) */
  then?: { name: string; at: Place | null };
  /** it follows the TV's music: the end of the track waits for what the TV plays next */
  follows?: boolean;
  /** … since when it waits (ctx time) */
  heldAt?: number;
  /** stops the scheduler's ticks */
  stop?: () => void;
}

/** Where the music is (Chip.position). */
export interface MusicPosition {
  step: number;
  in: number;
  intensity: number;
  fade?: number;
}

/** Chip.followMusic: did the TV's last track end by itself, and where the new one is there. */
export interface FollowOptions {
  ended?: boolean;
  sync?: MusicPosition | null;
}

export class Chip {
  ctx: AudioContext | null = null;
  // the nodes below exist once unlock() created the context (every method checks ctx first)
  master!: GainNode;
  /** all music goes through it: volume, mute, ducking and fades */
  musicGain!: GainNode;
  /**
   * Where the songs play their notes. One per track (see cutTrack): a skipped track is cut off at
   * once instead of its long notes ringing on into the next one.
   */
  musicBus!: GainNode;
  /** the same through a distortion: the kick and rumble of the techno tracks */
  driveBus!: AudioNode;
  private driveCurve!: Float32Array<ArrayBuffer>;
  /** the reverbs in front of a track bus (see hall and room), and the bus each belongs to */
  private verbs: Partial<Record<'hall' | 'room', { input: GainNode; of: GainNode }>> = {};
  private irs: Partial<Record<'hall' | 'room', AudioBuffer>> = {};
  sfxBus!: GainNode;
  pulse25!: PeriodicWave;
  pulse12!: PeriodicWave;
  noiseBuf!: AudioBuffer;
  sfxMuted: boolean;
  musicMuted: boolean;
  /** music volume, 0..1 (scales MUSIC_VOL; the mute switch is separate so unmuting restores it) */
  musicLevel: number;
  /** sound effect volume, 0..1 (scales SFX_VOL; like musicLevel) */
  sfxLevel: number;
  /** where the settings are kept in localStorage (see storeAs) */
  private prefix = 'pp_';
  music: Music | null = null;
  /** called whenever the playing track changes (or the music stops) */
  private trackListeners = new Set<() => void>();
  /** called whenever the music volume or its mute switch changes */
  private volumeListeners = new Set<() => void>();
  /** called whenever the intensity changes or the music starts to fade out */
  private moodListeners = new Set<() => void>();
  /**
   * Music a game plays itself (Song Quiz clips): shown as the track instead of the chiptune one –
   * a key for trackName(), never the real song title (that would spoil the answer).
   */
  externalTrack: string | null = null;
  /** the music to play as soon as audio is unlocked */
  wanted: string | null = null;
  /**
   * playlist → the tracks still to come in this round of the shuffle, the last one played and the
   * ones before it (for skipping back)
   */
  private rotation = new Map<string, { queue: string[]; last?: string; history: string[] }>();
  intensity = 0;
  lastPop = 0;
  /**
   * The context's latencyHint, set before unlock(). Phones keep 'interactive': a tap answers at
   * once. The TV takes 'playback': larger buffers wake its audio thread less often – a slow TV box
   * keeps up – and its sound lags a little (what the phones play along with allows for it, see
   * heard).
   */
  latency: AudioContextLatencyCategory = 'interactive';

  constructor() {
    this.sfxMuted = this.musicMuted = false;
    this.musicLevel = this.sfxLevel = 1;
    this.load(false);
    // back from another app or the lock screen: the phone may have stopped the audio meanwhile –
    // try to play on at once (without a gesture this can be refused, then the next tap does it)
    globalThis.document?.addEventListener('visibilitychange', () => {
      if (!document.hidden) wakeAudio(this.ctx);
      // going to the background: fill the long buffer now, before the ticks slow down
      else if (this.music) this.schedule(this.music);
    });
  }

  /**
   * Keeps the settings under another localStorage prefix, with other defaults: the phone's sound
   * is not the TV's (both can run in one browser), and it starts muted – a phone next to the TV
   * should not play everything twice. Call it before the first unlock().
   */
  storeAs(prefix: string, { muted = false } = {}) {
    this.prefix = prefix;
    this.load(muted);
    this.applySfxVol();
    this.applyMusicVol();
  }

  private load(defaultMuted: boolean) {
    const get = (key: string) => {
      try {
        return localStorage.getItem(this.prefix + key);
      } catch {
        return null; // private mode
      }
    };
    const flag = (v: string | null) => (v == null ? defaultMuted : v === '1');
    const level = (v: string | null) => {
      const n = Number(v ?? 1);
      return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 1;
    };
    // sound effects and music can be muted separately (the old single setting = both)
    const legacy = get('muted');
    this.sfxMuted = flag(get('muted_sfx') ?? legacy);
    this.musicMuted = flag(get('muted_music') ?? legacy);
    this.musicLevel = level(get('music_vol'));
    this.sfxLevel = level(get('sfx_vol'));
    this.applySilence();
  }

  private save(key: string, value: string) {
    try {
      localStorage.setItem(this.prefix + key, value);
    } catch {
      /* private mode */
    }
  }

  /** Target gain of the music bus, respecting the mute setting and the volume. */
  get musicVol() {
    return this.musicMuted ? 0 : MUSIC_VOL * this.musicLevel;
  }

  /** Target gain of the sound effect bus, respecting the mute setting and the volume. */
  get sfxVol() {
    return this.sfxMuted ? 0 : SFX_VOL * this.sfxLevel;
  }

  /** Name (SONGS key) of the track that is playing right now, or null. */
  get currentTrack(): string | null {
    if (this.externalTrack) return this.externalTrack;
    const m = this.music;
    if (!m) return null;
    return m.track ?? m.name;
  }

  /** Subscribes to track changes; returns the unsubscribe function. */
  onTrackChange(fn: () => void) {
    this.trackListeners.add(fn);
    return () => {
      this.trackListeners.delete(fn);
    };
  }

  /**
   * Was the last track change a playlist moving on by itself (the track had ended)? Else it was
   * cut: a skip, a new round, other music. The phones that play the TV's music go by it
   * (followMusic).
   */
  trackEnded = false;

  private emitTrack(ended = false) {
    this.trackEnded = ended;
    for (const fn of this.trackListeners) fn();
  }

  /** A game plays its own music (null: it stopped) – see externalTrack. */
  setExternalTrack(key: string | null) {
    if (this.externalTrack === key) return;
    this.externalTrack = key;
    this.emitTrack();
  }

  /** Volume of music a game plays itself (0..1): follows the music slider and mute switch. */
  get externalVol() {
    return this.musicMuted ? 0 : this.musicLevel;
  }

  /** Subscribes to music / sound effect volume and mute changes; returns the unsubscribe function. */
  onVolumeChange(fn: () => void) {
    this.volumeListeners.add(fn);
    return () => {
      this.volumeListeners.delete(fn);
    };
  }

  get ready() {
    return !!this.ctx && this.ctx.state === 'running';
  }

  /**
   * Starts the sound without a gesture if the browser allows it: a page opened by a click on our
   * own pages (🎮, 📺, HOSTEN) may play at once. A short-lived context finds out – the engine's own
   * one, refused, would play everything it got meanwhile at once when the first click starts it.
   */
  async autostart(): Promise<boolean> {
    if (this.ctx || typeof AudioContext === 'undefined') return this.ready;
    const probe = new AudioContext();
    if (probe.state !== 'running')
      await new Promise<void>((res) => {
        probe.onstatechange = () => res();
        setTimeout(res, 300);
      });
    const allowed = probe.state === 'running';
    void probe.close().catch(() => {});
    if (allowed) this.unlock();
    return allowed;
  }

  /** Must be called from a user gesture (or see autostart). */
  unlock() {
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC({ sampleRate: MUSIC_RATE, latencyHint: this.latency });
      } catch {
        // an old browser that only plays at the device's rate
        this.ctx = new AC();
      }
      const c = this.ctx;
      // its clock stands still until it runs: only now is it known where the music is
      c.addEventListener('statechange', () => c.state === 'running' && this.realign());
      this.master = c.createGain();
      this.master.gain.value = 0.6;
      const comp = c.createDynamicsCompressor();
      // a gentle lowpass keeps the square waves from being harsh
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 9000;
      this.master.connect(lp).connect(comp).connect(c.destination);
      this.musicGain = c.createGain();
      this.musicGain.gain.value = this.musicVol;
      this.musicGain.connect(this.master);
      // a soft clipper: turns the sine kick into a hard, grainy one that small speakers still play
      this.driveCurve = new Float32Array(1024);
      for (let i = 0; i < 1024; i++)
        this.driveCurve[i] = Math.tanh(((i / 1023) * 2 - 1) * DRIVE) / Math.tanh(DRIVE);
      this.newTrackBus();
      this.sfxBus = c.createGain();
      this.sfxBus.gain.value = this.sfxVol;
      this.sfxBus.connect(this.master);
      this.pulse25 = this.makePulse(0.25);
      this.pulse12 = this.makePulse(0.125);
      const len = c.sampleRate;
      this.noiseBuf = c.createBuffer(1, len, c.sampleRate);
      const data = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    this.applySession();
    wakeAudio(this.ctx);
    if (this.wanted && !this.music) this.playMusic(this.wanted);
  }

  /**
   * While any sound is on, it plays through the iPhone's / iPad's Silent Mode (see
   * playThroughSilentMode) – only once the sound was started, a page that stays silent leaves the
   * phone's audio alone.
   */
  private applySession() {
    if (this.ctx) playThroughSilentMode(!(this.sfxMuted && this.musicMuted));
  }

  /** Mutes the sound effects (blips, dings, fanfares …). */
  setSfxMuted(m: boolean) {
    this.sfxMuted = m;
    this.save('muted_sfx', m ? '1' : '0');
    this.applySfxVol();
    this.applySession();
  }

  /** Sets the sound effect volume (0..1) and remembers it. */
  setSfxLevel(v: number) {
    this.sfxLevel = Math.max(0, Math.min(1, v));
    this.save('sfx_vol', String(this.sfxLevel));
    this.applySfxVol();
  }

  private applySfxVol() {
    for (const fn of this.volumeListeners) fn();
    if (this.ctx) this.sfxBus.gain.setTargetAtTime(this.sfxVol, this.ctx.currentTime, 0.05);
  }

  /** Mutes the music (the chiptune tracks and the clips of Song Quiz – see externalVol). */
  setMusicMuted(m: boolean) {
    this.musicMuted = m;
    this.save('muted_music', m ? '1' : '0');
    this.applyMusicVol();
    this.applySession();
  }

  /** Sets the music volume (0..1) and remembers it. */
  setMusicLevel(v: number) {
    this.musicLevel = Math.max(0, Math.min(1, v));
    this.save('music_vol', String(this.musicLevel));
    this.applyMusicVol();
  }

  /** nobody hears the music: no notes are made, only the steps go on (see schedule) */
  private silent = false;

  /**
   * The music went silent or is heard again. Silent: what is already scheduled goes too – notes
   * nobody hears cost a slow TV PC as much as loud ones. Heard again: back to the step that is due
   * now, not only to the next one to be scheduled (up to MUSIC_AHEAD later).
   */
  private applySilence() {
    const silent = this.musicVol === 0;
    if (silent === this.silent) return;
    this.silent = silent;
    const m = this.music;
    const c = this.ctx;
    if (!m?.song || !c || m.fading) return;
    if (silent) return this.cutTrack();
    if (m.song.drones) {
      // its drones started with the track: from the top, as for a device that joins later
      m.step = 0;
      m.next = c.currentTime + 0.05;
      this.emitTrack();
    } else {
      const d = 60 / m.song.bpm(this.intensity) / 4;
      const n = Math.min(m.step, Math.max(0, Math.floor((m.next - c.currentTime) / d)));
      m.step -= n;
      m.next -= n * d;
    }
    this.schedule(m);
  }

  private applyMusicVol() {
    this.applySilence();
    for (const fn of this.volumeListeners) fn();
    if (!this.ctx) return;
    this.musicGain.gain.cancelScheduledValues(this.ctx.currentTime);
    this.musicGain.gain.setTargetAtTime(this.musicVol, this.ctx.currentTime, 0.05);
  }

  makePulse(duty: number): PeriodicWave {
    const n = 48;
    const real = new Float32Array(n);
    const imag = new Float32Array(n);
    for (let k = 1; k < n; k++) real[k] = (2 / (k * Math.PI)) * Math.sin(k * Math.PI * duty);
    return this.ctx!.createPeriodicWave(real, imag);
  }

  tone({
    freq,
    t,
    dur,
    attack = 0.004,
    wave = 'square',
    vol = 0.2,
    slide = null,
    bus = null,
    vibrato = false,
  }: ToneOptions) {
    const c = this.ctx;
    if (!c) return;
    t = t ?? c.currentTime;
    const o = c.createOscillator();
    const g = c.createGain();
    if (wave instanceof PeriodicWave) o.setPeriodicWave(wave);
    else o.type = wave;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
    if (vibrato && dur > 0.15) {
      const lfo = c.createOscillator();
      const lg = c.createGain();
      lfo.frequency.value = 6;
      lg.gain.value = freq * 0.012;
      lfo.connect(lg).connect(o.frequency);
      lfo.start(t + 0.08);
      lfo.stop(t + dur + 0.05);
    }
    g.gain.setValueAtTime(0.0001, t);
    const top = Math.min(attack, dur * 0.5);
    g.gain.linearRampToValueAtTime(vol, t + top);
    g.gain.setValueAtTime(vol, t + Math.max(top, dur * 0.6));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(bus || this.sfxBus);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  noise({ t, dur = 0.05, vol = 0.1, hp = 5000, lp = null, bus = null }: NoiseOptions) {
    const c = this.ctx;
    if (!c) return;
    t = t ?? c.currentTime;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = c.createBiquadFilter();
    f.type = lp ? 'lowpass' : 'highpass';
    f.frequency.value = lp || hp;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src
      .connect(f)
      .connect(g)
      .connect(bus || this.sfxBus);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  kick(t: number, vol = 0.5) {
    this.tone({ freq: 150, slide: 40, t, dur: 0.12, wave: 'triangle', vol, bus: this.musicBus });
  }

  /** The techno kick: a sine with a fast pitch drop through the drive, plus a click on top. */
  punch(t: number, vol = 0.5, tail = 0.3) {
    const c = this.ctx;
    if (!c) return;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(200, t);
    o.frequency.exponentialRampToValueAtTime(55, t + 0.06);
    o.frequency.exponentialRampToValueAtTime(42, t + tail);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.003);
    g.gain.setValueAtTime(vol, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, t + tail);
    o.connect(g).connect(this.driveBus);
    o.start(t);
    o.stop(t + tail + 0.05);
    this.noise({ t, dur: 0.012, vol: vol * 0.3, hp: 3000, bus: this.musicBus });
  }

  synth({
    freq,
    t,
    dur,
    wave = 'sawtooth',
    vol = 0.1,
    bus = null,
    attack = 0.004,
    cutoff = 2000,
    cutoffEnd,
    q = 1,
    detune = 0,
    voices = 2,
    from,
    glide = 0.04,
    slide,
    hold = 0.6,
    vibrato = 0,
  }: SynthOptions) {
    const c = this.ctx;
    if (!c) return;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.Q.value = q;
    f.frequency.setValueAtTime(cutoff, t);
    if (cutoffEnd && cutoffEnd !== cutoff)
      f.frequency.exponentialRampToValueAtTime(cutoffEnd, t + dur);
    const g = c.createGain();
    const spread = !detune ? [0] : voices === 3 ? [-detune, 0, detune] : [-detune, detune];
    // detuned voices add up: keep the level of one
    const v = vol / Math.sqrt(spread.length);
    g.gain.setValueAtTime(0.0001, t);
    const top = Math.min(attack, dur * 0.5);
    g.gain.linearRampToValueAtTime(v, t + top);
    g.gain.setValueAtTime(v, t + Math.max(top, dur * hold));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    f.connect(g).connect(bus || this.sfxBus);
    let wobble: GainNode | null = null;
    if (vibrato && dur > 0.2) {
      const lfo = c.createOscillator();
      lfo.frequency.value = 5;
      wobble = c.createGain();
      wobble.gain.setValueAtTime(0, t);
      wobble.gain.linearRampToValueAtTime(vibrato, t + Math.min(0.4, dur * 0.5));
      lfo.connect(wobble);
      lfo.start(t);
      lfo.stop(t + dur + 0.05);
    }
    for (const cents of spread) {
      const o = c.createOscillator();
      if (wave instanceof PeriodicWave) o.setPeriodicWave(wave);
      else o.type = wave;
      o.detune.value = cents;
      wobble?.connect(o.detune);
      o.frequency.setValueAtTime(from ?? freq, t);
      if (from) o.frequency.exponentialRampToValueAtTime(freq, t + Math.min(glide, dur));
      if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
      o.connect(f);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
  }

  riser({ t, dur, from, to, vol, volEnd, bus = null }: RiserOptions) {
    const c = this.ctx;
    if (!c) return;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 1.2;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.linearRampToValueAtTime(volEnd, t + dur);
    g.gain.linearRampToValueAtTime(0, t + dur + 0.01);
    src
      .connect(f)
      .connect(g)
      .connect(bus || this.sfxBus);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  // ------------------------------------------------------------- music

  /** Plays a song or a playlist (PLAYLISTS: shuffled tracks that change every few bars). */
  playMusic(name: string) {
    const was = this.wanted;
    this.wanted = name;
    // nothing plays before unlock(), but the TV tells the phones what it is going to play
    if (!this.ctx) {
      if (was !== name) this.emitTrack();
      return;
    }
    if (this.music?.name === name && !this.music.fading) return;
    this.stopMusic(true);
    const list = PLAYLISTS[name];
    const song = list ? null : SONGS[name];
    if (!list && !song) return;
    this.musicGain.gain.cancelScheduledValues(this.ctx.currentTime);
    this.musicGain.gain.setValueAtTime(this.musicVol, this.ctx.currentTime);
    const m: Music = { name, song, list, step: 0, next: this.ctx.currentTime + 0.06 };
    if (list) this.nextTrack(m);
    if (this.following?.name === name) {
      m.follows = true;
      this.place(m, this.following.at, m.next);
    }
    this.music = m;
    // the first notes right away: the scheduler's first tick waits until the page is done with what
    // it is doing – and the music often starts with a screen that takes a while to build
    this.schedule(m);
    m.stop = every(MUSIC_TICK_MS, () => this.schedule(m));
    this.emitTrack();
  }

  /**
   * Next track of a playlist: a shuffled round through all tracks, never the same one twice in a
   * row – also across playMusic calls (each round of a game gets the next track).
   */
  nextTrack(m: Music) {
    if (!m.list) return;
    let r = this.rotation.get(m.name);
    if (!r) this.rotation.set(m.name, (r = { queue: [], history: [] }));
    // the track that played until now (a new round: the one of the last round) – for skipping back
    const before = m.track ?? r.last;
    if (before) r.history = [...r.history, before].slice(-HISTORY);
    if (!r.queue.length) {
      r.queue = [...m.list.tracks].sort(() => Math.random() - 0.5);
      if (r.queue[0] === r.last && r.queue.length > 1) r.queue.push(r.queue.shift()!);
    }
    m.track = r.last = r.queue.shift()!;
    m.song = SONGS[m.track];
    m.step = 0;
  }

  /** Back to the track before (it comes next again afterwards); none: this one from the start. */
  prevTrack(m: Music) {
    const r = this.rotation.get(m.name);
    const prev = r?.history.pop();
    if (r && prev) {
      if (m.track) r.queue.unshift(m.track);
      m.track = r.last = prev;
      m.song = SONGS[prev];
    }
    m.step = 0;
  }

  /** A new round: a playing playlist cuts over to its next track. */
  nextRound() {
    if (this.ctx && this.music?.list && !this.music.fading) this.changeTrack(this.music, 1);
  }

  /** Can the host skip tracks right now? Only in a playlist, not in a game's own music. */
  get canSkip() {
    const m = this.music;
    return !!this.ctx && !this.externalTrack && !!m?.list && !m.fading;
  }

  /** The host skips: 1 = the next track of the playlist, -1 = the one before. */
  skipTrack(dir: 1 | -1) {
    if (this.music && this.canSkip) this.changeTrack(this.music, dir);
  }

  private changeTrack(m: Music, dir: 1 | -1) {
    if (dir > 0) this.nextTrack(m);
    else this.prevTrack(m);
    m.then = undefined;
    this.cutTrack();
    m.next = this.ctx!.currentTime + 0.05;
    this.emitTrack();
  }

  /**
   * Changes to another song or playlist the way a skip changes tracks: what played so far is cut
   * and the new music starts right away (music that follows the game, e.g. a team reaching a new
   * age). The same name again changes nothing. playMusic does the same (it cuts the music before
   * too); this name says what the game means.
   */
  switchMusic(name: string) {
    this.playMusic(name);
  }

  /**
   * Plays what another device plays (the phones and the PC play the TV's track). The TV's track
   * moving on by itself (`ended`) doesn't cut the one playing here: it plays to its own end first.
   * This copy seldom started with the TV's (sound turned on halfway, a reconnect, the TV's sound
   * unlocked later), and the TV tells the next track ahead of time – cutting over at once cut
   * the tracks short. A skip, a new round or other music cut over at once, as on the TV.
   */
  followMusic(name: string, { ended = false, sync = null }: FollowOptions = {}) {
    const m = this.music;
    const at = sync && { step: sync.step, t: performance.now() / 1000 + sync.in };
    this.following = { name, at };
    if (sync) {
      this.intensity = sync.intensity;
      // it fades out there
      if (sync.fade) {
        if (m && !m.fading) this.fadeOutMusic(sync.fade);
        return;
      }
    }
    if (
      ended &&
      this.ctx &&
      m &&
      !m.fading &&
      m.name !== name &&
      (PLAYLISTS[name] || SONGS[name])
    ) {
      const len = trackSteps(m);
      if (len > 0 && m.step <= len) {
        m.then = { name, at };
        return;
      }
    }
    if (m?.name === name && !m.fading) this.realign();
    else this.playMusic(name);
  }

  /** The same track: back in step (another tempo there, a clock that drifted or stood still). */
  private realign() {
    const m = this.music;
    if (!m?.song) return;
    if (m.follows && m.name === this.following?.name)
      this.place(m, this.following.at, m.next - 30 / m.song.bpm(this.intensity) / 4);
    else if (!m.follows) this.emitTrack(this.trackEnded);
  }

  /** the music this device follows (followMusic), also before its sound is unlocked */
  private following: { name: string; at: Place | null } | null = null;

  /** Sets a track to where it is elsewhere: its first step not before `from` (ctx time). */
  private place(m: Music, at: Place | null, from: number) {
    const c = this.ctx;
    if (!at || !c || !m.song || m.song.drones) return;
    const d = 60 / m.song.bpm(this.intensity) / 4;
    const t = c.currentTime + at.t - performance.now() / 1000 - this.heard;
    const n = Math.max(-at.step, Math.ceil((from - t) / d - 1e-6));
    m.step = at.step + n;
    m.next = t + n * d;
  }

  /**
   * How much later than the context's clock says the speaker plays it (s): the TV's larger buffers
   * (latency). The phones that play along go by what is heard, not by what is scheduled.
   */
  private get heard(): number {
    const c = this.ctx;
    return (c && (c.outputLatency || c.baseLatency)) || 0;
  }

  /**
   * Where the music is, for the devices that follow it: `step` starts in `in` seconds, with this
   * intensity from there on (`fade`: it fades out over so many seconds).
   */
  get position(): MusicPosition | null {
    const m = this.music;
    if (!m || !this.ctx) return null;
    return {
      step: m.step,
      in: m.next - this.ctx.currentTime + this.heard,
      intensity: this.intensity,
      ...(m.fading ? { fade: m.fading } : {}),
    };
  }

  /** Fades out what the track played so far (long notes, a riser) and gives the next one a fresh bus. */
  private cutTrack() {
    const c = this.ctx;
    const old = this.musicBus;
    if (!c || !old) return;
    old.gain.setTargetAtTime(0, c.currentTime, 0.02);
    setTimeout(() => old.disconnect(), 300);
    this.newTrackBus();
  }

  private newTrackBus() {
    const c = this.ctx!;
    this.musicBus = c.createGain();
    this.musicBus.connect(this.musicGain);
    const shaper = c.createWaveShaper();
    shaper.curve = this.driveCurve;
    shaper.oversample = '2x';
    const out = c.createGain();
    out.gain.value = DRIVE_OUT;
    shaper.connect(out).connect(this.musicBus);
    this.driveBus = shaper;
  }

  /**
   * The track bus with a long, dark hall behind it (the Nordic tracks): what plays here sounds dry
   * and with a reverb tail. Made on first use, one per track bus, so a skip cuts the tail as well.
   */
  get hall(): AudioNode {
    return this.reverb('hall', HALL_SEC, HALL_WET, HALL_PART);
  }

  /** The same with a small room (the jazz, lofi and puzzle tracks): a short, soft tail. */
  get room(): AudioNode {
    return this.reverb('room', ROOM_SEC, ROOM_WET);
  }

  /**
   * Convolving seconds of tail costs a slow TV PC more than all notes of a track together. So of a
   * long one only the first `part` is convolved; what comes after it is that part again – quieter,
   * darker and with the sides swapped, from a delay that feeds back. The feedback is low: no ringing
   * notes. (A short tail is convolved as a whole: there is little to save.)
   */
  private reverb(kind: 'hall' | 'room', sec: number, level: number, part = sec): AudioNode {
    const c = this.ctx!;
    const have = this.verbs[kind];
    if (have && have.of === this.musicBus) return have.input;
    const input = c.createGain();
    const verb = c.createConvolver();
    verb.buffer = this.irs[kind] ??= hallImpulse(c, sec, part);
    const fed = tailLevel(part / sec);
    const wet = c.createGain();
    // the browser levels an impulse response by its mean power: as loud as the whole tail was
    wet.gain.value = level * Math.sqrt((sec / part) * (1 - fed ** 2));
    const tail = c.createGain();
    if (part < sec) {
      const echo = c.createDelay(part);
      echo.delayTime.value = part;
      const damp = c.createBiquadFilter();
      damp.type = 'lowpass';
      damp.frequency.value = ECHO_DAMP;
      // no resonance at the cutoff (in dB)
      damp.Q.value = -3;
      const back = c.createGain();
      back.gain.value = fed;
      const sides = c.createChannelSplitter(2);
      const swapped = c.createChannelMerger(2);
      tail.connect(echo).connect(damp).connect(back).connect(sides);
      sides.connect(swapped, 0, 1);
      sides.connect(swapped, 1, 0);
      swapped.connect(tail);
    }
    input.connect(this.musicBus);
    input.connect(verb).connect(tail).connect(wet).connect(this.musicBus);
    this.verbs[kind] = { input, of: this.musicBus };
    return input;
  }

  schedule(m: Music) {
    const c = this.ctx;
    if (this.music !== m || !c) return;
    // the page was held up and the next step is already due: play on from now instead of
    // handing over the missed notes at once (a burst of notes, the track jumps)
    if (m.next < c.currentTime) m.next = c.currentTime + 0.02;
    const ahead = globalThis.document?.hidden ? MUSIC_AHEAD_HIDDEN : MUSIC_AHEAD;
    while (m.next < c.currentTime + ahead) {
      // the track is over, the TV says what comes next (if it doesn't, the track goes on)
      const over = m.follows && trackSteps(m) > 0 && m.step >= trackSteps(m);
      if (over && !m.then) {
        m.heldAt ??= m.next;
        if (c.currentTime < m.heldAt + 1.5) return;
      }
      if (m.then && m.step >= trackSteps(m)) {
        // the track that followMusic was waiting for: on with the next one, after a breath
        const { name, at } = m.then;
        m.then = m.heldAt = undefined;
        m.next += 0.35;
        m.name = name;
        m.list = PLAYLISTS[name] ?? null;
        m.track = undefined;
        m.song = m.list ? null : SONGS[name];
        m.step = 0;
        if (m.list) this.nextTrack(m);
        this.place(m, at, m.next - 0.3);
        this.emitTrack(true);
      }
      const bars = m.song?.bars ?? m.list?.bars ?? 0;
      if (m.list && m.list.bars > 0 && m.step >= bars * 16) {
        m.then = undefined;
        // a short breath between two tracks
        m.next += 0.35;
        this.nextTrack(m);
        this.emitTrack(true);
      }
      const song = m.song!;
      const d = 60 / song.bpm(this.intensity) / 4;
      // muted: the track runs on (the phones play along with it), without notes
      if (!this.silent) song.step(this, m.step, m.next, this.intensity, d);
      m.next += d;
      m.step++;
    }
  }

  /**
   * Stops the music and cuts what it played so far: long notes (the Nordic drones last minutes)
   * must not ring on under the music that comes next.
   */
  stopMusic(keepWanted = false) {
    const was = this.wanted;
    if (!keepWanted) this.wanted = this.following = null;
    if (!this.music) {
      if (was !== this.wanted) this.emitTrack();
      return;
    }
    this.music.stop?.();
    this.music = null;
    this.cutTrack();
    this.emitTrack();
  }

  fadeOutMusic(sec = 0.6) {
    const c = this.ctx;
    // nothing plays (yet): it isn't wanted any more either
    if (!this.music || !c) return this.stopMusic();
    const m = this.music;
    const t = c.currentTime;
    m.fading = sec;
    for (const fn of this.moodListeners) fn();
    this.musicGain.gain.setTargetAtTime(0.0001, t, sec / 4);
    setTimeout(() => {
      // stopMusic cuts the long notes: they must not come back with the volume
      if (this.music === m) this.stopMusic();
      this.musicGain.gain.cancelScheduledValues(c.currentTime);
      this.musicGain.gain.setValueAtTime(this.musicVol, c.currentTime);
    }, sec * 1000);
    this.wanted = null;
  }

  /** Turns the music down while somebody talks (the AI moderator) – and back up. */
  duck(on: boolean, level = 0.25) {
    const c = this.ctx;
    if (!c || !this.music) return;
    this.musicGain.gain.cancelScheduledValues(c.currentTime);
    this.musicGain.gain.setTargetAtTime(
      on ? this.musicVol * level : this.musicVol,
      c.currentTime,
      0.15,
    );
  }

  /** Plays speech (MP3 or WAV of the AI moderator) past the chiptune filter; the music ducks. Resolves when done. */
  async playVoice(mp3: ArrayBuffer, duck = 0.25): Promise<void> {
    const c = this.ctx;
    if (!c || c.state !== 'running') {
      // audio not unlocked yet: try a plain <audio> (may be blocked by autoplay rules)
      const el = new Audio(
        URL.createObjectURL(
          new Blob([mp3], {
            type: new TextDecoder().decode(mp3.slice(0, 4)) === 'RIFF' ? 'audio/wav' : 'audio/mpeg',
          }),
        ),
      );
      await new Promise<void>((res) => {
        el.onended = () => res();
        el.onerror = () => res();
        el.play().catch(() => res());
      });
      URL.revokeObjectURL(el.src);
      return;
    }
    const buf = await c.decodeAudioData(mp3);
    const src = c.createBufferSource();
    src.buffer = buf;
    const g = c.createGain();
    g.gain.value = VOICE_VOL;
    src.connect(g).connect(c.destination);
    this.duck(true, duck);
    try {
      await new Promise<void>((res) => {
        src.onended = () => res();
        src.start();
      });
    } finally {
      this.duck(false);
    }
  }

  // ----------------------------------------------------------- one engine for two pages

  /**
   * This device makes the lobby's music: the host screen in the page starts and stops it (a TV has
   * no such page around it). Else the page plays what the lobby's TV plays (followMusic) and the
   * host screen's music calls do nothing – until the TV goes and this device takes over: what the
   * host screen asked for last starts then.
   */
  get leads() {
    return this.leading;
  }
  set leads(on: boolean) {
    if (on === this.leading) return;
    this.leading = on;
    if (on) this.guest?.takeOver();
    else if (this.guest) this.setExternalTrack(null);
  }
  private leading = false;
  private guest: { view: Chip; leave: () => void; takeOver: () => void } | null = null;

  /**
   * This engine for the host screen in a frame of the page (`?embed`, see tvview.ts): one engine,
   * one volume, one music – never two copies that play side by side. Its music only counts while
   * this device `leads`, its named sound effects too (else they come from the TV, `relayed`).
   * What it overrides or subscribes to (relaySfx, onTrackChange …) stays with it and ends when the
   * frame goes or loads another page.
   */
  shareWith(win: Window, relayed: readonly string[]): Chip {
    this.guest?.leave();
    const own = new Map<PropertyKey, unknown>();
    const offs: (() => void)[] = [];
    /** the last music the host screen asked for, also while another device leads */
    const asked: { name: string | null; intensity: number; external: string | null } = {
      name: null,
      intensity: 0,
      external: null,
    };
    const note = (k: PropertyKey, [x]: unknown[]) => {
      if (k === 'playMusic' || k === 'switchMusic') asked.name = x as string;
      else if (k === 'stopMusic' || k === 'fadeOutMusic') asked.name = null;
      else if (k === 'setIntensity') asked.intensity = x as number;
      else if (k === 'setExternalTrack') asked.external = x as string | null;
    };
    const musical = new Set<PropertyKey>([
      'playMusic',
      'switchMusic',
      'stopMusic',
      'fadeOutMusic',
      'nextRound',
      'skipTrack',
      'setIntensity',
      'setExternalTrack',
      ...relayed,
    ]);
    for (const k of ['onTrackChange', 'onVolumeChange', 'onMoodChange'] as const)
      own.set(k, (fn: () => void) => {
        const off = this[k](fn);
        offs.push(off);
        return off;
      });
    const view: Chip = new Proxy(this, {
      get: (chip, k) => {
        if (own.has(k)) return own.get(k);
        const v = Reflect.get(chip, k, chip);
        if (typeof v !== 'function') return v;
        // relaySfx overrides methods of what it is called on: this view, not the page's engine
        const bound = v.bind(k === 'relaySfx' ? view : chip);
        const fn = musical.has(k)
          ? (...a: unknown[]) => {
              note(k, a);
              return chip.leads ? bound(...a) : undefined;
            }
          : bound;
        own.set(k, fn);
        return fn;
      },
      set: (chip, k, v) =>
        typeof v === 'function' ? !!own.set(k, v) : Reflect.set(chip, k, v, chip),
      deleteProperty: (_chip, k) => own.delete(k) || true,
    });
    const leave = () => {
      if (this.guest?.view !== view) return;
      this.guest = null;
      for (const off of offs) off();
      // what the host screen started goes with it
      if (this.leads) {
        this.setExternalTrack(null);
        this.stopMusic();
      }
    };
    const takeOver = () => {
      this.setIntensity(asked.intensity);
      if (asked.external) this.setExternalTrack(asked.external);
      if (asked.name) this.playMusic(asked.name);
    };
    this.guest = { view, leave, takeOver };
    win.addEventListener('pagehide', leave);
    return view;
  }

  setIntensity(x: number) {
    const was = this.intensity;
    this.intensity = Math.max(0, Math.min(1, x));
    if (this.intensity !== was) for (const fn of this.moodListeners) fn();
  }

  /** Subscribes to the intensity changing and the music fading out; returns the unsubscribe function. */
  onMoodChange(fn: () => void) {
    this.moodListeners.add(fn);
    return () => {
      this.moodListeners.delete(fn);
    };
  }

  // ---------------------------------------------------------------- sfx

  /**
   * Calls `fn(name, args)` whenever one of the named sound effects is played (before it plays,
   * muted or not) – the TV passes them on to the phones. Only number and boolean arguments
   * are passed on (booleans as 0 / 1). Returns the function that stops it.
   */
  relaySfx(names: readonly string[], fn: (name: string, args: number[]) => void): () => void {
    const self = this as unknown as Record<string, (...a: unknown[]) => unknown>;
    const originals = new Map<string, (...a: unknown[]) => unknown>();
    for (const name of names) {
      const orig = self[name];
      if (typeof orig !== 'function' || Object.hasOwn(this, name)) continue;
      originals.set(name, orig);
      self[name] = (...a: unknown[]) => {
        const args = a
          .slice(0, 2)
          .filter((x) => typeof x === 'number' || typeof x === 'boolean')
          .map(Number);
        fn(name, args);
        return orig.apply(this, a);
      };
    }
    return () => {
      for (const name of originals.keys()) delete self[name];
    };
  }

  /** Plays a sound effect another screen passed on (relaySfx) – unknown names do nothing. */
  playSfx(names: readonly string[], name: string, args: readonly number[] = []) {
    if (!names.includes(name)) return;
    const f = (this as unknown as Record<string, unknown>)[name];
    if (typeof f !== 'function') return;
    const nums = args.slice(0, 2).map((x) => (Number.isFinite(x) ? x : 0));
    (f as (...a: unknown[]) => unknown).apply(this, nums);
  }

  seq(
    notes: number[],
    {
      step = 0.07,
      wave = 'square',
      vol = 0.15,
      dur = null,
    }: { step?: number; wave?: OscillatorType | 'pulse'; vol?: number; dur?: number | null } = {},
  ) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + 0.01;
    notes.forEach(
      (n, i) =>
        n &&
        this.tone({
          freq: midi(n),
          t: t0 + i * step,
          dur: dur || step * 1.2,
          wave: wave === 'pulse' ? this.pulse25 : wave,
          vol,
        }),
    );
  }

  blip() {
    this.seq([84], { step: 0.05, vol: 0.08 });
  }
  click() {
    this.seq([79], { step: 0.03, vol: 0.06 });
  }
  join() {
    this.seq([72, 76, 79, 84], { step: 0.06, wave: 'pulse', vol: 0.14 });
  }
  submit() {
    if (this.ctx) this.tone({ freq: 660, slide: 1320, dur: 0.1, vol: 0.1, wave: this.pulse25 });
  }
  tick(urgent = false) {
    if (this.ctx)
      this.tone({
        freq: urgent ? 1760 : 1320,
        dur: 0.035,
        vol: urgent ? 0.09 : 0.05,
        wave: 'square',
      });
  }
  ding() {
    this.seq([88, 93], { step: 0.09, wave: 'pulse', vol: 0.14, dur: 0.4 });
  }
  coin() {
    this.seq([83, 88], { step: 0.07, vol: 0.12, dur: 0.25 });
  }
  achievement() {
    this.seq([72, 76, 79, 84, 88, 91, 96], { step: 0.045, wave: 'pulse', vol: 0.11 });
  }

  pop() {
    const now = performance.now();
    if (!this.ctx || now - this.lastPop < 70) return;
    this.lastPop = now;
    this.tone({
      freq: 900 + Math.random() * 600,
      slide: 1800 + Math.random() * 400,
      dur: 0.06,
      vol: 0.035,
      wave: this.pulse12,
    });
  }

  buzzer() {
    if (!this.ctx) return;
    this.tone({ freq: 98, dur: 0.6, vol: 0.18, wave: 'sawtooth' });
    this.tone({ freq: 104, dur: 0.6, vol: 0.12, wave: 'square' });
  }

  drumroll(sec = 1.6) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime;
    for (let x = 0; x < sec; x += 0.045)
      this.noise({ t: t0 + x, dur: 0.04, vol: 0.04 + 0.14 * (x / sec), hp: 900 });
    this.noise({ t: t0 + sec, dur: 0.7, vol: 0.22, hp: 4000 });
    this.kick(t0 + sec, 0.7);
  }

  fanfare() {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + 0.02;
    const notes = [
      [67, 0],
      [67, 0.12],
      [67, 0.24],
      [72, 0.36],
      [0, 0],
      [76, 0.72],
      [79, 0.96],
    ];
    for (const [n, at] of notes)
      if (n) this.tone({ freq: midi(n), t: t0 + at, dur: 0.22, wave: this.pulse25, vol: 0.15 });
    for (const n of [72, 76, 79, 84])
      this.tone({
        freq: midi(n),
        t: t0 + 1.2,
        dur: 1.4,
        wave: n === 84 ? this.pulse25 : 'square',
        vol: 0.07,
        vibrato: true,
      });
    this.tone({ freq: midi(48), t: t0 + 1.2, dur: 1.4, wave: 'triangle', vol: 0.35 });
    this.noise({ t: t0 + 1.2, dur: 1, vol: 0.15, hp: 5000 });
  }

  sad() {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + 0.02;
    [67, 66, 65].forEach((n, i) =>
      this.tone({ freq: midi(n), t: t0 + i * 0.42, dur: 0.38, wave: this.pulse25, vol: 0.12 }),
    );
    this.tone({
      freq: midi(64),
      slide: midi(62),
      t: t0 + 1.26,
      dur: 1.1,
      wave: this.pulse25,
      vol: 0.12,
      vibrato: true,
    });
  }

  chips(n = 3) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime;
    for (let i = 0; i < n; i++) {
      const t = t0 + i * 0.045 + Math.random() * 0.02;
      this.tone({ freq: 2400 + Math.random() * 900, t, dur: 0.03, vol: 0.05, wave: 'square' });
      this.noise({ t, dur: 0.03, vol: 0.06, hp: 5000 });
    }
  }

  /**
   * "Cashing in": coins pouring onto a pile of coins. The bigger the win (in big blinds), the
   * longer it pours (0.7 … 4.5 s); it starts thin, gets dense, trickles out and ends with a ka-ching.
   */
  cashIn(amount: number, unit = 1): number {
    if (!this.ctx) return 0;
    const sec = Math.max(
      0.7,
      Math.min(4.5, 0.6 + Math.log2(Math.max(1, amount / Math.max(1, unit))) * 0.45),
    );
    const t0 = this.ctx.currentTime + 0.02;
    let t = 0;
    while (t < sec) {
      const p = t / sec;
      // density: ramps up quickly, stays, then trickles out
      const gap =
        0.018 +
        0.09 * (p < 0.15 ? 1 - p / 0.15 : p > 0.8 ? (p - 0.8) / 0.2 : 0) +
        Math.random() * 0.025;
      const at = t0 + t;
      const pitch = 2000 + Math.random() * 1600 - p * 400;
      // a coin: short bright ping + metallic click, sometimes a second bounce
      this.tone({
        freq: pitch,
        t: at,
        dur: 0.045,
        vol: 0.035 + Math.random() * 0.02,
        wave: 'square',
      });
      this.tone({ freq: pitch * 1.5, t: at + 0.004, dur: 0.03, vol: 0.015, wave: 'triangle' });
      this.noise({ t: at, dur: 0.02, vol: 0.04, hp: 6000 });
      if (Math.random() < 0.35)
        this.tone({ freq: pitch * 0.94, t: at + 0.05, dur: 0.025, vol: 0.018, wave: 'square' });
      // the pile rustles underneath
      if (Math.random() < 0.3) this.noise({ t: at, dur: 0.06, vol: 0.025, hp: 3000, lp: 9000 });
      t += gap;
    }
    // ka-ching
    this.tone({ freq: midi(91), t: t0 + sec + 0.05, dur: 0.12, vol: 0.09, wave: this.pulse25 });
    this.tone({ freq: midi(96), t: t0 + sec + 0.14, dur: 0.45, vol: 0.09, wave: this.pulse25 });
    return sec;
  }

  /** A dull, heavy thud: something soft hits the ground (a low sine drop plus a muffled bump). */
  thud() {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime;
    this.tone({ freq: 110, slide: 40, t: t0, dur: 0.22, vol: 0.45, wave: 'sine' });
    this.tone({ freq: 70, slide: 35, t: t0, dur: 0.3, vol: 0.25, wave: 'triangle' });
    this.noise({ t: t0, dur: 0.08, vol: 0.18, hp: 30, lp: 400 });
  }

  knock() {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime;
    [0, 0.12].forEach((d) =>
      this.tone({ freq: 180, slide: 90, t: t0 + d, dur: 0.07, vol: 0.3, wave: 'triangle' }),
    );
  }

  flip() {
    if (!this.ctx) return;
    this.noise({ dur: 0.12, vol: 0.1, hp: 3000 });
    this.seq([0, 0, 81, 86], { step: 0.05, wave: 'pulse', vol: 0.1 });
  }

  alarm() {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime;
    for (let i = 0; i < 4; i++)
      this.tone({
        freq: i % 2 ? 660 : 880,
        t: t0 + i * 0.12,
        dur: 0.11,
        vol: 0.09,
        wave: 'square',
      });
  }

  whoosh() {
    if (!this.ctx) return;
    this.noise({ dur: 0.35, vol: 0.12, hp: 2500 });
  }
}

/**
 * The page's engine. The host screen in the player page (`?embed`) has none of its own: it uses the
 * one of the page around it.
 */
export const audio: Chip = enclosing() ?? new Chip();

/** A page that shows the host screen in a frame lends it its engine (see Chip.shareWith). */
declare global {
  interface Window {
    psAudio?: (frame: Window) => Chip;
  }
}
function enclosing(): Chip | null {
  if (typeof window === 'undefined' || !window.parent || window.parent === window) return null;
  try {
    return window.parent.psAudio?.(window) ?? null;
  } catch {
    return null; // a page of another origin around us
  }
}
