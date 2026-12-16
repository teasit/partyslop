// Besiedeln: the boards (classic hexagon, 5–6 players, random island), the rules engine (setup,
// strict turns, the 7, development cards, trading, the paired turns of 5–6 players), whole games
// to the end, and one game over the network: only the player on turn may act.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { startServer, setupTable } from './helpers.ts';
import { Engine, bestRoad, bestSpot } from '../server/games/besiedeln/engine.ts';
import besiedeln, {
  KRAKEN_EVERY_MS,
  KRAKEN_SHOW_MS,
  ROLL_HOLD_MS,
} from '../server/games/besiedeln/index.ts';
import { EGG_SHOW_MS } from '../shared/games/besiedeln.ts';
import {
  COST,
  RES,
  affords,
  bagOf,
  bagTotal,
  graphOf,
  makeBoard,
  seeded,
  type BesiedelnMsg,
  type BesiedelnSettings,
  type Board,
} from '../shared/games/besiedeln.ts';

/** 6 and 8 never touch (the classic rule for laying out the chips). */
const hotNeighbours = (b: Board) => {
  const at = new Map(b.hexes.map((h) => [`${h.q},${h.r}`, h]));
  const DIRS = [
    [1, 0],
    [1, -1],
    [0, -1],
    [-1, 0],
    [-1, 1],
    [0, 1],
  ];
  let bad = 0;
  for (const h of b.hexes)
    if (h.n === 6 || h.n === 8)
      for (const [dq, dr] of DIRS) {
        const o = at.get(`${h.q + dq},${h.r + dr}`);
        if (o && (o.n === 6 || o.n === 8)) bad++;
      }
  return bad;
};

test('besiedeln: the classic board for 2–4 players', () => {
  for (let s = 0; s < 30; s++) {
    const b = makeBoard(4, 'classic', seeded(s));
    assert.equal(b.hexes.length, 19);
    // rows 3-4-5-4-3: a hexagon
    const rows = new Map<number, number>();
    for (const h of b.hexes) rows.set(h.r, (rows.get(h.r) ?? 0) + 1);
    assert.deepEqual(
      [...rows.entries()].sort((a, c) => a[0] - c[0]).map((e) => e[1]),
      [3, 4, 5, 4, 3],
    );
    assert.equal(b.hexes.filter((h) => h.t === 'desert').length, 1);
    assert.equal(b.hexes.filter((h) => h.n).length, 18);
    assert.ok(b.hexes.every((h) => (h.t === 'desert') === (h.n === 0)));
    assert.equal(b.harbors.length, 9);
    assert.equal(b.harbors.filter((h) => h.res === null).length, 4);
    assert.equal(hotNeighbours(b), 0, `seed ${s}: 6 and 8 touch`);
    const g = graphOf(b.hexes);
    assert.equal(g.vx.length, 54);
    assert.equal(g.eV.length, 72);
    // harbours sit on the coast, on different corners
    const corners = b.harbors.flatMap((h) => g.eV[h.e]);
    assert.equal(new Set(corners).size, corners.length);
    for (const h of b.harbors) assert.equal(g.eHex[h.e].length, 1, 'a harbour edge is coast');
  }
});

test('besiedeln: 5–6 players get 30 tiles, two deserts, 11 harbours', () => {
  for (let s = 0; s < 20; s++) {
    const b = makeBoard(6, 'classic', seeded(s));
    assert.equal(b.hexes.length, 30);
    const rows = new Map<number, number>();
    for (const h of b.hexes) rows.set(h.r, (rows.get(h.r) ?? 0) + 1);
    assert.deepEqual(
      [...rows.entries()].sort((a, c) => a[0] - c[0]).map((e) => e[1]),
      [3, 4, 5, 6, 5, 4, 3],
    );
    assert.equal(b.hexes.filter((h) => h.t === 'desert').length, 2);
    assert.equal(b.hexes.filter((h) => h.n).length, 28);
    assert.equal(b.harbors.length, 11);
    assert.equal(hotNeighbours(b), 0);
  }
});

test('besiedeln: the random island keeps the tiles and the rules of the board', () => {
  for (const n of [3, 5]) {
    const b = makeBoard(n, 'island', seeded(n));
    const classic = makeBoard(n, 'classic', seeded(n));
    assert.equal(b.hexes.length, classic.hexes.length);
    for (const t of ['forest', 'hills', 'pasture', 'fields', 'mountains', 'desert'])
      assert.equal(
        b.hexes.filter((h) => h.t === t).length,
        classic.hexes.filter((h) => h.t === t).length,
      );
    assert.equal(b.harbors.length, classic.harbors.length);
    assert.equal(hotNeighbours(b), 0);
  }
});

