/** Sample TV and phone screens for /preview.html?game=koffer (see client/js/preview/fixture.ts). */
import type { Fixtures, PhoneFixtures, PreviewCtx } from '/js/preview/fixture.js';
import {
  BULKY,
  KINDS,
  landing,
  pieceCells,
  ROWS,
  sizeOf,
  widthFor,
  type BayInfo,
  type BayResult,
  type Flow,
  type Grid,
  type KofferEvent,
  type KofferHostView,
  type KofferTypes,
  type PieceRow,
} from '/shared/games/koffer.js';

type PlayView = Extract<KofferHostView, { screen: 'play' }>;
type ResultView = Extract<KofferHostView, { screen: 'result' }>;

const TEAMS = [
  { name: 'Rot', color: '#ff4057' },
  { name: 'Blau', color: '#4a8cff' },
];

/** A pile of real pieces up to about `high` rows, with a gap in the last column. */
function pile(w: number, high: number, seed: number, bulky = false): Grid {
  const grid: Grid = Array<number>(w * ROWS).fill(0);
  const bad = new Set<number>();
  for (let n = 0; n < 200; n++) {
    const r = (n * 7919 + seed * 104729) >>> 0;
    const kind = bulky && n % 5 === 0 ? BULKY[r % BULKY.length] : r % (KINDS.length - 4);
    let best = { x: -1, y: -1, rot: 0 };
    for (let rot = 0; rot < 4; rot++)
      for (let x = 0; x <= w - 1 - sizeOf(kind, rot)[0]; x++) {
        const y = landing(grid, w, { kind, rot, x, y: -4 });
        if (y > best.y) best = { x, y, rot };
      }
    if (best.y < ROWS - high) {
      bad.add(kind);
      if (bad.size > 5) break;
      continue;
    }
    for (const [dx, dy, c] of pieceCells(kind, best.rot)) grid[(best.y + dy) * w + best.x + dx] = c;
  }
  return grid;
}

function bay(
  who: { name: string | null; color: string; crew: string[] },
  w: number,
  o: { high: number; air: number; loaded: number; points: number; over?: boolean; bulky?: number },
  seed: number,
): BayInfo {
  const lane = w / who.crew.length;
  const air: PieceRow[] = who.crew.slice(0, o.air).map((pid, i) => [
    pid,
    seed * 10 + i,
    [4, 7, 5, 9][(i + seed) % 4],
    i % 2,
    Math.floor(lane * i + 1),
    [4, 1, 6, 2][i % 4],
    // it hangs still for the picture
    0,
    Infinity,
  ]);
  return {
    ...who,
    state: {
      grid: pile(w, o.high, seed, !!o.bulky),
      air,
      loaded: o.loaded,
      planes: 0,
      points: o.points,
      next: Object.fromEntries(who.crew.map((p, i) => [p, (i * 3 + seed) % 10])),
      up: who.crew[o.air] ?? null,
      bulky: o.bulky ?? 0,
      over: !!o.over,
    },
  };
}

const ids = (ctx: PreviewCtx) => ctx.players.map((p) => p.id);
const crews = (ctx: PreviewCtx) =>
  TEAMS.map((tm, i) => ({ ...tm, crew: ids(ctx).filter((_, k) => k % 2 === i) }));

function play(ctx: PreviewCtx, w: number, flights: number, bays: BayInfo[], flow: Flow = 'relay') {
  return {
    screen: 'play' as const,
    key: 'f2',
    flight: flights ? 2 : 1,
    flights,
    goal: 12,
    w,
    flow,
    goAt: ctx.now - 5000,
    record: flights ? 0 : 64,
    bays,
  } satisfies PlayView;
}

function teams(ctx: PreviewCtx): PlayView {
  const [a, b] = crews(ctx);
  const w = widthFor(a.crew.length);
  return play(ctx, w, 3, [
    bay(a, w, { high: 5, air: 2, loaded: 7, points: 19 }, 1),
    bay(b, w, { high: 8, air: 1, loaded: 4, points: 12, bulky: 2 }, 2),
  ]);
}

function alone(ctx: PreviewCtx): PlayView {
  const w = widthFor(1);
  return play(
    ctx,
    w,
    3,
    ctx.players.map((p, i) =>
      bay(
        { name: null, color: p.color, crew: [p.id] },
        w,
        { high: 4 + ((i * 3) % 7), air: 1, loaded: (i * 5) % 12, points: 5 + i, over: i === 2 },
        i + 1,
      ),
    ),
  );
}

