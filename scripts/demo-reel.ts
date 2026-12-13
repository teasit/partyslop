// A looping promo clip for social media – a GIF, an MP4 for YouTube & co. and an animated SVG –
// cut from the demo mode (server/demo.ts): bots play each game, headless Chromium records the TV
// screen, and the busiest stretch of every recording becomes a 3.6 s clip with the game's name. The
// PARTY📺SLOP wordmark with the slogan closes the loop for 4 seconds (22 s with the default games).
//
// The SVG is the master: every clip, label and transition is SMIL on one clock, so the GIF and
// the MP4 are made by stopping that clock at each frame (setCurrentTime) and taking a screenshot.
//
//   node scripts/demo-reel.ts                          the default games (DEFAULT_GAMES), German
//   node scripts/demo-reel.ts poker draw geo memory    these games, in this order (3.6 s each)
//   node scripts/demo-reel.ts --at draw=21.5,poker=40  start a clip at this second of its recording
//   node scripts/demo-reel.ts --speed 1.5,poker=2      faster than real time (all games, one game)
//   node scripts/demo-reel.ts --lang en …              English: only games without built-in content
//   node scripts/demo-reel.ts --fresh                  record again (recordings are cached)
//   node scripts/demo-reel.ts --mp4                    also an MP4 (H.264, 30 frames/s – YouTube)
//   node scripts/demo-reel.ts --gif-width 640          a smaller GIF (default 800 px, --gif-fps 20)
//   node scripts/demo-reel.ts --record-only --all      just record every demo game (to compare them)
//
// Writes shots/reel/: partyslop-reel.gif (looping forever), partyslop-reel.svg, sheet.png (the reel
// every half second), picks.json (the clips and the command line that repeats them),
// rec/<lang>/<game>/ (the recording, and sheet.jpg: a frame every 2 s with the clip framed) and with
// --mp4 partyslop-reel.mp4. Needs Chromium (CHROMIUM=… if it isn't chromium/chromium-browser/
// google-chrome on PATH) and ffmpeg. How to use it: .claude/skills/demo-reel/SKILL.md
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { chromium, type Browser } from 'playwright-core';
import { startServer } from '../test/helpers.ts';
import { DEMO_SETTINGS } from '../server/demo.ts';
import { enabledGames } from '../server/games/index.ts';
import { tvFavicon, tvFrame, tvRects, TV_FPS } from '../shared/tvbuddy.ts';
import {
  C,
  ROOT,
  FONT,
  SPACING,
  GAP,
  TV,
  TAGLINE_HL,
  wordW,
  esc,
  fontFace,
} from './social-preview.ts';

const REEL = path.join(ROOT, 'shots/reel');
const W = 1280,
  H = 720;
/** Seconds per game's clip, and of the end card (wordmark + slogan) after the clips. */
const CLIP = 3.6,
  END = 4;
/** Length of the loop in seconds: games × CLIP + END – set in main before anything is built. */
let LOOP = 0;
/** Recording: frames per second kept, and how long a demo is recorded at most. */
const REC_FPS = 15,
  REC_SECONDS = 55;
/** Stable games that look different from each other and show something happening within seconds. */
const DEFAULT_GAMES = ['poker', 'draw', 'geo', 'memory', 'durak'];
/** Second half of the slogan (after app.tagline), in cyan – as in the social preview. */
const HIGHLIGHT: Record<string, string> = { de: 'Handys sind die Controller', en: TAGLINE_HL };
/** TV screens (without the phase) that are never part of a clip: the rules, loading, the demo's podium. */
const SKIPPED = new Set(['intro', 'loading', 'podium', 'stats']);
const URL_TEXT = 'github.com/teasit/partyslop';
/** The clips play scaled to 7/8 in a frame at the top; the band below holds the game's name. */
const SCALE = 0.875,
  FW = W * SCALE,
  FH = H * SCALE,
  FX = (W - FW) / 2,
  FY = 14;

// ------------------------------------------------------------------ options
function parseArgs(argv: string[]) {
  const o = {
    games: [] as string[],
    all: false,
    lang: 'de',
    at: new Map<string, number>(),
    speed: new Map<string, number>(),
    defaultSpeed: 1,
    fps: 10,
    quality: 80,
    gif: true,
    gifWidth: 800,
    gifFps: 20,
    fresh: false,
    mp4: false,
    recordOnly: false,
    jobs: 3,
  };
  const pairs = (v: string | undefined, flag: string) =>
    (v || '')
      .split(',')
      .filter(Boolean)
      .map((s) => {
        const [k, x] = s.includes('=') ? s.split('=') : ['', s];
        if (!Number.isFinite(Number(x))) throw new Error(`${flag}: "${s}" is not game=number`);
        return [k.trim(), Number(x)] as const;
      });
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--lang') o.lang = argv[++i];
    else if (a === '--at') for (const [k, x] of pairs(argv[++i], a)) o.at.set(k, x);
    else if (a === '--speed')
      for (const [k, x] of pairs(argv[++i], a)) k ? o.speed.set(k, x) : (o.defaultSpeed = x);
    else if (a === '--fps') o.fps = Number(argv[++i]);
    else if (a === '--quality') o.quality = Number(argv[++i]);
    else if (a === '--jobs') o.jobs = Math.max(1, Number(argv[++i]));
    else if (a === '--fresh') o.fresh = true;
    else if (a === '--mp4') o.mp4 = true;
    else if (a === '--no-gif') o.gif = false;
    else if (a === '--gif-width') o.gifWidth = Number(argv[++i]);
    else if (a === '--gif-fps') o.gifFps = Number(argv[++i]);
    else if (a === '--record-only') o.recordOnly = true;
    else if (a === '--all') o.all = true;
    else if (a === '-h' || a === '--help') {
      // the comment block at the top of this file, up to the first line of code
      const lines = fs.readFileSync(new URL(import.meta.url), 'utf8').split('\n');
      const end = lines.findIndex((l) => !l.startsWith('//'));
      console.log(
        lines
          .slice(0, end)
          .map((l) => l.slice(3))
          .join('\n'),
      );
      process.exit(0);
    } else if (a.startsWith('-')) throw new Error(`unknown option ${a} (--help)`);
    else o.games.push(a);
  }
  const demoable = [...enabledGames(true).keys()].filter((id) => DEMO_SETTINGS[id]);
  if (o.all) o.games = demoable;
  if (!o.games.length) o.games = DEFAULT_GAMES;
  for (const g of o.games)
    if (!demoable.includes(g))
      throw new Error(`"${g}" has no demo (games with one: ${demoable.join(', ')})`);
  if (!fs.existsSync(path.join(ROOT, `i18n/${o.lang}.json`)))
    throw new Error(`--lang ${o.lang}: there is no i18n/${o.lang}.json`);
  return o;
}

