// Besiedeln: island generation, rules engine and a whole game over the network.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, setupTable } from './helpers.ts';
import { IslandEngine, seeded, generateIsland, botTrade } from '../server/games/besiedeln/engine.ts';
import { CONSOLATION, DIRS, HUT_YIELD, MAX_SEATS, START_BAG, START_NUMBERS, TOWN_YIELD, TRADE_RATE, hexKey, isLand, neighbours, rollChance, type Tile } from '../shared/games/besiedeln.ts';

test('besiedeln: islands are connected, starts are coastal, apart and next to a fishing ground', () => {
  for (let seats = 2; seats <= MAX_SEATS; seats++) {
    for (let seed = 1; seed <= 40; seed++) {
      const { map, starts } = generateIsland(seats, seeded(seed * 100 + seats));
      const keys = new Set(map.map((t) => hexKey(t.q, t.r)));
      const index = new Map(map.map((t, i) => [hexKey(t.q, t.r), i]));
      assert.equal(keys.size, map.length, 'no tile twice');
      const nbr = neighbours(map);
      // land connected
      const land = map.flatMap((t, i) => (isLand(t.t) ? [i] : []));
      const seen = new Set([land[0]]);
      const stack = [land[0]];
      while (stack.length) for (const j of nbr[stack.pop()!]) if (isLand(map[j].t) && !seen.has(j)) { seen.add(j); stack.push(j); }
      assert.equal(seen.size, land.length, `seats ${seats} seed ${seed}: land is one island`);
      // fishing grounds touch the land, never the other way round
      for (const [i, t] of map.entries()) if (!isLand(t.t)) assert.ok(nbr[i].some((j) => isLand(map[j].t)), 'fishing ground on the coast');
      assert.equal(new Set(starts).size, seats, 'one start per seat');
      for (const s of starts) {
        assert.ok(isLand(map[s].t), 'start on land');
        assert.ok(nbr[s].some((j) => map[j].t === 'fisch'), 'a fishing ground next to every start');
        // coastal: open sea or a fishing ground next to it
        const coastal = DIRS.some(([dq, dr]) => {
          const k = hexKey(map[s].q + dq, map[s].r + dr);
          return !keys.has(k) || map[index.get(k)!].t === 'fisch';
        });
        assert.ok(coastal, 'start at the coast');
      }
    }
  }
});

/** A tiny fixed island: a row of land 0-1-2-3 (numbers 6, 9, 8, 6) and a fishing ground 4 (5) below tile 0. */
function tiny(): { map: Tile[]; starts: number[] } {
  const t = (q: number, r: number, k: Tile['t'], n: number): Tile => ({ q, r, t: k, n, o: null, l: 0 });
  return { map: [t(0, 0, 'wald', 6), t(1, 0, 'wiese', 9), t(2, 0, 'fels', 8), t(3, 0, 'wald', 6), t(0, 1, 'fisch', 5)], starts: [0, 3] };
}

test('besiedeln: tile numbers – 2 to 12 without 7, good numbers on the starts', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const { map, starts } = generateIsland(2 + (seed % 7), seeded(seed));
    for (const t of map) assert.ok(t.n >= 2 && t.n <= 12 && t.n !== 7, `number ${t.n}`);
    for (const s of starts) assert.ok(START_NUMBERS.includes(map[s].n), 'start on 5, 6, 8 or 9');
  }
  assert.equal(rollChance(7), 6);
  assert.equal(rollChance(2) + rollChance(12), 2);
});

