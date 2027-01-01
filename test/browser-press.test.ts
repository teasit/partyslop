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
  'a game pad: flat controls in one colour of the theme, all in pixels of the same size',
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
    try {
      // (Kart's pad has a small, a middle and a big button, and the stick)
      await page.goto(`${b.srv.P}/preview.html?game=kart&phone=race`);
      await page.waitForSelector('html[data-preview=ready]', { timeout: 20_000 });
      /** every disc of the pad: its width and the size of its pixels (the lowest step of its edge) */
      const discs = await page.evaluate<{ width: number; px: number }[]>(`(() => {
        const all = [...document.querySelectorAll('pp-button, pp-joystick')].flatMap((el) =>
          [...el.shadowRoot.querySelectorAll('button, .base, .knob')]).filter((el) => el.offsetWidth);
        return all.map((el) => {
          const path = getComputedStyle(el).getPropertyValue('--pad-disc');
          const ys = [...path.matchAll(/([\\d.]+)%? ([\\d.]+)%/g)].map((m) => +m[2]);
          const steps = ys.map((y, i) => Math.abs(y - ys[(i + 1) % ys.length])).filter((d) => d > 0.01);
          const width = el.offsetWidth;
          return { width, px: Math.round(Math.min(...steps) * width) / 100 };
        });
      })()`);
      assert.ok(discs.length >= 5, `three buttons, the stick and its knob: ${discs.length}`);
      const widths = discs.map((d) => d.width);
      assert.ok(Math.max(...widths) > 2 * Math.min(...widths), `all sizes: ${widths}`);
      for (const d of discs)
        assert.ok(Math.abs(d.px - 3) < 0.05, `as big as in a .btn: ${JSON.stringify(discs)}`);

      await page.goto(`${b.srv.P}/preview.html?game=rope&phone=touch`);
      await page.waitForSelector('html[data-preview=ready]', { timeout: 20_000 });
      const look = () =>
        page.evaluate<{ bg: string; yellow: string; side: number; filter: string }>(`(() => {
          const el = document.querySelector('pp-button').shadowRoot.querySelector('button');
          const s = getComputedStyle(el, '::before'), y = document.createElement('i');
          y.style.color = 'var(--yellow)'; document.body.append(y);
          const yellow = getComputedStyle(y).color; y.remove();
          return { bg: s.backgroundColor + s.backgroundImage, yellow, filter: getComputedStyle(el).filter,
            side: el.offsetHeight - el.offsetWidth };
        })()`);
      const up = await look();
      assert.equal(up.side, 0, 'flat: nothing below the disc');
      assert.equal(up.bg, `${up.yellow}none`, 'one flat colour of the theme');
      assert.equal(up.filter, 'none');
      const r = (await page.locator('pp-button').boundingBox())!;
      await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
      await page.mouse.down();
      assert.match((await look()).filter, /brightness/, 'darker while it is held');
      await page.mouse.up();
      assert.equal((await look()).filter, 'none');
      // the small buttons of the pad are flat, too
      const gear = await page.evaluate<string>(
        `getComputedStyle(document.querySelector('.pp-pad-btn')).borderBottomWidth`,
      );
      assert.equal(gear, '0px');
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  },
);
