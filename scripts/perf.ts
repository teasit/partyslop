// ⏱️ How much work a game makes for the TV, a phone and the server – measured in a real lobby: the
// real server, bots at the phones, the TV screen in headless Chromium. For finding what is slow on a
// Raspberry Pi 4 or a cheap TV box, and for a before/after table (docs/dev/performance.md).
//
//   node scripts/build-web.ts && node scripts/perf.ts snake            one game, the TV
//   node scripts/perf.ts snake horde --phone                           … and one phone's page, too
//   node scripts/perf.ts --all --out before.json                       every game with a demo
//   node scripts/perf.ts --compare before.json after.json              a Markdown table
//   node scripts/perf.ts snake --profile                               the functions that take the time
//   node scripts/perf.ts snake --server-only --players 16              only the server, no browser
//
//   --players 8      bots in the lobby (at most what the game takes)
//   --seconds 10     length of each measurement
//   --cpu 6          CPU slowdown of the second measurement (a Pi 4's core is about 6× slower)
//   --set k=v,k=v    settings of the game (default: SETTINGS below, else its demo settings)
//   --size 1920x1080 the TV's window
//   --warm 3         seconds of play before measuring
//   --hw             WebGL on this machine's graphics card instead of in software (see below)
//
// Each page is measured twice: at full speed (what a frame costs: main thread, GL calls, uploads)
// and slowed down (the frame rate that is left). WebGL runs in software (SwiftShader): the GPU
// process's CPU time per frame stands for the fill rate and uploads a weak GPU has to cope with –
// compare it before/after, it says nothing about a real GPU in absolute numbers. A game that draws
// with WebGL is slowed down by that itself: for its frame rate with a slow CPU measure with --hw.
import fs from 'node:fs';
import path from 'node:path';
import {
  chromium,
  type Browser,
  type BrowserContext,
  type CDPSession,
  type Page,
} from 'playwright-core';
import { findChromium } from './chromium.ts';
import { DEMO_SETTINGS } from '../server/demo.ts';
import { allGames } from '../server/games/index.ts';
import { createBotBrain } from '../server/botbrain.ts';
import {
  hostCookie,
  setupTable,
  sleep,
  startServer,
  type Msg,
  type TestServer,
  req,
} from '../test/helpers.ts';
import { PALETTE } from '../server/util.ts';

/** Settings that keep a game busy for as long as it is measured (and the same from run to run). */
const SETTINGS: Record<string, Record<string, unknown>> = {
  snake: { rounds: 3, roundTime: 300, food: 'lots' },
  horde: { waves: 0, difficulty: 'easy' },
  blast: { ...DEMO_SETTINGS.blast, rounds: 5, roundTime: 300 },
  kart: { races: 1, laps: 5, track: 'looping', classes: 'fast', items: true },
  tanks: { ...DEMO_SETTINGS.tanks, rounds: 3, maxTurns: 20, hp: 300 },
  snapshot: { ...DEMO_SETTINGS.snapshot, duration: 300 },
  kanu: { races: 2, length: 400, timeLimit: 300 },
  koffer: { goal: 30, flights: 3 },
};

interface PageNumbers {
  /** frames per second at full speed, and slowed down (--cpu) */
  fps: number;
  fpsSlow: number;
  /** slowed down: the 95th percentile and the longest time between two frames (ms) */
  p95Slow: number;
  maxSlow: number;
  /** full speed, main thread, ms per second */
  main: number;
  script: number;
  layout: number;
  style: number;
  /** full speed: CPU ms per second of the GPU process (software WebGL, raster, compositing) */
  gpu: number;
  /** … and per frame */
  gpuFrame: number;
  scriptFrame: number;
  /** WebGL per second */
  draws: number;
  uploadsKB: number;
  texUploads: number;
  buffersKB: number;
  /** WebGL programs built while measuring: a picture that hangs for a moment on a weak device */
  shaders: number;
  /** 2D canvas calls per second (drawImage, fillRect, fill, stroke, text) and read-backs */
  draws2d: number;
  reads2d: number;
  /** at the end: canvas pixels (in thousands), DOM nodes, JS heap (MB) */
  canvasKpx: number;
  nodes: number;
  heapMB: number;
}

