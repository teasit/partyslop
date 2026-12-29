// 🌐 Accounts on the phone (client/js/player/account.tsx): in as a guest with nothing but a name, the
// lobby offers to keep the profile after a game, the account opens it on another phone.
// test-impact: browser
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { Page } from 'playwright-core';
import { adminReq, newDevice, openHost } from './helpers.ts';
import { skip, useBrowser } from './browser-kit.ts';

const b = useBrowser({ ACCOUNTS: '1', NEW_PROFILES: '0' });
const PASS = 'correct horse';

/** ACCOUNT_SHOTS=<folder>: pictures of every step, to look at. */
const shot = async (page: Page, name: string) => {
  const dir = process.env.ACCOUNT_SHOTS;
  if (!dir) return;
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(dir, `${name}.png`) });
};
if (process.env.ACCOUNT_SHOTS) fs.mkdirSync(process.env.ACCOUNT_SHOTS, { recursive: true });

test('browser: a guest keeps the profile and opens it on another phone', { skip }, async () => {
  const host = await openHost(b.srv);
  const { code } = await host.wait((m) => m.t === 'room');
  const phone = async () => {
    const ctx = await b.browser.newContext({
      viewport: { width: 390, height: 700 },
      hasTouch: true,
      isMobile: true,
      deviceScaleFactor: process.env.ACCOUNT_SHOTS ? 2 : 1,
    });
    const [key, value] = (await newDevice(b.srv, code)).split('=');
    await ctx.addCookies([{ name: key, value, url: b.srv.P }]);
    // as if one game was over (nothing else shows the offer)
    let played = 0;
    await ctx.route('**/api/profile/details', async (route) => {
      const r = await route.fetch();
      const json = await r.json();
      json.stats.find((l: { game?: string }) => !l.game).value = played;
      await route.fulfill({ response: r, json });
    });
    const play = (n: number) => {
      played = n;
    };
    return { ctx, play, ...(await b.openIn(ctx, `/${code}`)) };
  };

  // a name and in: no character to make first
  const anna = await phone();
  const { page } = anna;
  await page.locator('.btn.yellow').waitFor();
  await shot(page, '1-start');
  await page.click('.btn.yellow');
  assert.equal(await page.locator('input:visible').count(), 1, 'only the name');
  await page.fill('.guest-entry input', 'Anna');
  await shot(page, '2-gast');
  await page.click('.guest-entry button[type=submit]');
  await page.locator('.lobby-stat').first().waitFor();
  assert.equal(await page.locator('.account-banner').count(), 0, 'nothing to keep yet');

  // after a game the lobby offers it; put off, it comes back three games later
  const lobbyAfter = async (n: number) => {
    anna.play(n);
    await page.reload();
    await page.locator('.lobby-stat').first().waitFor();
  };
  await lobbyAfter(1);
  await page.locator('.account-banner').waitFor();
  await shot(page, '3-banner');
  const fits = () =>
    page.evaluate(() => {
      const m = document.querySelector('main')!;
      return m.scrollHeight <= m.clientHeight;
    });
  assert.ok(await fits(), 'the lobby does not scroll');
  await page.click('.account-banner .btn.ghost');
  await page.locator('.account-banner').waitFor({ state: 'detached' });
  await lobbyAfter(3);
  assert.equal(await page.locator('.account-banner').count(), 0);
  await lobbyAfter(4);
  await page.click('.account-banner .btn.yellow');

  const form = page.locator('.account-section form');
  await form.locator('input[name=email]').fill('anna');
  await form.locator('input[name=new-password]').fill(PASS);
  await shot(page, '4-konto');
  // (the refused address: the only failed request here)
  await form.locator('button.yellow').click();
  await form.locator('.err:not(:empty)').waitFor();
  assert.equal(anna.errors.length, 2, anna.errors.join('\n'));
  anna.errors.length = 0;
  await form.locator('input[name=email]').fill('anna@example.com');
  await form.locator('button.yellow').click();
  await page.locator('.profile-sheet').waitFor({ state: 'detached' });
  await page.locator('.account-banner').waitFor({ state: 'detached' });
  await page.click('.profile-btn');
  await page.click('.account-section summary');
  assert.equal(await page.inputValue('.account-section input[name=email]'), 'anna@example.com');
  await shot(page, '5-konto-aendern');
  assert.deepEqual(anna.errors, []);

  // another phone
  const other = await phone();
  await other.page.click('.btn.cyan');
  await other.page.fill('input[name=email]', 'anna@example.com');
  await other.page.fill('input[name=password]', PASS);
  await shot(other.page, '6-anmelden');
  await other.page.click('.account-form button.yellow');
  await other.page.locator('.lobby-view').waitFor();
  assert.match(await other.page.locator('.lobby-avatar').innerText(), /Anna/);
  assert.deepEqual(other.errors, []);

  // the admin helps with a forgotten password
  const { page: admin, errors, close } = await b.openIn(await b.context(), '/');
  await admin.goto(`${b.srv.H}/#profiles`);
  await admin.locator('.profile-head', { hasText: 'Anna' }).first().waitFor();
  await admin.locator('.profile-head', { hasText: 'Anna' }).first().click();
  const btn = admin.locator('.profile-actions .btn', { hasText: 'Neues Passwort' });
  await btn.click();
  // (the button asks once more)
  await admin.locator('.profile-actions .btn[data-sure]').click();
  const text = await admin.locator('.new-password').innerText();
  assert.match(text, /[a-z]{4}-[a-z]{4}-[a-z]{4}/);
  await shot(admin, '7-admin');
  assert.deepEqual(errors, []);
  await close();
  const all = (await adminReq(b.srv, 'GET', '/api/admin/overview')).json.profiles;
  assert.equal(all.find((x: { name: string }) => x.name === 'Anna').devices, 0);

  await anna.ctx.close();
  await other.ctx.close();
  host.close();
});

test('browser: the link of a mail opens the form for a new password', { skip }, async () => {
  const { page, errors, close } = await b.open('/#reset=not-a-real-one');
  await page.fill('input[name=new-password]', PASS);
  await shot(page, '8-neues-passwort');
  assert.equal(new URL(page.url()).hash, '');
  await page.click('.account-form button.yellow');
  await page.locator('.err:not(:empty)').waitFor();
  assert.equal(errors.length, 2, 'only the refused link');
  await page.click('.account-form button.ghost');
  await page.locator('.landing-page').waitFor();
  await close();
});
