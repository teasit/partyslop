/**
 * The race music of Vollgas: a playlist for every race track, in the spirit of its landscape, and one
 * for the garage. Each mixes tunes of its own with the party music that fits (music-party.ts):
 *
 * - Sonnenring (a farm in the sun): bluegrass and surf, disco
 * - Looping-Allee (the desert at dusk): a western duel, rockabilly, a road song
 * - Neon-Acht (a city at night): synthwave
 * - Palmenbucht (the beach): calypso, ska, mambo
 * - Vulkan (lava and a dragon): metal, a big orchestra, drum & bass
 * - Frostgipfel (snow under northern lights): a sleigh polka, an icy synth tune, an alpine march
 * - Dschungeltempel (ruins and a waterfall): drums and flutes, a temple hunt, samba
 * - Korallenriff (an island and the sea floor): a sea shanty, deep funk, reggae
 * - Skyline (a harbour city at dusk): big band, night funk, disco
 * - Sternenstraße (a road through space): space disco, a hymn, breakbeats
 *
 * The next race on the same track goes on with the next tune. A track of the game names its playlist
 * (`music` in shared/games/kart/tracks.ts). The tunes are data for party(), see there; `rush` makes
 * them faster lap by lap.
 */
import { party } from './music-party.ts';
import type { Song } from './audio/songs.ts';

// ------------------------------------------------------------- Sonnenring

const haySprint = party({
  bpm: 134,
  rush: 14,
  seed: 201,
  level: 1.35,
  intro: 'G | G | C | D',
  a: [
    'G | G | C | G | G | Em | D7 | G',
    `B4 D5 G5 D5 B5 - G5 D5 | E5 D5 B4 D5 G4 - - - | C5 E5 G5 E5 C6 - G5 E5 | D5 - B4 D5 G5 - - - |
     B5 - G5 D5 B4 D5 G5 - | E5 G5 B5 G5 E5 - B4 - | A4 D5 F#5 A5 F#5 D5 A4 C5 | B4 - G4 - G5 - - . `,
  ],
  b: [
    'C | G | D | G | C | G | A7 | D7',
    `E5 - G5 - E5 C5 G4 - | D5 - B4 - G4 - - - | F#5 - A5 - F#5 D5 A4 - | B4 D5 G5 - B5 - - - |
     C6 - G5 E5 C5 E5 G5 - | B5 - G5 D5 B4 D5 G5 - | E5 - C#5 E5 A5 - G5 E5 | F#5 - D5 - A5 - - . `,
  ],
  lead: ['violin', 'banjo', 'violin'],
  solo: 'banjo',
  keys: { voice: 'nylon', style: 'offbeat', lo: 55 },
  arp: {
    voice: 'banjo',
    pattern: [0, 1, 2, 3, 1, 2, 3, 2, 0, 1, 2, 3, 1, 2, 3, 2],
    v: 0.45,
    lo: 55,
  },
  bass: { voice: 'upright', style: 'oompah', lo: 36 },
  drums: 'train',
  end: 'G',
});

const waveRider = party({
  bpm: 148,
  rush: 14,
  seed: 202,
  level: 1.25,
  intro: 'A | A | D | E',
  a: [
    'A | F#m | D | E | A | F#m | D E | A',
    `C#5 - C#5 E5 - E5 C#5 A4 | A4 - C#5 F#5 - - C#5 - | D5 - D5 F#5 - F#5 A5 F#5 | E5 - - B4 G#4 B4 E5 - |
     A5 - A5 E5 - C#5 E5 - | F#5 - - C#5 A4 C#5 F#5 - | F#5 - D5 - E5 - G#5 - | A5 - - - - - . . `,
  ],
  b: [
    'D | A | D | A | D | C#m | Bm7 | E7',
    `F#5 - - A5 - - F#5 D5 | E5 - - - C#5 - - - | F#5 - - A5 - - B5 A5 | E5 - C#5 - A4 - - - |
     D5 - F#5 - A5 - F#5 - | G#5 - - E5 C#5 - - - | B4 D5 F#5 - A5 - F#5 - | G#5 - E5 - B5 - - . `,
  ],
  lead: ['twang', 'twang', 'organ'],
  shift: [0, -12, 0],
  solo: 'twang',
  keys: { voice: 'chop', style: 'offbeat', v: 0.8, lo: 57 },
  pad: { voice: 'organ', v: 0.6, lo: 57 },
  bass: { voice: 'slap', style: 'drive', v: 0.9, lo: 33 },
  drums: 'surf',
  fill: 'surfFill',
  end: 'A6',
});

// ---------------------------------------------------------- Looping-Allee

