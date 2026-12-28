// Schnappschuss Spektakel: the hedge maze, walking, line of sight, the points of a photo, the bots
// and a game over the network.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { wrapDeg } from '../shared/controller.ts';
import { dist } from '../shared/kit/geom.ts';
import {
  aimPoints,
  buildMaze,
  cellAt,
  collide,
  freeSpots,
  lineOfSight,
  mazeSize,
  nearPoints,
  openYaw,
  photo,
  qualityStep,
  sight,
  step,
  sumGain,
  sumPts,
  tileAt,
  turnRate,
  AIM_TURN,
  BOOST_MS,
  DAZZLE_MS,
  MAZE_SIZES,
  PLAYER_R,
  POINTS,
  RANGE,
  SAFE_MS,
  SIZES,
  SPEED,
  SPEED_BOOST,
  TURN,
  TurnRound,
  type Maze,
  type Mover,
} from '../shared/games/snapshot.ts';
import snapshotGame from '../server/games/snapshot/index.ts';
import { MazeWalker } from '../server/games/snapshot/bot.ts';
import { createBotBrain, type BotMsg } from '../server/botbrain.ts';
import { startServer, setupTable, sleep, type Msg, type TestServer } from './helpers.ts';

const mover = (x: number, y: number, yaw: number): Mover => ({ x, y, yaw, moving: false });

/** The maze without anything in it: an open field, for walking and photos. */
const field = (m = buildMaze(5, 'medium')): Maze => ({
  ...m,
  hedges: [],
  props: [],
  blocks: [],
  fountain: { x: -50, y: -50, r: 1 },
});

// ------------------------------------------------------------------ the maze

test('snapshot maze: the same seed builds the same maze, the size follows the players', () => {
  const strip = (m: Maze) => JSON.stringify([m.hedges, m.props, m.spawns]);
  assert.equal(strip(buildMaze(42, 'small')), strip(buildMaze(42, 'small')));
  assert.notEqual(strip(buildMaze(42, 'small')), strip(buildMaze(43, 'small')));
  assert.deepEqual(
    [2, 3, 4, 5, 6, 8].map((n) => mazeSize('auto', n)),
    ['small', 'small', 'medium', 'medium', 'large', 'large'],
  );
  assert.equal(mazeSize('large', 2), 'large', 'the host decides otherwise');
  assert.equal(mazeSize('huge', 2), 'small', 'nonsense is like auto');
  const area = MAZE_SIZES.map((s) => buildMaze(1, s)).map((m) => m.w * m.h);
  assert.ok(area[0] < area[1] && area[1] < area[2]);
  assert.ok(area[2] < 50 * 34, 'even the large one is small');
});

test('snapshot maze: every place can be reached on foot, few dead ends, each with something in it', () => {
  for (const size of MAZE_SIZES)
    for (let seed = 1; seed <= 40; seed++) {
      const m = buildMaze(seed, size);
      const at = `${size} ${seed}`;
      const { w } = m.grid;
      const cells = Array.from(m.grid.cells);
      const seen = new Set([cells.indexOf(0)]);
      for (const i of seen)
        for (const d of [1, -1, w, -w]) if (!cells[i + d] && !seen.has(i + d)) seen.add(i + d);
      const spots = freeSpots(m);
      assert.equal(seen.size, spots.length, `${at}: all connected`);
      assert.ok(m.props.length <= SIZES[size].ends, `${at}: ${m.props.length} dead ends`);
      // where the plan says one can stand one is not pushed away
      for (const s of spots) {
        const p = { ...s };
        collide(m, p);
        assert.ok(dist(p, s) < 1e-6, `${at}: free at ${s.x}, ${s.y}`);
      }
      // eight places to start, none next to another
      assert.equal(m.spawns.length, 8);
      for (const [i, s] of m.spawns.entries()) {
        assert.ok(spots.some((p) => dist(p, s) < 1e-6));
        assert.ok(
          m.spawns.every((o, j) => i === j || dist(o, s) >= 4 - 1e-6),
          `${at}: spread out`,
        );
        // … and one doesn't start with the nose in a hedge
        const rad = (openYaw(m, s.x, s.y) * Math.PI) / 180;
        const ahead = { x: s.x + Math.cos(rad) * 3, y: s.y + Math.sin(rad) * 3 };
        assert.ok(lineOfSight(m, s, ahead), `${at}: free view at the start`);
      }
    }
});

