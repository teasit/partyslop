/** Sample TV and phone screens for /preview.html?game=rope (see client/js/preview/fixture.ts). */
import type { Fixtures, PhoneFixtures, PreviewCtx } from '/js/preview/fixture.js';
import {
  makeCourse,
  newWalker,
  packWalker,
  type Control,
  type RopeHostView,
  type RopePlayerView,
  type RopeTypes,
  type RoundResult,
  type Trouble,
  type Walker,
} from '/shared/games/rope.js';

type Play = Extract<RopeHostView, { screen: 'play' }>;
type Pad = Extract<RopePlayerView, { screen: 'play' }>;

const LENGTH = 18;
const GOAL = makeCourse(LENGTH).goal;

/** Walkers all over the course; the third one is falling, the leader (`home`) is there. */
function walkers(n: number, home = false): Walker[] {
  return Array.from({ length: n }, (_, i) => ({
    ...newWalker(),
    d: i === 0 && home ? GOAL + 2 : [36, 28, 9, 47, 6, 17, 52, 30][i % 8],
    a: [0.3, -0.7, 1, 0.1, 0.5, -0.2, -0.4, 0.75][i % 8],
    pole: [-0.4, 0.9, 0.2, 0, -0.6, 0.3, 0.4, -1][i % 8],
    fell: i === 2 ? 0.7 : 0,
  }));
}

const play = (ctx: PreviewCtx, more: Partial<Play> = {}): Play => ({
  screen: 'play',
  key: 'r2',
  round: 2,
  rounds: 3,
  goAt: ctx.now - 40_000,
  endsAt: ctx.now + 95_000,
  length: LENGTH,
  order: ctx.players.map((p) => p.id),
  rows: walkers(ctx.players.length).map(packWalker),
  finished: [],
  trouble: null,
  seed: 3,
  ...more,
});

// (long ones: still there when the picture is taken)
const gust: Trouble = { kind: 'gust', at: 40, dur: 60, power: 0.9 };
const shake: Trouble = { kind: 'shake', at: 40, dur: 60, power: 1 };

const results = (ctx: PreviewCtx): RoundResult[] =>
  ctx.players.map((p, i) => {
    const there = i < Math.max(1, ctx.players.length - 1);
    return {
      pid: p.id,
      place: i + 1,
      time: there ? 48 + i * 6.3 : null,
      falls: [0, 1, 4, 0, 2, 3, 7, 11][i % 8],
      ropes: there ? 3 : 1,
      pts: there ? [13, 7, 5, 7, 3, 2, 2, 2][i % 8] : 1,
    };
  });

export const fixtures: Fixtures<RopeTypes> = {
  intro: {
    title: 'Intro',
    view: (ctx) => ({
      screen: 'intro',
      key: 'intro',
      endsAt: ctx.now + 12_000,
      rounds: 3,
      control: 'free',
    }),
  },
  countdown: {
    title: 'Countdown on the first roof',
    view: (ctx) =>
      play(ctx, {
        goAt: ctx.now + 2500,
        endsAt: ctx.now + 150_000,
        rows: ctx.players.map(() => packWalker(newWalker())),
      }),
  },
  gust: {
    title: 'A gust from the left',
    view: (ctx) => play(ctx),
    events: (ctx) => [
      { e: 'tick', t: 40.5, p: walkers(ctx.players.length).map(packWalker) },
      { e: 'trouble', x: gust },
    ],
  },
  shake: {
    title: 'The ropes swing, the first one is there',
    view: (ctx) =>
      play(ctx, {
        rows: walkers(ctx.players.length, true).map(packWalker),
        finished: [[ctx.players[0].id, 39.4]],
        endsAt: ctx.now + 9000,
      }),
    events: (ctx) => [
      { e: 'tick', t: 40.4, p: walkers(ctx.players.length, true).map(packWalker) },
      { e: 'trouble', x: shake },
    ],
  },
  break: {
    title: 'Between two rounds',
    view: (ctx) => ({
      screen: 'break',
      key: 'b2',
      round: 2,
      rounds: 3,
      endsAt: ctx.now + 9000,
      results: results(ctx),
      standings: ctx.players.map((p, i) => ({ pid: p.id, score: 23 - i * 2, rank: i + 1 })),
      last: false,
    }),
  },
};

const pad = (ctx: PreviewCtx, control: Control, more: Partial<Pad> = {}): Pad => ({
  screen: 'play',
  key: 'r2',
  round: 2,
  rounds: 3,
  goAt: ctx.now - 40_000,
  endsAt: ctx.now + 95_000,
  length: LENGTH,
  me: ctx.players[0].id,
  control,
  done: null,
  ...more,
});

export const phone: PhoneFixtures<RopeTypes> = {
  intro: {
    title: 'Intro',
    view: () => ({ screen: 'intro', key: 'intro', control: 'free' }),
  },
  touch: {
    title: 'The pad with the stick, a gust is coming',
    view: (ctx) => pad(ctx, 'touch'),
    events: () => [
      { e: 'tick', a: -0.45, w: 0, togo: 31, place: 2, fell: 0, roof: false },
      { e: 'trouble', x: gust, in: 1300 },
    ],
  },
  tilt: {
    title: 'The phone is the pole (no sensors: the stick after a moment), about to fall',
    view: (ctx) => pad(ctx, 'tilt'),
    events: () => [{ e: 'tick', a: 0.8, w: 0, togo: 12, place: 1, fell: 0, roof: false }],
  },
  fell: {
    title: 'Fallen off',
    view: (ctx) => pad(ctx, 'touch'),
    events: () => [{ e: 'tick', a: 1, w: 0, togo: 40, place: 4, fell: 0.7, roof: false }],
  },
  home: {
    title: 'On the far roof',
    view: (ctx) => pad(ctx, 'touch', { done: { place: 1, time: 47.2 } }),
    events: () => [{ e: 'tick', a: 0, w: 0, togo: 0, place: 1, fell: 0, roof: true }],
  },
  break: {
    title: 'Between two rounds',
    view: (ctx) => ({
      screen: 'break',
      key: 'b2',
      result: { ...results(ctx)[0] },
      total: 23,
      rank: 1,
      last: false,
    }),
  },
};
