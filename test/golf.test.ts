// Golf: the swing model against synthetic sensor data, the course, the ball physics and the game.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SwingSession,
  stanceOf,
  turnBetween,
  headingOf,
  headingDiff,
} from '../shared/golf-swing.ts';
import {
  orderErrors,
  qaxis,
  qconj,
  qlog,
  qmul,
  qnorm,
  qrot,
  type Quat,
  type V3,
} from '../shared/attitude.ts';
import type { ImuSample, RawSample } from '../shared/bowling-swing.ts';
import {
  CLUBS,
  PUTTER,
  makeHole,
  recommendClub,
  scoreName,
  surfaceAt,
  heightAt,
  aimFrom,
  diagnose,
  makeRange,
} from '../shared/games/golf.ts';
import {
  FULL_SPEED,
  autoSwing,
  launchOf,
  simulate,
  dropFrom,
  fairwayDrop,
} from '../server/games/golf/sim.ts';
import golf, { cleanSwing, cleanTrace } from '../server/games/golf/index.ts';

// ------------------------------------------------------------------ a synthetic golfer

const n3 = (v: V3): V3 => {
  const l = Math.hypot(...v);
  return [v[0] / l, v[1] / l, v[2] / l];
};

/** quaternion of a rotation matrix given by its columns */
function fromColumns(x: V3, y: V3, z: V3): Quat {
  const m00 = x[0],
    m10 = x[1],
    m20 = x[2],
    m01 = y[0],
    m11 = y[1],
    m21 = y[2],
    m02 = z[0],
    m12 = z[1],
    m22 = z[2];
  const tr = m00 + m11 + m22;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2;
    return qnorm([0.25 * s, (m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s]);
  }
  if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
    return qnorm([(m21 - m12) / s, 0.25 * s, (m01 + m10) / s, (m02 + m20) / s]);
  }
  if (m11 > m22) {
    const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
    return qnorm([(m02 - m20) / s, (m01 + m10) / s, 0.25 * s, (m12 + m21) / s]);
  }
  const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
  return qnorm([(m10 - m01) / s, (m02 + m20) / s, (m12 + m21) / s, 0.25 * s]);
}

interface Golfer {
  lefty?: boolean;
  /** backswing (deg) */
  top?: number;
  backS?: number;
  downS?: number;
  /** face twist at the impact (deg about the shaft) */
  face?: number;
  /** follow-through (deg) */
  follow?: number;
  hz?: number;
}

/**
 * A right-handed golfer: target +y, standing at −x facing +x. The phone is held like the grip:
 * its top along the shaft (down to the ball), the screen towards the back of the swing.
 */
