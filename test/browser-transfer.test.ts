// 🌐 A character moves to another server (client/js/player/transfer.ts): the new server's picker opens
// the old one in a window, a tap there, and the phone plays on with its character.
// test-impact: browser
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adminReq, newDevice, openHost, req, type TestServer } from './helpers.ts';
import { skip, useBrowser } from './browser-kit.ts';

const a = useBrowser();
const b = useBrowser();

test('browser: a character comes along from another server', { skip }, async () => {
  const lobby = async (srv: TestServer) => {
    const host = await openHost(srv);
    const { code } = await host.wait((m) => m.t === 'room');
    return { host, code: code as string };
  };
  const old = await lobby(a.srv);
  const neu = await lobby(b.srv);
  await adminReq(b.srv, 'POST', '/api/admin/servers', { url: a.srv.P });

  // the same phone knows both servers (localhost and 127.0.0.1: the cookies of ports are shared)
  const there = a.srv.P.replace('127.0.0.1', 'localhost');
  const cookie = await newDevice(a.srv, old.code);
  await req('POST', `${a.srv.P}/api/profiles`, { cookie, body: { name: 'Anna' } });
  const ctx = await b.browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  await ctx.addCookies([{ name: 'pp_token', value: cookie.split('=')[1], url: there }]);
  const { page, errors } = await b.openIn(ctx, `/${neu.code}`);

  await page.click('.transfer-group summary');
  // the trusted server is a button; its address in this test is the one with the phone's cookie
  await page.locator('.transfer > .btn.ghost').waitFor();
  await page.fill('.transfer input', there);
  const [win] = await Promise.all([
    ctx.waitForEvent('page'),
    page.click('.transfer button[type=submit]'),
  ]);
  await win.locator('.vip-who', { hasText: 'Anna' }).waitFor();
  assert.equal(await win.locator('.transfer-server').textContent(), b.srv.P.slice(7));
  await Promise.all([win.waitForEvent('close'), win.click('button[type=submit]')]);

  await page.locator('.profile-btn').waitFor();
  const token = (await ctx.cookies(b.srv.P)).find((c) => c.name === 'pp_token')?.value;
  const me = await req('GET', `${b.srv.P}/api/me`, { cookie: `pp_token=${token}` });
  assert.equal(me.json.profile.name, 'Anna');
  assert.deepEqual(errors, []);

  // opened by hand, the page gives nothing away
  const alone = await b.openIn(ctx, '/transfer?to=https://evil.example&nonce=12345678');
  await alone.page.locator('.err').waitFor();
  assert.equal(await alone.page.locator('button[type=submit]').count(), 0);
  await ctx.close();
  old.host.close();
  neu.host.close();
});