const loopingDuel = party({
  bpm: 138,
  rush: 14,
  seed: 211,
  intro: 'Am | Am | G | Am',
  a: [
    'Am | Am | G | Am | F | C | E | Am',
    `A4 - E5 - - D5 C5 D5 | E5 - - - A4 - - - | G4 - D5 - - C5 B4 C5 | A4 - - - C5 - E5 - |
     F5 - - E5 C5 - A4 - | G5 - - E5 C5 - G4 - | G#4 - B4 - E5 - D5 B4 | A4 - - - - - . . `,
  ],
  b: [
    'F | G | Am | Am | F | G | E | E7',
    `A5 - - - F5 - C5 - | B5 - - G5 D5 - - - | C6 - - B5 A5 - E5 - | A5 - - - - - . . |
     A5 - F5 - C5 - F5 - | G5 - D5 - B4 - D5 - | E5 - G#5 - B5 - G#5 - | E5 - - - D5 - - . `,
  ],
  lead: ['twang', 'flute', 'brass'],
  shift: [0, 12, 0],
  keys: { voice: 'nylon', style: 'offbeat', lo: 57 },
  pad: { voice: 'strings', v: 1.3, lo: 57 },
  bass: { voice: 'upright', style: 'gallop', v: 0.9, lo: 33 },
  drums: 'train',
  end: 'Am',
});

const cactusBoogie = party({
  bpm: 152,
  rush: 14,
  seed: 212,
  swing8: 0.5,
  intro: 'A6 | A6 | E7 | E7',
  a: [
    'A6 | A6 | A6 | A7 | D9 | D9 | A6 | A6 | E7 | D9 | A6 | E7',
    `A4 C#5 E5 - F#5 - E5 C#5 | A5 - - F#5 E5 - - - | A4 C#5 E5 - F#5 - E5 C#5 | G5 - - E5 C#5 - - - |
     D5 F#5 A5 - C6 - A5 F#5 | D5 - - - . . F#5 - | E5 - C#5 - A4 - - - | . . . . C#5 D5 E5 - |
     G#5 - - E5 B4 - E5 - | F#5 - - D5 A4 - C5 - | A4 - C#5 - E5 - - - | G#5 - E5 - B4 - - . `,
  ],
  b: [
    'D9 | D9 | A6 | A6 | D9 | D9 | B7 | E7',
    `F#5 . F#5 . A5 - F#5 - | D5 . D5 . C5 - A4 - | E5 . E5 . F#5 - E5 - | C#5 - - - A4 - - - |
     F#5 . F#5 . A5 - C6 - | A5 - F#5 - D5 - - - | D#5 - F#5 - A5 - F#5 - | G#5 - - - B5 - - . `,
  ],
  lead: ['twang', 'sax', 'piano'],
  shift: [0, -12, 0],
  solo: 'piano',
  keys: { voice: 'piano', style: 'comp', v: 0.9, lo: 55 },
  bass: { voice: 'upright', style: 'walk', lo: 33 },
  drums: 'train',
  fill: 'surfFill',
  end: 'A6',
});

const openHighway = party({
  bpm: 126,
  rush: 13,
  seed: 213,
  level: 1.1,
  intro: 'D | C | G | D',
  a: [
    'D | C | G | D | D | C | G | A',
    `D5 - - A4 D5 - F#5 - | E5 - - G5 - - E5 - | D5 - B4 - G4 - B4 - | A4 - D5 - - - . . |
     F#5 - - D5 F#5 - A5 - | G5 - - E5 C5 - E5 - | D5 - G5 - B5 - G5 - | A5 - - - E5 - - . `,
  ],
  b: [
    'Bm | G | D | A | Bm | G | A | A7',
    `F#5 - - D5 B4 - D5 - | G5 - - D5 B4 - - - | A5 - - F#5 D5 - F#5 - | E5 - - - C#5 - - - |
     B5 - - F#5 D5 - F#5 - | G5 - B5 - G5 - D5 - | C#5 - E5 - A5 - - - | G5 - - - E5 - - . `,
  ],
  lead: ['twang', 'organ', 'lead'],
  solo: 'twang',
  keys: { voice: 'organ', style: 'hold', v: 0.6, lo: 54 },
  bass: { voice: 'slap', style: 'drive', lo: 33 },
  guitar: { voice: 'fuzz', style: 'two', v: 0.7, lo: 38 },
  drums: 'rock',
  fill: 'waveFill',
  end: 'D',
});

// -------------------------------------------------------------- Neon-Acht

