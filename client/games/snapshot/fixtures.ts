/** Sample TV and phone screens for /preview.html?game=snapshot (see client/js/preview/fixture.ts). */
import type { Fixtures, PhoneFixtures, PreviewCtx } from '/js/preview/fixture.js';
import {
  buildMap,
  photo,
  statusCode,
  type PhotoInfo,
  type TickRow,
  type SnapHostView,
  type SnapPlayerView,
  type SnapTypes,
} from '/shared/games/snapshot.js';

type Field = Extract<SnapHostView, { screen: 'field' }>;
type Show = Extract<SnapHostView, { screen: 'show' }>;
type Play = Extract<SnapPlayerView, { screen: 'play' }>;
type PShow = Extract<SnapPlayerView, { screen: 'show' }>;

const SEED = 7;
const pids = (ctx: PreviewCtx) => ctx.players.map((p) => p.id);
/** the i-th player (wraps around with few players) */
const pid = (ctx: PreviewCtx, i: number) => pids(ctx)[i % ctx.players.length];

/**
 * A photo as the server takes it: the photographer at (x, y) looking along yaw, the others where
 * they stand ([x, y, yaw] in the order after the photographer).
 */
function shot(
  ctx: PreviewCtx,
  id: number,
  by: number,
  cam: { x: number; y: number; yaw: number },
  at: [number, number, number][],
  album: string[] = [],
): PhotoInfo {
  const others = at.map(([x, y, yaw], i) => ({
    pid: pid(ctx, by + 1 + i),
    x,
    y,
    yaw,
    pitch: 0,
    moving: false,
  }));
  const m = { ...cam, pitch: 0, moving: false };
  const { caught, kept } = photo(buildMap(SEED), m, others, new Set(album));
  return {
    id,
    pid: pid(ctx, by),
    x: cam.x,
    y: cam.y,
    yaw: cam.yaw,
    pitch: 0,
    caught,
    pts: caught.reduce((a, c) => a + c.pts, 0),
    kept,
    scene: others.map((o) => [o.pid, o.x, o.y, o.yaw, 1]),
  };
}

/** A group shot from the north gate (three caught, facing the camera mostly). */
const group = (ctx: PreviewCtx, id = 3) =>
  shot(ctx, id, 0, { x: 60, y: 6, yaw: 90 }, [
    [60, 12, -90],
    [62.5, 14, -100],
    [57, 18, 90],
  ]);
/** A shot past the others into the forest: discarded. */
const miss = (ctx: PreviewCtx, id = 2) =>
  shot(ctx, id, 1, { x: 60, y: 6, yaw: 90 }, [
    [60, 22, -90],
    [64, 20, 0],
  ]);
/** One player caught from the west, the second one already in the album. */
const side = (ctx: PreviewCtx, id = 1) =>
  shot(
    ctx,
    id,
    2,
    { x: 5, y: 40, yaw: 0 },
    [
      [11, 40, 180],
      [12, 42, 0],
    ],
    [],
  );

/**
 * Where everybody stands for the TV's views (a tick): around the north gate – the first one aims
 * at the group, one runs, one is down after a grenade, one is dazzled, the rest spread out.
 */
function tick(ctx: PreviewCtx): TickRow[] {
  const spots: [number, number, number, number, number, number][] = [
    // x, y, yaw, aiming, status, dazzled
    [60, 5, 90, 1, 0, 0],
    [60, 12, -90, 0, 0, 0],
    [62.5, 14, -100, 0, 0, 1],
    [57, 18, 90, 0, statusCode('down'), 0],
    [30, 40, 20, 0, 0, 0],
    [90, 30, 200, 0, statusCode('speed'), 0],
    [45, 65, -60, 0, 0, 0],
    [100, 60, 160, 0, statusCode('tiny'), 0],
  ];
  return pids(ctx).map((_, i) => {
    const [x, y, yaw, aim, st, dz] = spots[i % spots.length];
    return [x + Math.floor(i / 8) * 2, y, yaw, 0, i === 4 ? 1 : 0, 1, aim, st, 0, dz];
  });
}

const scores = (ctx: PreviewCtx) =>
  Object.fromEntries(pids(ctx).map((p, i) => [p, [70, 20, 45, 0, 28, 12, 33, 9][i % 8]]));

function field(ctx: PreviewCtx, v: Partial<Field> = {}): Field {
  const ids = pids(ctx);
  return {
    screen: 'field',
    key: 'field',
    seed: SEED,
    endsAt: ctx.now + 95_000,
    order: ids,
    kept: Object.fromEntries(ids.map((p, i) => [p, [3, 1, 2, 0, 1, 1, 2, 0][i % 8]])),
    scores: scores(ctx),
    album: Object.fromEntries(ids.map((p, i) => [p, ids.filter((o) => o !== p).slice(0, 3 - i)])),
    photos: [side(ctx), miss(ctx)],
    pickups: [
      { spot: 0, kind: 'speed' },
      { spot: 3, kind: 'grenade' },
      { spot: 5, kind: 'cloak' },
    ],
    done: false,
    ...v,
  };
}

