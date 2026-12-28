// 🌐 A profile on another phone: its owner sets a PIN in the profile, the other phone finds it in
// the picker with a key and takes it with the PIN (client/js/player/main.ts).
// test-impact: browser
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newDevice, openHost, req } from './helpers.ts';
import { skip, useBrowser } from './browser-kit.ts';

const b = useBrowser();

test('browser: a PIN takes a profile to another phone', { skip }, async () => {
  const host = await openHost(b.srv);
  const { code } = await host.wait((m) => m.t === 'room');
  /** a phone in the lobby; `name`: with a new profile */
  const phone = async (name?: string) => {
    const cookie = await newDevice(b.srv, code);
    if (name) await req('POST', `${b.srv.P}/api/profiles`, { cookie, body: { name } });
    const ctx = await b.browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const [key, value] = cookie.split('=');
    await ctx.addCookies([{ name: key, value, url: b.srv.P }]);
    return { ctx, ...(await b.openIn(ctx, `/${code}`)) };
  };
  const anna = await phone('Anna');
  await anna.page.click('.profile-btn');
  await anna.page.click('.pin-change summary');
  const fields = anna.page.locator('.pin-change input[type=password]');
  assert.equal(await fields.count(), 2, 'the first PIN needs no current one');
  await fields.nth(0).fill('1234');
  await fields.nth(1).fill('1234');
  await anna.page.click('.pin-change button[type=submit]');
  await anna.page.locator('.pin-change').waitFor({ state: 'detached' });
  await anna.page.click('.profile-btn');
  await anna.page.click('.pin-change summary');
  assert.equal(await fields.count(), 3, 'from now on the current PIN is asked for');
  assert.deepEqual(anna.errors, []);
  await anna.ctx.close();
  await host.wait((m) => m.t === 'room' && !m.players.some((p) => p.name === 'Anna' && p.online));

  // somebody without a PIN: not in the list, only the hint
  const bert = await phone('Bert');
  await bert.page.locator('.profile-btn').waitFor();
  await bert.ctx.close();
  await host.wait((m) => m.t === 'room' && !m.players.some((p) => p.name === 'Bert' && p.online));

  const other = await phone();
  const item = other.page.locator('.profile-item', { hasText: 'Anna' });
  await item.waitFor();
  assert.equal(await other.page.locator('.profile-item', { hasText: 'Bert' }).count(), 0);
  await other.page.locator('.profile-list .small-hint').scrollIntoViewIfNeeded();
  await item.click();
  await other.page.fill('input[type=password]', '1234');
  await other.page.click('button[type=submit]');
  await other.page.locator('.profile-btn').waitFor();
  const cookies = await other.ctx.cookies();
  const cookie = `pp_token=${cookies.find((c) => c.name === 'pp_token')?.value}`;
  assert.equal((await req('GET', `${b.srv.P}/api/me`, { cookie })).json.profile.name, 'Anna');
  assert.deepEqual(other.errors, []);
  await other.ctx.close();
  host.close();
});
