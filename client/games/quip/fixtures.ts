/** Sample TV and phone screens for /preview.html?game=quip (see client/js/preview/fixture.js). */
import type { Fixtures, PhoneFixtures, PreviewCtx } from '/js/preview/fixture.js';
import type { QuipResult, QuipTypes, VoteOption } from '/shared/games/quip.js';

const points = { vote: 100, win: 250, sweep: 500, finalVote: 150 };
const prompt = 'Das Schlimmste, was man bei einem ersten Date sagen kann: ___';
const options: VoteOption[] = [
  { id: 0, text: 'Meine Mutter wartet im Auto.', censored: false },
  { id: 1, text: 'Ich hab dein Profil ausgedruckt und laminiert.', censored: false },
];
const finalOptions: VoteOption[] = [
  ...options,
  { id: 2, text: null, censored: true },
  { id: 3, text: 'Zahlen wir getrennt? Also auch getrennte Tische?', censored: false },
];
const vote = (ctx: PreviewCtx, final = false) => ({
  screen: 'vote' as const,
  key: final ? 'final' : 'v2',
  round: 1,
  rounds: 2,
  final,
  duel: 2,
  duels: 3,
  prompt,
  endsAt: ctx.now + 20_000,
});
const result = (ctx: PreviewCtx): QuipResult => ({
  screen: 'result',
  key: 'r2',
  round: 1,
  rounds: 2,
  final: false,
  prompt,
  options: [
    {
      pid: ctx.players[0].id,
      text: options[1].text,
      censored: false,
      voters: ctx.players.slice(2).map((p) => p.id),
      audience: 3,
      points: 750,
    },
    {
      pid: ctx.players[1].id,
      text: options[0].text,
      censored: false,
      voters: [],
      audience: 0,
      points: 0,
    },
  ],
  sweep: ctx.players[0].id,
  jinx: false,
  forfeit: false,
});

export const fixtures: Fixtures<QuipTypes> = {
  intro: {
    title: 'Intro',
    view: (ctx) => ({
      screen: 'intro',
      key: 'intro',
      rounds: 2,
      finalRound: true,
      points,
      endsAt: ctx.now + 12_000,
    }),
  },
  write: {
    title: 'Writing (some done)',
    view: (ctx) => ({
      screen: 'write',
      key: 'w1',
      round: 1,
      rounds: 2,
      final: false,
      endsAt: ctx.now + 60_000,
      players: ctx.players.map((p) => p.id),
      done: ctx.players.filter((_, i) => i % 2).map((p) => p.id),
    }),
  },
  vote: {
    title: 'Voting on a duel',
    view: (ctx) => ({
      ...vote(ctx),
      options,
      voters: ctx.players.slice(2).map((p) => p.id),
      done: ctx.players.slice(2, 3).map((p) => p.id),
      audience: 2,
    }),
  },
  voteFinal: {
    title: 'Final round: four answers, one censored',
    players: 6,
    view: (ctx) => ({
      ...vote(ctx, true),
      options: finalOptions,
      voters: ctx.players.map((p) => p.id),
      done: [],
      audience: 0,
    }),
  },
  result: {
    title: 'Result with a sweep (Pointe!)',
    min: 3,
    view: result,
  },
  jinx: {
    title: 'Result: jinx (same answer)',
    min: 2,
    view: (ctx) => ({
      ...result(ctx),
      options: result(ctx).options.map((o) => ({
        ...o,
        text: 'Ich bin verheiratet.',
        voters: [],
        audience: 0,
        points: 0,
      })),
      sweep: null,
      jinx: true,
    }),
  },
  scores: {
    title: 'Standings',
    view: (ctx) => ({
      screen: 'scores',
      key: 's1',
      last: false,
      standings: ctx.players.map((p, i) => ({ pid: p.id, score: 1500 - i * 250, rank: i + 1 })),
    }),
  },
};

export const phone: PhoneFixtures<QuipTypes> = {
  intro: {
    title: 'Intro',
    view: () => ({ screen: 'intro', key: 'intro', rounds: 2, finalRound: true, points }),
  },
  write: {
    title: 'Writing an answer',
    view: (ctx) => ({
      screen: 'write',
      key: 'w1',
      round: 1,
      rounds: 2,
      final: false,
      endsAt: ctx.now + 60_000,
      max: 80,
      current: { i: 1, prompt },
      count: 2,
      answered: 1,
    }),
  },
  written: {
    title: 'All answers written',
    view: (ctx) => ({
      screen: 'write',
      key: 'w1',
      round: 1,
      rounds: 2,
      final: false,
      endsAt: ctx.now + 60_000,
      max: 80,
      current: null,
      count: 2,
      answered: 2,
    }),
  },
  vote: {
    title: 'Voting',
    me: 2,
    view: (ctx) => ({ ...vote(ctx), options, mine: -1, canVote: true, vote: null }),
  },
  ownDuel: {
    title: 'Own duel: no vote',
    view: (ctx) => ({ ...vote(ctx), options, mine: 0, canVote: false, vote: null }),
  },
  voteFinal: {
    title: 'Final vote (own answer marked)',
    view: (ctx) => ({
      ...vote(ctx, true),
      options: finalOptions,
      mine: 1,
      canVote: true,
      vote: null,
    }),
  },
  result: {
    title: 'Result: points',
    min: 3,
    view: (ctx) => ({ ...result(ctx), mine: 750 }),
  },
  scores: {
    title: 'Standings',
    view: () => ({ screen: 'scores', key: 's1', score: 1250, rank: 2, players: 4 }),
  },
};
