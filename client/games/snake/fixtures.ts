/** Sample TV and phone screens for /preview.html?game=snake (see client/js/preview/fixture.ts). */
import type { Fixtures, PhoneFixtures, PreviewCtx } from '/js/preview/fixture.js';
import {
  foodTarget,
  lengthOf,
  makeArena,
  randomIn,
  rng,
  F_ALIVE,
  F_BOOST,
  FOOD_COLORS,
  FOOD_SNAKE0,
  type Arena,
  type FoodRow,
  type SnakeHostView,
  type SnakeRow,
  type SnakeTick,
  type SnakeTypes,
} from '/shared/games/snake.js';

type Play = Extract<SnakeHostView, { screen: 'play' }>;

const MASSES = [420, 260, 180, 130, 90, 70, 55, 40, 30, 24, 18, 14, 12, 10, 10, 10];

function food(n: number, arena: Arena, players: number): FoodRow[] {
  const rnd = rng(7);
  const r = Math.min(arena.w, arena.h);
  const out: FoodRow[] = [];
  for (let i = 0; i < foodTarget('normal', n); i++) {
    const [x, y] = randomIn(arena, rnd, 1 - 14 / r);
    out.push([
      i + 1,
      Math.round(x),
      Math.round(y),
      rnd() < 0.8 ? 1 : 2,
      Math.floor(rnd() * FOOD_COLORS.length),
    ]);
  }
  // the remains of a crashed snake
  for (let k = 0; k < 30; k++)
    out.push([
      5000 + k,
      Math.round(-r * 0.3 + k * 9),
      Math.round(r * 0.45 + Math.sin(k / 3) * 20),
      4,
      FOOD_SNAKE0 + (players > 1 ? 1 : 0),
    ]);
  return out;
}

/** A wavy body for snake i: [x, y, …] head first, and its tick row. */
function snake(i: number, n: number, r: number, dead = false): { row: SnakeRow; body: number[] } {
  const mass = MASSES[i % MASSES.length];
  const a0 = (i / n) * Math.PI * 2 + 0.4;
  const d0 = r * (0.25 + (0.5 * ((i * 37) % 10)) / 10);
  const hx = Math.cos(a0) * d0,
    hy = Math.sin(a0) * d0;
  const heading = a0 + Math.PI / 2 + (i % 2 ? 0.6 : -0.6);
  const body: number[] = [];
  const len = lengthOf(mass);
  for (let s = 0; s <= len; s += 12) {
    const back = heading + Math.PI + Math.sin(s / 70 + i) * 0.5;
    const x = hx + Math.cos(back) * s * 0.9 + Math.sin(s / 40) * 10;
    const y = hy + Math.sin(back) * s * 0.9;
    body.push(Math.round(x), Math.round(y));
  }
  const flags = dead ? 0 : F_ALIVE | (i === 2 ? F_BOOST : 0);
  return {
    row: [
      Math.round(hx * 10),
      Math.round(hy * 10),
      Math.round(heading * 100),
      dead ? 0 : mass,
      flags,
      Math.round(heading * 100),
    ],
    body: dead ? [] : body,
  };
}

function playView(ctx: PreviewCtx, arena = makeArena('round', ctx.players.length)): Play {
  const n = ctx.players.length;
  return {
    screen: 'play',
    key: 'r2',
    round: 2,
    rounds: 3,
    goAt: ctx.now - 5000,
    endsAt: ctx.now + 95_000,
    arena,
    order: ctx.players.map((p) => p.id),
    food: food(n, arena, n),
    kills: Object.fromEntries(ctx.players.map((p, i) => [p.id, i % 3])),
    scores: Object.fromEntries(ctx.players.map((p, i) => [p.id, (i * 7) % 13])),
  };
}

