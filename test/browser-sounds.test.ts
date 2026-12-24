// 🔊 The soundboard (/preview.html?sounds): every sound of the library plays in a real browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FX_NAMES } from '../shared/fx.ts';
import { skip, useBrowser } from './browser-kit.ts';

const b = useBrowser();

test(
  'browser: the soundboard has every sound, and a click on each one plays it',
  { skip },
  async () => {
    const { page, errors } = await b.open('/preview.html?sounds', undefined, (p) =>
      p.addInitScript(`{
      window.__played = 0;
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...a) {
        if (this.buffer?.sampleRate === 24000) window.__played++;
        return start.apply(this, a);
      };
    }`),
    );
    await page.waitForSelector('html[data-preview=ready]', { timeout: 20_000 });
    const tiles = page.locator('.snd button:has(canvas)');
    assert.equal(await tiles.count(), FX_NAMES.length);
    await page.evaluate(`document.querySelectorAll('.snd button').forEach((el) => {
    if (el.querySelector('canvas')) el.click();
  })`);
    assert.equal(await page.evaluate('window.__played'), FX_NAMES.length);
    assert.deepEqual(errors, []);
  },
);
