/** Sample TV and phone screens for /preview.html?game=kanu (see client/js/preview/fixture.ts). */
import type { Fixtures, PhoneFixtures, PreviewCtx } from '/js/preview/fixture.js';
import {
  boatLen,
  buildCourse,
  laneX,
  trainingSpot,
  type BoatInfo,
  type BoatRow,
  type KanuHostEvent,
  type KanuHostView,
  type KanuTest,
  type KanuTypes,
} from '/shared/games/kanu.js';

const COLORS = ['#ff4057', '#4a8cff', '#6fdc4a', '#ffd23f'];
const NAMES = ['Team Rot', 'Team Blau', 'Team Grün', 'Team Gelb'];

/** The players dealt into `n` boats (the first boat gets the extra ones). */
function boats(ctx: PreviewCtx, n: number): BoatInfo[] {
  const k = Math.max(1, Math.min(4, n, ctx.players.length));
  return Array.from({ length: k }, (_, i) => ({
    team: i,
    name: NAMES[i],
    color: COLORS[i],
    lane: i,
    crew: ctx.players.filter((_, j) => j % k === i).map((p) => p.id),
  }));
}

const SEED = 4242;
const LENGTH = 140;

/** The boats somewhere on the course (y metres, a bit of heading). */
function rows(list: BoatInfo[], ys: number[]): BoatRow[] {
  const c = buildCourse(SEED, LENGTH, list.length);
  return list.map((b, i) => {
    const y = ys[i] ?? 0;
    return [b.team, laneX(c, i, y), y, (i % 2 ? -1 : 1) * 60, 280, 0];
  });
}

function raceView(ctx: PreviewCtx, n: number, ys: number[]) {
  const list = boats(ctx, n);
  return {
    screen: 'race' as const,
    key: 'race1',
    race: 1,
    races: 2,
    seed: SEED,
    length: LENGTH,
    boats: list,
    rows: rows(list, ys),
    goAt: ctx.now - 20_000,
    endsAt: ctx.now + 100_000,
    finished: {},
  };
}

/** Ticks so the boats stand still where they are, and a stroke of everybody. */
function ticks(ctx: PreviewCtx, n: number, ys: number[]): KanuHostEvent[] {
  const list = boats(ctx, n);
  const b = rows(list, ys);
  const all = list.flatMap((x) => x.crew);
  return [
    { e: 'tick', b, s: [], l: all.map((pid, i) => [pid, i % 2 ? 100 : -100]) },
    { e: 'tick', b, s: all.map((pid, i) => [pid, i % 2 ? 1 : -1]), l: [] },
  ];
}

function trainingView(
  ctx: PreviewCtx,
  step: 'test' | 'review' | 'done',
  test: KanuTest,
  n: number,
): KanuHostView {
  const { x, y, h } = trainingSpot();
  return {
    screen: 'training',
    key: 'training',
    step,
    boat: boats(ctx, 1)[0],
    row: [0, x, y, Math.round((h + 0.5) * 1000), 0, 0],
    test,
    n,
    total: 3,
    goAt: ctx.now - 2000,
    endsAt: ctx.now + 8000,
    saved: 3,
  };
}

