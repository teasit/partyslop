// Zombie Überleben: the world (map, walking, loot and inventory, crafting, weapons, zombies,
// barricades, going down and being revived, hunger), the bot, and games over the network.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWorld, darkness, decodeTiles, encodeTiles, layoutOf, reachable, solid, unpackAngle,
  BARRICADE, BTN_ATTACK, BTN_USE, DOWN_MS, FLOOR, GRASS, INV_SLOTS, P_ALIVE, P_DOWN, REVIVE_MS, STUMP, TICK_MS, TREE, WALL, WATER,
} from '../shared/games/zombie.ts';
import { World, type WorldEvent } from '../server/games/zombie/world.ts';
import { botAction, botPad, pathDir, type ZombieBotState } from '../server/games/zombie/bot.ts';
import { createBotBrain, type BotMsg } from '../server/botbrain.ts';
import { startServer, setupTable, sleep, type Msg, type TestServer } from './helpers.ts';

const DT = TICK_MS / 1000;

/** A world with a flat meadow (trees only on the border), no loot, no zombies, survivors at the given spots. */
function flat(at: [number, number][], difficulty: 'easy' | 'normal' | 'hard' = 'normal') {
  const pids = at.map((_, i) => `p${i}`);
  const w = new World({ seed: 7, pids, difficulty });
  for (let y = 0; y < w.h; y++) for (let x = 0; x < w.w; x++) w.tiles[y * w.w + x] = x === 0 || y === 0 || x === w.w - 1 || y === w.h - 1 ? TREE : GRASS;
  w.loot = [];
  w.zombies = [];
  w.target = 0;
  at.forEach(([x, y], i) => {
    w.players[i].x = x;
    w.players[i].y = y;
  });
  return w;
}

/** Runs the world for `ms` (from `t0`), collecting the events. `each` runs before every step. */
function run(w: World, t0: number, ms: number, each?: (now: number) => void): { now: number; ev: WorldEvent[] } {
  const ev: WorldEvent[] = [];
  let now = t0;
  for (let t = 0; t < ms; t += TICK_MS) {
    now += TICK_MS;
    each?.(now);
    ev.push(...w.step(DT, now));
  }
  return { now, ev };
}

const kinds = (ev: WorldEvent[]) => ev.map((e) => e.e);

// ------------------------------------------------------------------ the map

test('zombie: the world is the same for the same seed; houses, loot and spawns are reachable from the camp', () => {
  const a = buildWorld(123), b = buildWorld(123), c = buildWorld(124);
  assert.deepEqual(a.tiles, b.tiles);
  assert.notDeepEqual(a.tiles, c.tiles);
  for (let seed = 1; seed <= 40; seed++) {
    const m = buildWorld(seed);
    assert.ok(m.houses.length >= 8, `seed ${seed}: a town (${m.houses.length} houses)`);
    const [sx, sy] = m.spawns[0];
    const reach = reachable(m.tiles, m.w, m.h, sx, sy);
    for (const [x, y] of m.spawns) assert.ok(reach[y * m.w + x], `seed ${seed}: spawn ${x},${y} free`);
    for (const s of m.lootSpots) assert.ok(reach[s.y * m.w + s.x], `seed ${seed}: loot at ${s.x},${s.y} reachable`);
    for (const hs of m.houses) {
      let inside = false;
      for (let y = hs.y + 1; y < hs.y + hs.h - 1; y++) for (let x = hs.x + 1; x < hs.x + hs.w - 1; x++) if (m.tiles[y * m.w + x] === FLOOR && reach[y * m.w + x]) inside = true;
      assert.ok(inside, `seed ${seed}: house at ${hs.x},${hs.y} has a way in`);
    }
    // a natural border: nobody walks off the map
    assert.ok(solid(m.tiles[0]), `seed ${seed}: forest in the corner`);
    assert.ok(!reach[0] && !reach[m.w - 1], `seed ${seed}: corners are forest`);
  }
  assert.equal(decodeTiles(encodeTiles(a.tiles)).join(), a.tiles.join());
});

test('zombie: darkness – day is light, dusk in the last 15 s, night dark, dawn in the last 10 s', () => {
  assert.equal(darkness('day', 60_000, 0), 0);
  assert.ok(darkness('day', 7_500, 0) > 0.4 && darkness('day', 7_500, 0) < 0.6);
  assert.equal(darkness('night', 60_000, 0), 1);
  assert.ok(darkness('night', 5_000, 0) < 0.6);
  assert.equal(darkness('night', 0, 0), 0);
});