interface Result {
  game: string;
  players: number;
  screen: string;
  server: {
    /** CPU ms per second of the whole server process */
    cpu: number;
    /** to one TV / one phone, per second */
    tvKB: number;
    tvMsgs: number;
    phoneKB: number;
    phoneMsgs: number;
  };
  tv?: PageNumbers;
  phone?: PageNumbers;
}

interface Args {
  games: string[];
  phone: boolean;
  tv: boolean;
  players: number;
  seconds: number;
  cpu: number;
  warm: number;
  size: [number, number];
  set: Record<string, unknown>;
  out: string | null;
  profile: boolean;
  hw: boolean;
}

function parseArgs(argv: string[]): Args {
  const o: Args = {
    games: [],
    phone: false,
    tv: true,
    players: 8,
    seconds: 10,
    cpu: 6,
    warm: 3,
    size: [1920, 1080],
    set: {},
    out: null,
    profile: false,
    hw: false,
  };
  const value = (v: string): unknown =>
    v === 'true' ? true : v === 'false' ? false : v !== '' && !isNaN(Number(v)) ? Number(v) : v;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--all') o.games = Object.keys(DEMO_SETTINGS).sort();
    else if (a === '--phone') o.phone = true;
    else if (a === '--server-only') o.tv = false;
    else if (a === '--profile') o.profile = true;
    else if (a === '--hw') o.hw = true;
    else if (a === '--players') o.players = Number(argv[++i]);
    else if (a === '--seconds') o.seconds = Number(argv[++i]);
    else if (a === '--warm') o.warm = Number(argv[++i]);
    else if (a === '--cpu') o.cpu = Number(argv[++i]);
    else if (a === '--size') o.size = argv[++i].split('x').map(Number) as [number, number];
    else if (a === '--out') o.out = path.resolve(argv[++i]);
    else if (a === '--set')
      for (const kv of argv[++i].split(',')) {
        const [k, v] = kv.split('=');
        o.set[k] = value(v ?? '');
      }
    else if (a.startsWith('--')) throw new Error(`unknown option ${a}`);
    else o.games.push(a);
  }
  return o;
}

// ------------------------------------------------------------------ in the page

