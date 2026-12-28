// 🌐 The tests in a real browser (headless Chromium): the server and the browser they share, a page
// that records its errors, and the sweep over every game preview (split into parts, so that CI runs
// them on runners of their own). Skipped when no Chromium is found (CHROMIUM_PATH, or chromium /
// google-chrome on the PATH).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';
import { findChromium } from '../scripts/chromium.ts';
import { startServer, type TestServer } from './helpers.ts';

const executablePath = findChromium();
export const skip = executablePath ? false : 'no Chromium found (set CHROMIUM_PATH)';

export interface BrowserSession {
  srv: TestServer;
  browser: Browser;
  /** A page in a context of its own that records its errors (`prepare`: before it is loaded). */
  open: (
    url: string,
    cookie?: string,
    prepare?: (page: Page) => Promise<unknown>,
  ) => Promise<{ page: Page; errors: string[]; close: () => Promise<void> }>;
  /** The same in `ctx`, shared with other pages (and their cache): `close` closes the page only. */
  openIn: (
    ctx: BrowserContext,
    url: string,
  ) => Promise<{ page: Page; errors: string[]; close: () => Promise<void> }>;
  /** A context with the viewport of the tests (1280×720: the TV, the big-screen phone layout). */
  context: () => Promise<BrowserContext>;
}

/**
 * A server (with `env`) and a browser (with `browserEnv` on top of the environment) for the tests of
 * one file: set in `before`, stopped in `after`.
 */
export function useBrowser(
  env?: Record<string, string>,
  browserEnv?: Record<string, string>,
): BrowserSession {
  const s = {} as BrowserSession;
  before(async () => {
    if (skip) return;
    s.srv = await startServer({ env });
    s.browser = await chromium.launch({
      executablePath,
      env: { ...process.env, ...browserEnv },
      args: [
        '--use-gl=swiftshader',
        '--enable-unsafe-swiftshader',
        '--autoplay-policy=no-user-gesture-required',
      ],
    });
  });
  after(async () => {
    await s.browser?.close();
    await s.srv?.stop();
  });
  s.context = () => s.browser.newContext({ viewport: { width: 1280, height: 720 } });
  const load = async (page: Page, url: string, prepare?: (page: Page) => Promise<unknown>) => {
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
    await page.goto(s.srv.P + url);
    return errors;
  };
  s.open = async (url, cookie, prepare) => {
    const ctx = await s.context();
    if (cookie) {
      const [name, value] = cookie.split('=');
      await ctx.addCookies([{ name, value, url: s.srv.P }]);
    }
    const page = await ctx.newPage();
    const errors = await load(page, url, prepare);
    return { page, errors, close: () => ctx.close() };
  };
  s.openIn = async (ctx, url) => {
    const page = await ctx.newPage();
    const errors = await load(page, url);
    return { page, errors, close: () => page.close() };
  };
  return s;
}

/**
 * Every TV and phone preview of every game with fixtures (they load the game modules lazily), part
 * `part` of `parts`: every parts-th page, so that each part gets its share of the costly 3D screens.
 * The pages share one context – the bundle is fetched once, not for each of the 400-odd pages.
 */
export function previewSweep(part: number, parts: number) {
  const b = useBrowser();
  test(
    `browser: every TV and phone preview of every game with fixtures (lazy game modules), part ${part} of ${parts}`,
    { skip },
    async () => {
      const ctx = await b.context();
      const index = await b.openIn(ctx, '/preview.html');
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
        )
        .filter((_, i) => i % parts === part - 1);
      // the pages of one 3D game (they are the slowest) lie next to each other in the list: taken far
      // apart, so that they don't all load at the same time
      const step = Math.ceil(Math.sqrt(urls.length));
      const spread = Array.from({ length: step }, (_, k) =>
        urls.filter((_, i) => i % step === k),
      ).flat();
      const failed: string[] = [];
      // a few pages at once
      let next = 0;
      await Promise.all(
        Array.from({ length: 4 }, async () => {
          while (next < spread.length) {
            const url = spread[next++];
            const { page, errors, close } = await b.openIn(ctx, url);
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
      await ctx.close();
      assert.deepEqual(failed, []);
    },
  );
}