test('zombie: the split screen – 1 full, 2 side by side, 3 and 4 in a 2 × 2 grid (3: the map in the fourth)', () => {
  assert.equal(layoutOf(1).rects.length, 1);
  assert.equal(layoutOf(1).map, null);
  const two = layoutOf(2);
  assert.equal(two.rects.length, 2);
  assert.equal(two.rects[0][2] + two.rects[1][2], two.rects[0][2] * 2);
  assert.ok(layoutOf(3).map, 'three: the fourth quarter is the map');
  assert.equal(layoutOf(4).rects.length, 4);
  assert.equal(layoutOf(4).map, null);
  for (const n of [1, 2, 3, 4]) assert.ok(Number.isInteger(layoutOf(n).zoom), 'integer zoom: crisp pixels');
});

// ------------------------------------------------------------------ walking

test('zombie: walking, walls stop you, the stick sets the facing', () => {
  const w = flat([[10.5, 10.5]]);
  const p = w.players[0];
  w.pad('p0', 1, 0, 0);
  run(w, 0, 1000);
  assert.ok(p.x > 13.5 && p.x < 14.5, `walked ~3.6 tiles right (${p.x})`);
  assert.ok(Math.abs(p.ang) < 0.01);
  // a wall right in front
  w.tiles[10 * w.w + 16] = WALL;
  run(w, 1000, 1500);
  assert.ok(p.x < 16 - 0.29 && p.x > 15, `stopped at the wall (${p.x})`);
  // facing down
  w.pad('p0', 0, 1, 0);
  run(w, 2500, 100);
  assert.ok(Math.abs(unpackAngle(w.tick(0, false, false).p[0][2]) - Math.PI / 2) < 0.1);
});

// ------------------------------------------------------------------ loot and inventory

test('zombie: picking up stacks, a full inventory leaves the rest, dropping locks it for a moment', () => {
  const w = flat([[20.5, 20.5]]);
  const p = w.players[0];
  p.inv = Array(INV_SLOTS).fill(null);
  w.dropLoot(20.5, 20.5, 'ammo', 10);
  w.dropLoot(20.6, 20.5, 'ammo', 5);
  let { ev } = run(w, 0, 100);
  assert.equal(w.count(p, 'ammo'), 15);
  assert.equal(p.inv.filter(Boolean).length, 1, 'one stack');
  assert.ok(kinds(ev).includes('pickup'));
  // fill everything with planks: a can stays on the ground
  for (let i = 1; i < INV_SLOTS; i++) p.inv[i] = { kind: 'planks', n: 10 };
  w.dropLoot(20.5, 20.5, 'can', 1);
  ({ ev } = run(w, 100, 100));
  assert.ok(kinds(ev).includes('full'));
  assert.equal(w.loot.length, 1);
  // dropping: lies there and isn't picked up again right away by the same survivor
  w.loot = [];
  const dropEv = w.drop('p0', 0, 200);
  assert.ok(kinds(dropEv).includes('inv'));
  assert.equal(w.loot.length, 1);
  run(w, 200, 500);
  assert.equal(w.loot.length, 1, 'locked for the dropper');
  run(w, 700, 2000);
  assert.equal(w.loot.length, 0, 'picked up again after the lock');
});

test('zombie: eating, drinking, healing; weapons go in and out of the hand; crafting', () => {
  const w = flat([[20.5, 20.5]]);
  const p = w.players[0];
  p.inv = [{ kind: 'can', n: 2 }, { kind: 'bat', n: 1 }, { kind: 'bandage', n: 1 }, { kind: 'cloth', n: 3 }, { kind: 'planks', n: 4 }, { kind: 'scrap', n: 1 }, null, null];
  p.food = 30;
  let ev = w.useSlot('p0', 0, 0);
  assert.equal(p.food, 70);
  assert.equal(p.inv[0]!.n, 1);
  assert.ok(kinds(ev).includes('eat'));
  // a bandage at full health: no
  ev = w.useSlot('p0', 2, 0);
  assert.ok(kinds(ev).includes('cant'));
  p.hp = 50;
  w.useSlot('p0', 2, 0);
  assert.equal(p.hp, 80);
  assert.equal(p.inv[2], null);
  // the bat: in hand, out again
  w.useSlot('p0', 1, 0);
  assert.equal(w.weaponOf(p), 'bat');
  w.useSlot('p0', 1, 0);
  assert.equal(w.weaponOf(p), 'fists');
  // crafting: 2 cloth → bandage, 2 planks → barricade (twice), 2 scrap → no
  ev = w.craft('p0', 'bandage');
  assert.ok(kinds(ev).includes('craft'));
  assert.equal(w.count(p, 'cloth'), 1);
  assert.equal(w.count(p, 'bandage'), 1);
  w.craft('p0', 'barricade');
  w.craft('p0', 'barricade');
  assert.equal(w.count(p, 'barricade'), 2);
  assert.equal(w.count(p, 'planks'), 0);
  ev = w.craft('p0', 'ammo');
  assert.ok(kinds(ev).includes('cant'));
  assert.equal(p.stats.crafted, 3);
});

