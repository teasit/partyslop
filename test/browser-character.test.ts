// 🌐 The player's look: the character in the profile editor (male, female or none – the default look
// and what the shop shows first), the shop (its slots, filters, trying on, buying) and the album of
// achievements with the title.
// test-impact: browser
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { Page } from 'playwright-core';
import { newDevice, openHost, req } from './helpers.ts';
import { skip, useBrowser } from './browser-kit.ts';

const b = useBrowser();
/** SHOTS=<folder>: keeps pictures of the steps, to look at. */
const shots = process.env.SHOTS;

/** A lobby and a player's page in it, in a window of this size (a phone, or a PC with a mouse). */
async function player(name: string, width: number, height: number, phone = true) {
  const host = await openHost(b.srv);
  const { code } = await host.wait((m) => m.t === 'room');
  const cookie = await newDevice(b.srv, code);
  await req('POST', `${b.srv.P}/api/profiles`, { cookie, body: { name } });
  const ctx = await b.browser.newContext({
    viewport: { width, height },
    hasTouch: phone,
    isMobile: phone,
  });
  const [key, value] = cookie.split('=');
  await ctx.addCookies([{ name: key, value, url: b.srv.P }]);
  const { page, errors } = await b.openIn(ctx, `/${code}`);
  return {
    host,
    code,
    cookie,
    page,
    errors,
    shot: async (n: string) => {
      if (!shots) return;
      fs.mkdirSync(shots, { recursive: true });
      await page.screenshot({ path: `${shots}/${n}.png` });
    },
    close: async () => {
      await ctx.close();
      host.ws.close();
    },
  };
}

const fits = async (page: Page, what: string) =>
  assert.ok(
    await page.evaluate<boolean>(
      `document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.p-page, .p-page *')].every((e) => e.closest('.shop-closeup, .shop-figure') || e.getBoundingClientRect().right <= innerWidth + 1)`,
    ),
    what,
  );
/** the names of the items on show */
const offered = (page: Page) =>
  page
    .locator('.shop-tile[data-item]')
    .evaluateAll((els) => els.map((e) => e.getAttribute('title')));
const pressed = (page: Page, sel: string) =>
  page.locator(sel).evaluateAll((els) => els.map((e) => e.getAttribute('aria-pressed') === 'true'));

test('browser: the character changes the avatar and filters the shop', { skip }, async () => {
  const p = await player('Toni', 360, 740);
  const { page, host } = p;
  try {
    const openShop = async () => {
      await page.click('.sheet .shop-btn');
      await page.waitForSelector('.shop-tile canvas', { timeout: 10_000 });
    };
    /** opens the filter: which groups are on; `flip` switches one on or off */
    const groups = async (flip?: number) => {
      await page.click('.shop-filter');
      const chips = page.locator('.shop-filter-row').first().locator('.shop-chip');
      if (flip !== undefined) await chips.nth(flip).click();
      const on = await pressed(page, '.shop-filter-row:nth-of-type(2) .shop-chip');
      await page.keyboard.press('Escape');
      await page.locator('.p-page-sheet').waitFor({ state: 'detached' });
      return on;
    };
    const face = () =>
      page.evaluate<string>(
        `document.querySelector('.editor-preview-box canvas').toDataURL('image/png')`,
      );
    /** the character, saved in the editor (back in the lobby, then the profile again) */
    const become = async (n: number, gender: string) => {
      await page.click('.sheet-head .btn.block');
      const character = page.locator('.characters .btn');
      await character.nth(n).click();
      const now = await face();
      await page.locator('.editor-actions .btn.yellow').click();
      await host.wait(
        (m) => m.t === 'room' && m.players.some((x: any) => x.gender === gender),
        5000,
        'the character is saved',
      );
      await page.click('button.profile-btn');
      return now;
    };

    // nobody picked: everything is on show
    await page.click('button.profile-btn');
    await page.click('.sheet-head .btn.block');
    await page.waitForSelector('.characters .btn');
    assert.deepEqual(await pressed(page, '.characters .btn'), [false, false, true]);
    assert.equal(await page.locator('.shop-tile').count(), 0, 'the shop is a page of its own');
    const neutral = await face();
    await page.locator('.editor-actions .btn.ghost').click();
    await page.click('button.profile-btn');
    await openShop();
    assert.deepEqual(await groups(), [true, true, true]);
    const all = await offered(page);
    assert.ok(all.includes('Partyhut') && all.includes('Funkel-Tiara'), all.join(', '));
    await p.shot('shop-neutral');
    await page.click('.p-page-head .btn');

    // female: another face, her items and the ones for everybody
    assert.notEqual(await become(1, 'female'), neutral);
    await openShop();
    assert.equal(await page.locator('.shop-filter i').textContent(), '1', 'the filter shows');
    const hers = await offered(page);
    assert.ok(hers.includes('Funkel-Tiara') && hers.includes('Partyhut'), hers.join(', '));
    // only her own
    assert.deepEqual(await groups(2), [false, true, false]);
    const only = await offered(page);
    assert.ok(only.includes('Funkel-Tiara') && !only.includes('Partyhut'), only.join(', '));
    // the last group stays on
    assert.deepEqual(await groups(1), [false, true, false]);
    await page.click('.p-page-head .btn');

    // male: his items (a slot without any says so)
    await become(0, 'male');
    await openShop();
    assert.ok(!(await offered(page)).includes('Funkel-Tiara'));
    assert.deepEqual(await groups(2), [true, false, false]);
    await page.locator('.shop-tiles', { hasText: 'Filter' }).waitFor();
    await fits(page, 'fits a small phone');
    assert.deepEqual(p.errors, []);
  } finally {
    await p.close();
  }
});

