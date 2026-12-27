import type { Server } from 'node:http';
import { WebSocketServer, type RawData } from 'ws';
import { clientIp } from './util.ts';
import { web } from './app.ts';
import { frame, type Unstamped } from './room.ts';
import { qrSvg } from './qr.ts';
import type { Deps, PlayerSocket, Socket } from './types.ts';
import type {
  HostToServer,
  PlayerToServer,
  ServerToPairing,
  VersionMsg,
} from '../shared/protocol.ts';

export function attachWs(server: Server, role: 'player' | 'host', deps: Deps): WebSocketServer {
  const { config, auth, store } = deps;
  const rooms = deps.rooms!;
  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });

  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    // demo mode (player port only): no login, an isolated room with bots – see server/demo.ts
    const demo = url.pathname === '/ws/demo';
    // the host screen of a lobby (/tv/<CODE> of its VIP) – needs a VIP host login, see Auth.hostSession
    const hosting = url.pathname === '/ws/host';
    // the read-only TV view (/tv/<CODE>): any device that entered the lobby code
    const viewing = url.pathname === '/ws/tv';
    // a TV without a lobby (/tv): gets a code to show and hears when a VIP opened the lobby with it
    const pairing = url.pathname === '/ws/pair';
    // the admin port has no websockets (the admin page polls its overview)
    if (role !== 'player' || (url.pathname !== '/ws' && !demo && !hosting && !viewing && !pairing))
      return socket.destroy();
    // Block cross-site websocket hijacking
    const origin = req.headers.origin;
    if (origin && !config.trustProxy) {
      try {
        if (new URL(origin).host !== req.headers.host) return socket.destroy();
      } catch {
        return socket.destroy();
      }
    }
    wss.handleUpgrade(req, socket, head, (client) => {
      const ws: Socket = client;
      ws.lastPong = Date.now();
      ws.on('pong', (data) => {
        const now = Date.now();
        ws.lastPong = now;
        // our ping carries the time it was sent: the round trip of this connection
        const sent = Number(String(data));
        if (sent > 0 && sent <= now) ws.rtts = [...(ws.rtts || []), now - sent].slice(-5);
      });
      ws.on('error', () => {});
      if (demo) {
        deps.demos!.start(
          ws,
          String(url.searchParams.get('game') || ''),
          clientIp(req, config.trustProxy),
        );
        return;
      }
      // the version of this server, first and before any close below (a lobby gone with the
      // restart): a page loaded before an update asks for a refresh (client/js/common/update.ts)
      ws.send(frame({ t: 'version', v: web.version() } satisfies VersionMsg));
      // messages are untrusted JSON: parsed here, every handler checks the fields it uses
      const handle =
        <M>(fn: (msg: M) => unknown) =>
        (data: RawData) => {
          let msg;
          try {
            msg = JSON.parse(String(data));
          } catch {
            return;
          }
          if (!msg || typeof msg !== 'object') return;
          const failed = (e: unknown) => console.error(`[ws:${hosting ? 'host' : 'player'}]`, e);
          try {
            // most handlers are done at once: no promise per pad message
            const r = fn(msg);
            if (r instanceof Promise) r.catch(failed);
          } catch (e) {
            failed(e);
          }
        };

      if (pairing) {
        const tv = auth.tv(req);
        if (!tv) return ws.close(4401, 'no_cookie');
        const send = (m: Unstamped<ServerToPairing>) => ws.readyState === 1 && ws.send(frame(m));
        const code = rooms.reserve({
          tv,
          ip: clientIp(req, config.trustProxy),
          opened: () => send({ t: 'paired', code: code! }),
        });
        if (!code) return ws.close(1013, 'too_many');
        ws.on('close', () => rooms.release(code));
        ws.hostHeader = req.headers.host;
        const url = `${rooms.profiles.joinUrl(ws)}/${code}`;
        send({ t: 'pairing', code, url, qr: qrSvg(url) });
        ws.on(
          'message',
          handle((msg: HostToServer) => {
            if (msg.t === 'time' && Number.isFinite(msg.c)) send({ t: 'time', c: msg.c });
          }),
        );
        return;
      }

      if (hosting) {
        const session = auth.hostSession(req);
        // paired with this lobby: its TV without a host login (the owner's own login beats it)
        const own = rooms.ofTv(auth.tv(req), url.searchParams.get('room'));
        if (own && session?.rec.profileId !== own.owner) {
          ws.hostHeader = req.headers.host;
          ws.paired = true;
          own.addHost(ws);
          ws.on(
            'message',
            handle((msg: HostToServer) => {
              own.hostAlive(ws);
              return own.onPairedMessage(ws, msg);
            }),
          );
          ws.on('close', () => own.removeHost(ws));
          return;
        }
        if (!session) return ws.close(4401, 'host_login');
        // the lobby in the URL (/tv/ABCDE) – only its VIP may show it
        const room = rooms.forHost(url.searchParams.get('room'), session.rec.profileId);
        if (!room) return ws.close(4403, 'not_owner');
        session.rec.lastSeen = Date.now();
        ws.hostHeader = req.headers.host;
        ws.hostPid = session.rec.profileId;
        room.addHost(ws);
        ws.on(
          'message',
          handle((msg: HostToServer) => {
            room.hostAlive(ws);
            return room.onHostMessage(ws, msg);
          }),
        );
        ws.on('close', () => room.removeHost(ws));
        return;
      }

      if (viewing) {
        const dev = auth.device(req);
        if (!dev) return ws.close(4002, 'unauthorized');
        const room = rooms.get(String(url.searchParams.get('room') || '').toUpperCase());
        if (!room) return ws.close(4004, 'closed');
        if (dev.rec.room !== room.code) return ws.close(4002, 'unauthorized');
        ws.hostHeader = req.headers.host;
        ws.viewer = true;
        ws.sessionPid = auth.hostSession(req)?.rec.profileId;
        ws.devicePid = dev.rec.profileId || undefined;
        room.addHost(ws);
        // read-only: only Kritzeln's canvas re-sync (needed to draw the picture so far), the
        // clock sync and the question for a game's settings (the lobby's settings step, shown to
        // the asker alone) get through – and, from the lobby's speaker (no TV: the owner's phone), the
        // sound the phones play and that Song Quiz' clip is on (the countdown waits for it)
        ws.on(
          'message',
          handle((msg: HostToServer) => {
            if (
              msg.t === 'time' ||
              msg.t === 'settings' ||
              (msg.t === 'game' && (msg as { a?: unknown }).a === 'sync')
            )
              return room.onHostMessage(ws, msg);
            const playing = msg.t === 'game' && (msg as { a?: unknown }).a === 'playing';
            if ((msg.t === 'sfx' || msg.t === 'audio' || playing) && room.isSpeaker(ws))
              return room.onHostMessage(ws, msg);
            // the lobby's owner in the player page on a PC: the TV lobby's buttons
            return room.onPanelMessage(ws, msg);
          }),
        );
        ws.on('close', () => room.removeHost(ws));
        return;
      }

      const dev = auth.device(req);
      if (!dev) return ws.close(4002, 'unauthorized');
      const pid = dev.rec.profileId;
      if (!pid || !store.profile(pid)) return ws.close(4001, 'no_profile');
      // phones join the lobby they entered the code for
      const code = String(url.searchParams.get('room') || dev.rec.room || '').toUpperCase();
      const room = rooms.get(code);
      if (!room) return ws.close(4004, 'closed');
      if (dev.rec.room !== room.code) return ws.close(4002, 'unauthorized');
      // guest profiles only exist in their own lobby
      if (store.profile(pid)?.guest && !room.guests.has(pid)) return ws.close(4001, 'no_profile');
      if (!room.mayJoin(pid)) return ws.close(4005, 'locked');
      // the address the phone uses: the VIP remote's invite link when there is no PUBLIC_URL
      ws.hostHeader = req.headers.host;
      // a phone (motion sensors): next to a PC with the same profile it plays the motion games
      (ws as PlayerSocket).phone = url.searchParams.get('dev') === 'phone';
      const player = room.addPlayer(ws, pid);
      ws.on(
        'message',
        handle((msg: PlayerToServer) => room.onPlayerMessage(player, msg)),
      );
      ws.on('close', () => room.removePlayer(player));
    });
  });

  // A protocol ping every 2 s (browsers answer it by themselves, even in the background): measures
  // the round trip of every connection (ctx.latency, fair timing – server/kit/timing.ts) and finds
  // dead ones (no answer for 20 s → closed).
  const iv = setInterval(() => {
    const now = Date.now();
    for (const ws of wss.clients as Set<Socket>) {
      if (now - (ws.lastPong ?? now) > 20_000) {
        ws.terminate();
        continue;
      }
      ws.ping(String(now));
    }
  }, 2000);
  iv.unref();
  return wss;
}
