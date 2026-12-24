/** Sample TV and phone screens for /preview.html?game=blast (see client/js/preview/fixture.ts). */
import type { Fixtures, PhoneFixtures, PreviewCtx } from '/js/preview/fixture.js';
import {
  buildArena,
  encodeTiles,
  itemCode,
  spawns,
  ARENA_NAMES,
  CRATE,
  F_ALIVE,
  F_BUBBLE,
  F_GHOST,
  F_GIFT,
  F_MOVING,
  FLOOR,
  ITEMS,
  LAYOUTS,
  type ArenaInfo,
  type ArenaTick,
  type BlastHostEvent,
  type BlastHostView,
  type BlastPlayerEvent,
  type BlastPlayerView,
  type BlastTypes,
  type Kit,
  type Layout,
  type MapKind,
  type PlayerRow,
} from '/shared/games/blast.js';

type Play = Extract<BlastHostView, { screen: 'play' }>;

/** An arena from a fixed seed with a few crates already blown away and items lying around. */
function arena(
  id: number,
  layout: Layout,
  order: string[],
  over = false,
  map: MapKind = 'classic',
): ArenaInfo {
  const m = buildArena(11 + id, layout, undefined, map);
  const { w, h } = LAYOUTS[layout];
  let n = 0;
  for (let i = 0; i < m.tiles.length; i++) {
    if (m.tiles[i] !== CRATE) continue;
    if (n % 5 === 0) m.tiles[i] = FLOOR;
    else if (n % 17 === 0) m.tiles[i] = itemCode(ITEMS[(n / 17) % ITEMS.length]);
    n++;
  }
  const places: Record<string, number> = {};
  if (order.length > 2) places[order[order.length - 1]] = order.length;
  if (over) order.slice(1).forEach((pid, i) => (places[pid] = i + 2));
  return {
    id,
    name: ARENA_NAMES[id],
    layout,
    map,
    w,
    h,
    tiles: encodeTiles(m.tiles),
    feats: encodeTiles(m.feats),
    order,
    places,
    over,
    winners: over ? [order[0]] : [],
    suddenOn: false,
  };
}

function play(ctx: PreviewCtx, arenas: ArenaInfo[], v: Partial<Play> = {}): Play {
  const scores = Object.fromEntries(ctx.players.map((p, i) => [p.id, (i * 7) % 13]));
  return {
    screen: 'play',
    key: 'r2',
    round: 2,
    rounds: 5,
    final: false,
    arenas,
    goAt: ctx.now - 5000,
    endsAt: ctx.now + 95_000,
    suddenAt: ctx.now + 35_000,
    scores,
    teams: [],
    watching: [],
    ...v,
  };
}

/** Everybody near their spawn, one ghost, some bombs and a flame cross. */
function tick(a: ArenaInfo): ArenaTick {
  const sp = spawns(a.layout);
  const p: PlayerRow[] = a.order.map((pid, i) => {
    const [x, y] = sp[i % sp.length];
    const out = a.places[pid] !== undefined && !a.winners.includes(pid);
    const dx = i % 2 ? 0.4 : 0;
    return [
      Math.round((x + dx) * 100),
      y * 100,
      i % 4,
      out ? F_GHOST | F_GIFT : F_ALIVE | (i === 1 ? F_BUBBLE : 0) | (i % 3 === 2 ? F_MOVING : 0),
      // (a still picture: nobody on their way)
      0,
      0,
    ];
  });
  const [x0, y0] = sp[0];
  const cx = Math.floor(a.w / 2) | 1,
    cy = Math.floor(a.h / 2) | 1;
  return {
    a: a.id,
    p,
    b: [
      [1, (x0 + 1) * 100, y0 * 100, 2, 18, 0],
      [2, (cx + 2) * 100, cy * 100, 3, 4, 0],
    ],
    f: [
      [cy * a.w + cx, 4],
      [cy * a.w + cx - 1, 1],
      [cy * a.w + cx + 1, 1],
      [(cy - 1) * a.w + cx, 2],
      [(cy + 1) * a.w + cx, 2],
    ],
    d: [],
  };
}

const ticks = (v: Play): BlastHostEvent[] => [{ e: 'tick', t: v.arenas.map(tick) }];

const pids = (ctx: PreviewCtx) => ctx.players.map((p) => p.id);
const halves = (ctx: PreviewCtx) => {
  const all = pids(ctx);
  return [all.filter((_, i) => i % 2 === 0), all.filter((_, i) => i % 2 === 1)];
};

