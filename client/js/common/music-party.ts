/**
 * Party music: the genres of the lobby's menu music that the chiptunes, the techno and the puzzle
 * games' jazz and lofi don't cover – synthwave, disco & funk, reggae & ska, latin, four tracks each –
 * and five tunes for the podium (the `victory` playlist, next to the good old victory lap).
 *
 * A track is data (PartyTrack): a tune in two parts with its chords, and the band that plays it. They
 * all go intro, A A B A, a solo or the B part once more, A, a last chord. Written with the arranger
 * (audio/arranger.ts); every intensity plays the same notes. A track with a `rush` (those that Vollgas
 * plays, too, see music-kart.ts) gets faster above intensity 0.5, which the menu never reaches.
 */
import {
  form,
  parseChart,
  track,
  type BassStyle,
  type KeysStyle,
  type PatternName,
  type VoiceName,
} from './audio/arranger.ts';
import type { Song } from './audio/songs.ts';

export interface PartyTrack {
  bpm: number;
  /** so many bpm more at the top: from intensity 0.5 up, so a race's last lap is the fastest */
  rush?: number;
  seed: number;
  /** how loud, to match the others (default 1) */
  level?: number;
  /** late off-beat eighths / sixteenths (see the arranger's TrackOptions) */
  swing8?: number;
  swing16?: number;
  /** the band alone: drums and bass at once, the chords from its middle on */
  intro: string;
  /** chords and tune of the two parts */
  a: [chart: string, tune: string];
  b: [chart: string, tune: string];
  /** who plays the tune: the first time, the second time, in the B part (`shift`: semitones) */
  lead: [VoiceName, VoiceName, VoiceName];
  shift?: [number, number, number];
  /** who improvises over the A part (nobody: the B part comes again) */
  solo?: VoiceName;
  keys: { voice: VoiceName; style: KeysStyle; v?: number; lo?: number };
  /** held chords below it in the first B part and the last A */
  pad?: { voice: VoiceName; v?: number; lo?: number };
  /** a running figure of chord tones (see Arranger.arp) */
  arp?: { voice: VoiceName; pattern: number[]; v?: number; lo?: number };
  bass: { voice: VoiceName; style: BassStyle; v?: number; lo?: number };
  /** a second line on the roots with the bass: the power chords of a guitar (voice `fuzz`) */
  guitar?: { voice: VoiceName; style: BassStyle; v?: number; lo?: number };
  drums: PatternName;
  fill?: PatternName;
  /** the last chord, held for two bars */
  end: string;
}

export function party(o: PartyTrack): Song {
  const { bpm, rush = 0, seed, level, swing8, swing16, keys, bass, guitar, pad, arp } = o;
  const song = track({ bpm, seed, level, swing8, swing16, loose: 0.04 }, (b) => {
    const band = (bar: number, chart: string, n: number) => {
      b.keys(bar, chart, keys.style, keys);
      if (arp) b.arp(bar, chart, arp.voice, arp.pattern, arp);
      b.bass(bar, chart, bass.style, bass);
      if (guitar) b.bass(bar, chart, guitar.style, guitar);
      b.drums(bar, n, o.drums, { fill: o.fill });
    };
    const intro = o.intro.split('|');
    const half = intro.length / 2;
    b.drums(0, intro.length, o.drums, { v: 0.8, fill: o.fill });
    b.bass(0, o.intro, bass.style, bass);
    b.keys(half, intro.slice(half).join('|'), keys.style, keys);
    if (arp) b.arp(0, o.intro, arp.voice, arp.pattern, arp);
    const [first, second, third] = o.lead;
    const [s1, s2, s3] = o.shift ?? [0, 0, 0];
    const [chartA, tuneA] = o.a;
    const [chartB, tuneB] = o.b;
    const partA = { chart: chartA, melody: tuneA, voice: first, shift: s1 };
    const partB = { chart: chartB, melody: tuneB, voice: third, shift: s3 };
    const parts = [
      partA,
      { ...partA, voice: second, shift: s2 },
      partB,
      partA,
      o.solo ? { chart: chartA, voice: o.solo, solo: true } : partB,
      partA,
    ];
    const end = form(b, intro.length, parts, band);
    if (pad) {
      const bars = parseChart(chartA).length;
      b.keys(intro.length + 2 * bars, chartB, 'hold', pad);
      b.keys(end - bars, chartA, 'hold', pad);
    }
    const last = `${o.end} | ${o.end}`;
    b.keys(end, last, 'hold', { voice: pad?.voice ?? keys.voice, v: pad?.v, lo: pad?.lo });
    b.bass(end, last, 'hold', bass);
    if (guitar) b.bass(end, last, 'hold', guitar);
    b.drums(end, 1, 'crash');
    return end + 2;
  });
  return rush ? { ...song, bpm: (i) => bpm + rush * Math.max(0, 2 * i - 1) } : song;
}