/** Counts what the page draws (runs before the page's own code). */
function instrument() {
  const c = {
    draws: 0,
    texUploads: 0,
    texBytes: 0,
    bufBytes: 0,
    shaders: 0,
    draws2d: 0,
    reads2d: 0,
    frames: [] as number[],
  };
  (window as unknown as { __perf: typeof c }).__perf = c;
  const wrap = (proto: object, name: string, before: (args: unknown[]) => void) => {
    const p = proto as Record<string, (...a: unknown[]) => unknown>;
    const orig = p[name];
    if (typeof orig !== 'function') return;
    p[name] = function (this: unknown, ...a: unknown[]) {
      before(a);
      return orig.apply(this, a);
    };
  };
  const texSize = (a: unknown[]) => {
    const src = a.find((x) => x && typeof x === 'object') as
      { byteLength?: number; width?: number; height?: number; videoWidth?: number } | undefined;
    c.texUploads++;
    if (!src) return;
    c.texBytes += src.byteLength ?? (src.videoWidth || src.width || 0) * (src.height || 0) * 4;
  };
  for (const G of [window.WebGL2RenderingContext, window.WebGLRenderingContext]) {
    if (!G) continue;
    for (const f of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced'])
      wrap(G.prototype, f, () => c.draws++);
    wrap(G.prototype, 'linkProgram', () => c.shaders++);
    wrap(G.prototype, 'texImage2D', texSize);
    wrap(G.prototype, 'texSubImage2D', texSize);
    wrap(G.prototype, 'bufferData', (a) => {
      const d = a[1] as { byteLength?: number } | number;
      c.bufBytes += typeof d === 'number' ? 0 : (d?.byteLength ?? 0);
    });
    wrap(G.prototype, 'bufferSubData', (a) => {
      const d = a[2] as { byteLength: number; BYTES_PER_ELEMENT?: number };
      const len = a[4] as number | undefined;
      c.bufBytes += len ? len * (d.BYTES_PER_ELEMENT ?? 1) : d.byteLength;
    });
  }
  const C2 = CanvasRenderingContext2D.prototype;
  for (const f of ['drawImage', 'fillRect', 'fill', 'stroke', 'fillText', 'putImageData'])
    wrap(C2, f, () => c.draws2d++);
  wrap(C2, 'getImageData', () => c.reads2d++);
  let last = 0;
  const beat = (t: number) => {
    if (last) c.frames.push(t - last);
    last = t;
    requestAnimationFrame(beat);
  };
  requestAnimationFrame(beat);
}

interface Counts {
  draws: number;
  texUploads: number;
  texBytes: number;
  bufBytes: number;
  shaders: number;
  draws2d: number;
  reads2d: number;
  frames: number[];
}

const takeCounts = (page: Page) =>
  page.evaluate(() => {
    const c = (window as unknown as { __perf: Counts }).__perf;
    const copy = { ...c, frames: c.frames.slice() };
    c.frames.length = 0;
    c.draws = c.texUploads = c.texBytes = c.bufBytes = c.shaders = c.draws2d = c.reads2d = 0;
    return copy;
  });

// ------------------------------------------------------------------ measuring

/** CPU time of a process so far (ms, in steps of 10), its ended threads included. */
function cpuMs(pid: number): number {
  const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
  // after the name in brackets: utime and stime are the fields 14 and 15 of proc(5)
  const f = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
  return (Number(f[11]) + Number(f[12])) * 10;
}

async function gpuMs(browser: CDPSession): Promise<number> {
  const { processInfo } = await browser.send('SystemInfo.getProcessInfo');
  return processInfo.filter((p) => p.type === 'GPU').reduce((n, p) => n + p.cpuTime * 1000, 0);
}

const metrics = async (cdp: CDPSession) =>
  Object.fromEntries(
    (await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]),
  ) as Record<string, number>;

const round = (n: number, d = 1) => Math.round(n * 10 ** d) / 10 ** d;

async function measure(
  page: Page,
  cdp: CDPSession,
  browser: CDPSession,
  o: Args,
): Promise<PageNumbers> {
  await takeCounts(page);
  const m0 = await metrics(cdp);
  const g0 = await gpuMs(browser);
  const t0 = performance.now();
  await sleep(o.seconds * 1000);
  const m1 = await metrics(cdp);
  const g1 = await gpuMs(browser);
  const s = (performance.now() - t0) / 1000;
  const c = await takeCounts(page);
  const ms = (k: string) => round(((m1[k] - m0[k]) * 1000) / s);
  const end = await page.evaluate(() => ({
    px: [...document.querySelectorAll('canvas')].reduce((n, x) => n + x.width * x.height, 0),
    nodes: document.querySelectorAll('*').length,
  }));

  await cdp.send('Emulation.setCPUThrottlingRate', { rate: o.cpu });
  await sleep(1000);
  await takeCounts(page);
  const t1 = performance.now();
  await sleep(o.seconds * 1000);
  const slow = (await takeCounts(page)).frames;
  const s1 = (performance.now() - t1) / 1000;
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  const sorted = [...slow].sort((a, b) => a - b);
  return {
    fps: round(c.frames.length / s),
    fpsSlow: round(slow.length / s1),
    p95Slow: round(sorted[Math.floor(sorted.length * 0.95)] ?? 0),
    maxSlow: round(sorted.at(-1) ?? 0),
    main: ms('TaskDuration'),
    script: ms('ScriptDuration'),
    layout: ms('LayoutDuration'),
    style: ms('RecalcStyleDuration'),
    gpu: round((g1 - g0) / s),
    gpuFrame: round((g1 - g0) / Math.max(1, c.frames.length), 2),
    scriptFrame: round(
      ((m1.ScriptDuration - m0.ScriptDuration) * 1000) / Math.max(1, c.frames.length),
      2,
    ),
    draws: round(c.draws / s),
    texUploads: round(c.texUploads / s),
    uploadsKB: round(c.texBytes / 1024 / s),
    buffersKB: round(c.bufBytes / 1024 / s),
    shaders: c.shaders,
    draws2d: round(c.draws2d / s),
    reads2d: round(c.reads2d / s),
    canvasKpx: round(end.px / 1000),
    nodes: end.nodes,
    heapMB: round(m1.JSHeapUsedSize / 2 ** 20),
  };
}