export const fixtures: Fixtures<BlastTypes> = {
  intro: {
    title: 'Intro (two arenas, ladder, final)',
    players: 12,
    min: 1,
    max: 16,
    view: (ctx) => ({
      screen: 'intro',
      key: 'intro',
      endsAt: ctx.now + 15_000,
      rounds: 5,
      arenas: 2,
      items: [...ITEMS],
      teams: false,
      mix: 'ladder',
      final: true,
      ghosts: true,
      map: 'mix',
    }),
  },
  small: {
    title: 'One small arena (≤ 4 players)',
    players: 4,
    min: 2,
    max: 4,
    view: (ctx) => play(ctx, [arena(0, 'small', pids(ctx))]),
    // labels rise over the arena: an item, a curse, a chain
    events: (ctx) => [
      ...ticks(play(ctx, [arena(0, 'small', pids(ctx))])),
      { e: 'pickup', a: 0, pid: ctx.players[0].id, kind: 'range', x: 3, y: 1 },
      { e: 'pickup', a: 0, pid: ctx.players[1].id, kind: 'mystery', x: 9, y: 7, curse: 'slow' },
      { e: 'chain', a: 0, pid: ctx.players[0].id, n: 3 },
      { e: 'sudden', a: 0 },
    ],
  },
  wide: {
    title: 'One wide arena (5–8 players)',
    players: 8,
    min: 5,
    max: 8,
    view: (ctx) => play(ctx, [arena(0, 'wide', pids(ctx))]),
    events: (ctx) => ticks(play(ctx, [arena(0, 'wide', pids(ctx))])),
    // emotes pop up over the heads (and over a ghost)
    emotes: (ctx) => [
      { pid: ctx.players[0].id, emote: { id: 'e1', type: 'emoji', value: '😂', emotion: null } },
      {
        pid: ctx.players[ctx.players.length - 1].id,
        emote: { id: 'e2', type: 'emoji', value: '😱', emotion: null },
      },
    ],
  },
  two: {
    title: 'Two arenas side by side (9–16 players), sudden death',
    players: 16,
    min: 9,
    max: 16,
    view: (ctx) => {
      const [a, b] = halves(ctx);
      return play(ctx, [arena(0, 'square', a), arena(1, 'square', b)], {
        suddenAt: ctx.now - 2000,
      });
    },
    events: (ctx) => {
      const [a, b] = halves(ctx);
      return ticks(play(ctx, [arena(0, 'square', a), arena(1, 'square', b)]));
    },
  },
  industry: {
    title: 'Factory map: conveyor belts',
    players: 4,
    min: 2,
    max: 4,
    view: (ctx) => play(ctx, [arena(0, 'small', pids(ctx), false, 'industry')]),
    events: (ctx) => ticks(play(ctx, [arena(0, 'small', pids(ctx), false, 'industry')])),
  },
  future: {
    title: 'Space station map: teleporters',
    players: 6,
    min: 5,
    max: 8,
    view: (ctx) => play(ctx, [arena(0, 'wide', pids(ctx), false, 'future')]),
    events: (ctx) => {
      const v = play(ctx, [arena(0, 'wide', pids(ctx), false, 'future')]);
      return [...ticks(v), { e: 'warp', a: 0, pid: ctx.players[0].id, from: [5, 5], to: [25, 13] }];
    },
  },
  volcano: {
    title: 'Volcano map: lava pits, a nuke goes off',
    players: 16,
    min: 9,
    max: 16,
    view: (ctx) => {
      const [a, b] = halves(ctx);
      return play(ctx, [
        arena(0, 'square', a, false, 'volcano'),
        arena(1, 'square', b, false, 'volcano'),
      ]);
    },
    events: (ctx) => {
      const [a, b] = halves(ctx);
      const v = play(ctx, [
        arena(0, 'square', a, false, 'volcano'),
        arena(1, 'square', b, false, 'volcano'),
      ]);
      return [...ticks(v), { e: 'boom', a: 1, x: 9, y: 9, n: 1, nuke: true, range: 4 }];
    },
  },
  waiting: {
    title: 'Arena A decided, waiting for arena B',
    players: 12,
    min: 9,
    max: 16,
    view: (ctx) => {
      const [a, b] = halves(ctx);
      return play(ctx, [arena(0, 'square', a, true), arena(1, 'square', b)]);
    },
    events: (ctx) => {
      const [a, b] = halves(ctx);
      return ticks(play(ctx, [arena(0, 'square', a, true), arena(1, 'square', b)]));
    },
  },
  break: {
    title: 'Between the rounds: results, ladder, next the final',
    players: 14,
    min: 4,
    max: 16,
    view: (ctx) => {
      const [a, b] = halves(ctx);
      const res = (g: string[], arena: number) =>
        g.map((pid, i) => ({
          pid,
          arena,
          place: i + 1,
          pts: ([5, 3, 2, 1][i] ?? 0) + (i % 3 === 0 ? 1 : 0),
          kills: i % 3 === 0 ? 1 : 0,
        }));
      const results = [...res(a, 0), ...res(b, 1)];
      const totals = Object.fromEntries(pids(ctx).map((pid, i) => [pid, 20 - i]));
      return {
        screen: 'break',
        key: 'b4',
        round: 4,
        rounds: 5,
        endsAt: ctx.now + 9000,
        results,
        totals,
        up: b.slice(0, 2),
        down: a.slice(-2),
        next: 'final',
        finalists: [...a.slice(0, 4), ...b.slice(0, 4)],
        teams: [],
        arenas: 2,
      };
    },
  },
};

