// Panzerschlacht: the ground (terrain, craters, dirt), the flight of a shell, the volley
// simulation (hits, kills, every special weapon, crates), the bot's aim and games over the network.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  addDirt,
  buildTerrain,
  carve,
  decodeSurf,
  encodeSurf,
  placeTanks,
  startAmmo,
  tankY,
  trajectory,
  CEIL_Y,
  FLOOR_Y,
  GRAVITY,
  MAX_HP,
  MAX_SPEED,
  MIN_GAP,
  SPECIALS,
  TANK_HALF,
  W,
  WEAPON,
  type TankInfo,
  type WeaponId,
} from '../shared/games/tanks.ts';
import { simulate, type SimCrate, type SimTank } from '../server/games/tanks/sim.ts';
import { botAim } from '../server/games/tanks/bot.ts';
import { createBotBrain, type BotMsg } from '../server/botbrain.ts';
import { startServer, setupTable, sleep, type Msg, type TestServer } from './helpers.ts';

const GROUND = 300;
const flat = (y = GROUND) => new Int16Array(W).fill(y);

function tank(pid: string, x: number, surf: Int16Array, extra: Partial<SimTank> = {}): SimTank {
  return {
    pid,
    x,
    y: tankY(surf, x),
    hp: MAX_HP,
    alive: true,
    team: null,
    ammo: startAmmo(SPECIALS),
    ...extra,
  };
}

/** angle and power that land a plain shell from tank a on tank b (flat ground, no wind) */
function aimAt(
  surf: Int16Array,
  a: SimTank,
  b: SimTank,
  wind = 0,
): { angle: number; power: number } {
  const info = (t: SimTank): TankInfo => ({
    pid: t.pid,
    x: t.x,
    y: t.y,
    hp: t.hp,
    alive: t.alive,
    angle: 45,
    power: 50,
    weapon: 'shell',
    ready: false,
    team: t.team,
  });
  const r = botAim({
    me: a.pid,
    surf,
    tanks: [info(a), info(b)],
    wind,
    ammo: { shell: -1 } as Record<WeaponId, number>,
    error: 0,
  });
  return { angle: r.angle, power: r.power };
}

// ------------------------------------------------------------------ the ground

test('tanks: terrain is the same for the same seed and stays inside its bounds', () => {
  for (const seed of [1, 2, 42, 999]) {
    const a = buildTerrain(seed);
    assert.deepEqual(a, buildTerrain(seed));
    assert.equal(a.length, W);
    for (const y of a) assert.ok(y >= CEIL_Y && y <= FLOOR_Y, `in bounds (${y})`);
  }
  assert.notDeepEqual(buildTerrain(1), buildTerrain(2));
  const s = buildTerrain(7);
  assert.deepEqual(decodeSurf(encodeSurf(s)), s);
});

test('tanks: start places are spread out and the ground under them is level', () => {
  for (const n of [2, 4, 8]) {
    const surf = buildTerrain(n * 11);
    const xs = placeTanks(surf, n, 5);
    assert.equal(xs.length, n);
    for (let i = 1; i < n; i++) assert.ok(xs[i] - xs[i - 1] >= MIN_GAP, `gap ${xs[i] - xs[i - 1]}`);
    for (const x of xs)
      for (let k = -TANK_HALF; k <= TANK_HALF; k++) assert.equal(surf[x + k], surf[x], 'level');
  }
});

test('tanks: a crater lets the ground sink in, never below the bedrock; dirt piles up', () => {
  const s = flat();
  const changed = carve(s, 100, GROUND, 20);
  assert.deepEqual(changed, [80, 119]);
  assert.equal(s[100], GROUND + 20, 'the middle sinks by the radius');
  assert.ok(s[85] > GROUND && s[85] < GROUND + 20, 'the edge a little');
  assert.equal(s[70], GROUND, 'outside untouched');
  // an explosion in the air above the ground does nothing
  assert.equal(carve(s, 300, GROUND - 50, 20), null);
  // deep below: the column above sinks by what was removed, down to the bedrock at most
  carve(s, 400, FLOOR_Y, 60);
  assert.equal(s[400], FLOOR_Y);
  // dirt: the part of the clod above the ground falls down and piles up
  const d = flat();
  addDirt(d, 200, GROUND - 40, 20);
  assert.equal(d[200], GROUND - 40, 'a full clod in the air: 40 px high pile');
  const d2 = flat();
  addDirt(d2, 200, GROUND, 20);
  assert.equal(d2[200], GROUND - 20, 'half buried: only the upper half piles up');
});