// -------------------------------------------------------------- synthwave

const neonHighway = party({
  bpm: 108,
  rush: 12,
  seed: 101,
  intro: 'Am | F | C | G',
  a: [
    'Am | F | C | G | Am | F | Dm | E',
    `A4 - C5 - E5 - - D5 | C5 - - A4 C5 - - - | G4 - C5 - E5 - D5 C5 | D5 - - B4 G4 - - - |
     A4 - C5 - E5 - - G5 | F5 - - E5 C5 - - - | D5 - F5 - A5 - F5 D5 | E5 - - - G#4 - B4 - `,
  ],
  b: [
    'F | G | Em | Am | F | G | Am | Am',
    `A5 - - G5 F5 - C5 - | B4 - D5 - G5 - - - | G5 - - E5 B4 - - - | C5 - - B4 A4 - - - |
     A4 - C5 - F5 - A5 - | G5 - - D5 B4 - D5 - | C5 - - B4 A4 - - - | A4 - - - - - . . `,
  ],
  lead: ['lead', 'lead', 'lead'],
  shift: [0, 12, 0],
  keys: { voice: 'poly', style: 'hold', lo: 52 },
  arp: { voice: 'seq', pattern: [0, 1, 2, 1, 3, 1, 2, 1, 0, 1, 2, 1, 3, 1, 2, 1], v: 0.6, lo: 57 },
  bass: { voice: 'synbass', style: 'drive', lo: 33 },
  drums: 'wave',
  fill: 'waveFill',
  end: 'Am',
});

const arcadeNights = party({
  bpm: 118,
  rush: 12,
  seed: 102,
  intro: 'Em | Em | C | D',
  a: [
    'Em | C | D | Bm | Em | C | D | D',
    `B4 . B4 E5 - D5 B4 - | G4 - - E4 G4 - C5 - | A4 . A4 D5 - C5 A4 - | F#4 - - A4 B4 - D5 - |
     B4 . B4 E5 - F#5 G5 - | E5 - - D5 C5 - G4 - | A4 - D5 - F#5 - A5 - | F#5 - - - D5 - - . `,
  ],
  b: [
    'C | D | Em | Em | C | D | G | B',
    `G5 - - E5 C5 - E5 - | F#5 - - D5 A4 - D5 - | E5 - - - B4 - G4 - | B4 - - - - - . . |
     E5 - G5 - - E5 C5 - | D5 - F#5 - - A5 F#5 - | G5 - - D5 B4 - D5 - | D#5 - - F#5 B5 - - . `,
  ],
  lead: ['lead', 'seq', 'lead'],
  shift: [0, 12, 0],
  solo: 'lead',
  keys: { voice: 'poly', style: 'offbeat', v: 1.2, lo: 52 },
  pad: { voice: 'poly', v: 0.8, lo: 52 },
  bass: { voice: 'synbass', style: 'octave', lo: 33 },
  drums: 'wave',
  fill: 'waveFill',
  end: 'Em',
});

const sunsetDrive = party({
  bpm: 92,
  seed: 103,
  intro: 'Dmaj7 | Bm7 | Gmaj7 | A',
  a: [
    'Dmaj7 | Bm7 | Gmaj7 | A | Dmaj7 | Bm7 | Gmaj7 | A',
    `F#5 - - - E5 - D5 - | D5 - - C#5 B4 - - - | B4 - D5 - F#5 - - D5 | E5 - - - C#5 - - - |
     F#5 - - - A5 - F#5 - | D5 - - F#5 A5 - - - | B5 - - A5 F#5 - D5 - | E5 - - - - - . . `,
  ],
  b: [
    'Gmaj7 | A | F#m7 | Bm7 | Gmaj7 | A | D | D',
    `B4 - - D5 G5 - F#5 - | E5 - - C#5 A4 - - - | C#5 - - E5 A5 - F#5 - | D5 - - - F#5 - - - |
     G5 - - F#5 D5 - B4 - | C#5 - E5 - A5 - G5 E5 | F#5 - - E5 D5 - - - | D5 - - - - - . . `,
  ],
  lead: ['lead', 'sax', 'lead'],
  shift: [0, -12, 0],
  keys: { voice: 'poly', style: 'hold', lo: 50 },
  arp: { voice: 'seq', pattern: [0, 2, 1, 2, 3, 2, 1, 2], v: 0.7, lo: 62 },
  bass: { voice: 'synbass', style: 'drive', v: 0.9, lo: 34 },
  drums: 'cruise',
  fill: 'waveFill',
  end: 'Dmaj9',
});

