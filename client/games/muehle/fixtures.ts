/** Sample TV and phone screens for /preview.html?game=muehle (see client/js/preview/fixture.js). */
import type { Fixtures, PhoneFixtures, PreviewCtx } from '/js/preview/fixture.js';
import type { MuehleBoard, MuehleTypes, Side } from '/shared/games/muehle.js';

const W = 0 as Side;
const B = 1 as Side;
const _ = null;

/** the middle of a game: both sides moving, a mill just closed by white */
const midCells = [W, W, W, _, B, _, B, _, _, B, _, W, _, _, B, _, W, _, _, _, B, _, _, W];
/** placing: a few stones down */
const placeCells = [W, _, _, _, B, _, _, _, _, B, _, W, _, _, _, _, _, _, _, _, _, _, _, _];

const board = (ctx: PreviewCtx, id: number, over: Partial<MuehleBoard> = {}): MuehleBoard => ({
  id,
  pids: [ctx.players[id * 2].id, ctx.players[id * 2 + 1].id],
  cells: midCells,
  hand: [0, 0],
  turn: 0,
  removing: false,
  flying: false,
  last: { from: 3, to: 2, removed: null },
  mill: [],
  endsAt: ctx.now + 25_000,
  quiet: 4,
  result: null,
  ...over,
});

const placing = (ctx: PreviewCtx, id: number) =>
  board(ctx, id, {
    cells: placeCells,
    hand: [7, 7],
    turn: 0,
    last: { from: null, to: 9, removed: null },
  });

const milled = (ctx: PreviewCtx, id: number) =>
  board(ctx, id, { removing: true, mill: [0, 1, 2], turn: 0 });

const won = (ctx: PreviewCtx, id: number) =>
  board(ctx, id, {
    cells: midCells
      .map((c) => (c === B ? (null as Side | null) : c))
      .map((c, i) => (i === 4 || i === 9 ? B : c)),
    last: { from: 12, to: 11, removed: 14 },
    result: { winner: 0, reason: 'pieces' },
  });

export const fixtures: Fixtures<MuehleTypes> = {
  intro: {
    title: 'Intro (2 pairs, 1 on the bench)',
    players: 5,
    min: 2,
    view: (ctx) => ({
      screen: 'intro',
      key: 'intro',
      endsAt: ctx.now + 12_000,
      pairs: [
        [ctx.players[0].id, ctx.players[1].id],
        ...(ctx.players.length >= 4
          ? [[ctx.players[2].id, ctx.players[3].id] as [string, string]]
          : []),
      ],
      bench: ctx.players.slice(4).map((p) => p.id),
      flying: true,
    }),
  },
  one: {
    title: 'One board, placing',
    players: 2,
    min: 2,
    view: (ctx) => ({
      screen: 'play',
      key: 'play',
      boards: [placing(ctx, 0)],
      bench: [],
      done: false,
    }),
  },
  two: {
    title: 'Two boards: a mill (taking a stone) and a game over',
    players: 5,
    min: 4,
    view: (ctx) => ({
      screen: 'play',
      key: 'play',
      boards: [milled(ctx, 0), won(ctx, 1)],
      bench: ctx.players.slice(4).map((p) => p.id),
      done: false,
    }),
  },
  quiet: {
    title: 'Quiet moves almost at the limit',
    players: 2,
    min: 2,
    view: (ctx) => ({
      screen: 'play',
      key: 'play',
      boards: [board(ctx, 0, { quiet: 44, turn: 1, flying: true })],
      bench: [],
      done: false,
    }),
  },
  done: {
    title: 'All boards over',
    players: 4,
    min: 4,
    view: (ctx) => ({
      screen: 'play',
      key: 'play',
      boards: [won(ctx, 0), board(ctx, 1, { result: { winner: null, reason: 'repeat' } })],
      bench: [],
      done: true,
    }),
  },
};

export const phone: PhoneFixtures<MuehleTypes> = {
  intro: {
    title: 'Intro',
    min: 2,
    view: (ctx) => ({
      screen: 'intro',
      key: 'intro',
      side: 0,
      opponent: ctx.players[1].id,
      flying: true,
    }),
  },
  place: {
    title: 'Placing a stone',
    min: 2,
    view: (ctx) => ({
      screen: 'play',
      key: 'play',
      board: placing(ctx, 0),
      me: 0,
      act: { kind: 'place', to: placeCells.flatMap((c, i) => (c === null ? [i] : [])) },
    }),
  },
  move: {
    title: 'Moving a stone',
    min: 2,
    view: (ctx) => ({
      screen: 'play',
      key: 'play',
      board: board(ctx, 0),
      me: 0,
      act: { kind: 'move', fly: false, moves: { '11': [10, 12], '16': [17, 23], '23': [22] } },
    }),
  },
  remove: {
    title: 'Mill: taking a stone',
    min: 2,
    view: (ctx) => ({
      screen: 'play',
      key: 'play',
      board: milled(ctx, 0),
      me: 0,
      act: { kind: 'remove', from: [4, 6, 9, 14, 20] },
    }),
  },
  wait: {
    title: 'Waiting for the other side',
    min: 2,
    me: 1,
    view: (ctx) => ({ screen: 'play', key: 'play', board: board(ctx, 0), me: 1, act: null }),
  },
  won: {
    title: 'Game over: won',
    min: 2,
    view: (ctx) => ({ screen: 'play', key: 'play', board: won(ctx, 0), me: 0, act: null }),
  },
  bench: {
    title: 'On the bench',
    view: () => ({ screen: 'bench', key: 'bench' }),
  },
};