function chromiumPath(): string | undefined {
  const env = process.env.CHROMIUM || process.env.CHROMIUM_PATH;
  if (env) return env;
  for (const b of ['chromium', 'chromium-browser', 'google-chrome']) {
    try {
      return execFileSync('which', [b], { encoding: 'utf8', stdio: 'pipe' }).trim();
    } catch {
      /* next */
    }
  }
  return undefined; // Playwright's own browser (the Docker image of scripts/shoot.sh)
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const rel = (f: string) => path.relative(process.cwd(), f);

// ------------------------------------------------------------------ recording
interface Recording {
  game: string;
  lang: string;
  /** seconds since the demo started (the 'demo' message): files in the same folder */
  frames: { file: string; t: number }[];
  /**
   * what the TV showed from when on: the game's screen and phase if it has one ('intro',
   * 'turn:draw' …), 'podium' or 'loading'
   */
  screens: { t: number; screen: string }[];
  duration: number;
  end: string;
  errors: string[];
}

const recDir = (lang: string, game: string) => path.join(REEL, 'rec', lang, game);

function loadRecording(lang: string, game: string): Recording | null {
  try {
    return JSON.parse(fs.readFileSync(path.join(recDir(lang, game), 'meta.json'), 'utf8'));
  } catch {
    return null;
  }
}

/** Watches /demo.html?game=… until the demo ends (or REC_SECONDS), keeping REC_FPS frames a second. */
async function record(browser: Browser, base: string, lang: string, game: string) {
  const dir = recDir(lang, game);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const screens: { t: number; screen: string }[] = [];
  let t0 = 0;
  let end = '';
  let ended: () => void = () => {};
  const over = new Promise<void>((r) => (ended = r));
  page.on('websocket', (ws) =>
    ws.on('framereceived', ({ payload }) => {
      let m: {
        t?: string;
        reason?: string;
        key?: string;
        view?: { screen?: string; data?: { screen?: string; phase?: string } };
      };
      try {
        m = JSON.parse(String(payload));
      } catch {
        return;
      }
      const now = Date.now() / 1000;
      if (m.t === 'demo') t0 = now;
      else if (m.t === 'error') errors.push(`server: ${m.key}`);
      else if (m.t === 'view' && m.view) {
        const v = m.view;
        const d = v.data;
        const screen =
          v.screen === 'game'
            ? `${d?.screen ?? 'game'}${d?.phase ? `:${d.phase}` : ''}`
            : v.screen && v.screen !== 'lobby'
              ? v.screen
              : 'loading';
        if (screens.at(-1)?.screen !== screen) screens.push({ t: now, screen });
      } else if (m.t === 'demoEnd') {
        end = m.reason || '?';
        ended();
      }
    }),
  );

  // the screencast sends a frame for every repaint: keep the newest one every 1/REC_FPS s
  const cdp = await page.context().newCDPSession(page);
  const frames: { file: string; t: number }[] = [];
  let pending: { buf: Buffer; t: number } | null = null;
  let lastT = -Infinity;
  let lastBuf: Buffer | null = null;
  let timer: NodeJS.Timeout | null = null;
  const flush = () => {
    timer = null;
    if (!pending) return;
    const { buf, t } = pending;
    pending = null;
    if (lastBuf?.equals(buf)) return;
    const file = `${String(frames.length).padStart(5, '0')}.jpg`;
    fs.writeFileSync(path.join(dir, file), buf);
    frames.push({ file, t });
    lastT = t;
    lastBuf = buf;
  };
  cdp.on('Page.screencastFrame', (f) => {
    cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
    const t = f.metadata.timestamp ?? Date.now() / 1000;
    pending = { buf: Buffer.from(f.data, 'base64'), t };
    timer ??= setTimeout(flush, Math.max(0, (lastT + 1 / REC_FPS - t) * 1000));
  });

  await page.goto(`${base}/demo.html?game=${encodeURIComponent(game)}`);
  // the banner (DEMO, name, seconds left) is replaced by the reel's own label
  await page.addStyleTag({ content: '.demo-banner { display: none !important; }' });
  await cdp.send('Page.startScreencast', {
    format: 'jpeg',
    quality: 85,
    maxWidth: W,
    maxHeight: H,
  });
  await Promise.race([over, sleep(REC_SECONDS * 1000)]);
  await cdp.send('Page.stopScreencast').catch(() => {});
  if (timer) clearTimeout(timer);
  flush();
  await page.close();

  t0 ||= frames[0]?.t ?? 0;
  const r3 = (t: number) => Math.round((t - t0) * 1000) / 1000;
  const rec: Recording = {
    game,
    lang,
    frames: frames.map((f) => ({ file: f.file, t: r3(f.t) })),
    screens: screens.map((s) => ({ t: r3(s.t), screen: s.screen })),
    duration: frames.length ? r3(frames.at(-1)!.t) : 0,
    end: end || 'time',
    errors,
  };
  fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify(rec, null, 1));
  return rec;
}

