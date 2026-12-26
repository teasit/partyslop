// 🌐 Emoji on a device without an emoji font (a Raspberry Pi OS Lite box behind the TV): the page
// brings its own. fontconfig hides the colour fonts of this machine from the browser.
// test-impact: browser
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Page } from 'playwright-core';
import { skip, useBrowser } from './browser-kit.ts';
import { DEFAULT_EMOJIS } from '../server/emotes.ts';

/** SHOTS=<folder>: keeps pictures, to look at. */
const shots = process.env.SHOTS;
const FONT = 'noto-color-emoji';

const conf = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'partyslop-fonts-')), 'fonts.conf');
fs.writeFileSync(
  conf,
  `<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig>
  <dir>/usr/share/fonts</dir>
  <cachedir>${path.dirname(conf)}</cachedir>
  <selectfont><rejectfont><pattern>
    <patelt name="color"><bool>true</bool></patelt>
  </pattern></rejectfont></selectfont></fontconfig>`,
);
const bare = useBrowser(undefined, { FONTCONFIG_FILE: conf });

/** The emoji of the page that are drawn with a font (not UI icons), and whether they have colour. */
const drawn = (page: Page) =>
  page.evaluate(async () => {
    const imgs = [...document.querySelectorAll<HTMLImageElement>('img.emoji[src^="data:"]')];
    return Promise.all(
      imgs.map(async (img) => {
        await img.decode();
        const c = document.createElement('canvas');
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        const ctx = c.getContext('2d')!;
        ctx.drawImage(img, 0, 0);
        const { data } = ctx.getImageData(0, 0, c.width, c.height);
        let colour = false;
        for (let i = 0; i < data.length; i += 4) {
          const [r, g, b, a] = data.subarray(i, i + 4);
          if (a && Math.max(r, g, b) - Math.min(r, g, b) > 40) colour = true;
        }
        return { emoji: img.alt, colour };
      }),
    );
  });

test('browser: without an emoji font, emotes and category icons still show', { skip }, async () => {
  const fonts: string[] = [];
  const { page, errors, close } = await bare.open(
    '/preview.html?game=poker&fixture=guess&nosettle',
    undefined,
    async (p) => {
      p.on('request', (r) => void (r.url().includes(FONT) && fonts.push(r.url())));
    },
  );
  await page.waitForSelector('html[data-preview]', { timeout: 20_000 });
  assert.equal(fonts.length, 1, 'loads our emoji font');
  const category = await drawn(page);
  assert.ok(
    category.some((e) => e.emoji === '🍳'),
    'the category icon is on the screen',
  );
  // every default emote, drawn the way the emote bar does
  await page.evaluate(async (emojis) => {
    const { emoteImg } = (window as any).__previewPixel;
    const box = document.createElement('div');
    box.id = 'emotes';
    box.style.cssText = 'position:fixed;left:0;top:0;z-index:9999;background:#2e2157';
    for (const value of emojis) box.append(emoteImg({ type: 'emoji', value }, 64));
    document.body.append(box);
  }, DEFAULT_EMOJIS);
  if (shots) await page.screenshot({ path: `${shots}/emoji-bare.png` });
  const all = await drawn(page);
  assert.ok(all.length >= DEFAULT_EMOJIS.length);
  assert.deepEqual(
    all.filter((e) => !e.colour).map((e) => e.emoji),
    [],
    'emoji without a picture',
  );
  assert.deepEqual(errors, []);
  await close();
});
