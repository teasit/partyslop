// Kanu-Cup: paddle physics, the lanes, the gate in the log boom, the stroke detection on the phone,
// the bot and a game over the network with two boats.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import {
  boatLen,
  buildCourse,
  centreX,
  drift,
  gateX,
  laneX,
  seats,
  stepBoat,
  pull,
  stroke,
  toGo,
  PoseCatcher,
  GATE_W,
  PULL_MAX,
  PULL_SPEED,
  LANE_W,
  STROKE_GAP_MS,
  TICK_MS,
  type BoatState,
  type Calibration,
  type Course,
  type Vec3,
} from '../shared/games/kanu.ts';
import { sampleOf, type ImuSample } from '../shared/bowling-swing.ts';
import { PaddleTracker } from '../shared/kanu-paddle.ts';
import { PullLimit } from '../server/games/kanu/pulls.ts';
import { aimOf } from '../server/games/kanu/index.ts';
import { botSide } from '../server/games/kanu/bot.ts';
import { trainingRow } from '../server/games/kanu/training.ts';
import { paddler } from './fixtures/kanu-paddler.ts';
import {
  adminReq,
  startServer,
  setupTable,
  sleep,
  trainingRows,
  type Msg,
  type TestServer,
} from './helpers.ts';

const DT = TICK_MS / 1000;

function boat(c: Course, lane: number, y: number, crew = 1, h = 0): BoatState {
  return {
    x: laneX(c, lane, y),
    y,
    h,
    v: 0,
    side: 0,
    w: 0,
    lane,
    crew,
    finished: null,
    buoyHits: 0,
    boomHits: 0,
    bumpCool: 0,
  };
}

/** Runs the boat for `ms`, calling `paddle(t)` every tick (it returns a side to stroke or 0). */
function run(c: Course, b: BoatState, ms: number, paddle: (t: number) => number = () => 0, t0 = 0) {
  const ev: { bump?: string; finished?: boolean }[] = [];
  for (let t = t0; t < t0 + ms; t += TICK_MS) {
    const s = paddle(t);
    if (s) stroke(b, s < 0 ? -1 : 1, 1, b.crew);
    ev.push(stepBoat(c, b, DT, t));
  }
  return ev;
}

/** A straight course (no bends) for the physics tests. */
function straight(length = 140, lanes = 2): Course {
  const c = buildCourse(1, length, lanes);
  c.waves = [];
  c.gate = 0;
  return c;
}

test('kanu: the course is the same for the same seed and starts and ends straight', () => {
  const a = buildCourse(77, 140, 3);
  const b = buildCourse(77, 140, 3);
  assert.deepEqual(a, b);
  assert.equal(centreX(a, 0), 0);
  // the last metres before the boom are straight
  assert.ok(Math.abs(centreX(a, 130) - centreX(a, 140)) < 1e-9);
  assert.ok(Math.abs(a.gate) + GATE_W / 2 < LANE_W / 2, 'the gate lies inside the lane');
  assert.ok(a.props.length > 50);
});

test('kanu: seats – one in the middle, pairs from four on, all inside the boat', () => {
  assert.deepEqual(seats(1), [[0, 0]]);
  for (const n of [2, 3, 4, 5, 8]) {
    const s = seats(n);
    assert.equal(s.length, n);
    for (const [f] of s) assert.ok(Math.abs(f) < boatLen(n) / 2);
  }
  assert.ok(seats(8).some(([, side]) => side < 0) && seats(8).some(([, side]) => side > 0));
});

test('kanu: alternating strokes go straight, one side turns the boat the other way', () => {
  const c = straight();
  const alt = boat(c, 0, 0);
  let n = 0;
  run(c, alt, 8000, (t) => (t % 500 === 0 ? (n++ % 2 ? 1 : -1) : 0));
  assert.ok(alt.y > 15, `went downstream (${alt.y})`);
  assert.ok(Math.abs(alt.h) < 0.25, `kept its heading (${alt.h})`);

  const left = boat(c, 0, 0);
  run(c, left, 3000, (t) => (t % 500 === 0 ? -1 : 0));
  assert.ok(left.h > 0.5, `paddling left turns right (${left.h})`);
  const right = boat(c, 0, 0);
  run(c, right, 3000, (t) => (t % 500 === 0 ? 1 : 0));
  assert.ok(right.h < -0.5, `paddling right turns left (${right.h})`);
});

