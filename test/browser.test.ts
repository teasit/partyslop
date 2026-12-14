// 🌐 The built pages in a real browser (headless Chromium): the bundle, the import map, the hashed
// stylesheets and the lazily imported games load without an error or a failed request.
// Skipped when no Chromium is found (CHROMIUM_PATH, or chromium / google-chrome on the PATH).
// test-impact: every-game (TEST_GAMES=poker,snake limits the previews to those games)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chromium, type Browser, type Page } from 'playwright-core';
import {
  startServer,
  hostCookie,
  openHost,
  newDevice,
  req,
  schemaOf,
  sleep,
  type Msg,
  type TestServer,
} from './helpers.ts';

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

test('browser: Besiedeln – the TV dice land on the number just rolled', { skip }, async () => {
  // the server sends the roll event before the table with the new dice: the tumble must land on
  // those, not on the last roll's (bots play on the demo page)
  const rolls: string[] = [];
  const { page, errors, close } = await open('/demo.html?game=besiedeln', undefined, async (p) =>
    p.on('websocket', (ws) =>
      ws.on('framereceived', (f) => {
        const m = JSON.parse(String(f.payload));
        if (m.t === 'gameEvent' && m.data?.e === 'roll') rolls.push(String(m.data.dice));
      }),
    ),
  );
  const landed = () =>
    page.evaluate<string | null>(`(() => {
      const d = document.querySelector('.bs-dice.landed');
      return d && [...d.querySelectorAll('.bs-die')].map((x) => x.querySelectorAll('.pip').length).join();
    })()`);
  const seen: string[] = [];
  let last: string | null = null;
  const until = Date.now() + 60_000;
  while (seen.length < 3 && Date.now() < until) {
    const n = rolls.length;
    const face = await landed();
    // a face that just landed, and no new roll on the way meanwhile
    if (n && face && face !== last && rolls.length === n) {
      seen.push(`${face} (rolled ${rolls[n - 1]})`);
      assert.equal(face, rolls[n - 1], `the dice show the roll before: ${seen.join(', ')}`);
    }
    last = face;
    await sleep(100);
  }
  assert.equal(seen.length, 3, `three rolls landed within a minute: ${seen.join(', ')}`);
  assert.deepEqual(errors, []);
  await close();
});

test('browser: Besiedeln – three taps on the kraken slay it', { skip }, async () => {
  // (1280×720: the big-screen layout of the phone page)
  const { page, errors, close } = await open('/preview.html?game=besiedeln&phone=kraken&nosettle');
  await page.waitForSelector('html[data-preview="ready"]', { timeout: 30_000 });
  // the kraken's colour on the island canvas: where it is, in the page
  const where = () =>
    page.evaluate<{ x: number; y: number } | null>(`(() => {
      const c = document.querySelector('.bs-island');
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let sx = 0, sy = 0, n = 0;
      for (let i = 0; i < d.length; i += 4)
        if (d[i] === 0xc0 && d[i + 1] === 0x45 && d[i + 2] === 0x7e) {
          sx += (i / 4) % c.width;
          sy += Math.floor(i / 4 / c.width);
          n++;
        }
      if (n < 30) return null;
      const r = c.getBoundingClientRect();
      return { x: r.left + ((sx / n) * r.width) / c.width, y: r.top + ((sy / n) * r.height) / c.height };
    })()`);
  let at: { x: number; y: number } | null = null;
  for (let k = 0; k < 40 && !at; k++) {
    await sleep(100);
    at = await where();
  }
  assert.ok(at, 'the kraken rose');
  await sleep(500); // all the way up
  const sent = () =>
    page.evaluate<{ a: string; id?: number }[]>(
      `window.__previewSent.filter((m) => m.a === 'kraken')`,
    );
  for (let k = 0; k < 2; k++) {
    await page.mouse.click(at.x, at.y);
    await sleep(120);
  }
  assert.deepEqual(await sent(), [], 'two hits are not enough');
  await page.mouse.click(at.x, at.y);
  await sleep(120);
  assert.deepEqual(await sent(), [{ a: 'kraken', id: 1 }]);
  await page.mouse.click(at.x, at.y);
  assert.equal((await sent()).length, 1, 'sent once');
  assert.deepEqual(errors, []);
  await close();
});

