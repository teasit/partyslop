// 🌐 The character in the profile editor: male, female or none sets the default look and what the
// shop shows first; the shop's ♂ / ♀ / ? filters switch the groups on and off.
// test-impact: browser
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { newDevice, openHost, req } from './helpers.ts';
import { skip, useBrowser } from './browser-kit.ts';

const b = useBrowser();
/** SHOTS=<folder>: keeps pictures of the steps, to look at. */
const shots = process.env.SHOTS;

test('browser: the character filters the shop and changes the avatar', { skip }, async () => {
  const host = await openHost(b.srv);
  const { code } = await host.wait((m) => m.t === 'room');
  const cookie = await newDevice(b.srv, code);
  await req('POST', `${b.srv.P}/api/profiles`, { cookie, body: { name: 'Toni' } });
  const ctx = await b.browser.newContext({
    viewport: { width: 360, height: 740 },
    hasTouch: true,
    isMobile: true,
  });
  try {
    const [name, value] = cookie.split('=');
    await ctx.addCookies([{ name, value, url: b.srv.P }]);
    const { page, errors } = await b.openIn(ctx, `/${code}`);
    const shot = async (n: string, at?: string) => {
      if (!shots) return;
      fs.mkdirSync(shots, { recursive: true });
      if (at) await page.locator(at).scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${shots}/character-${n}.png` });
    };
    await page.click('button.profile-btn');
    await page.click('.sheet-head .btn.block');
    const character = page.locator('.characters .btn');
    const groups = page.locator('.shop-groups .btn');
    await groups.first().waitFor({ timeout: 10_000 });
    const pressed = (l: typeof groups) =>
      l.evaluateAll((els) => els.map((e) => e.getAttribute('aria-pressed') === 'true'));
    const offered = async () =>
      (await page.locator('.shop-grid .shop-name').allTextContents()).map((s) => s.trim());
    const face = () =>
      page.evaluate<string>(
        `document.querySelector('.editor-preview-box canvas').toDataURL('image/png')`,
      );

    // nobody picked: everything is on show
    assert.deepEqual(await pressed(character), [false, false, true]);
    assert.deepEqual(await pressed(groups), [true, true, true]);
    const all = await offered();
    assert.ok(all.includes('Partyhut') && all.includes('Funkel-Tiara'), all.join(', '));
    const neutral = await face();
    await shot('neutral');

    // female: only her items, another face; the ? adds what is for everybody
    await character.nth(1).click();
    assert.deepEqual(await pressed(groups), [false, true, false]);
    const hers = await offered();
    assert.ok(hers.includes('Funkel-Tiara') && !hers.includes('Partyhut'), hers.join(', '));
    assert.notEqual(await face(), neutral);
    await shot('female');
    await shot('female-shop', '.shop-groups');
    await groups.nth(2).click();
    assert.ok((await offered()).includes('Partyhut'));
    await groups.nth(2).click();
    // the last group stays on
    await groups.nth(1).click();
    assert.deepEqual(await pressed(groups), [false, true, false]);

    // male: his items (a slot without any says so)
    await character.nth(0).click();
    assert.deepEqual(await pressed(groups), [true, false, false]);
    assert.ok(!(await offered()).includes('Funkel-Tiara'));
    await page.locator('.wardrobe', { hasText: 'unter' }).waitFor();
    await shot('male');
    await shot('male-shop', '.shop-groups');
    assert.ok(
      await page.evaluate<boolean>(`document.documentElement.scrollWidth <= innerWidth`),
      'fits a small phone',
    );

    // saved with the profile
    await page.locator('.editor-actions .btn.green').click();
    await host.wait(
      (m) => m.t === 'room' && m.players.some((p: any) => p.name === 'Toni' && p.gender === 'male'),
      5000,
      'the character is saved',
    );
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
    host.ws.close();
  }
});
