/** Sample screens for /preview.html?game=ships (see client/js/preview/fixture.ts). */
import type { Fixtures, PhoneFixtures, PreviewCtx } from '/js/preview/fixture.js';
import {
  SEAS,
  cellsOf,
  schedule,
  seaFor,
  type Battle,
  type Shot,
  type ShipsTypes,
} from '/shared/games/ships.js';
import { sampleBattle } from './sample.js';

const ids = (ctx: PreviewCtx) => ctx.players.map((p) => p.id);
const sample = (ctx: PreviewCtx, out = -1) =>
  sampleBattle(ids(ctx), seaFor(ctx.players.length), { out, shots: 12 });

function battle(ctx: PreviewCtx, more: Partial<Battle> = {}, out = -1): Battle {
  const s = sample(ctx, out);
  const salvo = ctx.players.length > 2;
  return {
    phase: 'aim',
    round: 6,
    size: s.size,
    seas: s.seas,
    points: Object.fromEntries(ids(ctx).map((id, i) => [id, 90 - i * 10])),
    turn: salvo ? null : ids(ctx)[0],
    endsAt: ctx.now + 20_000,
    fired: salvo ? ids(ctx).slice(1, 2) : [],
    volley: null,
    winner: null,
    found: [],
    ...more,
  };
}

/** The biggest ship of the second player goes down: `ms` after the camera got there. */
function sinking(ctx: PreviewCtx, ms: number): Partial<Battle> {
  const s = sample(ctx);
  const [by, sea] = ids(ctx);
  const ship = s.fleets[sea][0];
  const cell = cellsOf(ship, s.size)[0];
  const shots: Shot[] = [{ by, sea, cell, hit: true, sunk: ship }];
  return {
    phase: 'fire',
    volley: { at: ctx.now - schedule(shots).sinks[0].at - ms, shots },
  };
}

function flying(ctx: PreviewCtx): Partial<Battle> {
  const all = ids(ctx);
  const shots = all.map((by, i): Shot => ({
    by,
    sea: all[(i + 1) % all.length],
    cell: 8 + i * 5,
    hit: i % 2 === 0,
  }));
  return { phase: 'fire', volley: { at: ctx.now - 700, shots } };
}

export const fixtures: Fixtures<ShipsTypes> = {
  intro: {
    title: 'Intro with the fleet',
    players: 4,
    min: 2,
    view: (ctx) => ({
      screen: 'intro',
      key: 'intro',
      endsAt: ctx.now + 14_000,
      salvo: ctx.players.length > 2,
      shots: 2,
      fleet: [...SEAS[seaFor(ctx.players.length)].fleet],
      ghosts: ctx.players.length > 2,
    }),
  },
  place: {
    title: 'Everybody hides the fleet',
    players: 4,
    min: 2,
    view: (ctx) => ({
      screen: 'place',
      key: 'place',
      endsAt: ctx.now + 40_000,
      size: SEAS[seaFor(ctx.players.length)].size,
      fleet: [...SEAS[seaFor(ctx.players.length)].fleet],
      order: ids(ctx),
      ready: ids(ctx).slice(0, 1),
    }),
  },
  aim: {
    title: 'Aiming (two players: by turns)',
    players: 4,
    min: 2,
    view: (ctx) => ({ screen: 'battle', key: 'battle', ...battle(ctx) }),
  },
  fire: {
    title: 'A salvo in the air',
    players: 4,
    min: 2,
    view: (ctx) => ({ screen: 'battle', key: 'battle', ...battle(ctx, flying(ctx)) }),
  },
  sinking: {
    title: 'A ship comes up and goes down',
    players: 2,
    min: 2,
    view: (ctx) => ({ screen: 'battle', key: 'battle', ...battle(ctx, sinking(ctx, 300)) }),
  },
  end: {
    title: 'The last fleet afloat',
    players: 2,
    min: 2,
    view: (ctx) => {
      const s = sample(ctx, 1);
      const [winner] = ids(ctx);
      return {
        screen: 'battle',
        key: 'battle',
        ...battle(
          ctx,
          {
            phase: 'end',
            turn: null,
            winner,
            found: [{ pid: winner, ships: s.fleets[winner].slice(0, -1) }],
          },
          1,
        ),
      };
    },
  },
};

type Mine = Extract<ShipsTypes['player'], { screen: 'battle' }>;
const mine = (ctx: PreviewCtx, more: Partial<Battle> = {}, shots = 2): Mine => ({
  screen: 'battle',
  key: 'battle',
  ...battle(ctx, more),
  me: ids(ctx)[0],
  ships: sample(ctx).fleets[ids(ctx)[0]],
  shots,
});

export const phone: PhoneFixtures<ShipsTypes> = {
  intro: {
    title: 'Intro',
    view: () => ({ screen: 'intro', key: 'intro', salvo: true, shots: 2 }),
  },
  place: {
    title: 'Hiding the fleet',
    players: 2,
    view: (ctx) => ({
      screen: 'place',
      key: 'place',
      endsAt: ctx.now + 40_000,
      size: SEAS.large.size,
      ships: sampleBattle(ids(ctx), 'large').fleets[ids(ctx)[0]],
      ready: false,
      done: 1,
      players: ctx.players.length,
    }),
  },
  aim: { title: 'Aiming, four players', view: (ctx) => mine(ctx) },
  turn: { title: 'My turn, two players', players: 2, view: (ctx) => mine(ctx, {}, 1) },
  wait: {
    title: 'Fired, the others still aim',
    players: 8,
    view: (ctx) => mine(ctx, { fired: ids(ctx).slice(0, 2) }, 0),
  },
  sinking: {
    title: 'A ship goes down',
    players: 2,
    view: (ctx) => mine(ctx, sinking(ctx, 300), 0),
  },
};