test('besiedeln: the dice decide the harvest, weather, storm and consolation', () => {
  const g = new IslandEngine(2, { island: tiny(), rng: seeded(1) });
  assert.deepEqual(g.bags[0], START_BAG);
  g.storm = 2;
  g.nbr[2] = [];
  g.deck = ['regen'];
  // a 6: both forest huts (tiles 0 and 3) produce; rain gives forests +1
  const r = g.startRound([2, 4]);
  assert.deepEqual(r.dice, [2, 4]);
  assert.deepEqual(g.dice, [2, 4]);
  assert.equal(g.weather, 'regen');
  assert.deepEqual(r.gains, [{ tile: 0, res: 'holz', n: HUT_YIELD + 1 }, { tile: 3, res: 'holz', n: HUT_YIELD + 1 }]);
  assert.equal(g.bags[0].holz, START_BAG.holz + HUT_YIELD + 1);

  // a 9: nobody has a building on 9 – everybody gets a consolation resource
  g.deck = ['sonne'];
  const before = g.bags.map((b) => ({ ...b }));
  const c = g.startRound([4, 5]);
  assert.deepEqual(c.gains.map((x) => [x.tile, x.n, x.consolation]), [[0, CONSOLATION, true], [3, CONSOLATION, true]]);
  assert.equal(g.bags[0].holz, before[0].holz + CONSOLATION);

  // a town on the storm tile gets nothing from its number (consolation only)
  g.map[0].l = 2;
  g.storm = 0;
  g.nbr[0] = [];
  g.deck = ['frost'];
  const s = g.startRound([3, 3]);
  assert.deepEqual(s.gains.filter((x) => !x.consolation).map((x) => x.tile), [3], 'tile 0 is under the storm');
  assert.equal(s.gains.find((x) => x.tile === 0)?.consolation, true);
  // without the storm the town yields TOWN_YIELD
  g.storm = 2;
  g.deck = ['frost'];
  const t = g.startRound([1, 5]);
  assert.deepEqual(t.gains.find((x) => x.tile === 0), { tile: 0, res: 'holz', n: TOWN_YIELD });
});

test('besiedeln: a 7 – nobody harvests, the storm rages on', () => {
  const g = new IslandEngine(2, { island: tiny(), rng: seeded(3) });
  g.deck = ['sonne'];
  const moves: number[] = [];
  const drift = g.driftStorm.bind(g);
  g.driftStorm = () => { moves.push(g.storm); drift(); };
  const r = g.startRound([3, 4]);
  assert.equal(moves.length, 3, 'one regular step plus two for the 7');
  assert.ok(r.gains.every((x) => x.consolation), 'only consolation');
});

test('besiedeln: building rules – neighbours, storm, costs, towns and jetties', () => {
  const g = new IslandEngine(2, { island: tiny(), rng: seeded(2) });
  g.bags[0] = { holz: 2, stein: 1, obst: 1, fisch: 1 };
  g.storm = 2;
  assert.deepEqual(g.build(0, 3), { ok: false, error: 'taken' });
  assert.deepEqual(g.build(0, 2), { ok: false, error: 'storm' });
  g.storm = 4;
  assert.deepEqual(g.build(1, 4), { ok: false, error: 'storm' });
  g.storm = 2;
  assert.deepEqual(g.build(1, 4), { ok: false, error: 'not_adjacent' }, 'seat 1 has no land next to the fishing ground');
  assert.deepEqual(g.options(0), { huette: [1], steg: [4], stadt: [] });
  const r = g.build(0, 1);
  assert.ok(r.ok && r.kind === 'huette');
  assert.deepEqual(g.bags[0], { holz: 1, stein: 1, obst: 0, fisch: 1 });
  const s = g.build(0, 4);
  assert.ok(s.ok && s.kind === 'steg');
  assert.deepEqual(g.bags[0], { holz: 0, stein: 0, obst: 0, fisch: 1 });
  assert.deepEqual(g.build(0, 0), { ok: false, error: 'cost' }, 'a town costs 2 stone + 2 fish');
  g.bags[0] = { holz: 0, stein: 2, obst: 0, fisch: 2 };
  const town = g.build(0, 0);
  assert.ok(town.ok && town.kind === 'stadt');
  assert.deepEqual(g.build(0, 0), { ok: false, error: 'maxed' });
  assert.deepEqual(g.build(0, 4), { ok: false, error: 'maxed' }, 'jetties do not grow');
  // points: town 2 + hut 1 + jetty 1; seat 0 has the most tiles
  assert.equal(g.points(0), 4);
  assert.deepEqual(g.bonusSeats(), [0]);
  assert.equal(g.finalScore(0), 6);
  assert.equal(g.finalScore(1), 1);
});

test('besiedeln: the merchant', () => {
  const g = new IslandEngine(2, { island: tiny() });
  g.bags[0] = { holz: TRADE_RATE, stein: 0, obst: 0, fisch: 0 };
  assert.deepEqual(g.trade(0, 'holz', 'holz'), { ok: false, error: 'illegal' });
  assert.deepEqual(g.trade(0, 'stein', 'holz'), { ok: false, error: 'cost' });
  assert.deepEqual(g.trade(0, 'holz', 'fisch'), { ok: true });
  assert.deepEqual(g.bags[0], { holz: 0, stein: 0, obst: 0, fisch: 1 });
  assert.equal(botTrade({ holz: 3, stein: 0, obst: 0, fisch: 0 }), null, 'bots keep a little');
  assert.deepEqual(botTrade({ holz: 5, stein: 1, obst: 0, fisch: 2 }), { a: 'trade', give: 'holz', get: 'obst' });
});