const neonOverdrive = party({
  bpm: 134,
  rush: 14,
  seed: 221,
  intro: 'F#m | F#m | D | E',
  a: [
    'F#m | D | A | E | F#m | D | Bm | C#',
    `F#5 - C#5 - A4 - C#5 F#5 | A5 - - F#5 D5 - - - | E5 - C#5 - A4 - C#5 E5 | G#5 - - E5 B4 - - - |
     F#5 - C#5 - A5 - G#5 F#5 | F#5 - - D5 A5 - - - | B5 - - F#5 D5 - F#5 - | F5 - - - G#5 - - . `,
  ],
  b: [
    'D | E | C#m | F#m | D | E | F#m | F#m',
    `A5 - - F#5 - - D5 - | B5 - - G#5 - - E5 - | G#5 - E5 - C#5 - E5 - | F#5 - - - C#5 - - - |
     D5 - F#5 - A5 - F#5 - | E5 - G#5 - B5 - G#5 - | A5 - - G#5 F#5 - - - | F#5 - - - - - . . `,
  ],
  lead: ['lead', 'seq', 'lead'],
  shift: [0, 12, 0],
  solo: 'lead',
  keys: { voice: 'poly', style: 'stab', v: 1.1, lo: 54 },
  pad: { voice: 'poly', v: 0.9, lo: 54 },
  arp: { voice: 'seq', pattern: [0, 2, 1, 2, 3, 2, 1, 2, 0, 2, 1, 2, 4, 2, 3, 2], v: 0.55, lo: 54 },
  bass: { voice: 'synbass', style: 'octave', lo: 33 },
  drums: 'wave',
  fill: 'waveFill',
  end: 'F#m',
});

// ------------------------------------------------------------ Palmenbucht

const palmSlalom = party({
  bpm: 126,
  rush: 14,
  seed: 231,
  level: 1.22,
  intro: 'F | Bb | C7 | F',
  a: [
    'F | Bb | C | F | Dm | Gm | C7 | F',
    `C5 F5 A5 - F5 - C5 - | D5 F5 Bb5 - F5 - D5 - | E5 G5 C6 - G5 - E5 - | F5 - A5 - - - . . |
     A5 F5 D5 - F5 - A5 - | Bb5 G5 D5 - G5 - Bb5 - | C6 - Bb5 G5 E5 - G5 - | F5 - - - - - . . `,
  ],
  b: [
    'Bb | F | C | F | Bb | F | G7 | C7',
    `D5 . F5 . Bb5 - F5 - | C5 . F5 . A5 - - - | E5 . G5 . C6 - G5 - | A5 - F5 - C5 - - - |
     D5 . F5 . Bb5 - D6 - | C6 - A5 - F5 - - - | B4 - D5 - F5 - G5 - | E5 - - - Bb5 - - . `,
  ],
  lead: ['steel', 'brass', 'steel'],
  shift: [0, -12, 0],
  solo: 'steel',
  keys: { voice: 'chop', style: 'offbeat', v: 0.9, lo: 57 },
  pad: { voice: 'organ', v: 0.6, lo: 57 },
  bass: { voice: 'slap', style: 'tumbao', lo: 36 },
  drums: 'calypso',
  fill: 'discoFill',
  end: 'F6',
});

// ----------------------------------------------------------------- Vulkan

const lavaRun = party({
  bpm: 144,
  rush: 14,
  seed: 241,
  level: 1.2,
  intro: 'Em | Em | F | Em',
  a: [
    'Em | Em | F | Em | Em | G | F | E',
    `E5 - E5 G5 - E5 B4 - | E5 - - B4 G4 - - - | F5 - F5 A5 - F5 C5 - | E5 - - - B4 - - - |
     E5 - E5 G5 - B5 G5 - | D5 - G5 - B5 - - - | A5 - - F5 C5 - F5 - | E5 - - - G#5 - - . `,
  ],
  b: [
    'Am | G | F | E | Am | G | F | E',
    `A5 - - - E5 - C5 - | G5 - - - D5 - B4 - | F5 - - - C5 - A4 - | G#4 - B4 - E5 - - - |
     C6 - - A5 E5 - A5 - | B5 - - G5 D5 - G5 - | A5 - - F5 C5 - F5 - | G#5 - - - B5 - - . `,
  ],
  lead: ['lead', 'organ', 'lead'],
  solo: 'lead',
  keys: { voice: 'strings', style: 'hold', lo: 55 },
  bass: { voice: 'synbass', style: 'gallop', v: 0.8, lo: 28 },
  guitar: { voice: 'fuzz', style: 'gallop', v: 0.8, lo: 40 },
  drums: 'rock',
  fill: 'waveFill',
  end: 'Em',
});