test('kanu: a crew in rhythm is as fast as a solo paddler at the same rate – not faster by numbers', () => {
  const c = straight();
  const solo = boat(c, 0, 0, 1);
  const crew = boat(c, 1, 0, 4);
  let k = 0;
  run(c, solo, 6000, (t) => (t % 500 === 0 ? (k++ % 2 ? 1 : -1) : 0));
  // four paddlers, two left and two right, each every 500 ms
  for (let t = 0; t < 6000; t += TICK_MS) {
    if (t % 500 === 0) for (const s of [-1, 1, -1, 1] as const) stroke(crew, s, 1, 4);
    stepBoat(c, crew, DT, t);
  }
  assert.ok(crew.y > solo.y * 0.8 && crew.y < solo.y * 2.6, `${crew.y} vs ${solo.y}`);
  assert.ok(Math.abs(crew.h) < 0.05, 'both sides at once: straight');
});

test('kanu: the lane buoys keep a boat in its lane and count as a bump', () => {
  const c = straight();
  const b = boat(c, 0, 20, 1, 0.9);
  b.v = 4;
  const ev = run(c, b, 3000);
  assert.ok(Math.abs(b.x - laneX(c, 0, b.y)) <= LANE_W / 2, 'still in the lane');
  assert.ok(ev.some((e) => e.bump === 'buoy'));
  assert.ok(b.buoyHits >= 1);
});

test('kanu: the log boom stops a boat outside the gate, the gate lets it through', () => {
  const c = straight(100, 2);
  c.gate = 1.5;
  // straight down the middle of the lane: 1.5 m beside the gate's middle – the boom
  const miss = boat(c, 0, 95);
  miss.v = 4;
  const ev = run(c, miss, 4000, () => 0, 1000);
  assert.equal(miss.finished, null);
  assert.ok(ev.some((e) => e.bump === 'boom'));
  assert.equal(miss.boomHits, 1);
  assert.ok(miss.y + boatLen(1) / 2 <= c.length + 0.01, 'the bow stayed in front of the boom');
  assert.ok(toGo(c, miss) >= 0);
  // in the gate
  const hit = boat(c, 0, 95);
  hit.x = gateX(c, 0);
  hit.v = 4;
  const ev2 = run(c, hit, 4000, () => 0, 1000);
  assert.ok(ev2.some((e) => e.finished));
  assert.ok(hit.finished !== null && hit.finished >= 1000);
  assert.equal(toGo(c, hit), 0);
});

test('kanu: the aim points at the gate on the last metres, the bot paddles towards it', () => {
  const c = straight(100, 1);
  c.gate = 2;
  const b = boat(c, 0, 80);
  assert.ok(aimOf(c, b) > 0.05, 'the gate is on the right');
  assert.equal(botSide(0.3, 1), -1, 'target right: paddle left');
  assert.equal(botSide(-0.3, -1), 1, 'target left: paddle right');
  assert.equal(
    botSide(0, -1, () => 0.5),
    1,
    'on course: alternate',
  );
  // a bot boat with the aim gets through the gate
  let last = 1;
  let t0 = 0;
  const bot = boat(c, 0, 0);
  run(c, bot, 90_000, (t) => {
    if (bot.finished !== null || t - t0 < 450) return 0;
    t0 = t;
    last = botSide(aimOf(c, bot), last, () => 0.5);
    return last;
  });
  assert.ok(
    bot.finished !== null,
    `the bot made it (y ${bot.y.toFixed(1)}, ${bot.boomHits} bonks)`,
  );
});

// ------------------------------------------------------------------ the phone

