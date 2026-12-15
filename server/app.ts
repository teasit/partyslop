import { serveKaraokeAudio } from './games/karaoke/library.ts';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  sendJson,
  readJson,
  readBody,
  clientIp,
  cleanName,
  PALETTE,
  type HttpError,
} from './util.ts';
import { createAdminApp } from './admin.ts';
import { verifyPin, hashPin, PIN_RE, LOCK_RULES, failDelay } from './auth.ts';
import { isFaceEmotion, isSelfieView, glassesYOf } from '../shared/items.ts';
import type { Deps } from './types.ts';
import { arcadeBest, arcadeGame, recordArcade } from './arcade.ts';
import { WebApp } from './web.ts';
import { qrSvg } from './qr.ts';

/** The pages, the bundled code and public/ – compressed and cached (see server/web.ts). */
export const web = new WebApp();

function notFound(res: ServerResponse) {
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Nicht gefunden');
}

/** /ABCDE – the lobby: play in it (the QR code, the share link), for its VIP and the guests. */
const LOBBY_PATH = /^\/[A-Za-z]{5}$/;
/**
 * /tv/ABCDE – a shared screen of the lobby: the host screen for its VIP (their host login), the
 * read-only TV view for anyone else who entered the code (see GET /api/tv).
 */
const TV_PATH = /^\/tv\/[A-Za-z]{5}$/;

/**
 * The HTTP app of a port: "player" is the public app (start page with HOST/JOIN, phones, host
 * screens of VIPs), "host" the LAN-only admin page (see server/admin.ts).
 */
export function createApp(role: 'player' | 'host', deps: Deps) {
  web.setI18n(deps.i18n.bundle());
  if (role === 'host') return createAdminApp(deps, { web, notFound });
  const { config, media, auth } = deps;
  /** the device entered the code of a lobby that is still open */
  const inOpenLobby = (req: IncomingMessage) => {
    const room = auth.device(req)?.rec.room;
    return !!room && !!deps.rooms?.get(room);
  };
  return async (req: IncomingMessage, res: ServerResponse) => {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      const p = url.pathname;
      const ip = clientIp(req, config.trustProxy);
      if (req.method === 'GET' || req.method === 'HEAD') {
        if (p === '/' || p === '/index.html' || LOBBY_PATH.test(p))
          return web.sendPage(req, res, 'player');
        if (TV_PATH.test(p)) return web.sendPage(req, res, 'host');
        // the Google Cast receiver (docs/chromecast.md)
        if (p === '/cast') return web.sendPage(req, res, 'cast');
        if (p === '/demo.html') return web.sendPage(req, res, 'demo');
        if (p === '/preview.html') return web.sendPage(req, res, 'preview');
        if (p === '/i18n.json') return void web.sendI18n(req, res, url.searchParams.has('v'));
        if (p === '/healthz') return sendJson(res, 200, { ok: true });
        // songs, karaoke audio and the QR code only for host screens (a VIP's host login) and the
        // TV views of devices that joined an open lobby (/tv/<CODE>)
        const hostMedia =
          p.startsWith('/media/songs/') ||
          p.startsWith('/media/karaoke/') ||
          p === '/api/host/qr.svg';
        if (hostMedia && !auth.hostSession(req) && !inOpenLobby(req))
          return sendJson(res, 401, { error: 'host_login' });
        if (p.startsWith('/media/songs/')) {
          if (deps.music?.serve(req, res, p)) return;
          return notFound(res);
        }
        if (p.startsWith('/media/karaoke/')) {
          if (serveKaraokeAudio(req, res, p)) return;
          return notFound(res);
        }
        if (p.startsWith('/media/')) {
          if (media.serve(res, p, req)) return;
          return notFound(res);
        }
        if (p === '/api/host/qr.svg') {
          const target = String(url.searchParams.get('url') || '').slice(0, 500);
          const svg = qrSvg(target);
          res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store' });
          res.end(svg);
          return;
        }
        // the admin page only lives on the admin port
        const adminOnly =
          p === '/admin.html' || p.startsWith('/js/admin/') || p.startsWith('/assets/js/admin/');
        if (!p.startsWith('/api/') && !adminOnly && web.serveStatic(req, res, p, url.search))
          return;
      }
      if (p.startsWith('/api/host/')) return await hostApi(req, res, p, deps, ip);
      if (p.startsWith('/api/')) return await playerApi(req, res, p, deps, ip, url.searchParams);
      notFound(res);
    } catch (e) {
      const err = e as HttpError;
      if (!err.status) console.error(e);
      if (!res.headersSent)
        sendJson(res, err.status || 500, { error: err.status ? err.message : 'server_error' });
      else res.end();
    }
  };
}

