import '../common/press.js';
import { h, clear } from '../common/dom.js';
import { showEmoteSpace } from '../common/emote-space.js';
import { publishTopbar } from '../common/topbar.js';
import { loadI18n, t, fmt, points } from '../common/i18n.js';
import { loadEmojiFont } from '../common/emoji-font.js';
import { serverNow } from '../common/ws.js';
import { audio } from '../common/audio.js';
import {
  avatarEl,
  faceEl,
  emojiImg,
  rawEmojiImg,
  emoteImg,
  iconText,
  gameIcon,
  crownEl,
  chipStack,
  itemCatalog,
  avatarsLoading,
} from '../common/pixel.js';
import { tvIcon } from '../common/brand.js';
import { isPc } from '../common/device.js';
import {
  unknownPlayer,
  type HostApi,
  type HostModule,
  type PlayerApi,
  type PlayerModule,
} from '../common/api.js';
import {
  fakePlayers,
  PREVIEW_EMOTES,
  PREVIEW_FAVORITES,
  type FixtureModule,
  type PreviewCtx,
} from './fixture.js';
import type { RoomPlayer } from '/shared/protocol.js';
import { AvatarSprite } from '../avatar/sprite.js';
import { Golfer } from '/games/golf/golfer.js';

/**
 * Preview of TV and phone screens (/preview.html): a game's screen rendered from sample data – no
 * lobby, no server game, no bots, no timers to wait for. For working on layouts and for
 * screenshots (scripts/shoot.ts).
 *
 *   /preview.html                                    index: every game and fixture
 *   /preview.html?game=poker&fixture=bet&players=8   one TV screen
 *   /preview.html?game=poker&phone=bet               one phone screen (header, emote bar and all)
 *   /preview.html?sounds                              the soundboard: every sound of the library
 *   /preview.html?models=island                      the models of a pack in 3D (./models.ts)
 *   /preview.html?level=castle                       a level of the pixel-art kit (./pixels.ts); also
 *                                                    ?fx= (its effects) and ?backdrop=meadow
 *   …&seed=3                                         other fake players (outfits)
 *   …&still                                          clock stands still, no CSS animations, fixed
 *                                                    randomness: the same pixels on every load
 *
 * A phone screen only played sideways (landscapeOnly) in an upright mouse window is shown in a
 * 915×412 frame, as a phone held sideways shows it (see sidewaysFrame).
 *
 * Fixtures: client/games/<id>/fixtures.ts (see ./fixture.ts). When the screen is ready,
 * <html data-preview="ready"> is set (or "error"), after flying chips & co. have landed
 * (…&nosettle: right away); errors are collected in window.__previewErrors.
 */

const q = new URLSearchParams(location.search);
// screens can tell they are a sample (e.g. PadStart stays away unless the fixture is about it)
document.documentElement.dataset.sample = '1';

/** The real clock – the preview's own waiting (settle) needs it, &still stops performance.now. */
const realNow = performance.now.bind(performance);

// &still: what changes from load to load stands still (for comparing screenshots)
if (q.has('still')) {
  // the clocks stand still: countdowns stay where the fixture puts them (the server's clock,
  // client/js/common/clock.ts, counts from performance.now), animated items show their first frame
  const t0 = Date.UTC(2026, 0, 1, 12);
  Date.now = () => t0;
  const p0 = realNow();
  performance.now = () => p0;
  let seed = 7;
  Math.random = () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let x = seed;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
  document.head.append(
    Object.assign(document.createElement('style'), {
      textContent: '*{caret-color:transparent!important}',
    }),
  );
}

/**
 * &still, once the screen has settled: animations that end jump to their end, endless ones
 * (blinking, bobbing) stand at their start.
 */
function freezeAnimations() {
  for (const a of document.getAnimations()) {
    if (a.effect?.getComputedTiming().endTime === Infinity) {
      a.pause();
      a.currentTime = 0;
    } else a.finish();
  }
}

