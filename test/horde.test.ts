// Hordenalarm: the maps, the world (moving, shooting, levels, zombies, bites, revives, waves, the
// boss), the bot, and a game over the network with bots.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMap,
  furnished,
  distanceField,
  maxHpOf,
  solid,
  wavePlan,
  xpFor,
  MAPS,
  MAP_H,
  MAP_W,
  REVIVE_MS,
  TICK_MS,
  WEAPON,
  P_ALIVE,
  BOSS_WINDUP_MS,
  FLOOR,
  GATE,
  LIQUID,
  THING,
  WALL,
  type MapId,
} from '../shared/games/horde.ts';
import { bodyBlocked } from '../shared/kit/move.ts';
import { LOOKS } from '../shared/games/horde-levels.ts';
import { DECAL_IDS } from '../shared/pixels/decals.ts';
import type { Model, ModelPack } from '../shared/models/model.ts';
import { World, type WorldEvent } from '../server/games/horde/world.ts';
import { botInput, type BotState } from '../server/games/horde/bot.ts';
import { createBotBrain, type BotMsg } from '../server/botbrain.ts';
import { startServer, setupTable, sleep, type Msg, type TestServer } from './helpers.ts';

const DT = TICK_MS / 1000;

/** a fixed random: always the middle */
const half = () => 0.5;

/** A world on an empty map (only the border walls), survivors at the given points. */
function world(at: [number, number][], { map = 'halle' as MapId, empty = true } = {}) {
  const w = new World({ map, pids: at.map((_, i) => `p${i}`), difficulty: 'normal', random: half });
  if (empty)
    for (let y = 1; y < w.h - 1; y++)
      for (let x = 1; x < w.w - 1; x++) w.tiles[y * w.w + x] = FLOOR;
  at.forEach(([x, y], i) => {
    w.survivors[i].x = x;
    w.survivors[i].y = y;
  });
  return w;
}

function run(w: World, t0: number, ms: number): { now: number; ev: WorldEvent[] } {
  const ev: WorldEvent[] = [];
  let now = t0;
  for (let t = 0; t < ms; t += TICK_MS) {
    now += TICK_MS;
    ev.push(...w.step(DT, now));
  }
  return { now, ev };
}

describe('horde: maps', () => {
  for (const id of MAPS) {
    test(`map ${id}: size, spawns, gates, everything reachable`, () => {
      const m = buildMap(id);
      assert.equal(m.tiles.length, MAP_W * MAP_H);
      assert.ok(m.spawns.length >= 4, 'room for four players at least');
      assert.ok(m.gates.length >= 2, 'gates for the zombies');
      // the border is closed except for the gates
      for (let x = 0; x < m.w; x++)
        for (const y of [0, m.h - 1])
          assert.ok(
            solid(m.tiles[y * m.w + x]) || m.gates.some(([gx, gy]) => gx === x && gy === y),
            `border ${x},${y}`,
          );
      const [sx, sy] = m.spawns[0];
      const d = distanceField(m.tiles, m.w, m.h, [sy * m.w + sx]);
      for (let i = 0; i < m.tiles.length; i++)
        if (!solid(m.tiles[i]))
          assert.ok(d[i] >= 0, `tile ${i % m.w},${Math.floor(i / m.w)} reachable`);
    });
  }
});

