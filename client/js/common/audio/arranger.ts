/**
 * The arranger: tracks written out bar by bar with chord symbols ('Dm9 G13 | Cmaj9') and melodies as
 * text (see phrase) for a band of instruments, drum patterns, comping and bass figures. The smooth
 * music of the puzzle games (../music-puzzle.ts), the party music of the lobby and the podium
 * (../music-party.ts) and the race music of Vollgas (../music-kart.ts) are written with it.
 *
 * It is part of the music's input hash: a change here renders every track again.
 */
import { midi, type Synth as Chip } from './synth.ts';
import type { Song } from './songs.ts';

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

  // ----- the party band (music-party.ts)
  /** an 80s lead synth: two saws, a short glide into the note */
  lead(a, n, t, dur, v) {
    const freq = midi(n);
    a.synth({
      freq,
      from: freq * 0.98,
      glide: 0.03,
      t,
      dur: dur + 0.1,
      attack: 0.012,
      hold: 0.75,
      detune: 9,
      cutoff: 3400,
      cutoffEnd: 2200,
      q: 1.4,
      vibrato: dur > 0.4 ? 12 : 0,
      vol: 0.062 * v,
      bus: a.room,
    });
  },
  /** a wide analog pad that opens up slowly */
  poly(a, n, t, dur, v) {
    const freq = midi(n);
    a.synth({
      freq,
      t,
      dur: dur + 0.2,
      attack: Math.min(0.08, dur * 0.3),
      hold: 0.85,
      detune: 14,
      voices: 3,
      cutoff: 900,
      cutoffEnd: 2000,
      q: 1,
      vol: 0.04 * v,
      bus: a.room,
    });
  },
  /** a short, bright sequencer note */
  seq(a, n, t, _dur, v) {
    const freq = midi(n);
    a.synth({
      freq,
      t,
      dur: 0.2,
      wave: a.pulse25,
      attack: 0.002,
      hold: 0,
      cutoff: 3200,
      cutoffEnd: 700,
      q: 2.5,
      vol: 0.055 * v,
      bus: a.room,
    });
  },
  /** a synth bass: a filtered saw on a round triangle */
  synbass(a, n, t, dur, v) {
    const freq = midi(n);
    a.synth({
      freq,
      t,
      dur: dur + 0.04,
      hold: 0.4,
      detune: 5,
      cutoff: 1100,
      cutoffEnd: 260,
      q: 3,
      vol: 0.13 * v,
      bus: a.musicBus,
    });
    a.synth({
      freq,
      t,
      dur: dur + 0.04,
      wave: 'triangle',
      hold: 0.6,
      cutoff: 600,
      vol: 0.2 * v,
      bus: a.musicBus,
    });
  },
  /** a slapped electric bass */
  slap(a, n, t, dur, v) {
    const freq = midi(n);
    a.synth({
      freq,
      t,
      dur: Math.max(dur, 0.12) + 0.05,
      attack: 0.002,
      hold: 0.15,
      cutoff: 2600,
      cutoffEnd: 300,
      q: 4,
      vol: 0.1 * v,
      bus: a.musicBus,
    });
    a.synth({
      freq,
      t,
      dur: Math.max(dur, 0.15) + 0.05,
      wave: 'triangle',
      attack: 0.003,
      hold: 0.4,
      cutoff: 900,
      vol: 0.24 * v,
      bus: a.musicBus,
    });
  },
  /** a brass section: it bites at the start of the note */
  brass(a, n, t, dur, v) {
    const freq = midi(n);
    a.synth({
      freq,
      from: freq * 0.97,
      glide: 0.035,
      t,
      dur: dur + 0.06,
      attack: 0.02,
      hold: 0.7,
      detune: 8,
      voices: 3,
      cutoff: 3000,
      cutoffEnd: 1500,
      q: 1.2,
      vibrato: dur > 0.6 ? 10 : 0,
      vol: 0.075 * v,
      bus: a.room,
    });
  },
  /** a clavinet: thin, plucked, gone at once */
  clav(a, n, t, _dur, v) {
    const freq = midi(n);
    a.synth({
      freq,
      t,
      dur: 0.16,
      wave: a.pulse12,
      attack: 0.001,
      hold: 0.1,
      cutoff: 4200,
      cutoffEnd: 900,
      q: 3,
      vol: 0.075 * v,
      bus: a.room,
    });
  },
  /** a choppy guitar on the off-beat (reggae, ska) */
  chop(a, n, t, _dur, v) {
    const freq = midi(n);
    a.synth({
      freq,
      t,
      dur: 0.11,
      attack: 0.002,
      hold: 0.2,
      detune: 5,
      cutoff: 2600,
      cutoffEnd: 1200,
      q: 1.5,
      vol: 0.085 * v,
      bus: a.room,
    });
  },
  /** a drawbar organ: the note, its octave and the fifth above */
  organ(a, n, t, dur, v) {
    const freq = midi(n);
    for (const [k, vol] of [
      [1, 0.05],
      [2, 0.026],
      [3, 0.014],
    ])
      a.synth({
        freq: freq * k,
        t,
        dur: dur + 0.05,
        wave: 'sine',
        attack: 0.008,
        hold: 0.85,
        cutoff: 7000,
        vibrato: dur > 0.4 ? 8 : 0,
        vol: vol * v,
        bus: a.room,
      });
  },
  /** a steel pan */
  steel(a, n, t, _dur, v) {
    const freq = midi(n);
    a.synth({
      freq,
      from: freq * 1.015,
      glide: 0.03,
      t,
      dur: 0.75,
      wave: 'sine',
      attack: 0.003,
      hold: 0,
      cutoff: 7000,
      vibrato: 6,
      vol: 0.115 * v,
      bus: a.room,
    });
    a.synth({
      freq: freq * 2.01,
      t,
      dur: 0.45,
      wave: 'triangle',
      attack: 0.002,
      hold: 0,
      cutoff: 8000,
      vol: 0.035 * v,
      bus: a.room,
    });
  },
  /** a bright upright piano */
  piano(a, n, t, dur, v) {
    const freq = midi(n);
    a.synth({
      freq,
      t,
      dur: Math.max(dur, 0.2) + 0.25,
      wave: 'triangle',
      attack: 0.002,
      hold: 0.1,
      detune: 3,
      cutoff: 5000,
      cutoffEnd: 1400,
      vol: 0.09 * v,
      bus: a.room,
    });
    a.synth({
      freq,
      t,
      dur: 0.25,
      wave: a.pulse25,
      attack: 0.001,
      hold: 0,
      cutoff: 5500,
      cutoffEnd: 900,
      vol: 0.032 * v,
      bus: a.room,
    });
  },

  // ----- the road band (music-kart.ts)
  /** an electric guitar with a clean, bright pick and a little tremolo (surf, western) */
  twang(a, n, t, dur, v) {
    const freq = midi(n);
    a.synth({
      freq,
      from: freq * 1.012,
      glide: 0.05,
      t,
      dur: dur + 0.3,
      wave: a.pulse25,
      attack: 0.002,
      hold: 0.15,
      detune: 4,
      cutoff: 4600,
      cutoffEnd: 1100,
      q: 1.6,
      vibrato: dur > 0.3 ? 16 : 0,
      vol: 0.085 * v,
      bus: a.room,
    });
    a.synth({
      freq,
      t,
      dur: dur + 0.2,
      wave: 'triangle',
      attack: 0.002,
      hold: 0.1,
      cutoff: 2400,
      vol: 0.05 * v,
      bus: a.room,
    });
  },
  /** a banjo: a hard pick, gone at once */
  banjo(a, n, t, _dur, v) {
    const freq = midi(n);
    a.synth({
      freq,
      t,
      dur: 0.22,
      wave: a.pulse12,
      attack: 0.001,
      hold: 0,
      cutoff: 6000,
      cutoffEnd: 1300,
      q: 1.2,
      vol: 0.085 * v,
      bus: a.room,
    });
    a.noise({ t, dur: 0.008, vol: 0.012 * v, hp: 3500, bus: a.room });
  },
  /** a distorted guitar: a power chord on the note (root, fifth, octave) – write it as a bass line */
  fuzz(a, n, t, dur, v) {
    for (const up of [0, 7, 12])
      a.synth({
        freq: midi(n + up),
        t,
        dur: dur + 0.03,
        attack: 0.003,
        hold: 0.6,
        detune: 8,
        cutoff: dur > 0.2 ? 2600 : 1500,
        vol: 0.045 * v,
        bus: a.driveBus,
      });
  },
} satisfies Record<string, Voice>;
export type VoiceName = keyof typeof VOICES;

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

  // ----- the party band
  /** the big snare of the 80s: a room that is cut off */
  gate(a, t, v) {
    a.noise({ t, dur: 0.24, vol: 0.13 * v, hp: 900, bus: a.room });
    a.synth({
      freq: 170,
      from: 260,
      glide: 0.03,
      t,
      dur: 0.14,
      wave: 'triangle',
      attack: 0.001,
      hold: 0.2,
      cutoff: 2000,
      vol: 0.13 * v,
      bus: a.musicBus,
    });
  },
  clap(a, t, v) {
    for (const [wait, vol] of [
      [0, 0.07],
      [0.012, 0.06],
      [0.024, 0.09],
    ])
      a.noise({ t: t + wait, dur: wait > 0.02 ? 0.11 : 0.02, vol: vol * v, hp: 1200, bus: a.room });
  },
  /** the open hi-hat on the off-beat */
  open(a, t, v) {
    a.noise({ t, dur: 0.16, vol: 0.045 * v, hp: 7000, bus: a.musicBus });
  },
  crash(a, t, v) {
    a.noise({ t, dur: 1.1, vol: 0.07 * v, hp: 4500, bus: a.room });
  },
  tom(a, t, v) {
    a.synth({
      freq: 95,
      from: 190,
      glide: 0.08,
      t,
      dur: 0.28,
      wave: 'sine',
      attack: 0.001,
      hold: 0,
      cutoff: 900,
      vol: 0.28 * v,
      bus: a.room,
    });
  },
  conga(a, t, v) {
    a.synth({
      freq: 330,
      from: 400,
      glide: 0.02,
      t,
      dur: 0.16,
      wave: 'sine',
      attack: 0.001,
      hold: 0,
      cutoff: 3000,
      vol: 0.14 * v,
      bus: a.room,
    });
    a.noise({ t, dur: 0.012, vol: 0.02 * v, hp: 2000, bus: a.room });
  },
  /** the lower conga */
  tumba(a, t, v) {
    a.synth({
      freq: 215,
      from: 260,
      glide: 0.02,
      t,
      dur: 0.22,
      wave: 'sine',
      attack: 0.001,
      hold: 0,
      cutoff: 2000,
      vol: 0.17 * v,
      bus: a.room,
    });
  },
  /** a cowbell */
  bell(a, t, v) {
    for (const freq of [562, 845])
      a.synth({
        freq,
        t,
        dur: 0.12,
        wave: 'square',
        attack: 0.001,
        hold: 0,
        cutoff: 4000,
        vol: 0.022 * v,
        bus: a.room,
      });
  },
  /** the scraped gourd of the cha-cha */
  guiro(a, t, v) {
    for (let k = 0; k < 5; k++)
      a.noise({ t: t + k * 0.022, dur: 0.018, vol: 0.022 * v, hp: 3800, bus: a.room });
  },
} satisfies Record<string, Hit>;
type DrumName = keyof typeof DRUMS;