/** The functions with the most time of their own. */
async function profile(cdp: CDPSession, o: Args, title: string) {
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
  await cdp.send('Profiler.start');
  await sleep(o.seconds * 1000);
  const { profile: p } = await cdp.send('Profiler.stop');
  const self = new Map<string, number>();
  const name = new Map(
    p.nodes.map((n) => {
      const f = n.callFrame;
      const file = f.url.split('/').pop()!.split('?')[0];
      return [n.id, `${f.functionName || '(anonymous)'}  ${file}:${f.lineNumber + 1}`];
    }),
  );
  let total = 0;
  p.samples!.forEach((id, i) => {
    const dt = p.timeDeltas![i];
    total += dt;
    const k = name.get(id)!;
    self.set(k, (self.get(k) ?? 0) + dt);
  });
  console.log(`\n${title}: own time, ms per second`);
  for (const [k, us] of [...self].sort((a, b) => b[1] - a[1]).slice(0, 45)) {
    if (k.startsWith('(idle)') || k.startsWith('(root)')) continue;
    console.log(`  ${(us / (total / 1000)).toFixed(2).padStart(8)}  ${k}`);
  }
}

// ------------------------------------------------------------------ one game

const SLOTS = ['hat', 'glasses', 'outfit', 'pants', 'boots', 'cape', 'arms', 'hair'];

/** Colours, bodies and shop items for the bots: people don't all look alike, and alike is cheaper. */
async function dress(srv: TestServer, phones: { cookie: string }[]) {
  for (const [i, { cookie }] of phones.entries()) {
    const color = PALETTE[(i * 3) % PALETTE.length];
    const gender = ['male', 'female', null][i % 3];
    await req('PATCH', `${srv.P}/api/profile`, { cookie, body: { color, gender } });
    const { items } = (await req('GET', `${srv.P}/api/shop`, { cookie })).json as {
      items: { id: string; slot: string }[];
    };
    for (const [j, slot] of SLOTS.entries()) {
      if ((i + j) % 3 === 2) continue;
      const list = items.filter((x) => x.slot === slot);
      const { id } = list[(i * 7 + j) % list.length];
      await req('POST', `${srv.P}/api/shop/buy`, { cookie, body: { id } });
      await req('POST', `${srv.P}/api/profile/equip`, { cookie, body: { slot, id } });
    }
  }
}

const INTROS = new Set(['intro', 'calib', 'roles']);
/** the game itself: "Weiter" would end it in the middle of the measurement */
const PLAYING = new Set(['play', 'race', 'field', 'course', 'lane']);