/** What the paddle makes of samples: metres and strokes per side, in order. */
function paddled(cal: Calibration, samples: ImuSample[], from = 0, to = Infinity) {
  const p = new PaddleTracker(cal);
  const pulls: [number, -1 | 1, number][] = [];
  const out = { left: 0, right: 0, starts: '', pulls };
  for (const s of samples) {
    const step = p.push(s);
    if (s.t < from || s.t > to || !step.side) continue;
    if (step.start) out.starts += step.start < 0 ? 'L' : 'R';
    out[step.side < 0 ? 'left' : 'right'] += step.d;
    pulls.push([s.t - from, step.side, step.d]);
  }
  return out;
}

test('kanu: the way of the paddle counts, on the side the phone is tilted to', () => {
  const left = paddler({ way: 0.5, T: 1, n: 10, side: () => -1 });
  const l = paddled(left.cal, left.samples);
  assert.equal(l.right, 0);
  const all = 10 * 0.5;
  assert.ok(l.left > all * 0.8 && l.left < all * 1.2, `about ${all} m: ${l.left.toFixed(2)}`);
  const alt = paddler({ way: 0.4, T: 0.8, n: 12, side: (i) => (i % 2 ? 1 : -1) });
  const a = paddled(alt.cal, alt.samples);
  // when the hands stop at the end the filter may see one tiny stroke more
  assert.match(a.starts, /^(LR){6}[LR]?$/);
  assert.ok(Math.abs(a.left - a.right) < 0.4, `both sides the same: ${a.left} ${a.right}`);
});

test('kanu: short quick strokes go as far as long slow ones, long quick ones the furthest', () => {
  const far = (way: number, T: number) => {
    const p = paddler({ way, T, n: Math.round(12 / T), side: () => 1 });
    return paddled(p.cal, p.samples).right;
  };
  const short = far(0.3, 0.8);
  const slow = far(0.6, 1.6);
  const best = far(0.6, 0.8);
  assert.ok(Math.abs(short - slow) < 0.35 * slow, `${short.toFixed(2)} and ${slow.toFixed(2)} m`);
  assert.ok(best > 1.6 * Math.max(short, slow), `${best.toFixed(2)} m`);
});

test('kanu: without a tilt nothing counts, and shaking the phone hardly', () => {
  const mid = paddler({ way: 0.5, T: 1, n: 10, side: () => 0 });
  assert.deepEqual(paddled(mid.cal, mid.samples).pulls, []);
  const shake = paddler({ way: 0.06, T: 0.25, n: 40, side: () => -1, wobble: 2 });
  assert.ok(paddled(shake.cal, shake.samples).left < 1.2, 'a quarter of real strokes');
});

/** Recordings of the training mode (without name and device), 10 s of paddling each. */
function recordings(file: string) {
  const raw = gunzipSync(readFileSync(new URL(`./fixtures/${file}`, import.meta.url))).toString();
  const k = Math.PI / 180;
  return (
    JSON.parse(raw) as {
      test: string;
      cal: Calibration;
      goAt: number;
      endsAt: number;
      samples: number[][];
    }[]
  ).map((r) => ({
    test: r.test,
    ...paddled(
      r.cal,
      r.samples.map(([t, ax, ay, az, a, b, c]) =>
        sampleOf({ t, ax, ay, az, alpha: a * k, beta: b * k, gamma: c * k }, 'xyz'),
      ),
      r.goAt,
      r.endsAt,
    ),
  }));
}

test('kanu: real recordings – every pull is a stroke on its side, with most of its way', () => {
  // the metres: double integration with the drift taken off afterwards, over the whole recording
  const real: Record<string, [string, number]> = {
    alternate: ['LR'.repeat(5), 2.29],
    right: ['R'.repeat(23), 6.31],
    left: ['L'.repeat(17), 3.27],
  };
  const recs = recordings('kanu-pulls-2026-12-17.json.gz');
  assert.equal(recs.length, 3);
  for (const r of recs) {
    const [starts, way] = real[r.test];
    assert.equal(r.starts, starts, r.test);
    const d = r.left + r.right;
    assert.ok(d > way * 0.75 && d < way * 1.35, `${r.test}: ${d.toFixed(2)} of ${way} m`);
  }
});

