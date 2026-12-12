/** Sample TV screens for /preview.html?game=snake (see client/js/preview/fixture.ts). */
import type { Fixtures, PreviewCtx } from '/js/preview/fixture.js';
import {
  arenaRadius,
  foodTarget,
  lengthOf,
  rng,
  F_ALIVE,
  F_BOOST,
  FOOD_COLORS,
  FOOD_SNAKE0,
  type FoodRow,
  type SnakeHostEvent,
  type SnakeHostView,
  type SnakeRow,
  type SnakeTypes,
} from '/shared/games/snake.js';

type Play = Extract<SnakeHostView, { screen: 'play' }>;

const MASSES = [420, 260, 180, 130, 90, 70, 55, 40, 30, 24, 18, 14, 12, 10, 10, 10];

function food(n: number, r: number, players: number): FoodRow[] {
  const rnd = rng(7);
  const out: FoodRow[] = [];
  for (let i = 0; i < foodTarget('normal', n); i++) {
    const a = rnd() * Math.PI * 2;
    const d = Math.sqrt(rnd()) * (r - 14);
    out.push([
      i + 1,
      Math.round(Math.cos(a) * d),
      Math.round(Math.sin(a) * d),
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
    ],
    body: dead ? [] : body,
  };
}

function playView(ctx: PreviewCtx): Play {
  const n = ctx.players.length;
  const r = arenaRadius(n);
  return {
    screen: 'play',
    key: 'r2',
    round: 2,
    rounds: 3,
    goAt: ctx.now - 5000,
    endsAt: ctx.now + 95_000,
    r,
    order: ctx.players.map((p) => p.id),
    food: food(n, r, n),
    kills: Object.fromEntries(ctx.players.map((p, i) => [p.id, i % 3])),
    scores: Object.fromEntries(ctx.players.map((p, i) => [p.id, (i * 7) % 13])),
  };
}

function tick(ctx: PreviewCtx, deadEvery = 0): SnakeHostEvent {
  const n = ctx.players.length;
  const r = arenaRadius(n);
  const snakes = ctx.players.map((_, i) =>
    snake(i, n, r, deadEvery > 0 && i % deadEvery === deadEvery - 1),
  );
  return {
    e: 'tick',
    p: snakes.map((s) => s.row),
    fa: [],
    fr: [],
    full: { food: food(n, r, n), bodies: snakes.map((s) => s.body) },
  };
}

export const fixtures: Fixtures<SnakeTypes> = {
  intro: {
    title: 'Intro',
    view: (ctx) => ({ screen: 'intro', key: 'intro', endsAt: ctx.now + 12_000, rounds: 3 }),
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
    ],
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
// demo: a snake-only change (throwaway, see #72)
