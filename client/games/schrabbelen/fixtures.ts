/** Sample TV and phone screens for /preview.html?game=schrabbelen (see client/js/preview/fixture.js). */
import type { Fixtures, PhoneFixtures, PreviewCtx } from '/js/preview/fixture.js';
import { points, SIZE } from '/shared/games/schrabbelen.js';
import type {
  Cell,
  LogEntry,
  Review,
  SchrabbelenTypes,
  Table,
  Tile,
} from '/shared/games/schrabbelen.js';

const at = (x: number, y: number) => y * SIZE + x;

/** A board with a few German words, laid by the players in turn. */
function midBoard(ctx: PreviewCtx): (Cell | null)[] {
  const b: (Cell | null)[] = Array(SIZE * SIZE).fill(null);
  const words: [string, number, number, 0 | 1][] = [
    ['HAUS', 5, 7, 0],
    ['BAUM', 6, 6, 1],
    ['SONNE', 8, 7, 1],
    ['ENTE', 8, 11, 0],
    ['TIER', 10, 11, 1],
    ['QUALM', 2, 9, 0],
  ];
  words.forEach(([w, x, y, down], n) => {
    const pid = ctx.players[n % ctx.players.length].id;
    [...w].forEach((l, i) => {
      const cx = down ? x : x + i;
      const cy = down ? y + i : y;
      if (!b[at(cx, cy)]) b[at(cx, cy)] = { l, v: points('de', l), pid };
    });
  });
  // a blank as the U of QUALM
  b[at(3, 9)] = { l: 'U', v: 0, b: true, pid: ctx.players[0].id };
  return b;
}

const log = (ctx: PreviewCtx): LogEntry[] => {
  const p = (i: number) => ctx.players[i % ctx.players.length].id;
  return [
    { n: 6, pid: p(1), kind: 'play', words: ['QUALM'], score: 22, rejected: ['QUÄLM'] },
    { n: 5, pid: p(0), kind: 'play', words: ['TIER'], score: 8 },
    { n: 4, pid: p(3), kind: 'swap', words: [], score: 0, swapped: 4 },
    { n: 3, pid: p(2), kind: 'play', words: ['ENTE'], score: 6 },
    { n: 2, pid: p(1), kind: 'play', words: ['SONNE'], score: 14 },
    { n: 1, pid: p(0), kind: 'timeout', words: [], score: 0 },
  ];
};

function table(ctx: PreviewCtx, over: Partial<Table> = {}): Table {
  const order = ctx.players.map((p) => p.id);
  return {
    board: midBoard(ctx),
    letters: 'de',
    order,
    scores: Object.fromEntries(order.map((p, i) => [p, [34, 52, 18, 41, 27, 9][i % 6]])),
    racks: Object.fromEntries(order.map((p) => [p, 7])),
    turn: order[1 % order.length],
    turnEndsAt: ctx.now + 84_000,
    turnLeft: 84_000,
    round: 3,
    rounds: 8,
    bag: 61,
    review: null,
    last: [at(2, 9), at(3, 9), at(4, 9), at(5, 9), at(6, 9)],
    log: log(ctx),
    ai: { check: true, overrule: true },
    final: null,
    ...over,
  };
}

/** "REDE" down from x 11, y 8 to the E of ENTE – plus a made-up second word for the layout. */
function review(ctx: PreviewCtx, over: Partial<Review> = {}): Review {
  const order = ctx.players.map((p) => p.id);
  const pid = order[1 % order.length];
  return {
    pid,
    stage: 'doubt',
    tiles: [
      { x: 11, y: 8, l: 'R', v: 1 },
      { x: 11, y: 9, l: 'E', v: 1 },
      { x: 11, y: 10, l: 'D', v: 1 },
    ],
    words: [
      {
        w: 'REDE',
        at: [at(11, 8), at(11, 9), at(11, 10), at(11, 11)],
        score: 8,
        flags: 0,
        ai: null,
        ok: null,
      },
      { w: 'ZWORFEL', at: [], score: 19, flags: 0, ai: null, ok: null },
    ],
    score: 27,
    bingo: false,
    voters: order.filter((p) => p !== pid),
    done: order.filter((p) => p !== pid).slice(0, 1),
    endsAt: ctx.now + 9_000,
    accepted: null,
    ...over,
  };
}

const doubted = (ctx: PreviewCtx, over: Partial<Review>) =>
  review(ctx, {
    words: [
      { ...review(ctx).words[0], flags: 0 },
      { ...review(ctx).words[1], flags: 2 },
    ],
    ...over,
  });

const aiSaid = (ctx: PreviewCtx, over: Partial<Review>) =>
  doubted(ctx, {
    words: [
      { ...review(ctx).words[0] },
      {
        ...review(ctx).words[1],
        flags: 2,
        ai: { valid: false, note: 'kein deutsches Wort' },
      },
    ],
    ...over,
  });

const frozen = { turnEndsAt: 0, turnLeft: 61_000 };