// ------------------------------------------------------------------ fighting

test('zombie: a bat kills a walker in a few swings; a gun uses ammo, aims by itself, alerts the horde', () => {
  const w = flat([[20.5, 20.5]]);
  const p = w.players[0];
  p.inv[2] = { kind: 'bat', n: 1 };
  p.hand = 2;
  p.ang = 0;
  const z = w.spawnZombie(21.6, 20.5, 'walker');
  z.readyAt = 1e12; // no biting in this test
  let killed = false;
  run(w, 0, 3000, () => {
    w.pad('p0', 0, 0, BTN_ATTACK);
    z.x = Math.min(z.x, 21.6);
  }).ev.forEach((e) => {
    if (e.e === 'zdie') killed = true;
  });
  assert.ok(killed, 'the walker went down');
  assert.equal(p.stats.kills, 1);
  // the pistol: a zombie off to the side (but roughly in front) gets hit anyway
  p.inv[3] = { kind: 'pistol', n: 1 };
  p.inv[4] = { kind: 'ammo', n: 3 };
  p.hand = 3;
  p.ang = 0;
  const z2 = w.spawnZombie(26.5, 22.0, 'runner');
  z2.readyAt = 1e12;
  const far = w.spawnZombie(20.5, 32.5, 'walker');
  const t0 = 5000;
  w.pad('p0', 0, 0, BTN_ATTACK);
  const { ev } = run(w, t0, 60, () => {
    z2.x = 26.5;
    z2.y = 22.0;
  });
  w.pad('p0', 0, 0, 0);
  const shot = ev.find((e) => e.e === 'shot');
  assert.ok(shot, 'a shot');
  assert.ok(ev.some((e) => e.e === 'hit'), 'auto aim hit it');
  assert.equal(w.count(p, 'ammo'), 2);
  assert.ok(far.alertUntil > t0, 'the shot was heard');
  // out of ammo: a message, no shot
  p.inv[4] = null;
  const dry = run(w, 8000, 200, () => w.pad('p0', 0, 0, BTN_ATTACK)).ev;
  assert.ok(kinds(dry).includes('noAmmo'));
  assert.ok(!kinds(dry).includes('shot'));
});

test('zombie: the axe fells a tree in three hits – a stump and two planks', () => {
  const w = flat([[20.5, 20.5]]);
  const p = w.players[0];
  p.inv = [{ kind: 'axe', n: 1 }, null, null, null, null, null, null, null];
  p.hand = 0;
  p.ang = 0;
  w.tiles[20 * w.w + 21] = TREE;
  const { ev } = run(w, 0, 2500, () => w.pad('p0', 0, 0, BTN_ATTACK));
  assert.equal(ev.filter((e) => e.e === 'chop').length, 3);
  assert.equal(w.tiles[20 * w.w + 21], STUMP);
  assert.equal(w.count(p, 'planks'), 2);
  assert.equal(p.stats.chopped, 1);
  assert.deepEqual(w.tick(0, false, false).d.at(-1), [20 * w.w + 21, STUMP], 'the TV gets the change');
});

// ------------------------------------------------------------------ zombies

test('zombie: zombies find their way around a wall and bite', () => {
  const w = flat([[30.5, 20.5]]);
  // a wall between them, open at the bottom
  for (let y = 10; y < 26; y++) w.tiles[y * w.w + 25] = WALL;
  const z = w.spawnZombie(20.5, 20.5, 'runner');
  z.chasing = true;
  z.alertUntil = 1e12;
  let bit = false;
  run(w, 0, 12_000).ev.forEach((e) => {
    if (e.e === 'hurt') bit = true;
  });
  assert.ok(bit, `the runner came around the wall (now at ${z.x.toFixed(1)},${z.y.toFixed(1)})`);
});

