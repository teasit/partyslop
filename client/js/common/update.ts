import { h } from './dom.js';
import { t } from './i18n.js';
import { pageVersion } from './assets.js';
import { backoff, isLeaving, serverUp } from './unattended.js';

/**
 * UPDATE PENDING: every websocket connection starts with the version of the running server
 * (VersionMsg, server/ws.ts). One that differs from the page's own (`ps-version`, server/web.ts)
 * means the server was updated and restarted while this page stayed open – its code may no longer
 * fit. A prompt covers the page until it is refreshed – a TV refreshes by itself (refreshAlone). An
 * update that is only available (a new image in the registry, not running yet) changes nothing here:
 * only the running server counts.
 */
let shown = false;
const refresh = () => location.reload();

/** The server's version, told on every (re)connect (./ws.ts). */
export function checkVersion(server: unknown) {
  const own = pageVersion();
  // outside a built page (dev pages without a build) there is nothing to compare
  if (typeof server !== 'string' || !server || !own) return;
  if (idle !== null) return offer(server === own ? null : server);
  if (shown || server === own) return;
  shown = true;
  showUpdatePending();
}

function showUpdatePending() {
  const title = t('common.update.title');
  const btn = h('button.btn.big.yellow', { onclick: refresh }, t('common.update.refresh'));
  document.body.append(
    h(
      'div.update-pending',
      { role: 'alertdialog', 'aria-modal': 'true', 'aria-label': title },
      h('div.panel.update-box', h('h2', title), h('p', t('common.update.text')), btn),
    ),
  );
  btn.focus();
  // the page below is out of reach: its key handlers get nothing, focus stays on the button
  // (no preventDefault for other keys – F5 / Ctrl+R refresh as well)
  addEventListener(
    'keydown',
    (e) => {
      if (e.target === btn && e.key !== 'Tab') return;
      e.stopImmediatePropagation();
      if (e.key === 'Tab' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        btn.focus();
      }
    },
    true,
  );
}

// ------------------------------------------------------- without a click

const KEY = 'partyslop.update';

/** The wait before an update that was already applied `tries` times: at once, then 1 min … 1 h. */
export const updateDelay = (tries: number) =>
  tries ? backoff(tries - 1, 60_000, 3_600_000) : 1_000;

/** How often this tab already refreshed for `version` – without a storage to tell: assume often. */
function triesOf(version: string): number {
  try {
    const [v, n] = JSON.parse(sessionStorage.getItem(KEY) || '[]');
    const tries = v === version ? Number(n) || 0 : 0;
    sessionStorage.setItem(KEY, JSON.stringify([version, tries]));
    return tries;
  } catch {
    return 5;
  }
}

/** null: a page with a prompt; else whether nothing runs that a refresh would disturb */
let idle: boolean | null = null;
let offered: string | null = null;
let due: (() => void) | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

/**
 * A TV page: maybe nobody can press the prompt's button. It refreshes by itself as soon as it is
 * idle (`on`: no game runs). An update that is still offered after that waits longer each time.
 */
export function refreshAlone(on: boolean) {
  idle = on;
  void run();
}

function offer(version: string | null) {
  // every reconnect tells it again
  if (version === offered) return;
  offered = version;
  due = null;
  clearTimeout(timer);
  if (!version) return;
  const tries = triesOf(version);
  timer = setTimeout(() => {
    due = () => {
      try {
        sessionStorage.setItem(KEY, JSON.stringify([version, tries + 1]));
      } catch {
        /* see triesOf */
      }
      refresh();
    };
    void run();
  }, updateDelay(tries));
}

async function run() {
  // (the page it leaves for is the new version anyway)
  if (!due || !idle || isLeaving()) return;
  await serverUp();
  // a game may have started meanwhile
  if (idle && !isLeaving()) due?.();
}