/** Records the games that aren't cached yet, `jobs` at a time – every job runs its own server. */
async function recordAll(browser: Browser, lang: string, games: string[], jobs: number) {
  execFileSync(process.execPath, ['scripts/build-web.ts', '--dev'], { cwd: ROOT, stdio: 'pipe' });
  const queue = [...games];
  await Promise.all(
    Array.from({ length: Math.min(jobs, queue.length) }, async () => {
      // DEMO_STARTS: every job starts all its demos from the same IP within a minute or two
      const srv = await startServer({
        env: { GAME_LANG: lang, DEMO_SECONDS: String(REC_SECONDS + 5), DEMO_STARTS: '1000' },
      });
      try {
        for (let g = queue.shift(); g; g = queue.shift()) {
          const t = Date.now();
          const rec = await record(browser, srv.P, lang, g);
          console.log(
            `recorded ${g}: ${rec.frames.length} frames, ${rec.duration.toFixed(1)} s (${rec.end}) in ${((Date.now() - t) / 1000).toFixed(0)} s`,
          );
          for (const e of rec.errors) console.log(`    ${e}`);
        }
      } finally {
        await srv.stop();
      }
    }),
  );
}

// ------------------------------------------------------------------ picking the clips
/** The index of the frame on screen at second t of the recording. */
function frameAt(rec: Recording, t: number): number {
  let lo = 0,
    hi = rec.frames.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (rec.frames[mid].t <= t) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

function screenAt(rec: Recording, t: number): string {
  let s = 'loading';
  for (const x of rec.screens) if (x.t <= t) s = x.screen;
  return s;
}

/** A frame as a 160×90 RGB thumbnail, and how colourful it is (Hasler & Süsstrunk, ~0–100). */
const thumbs = new Map<string, Promise<{ px: Uint8Array; colour: number }>>();
function thumb(file: string) {
  let t = thumbs.get(file);
  if (!t) {
    t = sharp(file)
      .resize(160, 90, { fit: 'fill' })
      .removeAlpha()
      .raw()
      .toBuffer()
      .then((b) => {
        const px = new Uint8Array(b);
        let srg = 0,
          syb = 0,
          srg2 = 0,
          syb2 = 0;
        const n = px.length / 3;
        for (let i = 0; i < px.length; i += 3) {
          const rg = px[i] - px[i + 1],
            yb = (px[i] + px[i + 1]) / 2 - px[i + 2];
          srg += rg;
          syb += yb;
          srg2 += rg * rg;
          syb2 += yb * yb;
        }
        const mrg = srg / n,
          myb = syb / n;
        const colour =
          Math.sqrt(srg2 / n - mrg * mrg + syb2 / n - myb * myb) +
          0.3 * Math.sqrt(mrg * mrg + myb * myb);
        return { px, colour };
      });
    thumbs.set(file, t);
  }
  return t;
}

/** Share of pixels that changed visibly between two thumbnails. */
function change(a: Uint8Array, b: Uint8Array): number {
  let n = 0;
  for (let i = 0; i < a.length; i += 3)
    if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 30)
      n++;
  return n / (a.length / 3);
}

/** Weight of colourfulness against motion: steers away from grey scoreboards and empty canvases. */
const COLOUR = 0.1;

interface Pick {
  game: string;
  /** second of the recording the clip starts at, and how fast it plays */
  at: number;
  speed: number;
  /** motion score (higher = more happens; only for comparing) */
  score: number;
  /** the recording's frame for each of the clip's frames */
  frames: number[];
}

/**
 * The clip of a game: from `at` if given, otherwise the stretch with the most going on – every
 * frame scored by the share of pixels that changed (square root, capped: steady motion counts more
 * than one big cut), plus a little for colour (COLOUR). SKIPPED screens are left out, and a stretch
 * that stays on one screen (the drawing, not the drawing and the scores after it) wins if there is one.
 */
async function pick(
  rec: Recording,
  seconds: number,
  fps: number,
  speed: number,
  at: number | undefined,
): Promise<Pick> {
  const dir = recDir(rec.lang, rec.game);
  const step = speed / fps;
  const n = Math.round(seconds * fps);
  const steps = Math.floor(rec.duration / step);
  if (steps < n) throw new Error(`${rec.game}: the recording is too short (${rec.duration} s)`);
  const idx = Array.from({ length: steps + 1 }, (_, k) => frameAt(rec, k * step));
  const frame = (k: number) => thumb(path.join(dir, rec.frames[idx[k]].file));
  const score = async (k0: number) => {
    let s = 0;
    for (let k = k0; k < k0 + n; k++) {
      const b = await frame(k);
      s += (COLOUR * b.colour) / 100;
      if (k > k0 && idx[k] !== idx[k - 1])
        s += Math.sqrt(Math.min(change((await frame(k - 1)).px, b.px), 0.1));
    }
    return s;
  };
  let best = { k0: -1, s: -1 };
  if (at !== undefined) {
    const k0 = Math.min(Math.round(at / step), steps - n + 1);
    best = { k0, s: await score(k0) };
  } else {
    const screens = idx.map((_, k) => screenAt(rec, k * step));
    for (const oneScreen of [true, false]) {
      for (let k0 = 0; k0 + n - 1 <= steps; k0++) {
        let ok = true;
        for (let k = k0; k < k0 + n && ok; k++)
          ok = !SKIPPED.has(screens[k].split(':')[0]) && (!oneScreen || screens[k] === screens[k0]);
        if (!ok) continue;
        const s = await score(k0);
        if (s > best.s) best = { k0, s };
      }
      if (best.k0 >= 0) break;
    }
    if (best.k0 < 0) throw new Error(`${rec.game}: no ${seconds} s without intro in the recording`);
  }
  return {
    game: rec.game,
    at: Math.round(best.k0 * step * 100) / 100,
    speed,
    score: Math.round(best.s * 100) / 100,
    frames: idx.slice(best.k0, best.k0 + n),
  };
}