/** Plays the setup with the best spots (both rounds, snake order). */
function setupDone(g: Engine) {
  while (g.phase === 'setup') {
    const seat = g.actor;
    const c = g.can(seat);
    const msg: BesiedelnMsg =
      g.setupNeed === 'settlement'
        ? { a: 'build', kind: 'settlement', at: bestSpot(g, c.settlement, seat) }
        : { a: 'build', kind: 'road', at: bestRoad(g, c.road, seat) };
    const r = g.act(seat, msg);
    assert.ok(r.ok, JSON.stringify(r));
  }
}

test('besiedeln: setup in snake order, the second settlement yields, the first player rolls', () => {
  const g = new Engine(3, { rng: seeded(1), first: 1 });
  assert.deepEqual(g.setupOrder, [1, 2, 0, 0, 2, 1]);
  assert.equal(g.actor, 1);
  // out of turn
  assert.deepEqual(g.act(0, { a: 'build', kind: 'settlement', at: 0 }), {
    ok: false,
    error: 'not_your_turn',
  });
  // a road first is not allowed
  const c = g.can(1);
  assert.equal(c.road.length, 0);
  const v = bestSpot(g, c.settlement, 1);
  assert.ok(g.act(1, { a: 'build', kind: 'settlement', at: v }).ok);
  // the distance rule: no neighbour corner
  const nb = g.g.vAdj[v][0];
  assert.ok(!g.can(2).settlement.includes(nb));
  // the road has to touch the new settlement
  assert.ok(g.can(1).road.every((e) => g.g.eV[e].includes(v)));
  assert.equal(bagTotal(g.hands[1]), 0, 'nothing for the first settlement');
  setupDone(g);
  for (let s = 0; s < 3; s++) {
    assert.equal(g.built[s].settlement, 2);
    assert.equal(g.built[s].road, 2);
    assert.ok(bagTotal(g.hands[s]) >= 1, 'the second settlement yields');
  }
  assert.equal(g.phase, 'roll');
  assert.equal(g.actor, 1, 'the first player of the setup starts');
});

test('besiedeln: strictly turn-based – roll first, others wait, then the next player', () => {
  const g = new Engine(4, { rng: seeded(2), first: 0 });
  setupDone(g);
  g.hands[0] = bagOf({ wood: 5, brick: 5, wool: 5, grain: 5, ore: 5 });
  // before the roll: no building, no trade
  assert.deepEqual(g.act(0, { a: 'build', kind: 'road', at: g.roadSpots(0)[0] }), {
    ok: false,
    error: 'roll_first',
  });
  assert.equal(g.act(0, { a: 'bank', give: 'wood', get: 'ore' }).ok, false);
  assert.equal(g.act(0, { a: 'end' }).ok, false, 'rolling is a must');
  // nobody else may roll or build
  for (const s of [1, 2, 3]) {
    assert.deepEqual(g.act(s, { a: 'roll' }), { ok: false, error: 'not_your_turn' });
    assert.equal(g.act(s, { a: 'buy' }).ok, false);
  }
  assert.ok(g.roll(0, [2, 3]).ok);
  assert.equal(g.phase, 'main');
  assert.deepEqual(g.act(0, { a: 'roll' }), { ok: false, error: 'rolled' });
  const e = g.roadSpots(0)[0];
  assert.ok(g.act(0, { a: 'build', kind: 'road', at: e }).ok);
  assert.equal(g.roads[e], 0);
  assert.deepEqual(g.act(1, { a: 'end' }), { ok: false, error: 'not_your_turn' });
  assert.ok(g.act(0, { a: 'end' }).ok);
  assert.equal(g.actor, 1);
  assert.equal(g.phase, 'roll');
});

