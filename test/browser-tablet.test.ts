// 📱 A tablet (a big touch screen) in a real browser: the lobby's owner hosts and plays on it.
// test-impact: browser
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hostCookie, openHost, type Client } from './helpers.ts';
import { skip, useBrowser } from './browser-kit.ts';

const b = useBrowser();

test(
  'browser: the owner plays on a tablet – the host screen fills the lobby, a touch pad the screen',
  { skip },
  async () => {
    const { cookie } = await hostCookie(b.srv);
    const ctx = await b.browser.newContext({
      viewport: { width: 1350, height: 770 },
      screen: { width: 1350, height: 840 },
      hasTouch: true,
      isMobile: true,
    });
    const [name, value] = cookie.split('=');
    await ctx.addCookies([{ name, value, url: b.srv.P }]);
    let host: Client | null = null;
    try {
      const { page, errors } = await b.openIn(ctx, '/?host');
      await page.waitForURL(/\/tv\/[A-Z]{5}$/, { timeout: 10_000 });
      await page.click('.play-here', { timeout: 10_000 });
      const lobby = () =>
        page.waitForFunction(`document.body.matches('.pc.pc-solo')`, null, { timeout: 10_000 });
      const paneWidth = () =>
        page.evaluate<number>(
          `document.querySelector('.tv-pane').getBoundingClientRect().width / innerWidth`,
        );
      // the lobby: no phone page next to the host screen
      await lobby();
      assert.equal(await paneWidth(), 1);
      assert.equal(
        await page.locator('.p-main:visible, .p-header:visible, .remote-fab:visible').count(),
        0,
      );
      assert.equal(await page.locator('.topbar .pc-host-only:visible').count(), 1);
      const code = new URL(page.url()).pathname.slice(1);
      const tv = (host = await openHost(b.srv, code, cookie));
      tv.send({ t: 'addBot' });
      // a round of `gameId`, controlled from the lobby's TV
      const play = async (gameId: string, settings: object) => {
        tv.send({ t: 'select', gameId });
        await tv.wait(
          (m) => m.t === 'room' && m.selectedGame === gameId && m.players?.length >= 2,
          5_000,
          `${gameId} selected with the owner and a bot`,
        );
        tv.send({ t: 'start', gameId, settings });
        await tv.game('intro');
        tv.send({ t: 'next' });
      };

      // a game with a touch pad: the pad is the whole screen, no top bar over its buttons
      await play('blast', { rounds: 1, roundTime: 90, items: ['bomb'], startKit: 'basic' });
      await page.waitForSelector('.bl-pad:not(.pad-desk) pp-joystick', { timeout: 15_000 });
      await page.waitForFunction(`!document.body.matches('.pc')`, null, { timeout: 5_000 });
      assert.equal(await page.locator('.topbar:visible, .emote-float:visible').count(), 0);
      assert.equal(await page.locator('.remote-fab:visible').count(), 1, 'the owner can end it');
      tv.send({ t: 'abort' });
      // … and after it the lobby fills the page again
      await lobby();
      assert.equal(await paneWidth(), 1);

      // a game played on the phone's page: a column next to the picture, under the top bar
      await play('quiz', { rounds: 3 });
      await page.waitForFunction(`document.body.matches('.pc.tv-split:not(.pc-watch, .pc-solo)')`);
      assert.equal(await page.locator('.topbar .topbar-abort:visible').count(), 1);
      assert.equal(await page.locator('.p-header:visible, .remote-fab:visible').count(), 0);
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
      host?.close();
    }
  },
);
