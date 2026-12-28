// 🌐 Kartenraten in Street View mode: what the server tells whom, and the panorama on TV and phone –
// with a stand-in for the Google Maps JavaScript API (the tests never load anything from Google).
// test-impact: browser
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { Page } from 'playwright-core';
import {
  adminReq,
  hostCookie,
  schemaOf,
  setupTable,
  startServer,
  type Client,
  type Msg,
} from './helpers.ts';
import { skip, useBrowser } from './browser-kit.ts';

const b = useBrowser({ GOOGLE_MAPS_KEY: 'test-key' });

/** Three places; Google "has" no panorama of Nirgendwo. */
function places(dir: string, names: string[]) {
  const all: Record<string, string> = {
    Berlin: 'Berlin | 52.52 | 13.405',
    Hamburg: 'Hamburg | 53.551 | 9.994',
    Nirgendwo: 'Nirgendwo | 50 | 10',
  };
  fs.mkdirSync(path.join(dir, 'content', 'kartenraten'), { recursive: true });
  const id = names.join('-').toLowerCase();
  fs.writeFileSync(
    path.join(dir, 'content', 'kartenraten', `${id}.txt`),
    `@titel: ${id}\n@karte: de\n${names.map((n) => all[n]).join('\n')}\n`,
  );
  return id;
}

async function start(host: Client, title: string, rounds = 1, mode = 'street') {
  const schema = await schemaOf(host, 'geo');
  const set = schema.find((f) => f.key === 'sets').options.find((o: Msg) => o.label === title);
  host.send({
    t: 'start',
    gameId: 'geo',
    settings: { rounds, guessTime: 60, mode, sets: [set.value] },
  });
  assert.equal((await host.game('intro')).mode, mode);
  host.send({ t: 'next' });
}

/** The Google Maps JavaScript API as far as the game uses it. */
const GOOGLE = `
window.panoramas = [];
window.google = { maps: { importLibrary: async () => ({
  StreetViewService: class {
    async getPanorama({ location }) {
      if (location.lat === 50) throw Object.assign(new Error('none'), { code: 'ZERO_RESULTS' });
      return { data: { location: { pano: 'pano-' + location.lat } } };
    }
  },
  StreetViewPanorama: class {
    constructor(el, o) {
      this.el = el; this.o = o; this.pov = { heading: 0, pitch: 0 };
      el.style.background = 'linear-gradient(#7ec0ee 50%, #777 50%)';
      window.panoramas.push(this);
    }
    setPano(id) { this.el.dataset.pano = id; }
    getPov() { return this.pov; }
    setPov(p) { this.pov = p; }
    setZoom() {}
  },
}) } };
window.ppMapsReady();
`;
const withGoogle = (urls: string[]) => (page: Page) =>
  page.route('https://maps.googleapis.com/**', (r) => {
    urls.push(r.request().url());
    return r.fulfill({ contentType: 'text/javascript', body: GOOGLE });
  });

test('kartenraten: without a Google key there is no Street View mode', async () => {
  const srv = await startServer({ env: { GOOGLE_MAPS_KEY: '' } });
  try {
    const { host, phones } = await setupTable(srv, ['Ohne']);
    const schema = await schemaOf(host, 'geo');
    assert.equal(
      schema.find((f) => f.key === 'mode'),
      undefined,
    );
    host.send({
      t: 'start',
      gameId: 'geo',
      settings: { rounds: 1, guessTime: 30, mode: 'street' },
    });
    assert.equal((await host.game('intro')).mode, 'name');
    host.send({ t: 'next' });
    const g = await host.game('guess');
    assert.ok(g.name);
    assert.equal(g.street, null);
    for (const p of phones) p.ws.close();
    host.close();
  } finally {
    await srv.stop();
  }
});

test('kartenraten: Street View – the name stays secret, devices without a picture', async () => {
  const srv = await startServer({ env: { GOOGLE_MAPS_KEY: 'test-key' } });
  try {
    const title = places(srv.tmp, ['Berlin', 'Hamburg']);
    const { host, phones } = await setupTable(srv, ['Blind', 'Seher']);
    await start(host, title);
    const g = await host.game('guess');
    assert.equal(g.name, null);
    assert.ok(g.street);
    const [blind, seer] = phones;
    const p = await seer.ws.game('guess');
    assert.equal(p.name, null);
    assert.deepEqual(p.street, g.street);

    // one phone alone can't show it: only this phone gets the name
    const nostreet = { t: 'game', a: 'nostreet', key: g.key };
    blind.ws.send({ ...nostreet, key: 'q9', why: 'none' }); // another question: ignored
    blind.ws.send({ ...nostreet, why: 'error' });
    const named = await blind.ws.game('guess', (d) => d.name);
    assert.equal(named.street, null);
    assert.equal((await seer.ws.game('guess')).name, null);

    // the TV finds no panorama: the spare place, a new question
    host.send({ ...nostreet, why: 'none' });
    const g2 = await host.game('guess', (d) => d.key !== g.key);
    assert.equal(g2.name, null);
    assert.equal(g2.round, 1);
    assert.notEqual(g2.street.lat, g.street.lat);
    const again = await blind.ws.game('guess', (d) => d.key === g2.key);
    assert.equal(again.name, null, 'the new question is secret again');

    // … and no spare is left: the name for everybody
    host.send({ ...nostreet, key: g2.key, why: 'none' });
    const g3 = await host.game('guess', (d) => d.name);
    assert.equal(g3.street, null);
    assert.equal(g3.key, g2.key);
    assert.equal((await seer.ws.game('guess', (d) => d.name)).name, g3.name);
    for (const ph of phones) ph.ws.close();
    host.close();
  } finally {
    await srv.stop();
  }
});

