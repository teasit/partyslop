/** Sample TV screens for /preview.html?game=kart (see client/js/preview/fixture.ts). */
import type { Fixtures, PreviewCtx } from '/js/preview/fixture.js';
import {
  PLACE_PTS,
  type KartEvent,
  type KartHostView,
  type KartTypes,
} from '/shared/games/kart.js';
import { Kart, placeKart } from '/shared/games/kart/physics.js';
import { packKart } from '/shared/games/kart/remote.js';
import { DS, F_LOOP } from '/shared/games/kart/track.js';
import { getTrack } from '/shared/games/kart/tracks.js';

type Race = Extract<KartHostView, { screen: 'race' }>;

function raceView(ctx: PreviewCtx, track: string, goIn: number): Race {
  return {
    screen: 'race',
    key: 'race1',
    race: 1,
    races: 2,
    track,
    laps: 3,
    goAt: ctx.now + goIn,
    order: ctx.players.map((p) => p.id),
    steer: 'tilt',
    items: true,
    boxes: {},
    hazards: [],
    scores: {},
  };
}

/** Where the track's loop starts (m). */
function loopStart(track: string): number {
  return getTrack(track).flags.findIndex((f) => (f & F_LOOP) !== 0) * DS;
}

/** A tick with every kart on the grid (spread = 0) or spread along the stretch from `from` (m). */
function tick(ctx: PreviewCtx, track: string, goIn: number, spread: number, from = 30): KartEvent {
  const t = getTrack(track);
  const n = ctx.players.length;
  return {
    e: 'tick',
    t: -goIn,
    k: ctx.players.map((_, i) => {
      const k = new Kart();
      const g = t.grid(i);
      placeKart(
        k,
        spread ? t.wrap(from + (n - i) * spread) : g.s,
        spread ? ((i % 3) - 1) * 2.5 : g.d,
      );
      k.vx = spread ? 22 : 0;
      if (spread && i === 1) {
        k.drift = 1;
        k.driftLvl = 2;
      }
      if (spread && i === 0) k.boostT = 1;
      if (spread && i === 2) k.starT = 1;
      return packKart(k, -goIn);
    }),
    st: ctx.players.map((_, i) => [spread ? 1 : 0, i + 1, 0]),
  };
}

export const fixtures: Fixtures<KartTypes> = {
  intro: {
    title: 'Intro',
    view: (ctx) => ({
      screen: 'intro',
      key: 'intro',
      endsAt: ctx.now + 12_000,
      races: 2,
      laps: 3,
      steer: 'tilt',
    }),
  },
  grid: {
    title: 'On the grid (Looping-Allee)',
    players: 6,
    view: (ctx) => raceView(ctx, 'looping', 3500),
    events: (ctx) => [tick(ctx, 'looping', 3500, 0)],
  },
  race: {
    title: 'Racing (Sonnenring)',
    players: 8,
    view: (ctx) => raceView(ctx, 'sonnenring', -40_000),
    events: (ctx) => [tick(ctx, 'sonnenring', -40_000, 6)],
  },
  night: {
    title: 'Racing at night (Neon-Acht)',
    players: 8,
    view: (ctx) => raceView(ctx, 'neon', -40_000),
    events: (ctx) => [tick(ctx, 'neon', -40_000, 6, 210)],
  },
  loop: {
    title: 'In the loop (Looping-Allee)',
    players: 8,
    view: (ctx) => raceView(ctx, 'looping', -40_000),
    events: (ctx) => [tick(ctx, 'looping', -40_000, 6, loopStart('looping'))],
  },
  results: {
    title: 'After a race',
    players: 8,
    view: (ctx) => ({
      screen: 'results',
      key: 'res1',
      race: 1,
      races: 2,
      track: 'sonnenring',
      results: ctx.players.map((p, i) => ({
        pid: p.id,
        place: i + 1,
        time: i < ctx.players.length - 1 ? 92_340 + i * 2870 : null,
        best: 29_870 + i * 410,
        pts: PLACE_PTS[i] ?? 0,
      })),
      totals: Object.fromEntries(ctx.players.map((p, i) => [p.id, PLACE_PTS[i] ?? 0])),
      endsAt: ctx.now + 12_000,
      next: 'race',
    }),
  },
};
