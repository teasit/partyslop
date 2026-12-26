// ◀ The phone's back gesture in a real browser: it always ends in the lobby.
// test-impact: browser
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, type Page } from 'playwright-core';
import { findChromium } from '../scripts/chromium.ts';
import { newHost } from './helpers.ts';
import { skip, useBrowser } from './browser-kit.ts';

const b = useBrowser();
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const LOBBY = /\/[A-Z]{5}$/;

/** The gesture (page.goBack would wait for a page load that never comes). */
const back = (page: Page) => page.evaluate(`void setTimeout(() => history.back())`);
const inLobby = async (page: Page) => {
  await page.waitForSelector('.remote-fab:visible', { timeout: 10_000 });
  await page.waitForSelector('.sheet-bg, .p-page, .arcade', { state: 'detached', timeout: 5_000 });
  assert.match(new URL(page.url()).pathname, LOBBY);
};

test('back closes what is open and stays in the lobby', { skip, timeout: 90_000 }, async () => {
  const { cookie } = await newHost(b.srv, 'BackHost');
  const [name, value] = cookie.split('=');
  const ctx = await b.browser.newContext(PHONE);
  await ctx.addCookies([{ name, value, url: b.srv.P }]);
  try {
    const { page, errors } = await b.openIn(ctx, '/?host');
    await page.waitForURL(LOBBY, { timeout: 10_000 });
    await inLobby(page);
    await page.evaluate(`window.__same = true`);

    // the shop over the profile: one gesture, both are gone
    await page.click('.profile-btn');
    await page.click('.shop-btn');
    await page.waitForSelector('.p-page');
    await back(page);
    await inLobby(page);

    await page.click('.arcade-btn');
    await page.waitForSelector('.arcade');
    await back(page);
    await inLobby(page);

    // the profile editor is a screen of its own
    await page.click('.profile-btn');
    await page.click('.sheet-who button');
    await page.waitForSelector('.editor-actions');
    await back(page);
    await page.waitForSelector('.editor-actions', { state: 'detached', timeout: 5_000 });
    await inLobby(page);

    // the TV picture coming and going leaves no trace in the history
    const entries = () => page.evaluate(`history.length`);
    await page.click('.remote-fab');
    const before = await entries();
    await page.locator('.remote .tv-btn').first().click();
    await page.waitForSelector('.tv-full');
    assert.equal(await entries(), before);
    await back(page);
    await page.waitForSelector('.tv-full', { state: 'detached', timeout: 5_000 });
    await inLobby(page);
    assert.equal(await page.evaluate(`window.__same`), true, 'the page was never left');
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test('back on the way in: the start page, or the open lobby', { skip }, async () => {
  const { cookie } = await newHost(b.srv, 'BackHost2');
  const ctx = await b.browser.newContext(PHONE);
  try {
    const { page } = await b.openIn(ctx, '/');
    await page.click('.landing-btn.yellow');
    await page.waitForSelector('.code-input');
    await back(page);
    await page.waitForSelector('.landing');
    // in a lobby by now: the same gesture leads into it
    const [name, value] = cookie.split('=');
    await ctx.addCookies([{ name, value, url: b.srv.P }]);
    await page.click('.landing-btn.cyan');
    await page.waitForURL(LOBBY, { timeout: 10_000 });
    await inLobby(page);
    // a tap, then back twice without a touch in between: past the lobby's page, to the start page that opened it
    // (and from there straight into the lobby again)
    await page.click('.p-logo');
    await back(page);
    await page.waitForTimeout(300);
    await inLobby(page);
    await back(page);
    await page.waitForTimeout(1_000);
    await inLobby(page);
  } finally {
    await ctx.close();
  }
});

test('back to a page the browser kept frozen while it loaded', { skip }, async () => {
  const { cookie } = await newHost(b.srv, 'BackHost3');
  // Playwright turns the back/forward cache off
  const browser = await chromium.launch({
    executablePath: findChromium()!,
    ignoreDefaultArgs: ['--disable-back-forward-cache'],
  });
  try {
    const ctx = await browser.newContext(PHONE);
    const [name, value] = cookie.split('=');
    await ctx.addCookies([{ name, value, url: b.srv.P }]);
    const page = await ctx.newPage();
    await page.goto(`${b.srv.P}/`);
    await page.click('.landing-btn.cyan');
    await page.waitForURL(LOBBY, { timeout: 10_000 });
    await inLobby(page);
    await back(page);
    await page.waitForTimeout(1_000);
    await inLobby(page);
  } finally {
    await browser.close();
  }
});