test('zombie: a barricade blocks zombies until they smash it', () => {
  const w = flat([[30.5, 20.5]]);
  const p = w.players[0];
  p.inv = [{ kind: 'barricade', n: 1 }, null, null, null, null, null, null, null];
  // a corridor of walls with the survivor at its end, the barricade closes it
  for (let x = 20; x <= 31; x++) {
    w.tiles[19 * w.w + x] = WALL;
    w.tiles[21 * w.w + x] = WALL;
  }
  w.tiles[20 * w.w + 32] = WALL;
  p.ang = Math.PI;
  const ev = w.useSlot('p0', 0, 0);
  assert.ok(kinds(ev).includes('build'));
  assert.equal(w.tiles[20 * w.w + 29], BARRICADE);
  assert.equal(w.count(p, 'barricade'), 0);
  const z = w.spawnZombie(24.5, 20.5, 'brute');
  z.alertUntil = 1e12;
  const r = run(w, 0, 20_000);
  assert.ok(r.ev.some((e) => e.e === 'smash' && !e.broken), 'it hammers at the barricade');
  assert.ok(r.ev.some((e) => e.e === 'smash' && e.broken), 'and breaks through');
  assert.equal(w.tiles[20 * w.w + 29], GRASS, 'the ground comes back');
});

test('zombie: down → a teammate holds "use" to revive; nobody comes → dead, the stuff falls; back at dawn', () => {
  const w = flat([[20.5, 20.5], [22.5, 20.5]]);
  const [a, b] = w.players;
  a.inv = [{ kind: 'ammo', n: 9 }, { kind: 'can', n: 1 }, null, null, null, null, null, null];
  a.hp = 5;
  const z = w.spawnZombie(20.9, 20.5, 'walker');
  let { now, ev } = run(w, 0, 200);
  assert.ok(kinds(ev).includes('down'));
  assert.equal(a.state, 'down');
  w.zombies = [];
  z.readyAt = 1e12;
  // b walks over and holds "use"
  b.x = 21.4;
  ({ now, ev } = run(w, now, 400, () => w.pad('p1', 0, 0, BTN_USE)));
  assert.equal(b.use, 'revive');
  assert.ok(w.tick(now, false, false).p[0][3] & P_DOWN);
  ({ now, ev } = run(w, now, REVIVE_MS, () => w.pad('p1', 0, 0, BTN_USE)));
  assert.ok(kinds(ev).includes('revived'));
  assert.equal(a.state, 'alive');
  assert.equal(b.stats.revives, 1);
  w.pad('p1', 0, 0, 0);
  // down again, nobody helps (b is far away – close by, b would pick the stuff up): dead after
  // DOWN_MS, the inventory lies on the ground
  b.x = 40.5;
  w.knockDown(a, now, []);
  ({ now, ev } = run(w, now, DOWN_MS + 200));
  assert.ok(kinds(ev).includes('dead'));
  assert.equal(a.state, 'dead');
  assert.equal(a.inv.filter(Boolean).length, 0);
  assert.ok(w.loot.some((l) => l.kind === 'ammo' && l.n === 9));
  // dawn: back next to b
  const back = w.respawnDead();
  assert.ok(kinds(back).includes('respawn'));
  assert.equal(a.state, 'alive');
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 2);
});

test('zombie: a wipe brings everybody back to the camp with nothing and clears the zombies there', () => {
  const w = flat([[20.5, 20.5], [60.5, 60.5]]);
  for (const p of w.players) {
    p.state = 'down';
    p.inv[0] = { kind: 'pistol', n: 1 };
  }
  const [cx, cy] = w.map.spawns[0];
  w.spawnZombie(cx + 2.5, cy + 0.5, 'walker');
  w.spawnZombie(cx + 40.5, cy + 0.5, 'walker');
  const ev = w.wipe();
  assert.equal(ev.filter((e) => e.e === 'respawn').length, 2);
  assert.ok(w.players.every((p) => p.state === 'alive' && p.inv.every((s) => !s)));
  assert.equal(w.zombies.length, 1, 'only the far one is left');
  assert.equal(w.loot.filter((l) => l.kind === 'pistol').length, 2, 'the pistols lie where they fell');
});

