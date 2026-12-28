// Autoscooter: driving, sliding and crashing, the platform that gets smaller, who pushed whom off,
// places and points, the bots, and a game over the network.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  BLAME_S,
  BOOST_V,
  BTN_BOOST,
  collide,
  drive,
  driveFor,
  MAX_CHARGE,
  newCar,
  NO_STICK,
  packCar,
  radiusAt,
  radiusFor,
  ringWarning,
  RINGS,
  ROUND_S,
  SHRINK_AT,
  speedOf,
  STEP,
  TICK_MS,
  TOP_V,
  TURN,
  unpackCar,
  WARN_S,
  type Car,
  type ScooterEvent,
} from '../shared/games/scooter.ts';
import { World } from '../server/games/scooter/world.ts';
import { botStick } from '../server/games/scooter/bot.ts';
import { startServer, setupTable, sleep, type Msg, type TestServer } from './helpers.ts';

const DT = TICK_MS / 1000;
const GAS = { x: 0, y: -1, b: 0 };
const FIRE = { x: 0, y: 0, b: BTN_BOOST };

/** Cars placed by hand, [x, y, heading], and no chips. */
function world(at: [number, number, number][], shrink = true) {
  const w = new World({ pids: at.map((_, i) => `p${i}`), chips: 'few', shrink, seed: 1 });
  w.chips = [];
  Object.assign(w, { want: 0 });
  at.forEach(([x, y, a], i) => Object.assign(w.riders[i], { x, y, a }));
  return w;
}

function run(w: World, s: number): ScooterEvent[] {
  const ev: ScooterEvent[] = [];
  for (let t = 0; t < s; t += DT) ev.push(...w.step(DT));
  return ev;
}
const outs = (ev: ScooterEvent[]) => ev.filter((e) => e.e === 'out');

/** How far a car gets with a boost of `n` chips. */
function slideOf(n: number): number {
  const c = newCar(0, 0, 0);
  c.charge = n;
  drive(c, FIRE, STEP);
  for (let i = 0; i < 600; i++) drive(c, NO_STICK, STEP);
  return c.x;
}

describe('driving', () => {
  test('the stick drives like in Kart: up is gas, down brakes and reverses, right turns right', () => {
    const c = newCar(0, 0, 0);
    driveFor(c, GAS, 0.5);
    driveFor(c, GAS, 0.5);
    driveFor(c, GAS, 0.5);
    assert.ok(Math.abs(speedOf(c) - TOP_V) < 0.2, `${speedOf(c)}`);
    assert.ok(c.x > 5 && Math.abs(c.y) < 1e-6);
    driveFor(c, { x: 0, y: 1, b: 0 }, 0.5);
    assert.ok(speedOf(c) < 0.7);
    driveFor(c, { x: 0, y: 1, b: 0 }, 0.5);
    assert.ok(c.vx < -1, 'it reverses');
    // y points down on the TV: a right turn from +x goes to +y
    const r = newCar(0, 0, 0);
    driveFor(r, { x: 0.7, y: -0.7, b: 0 }, 0.4);
    assert.ok(r.a > 0.3 && r.y > 0);
  });

  test('a car is heavy: it swings into a turn, swings on, and takes a while to top speed', () => {
    const c = newCar(0, 0, 0);
    const right = { x: 1, y: 0, b: 0 };
    driveFor(c, right, 0.1);
    assert.ok(c.a > 0 && c.a < (TURN * 0.1) / 2, `${c.a}`);
    driveFor(c, right, 0.4);
    const before = c.a;
    driveFor(c, NO_STICK, 0.5);
    assert.ok(c.a > before + 0.15, 'it turns on for a moment');
    // a quarter turn takes about a second
    const q = newCar(0, 0, 0);
    driveFor(q, right, 0.5);
    driveFor(q, right, 0.3);
    assert.ok(q.a < Math.PI / 2, `${q.a}`);
    const g = newCar(0, 0, 0);
    driveFor(g, GAS, 0.5);
    assert.ok(speedOf(g) < TOP_V * 0.7, `${speedOf(g)}`);
  });

  test('from full speed it brakes within two metres', () => {
    const c: Car = { ...newCar(0, 0, 0), vx: TOP_V };
    for (let i = 0; speedOf(c) > 0.1 && c.vx > 0 && i < 240; i++)
      drive(c, { x: 0, y: 1, b: 0 }, STEP);
    assert.ok(c.x < 2, `${c.x} m`);
  });

  test('more chips: faster and further, a full boost from the middle goes over the edge', () => {
    assert.ok(slideOf(1) > 2.5 && slideOf(1) < radiusFor(2));
    assert.ok(slideOf(2) > slideOf(1) + 2 && slideOf(3) > slideOf(2) + 2);
    assert.ok(slideOf(3) > radiusFor(8), `${slideOf(3)}`);
  });

  test('a boost needs chips and a new press, and burns them all', () => {
    const c = newCar(0, 0, 0);
    assert.equal(drive(c, FIRE, STEP), 0);
    c.charge = 2;
    assert.equal(drive(c, FIRE, STEP), 0, 'the button is still held');
    drive(c, NO_STICK, STEP);
    assert.equal(drive(c, FIRE, STEP), 2);
    assert.equal(c.charge, 0);
    assert.ok(Math.abs(speedOf(c) - BOOST_V[2]) < 0.2);
  });

  test('no brakes in a slide', () => {
    const go = (y: number) => {
      const c: Car = { ...newCar(0, 0, 0), charge: 3 };
      drive(c, FIRE, STEP);
      driveFor(c, { x: 0, y, b: 0 }, 0.4);
      return c.x;
    };
    assert.equal(go(1), go(-1));
  });

  test('the wire keeps a car', () => {
    const c: Car = { ...newCar(1.234, -5.678, 2.5), vx: 3.21, w: -1, charge: 2, held: true };
    const { car, stick } = unpackCar(packCar(c, { x: 0.5, y: -0.25, b: 1 }));
    assert.ok(Math.abs(car.x - c.x) < 0.01 && Math.abs(car.vx - c.vx) < 0.01);
    assert.deepEqual([car.charge, car.held, car.alive], [2, true, true]);
    assert.deepEqual(stick, { x: 0.5, y: -0.25, b: BTN_BOOST });
  });
});