test('snapshot maze: hedges stop walking and looking, fountain and props only walking', () => {
  const m = buildMaze(5, 'medium');
  // from the first cell straight into the outer hedge
  const c = tileAt(1, 1);
  const p = mover(c.x, c.y, 180);
  for (let i = 0; i < 40; i++) step(m, p, { x: 0, y: -1 }, 0.05);
  assert.ok(Math.abs(p.x - (1 + PLAYER_R)) < 0.01, `stands at ${p.x}`);
  assert.equal(p.moving, false);
  assert.ok(!lineOfSight(m, c, { x: c.x - 4, y: c.y }), 'nobody looks through a hedge');
  // over the fountain
  const f = m.fountain;
  const west = mover(f.x - 2.5, f.y, 0);
  assert.ok(lineOfSight(m, west, { x: f.x + 2.5, y: f.y }));
  for (let i = 0; i < 40; i++) step(m, west, { x: 0, y: -1 }, 0.05);
  assert.ok(dist(west, f) >= f.r + PLAYER_R - 0.01, 'walks around it, not through it');
  // into a prop
  const [prop] = m.props;
  const q = { x: prop.x + 0.01, y: prop.y };
  collide(m, q);
  const b0 = m.blocks[0];
  assert.ok(q.x <= b0.x0 || q.x >= b0.x1 || q.y <= b0.y0 || q.y >= b0.y1);
});

// ------------------------------------------------------------------ walking

test('snapshot: the stick walks forward and turns, never backwards; the heading of the phone wins', () => {
  const m = field();
  const walk = (p: Mover, stick: { x: number; y: number; h?: number }, o = {}, n = 20) => {
    for (let i = 0; i < n; i++) step(m, p, stick, 0.05, o);
    return p;
  };
  const a = walk(mover(5, 5, 0), { x: 0, y: -1 });
  assert.ok(Math.abs(a.x - (5 + SPEED)) < 0.01, `a second: ${a.x}`);
  assert.ok(Math.abs(a.y - 5) < 0.01 && a.moving);
  const back = walk(mover(5, 5, 0), { x: 0, y: 1 });
  assert.deepEqual([back.x, back.y, back.moving], [5, 5, false], 'no walking backwards');
  // sideways only turns (right = clockwise from above), slowly when pushed lightly
  const b = walk(mover(5, 5, 0), { x: 1, y: 0 }, {}, 10);
  assert.deepEqual([b.x, b.y], [5, 5]);
  assert.ok(Math.abs(b.yaw - TURN * 0.5) < 1, `turned to ${b.yaw}`);
  const slow = walk(mover(5, 5, 0), { x: 0.4, y: 0 }, {}, 10);
  assert.ok(slow.yaw > 0 && slow.yaw < b.yaw / 4, `a light push turns slowly: ${slow.yaw}`);
  assert.equal(turnRate(0.1), 0, 'dead zone');
  // a phone sends its heading: it wins over the stick, and the walk follows it
  const h = walk(mover(5, 5, 0), { x: 1, y: -1, h: 90 }, {}, 10);
  assert.equal(h.yaw, 90);
  assert.ok(h.y > 6 && Math.abs(h.x - 5) < 0.01);
  // after a photo: faster
  const fast = walk(mover(5, 5, 0), { x: 0, y: -1 }, { speed: SPEED_BOOST });
  assert.ok(Math.abs(fast.x - (5 + SPEED * SPEED_BOOST)) < 0.01);
  // through the camera: standing still, turning slower
  const aim = walk(mover(5, 5, 0), { x: 1, y: -1 }, { aiming: true }, 10);
  assert.deepEqual([aim.x, aim.y, aim.moving], [5, 5, false]);
  assert.ok(Math.abs(aim.yaw - (b.yaw * AIM_TURN * turnRate(1)) / TURN) < 1);
});

test('snapshot: pulling the stick back turns round once per pull', () => {
  const t = new TurnRound();
  const pull = (stick: { x: number; y: number }, n: number) => {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += t.update(stick, 0.016);
    return sum;
  };
  assert.ok(Math.abs(pull({ x: 0, y: 1 }, 60) - 180) < 1e-6);
  assert.equal(pull({ x: 0, y: 1 }, 60), 0, 'still held: not again');
  pull({ x: 0, y: 0 }, 1);
  assert.ok(Math.abs(pull({ x: -0.3, y: 0.9 }, 60) + 180) < 1e-6, 'the other way round');
  pull({ x: 0, y: 0 }, 1);
  assert.equal(pull({ x: 1, y: 0.5 }, 60), 0, 'a turn to the side is no turn round');
});