// a phone screen: the phone's stylesheets instead of the TV's
const phoneMode = q.has('phone');
if (phoneMode) {
  document.body.className = 'player';
  const links = [...document.querySelectorAll<HTMLLinkElement>('link[rel=stylesheet]')];
  await Promise.all(
    ['/css/pixel.css', '/css/player.css', '/css/shared-player.css'].map(
      (href) =>
        new Promise((resolve) => {
          const l = Object.assign(document.createElement('link'), { rel: 'stylesheet', href });
          l.onload = l.onerror = resolve;
          document.head.append(l);
        }),
    ),
  );
  for (const l of links) l.remove();
}

/**
 * Games with client/games/<id>/fixtures.ts – the server lists them (GET /preview/games.json) –
 * the ones that can't be paused (no Pause in the TV's top bar), and the model packs.
 */
async function previewGames(): Promise<{
  games: string[];
  unpausable: string[];
  models: string[];
}> {
  const res = await fetch('/preview/games.json');
  if (!res.ok) throw new Error(`/preview/games.json: HTTP ${res.status}`);
  return res.json();
}

interface PreviewEntry {
  id: string;
  side: 'tv' | 'phone';
  title: string;
  players: number;
  min: number;
  max: number;
}

declare global {
  interface Window {
    __previewErrors: string[];
    /** index mode: game → fixture ids with their default and allowed player counts */
    __previewGames?: Record<string, PreviewEntry[]>;
    /** the avatar painter, for scripts/avatars.ts (a contact sheet of shop items), and the emotes */
    __previewPixel?: {
      avatarEl: typeof avatarEl;
      emoteImg: typeof emoteImg;
      itemCatalog: typeof itemCatalog;
      avatarsLoading: typeof avatarsLoading;
      AvatarSprite: typeof AvatarSprite;
      Golfer: typeof Golfer;
    };
    /** the stages of the kit, for test/browser-stages.test.ts */
    __previewStages?: () => Promise<{
      kit3d: typeof import('../common/3d/index.js');
      stage2d: typeof import('../common/stage2d.js');
    }>;
    /** phone mode: what the screen sent (api.send) */
    __previewSent?: unknown[];
  }
}

window.__previewErrors = [];
window.__previewPixel = {
  avatarEl,
  emoteImg,
  itemCatalog,
  avatarsLoading,
  AvatarSprite,
  Golfer,
};
window.__previewStages = async () => ({
  kit3d: await import('../common/3d/index.js'),
  stage2d: await import('../common/stage2d.js'),
});
window.__previewSent = [];
window.addEventListener('error', (e) => window.__previewErrors.push(String(e.message)));
window.addEventListener('unhandledrejection', (e) =>
  window.__previewErrors.push(String(e.reason?.stack || e.reason)),
);

await Promise.all([loadI18n(), loadEmojiFont()]);

const app = document.getElementById('app')!;
let players: RoomPlayer[] = [];

const api: HostApi = {
  send: () => {},
  game: () => {},
  player: (pid) => players.find((p) => p.id === pid) || unknownPlayer(pid),
  players: () => players,
  room: () => null,
  audio,
  speaker: true,
  t,
  fmt,
  points,
  h,
  serverNow,
  avatarEl,
  faceEl,
  emojiImg,
  rawEmojiImg,
  iconText,
  gameIcon,
  crownEl,
  chipStack,
};

const loadFixtures = (id: string): Promise<FixtureModule> => import(`/games/${id}/fixtures.js`);
const range = (f: { players?: number; min?: number; max?: number }) => ({
  players: f.players ?? 4,
  min: f.min ?? 1,
  max: f.max ?? 8,
});

