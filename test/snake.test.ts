// Schlangengrube: the world (moving, eating, crashing, corpse food, boost, respawn), the bot and
// a game over the network with bots.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import * as esbuild from 'esbuild';
import {
  arenaRadius,
  lengthOf,
  makeArena,
  wallGap,
  wrapPoint,
  JUMP,
  BOOST_MIN,
  F_ALIVE,
  F_BOOST,
  FOOD_SNAKE0,
  FULL_EVERY,
  RESPAWN_MS,
  SPAWN_SAFE_MS,
  START_MASS,
  TICK_MS,
  turnOf,
  widthOf,
  type PhoneTick,
  type SnakeRow,
} from '../shared/games/snake.ts';
import { World, trim, type WorldEvent } from '../server/games/snake/world.ts';
import { MAX_CREDIT } from '../server/kit/timing.ts';
import { botSteer } from '../server/games/snake/bot.ts';
import { createBotBrain, type BotMsg } from '../server/botbrain.ts';
import {
  startServer,
  setupTable,
  sleep,
  newDevice,
  req,
  Client,
  type Msg,
  type TestServer,
} from './helpers.ts';

const DT = TICK_MS / 1000;

/** A world without food, the snakes placed by hand (head at x/y, heading `angle`). */
function world(
  at: [number, number, number][],
  mass = START_MASS,
  opts: Partial<ConstructorParameters<typeof World>[0]> = {},
) {
  const w = new World({ pids: at.map((_, i) => `p${i}`), food: 'few', seed: 1, ...opts });
  for (const f of [...w.food.values()]) w.removeFood(f);
  w.target = 0;
  w.added = [];
  w.removed = [];
  at.forEach(([x, y, angle], i) => place(w, i, x, y, angle, mass));
  return w;
}

function place(w: World, i: number, x: number, y: number, angle: number, mass = START_MASS) {
  const s = w.snakes[i];
  s.mass = mass;
  s.angle = s.want = angle;
  s.safeUntil = 0;
  s.pts = [];
  for (let d = 0; d <= lengthOf(mass); d += 6)
    s.pts.push(x - Math.cos(angle) * d, y - Math.sin(angle) * d);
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

/** Like run(), with the stick at full lock to the right: the snake goes round its tightest circle. */
function circle(w: World, t0: number, ms: number): { now: number; ev: WorldEvent[] } {
  const s = w.snakes[0];
  const ev: WorldEvent[] = [];
  let now = t0;
  for (let t = 0; t < ms; t += TICK_MS) {
    s.want = s.angle + Math.PI / 2;
    now += TICK_MS;
    ev.push(...w.step(DT, now));
  }
  return { now, ev };
}

const pathLen = (pts: number[]) => {
  let l = 0;
  for (let i = 2; i < pts.length; i += 2)
    l += Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]);
  return l;
};

test('snake: the arena grows with the players, everybody spawns inside, apart', () => {
  assert.ok(arenaRadius(16) > arenaRadius(4));
  const w = new World({
    pids: Array.from({ length: 16 }, (_, i) => `p${i}`),
    food: 'normal',
    seed: 3,
  });
  assert.equal(w.snakes.length, 16);
  assert.ok(w.food.size >= w.target, 'food is out from the start');
  for (const s of w.snakes) {
    assert.ok(s.alive);
    assert.equal(s.mass, START_MASS);
    assert.ok(Math.hypot(s.pts[0], s.pts[1]) < w.arena.w * 0.75);
  }
  for (const f of w.food.values()) assert.ok(Math.hypot(f.x, f.y) < w.arena.w);
});

test('snake: trim cuts a path to its length', () => {
  const pts = [0, 0, 10, 0, 20, 0, 30, 0];
  trim(pts, 15);
  assert.deepEqual(pts, [0, 0, 10, 0, 15, 0]);
});