function tick(
  ctx: PreviewCtx,
  deadEvery = 0,
  arena = makeArena('round', ctx.players.length),
): { e: 'tick' } & SnakeTick {
  const n = ctx.players.length;
  const snakes = ctx.players.map((_, i) =>
    snake(i, n, Math.min(arena.w, arena.h), deadEvery > 0 && i % deadEvery === deadEvery - 1),
  );
  return {
    e: 'tick',
    p: snakes.map((s) => s.row),
    fa: [],
    fr: [],
    full: { food: food(n, arena, n), bodies: snakes.map((s) => s.body) },
  };
}

export const fixtures: Fixtures<SnakeTypes> = {
  intro: {
    title: 'Intro',
    view: (ctx) => ({
      screen: 'intro',
      key: 'intro',
      endsAt: ctx.now + 12_000,
      rounds: 3,
      passthrough: true,
      walls: 'death',
      boost: 3,
    }),
  },
  introSelf: {
    title: 'Intro (own body is deadly, open edge, unlimited boost)',
    view: (ctx) => ({
      screen: 'intro',
      key: 'intro',
      endsAt: ctx.now + 12_000,
      rounds: 3,
      passthrough: false,
      walls: 'wrap',
      boost: 0,
    }),
  },
  countdown: {
    title: 'Countdown before a round',
    players: 4,
    max: 16,
    view: (ctx) => ({ ...playView(ctx), goAt: ctx.now + 2500, endsAt: ctx.now + 152_500 }),
    events: (ctx) => [tick(ctx)],
  },
  play: {
    title: 'A round in full swing',
    players: 8,
    max: 16,
    view: playView,
    events: (ctx) => [
      tick(ctx, 5),
      ...(ctx.players.length > 1
        ? [
            {
              e: 'out' as const,
              pid: ctx.players[1].id,
              by: ctx.players[0].id,
              how: 'snake' as const,
              mass: 180,
              x: 0,
              y: 0,
            },
          ]
        : []),
      ...(ctx.players.length > 2
        ? [
            {
              e: 'out' as const,
              pid: ctx.players[2].id,
              by: null,
              how: 'self' as const,
              mass: 90,
              x: 120,
              y: -60,
            },
          ]
        : []),
    ],
  },
  rect: {
    title: 'Rectangular pit with an open edge',
    players: 8,
    max: 16,
    view: (ctx) => playView(ctx, makeArena('rect', ctx.players.length, true)),
    events: (ctx) => [tick(ctx, 0, makeArena('rect', ctx.players.length, true))],
  },
  full: {
    title: '16 snakes',
    players: 16,
    max: 16,
    view: playView,
    events: (ctx) => [tick(ctx)],
  },
  break: {
    title: 'Between the rounds',
    players: 8,
    max: 16,
    view: (ctx) => ({
      screen: 'break',
      key: 'b1',
      round: 1,
      rounds: 3,
      endsAt: ctx.now + 9000,
      results: ctx.players.map((p, i) => ({
        pid: p.id,
        place: i + 1,
        mass: Math.max(0, 400 - i * 45),
        peak: 420 - i * 30,
        kills: (i * 5) % 4,
        deaths: i % 3,
        pts: Math.max(0, 10 - i * 2) + ((i * 5) % 4) * 2,
      })),
      totals: Object.fromEntries(ctx.players.map((p, i) => [p.id, Math.max(0, 40 - i * 3)])),
      next: 'round',
    }),
  },
};

/** The pad during a round (I am player 0). */
const pad = (
  ctx: PreviewCtx,
  goIn = -5000,
  arena = makeArena('round', ctx.players.length, true),
) => ({
  screen: 'play' as const,
  key: 'r2',
  me: ctx.players[0].id,
  round: 2,
  rounds: 3,
  goAt: ctx.now + goIn,
  endsAt: ctx.now + 95_000,
  color: ctx.players[0].color,
  arena,
  order: ctx.players.map((p) => p.id),
});

/** The pit under the pad (every `deadEvery`-th snake is out; 1: me too). */
const pit = (ctx: PreviewCtx, deadEvery = 0, arena?: Arena) => ({
  ...tick(ctx, deadEvery, arena),
  e: 'pit' as const,
});

