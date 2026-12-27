/**
 * Smooth thinking music for the calm board and puzzle games (Mühle, Pärchenjagd, Kritzeln …):
 * five jazz tracks (a combo with Rhodes, upright bass, brushes and a horn or vibes), five lofi beats
 * (dusty drums, a wobbly Rhodes, vinyl crackle) and five puzzle-café tunes (accordion, pizzicato,
 * clarinet, celesta and a woodblock clock – the mood of an old-town mystery adventure).
 *
 * Every track is written out bar by bar with chord symbols ('Dm9 G13 | Cmaj9') and melodies as text
 * (see phrase), and plays the same whatever the intensity.
 */
import { form, parseChart, rep, track, type VoiceName } from './audio/arranger.ts';
import type { Song } from './audio/songs.ts';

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
