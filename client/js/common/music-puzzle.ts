/**
 * Smooth thinking music for the calm board and puzzle games (Mühle, Pärchenjagd, Kritzeln …):
 * five jazz tracks (a combo with Rhodes, upright bass, brushes and a horn or vibes), five lofi beats
 * (dusty drums, a wobbly Rhodes, vinyl crackle) and five puzzle-café tunes (accordion, pizzicato,
 * clarinet, celesta and a woodblock clock – the mood of an old-town mystery adventure).
 *
 * Every track is written out bar by bar with chord symbols ('Dm9 G13 | Cmaj9') and melodies as text
 * (see phrase), and plays the same whatever the intensity.
 */
import type { Synth as Chip } from './audio/synth.ts';
import type { Song } from './audio/songs.ts';

const midi = (m: number) => 440 * 2 ** ((m - 69) / 12);

// ------------------------------------------------------------------ voices

type Voice = (a: Chip, n: number, t: number, dur: number, v: number) => void;

const VOICES = {
  /** an electric piano: a sine tine with a short bell on top and a soft chorused body */
  rhodes(a, n, t, dur, v) {
    const freq = midi(n);
    const len = dur + 0.35;
    const bus = a.room;
    a.synth({
      freq,
      t,
      dur: len,
      wave: 'sine',
      attack: 0.005,
      hold: 0.25,
      cutoff: 5000,
      vol: 0.085 * v,
      bus,
    });
    a.synth({
      freq: freq * 2,
      t,
      dur: 0.3,
      wave: 'sine',
      attack: 0.002,
      hold: 0,
      cutoff: 8000,
      vol: 0.022 * v,
      bus,
    });
    a.synth({
      freq,
      t,
      dur: len,
      wave: 'triangle',
      detune: 6,
      attack: 0.006,
      hold: 0.25,
      cutoff: 1600,
      vol: 0.04 * v,
      bus,
    });
  },
  /** the same, darker and with a slow tape wobble (lofi) */
  dusty(a, n, t, dur, v) {
    const freq = midi(n);
    const len = dur + 0.5;
    const bus = a.room;
    a.synth({
      freq,
      t,
      dur: len,
      wave: 'sine',
      attack: 0.012,
      hold: 0.3,
      cutoff: 3000,
      vibrato: 7,
      vol: 0.068 * v,
      bus,
    });
    a.synth({
      freq,
      t,
      dur: len,
      wave: 'triangle',
      detune: 9,
      attack: 0.012,
      hold: 0.3,
      cutoff: 900,
      vibrato: 7,
      vol: 0.04 * v,
      bus,
    });
  },
  /** a vibraphone: a sine that rings, its high partial and a soft mallet */
  vibes(a, n, t, dur, v) {
    const freq = midi(n);
    const bus = a.room;
    a.synth({
      freq,
      t,
      dur: Math.max(dur, 1.4) + 0.3,
      wave: 'sine',
      attack: 0.003,
      hold: 0.1,
      cutoff: 6000,
      vibrato: 4,
      vol: 0.1 * v,
      bus,
    });
    a.synth({
      freq: freq * 4,
      t,
      dur: 0.3,
      wave: 'sine',
      attack: 0.002,
      hold: 0,
      cutoff: 12000,
      vol: 0.018 * v,
      bus,
    });
    a.noise({ t, dur: 0.012, vol: 0.012 * v, hp: 2500, bus });
  },
  /** a celesta / music box: high, short and glassy */
  celesta(a, n, t, _dur, v) {
    const freq = midi(n);
    const bus = a.room;
    a.synth({
      freq,
      t,
      dur: 1.2,
      wave: 'sine',
      attack: 0.002,
      hold: 0,
      cutoff: 9000,
      vol: 0.075 * v,
      bus,
    });
    a.synth({
      freq: freq * 2,
      t,
      dur: 0.5,
      wave: 'triangle',
      attack: 0.002,
      hold: 0,
      cutoff: 9000,
      vol: 0.02 * v,
      bus,
    });
    a.synth({
      freq: freq * 5.02,
      t,
      dur: 0.12,
      wave: 'sine',
      attack: 0.001,
      hold: 0,
      cutoff: 12000,
      vol: 0.01 * v,
      bus,
    });
  },
  /** a breathy tenor sax: scoops into the note, opens up a little, vibrato on long notes */
  sax(a, n, t, dur, v) {
    const freq = midi(n);
    a.synth({
      freq,
      from: freq * 0.965,
      glide: 0.07,
      t,
      dur: dur + 0.08,
      attack: 0.045,
      hold: 0.7,
      detune: 4,
      cutoff: 1200,
      cutoffEnd: 1700,
      q: 2,
      vibrato: dur > 0.5 ? 14 : 0,
      vol: 0.07 * v,
      bus: a.room,
    });
    a.noise({ t, dur: 0.06, vol: 0.008 * v, hp: 2500, bus: a.room });
  },
  /** a trumpet with a harmon mute: thin and nasal */
  mute(a, n, t, dur, v) {
    const freq = midi(n);
    a.synth({
      freq,
      from: freq * 0.98,
      glide: 0.04,
      t,
      dur: dur + 0.06,
      attack: 0.025,
      hold: 0.7,
      detune: 3,
      cutoff: 2400,
      q: 5,
      vibrato: dur > 0.5 ? 9 : 0,
      vol: 0.042 * v,
      bus: a.room,
    });
  },
  /** a soft flute with a breath at the start */
  flute(a, n, t, dur, v) {
    a.synth({
      freq: midi(n),
      t,
      dur: dur + 0.12,
      attack: 0.06,
      hold: 0.75,
      wave: 'triangle',
      cutoff: 4000,
      vibrato: dur > 0.4 ? 12 : 0,
      vol: 0.13 * v,
      bus: a.room,
    });
    a.noise({ t, dur: 0.1, vol: 0.012 * v, hp: 2000, bus: a.room });
  },
  /** a clarinet: the hollow square wave, gently filtered */
  clarinet(a, n, t, dur, v) {
    const freq = midi(n);
    a.synth({
      freq,
      from: freq * 0.995,
      glide: 0.05,
      t,
      dur: dur + 0.08,
      wave: 'square',
      attack: 0.04,
      hold: 0.75,
      cutoff: 1800,
      cutoffEnd: 1400,
      q: 0.8,
      vibrato: dur > 0.5 ? 6 : 0,
      vol: 0.066 * v,
      bus: a.room,
    });
  },
  /** a solo violin */
  violin(a, n, t, dur, v) {
    a.synth({
      freq: midi(n),
      t,
      dur: dur + 0.12,
      attack: 0.09,
      hold: 0.78,
      detune: 6,
      cutoff: 2800,
      q: 1.8,
      vibrato: dur > 0.4 ? 16 : 0,
      vol: 0.07 * v,
      bus: a.room,
    });
  },
  /** a musette accordion: three reeds a little apart, so it beats */
  accordion(a, n, t, dur, v) {
    a.synth({
      freq: midi(n),
      t,
      dur: dur + 0.06,
      wave: a.pulse25,
      attack: 0.035,
      hold: 0.85,
      detune: 11,
      voices: 3,
      cutoff: 2600,
      q: 0.7,
      vol: 0.072 * v,
      bus: a.room,
    });
  },
  /** plucked strings */
  pizz(a, n, t, _dur, v) {
    a.synth({
      freq: midi(n),
      t,
      dur: 0.45,
      attack: 0.002,
      hold: 0,
      detune: 7,
      cutoff: 2400,
      cutoffEnd: 300,
      q: 1.3,
      vol: 0.11 * v,
      bus: a.room,
    });
  },
  /** a harpsichord: bright, quickly darker, an octave on top */
  harpsi(a, n, t, _dur, v) {
    const freq = midi(n);
    a.synth({
      freq,
      t,
      dur: 1,
      wave: a.pulse25,
      attack: 0.001,
      hold: 0,
      cutoff: 5500,
      cutoffEnd: 1200,
      q: 0.8,
      vol: 0.058 * v,
      bus: a.room,
    });
    a.synth({
      freq: freq * 2,
      t,
      dur: 0.6,
      wave: a.pulse12,
      attack: 0.001,
      hold: 0,
      cutoff: 7000,
      cutoffEnd: 1500,
      vol: 0.018 * v,
      bus: a.room,
    });
  },
  /** a nylon guitar */
  nylon(a, n, t, _dur, v) {
    const freq = midi(n);
    a.synth({
      freq,
      t,
      dur: 1.4,
      attack: 0.002,
      hold: 0,
      cutoff: 2800,
      cutoffEnd: 380,
      q: 1.2,
      vol: 0.07 * v,
      bus: a.room,
    });
    a.synth({
      freq,
      t,
      dur: 1.2,
      wave: 'triangle',
      attack: 0.002,
      hold: 0,
      cutoff: 1200,
      vol: 0.05 * v,
      bus: a.room,
    });
  },
  /** soft strings, held */
  strings(a, n, t, dur, v) {
    a.synth({
      freq: midi(n),
      t,
      dur: dur + 0.3,
      attack: Math.min(0.5, dur * 0.4),
      hold: 0.8,
      detune: 12,
      voices: 3,
      cutoff: 1100,
      q: 0.7,
      vol: 0.03 * v,
      bus: a.room,
    });
  },
  /** an upright bass: a round triangle and the pluck of the string */
  upright(a, n, t, dur, v) {
    const freq = midi(n);
    a.synth({
      freq,
      t,
      dur: Math.max(dur, 0.25) + 0.15,
      wave: 'triangle',
      attack: 0.005,
      hold: 0.35,
      cutoff: 900,
      cutoffEnd: 300,
      vol: 0.27 * v,
      bus: a.musicBus,
    });
    a.synth({
      freq,
      t,
      dur: 0.25,
      attack: 0.003,
      hold: 0,
      cutoff: 700,
      cutoffEnd: 200,
      q: 1.5,
      vol: 0.07 * v,
      bus: a.musicBus,
    });
  },
  /** a warm, long lofi bass */
  sub(a, n, t, dur, v) {
    a.synth({
      freq: midi(n),
      t,
      dur: dur + 0.1,
      wave: 'triangle',
      attack: 0.01,
      hold: 0.7,
      cutoff: 420,
      vol: 0.28 * v,
      bus: a.musicBus,
    });
  },
} satisfies Record<string, Voice>;
type VoiceName = keyof typeof VOICES;

