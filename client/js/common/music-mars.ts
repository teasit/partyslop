/**
 * Ambient music for Besiedeln on Mars: ten slow tracks like the Nordic ones (written out bar by
 * bar, swelling in and fading out, in the long hall), but electric – analog synth pads that open
 * up, resonant sequencer arpeggios with an echo, a theremin, a soft synth lead, pulse bass, a quiet
 * electronic beat, telemetry beeps, radio static, the hum of the habitat and thin dust wind. No sea:
 * no waves, no gulls. The intensity changes nothing: this is the background of a long, calm game.
 */
import type { Synth as Chip } from './audio/synth.ts';
import type { Song } from './audio/songs.ts';
import { note, phrase } from './music-puzzle.ts';

/** The first note of a track: how fast it is there (seconds), and how loud (of the drone). */
const OPENING = 0.15;
const OPENING_LEVEL = 2;

const midi = (m: number) => 440 * 2 ** ((m - 69) / 12);

/** 'D3 A3 D4 F4' → MIDI notes */
const chord = (s: string) => s.trim().split(/\s+/).map(note);

/** A small seeded random generator: the "random" beeps, static and gusts are the same every time. */
function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

// ------------------------------------------------------------------ voices

/** One note of an instrument: n = MIDI note, t = start, dur = length in seconds, v = level. */
type Voice = (a: Chip, n: number, t: number, dur: number, v: number) => void;

const VOICES = {
  /** a sequencer blip: a square through a resonant filter that snaps shut */
  seq(a, n, t, _dur, v) {
    a.synth({
      freq: midi(n),
      t,
      dur: 0.5,
      wave: 'square',
      attack: 0.002,
      hold: 0,
      cutoff: 2400,
      cutoffEnd: 260,
      q: 7,
      vol: 0.05 * v,
      bus: a.hall,
    });
  },
  /** the same, softer and rounder (a sine with a click of filter) */
  blip(a, n, t, _dur, v) {
    a.synth({
      freq: midi(n),
      t,
      dur: 0.6,
      wave: 'triangle',
      attack: 0.002,
      hold: 0,
      cutoff: 3200,
      cutoffEnd: 600,
      q: 3,
      vol: 0.075 * v,
      bus: a.hall,
    });
  },
  /** a soft synth lead: detuned saws, a filter that opens as the note is held, vibrato */
  lead(a, n, t, dur, v) {
    a.synth({
      freq: midi(n),
      t,
      dur: dur + 0.25,
      attack: 0.09,
      hold: 0.75,
      detune: 8,
      cutoff: 1200,
      cutoffEnd: 2600,
      q: 1.5,
      vibrato: 12,
      vol: 0.07 * v,
      bus: a.hall,
    });
  },
  /** a theremin: a sine that slides into the note and wavers */
  theremin(a, n, t, dur, v) {
    const freq = midi(n);
    a.synth({
      freq,
      from: freq * 0.94,
      glide: 0.16,
      t,
      dur: dur + 0.3,
      wave: 'sine',
      attack: 0.12,
      hold: 0.7,
      cutoff: 4000,
      vibrato: 22,
      vol: 0.13 * v,
      bus: a.hall,
    });
  },
  /** an electric bell: a sine with two inharmonic partials (an FM-ish ring), long in the hall */
  bell(a, n, t, _dur, v) {
    for (const [mul, lvl, len] of [
      [1, 1, 3],
      [3.5, 0.35, 1.2],
      [7.1, 0.12, 0.5],
    ])
      a.synth({
        freq: midi(n) * mul,
        t,
        dur: len,
        attack: 0.002,
        hold: 0,
        wave: 'sine',
        cutoff: 12000,
        vol: 0.06 * lvl * v,
        bus: a.hall,
      });
  },
  /** pulse bass: a square, filtered low, plucked */
  bass(a, n, t, dur, v) {
    a.synth({
      freq: midi(n),
      t,
      dur: Math.max(dur, 0.25) + 0.05,
      wave: 'square',
      attack: 0.004,
      hold: 0.35,
      cutoff: 700,
      cutoffEnd: 160,
      q: 4,
      vol: 0.1 * v,
      bus: a.hall,
    });
  },
} satisfies Record<string, Voice>;
type VoiceName = keyof typeof VOICES;

/** A held chord tone: the drone (dark saws and a sub), a pad (saws opening up) or glass (squares). */
function pad(
  a: Chip,
  kind: 'drone' | 'pad' | 'glass',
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
  if (kind === 'drone') {
    a.synth({ freq, t, dur, attack, hold, detune: 4, voices: 3, cutoff: 300, vol: 0.085 * v, bus });
    a.synth({ freq: freq / 2, t, dur, attack, hold, wave: 'sine', vol: 0.06 * v, bus });
  } else if (kind === 'pad')
    a.synth({
      freq,
      t,
      dur,
      attack,
      hold,
      detune: 14,
      voices: 3,
      cutoff: 380,
      cutoffEnd: 1900,
      q: 3,
      vol: 0.045 * v,
      bus,
    });
  else
    a.synth({
      freq,
      t,
      dur,
      attack,
      hold,
      wave: 'square',
      detune: 9,
      cutoff: 2200,
      cutoffEnd: 900,
      q: 1,
      vol: 0.022 * v,
      bus,
    });
}

// ------------------------------------------------------------------ arranger

/** Plays at one step of a track: t = start, d = length of a 16th. */
type Cue = (a: Chip, t: number, d: number) => void;