// the furnished maps: what the server blocks is what the TV shows
describe('horde: furnished maps', () => {
  /** how many tiles a model covers on the TV (24 px per metre, a tile is 32) */
  const covers = (m: Model, turn = 0, scale = 1): [number, number] => {
    if (!m.solid) return [0, 0];
    const k = 0.75 * scale;
    if ('r' in m.solid) return [m.solid.r * 2 * k, m.solid.r * 2 * k];
    const [c, s] = [Math.abs(Math.cos(turn)), Math.abs(Math.sin(turn))];
    const { w, d } = m.solid;
    return [(w * c + d * s) * k, (w * s + d * c) * k];
  };

  for (const [id, look] of Object.entries(LOOKS)) {
    test(`${id}: every thing blocks the tiles its model covers, nothing else does`, async () => {
      const packs = await Promise.all(
        look.packs.map(
          (p) => import(`../shared/models/packs/${p}.ts`) as Promise<{ PACK: ModelPack }>,
        ),
      );
      const models = new Map(packs.flatMap((p) => p.PACK.models).map((m) => [m.id, m]));
      const get = (name: string) => {
        const m = models.get(name);
        assert.ok(m, `${name} is in one of ${look.packs.join(', ')}`);
        return m;
      };
      const map = buildMap(id as MapId);
      for (const t of furnished(id as MapId)!.things) {
        const want = covers(get(t.model), t.turn, t.scale).map((v) => Math.max(1, Math.round(v)));
        assert.deepEqual([t.w, t.h], want, `${t.model} at ${t.x},${t.y}`);
        assert.equal(map.tiles[t.y * map.w + t.x], THING);
      }
      for (const d of look.deco) {
        const size = Math.max(...covers(get(d.model), d.turn, d.scale));
        assert.ok(size <= 0.61, `${d.model} is too big (${size}) to walk through`);
        const tile = map.tiles[Math.floor(d.y) * map.w + Math.floor(d.x)];
        assert.ok(tile === FLOOR || tile === GATE, `${d.model} at ${d.x},${d.y} stands on floor`);
      }
      if ('model' in look.hole) get(look.hole.model);
      for (const d of look.decals) assert.ok(DECAL_IDS.includes(d.id), d.id);
    });
  }

  test('zombies come out of holes inside the map, too', () => {
    for (const id of Object.keys(LOOKS) as MapId[]) {
      const m = buildMap(id);
      const inside = m.gates.filter(([x, y]) => x > 0 && y > 0 && x < m.w - 1 && y < m.h - 1);
      assert.ok(inside.length >= 4, `${id}: ${inside.length} holes`);
    }
  });

  test('liquids: shots fly over them, survivors and zombies have to walk around', () => {
    const w = world([[5.5, 7.5]]);
    // a canal between them, with a bridge at the top
    for (let y = 3; y < w.h - 1; y++) for (const x of [8, 9]) w.tiles[y * w.w + x] = LIQUID;
    const z = w.addZombie('walker', 10.8, 7.5, 0);
    z.speed = 0;
    w.input('p0', 0, 0, 1, 0);
    let r = run(w, 0, 1500);
    assert.equal(r.ev.filter((e) => e.e === 'kill').length, 1, 'shot across the canal');
    // walking: the bank stops the survivor
    w.input('p0', 1, 0, 0, 0);
    r = run(w, r.now, 1500);
    assert.ok(w.survivors[0].x < 8, `stopped at the bank (${w.survivors[0].x})`);
    // a zombie right across does not stand there and stare: it takes the bridge
    w.input('p0', 0, 0, 0, 0);
    w.survivors[0].hp = 1e6;
    w.addZombie('runner', 10.4, 7.5, r.now);
    r = run(w, r.now, 9000);
    assert.ok(
      r.ev.some((e) => e.e === 'hit'),
      'it came over the bridge',
    );
  });

  test('every zombie finds its way out of its gate, on every map', () => {
    for (const id of MAPS) {
      const m = buildMap(id);
      const [sx, sy] = m.spawns[0];
      const w = world([[sx + 0.5, sy + 0.5]], { map: id, empty: false });
      w.survivors[0].hp = 1e9;
      for (const [x, y] of m.gates) w.addZombie('brute', x + 0.5, y + 0.5, 0).speed = 5;
      run(w, 0, 14_000);
      for (const z of w.zombies) {
        const far = Math.hypot(z.x - sx - 0.5, z.y - sy - 0.5);
        assert.ok(far < 7, `${id}: a brute is stuck at ${z.x.toFixed(1)},${z.y.toFixed(1)}`);
      }
    }
  });
});

