/** Sample TV and phone screens for /preview.html?game=scooter (see client/js/preview/fixture.ts). */
import type { Fixtures, PhoneFixtures, PreviewCtx } from '/js/preview/fixture.js';
import { KICK_PTS, PLACE_PTS, type ScooterTypes } from '/shared/games/scooter.js';
import { sampleRound, type MOODS_OF_PLAY } from './sample.js';

const ids = (ctx: PreviewCtx) => ctx.players.map((p) => p.id);
const round = (ctx: PreviewCtx, at?: keyof typeof MOODS_OF_PLAY, dead: string[] = []) => ({
  screen: 'play' as const,
  key: 'r2',
  ...sampleRound(ids(ctx), ctx.now, at, dead),
});
const mine = (ctx: PreviewCtx, at?: keyof typeof MOODS_OF_PLAY, dead: string[] = []) => ({
  ...round(ctx, at, dead),
  me: ctx.players[0].id,
  color: ctx.players[0].color || '#ff4f9a',
});
const fell = (pid: string, by: string | null, left: number) => ({
  e: 'out' as const,
  pid,
  by,
  x: 10.8,
  y: 2,
  vx: 6,
  vy: 1,
  left,
});
const top = (ctx: PreviewCtx) =>
  ctx.players.map((p, i) => ({ pid: p.id, rank: i + 1, score: Math.max(0, 19 - i * 3) }));

export const fixtures: Fixtures<ScooterTypes> = {
  intro: {
    title: 'Intro',
    view: (ctx) => ({
      screen: 'intro',
      key: 'intro',
      endsAt: ctx.now + 12_000,
      rounds: 5,
      shrink: true,
    }),
  },
  count: {
    title: 'Countdown',
    players: 8,
    min: 2,
    view: (ctx) => round(ctx, 'count'),
  },
  play: {
    title: 'In the middle of a round',
    players: 8,
    min: 2,
    view: (ctx) => round(ctx, 'middle', ids(ctx).slice(6)),
    events: (ctx) => {
      const [a, b, c] = ids(ctx);
      return [
        { e: 'boost', pid: a, n: 3 },
        ...(c ? [fell(c, null, 5), { e: 'hit' as const, a, b, x: 2, y: 1, v: 11 }] : []),
      ];
    },
  },
  few: { title: 'The small platform', players: 3, min: 2, max: 4, view: (ctx) => round(ctx) },
  ring: {
    title: 'The next ring is about to fall',
    players: 6,
    min: 2,
    view: (ctx) => round(ctx, 'ring'),
  },
  won: {
    title: 'The round is won',
    players: 5,
    min: 2,
    view: (ctx) => round(ctx, 'late', ids(ctx).slice(1)),
    events: (ctx) => [{ e: 'won', pids: ids(ctx).slice(0, 1) }],
  },
  break: {
    title: 'Between the rounds',
    players: 8,
    min: 2,
    view: (ctx) => ({
      screen: 'break',
      key: 'b2',
      round: 2,
      endsAt: ctx.now + 7000,
      results: ctx.players.map((p, i) => {
        const kicks = [2, 0, 3, 0, 1, 0, 0, 0][i];
        return {
          pid: p.id,
          place: i + 1,
          kicks,
          pts: (PLACE_PTS[i] ?? 0) + kicks * KICK_PTS,
        };
      }),
      totals: Object.fromEntries(top(ctx).map((s) => [s.pid, s.score])),
      next: 'round',
    }),
  },
};

export const phone: PhoneFixtures<ScooterTypes> = {
  intro: { title: 'Intro', view: () => ({ screen: 'intro', key: 'intro', shrink: true }) },
  count: { title: 'Countdown', players: 8, min: 2, view: (ctx) => mine(ctx, 'count') },
  play: {
    title: 'Driving',
    players: 8,
    min: 2,
    me: 1,
    view: (ctx) => ({ ...mine(ctx), me: ids(ctx)[1] }),
  },
  ring: { title: 'The edge falls', players: 6, min: 2, view: (ctx) => mine(ctx, 'ring') },
  out: {
    title: 'Pushed off, watching',
    players: 6,
    min: 2,
    view: (ctx) => mine(ctx, 'middle', ids(ctx).slice(0, 1)),
  },
  break: {
    title: 'Between the rounds',
    min: 2,
    view: (ctx) => ({
      screen: 'break',
      key: 'b2',
      place: 2,
      kicks: 2,
      pts: 5,
      total: 14,
      rank: 2,
      top: top(ctx),
      next: 'round',
    }),
  },
};