function swingSamples(o: Golfer = {}): { samples: ImuSample[]; raw: RawSample[]; q0: Quat; N: V3 } {
  const sx = o.lefty ? -1 : 1;
  const s0 = n3([0.5 * sx, 0, -0.85]);
  // the backswing moves the club head away from the target (−y), for both hands
  const N = n3([-0.85, 0, -0.5 * sx]);
  const py = s0;
  const pz: V3 = [0, -1, 0];
  const px: V3 = [
    py[1] * pz[2] - py[2] * pz[1],
    py[2] * pz[0] - py[0] * pz[2],
    py[0] * pz[1] - py[1] * pz[0],
  ];
  const q0 = fromColumns(px, py, pz);
  const top = ((o.top ?? 200) * Math.PI) / 180;
  const follow = ((o.follow ?? 160) * Math.PI) / 180;
  const backS = o.backS ?? 0.9;
  const downS = o.downS ?? 0.28;
  const face = ((o.face ?? 0) * Math.PI) / 180;
  const hz = o.hz ?? 60;
  const still = 0.7;
  const T = still + backS + 0.06 + downS + 0.4 + 0.6;
  const theta = (t: number): number => {
    let u = t - still;
    if (u <= 0) return 0;
    if (u < backS) return top * (0.5 - 0.5 * Math.cos((Math.PI * u) / backS));
    u -= backS;
    if (u < 0.06) return top;
    u -= 0.06;
    // the downswing accelerates: θ = top·(1 − (u/d)²), then on through the ball
    if (u < downS) return top * (1 - (u / downS) ** 2);
    u -= downS;
    const v0 = (2 * top) / downS;
    const fs = (2 * follow) / v0;
    if (u < fs) return -(v0 * u - (v0 * u * u) / (2 * fs));
    return -follow;
  };
  // the face turns during the downswing only: square at the address, `face` from the impact on
  const downAt = still + backS + 0.06;
  const twist = (t: number) => {
    if (t < downAt) return 0;
    const th = theta(t);
    return th > 0 ? face * (1 - th / top) : face;
  };
  const qAt = (t: number): Quat => qnorm(qmul(qaxis(N, theta(t)), qmul(qaxis(s0, twist(t)), q0)));
  const samples: ImuSample[] = [];
  const raw: RawSample[] = [];
  const dt = 1 / hz;
  for (let t = 0; t < T; t += dt) {
    const a = qAt(t);
    const b = qAt(t + dt);
    const w = qlog(qmul(qconj(a), b)).map((v) => v / dt) as V3;
    const up = qrot(qconj(a), [0, 0, 9.81]);
    const ms = t * 1000;
    samples.push({ t: ms, gx: w[0], gy: w[1], gz: w[2], ax: up[0], ay: up[1], az: up[2] });
    // as the spec orders rotationRate: alpha = z, beta = x, gamma = y
    raw.push({ t: ms, alpha: w[2], beta: w[0], gamma: w[1], ax: up[0], ay: up[1], az: up[2] });
  }
  return { samples, raw, q0, N };
}

function runSwing(o: Golfer = {}) {
  const { samples } = swingSamples(o);
  const ses = new SwingSession(samples.slice(0, 5), { axis: null, top: 200 });
  const events: string[] = [];
  for (const s of samples.slice(5)) events.push(...ses.push(s));
  return { ses, events, res: ses.result() };
}

// ------------------------------------------------------------------ the swing

test('a full swing: address, backswing, top, impact, follow-through', () => {
  const { events, res } = runSwing();
  assert.deepEqual(
    events.filter((e) => e !== 'waggle'),
    ['address', 'back', 'top', 'impact', 'done'],
  );
  assert.ok(res);
  const s = res.swing;
  // θ̇ at the impact of θ = top·(1 − (u/d)²): 2·top/d
  const want = (2 * ((200 * Math.PI) / 180)) / 0.28;
  assert.ok(Math.abs(s.rate - want) / want < 0.08, `rate ${s.rate} ≈ ${want}`);
  assert.ok(Math.abs(s.top - 200) < 6, `top ${s.top}`);
  assert.ok(Math.abs(s.face) < 1.5, `square face ${s.face}`);
  assert.ok(Math.abs(s.path) < 2, `straight path ${s.path}`);
  assert.ok(s.contact > 0.95, `contact ${s.contact}`);
  assert.equal(s.strike, 'pure');
  assert.ok(s.follow > 140, `follow ${s.follow}`);
  // from 10 % of the backswing to the top, against the top to the impact
  assert.ok(s.tempo > 1.8 && s.tempo < 3.5, `tempo ${s.tempo}`);
  assert.ok(
    runSwing({ backS: 1.4 }).res!.swing.tempo > s.tempo + 0.8,
    'a slower backswing: a higher tempo',
  );
  assert.equal(s.lefty, false);
  assert.ok(res.trace.th.length > 40);
  assert.ok(Math.abs(res.trace.th[res.trace.impact]) < 25, 'the trace crosses 0 at the impact');
});

test('an open face is measured as open (right), a closed one as closed', () => {
  const open = runSwing({ face: 6 }).res!.swing.face;
  const closed = runSwing({ face: -6 }).res!.swing.face;
  assert.ok(open > 3 && open < 8, `open ${open}`);
  assert.ok(closed < -3 && closed > -8, `closed ${closed}`);
});

