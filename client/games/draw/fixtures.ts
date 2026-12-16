/** Sample TV and phone screens for /preview.html?game=draw (see client/js/preview/fixture.js). */
import type { Fixtures, PhoneFixtures, PreviewCtx } from '/js/preview/fixture.js';
import type { DrawTypes, ExtraPhase, FeedEntry, TurnBase } from '/shared/games/draw.js';
import type { PaintOp } from '/shared/draw-core.js';

/** A little house in the sun (192×144 pixels, colours from PALETTE). */
const house: PaintOp[] = [
  { t: 'l', c: 9, s: 8, g: 1, p: [0, 140, 191, 140] },
  { t: 'l', c: 1, s: 2, g: 2, p: [60, 120, 60, 70, 130, 70, 130, 120, 60, 120] },
  { t: 'l', c: 4, s: 2, g: 3, p: [52, 72, 95, 35, 138, 72, 52, 72] },
  { t: 'f', c: 4, x: 95, y: 55, g: 4 },
  { t: 'l', c: 14, s: 2, g: 5, p: [85, 120, 85, 95, 105, 95, 105, 120] },
  { t: 'l', c: 6, s: 8, g: 6, p: [160, 25, 162, 27] },
  { t: 'l', c: 6, s: 2, g: 7, p: [160, 8, 160, 14, 178, 26, 172, 26, 146, 26, 140, 26] },
];
const word = 'Haus am See';
const mask = [...word].map((c, i) => (c === ' ' ? ' ' : i === 0 || i === 5 ? c : null));
const turn = (
  ctx: PreviewCtx,
  phase: 'choose' | 'draw',
  extra: ExtraPhase | null = null,
): TurnBase => ({
  key: 't4',
  phase,
  round: 2,
  rounds: 3,
  drawer: ctx.players[0].id,
  endsAt:
    ctx.now + (phase === 'choose' ? 15_000 : extra === 'offer' ? 5_000 : extra ? 10_000 : 55_000),
  mask: phase === 'choose' ? null : mask,
  feed: feed(ctx),
  extra,
  scores: scores(ctx),
  guessed: [ctx.players[1].id],
});
const feed = (ctx: PreviewCtx): FeedEntry[] => [
  { pid: ctx.players[1].id, text: 'Hütte' },
  { pid: ctx.players[2 % ctx.players.length].id, text: 'Haus' },
  { pid: ctx.players[1].id, ok: true, points: 320 },
  { pid: ctx.players[3 % ctx.players.length].id, ok: true, audience: true },
];
const scores = (ctx: PreviewCtx) =>
  ctx.players.map((p, i) => ({ pid: p.id, score: 900 - i * 150, rank: i + 1 }));

export const fixtures: Fixtures<DrawTypes> = {
  intro: {
    title: 'Intro',
    view: (ctx) => ({
      screen: 'intro',
      key: 'intro',
      rounds: 3,
      drawTime: 80,
      endsAt: ctx.now + 12_000,
    }),
  },
  choose: {
    title: 'Drawer chooses a word',
    view: (ctx) => ({
      ...turn(ctx, 'choose'),
      screen: 'turn',
      feed: [],
      scores: scores(ctx),
      guessed: [],
      players: ctx.players.map((p) => p.id),
    }),
  },
  turn: {
    title: 'Drawing, one guessed it',
    min: 3,
    view: (ctx) => ({
      ...turn(ctx, 'draw'),
      screen: 'turn',
      scores: scores(ctx),
      guessed: [ctx.players[1].id],
      players: ctx.players.map((p) => p.id),
    }),
    events: () => [{ e: 'sync', ops: house }],
  },
  paintOn: {
    title: 'Everybody guessed: "Let me Paint!" taken',
    view: (ctx) => ({
      ...turn(ctx, 'draw', 'paint'),
      screen: 'turn',
      scores: scores(ctx),
      guessed: ctx.players.slice(1).map((p) => p.id),
      players: ctx.players.map((p) => p.id),
    }),
    events: () => [{ e: 'sync', ops: house }],
  },
  end: {
    title: 'Turn over',
    min: 3,
    view: (ctx) => ({
      screen: 'end',
      key: 'e4',
      word,
      drawer: ctx.players[0].id,
      drawerPoints: 160,
      deltas: { [ctx.players[1].id]: 320, [ctx.players[0].id]: 160 },
      scores: scores(ctx),
      round: 2,
      rounds: 3,
      last: false,
    }),
  },
  nobody: {
    title: 'Turn over, nobody guessed',
    view: (ctx) => ({
      screen: 'end',
      key: 'e4',
      word,
      drawer: ctx.players[0].id,
      drawerPoints: 0,
      deltas: {},
      scores: scores(ctx),
      round: 3,
      rounds: 3,
      last: true,
    }),
  },
};

