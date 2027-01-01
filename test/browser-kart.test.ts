// 🏎️ Kart in a real browser: on a phone a race with the controls and the sound of the karts, on the TV
// the flight over the track.
// test-impact: browser
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setupTable, type Msg } from './helpers.ts';
import { skip, useBrowser } from './browser-kit.ts';
import { createBotBrain, type BotMsg } from '../server/botbrain.ts';

const b = useBrowser();

test('browser: the phone hears the race once its sound is turned on', { skip }, async () => {
  const { host, phones, room } = await setupTable(b.srv, ['Pia', 'Bot']);
  const brain = createBotBrain({
    send: (m: BotMsg) => phones[1].ws.send({ t: 'game', ...m }),
    speed: 1,
  });
  phones[1].ws.ws.on('message', (d) => brain.onMessage(JSON.parse(String(d))));
  const ctx = await b.browser.newContext({
    viewport: { width: 844, height: 390 },
    hasTouch: true,
    isMobile: true,
  });
  const [name, value] = phones[0].cookie.split('=');
  await ctx.addCookies([{ name, value, url: b.srv.P }]);
  // counts the tones that go on until they are stopped: the engines
  await ctx.addInitScript(() => {
    if (!localStorage.getItem('kart.car'))
      localStorage.setItem('kart.car', JSON.stringify({ autoGas: true }));
    const w = window as unknown as { engines: Set<OscillatorNode> };
    w.engines = new Set();
    const { start, stop } = OscillatorNode.prototype;
    OscillatorNode.prototype.start = function (t) {
      w.engines.add(this);
      start.call(this, t);
    };
    OscillatorNode.prototype.stop = function (t) {
      w.engines.delete(this);
      stop.call(this, t);
    };
  });
  const engines = (n: number) =>
    page.waitForFunction(
      (want) => (window as unknown as { engines: Set<unknown> }).engines.size === want,
      n,
      { timeout: 15_000 },
    );
  phones[0].ws.close();
  const { page, errors } = await b.openIn(ctx, `/${room.code}`);
  try {
    await host.wait(
      (m: Msg) => m.t === 'room' && m.players.filter((p: Msg) => p.online).length === 2,
      10_000,
      'both phones',
    );
    host.send({
      t: 'start',
      gameId: 'kart',
      settings: { races: 1, laps: 1, track: 'neon', items: true },
    });
    await host.game('intro');
    host.send({ t: 'next' });
    // the garage: the kart of last time, a choice, ready (the bot is on its own)
    await page.locator('.kt-gopt[data-opt=steer]').waitFor({ timeout: 15_000 });
    const pressed = (opt: string) =>
      page.locator(`.kt-gopt[data-opt=${opt}] [aria-pressed=true]`).innerText();
    assert.equal(await pressed('autoGas'), 'Automatisch');
    assert.equal(await pressed('cls'), 'Gemütlich');
    await page.locator('.kt-gopt[data-opt=cls]').getByRole('button', { name: 'Schnell' }).tap();
    await host.game('garage', (g: Msg) => g.fast.includes(phones[0].pid));
    await page.locator('.kt-gready button').tap();
    const flight = await host.game('race', () => true, 10_000);
    // the flight over the track: both have seen enough
    phones[1].ws.send({ t: 'game', a: 'skip' });
    await page.locator('.kt-skip').tap({ timeout: 10_000 });
    const race = await host.game('race', (g: Msg) => g.goAt < flight.goAt);
    await page.locator('.kt-pad:not(.fly)').waitFor({ timeout: 5000 });
    assert.ok(race.fast.includes(phones[0].pid));
    const sound = page.locator('.kt-sound');
    await sound.waitFor({ timeout: 15_000 });
    // it drives on its own: past the start signal the speed goes up
    await page.waitForFunction(
      () => parseInt(document.querySelector('.kt-speed')?.textContent || '0') > 20,
      undefined,
      { timeout: Math.max(0, race.goAt - Date.now()) + 15_000 },
    );
    await engines(0);
    // a phone starts silent; on: the own engine and the kart next to it
    await sound.tap();
    await engines(2);
    await sound.tap();
    await engines(0);
    // an emote from the strip shows over the own driver
    await page.locator('.kt-emote-btn').first().tap();
    await page.locator('.kt-3d .head-emote').waitFor({ timeout: 5000 });

    // ⚙: the stick on the right, and up brakes instead of down
    const stick = page.locator('.kt-left pp-joystick');
    const middle = async () => {
      const r = (await stick.boundingBox())!;
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    };
    assert.ok((await middle()).x < 844 / 2, 'the stick starts on the left');
    // an emote with the other thumb while one steers: a second finger makes no click
    await page.locator('.kt-emotes:not(.cool)').waitFor({ timeout: 10_000 });
    const cdp = await ctx.newCDPSession(page);
    const fingers = (
      type: 'touchStart' | 'touchEnd',
      touchPoints: { x: number; y: number; id: number }[],
    ) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    const thumb = { ...(await middle()), id: 1 };
    const emote = (await page.locator('.kt-emote-btn').first().boundingBox())!;
    await fingers('touchStart', [thumb]);
    await fingers('touchStart', [
      thumb,
      { x: emote.x + emote.width / 2, y: emote.y + emote.height / 2, id: 2 },
    ]);
    await fingers('touchEnd', []);
    await page.locator('.kt-emotes.cool').waitFor({ timeout: 3000 });
    // the look back, with the same second finger: only while it is held
    const back = (await page.locator('.kt-rearbtn').boundingBox())!;
    const drift = (await page.locator('.kt-drift').boundingBox())!;
    assert.ok(back.x > 844 / 2, 'under the right thumb');
    assert.ok(drift.y - (back.y + back.height) >= 30, 'not hit by accident from DRIFT');
    await fingers('touchStart', [thumb]);
    await fingers('touchStart', [
      thumb,
      { x: back.x + back.width / 2, y: back.y + back.height / 2, id: 2 },
    ]);
    await page.locator('.kt-pad.rear').waitFor({ timeout: 3000 });
    await fingers('touchEnd', []);
    await page.locator('.kt-pad:not(.rear)').waitFor({ timeout: 3000 });
    await page.locator('.pp-pad-gear').tap();
    await page.getByRole('button', { name: 'Rechts (Linkshänder)' }).tap();
    const rows = page.getByRole('button', { name: 'Umgekehrt' });
    assert.equal(await rows.count(), 2, 'both axes of the stick');
    await rows.last().tap();
    await page.locator('.pp-set-close').tap();
    await page.locator('.pp-pad-settings').waitFor({ state: 'hidden' });
    const at = await middle();
    assert.ok(at.x > 844 / 2, 'the stick is on the right now');
    const moved = (await page.locator('.kt-rearbtn').boundingBox())!;
    assert.ok(moved.x + moved.width < 844 / 2, 'the look back went to the left thumb');
    const slower = (kmh: number) =>
      page.waitForFunction(
        (max) => parseInt(document.querySelector('.kt-speed')?.textContent || '999') <= max,
        kmh,
        { timeout: 10_000 },
      );
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(at.x, at.y - 70);
    await slower(5);
    await page.mouse.up();
    // kept on the phone
    const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('kart.pad') || '{}'));
    assert.equal(kept.lefty, true);
    assert.equal(kept.invertY, true);
    assert.equal(kept.invertX, false);
    assert.deepEqual(errors, []);
  } finally {
    brain.stop();
    host.close();
    for (const p of phones) p.ws.close();
    await ctx.close();
  }
});

