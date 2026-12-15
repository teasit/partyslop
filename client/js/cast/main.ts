// The Google Cast receiver (/cast): a Chromecast runs this page when a VIP phone casts its lobby
// (client/js/player/cast.ts). The phone sends a one-time token; the receiver trades it for its own
// host login and shows the shared screen of the lobby (/tv/<CODE>?cast=1) in a full-screen frame:
// with the claimed login of the lobby's VIP that is the host screen (GET /api/tv). The receiver keeps
// running when the phone disconnects; it beats as the owner's host screen, so the lobby stays open.
import { h, clear } from '../common/dom.js';
import { loadI18n, t } from '../common/i18n.js';
import { emojiImg } from '../common/pixel.js';

/** same name as in client/js/player/cast.ts */
const CAST_NS = 'urn:x-cast:partyslop';

await loadI18n();

const wait = document.getElementById('cast-wait')!;
const frame = document.getElementById('cast-frame') as HTMLIFrameElement;
clear(wait).append(
  h('div.logo', t('app.name')),
  h('h2', emojiImg('📡', 28), ` ${t('cast.waiting')}`),
  h('div.muted', t('cast.waitingHint')),
);

let current: string | null = null;

/** A token from a phone: log in as the VIP's TV and show that lobby. */
async function claim(
  token: unknown,
): Promise<{ type: 'ok'; code: string } | { type: 'error'; error: string }> {
  const r = await fetch('/api/host/cast/claim', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  }).catch(() => null);
  const data = (await r?.json().catch(() => null)) as { code?: string; error?: string } | null;
  if (!r?.ok || !data?.code) return { type: 'error', error: data?.error || 'failed' };
  // a new lobby (or the first one): load its host screen – the same lobby again keeps running
  if (data.code !== current) {
    current = data.code;
    frame.src = `/tv/${data.code}?cast=1`;
  }
  document.body.classList.add('casting');
  return { type: 'ok', code: data.code };
}

/* the Cast receiver SDK has no types here */
const cast = (window as unknown as { cast?: any }).cast;
if (cast?.framework) {
  const ctx = cast.framework.CastReceiverContext.getInstance();
  ctx.addCustomMessageListener(
    CAST_NS,
    async (e: { senderId: string; data: { type?: string; token?: string } }) => {
      if (e.data?.type !== 'host') return;
      const reply = await claim(e.data.token);
      ctx.sendCustomMessage(CAST_NS, e.senderId, reply);
    },
  );
  const opts = new cast.framework.CastReceiverOptions();
  // the lobby must stay on the TV after the phone left (or locked its screen)
  opts.disableIdleTimeout = true;
  // no media playback through Cast: don't load the media players
  opts.skipPlayersLoad = true;
  opts.statusText = 'PARTY SLOP';
  opts.customNamespaces = { [CAST_NS]: cast.framework.system.MessageType.JSON };
  ctx.start(opts);
}
