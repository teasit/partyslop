/**
 * Music through the ages (Epochenschlacht – the game plays the playlist of the highest age any
 * team has reached; the future is the techno playlist `rave`):
 *
 * - `stoneAge`: bongos, wooden sticks, rattles, claps, a log drum, a hummed drone and a bone flute
 * - `medieval`: lute, recorder, a bagpipe drone, frame drum and tambourine
 * - `gunpowder`: harpsichord, fife, snare rolls, timpani and low strings – baroque and marching
 * - `modern`: a rock kit, distorted power chords, bass and a lead synth – an action film
 *
 * Five tracks each. A track is data (tempo, key, scale, chord degrees, drum patterns, a seed for
 * its melody); an age's band plays it. Every track has the same form: four bars of drums, then
 * the tune A A B A over the chords, then four bars to close – 40 bars.
 */
import type { Synth as Chip } from './audio/synth.ts';
import type { Song } from './audio/songs.ts';

const midi = (m: number) => 440 * 2 ** ((m - 69) / 12);

/** a small seeded random (mulberry32): the same melody on every TV */
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SCALES = {
  pent: [0, 3, 5, 7, 10],
  pentMaj: [0, 2, 4, 7, 9],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  mixo: [0, 2, 4, 5, 7, 9, 10],
  minor: [0, 2, 3, 5, 7, 8, 10],
  harmonic: [0, 2, 3, 5, 7, 8, 11],
  major: [0, 2, 4, 5, 7, 9, 11],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
} as const;
type ScaleId = keyof typeof SCALES;

/** a scale degree (any integer, negative: below the root) → midi note */
function degree(scale: readonly number[], root: number, d: number) {
  const n = scale.length;
  const o = Math.floor(d / n);
  return root + scale[((d % n) + n) % n] + 12 * o;
}

export interface AgeTrack {
  key: string;
  bpm: number;
  /** midi note of the key */
  root: number;
  scale: ScaleId;
  /** chord per bar as a scale degree (0 = the key) – the list loops */
  prog: number[];
  /** the melody's seed: a different tune */
  seed: number;
  /** drum patterns, 16 steps each; the letters mean something to the age's band */
  drums: string[];
  /** how busy the tune is (0…1) */
  density?: number;
  /** swing: every second 16th later by this share */
  swing?: number;
}

const BARS = 40;
const INTRO = 4;
const OUTRO = 4;

/** where a bar is: 'intro' | 'a' | 'b' | 'outro' and the bar inside its 8-bar part */
function part(bar: number): { p: 'intro' | 'a' | 'b' | 'outro'; i: number } {
  if (bar < INTRO) return { p: 'intro', i: bar };
  if (bar >= BARS - OUTRO) return { p: 'outro', i: bar - (BARS - OUTRO) };
  const k = bar - INTRO;
  const section = Math.floor(k / 8);
  return { p: section === 2 ? 'b' : 'a', i: k % 8 };
}

/** A tune: two 8-bar phrases (A, B) of [step, degree, length in 16ths] – degrees above the chord. */
function compose(tr: AgeTrack) {
  const rnd = seeded(tr.seed);
  const density = tr.density ?? 0.5;
  const phrase = (lift: number) => {
    const notes: [number, number, number][] = [];
    // a two-bar motif, repeated with a changed ending
    const motif: [number, number][] = [];
    let d = Math.floor(rnd() * 3) * 2 + lift;
    for (let s = 0; s < 32; s++) {
      const strong = s % 4 === 0 ? 0.75 : s % 2 === 0 ? 0.35 : 0.12;
      if (s === 0 || rnd() < strong * (0.5 + density)) {
        const r = rnd();
        d += r < 0.35 ? 1 : r < 0.7 ? -1 : r < 0.85 ? 2 : -2;
        d = Math.max(-2 + lift, Math.min(8 + lift, d));
        motif.push([s, d]);
      }
    }
    for (let rep = 0; rep < 4; rep++) {
      const shift = rep === 1 ? 1 : rep === 3 ? -1 : 0;
      motif.forEach(([s, deg], k) => {
        // the last repeat lands on the root
        const last = rep === 3 && k === motif.length - 1;
        const next = k + 1 < motif.length ? motif[k + 1][0] : 32;
        notes.push([rep * 32 + s, last ? lift : deg + shift, Math.min(8, next - s)]);
      });
    }
    return notes;
  };
  const a = phrase(0);
  const b = phrase(2);
  const at = (list: [number, number, number][]) => {
    const m = new Map<number, [number, number]>();
    for (const [s, deg, len] of list) m.set(s, [deg, len]);
    return m;
  };
  return { a: at(a), b: at(b) };
}

