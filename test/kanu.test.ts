// Kanu-Cup: paddle physics, the lanes, the gate in the log boom, the stroke detection on the phone,
// the bot and a game over the network with two boats.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  boatLen,
  buildCourse,
  centreX,
  gateX,
  laneX,
  seats,
  stepBoat,
  stroke,
  toGo,
  StrokeDetector,
  GATE_W,
  LANE_W,
  STROKE_GAP_MS,
  TICK_MS,
  type BoatState,
  type Calibration,
  type Course,
  type Vec3,
} from '../shared/games/kanu.ts';
import { aimOf } from '../server/games/kanu/index.ts';
import { botSide } from '../server/games/kanu/bot.ts';
import { startServer, setupTable, sleep, type Msg, type TestServer } from './helpers.ts';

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

const CAL: Calibration = { mid: [0, 0, 9.81], left: [-5, 0, 8.4], right: [5, 0, 8.4] };
const tilt = (deg: number): Vec3 => [
  Math.sin((deg * Math.PI) / 180) * 9.81,
  0,
  Math.cos((deg * Math.PI) / 180) * 9.81,
];

test('kanu: strokes from the tilt – over to a side is a stroke, back to the middle re-arms it', () => {
  const det = new StrokeDetector(CAL, 1);
  const seq: [number, number][] = [
    [0, 0],
    [100, -32],
    [400, -5],
    [700, 32],
    [1000, 0],
    [1300, 32],
    [1600, 0],
  ];
  const got = seq.map(([t, a]) => det.push(t, tilt(a))).filter((s) => s);
  assert.deepEqual(got, [-1, 1, 1]);
  // staying over on one side is one stroke, not many
  const stay = new StrokeDetector(CAL, 1);
  const n = [0, 1, 2, 3, 4, 5].map((i) => stay.push(i * 300, tilt(-30))).filter((s) => s);
  assert.deepEqual(n, [-1]);
});

test('kanu: shaking the phone does not paddle, strokes are rate limited', () => {
  const det = new StrokeDetector(CAL);
  let n = 0;
  // small, fast jitter around the middle (smoothed away)
  for (let t = 0; t < 2000; t += 16) n += det.push(t, tilt(Math.sin(t / 10) * 12)) ? 1 : 0;
  assert.equal(n, 0);
  const fast = new StrokeDetector(CAL, 1);
  const got = [0, 60, 120].map((t, i) => fast.push(t, tilt(i % 2 ? -30 : 30))).filter((s) => s);
  assert.equal(got.length, 1, `two strokes within ${STROKE_GAP_MS} ms count once`);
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
    const boatEv = await phones[0].ws.event((e: Msg) => e.e === 'boat', 3000, 'the phone tick');
    assert.ok(boatEv.togo > 50 && boatEv.togo <= 60);
    assert.equal(typeof boatEv.aim, 'number');
    // "Weiter" ends the race: nobody through the gate
    host.send({ t: 'next' });
    const res = await host.game('result', undefined, 3000);
    assert.equal(res.results.length, 2);
    assert.ok(res.results.every((r: Msg) => r.time === null && r.pts === 0));
    assert.equal(res.last, true);
    const pres = await phones[1].ws.game('result');
    assert.ok(pres.result);
    host.send({ t: 'next' });
    await host.view('podium', 8000);
    host.close();
    for (const p of phones) p.ws.close();
  });
});