/** sheet.jpg next to a recording: a frame every 2 s with its second, the picked clip framed in yellow. */
async function recordingSheet(rec: Recording, p: Pick | null, fps = 10) {
  const dir = recDir(rec.lang, rec.game);
  const tw = 256,
    th = 144,
    cols = 7,
    pad = 4,
    lab = 20;
  const times: number[] = [];
  for (let t = 0; t <= rec.duration; t += 2) times.push(t);
  const rows = Math.ceil(times.length / cols);
  const end = p ? p.at + (p.frames.length * p.speed) / fps : -1;
  const tiles = await Promise.all(
    times.map(async (t, i) => {
      const x = (i % cols) * (tw + pad),
        y = Math.floor(i / cols) * (th + lab + pad);
      const inClip = p && t + 2 > p.at && t < end;
      const img = await sharp(path.join(dir, rec.frames[frameAt(rec, t)].file))
        .resize(tw, th, { fit: 'fill' })
        .toBuffer();
      const label = Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="${tw}" height="${lab + th}">` +
          `<text x="2" y="15" font-family="monospace" font-size="14" fill="${inClip ? C.yellow : C.muted}">${t}s ${esc(screenAt(rec, t))}</text>` +
          (inClip
            ? `<rect x="1" y="${lab + 1}" width="${tw - 2}" height="${th - 2}" fill="none" stroke="${C.yellow}" stroke-width="3"/>`
            : '') +
          `</svg>`,
      );
      return [
        { input: img, left: x, top: y + lab },
        { input: label, left: x, top: y },
      ];
    }),
  );
  await sharp({
    create: {
      width: cols * (tw + pad),
      height: rows * (th + lab + pad),
      channels: 3,
      background: C.line,
    },
  })
    .composite(tiles.flat())
    .jpeg({ quality: 80 })
    .toFile(path.join(dir, 'sheet.jpg'));
}

// ------------------------------------------------------------------ frames → images
/** Tiles of 16 px: a frame after the first only brings the tiles that changed. */
const T = 16,
  TX = W / T,
  TY = H / T;

interface Patch {
  x: number;
  y: number;
  w: number;
  h: number;
  /** second of the clip the patch shows up at */
  t: number;
  webp: Buffer;
}

async function rgb(file: string): Promise<Buffer> {
  return sharp(file).resize(W, H, { fit: 'fill' }).removeAlpha().raw().toBuffer();
}

/** Tiles in which more than one pixel changed visibly (JPEG noise stays below the threshold). */
function dirtyTiles(a: Buffer, b: Buffer): Uint8Array {
  const count = new Uint16Array(TX * TY);
  for (let y = 0; y < H; y++) {
    const row = y * W * 3,
      ty = ((y / T) | 0) * TX;
    for (let x = 0; x < W; x++) {
      const i = row + x * 3;
      if (
        Math.abs(a[i] - b[i]) > 24 ||
        Math.abs(a[i + 1] - b[i + 1]) > 24 ||
        Math.abs(a[i + 2] - b[i + 2]) > 24
      )
        count[ty + ((x / T) | 0)]++;
    }
  }
  return count.map((c) => (c > 1 ? 1 : 0)) as unknown as Uint8Array;
}

/** Rectangles (pixels) around the changed tiles: grown by a tile, touching ones merged. */
function regions(dirty: Uint8Array): { x: number; y: number; w: number; h: number }[] {
  const grown = new Uint8Array(TX * TY);
  for (let y = 0; y < TY; y++)
    for (let x = 0; x < TX; x++)
      if (dirty[y * TX + x])
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx,
              ny = y + dy;
            if (nx >= 0 && ny >= 0 && nx < TX && ny < TY) grown[ny * TX + nx] = 1;
          }
  const seen = new Uint8Array(TX * TY);
  let boxes: { x0: number; y0: number; x1: number; y1: number }[] = [];
  for (let i = 0; i < grown.length; i++) {
    if (!grown[i] || seen[i]) continue;
    const box = { x0: TX, y0: TY, x1: -1, y1: -1 };
    const stack = [i];
    seen[i] = 1;
    while (stack.length) {
      const j = stack.pop()!;
      const x = j % TX,
        y = (j / TX) | 0;
      box.x0 = Math.min(box.x0, x);
      box.y0 = Math.min(box.y0, y);
      box.x1 = Math.max(box.x1, x);
      box.y1 = Math.max(box.y1, y);
      for (const [nx, ny] of [
        [x - 1, y],
        [x + 1, y],
        [x, y - 1],
        [x, y + 1],
      ]) {
        const k = ny * TX + nx;
        if (nx >= 0 && ny >= 0 && nx < TX && ny < TY && grown[k] && !seen[k]) {
          seen[k] = 1;
          stack.push(k);
        }
      }
    }
    boxes.push(box);
  }
  // bounding boxes of separate blobs can still overlap: merge until none do
  for (let merged = true; merged;) {
    merged = false;
    const out: typeof boxes = [];
    for (const b of boxes) {
      const o = out.find((c) => b.x0 <= c.x1 && c.x0 <= b.x1 && b.y0 <= c.y1 && c.y0 <= b.y1);
      if (o) {
        Object.assign(o, {
          x0: Math.min(o.x0, b.x0),
          y0: Math.min(o.y0, b.y0),
          x1: Math.max(o.x1, b.x1),
          y1: Math.max(o.y1, b.y1),
        });
        merged = true;
      } else out.push({ ...b });
    }
    boxes = out;
  }
  return boxes.map((b) => ({
    x: b.x0 * T,
    y: b.y0 * T,
    w: (b.x1 - b.x0 + 1) * T,
    h: (b.y1 - b.y0 + 1) * T,
  }));
}

/**
 * The clip as images: the first frame whole, then per frame only the rectangles that changed
 * (compared with what is already on screen, so small changes can't add up unseen); a frame that
 * changed in more than half of its area is whole again.
 */
async function encodeClip(rec: Recording, p: Pick, fps: number, quality: number) {
  const dir = recDir(rec.lang, rec.game);
  const patches: Patch[] = [];
  let shown: Buffer | null = null;
  let prev = -1;
  const webp = (raw: Buffer, r: { x: number; y: number; w: number; h: number }) =>
    sharp(raw, { raw: { width: W, height: H, channels: 3 } })
      .extract({ left: r.x, top: r.y, width: r.w, height: r.h })
      .webp({ quality, effort: 5 })
      .toBuffer();
  for (let k = 0; k < p.frames.length; k++) {
    if (p.frames[k] === prev) continue;
    prev = p.frames[k];
    const raw = await rgb(path.join(dir, rec.frames[prev].file));
    const t = k / fps;
    if (!shown) {
      patches.push({
        x: 0,
        y: 0,
        w: W,
        h: H,
        t,
        webp: await webp(raw, { x: 0, y: 0, w: W, h: H }),
      });
      shown = Buffer.from(raw);
      continue;
    }
    const dirty = dirtyTiles(shown, raw);
    const rects = regions(dirty);
    const area = rects.reduce((s, r) => s + r.w * r.h, 0);
    if (!rects.length) continue;
    if (area > (W * H) / 2) {
      patches.push({
        x: 0,
        y: 0,
        w: W,
        h: H,
        t,
        webp: await webp(raw, { x: 0, y: 0, w: W, h: H }),
      });
      raw.copy(shown);
      continue;
    }
    for (const r of rects) {
      patches.push({ ...r, t, webp: await webp(raw, r) });
      for (let y = r.y; y < r.y + r.h; y++)
        raw.copy(shown, (y * W + r.x) * 3, (y * W + r.x) * 3, (y * W + r.x + r.w) * 3);
    }
  }
  return patches;
}

// ------------------------------------------------------------------ SVG
const kt = (t: number) => String(+(Math.min(LOOP, Math.max(0, t)) / LOOP).toFixed(6));

/**
 * A SMIL animation over the whole loop (dur = LOOP, repeating), from [second, value] points: the
 * first value holds from 0, the last one until the end. Everything in the reel runs on this one
 * clock, so the clips stay in step and SVGSVGElement.setCurrentTime() can show any moment.
 */
function anim(
  attr: string,
  points: [number, string][],
  opts: { mode?: 'discrete' | 'linear' | 'spline'; type?: string } = {},
): string {
  const mode = opts.mode ?? 'linear';
  const p = points.map(([t, v]) => [Math.min(LOOP, Math.max(0, t)), v] as [number, string]);
  if (p[0][0] > 0) p.unshift([0, p[0][1]]);
  if (mode !== 'discrete' && p.at(-1)![0] < LOOP) p.push([LOOP, p.at(-1)![1]]);
  // key times must rise: a point at the same time as its predecessor replaces it (discrete), or is
  // nudged by a millisecond
  const q: [number, string][] = [];
  for (const [t, v] of p) {
    const last = q.at(-1);
    if (last && t <= last[0]) {
      if (mode === 'discrete') last[1] = v;
      else q.push([Math.min(LOOP, last[0] + 0.001), v]);
    } else q.push([t, v]);
  }
  if (mode !== 'discrete') q[q.length - 1][0] = LOOP;
  const tag = opts.type ? 'animateTransform' : 'animate';
  const type = opts.type ? ` type="${opts.type}"` : '';
  const splines =
    mode === 'spline'
      ? ` keySplines="${Array(q.length - 1)
          .fill('.2 .8 .3 1')
          .join(';')}"`
      : '';
  return `<${tag} attributeName="${attr}"${type} dur="${LOOP}s" repeatCount="indefinite" calcMode="${mode}" keyTimes="${q.map(([t]) => kt(t)).join(';')}" values="${q.map(([, v]) => v).join(';')}"${splines}/>`;
}

/** Visible from second a to second b of the loop only. */
const during = (a: number, b: number) =>
  anim(
    'visibility',
    a <= 0
      ? [
          [0, 'visible'],
          [b, 'hidden'],
        ]
      : b >= LOOP
        ? [
            [0, 'hidden'],
            [a, 'visible'],
          ]
        : [
            [0, 'hidden'],
            [a, 'visible'],
            [b, 'hidden'],
          ],
    { mode: 'discrete' },
  );

const dataUri = (mime: string, buf: Buffer) => `data:${mime};base64,${buf.toString('base64')}`;
const gameIconUri = (id: string) => {
  const f = path.join(ROOT, `public/img/games/${id}.svg`);
  return fs.existsSync(f) ? dataUri('image/svg+xml', fs.readFileSync(f)) : null;
};

function gameTexts(id: string, lang: string): { name: string; tagline: string } {
  for (const l of [lang, 'de']) {
    const f = path.join(ROOT, `server/games/${id}/i18n/${l}.json`);
    if (fs.existsSync(f)) {
      const j = JSON.parse(fs.readFileSync(f, 'utf8'));
      if (j.name) return { name: j.name, tagline: j.tagline || '' };
    }
  }
  return { name: id, tagline: '' };
}

const ACCENT_CYCLE = [C.yellow, C.pink, C.cyan, C.orange, C.green, C.purple];

/** The small PARTY📺SLOP at the right of the band below the clips (like .wordmark, 20 px). */
const MINI = 20,
  MINI_TV = 32,
  MINI_W = 9 * (MINI + 1) + 2 * 8 + MINI_TV;

function miniWordmark(): string {
  const x0 = FX + FW - MINI_W,
    y = FY + FH + 47;
  const word = (s: string, x: number) =>
    [
      `<text class="mini mini-line" x="${x + 3}" y="${y + 3}">${s}</text>`,
      `<text class="mini mini-pink" x="${x + 2}" y="${y + 2}">${s}</text>`,
      `<text class="mini" x="${x}" y="${y}">${s}</text>`,
    ].join('');
  const tvX = x0 + 5 * (MINI + 1) + 8;
  return [
    `<g role="img" aria-label="PARTYSLOP">`,
    word('PARTY', x0),
    `<g transform="translate(${tvX} ${y - 29}) scale(${MINI_TV / 16})" shape-rendering="crispEdges">${tvRects(tvFavicon())}</g>`,
    word('SLOP', tvX + MINI_TV + 8),
    `</g>`,
  ].join('');
}

/** Shortens text to `max` characters at a word boundary, with an ellipsis. */
function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), max / 2)).replace(/[\s,;:–-]+$/, '')} …`;
}

/** The game's icon, name and tagline in the band below the clip, sliding in when it starts. */
function label(id: string, lang: string, a: number, b: number): string {
  const { name, tagline } = gameTexts(id, lang);
  const textX = FX + 58;
  // VT323 is monospaced at 0.4 em: what fits between the name's start and the mini wordmark
  const sub = clip(tagline, Math.floor((FW - 58 - MINI_W - 24) / 10.4));
  const icon = gameIconUri(id);
  const y = FY + FH;
  // slides in after the wipe – except in the first clip: the loop's first frame is its poster
  const slide =
    a > 0
      ? anim(
          'transform',
          [
            [a + 0.12, `${-(FX + 60 + Math.max(name.length * 21, sub.length * 10.4))} 0`],
            [a + 0.45, '0 0'],
          ],
          { type: 'translate', mode: 'spline' },
        )
      : '';
  return [
    `<g visibility="hidden">${during(a, b)}`,
    `<g>${slide}`,
    icon
      ? `<image href="${icon}" x="${FX}" y="${y + 18}" width="44" height="44" style="image-rendering:pixelated"/>`
      : '',
    `<text class="name name-shadow" x="${textX + 2}" y="${y + 37}">${esc(name)}</text>`,
    `<text class="name" x="${textX}" y="${y + 35}">${esc(name)}</text>`,
    `<text class="sub" x="${textX}" y="${y + 62}">${esc(sub)}</text>`,
    `</g></g>`,
  ].join('');
}

/** Three slanted bars in the brand colours sweep across the screen; they cover it at second `cut`. */
function wipe(cut: number): string {
  const D = 0.42;
  const off = [-(2 * W + 40), W + 280];
  return [C.yellow, C.pink, C.cyan]
    .map((color, j) => {
      const s = cut - 0.21 - (2 - j) * 0.05;
      return `<polygon points="0,0 ${2 * W},0 ${2 * W - 240},${H} -240,${H}" fill="${color}" stroke="${C.line}" stroke-width="8" transform="translate(${off[0]} 0)">${anim(
        'transform',
        [
          [s, `${off[0]} 0`],
          [s + D, `${off[1]} 0`],
        ],
        { type: 'translate' },
      )}</polygon>`;
    })
    .join('');
}

/** The last END seconds: wordmark with the animated TV buddy, slogan, the stable games' icons, URL. */
function endCard(lang: string): string {
  const t0 = LOOP - END;
  const i18n = JSON.parse(fs.readFileSync(path.join(ROOT, `i18n/${lang}.json`), 'utf8'));
  const hl = HIGHLIGHT[lang] ?? TAGLINE_HL;
  // wordmark as in scripts/social-preview.ts, the TV the 32×32 animated one (4 px per pixel)
  const baseline = 292;
  const total = wordW('PARTY') + GAP + TV + GAP + wordW('SLOP');
  const x0 = Math.round((W - total) / 2);
  const tvX = x0 + wordW('PARTY') + GAP;
  const capTop = baseline - (FONT * 7) / 8;
  const tvY = Math.round(capTop + (FONT * 7) / 8 / 2 - TV / 2 - FONT * 0.12);
  const word = (s: string, x: number) =>
    [
      `<text class="wm wm-line" x="${x + 8}" y="${baseline + 8}">${s}</text>`,
      `<text class="wm wm-pink" x="${x + 4}" y="${baseline + 4}">${s}</text>`,
      `<text class="wm" x="${x}" y="${baseline}">${s}</text>`,
    ].join('');
  // the TV gets excited (heart eyes, frames 64–87) after half a second: frames 60… of tvFrame at TV_FPS
  const n = Math.round(END * TV_FPS);
  const tvFrames = Array.from({ length: n }, (_, i) => {
    const a = t0 + i / TV_FPS;
    const b = i === n - 1 ? LOOP : a + 1 / TV_FPS;
    return `<g${i ? ' visibility="hidden"' : ''}>${during(a, b)}${tvRects(tvFrame(60 + i))}</g>`;
  }).join('');
  const cy = 250;
  const pop = anim(
    'transform',
    [
      [t0, '0.6'],
      [t0 + 0.2, '1.08'],
      [t0 + 0.32, '1'],
    ],
    { type: 'scale' },
  );
  // a row of every stable game's icon
  const ids = [...enabledGames(false).keys()].filter((id) => gameIconUri(id));
  const size = 44,
    gap = 14;
  const rowW = ids.length * size + (ids.length - 1) * gap;
  const icons = ids
    .map((id, i) => {
      const a = t0 + 0.25 + i * 0.03;
      return `<g transform="translate(${(W - rowW) / 2 + i * (size + gap)} 410)"><g opacity="1">${anim(
        'opacity',
        [
          [a, '0'],
          [a + 0.1, '1'],
        ],
      )}${anim(
        'transform',
        [
          [a, '0 18'],
          [a + 0.14, '0 -5'],
          [a + 0.22, '0 0'],
        ],
        { type: 'translate' },
      )}<image href="${gameIconUri(id)}" width="${size}" height="${size}" style="image-rendering:pixelated"/></g></g>`;
    })
    .join('');
  const fadeUp = (a: number) =>
    `${anim('opacity', [
      [a, '0'],
      [a + 0.2, '1'],
    ])}${anim(
      'transform',
      [
        [a, '0 14'],
        [a + 0.25, '0 0'],
      ],
      { type: 'translate', mode: 'spline' },
    )}`;
  return [
    `<g id="end">${during(t0, LOOP)}`,
    `<rect class="bg" width="${W}" height="${H}"/>`,
    `<rect fill="url(#stars)" width="${W}" height="${H}"/>`,
    `<g transform="translate(${W / 2} ${cy})"><g>${pop}<g transform="translate(${-W / 2} ${-cy})" role="img" aria-label="PARTYSLOP">`,
    word('PARTY', x0),
    `<g transform="translate(${tvX} ${tvY}) scale(${TV / 32})" shape-rendering="crispEdges">${tvFrames}</g>`,
    word('SLOP', tvX + TV + GAP),
    `</g></g></g>`,
    `<g>${fadeUp(t0 + 0.12)}<text class="tagline" x="${W / 2}" y="366" text-anchor="middle">${esc(i18n.app.tagline)} · <tspan class="hl">${esc(hl)}</tspan></text></g>`,
    icons,
    `<g>${fadeUp(t0 + 0.55)}<text class="url" x="${W / 2}" y="540" text-anchor="middle">${URL_TEXT}</text></g>`,
    `</g>`,
  ].join('\n');
}

async function buildSvg(
  lang: string,
  clips: { pick: Pick; patches: Patch[] }[],
  fps: number,
): Promise<string> {
  // per clip: the accent border (under the picture), the picture, the label (in the band)
  const borders: string[] = [],
    screens: string[] = [],
    labels: string[] = [];
  clips.forEach(({ pick: p, patches }, i) => {
    const a = i * CLIP,
      b = (i + 1) * CLIP;
    const accent = ACCENT_CYCLE[i % ACCENT_CYCLE.length];
    const imgs = patches
      .map(
        (q) =>
          `<image x="${q.x}" y="${q.y}" width="${q.w}" height="${q.h}" visibility="hidden" href="${dataUri('image/webp', q.webp)}">${during(a + q.t, b)}</image>`,
      )
      .join('\n');
    borders.push(
      `<rect x="${FX - 4}" y="${FY - 4}" width="${FW + 8}" height="${FH + 8}" fill="${accent}" visibility="hidden">${during(a, b)}</rect>`,
    );
    screens.push(
      `<g id="clip-${p.game}" transform="translate(${FX} ${FY}) scale(${SCALE})"><!-- ${p.game}: ${p.at} s of the recording, ×${p.speed}, ${patches.length} images -->`,
      imgs,
      `</g>`,
    );
    labels.push(label(p.game, lang, a, b));
  });
  const wipes = clips.map((_, i) => wipe((i + 1) * CLIP)).join('\n');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<!--
  PARTYSLOP – ${LOOP} s promo loop: ${clips.map((c) => c.pick.game).join(', ')} (demo mode, ${lang}), then the
  wordmark and slogan for ${END} s. GENERATED by scripts/demo-reel.ts – ${fps} frames/s.
  Without SMIL (e.g. a converter that takes a still) only the end card shows.
-->
<defs>
<style>
${fontFace('PressStart', 'press-start-2p', 'press-start-2p-latin-400-normal.woff2')}
${fontFace('VT323', 'vt323', 'vt323-latin-400-normal.woff2')}
.bg { fill: ${C.bg}; }
.star { fill: ${C.muted}; opacity: .35; }
.wm { font: ${FONT}px 'PressStart', monospace; fill: ${C.yellow}; letter-spacing: ${SPACING}px; }
.wm-pink { fill: ${C.pink}; }
.wm-line { fill: ${C.line}; }
.tagline { font: 40px 'VT323', monospace; fill: ${C.text}; }
.tagline .hl { fill: ${C.cyan}; }
.url { font: 16px 'PressStart', monospace; fill: ${C.muted}; letter-spacing: 1px; }
.name { font: 20px 'PressStart', monospace; fill: ${C.yellow}; letter-spacing: 1px; }
.name-shadow { fill: ${C.pink}; }
.sub { font: 26px 'VT323', monospace; fill: ${C.text}; }
.mini { font: ${MINI}px 'PressStart', monospace; fill: ${C.yellow}; letter-spacing: 1px; }
.mini-pink { fill: ${C.pink}; }
.mini-line { fill: ${C.line}; }
</style>
<pattern id="stars" width="160" height="160" patternUnits="userSpaceOnUse">
<rect class="star" x="12" y="20" width="4" height="4"/>
<rect class="star" x="96" y="52" width="4" height="4"/>
<rect class="star" x="56" y="116" width="4" height="4"/>
<rect class="star" x="140" y="140" width="4" height="4"/>
</pattern>
</defs>
<rect class="bg" width="${W}" height="${H}"/>
<rect fill="url(#stars)" width="${W}" height="${H}"/>
<rect x="${FX - 8}" y="${FY - 8}" width="${FW + 16}" height="${FH + 16}" fill="${C.line}"/>
${borders.join('\n')}
<rect x="${FX}" y="${FY}" width="${FW}" height="${FH}" fill="${C.line}"/>
${screens.join('\n')}
${labels.join('\n')}
${miniWordmark()}
${endCard(lang)}
${wipes}
</svg>
`;
}