/** Writes a Mars track bar by bar (bars count from 0). */
interface Arranger {
  /** a held drone from `bar` for `bars` bars, swelling in over `fade` bars */
  drone(bar: number, bars: number, notes: number[], v?: number, fade?: number): void;
  /** chords one after another, `each` bars long, each swelling into the next */
  pads(bar: number, chords: number[][], each: number, kind: 'pad' | 'glass', v?: number): void;
  /** a melody (see phrase): `unit` steps per token (default 2, an 8th), `shift` semitones */
  play(
    bar: number,
    voice: VoiceName,
    text: string,
    o?: { v?: number; unit?: number; shift?: number },
  ): void;
  /**
   * chord tones by pattern (index into the chord per token, -1 = rest), a chord per `each` bars;
   * `echo`: the steps of a tape echo (two repeats, softer)
   */
  arp(
    bar: number,
    chords: number[][],
    each: number,
    pattern: number[],
    o?: { voice?: VoiceName; v?: number; shift?: number; echo?: number },
  ): void;
  /** a quiet electronic beat in every bar: k = kick, h = hat, s = a soft snare, one per step */
  beat(bar: number, bars: number, pattern: string, v?: number): void;
  /** thin dust wind in overlapping gusts, a band of noise between `lo` and `hi` Hz */
  dust(bar: number, bars: number, v?: number, lo?: number, hi?: number): void;
  /** telemetry: high beeps now and then on the 16ths (chance per 16th) */
  beeps(bar: number, bars: number, chance: number, v?: number): void;
  /** radio static: crackle on the 16ths (chance per 16th) */
  radio(bar: number, bars: number, chance: number, v?: number): void;
  /** the hum of the habitat's machines: a low mains hum, a new swell every 4 bars */
  hum(bar: number, bars: number, v?: number): void;
  /** electric bells now and then on the 8ths (chance per 8th), from `notes` */
  bells(bar: number, bars: number, notes: number[], chance: number, v?: number): void;
  /** anything at one step (counted from the start of the track) */
  at(step: number, cue: Cue): void;
}