// ------------------------------------------------------------------- drums

type Hit = (a: Chip, t: number, v: number) => void;

const DRUMS = {
  /** the dusty kick of a beat */
  kick(a, t, v) {
    a.synth({
      freq: 48,
      from: 130,
      glide: 0.05,
      t,
      dur: 0.35,
      wave: 'sine',
      attack: 0.002,
      hold: 0,
      cutoff: 400,
      vol: 0.42 * v,
      bus: a.musicBus,
    });
  },
  /** a jazz drummer feathering the bass drum */
  soft(a, t, v) {
    a.synth({
      freq: 55,
      from: 100,
      glide: 0.04,
      t,
      dur: 0.25,
      wave: 'sine',
      attack: 0.003,
      hold: 0,
      cutoff: 300,
      vol: 0.3 * v,
      bus: a.musicBus,
    });
  },
  snare(a, t, v) {
    a.noise({ t, dur: 0.17, vol: 0.1 * v, hp: 1400, bus: a.room });
    a.synth({
      freq: 185,
      from: 230,
      glide: 0.02,
      t,
      dur: 0.09,
      wave: 'triangle',
      attack: 0.001,
      hold: 0,
      cutoff: 2000,
      vol: 0.1 * v,
      bus: a.musicBus,
    });
  },
  rim(a, t, v) {
    a.synth({
      freq: 1700,
      t,
      dur: 0.04,
      wave: 'sine',
      attack: 0.001,
      hold: 0,
      cutoff: 8000,
      vol: 0.07 * v,
      bus: a.room,
    });
    a.noise({ t, dur: 0.025, vol: 0.04 * v, hp: 3500, bus: a.room });
  },
  hat(a, t, v) {
    a.noise({ t, dur: 0.045, vol: 0.035 * v, hp: 7500, bus: a.musicBus });
  },
  ride(a, t, v) {
    a.noise({ t, dur: 0.35, vol: 0.022 * v, hp: 6000, bus: a.room });
    for (const f of [3150, 4730])
      a.synth({
        freq: f,
        t,
        dur: 0.4,
        wave: 'square',
        attack: 0.001,
        hold: 0,
        cutoff: 9000,
        vol: 0.0035 * v,
        bus: a.room,
      });
  },
  /** the hi-hat pedal on 2 and 4 */
  pedal(a, t, v) {
    a.noise({ t, dur: 0.03, vol: 0.028 * v, hp: 5000, bus: a.musicBus });
  },
  /** a brush sweeping the snare */
  swish(a, t, v) {
    a.noise({ t, dur: 0.28, vol: 0.016 * v, hp: 2500, bus: a.room });
  },
  /** a brush slap on the snare */
  brush(a, t, v) {
    a.noise({ t, dur: 0.12, vol: 0.045 * v, hp: 1800, bus: a.room });
  },
  shaker(a, t, v) {
    a.noise({ t, dur: 0.05, vol: 0.02 * v, hp: 6500, bus: a.musicBus });
  },
  tamb(a, t, v) {
    a.noise({ t, dur: 0.14, vol: 0.03 * v, hp: 8000, bus: a.room });
  },
  /** the woodblock clock: tick … */
  tick(a, t, v) {
    a.synth({
      freq: 1250,
      t,
      dur: 0.07,
      wave: 'sine',
      attack: 0.001,
      hold: 0,
      cutoff: 8000,
      vol: 0.06 * v,
      bus: a.room,
    });
  },
  /** … and tock */
  tock(a, t, v) {
    a.synth({
      freq: 880,
      t,
      dur: 0.08,
      wave: 'sine',
      attack: 0.001,
      hold: 0,
      cutoff: 8000,
      vol: 0.06 * v,
      bus: a.room,
    });
  },
} satisfies Record<string, Hit>;
type DrumName = keyof typeof DRUMS;

/** A drum pattern: [step, drum, level] per bar, 16 or 12 steps (a bar of 3/4 or 6/8). */
type Pattern = [number, DrumName, number][];

const PATTERNS = {
  // jazz: the ride's "ding, ding-ga ding", the hi-hat on 2 and 4, brushes, a feathered kick
  brush: [
    [0, 'ride', 1],
    [4, 'ride', 0.8],
    [6, 'ride', 0.55],
    [8, 'ride', 1],
    [12, 'ride', 0.8],
    [14, 'ride', 0.55],
    [4, 'pedal', 1],
    [12, 'pedal', 1],
    [0, 'swish', 1],
    [4, 'swish', 0.8],
    [8, 'swish', 1],
    [12, 'swish', 0.8],
    [0, 'soft', 0.8],
    [8, 'soft', 0.6],
  ],
  // a ballad: only the brushes going round, the hat on 2 and 4
  ballad: [
    [0, 'swish', 1.2],
    [4, 'swish', 1],
    [8, 'swish', 1.2],
    [12, 'swish', 1],
    [4, 'pedal', 0.8],
    [12, 'pedal', 0.8],
    [4, 'brush', 0.5],
    [12, 'brush', 0.5],
    [0, 'soft', 0.5],
  ],
  // jazz waltz (3/4)
  waltz3: [
    [0, 'ride', 1],
    [4, 'ride', 0.75],
    [6, 'ride', 0.5],
    [8, 'ride', 0.8],
    [4, 'pedal', 0.9],
    [0, 'swish', 1],
    [4, 'swish', 0.8],
    [8, 'swish', 0.8],
    [0, 'soft', 0.7],
  ],
  // bossa nova: rim on the clave, shaker sixteenths, a soft kick
  bossa: [
    [0, 'rim', 0.9],
    [3, 'rim', 0.8],
    [6, 'rim', 0.9],
    [10, 'rim', 0.8],
    [12, 'rim', 0.8],
    [0, 'soft', 0.8],
    [6, 'soft', 0.5],
    [8, 'soft', 0.8],
    [14, 'soft', 0.5],
    ...[0, 2, 4, 6, 8, 10, 12, 14].map((s): [number, DrumName, number] => [s, 'shaker', 1]),
    ...[1, 3, 5, 7, 9, 11, 13, 15].map((s): [number, DrumName, number] => [s, 'shaker', 0.5]),
  ],
  // lofi boom bap
  boombap: [
    [0, 'kick', 1],
    [7, 'kick', 0.6],
    [10, 'kick', 0.9],
    [4, 'snare', 1],
    [12, 'snare', 1],
    ...[0, 2, 4, 6, 8, 10, 12, 14].map((s): [number, DrumName, number] => [
      s,
      'hat',
      s % 4 ? 0.6 : 1,
    ]),
    [15, 'hat', 0.35],
  ],
  // the same with a little fill (every fourth bar)
  boombapFill: [
    [0, 'kick', 1],
    [10, 'kick', 0.9],
    [11, 'kick', 0.5],
    [4, 'snare', 1],
    [12, 'snare', 1],
    [15, 'snare', 0.35],
    ...[0, 2, 4, 6, 8, 10, 12].map((s): [number, DrumName, number] => [s, 'hat', s % 4 ? 0.6 : 1]),
  ],
  // lofi, lighter: rim instead of snare
  lofiLight: [
    [0, 'kick', 0.9],
    [10, 'kick', 0.7],
    [4, 'rim', 0.9],
    [12, 'rim', 0.9],
    ...[0, 2, 4, 6, 8, 10, 12, 14].map((s): [number, DrumName, number] => [
      s,
      'hat',
      s % 4 ? 0.45 : 0.8,
    ]),
  ],
  // musette waltz (3/4): soft kick on one, tambourine on two and three
  musette: [
    [0, 'soft', 0.9],
    [4, 'tamb', 0.8],
    [8, 'tamb', 0.6],
    [2, 'shaker', 0.6],
    [6, 'shaker', 0.6],
    [10, 'shaker', 0.6],
  ],
  // a clock: tick-tock on the beats, shaker in between
  clock: [
    [0, 'tick', 1],
    [4, 'tock', 0.9],
    [8, 'tick', 1],
    [12, 'tock', 0.9],
    [0, 'soft', 0.5],
    [2, 'shaker', 0.7],
    [6, 'shaker', 0.6],
    [10, 'shaker', 0.7],
    [14, 'shaker', 0.6],
  ],
  // oom-pah in 2
  polka: [
    [0, 'soft', 0.9],
    [8, 'soft', 0.8],
    [4, 'tamb', 0.8],
    [12, 'tamb', 0.8],
    [2, 'shaker', 0.5],
    [6, 'shaker', 0.5],
    [10, 'shaker', 0.5],
    [14, 'shaker', 0.5],
  ],
  // 6/8: kick on one, rim on four, shaker on every eighth
  sixEight: [
    [0, 'soft', 0.8],
    [6, 'rim', 0.6],
    ...[0, 2, 4, 6, 8, 10].map((s): [number, DrumName, number] => [s, 'shaker', s % 6 ? 0.5 : 0.8]),
  ],
  // a slow mystery: a heartbeat of a kick, the woodblock far away
  mystery: [
    [0, 'soft', 0.8],
    [3, 'soft', 0.4],
    [10, 'tock', 0.4],
    ...[2, 6, 10, 14].map((s): [number, DrumName, number] => [s, 'shaker', 0.45]),
  ],
} satisfies Record<string, Pattern>;
type PatternName = keyof typeof PATTERNS;