// ------------------------------------------------------------------ looking at the SVG
/** Opens the SVG with its clock stopped; seek(t) shows second t and returns a screenshot. */
async function seeker(browser: Browser, file: string) {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  await page.goto(pathToFileURL(file).href);
  await page.evaluate(() =>
    (document.documentElement as unknown as SVGSVGElement).pauseAnimations(),
  );
  return {
    async seek(t: number) {
      await page.evaluate(
        (t) =>
          new Promise((r) => {
            (document.documentElement as unknown as SVGSVGElement).setCurrentTime(t);
            requestAnimationFrame(() => requestAnimationFrame(r));
          }),
        t,
      );
      return page.screenshot({ type: 'png' });
    },
    close: () => page.close(),
  };
}

/** sheet.png: the reel every half second, with the second above each frame. */
async function reelSheet(browser: Browser, svg: string, out: string) {
  const s = await seeker(browser, svg);
  const tw = 320,
    th = 180,
    cols = 6,
    pad = 6,
    lab = 22;
  const times = Array.from({ length: LOOP * 2 }, (_, i) => i / 2);
  const tiles = [];
  for (const [i, t] of times.entries()) {
    const x = (i % cols) * (tw + pad),
      y = Math.floor(i / cols) * (th + lab + pad);
    tiles.push(
      {
        input: await sharp(await s.seek(t))
          .resize(tw, th)
          .toBuffer(),
        left: x,
        top: y + lab,
      },
      {
        input: Buffer.from(
          `<svg xmlns="http://www.w3.org/2000/svg" width="${tw}" height="${lab}"><text x="2" y="16" font-family="monospace" font-size="15" fill="${C.muted}">${t.toFixed(1)} s</text></svg>`,
        ),
        left: x,
        top: y,
      },
    );
  }
  await s.close();
  await sharp({
    create: {
      width: cols * (tw + pad),
      height: Math.ceil(times.length / cols) * (th + lab + pad),
      channels: 3,
      background: C.line,
    },
  })
    .composite(tiles)
    .png()
    .toFile(out);
}