test('besiedeln: production, the robber blocks its tile, a 7 halves big hands', () => {
  const g = new Engine(3, { rng: seeded(3), first: 0 });
  setupDone(g);
  const before = g.hands.map((h) => ({ ...h }));
  // the number of a tile with a settlement of seat 0 that the robber is not on
  const hex = g.board.hexes.findIndex(
    (h, i) => h.n && i !== g.robber && g.g.hV[i].some((v) => g.vb[v] === 0),
  );
  const n = g.board.hexes[hex].n;
  const d: [number, number] = n > 6 ? [6, n - 6] : [1, n - 1];
  assert.ok(g.roll(0, d).ok);
  assert.ok(RES.reduce((s, r) => s + g.hands[0][r] - before[0][r], 0) >= 1, 'seat 0 harvests');
  assert.ok(g.act(0, { a: 'end' }).ok);
  // the robber on that tile: it yields nothing (other tiles with the number still do)
  g.robber = hex;
  g.events.length = 0;
  assert.ok(g.roll(1, d).ok);
  const roll = g.events.find((e) => e.e === 'roll');
  assert.ok(roll && roll.e === 'roll');
  assert.ok(roll.gains.length === 0 || roll.gains.every((x) => x.hex !== hex));
  assert.ok(g.act(1, { a: 'end' }).ok);
  // a 7 with 9 cards: give back 4
  g.hands[0] = bagOf({ wood: 3, brick: 2, wool: 2, grain: 1, ore: 1 });
  g.hands[1] = bagOf({ wood: 7 });
  assert.ok(g.roll(2, [3, 4]).ok);
  assert.equal(g.phase, 'discard');
  assert.deepEqual([...g.discards.entries()], [[0, 4]]);
  assert.deepEqual(g.act(2, { a: 'robber', hex: 0 }), { ok: false, error: 'wrong_phase' });
  assert.deepEqual(g.act(0, { a: 'discard', res: { wood: 3 } }), {
    ok: false,
    error: 'discard_count',
  });
  assert.ok(g.act(0, { a: 'discard', res: { wood: 3, ore: 1 } }).ok);
  assert.equal(bagTotal(g.hands[0]), 5);
  assert.equal(g.phase, 'robber');
  assert.deepEqual(g.act(2, { a: 'robber', hex: g.robber }), { ok: false, error: 'robber_stay' });
});

test('besiedeln: development cards – not in the turn bought, one per turn, knights', () => {
  const g = new Engine(3, { rng: seeded(4), first: 0 });
  setupDone(g);
  assert.ok(g.roll(0, [2, 2]).ok);
  assert.equal(g.phase, 'main');
  g.hands[0] = bagOf({ wool: 3, grain: 3, ore: 3 });
  g.deck = ['knight', 'knight', 'knight', ...g.deck];
  assert.ok(g.act(0, { a: 'buy' }).ok);
  assert.deepEqual(g.act(0, { a: 'play', kind: 'knight' }), { ok: false, error: 'fresh_card' });
  assert.ok(g.act(0, { a: 'end' }).ok);
  // seat 1, 2 … back to seat 0: before rolling the knight may be played
  for (const s of [1, 2]) {
    assert.ok(g.roll(s, [2, 3]).ok);
    assert.ok(g.act(s, { a: 'end' }).ok);
  }
  g.devs[0].push({ kind: 'knight', at: 0 }, { kind: 'monopoly', at: 0 });
  assert.ok(g.can(0).play.includes('knight'));
  assert.ok(g.act(0, { a: 'play', kind: 'knight' }).ok);
  assert.equal(g.phase, 'robber');
  assert.equal(g.knights[0], 1);
  const m = g.autoMove()!;
  assert.ok(g.act(m.seat, m.msg).ok);
  if (g.phase === 'steal') {
    const m2 = g.autoMove()!;
    assert.ok(g.act(m2.seat, m2.msg).ok);
  }
  assert.equal(g.phase, 'roll', 'back to rolling after the knight');
  assert.deepEqual(g.act(0, { a: 'play', kind: 'monopoly', res: ['ore'] }), {
    ok: false,
    error: 'one_card',
  });
});

test('besiedeln: trading – bank 4:1, offers only by the player on turn, accepted swaps', () => {
  const g = new Engine(3, { rng: seeded(5), first: 0 });
  setupDone(g);
  assert.ok(g.roll(0, [2, 3]).ok);
  g.hands[0] = bagOf({ wood: 4, wool: 2 });
  g.hands[1] = bagOf({ ore: 2 });
  const bank = { ...g.bank };
  const rate = g.can(0).rates.wood;
  assert.ok(g.act(0, { a: 'bank', give: 'wood', get: 'ore' }).ok);
  assert.equal(g.hands[0].wood, 4 - rate);
  assert.equal(g.bank.ore, bank.ore - 1);
  // an offer by somebody not on turn
  assert.equal(g.act(1, { a: 'offer', give: { ore: 1 }, get: { wool: 1 } }).ok, false);
  assert.deepEqual(g.act(0, { a: 'offer', give: { wool: 1 }, get: { wool: 1 } }), {
    ok: false,
    error: 'offer_same',
  });
  assert.ok(g.act(0, { a: 'offer', give: { wool: 2 }, get: { ore: 1 } }).ok);
  assert.ok(g.act(1, { a: 'answer', ok: true }).ok);
  // a yes needs the cards
  assert.deepEqual(g.act(2, { a: 'answer', ok: true }), { ok: false, error: 'cost' });
  g.hands[2] = bagOf({ ore: 1 });
  assert.ok(g.act(2, { a: 'answer', ok: true }).ok);
  // … and still has them when it is accepted (a monopoly may have taken them meanwhile)
  g.hands[2].ore = 0;
  assert.deepEqual(g.act(0, { a: 'accept', seat: 2 }), { ok: false, error: 'partner_cost' });
  assert.ok(g.act(0, { a: 'accept', seat: 1 }).ok);
  assert.equal(g.hands[0].wool, 0);
  assert.equal(g.hands[1].wool, 2);
  assert.equal(g.hands[1].ore, 1);
  assert.equal(g.offer, null);
});

