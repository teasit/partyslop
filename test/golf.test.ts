// Golf: the swing model against synthetic sensor data, the course, the ball physics and the game.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SwingSession,
  followMin,
  swingOut,
  takeOver,
  stanceOf,
  turnBetween,
  headingOf,
  headingDiff,
} from '../shared/golf-swing.ts';
import { orderErrors, qconj, qrot } from '../shared/attitude.ts';
import { swingSamples, type Golfer } from './fixtures/golf-swinger.ts';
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
import { FULL_SPEED, autoSwing, launchOf, simulate, dropFrom } from '../server/games/golf/sim.ts';
import { cleanSwing, cleanTrace } from '../server/games/golf/index.ts';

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

test('the shot goes out right after the impact, with the same result as the whole swing', () => {
  const early = (o: Golfer, putt = false) => {
    const { samples } = swingSamples(o);
    const ses = new SwingSession(samples.slice(0, 5), { axis: null, top: 200 });
    for (const s of samples.slice(5)) {
      ses.push(s);
      const r = ses.strike(putt);
      if (r) return { r, after: s.t - ses.impactAt!, state: ses.state };
    }
    return null;
  };
  for (const o of [{}, { face: 6 }, { lefty: true, face: -5 }, { hz: 30 }, { top: 90 }]) {
    const e = early(o)!;
    const full = runSwing(o).res!.swing;
    assert.ok(e.after < 120, `${JSON.stringify(o)}: ${e.after} ms after the impact`);
    assert.ok(Math.abs(e.r.swing.rate - full.rate) < 0.5, `rate ${e.r.swing.rate} / ${full.rate}`);
    assert.ok(Math.abs(e.r.swing.face - full.face) < 1, `face ${e.r.swing.face} / ${full.face}`);
    assert.ok(Math.abs(e.r.swing.path - full.path) < 1, `path ${e.r.swing.path} / ${full.path}`);
    assert.equal(e.r.swing.top, full.top);
    assert.ok(e.r.swing.follow >= followMin(e.r.swing.top), 'followed through');
  }
  const putt = early({ top: 14, backS: 0.6, downS: 0.45, follow: 14 }, true)!;
  assert.ok(putt.after < 150, `putt ${putt.after} ms`);
  // stopped at the ball: only the end of the swing tells, and it is no follow-through
  const stopped = early({ follow: 12 })!;
  assert.equal(stopped.state, 'done');
  assert.ok(stopped.r.swing.follow < followMin(stopped.r.swing.top));
  // a waggle never goes out
  assert.equal(early({ top: 20, backS: 0.5, downS: 0.6, follow: 0 }, true), null);
});

test('the TV takes the live club over in the downswing and lets it swing out', () => {
  const tr = { th: [0, 60, 150, 200, 180, 120, 40, -40], impact: 6 };
  // no jump: the trace is where the live club is, on the way down
  assert.equal(takeOver(tr, 150, 200), 4.5);
  assert.equal(takeOver(tr, 40, 200), 6);
  assert.equal(takeOver(tr, 0, 200), 6);
  assert.equal(takeOver(tr, 200, 200), 3);
  // the TV saw no backswing: the whole downswing
  assert.equal(takeOver(tr, 0, 0), 3);
  const out = swingOut(tr, false);
  assert.deepEqual(out.th.slice(0, 8), tr.th);
  assert.equal(out.impact, 6);
  for (let i = 8; i < out.th.length; i++) assert.ok(out.th[i] <= out.th[i - 1]);
  assert.ok(Math.abs(out.th.at(-1)! + 200) <= 2, `ends at ${out.th.at(-1)}`);
  const rest = { th: [0, 100, 200, 100, 0, -10, -12, -12, -12], impact: 4 };
  assert.deepEqual(swingOut(rest, false), rest);
});
