/** Sample TV and phone screens for /preview.html?game=songs (see client/js/preview/fixture.ts). */
import type { Fixtures, PhoneFixtures, PreviewCtx } from '/js/preview/fixture.js';
import type { SongCard, SongHostView, SongPlayerInfo, SongTypes } from '/shared/games/songs.js';
import type { Team } from '/shared/protocol.js';

type Reveal = Extract<SongHostView, { screen: 'reveal' }>;

const base = { mode: 'timeline' as const, round: 4, rounds: 10, target: 8 };
const LIST = { title: 'Welthits', icon: '🌍' };

/** Two teams, the players split between them. */
const teams = (ctx: PreviewCtx): Team[] =>
  [
    { id: 0, name: 'Team Rot', color: '#ff4057' },
    { id: 1, name: 'Team Blau', color: '#4a8cff' },
  ].map((tm) => ({
    ...tm,
    members: ctx.players.filter((_, i) => i % 2 === tm.id).map((p) => p.id),
  }));

function teamInfos(ctx: PreviewCtx): SongPlayerInfo[] {
  return teams(ctx).map((team, i) => ({
    pid: `team${team.id}`,
    team,
    cards: 4 + i,
    timeline: [],
    tokens: 2 + i,
    points: 0,
    answered: i === 0,
    named: false,
    result: null,
  }));
}

function players(ctx: PreviewCtx, done: (i: number) => boolean): SongPlayerInfo[] {
  return ctx.players.map((p, i) => ({
    pid: p.id,
    team: null,
    cards: 3 + ((i * 2) % 5),
    timeline: [],
    tokens: (i + 2) % 4,
    points: 0,
    answered: done(i),
    named: i === 1,
    result: null,
  }));
}

/** The reveal: every other player right, the first one (top row) too. */
function reveal(ctx: PreviewCtx, winners = false): Reveal {
  return {
    ...base,
    screen: 'reveal',
    key: 'reveal-4',
    list: LIST,
    song: { key: 'x', artist: 'OutKast', title: 'Hey Ya!', year: 2003 },
    winners: winners ? [ctx.players[0].id] : [],
    turn: null,
    next: null,
    players: players(ctx, () => true).map((p, i) => ({
      ...p,
      cards: winners && i === 0 ? base.target : p.cards,
      result: {
        correct: i % 2 === 0,
        points: 0,
        token: i === 0,
        named: i === 0 ? { title: true, artist: true, typedTitle: '', typedArtist: '' } : null,
        bought: false,
        slot: 1,
        between: i % 2 === 0 ? [1998, null] : [1984, 1987],
      },
    })),
  };
}

export const fixtures: Fixtures<SongTypes> = {
  intro: {
    title: 'Rules (timeline mode)',
    view: (ctx) => ({
      ...base,
      round: 0,
      screen: 'intro',
      key: 'intro',
      endsAt: ctx.now + 14_000,
      next: null,
      teams: [],
      steal: false,
    }),
  },
  teamIntro: {
    title: 'Rules (teams, with stealing)',
    view: (ctx) => ({
      ...base,
      round: 0,
      screen: 'intro',
      key: 'intro',
      endsAt: ctx.now + 14_000,
      next: null,
      teams: teams(ctx),
      steal: true,
    }),
  },
  teamListen: {
    title: 'Teams: the red team has placed its song, blue bets on another gap',
    view: (ctx) => ({
      ...base,
      screen: 'listen',
      key: 'listen-4',
      list: LIST,
      source: null,
      startAt: null,
      clip: 30,
      endsAt: ctx.now + 9_000,
      players: teamInfos(ctx),
      turn: {
        pid: 'team0',
        team: teams(ctx)[0],
        timeline: [1965, 1983, 1993, 2008],
        placed: 2,
        bought: false,
        closing: true,
        steals: [{ team: teams(ctx)[1], slot: 3 }],
      },
    }),
  },
  teamReveal: {
    title: 'Teams: red was wrong, blue stole the card',
    view: (ctx) => ({
      ...reveal(ctx),
      turn: 'team0',
      players: teamInfos(ctx).map((p, i) => ({
        ...p,
        result: {
          correct: i === 1,
          points: 0,
          token: i === 1,
          named: i === 1 ? { title: true, artist: true, typedTitle: '', typedArtist: '' } : null,
          bought: false,
          ...(i === 0 ? { slot: 2, between: [1983, 1993] } : { steal: true }),
        },
      })),
    }),
  },
  listen: {
    title: 'A song plays (no source in the preview), two have placed it',
    view: (ctx) => ({
      ...base,
      screen: 'listen',
      key: 'listen-4',
      list: LIST,
      source: null,
      startAt: null,
      clip: 30,
      endsAt: ctx.now + 22_000,
      turn: null,
      players: players(ctx, (i) => i < 2),
    }),
  },
  cueing: {
    title: 'The TV starts the clip: the countdown waits',
    view: (ctx) => ({
      ...base,
      screen: 'listen',
      key: 'listen-4',
      list: LIST,
      source: null,
      startAt: null,
      clip: 30,
      endsAt: null,
      turn: null,
      players: players(ctx, () => false),
    }),
  },
  reveal: { title: 'Reveal: who was right', players: 3, view: (ctx) => reveal(ctx) },
  winner: {
    title: 'Reveal with a winner',
    players: 5,
    view: (ctx) => reveal(ctx, true),
  },
};

