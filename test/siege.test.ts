// Turmsturm: the maps, a half (gold, towers, monsters, paths, buying together), the balance with
// bots on both sides, and a game of two halves over the network.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  along,
  ASK_MS,
  CELL,
  H,
  HEARTS,
  LENGTHS,
  MAP_IDS,
  MAPS,
  OPENINGS,
  PREP_MS,
  px,
  sellValue,
  TICK_MS,
  TOWER,
  UNIT,
  UNIT_CAP,
  UNITS,
  W,
  WAVE_MS,
  wayOf,
  type Length,
  type MapId,
  type UnitId,
} from '../shared/games/siege.ts';
import { rng } from '../shared/rng.ts';
import { World, type WorldEvent, type WorldOptions } from '../server/games/siege/world.ts';
import { cleanAct } from '../server/games/siege/index.ts';
import { plan } from '../server/games/siege/bot.ts';
import { setupTable, startServer, type Msg, type TestServer } from './helpers.ts';

const DT = TICK_MS / 1000;

function world(o: Partial<WorldOptions> = {}) {
  return new World({
    map: 'meadow',
    length: 'normal',
    attack: ['a0', 'a1'],
    defend: ['d0', 'd1'],
    startAt: PREP_MS,
    now: 0,
    target: null,
    random: rng(1),
    ...o,
  });
}

function run(w: World, ms: number) {
  const ev: WorldEvent[] = [];
  for (let t = 0; t < ms; t += TICK_MS) ev.push(...w.step(DT, w.now + TICK_MS));
  return ev;
}
const rich = (w: World) => w.players.forEach((p) => (p.gold = 10_000));
/** only what the test sends */
const quiet = (w: World) => {
  w.wave = 9;
  w.startAt = w.now;
  w.nextAt = Infinity;
};

describe('siege: the maps', () => {
  for (const id of MAP_IDS)
    test(`${id}: every path ends at the castle, sites are free and useful`, () => {
      const map = MAPS[id];
      assert.equal(map.routes.length, OPENINGS.length + 1);
      const ways = map.routes.map(wayOf);
      map.routes.forEach((route, r) => {
        assert.deepEqual(route.at(-1), map.castle);
        route.forEach((p, i) => {
          if (!i) return;
          const [dx, dy] = [p[0] - route[i - 1][0], p[1] - route[i - 1][1]];
          assert.ok(!dx !== !dy, `path ${r}: straight from corner to corner`);
        });
        const [x, y] = px(route[0]);
        assert.ok(x < 0 || y < 0 || x > W || y > H, 'it starts outside of the picture');
      });
      const places = map.sites.map(px);
      places.forEach(([x, y], i) => {
        assert.ok(x > 16 && x < W - 16 && y > 60 && y < H - 12, `site ${i} is in the picture`);
        let near = Infinity;
        for (const way of ways)
          for (let s = 0; s < way.length; s += 4) {
            const [wx, wy] = along(way, s);
            near = Math.min(near, Math.hypot(wx - x, wy - y));
          }
        assert.ok(near >= CELL * 1.1, `site ${i} stands on a path (${near})`);
        assert.ok(near < TOWER.barracks.range, `site ${i} reaches no path (${near})`);
        for (let k = 0; k < i; k++) {
          const d = Math.hypot(places[k][0] - x, places[k][1] - y);
          assert.ok(d >= CELL * 1.75, `sites ${k} and ${i} are too close to tap (${d})`);
        }
      });
    });
});

