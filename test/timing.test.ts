// ⏱️ Fair timing for players far away: the bounded stamps of server/kit/timing.ts and the
// client's clock sync (client/js/common/clock.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  actedAt,
  elapsed,
  deadlineGrace,
  takeStamps,
  rttOf,
  viewAge,
  SLACK,
} from '../server/kit/timing.ts';
import { History, lerp, lerpDeg } from '../server/kit/history.ts';
import { ClockSync } from '../client/js/common/clock.ts';
import { TickQueue } from '../client/js/common/ticks.ts';
import { Predictor } from '../client/js/common/predict.ts';
import { FollowCam } from '../client/js/common/follow-cam.ts';
import { credit, MAX_CREDIT } from '../server/kit/timing.ts';

test('timing: an action is placed by its stamp, but never before the network allows', () => {
  const arrival = 10_000;
  // 200 ms round trip: the stamp may be up to 200 + SLACK before the arrival
  assert.equal(actedAt({ arrival, ts: 9_900 }, 200), 9_900);
  assert.equal(actedAt({ arrival, ts: 5_000 }, 200), arrival - 200 - SLACK, 'claims too early');
  assert.equal(actedAt({ arrival, ts: 12_000 }, 200), arrival, 'not after it arrived');
  assert.equal(actedAt({ arrival }, 200), arrival, 'no stamp: the arrival');
});

test('timing: the reaction is measured on the phone, bounded by what the server saw', () => {
  const since = 1_000;
  // the server saw 2 s (sent → arrived); the phone says 1.8 s (shown → acted), rtt 300
  assert.equal(elapsed({ arrival: 3_000, shown: 50_100, ts: 51_900 }, since, 300), 1_800);
  // claims 0.2 s: not faster than 2 s − rtt − slack
  assert.equal(
    elapsed({ arrival: 3_000, shown: 50_100, ts: 50_300 }, since, 300),
    2_000 - 300 - SLACK,
  );
  // claims more than the server saw: the server's view
  assert.equal(elapsed({ arrival: 3_000, shown: 50_000, ts: 55_000 }, since, 300), 2_000);
  // a phone's clock offset cancels out (both stamps come from it)
  assert.equal(elapsed({ arrival: 3_000, shown: 100, ts: 1_900 }, since, 300), 1_800);
  assert.equal(elapsed({ arrival: 3_000 }, since, 300), 2_000, 'no stamps: the server clock');
});

test('timing: two players, one far away – the same reaction counts the same', () => {
  const since = 0;
  const react = 1_500;
  // near: 20 ms round trip, far: 400 ms – the far one's answer arrives 380 ms later
  const near = elapsed({ arrival: since + 10 + react + 10, shown: 10, ts: 10 + react }, since, 20);
  const far = elapsed(
    { arrival: since + 200 + react + 200, shown: 200, ts: 200 + react },
    since,
    400,
  );
  assert.equal(near, react);
  assert.equal(far, react);
});

test('timing: deadlines wait for the slowest online round trip, within limits', () => {
  assert.equal(deadlineGrace([20, 40]), 250);
  assert.equal(deadlineGrace([20, 400]), 550);
  assert.equal(deadlineGrace([3000]), 1000);
  assert.equal(rttOf([90, 30, 500, 40, 35]), 40, 'median: one slow ping does not count');
});

test('timing: stamps are taken off the message before a game sees it', () => {
  const msg: Record<string, unknown> = { t: 'game', a: 'answer', value: 3, ts: 5, shown: 'x' };
  const s = takeStamps(msg, 7);
  assert.deepEqual(s, { arrival: 7, ts: 5, shown: undefined });
  assert.deepEqual(msg, { t: 'game', a: 'answer', value: 3 });
});