async function index() {
  const games: NonNullable<Window['__previewGames']> = {};
  const screen = h(
    'div.screen.preview-index',
    h('h1', 'Preview'),
    h(
      'div.muted',
      'Sample data instead of a running game: 📺 TV and 📱 phone screens. Add fixtures in client/games/<id>/fixtures.ts.',
    ),
  );
  const { games: ids, models } = await previewGames();
  screen.append(
    h('h2', 'Models'),
    h(
      'ul',
      models.map((id) => h('li', '🧱 ', h('a', { href: `?models=${id}` }, id))),
    ),
    h('h2', '2D'),
    h(
      'ul',
      h('li', '🗺 ', h('a', { href: '?level=' }, 'Levels')),
      h('li', '✨ ', h('a', { href: '?fx=' }, 'Effects')),
      h('li', '🌄 ', h('a', { href: '?backdrop=' }, 'Backdrops')),
    ),
  );
  for (const id of ids) {
    const mod = await loadFixtures(id);
    games[id] = [
      ...Object.entries(mod.fixtures ?? {}).map(([fid, f]) => ({
        id: fid,
        side: 'tv' as const,
        title: f.title,
        ...range(f),
      })),
      ...Object.entries(mod.phone ?? {}).map(([fid, f]) => ({
        id: fid,
        side: 'phone' as const,
        title: f.title,
        ...range(f),
      })),
    ];
    screen.append(
      h('h2', t(`${id}.name`)),
      h(
        'ul',
        games[id].map((f) => {
          const key = f.side === 'tv' ? 'fixture' : 'phone';
          const url = (n?: number) => `?game=${id}&${key}=${f.id}${n ? `&players=${n}` : ''}`;
          const counts = [...new Set([f.min, 3, 6, f.max])]
            .filter((n) => n >= f.min && n <= f.max && n !== f.players)
            .sort((a, b) => a - b);
          return h(
            'li',
            f.side === 'tv' ? '📺 ' : '📱 ',
            h('a', { href: url() }, f.id),
            ` – ${f.title}`,
            h(
              'span.counts',
              counts.map((n) => h('a', { href: url(n) }, `${n}P`)),
            ),
          );
        }),
      ),
    );
  }
  app.append(screen);
  window.__previewGames = games;
}

/** The fake players of a fixture: `?players=N` within its range, `?seed=N` for other outfits. */
async function playersFor(f: { players?: number; min?: number; max?: number }) {
  const r = range(f);
  const n = Math.min(r.max, Math.max(r.min, Number(q.get('players')) || r.players));
  return fakePlayers(n, Number(q.get('seed')) || 1, [...(await itemCatalog()).values()]);
}

/** One TV screen of a game, from a fixture; returns the mounted screen. */
async function show(gameId: string) {
  const fx = (await loadFixtures(gameId)).fixtures ?? {};
  const fid = q.get('fixture') || Object.keys(fx)[0];
  const f = fx[fid];
  if (!f) throw new Error(`no fixture "${fid}" for ${gameId} (has: ${Object.keys(fx).join(', ')})`);
  players = await playersFor(f);
  const ctx: PreviewCtx = { players, now: serverNow() };
  document.title = `${gameId} · ${fid} · ${players.length}P – Preview`;
  // the TV's top bar (Pause / Weiter / Beenden / sound), as client/js/host/main.ts builds it –
  // game headers leave room for it
  const { unpausable } = await previewGames();
  const topbar = h(
    'div.topbar',
    !unpausable.includes(gameId) && h('button.btn.ghost.small', ...iconText(t('game.pause'))),
    h('button.btn.ghost.small', ...iconText(t('game.skip'))),
    h('button.btn.red.small', t('game.abort')),
    h('div.sound-wrap', h('button.btn.ghost.icon.sound-btn', emojiImg('🔊', 28))),
  );
  document.body.append(topbar);
  publishTopbar(topbar);
  const mod: HostModule = await import(`/games/${gameId}/host.js`);
  const el = h('div.screen');
  app.append(el);
  const screen = mod.mount(el, api);
  const views = f.view(ctx);
  for (const [i, v] of (Array.isArray(views) ? views : [views]).entries()) {
    if (i) await frames(2);
    screen.update(v);
  }
  for (const e of f.events?.(ctx) || []) screen.onEvent?.(e);
  if (f.emotes) await frames(2);
  for (const { pid, emote } of f.emotes?.(ctx) || []) screen.onEmote?.(pid, emote);
  return screen;
}

/** What the phone sent (api.send), for looking at in the console. */
const sent = window.__previewSent!;

/**
 * A phone screen inside the phone app's frame – header (logo, 🕹️, the player's face), the game
 * and the emote bar (two favourites) – like client/js/player/main.ts builds it.
 */
