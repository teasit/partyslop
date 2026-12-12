// Screenshots of TV and phone screens from the preview page (/preview.html, sample data instead of a game).
// Needs a built client (dist/web, node scripts/build-web.ts) and Chromium – easiest through the wrapper, which brings both:
//
//   scripts/shoot.sh poker                                   every poker fixture, 1920x1080
//   scripts/shoot.sh poker --fixture bet,long-hints --players 3,8 --size 1920x1080,1440x1080
//   scripts/shoot.sh --all --size 16:9,4:3                   every game with fixtures
//   scripts/shoot.sh poker --url http://host:8080            an already running server
//   scripts/shoot.sh poker --phone                           the phone fixtures, 390x844
//   scripts/shoot.sh --all --phone --size phone,phone-s      … also on a small phone (360x640)
//   scripts/shoot.sh poker --still --out /tmp/a              frozen clock, no CSS animations:
//                                                            the same pixels on every run
//
// Writes shots/<game>/<fixture>-p<players>-<w>x<h>.png (phone: phone-<fixture>-…), prints one line
// per shot and exits with 1 if a page threw (errors are printed). Sizes: WxH or 16:9 / 4:3 / 21:9 /
// 1:1 (1080 px high), phone (390x844) / phone-s (360x640).
import fs from 'node:fs';
import path from 'node:path';
import { chromium, type Browser } from 'playwright-core';
import { ROOT, startServer, type TestServer } from '../test/helpers.ts';

const ASPECTS: Record<string, [number, number]> = {
  '16:9': [1920, 1080],
  '4:3': [1440, 1080],
  '21:9': [2520, 1080],
  '1:1': [1080, 1080],
  '16:10': [1728, 1080],
  phone: [390, 844],
  'phone-s': [360, 640],
};

function parseArgs(argv: string[]) {
  const o = {
    games: [] as string[],
    all: false,
    fixtures: null as string[] | null,
    players: null as number[] | null,
    sizes: null as [number, number][] | null,
    phone: false,
    still: false,
    out: path.join(ROOT, 'shots'),
    url: null as string | null,
  };
  const list = (v: string | undefined) =>
    (v || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--all') o.all = true;
    else if (a === '--fixture') o.fixtures = list(argv[++i]);
    else if (a === '--players') o.players = list(argv[++i]).map(Number);
    else if (a === '--size')
      o.sizes = list(argv[++i]).map(
        (s) => ASPECTS[s] || (s.split('x').map(Number) as [number, number]),
      );
    else if (a === '--out') o.out = path.resolve(argv[++i]);
    else if (a === '--phone') o.phone = true;
    else if (a === '--still') o.still = true;
    else if (a === '--url') o.url = argv[++i].replace(/\/$/, '');
    else if (a === '-h' || a === '--help') {
      console.log(
        fs
          .readFileSync(new URL(import.meta.url), 'utf8')
          .split('\n')
          .filter((l) => l.startsWith('//'))
          .map((l) => l.slice(3))
          .join('\n'),
      );
      process.exit(0);
    } else if (a.startsWith('-')) throw new Error(`unknown option ${a}`);
    else o.games.push(a);
  }
  const sizes = o.sizes ?? [o.phone ? ASPECTS.phone : ASPECTS['16:9']];
  if (sizes.some(([w, h]) => !(w > 0 && h > 0)))
    throw new Error('--size: WxH or 16:9, 4:3, 21:9, 16:10, 1:1, phone, phone-s');
  if (!o.all && !o.games.length)
    throw new Error('which game? e.g. "poker", or --all (--help for more)');
  return { ...o, sizes };
}

const opts = parseArgs(process.argv.slice(2));
if (!opts.url && !fs.existsSync(path.join(ROOT, 'dist/web/manifest.json'))) {
  console.error(
    'dist/web is missing – build the client first (node scripts/build-web.ts --dev), or use scripts/shoot.sh',
  );
  process.exit(2);
}