describe('siege: a half', () => {
  test('gold comes with every wave, in equal shares; who is away leaves theirs to the others', () => {
    const w = world();
    const [d0, d1] = w.team('defend');
    assert.equal(d0.gold, d1.gold);
    assert.equal(w.teamGold('attack'), 0);
    run(w, PREP_MS + 100);
    assert.equal(w.wave, 1);
    const [a0, a1] = w.team('attack');
    assert.ok(a0.gold > 0 && a0.gold === a1.gold);
    a1.away = true;
    const before = a1.gold;
    run(w, WAVE_MS);
    assert.equal(w.wave, 2);
    assert.equal(a1.gold, before);
    assert.ok(a0.gold > before * 2);
  });

  test('towers: only defenders build, one per site; up to level 3; selling pays the team', () => {
    const w = world();
    rich(w);
    assert.equal(w.buy('a0', { k: 'build', site: 0, tower: 'archer' }), 'no');
    assert.equal(w.buy('d0', { k: 'build', site: 0, tower: 'archer' }), 'ok');
    assert.equal(w.buy('d1', { k: 'build', site: 0, tower: 'mage' }), 'no');
    assert.equal(w.buy('d1', { k: 'build', site: 99, tower: 'mage' }), 'no');
    assert.equal(w.buy('d1', { k: 'up', site: 0 }), 'ok', 'a teammate may upgrade it');
    assert.equal(w.buy('d1', { k: 'up', site: 0 }), 'ok');
    assert.equal(w.buy('d1', { k: 'up', site: 0 }), 'no');
    const gold = w.teamGold('defend');
    assert.equal(w.sell('a0', 0), false);
    assert.equal(w.sell('d0', 0), true);
    assert.equal(w.teamGold('defend'), gold + sellValue('archer', 3));
    assert.equal(w.towers.size, 0);
  });

  test('attackers: nothing before its wave, not on a closed path, training is for the team', () => {
    const w = world();
    rich(w);
    assert.equal(w.buy('a0', { k: 'send', unit: 'slime', route: 0 }), 'no', 'before wave 1');
    run(w, PREP_MS + 100);
    assert.equal(w.buy('a0', { k: 'send', unit: 'dragon', route: 0 }), 'no');
    assert.equal(w.buy('a0', { k: 'send', unit: 'slime', route: 1 }), 'no', 'still closed');
    assert.equal(w.buy('d0', { k: 'send', unit: 'slime', route: 0 }), 'no');
    assert.equal(w.buy('a0', { k: 'send', unit: 'slime', route: 0 }), 'ok');
    w.players.get('a1')!.gold = 0;
    assert.equal(w.buy('a1', { k: 'send', unit: 'slime', route: 0 }), 'gold');
    for (let i = 0; i < 3; i++) assert.equal(w.buy('a0', { k: 'level', unit: 'wolf' }), 'ok');
    assert.equal(w.buy('a0', { k: 'level', unit: 'wolf' }), 'no');
    w.units = [];
    w.spawn('wolf', 'a1', 0);
    assert.ok(w.units[0].hp > UNIT.wolf.hp * 1.9);
  });

  test('paths: bought from their wave on, else they open by themselves', () => {
    const w = world();
    rich(w);
    run(w, PREP_MS + 100);
    assert.equal(w.buy('a0', { k: 'route' }), 'no');
    run(w, WAVE_MS * (OPENINGS[0].from - 1));
    w.hearts = HEARTS;
    assert.equal(w.buy('a0', { k: 'route' }), 'ok');
    assert.equal(w.open, 2);
    const idle = world();
    let first = 0;
    while (idle.open < 3) {
      idle.hearts = HEARTS;
      for (const e of run(idle, 1000)) if (e.e === 'open' && !first) first = idle.wave;
    }
    assert.equal(first, OPENINGS[0].auto);
    assert.equal(idle.wave, OPENINGS[1].auto);
  });

  test('what hits what: cannons miss fliers, armour stops arrows, ghosts shrug off magic', () => {
    const lost = (tower: 'archer' | 'mage' | 'cannon', unit: UnitId) => {
      const w = world();
      rich(w);
      quiet(w);
      w.wave = 1;
      w.buy('d0', { k: 'build', site: 1, tower });
      w.spawn(unit, null, 0);
      const u = w.units[0];
      u.hp = u.max = 1e6;
      run(w, 25_000);
      return w.players.get('d0')!.score; // the damage it did
    };
    assert.equal(lost('cannon', 'bat'), 0);
    assert.ok(lost('archer', 'bat') > 0);
    assert.ok(lost('mage', 'knight') > lost('archer', 'knight'));
    assert.ok(lost('archer', 'ghost') > lost('mage', 'ghost') * 2);
  });

  test('soldiers hold a knight up, but not a ghost or a bat', () => {
    const at = (unit: UnitId, soldiers: boolean) => {
      const w = world();
      rich(w);
      quiet(w);
      if (soldiers) w.buy('d0', { k: 'build', site: 1, tower: 'barracks' });
      run(w, 3000);
      w.spawn(unit, null, 0);
      const u = w.units[0];
      u.hp = u.max = 1e6;
      u.speed = 40;
      run(w, 9000);
      return u.s;
    };
    assert.ok(at('knight', true) < at('knight', false) - 60);
    for (const free of ['ghost', 'bat'] as const)
      assert.ok(Math.abs(at(free, true) - at(free, false)) < 1);
  });

  test('a monster at the gate takes hearts; at none the half is over', () => {
    const w = world();
    quiet(w);
    w.spawn('golem', 'a0', 2);
    const ev = run(w, 40_000);
    assert.ok(ev.some((e) => e.e === 'hit' && e.hearts === 3 && e.by === 'a0'));
    assert.equal(w.hearts, HEARTS - 3);
    assert.deepEqual(w.best('attack'), { pid: 'a0', n: 3 });
    w.hearts = 1;
    w.spawn('golem', 'a0', 2);
    assert.ok(run(w, 40_000).some((e) => e.e === 'over'));
    assert.notEqual(w.held, null);
    assert.equal(w.buy('d0', { k: 'build', site: 0, tower: 'archer' }), 'no', 'it is over');
  });

  test('the second defence ends as soon as the time to beat is beaten', () => {
    const w = world({ target: 5000 });
    const ev = run(w, PREP_MS + 5200);
    assert.ok(ev.some((e) => e.e === 'over'));
    assert.ok(w.held! > 5000 && w.held! < 5100 && w.hearts > 0);
  });
});

