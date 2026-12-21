/** Sample TV screens for /preview.html?game=ludo (see client/js/preview/fixture.ts). */
import type { Fixtures, PreviewCtx } from '/js/preview/fixture.js';
import {
  HOME,
  seatsFor,
  tableSizes,
  type LudoBoard,
  type LudoTypes,
  type Seat,
} from '/shared/games/ludo.js';

/** Sample positions per seat: some in the house, some on the way, some home. */
const SAMPLE: number[][] = [
  [HOME, 3, 17, 41],
  [HOME, HOME, 0, 25],
  [HOME, 9, 38, 43],
  [HOME, HOME, HOME, 12],
];

function board(id: number, pids: string[], ctx: PreviewCtx, v: Partial<LudoBoard> = {}): LudoBoard {
  const used = seatsFor(pids.length);
  const seats: (string | null)[] = [null, null, null, null];
  used.forEach((s, i) => (seats[s] = pids[i]));
  return {
    id,
    seats,
    pieces: seats.map((p, s) => (p ? [...SAMPLE[s]] : [])),
    turn: used[1 % used.length],
    die: 4,
    rolls: 7,
    phase: 'move',
    tries: 1,
    endsAt: ctx.now + 12_000,
    last: {
      seat: used[0],
      piece: 2,
      from: 13,
      to: 17,
      captured: { seat: used[1] as Seat, piece: 0, at: 17 },
    },
    places: [],
    over: false,
    ...v,
  };
}

/** The players split into tables like the server does. */
function tables(ctx: PreviewCtx): string[][] {
  const ids = ctx.players.map((p) => p.id);
  let at = 0;
  return tableSizes(ids.length).map((n) => ids.slice(at, (at += n)));
}

export const fixtures: Fixtures<LudoTypes> = {
  intro: {
    title: 'Intro (seats drawn, two tables from five players)',
    players: 7,
    min: 2,
    max: 8,
    view: (ctx) => ({
      screen: 'intro',
      key: 'intro',
      endsAt: ctx.now + 12_000,
      mustCapture: true,
      until: 'first',
      tables: tables(ctx).map((t) => {
        const s: (string | null)[] = [null, null, null, null];
        seatsFor(t.length).forEach((x, i) => (s[x] = t[i]));
        return s;
      }),
    }),
  },
  one: {
    title: 'One board (2–4 players), a piece just knocked out',
    players: 4,
    min: 2,
    max: 4,
    view: (ctx) => ({
      screen: 'play',
      key: 'play',
      done: false,
      boards: [board(0, tables(ctx)[0], ctx)],
    }),
  },
  roll: {
    title: 'One board, three tries to roll a six',
    players: 3,
    min: 2,
    max: 4,
    view: (ctx) => ({
      screen: 'play',
      key: 'play',
      done: false,
      boards: [board(0, tables(ctx)[0], ctx, { phase: 'roll', die: null, tries: 3, last: null })],
    }),
  },
  two: {
    title: 'Two boards side by side (5–8 players)',
    players: 8,
    min: 5,
    max: 8,
    view: (ctx) => {
      const [a, b] = tables(ctx);
      return {
        screen: 'play',
        key: 'play',
        done: false,
        boards: [board(0, a, ctx), board(1, b, ctx, { phase: 'roll', die: 6, turn: 0 })],
      };
    },
  },
  waiting: {
    title: 'Table 1 decided, table 2 still playing',
    players: 6,
    min: 5,
    max: 8,
    view: (ctx) => {
      const [a, b] = tables(ctx);
      return {
        screen: 'play',
        key: 'play',
        done: false,
        boards: [board(0, a, ctx, { over: true, places: [a[0]], phase: 'wait' }), board(1, b, ctx)],
      };
    },
  },
};