interface Ctx {
  a: Chip;
  tr: AgeTrack;
  t: number;
  /** a 16th */
  d: number;
  bar: number;
  pos: number;
  p: ReturnType<typeof part>;
  /** the chord's root (midi) and its triad */
  chord: number;
  triad: number[];
  /** a melody note starting now: midi, length in 16ths */
  mel: [number, number] | null;
  /** the drum pattern's letter at this step ('.' = nothing) */
  hit: (row: number) => string;
}

type Band = (c: Ctx) => void;

function song(tr: AgeTrack, band: Band): Song {
  const tune = compose(tr);
  const scale = SCALES[tr.scale];
  return {
    bars: BARS,
    bpm: () => tr.bpm,
    step(a, s, t, _i, d) {
      const bar = Math.floor(s / 16) % BARS;
      const pos = s % 16;
      const p = part(bar);
      const chordDeg = tr.prog[bar % tr.prog.length];
      const chord = degree(scale, tr.root, chordDeg);
      const triad = [0, 2, 4].map((k) => degree(scale, tr.root, chordDeg + k));
      let mel: [number, number] | null = null;
      if (p.p === 'a' || p.p === 'b') {
        const n = (p.p === 'a' ? tune.a : tune.b).get(p.i * 16 + pos);
        if (n) mel = [degree(scale, tr.root + 12, chordDeg + n[0]), n[1]];
      }
      const swing = tr.swing && pos % 2 === 1 ? tr.swing * d : 0;
      band({
        a,
        tr,
        t: t + swing,
        d,
        bar,
        pos,
        p,
        chord,
        triad,
        mel,
        hit: (row) => tr.drums[row]?.[pos] ?? '.',
      });
    },
  };
}

// ------------------------------------------------------------------ stone age

/** bongos, sticks, rattles, claps, a log drum, a hummed drone and a bone flute */
const STONE: Band = ({ a, t, d, pos, p, chord, mel, hit }) => {
  const bus = a.room;
  const end = p.p === 'outro' && p.i === 3;
  // row 0: bongos (h high, l low), row 1: sticks (x) / claps (c), row 2: rattle (s soft, S loud),
  // row 3: log drum (o)
  const b = hit(0);
  if (b === 'h' || b === 'l') {
    const f = b === 'h' ? 420 : 290;
    a.synth({
      freq: f,
      from: f * 1.5,
      glide: 0.02,
      t,
      dur: 0.14,
      wave: 'sine',
      hold: 0,
      cutoff: 3000,
      vol: 0.2,
      bus,
    });
    a.noise({ t, dur: 0.012, vol: 0.03, hp: 2500, bus });
  }
  const k = hit(1);
  if (k === 'x') {
    a.tone({ freq: 2300, t, dur: 0.035, wave: 'sine', vol: 0.07, bus });
    a.noise({ t, dur: 0.02, vol: 0.05, hp: 3500, bus });
  } else if (k === 'c') {
    a.noise({ t, dur: 0.06, vol: 0.12, hp: 1100, bus });
    a.noise({ t: t + 0.012, dur: 0.08, vol: 0.09, hp: 1300, bus });
  }
  const s = hit(2);
  if (s !== '.' && !end)
    a.noise({ t, dur: s === 'S' ? 0.09 : 0.05, vol: s === 'S' ? 0.06 : 0.03, hp: 6000, bus });
  if (hit(3) === 'o') {
    const f = midi(chord - 24);
    a.synth({
      freq: f,
      from: f * 1.4,
      glide: 0.04,
      t,
      dur: 0.35,
      wave: 'sine',
      hold: 0.1,
      cutoff: 900,
      vol: 0.32,
      bus,
    });
  }
  if (p.p === 'intro') return;
  // the hummed drone: root and fifth, a bar long
  if (pos === 0 && !end)
    a.synth({
      freq: midi(chord - 12),
      t,
      dur: d * 16,
      wave: 'triangle',
      attack: 0.25,
      hold: 0.8,
      cutoff: 500,
      voices: 2,
      detune: 7,
      vol: 0.06,
      bus: a.hall,
    });
  if (mel)
    a.synth({
      freq: midi(mel[0]),
      t,
      dur: Math.max(d * mel[1], 0.12),
      wave: 'sine',
      attack: 0.03,
      hold: 0.7,
      cutoff: 2400,
      vibrato: 14,
      vol: 0.09,
      bus: a.hall,
    });
  if (mel) a.noise({ t, dur: 0.05, vol: 0.012, hp: 4000, bus });
};

