// 🌐📺 Pairing a TV (/tv) in a real browser: nobody ever clicks, types or touches the TV's page, the
// host and a guest use the phone page. A TCP relay stands before the server, so that a connection can
// drop and the server can be replaced by another one at the same address.
// test-impact: browser
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import jsQR from 'jsqr';
import sharp from 'sharp';
import type { BrowserContext, Page } from 'playwright-core';
import { newHost, startServer, type TestServer } from './helpers.ts';
import { skip, useBrowser } from './browser-kit.ts';

const b = useBrowser();

const data = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-pair-'));
let target: TestServer | null = null;
const socks = new Set<net.Socket>();
/** Every connection through the relay ends (the server itself keeps running). */
const drop = () => socks.forEach((s) => s.destroy());
/** The server falls silent without closing anything (no power, no Wi-Fi). */
let silent = false as boolean;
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

/** Notes the page's sound: the music's <audio> elements and the sound effects' AudioContext. */
const AUDIO = `{
  const create = document.createElement.bind(document);
  document.createElement = (tag, opts) => {
    const el = create(tag, opts);
    if (String(tag).toLowerCase() === 'audio') (window.players ??= []).push(el);
    return el;
  };
  const AC = window.AudioContext;
  window.AudioContext = class extends AC {
    constructor(...a) {
      super(...a);
      (window.engines ??= []).push(this);
    }
  };
}`;
/**
 * The TV's sound started by itself: the lobby music plays from its file. Without rendered music
 * (`npm run music` not run) there is nothing to play: then the sound effects' engine runs.
 */
const SOUND_ON = fs.existsSync(path.join(import.meta.dirname, '../public/music/manifest.json'))
  ? `window.players?.some((a) => !a.paused && a.src.includes('/music/') && a.currentTime > 0)`
  : `window.engines?.some((c) => c.state === 'running')`;
/** The page's version becomes another than the server's while it is parsed, as before an update. */
const OLDER = `new MutationObserver((_, obs) => {
  const m = document.querySelector('meta[name="ps-version"]');
  if (m) { m.content = 'before-update'; obs.disconnect(); }
}).observe(document, { childList: true, subtree: true });`;
const ONCE = `if (!sessionStorage.getItem('older')) { sessionStorage.setItem('older', '1'); ${OLDER} }`;

const shot = async (page: Page, name: string) => {
  const dir = process.env.PAIR_SHOTS;
  if (dir) await page.screenshot({ path: path.join(dir, `${name}.png`) });
};

/** A TV without a cookie, at /tv – as after the first start, or with a disk that keeps nothing. */
async function tv(ctx?: BrowserContext, init?: string) {
  ctx ??= await b.browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const loads: string[] = [];
  page.on('domcontentloaded', () => loads.push(new URL(page.url()).pathname));
  await page.addInitScript(AUDIO);
  if (init) await page.addInitScript(init);
  await page.goto(`${url}/tv`);
  return { page, ctx, errors, loads };
}
/** The code the TV shows (another one than `not`). */
const pairCode = async (page: Page, not = '') => {
  await page.waitForFunction(
    `(() => { const c = document.querySelector('.pair-screen .join-panel:not(.hidden) .code')?.textContent; return c && c !== '${not}'; })()`,
    null,
    { timeout: 30_000 },
  );
  return (await page.textContent('.pair-screen .code'))!;
};
const inLobby = async (page: Page, code: string) => {
  await page.waitForURL(`**/tv/${code}`, { timeout: 20_000 });
  await page.waitForFunction(
    `document.querySelector('.lobby .code')?.textContent === '${code}'`,
    null,
    { timeout: 20_000 },
  );
};