test('snake: moves, turns towards the stick, keeps its length', () => {
  const w = world([[0, 0, 0]]);
  const { now } = run(w, 0, 1000);
  const s = w.snakes[0];
  assert.ok(Math.abs(s.pts[0] - 120) < 8, `one second straight on (${s.pts[0]})`);
  assert.ok(Math.abs(pathLen(s.pts) - lengthOf(s.mass)) < 1);
  w.pad('p0', 0, 1, false); // down
  run(w, now, 1000);
  assert.ok(Math.abs(s.angle - Math.PI / 2) < 0.05, `turned down (${s.angle})`);
  // a stick in the dead zone changes nothing
  w.pad('p0', 0.1, 0, false);
  assert.ok(Math.abs(s.want - Math.PI / 2) < 0.01);
});

test('snake: eats food and grows', () => {
  const w = world([[0, 0, 0]]);
  w.addFood(30, 0, 4, 0, true);
  w.added = [];
  run(w, 0, 400);
  const s = w.snakes[0];
  assert.equal(s.mass, START_MASS + 4);
  assert.equal(s.eaten, 1);
  assert.equal(w.food.size, 0);
  assert.equal(w.removed.length, 1, 'the TV hears about it');
});

test('snake: a head in another body crashes – the body turns into food in its colour', () => {
  // p1 lies across the way of p0 (and moves away from it)
  const w = world(
    [
      [-100, 0, 0],
      [0, -80, -Math.PI / 2],
    ],
    60,
  );
  const { now, ev } = run(w, 0, 1000);
  const out = ev.find((e) => e.e === 'out');
  assert.ok(out && out.e === 'out');
  assert.equal(out.pid, 'p0');
  assert.equal(out.by, 'p1');
  assert.equal(out.how, 'snake');
  const [a, b] = w.snakes;
  assert.ok(!a.alive);
  assert.ok(b.alive, 'the one it ran into lives on');
  assert.equal(b.kills, 1);
  assert.equal(a.deaths, 1);
  const corpse = [...w.food.values()].filter((f) => f.c === FOOD_SNAKE0 + 0);
  const total = corpse.reduce((n, f) => n + f.v, 0);
  assert.ok(corpse.length >= 3 && total >= 60 * 0.6, `corpse food (${corpse.length}, ${total})`);
  // back after RESPAWN_MS, small, safe for a moment
  const back = run(w, now, RESPAWN_MS + 200);
  assert.ok(back.ev.some((e) => e.e === 'spawn' && e.pid === 'p0'));
  assert.ok(a.alive);
  assert.equal(a.mass, START_MASS);
  assert.ok(a.safeUntil > now);
});

test('snake: equally long, heads together – both go; just respawned – nobody', () => {
  const w = world([
    [-40, 0, 0],
    [40, 0, Math.PI],
  ]);
  const { ev } = run(w, 0, 500);
  const outs = ev.filter((e) => e.e === 'out');
  assert.equal(outs.length, 2);
  assert.ok(outs.every((e) => e.e === 'out' && e.how === 'head'));

  const v = world([
    [-40, 0, 0],
    [40, 0, Math.PI],
  ]);
  for (const s of v.snakes) s.safeUntil = 1e9;
  assert.ok(!run(v, 0, 500).ev.some((e) => e.e === 'out'), 'safe snakes pass through');
  assert.ok(SPAWN_SAFE_MS > 0);
});

test('snake: head to head the longer one lives on and gets the kill', () => {
  // straight on, a bit off centre, boosting (past each other within a step), across
  const meets: [[number, number, number], [number, number, number], boolean][] = [
    [[-60, 0, 0], [60, 0, Math.PI], false],
    [[-60, 0, 0], [60, 10, Math.PI], false],
    [[-60, 0, 0], [60, 10, Math.PI], true],
    [[-60, 0, 0], [0, -60, Math.PI / 2], false],
  ];
  for (const [a, b, boost] of meets) {
    for (const big of [0, 1]) {
      const w = world([a, b]);
      place(w, big, ...[a, b][big], 60);
      place(w, 1 - big, ...[a, b][1 - big], 40);
      for (const s of w.snakes) s.boost = boost;
      const outs = run(w, 0, 600).ev.filter((e) => e.e === 'out');
      const what = JSON.stringify([a, b, boost, big]);
      assert.equal(outs.length, 1, what);
      assert.equal(outs[0].pid, `p${1 - big}`, what);
      assert.ok(outs[0].e === 'out' && outs[0].how === 'head', what);
      assert.ok(w.snakes[big].alive);
      assert.equal(w.snakes[big].kills, 1);
      assert.equal(w.snakes[big].deaths, 0);
    }
  }
});

