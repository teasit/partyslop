/** Sample TV and phone screens for /preview.html?game=buddel (see client/js/preview/fixture.js). */
import type { Fixtures, PhoneFixtures, PreviewCtx } from '/js/preview/fixture.js';
import type { BuddelTypes, Field, TeamScore, Turn, Under } from '/shared/games/buddel.js';

const WORDS =
  'Pfanne,Gewitter,Eichhörnchen,Anker,Kreisverkehr,Zwerg,Honig,Reißverschluss,Tresor,Möwe,Ampel,Zirkus,Kaktus,Trompete,Schlittschuh,Igel,Vulkan,Krawatte,Rakete,Badewanne,Taschenrechner,Efeu,Pirat,Dachboden'.split(
    ',',
  );
const MAP: Under[] = [
  ...[1, 'stone', 2, 1, 'stone', 2, 1, 2, 'stone', 1, 'badger', 1],
  ...['stone', 2, 1, 'stone', 2, 2, 1, 'stone', 'stone', 2, 1, 'stone'],
] as Under[];

const teams = (ctx: PreviewCtx): TeamScore[] =>
  [1, 2].map((id) => ({
    id,
    name: ['Team Rot', 'Team Blau'][id - 1],
    color: ['#ff4057', '#4a8cff'][id - 1],
    members: ctx.players.filter((_, k) => k % 2 === id - 1).map((p) => p.id),
    score: [5, 9][id - 1],
  }));

const TURNS: Turn[] = [
  { team: 1, clue: { word: 'Hafen', n: 2 }, dug: [3, 9, 1].map((i) => dug(i)) },
  { team: 2, clue: { word: 'Kleidung', n: 2 }, dug: [17, 7].map((i) => dug(i)) },
  { team: 1, clue: null, dug: [] },
  { team: 2, clue: { word: 'Musikinstrument', n: 1 }, dug: [dug(13), dug(0)] },
];
function dug(i: number) {
  return { word: WORDS[i], under: MAP[i] };
}

const field = (ctx: PreviewCtx, over: Partial<Field> = {}): Field => {
  const turns = over.turns ?? TURNS;
  const open = new Set(turns.flatMap((x) => x.dug.map((d) => d.word)));
  const left = (id: number) => MAP.filter((u, i) => u === id && !open.has(WORDS[i])).length;
  return {
    key: 'r1',
    round: 1,
    rounds: 2,
    phase: 'clue',
    team: 1,
    navigators: { 1: ctx.players[0].id, 2: ctx.players[1].id },
    teams: teams(ctx),
    left: { 1: left(1), 2: left(2) },
    hills: WORDS.map((word, i) => ({
      word,
      under: open.has(word) || over.phase === 'over' ? MAP[i] : null,
    })),
    marks: {},
    digs: 0,
    endsAt: ctx.now + 62_000,
    result: null,
    ...over,
    turns,
  };
};

const clue = (ctx: PreviewCtx) =>
  field(ctx, { turns: [...TURNS, { team: 1, clue: null, dug: [] }] });
const dig = (ctx: PreviewCtx, mark = true) =>
  field(ctx, {
    phase: 'dig',
    digs: 3,
    turns: [...TURNS, { team: 1, clue: { word: 'Weltraum', n: 3 }, dug: [dug(18)] }],
    marks: mark
      ? Object.fromEntries(
          ctx.players.filter((_, k) => k > 0 && k % 2 === 0).map((p, k) => [p.id, k % 3 ? 22 : 14]),
        )
      : {},
  });
const start = (ctx: PreviewCtx) => field(ctx, { turns: [{ team: 1, clue: null, dug: [] }] });
const badger = (ctx: PreviewCtx) =>
  field(ctx, {
    phase: 'over',
    turns: [...TURNS, { team: 1, clue: { word: 'Verkehr', n: 1 }, dug: [dug(10)] }],
    endsAt: ctx.now + 12_000,
    result: { reason: 'badger', team: 1, points: { 1: -1, 2: 3 } },
  });
const clear = (ctx: PreviewCtx) => ({
  ...badger(ctx),
  result: { reason: 'clear' as const, team: 2, points: { 1: 4, 2: 10 } },
});
const intro = (ctx: PreviewCtx) => ({
  screen: 'intro' as const,
  key: 'intro',
  rounds: 2,
  teams: teams(ctx).map((x) => ({ ...x, score: 0 })),
});

export const fixtures: Fixtures<BuddelTypes> = {
  intro: {
    title: 'Intro',
    min: 4,
    max: 16,
    view: (ctx) => ({ ...intro(ctx), endsAt: ctx.now + 12_000 }),
  },
  start: {
    title: 'A fresh field',
    min: 4,
    max: 16,
    view: (ctx) => ({ screen: 'field', ...start(ctx) }),
  },
  clue: {
    title: 'Waiting for the clue',
    min: 4,
    max: 16,
    view: (ctx) => ({ screen: 'field', ...clue(ctx) }),
  },
  dig: {
    title: 'Digging, diggers point at hills',
    players: 8,
    min: 4,
    max: 16,
    view: (ctx) => ({ screen: 'field', ...dig(ctx) }),
  },
  badger: {
    title: 'Round over: the badger',
    min: 4,
    max: 16,
    view: (ctx) => ({ screen: 'field', ...badger(ctx) }),
  },
  clear: {
    title: 'Round over: all treasures',
    min: 4,
    max: 16,
    view: (ctx) => ({ screen: 'field', ...clear(ctx) }),
  },
};

const phoneView = (f: Field, myTeam: number, map = false) => ({
  screen: 'field' as const,
  ...f,
  myTeam,
  map: map ? MAP : null,
});

export const phone: PhoneFixtures<BuddelTypes> = {
  intro: { title: 'Intro with the crew', min: 4, view: (ctx) => ({ ...intro(ctx), myTeam: 1 }) },
  navigate: {
    title: 'Navigator: find a clue',
    min: 4,
    view: (ctx) => phoneView(start(ctx), 1, true),
  },
  navigateError: {
    title: 'Navigator: the clue was turned down',
    min: 4,
    view: (ctx) => phoneView(clue(ctx), 1, true),
    events: () => [{ e: 'error', error: 'onField' }],
  },
  navigateWatch: {
    title: 'Navigator: the crew digs',
    min: 4,
    view: (ctx) => phoneView(dig(ctx), 1, true),
  },
  waitClue: {
    title: 'Digger: waiting for the clue',
    min: 4,
    me: 2,
    view: (ctx) => phoneView(clue(ctx), 1),
  },
  dig: {
    title: 'Digger: nothing chosen yet',
    min: 4,
    me: 2,
    view: (ctx) => phoneView(dig(ctx, false), 1),
  },
  digMarked: {
    title: 'Digger: points at a hill',
    players: 8,
    min: 4,
    me: 2,
    view: (ctx) => phoneView(dig(ctx), 1),
  },
  other: { title: 'The other crew digs', min: 4, me: 3, view: (ctx) => phoneView(dig(ctx), 2) },
  over: {
    title: 'Round over: the badger',
    min: 4,
    me: 2,
    view: (ctx) => phoneView(badger(ctx), 1),
  },
};