const dragonFlight = party({
  bpm: 132,
  rush: 14,
  seed: 242,
  intro: 'Dm | Dm | Bb | A',
  a: [
    'Dm | Bb | F | C | Dm | Bb | Gm | A',
    `D5 - - F5 - - A5 - | F5 - - D5 Bb4 - - - | C5 - - F5 - - A5 - | G5 - - E5 C5 - - - |
     D5 - F5 - A5 - D6 - | Bb5 - - F5 D5 - - - | G5 - - Bb5 - - G5 - | A5 - - - C#5 - - . `,
  ],
  b: [
    'Bb | C | Dm | Dm | Gm | Bb | A | A',
    `D6 - - Bb5 F5 - Bb5 - | C6 - - G5 E5 - G5 - | A5 - - F5 D5 - F5 - | A5 - - - - - . . |
     Bb5 - G5 - D5 - G5 - | F5 - Bb5 - D6 - - - | C#6 - A5 - E5 - A5 - | E5 - - - C#5 - - . `,
  ],
  lead: ['brass', 'violin', 'brass'],
  shift: [0, 0, -12],
  keys: { voice: 'strings', style: 'hold', v: 1.3, lo: 53 },
  arp: { voice: 'pizz', pattern: [0, 2, 1, 2, 3, 2, 1, 2], v: 0.8, lo: 62 },
  bass: { voice: 'synbass', style: 'gallop', v: 0.9, lo: 33 },
  drums: 'gallop',
  fill: 'waveFill',
  end: 'Dm',
});

const magmaBreaks = party({
  bpm: 160,
  rush: 12,
  seed: 243,
  intro: 'Am | Am | F | G',
  a: [
    'Am | Am | F | G | Am | Am | Dm | Em',
    `E5 - - - - - C5 - | A4 - - - . . . . | F5 - - - - - C5 - | D5 - - - B4 - - - |
     E5 - - - - - A5 - | E5 - - - C5 - - - | D5 - - F5 - - A5 - | G5 - - - E5 - - . `,
  ],
  b: [
    'F | G | Am | Am | F | G | E7 | E7',
    `A5 - - - F5 - C5 - | B5 - - - G5 - D5 - | C6 - - - A5 - E5 - | A5 - - - - - . . |
     F5 - A5 - C6 - A5 - | G5 - B5 - D6 - B5 - | G#5 - - - E5 - - - | B5 - - - G#5 - - . `,
  ],
  lead: ['lead', 'flute', 'lead'],
  keys: { voice: 'poly', style: 'hold', lo: 52 },
  arp: {
    voice: 'seq',
    pattern: [0, -1, 2, 1, -1, 3, 2, -1, 0, -1, 2, 1, -1, 3, 4, -1],
    v: 0.6,
    lo: 57,
  },
  bass: { voice: 'sub', style: 'lofi', v: 1.1, lo: 33 },
  drums: 'breaks',
  fill: 'breaksFill',
  end: 'Am9',
});

// ------------------------------------------------------------ Frostgipfel

const sleighDash = party({
  bpm: 138,
  rush: 14,
  seed: 251,
  level: 1.35,
  intro: 'D | D | G | A7',
  a: [
    'D | G | D | A7 | D | G | A7 | D',
    `F#5 F#5 F#5 - A5 F#5 D5 - | G5 G5 B5 - G5 - D5 - | F#5 A5 D6 - A5 - F#5 - | E5 - C#5 - A4 - - - |
     F#5 F#5 F#5 - A5 F#5 D5 - | G5 B5 D6 - B5 - G5 - | E5 G5 A5 - C#6 - A5 - | D6 - - - D5 - - . `,
  ],
  b: [
    'Bm | F#m | G | D | Bm | F#m | E7 | A7',
    `B4 - D5 F#5 B5 - F#5 - | A5 - F#5 - C#5 - - - | G5 - B5 G5 D5 - G5 - | F#5 - D5 - A4 - - - |
     B4 - D5 F#5 B5 - D6 - | C#6 - A5 - F#5 - - - | E5 - G#5 - B5 - G#5 - | A5 - - - E5 - - . `,
  ],
  lead: ['accordion', 'celesta', 'accordion'],
  shift: [0, 12, 0],
  solo: 'clarinet',
  keys: { voice: 'chop', style: 'offbeat', v: 0.8, lo: 55 },
  arp: { voice: 'celesta', pattern: [0, 2, 1, 2, 3, 2, 1, 2], v: 0.5, lo: 74 },
  bass: { voice: 'upright', style: 'oompah', lo: 36 },
  drums: 'polka',
  end: 'D',
});

