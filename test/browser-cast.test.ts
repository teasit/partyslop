// 🌐 The phone's cast menu (CAST_APP_ID set) in a real browser: HOST on a phone asks how to play
// before it joins its lobby (docs/chromecast.md). A real Chromecast can't be tested here.
// test-impact: browser
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newHost, req } from './helpers.ts';
import { skip, useBrowser } from './browser-kit.ts';

const b = useBrowser({ env: { CAST_APP_ID: 'ABC123' } });

/** A phone with a valid host login of a new VIP (no PIN screen); the Cast SDK is never loaded. */
async function phoneOf(name: string) {
  const { cookie } = await newHost(b.srv, name);
  const ctx = await b.browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const [k, v] = cookie.split('=');
  await ctx.addCookies([{ name: k, value: v, url: b.srv.P }]);
  // no network in tests: the sender SDK "loads" but never reports ready (streaming stays off)
  await ctx.route('https://www.gstatic.com/**', (r) =>
    r.fulfill({ status: 200, contentType: 'text/javascript', body: '' }),
  );
  return ctx;
}

test('browser: HOST on a phone with Cast offers phones only, TV and exit', { skip }, async () => {
  const ctx = await phoneOf('CastPhone');
  try {
    const { page, errors } = await b.openIn(ctx, '/?host');
    await page.locator('.profile-item', { hasText: 'CastPhone' }).click();
    await page.waitForSelector('.cast-menu', { timeout: 10_000 });
    const buttons = page.locator('.cast-menu button');
    assert.equal(await buttons.count(), 3);
    // streaming waits for the Cast SDK
    assert.equal(await buttons.nth(1).isDisabled(), true);
    // "Play on phones only": into the lobby with the VIP remote, as without CAST_APP_ID
    await buttons.nth(0).click();
    await page.waitForURL(/\/[A-Z]{5}$/, { timeout: 10_000 });
    await page.waitForSelector('.nav-btn.yellow', { timeout: 10_000 });
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test('browser: "Exit lobby" in the phone\'s cast menu closes the lobby', { skip }, async () => {
  const ctx = await phoneOf('CastExit');
  try {
    const { page, errors } = await b.openIn(ctx, '/?host');
    await page.locator('.profile-item', { hasText: 'CastExit' }).click();
    await page.waitForSelector('.cast-menu', { timeout: 10_000 });
    const code = /([A-Z]{5})/.exec((await page.locator('.cast-menu h2').textContent()) || '')?.[1];
    assert.ok(code);
    await page.locator('.cast-menu button').nth(2).click();
    await page.waitForFunction(`!document.querySelector('.cast-menu')`, null, { timeout: 10_000 });
    assert.equal((await req('POST', `${b.srv.P}/api/auth`, { body: { code } })).status, 403);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test(
  'browser: the receiver page loads; the claimed login shows /tv/<CODE>?cast=1 as host screen',
  { skip },
  async () => {
    const vip = await newHost(b.srv, 'CastTv');
    const code = (await req('POST', `${b.srv.P}/api/host/lobby`, { cookie: vip.cookie })).json.code;
    const tok = await req('POST', `${b.srv.P}/api/host/cast`, {
      cookie: vip.cookie,
      body: { code },
    });
    const claim = await req('POST', `${b.srv.P}/api/host/cast/claim`, {
      body: { token: tok.json.token },
    });
    const tv = (claim.headers.get('set-cookie') || '').split(';')[0];
    const ctx = await b.browser.newContext({ viewport: { width: 1280, height: 720 } });
    // the receiver framework only exists on a Chromecast
    await ctx.route('https://www.gstatic.com/**', (r) =>
      r.fulfill({ status: 200, contentType: 'text/javascript', body: '' }),
    );
    try {
      const receiver = await b.openIn(ctx, '/cast');
      await receiver.page.waitForFunction(`document.querySelector('#cast-wait h2')`, null, {
        timeout: 10_000,
      });
      assert.deepEqual(receiver.errors, []);

      const [k, v] = tv.split('=');
      await ctx.addCookies([{ name: k, value: v, url: b.srv.P }]);
      const { page, errors } = await b.openIn(ctx, `/tv/${code}?cast=1`);
      await page.waitForFunction(`document.querySelector('#app')?.childElementCount > 0`, null, {
        timeout: 10_000,
      });
      assert.equal(await page.evaluate(`document.body.classList.contains('viewer')`), false);
      // no PRESS START on a Chromecast: nobody can click there
      await page.waitForTimeout(500);
      assert.equal(await page.locator('.start-screen').count(), 0);
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  },
);