test('snake: a long snake in the body of a short one loses – right behind the head too', () => {
  for (const behind of [12, 30]) {
    // p1 (short) goes up across the way of p0 (long)
    const w = world([
      [-20, 0, 0],
      [0, -behind, -Math.PI / 2],
    ]);
    place(w, 0, -20, 0, 0, 200);
    const outs = w.step(DT, TICK_MS).filter((e) => e.e === 'out');
    assert.equal(outs.length, 1, `${behind} behind the head`);
    assert.ok(outs[0].e === 'out' && outs[0].pid === 'p0' && outs[0].how === 'snake');
    assert.ok(w.snakes[1].alive, 'the short one lives on');
    assert.equal(w.snakes[1].kills, 1);
  }
});

test('snake: the wall', () => {
  const w = world([[0, 0, 0]]);
  const { ev } = run(w, 0, 8000);
  const out = ev.find((e) => e.e === 'out');
  assert.ok(out && out.e === 'out' && out.how === 'wall' && out.by === null);
});

test('snake: own body – passed through by default, a crash with passthrough off', () => {
  // mass 100: longer than its tightest circle, so going round it meets its own body
  const w = world([[0, 0, 0]], 100);
  assert.equal(w.passthrough, true);
  assert.ok(!circle(w, 0, 4000).ev.some((e) => e.e === 'out'), 'round and round, no crash');

  const v = world([[0, 0, 0]], 100);
  v.passthrough = false;
  const { ev } = circle(v, 0, 4000);
  const outs = ev.filter((e) => e.e === 'out');
  assert.equal(outs.length, 1);
  const out = outs[0];
  assert.ok(out.e === 'out');
  assert.equal(out.pid, 'p0');
  assert.equal(out.how, 'self');
  assert.equal(out.by, null, 'nobody gets the kill');
  const s = v.snakes[0];
  assert.ok(!s.alive);
  assert.equal(s.deaths, 1);
  assert.equal(s.kills, 0);
  assert.ok(
    [...v.food.values()].some((f) => f.c === FOOD_SNAKE0),
    'falls apart into food like any crash',
  );
});

test('snake: passthrough off – a U-turn is safe, so is a small snake going round', () => {
  for (const mass of [100, 700]) {
    const w = world([[0, 0, 0]], mass);
    w.passthrough = false;
    w.pad('p0', -1, 0, false); // straight back: the tightest turn, then along its own body
    const { ev } = run(w, 0, 2500);
    assert.ok(!ev.some((e) => e.e === 'out'), `U-turn at mass ${mass}`);
    assert.ok(Math.abs(Math.abs(w.snakes[0].angle) - Math.PI) < 0.05, 'turned around');
  }
  // a fresh snake is shorter than its tightest circle
  const v = world([[0, 0, 0]]);
  v.passthrough = false;
  assert.ok(!circle(v, 0, 5000).ev.some((e) => e.e === 'out'), 'fresh snake circles');
  // still safe right after spawning
  const u = world([[0, 0, 0]], 100);
  u.passthrough = false;
  u.snakes[0].safeUntil = 1e9;
  assert.ok(!circle(u, 0, 4000).ev.some((e) => e.e === 'out'), 'blinking: no crash');
});

test('snake: with passthrough off the phone tick shows its own body (not the neck)', () => {
  const w = world([[0, 0, 0]], 100);
  assert.deepEqual(w.phoneTick('p0', 1).near, [], 'harmless: not shown');
  w.passthrough = false;
  const near = w.phoneTick('p0', 1).near;
  assert.ok(near.length >= 3 * 20, `its body (${near.length / 3} points)`);
  for (let i = 0; i < near.length; i += 3)
    assert.ok(-near[i] > 2 * widthOf(100) - 1, `past the neck (${near[i]})`);
});