const TIMELINE: SongCard[] = [
  { key: 'a', artist: 'Nena', title: '99 Luftballons', year: 1983 },
  { key: 'b', artist: 'Haddaway', title: 'What Is Love', year: 1993 },
  { key: 'c', artist: 'Lady Gaga', title: 'Poker Face', year: 2008 },
];
const SONG: SongCard = { key: 'x', artist: 'OutKast', title: 'Hey Ya!', year: 2003 };

/** A phone while the song plays (timeline or year mode). */
const answer = (ctx: PreviewCtx, o: object = {}) => ({
  ...base,
  key: 'listen-4',
  tokens: 3,
  timeline: TIMELINE,
  points: 0,
  endsAt: ctx.now + 22_000,
  placed: null,
  guess: null,
  bought: false,
  decade: null,
  named: false,
  costs: { buy: 3, decade: 1, skip: 1 },
  canSkip: false,
  closing: false,
  passed: false,
  teams: null,
  ...o,
});

/** Team mode: my team is red; whose turn it is. */
const TEAMS = (turn: 0 | 1) => {
  const mine = { id: 0, name: 'Team Rot', color: '#ff4057' };
  const rival = { id: 1, name: 'Team Blau', color: '#4a8cff' };
  return { mine, turn: turn ? rival : mine };
};

const rivalView = (ctx: PreviewCtx) => ({
  ...base,
  screen: 'rival' as const,
  key: 'listen-4',
  tokens: 3,
  timeline: TIMELINE,
  points: 0,
  teams: TEAMS(1),
  endsAt: ctx.now + 9_000,
  closing: true,
  passed: false,
  named: false,
  theirs: TIMELINE,
  placed: 1,
  steal: { cost: 1, mine: null, taken: [] },
});

export const phone: PhoneFixtures<SongTypes> = {
  intro: {
    title: 'Intro with the start card',
    view: () => ({
      screen: 'intro',
      key: 'intro',
      mode: 'timeline',
      target: 8,
      timeline: TIMELINE.slice(0, 1),
      tokens: 2,
      team: null,
      steal: false,
    }),
  },
  teamPlace: {
    title: "Teams: my team's song",
    view: (ctx) => ({
      ...answer(ctx, { teams: TEAMS(0), canSkip: true }),
      screen: 'place',
    }),
  },
  teamYear: {
    title: "Teams, year mode: my team's song",
    view: (ctx) => ({
      ...answer(ctx, { mode: 'year', teams: TEAMS(0), canSkip: true }),
      screen: 'year',
    }),
  },
  rival: {
    title: "Teams: another team's song, name it for a coin",
    view: (ctx) => ({ ...rivalView(ctx), closing: false, placed: null }),
  },
  steal: {
    title: 'Teams: the other team has placed the song – steal it',
    view: (ctx) => rivalView(ctx),
    taps: ['.sqp-slot:last-child'],
  },
  place: { title: 'Place the song', view: (ctx) => ({ ...answer(ctx), screen: 'place' }) },
  placed: {
    title: 'Placed, decade hint bought, named',
    view: (ctx) => ({ ...answer(ctx, { placed: 2, decade: 2000, named: true }), screen: 'place' }),
  },
  year: {
    title: 'Year mode: type the year',
    view: (ctx) => ({ ...answer(ctx, { mode: 'year', points: 1200 }), screen: 'year' }),
  },
  yearSent: {
    title: 'Year mode: guess sent',
    view: (ctx) => ({
      ...answer(ctx, { mode: 'year', points: 1200, guess: 2001 }),
      screen: 'year',
    }),
  },
  reveal: {
    title: 'Reveal: right, a token',
    view: () => ({
      ...base,
      screen: 'reveal',
      key: 'reveal-4',
      tokens: 4,
      timeline: [...TIMELINE.slice(0, 2), SONG, TIMELINE[2]],
      points: 0,
      song: SONG,
      teams: null,
      turnResult: null,
      result: {
        correct: true,
        points: 0,
        token: true,
        named: null,
        bought: false,
        slot: 2,
        between: [1993, 2008],
      },
    }),
  },
  revealYear: {
    title: 'Reveal (year mode)',
    view: () => ({
      ...base,
      mode: 'year',
      screen: 'reveal',
      key: 'reveal-4',
      tokens: 2,
      timeline: [],
      points: 1700,
      song: SONG,
      teams: null,
      turnResult: null,
      result: {
        correct: false,
        points: 500,
        token: false,
        named: null,
        bought: false,
        guess: 2001,
        diff: 2,
      },
    }),
  },
  wait: { title: 'Waiting', view: () => ({ screen: 'wait', key: 'w' }) },
};
