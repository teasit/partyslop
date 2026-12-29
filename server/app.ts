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
import {
  faceFitOf,
  isFaceEmotion,
  isFitFace,
  isGender,
  isSelfieView,
  glassesYOf,
  type FaceFit,
  type FitFace,
} from '../shared/items.ts';
import type { Deps, Profile } from './types.ts';
import { originOf, TAKE_LIMIT } from './transfer.ts';
import { emailOf, passwordOf } from './accounts.ts';
import { OWN_KEYS } from '../shared/protocol.ts';
import { arcadeBest, arcadeGame, recordArcade } from './arcade.ts';
import { WebApp, serveMusic } from './web.ts';
import { MUSIC_URL } from '../shared/music-manifest.ts';
import { qrSvg } from './qr.ts';
import { randomBytes } from 'node:crypto';

/** One-time links that bring a player's phone to their PC profile (POST /api/profile/pair). */
const pairings = new Map<string, { pid: string; room: string; until: number }>();
const PAIR_MS = 2 * 60_000;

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
 * /tv – a TV that waits for a host: shows a code to scan (RoomManager.reserve).
 */
const TV_PATH = /^\/tv(\/[A-Za-z]{5})?$/;

/**
 * The HTTP app of a port: "player" is the public app (start page with HOST/JOIN, phones, host
 * screens of VIPs), "host" the LAN-only admin page (see server/admin.ts).
 */