const auroraDrive = party({
  bpm: 130,
  rush: 13,
  seed: 252,
  intro: 'Bm | G | D | A',
  a: [
    'Bm | G | D | A | Bm | G | Em | F#',
    `F#5 - - D5 - - B4 - | D5 - - G5 - - B5 - | A5 - F#5 - D5 - F#5 - | E5 - - - C#5 - - - |
     F#5 - - B5 - - D6 - | B5 - - G5 D5 - - - | E5 - G5 - B5 - G5 - | A#5 - - - F#5 - - . `,
  ],
  b: [
    'G | A | F#m | Bm | G | A | Bm | Bm',
    `B5 - - - D6 - B5 - | C#6 - - - A5 - E5 - | A5 - - F#5 C#5 - F#5 - | B5 - - - F#5 - - - |
     G5 - B5 - D6 - B5 - | A5 - C#6 - E6 - C#6 - | D6 - - C#6 B5 - F#5 - | B5 - - - - - . . `,
  ],
  lead: ['lead', 'flute', 'lead'],
  solo: 'vibes',
  keys: { voice: 'poly', style: 'hold', v: 0.9, lo: 54 },
  arp: { voice: 'celesta', pattern: [0, 1, 2, 3, 4, 3, 2, 1], v: 0.6, lo: 66 },
  bass: { voice: 'synbass', style: 'octave', lo: 35 },
  drums: 'wave',
  fill: 'waveFill',
  end: 'Bm',
});

const summitMarch = party({
  bpm: 126,
  rush: 14,
  seed: 253,
  level: 1.5,
  intro: 'Bb | Eb | F7 | Bb',
  a: [
    'Bb | Eb | Bb | F7 | Bb | Eb | F7 | Bb',
    `Bb4 - D5 F5 Bb5 - F5 - | G5 - Eb5 - Bb4 - - - | D5 - F5 - Bb5 - D6 - | C6 - A5 - F5 - - - |
     Bb4 - D5 F5 Bb5 - F5 - | G5 - Bb5 - Eb6 - Bb5 - | A5 - C6 - F5 - A5 - | Bb5 - - - - - . . `,
  ],
  b: [
    'Gm | Dm | Eb | Bb | Gm | Dm | C7 | F7',
    `D5 - G5 - Bb5 - G5 - | A5 - F5 - D5 - - - | G5 - Bb5 - Eb5 - G5 - | F5 - - - D5 - - - |
     Bb5 - - G5 D5 - G5 - | A5 - D6 - A5 - F5 - | E5 - G5 - Bb5 - G5 - | A5 - - - C6 - - . `,
  ],
  lead: ['brass', 'clarinet', 'brass'],
  solo: 'accordion',
  keys: { voice: 'accordion', style: 'offbeat', v: 0.8, lo: 55 },
  pad: { voice: 'strings', v: 0.9, lo: 55 },
  bass: { voice: 'slap', style: 'oompah', v: 0.8, lo: 34 },
  drums: 'parade',
  end: 'Bb',
});

// -------------------------------------------------------- Dschungeltempel

const jungleDrums = party({
  bpm: 132,
  rush: 14,
  seed: 261,
  level: 1.15,
  intro: 'Em | Em | D | Em',
  a: [
    'Em | Em | D | Em | Em | G | Am | Bm',
    `E5 . E5 G5 - E5 B4 - | E5 . G5 - B5 - G5 - | A5 - F#5 - D5 - F#5 - | E5 - - - B4 - - - |
     E5 . E5 G5 - E5 B4 - | D5 . G5 - B5 - D6 - | C6 - A5 - E5 - A5 - | B5 - F#5 - D5 - - . `,
  ],
  b: [
    'C | D | Em | Em | C | D | B7 | B7',
    `G5 - - E5 C5 - E5 - | A5 - - F#5 D5 - F#5 - | B5 - - G5 E5 - G5 - | B5 - - - - - . . |
     C6 - G5 - E5 - G5 - | D6 - A5 - F#5 - A5 - | D#5 - F#5 - A5 - F#5 - | B5 - - - F#5 - - . `,
  ],
  lead: ['flute', 'steel', 'flute'],
  shift: [0, -12, 0],
  solo: 'flute',
  keys: { voice: 'nylon', style: 'offbeat', lo: 55 },
  arp: { voice: 'pizz', pattern: [0, -1, 2, 1, -1, 2, 3, -1], v: 0.8, lo: 59 },
  bass: { voice: 'upright', style: 'tumbao', lo: 28 },
  drums: 'samba',
  end: 'Em',
});