test('a left-handed swing is found and measured the same way', () => {
  const { res } = runSwing({ lefty: true, face: 5 });
  assert.ok(res);
  assert.equal(res.swing.lefty, true);
  assert.ok(res.swing.face > 2, `face right of the target ${res.swing.face}`);
});

test('a slower swing is slower, at 30 Hz too', () => {
  const fast = runSwing().res!.swing.rate;
  const slow = runSwing({ downS: 0.5 }).res!.swing.rate;
  const coarse = runSwing({ hz: 30 }).res!.swing.rate;
  assert.ok(slow < fast * 0.7);
  assert.ok(Math.abs(coarse - fast) / fast < 0.15, `30 Hz ${coarse} vs ${fast}`);
});

test('a putt: short backswing, slow, through the ball', () => {
  const { events, res } = runSwing({ top: 14, backS: 0.6, downS: 0.45, follow: 14 });
  assert.ok(events.includes('done'), events.join());
  assert.ok(res && res.swing.rate > 0.5 && res.swing.rate < 2, `rate ${res?.swing.rate}`);
});

test('a waggle that stops at the ball is no shot', () => {
  const { events, res } = runSwing({ top: 20, backS: 0.5, downS: 0.6, follow: 0 });
  assert.ok(!events.includes('done'), events.join());
  assert.equal(res, null);
});

test('lifting the thumb cancels only before the swing', () => {
  const { samples } = swingSamples();
  const ses = new SwingSession(samples.slice(0, 5), { axis: null, top: 200 });
  for (const s of samples.slice(5, 70)) ses.push(s);
  assert.equal(ses.state, 'back');
  assert.equal(ses.lift(), false);
  const early = new SwingSession(samples.slice(0, 5), { axis: null, top: 200 });
  assert.equal(early.lift(), true);
});

// ------------------------------------------------------------------ calibration

test('the calibration finds the axis order: the gyro must turn gravity as the accelerometer saw it', () => {
  const { raw } = swingSamples({ top: 120, backS: 1.2 });
  // from the address (still) to the top of the backswing
  const toTop = raw.filter((r) => r.t <= (0.7 + 1.2 + 0.05) * 1000);
  const err = orderErrors(toTop, ['spec', 'xyz']);
  assert.ok(err.spec! < 5, `spec ${err.spec}`);
  assert.ok(err.xyz! > 20, `xyz ${err.xyz}`);
});

test('stance: target direction and handedness from the calibration', () => {
  for (const lefty of [false, true]) {
    const { samples, q0, N } = swingSamples({ lefty, top: 120, backS: 1.2 });
    const toTop = samples.filter((s) => s.t >= 600 && s.t <= 1950);
    const turn = turnBetween(toTop)!;
    const axisPhone = qrot(qconj(q0), N);
    const d =
      turn.axis[0] * axisPhone[0] + turn.axis[1] * axisPhone[1] + turn.axis[2] * axisPhone[2];
    assert.ok(d > 0.98, `axis ${d}`);
    assert.ok(Math.abs(turn.deg - 120) < 4, `deg ${turn.deg}`);
    const up = qrot(qconj(q0), [0, 0, 1]);
    const st = stanceOf(up, turn.axis)!;
    assert.equal(st.lefty, lefty);
    const tw = qrot(q0, st.target);
    assert.ok(tw[1] > 0.98, `target +y ${tw}`);
  }
});

test('compass heading of a phone direction', () => {
  // flat, top to the north: the top (0,1,0) points north
  assert.ok(Math.abs(headingOf([0, 1, 0], 0, 0, 0)!) < 1e-6);
  // turned by alpha 90 (counter-clockwise): the top points west
  assert.ok(Math.abs(headingOf([0, 1, 0], 90, 0, 0)! - 270) < 1e-6);
  assert.equal(headingDiff(10, 350), 20);
  assert.equal(headingDiff(350, 10), -20);
});