test(
  'browser: tilt steering asks an iPhone for its sensors, a PC is left alone',
  { skip },
  async () => {
    // a browser that offers to ask for the motion sensors (Safari, also some on a PC) and sends nothing
    const open = async (options: Parameters<typeof b.browser.newContext>[0]) => {
      const ctx = await b.browser.newContext(options);
      await ctx.addInitScript(() => {
        (
          window.DeviceMotionEvent as unknown as { requestPermission: () => Promise<string> }
        ).requestPermission = () => Promise.resolve('granted');
      });
      const { page, errors } = await b.openIn(ctx, '/preview.html?game=kart&phone=tilt&nosettle');
      await page.locator('.kt-brake').waitFor({ timeout: 15_000 });
      return { ctx, page, errors };
    };
    const gravity = (page: (typeof pc)['page']) =>
      page.evaluate(() => {
        const e = new Event('devicemotion') as Event & { accelerationIncludingGravity: object };
        e.accelerationIncludingGravity = { x: 3, y: 9, z: 1 };
        window.dispatchEvent(e);
      });
    const phone = await open({
      viewport: { width: 844, height: 390 },
      hasTouch: true,
      isMobile: true,
    });
    const pc = await open({ viewport: { width: 1280, height: 720 } });
    try {
      // the phone asks, and shows the wheel once the sensors answer
      await phone.page.locator('.kt-ask').waitFor({ timeout: 10_000 });
      assert.equal(await phone.page.locator('.kt-wheel-box').isVisible(), false, 'no wheel yet');
      await gravity(phone.page);
      await phone.page.locator('.kt-wheel-box').waitFor({ timeout: 3000 });
      assert.equal(await phone.page.locator('.kt-ask').isVisible(), false, 'asked and answered');

      // the PC: by the time the phone asked, it would have too – its keys steer, nothing is in the way
      await pc.page.locator('.kt-keys').waitFor({ timeout: 10_000 });
      await pc.page.waitForTimeout(2500);
      assert.equal(await pc.page.locator('.kt-ask').isVisible(), false, 'no sensor button on a PC');
      assert.equal(
        await pc.page.locator('.kt-wheel-box').isVisible(),
        false,
        'no wheel to hold straight',
      );
      assert.equal(await pc.page.locator('.kt-brake').isVisible(), true, 'the brake stays');
      // a laptop that does have sensors gets its wheel
      await gravity(pc.page);
      await pc.page.locator('.kt-wheel-box').waitFor({ timeout: 3000 });
      assert.deepEqual([...phone.errors, ...pc.errors], []);
    } finally {
      await phone.ctx.close();
      await pc.ctx.close();
    }
  },
);

