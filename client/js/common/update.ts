import { h } from './dom.js';
import { t } from './i18n.js';
import { pageVersion } from './assets.js';

/**
 * UPDATE PENDING: every websocket connection starts with the version of the running server
 * (VersionMsg, server/ws.ts). One that differs from the page's own (`ps-version`, server/web.ts)
 * means the server was updated and restarted while this page stayed open – its code may no longer
 * fit. A prompt covers the page until it is refreshed. An update that is only available (a new
 * image in the registry, not running yet) changes nothing here: only the running server counts.
 */
let shown = false;

/** The server's version, told on every (re)connect (./ws.ts). */
export function checkVersion(server: unknown) {
  const own = pageVersion();
  // outside a built page (dev pages without a build) there is nothing to compare
  if (shown || typeof server !== 'string' || !server || !own || server === own) return;
  shown = true;
  showUpdatePending();
}

function showUpdatePending() {
  const title = t('common.update.title');
  const btn = h(
    'button.btn.big.yellow',
    { onclick: () => location.reload() },
    t('common.update.refresh'),
  );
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
