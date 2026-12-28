// 🚢 Schiffe versenken in a real browser: a phone hides its fleet, aims with a finger and fires.
// test-impact: browser
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setupTable, type Msg } from './helpers.ts';
import { skip, useBrowser } from './browser-kit.ts';
import { cellsOf, type Ship } from '../shared/games/ships.ts';

const b = useBrowser();
const FLEET: Ship[] = [
  { x: 0, y: 0, len: 3, dir: 0 },
  { x: 0, y: 2, len: 3, dir: 0 },
  { x: 0, y: 4, len: 2, dir: 0 },
];

test('browser: hide the fleet, tap a cell, fire', { skip }, async () => {
  const { host, phones, room } = await setupTable(b.srv, ['Pia', 'Ben']);
  const [pia, ben] = phones;
  const ctx = await b.browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const [name, value] = pia.cookie.split('=');
  await ctx.addCookies([{ name, value, url: b.srv.P }]);
  pia.ws.close();
  const { page, errors } = await b.openIn(ctx, `/${room.code}`);
  try {
    await host.wait(
      (m: Msg) => m.t === 'room' && m.players.filter((p: Msg) => p.online).length === 2,
      10_000,
      'both phones',
    );
    host.send({ t: 'start', gameId: 'ships', settings: { mode: 'turns', sea: 'small' } });
    await host.game('intro');
    host.send({ t: 'next' });
    await host.game('place');
    ben.ws.send({ t: 'game', a: 'fleet', ships: FLEET, ready: true });
    await page.locator('.svp-box canvas').waitFor({ timeout: 15_000 });
    const [shuffle, ready] = [0, 1].map((i) => page.locator('.svp-row .btn').nth(i));
    await shuffle.tap();
    await ready.tap();

    let v = await host.game('battle', (d) => d.phase === 'aim');
    // Ben shoots until it is Pia's turn
    for (let cell = 0; v.turn === ben.pid; cell++) {
      const { round } = v;
      ben.ws.send({ t: 'game', a: 'fire', aims: [{ sea: pia.pid, cell }] });
      await host.game('battle', (d) => d.phase === 'fire' && d.round === round);
      host.send({ t: 'next' });
      v = await host.game('battle', (d) => d.phase === 'aim' && d.round === round + 1);
    }
    const fire = page.locator('.svp-fire');
    await page.locator('.svp-status.mine').waitFor({ timeout: 10_000 });
    assert.ok(await fire.isDisabled(), 'no target yet');
    // the camera flies to Ben's sea; a tap in the middle of the picture lands on it
    const box = (await page.locator('.svp-touch').boundingBox())!;
    await assert.doesNotReject(async () => {
      for (let i = 0; i < 20 && (await fire.isDisabled()); i++) {
        await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
        await page.waitForTimeout(250);
      }
    });
    await fire.tap();
    const shot = await host.game('battle', (d) => d.phase === 'fire' && d.turn !== ben.pid);
    const [s] = shot.volley.shots;
    assert.equal(s.by, pia.pid);
    assert.equal(s.sea, ben.pid);
    assert.equal(s.hit, FLEET.flatMap((f) => cellsOf(f, 7)).includes(s.cell));
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
    host.close();
    ben.ws.close();
  }
});