test('browser: the shop tries on first, then buys, wears and takes off', { skip }, async () => {
  const p = await player('Kim', 360, 640);
  const { page, host } = p;
  const equip = (hat: string | undefined, what: string) =>
    host.wait(
      (m) => m.t === 'room' && m.players.some((x: any) => x.name === 'Kim' && x.equip?.hat === hat),
      5000,
      what,
    );
  try {
    const shop = (await req('GET', `${b.srv.P}/api/shop`, { cookie: p.cookie })).json;
    const hats = shop.items.filter((x: any) => x.slot === 'hat' && x.kind === 'gold');
    const cheap = hats.find((x: any) => x.price <= shop.gold);
    const dear = hats.find((x: any) => x.price > shop.gold);
    await page.click('button.profile-btn');
    await page.click('.sheet .shop-btn');
    await page.waitForSelector('.shop-tile canvas', { timeout: 10_000 });
    const stage = () =>
      page.evaluate<string>(`document.querySelector('.shop-figure canvas').toDataURL('image/png')`);
    const action = page.locator('.shop-buy .btn');
    const tap = (id: string) => page.click(`.shop-tile[data-item="${id}"]`);
    // the first items are in sight without scrolling, and so is the bar with the button
    const at = (sel: string) =>
      page.evaluate<number>(`document.querySelector('${sel}').getBoundingClientRect().bottom`);
    assert.ok((await at('.shop-tile[data-item]')) < 640 && (await at('.shop-buy')) <= 640);

    // animated items move in the list already (looked at without the breathing)
    const animated = hats.find((x: any) => x.frames > 1);
    await page.evaluate(`(() => {
      const el = document.querySelector('.shop-tile[data-item="${animated.id}"] .avatar');
      el.ppSprite.set({ breathe: false });
      window.__tile = el.querySelector('canvas');
      window.__still = window.__tile.toDataURL();
    })()`);
    await page.waitForFunction(`window.__tile.toDataURL() !== window.__still`, null, {
      timeout: 5000,
    });

    // trying on changes the avatar here, and nothing else
    const bare = await stage();
    await tap(cheap.id);
    assert.notEqual(await stage(), bare);
    await page.locator('.shop-buy', { hasText: cheap.name }).waitFor();
    await p.shot('shop-try');
    const before = (await req('GET', `${b.srv.P}/api/shop`, { cookie: p.cookie })).json;
    assert.deepEqual([before.gold, before.equip], [shop.gold, {}]);
    // too dear: it can be tried on, not bought
    await tap(dear.id);
    assert.equal(await action.isDisabled(), true);

    // bought: it is worn right away
    await tap(cheap.id);
    await action.click();
    await equip(cheap.id, 'the hat is bought and worn');
    await page.waitForSelector(`.shop-tile.worn[data-item="${cheap.id}"] .own`);
    await page.locator('.p-page-count', { hasText: String(shop.gold - cheap.price) }).waitFor();
    await page.locator('.seg button').nth(1).click();
    assert.ok((await offered(page)).includes(cheap.name));
    assert.ok(!(await offered(page)).includes(dear.name));
    await action.click();
    await equip(undefined, 'the hat is taken off');

    // the filter: a cap on the price, reset from inside
    await page.locator('.seg button').nth(0).click();
    const everything = (await offered(page)).length;
    await page.click('.shop-filter');
    await page.locator('.shop-chip', { hasText: 'bis 30' }).first().click();
    await p.shot('shop-filter');
    await page.locator('.p-page-sheet .btn.yellow').click();
    const capped = (await offered(page)).length;
    assert.ok(capped > 0 && capped < everything, `${capped} of ${everything}`);
    await page.click('.shop-filter');
    await page.click('.shop-reset');
    await page.keyboard.press('Escape');
    assert.equal((await offered(page)).length, everything);

    // the tiles around the avatar are the categories
    for (let i = 0; i < shop.slots.length; i++) {
      await page.locator('.shop-slot').nth(i).click();
      await page.waitForSelector('.shop-tile[data-item] canvas');
      await p.shot(`shop-slot-${i}`);
    }
    await fits(page, 'fits a small phone');
    // Escape: back in the profile
    await page.keyboard.press('Escape');
    await page.locator('.p-page').waitFor({ state: 'detached' });
    await page.locator('.sheet-gold', { hasText: String(shop.gold - cheap.price) }).waitFor();
    assert.deepEqual(p.errors, []);
  } finally {
    await p.close();
  }
});

