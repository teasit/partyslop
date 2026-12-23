// 🏎️ Vollgas on a phone in a real browser: a race with the controls, and the sound of the karts.
// test-impact: browser
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setupTable, type Msg } from './helpers.ts';
import { skip, useBrowser } from './browser-kit.ts';
import { createBotBrain, type BotMsg } from '../server/botbrain.ts';

const b = useBrowser();

test('browser: the phone hears the race once its sound is turned on', { skip }, async () => {
  const { host, phones, room } = await setupTable(b.srv, ['Pia', 'Bot']);
  const brain = createBotBrain({
    send: (m: BotMsg) => phones[1].ws.send({ t: 'game', ...m }),
    speed: 1,
  });
  phones[1].ws.ws.on('message', (d) => brain.onMessage(JSON.parse(String(d))));
  const ctx = await b.browser.newContext({
    viewport: { width: 844, height: 390 },
    hasTouch: true,
    isMobile: true,
  });
  const [name, value] = phones[0].cookie.split('=');
  await ctx.addCookies([{ name, value, url: b.srv.P }]);
  // counts the tones that go on until they are stopped: the engines
  await ctx.addInitScript(() => {
    const w = window as unknown as { engines: Set<OscillatorNode> };
    w.engines = new Set();
    const { start, stop } = OscillatorNode.prototype;
    OscillatorNode.prototype.start = function (t) {
      w.engines.add(this);
      start.call(this, t);
    };
    OscillatorNode.prototype.stop = function (t) {
      w.engines.delete(this);
      stop.call(this, t);
    };
  });
  const engines = (n: number) =>
    page.waitForFunction(
      (want) => (window as unknown as { engines: Set<unknown> }).engines.size === want,
      n,
      { timeout: 15_000 },
    );
  phones[0].ws.close();
  const { page, errors } = await b.openIn(ctx, `/${room.code}`);
  try {
    await host.wait(
      (m: Msg) => m.t === 'room' && m.players.filter((p: Msg) => p.online).length === 2,
      10_000,
      'both phones',
    );
    host.send({
      t: 'start',
      gameId: 'kart',
      settings: { races: 1, laps: 1, track: 'neon', steer: 'touch', items: true },
    });
    await host.game('intro');
    host.send({ t: 'next' });
    const race = await host.game('race');
    const sound = page.locator('.kt-sound');
    await sound.waitFor({ timeout: 15_000 });
    // it drives on its own: past the start signal the speed goes up
    await page.waitForFunction(
      () => parseInt(document.querySelector('.kt-speed')?.textContent || '0') > 20,
      undefined,
      { timeout: Math.max(0, race.goAt - Date.now()) + 15_000 },
    );
    await engines(0);
    // a phone starts silent; on: the own engine and the kart next to it
    await sound.tap();
    await engines(2);
    await sound.tap();
    await engines(0);
    assert.deepEqual(errors, []);
  } finally {
    brain.stop();
    host.close();
    for (const p of phones) p.ws.close();
    await ctx.close();
  }
});
