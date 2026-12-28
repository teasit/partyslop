// A team buys something together (shared/kit/pool.ts): the shares and the vote.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { poolShares, tally } from '../shared/kit/pool.ts';
import { rng } from '../shared/rng.ts';

test('shares: always the whole price, nobody pays more than they have', () => {
  assert.deepEqual(poolShares([500, 500], 600), [300, 300]);
  assert.equal(poolShares([100, 100], 600), null, 'too poor');
  const rnd = rng(5);
  for (let i = 0; i < 300; i++) {
    const gold = Array.from({ length: 1 + Math.floor(rnd() * 5) }, () => Math.floor(rnd() * 300));
    const sum = gold.reduce((a, b) => a + b, 0);
    const price = 1 + Math.floor(rnd() * 500);
    const pay = poolShares(gold, price);
    assert.equal(pay === null, sum < price);
    if (!pay) continue;
    assert.ok(Math.abs(pay.reduce((a, b) => a + b, 0) - price) < 0.1, `${gold} for ${price}`);
    assert.ok(pay.every((p, k) => p <= gold[k] + 0.01));
    // whoever can pay an equal share pays at least that
    assert.ok(pay.every((p, k) => p >= Math.min(gold[k], price / gold.length) - 0.01));
  }
});

test('the vote: open until all voted or time is up, silence is a yes, a tie a no', () => {
  const team = ['a', 'b', 'c', 'd'];
  assert.equal(tally(team, { a: true, b: true, c: true }, false), 'open');
  assert.equal(tally(team, { a: true, b: false }, true), 'yes');
  assert.equal(tally(team, { a: true, b: false, c: false }, true), 'no');
  assert.equal(tally(['a', 'b'], { a: true, b: false }, false), 'no');
  // votes of others don't count
  assert.equal(tally(['a'], { a: true, x: false, y: false }, false), 'yes');
});
