import { h, sleep } from './dom.js';
import { t } from './i18n.js';

/**
 * For the TV pages: nobody may be there to click "try again" (a box behind the TV without mouse and
 * keyboard) – they wait for the server by themselves.
 */

/** The wait before try n (0, 1, 2 …): doubles up to `cap`. */
export const backoff = (n: number, base = 1_000, cap = 30_000) => Math.min(cap, base * 2 ** n);

let statusEl: HTMLElement | null = null;
/** A short line over the page, until the next one; null: none. */
export function tvStatus(text: string | null) {
  statusEl?.remove();
  statusEl = text ? h('div.tv-status.panel', text) : null;
  if (statusEl) document.body.append(statusEl);
}

/** Tries until it works; meanwhile the screen says that the server can't be reached. */
export async function untilWorks<T>(fn: () => Promise<T>): Promise<T> {
  for (let n = 0; ; n++) {
    try {
      const r = await fn();
      if (n) tvStatus(null);
      return r;
    } catch {
      const text = t('pair.offline');
      // (before the translations are there: no words)
      tvStatus(text === 'pair.offline' ? '📡 …' : text);
      await sleep(backoff(n));
    }
  }
}

let up: Promise<void> | null = null;
/**
 * For a page that is about to leave (goTo, a refresh): waits for the server – a page opened without
 * it is the browser's error page, for good. Everybody who waits shares one check.
 *
 * What the page was still loading when the server went (the lobby's pictures) can hang for minutes,
 * and a browser has six connections per server: the check would wait in line behind it, with the
 * server long back. So before another try the page gives up on what it still loads.
 */
export function serverUp(): Promise<void> {
  let again = false;
  up ??= untilWorks(async () => {
    if (again) window.stop();
    again = true;
    const r = await fetch('/healthz', { cache: 'no-store', signal: AbortSignal.timeout(5_000) });
    if (!r.ok) throw new Error(`healthz ${r.status}`);
  }).finally(() => (up = null));
  return up;
}

let leaving = false;
/** goTo was called: another reason to leave (a refresh) must not get in its way. */
export const isLeaving = () => leaving;

/** Leaves for another address of this site, once the server is there. Never returns. */
export async function goTo(url: string): Promise<never> {
  leaving = true;
  await serverUp();
  location.replace(url);
  return new Promise<never>(() => {});
}