function show(ctx: PreviewCtx, v: Partial<Show> = {}): Show {
  return {
    screen: 'show',
    key: 'show',
    seed: SEED,
    order: pids(ctx),
    photos: [side(ctx), miss(ctx), group(ctx)],
    idx: 2,
    stage: 'hold',
    paused: null,
    totals: scores(ctx),
    final: false,
    ...v,
  };
}

export const fixtures: Fixtures<SnapTypes> = {
  intro: {
    title: 'Intro with the pickups',
    view: (ctx) => ({
      screen: 'intro',
      key: 'intro',
      seed: SEED,
      endsAt: ctx.now + 20_000,
      duration: 180,
      cooldown: 3,
      pickups: ['speed', 'cloak', 'tiny', 'grenade', 'banana', 'claymore'],
    }),
  },
  field: {
    title: "The round: everybody's view, the board, a new photo comes in",
    view: (ctx) => field(ctx),
    events: (ctx) => [
      { e: 'tick', s: tick(ctx), g: [] },
      { e: 'photo', ...group(ctx) },
    ],
  },
  boom: {
    title: 'A grenade goes off next to somebody',
    view: (ctx) => field(ctx),
    events: (ctx) => [
      { e: 'tick', s: tick(ctx), g: [] },
      { e: 'boom', x: 58, y: 16, hits: [pid(ctx, 3)] },
    ],
  },
  over: {
    title: 'Time is up',
    view: (ctx) => field(ctx, { done: true, photos: [side(ctx), miss(ctx), group(ctx)] }),
  },
  show: {
    title: 'Slideshow: a photo rated',
    view: (ctx) => show(ctx),
  },
  paused: {
    title: 'Slideshow: stopped by a player',
    view: (ctx) => show(ctx, { idx: 0, paused: pid(ctx, 1) }),
  },
  final: {
    title: 'Slideshow: the final ranking',
    view: (ctx) => show(ctx, { final: true }),
  },
};

function play(ctx: PreviewCtx, v: Partial<Play> = {}): Play {
  const ids = pids(ctx);
  return {
    screen: 'play',
    key: 'play',
    me: ids[0],
    seed: SEED,
    order: ids,
    endsAt: ctx.now + 95_000,
    kept: 3,
    score: 70,
    readyAt: 0,
    cooldown: 3,
    album: ids.slice(2, 4),
    others: ids.slice(1),
    item: 'grenade',
    status: null,
    statusUntil: 0,
    pickups: [
      { spot: 0, kind: 'speed' },
      { spot: 3, kind: 'grenade' },
    ],
    hazards: [{ id: 1, kind: 'banana', x: 60, y: 14, owner: ids[1 % ids.length], armed: true }],
    done: false,
    ...v,
  };
}

/** where everybody stands; the phone's player south of the group, looking at it */
const at = (ctx: PreviewCtx) => {
  const s = tick(ctx);
  s[0] = [60, 24, -90, 0, 0, 1, 0, 0, 0, 0];
  return { e: 'tick' as const, s, g: [] };
};

function pshow(ctx: PreviewCtx, v: Partial<PShow> = {}): PShow {
  const g = group(ctx);
  return {
    screen: 'show',
    key: 'pshow',
    owner: g.pid,
    idx: 2,
    count: 3,
    caught: g.caught,
    pts: g.pts,
    paused: null,
    final: false,
    total: 70,
    ...v,
  };
}

export const phone: PhoneFixtures<SnapTypes> = {
  intro: {
    title: 'Intro (try the tilt)',
    view: () => ({ screen: 'intro', key: 'intro', cooldown: 3 }),
  },
  start: {
    title: 'The round begins: Start calibrates the tilt',
    view: (ctx) => play(ctx),
    events: (ctx) => [at(ctx)],
  },
  play: {
    title: 'In the forest, a grenade in hand',
    view: (ctx) => play(ctx),
    events: (ctx) => [at(ctx)],
  },
  trapped: {
    title: 'Caught in a trap, no item',
    view: (ctx) => play(ctx, { status: 'trap', statusUntil: ctx.now + 4_000, item: null }),
    events: (ctx) => [at(ctx)],
  },
  down: {
    title: 'Blown up: back in a moment',
    view: (ctx) => play(ctx, { status: 'down', statusUntil: ctx.now + 2_400 }),
    events: (ctx) => [at(ctx)],
  },
  done: { title: 'Time is up', view: (ctx) => play(ctx, { done: true }) },
  snapped: {
    title: 'Snapped from the front: dazzled for a moment',
    view: (ctx) => play(ctx),
    events: (ctx) => [{ e: 'snapped', by: pid(ctx, 1), front: true }],
  },
  shot: {
    title: 'A photo that counts (the toast)',
    view: (ctx) => play(ctx),
    events: (ctx) => [{ e: 'shot', caught: group(ctx).caught, kept: true }],
  },
  show: { title: 'Slideshow: my photo', view: (ctx) => pshow(ctx) },
  paused: {
    title: 'Slideshow: stopped',
    view: (ctx) => pshow(ctx, { paused: pid(ctx, 1), pts: 0 }),
  },
  final: { title: 'Slideshow over', view: (ctx) => pshow(ctx, { final: true }) },
};