describe('siege: buying together', () => {
  const cannon = { k: 'build', site: 3, tower: 'cannon' } as const;
  const poor = () => {
    const w = world({ defend: ['d0', 'd1', 'd2'] });
    for (const p of w.team('defend')) p.gold = 60;
    return w;
  };

  test('everybody pays an equal share once the team agrees', () => {
    const w = poor();
    assert.equal(w.buy('d0', cannon), 'gold');
    assert.equal(w.ask('d0', cannon), 'ok');
    assert.equal(w.ask('d1', cannon), 'no', 'one question at a time');
    assert.equal(w.me('d1')!.ask!.price, 100);
    assert.equal(w.me('a0')!.ask, null, 'the other team does not see it');
    assert.equal(w.vote('a0', false), false);
    w.vote('d1', true);
    assert.equal(w.vote('d1', false), false, 'one vote each');
    run(w, 100);
    assert.equal(w.towers.size, 0, 'd2 has not answered yet');
    w.vote('d2', true);
    const ev = run(w, 100);
    assert.ok(ev.some((e) => e.e === 'paid'));
    assert.equal(w.towers.get(3)?.by, 'd0');
    for (const p of w.team('defend')) assert.ok(Math.abs(p.gold - (60 - 100 / 3)) < 0.1);
  });

  test('silence is a yes, a majority against it a no; nobody pays then', () => {
    const w = poor();
    w.ask('d0', cannon);
    run(w, ASK_MS + 100);
    assert.equal(w.towers.size, 1);
    const v = poor();
    v.ask('d0', cannon);
    v.vote('d1', false);
    v.vote('d2', false);
    assert.ok(run(v, 100).some((e) => e.e === 'refused'));
    assert.equal(v.towers.size, 0);
    assert.equal(v.teamGold('defend'), 180);
    assert.equal(v.ask('d0', cannon), 'no', 'asking again has to wait');
  });

  test('the site is taken meanwhile: the question is off; too dear for all: it is not asked', () => {
    const w = poor();
    w.ask('d0', cannon);
    w.players.get('d1')!.gold = 100;
    assert.equal(w.buy('d1', { k: 'build', site: 3, tower: 'archer' }), 'ok');
    assert.ok(run(w, 100).some((e) => e.e === 'refused'));
    assert.equal(w.towers.get(3)?.tower, 'archer');
    for (const p of w.team('defend')) p.gold = 10;
    assert.equal(w.ask('d1', { ...cannon, site: 4 }), 'gold');
    // small monsters are nobody's business but one's own
    rich(w);
    quiet(w);
    assert.equal(w.ask('a0', { k: 'send', unit: 'slime', route: 0 }), 'no');
    assert.equal(w.ask('a0', { k: 'send', unit: 'golem', route: 0 }), 'ok');
  });
});

/** A half with bots; the side in `idle` does nothing. */
function botHalf(map: MapId, length: Length, a: number, d: number, seed: number, idle = '') {
  const rnd = rng(seed);
  const ids = (p: string, n: number) => Array.from({ length: n }, (_, i) => p + i);
  const w = world({ map, length, attack: ids('a', a), defend: ids('d', d), random: rnd });
  let most = 0;
  for (let i = 0; w.held === null && i < (30 * 60_000) / TICK_MS; i++) {
    if (i % 18 === 0)
      for (const p of w.players.values()) {
        if (p.side === idle) continue;
        const f = {
          map,
          half: 0,
          teams: [],
          defend: 0,
          hearts: w.hearts,
          wave: w.wave,
          startAt: w.startAt,
          nextAt: w.nextAt,
          towers: [...w.towers.values()],
          open: w.open,
          levels: w.levels,
          target: null,
          held: w.held,
        };
        const m = plan(f, w.me(p.id)!, w.now, rnd);
        if (m?.a === 'buy') m.pool ? w.ask(p.id, m.act) : w.buy(p.id, m.act);
        else if (m?.a === 'vote') w.vote(p.id, m.yes);
      }
    w.step(DT, w.now + TICK_MS);
    most = Math.max(most, w.units.length);
  }
  return { held: (w.held ?? Infinity) / 60_000, most };
}