export const phone: PhoneFixtures<DrawTypes> = {
  intro: {
    title: 'Intro',
    view: () => ({ screen: 'intro', key: 'intro', rounds: 3, drawTime: 80 }),
  },
  choose: {
    title: 'Drawer: choose a word',
    me: 0,
    view: (ctx) => ({
      ...turn(ctx, 'choose'),
      screen: 'turn',
      role: 'drawer',
      choices: [
        { key: 'a', word },
        { key: 'b', word: 'Leuchtturm' },
        { key: 'c', word: 'Zahnbürste' },
      ],
      word: null,
      guessedCount: 0,
    }),
  },
  drawing: {
    title: 'Drawer: drawing pad',
    me: 0,
    view: (ctx) => ({
      ...turn(ctx, 'draw'),
      screen: 'turn',
      role: 'drawer',
      choices: null,
      word,
      guessedCount: 1,
    }),
  },
  offer: {
    title: 'Drawer: everybody guessed, "Let me Paint!"',
    me: 0,
    view: (ctx) => ({
      ...turn(ctx, 'draw', 'offer'),
      screen: 'turn',
      role: 'drawer',
      choices: null,
      word,
      guessedCount: ctx.players.length - 1,
    }),
  },
  paintOn: {
    title: 'Drawer: painting on in the extra time',
    me: 0,
    view: (ctx) => ({
      ...turn(ctx, 'draw', 'paint'),
      screen: 'turn',
      role: 'drawer',
      choices: null,
      word,
      guessedCount: ctx.players.length - 1,
    }),
  },
  guess: {
    title: 'Guesser: watching and guessing',
    me: 2,
    view: (ctx) => ({
      ...turn(ctx, 'draw'),
      screen: 'turn',
      role: 'guesser',
      solved: null,
      word: null,
      score: 450,
    }),
    events: () => [
      { e: 'sync', ops: house },
      { e: 'close', text: 'Haus' },
    ],
  },
  waiting: {
    title: 'Guesser: drawer is choosing',
    me: 2,
    view: (ctx) => ({
      ...turn(ctx, 'choose'),
      screen: 'turn',
      role: 'guesser',
      solved: null,
      word: null,
      score: 450,
    }),
  },
  solved: {
    title: 'Guesser: solved',
    me: 1,
    view: (ctx) => ({
      ...turn(ctx, 'draw'),
      screen: 'turn',
      role: 'guesser',
      solved: { points: 320 },
      word,
      score: 770,
    }),
    events: () => [{ e: 'sync', ops: house }],
  },
  audience: {
    title: 'Audience',
    audience: true,
    view: (ctx) => ({ ...turn(ctx, 'draw'), screen: 'turn', role: 'audience' }),
    events: () => [{ e: 'sync', ops: house }],
  },
  end: {
    title: 'Turn over: points',
    min: 3,
    view: (ctx) => ({
      screen: 'end',
      key: 'e4',
      word,
      drawer: ctx.players[0].id,
      drawerPoints: 160,
      deltas: {},
      scores: scores(ctx),
      round: 2,
      rounds: 3,
      last: false,
      mine: 320,
    }),
  },
};