async function showPhone(gameId: string) {
  const fx = (await loadFixtures(gameId)).phone ?? {};
  const fid = q.get('phone') || Object.keys(fx)[0];
  const f = fx[fid];
  if (!f)
    throw new Error(`no phone fixture "${fid}" for ${gameId} (has: ${Object.keys(fx).join(', ')})`);
  players = await playersFor(f);
  const ctx: PreviewCtx = { players, now: serverNow() };
  const me = players[Math.min(f.me ?? 0, players.length - 1)];
  document.title = `${gameId} · 📱 ${fid} · ${players.length}P – Preview`;
  const papi: PlayerApi = {
    send: (m) => sent.push(m),
    me: () => me,
    player: (pid) => players.find((p) => p.id === pid) || unknownPlayer(pid),
    room: () => null,
    audience: !!f.audience,
    t,
    fmt,
    points,
    h,
    serverNow,
    audio,
    vibrate: () => {},
    attention: () => {},
    ping: async () => 42,
    emotes: () => PREVIEW_EMOTES,
    emote: () => {},
    emoteImg,
    avatarEl,
    faceEl,
    emojiImg,
    rawEmojiImg,
    iconText,
    gameIcon,
  };
  const header = h(
    'header.p-header',
    h('div.p-logo', tvIcon()),
    h(
      'div.row',
      h('button.btn.ghost.icon.nav-btn', emojiImg('🕹️', 28)),
      h('button.btn.ghost.icon.nav-btn.profile-btn', faceEl(me, 32)),
    ),
  );
  const view = h('div.view');
  const main = h('main.p-main', view);
  const emoteBar = h(
    'nav.emote-bar',
    h('button.emote-grip', { type: 'button' }, h('span.emote-grip-bar')),
    h(
      'div.emote-row',
      PREVIEW_EMOTES.map((e) =>
        h(
          `button.emote-btn${PREVIEW_FAVORITES.has(e.id) ? '.fav' : ''}`,
          { type: 'button', 'data-size': e.size ?? 'S' },
          emoteImg(e, 34),
          e.size && e.size !== 'S' ? h('span.emote-size', e.size) : null,
          h('span.emote-fav', { 'aria-hidden': 'true' }, '★'),
        ),
      ),
    ),
  );
  app.append(header, main, emoteBar);
  const mod: PlayerModule = await import(`/games/${gameId}/player.js`);
  const screen = mod.mount(view, papi);
  const views = f.view(ctx);
  for (const [i, v] of (Array.isArray(views) ? views : [views]).entries()) {
    if (i) await frames(2);
    screen.update(v);
  }
  for (const e of f.events?.(ctx) || []) screen.onEvent?.(e);
  for (const sel of f.taps || []) {
    await frames(2);
    const el = view.querySelector<HTMLElement>(sel);
    if (!el) throw new Error(`fixture tap: nothing matches "${sel}"`);
    el.click();
  }
  // landscapeOnly may come from an effect, after the first paint
  await frames(2);
  if (needsSidewaysFrame()) {
    screen.destroy?.();
    await sidewaysFrame();
  }
}

/**
 * A screen that is only played sideways on a phone (landscapeOnly – `body.pp-landscape`), opened
 * in a mouse browser shaped like an upright phone: no phone ever shows it like that (a touch phone
 * shows the "turn your phone" gate). The preview shows it as a phone held sideways does – a
 * 915×412 frame (Pixel 9) – so nobody designs for a screen that doesn't exist. A PC (its own
 * layout), a touch device (the real gate) and a window already shaped like a sideways phone see
 * the page as it is.
 */
const SIDEWAYS = { w: 915, h: 412 };
const needsSidewaysFrame = () =>
  document.body.classList.contains('pp-landscape') &&
  !q.has('framed') &&
  window.top === window &&
  !isPc() &&
  !matchMedia('(pointer: coarse)').matches &&
  !matchMedia('(orientation: landscape) and (max-height: 500px)').matches;