// ------------------------------------------------------------------ photos

test('snapshot: a photo counts how close, how central, and from the front', () => {
  const m = field();
  const me = mover(5, 10, 0);
  const at = (d: number, off = 0, yaw = 180) => {
    const rad = (off * Math.PI) / 180;
    return { ...mover(5 + Math.cos(rad) * d, 10 + Math.sin(rad) * d, yaw), pid: 'B' };
  };
  const pts = (t: ReturnType<typeof at>) => sumPts(photo(m, me, [t], {}).caught);
  assert.equal(pts(at(2)), 100, 'close, in the middle, face to face');
  assert.equal(pts(at(2)) - pts(at(2, 0, 0)), POINTS.front, 'from behind');
  assert.ok(pts(at(4)) > pts(at(8)) && pts(at(8)) > pts(at(16)));
  assert.ok(pts(at(8)) > pts(at(8, 10)) && pts(at(8, 10)) > pts(at(8, 20)));
  assert.equal(pts(at(8, 12)), pts(at(8, -12)), 'left and right are the same');
  assert.ok(pts(at(20, 27, 0)) >= 1, 'on it is on it');
  assert.equal(nearPoints(1), POINTS.near);
  assert.equal(nearPoints(RANGE), 0);
  assert.equal(aimPoints(0), POINTS.aim);
  assert.equal(aimPoints(-1), 0);
  assert.equal(POINTS.near + POINTS.aim + POINTS.front, 100);
  // outside of the frame, behind, too far
  assert.equal(sight(m, me, at(8, 30)), null);
  assert.equal(sight(m, me, at(8, 180)), null);
  assert.equal(sight(m, me, at(RANGE + 1)), null);
  // a hedge in between
  const hedge = { x0: 8, y0: 5, x1: 9, y1: 15 };
  assert.equal(sight({ ...m, hedges: [hedge] }, me, at(8)), null);
});

test('snapshot: only the best photo of each player counts, nobody is caught while safe', () => {
  const m = field();
  const me = mover(5, 10, 0);
  const B = { ...mover(9, 10, 180), pid: 'B' };
  const C = { ...mover(10, 11, 0), pid: 'C' };
  const both = photo(m, me, [B, C], {});
  assert.deepEqual(both.caught.map((c) => c.pid).sort(), ['B', 'C']);
  assert.equal(sumGain(both.caught), sumPts(both.caught), 'the first photos count in full');
  const b = both.caught.find((c) => c.pid === 'B')!.pts;
  const better = photo(m, me, [B], { B: b - 7 });
  assert.equal(sumGain(better.caught), 7, 'a better one adds the difference');
  const worse = photo(m, me, [B], { B: b + 1 });
  assert.equal(worse.caught.length, 1, 'still on the photo');
  assert.equal(sumGain(worse.caught), 0);
  const safe = photo(m, me, [{ ...B, safe: true }, C], {});
  assert.deepEqual(safe.safe, ['B']);
  assert.deepEqual(
    safe.caught.map((c) => c.pid),
    ['C'],
  );
});

test('snapshot: the quality bar – empty without anybody, red → green with the points', () => {
  assert.deepEqual([0, 20, 45, 60, 90].map(qualityStep), [0, 1, 2, 3, 4]);
  for (let p = 0; p < 100; p++) assert.ok(qualityStep(p) <= qualityStep(p + 1));
});

// ------------------------------------------------------------------ the bots

test('snapshot bots: they find their way through every maze', () => {
  for (const size of MAZE_SIZES)
    for (let seed = 1; seed <= 12; seed++) {
      const m = buildMaze(seed, size);
      const spots = freeSpots(m);
      const me = mover(m.spawns[0].x, m.spawns[0].y, 0);
      const w = new MazeWalker(m);
      let goals = 0;
      const next = () => spots[(++goals * 37) % spots.length];
      const cells = new Set<string>();
      for (let t = 0; t < 90_000; t += 50) {
        step(m, me, { x: 0, y: -1, h: w.heading(me, t, next) }, 0.05);
        cells.add(cellAt(m, me.x, me.y).join());
      }
      assert.ok(goals >= 5, `${size} ${seed}: ${goals} goals in 90 s`);
      assert.ok(cells.size >= (SIZES[size].w * SIZES[size].h) / 3, `${size} ${seed}: gets around`);
    }
});