async function run(game: string, o: Args, srv: TestServer, browser: Browser | null) {
  const def = allGames.get(game);
  if (!def) throw new Error(`no game "${game}"`);
  const n = Math.max(def.minPlayers, Math.min(o.players, def.maxPlayers));
  const { host, phones, room } = await setupTable(
    srv,
    Array.from({ length: n }, (_, i) => `${game} ${i + 1}`),
  );
  const stops: (() => unknown)[] = [];
  // what one TV and one phone get
  const net = { tv: 0, tvN: 0, phone: 0, phoneN: 0 };
  let view: Msg = null;
  let changed = Date.now();
  let sig = '';
  host.ws.on('message', (d) => {
    host.msgs.length = 0;
    const raw = String(d);
    net.tv += raw.length;
    net.tvN++;
    if (!raw.startsWith('{"t":"view"')) return;
    view = JSON.parse(raw).view;
    const s = JSON.stringify([view?.screen, view?.data?.screen, view?.data?.key]);
    if (s !== sig) changed = Date.now();
    sig = s;
  });
  await dress(srv, phones);
  phones.forEach((ph) => {
    // a phone's motion sensors work
    ph.ws.send({ t: 'caps', motion: 'ok' });
    const brain = createBotBrain({
      speed: 0.6,
      send: (m) => ph.ws.ws.readyState === 1 && ph.ws.send({ t: 'game', ...m }),
    });
    ph.ws.ws.on('message', (d) => {
      ph.ws.msgs.length = 0;
      const raw = String(d);
      net.phone += raw.length;
      net.phoneN++;
      brain.onMessage(JSON.parse(raw));
    });
    stops.push(() => brain.stop());
  });

  const pages: { name: 'tv' | 'phone'; page: Page; cdp: CDPSession }[] = [];
  const errors: string[] = [];
  const openPage = async (
    name: 'tv' | 'phone',
    ctx: BrowserContext,
    cookie: string,
    url: string,
  ) => {
    const [k, value] = cookie.split('=');
    await ctx.addCookies([{ name: k, value, url: srv.P }]);
    await ctx.addInitScript(instrument);
    // Vollgas: nobody touches this phone, its kart accelerates by itself
    await ctx.addInitScript(() => localStorage.setItem('kart.car', '{"autoGas":true}'));
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
    await page.goto(srv.P + url);
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Performance.enable');
    pages.push({ name, page, cdp });
    stops.push(() => ctx.close());
  };
  if (browser && o.tv)
    await openPage(
      'tv',
      await browser.newContext({ viewport: { width: o.size[0], height: o.size[1] } }),
      (await hostCookie(srv)).cookie,
      `/tv/${room.code}`,
    );
  // the page of a bot: it shows what the phone shows, the bot plays
  if (browser && o.phone)
    await openPage(
      'phone',
      await browser.newContext({
        viewport: { width: 412, height: 915 },
        hasTouch: true,
        isMobile: true,
        deviceScaleFactor: 2,
      }),
      phones[0].cookie,
      `/${room.code}`,
    );
  try {
    host.send({
      t: 'start',
      gameId: game,
      settings: { ...(SETTINGS[game] ?? DEMO_SETTINGS[game] ?? {}), ...o.set },
    });
    // "Weiter" on screens that just wait
    const press = setInterval(() => {
      const wait = INTROS.has(view?.data?.screen) ? 1500 : 6000;
      if (Date.now() - changed < wait || PLAYING.has(view?.data?.screen)) return;
      changed = Date.now();
      host.send({ t: view?.screen === 'game' ? 'next' : 'again' });
    }, 250);
    stops.push(() => clearInterval(press));
    const t0 = Date.now();
    while (
      view?.screen !== 'game' ||
      INTROS.has(view.data?.screen) ||
      Date.now() - changed < o.warm * 1000
    ) {
      if (Date.now() - t0 > 40_000) break;
      await sleep(100);
    }
    const phone = pages.find((p) => p.name === 'phone');
    if (phone && (await phone.page.locator('.pp-landscape-gate').first().isVisible()))
      await phone.page.setViewportSize({ width: 915, height: 412 });

    const screen = String(view?.data?.screen ?? view?.screen);
    const res: Result = {
      game,
      players: n,
      screen,
      server: { cpu: 0, tvKB: 0, tvMsgs: 0, phoneKB: 0, phoneMsgs: 0 },
    };
    const start = { ...net, cpu: cpuMs(srv.pid), t: performance.now() };
    if (o.profile) for (const p of pages) await profile(p.cdp, o, `${game} ${p.name}`);
    else if (!pages.length) await sleep(o.seconds * 1000);
    else {
      const b = await browser!.newBrowserCDPSession();
      // one after the other: the GPU process is shared
      for (const p of pages) {
        await p.page.bringToFront();
        res[p.name] = await measure(p.page, p.cdp, b, o);
      }
      await b.detach();
    }
    const s = (performance.now() - start.t) / 1000;
    // the server also answers this script's own host socket: one more TV than in a living room
    res.server = {
      cpu: round((cpuMs(srv.pid) - start.cpu) / s),
      tvKB: round((net.tv - start.tv) / 1024 / s),
      tvMsgs: round((net.tvN - start.tvN) / s),
      phoneKB: round((net.phone - start.phone) / 1024 / s / n),
      phoneMsgs: round((net.phoneN - start.phoneN) / s / n),
    };
    const shots = process.env.PERF_SHOTS;
    if (shots) {
      fs.mkdirSync(shots, { recursive: true });
      for (const p of pages)
        await p.page.screenshot({ path: path.join(shots, `${game}-${p.name}.png`) });
    }
    if (errors.length) console.error(`${game}: ${[...new Set(errors)].join('\n  ')}`);
    return res;
  } finally {
    host.send({ t: 'closeLobby' });
    for (const stop of stops) await stop();
    for (const p of phones) p.ws.close();
    host.close();
  }
}

