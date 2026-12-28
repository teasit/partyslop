// Schiffe versenken: the rules, moving ships about, the camera's sums, and whole games over the network.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, setupTable, type TestServer } from './helpers.ts';
import { rng } from '../shared/rng.ts';
import {
  FLIGHT_MS,
  PTS_HIT,
  PTS_LAST,
  PTS_SINK,
  SEAS,
  SINK_MS,
  autoAim,
  cellsOf,
  cleanFleet,
  misplaced,
  openCells,
  randomFleet,
  schedule,
  seaFor,
  shallows,
  touching,
  type Ship,
} from '../shared/games/ships.ts';
import { publicSea, resolve, type Sea } from '../server/games/ships/index.ts';
import { dropShip, turnShip } from '../client/games/ships/placing.ts';
import { Lens } from '../client/games/ships/camera.ts';

const ship = (x: number, y: number, len: number, dir: 0 | 1 = 0): Ship => ({ x, y, len, dir });

test('ships: they must not touch, not even at the corners', () => {
  assert.equal(touching(ship(0, 0, 3), ship(4, 0, 2)), false, 'one cell between them');
  assert.equal(touching(ship(0, 0, 3), ship(3, 0, 2)), true, 'end to end');
  assert.equal(touching(ship(0, 0, 3), ship(3, 1, 2, 1)), true, 'over a corner');
  assert.equal(touching(ship(0, 0, 3), ship(1, 2, 2)), false);
  assert.deepEqual(
    [...misplaced([ship(0, 0, 3), ship(0, 1, 3), ship(6, 6, 2)], 7)].sort(),
    [0, 1, 2],
  );
});

test('ships: random fleets are always allowed', () => {
  const rnd = rng(3);
  for (const { size, fleet } of Object.values(SEAS))
    for (let i = 0; i < 200; i++) {
      const f = randomFleet(size, fleet, rnd);
      assert.deepEqual(
        f.map((s) => s.len),
        [...fleet],
      );
      assert.equal(misplaced(f, size).size, 0);
      assert.ok(cleanFleet(f, size, fleet));
    }
  assert.deepEqual([2, 3, 4, 5, 8].map(seaFor), ['large', 'medium', 'medium', 'small', 'small']);
});

test('ships: a fleet from a phone is checked', () => {
  const { size, fleet } = SEAS.small;
  const good = [ship(0, 0, 3), ship(0, 2, 3), ship(0, 4, 2)];
  assert.deepEqual(cleanFleet(good, size, fleet), good);
  // the length is the server's, whatever the phone says
  assert.deepEqual(cleanFleet([{ ...good[0], len: 1 }, good[1], good[2]], size, fleet), good);
  for (const bad of [
    null,
    'fleet',
    good.slice(1),
    [...good, good[0]],
    [good[0], good[0], good[2]],
    [good[0], good[1], null],
    [good[0], good[1], { ...good[2], x: 6 }],
    [good[0], good[1], { ...good[2], x: 0.5 }],
    [good[0], good[1], { ...good[2], dir: 2 }],
    [good[0], good[1], { ...good[2], y: -1 }],
  ])
    assert.equal(cleanFleet(bad, size, fleet), null, JSON.stringify(bad));
});

const seaOf = (pid: string, ships: Ship[]): Sea => ({ pid, ships, shot: new Set(), sunk: [] });

test('ships: a volley lands shot by shot', () => {
  const seas = new Map([
    ['a', seaOf('a', [ship(0, 0, 2), ship(0, 3, 3)])],
    ['b', seaOf('b', [ship(0, 0, 2)])],
  ]);
  const shots = resolve(
    seas,
    [
      { by: 'b', sea: 'a', cell: 0 },
      { by: 'c', sea: 'a', cell: 0 },
      { by: 'c', sea: 'a', cell: 1 },
      { by: 'b', sea: 'a', cell: 48 },
      { by: 'a', sea: 'b', cell: 0 },
    ],
    7,
  );
  assert.deepEqual(
    shots.map((s) => [s.hit, !!s.again, !!s.sunk]),
    [
      [true, false, false],
      [true, true, false],
      [true, false, true],
      [false, false, false],
      [true, false, false],
    ],
  );
  const a = publicSea(seas.get('a')!, 7);
  assert.deepEqual(a, { pid: 'a', misses: [48], hits: [], sunk: [ship(0, 0, 2)], left: [3] });
  // nobody learns where a ship lies that still floats
  assert.ok(!JSON.stringify(a).includes('"y":3'));
  assert.deepEqual(
    [...shallows(a, 7)].sort((p, q) => p - q),
    [2, 7, 8, 9],
  );
  const open = openCells(a, 7);
  assert.equal(open.length, 49 - 2 - 4 - 1);
});

