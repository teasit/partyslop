import { toast } from './dom.js';
import { t } from './i18n.js';
import { emojiImg } from './pixel.js';

/**
 * Inviting to a lobby: its link, its QR code, copying and sharing it – the TV lobby and the VIP
 * remote on the phone use the same.
 */

/** The link into a lobby: `<joinUrl>/<code>` (joinUrl: PUBLIC_URL or the address the server guessed). */
export const lobbyLink = (joinUrl: string, code: string) => `${joinUrl}/${code}`;

/** The QR code of a link (an SVG the server draws; for host screens and devices in an open lobby). */
export const qrSrc = (url: string) => `/api/host/qr.svg?url=${encodeURIComponent(url)}`;

/** Copies the link, with a toast (the clipboard API needs HTTPS, which the deployment has). */
export async function copyLink(url: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(url);
    toast(t('lobby.copied'), { icon: emojiImg('📋', 20) });
    return true;
  } catch {
    toast(t('lobby.copyFailed'));
    return false;
  }
}

/** The phone's share sheet (messenger, mail …) – or, where there is none, copies the link. */
export async function shareLink(url: string, text: string): Promise<void> {
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: 'PARTYSLOP', text, url });
      return;
    } catch (e) {
      // closed by the user: nothing to do
      if ((e as Error)?.name === 'AbortError') return;
    }
  }
  await copyLink(url);
}