// ------------------------------------------------------------------ medieval

/** lute, recorder, a bagpipe drone, frame drum and tambourine */
const MEDIEVAL: Band = ({ a, t, d, pos, p, chord, triad, mel, hit }) => {
  const bus = a.hall;
  // row 0: frame drum (D deep, d light), row 1: tambourine (t), row 2: lute pattern (n: note)
  const fd = hit(0);
  if (fd === 'D' || fd === 'd') {
    const f = fd === 'D' ? 95 : 150;
    a.synth({
      freq: f,
      from: f * 1.3,
      glide: 0.03,
      t,
      dur: 0.25,
      wave: 'sine',
      hold: 0.05,
      cutoff: 800,
      vol: 0.26,
      bus: a.room,
    });
    a.noise({ t, dur: 0.03, vol: 0.03, hp: 800, bus: a.room });
  }
  if (hit(1) === 't') a.noise({ t, dur: 0.07, vol: 0.035, hp: 7000, bus: a.room });
  if (p.p === 'outro' && p.i === 3) return;
  // the drone: root + fifth, sustained (a bagpipe / hurdy-gurdy)
  if (pos === 0 && p.p !== 'intro')
    for (const n of [chord - 24, chord - 17])
      a.synth({
        freq: midi(n),
        t,
        dur: d * 16 + 0.05,
        wave: 'sawtooth',
        attack: 0.06,
        hold: 0.9,
        cutoff: 650,
        q: 2,
        vol: 0.035,
        bus,
      });
  // the lute: picked chord tones
  if (hit(2) === 'n') {
    const k = Math.floor(pos / 2) % 4;
    const n = k === 3 ? triad[1] + 12 : triad[k];
    a.synth({
      freq: midi(n),
      t,
      dur: 0.5,
      wave: 'triangle',
      hold: 0,
      cutoff: 2600,
      vol: 0.09,
      bus,
    });
    a.synth({
      freq: midi(n),
      t,
      dur: 0.25,
      wave: a.pulse25,
      hold: 0,
      cutoff: 1800,
      vol: 0.025,
      bus,
    });
  }
  if (mel) {
    // the recorder: a sine with a little breath of triangle
    const dur = Math.max(d * mel[1] * 0.95, 0.1);
    const freq = midi(mel[0]);
    a.synth({
      freq,
      t,
      dur,
      wave: 'sine',
      attack: 0.02,
      hold: 0.75,
      cutoff: 3500,
      vibrato: 9,
      vol: 0.08,
      bus,
    });
    a.synth({
      freq,
      t,
      dur,
      wave: 'triangle',
      attack: 0.02,
      hold: 0.75,
      cutoff: 2000,
      vol: 0.03,
      bus,
    });
  }
};

// ------------------------------------------------------------------ gunpowder

