// 🌐 The selfie editor on the phone: a new picture is cut out and – optionally – lined up; 📷 / 📁 on
// a picture that is already there asks whether to edit it.
// test-impact: browser
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import sharp from 'sharp';
import type { Page } from 'playwright-core';
import { newDevice, openHost, req } from './helpers.ts';
import { skip, useBrowser } from './browser-kit.ts';

const b = useBrowser();
/** SHOTS=<folder>: keeps pictures of the steps, to look at. */
const shots = process.env.SHOTS;

/** A drawn face, its eyes low and tilted. */
const FACE = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400">
  <rect width="400" height="400" fill="#7f93a5"/>
  <g transform="rotate(8 200 200)">
    <ellipse cx="200" cy="195" rx="118" ry="170" fill="#e2b08e"/>
    <path d="M82 170Q90 25 200 22Q310 25 318 170Q200 90 82 170Z" fill="#5a3420"/>
    <circle cx="152" cy="225" r="13" fill="#23150e"/><circle cx="248" cy="225" r="13" fill="#23150e"/>
    <path d="M165 298Q200 322 235 298" stroke="#a8433c" stroke-width="11" fill="none"/>
  </g></svg>`;

/** Drags a mark of the align step (head grid, art pixels). */
async function drag(page: Page, from: [number, number], to: [number, number]) {
  const box = (await page.locator('.align-canvas').boundingBox())!;
  const at = ([x, y]: [number, number]): [number, number] => [
    box.x + ((x + 2) / 44) * box.width,
    box.y + ((y + 2) / 44) * box.height,
  ];
  await page.mouse.move(...at(from));
  await page.mouse.down();
  await page.mouse.move(...at(to), { steps: 4 });
  if (shots) await page.screenshot({ path: `${shots}/selfie-drag.png` });
  await page.mouse.up();
}

test('browser: a selfie is lined up, and edited again later', { skip }, async () => {
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const host = await openHost(b.srv);
  const { code } = await host.wait((m) => m.t === 'room');
  const cookie = await newDevice(b.srv, code);
  await req('POST', `${b.srv.P}/api/profiles`, { cookie, body: { name: 'Toni' } });
  for (const [slot, id] of [
    ['glasses', 'glasses-sun'],
    ['hair', 'hair-afro'],
  ]) {
    await req('POST', `${b.srv.P}/api/shop/buy`, { cookie, body: { id } });
    const r = await req('POST', `${b.srv.P}/api/profile/equip`, { cookie, body: { slot, id } });
    assert.equal(r.status, 200, r.text);
  }
  const png = await sharp(Buffer.from(FACE)).png().toBuffer();
  const file = { name: 'ich.png', mimeType: 'image/png', buffer: png };
  const ctx = await b.browser.newContext({
    viewport: { width: 360, height: 740 },
    hasTouch: true,
    isMobile: true,
  });
  try {
    const [name, value] = cookie.split('=');
    await ctx.addCookies([{ name, value, url: b.srv.P }]);
    const { page, errors } = await b.openIn(ctx, `/${code}`);
    const shot = async (n: string) => {
      if (!shots) return;
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${shots}/selfie-${n}.png` });
    };
    const profile = async () =>
      (await req('GET', `${b.srv.P}/api/profile/details`, { cookie })).json.profile;
    const saved = async (what: string, ok: (p: any) => boolean) => {
      for (let i = 0; i < 100; i++) {
        const p = await profile();
        if (ok(p)) return p;
        await page.waitForTimeout(50);
      }
      return assert.fail(`${what}: ${JSON.stringify(await profile())}`);
    };
    const choice = page.locator('.picture-choice');
    const align = page.locator('.align');
    const cutOut = () => page.click('.sticker:not(.align) .sticker-actions .btn.green');

    await page.click('button.profile-btn');
    await page.click('.sheet-head .btn.block');
    const gallery = page.locator('.pic-buttons .btn').nth(1);
    await gallery.waitFor();

    // no picture yet: straight to the gallery
    let chooser = page.waitForEvent('filechooser');
    await gallery.click();
    await (await chooser).setFiles(file);
    await cutOut();
    await align.waitFor();
    await shot('align');
    await drag(page, [14.5, 18], [14, 21]);
    await drag(page, [25.5, 18], [25, 23]);
    await align.locator('.btn.green').click();
    await shot('editor');
    await page.locator('.editor-actions .btn.yellow').click();
    const first = await saved('lined up', (p) => p.avatar && p.fits?.idle);
    const near = (p: number[], q: number[]) =>
      assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.6, `${p} is not ${q}`);
    near(first.fits.idle.eyes[0], [14, 21]);
    near(first.fits.idle.eyes[1], [25, 23]);
    near(first.fits.idle.mouth, [20, 28]);

    // the emotions: this one has no picture of its own, and lining it up is optional
    await page.click('button.profile-btn');
    await page.click('.sheet-head .btn.block');
    const happy = page.locator('.emo-cell').first();
    chooser = page.waitForEvent('filechooser');
    await happy.locator('.btn').nth(1).click();
    await (await chooser).setFiles(file);
    await cutOut();
    await align.locator('.btn.ghost').click();
    const second = await saved('without marks', (p) => p.faces.happy);
    assert.equal(second.fits.happy, undefined);

    // now it has one: asked first; editing it only to line it up keeps the picture
    await happy.locator('.btn').first().click();
    await choice.waitFor();
    await shot('choice');
    await choice.locator('.btn.yellow').click();
    await cutOut();
    await drag(page, [20, 28], [21, 30]);
    await align.locator('.btn.green').click();
    const third = await saved('edited', (p) => p.fits.happy);
    assert.equal(third.faces.happy, second.faces.happy, 'the same picture');
    near(third.fits.happy.mouth, [21, 30]);

    // or a new one after all
    await happy.locator('.btn').nth(1).click();
    chooser = page.waitForEvent('filechooser');
    await choice.locator('.btn.block').last().click();
    await chooser;
    await choice.waitFor({ state: 'detached' });
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
    host.ws.close();
  }
});