test('ships: the screens and the server agree how long a volley takes', () => {
  const miss = { by: 'a', sea: 'b', cell: 1, hit: false };
  const sunk = { by: 'a', sea: 'b', cell: 2, hit: true, sunk: ship(0, 0, 2) };
  const one = schedule([miss]);
  assert.equal(one.shots[0].land - one.shots[0].fire, FLIGHT_MS);
  assert.ok(one.end > one.shots[0].land);
  const two = schedule([sunk, miss, sunk]);
  assert.deepEqual(
    two.sinks.map((s) => s.shot),
    [0, 2],
  );
  assert.ok(two.sinks[0].at > two.shots[2].land, 'first everything lands');
  assert.equal(two.sinks[1].at - two.sinks[0].at, SINK_MS, 'one ship after the other');
  assert.equal(two.end, two.sinks[1].at + SINK_MS);
});

test('ships: the gunner aims at open cells of others, a skilled one next to a fire', () => {
  const rnd = rng(9);
  const seas = [
    publicSea(seaOf('a', [ship(0, 0, 2)]), 7),
    { pid: 'b', misses: [25], hits: [24], sunk: [], left: [3] },
    { pid: 'c', misses: [], hits: [], sunk: [ship(0, 0, 2)], left: [] },
  ];
  for (let i = 0; i < 100; i++) {
    const aims = autoAim(seas, 'a', 7, 3, 0, rnd);
    assert.equal(aims.length, 3);
    assert.equal(new Set(aims.map((x) => x.cell)).size, 3);
    assert.ok(aims.every((x) => x.sea === 'b' && x.cell !== 24 && x.cell !== 25));
    assert.ok([17, 23, 31].includes(autoAim(seas, 'a', 7, 1, 1, rnd)[0].cell));
  }
});

test('ships: a ship that is dropped or turned ends up where it may lie', () => {
  const fleet = [ship(0, 0, 3), ship(0, 2, 3), ship(4, 4, 2)];
  const dropped = dropShip([ship(0, 1, 3), fleet[1], fleet[2]], 0, 7)!;
  assert.equal(misplaced(dropped, 7).size, 0);
  assert.deepEqual(dropped[0], ship(0, 0, 3), 'the nearest place');
  const turned = turnShip(fleet, 2, 7, 1)!;
  assert.deepEqual(turned[2], ship(5, 3, 2, 1), 'round the cell under the finger');
  // no way to get a wrong fleet, whatever one does
  const rnd = rng(4);
  for (const { size, fleet: lens } of Object.values(SEAS)) {
    let f = randomFleet(size, lens, rnd);
    for (let i = 0; i < 150; i++) {
      const k = Math.floor(rnd() * f.length);
      const at = { ...f[k], x: Math.floor(rnd() * size), y: Math.floor(rnd() * size) };
      f =
        (i % 2
          ? turnShip(f, k, size, Math.floor(rnd() * 5))
          : dropShip(
              f.map((s, q) => (q === k ? at : s)),
              k,
              size,
            )) ?? f;
      assert.equal(misplaced(f, size).size, 0);
    }
  }
});