const templeHunt = party({
  bpm: 146,
  rush: 13,
  seed: 262,
  level: 1.1,
  intro: 'Dm | Dm | Eb | Dm',
  a: [
    'Dm | Eb | Dm | Cm | Dm | Eb | Gm | A7',
    `D5 - A5 - F5 - D5 - | G5 - - Eb5 Bb4 - - - | A5 - F5 - D5 - F5 - | Eb5 - C5 - G4 - - - |
     D5 - A5 - D6 - A5 - | Bb5 - - G5 Eb5 - G5 - | Bb5 - G5 - D5 - G5 - | C#5 - E5 - G5 - - . `,
  ],
  b: [
    'Gm | Dm | Eb | A7 | Gm | Dm | Bb | A7',
    `G5 - - Bb5 - - D6 - | A5 - - F5 D5 - - - | G5 - Bb5 - Eb6 - Bb5 - | A5 - G5 - E5 - C#5 - |
     D6 - - Bb5 G5 - Bb5 - | F5 - - A5 D5 - F5 - | D5 - F5 - Bb5 - D6 - | C#6 - - - A5 - - . `,
  ],
  lead: ['brass', 'violin', 'brass'],
  keys: { voice: 'strings', style: 'stab', v: 1.2, lo: 53 },
  arp: { voice: 'pizz', pattern: [0, 2, 1, 2, 3, 2, 1, 2], v: 0.7, lo: 62 },
  bass: { voice: 'upright', style: 'gallop', v: 0.9, lo: 33 },
  drums: 'gallop',
  end: 'Dm',
});

// ----------------------------------------------------------- Korallenriff

const reefShanty = party({
  bpm: 132,
  rush: 14,
  seed: 271,
  level: 1.35,
  intro: 'Gm | Gm | F | Gm',
  a: [
    'Gm | Gm | F | F | Gm | Eb | D7 | Gm',
    `D5 D5 G5 - G5 A5 Bb5 - | A5 G5 D5 - Bb4 - D5 - | C5 C5 F5 - F5 G5 A5 - | G5 F5 C5 - A4 - - - |
     D5 D5 G5 - Bb5 - D6 - | Bb5 - G5 - Eb5 - G5 - | F#5 - A5 - C6 - A5 - | G5 - - - - - . . `,
  ],
  b: [
    'Bb | F | Cm | Gm | Bb | F | Eb | D7',
    `F5 - Bb5 - D6 - Bb5 - | C6 - A5 - F5 - - - | Eb5 - G5 - C6 - G5 - | Bb5 - G5 - D5 - - - |
     D6 - - Bb5 F5 - Bb5 - | A5 - - C6 F5 - A5 - | G5 - Bb5 - G5 - Eb5 - | F#5 - - - D5 - - . `,
  ],
  lead: ['accordion', 'violin', 'accordion'],
  solo: 'violin',
  keys: { voice: 'nylon', style: 'offbeat', lo: 55 },
  bass: { voice: 'upright', style: 'oompah', lo: 31 },
  drums: 'train',
  end: 'Gm',
});

const deepDive = party({
  bpm: 118,
  rush: 13,
  seed: 272,
  level: 1.1,
  intro: 'Cm7 | F9 | Cm7 | F9',
  a: [
    'Cm7 | F9 | Cm7 | F9 | Abmaj7 | Bb | Cm7 | G7',
    `G5 . Eb5 - C5 - Eb5 - | A5 - - G5 F5 - - - | Bb5 . G5 - Eb5 - G5 - | F5 - C5 - A4 - - - |
     C5 - Eb5 - G5 - C6 - | D6 - Bb5 - F5 - - - | Eb5 - G5 - Bb5 - G5 - | B4 - D5 - G5 - - . `,
  ],
  b: [
    'Abmaj7 | Gm7 | Fm7 | Cm7 | Abmaj7 | Gm7 | Fm7 | G7',
    `C6 - - Ab5 Eb5 - - - | Bb5 - - G5 D5 - - - | Ab5 - - F5 C5 - Eb5 - | G5 - - - Eb5 - - - |
     Eb5 - Ab5 - C6 - Eb6 - | D6 - Bb5 - G5 - F5 - | C5 - F5 - Ab5 - C6 - | B5 - - - G5 - - . `,
  ],
  lead: ['vibes', 'flute', 'vibes'],
  solo: 'rhodes',
  keys: { voice: 'rhodes', style: 'funk', lo: 55 },
  pad: { voice: 'poly', v: 0.7, lo: 55 },
  bass: { voice: 'slap', style: 'funk', lo: 36 },
  drums: 'funk',
  fill: 'discoFill',
  end: 'Cm9',
});

// ---------------------------------------------------------------- Skyline

