// 🌐 The built pages in a real browser (headless Chromium): the bundle, the import map and the hashed
// stylesheets load without an error or a failed request, and what only a browser shows works
// (the previews of every game: browser-previews-*.test.ts; server and browser: ./browser-kit.ts).
// test-impact: browser
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import {
  adminReq,
  hostCookie,
  Client,
  newHost,
  openHost,
  newDevice,
  req,
  schemaOf,
  sleep,
  type Msg,
} from './helpers.ts';
import * as esbuild from 'esbuild';
import sharp from 'sharp';
import { skip, useBrowser } from './browser-kit.ts';
import { buildOptions } from '../scripts/build-web.ts';

const b = useBrowser();
const open: typeof b.open = (...args) => b.open(...args);

// (page code as strings: the tests are type-checked without the DOM library)
const scripts = (page: Page): Promise<string[]> =>
  page.evaluate(`performance.getEntriesByType('resource')
    .map((e) => new URL(e.name).pathname)
    .filter((p) => p.endsWith('.js') || p.endsWith('.mjs') || p.endsWith('.css'))`);
const APP_READY = `document.querySelector('#app')?.childElementCount > 0`;

test('browser: the phone page loads from the bundle', { skip }, async () => {
  const { page, errors, close } = await open('/');
  await page.waitForFunction(APP_READY, null, { timeout: 10_000 });
  const loaded = await scripts(page);
  assert.ok(
    loaded.every((p) => p.startsWith('/assets/')),
    `only hashed files: ${loaded.filter((p) => !p.startsWith('/assets/'))}`,
  );
  assert.deepEqual(errors, []);
  await close();
});

test('browser: the TV page of a new lobby loads', { skip }, async () => {
  const { cookie } = await hostCookie(b.srv);
  const { page, errors, close } = await open('/tv/ABCDE', cookie);
  await page.waitForFunction(APP_READY, null, { timeout: 10_000 });
  await sleep(500);
  assert.deepEqual(errors, []);
  await close();
});

/**
 * The page as loaded before an update: its version (ps-version) becomes another than the server's
 * while it is parsed, before its code runs – on the first load only, the refresh keeps the real one.
 * (Not with page.route: Chromium blocks the websocket of a page that did not come from the server.)
 */
const OLDER_PAGE = `if (!sessionStorage.getItem('older')) {
  sessionStorage.setItem('older', '1');
  new MutationObserver((_, obs) => {
    const m = document.querySelector('meta[name="ps-version"]');
    if (m) {
      m.content = 'before-update';
      obs.disconnect();
    }
  }).observe(document, { childList: true, subtree: true });
}`;

test('browser: a page older than the running server asks for a refresh', { skip }, async () => {
  // a phone in a lobby (the TV refreshes by itself: browser-pairing.test.ts)
  const host = await openHost(b.srv);
  const { code } = await host.wait((m) => m.t === 'room');
  const cookie = await newDevice(b.srv, code);
  await req('POST', `${b.srv.P}/api/profiles`, { cookie, body: { name: 'Aelter' } });
  const { page, errors, close } = await open(`/${code}`, cookie, (p) =>
    p.addInitScript(OLDER_PAGE),
  );
  await page.waitForSelector('.update-pending', { timeout: 10_000 });
  assert.match((await page.textContent('.update-pending')) || '', /UPDATE/);
  // the refresh loads the page of the running server: no prompt any more
  await Promise.all([page.waitForEvent('load'), page.click('.update-pending button')]);
  await page.waitForFunction(APP_READY, null, { timeout: 10_000 });
  await sleep(500);
  assert.equal(await page.locator('.update-pending').count(), 0);
  assert.deepEqual(errors, []);
  await close();
  host.close();
});

test('browser: a demo game (bots) runs on the demo page', { skip }, async () => {
  const { page, errors, close } = await open('/demo.html?game=quiz');
  await page.waitForFunction(APP_READY, null, { timeout: 10_000 });
  await sleep(1500);
  assert.deepEqual(errors, []);
  await close();
});

test('browser: Besiedeln – the TV dice land on the number just rolled', { skip }, async () => {
  // the server sends the roll event before the table with the new dice: the tumble must land on
  // those, not on the last roll's (bots play on the demo page)
  const rolls: string[] = [];
  const { page, errors, close } = await open('/demo.html?game=besiedeln', undefined, async (p) =>
    p.on('websocket', (ws) =>
      ws.on('framereceived', (f) => {
        const m = JSON.parse(String(f.payload));
        if (m.t === 'gameEvent' && m.data?.e === 'roll') rolls.push(String(m.data.dice));
      }),
    ),
  );
  const landed = () =>
    page.evaluate<string | null>(`(() => {
      const d = document.querySelector('.bs-dice.landed');
      return d && [...d.querySelectorAll('.bs-die')].map((x) => x.querySelectorAll('.pip').length).join();
    })()`);
  const seen: string[] = [];
  let last: string | null = null;
  const until = Date.now() + 60_000;
  while (seen.length < 3 && Date.now() < until) {
    const n = rolls.length;
    const face = await landed();
    // a face that just landed, and no new roll on the way meanwhile
    if (n && face && face !== last && rolls.length === n) {
      seen.push(`${face} (rolled ${rolls[n - 1]})`);
      assert.equal(face, rolls[n - 1], `the dice show the roll before: ${seen.join(', ')}`);
    }
    last = face;
    await sleep(100);
  }
  assert.equal(seen.length, 3, `three rolls landed within a minute: ${seen.join(', ')}`);
  assert.deepEqual(errors, []);
  await close();
});

test(
  'browser: a game with a PC layout uses the kit frame on a big screen only',
  { skip },
  async () => {
    // 1280×720: the island on the stage, my cards and the table as panels on the right
    const { page, errors, close } = await open('/preview.html?game=besiedeln&phone=main&nosettle');
    try {
      await page.waitForSelector('html[data-preview="ready"]', { timeout: 30_000 });
      await page.waitForSelector('.wf.bsp .wf-stage .bs-island', { timeout: 10_000 });
      const box = (sel: string) =>
        page.evaluate<{ x: number; w: number } | null>(
          `(() => { const r = document.querySelector(${JSON.stringify(sel)})?.getBoundingClientRect(); return r ? { x: r.left, w: r.width } : null; })()`,
        );
      const stage = (await box('.wf-stage'))!;
      const mine = (await box('.wf-side .wf-mine'))!;
      assert.ok((await box('.wf-side .wf-table .bs-log')) !== null, 'the log is on the table');
      assert.ok(mine.x >= stage.x + stage.w, 'Dein Zug is right of the stage');
      assert.ok(stage.w > 600, `the stage is big: ${stage.w}px`);
      // a phone: the same page without the frame
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForFunction(
        `!document.querySelector('.wf') && !!document.querySelector('.bsp .bs-island')`,
      );
      assert.deepEqual(errors, []);
    } finally {
      await close();
    }
  },
);

test(
  'browser: the stage of a PC layout stays put when the panels next to it grow',
  { skip },
  async () => {
    const { page, errors, close } = await open('/preview.html?game=besiedeln&phone=main&nosettle');
    try {
      await page.waitForSelector('html[data-preview="ready"]', { timeout: 30_000 });
      await page.waitForSelector('.wf.bsp .wf-stage .bs-island', { timeout: 10_000 });
      // the page that scrolls, the stage and the panels: where they are and how high
      const at = () =>
        page.evaluate<{ stage: number[]; side: number[]; sideH: number }>(`(() => {
          const r = (s) => document.querySelector(s).getBoundingClientRect();
          const a = r('.wf-stage'), b = r('.wf-side');
          return { stage: [a.x, a.y, a.width], side: [b.x, b.y, b.width], sideH: b.height };
        })()`);
      const build = await at();
      // "Handeln" is much higher than "Bauen"
      await page.locator('.bsp-tabs button').nth(1).click();
      await page.waitForSelector('.bsp-trade', { timeout: 5_000 });
      const trade = await at();
      assert.ok(trade.sideH > build.sideH + 100, `panels ${build.sideH} → ${trade.sideH}`);
      assert.deepEqual(trade.stage, build.stage, 'the stage does not move');
      assert.deepEqual(trade.side, build.side, 'the panels start where they were');
      // scrolled down to the log, the stage stays in view
      await page.evaluate(`document.querySelector('.p-main').scrollTop = 300`);
      const y = (await at()).stage[1];
      assert.ok(y >= 0 && y <= build.stage[1], `the stage sticks to the top: ${y}`);
      assert.deepEqual(errors, []);
    } finally {
      await close();
    }
  },
);

test(
  'browser: Schrabbeln on a PC – keys, clicks, right click and drag lay the word',
  { skip },
  async () => {
    const { page, errors, close } = await open('/preview.html?game=schrabbeln&phone=turn&nosettle');
    try {
      await page.waitForSelector('html[data-preview="ready"]', { timeout: 30_000 });
      await page.waitForSelector('.wf.sbp .wf-stage .sbp-rack .sb-tile', { timeout: 10_000 });
      const laid = () => page.locator('.sbp-rack .sb-tile.slot').count();
      // a free square left of a tile on the board: laying there makes a word
      const free = await page.evaluate<number>(`(() => {
      const sq = [...document.querySelectorAll('.sbp-boardbox [data-cell]')];
      const taken = (i) => !!sq[i]?.querySelector('.sb-tile');
      for (let c = 1; c < sq.length; c++) if (taken(c) && c % 15 && !taken(c - 1)) return c - 1;
      return -1;
    })()`);
      assert.ok(free >= 0);
      const cell = (i: number) => page.locator(`.sbp-boardbox [data-cell="${i}"]`);
      // D picks a letter, a click lays it – and the next one is picked
      await page.keyboard.press('d');
      assert.equal(await page.locator('.sbp-rack .sb-tile.sel').count(), 1);
      await cell(free).click();
      assert.equal(await laid(), 1);
      assert.equal(await page.locator('.sbp-rack .sb-tile.sel').count(), 1, 'the next letter');
      // a right click on the board takes it back
      await page.locator('.sbp-boardbox').click({ button: 'right' });
      assert.equal(await laid(), 0);
      // dragged from the rack onto the square
      const tile = page.locator('.sbp-rack .sb-tile:not(.blank)').first();
      const a = (await tile.boundingBox())!;
      const b = (await cell(free).boundingBox())!;
      await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
      await page.mouse.down();
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
      await page.mouse.up();
      assert.equal(await laid(), 1, 'dragged onto the board');
      // Enter lays the word
      await page.keyboard.press('Enter');
      const sent = await page.evaluate<{ a: string }[]>(
        `window.__previewSent.filter((m) => m.a === 'play')`,
      );
      assert.equal(sent.length, 1, 'Enter sends the word');
      assert.deepEqual(errors, []);
    } finally {
      await close();
    }
  },
);

test(
  'browser: Dummkopf on a PC – one table, the hand at its bottom, 1–9 pick cards',
  { skip },
  async () => {
    const { page, errors, close } = await open('/preview.html?game=durak&phone=attack&nosettle');
    try {
      await page.waitForSelector('html[data-preview="ready"]', { timeout: 30_000 });
      await page.waitForSelector('.wf.dkp .wf-stage .dkp-table', { timeout: 10_000 });
      // the hand is on the stage, under the table – no second table on the right
      assert.equal(
        (await page
          .locator('.wf-stage .dkp-hand .card, .wf-stage .dkp-hand [class*="card"]')
          .count()) > 0,
        true,
      );
      assert.equal(await page.locator('.wf-side .dkp-table').count(), 0);
      // the deck (with the trump) and the discard pile flank the table, as on the TV – no small
      // trump-and-deck counter in my panel
      assert.equal(await page.locator('.wf-stage .dk-deck').count(), 1);
      assert.equal(await page.locator('.wf-stage .dk-trump').count(), 1);
      assert.equal(await page.locator('.wf-stage .dk-discard').count(), 1);
      assert.equal(await page.locator('.wf-side .dkp-trump').count(), 0);
      await page.keyboard.press('1');
      assert.equal(await page.locator('.wf-stage .dkp-hand .selected').count(), 1);
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('.wf-stage .dkp-hand .selected').count(), 0);
      assert.deepEqual(errors, []);
    } finally {
      await close();
    }
  },
);

test(
  'browser: Tretstart – the quick buttons only move the slider, confirm sends',
  { skip },
  async () => {
    const { page, errors, close } = await open(
      '/preview.html?game=tretstart&phone=invest&nosettle',
    );
    try {
      await page.waitForSelector('html[data-preview="ready"]', { timeout: 30_000 });
      await page.waitForSelector('.tsp-range', { timeout: 10_000 });
      const sent = () =>
        page.evaluate<unknown[]>(`window.__previewSent.filter((m) => m.a === 'invest')`);
      const confirm = page.locator('.tsp-confirm');
      assert.equal(await confirm.isDisabled(), true, 'nothing to confirm at 0');
      const max = Number(await page.locator('.tsp-range').getAttribute('max'));
      await page.locator('.tsp-quick .btn').nth(2).click(); // 50 %
      const half = Number(await page.locator('.tsp-range').inputValue());
      assert.ok(half > 0 && half <= max / 2, `50 % moves the slider: ${half} of ${max}`);
      await page.locator('.tsp-quick .btn').nth(3).click(); // 100 %
      assert.equal(Number(await page.locator('.tsp-range').inputValue()), max);
      assert.deepEqual(await sent(), [], 'a quick button sends nothing');
      // the keyboard still moves the slider
      await page.locator('.tsp-range').focus();
      await page.keyboard.press('ArrowLeft');
      const fine = Number(await page.locator('.tsp-range').inputValue());
      assert.ok(fine < max, 'an arrow key fine-tunes the amount');
      await confirm.click();
      assert.deepEqual(await sent(), [{ a: 'invest', amount: fine }]);
      assert.deepEqual(errors, []);
    } finally {
      await close();
    }
  },
);

test('browser: Tretstart – "Nicht investieren" sends 0', { skip }, async () => {
  const { page, errors, close } = await open('/preview.html?game=tretstart&phone=invest&nosettle');
  try {
    await page.waitForSelector('html[data-preview="ready"]', { timeout: 30_000 });
    await page.locator('.tsp-quick .btn').nth(1).click(); // 25 %, then changing one's mind
    await page.locator('.tsp-skip').click();
    assert.deepEqual(
      await page.evaluate<unknown[]>(`window.__previewSent.filter((m) => m.a === 'invest')`),
      [{ a: 'invest', amount: 0 }],
    );
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
});

for (const game of ['songs', 'zeitstrahl'] as const)
  test(`browser: ${game} – prices are a number and a coin, on one line`, { skip }, async () => {
    const { page, errors, close } = await open(`/preview.html?game=${game}&phone=place&nosettle`);
    try {
      await page.waitForSelector('html[data-preview="ready"]', { timeout: 30_000 });
      await page.setViewportSize({ width: 360, height: 780 });
      const btns = page.locator('.sqp-joker .coin-btn');
      assert.equal(await btns.count(), 2);
      for (let i = 0; i < 2; i++) {
        const b = btns.nth(i);
        const text = (await b.innerText()).trim();
        assert.match(text, /\d$/, `the price is a number: ${text}`);
        assert.equal(await b.locator('img.emoji').count(), 1, 'with the coin icon');
        assert.match((await b.getAttribute('aria-label')) ?? '', /Münze/, 'the coins are named');
        const fits = await page.evaluate<boolean>(
          `[...document.querySelectorAll('.sqp-joker .coin-btn')][${i}]` +
            `.scrollWidth <= document.querySelectorAll('.sqp-joker .coin-btn')[${i}].clientWidth`,
        );
        assert.ok(fits, `"${text}" fits at 360 px`);
      }
      assert.deepEqual(errors, []);
    } finally {
      await close();
    }
  });

/** An on-screen keyboard as phones have it: it covers the page, only the visual viewport shrinks. */
const FAKE_KEYBOARD = `(() => {
  const vv = window.visualViewport;
  let covered = 0;
  let pushed = 0;
  Object.defineProperty(vv, 'height', { get: () => window.innerHeight - covered });
  Object.defineProperty(vv, 'offsetTop', { get: () => pushed });
  window.__keyboard = (height, top = 0) => {
    covered = height;
    pushed = top;
    vv.dispatchEvent(new Event('resize'));
  };
})()`;

test(
  'browser: Kritzeln – picture and guess field stay in view above the phone keyboard',
  { skip },
  async () => {
    for (const [width, height, keyboard] of [
      [390, 844, 380],
      [360, 640, 300],
      [844, 390, 210],
    ]) {
      const size = { width, height };
      const ctx = await b.browser.newContext({
        viewport: size,
        screen: size,
        isMobile: true,
        hasTouch: true,
      });
      const at = `${width}x${height}`;
      try {
        await ctx.addInitScript(FAKE_KEYBOARD);
        const { page, errors } = await b.openIn(
          ctx,
          '/preview.html?game=draw&phone=guess&nosettle',
        );
        await page.waitForSelector('html[data-preview="ready"]', { timeout: 30_000 });
        const fitted = () =>
          page.evaluate<boolean>(`document.documentElement.classList.contains('kb-fit')`);
        const inView = async (top: number) => {
          for (const sel of ['.drp-view', '.drp-watch .input', '.drp-watch .btn']) {
            const r = (await page.locator(sel).boundingBox())!;
            assert.ok(
              r.x >= 0 &&
                r.x + r.width <= width &&
                r.y >= top &&
                r.y + r.height <= top + height - keyboard,
              `${at}: ${sel} is above the keyboard: ${JSON.stringify(r)}`,
            );
          }
          const pic = (await page.locator('.drp-view').boundingBox())!;
          assert.ok(Math.abs(pic.width / pic.height - 4 / 3) < 0.05, `${at}: not distorted`);
          assert.ok(pic.height >= 110, `${at}: big enough to see: ${pic.height}`);
        };
        await page.tap('.drp-watch .input');
        await page.waitForSelector('html.kb-fit');
        await page.evaluate(`window.__keyboard(${keyboard})`);
        await inView(0);
        // the browser pushed the page all the same: the screen goes along
        await page.evaluate(`window.__keyboard(${keyboard}, 90)`);
        await inView(90);
        await page.evaluate(`window.__keyboard(${keyboard})`);
        // sending keeps the field (and with it the keyboard) for the next guess
        await page.fill('.drp-watch .input', 'Haus');
        await page.tap('.drp-watch .btn');
        await page.waitForFunction(`window.__previewSent.some((m) => m.a === 'guess')`);
        await sleep(200);
        assert.equal(await fitted(), true, `${at}: still typing after a guess`);
        // Android's back button: the keyboard goes, the focus stays
        await page.evaluate(`window.__keyboard(0)`);
        assert.equal(await fitted(), false, `${at}: the whole screen again`);
        assert.deepEqual(errors, []);
      } finally {
        await ctx.close();
      }
    }
  },
);

test(
  'browser: the drawing pad – Ctrl+Z undoes, Ctrl+Y and the redo button redo',
  { skip },
  async () => {
    const { page, errors, close } = await open('/preview.html?game=draw&phone=drawing&nosettle');
    try {
      await page.waitForSelector('html[data-preview="ready"]', { timeout: 30_000 });
      const cv = page.locator('.draw-pad canvas');
      await cv.waitFor({ timeout: 10_000 });
      const redo = page.locator('.draw-redo');
      assert.equal(await page.locator('.draw-undo').isDisabled(), true, 'nothing to undo yet');
      assert.equal(await redo.isDisabled(), true, 'nothing to redo yet');
      assert.ok(await redo.getAttribute('aria-label'), 'the icon button has a name');
      const box = (await cv.boundingBox())!;
      const line = async (y: number) => {
        await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * y);
        await page.mouse.down();
        for (let i = 1; i <= 8; i++)
          await page.mouse.move(box.x + box.width * (0.2 + i * 0.07), box.y + box.height * y);
        await page.mouse.up();
      };
      type Op = { t: string; g?: number; p?: number[] };
      // what reached the server
      const ops = () =>
        page.evaluate<Op[]>(
          `window.__previewSent.filter((m) => m.a === 'draw').flatMap((m) => m.ops)`,
        );
      // the picture those ops make (undo takes the last group away), as the TV draws it
      const picture = (list: Op[]) => {
        const out: Op[] = [];
        for (const op of list) {
          if (op.t === 'c') out.length = 0;
          else if (op.t === 'u') {
            const g = out.at(-1)?.g;
            while (out.length && out.at(-1)!.g === g) out.pop();
          } else out.push(op);
        }
        return out.map((o) => `${o.t}:${JSON.stringify(o.p)}`);
      };
      // until everything sent has arrived (strokes go out in chunks)
      const settle = async () => {
        let n = -1;
        for (let i = 0; i < 40; i++) {
          await page.waitForTimeout(100);
          const m = (await ops()).length;
          if (m === n) return;
          n = m;
        }
      };
      await line(0.15);
      await line(0.3);
      await settle();
      const drawn = picture(await ops());
      assert.ok(drawn.length >= 2, 'two strokes went out');
      await page.keyboard.press('Control+z');
      await page.keyboard.press('Control+z');
      await settle();
      assert.deepEqual(picture(await ops()), [], 'two undos leave an empty board');
      assert.equal(await redo.isDisabled(), false);
      await page.keyboard.press('Control+y');
      await redo.click();
      await settle();
      assert.deepEqual(picture(await ops()), drawn, 'two redos bring back the same picture');
      assert.equal(await redo.isDisabled(), true);
      // undo, a new stroke, redo: nothing comes back
      await page.keyboard.press('Control+z');
      await line(0.45);
      await settle();
      const before = (await ops()).length;
      await page.keyboard.press('Control+Shift+z');
      await settle();
      assert.equal((await ops()).length, before, 'a new stroke empties the redo stack');
      assert.deepEqual(errors, []);
    } finally {
      await close();
    }
  },
);