test('snake: boost – faster, costs mass, drops food, not below BOOST_MIN', () => {
  const w = world([[-200, 0, 0]], 40);
  const s = w.snakes[0];
  w.pad('p0', 1, 0, true);
  run(w, 0, 1000);
  assert.ok(s.pts[0] > -200 + 200, `twice as fast (${s.pts[0]})`);
  assert.ok(s.mass < 40 && s.mass > 25, `costs mass (${s.mass})`);
  assert.ok(w.food.size >= 3, 'drops food behind');
  assert.ok(w.row(s, 0)[4] & F_BOOST);
  // no boost for tiny snakes
  const v = world([[-200, 0, 0]], BOOST_MIN - 2);
  v.pad('p0', 1, 0, true);
  run(v, 0, 1000);
  assert.ok(v.snakes[0].pts[0] < -200 + 140, 'normal speed');
  assert.equal(v.snakes[0].mass, BOOST_MIN - 2);
});

test('snake: a rectangular pit – everything inside, the wall is deadly at its edges', () => {
  const a = makeArena('rect', 8);
  assert.ok(a.w > a.h, 'wider than high');
  const r = arenaRadius(8);
  assert.ok(Math.abs((4 * a.w * a.h) / (Math.PI * r * r) - 1) < 0.02, 'as roomy as the round one');
  const w = new World({ pids: ['a', 'b', 'c'], food: 'lots', seed: 5, shape: 'rect' });
  for (const s of w.snakes) assert.ok(wallGap(w.arena, s.pts[0], s.pts[1]) > 0);
  for (const f of w.food.values()) assert.ok(wallGap(w.arena, f.x, f.y) > 0);
  // a corner the round pit doesn't have: inside here
  assert.ok(wallGap(a, a.w * 0.9, a.h * 0.9) > 0 && Math.hypot(a.w * 0.9, a.h * 0.9) > r);
  // straight into the right wall
  const v = world([[0, 0, 0]], START_MASS, { shape: 'rect' });
  const { ev } = run(v, 0, (v.arena.w / 120) * 1000 + 500);
  assert.ok(ev.some((e) => e.e === 'out' && e.how === 'wall'));
});

test('snake: open edge – out at one side, in at the other, the body keeps its length', () => {
  for (const shape of ['round', 'rect'] as const) {
    const w = world([[0, 0, 0]], 40, { shape, walls: 'wrap' });
    const s = w.snakes[0];
    const { ev } = run(w, 0, (w.arena.w / 120) * 1000 + 800);
    assert.ok(!ev.some((e) => e.e === 'out'), `${shape}: no crash`);
    assert.ok(s.alive);
    assert.ok(s.pts[0] < 0, `${shape}: came in on the left (${s.pts[0]})`);
    assert.ok(wallGap(w.arena, s.pts[0], s.pts[1]) >= 0, `${shape}: inside`);
    assert.ok(pathLen(s.pts) > lengthOf(s.mass) + JUMP, `${shape}: the body jumps`);
  }
  // the jump counts no length
  const w = world([[0, 0, 0]], 40, { walls: 'wrap' });
  run(w, 0, (w.arena.w / 120) * 1000 + 200);
  const s = w.snakes[0];
  let len = 0;
  for (let i = 2; i < s.pts.length; i += 2) {
    const d = Math.hypot(s.pts[i] - s.pts[i - 2], s.pts[i + 1] - s.pts[i - 1]);
    if (d <= JUMP) len += d;
  }
  assert.ok(Math.abs(len - lengthOf(s.mass)) < 1, `length without the jump (${len})`);
  // round: through the middle, the same way
  const p = wrapPoint(makeArena('round', 4), 500, 0)!;
  assert.ok(p[0] < 0 && Math.abs(p[1]) < 1e-9);
  assert.equal(wrapPoint(makeArena('round', 4), 10, 0), null);
  assert.deepEqual(wrapPoint({ shape: 'rect', w: 100, h: 50, wrap: true }, 103, -52), [-97, 48]);
});