test('besiedeln: "decline offers automatically" – a no at once, also for the open offer', () => {
  const g = new Engine(3, { rng: seeded(5), first: 0 });
  setupDone(g);
  assert.ok(g.roll(0, [2, 3]).ok);
  g.hands[0] = bagOf({ wool: 4 });
  g.hands[1] = bagOf({ ore: 2 });
  g.hands[2] = bagOf({ ore: 2 });
  assert.deepEqual(g.autoDecline, [false, false, false], 'off at the start');
  // junk is ignored
  for (const on of [1, 'true', null, undefined, {}])
    assert.equal(g.act(1, { a: 'autoDecline', on } as unknown as BesiedelnMsg).ok, false);
  assert.equal(g.autoDecline[1], false);
  // set, then an offer: declined at once
  assert.ok(g.act(1, { a: 'autoDecline', on: true }).ok);
  assert.ok(g.act(0, { a: 'offer', give: { wool: 1 }, get: { ore: 1 } }).ok);
  assert.deepEqual(g.offer!.answers, [null, false, null]);
  assert.equal(g.can(1).answer, true, 'answering is still allowed (a yes after all)');
  assert.ok(g.act(0, { a: 'cancel' }).ok);
  // set while an offer waits for my answer: declined
  assert.ok(g.act(0, { a: 'offer', give: { wool: 1 }, get: { ore: 1 } }).ok);
  assert.equal(g.offer!.answers[2], null);
  assert.ok(g.act(2, { a: 'autoDecline', on: true }).ok);
  assert.equal(g.offer!.answers[2], false);
  // … an answer given already stays
  assert.ok(g.act(0, { a: 'cancel' }).ok);
  assert.ok(g.act(0, { a: 'offer', give: { wool: 1 }, get: { ore: 1 } }).ok);
  assert.ok(g.act(2, { a: 'autoDecline', on: false }).ok);
  assert.ok(g.act(0, { a: 'cancel' }).ok);
  assert.ok(g.act(0, { a: 'offer', give: { wool: 1 }, get: { ore: 1 } }).ok);
  assert.equal(g.offer!.answers[2], null, 'switched off: asked again');
  assert.ok(g.act(2, { a: 'answer', ok: true }).ok);
  assert.ok(g.act(2, { a: 'autoDecline', on: true }).ok);
  assert.equal(g.offer!.answers[2], true, 'a yes given before stays');
  // my own offers are not affected
  assert.ok(g.act(0, { a: 'autoDecline', on: true }).ok);
  assert.ok(g.act(0, { a: 'cancel' }).ok);
  assert.ok(g.act(0, { a: 'offer', give: { wool: 1 }, get: { ore: 1 } }).ok);
  assert.equal(g.offer!.answers[0], null);
});

test('besiedeln: 5–6 players – Stein 2 plays along three seats on, bank trades only', () => {
  const g = new Engine(6, { rng: seeded(6), first: 2 });
  assert.equal(g.stone2, 5);
  setupDone(g);
  assert.ok(g.roll(2, [2, 3]).ok);
  assert.deepEqual(g.act(5, { a: 'buy' }), { ok: false, error: 'not_your_turn' });
  assert.ok(g.act(2, { a: 'end' }).ok);
  assert.equal(g.part, 2);
  assert.equal(g.actor, 5, 'Stein 2 is on');
  assert.equal(g.stone1, 2);
  g.hands[5] = bagOf({ wood: 4, wool: 1, grain: 1, ore: 1 });
  assert.deepEqual(g.act(5, { a: 'roll' }), { ok: false, error: 'rolled' });
  assert.deepEqual(g.act(5, { a: 'offer', give: { wood: 1 }, get: { ore: 1 } }), {
    ok: false,
    error: 'bank_only',
  });
  assert.ok(g.act(5, { a: 'buy' }).ok);
  assert.ok(g.act(5, { a: 'bank', give: 'wood', get: 'brick' }).ok);
  assert.deepEqual(g.act(2, { a: 'end' }), { ok: false, error: 'not_your_turn' });
  assert.ok(g.act(5, { a: 'end' }).ok);
  // next turn: Stein 1 moves on by one, Stein 2 too
  assert.equal(g.part, 1);
  assert.equal(g.stone1, 3);
  assert.equal(g.stone2, 0);
  assert.equal(g.actor, 3);
});

