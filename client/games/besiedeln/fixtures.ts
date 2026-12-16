/** Sample TV and phone screens for /preview.html?game=besiedeln (see client/js/preview/fixture.js). */
import type { Fixtures, PhoneFixtures, PreviewCtx } from '/js/preview/fixture.js';
import type { GamePart } from '/shared/protocol.js';
import {
  BANK_RATE,
  PIECES,
  RES,
  SEAT_COLORS,
  YIELD,
  bagOf,
  graphOf,
  isLarge,
  layoutFor,
  makeBoard,
  pips,
  seeded,
  type Bag,
  type BesiedelnTypes,
  type Can,
  type DevCard,
  type Gain,
  type LogEntry,
  type MapKind,
  type Res,
  type SeatInfo,
  type Table,
  type TurnInfo,
  type World,
} from '/shared/games/besiedeln.js';

interface Setup {
  /** settlements per seat (the first `cities` of them are cities) */
  per?: number;
  cities?: number;
  /** road pieces per building */
  roads?: number;
  kind?: MapKind;
  world?: World;
  turn?: Partial<TurnInfo>;
  offer?: Table['offer'];
  winner?: number | null;
}

/** A game in progress: buildings by the distance rule on the best corners, roads leading away. */
function table(ctx: PreviewCtx, s: Setup = {}): Table {
  const n = ctx.players.length;
  const { per = 2, cities = 0, roads = 1, kind = 'classic' } = s;
  const rnd = seeded(11 + n);
  const board = makeBoard(n, kind, seeded(5 + n));
  const g = graphOf(board.hexes);
  const vb = g.vx.map(() => -1);
  const rd = g.eV.map(() => -1);
  const value = (v: number) => g.vHex[v].reduce((a, h) => a + pips(board.hexes[h].n), 0);
  const free = (v: number) => vb[v] < 0 && g.vAdj[v].every((w) => vb[w] < 0);
  const order = g.vx.map((_, v) => v).sort((a, b) => value(b) - value(a) || a - b);
  const placed: number[][] = Array.from({ length: n }, () => []);
  const roadLen = Array<number>(n).fill(0);
  for (let k = 0; k < per; k++)
    for (let seat = 0; seat < n; seat++) {
      const v = order.find(free);
      if (v === undefined) continue;
      vb[v] = seat * 2 + (k < cities ? 1 : 0);
      placed[seat].push(v);
      // a road away from it (and on, now and then turning)
      let at = v;
      for (let r = 0; r < roads; r++) {
        const e = g.vEdge[at].find((e) => rd[e] < 0 && g.eV[e].every((w) => w === at || vb[w] < 0));
        if (e === undefined) break;
        rd[e] = seat;
        roadLen[seat]++;
        at = g.eV[e][0] === at ? g.eV[e][1] : g.eV[e][0];
      }
    }
  const robber = board.hexes.findIndex((h) => h.n === 6) ?? 0;
  const L = layoutFor(n);
  const hands = placed.map(() =>
    bagOf(Object.fromEntries(RES.map((r) => [r, Math.floor(rnd() * 3)]))),
  );
  const bank = bagOf(
    Object.fromEntries(RES.map((r) => [r, L.bank - hands.reduce((a, h) => a + h[r], 0)])),
  );
  const longest = roads >= 2 ? 0 : null;
  const army = per >= 3 ? 1 % n : null;
  const seats: SeatInfo[] = ctx.players.map((p, i) => {
    const cityN = placed[i].filter((v) => vb[v] & 1).length;
    const vp = placed[i].length + cityN + (longest === i ? 2 : 0) + (army === i ? 2 : 0);
    return {
      pid: p.id,
      color: SEAT_COLORS[i],
      cards: RES.reduce((a, r) => a + hands[i][r], 0),
      devs: i % 3,
      knights: army === i ? 3 : i % 2,
      vp,
      road: roadLen[i],
      left: {
        road: PIECES.road - roadLen[i],
        settlement: PIECES.settlement - placed[i].length + cityN,
        city: PIECES.city - cityN,
      },
    };
  });
  const turn: TurnInfo = {
    no: 7,
    actor: 0,
    stone1: 0,
    stone2: isLarge(n) ? 3 % n : null,
    part: 1,
    phase: 'main',
    endsAt: ctx.now + 80_000,
    setup: null,
    discard: null,
    roadsLeft: 0,
    rolled: true,
    devPlayed: false,
    ...s.turn,
  };
  return {
    hexes: board.hexes,
    harbors: board.harbors,
    vb,
    roads: rd,
    robber: robber < 0 ? 0 : robber,
    dice: turn.rolled ? [3, 5] : null,
    bank,
    deck: L.deck.knight + 5,
    seats,
    longest,
    army,
    turn,
    offer: s.offer ?? null,
    goal: 10,
    winner: s.winner ?? null,
    kraken: null,
    egg: null,
    world: s.world ?? 'island',
  };
}