test('browser: without automatic gas the kart waits for the thumb', { skip }, async () => {
  const ctx = await b.browser.newContext({
    viewport: { width: 844, height: 390 },
    hasTouch: true,
    isMobile: true,
  });
  try {
    const { page, errors } = await b.openIn(ctx, '/preview.html?game=kart&phone=race&nosettle');
    // nobody touches the stick: the kart stands, and a hint says where the gas is
    await page.locator('.kt-toast.show', { hasText: 'Gas' }).waitFor({ timeout: 20_000 });
    const speed = async () => parseInt((await page.locator('.kt-speed').textContent()) || '0');
    assert.equal(await speed(), 0, 'it stands');
    const r = (await page.locator('.kt-left pp-joystick').boundingBox())!;
    const at = { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(at.x, at.y - 40);
    await page.waitForFunction(
      () => parseInt(document.querySelector('.kt-speed')?.textContent || '0') > 20,
      undefined,
      { timeout: 15_000 },
    );
    await page.mouse.up();
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test('browser: the brake button of the ⚙ menu brakes instead of the stick', { skip }, async () => {
  const ctx = await b.browser.newContext({
    viewport: { width: 844, height: 390 },
    hasTouch: true,
    isMobile: true,
  });
  try {
    const { page, errors } = await b.openIn(ctx, '/preview.html?game=kart&phone=race&nosettle');
    await page.locator('.kt-left pp-joystick').waitFor({ timeout: 20_000 });
    const brake = page.locator('.kt-brake');
    assert.equal(await brake.count(), 0, 'by default the stick brakes');
    await page.locator('.pp-pad-gear').tap();
    const row = page.locator('.pp-set-label', { hasText: 'Bremsknopf' }).locator('+ .pp-set-row');
    await row.getByRole('button').first().tap();
    assert.equal(await page.getByRole('button', { name: 'Umgekehrt' }).count(), 1, 'steering only');

    // up and to the left of DRIFT, clear of every other button, in every size and for both hands
    const disc = async (sel: string) => {
      const r = (await page.locator(sel).boundingBox())!;
      return { x: r.x + r.width / 2, y: r.y + r.height / 2, r: r.width / 2 };
    };
    for (const hand of ['Rechts (Linkshänder)', 'Links (Rechtshänder)'])
      for (const size of ['S', 'L', 'M']) {
        await page.getByRole('button', { name: hand, exact: true }).tap();
        await page.getByRole('button', { name: size, exact: true }).tap();
        const at = await disc('.kt-brake');
        const drift = await disc('.kt-drift');
        assert.ok(at.y < drift.y && at.x < drift.x === hand.startsWith('Links'), `${hand} ${size}`);
        for (const other of ['.kt-drift', '.kt-itembtn', '.kt-rearbtn']) {
          const o = await disc(other);
          const gap = Math.hypot(at.x - o.x, at.y - o.y) - at.r - o.r;
          assert.ok(gap >= 4, `${hand} ${size}: ${gap.toFixed(1)} px to ${other}`);
        }
      }
    await page.locator('.pp-set-close').tap();

    // the stick pulled down is gas now, and the button brakes with the stick still held
    const speed = (test: 'over' | 'under', kmh: number) =>
      page.waitForFunction(
        ([how, n]) => {
          const v = parseInt(document.querySelector('.kt-speed')?.textContent || '');
          return how === 'over' ? v > n : v < n;
        },
        [test, kmh] as const,
        { timeout: 15_000 },
      );
    const cdp = await ctx.newCDPSession(page);
    const fingers = (
      type: 'touchStart' | 'touchMove' | 'touchEnd',
      touchPoints: { x: number; y: number; id: number }[],
    ) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    const s = (await page.locator('.kt-left pp-joystick').boundingBox())!;
    const thumb = { x: s.x + s.width / 2, y: s.y + s.height / 2, id: 1 };
    const down = { ...thumb, y: thumb.y + 60 };
    await fingers('touchStart', [thumb]);
    await fingers('touchMove', [down]);
    await speed('over', 25);
    const at = await disc('.kt-brake');
    await fingers('touchStart', [down, { x: at.x, y: at.y, id: 2 }]);
    await speed('under', 10);
    await fingers('touchEnd', []);

    // the phone keeps it
    await page.reload();
    await brake.waitFor({ timeout: 20_000 });
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test('browser: no names float in the flight over the track', { skip }, async () => {
  // pixi writes a name to a 2D canvas when it is first in the picture: was that in the flight?
  const { page, errors, close } = await b.open(
    '/preview.html?game=kart&fixture=fly&nosettle',
    undefined,
    (p) =>
      p.addInitScript(() => {
        const w = window as unknown as { written: { text: string; flight: boolean }[] };
        w.written = [];
        for (const c of [CanvasRenderingContext2D, OffscreenCanvasRenderingContext2D]) {
          const { fillText } = c.prototype;
          c.prototype.fillText = function (this: CanvasRenderingContext2D, text: string, ...at) {
            w.written.push({ text, flight: !!document.querySelector('.kt-play.fly') });
            return fillText.call(this, text, ...at);
          } as typeof fillText;
        }
      }),
  );
  try {
    await page.locator('.kt-play.fly').waitFor({ timeout: 20_000 });
    // the arrow under a name: only the tags over the karts have it
    const arrows = () =>
      page.evaluate(() =>
        (window as unknown as { written: { text: string; flight: boolean }[] }).written.filter(
          (x) => x.text === '▼',
        ),
      );
    // the flight is over: now the names are over the karts on the grid
    await page.waitForFunction(
      () =>
        !document.querySelector('.kt-play.fly') &&
        (window as unknown as { written: { text: string }[] }).written.some((x) => x.text === '▼'),
      undefined,
      { timeout: 30_000 },
    );
    assert.deepEqual(
      (await arrows()).filter((x) => x.flight),
      [],
      'no name in the flight',
    );
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
});