function coop(ctx: PreviewCtx): PlayView {
  const w = widthFor(ctx.players.length);
  const b = bay(
    { name: null, color: ctx.players[0].color, crew: ids(ctx) },
    w,
    { high: 6, air: 3, loaded: 5, points: 47 },
    3,
  );
  b.state.planes = 2;
  return play(ctx, w, 0, [b], 'together');
}

/** Two crews, and the first one has two full rows at the bottom … */
function full(ctx: PreviewCtx): PlayView {
  const d = teams(ctx);
  const s = d.bays[0].state;
  const cells = [0, 1].map((r) =>
    Array.from({ length: d.w }, (_, x) => 32 * (1 + (((x >> 1) + r * 3) % 10)) + (x % 2 ? 8 : 2)),
  );
  s.grid = [...s.grid.slice(2 * d.w), ...cells.flat()];
  return d;
}

/** … that roll into the plane. */
function rollOff(d: PlayView): KofferEvent[] {
  const { crew, state } = d.bays[0];
  return [
    { e: 'load', bay: 0, pid: crew[0], rows: [ROWS - 2, ROWS - 1] },
    { e: 'tick', bays: [{ bay: 0, loaded: state.loaded + 2 }] },
  ];
}

function result(ctx: PreviewCtx): ResultView {
  const bays: BayResult[] = crews(ctx).map((c, i) => ({
    ...c,
    loaded: i ? 9 : 12,
    over: false,
    won: !i,
    gained: i ? 9 : 22,
    points: i ? 21 : 41,
  }));
  return {
    screen: 'result',
    key: 'e2',
    endsAt: ctx.now + 9000,
    flight: 2,
    flights: 3,
    how: 'full',
    planes: 0,
    record: 0,
    last: false,
    bays,
  };
}

function coopResult(ctx: PreviewCtx): ResultView {
  const crew = ids(ctx);
  return {
    ...result(ctx),
    flights: 0,
    flight: 1,
    how: 'over',
    planes: 3,
    record: 64,
    last: true,
    bays: [
      {
        name: null,
        color: ctx.players[0].color,
        crew,
        loaded: 5,
        over: true,
        won: false,
        gained: 71,
        points: 71,
      },
    ],
  };
}

const intro = (coopGame: boolean) => ({
  screen: 'intro' as const,
  key: 'intro',
  flow: 'relay' as const,
  coop: coopGame,
  goal: 12,
  flights: coopGame ? 0 : 3,
  bulky: true,
});

export const fixtures: Fixtures<KofferTypes> = {
  intro: { title: 'Intro', view: (ctx) => ({ ...intro(false), endsAt: ctx.now + 14_000 }) },
  introCoop: {
    title: 'Intro, everybody on one plane',
    view: (ctx) => ({ ...intro(true), endsAt: ctx.now + 14_000 }),
  },
  teams: { title: 'Two crews', players: 6, min: 2, view: teams },
  rolling: {
    title: 'Two rows roll into the plane',
    players: 4,
    min: 2,
    view: full,
    events: (ctx) => rollOff(full(ctx)),
  },
  alone: { title: 'Everybody for themselves', players: 4, view: alone },
  coop: { title: 'All on one plane', players: 4, view: coop },
  result: { title: 'After a flight', players: 6, min: 2, view: result },
  resultCoop: { title: 'Co-op is over: a new record', view: coopResult },
};

const mine = (d: PlayView, me: string) => ({ ...d, me });

export const phone: PhoneFixtures<KofferTypes> = {
  intro: { title: 'Intro', view: () => intro(false) },
  teams: { title: 'My piece', players: 6, min: 2, view: (c) => mine(teams(c), c.players[0].id) },
  waiting: {
    title: 'Somebody else has a piece',
    players: 6,
    min: 5,
    me: 4,
    view: (c) => mine(teams(c), c.players[4].id),
  },
  alone: { title: 'For myself', players: 4, view: (c) => mine(alone(c), c.players[0].id) },
  over: {
    title: 'My bay is closed',
    players: 4,
    min: 3,
    me: 2,
    view: (c) => mine(alone(c), c.players[2].id),
  },
  coop: { title: 'All on one plane', players: 8, view: (c) => mine(coop(c), c.players[0].id) },
  result: {
    title: 'After a flight',
    players: 6,
    min: 2,
    view: (ctx) => {
      const { endsAt: _, ...r } = result(ctx);
      return r;
    },
  },
};