describe('crashing', () => {
  test('who hits a standing car stops, the other one flies', () => {
    const a: Car = { ...newCar(0, 0, 0), vx: 12 };
    const b = newCar(1.7, 0, 0);
    assert.equal(collide(a, b), 12);
    assert.ok(a.vx < 1.5 && b.vx > 10, `${a.vx} ${b.vx}`);
    assert.ok(Math.abs(a.vx + b.vx - 12) < 1e-9, 'no speed comes out of nowhere');
    assert.equal(collide(a, b), 0, 'once');
    assert.ok(b.daze > 0);
  });

  test('a full boost throws a car over the edge and keeps the one who hit on it', () => {
    const w = world([
      [-1, 0, 0],
      [3, 0, 0],
    ]);
    w.riders[0].charge = MAX_CHARGE;
    w.pad('p0', FIRE);
    const ev = run(w, 2);
    assert.deepEqual(
      outs(ev).map((e) => e.e === 'out' && [e.pid, e.by, e.left]),
      [['p1', 'p0', 1]],
    );
    assert.ok(w.riders[0].alive && w.over);
    assert.equal(w.riders[0].kicks, 1);
    assert.deepEqual(
      w.places().map((p) => [p.rider.pid, p.place]),
      [
        ['p0', 1],
        ['p1', 2],
      ],
    );
  });

  test('whoever misses goes over the edge alone', () => {
    const w = world([
      [0, 0, 0],
      [3, 4, 0],
    ]);
    w.riders[0].charge = MAX_CHARGE;
    w.pad('p0', FIRE);
    const [e] = outs(run(w, 2));
    assert.ok(e.e === 'out' && e.pid === 'p0' && e.by === null);
  });

  test('an old bump is nobody’s fault any more', () => {
    const w = world([
      [0, 0, 0],
      [5, 0, 0],
    ]);
    Object.assign(w.riders[1], { by: 'p0', byAt: 0 });
    run(w, BLAME_S + 0.5);
    w.riders[1].x = 20;
    const [e] = outs(run(w, DT));
    assert.ok(e.e === 'out' && e.by === null);
    assert.equal(w.riders[0].kicks, 0);
  });

  test('a press between two steps is not lost', () => {
    const w = world([
      [0, 0, 0],
      [0, 6, 0],
    ]);
    w.riders[0].charge = 1;
    w.pad('p0', FIRE);
    w.pad('p0', NO_STICK);
    assert.ok(w.step(DT).some((e) => e.e === 'boost' && e.n === 1));
  });
});