const laserGrid = party({
  bpm: 124,
  rush: 12,
  seed: 104,
  intro: 'Dm | Dm | Bb | C',
  a: [
    'Dm | Dm | Bb | C | Dm | Dm | Gm | A',
    `D5 - D5 - F5 - E5 D5 | A4 - - - . . A4 C5 | D5 - F5 - Bb5 - A5 F5 | G5 - - E5 C5 - - - |
     D5 - D5 - F5 - G5 A5 | F5 - - D5 A4 - - . | Bb4 - D5 - G5 - F5 D5 | E5 - - - C#5 - - . `,
  ],
  b: [
    'Bb | C | Am | Dm | Gm | Bb | A | A',
    `F5 - - D5 Bb4 - D5 - | G5 - - E5 C5 - E5 - | E5 - C5 - A4 - C5 - | D5 - - - F5 - - - |
     G5 - - Bb5 - - G5 - | F5 - - D5 - - Bb4 - | C#5 - E5 - A5 - - - | G5 - - - E5 - - . `,
  ],
  lead: ['lead', 'lead', 'seq'],
  shift: [0, 0, 12],
  solo: 'lead',
  keys: { voice: 'poly', style: 'stab', v: 1.2, lo: 53 },
  arp: { voice: 'seq', pattern: [0, 0, 2, 0, 1, 0, 2, 0, 3, 0, 2, 0, 1, 0, 2, 0], v: 0.55, lo: 62 },
  pad: { voice: 'poly', v: 0.9, lo: 53 },
  bass: { voice: 'synbass', style: 'drive', lo: 33 },
  drums: 'wave',
  fill: 'waveFill',
  end: 'Dm',
});

// ----------------------------------------------------------- disco & funk

const mirrorBall = party({
  bpm: 118,
  rush: 12,
  seed: 111,
  intro: 'Am7 | Am7 | Dm7 | E7',
  a: [
    'Am7 | Am7 | Dm7 | G7 | Cmaj7 | Fmaj7 | Bm7b5 | E7',
    `E5 - - C5 A4 - C5 E5 | G5 - E5 - - - . . | F5 - - D5 A4 - D5 F5 | D5 - B4 - - - . . |
     E5 - - G5 - - E5 C5 | A4 - C5 - E5 - C5 - | D5 - - F5 - - A5 - | G#5 - - - E5 - - . `,
  ],
  b: [
    'Fmaj7 | G | Em7 | Am7 | Dm7 | G7 | Cmaj7 | E7',
    `A5 . A5 G5 - E5 C5 - | B4 - D5 - G5 - - - | G5 . G5 E5 - D5 B4 - | C5 - - - A4 - - - |
     F5 - D5 - A4 - D5 - | F5 - - D5 B4 - G4 - | E5 - - - G5 - E5 - | D5 - B4 - G#4 - - . `,
  ],
  lead: ['violin', 'brass', 'violin'],
  shift: [12, 0, 0],
  solo: 'rhodes',
  keys: { voice: 'clav', style: 'funk', v: 0.8, lo: 57 },
  pad: { voice: 'strings', v: 1.3, lo: 57 },
  bass: { voice: 'slap', style: 'octave', lo: 33 },
  drums: 'disco',
  fill: 'discoFill',
  end: 'Am9',
});

const rollerSkates = party({
  bpm: 110,
  rush: 11,
  seed: 112,
  intro: 'Fmaj7 | Fmaj7 | Gm7 | C7',
  a: [
    'Fmaj7 | Em7 A7 | Dm7 | Cm7 F7 | Bbmaj7 | Am7 | Gm7 | C7',
    `A4 - C5 - E5 - C5 - | D5 - B4 - C#5 - E5 - | F5 - - D5 A4 - - - | Eb5 - - C5 A4 - C5 - |
     D5 - - F5 A5 - F5 - | E5 - - C5 G4 - - - | Bb4 - D5 - F5 - D5 - | E5 - - - . . . . `,
  ],
  b: [
    'Bbmaj7 | C7 | Am7 | Dm7 | Gm7 | C7 | Fmaj7 | Fmaj7',
    `F5 . F5 - D5 - F5 - | E5 . E5 - C5 - Bb4 - | C5 - E5 - G5 - E5 - | F5 - - - D5 - - - |
     D5 . D5 - Bb4 - D5 - | E5 - G5 - Bb5 - G5 - | A5 - - G5 E5 - C5 - | A4 - - - - - . . `,
  ],
  lead: ['flute', 'brass', 'violin'],
  shift: [12, 0, 0],
  solo: 'vibes',
  keys: { voice: 'rhodes', style: 'comp', v: 1.1, lo: 55 },
  pad: { voice: 'strings', v: 1.2, lo: 57 },
  bass: { voice: 'slap', style: 'octave', lo: 34 },
  drums: 'disco',
  fill: 'discoFill',
  end: 'Fmaj9',
});

