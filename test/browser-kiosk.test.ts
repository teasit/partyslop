// 🌐📺 Kiosk mode (client/js/common/kiosk.ts) in a real browser: nothing here ever clicks, types or
// touches the kiosk's page. A TCP relay stands before the server, so that a connection can drop and
// the server can be replaced by another one at the same address.
// test-impact: browser
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import type { Page } from 'playwright-core';
import { Client, newDevice, newHost, req, startServer, type TestServer } from './helpers.ts';
import { skip, useBrowser } from './browser-kit.ts';

const b = useBrowser({ DEMO_SECONDS: '5', DEMO_STARTS: '1000' });

const data = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-kiosk-'));
let target: TestServer | null = null;
const socks = new Set<net.Socket>();
/** Every connection through the relay ends (the server itself keeps running). */
const drop = () => socks.forEach((s) => s.destroy());
/** The server falls silent without closing anything (no power, no Wi-Fi). */
let silent = false;
const relay = net.createServer((c) => {
  if (silent) return void c.on('error', () => {});
  if (!target) return void c.destroy();
  const s = net.connect(target.PP, '127.0.0.1');
  for (const [x, y] of [
    [c, s],
    [s, c],
  ]) {
    socks.add(x);
    x.on('data', (d) => void (silent || y.write(d)));
    x.on('error', () => {});
    x.on('close', () => {
      socks.delete(x);
      y.destroy();
    });
  }
});
let url = '';
const boot = async (env = {}) => {
  target = await startServer({ env: { DATA_DIR: data, ...env } });
};
const halt = async () => {
  const s = target;
  target = null;
  drop();
  await s?.stop();
};
before(async () => {
  if (skip) return;
  await boot();
  await new Promise<void>((r) => relay.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${(relay.address() as net.AddressInfo).port}`;
});
after(async () => {
  await halt();
  relay.close();
  fs.rmSync(data, { recursive: true, force: true });
});

/** A fresh browser profile (no cookie, no storage – as after a reboot with a read-only disk). */
async function kiosk(search: string, init?: string) {
  const ctx = await b.browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const loads: string[] = [];
  page.on('domcontentloaded', () => loads.push(page.url()));
  if (init) await page.addInitScript(init);
  await page.goto(`${url}/${search}`);
  return { page, errors, loads, close: () => ctx.close() };
}
/** Listens to what the page sends to the speakers (a muted engine runs, too). */
const AUDIO = `{
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (to, ...rest) {
    if (to === this.context.destination) {
      const ear = this.context.createAnalyser();
      connect.call(this, ear);
      (window.ears ??= []).push(ear);
    }
    return connect.call(this, to, ...rest);
  };
}`;
const SOUND_ON = `window.ears?.some((ear) => {
  const d = new Float32Array(ear.fftSize);
  ear.getFloatTimeDomainData(d);
  return d.some((x) => Math.abs(x) > 0.001);
})`;
const LOBBY = '.lobby .code:not(:empty)';
const lobbyCode = async (page: Page) => {
  await page.waitForSelector(LOBBY, { timeout: 15_000 });
  return (await page.textContent('.lobby .code')) || '';
};

/** A phone in the lobby: with `pin` the VIP's, the one with the remote. */
async function phone(code: string, who: { id: string; pin: string } | { name: string }) {
  const srv = target!;
  const cookie = await newDevice(srv, code);
  const r =
    'id' in who
      ? await req('POST', `${srv.P}/api/profile/vip`, { cookie, body: who })
      : await req('POST', `${srv.P}/api/profiles`, { cookie, body: who });
  assert.equal(r.status, 200, r.text);
  const ws = new Client(`ws://127.0.0.1:${srv.PP}/ws?dev=phone`, cookie);
  await ws.opened;
  await ws.wait((m) => m.t === 'room');
  return ws;
}
const vip = (ws: Client, cmd: object) => ws.send({ t: 'vip', cmd });
const phase = (ws: Client, p: string, ms = 10_000) =>
  ws.wait((m) => m.t === 'room' && m.phase === p, ms, `phase ${p}`);

/** The page's version becomes another than the server's while it is parsed, as before an update. */
const OLDER = `new MutationObserver((_, obs) => {
  const m = document.querySelector('meta[name="ps-version"]');
  if (m) { m.content = 'before-update'; obs.disconnect(); }
}).observe(document, { childList: true, subtree: true });`;
const ONCE = `if (!sessionStorage.getItem('older')) { sessionStorage.setItem('older', '1'); ${OLDER} }`;

test('kiosk: HOST without hands – login, lobby, two games from the phones', { skip }, async () => {
  const { id } = await newHost(target!, 'Wohnzimmer', '2468');
  const k = await kiosk('?kiosk=host#vip=wohnzimmer&pin=2468', AUDIO);
  const code = await lobbyCode(k.page);
  await k.page.waitForFunction(SOUND_ON);
  assert.equal(new URL(k.page.url()).search, '?kiosk=host');
  // big enough for the other end of the room, no pointer, nothing that asks for a click
  const qr = (await k.page.locator('.join-panel .qr').boundingBox())!;
  assert.ok(qr.height >= 500 && qr.width >= 500, `QR ${qr.width}×${qr.height}`);
  const panel = (await k.page.locator('.join-panel').boundingBox())!;
  assert.ok(qr.y + qr.height <= panel.y + panel.height, 'the QR code fits');
  assert.equal(
    await k.page.evaluate(`getComputedStyle(document.querySelector('.lobby')).cursor`),
    'none',
  );
  assert.equal(await k.page.locator('button:visible').count(), 0);
  if (process.env.KIOSK_SHOTS)
    await k.page.screenshot({ path: path.join(process.env.KIOSK_SHOTS, 'lobby.png') });

  const anna = await phone(code, { id, pin: '2468' });
  const ben = await phone(code, { name: 'Ben' });
  const play = async () => {
    await phase(anna, 'game');
    await k.page.waitForSelector('.lobby', { state: 'detached' });
    // both answer every question; the remote skips the waits in between
    let over = false;
    const end = phase(anna, 'podium', 60_000).then(() => (over = true));
    const bot = setInterval(() => {
      if (over) return;
      for (const p of [anna, ben]) p.send({ t: 'game', a: 'answer', value: 1900 });
      vip(anna, { t: 'next' });
    }, 400);
    await end.finally(() => clearInterval(bot));
    await k.page.waitForSelector('.podium-screen');
  };
  vip(anna, { t: 'select', gameId: 'quiz' });
  vip(anna, { t: 'start', gameId: 'quiz', settings: { rounds: 3 } });
  await play();
  vip(anna, { t: 'again' });
  await play();
  vip(anna, { t: 'next' });
  await k.page.waitForSelector('.stats-screen');
  vip(anna, { t: 'next' });
  assert.equal(await lobbyCode(k.page), code);

  // a browser restart (nothing kept): the same lobby
  await k.close();
  const again = await kiosk('?kiosk=1#vip=Wohnzimmer&pin=2468');
  assert.equal(await lobbyCode(again.page), code);
  // closed from the phone: a new lobby
  vip(anna, { t: 'closeLobby' });
  await again.page.waitForFunction(
    `document.querySelector('.lobby .code')?.textContent.length === 5 && document.querySelector('.lobby .code').textContent !== '${code}'`,
    null,
    { timeout: 15_000 },
  );
  assert.deepEqual([...k.errors, ...again.errors], []);
  ben.close();
  await again.close();
});

test('kiosk: a wrong PIN is not tried again and again', { skip }, async () => {
  const { id } = await newHost(target!, 'Falsch', '1111');
  const k = await kiosk('?kiosk=host#vip=Falsch&pin=9999');
  await k.page.waitForFunction(
    `document.querySelector('.kiosk-status')?.textContent.includes('Falsch')`,
  );
  await k.page.waitForTimeout(4_000);
  // five failures lock a VIP: one of the kiosk and these three don't
  for (let i = 0; i < 3; i++)
    assert.equal(
      (await req('POST', `${target!.P}/api/host/login`, { body: { id, pin: '0000' } })).status,
      403,
    );
  assert.equal(
    (await req('POST', `${target!.P}/api/host/login`, { body: { id, pin: '1111' } })).status,
    200,
  );
  assert.equal(await k.page.locator('.landing').count(), 0);
  await k.close();
});

test('kiosk: an update waits for the end of the game', { skip }, async () => {
  const { id } = await newHost(target!, 'Update', '2468');
  const k = await kiosk('?kiosk=host#vip=Update&pin=2468');
  const code = await lobbyCode(k.page);
  const anna = await phone(code, { id, pin: '2468' });
  vip(anna, { t: 'start', gameId: 'quiz', settings: { rounds: 3 } });
  await phase(anna, 'game');
  await k.page.waitForSelector('.lobby', { state: 'detached' });
  const before = k.loads.length;
  // the next connection tells another version than the page's
  await k.page.evaluate(`document.querySelector('meta[name="ps-version"]').content = 'old'`);
  drop();
  await k.page.waitForSelector('.kiosk-status');
  await k.page.waitForSelector('.kiosk-status', { state: 'detached' });
  await k.page.waitForTimeout(3_000);
  assert.equal(k.loads.length, before, 'no reload in the game');
  assert.equal(await k.page.locator('.update-pending, .lobby').count(), 0);
  vip(anna, { t: 'abort' });
  await k.page.waitForEvent('domcontentloaded', { timeout: 10_000 });
  assert.equal(await lobbyCode(k.page), code);
  assert.notEqual(
    await k.page.getAttribute('meta[name="ps-version"]', 'content'),
    'old',
    'the new page',
  );
  anna.close();
  await k.close();
});

test(
  'kiosk: an update in the lobby is applied – one that stays offered, only once',
  { skip },
  async () => {
    await newHost(target!, 'Schleife', '2468');
    // (the start page is no host page: the lobby's first load is the old one)
    const onTv = (code: string) => `if (location.pathname.startsWith('/tv/')) { ${code} }`;
    const one = await kiosk('?kiosk=host#vip=Schleife&pin=2468', onTv(ONCE));
    const stuck = await kiosk('?kiosk=host#vip=Schleife&pin=2468', onTv(OLDER));
    const tv = (k: typeof one) => k.loads.filter((u) => u.includes('/tv/')).length;
    for (const k of [one, stuck]) {
      await k.page.waitForURL(/\/tv\//);
      while (tv(k) < 2) await k.page.waitForEvent('domcontentloaded', { timeout: 10_000 });
      await lobbyCode(k.page);
    }
    await stuck.page.waitForTimeout(6_000);
    assert.equal(tv(one), 2);
    assert.equal(tv(stuck), 2, 'the second try waits a minute');
    assert.equal(await stuck.page.locator('.update-pending').count(), 0);
    await one.close();
    await stuck.close();
  },
);

test('kiosk: a server that falls silent is noticed, and found again', { skip }, async () => {
  await newHost(target!, 'Stille', '2468');
  const k = await kiosk('?kiosk=host#vip=Stille&pin=2468');
  const code = await lobbyCode(k.page);
  silent = true;
  try {
    await k.page.waitForSelector('.kiosk-status', { timeout: 25_000 });
  } finally {
    silent = false;
  }
  await k.page.waitForSelector('.kiosk-status', { state: 'detached', timeout: 25_000 });
  assert.equal(await lobbyCode(k.page), code);
  await k.close();
});

test('kiosk: the server stops, is updated and comes back', { skip }, async () => {
  await newHost(target!, 'Neustart', '2468');
  const k = await kiosk('?kiosk=host#vip=Neustart&pin=2468');
  const code = await lobbyCode(k.page);
  const version = () => k.page.getAttribute('meta[name="ps-version"]', 'content');
  const old = await version();
  await halt();
  await k.page.waitForSelector('.kiosk-status', { timeout: 10_000 });
  // the address stays: no start page, no error page of the browser
  await k.page.waitForTimeout(5_000);
  assert.match(k.page.url(), /\/tv\//);
  // another language is another version: a real update
  await boot({ GAME_LANG: 'en' });
  await k.page.waitForFunction(
    `document.querySelector('meta[name="ps-version"]')?.content !== '${old}' && document.querySelector('${LOBBY}')`,
    null,
    { timeout: 30_000 },
  );
  assert.equal(await lobbyCode(k.page), code, 'the same lobby');
  assert.equal(await k.page.locator('.kiosk-status, .update-pending').count(), 0);
  assert.deepEqual(k.errors, []);
  await k.close();
});

test('kiosk: DEMO without hands – one game after the other, with sound', { skip }, async () => {
  const { page, errors, close } = await b.open('/?kiosk=demo', undefined, (p) =>
    p.addInitScript(AUDIO),
  );
  const src = () => page.getAttribute('.demo-frame', 'src');
  await page.waitForSelector('.demo-frame');
  const first = await src();
  const frame = page.frameLocator('.demo-frame');
  await frame.locator('.demo-title:not(:empty)').waitFor({ timeout: 15_000 });
  assert.equal(await frame.locator('button.ghost:visible').count(), 0);
  const inner = page.frames().find((f) => f.url().includes('/demo.html'))!;
  await inner.waitForFunction(SOUND_ON);
  await page.waitForFunction(
    `document.querySelector('.demo-frame')?.getAttribute('src') !== '${first}' && document.querySelector('.demo-frame')`,
    null,
    { timeout: 30_000 },
  );
  assert.equal(await page.locator('.landing').count(), 0);
  assert.deepEqual(errors, []);
  await close();
});

test('without the kiosk parameter (or with an unknown one): the start page', { skip }, async () => {
  for (const q of ['/', '/?kiosk=foo']) {
    const { page, errors, close } = await b.open(q);
    await page.waitForSelector('.landing');
    assert.ok((await page.locator('.landing-btn:visible').count()) >= 3, q);
    assert.equal(await page.locator('html.kiosk').count(), 0);
    assert.deepEqual(errors, []);
    await close();
  }
});
