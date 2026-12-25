/** Sample TV and phone screens for /preview.html?game=halbe (see client/js/preview/fixture.js). */
import type { Fixtures, PhoneFixtures, PreviewCtx } from '/js/preview/fixture.js';
import type { Food, FoodKind } from '/shared/games/halbe-foods.js';
import {
  START,
  cutFood,
  offBy,
  pointsOf,
  type Crew,
  type CutRow,
  type Ends,
  type HalbeTypes,
  type MyKnife,
} from '/shared/games/halbe.js';

const TEAMS = [
  { name: 'Team Rot', color: '#ff5d5d' },
  { name: 'Team Blau', color: '#4a8cff' },
];

/** `n` crews of one player each, or teams of two. */
const crewsOf = (ctx: PreviewCtx, n: number, teams = false): Crew[] =>
  Array.from({ length: Math.min(n, teams ? 2 : ctx.players.length) }, (_, i) => {
    const members = teams
      ? ctx.players.slice(i * 2, i * 2 + 2).map((p) => p.id)
      : [ctx.players[i].id];
    return {
      name: teams ? TEAMS[i].name : null,
      color: teams ? TEAMS[i].color : ctx.players[i].color,
      members,
      score: 412 - i * 57,
    };
  }).filter((c) => c.members.length > 0);

const food = (kind: FoodKind, seed = 7): Food => ({ kind, seed });
const line = (ax: number, ay: number, bx: number, by: number): Ends => [
  { x: ax, y: ay },
  { x: bx, y: by },
];
const CUTS: Ends[] = [
  line(49, 8, 53, 90),
  line(22, 12, 74, 88),
  line(58, 10, 61, 92),
  line(6, 40, 93, 58),
];
const MISSED = line(6, 95, 94, 95);

const intro = (pairs: boolean, singles: boolean, alone = false) => ({
  screen: 'intro' as const,
  key: 'intro',
  rounds: 8,
  cutTime: 20,
  pairs,
  singles,
  alone,
});
const aim = (ctx: PreviewCtx, crews: Crew[], f: Food, done = 1) => ({
  screen: 'aim' as const,
  key: 'r3',
  round: 3,
  rounds: 8,
  food: f,
  endsAt: ctx.now + 13_000,
  crews: crews.map((c, i) => ({ ...c, done: i < done ? c.members.slice(0, 1) : [] })),
});
/** `ends`: one cut per crew. */
const result = (crews: Crew[], f: Food, ends = CUTS, record: number | null = null) => {
  const cuts = crews.map((_, i) => {
    const percent = cutFood(f, ends[i]);
    return percent > 0 && percent < 100 ? percent : null;
  });
  const off = cuts.map((p) => (p === null ? Infinity : offBy(p)));
  const nearest = Math.min(...off);
  const order = crews.map((_, i) => i).sort((a, b) => off[b] - off[a] || a - b);
  return {
    screen: 'result' as const,
    key: 'e3',
    round: 3,
    rounds: 8,
    food: f,
    last: false,
    record,
    crews: crews.map((c, i): CutRow => {
      const best = crews.length > 1 && off[i] === nearest && nearest < Infinity;
      return {
        ...c,
        ends: ends[i],
        percent: cuts[i],
        points: (off[i] < Infinity ? pointsOf(off[i]) : 0) + (best ? 50 : 0),
        best,
        turn: order.indexOf(i),
      };
    }),
  };
};
const soon = (ctx: PreviewCtx) => ctx.now + 9_000;

