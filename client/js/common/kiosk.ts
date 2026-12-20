import { h, sleep } from './dom.js';
import { t } from './i18n.js';

/**
 * 📺 KIOSK: a screen nobody can touch (a Raspberry Pi behind the TV) – `?kiosk=host` (or `1`) goes
 * straight to HOST, `?kiosk=demo` to DEMO. Everything the mode changes is decided here; the pages
 * only ask `kiosk` and hand over their own actions.
 *
 * The mode travels in the address (kioskUrl), never in a storage: the disk may be read-only. So does
 * the host login, `#vip=<name>&pin=<PIN>` – the part after # stays in the browser, it is not sent to
 * the server or a proxy. The server checks the PIN as always (POST /api/host/login).
 */
export type KioskMode = 'host' | 'demo';

const MODES: Record<string, KioskMode> = { '1': 'host', host: 'host', demo: 'demo' };

/** The mode an address asks for; an unknown value is none (the normal start page). */
export function kioskMode(search: string): KioskMode | null {
  const v = new URLSearchParams(search).get('kiosk') ?? '';
  return Object.hasOwn(MODES, v) ? MODES[v] : null;
}

export const kiosk = kioskMode(globalThis.location?.search ?? '');
// no mouse pointer, no buttons, a bigger QR code (pixel.css, host.css, player.css)
if (kiosk) document.documentElement.classList.add('kiosk');

/** An address of this site that keeps the mode (and the login) – outside a kiosk just `path`. */
export const kioskUrl = (path: string) => (kiosk ? `${path}?kiosk=${kiosk}${location.hash}` : path);

/** The wait before try n (0, 1, 2 …): doubles up to `cap`. */
export const backoff = (n: number, base = 1_000, cap = 30_000) => Math.min(cap, base * 2 ** n);

// ------------------------------------------------------------------ status

let statusEl: HTMLElement | null = null;
/** A short line over the page, until the next one; null: none. */
export function kioskStatus(text: string | null) {
  statusEl?.remove();
  statusEl = text ? h('div.kiosk-status.panel', text) : null;
  if (statusEl) document.body.append(statusEl);
}

// ---------------------------------------------------------------- recovery

/** Tries until it works; meanwhile the screen says that the server can't be reached. */
export async function kioskRetry<T>(fn: () => Promise<T>): Promise<T> {
  for (let n = 0; ; n++) {
    try {
      const r = await fn();
      if (n) kioskStatus(null);
      return r;
    } catch {
      // (before the translations are there: no words)
      const text = t('kiosk.offline');
      kioskStatus(text === 'kiosk.offline' ? '📡 …' : text);
      await sleep(backoff(n));
    }
  }
}

/** Waits for the server: a page opened without it is the browser's error page – for good. */
const serverUp = () =>
  kioskRetry(async () => {
    const r = await fetch('/healthz', { cache: 'no-store', signal: AbortSignal.timeout(5_000) });
    if (!r.ok) throw new Error(`healthz ${r.status}`);
  });

let leaving = false;
/**
 * This page can't go on (lobby closed, login expired, a game that didn't load): from the top, after
 * a moment, so that a lasting problem doesn't spin. Never returns.
 */
export async function kioskRestart(): Promise<never> {
  if (!leaving) {
    leaving = true;
    kioskStatus(t('kiosk.restart'));
    await sleep(3_000);
    await serverUp();
    location.replace(kioskUrl('/'));
  }
  return new Promise<never>(() => {});
}

// ----------------------------------------------------------------- updates

const UPDATE_KEY = 'partyslop.kioskUpdate';

/** The wait before an update that was already applied `tries` times: at once, then 1 min … 1 h. */
export const updateDelay = (tries: number) =>
  tries ? backoff(tries - 1, 60_000, 3_600_000) : 1_000;

