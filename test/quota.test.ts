// The monthly limit of a paid web service (server/kit/quota.ts), and Street View in Kartenraten with it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { monthIn, quotaState, setQuotaLimit, takeQuota } from '../server/kit/quota.ts';
import type { Config } from '../server/config.ts';
import { adminReq, schemaOf, setupTable, startServer, type Msg } from './helpers.ts';

const Q = {
  service: 'Test',
  env: 'TEST_LIMIT',
  configured: () => true,
  limit: () => 2,
  timeZone: 'America/Los_Angeles',
};
const config = {} as Config;

test('quota: counts up to the limit, a new month begins at the service’s midnight', () => {
  const dec = Date.UTC(2027, 0, 1, 7, 59); // 23:59 on New Year's Eve in California
  const jan = Date.UTC(2027, 0, 1, 8, 0);
  assert.equal(monthIn(Q.timeZone, dec), '2026-12');
  assert.equal(monthIn(Q.timeZone, jan), '2027-01');
  const data = {};
  assert.deepEqual(
    [1, 2, 3].map(() => takeQuota(data, Q, config, dec)),
    [true, true, false],
  );
  assert.equal(quotaState(data, Q, config, dec).used, 2, 'a refused use is not counted');
  assert.equal(takeQuota(data, Q, config, jan), true);
  const s = quotaState(data, Q, config, jan);
  assert.equal(s.used, 1);
  assert.deepEqual(s.before, [{ month: '2026-12', used: 2 }]);
});

test('quota: the limit of the admin page, 0 is none, null the default', () => {
  const data = {};
  for (const bad of [-1, 1.5, '5', NaN, undefined, {}, 1e12])
    assert.equal(setQuotaLimit(data, bad), false);
  assert.equal(quotaState(data, Q, config).own, false);
  assert.equal(setQuotaLimit(data, 1), true);
  assert.equal(takeQuota(data, Q, config), true);
  assert.equal(takeQuota(data, Q, config), false);
  assert.equal(setQuotaLimit(data, 0), true);
  assert.equal(takeQuota(data, Q, config), true);
  assert.equal(quotaState(data, Q, config).reached, false);
  assert.equal(setQuotaLimit(data, null), true);
  assert.equal(quotaState(data, Q, config).limit, 2);
  assert.equal(quotaState(data, Q, config).reached, true);
});

test('kartenraten: a page gets the key once it is counted, none at the limit', async () => {
  const srv = await startServer({ env: { GOOGLE_MAPS_KEY: 'test-key', GOOGLE_MAPS_LIMIT: '2' } });
  try {
    const quota = async () =>
      (await adminReq(srv, 'GET', '/api/admin/overview')).json.quotas.find(
        (q: Msg) => q.id === 'geo',
      );
    assert.equal((await quota()).limit, 2);
    const { host, phones } = await setupTable(srv, ['Eins', 'Zwei']);
    const start = async () => {
      host.send({ t: 'start', gameId: 'geo', settings: { rounds: 1, mode: 'street' } });
      const { mode } = await host.game('intro');
      host.send({ t: 'next' });
      const g = await host.game('guess');
      return { mode, g };
    };
    const { g } = await start();
    assert.ok(g.street);
    assert.ok(!JSON.stringify(g).includes('test-key'), 'the view does not hold the key');

    const ask = (page: unknown) => ({ t: 'game', a: 'sync', page });
    const answer = (ws: Msg, page: string) =>
      ws.event((d: Msg) => d.e === 'key' && d.page === page).then((d: Msg) => d.apiKey);
    host.send(ask('tv-page-1'));
    assert.equal(await answer(host, 'tv-page-1'), 'test-key');
    host.send(ask('tv-page-1')); // the answer was lost: counted once
    assert.equal(await answer(host, 'tv-page-1'), 'test-key');
    assert.equal((await quota()).used, 1);
    phones[0].ws.send(ask(7)); // no page id: no answer, not counted
    phones[0].ws.send(ask('phone-page-1'));
    assert.equal(await answer(phones[0].ws, 'phone-page-1'), 'test-key');
    phones[1].ws.send(ask('phone-page-2'));
    assert.equal(await answer(phones[1].ws, 'phone-page-2'), null, 'the limit is reached');
    const q = await quota();
    assert.equal(q.used, 2);
    assert.equal(q.reached, true);

    // the next game: no Street View on offer, the places are named
    host.send({ t: 'abort' });
    let schema = await schemaOf(host, 'geo');
    assert.ok(!schema.some((f) => f.key === 'mode'));
    assert.ok(schema.some((f) => f.key === 'streetPaused'));
    const next = await start();
    assert.equal(next.mode, 'name');
    assert.ok(next.g.name);

    // a higher limit on the admin page, valid at once
    host.send({ t: 'abort' });
    const put = (limit: unknown) => adminReq(srv, 'PUT', '/api/admin/quotas/geo', { limit });
    assert.equal((await put('viel')).status, 400);
    assert.equal((await adminReq(srv, 'PUT', '/api/admin/quotas/quiz', { limit: 1 })).status, 404);
    assert.equal((await put(10)).status, 200);
    schema = await schemaOf(host, 'geo');
    assert.ok(schema.some((f) => f.key === 'mode'));
    assert.equal((await put(null)).status, 200);
    assert.equal((await quota()).limit, 2);

    for (const p of phones) p.ws.close();
    host.close();
  } finally {
    await srv.stop();
  }
});