const phoneTick = (alive: boolean, fuel: number | null = 0.6, cool = false) => ({
  e: 'tick' as const,
  me: alive ? ([120, -40, 1.2, 9] as [number, number, number, number]) : null,
  mass: alive ? 260 : 0,
  rank: 2,
  near: [],
  food: [],
  arena: makeArena('round', 4),
  fuel,
  cool,
});

/** I crash: the pit with my snake, then without it. */
const crash = (ctx: PreviewCtx, mass: number) => {
  const before = pit(ctx);
  const [x, y] = before.p[0].map((v) => v / 10);
  return [before, { e: 'crash' as const, pid: ctx.players[0].id, mass, x, y }, pit(ctx, 1)];
};

const top = (ctx: PreviewCtx) =>
  ctx.players.slice(0, 8).map((p, i) => ({ pid: p.id, score: 40 - i * 5, rank: i + 1 }));

export const phone: PhoneFixtures<SnakeTypes> = {
  intro: {
    title: 'Intro',
    view: () => ({ screen: 'intro', key: 'intro', passthrough: true, walls: 'death', boost: 3 }),
  },
  countdown: {
    title: 'Countdown',
    view: (ctx) => pad(ctx, 2500),
    events: (ctx) => [phoneTick(true), pit(ctx)],
  },
  play: {
    title: 'Steering (2nd longest)',
    view: (ctx) => pad(ctx),
    events: (ctx) => [phoneTick(true), pit(ctx)],
  },
  rect: {
    title: 'Rectangular pit with a deadly wall',
    view: (ctx) => pad(ctx, -5000, makeArena('rect', ctx.players.length)),
    events: (ctx) => [phoneTick(true), pit(ctx, 0, makeArena('rect', ctx.players.length))],
  },
  boostEmpty: {
    title: 'Boost used up (recharging)',
    view: (ctx) => pad(ctx),
    events: (ctx) => [phoneTick(true, 0.3, true), pit(ctx)],
  },
  boostInf: {
    title: 'Unlimited boost (no meter)',
    view: (ctx) => pad(ctx),
    events: (ctx) => [phoneTick(true, null), pit(ctx)],
  },
  out: {
    title: 'Crashed into another snake',
    view: (ctx) => pad(ctx),
    events: (ctx) => [
      phoneTick(false),
      ...crash(ctx, 260),
      { e: 'out', by: ctx.players[1].id, how: 'snake', mass: 260, backAt: ctx.now + 3000 },
    ],
  },
  outSelf: {
    title: 'Bit itself (passthrough off)',
    view: (ctx) => pad(ctx),
    events: (ctx) => [
      phoneTick(false),
      ...crash(ctx, 140),
      { e: 'out', by: null, how: 'self', mass: 140, backAt: ctx.now + 3000 },
    ],
  },
  kill: {
    title: 'Got somebody',
    view: (ctx) => pad(ctx),
    events: (ctx) => [phoneTick(true), pit(ctx), { e: 'kill', pid: ctx.players[2].id, mass: 120 }],
  },
  respawn: {
    title: 'Back after a crash',
    view: (ctx) => pad(ctx),
    events: (ctx) => [
      phoneTick(false),
      { e: 'out', by: null, how: 'wall', mass: 260, backAt: ctx.now + 3000 },
      { e: 'spawn' },
      phoneTick(true),
      pit(ctx),
    ],
  },
  break: {
    title: 'Between the rounds',
    view: (ctx) => ({
      screen: 'break',
      key: 'b1',
      place: 2,
      pts: 8,
      total: 21,
      rank: 3,
      top: top(ctx),
      next: 'round',
    }),
  },
  winner: {
    title: 'Won the last round',
    view: (ctx) => ({
      screen: 'break',
      key: 'b3',
      place: 1,
      pts: 12,
      total: 40,
      rank: 1,
      top: top(ctx),
      next: 'end',
    }),
  },
};