test('zombie: hunger and thirst – empty means losing health; full and fed heals; drinking at the lake', () => {
  const w = flat([[20.5, 20.5]], 'hard');
  const p = w.players[0];
  p.food = 0;
  p.water = 0;
  p.hp = 50;
  const { ev } = run(w, 0, 5000);
  assert.ok(p.hp < 50 - 5 * 2 * 1.2 + 1, `starving (${p.hp})`);
  assert.ok(kinds(ev).includes('low'));
  p.food = p.water = 100;
  const hp = p.hp;
  run(w, 5000, 5000);
  assert.ok(p.hp > hp, 'healing');
  // the lake
  w.tiles[20 * w.w + 21] = WATER;
  p.water = 10;
  let r = run(w, 10_000, 100);
  assert.equal(p.use, 'drink');
  r = run(w, r.now, 100, () => w.pad('p0', 0, 0, BTN_USE));
  w.pad('p0', 0, 0, 0);
  assert.ok(p.water > 25, `drank (${p.water})`);
});

test('zombie: zombies appear out of sight, up to the target, more at night', () => {
  const w = flat([[48.5, 48.5]]);
  w.target = 12;
  run(w, 0, 12_000);
  assert.equal(w.zombies.length, 12);
  for (const z of w.zombies) assert.ok(Math.hypot(z.x - 48.5, z.y - 48.5) >= 13, 'not right next to anybody');
  w.night = true;
  w.target = 30;
  run(w, 12_000, 8000);
  assert.ok(w.zombies.length > 20, `the night fills up faster (${w.zombies.length})`);
  assert.ok(w.zombies.some((z) => z.kind !== 'walker'));
});

// ------------------------------------------------------------------ the bot

test('zombie: the bot finds a path, helps a teammate up, fights, eats and equips', () => {
  const w = flat([[20.5, 20.5], [26.5, 20.5]]);
  for (let y = 15; y < 22; y++) w.tiles[y * w.w + 23] = WALL;
  const state = (): ZombieBotState => {
    const t = w.tick(0, true, false);
    return { w: w.w, h: w.h, tiles: w.tiles, me: 0, rows: t.p, zombies: t.z, loot: [], inv: w.players[0].inv, hand: w.players[0].hand, roam: null };
  };
  // following the path leads around the wall
  const me = w.players[0];
  for (let i = 0; i < 200; i++) {
    const d = pathDir(state(), me.x, me.y, 26, 20);
    if (!d) break;
    w.pad('p0', d[0], d[1], 0);
    w.step(DT, i * TICK_MS);
  }
  w.pad('p0', 0, 0, 0);
  assert.ok(Math.hypot(me.x - 26.5, me.y - 20.5) < 0.8, `around the wall (at ${me.x.toFixed(1)},${me.y.toFixed(1)})`);
  me.x = 20.5;
  me.y = 20.5;
  // the teammate is down: go there, then hold use
  w.players[1].state = 'down';
  w.players[1].downUntil = 1e12;
  let pad = botPad(state());
  assert.ok(Math.hypot(pad.x, pad.y) > 0.5 && pad.b === 0, 'on the way');
  w.players[0].x = 26.0;
  pad = botPad(state());
  assert.equal(pad.b, BTN_USE);
  // a zombie in front: hit it
  w.players[1].state = 'alive';
  w.players[0].x = 20.5;
  w.spawnZombie(21.5, 20.5, 'walker');
  pad = botPad(state());
  assert.equal(pad.b, BTN_ATTACK);
  // hungry with a can, a bat in the bag
  w.players[0].food = 20;
  w.players[0].inv = [{ kind: 'bat', n: 1 }, { kind: 'can', n: 1 }, null, null, null, null, null, null];
  assert.deepEqual(botAction(state()), { a: 'use', slot: 1 });
  w.players[0].food = 90;
  assert.deepEqual(botAction(state()), { a: 'use', slot: 0 });
});

// ------------------------------------------------------------------ over the network

