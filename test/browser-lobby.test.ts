// 🌐 The lobby's controls (client/js/ui/lobby.tsx) on the TV and on the owner's phone: the same
// switches, moderator settings and team tools, and a change on one shows on the other.
// test-impact: browser
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Client, newDevice, newHost, openHost, req } from './helpers.ts';
import { skip, useBrowser } from './browser-kit.ts';

const b = useBrowser({ MODERATOR_PROVIDER: 'mock' });

/** A guest's phone in the lobby (its cookie). */
async function guestOf(code: string, name = 'Gast') {
  const cookie = await newDevice(b.srv, code);
  await req('POST', `${b.srv.P}/api/profiles`, { cookie, body: { name } });
  return cookie;
}

test('browser: the TV lobby and the remote share their controls', { skip }, async () => {
  const { cookie } = await newHost(b.srv, 'LobbyHost');
  const [name, value] = cookie.split('=');
  const context = async (o: Parameters<typeof b.browser.newContext>[0]) => {
    const ctx = await b.browser.newContext(o);
    await ctx.addCookies([{ name, value, url: b.srv.P }]);
    return ctx;
  };
  const phones = await context({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const tvs = await context({ viewport: { width: 1280, height: 720 } });
  try {
    const { page: phone, errors } = await b.openIn(phones, '/?host');
    await phone.waitForURL(/\/[A-Z]{5}$/, { timeout: 10_000 });
    const { page: tv, errors: tvErrors } = await b.openIn(tvs, `/tv/${phone.url().slice(-5)}`);
    await phone.click('.remote-fab');
    const onPhone = phone.locator('.remote-switches .btn');
    const onTv = tv.locator('.lobby-actions .btn');
    await onPhone.first().waitFor();
    await onTv.first().waitFor();
    const labels = (l: typeof onTv) => l.locator('.lobby-action-label').allTextContents();
    const tvOnly = 'Einladung kopieren';
    assert.deepEqual(
      await labels(onPhone),
      (await labels(onTv)).filter((x) => x !== tvOnly),
      'the same switches in the same order',
    );

    // a switch: pressed on the phone, lit on the TV
    const profiles = onTv.filter({ hasText: 'Neue Profile' });
    const was = await profiles.getAttribute('aria-pressed');
    await onPhone.filter({ hasText: 'Neue Profile' }).click();
    await tv
      .locator(`.lobby-actions .btn[aria-pressed="${was !== 'true'}"]`, { hasText: 'Neue Profile' })
      .waitFor({ timeout: 5_000 });

    // the moderator's settings, open on both
    await onPhone.filter({ hasText: 'Moderator' }).click();
    await onTv.filter({ hasText: 'Moderator' }).click();
    const rows = (l: typeof onTv) => l.locator('.mod-label').allTextContents();
    const tvPanel = tv.locator('.modal .mod-settings');
    const phonePanel = phone.locator('.remote .mod-settings');
    await tvPanel.locator('.mod-style').waitFor();
    await phonePanel.locator('.mod-style').waitFor();
    assert.deepEqual(await rows(phonePanel), await rows(tvPanel));
    // another mood on the TV lights up on the phone, where a wish is being typed
    await phonePanel.locator('.mod-style').fill('wie ein Pirat');
    const mood = tvPanel.locator('.mod-row').nth(1).locator('.btn.ghost').first();
    const moodName = (await mood.textContent())!;
    await mood.click();
    await phonePanel
      .locator('.mod-row')
      .nth(1)
      .locator('.btn.cyan', { hasText: moodName })
      .waitFor({ timeout: 5_000 });
    assert.equal(await phonePanel.locator('.mod-style').inputValue(), 'wie ein Pirat');
    // closed without confirming it: the wish is kept and the TV shows it
    await phone.locator('.remote > .btn.ghost').click();
    await onPhone.first().waitFor();
    await tv.waitForFunction(
      `document.querySelector('.modal .mod-style').value === 'wie ein Pirat'`,
      null,
      { timeout: 5_000 },
    );
    await tv.locator('.modal-head .btn').click();

    // a game with teams: how many is decided on either screen
    await phone.locator('.remote-game', { hasText: 'Bomben' }).click();
    await phone.locator('.remote-game.selected', { hasText: 'Bomben' }).waitFor();
    // the settings come after "Weiter", docked at the bottom of the screen – the TV goes along
    const dock = phone.locator('.remote-dock .btn');
    const inView = async () => {
      const box = (await phone.locator('.remote-dock').boundingBox())!;
      assert.ok(box.y > 600 && Math.round(box.y + box.height) <= 844, JSON.stringify(box));
    };
    assert.equal(await phone.locator('.remote .settings').count(), 0);
    assert.deepEqual(await dock.count(), 1);
    await inView();
    if (process.env.SHOTS) {
      await phone.screenshot({ path: `${process.env.SHOTS}/phone-pick.png` });
      await tv.screenshot({ path: `${process.env.SHOTS}/tv-pick.png` });
    }
    await dock.filter({ hasText: 'Weiter' }).click();
    await dock.filter({ hasText: 'Spiel starten' }).waitFor({ timeout: 5_000 });
    await tv.locator('.setup-panel:not(.hidden)').waitFor({ timeout: 5_000 });
    assert.equal(await phone.locator('.remote-games').count(), 0);
    await inView();
    // back to the list, on both
    await dock.filter({ hasText: 'Zurück' }).click();
    await phone.locator('.remote-games').waitFor({ timeout: 5_000 });
    await tv.locator('.pick-panel:not(.hidden)').waitFor({ timeout: 5_000 });
    // "Weiter" on the TV: the phone shows the settings too
    await tv.locator('.start-row .btn.yellow:visible').click();
    await phone.locator('.remote .stepper .btn', { hasText: 'Teams' }).click();
    await phone
      .locator('.remote .stepper .val', { hasText: '2 Teams' })
      .waitFor({ timeout: 5_000 });
    await tv.locator('.team-tools .stepper .btn', { hasText: '+' }).click();
    await phone
      .locator('.remote .stepper .val', { hasText: '3 Teams' })
      .waitFor({ timeout: 5_000 });
    assert.deepEqual([...errors, ...tvErrors], []);
    if (process.env.SHOTS) {
      await phone.screenshot({ path: `${process.env.SHOTS}/phone.png` });
      await tv.screenshot({ path: `${process.env.SHOTS}/tv.png` });
    }
  } finally {
    await phones.close();
    await tvs.close();
  }
});

test('browser: the game list is sorted on the TV and on the remote', { skip }, async () => {
  const { cookie } = await newHost(b.srv, 'SortHost');
  const [name, value] = cookie.split('=');
  const cookies = [{ name, value, url: b.srv.P }];
  const phones = await b.browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const tvs = await b.browser.newContext({ viewport: { width: 1920, height: 1080 } });
  try {
    await phones.addCookies(cookies);
    await tvs.addCookies(cookies);
    const { page: phone, errors } = await b.openIn(phones, '/?host');
    await phone.waitForURL(/\/[A-Z]{5}$/, { timeout: 10_000 });
    const { page: tv, errors: tvErrors } = await b.openIn(tvs, `/tv/${phone.url().slice(-5)}`);
    await phone.click('.remote-fab');
    // the TV's tiles are read row by row, over its columns
    const onTv = () =>
      tv.evaluate(() => {
        const cols = [...document.querySelectorAll('.game-col')].map((c) => [...c.children]);
        const rows = cols[0].flatMap((_, i) => cols.map((c) => c[i]).filter(Boolean));
        return rows.map((c) => c.querySelector('.sort-value')?.textContent ?? '');
      });
    const onPhone = () =>
      phone.evaluate(() =>
        [...document.querySelectorAll('.remote-game')].map(
          (c) => c.querySelector('.sort-value')?.textContent ?? '',
        ),
      );
    for (const [page, values] of [
      [tv, onTv],
      [phone, onPhone],
    ] as const) {
      const pop = page.locator('.game-sort-pop');
      const names = () => page.locator('.game-card .gname, .remote-game > span').allTextContents();
      await page.locator('.game-sort-btn').waitFor();
      const usual = await names();
      assert.ok((await values()).every((v) => !v));
      await page.click('.game-sort-btn');
      await pop.locator('.btn', { hasText: 'Dauer' }).click();
      const up = (await values()).map(parseFloat);
      assert.ok(up.length > 20 && up.every((n) => n > 0));
      assert.deepEqual(
        up,
        [...up].sort((x, y) => x - y),
      );
      if (process.env.SHOTS)
        await page.screenshot({
          path: `${process.env.SHOTS}/sort-${page === tv ? 'tv' : 'phone'}.png`,
        });
      await pop.locator('.btn', { hasText: 'Lang zuerst' }).click();
      const down = (await values()).map(parseFloat);
      assert.deepEqual(
        down,
        [...up].sort((x, y) => y - x),
      );
      // the menu fits on the screen, and a press outside closes it
      const box = (await pop.boundingBox())!;
      const { width } = page.viewportSize()!;
      assert.ok(box.x >= 0 && box.x + box.width <= width, JSON.stringify(box));
      await page.locator('.game-sort h3').click();
      await pop.waitFor({ state: 'detached' });
      // back to the usual order
      await page.click('.game-sort-btn');
      await pop.locator('.btn', { hasText: 'Standard' }).click();
      assert.deepEqual(await names(), usual);
      await page.keyboard.press('Escape');
      await pop.waitFor({ state: 'detached' });
    }
    assert.deepEqual([...errors, ...tvErrors], []);
  } finally {
    await phones.close();
    await tvs.close();
  }
});

test(
  "browser: the remote has the TV's sound sliders, disabled without a TV",
  { skip },
  async () => {
    const { cookie } = await newHost(b.srv, 'SoundHost');
    const [name, value] = cookie.split('=');
    const cookies = [{ name, value, url: b.srv.P }];
    const tvs = await b.browser.newContext({ viewport: { width: 1280, height: 720 } });
    const phones = await b.browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    await tvs.addCookies(cookies);
    await phones.addCookies(cookies);
    try {
      const { page: phone, errors } = await b.openIn(phones, '/?host');
      await phone.waitForURL(/\/[A-Z]{5}$/, { timeout: 10_000 });
      const { page: tv, errors: tvErrors } = await b.openIn(tvs, `/tv/${phone.url().slice(-5)}`);
      await phone.click('.remote-fab');
      const row = (i: number) => phone.locator('.remote-sound .sound-row').nth(i);
      const slider = (i: number) => row(i).locator('.music-slider');
      const onTv = (i: number, pct: string) =>
        tv.waitForFunction(
          `document.querySelectorAll('.sound-pop .sound-pct')[${i}].textContent === '${pct}'`,
          null,
          { timeout: 5_000 },
        );
      const onPhone = (i: number, pct: string) =>
        row(i).locator('.sound-pct', { hasText: pct }).waitFor({ timeout: 5_000 });
      // music and effects: each set and switched on its own, the TV follows and answers
      for (const [i, vol] of [
        [0, 30],
        [1, 60],
      ]) {
        await onPhone(i, '100%');
        await slider(i).fill(String(vol));
        await onTv(i, `${vol}%`);
        await row(i).locator('.btn').click();
        await onTv(i, '0%');
        await onPhone(i, '0%');
        await row(i).locator('.btn').click();
        await onTv(i, `${vol}%`);
        await onPhone(i, `${vol}%`);
      }
      // changed on the TV: the remote shows it
      await tv.click('.topbar .sound-btn');
      await tv.locator('.sound-pop .music-slider').nth(1).fill('80');
      await onPhone(1, '80%');
      if (process.env.SHOTS)
        await phone.screenshot({ path: `${process.env.SHOTS}/remote-sound.png` });
      // the genres of the menu music: ticked on the remote or on the TV, both show it
      const genre = (page: typeof tv, g: string) =>
        page.locator(`.sound-genres:not(.hidden) [data-genre="${g}"]`);
      const shows = (page: typeof tv, g: string, on: boolean) =>
        page
          .locator(`.sound-genres:not(.hidden) [data-genre="${g}"][aria-checked="${on}"]`)
          .waitFor({ timeout: 5_000 });
      await shows(phone, 'techno', true);
      await shows(phone, 'ambient', false);
      await genre(phone, 'techno').click();
      await shows(tv, 'techno', false);
      await genre(tv, 'ambient').click();
      await shows(phone, 'ambient', true);
      if (process.env.SHOTS) {
        await tv.screenshot({ path: `${process.env.SHOTS}/genres-tv.png` });
        await phone.locator('.remote-sound').scrollIntoViewIfNeeded();
        await phone.screenshot({ path: `${process.env.SHOTS}/genres-remote.png` });
      }
      // in a game: the moderator's button is as big as the game's own
      await phone.locator('.remote-game', { hasText: 'Mühle' }).click();
      await phone.locator('.remote-players-box h3 .btn').click();
      await phone.locator('.remote-dock .btn.yellow', { hasText: 'Weiter' }).click();
      await phone.locator('.remote-dock .btn.yellow', { hasText: 'Spiel starten' }).click();
      // the game starts: the remote closes by itself, its button opens it again
      await phone.locator('.remote').waitFor({ state: 'detached', timeout: 10_000 });
      await phone.click('.remote-fab');
      await phone
        .locator('.remote > .btn.red', { hasText: 'Beenden' })
        .waitFor({ timeout: 10_000 });
      const boxes = await phone.evaluate<{ x: number; y: number; w: number; h: number }[]>(
        `[...document.querySelectorAll('.remote > .btn.block, .remote-switches .btn')].map((e) => {
          const r = e.getBoundingClientRect();
          return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
        })`,
      );
      if (process.env.SHOTS)
        await phone.screenshot({ path: `${process.env.SHOTS}/remote-game.png` });
      // ⏸ and ▶ from the remote
      const pause = phone.locator('.remote > .btn.block', { hasText: 'Pause' });
      await pause.click();
      await tv.locator('.paused-screen').waitFor({ timeout: 5_000 });
      await phone.locator('.remote > .btn.yellow', { hasText: 'Weiterspielen' }).click();
      await tv.locator('.paused-screen').waitFor({ state: 'detached', timeout: 5_000 });
      await pause.waitFor({ timeout: 5_000 });
      assert.ok(boxes.length >= 3, JSON.stringify(boxes));
      const size = ({ x, w, h }: (typeof boxes)[0]) => ({ x, w, h });
      for (const box of boxes) assert.deepEqual(size(box), size(boxes[0]), JSON.stringify(boxes));
      const gaps = boxes.slice(1).map((box, i) => box.y - boxes[i].y);
      assert.equal(new Set(gaps).size, 1, `evenly spaced: ${gaps}`);
      // the TV goes: nothing to control
      await tv.close();
      await phone.locator('.remote-sound .sound-note:not(.hidden)').waitFor({ timeout: 10_000 });
      assert.equal(await slider(0).isDisabled(), true);
      assert.equal(await slider(1).isDisabled(), true);
      assert.equal(await phone.locator('.remote-sound .sound-genres.hidden').count(), 1);
      if (process.env.SHOTS)
        await phone.screenshot({ path: `${process.env.SHOTS}/remote-no-tv.png` });
      assert.deepEqual([...errors, ...tvErrors], []);
    } finally {
      await phones.close();
      await tvs.close();
    }
  },
);

test(
  'browser: a lobby closed with the remote leads every phone to the start page',
  { skip },
  async () => {
    const { cookie } = await newHost(b.srv, 'CloseHost');
    const phoneOf = async (cookie: string) => {
      const ctx = await b.browser.newContext({
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
      });
      const [name, value] = cookie.split('=');
      await ctx.addCookies([{ name, value, url: b.srv.P }]);
      return ctx;
    };
    const owners = await phoneOf(cookie);
    let guests: typeof owners | null = null;
    let late: Client | null = null;
    try {
      const { page: owner, errors } = await b.openIn(owners, '/?host');
      await owner.waitForURL(/\/[A-Z]{5}$/, { timeout: 10_000 });
      const code = owner.url().slice(-5);
      guests = await phoneOf(await guestOf(code, 'CloseGast'));
      const { page: guest, errors: guestErrors } = await b.openIn(guests, `/${code}`);
      // the guest looks at their profile meanwhile
      await guest.click('.profile-btn');
      await guest.locator('.sheet-who').waitFor({ timeout: 10_000 });
      const lateCookie = await guestOf(code, 'CloseSpaet');
      await owner.click('.remote-fab');
      const close = owner.locator('.remote .btn.red', { hasText: 'Lobby schließen' });
      await close.click();
      // somebody joins between the two taps: the button still waits for the second one
      late = new Client(`ws://127.0.0.1:${b.srv.PP}/ws?room=${code}`, lateCookie);
      await owner.locator('.remote-players-box', { hasText: 'CloseSpaet' }).waitFor();
      // (the second tap confirms it)
      await owner.locator('.remote > .btn.red').click();
      for (const page of [owner, guest]) {
        await page.locator('.landing-page').waitFor({ timeout: 10_000 });
        assert.equal(new URL(page.url()).pathname + new URL(page.url()).search, '/');
        // nothing of the lobby is left over the start page
        assert.equal(await page.locator('.sheet-bg').count(), 0);
        assert.equal(await page.locator('.remote-fab:visible').count(), 0);
        assert.equal(await page.locator('.landing-hint').count(), 0, 'no way back into it');
        await page.locator('.toast', { hasText: 'Lobby wurde geschlossen' }).waitFor();
      }
      if (process.env.SHOTS)
        await owner.screenshot({ path: `${process.env.SHOTS}/lobby-closed.png` });
      assert.deepEqual([...errors, ...guestErrors], []);
    } finally {
      late?.ws.close();
      await guests?.close();
      await owners.close();
    }
  },
);

test('browser: a TV comes and goes, the picture on a PC runs on', { skip }, async () => {
  const { cookie } = await newHost(b.srv, 'DeskHost');
  const [name, value] = cookie.split('=');
  const ctx = await b.browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addCookies([{ name, value, url: b.srv.P }]);
  try {
    const { page, errors } = await b.openIn(ctx, '/?host');
    await page.waitForURL(/\/tv\/[A-Z]{5}$/, { timeout: 10_000 });
    const code = page.url().slice(-5);
    await page.click('.play-here', { timeout: 10_000 });
    const frame = (attr: string) => page.waitForSelector(`.tv-frame${attr}`, { timeout: 10_000 });
    await frame('[data-speaker][data-control]');
    await page.frameLocator('.tv-frame').locator('.game-card').first().waitFor();
    await page.evaluate(`document.querySelector('.tv-frame').contentWindow.__same = true`);
    const same = () =>
      page.evaluate(`document.querySelector('.tv-frame').contentWindow.__same === true`);
    const guest = new Client(`ws://127.0.0.1:${b.srv.PP}/ws?room=${code}`, await guestOf(code));
    await guest.wait((m) => m.t === 'room');
    guest.send({ t: 'sound', on: true });
    await guest.wait((m) => m.t === 'music' && !!m.track, 10_000, 'the lobby music of the PC');
    // a TV: it makes the sound now
    const tv = await openHost(b.srv, code, cookie);
    await frame(':not([data-speaker])[data-control]');
    const music = { vol: 50, muted: false, track: 'mars', play: 'mars' };
    tv.send({ t: 'audio', music });
    await guest.wait((m) => m.t === 'music' && m.track === 'mars', 5_000, "the TV's music");
    // … and off again: the PC's music is back by itself
    guest.msgs.length = 0;
    tv.close();
    await frame('[data-speaker]');
    await guest.wait(
      (m) => m.t === 'music' && !!m.track && m.track !== 'mars',
      5_000,
      'the music of the PC again',
    );
    assert.equal(await same(), true, 'the host screen was not loaded again');
    guest.close();
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test(
  'browser: on PCs the teams are picked in the host screen after "Weiter"',
  { skip },
  async () => {
    const { cookie } = await newHost(b.srv, 'PcHost');
    const [name, value] = cookie.split('=');
    // a low window: the lobby's three columns still end at the same height
    const ctx = await b.browser.newContext({ viewport: { width: 1280, height: 640 } });
    await ctx.addCookies([{ name, value, url: b.srv.P }]);
    const guests = await b.browser.newContext({ viewport: { width: 1280, height: 640 } });
    try {
      const { page, errors } = await b.openIn(ctx, '/?host');
      await page.waitForURL(/\/tv\/[A-Z]{5}$/, { timeout: 10_000 });
      const code = page.url().slice(-5);
      await page.click('.play-here', { timeout: 10_000 });
      const host = page.frameLocator('.tv-frame');
      await host.locator('.game-card').first().waitFor();
      // a second player on a PC
      const [gn, gv] = (await guestOf(code, 'PcGast')).split('=');
      await guests.addCookies([{ name: gn, value: gv, url: b.srv.P }]);
      const { page: pc, errors: pcErrors } = await b.openIn(guests, `/${code}`);
      const view = pc.frameLocator('.tv-frame');
      await view.locator('.game-card').first().waitFor({ timeout: 10_000 });

      const bottoms = await host
        .locator('.join-panel, .pick-panel, .players-panel')
        .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().bottom)));
      assert.equal(new Set(bottoms).size, 1, `the columns end together: ${bottoms}`);

      // a team game selected: nobody picks yet, there is no picker beside the host screen
      await host.locator('.game-card', { hasText: 'Epochen' }).click();
      await view.locator('.game-card.selected', { hasText: 'Epochen' }).waitFor();
      assert.equal(await pc.locator('.team-picker').count(), 0);
      assert.equal(await view.locator('.team-col').count(), 0);
      // "Weiter": the teams take the place of the player list, on the other PC too
      await host.locator('.pick-panel .start-row .btn.yellow').click();
      await view.locator('.setup-panel:not(.hidden)').waitFor({ timeout: 5_000 });
      const blue = view.locator('.team-col.pickable').nth(1);
      await blue.waitFor({ timeout: 5_000 });
      assert.equal(await pc.locator('.team-picker').count(), 0);
      // the read-only screen shows the game's settings too
      await view
        .locator('.setup-panel .settings .btn.selected')
        .first()
        .waitFor({ timeout: 5_000 });
      if (process.env.SHOTS) await pc.screenshot({ path: `${process.env.SHOTS}/pc-setup.png` });
      await blue.click();
      await host
        .locator('.team-col')
        .nth(1)
        .locator('.player-row', { hasText: 'PcGast' })
        .waitFor({ timeout: 5_000 });
      // all players in the teams column are as wide as it
      const widths = await host
        .locator('.team-col .player-row')
        .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().width)));
      assert.equal(new Set(widths).size, 1, `rows of one width: ${widths}`);
      // "Zurück": the game list again, everywhere
      // (dispatched: the floating emotes may lie over the button in this low window)
      await host.locator('.setup-panel .start-row .btn.ghost').dispatchEvent('click');
      await view.locator('.pick-panel:not(.hidden)').waitFor({ timeout: 5_000 });
      if (process.env.SHOTS) await pc.screenshot({ path: `${process.env.SHOTS}/pc-teams.png` });
      assert.deepEqual([...errors, ...pcErrors], []);
    } finally {
      await guests.close();
      await ctx.close();
    }
  },
);