const slapHappy = party({
  bpm: 102,
  seed: 113,
  level: 1.35,
  swing16: 0.15,
  intro: 'Em7 | Em7 | A7 | A7',
  a: [
    'Em7 | Em7 | A7 | A7 | Em7 | Em7 | C7 | B7',
    `. . B4 D5 E5 - - - | . . G5 - E5 D5 B4 - | . . A4 C#5 E5 - - - | . . G5 - E5 C#5 A4 - |
     . . B4 D5 E5 - G5 - | E5 - D5 - B4 - - - | C5 - E5 - G5 - Bb5 - | A5 - F#5 - D#5 - - . `,
  ],
  b: [
    'Am7 | D7 | Gmaj7 | Cmaj7 | Am7 | D7 | Em7 | Em7',
    `C5 - - E5 - - G5 - | F#5 - - D5 - - A4 - | B4 - D5 - F#5 - D5 - | E5 - - - G5 - - - |
     C5 - E5 - A5 - G5 E5 | F#5 - - D5 C5 - A4 - | B4 - - D5 E5 - - - | E5 - - - - - . . `,
  ],
  lead: ['brass', 'sax', 'brass'],
  shift: [0, -12, 0],
  solo: 'organ',
  keys: { voice: 'clav', style: 'funk', lo: 55 },
  pad: { voice: 'organ', v: 0.7, lo: 55 },
  bass: { voice: 'slap', style: 'funk', lo: 33 },
  drums: 'funk',
  fill: 'discoFill',
  end: 'Em7',
});

const platformShoes = party({
  bpm: 122,
  rush: 12,
  seed: 114,
  intro: 'Gm7 | C9 | Gm7 | C9',
  a: [
    'Gm7 | C9 | Gm7 | C9 | Ebmaj7 | F7 | Dm7 | Gm7',
    `G4 Bb4 D5 - F5 - D5 - | E5 - D5 C5 G4 - - - | G4 Bb4 D5 - F5 - G5 - | E5 - - C5 Bb4 - - - |
     Bb4 - D5 - G5 - - F5 | Eb5 - C5 - A4 - C5 - | D5 - - F5 A5 - F5 - | G5 - - - - - . . `,
  ],
  b: [
    'Ebmaj7 | F7 | Gm7 | Gm7 | Ebmaj7 | F7 | D7 | D7',
    `G5 - - - D5 - Bb4 - | A4 - C5 - F5 - Eb5 - | D5 - - - F5 - - - | G5 - F5 D5 Bb4 - - - |
     G5 - - - Bb5 - G5 - | F5 - Eb5 - C5 - A4 - | F#4 - A4 - C5 - D5 - | F#5 - - - A5 - - . `,
  ],
  lead: ['brass', 'lead', 'violin'],
  solo: 'rhodes',
  keys: { voice: 'clav', style: 'funk', v: 0.9, lo: 55 },
  pad: { voice: 'strings', v: 1.3, lo: 55 },
  bass: { voice: 'slap', style: 'octave', lo: 34 },
  drums: 'disco',
  fill: 'discoFill',
  end: 'Gm9',
});

// ----------------------------------------------------------- reggae & ska

const hammockTime = party({
  bpm: 76,
  seed: 121,
  swing16: 0.2,
  intro: 'G | Em | C | D',
  a: [
    'G | G | C | D | G | Em | C | D',
    `B4 - D5 - - B4 G4 - | A4 - B4 - - - . . | C5 - E5 - - D5 C5 - | D5 - - A4 - - . . |
     B4 - D5 - - G5 D5 - | E5 - - B4 - - G4 - | E5 - D5 - C5 - E5 - | D5 - - - - - . . `,
  ],
  b: [
    'C | D | Bm | Em | C | D | G | G',
    `E5 - G5 - - E5 C5 - | F#5 - D5 - - - A4 - | D5 - F#5 - - D5 B4 - | G5 - E5 - - - . . |
     E5 - C5 - G4 - C5 - | D5 - F#5 - A5 - F#5 - | G5 - - D5 B4 - - - | G4 - - - - - . . `,
  ],
  lead: ['organ', 'brass', 'organ'],
  shift: [0, -12, 0],
  keys: { voice: 'chop', style: 'offbeat', lo: 57 },
  bass: { voice: 'sub', style: 'reggae', v: 1.1, lo: 33 },
  drums: 'oneDrop',
  fill: 'oneDropFill',
  end: 'G',
});