async function phone(code: string) {
  const ctx = await b.browser.newContext({
    viewport: { width: 390, height: 844 },
    screen: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await ctx.newPage();
  await page.goto(`${url}/${code}`);
  return { page, ctx };
}
/** A phone that isn't logged in opens the lobby: "I'm the host" → VIP → PIN. */
async function host(code: string, name: string) {
  const p = await phone(code);
  await p.page.click('.p-center .panel button.yellow');
  await p.page.click(`.profile-item:has-text("${name}")`);
  await p.page.fill('input[type=password], input[inputmode=numeric]', '2468');
  await p.page.click('button[type=submit]');
  await p.page.waitForSelector('.remote-fab');
  return p;
}
/** What a tap in the VIP's remote sends – over the phone page's own connection. */
const WIRE = `{
  const send = WebSocket.prototype.send;
  WebSocket.prototype.send = function (d) { if (new URL(this.url).pathname === '/ws') window.wire = this; return send.call(this, d); };
}`;

test(
  'pairing: scan, open the lobby, play twice, close – the TV without a touch',
  { skip },
  async () => {
    await newHost(target!, 'Wohnzimmer', '2468');
    const t = await tv();
    const code = await pairCode(t.page);
    assert.equal(new URL(t.page.url()).pathname, '/tv');
    await shot(t.page, 'pair');
    assert.equal(await t.page.locator('button:visible').count(), 0);
    // the QR code on the screen leads to the lobby
    const img = sharp(await t.page.screenshot());
    const { data: px, info } = await img.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const qr = jsQR.default(new Uint8ClampedArray(px), info.width, info.height);
    assert.equal(new URL(qr!.data).pathname, `/${code}`);

    // a guest was faster than the host: waits, and is in as soon as the lobby opens
    const guest = await phone(code);
    await guest.page.waitForSelector('.p-center .panel button.yellow');
    await shot(guest.page, 'wait');
    const p = await host(code, 'Wohnzimmer');
    await inLobby(t.page, code);
    await t.page.waitForFunction(SOUND_ON, null, { timeout: 10_000 });
    await shot(t.page, 'lobby');
    assert.equal(await t.page.locator('#app button:visible').count(), 0);
    await guest.page.waitForSelector('.profile-list', { timeout: 10_000 });
    assert.equal(new URL(guest.page.url()).pathname, `/${code}`);

    // two games from the remote
    await p.page.addInitScript(WIRE);
    await p.page.reload();
    await p.page.waitForFunction(`window.wire?.readyState === 1`);
    const send = (m: object) =>
      p.page.evaluate(`window.wire.send(${JSON.stringify(JSON.stringify(m))})`);
    const vip = (cmd: object) => send({ t: 'vip', cmd });
    const play = async (start: object) => {
      await vip(start);
      await t.page.waitForSelector('.lobby, .podium-screen, .stats-screen', { state: 'detached' });
      for (let i = 0; i < 100 && !(await t.page.locator('.podium-screen').count()); i++) {
        await send({ t: 'game', a: 'answer', value: 1900 });
        await vip({ t: 'next' });
        await t.page.waitForTimeout(300);
      }
      await t.page.waitForSelector('.podium-screen');
    };
    await play({ t: 'start', gameId: 'quiz', settings: { rounds: 3 } });
    await play({ t: 'again' });
    await vip({ t: 'next' });
    await t.page.waitForSelector('.stats-screen');
    await vip({ t: 'next' });
    await inLobby(t.page, code);

    // switched off and on: /tv leads back while the cookie is there
    await t.page.close();
    const again = await tv(t.ctx);
    await inLobby(again.page, code);
    // closed on the phone: the next host, with another code
    await vip({ t: 'closeLobby' });
    await pairCode(again.page, code);
    assert.equal(new URL(again.page.url()).pathname, '/tv');
    assert.deepEqual([...t.errors, ...again.errors], []);
    for (const c of [t.ctx, p.ctx, guest.ctx]) await c.close();
  },
);

test(
  'pairing: another VIP hosts the next lobby, one who is logged in without a PIN',
  { skip },
  async () => {
    await newHost(target!, 'Erste', '2468');
    await newHost(target!, 'Zweite', '2468');
    const t = await tv();
    const one = await pairCode(t.page);
    const first = await host(one, 'Erste');
    await inLobby(t.page, one);
    // a second TV: this phone is logged in, the scan alone opens a new lobby
    const t2 = await tv();
    const two = await pairCode(t2.page);
    await first.page.goto(`${url}/${two}`);
    await inLobby(t2.page, two);
    // and somebody else on a third
    const t3 = await tv();
    const three = await pairCode(t3.page);
    const second = await host(three, 'Zweite');
    await inLobby(t3.page, three);
    for (const c of [t.ctx, t2.ctx, t3.ctx, first.ctx, second.ctx]) await c.close();
  },
);

test(
  'TVs refresh by themselves after an update: not in a game, and not in circles',
  { skip },
  async () => {
    await newHost(target!, 'Update', '2468');
    // waiting for a host, with a version that never fits: once, the next try waits a minute
    const stuck = await tv(undefined, OLDER);
    await stuck.page.waitForTimeout(6_000);
    assert.deepEqual(stuck.loads, ['/tv', '/tv']);
    await pairCode(stuck.page);
    assert.equal(await stuck.page.locator('.update-pending').count(), 0);
    await stuck.ctx.close();

    const t = await tv();
    const code = await pairCode(t.page);
    const p = await host(code, 'Update');
    await inLobby(t.page, code);
    await p.page.addInitScript(WIRE);
    await p.page.reload();
    await p.page.waitForFunction(`window.wire?.readyState === 1`);
    const vip = (cmd: object) =>
      p.page.evaluate(`window.wire.send(${JSON.stringify(JSON.stringify({ t: 'vip', cmd }))})`);
    await vip({ t: 'start', gameId: 'quiz', settings: { rounds: 3 } });
    await t.page.waitForSelector('.lobby', { state: 'detached' });
    const loads = t.loads.length;
    await t.page.evaluate(`document.querySelector('meta[name="ps-version"]').content = 'old'`);
    drop();
    await t.page.waitForSelector('.tv-status');
    await t.page.waitForSelector('.tv-status', { state: 'detached' });
    await t.page.waitForTimeout(3_000);
    assert.equal(t.loads.length, loads, 'no refresh in the game');
    await p.page.waitForFunction(`window.wire?.readyState === 1`);
    await Promise.all([
      t.page.waitForEvent('domcontentloaded', { timeout: 10_000 }),
      vip({ t: 'abort' }),
    ]);
    await inLobby(t.page, code);
    assert.notEqual(await t.page.getAttribute('meta[name="ps-version"]', 'content'), 'old');
    await t.ctx.close();
    await p.ctx.close();
  },
);

test('pairing: a server that falls silent or restarts is found again', { skip }, async () => {
  await newHost(target!, 'Neustart', '2468');
  const t = await tv();
  const waiting = await tv();
  const code = await pairCode(t.page);
  await pairCode(waiting.page);
  const p = await host(code, 'Neustart');
  await inLobby(t.page, code);
  silent = true;
  try {
    await t.page.waitForSelector('.tv-status', { timeout: 25_000 });
  } finally {
    silent = false;
  }
  await t.page.waitForSelector('.tv-status', { state: 'detached', timeout: 25_000 });
  await inLobby(t.page, code);

  await halt();
  for (const x of [t, waiting]) await x.page.waitForSelector('.tv-status', { timeout: 10_000 });
  // nobody can scan a code that is gone
  assert.equal(await waiting.page.locator('.join-panel:visible').count(), 0);
  // another language is another version: a real update. The lobby went with the server
  await boot({ GAME_LANG: 'en' });
  for (const x of [t, waiting]) {
    const next = await pairCode(x.page);
    assert.notEqual(next, code);
    await x.page.waitForFunction(
      `document.querySelector('.pair-screen h2')?.textContent === 'Host wanted!'`,
      null,
      { timeout: 20_000 },
    );
    assert.equal(await x.page.locator('.tv-status, .update-pending').count(), 0);
    assert.deepEqual(x.errors, []);
  }
  // … and the next host can go on
  const n = await pairCode(t.page);
  const q = await host(n, 'Neustart');
  await inLobby(t.page, n);
  for (const c of [t.ctx, waiting.ctx, p.ctx, q.ctx]) await c.close();
});

test('pairing: the server goes while the lobby still loads its pictures', { skip }, async () => {
  await newHost(target!, 'Bilder', '2468');
  const t = await tv();
  const code = await pairCode(t.page);
  // the pictures' requests are never answered: they take all the connections the browser has
  const hanging = new Set<string>();
  t.page.on('request', (r) => {
    if (!r.url().includes('/img/games/')) return;
    silent = true;
    hanging.add(r.url());
  });
  t.page.on('response', (r) => hanging.delete(r.url()));
  // (the phone may not get through any more)
  const phone = host(code, 'Bilder').catch(() => null);
  try {
    for (let i = 0; i < 100 && hanging.size < 6; i++) await t.page.waitForTimeout(100);
    assert.ok(hanging.size >= 6, `${hanging.size} requests hang`);
    await t.page.waitForSelector('.tv-status', { timeout: 25_000 });
    await halt();
    await boot();
  } finally {
    silent = false;
  }
  // the TV gives up on them, finds the new server and waits for the next host
  assert.notEqual(await pairCode(t.page, code), code);
  assert.equal(new URL(t.page.url()).pathname, '/tv');
  assert.deepEqual(t.errors, []);
  await t.ctx.close();
  await (await phone)?.ctx.close();
});