/** The phone's tick of its arena – `me` stands at (x, y). */
function phoneTick(a: ArenaInfo, x?: number, y?: number): BlastPlayerEvent {
  const t = tick(a);
  if (x !== undefined && y !== undefined) t.p[0] = [x * 100, y * 100, 0, F_ALIVE | F_MOVING, 0, 0];
  return { e: 'tick', ...t };
}

type Pad = Extract<BlastPlayerView, { screen: 'play' }>;

const KIT: Kit = {
  bombs: 3,
  range: 4,
  speed: 2,
  boots: true,
  fuse: true,
  pierce: false,
  bubble: true,
  nuke: true,
};

/** My pad (I am player 0) in arena A of two. */
function pad(ctx: PreviewCtx, v: Partial<Pad> = {}): Pad {
  const a = arena(0, 'square', pids(ctx));
  return {
    screen: 'play',
    key: 'r2',
    me: ctx.players[0].id,
    arena: 0,
    arenaName: a.name,
    arenas: 2,
    round: 2,
    rounds: 5,
    final: false,
    layout: a.layout,
    map: a.map,
    w: a.w,
    h: a.h,
    tiles: a.tiles,
    feats: a.feats,
    order: a.order,
    goAt: ctx.now - 5000,
    endsAt: ctx.now + 95_000,
    suddenAt: ctx.now + 35_000,
    alive: true,
    ghost: false,
    gift: false,
    kit: KIT,
    curse: null,
    curseUntil: 0,
    team: null,
    over: false,
    place: null,
    by: null,
    ...v,
  };
}

const top = (ctx: PreviewCtx) =>
  ctx.players.slice(0, 8).map((p, i) => ({ pid: p.id, score: 21 - i * 2, rank: i + 1 }));

export const phone: PhoneFixtures<BlastTypes> = {
  intro: { title: 'Intro (ghosts)', view: () => ({ screen: 'intro', key: 'intro', ghosts: true }) },
  countdown: {
    title: 'Countdown',
    view: (ctx) => pad(ctx, { goAt: ctx.now + 2500, kit: { ...KIT, fuse: false } }),
  },
  play: {
    title: 'Playing: a full kit, cursed, sudden death',
    view: (ctx) =>
      pad(ctx, { curse: 'reverse', curseUntil: ctx.now + 8000, suddenAt: ctx.now - 1 }),
    events: (ctx) => [phoneTick(arena(0, 'square', pids(ctx))), { e: 'pickup', kind: 'speed' }],
  },
  wide: {
    title: 'Playing in the middle of the wide arena (no TV: the arena is on the phone)',
    players: 8,
    min: 5,
    max: 8,
    view: (ctx) => {
      const a = arena(0, 'wide', pids(ctx), false, 'industry');
      return pad(ctx, {
        arenas: 1,
        layout: a.layout,
        map: a.map,
        w: a.w,
        h: a.h,
        tiles: a.tiles,
        feats: a.feats,
        kit: { ...KIT, fuse: false },
      });
    },
    events: (ctx) => [phoneTick(arena(0, 'wide', pids(ctx), false, 'industry'), 17, 9)],
  },
  ghost: {
    title: 'Out: the ghost with a gift',
    view: (ctx) =>
      pad(ctx, { alive: false, ghost: true, gift: true, place: 4, by: ctx.players[1].id }),
    events: (ctx) => [
      phoneTick(arena(0, 'square', pids(ctx))),
      { e: 'out', by: ctx.players[1].id, how: 'flame' },
    ],
  },
  out: {
    title: 'Out (no ghosts, fell into lava), the arena goes on',
    view: (ctx) => pad(ctx, { alive: false, place: 3 }),
    events: () => [{ e: 'out', by: null, how: 'lava' }],
  },
  won: {
    title: 'Arena won',
    view: (ctx) => pad(ctx, { over: true, place: 1 }),
    events: (ctx) => [{ e: 'kill', pid: ctx.players[2].id }],
  },
  watch: {
    title: 'The final without me',
    view: () => ({ screen: 'watch', key: 'w', round: 5, rounds: 5, reason: 'final' }),
  },
  break: {
    title: 'Between the rounds: up into arena A',
    view: (ctx) => ({
      screen: 'break',
      key: 'b2',
      place: 2,
      pts: 6,
      total: 21,
      rank: 3,
      move: 'up',
      next: 'round',
      finalist: false,
      top: top(ctx),
    }),
  },
  finalist: {
    title: 'Won the round, into the final',
    view: (ctx) => ({
      screen: 'break',
      key: 'b4',
      place: 1,
      pts: 10,
      total: 40,
      rank: 1,
      move: null,
      next: 'final',
      finalist: true,
      top: top(ctx),
    }),
  },
};