test(
  'browser: the drawing pad – two fingers zoom and draw nothing, the eraser paints paper',
  { skip },
  async () => {
    const { page, errors, close } = await open('/preview.html?game=draw&phone=drawing&nosettle');
    try {
      await page.waitForSelector('html[data-preview="ready"]', { timeout: 30_000 });
      // a phone: picture and tools are in view together
      await page.setViewportSize({ width: 390, height: 844 });
      const cv = page.locator('.draw-pad canvas');
      await cv.waitFor({ timeout: 10_000 });
      const cdp = await page.context().newCDPSession(page);
      const box = async () => (await page.locator('.draw-zoom').boundingBox())!;
      // fingers at fractions of the frame (where it is now: a click on a tool may scroll)
      const touch = async (
        type: 'touchStart' | 'touchMove' | 'touchEnd',
        ...at: [number, number][]
      ) => {
        const f = await box();
        const touchPoints = at.map(([x, y], id) => ({
          id,
          x: f.x + f.width * x,
          y: f.y + f.height * y,
        }));
        await cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
      };
      type Op = { t: string; c?: number; s?: number; g?: number; p?: number[] };
      /** the drawing the server has: undo takes the last group away */
      const drawing = async () => {
        await page.waitForTimeout(400);
        const list = await page.evaluate<Op[]>(
          `window.__previewSent.filter((m) => m.a === 'draw').flatMap((m) => m.ops)`,
        );
        const out: Op[] = [];
        for (const op of list) {
          if (op.t === 'u') {
            const g = out.at(-1)?.g;
            while (out.length && out.at(-1)!.g === g) out.pop();
          } else out.push(op);
        }
        return out;
      };
      const pinchOut = async () => {
        await touch('touchStart', [0.45, 0.5]);
        await touch('touchStart', [0.45, 0.5], [0.55, 0.5]);
        for (const d of [0.1, 0.15, 0.2]) await touch('touchMove', [0.5 - d, 0.5], [0.5 + d, 0.5]);
        // one finger stays a moment longer: it draws nothing either
        await touch('touchEnd', [0.3, 0.5]);
        await touch('touchMove', [0.2, 0.3]);
        await touch('touchEnd');
      };
      const width = async () => (await cv.boundingBox())!.width / (await box()).width;

      await pinchOut();
      assert.ok((await width()) > 2, 'the picture is zoomed');
      assert.deepEqual(await drawing(), [], 'a pinch leaves no line');

      // zoomed in, a stroke lands under the finger: the middle is still the middle
      await touch('touchStart', [0.5, 0.5]);
      await touch('touchMove', [0.55, 0.5]);
      await touch('touchEnd');
      const line = await drawing();
      assert.ok(line.length > 0, 'one finger draws while zoomed in');
      const [x, y] = line[0].p!;
      assert.ok(Math.abs(x - 96) <= 3 && Math.abs(y - 72) <= 3, `the middle, not ${x},${y}`);

      await page.locator('.draw-zoom-btn').click();
      assert.ok(Math.abs((await width()) - 1) < 0.01, 'the button shows the whole picture again');

      await page.locator('.draw-eraser').click();
      await touch('touchStart', [0.5, 0.5]);
      await touch('touchMove', [0.6, 0.5]);
      await touch('touchEnd');
      const erased = (await drawing()).slice(line.length);
      assert.ok(erased.length > 0 && erased.every((o) => o.t === 'l' && o.c === 0 && o.s === 8));

      // the fill bucket: a pinch fills nothing, a tap does
      const n = (await drawing()).length;
      await page.locator('.draw-row .btn', { has: page.locator('[alt="🪣"]') }).click();
      await pinchOut();
      assert.equal((await drawing()).length, n, 'a pinch fills nothing');
      await touch('touchStart', [0.5, 0.2]);
      await touch('touchEnd');
      assert.equal((await drawing()).at(-1)?.t, 'f', 'a tap fills');
      assert.deepEqual(errors, []);
    } finally {
      await close();
    }
  },
);

for (const [game, scene, pic] of [
  ['besiedeln', 'main', '.bsp-sea'],
  ['schrabbeln', 'turn', '.sbp-boardbox'],
] as const)
  test(
    `browser: ${game} on a phone held sideways – picture left, controls right`,
    { skip },
    async () => {
      const { page, errors, close } = await open(
        `/preview.html?game=${game}&phone=${scene}&nosettle`,
      );
      try {
        await page.setViewportSize({ width: 915, height: 412 });
        await page.waitForSelector('html[data-preview="ready"]', { timeout: 30_000 });
        await page.waitForTimeout(300);
        const box = (sel: string) => page.locator(sel).first().boundingBox();
        const p = (await box(pic))!;
        const head = (await box('.pcols-head'))!;
        const ctl = (await box('.pcols-controls'))!;
        assert.ok(
          p.x + p.width <= head.x && p.x + p.width <= ctl.x,
          'the picture is left of the rest',
        );
        assert.ok(p.height >= 330, `the picture takes the height: ${p.height}`);
        assert.ok(ctl.width >= 260, `the controls keep 260 px: ${ctl.width}`);
        assert.ok(ctl.y >= head.y + head.height - 1, 'the controls are below the head');
        // the page itself doesn't scroll – only the controls column
        const fits = await page.evaluate<boolean>(
          `document.querySelector('.p-main').scrollHeight <= document.querySelector('.p-main').clientHeight + 1`,
        );
        assert.ok(fits, 'the page does not scroll');
        // upright: one column again, the picture above the controls
        await page.setViewportSize({ width: 412, height: 915 });
        await page.waitForTimeout(300);
        const p2 = (await box(pic))!;
        const first = (await box('.pcols-controls > *'))!;
        assert.ok(p2.y + p2.height <= first.y + 1, 'upright: the picture above the controls');
        assert.deepEqual(errors, []);
      } finally {
        await close();
      }
    },
  );

test(
  'browser: Besiedeln – development cards as a grid, a tap opens the menu',
  { skip },
  async () => {
    const { page, errors, close } = await open('/preview.html?game=besiedeln&phone=main&nosettle');
    try {
      await page.setViewportSize({ width: 412, height: 915 });
      await page.waitForSelector('html[data-preview="ready"]', { timeout: 30_000 });
      const cards = page.locator('.bsp-dgrid .bsp-dcard');
      assert.equal(await cards.count(), 3);
      const h = (await cards.first().boundingBox())!.height;
      assert.ok(Math.abs(h - 80) <= 1, `a card is 80 px high: ${h}`);
      assert.equal(await page.locator('.bsp-devmenu').count(), 0);
      // the knight: playable – its menu plays it
      await cards.nth(0).click();
      assert.equal(await page.locator('.bsp-devmenu').count(), 1);
      await page.locator('.bsp-devplay').click();
      assert.deepEqual(await page.evaluate(`window.__previewSent.filter((m) => m.a === 'play')`), [
        { a: 'play', kind: 'knight' },
      ]);
      assert.equal(await page.locator('.bsp-devmenu').count(), 0, 'closed after playing');
      // a fresh card: the button is there but disabled; tapped again, the menu closes
      await cards.nth(1).click();
      assert.equal(await page.locator('.bsp-devplay').isDisabled(), true);
      await cards.nth(1).click();
      assert.equal(await page.locator('.bsp-devmenu').count(), 0);
      // victory points: only the text
      await cards.nth(2).click();
      assert.equal(await page.locator('.bsp-devmenu').count(), 1);
      assert.equal(await page.locator('.bsp-devplay').count(), 0);
      assert.deepEqual(errors, []);
    } finally {
      await close();
    }
  },
);

test(
  'browser: Besiedeln – a trade offer shows who sends it, the switch declines all',
  { skip },
  async () => {
    const { page, errors, close } = await open('/preview.html?game=besiedeln&phone=offer&nosettle');
    try {
      await page.setViewportSize({ width: 412, height: 915 });
      await page.waitForSelector('html[data-preview="ready"]', { timeout: 30_000 });
      assert.equal(
        (await page
          .locator('.bsp-offer .bsp-offer-who img, .bsp-offer .bsp-offer-who canvas')
          .count()) > 0,
        true,
      );
      const sw = page.locator('.bsp-offer [role="switch"]');
      assert.equal(await sw.getAttribute('aria-checked'), 'false');
      const h = (await sw.boundingBox())!.height;
      assert.ok(h >= 44, `the switch is easy to hit: ${h}`);
      await sw.click();
      assert.deepEqual(
        await page.evaluate(`window.__previewSent.filter((m) => m.a === 'autoDecline')`),
        [{ a: 'autoDecline', on: true }],
      );
      assert.deepEqual(errors, []);
    } finally {
      await close();
    }
  },
);

test('browser: Pärchenjagd – the grid zooms, a drag never flips a card', { skip }, async () => {
  const { page, errors, close } = await open('/preview.html?game=memory&phone=myTurn&nosettle');
  try {
    await page.setViewportSize({ width: 915, height: 412 });
    await page.waitForSelector('html[data-preview="ready"]', { timeout: 30_000 });
    const btns = page.locator('.mmp-zoomctl .zoom-btn');
    assert.equal(await btns.count(), 3, '+ − ⟲ beside the grid');
    const wrap = (await page.locator('.mmp-zoom').boundingBox())!;
    const ctl = (await page.locator('.mmp-zoomctl').boundingBox())!;
    assert.ok(ctl.x >= wrap.x + wrap.width, 'the buttons are not on top of the cards');
    const b = (await btns.first().boundingBox())!;
    assert.ok(b.width >= 44 && b.height >= 44, 'the buttons are 44 px');
    const flips = () =>
      page.evaluate<unknown[]>(`window.__previewSent.filter((m) => m.a === 'flip')`);
    const transform = () =>
      page.evaluate<string>(`document.querySelector('.mmp-zoom-el').style.transform`);
    await btns.nth(0).click();
    await btns.nth(0).click();
    await btns.nth(0).click();
    assert.match(await transform(), /scale\(3\)/, 'at most 3×');
    // a drag across a card that is face down: no flip
    const card = page.locator('.mm-card.down').first();
    const c = (await card.boundingBox())!;
    const x = Math.max(wrap.x + 20, Math.min(wrap.x + wrap.width - 20, c.x + c.width / 2));
    const y = Math.max(wrap.y + 20, Math.min(wrap.y + wrap.height - 20, c.y + c.height / 2));
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 40, y - 30, { steps: 5 });
    await page.mouse.up();
    assert.deepEqual(await flips(), [], 'a pan is no tap');
    // back to everything: a tap flips
    await btns.nth(2).click();
    assert.equal(await transform(), '');
    await page.locator('.mm-card.down').first().click();
    assert.equal((await flips()).length, 1, 'a tap flips the card');
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
});

test(
  'browser: Epochenschlacht – an upright phone fits every control, no gate',
  { skip },
  async () => {
    const ctx = await b.browser.newContext({
      viewport: { width: 412, height: 785 },
      hasTouch: true,
      isMobile: true,
    });
    try {
      for (const fx of ['play', 'rich', 'vote', 'last']) {
        const { page, errors } = await b.openIn(ctx, `/preview.html?game=epochen&phone=${fx}`);
        await page.waitForSelector('html[data-preview="ready"]', { timeout: 30_000 });
        assert.equal(await page.locator('.pp-landscape-gate:visible').count(), 0, `${fx}: no gate`);
        const m = await page.evaluate<{
          over: boolean;
          small: string[];
          troopsBottom: number;
          voteTop: number | null;
          padBottom: number;
        }>(`(() => {
        const pad = document.querySelector('.ep-pad');
        const main = pad.parentElement;
        const r = (e) => e.getBoundingClientRect();
        const small = [...pad.querySelectorAll('button')]
          .filter((e) => !e.closest('.ep-vote') && r(e).height < 48)
          .map((e) => e.className);
        const vote = pad.querySelector('.ep-vote');
        return {
          over: pad.scrollHeight > pad.clientHeight + 1 || main.scrollHeight > main.clientHeight + 1,
          small,
          troopsBottom: r(pad.querySelector('.ep-troops')).bottom,
          voteTop: vote ? r(vote).top : null,
          padBottom: [...pad.children].filter((e) => !e.matches('.ep-vote, .ep-toast'))
            .reduce((a, e) => Math.max(a, r(e).bottom), 0) - r(pad).bottom,
        };
      })()`);
        assert.equal(m.over, false, `${fx}: no scrolling`);
        assert.ok(m.padBottom <= 0, `${fx}: everything inside the pad (${m.padBottom})`);
        assert.deepEqual(m.small, [], `${fx}: every button at least 48 px`);
        if (m.voteTop !== null)
          assert.ok(m.voteTop >= m.troopsBottom, 'the vote never covers the troops');
        assert.deepEqual(errors, []);
        await page.close();
      }
    } finally {
      await ctx.close();
    }
  },
);