test('snapshot bots: they walk, and snap somebody ahead of them (not behind, not safe)', async () => {
  const sent: BotMsg[] = [];
  const brain = createBotBrain({ send: (m) => sent.push(m), speed: 0.1 });
  const m = buildMaze(5, 'medium');
  const ref = { seed: 5, size: 'medium' };
  // on the square, X always relative to where the bot is headed
  const f = m.fountain;
  const [x, y] = [f.x - 2, f.y - 2];
  const view = (done: boolean) =>
    brain.onMessage({
      t: 'view',
      view: {
        screen: 'game',
        game: 'snapshot',
        data: {
          screen: 'play',
          key: done ? 'done' : 'play',
          me: 'B0',
          maze: ref,
          order: ['B0', 'X'],
          endsAt: Date.now() + 60_000,
          score: 0,
          readyAt: 0,
          cooldown: 5,
          album: {},
          others: ['X'],
          done,
        },
      },
    } as Msg);
  const tick = (other: number[]) =>
    brain.onMessage({
      t: 'gameEvent',
      game: 'snapshot',
      data: { e: 'tick', s: [[x, y, 0, 0, 1, 0, 0, 0, 0], other] },
    } as Msg);
  // somebody safe right in front of everything, then nobody in sight at all
  const near = [f.x + 2, f.y + 2, 0, 0, 1, 0, 0];
  view(false);
  for (let i = 0; i < 10; i++) {
    tick([...near, 1, 0]);
    await sleep(30);
  }
  const pads = sent.filter((p) => p.a === 'pad');
  assert.ok(pads.length > 3 && pads.every((p) => p.b === 0), 'nobody to photograph: no camera');
  assert.ok(
    pads.some((p) => p.y === -1),
    'walks',
  );
  assert.ok(!sent.some((p) => p.a === 'shoot'));
  // where it is headed: X stands there
  const h = ((pads.at(-1)!.h as number) * Math.PI) / 180;
  const spot = [0.6, 1.2, 1.8, 2.4].map((d) => [x + Math.cos(h) * d, y + Math.sin(h) * d]);
  const [tx, ty] = spot.filter(([a, b]) => lineOfSight(m, { x, y }, { x: a, y: b })).at(-1)!;
  for (let i = 0; i < 60 && !sent.some((p) => p.a === 'shoot'); i++) {
    tick([tx, ty, 0, 0, 1, 0, 0, 0, 0]);
    await sleep(30);
  }
  assert.ok(
    sent.some((p) => p.a === 'shoot'),
    'takes the photo',
  );
  const aimed = sent.filter((p) => p.a === 'pad' && p.b === 1);
  assert.ok(aimed.length && aimed.every((p) => p.y === 0), 'stands still with the camera up');
  const to = (Math.atan2(ty - y, tx - x) * 180) / Math.PI;
  assert.ok(Math.abs(wrapDeg((aimed.at(-1)!.h as number) - to)) < 9, 'turned to X (roughly)');
  view(true);
  await sleep(60);
  const n = sent.length;
  await sleep(80);
  assert.equal(sent.length, n, 'stops after the round');
  brain.stop();
});

// ------------------------------------------------------------------ the game rules (fake context, no network)