test('kartenraten: mixed – Street View and names in turns', async () => {
  const srv = await startServer({ env: { GOOGLE_MAPS_KEY: 'test-key' } });
  try {
    const title = places(srv.tmp, ['Berlin', 'Hamburg', 'Nirgendwo']);
    const { host, phones } = await setupTable(srv, ['Mix']);
    await start(host, title, 3, 'mixed');
    for (let round = 1; round <= 3; round++) {
      const street = round % 2 === 1;
      const g = await host.game('guess', (d) => d.round === round);
      const p = await phones[0].ws.game('guess', (d) => d.round === round);
      for (const v of [g, p]) {
        assert.equal(!!v.street, street, `round ${round}: Street View`);
        assert.equal(!!v.name, !street, `round ${round}: the name`);
      }
      for (const screen of ['reveal', 'scores']) {
        host.send({ t: 'next' });
        await host.game(screen);
      }
      host.send({ t: 'next' });
    }
    phones[0].ws.close();
    host.close();
  } finally {
    await srv.stop();
  }
});

test(
  'browser: kartenraten in Street View – TV and phone, one panorama each for all rounds',
  { skip },
  async () => {
    const title = places(b.srv.tmp, ['Berlin', 'Hamburg', 'Nirgendwo']);
    const { host, phones, room } = await setupTable(b.srv, ['Umseher']);
    const tvUrls: string[] = [];
    const phoneUrls: string[] = [];
    const { cookie } = await hostCookie(b.srv);
    const tv = await b.open(`/tv/${room.code}`, cookie, withGoogle(tvUrls));
    const phone = await b.open(`/${room.code}`, phones[0].cookie, async (page) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await withGoogle(phoneUrls)(page);
    });
    const panoOf = (page: Page) =>
      page.evaluate<string>(`document.querySelector('.geo-street-view')?.dataset.pano`);
    try {
      await start(host, title, 2);
      for (let round = 1; round <= 2; round++) {
        await tv.page.waitForSelector('.geo-street-view.on', { timeout: 15_000 });
        // the TV may swap Nirgendwo first: the question that has a panorama
        const look = phone.page.locator('.geo-look');
        await look.waitFor({ timeout: 10_000 });
        await tv.page.waitForTimeout(500);
        assert.equal(phoneUrls.length, round - 1 ? 1 : 0, 'the phone loads it when it is opened');
        await look.click();
        await phone.page.waitForSelector('.looking .geo-street-view.on', { timeout: 10_000 });
        assert.equal(await panoOf(phone.page), await panoOf(tv.page), 'the same spot');
        if (process.env.PP_SHOT && round === 1) {
          await tv.page.screenshot({ path: `${process.env.PP_SHOT}.tv.png` });
          await phone.page.screenshot({ path: `${process.env.PP_SHOT}.phone.png` });
        }
        // back to the map: the pin
        await look.click();
        const map = (await phone.page.locator('.geo-map-wrap').boundingBox())!;
        await phone.page.mouse.click(map.x + map.width / 2, map.y + map.height / 2);
        if (process.env.PP_SHOT && round === 1)
          await phone.page.screenshot({ path: `${process.env.PP_SHOT}.map.png` });
        await phone.page.locator('.geo-confirm').click();
        const r = await host.game('reveal', (d) => d.round === round, 10_000);
        assert.notEqual(r.name, 'Nirgendwo');
        assert.equal(r.results.length, 1);
        if (round === 2) break;
        host.send({ t: 'next' });
        await host.game('scores');
        host.send({ t: 'next' });
      }
      for (const [page, urls] of [
        [tv.page, tvUrls],
        [phone.page, phoneUrls],
      ] as const) {
        assert.equal(urls.length, 1);
        assert.equal(new URL(urls[0]).searchParams.get('key'), 'test-key');
        // Google bills each panorama object
        assert.equal(await page.evaluate<number>('window.panoramas.length'), 1);
        const o = await page.evaluate<Msg>('window.panoramas[0].o');
        assert.equal(o.addressControl, false);
        assert.equal(o.showRoadLabels, false);
      }
      const { quotas } = (await adminReq(b.srv, 'GET', '/api/admin/overview')).json;
      assert.equal(quotas.find((q: Msg) => q.id === 'geo').used, 2, 'one TV and one phone');
      assert.deepEqual([...tv.errors, ...phone.errors], []);
    } finally {
      await tv.close();
      await phone.close();
      for (const p of phones) p.ws.close();
      host.close();
    }
  },
);
