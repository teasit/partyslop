// 🎪 Autoscooter in a real browser: the TV and a phone draw the same round, the phone drives its own car
// until it is off the platform, then it watches.
// test-impact: browser
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setupTable, sleep, type Msg } from './helpers.ts';
import { skip, useBrowser } from './browser-kit.ts';
import { createBotBrain, type BotMsg } from '../server/botbrain.ts';

const b = useBrowser();

test('browser: over the edge with the phone, then watching the others', { skip }, async () => {
  const { host, phones, room } = await setupTable(b.srv, ['Pia', 'Bot', 'Bit']);
  // the bots stand still until the own car is out: otherwise both of them may be off before it
  let fallen = false;
  for (const bot of phones.slice(1)) {
    const brain = createBotBrain({
      send: (m: BotMsg) => {
        if (fallen || m.a !== 'pad') bot.ws.send({ t: 'game', ...m });
      },
      speed: 1,
    });
    bot.ws.ws.on('message', (d) => brain.onMessage(JSON.parse(String(d))));
  }
  const ctx = await b.browser.newContext({
    viewport: { width: 844, height: 390 },
    hasTouch: true,
    isMobile: true,
  });
  const [name, value] = phones[0].cookie.split('=');
  await ctx.addCookies([{ name, value, url: b.srv.P }]);
  phones[0].ws.close();
  const { page, errors } = await b.openIn(ctx, `/${room.code}`);
  try {
    await host.wait(
      (m: Msg) => m.t === 'room' && m.players.filter((p: Msg) => p.online).length === 3,
      10_000,
      'all phones',
    );
    host.send({ t: 'start', gameId: 'scooter', settings: { rounds: 1, chips: 'lots' } });
    await host.game('intro');
    host.send({ t: 'next' });
    const play = await host.game('play');
    await page.locator('.as-pad .as-3d canvas').waitFor({ timeout: 15_000 });
    const shot = async (n: string) => {
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${n}.png` });
    };
    // on the grid: no chips, the boost button says so once it runs
    assert.ok(await page.locator('pp-button.as-boost.empty').isVisible());
    await sleep(Math.max(0, play.goAt - Date.now()) + 300);
    await shot('scooter-start');
    // full speed ahead, over the middle and off the other side, between the two bots
    await page.keyboard.down('w');
    await page.locator('.as-pad.watching').waitFor({ timeout: 30_000 });
    fallen = true;
    await page.keyboard.up('w');
    await shot('scooter-out');
    const brk = await host.game('break', () => true, 100_000);
    assert.equal(brk.results.length, 3);
    assert.notEqual(brk.results[0].pid, phones[0].pid);
    await page.locator('.as-pbreak').waitFor({ timeout: 5000 });
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
    host.close();
    for (const p of phones.slice(1)) p.ws.close();
  }
});
