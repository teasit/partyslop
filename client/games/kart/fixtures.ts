/** Sample TV screens for /preview.html?game=kart (see client/js/preview/fixture.ts). */
import type { Fixtures, PhoneFixtures, PreviewCtx } from '/js/preview/fixture.js';
import {
  PLACE_PTS,
  type KartEvent,
  type KartHostView,
  type KartTypes,
} from '/shared/games/kart.js';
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
    order: ctx.players.map((p) => p.id),
    teams,
    steer: 'tilt',
    items: true,
    boxes: {},
    hazards: [],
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
      items: true,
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
      steer: 'touch',
      items: true,
      teams: teamsOf(ctx),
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

/** The race on a phone: past the start signal, or `goIn` ms before it. */
const phoneRace = (steer: 'touch' | 'tilt', track: string, goIn: number) => (ctx: PreviewCtx) => {
  const { scores: _s, teamScores: _t, ...race } = raceView(ctx, track, goIn);
  const me = ctx.players[0];
  return { ...race, steer, screen: 'race' as const, me: me.id, color: me.color || '#ff4f9a' };
};

export const phone: PhoneFixtures<KartTypes> = {
  intro: {
    title: 'Intro',
    view: () => ({ screen: 'intro', key: 'intro', steer: 'touch', items: true, team: null }),
  },
  race: {
    title: 'The race, touch stick',
    view: phoneRace('touch', 'palmen', -500),
    events: (ctx) => [tick(ctx, 'palmen', -500, 0)],
  },
  tilt: {
    title: 'The countdown, the phone as the wheel',
    view: phoneRace('tilt', 'neon', 2500),
    events: (ctx) => [tick(ctx, 'neon', 2500, 0)],
  },
};