test('besiedeln: random games fill the island and score sensibly', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const seats = 2 + (seed % 7);
    const g = new IslandEngine(seats, { rng: seeded(seed) });
    for (let round = 0; round < 12; round++) {
      g.startRound();
      for (let k = 0; k < 40; k++) {
        const s = k % seats;
        const a = g.botAction(s);
        if (!a) continue;
        const r = a.a === 'build' ? g.build(s, a.tile) : g.trade(s, a.give, a.get);
        assert.ok(r.ok, JSON.stringify(a));
      }
    }
    for (const b of g.bags) for (const v of Object.values(b)) assert.ok(v >= 0, 'never negative');
    const owned = g.map.filter((t) => t.o !== null).length;
    assert.ok(owned > seats * 2, `seed ${seed}: the island got settled (${owned} tiles)`);
    const total = g.bags.reduce((a, _, s) => a + g.points(s), 0);
    assert.equal(total, g.map.reduce((a, t) => a + (t.o !== null ? t.l : 0), 0));
  }
});

// -------------------------------------------------------------------- e2e

let srv;
before(async () => { srv = await startServer(); });
after(() => srv?.stop());

test('besiedeln: intro, harvest, building first come first served, rounds end early, podium', { timeout: 90_000 }, async () => {
  const { host, phones, by } = await setupTable(srv, ['Ada', 'Ben', 'Cem']);
  host.send({ t: 'start', gameId: 'besiedeln', settings: { rounds: 4, buildTime: 60 } });
  const intro = await host.game('intro');
  assert.equal(intro.board.seats.length, 3);
  assert.equal(intro.board.map.filter((t) => t.o !== null).length, 3, 'one hut each');
  const ada = by(intro.board.seats[0].pid);
  const pi = await ada.ws.game('intro');
  assert.equal(pi.seat, 0);

  host.send({ t: 'next' });
  const harvest = await host.game('play', (d) => d.board.phase === 'harvest');
  assert.equal(harvest.board.round, 1);
  // building during the harvest is ignored; then the build phase
  const build = await ada.ws.game('play', (d) => d.board.phase === 'build', 10_000, 'build phase');
  const tile = build.can.huette[0] ?? build.can.steg[0];
  assert.ok(tile !== undefined, 'something to build at the start');
  ada.ws.send({ t: 'game', a: 'build', tile });
  const v = await host.game('play', (d) => d.board.map[tile].o === 0);
  assert.equal(v.board.seats[0].tiles, 2);
  // the same tile again: taken (by the builder: maxed or out of options)
  const other = by(intro.board.seats[1].pid);
  other.ws.send({ t: 'game', a: 'build', tile });
  const err = await other.ws.event((e) => e.e === 'error');
  assert.ok(['taken', 'not_adjacent', 'storm'].includes(err.error), err.error);

  // everybody "Fertig" every round → the rounds go by without waiting for the timer
  for (const ph of phones) {
    ph.ws.ws.on('message', (raw) => {
      const m = JSON.parse(String(raw));
      const d = m.t === 'view' && m.view?.screen === 'game' ? m.view.data : null;
      if (d?.screen === 'play' && d.board.phase === 'build' && !d.board.seats[d.seat].done) ph.ws.send({ t: 'game', a: 'done' });
    });
  }
  for (const ph of phones) ph.ws.send({ t: 'game', a: 'done' });
  const end = await host.game('play', (d) => d.board.phase === 'end', 60_000, 'the end');
  assert.equal(end.board.round, 4);
  assert.ok(end.bonus.length >= 1);
  host.send({ t: 'next' });
  const podium = await host.view('podium', 5000);
  assert.equal(podium.view.ranking.length, 3);
  assert.ok(podium.view.ranking.every((r) => /Punkte/.test(r.label)));
  host.send({ t: 'lobby' });
  for (const ph of phones) ph.ws.close();
  host.close();
});