/**
 * HOST on the start page: the VIP profiles, the host login (PIN – or a session that is still valid)
 * and opening a lobby. The host login is separate from the player login of the device, so a VIP
 * can host on the TV and play on their phone at the same time.
 */
async function hostApi(
  req: IncomingMessage,
  res: ServerResponse,
  p: string,
  deps: Deps,
  ip: string,
) {
  const { auth, store } = deps;
  const rooms = deps.rooms!;
  const m = req.method;
  const session = auth.hostSession(req);

  if (p === '/api/host/vips' && m === 'GET') {
    const vips = store
      .profiles()
      .filter((x) => x.vip)
      .map((x) => rooms.publicProfile(x));
    return sendJson(res, 200, { vips, current: session?.rec.profileId ?? null });
  }

  if (p === '/api/host/login' && m === 'POST') {
    const body = await readJson(req);
    const target = store.profile(String(body.id || ''));
    if (!target?.vip) return sendJson(res, 404, { error: 'not_found' });
    const profile = rooms.publicProfile(target);
    if (session?.rec.profileId === target.id) {
      // still logged in – a session from the player login gets its own host cookie
      if (session.hash) return sendJson(res, 200, { profile });
      return sendJson(res, 200, { profile }, { 'Set-Cookie': auth.issueHost(req, target.id) });
    }
    // same brute force protection as the VIP login on phones
    const wait = Math.max(auth.lockedFor(`pin:${target.id}`), auth.lockedFor(`pin-ip:${ip}`));
    if (wait) return sendJson(res, 429, { error: 'locked', retry: Math.ceil(wait / 1000) });
    if (!verifyPin(body.pin, target.vip)) {
      auth.fail(`pin:${target.id}`, LOCK_RULES.pinProfile);
      auth.fail(`pin-ip:${ip}`, LOCK_RULES.pinIp);
      await failDelay();
      return sendJson(res, 403, { error: 'bad_pin' });
    }
    auth.clearFailures(`pin:${target.id}`);
    if (session?.hash) auth.endHost(req);
    return sendJson(res, 200, { profile }, { 'Set-Cookie': auth.issueHost(req, target.id) });
  }

  if (p === '/api/host/logout' && m === 'POST')
    return sendJson(res, 200, { ok: true }, { 'Set-Cookie': auth.endHost(req) });

  // A Chromecast trades the one-time token from a VIP phone for its own host login: from then on
  // it is a host screen of that VIP's lobby (/tv/<CODE>, see docs/chromecast.md). A lobby that
  // closed in the meantime opens again with its code.
  if (p === '/api/host/cast/claim' && m === 'POST') {
    const wait = Math.max(auth.lockedFor(`code-m:${ip}`), auth.lockedFor(`code-h:${ip}`));
    if (wait) return sendJson(res, 429, { error: 'too_many', retry: Math.ceil(wait / 1000) });
    const body = await readJson(req);
    const claim = auth.takeCastToken(body.token);
    if (!claim) {
      auth.fail(`code-m:${ip}`, LOCK_RULES.codeMinute);
      auth.fail(`code-h:${ip}`, LOCK_RULES.codeHour);
      await failDelay();
      return sendJson(res, 403, { error: 'bad_token' });
    }
    const room = rooms.forHost(claim.room, claim.profileId);
    if (!room) return sendJson(res, 409, { error: 'not_owner' });
    room.hostSeen = Date.now();
    return sendJson(
      res,
      200,
      { code: room.code },
      { 'Set-Cookie': auth.issueHost(req, claim.profileId) },
    );
  }

  if (!session) return sendJson(res, 401, { error: 'host_login' });

  if (p === '/api/host/lobby' && m === 'POST') {
    const room = rooms.create(session.rec.profileId);
    // castAppId: a phone may stream this lobby to a Chromecast (docs/chromecast.md)
    return sendJson(res, 200, { code: room.code, castAppId: deps.config.castAppId || null });
  }

  // A one-time token for the Chromecast the lobby's VIP picked on the phone (valid 2 minutes).
  if (p === '/api/host/cast' && m === 'POST') {
    if (!deps.config.castAppId) return sendJson(res, 404, { error: 'cast_off' });
    const body = await readJson(req);
    const room = rooms.forHost(
      String(body.code || '').toUpperCase() || null,
      session.rec.profileId,
    );
    if (!room) return sendJson(res, 403, { error: 'not_owner' });
    // the TV is on its way: the lobby doesn't close while the Chromecast starts
    room.hostSeen = Date.now();
    return sendJson(res, 200, {
      token: auth.castToken(session.rec.profileId, room.code),
      code: room.code,
    });
  }

  // "Exit lobby" in the phone's cast menu: only the lobby's VIP may close it.
  if (p === '/api/host/lobby/close' && m === 'POST') {
    const body = await readJson(req);
    const room = rooms.get(String(body.code || '').toUpperCase());
    if (room && room.owner === session.rec.profileId) rooms.close(room, 'closed');
    return sendJson(res, 200, { ok: true });
  }

  return sendJson(res, 404, { error: 'not_found' });
}

