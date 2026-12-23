// Tauchente (arcade): every row of the canal can be passed, at every speed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DIVE_TIME,
  FLUTTER_TIME,
  LANES,
  LANE_TIME,
  LOG_UP,
  clears,
  createTrack,
  flutterHeight,
  speedAt,
  type Row,
} from '../client/js/player/arcade/duck-track.ts';

/** repeatable random numbers (mulberry32) */
function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** the canals of 40 seeds, 3 km each */
const canals: Row[][] = Array.from({ length: 40 }, (_, seed) => {
  const track = createTrack(seeded(seed));
  const rows: Row[] = [];
  while (track.nextAt() < 3000) rows.push(track.row());
  return rows;
});
const endOf = (r: Row) => Math.max(...r.obstacles.map((o) => o.at + o.len));

test('duck: every row has an obstacle and a lane without a barge', () => {
  for (const rows of canals)
    for (const r of rows) {
      assert.ok(r.obstacles.length >= 1, `nothing at ${r.at} m`);
      const lanes = r.obstacles.map((o) => o.lane);
      assert.equal(new Set(lanes).size, lanes.length, 'one obstacle per lane');
      assert.ok(lanes.every((l) => l >= 0 && l < LANES));
      const barges = r.obstacles.filter((o) => o.kind === 'barge').length;
      assert.ok(barges < LANES, `blocked at ${r.at} m`);
    }
});

test('duck: between two rows there is time to see, cross the canal and land', () => {
  for (const rows of canals)
    for (let i = 1; i < rows.length; i++) {
      const from = endOf(rows[i - 1]);
      const seconds = (rows[i].at - from) / speedAt(rows[i].at);
      const need = Math.max(FLUTTER_TIME, 2 * LANE_TIME + 0.4);
      assert.ok(seconds > need, `${seconds.toFixed(2)} s before ${rows[i].at} m`);
    }
});

test('duck: a flutter clears a log and a dive the laundry, even at the slowest speed', () => {
  let high = 0;
  for (let time = 0; time < FLUTTER_TIME; time += 0.001)
    if (flutterHeight(time) >= LOG_UP) high += 0.001;
  for (const r of canals.flat())
    for (const o of r.obstacles) {
      // the duck itself is 0.6 m long
      const seconds = (o.len + 0.6) / speedAt(0);
      if (o.kind === 'log') assert.ok(high > 2 * seconds, 'time to spare over a log');
      if (o.kind === 'laundry') assert.ok(DIVE_TIME > 2 * seconds, 'time to spare under laundry');
    }
  assert.equal(clears('log', 0, true), false, 'no dive under a log');
  assert.equal(clears('laundry', 1.5, false), false, 'no flutter over laundry');
  assert.equal(clears('barge', 1.5, false) || clears('barge', 0, true), false);
});

test('duck: the canal gets faster, but only up to a point', () => {
  assert.ok(speedAt(700) > speedAt(0));
  assert.ok(speedAt(1400) > speedAt(700));
  assert.equal(speedAt(50_000), speedAt(1400));
});

test('duck: fireflies never lie in an obstacle that ends the run', () => {
  for (const r of canals.flat())
    for (const p of r.pickups)
      for (const o of r.obstacles)
        if (o.lane === p.lane && p.at >= o.at && p.at <= o.at + o.len)
          assert.ok(clears(o.kind, p.up, false), `${p.kind} in a ${o.kind} at ${p.at} m`);
});