const coconutPost = party({
  bpm: 100,
  rush: 12,
  seed: 122,
  intro: 'C | F | G7 | C',
  a: [
    'C | F | G | C | Am | Dm | G7 | C',
    `G4 C5 E5 - C5 - G4 - | A4 C5 F5 - C5 - A4 - | B4 D5 G5 - F5 - D5 - | E5 - - C5 - - . . |
     E5 C5 A4 - C5 - E5 - | F5 D5 A4 - D5 - F5 - | G5 - F5 D5 B4 - D5 - | C5 - - - - - . . `,
  ],
  b: [
    'F | C | G | C | F | C | G7 | C',
    `A5 - F5 - C5 - F5 - | G5 - E5 - C5 - - - | D5 - G5 - B4 - D5 - | E5 - - - G5 - - - |
     A5 - F5 A5 - F5 C5 - | G5 - E5 G5 - E5 C5 - | F5 - D5 - B4 - G4 - | C5 - - - - - . . `,
  ],
  lead: ['steel', 'steel', 'steel'],
  shift: [0, 12, 0],
  solo: 'steel',
  keys: { voice: 'chop', style: 'offbeat', v: 0.8, lo: 55 },
  pad: { voice: 'organ', v: 0.6, lo: 55 },
  bass: { voice: 'sub', style: 'tumbao', v: 1.1, lo: 36 },
  drums: 'calypso',
  end: 'C6',
});

const islandBus = party({
  bpm: 152,
  rush: 12,
  seed: 123,
  intro: 'Am | Am | Dm | E7',
  a: [
    'Am | Am | Dm | E7 | Am | F | E7 | Am',
    `A4 - C5 - E5 - C5 - | A4 - - E5 - - D5 C5 | D5 - F5 - A5 - F5 - | E5 - - - G#4 - B4 - |
     A4 - C5 - E5 - A5 - | F5 - - C5 - - A4 - | B4 - D5 - G#5 - E5 - | A4 - - - . . . . `,
  ],
  b: [
    'Dm | Am | E7 | Am | Dm | Am | E7 | E7',
    `F5 . F5 . D5 - A4 - | E5 . E5 . C5 - A4 - | D5 . D5 . B4 - G#4 - | C5 - - - A4 - - - |
     F5 . F5 . A5 - F5 - | E5 . E5 . A5 - E5 - | D5 - B4 - G#4 - B4 - | E5 - - - - - . . `,
  ],
  lead: ['brass', 'sax', 'brass'],
  shift: [0, -12, 0],
  solo: 'organ',
  keys: { voice: 'chop', style: 'offbeat', lo: 57 },
  bass: { voice: 'upright', style: 'walk', v: 0.95, lo: 36 },
  drums: 'ska',
  fill: 'discoFill',
  end: 'Am',
});

const barefoot = party({
  bpm: 72,
  rush: 12,
  seed: 124,
  swing16: 0.2,
  intro: 'D | A | G | A',
  a: [
    'D | A | Bm | G | D | A | G | D',
    `F#5 - - - D5 - A4 - | E5 - - - C#5 - - - | D5 - - F#5 B5 - - - | B4 - D5 - G5 - - - |
     F#5 - - A5 - - F#5 D5 | E5 - C#5 - A4 - - - | B4 - D5 - G5 - D5 - | F#5 - - - D5 - - . `,
  ],
  b: [
    'G | D | Em7 | A | G | D | A7 | D',
    `D5 - G5 - - D5 B4 - | A4 - D5 - F#5 - - - | G5 - E5 - B4 - E5 - | C#5 - - E5 - - . . |
     D5 - G5 - B5 - G5 - | A5 - F#5 - D5 - - - | C#5 - E5 - G5 - E5 - | D5 - - - - - . . `,
  ],
  lead: ['nylon', 'flute', 'organ'],
  keys: { voice: 'chop', style: 'offbeat', v: 0.9, lo: 54 },
  bass: { voice: 'sub', style: 'reggae', v: 1.1, lo: 33 },
  drums: 'oneDrop',
  fill: 'oneDropFill',
  end: 'D6',
});