/** A drum pattern: [step, drum, level] per bar, 16 or 12 steps (a bar of 3/4 or 6/8). */
type Pattern = [number, DrumName, number][];

/** the same drum on every `gap`th step of a bar of 4/4, from step `from` on */
const every = (gap: number, from: number, drum: DrumName, v: number): Pattern =>
  Array.from({ length: 16 / gap }, (_, k) => [from + k * gap, drum, v]);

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

  // ----- the party band
  // synthwave: four on the floor, the big snare on 2 and 4
  wave: [
    ...every(4, 0, 'kick', 0.9),
    [4, 'gate', 1],
    [12, 'gate', 1],
    ...every(2, 0, 'hat', 0.7),
    ...every(4, 2, 'open', 0.5),
  ],
  // a night drive: the kick leaves room
  cruise: [
    [0, 'kick', 1],
    [6, 'kick', 0.6],
    [8, 'kick', 0.8],
    [4, 'gate', 0.9],
    [12, 'gate', 0.9],
    ...every(2, 0, 'hat', 0.6),
  ],
  waveFill: [
    ...every(4, 0, 'kick', 0.9),
    [4, 'gate', 1],
    [12, 'gate', 0.9],
    [10, 'tom', 0.7],
    [13, 'tom', 0.8],
    [14, 'tom', 0.9],
    [15, 'tom', 1],
    ...every(2, 0, 'hat', 0.6),
  ],
  disco: [
    ...every(4, 0, 'kick', 0.95),
    [4, 'clap', 1],
    [12, 'clap', 1],
    ...every(4, 2, 'open', 1),
    ...every(1, 0, 'hat', 0.4),
  ],
  discoFill: [
    ...every(4, 0, 'kick', 0.95),
    [4, 'clap', 1],
    [12, 'clap', 1],
    [10, 'snare', 0.6],
    [14, 'snare', 0.7],
    [15, 'snare', 0.9],
    ...every(4, 2, 'open', 1),
  ],
  funk: [
    [0, 'kick', 1],
    [3, 'kick', 0.6],
    [10, 'kick', 0.9],
    [4, 'snare', 1],
    [12, 'snare', 1],
    [7, 'snare', 0.25],
    [9, 'snare', 0.25],
    [14, 'open', 0.8],
    ...every(1, 0, 'hat', 0.55),
  ],
  // reggae: kick and rim together on 2 and 4, the "one" stays empty
  oneDrop: [
    [4, 'kick', 0.85],
    [12, 'kick', 0.85],
    [4, 'rim', 1.1],
    [12, 'rim', 1.1],
    ...every(2, 0, 'hat', 0.8),
    ...every(4, 3, 'shaker', 0.8),
  ],
  oneDropFill: [
    [4, 'kick', 0.85],
    [12, 'kick', 0.85],
    [4, 'rim', 1.1],
    [11, 'rim', 0.8],
    [12, 'rim', 1.1],
    [14, 'tom', 0.6],
    [15, 'tom', 0.7],
    ...every(2, 0, 'hat', 0.8),
  ],
  ska: [
    [0, 'kick', 0.9],
    [8, 'kick', 0.9],
    [4, 'snare', 0.9],
    [12, 'snare', 0.9],
    ...every(4, 2, 'open', 0.6),
    ...every(4, 0, 'hat', 0.8),
  ],
  // calypso: a carnival on the beach
  calypso: [
    [0, 'kick', 0.9],
    [8, 'kick', 0.9],
    [6, 'conga', 0.8],
    [12, 'conga', 0.7],
    [14, 'tumba', 0.8],
    [3, 'rim', 0.8],
    [6, 'rim', 0.8],
    [10, 'rim', 0.8],
    [12, 'rim', 0.7],
    ...every(2, 0, 'shaker', 1.2),
  ],
  // salsa: the clave (3-2), the cowbell on the beat, the congas answer
  salsa: [
    [0, 'rim', 1],
    [3, 'rim', 1],
    [6, 'rim', 1],
    [10, 'rim', 1],
    [12, 'rim', 1],
    ...every(4, 0, 'bell', 1),
    [4, 'conga', 0.8],
    [12, 'conga', 0.8],
    [6, 'tumba', 0.8],
    [7, 'tumba', 0.7],
    [14, 'tumba', 0.9],
    [15, 'tumba', 0.8],
    [0, 'soft', 1],
    [6, 'soft', 0.7],
    ...every(2, 0, 'shaker', 1),
  ],
  chacha: [
    ...every(4, 0, 'bell', 0.9),
    ...every(8, 0, 'guiro', 1),
    ...every(4, 2, 'shaker', 1),
    [4, 'conga', 1],
    [12, 'tumba', 0.9],
    [14, 'tumba', 1],
    [0, 'kick', 0.7],
    [8, 'kick', 0.6],
  ],
  // samba: the surdo's heavy two, a rolling shaker, the tamborim on top
  samba: [
    [0, 'soft', 0.8],
    [7, 'soft', 0.4],
    [15, 'soft', 0.5],
    [8, 'kick', 1],
    [0, 'rim', 0.9],
    [2, 'rim', 0.8],
    [5, 'rim', 0.9],
    [7, 'rim', 0.8],
    [9, 'rim', 0.9],
    [12, 'rim', 0.8],
    [14, 'rim', 0.8],
    ...every(1, 0, 'shaker', 0.9),
    ...every(4, 0, 'tamb', 0.6),
  ],
  // a stadium: stomp, stomp, clap
  anthem: [
    [0, 'kick', 1],
    [6, 'kick', 0.7],
    [8, 'kick', 1],
    [4, 'gate', 1],
    [12, 'gate', 1],
    [12, 'clap', 0.7],
    ...every(2, 0, 'hat', 0.8),
  ],
  // a marching band
  parade: [
    [0, 'kick', 0.9],
    [8, 'kick', 0.9],
    [4, 'snare', 0.8],
    [6, 'snare', 0.4],
    [7, 'snare', 0.4],
    [12, 'snare', 0.8],
    [14, 'snare', 0.4],
    [15, 'snare', 0.4],
    [0, 'tamb', 0.8],
    [8, 'tamb', 0.8],
  ],
  // a big band: the ride swings, the snare on 2 and 4
  bigBand: [
    [0, 'ride', 1.4],
    [4, 'ride', 1.2],
    [6, 'ride', 0.9],
    [8, 'ride', 1.4],
    [12, 'ride', 1.2],
    [14, 'ride', 0.9],
    [4, 'snare', 0.6],
    [12, 'snare', 0.6],
    ...every(4, 0, 'soft', 1),
  ],

  // ----- the road band
  // a train on the prairie: the snare rolls along in sixteenths
  train: [
    [0, 'kick', 0.9],
    [8, 'kick', 0.9],
    ...every(1, 0, 'brush', 0.7),
    ...every(4, 2, 'snare', 0.55),
    ...every(4, 0, 'hat', 0.6),
  ],
  // surf: the snare answers twice
  surf: [
    [0, 'kick', 1],
    [8, 'kick', 0.9],
    [10, 'kick', 0.7],
    [4, 'snare', 0.9],
    [6, 'snare', 0.7],
    [12, 'snare', 1],
    ...every(2, 0, 'ride', 0.9),
  ],
  surfFill: [
    [0, 'kick', 1],
    [8, 'kick', 0.9],
    [4, 'snare', 0.9],
    [6, 'snare', 0.7],
    ...every(1, 0, 'snare', 0.4).slice(8, 12),
    ...every(1, 0, 'tom', 0.8).slice(12),
  ],
  rock: [
    [0, 'kick', 1],
    [6, 'kick', 0.7],
    [8, 'kick', 0.9],
    [4, 'snare', 1.2],
    [12, 'snare', 1.2],
    ...every(2, 0, 'hat', 0.9),
    [14, 'open', 0.8],
  ],
  // big drums at a gallop
  gallop: [
    ...every(4, 0, 'tom', 0.8),
    ...every(4, 2, 'tom', 0.4),
    ...every(4, 3, 'tom', 0.5),
    [0, 'kick', 1],
    [8, 'kick', 0.9],
    [4, 'gate', 0.6],
    [12, 'gate', 0.8],
    ...every(2, 0, 'tamb', 0.5),
  ],
  // drum & bass: a broken beat, twice as fast as the tune
  breaks: [
    [0, 'kick', 1],
    [10, 'kick', 1],
    [4, 'snare', 1.2],
    [7, 'snare', 0.3],
    [9, 'snare', 0.3],
    [12, 'snare', 1.2],
    ...every(2, 0, 'hat', 0.9),
    [6, 'open', 0.6],
  ],
  breaksFill: [
    [0, 'kick', 1],
    [6, 'kick', 0.8],
    [10, 'kick', 1],
    [4, 'snare', 1.2],
    [9, 'snare', 0.4],
    [12, 'snare', 1],
    [14, 'snare', 0.7],
    [15, 'snare', 0.9],
    ...every(2, 0, 'hat', 0.9),
  ],
  // the last chord of a track
  crash: [
    [0, 'crash', 1],
    [0, 'kick', 1],
  ],
} satisfies Record<string, Pattern>;
export type PatternName = keyof typeof PATTERNS;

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