test('browser: the album shows the achievements, one is the title', { skip }, async () => {
  const p = await player('Robin', 360, 640);
  const { page, host } = p;
  try {
    // a finished game: "Frischling" is unlocked
    await page.waitForSelector('.lobby-info', { timeout: 10_000 });
    host.send({ t: 'settings', gameId: 'quiz' });
    const m = await host.wait((m) => m.t === 'settings' && m.gameId === 'quiz');
    const sets = m.schema.find((f: any) => f.key === 'sets').options.map((o: any) => o.value);
    const start = {
      t: 'start',
      gameId: 'quiz',
      settings: { rounds: 1, answerTime: 10, sets },
    } as const;
    host.send(start);
    await host.game('intro');
    host.send({ t: 'next' });
    await host.game('question');
    for (let i = 0; i < 2; i++) host.send({ t: 'next' });
    await host.game('scores', () => true, 8000);
    host.send({ t: 'next' });
    await host.view('podium', 8000);
    host.send({ t: 'lobby' });
    await page.waitForSelector('.lobby-info .lobby-stat', { timeout: 10_000 });

    const { achievements } = (
      await req('GET', `${b.srv.P}/api/profile/details`, { cookie: p.cookie })
    ).json;
    const done = achievements.filter((a: any) => a.unlocked).length;
    await page.click('button.profile-btn');
    await page.locator('.album-btn', { hasText: `${done}/${achievements.length}` }).click();
    await page.waitForSelector('.album-badge');
    assert.equal(await page.locator('.album-badge').count(), achievements.length);
    await p.shot('album');
    await fits(page, 'fits a small phone');

    // an open one tells how to get it, a secret one doesn't
    const card = page.locator('.p-page-sheet');
    await page.locator('.album-badge.open').first().click();
    assert.equal(await card.locator('.btn').count(), 0);
    await page.keyboard.press('Escape');
    await card.waitFor({ state: 'detached' });
    await page.locator('.album-badge.secret').first().click();
    await card.locator('h3', { hasText: '???' }).waitFor();
    await page.keyboard.press('Escape');
    await card.waitFor({ state: 'detached' });

    // the title: worn, seen by everybody, and taken off again
    const title = (key: string | undefined, what: string) =>
      host.wait(
        (m) =>
          m.t === 'room' && m.players.some((x: any) => x.name === 'Robin' && x.title?.key === key),
        5000,
        what,
      );
    await page.click('.album-badge[aria-label="Frischling"]');
    await card.locator('.btn.yellow').waitFor();
    await p.shot('album-card');
    await card.locator('.btn.yellow').click();
    await title('core:first_game', 'the title is worn');
    await page.locator('.album-title', { hasText: 'Frischling' }).waitFor();
    await page.click('.album-title .btn');
    await title(undefined, 'the title is taken off');

    await page.locator('.seg button').nth(1).click();
    assert.equal(await page.locator('.album-badge').count(), done);
    await page.locator('.seg button').nth(2).click();
    assert.equal(await page.locator('.album-badge').count(), achievements.length - done);

    // a game starts: the way back to it
    host.send(start);
    await page.click('.p-page-nudge', { timeout: 10_000 });
    assert.equal(await page.locator('.p-page, .sheet').count(), 0);
    assert.deepEqual(p.errors, []);
  } finally {
    await p.close();
  }
});

test('browser: on a PC the shop and the album take the side panel', { skip }, async () => {
  const p = await player('Alex', 1280, 720, false);
  const { page } = p;
  try {
    await page.click('.topbar .pc-profile');
    for (const [btn, ready] of [
      ['.shop-btn', '.shop-tile canvas'],
      ['.album-btn', '.album-badge'],
    ]) {
      await page.click(`.sheet ${btn}`);
      await page.waitForSelector(ready, { timeout: 10_000 });
      await p.shot(`pc${btn.replace('.', '-')}`);
      const box = (await page.locator('.p-page').boundingBox())!;
      assert.deepEqual([box.x + box.width, box.width, box.height], [1280, 560, 720]);
      await fits(page, 'fits the panel');
      await page.keyboard.press('Escape');
      await page.waitForSelector('.sheet .sheet-head');
      await page.locator('.p-page').waitFor({ state: 'detached' });
    }
    assert.deepEqual(p.errors, []);
  } finally {
    await p.close();
  }
});