test(
  'browser: "To the game" pauses an arcade minigame until the player is back',
  { skip },
  async () => {
    const host = await openHost(srv);
    const room = await host.wait((m) => m.t === 'room');
    const cookie = await newDevice(srv, room.code);
    await req('POST', `${srv.P}/api/profiles`, { cookie, body: { name: 'Ari' } });
    const { page, errors, close } = await open(`/${room.code}`, cookie);
    await host.wait(
      (m) => m.t === 'room' && m.players.some((p: Msg) => p.name === 'Ari' && p.online),
      10_000,
      'phone online',
    );
    // Korbwurf: the basket swings all the time – the picture only stands still while paused
    const picture = () =>
      page.evaluate<string>(`document.querySelector('.arcade-canvas').toDataURL()`);
    const moving = async () => {
      const a = await picture();
      await sleep(400);
      return a !== (await picture());
    };
    await page.click('.arcade-btn');
    await page.click('.arcade-game:has(img[alt="🏀"])');
    await page.waitForSelector('.arcade-canvas');
    assert.ok(await moving(), 'the minigame runs');

    // the party goes on: the phone gets a new game screen, the arcade shows the way back
    const sets = (await schemaOf(host, 'quiz'))
      .find((f) => f.key === 'sets')
      .options.filter((o: Msg) => !o.custom)
      .map((o: Msg) => o.value);
    host.send({ t: 'start', gameId: 'quiz', settings: { rounds: 1, answerTime: 15, sets } });
    await page.click('.arcade-nudge:not(.hidden)', { timeout: 10_000 });
    assert.equal(await page.locator('.arcade').count(), 0, 'back at the party');
    assert.ok(await page.locator('.arcade-btn.paused .arcade-badge').isVisible(), '⏸ on 🕹️');

    // 🕹️: the run is still there, frozen, until "Resume"
    await page.click('.arcade-btn');
    await page.waitForSelector('.arcade-paused');
    assert.equal(await page.locator('.arcade-btn.paused').count(), 0);
    assert.ok(await page.locator('.arcade-nudge').isHidden(), 'no nudge any more');
    assert.equal(await moving(), false, 'paused');
    await page.click('.arcade-paused button');
    assert.equal(await page.locator('.arcade-paused').count(), 0);
    assert.ok(await moving(), 'goes on');

    // ✕ still ends it: 🕹️ opens the menu again
    await page.click('.arcade-bar button[aria-label]:last-child');
    assert.equal(await page.locator('.arcade').count(), 0);
    assert.equal(await page.locator('.arcade-btn.paused').count(), 0);
    await page.click('.arcade-btn');
    await page.waitForSelector('.arcade-list');
    assert.equal(await page.locator('.arcade-canvas').count(), 0);

    assert.deepEqual(errors, []);
    await close();
    host.close();
  },
);

test(
  'browser: mood busts – cut at the waist, a sign per mood, a flash returns',
  { skip },
  async () => {
    const { page, errors, close } = await open('/preview.html?lab');
    await page.waitForSelector('.lab-busts .bust .bust-avatar canvas', { timeout: 10_000 });
    const moods = await page.$$eval('.lab-busts .bust', (els) =>
      els.map((e) => ({
        mood: [...e.classList].find((c) => c.startsWith('mood-')),
        mark: e.querySelector('.bust-mark') !== null,
        // the bust is shorter than the avatar inside (the legs are cut off)
        cut:
          e.getBoundingClientRect().height <
          e.querySelector('canvas')!.getBoundingClientRect().height,
      })),
    );
    assert.deepEqual(
      moods.slice(0, 5).map((m) => m.mood),
      ['mood-idle', 'mood-thinking', 'mood-happy', 'mood-sad', 'mood-angry'],
    );
    assert.ok(moods.every((m) => m.cut));
    assert.deepEqual(
      moods.filter((m) => m.mark).map((m) => m.mood),
      ['mood-thinking', 'mood-angry', 'mood-surprised', 'mood-thinking'],
    );
    // the last bust thinks; "timeout" makes it angry for a moment (REACT_MS), then it thinks again
    const last = page.locator('.lab-busts .lab-view').last();
    await last.getByRole('button', { name: 'timeout' }).click();
    assert.match((await last.locator('.bust').getAttribute('class'))!, /mood-angry/);
    await page.waitForSelector('.lab-busts .lab-view:last-child .bust.mood-thinking', {
      timeout: 5_000,
    });
    assert.deepEqual(errors, []);
    await close();
  },
);