/** What seat `me` may do in that table (legal spots like the engine's; the costs on the phone). */
function can(t: Table, me: number, over: Partial<Can> = {}): Can {
  const g = graphOf(t.hexes);
  const mine = t.turn.actor === me;
  const main = mine && t.turn.phase === 'main';
  const touches = (v: number) =>
    vbOwner(t.vb[v]) === me || g.vEdge[v].some((e) => t.roads[e] === me);
  return {
    roll: mine && t.turn.phase === 'roll',
    end: main,
    buy: main,
    bank: main,
    offer: main && t.turn.part === 1,
    answer: !!t.offer && t.offer.from !== me,
    settlement: main
      ? g.vx
          .map((_, v) => v)
          .filter(
            (v) =>
              t.vb[v] < 0 &&
              g.vAdj[v].every((w) => t.vb[w] < 0) &&
              g.vEdge[v].some((e) => t.roads[e] === me),
          )
      : [],
    city: main ? t.vb.flatMap((b, v) => (b === me * 2 ? [v] : [])) : [],
    road: main
      ? g.eV.flatMap(([a, b], e) => (t.roads[e] < 0 && (touches(a) || touches(b)) ? [e] : []))
      : [],
    robber: [],
    steal: [],
    play: [],
    discard: 0,
    rates: Object.fromEntries(RES.map((r) => [r, r === 'ore' ? 2 : BANK_RATE])) as Record<
      Res,
      number
    >,
    ...over,
  };
}
const vbOwner = (b: number) => (b < 0 ? -1 : b >> 1);

/** The setup: two settlements down, the next player places one. */
function setupTable(ctx: PreviewCtx): Table {
  const t = table(ctx, { per: 1, roads: 1 });
  t.turn = {
    ...t.turn,
    no: 0,
    phase: 'setup',
    rolled: false,
    setup: { round: 1, need: 'settlement' },
  };
  t.dice = null;
  // the last ones have not placed yet
  const n = t.seats.length;
  t.vb = t.vb.map((b) => (vbOwner(b) >= n - 1 ? -1 : b));
  t.roads = t.roads.map((s) => (s >= n - 1 ? -1 : s));
  t.turn.actor = t.turn.stone1 = n - 1;
  t.turn.stone2 = null;
  return t;
}

/** The roll: who gets what. */
function gainsOf(t: Table, sum: number): Gain[] {
  const g = graphOf(t.hexes);
  const out: Gain[] = [];
  t.hexes.forEach((h, i) => {
    const res = YIELD[h.t];
    if (h.n !== sum || !res || i === t.robber) return;
    for (const v of g.hV[i])
      if (t.vb[v] >= 0) out.push({ hex: i, v, seat: t.vb[v] >> 1, res, n: (t.vb[v] & 1) + 1 });
  });
  return out;
}