async function playerApi(
  req: IncomingMessage,
  res: ServerResponse,
  p: string,
  deps: Deps,
  ip: string,
  query = new URLSearchParams(),
) {
  const { auth, store, media } = deps;
  const rooms = deps.rooms!;
  const shop = deps.shop!;
  // profile helpers work across all lobbies
  const room = rooms;
  const m = req.method;
  const dev = auth.device(req);

  // /tv/<CODE>: may this device show the host screen (/ws/host) – or only the read-only view (/ws/tv)?
  // The lobby's VIP may – and any VIP for a code that is not open (it opens again, e.g. after a restart).
  if (p === '/api/tv' && m === 'GET') {
    const session = auth.hostSession(req);
    const lobby = rooms.get(query.get('code'));
    const host = !!session && (!lobby || lobby.owner === session.rec.profileId);
    return sendJson(res, 200, { host });
  }

  if (p === '/api/me' && m === 'GET') {
    // a device counts as signed in while the lobby it joined is open
    const lobby = dev?.rec.room ? rooms.get(dev.rec.room) : null;
    // the project page (REPORT_URL) for the start page's GITHUB button – empty hides it
    const repoUrl = deps.config.reportUrl;
    if (!dev || !lobby) return sendJson(res, 200, { authed: false, repoUrl });
    dev.rec.lastSeen = Date.now();
    const prof = store.profile(dev.rec.profileId);
    return sendJson(res, 200, {
      authed: true,
      repoUrl,
      room: lobby.code,
      profile: prof ? room.publicProfile(prof, lobby.sfw) : null,
      newProfiles: lobby.newProfiles,
      // the emote bar of this lobby (no 18+ emotes in SFW lobbies)
      emotes: lobby.emotes(),
      palette: PALETTE,
    });
  }

  // demo mode: the games that can be watched (no login needed)
  if (p === '/api/demo' && m === 'GET') return sendJson(res, 200, { games: deps.demos!.games() });

  if (p === '/api/auth' && m === 'POST') {
    const wait = Math.max(auth.lockedFor(`code-m:${ip}`), auth.lockedFor(`code-h:${ip}`));
    if (wait) return sendJson(res, 429, { error: 'too_many', retry: Math.ceil(wait / 1000) });
    const body = await readJson(req);
    const code = String(body.code || '')
      .toUpperCase()
      .replace(/[^A-Z]/g, '');
    const lobby = code && rooms.get(code);
    if (!lobby) {
      // only wrong codes count (a whole party behind one IP can join)
      auth.fail(`code-m:${ip}`, LOCK_RULES.codeMinute);
      auth.fail(`code-h:${ip}`, LOCK_RULES.codeHour);
      await failDelay();
      return sendJson(res, 403, { error: 'bad_code' });
    }
    if (dev) {
      // the device switches to this lobby (a profile can only be in one lobby at a time)
      if (dev.rec.room !== lobby.code && dev.rec.profileId) {
        rooms.disconnectProfile(dev.rec.profileId, 4002, 'other_lobby');
        // a guest profile stays behind in its own lobby
        if (store.profile(dev.rec.profileId)?.guest && !lobby.guests.has(dev.rec.profileId))
          dev.rec.profileId = null;
      }
      dev.rec.room = lobby.code;
      store.save();
      return sendJson(res, 200, { ok: true, room: lobby.code });
    }
    return sendJson(
      res,
      200,
      { ok: true, room: lobby.code },
      { 'Set-Cookie': auth.issue(req, lobby.code) },
    );
  }

  if (!dev) return sendJson(res, 401, { error: 'unauthorized' });
  dev.rec.lastSeen = Date.now();
  const prof = store.profile(dev.rec.profileId);
  /** the lobby this device entered the code for */
  const lobby = rooms.get(dev.rec.room);
  /** a name is taken by a saved profile or by a guest of this lobby */
  const nameTaken = (name: string, self?: string) => {
    const other = store.findByName(name) || lobby?.guestByName(name);
    return !!other && other.id !== self;
  };

  if (p === '/api/profiles/free' && m === 'GET') {
    // VIP profiles are listed too (with their ⭐) – taking one needs the PIN
    // plus the guests of this lobby that nobody uses right now (a guest who switched away can come back)
    const guests = [...(lobby?.guests || [])]
      .map((id) => store.profile(id))
      .filter((x): x is NonNullable<typeof x> => !!x);
    const list = [...store.profiles(), ...guests]
      .filter((x) => !room.isOnline(x.id) && x.id !== prof?.id)
      .map((x) => room.publicProfile(x, !!lobby?.sfw));
    return sendJson(res, 200, { profiles: list, newProfiles: lobby?.newProfiles ?? true });
  }

  if (p === '/api/profiles' && m === 'POST') {
    const body = await readJson(req);
    const name = cleanName(body.name);
    if (!name) return sendJson(res, 400, { error: 'name_empty' });
    if (nameTaken(name)) return sendJson(res, 409, { error: 'name_taken' });
    const color = PALETTE.includes(body.color) ? body.color : PALETTE[0];
    if (body.guest) {
      // a guest profile only lives in this lobby (no IP limit: a big party shares one Wi-Fi)
      if (!lobby) return sendJson(res, 409, { error: 'no_lobby' });
      const guest = lobby.addGuest(name, color);
      if (!guest) return sendJson(res, 429, { error: 'too_many_guests' });
      if (deps.config.startGold > 0) guest.gold = deps.config.startGold;
      store.bindDevice(dev.hash, guest.id);
      return sendJson(res, 200, { profile: room.publicProfile(guest, !!lobby?.sfw) });
    }
    // the VIP locked new profiles for this lobby: existing profiles and guests only
    if (lobby && !lobby.newProfiles) return sendJson(res, 403, { error: 'new_profiles_off' });
    const wait = auth.lockedFor(`profiles:${ip}`);
    if (wait) return sendJson(res, 429, { error: 'too_many', retry: Math.ceil(wait / 1000) });
    auth.fail(`profiles:${ip}`, LOCK_RULES.profiles);
    const created = store.createProfile({ name, color });
    if (deps.config.startGold > 0) created.gold = deps.config.startGold;
    store.bindDevice(dev.hash, created.id);
    return sendJson(res, 200, { profile: room.publicProfile(created, !!lobby?.sfw) });
  }

  if (p === '/api/profile/claim' && m === 'POST') {
    const body = await readJson(req);
    const target = store.profile(String(body.id || ''));
    // guests can only be taken back in their own lobby
    if (!target || (target.guest && !lobby?.guests.has(target.id)))
      return sendJson(res, 404, { error: 'not_found' });
    // VIP profiles can only be taken with their PIN (POST /api/profile/vip)
    if (target.vip) return sendJson(res, 403, { error: 'vip' });
    if (room.isOnline(target.id)) return sendJson(res, 409, { error: 'taken' });
    store.bindDevice(dev.hash, target.id);
    return sendJson(res, 200, { profile: room.publicProfile(target, !!lobby?.sfw) });
  }

  if (p === '/api/profile/vip' && m === 'POST') {
    const body = await readJson(req);
    const target = store.profile(String(body.id || ''));
    if (!target?.vip) return sendJson(res, 404, { error: 'not_found' });
    // no PIN needed when this device has the VIP's host login: a phone that just opened a lobby
    // (HOST) plays in it with the same VIP profile
    if (body.pin === undefined && auth.hostSession(req)?.rec.profileId === target.id) {
      if (room.isOnline(target.id)) room.disconnectProfile(target.id, 4001, 'vip_login');
      store.bindDevice(dev.hash, target.id);
      return sendJson(res, 200, { profile: room.publicProfile(target, !!lobby?.sfw) });
    }
    // locked: too many wrong PINs for this profile (from anywhere) or from this IP
    const wait = Math.max(auth.lockedFor(`pin:${target.id}`), auth.lockedFor(`pin-ip:${ip}`));
    if (wait) return sendJson(res, 429, { error: 'locked', retry: Math.ceil(wait / 1000) });
    if (!verifyPin(body.pin, target.vip)) {
      auth.fail(`pin:${target.id}`, LOCK_RULES.pinProfile);
      auth.fail(`pin-ip:${ip}`, LOCK_RULES.pinIp);
      await failDelay();
      return sendJson(res, 403, { error: 'bad_pin' });
    }
    auth.clearFailures(`pin:${target.id}`);
    if (room.isOnline(target.id)) room.disconnectProfile(target.id, 4001, 'vip_login');
    store.bindDevice(dev.hash, target.id);
    return sendJson(res, 200, { profile: room.publicProfile(target, !!lobby?.sfw) });
  }

  if (!prof) return sendJson(res, 409, { error: 'no_profile' });

  if (p === '/api/profile/release' && m === 'POST') {
    store.bindDevice(dev.hash, null);
    room.disconnectProfile(prof.id, 4001, 'released');
    return sendJson(res, 200, { ok: true });
  }

  // a VIP changes the own PIN (with the current one – a phone left lying around can't change it;
  // a forgotten PIN is reset on the admin page). Wrong current PINs count like wrong logins.
  if (p === '/api/profile/pin' && m === 'POST') {
    if (!prof.vip) return sendJson(res, 403, { error: 'not_vip' });
    const body = await readJson(req);
    const wait = Math.max(auth.lockedFor(`pin:${prof.id}`), auth.lockedFor(`pin-ip:${ip}`));
    if (wait) return sendJson(res, 429, { error: 'locked', retry: Math.ceil(wait / 1000) });
    if (!verifyPin(body.current, prof.vip)) {
      auth.fail(`pin:${prof.id}`, LOCK_RULES.pinProfile);
      auth.fail(`pin-ip:${ip}`, LOCK_RULES.pinIp);
      await failDelay();
      return sendJson(res, 403, { error: 'bad_pin' });
    }
    auth.clearFailures(`pin:${prof.id}`);
    if (!PIN_RE.test(String(body.pin ?? ''))) return sendJson(res, 400, { error: 'bad_new_pin' });
    prof.vip = hashPin(String(body.pin));
    store.save();
    return sendJson(res, 200, { ok: true });
  }

  if (p === '/api/profile' && m === 'PATCH') {
    const body = await readJson(req);
    if (body.name !== undefined) {
      const name = cleanName(body.name);
      if (!name) return sendJson(res, 400, { error: 'name_empty' });
      if (nameTaken(name, prof.id)) return sendJson(res, 409, { error: 'name_taken' });
      prof.name = name;
    }
    if (body.color !== undefined && PALETTE.includes(body.color)) prof.color = body.color;
    // glasses higher or lower on the face (wardrobe slider)
    const gy = glassesYOf(body.glassesY);
    if (gy !== null) prof.glassesY = gy || undefined;
    store.save();
    room.profileChanged(prof.id);
    return sendJson(res, 200, { profile: room.publicProfile(prof, !!lobby?.sfw) });
  }

  // ?face=<emotion> sets the selfie for one emotion (happy, laughing, …), ?view=side|back the one
  // from the side (facing right) or from behind; without them the normal face
  const rawFace = query.get('face') || null;
  const rawView = query.get('view') || null;
  const face = isFaceEmotion(rawFace) ? rawFace : isSelfieView(rawView) ? rawView : null;
  if (p.startsWith('/api/profile/image')) {
    if (rawFace && !isFaceEmotion(rawFace)) return sendJson(res, 400, { error: 'bad_face' });
    if (rawView && !isSelfieView(rawView)) return sendJson(res, 400, { error: 'bad_view' });
  }

  if (p === '/api/profile/image' && m === 'POST') {
    const buf = await readBody(req, 6 * 1024 * 1024);
    try {
      await media.saveAvatar(prof, buf, face);
    } catch {
      return sendJson(res, 400, { error: 'bad_image' });
    }
    room.profileChanged(prof.id);
    return sendJson(res, 200, { profile: room.publicProfile(prof, !!lobby?.sfw) });
  }

  if (p === '/api/profile/image' && m === 'DELETE') {
    media.removeAvatar(prof, face);
    room.profileChanged(prof.id);
    return sendJson(res, 200, { profile: room.publicProfile(prof, !!lobby?.sfw) });
  }

  if (p === '/api/profile/details' && m === 'GET')
    return sendJson(res, 200, room.profileDetails(prof, !!lobby?.sfw));

  // ------------------------------------------------------------ arcade (minigames on the phone)
  if (p === '/api/arcade' && m === 'GET') return sendJson(res, 200, { best: arcadeBest(prof) });

  if (p === '/api/arcade/score' && m === 'POST') {
    const body = await readJson(req);
    const game = arcadeGame(body.game);
    const score = Number(body.score);
    if (!game) return sendJson(res, 404, { error: 'not_found' });
    if (!Number.isInteger(score) || score < 0 || score > game.max)
      return sendJson(res, 400, { error: 'bad_score' });
    const r = recordArcade(prof, game, score);
    if (r.record || r.achKey) store.save();
    const ach = r.achKey ? room.profiles.achInfo(r.achKey, !!lobby?.sfw) : null;
    const items = r.achKey ? shop.itemsFor(r.achKey) : [];
    return sendJson(res, 200, {
      best: r.best,
      record: r.record,
      ...(ach ? { ach: { ...ach, first: true, ...(items.length ? { items } : {}) } } : {}),
    });
  }

  // ------------------------------------------------------------ accessory shop & titles
  // SFW lobbies hide adult items completely
  const sfw = { sfw: !!lobby?.sfw };
  if (p === '/api/shop' && m === 'GET') return sendJson(res, 200, shop.listing(prof, sfw));

  if (p === '/api/shop/buy' && m === 'POST') {
    const body = await readJson(req);
    const err = shop.buy(prof, body.id);
    if (err) return sendJson(res, err === 'not_found' ? 404 : 409, { error: err });
    store.save();
    return sendJson(res, 200, {
      profile: room.publicProfile(prof, !!lobby?.sfw),
      shop: shop.listing(prof, sfw),
    });
  }

  if (p === '/api/profile/equip' && m === 'POST') {
    const body = await readJson(req);
    const err = shop.equip(
      prof,
      String(body.slot || ''),
      body.id === null || body.id === undefined ? null : String(body.id),
      sfw,
    );
    if (err) return sendJson(res, err === 'locked' ? 403 : 400, { error: err });
    store.save();
    room.profileChanged(prof.id);
    return sendJson(res, 200, { profile: room.publicProfile(prof, !!lobby?.sfw) });
  }

  if (p === '/api/profile/title' && m === 'POST') {
    const body = await readJson(req);
    const err = shop.setTitle(
      prof,
      body.key === null || body.key === undefined ? null : String(body.key),
    );
    if (err) return sendJson(res, 403, { error: err });
    store.save();
    room.profileChanged(prof.id);
    return sendJson(res, 200, { profile: room.publicProfile(prof, !!lobby?.sfw) });
  }

  return sendJson(res, 404, { error: 'not_found' });
}