// ------------------------------------------------------------------ output

const PAGE_COLS: [keyof PageNumbers, string][] = [
  ['fps', 'fps'],
  ['fpsSlow', 'fps slow'],
  ['p95Slow', 'p95 ms slow'],
  ['main', 'main ms/s'],
  ['script', 'script'],
  ['style', 'style'],
  ['layout', 'layout'],
  ['gpu', 'gpu ms/s'],
  ['gpuFrame', 'gpu ms/frame'],
  ['scriptFrame', 'script ms/frame'],
  ['draws', 'GL draws/s'],
  ['texUploads', 'tex/s'],
  ['uploadsKB', 'tex KB/s'],
  ['buffersKB', 'buf KB/s'],
  ['shaders', 'shaders'],
  ['draws2d', '2D/s'],
  ['reads2d', 'reads/s'],
  ['canvasKpx', 'canvas kpx'],
  ['nodes', 'DOM'],
  ['heapMB', 'heap MB'],
];
const SERVER_COLS: [keyof Result['server'], string][] = [
  ['cpu', 'cpu ms/s'],
  ['tvKB', 'TV KB/s'],
  ['tvMsgs', 'TV msg/s'],
  ['phoneKB', 'phone KB/s'],
  ['phoneMsgs', 'phone msg/s'],
];

function table(head: string[], rows: (string | number)[][]) {
  const w = head.map((h, i) => Math.max(h.length, ...rows.map((r) => String(r[i]).length)));
  const line = (r: (string | number)[]) =>
    `| ${r.map((c, i) => (i ? String(c).padStart(w[i]) : String(c).padEnd(w[i]))).join(' | ')} |`;
  console.log(line(head));
  console.log(`| ${w.map((n, i) => (i ? `${'-'.repeat(n - 1)}:` : '-'.repeat(n))).join(' | ')} |`);
  for (const r of rows) console.log(line(r));
}

