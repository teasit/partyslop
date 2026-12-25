// 🔪 Halbe-Halbe in a real browser: the food on the board while it is cut.
// test-impact: browser
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { skip, useBrowser } from './browser-kit.ts';
import { KNIFE_MS, shownAt } from '../shared/games/halbe.ts';

const b = useBrowser();

test('browser: the food is seen before, during and after every cut', { skip }, async () => {
  const { page, errors, close } = await b.open('/preview.html?game=halbe&fixture=result&nosettle');
  await page.waitForSelector('html[data-preview="ready"]', { timeout: 20_000 });
  const cuts = await page.locator('.hh-cut').count();
  assert.ok(cuts > 1, 'cuts that are shown one after the other');
  const last = shownAt(cuts - 1);
  const times = [0, shownAt(0) - KNIFE_MS / 2, shownAt(0) + 50, last - KNIFE_MS / 2, last + 400];
  // every animation of the page is put to the same moment: what each board shows then
  const seen = await page.evaluate(
    (at) =>
      at.map((ms) => {
        for (const a of document.getAnimations()) {
          a.pause();
          a.currentTime = ms;
        }
        const shows = (el: Element) => getComputedStyle(el).opacity === '1';
        return [...document.querySelectorAll('.hh-cut')].map((board) => ({
          whole: shows(board.querySelector('.hh-whole')!),
          pieces: [...board.querySelectorAll('.hh-piece .hh-pic')].every(shows),
        }));
      }),
    times,
  );
  seen.forEach((boards, i) =>
    boards.forEach((s, k) =>
      assert.notEqual(s.whole, s.pieces, `board ${k} at ${times[i]} ms: whole or in pieces`),
    ),
  );
  assert.ok(
    seen[0].every((s) => s.whole),
    'nothing is cut at first',
  );
  assert.ok(
    seen.at(-1)!.every((s) => s.pieces),
    'everything is cut at last',
  );
  assert.deepEqual(errors, []);
  await close();
});