/* eslint-disable @typescript-eslint/no-explicit-any */
function fakeGame(pids: string[], settings: Record<string, unknown> = {}) {
  const log = {
    host: [] as any[],
    players: new Map<string, any>(),
    hostEvents: [] as any[],
    playerEvents: [] as [string, any][],
    unlocked: [] as [string, string][],
    finished: null as any,
  };
  const ctx: any = {
    gameId: 'snapshot',
    t: (k: string) => k,
    config: {},
    disposed: false,
    participants: () => pids,
    isOnline: () => true,
    onlineParticipants: () => pids,
    everyOnline: (done: (pid: string) => boolean) => pids.every(done),
    // fair timing: no network in these tests
    latency: () => 0,
    actedAt: () => Date.now(),
    elapsed: (_pid: string, since: number) => Date.now() - since,
    viewAge: () => 0,
    grace: () => 250,
    profile: () => null,
    host: (d: any) => log.host.push(d),
    player: (pid: string, d: any) => log.players.set(pid, d),
    allPlayers: (fn: (pid: string) => any) => pids.forEach((p) => log.players.set(p, fn(p))),
    hostEvent: (d: any) => log.hostEvents.push(d),
    playerEvent: (pid: string, d: any) => log.playerEvents.push([pid, d]),
    broadcastEvent() {},
    audienceMembers: () => [],
    isAudience: () => false,
    audience() {},
    teams: () => [],
    teamOf: () => null,
    // timers are recorded, never run: the tests drive the game by hand
    timer: () => () => {},
    unlock: (pid: string, id: string) => log.unlocked.push([pid, id]),
    stat() {},
    getStat: () => 0,
    data: () => ({}),
    content: () => ({}),
    save() {},
    saveDrawing: async () => '',
    moderate() {},
    canSpeak: () => false,
    speak: async () => null,
    finish: (r: any) => (log.finished = r),
    dispose() {},
  };
  const g: any = snapshotGame.create(ctx, {
    duration: 60,
    cooldown: 2,
    maze: 'auto',
    ...settings,
  } as any);
  g.start();
  g.skip(); // intro → play
  // an open field: the tests place everybody themselves
  g.maze = field(g.maze);
  const r = (pid: string) => g.runners.get(pid);
  const place = (pid: string, x: number, y: number, yaw = 0) =>
    Object.assign(r(pid), { x, y, yaw, aiming: false });
  const row = (pid: string) => g.rows()[g.order.indexOf(pid)];
  return { g, log, r, place, row };
}

test('snapshot rules: the maze fits the players, everybody starts somewhere else', () => {
  const pids = ['A', 'B', 'C', 'D', 'E', 'F'];
  assert.equal(fakeGame(pids.slice(0, 2)).g.ref.size, 'small');
  const { g, log } = fakeGame(pids);
  assert.equal(g.ref.size, 'large');
  assert.deepEqual(log.host.at(-1).maze, g.ref);
  assert.deepEqual(log.players.get('A').maze, g.ref);
  const at = new Set([...g.runners.values()].map((p: any) => `${p.x},${p.y}`));
  assert.equal(at.size, pids.length);
  assert.equal(fakeGame(pids, { maze: 'small' }).g.ref.size, 'small');
});

test('snapshot rules: holding the shutter looks through the camera, standing still – the TV sees it', () => {
  const { g, r, place, row, log } = fakeGame(['A', 'B']);
  place('A', 5, 10, 0);
  place('B', 5 + 14, 10, 180);
  r('A').pad = { x: 0, y: -1, p: 0, b: 1 };
  g.tick(0.05);
  assert.equal(row('A')[5], 1, 'aiming');
  assert.equal(r('A').x, 5, 'nobody walks while aiming');
  r('A').pad = { x: 0, y: 0, p: 0, b: 0 };
  g.tick(0.05);
  assert.equal(row('A')[5], 0);
  // dazzled: no camera view
  r('A').pad = { x: 0, y: 0, p: 0, b: 1 };
  r('A').dazzledUntil = Date.now() + 1000;
  g.tick(0.05);
  assert.equal(row('A')[5], 0, 'dazzled players do not aim');
  r('A').dazzledUntil = 0;
  // far away and dead center makes the telephoto badge
  g.shoot('A');
  const shot = log.hostEvents.find((e) => e.e === 'photo');
  assert.equal(shot.caught[0].aim, POINTS.aim);
  assert.ok(log.unlocked.some(([pid, id]) => pid === 'A' && id === 'sniper'));
});