let srv: TestServer | null = null;
let browser: Browser | null = null;
let failed = 0;
try {
  if (!opts.url) srv = await startServer();
  const base = opts.url || srv!.P;
  // WebGL games (Pixi) need a software GL in headless Chromium
  browser = await chromium.launch({
    // without the Docker wrapper: CHROMIUM_PATH=/usr/bin/chromium-browser node scripts/shoot.ts …
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'],
  });

  /** Opens a preview URL, waits until it is ready; returns the page's errors (and console errors). */
  async function open(url: string, [w, h]: [number, number]) {
    const page = await browser!.newPage({ viewport: { width: w, height: h } });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()}`);
    });
    await page.goto(`${base}/preview.html${url}`);
    await page
      .waitForSelector('html[data-preview]', { timeout: 15000 })
      .catch(() => errors.push('timeout: the preview never got ready'));
    return { page, errors };
  }

  // what is there to shoot: the index page lists the games and their fixtures
  const idx = await open('', opts.sizes[0]);
  type GameList = Record<
    string,
    { id: string; side: 'tv' | 'phone'; title: string; players: number; min: number; max: number }[]
  >;
  const listed: GameList =
    (await idx.page.evaluate(() => (globalThis as { __previewGames?: GameList }).__previewGames)) ||
    {};
  await idx.page.close();
  // the TV's or the phone's fixtures
  const side = opts.phone ? 'phone' : 'tv';
  const games: GameList = Object.fromEntries(
    Object.entries(listed)
      .map(([id, list]) => [id, list.filter((f) => f.side === side)] as const)
      .filter(([, list]) => list.length),
  );
  const ids = opts.all ? Object.keys(games) : opts.games;
  for (const id of ids)
    if (!games[id])
      throw new Error(
        `no ${side} fixtures for "${id}" (have: ${Object.keys(games).join(', ') || 'none'})`,
      );

  const jobs: { url: string; size: [number, number]; file: string }[] = [];
  for (const id of ids) {
    const dir = path.join(opts.out, id);
    fs.mkdirSync(dir, { recursive: true });
    if (opts.fixtures)
      for (const f of opts.fixtures)
        if (!games[id].some((x) => x.id === f))
          throw new Error(
            `${id} has no fixture "${f}" (has: ${games[id].map((x) => x.id).join(', ')})`,
          );
    for (const f of games[id].filter((x) => !opts.fixtures || opts.fixtures.includes(x.id))) {
      for (const n of (opts.players || [f.players]).filter((k) => k >= f.min && k <= f.max)) {
        for (const size of opts.sizes)
          jobs.push({
            url: `?game=${id}&${opts.phone ? 'phone' : 'fixture'}=${f.id}&players=${n}${opts.still ? '&still' : ''}`,
            size,
            file: path.join(
              dir,
              `${opts.phone ? 'phone-' : ''}${f.id}-p${n}-${size[0]}x${size[1]}.png`,
            ),
          });
      }
    }
  }

  // a few pages at once: most of a shot is waiting for the screen to settle (chips landing) –
  // --still: one after the other (pages rendering side by side now and then differ by a pixel)
  const results: string[] = new Array(jobs.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(opts.still ? 1 : 4, jobs.length) }, async () => {
      while (next < jobs.length) {
        const i = next++;
        const { url, size, file } = jobs[i];
        const { page, errors } = await open(url, size);
        await page.screenshot({ path: file });
        await page.close();
        results[i] = [
          `${errors.length ? 'ERR' : 'ok '} ${path.relative(process.cwd(), file)}`,
          ...errors.map((e) => `    ${e}`),
        ].join('\n');
        if (errors.length) failed++;
      }
    }),
  );
  console.log(results.join('\n'));
} finally {
  await browser?.close();
  await srv?.stop();
}
if (failed) console.log(`${failed} screen(s) with errors`);
process.exit(failed ? 1 : 0);
