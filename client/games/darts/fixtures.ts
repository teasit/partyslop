/** Sample TV screens for /preview.html?game=darts (see client/js/preview/fixture.ts). */
import type { Fixtures, PreviewCtx } from '/js/preview/fixture.js';
import {
  REACTION,
  fieldCentre,
  hitAt,
  type DartThrow,
  type DartsEffect,
  type DartsHostView,
  type DartsMode,
  type DartsRow,
  type DartsTurn,
  type DartsTypes,
} from '/shared/games/darts.js';

type Board = Extract<DartsHostView, { screen: 'board' }>;

const pids = (ctx: PreviewCtx) => ctx.players.map((p) => p.id);

function rows(ctx: PreviewCtx, mode: DartsMode): DartsRow[] {
  return pids(ctx).map((pid, i) => ({
    pid,
    score: mode === 'score' ? 120 + ((i * 47) % 160) : 301 - ((i * 61) % 240) - 20,
    darts: 9 + i * 3,
    avg: 33.4 + ((i * 13) % 40),
    out: null,
    best: 60 + ((i * 29) % 100),
    turns: [45, 60, 26, 100, 81].slice(0, 2 + (i % 4)),
  }));
}

let nextId = 1;
function dart(
  pid: string,
  i: number,
  n: number,
  m: number,
  o: Partial<DartThrow> = {},
  jitter: [number, number] = [0, 0],
): DartThrow {
  const c = fieldCentre(n, m);
  const at: [number, number] = [c[0] + jitter[0], c[1] + jitter[1]];
  const hit = hitAt(at[0], at[1]);
  const effect: DartsEffect | null = o.effect ?? null;
  return {
    id: nextId++,
    pid,
    dart: i,
    aim: c,
    at,
    hit,
    turnScore: 0,
    score: 0,
    bust: false,
    out: false,
    effect,
    pose: REACTION[effect ?? 'none'],
    input: { power: 1.04, timing: 12, side: 0.3, shake: 0.2, swipe: false },
    auto: false,
    ...o,
  };
}

function view(ctx: PreviewCtx, v: Partial<Board> = {}): Board {
  const order = pids(ctx);
  const mode = v.mode ?? '301';
  return {
    screen: 'board',
    key: 'board',
    phase: 'aim',
    mode,
    doubleOut: false,
    rounds: 8,
    round: 2,
    order,
    rows: rows(ctx, mode),
    turn: null,
    last: null,
    board: [],
    caller: false,
    ...v,
  };
}

/** The turn while the dart flies: the one from the view before, the dart in it. */
const flying = (before: Board, d: DartThrow): DartsTurn | null =>
  before.turn ? { ...before.turn, hits: [...before.turn.hits, d] } : null;

function turn(ctx: PreviewCtx, hits: DartThrow[], o: Partial<DartsTurn> = {}): DartsTurn {
  return {
    pid: pids(ctx)[0],
    round: 2,
    dart: hits.length,
    hits,
    startScore: 140,
    startedAt: ctx.now - 1500,
    endsAt: ctx.now + 20_000,
    route: ['T20', 'T20', 'D10'],
    aim: fieldCentre(20, 3),
    steady: false,
    ...o,
  };
}

export const fixtures: Fixtures<DartsTypes> = {
  intro: {
    title: 'Intro (301)',
    view: (ctx) => ({
      screen: 'intro',
      key: 'intro',
      endsAt: ctx.now + 12_000,
      mode: '301',
      rounds: 8,
      doubleOut: true,
      order: pids(ctx),
    }),
  },
  aim: {
    title: 'First dart: the target ring on T20',
    view: (ctx) => {
      const tn = turn(ctx, []);
      return view(ctx, { turn: tn });
    },
  },
  aimTwoIn: {
    title: 'Third dart, two in the board, checkout route',
    players: 6,
    view: (ctx) => {
      const p = pids(ctx)[0];
      const hits = [dart(p, 0, 20, 3), dart(p, 1, 20, 3, {}, [3, 1])];
      return view(ctx, { turn: turn(ctx, hits, { route: ['D10'] }), board: hits });
    },
  },
  oneEighty: {
    title: '180! (third dart lands, the crowd goes wild)',
    players: 8,
    view: (ctx) => {
      const p = pids(ctx)[0];
      const a = dart(p, 0, 20, 3, {}, [-3, 1]);
      const b = dart(p, 1, 20, 3, {}, [3, 0]);
      const before = view(ctx, { turn: turn(ctx, [a, b]), board: [a, b] });
      const c = dart(p, 2, 20, 3, { effect: 'oneEighty', turnScore: 180 }, [0, -1]);
      return [
        before,
        view(ctx, { phase: 'fly', turn: flying(before, c), last: c, board: [a, b, c] }),
      ];
    },
  },
  bullseye: {
    title: 'Bullseye (first dart)',
    view: (ctx) => {
      const p = pids(ctx)[0];
      const before = view(ctx, { turn: turn(ctx, []) });
      const d = dart(p, 0, 25, 2, { effect: 'bullseye', turnScore: 50 });
      return [before, view(ctx, { phase: 'fly', turn: flying(before, d), last: d, board: [d] })];
    },
  },
  checkout: {
    title: 'Game shot (x01, double out)',
    players: 3,
    view: (ctx) => {
      const p = pids(ctx)[0];
      const a = dart(p, 0, 20, 1);
      const before = view(ctx, {
        doubleOut: true,
        turn: turn(ctx, [a], { route: ['D16'] }),
        board: [a],
      });
      const b = dart(p, 1, 16, 2, { effect: 'checkout', out: true, turnScore: 52 });
      return [
        before,
        view(ctx, {
          phase: 'fly',
          doubleOut: true,
          turn: flying(before, b),
          last: b,
          board: [a, b],
        }),
      ];
    },
  },
  bust: {
    title: 'Bust',
    view: (ctx) => {
      const p = pids(ctx)[0];
      const a = dart(p, 0, 19, 3);
      const before = view(ctx, {
        turn: turn(ctx, [a], { startScore: 40, route: ['D20'] }),
        board: [a],
      });
      const b = dart(p, 1, 20, 1, { effect: 'bust', bust: true });
      return [before, view(ctx, { phase: 'fly', turn: flying(before, b), last: b, board: [a, b] })];
    },
  },
  miss: {
    title: 'Off the board',
    view: (ctx) => {
      const p = pids(ctx)[0];
      const before = view(ctx, { turn: turn(ctx, []) });
      const d = {
        ...dart(p, 0, 20, 2, { effect: 'miss', at: [40, 240] }),
        hit: { n: 0, m: 0 as const, pts: 0 },
      };
      return [before, view(ctx, { phase: 'fly', turn: flying(before, d), last: d, board: [d] })];
    },
  },
  turnEnd: {
    title: 'Turn over: 100 on the banner',
    players: 5,
    view: (ctx) => {
      const p = pids(ctx)[0];
      const hits = [dart(p, 0, 20, 3), dart(p, 1, 20, 1), dart(p, 2, 20, 1, {}, [4, -8])];
      return view(ctx, { phase: 'turnEnd', last: hits[2], board: hits });
    },
  },
  doneScore: {
    title: 'Game over (points hunt, 8 players)',
    players: 8,
    view: (ctx) => view(ctx, { phase: 'done', mode: 'score', round: 7 }),
  },
  doneX01: {
    title: 'Game over (301, one checked out)',
    players: 4,
    view: (ctx) => {
      const v = view(ctx, { phase: 'done', round: 7 });
      v.rows[1] = { ...v.rows[1], score: 0, out: 21 };
      return v;
    },
  },
};
