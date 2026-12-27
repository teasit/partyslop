/** Sample TV screens for /preview.html?game=kart (see client/js/preview/fixture.ts). */
import type { Fixtures, PhoneFixtures, PreviewCtx } from '/js/preview/fixture.js';
import {
  ITEMS,
  DEFAULT_CAR,
  PLACE_PTS,
  type KartEvent,
  type KartHostView,
  type KartTypes,
} from '/shared/games/kart.js';
import { JET_S, JET_V } from '/shared/games/kart/jet.js';
import { Kart, placeKart } from '/shared/games/kart/physics.js';
import { packKart } from '/shared/games/kart/remote.js';
import { teamPlacePts, teamRace, type RaceTeam } from '/shared/games/kart/teams.js';
import { DS, F_LOOP } from '/shared/games/kart/track.js';
import { getTrack } from '/shared/games/kart/tracks.js';

type Race = Extract<KartHostView, { screen: 'race' }>;

const TEAMS = [
  { id: 0, name: 'Rot', color: '#ff4057' },
  { id: 1, name: 'Blau', color: '#4a8cff' },
];
/** two teams, the players in turn */
const teamsOf = (ctx: PreviewCtx): RaceTeam[] =>
  TEAMS.map((tm, i) => ({
    ...tm,
    members: ctx.players.filter((_, j) => j % 2 === i).map((p) => p.id),
  }));

function raceView(ctx: PreviewCtx, track: string, goIn: number, teams: RaceTeam[] = []): Race {
  return {
    screen: 'race',
    key: 'race1',
    race: 1,
    races: 2,
    track,
    laps: 3,
    goAt: ctx.now + goIn,
    // (made long before the start: nothing stands still)
    at: -60_000,
    order: ctx.players.map((p) => p.id),
    teams,
    fast: ctx.players.filter((_, i) => i % 3 === 0).map((p) => p.id),
    items: true,
    boxes: {},
    hazards: [],
    strike: null,
    skips: [],
    skipsNeeded: 2,
    scores: {},
    teamScores: Object.fromEntries(teams.map((tm, i) => [tm.id, 13 + i])),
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
      if (spread && i === 2) k.rainbowT = 1;
      return packKart(k, -goIn);
    }),
    st: ctx.players.map((_, i) => [spread ? 1 : 0, i + 1, 0]),
  };
}

/** … and the last kart comes from behind with its afterburner, `left` s before it is over. */
function jetTick(ctx: PreviewCtx, track: string, goIn: number, left: number): KartEvent {
  const e = tick(ctx, track, goIn, 6);
  const last = ctx.players.length - 1;
  const k = new Kart();
  placeKart(k, 5, 0);
  k.vx = left > JET_S - 1 ? 22 : JET_V;
  k.jetT = left;
  if (e.e === 'tick') e.k[last] = packKart(k, -goIn);
  return e;
}

/** Before the race: some are ready. */
const garage = (ctx: PreviewCtx) => ({
  screen: 'garage' as const,
  key: 'garage1',
  race: 1,
  races: 2,
  track: 'sonnenring',
  laps: 3,
  endsAt: ctx.now + 30_000,
  classes: 'free' as const,
  order: ctx.players.map((p) => p.id),
  ready: ctx.players.filter((_, i) => i % 3 === 1).map((p) => p.id),
  teams: [],
});

