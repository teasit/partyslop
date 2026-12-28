/** Sample TV and phone screens for /preview.html?game=whoami (see client/js/preview/fixture.js). */
import type { Fixtures, PhoneFixtures, PreviewCtx } from '/js/preview/fixture.js';
import type { Guess, WhoAmITypes } from '/shared/games/whoami.js';

const name = 'Marie Curie';
const hints = [
  'Ich wurde 1867 in Warschau geboren.',
  'Ich habe zwei Nobelpreise gewonnen – in zwei verschiedenen Fächern.',
  'Ein chemisches Element trägt den Namen meines Heimatlandes.',
  'Meine Notizbücher strahlen bis heute.',
];
const set = { title: 'Wissenschaft', icon: '🔬' };
/** some letters shown, the rest still hidden */
const mask = (shown: number[]) =>
  [...name].map((c, i) => (c === ' ' || shown.includes(i) ? c : null));

const feed = (ctx: PreviewCtx): Guess[] => [
  { pid: ctx.players[1].id, text: 'Albert Einstein', ok: false, step: 1 },
  { pid: ctx.players[2 % ctx.players.length].id, text: 'Ada Lovelace', ok: false, step: 2 },
  { pid: ctx.players[0].id, text: null, ok: true, step: 3 },
];
const play = (ctx: PreviewCtx, letters: boolean) => ({
  screen: 'play' as const,
  key: 'f2',
  figure: 2,
  figures: 5,
  set,
  phase: letters ? ('letters' as const) : ('hint' as const),
  step: letters ? 5 : 3,
  hintCount: 4,
  hints: letters ? hints : hints.slice(0, 3),
  mask: letters ? mask([0, 3, 6, 9]) : null,
  lettersLeft: letters ? 5 : 0,
  points: letters ? 1 : 3,
  stepAt: ctx.now - 5_000,
  endsAt: ctx.now + (letters ? 4_000 : 15_000),
  feed: feed(ctx),
  tried: [ctx.players[1].id, ctx.players[2 % ctx.players.length].id],
  solved: [{ pid: ctx.players[0].id, step: 3, points: 300, order: 0 }],
  players: ctx.players.map((p) => p.id),
});
const reveal = (ctx: PreviewCtx, won: boolean, standings: boolean) => ({
  screen: 'reveal' as const,
  key: 'r2',
  figure: 2,
  figures: 5,
  name,
  face: null,
  look: { type: 'scientist', gender: 'female' } as const,
  color: '#3a8aff',
  hints,
  hintCount: 4,
  solvers: won
    ? ctx.players
        .slice(0, 3)
        .map((p, i) => ({ pid: p.id, step: 3 + i, points: 300 - i * 100, order: i }))
    : [],
  winner: won ? ctx.players[0].id : null,
  standings: standings
    ? ctx.players.map((p, i) => ({ pid: p.id, score: 900 - i * 200, rank: i + 1 }))
    : null,
  last: false,
});

export const fixtures: Fixtures<WhoAmITypes> = {
  intro: {
    title: 'Intro',
    view: (ctx) => ({
      screen: 'intro',
      key: 'intro',
      endsAt: ctx.now + 12_000,
      figures: 5,
      hintTime: 20,
    }),
  },
  hints: {
    title: 'Hints, guesses, one solved',
    min: 3,
    view: (ctx) => play(ctx, false),
  },
  letters: {
    title: 'Letter round',
    min: 3,
    view: (ctx) => [{ ...play(ctx, true), mask: mask([0, 3, 6]) }, play(ctx, true)],
  },
  reveal: {
    title: 'Reveal: solved (after the drum roll)',
    min: 3,
    view: (ctx) => reveal(ctx, true, false),
  },
  nobody: {
    title: 'Reveal: nobody, with standings',
    view: (ctx) => reveal(ctx, false, true),
  },
};

const phonePlay = (ctx: PreviewCtx, letters: boolean) => {
  const { screen, key, figure, figures, phase, step, hintCount, hints, mask, points, endsAt } =
    play(ctx, letters);
  return { screen, key, figure, figures, phase, step, hintCount, hints, mask, points, endsAt };
};

export const phone: PhoneFixtures<WhoAmITypes> = {
  intro: {
    title: 'Intro',
    view: () => ({ screen: 'intro', key: 'intro', figures: 5, hintTime: 20 }),
  },
  guess: {
    title: 'Hints: one try',
    view: (ctx) => ({
      ...phonePlay(ctx, false),
      tried: false,
      solved: null,
      solvedCount: 1,
      mine: [],
    }),
  },
  wrong: {
    title: 'Wrong guess, wait for the next hint',
    view: (ctx) => ({
      ...phonePlay(ctx, false),
      tried: true,
      solved: null,
      solvedCount: 1,
      mine: [
        { text: 'Albert Einstein', ok: false, step: 1 },
        { text: 'Lise Meitner', ok: false, step: 3 },
      ],
    }),
  },
  letters: {
    title: 'Letter round',
    view: (ctx) => ({
      ...phonePlay(ctx, true),
      tried: false,
      solved: null,
      solvedCount: 1,
      mine: [],
    }),
  },
  solved: {
    title: 'Solved first',
    view: (ctx) => ({
      ...phonePlay(ctx, false),
      tried: true,
      solved: { step: 3, points: 300, order: 0 },
      solvedCount: 1,
      mine: [{ text: name, ok: true, step: 3 }],
    }),
  },
  won: {
    title: 'Reveal: won',
    view: (ctx) => ({
      screen: 'reveal',
      key: 'r2',
      name,
      face: null,
      look: { type: 'scientist', gender: 'female' },
      color: '#3a8aff',
      winner: ctx.players[0].id,
      won: true,
      first: true,
      points: 300,
      solvers: 3,
      score: 900,
      figures: 5,
    }),
  },
  lost: {
    title: 'Reveal: others got it',
    view: (ctx) => ({
      screen: 'reveal',
      key: 'r2',
      name,
      face: null,
      look: { type: 'scientist', gender: 'female' },
      color: '#3a8aff',
      winner: ctx.players[0].id,
      won: false,
      first: false,
      points: 0,
      solvers: 2,
      score: 400,
      figures: 5,
    }),
  },
};