export type KeysStyle =
  'hold' | 'pad' | 'comp' | 'bossa' | 'waltz' | 'offbeat' | 'oompah' | 'funk' | 'stab' | 'montuno';
export type BassStyle =
  | 'walk'
  | 'two'
  | 'bossa'
  | 'lofi'
  | 'waltz'
  | 'oompah'
  | 'pizz'
  | 'sixEight'
  | 'hold'
  | 'drive'
  | 'octave'
  | 'funk'
  | 'reggae'
  | 'tumbao'
  | 'samba'
  | 'gallop';

export interface PartOptions {
  voice?: VoiceName;
  /** level */
  v?: number;
  /** the lowest note of the voicing / the bass range */
  lo?: number;
}

/** Writes a track bar by bar (bars count from 0, a bar has `meter` steps). */
export interface Arranger {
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

export interface TrackOptions {
  bpm: number;
  /** steps per bar: 16 (4/4), 12 (3/4 or 6/8) */
  meter?: 16 | 12;
  /** the off-beat eighth comes this many 16ths late (jazz swing ≈ 0.5) */
  swing8?: number;
  /** the off-beat sixteenths come this many 16ths late (lofi swing ≈ 0.25) */
  swing16?: number;
  /** random timing (in 16ths) and level, like a person playing */
  loose?: number;
  /** the level of the whole track (default 1): as loud as the others */
  level?: number;
  seed: number;
}

/** A track: `write` arranges it and returns its length in bars. */
export function track(o: TrackOptions, write: (b: Arranger) => number): Song {
  const { bpm, meter: S = 16, swing8 = 0, swing16 = 0, loose = 0.06, level = 1, seed } = o;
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
    const lvl = v * level * (1 - loose + 2 * loose * rnd());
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
    funk: [
      [
        [0, 1, 0.9],
        [3, 1, 0.7],
        [6, 1, 0.8],
        [7, 1, 0.6],
        [10, 1, 0.8],
        [13, 1, 0.7],
      ],
      [
        [2, 1, 0.8],
        [3, 1, 0.6],
        [6, 1, 0.8],
        [9, 1, 0.65],
        [11, 1, 0.7],
        [14, 1, 0.8],
      ],
    ],
    // a section that answers the tune
    stab: [
      [
        [0, 3, 0.9],
        [6, 2, 0.8],
      ],
      [
        [10, 2, 0.8],
        [14, 2, 0.9],
      ],
    ],
    // the piano of a salsa band
    montuno: [
      [
        [0, 2, 0.9],
        [3, 2, 0.8],
        [6, 2, 0.85],
        [8, 1, 0.7],
        [11, 2, 0.8],
        [14, 2, 0.85],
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
          drive: [0, 2, 4, 6, 8, 10, 12, 14].map((x) => [x, 0, 1.6, x % 4 ? 0.8 : 1]),
          octave: [0, 2, 4, 6, 8, 10, 12, 14].map((x) => [x, x % 4 ? 12 : 0, 1.5, x % 4 ? 0.7 : 1]),
          funk: [
            [0, 0, 2, 1],
            [3, 0, 1, 0.75],
            [6, 12, 1, 0.8],
            [8, 0, 1.5, 0.85],
            [10, 5, 1.5, 0.85],
            [14, 12, 1, 0.7],
          ],
          reggae: [
            [0, 0, 3, 1],
            [6, 0, 1.5, 0.8],
            [8, 5, 3, 0.95],
            [14, 0, 1.5, 0.75],
          ],
          tumbao: [
            [0, 0, 4, 0.9],
            [6, 5, 4, 0.95],
            [12, 12, 3, 0.8],
          ],
          samba: [
            [0, 0, 5, 0.85],
            [7, 5, 1, 0.7],
            [8, 5, 5, 1],
            [15, 0, 1, 0.7],
          ],
          waltz: [[0, 0, 4, 1]],
          gallop: [0, 4, 8, 12].flatMap((x): [number, number, number, number][] => [
            [x, 0, 1.8, 1],
            [x + 2, 0, 0.9, 0.7],
            [x + 3, 0, 0.9, 0.8],
          ]),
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
          const l = v * level * lvl * (1 - loose + 2 * loose * rnd());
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

// ------------------------------------------------------------------ forms

/** a chart `n` times over */
export const rep = (chart: string, n: number) => Array(n).fill(chart).join(' | ');

/** A section of a form: a chart, and over it a melody or a solo. */
export interface Part {
  chart: string;
  melody?: string;
  /** who plays the melody or solos */
  voice?: VoiceName;
  solo?: boolean;
  v?: number;
  shift?: number;
}

/** Plays parts one after another from `bar`: the band under each, returns the bar after them. */
export function form(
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