// ------------------------------------------------------------------ course and ball

test('the course is the same for the same seed, and every hole is playable', () => {
  for (let n = 0; n < 9; n++) {
    const a = makeHole(42, n);
    const b = makeHole(42, n);
    assert.deepEqual(a.pin, b.pin);
    assert.equal(surfaceAt(a, 0, 0), 'tee');
    assert.equal(surfaceAt(a, a.pin[0], a.pin[1]), 'green');
    assert.ok(Number.isFinite(heightAt(a, a.pin[0], a.pin[1])));
    assert.ok(a.length > 100 && a.length < 500);
  }
});

test('full swings fly the distances of the club table', () => {
  const h = makeHole(1234, 0);
  const pure = {
    rate: 13,
    face: 0,
    path: 0,
    contact: 1,
    strike: 'pure' as const,
    top: 200,
    follow: 200,
    tempo: 3,
    lefty: false,
  };
  for (const ci of [0, 3, 6]) {
    const { launch } = launchOf(pure, ci, 'tee', 0);
    const r = simulate(h, [0, 0], { ...launch, dir: 0 }, { speed: 0, dir: 0 });
    assert.ok(
      Math.abs(r.carry - CLUBS[ci].carry) < 18,
      `${CLUBS[ci].id}: ${r.carry} vs ${CLUBS[ci].carry}`,
    );
  }
  assert.ok(FULL_SPEED[0] > FULL_SPEED[3] && FULL_SPEED[3] > FULL_SPEED[6]);
});

test('an open face slices to the right, a flick of the wrist has no power', () => {
  const h = makeHole(1234, 0);
  const base = {
    rate: 13,
    face: 0,
    path: 0,
    contact: 1,
    strike: 'pure' as const,
    top: 200,
    follow: 200,
    tempo: 3,
    lefty: false,
  };
  const slice = simulate(h, [0, 0], launchOf({ ...base, face: 8, path: -4 }, 0, 'tee', 0).launch, {
    speed: 0,
    dir: 0,
  });
  const hook = simulate(h, [0, 0], launchOf({ ...base, face: -8, path: 4 }, 0, 'tee', 0).launch, {
    speed: 0,
    dir: 0,
  });
  assert.ok(slice.land![0] > 15, `slice ${slice.land}`);
  assert.ok(hook.land![0] < -15, `hook ${hook.land}`);
  const flick = launchOf({ ...base, top: 30 }, 0, 'tee', 0);
  assert.ok(flick.power < 0.6);
});

test('a well judged putt drops, a bad one does not', () => {
  const h = makeHole(9, 0);
  const from: [number, number] = [h.pin[0], h.pin[1] - 3];
  // try a fan of putts: some must drop, a far too hard one must not
  let holed = 0;
  for (let da = -8; da <= 8; da += 0.5)
    for (let rate = 1.2; rate <= 2.6; rate += 0.1) {
      const L = launchOf(autoSwing(PUTTER, 3, 1), PUTTER, 'green', 0).launch;
      const r = simulate(h, from, { ...L, speed: rate * 1.15, dir: da }, { speed: 0, dir: 0 });
      if (r.holed) holed++;
    }
  assert.ok(holed > 3, `holed ${holed}`);
});

test('water: a penalty and a drop outside of it', () => {
  for (let seed = 1; seed < 200; seed++) {
    for (let n = 0; n < 9; n++) {
      const h = makeHole(seed, n);
      if (!h.water.length) continue;
      const w = h.water[0];
      const d = dropFrom(h, [w.x, w.y], [0, 0]);
      assert.notEqual(surfaceAt(h, d[0], d[1]), 'water');
      return;
    }
  }
  assert.fail('no hole with water');
});