/** The same page with `&framed` in a 915×412 iframe (scaled down to fit), ready when it is. */
async function sidewaysFrame() {
  const frame = h('iframe.preview-sideways', {
    src: `${location.pathname}${location.search}&framed`,
    width: SIDEWAYS.w,
    height: SIDEWAYS.h,
    title: 'phone held sideways',
  }) as HTMLIFrameElement;
  const scale = Math.min(1, (innerWidth - 16) / SIDEWAYS.w);
  frame.style.cssText = `border:0;transform:scale(${scale});transform-origin:0 0;display:block`;
  clear(app).append(
    h(
      'div.preview-sideways-label',
      { style: { margin: '8px', color: 'var(--muted)' } },
      `📱 ${SIDEWAYS.w}×${SIDEWAYS.h} – played sideways on a phone`,
    ),
    h(
      'div.preview-sideways-box',
      {
        style: {
          width: `${SIDEWAYS.w * scale}px`,
          height: `${SIDEWAYS.h * scale}px`,
          margin: '8px',
          outline: '2px solid var(--panel2)',
          overflow: 'hidden',
        },
      },
      frame,
    ),
  );
  await new Promise((r) => frame.addEventListener('load', r, { once: true }));
  const inner = frame.contentWindow as (Window & typeof globalThis) | null;
  // wait for the framed page, then take over what it collected
  while (!inner?.document.documentElement.dataset.preview)
    await new Promise((r) => setTimeout(r, 50));
  window.__previewErrors.push(...(inner.__previewErrors ?? []));
  window.__previewSent = inner.__previewSent;
}

const frames = (n: number) =>
  new Promise<void>((r) => {
    const next = (k: number) => (k ? requestAnimationFrame(() => next(k - 1)) : r());
    next(n);
  });

/**
 * Waits until the screen has settled: no scripted animation (flying chips …) has run for
 * `quietMs` – they often start after a delay – and the CSS animations that end (rows sliding in
 * one after the other, pop-ins) are over, and avatars have their items. Endless animations (idle
 * bobbing, blinking) don't count.
 * Gives up after `maxMs`.
 */
async function settle(quietMs = 600, maxMs = 6000) {
  const start = realNow();
  let busyAt = start;
  const ends = (a: Animation) => a.effect?.getComputedTiming().endTime !== Infinity;
  while (realNow() - start < maxMs) {
    await new Promise((r) => setTimeout(r, 100));
    const busy = document
      .getAnimations()
      .some(
        (a) =>
          a.playState === 'running' &&
          (!(a instanceof CSSAnimation || a instanceof CSSTransition) || ends(a)),
      );
    if (busy || avatarsLoading()) busyAt = realNow();
    else if (realNow() - busyAt >= quietMs) return;
  }
}

try {
  const game = q.get('game');
  let tv: Awaited<ReturnType<typeof show>> | null = null;
  if (q.has('lab')) await (await import('./lab.js')).lab(app);
  else if (q.has('sounds')) (await import('./sounds.js')).soundboard(app);
  else if (q.has('models'))
    await (await import('./models.js')).gallery(app, q, (await previewGames()).models);
  else if (['level', 'fx', 'backdrop'].some((k) => q.has(k)))
    await (await import('./pixels.js')).pixels(app, q, (await previewGames()).models);
  else if (game && phoneMode) await showPhone(game);
  else if (game) tv = await show(game);
  else await index();
  await document.fonts.ready;
  // layout code that measures (ResizeObserver, fit-to-size loops) has run, chips have landed
  await frames(2);
  if (game && !q.has('nosettle')) await settle();
  // &emotes=1: what emotes keep free on this screen, and where a burst of them would land – once it
  // has settled (a 3D world comes in late)
  if (tv && q.get('emotes')) showEmoteSpace(tv);
  if (q.has('still')) freezeAnimations();
  document.documentElement.dataset.preview = window.__previewErrors.length ? 'error' : 'ready';
} catch (err) {
  const msg = String((err as Error)?.stack || err);
  window.__previewErrors.push(msg);
  clear(app).append(h('div.screen', h('h2', 'Preview failed'), h('pre', msg)));
  document.documentElement.dataset.preview = 'error';
}
