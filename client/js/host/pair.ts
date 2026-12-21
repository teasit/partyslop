import { clear, h, sleep } from '../common/dom.js';
import { t } from '../common/i18n.js';
import { connect } from '../common/ws.js';
import { wordmark } from '../common/brand.js';
import { goTo, tvStatus, untilWorks } from '../common/unattended.js';
import { refreshAlone } from '../common/update.js';
import type { HostToServer, ServerToPairing } from '/shared/protocol.js';

/**
 * 📺 PAIRING (/tv): a TV without a host login shows a lobby code nobody hosts yet. The VIP who scans
 * it opens the lobby on their phone, and this screen goes on to /tv/<CODE> as the lobby's TV – sound
 * and picture, no buttons (Socket.paired). The code lives as long as this connection; a new one
 * brings a new code. Back here when the lobby closes. Never returns: it leaves the page.
 */
export async function pairTv(): Promise<never> {
  const { code } = await untilWorks(async () => {
    const r = await fetch('/api/tv', { method: 'POST' });
    if (!r.ok) throw new Error(`tv ${r.status}`);
    return (await r.json()) as { code: string | null };
  });
  // paired before, and that lobby is still open (the TV was switched off and on)
  if (code) return goTo(`/tv/${code}`);

  const app = document.getElementById('app')!;
  document.body.classList.add('pairing');
  const codeEl = h('div.code');
  const qr = h('div.qr');
  const urlEl = h('div.url');
  const card = h('div.panel.join-panel.hidden', codeEl, qr, urlEl);
  clear(app).append(
    h(
      'div.screen.center-screen.pair-screen',
      wordmark('logo'),
      card,
      h('h2', t('pair.title')),
      h('div.muted', t('pair.hint')),
    ),
  );
  refreshAlone(true);
  connect<ServerToPairing, HostToServer>(
    (m) => {
      if (m.t === 'paired') return void goTo(`/tv/${m.code}`);
      if (m.t !== 'pairing') return;
      codeEl.textContent = m.code;
      urlEl.textContent = m.url.replace(/^https?:\/\//, '').replace(/\/[^/]*$/, '');
      clear(qr).append(
        h('img.px', { alt: m.url, src: `data:image/svg+xml,${encodeURIComponent(m.qr)}` }),
      );
      card.classList.remove('hidden');
      tvStatus(null);
    },
    {
      path: '/ws/pair',
      staleMs: 15_000,
      // the code is gone with the connection: nobody should scan it any more
      onClose: () => {
        card.classList.add('hidden');
        tvStatus(t('pair.offline'));
      },
      // no cookie of this TV: the browser refuses them
      onFinal: () => {
        card.classList.add('hidden');
        tvStatus(t('pair.cookies'));
        void sleep(15_000).then(() => goTo('/tv'));
      },
    },
  );
  return new Promise<never>(() => {});
}