const log = (n: number): LogEntry[] => {
  const l: LogEntry[] = [
    { id: 1, k: 'roll', seat: n - 1, dice: [6, 4] },
    { id: 2, k: 'build', seat: n - 1, kind: 'road' },
    { id: 3, k: 'trade', seat: n - 1, with: null, give: { ore: 2 }, get: { wood: 1 } },
    { id: 4, k: 'award', kind: 'longest', seat: 0 },
    { id: 5, k: 'roll', seat: 0, dice: [3, 5] },
    { id: 6, k: 'trade', seat: 0, with: 1, give: { wool: 1 }, get: { brick: 1 } },
    { id: 7, k: 'build', seat: 0, kind: 'settlement' },
  ];
  return l;
};

/** The kraken up off the coast furthest east (a stretch without a harbour). */
const withKraken = (t: Table, dead: number | null = null): Table => {
  const g = graphOf(t.hexes);
  const harbors = new Set(t.harbors.map((h) => h.e));
  const east = (e: number) => g.eV[e].reduce((x, v) => x + g.vx[v], 0);
  const edge = g.eHex
    .flatMap((hs, e) => (hs.length === 1 && !harbors.has(e) ? [e] : []))
    .sort((a, b) => east(b) - east(a))[0];
  return { ...t, kraken: { id: 1, edge, dead } };
};

const hand = (p: Partial<Bag>) => bagOf(p);
const devs: DevCard[] = [
  { kind: 'knight', fresh: false },
  { kind: 'plenty', fresh: true },
  { kind: 'point', fresh: false },
];

const over = (ctx: PreviewCtx) => {
  const t = table(ctx, { per: 3, cities: 2, roads: 2, winner: 0 });
  t.seats = t.seats.map((s, i) => ({
    ...s,
    final: i === 0 ? 10 : s.vp + (i === 2 ? 1 : 0),
    points: i === 0 ? 1 : i === 2 ? 1 : 0,
  }));
  t.seats[0].vp = 9;
  t.turn = { ...t.turn, phase: 'over' };
  return t;
};