test(
  'browser: Bowling – upright only on phones, and never a gate in the middle of a throw',
  { skip },
  async () => {
    const ctx = await b.browser.newContext({
      viewport: { width: 412, height: 915 },
      hasTouch: true,
      isMobile: true,
    });
    // no sensors: the ball is swiped (the same busy moment as a swing: pressed until thrown)
    await ctx.addInitScript('delete window.DeviceMotionEvent');
    const gate = '.pp-gate-portrait:visible';
    try {
      const { page, errors } = await b.openIn(ctx, '/preview.html?game=bowling&phone=aim&nosettle');
      await page.waitForSelector('html[data-preview="ready"]', { timeout: 30_000 });
      await page.waitForSelector('.bw-circle');
      assert.equal(await page.locator(gate).count(), 0, 'upright: the game');
      await page.setViewportSize({ width: 915, height: 412 });
      await page.waitForSelector(gate, { timeout: 3000 });
      await page.setViewportSize({ width: 412, height: 915 });
      await page.waitForSelector(gate, { state: 'hidden', timeout: 3000 });
      // press the ball, then the page turns mid-throw
      await page.evaluate(`window.__ball = document.querySelector('.bw-circle')`);
      const c = (await page.locator('.bw-circle').boundingBox())!;
      await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2);
      await page.mouse.down();
      await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2 - 20, { steps: 2 });
      await page.setViewportSize({ width: 915, height: 412 });
      await page.waitForTimeout(500);
      assert.equal(await page.locator(gate).count(), 0, 'no gate while the ball is held');
      assert.ok(
        await page.evaluate<boolean>(`document.querySelector('.bw-circle') === window.__ball`),
        'the ball is not rebuilt',
      );
      // the swipe goes on and is thrown
      await page.mouse.move(c.x + c.width / 2, 20, { steps: 4 });
      await page.mouse.up();
      const throws = await page.evaluate<unknown[]>(
        `window.__previewSent.filter((m) => m.a === 'throw')`,
      );
      assert.equal(throws.length, 1, 'the throw still counts');
      // over, and still sideways: now the gate
      await page.waitForSelector(gate, { timeout: 3000 });
      assert.deepEqual(errors, []);
      await page.close();
      // a PC never sees it, whatever the window's shape
      const pc = await b.browser.newContext({ viewport: { width: 915, height: 412 } });
      try {
        const { page: p2 } = await b.openIn(pc, '/preview.html?game=bowling&phone=aim');
        await p2.waitForSelector('html[data-preview="ready"]', { timeout: 30_000 });
        assert.equal(await p2.locator(gate).count(), 0, 'no gate on a PC');
      } finally {
        await pc.close();
      }
    } finally {
      await ctx.close();
    }
  },
);

/** Full screen and the orientation lock as a phone has them: `window.__lock` says what was asked. */
const FAKE_LOCK = `(() => {
  const s = (window.__lock = { asked: 0, refuse: 0, lock: null });
  let full = null;
  Object.defineProperty(Document.prototype, 'fullscreenElement', { get: () => full });
  Element.prototype.requestFullscreen = function () {
    s.asked++;
    if (s.refuse-- > 0) return Promise.reject(new TypeError('no gesture'));
    full = this;
    return Promise.resolve();
  };
  Document.prototype.exitFullscreen = () => ((full = null), (s.lock = null), Promise.resolve());
  ScreenOrientation.prototype.lock = (o) =>
    full ? ((s.lock = o), Promise.resolve()) : Promise.reject(new Error('not full screen'));
  ScreenOrientation.prototype.unlock = () => { s.lock = null; };
})()`;

test(
  'browser: games played sideways – the first tap locks the phone, from the intro on',
  { skip },
  async () => {
    const ctx = await b.browser.newContext({
      viewport: { width: 915, height: 412 },
      hasTouch: true,
      isMobile: true,
    });
    await ctx.addInitScript(FAKE_LOCK);
    const lock = (page: Page) => page.evaluate<string | null>('window.__lock.lock');
    try {
      for (const at of [
        'snake&phone=intro',
        'snake&phone=play',
        'blast&phone=intro',
        'blast&phone=play',
        'horde&phone=intro',
        'horde&phone=fight',
        'snapshot&phone=intro',
        'snapshot&phone=play',
        'memory&phone=intro',
        'kanu&phone=intro',
        'kanu&phone=race',
      ]) {
        const { page, errors } = await b.openIn(ctx, `/preview.html?game=${at}&nosettle`);
        await page.waitForSelector('html[data-preview="ready"]', { timeout: 30_000 });
        assert.equal(await lock(page), null, `${at}: not without a tap`);
        // the browser says no: the next tap asks again
        await page.evaluate('window.__lock.refuse = 99');
        await page.touchscreen.tap(450, 200);
        assert.equal(await lock(page), null, `${at}: refused`);
        await page.evaluate('window.__lock.refuse = 0');
        await page.touchscreen.tap(450, 200);
        assert.equal(await lock(page), 'landscape', `${at}: locked`);
        // the player leaves full screen: back with the next tap
        await page.evaluate('document.exitFullscreen()');
        await page.touchscreen.tap(450, 200);
        assert.equal(await lock(page), 'landscape', `${at}: locked again`);
        assert.deepEqual(errors, [], at);
        await page.close();
      }
    } finally {
      await ctx.close();
    }
  },
);