test('tanks: a shell flies a parabola; wind pushes it', () => {
  const v = MAX_SPEED * 0.7;
  const { pts, hit } = trajectory(20, 200, 45, 70, 0, null);
  assert.equal(hit, false);
  // without ground it falls off the bottom; at the height of the muzzle it has flown about v²/g
  const range = (v * v) / GRAVITY;
  const back = pts.find((p, i) => i > 3 && p[1] >= pts[0][1]);
  assert.ok(back && Math.abs(back[0] - pts[0][0] - range) < 15, `range ${back?.[0]} ≈ ${range}`);
  const surf = flat();
  const calm = trajectory(100, GROUND, 45, 60, 0, surf).end[0];
  const tail = trajectory(100, GROUND, 45, 60, 8, surf).end[0];
  const head = trajectory(100, GROUND, 45, 60, -8, surf).end[0];
  assert.ok(tail > calm + 20 && head < calm - 20, `wind: ${head} < ${calm} < ${tail}`);
});

// ------------------------------------------------------------------ the volley

test('tanks: a direct hit hurts, a kill is credited, the shooter is safe at the muzzle', () => {
  const surf = flat();
  const a = tank('a', 100, surf),
    b = tank('b', 400, surf, { hp: 30 });
  const aim = aimAt(surf, a, b);
  const { volley, booms } = simulate(surf, [a, b], [], 0, [{ pid: 'a', w: 'shell', ...aim }]);
  assert.equal(volley.shots.length, 1);
  assert.ok(volley.dur > 500, `it flew (${volley.dur} ms)`);
  assert.equal(b.alive, false, 'b is destroyed');
  assert.equal(b.hp, 0);
  assert.equal(a.hp, MAX_HP, 'a untouched');
  const die = volley.events.find((e) => e.e === 'die');
  assert.ok(die && die.e === 'die' && die.pid === 'b' && die.by === 'a');
  assert.deepEqual(booms[0].kills, ['b']);
  // the ground has a crater where it landed – and b's wreck… b is gone, a still stands on flat ground
  assert.equal(a.y, GROUND);
  // straight up: the shell comes back down on the own tank (it can hit itself, just not when leaving the barrel)
  const s2 = flat();
  const c = tank('c', 300, s2);
  const r2 = simulate(s2, [c], [], 0, [{ pid: 'c', w: 'shell', angle: 90, power: 40 }]);
  const hit = r2.volley.events.find((e) => e.e === 'hit');
  assert.ok(hit && hit.e === 'hit' && hit.pid === 'c' && hit.by === 'c', 'own goal');
});

test('tanks: all shots fly at once and explode in the order they land', () => {
  const surf = flat();
  const a = tank('a', 100, surf),
    b = tank('b', 540, surf),
    c = tank('c', 320, surf);
  const { volley } = simulate(surf, [a, b, c], [], 0, [
    { pid: 'a', w: 'shell', angle: 60, power: 30 },
    { pid: 'b', w: 'shell', angle: 120, power: 70 },
  ]);
  assert.equal(volley.shots.length, 2);
  assert.ok(
    volley.shots.every((s) => s.t0 === 0),
    'same start',
  );
  const booms = volley.events.filter((e) => e.e === 'boom');
  assert.equal(booms.length, 2);
  assert.equal(booms[0].e === 'boom' && booms[0].pid, 'a', 'the short shot lands first');
  for (let i = 1; i < volley.events.length; i++)
    assert.ok(volley.events[i].t >= volley.events[i - 1].t, 'events in time order');
});