test(
  'browser: a host screen the browser keeps for "back" leaves the lobby at once',
  { skip },
  async () => {
    // 🎮 Mitspielen leaves the host screen for the lobby page. A browser that keeps the page frozen
    // in its back-forward cache kept its socket open too: the lobby still had a TV for HOST_TIMEOUT,
    // the PC page followed its music and had no sound effects of its own.
    const { cookie, id } = await newHost(b.srv, 'CacheHost');
    const [name, value] = cookie.split('=');
    const ctx = await b.browser.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.addCookies([{ name, value, url: b.srv.P }]);
    try {
      const { page, errors } = await b.openIn(ctx, '/?host');
      await page.waitForURL(/\/tv\/[A-Z]{5}$/, { timeout: 10_000 });
      const code = page.url().slice(-5);
      // the owner joins as a player: without a TV their page is the lobby's speaker
      const auth = await req('POST', `${b.srv.P}/api/auth`, { cookie, body: { code } });
      const dev = (auth.headers.get('set-cookie') || '').split(';')[0];
      const login = await req('POST', `${b.srv.P}/api/profile/vip`, {
        cookie: `${cookie}; ${dev}`,
        body: { id },
      });
      assert.equal(login.status, 200, login.text);
      const owner = new Client(`ws://127.0.0.1:${b.srv.PP}/ws?room=${code}`, dev);
      const speaker = (on: boolean, label: string) =>
        owner.wait((m) => m.t === 'room' && !!m.vip && !!m.vip.speaker === on, 5_000, label);
      await speaker(false, 'the TV plays the sound');
      // into the cache: the page is hidden, not unloaded
      await page.evaluate(
        `dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }))`,
      );
      await speaker(true, 'no TV any more: the owner plays the sound');
      // back from the cache: the host screen is there again
      await page.evaluate(
        `dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))`,
      );
      await speaker(false, 'the TV again');
      owner.close();
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  },
);

test('browser: on a PC a click on the host screen closes 🔊 and 🕹️', { skip }, async () => {
  const { cookie } = await newHost(b.srv, 'PcPanels');
  const [name, value] = cookie.split('=');
  const ctx = await b.browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addCookies([{ name, value, url: b.srv.P }]);
  try {
    const { page, errors } = await b.openIn(ctx, '/?host');
    await page.waitForURL(/\/tv\/[A-Z]{5}$/, { timeout: 10_000 });
    await page.click('.play-here', { timeout: 10_000 });
    await page.frameLocator('.tv-frame').locator('.game-card').first().waitFor();
    // a point of the host screen, left of the arcade's side panel
    const inFrame = async () => {
      const r = (await page.locator('.tv-frame').boundingBox())!;
      return { x: r.x + 40, y: r.y + r.height / 2 };
    };

    // 🔊: the click on the iframe reaches the page and closes the popover
    await page.click('.topbar .sound-btn');
    await page.waitForSelector('.sound-pop:not(.hidden)');
    const p = await inFrame();
    await page.mouse.click(p.x, p.y);
    await page.waitForSelector('.sound-pop.hidden', { state: 'attached', timeout: 2_000 });
    // … and the host screen takes clicks again
    assert.equal(
      await page.evaluate(`getComputedStyle(document.querySelector('.tv-frame')).pointerEvents`),
      'auto',
    );

    // 🕹️: the dimmed page around the side panel puts it away
    await page.click('.arcade-btn');
    await page.waitForSelector('.arcade');
    await page.mouse.click(p.x, p.y);
    await page.waitForSelector('.arcade', { state: 'detached', timeout: 2_000 });
    assert.equal(await page.locator('.arcade-bg').count(), 0);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test(
  'browser: the screen of a lobby that is not open leads to the start page',
  { skip },
  async () => {
    const { page, close } = await b.open('/tv/QQQQQ');
    try {
      await page.waitForURL(`${b.srv.P}/`, { timeout: 10_000 });
      await page.locator('#app .btn').first().waitFor({ timeout: 10_000 });
    } finally {
      await close();
    }
    // embedded in the player page it stays where it is and says so
    const embedded = await b.open('/tv/QQQQQ?embed');
    try {
      await embedded.page.locator('.closed-screen').waitFor({ timeout: 10_000 });
      assert.equal(new URL(embedded.page.url()).pathname, '/tv/QQQQQ');
    } finally {
      await embedded.close();
    }
  },
);

test(
  'browser: players pay the moderator to say something, on the phone and on a PC',
  { skip },
  async () => {
    const host = await openHost(b.srv);
    const { code } = await host.wait((m) => m.t === 'room');
    const shot = async (page: { screenshot(o: { path: string }): Promise<unknown> }, n: string) =>
      process.env.SHOTS && (await page.screenshot({ path: `${process.env.SHOTS}/${n}.png` }));
    const devices = [
      {
        who: 'Handy',
        o: { viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true },
      },
      { who: 'Rechner', o: { viewport: { width: 1280, height: 720 } } },
    ];
    try {
      for (const { who, o } of devices) {
        const [name, value] = (await guestOf(code, who)).split('=');
        const ctx = await b.browser.newContext(o);
        await ctx.addCookies([{ name, value, url: b.srv.P }]);
        const { page, errors } = await b.openIn(ctx, `/${code}`);
        await page.locator('.say-btn').waitFor({ timeout: 10_000 });
        assert.ok(
          await page.evaluate<boolean>(
            `document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.p-header button, .topbar button')].every((e) => !e.offsetWidth || (e.getBoundingClientRect().left >= 0 && e.getBoundingClientRect().right <= innerWidth))`,
          ),
          `${who}: the buttons fit`,
        );
        await shot(page, `say-${who}-lobby`);
        await page.click('.say-btn');
        const sheet = page.locator('.say-sheet');
        await sheet.locator('.shop-gold', { hasText: '100' }).waitFor();
        await sheet.locator('textarea').fill(`Grüße vom ${who}`);
        // the other way to say it keeps what was typed
        await sheet.locator('.say-modes .btn').nth(1).click();
        assert.equal(await sheet.locator('textarea').inputValue(), `Grüße vom ${who}`);
        assert.ok(
          await page.evaluate<boolean>(
            `(() => { const e = document.querySelector('.say-sheet .sheet'); return e.scrollWidth <= e.clientWidth; })()`,
          ),
          `${who}: the panel fits`,
        );
        // a wish is anonymous unless the tick is taken away
        assert.ok(await sheet.locator('.say-anon input').isChecked());
        // (after its slide-in)
        await page.waitForTimeout(500);
        await shot(page, `say-${who}-wish`);
        await sheet.locator('.say-modes .btn').nth(0).click();
        await sheet.locator('.te-row .btn', { hasText: '50' }).click();
        await sheet.waitFor({ state: 'detached' });
        await host.wait((m) => m.t === 'mod' && m.text === `Grüße vom ${who}`, 10_000, who);
        // opened again: the gold is less
        await page.click('.say-btn');
        await sheet.locator('.shop-gold', { hasText: '50' }).waitFor();
        await page.keyboard.press('Escape');
        await sheet.waitFor({ state: 'detached' });
        assert.deepEqual(errors, []);
        await ctx.close();
      }
    } finally {
      host.close();
    }
  },
);

test(
  "browser: the owner's remote floats and can be moved, the header is everybody's",
  { skip },
  async () => {
    const { cookie } = await newHost(b.srv, 'FabHost');
    const [name, value] = cookie.split('=');
    const ctx = await b.browser.newContext({
      viewport: { width: 360, height: 740 },
      hasTouch: true,
      isMobile: true,
    });
    await ctx.addCookies([{ name, value, url: b.srv.P }]);
    try {
      const { page, errors } = await b.openIn(ctx, '/?host');
      await page.waitForURL(/\/[A-Z]{5}$/, { timeout: 10_000 });
      const fab = page.locator('.remote-fab');
      await fab.waitFor();
      await page.locator('.p-header .say-btn').waitFor();
      await page.locator('.emote-bar:not(.hidden) .emote-btn').first().waitFor();
      const shot = async (n: string) =>
        process.env.SHOTS && (await page.screenshot({ path: `${process.env.SHOTS}/${n}.png` }));
      const box = async (sel: string) => (await page.locator(sel).boundingBox())!;
      // no 📺 and no 🎮 in the header, and all of it fits
      assert.equal(await page.locator('.p-header .tv-btn, .p-header .btn.yellow').count(), 0);
      const last = await box('.p-header .profile-btn');
      assert.ok(last.x + last.width <= 360, 'the header fits');
      await shot('fab-lobby');

      // bottom right, above the emotes
      const at = await box('.remote-fab');
      const emotes = await box('.emote-bar');
      assert.ok(at.x + at.width > 360 - 20 && at.x + at.width <= 360, `x ${at.x}`);
      assert.ok(at.y + at.height <= emotes.y && at.y + at.height > emotes.y - 20, `y ${at.y}`);

      // dragged to the top left: it stops below the header, opens nothing, and stays there
      await page.mouse.move(at.x + 30, at.y + 30);
      await page.mouse.down();
      await page.mouse.move(150, 300, { steps: 4 });
      await page.mouse.move(2, 2, { steps: 4 });
      await page.mouse.up();
      const header = await box('.p-header');
      const moved = await box('.remote-fab');
      assert.ok(moved.x >= 0 && moved.x < 30 && moved.y >= header.y + header.height, 'moved');
      assert.equal(await page.locator('.remote').count(), 0, 'a drag is no tap');
      await page.reload();
      await fab.waitFor();
      await page.waitForFunction(
        `document.querySelector('.remote-fab').getBoundingClientRect().x < 30`,
        null,
        { timeout: 5_000 },
      );

      // held sideways it is still on the screen, clear of both columns
      await page.setViewportSize({ width: 740, height: 360 });
      await page.waitForFunction(
        `(() => { const f = document.querySelector('.remote-fab').getBoundingClientRect(), m = document.querySelector('.p-main').getBoundingClientRect(); return f.left >= m.left && f.right <= m.right && f.top >= m.top && f.bottom <= m.bottom; })()`,
        null,
        { timeout: 5_000 },
      );
      await page.setViewportSize({ width: 360, height: 740 });

      // 📺 is next to the QR code, and opens the picture instead of the remote
      await fab.click();
      await page.locator('.remote-invite .tv-btn').waitFor();
      await page.waitForTimeout(500);
      await shot('fab-remote');
      const fits = await page.evaluate<boolean>(
        `(() => { const s = document.querySelector('.remote').closest('.sheet'); return s.scrollWidth <= s.clientWidth; })()`,
      );
      assert.ok(fits, 'the remote fits');
      await page.click('.remote-invite .tv-btn');
      await page.waitForSelector('.tv-pane.tv-full:not(.hidden)');
      assert.equal(await page.locator('.remote').count(), 0);
      await page.click('.tv-close');
      await page.waitForSelector('.tv-pane.hidden', { state: 'attached' });
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  },
);

test(
  'browser: a room message leaves the lobby as it is, on a TV of 2023 too',
  { skip, timeout: 60_000 },
  async () => {
    const { cookie } = await newHost(b.srv, 'KeepHost');
    const [name, value] = cookie.split('=');
    const ctx = await b.browser.newContext({ viewport: { width: 1280, height: 720 } });
    await ctx.addCookies([{ name, value, url: b.srv.P }]);
    // what its browser (Chromium 94) doesn't have: client/js/common/old-browsers.ts
    await ctx.addInitScript(`
      delete globalThis.structuredClone;
      delete globalThis.reportError;
      delete AbortSignal.timeout;
    `);
    try {
      const { page, errors } = await b.openIn(ctx, '/?host');
      await page.waitForURL(/\/tv\/[A-Z]{5}$/, { timeout: 10_000 });
      const code = page.url().slice(-5);
      const join = async (who: string) => {
        const ws = new Client(
          `ws://127.0.0.1:${b.srv.PP}/ws?room=${code}`,
          await guestOf(code, who),
        );
        await ws.wait((m) => m.t === 'room');
        await page.locator('.player-row', { hasText: who }).waitFor({ timeout: 5_000 });
        return ws;
      };
      const one = await join('Berta');
      await page.evaluate(`
        document.querySelector('.player-row').__kept = true;
        for (const c of document.querySelectorAll('.game-card')) c.__kept = true;
      `);
      const kept = (sel: string) =>
        page.evaluate(`[...document.querySelectorAll('${sel}')].filter((x) => !x.__kept).length`);
      // somebody joins: only their row is new
      const two = await join('Carla');
      assert.equal(await kept('.player-row'), 1);
      // another game is picked: the same cards, another one lit
      await page.locator('.game-card:not(.selected)').first().click();
      await page.waitForFunction(
        `document.querySelectorAll('.game-card.selected').length === 1 &&
          document.querySelectorAll('.game-card')[0].classList.contains('selected') === false`,
      );
      assert.equal(await kept('.game-card'), 0);
      // a favourite: its card is new
      await page.locator('.game-card .fav-btn').nth(3).click();
      await page.waitForSelector('.game-card .fav-btn.on');
      assert.equal(await kept('.game-card'), 1);
      // the second click on the selected card goes on to its settings
      await page.locator('.game-card.selected').click();
      await page.locator('.setup-panel:not(.hidden)').waitFor({ timeout: 5_000 });
      // … and who leaves is gone
      two.close();
      one.close();
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  },
);

test(
  'browser: the game tiles show icon and name, the rest of the selected game is beside "Weiter"',
  { skip },
  async () => {
    const { cookie } = await newHost(b.srv, 'TileHost');
    const [name, value] = cookie.split('=');
    const ctx = await b.context();
    await ctx.addCookies([{ name, value, url: b.srv.P }]);
    try {
      const { page, errors } = await b.openIn(ctx, '/?host');
      const picked = page.locator('.pick-panel .picked');
      const card = page.locator('.game-card', { hasText: 'Kritzeln' });
      await card.click();
      await picked.locator('h3', { hasText: 'Kritzeln' }).waitFor({ timeout: 5_000 });
      assert.equal((await card.innerText()).trim(), 'Kritzeln');
      const text = await picked.innerText();
      assert.match(text, /Einer malt, alle raten!/);
      assert.match(text, /2–16 Spieler/);
      assert.match(text, /Mindestens 2 Spieler nötig/);
      assert.equal(await picked.locator('.emoji').count(), 1);
      // tiles fill the columns row by row; a two-line name makes only its own tile taller
      const tile = async (n: string) =>
        (await page.locator('.game-card', { hasText: n }).boundingBox())!;
      const [one, two] = [await tile('Pointen Duell'), await tile('Deine Mutter Battle')];
      assert.ok(two.x > one.x && two.height > one.height, JSON.stringify([one, two]));
      // the band keeps its height, whichever game is picked: the list doesn't jump
      const height = async () =>
        (await page.locator('.pick-panel .dock-row').boundingBox())!.height;
      const short = await height();
      await page.locator('.game-card', { hasText: 'Spektakel' }).click();
      await picked.locator('h3', { hasText: 'Spektakel' }).waitFor({ timeout: 5_000 });
      assert.equal(await height(), short);
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  },
);

test(
  "browser: the owner's phone doesn't draw the TV screen it hides",
  { skip, timeout: 60_000 },
  async () => {
    const { cookie } = await newHost(b.srv, 'QuietHost');
    const [name, value] = cookie.split('=');
    const ctx = await b.browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    await ctx.addCookies([{ name, value, url: b.srv.P }]);
    try {
      const { page, errors } = await b.openIn(ctx, '/?host');
      await page.waitForURL(/\/[A-Z]{5}$/, { timeout: 10_000 });
      const el = await page.waitForSelector('.tv-frame[data-speaker][data-hidden]', {
        state: 'attached',
        timeout: 10_000,
      });
      const tv = (await el.contentFrame())!;
      await tv.waitForSelector('.lobby .game-card', { state: 'attached', timeout: 10_000 });
      const fps = () =>
        tv.evaluate(`new Promise((done) => {
          let n = 0;
          const t0 = performance.now();
          const tick = () => {
            n++;
            if (performance.now() - t0 < 1000) requestAnimationFrame(tick);
            else done(n);
          };
          requestAnimationFrame(tick);
        })`) as Promise<number>;
      const hidden = await fps();
      assert.ok(hidden > 4 && hidden <= 22, `${hidden} frames a second while hidden`);
      // 📺 in the remote: the picture opens, at full speed
      await page.click('.remote-fab');
      await page.locator('.remote .tv-btn').first().click();
      await page.waitForSelector('.tv-frame:not([data-hidden])', { timeout: 5_000 });
      const shown = await fps();
      assert.ok(shown > hidden, `${shown} frames a second while shown`);
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  },
);

test('browser: the remote pauses a real-time game, 3-2-1 and it goes on', { skip }, async () => {
  const { cookie } = await newHost(b.srv, 'PauseHost');
  const [name, value] = cookie.split('=');
  const cookies = [{ name, value, url: b.srv.P }];
  const tvs = await b.browser.newContext({ viewport: { width: 1280, height: 720 } });
  const phones = await b.browser.newContext({
    viewport: { width: 844, height: 390 },
    hasTouch: true,
    isMobile: true,
  });
  await tvs.addCookies(cookies);
  await phones.addCookies(cookies);
  try {
    const { page: phone, errors } = await b.openIn(phones, '/?host');
    await phone.waitForURL(/\/[A-Z]{5}$/, { timeout: 10_000 });
    const { page: tv, errors: tvErrors } = await b.openIn(tvs, `/tv/${phone.url().slice(-5)}`);
    await phone.click('.remote-fab');
    await phone.locator('.remote-game', { hasText: 'Schlangengrube' }).click();
    await phone.locator('.remote-players-box h3 .btn').click();
    await phone.locator('.remote-dock .btn.yellow', { hasText: 'Weiter' }).click();
    await phone.locator('.remote-dock .btn.yellow', { hasText: 'Spiel starten' }).click();
    // (the remote closed as the game started)
    await phone.locator('.remote').waitFor({ state: 'detached', timeout: 10_000 });
    await phone.click('.remote-fab');
    await phone.locator('.remote > .btn.ghost', { hasText: 'Weiter' }).click();
    const canvas = tv.locator('.snake canvas').first();
    await canvas.waitFor({ timeout: 10_000 });
    await phone.locator('.remote > .btn.block', { hasText: 'Pause' }).click();
    await tv.locator('.paused-screen').waitFor({ timeout: 5_000 });
    await phone.locator('.remote > .btn.yellow', { hasText: 'Weiterspielen' }).click();
    for (const page of [tv, phone])
      await page.locator('.resume-count', { hasText: /^[123]$/ }).waitFor({ timeout: 3_000 });
    await canvas.waitFor({ timeout: 5_000 });
    for (const page of [tv, phone])
      await page.locator('.resume-count').waitFor({ state: 'hidden', timeout: 5_000 });
    assert.deepEqual([...errors, ...tvErrors], []);
  } finally {
    await phones.close();
    await tvs.close();
  }
});

test(
  'browser: locked on the phone, the TV shows it and a new phone is told',
  { skip },
  async () => {
    const { cookie } = await newHost(b.srv, 'Riegel');
    const [name, value] = cookie.split('=');
    const mobile = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
    const mine = await b.browser.newContext(mobile);
    await mine.addCookies([{ name, value, url: b.srv.P }]);
    const tvs = await b.browser.newContext({ viewport: { width: 1280, height: 720 } });
    await tvs.addCookies([{ name, value, url: b.srv.P }]);
    const others = await b.browser.newContext(mobile);
    try {
      const { page: phone, errors } = await b.openIn(mine, '/?host');
      await phone.waitForURL(/\/[A-Z]{5}$/, { timeout: 10_000 });
      const code = phone.url().slice(-5);
      const { page: tv, errors: tvErrors } = await b.openIn(tvs, `/tv/${code}`);
      await phone.click('.remote-fab');
      const lock = phone.locator('.remote-switches .btn', { hasText: 'Lobby sperren' });
      await lock.click();
      await tv.locator('.qr.locked .qr-lock').waitFor({ timeout: 5_000 });
      await tv
        .locator('.lobby-actions .btn[aria-pressed="true"]', { hasText: 'sperren' })
        .waitFor();

      const { page: late } = await b.openIn(others, `/${code}`);
      await late.locator('.code-err', { hasText: 'gesperrt' }).waitFor({ timeout: 5_000 });
      // the read-only TV view takes the same code
      await late.goto(`${b.srv.P}/tv/${code}`);
      await late.locator('.toast', { hasText: 'gesperrt' }).waitFor({ timeout: 5_000 });

      // opened again on the TV: the phone's switch follows, the code works
      await tv.locator('.lobby-actions .btn', { hasText: 'sperren' }).click();
      await phone
        .locator('.remote-switches .btn[aria-pressed="false"]', { hasText: 'sperren' })
        .waitFor();
      await late.goto(`${b.srv.P}/${code}`);
      await late.locator('.profile-list').waitFor({ timeout: 5_000 });
      assert.deepEqual([...errors, ...tvErrors], []);
    } finally {
      await mine.close();
      await tvs.close();
      await others.close();
    }
  },
);

test(
  "browser: the TV's ✕ signs a player out although the row changes between the two clicks",
  { skip },
  async () => {
    const { cookie } = await newHost(b.srv, 'KickHost');
    const { page, errors, close } = await b.open('/?host', cookie);
    await page.waitForURL(/\/tv\/[A-Z]{5}$/, { timeout: 10_000 });
    const code = page.url().slice(-5);
    const guest = new Client(
      `ws://127.0.0.1:${b.srv.PP}/ws?room=${code}`,
      await guestOf(code, 'KickGast'),
    );
    try {
      const row = page.locator('.player-row', { hasText: 'KickGast' });
      await row.waitFor({ timeout: 10_000 });
      await row.evaluate((el) => el.setAttribute('data-old', ''));
      await row.locator('.kick').click();
      // the phone reports its motion sensors: the row is drawn anew
      guest.ws.send(JSON.stringify({ t: 'caps', motion: 'none' }));
      await page
        .locator('.player-row:not([data-old])', { hasText: 'KickGast' })
        .waitFor({ timeout: 5_000 });
      await row.locator('.kick').click();
      await row.waitFor({ state: 'detached', timeout: 5_000 });
      assert.equal(await guest.closed, 4002);
      assert.deepEqual(errors, []);
    } finally {
      guest.ws.close();
      await close();
    }
  },
);