// ------------------------------------------------------------------ latin

const salsaPicante = party({
  bpm: 96,
  seed: 131,
  level: 1.12,
  intro: 'Am | Dm | E7 | Am',
  a: [
    'Am | Dm | E7 | Am | F | Dm | E7 | Am',
    `E5 - C5 E5 - - A4 - | F5 - D5 F5 - - A4 - | E5 - D5 B4 - - G#4 - | A4 - C5 - E5 - - - |
     A5 - F5 A5 - - C5 - | F5 - D5 A4 - - D5 - | E5 - G#5 - B5 - G#5 - | A5 - - - - - . . `,
  ],
  b: [
    'G | F | E7 | E7 | G | F | E7 | Am',
    `D5 . G5 . B4 - D5 - | C5 . F5 . A4 - C5 - | B4 . E5 . G#4 - B4 - | D5 - - - B4 - - - |
     G5 - - D5 - - B4 - | F5 - - C5 - - A4 - | E5 - D5 - B4 - G#4 - | A4 - - - - - . . `,
  ],
  lead: ['brass', 'flute', 'brass'],
  solo: 'piano',
  keys: { voice: 'piano', style: 'montuno', lo: 57 },
  bass: { voice: 'upright', style: 'tumbao', lo: 36 },
  drums: 'salsa',
  end: 'Am6',
});

const cabanaNights = party({
  bpm: 120,
  seed: 132,
  level: 1.15,
  intro: 'Gm7 | C7 | Gm7 | D7',
  a: [
    'Gm7 | C7 | Gm7 | C7 | Cm7 | F7 | Bbmaj7 | D7',
    `D5 - - Bb4 G4 - - - | E5 - - C5 Bb4 - G4 - | D5 - - F5 - - D5 Bb4 | C5 - - - . . . . |
     Eb5 - - C5 G4 - C5 - | A4 - C5 - Eb5 - - - | D5 - - F5 - - A5 - | F#5 - - - D5 - - . `,
  ],
  b: [
    'Cm7 | F7 | Bbmaj7 | Ebmaj7 | Cm7 | D7 | Gm | Gm',
    `G5 - Eb5 - C5 - Eb5 - | F5 - - - A4 - C5 - | D5 - F5 - A5 - F5 - | G5 - - - Bb4 - - - |
     Eb5 - G5 - - Eb5 C5 - | D5 - F#5 - - A5 F#5 - | G5 - - D5 Bb4 - - - | G4 - - - - - . . `,
  ],
  lead: ['mute', 'flute', 'brass'],
  solo: 'vibes',
  keys: { voice: 'organ', style: 'offbeat', lo: 55 },
  bass: { voice: 'upright', style: 'tumbao', lo: 36 },
  drums: 'chacha',
  end: 'Gm6',
});

const carnivalParade = party({
  bpm: 104,
  rush: 12,
  seed: 133,
  intro: 'D6 | D6 | Em7 | A7',
  a: [
    'D6 | D6 | Em7 | A7 | Em7 | A7 | D6 | D6',
    `F#5 . F#5 A5 - F#5 D5 - | B4 - D5 - - - . . | G5 . G5 B5 - G5 E5 - | C#5 - E5 - - - . . |
     B4 D5 E5 - G5 - E5 - | C#5 E5 G5 - A5 - G5 - | F#5 - - D5 - - A4 - | D5 - - - - - . . `,
  ],
  b: [
    'G6 | A7 | F#m7 | Bm7 | Em7 | A7 | D6 | A7',
    `B5 - - G5 D5 - G5 - | A5 - - E5 C#5 - E5 - | A5 - F#5 - C#5 - E5 - | D5 - - - F#5 - - - |
     G5 - E5 - B4 - E5 - | G5 - E5 - C#5 - A4 - | F#5 - - A5 - - F#5 - | E5 - - - C#5 - - . `,
  ],
  lead: ['flute', 'brass', 'brass'],
  solo: 'steel',
  keys: { voice: 'nylon', style: 'bossa', v: 1.1, lo: 57 },
  bass: { voice: 'upright', style: 'samba', lo: 36 },
  drums: 'samba',
  end: 'D6',
});

