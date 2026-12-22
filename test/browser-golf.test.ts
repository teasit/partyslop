// ⛳ Golf on a phone in a real browser: calibrated by swings, and the ball leaves with the swing.
// test-impact: browser
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sleep, setupTable, type Msg } from './helpers.ts';
import { skip, useBrowser } from './browser-kit.ts';
import { swingSamples, type Golfer } from './fixtures/golf-swinger.ts';
import { followMin } from '../shared/golf-swing.ts';

const b = useBrowser();

test(
  'browser: the phone is a club – the shot goes out in the middle of the live swing',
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
    const rows = (o: Golfer) => {
      const k = 180 / Math.PI;
      return swingSamples(o).raw.map((x) => [
        x.t,
        x.ax,
        x.ay,
        x.az,
        // a hand is never perfectly still (all zeros: no gyroscope)
        x.alpha * k + 0.05,
        x.beta * k,
        x.gamma * k,
      ]);
    };
    await ctx.addInitScript(
      (rest) => {
        let run = 0;
        const feel = (samples: number[][]) => {
          const mine = ++run;
          const t0 = performance.now();
          let i = 0;
          const next = () => {
            if (mine !== run) return;
            const t = performance.now() - t0;
            while (i < samples.length - 1 && samples[i + 1][0] <= t) i++;
            const [, x, y, z, alpha, beta, gamma] = samples[i];
            window.dispatchEvent(
              new DeviceMotionEvent('devicemotion', {
                accelerationIncludingGravity: { x, y, z },
                rotationRate: { alpha, beta, gamma },
                interval: 16,
              }),
            );
            setTimeout(next, 16);
          };
          next();
        };
        (window as unknown as { feel: typeof feel }).feel = feel;
        feel(rest);
      },
      rows({}).slice(0, 30),
    );
    try {
      phones[0].ws.close();
      const { page, errors } = await b.openIn(ctx, `/${room.code}`);
      await host.wait(
        (m: Msg) => m.t === 'room' && m.players.some((p: Msg) => p.online && p.motion === 'ok'),
        10_000,
        'a phone with sensors',
      );
      /** the thumb on the grip, a moment of stillness, a swing */
      const swing = async (o: Golfer = {}) => {
        await page.evaluate(
          (x) => (window as unknown as { feel: (s: number[][]) => void }).feel(x),
          rows({ still: 1.6, ...o }),
        );
        await sleep(400);
        const grip = page.locator('.gf-grip.idle');
        await grip.waitFor({ timeout: 10_000 });
        await grip.dispatchEvent('pointerdown');
      };
      host.send({ t: 'select', gameId: 'golf' });
      host.send({ t: 'start', gameId: 'golf' });
      await page.locator('.gf-range .gf-grip').waitFor({ timeout: 15_000 });
      for (let i = 1; i <= 3; i++) {
        await swing();
        await host.game('calib', (v: Msg) => v.progress.some((p: Msg) => p.n === i), 15_000);
      }

      // a practice ball, then the first shot of the round: both leave while the club still moves
      const goesOut = (s: Msg, what: string) => {
        const { th, impact } = s.trace;
        assert.ok(th.length - impact < 10, `${what}: ${th.length - impact} steps after the impact`);
        assert.ok(th[th.length - 1] > -160, `${what}: still swinging through (${th.at(-1)}°)`);
        assert.ok(s.swing.follow >= followMin(s.swing.top), `${what}: followed through`);
        assert.ok(Math.abs(s.swing.top - 200) < 12, `${what}: top ${s.swing.top}`);
      };
      await swing();
      const ball = await host.event((e) => e.e === 'practice', 15_000, 'the practice ball');
      goesOut(ball.shot, 'practice');
      await page.locator('.gf-ready').click();
      await page.locator('.gf-turn .gf-grip').waitFor({ timeout: 30_000 });
      await swing();
      // the TV sees the club swing back, live
      await host.event((e) => e.e === 'pose' && e.st === 'swing' && e.th > 150, 15_000, 'the top');
      const flight = await host.game('course', (v: Msg) => !!v.shot, 15_000);
      goesOut(flight.shot, 'the shot');
      assert.equal(flight.shot.auto, false);
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
      host.close();
    }
  },
);