describe('horde: the world', () => {
  test('walking: the stick moves, walls stop', () => {
    const w = world([[5.5, 5.5]]);
    w.input('p0', 1, 0, 0, 0);
    run(w, 0, 500);
    // 16 ticks of 33 ms at 4 tiles per second
    assert.ok(
      Math.abs(w.survivors[0].x - (5.5 + 16 * DT * 4)) < 0.01,
      `about 2 tiles in 0.5 s (${w.survivors[0].x})`,
    );
    // a wall at x = 9: the survivor stops in front of it
    for (let y = 1; y < w.h - 1; y++) w.tiles[y * w.w + 9] = WALL;
    run(w, 1000, 1500);
    assert.ok(
      w.survivors[0].x < 9 - 0.29 && w.survivors[0].x > 8.5,
      `stopped at the wall (${w.survivors[0].x})`,
    );
  });

  test('the pistol: endless, a walker takes three shots', () => {
    const w = world([[5.5, 7.5]]);
    const z = w.addZombie('walker', 10.5, 7.5, 0);
    z.speed = 0;
    w.input('p0', 0, 0, 1, 0);
    const { ev } = run(w, 0, 1500);
    const kills = ev.filter((e) => e.e === 'kill');
    assert.equal(kills.length, 1, 'the walker is down');
    assert.equal(w.zombies.length, 0);
    assert.equal(w.survivors[0].kills, 1);
    assert.ok(ev.filter((e) => e.e === 'shot').length >= 3);
  });

  test('levels: XP unlock the SMG at level 2, with ammo – and it goes back to the pistol when empty', () => {
    const w = world([[5.5, 7.5]]);
    const s = w.survivors[0];
    const ev: WorldEvent[] = [];
    w.gainXp(s, xpFor(1), ev);
    assert.equal(s.level, 2);
    assert.equal(s.weapon, 'smg', 'the new weapon goes into the hand');
    assert.equal(s.ammo.smg, WEAPON.smg.ammo / 2);
    assert.deepEqual(
      ev.map((e) => e.e === 'level' && e.unlock),
      ['smg'],
    );
    s.ammo.smg = 2;
    w.input('p0', 0, 0, 0, 1);
    run(w, 0, 600);
    assert.equal(s.ammo.smg, 0);
    assert.equal(s.weapon, 'pistol');
    assert.equal(w.cycle('p0', 1), false, 'nothing else to switch to');
    s.ammo.smg = 10;
    assert.equal(w.cycle('p0', 1), true);
    assert.equal(s.weapon, 'smg');
  });

  test('the grenade launcher hits everybody around the burst', () => {
    const w = world([[3.5, 7.5]]);
    const s = w.survivors[0];
    s.level = 7;
    s.weapons = ['pistol', 'launcher'];
    s.weapon = 'launcher';
    s.ammo.launcher = 3;
    for (const dy of [-0.6, 0, 0.6]) w.addZombie('walker', 8.5, 7.5 + dy, 0).speed = 0;
    w.input('p0', 0, 0, 1, 0);
    const { ev } = run(w, 0, 900);
    assert.ok(
      ev.some((e) => e.e === 'boom'),
      'it burst',
    );
    assert.equal(ev.filter((e) => e.e === 'kill').length, 3, 'all three in one go');
  });

  test('zombies find the way around a wall and bite', () => {
    const w = world([[5.5, 7.5]]);
    // a wall between them with a gap at the top
    for (let y = 3; y < w.h - 1; y++) w.tiles[y * w.w + 10] = WALL;
    const z = w.addZombie('walker', 14.5, 7.5, 0);
    z.speed = 3;
    const { ev } = run(w, 0, 12_000);
    assert.ok(
      ev.some((e) => e.e === 'hit'),
      'it got there and bit',
    );
    assert.ok(w.survivors[0].hp < maxHpOf(1));
  });

  test('down, and back up by a teammate standing next to them', () => {
    const w = world([
      [5.5, 7.5],
      [5.5, 8.4],
    ]);
    const [a, b] = w.survivors;
    a.hp = 5;
    const z = w.addZombie('walker', 6.2, 7.5, 0);
    z.speed = 0;
    let r = run(w, 0, 200);
    assert.ok(r.ev.some((e) => e.e === 'down' && e.pid === 'p0'));
    assert.equal(a.alive, false);
    w.zombies = [];
    r = run(w, r.now, REVIVE_MS + 300);
    assert.ok(r.ev.some((e) => e.e === 'revive' && e.pid === 'p0' && e.by === 'p1'));
    assert.equal(a.alive, true);
    assert.ok(a.hp > 0);
    assert.equal(b.revives, 1);
  });

  test('a wave: its zombies come through the gates; the wave is beaten when all are gone', () => {
    const w = world([[13.5, 7.5]], { empty: false });
    const plan = wavePlan(1, 1, 'normal');
    w.startWave(plan, 0);
    assert.equal(w.left(), plan.count);
    const r = run(w, 0, 3000);
    assert.ok(w.zombies.length > 0, 'some came in');
    for (const z of w.zombies)
      assert.ok(
        w.map.gates.some(([gx, gy]) => Math.hypot(gx + 0.5 - z.x, gy + 0.5 - z.y) < 4),
        'near a gate',
      );
    // beat them all
    for (const z of [...w.zombies]) w.hurt(z, 1e6, 'p0', r.now, []);
    w.zombies = [];
    w.queue = [];
    assert.equal(w.left(), 0);
  });

  test('wave 5 brings a boss that winds up and charges', () => {
    assert.equal(wavePlan(5, 2, 'normal').boss, true);
    assert.equal(wavePlan(4, 2, 'normal').boss, false);
    const w = world([[5.5, 7.5]]);
    const boss = w.addZombie('boss', 12.5, 7.5, 0);
    boss.speed = 0;
    boss.nextCharge = 0;
    boss.nextSummon = 1e12;
    run(w, 0, 100);
    assert.ok(boss.windupUntil > 0, 'winding up');
    const x0 = boss.x;
    run(w, 100, BOSS_WINDUP_MS + 400);
    assert.ok(boss.x < x0 - 1.5, `it charged at the player (${x0} → ${boss.x})`);
  });

  test('two brutes in a gap one tile wide do not jam for good', () => {
    const w = world([[5.5, 7.5]]);
    w.survivors[0].hp = 1e9;
    // a wall with one gap, two tiles long
    for (let y = 1; y < w.h - 1; y++)
      if (y !== 12) for (const x of [14, 15]) w.tiles[y * w.w + x] = WALL;
    // side by side in front of it, both want in first
    w.addZombie('brute', 16.6, 12.1, 0);
    w.addZombie('brute', 16.6, 12.9, 0);
    run(w, 0, 20_000);
    for (const z of w.zombies) assert.ok(z.x < 14, `one is still at ${z.x.toFixed(1)}`);
  });

  test('the walkers a boss calls never start in a wall', () => {
    let n = 0;
    for (let i = 0; i < 400; i++) {
      const w = world([[5.5, 3.5]]);
      w.rand = () => i / 400;
      const boss = w.addZombie('boss', 10.5, 7.5, 0);
      // walls around it: a room of 4 × 4 tiles
      for (let k = 8; k < 13; k++)
        for (const [x, y] of [
          [k, 5],
          [k, 10],
          [8, k - 3],
          [13, k - 3],
        ])
          w.tiles[y * w.w + x] = WALL;
      // where they start (in the same step they already walk on)
      const add = w.addZombie.bind(w);
      w.addZombie = (kind, x, y, now) => {
        n++;
        const z = add(kind, x, y, now);
        assert.ok(!bodyBlocked(w.grid, x, y, z.r), `in a wall at ${x},${y}`);
        return z;
      };
      boss.nextSummon = 0;
      w.step(DT, 1);
    }
    assert.ok(n > 20, `it called some (${n})`);
  });

  test('the bot aims at the zombie it can see and backs off when it is close', () => {
    const w = world([[5.5, 7.5]]);
    w.addZombie('walker', 7.5, 7.5, 0);
    const t = w.tick(0);
    const s: BotState = {
      w: w.w,
      h: w.h,
      tiles: w.tiles,
      order: w.order,
      rows: t.p,
      zombies: t.z,
      pickups: t.k,
      me: w.me('p0'),
    };
    const inp = botInput(s, 0);
    assert.ok(inp.ax > 0.9, 'aims right');
    assert.ok(inp.mx < 0, 'walks away');
    assert.ok(t.p[0][3] & P_ALIVE);
  });
});