export const fixtures: Fixtures<BesiedelnTypes> = {
  intro: {
    title: 'Intro (4 players: hexagon of 19 tiles)',
    min: 2,
    max: 6,
    view: (ctx) => ({ screen: 'intro', key: 'intro', endsAt: ctx.now + 15_000, table: table(ctx) }),
  },
  intro6: {
    title: 'Intro (6 players: paired turns)',
    players: 6,
    min: 5,
    max: 6,
    view: (ctx) => ({ screen: 'intro', key: 'intro', endsAt: ctx.now + 15_000, table: table(ctx) }),
  },
  setup: {
    title: 'Setup: placing the first settlements',
    min: 2,
    max: 6,
    view: (ctx) => ({ screen: 'play', key: 'play', table: setupTable(ctx), log: [] }),
  },
  main: {
    title: 'Mid game: a roll of 8 and an open offer',
    min: 2,
    max: 6,
    view: (ctx) => {
      const t = table(ctx, { per: 2, cities: 1, roads: 2 });
      t.offer = {
        from: 0,
        give: { wool: 2 },
        get: { ore: 1 },
        answers: t.seats.map((_, i) => (i === 0 ? null : i === 1 ? false : i === 2 ? true : null)),
      };
      return { screen: 'play', key: 'play', table: t, log: log(t.seats.length) };
    },
    events: (ctx) => {
      const t = table(ctx, { per: 2, cities: 1, roads: 2 });
      return [{ e: 'roll', seat: 0, dice: [3, 5], gains: gainsOf(t, 8) }];
    },
  },
  six: {
    title: '6 players: 30 tiles, the second player plays along',
    players: 6,
    min: 5,
    max: 6,
    view: (ctx) => {
      const t = table(ctx, { per: 2, cities: 1, roads: 2 });
      t.turn = { ...t.turn, part: 2, actor: t.turn.stone2 ?? 0 };
      return { screen: 'play', key: 'play', table: t, log: log(t.seats.length) };
    },
  },
  kraken: {
    title: 'The kraken rises (tap it three times on a phone)',
    min: 2,
    max: 6,
    view: (ctx) => {
      const t = withKraken(table(ctx, { per: 2, cities: 1, roads: 2 }));
      const l = log(t.seats.length);
      return {
        screen: 'play',
        key: 'play',
        table: t,
        log: [...l.slice(1), { id: 8, k: 'kraken', seat: 1 }],
      };
    },
  },
  pearl: {
    title: 'The easter egg: the Black Pearl sails by (tap it on a phone)',
    min: 2,
    max: 6,
    view: (ctx) => {
      const t = table(ctx, { per: 2, cities: 1, roads: 2 });
      return {
        screen: 'play',
        key: 'play',
        table: { ...t, egg: { id: 1, dead: null } },
        log: log(t.seats.length),
        autoDecline: false,
      };
    },
  },
  island: {
    title: 'Random island map',
    min: 2,
    max: 6,
    view: (ctx) => ({
      screen: 'play',
      key: 'play',
      table: table(ctx, { kind: 'island', per: 2, roads: 2 }),
      log: log(ctx.players.length),
    }),
  },
  mars: {
    title: 'Mars: mid game, a roll of 8',
    min: 2,
    max: 6,
    view: (ctx) => {
      const t = table(ctx, { world: 'mars', per: 2, cities: 1, roads: 2 });
      return { screen: 'play', key: 'play', table: t, log: log(t.seats.length) };
    },
    events: (ctx) => {
      const t = table(ctx, { world: 'mars', per: 2, cities: 1, roads: 2 });
      return [{ e: 'roll', seat: 0, dice: [3, 5], gains: gainsOf(t, 8) }];
    },
  },
  marsUfo: {
    title: 'Mars: the UFO hovers (tap it three times on a phone)',
    min: 2,
    max: 6,
    view: (ctx) => {
      const t = withKraken(table(ctx, { world: 'mars', kind: 'island', per: 2, roads: 2 }));
      const l = log(t.seats.length);
      return {
        screen: 'play',
        key: 'play',
        table: t,
        log: [...l.slice(1), { id: 8, k: 'kraken', seat: 1 }],
      };
    },
  },
  marsSaucer: {
    title: 'Mars: the easter egg, a flying saucer crosses (tap it on a phone)',
    min: 2,
    max: 6,
    view: (ctx) => {
      const t = table(ctx, { world: 'mars', per: 2, cities: 1, roads: 2 });
      return {
        screen: 'play',
        key: 'play',
        table: { ...t, egg: { id: 1, dead: null } },
        log: log(t.seats.length),
        autoDecline: false,
      };
    },
  },
  seven: {
    title: 'A 7: giving back cards',
    min: 2,
    max: 6,
    view: (ctx) => {
      const t = table(ctx, { per: 2, roads: 1 });
      t.dice = [4, 3];
      t.seats[1].cards = 9;
      t.turn = {
        ...t.turn,
        phase: 'discard',
        discard: { seats: [1], endsAt: ctx.now + 25_000 },
      };
      return { screen: 'play', key: 'play', table: t, log: log(t.seats.length) };
    },
  },
  over: {
    title: 'Game over',
    min: 2,
    max: 6,
    view: (ctx) => ({
      screen: 'play',
      key: 'play',
      table: over(ctx),
      log: log(ctx.players.length),
    }),
  },
};

/** My turn in the middle of the game: build, trade, development cards. */
const mainView = (ctx: PreviewCtx): GamePart<BesiedelnTypes, 'player'> => {
  const t = table(ctx, { per: 2, cities: 1, roads: 2 });
  return {
    screen: 'play',
    key: 'play',
    seat: 0,
    table: t,
    hand: hand({ wood: 2, brick: 1, wool: 1, grain: 3, ore: 3 }),
    devs,
    can: can(t, 0, { play: ['knight'] }),
    log: log(t.seats.length),
    autoDecline: false,
  };
};

