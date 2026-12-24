/** Sample TV and phone screens for /preview.html?game=karaoke (see client/js/preview/fixture.ts). */
import type { Fixtures, PhoneFixtures, PreviewCtx } from '/js/preview/fixture.js';
import type { KaraokeTypes, KLine, KSong, NoteKind, Singer } from '/shared/games/karaoke.js';

/** A made-up song (the melody plays as chiptune: no audio file). */
const SONG: KSong = {
  title: 'Pixelparty',
  artist: 'Die Achtbitter',
  audio: null,
  from: 0,
  to: 14_000,
};

/** A line of syllables, one after the other (`k`: g = golden note). */
function line(t: number, syls: string[], pitches: number[], k: NoteKind[] = []): KLine {
  const d = 450;
  const n = syls.map((s, i) => ({ t: t + i * 500, d, p: pitches[i], k: k[i] ?? 'n', s }));
  return { t, e: t + syls.length * 500, n };
}

const PART0 = [
  line(
    1500,
    ['Wir ', 'tan', 'zen ', 'durch ', 'die ', 'Nacht'],
    [60, 62, 64, 64, 62, 67],
    ['n', 'n', 'n', 'n', 'n', 'g'],
  ),
  line(5500, ['bis ', 'der ', 'Mor', 'gen ', 'lacht'], [64, 64, 65, 64, 60]),
];
const PART1 = [
  line(8500, ['Pi', 'xel ', 'blin', 'ken ', 'bunt'], [67, 65, 64, 62, 60]),
  line(11_500, ['die ', 'gan', 'ze ', 'Nacht'], [60, 62, 64, 60]),
];

const KINDS = ['La ', 'la ', 'la ', 'la ', 'la ', 'la ', 'la ', 'la'];

const singers = (ctx: PreviewCtx, ready = [true, false]): Singer[] =>
  ctx.players.slice(0, 2).map((p, i) => ({ pid: p.id, part: i, ready: ready[i], mic: i === 0 }));

/** What every screen of the turn carries. */
const turn = (ctx: PreviewCtx) => ({
  key: 't3',
  turn: 3,
  turns: 4,
  round: 2,
  mode: 'duet' as const,
  judge: 'both' as const,
  song: SONG,
  singers: singers(ctx),
});

const results = (ctx: PreviewCtx) => [
  { pid: ctx.players[0].id, part: 0, pitch: 7420, stars: 4.3, points: 7800 },
  { pid: ctx.players[1].id, part: 1, pitch: 3810, stars: 3.5, points: 4100 },
];
const scores = (ctx: PreviewCtx) =>
  ctx.players.map((p, i) => ({ pid: p.id, score: 15_000 - i * 2500, rank: i + 1 }));

