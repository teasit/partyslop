/** Sample TV and phone screens for /preview.html?game=memory (see client/js/preview/fixture.js). */
import type { Fixtures, PhoneFixtures, PreviewCtx } from '/js/preview/fixture.js';
import type { MemoryBoard, MemoryCard, MemoryTypes, TeamScore } from '/shared/games/memory.js';

const SYMS = ['🍕', '🚀', '🐙', '🎸', '🌵', '🦄', '🍩', '⚽', '🎩', '🐸', '🌈', '🍉'];

/** 24 cards: some found (by players), two up, the rest down */
const cards = (ctx: PreviewCtx, done = false): MemoryCard[] =>
  SYMS.flatMap((s) => [s, s]).map((sym, i) => {
    const pair = i % 12;
    if (done || pair < 4)
      return { sym, state: 'gone', by: ctx.players[pair % ctx.players.length].id };
    if (i === 9 || i === 14) return { sym, state: 'up' };
    return { sym: null, state: 'down' };
  });

const teams = (ctx: PreviewCtx): TeamScore[] => [
  {
    id: 1,
    name: 'Team Pink',
    color: '#ff4f9a',
    members: ctx.players.filter((_, i) => i % 2 === 0).map((p) => p.id),
    score: 3,
  },
  {
    id: 2,
    name: 'Team Türkis',
    color: '#3ee0d0',
    members: ctx.players.filter((_, i) => i % 2 === 1).map((p) => p.id),
    score: 1,
  },
];

const base = (ctx: PreviewCtx, mode: 'ffa' | 'teams') => ({
  mode,
  pairs: 12,
  teams: mode === 'teams' ? teams(ctx) : [],
  players: ctx.players.map((p, i) => ({ pid: p.id, score: [2, 1, 1, 0, 0, 0, 0, 0][i] ?? 0 })),
});

const board = (ctx: PreviewCtx, mode: 'ffa' | 'teams', done = false): MemoryBoard => ({
  ...base(ctx, mode),
  screen: 'board',
  key: 'board',
  cards: cards(ctx, done),
  turnPid: mode === 'ffa' && !done ? ctx.players[0].id : null,
  turnTeam: mode === 'teams' && !done ? 1 : null,
  endsAt: done ? 0 : ctx.now + 9_000,
  streak: done ? 0 : 2,
  done,
});

export const fixtures: Fixtures<MemoryTypes> = {
  intro: {
    title: 'Intro (free-for-all)',
    view: (ctx) => ({
      ...base(ctx, 'ffa'),
      screen: 'intro',
      key: 'intro',
      turnTime: 15,
      endsAt: ctx.now + 12_000,
    }),
  },
  introTeams: {
    title: 'Intro (teams)',
    min: 2,
    view: (ctx) => ({
      ...base(ctx, 'teams'),
      screen: 'intro',
      key: 'intro',
      turnTime: 15,
      endsAt: ctx.now + 12_000,
    }),
  },
  board: {
    title: 'Board (free-for-all, two cards up, streak)',
    view: (ctx) => board(ctx, 'ffa'),
  },
  boardTeams: {
    title: 'Board (teams)',
    min: 2,
    view: (ctx) => board(ctx, 'teams'),
  },
  done: {
    title: 'All pairs found',
    view: (ctx) => board(ctx, 'ffa', true),
  },
};

export const phone: PhoneFixtures<MemoryTypes> = {
  intro: {
    title: 'Intro (teams)',
    min: 2,
    view: (ctx) => ({
      ...base(ctx, 'teams'),
      screen: 'intro',
      key: 'intro',
      turnTime: 15,
      myTeam: 1,
    }),
  },
  myTurn: {
    title: 'My turn (free-for-all)',
    view: (ctx) => ({ ...board(ctx, 'ffa'), myTurn: true, myTeam: null }),
  },
  waitTeam: {
    title: 'Other team at turn',
    min: 2,
    me: 1,
    view: (ctx) => ({ ...board(ctx, 'teams'), myTurn: false, myTeam: 2 }),
  },
  wait: {
    title: 'Waiting',
    view: () => ({ screen: 'wait', key: 'wait' }),
  },
};