test(
  'browser: the sideways lock stays between the screens of a game and ends with it',
  { skip },
  async () => {
    const ctx = await b.browser.newContext({
      viewport: { width: 915, height: 412 },
      hasTouch: true,
      isMobile: true,
    });
    await ctx.addInitScript(FAKE_LOCK);
    try {
      const { page, errors } = await b.openIn(ctx, '/preview.html?game=snake&phone=intro&nosettle');
      await page.waitForSelector('html[data-preview="ready"]', { timeout: 30_000 });
      const bundle = await esbuild.build({
        stdin: {
          contents: `export { screenRouter } from '/js/common/ui.js';
            export { landscapeOnly } from '/js/common/landscape.js';`,
        },
        bundle: true,
        write: false,
        format: 'iife',
        globalName: 'kit',
        plugins: buildOptions(false).js.plugins,
      });
      await page.addScriptTag({ content: bundle.outputFiles[0].text });
      const r = await page.evaluate<(string | null)[]>(`(async () => {
        const { screenRouter, landscapeOnly } = kit;
        const root = document.body.appendChild(document.createElement('div'));
        const pad = (el) => ({ destroy: landscapeOnly(el) });
        const game = screenRouter(root, {}, { play: pad, break: () => {} }, { landscape: true });
        const out = [];
        const note = () => new Promise((ok) => setTimeout(() => ok(out.push(window.__lock.lock)), 20));
        game.update({ screen: 'play', key: '1' });
        root.dispatchEvent(new Event('pointerup'));
        await note();
        game.update({ screen: 'break', key: '2' });
        await note();
        game.update({ screen: 'play', key: '3' });
        await note();
        game.destroy();
        await note();
        out.push(document.fullscreenElement ? 'full' : 'left');
        return out;
      })()`);
      assert.deepEqual(r, ['landscape', 'landscape', 'landscape', null, 'left']);
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  },
);

test(
  'browser: Kanu-Cup – sideways only on phones, and never a gate while the paddle moves',
  { skip },
  async () => {
    const ctx = await b.browser.newContext({
      viewport: { width: 412, height: 915 },
      hasTouch: true,
      isMobile: true,
    });
    await ctx.addInitScript(FAKE_LOCK);
    // a phone with sensors that is never still: the calibration goes on and on
    await ctx.addInitScript(`setInterval(() => {
      const e = new Event('devicemotion');
      const a = { x: Math.random() * 9, y: Math.random() * 9, z: 3 };
      Object.assign(e, { acceleration: a, accelerationIncludingGravity: a, interval: 16 });
      e.rotationRate = { alpha: 1, beta: 1, gamma: 1 };
      window.dispatchEvent(e);
    }, 50)`);
    const gate = '.pp-gate-landscape:visible';
    try {
      const { page: intro } = await b.openIn(ctx, '/preview.html?game=kanu&phone=intro&nosettle');
      await intro.waitForSelector(gate, { timeout: 30_000 });
      await intro.close();
      const { page, errors } = await b.openIn(ctx, '/preview.html?game=kanu&phone=calib&nosettle');
      await page.waitForSelector('.kn-ring', { timeout: 30_000 });
      await page.setViewportSize({ width: 915, height: 412 });
      // a tap locks it, also while it is moved
      await page.touchscreen.tap(450, 150);
      assert.equal(await page.evaluate('window.__lock.lock'), 'landscape');
      // the phone is moved, then the page turns in the middle of it
      await page.setViewportSize({ width: 412, height: 915 });
      await page.waitForTimeout(400);
      assert.equal(await page.locator(gate).count(), 0, 'no gate while it is moved');
      // paddling with the buttons: held still
      await page.locator('.kn-tobuttons').click();
      await page.waitForSelector(gate, { timeout: 3000 });
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  },
);

test(
  'browser: an iPhone in its browser is told how to get full screen, nobody else is',
  { skip },
  async () => {
    const upright = { width: 390, height: 664 };
    const sideways = { width: 750, height: 340 };
    const phone = { viewport: upright, hasTouch: true, isMobile: true };
    const userAgent =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
    // Safari on an iPhone: no full screen for a page, no orientation lock
    const SAFARI = `delete Element.prototype.requestFullscreen; delete ScreenOrientation.prototype.lock;`;
    const iphone = await b.browser.newContext({ ...phone, userAgent });
    await iphone.addInitScript(SAFARI);
    const app = await b.browser.newContext({ ...phone, userAgent });
    await app.addInitScript(
      `${SAFARI} Object.defineProperty(navigator, 'standalone', { get: () => true });`,
    );
    const android = await b.browser.newContext(phone);
    const gate = '.pp-gate-landscape:visible';
    try {
      const { page, errors } = await b.openIn(iphone, '/preview.html?game=memory&phone=myTurn');
      await page.waitForSelector(gate, { timeout: 30_000 });
      // the gate: no button that could not do it, but one that says how it goes
      assert.equal(await page.locator(`${gate} .btn.yellow`).count(), 0, 'nothing to lock');
      await page.locator(`${gate} .pp-fs-help`).tap();
      const sheet = page.locator('.pp-fs-sheet');
      assert.equal(await sheet.locator('li').count(), 3, 'three steps');
      // it can be read and closed upright and sideways
      for (const viewport of [upright, sideways]) {
        await page.setViewportSize(viewport);
        const ok = sheet.locator('button');
        await ok.scrollIntoViewIfNeeded();
        const box = (await ok.boundingBox())!;
        assert.ok(
          box.y >= 0 && box.y + box.height <= viewport.height,
          `OK is on ${viewport.width}`,
        );
      }
      await sheet.locator('button').tap();
      assert.equal(await sheet.count(), 0, 'closed');
      assert.deepEqual(errors, []);
      await page.close();
      // the intro says it beforehand
      const intro = '/preview.html?game=memory&phone=intro';
      const told = async (ctx: typeof iphone) => {
        const { page } = await b.openIn(ctx, intro);
        await page.waitForSelector('.pp-landscape-hint', { state: 'attached', timeout: 30_000 });
        const n = await page.locator('.pp-fs-help').count();
        await page.close();
        return n;
      };
      assert.equal(await told(iphone), 1, 'under the hint of the intro');
      assert.equal(await told(app), 0, 'started from the home screen: nothing to tell');
      assert.equal(await told(android), 0, 'a phone that can go full screen: the button does it');
    } finally {
      await Promise.all([iphone.close(), app.close(), android.close()]);
    }
  },
);

test(
  'browser: the preview shows a sideways-only phone screen in a 915×412 frame',
  { skip },
  async () => {
    const frame = 'iframe.preview-sideways';
    const at = async (
      viewport: { width: number; height: number },
      touch: boolean,
      game: string,
    ) => {
      const ctx = await b.browser.newContext({ viewport, hasTouch: touch, isMobile: touch });
      try {
        const { page, errors } = await b.openIn(ctx, `/preview.html?game=${game}&nosettle`);
        await page.waitForSelector('html[data-preview]', { timeout: 30_000 });
        const framed = await page.locator(frame).count();
        const size = framed
          ? await page.evaluate<number[]>(
              `[document.querySelector('${frame}').width, document.querySelector('${frame}').height, document.querySelector('${frame}').contentDocument.body.classList.contains('pp-landscape') ? 1 : 0]`,
            )
          : [];
        return { framed, size, errors };
      } finally {
        await ctx.close();
      }
    };
    // an upright mouse window: the board and a pad as a phone held sideways shows them
    for (const game of ['memory&phone=myTurn', 'horde&phone=fight']) {
      const r = await at({ width: 412, height: 915 }, false, game);
      assert.equal(r.framed, 1, `${game}: framed`);
      assert.deepEqual(r.size, ['915', '412', 1], `${game}: 915×412, the game inside`);
      assert.deepEqual(r.errors, []);
    }
    // not for a screen made upright, a PC (its own layout) or a touch phone (the real gate)
    assert.equal((await at({ width: 412, height: 915 }, false, 'bowling&phone=aim')).framed, 0);
    assert.equal((await at({ width: 1280, height: 720 }, false, 'memory&phone=myTurn')).framed, 0);
    assert.equal((await at({ width: 412, height: 915 }, true, 'memory&phone=myTurn')).framed, 0);
  },
);

test(
  'browser: Durak and Kritzeln on a PC – laid out like the TV, no side panel',
  { skip },
  async () => {
    const ctx = await b.browser.newContext({ viewport: { width: 1920, height: 1080 } });
    try {
      // Durak: the seats on the stage, my moves in the bottom left corner, no table panel
      const d = await b.openIn(ctx, '/preview.html?game=durak&phone=defend&nosettle');
      await d.page.waitForSelector('html[data-preview="ready"]', { timeout: 30_000 });
      assert.equal(await d.page.locator('.wf.corner .wf-stage .dk-seat').count(), 4);
      assert.equal(await d.page.locator('.wf-table').count(), 0, 'no table panel');
      const side = (await d.page.locator('.wf.corner .wf-side').boundingBox())!;
      const hand = (await d.page.locator('.dkp-hand .phand').boundingBox())!;
      assert.ok(side.x < 40 && side.width < 500, 'my panel: bottom left, small');
      assert.ok(hand.x >= side.x + side.width, 'my hand stays clear of my panel');
      assert.deepEqual(d.errors, []);
      await d.close();
      // Kritzeln: the TV's turn, my guess field under the guesses, no panel at all
      const k = await b.openIn(ctx, '/preview.html?game=draw&phone=guess&nosettle');
      await k.page.waitForSelector('html[data-preview="ready"]', { timeout: 30_000 });
      assert.equal(await k.page.locator('.wf-side').count(), 0, 'no side panel');
      assert.equal(
        await k.page.locator('.dr-scores .dr-score').count(),
        4,
        'the scores, as on the TV',
      );
      const input = k.page.locator('.dr-side.right .drp-guess input');
      await input.fill('Haus am See');
      await input.press('Enter');
      assert.deepEqual(
        await k.page.evaluate<unknown[]>(`window.__previewSent.filter((m) => m.a === 'guess')`),
        [{ a: 'guess', text: 'Haus am See' }],
      );
      assert.deepEqual(k.errors, []);
      await k.close();
    } finally {
      await ctx.close();
    }
  },
);

test(
  "browser: Kritzeln's figures take the same part of the picture on a 4K TV, 16 players fit",
  { skip },
  async () => {
    for (const [width, height] of [
      [1920, 1080],
      [3840, 2160],
    ]) {
      const ctx = await b.browser.newContext({ viewport: { width, height } });
      try {
        const { page, errors } = await b.openIn(
          ctx,
          '/preview.html?game=draw&fixture=turn&players=8&nosettle',
        );
        await page.waitForSelector('html[data-preview="ready"]', { timeout: 30_000 });
        const face = async (sel: string) =>
          (await page.locator(`${sel} .face`).first().boundingBox())!.height / height;
        assert.ok((await face('.dr-head')) > 0.08, `${width}: who draws is easy to see`);
        assert.ok((await face('.dr-scores')) > 0.035, `${width}: the faces in the scores`);
        assert.ok((await face('.dr-feed')) > 0.035, `${width}: the faces at the guesses`);
        // the preview has 8 players, the game takes 16: the rows once more
        const [need, room] = await page.evaluate<[number, number]>(`(() => {
          const list = document.querySelector('.dr-scores');
          for (const row of [...list.children]) list.append(row.cloneNode(true));
          return [list.scrollHeight, list.parentElement.clientHeight];
        })()`);
        assert.ok(need <= room, `${width}: 16 rows fit (${need} of ${room} px)`);
        assert.deepEqual(errors, []);
      } finally {
        await ctx.close();
      }
    }
  },
);

test(
  'browser: Panzerschlacht on a PC – its own layout is the whole page, nothing out of the window',
  { skip },
  async () => {
    const { host, code, cookie } = await lobbyWithPlayer('PcTanker');
    const { page, errors, close } = await open(`/${code}`, cookie);
    try {
      await page.waitForSelector('.emote-float:not(.hidden) .emote-btn', { timeout: 10_000 });
      host.send({ t: 'addBot' });
      host.send({ t: 'select', gameId: 'tanks' });
      await host.wait(
        (m) => m.t === 'room' && m.selectedGame === 'tanks' && m.players?.length >= 2,
        5_000,
        'tanks selected with the player and a bot',
      );
      host.send({ t: 'start', gameId: 'tanks', settings: {} });
      await host.game('intro');
      host.send({ t: 'next' });
      await page.waitForSelector('.tk-pad.wf .tk-mapbox canvas', { timeout: 15_000 });
      // no TV picture beside it: the battlefield and the controls are the whole game
      await page.waitForFunction(`!document.body.classList.contains('tv-split')`, null, {
        timeout: 5_000,
      });
      const out = await page.evaluate<string[]>(
        `[...document.querySelectorAll('.tk-controls button, .tk-fire, .tk-mapbox')]
          .filter((e) => e.offsetWidth && e.getBoundingClientRect().right > innerWidth + 1)
          .map((e) => e.className)`,
      );
      assert.deepEqual(out, [], 'nothing sticks out of the window');
      const map = (await page.locator('.tk-mapbox').boundingBox())!;
      assert.ok(map.width > 600, `the battlefield is big: ${map.width}px`);
      // the TV's line (round, turn, wind, clock) right above the battlefield, as on the TV
      const top = (await page.locator('.tk-pad.wf > .tk-top').boundingBox())!;
      assert.ok(
        top.y + top.height <= map.y + 1 && top.y + top.height > map.y - 20,
        'the line is above',
      );
      assert.ok(top.x >= map.x && top.x + top.width <= map.x + map.width, 'over the battlefield');
      // my column starts below the top bar that hovers in the top right corner
      const bar = await page.evaluate<number>(
        `document.querySelector('.topbar').getBoundingClientRect().bottom`,
      );
      const head = (await page.locator('.tk-pad.wf .tk-head').boundingBox())!;
      assert.ok(head.y >= bar, `my column at ${head.y}, the bar to ${bar}`);
      assert.deepEqual(errors, []);
    } finally {
      await close();
      host.close();
    }
  },
);

// (songs cannot start here without a playable song list; its intro is the same kit part, see below)
for (const game of ['quiz', 'price', 'poker', 'zeitstrahl', 'whoami'])
  test(
    `browser: ${game} on a PC – one intro: only the TV picture, not the rules twice`,
    { skip },
    async () => {
      const { host, code, cookie } = await lobbyWithPlayer(`Pc${game}`);
      const { page, errors, close } = await open(`/${code}`, cookie);
      try {
        await page.waitForSelector('.emote-float:not(.hidden) .emote-btn', { timeout: 10_000 });
        host.send({ t: 'addBot' });
        host.send({ t: 'select', gameId: game });
        await host.wait(
          (m) => m.t === 'room' && m.selectedGame === game && m.players?.length >= 2,
          5_000,
          `${game} selected with the player and a bot`,
        );
        host.send({ t: 'start', gameId: game, settings: {} });
        await host.game('intro');
        // the intro is the kit's (nothing to press): a PC shows the TV picture alone, full size
        await page.waitForSelector('.g-pintro', { state: 'attached', timeout: 10_000 });
        await page.waitForFunction(`document.body.classList.contains('pc-watch')`, null, {
          timeout: 10_000,
        });
        assert.equal(
          await page.locator('.p-main:visible').count(),
          0,
          'no second copy of the rules',
        );
        assert.equal(
          await page.evaluate<number>(
            `document.querySelector('.tv-pane').getBoundingClientRect().width`,
          ),
          await page.evaluate<number>('innerWidth'),
        );
        assert.deepEqual(errors, []);
      } finally {
        await close();
        host.close();
      }
    },
  );

test(
  "browser: songs – the intro is the kit's (a PC shows only the TV picture)",
  { skip },
  async () => {
    const { page, errors, close } = await open('/preview.html?game=songs&phone=intro&nosettle');
    try {
      await page.waitForSelector('html[data-preview="ready"]', { timeout: 30_000 });
      assert.equal((await page.locator('.g-pintro .qp-rules li').count()) > 0, true);
      assert.deepEqual(errors, []);
    } finally {
      await close();
    }
  },
);

test(
  'browser: a PC – one grid: the TV picture is see-through, not a second grid with smaller squares',
  { skip },
  async () => {
    const { host, code, cookie } = await lobbyWithPlayer('PcGrid');
    const { page, errors, close } = await open(`/${code}`, cookie);
    try {
      await page.waitForSelector('.emote-float:not(.hidden) .emote-btn', { timeout: 10_000 });
      const frame = page.frameLocator('iframe.tv-frame');
      await frame.locator('body.embed.see-through').waitFor({ state: 'attached', timeout: 10_000 });
      const bg = await page.evaluate<string[]>(`(() => {
      const doc = document.querySelector('iframe.tv-frame').contentDocument;
      const look = (el) => { const s = getComputedStyle(el); return s.backgroundColor + ' ' + s.backgroundImage; };
      return [look(doc.documentElement), look(doc.body), look(document.querySelector('.tv-pane'))];
    })()`);
      assert.deepEqual(
        bg,
        Array(3).fill('rgba(0, 0, 0, 0) none'),
        "nothing painted over the page's grid",
      );
      if (process.env.PP_SHOT) {
        await page.screenshot({ path: `${process.env.PP_SHOT}.lobby.png` });
        host.send({ t: 'addBot' });
        host.send({ t: 'select', gameId: 'quiz' });
        await host.wait((m) => m.t === 'room' && m.selectedGame === 'quiz', 5_000, 'quiz');
        host.send({ t: 'start', gameId: 'quiz', settings: {} });
        await host.game('intro');
        await page.waitForTimeout(1500);
        await page.screenshot({ path: `${process.env.PP_SHOT}.intro.png` });
      }
      assert.deepEqual(errors, []);
    } finally {
      await close();
      host.close();
    }
  },
);

for (const [game, scene, stage, a] of [
  ['geo', 'guess', '.wf.geo-p .wf-stage .geo-map-wrap', 'pin'],
  ['wimmel', 'search', '.wf.wm-p .wf-stage .wm-pscene', 'lock'],
] as const)
  test(
    `browser: ${game} on a PC – one big picture, a click pins, Enter sends`,
    { skip },
    async () => {
      const { page, errors, close } = await open(
        `/preview.html?game=${game}&phone=${scene}&nosettle`,
      );
      try {
        await page.waitForSelector('html[data-preview="ready"]', { timeout: 30_000 });
        await page.waitForSelector(stage, { timeout: 10_000 });
        const box = (await page.locator(stage).boundingBox())!;
        assert.ok(
          box.width > 600 && box.height > 400,
          `the picture is big: ${box.width}×${box.height}`,
        );
        // no second picture on the right
        assert.equal(await page.locator(`.wf-side ${stage.split(' ').at(-1)}`).count(), 0);
        await page.mouse.click(box.x + box.width * 0.55, box.y + box.height * 0.6);
        await page.keyboard.press('Enter');
        const sent = await page.evaluate<unknown[]>(
          `window.__previewSent.filter((m) => m.a === ${JSON.stringify(a)})`,
        );
        assert.equal(sent.length, 1, 'Enter sends the pin');
        assert.deepEqual(errors, []);
      } finally {
        await close();
      }
    },
  );

test(
  'browser: a game pad on a PC – keys play, no touch stick; a phone keeps it',
  { skip },
  async () => {
    const { page, errors, close } = await open('/preview.html?game=blast&phone=play&nosettle');
    try {
      await page.waitForSelector('html[data-preview="ready"]', { timeout: 30_000 });
      await page.waitForSelector('.pad-desk', { timeout: 10_000 });
      assert.equal(
        await page.locator('pp-joystick').first().isVisible(),
        false,
        'no stick on a PC',
      );
      assert.equal(await page.locator('pp-button').first().isVisible(), false, 'no touch button');
      assert.equal(await page.locator('.pp-pad-keys').count(), 1, 'the keys are shown');
      assert.deepEqual(errors, []);
    } finally {
      await close();
    }
    const ctx = await b.browser.newContext({
      viewport: { width: 844, height: 390 },
      hasTouch: true,
      isMobile: true,
    });
    try {
      const phone = await b.openIn(ctx, '/preview.html?game=blast&phone=play&nosettle');
      await phone.page.waitForSelector('html[data-preview="ready"]', { timeout: 30_000 });
      await phone.page.waitForSelector('pp-joystick', { state: 'visible', timeout: 10_000 });
      assert.equal(await phone.page.locator('.pad-desk').count(), 0);
    } finally {
      await ctx.close();
    }
  },
);

test(
  'browser: Panzerschlacht on a PC – the battlefield big, the controls below it, the mouse aims',
  { skip },
  async () => {
    const { page, errors, close } = await open('/preview.html?game=tanks&phone=aim&nosettle');
    try {
      await page.waitForSelector('html[data-preview="ready"]', { timeout: 30_000 });
      await page.waitForSelector('.tk-pad.wf .tk-mapbox canvas', { timeout: 10_000 });
      const map = (await page.locator('.tk-mapbox').boundingBox())!;
      const ctl = (await page.locator('.tk-foot').boundingBox())!;
      assert.ok(map.width > 700, `the map is big: ${map.width}px`);
      assert.ok(ctl.y >= map.y + map.height, 'the controls are below the map');
      // no touchpad for the mouse: it pulls the arrow on the battlefield
      assert.equal(await page.locator('.tk-touch').isVisible(), false);
      const aim = () => page.locator('.tk-val b').allTextContents();
      const before = await aim();
      const [x, y] = [map.x + map.width / 2, map.y + 40];
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x - 60, y + 10, { steps: 4 });
      await page.mouse.move(x + 60, y - 10, { steps: 4 });
      await page.mouse.up();
      assert.notDeepEqual(await aim(), before, 'dragging aims');
      assert.deepEqual(errors, []);
    } finally {
      await close();
    }
  },
);

test(
  'browser: Panzerschlacht on a phone – the touchpad aims, two plane buttons turn an air strike',
  { skip },
  async () => {
    const ctx = await b.browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    try {
      const sent = (page: Page, a: string) =>
        page.evaluate<Record<string, number>[]>(
          `window.__previewSent.filter((m) => m.a === '${a}')`,
        );
      const swipe = async (page: Page) => {
        const box = (await page.locator('.tk-touch').boundingBox())!;
        const at = (i: number) => ({
          touchPoints: [{ x: box.x + box.width / 2 + i * 8, y: box.y + box.height / 2 - i * 3 }],
        });
        const cdp = await ctx.newCDPSession(page);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', ...at(0) });
        for (let i = 1; i <= 8; i++)
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', ...at(i) });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      };
      const p = await b.openIn(ctx, '/preview.html?game=tanks&phone=aim&nosettle');
      await p.page.waitForSelector('html[data-preview="ready"]', { timeout: 30_000 });
      await swipe(p.page);
      await p.page.waitForFunction(`window.__previewSent.some((m) => m.a === 'aim')`, null, {
        timeout: 5_000,
      });
      assert.deepEqual(p.errors, []);
      await p.close();

      const s = await b.openIn(ctx, '/preview.html?game=tanks&phone=strike&nosettle');
      await s.page.waitForSelector('html[data-preview="ready"]', { timeout: 30_000 });
      assert.equal(await s.page.locator('.tk-dir').count(), 2);
      for (const [i, dir] of [
        [0, -1],
        [1, 1],
      ]) {
        await s.page.locator('.tk-dir').nth(i).tap();
        await s.page.waitForFunction(
          `window.__previewSent.some((m) => m.a === 'target' && m.dir === ${dir})`,
          null,
          { timeout: 5_000 },
        );
        assert.equal(await s.page.locator('.tk-dir.on').count(), 1);
      }
      const marks = (await sent(s.page, 'target')).length;
      await swipe(s.page);
      await s.page.waitForFunction(
        `window.__previewSent.filter((m) => m.a === 'target').length > ${marks}`,
        null,
        { timeout: 5_000 },
      );
      assert.deepEqual(s.errors, []);
      await s.close();
    } finally {
      await ctx.close();
    }
  },
);

test(
  'browser: Panzerschlacht on a phone – an aid says it works at once, crates stay as they are while lights blink',
  { skip },
  async () => {
    const ctx = await b.browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    try {
      // counts how often a crate and the ground under the small things are painted
      await ctx.addInitScript(`(() => {
        window.__painted = { crates: 0, ground: 0 };
        const c = CanvasRenderingContext2D.prototype;
        const { putImageData, fillRect } = c;
        c.putImageData = function (...a) {
          window.__painted.ground++;
          return putImageData.apply(this, a);
        };
        c.fillRect = function (x, y, w, h) {
          if (this.fillStyle === '#c8965a' && w === 9 && h === 8) window.__painted.crates++;
          return fillRect.call(this, x, y, w, h);
        };
      })()`);
      const { page, errors, close } = await b.openIn(
        ctx,
        '/preview.html?game=tanks&phone=aid&nosettle',
      );
      await page.waitForSelector('html[data-preview="ready"]', { timeout: 30_000 });
      await page.waitForSelector('.tk-fire.aid', { timeout: 5_000 });
      await page.waitForFunction('window.__painted.crates > 0', null, { timeout: 5_000 });
      // (the pictures of the things come late and paint the ground once more)
      await page.waitForTimeout(1000);
      await page.evaluate('window.__painted = { crates: 0, ground: 0 }');
      await page.waitForFunction('window.__painted.ground >= 4', null, { timeout: 10_000 });
      assert.equal(await page.evaluate('window.__painted.crates'), 0, 'the crate is left alone');
      // another weapon: the button fires again
      await page.locator('.tk-now').tap();
      await page.locator('.tk-sheet .tk-weapon').first().tap();
      await page.waitForSelector('.tk-fire:not(.aid)', { timeout: 5_000 });
      assert.deepEqual(errors, []);
      await close();
    } finally {
      await ctx.close();
    }
  },
);

test('browser: Besiedeln – three taps on the kraken slay it', { skip }, async () => {
  // (1280×720: the big-screen layout of the phone page)
  const { page, errors, close } = await open('/preview.html?game=besiedeln&phone=kraken&nosettle');
  await page.waitForSelector('html[data-preview="ready"]', { timeout: 30_000 });
  // the kraken's colour on the island canvas: where it is, in the page
  const where = () =>
    page.evaluate<{ x: number; y: number } | null>(`(() => {
      const c = document.querySelector('.bs-island');
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let sx = 0, sy = 0, n = 0;
      for (let i = 0; i < d.length; i += 4)
        if (d[i] === 0xc0 && d[i + 1] === 0x45 && d[i + 2] === 0x7e) {
          sx += (i / 4) % c.width;
          sy += Math.floor(i / 4 / c.width);
          n++;
        }
      if (n < 30) return null;
      const r = c.getBoundingClientRect();
      return { x: r.left + ((sx / n) * r.width) / c.width, y: r.top + ((sy / n) * r.height) / c.height };
    })()`);
  let at: { x: number; y: number } | null = null;
  for (let k = 0; k < 40 && !at; k++) {
    await sleep(100);
    at = await where();
  }
  assert.ok(at, 'the kraken rose');
  await sleep(500); // all the way up
  const sent = () =>
    page.evaluate<{ a: string; id?: number }[]>(
      `window.__previewSent.filter((m) => m.a === 'kraken')`,
    );
  for (let k = 0; k < 2; k++) {
    await page.mouse.click(at.x, at.y);
    await sleep(120);
  }
  assert.deepEqual(await sent(), [], 'two hits are not enough');
  await page.mouse.click(at.x, at.y);
  await sleep(120);
  assert.deepEqual(await sent(), [{ a: 'kraken', id: 1 }]);
  await page.mouse.click(at.x, at.y);
  assert.equal((await sent()).length, 1, 'sent once');
  assert.deepEqual(errors, []);
  await close();
});

test(
  'browser: a pinch never zooms the phone page, so ✕ of the arcade stays on the screen',
  { skip },
  async () => {
    const host = await openHost(b.srv);
    const room = await host.wait((m) => m.t === 'room');
    const cookie = await newDevice(b.srv, room.code);
    await req('POST', `${b.srv.P}/api/profiles`, { cookie, body: { name: 'Pia' } });
    const ctx = await b.browser.newContext({
      viewport: { width: 390, height: 664 },
      hasTouch: true,
      isMobile: true,
    });
    try {
      const [name, value] = cookie.split('=');
      await ctx.addCookies([{ name, value, url: b.srv.P }]);
      // Safari on iPhone ignores user-scalable=no: Chromium must not see it either
      await ctx.route(`**/${room.code}`, async (route) => {
        const response = await route.fetch();
        const html = await response.text();
        assert.match(html, /, user-scalable=no/);
        await route.fulfill({ response, body: html.replace(', user-scalable=no', '') });
      });
      const { page, errors } = await b.openIn(ctx, `/${room.code}`);
      await page.waitForSelector('.arcade-btn');
      const cdp = await ctx.newCDPSession(page);
      const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', xs: number[], y: number) =>
        cdp.send('Input.dispatchTouchEvent', {
          type,
          touchPoints: xs.map((x, id) => ({ x, y, id })),
        });
      /** Two fingers move apart around (x, y). */
      const pinch = async (x: number, y: number) => {
        await touch('touchStart', [x - 40, x + 40], y);
        for (let d = 44; d <= 76; d += 4) {
          await touch('touchMove', [x - d, x + d], y);
          await sleep(16);
        }
        await touch('touchEnd', [], y);
        await sleep(300);
      };
      const scale = () => page.evaluate<number>('visualViewport.scale');
      await pinch(270, 60); // the header
      assert.equal(await scale(), 1, 'header');
      await pinch(195, 400); // the lobby
      assert.equal(await scale(), 1, 'lobby');

      await page.tap('.arcade-btn');
      await page.tap('.arcade-game:has(img[alt="🏀"])');
      await page.waitForSelector('.arcade-canvas');
      await pinch(195, 400);
      assert.equal(await scale(), 1, 'arcade');
      await page.tap('.arcade-bar button[aria-label]:last-child');
      assert.equal(await page.locator('.arcade').count(), 0, 'out of the arcade');
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
      host.close();
    }
  },
);

test(
  'browser: "To the game", ◀ and ✕ pause an arcade minigame until the player is back',
  { skip },
  async () => {
    const host = await openHost(b.srv);
    const room = await host.wait((m) => m.t === 'room');
    const cookie = await newDevice(b.srv, room.code);
    await req('POST', `${b.srv.P}/api/profiles`, { cookie, body: { name: 'Ari' } });
    const { page, errors, close } = await open(`/${room.code}`, cookie);
    await host.wait(
      (m) => m.t === 'room' && m.players.some((p: Msg) => p.name === 'Ari' && p.online),
      10_000,
      'phone online',
    );
    // Korbwurf: the basket swings all the time – the picture only stands still while paused
    const picture = () =>
      page.evaluate<string>(`document.querySelector('.arcade-canvas').toDataURL()`);
    const moving = async () => {
      const a = await picture();
      await sleep(400);
      return a !== (await picture());
    };
    await page.click('.arcade-btn');
    await page.click('.arcade-game:has(img[alt="🏀"])');
    await page.waitForSelector('.arcade-canvas');
    assert.ok(await moving(), 'the minigame runs');

    // the party goes on: the phone gets a new game screen, the arcade shows the way back
    const sets = (await schemaOf(host, 'quiz'))
      .find((f) => f.key === 'sets')
      .options.filter((o: Msg) => !o.custom)
      .map((o: Msg) => o.value);
    host.send({ t: 'start', gameId: 'quiz', settings: { rounds: 1, answerTime: 15, sets } });
    await page.click('.arcade-nudge:not(.hidden)', { timeout: 10_000 });
    assert.equal(await page.locator('.arcade').count(), 0, 'back at the party');
    assert.ok(await page.locator('.arcade-btn.paused .arcade-badge').isVisible(), '⏸ on 🕹️');

    // 🕹️: the run is still there, frozen, until "Resume"
    await page.click('.arcade-btn');
    await page.waitForSelector('.arcade-paused');
    assert.equal(await page.locator('.arcade-btn.paused').count(), 0);
    assert.ok(await page.locator('.arcade-nudge').isHidden(), 'no nudge any more');
    assert.equal(await moving(), false, 'paused');
    await page.click('.arcade-paused button');
    assert.equal(await page.locator('.arcade-paused').count(), 0);
    assert.ok(await moving(), 'goes on');

    // ✕ pauses it too: the run waits behind 🕹️
    await page.click('.arcade-bar button[aria-label]:last-child');
    assert.equal(await page.locator('.arcade').count(), 0);
    assert.ok(await page.locator('.arcade-btn.paused .arcade-badge').isVisible(), '⏸ after ✕');
    await page.click('.arcade-btn');
    await page.waitForSelector('.arcade-paused');
    assert.equal(await moving(), false, 'paused by ✕');
    await page.click('.arcade-paused button');
    assert.ok(await moving(), 'goes on after ✕');

    // ◀ pauses it and shows the menu with the run waiting on top
    await page.click('.arcade-bar button[aria-label]:first-child');
    await page.waitForSelector('.arcade-list .arcade-resume');
    assert.equal(await page.locator('.arcade-canvas').count(), 0, 'menu instead of the run');
    await page.click('.arcade-resume');
    await page.waitForSelector('.arcade-paused');
    assert.equal(await moving(), false, 'paused by ◀');
    await page.click('.arcade-paused button');
    assert.ok(await moving(), 'goes on after ◀');

    // another minigame ends the waiting run
    await page.click('.arcade-bar button[aria-label]:first-child');
    await page.click('.arcade-game:has(img[alt="🐸"])');
    await page.waitForSelector('.arcade-canvas');
    await page.click('.arcade-bar button[aria-label]:first-child');
    await page.waitForSelector('.arcade-list');
    assert.equal(await page.locator('.arcade-resume').count(), 1, 'one run waits');
    await page.click('.arcade-resume');
    await page.waitForSelector('.arcade-paused');
    assert.equal(await page.locator('.arcade-bar img[alt="🐸"]').count(), 1, 'the 🐸 run waits');

    assert.deepEqual(errors, []);
    await close();
    host.close();
  },
);

test(
  'browser: mood busts – cut at the waist, a sign per mood, a flash returns',
  { skip },
  async () => {
    const { page, errors, close } = await open('/preview.html?lab');
    await page.waitForSelector('.lab-busts .bust .bust-avatar canvas', { timeout: 10_000 });
    const moods = await page.$$eval('.lab-busts .bust', (els) =>
      els.map((e) => ({
        mood: [...e.classList].find((c) => c.startsWith('mood-')),
        mark: e.querySelector('.bust-mark') !== null,
        // the bust is shorter than the avatar inside (the legs are cut off)
        cut:
          e.getBoundingClientRect().height <
          e.querySelector('canvas')!.getBoundingClientRect().height,
      })),
    );
    assert.deepEqual(
      moods.slice(0, 5).map((m) => m.mood),
      ['mood-idle', 'mood-thinking', 'mood-happy', 'mood-sad', 'mood-angry'],
    );
    assert.ok(moods.every((m) => m.cut));
    assert.deepEqual(
      moods.filter((m) => m.mark).map((m) => m.mood),
      ['mood-thinking', 'mood-angry', 'mood-surprised', 'mood-thinking'],
    );
    // the last bust thinks; "timeout" makes it angry for a moment (REACT_MS), then it thinks again
    const last = page.locator('.lab-busts .lab-view').last();
    await last.getByRole('button', { name: 'timeout' }).click();
    assert.match((await last.locator('.bust').getAttribute('class'))!, /mood-angry/);
    await page.waitForSelector('.lab-busts .lab-view:last-child .bust.mood-thinking', {
      timeout: 5_000,
    });
    assert.deepEqual(errors, []);
    await close();
  },
);

test(
  'browser: canvas busts – painted in every facing, the profiles turned the other way',
  { skip },
  async () => {
    const { page, errors, close } = await open('/preview.html?lab');
    await page.waitForSelector('.lab-sprites canvas.lab-sprite', { timeout: 10_000 });
    // wait until the game loop painted every facing
    await page.waitForFunction(
      () =>
        [...document.querySelectorAll<HTMLCanvasElement>('.lab-sprites canvas')].every((c) =>
          c
            .getContext('2d')!
            .getImageData(0, 0, c.width, c.height)
            .data.some((v, i) => i % 4 === 3 && v > 0),
        ),
      undefined,
      { timeout: 10_000 },
    );
    const shots = await page.$$eval('.lab-sprites canvas', (els) =>
      (els as HTMLCanvasElement[]).map((c) => {
        const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height);
        return {
          facing: c.dataset.facing,
          w: c.width,
          h: c.height,
          px: [...d.data].filter((v, i) => i % 4 === 3 && v > 0).length,
          data: c.toDataURL(),
        };
      }),
    );
    assert.deepEqual(
      shots.map((s) => s.facing),
      ['front', 'left', 'right', 'back'],
    );
    // cut at the waist (BUST_H = 43 avatar px → 86 canvas px; the lab adds 12 above for the sign)
    assert.ok(shots.every((s) => s.h === 98 && s.px > 200));
    const [front, left, right] = shots;
    assert.notEqual(left.data, front.data);
    assert.notEqual(right.data, front.data);
    assert.notEqual(left.data, right.data);
    assert.deepEqual(errors, []);
    await close();
  },
);

test('browser: the admin page loads on the admin port', { skip }, async () => {
  const ctx = await b.browser.newContext();
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(`HTTP ${r.status()} ${new URL(r.url()).pathname}`);
  });
  await page.goto(b.srv.H + '/');
  await page.waitForFunction(`document.body.childElementCount > 1`, null, { timeout: 10_000 });
  await sleep(300);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test(
  'browser: one 🔊 on TV and phone – a phone that turns its sound on gets the TV sound',
  { skip },
  async () => {
    const { cookie: tvCookie } = await hostCookie(b.srv);
    const tv = await open('/tv/ABCDE', tvCookie);
    await tv.page.waitForSelector('.topbar .sound-btn', { timeout: 10_000 });
    // no separate music and sound effect buttons any more
    assert.equal(await tv.page.locator('.topbar .sound-btn').count(), 1);
    // (the game's ⏸ ⏩ 🏠 icons wait hidden in the lobby; only ▶ to fold the bar is there)
    assert.equal(
      await tv.page.locator('.topbar > button.btn.icon:not(.hidden, .topbar-fold)').count(),
      0,
    );
    // ▶ folds the bar into the corner – only ◀ stays, the screen gets the room back – and the
    // TV remembers it after a reload; ◀ unfolds it again
    const reach = () =>
      tv.page.evaluate<number>(
        `parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--topbar-w'))`,
      );
    const wide = await reach();
    await tv.page.click('.topbar .topbar-fold');
    assert.equal(await tv.page.locator('.topbar .sound-btn:visible').count(), 0);
    await tv.page.waitForFunction(
      `parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--topbar-w')) < ${wide}`,
      null,
      { timeout: 5_000 },
    );
    await tv.page.reload();
    await tv.page.waitForSelector('.topbar.folded .topbar-fold', { timeout: 10_000 });
    assert.equal(await tv.page.locator('.topbar .sound-btn:visible').count(), 0);
    await tv.page.click('.topbar .topbar-fold');
    await tv.page.waitForSelector('.topbar:not(.folded) .sound-btn', {
      state: 'visible',
      timeout: 5_000,
    });
    // (measured by a ResizeObserver: a frame after the buttons are back)
    await tv.page.waitForFunction(
      `parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--topbar-w')) === ${wide}`,
      null,
      { timeout: 5_000 },
    );
    await tv.page.click('.topbar .sound-btn');
    assert.equal(await tv.page.locator('.sound-pop:not(.hidden) .music-slider').count(), 2);

    const host = await openHost(b.srv);
    const room = await host.wait((m) => m.t === 'room');
    const cookie = await newDevice(b.srv, room.code);
    await req('POST', `${b.srv.P}/api/profiles`, { cookie, body: { name: 'Sol' } });
    const frames: string[] = [];
    const phone = await open(`/${room.code}`, cookie, async (p) =>
      p.on('websocket', (ws) => ws.on('framereceived', (f) => frames.push(String(f.payload)))),
    );
    // a PC (this window): its 🔊 is the one in the host screen's top bar, the only one
    await phone.page.waitForSelector('.topbar .sound-btn', { timeout: 10_000 });
    assert.equal(await phone.page.locator('.sound-btn:visible').count(), 1);
    await host.wait(
      (m) => m.t === 'room' && m.players.some((p: Msg) => p.name === 'Sol' && p.online),
      10_000,
      'phone online',
    );
    const sfx = () => frames.filter((f) => f.includes('"t":"sfx"')).length;
    // muted at first: the TV's sound effects don't reach it
    host.send({ t: 'sfx', name: 'ding', args: [] });
    await sleep(300);
    assert.equal(sfx(), 0);

    // the sound effect slider up: from now on they do
    await phone.page.click('.sound-btn');
    const slider = phone.page.locator('.sound-pop .music-slider').nth(1);
    await slider.fill('60');
    await sleep(300);
    host.send({ t: 'sfx', name: 'ding', args: [] });
    await sleep(300);
    assert.equal(sfx(), 1);
    assert.match(
      (await phone.page.locator('.sound-pop .sound-pct').nth(1).textContent()) || '',
      /60%/,
    );
    assert.deepEqual([...tv.errors, ...phone.errors], []);
    host.close();
    await tv.close();
    await phone.close();
  },
);

test(
  'browser: HOST on a PC opens the host screen – 🎮 Mitspielen plays under the top bar, 📺 only hosts again',
  { skip },
  async () => {
    const { cookie } = await newHost(b.srv, 'PcHost');
    const ctx = await b.browser.newContext({ viewport: { width: 1440, height: 900 } });
    const [name, value] = cookie.split('=');
    await ctx.addCookies([{ name, value, url: b.srv.P }]);
    try {
      const { page, errors } = await b.openIn(ctx, '/?host');
      // still logged in: no profile picker, no PIN, no question – the host screen
      await page.waitForURL(/\/tv\/[A-Z]{5}$/, { timeout: 10_000 });
      const code = new URL(page.url()).pathname.slice(4);
      await page.waitForFunction(APP_READY, null, { timeout: 10_000 });
      assert.equal(await page.evaluate(`document.body.classList.contains('viewer')`), false);
      // one 🔊 for this screen, hosting or playing: the same button, the same settings
      const music = async (set?: string) => {
        await page.click('.topbar .sound-btn');
        const slider = page.locator('.sound-pop:not(.hidden) .music-slider').first();
        if (set) await slider.fill(set);
        const v = await slider.inputValue();
        await page.click('.topbar .sound-btn');
        return v;
      };
      const soundLook = () =>
        page.evaluate<string>(`document.querySelector('.topbar .sound-btn').className`);
      const hostLook = await soundLook();
      await music('30');
      // 🎮 Mitspielen: the lobby page in its PC layout – the host screen fills it (with the
      // owner's buttons), the platform's top bar above, no phone UI
      await page.click('.play-here', { timeout: 10_000 });
      await page.waitForURL(new RegExp(`/${code}$`), { timeout: 10_000 });
      await page.waitForSelector('.topbar .pc-host-only', { timeout: 10_000 });
      await page.waitForFunction(`document.body.classList.contains('pc-solo')`, null, {
        timeout: 10_000,
      });
      assert.equal(await page.locator('.tv-btn:visible, .emote-bar:visible').count(), 0);
      assert.equal(
        await page.evaluate(`!!document.querySelector('.tv-frame').hasAttribute('data-control')`),
        true,
      );
      assert.equal(await soundLook(), hostLook);
      assert.equal(await music(), '30');
      await music('70');
      // the host screen's buttons work in the picture: a click picks the game
      const tv = page.frameLocator('.tv-frame');
      await tv.locator('.game-card', { hasText: 'Mühle' }).click({ timeout: 10_000 });
      await tv.locator('.game-card.selected', { hasText: 'Mühle' }).waitFor({ timeout: 10_000 });
      // I am in the list – the lobby's owner has no ✕
      const mine = tv.locator('.player-row', { hasText: 'PcHost' });
      await mine.waitFor({ timeout: 10_000 });
      assert.equal(await mine.locator('.kick').count(), 0);
      // the profile slides in from the side; its editor takes the same panel's place, and cancel
      // comes back to the profile – one panel, the lobby stays behind it
      await page.click('.topbar .pc-profile');
      await page.waitForSelector('.sheet .sheet-head', { timeout: 10_000 });
      await page.click('.sheet-head .btn.block');
      await page.waitForSelector('.sheet .editor-preview-box', { timeout: 10_000 });
      assert.equal(await page.locator('.sheet').count(), 1);
      assert.equal(await page.locator('.sheet .sheet-head').count(), 0);
      assert.equal(await page.evaluate(`document.body.classList.contains('pc-solo')`), true);
      // cancel and save stay at the bottom of the panel; save waits for a change
      const save = page.locator('.sheet .editor-actions .btn.yellow');
      assert.equal(await save.isDisabled(), true);
      await page.fill('.sheet input.input', 'Umbenannt');
      assert.equal(await save.isDisabled(), false);
      await page.fill('.sheet input.input', 'PcHost');
      assert.equal(await save.isDisabled(), true);
      const barBottom = await page.evaluate(
        `(() => { const s = document.querySelector('.sheet'), b = document.querySelector('.sheet .editor-actions');
          return Math.round(s.getBoundingClientRect().bottom - b.getBoundingClientRect().bottom); })()`,
      );
      assert.ok(Number(barBottom) <= 24, `bar ${barBottom}px above the panel's bottom`);
      await page.locator('.sheet .editor-actions .btn.ghost').click();
      await page.waitForSelector('.sheet .sheet-head', { timeout: 10_000 });
      await page.click('.sheet-close');
      // in a game: the owner's ⏸ ⏩ 🏠 are icons, every button of the bar as high as the others
      const host = await openHost(b.srv, code, cookie);
      host.send({ t: 'start', gameId: 'memory', settings: {} });
      await page.waitForSelector('.topbar .topbar-abort:not(.hidden)', { timeout: 10_000 });
      const bar = await page.evaluate<{ text: string; h: number }[]>(
        `[...document.querySelectorAll('.topbar button')].filter((b) => b.offsetWidth).map((b) => ({ text: b.textContent.trim(), h: Math.round(b.getBoundingClientRect().height) }))`,
      );
      assert.deepEqual(new Set(bar.map((x) => x.h)).size, 1, JSON.stringify(bar));
      assert.deepEqual(
        bar.map((x) => x.text),
        bar.map(() => ''),
      );
      host.send({ t: 'abort' });
      host.close();
      await page.waitForFunction(`document.body.classList.contains('pc-solo')`, null, {
        timeout: 10_000,
      });
      // 📺 (lit while playing): back to only hosting – I leave the players
      await page.click('.pc-host-only');
      await page.waitForURL(new RegExp(`/tv/${code}$`), { timeout: 10_000 });
      await page.waitForSelector('.topbar .play-here', { timeout: 10_000 });
      assert.equal(await music(), '70');
      await page.waitForSelector('.player-row', { timeout: 10_000 }).catch(() => {});
      assert.equal(await page.locator('.player-row', { hasText: 'PcHost' }).count(), 0);
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  },
);

test(
  'browser: HOST without a login shows the VIP picker and asks for the PIN',
  { skip },
  async () => {
    await newHost(b.srv, 'LoggedOutVip');
    const { page, errors, close } = await open('/?host');
    try {
      await page.locator('.profile-item', { hasText: 'LoggedOutVip' }).click({ timeout: 10_000 });
      await page.waitForSelector('input[type="password"], input[inputmode="numeric"]', {
        timeout: 10_000,
      });
      assert.equal(await page.locator('.host-choice').count(), 0);
      assert.deepEqual(errors, []);
    } finally {
      await close();
    }
  },
);

test(
  'browser: HOST on a phone opens the lobby and plays in it with the remote',
  { skip },
  async () => {
    // a VIP whose host login is still valid (no PIN screen)
    const { cookie } = await newHost(b.srv, 'PocketHost');
    const ctx = await b.browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const [name, value] = cookie.split('=');
    await ctx.addCookies([{ name, value, url: b.srv.P }]);
    // which page starts an audio engine (the hidden TV view has none of its own)
    await ctx.addInitScript(
      `{ const A = AudioContext; window.AudioContext = class extends A { constructor() { super(); (window.top.__engines ??= []).push(location.pathname); } }; }`,
    );
    try {
      // still logged in: straight on, no profile picker
      const { page, errors } = await b.openIn(ctx, '/?host');
      // not the widescreen host screen: the lobby page with the VIP remote (🎮)
      await page.waitForURL(/\/[A-Z]{5}$/, { timeout: 10_000 });
      const code = new URL(page.url()).pathname.slice(1);
      await page.waitForSelector('.remote-fab', { timeout: 10_000 });
      // inviting without a TV: the remote shows the code, the QR code and shares the link
      await page.click('.remote-fab');
      await page.waitForSelector('.remote-invite', { timeout: 10_000 });
      assert.equal(await page.textContent('.remote-invite-code b'), code);
      // the lobby's options in one group (Neue Lobby with them), the games in two columns that
      // fit the phone – no sideways scrolling
      await page.locator('.remote-switches .btn', { hasText: 'Neue Lobby' }).waitFor();
      const fit = await page.evaluate<{ cols: number; over: number }>(
        `(() => { const s = document.querySelector('.remote-games').closest('.sheet'); return { cols: getComputedStyle(document.querySelector('.remote-games')).gridTemplateColumns.split(' ').length, over: s.scrollWidth - s.clientWidth }; })()`,
      );
      assert.deepEqual(fit, { cols: 2, over: 0 });
      await page.click('.remote-invite button[aria-label]');
      await page.waitForFunction(
        `document.querySelector('.remote-qr:not(.hidden)')?.naturalWidth > 0`,
        null,
        { timeout: 10_000 },
      );
      await page.evaluate(
        `navigator.share = (d) => { window.__shared = d; return Promise.resolve(); }`,
      );
      await page.click('.remote-invite .row > .btn >> nth=0');
      const shared = await page.evaluate<{ url: string }>(`window.__shared`);
      assert.match(shared.url, new RegExp(`/${code}$`));
      // no TV: the phone is the lobby's speaker – the TV view runs hidden and passes the lobby
      // music on to a guest with 🔊 on
      await page.waitForSelector('.tv-pane.hidden iframe.tv-frame[src][data-speaker]', {
        state: 'attached',
        timeout: 10_000,
      });
      const guestDev = await newDevice(b.srv, code);
      const prof = await req('POST', `${b.srv.P}/api/profiles`, {
        cookie: guestDev,
        body: { name: 'Ohr' },
      });
      assert.equal(prof.status, 200, prof.text);
      const guest = new Client(`ws://127.0.0.1:${b.srv.PP}/ws?room=${code}`, guestDev);
      try {
        await guest.wait((m) => m.t === 'room');
        guest.send({ t: 'sound', on: true });
        await guest.wait((m) => m.t === 'music' && !!m.track, 10_000, 'the lobby music');
      } finally {
        guest.close();
      }
      // … and the speaker phone itself plays it: its 🔊 is on without a TV. The TV view in it uses
      // the page's engine – one music, not two copies
      await page.waitForFunction(
        `document.querySelector('.sound-track-name')?.textContent?.length > 1`,
        null,
        { timeout: 10_000 },
      );
      assert.deepEqual(await page.evaluate(`window.__engines`), [`/${code}`]);
      // the phone's /tv/ is the read-only picture – its remote is the lobby page
      const tv = await b.openIn(ctx, `/tv/${code}`);
      await tv.page.waitForFunction(`document.body.classList.contains('viewer')`, null, {
        timeout: 10_000,
      });
      assert.deepEqual(errors, []);
      assert.deepEqual(tv.errors, []);
    } finally {
      await ctx.close();
    }
  },
);

test(
  'browser: HOST on a big screen opens the host screen /tv/<CODE> right away',
  { skip },
  async () => {
    const { cookie } = await newHost(b.srv, 'BigScreenHost');
    const { page, errors, close } = await open('/?host', cookie);
    // no question (Nur Hosten or play too): 🎮 Mitspielen on the host screen is the way to play
    await page.waitForURL(/\/tv\/[A-Z]{5}$/, { timeout: 10_000 });
    await page.waitForFunction(APP_READY, null, { timeout: 10_000 });
    assert.equal(await page.evaluate(`document.body.classList.contains('viewer')`), false);
    assert.deepEqual(errors, []);
    await close();
  },
);

/** A lobby with a TV and one player whose device cookie the browser gets. */
async function lobbyWithPlayer(player: string) {
  const host = await openHost(b.srv);
  const room = await host.wait((m) => m.t === 'room');
  const cookie = await newDevice(b.srv, room.code);
  const r = await req('POST', `${b.srv.P}/api/profiles`, { cookie, body: { name: player } });
  assert.equal(r.status, 200, r.text);
  return { host, code: room.code as string, cookie };
}

test(
  'browser: Bombenstimmung on the phone – the arena under the pad, the camera follows; without a TV from the start',
  { skip },
  async () => {
    const { host, code, cookie } = await lobbyWithPlayer('HandyBomber');
    const ctx = await b.browser.newContext({
      viewport: { width: 844, height: 390 },
      hasTouch: true,
      isMobile: true,
    });
    const [name, value] = cookie.split('=');
    await ctx.addCookies([{ name, value, url: b.srv.P }]);
    const { page, errors } = await b.openIn(ctx, `/${code}`);
    try {
      await host.wait((m) => m.t === 'room' && m.players?.length >= 1, 10_000, 'the player');
      host.send({
        t: 'start',
        gameId: 'blast',
        settings: { rounds: 1, roundTime: 90, items: ['bomb'], startKit: 'basic' },
      });
      await host.game('intro');
      host.send({ t: 'next' });
      // a TV is there: only the pad, until the player wants the arena
      await page.waitForSelector('.bl-pad .pp-view-btn', { timeout: 10_000 });
      assert.equal(await page.locator('.pp-view').count(), 0, 'with a TV: off');
      await page.locator('.pp-view-btn').tap();
      await page.waitForSelector('.pp-view canvas', { timeout: 10_000 });
      // walking moves the picture (one of the ways out of a corner is always free)
      await page.waitForTimeout(3_500);
      const at = () => page.evaluate<string>(`document.querySelector('.bl-cam').style.transform`);
      const start = await at();
      for (const key of ['d', 'a']) {
        await page.keyboard.down(key);
        await page.waitForTimeout(400);
        if ((await at()) !== start) break;
        await page.keyboard.up(key);
      }
      assert.notEqual(await at(), start, 'the camera follows');
      // the TV is gone: the phone shows the arena on its own
      host.close();
      await page.waitForTimeout(300);
      await page.reload();
      await page.waitForSelector('.pp-view canvas', { timeout: 15_000 });
      if (process.env.PP_SHOT) await page.screenshot({ path: process.env.PP_SHOT });
      // … and the switch turns it off
      await page.locator('.pp-view-btn').tap();
      await page.waitForSelector('.pp-view', { state: 'detached', timeout: 5_000 });
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
      host.close();
    }
  },
);

test(
  'browser: Schlangengrube on the phone – the pit under the pad, the own head in the middle; without a TV from the start',
  { skip },
  async () => {
    const { host, code, cookie } = await lobbyWithPlayer('HandySchlange');
    const ctx = await b.browser.newContext({
      viewport: { width: 844, height: 390 },
      hasTouch: true,
      isMobile: true,
    });
    const [name, value] = cookie.split('=');
    await ctx.addCookies([{ name, value, url: b.srv.P }]);
    const { page, errors } = await b.openIn(ctx, `/${code}`);
    try {
      await host.wait((m) => m.t === 'room' && m.players?.length >= 1, 10_000, 'the player');
      host.send({ t: 'start', gameId: 'snake', settings: { rounds: 1, roundTime: 120 } });
      await host.game('intro');
      host.send({ t: 'next' });
      const { goAt } = await host.game('play');
      // a TV is there: only the pad, until the player wants the pit
      await page.waitForSelector('.sg-pad .pp-view-btn', { timeout: 10_000 });
      assert.equal(await page.locator('.pp-view').count(), 0, 'with a TV: off');
      await page.locator('.pp-view-btn').tap();
      await page.waitForSelector('.pp-view canvas', { timeout: 10_000 });
      // the middle of the picture has the colour of the own snake, wherever it is by now
      // (a screenshot: a WebGL canvas can't be read back; what lies over the pit is hidden for it)
      const own = await page.$eval('.sg-pad', (el) => {
        const hex = getComputedStyle(el).getPropertyValue('--c').trim();
        return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
      });
      const ownInTheMiddle = async () => {
        const box = (await page.locator('.pp-view canvas').boundingBox())!;
        const [x, y] = [box.x + box.width / 2, box.y + box.height / 2].map(Math.floor);
        const until = Date.now() + 5_000;
        for (;;) {
          const px = await sharp(
            await page.screenshot({
              clip: { x, y, width: 1, height: 1 },
              style: '.sg-pad > :not(.pp-view) { visibility: hidden !important }',
            }),
          )
            .removeAlpha()
            .raw()
            .toBuffer();
          if (own.every((v, i) => Math.abs(v - px[i]) < 12)) return;
          assert.ok(Date.now() < until, `the own snake is not in the middle: ${[...px]}`);
          await page.waitForTimeout(100);
        }
      };
      const head = async () => {
        host.msgs = [];
        return (await host.event((e: Msg) => e.e === 'tick', 3_000)).p[0];
      };
      await ownInTheMiddle();
      const from = await head();
      await page.waitForTimeout(Math.max(0, goAt - Date.now()) + 1_500);
      const to = await head();
      assert.ok(Math.hypot(to[0] - from[0], to[1] - from[1]) > 500, 'the snake went somewhere');
      await ownInTheMiddle();
      // the TV is gone: the phone shows the pit on its own
      host.close();
      await page.waitForTimeout(300);
      await page.reload();
      await page.waitForSelector('.pp-view canvas', { timeout: 15_000 });
      await ownInTheMiddle();
      if (process.env.PP_SHOT) await page.screenshot({ path: process.env.PP_SHOT });
      // … and the switch turns it off
      await page.locator('.pp-view-btn').tap();
      await page.waitForSelector('.pp-view', { state: 'detached', timeout: 5_000 });
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
      host.close();
    }
  },
);

test(
  'browser: Hordenalarm on the phone – the arena under the pad, the own player in the middle; without a TV from the start',
  { skip },
  async () => {
    const { host, code, cookie } = await lobbyWithPlayer('HandyHorde');
    const ctx = await b.browser.newContext({
      viewport: { width: 844, height: 390 },
      hasTouch: true,
      isMobile: true,
    });
    const [name, value] = cookie.split('=');
    await ctx.addCookies([{ name, value, url: b.srv.P }]);
    const { page, errors } = await b.openIn(ctx, `/${code}`);
    try {
      const room = await host.wait(
        (m) => m.t === 'room' && m.players?.length >= 1,
        10_000,
        'the player',
      );
      const own = [1, 3, 5].map((i) => parseInt(room.players[0].color.slice(i, i + 2), 16));
      host.send({
        t: 'start',
        gameId: 'horde',
        settings: { waves: 1, map: 'halle', difficulty: 'easy' },
      });
      await host.game('intro');
      host.send({ t: 'next' });
      const { phaseEndsAt } = await host.game('play');
      // a TV is there: only the pad, until the player wants the arena
      await page.waitForSelector('.hd-pad .pp-view-btn', { timeout: 10_000 });
      assert.equal(await page.locator('.pp-view').count(), 0, 'with a TV: off');
      await page.locator('.pp-view-btn').tap();
      await page.waitForSelector('.pp-view canvas', { timeout: 10_000 });
      // the ring at the own feet has the own colour: just below the middle, wherever the player is
      const ownInTheMiddle = async (when: string) => {
        const clip = { x: 422 - 16, y: 195 + 8, width: 32, height: 28 };
        for (let i = 0; ; i++) {
          const { data, info } = await sharp(await page.screenshot({ clip }))
            .removeAlpha()
            .raw()
            .toBuffer({ resolveWithObject: true });
          let n = 0;
          for (let p = 0; p < data.length; p += info.channels)
            if (own.every((v, k) => Math.abs(v - data[p + k]) < 40)) n++;
          if (n >= 8) return;
          assert.ok(i < 20, `${when}: the own ring is not in the middle (${n} pixels)`);
          await page.waitForTimeout(250);
        }
      };
      const at = async () => {
        host.msgs = [];
        return (await host.event((e: Msg) => e.e === 'tick', 3_000)).p[0];
      };
      await ownInTheMiddle('at the start');
      const from = await at();
      await page.waitForTimeout(Math.max(0, phaseEndsAt - Date.now()) + 200);
      await page.keyboard.down('a');
      await page.waitForTimeout(1_200);
      await page.keyboard.up('a');
      const to = await at();
      assert.ok(Math.hypot(to[0] - from[0], to[1] - from[1]) > 200, 'the player went somewhere');
      await ownInTheMiddle('after a walk');
      // the TV is gone: the phone shows the arena on its own
      host.close();
      await page.waitForTimeout(300);
      await page.reload();
      await page.waitForSelector('.pp-view canvas', { timeout: 15_000 });
      await ownInTheMiddle('without a TV');
      if (process.env.PP_SHOT) await page.screenshot({ path: process.env.PP_SHOT });
      // … and the switch turns it off
      await page.locator('.pp-view-btn').tap();
      await page.waitForSelector('.pp-view', { state: 'detached', timeout: 5_000 });
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
      host.close();
    }
  },
);

test(
  'browser: Bombenstimmung on a PC – the TV picture fills the screen, the pad is a HUD over it',
  { skip },
  async () => {
    const { host, code, cookie } = await lobbyWithPlayer('PcBomber');
    const { page, errors, close } = await open(`/${code}`, cookie);
    try {
      await page.waitForSelector('.emote-float:not(.hidden) .emote-btn', { timeout: 10_000 });
      host.send({ t: 'select', gameId: 'blast' });
      await host.wait(
        (m) => m.t === 'room' && m.selectedGame === 'blast' && m.players?.length >= 1,
        5_000,
        'blast selected with the player',
      );
      host.send({
        t: 'start',
        gameId: 'blast',
        settings: { rounds: 1, roundTime: 90, items: ['bomb'], startKit: 'basic' },
      });
      await host.game('intro');
      host.send({ t: 'next' });
      await page.waitForSelector('.bl-pad.pad-desk.pad-hud', { timeout: 10_000 });
      // no column next to the picture: it is as wide as the window, the pad lies over it
      await page.waitForFunction(
        `document.querySelector('.tv-pane').getBoundingClientRect().width === innerWidth`,
        null,
        { timeout: 5_000 },
      );
      const pad = await page.evaluate<{ w: number; bg: string }>(
        `(() => { const el = document.querySelector('.bl-pad');
          return { w: el.getBoundingClientRect().width, bg: getComputedStyle(el).backgroundImage }; })()`,
      );
      assert.equal(pad.w, await page.evaluate<number>('innerWidth'));
      assert.equal(pad.bg, 'none', 'see-through');
      // the HUD in the top left corner: ping and kit; the clock and ⚙ are left to the TV
      await page.waitForSelector('.bl-hud .bl-kit', { timeout: 5_000 });
      const hud = (await page.locator('.bl-hud').boundingBox())!;
      const vw = await page.evaluate<number>('innerWidth');
      assert.ok(hud.x < 20 && hud.y < 40 && hud.x + hud.width < vw / 2, JSON.stringify(hud));
      assert.equal(await page.locator('.bl-pclock').isVisible(), false);
      assert.equal(await page.locator('.pp-pad-gear').isVisible(), false);
      // a click on the picture stays on the page: the keys still play
      await page.mouse.click(vw * 0.4, 400);
      await page.waitForTimeout(3_500);
      await page.keyboard.down(' ');
      await host.event(
        (e: Msg) => e.e === 'tick' && e.t.some((a: Msg) => a.b.length),
        5_000,
        'Space drops a bomb',
      );
      await page.keyboard.up(' ');
      if (process.env.PP_SHOT) await page.screenshot({ path: process.env.PP_SHOT });
      assert.deepEqual(errors, []);
    } finally {
      await close();
      host.close();
    }
  },
);

test(
  'browser: Schlangengrube on a PC – the pit fills the screen, the keys steer, also after a crash',
  { skip },
  async () => {
    const { host, code, cookie } = await lobbyWithPlayer('PcSnake');
    const { page, errors, close } = await open(`/${code}`, cookie);
    try {
      await page.waitForSelector('.emote-float:not(.hidden) .emote-btn', { timeout: 10_000 });
      host.send({ t: 'select', gameId: 'snake' });
      await host.wait(
        (m) => m.t === 'room' && m.selectedGame === 'snake' && m.players?.length >= 1,
        5_000,
        'snake selected with the player',
      );
      host.send({
        t: 'start',
        gameId: 'snake',
        settings: { rounds: 1, roundTime: 120, walls: 'death' },
      });
      await host.game('intro');
      host.send({ t: 'next' });
      const { goAt } = await host.game('play');
      // the picture as wide as the window, the pad see-through over it, nothing to touch
      const pcLayout = async (when: string) => {
        const s = await page.evaluate<Record<string, unknown>>(
          `(() => { const el = document.querySelector('.sg-pad'), cs = getComputedStyle(el);
            return { hud: el.matches('.pad-desk.pad-hud'), bg: cs.backgroundImage,
              pad: el.getBoundingClientRect().width === innerWidth,
              tv: document.querySelector('.tv-pane').getBoundingClientRect().width === innerWidth }; })()`,
        );
        assert.deepEqual(s, { hud: true, bg: 'none', pad: true, tv: true }, when);
        assert.equal(await page.locator('pp-joystick').isVisible(), false, `${when}: no stick`);
        assert.equal(await page.locator('pp-button').isVisible(), false, `${when}: no button`);
      };
      await page.waitForSelector('.sg-pad.pad-hud', { timeout: 10_000 });
      await pcLayout('at the start');
      await page.waitForSelector('.sg-keys', { state: 'visible', timeout: 2_000 });
      if (process.env.PP_SHOT) await page.screenshot({ path: `${process.env.PP_SHOT}.count.png` });
      const hud = (await page.locator('.sg-hud').boundingBox())!;
      const vw = await page.evaluate<number>('innerWidth');
      assert.ok(hud.x < 20 && hud.y < 40 && hud.x + hud.width < vw / 2, JSON.stringify(hud));
      // a click on the picture stays on the page: the keys still play
      await page.mouse.click(vw * 0.4, 400);
      await page.waitForTimeout(Math.max(0, goAt - Date.now()) + 100);
      // straight up until the wall ends it
      await page.keyboard.down('ArrowUp');
      await host.event(
        (e: Msg) => e.e === 'tick' && Math.sin(e.p[0][2] / 100) < -0.98,
        5_000,
        'ArrowUp turns the snake up',
      );
      if (process.env.PP_SHOT) await page.screenshot({ path: `${process.env.PP_SHOT}.play.png` });
      await page.waitForSelector('.sg-pad.dead', { timeout: 15_000 });
      await page.keyboard.up('ArrowUp');
      await pcLayout('crashed');
      // an emote without a head to put it over: where the snake crashed
      await page.locator('.emote-float .emote-btn').first().click();
      const emote = page.frameLocator('.tv-frame').locator('.sg-stage .head-emote');
      await emote.waitFor({ timeout: 2_000 });
      const box = (await emote.boundingBox())!;
      assert.ok(box.y < 200 && box.x > 0, `at the top wall ${JSON.stringify(box)}`);
      await page.waitForTimeout(400);
      if (process.env.PP_SHOT) await page.screenshot({ path: `${process.env.PP_SHOT}.dead.png` });
      await page.waitForSelector('.sg-pad:not(.dead)', { timeout: 10_000 });
      await pcLayout('back in the pit');
      assert.deepEqual(errors, []);
    } finally {
      await close();
      host.close();
    }
  },
);

test(
  'browser: Epochenschlacht on a PC – the command bar under the battlefield, mouse and keys',
  { skip },
  async () => {
    const { host, code, cookie } = await lobbyWithPlayer('PcGeneral');
    const { page, errors, close } = await open(`/${code}`, cookie);
    const shot = async (name: string) => {
      if (process.env.PP_SHOT)
        await page.screenshot({ path: `${process.env.PP_SHOT}.${name}.png` });
    };
    try {
      await page.waitForSelector('.emote-float:not(.hidden) .emote-btn', { timeout: 10_000 });
      host.send({ t: 'addBot' });
      host.send({ t: 'select', gameId: 'epochen' });
      await host.wait(
        (m) => m.t === 'room' && m.selectedGame === 'epochen' && m.players?.length >= 2,
        5_000,
        'epochen selected with the player and a bot',
      );
      host.send({ t: 'start', gameId: 'epochen', settings: { length: 'normal', roles: true } });
      await host.game('intro');
      // the roles come after the rules, on a screen of their own
      host.send({ t: 'next' });
      await host.game('roles');
      await page.waitForSelector('.ep-desk.pad-dock .ep-btn.role', { timeout: 10_000 });
      // the roles load with the picture above them
      await page.waitForTimeout(500);
      await shot('intro');
      // every role can be read and clicked: nothing sticks out of its button or the window
      const roles = await page.evaluate<boolean>(
        `[...document.querySelectorAll('.ep-btn.role')].every((b) => {
          const o = b.getBoundingClientRect();
          return o.bottom <= innerHeight && o.right <= innerWidth && [...b.children].every((el) => {
            const r = el.getBoundingClientRect();
            return r.left >= o.left - 1 && r.right <= o.right + 1 && r.bottom <= o.bottom + 1;
          });
        })`,
      );
      assert.ok(roles, 'the roles fit');
      await page.locator('.ep-btn.role').nth(1).click();
      await page.waitForSelector('.ep-btn.role:nth-of-type(2).on');
      await page.keyboard.press('3');
      await page.waitForSelector('.ep-btn.role:nth-of-type(3).on');
      // everybody has a role: the battle starts by itself
      await page.waitForSelector('.ep-desk.pad-dock .ep-dock:not(.roles)', { timeout: 10_000 });

      const layout = async (w: number, h: number) => {
        await page.setViewportSize({ width: w, height: h });
        await page.waitForTimeout(300);
        await shot(`${w}x${h}`);
        const s = await page.evaluate<Record<string, unknown>>(`(() => {
          const r = (s) => document.querySelector(s).getBoundingClientRect();
          const dock = r('.ep-dock'), tv = r('.tv-pane'), emotes = r('.emote-float');
          const out = [...document.querySelectorAll('.ep-dock button')].filter((el) => {
            const b = el.getBoundingClientRect();
            return b.left < 0 || b.right > innerWidth + 1 || b.top < dock.top || b.bottom > innerHeight + 1 ||
              b.width < 40 || b.height < 18 ||
              // what is in it stays on its face (scrollHeight would count the side of a .btn)
              [...el.children].some((c) => {
                const k = c.getBoundingClientRect(), side = parseFloat(getComputedStyle(el).borderBottomWidth);
                return k.top < b.top - 2 || k.bottom > b.bottom - side + 2;
              });
          });
          return { wide: dock.width === innerWidth && tv.width === innerWidth,
            stacked: Math.abs(tv.bottom - dock.top) <= 1 && Math.abs(dock.bottom - innerHeight) <= 1,
            emotesAbove: emotes.bottom <= dock.top, slim: emotes.height < 60 && emotes.right < innerWidth * 0.3,
            out: out.map((el) => el.className), buttons: document.querySelectorAll('.ep-dock .ep-key').length };
        })()`);
        assert.deepEqual(
          s,
          { wide: true, stacked: true, emotesAbove: true, slim: true, out: [], buttons: 9 },
          `${w}x${h}`,
        );
      };
      for (const [w, h] of [
        [2560, 1271],
        [1600, 900],
        [900, 600],
        [1280, 720],
      ])
        await layout(w, h);

      // the mouse and the keys send troops (kind 0 melee, 1 ranged; my team's on the road)
      const marches = (kind: number) =>
        host.event(
          (e: Msg) => e.e === 'tick' && e.u.some((u: number[]) => u[2] === kind),
          8_000,
          `a troop of kind ${kind} marches`,
        );
      const last = (cls: string) =>
        page.waitForSelector(`.ep-dock .ep-btn.${cls}.last`, { timeout: 8_000 });
      await page.waitForSelector('.ep-dock .ranged:not(:disabled)', { timeout: 8_000 });
      await page.locator('.ep-dock .ranged').click();
      await Promise.all([marches(1), last('ranged')]);
      // a click on the battlefield stays on the page: the keys still play
      await page.mouse.click(640, 300);
      await page.waitForSelector('.ep-dock .melee:not(:disabled)', { timeout: 8_000 });
      await page.keyboard.press('1');
      await last('melee');
      // a ping by key reaches the TV
      await page.keyboard.press('8');
      await host.event((e: Msg) => e.e === 'ping' && e.p === 'hold', 5_000, 'key 8 pings');
      await shot('play');
      assert.deepEqual(errors, []);
    } finally {
      await close();
      host.close();
    }
  },
);

test(
  'browser: a PC player in the lobby sees the host screen under the top bar – no phone UI',
  { skip },
  async () => {
    const { host, code, cookie } = await lobbyWithPlayer('PcPlayer');
    const { page, errors, close } = await open(`/${code}`, cookie);
    try {
      await page.waitForSelector('.topbar .arcade-btn', { timeout: 10_000 });
      await page.waitForFunction(`document.body.classList.contains('pc-solo')`, null, {
        timeout: 10_000,
      });
      // the read-only TV picture fills the page; no phone lobby, emote bar or 📺 toggle
      assert.equal(
        await page.evaluate(`document.querySelector('.tv-frame').hasAttribute('data-control')`),
        false,
      );
      assert.equal(
        await page.locator('.p-main:visible, .emote-bar:visible, .tv-btn:visible').count(),
        0,
      );
      // no 📺 only hosting (not the owner), no 🚩 (not the VIP)
      assert.equal(await page.locator('.pc-host-only').count(), 0);
      // an emote from the floating bar reaches the TV
      await page.click('.emote-float .emote-btn');
      await host.wait((m) => m.t === 'emote', 5_000, 'emote');
      // … and so do the keys of the number pad: 1 sends the first of the bar, 2 the second
      const keyed = await page.evaluate<[string, string][]>(
        `[...document.querySelectorAll('.emote-float .emote-btn')].slice(0, 2)
          .map((b) => [b.dataset.emote, b.querySelector('.emote-key')?.textContent])`,
      );
      assert.deepEqual(
        keyed.map((k) => k[1]),
        ['1', '2'],
        'the buttons show their keys',
      );
      await page.keyboard.press('Numpad2');
      await host.wait((m) => m.t === 'emote' && m.id === keyed[1][0], 5_000, 'number pad 2');
      // the arcade opens from the top bar
      await page.click('.topbar .arcade-btn');
      await page.waitForSelector('.arcade', { timeout: 5_000 });
      assert.deepEqual(errors, []);
    } finally {
      await close();
      host.close();
    }
  },
);

test(
  'browser: "Bereit!" on a PC hovers over the intro – one click and the game goes on (bots aside)',
  { skip },
  async () => {
    const { host, code, cookie } = await lobbyWithPlayer('ReadyPc');
    const { page, errors, close } = await open(`/${code}`, cookie);
    const shot = async (name: string) => {
      if (process.env.PP_SHOT)
        await page.screenshot({ path: `${process.env.PP_SHOT}.${name}.png` });
    };
    try {
      await page.waitForSelector('.emote-float:not(.hidden) .emote-btn', { timeout: 10_000 });
      host.send({ t: 'addBot' });
      host.send({ t: 'select', gameId: 'memory' });
      await host.wait(
        (m) => m.t === 'room' && m.selectedGame === 'memory' && m.players?.length >= 2,
        5_000,
        'memory selected with the player and a bot',
      );
      host.send({ t: 'start', gameId: 'memory', settings: { pairs: 4, turnTime: 30 } });
      await host.game('intro');
      // only the TV picture: the button hovers over it, outside the hidden column
      await page.waitForFunction(`document.body.classList.contains('pc-watch')`, null, {
        timeout: 10_000,
      });
      const btn = page.locator('body > .intro-ready:not(.hidden) button');
      await btn.waitFor({ state: 'visible', timeout: 5_000 });
      // the TV picture shows who is ready
      await page
        .frameLocator('.tv-pane iframe')
        .locator('.intro-ready-faces:not(.hidden) .irf-face')
        .first()
        .waitFor({ timeout: 10_000 });
      await shot('ready');
      await btn.click();
      // the bot is not waited for: the board comes long before the intro's timer
      await host.wait(
        (m) => m.t === 'view' && m.view?.data?.screen && m.view.data.screen !== 'intro',
        3_000,
        'the game goes on',
      );
      await page
        .locator('.intro-ready:not(.hidden)')
        .waitFor({ state: 'detached', timeout: 5_000 });
      assert.deepEqual(errors, []);
    } finally {
      await close();
      host.close();
    }
  },
);

test(
  'browser: a PC stays on its page into the game – the PC layout hides the TV picture, an intro shows it',
  { skip },
  async () => {
    const { host, code, cookie } = await lobbyWithPlayer('WideMemory');
    const { page, errors, close } = await open(`/${code}`, cookie);
    try {
      await page.waitForSelector('.emote-float:not(.hidden) .emote-btn', { timeout: 10_000 });
      host.send({ t: 'select', gameId: 'memory' });
      await host.wait(
        (m) => m.t === 'room' && m.selectedGame === 'memory' && m.players?.length >= 1,
        5_000,
        'memory selected with the player',
      );
      host.send({ t: 'start', gameId: 'memory', settings: { pairs: 4, turnTime: 30 } });
      // the intro has nothing to do but watch: only the host screen, full size (no second copy of
      // the rules in my column); the top bar and the emotes stay
      await host.game('intro');
      await page.waitForFunction(
        `document.body.classList.contains('pc-watch') && !document.body.classList.contains('pc-solo')`,
        null,
        { timeout: 10_000 },
      );
      assert.equal(await page.locator('.p-main:visible').count(), 0);
      const pane = await page.evaluate<number>(
        `document.querySelector('.tv-pane').getBoundingClientRect().width`,
      );
      assert.equal(pane, await page.evaluate<number>('innerWidth'));
      assert.equal(new URL(page.url()).pathname, `/${code}`);
      assert.equal(await page.locator('.wf').count(), 0);
      assert.equal(await page.locator('.emote-float:not(.hidden)').count(), 1);
      // the board in its PC layout is the whole game: no TV picture
      host.send({ t: 'next' });
      await page.waitForSelector('.wf.mmp .wf-stage .mm-board', { timeout: 10_000 });
      await page.waitForFunction(`!document.body.classList.contains('tv-split')`, null, {
        timeout: 5_000,
      });
      // the bar hovers over the game: the stage goes up to the top, the panels start below it
      const top = await page.evaluate<number>(
        `document.querySelector('.wf-mine').getBoundingClientRect().top`,
      );
      const bar = await page.evaluate<number>(
        `document.querySelector('.topbar').getBoundingClientRect().bottom`,
      );
      assert.ok(top >= bar, `panel at ${top}, bar to ${bar}`);
      // ▶ to fold the bar first, then my icons in front of the host screen's buttons, 🔊 last
      const order = await page.evaluate<string[]>(
        `[...document.querySelectorAll('.topbar button:not(.hidden)')].filter((b) => b.offsetWidth).map((b) => b.className)`,
      );
      assert.match(order[0], /topbar-fold/);
      assert.match(order[1], /arcade-btn/);
      assert.match(order.at(-1)!, /sound|nav-btn/);
      // a click on the big board flips a card (it's my turn – I'm the only player)
      await page.click('.wf-stage .mm-card.down');
      await host.wait(
        (m) => m.t === 'view' && m.view?.data?.cards?.some((c: Msg) => c.state === 'up'),
        5_000,
        'flipped',
      );
      // paused: only the host screen's pause, full size – no second one in a phone column
      host.send({ t: 'pause' });
      await page.waitForFunction(`document.body.classList.contains('pc-watch')`, null, {
        timeout: 5_000,
      });
      assert.equal(await page.locator('.p-main:visible').count(), 0);
      assert.equal(
        await page.evaluate<number>(
          `document.querySelector('.tv-pane').getBoundingClientRect().width`,
        ),
        await page.evaluate<number>('innerWidth'),
      );
      // … and the board is back when it goes on
      host.send({ t: 'resume' });
      await page.waitForSelector('.wf.mmp .wf-stage .mm-board', { timeout: 10_000 });
      assert.ok(await page.locator('.p-main').isVisible());
      assert.deepEqual(errors, []);
    } finally {
      await close();
      host.close();
    }
  },
);

test(
  'browser: the victory ceremony on a PC is only the host screen – no result column next to it',
  { skip },
  async () => {
    const { host, code, cookie } = await lobbyWithPlayer('PcWinner');
    const { page, errors, close } = await open(`/${code}`, cookie);
    try {
      await page.waitForSelector('.emote-float:not(.hidden) .emote-btn', { timeout: 10_000 });
      const sets = (await schemaOf(host, 'quiz'))
        .find((f) => f.key === 'sets')!
        .options!.filter((o) => !o.custom)
        .map((o) => o.value);
      host.send({ t: 'start', gameId: 'quiz', settings: { rounds: 1, answerTime: 10, sets } });
      await host.game('intro');
      const podium = () => host.msgs.some((m) => m.view?.screen === 'podium');
      for (let i = 0; i < 20 && !podium(); i++) {
        host.send({ t: 'next' });
        await sleep(400);
      }
      assert.ok(podium(), 'the game is over');
      const onlyHostScreen = async () => {
        await page.waitForFunction(
          `!!document.querySelector('.result-view') && document.body.classList.contains('pc-watch')`,
          null,
          { timeout: 5_000 },
        );
        assert.equal(await page.locator('.p-main:visible').count(), 0);
        assert.equal(
          await page.evaluate<number>(
            `document.querySelector('.tv-pane').getBoundingClientRect().width`,
          ),
          await page.evaluate<number>('innerWidth'),
        );
      };
      const tv = page.frameLocator('.tv-frame');
      await tv.locator('.podium-screen').waitFor({ timeout: 10_000 });
      await onlyHostScreen();
      if (process.env.PP_SHOT) {
        await sleep(4_000);
        await page.screenshot({ path: process.env.PP_SHOT });
      }
      host.send({ t: 'next' });
      // the stats (gold, achievements) follow on the same full-size host screen
      await tv.locator('.stats-screen .stat-card').waitFor({ timeout: 10_000 });
      await onlyHostScreen();
      assert.deepEqual(errors, []);
    } finally {
      await close();
      host.close();
    }
  },
);

test(
  'browser: a PC brings its phone for a motion game – 📱 shows the QR, then the TV picture',
  { skip },
  async () => {
    const { host, code, cookie } = await lobbyWithPlayer('PcGolfer');
    const { page, errors, close } = await open(`/${code}`, cookie);
    try {
      await page.waitForSelector('.topbar .arcade-btn', { timeout: 10_000 });
      host.send({ t: 'select', gameId: 'golf' });
      // 📱 lights up in the top bar: its popup brings the phone
      await page.click('.pc-pair.yellow', { timeout: 10_000 });
      await page.click('.pc-pop .motion-hint.pair .btn', { timeout: 10_000 });
      await page.waitForSelector('.pair-qr', { timeout: 5_000 });
      const url = (await page.textContent('.pair-url'))!;
      assert.match(url, new RegExp(`/${code}\\?pair=`));
      // the phone opens the link (a phone with the same profile)
      const phoneDev = await newDevice(b.srv, code);
      const token = new URL(url).searchParams.get('pair');
      const claim = await req('POST', `${b.srv.P}/api/profile/pair/claim`, {
        cookie: phoneDev,
        body: { token },
      });
      assert.equal(claim.status, 200);
      const phone = new Client(`ws://127.0.0.1:${b.srv.PP}/ws?dev=phone`, phoneDev);
      await page.waitForSelector('.pc-pop .motion-hint:not(.pair)', { timeout: 5_000 });
      await page.waitForSelector('.pc-pair.ghost', { timeout: 5_000 });
      host.send({ t: 'start', gameId: 'golf' });
      // the game runs on the phone: the PC shows the TV picture and says so
      await page.waitForFunction(
        `document.body.classList.contains('tv-split') && !!document.querySelector('.p-main h2')?.textContent.includes(${JSON.stringify('Handy')})`,
        null,
        { timeout: 10_000 },
      );
      phone.close();
      assert.deepEqual(errors, []);
    } finally {
      await close();
      host.close();
    }
  },
);

test(
  'browser: a PC’s emotes – at the foot of the right column, dragged out along the edges and back, unfolded and resized, remembered; a phone pages of 5',
  { skip },
  async () => {
    const { host, code, cookie } = await lobbyWithPlayer('EmoteFloat');
    const shown = (page: Page) =>
      page.evaluate<number[]>(
        `[...document.querySelectorAll('.emote-row .emote-btn')].filter((b) => b.offsetWidth > 0).map((b) => Math.round(b.getBoundingClientRect().width))`,
      );
    const box = (page: Page) =>
      page.evaluate<{ edge: string; x: number; y: number; w: number; h: number }>(
        `(() => { const e = document.querySelector('.emote-float'); const r = e.getBoundingClientRect(); return { edge: e.dataset.edge, x: r.x, y: r.y, w: r.width, h: r.height }; })()`,
      );
    const { emotes } = (await req('GET', `${b.srv.P}/api/me`, { cookie })).json;
    const { page, errors, close } = await open(`/${code}`, cookie);
    try {
      // the PC: every emote in one row (no empty places of a page), in the lobby's players panel
      await page.waitForSelector('.emote-float:not(.hidden) .emote-btn', { timeout: 10_000 });
      assert.equal(await page.locator('.emote-float .emote-btn').count(), emotes.length);
      assert.equal(await page.locator('.emote-float .emote-pad').count(), 0);
      let r = await box(page);
      assert.equal(r.edge, 'bottom');
      const H = await page.evaluate<number>('innerHeight');
      const inFrame = (sel: string) =>
        page.evaluate<{ x: number; y: number; w: number; h: number }>(
          `(() => { const f = document.querySelector('iframe.tv-frame'), k = f.getBoundingClientRect().width / 1280;
            const r = f.contentDocument.querySelector('${sel}').getBoundingClientRect();
            return { x: r.x * k, y: r.y * k, w: r.width * k, h: r.height * k }; })()`,
        );
      await page
        .frameLocator('iframe.tv-frame')
        .locator('.players-panel .player-row')
        .first()
        .waitFor({ timeout: 10_000 });
      const panel = await inFrame('.players-panel');
      assert.ok(
        r.x >= panel.x && r.x + r.w <= panel.x + panel.w && r.y + r.h <= panel.y + panel.h,
        `in the players panel: ${JSON.stringify({ r, panel })}`,
      );
      await page.waitForFunction(
        `document.querySelector('iframe.tv-frame').contentDocument.documentElement.style.getPropertyValue('--emotes-h') > '0px'`,
      );
      const list = await inFrame('.players-grid');
      assert.ok(list.y + list.h <= r.y + 1, 'the list of players ends above them');
      // ▲ unfolds the panel
      await page.click('.ef-fold');
      const folded = r.h;
      r = await box(page);
      assert.ok(r.h > folded + 100, `unfolded: ${JSON.stringify(r)}`);
      // ⠿ dragged up and to the left (over the TV picture): the top edge
      const g = (await page.locator('.ef-grip').boundingBox())!;
      await page.mouse.move(g.x + 5, g.y + 5);
      await page.mouse.down();
      await page.mouse.move(600, 150, { steps: 8 });
      await page.mouse.up();
      r = await box(page);
      assert.equal(r.edge, 'top');
      assert.ok(r.x > 250 && r.x < 700, `moved left: ${JSON.stringify(r)}`);
      const bar = await page.evaluate<number>(
        `document.querySelector('.topbar').getBoundingClientRect().bottom`,
      );
      assert.ok(r.y >= bar, 'below the top bar');
      // the corner makes it wider and taller
      const before = r;
      const c = (await page.locator('.ef-rs-xy').boundingBox())!;
      await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2);
      await page.mouse.down();
      await page.mouse.move(c.x + 100, c.y + 80, { steps: 6 });
      await page.mouse.up();
      r = await box(page);
      assert.ok(r.w > before.w + 60 && r.h > before.h + 40, `resized: ${JSON.stringify(r)}`);
      assert.equal(r.x, before.x, 'the left side stays');
      // remembered on this device
      await page.reload();
      await page.waitForSelector('.emote-float:not(.hidden) .emote-btn', { timeout: 10_000 });
      const again = await box(page);
      assert.deepEqual(
        [again.edge, again.x, again.y, again.w, again.h].map(String),
        [r.edge, r.x, r.y, r.w, r.h].map(String),
      );
      // into the bottom right corner: back in its place
      const back = (await page.locator('.ef-grip').boundingBox())!;
      const W = await page.evaluate<number>('innerWidth');
      await page.mouse.move(back.x + 5, back.y + 5);
      await page.mouse.down();
      await page.mouse.move(W - 40, H - 40, { steps: 8 });
      await page.mouse.up();
      await page.click('.ef-fold');
      r = await box(page);
      assert.ok(r.x >= panel.x && r.y + r.h <= panel.y + panel.h, `back: ${JSON.stringify(r)}`);
      // in a game: at the foot of my column beside the picture, which ends above them
      host.send({ t: 'addBot' });
      host.send({ t: 'select', gameId: 'quiz' });
      await host.wait((m) => m.t === 'room' && m.selectedGame === 'quiz', 5_000, 'quiz');
      host.send({ t: 'start', gameId: 'quiz', settings: { rounds: 3 } });
      await host.game('intro');
      host.send({ t: 'next' });
      await page.waitForFunction(
        `document.body.matches('.pc.tv-split:not(.pc-watch, .pc-solo)') && !!document.querySelector('.p-main .btn')`,
        null,
        { timeout: 10_000 },
      );
      r = await box(page);
      const app = (await page.locator('#app').boundingBox())!;
      assert.deepEqual([r.x, r.w, r.y + r.h], [app.x, app.width, H]);
      assert.ok(Math.abs(app.y + app.height - r.y) <= 1, 'my column ends where they begin');
      assert.deepEqual(errors, []);
    } finally {
      await close();
    }
    const ctx = await b.browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const [name, value] = cookie.split('=');
    await ctx.addCookies([{ name, value, url: b.srv.P }]);
    try {
      const phone = await b.openIn(ctx, `/${code}`);
      await phone.page.waitForSelector('.emote-bar:not(.hidden) .emote-btn', { timeout: 10_000 });
      // the phone: a page of 5 (empty places fill it), no floating bar
      assert.equal((await shown(phone.page)).length % 5, 0);
      assert.equal(await phone.page.locator('.emote-float:not(.hidden)').count(), 0);
    } finally {
      await ctx.close();
      host.close();
    }
  },
);

test(
  'browser: 📺 in the remote opens the TV picture full screen, lit for shared-screen games',
  { skip },
  async () => {
    const { cookie } = await newHost(b.srv, 'PhoneView');
    const ctx = await b.browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const [name, value] = cookie.split('=');
    await ctx.addCookies([{ name, value, url: b.srv.P }]);
    try {
      const { page, errors } = await b.openIn(ctx, '/?host');
      await page.waitForURL(/\/[A-Z]{5}$/, { timeout: 10_000 });
      await page.click('.remote-fab');
      assert.equal(await page.evaluate(`document.body.classList.contains('tv-split')`), false);
      await page.locator('.remote-game', { hasText: 'Song Quiz' }).click();
      await page.waitForSelector('.remote-invite .tv-btn.yellow', { timeout: 10_000 });
      await page.locator('.remote-game', { hasText: 'Schätzomat' }).click();
      await page.waitForSelector('.remote-invite .tv-btn.ghost', { timeout: 10_000 });
      await page.click('.remote-invite .tv-btn');
      await page.waitForSelector('.tv-pane.tv-full:not(.hidden)');
      await page
        .frameLocator('.tv-frame')
        .locator('body.viewer.embed')
        .waitFor({ state: 'attached', timeout: 10_000 });
      await page.click('.tv-close');
      await page.waitForSelector('.tv-pane.hidden', { state: 'attached' });
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  },
);

test(
  'browser: a player on a tablet always has the TV picture, there is no button to hide it',
  { skip },
  async () => {
    const { host, code, cookie } = await lobbyWithPlayer('TabletView');
    const ctx = await b.browser.newContext({
      viewport: { width: 800, height: 1100 },
      screen: { width: 800, height: 1100 },
      hasTouch: true,
      isMobile: true,
    });
    const [name, value] = cookie.split('=');
    await ctx.addCookies([{ name, value, url: b.srv.P }]);
    // hidden back when every player had the button
    await ctx.addInitScript(`localStorage.setItem('pp_tv_split', '0')`);
    try {
      const { page, errors } = await b.openIn(ctx, `/${code}`);
      await page.waitForSelector('body.tv-split .tv-pane:not(.hidden)', { timeout: 10_000 });
      assert.equal(await page.locator('.tv-btn, .remote-fab:visible').count(), 0);
      // the header's buttons are all of one size, 🔊 too
      const sizes = await page.evaluate<string[]>(
        `[...document.querySelectorAll('.p-header .row button')].filter((b) => b.offsetWidth)
          .map((b) => b.offsetWidth + 'x' + b.offsetHeight)`,
      );
      assert.ok(sizes.length >= 3, `the buttons: ${sizes}`);
      assert.equal(new Set(sizes).size, 1, `one size: ${sizes}`);
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
      host.close();
    }
  },
);

test(
  'browser: a running countdown never lays the TV page out again (slow TV PCs, the music)',
  { skip },
  async () => {
    const { page, errors, close } = await open('/preview.html?game=quiz&fixture=intro&nosettle');
    await page.waitForSelector('html[data-preview="ready"]', { timeout: 20_000 });
    // the rules have slid in
    await sleep(3000);
    const fill = `getComputedStyle(document.querySelector('.intro-bar-fill')).transform`;
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Performance.enable');
    const layouts = async () =>
      (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'LayoutCount')!
        .value;
    const [before, at] = [await layouts(), await page.evaluate(fill)];
    await sleep(1500);
    const n = (await layouts()) - before;
    assert.notEqual(await page.evaluate(fill), at, 'the bar moves');
    assert.ok(n <= 5, `${n} layouts in 1.5 s`);
    assert.deepEqual(errors, []);
    await close();
  },
);

// ------------------------------------------------------------------ emotes on a PC
// Whatever the game shows, every player's emote pops up on a PC's page – in the TV picture, or on
// the page itself while a game shows its own PC layout (WideFrame) and the picture is hidden
// (client/js/common/emote-pop.ts).

/** A lobby (a TV) with one player, whose page is opened on a PC (1280×720). */
async function pcInLobby(name: string) {
  const host = await openHost(b.srv);
  const room = await host.wait((m) => m.t === 'room');
  const code = room.code as string;
  const cookie = await newDevice(b.srv, code);
  const r = await req('POST', `${b.srv.P}/api/profiles`, { cookie, body: { name } });
  assert.equal(r.status, 200, r.text);
  const pc = await b.open(`/${code}`, cookie);
  await pc.page.waitForSelector('.emote-float:not(.hidden) .emote-btn', { timeout: 10_000 });
  return { host, code, ...pc };
}

/** A second player on a phone. */
async function phoneIn(code: string, name: string) {
  const cookie = await newDevice(b.srv, code);
  await req('POST', `${b.srv.P}/api/profiles`, { cookie, body: { name } });
  const ws = new Client(`ws://127.0.0.1:${b.srv.PP}/ws?dev=phone`, cookie);
  await ws.opened;
  return ws;
}
/** 🔥, one of the default emotes */
const FIRE = 'emoji-1f525';

async function startGame(host: Client, gameId: string, players: number, settings = {}) {
  host.send({ t: 'select', gameId });
  await host.wait(
    (m) => m.t === 'room' && m.selectedGame === gameId && m.players?.length >= players,
    5_000,
    `${gameId} selected with ${players} players`,
  );
  host.send({ t: 'start', gameId, settings });
  await host.game('intro');
  host.send({ t: 'next' });
}

const PAGE_POPS = '#emote-layer .emote-pop';
const pops = (page: Page) => page.locator(PAGE_POPS).count();

test(
  "browser: a game's own PC layout shows every player's emotes (Mühle: TV picture hidden)",
  { skip },
  async () => {
    const { host, code, page, errors, close } = await pcInLobby('PcMuehle');
    const phone = await phoneIn(code, 'PhoneMuehle');
    try {
      await startGame(host, 'muehle', 2);
      await page.waitForSelector('.wf .wf-stage', { timeout: 15_000 });
      await page.waitForFunction(`!document.body.classList.contains('tv-split')`, null, {
        timeout: 5_000,
      });
      assert.equal(await pops(page), 0);
      // the other player's emote
      phone.send({ t: 'emote', id: FIRE });
      await page.waitForSelector(PAGE_POPS, { state: 'attached', timeout: 5_000 });
      // … and my own
      const before = await pops(page);
      await page.locator('.emote-float .emote-btn').first().click();
      await page.waitForFunction(
        `document.querySelectorAll(${JSON.stringify(PAGE_POPS)}).length > ${before}`,
        null,
        { timeout: 5_000 },
      );
      // they never take a click away from the game
      assert.equal(
        await page.evaluate<string>(
          `getComputedStyle(document.getElementById('emote-layer')).pointerEvents`,
        ),
        'none',
      );
      assert.deepEqual(errors, []);
    } finally {
      phone.close();
      await close();
      host.close();
    }
  },
);

test(
  'browser: a game that shows emotes itself on the TV (Panzerschlacht) – on a PC its own layout shows them',
  { skip },
  async () => {
    const { host, page, errors, close } = await pcInLobby('PcTankEmote');
    try {
      host.send({ t: 'addBot' });
      await startGame(host, 'tanks', 2);
      await page.waitForSelector('.tk-pad.wf .tk-mapbox canvas', { timeout: 15_000 });
      await page.locator('.emote-float .emote-btn').first().click();
      await page.waitForSelector(PAGE_POPS, { state: 'attached', timeout: 5_000 });
      assert.deepEqual(errors, []);
    } finally {
      await close();
      host.close();
    }
  },
);

test(
  'browser: Schlangengrube – emotes pop up over the snake in the TV picture',
  { skip },
  async () => {
    const { host, page, errors, close } = await pcInLobby('PcSnakeEmote');
    try {
      await startGame(host, 'snake', 1, { rounds: 1, roundTime: 120, walls: 'death' });
      await page.waitForSelector('.pad-hud', { timeout: 15_000 });
      await page.frameLocator('.tv-frame').locator('.sg-stage').waitFor({ timeout: 10_000 });
      await page.locator('.emote-float .emote-btn').first().click();
      await page
        .frameLocator('.tv-frame')
        .locator('.sg-stage .head-emote')
        .first()
        .waitFor({ state: 'attached', timeout: 5_000 });
      assert.deepEqual(errors, []);
    } finally {
      await close();
      host.close();
    }
  },
);

test(
  'browser: Karaoke – a turn that ends stops the notes on the TV and the phone',
  { skip },
  async () => {
    // the loops that move the notes must be over before the screen's elements are gone
    const { host, page, errors, close } = await pcInLobby('PcKaraoke');
    host.send({ t: 'addBot' });
    const tv = page.frameLocator('.tv-frame');
    try {
      await startGame(host, 'karaoke', 2, { mode: 'battle' });
      await tv.locator('.k-ready').waitFor({ timeout: 15_000 });
      host.send({ t: 'next' });
      for (const p of [tv, page]) {
        await p
          .locator('.kh-strip .kh-note')
          .first()
          .waitFor({ state: 'attached', timeout: 15_000 });
        assert.match((await p.locator('.kh-strip').getAttribute('style')) ?? '', /translateX/);
      }
      host.send({ t: 'next' });
      await tv.locator('.k-result').waitFor({ timeout: 15_000 });
      await page.locator('.kh-strip').waitFor({ state: 'detached', timeout: 5_000 });
      await page.evaluate(`new Promise((r) => setTimeout(r, 200))`);
      assert.deepEqual(errors, []);
    } finally {
      await close();
      host.close();
    }
  },
);

test('browser: Kartenraten – zoomed in, the map is drawn from its shapes', { skip }, async () => {
  const { page, errors, close } = await open('/preview.html?game=geo&phone=guess');
  await page.setViewportSize({ width: 390, height: 844 });
  const map = page.locator('.geo-map');
  await map.waitFor();
  const drawn = page.locator('.geo-map .pm-sharp:not([hidden])');
  await sleep(300);
  assert.equal(await drawn.count(), 0, 'the whole map is the picture');
  const box = (await map.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  for (let i = 0; i < 5; i++) await page.mouse.wheel(0, -100);
  await drawn.waitFor({ timeout: 5000 });
  // it covers the view, and has the land, its borders, the lake and the river
  const at = (await drawn.boundingBox())!;
  for (const k of ['x', 'y', 'width', 'height'] as const)
    assert.ok(Math.abs(at[k] - box[k]) < 1, `${k}: ${at[k]} / ${box[k]}`);
  const colors = `(() => {
    const c = document.querySelector('.pm-sharp');
    const px = new Uint32Array(c.getContext('2d').getImageData(0, 0, c.width, c.height).data.buffer);
    return [...new Set(px)].map((v) => '#' + [v, v >> 8, v >> 16].map((x) => (x & 255).toString(16).padStart(2, '0')).join(''));
  })()`;
  await page.waitForFunction(`${colors}.includes('#4f8fe0')`, null, { timeout: 5000 });
  const seen = await page.evaluate<string[]>(colors);
  for (const c of ['#1d3b6e', '#4a9a58', '#25602a']) assert.ok(seen.includes(c), c);
  // zoomed out again: the picture
  for (let i = 0; i < 6; i++) await page.mouse.wheel(0, 100);
  await page.waitForFunction(`document.querySelector('.pm-sharp').hidden`, null, { timeout: 5000 });
  assert.deepEqual(errors, []);
  await close();
});