/** Pipes the reel's frames at `fps` into ffmpeg (args: what to make of them, after the input). */
async function encode(browser: Browser, svg: string, fps: number, args: string[]) {
  const ff = spawn(
    'ffmpeg',
    ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-i', '-', ...args],
    { stdio: ['pipe', 'inherit', 'inherit'] },
  );
  const done = new Promise<number>((r) => ff.on('close', (c) => r(c ?? 1)));
  ff.on('error', (e) => console.error(`ffmpeg: ${e.message}`));
  const s = await seeker(browser, svg);
  for (let i = 0; i < Math.round(LOOP * fps); i++) {
    const buf = await s.seek(i / fps);
    if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
  }
  ff.stdin.end();
  await s.close();
  if ((await done) !== 0) throw new Error('ffmpeg failed (is it installed?)');
}

/**
 * The GIF: one 256-colour palette for the whole reel (taken from what changes between frames, so
 * the clips get the colours, not the static background), ordered dithering (stays put from frame
 * to frame, unlike error diffusion, so unchanged areas cost nothing), loops forever. GIF delays are
 * in 1/100 s: fps should divide 100 (10, 20, 25) or the loop drifts.
 */
const gif = (browser: Browser, svg: string, out: string, width: number, fps: number) =>
  encode(browser, svg, fps, [
    '-vf',
    [
      `scale=${width}:-2:flags=lanczos,split[a][b]`,
      '[a]palettegen=stats_mode=diff[p]',
      '[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle',
    ].join(';'),
    ...['-loop', '0', out],
  ]);