export const fixtures: Fixtures<KartTypes> = {
  intro: {
    title: 'Intro',
    view: (ctx) => ({
      screen: 'intro',
      key: 'intro',
      endsAt: ctx.now + 12_000,
      races: 2,
      laps: 3,
      kinds: [...ITEMS],
      teams: [],
    }),
  },
  teamintro: {
    title: 'Intro of a team race',
    players: 6,
    view: (ctx) => ({
      screen: 'intro',
      key: 'intro',
      endsAt: ctx.now + 12_000,
      races: 2,
      laps: 3,
      kinds: [...ITEMS],
      teams: teamsOf(ctx),
    }),
  },
  garage: {
    title: 'The garage: who is ready',
    players: 6,
    view: (ctx) => ({
      ...garage(ctx),
      fast: ctx.players.filter((_, i) => i % 2 === 0).map((p) => p.id),
    }),
  },
  grid: {
    title: 'On the grid (Looping-Allee)',
    players: 6,
    view: (ctx) => raceView(ctx, 'looping', 3500),
    events: (ctx) => [tick(ctx, 'looping', 3500, 0)],
  },
  fly: {
    title: 'The flight over the track before the countdown (Vulkan)',
    players: 4,
    view: (ctx) => ({ ...raceView(ctx, 'vulkan', 12_000), skips: [ctx.players[0].id] }),
    events: (ctx) => [tick(ctx, 'vulkan', 12_000, 0)],
  },
  race: {
    title: 'Racing (Sonnenring)',
    players: 8,
    view: (ctx) => raceView(ctx, 'sonnenring', -40_000),
    events: (ctx) => [tick(ctx, 'sonnenring', -40_000, 6)],
  },
  jet: {
    title: 'The last one fires the afterburner (Sonnenring)',
    players: 6,
    view: (ctx) => raceView(ctx, 'sonnenring', -40_000),
    events: (ctx) => [jetTick(ctx, 'sonnenring', -40_000, JET_S - 0.3)],
  },
  strike: {
    title: 'An orbital strike on the first one (Neon-Acht)',
    players: 4,
    view: (ctx) => raceView(ctx, 'neon', -40_000),
    events: (ctx) => [
      tick(ctx, 'neon', -40_000, 9, 210),
      {
        e: 'strike',
        strike: { by: ctx.players[3].id, to: ctx.players[0].id, t0: 40_500 },
      },
    ],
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
  bay: {
    title: 'A team race at the fork (Palmenbucht)',
    players: 6,
    view: (ctx) => raceView(ctx, 'palmen', -40_000, teamsOf(ctx)),
    events: (ctx) => [tick(ctx, 'palmen', -40_000, 5, 125)],
  },
  lava: {
    title: 'A jump over the lava (Vulkan)',
    players: 6,
    view: (ctx) => raceView(ctx, 'vulkan', -40_000),
    events: (ctx) => [tick(ctx, 'vulkan', -40_000, 5, 470)],
  },
  home: {
    title: 'Everybody is home: the first cheers, the last one cries (Palmenbucht)',
    players: 4,
    view: (ctx) => raceView(ctx, 'palmen', -90_000),
    events: (ctx) => {
      const e = tick(ctx, 'palmen', -90_000, 7, 20);
      return [{ ...e, st: ctx.players.map((_, i) => [3, i + 1, 1]) } as KartEvent];
    },
  },
  teamresults: {
    title: 'After a team race',
    players: 6,
    view: (ctx) => {
      const results = ctx.players.map((p, i) => ({
        pid: p.id,
        place: i + 1,
        time: 92_340 + i * 2870,
        best: 29_870 + i * 410,
        pts: teamPlacePts(i + 1, ctx.players.length),
      }));
      return {
        screen: 'results',
        key: 'res2',
        race: 1,
        races: 2,
        track: 'palmen',
        results,
        totals: {},
        teams: teamRace(results, teamsOf(ctx)),
        endsAt: ctx.now + 12_000,
        next: 'race',
      };
    },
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
      teams: [],
      endsAt: ctx.now + 12_000,
      next: 'race',
    }),
  },
};

/** what the kart holds */
const HELD = { e: 'item' as const, item: null, uses: 1, next: null, used: 0 };

/** The race on a phone: past the start signal, or `goIn` ms before it. */
const phoneRace = (steer: 'touch' | 'tilt', track: string, goIn: number) => (ctx: PreviewCtx) => {
  const { scores: _s, teamScores: _t, ...race } = raceView(ctx, track, goIn);
  const me = ctx.players[0];
  return {
    ...race,
    car: { ...DEFAULT_CAR, steer, cls: 'fast' as const },
    screen: 'race' as const,
    me: me.id,
    color: me.color || '#ff4f9a',
    mine: null,
  };
};

export const phone: PhoneFixtures<KartTypes> = {
  intro: {
    title: 'Intro',
    view: () => ({
      screen: 'intro',
      key: 'intro',
      kinds: [...ITEMS],
      team: null,
    }),
  },
  garage: {
    title: 'The garage before a race',
    players: 4,
    view: (ctx) => ({
      ...garage(ctx),
      me: ctx.players[0].id,
      car: { ...DEFAULT_CAR, cls: 'fast' as const },
    }),
  },
  fly: {
    title: 'The flight over the track before the countdown',
    view: phoneRace('touch', 'vulkan', 12_000),
  },
  race: {
    title: 'The race, touch stick',
    view: phoneRace('touch', 'palmen', -500),
    events: (ctx) => [tick(ctx, 'palmen', -500, 0)],
  },
  strike: {
    title: 'An orbital strike comes down on me',
    players: 4,
    view: phoneRace('touch', 'sonnenring', -20_000),
    events: (ctx) => [
      tick(ctx, 'sonnenring', -20_000, 0),
      {
        e: 'strike',
        strike: { by: ctx.players[1].id, to: ctx.players[0].id, t0: 20_500 },
      },
    ],
  },
  jet: {
    title: 'The race, with an afterburner to fire (E)',
    view: phoneRace('touch', 'looping', -20_000),
    events: (ctx) => [tick(ctx, 'looping', -20_000, 0), { ...HELD, item: 'jet' }],
  },
  two: {
    title: 'The race, two items in the kart (E, E)',
    view: phoneRace('touch', 'sonnenring', -20_000),
    events: (ctx) => [
      tick(ctx, 'sonnenring', -20_000, 0),
      { ...HELD, item: 'boost3', uses: 3, next: 'shock' },
    ],
  },
  home: {
    title: 'Home as the last one: in tears, the others cheer and look cool',
    players: 4,
    view: phoneRace('touch', 'sonnenring', -90_000),
    events: (ctx) => {
      const e = tick(ctx, 'sonnenring', -90_000, 5, 12);
      const last = ctx.players.length;
      return [
        // (the phone's own kart is the first of the order: it came in last)
        { ...e, st: ctx.players.map((_, i) => [3, i ? i : last, 1]) } as KartEvent,
        { e: 'fin', pid: ctx.players[0].id, place: last, time: 93_400 },
      ];
    },
  },
  tilt: {
    title: 'The countdown, the phone as the wheel',
    view: phoneRace('tilt', 'neon', 2500),
    events: (ctx) => [tick(ctx, 'neon', 2500, 0)],
  },
};