export const fixtures: Fixtures<SchrabbelenTypes> = {
  intro: {
    title: 'Intro (AI with overrule)',
    view: (ctx) => ({
      screen: 'intro',
      key: 'intro',
      endsAt: ctx.now + 15_000,
      order: ctx.players.map((p) => p.id),
      letters: 'de',
      rounds: 8,
      ai: { check: true, overrule: true },
    }),
  },
  empty: {
    title: 'The first turn (empty board)',
    players: 2,
    view: (ctx) => ({
      screen: 'play',
      key: 'play',
      ...table(ctx, {
        board: Array(SIZE * SIZE).fill(null),
        last: [],
        log: [],
        round: 1,
        bag: 86,
      }),
    }),
  },
  play: {
    title: 'Mid game, a player lays out tiles (draft)',
    view: (ctx) => ({ screen: 'play', key: 'play', ...table(ctx) }),
    events: (ctx) => [
      {
        e: 'draft',
        pid: ctx.players[1 % ctx.players.length].id,
        tiles: [
          { x: 9, y: 10, l: 'O' },
          { x: 9, y: 12, l: 'R' },
        ],
      },
    ],
  },
  doubt: {
    title: 'Review: the others may doubt the words',
    view: (ctx) => ({
      screen: 'play',
      key: 'play',
      ...table(ctx, { ...frozen, review: review(ctx) }),
    }),
  },
  ai: {
    title: 'Review: the AI checks a doubted word',
    view: (ctx) => ({
      screen: 'play',
      key: 'play',
      ...table(ctx, { ...frozen, review: doubted(ctx, { stage: 'ai', endsAt: ctx.now + 20_000 }) }),
    }),
  },
  vote: {
    title: 'Review: vote with the AI as a suggestion',
    view: (ctx) => ({
      screen: 'play',
      key: 'play',
      ...table(ctx, { ...frozen, review: aiSaid(ctx, { stage: 'vote', done: [] }) }),
    }),
  },
  rejected: {
    title: 'Review result: one word thrown out',
    view: (ctx) => {
      const r = aiSaid(ctx, { stage: 'result', accepted: false });
      r.words[0].ok = null;
      r.words[1].ok = false;
      return { screen: 'play', key: 'play', ...table(ctx, { ...frozen, review: r }) };
    },
  },
  final: {
    title: 'Game over: the final count',
    max: 6,
    view: (ctx) => {
      const order = ctx.players.map((p) => p.id);
      return {
        screen: 'play',
        key: 'play',
        ...table(ctx, {
          bag: 0,
          turnEndsAt: 0,
          racks: Object.fromEntries(order.map((p, i) => [p, i === 0 ? 0 : 3])),
          final: order.map((pid, i) => ({
            pid,
            left: i === 0 ? 0 : 4 + i,
            bonus: i === 0 ? (order.length - 1) * 5 : 0,
            score: [134, 152, 98, 141, 87, 69][i % 6],
          })),
        }),
      };
    },
  },
};

const rack: Tile[] = [
  { id: 1, l: 'E', v: 1 },
  { id: 2, l: 'R', v: 1 },
  { id: 3, l: 'Ö', v: 8 },
  { id: 4, l: '', v: 0 },
  { id: 5, l: 'N', v: 1 },
  { id: 6, l: 'T', v: 1 },
  { id: 7, l: 'Z', v: 3 },
];

const phoneView = (ctx: PreviewCtx, me: number, over: Partial<Table> = {}, voted = false) => ({
  screen: 'play' as const,
  key: 'play',
  ...table(ctx, over),
  me: ctx.players[me].id,
  rack,
  canSwap: true,
  voted,
});

export const phone: PhoneFixtures<SchrabbelenTypes> = {
  intro: {
    title: 'Intro',
    view: (ctx) => ({
      screen: 'intro',
      key: 'intro',
      endsAt: ctx.now + 15_000,
      order: ctx.players.map((p) => p.id),
      letters: 'de',
      rounds: 8,
      ai: { check: true, overrule: false },
    }),
  },
  turn: {
    title: 'Your turn',
    me: 1,
    min: 2,
    view: (ctx) => phoneView(ctx, 1),
  },
  wait: {
    title: 'Somebody else lays',
    view: (ctx) => phoneView(ctx, 0),
  },
  doubt: {
    title: 'Doubting the words of a play',
    view: (ctx) => phoneView(ctx, 0, { ...frozen, review: review(ctx, { done: [] }) }),
  },
  vote: {
    title: 'Overrule vote (AI pre-selected)',
    view: (ctx) =>
      phoneView(ctx, 0, { ...frozen, review: aiSaid(ctx, { stage: 'vote', done: [] }) }),
  },
  reviewing: {
    title: 'Your words under review',
    me: 1,
    min: 2,
    view: (ctx) => phoneView(ctx, 1, { ...frozen, review: doubted(ctx, { done: [] }) }),
  },
  sent: {
    title: 'Doubt sent, waiting',
    view: (ctx) => phoneView(ctx, 0, { ...frozen, review: review(ctx) }, true),
  },
};