test('clock sync: the sample with the shortest round trip wins, small corrections slew', () => {
  const c = new ClockSync();
  // the server is 5000 ms ahead; one-way delays differ (asymmetric Wi-Fi)
  const local = 1_000_000;
  const at = (sent: number, up: number, down: number) => ({
    c: sent,
    now: sent + up + 5000,
    received: sent + up + down,
  });
  for (const [up, down] of [
    [80, 20],
    [30, 30],
    [200, 150],
    [25, 27],
    [60, 10],
  ]) {
    const s = at(local, up, down);
    c.sample(s.c, s.now, s.received);
  }
  // best sample: rtt 52, offset error (up − down) / 2 = −1 ms
  const offset = c.now() - (performance.timeOrigin + performance.now());
  assert.ok(Math.abs(offset - 4999) < 2, `offset ${offset}`);
  assert.equal(c.rtt(), 52);
  // after the quick start a 100 ms shift is slewed in, 20 ms per sample
  for (let i = 0; i < 3; i++) c.sample(local, local + 25 + 5100, local + 50);
  const after = c.now() - (performance.timeOrigin + performance.now());
  assert.ok(after > 5000 && after < 5100, `slewing, not jumping: ${after}`);
});

test('clock sync: before the first sample, any message gives a rough start', () => {
  const c = new ClockSync();
  c.hint(Date.now() + 60_000);
  assert.ok(Math.abs(c.now() - (Date.now() + 60_000)) < 50);
  c.sample(1000, 999_999, 1010);
  c.hint(1);
  assert.ok(c.synced, 'hints are ignored once synced');
});

test('tick queue: ticks that arrive in a burst are played at the pace they were sent', () => {
  let server = 0;
  const q = new TickQueue<number>(() => server);
  // steady ticks every 50 ms, 30 ms transit: due on arrival (no jitter, no buffer)
  for (let i = 0; i < 10; i++) {
    server = i * 50 + 30;
    q.push(i, i * 50, 1000 + i * 50);
    assert.deepEqual(q.due(1000 + i * 50), [i]);
  }
  // a hiccup: ticks 10, 11, 12 (sent at 500, 550, 600) all arrive at 690 (server clock)
  server = 690;
  for (const i of [10, 11, 12]) q.push(i, i * 50, 1660);
  assert.deepEqual(q.due(1660), [10], 'the oldest at once');
  assert.deepEqual(q.due(1680), [], 'the next not yet');
  assert.deepEqual(q.due(1686), [11], 'double speed: 25 ms later');
  assert.deepEqual(q.due(1711), [12]);
  assert.ok(q.delay > 0, 'jitter seen: a small buffer from now on');
});

test('tick queue: far behind it catches up at once', () => {
  const q = new TickQueue<number>(() => 0);
  for (let i = 0; i < 20; i++) q.push(i, -i * 500, 0);
  assert.equal(q.due(0).length, 20);
});

test('lag compensation: poses of the last second, interpolated; what the shooter saw', () => {
  const h = new History<{ x: number; yaw: number }>((a, b, k) => ({
    x: lerp(a.x, b.x, k),
    yaw: lerpDeg(a.yaw, b.yaw, k),
  }));
  h.record('a', { x: 0, yaw: 350 }, 1000);
  h.record('a', { x: 10, yaw: 10 }, 1050);
  h.record('a', { x: 20, yaw: 30 }, 1100);
  assert.deepEqual(h.at('a', 1025), { x: 5, yaw: 360 }, 'yaw takes the short way round');
  assert.deepEqual(h.at('a', 1075), { x: 15, yaw: 20 });
  assert.equal(h.at('a', 1100), null, 'now: the live pose');
  assert.deepEqual(h.at('a', 900), { x: 0, yaw: 350 }, 'older than the history: the oldest');
  assert.equal(h.at('b', 1000), null);
  // a phone 200 ms away that acted 60 ms ago saw the others 60 + 100 + one tick (50) ago
  assert.equal(viewAge({ arrival: 5000, ts: 4940 }, 200, 50, 5000), 210);
  assert.equal(viewAge({ arrival: 5000 }, 200, 50, 5000), 0, 'bots see the live state');
});