const rushHour = party({
  bpm: 158,
  rush: 14,
  seed: 281,
  swing8: 0.5,
  intro: 'C6 | A7 | Dm7 | G7',
  a: [
    'C6 | A7 | Dm7 | G7 | C6 | A7 | D9 | G7',
    `E5 - G5 - A5 G5 E5 - | C#5 - E5 - G5 - - - | F5 - A5 - C6 A5 F5 - | D5 - B4 - G4 - - - |
     E5 - G5 - C6 - A5 - | G5 - E5 - C#5 - - - | F#5 - A5 - C6 - A5 - | B5 - G5 - D5 - - . `,
  ],
  b: [
    'F | F | C6 | C6 | D7 | D7 | G7 | G7',
    `A5 . A5 . C6 - A5 - | F5 . F5 . A5 - - - | G5 . G5 . A5 - G5 - | E5 - C5 - G4 - - - |
     F#5 . F#5 . A5 - C6 - | A5 - F#5 - D5 - - - | G5 - B5 - D6 - B5 - | F5 - - - B4 - - . `,
  ],
  lead: ['brass', 'clarinet', 'brass'],
  shift: [0, 0, 0],
  solo: 'sax',
  keys: { voice: 'piano', style: 'comp', v: 0.9, lo: 55 },
  bass: { voice: 'upright', style: 'walk', lo: 33 },
  drums: 'bigBand',
  end: 'C6',
});

const lastTrain = party({
  bpm: 124,
  rush: 13,
  seed: 282,
  intro: 'Em7 | A9 | Em7 | A9',
  a: [
    'Em7 | A9 | Em7 | A9 | Cmaj7 | D | Em7 | B7',
    `B5 . G5 - E5 . G5 - | C#6 - - B5 G5 - E5 - | D6 . B5 - G5 - E5 - | G5 - E5 - C#5 - - - |
     E5 - G5 - B5 - G5 - | F#5 - A5 - D6 - A5 - | B5 - G5 - E5 - D5 - | D#5 - F#5 - A5 - - . `,
  ],
  b: [
    'Am7 | D | G | Cmaj7 | Am7 | D | B7 | B7',
    `C6 - - A5 E5 - G5 - | A5 - - F#5 D5 - - - | B5 - - G5 D5 - G5 - | E5 - - - B4 - - - |
     A5 - C6 - E6 - C6 - | D6 - A5 - F#5 - A5 - | F#5 - - A5 - - B5 - | D#6 - - - B5 - - . `,
  ],
  lead: ['sax', 'brass', 'sax'],
  shift: [-12, 0, -12],
  solo: 'clav',
  keys: { voice: 'clav', style: 'funk', v: 0.9, lo: 55 },
  pad: { voice: 'strings', v: 0.7, lo: 57 },
  bass: { voice: 'slap', style: 'funk', lo: 28 },
  drums: 'disco',
  fill: 'discoFill',
  end: 'Em9',
});

// ----------------------------------------------------------- Sternenstraße

const cosmicDisco = party({
  bpm: 128,
  rush: 14,
  seed: 291,
  intro: 'Am | Am | F | G',
  a: [
    'Am | F | C | G | Am | F | Dm | E',
    `A5 - E5 - C5 - E5 - | F5 - A5 - C6 - A5 - | G5 - E5 - C5 - E5 - | D5 - - - B4 - - - |
     A5 - E5 - C6 - B5 A5 | C6 - A5 - F5 - - - | D5 - F5 - A5 - F5 - | G#5 - - - B5 - - . `,
  ],
  b: [
    'F | G | Em | Am | F | G | E | E7',
    `C6 - - A5 F5 - A5 - | D6 - - B5 G5 - B5 - | B5 - - G5 E5 - G5 - | C6 - - - A5 - - - |
     A5 - C6 - F5 - A5 - | B5 - D6 - G5 - B5 - | G#5 - B5 - E6 - B5 - | D6 - - - B5 - - . `,
  ],
  lead: ['lead', 'seq', 'lead'],
  shift: [0, 0, 0],
  solo: 'lead',
  keys: { voice: 'poly', style: 'offbeat', v: 1, lo: 57 },
  pad: { voice: 'strings', v: 0.8, lo: 57 },
  arp: { voice: 'seq', pattern: [0, 1, 2, 3, 4, 3, 2, 1, 0, 1, 2, 3, 4, 3, 2, 3], v: 0.5, lo: 57 },
  bass: { voice: 'synbass', style: 'octave', lo: 33 },
  drums: 'disco',
  fill: 'discoFill',
  end: 'Am',
});

