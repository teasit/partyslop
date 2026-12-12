// 🌐 The built pages in a real browser (headless Chromium): the bundle, the import map, the hashed
// stylesheets and the lazily imported games load without an error or a failed request.
// Skipped when no Chromium is found (CHROMIUM_PATH, or chromium / google-chrome on the PATH).
// test-impact: every-game (TEST_GAMES=poker,snake limits the previews to those games)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chromium, type Browser, type Page } from 'playwright-core';
import { startServer, hostCookie, sleep, type TestServer } from './helpers.ts';

const CANDIDATES = [
  process.env.CHROMIUM_PATH,
  '/usr/bin/chromium-browser',
  '/usr/bin/chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
].filter(Boolean) as string[];
const executablePath = CANDIDATES.find((p) => fs.existsSync(p));
const skip = executablePath ? false : 'no Chromium found (set CHROMIUM_PATH)';

let srv: TestServer;
let browser: Browser;

before(async () => {
  if (skip) return;
  srv = await startServer();
  browser = await chromium.launch({
    executablePath,
    args: [
      '--use-gl=swiftshader',
      '--enable-unsafe-swiftshader',
      '--autoplay-policy=no-user-gesture-required',
    ],
  });
});
after(async () => {
  await browser?.close();
  await srv?.stop();
});

/** A page that records its errors and failed requests (`prepare`: before it is loaded). */
async function open(url: string, cookie?: string, prepare?: (page: Page) => Promise<unknown>) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  if (cookie) {
    const [name, value] = cookie.split('=');
    await ctx.addCookies([{ name, value, url: srv.P }]);
  }
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/WebSocket|favicon|AudioContext/.test(m.text()))
      errors.push(`console: ${m.text()}`);
  });
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(`HTTP ${r.status()} ${new URL(r.url()).pathname}`);
  });
  page.on('requestfailed', (r) => {
    const f = r.failure()?.errorText || '';
    if (!/ERR_ABORTED/.test(f)) errors.push(`failed ${new URL(r.url()).pathname}: ${f}`);
  });
  await prepare?.(page);
  await page.goto(srv.P + url);
  return { page, errors, close: () => ctx.close() };
}

// (page code as strings: the tests are type-checked without the DOM library)
const scripts = (page: Page): Promise<string[]> =>
  page.evaluate(`performance.getEntriesByType('resource')
    .map((e) => new URL(e.name).pathname)
    .filter((p) => p.endsWith('.js') || p.endsWith('.mjs') || p.endsWith('.css'))`);
const APP_READY = `document.querySelector('#app')?.childElementCount > 0`;

test('browser: the phone page loads from the bundle', { skip }, async () => {
  const { page, errors, close } = await open('/');
  await page.waitForFunction(APP_READY, null, { timeout: 10_000 });
  const loaded = await scripts(page);
  assert.ok(
    loaded.every((p) => p.startsWith('/assets/')),
    `only hashed files: ${loaded.filter((p) => !p.startsWith('/assets/'))}`,
  );
  assert.deepEqual(errors, []);
  await close();
});

test('browser: the TV page of a new lobby loads', { skip }, async () => {
  const { cookie } = await hostCookie(srv);
  const { page, errors, close } = await open('/host/ABCDE', cookie);
  await page.waitForFunction(APP_READY, null, { timeout: 10_000 });
  await sleep(500);
  assert.deepEqual(errors, []);
  await close();
});

/**
 * The page as loaded before an update: its version (ps-version) becomes another than the server's
 * while it is parsed, before its code runs – on the first load only, the refresh keeps the real one.
 * (Not with page.route: Chromium blocks the websocket of a page that did not come from the server.)
 */
const OLDER_PAGE = `if (!sessionStorage.getItem('older')) {
  sessionStorage.setItem('older', '1');
  new MutationObserver((_, obs) => {
    const m = document.querySelector('meta[name="ps-version"]');
    if (m) {
      m.content = 'before-update';
      obs.disconnect();
    }
  }).observe(document, { childList: true, subtree: true });
}`;

test('browser: a page older than the running server asks for a refresh', { skip }, async () => {
  const { cookie } = await hostCookie(srv);
  const { page, errors, close } = await open('/host/ABCDE', cookie, (p) =>
    p.addInitScript(OLDER_PAGE),
  );
  await page.waitForSelector('.update-pending', { timeout: 10_000 });
  assert.match((await page.textContent('.update-pending')) || '', /UPDATE/);
  // the refresh loads the page of the running server: no prompt any more
  await Promise.all([page.waitForEvent('load'), page.click('.update-pending button')]);
  await page.waitForFunction(APP_READY, null, { timeout: 10_000 });
  await sleep(500);
  assert.equal(await page.locator('.update-pending').count(), 0);
  assert.deepEqual(errors, []);
  await close();
});

test(
  'browser: every TV and phone preview of every game with fixtures (lazy game modules)',
  { skip },
  async () => {
    const index = await open('/preview.html');
    await index.page.waitForSelector('html[data-preview]', { timeout: 20_000 });
    type Entry = { id: string; side: 'tv' | 'phone' };
    const listed = await index.page.evaluate<Record<string, Entry[]>>(`window.__previewGames`);
    assert.deepEqual(index.errors, []);
    await index.close();
    assert.ok(Object.keys(listed).length >= 5, Object.keys(listed).join());
    const only = process.env.TEST_GAMES?.split(',').filter(Boolean);
    const urls = Object.entries(listed)
      .filter(([game]) => !only || only.includes(game))
      .flatMap(([game, list]) =>
        list.map(
          (f) =>
            `/preview.html?game=${game}&${f.side === 'tv' ? 'fixture' : 'phone'}=${f.id}&nosettle`,
        ),
      );
    const failed: string[] = [];
    // a few pages at once
    let next = 0;
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        while (next < urls.length) {
          const url = urls[next++];
          const { page, errors, close } = await open(url);
          const state = await page
            .waitForSelector('html[data-preview]', { timeout: 20_000 })
            .then(() => page.evaluate<string>(`document.documentElement.dataset.preview`))
            .catch(() => 'timeout');
          const own = await page.evaluate<string[]>(`window.__previewErrors`).catch(() => []);
          if (state !== 'ready' || errors.length || own.length)
            failed.push(`${url}: ${state} ${[...errors, ...own].join(' | ')}`);
          await close();
        }
      }),
    );
    assert.deepEqual(failed, []);
  },
);

test('browser: a demo game (bots) runs on the demo page', { skip }, async () => {
  const { page, errors, close } = await open('/demo.html?game=quiz');
  await page.waitForFunction(APP_READY, null, { timeout: 10_000 });
  await sleep(1500);
  assert.deepEqual(errors, []);
  await close();
});

test('browser: the admin page loads on the admin port', { skip }, async () => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(`HTTP ${r.status()} ${new URL(r.url()).pathname}`);
  });
  await page.goto(srv.H + '/');
  await page.waitForFunction(`document.body.childElementCount > 1`, null, { timeout: 10_000 });
  await sleep(300);
  assert.deepEqual(errors, []);
  await ctx.close();
});