test('kanu: the boat gets going with the pace of a real player', () => {
  const r = recordings('kanu-pulls-2026-12-17.json.gz').find((x) => x.test === 'alternate')!;
  const c = buildCourse(1, 140, 1);
  const b = boat(c, 0, 0);
  // the same 10 s again and again
  let t = 0;
  let way = 0;
  const pulls = r.pulls.slice();
  for (let i = 0; way < 140 && t < 150_000; t += TICK_MS) {
    for (; pulls[i % pulls.length][0] + 10_000 * Math.floor(i / pulls.length) <= t; i++) {
      const [, side, d] = pulls[i % pulls.length];
      pull(b, side, d, 1);
    }
    drift(b, DT);
    way += b.v * DT;
  }
  assert.ok(t > 30_000 && t < 50_000, `140 m in ${t / 1000} s`);
});

test('kanu: real recordings – tilting without pulling hardly moves the boat', () => {
  // recorded when a tilt was a stroke: up to 21 tilts
  const recs = recordings('kanu-strokes-2026-12-17.json.gz');
  assert.equal(recs.length, 3);
  for (const r of recs)
    assert.ok(r.left + r.right < 0.3, `${r.test}: ${(r.left + r.right).toFixed(2)} m`);
});

test('kanu: every metre pushes the same; the server only believes what hands can do', () => {
  const c = buildCourse(1, 140, 1);
  const one = boat(c, 0, 0);
  const many = boat(c, 0, 0);
  pull(one, -1, 0.4, 1);
  for (let i = 0; i < 4; i++) pull(many, -1, 0.1, 1);
  assert.ok(Math.abs(one.v - many.v) < 1e-9 && Math.abs(one.w - many.w) < 1e-9);
  assert.ok(one.w > 0, 'a pull on the left turns to the right');
  const limit = new PullLimit();
  for (const bad of ['x', NaN, Infinity, -1, null, undefined]) assert.equal(limit.take(bad, 0), 0);
  assert.equal(limit.take(50, 1000), PULL_MAX);
  assert.equal(limit.take(0.2, 1000), 0);
  assert.ok(Math.abs(limit.take(5, 1100) - 0.1 * PULL_SPEED) < 1e-9);
  // an older time gives nothing back
  assert.equal(limit.take(1, 500), 0);
});

test('kanu: a pose is taken once the phone was still for 0.9 s, whatever the sample times are', () => {
  const still: Vec3 = [0, 9.8, 0.3];
  for (const gap of [10, 16, 16.7, 20.3, 33.4]) {
    const c = new PoseCatcher([]);
    let t = 5;
    while (!c.push(t, still).pose) {
      t += gap;
      assert.ok(t < 5 + 900 + 2 * gap, `taken in time with a sample every ${gap} ms`);
    }
    assert.ok(t - 5 >= 900, `not too early with a sample every ${gap} ms`);
  }
  // moving: not taken; too close to another pose: not taken
  const m = new PoseCatcher([]);
  for (let t = 0; t < 3000; t += 16)
    assert.equal(m.push(t, [Math.sin(t / 100) * 9.8, Math.cos(t / 100) * 9.8, 0]).pose, null);
  const near = new PoseCatcher([still]);
  for (let t = 0; t < 3000; t += 16) assert.equal(near.push(t, still).pose, null);
});

// ------------------------------------------------------------------ over the network