test('snake: a late stick counts from when it was moved – the turn starts back then', () => {
  const turned = (ago: number | null) => {
    const w = world([[0, 0, 0]]);
    const s = w.snakes[0];
    w.pad('p0', 1, 0, false);
    const { now } = run(w, 0, 500);
    // the stick goes down; the message took `ago` ms
    w.pad('p0', 0, 1, false, ago === null ? 0 : now - ago);
    w.step(DT, now + TICK_MS);
    return s.angle;
  };
  const rate = turnOf(widthOf(START_MASS));
  const plain = turned(null);
  assert.ok(Math.abs(plain - rate * DT) < 1e-6, 'without a time: one step of turning');
  const made = turned(100);
  assert.ok(Math.abs(made - rate * (DT + 0.1)) < 0.01, `100 ms made up for (${made})`);
  // never more than the kit allows (MAX_CREDIT), however old the stamp
  const capped = turned(5000);
  assert.ok(Math.abs(capped - rate * (DT + MAX_CREDIT / 1000)) < 0.01, `capped (${capped})`);
  // the same stick again is no new input
  const w = world([[0, 0, 0]]);
  w.pad('p0', 1, 0, false, 1);
  assert.equal(w.snakes[0].wantAt, 0);
});

test('snake: limited boost – lasts its seconds, recharges what was used, emptied it waits', () => {
  const w = world([[-300, 0, 0]], 200, { boost: 3, walls: 'wrap' });
  const s = w.snakes[0];
  w.pad('p0', 1, 0, true);
  let { now } = run(w, 0, 1000);
  assert.ok(s.boosting && Math.abs(s.fuel - 2) < 0.06, `one second used (${s.fuel})`);
  // let go for half a second: half a second back, not all three
  w.pad('p0', 1, 0, false);
  ({ now } = run(w, now, 500));
  assert.ok(Math.abs(s.fuel - 2.5) < 0.06, `recharged what was let go (${s.fuel})`);
  assert.equal(w.phoneTick('p0', 1).fuel, 0.83);
  // hold until it is empty: no boost, even held, until it is full again
  w.pad('p0', 1, 0, true);
  ({ now } = run(w, now, 2600));
  assert.ok(s.cool && !s.boosting && s.fuel < 0.2, `emptied (${s.fuel})`);
  assert.equal(w.row(s, now)[4] & F_BOOST, 0);
  assert.equal(w.phoneTick('p0', 1).cool, true);
  ({ now } = run(w, now, 2000));
  assert.ok(s.cool && !s.boosting, 'still recharging');
  ({ now } = run(w, now, 1200));
  assert.ok(!s.cool && s.boosting, 'full again: boosting');
  // unlimited: never runs out
  const v = world([[-300, 0, 0]], 200, { walls: 'wrap' });
  v.pad('p0', 1, 0, true);
  run(v, 0, 6000);
  assert.ok(v.snakes[0].boosting);
});

test('snake: asleep – out of the arena until the phone is back', () => {
  const w = world([[0, 0, 0]]);
  const ev: WorldEvent[] = [];
  w.sleep('p0', ev);
  assert.ok(!w.snakes[0].alive && w.snakes[0].asleep);
  assert.equal(w.snakes[0].deaths, 0, 'not counted as a crash');
  assert.ok(!run(w, 0, RESPAWN_MS * 3).ev.some((e) => e.e === 'spawn'));
  w.wake('p0', 10_000);
  assert.ok(run(w, 10_000, 1500).ev.some((e) => e.e === 'spawn'));
});

test('snake: the phone tick shows what is around the head', () => {
  const w = world([
    [0, 0, 0],
    [100, 50, Math.PI],
    [-300, 0, 0],
  ]);
  w.addFood(40, 10, 2, 0, true);
  const t = w.phoneTick('p0', 1);
  assert.ok(t.me);
  assert.deepEqual(t.arena, w.arena);
  assert.equal(t.fuel, null, 'no boost limit: no meter');
  assert.ok(t.near.length >= 3 && t.near.length % 3 === 0);
  assert.deepEqual(t.food.slice(0, 3), [40, 10, 2]);
  w.snakes[0].alive = false;
  assert.equal(w.phoneTick('p0', 1).me, null);
});

