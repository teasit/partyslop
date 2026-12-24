// 🕹️ Every game whose phone has a thumb stick has the kit's ⚙ menu (usePadMenu, /js/ui/pad.tsx):
// size, the hand for the stick, inverted axes. A new game with a stick is found by itself.
// test-impact: every-game browser (TEST_GAMES=snake limits the check to those games)
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Page } from 'playwright-core';
import { skip, useBrowser } from './browser-kit.ts';

const GAMES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../client/games');
const only = process.env.TEST_GAMES?.split(',');

/** The client code of every game with a stick. */
const sticks = new Map(
  fs
    .readdirSync(GAMES, { withFileTypes: true })
    .filter((d) => d.isDirectory() && (!only || only.includes(d.name)))
    .map((d): [string, string] => [
      d.name,
      fs
        .readdirSync(path.join(GAMES, d.name))
        .filter((f) => /\.tsx?$/.test(f))
        .map((f) => fs.readFileSync(path.join(GAMES, d.name, f), 'utf8'))
        .join('\n'),
    ])
    .filter(([, code]) => /\bjoystick\(/.test(code)),
);

test('pads: every game with a stick has the ⚙ menu', () => {
  if (!only) assert.ok(sticks.size >= 6, 'the games are found');
  for (const [game, code] of sticks)
    assert.match(
      code,
      /\busePadMenu\(|<PadSettings\b/,
      `${game}: a pad with a stick needs the ⚙ menu – usePadMenu (client/js/ui/pad.tsx)`,
    );
});

// one page after the other: with several at once a 3D page sometimes got no WebGL
describe('pads: the ⚙ menu in the browser', { skip }, () => {
  const b = useBrowser();
  const PHONE = { width: 844, height: 390 };

  /** The first phone screen of the game's samples that has a stick. */
  async function openPad(page: Page, game: string) {
    await page.goto(`${b.srv.P}/preview.html`);
    await page.waitForSelector('html[data-preview]', { timeout: 30_000 });
    const list = await page.evaluate(
      () =>
        (
          globalThis as unknown as {
            __previewGames: Record<string, { id: string; side: string }[]>;
          }
        ).__previewGames,
    );
    for (const { id } of list[game].filter((f) => f.side === 'phone')) {
      const url = `${b.srv.P}/preview.html?game=${game}&phone=${id}&nosettle`;
      await page.goto(url);
      await page.waitForSelector('html[data-preview]', { timeout: 30_000 });
      // (not the start screen before a round: it lies over everything)
      const pad = await page.locator('pp-joystick').count();
      if (pad && !(await page.locator('.pp-pad-start').count())) return;
    }
    assert.fail(`${game}: no phone sample with the stick`);
  }

  for (const game of sticks.keys())
    test(game, async () => {
      const ctx = await b.browser.newContext({ viewport: PHONE, hasTouch: true, isMobile: true });
      const page = await ctx.newPage();
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      try {
        await openPad(page, game);
        const stick = page.locator('pp-joystick').first();
        const middle = async () => {
          const r = (await stick.boundingBox())!;
          return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
        };
        const radius = async () => Number(await stick.getAttribute('radius'));
        const row = (n: number) => page.locator('.pp-pad-settings .pp-set-row').nth(n);
        const option = (n: number, i: number) => row(n).locator('.pp-opt').nth(i).tap();

        assert.ok((await middle()).x < PHONE.width / 2, 'the stick starts on the left');
        const m = await radius();
        const panel = page.locator('.pp-pad-settings');
        assert.equal(await panel.isVisible(), false);
        await page.locator('.pp-pad-gear').last().tap();
        await panel.waitFor({ timeout: 5000 });
        // it fits on the phone
        const box = (await panel.boundingBox())!;
        assert.ok(box.y >= 0 && box.y + box.height <= PHONE.height, 'the panel fits');
        await option(0, 2);
        await option(1, 1);
        await option(2, 1);
        await option(3, 1);
        await page.locator('.pp-set-close').tap();
        await panel.waitFor({ state: 'hidden' });
        assert.ok((await radius()) > m, 'L: a bigger stick');
        const at = await middle();
        assert.ok(at.x > PHONE.width / 2, 'left-handed: the stick is on the right');

        // right and down on the glass is left and up in the game
        await page.mouse.move(at.x, at.y);
        await page.mouse.down();
        await page.mouse.move(at.x + 40, at.y + 40);
        await page.waitForTimeout(150);
        const sent = await page.evaluate(
          () =>
            (globalThis as unknown as { __previewSent: Record<string, number>[] }).__previewSent,
        );
        await page.mouse.up();
        const last = sent.filter((s) => 'x' in s || 'mx' in s).at(-1);
        // (Vollgas sends its kart, not the stick: see browser-kart.test.ts)
        if (game !== 'kart') {
          assert.ok(last, 'the stick was sent');
          assert.ok((last.x ?? last.mx) < -0.2, 'left / right inverted');
          assert.ok((last.y ?? last.my) < -0.2, 'up / down inverted');
        }

        // the phone keeps it
        await page.reload();
        await page.waitForSelector('html[data-preview]', { timeout: 30_000 });
        await stick.waitFor({ state: 'attached' });
        assert.ok((await middle()).x > PHONE.width / 2, 'still left-handed');
        assert.ok((await radius()) > m, 'still L');
        assert.deepEqual(errors, []);
      } finally {
        await ctx.close();
      }
    });
});