test('tanks: triple, cluster, bouncer, roller, dirt and the big bang', () => {
  const surf = flat();
  const t = tank('a', 100, surf);
  // triple: three shells, three craters
  let r = simulate(flat(), [tank('a', 100, flat())], [], 0, [
    { pid: 'a', w: 'triple', angle: 50, power: 60 },
  ]);
  assert.equal(r.volley.shots.length, 3);
  assert.equal(r.volley.events.filter((e) => e.e === 'boom').length, 3);
  // cluster: splits at the top into 5 bomblets
  r = simulate(flat(), [tank('a', 100, flat())], [], 0, [
    { pid: 'a', w: 'cluster', angle: 60, power: 70 },
  ]);
  assert.equal(r.volley.events.filter((e) => e.e === 'split').length, 1);
  assert.equal(r.volley.shots.filter((s) => s.w === 'bomblet').length, 5);
  assert.equal(r.volley.events.filter((e) => e.e === 'boom').length, 5);
  const split = r.volley.events.find((e) => e.e === 'split')!;
  assert.ok(
    r.volley.shots.filter((s) => s.w === 'bomblet').every((s) => s.t0 === split.t),
    'the bomblets start at the split',
  );
  // bouncer: three bounces, then the bang
  r = simulate(flat(), [tank('a', 100, flat())], [], 0, [
    { pid: 'a', w: 'bouncer', angle: 45, power: 55 },
  ]);
  assert.equal(r.volley.events.filter((e) => e.e === 'bounce').length, 3);
  assert.equal(r.volley.events.filter((e) => e.e === 'boom').length, 1);
  // roller: lands on a slope and rolls down it before it goes off
  const slope = new Int16Array(W);
  for (let x = 0; x < W; x++) slope[x] = 150 + Math.round(x * 0.3);
  const rt = tank('a', 40, slope);
  r = simulate(slope, [rt], [], 0, [{ pid: 'a', w: 'roller', angle: 45, power: 45 }]);
  const landed = trajectory(
    rt.x,
    rt.y,
    45,
    45,
    0,
    buildTerrain(1)
      .fill(0)
      .map((_, x) => 150 + Math.round(x * 0.3)),
  ).end[0];
  const boom = r.volley.events.find((e) => e.e === 'boom')!;
  assert.ok(
    boom.e === 'boom' && boom.x > landed + 50,
    `rolled on (${landed} → ${boom.e === 'boom' && boom.x})`,
  );
  // dirt: a hill, no damage
  const ds = flat();
  const da = tank('a', 100, ds),
    db = tank('b', 400, ds);
  const aim = aimAt(ds, da, db);
  r = simulate(ds, [da, db], [], 0, [{ pid: 'a', w: 'dirt', ...aim }]);
  assert.equal(db.hp, MAX_HP, 'dirt does no damage');
  assert.ok(db.y < GROUND, `b stands on the new hill (${db.y})`);
  // the big bang is bigger than a shell
  assert.ok(WEAPON.nuke.r > WEAPON.shell.r * 2 && WEAPON.nuke.dmg > WEAPON.shell.dmg);
  assert.ok(t.ammo.nuke === 1 && t.ammo.shell === -1);
});

test('tanks: tanks slide into craters; an explosion opens a crate for the shooter', () => {
  const surf = flat();
  const a = tank('a', 100, surf),
    b = tank('b', 400, surf, { hp: 100 });
  // the big bang next to b (its crater reaches under all of b's tracks): b sinks into it
  const { volley } = simulate(surf, [a, b], [], 0, [
    { pid: 'a', w: 'nuke', ...aimAt(surf, a, { ...b, x: b.x + 30 } as SimTank) },
  ]);
  assert.ok(
    volley.events.some((e) => e.e === 'hit' && e.pid === 'b'),
    'b got hurt',
  );
  assert.ok(b.y > GROUND, `b slid down (${b.y})`);
  // a crate: the shooter gets the gift
  const s2 = flat();
  const c = tank('c', 100, s2, { ammo: startAmmo([]) });
  const crates: SimCrate[] = [{ id: 7, x: 400, y: GROUND }];
  const aim = aimAt(s2, c, tank('x', 400, s2));
  const r = simulate(s2, [c], crates, 0, [{ pid: 'c', w: 'shell', ...aim }], {
    gift: () => 'nuke',
  });
  assert.equal(crates.length, 0, 'picked up');
  const ev = r.volley.events.find((e) => e.e === 'crate');
  assert.ok(ev && ev.e === 'crate' && ev.pid === 'c' && ev.gift === 'nuke');
  assert.equal(c.ammo.nuke, 1);
});

