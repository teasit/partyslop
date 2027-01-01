// A pressed .btn sinks into its side (public/css/pixel.css, client/js/common/press.ts).
// test-impact: browser
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { skip, useBrowser } from './browser-kit.ts';

const b = useBrowser();

test(
  'a pressed button sinks and comes back up, a press at its upper edge counts, a quick tap plays the whole way',
  { skip, timeout: 60_000 },
  async () => {
    const { page, errors, close } = await b.open('/');
    try {
      await page.waitForSelector('.btn', { timeout: 10_000 });
      await page.evaluate(`(() => {
        for (const [id, cls] of [['box', 'btn'], ['disc', 'btn icon']]) {
          const el = document.createElement('button');
          el.id = 'press-' + id; el.className = cls; el.textContent = '+';
          el.style.cssText = 'position:fixed;z-index:9999;top:100px;left:' + (id === 'box' ? 100 : 250) + 'px';
          el.onclick = () => { el.dataset.clicks = String(Number(el.dataset.clicks || 0) + 1); };
          document.body.append(el);
        }
      })()`);
      const at = (sel: string) =>
        page.evaluate<{ down: number; depth: number; top: number; height: number }>(`(() => {
          const el = document.querySelector('${sel}'), s = getComputedStyle(el);
          const r = el.getBoundingClientRect();
          return { down: parseFloat(s.borderTopWidth), top: r.top, height: r.height,
            depth: parseFloat(s.borderTopWidth) + parseFloat(s.borderBottomWidth) };
        })()`);
      for (const sel of ['#press-box', '#press-disc']) {
        const up = await at(sel);
        assert.equal(up.down, 0);
        assert.ok(up.depth > 4, `it has a side: ${up.depth}px`);
        const r = (await page.locator(sel).boundingBox())!;
        await page.mouse.move(r.x + r.width / 2, r.y + 2);
        await page.mouse.down();
        await page.waitForTimeout(250);
        const down = await at(sel);
        assert.ok(Math.abs(down.down - up.depth) <= 1, `all the way down: ${JSON.stringify(down)}`);
        assert.deepEqual([down.top, down.height], [up.top, up.height], 'the element stays');
        await page.mouse.up();
        await page.waitForTimeout(350);
        assert.equal((await at(sel)).down, 0, 'up again');
        // quicker than the way down
        await page.mouse.down();
        await page.mouse.up();
        assert.equal(await page.locator(`${sel}[data-down]`).count(), 1, 'still on its way');
        await page.waitForTimeout(400);
        assert.equal(await page.locator(`${sel}[data-down]`).count(), 0);
        assert.equal((await at(sel)).down, 0);
        assert.equal(await page.locator(sel).getAttribute('data-clicks'), '2');
      }
      assert.deepEqual(errors, []);
    } finally {
      await close();
    }
  },
);

test(
  'a game pad: its round button and the stick sink like a .btn, in flat colours of the theme',
  { skip, timeout: 60_000 },
  async () => {
    // a phone: on a PC the keys play, without the stick and the button
    const ctx = await b.browser.newContext({
      viewport: { width: 844, height: 390 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await ctx.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${b.srv.P}/preview.html?game=rope&phone=touch`);
    try {
      await page.waitForSelector('html[data-preview=ready]', { timeout: 20_000 });
      const look = () =>
        page.evaluate<{ down: number; depth: number; bg: string; yellow: string }>(`(() => {
          const el = document.querySelector('pp-button').shadowRoot.querySelector('button');
          const s = getComputedStyle(el), y = document.createElement('i');
          y.style.color = 'var(--yellow)'; document.body.append(y);
          const yellow = getComputedStyle(y).color; y.remove();
          return { down: parseFloat(s.borderTopWidth), bg: s.backgroundColor + s.backgroundImage, yellow,
            depth: parseFloat(s.borderTopWidth) + parseFloat(s.borderBottomWidth) };
        })()`);
      const up = await look();
      assert.equal(up.down, 0);
      assert.ok(up.depth > 6, `it has a side: ${up.depth}px`);
      assert.equal(up.bg, `${up.yellow}none`, 'one flat colour of the theme');
      const r = (await page.locator('pp-button').boundingBox())!;
      await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
      await page.mouse.down();
      await page.waitForTimeout(250);
      const down = await look();
      assert.ok(Math.abs(down.down - up.depth) <= 1, `all the way down: ${JSON.stringify(down)}`);
      await page.mouse.up();
      await page.waitForTimeout(350);
      assert.equal((await look()).down, 0, 'up again');
      const knob = () =>
        page.evaluate<number>(
          `parseFloat(getComputedStyle(document.querySelector('pp-joystick').shadowRoot.querySelector('.knob')).borderTopWidth)`,
        );
      const z = (await page.locator('pp-joystick').boundingBox())!;
      assert.equal(await knob(), 0);
      await page.mouse.move(z.x + z.width / 2, z.y + z.height / 2);
      await page.mouse.down();
      await page.waitForTimeout(250);
      assert.ok((await knob()) > 3, 'the knob is pressed while the thumb is on it');
      await page.mouse.up();
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  },
);
