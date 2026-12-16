import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Ballot } from '../server/kit/ballot.ts';

const duel = (voters = ['c', 'd']) => {
  const b = new Ballot(() => voters);
  b.open([{ authors: ['a'] }, { authors: ['b'] }, { authors: ['e'], empty: true }]);
  return b;
};

test('ballot: one vote per voter, only for answers that stand', () => {
  const b = duel(['a', 'c', 'd']);
  assert.equal(b.cast('c', 0), true);
  assert.equal(b.cast('c', 1), false, 'once');
  assert.equal(b.cast('a', 0), false, 'not for the own answer');
  assert.equal(b.cast('d', 2), false, 'no answer came');
  assert.equal(b.cast('x', 0), false, 'no voter');
  for (const id of [null, '0', 0.5, -1, 9, undefined, {}]) assert.equal(b.cast('d', id), false);
  assert.deepEqual(b.votersOf(0), ['c']);
  assert.deepEqual([...b.byAuthor()], [['c', 'a']]);
  assert.deepEqual(b.phoneView('a'), { mine: 0, canVote: true, vote: null });
  assert.deepEqual(b.phoneView('c'), { mine: -1, canVote: true, vote: 0 });
  assert.deepEqual(b.phoneView('b'), { mine: 1, canVote: false, vote: null });
});

test('ballot: the audience votes apart', () => {
  const b = duel();
  assert.equal(b.cast('guest', 1, true), true);
  assert.equal(b.cast('guest', 1, true), false);
  assert.equal(b.audienceOf(1), 1);
  assert.deepEqual(b.hostView(), { voters: ['c', 'd'], done: [], audience: 1 });
  assert.deepEqual(b.phoneView(null), { mine: -1, canVote: true, vote: null });
});

test('ballot: a censored answer loses its votes, the voters vote again', () => {
  const b = duel();
  b.cast('c', 0);
  b.cast('guest', 0, true);
  assert.equal(b.censor('0'), false);
  assert.equal(b.censor(7), false);
  assert.equal(b.censor(0), true);
  assert.equal(b.censor(0), false, 'once');
  assert.equal(b.has('c'), false);
  assert.equal(b.audienceOf(0), 0);
  assert.equal(b.cast('c', 0), false);
  assert.equal(b.cast('c', 1), true);
  b.open([{ authors: ['a'] }]);
  assert.equal(b.has('c'), false, 'a new vote');
  assert.equal(b.stands(0), true);
});
