import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, setupTable } from './helpers.ts';
import {
  dealProducts,
  isLoser,
  isWinner,
  loadProducts,
  type TsProduct,
} from '../server/games/tretstart/products.ts';
import { DEAL_CAP, FOUNDER_CUT, START_CASH, maxStake } from '../shared/games/tretstart.ts';

test('tretstart: every built-in product is valid and sourced', () => {
  const all = loadProducts('de');
  assert.ok(all.length >= 50, 'at least 50 products');
  for (const p of all) {
    assert.deepEqual(p.errors, [], p.id);
    for (const f of p.facts)
      assert.ok(f.source === 'calc' || p.sources[f.source], `${p.id}: ${f.value} has a source`);
  }
  assert.ok(all.some(isWinner) && all.some(isLoser), 'winners and losers');
  const names = all.map((p) => p.name);
  assert.equal(new Set(names).size, names.length, 'fictional names are unique');
  // no show names anywhere in the text players see (source titles included; URLs may)
  for (const p of all) {
    const { sources, ...rest } = p;
    const text = JSON.stringify([rest, Object.values(sources).map((s) => s.title)]);
    assert.ok(!/shark tank|höhle der löwen|dragons' den/i.test(text), `${p.id}: no show name`);
  }
  // the deck itself never names the real company
  for (const p of all) {
    const basis = p.reveal.basis.replace(/ \(.*\)$/, '').toLowerCase();
    assert.ok(
      !JSON.stringify(p.slides).toLowerCase().includes(basis),
      `${p.id}: slides don't name ${basis}`,
    );
  }
});

test('tretstart: deals contain a winner, and a loser from three players on', () => {
  const all = loadProducts('de').filter((p) => !p.errors.length);
  const track = { addPool() {}, isUsed: () => false } as never;
  for (let n = 2; n <= 10; n++)
    for (let i = 0; i < 40; i++) {
      const deal = dealProducts(all, n, track);
      assert.equal(deal.length, n);
      assert.equal(new Set(deal).size, n, 'no product twice');
      assert.ok(deal.some(isWinner), `winner with ${n}`);
      if (n >= 3) assert.ok(deal.some(isLoser), `loser with ${n}`);
      assert.ok(deal.filter(isLoser).length <= Math.ceil(n / 2), `not too many losers with ${n}`);
    }
});

test('tretstart: the stake cap', () => {
  assert.equal(maxStake(START_CASH), START_CASH * DEAL_CAP);
  assert.equal(maxStake(15_000), 10_000, 'rounded down to the step');
});

// ------------------------------------------------------------------ over the wire

let srv: any;
before(async () => {
  srv = await startServer();
});
after(() => srv?.stop());

test(
  'tretstart: pitch, invest, reveal, founder bonus at the end',
  { timeout: 60_000 },
  async () => {
    const { host, phones, by } = await setupTable(srv, ['Ta', 'Tb', 'Tc']);
    host.send({
      t: 'start',
      gameId: 'tretstart',
      settings: { pitchTime: 60, investTime: 15, prepTime: 30, realNames: true },
    });
    const intro = await host.game('intro');
    assert.equal(intro.order.length, 3);
    host.send({ t: 'next' });

    await host.game('prep');
    for (const ph of phones) {
      const v = await ph.ws.game('prep');
      assert.ok(v.deck.slides.length >= 6, 'every player sees their own deck');
      assert.ok(!JSON.stringify(v).includes('"reveal"'), 'no outcome on the phone');
      ph.ws.send({ t: 'game', a: 'ready' });
    }

    const invested = new Map<string, number>();
    const raised: number[] = [];
    for (let i = 0; i < 3; i++) {
      const pv = await host.game('pitch', (v) => v.key === `pitch${i}`, 8000);
      assert.ok(!('reveal' in pv) && !('tier' in pv), 'no outcome during the pitch');
      const presenter = by(pv.presenter);
      const others = phones.filter((p) => p !== presenter);
      // only the presenter turns the slides
      others[0].ws.send({ t: 'game', a: 'slide', i: 3 });
      presenter.ws.send({ t: 'game', a: 'slide', i: 1 });
      const moved = await host.game('pitch', (v) => v.key === `pitch${i}` && v.index === 1);
      assert.equal(moved.index, 1);
      presenter.ws.send({ t: 'game', a: 'end' });

      await host.game('invest', (v) => v.key === `invest${i}`);
      assert.equal(
        (await presenter.ws.game('pitched', (v) => v.key === `pitched${i}`)).screen,
        'pitched',
      );
      presenter.ws.send({ t: 'game', a: 'invest', amount: 100_000 }); // ignored
      const [a, b] = others;
      const va = await a.ws.game('invest', (v) => v.key === `invest${i}`);
      a.ws.send({ t: 'game', a: 'invest', amount: va.max + 10_000 }); // over the cap: ignored
      a.ws.send({ t: 'game', a: 'invest', amount: 100_000 });
      b.ws.send({ t: 'game', a: 'invest', amount: 0 });
      const r = await host.game('raised', (v) => v.key === `raised${i}`);
      assert.equal(r.raised, 100_000, 'only the valid stake counts');
      raised.push(r.raised);
      invested.set(a.pid, (invested.get(a.pid) ?? 0) + 100_000);
      const ra = await a.ws.game('raised', (v) => v.key === `raised${i}`);
      assert.equal(ra.cash, START_CASH - invested.get(a.pid)!, 'cash goes down right away');
      const rp = await presenter.ws.game('raised', (v) => v.key === `raised${i}`);
      assert.equal(rp.cash, START_CASH - (invested.get(presenter.pid) ?? 0), 'no bonus yet');
      host.send({ t: 'next' });
    }

    const returns = new Map<string, number>();
    const bonus = new Map<string, number>();
    for (let i = 0; i < 3; i++) {
      const rv = await host.game('reveal', (v) => v.key === `reveal${i}`);
      assert.ok(rv.reveal.basis && rv.reveal.sources.length, 'real name with sources');
      assert.equal(rv.bonus, Math.round(rv.raised * FOUNDER_CUT));
      for (const s of rv.stakes) {
        assert.equal(s.back, Math.round(s.amount * rv.tier.multiplier));
        returns.set(s.pid, (returns.get(s.pid) ?? 0) + s.back);
      }
      bonus.set(rv.presenter, rv.bonus);
      // every phone gets the TV's reveal: the story and everybody's stakes (no TV needed)
      const pr = await phones[0].ws.game('reveal', (v) => v.key === `reveal${i}`);
      assert.deepEqual(pr.reveal, rv.reveal);
      assert.deepEqual(pr.stakes, rv.stakes);
      assert.equal(pr.presenter, rv.presenter);
      host.send({ t: 'next' });
    }

    const fin = await host.game('final');
    for (const row of fin.rows) {
      assert.equal(row.cash, START_CASH - (invested.get(row.pid) ?? 0));
      assert.equal(row.returns, returns.get(row.pid) ?? 0);
      assert.equal(row.bonus, bonus.get(row.pid) ?? 0);
      assert.equal(row.total, row.cash + row.returns + row.bonus);
    }
    const totals = fin.rows.map((r: any) => r.total);
    assert.deepEqual(
      totals,
      [...totals].sort((x: number, y: number) => y - x),
      'sorted by total',
    );
    host.send({ t: 'next' });
    await host.wait((m) => m.t === 'view' && m.view?.screen === 'podium', 8000, 'podium');

    for (const ph of phones) ph.ws.close();
    host.close();
  },
);

test('tretstart: the real names stay hidden when switched off', { timeout: 30_000 }, async () => {
  const { host, phones, by } = await setupTable(srv, ['Ua', 'Ub']);
  host.send({
    t: 'start',
    gameId: 'tretstart',
    settings: { pitchTime: 60, investTime: 15, prepTime: 30, realNames: false },
  });
  await host.game('intro');
  host.send({ t: 'next' });
  for (const ph of phones) ph.ws.send({ t: 'game', a: 'ready' });
  for (let i = 0; i < 2; i++) {
    const pv = await host.game('pitch', (v) => v.key === `pitch${i}`, 8000);
    by(pv.presenter).ws.send({ t: 'game', a: 'end' });
    await host.game('invest', (v) => v.key === `invest${i}`);
    for (const ph of phones) ph.ws.send({ t: 'game', a: 'invest', amount: 0 });
    await host.game('raised', (v) => v.key === `raised${i}`);
    host.send({ t: 'next' });
  }
  const rv = await host.game('reveal', (v) => v.key === 'reveal0');
  assert.equal(rv.reveal.basis, null);
  assert.deepEqual(rv.reveal.sources, []);
  // the phones neither: no real names without the setting
  const pr = await phones[0].ws.game('reveal', (v) => v.key === 'reveal0');
  assert.equal(pr.reveal.basis, null);
  assert.deepEqual(pr.reveal.sources, []);
  host.send({ t: 'abort' });
  for (const ph of phones) ph.ws.close();
  host.close();
});