test('snapshot rules: whoever is caught is dazzled, then safe; the photographer runs faster', () => {
  const { g, r, place, row, log } = fakeGame(['A', 'B', 'C']);
  place('A', 5, 10, 0);
  place('B', 9, 10, 180);
  place('C', 9, 25, 0);
  const now = Date.now();
  g.shoot('A');
  const first = g.photos[0];
  assert.ok(first.gain > 0);
  assert.equal(g.scores.get('A'), first.gain);
  const ev = log.hostEvents.find((e) => e.e === 'photo');
  assert.equal(ev.gain, first.gain, 'the TV shows the points right away');
  assert.equal(log.host.at(-1).scores.A, first.gain);
  assert.deepEqual(ev.scene.map((s: any) => s[0]).sort(), ['B', 'C']);
  assert.ok(log.playerEvents.some(([p, e]) => p === 'B' && e.e === 'snapped' && e.front));
  // B: no walking, no photo for a while
  assert.ok(Math.abs(r('B').dazzledUntil - now - DAZZLE_MS) < 200);
  assert.ok(Math.abs(r('B').safeUntil - now - DAZZLE_MS - SAFE_MS) < 200);
  g.shoot('B');
  assert.equal(g.photos.length, 1, 'no photo while dazzled');
  r('B').pad = { x: 0, y: -1, p: 0, b: 0 };
  g.tick(0.05);
  assert.equal(r('B').x, 9, 'no walking while dazzled');
  assert.deepEqual(row('B').slice(4), [0, 0, 1, 1, 0]);
  // A: faster than C
  assert.ok(Math.abs(r('A').fastUntil - now - BOOST_MS) < 200);
  assert.equal(row('A')[8], 1);
  for (const pid of ['A', 'C']) r(pid).pad = { x: 0, y: -1, p: 0, b: 0, h: 90 };
  const y0 = [r('A').y, r('C').y];
  g.tick(0.05);
  const ratio = (r('A').y - y0[0]) / (r('C').y - y0[1]);
  assert.ok(Math.abs(ratio - SPEED_BOOST) < 0.01, `faster by ${ratio}`);
  // dazzled is over, still safe: B is in the frame, but not on the photo – and can take one
  r('B').dazzledUntil = Date.now() - 1;
  r('B').pad = { x: 0, y: 0, p: 0, b: 0 };
  place('A', 5, 10, 0);
  r('A').readyAt = 0;
  r('A').fastUntil = 0;
  g.shoot('A');
  assert.equal(g.photos[1].caught.length, 0);
  assert.deepEqual(log.playerEvents.filter(([p, e]) => p === 'A' && e.e === 'shot').at(-1)![1], {
    e: 'shot',
    caught: [],
    safe: ['B'],
  });
  assert.equal(r('A').fastUntil, 0, 'a miss does not make fast');
  g.shoot('B');
  assert.equal(g.photos[2].caught[0].pid, 'A');
});

test('snapshot rules: the best photo of each player counts, at the end a slideshow with stop', () => {
  const { g, r, place, log } = fakeGame(['A', 'B', 'C']);
  const again = (pid: string) => {
    r(pid).readyAt = 0;
    for (const o of ['A', 'B', 'C']) r(o).safeUntil = r(o).dazzledUntil = 0;
    g.shoot(pid);
    return g.photos.at(-1);
  };
  place('A', 5, 10, 0);
  place('B', 13, 10, 180);
  place('C', 9, 25, 0);
  const far = again('A');
  place('B', 8, 10, 180);
  const close = again('A');
  assert.equal(close.gain, close.pts - far.pts);
  assert.equal(g.scores.get('A'), close.pts);
  place('B', 13, 10, 180);
  assert.equal(again('A').gain, 0, 'a worse one changes nothing');
  assert.equal(g.scores.get('A'), close.pts);
  assert.deepEqual(log.host.at(-1).albums.A, { B: close.pts });
  assert.ok(!log.unlocked.some(([, id]) => id === 'paparazzi'));
  // C misses, B catches A from behind
  again('C');
  place('B', 1, 10, 0);
  const b = again('B');
  assert.equal(b.pts, g.scores.get('B'));
  // A catches the last one: everybody in the album
  place('A', 5, 25, 0);
  again('A');
  assert.ok(log.unlocked.some(([pid, id]) => pid === 'A' && id === 'paparazzi'));

  // the end: the best photo of each player, the winner's last; C has none
  g.timeUp();
  assert.ok(
    log.unlocked.every(([, id]) => id !== 'invisible'),
    'everybody was on a photo',
  );
  assert.deepEqual(
    g.show.map((p: any) => p.pid),
    ['B', 'A'],
  );
  assert.equal(g.show[1].id, g.photos.filter((p: any) => p.pid === 'A').sort((p: any, q: any) => q.pts - p.pts)[0].id); // prettier-ignore
  g.skip();
  let tv = log.host.at(-1);
  assert.equal(tv.screen, 'show');
  assert.equal(tv.stage, 'rate');
  assert.ok(!tv.totals.B, 'not before the photo is rated');
  g.onPlayer('B', { a: 'stop' });
  tv = log.host.at(-1);
  assert.equal(tv.paused, 'B');
  assert.equal(g.pending, null, 'the show waits');
  assert.equal(log.players.get('C').paused, 'B');
  g.onPlayer('C', { a: 'stop' });
  tv = log.host.at(-1);
  assert.equal(tv.paused, null);
  assert.equal(tv.stage, 'hold');
  assert.equal(tv.totals.B, b.pts);
  assert.equal(log.players.get('A').pts, b.pts);
  g.skip(); // A's photo
  g.skip(); // … rated
  g.skip();
  tv = log.host.at(-1);
  assert.equal(tv.final, true);
  g.skip();
  const score = (pid: string) => log.finished.find((x: any) => x.id === pid).score;
  assert.equal(score('A'), g.scores.get('A'));
  assert.equal(score('B'), b.pts);
  assert.equal(score('C'), 0);
});

