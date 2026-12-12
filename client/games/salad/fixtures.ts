/** Sample TV and phone screens for /preview.html?game=salad (see client/js/preview/fixture.js). */
import type { Fixtures, PhoneFixtures, PreviewCtx } from '/js/preview/fixture.js';
import type { SaladResult, SaladTypes, Tile, VoteOption, Word } from '/shared/games/salad.js';

const points = { vote: 100, win: 250, sweep: 500, mix: 150, supplier: 50, finalVote: 150 };
const question = 'Was sagt man besser nicht beim Vorstellungsgespräch?';
const options: VoteOption[] = [
  { id: 0, text: 'Ich bin hier nur für den Kaffee.', censored: false },
  { id: 1, text: 'Meine Mutter sagt, ich bin ein Genie!', censored: false },
];
const base = { round: 2, rounds: 3, final: false };
/** an answer, word by word: who wrote each word (null: from the question) */
const words = (ctx: PreviewCtx): Word[] => {
  const by = (i: number) => ctx.players[i % ctx.players.length].id;
  return [
    { text: 'meine', by: by(1) },
    { text: 'Mutter', by: by(2) },
    { text: 'sagt', by: null },
    { text: ',', by: null },
    { text: 'ich', by: by(1) },
    { text: 'bin', by: null },
    { text: 'ein', by: by(3) },
    { text: 'Genie', by: by(2) },
    { text: '!', by: null },
  ];
};
const result = (ctx: PreviewCtx): SaladResult => ({
  ...base,
  screen: 'result',
  key: 'r2',
  question,
  options: [
    {
      pid: ctx.players[0].id,
      text: options[1].text,
      words: words(ctx),
      censored: false,
      voters: ctx.players.slice(2).map((p) => p.id),
      audience: 2,
      points: 900,
      mix: true,
    },
    {
      pid: ctx.players[1].id,
      text: options[0].text,
      words: options[0].text!.split(' ').map((text) => ({ text, by: ctx.players[1].id })),
      censored: false,
      voters: [],
      audience: 0,
      points: 0,
      mix: false,
    },
  ],
  suppliers: ctx.players.slice(1, 3).map((p) => ({ pid: p.id, points: 50 })),
  sweep: ctx.players[0].id,
  forfeit: false,
});
const vote = (ctx: PreviewCtx) => ({
  ...base,
  screen: 'vote' as const,
  key: 'v2',
  duel: 1,
  duels: 2,
  question,
  endsAt: ctx.now + 20_000,
});

export const fixtures: Fixtures<SaladTypes> = {
  intro: {
    title: 'Intro',
    view: (ctx) => ({
      screen: 'intro',
      key: 'intro',
      rounds: 3,
      finalRound: true,
      points,
      minWords: 4,
      mixAuthors: 3,
      endsAt: ctx.now + 12_000,
    }),
  },
  write: {
    title: 'Writing icebreakers',
    view: (ctx) => ({
      ...base,
      screen: 'write',
      key: 'w2',
      endsAt: ctx.now + 60_000,
      players: ctx.players.map((p) => p.id),
      done: ctx.players.slice(0, 1).map((p) => p.id),
    }),
  },
  build: {
    title: 'Building answers',
    view: (ctx) => ({
      ...base,
      screen: 'build',
      key: 'b2',
      endsAt: ctx.now + 60_000,
      players: ctx.players.map((p) => p.id),
      done: [],
      words: 7,
    }),
  },
  vote: {
    title: 'Voting',
    view: (ctx) => ({
      ...vote(ctx),
      options,
      voters: ctx.players.slice(2).map((p) => p.id),
      done: [],
      audience: 1,
    }),
  },
  result: { title: 'Result: sweep, mix, suppliers', min: 3, view: result },
  scores: {
    title: 'Standings',
    view: (ctx) => ({
      screen: 'scores',
      key: 's2',
      last: false,
      standings: ctx.players.map((p, i) => ({ pid: p.id, score: 2000 - i * 300, rank: i + 1 })),
    }),
  },
};

const tiles = (ctx: PreviewCtx): Tile[] =>
  ['Kaffee', 'Mutter', 'laminiert', 'nie', 'Genie', 'Hamster', 'Steuern', 'heimlich', 'sagt'].map(
    (text, i) => ({ id: `h${i}`, text, by: ctx.players[1 + (i % (ctx.players.length - 1))].id }),
  );

export const phone: PhoneFixtures<SaladTypes> = {
  intro: {
    title: 'Intro',
    view: () => ({
      screen: 'intro',
      key: 'intro',
      rounds: 3,
      finalRound: true,
      points,
      minWords: 4,
      mixAuthors: 3,
    }),
  },
  write: {
    title: 'Writing an icebreaker',
    view: (ctx) => ({
      ...base,
      screen: 'write',
      key: 'w2',
      endsAt: ctx.now + 60_000,
      max: 80,
      minWords: 4,
      current: { i: 0, prompt: 'Erzähl was über deinen Lieblingsurlaub.' },
      count: 2,
      answered: 0,
    }),
  },
  build: {
    title: 'Building an answer from tiles',
    view: (ctx) => ({
      ...base,
      screen: 'build',
      key: 'b2',
      endsAt: ctx.now + 60_000,
      maxTiles: 12,
      mixAuthors: 3,
      hand: tiles(ctx),
      current: {
        i: 0,
        question,
        qTiles: ['was', 'sagt', 'man', 'besser', 'nicht', '?'].map((text, i) => ({
          id: `q${i}`,
          text,
          by: null,
        })),
      },
      count: 2,
      answered: 0,
    }),
  },
  vote: {
    title: 'Voting',
    me: 2,
    view: (ctx) => ({ ...vote(ctx), options, mine: -1, canVote: true, vote: null }),
  },
  result: { title: 'Result: points', min: 3, view: (ctx) => ({ ...result(ctx), mine: 900 }) },
  scores: {
    title: 'Standings',
    view: () => ({ screen: 'scores', key: 's2', score: 1700, rank: 2, players: 4 }),
  },
};
