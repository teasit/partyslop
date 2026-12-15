// A VIP phone casts the host screen of its lobby to a Chromecast (Google Cast Web Sender SDK).
// The phone never shows the TV picture itself: it sends a one-time token to the partyslop receiver
// (/cast, client/js/cast/main.ts), which logs in as the VIP's TV and shows /tv/<CODE> as the host
// screen. After that the Chromecast doesn't need the phone any more – see docs/chromecast.md.

/** the message channel between phone and receiver (same name in client/js/cast/main.ts) */
export const CAST_NS = 'urn:x-cast:partyslop';
const SDK = 'https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1';

type Win = Window & { __onGCastApiAvailable?: (ok: boolean) => void; cast?: any; chrome?: any };
const w = window as Win;

let loading: Promise<boolean> | null = null;
let ready = false;

/**
 * Loads the Cast SDK once; false where casting is not possible (no Chrome, iOS, not HTTPS …).
 * `appId` is the receiver app registered in the Google Cast developer console (CAST_APP_ID).
 */
export function castAvailable(appId: string): Promise<boolean> {
  if (!loading) {
    loading = new Promise<boolean>((resolve) => {
      if (!window.isSecureContext) return resolve(false);
      const timer = setTimeout(() => resolve(false), 8000);
      w.__onGCastApiAvailable = (ok) => {
        clearTimeout(timer);
        if (ok) {
          try {
            w.cast.framework.CastContext.getInstance().setOptions({
              receiverApplicationId: appId,
              autoJoinPolicy: w.chrome.cast.AutoJoinPolicy.ORIGIN_SCOPED,
            });
            ready = true;
          } catch {
            ok = false;
          }
        }
        resolve(ok);
      };
      const s = document.createElement('script');
      s.src = SDK;
      s.onerror = () => {
        clearTimeout(timer);
        resolve(false);
      };
      document.head.append(s);
    });
  }
  return loading;
}

export type CastResult =
  | { ok: true; code: string }
  | { ok: false; error: 'cancel' | 'unavailable' | 'failed' | 'timeout' | string };

/**
 * Lets the user pick a Chromecast (the browser's device picker) and hands it the lobby:
 * `getToken` asks the server for a fresh one-time token only once a device was picked
 * (tokens are valid for two minutes). Resolves when the receiver confirms.
 */
export async function castLobby(getToken: () => Promise<string | null>): Promise<CastResult> {
  if (!ready) return { ok: false, error: 'unavailable' };
  const ctx = w.cast.framework.CastContext.getInstance();
  try {
    // a session that is still open (the receiver already runs) is reused
    if (!ctx.getCurrentSession()) await ctx.requestSession();
  } catch (e) {
    return { ok: false, error: e === 'cancel' ? 'cancel' : 'failed' };
  }
  const session = ctx.getCurrentSession();
  if (!session) return { ok: false, error: 'cancel' };
  const token = await getToken();
  if (!token) return { ok: false, error: 'failed' };
  return new Promise<CastResult>((resolve) => {
    const done = (r: CastResult) => {
      clearTimeout(timer);
      try {
        session.removeMessageListener(CAST_NS, onMsg);
      } catch {
        /* ignore */
      }
      resolve(r);
    };
    // the receiver may have to start first (a few seconds on older Chromecasts)
    const timer = setTimeout(() => done({ ok: false, error: 'timeout' }), 30_000);
    const onMsg = (_ns: string, raw: string) => {
      let m: { type?: string; code?: string; error?: string };
      try {
        m = JSON.parse(raw);
      } catch {
        return;
      }
      if (m.type === 'ok' && m.code) done({ ok: true, code: m.code });
      else if (m.type === 'error') done({ ok: false, error: m.error || 'failed' });
    };
    session.addMessageListener(CAST_NS, onMsg);
    session
      .sendMessage(CAST_NS, { type: 'host', token })
      .catch(() => done({ ok: false, error: 'failed' }));
  });
}

/** The phone lets go of the Chromecast – the receiver keeps running (it doesn't need the phone). */
export function leaveCast() {
  try {
    w.cast?.framework.CastContext.getInstance().getCurrentSession()?.endSession(false);
  } catch {
    /* ignore */
  }
}