function print(results: Result[]) {
  for (const side of ['tv', 'phone'] as const) {
    const rows = results.filter((r) => r[side]);
    if (!rows.length) continue;
    console.log(`\n${side === 'tv' ? 'TV' : 'Phone'}`);
    table(
      ['game', ...PAGE_COLS.map((c) => c[1])],
      rows.map((r) => [`${r.game} (${r.players})`, ...PAGE_COLS.map((c) => r[side]![c[0]])]),
    );
  }
  console.log('\nServer');
  table(
    ['game', ...SERVER_COLS.map((c) => c[1])],
    results.map((r) => [`${r.game} (${r.players})`, ...SERVER_COLS.map((c) => r.server[c[0]])]),
  );
}

function compare(a: Result[], b: Result[]) {
  const cell = (x?: number, y?: number) =>
    x === undefined || y === undefined
      ? '–'
      : `${x} → ${y}${x ? ` (${y >= x ? '+' : '−'}${Math.abs(Math.round((y / x - 1) * 100))} %)` : ''}`;
  const pairs = b.flatMap((y) => {
    const x = a.find((r) => r.game === y.game && r.players === y.players);
    return x ? [[x, y] as const] : [];
  });
  const cols: (keyof PageNumbers)[] = [
    'fpsSlow',
    'main',
    'scriptFrame',
    'gpuFrame',
    'draws',
    'uploadsKB',
    'buffersKB',
    'draws2d',
  ];
  for (const side of ['tv', 'phone'] as const) {
    const rows = pairs.filter(([x, y]) => x[side] && y[side]);
    if (!rows.length) continue;
    console.log(`\n${side === 'tv' ? 'TV' : 'Phone'}\n`);
    table(
      ['game', ...cols.map((c) => PAGE_COLS.find((p) => p[0] === c)![1])],
      rows.map(([x, y]) => [x.game, ...cols.map((c) => cell(x[side]![c], y[side]![c]))]),
    );
  }
  console.log('\nServer\n');
  table(
    ['game', 'cpu ms/s', 'TV KB/s', 'phone KB/s'],
    pairs.map(([x, y]) => [
      x.game,
      ...(['cpu', 'tvKB', 'phoneKB'] as const).map((c) => cell(x.server[c], y.server[c])),
    ]),
  );
}

// ------------------------------------------------------------------ main

const argv = process.argv.slice(2);
if (argv[0] === '--compare') {
  const read = (f: string) => JSON.parse(fs.readFileSync(f, 'utf8')) as Result[];
  compare(read(argv[1]), read(argv[2]));
} else {
  const o = parseArgs(argv);
  if (!o.games.length) {
    console.error('Usage: node scripts/perf.ts <game …|--all> [--phone] [--players 8] …');
    process.exit(1);
  }
  const executablePath = findChromium();
  const wantBrowser = o.tv || o.phone;
  if (wantBrowser && !executablePath) throw new Error('no Chromium found (set CHROMIUM_PATH)');
  const srv = await startServer({
    env: { START_GOLD: '1000000', BETA_GAMES: '1', AUTH_LIMIT: '100000', PROFILE_LIMIT: '100000' },
  });
  const browser = wantBrowser
    ? await chromium.launch({
        executablePath,
        args: [
          ...(o.hw
            ? ['--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu']
            : ['--use-gl=swiftshader', '--enable-unsafe-swiftshader']),
          '--autoplay-policy=no-user-gesture-required',
        ],
      })
    : null;
  const results: Result[] = [];
  const save = () => {
    if (!o.out) return;
    fs.mkdirSync(path.dirname(o.out), { recursive: true });
    fs.writeFileSync(o.out, JSON.stringify(results, null, 1));
  };
  try {
    for (const game of o.games) {
      try {
        const r = await run(game, o, srv, browser);
        results.push(r);
        console.error(`${game}: measured on "${r.screen}"`);
        save();
      } catch (e) {
        console.error(`${game}: ${(e as Error).message}`);
      }
    }
  } finally {
    await browser?.close();
    await srv.stop();
  }
  if (!o.profile) print(results);
  process.exit(0);
}