test('ships: the camera shows the whole sea, and a finger finds its cell', () => {
  const rect = { x0: -30, x1: 26, z0: -20, z1: 24 };
  const inset = { left: 0.05, right: 0.02, top: 0.15, bottom: 0.04 };
  for (const aspect of [0.55, 1, 16 / 9, 2.3])
    for (const pitch of [56, 74]) {
      const lens = new Lens(38, aspect);
      const cam = lens.fit(rect, pitch, inset);
      const pts = [rect.x0, rect.x1].flatMap((x) =>
        [rect.z0, rect.z1].map((z) => lens.project(cam, { x, y: 0, z })!),
      );
      const [xs, ys] = [pts.map((p) => p[0]), pts.map((p) => p[1])];
      const e = 0.01;
      assert.ok(Math.min(...xs) > 0.05 - e && Math.max(...xs) < 0.98 + e, `x at ${aspect}`);
      assert.ok(Math.min(...ys) > 0.15 - e && Math.max(...ys) < 0.96 + e, `y at ${aspect}`);
      const full = Math.max(
        (Math.max(...xs) - Math.min(...xs)) / 0.93,
        (Math.max(...ys) - Math.min(...ys)) / 0.81,
      );
      assert.ok(full > 0.97, 'as big as it can be');
      const at = lens.project(cam, { x: 7, y: 0.14, z: -5 })!;
      const back = lens.ground(cam, at[0], at[1], 0.14)!;
      assert.ok(Math.hypot(back.x - 7, back.z + 5) < 1e-6);
    }
});

// -------------------------------------------------------------------- e2e

let srv: TestServer;
before(async () => (srv = await startServer()));
after(() => srv?.stop());

const settings = { mode: 'auto', sea: 'small', shots: 2, aimTime: 60, ghosts: true };
/** three ships that nobody has to look for */
const FLEET = [ship(0, 0, 3), ship(0, 2, 3), ship(0, 4, 2)];
const CELLS = FLEET.flatMap((s) => cellsOf(s, 7));
/** water in every sea */
const WATER = [6, 13, 20, 27, 34, 41, 48];

async function begin(names: string[], more = {}) {
  const table = await setupTable(srv, names);
  const { host, phones } = table;
  host.send({ t: 'start', gameId: 'ships', settings: { ...settings, ...more } });
  const intro = await host.game('intro');
  host.send({ t: 'next' });
  await host.game('place');
  for (const p of phones) {
    await p.ws.game('place');
    p.ws.send({ t: 'game', a: 'fleet', ships: FLEET, ready: true });
  }
  return { ...table, intro };
}

test('ships: two players by turns, a hit shoots again', { timeout: 40_000 }, async () => {
  const { host, phones, by, intro } = await begin(['Ada', 'Ben']);
  assert.equal(intro.salvo, false);
  let v = await host.game('battle', (d) => d.phase === 'aim');
  const first = v.turn;
  const other = v.seas.find((s) => s.pid !== first).pid;
  // out of turn, at the own sea, outside of the sea: nothing happens
  by(other).ws.send({ t: 'game', a: 'fire', aims: [{ sea: first, cell: 0 }] });
  by(first).ws.send({ t: 'game', a: 'fire', aims: [{ sea: first, cell: 0 }] });
  const err = await by(first).ws.event((e) => e.e === 'error');
  assert.equal(err.error, 'aim');
  by(first).ws.send({ t: 'game', a: 'fire', aims: [{ sea: other, cell: 49 }] });

  /** fires and skips the show */
  const shoot = async (pid: string, cell: number) => {
    const sea = pid === first ? other : first;
    const { round } = v;
    // (more than one shot: only the first one counts)
    by(pid).ws.send({
      t: 'game',
      a: 'fire',
      aims: [
        { sea, cell },
        { sea, cell: 33 },
      ],
    });
    const f = await host.game('battle', (d) => d.phase === 'fire' && d.round === round);
    assert.equal(f.volley.shots.length, 1);
    host.send({ t: 'next' });
    v = await host.game('battle', (d) => d.phase === 'end' || d.round === round + 1);
    return f.volley.shots[0];
  };
  assert.equal((await shoot(first, WATER[0])).hit, false);
  assert.equal(v.turn, other, 'missed: the other one');
  assert.equal((await shoot(other, WATER[0])).hit, false);
  for (const [i, c] of CELLS.entries()) {
    assert.equal(v.turn, first, 'hit: again');
    const s = await shoot(first, c);
    assert.equal(s.hit, true);
    assert.equal(!!s.sunk, [2, 5, 7].includes(i));
  }
  assert.equal(v.phase, 'end');
  assert.equal(v.winner, first);
  assert.equal(v.points[first], 8 * PTS_HIT + 3 * PTS_SINK + PTS_LAST);
  assert.equal(v.found.find((f) => f.pid === first).ships.length, 3, 'where they were');
  host.send({ t: 'next' });
  const podium = await host.view('podium', 5000);
  assert.equal(podium.view.ranking[0].id, first);
  host.send({ t: 'lobby' });
  for (const p of phones) p.ws.close();
  host.close();
});