// ------------------------------------------------------------------ over the network

describe('horde over the network', () => {
  let srv: TestServer;
  before(async () => {
    srv = await startServer();
  });
  after(async () => {
    await srv?.stop();
  });

  test(
    'horde: views, ticks, the sticks move the player, the weapon switch',
    { timeout: 30_000 },
    async () => {
      const { host, phones } = await setupTable(srv, ['Ada', 'Bo']);
      host.send({
        t: 'start',
        gameId: 'horde',
        settings: { waves: 3, map: 'halle', difficulty: 'easy' },
      });
      const intro = await host.game('intro');
      assert.equal(intro.map, 'halle');
      host.send({ t: 'next' });
      const play = await host.game('play');
      assert.equal(play.order.length, 2);
      assert.equal(play.tiles.length, play.w * play.h);
      const me = phones[0];
      const pv = await me.ws.game('play');
      assert.equal(pv.me, me.pid);
      assert.deepEqual(pv.weapons, ['pistol']);
      const t0 = await host.event((e: Msg) => e.e === 'tick', 3000, 'ticks on the TV');
      const i = play.order.indexOf(me.pid);
      const x0 = t0.p[i][0];
      // the countdown: then walk right and shoot down
      await sleep(Math.max(0, pv.phaseEndsAt - Date.now()) + 200);
      me.ws.send({ t: 'game', a: 'in', mx: 'nonsense', my: 0, ax: 0, ay: 0 });
      me.ws.send({ t: 'game', a: 'in', mx: 1, my: 0, ax: 0, ay: 1 });
      await host.event((e: Msg) => e.e === 'shot' && e.pid === me.pid, 3000, 'a shot');
      const moved = await host.event(
        (e: Msg) => e.e === 'tick' && e.p[i][0] > x0 + 100,
        3000,
        'walked a tile',
      );
      assert.ok(moved.p[i][0] > x0);
      await me.ws.event(
        (e: Msg) => e.e === 'tick' && Array.isArray(e.me),
        3000,
        'own numbers on the phone',
      );
      me.ws.send({ t: 'game', a: 'weapon', d: 1 });
      me.ws.send({ t: 'game', a: 'in', mx: 0, my: 0, ax: 0, ay: 0 });
      host.send({ t: 'abort' });
      await sleep(200);
      host.close();
      for (const p of phones) p.ws.close();
    },
  );

  test(
    'horde: a phone that shows the arena gets every tick and the effects, the others do not',
    { timeout: 30_000 },
    async () => {
      const { host, phones } = await setupTable(srv, ['Cy', 'Di']);
      host.send({ t: 'start', gameId: 'horde', settings: { waves: 3, map: 'friedhof' } });
      const [me, other] = phones;
      const intro = await me.ws.game('intro');
      assert.equal(intro.map, 'friedhof', 'the phone can paint the map during the intro');
      host.send({ t: 'next' });
      const pv = await me.ws.game('play');
      const isFx = (e: Msg) => e.e === 'arena';
      /** the ticks of a second on the phones, as a share of the TV's */
      const ticks = async () => {
        const all = [host, ...phones.map((p) => p.ws)];
        for (const c of all) c.msgs = [];
        await sleep(1000);
        const [tv, ...pads] = all.map(
          (c) => c.msgs.filter((m: Msg) => m.t === 'gameEvent' && m.data.e === 'tick').length,
        );
        assert.ok(tv >= 10, `ticks on the TV (${tv})`);
        return pads.map((n) => n / tv);
      };
      me.ws.send({ t: 'game', a: 'view', on: 'yes' });
      const pads = await ticks();
      assert.ok(
        pads.every((n) => n > 0.2 && n < 0.5),
        `the pads get every third (${pads})`,
      );
      me.ws.send({ t: 'game', a: 'view', on: true });
      await sleep(100);
      const [all, third] = await ticks();
      assert.ok(all > 0.85, `every tick for the arena (${all})`);
      assert.ok(third < 0.5, `still every third for the other phone (${third})`);
      // what happens in the arena: the wave, and the shots of the others
      const wave = await me.ws.event((e: Msg) => isFx(e) && e.fx.e === 'wave', 5000, 'wave 1');
      assert.equal(wave.fx.n, 1);
      const inWave = await me.ws.game('play', (d: Msg) => d.phase === 'fight');
      assert.ok(inWave.left > 0, 'zombies left');
      await sleep(Math.max(0, pv.phaseEndsAt - Date.now()));
      other.ws.send({ t: 'game', a: 'in', mx: 0, my: 0, ax: 1, ay: 0 });
      await me.ws.event(
        (e: Msg) => isFx(e) && e.fx.e === 'shot' && e.fx.pid === other.pid,
        3000,
        'a shot of the other player',
      );
      assert.equal(await other.ws.event(isFx, 300).catch(() => null), null, 'only who asks');
      me.ws.send({ t: 'game', a: 'view', on: false });
      await sleep(200);
      const off = await ticks();
      assert.ok(off[0] < 0.5, `switched off (${off[0]})`);
      host.send({ t: 'abort' });
      await sleep(200);
      host.close();
      for (const p of phones) p.ws.close();
    },
  );

  test('horde: three bots play one wave to its end', { timeout: 120_000 }, async () => {
    const { host, phones } = await setupTable(srv, ['Bot0', 'Bot1', 'Bot2']);
    const brains = phones.map((p) =>
      createBotBrain({ send: (m: BotMsg) => p.ws.send({ t: 'game', ...m }), speed: 0.3 }),
    );
    phones.forEach((p, i) =>
      p.ws.ws.on('message', (d) => brains[i].onMessage(JSON.parse(String(d)))),
    );
    const seen = { kill: 0, shot: 0 };
    host.ws.on('message', (d) => {
      const m = JSON.parse(String(d));
      if (m.t === 'gameEvent' && m.data.e in seen) seen[m.data.e as keyof typeof seen]++;
    });
    host.send({
      t: 'start',
      gameId: 'horde',
      settings: { waves: 1, map: 'kreuzung', difficulty: 'easy' },
    });
    await host.game('intro');
    host.send({ t: 'next' });
    const end = await host.game('play', (d: Msg) => d.result !== null, 100_000);
    assert.ok(seen.shot > 20, `the bots shot (${seen.shot})`);
    assert.ok(seen.kill >= 3, `and beat zombies (${seen.kill})`);
    assert.equal(end.result, 'won', 'three bots beat the first wave on easy');
    host.send({ t: 'abort' });
    await sleep(300);
    for (const b of brains) b.stop();
    host.close();
    for (const p of phones) p.ws.close();
  });
});