function mars(
  { bpm, bars, meter = 16, seed }: { bpm: number; bars: number; meter?: number; seed: number },
  write: (b: Arranger) => void,
): Song {
  const S = meter;
  const total = bars * S;
  const cues: Cue[][] = Array.from({ length: total }, () => []);
  const rnd = seeded(seed);
  const at = (step: number, cue: Cue) => {
    const s = Math.round(step);
    if (!(s >= 0 && s < total)) throw new Error(`mars: step ${s} is outside the track`);
    cues[s].push(cue);
  };
  const voice = (name: VoiceName) => VOICES[name] as Voice;
  write({
    at,
    drone(bar, len, notes, v = 1, fade = 3) {
      at(bar * S, (a, t, d) => {
        for (const n of notes) pad(a, 'drone', n, t, len * S * d, fade * S * d, 1 - 2 / len, v);
        // the track opens with it: heard at once, making room while the long ones swell in
        const top = notes.at(-1)!;
        if (bar === 0) pad(a, 'drone', top, t, fade * S * d, OPENING, 0.1, OPENING_LEVEL * v);
      });
    },
    pads(bar, chords, each, kind, v = 1) {
      chords.forEach((c, k) =>
        at((bar + k * each) * S, (a, t, d) => {
          const attack = Math.min(each * 0.45 * S * d, 3);
          for (const n of c) pad(a, kind, n, t, (each + 1) * S * d, attack, each / (each + 1), v);
        }),
      );
    },
    play(bar, name, text, { v = 1, unit = 2, shift = 0 } = {}) {
      const { notes, tokens } = phrase(text);
      if ((tokens * unit) % S) throw new Error(`mars: a melody of ${tokens} tokens ends mid-bar`);
      const fn = voice(name);
      for (const [tok, n, len] of notes)
        at(bar * S + tok * unit, (a, t, d) => fn(a, n + shift, t, len * unit * d, v));
    },
    arp(bar, chords, each, pattern, { voice: name = 'seq', v = 1, shift = 12, echo = 0 } = {}) {
      const unit = S / pattern.length;
      const fn = voice(name);
      chords.forEach((c, k) => {
        for (let r = 0; r < each; r++)
          pattern.forEach((idx, j) => {
            if (idx < 0) return;
            const n = c[idx % c.length] + shift;
            const s = (bar + k * each + r) * S + j * unit;
            at(s, (a, t, d) => fn(a, n, t, unit * d, v));
            // the echo: two repeats, softer, as long as the track lasts
            if (echo)
              for (const [rep, lvl] of [
                [1, 0.4],
                [2, 0.16],
              ])
                if (s + rep * echo < total)
                  at(s + rep * echo, (a, t, d) => fn(a, n, t, unit * d, v * lvl));
          });
      });
    },
    beat(bar, len, pattern, v = 1) {
      const unit = S / pattern.length;
      for (let r = 0; r < len; r++)
        [...pattern].forEach((ch, j) => {
          const s = (bar + r) * S + j * unit;
          if (ch === 'k')
            at(s, (a, t) => {
              // a soft electronic kick: a sine that drops, dry so it stays round
              a.synth({
                freq: 48,
                from: 110,
                glide: 0.07,
                t,
                dur: 0.5,
                attack: 0.002,
                hold: 0,
                wave: 'sine',
                cutoff: 1500,
                vol: 0.3 * v,
                bus: a.musicBus,
              });
            });
          else if (ch === 'h')
            at(s, (a, t) => a.noise({ t, dur: 0.035, vol: 0.022 * v, hp: 7500, bus: a.hall }));
          else if (ch === 's')
            at(s, (a, t) =>
              a.noise({ t, dur: 0.14, vol: 0.05 * v, hp: 1400, lp: 5000, bus: a.hall }),
            );
        });
    },
    dust(bar, len, v = 1, lo = 500, hi = 1600) {
      const end = bar + len;
      for (let x = bar; x < end - 1;) {
        const g = Math.min(1.5 + 1.5 * rnd(), end - x);
        const from = lo * (0.8 + 0.4 * rnd());
        const to = hi * (0.8 + 0.5 * rnd());
        const peak = 0.03 * v * (0.6 + 0.4 * rnd());
        // a gust up and back down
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
        x += g * (0.5 + 0.15 * rnd());
      }
    },
    beeps(bar, len, chance, v = 1) {
      for (let s = bar * S; s < (bar + len) * S; s++)
        if (rnd() < chance) {
          const f = [1568, 1760, 2093, 2349, 2637][Math.floor(rnd() * 5)];
          const two = rnd() < 0.35;
          at(s, (a, t, d) => {
            a.tone({ freq: f, t, dur: 0.05, wave: 'sine', vol: 0.02 * v, bus: a.hall });
            if (two)
              a.tone({ freq: f, t: t + d, dur: 0.05, wave: 'sine', vol: 0.016 * v, bus: a.hall });
          });
        }
    },
    radio(bar, len, chance, v = 1) {
      for (let s = bar * S; s < (bar + len) * S; s++)
        if (rnd() < chance) {
          const off = rnd();
          const vol = (0.006 + 0.02 * rnd() ** 2) * v;
          const hp = 1800 + 3000 * rnd();
          at(s, (a, t, d) =>
            a.noise({ t: t + off * d, dur: 0.01 + 0.05 * rnd(), vol, hp, lp: 6000, bus: a.hall }),
          );
        }
    },
    hum(bar, len, v = 1) {
      for (let x = bar; x < bar + len; x += 4) {
        const n = Math.min(4, bar + len - x);
        at(x * S, (a, t, d) => {
          for (const [f, w, lvl] of [
            [55, 'sine', 1],
            [110, 'triangle', 0.4],
          ] as const)
            a.synth({
              freq: f,
              t,
              dur: n * S * d + 0.5,
              attack: Math.min(1.5, n * S * d * 0.3),
              hold: 0.7,
              wave: w,
              cutoff: 800,
              vol: 0.03 * lvl * v,
              bus: a.hall,
            });
        });
      }
    },
    bells(bar, len, notes, chance, v = 1) {
      for (let s = bar * S; s < (bar + len) * S; s += 2)
        if (rnd() < chance) {
          const n = notes[Math.floor(rnd() * notes.length)];
          const lvl = v * (0.5 + 0.5 * rnd());
          at(s, (a, t) => VOICES.bell(a, n, t, 0, lvl));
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

// ------------------------------------------------------------------ the tracks

/** root, fifth, octave: a bass line */
const low = (chords: number[][]) => chords.map((c) => [c[0] - 12, c[1] - 12, c[0]]);

// D minor: dawn over the dust plains – a drone, pads opening up, a sequencer with an echo, the
// synth lead takes a long tune
const DAWN_A = [
  chord('D3 A3 D4 F4'),
  chord('Bb2 F3 Bb3 D4'),
  chord('C3 G3 C4 E4'),
  chord('A2 E3 A3 C4'),
];
const DAWN_B = [
  chord('G2 D3 G3 Bb3'),
  chord('D3 A3 D4 F4'),
  chord('Bb2 F3 Bb3 D4'),
  chord('C3 G3 C4 E4'),
];
const DAWN_TUNE = `
  A4 - - - D5 - - - | F5 - - - E5 - D5 - | C5 - - - - - D5 - | E5 - - - - - - . |
  D5 - - - F5 - A5 - | G5 - - - F5 - E5 - | D5 - - - C5 - A4 - | A4 - - - - - - . `;
const redDawn = mars({ bpm: 64, bars: 44, seed: 11 }, (b) => {
  const up = [0, 1, 2, 3, 2, 1, 2, 3];
  b.dust(0, 44, 0.8);
  b.drone(0, 44, chord('D2 A2'), 1, 4);
  b.arp(4, DAWN_A, 2, up, { v: 0.6, echo: 3 });
  b.pads(4, DAWN_A, 2, 'pad', 0.7);
  b.arp(12, DAWN_A, 2, up, { v: 0.75, echo: 3 });
  b.pads(12, DAWN_A, 2, 'pad');
  b.play(12, 'lead', DAWN_TUNE);
  b.arp(20, DAWN_B, 2, up, { v: 0.75, echo: 3 });
  b.pads(20, DAWN_B, 2, 'glass');
  b.play(20, 'lead', DAWN_TUNE, { shift: 12, v: 0.6 });
  b.beeps(20, 16, 0.025);
  b.arp(28, DAWN_A, 2, up, { v: 0.75, echo: 3 });
  b.pads(28, DAWN_A, 2, 'pad');
  b.arp(28, low(DAWN_A), 2, [0, -1, -1, -1, 1, -1, 2, -1], { voice: 'bass', shift: 0, v: 0.7 });
  b.play(28, 'lead', DAWN_TUNE, { v: 0.9 });
  b.pads(36, [chord('D3 A3 D4 F4')], 4, 'pad', 0.7);
  b.arp(36, [chord('D3 A3 D4 F4')], 4, [0, -1, 2, -1, 3, -1, -1, -1], { v: 0.5, echo: 3 });
  b.pads(40, [chord('D3 A3 D4 E4')], 3, 'glass', 0.6);
});

// E Phrygian: dust devils dance over the plain – pulse bass, a soft beat, a busy sequencer,
// swirling gusts, a theremin
const DEVIL_A = [
  chord('E3 B3 E4 G4'),
  chord('F3 C4 F4 A4'),
  chord('E3 B3 E4 G4'),
  chord('D3 A3 D4 F4'),
];
const DEVIL_B = [
  chord('C3 G3 C4 E4'),
  chord('D3 A3 D4 F4'),
  chord('F3 C4 F4 A4'),
  chord('E3 B3 E4 G4'),
];
const DEVIL_TUNE = `B4 - - - C5 - - B4 | G4 - - - - - E4 - | F4 - - - G4 - A4 - | B4 - - - - - - . |
                    E5 - - - D5 - C5 - | B4 - - - A4 - G4 - | F4 - - - G4 - F4 - | E4 - - - - - - . `;
const dustDevils = mars({ bpm: 76, bars: 48, seed: 12 }, (b) => {
  const whirl = [0, 2, 1, 3, 0, 2, 1, 3, 0, 2, 1, 3, 2, 1, 2, 3];
  const bass = { voice: 'bass', shift: 0 } as const;
  b.dust(0, 48, 1.4, 400, 2200);
  b.drone(0, 48, chord('E2 B2'), 0.8, 4);
  b.arp(4, DEVIL_A, 2, whirl, { v: 0.45 });
  b.arp(8, low(DEVIL_A), 2, [0, -1, 0, 2, -1, 0, 1, -1], { ...bass, v: 0.7 });
  b.beat(8, 4, 'k...h...k...h...', 0.6);
  b.arp(12, DEVIL_A, 2, whirl, { v: 0.6 });
  b.arp(12, low(DEVIL_A), 2, [0, -1, 0, 2, -1, 0, 1, -1], bass);
  b.beat(12, 24, 'k.h.h.s.k.h.h.s.', 0.8);
  b.play(12, 'theremin', DEVIL_TUNE);
  b.pads(20, DEVIL_B, 2, 'pad', 0.8);
  b.arp(20, DEVIL_B, 2, whirl, { v: 0.6, echo: 3 });
  b.arp(20, low(DEVIL_B), 2, [0, -1, 0, 2, -1, 0, 1, -1], bass);
  b.play(20, 'lead', DEVIL_TUNE, { v: 0.8 });
  b.arp(28, DEVIL_A, 2, whirl, { v: 0.6 });
  b.arp(28, low(DEVIL_A), 2, [0, -1, 0, 2, -1, 0, 1, -1], bass);
  b.pads(28, DEVIL_A, 2, 'glass');
  b.play(28, 'theremin', DEVIL_TUNE, { shift: 12, v: 0.6 });
  b.arp(36, DEVIL_B, 2, whirl, { v: 0.5 });
  b.arp(36, low(DEVIL_B), 2, [0, -1, 0, 2, -1, 0, 1, -1], { ...bass, v: 0.7 });
  b.beat(36, 4, 'k...h...k...h...', 0.5);
  b.pads(40, [chord('E3 B3 E4 G4')], 6, 'pad', 0.6);
  b.arp(40, [chord('E3 B3 E4 G4')], 4, [0, -1, -1, -1, 2, -1, -1, -1], { v: 0.4, echo: 3 });
});

// C Lydian, wide and slow: the biggest volcano in the solar system – huge pads, a theremin, bells
// on the summit
const OLYMPUS_A = [
  chord('C3 G3 C4 E4'),
  chord('D3 A3 D4 F#4'),
  chord('C3 G3 C4 E4'),
  chord('B2 F#3 B3 D4'),
];
const OLYMPUS_B = [
  chord('A2 E3 A3 C4'),
  chord('D3 A3 D4 F#4'),
  chord('E3 B3 E4 G4'),
  chord('C3 G3 C4 E4'),
];
const OLYMPUS_TUNE = `G4 - - - | C5 - - D5 | E5 - - - | F#5 - - . |
                      E5 - D5 - | C5 - - - | B4 - D5 - | C5 - - . `;
const olympusMons = mars({ bpm: 58, bars: 40, seed: 13 }, (b) => {
  const summit = chord('G5 B5 C6 D6 E6 F#6');
  b.dust(0, 40, 0.6, 300, 900);
  b.drone(0, 40, chord('C2 G2'), 1, 5);
  b.pads(4, OLYMPUS_A, 2, 'pad', 0.7);
  b.bells(6, 6, summit, 0.05, 0.5);
  b.pads(12, OLYMPUS_A, 2, 'pad');
  b.play(12, 'theremin', OLYMPUS_TUNE, { unit: 4 });
  b.arp(12, OLYMPUS_A, 2, [0, -1, 2, -1, 3, -1, 2, -1], { voice: 'blip', v: 0.6, echo: 6 });
  b.pads(20, OLYMPUS_B, 2, 'glass', 0.9);
  b.pads(20, OLYMPUS_B, 2, 'pad', 0.8);
  b.play(20, 'lead', OLYMPUS_TUNE, { unit: 4, v: 0.8 });
  b.bells(20, 8, summit, 0.08, 0.6);
  b.pads(28, OLYMPUS_A, 2, 'pad');
  b.play(28, 'theremin', OLYMPUS_TUNE, { unit: 4 });
  b.play(28, 'lead', OLYMPUS_TUNE, { unit: 4, shift: -12, v: 0.5 });
  b.arp(28, OLYMPUS_A, 2, [0, -1, 2, -1, 3, -1, 2, -1], { voice: 'blip', v: 0.6, echo: 6 });
  b.pads(36, [chord('C3 G3 C4 E4')], 3, 'pad', 0.6);
  b.bells(36, 3, summit, 0.1, 0.5);
});

// A minor: inside the habitat – the machines hum, telemetry beeps, a round sequencer, a warm pad,
// the lead hums along
const HAB_A = [
  chord('A2 E3 A3 C4'),
  chord('F2 C3 F3 A3'),
  chord('G2 D3 G3 B3'),
  chord('E2 B2 E3 G3'),
];
const HAB_B = [
  chord('D3 A3 D4 F4'),
  chord('A2 E3 A3 C4'),
  chord('F2 C3 F3 A3'),
  chord('E2 B2 E3 G#3'),
];
const HAB_TUNE = `E5 - - - C5 - - - | A4 - - - B4 - C5 - | D5 - - - B4 - G4 - | E4 - - - - - - . |
                  F4 - - - A4 - C5 - | E5 - - - D5 - C5 - | B4 - - - C5 - D5 - | E5 - - - - - - . `;
const habitatHum = mars({ bpm: 70, bars: 40, seed: 14 }, (b) => {
  const round = [0, -1, 2, 1, -1, 3, 2, -1];
  b.hum(0, 40);
  b.beeps(0, 40, 0.03);
  b.drone(0, 40, chord('A1 E2'), 0.8, 3);
  b.arp(4, HAB_A, 2, round, { voice: 'blip', v: 0.6 });
  b.pads(8, HAB_A, 2, 'pad', 0.7);
  b.arp(12, HAB_A, 2, round, { voice: 'blip', v: 0.7 });
  b.pads(12, HAB_A, 2, 'pad');
  b.play(12, 'lead', HAB_TUNE);
  b.beat(12, 24, 'k.......h.....h.', 0.5);
  b.arp(20, HAB_B, 2, round, { voice: 'blip', v: 0.7, echo: 3 });
  b.pads(20, HAB_B, 2, 'glass');
  b.arp(20, low(HAB_B), 2, [0, -1, -1, -1, 1, -1, -1, -1], { voice: 'bass', shift: 0, v: 0.7 });
  b.play(20, 'theremin', HAB_TUNE, { v: 0.7 });
  b.arp(28, HAB_A, 2, round, { voice: 'blip', v: 0.7 });
  b.pads(28, HAB_A, 2, 'pad');
  b.play(28, 'lead', HAB_TUNE, { v: 0.85 });
  b.pads(36, [chord('A2 E3 A3 C4')], 3, 'pad', 0.6);
  b.arp(36, [chord('A2 E3 A3 C4')], 3, [0, -1, -1, -1, 2, -1, -1, -1], { voice: 'blip', v: 0.4 });
});

// F# minor, circling in 6/8: Phobos goes round and round – a looping sequencer, glassy pads, a
// lead high above
const PHOBOS_A = [
  chord('F#3 C#4 F#4 A4'),
  chord('D3 A3 D4 F#4'),
  chord('E3 B3 E4 G#4'),
  chord('C#3 G#3 C#4 E4'),
];
const PHOBOS_B = [
  chord('B2 F#3 B3 D4'),
  chord('D3 A3 D4 F#4'),
  chord('A2 E3 A3 C#4'),
  chord('C#3 G#3 C#4 F4'),
];
const PHOBOS_TUNE = `C#5 - - F#5 - - | E5 - - C#5 - . | D5 - - A4 - - | B4 - - - - . |
                     A4 - - C#5 - E5 | F#5 - - E5 - - | D5 - - C#5 - B4 | C#5 - - - - . `;
const phobosOrbit = mars({ bpm: 72, bars: 56, meter: 12, seed: 15 }, (b) => {
  const orbit = [0, 1, 2, 3, 2, 1];
  b.dust(0, 56, 0.6, 700, 2000);
  b.drone(0, 56, chord('F#2 C#3'), 0.9, 5);
  b.arp(0, PHOBOS_A, 2, [0, -1, -1, 2, -1, -1], { v: 0.5, echo: 3 });
  b.arp(8, PHOBOS_A, 2, orbit, { v: 0.6, echo: 4 });
  b.pads(8, PHOBOS_A, 2, 'glass', 0.7);
  b.arp(16, PHOBOS_A, 2, orbit, { v: 0.65, echo: 4 });
  b.pads(16, PHOBOS_A, 2, 'pad');
  b.play(16, 'lead', PHOBOS_TUNE);
  b.arp(24, PHOBOS_B, 2, orbit, { v: 0.65, echo: 4 });
  b.pads(24, PHOBOS_B, 2, 'pad');
  b.play(24, 'theremin', PHOBOS_TUNE, { v: 0.8 });
  b.beat(24, 16, 'k..h..k..h.h', 0.5);
  b.arp(32, PHOBOS_A, 2, orbit, { v: 0.65, echo: 4 });
  b.arp(32, low(PHOBOS_A), 2, [0, -1, -1, 1, -1, -1], { voice: 'bass', shift: 0, v: 0.7 });
  b.pads(32, PHOBOS_A, 2, 'glass');
  b.play(32, 'lead', PHOBOS_TUNE, { shift: 12, v: 0.55 });
  b.arp(40, PHOBOS_B, 2, orbit, { v: 0.6, echo: 4 });
  b.pads(40, PHOBOS_B, 2, 'pad', 0.8);
  b.play(40, 'lead', PHOBOS_TUNE, { v: 0.8 });
  b.bells(40, 8, chord('C#6 E6 F#6 A6'), 0.06, 0.5);
  b.arp(48, [PHOBOS_A[0]], 6, [0, -1, -1, 2, -1, -1], { v: 0.45, echo: 3 });
  b.pads(48, [PHOBOS_A[0]], 6, 'pad', 0.5);
});

// B Lydian, almost still: ice at the bottom of a crater – bells, a glassy sequencer, a theremin,
// now and then the ice creaks
const CRATER_A = [
  chord('B2 F#3 B3 D#4'),
  chord('B2 G#3 C#4 F4'),
  chord('B2 F#3 B3 D#4'),
  chord('B2 G#3 C#4 F4'),
];
const CRATER_B = [
  chord('G#2 D#3 G#3 B3'),
  chord('E3 B3 E4 G#4'),
  chord('C#3 G#3 C#4 F4'),
  chord('F#3 C#4 F#4 A#4'),
];
const CRATER_TUNE = `F#5 - - - | D#5 - F#5 - | F5 - - - | C#5 - - . |
                     D#5 - F#5 - | B5 - - A#5 | G#5 - F#5 - | F5 - - . `;
const iceCrater = mars({ bpm: 52, bars: 36, seed: 16 }, (b) => {
  const glass = [0, 2, 3, -1, 1, 3, -1, -1];
  const ice = chord('B5 C#6 D#6 F6 F#6 G#6');
  const creak = (bar: number) =>
    b.at(bar * 16 + 6, (a, t) => {
      a.synth({
        freq: 70,
        slide: 55,
        t,
        dur: 0.9,
        wave: 'sawtooth',
        cutoff: 300,
        q: 6,
        vol: 0.03,
        bus: a.hall,
      });
      a.noise({ t, dur: 0.02, vol: 0.02, hp: 4000, bus: a.hall });
    });
  b.dust(0, 36, 0.5, 1200, 3000);
  b.drone(0, 36, chord('B1 F#2'), 0.9, 5);
  b.arp(2, CRATER_A, 2, glass, { voice: 'blip', v: 0.6 });
  b.bells(4, 6, ice, 0.06, 0.6);
  b.arp(10, CRATER_A, 2, glass, { voice: 'blip', v: 0.65, echo: 6 });
  b.pads(10, CRATER_A, 2, 'glass', 0.8);
  b.play(10, 'theremin', CRATER_TUNE, { unit: 4 });
  b.arp(18, CRATER_B, 2, glass, { voice: 'blip', v: 0.65, echo: 6 });
  b.pads(18, CRATER_B, 2, 'pad', 0.8);
  b.play(18, 'lead', CRATER_TUNE, { unit: 4, v: 0.7 });
  b.bells(18, 8, ice, 0.1, 0.6);
  b.arp(26, CRATER_A, 2, glass, { voice: 'blip', v: 0.65 });
  b.pads(26, CRATER_A, 2, 'glass', 0.9);
  b.play(26, 'theremin', CRATER_TUNE, { unit: 4, shift: -12, v: 0.8 });
  b.bells(26, 6, ice, 0.12, 0.6);
  b.arp(32, [CRATER_A[0]], 3, [0, -1, -1, -1, 3, -1, -1, -1], { voice: 'blip', v: 0.45 });
  b.pads(32, [CRATER_A[0]], 3, 'glass', 0.5);
  for (const bar of [7, 15, 23, 30]) creak(bar);
});

// G minor: the methane vents bubble – a squelchy resonant sequencer, a pulse bass, a soft beat,
// the lead and the theremin in turn
const VENT_A = [
  chord('G2 D3 G3 Bb3'),
  chord('Eb3 Bb3 Eb4 G4'),
  chord('F3 C4 F4 A4'),
  chord('D3 A3 D4 F#4'),
];
const VENT_B = [
  chord('C3 G3 C4 Eb4'),
  chord('G2 D3 G3 Bb3'),
  chord('Eb3 Bb3 Eb4 G4'),
  chord('D3 A3 D4 F#4'),
];
const VENT_TUNE = `D5 - - - Bb4 - G4 - | Bb4 - - - C5 - D5 - | Eb5 - - - D5 - C5 - | A4 - - - - - - . |
                   G4 - - - Bb4 - D5 - | G5 - - - F5 - Eb5 - | D5 - - - C5 - A4 - | G4 - - - - - - . `;
const methaneVents = mars({ bpm: 80, bars: 48, seed: 17 }, (b) => {
  const bubble = [0, 0, 2, 0, 3, 0, 2, 1, 0, 0, 2, 0, 3, 2, 1, 2];
  const bass = { voice: 'bass', shift: 0 } as const;
  b.dust(0, 48, 0.6, 300, 1000);
  b.drone(0, 48, chord('G1 D2'), 0.8, 4);
  b.arp(2, VENT_A, 2, bubble, { v: 0.4 });
  b.arp(8, VENT_A, 2, bubble, { v: 0.55 });
  b.arp(8, low(VENT_A), 2, [0, -1, -1, 0, -1, -1, 2, -1], { ...bass, v: 0.7 });
  b.beat(8, 32, 'k...h.k.s...h...', 0.7);
  b.pads(12, VENT_A, 2, 'pad', 0.7);
  b.play(12, 'lead', VENT_TUNE);
  b.arp(16, VENT_A, 2, bubble, { v: 0.6 });
  b.arp(16, low(VENT_A), 2, [0, -1, -1, 0, -1, -1, 2, -1], bass);
  b.arp(24, VENT_B, 2, bubble, { v: 0.6, echo: 3 });
  b.arp(24, low(VENT_B), 2, [0, -1, -1, 0, -1, -1, 2, -1], bass);
  b.pads(24, VENT_B, 2, 'glass');
  b.play(24, 'theremin', VENT_TUNE, { v: 0.75 });
  b.arp(32, VENT_A, 2, bubble, { v: 0.6 });
  b.arp(32, low(VENT_A), 2, [0, -1, -1, 0, -1, -1, 2, -1], bass);
  b.pads(32, VENT_A, 2, 'pad');
  b.play(32, 'lead', VENT_TUNE, { v: 0.9 });
  b.arp(40, [VENT_A[0]], 4, bubble, { v: 0.4, echo: 3 });
  b.pads(40, [VENT_A[0]], 6, 'pad', 0.6);
});

// C minor with a Phrygian Db: a rust storm rolls in – driving bass, the beat, a lead against the
// storm, a wall of dust
const STORM_A = [
  chord('C3 G3 C4 Eb4'),
  chord('Ab2 Eb3 Ab3 C4'),
  chord('Eb3 Bb3 Eb4 G4'),
  chord('Bb2 F3 Bb3 D4'),
];
const STORM_B = [
  chord('C3 G3 C4 Eb4'),
  chord('Db3 Ab3 Db4 F4'),
  chord('C3 G3 C4 Eb4'),
  chord('Bb2 F3 Bb3 D4'),
];
const STORM_TUNE = `G4 - - - C5 - Eb5 - | D5 - - - C5 - Bb4 - | Ab4 - - - G4 - F4 - | G4 - - - - - - . |
                    C5 - - - Eb5 - G5 - | F5 - - - Eb5 - D5 - | Db5 - - - C5 - Bb4 - | C5 - - - - - - . `;
const rustStorm = mars({ bpm: 86, bars: 48, seed: 18 }, (b) => {
  const drive = [0, 0, 2, 0, 0, 2, 0, 1];
  const bass = { voice: 'bass', shift: 0 } as const;
  b.dust(0, 48, 1.8, 250, 1400);
  b.dust(8, 32, 1.2, 1200, 3500);
  b.drone(0, 48, chord('C2 G2'), 1, 3);
  b.arp(4, low(STORM_A), 2, drive, { ...bass, v: 0.6 });
  b.beat(4, 4, 'k.......k.......', 0.6);
  b.arp(8, low(STORM_A), 2, drive, bass);
  b.arp(8, STORM_A, 2, [0, 2, 1, 3, 0, 2, 1, 3], { v: 0.5, echo: 3 });
  b.beat(8, 32, 'k.h.s.h.k.hks.h.', 0.8);
  b.pads(8, STORM_A, 2, 'pad', 0.8);
  b.play(16, 'lead', STORM_TUNE);
  b.arp(16, low(STORM_A), 2, drive, bass);
  b.arp(16, STORM_A, 2, [0, 2, 1, 3, 0, 2, 1, 3], { v: 0.55, echo: 3 });
  b.pads(16, STORM_A, 2, 'pad');
  b.arp(24, low(STORM_B), 2, drive, bass);
  b.arp(24, STORM_B, 2, [0, 2, 1, 3, 0, 2, 1, 3], { v: 0.55, echo: 3 });
  b.pads(24, STORM_B, 2, 'glass');
  b.play(24, 'theremin', STORM_TUNE, { v: 0.8 });
  b.arp(32, low(STORM_A), 2, drive, bass);
  b.pads(32, STORM_A, 2, 'pad');
  b.play(32, 'lead', STORM_TUNE, { shift: 12, v: 0.6 });
  b.play(32, 'lead', STORM_TUNE, { v: 0.7 });
  b.arp(40, low([STORM_A[0]]), 4, [0, -1, -1, -1, 0, -1, -1, -1], { ...bass, v: 0.5 });
  b.pads(40, [STORM_A[0]], 6, 'pad', 0.6);
});

// C minor into Eb major: radio silence behind the planet – static, Morse-like beeps, a lonely
// theremin, then the signal comes back with a pad and the lead
const SILENCE_A = [
  chord('C3 G3 C4 Eb4'),
  chord('Ab2 Eb3 Ab3 C4'),
  chord('F2 C3 F3 Ab3'),
  chord('G2 D3 G3 B3'),
];
const SILENCE_B = [
  chord('Eb3 Bb3 Eb4 G4'),
  chord('Bb2 F3 Bb3 D4'),
  chord('Ab2 Eb3 Ab3 C4'),
  chord('Bb2 F3 Bb3 D4'),
];
const SILENCE_TUNE = `G4 - - - | C5 - - Eb5 | D5 - - - | B4 - - . |
                      C5 - Eb5 - | G5 - - F5 | Eb5 - D5 - | C5 - - . `;
const radioSilence = mars({ bpm: 60, bars: 40, seed: 19 }, (b) => {
  // a call sign: short, short, long – again and again, nobody answers
  const call = (bar: number) =>
    b.play(bar, 'blip', `G6 G6 G6 - . . . . | . . . . . . . . `, { unit: 1, v: 0.5 });
  b.radio(0, 40, 0.18);
  b.dust(0, 40, 0.5, 600, 1600);
  b.drone(0, 40, chord('C2 G2'), 0.8, 5);
  for (const bar of [2, 6, 10, 14]) call(bar);
  b.play(4, 'theremin', SILENCE_TUNE, { unit: 4, v: 0.8 });
  b.pads(8, SILENCE_A, 2, 'glass', 0.6);
  b.pads(12, SILENCE_A, 2, 'pad', 0.7);
  b.play(12, 'theremin', SILENCE_TUNE, { unit: 4 });
  b.beeps(12, 8, 0.03);
  // the signal is back
  b.pads(20, SILENCE_B, 2, 'pad');
  b.arp(20, SILENCE_B, 2, [0, 1, 2, 3, 2, 1, 2, 3], { v: 0.6, echo: 3 });
  b.play(
    20,
    'lead',
    `G4 - Bb4 - | Eb5 - - D5 | Bb4 - - - | F4 - - . | Ab4 - C5 - | Eb5 - - G5 | F5 - - - | D5 - - . `,
    { unit: 4 },
  );
  b.pads(28, SILENCE_B, 2, 'pad');
  b.arp(28, SILENCE_B, 2, [0, 1, 2, 3, 2, 1, 2, 3], { v: 0.6, echo: 3 });
  b.arp(28, low(SILENCE_B), 2, [0, -1, -1, -1, 1, -1, -1, -1], { voice: 'bass', shift: 0, v: 0.6 });
  b.play(
    28,
    'lead',
    `G4 - Bb4 - | Eb5 - - D5 | Bb4 - - - | F4 - - . | Ab4 - C5 - | Eb5 - - G5 | F5 - - - | Eb5 - - . `,
    { unit: 4, v: 0.9 },
  );
  b.beat(28, 8, 'k.......h.......', 0.5);
  b.pads(36, [chord('Eb3 Bb3 Eb4 G4')], 3, 'glass', 0.6);
  call(36);
});

// F major: from Mars the Earth is the evening star – a hopeful pad chorale, the lead sings, the
// sequencer twinkles; it ends in bells
const EARTH_A = [
  chord('F2 C3 F3 A3'),
  chord('C3 G3 C4 E4'),
  chord('D3 A3 D4 F4'),
  chord('Bb2 F3 Bb3 D4'),
];
const EARTH_B = [
  chord('Bb2 F3 Bb3 D4'),
  chord('F2 C3 F3 A3'),
  chord('G2 D3 Bb3 D4'),
  chord('C3 G3 C4 E4'),
];
const EARTH_TUNE = `C5 - - A4 | F4 - G4 A4 | G4 - - - | E4 - - . |
                    F4 - A4 - | D5 - - C5 | Bb4 - - A4 | F4 - - . `;
const EARTH_TUNE_B = `D5 - F5 - | Bb5 - A5 - | A5 - - - | F5 - - . |
                      G5 - Bb5 - | D5 - - - | E5 - G5 - | C5 - - . `;
const earthrise = mars({ bpm: 66, bars: 40, seed: 20 }, (b) => {
  const twinkle = [0, 1, 2, 3, 2, 1, -1, -1];
  b.dust(0, 14, 0.5, 600, 1500);
  b.beeps(0, 40, 0.012, 0.7);
  b.drone(0, 40, chord('F2 C3'), 0.8, 4);
  b.arp(2, [EARTH_A[0]], 2, [0, -1, -1, -1, 2, -1, -1, -1], { voice: 'blip', v: 0.5 });
  b.pads(4, EARTH_A, 2, 'pad', 0.6);
  b.arp(4, EARTH_A, 2, twinkle, { voice: 'blip', v: 0.55, echo: 3 });
  b.pads(12, EARTH_A, 2, 'pad', 0.8);
  b.arp(12, EARTH_A, 2, twinkle, { voice: 'blip', v: 0.55, echo: 3 });
  b.play(12, 'lead', EARTH_TUNE, { unit: 4 });
  b.pads(20, EARTH_B, 2, 'glass', 0.8);
  b.pads(20, EARTH_B, 2, 'pad', 0.7);
  b.arp(20, EARTH_B, 2, twinkle, { voice: 'blip', v: 0.55 });
  b.play(20, 'theremin', EARTH_TUNE_B, { unit: 4 });
  b.beat(20, 16, 'k.......h.......', 0.45);
  b.pads(28, EARTH_B, 2, 'pad');
  b.arp(28, EARTH_B, 2, twinkle, { voice: 'blip', v: 0.55, echo: 3 });
  b.play(28, 'lead', EARTH_TUNE_B, { unit: 4, v: 0.9 });
  b.play(28, 'lead', EARTH_TUNE_B, { unit: 4, shift: -12, v: 0.5 });
  b.pads(36, [EARTH_A[0]], 3, 'pad', 0.6);
  b.play(36, 'blip', `F4 A4 C5 F5 A5 C6 F6 - | - - - - - - - . `, { v: 0.7 });
  b.bells(36, 3, chord('F5 A5 C6 F6'), 0.12, 0.6);
});

/** Besiedeln on Mars: ten slow electric ambience tracks, each with its own length */
export const MARS_TRACKS = [
  'redDawn',
  'dustDevils',
  'olympusMons',
  'habitatHum',
  'phobosOrbit',
  'iceCrater',
  'methaneVents',
  'rustStorm',
  'radioSilence',
  'earthrise',
];

export const MARS_SONGS: Record<string, Song> = {
  redDawn,
  dustDevils,
  olympusMons,
  habitatHum,
  phobosOrbit,
  iceCrater,
  methaneVents,
  rustStorm,
  radioSilence,
  earthrise,
};
