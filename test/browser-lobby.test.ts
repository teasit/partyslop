// 🌐 The lobby's controls (client/js/ui/lobby.tsx) on the TV and on the owner's phone: the same
// switches, moderator settings and team tools, and a change on one shows on the other.
// test-impact: browser
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Client, newDevice, newHost, openHost, req } from './helpers.ts';
import { skip, useBrowser } from './browser-kit.ts';

const b = useBrowser({ MODERATOR_PROVIDER: 'mock' });

/** A guest's phone in the lobby (its cookie). */
async function guestOf(code: string) {
  const cookie = await newDevice(b.srv, code);
  await req('POST', `${b.srv.P}/api/profiles`, { cookie, body: { name: 'Gast' } });
  return cookie;
}

test('browser: the TV lobby and the remote share their controls', { skip }, async () => {
  const { cookie } = await newHost(b.srv, 'LobbyHost');
  const [name, value] = cookie.split('=');
  const context = async (o: Parameters<typeof b.browser.newContext>[0]) => {
    const ctx = await b.browser.newContext(o);
    await ctx.addCookies([{ name, value, url: b.srv.P }]);
    return ctx;
  };
  const phones = await context({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const tvs = await context({ viewport: { width: 1280, height: 720 } });
  try {
    const { page: phone, errors } = await b.openIn(phones, '/?host');
    await phone.waitForURL(/\/[A-Z]{5}$/, { timeout: 10_000 });
    const { page: tv, errors: tvErrors } = await b.openIn(tvs, `/tv/${phone.url().slice(-5)}`);
    await phone.click('.nav-btn.yellow');
    const onPhone = phone.locator('.remote-switches .btn');
    const onTv = tv.locator('.lobby-actions .btn');
    await onPhone.first().waitFor();
    await onTv.first().waitFor();
    const labels = (l: typeof onTv) => l.locator('.lobby-action-label').allTextContents();
    const tvOnly = 'Einladung kopieren';
    assert.deepEqual(
      await labels(onPhone),
      (await labels(onTv)).filter((x) => x !== tvOnly),
      'the same switches in the same order',
    );

    // a switch: pressed on the phone, lit on the TV
    const profiles = onTv.filter({ hasText: 'Neue Profile' });
    const was = await profiles.getAttribute('aria-pressed');
    await onPhone.filter({ hasText: 'Neue Profile' }).click();
    await tv
      .locator(`.lobby-actions .btn[aria-pressed="${was !== 'true'}"]`, { hasText: 'Neue Profile' })
      .waitFor({ timeout: 5_000 });

    // the moderator's settings, open on both
    await onPhone.filter({ hasText: 'Moderator' }).click();
    await onTv.filter({ hasText: 'Moderator' }).click();
    const rows = (l: typeof onTv) => l.locator('.mod-label').allTextContents();
    const tvPanel = tv.locator('.modal .mod-settings');
    const phonePanel = phone.locator('.remote .mod-settings');
    await tvPanel.locator('.mod-style').waitFor();
    await phonePanel.locator('.mod-style').waitFor();
    assert.deepEqual(await rows(phonePanel), await rows(tvPanel));
    // another mood on the TV lights up on the phone, where a wish is being typed
    await phonePanel.locator('.mod-style').fill('wie ein Pirat');
    const mood = tvPanel.locator('.mod-row').nth(1).locator('.btn.ghost').first();
    const moodName = (await mood.textContent())!;
    await mood.click();
    await phonePanel
      .locator('.mod-row')
      .nth(1)
      .locator('.btn.cyan', { hasText: moodName })
      .waitFor({ timeout: 5_000 });
    assert.equal(await phonePanel.locator('.mod-style').inputValue(), 'wie ein Pirat');
    // closed without confirming it: the wish is kept and the TV shows it
    await phone.locator('.remote > .btn.ghost').click();
    await onPhone.first().waitFor();
    await tv.waitForFunction(
      `document.querySelector('.modal .mod-style').value === 'wie ein Pirat'`,
      null,
      { timeout: 5_000 },
    );
    await tv.locator('.modal-head .btn').click();

    // a game with teams: how many is decided on either screen
    await phone.locator('.remote-game', { hasText: 'Bomben' }).click();
    await phone.locator('.remote .stepper .btn', { hasText: 'Teams' }).click();
    await phone
      .locator('.remote .stepper .val', { hasText: '2 Teams' })
      .waitFor({ timeout: 5_000 });
    await tv.locator('.start-row .btn.yellow:visible').click();
    await tv.locator('.team-tools .stepper .btn', { hasText: '+' }).click();
    await phone
      .locator('.remote .stepper .val', { hasText: '3 Teams' })
      .waitFor({ timeout: 5_000 });
    assert.deepEqual([...errors, ...tvErrors], []);
    if (process.env.SHOTS) {
      await phone.screenshot({ path: `${process.env.SHOTS}/phone.png` });
      await tv.screenshot({ path: `${process.env.SHOTS}/tv.png` });
    }
  } finally {
    await phones.close();
    await tvs.close();
  }
});

test('browser: a TV comes and goes, the picture on a PC runs on', { skip }, async () => {
  const { cookie } = await newHost(b.srv, 'DeskHost');
  const [name, value] = cookie.split('=');
  const ctx = await b.browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addCookies([{ name, value, url: b.srv.P }]);
  try {
    const { page, errors } = await b.openIn(ctx, '/?host');
    await page.waitForURL(/\/tv\/[A-Z]{5}$/, { timeout: 10_000 });
    const code = page.url().slice(-5);
    await page.click('.play-here', { timeout: 10_000 });
    const frame = (attr: string) => page.waitForSelector(`.tv-frame${attr}`, { timeout: 10_000 });
    await frame('[data-speaker][data-control]');
    await page.frameLocator('.tv-frame').locator('.game-card').first().waitFor();
    await page.evaluate(`document.querySelector('.tv-frame').contentWindow.__same = true`);
    const same = () =>
      page.evaluate(`document.querySelector('.tv-frame').contentWindow.__same === true`);
    const guest = new Client(`ws://127.0.0.1:${b.srv.PP}/ws?room=${code}`, await guestOf(code));
    await guest.wait((m) => m.t === 'room');
    guest.send({ t: 'sound', on: true });
    await guest.wait((m) => m.t === 'music' && !!m.track, 10_000, 'the lobby music of the PC');
    // a TV: it makes the sound now
    const tv = await openHost(b.srv, code, cookie);
    await frame(':not([data-speaker])[data-control]');
    const music = { vol: 50, muted: false, track: 'mars', play: 'mars' };
    tv.send({ t: 'audio', music });
    await guest.wait((m) => m.t === 'music' && m.track === 'mars', 5_000, "the TV's music");
    // … and off again: the PC's music is back by itself
    guest.msgs.length = 0;
    tv.close();
    await frame('[data-speaker]');
    await guest.wait(
      (m) => m.t === 'music' && !!m.track && m.track !== 'mars',
      5_000,
      'the music of the PC again',
    );
    assert.equal(await same(), true, 'the host screen was not loaded again');
    guest.close();
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test(
  'browser: a host screen the browser keeps for "back" leaves the lobby at once',
  { skip },
  async () => {
    // 🎮 Mitspielen leaves the host screen for the lobby page. A browser that keeps the page frozen
    // in its back-forward cache kept its socket open too: the lobby still had a TV for HOST_TIMEOUT,
    // the PC page followed its music and had no sound effects of its own.
    const { cookie, id } = await newHost(b.srv, 'CacheHost');
    const [name, value] = cookie.split('=');
    const ctx = await b.browser.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.addCookies([{ name, value, url: b.srv.P }]);
    try {
      const { page, errors } = await b.openIn(ctx, '/?host');
      await page.waitForURL(/\/tv\/[A-Z]{5}$/, { timeout: 10_000 });
      const code = page.url().slice(-5);
      // the owner joins as a player: without a TV their page is the lobby's speaker
      const auth = await req('POST', `${b.srv.P}/api/auth`, { cookie, body: { code } });
      const dev = (auth.headers.get('set-cookie') || '').split(';')[0];
      const login = await req('POST', `${b.srv.P}/api/profile/vip`, {
        cookie: `${cookie}; ${dev}`,
        body: { id },
      });
      assert.equal(login.status, 200, login.text);
      const owner = new Client(`ws://127.0.0.1:${b.srv.PP}/ws?room=${code}`, dev);
      const speaker = (on: boolean, label: string) =>
        owner.wait((m) => m.t === 'room' && !!m.vip && !!m.vip.speaker === on, 5_000, label);
      await speaker(false, 'the TV plays the sound');
      // into the cache: the page is hidden, not unloaded
      await page.evaluate(
        `dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }))`,
      );
      await speaker(true, 'no TV any more: the owner plays the sound');
      // back from the cache: the host screen is there again
      await page.evaluate(
        `dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))`,
      );
      await speaker(false, 'the TV again');
      owner.close();
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  },
);