test('besiedeln: random games reach a winner, the cards always add up', () => {
  for (let game = 0; game < 40; game++) {
    const n = 2 + (game % 5);
    const g = new Engine(n, { rng: seeded(100 + game), map: game % 3 ? 'classic' : 'island' });
    const total = g.L.bank;
    let steps = 0;
    while (!g.over && steps++ < 20000) {
      for (const [s] of [...g.discards])
        assert.ok(g.act(s, { a: 'discard', res: g.autoDiscard(s) }).ok);
      if (g.over) break;
      const seat = g.actor;
      const c = g.can(seat);
      const hand = g.hands[seat];
      let msg: BesiedelnMsg | null = null;
      if (g.phase === 'main') {
        if (c.city.length && affords(hand, COST.city))
          msg = { a: 'build', kind: 'city', at: c.city[0] };
        else if (c.settlement.length && affords(hand, COST.settlement))
          msg = { a: 'build', kind: 'settlement', at: bestSpot(g, c.settlement, seat) };
        else if (
          c.road.length &&
          affords(hand, COST.road) &&
          g.built[seat].road < 4 + g.built[seat].settlement * 2
        )
          msg = { a: 'build', kind: 'road', at: bestRoad(g, c.road, seat) };
        else if (c.buy && affords(hand, COST.dev)) msg = { a: 'buy' };
        else if (c.play.includes('knight')) msg = { a: 'play', kind: 'knight' };
        else {
          const give = RES.find((r) => hand[r] >= c.rates[r] + 1);
          const get = RES.filter((r) => r !== give).sort((a, b) => hand[a] - hand[b])[0];
          if (give && g.bank[get] > 0) msg = { a: 'bank', give, get };
        }
      }
      msg ??= g.autoMove()?.msg ?? null;
      assert.ok(msg, `stuck in ${g.phase}`);
      const r = g.act(seat, msg);
      assert.ok(r.ok, `game ${game}: ${g.phase} ${JSON.stringify(msg)} → ${JSON.stringify(r)}`);
      g.events.length = 0;
      for (const res of RES)
        assert.equal(g.bank[res] + g.hands.reduce((s, h) => s + h[res], 0), total);
    }
    assert.ok(g.over, `game ${game} (${n} players) has a winner`);
    const w = g.winner!;
    assert.ok(g.vp(w) >= g.goal);
    g.vb.forEach((b, v) => {
      if (b >= 0)
        assert.ok(
          g.g.vAdj[v].every((u) => g.vb[u] < 0),
          'distance rule',
        );
    });
  }
});

// ------------------------------------------------------------------ over the network

let srv: Awaited<ReturnType<typeof startServer>> | null = null;
before(async () => {
  srv = await startServer();
});
after(() => srv?.stop());

test('besiedeln: over the network only the player on turn may act', async () => {
  const { host, phones, by } = await setupTable(srv!, ['Ada', 'Ben', 'Cem']);
  host.send({
    t: 'start',
    gameId: 'besiedeln',
    settings: { vp: 10, turnTime: 120, map: 'classic' },
  });
  const intro = await host.game('intro');
  assert.equal(intro.table.hexes.length, 19, 'a hexagon by default');
  host.send({ t: 'next' });
  const v = await host.game('play');
  const actor = v.table.turn.actor as number;
  const pidOf = (seat: number) => v.table.seats[seat].pid as string;
  const turnPhone = by(pidOf(actor));
  const other = phones.find((p) => p.pid !== pidOf(actor))!;
  // somebody else has nothing to place – and is refused when trying anyway
  const mine = await turnPhone.ws.game('play', (d) => d.can.settlement.length > 0);
  const spot = mine.can.settlement[0] as number;
  const theirs = await other.ws.game('play');
  assert.equal(theirs.can.settlement.length, 0, 'nothing to place out of turn');
  other.ws.send({ t: 'game', a: 'build', kind: 'settlement', at: spot });
  const err = await other.ws.event((e) => e.e === 'error');
  assert.equal(err.error, 'not_your_turn');
  // the player on turn places it
  turnPhone.ws.send({ t: 'game', a: 'build', kind: 'settlement', at: spot });
  const v2 = await host.game('play', (d) => d.table.vb[spot] === actor * 2);
  assert.equal(v2.table.turn.actor, actor, 'the road comes next, same player');
  assert.equal(v2.table.turn.setup.need, 'road');
  host.send({ t: 'lobby' });
});