export function createApp(role: 'player' | 'host', deps: Deps) {
  web.setI18n(deps.i18n.bundle());
  web.setTheme(deps.config.theme);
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
        // the window another server's page opens to fetch a character (server/transfer.ts)
        if (p === '/transfer') return web.sendPage(req, res, 'player');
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
        if (
          hostMedia &&
          !auth.hostSession(req) &&
          !inOpenLobby(req) &&
          !deps.rooms?.ofTv(auth.tv(req))
        )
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
        if (p.startsWith(MUSIC_URL)) {
          if (serveMusic(req, res, p)) return;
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

  if (!session) return sendJson(res, 401, { error: 'host_login' });

  if (p === '/api/host/lobby' && m === 'POST') {
    // `code`: the one a TV shows (/tv) – gone when another VIP was faster or the TV left
    const code = (await readJson(req))?.code;
    if (code !== undefined && !rooms.reserved.has(String(code)))
      return sendJson(res, 404, { error: 'gone' });
    if (rooms.full(session.rec.profileId)) return sendJson(res, 429, { error: 'too_many_lobbies' });
    const room = rooms.create(session.rec.profileId, code === undefined ? null : String(code));
    return sendJson(res, 200, { code: room.code });
  }

  // the VIP's own API keys: they go in, only their last characters come out
  // (the profile this phone plays with goes before a host login of another VIP on it)
  const mine = store.profile(auth.device(req)?.rec.profileId);
  const vip = mine?.vip ? mine.id : session.rec.profileId;
  const keys = deps.vipKeys;
  if (keys && p === '/api/host/keys') {
    if (m === 'PATCH') {
      if (!keys.setOptions(vip, (await readJson(req)) ?? {}))
        return sendJson(res, 400, { error: 'bad_value' });
      rooms.keysChanged(vip);
    } else if (m !== 'GET') return sendJson(res, 404, { error: 'not_found' });
    return sendJson(res, 200, keys.info(vip, deps));
  }
  const which = OWN_KEYS.find((k) => p === `/api/host/keys/${k}`);
  if (keys && which && (m === 'PUT' || m === 'DELETE')) {
    if (m === 'PUT') {
      const wait = auth.lockedFor(`keys:${vip}`);
      if (wait) return sendJson(res, 429, { error: 'too_many', retry: Math.ceil(wait / 1000) });
      auth.fail(`keys:${vip}`, LOCK_RULES.keys);
      const r = await keys.set(vip, which, (await readJson(req))?.key);
      if (r !== 'ok') return sendJson(res, r === 'unreachable' ? 502 : 400, { error: r });
    } else keys.remove(vip, which);
    rooms.keysChanged(vip);
    return sendJson(res, 200, keys.info(vip, deps));
  }

  return sendJson(res, 404, { error: 'not_found' });
}

/**
 * The PIN of a profile, with the limits for wrong ones: too many for this profile (from anywhere) or
 * from this IP lock it. False: refused, and already answered.
 */
async function pinOk(
  res: ServerResponse,
  { auth }: Deps,
  ip: string,
  target: Profile,
  pin: unknown,
): Promise<boolean> {
  const wait = Math.max(auth.lockedFor(`pin:${target.id}`), auth.lockedFor(`pin-ip:${ip}`));
  if (wait) {
    sendJson(res, 429, { error: 'locked', retry: Math.ceil(wait / 1000) });
    return false;
  }
  if (!verifyPin(pin, target.vip ?? target.pin)) {
    auth.fail(`pin:${target.id}`, LOCK_RULES.pinProfile);
    auth.fail(`pin-ip:${ip}`, LOCK_RULES.pinIp);
    await failDelay();
    sendJson(res, 403, { error: 'bad_pin' });
    return false;
  }
  auth.clearFailures(`pin:${target.id}`);
  return true;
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
    const tv = auth.tv(req);
    return sendJson(res, 200, {
      host,
      // paired with this lobby: its TV, without a login
      paired: !host && !!rooms.ofTv(tv, query.get('code')),
      // … with one that is gone (e.g. the server restarted): it needs a new code
      lost: !host && !!tv && !lobby,
    });
  }

  // /tv: which TV this is – and the lobby it was paired with, if that is still open (a reboot)
  if (p === '/api/tv' && m === 'POST') {
    const tv = auth.tv(req);
    if (tv) return sendJson(res, 200, { code: rooms.ofTv(tv)?.code ?? null });
    return sendJson(res, 200, { code: null }, { 'Set-Cookie': auth.issueTv(req) });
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
      accounts: deps.accounts?.mode ?? 'off',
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
    // the code of a TV that waits for its host (/tv): right, but nothing to join yet
    if (!lobby && rooms.reserved.has(code)) return sendJson(res, 409, { error: 'reserved' });
    if (!lobby) {
      // only wrong codes count (a whole party behind one IP can join)
      auth.fail(`code-m:${ip}`, LOCK_RULES.codeMinute);
      auth.fail(`code-h:${ip}`, LOCK_RULES.codeHour);
      await failDelay();
      return sendJson(res, 403, { error: 'bad_code' });
    }
    // locked: only devices that are in this lobby, the profiles that were, its VIP (host login) and
    // the phone of somebody here who plays on a PC (its one-time link) get in
    if (dev?.rec.room !== lobby.code && !lobby.mayJoin(dev?.rec.profileId)) {
      const pair = pairings.get(String(body.pair || ''));
      const paired = pair?.room === lobby.code && pair.until >= Date.now();
      if (!paired && !lobby.mayJoin(auth.hostSession(req)?.rec.profileId))
        return sendJson(res, 403, { error: 'lobby_locked' });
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

  // ---- a character for another server: this phone's profiles, known by its cookie (no lobby needed)
  const transfer = deps.transfer;
  if (transfer && p === '/api/transfer/key' && m === 'GET')
    return sendJson(res, 200, { key: transfer.key, url: deps.config.publicUrl || null });
  if (transfer && (p === '/api/transfer/mine' || p === '/api/transfer/give')) {
    const hash = auth.tokenHash(req);
    const mine = hash ? store.profiles().filter((x) => x.owners?.includes(hash)) : [];
    if (p === '/api/transfer/mine' && m === 'GET')
      return sendJson(res, 200, { profiles: mine.map((x) => rooms.publicProfile(x)) });
    if (p === '/api/transfer/give' && m === 'POST') {
      const body = await readJson(req);
      const target = mine.find((x) => x.id === body.id);
      if (!target) return sendJson(res, 404, { error: 'not_found' });
      const to = originOf(body.to);
      const nonce = String(body.nonce ?? '');
      if (!to || !/^[\w-]{8,64}$/.test(nonce)) return sendJson(res, 400, { error: 'bad_request' });
      // a VIP is only given away with the PIN, like everywhere
      if (target.vip && !(await pinOk(res, deps, ip, target, body.pin))) return;
      return sendJson(res, 200, { ...transfer.give(target, to, nonce) });
    }
  }

  // ---- a forgotten password (server/accounts.ts): the mail is opened in any browser, no lobby needed
  const accounts = deps.config.accounts ? deps.accounts : undefined;
  if (accounts?.mode === 'mail' && p === '/api/account/forgot' && m === 'POST') {
    const wait = auth.lockedFor(`forgot-ip:${ip}`);
    if (wait) return sendJson(res, 429, { error: 'locked', retry: Math.ceil(wait / 1000) });
    const email = emailOf((await readJson(req)).email);
    if (!email) return sendJson(res, 400, { error: 'bad_email' });
    auth.fail(`forgot-ip:${ip}`, LOCK_RULES.forgotIp);
    const { t } = deps.i18n;
    accounts.forgot(email, t('player.account.mail.subject'), (url) =>
      t('player.account.mail.text', { url }),
    );
    // the same answer whether there is such an account or not
    return sendJson(res, 200, { ok: true });
  }
  if (accounts && p === '/api/account/reset' && m === 'POST') {
    const body = await readJson(req);
    const password = passwordOf(body.password);
    if (!password) return sendJson(res, 400, { error: 'bad_password' });
    const target = accounts.takeReset(body.token);
    if (!target) return sendJson(res, 404, { error: 'expired' });
    await rooms.resetPassword(target, password);
    return sendJson(res, 200, { ok: true, email: target.account!.email });
  }

  if (!dev) return sendJson(res, 401, { error: 'unauthorized' });
  dev.rec.lastSeen = Date.now();
  const prof = store.profile(dev.rec.profileId);
  /** the lobby this device entered the code for */
  const lobby = rooms.get(dev.rec.room);
  /**
   * a name is taken by a saved profile or by a guest of this lobby – with accounts only by somebody
   * in this lobby: no stranger's profile gets in a guest's way
   */
  const nameTaken = (name: string, self?: string) => {
    const other = accounts
      ? lobby?.nameHere(name)
      : store.findByName(name) || lobby?.guestByName(name);
    return !!other && other.id !== self;
  };

  if (p === '/api/profiles/free' && m === 'GET') {
    // the device's own profiles first, then those that are nobody's; the ones with a PIN (VIPs with
    // their ⭐) are listed too – somebody else's without a PIN is not
    // plus the guests of this lobby that nobody uses right now (a guest who switched away can come back)
    const guests = [...(lobby?.guests || [])]
      .map((id) => store.profile(id))
      .filter((x): x is NonNullable<typeof x> => !!x);
    const free = [...store.profiles(), ...guests].filter(
      (x) => !room.isOnline(x.id) && x.id !== prof?.id && (lobby?.mayJoin(x.id) ?? true),
    );
    const mine = (x: Profile) => !!x.owners?.includes(dev.hash);
    const shown = free.filter((x) => x.vip || x.pin || auth.mayTake(dev.hash, x));
    const list = [...shown.filter(mine), ...shown.filter((x) => !mine(x))].map((x) => ({
      ...room.publicProfile(x, !!lobby?.sfw),
      // the phone asks for the PIN only where it is needed
      needsPin: !auth.mayTake(dev.hash, x),
    }));
    return sendJson(res, 200, {
      profiles: list,
      // some belong to other phones: the picker says how to get one back
      hidden: free.some((x) => !x.guest && !shown.includes(x)),
      newProfiles: lobby?.newProfiles ?? true,
      locked: !!lobby?.locked,
    });
  }

  if (p === '/api/profiles' && m === 'POST') {
    if (lobby?.locked) return sendJson(res, 403, { error: 'lobby_locked' });
    const body = await readJson(req);
    const name = cleanName(body.name);
    if (!name) return sendJson(res, 400, { error: 'name_empty' });
    if (nameTaken(name)) return sendJson(res, 409, { error: 'name_taken' });
    const color = PALETTE.includes(body.color) ? body.color : PALETTE[0];
    const gender = isGender(body.gender) ? body.gender : undefined;
    if (body.guest) {
      // a guest profile only lives in this lobby (no IP limit: a big party shares one Wi-Fi)
      if (!lobby) return sendJson(res, 409, { error: 'no_lobby' });
      const guest = lobby.addGuest(name, color, gender);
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
    const created = store.createProfile({ name, color, gender });
    if (deps.config.startGold > 0) created.gold = deps.config.startGold;
    store.bindDevice(dev.hash, created.id);
    return sendJson(res, 200, { profile: room.publicProfile(created, !!lobby?.sfw) });
  }

  // a PC and a phone with one profile (motion games are played on the phone): the PC gets a
  // one-time link for 2 minutes, the phone that opens it takes the profile – even though it is online
  if (p === '/api/profile/pair' && m === 'POST') {
    if (!prof || !lobby) return sendJson(res, 409, { error: 'no_profile' });
    if (!lobby.mayJoin(prof.id)) return sendJson(res, 403, { error: 'lobby_locked' });
    const now = Date.now();
    for (const [k, v] of pairings) if (v.until < now) pairings.delete(k);
    const token = randomBytes(12).toString('base64url');
    pairings.set(token, { pid: prof.id, room: lobby.code, until: now + PAIR_MS });
    return sendJson(res, 200, { token, url: `/${lobby.code}?pair=${token}` });
  }

  if (p === '/api/profile/pair/claim' && m === 'POST') {
    const body = await readJson(req);
    const token = String(body.token || '');
    const pair = pairings.get(token);
    pairings.delete(token);
    const target = pair && store.profile(pair.pid);
    if (!pair || !target || pair.until < Date.now() || !lobby || lobby.code !== pair.room)
      return sendJson(res, 404, { error: 'not_found' });
    // the PC keeps the profile too (it reloads, it goes from its desk into the game)
    store.bindDevice(dev.hash, target.id, true);
    return sendJson(res, 200, { profile: room.publicProfile(target, !!lobby.sfw) });
  }

  // ---- a character from another server (server/transfer.ts)
  if (transfer && p === '/api/transfer/start' && m === 'POST') {
    // signed for the address of this page: it has to be the one the server is known by
    if (!transfer.isHere(req, (await readJson(req)).origin))
      return sendJson(res, 409, { error: 'address', url: deps.config.publicUrl });
    return sendJson(res, 200, {
      nonce: transfer.start(dev.hash),
      servers: transfer.trusted().map((s) => s.url),
    });
  }

  if (transfer && p === '/api/transfer/take' && m === 'POST') {
    const body = await readJson(req, TAKE_LIMIT);
    if (!lobby) return sendJson(res, 409, { error: 'no_lobby' });
    const checked = transfer.check(req, dev.hash, body.signed);
    if (!checked) return sendJson(res, 400, { error: 'refused' });
    const known = transfer.linked(checked);
    let target: Profile | null;
    if (body.into === 'mine') {
      // into the profile that plays here
      if (!prof || prof.guest) return sendJson(res, 409, { error: 'no_profile' });
      if (known && known !== prof) return sendJson(res, 409, { error: 'linked', name: known.name });
      target = prof;
    } else if (known) {
      // fetched before: that profile again. A server the admin doesn't trust can't open it for others
      if (known !== prof && !(checked.trusted && !known.vip) && !auth.mayTake(dev.hash, known))
        return sendJson(res, 403, { error: known.vip ? 'vip' : 'owned', name: known.name });
      if (!lobby.mayJoin(known.id)) return sendJson(res, 403, { error: 'lobby_locked' });
      if (known !== prof && room.isOnline(known.id))
        room.disconnectProfile(known.id, 4001, 'vip_login');
      target = known;
    } else target = null;
    if (target) transfer.link(target, checked);
    else {
      if (lobby.locked) return sendJson(res, 403, { error: 'lobby_locked' });
      if (!lobby.newProfiles) return sendJson(res, 403, { error: 'new_profiles_off' });
      const { name: theirs, color, gender } = transfer.basics(checked, PALETTE);
      const name = body.name === undefined ? theirs : cleanName(body.name);
      if (!name) return sendJson(res, 400, { error: 'name_empty' });
      if (nameTaken(name)) return sendJson(res, 409, { error: 'name_taken', name });
      const wait = auth.lockedFor(`profiles:${ip}`);
      if (wait) return sendJson(res, 429, { error: 'too_many', retry: Math.ceil(wait / 1000) });
      auth.fail(`profiles:${ip}`, LOCK_RULES.profiles);
      transfer.done(checked.passport.nonce);
      target = store.createProfile({ name, color, gender });
      transfer.link(target, checked);
      await transfer.dress(target, checked);
    }
    transfer.done(checked.passport.nonce);
    if (target !== prof) store.bindDevice(dev.hash, target.id);
    room.profileChanged(target.id);
    return sendJson(res, 200, {
      profile: room.publicProfile(target, !!lobby.sfw),
      trusted: checked.trusted,
    });
  }

  // ---- accounts: sign in with e-mail address and password, whoever's phone this is
  if (accounts && p === '/api/account/login' && m === 'POST') {
    const body = await readJson(req);
    const r = await accounts.login(emailOf(body.email), body.password, ip);
    if (!r.ok) {
      if (r.wait) return sendJson(res, 429, { error: 'locked', retry: Math.ceil(r.wait / 1000) });
      await failDelay();
      return sendJson(res, 403, { error: 'bad_login' });
    }
    const target = r.profile;
    if (lobby && !lobby.mayJoin(target.id)) return sendJson(res, 403, { error: 'lobby_locked' });
    if (target !== prof && room.isOnline(target.id))
      room.disconnectProfile(target.id, 4001, 'vip_login');
    store.bindDevice(dev.hash, target.id);
    return sendJson(res, 200, { profile: room.publicProfile(target, !!lobby?.sfw) });
  }

  if (p === '/api/profile/claim' && m === 'POST') {
    const body = await readJson(req);
    const target = store.profile(String(body.id || ''));
    // guests can only be taken back in their own lobby
    if (!target || (target.guest && !lobby?.guests.has(target.id)))
      return sendJson(res, 404, { error: 'not_found' });
    // VIP profiles can only be taken with their PIN (POST /api/profile/vip)
    if (target.vip) return sendJson(res, 403, { error: 'vip' });
    if (lobby && !lobby.mayJoin(target.id)) return sendJson(res, 403, { error: 'lobby_locked' });
    if (room.isOnline(target.id)) return sendJson(res, 409, { error: 'taken' });
    if (!auth.mayTake(dev.hash, target))
      return sendJson(res, 403, { error: target.pin ? 'pin' : 'owned' });
    store.bindDevice(dev.hash, target.id);
    return sendJson(res, 200, { profile: room.publicProfile(target, !!lobby?.sfw) });
  }

  // a profile with a PIN (a VIP's or a player's own) on this device
  if (p === '/api/profile/vip' && m === 'POST') {
    const body = await readJson(req);
    const target = store.profile(String(body.id || ''));
    if (!target || !(target.vip ?? target.pin)) return sendJson(res, 404, { error: 'not_found' });
    if (lobby && !lobby.mayJoin(target.id)) return sendJson(res, 403, { error: 'lobby_locked' });
    // no PIN needed when this device has the VIP's host login: a phone that just opened a lobby
    // (HOST) plays in it with the same VIP profile
    if (
      target.vip &&
      body.pin === undefined &&
      auth.hostSession(req)?.rec.profileId === target.id
    ) {
      if (room.isOnline(target.id)) room.disconnectProfile(target.id, 4001, 'vip_login');
      store.bindDevice(dev.hash, target.id);
      return sendJson(res, 200, { profile: room.publicProfile(target, !!lobby?.sfw) });
    }
    if (!(await pinOk(res, deps, ip, target, body.pin))) return;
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

  // an account out of the guest or the profile that plays here: everything it has stays
  if (accounts && p === '/api/account/register' && m === 'POST') {
    if (prof.account) return sendJson(res, 409, { error: 'has_account' });
    const body = await readJson(req);
    const email = emailOf(body.email);
    const password = passwordOf(body.password);
    if (!email) return sendJson(res, 400, { error: 'bad_email' });
    if (!password) return sendJson(res, 400, { error: 'bad_password' });
    const wait = auth.lockedFor(`profiles:${ip}`);
    if (wait) return sendJson(res, 429, { error: 'locked', retry: Math.ceil(wait / 1000) });
    // a phone left lying around can't put a password on a profile that has a PIN
    if ((prof.vip || prof.pin) && !(await pinOk(res, deps, ip, prof, body.pin))) return;
    auth.fail(`profiles:${ip}`, LOCK_RULES.profiles);
    const pass = await accounts.hash(password);
    // (hashing took a moment: the lobby may have closed, the address may be gone)
    if (store.profile(prof.id) !== prof) return sendJson(res, 409, { error: 'no_profile' });
    if (prof.account) return sendJson(res, 409, { error: 'has_account' });
    if (accounts.byEmail(email)) return sendJson(res, 409, { error: 'email_taken' });
    prof.account = { email, pass, at: Date.now() };
    // the password takes the place of a player's own PIN
    delete prof.pin;
    if (prof.guest) rooms.keepGuest(prof);
    store.save();
    room.profileChanged(prof.id);
    return sendJson(res, 200, { profile: room.publicProfile(prof, !!lobby?.sfw) });
  }

  // another address or password, with the current one (a forgotten one: /api/account/forgot)
  if (accounts && p === '/api/account' && m === 'PATCH') {
    if (!prof.account) return sendJson(res, 409, { error: 'no_account' });
    const body = await readJson(req);
    const email = body.email === undefined ? prof.account.email : emailOf(body.email);
    const password = body.password === undefined ? undefined : passwordOf(body.password);
    if (!email) return sendJson(res, 400, { error: 'bad_email' });
    if (password === null) return sendJson(res, 400, { error: 'bad_password' });
    const r = await accounts.login(prof.account.email, body.current, ip);
    if (!r.ok) {
      if (r.wait) return sendJson(res, 429, { error: 'locked', retry: Math.ceil(r.wait / 1000) });
      await failDelay();
      return sendJson(res, 403, { error: 'bad_login' });
    }
    const pass = password ? await accounts.hash(password) : prof.account.pass;
    const other = accounts.byEmail(email);
    if (other && other !== prof) return sendJson(res, 409, { error: 'email_taken' });
    prof.account = { ...prof.account, email, pass };
    accounts.dropResets(prof);
    // a new password shuts out whoever else had the profile
    if (password) {
      store.ownOnly(prof, dev.hash);
      auth.revokeHostSessions(prof.id);
    } else store.save();
    return sendJson(res, 200, { ok: true, email });
  }

  // a player sets a first PIN, or changes it (with the current one – a phone left lying around can't
  // change it; a forgotten PIN is reset on the admin page). Wrong current PINs count like wrong logins.
  if (p === '/api/profile/pin' && m === 'POST') {
    // a guest is gone with its lobby
    if (prof.guest) return sendJson(res, 403, { error: 'guest' });
    // the password does what a player's PIN is for
    if (prof.account && !prof.vip) return sendJson(res, 409, { error: 'has_account' });
    const body = await readJson(req);
    const secret = prof.vip ?? prof.pin;
    const wait = Math.max(auth.lockedFor(`pin:${prof.id}`), auth.lockedFor(`pin-ip:${ip}`));
    if (wait) return sendJson(res, 429, { error: 'locked', retry: Math.ceil(wait / 1000) });
    if (secret && !verifyPin(body.current, secret)) {
      auth.fail(`pin:${prof.id}`, LOCK_RULES.pinProfile);
      auth.fail(`pin-ip:${ip}`, LOCK_RULES.pinIp);
      await failDelay();
      return sendJson(res, 403, { error: 'bad_pin' });
    }
    auth.clearFailures(`pin:${prof.id}`);
    if (!PIN_RE.test(String(body.pin ?? ''))) return sendJson(res, 400, { error: 'bad_new_pin' });
    prof[prof.vip ? 'vip' : 'pin'] = hashPin(String(body.pin));
    store.save();
    // the profile now says that it has one
    if (!secret) room.profileChanged(prof.id);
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
    // the character (null: neutral again)
    if (body.gender === null) delete prof.gender;
    else if (isGender(body.gender)) prof.gender = body.gender;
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

  // ?fit=<JSON>: where the eyes and the mouth are on the new picture (optional, see FaceFit)
  if (p === '/api/profile/image' && m === 'POST') {
    const rawFit = query.get('fit');
    let fit: FaceFit | null = null;
    if (rawFit && face !== 'back')
      try {
        fit = faceFitOf(JSON.parse(rawFit), face ?? 'idle');
      } catch {
        /* not JSON: bad_fit */
      }
    if (rawFit && !fit) return sendJson(res, 400, { error: 'bad_fit' });
    const buf = await readBody(req, 6 * 1024 * 1024);
    try {
      await media.saveAvatar(prof, buf, face, fit);
    } catch {
      return sendJson(res, 400, { error: 'bad_image' });
    }
    room.profileChanged(prof.id);
    return sendJson(res, 200, { profile: room.publicProfile(prof, !!lobby?.sfw) });
  }

  // the eyes and the mouth of a picture that is already there
  if (p === '/api/profile/fit' && m === 'POST') {
    const body = await readJson(req);
    if (!isFitFace(body.face)) return sendJson(res, 400, { error: 'bad_face' });
    const which: FitFace = body.face;
    const fit = faceFitOf(body.fit, which);
    if (!fit) return sendJson(res, 400, { error: 'bad_fit' });
    const has =
      which === 'idle' ? prof.image : which === 'side' ? prof.views?.side : prof.faces?.[which];
    if (!has) return sendJson(res, 409, { error: 'no_picture' });
    media.setFit(prof, which === 'idle' ? null : which, fit);
    room.profileChanged(prof.id);
    return sendJson(res, 200, { profile: room.publicProfile(prof, !!lobby?.sfw) });
  }

  if (p === '/api/profile/image' && m === 'DELETE') {
    media.removeAvatar(prof, face);
    room.profileChanged(prof.id);
    return sendJson(res, 200, { profile: room.publicProfile(prof, !!lobby?.sfw) });
  }

  if (p === '/api/profile/details' && m === 'GET')
    return sendJson(res, 200, {
      ...room.profileDetails(prof, !!lobby?.sfw),
      email: prof.account?.email,
    });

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