const mangoMambo = party({
  bpm: 102,
  rush: 10,
  seed: 134,
  level: 1.2,
  intro: 'C6 | C6 | G7 | G7',
  a: [
    'C6 | C6 | G7 | G7 | G7 | G7 | C6 | C7',
    `E5 G5 . E5 G5 . E5 - | A5 - G5 - E5 - C5 - | D5 F5 . D5 F5 . D5 - | B4 - D5 - G5 - - - |
     F5 . D5 . B4 - D5 - | G5 - F5 - D5 - B4 - | C5 - E5 - G5 - - - | Bb5 - - - G5 - - . `,
  ],
  b: [
    'F6 | F6 | C6 | A7 | Dm7 | G7 | C6 | C6',
    `A5 . F5 . D5 - C5 - | F5 - A5 - C6 - - - | G5 . E5 . C5 - G4 - | C#5 - E5 - G5 - - - |
     F5 - D5 - A4 - D5 - | B4 - D5 - F5 - G5 - | E5 - - G5 - - E5 - | C5 - - - - - . . `,
  ],
  lead: ['brass', 'sax', 'brass'],
  shift: [0, -12, 0],
  solo: 'piano',
  keys: { voice: 'piano', style: 'montuno', lo: 55 },
  bass: { voice: 'upright', style: 'tumbao', lo: 36 },
  drums: 'salsa',
  end: 'C6',
});

// ----------------------------------------------------------------- podium

// a stadium: brass over a big snare
const goldenCup = party({
  bpm: 128,
  seed: 141,
  intro: 'D | A',
  a: [
    'D | A | Bm | G | D | A | G | A',
    `D5 - - D5 F#5 - - - | E5 - - C#5 A4 - - - | D5 - F#5 - B5 - A5 - | G5 - - - - - D5 - |
     F#5 - - F#5 A5 - - - | A5 - - E5 C#5 - - - | B4 - D5 - G5 - B5 - | A5 - - - - - . . `,
  ],
  b: [
    'G | A | F#m | Bm | G | A | D | D',
    `B5 - - G5 D5 - G5 - | A5 - - E5 C#5 - E5 - | C#5 - F#5 - A5 - - - | F#5 - - D5 B4 - - - |
     G5 - - B5 - - G5 - | E5 - A5 - C#6 - A5 - | D6 - - - A5 - F#5 - | D5 - - - - - . . `,
  ],
  lead: ['brass', 'lead', 'brass'],
  keys: { voice: 'poly', style: 'hold', v: 1.1, lo: 54 },
  pad: { voice: 'strings', v: 1.2, lo: 62 },
  bass: { voice: 'synbass', style: 'drive', lo: 33 },
  drums: 'anthem',
  fill: 'waveFill',
  end: 'D',
});

// a marching band comes round the corner
const brassParade = party({
  bpm: 124,
  seed: 142,
  level: 1.2,
  intro: 'Bb | F7',
  a: [
    'Bb | F7 | F7 | Bb | Bb | Eb | F7 | Bb',
    `F5 - D5 Bb4 D5 - F5 - | Eb5 - C5 A4 C5 - - - | C5 - Eb5 F5 A5 - F5 - | D5 - F5 - Bb5 - - - |
     F5 - D5 Bb4 D5 - F5 - | G5 - Eb5 - Bb5 - G5 - | F5 - A5 - C6 - A5 - | Bb5 - - - . . . . `,
  ],
  b: [
    'Eb | Bb | F7 | Bb | Eb | Bb | C7 | F7',
    `G5 - - - Bb5 - G5 - | F5 - - - D5 - - - | Eb5 - C5 - A4 - C5 - | D5 - F5 - Bb4 - - - |
     G5 - - - Bb5 - Eb5 - | D5 - F5 - Bb5 - - - | E5 - G5 - Bb5 - G5 - | A5 - - - F5 - - . `,
  ],
  lead: ['brass', 'flute', 'brass'],
  shift: [0, 12, 0],
  keys: { voice: 'brass', style: 'oompah', v: 0.7, lo: 53 },
  bass: { voice: 'upright', style: 'oompah', v: 1.1, lo: 34 },
  drums: 'parade',
  end: 'Bb',
});