/** The game on a fake context: its timers are recorded (the test runs them), its views kept. */
function fakeGame(pids: string[], settings: Partial<BesiedelnSettings> = {}) {
  const timers: { ms: number; fn: () => void; off: boolean }[] = [];
  const log = { host: null as any, unlocked: [] as [string, string][], said: [] as any[] };
  const ctx: any = {
    gameId: 'besiedeln',
    t: (k: string) => k,
    disposed: false,
    participants: () => pids,
    isOnline: () => true,
    onlineParticipants: () => pids,
    everyOnline: () => true,
    profile: (pid: string) => ({ name: `name-${pid}` }),
    host: (d: any) => (log.host = d),
    player() {},
    allPlayers: (fn: (pid: string) => any) => pids.forEach(fn),
    hostEvent() {},
    playerEvent() {},
    broadcastEvent() {},
    audienceMembers: () => [],
    isAudience: () => false,
    audience() {},
    teams: () => [],
    teamOf: () => null,
    timer(ms: number, fn: () => void) {
      const t = { ms, fn, off: false };
      timers.push(t);
      return () => (t.off = true);
    },
    unlock: (pid: string, id: string) => log.unlocked.push([pid, id]),
    stat() {},
    getStat: () => 0,
    moderate: (m: any) => log.said.push(m),
    canSpeak: () => false,
    speak: async () => null,
    finish() {},
    dispose() {},
  };
  const g: any = besiedeln.create(ctx, { vp: 10, turnTime: 60, map: 'classic', ...settings });
  /** runs the pending timer that `pick` finds (and says which it was) */
  const fire = (pick: (ms: number) => boolean) => {
    const t = timers.find((x) => !x.off && pick(x.ms));
    assert.ok(t, 'a timer to run');
    t.off = true;
    t.fn();
    return t;
  };
  const pending = (pick: (ms: number) => boolean) => timers.filter((x) => !x.off && pick(x.ms));
  return { g, log, fire, pending };
}

test('besiedeln: the kraken rises now and then, three taps slay it – once (hidden achievement)', () => {
  const { g, log, fire, pending } = fakeGame(['A', 'B', 'C']);
  const isKraken = (ms: number) => Math.abs(ms - KRAKEN_EVERY_MS) <= 45_000;
  g.start();
  assert.equal(pending(isKraken).length, 0, 'not during the intro');
  fire((ms) => ms > 0 && !isKraken(ms)); // the intro is over
  assert.equal(pending(isKraken).length, 1, 'planned about five minutes ahead');
  assert.equal(log.host.table.kraken, null);

  fire(isKraken);
  const k = log.host.table.kraken;
  assert.ok(k && k.dead === null, 'up');
  const graph = graphOf(log.host.table.hexes);
  assert.equal(graph.eHex[k.edge].length, 1, 'off the coast');
  assert.ok(!log.host.table.harbors.some((h: any) => h.e === k.edge), 'not at a harbour');
  assert.equal(pending((ms) => ms === KRAKEN_SHOW_MS).length, 1, 'dives again unless slain');

  // a tap on an old kraken does nothing; the first to tap it three times slays it
  const b = g.seats.indexOf('B');
  g.onPlayer('A', { a: 'kraken', id: k.id + 1 });
  assert.equal(log.unlocked.length, 0);
  g.onPlayer('B', { a: 'kraken', id: k.id });
  g.onPlayer('A', { a: 'kraken', id: k.id });
  assert.deepEqual(log.unlocked, [['B', 'krakenslayer']]);
  assert.equal(log.host.table.kraken.dead, b, 'sinking');
  assert.deepEqual(log.host.log.at(-1), { id: log.host.log.at(-1).id, k: 'kraken', seat: b });
  assert.match(log.said.at(-1).what, /name-B/);
  assert.equal(pending((ms) => ms === KRAKEN_SHOW_MS).length, 0, 'it does not dive: it sinks');

  fire((ms) => ms < KRAKEN_SHOW_MS && ms > 0); // sunk
  assert.equal(log.host.table.kraken, null);
  assert.equal(pending(isKraken).length, 1, 'the next one');

  // not slain: it dives after five seconds, and comes back later
  fire(isKraken);
  assert.ok(log.host.table.kraken);
  fire((ms) => ms === KRAKEN_SHOW_MS);
  assert.equal(log.host.table.kraken, null);
  assert.equal(log.unlocked.length, 1);
  assert.equal(pending(isKraken).length, 1);

  // the game ends: no more krakens
  g.dispose();
  assert.equal(pending(isKraken).length, 0);
  assert.ok(besiedeln.achievements!.some((a) => a.id === 'krakenslayer' && a.secret));
});