test(
  'ships: a salvo of three, the secret stays secret, the lifeboat shoots on',
  { timeout: 40_000 },
  async () => {
    const { host, phones, by, intro } = await begin(['Cem', 'Dua', 'Eli'], { shots: 5 });
    assert.equal(intro.salvo, true);
    let v = await host.game('battle', (d) => d.phase === 'aim');
    const [a, b, c] = v.seas.map((s) => s.pid);
    const mine = await by(a).ws.game('battle');
    assert.deepEqual(mine.ships, FLEET);
    assert.equal(mine.shots, 5);
    assert.ok(!JSON.stringify(mine.seas).includes('"len"'), 'no ship in what everybody sees');

    const fire = (pid: string, sea: string, cells: number[]) =>
      by(pid).ws.send({ t: 'game', a: 'fire', aims: cells.map((cell) => ({ sea, cell })) });
    const volley = async () => {
      const { round } = v;
      const f = await host.game('battle', (d) => d.phase === 'fire' && d.round === round);
      host.send({ t: 'next' });
      v = await host.game('battle', (d) => d.phase === 'end' || d.round === round + 1);
      return f.volley.shots;
    };
    fire(a, c, CELLS.slice(0, 5));
    fire(b, c, CELLS.slice(3));
    fire(c, a, WATER.slice(0, 5));
    const shots = await volley();
    assert.equal(shots.length, 15);
    assert.equal(shots.filter((s) => s.again).length, 2, 'two cells hit twice');
    const gone = v.seas.find((s) => s.pid === c);
    assert.deepEqual([gone.left.length, gone.sunk.length], [0, 3]);
    assert.equal(v.phase, 'aim');
    assert.equal(v.points[a], 5 * PTS_HIT + PTS_SINK);
    assert.equal(v.points[b], 5 * PTS_HIT + 2 * PTS_SINK);

    const boat = await by(c).ws.game('battle', (d) => d.phase === 'aim' && d.round === 2);
    assert.equal(boat.shots, 1, 'one shot from the lifeboat');
    fire(c, a, [CELLS[0]]);
    fire(a, b, CELLS.slice(0, 5));
    fire(b, a, [WATER[5], WATER[6]]);
    assert.equal((await volley()).filter((s) => s.by === c).length, 1);
    fire(a, b, CELLS.slice(5));
    fire(b, a, [CELLS[1]]);
    fire(c, a, [CELLS[2]]);
    await volley();
    assert.equal(v.phase, 'end');
    assert.equal(v.winner, a);
    assert.equal(v.points[c], 2 * PTS_HIT + PTS_SINK);
    host.send({ t: 'lobby' });
    for (const p of phones) p.ws.close();
    host.close();
  },
);

test('ships: whoever does nothing gets a fleet and a gunner', { timeout: 30_000 }, async () => {
  const { host, phones } = await setupTable(srv, ['Fay', 'Gus', 'Hal']);
  host.send({ t: 'start', gameId: 'ships', settings });
  await host.game('intro');
  host.send({ t: 'next' });
  await host.game('place');
  host.send({ t: 'next' });
  await host.game('battle', (d) => d.phase === 'aim');
  host.send({ t: 'next' });
  const v = await host.game('battle', (d) => d.phase === 'fire');
  assert.equal(v.volley.shots.length, 6);
  assert.ok(v.volley.shots.every((s) => s.by !== s.sea));
  host.send({ t: 'lobby' });
  for (const p of phones) p.ws.close();
  host.close();
});
