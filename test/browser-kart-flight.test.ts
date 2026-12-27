// 🏎️ Vollgas on the TV in a real browser: the flight over the track before the countdown.
// test-impact: browser
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { skip, useBrowser } from './browser-kit.ts';

const b = useBrowser();

test('browser: no names float in the flight over the track', { skip }, async () => {
  // pixi writes a name to a 2D canvas when it is first in the picture: was that in the flight?
  const { page, errors, close } = await b.open(
    '/preview.html?game=kart&fixture=fly&nosettle',
    undefined,
    (p) =>
      p.addInitScript(() => {
        const w = window as unknown as { written: { text: string; flight: boolean }[] };
        w.written = [];
        for (const c of [CanvasRenderingContext2D, OffscreenCanvasRenderingContext2D]) {
          const { fillText } = c.prototype;
          c.prototype.fillText = function (this: CanvasRenderingContext2D, text: string, ...at) {
            w.written.push({ text, flight: !!document.querySelector('.kt-play.fly') });
            return fillText.call(this, text, ...at);
          } as typeof fillText;
        }
      }),
  );
  try {
    await page.locator('.kt-play.fly').waitFor({ timeout: 20_000 });
    // the arrow under a name: only the tags over the karts have it
    const arrows = () =>
      page.evaluate(() =>
        (window as unknown as { written: { text: string; flight: boolean }[] }).written.filter(
          (x) => x.text === '▼',
        ),
      );
    // the flight is over: now the names are over the karts on the grid
    await page.waitForFunction(
      () =>
        !document.querySelector('.kt-play.fly') &&
        (window as unknown as { written: { text: string }[] }).written.some((x) => x.text === '▼'),
      undefined,
      { timeout: 30_000 },
    );
    assert.deepEqual(
      (await arrows()).filter((x) => x.flight),
      [],
      'no name in the flight',
    );
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
});