test('besiedeln: a roll counts once the dice landed – no cards, moves or time-out before', () => {
  const { g, log, fire, pending } = fakeGame(['A', 'B', 'C']);
  const turnMs = 60_000;
  g.start();
  fire((ms) => ms > 0 && ms !== turnMs && ms !== ROLL_HOLD_MS && ms < KRAKEN_EVERY_MS - 45_000);
  // the setup, played for everybody
  while (g.g.phase === 'setup') {
    const m = g.g.autoMove();
    g.onPlayer(g.seats[m.seat], m.msg);
  }
  assert.equal(g.g.phase, 'roll');
  const holds = () => pending((ms) => ms === ROLL_HOLD_MS).length;

  // rolled: the screens still show the table of before while the dice tumble
  const before = JSON.stringify(log.host.table);
  const actor = g.seats[g.g.actor];
  g.onPlayer(actor, { a: 'roll' });
  assert.equal(holds(), 1, 'the dice tumble');
  assert.equal(JSON.stringify(log.host.table), before, 'no cards, no 7, no new phase yet');
  // nothing counts meanwhile
  const no = g.g.no;
  g.onPlayer(actor, { a: 'end' });
  assert.equal(g.g.no, no, 'the turn does not end while the dice tumble');
  fire((ms) => ms === ROLL_HOLD_MS);
  assert.equal(log.host.table.turn.rolled, true, 'landed: the roll counts');
  assert.deepEqual(log.host.table.dice, g.g.dice);

  // a time-out during the tumble waits for it, then plays the rest of the turn – once
  if (g.g.phase === 'discard') {
    for (const s of [...g.g.discards.keys()])
      g.onPlayer(g.seats[s], { a: 'discard', res: g.g.autoDiscard(s) });
  }
  while (g.g.phase === 'robber' || g.g.phase === 'steal') {
    const m = g.g.autoMove();
    g.onPlayer(g.seats[m.seat], m.msg);
  }
  g.onPlayer(actor, { a: 'end' });
  assert.equal(g.g.phase, 'roll', 'the next player rolls');
  const next = g.g.no;
  fire((ms) => ms === turnMs); // their time runs out: rolled for them
  assert.equal(holds(), 1);
  assert.equal(g.g.no, next, 'waits for the dice');
  fire((ms) => ms === ROLL_HOLD_MS);
  assert.ok(g.g.no > next || g.g.phase === 'discard', 'then the rest of the turn is played');
  assert.equal(log.host.log.filter((l: any) => l.k === 'auto').length, 1, 'logged once');
});

test('besiedeln: the easter egg – once a game, the first tap catches it (Pirat / Alien)', () => {
  for (const world of ['island', 'mars'] as const) {
    const { g, log, fire, pending } = fakeGame(['A', 'B', 'C'], { world });
    g.eggTurn = 3;
    g.start();
    fire((ms) => ms > 0 && ms < KRAKEN_EVERY_MS - 45_000); // the intro is over
    /** plays on (for everybody, as the bots would) until the turn number is `no` */
    const playTo = (no: number) => {
      for (let i = 0; i < 400 && g.g.no < no && !g.g.over; i++) {
        if (pending((ms) => ms === ROLL_HOLD_MS).length) fire((ms) => ms === ROLL_HOLD_MS);
        const m = g.g.autoMove();
        if (!m) break;
        g.onPlayer(g.seats[m.seat], m.msg);
      }
    };
    playTo(2);
    assert.equal(log.host.table.egg, null, 'not before its turn');
    playTo(3);
    const egg = log.host.table.egg;
    assert.deepEqual(egg, { id: 1, dead: null }, 'sets out as its turn begins');
    assert.equal(pending((ms) => ms === EGG_SHOW_MS).length, 1, 'crosses for a while');

    // a tap on another egg does nothing; the first tap catches it – once
    g.onPlayer('A', { a: 'egg', id: egg.id + 1 });
    g.onPlayer('C', { a: 'egg', id: 'x' });
    assert.equal(log.unlocked.length, 0);
    g.onPlayer('B', { a: 'egg', id: egg.id });
    g.onPlayer('A', { a: 'egg', id: egg.id });
    assert.deepEqual(log.unlocked, [['B', world === 'mars' ? 'alien' : 'pirat']]);
    assert.equal(log.host.table.egg.dead, g.seats.indexOf('B'), 'caught: it flees');
    assert.equal(log.host.log.at(-1).k, 'egg');
    assert.match(log.said.at(-1).what, world === 'mars' ? /Untertasse/ : /Black Pearl/);
    assert.equal(pending((ms) => ms === EGG_SHOW_MS).length, 0);
    fire((ms) => ms > 0 && ms < 5_000 && ms !== ROLL_HOLD_MS); // gone
    assert.equal(log.host.table.egg, null);

    // never again this game
    playTo(14);
    assert.equal(g.eggId, 1, 'once a game');
    g.dispose();
  }
  for (const id of ['pirat', 'alien'])
    assert.ok(
      besiedeln.achievements!.some((a) => a.id === id && a.secret),
      id,
    );
});