test(
  'browser: canvas busts – painted in every facing, the profiles turned the other way',
  { skip },
  async () => {
    const { page, errors, close } = await open('/preview.html?lab');
    await page.waitForSelector('.lab-sprites canvas.lab-sprite', { timeout: 10_000 });
    // wait until the game loop painted every facing
    await page.waitForFunction(
      () =>
        [...document.querySelectorAll<HTMLCanvasElement>('.lab-sprites canvas')].every((c) =>
          c
            .getContext('2d')!
            .getImageData(0, 0, c.width, c.height)
            .data.some((v, i) => i % 4 === 3 && v > 0),
        ),
      undefined,
      { timeout: 10_000 },
    );
    const shots = await page.$$eval('.lab-sprites canvas', (els) =>
      (els as HTMLCanvasElement[]).map((c) => {
        const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height);
        return {
          facing: c.dataset.facing,
          w: c.width,
          h: c.height,
          px: [...d.data].filter((v, i) => i % 4 === 3 && v > 0).length,
          data: c.toDataURL(),
        };
      }),
    );
    assert.deepEqual(
      shots.map((s) => s.facing),
      ['front', 'left', 'right', 'back'],
    );
    // cut at the waist (BUST_H = 43 avatar px → 86 canvas px; the lab adds 12 above for the sign)
    assert.ok(shots.every((s) => s.h === 98 && s.px > 200));
    const [front, left, right] = shots;
    assert.notEqual(left.data, front.data);
    assert.notEqual(right.data, front.data);
    assert.notEqual(left.data, right.data);
    assert.deepEqual(errors, []);
    await close();
  },
);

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

test(
  'browser: one 🔊 on TV and phone – a phone that turns its sound on gets the TV sound',
  { skip },
  async () => {
    const { cookie: tvCookie } = await hostCookie(srv);
    const tv = await open('/host/ABCDE', tvCookie);
    await tv.page.waitForSelector('.topbar .sound-btn', { timeout: 10_000 });
    // no separate music and sound effect buttons any more
    assert.equal(await tv.page.locator('.topbar .sound-btn').count(), 1);
    assert.equal(await tv.page.locator('.topbar > button.btn.icon').count(), 0);
    await tv.page.click('.topbar .sound-btn');
    assert.equal(await tv.page.locator('.sound-pop:not(.hidden) .music-slider').count(), 2);

    const host = await openHost(srv);
    const room = await host.wait((m) => m.t === 'room');
    const cookie = await newDevice(srv, room.code);
    await req('POST', `${srv.P}/api/profiles`, { cookie, body: { name: 'Sol' } });
    const frames: string[] = [];
    const phone = await open(`/${room.code}`, cookie, async (p) =>
      p.on('websocket', (ws) => ws.on('framereceived', (f) => frames.push(String(f.payload)))),
    );
    await phone.page.waitForSelector('.p-header .sound-btn', { timeout: 10_000 });
    await host.wait(
      (m) => m.t === 'room' && m.players.some((p: Msg) => p.name === 'Sol' && p.online),
      10_000,
      'phone online',
    );
    const sfx = () => frames.filter((f) => f.includes('"t":"sfx"')).length;
    // muted at first: the TV's sound effects don't reach it
    host.send({ t: 'sfx', name: 'ding', args: [] });
    await sleep(300);
    assert.equal(sfx(), 0);

    // the sound effect slider up: from now on they do
    await phone.page.click('.sound-btn');
    const slider = phone.page.locator('.sound-pop .music-slider').nth(1);
    await slider.fill('60');
    await sleep(300);
    host.send({ t: 'sfx', name: 'ding', args: [] });
    await sleep(300);
    assert.equal(sfx(), 1);
    assert.match(
      (await phone.page.locator('.sound-pop .sound-pct').nth(1).textContent()) || '',
      /60%/,
    );
    assert.deepEqual([...tv.errors, ...phone.errors], []);
    host.close();
    await tv.close();
    await phone.close();
  },
);
