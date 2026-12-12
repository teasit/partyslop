/** Sample TV and phone screens for /preview.html?game=quiz (see client/js/preview/fixture.js). */
import type { Fixtures, PhoneFixtures, PreviewCtx } from '/js/preview/fixture.js';
import type { QuizGuess, QuizTypes } from '/shared/games/quiz.js';

const points = { closest: 500, second: 250, exactBonus: 500 };
const text = 'Wie hoch ist der Eiffelturm (mit Antenne)?';
const correct = 330;
const set = { title: 'Bauwerke', icon: '🏛️' };

/** Guesses of the fake players, best first (as the server sorts them). */
const guesses = (ctx: PreviewCtx, over = false): QuizGuess[] => {
  const values = [330, 300, 412, 250, 1200, 120, 345, 310];
  return ctx.players
    .slice(0, -1)
    .map((p, i) => ({ pid: p.id, value: values[i % values.length] }))
    .map((g) => ({ ...g, diff: Math.abs(g.value - correct), over: over && g.value > correct }))
    .sort((a, b) => Number(a.over) - Number(b.over) || a.diff - b.diff)
    .map((g, i) => ({
      ...g,
      exact: g.diff === 0,
      place: g.over ? null : i + 1,
      points: g.over ? 0 : i === 0 ? 1000 : i === 1 ? 250 : 0,
    }));
};
const reveal = (ctx: PreviewCtx, over = false) => ({
  screen: 'reveal' as const,
  key: 'r3',
  round: 3,
  rounds: 8,
  text,
  unit: 'm',
  info: 'Ohne Antenne sind es 300 Meter – im Sommer wächst er durch die Hitze um bis zu 15 cm.',
  correct,
  guesses: guesses(ctx, over),
  missing: [ctx.players[ctx.players.length - 1].id],
});

export const fixtures: Fixtures<QuizTypes> = {
  intro: {
    title: 'Intro',
    view: (ctx) => ({
      screen: 'intro',
      key: 'intro',
      ns: 'quiz',
      icon: '🧮',
      rounds: 8,
      answerTime: 30,
      endsAt: ctx.now + 12_000,
      points,
    }),
  },
  priceIntro: {
    title: 'Intro of Preisfieber (ns: price)',
    view: (ctx) => ({
      screen: 'intro',
      key: 'intro',
      ns: 'price',
      icon: '🏷️',
      rounds: 8,
      answerTime: 30,
      endsAt: ctx.now + 12_000,
      points,
    }),
  },
  question: {
    title: 'Question, some answered',
    view: (ctx) => ({
      screen: 'question',
      key: 'q3',
      round: 3,
      rounds: 8,
      text,
      unit: 'm',
      set,
      startedAt: ctx.now - 12_000,
      endsAt: ctx.now + 18_000,
      answered: ctx.players.slice(1, 3).map((p) => p.id),
      waiting: ctx.players.map((p) => p.id),
    }),
  },
  year: {
    title: 'Question: a year, almost over',
    view: (ctx) => ({
      screen: 'question',
      key: 'q4',
      round: 4,
      rounds: 8,
      text: 'In welchem Jahr wurde der Eiffelturm eröffnet?',
      unit: '',
      year: true,
      set,
      startedAt: ctx.now - 26_000,
      endsAt: ctx.now + 4_000,
      answered: ctx.players.map((p) => p.id),
      waiting: ctx.players.map((p) => p.id),
    }),
  },
  reveal: {
    title: 'Reveal (before the drum roll ends)',
    min: 3,
    view: (ctx) => reveal(ctx),
  },
  priceReveal: {
    title: 'Reveal of Preisfieber (over-bids)',
    min: 4,
    view: (ctx) => reveal(ctx, true),
  },
  scores: {
    title: 'Standings',
    view: (ctx) => ({
      screen: 'scores',
      key: 's3',
      round: 3,
      rounds: 8,
      standings: ctx.players.map((p, i) => ({
        pid: p.id,
        score: 2500 - i * 400,
        rank: i + 1,
        delta: i < 2 ? 500 - i * 250 : 0,
      })),
      last: false,
    }),
  },
};

const question = (ctx: PreviewCtx, submitted: boolean) => ({
  screen: 'question' as const,
  key: 'q3',
  round: 3,
  rounds: 8,
  text,
  unit: 'm',
  endsAt: ctx.now + 18_000,
  submitted,
  value: submitted ? 412 : null,
});

export const phone: PhoneFixtures<QuizTypes> = {
  intro: {
    title: 'Intro',
    view: () => ({ screen: 'intro', key: 'intro', ns: 'quiz', icon: '🧮', rounds: 8, points }),
  },
  question: { title: 'Keypad', view: (ctx) => question(ctx, false) },
  sent: { title: 'Answer sent', view: (ctx) => question(ctx, true) },
  exact: {
    title: 'Reveal: exact',
    view: () => ({
      screen: 'reveal',
      key: 'r3',
      correct,
      unit: 'm',
      mine: { value: 330, diff: 0, points: 1500, place: 1, exact: true, over: false },
      total: 2100,
    }),
  },
  off: {
    title: 'Reveal: off by 82',
    view: () => ({
      screen: 'reveal',
      key: 'r3',
      correct,
      unit: 'm',
      mine: { value: 412, diff: 82, points: 0, place: 3, exact: false, over: false },
      total: 600,
    }),
  },
  over: {
    title: 'Reveal: over-bid (Preisfieber)',
    view: () => ({
      screen: 'reveal',
      key: 'r3',
      correct,
      unit: '€',
      mine: { value: 345, diff: 15, points: 0, place: null, exact: false, over: true },
      total: 600,
    }),
  },
  none: {
    title: 'Reveal: no answer',
    view: () => ({ screen: 'reveal', key: 'r3', correct, unit: 'm', mine: null, total: 600 }),
  },
  scores: {
    title: 'Standings',
    view: () => ({
      screen: 'scores',
      key: 's3',
      rank: 2,
      score: 2100,
      delta: 250,
      players: 4,
      last: false,
    }),
  },
};
