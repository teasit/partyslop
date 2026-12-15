/** Sample TV and phone screens for /preview.html?game=taboo (see client/js/preview/fixture.js). */
import type { Fixtures, PhoneFixtures, PreviewCtx } from '/js/preview/fixture.js';
import type { CardResult, TabooCard, TabooTypes, TeamScore } from '/shared/games/taboo.js';

const COLORS = ['#ff4f9a', '#3ee0d0', '#ffd23f'];
const NAMES = ['Team Pink', 'Team Türkis', 'Team Gelb'];

/** the players in `n` teams, round robin */
const teams = (ctx: PreviewCtx, n = 2): TeamScore[] =>
  Array.from({ length: n }, (_, i) => ({
    id: i + 1,
    name: NAMES[i],
    color: COLORS[i],
    members: ctx.players.filter((_, k) => k % n === i).map((p) => p.id),
    score: [7, 4, 9][i],
  }));

const card: TabooCard = {
  key: 'leuchtturm',
  term: 'Leuchtturm',
  banned: ['Licht', 'Meer', 'Schiff', 'Küste', 'Turm'],
};

const results = (ctx: PreviewCtx): CardResult[] => [
  { term: 'Kühlschrank', res: 'ok', by: null },
  { term: 'Fahrradschloss', res: 'skip', by: null },
  { term: 'Gänseblümchen', res: 'buzz', by: ctx.players[1].id },
  { term: 'Weihnachtsmarkt', res: 'ok', by: null },
];

const turnBase = (ctx: PreviewCtx, phase: 'ready' | 'play') => ({
  key: 'turn3',
  phase,
  turn: 3,
  turns: 8,
  team: 1,
  explainer: ctx.players[0].id,
  endsAt: ctx.now + (phase === 'ready' ? 15_000 : 48_000),
  teams: teams(ctx),
  count: phase === 'play' ? 2 : 0,
});

const intro = (ctx: PreviewCtx, n = 2) => ({
  screen: 'intro' as const,
  key: 'intro',
  rounds: 2,
  turnTime: 60,
  skipPenalty: true,
  teams: teams(ctx, n),
});

const summary = (ctx: PreviewCtx) => ({
  screen: 'summary' as const,
  key: 'sum3',
  team: 1,
  explainer: ctx.players[0].id,
  results: results(ctx),
  open: 'Leuchtturm',
  teams: teams(ctx),
  last: false,
});

export const fixtures: Fixtures<TabooTypes> = {
  intro: {
    title: 'Intro (2 teams)',
    min: 2,
    view: (ctx) => ({ ...intro(ctx), endsAt: ctx.now + 12_000 }),
  },
  intro3: {
    title: 'Intro (3 teams)',
    players: 6,
    min: 3,
    view: (ctx) => ({ ...intro(ctx, 3), endsAt: ctx.now + 12_000 }),
  },
  ready: {
    title: 'Turn: get ready',
    min: 2,
    view: (ctx) => ({ ...turnBase(ctx, 'ready'), screen: 'turn', results: [] }),
  },
  play: {
    title: 'Turn: explaining, some results',
    min: 2,
    view: (ctx) => ({
      ...turnBase(ctx, 'play'),
      screen: 'turn',
      results: results(ctx).slice(0, 3),
    }),
  },
  summary: {
    title: 'Summary of a turn',
    min: 2,
    view: summary,
  },
};

export const phone: PhoneFixtures<TabooTypes> = {
  intro: {
    title: 'Intro with the team',
    min: 2,
    view: (ctx) => ({ ...intro(ctx), myTeam: 1 }),
  },
  wait: {
    title: 'Waiting',
    view: () => ({ screen: 'wait', key: 'wait' }),
  },
  explainReady: {
    title: 'Explainer: get ready (Los!)',
    min: 2,
    view: (ctx) => ({
      ...turnBase(ctx, 'ready'),
      screen: 'turn',
      myTeam: 1,
      role: 'explainer',
      card: null,
      results: [],
    }),
  },
  explain: {
    title: 'Explainer: the card',
    min: 2,
    view: (ctx) => ({
      ...turnBase(ctx, 'play'),
      screen: 'turn',
      myTeam: 1,
      role: 'explainer',
      card,
      results: [],
    }),
  },
  guess: {
    title: 'Guesser (own team explains)',
    min: 3,
    me: 2,
    view: (ctx) => ({
      ...turnBase(ctx, 'play'),
      screen: 'turn',
      myTeam: 1,
      role: 'guesser',
      card: null,
      results: results(ctx).slice(-3),
    }),
  },
  watchReady: {
    title: 'Other team: get ready',
    min: 2,
    me: 1,
    view: (ctx) => ({
      ...turnBase(ctx, 'ready'),
      screen: 'turn',
      myTeam: 2,
      role: 'watcher',
      card: null,
      results: [],
    }),
  },
  buzz: {
    title: 'Other team: card and buzzer',
    min: 2,
    me: 1,
    view: (ctx) => ({
      ...turnBase(ctx, 'play'),
      screen: 'turn',
      myTeam: 2,
      role: 'watcher',
      card,
      results: [],
    }),
  },
  summary: {
    title: 'Summary',
    min: 2,
    view: summary,
  },
};