const starAnthem = party({
  bpm: 134,
  rush: 13,
  seed: 292,
  intro: 'C | G | Am | F',
  a: [
    'C | G | Am | F | C | G | F | G',
    `G5 - - C6 - - G5 - | B5 - - G5 D5 - - - | C6 - - E5 - - A5 - | A5 - F5 - C5 - - - |
     G5 - C6 - E6 - C6 - | D6 - - B5 G5 - - - | C6 - A5 - F5 - A5 - | B5 - - - D6 - - . `,
  ],
  b: [
    'Am | Em | F | C | Am | Em | F | G',
    `E5 - A5 - C6 - A5 - | B5 - G5 - E5 - - - | F5 - A5 - C6 - A5 - | G5 - E5 - C5 - - - |
     A5 - C6 - E6 - C6 - | B5 - - G5 E5 - G5 - | A5 - C6 - F6 - C6 - | D6 - - - B5 - - . `,
  ],
  lead: ['brass', 'lead', 'brass'],
  solo: 'lead',
  keys: { voice: 'poly', style: 'stab', v: 0.9, lo: 55 },
  pad: { voice: 'strings', v: 1.1, lo: 55 },
  bass: { voice: 'synbass', style: 'drive', lo: 36 },
  guitar: { voice: 'fuzz', style: 'two', v: 0.6, lo: 40 },
  drums: 'anthem',
  fill: 'waveFill',
  end: 'C',
});

const wormholeBreaks = party({
  bpm: 158,
  rush: 12,
  seed: 293,
  intro: 'Fm | Fm | Db | Eb',
  a: [
    'Fm | Db | Ab | Eb | Fm | Db | Bbm | C7',
    `C6 - - - Ab5 - F5 - | F5 - - - Db5 - - - | Eb5 - - Ab5 - - C6 - | Bb5 - - - G5 - - - |
     Ab5 - - C6 - - F5 - | Ab5 - - - F5 - Db5 - | Db5 - F5 - Bb5 - F5 - | E5 - - - G5 - - . `,
  ],
  b: [
    'Db | Eb | Fm | Fm | Db | Eb | C7 | C7',
    `F5 - Ab5 - Db6 - Ab5 - | G5 - Bb5 - Eb6 - Bb5 - | C6 - - - Ab5 - - - | F5 - - - - - . . |
     Db6 - - - Ab5 - F5 - | Eb6 - - - Bb5 - G5 - | E5 - G5 - Bb5 - C6 - | G5 - - - E5 - - . `,
  ],
  lead: ['lead', 'celesta', 'lead'],
  shift: [0, 0, 0],
  keys: { voice: 'poly', style: 'hold', lo: 53 },
  arp: {
    voice: 'seq',
    pattern: [0, -1, 2, 3, -1, 2, 1, -1, 0, -1, 2, 4, -1, 3, 2, -1],
    v: 0.6,
    lo: 58,
  },
  bass: { voice: 'sub', style: 'lofi', v: 1.1, lo: 29 },
  drums: 'breaks',
  fill: 'breaksFill',
  end: 'Fm',
});

export const KART_PLAYLISTS: Record<string, string[]> = {
  kartGarage: ['slapHappy', 'cabanaNights', 'hammockTime', 'sunsetDrive'],
  kartSonnenring: ['haySprint', 'waveRider', 'rollerSkates', 'platformShoes'],
  kartLooping: ['loopingDuel', 'cactusBoogie', 'openHighway'],
  kartNeon: ['neonOverdrive', 'neonHighway', 'arcadeNights', 'laserGrid'],
  kartPalmen: ['palmSlalom', 'islandBus', 'coconutPost', 'mangoMambo'],
  kartVulkan: ['lavaRun', 'dragonFlight', 'magmaBreaks'],
  kartGipfel: ['sleighDash', 'auroraDrive', 'summitMarch'],
  kartTempel: ['jungleDrums', 'templeHunt', 'carnivalParade'],
  kartRiff: ['reefShanty', 'deepDive', 'barefoot'],
  kartSkyline: ['rushHour', 'lastTrain', 'mirrorBall'],
  kartKosmos: ['cosmicDisco', 'starAnthem', 'wormholeBreaks'],
};

export const KART_SONGS: Record<string, Song> = {
  haySprint,
  waveRider,
  loopingDuel,
  cactusBoogie,
  openHighway,
  neonOverdrive,
  palmSlalom,
  lavaRun,
  dragonFlight,
  magmaBreaks,
  sleighDash,
  auroraDrive,
  summitMarch,
  jungleDrums,
  templeHunt,
  reefShanty,
  deepDive,
  rushHour,
  lastTrain,
  cosmicDisco,
  starAnthem,
  wormholeBreaks,
};
