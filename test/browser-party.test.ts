// 🌐 The Slop-Party on the screens: set up on the TV and on the owner's phone, the table and the
// drawn game between two rounds (client/js/ui/party.tsx, js/host/party.tsx).
// test-impact: browser
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { joinPhone, newDevice, newHost, openHost, req } from './helpers.ts';
import { skip, useBrowser } from './browser-kit.ts';

const b = useBrowser();
const shot = async (page: Page, name: string) => {
  if (!process.env.SHOTS) return;
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
};
const game = (page: Page, name: string) =>
  page.locator('.game-card, .remote-game', { hasText: name });

test('browser: a Slop-Party from the lobby to its table', { skip }, async () => {
  const context = async (cookie: string, o: Parameters<typeof b.browser.newContext>[0]) => {
    const ctx = await b.browser.newContext(o);
    const [name, value] = cookie.split('=');
    await ctx.addCookies([{ name, value, url: b.srv.P }]);
    return ctx;
  };
  const mobile = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
  const { cookie } = await newHost(b.srv, 'PartyHost');
  const phones = await context(cookie, mobile);
  const tvs = await context(cookie, { viewport: { width: 1280, height: 720 } });
  const { page: remote, errors } = await b.openIn(phones, '/?host');
  await remote.waitForURL(/\/[A-Z]{5}$/, { timeout: 10_000 });
  const code = remote.url().slice(-5);
  const { page: tv, errors: tvErrors } = await b.openIn(tvs, `/tv/${code}`);
  const guestCookie = await newDevice(b.srv, code);
  await req('POST', `${b.srv.P}/api/profiles`, { cookie: guestCookie, body: { name: 'Gast' } });
  const guests = await context(guestCookie, mobile);
  const { page: guest, errors: guestErrors } = await b.openIn(guests, `/${code}`);
  const others = [await joinPhone(b.srv, code, 'Mia'), await joinPhone(b.srv, code, 'Max')];
  try {
    // switched on by the phone: the TV shows the pool instead of the games to pick
    await remote.click('.remote-fab');
    await remote.locator('.remote-switches .btn', { hasText: 'Slop-Party' }).click();
    await tv.locator('.party-setup .party-options').waitFor();
    // the cards stay as they are: grey is what isn't drawn
    assert.equal(await tv.locator('.game-card.selected').count(), 0);
    assert.ok(await tv.locator('.game-card:not(.out)').count());
    assert.ok(
      await tv.locator('.game-card.out .badge-beta').count(),
      'beta games are out at first',
    );
    assert.equal(
      await tv.locator('.game-card.out .badge-unfit').count(),
      0,
      'by choice: no reason',
    );
    await guest.getByText('Gleich: Slop-Party mit 5 Runden').waitFor();
    await shot(tv, 'tv-setup');
    await shot(remote, 'phone-setup');
    await remote.locator('.party-options').evaluate((el) => el.scrollIntoView());
    await shot(remote, 'phone-pool');

    // a group of games at once, then one by one – on either screen
    const all = tv.locator('.pool-chips .btn', { hasText: 'Alle Spiele' });
    await all.click();
    await tv.locator('.pool-chips .btn[aria-pressed="true"]', { hasText: 'Alle' }).waitFor();
    await all.click();
    await tv.waitForFunction(`!document.querySelector('.game-card:not(.out)')`);
    const start = tv.locator('.pick-panel .btn.yellow:visible');
    assert.equal(await start.isDisabled(), true, 'an empty pool');
    await game(remote, 'Schätzomat').click();
    await tv.locator('.game-card:not(.out)', { hasText: 'Schätzomat' }).waitFor();
    assert.equal(await tv.locator('.game-card:not(.out)').count(), 1);
    await tv.locator('.party-options .btn', { hasText: '−' }).click();
    await remote.locator('.party-options .val', { hasText: '4 Runden' }).waitFor();

    // teams for the whole party: the phones pick theirs right away
    await tv.locator('.party-options .btn', { hasText: '2' }).click();
    await tv.locator('.team-col').first().waitFor();
    await guest.locator('.team-btn').nth(1).click();
    await tv.locator('.team-col').nth(1).locator('.player-row', { hasText: 'Gast' }).waitFor();
    await shot(tv, 'tv-teams');
    // three teams: a game for exactly two is grey, too, and says why
    await game(remote, 'Epochenschlacht').click();
    await tv.locator('.game-card:not(.out)', { hasText: 'Epochenschlacht' }).waitFor();
    assert.equal(await tv.locator('.badge-unfit').count(), 0);
    await tv.locator('.party-options .btn', { hasText: '4' }).click();
    await tv.locator('.game-card.out .badge-unfit').waitFor();
    await remote.locator('.remote-game.out .badge-unfit').waitFor();
    await remote.locator('.party-why').waitFor();
    // for the pictures (in one step: a room message draws the remote's cards anew)
    for (const p of [tv, remote])
      await p
        .locator('.card .badge-unfit')
        .evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await shot(tv, 'tv-unfit');
    await shot(remote, 'phone-unfit');
    await game(remote, 'Epochenschlacht').click();
    await tv.waitForFunction(`!document.querySelector('.badge-unfit')`);
    await tv.locator('.party-options .btn', { hasText: 'Keine' }).click();
    await tv.waitForFunction(`!document.querySelector('.team-col')`);

    await start.click();
    const next = tv.locator('.party-next');
    await next.getByText('Runde 1 von 4').waitFor();
    await next.getByText('Schätzomat').first().waitFor();
    await guest.getByText('Gleich: Schätzomat').waitFor();
    // … and between the rounds, in place of the table
    await next.locator('.btn', { hasText: 'Einstellungen' }).click();
    await tv.locator('.party-panel .settings .btn').first().waitFor();
    // (shorter than the usual ten rounds, GameDef.party)
    await tv.locator('.party-panel .settings .val', { hasText: /^5$/ }).waitFor();
    await shot(tv, 'tv-settings');
    await remote.locator('.party-next .btn', { hasText: 'Spielepool' }).click();
    await remote.locator('.party-panel .remote-game').first().waitFor();
    // sorted like in the lobby
    const firstGame = remote.locator('.party-panel .remote-game > span').first();
    await remote.locator('.party-panel .game-sort-btn').click();
    await remote.locator('.game-sort-pop .btn', { hasText: 'Name' }).click();
    await firstGame.getByText('Autoscooter').waitFor();
    await shot(remote, 'phone-pool-sorted');
    await next.locator('.btn', { hasText: 'Einstellungen' }).click();
    await tv.locator('.party-table').waitFor();

    // a round: the places on the podium are points in the table
    await remote.locator('.party-next .party-go').click();
    const skipIt = tv.locator('.topbar-next');
    await skipIt.waitFor();
    await tv.locator('.topbar-abort').waitFor();
    // (the remote closes when a game starts)
    await remote.locator('.remote').waitFor({ state: 'detached' });
    await remote.click('.remote-fab');
    await skipIt.click();
    for (const [i, p] of others.entries()) {
      await p.ws.game('question');
      p.ws.send({ t: 'game', a: 'answer', value: 10 ** (i * 6) });
    }
    for (let i = 0; i < 80 && !(await tv.locator('.party-table').count()); i++) {
      if (await skipIt.isVisible()) await skipIt.click();
      if (await remote.locator('.result-title').count()) {
        assert.equal(await remote.locator('.remote .btn', { hasText: 'Noch' }).count(), 0);
      }
      await tv.waitForTimeout(250);
    }
    await next.getByText('Runde 2 von 4').waitFor();
    assert.equal(
      await tv.locator('.party-table .g-stand-row').first().locator('.sc').textContent(),
      '3',
    );
    await guest.getByText('Platz').first().waitFor();
    await shot(tv, 'tv-table');
    await shot(remote, 'phone-round');
    await shot(guest, 'phone-guest');

    // the end, after a second click
    const end = remote.locator('.party-next .btn.red');
    await end.click();
    await end.click();
    await tv.locator('.pick-panel .party-setup').waitFor();
    assert.deepEqual([...errors, ...tvErrors, ...guestErrors], []);
  } finally {
    for (const p of others) p.ws.close();
    await Promise.all([phones.close(), tvs.close(), guests.close()]);
  }
});

