// Drahtseilakt in the browser: the phone as the balancing pole, and the stick when it has no sensors.
// test-impact: browser
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { skip, useBrowser } from './browser-kit.ts';

describe('rope: the pole', { skip }, () => {
  const b = useBrowser();
  const open = async () => {
    const ctx = await b.browser.newContext({
      viewport: { width: 844, height: 390 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await b.openIn(ctx, '/preview.html?game=rope&phone=tilt&nosettle');
    await page.page.waitForSelector('html[data-preview]', { timeout: 30_000 });
    return { ...page, ctx };
  };

  test('tilting the phone to a side tilts the pole to that side', async () => {
    const { page, errors, ctx } = await open();
    /** the last pole position the phone sent, held turned by `deg` (+ = clockwise) for a while */
    const held = (deg: number) =>
      page.evaluate(async (d) => {
        const r = (d * Math.PI) / 180;
        const s = ((screen.orientation?.angle ?? 0) * Math.PI) / 180;
        const up = 9.8 * Math.cos(r),
          right = -9.8 * Math.sin(r);
        for (let i = 0; i < 25; i++) {
          const e = new Event('devicemotion') as Event & { accelerationIncludingGravity: object };
          e.accelerationIncludingGravity = {
            x: up * Math.sin(s) + right * Math.cos(s),
            y: up * Math.cos(s) - right * Math.sin(s),
            z: 1,
          };
          window.dispatchEvent(e);
          await new Promise((ok) => setTimeout(ok, 16));
        }
        const { __previewSent: sent } = globalThis as unknown as {
          __previewSent: { x?: number }[];
        };
        return sent.filter((m) => m.x !== undefined).at(-1)?.x;
      }, deg);
    try {
      assert.ok((await held(30))! > 0.9, 'right');
      assert.ok((await held(-30))! < -0.9, 'left');
      assert.ok(Math.abs((await held(0))!) < 0.01, 'level');
      assert.equal(await page.locator('pp-joystick').count(), 0, 'no stick in the way');
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  });

  test('without sensors the stick takes over', async () => {
    const { page, errors, ctx } = await open();
    try {
      // (this browser wants to be asked, and then has none)
      await page.locator('.hw-tiltbox .btn').tap();
      await page.locator('pp-joystick').waitFor({ timeout: 10_000 });
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  });
});
