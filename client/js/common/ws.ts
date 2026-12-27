import { clock, syncOver } from './clock.js';
import { checkVersion } from './update.js';

/** Server time (ms) – synced over every connection, see ./clock.ts. */
export { serverNow } from './clock.js';

/**
 * For sockets not made with connect (the demo page): feeds a server message into the clock and
 * swallows the clock's own answers (true: the message was one of them).
 */
export const syncClock = (m: { t?: string; c?: number; now?: number }): boolean => {
  if (m.t === 'time' && typeof m.c === 'number' && m.now) {
    clock.sample(m.c, m.now);
    return true;
  }
  clock.hint(m.now);
  return false;
};

/**
 * Close codes that end the connection for good: 4001 profile, 4002 auth, 4003 idle, 4004 lobby
 * closed, 4005 lobby locked, 4401 host login needed, 4403 the lobby belongs to another VIP.
 */
export const FINAL_CODES = [4001, 4002, 4003, 4004, 4005, 4401, 4403];

export interface ConnectOptions {
  onOpen?: () => void;
  onClose?: () => void;
  /** the server ended the connection for good (see FINAL_CODES) */
  onFinal?: (code: number, reason: string) => void;
  query?: (() => string | null) | null;
  /** websocket path (default /ws; host screens use /ws/host, read-only TV views /ws/tv) */
  path?: string;
  /** nothing from the server for this long (it answers the clock every 4 s): connect anew */
  staleMs?: number;
}

export interface Connection<Out> {
  send(obj: Out): void;
  close(): void;
}

/**
 * Auto-reconnecting websocket. `query()` returns the query string (e.g. "room=ABCDE") – asked
 * on every (re)connect. In: what the server sends, Out: what we send.
 */
export function connect<In extends { now?: number }, Out = unknown>(
  onMsg: (m: In) => void,
  { onOpen, onClose, onFinal, query = null, path = '/ws', staleMs = 0 }: ConnectOptions = {},
): Connection<Out> {
  let ws: WebSocket;
  let retry = 0;
  let stopped = false;
  /** the page went (pagehide): no reconnecting until it is shown again */
  let away = false;
  let reconnect: ReturnType<typeof setTimeout> | undefined;
  let stopSync = () => {};
  let heard = 0;
  const queue: string[] = [];

  function open() {
    const q = query?.();
    heard = performance.now();
    ws = new WebSocket(
      `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${path}${q ? `?${q}` : ''}`,
    );
    ws.onopen = () => {
      retry = 0;
      while (queue.length) ws.send(queue.shift()!);
      // a new connection may take another route: sample the clock afresh
      clock.reset();
      stopSync();
      stopSync = syncOver((m) => ws.readyState === 1 && ws.send(JSON.stringify(m)));
      onOpen?.();
    };
    ws.onmessage = (e) => {
      heard = performance.now();
      let m: In;
      try {
        m = JSON.parse(e.data);
      } catch {
        return;
      }
      if (syncClock(m as { t?: string; c?: number; now?: number })) return;
      // the server's version (first message of every connection): an update pending? (./update.ts)
      const v = m as { t?: string; v?: unknown };
      if (v.t === 'version') return checkVersion(v.v);
      onMsg(m);
    };
    ws.onclose = (e) => {
      stopSync();
      if (stopped) return;
      if (FINAL_CODES.includes(e.code)) {
        stopped = true;
        onFinal?.(e.code, e.reason);
        return;
      }
      onClose?.();
      if (!away) reconnect = setTimeout(open, Math.min(4000, 300 * 2 ** retry++));
    };
  }
  open();
  // a server without power or Wi-Fi says no goodbye, and close() alone waits another minute for it
  if (staleMs)
    setInterval(() => {
      // (a hidden tab's timers sleep: it asks too rarely to tell)
      if (document.hidden) heard = performance.now();
      if (ws.readyState > 1 || performance.now() - heard < staleMs) return;
      const closed = ws.onclose;
      ws.onclose = ws.onmessage = ws.onopen = null;
      ws.close();
      closed?.call(ws, new CloseEvent('close', { code: 1006 }));
    }, 1_000);

  // The page goes (another page, 🎮 Mitspielen, 📺): the connection goes with it at once. A page the
  // browser keeps for "back" (bfcache) is frozen with its socket open – the server would still count
  // it (a TV that holds the sound of the PC page for HOST_TIMEOUT) until its heartbeats are missed.
  // Back again from that cache: a new connection.
  globalThis.addEventListener?.('pagehide', () => {
    if (stopped || away) return;
    away = true;
    clearTimeout(reconnect);
    stopSync();
    ws.close();
  });
  globalThis.addEventListener?.('pageshow', () => {
    if (!away || stopped) return;
    away = false;
    retry = 0;
    open();
  });

  return {
    send(obj: Out) {
      const s = JSON.stringify(obj);
      if (ws.readyState === 1) ws.send(s);
      else if (queue.length < 20) queue.push(s);
    },
    close() {
      stopped = true;
      stopSync();
      ws.close();
    },
  };
}