export const fixtures: Fixtures<KanuTypes> = {
  intro: {
    title: 'Intro with the boats',
    players: 6,
    view: (ctx) => ({
      screen: 'intro',
      key: 'intro',
      endsAt: ctx.now + 12_000,
      races: 2,
      length: LENGTH,
      boats: boats(ctx, 3),
    }),
  },
  calib: {
    title: 'Calibration: some ready, one with buttons',
    players: 7,
    view: (ctx) => ({
      screen: 'calib',
      key: 'calib',
      endsAt: ctx.now + 60_000,
      boats: boats(ctx, 4),
      ready: ctx.players.slice(0, 4).map((p) => p.id),
      buttons: ctx.players.slice(3, 4).map((p) => p.id),
    }),
  },
  solo: {
    title: 'Race: one boat (full screen)',
    players: 1,
    min: 1,
    view: (ctx) => raceView(ctx, 1, [40]),
    events: (ctx) => ticks(ctx, 1, [40]),
  },
  two: {
    title: 'Race: two boats side by side',
    players: 5,
    view: (ctx) => raceView(ctx, 2, [60, 52]),
    events: (ctx) => ticks(ctx, 2, [60, 52]),
  },
  three: {
    title: 'Race: three boats + the overview',
    players: 6,
    view: (ctx) => raceView(ctx, 3, [90, 70, 82]),
    events: (ctx) => ticks(ctx, 3, [90, 70, 82]),
  },
  four: {
    title: 'Race: four boats at the gate, one through',
    players: 8,
    max: 32,
    view: (ctx) => ({
      ...raceView(ctx, 4, [LENGTH + 4, 126, 120, 131]),
      finished: { 0: 41_200 },
    }),
    events: (ctx) => [
      ...ticks(ctx, 4, [LENGTH + 4, 126, 120, 131]).map((e) =>
        e.e === 'tick'
          ? { ...e, b: e.b.map((r, i) => (i === 0 ? ([...r.slice(0, 5), 1] as BoatRow) : r)) }
          : e,
      ),
      { e: 'finish', team: 0, time: 41_200, place: 1 },
      { e: 'bump', team: 3, kind: 'boom' },
    ],
  },
  result: {
    title: 'Result of a race',
    players: 8,
    view: (ctx) => {
      const list = boats(ctx, 4);
      return {
        screen: 'result',
        key: 'result1',
        race: 1,
        races: 2,
        length: LENGTH,
        boats: list,
        results: [
          { team: 1, place: 1, time: 38_900, short: 0, pts: 10, boomHits: 0, buoyHits: 0 },
          { team: 0, place: 2, time: 41_200, short: 0, pts: 7, boomHits: 2, buoyHits: 3 },
          { team: 3, place: 3, time: 52_700, short: 0, pts: 5, boomHits: 5, buoyHits: 1 },
          {
            team: 2,
            place: 4,
            time: null,
            short: Math.round(boatLen(2)),
            pts: 0,
            boomHits: 1,
            buoyHits: 6,
          },
        ],
        teams: list.map((b, i) => ({
          team: b.team,
          name: b.name,
          color: b.color,
          members: b.crew,
          score: [7, 10, 0, 5][i],
        })),
        last: false,
        endsAt: ctx.now + 12_000,
      };
    },
  },
  training: {
    title: 'Training: the boat on its spot, how to move the phone',
    players: 1,
    min: 1,
    view: (ctx) => trainingView(ctx, 'test', 'left', 1),
  },
  trainingReview: {
    title: 'Training: keep or delete the recording (on the phone)',
    players: 1,
    min: 1,
    view: (ctx) => trainingView(ctx, 'review', 'alternate', 3),
  },
  trainingDone: {
    title: 'Training: a round is through',
    players: 1,
    min: 1,
    view: (ctx) => trainingView(ctx, 'done', 'alternate', 3),
  },
};

export const phone: PhoneFixtures<KanuTypes> = {
  intro: {
    title: 'Intro',
    players: 3,
    view: (ctx) => ({ screen: 'intro', key: 'intro', team: boats(ctx, 1)[0] }),
  },
  calib: {
    title: 'Calibration',
    players: 3,
    view: (ctx) => ({ screen: 'calib', key: 'calib', team: boats(ctx, 1)[0], ready: false }),
  },
  race: {
    title: 'Race',
    players: 3,
    view: (ctx) => ({
      screen: 'race',
      key: 'race1',
      team: boats(ctx, 1)[0],
      race: 1,
      races: 2,
      length: LENGTH,
      goAt: ctx.now - 20_000,
      endsAt: ctx.now + 100_000,
      finished: null,
    }),
    events: () => [{ e: 'boat', togo: 84, v: 2.8, place: 1, aim: 0.3 }],
  },
  result: {
    title: 'Result',
    players: 3,
    view: (ctx) => ({
      screen: 'result',
      key: 'result1',
      team: boats(ctx, 1)[0],
      result: { team: 0, place: 1, time: 41_200, short: 0, pts: 10, boomHits: 1, buoyHits: 0 },
      boats: 1,
      last: false,
    }),
  },
  test: {
    title: 'Training: paddle as shown',
    players: 1,
    min: 1,
    view: (ctx) => ({
      screen: 'test',
      key: 'test3',
      team: boats(ctx, 1)[0],
      test: 'alternate',
      n: 3,
      total: 3,
      run: 3,
      goAt: ctx.now - 2000,
      endsAt: ctx.now + 8000,
    }),
  },
  review: {
    title: 'Training: keep or delete',
    players: 1,
    min: 1,
    view: () => ({
      screen: 'review',
      key: 'review3',
      test: 'alternate',
      n: 3,
      total: 3,
      run: 3,
      left: 7,
      right: 6,
      state: 'ready',
    }),
  },
  trained: {
    title: 'Training: a round is through',
    players: 1,
    min: 1,
    view: () => ({ screen: 'trained', key: 'trained3', saved: 3 }),
  },
};