// ------------------------------------------------------------------ over the network

describe('snapshot over the network', () => {
  let srv: TestServer;
  before(async () => {
    srv = await startServer();
  });
  after(async () => {
    await srv?.stop();
  });

  test(
    'snapshot: ticks, pads move players, the shutter flashes with a cooldown',
    { timeout: 30_000 },
    async () => {
      const { host, phones } = await setupTable(srv, ['Fee', 'Gus']);
      host.send({
        t: 'start',
        gameId: 'snapshot',
        settings: { duration: 45, cooldown: 2, maze: 'medium' },
      });
      const intro = await host.game('intro');
      assert.equal(intro.cooldown, 2);
      await phones[0].ws.game('intro');
      host.send({ t: 'next' });
      const tvField = await host.game('field');
      assert.equal(tvField.order.length, 2);
      assert.equal(tvField.maze.size, 'medium');
      assert.equal(tvField.done, false);
      const me = phones[0];
      const i = tvField.order.indexOf(me.pid);
      const play = await me.ws.game('play');
      assert.equal(play.me, me.pid);
      assert.deepEqual(play.maze, tvField.maze);
      const first = await me.ws.event((e) => e.e === 'tick', 3000, 'ticks on the phone');
      const start = first.s[i];
      assert.equal(start.length, 9);
      assert.deepEqual(play.others, [phones[1].pid]);
      assert.equal(play.readyAt, 0);

      // garbage does not break anything; then walk where the view is free (as the round starts)
      me.ws.send({ t: 'game', a: 'pad', x: 'left', p: 1e9 });
      me.ws.send({ t: 'game', a: 'nonsense' });
      const yaw = start[2];
      me.ws.send({ t: 'game', a: 'pad', x: 0, y: -1, p: 0, b: 0, h: yaw });
      const moved = await me.ws.event(
        (e) => e.e === 'tick' && Math.hypot(e.s[i][0] - start[0], e.s[i][1] - start[1]) > 1,
        4000,
        'moved',
      );
      assert.equal(moved.s[i][3], 1, 'walking');
      assert.equal(wrapDeg(moved.s[i][2] - yaw), 0, 'facing the heading the phone sent');
      const tv = await host.event((e) => e.e === 'tick', 2000, 'ticks on the TV');
      assert.equal(tv.s.length, tvField.order.length, "the TV shows everybody's view");

      // the shutter: a photo event on the TV, the result on the phone, the flash charges
      me.ws.send({ t: 'game', a: 'shoot' });
      const ph = await host.event((e) => e.e === 'photo', 3000, 'photo');
      assert.equal(ph.pid, me.pid);
      assert.ok(Array.isArray(ph.caught));
      assert.equal(typeof ph.pts, 'number');
      assert.equal(typeof ph.gain, 'number');
      assert.ok(Array.isArray(ph.scene));
      await me.ws.event((e) => e.e === 'shot', 3000, 'shot result');
      const charging = await me.ws.game('play', (d) => d.readyAt > Date.now());
      assert.ok(charging.readyAt - Date.now() <= 2000);
      // pressing again while charging does nothing
      me.ws.send({ t: 'game', a: 'shoot' });
      await sleep(500);
      assert.ok(
        !host.msgs.some((m) => m.t === 'gameEvent' && m.data.e === 'photo'),
        'no second photo while charging',
      );
      await sleep(1700);
      me.ws.send({ t: 'game', a: 'shoot' });
      const again = await host.event((e) => e.e === 'photo', 3000, 'second photo');
      assert.equal(again.id, ph.id + 1);

      // "Weiter" does not end the round
      host.send({ t: 'next' });
      await sleep(300);
      const still = await me.ws.event((e) => e.e === 'tick', 2000, 'still ticking');
      assert.ok(still);
      host.send({ t: 'abort' });
      host.close();
      for (const p of phones) p.ws.close();
    },
  );
});
