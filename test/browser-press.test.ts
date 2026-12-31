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
