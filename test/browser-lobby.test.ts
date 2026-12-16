// 🌐 The lobby's controls (client/js/ui/lobby.tsx) on the TV and on the owner's phone: the same
// switches, moderator settings and team tools, and a change on one shows on the other.
// test-impact: browser
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newHost } from './helpers.ts';
import { skip, useBrowser } from './browser-kit.ts';

const b = useBrowser({ MODERATOR_PROVIDER: 'mock' });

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