export const fixtures: Fixtures<KaraokeTypes> = {
  intro: {
    title: 'Intro (duet, pitch + audience)',
    view: (ctx) => ({
      screen: 'intro',
      key: 'intro',
      mode: 'duet',
      judge: 'both',
      endsAt: ctx.now + 12_000,
    }),
  },
  ready: {
    title: 'Next up: one ready with mic, one sits out',
    players: 3,
    view: (ctx) => ({
      ...turn(ctx),
      screen: 'ready',
      endsAt: ctx.now + 15_000,
      sitOut: ctx.players[2]?.id ?? null,
    }),
  },
  sing: {
    title: 'Singing (duet, 3 s in)',
    view: (ctx) => ({
      ...turn(ctx),
      singers: singers(ctx, [true, true]),
      screen: 'sing',
      startAt: ctx.now - 3000,
      parts: [PART0, PART1],
      vocals: 0.5,
    }),
  },
  sung: {
    title: 'Two singers on their notes (golden, rap and free ones, too)',
    view: (ctx) => ({
      ...turn(ctx),
      singers: singers(ctx, [true, true]).map((s) => ({ ...s, mic: true })),
      screen: 'sing',
      startAt: ctx.now - 4100,
      parts: [
        line(
          1500,
          KINDS,
          [60, 62, 64, 64, 62, 67, 65, 64],
          ['n', 'g', 'r', 'R', 'f', 'r', 'f', 'g'],
        ),
        line(
          1500,
          KINDS,
          [67, 65, 64, 62, 60, 62, 64, 65],
          ['n', 'r', 'g', 'f', 'n', 'R', 'n', 'f'],
        ),
      ].map((l) => [l]),
      vocals: 0.5,
    }),
    events: (ctx) =>
      ctx.players.slice(0, 2).map((p, i) => ({
        e: 'pitch',
        pid: p.id,
        // a frame every 40 ms that wanders around the notes [song ms, MIDI × 10]
        f: Array.from({ length: 65 }, (_, k) => [
          1500 + k * 40,
          k % 16 === 15 ? 0 : Math.round(10 * (63 + 3 * Math.sin(k / 9 + i * 2))),
        ]).flat(),
      })),
  },
  rate: {
    title: 'Audience rates',
    view: (ctx) => ({
      ...turn(ctx),
      screen: 'rate',
      endsAt: ctx.now + 12_000,
      voted: 2,
      voters: 4,
    }),
  },
  result: {
    title: 'Result of the turn',
    view: (ctx) => ({
      ...turn(ctx),
      screen: 'result',
      results: results(ctx),
      scores: scores(ctx),
      last: false,
    }),
  },
};

export const phone: PhoneFixtures<KaraokeTypes> = {
  intro: {
    title: 'Intro',
    view: (ctx) => ({
      screen: 'intro',
      key: 'intro',
      mode: 'duet',
      judge: 'both',
      endsAt: ctx.now + 12_000,
    }),
  },
  ready: {
    title: 'My turn: mic on?',
    me: 1,
    view: (ctx) => ({
      ...turn(ctx),
      screen: 'ready',
      role: 'singer',
      part: 1,
      ready: false,
      usesMic: true,
    }),
  },
  readyNoMic: {
    title: 'My turn (audience judges: no mic)',
    me: 1,
    view: (ctx) => ({
      ...turn(ctx),
      screen: 'ready',
      role: 'singer',
      part: 1,
      ready: false,
      usesMic: false,
    }),
  },
  readyDone: {
    title: 'Ready',
    view: (ctx) => ({
      ...turn(ctx),
      screen: 'ready',
      role: 'singer',
      part: 0,
      ready: true,
      usesMic: true,
    }),
  },
  waitFor: {
    title: 'Waiting for the singers (sitting out)',
    me: 2,
    view: (ctx) => ({ ...turn(ctx), screen: 'ready', role: 'wait', sitOut: true }),
  },
  sing: {
    title: 'Singing (no mic)',
    view: (ctx) => ({
      ...turn(ctx),
      screen: 'sing',
      role: 'singer',
      part: 0,
      startAt: ctx.now - 3000,
      lines: PART0,
      mic: false,
      difficulty: 'medium',
    }),
  },
  listen: {
    title: 'Listening',
    me: 2,
    view: (ctx) => ({ ...turn(ctx), screen: 'sing', role: 'listen' }),
  },
  rate: {
    title: 'Rate the singers',
    me: 2,
    view: (ctx) => ({
      ...turn(ctx),
      screen: 'rate',
      role: 'rater',
      endsAt: ctx.now + 12_000,
      stars: null,
      weight: 2,
    }),
  },
  rated: {
    title: 'Rated',
    me: 2,
    view: (ctx) => ({
      ...turn(ctx),
      screen: 'rate',
      role: 'rater',
      endsAt: ctx.now + 12_000,
      stars: 4,
      weight: 1,
    }),
  },
  rateWait: {
    title: 'Singer waits for the stars',
    view: (ctx) => ({ ...turn(ctx), screen: 'rate', role: 'wait', endsAt: ctx.now + 12_000 }),
  },
  result: {
    title: 'Result',
    view: (ctx) => ({
      ...turn(ctx),
      screen: 'result',
      results: results(ctx),
      scores: scores(ctx),
      last: false,
      mine: 7800,
    }),
  },
};
