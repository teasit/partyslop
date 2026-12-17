// 🛶 Kanu-Cup on a phone in a real browser: the calibration and the paddle from motion events.
// test-impact: browser
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sleep, setupTable, type Msg } from './helpers.ts';
import { skip, useBrowser } from './browser-kit.ts';
import { calibrating, paddler } from './fixtures/kanu-paddler.ts';
import type { ImuSample } from '../shared/bowling-swing.ts';

const b = useBrowser();

test(
  'browser: the phone is a paddle – calibrated and pulled by its sensors',
  { skip },
  async () => {
    const { host, phones, room } = await setupTable(b.srv, ['Pia']);
    const ctx = await b.browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const [name, value] = phones[0].cookie.split('=');
    await ctx.addCookies([{ name, value, url: b.srv.P }]);
    const rows = (s: ImuSample[]) => {
      const k = 180 / Math.PI;
      return s.map((x) => [x.t, x.ax, x.ay, x.az, x.gx * k, x.gy * k, x.gz * k]);
    };
    // the page gets the samples as a browser would send them. Alpha is x here as on Android – this
    // user agent makes the page expect the order of the spec, so the calibration has to find it out.
    await ctx.addInitScript(
      (rest) => {
        let run = 0;
        (window as unknown as { feel: (s: number[][]) => void }).feel = (samples) => {
          const mine = ++run;
          const t0 = performance.now();
          let i = 0;
          const next = () => {
            if (mine !== run) return;
            const t = performance.now() - t0;
            while (i < samples.length - 1 && samples[i + 1][0] <= t) i++;
            const [, ax, ay, az, alpha, beta, gamma] = samples[i];
            window.dispatchEvent(
              new DeviceMotionEvent('devicemotion', {
                accelerationIncludingGravity: { x: ax, y: ay, z: az },
                rotationRate: { alpha, beta, gamma },
                interval: 16,
              }),
            );
            setTimeout(next, 16);
          };
          next();
        };
        // held still until the calibration
        (window as unknown as { feel: (s: number[][]) => void }).feel(rest);
      },
      rows(calibrating().slice(0, 60)),
    );
    try {
      phones[0].ws.close();
      const { page, errors } = await b.openIn(ctx, `/${room.code}`);
      const feel = (s: ImuSample[]) =>
        page.evaluate(
          (x) => (window as unknown as { feel: (s: number[][]) => void }).feel(x),
          rows(s),
        );
      await host.wait(
        (m: Msg) => m.t === 'room' && m.players.some((p: Msg) => p.online && p.motion === 'ok'),
        10_000,
        'a phone with sensors',
      );
      host.send({ t: 'select', gameId: 'kanu' });
      host.send({ t: 'start', gameId: 'kanu', settings: { training: true } });
      await page.locator('.kn-calib .kn-ring').waitFor({ timeout: 15_000 });
      await feel(calibrating());
      const tv = await host.game('training', (v: Msg) => v.step === 'test', 20_000);
      assert.equal(await page.evaluate(() => localStorage.getItem('pp_axis_order')), 'xyz');
      const left = paddler({ way: 0.5, T: 1, n: 7, side: () => -1 });
      await sleep(tv.goAt - Date.now());
      await feel(left.samples);
      await page.locator('.kn-review-strokes').waitFor({ timeout: 20_000 });
      const strokes = host.msgs.flatMap((m: Msg) => (m.t === 'gameEvent' && m.data.s) || []);
      assert.ok(strokes.length >= 6 && strokes.length <= 8, `${strokes.length} of 7 strokes`);
      assert.ok(
        strokes.every((s: Msg) => s[1] === -1),
        'all on the left',
      );
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
      host.close();
    }
  },
);