test('snake: the bot steers away from a body in front and towards food', () => {
  const base: PhoneTick = {
    me: [0, 0, 0, 14],
    mass: 20,
    rank: 1,
    near: [],
    food: [],
    arena: makeArena('round', 16),
    fuel: null,
    cool: false,
  };
  // a wall of body right ahead
  const near: number[] = [];
  for (let y = -120; y <= 120; y += 8) near.push(40, y, 8);
  const p = botSteer({ ...base, near }, () => 0.5);
  assert.ok(p.x < 0.5, `turns away (${p.x}, ${p.y})`);
  // food down there
  const q = botSteer({ ...base, food: [0, 120, 4, 10, 140, 2] }, () => 0.5);
  assert.ok(q.y > 0.6, `goes for the food (${q.x}, ${q.y})`);
  assert.deepEqual(botSteer({ ...base, me: null }), { x: 0, y: 0, b: 0 });
  // a wall right ahead (rect), unless the edge is open
  const rect = makeArena('rect', 4);
  const edge: PhoneTick = { ...base, me: [rect.w - 30, 0, 0, 14], arena: rect };
  assert.ok(botSteer(edge, () => 0.5).x < 0.5, 'turns away from the wall');
  const open = { ...edge, arena: { ...rect, wrap: true }, food: [rect.w - 10, 0, 4] };
  assert.ok(botSteer(open, () => 0.5).x > 0.9, 'open edge: straight on for the food');
});

// ------------------------------------------------------------------ over the network

describe('snake over the network', () => {
  let srv: TestServer;
  before(async () => {
    srv = await startServer();
  });
  after(async () => {
    await srv?.stop();
  });

  test('snake: views, ticks, a pad, a late joiner watches', { timeout: 30_000 }, async () => {
    const { host, room, phones } = await setupTable(srv, ['Ada', 'Bo']);
    host.send({
      t: 'start',
      gameId: 'snake',
      settings: { rounds: 1, roundTime: 60, food: 'normal' },
    });
    const intro = await host.game('intro');
    assert.equal(intro.passthrough, false, 'no passthrough by default');
    host.send({ t: 'next' });
    const play = await host.game('play');
    assert.equal(play.order.length, 2);
    assert.ok(play.food.length > 50);
    assert.deepEqual(play.arena, makeArena('rect', 2, true), 'rectangular and open by default');
    const me = phones[0];
    const pv = await me.ws.game('play');
    assert.equal(pv.me, me.pid);
    const tick = await host.event((e: Msg) => e.e === 'tick', 3000, 'ticks on the TV');
    assert.equal(tick.p.length, 2);
    assert.ok(tick.p.every((r: number[]) => r[4] & F_ALIVE));
    await sleep(Math.max(0, pv.goAt - Date.now()) + 100);
    const pt = await me.ws.event((e: Msg) => e.e === 'tick' && e.me, 3000, 'ticks on the phone');
    assert.equal(pt.mass, START_MASS);
    me.ws.send({ t: 'game', a: 'pad', x: 'nonsense', y: 1, b: 1 });
    me.ws.send({ t: 'game', a: 'pad', x: 0, y: 1, p: 0, b: 0 });
    // a phone that shows the pit gets what the TV gets, everything first – the other one doesn't
    assert.deepEqual(pv.arena, play.arena);
    assert.deepEqual(pv.order, play.order);
    const isPit = (e: Msg) => e.e === 'pit';
    me.ws.send({ t: 'game', a: 'view', on: 'yes' });
    assert.equal(await me.ws.event(isPit, 300).catch(() => null), null, 'not asked for');
    me.ws.send({ t: 'game', a: 'view', on: true });
    const first = await me.ws.event(isPit, 3000, 'the pit on the phone');
    assert.equal(first.p.length, 2);
    assert.ok(first.full.food.length > 50 && first.full.bodies.length === 2, 'all of it at first');
    const next = await me.ws.event((e: Msg) => isPit(e) && !e.full, 3000, 'then the changes');
    assert.equal(next.p.length, 2);
    assert.equal(await phones[1].ws.event(isPit, 300).catch(() => null), null, 'only who asks');
    me.ws.send({ t: 'game', a: 'view', on: false });
    await sleep(200);
    me.ws.msgs = [];
    assert.equal(await me.ws.event(isPit, 300).catch(() => null), null, 'switched off');
    // a late joiner doesn't jump in: no snake, the audience view
    const cookie = await newDevice(srv, room.code);
    await req('POST', `${srv.P}/api/profiles`, { cookie, body: { name: 'Cy' } });
    const cy = new Client(`ws://127.0.0.1:${srv.PP}/ws`, cookie);
    await cy.opened;
    const aud = await cy.wait((m: Msg) => m.t === 'view', 3000, 'late joiner view');
    assert.equal(aud.view.audience, true, 'a late joiner watches');
    const grown = await host.game('play', (v: Msg) => v.order.length > 2, 1500).catch(() => null);
    assert.equal(grown, null, 'no snake for the late joiner');
    host.close();
    cy.close();
    for (const p of phones) p.ws.close();
  });

  test('snake: 16 bots play a round', { timeout: 120_000 }, async () => {
    const names = Array.from({ length: 16 }, (_, i) => `Bot${i}`);
    const { host, phones } = await setupTable(srv, names);
    const brains = phones.map((p) =>
      createBotBrain({ send: (m: BotMsg) => p.ws.send({ t: 'game', ...m }), speed: 1 }),
    );
    phones.forEach((p, i) =>
      p.ws.ws.on('message', (d) => brains[i].onMessage(JSON.parse(String(d)))),
    );
    const seen = { out: 0, spawn: 0, eaten: 0, bytes: 0, ticks: 0 };
    host.ws.on('message', (d) => {
      const s = String(d);
      const m = JSON.parse(s);
      if (m.t !== 'gameEvent') return;
      if (m.data.e === 'tick') {
        seen.ticks++;
        seen.bytes += s.length;
        seen.eaten += m.data.fr.length;
      } else if (m.data.e in seen) seen[m.data.e as 'out' | 'spawn']++;
    });
    host.send({
      t: 'start',
      gameId: 'snake',
      settings: { rounds: 1, roundTime: 60, food: 'lots' },
    });
    await host.game('intro');
    host.send({ t: 'next' });
    const play = await host.game('play');
    assert.equal(play.order.length, 16);
    const brk = await host.game('break', () => true, 90_000);
    assert.equal(brk.results.length, 16);
    assert.equal(brk.next, 'end');
    assert.ok(seen.eaten >= 100, `the bots ate (${seen.eaten})`);
    assert.ok(brk.results[0].mass > START_MASS, 'somebody grew');
    // the TV's share of the bandwidth stays small (no full bodies every tick)
    const avg = seen.bytes / Math.max(1, seen.ticks);
    assert.ok(avg < 6000, `bytes per tick on average (${Math.round(avg)})`);
    for (const b of brains) b.stop();
    host.close();
    for (const p of phones) p.ws.close();
  });
});