/** harpsichord, fife, snare rolls, timpani and low strings */
const GUNPOWDER: Band = ({ a, t, d, pos, p, chord, triad, mel, hit }) => {
  const bus = a.room;
  // row 0: snare (x hit, r roll), row 1: timpani (T), row 2: harpsichord (a arpeggio, c chord)
  const sn = hit(0);
  if (sn === 'x') a.noise({ t, dur: 0.09, vol: 0.09, hp: 1500, bus });
  else if (sn === 'r') {
    a.noise({ t, dur: 0.04, vol: 0.05, hp: 1800, bus });
    a.noise({ t: t + d / 2, dur: 0.04, vol: 0.045, hp: 1800, bus });
  }
  if (hit(1) === 'T') {
    const f = midi(chord - 24);
    a.synth({
      freq: f,
      from: f * 1.15,
      glide: 0.05,
      t,
      dur: 0.6,
      wave: 'sine',
      hold: 0.1,
      cutoff: 700,
      vol: 0.28,
      bus: a.hall,
    });
  }
  if (p.p === 'intro' || (p.p === 'outro' && p.i === 3)) return;
  const h = hit(2);
  if (h === 'a') {
    // Alberti bass: low, high, middle, high
    const seq = [triad[0], triad[2], triad[1], triad[2]];
    const n = seq[pos % 4] - (pos % 4 === 0 ? 12 : 0);
    a.synth({
      freq: midi(n),
      t,
      dur: 0.22,
      wave: a.pulse12,
      hold: 0,
      cutoff: 4200,
      vol: 0.05,
      bus,
    });
  } else if (h === 'c')
    for (const n of triad)
      a.synth({
        freq: midi(n),
        t,
        dur: 0.3,
        wave: a.pulse12,
        hold: 0,
        cutoff: 4000,
        vol: 0.035,
        bus,
      });
  // low strings on the beat
  if (pos % 4 === 0)
    a.synth({
      freq: midi(chord - 24),
      t,
      dur: d * 3.5,
      wave: 'sawtooth',
      attack: 0.02,
      hold: 0.6,
      cutoff: 600,
      vol: 0.06,
      bus,
    });
  if (mel) {
    // the fife: an octave up, bright and breathy
    const dur = Math.max(d * mel[1] * 0.85, 0.08);
    a.synth({
      freq: midi(mel[0] + 12),
      t,
      dur,
      wave: a.pulse25,
      attack: 0.01,
      hold: 0.7,
      cutoff: 5000,
      vibrato: 7,
      vol: 0.04,
      bus,
    });
    a.synth({
      freq: midi(mel[0] + 12),
      t,
      dur,
      wave: 'sine',
      attack: 0.01,
      hold: 0.7,
      cutoff: 6000,
      vol: 0.04,
      bus,
    });
  }
};

// ------------------------------------------------------------------ modern

/** a rock kit, distorted power chords, bass and a lead synth */
const MODERN: Band = ({ a, t, d, pos, p, chord, mel, hit }) => {
  const bus = a.musicBus;
  // row 0: kick (k), row 1: snare (s) / clap, row 2: hats (h closed, o open), row 3: guitar
  // (p palm-muted, P open chord, - ring on)
  if (hit(0) === 'k') a.kick(t, 0.55);
  if (hit(1) === 's') {
    a.noise({ t, dur: 0.14, vol: 0.12, hp: 1200, bus });
    a.tone({ freq: 190, slide: 150, t, dur: 0.08, wave: 'triangle', vol: 0.12, bus });
  }
  const hh = hit(2);
  if (hh === 'h') a.noise({ t, dur: 0.03, vol: 0.03, hp: 8000, bus });
  else if (hh === 'o') a.noise({ t, dur: 0.18, vol: 0.035, hp: 7000, bus });
  if (p.p === 'intro' && p.i < 2) return;
  if (p.p === 'outro' && p.i === 3) return;
  const g = hit(3);
  if (g === 'p' || g === 'P') {
    const open = g === 'P';
    for (const n of [chord - 12, chord - 5, chord])
      a.synth({
        freq: midi(n),
        t,
        dur: open ? d * 6 : d * 0.9,
        wave: 'sawtooth',
        voices: 2,
        detune: 8,
        hold: open ? 0.7 : 0.3,
        cutoff: open ? 2600 : 1300,
        vol: 0.05,
        bus: a.driveBus,
      });
  }
  // bass: 8ths on the root
  if (pos % 2 === 0)
    a.synth({
      freq: midi(chord - 24),
      t,
      dur: d * 1.8,
      wave: 'square',
      hold: 0.5,
      cutoff: 450,
      vol: 0.09,
      bus,
    });
  if (mel && p.p !== 'intro')
    a.synth({
      freq: midi(mel[0]),
      t,
      dur: Math.max(d * mel[1], 0.1),
      wave: 'sawtooth',
      voices: 2,
      detune: 6,
      attack: 0.01,
      hold: 0.75,
      cutoff: 3200,
      vibrato: 12,
      vol: 0.045,
      bus,
    });
};

