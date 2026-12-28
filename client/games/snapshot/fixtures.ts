/** Sample TV and phone screens for /preview.html?game=snapshot (see client/js/preview/fixture.ts). */
import type { Fixtures, PhoneFixtures, PreviewCtx } from '/js/preview/fixture.js';
import {
  buildMaze,
  photo,
  sumGain,
  sumPts,
  type Album,
  type MazeRef,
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

const MAZE: MazeRef = { seed: 7, size: 'medium' };
const maze = buildMaze(MAZE.seed, MAZE.size);
/** the square in the middle: everybody meets around the fountain */
const { x: FX, y: FY } = maze.fountain;
const pids = (ctx: PreviewCtx) => ctx.players.map((p) => p.id);
/** the i-th player (wraps around with few players) */
const pid = (ctx: PreviewCtx, i: number) => pids(ctx)[i % ctx.players.length];

/**
 * A photo as the server takes it: the photographer at (x, y) – from the fountain – looking along
 * yaw, the others where they stand ([x, y, yaw] in the order after the photographer).
 */
function shot(
  ctx: PreviewCtx,
  id: number,
  by: number,
  cam: [number, number, number],
  at: [number, number, number][],
  album: Album = {},
): PhotoInfo {
  const others = at.map(([x, y, yaw], i) => ({
    pid: pid(ctx, by + 1 + i),
    x: FX + x,
    y: FY + y,
    yaw,
    moving: false,
  }));
  const [x, y, yaw] = [FX + cam[0], FY + cam[1], cam[2]];
  const { caught } = photo(maze, { x, y, yaw, moving: false }, others, album);
  return {
    id,
    pid: pid(ctx, by),
    x,
    y,
    yaw,
    caught,
    pts: sumPts(caught),
    gain: sumGain(caught),
    scene: others.map((o) => [o.pid, o.x, o.y, o.yaw]),
  };
}

/** A group shot across the fountain. */
const group = (ctx: PreviewCtx, id = 3) =>
  shot(
    ctx,
    id,
    0,
    [-2.8, -2.4, 40],
    [
      [2.4, 1.4, 215],
      [0.6, 2.6, 240],
      [2.8, -0.6, 60],
    ],
  );
/** Nobody in the picture. */
const miss = (ctx: PreviewCtx, id = 2) => shot(ctx, id, 1, [2.6, 2.6, -90], [[-2.6, 2.6, 0]]);
/** One player close by, from the front. */
const close = (ctx: PreviewCtx, id = 1) => shot(ctx, id, 2, [-2.6, 2.4, 0], [[0.4, 2.6, 180]]);

/**
 * Where everybody stands for the TV's views (a tick): some around the fountain – the first one
 * aims at the group, one runs off after a photo, one is dazzled – the rest in the maze.
 */
function tick(ctx: PreviewCtx): TickRow[] {
  // x, y (from the fountain), yaw, moving, ready, aiming, dazzled, safe, fast
  const spots: TickRow[] = [
    [-2.8, -2.4, 40, 0, 1, 1, 0, 0, 0],
    [2.4, 1.4, 215, 0, 1, 0, 0, 0, 0],
    [0.6, 2.6, 240, 0, 1, 0, 1, 1, 0],
    [2.8, -0.6, 60, 1, 0, 0, 0, 0, 1],
  ];
  return pids(ctx).map((_, i) => {
    if (i < spots.length) {
      const [x, y, ...rest] = spots[i];
      return [FX + x, FY + y, ...rest];
    }
    const { x, y } = maze.spawns[i % maze.spawns.length];
    return [x, y, i * 90, 1, 1, 0, 0, 0, 0];
  });
}

const scores = (ctx: PreviewCtx) =>
  Object.fromEntries(pids(ctx).map((p, i) => [p, [231, 84, 162, 0, 97, 58, 143, 41][i % 8]]));

function field(ctx: PreviewCtx, v: Partial<Field> = {}): Field {
  const ids = pids(ctx);
  return {
    screen: 'field',
    key: 'field',
    maze: MAZE,
    endsAt: ctx.now + 55_000,
    order: ids,
    scores: scores(ctx),
    albums: Object.fromEntries(
      ids.map((p, i) => [
        p,
        Object.fromEntries(
          ids
            .filter((o) => o !== p)
            .slice(0, Math.max(0, 3 - i))
            .map((o) => [o, 77]),
        ),
      ]),
    ),
    photos: [close(ctx), miss(ctx)],
    done: false,
    ...v,
  };
}

function show(ctx: PreviewCtx, v: Partial<Show> = {}): Show {
  return {
    screen: 'show',
    key: 'show',
    maze: MAZE,
    order: pids(ctx),
    photos: [close(ctx), group(ctx)],
    idx: 1,
    stage: 'hold',
    paused: null,
    totals: scores(ctx),
    final: false,
    ...v,
  };
}

export const fixtures: Fixtures<SnapTypes> = {
  intro: {
    title: 'Intro with the maze from above',
    view: (ctx) => ({
      screen: 'intro',
      key: 'intro',
      maze: MAZE,
      endsAt: ctx.now + 12_000,
      duration: 90,
      cooldown: 5,
    }),
  },
  field: {
    title: "The round: everybody's view, the board, a new photo comes in",
    view: (ctx) => field(ctx),
    events: (ctx) => [
      { e: 'tick', s: tick(ctx) },
      { e: 'photo', ...group(ctx) },
    ],
  },
  over: {
    title: 'Time is up',
    view: (ctx) => field(ctx, { done: true, photos: [close(ctx), miss(ctx), group(ctx)] }),
    events: (ctx) => [{ e: 'tick', s: tick(ctx) }],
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
    maze: MAZE,
    order: ids,
    endsAt: ctx.now + 55_000,
    score: 151,
    readyAt: 0,
    cooldown: 5,
    album: Object.fromEntries(ids.slice(1, 3).map((p, i) => [p, [88, 63][i]])),
    others: ids.slice(1),
    done: false,
    ...v,
  };
}

/** where everybody stands (`me`: what the phone's player is: dazzled, safe, fast) */
const at = (ctx: PreviewCtx, ...me: [number, number, number]) => {
  const s = tick(ctx);
  s[0] = [FX - 2, FY - 1.9, 40, 0, 1, 0, ...me];
  return { e: 'tick' as const, s };
};

function pshow(ctx: PreviewCtx, v: Partial<PShow> = {}): PShow {
  const g = group(ctx);
  return {
    screen: 'show',
    key: 'pshow',
    owner: g.pid,
    idx: 1,
    count: 2,
    caught: g.caught,
    pts: g.pts,
    paused: null,
    final: false,
    total: 151,
    ...v,
  };
}

export const phone: PhoneFixtures<SnapTypes> = {
  intro: {
    title: 'Intro',
    view: () => ({ screen: 'intro', key: 'intro', cooldown: 5 }),
  },
  play: {
    title: 'On the square of the maze',
    view: (ctx) => play(ctx),
    events: (ctx) => [at(ctx, 0, 0, 0)],
  },
  shot: {
    title: 'A photo that counts (the toast), faster for a moment',
    view: (ctx) => play(ctx),
    events: (ctx) => [at(ctx, 0, 0, 1), { e: 'shot', caught: group(ctx).caught, safe: [] }],
  },
  snapped: {
    title: 'Snapped from the front: dazzled for a moment',
    view: (ctx) => play(ctx),
    events: (ctx) => [at(ctx, 1, 1, 0), { e: 'snapped', by: pid(ctx, 1), front: true }],
  },
  done: { title: 'Time is up', view: (ctx) => play(ctx, { done: true }) },
  show: { title: 'Slideshow: my photo', view: (ctx) => pshow(ctx) },
  paused: {
    title: 'Slideshow: stopped',
    view: (ctx) => pshow(ctx, { paused: pid(ctx, 1), caught: [], pts: 0 }),
  },
  final: { title: 'Slideshow over', view: (ctx) => pshow(ctx, { final: true }) },
};