test('club recommendation and score names', () => {
  assert.equal(recommendClub(5, 'green'), PUTTER);
  assert.equal(recommendClub(260, 'tee'), 0);
  assert.equal(CLUBS[recommendClub(110, 'fairway')].id, 'iron9');
  assert.equal(CLUBS[recommendClub(135, 'fairway')].id, 'iron7');
  assert.equal(scoreName(1, 3), 'holeInOne');
  assert.equal(scoreName(3, 4), 'birdie');
  assert.equal(scoreName(6, 4), 'double');
  const h = makeHole(3, 0);
  assert.ok(Number.isFinite(aimFrom(h, 0, 0, 0)));
});

test('swings and traces from phones are checked', () => {
  assert.equal(cleanSwing(null), null);
  assert.equal(cleanSwing({ rate: 'x' }), null);
  const s = cleanSwing({
    rate: 99,
    face: 3,
    path: 1,
    contact: 2,
    top: 200,
    follow: 100,
    tempo: 3,
    strike: 'evil',
  });
  assert.ok(s);
  assert.equal(s.rate, 40);
  assert.equal(s.contact, 1);
  assert.equal(s.strike, 'pure');
  const t = cleanTrace({ th: [1, 2, 'a', 1e9], impact: 99 });
  assert.deepEqual(t, { th: [1, 2, 0, 400], impact: 3 });
});

test('the shot feedback names the fault that explains the miss', () => {
  const range = makeRange();
  const calm = { speed: 0, dir: 0 };
  const base = {
    rate: 13,
    face: 0,
    path: 0,
    contact: 1,
    strike: 'pure' as const,
    top: 200,
    follow: 200,
    tempo: 3,
    lefty: false,
  };
  const why = (swing: typeof base, club = 3) => {
    const { launch, power } = launchOf(swing, club, 'tee', 0);
    const r = simulate(range, [0, 0], launch, calm);
    return diagnose({
      swing,
      club,
      fromLie: 'tee',
      from: [0, 0],
      aim: 0,
      land: r.land,
      to: r.to,
      dist: CLUBS[club].carry,
      power,
      wind: calm,
      holed: false,
    });
  };
  // open face, out-to-in path: right, and the face or the slice is to blame
  const slice = why({ ...base, face: 8, path: -4 });
  assert.ok(slice.side > 4, `side ${slice.side}`);
  assert.ok(
    slice.reasons.some((r) => r.k === 'faceRight' || r.k === 'slice'),
    JSON.stringify(slice),
  );
  const hook = why({ ...base, face: -8, path: 4 });
  assert.ok(hook.side < -4);
  assert.ok(
    hook.reasons.some((r) => r.k === 'faceLeft' || r.k === 'hook'),
    JSON.stringify(hook),
  );
  // a short backswing: short, and that's why
  const short = why({ ...base, top: 70, rate: 7 });
  assert.ok(short.long < -8, `long ${short.long}`);
  assert.equal(short.reasons[0].k, 'shortBack', JSON.stringify(short));
  // slowed down at the ball
  const stopped = why({ ...base, rate: 9.5, follow: 10 });
  assert.ok(
    stopped.reasons.some((r) => r.k === 'stopped'),
    JSON.stringify(stopped),
  );
  // a pure, square, full swing: no fault
  const good = why(base);
  assert.deepEqual(
    good.reasons.map((r) => r.k),
    ['good'],
    JSON.stringify(good),
  );
});

// ------------------------------------------------------------------ the drop on the fairway

test('the fairway drop is on the fairway and never nearer to the hole', () => {
  let found = 0;
  for (let seed = 1; seed < 40; seed++)
    for (let n = 0; n < 9; n++) {
      const h = makeHole(seed, n);
      for (let y = -20; y < h.length + 40; y += 15)
        for (const x of [-90, -45, 45, 90]) {
          const d = fairwayDrop(h, [x, y]);
          if (!d) continue;
          found++;
          assert.equal(surfaceAt(h, d[0], d[1]), 'fairway');
          const toPin = (p: number[]) => Math.hypot(h.pin[0] - p[0], h.pin[1] - p[1]);
          assert.ok(toPin(d) >= toPin([x, y]), `seed ${seed} hole ${n}: ${x}, ${y}`);
        }
      // no fairway behind the tee
      assert.equal(fairwayDrop(h, [0, -30]), null);
    }
  assert.ok(found > 1000);
});

