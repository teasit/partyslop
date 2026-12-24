// The shop's list on the phone (client/js/player/shop-filter.ts): what its filters show, in which order.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  filtersOn,
  noFilter,
  priceSteps,
  shopItems,
  type Filter,
  type Listed,
  type Show,
} from '../client/js/player/shop-filter.ts';

const item = (id: string, price: number, more: Partial<Listed> = {}) =>
  ({
    id,
    slot: 'hat',
    name: id,
    price,
    kind: price ? 'gold' : 'free',
    owned: !price,
    hidden: false,
    lock: price ? { reason: 'price', price } : null,
    unlock: null,
    ...more,
  }) as Listed;
const items = [
  item('secret', 0, {
    kind: 'achievement',
    hidden: true,
    name: '',
    lock: { reason: 'achievement' },
  }),
  item('dear', 500, { tier: 'legendary' }),
  item('his', 30, { gender: 'male' }),
  item('hers', 100, { gender: 'female', tier: 'rare' }),
  item('bought', 30, { owned: true, lock: null }),
  item('boots', 30, { slot: 'boots' }),
];
const list = (
  { show = 'all', worn, ...f }: Partial<Filter> & { show?: Show; worn?: string } = {},
  first: string[] = ['bought'],
) =>
  shopItems(
    { items, gold: 100, equip: { hat: worn } },
    { slot: 'hat', show, filter: { ...noFilter(), ...f }, first: new Set(first) },
  ).map((it) => it.id);

test('shop list: one slot, the own things first, the secret ones last', () => {
  assert.deepEqual(list(), ['bought', 'dear', 'his', 'hers', 'secret']);
  // bought just now: it stays where it is
  assert.deepEqual(list({}, []), ['dear', 'his', 'hers', 'bought', 'secret']);
  assert.deepEqual(list({ sort: 'price' }), ['his', 'bought', 'hers', 'dear', 'secret']);
  assert.deepEqual(list({ sort: 'name' }), ['bought', 'dear', 'hers', 'his', 'secret']);
});

test('shop list: mine, and what the gold buys', () => {
  assert.deepEqual(list({ show: 'mine' }), ['bought']);
  assert.deepEqual(list({ show: 'buy' }), ['his', 'hers']);
});

test('shop list: the filters – what is worn always stays', () => {
  assert.deepEqual(list({ groups: ['female'] }), ['hers']);
  assert.deepEqual(list({ groups: ['female'], worn: 'bought' }), ['bought', 'hers']);
  // a secret tells neither its price nor how rare it is
  assert.deepEqual(list({ price: 100 }), ['bought', 'his', 'hers']);
  assert.deepEqual(list({ tiers: ['normal', 'legendary'] }), ['bought', 'dear', 'his']);
  assert.equal(filtersOn(noFilter()), 0);
  assert.equal(filtersOn({ ...noFilter(), groups: ['male', 'any'], price: 30, sort: 'name' }), 2);
});

test('shop list: the price steps follow the prices of the shop', () => {
  assert.deepEqual(priceSteps(items), [30, 100]);
  assert.deepEqual(priceSteps([]), []);
  assert.deepEqual(priceSteps([1, 2, 3, 4, 5, 6].map((n) => item(`i${n}`, n))), [1, 3, 5]);
});