export const phone: PhoneFixtures<BesiedelnTypes> = {
  intro: {
    title: 'Intro',
    min: 2,
    max: 6,
    view: (ctx) => ({ screen: 'intro', key: 'intro', seat: 0, table: table(ctx) }),
  },
  setup: {
    title: 'Setup: place a settlement',
    min: 2,
    max: 6,
    me: 3,
    view: (ctx) => {
      const t = setupTable(ctx);
      const me = t.turn.actor;
      const g = graphOf(t.hexes);
      const spots = g.vx
        .map((_, v) => v)
        .filter((v) => t.vb[v] < 0 && g.vAdj[v].every((w) => t.vb[w] < 0));
      return {
        screen: 'play',
        key: 'play',
        seat: me,
        table: t,
        hand: hand({}),
        devs: [],
        can: can(t, me, { settlement: spots }),
        log: log(t.seats.length),
        autoDecline: false,
      };
    },
  },
  roll: {
    title: 'Your turn: roll (a knight could go first)',
    min: 2,
    max: 6,
    view: (ctx) => {
      const t = table(ctx, { per: 2, roads: 2, turn: { phase: 'roll', rolled: false } });
      return {
        screen: 'play',
        key: 'play',
        seat: 0,
        table: t,
        hand: hand({ wood: 1, grain: 2, ore: 1 }),
        devs,
        can: can(t, 0, { roll: true, play: ['knight'] }),
        log: log(t.seats.length),
        autoDecline: false,
      };
    },
  },
  main: {
    title: 'Your turn: build and trade',
    min: 2,
    max: 6,
    view: mainView,
  },
  card: {
    title: 'A development card tapped: its menu',
    min: 2,
    max: 6,
    view: mainView,
    taps: ['.bsp-dcard'],
  },
  trade: {
    title: 'The Handeln tab: auto-decline switch, bank, offer',
    min: 2,
    max: 6,
    view: mainView,
    taps: ['.bsp-tabs button:nth-child(2)'],
  },
  declining: {
    title: 'Waiting with "decline offers automatically" on',
    min: 2,
    max: 6,
    me: 1,
    view: (ctx) => {
      const t = table(ctx, { per: 2, roads: 2 });
      t.offer = {
        from: 0,
        give: { wool: 2 },
        get: { ore: 1 },
        answers: t.seats.map((_, i) => (i === 1 ? false : null)),
      };
      return {
        screen: 'play',
        key: 'play',
        seat: 1,
        table: t,
        hand: hand({ brick: 1, ore: 2, grain: 1 }),
        devs,
        can: can(t, 1),
        log: log(t.seats.length),
        autoDecline: true,
      };
    },
  },
  mars: {
    title: 'Mars: your turn, build and trade',
    min: 2,
    max: 6,
    view: (ctx) => {
      const t = table(ctx, { world: 'mars', per: 2, cities: 1, roads: 2 });
      return {
        screen: 'play',
        key: 'play',
        seat: 0,
        table: t,
        hand: hand({ wood: 2, brick: 1, wool: 1, grain: 3, ore: 3 }),
        devs,
        can: can(t, 0, { play: ['knight'] }),
        log: log(t.seats.length),
        autoDecline: false,
      };
    },
  },
  kraken: {
    title: 'The kraken rises: tap it three times',
    min: 2,
    max: 6,
    me: 1,
    view: (ctx) => {
      const t = withKraken(table(ctx, { per: 2, cities: 1, roads: 2 }));
      return {
        screen: 'play',
        key: 'play',
        seat: 1,
        table: t,
        hand: hand({ wood: 1, wool: 2, grain: 1 }),
        devs: [],
        can: can(t, 1),
        log: log(t.seats.length),
        autoDecline: false,
      };
    },
  },
  pearl: {
    title: 'The easter egg: the Black Pearl sails by – tap it',
    min: 2,
    max: 6,
    me: 1,
    view: (ctx) => {
      const t = table(ctx, { per: 2, cities: 1, roads: 2 });
      return {
        screen: 'play',
        key: 'play',
        seat: 1,
        table: { ...t, egg: { id: 1, dead: null } },
        hand: hand({ wood: 1, wool: 2, grain: 1 }),
        devs: [],
        can: can(t, 1),
        log: log(t.seats.length),
        autoDecline: false,
      };
    },
  },
  offer: {
    title: 'An offer of the player on turn',
    min: 2,
    max: 6,
    me: 1,
    view: (ctx) => {
      const t = table(ctx, { per: 2, roads: 2 });
      t.offer = { from: 0, give: { wool: 2 }, get: { ore: 1 }, answers: t.seats.map(() => null) };
      return {
        screen: 'play',
        key: 'play',
        seat: 1,
        table: t,
        hand: hand({ brick: 1, ore: 2, grain: 1 }),
        devs: [],
        can: can(t, 1),
        log: log(t.seats.length),
        autoDecline: false,
      };
    },
  },
  discard: {
    title: 'A 7: give back half',
    min: 2,
    max: 6,
    me: 1,
    view: (ctx) => {
      const t = table(ctx, { per: 2, roads: 1 });
      t.dice = [4, 3];
      t.turn = { ...t.turn, phase: 'discard', discard: { seats: [1], endsAt: ctx.now + 25_000 } };
      return {
        screen: 'play',
        key: 'play',
        seat: 1,
        table: t,
        hand: hand({ wood: 3, brick: 2, wool: 1, grain: 2, ore: 1 }),
        devs: [],
        can: can(t, 1, { discard: 4 }),
        log: log(t.seats.length),
        autoDecline: false,
      };
    },
  },
  robber: {
    title: 'Move the robber',
    min: 2,
    max: 6,
    view: (ctx) => {
      const t = table(ctx, { per: 2, roads: 1, turn: { phase: 'robber' } });
      t.dice = [6, 1];
      return {
        screen: 'play',
        key: 'play',
        seat: 0,
        table: t,
        hand: hand({ grain: 2 }),
        devs: [],
        can: can(t, 0, { robber: t.hexes.flatMap((_, i) => (i === t.robber ? [] : [i])) }),
        log: log(t.seats.length),
        autoDecline: false,
      };
    },
  },
  steal: {
    title: 'Steal a card',
    min: 3,
    max: 6,
    view: (ctx) => {
      const t = table(ctx, { per: 2, roads: 1, turn: { phase: 'steal' } });
      return {
        screen: 'play',
        key: 'play',
        seat: 0,
        table: t,
        hand: hand({ grain: 2 }),
        devs: [],
        can: can(t, 0, { steal: [1, 2] }),
        log: log(t.seats.length),
        autoDecline: false,
      };
    },
  },
  wait: {
    title: 'Waiting: somebody else is on turn',
    min: 2,
    max: 6,
    me: 1,
    view: (ctx) => {
      const t = table(ctx, { per: 2, roads: 2 });
      return {
        screen: 'play',
        key: 'play',
        seat: 1,
        table: t,
        hand: hand({ wood: 1, wool: 2 }),
        devs: [{ kind: 'point', fresh: false }],
        can: can(t, 1),
        log: log(t.seats.length),
        autoDecline: false,
      };
    },
  },
  over: {
    title: 'Game over: won',
    min: 2,
    max: 6,
    view: (ctx) => {
      const t = over(ctx);
      return {
        screen: 'play',
        key: 'play',
        seat: 0,
        table: t,
        hand: hand({ ore: 1 }),
        devs: [{ kind: 'point', fresh: false }],
        can: can(t, 0, { end: false, buy: false, bank: false, offer: false }),
        log: log(t.seats.length),
        autoDecline: false,
      };
    },
  },
};