test('tanks: the bot aims well with and without wind and never at a teammate', () => {
  for (const wind of [0, 6, -6]) {
    const surf = buildTerrain(3);
    const xs = placeTanks(surf, 2, 3);
    const a = tank('a', xs[0], surf),
      b = tank('b', xs[1], surf);
    const { volley } = simulate(surf, [a, b], [], wind, [
      { pid: 'a', w: 'shell', ...aimAt(surf, a, b, wind) },
    ]);
    assert.ok(
      volley.events.some((e) => e.e === 'hit' && e.pid === 'b'),
      `wind ${wind}: hit`,
    );
  }
  const surf = flat();
  const info = (pid: string, x: number, team: number | null): TankInfo => ({
    pid,
    x,
    y: GROUND,
    hp: 100,
    alive: true,
    angle: 45,
    power: 50,
    weapon: 'shell',
    ready: false,
    team,
  });
  const r = botAim({
    me: 'a',
    surf,
    tanks: [info('a', 100, 1), info('b', 160, 1), info('c', 500, 2)],
    wind: 0,
    ammo: { shell: -1 } as Record<WeaponId, number>,
    error: 0,
  });
  assert.equal(r.target, 'c');
});

// ------------------------------------------------------------------ over the network

const SETTINGS = {
  rounds: 1,
  aimTime: 20,
  maxTurns: 3,
  wind: 'off',
  weapons: ['triple'],
  crates: false,
};