// ------------------------------------------------------------------ harmony

const PITCH: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** 'F#4' → 66, 'Bb2' → 46 (C4 = 60) */
export function note(name: string): number {
  const m = /^([A-G])([#b]?)(\d)$/.exec(name);
  if (!m) throw new Error(`not a note: ${name}`);
  return 12 * (Number(m[3]) + 1) + PITCH[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}

const pitchClass = (name: string) =>
  (PITCH[name[0]] + (name[1] === '#' ? 1 : name[1] === 'b' ? -1 : 0) + 12) % 12;

/** chord qualities as intervals above the root */
const QUALITIES: Record<string, number[]> = {
  '': [0, 4, 7],
  m: [0, 3, 7],
  '6': [0, 4, 7, 9],
  m6: [0, 3, 7, 9],
  maj7: [0, 4, 7, 11],
  maj9: [0, 4, 7, 11, 14],
  '7': [0, 4, 7, 10],
  '9': [0, 4, 7, 10, 14],
  '13': [0, 4, 10, 14, 21],
  '7b9': [0, 4, 7, 10, 13],
  '7#9': [0, 4, 7, 10, 15],
  '7sus': [0, 5, 7, 10],
  m7: [0, 3, 7, 10],
  m9: [0, 3, 7, 10, 14],
  m7b5: [0, 3, 6, 10],
};

export interface Chord {
  /** pitch classes (0 = C) */
  root: number;
  bass: number;
  intervals: number[];
}

/** 'Dm9' 'G13' 'E7/G#' 'Bbm6' → a chord */
export function parseChord(sym: string): Chord {
  const m = /^([A-G][#b]?)([^/]*)(?:\/([A-G][#b]?))?$/.exec(sym);
  const intervals = m && QUALITIES[m[2]];
  if (!m || !intervals) throw new Error(`not a chord: ${sym}`);
  const root = pitchClass(m[1]);
  return { root, bass: m[3] ? pitchClass(m[3]) : root, intervals };
}

/**
 * A chart: bars split by '|', one or more chords per bar (sharing the bar evenly):
 * 'Fmaj7 | Am7 D7 | Gm7 C7'.
 */
export function parseChart(chart: string): Chord[][] {
  return chart.split('|').map((bar) => {
    const syms = bar.trim().split(/\s+/).filter(Boolean);
    if (!syms.length) throw new Error(`an empty bar in "${chart}"`);
    return syms.map(parseChord);
  });
}

/** pitch class `pc` in the octave [lo, lo + 12) */
const inOctave = (pc: number, lo: number) => lo + ((((pc - lo) % 12) + 12) % 12);

/** A close voicing for the comping instrument from `lo` up (rootless when there are 4+ tones). */
export function voicing(c: Chord, lo: number): number[] {
  const iv = c.intervals.length >= 4 ? c.intervals.slice(1) : c.intervals;
  return iv.map((i) => inOctave(c.root + i, lo)).sort((x, y) => x - y);
}

/** The chord from its root up (arpeggios): root, third, fifth … in order, root in [lo, lo + 12). */
function spread(c: Chord, lo: number): number[] {
  const r = inOctave(c.root, lo);
  return c.intervals.map((i) => r + i);
}

/** all chord tones within [lo, hi] */
function tonesIn(c: Chord, lo: number, hi: number): number[] {
  const pcs = new Set(c.intervals.map((i) => (c.root + i) % 12));
  const out: number[] = [];
  for (let n = lo; n <= hi; n++) if (pcs.has(n % 12)) out.push(n);
  return out;
}

const fifth = (c: Chord) => (c.intervals.includes(6) && !c.intervals.includes(7) ? 6 : 7);

/** the copy of pitch class `pc` within [lo, hi] nearest to `near` */
function nearest(pc: number, near: number, lo: number, hi: number): number {
  let best = inOctave(pc, lo);
  for (let n = best; n <= hi; n += 12) if (Math.abs(n - near) < Math.abs(best - near)) best = n;
  return best;
}

/**
 * A melody as text, one token per `unit` steps: a note ('D5', 'F#4', 'Bb3'), '-' holds the note
 * before, '.' rests; '|' is a bar line for the eye. Notes come back as [token, note, tokens long].
 */
export function phrase(text: string) {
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

/** A small seeded random generator: the "improvised" lines are the same every time. */
function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- arranger

/** Plays at one step: t = start (swing included), d = length of a 16th. */
type Cue = (a: Chip, t: number, d: number) => void;

type KeysStyle = 'hold' | 'pad' | 'comp' | 'bossa' | 'waltz' | 'offbeat' | 'oompah';
type BassStyle =
  'walk' | 'two' | 'bossa' | 'lofi' | 'waltz' | 'oompah' | 'pizz' | 'sixEight' | 'hold';

interface PartOptions {
  voice?: VoiceName;
  /** level */
  v?: number;
  /** the lowest note of the voicing / the bass range */
  lo?: number;
}

/** Writes a track bar by bar (bars count from 0, a bar has `meter` steps). */
interface Arranger {
  /** the comping instrument plays the chart from `bar` on */
  keys(bar: number, chart: string, style: KeysStyle, o?: PartOptions & { strum?: number }): void;
  bass(bar: number, chart: string, style: BassStyle, o?: PartOptions): void;
  /** a drum pattern for `bars` bars; `fill` every fourth bar if given */
  drums(
    bar: number,
    bars: number,
    pattern: PatternName,
    o?: { v?: number; fill?: PatternName },
  ): void;
  /** a melody (see phrase), `unit` steps per token (default 2, an eighth), `shift` semitones */
  play(
    bar: number,
    voice: VoiceName,
    text: string,
    o?: { v?: number; unit?: number; shift?: number },
  ): void;
  /** an "improvised" line over the chart: chord tones, stepwise, in phrases of two bars */
  solo(
    bar: number,
    chart: string,
    voice: VoiceName,
    o?: { v?: number; lo?: number; hi?: number; density?: number },
  ): void;
  /** chord tones by pattern (index into root, third, fifth …; -1 = rest), evenly over each bar */
  arp(
    bar: number,
    chart: string,
    voice: VoiceName,
    pattern: number[],
    o?: { v?: number; lo?: number },
  ): void;
  /** vinyl crackle and tape hiss */
  vinyl(bar: number, bars: number, v?: number): void;
}

interface TrackOptions {
  bpm: number;
  /** steps per bar: 16 (4/4), 12 (3/4 or 6/8) */
  meter?: 16 | 12;
  /** the off-beat eighth comes this many 16ths late (jazz swing ≈ 0.5) */
  swing8?: number;
  /** the off-beat sixteenths come this many 16ths late (lofi swing ≈ 0.25) */
  swing16?: number;
  /** random timing (in 16ths) and level, like a person playing */
  loose?: number;
  seed: number;
}

/** A track: `write` arranges it and returns its length in bars. */
function track(o: TrackOptions, write: (b: Arranger) => number): Song {
  const { bpm, meter: S = 16, swing8 = 0, swing16 = 0, loose = 0.06, seed } = o;
  const cues: { off: number; cue: Cue }[][] = [];
  const rnd = seeded(seed);
  const late = (step: number) => {
    const p = step % 4;
    return p === 0 ? 0 : p === 2 ? swing8 : swing16 + swing8 / 3;
  };
  /** a cue at a step, swung and a little loose */
  const at = (step: number, cue: Cue) => {
    const s = Math.round(step);
    if (!(s >= 0)) throw new Error(`track: step ${s}`);
    (cues[s] ??= []).push({ off: late(s) + (rnd() - 0.5) * loose, cue });
  };
  /** a note of a voice */
  const play = (step: number, voice: VoiceName, n: number, steps: number, v: number) => {
    const fn = VOICES[voice] as Voice;
    const lvl = v * (1 - loose + 2 * loose * rnd());
    at(step, (a, t, d) => fn(a, n, t, steps * d, lvl));
  };

  /** the chords of a chart with their steps (from the start of the chart) */
  const spans = (chart: string) => {
    const out: { from: number; len: number; c: Chord }[] = [];
    parseChart(chart).forEach((cs, k) => {
      const len = S / cs.length;
      cs.forEach((c, j) => out.push({ from: k * S + j * len, len, c }));
    });
    return out;
  };
  const chordAt = (sp: ReturnType<typeof spans>, x: number) =>
    sp.find((p) => x >= p.from && x < p.from + p.len) ?? sp[0];

  const RHYTHMS: Partial<Record<KeysStyle, [number, number, number][][]>> = {
    // [step, length, level] – four comping figures for a bar of 4/4, in turn
    comp: [
      [
        [0, 4, 0.9],
        [6, 2, 0.75],
        [10, 4, 0.8],
      ],
      [
        [2, 3, 0.8],
        [8, 2, 0.85],
        [14, 2, 0.7],
      ],
      [
        [0, 6, 0.9],
        [10, 3, 0.75],
      ],
      [
        [6, 4, 0.8],
        [12, 4, 0.85],
      ],
    ],
    bossa: [
      [
        [0, 2, 0.9],
        [3, 2, 0.7],
        [6, 3, 0.8],
        [10, 2, 0.7],
        [12, 3, 0.8],
      ],
      [
        [2, 2, 0.75],
        [6, 2, 0.8],
        [8, 3, 0.85],
        [12, 2, 0.7],
        [14, 2, 0.7],
      ],
    ],
    waltz: [
      [
        [4, 2, 0.8],
        [8, 2, 0.65],
      ],
    ],
    offbeat: [
      [
        [2, 1.5, 0.8],
        [6, 1.5, 0.65],
        [10, 1.5, 0.8],
        [14, 1.5, 0.65],
      ],
    ],
    oompah: [
      [
        [4, 2, 0.8],
        [12, 2, 0.75],
      ],
    ],
  };

  const bars = write({
    keys(bar, chart, style, { voice = 'rhodes', v = 1, lo = 52, strum = 0 } = {}) {
      const sp = spans(chart);
      const hits: [number, number, number][] = [];
      const figures = RHYTHMS[style];
      if (figures)
        for (let k = 0; k < parseChart(chart).length; k++)
          for (const [x, len, lvl] of figures[(bar + k) % figures.length])
            hits.push([k * S + x, len, lvl]);
      else
        for (const p of sp) {
          hits.push([p.from, p.len, 1]);
          // lofi: the chord again, softer, before the next one
          if (style === 'pad' && p.len === 16) hits.push([p.from + 10, 6, 0.55]);
        }
      for (const [x, len, lvl] of hits) {
        const notes = voicing(chordAt(sp, x).c, lo);
        for (const n of notes)
          play(bar * S + x, voice, n, len, (v * lvl * 0.62) / Math.sqrt(notes.length / 3));
        if (strum) {
          // a strummed chord: each note a little later
          const last = cues[Math.round(bar * S + x)];
          last.slice(-notes.length).forEach((c, j) => (c.off += j * strum));
        }
      }
    },

    bass(bar, chart, style, { voice = 'upright', v = 1, lo = 36 } = {}) {
      const sp = spans(chart);
      const end = sp.at(-1)!.from + sp.at(-1)!.len;
      const hi = lo + 16;
      const at0 = bar * S;
      const root = (x: number) => chordAt(sp, x).c.bass;
      const starts = (x: number) => x >= end || sp.some((p) => p.from === x);
      const note = (x: number, n: number, len: number, lvl = 1) =>
        play(at0 + x, voice, n, len, v * lvl);
      if (style === 'walk') {
        // a walking line in quarters: the root when the chord comes, a chromatic step into the
        // next one, chord tones in between
        let prev = inOctave(root(0), lo);
        for (let x = 0; x < end; x += 4) {
          const { c, from } = chordAt(sp, x);
          let n: number;
          if (x === from) n = nearest(c.bass, prev, lo, hi);
          else if (starts(x + 4)) {
            const next = chordAt(sp, (x + 4) % end).c;
            const target = nearest(next.bass, prev, lo + 1, hi - 1);
            n =
              rnd() < 0.7
                ? target + (target > prev ? -1 : 1)
                : nearest(next.bass + 7, prev, lo, hi);
          } else {
            const near = tonesIn(c, lo, hi).filter((m) => m !== prev && Math.abs(m - prev) <= 5);
            n = near.length
              ? near[Math.floor(rnd() * near.length)]
              : nearest(c.root + 7, prev, lo, hi);
          }
          note(x, n, 3.7, x % 8 === 0 ? 1 : 0.85);
          prev = n;
        }
      } else if (style === 'hold') {
        for (const p of sp) note(p.from, inOctave(p.c.bass, lo), p.len);
      } else if (style === 'lofi') {
        for (const p of sp) {
          const r = inOctave(p.c.bass, lo);
          note(p.from, r, Math.min(p.len - 1, 7));
          if (p.len === 16) {
            note(p.from + 10, r, 3, 0.8);
            note(p.from + 14, r + 12, 1.5, 0.55);
          }
        }
      } else {
        // fixed figures: [step, interval (0 root, 5 fifth, 12 octave), length, level]
        const figure: Record<string, [number, number, number, number][]> = {
          two: [
            [0, 0, 7, 1],
            [8, 5, 7, 0.85],
          ],
          bossa: [
            [0, 0, 5, 1],
            [6, 5, 2, 0.8],
            [8, 0, 5, 0.95],
            [14, 5, 2, 0.8],
          ],
          oompah: [
            [0, 0, 3, 1],
            [8, 5, 3, 0.9],
          ],
          pizz: [
            [0, 0, 1.5, 1],
            [4, 5, 1.5, 0.8],
            [8, 12, 1.5, 0.9],
            [12, 5, 1.5, 0.8],
          ],
          sixEight: [
            [0, 0, 5, 1],
            [6, 5, 5, 0.8],
          ],
          waltz: [[0, 0, 4, 1]],
        };
        for (let k = 0; k * S < end; k++)
          for (const [x, iv, len, lvl] of figure[style]) {
            const step = k * S + x;
            const { c, from } = chordAt(sp, step);
            // a new chord starts on its root; the waltz alternates root and fifth bar by bar
            let i = iv === 5 && step !== from ? fifth(c) : iv === 12 ? 12 : 0;
            if (style === 'waltz' && (bar + k) % 2 && from !== step) i = fifth(c);
            note(step, inOctave(c.bass, lo) + i, len, lvl);
          }
      }
    },

    drums(bar, bars, pattern, { v = 1, fill } = {}) {
      for (let k = 0; k < bars; k++) {
        const pat = fill && k % 4 === 3 ? PATTERNS[fill] : PATTERNS[pattern];
        for (const [x, drum, lvl] of pat as Pattern) {
          const l = v * lvl * (1 - loose + 2 * loose * rnd());
          at((bar + k) * S + x, (a, t) => DRUMS[drum](a, t, l));
        }
      }
    },

    play(bar, voice, text, { v = 1, unit = 2, shift = 0 } = {}) {
      const { notes, tokens } = phrase(text);
      if ((tokens * unit) % S) throw new Error(`track: a melody of ${tokens} tokens ends mid-bar`);
      for (const [tok, n, len] of notes)
        play(bar * S + tok * unit, voice, n + shift, len * unit, v);
    },

    solo(bar, chart, voice, { v = 1, lo = 65, hi = 81, density = 0.7 } = {}) {
      const sp = spans(chart);
      const end = sp.at(-1)!.from + sp.at(-1)!.len;
      let prev = Math.round((lo + hi) / 2);
      let dir = 1;
      for (let x = 0; x < end; x += 2) {
        // two-bar phrases that breathe at the end
        const inPhrase = x % (2 * S);
        if (inPhrase >= 2 * S - 4 || rnd() > density) continue;
        const { c } = chordAt(sp, x);
        if (prev >= hi - 2) dir = -1;
        else if (prev <= lo + 2) dir = 1;
        else if (rnd() < 0.25) dir = -dir;
        const ahead = tonesIn(c, lo, hi).filter(
          (n) => (n - prev) * dir > 0 && Math.abs(n - prev) <= 5,
        );
        const n = ahead.length ? ahead[Math.floor(rnd() * Math.min(2, ahead.length))] : prev;
        const len = rnd() < 0.25 && inPhrase < 2 * S - 6 ? 4 : 2;
        play(bar * S + x, voice, n, len, v * (x % 4 ? 0.95 : 0.8));
        prev = n;
        if (len === 4) x += 2;
      }
    },

    arp(bar, chart, voice, pattern, { v = 1, lo = 55 } = {}) {
      const unit = S / pattern.length;
      parseChart(chart).forEach((_, k) => {
        pattern.forEach((idx, j) => {
          if (idx < 0) return;
          const x = k * S + j * unit;
          const tones = spread(chordAt(spans(chart), x).c, lo);
          const n = tones[idx % tones.length] + 12 * Math.floor(idx / tones.length);
          play(bar * S + x, voice, n, unit, v * (j ? 0.8 : 1));
        });
      });
    },

    vinyl(bar, bars, v = 1) {
      for (let s = bar * S; s < (bar + bars) * S; s++) {
        // tape hiss in overlapping pieces, crackle now and then
        if (s % 4 === 0)
          at(s, (a, t) => a.noise({ t, dur: 0.5, vol: 0.004 * v, hp: 4000, bus: a.musicBus }));
        if (rnd() < 0.3) {
          const off = rnd();
          const vol = (0.004 + 0.03 * rnd() ** 3) * v;
          const hp = 1500 + 5000 * rnd();
          at(s, (a, t, d) =>
            a.noise({ t: t + off * d, dur: 0.003 + 0.012 * off, vol, hp, bus: a.musicBus }),
          );
        }
      }
    },
  });

  const total = bars * S;
  if (cues.length > total) throw new Error(`track: notes after the last bar (${bars})`);
  return {
    // in bars of 16 steps, like every song (a 3/4 track has fewer)
    bars: total / 16,
    bpm: () => bpm,
    step(a, s, t, _i, d) {
      for (const { off, cue } of cues[s % total] ?? []) cue(a, t + off * d, d);
    },
  };
}

// ------------------------------------------------------------------ tracks

/** a chart `n` times over */
const rep = (chart: string, n: number) => Array(n).fill(chart).join(' | ');

/** A section of a form: a chart, and over it a melody or a solo. */
interface Part {
  chart: string;
  melody?: string;
  /** who plays the melody or solos */
  voice?: VoiceName;
  solo?: boolean;
  v?: number;
  shift?: number;
}

/** Plays parts one after another from `bar`: the band under each, returns the bar after them. */
function form(
  b: Arranger,
  bar: number,
  parts: Part[],
  band: (bar: number, chart: string, bars: number) => void,
) {
  for (const p of parts) {
    const n = parseChart(p.chart).length;
    band(bar, p.chart, n);
    if (p.melody) b.play(bar, p.voice ?? 'sax', p.melody, { v: p.v, shift: p.shift });
    if (p.solo) b.solo(bar, p.chart, p.voice ?? 'vibes', { v: p.v });
    bar += n;
  }
  return bar;
}

// ----- jazz

// medium swing in F: Rhodes, walking bass, brushes, the sax and the vibes take turns
const LAMP_A = 'Fmaj7 | D7b9 | Gm7 | C7 | Am7 D7 | Gm7 C7 | Fmaj7 | Gm7 C7';
const LAMP_B = 'Cm7 F7 | Bbmaj7 | Bbm7 Eb7 | Am7 D7 | Gm7 | C7 | Fmaj7 D7b9 | Gm7 C7';
const LAMP_TUNE_A = `
  . A4 C5 E5 - - D5 C5 | F#4 - A4 - Eb5 - D5 - | D5 - - Bb4 - A4 G4 - | E4 - G4 Bb4 - - A4 . |
  C5 - E5 - F#5 - E5 D5 | F5 - D5 - E5 - G5 - | F5 - - - E5 - C5 - | D5 - - . . . . . `;
const LAMP_TUNE_B = `
  G4 - Bb4 - Eb5 - D5 - | D5 - - - - - . . | Db5 - F5 - G5 - F5 Db5 | C5 - - - A4 - F#4 - |
  Bb4 - D5 - F5 - D5 - | E5 - - D5 C5 - Bb4 - | A4 - C5 - Eb5 - D5 - | C5 - - - . . . . `;
const lateLamp = track({ bpm: 112, swing8: 0.5, seed: 11 }, (b) => {
  const band = (bar: number, chart: string, n: number) => {
    b.keys(bar, chart, 'comp');
    b.bass(bar, chart, 'walk');
    b.drums(bar, n, 'brush');
  };
  const intro = 'Am7 D7 | Gm7 C7 | Fmaj7 | Gm7 C7';
  b.keys(0, intro, 'comp', { v: 0.8 });
  b.bass(0, intro, 'walk', { v: 0.9 });
  b.drums(2, 2, 'brush', { v: 0.7 });
  const end = form(
    b,
    4,
    [
      { chart: LAMP_A, melody: LAMP_TUNE_A },
      { chart: LAMP_A, melody: LAMP_TUNE_A, voice: 'vibes', shift: 12, v: 0.8 },
      { chart: LAMP_B, melody: LAMP_TUNE_B },
      { chart: LAMP_A, melody: LAMP_TUNE_A },
      { chart: LAMP_A, voice: 'vibes', solo: true },
      { chart: LAMP_B, voice: 'vibes', solo: true },
      { chart: LAMP_A, melody: LAMP_TUNE_A },
    ],
    band,
  );
  b.keys(end, 'Fmaj9 | Fmaj9', 'hold');
  b.bass(end, 'Fmaj9 | Fmaj9', 'hold');
  b.play(end, 'vibes', 'F5 - - - - - - - | . . . . . . . .', { v: 0.8 });
  return end + 2;
});

// a ballad in Eb: brushes going round, the vibes sing
const BLUE_A = 'Ebmaj7 | Cm7 | Fm7 | Bb7 | Gm7 C7b9 | Fm7 Bb7 | Ebmaj7 Ab7 | Gm7 C7';
const BLUE_B = 'Abmaj7 | Abm7 Db7 | Gm7 | C7 | Fm7 | Bb7 | Ebmaj7 C7 | Fm7 Bb7';
const BLUE_TUNE_A = `
  G4 - - Bb4 D5 - - - | Eb5 - - D5 C5 - - - | Ab4 - C5 - Eb5 - - - | D5 - - C5 Bb4 - Ab4 - |
  G4 - Bb4 - Db5 - - - | C5 - Ab4 - D5 - F5 - | G5 - - - Gb5 - - - | F5 - - - E5 - - . `;
const BLUE_TUNE_B = `
  C5 - Eb5 - G5 - - - | Gb5 - - - F5 - Eb5 - | D5 - - - - - . . | E5 - G5 - Bb5 - A5 - |
  Ab5 - - G5 F5 - - - | D5 - F5 - Ab5 - G5 - | G5 - - - E5 - - - | F5 - - - D5 - - . `;
const blueHour = track({ bpm: 70, swing8: 0.45, seed: 12 }, (b) => {
  const band = (bar: number, chart: string, n: number) => {
    b.keys(bar, chart, 'hold', { v: 0.8, strum: 0.08 });
    b.bass(bar, chart, 'two');
    b.drums(bar, n, 'ballad');
  };
  b.keys(0, 'Ebmaj7 | Gm7 C7', 'hold', { v: 0.8, strum: 0.12 });
  b.bass(0, 'Ebmaj7 | Gm7 C7', 'two', { v: 0.8 });
  const end = form(
    b,
    2,
    [
      { chart: BLUE_A, melody: BLUE_TUNE_A, voice: 'vibes' },
      { chart: BLUE_B, melody: BLUE_TUNE_B, voice: 'vibes' },
      { chart: BLUE_A, melody: BLUE_TUNE_A, voice: 'sax', shift: -12 },
      { chart: BLUE_B, voice: 'rhodes', solo: true, v: 0.9 },
      { chart: BLUE_A, melody: BLUE_TUNE_A, voice: 'vibes' },
    ],
    band,
  );
  b.keys(end, 'Ebmaj9 | Ebmaj9', 'hold', { strum: 0.15 });
  b.bass(end, 'Ebmaj9 | Ebmaj9', 'hold');
  b.play(end, 'vibes', 'Eb5 - - - - - - - | . . . . . . . .');
  return end + 2;
});

// bossa nova in A minor: nylon guitar, rim clicks, a muted trumpet
const BOSSA_A = 'Am9 | Am9 | Dm9 | G13 | Cmaj9 | Fmaj7 | Bm7b5 E7b9 | Am9';
const BOSSA_B = 'Dm9 | G13 | Cmaj9 | Am9 | Dm9 | G13 | Bm7b5 | E7b9';
const BOSSA_TUNE_A = `
  E5 - - - - - D5 C5 | B4 - - - - - . . | F5 - - - E5 - D5 - | E5 - - - - - . . |
  D5 - - - B4 - - - | A4 - C5 - E5 - - - | D5 - - C5 B4 - G#4 - | A4 - - - - - . . `;
const BOSSA_TUNE_B = `
  A4 - C5 - E5 - F5 - | E5 - - - D5 - - - | G5 - - - E5 - D5 - | C5 - - - - - . . |
  F5 - - - A5 - G5 F5 | E5 - - - D5 - B4 - | A4 - - - F5 - D5 - | G#4 - - - B4 - D5 - `;
const cafeBossa = track({ bpm: 126, seed: 13 }, (b) => {
  const band = (bar: number, chart: string, n: number) => {
    b.keys(bar, chart, 'bossa', { voice: 'nylon', lo: 55 });
    b.bass(bar, chart, 'bossa');
    b.drums(bar, n, 'bossa');
  };
  const intro = 'Am9 | Am9 | Dm9 | E7b9';
  b.keys(0, intro, 'bossa', { voice: 'nylon', lo: 55 });
  b.drums(0, 4, 'bossa', { v: 0.6 });
  b.bass(2, 'Dm9 | E7b9', 'bossa');
  const end = form(
    b,
    4,
    [
      { chart: BOSSA_A, melody: BOSSA_TUNE_A, voice: 'mute' },
      { chart: BOSSA_B, melody: BOSSA_TUNE_B, voice: 'mute' },
      { chart: BOSSA_A, melody: BOSSA_TUNE_A, voice: 'flute', shift: 12, v: 0.8 },
      { chart: BOSSA_A, voice: 'vibes', solo: true },
      { chart: BOSSA_B, melody: BOSSA_TUNE_B, voice: 'mute' },
      { chart: BOSSA_A, melody: BOSSA_TUNE_A, voice: 'mute' },
    ],
    band,
  );
  b.keys(end, 'Am9 | Am9', 'hold', { voice: 'nylon', lo: 55, strum: 0.06 });
  b.bass(end, 'Am9 | Am9', 'hold');
  return end + 2;
});

// a jazz waltz in D minor: the vibes first, then the sax, a solo in the middle
const WALTZ_A = 'Dm9 | Dm9 | Gm9 | Gm9 | Em7b5 | A7b9 | Dm9 | A7b9';
const WALTZ_B = 'Bbmaj7 | Bbmaj7 | Gm9 | C9 | Fmaj7 | Bbmaj7 | Em7b5 | A7b9';
const WALTZ_TUNE_A = `
  A4 - - - E5 - | F5 - - - - - | Bb4 - - - F5 - | A5 - - - - - |
  G5 - - - D5 - | C#5 - - - Bb4 - | A4 - E5 - F5 - | E5 - - - . . `;
const WALTZ_TUNE_B = `
  D5 - F5 - A5 - | G5 - - - F5 - | D5 - - - Bb4 - | D5 - - - E5 - |
  F5 - - - - - | D5 - E5 - F5 - | G5 - - - E5 - | C#5 - - - - . `;
const rainyWaltz = track({ bpm: 144, meter: 12, swing8: 0.45, seed: 14 }, (b) => {
  const band = (bar: number, chart: string, n: number) => {
    b.keys(bar, chart, 'waltz', { v: 0.9 });
    b.bass(bar, chart, 'walk');
    b.drums(bar, n, 'waltz3');
  };
  const intro = 'Dm9 | Dm9 | Gm9 | A7b9';
  b.keys(0, intro, 'waltz', { v: 0.8 });
  b.bass(0, intro, 'walk', { v: 0.9 });
  const end = form(
    b,
    4,
    [
      { chart: WALTZ_A, melody: WALTZ_TUNE_A, voice: 'vibes', shift: 12, v: 0.85 },
      { chart: WALTZ_A, melody: WALTZ_TUNE_A, voice: 'sax' },
      { chart: WALTZ_B, melody: WALTZ_TUNE_B, voice: 'sax' },
      { chart: WALTZ_A, melody: WALTZ_TUNE_A, voice: 'vibes', shift: 12, v: 0.85 },
      { chart: WALTZ_A, voice: 'rhodes', solo: true },
      { chart: WALTZ_B, voice: 'rhodes', solo: true },
      { chart: WALTZ_A, melody: WALTZ_TUNE_A, voice: 'sax' },
      { chart: WALTZ_B, melody: WALTZ_TUNE_B, voice: 'vibes', shift: 12, v: 0.85 },
      { chart: WALTZ_A, melody: WALTZ_TUNE_A, voice: 'sax' },
    ],
    band,
  );
  b.keys(end, 'Dm9 | Dm9 | Dm9', 'hold', { strum: 0.1 });
  b.bass(end, 'Dm9 | Dm9 | Dm9', 'hold');
  b.play(end, 'vibes', 'D6 - - - - - | . . . . . . | . . . . . .', { v: 0.7 });
  return end + 3;
});

// slow noir swing in C minor: a muted trumpet, a detective at a desk lamp
const NOIR_A = 'Cm9 | Ab7 G7 | Cm9 | Dm7b5 G7b9 | Fm9 | Bb7 | Ebmaj7 Abmaj7 | Dm7b5 G7b9';
const NOIR_B = 'Fm9 | Fm9 | Cm9 | Cm9 | Ab7 | G7 | Cm9 | G7b9';
const NOIR_TUNE_A = `
  . G4 C5 Eb5 - - D5 C5 | Eb5 - C5 - B4 - - - | . G4 C5 D5 Eb5 - G5 - | F5 - - - Ab4 - B4 - |
  C5 - - - Ab4 - G4 - | F4 - Ab4 - D5 - - - | D5 - Bb4 - C5 - G4 - | Ab4 - - - B4 - - . `;
const NOIR_TUNE_B = `
  Ab4 - C5 - Eb5 - G5 - | Ab5 - - - G5 - F5 - | Eb5 - - - - - D5 C5 | G4 - - - . . . . |
  C5 - Eb5 - Gb5 - F5 Eb5 | D5 - - - B4 - G4 - | C5 - - - - - . . | . . Ab4 - B4 - D5 - `;
const sleepyDetective = track({ bpm: 92, swing8: 0.55, seed: 15 }, (b) => {
  const band = (bar: number, chart: string, n: number) => {
    b.keys(bar, chart, 'comp', { v: 0.9 });
    b.bass(bar, chart, 'walk');
    b.drums(bar, n, 'brush', { v: 0.85 });
  };
  const intro = 'Cm9 | Ab7 G7 | Cm9 | Dm7b5 G7b9';
  b.keys(0, intro, 'comp', { v: 0.8 });
  b.bass(0, intro, 'walk', { v: 0.9 });
  b.drums(0, 4, 'ballad', { v: 0.8 });
  const end = form(
    b,
    4,
    [
      { chart: NOIR_A, melody: NOIR_TUNE_A, voice: 'mute' },
      { chart: NOIR_A, melody: NOIR_TUNE_A, voice: 'sax', shift: -12 },
      { chart: NOIR_B, melody: NOIR_TUNE_B, voice: 'mute' },
      { chart: NOIR_A, voice: 'vibes', solo: true },
      { chart: NOIR_B, melody: NOIR_TUNE_B, voice: 'sax', shift: -12 },
      { chart: NOIR_A, melody: NOIR_TUNE_A, voice: 'mute' },
    ],
    band,
  );
  b.keys(end, 'Cm9 | Cm9', 'hold', { strum: 0.1 });
  b.bass(end, 'Cm9 | Cm9', 'hold');
  b.play(end, 'mute', 'G4 - - - - - - - | . . . . . . . .');
  return end + 2;
});

// ----- lofi

interface LofiOptions {
  bpm: number;
  seed: number;
  /** the loop (4 or 8 bars) */
  chart: string;
  /** two tunes as long as the loop */
  tunes: [string, string];
  /** who plays them */
  leads: [VoiceName, VoiceName];
  drums?: 'boombap' | 'lofiLight';
  lo?: number;
}

/**
 * A lofi track: the Rhodes and crackle alone, the beat comes in, two tunes over the loop, a
 * breakdown without drums, the first tune again, then the beat drops out and the Rhodes fades.
 */
function lofi({ bpm, seed, chart, tunes, leads, drums = 'boombap', lo = 53 }: LofiOptions): Song {
  return track({ bpm, swing16: 0.25, loose: 0.1, seed }, (b) => {
    const n = parseChart(chart).length;
    const loops = Math.max(1, Math.round(8 / n));
    const eight = rep(chart, loops);
    const fill = drums === 'boombap' ? 'boombapFill' : undefined;
    const keys = (bar: number, c: string, v = 1) =>
      b.keys(bar, c, 'pad', { voice: 'dusty', lo, v, strum: 0.025 });
    const beat = (bar: number, c: string) => {
      keys(bar, c);
      b.bass(bar, c, 'lofi', { voice: 'sub' });
      b.drums(bar, 8, drums, { fill });
    };
    const tune = (bar: number, k: 0 | 1, v = 1) => {
      for (let i = 0; i < loops; i++) b.play(bar + i * n, leads[k], tunes[k], { v });
    };
    // intro: the loop on the Rhodes, softly
    const half = n >= 8 ? chart.split('|').slice(0, 4).join('|') : chart;
    keys(0, half, 0.75);
    let bar = 4;
    beat(bar, eight);
    bar += 8;
    beat(bar, eight);
    tune(bar, 0);
    bar += 8;
    beat(bar, eight);
    tune(bar, 1);
    bar += 8;
    // breakdown: no drums, the bass holds, the first lead noodles
    keys(bar, eight);
    b.bass(bar, eight, 'hold', { voice: 'sub', v: 0.8 });
    b.solo(bar, eight, leads[0] === 'nylon' ? 'vibes' : 'nylon', {
      v: 0.7,
      lo: 64,
      hi: 79,
      density: 0.5,
    });
    bar += 8;
    beat(bar, eight);
    tune(bar, 0);
    tune(bar, 1, 0.55);
    bar += 8;
    // outro
    keys(bar, half, 0.7);
    b.bass(bar, half, 'hold', { voice: 'sub', v: 0.6 });
    b.play(
      bar,
      leads[1],
      tunes[1].split('|').slice(0, 2).join('|') + '| . . . . . . . . | . . . . . . . .',
      { v: 0.6 },
    );
    bar += 4;
    b.vinyl(0, bar);
    return bar;
  });
}

const rainyNotebook = lofi({
  bpm: 80,
  seed: 21,
  chart: 'Fmaj9 | Em7 | Dm9 | Cmaj9',
  tunes: [
    `. . C6 - A5 - G5 - | E5 - - - . . . . | . . F5 - E5 - D5 - | E5 - - - - - . . `,
    `. . A5 - C6 - B5 - | G5 - - - . . E5 - | F5 - - - E5 - C5 - | D5 - - - - - . . `,
  ],
  leads: ['nylon', 'flute'],
});

const teaSteam = lofi({
  bpm: 74,
  seed: 22,
  chart: 'Dbmaj9 | C7#9 | Fm9 | Ebm9 Ab13',
  tunes: [
    `F5 - - Eb5 C5 - - - | . . E5 - G5 - Bb5 - | Ab5 - - - G5 - F5 - | Eb5 - - - C5 - - . `,
    `Ab5 - F5 - Db5 - C5 - | Bb4 - - - . . . . | C5 - Eb5 - F5 - Ab5 - | Gb5 - - - F5 - . . `,
  ],
  leads: ['celesta', 'vibes'],
  drums: 'lofiLight',
});

const nightBus = lofi({
  bpm: 84,
  seed: 23,
  chart: 'Am9 | Fmaj9 | Dm9 | Em7',
  tunes: [
    `E5 - - G5 B5 - A5 - | A5 - - - G5 - E5 - | F5 - - - E5 - D5 - | B4 - - - . . . . `,
    `C6 - - B5 A5 - E5 - | G5 - - - A5 - . . | F5 - E5 - D5 - C5 - | B4 - - - G4 - - . `,
  ],
  leads: ['nylon', 'rhodes'],
});

const sundayCrossword = lofi({
  bpm: 78,
  seed: 24,
  chart: 'Fmaj9 | E7#9 | Am9 | Gm9 C9 | Fmaj9 | Fm9 Bb13 | Em9 | A7b9',
  tunes: [
    `A5 - - - G5 - E5 - | G#5 - - - . . . . | C6 - - B5 A5 - - - | G5 - - - E5 - . . |
     A5 - - - C6 - - - | Ab5 - - - G5 - F5 - | G5 - - - - - . . | E5 - - - C#5 - . . `,
    `. . C5 - E5 - G5 - | . . B4 - D5 - G#4 - | C5 - - - E5 - G5 - | Bb4 - - - . . . . |
     . . E5 - G5 - A5 - | Ab5 - - - D5 - - - | B4 - - - G4 - - - | C#5 - - - E5 - . . `,
  ],
  leads: ['flute', 'celesta'],
  drums: 'lofiLight',
});

const dustMotes = lofi({
  bpm: 70,
  seed: 25,
  chart: 'Ebmaj9 | D7#9 | Gm9 | F13',
  tunes: [
    `G5 - - - F5 - D5 - | F#5 - - - - - . . | Bb5 - - A5 G5 - - - | A5 - - - - - . . `,
    `. . Bb5 - D6 - C6 - | C6 - - - A5 - F#5 - | G5 - - - D5 - Bb4 - | C5 - - - D5 - . . `,
  ],
  leads: ['rhodes', 'celesta'],
  lo: 51,
});

// ----- puzzle café

// a musette waltz in D minor: accordion over oom-pah-pah, the clarinet answers
const RIDDLE_A =
  'Dm | Dm | Gm6 | Gm6 | A7 | A7 | Dm | A7 | Dm | Dm | Gm6 | Gm6 | Bb7 | A7 | Dm | Dm';
const RIDDLE_B = 'F | F | C7 | C7 | C7 | C7 | F | A7 | F | F7 | Bb | Bbm6 | F | C7 | F | A7';
const RIDDLE_TUNE_A = `
  A4 - D5 - F5 - | A5 - - - G5 F5 | G5 - - - E5 - | D5 - - - Bb4 - |
  C#5 - E5 - G5 - | Bb5 - - - A5 G5 | F5 - E5 - D5 - | E5 - - - . . |
  A4 - D5 - F5 - | A5 - - - D6 - | D6 - C6 - Bb5 - | G5 - - - E5 - |
  F5 - D5 - Ab5 - | G5 - E5 - C#5 - | D5 - - - - - | . . . . . . `;
const RIDDLE_TUNE_B = `
  C5 - F5 - A5 - | C6 - - - A5 - | Bb5 - - - G5 - | E5 - - - C5 - |
  D5 - E5 - G5 - | Bb5 - A5 - G5 - | A5 - - - F5 - | E5 - - - C#5 - |
  C5 - F5 - A5 - | Eb6 - - - C6 - | D6 - - - Bb5 - | Db6 - - - G5 - |
  F5 - A5 - C6 - | Bb5 - G5 - E5 - | F5 - - - - - | E5 - - - C#5 - `;
const riddleLane = track({ bpm: 156, meter: 12, seed: 31 }, (b) => {
  const band = (bar: number, chart: string, n: number) => {
    b.keys(bar, chart, 'waltz', { voice: 'pizz', lo: 55 });
    b.bass(bar, chart, 'waltz', { lo: 38 });
    b.drums(bar, n, 'musette');
  };
  const intro = 'Dm | Dm | A7 | A7';
  b.keys(0, intro, 'waltz', { voice: 'pizz', lo: 55, v: 0.8 });
  b.bass(0, intro, 'waltz', { lo: 38 });
  const end = form(
    b,
    4,
    [
      { chart: RIDDLE_A, melody: RIDDLE_TUNE_A, voice: 'accordion' },
      { chart: RIDDLE_B, melody: RIDDLE_TUNE_B, voice: 'accordion' },
      { chart: RIDDLE_A, melody: RIDDLE_TUNE_A, voice: 'violin' },
      { chart: RIDDLE_B, melody: RIDDLE_TUNE_B, voice: 'clarinet', shift: -12 },
      { chart: RIDDLE_A, melody: RIDDLE_TUNE_A, voice: 'accordion' },
    ],
    band,
  );
  // the celesta doubles the last tune an octave up
  b.play(end - 16, 'celesta', RIDDLE_TUNE_A, { v: 0.5, shift: 12 });
  b.keys(end, 'Dm | Dm', 'hold', { voice: 'accordion', lo: 57, v: 0.7 });
  b.bass(end, 'Dm | Dm', 'waltz', { lo: 38 });
  return end + 2;
});

// tiptoeing through a clockmaker's shop in A minor: pizzicato, a clarinet, the clocks
const CLOCK_A = 'Am | E7/G# | C/G | D/F# | Fmaj7 | E7 | Am | E7';
const CLOCK_B = 'Dm | Am | E7 | Am | Dm | Am | B7 | E7';
const CLOCK_TUNE_A = `
  E5 . A5 . C6 - B5 A5 | G#5 - - - E5 . . . | G5 . C6 . E6 - D6 C6 | A5 - - - F#5 . . . |
  A5 . C6 . F6 - E6 D6 | E6 - D6 - B5 - G#5 - | C6 - B5 - A5 - G#5 - | B5 - - - . . . . `;
const CLOCK_TUNE_B = `
  F5 - A5 - D6 - - - | C6 - B5 - A5 - - - | G#5 - B5 - D6 - C6 B5 | A5 - - - . . . . |
  F5 . A5 . D6 - F6 - | E6 - - - C6 - A5 - | D#6 - - - F#5 - A5 - | G#5 - - - E5 - - - `;
const clockmaker = track({ bpm: 104, seed: 32 }, (b) => {
  const band = (bar: number, chart: string, n: number) => {
    b.keys(bar, chart, 'offbeat', { voice: 'pizz', lo: 57, v: 0.9 });
    b.bass(bar, chart, 'pizz');
    b.drums(bar, n, 'clock');
  };
  const intro = 'Am | E7/G# | C/G | D/F#';
  b.bass(0, intro, 'pizz');
  b.drums(0, 4, 'clock', { v: 0.8 });
  const end = form(
    b,
    4,
    [
      { chart: CLOCK_A, melody: CLOCK_TUNE_A, voice: 'clarinet', shift: -12 },
      { chart: CLOCK_A, melody: CLOCK_TUNE_A, voice: 'celesta', v: 0.8 },
      { chart: CLOCK_B, melody: CLOCK_TUNE_B, voice: 'violin', shift: -12 },
      { chart: CLOCK_A, melody: CLOCK_TUNE_A, voice: 'clarinet', shift: -12 },
      { chart: CLOCK_B, melody: CLOCK_TUNE_B, voice: 'accordion', shift: -12 },
      { chart: CLOCK_A, melody: CLOCK_TUNE_A, voice: 'clarinet', shift: -12 },
    ],
    band,
  );
  b.play(end - 8, 'celesta', CLOCK_TUNE_A, { v: 0.45 });
  b.keys(end, 'Am | Am', 'hold', { voice: 'strings', lo: 57 });
  b.bass(end, 'Am | Am', 'hold');
  b.drums(end, 1, 'clock', { v: 0.6 });
  return end + 2;
});

// a lantern-lit street in G, 6/8: harpsichord broken chords, a flute and a violin
const LANTERN_A = 'Gmaj7 | Em7 | Cmaj7 | D7 | Bm7 | Em7 | Am7 | D7sus D7';
const LANTERN_B = 'Cmaj7 | Bm7 | Am7 | Gmaj7 | Cmaj7 | B7 | Em7 A7 | Am7 D7';
const LANTERN_TUNE_A = `
  B4 - D5 G5 - F#5 | E5 - - - - . | E5 - G5 C6 - B5 | A5 - - - - . |
  F#5 - D5 B4 - D5 | G5 - - E5 - G5 | C6 - B5 A5 - G5 | G5 - - F#5 - . `;
const LANTERN_TUNE_B = `
  G5 - E5 C5 - E5 | F#5 - - D5 - - | E5 - C5 A4 - C5 | D5 - - - - . |
  E5 - G5 B5 - C6 | D#6 - - B5 - A5 | G5 - E5 C#5 - E5 | A4 - C5 F#5 - - `;
const ROLL = [0, 2, 3, 1, 2, 3];
const lanternStreet = track({ bpm: 96, meter: 12, seed: 33 }, (b) => {
  const band = (bar: number, chart: string, n: number) => {
    b.arp(bar, chart, 'harpsi', ROLL, { v: 0.8, lo: 55 });
    b.bass(bar, chart, 'sixEight', { lo: 38 });
    b.drums(bar, n, 'sixEight');
  };
  b.arp(0, 'Gmaj7 | Em7 | Cmaj7 | D7', 'harpsi', ROLL, { v: 0.7, lo: 55 });
  b.bass(2, 'Cmaj7 | D7', 'sixEight', { lo: 38 });
  const end = form(
    b,
    4,
    [
      { chart: LANTERN_A, melody: LANTERN_TUNE_A, voice: 'flute' },
      { chart: LANTERN_B, melody: LANTERN_TUNE_B, voice: 'flute' },
      { chart: LANTERN_A, melody: LANTERN_TUNE_A, voice: 'violin' },
      { chart: LANTERN_B, melody: LANTERN_TUNE_B, voice: 'clarinet', shift: -12 },
      { chart: LANTERN_A, melody: LANTERN_TUNE_A, voice: 'flute' },
      { chart: LANTERN_B, melody: LANTERN_TUNE_B, voice: 'violin' },
      { chart: LANTERN_A, melody: LANTERN_TUNE_A, voice: 'flute' },
    ],
    band,
  );
  b.play(end - 8, 'celesta', LANTERN_TUNE_A, { v: 0.45, shift: 12 });
  b.keys(end, 'Gmaj7 | Gmaj7', 'hold', { voice: 'strings', lo: 55 });
  b.arp(end, 'Gmaj7', 'harpsi', [0, 1, 2, 3, 4, -1], { v: 0.6, lo: 55 });
  b.bass(end, 'Gmaj7 | Gmaj7', 'hold', { lo: 38 });
  return end + 2;
});

// a hidden passage in E minor: strings, a celesta like a music box, footsteps
const PASSAGE_A = 'Em | Cmaj7 | Am6 | B7 | Em | Cmaj7 | F#m7b5 | B7';
const PASSAGE_B = 'Am | Em | Am | B7 | Cmaj7 | Am6 | F#m7b5 | B7b9';
const PASSAGE_TUNE_A = `
  B5 - - - G5 - E5 - | B5 - - - - - . . | C6 - - - A5 - F#5 - | D#6 - - - . . . . |
  E6 - - - D6 - B5 - | G5 - - - E5 - - - | A5 - - - C6 - - - | B5 - - - - - . . `;
const PASSAGE_TUNE_B = `
  C6 - - B5 A5 - E5 - | G5 - - - B5 - - - | C6 - E6 - - - D6 C6 | B5 - - - A5 - F#5 - |
  G5 - - - E5 - G5 - | F#5 - - - A5 - - - | C6 - - - A5 - F#5 - | D#5 - - - C6 - B5 - `;
const hiddenPassage = track({ bpm: 88, seed: 34 }, (b) => {
  const band = (bar: number, chart: string, n: number) => {
    b.keys(bar, chart, 'hold', { voice: 'strings', lo: 52 });
    b.arp(bar, chart, 'harpsi', [0, 1, 2, 1, 3, 2, 1, 2], { v: 0.45, lo: 52 });
    b.bass(bar, chart, 'pizz', { v: 0.8 });
    b.drums(bar, n, 'mystery');
  };
  const intro = 'Em | Cmaj7 | Am6 | B7';
  b.keys(0, intro, 'hold', { voice: 'strings', lo: 52, v: 0.8 });
  b.arp(2, 'Am6 | B7', 'harpsi', [0, 1, 2, 1, 3, 2, 1, 2], { v: 0.4, lo: 52 });
  const end = form(
    b,
    4,
    [
      { chart: PASSAGE_A, melody: PASSAGE_TUNE_A, voice: 'celesta' },
      { chart: PASSAGE_B, melody: PASSAGE_TUNE_B, voice: 'violin', shift: -12 },
      { chart: PASSAGE_A, melody: PASSAGE_TUNE_A, voice: 'clarinet', shift: -12 },
      { chart: PASSAGE_B, melody: PASSAGE_TUNE_B, voice: 'celesta' },
      { chart: PASSAGE_A, melody: PASSAGE_TUNE_A, voice: 'violin', shift: -12 },
    ],
    band,
  );
  b.play(end - 8, 'celesta', PASSAGE_TUNE_A, { v: 0.5 });
  b.keys(end, 'Em | Em', 'hold', { voice: 'strings', lo: 52 });
  b.bass(end, 'Em | Em', 'hold');
  b.play(end, 'celesta', 'E6 - - - - - - - | . . . . . . . .', { v: 0.6 });
  return end + 2;
});

// a bouncy puzzle parlour in F: oom-pah, accordion, a clarinet that sneaks in
const PARLOUR_A = 'F | C7 | C7 | F | F | Bb | C7 | F';
const PARLOUR_B = 'Dm | A7 | Dm | A7 | Bb | F/C | G7 | C7';
const PARLOUR_TUNE_A = `
  C5 - F5 - A5 - G5 F5 | E5 - G5 - Bb5 - - - | A5 - G5 - E5 - C5 - | F5 - - - . . C5 - |
  A5 - C6 - A5 - F5 - | D6 - - - Bb5 - A5 - | G5 - E5 - C5 - E5 - | F5 - - - . . . . `;
const PARLOUR_TUNE_B = `
  D5 - F5 - A5 - - - | G5 - - - E5 - C#5 - | D5 - F5 - A5 - D6 - | C#6 - - - A5 - - - |
  D6 - - - Bb5 - D6 - | C6 - - - A5 - F5 - | B5 - - - G5 - F5 - | E5 - - - G5 - Bb5 - `;
const puzzleParlour = track({ bpm: 116, seed: 35 }, (b) => {
  const band = (bar: number, chart: string, n: number) => {
    b.keys(bar, chart, 'oompah', { voice: 'pizz', lo: 55 });
    b.bass(bar, chart, 'oompah', { lo: 38 });
    b.drums(bar, n, 'polka');
  };
  b.keys(0, 'F | C7', 'oompah', { voice: 'pizz', lo: 55, v: 0.8 });
  b.bass(0, 'F | C7', 'oompah', { lo: 38 });
  const end = form(
    b,
    2,
    [
      { chart: PARLOUR_A, melody: PARLOUR_TUNE_A, voice: 'accordion' },
      { chart: PARLOUR_A, melody: PARLOUR_TUNE_A, voice: 'clarinet', shift: -12 },
      { chart: PARLOUR_B, melody: PARLOUR_TUNE_B, voice: 'accordion' },
      { chart: PARLOUR_A, melody: PARLOUR_TUNE_A, voice: 'accordion' },
      { chart: PARLOUR_B, melody: PARLOUR_TUNE_B, voice: 'clarinet', shift: -12 },
      { chart: PARLOUR_A, melody: PARLOUR_TUNE_A, voice: 'accordion' },
    ],
    band,
  );
  b.play(end - 8, 'celesta', PARLOUR_TUNE_A, { v: 0.45, shift: 12 });
  b.keys(end, 'F | F', 'hold', { voice: 'accordion', lo: 57, v: 0.7 });
  b.bass(end, 'F | F', 'hold', { lo: 38 });
  b.drums(end, 1, 'polka', { v: 0.5 });
  return end + 2;
});

/** the playlist: jazz, lofi and puzzle café, five each */
export const PUZZLE_JAZZ = ['lateLamp', 'blueHour', 'cafeBossa', 'rainyWaltz', 'sleepyDetective'];
export const PUZZLE_LOFI = [
  'rainyNotebook',
  'teaSteam',
  'nightBus',
  'sundayCrossword',
  'dustMotes',
];
export const PUZZLE_CAFE = [
  'riddleLane',
  'clockmaker',
  'lanternStreet',
  'hiddenPassage',
  'puzzleParlour',
];

export const PUZZLE_SONGS: Record<string, Song> = {
  lateLamp,
  blueHour,
  cafeBossa,
  rainyWaltz,
  sleepyDetective,
  rainyNotebook,
  teaSteam,
  nightBus,
  sundayCrossword,
  dustMotes,
  riddleLane,
  clockmaker,
  lanternStreet,
  hiddenPassage,
  puzzleParlour,
};