test('credit: how long ago an input was made, capped', () => {
  assert.equal(credit(900, 1000), 100);
  assert.equal(credit(1100, 1000), 0, 'not from the future');
  assert.equal(credit(0, 1000), MAX_CREDIT);
  assert.equal(credit(undefined, 1000), 0);
  assert.equal(credit(400, 1000, 250), 250);
});

test('predictor: a tick is drawn as of now, a correction glides, a jump jumps', () => {
  let server = 1000;
  // something that moves right at 100 units per second
  const pre = new Predictor<{ x: number; v: number }>(() => server, {
    advance: (s, dt) => ({ ...s, x: s.x + s.v * dt }),
    pos: (s) => [s.x, 0],
    maxAhead: 250,
    halfLife: 50,
    snap: 40,
  });
  assert.equal(pre.get(0), null);
  pre.set(0, { x: 0, v: 100 }, 1000, {}, 0);
  server = 1080;
  assert.ok(Math.abs(pre.get(0, 80)!.x - 8) < 1e-9, 'moved on by the age of the tick');
  assert.equal(pre.last(0)!.x, 0);
  // the next tick agrees with the prediction: nothing to correct
  pre.set(0, { x: 5, v: 100 }, 1050, {}, 80);
  assert.ok(Math.abs(pre.get(0, 80)!.x - 8) < 1e-9);
  // it stopped (v = 0) at x = 6: the picture is at 10 by now – it glides back, half every 50 ms
  server = 1100;
  assert.ok(Math.abs(pre.get(0, 100)!.x - 10) < 1e-9);
  pre.set(0, { x: 6, v: 0 }, 1090, {}, 100);
  assert.ok(Math.abs(pre.get(0, 100)!.x - 10) < 1e-9, 'no jump when the tick arrives');
  assert.ok(Math.abs(pre.get(0, 150)!.x - 8) < 1e-9, 'half of the difference after 50 ms');
  assert.ok(Math.abs(pre.get(0, 600)!.x - 6) < 0.01, 'and gone soon after');
  assert.equal(pre.get(0, 150)!.s.x, 6, 'the state itself is the true one');
  // a stalled connection: no further than maxAhead
  pre.set(1, { x: 0, v: 100 }, 1100, {}, 0);
  server = 5000;
  assert.ok(Math.abs(pre.get(1, 0)!.x - 25) < 1e-9);
  // an older tick changes nothing
  pre.set(1, { x: 999, v: 0 }, 1000, {}, 0);
  assert.equal(pre.last(1)!.x, 0);
  // further than `snap`, or a jump on purpose: there at once
  server = 6000;
  pre.set(1, { x: 500, v: 0 }, 6000, {}, 0);
  assert.equal(pre.get(1, 0)!.x, 500);
  pre.set(1, { x: 510, v: 0 }, 6001, { jump: true }, 0);
  assert.equal(pre.get(1, 0)!.x, 510);
  pre.delete(1);
  assert.equal(pre.get(1), null);
});

test('follow cam: starts on its target, eases after it, jumps with it, stays without it', () => {
  const cam = new FollowCam({ ease: 10, snap: 100 });
  assert.equal(cam.update(0.016, null), null, 'nothing to follow yet');
  assert.deepEqual(cam.update(0.016, [50, 20]), [50, 20], 'the first point at once');
  const [x, y] = cam.update(0.1, [60, 20])!;
  assert.ok(Math.abs(x - (60 - 10 * Math.exp(-1))) < 1e-9 && y === 20, `eases (${x})`);
  assert.deepEqual(cam.update(0.1, null), [x, y], 'the target is gone: stays');
  // the same way in many small steps as in one big one: no matter how fast the screen draws
  const fine = new FollowCam({ ease: 10 });
  fine.update(0, [50, 20]);
  for (let i = 0; i < 10; i++) fine.update(0.01, [60, 20]);
  assert.ok(Math.abs(fine.at![0] - x) < 1e-9);
  assert.deepEqual(cam.update(0.001, [-300, 0]), [-300, 0], 'further than `snap`: at once');
  assert.ok(fine.update(0.001, [-300, 0])![0] > 50, 'without `snap` it never jumps');
});
