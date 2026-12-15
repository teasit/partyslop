/**
 * A PC and a phone with one profile: in the lobby of a motion game the PC shows a QR code that
 * brings the player's phone in (one-time link, /api/profile/pair), or that the phone is there.
 * Used by the player page and the desk on a PC (/tv/<CODE>?play).
 */
import { h, clear, toast } from './dom.js';
import { t } from './i18n.js';
import { emojiImg } from './pixel.js';

/** The PC's phone is connected: it plays the motion game, this screen shows it. */
export function phoneReady(): HTMLElement {
  return h('div.panel.motion-hint', emojiImg('📱', 28), h('div', t('player.pair.ready')));
}

/** A PC in the lobby of a motion game: a QR code that brings the player's phone in. */
export function pairPanel(): HTMLElement {
  const box = h('div.pair-box');
  const ask = async () => {
    const r = await fetch('/api/profile/pair', { method: 'POST' }).catch(() => null);
    const j = r?.ok ? ((await r.json().catch(() => null)) as { url?: string } | null) : null;
    if (!j?.url) return toast(t('errors.generic'), { cls: 'err' });
    const url = `${location.origin}${j.url}`;
    clear(box);
    box.append(
      h('img.pair-qr', { src: `/api/host/qr.svg?url=${encodeURIComponent(url)}`, alt: '' }),
      h('div.muted.pair-url', url),
    );
  };
  return h(
    'div.panel.motion-hint.pair',
    emojiImg('📱', 28),
    h('div', t('player.pair.text')),
    box,
    h('button.btn.yellow', { onclick: () => void ask() }, t('player.pair.button')),
  );
}