// ------------------------------------------------------------------ the picture

/** what the tests use of client/games/snake/path.ts (its /shared/ imports have no types here) */
interface Line {
  n: number;
  p: Float32Array;
  starts: number[];
}
interface Paths {
  Line: new () => Line;
  follow(trail: number[], x: number, y: number): void;
  thin(path: number[]): number[];
  trace(l: Line, x: number, y: number, trail: number[], len: number, near?: number): void;
  Trail: new () => { p: number[]; tick(row: SnakeRow, body?: number[]): boolean };
}

async function paths(): Promise<Paths> {
  const root = path.join(import.meta.dirname, '..');
  const built = await esbuild.build({
    stdin: {
      contents: `export * from './client/games/snake/path.ts'`,
      resolveDir: root,
      loader: 'ts',
    },
    bundle: true,
    write: false,
    format: 'esm',
    plugins: [
      {
        name: 'shared',
        setup: (b) =>
          b.onResolve({ filter: /^\/shared\// }, (a) => ({
            path: path.join(root, a.path.replace(/\.js$/, '.ts')),
          })),
      },
    ],
  });
  return import(
    `data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString('base64')}`
  );
}

const clamp = (k: number) => Math.max(0, Math.min(1, k));
/** How far (x, y) is from the path. */
function offPath(p: number[], x: number, y: number): number {
  let best = Infinity;
  for (let i = 2; i < p.length; i += 2) {
    const [ax, ay] = [p[i - 2], p[i - 1]];
    const [dx, dy] = [p[i] - ax, p[i + 1] - ay];
    const near = ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1);
    // (nothing between the two sides of a jump through the wall)
    const k = Math.hypot(dx, dy) > JUMP ? Math.round(near) : near;
    best = Math.min(best, Math.hypot(x - ax - dx * clamp(k), y - ay - dy * clamp(k)));
  }
  return best;
}