describe('kanu over the network', () => {
  let srv: TestServer;
  before(async () => {
    srv = await startServer();
  });
  after(async () => {
    await srv?.stop();
  });

  test('kanu: teams, calibration, a race with strokes, results', { timeout: 60_000 }, async () => {
    const { host, phones } = await setupTable(srv, ['Ada', 'Bo', 'Cy']);
    // two boats: Ada alone, Bo and Cy together
    host.send({ t: 'select', gameId: 'kanu' });
    host.send({ t: 'teamCount', n: 2 });
    phones[0].ws.send({ t: 'team', team: 0 });
    phones[1].ws.send({ t: 'team', team: 1 });
    phones[2].ws.send({ t: 'team', team: 1 });
    await sleep(200);
    host.send({ t: 'start', gameId: 'kanu', settings: { races: 1, length: 60, timeLimit: 60 } });
    const intro = await host.game('intro');
    assert.equal(intro.boats.length, 2);
    const solo = intro.boats.find((b: Msg) => b.crew.length === 1);
    assert.deepEqual(solo.crew, [phones[0].pid]);
    host.send({ t: 'next' });
    await host.game('calib');
    // nonsense is ignored, then everybody is ready (Cy with buttons)
    phones[0].ws.send({ t: 'game', a: 'stroke', side: 'x' });
    phones[0].ws.send({ t: 'game', a: 'ready' });
    phones[1].ws.send({ t: 'game', a: 'ready' });
    const c = await host.game('calib', (v: Msg) => v.ready.length === 2, 3000);
    assert.equal(c.buttons.length, 0);
    phones[2].ws.send({ t: 'game', a: 'ready', buttons: true });
    const race = await host.game('race', undefined, 6000);
    assert.equal(race.boats.length, 2);
    assert.equal(race.rows.length, 2);
    const pv = await phones[0].ws.game('race');
    assert.ok(pv.team.crew.includes(phones[0].pid));
    await sleep(Math.max(0, race.goAt - Date.now()) + 50);
    // Ada paddles left and right; the TV sees the strokes and the boat moves
    phones[0].ws.send({ t: 'game', a: 'lean', v: -1 });
    phones[0].ws.send({ t: 'game', a: 'stroke', side: -1 });
    const tick = await host.event(
      (e: Msg) => e.e === 'tick' && e.s.some((s: Msg) => s[0] === phones[0].pid),
      3000,
      'the stroke on the TV',
    );
    assert.ok(tick.l.some((l: Msg) => l[0] === phones[0].pid && l[1] === -100));
    // too fast: dropped
    phones[0].ws.send({ t: 'game', a: 'stroke', side: 1 });
    await sleep(STROKE_GAP_MS + 20);
    phones[0].ws.send({ t: 'game', a: 'stroke', side: 1 });
    const moved = await host.event(
      (e: Msg) => e.e === 'tick' && e.b.some((r: Msg) => r[4] > 50),
      3000,
      'the boat moves',
    );
    assert.ok(moved);
    // Bo pulls the paddle (sensors): a stroke on the TV when it begins, the boat moves with every part
    phones[1].ws.send({ t: 'game', a: 'pull', side: 1, d: 'far', start: true });
    phones[1].ws.send({ t: 'game', a: 'pull', side: 1, d: 0.02, start: true });
    for (let i = 0; i < 3; i++) phones[1].ws.send({ t: 'game', a: 'pull', side: 1, d: 0.2 });
    const begun = await host.event(
      (e: Msg) => e.e === 'tick' && e.s.some((x: Msg) => x[0] === phones[1].pid),
      3000,
      'the stroke of the sensors on the TV',
    );
    assert.deepEqual(
      begun.s.filter((x: Msg) => x[0] === phones[1].pid),
      [[phones[1].pid, 1]],
    );
    const crewTeam = race.boats.find((b: Msg) => b.crew.length === 2).team;
    await host.event(
      (e: Msg) => e.e === 'tick' && e.b.some((r: Msg) => r[0] === crewTeam && r[4] > 80),
      3000,
      'the boat moves with the pull',
    );
    const boatEv = await phones[0].ws.event((e: Msg) => e.e === 'boat', 3000, 'the phone tick');
    assert.ok(boatEv.togo > 50 && boatEv.togo <= 60);
    assert.equal(typeof boatEv.aim, 'number');
    // without training mode a recording is ignored
    phones[0].ws.send({
      t: 'game',
      a: 'rec',
      run: 1,
      part: 0,
      last: true,
      head: { clock: Date.now() },
      samples: [[0, 0, 9.8, 0, 0, 0, 0]],
      events: [],
    });
    // "Weiter" ends the race: nobody through the gate
    host.send({ t: 'next' });
    const res = await host.game('result', undefined, 3000);
    assert.equal(res.results.length, 2);
    assert.ok(res.results.every((r: Msg) => r.time === null && r.pts === 0));
    assert.equal(res.last, true);
    const pres = await phones[1].ws.game('result');
    assert.ok(pres.result);
    assert.equal((await trainingRows(srv, 'kanu')).length, 0);
    host.send({ t: 'next' });
    await host.view('podium', 8000);
    host.close();
    for (const p of phones) p.ws.close();
  });

  test('kanu: training mode – the lobby has no teams, one person plays', async () => {
    const { host, phones } = await setupTable(srv, ['Uli', 'Vera']);
    const room = (pred: (r: Msg) => boolean) =>
      host.wait((m: Msg) => m.t === 'room' && pred(m), 3000, 'the lobby');
    host.send({ t: 'select', gameId: 'kanu' });
    await room((r: Msg) => r.selectedGame === 'kanu' && r.teams.enabled);
    const set = (training: boolean) =>
      host.send({ t: 'setValues', gameId: 'kanu', values: { training } });
    set(true);
    const solo = await room((r: Msg) => r.selectedGame === 'kanu' && !r.teams.enabled);
    assert.equal(solo.teams.optional, false);
    assert.equal(solo.games.find((g: Msg) => g.id === 'kanu').maxPlayers, 1);
    set(false);
    await room((r: Msg) => r.selectedGame === 'kanu' && r.teams.enabled);
    // the team count of the race doesn't matter
    host.send({ t: 'teamCount', n: 4 });
    host.send({ t: 'start', gameId: 'kanu', settings: { training: true } });
    const c = await host.game('calib');
    assert.equal(c.boats.length, 1);
    assert.equal(c.boats[0].crew.length, 1);
    assert.equal(c.endsAt, null);
    const tester = phones.find((p) => p.pid === c.boats[0].crew[0])!;
    assert.ok(await tester.ws.game('calib'));
    // the other one can't take part
    phones.find((p) => p !== tester)!.ws.send({ t: 'game', a: 'ready' });
    await sleep(200);
    assert.ok(!host.msgs.some((m: Msg) => m.view?.data?.ready?.length || m.view?.data?.step));
    host.send({ t: 'abort' });
    for (const p of phones) p.ws.close();
    host.close();
  });

  test(
    'kanu: training mode – tests on the spot, keep or delete, admin download and delete',
    { timeout: 60_000 },
    async () => {
      const { host, phones } = await setupTable(srv, ['Tia']);
      const [ph] = phones;
      const send = (m: Msg) => ph.ws.send({ t: 'game', ...m });
      host.send({ t: 'select', gameId: 'kanu' });
      host.send({ t: 'start', gameId: 'kanu', settings: { training: true } });
      await host.game('calib');
      send({ a: 'ready' });
      const tv = await host.game('training', (v: Msg) => v.step === 'test', 6000);
      const pv = await ph.ws.game('test');
      assert.equal(pv.test, 'left');
      assert.equal(pv.run, 1);
      const clock = Date.now();
      const sample = (t: number) => [t, 0.1, 9.7, 0.4, 1.5, -2, 0.25];
      const cal = { mid: [0, 1, 0], left: [-0.6, 0.8, 0], right: [0.6, 0.8, 0] };
      const head = {
        ua: 'test',
        interval: 16,
        buttons: false,
        cal,
        clock,
        order: 'xyz',
        detector: { enter: 0.6, holdMs: 80, 'no-name': 1, text: 'x' },
      };
      const rec = (run: number, part: number, n: number, more: Msg = {}) =>
        send({
          a: 'rec',
          run,
          part,
          samples: Array.from({ length: n }, (_, i) => sample(part * 1000 + i * 16)),
          events: [],
          ...more,
        });
      // a broken first piece is not taken (no head), one of another run neither, then the real one
      rec(1, 0, 5);
      rec(7, 0, 5, { head });
      rec(1, 0, 400, {
        head,
        events: [
          { t: 10, e: 'go' },
          { t: 'x', e: 'go' },
        ],
      });
      // during the demo a stroke doesn't move the boat
      send({ a: 'stroke', side: -1 });
      await sleep(Math.max(0, pv.goAt - Date.now()) + 50);
      // one stroke the boat takes, one too soon after it
      send({ a: 'stroke', side: -1 });
      send({ a: 'stroke', side: 1 });
      // the boat turns, but stays where it is
      const turned = await host.event(
        (e: Msg) => e.e === 'tick' && Math.abs(e.b[0][3] - tv.row[3]) > 80,
        3000,
        'the boat turns',
      );
      assert.ok(Math.hypot(turned.b[0][1] - tv.row[1], turned.b[0][2] - tv.row[2]) < 1.5);
      // two strokes far enough apart on the phone that bunch up on the way: both count
      await sleep(STROKE_GAP_MS + 120);
      send({ a: 'stroke', side: 1 });
      await sleep(170);
      send({ a: 'stroke', side: -1, ts: Date.now() + 1000 });
      await sleep(STROKE_GAP_MS + 120);
      send({ a: 'stroke', side: 1, ts: Date.now() - 110 });
      await sleep(170);
      send({ a: 'stroke', side: -1, ts: Date.now() });
      await sleep(50);
      // the sensors' way to paddle: every part that moved the boat is in the file
      send({ a: 'pull', side: -1, d: 0.1234 });
      send({ a: 'pull', side: 1, d: -3 });
      // broken samples and a piece out of order are left out
      rec(1, 1, 1, { samples: [[1, 'x', 0, 0, 0, 0, 0]] });
      rec(1, 1, 300, {
        events: [
          { t: 1100, e: 'strokeL' },
          { t: 1120, e: 'strokeR' },
        ],
      });
      rec(1, 5, 10);
      // an answer before the test is over doesn't count
      send({ a: 'keep', run: 1 });
      host.send({ t: 'next' });
      const open = await ph.ws.game('review', undefined, 3000);
      assert.equal(open.state, 'waiting');
      assert.deepEqual([open.left, open.right], [2, 2]);
      // nothing is saved before the whole recording is there and the tester has confirmed it
      send({ a: 'keep', run: 1 });
      rec(1, 2, 20, { last: true, cal, events: [{ t: 2100, e: 'recal' }] });
      await ph.ws.game('review', (v: Msg) => v.state === 'ready', 3000);
      assert.equal((await trainingRows(srv, 'kanu')).length, 0);
      send({ a: 'keep', run: 1 });
      const second = await ph.ws.game('test', (v: Msg) => v.run === 2, 3000);
      assert.equal(second.test, 'right');

      const rows = await trainingRows(srv, 'kanu');
      assert.equal(rows.length, 1);
      assert.equal(rows[0].player, 'Tia');
      assert.deepEqual(
        { ...rows[0].cols },
        { test: 'left', mode: 'sensors', seconds: 2.3, samples: 720, detected: 2, applied: 4 },
      );
      assert.equal(rows[0].felt, 'confirmed');

      // deleted: nothing is saved, the same test again
      rec(2, 0, 10, { head, last: true });
      host.send({ t: 'next' });
      await ph.ws.game('review', (v: Msg) => v.run === 2 && v.state === 'ready', 3000);
      send({ a: 'drop', run: 1 });
      send({ a: 'drop', run: 2 });
      const again = await ph.ws.game('test', (v: Msg) => v.run === 3, 3000);
      assert.equal(again.test, 'right');
      assert.equal((await trainingRows(srv, 'kanu')).length, 1);
      // "Weiter" on the TV goes on without saving, then the last test
      host.send({ t: 'next' });
      await ph.ws.game('review', (v: Msg) => v.run === 3, 3000);
      host.send({ t: 'next' });
      const third = await ph.ws.game('test', (v: Msg) => v.run === 4, 3000);
      assert.equal(third.test, 'alternate');
      host.send({ t: 'next' });
      await ph.ws.game('review', (v: Msg) => v.run === 4, 3000);
      host.send({ t: 'next' });
      const done = await ph.ws.game('trained', undefined, 3000);
      assert.equal(done.saved, 1);
      // another round, and the end
      send({ a: 'more' });
      const more = await ph.ws.game('test', (v: Msg) => v.run === 5, 3000);
      assert.equal(more.test, 'left');

      // everything as one download: the samples, the calibration, the server's strokes
      const all = await fetch(`${srv.H}/api/admin/training/kanu/export`);
      assert.match(all.headers.get('content-disposition') || '', /kanu-training/);
      const [file] = (await all.json()) as Msg[];
      assert.equal(file.test, 'left');
      assert.equal(file.samples.length, 720);
      assert.deepEqual(file.samples[0], sample(0));
      assert.deepEqual(file.head.cal, cal);
      assert.equal(file.cals.length, 1);
      assert.equal(file.cals[0].t, 2100);
      assert.deepEqual(
        file.events.map((e: Msg) => e.e),
        ['go', 'strokeL', 'strokeR', 'recal'],
      );
      assert.deepEqual(
        file.strokes.map((s: Msg) => [s[1], s[2]]),
        [
          [-1, 'early'],
          [-1, 'ok'],
          [1, 'gap'],
          [1, 'ok'],
          // too soon, and a stamp from the future doesn't help
          [-1, 'gap'],
          // late on the way, but paddled in time
          [1, 'ok'],
          [-1, 'ok'],
        ],
      );
      // times in the recording's clock: the strokes come after the start
      assert.ok(Math.abs(file.goAt - (pv.goAt - clock)) < 1);
      assert.ok(file.strokes[1][0] >= file.goAt - 50);
      assert.deepEqual(
        file.pulls.map((p: Msg) => p.slice(1)),
        [[-1, 0.123]],
      );
      assert.equal(file.head.order, 'xyz');
      assert.deepEqual(file.head.detector, { enter: 0.6, holdMs: 80 });
      assert.equal(file.cut, false);
      assert.deepEqual(file.label, { confirmed: true });

      // the admin page deletes everything of one game – not from another site
      const url = `${srv.H}/api/admin/training/kanu`;
      const evil = { 'Content-Type': 'application/json', Origin: 'http://evil.example' };
      assert.equal((await fetch(url, { method: 'DELETE', headers: evil })).status, 403);
      assert.equal((await trainingRows(srv, 'kanu')).length, 1);
      const gone = await adminReq(srv, 'DELETE', '/api/admin/training/kanu');
      assert.deepEqual(gone.json, { ok: true, deleted: 1 });
      assert.equal((await trainingRows(srv, 'kanu')).length, 0);
      // nothing there: fine; an unknown game has no data and no download
      assert.equal((await adminReq(srv, 'DELETE', '/api/admin/training/kanu')).json.deleted, 0);
      assert.equal((await adminReq(srv, 'DELETE', '/api/admin/training/nope')).status, 404);
      assert.equal((await fetch(`${srv.H}/api/admin/training/nope/export`)).status, 404);
      host.send({ t: 'abort' });
      ph.ws.close();
      host.close();
    },
  );
});

test('kanu: recordings of the first training mode still have a row on the admin page', () => {
  const old = { v: 1, head: { buttons: false }, samples: [], events: [], strokes: [] };
  const row = (label: Msg) =>
    trainingRow({ ...old, label } as unknown as Parameters<typeof trainingRow>[0]);
  assert.equal(row({ feel: 'missed' }).felt, 'missed');
  assert.equal(row(null).felt, null);
  assert.equal(row(null).cols.test, 'race');
});