// ------------------------------------------------------------------ the tracks

const STONE_TRACKS: AgeTrack[] = [
  {
    key: 'fireDance',
    bpm: 108,
    root: 57,
    scale: 'pent',
    prog: [0, 0, 3, 2],
    seed: 11,
    drums: ['h.lhh.l.h.lhl.l.', 'x...x...x...x...', 's.s.S.s.s.s.S.s.', 'o.....o...o.....'],
  },
  {
    key: 'mammothHunt',
    bpm: 118,
    root: 52,
    scale: 'pent',
    prog: [0, 3, 0, 4],
    seed: 23,
    density: 0.7,
    drums: ['l.l.h.l.l.l.h.hh', '..c...c...c..cc.', 'SsSsSsSsSsSsSsSs', 'o..o..o...o..o..'],
  },
  {
    key: 'caveEcho',
    bpm: 92,
    root: 55,
    scale: 'dorian',
    prog: [0, 0, 4, 3],
    seed: 37,
    density: 0.35,
    drums: ['h...l.h...l.h.l.', 'x.....x.x.....x.', 's...s...s...s...', 'o.......o.......'],
  },
  {
    key: 'boneFlute',
    bpm: 100,
    root: 60,
    scale: 'pentMaj',
    prog: [0, 2, 3, 0],
    seed: 41,
    density: 0.55,
    swing: 0.25,
    drums: ['h.hl.hl.h.hl.hl.', 'x..x..x.x..x..x.', '..s...s...s...S.', 'o.......o..o....'],
  },
  {
    key: 'drumCircle',
    bpm: 114,
    root: 50,
    scale: 'pent',
    prog: [0, 0, 1, 4],
    seed: 59,
    density: 0.45,
    drums: ['hlhlhllhhlhlhlhh', 'c.x.c.x.c.x.ccx.', 's.S.s.S.s.S.s.S.', 'o..o.o..o..o.o..'],
  },
];

const MEDIEVAL_TRACKS: AgeTrack[] = [
  {
    key: 'tavernJig',
    bpm: 132,
    root: 62,
    scale: 'mixo',
    prog: [0, 6, 0, 4],
    seed: 101,
    density: 0.75,
    drums: ['D..d..D.d.d.D..d', '..t...t...t...t.', 'n.n.n.n.n.n.n.n.'],
  },
  {
    key: 'castleGate',
    bpm: 100,
    root: 57,
    scale: 'dorian',
    prog: [0, 3, 6, 0],
    seed: 113,
    density: 0.45,
    drums: ['D.......D...d...', '....t.......t...', 'n...n...n...n...'],
  },
  {
    key: 'pilgrimRoad',
    bpm: 112,
    root: 60,
    scale: 'minor',
    prog: [0, 5, 6, 4],
    seed: 127,
    density: 0.5,
    drums: ['D...d...D...d...', '..t...t...t...t.', 'n.n.n.n.n.n.n.n.'],
  },
  {
    key: 'knightsVow',
    bpm: 96,
    root: 55,
    scale: 'major',
    prog: [0, 4, 5, 3],
    seed: 131,
    density: 0.4,
    drums: ['D.....D.D.......', '........t.......', 'n..n..n.n..n..n.'],
  },
  {
    key: 'marketDay',
    bpm: 124,
    root: 64,
    scale: 'dorian',
    prog: [0, 0, 6, 3],
    seed: 149,
    density: 0.65,
    swing: 0.2,
    drums: ['D.dd..d.D.dd..d.', 't.t.t.t.t.t.t.t.', 'n.n.n.n.n.n.n.n.'],
  },
];