describe('siege: the balance', () => {
  test('the castle always falls: after two to eight minutes, whatever the teams', () => {
    for (const map of MAP_IDS)
      for (const length of LENGTHS)
        for (const [a, d] of [
          [1, 1],
          [2, 3],
          [5, 5],
        ]) {
          const { held, most } = botHalf(map, length, a, d, 7);
          const what = `${map} ${length} ${a}v${d}: ${held.toFixed(1)} min`;
          assert.ok(held > 2 && held < 8, what);
          assert.ok(most <= UNIT_CAP, what);
        }
  });
  test('it falls without attackers, too – later; without defenders at once', () => {
    const mean = (idle: string) =>
      [1, 2, 3].reduce((s, seed) => s + botHalf('canyon', 'normal', 2, 2, seed, idle).held, 0) / 3;
    const [both, noAttack, noDefence] = ['', 'attack', 'defend'].map(mean);
    assert.ok(noAttack > both && noAttack < 12, `${noAttack} > ${both}`);
    assert.ok(noDefence < 2, `${noDefence}`);
  });
});

test('siege: nonsense from a phone is dropped', () => {
  for (const bad of [
    null,
    'x',
    {},
    { k: 'build', site: -1, tower: 'archer' },
    { k: 'build', site: 1.5, tower: 'archer' },
    { k: 'build', site: '1', tower: 'archer' },
    { k: 'build', site: 1, tower: 'toString' },
    { k: 'send', unit: '__proto__', route: 0 },
    { k: 'send', unit: 'slime' },
    { k: 'level', unit: 3 },
  ])
    assert.equal(cleanAct(bad), null, JSON.stringify(bad));
  assert.deepEqual(cleanAct({ k: 'send', unit: 'slime', route: 0, extra: 1 }), {
    k: 'send',
    unit: 'slime',
    route: 0,
  });
  assert.equal(UNITS.length, 7);
});

describe('siege over the network', () => {
  let srv: TestServer;
  before(async () => {
    srv = await startServer({ env: { BETA_GAMES: '1' } });
  });
  after(() => srv?.stop());

  test(
    'a defender builds, buys with the team, the phones see the field',
    { timeout: 30_000 },
    async () => {
      const { host, phones } = await setupTable(srv, ['Ada', 'Bo', 'Cy', 'Di']);
      host.send({ t: 'select', gameId: 'siege' });
      await host.wait((m) => m.t === 'room' && m.selectedGame === 'siege');
      phones.forEach((p, i) => p.ws.send({ t: 'team', team: i % 2 }));
      await host.wait(
        (m) => m.t === 'room' && phones.every((p, i) => m.teams.of[p.pid] === i % 2),
        3000,
        'teams',
      );
      host.send({ t: 'start', gameId: 'siege', settings: { map: 'pass', length: 'short' } });
      const intro = await host.game('intro');
      assert.equal(intro.map, 'pass');
      host.send({ t: 'next' });
      const play = await host.game('play');
      assert.equal(play.field.hearts, HEARTS);
      const members: string[] = play.field.teams[play.field.defend].members;
      const [d0, d1] = phones.filter((p) => members.includes(p.pid));
      const a0 = phones.find((p) => !members.includes(p.pid))!;
      const mine = await d0.ws.game('play');
      assert.equal(mine.me.side, 'defend');
      assert.equal((await a0.ws.game('play')).me.side, 'attack');

      a0.ws.send({ t: 'game', a: 'buy', act: { k: 'build', site: 0, tower: 'archer' } });
      await a0.ws.event((e: Msg) => e.e === 'denied', 3000, 'an attacker builds nothing');
      d0.ws.send({ t: 'game', a: 'buy', act: { k: 'build', site: 0, tower: 'cannon' } });
      const built = await a0.ws.game('play', (d: Msg) => d.field.towers.length === 1);
      assert.deepEqual(built.field.towers[0], { site: 0, tower: 'cannon', level: 1, by: d0.pid });
      // the rest of the own purse is not enough for the next one: the team pays
      const now = await d0.ws.game('play', (d: Msg) => d.me.gold < mine.me.gold);
      assert.ok(now.me.gold < 100 && now.me.teamGold >= 100);
      const act = { k: 'build', site: 4, tower: 'cannon' };
      d0.ws.send({ t: 'game', a: 'buy', act });
      await d0.ws.event((e: Msg) => e.e === 'denied' && e.why === 'gold', 3000, 'too dear');
      d0.ws.send({ t: 'game', a: 'buy', act, pool: true });
      const asked = await d1.ws.game('play', (d: Msg) => d.me.ask);
      assert.equal(asked.me.ask.by, d0.pid);
      d1.ws.send({ t: 'game', a: 'vote', yes: true });
      await d1.ws.event((e: Msg) => e.e === 'paid' && e.share > 0, 3000, 'my share');
      await host.game('play', (d: Msg) => d.field.towers.length === 2);
      // the soldiers and monsters come to the phones as well as to the TV
      await a0.ws.event((e: Msg) => e.e === 'tick', 3000, 'the field on a phone');
      host.send({ t: 'abort' });
      host.close();
      for (const p of phones) p.ws.close();
    },
  );
});