export const fixtures: Fixtures<HalbeTypes> = {
  intro: {
    title: 'Intro: everybody alone',
    view: (ctx) => ({ ...intro(false, true), endsAt: ctx.now + 12_000 }),
  },
  introPairs: {
    title: 'Intro: pairs and singles',
    view: (ctx) => ({ ...intro(true, true), endsAt: ctx.now + 12_000 }),
  },
  aim: {
    title: 'Aiming: up to four players',
    max: 4,
    view: (ctx) => aim(ctx, crewsOf(ctx, 4), food('banana')),
  },
  aimTeams: {
    title: 'Aiming: two pairs',
    min: 3,
    max: 4,
    view: (ctx) => aim(ctx, crewsOf(ctx, 2, true), food('schnitzel')),
  },
  result: {
    title: 'The cuts: up to four players',
    max: 4,
    view: (ctx) => ({ ...result(crewsOf(ctx, 4), food('steak')), endsAt: soon(ctx) }),
  },
  resultTeams: {
    title: 'The cuts: two pairs',
    min: 3,
    max: 4,
    view: (ctx) => ({ ...result(crewsOf(ctx, 2, true), food('fish')), endsAt: soon(ctx) }),
  },
  missed: {
    title: 'The cuts: one missed the food',
    min: 2,
    max: 4,
    view: (ctx) => ({
      ...result(crewsOf(ctx, 3), food('donut'), [CUTS[0], MISSED, CUTS[1]]),
      endsAt: soon(ctx),
    }),
  },
  record: {
    title: 'Alone: the last cut, a new record',
    max: 1,
    view: (ctx) => ({
      ...result(crewsOf(ctx, 1), food('pizza'), CUTS, 380),
      last: true,
      endsAt: soon(ctx),
    }),
  },
};

const both = (ends: Ends, ctx: PreviewCtx, locked = false): MyKnife => ({
  crew: 0,
  ends,
  held: [ctx.players[0].id, ctx.players[0].id],
  mine: [0, 1],
  locked: [locked, locked],
});
const half = (ctx: PreviewCtx, locked: MyKnife['locked'] = [false, false]): MyKnife => ({
  crew: 0,
  ends: line(24, 20, 66, 84),
  held: [ctx.players[0].id, ctx.players[1].id],
  mine: [0],
  locked,
});

export const phone: PhoneFixtures<HalbeTypes> = {
  intro: { title: 'Intro: everybody alone', view: () => intro(false, true) },
  introPairs: { title: 'Intro: pairs', view: () => intro(true, false) },
  start: {
    title: 'Aiming: a new food',
    max: 4,
    view: (ctx) => ({ ...aim(ctx, crewsOf(ctx, 4), food('ginger'), 0), my: both(START, ctx) }),
  },
  aim: {
    title: 'Aiming: both points',
    max: 4,
    view: (ctx) => ({ ...aim(ctx, crewsOf(ctx, 4), food('steak'), 0), my: both(CUTS[1], ctx) }),
  },
  pair: {
    title: 'Aiming: one point each',
    min: 3,
    max: 4,
    view: (ctx) => ({ ...aim(ctx, crewsOf(ctx, 2, true), food('melon'), 0), my: half(ctx) }),
  },
  locked: {
    title: 'Locked in, the partner still aims',
    min: 3,
    max: 4,
    view: (ctx) => ({
      ...aim(ctx, crewsOf(ctx, 2, true), food('avocado')),
      my: half(ctx, [true, false]),
    }),
  },
  waiting: {
    title: 'Locked in, the others still aim',
    min: 2,
    max: 4,
    view: (ctx) => ({
      ...aim(ctx, crewsOf(ctx, 4), food('croissant')),
      my: both(CUTS[3], ctx, true),
    }),
  },
  result: {
    title: 'My cut and the ranking',
    max: 4,
    view: (ctx) => result(crewsOf(ctx, 4), food('banana')),
  },
  resultTeams: {
    title: 'Our cut and the ranking',
    min: 3,
    max: 4,
    view: (ctx) => result(crewsOf(ctx, 2, true), food('toast')),
  },
  missed: {
    title: 'Missed the food',
    min: 2,
    max: 4,
    view: (ctx) => result(crewsOf(ctx, 2), food('sausage'), [MISSED, CUTS[0]]),
  },
  record: {
    title: 'Alone, with a record',
    max: 1,
    view: (ctx) => result(crewsOf(ctx, 1), food('egg'), CUTS, 612),
  },
  audience: {
    title: 'Audience: aiming',
    max: 4,
    audience: true,
    view: (ctx) => ({ ...aim(ctx, crewsOf(ctx, 4), food('carrot')), my: null }),
  },
};