describe('the platform', () => {
  test('its rings blink, then fall, one after the other', () => {
    assert.equal(radiusAt(12, SHRINK_AT - 0.1, true), 12);
    assert.equal(ringWarning(SHRINK_AT - WARN_S - 0.1, true), null);
    assert.ok(ringWarning(SHRINK_AT - 1, true)! > 0.9);
    assert.ok(radiusAt(12, SHRINK_AT, true) < 12);
    const end = radiusAt(12, ROUND_S, true);
    assert.ok(end > 4 && end < 5.5, `${end}`);
    assert.equal(radiusAt(12, ROUND_S, false), 12);
    assert.equal(ringWarning(ROUND_S, true), null, `${RINGS} rings, then it stays`);
  });

  test('a car on a falling ring falls, chips too; together they share the place', () => {
    const w = world([
      [8.5, 0, 0],
      [-8.5, 0, 0],
      [0, 0, 0],
    ]);
    w.chips = [
      [1, 0, 8.6],
      [2, 0, 3],
    ];
    w.t = SHRINK_AT - 0.01;
    assert.equal(outs(run(w, DT)).length, 2);
    assert.deepEqual(
      w.chips.map((c) => c[0]),
      [2],
    );
    assert.deepEqual(
      w.places().map((p) => p.place),
      [1, 2, 2],
    );
  });

  test('time is up: everybody up there shares the win', () => {
    const w = world(
      [
        [2, 0, 0],
        [-2, 0, 0],
      ],
      false,
    );
    w.t = ROUND_S - 0.01;
    assert.ok(!w.over);
    run(w, DT);
    assert.ok(w.over);
    assert.deepEqual(
      w.places().map((p) => p.place),
      [1, 1],
    );
  });

  test('chips lie on the platform, a car holds three', () => {
    const w = new World({ pids: ['a', 'b', 'c', 'd', 'e'], chips: 'lots', shrink: true, seed: 4 });
    assert.ok(w.chips.length >= 8);
    for (const [, x, y] of w.chips) assert.ok(Math.hypot(x, y) < w.r0 - 1);
    const r = w.riders[0];
    w.chips = [0, 1, 2, 3].map((i) => [100 + i, r.x, r.y]);
    w.step(DT);
    assert.equal(r.charge, MAX_CHARGE);
    assert.ok(w.chips.some((c) => c[0] === 103));
  });
});

describe('bots', () => {
  test('a bot turns back at the edge and rams who is lined up', () => {
    const mind = { want: 2, aim: 0.2 };
    const edge: Car = { ...newCar(10, 0, 0), vx: 4 };
    assert.ok(Math.abs(botStick(edge, [], [], 12, mind).x) > 0.5);
    const me: Car = { ...newCar(0, 0, 0), charge: 2 };
    assert.equal(botStick(me, [newCar(4, 0, 0)], [], 12, mind).b, BTN_BOOST);
    assert.equal(botStick(me, [newCar(0, 4, 0)], [], 12, mind).b, 0);
  });

  test('rounds of bots end, and mostly by ramming', () => {
    let kicks = 0,
      falls = 0,
      time = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const w = new World({
        pids: ['a', 'b', 'c', 'd', 'e', 'f'],
        chips: 'normal',
        shrink: true,
        seed,
      });
      for (let i = 0; !w.over; i++) {
        if (i % 3 === 0)
          w.alive.forEach((r, k) =>
            w.pad(
              r.pid,
              botStick(
                r,
                w.riders.filter((o) => o !== r),
                w.chips,
                w.radius,
                { want: 1 + (k % 3), aim: 0.1 + k * 0.04 },
              ),
            ),
          );
        for (const e of outs(w.step(DT))) {
          falls++;
          if (e.e === 'out' && e.by) kicks++;
        }
      }
      time += w.t / 12;
    }
    assert.ok(kicks / falls > 0.5, `${kicks} of ${falls} pushed off`);
    assert.ok(time > 8 && time < 80, `a round takes ${time.toFixed(0)} s`);
  });
});

describe('over the network', () => {
  let srv: TestServer;
  before(async () => {
    srv = await startServer();
  });
  after(async () => {
    await srv?.stop();
  });

  test(
    'a round: the same for TV and phones, bad pads do no harm',
    { timeout: 60_000 },
    async () => {
      const { host, phones } = await setupTable(srv, ['Ada', 'Bo', 'Cy']);
      host.send({ t: 'start', gameId: 'scooter', settings: { rounds: 1, chips: 'lots' } });
      const intro = await host.game('intro');
      assert.equal(intro.shrink, true);
      host.send({ t: 'next' });
      const play = await host.game('play');
      const mine = await phones[0].ws.game('play');
      assert.equal(mine.me, phones[0].pid);
      assert.deepEqual([mine.order, mine.chips], [play.order, play.chips]);
      const isTick = (e: Msg) => e.e === 'tick';
      assert.equal((await phones[1].ws.event(isTick, 3000, 'ticks on the phone')).p.length, 3);
      await sleep(Math.max(0, play.goAt - Date.now()) + 100);
      phones[0].ws.send({ t: 'game', a: 'pad', x: 'nonsense', y: {}, b: -7 });
      // everybody straight on over the middle and down on the other side
      const pads = setInterval(() => {
        for (const p of phones) p.ws.send({ t: 'game', a: 'pad', x: 0, y: -1, p: 0, b: 0 });
      }, 100);
      const out = await host.event((e: Msg) => e.e === 'out', 20_000, 'somebody falls');
      assert.ok(play.order.includes(out.pid));
      const won = await phones[0].ws.event((e: Msg) => e.e === 'won', 20_000, 'the round is won');
      clearInterval(pads);
      const brk = await host.game('break');
      assert.equal(brk.next, 'end');
      assert.equal(brk.results.length, 3);
      assert.equal(brk.results[0].pid, won.pids[0]);
      assert.ok(brk.results[0].pts >= 5);
      assert.equal((await phones[2].ws.game('break')).top.length, 3);
      host.close();
      for (const p of phones) p.ws.close();
    },
  );
});