/** How often this tab already reloaded for `version` – without a storage to tell: assume often. */
function updateTries(version: string): number {
  try {
    const [v, n] = JSON.parse(sessionStorage.getItem(UPDATE_KEY) || '[]');
    const tries = v === version ? Number(n) || 0 : 0;
    sessionStorage.setItem(UPDATE_KEY, JSON.stringify([version, tries]));
    return tries;
  } catch {
    return 5;
  }
}

/** A game (or demo) runs; until the page knows better: yes. */
let busy = true;
let offered: string | null = null;
let due: (() => void) | null = null;
let updateTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * The server runs `version`, this page is older (null: it isn't): `apply` is the button of the
 * update prompt (./update.ts), pressed once no game runs.
 */
export function kioskUpdate(version: string | null, apply: () => void) {
  // every reconnect tells it again
  if (version === offered) return;
  offered = version;
  due = null;
  clearTimeout(updateTimer);
  if (!version) return;
  const tries = updateTries(version);
  updateTimer = setTimeout(() => {
    due = () => {
      try {
        sessionStorage.setItem(UPDATE_KEY, JSON.stringify([version, tries + 1]));
      } catch {
        /* see updateTries */
      }
      apply();
    };
    void runUpdate();
  }, updateDelay(tries));
}

async function runUpdate() {
  if (!due || busy) return;
  await serverUp();
  // a game may have started meanwhile
  if (!busy) due?.();
}

export function kioskBusy(on: boolean) {
  busy = on;
  void runUpdate();
}

// ------------------------------------------------------------- the host page

/** How long the screens after a game stay when the VIP's phone doesn't go on. */
const LINGER: Record<string, number> = { podium: 30_000, stats: 45_000 };

/** What of the room message matters here (HostRoomMsg). */
interface KioskRoom {
  phase: string;
  selectedGame: string | null;
  setup: boolean;
  teams?: { enabled: boolean } | null;
}

let last = { phase: '', game: '' as string | null, teams: false };
let lingerTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * Presses the host screen's own buttons where a game would wait for them: "Weiter" after the podium
 * and the stats, and in the lobby the step with the teams (the phones pick them only there, and the
 * VIP's remote has no steps).
 */
export function kioskRoom(
  r: KioskRoom,
  send: (m: { t: 'next' } | { t: 'lobbyStep'; setup: boolean }) => void,
) {
  if (r.phase !== last.phase) {
    clearTimeout(lingerTimer);
    if (LINGER[r.phase]) lingerTimer = setTimeout(() => send({ t: 'next' }), LINGER[r.phase]);
  }
  const teams = !!r.teams?.enabled;
  if (r.phase === 'lobby') {
    const fresh = last.phase !== 'lobby' || last.game !== r.selectedGame;
    if (teams && !r.setup && (fresh || !last.teams)) send({ t: 'lobbyStep', setup: true });
    else if (!teams && r.setup && fresh) send({ t: 'lobbyStep', setup: false });
  }
  last = { phase: r.phase, game: r.selectedGame, teams };
  kioskBusy(r.phase !== 'lobby');
}

/** Starts the sound without a click; refused (or no sound card yet): on without it, try again. */
export function kioskSound(audio: {
  ready: boolean;
  ctx: unknown;
  autostart(): Promise<boolean>;
  unlock(): void;
}) {
  const start = () => {
    if (audio.ready) return;
    if (audio.ctx) audio.unlock();
    else void audio.autostart().catch(() => {});
  };
  start();
  setInterval(start, 15_000);
}

// ------------------------------------------------------------ the start page

/** Who hosts, from the address: `#vip=<name>&pin=<PIN>`. */
export function kioskLogin(hash: string): { vip: string | null; pin: string | undefined } {
  const p = new URLSearchParams(hash.replace(/^#/, ''));
  return { vip: p.get('vip'), pin: p.get('pin') ?? undefined };
}

interface Vip {
  id: string;
  name: string;
}
/** The answer of a request (ApiCall); `code`: the lobby that opens now. */
type Answer = { ok: boolean; status?: number; error?: string; retry?: number; code?: string };

/**
 * HOST without hands: the VIP of the address – or the one still logged in – opens the lobby
 * (`openAs`: what a click on the VIP does; it leaves the page). Tries on until it worked.
 */
export async function kioskHost(
  vips: () => Promise<{ ok: boolean; vips?: Vip[]; current?: string | null }>,
  openAs: (p: Vip, pin?: string) => Promise<Answer>,
): Promise<void> {
  const { vip, pin } = kioskLogin(location.hash);
  for (let n = 0; ; n++) {
    let wait = backoff(n);
    try {
      const r = await vips();
      if (!r.ok) throw new Error('vips');
      const same = (a: string) => a.toLowerCase() === vip?.toLowerCase();
      const p = r.vips?.find((x) => (vip ? same(x.name) || x.id === vip : x.id === r.current));
      if (!p || (p.id !== r.current && !pin)) kioskStatus(t('kiosk.login'));
      else {
        const a = await openAs(p, pin);
        if (a.code) return;
        if (a.error === 'bad_pin') {
          // rarely: five wrong PINs in 15 minutes lock the VIP everywhere (LOCK_RULES)
          wait = 10 * 60_000;
          kioskStatus(t('kiosk.badPin', { name: p.name }));
        } else if (a.error === 'locked') {
          wait = Math.max(wait, (a.retry ?? 60) * 1_000);
          kioskStatus(t('kiosk.badPin', { name: p.name }));
        } else kioskStatus(t('kiosk.offline'));
      }
    } catch {
      kioskStatus(t('kiosk.offline'));
    }
    await sleep(wait);
  }
}

/** Why a demo in `frame` ended ('lost': nothing heard of it any more, e.g. it never loaded). */
const demoEnd = (frame: HTMLIFrameElement) =>
  new Promise<string>((res) => {
    let timer: ReturnType<typeof setTimeout>;
    const finish = (reason: string) => {
      clearTimeout(timer);
      window.removeEventListener('message', onMsg);
      res(reason);
    };
    const alive = () => {
      clearTimeout(timer);
      timer = setTimeout(() => finish('lost'), 20_000);
    };
    const onMsg = (e: MessageEvent) => {
      if (e.source !== frame.contentWindow) return;
      alive();
      if (e.data?.partyslopDemo === 'end') finish(String(e.data.reason));
    };
    window.addEventListener('message', onMsg);
    alive();
  });

/**
 * DEMO without hands: one game after the other, for ever. `open` is a click on a game in the demo
 * list; `seen` gets the version of each demo's page – the running server's.
 */
export async function kioskDemo<G>(
  games: () => Promise<{ ok: boolean; games?: G[] }>,
  open: (g: G) => { frame: HTMLIFrameElement; close(): void },
  seen: (version: string | undefined) => void,
): Promise<void> {
  let next = Math.floor(Math.random() * 1000);
  for (let fails = 0; ;) {
    const r = await kioskRetry(async () => {
      const a = await games();
      if (!a.ok) throw new Error('demo');
      return a;
    });
    if (!r.games?.length) {
      kioskStatus(t('demo.off'));
      await sleep(backoff(fails++));
      continue;
    }
    kioskStatus(null);
    kioskBusy(true);
    const demo = open(r.games[next++ % r.games.length]);
    const reason = await demoEnd(demo.frame);
    seen(
      demo.frame.contentDocument?.querySelector<HTMLMetaElement>('meta[name="ps-version"]')
        ?.content,
    );
    kioskBusy(false);
    fails = reason === 'time' || reason === 'done' ? 0 : fails + 1;
    // 'replaced': somebody at this address watches a demo of their own – let them
    await sleep(reason === 'replaced' ? 70_000 : Math.max(5_000, backoff(fails)));
    demo.close();
  }
}