/** A running round of one player on a par 4, their ball at (x, y) after `strokes`. */
function round() {
  const ctx: any = {
    participants: () => ['a'],
    isOnline: () => true,
    profile: () => ({ name: 'a' }),
    timer: () => () => {},
    host() {},
    hostEvent() {},
    allPlayers(f: (pid: string) => any) {
      ctx.view = f('a');
    },
    stat() {},
    unlock() {},
    moderate() {},
  };
  const g: any = golf.create(ctx, { holes: 1, shotTime: 45, wind: false, compass: false });
  for (g.seed = 1; makeHole(g.seed, 0).par !== 4; g.seed++);
  g.startHole(0);
  const b = g.balls.get('a');
  /** the ball came to rest at (x, y), then it is the player's turn */
  const lie = (strokes: number, penalty: 'water' | 'oob' | null, x: number, y: number) => {
    Object.assign(b, { strokes, x, y, lie: surfaceAt(g.hole, x, y) });
    g.offerRelief(b, penalty, [x, y]);
    g.nextTurn();
    return ctx.view.turn;
  };
  return { ctx, g, b, lie };
}

test('drop: water costs nothing more, out of bounds and the woods one stroke', () => {
  for (const [why, x, strokes, cost] of [
    ['water', 30, 2, 0],
    ['oob', 95, 2, 1],
    ['deep', 60, 1, 1],
  ] as const) {
    const { ctx, g, b, lie } = round();
    const t = lie(strokes, why === 'deep' ? null : why, x, 130);
    assert.equal(t.relief?.why, why);
    assert.equal(t.relief.cost, cost);
    const key = ctx.view.key;
    g.onPlayer('b', { a: 'drop' });
    assert.equal(b.strokes, strokes, 'only the player at turn drops');
    g.onPlayer('a', { a: 'drop' });
    assert.equal(b.strokes, strokes + cost);
    assert.equal(b.lie, 'fairway');
    assert.equal(ctx.view.turn.lie, 'fairway');
    assert.equal(ctx.view.turn.strokes, strokes + cost);
    assert.equal(ctx.view.turn.dist, Math.round(g.dist(b) * 10) / 10);
    assert.notEqual(ctx.view.key, key, 'a new screen on the phone');
    // once only
    assert.equal(ctx.view.turn.relief, null);
    g.onPlayer('a', { a: 'drop' });
    assert.equal(b.strokes, strokes + cost);
  }
});

test('drop: no offer from the fairway, nor when the penalty would end the hole', () => {
  const { g, b, lie } = round();
  const [fx, fy] = fairwayDrop(g.hole, [60, 130])!;
  assert.equal(lie(1, null, fx, fy).relief, null);
  g.onPlayer('a', { a: 'drop' });
  assert.deepEqual([b.strokes, b.x, b.y], [1, fx, fy]);
  assert.ok(lie(6, null, 60, 130).relief);
  assert.equal(lie(7, null, 60, 130).relief, null);
});

test('a shot out of bounds offers the drop at the next turn, a new hole forgets it', () => {
  const { ctx, g, b } = round();
  g.nextTurn();
  assert.equal(ctx.view.turn.relief, null);
  g.hole.trees = []; // no crown in the way
  g.turn.aim = 45;
  g.shoot('a', { ...autoSwing(0, 300, 1), rate: 13 }, null);
  assert.equal(g.shot.penalty, 'oob');
  assert.deepEqual([b.strokes, b.x, b.y], [2, 0, 0]);
  g.nextTurn();
  assert.equal(ctx.view.turn.relief?.why, 'oob');
  g.startHole(0);
  g.nextTurn();
  assert.equal(ctx.view.turn.relief, null);
});