const GUNPOWDER_TRACKS: AgeTrack[] = [
  {
    key: 'musketMarch',
    bpm: 112,
    root: 58,
    scale: 'major',
    prog: [0, 4, 0, 4],
    seed: 211,
    density: 0.6,
    drums: ['x.rrx.x.x.rrx.x.', 'T.......T.......', 'aaaaaaaaaaaaaaaa'],
  },
  {
    key: 'royalCourt',
    bpm: 100,
    root: 62,
    scale: 'major',
    prog: [0, 3, 4, 0],
    seed: 223,
    density: 0.55,
    drums: ['................', 'T...............', 'aaaaaaaaaaaaaaaa'],
  },
  {
    key: 'cannonade',
    bpm: 120,
    root: 57,
    scale: 'harmonic',
    prog: [0, 3, 4, 4],
    seed: 239,
    density: 0.6,
    drums: ['rrrrx...rrrrx.x.', 'T..T....T..T..T.', 'c...c...c...c.c.'],
  },
  {
    key: 'grenadiers',
    bpm: 116,
    root: 60,
    scale: 'mixo',
    prog: [0, 0, 3, 4],
    seed: 251,
    density: 0.65,
    drums: ['x.x.rrx.x.x.rrx.', 'T...T...T...T...', 'c.c.c.c.c.c.c.c.'],
  },
  {
    key: 'powderKeg',
    bpm: 126,
    root: 55,
    scale: 'minor',
    prog: [0, 5, 3, 4],
    seed: 263,
    density: 0.7,
    drums: ['x.rrx.rrx.rrxrrr', 'T.....T.T.....T.', 'aaaaaaaaaaaaaaaa'],
  },
];

const MODERN_TRACKS: AgeTrack[] = [
  {
    key: 'steelRain',
    bpm: 132,
    root: 52,
    scale: 'minor',
    prog: [0, 5, 3, 6],
    seed: 307,
    density: 0.55,
    drums: ['k.....k.k.....k.', '....s.......s...', 'h.h.h.h.h.h.h.o.', 'p.p.p.p.P...p.p.'],
  },
  {
    key: 'frontline',
    bpm: 140,
    root: 50,
    scale: 'phrygian',
    prog: [0, 1, 0, 6],
    seed: 311,
    density: 0.6,
    drums: ['k.k...k.k.k...k.', '....s.......s..s', 'hhhhhhhhhhhhhhhh', 'pppp.pppP.......'],
  },
  {
    key: 'tankRush',
    bpm: 128,
    root: 45,
    scale: 'dorian',
    prog: [0, 0, 3, 4],
    seed: 331,
    density: 0.5,
    drums: ['k...k...k...k...', '....s.......s...', '..h...h...h...o.', 'P.......P...p.p.'],
  },
  {
    key: 'deadZone',
    bpm: 120,
    root: 55,
    scale: 'minor',
    prog: [0, 6, 5, 4],
    seed: 347,
    density: 0.4,
    drums: ['k.......k.k.....', '....s.......s...', 'h.h.h.h.h.h.h.h.', 'P...............'],
  },
  {
    key: 'airstrike',
    bpm: 138,
    root: 47,
    scale: 'harmonic',
    prog: [0, 5, 4, 0],
    seed: 353,
    density: 0.65,
    drums: ['k.k.k.k.k.k.k.k.', '....s.......s.s.', 'h.o.h.o.h.o.h.o.', 'p.p.p.p.p.p.P...'],
  },
];

const make = (list: AgeTrack[], band: Band) =>
  Object.fromEntries(list.map((tr) => [tr.key, song(tr, band)]));

export const AGE_SONGS: Record<string, Song> = {
  ...make(STONE_TRACKS, STONE),
  ...make(MEDIEVAL_TRACKS, MEDIEVAL),
  ...make(GUNPOWDER_TRACKS, GUNPOWDER),
  ...make(MODERN_TRACKS, MODERN),
};

/** the playlists, by age (the future plays `rave`) */
export const AGE_PLAYLISTS: Record<string, string[]> = {
  stoneAge: STONE_TRACKS.map((t) => t.key),
  medieval: MEDIEVAL_TRACKS.map((t) => t.key),
  gunpowder: GUNPOWDER_TRACKS.map((t) => t.key),
  modern: MODERN_TRACKS.map((t) => t.key),
};
export const AGE_BARS = BARS;