const discoChampion = party({
  bpm: 124,
  seed: 143,
  intro: 'F | G',
  a: [
    'F | G | Em | Am | F | G | C | C',
    `A4 . C5 . F5 - A5 - | G5 - - D5 - - B4 - | G5 . G5 . E5 - B4 - | C5 - E5 - A5 - - - |
     A5 . A5 . F5 - C5 - | B4 - D5 - G5 - B5 - | C6 - - G5 - - E5 - | C5 - - - - - . . `,
  ],
  b: [
    'Dm7 | G7 | Cmaj7 | Am7 | Dm7 | G7 | C | C',
    `F5 - - A5 - - F5 - | D5 - - F5 - - B4 - | E5 - G5 - B5 - G5 - | E5 - - - C5 - - - |
     D5 - F5 - A5 - C6 - | B5 - - G5 F5 - D5 - | E5 - - - G5 - - - | C6 - - - - - . . `,
  ],
  lead: ['brass', 'violin', 'violin'],
  solo: 'lead',
  keys: { voice: 'piano', style: 'offbeat', v: 1.1, lo: 57 },
  pad: { voice: 'strings', v: 1.3, lo: 57 },
  bass: { voice: 'slap', style: 'octave', lo: 34 },
  drums: 'disco',
  fill: 'discoFill',
  end: 'C',
});

const sambaTrophy = party({
  bpm: 106,
  seed: 144,
  intro: 'G6 | D7',
  a: [
    'G6 | Em7 | Am7 | D7 | G6 | Em7 | Am7 | D7',
    `D5 . D5 G5 - D5 B4 - | E5 - G5 - - - B4 - | C5 . C5 E5 - C5 A4 - | D5 - F#5 - A5 - - - |
     B5 . B5 G5 - D5 G5 - | E5 - D5 - B4 - G4 - | A4 - C5 - E5 - G5 - | F#5 - - - D5 - - . `,
  ],
  b: [
    'C6 | D7 | Bm7 | Em7 | Am7 | D7 | G6 | G6',
    `E5 - G5 - - E5 C5 - | F#5 - A5 - - F#5 D5 - | D5 - F#5 - B5 - - - | G5 - - - E5 - - - |
     C5 - E5 - A5 - E5 - | F#5 - D5 - C5 - A4 - | B4 - D5 - G5 - D5 - | G5 - - - - - . . `,
  ],
  lead: ['brass', 'steel', 'brass'],
  solo: 'flute',
  keys: { voice: 'piano', style: 'montuno', v: 0.9, lo: 55 },
  bass: { voice: 'upright', style: 'samba', lo: 36 },
  drums: 'samba',
  end: 'G6',
});

// a big band after midnight
const swingKing = party({
  bpm: 144,
  seed: 145,
  swing8: 0.6,
  intro: 'F6 | C7',
  a: [
    'F6 | D7 | Gm7 | C7 | F6 | D7 | Gm7 C7 | F6',
    `C5 - - A4 - - C5 - | D5 - F#5 - A5 - - - | G5 - - D5 - - Bb4 - | C5 - E5 - G5 - - - |
     A5 - - F5 - - C5 - | F#5 - A5 - C6 - - - | Bb5 - G5 - E5 - C5 - | F5 - - - . . . . `,
  ],
  b: [
    'Bb6 | Bb6 | F6 | F6 | G7 | G7 | C7 | C7',
    `D5 . F5 . G5 - F5 - | D5 - - - Bb4 - - - | C5 . F5 . A5 - F5 - | C5 - - - A4 - - - |
     B4 . D5 . F5 - G5 - | F5 - D5 - B4 - - - | C5 - E5 - G5 - Bb5 - | G5 - - - E5 - - . `,
  ],
  lead: ['brass', 'clarinet', 'brass'],
  solo: 'sax',
  keys: { voice: 'piano', style: 'comp', lo: 55 },
  bass: { voice: 'upright', style: 'walk', lo: 36 },
  drums: 'bigBand',
  end: 'F6',
});

export const PARTY_SYNTHWAVE = ['neonHighway', 'arcadeNights', 'sunsetDrive', 'laserGrid'];
export const PARTY_FUNK = ['mirrorBall', 'rollerSkates', 'slapHappy', 'platformShoes'];
export const PARTY_REGGAE = ['hammockTime', 'coconutPost', 'islandBus', 'barefoot'];
export const PARTY_LATIN = ['salsaPicante', 'cabanaNights', 'carnivalParade', 'mangoMambo'];
/** for the podium */
export const PARTY_VICTORY = [
  'goldenCup',
  'brassParade',
  'discoChampion',
  'sambaTrophy',
  'swingKing',
];

export const PARTY_SONGS: Record<string, Song> = {
  neonHighway,
  arcadeNights,
  sunsetDrive,
  laserGrid,
  mirrorBall,
  rollerSkates,
  slapHappy,
  platformShoes,
  hammockTime,
  coconutPost,
  islandBus,
  barefoot,
  salsaPicante,
  cabanaNights,
  carnivalParade,
  mangoMambo,
  goldenCup,
  brassParade,
  discoChampion,
  sambaTrophy,
  swingKing,
};
