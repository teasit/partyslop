/** Sample TV and phone screens for /preview.html?game=bluff (see client/js/preview/fixture.js). */
import type { Fixtures, PhoneFixtures, PreviewCtx } from '/js/preview/fixture.js';
import type { BluffTypes, RevealedOption } from '/shared/games/bluff.js';

const points = { truth: 1000, fooled: 500 };
const q = 'Wofür wurde der Kaugummi ursprünglich erfunden?';
const texts = [
  'Als Ersatz für Zahnpasta',
  'Gegen Seekrankheit',
  'Als Kautschuk-Ersatz für Reifen',
  'Zum Abdichten von Fässern',
  'Für Astronauten',
  'Als Medizin gegen Husten',
  'Gegen Heimweh im Krieg',
  'Als Fischköder',
];
const round = (ctx: PreviewCtx) => ({ round: 3, rounds: 5, q, mult: 1, endsAt: ctx.now + 30_000 });
const options = (n: number) =>
  texts.slice(0, n).map((text, id) => ({ id, text, censored: id === 4 }));

const lie = (ctx: PreviewCtx): RevealedOption => ({
  id: 1,
  text: texts[1],
  truth: false,
  authors: [ctx.players[0].id],
  voters: ctx.players.slice(1, 3).map((p) => p.id),
  audience: 2,
  points: 500,
});
const truth = (ctx: PreviewCtx): RevealedOption => ({
  id: 2,
  text: texts[2],
  truth: true,
  authors: [],
  voters: ctx.players.slice(3).map((p) => p.id),
  audience: 0,
  points: 1000,
});
const reveal = (ctx: PreviewCtx, o: RevealedOption) => ({
  screen: 'reveal' as const,
  key: 'rev3',
  round: 3,
  rounds: 5,
  q,
  info: 'Thomas Adams wollte aus Chicle Gummireifen machen – es klappte nicht.',
  truth: texts[2],
  reveal: [o],
  deltas: {},
  startedAt: ctx.now,
});

export const fixtures: Fixtures<BluffTypes> = {
  intro: {
    title: 'Intro',
    view: (ctx) => ({ screen: 'intro', key: 'intro', endsAt: ctx.now + 12_000, rounds: 5, points }),
  },
  write: {
    title: 'Writing lies (double points)',
    view: (ctx) => ({
      ...round(ctx),
      mult: 2,
      screen: 'write',
      key: 'w3',
      players: ctx.players.map((p) => p.id),
      done: ctx.players.slice(0, 2).map((p) => p.id),
    }),
  },
  vote: {
    title: 'Voting (one censored)',
    view: (ctx) => ({
      ...round(ctx),
      screen: 'vote',
      key: 'v3',
      players: ctx.players.map((p) => p.id),
      options: options(5),
      done: ctx.players.slice(0, 1).map((p) => p.id),
      audience: 3,
    }),
  },
  voteMany: {
    title: 'Voting, many answers',
    players: 8,
    view: (ctx) => ({
      ...round(ctx),
      screen: 'vote',
      key: 'v3',
      players: ctx.players.map((p) => p.id),
      options: options(8).map((o) => ({ ...o, censored: false })),
      done: [],
      audience: 0,
    }),
  },
  revealLie: {
    title: 'Reveal: a lie that fooled two',
    min: 3,
    view: (ctx) => reveal(ctx, lie(ctx)),
  },
  revealTruth: {
    title: 'Reveal: the truth',
    min: 4,
    view: (ctx) => reveal(ctx, truth(ctx)),
  },
  scores: {
    title: 'Standings',
    view: (ctx) => ({
      screen: 'scores',
      key: 's3',
      last: false,
      standings: ctx.players.map((p, i) => ({
        pid: p.id,
        score: 4000 - i * 700,
        rank: i + 1,
        delta: 500,
      })),
    }),
  },
};

export const phone: PhoneFixtures<BluffTypes> = {
  intro: { title: 'Intro', view: () => ({ screen: 'intro', key: 'intro', rounds: 5, points }) },
  write: {
    title: 'Writing a lie',
    view: (ctx) => ({ ...round(ctx), mult: 2, screen: 'write', key: 'w3', lie: null, max: 60 }),
  },
  written: {
    title: 'Lie sent',
    view: (ctx) => ({ ...round(ctx), screen: 'write', key: 'w3', lie: texts[1], max: 60 }),
  },
  vote: {
    title: 'Voting (own lie marked)',
    view: (ctx) => ({
      ...round(ctx),
      screen: 'vote',
      key: 'v3',
      options: texts.slice(0, 5).map((text, id) => ({ id, text, mine: id === 1 })),
      vote: null,
    }),
  },
  voted: {
    title: 'Voted',
    view: (ctx) => ({
      ...round(ctx),
      screen: 'vote',
      key: 'v3',
      options: texts.slice(0, 5).map((text, id) => ({ id, text, mine: id === 1 })),
      vote: 3,
    }),
  },
  audienceVote: {
    title: 'Audience: voting',
    audience: true,
    view: (ctx) => ({
      ...round(ctx),
      screen: 'vote',
      key: 'v3',
      options: texts.slice(0, 5).map((text, id) => ({ id, text })),
      vote: null,
    }),
  },
  revealFooled: {
    title: 'Reveal: fooled two, fell for one',
    min: 3,
    view: (ctx) => ({
      screen: 'reveal',
      key: 'rev3',
      truth: texts[2],
      info: 'Thomas Adams wollte aus Chicle Gummireifen machen.',
      points: 1000,
      foundTruth: false,
      fooled: ctx.players.slice(1, 3).map((p) => p.id),
      votedFor: { text: texts[3], authors: [ctx.players[1].id] },
      reveal: [lie(ctx), truth(ctx)],
    }),
  },
  revealTruth: {
    title: 'Reveal: found the truth',
    view: (ctx) => ({
      screen: 'reveal',
      key: 'rev3',
      truth: texts[2],
      info: '',
      points: 1000,
      foundTruth: true,
      fooled: [],
      votedFor: null,
      reveal: [lie(ctx), truth(ctx)],
    }),
  },
  scores: {
    title: 'Standings',
    view: () => ({ screen: 'scores', key: 's3', score: 3300, rank: 2, delta: 500, players: 4 }),
  },
};