/** The MP4 (H.264, 30 frames/s, yuv420p, faststart): what YouTube and the social networks want. */
const mp4 = (browser: Browser, svg: string, out: string) =>
  encode(browser, svg, 30, [
    ...['-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p'],
    ...['-movflags', '+faststart', out],
  ]);

// ------------------------------------------------------------------ main
if (import.meta.main) {
  const o = parseArgs(process.argv.slice(2));
  fs.mkdirSync(REEL, { recursive: true });
  const browser = await chromium.launch({
    executablePath: chromiumPath(),
    // WebGL games (Pixi) need a software GL in headless Chromium
    args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'],
  });
  try {
    const missing = o.games.filter((g) => o.fresh || !loadRecording(o.lang, g));
    if (missing.length) await recordAll(browser, o.lang, missing, o.jobs);
    const recs = o.games.map((g) => loadRecording(o.lang, g)!);
    const failed = recs.filter(
      (r) => r.frames.length < 2 || !r.screens.some((s) => s.screen !== 'loading'),
    );
    if (failed.length) {
      for (const r of failed) {
        console.error(`${r.game}: the demo didn't run (${r.end}) ${r.errors.join('; ')}`);
        fs.rmSync(recDir(o.lang, r.game), { recursive: true, force: true });
      }
      throw new Error('demo failed – with --lang en only games without built-in content run');
    }
    if (o.recordOnly) {
      for (const r of recs) await recordingSheet(r, null);
      console.log(`sheets: ${rel(path.join(REEL, 'rec', o.lang))}/<game>/sheet.jpg`);
    } else {
      LOOP = +(recs.length * CLIP + END).toFixed(2);
      const clips = [];
      for (const r of recs) {
        const speed = o.speed.get(r.game) ?? o.defaultSpeed;
        const p = await pick(r, CLIP, o.fps, speed, o.at.get(r.game));
        await recordingSheet(r, p, o.fps);
        const patches = await encodeClip(r, p, o.fps, o.quality);
        const kb = patches.reduce((s, q) => s + q.webp.length, 0) / 1024;
        console.log(
          `${r.game.padEnd(8)} at ${p.at.toFixed(2).padStart(5)} s ×${speed}  score ${p.score.toFixed(2).padStart(5)}  ${patches.length} images, ${kb.toFixed(0)} KB`,
        );
        clips.push({ pick: p, patches });
      }
      const svgFile = path.join(REEL, 'partyslop-reel.svg');
      fs.writeFileSync(svgFile, await buildSvg(o.lang, clips, o.fps));
      const picks = clips.map((c) => ({
        game: c.pick.game,
        at: c.pick.at,
        speed: c.pick.speed,
        score: c.pick.score,
      }));
      const command = [
        'node scripts/demo-reel.ts',
        ...o.games,
        o.lang !== 'de' ? `--lang ${o.lang}` : '',
        `--at ${picks.map((p) => `${p.game}=${p.at}`).join(',')}`,
        picks.some((p) => p.speed !== 1)
          ? `--speed ${picks.map((p) => `${p.game}=${p.speed}`).join(',')}`
          : '',
      ]
        .filter(Boolean)
        .join(' ');
      fs.writeFileSync(
        path.join(REEL, 'picks.json'),
        JSON.stringify({ lang: o.lang, picks, command }, null, 2),
      );
      console.log(
        `wrote ${rel(svgFile)} (${LOOP} s, ${(fs.statSync(svgFile).size / 1024 / 1024).toFixed(2)} MB)`,
      );
      const sheet = path.join(REEL, 'sheet.png');
      await reelSheet(browser, svgFile, sheet);
      console.log(`wrote ${rel(sheet)} – the reel every half second`);
      const size = (f: string) => `${(fs.statSync(f).size / 1024 / 1024).toFixed(1)} MB`;
      if (o.gif) {
        const file = path.join(REEL, 'partyslop-reel.gif');
        await gif(browser, svgFile, file, o.gifWidth, o.gifFps);
        console.log(`wrote ${rel(file)} (${size(file)}, ${o.gifWidth} px, ${o.gifFps} frames/s)`);
      }
      if (o.mp4) {
        const file = path.join(REEL, 'partyslop-reel.mp4');
        await mp4(browser, svgFile, file);
        console.log(`wrote ${rel(file)} (${size(file)})`);
      }
      console.log(`same clips again: ${command}`);
    }
  } finally {
    await browser.close();
  }
}