test('client: a trail keeps its shape with far fewer points', async () => {
  const { follow, thin } = await paths();
  // straight, a tight bend, a wide one – a point per tick
  const all: number[] = [];
  const trail: number[] = [];
  let [x, y, a] = [0, 0, 0];
  for (let i = 0; i < 300; i++) {
    a += i % 100 < 50 ? 0 : i % 100 < 70 ? 0.2 : 0.02;
    x += Math.cos(a) * 6;
    y += Math.sin(a) * 6;
    all.unshift(x, y);
    follow(trail, x, y);
  }
  for (const short of [trail, thin(all)]) {
    assert.ok(short.length < all.length * 0.6, `${short.length} of ${all.length}`);
    assert.deepEqual(short.slice(0, 2), [x, y], 'the head is in it');
    for (let i = 0; i < all.length; i += 2)
      assert.ok(offPath(short, all[i], all[i + 1]) < 0.5, `point ${i / 2}`);
  }
});

test('client: the middle line of a body', async () => {
  const { Line, trace } = await paths();
  const l = new Line();
  const at = (i: number) => [...l.p.slice(i * 5, i * 5 + 2)].map(Math.round);

  // cut to the length, on the way between two points
  trace(l, 10, 0, [0, 0, -30, 0, -60, 0], 50);
  assert.deepEqual([l.n, at(0), at(3)], [4, [10, 0], [-40, 0]]);
  assert.deepEqual(l.starts, [0]);

  // through the wall: two runs, the jump is no part of the length
  trace(l, 90, 0, [96, 0, -96, 0, -66, 0], 26);
  assert.deepEqual(
    [l.starts, at(2), at(3)],
    [
      [0, 2],
      [-96, 0],
      [-76, 0],
    ],
  );

  // drawn a bit behind the last tick: the body goes on from there, it doesn't fold
  trace(l, -4, 1, [0, 0, -6, 0, -30, 0], 20, 8);
  assert.deepEqual([l.n, at(0), at(1)], [3, [-4, 1], [-6, 0]]);
});

test('client: the trails of a screen are the bodies of the server', async () => {
  const { Trail } = await paths();
  for (const wrap of [false, true]) {
    const w = new World({
      pids: ['a', 'b', 'c', 'd', 'e', 'f'],
      food: 'lots',
      seed: 5,
      shape: 'rect',
      walls: wrap ? 'wrap' : 'death',
    });
    // one screen from the start, one that comes later and gets the bodies with the first full tick
    const early = w.snakes.map(() => new Trail());
    const late = w.snakes.map(() => new Trail());
    let compared = 0;
    for (let n = 0; n < 1200; n++) {
      const now = n * TICK_MS;
      w.snakes.forEach((s, i) => {
        if (n % (7 + i) === 0) s.want = s.angle + Math.sin(n * (i + 1)) * 1.5;
      });
      w.step(DT, now);
      const t = w.tick(now, n % FULL_EVERY === 0);
      t.p.forEach((row, i) => {
        early[i].tick(row, t.full?.bodies[i]);
        if (n >= 100) late[i].tick(row, t.full?.bodies[i]);
        const body = w.snakes[i].pts;
        if (n % 10 || !(row[4] & F_ALIVE)) return;
        // (the server's copy has every other point, so a step can be missing at the wall)
        for (const [trail, from, off] of [
          [early[i], 0, 1],
          [late[i], 2 * FULL_EVERY, 7],
        ] as const) {
          if (n < from) continue;
          compared++;
          for (let k = 0; k < body.length; k += 2) {
            const d = offPath(trail.p, body[k], body[k + 1]);
            assert.ok(d < off, `tick ${n}, snake ${i}, point ${k / 2}: ${d}`);
          }
        }
      });
    }
    assert.ok(compared > 500, `${compared} bodies`);
  }
});