test('browser: the end of a Slop-Party is a ceremony of its own', { skip }, async () => {
  const { cookie } = await newHost(b.srv, 'EndHost');
  const context = async (o: Parameters<typeof b.browser.newContext>[0]) => {
    const ctx = await b.browser.newContext(o);
    const [name, value] = cookie.split('=');
    await ctx.addCookies([{ name, value, url: b.srv.P }]);
    return ctx;
  };
  const phones = await context({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const tvs = await context({ viewport: { width: 1280, height: 720 } });
  const { page: phone, errors } = await b.openIn(phones, '/?host');
  await phone.waitForURL(/\/[A-Z]{5}$/, { timeout: 10_000 });
  const code = phone.url().slice(-5);
  // (the winners' phones vibrate, which needs a tap first)
  await phone.touchscreen.tap(5, 400);
  const { page: tv, errors: tvErrors } = await b.openIn(tvs, `/tv/${code}`);
  const others = [await joinPhone(b.srv, code, 'Ida'), await joinPhone(b.srv, code, 'Tom')];
  const host = await openHost(b.srv, code, cookie);
  try {
    host.send({ t: 'party', a: 'setup', on: true, rounds: 3, teams: 0, pool: ['quiz'] });
    host.send({ t: 'party', a: 'start' });
    for (let round = 1; round <= 3; round++) {
      await tv.locator('.party-next').getByText(`Runde ${round} von 3`).waitFor();
      host.send({ t: 'start', gameId: 'quiz', settings: { rounds: 1, answerTime: 10 } });
      await tv.locator('.topbar-abort').waitFor();
      host.send({ t: 'next' });
      for (const [i, p] of others.entries()) {
        await p.ws.game('question');
        p.ws.send({ t: 'game', a: 'answer', value: 10 ** (i * 6) });
      }
      while (!(await tv.locator('.podium-screen').count())) {
        host.send({ t: 'game', a: 'next' });
        await tv.waitForTimeout(250);
      }
      assert.equal(await tv.locator('.podium-gold').count(), 0, 'a game pays in its own stats');
      host.send({ t: 'next' });
    }
    await tv.getByText('Große Siegerehrung').waitFor();
    // three people with points: 100, 50 and 25 (or a shared place)
    await tv.locator('.podium-slot.show .podium-gold', { hasText: '+100' }).first().waitFor();
    await tv.locator('.winner-text', { hasText: /die Slop-Party!/ }).waitFor();
    await phone.locator('.result-view').getByText('Große Siegerehrung').waitFor();
    await shot(tv, 'tv-ceremony');
    await shot(phone, 'phone-ceremony');
    // … then the final table
    host.send({ t: 'next' });
    await tv.locator('.party-next').getByText('Alle 3 Runden gespielt').waitFor();
    assert.deepEqual([...errors, ...tvErrors], []);
  } finally {
    for (const p of others) p.ws.close();
    host.close();
    await Promise.all([phones.close(), tvs.close()]);
  }
});
