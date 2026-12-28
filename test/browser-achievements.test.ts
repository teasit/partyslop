// 🌐 An achievement on the phone and on a PC: one slim line in the height of the header bar that
// covers nothing of the game, and several at once take turns.
// test-impact: browser
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setupTable } from './helpers.ts';
import { skip, useBrowser } from './browser-kit.ts';

const b = useBrowser();

const SCREENS = {
  phone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
  sideways: { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true },
  pc: { viewport: { width: 1440, height: 810 } },
};

test('browser: achievements are one slim line and take turns', { skip }, async () => {
  const { phones, room } = await setupTable(b.srv, Object.keys(SCREENS));
  await Promise.all(
    Object.entries(SCREENS).map(async ([screen, options], i) => {
      const ctx = await b.browser.newContext(options);
      try {
        const [name, value] = phones[i].cookie.split('=');
        await ctx.addCookies([{ name, value, url: b.srv.P }]);
        // the page's connection, to hand it messages as if the server had sent them
        await ctx.addInitScript(() => {
          const w = window as unknown as { conn: WebSocket };
          const Real = window.WebSocket;
          window.WebSocket = class extends Real {
            constructor(url: string | URL, protocols?: string | string[]) {
              super(url, protocols);
              w.conn = this;
            }
          };
        });
        phones[i].ws.close();
        const { page, errors } = await b.openIn(ctx, `/${room.code}`);
        await page.locator('.profile-btn:visible, .pc-profile:visible').first().waitFor();
        await page.evaluate(() => {
          const { conn } = window as unknown as { conn: WebSocket };
          const send = (ach: object) =>
            conn.dispatchEvent(
              new MessageEvent('message', { data: JSON.stringify({ t: 'achievement', ach }) }),
            );
          const long = 'Ein Erfolg mit einem wirklich sehr langen Namen, der nirgends hinpasst';
          send({ key: 'x:1', icon: '🥇', name: long, first: true, items: ['Krone'] });
          send({ key: 'x:2', icon: '🎈', name: 'Zweiter', first: false });
        });
        const line = page.locator('.ach-line');
        // (slid in)
        await line.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
        const box = (await line.boundingBox())!;
        assert.equal(await line.count(), 1, `${screen}: one at a time`);
        assert.equal(await line.locator('img, canvas').count(), 2, `${screen}: icon and gift`);
        assert.ok(box.y >= 0 && box.y + box.height <= 60, `${screen}: ${JSON.stringify(box)}`);
        assert.ok(box.x + box.width <= options.viewport.width, `${screen}: ${JSON.stringify(box)}`);
        await line.filter({ hasText: 'Zweiter' }).waitFor({ timeout: 5_000 });
        assert.equal(await line.count(), 1, `${screen}: the next one takes its place`);
        assert.equal(await line.locator('img, canvas').count(), 1, `${screen}: no gift`);
        if (process.env.SHOTS)
          await page.screenshot({ path: `${process.env.SHOTS}/achievement-${screen}.png` });
        await line.waitFor({ state: 'detached', timeout: 5_000 });
        assert.deepEqual(errors, [], screen);
      } finally {
        await ctx.close();
      }
    }),
  );
});