describe('tanks over the network', () => {
  let srv: TestServer;
  before(async () => {
    srv = await startServer();
  });
  after(async () => {
    await srv?.stop();
  });

  test('tanks: aim, drive, lock in, the volley, the next turn', { timeout: 40_000 }, async () => {
    const { host, phones } = await setupTable(srv, ['Ada', 'Bo']);
    host.send({ t: 'start', gameId: 'tanks', settings: SETTINGS });
    await host.game('intro');
    host.send({ t: 'next' });
    const play = await host.game('play');
    assert.equal(play.phase, 'aim');
    assert.equal(play.turn, 1);
    assert.equal(play.tanks.length, 2);
    assert.equal(decodeSurf(play.surf).length, W);
    const [ada, bo] = phones;
    const pv = await ada.ws.game('play');
    assert.equal(pv.me, ada.pid);
    assert.equal(pv.ammo.triple, 2);
    assert.equal(pv.ammo.nuke, 0, 'not enabled');
    // nonsense is ignored
    ada.ws.send({ t: 'game', a: 'aim', angle: 'x', power: null });
    ada.ws.send({ t: 'game', a: 'weapon', w: 'nuke' });
    // aim and drive: the TV sees the barrel and the tank move
    const me = play.tanks.findIndex((t: Msg) => t.pid === ada.pid);
    const x0 = play.tanks[me].x;
    // downhill (random ground could be too steep the other way)
    const surf = decodeSurf(play.surf);
    const dir =
      surf[Math.min(W - 1, Math.round(x0) + 12)] >= surf[Math.max(0, Math.round(x0) - 12)] ? 1 : -1;
    ada.ws.send({ t: 'game', a: 'aim', angle: 77, power: 64 });
    ada.ws.send({ t: 'game', a: 'drive', dir });
    const moved = await host.event(
      (e: Msg) => e.e === 'aim' && e.t[me][1] === 77 && Math.abs(e.t[me][0] / 10 - x0) >= 5,
      5000,
      'aim + drive on the TV',
    );
    assert.ok(moved);
    ada.ws.send({ t: 'game', a: 'drive', dir: 0 });
    ada.ws.send({ t: 'game', a: 'weapon', w: 'triple' });
    await sleep(150);
    ada.ws.send({ t: 'game', a: 'fire' });
    await host.event((e: Msg) => e.e === 'ready' && e.pid === ada.pid, 3000, 'ready');
    bo.ws.send({ t: 'game', a: 'fire' });
    const fire = await host.game('play', (d: Msg) => d.phase === 'fire', 5000);
    assert.ok(fire.volley, 'the volley');
    assert.equal(fire.volley.shots.filter((s: Msg) => s.pid === ada.pid).length, 3, 'a triple');
    assert.equal(fire.tanks[me].angle, 77);
    // after the volley: the result on the phone, then turn 2 (or the round is over)
    const res = await ada.ws.event((e: Msg) => e.e === 'result', 20_000, 'result');
    assert.equal(typeof res.dealt, 'number');
    const next = await host.game('play', (d: Msg) => d.phase !== 'fire', 5000);
    if (next.phase === 'aim') {
      assert.equal(next.turn, 2);
      const pv2 = await ada.ws.game('play', (d: Msg) => d.turn === 2, 3000);
      assert.equal(pv2.ammo.triple, 1, 'one triple used');
      assert.equal(pv2.fuel, 60, 'fuel refilled');
    }
    host.send({ t: 'abort' });
    await sleep(200);
    host.close();
    for (const p of phones) p.ws.close();
  });

  test(
    'tanks: one after another – only the active tank aims and fires alone',
    {
      timeout: 40_000,
    },
    async () => {
      const { host, phones } = await setupTable(srv, ['Cleo', 'Dan']);
      host.send({ t: 'start', gameId: 'tanks', settings: { ...SETTINGS, mode: 'turns' } });
      const intro = await host.game('intro');
      assert.equal(intro.mode, 'turns');
      host.send({ t: 'next' });
      const play = await host.game('play');
      assert.equal(play.phase, 'aim');
      // the first in the line-up shoots first
      const first = play.tanks[0].pid;
      assert.equal(play.active, first);
      const a = phones.find((p) => p.pid === first)!;
      const b = phones.find((p) => p.pid !== first)!;
      const pv = await b.ws.game('play');
      assert.equal(pv.active, first, 'the phones know whose shot it is');
      // the other one can't lock in or aim
      b.ws.send({ t: 'game', a: 'aim', angle: 33, power: 40 });
      b.ws.send({ t: 'game', a: 'fire' });
      await sleep(300);
      a.ws.send({ t: 'game', a: 'fire' });
      const fire = await host.game('play', (d: Msg) => d.phase === 'fire', 5000);
      assert.deepEqual(
        [...new Set(fire.volley.shots.map((s: Msg) => s.pid))],
        [first],
        'only the active tank fires',
      );
      assert.notEqual(fire.tanks[1].angle, 33, "the other one's aim was ignored");
      // then the other one's shot – still turn 1
      const next = await host.game('play', (d: Msg) => d.phase !== 'fire', 20_000);
      if (next.phase === 'aim') {
        assert.equal(next.active, b.pid);
        assert.equal(next.turn, 1);
      }
      host.send({ t: 'abort' });
      await sleep(200);
      host.close();
      for (const p of phones) p.ws.close();
    },
  );

  test('tanks: four bots play a whole game', { timeout: 120_000 }, async () => {
    const names = ['Bot0', 'Bot1', 'Bot2', 'Bot3'];
    const { host, phones } = await setupTable(srv, names);
    const brains = phones.map((p) =>
      createBotBrain({ send: (m: BotMsg) => p.ws.send({ t: 'game', ...m }), speed: 0.2 }),
    );
    phones.forEach((p, i) =>
      p.ws.ws.on('message', (d) => brains[i].onMessage(JSON.parse(String(d)))),
    );
    let hits = 0;
    host.ws.on('message', (d) => {
      const m = JSON.parse(String(d));
      const v = m.t === 'view' && m.view?.screen === 'game' ? m.view.data : null;
      if (v?.screen === 'play' && v.volley)
        hits += v.volley.events.filter((e: Msg) => e.e === 'hit').length;
    });
    host.send({
      t: 'start',
      gameId: 'tanks',
      settings: { ...SETTINGS, maxTurns: 4, wind: 'normal', weapons: [...SPECIALS], crates: true },
    });
    await host.game('intro');
    host.send({ t: 'next' });
    const brk = await host.game('break', () => true, 100_000);
    assert.equal(brk.results.length, 4);
    assert.ok(
      brk.results.some((r: Msg) => r.place === 1),
      'somebody won',
    );
    assert.ok(hits >= 2, `the bots hit something (${hits} hits)`);
    assert.ok(brk.results.every((r: Msg) => r.pts >= 0));
    host.send({ t: 'next' });
    assert.ok(await host.view('podium', 10_000));
    for (const b of brains) b.stop();
    host.close();
    for (const p of phones) p.ws.close();
  });
});