test('besiedeln: Mars – a setting, the same game in other names and pictures', async () => {
  const schema = await besiedeln.settingsSchema!({ i18n: { t: (k: string) => k } } as any);
  const world = schema.find((f: any) => f.key === 'world') as any;
  assert.equal(world?.default, 'island', 'the island unless chosen');
  assert.deepEqual(
    world.options.map((o: any) => o.value),
    ['island', 'mars'],
  );

  const island = fakeGame(['A', 'B', 'C']);
  island.g.start();
  assert.equal(island.log.host.table.world, 'island', 'no setting: the island');

  const { g, log, fire } = fakeGame(['A', 'B', 'C'], { world: 'mars' });
  g.start();
  assert.equal(log.host.table.world, 'mars');
  fire((ms) => ms > 0 && Math.abs(ms - KRAKEN_EVERY_MS) > 45_000); // the intro is over
  // the rules are the same: the same board size, the robber on the storm basin (the desert)
  const t = log.host.table;
  assert.equal(t.hexes.length, 19);
  assert.equal(t.hexes[t.robber].t, 'desert');
  // the kraken is a UFO: snapping it unlocks its own hidden achievement
  fire((ms) => Math.abs(ms - KRAKEN_EVERY_MS) <= 45_000);
  const k = log.host.table.kraken;
  for (const pid of ['B', 'B', 'B']) g.onPlayer(pid, { a: 'kraken', id: k.id });
  assert.deepEqual(log.unlocked, [['B', 'erstkontakt']]);
  assert.match(log.said.at(-1).what, /UFO/);
  assert.ok(besiedeln.achievements!.some((a) => a.id === 'erstkontakt' && a.secret));
  g.dispose();
});

test('besiedeln: the Mars texts only override texts the island has, with the same placeholders', () => {
  const load = (lang: string) =>
    JSON.parse(
      fs.readFileSync(
        new URL(`../server/games/besiedeln/i18n/${lang}.json`, import.meta.url),
        'utf8',
      ),
    );
  const leaves = (o: any, p = ''): [string, string][] =>
    Object.entries(o).flatMap(([k, v]) =>
      typeof v === 'string' ? [[p + k, v] as [string, string]] : leaves(v, `${p}${k}.`),
    );
  const at = (o: any, key: string) => key.split('.').reduce((x, k) => x?.[k], o);
  const holes = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
  const keys: string[][] = [];
  for (const lang of ['de', 'en']) {
    const d = load(lang);
    assert.ok(d.mars, `${lang}: Mars texts`);
    for (const w of ['island', 'mars'])
      assert.ok(d.world[w] && d.world[`${w}Desc`], `${lang}: ${w}`);
    for (const [key, text] of leaves(d.mars)) {
      const base = at(d, key);
      assert.equal(typeof base, 'string', `${lang}: mars.${key} overrides an island text`);
      assert.deepEqual(holes(text), holes(base), `${lang}: mars.${key} has the same placeholders`);
    }
    // every resource, terrain and piece has its Mars name
    for (const k of [...RES.map((r) => `res.${r}`), 'piece.road', 'piece.settlement', 'piece.city'])
      assert.ok(at(d.mars, k), `${lang}: mars.${k}`);
    keys.push(leaves(d.mars).map(([k]) => k));
  }
  assert.deepEqual(keys[0], keys[1], 'German and English override the same texts');
});
