// 🌐 The admin page in a real browser: the menu (one view per section, tabs, the address), "needs
// you", finding a profile – and that nothing is wider than a phone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { skip, useBrowser } from './browser-kit.ts';
import { adminReq } from './helpers.ts';

const b = useBrowser();

async function openAdmin(width: number, height: number, hash = '') {
  const ctx = await b.browser.newContext({ viewport: { width, height } });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${b.srv.H}/${hash}`);
  await page.waitForSelector('.admin-version b', { timeout: 10_000 });
  return { page, errors, close: () => ctx.close() };
}
/** clicks a link of the page and waits until the address (and with it the view) has changed */
async function follow(page: Page, selector: string, href: string) {
  await page.click(selector);
  await page.waitForSelector(`[aria-current][href="${href}"]`, { timeout: 5_000 });
}
/** the open view and tab, as the menu marks them */
const current = (page: Page) =>
  page.evaluate<string[]>(
    `[...document.querySelectorAll('[aria-current]')].filter((a) => a.offsetParent).map((a) => a.getAttribute('href'))`,
  );
const visibleViews = (page: Page) =>
  page.evaluate<string[]>(
    `[...document.querySelectorAll('.admin-view')].filter((v) => v.offsetParent).map((v) => v.dataset.view)`,
  );

test('browser: admin menu – one view at a time, tabs, reload and back', { skip }, async () => {
  const { page, errors, close } = await openAdmin(1280, 800);
  assert.deepEqual(await visibleViews(page), ['lobbies']);
  await follow(page, '[data-section="music"]', '#music');
  assert.deepEqual(await visibleViews(page), ['music']);
  assert.deepEqual(await current(page), ['#music', '#music/status']);
  await follow(page, 'a[href="#music/cookies"].btn', '#music/cookies');
  assert.deepEqual(await current(page), ['#music', '#music/cookies']);
  await page.reload();
  await page.waitForSelector('.admin-version b');
  assert.deepEqual(await current(page), ['#music', '#music/cookies']);
  // the gallery is only loaded once its section is open
  assert.equal(await page.locator('.admin-item').count(), 0);
  await page.click('[data-section="items"]');
  await page.waitForSelector('.admin-item', { timeout: 10_000 });
  await page.goBack();
  await page.waitForSelector('[aria-current][href="#music"]', { timeout: 5_000 });
  assert.deepEqual(await visibleViews(page), ['music']);
  assert.deepEqual(errors, []);
  await close();
});

test('browser: admin "needs you" names the problem and leads to it', { skip }, async () => {
  // the test server has no yt-dlp
  const { page, errors, close } = await openAdmin(1280, 800);
  await follow(page, '.admin-need[href="#music/status"]', '#music');
  assert.deepEqual(await visibleViews(page), ['music']);
  assert.equal(await page.locator('[data-section="music"] .admin-nav-badge').isVisible(), true);
  assert.deepEqual(errors, []);
  await close();
});

test('browser: admin profiles – search, filter, unfold for the buttons', { skip }, async () => {
  for (const name of ['Admina', 'Bertram'])
    await adminReq(b.srv, 'POST', '/api/admin/profiles', { name, pin: '1234' });
  const { page, errors, close } = await openAdmin(1280, 800, '#profiles');
  await page.waitForSelector('.profile-row');
  assert.equal(await page.locator('.profile-row').count(), 2);
  assert.equal(await page.locator('.profile-actions').count(), 0);
  await page.fill('.admin-find input', 'bert');
  assert.deepEqual(await page.locator('.profile-row .pname').allInnerTexts(), ['Bertram\nVIP']);
  await page.click('.profile-head');
  assert.equal(await page.locator('.profile-actions').count(), 1);
  // stays open and found across a poll
  await page.waitForResponse((r) => r.url().endsWith('/api/admin/overview'));
  await page.waitForTimeout(200);
  assert.equal(await page.locator('.profile-actions').count(), 1);
  assert.equal(await page.locator('.profile-row').count(), 1);
  assert.deepEqual(errors, []);
  await close();
});

test('browser: admin on a phone – every view fits, the menu stays in sight', { skip }, async () => {
  const { page, errors, close } = await openAdmin(360, 740);
  const hrefs = await page.evaluate<string[]>(
    `[...document.querySelectorAll('.admin-nav-link, .admin-tabs a')].map((a) => a.getAttribute('href'))`,
  );
  assert.ok(hrefs.length >= 16, hrefs.join());
  for (const href of hrefs) {
    await page.evaluate(`location.hash = ${JSON.stringify(href)}`);
    if (href === '#items') await page.waitForSelector('.admin-item', { timeout: 10_000 });
    await page.waitForTimeout(50);
    const [width, bottom] = await page.evaluate<[number, number]>(
      `[document.documentElement.scrollWidth, document.querySelector('.admin-nav').getBoundingClientRect().bottom]`,
    );
    assert.ok(width <= 360, `${href} is ${width}px wide`);
    assert.equal(bottom, 740, href);
  }
  assert.deepEqual(errors, []);
  await close();
});

test(
  'browser: admin limits – a new limit of Street View, and back to the default',
  { skip },
  async () => {
    const { page, errors, close } = await openAdmin(360, 740, '#quotas');
    const used = page.locator('[data-game="geo"] .admin-quota-used');
    const input = page.locator('[data-game="geo"] input');
    await input.waitFor({ timeout: 5_000 });
    const fallback = await used.textContent();
    assert.match(fallback!, /^0 \/ 5\D?000$/);
    await input.fill('1200');
    await page.locator('[data-game="geo"] button[type=submit]').click();
    await page.waitForFunction(
      `/^0 \\/ 1\\D?200$/.test(document.querySelector('[data-game="geo"] .admin-quota-used').textContent)`,
      null,
      { timeout: 5_000 },
    );
    if (process.env.PP_SHOT) await page.screenshot({ path: `${process.env.PP_SHOT}.quota.png` });
    await page.locator('[data-game="geo"] button[type=button]').click();
    await page.waitForFunction(
      `document.querySelector('[data-game="geo"] .admin-quota-used').textContent === ${JSON.stringify(fallback)}`,
      null,
      { timeout: 5_000 },
    );
    assert.deepEqual(errors, []);
    await close();
  },
);