describe('zombie over the network', () => {
  let srv: TestServer;
  before(async () => {
    srv = await startServer({ env: { BETA_GAMES: '1' } });
  });
  after(async () => {
    await srv?.stop();
  });

  test('zombie: two survivors – split screen views, ticks, walking, the inventory', { timeout: 30_000 }, async () => {
    const { host, phones } = await setupTable(srv, ['Ada', 'Bo']);
    host.send({ t: 'start', gameId: 'zombie', settings: { nights: 2, dayLength: 'short', difficulty: 'easy', lives: 1 } });
    const intro = await host.game('intro');
    assert.equal(intro.nights, 2);
    host.send({ t: 'next' });
    const play = await host.game('play');
    assert.equal(play.order.length, 2);
    assert.equal(play.tiles.length, play.w * play.h);
    assert.equal(play.phase, 'day');
    const me = phones[0];
    const pv = await me.ws.game('play');
    assert.equal(pv.me, me.pid);
    assert.equal(pv.slot, play.order.indexOf(me.pid));
    assert.equal(pv.inv.length, 8);
    assert.equal(buildWorld(pv.seed).tiles.length, play.tiles.length, 'the phone can rebuild the map from the seed');
    const t0 = await host.event((e: Msg) => e.e === 'tick', 3000, 'ticks on the TV');
    assert.equal(t0.t.p.length, 2);
    await me.ws.event((e: Msg) => e.e === 'tick', 3000, 'ticks on the phone');
    // after the countdown: walk right
    await sleep(Math.max(0, pv.goAt - Date.now()) + 100);
    const x0 = (await host.event((e: Msg) => e.e === 'tick')).t.p[pv.slot][0];
    me.ws.send({ t: 'game', a: 'pad', x: 1, y: 0, p: 0, b: 0 });
    await sleep(600);
    me.ws.send({ t: 'game', a: 'pad', x: 0, y: 0, p: 0, b: 0 });
    const moved = await host.event((e: Msg) => e.e === 'tick' && e.t.p[pv.slot][0] > x0 + 100, 3000, 'walked');
    assert.ok(moved.t.p[pv.slot][3] & P_ALIVE);
    // eat the apple (slot 1): the view comes back without it
    me.ws.send({ t: 'game', a: 'use', slot: 1 });
    const after = await me.ws.game('play', (v: Msg) => !v.inv[1], 3000, 'apple eaten');
    assert.equal(after.inv[1], null);
    // nonsense is ignored
    me.ws.send({ t: 'game', a: 'use', slot: 99 });
    me.ws.send({ t: 'game', a: 'craft', recipe: '__proto__' });
    me.ws.send({ t: 'game', a: 'drop', slot: 'x' });
    await host.event((e: Msg) => e.e === 'tick', 2000, 'still ticking');
    host.close();
    for (const p of phones) p.ws.close();
  });

  test('zombie: four bots survive a while without crashing (each in their own view)', { timeout: 60_000 }, async () => {
    const names = ['Bot0', 'Bot1', 'Bot2', 'Bot3'];
    const { host, phones } = await setupTable(srv, names);
    const brains = phones.map((p) => createBotBrain({ send: (m: BotMsg) => p.ws.send({ t: 'game', ...m }), speed: 0.3 }));
    phones.forEach((p, i) => p.ws.ws.on('message', (d) => brains[i].onMessage(JSON.parse(String(d)))));
    const seen = { shot: 0, swing: 0, pickup: 0, hit: 0 };
    let lastTick: Msg | null = null;
    host.ws.on('message', (d) => {
      const m = JSON.parse(String(d));
      if (m.t !== 'gameEvent') return;
      if (m.data.e in seen) seen[m.data.e as keyof typeof seen]++;
      if (m.data.e === 'tick') lastTick = m.data.t;
    });
    host.send({ t: 'start', gameId: 'zombie', settings: { nights: 1, dayLength: 'short', difficulty: 'hard', lives: 1 } });
    await host.game('intro');
    host.send({ t: 'next' });
    const play = await host.game('play');
    assert.equal(play.order.length, 4);
    const start = (await host.event((e: Msg) => e.e === 'tick')).t.p.map((r: number[]) => [r[0], r[1]]);
    await sleep(15_000);
    assert.ok(lastTick, 'ticks keep coming');
    const moved = (lastTick as unknown as Msg).p.filter((r: number[], i: number) => Math.hypot(r[0] - start[i][0], r[1] - start[i][1]) > 200).length;
    assert.ok(moved >= 2, `the bots move (${moved} of 4)`);
    assert.ok(seen.pickup > 0 || seen.swing > 0, `they do things (${JSON.stringify(seen)})`);
    for (const b of brains) b.stop();
    host.close();
    for (const p of phones) p.ws.close();
  });
});
