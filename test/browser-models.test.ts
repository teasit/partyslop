// 🌐 The gallery of the model packs in a real browser: every pack and scene is drawn with PixiJS 3D.
// test-impact: browser
import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { packIds, loadPacks } from '../scripts/model-packs.ts';
import { skip, useBrowser } from './browser-kit.ts';

const b = useBrowser();

test('browser: the gallery shows every model pack and its scenes', { skip }, async () => {
  const ctx = await b.context();
  const urls = (await loadPacks()).flatMap((p) => [
    `/preview.html?models=${p.id}&still`,
    `/preview.html?models=${p.id}&still&model=${p.models[0].id}`,
    ...(p.scenes ?? []).map((s) => `/preview.html?models=${p.id}&still&scene=${s.id}`),
  ]);
  assert.ok(urls.length >= packIds().length);
  for (const url of urls) {
    const { page, errors, close } = await b.openIn(ctx, url);
    await page.waitForSelector('html[data-preview]', { timeout: 20_000 });
    const own = await page.evaluate<string[]>(`window.__previewErrors`);
    // the 3D picture right of the list is not just the sky
    const shot = await page.screenshot({ clip: { x: 260, y: 0, width: 1000, height: 720 } });
    const { channels } = await sharp(shot).stats();
    assert.ok(Math.max(...channels.map((c) => c.stdev)) > 5, `${url}: nothing is drawn`);
    // a picture for looking at: SHOTS=shots/gallery node --test test/browser-models.test.ts
    if (process.env.SHOTS)
      await page.screenshot({
        path: `${process.env.SHOTS}/${url.replace(/\W+/g, '-').slice(14)}.png`,
      });
    await close();
    assert.deepEqual([...errors, ...own], [], url);
  }
  await ctx.close();
});

test(
  'browser: every page loads PixiJS once (two copies: PixiJS 3D draws nothing)',
  { skip },
  async () => {
    for (const path of ['/preview.html?models=basics', '/tv', '/demo.html']) {
      const { page, errors, close } = await b.open(path);
      await page.waitForFunction(`document.readyState === 'complete'`);
      const maps = await page.evaluate<number>(
        `document.querySelectorAll('script[type=importmap]').length`,
      );
      assert.equal(maps, 1, `${path}: ${maps} import maps`);
      assert.deepEqual(errors, [], path);
      await close();
    }
  },
);
