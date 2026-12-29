import fs from 'node:fs';
import { quotaState, setQuotaLimit } from './kit/quota.ts';
import { clearTraining, exportTraining, readTraining, type TrainingBase } from './kit/training.ts';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  sendJson,
  readJson,
  clientIp,
  hostAllowed,
  cleanName,
  PALETTE,
  type HttpError,
} from './util.ts';
import { PIN_RE } from './auth.ts';
import { madePassword } from './accounts.ts';
import type { Deps } from './types.ts';
import type {
  AdminItems,
  AdminModerator,
  AdminOverview,
  AdminTrainingGame,
} from '../shared/protocol.ts';
import { isRating } from '../shared/protocol.ts';
import { DEFAULT_PRICES } from '../shared/items.ts';
import { ModeratorService } from './moderator/index.ts';
import { EmoteError, MAX_UPLOAD_BYTES } from './emotelib.ts';
import type { WebApp } from './web.ts';

interface StaticHelpers {
  web: WebApp;
  notFound(res: ServerResponse): void;
}

/**
 * Changing requests must come from the admin page itself: JSON (a cross-site form can't send it
 * without a preflight) and – when the browser says where it comes from – from this very host.
 */
function sameOrigin(req: IncomingMessage): boolean {
  if (!String(req.headers['content-type'] || '').startsWith('application/json')) return false;
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

/**
 * The admin page (admin port, LAN only – see HOST_ALLOW): profiles (VIP on/off, delete, new VIP),
 * the open lobbies with their games (close them), Song Quiz downloads / YouTube cookies and the
 * running version. Hosting itself happens
 * on the start page of the player port (HOST → VIP login).
 */
export function createAdminApp(deps: Deps, { web, notFound }: StaticHelpers) {
  const { config, i18n, store } = deps;
  const rooms = deps.rooms!;
  const startedAt = Date.now();

  /** The item gallery: every item (shop order, priced) and the prices (AdminItems). */
  function itemsAdmin(): AdminItems {
    const shop = deps.shop;
    return {
      prices: shop?.prices() ?? DEFAULT_PRICES,
      defaults: DEFAULT_PRICES,
      items: shop?.items() ?? [],
    };
  }

  /** The AI moderator panel (also without key: then it explains how to switch it on). */
  function moderatorAdmin(): AdminModerator {
    const svc =
      deps.moderator ?? new ModeratorService(config.moderator, store, { llm: null, tts: null });
    return svc.admin({
      game: (id) => i18n.t(`${id}.name`),
      vip: (id) => store.profile(id)?.name || '?',
    });
  }

  /** The paid web services of the games: used this month, and their limits. */
  const quotasAdmin = () =>
    [...deps.games.values()].flatMap(({ id, quota }) =>
      quota
        ? [
            {
              id,
              service: quota.service,
              env: quota.env,
              configured: quota.configured(config),
              ...quotaState(store.gameData(id), quota, config),
            },
          ]
        : [],
    );

  /** Every game with a training mode, with its saved records (the latest as rows). */
  function trainingAdmin(): { games: AdminTrainingGame[] } {
    const games: AdminTrainingGame[] = [];
    for (const g of deps.games.values()) {
      if (!g.training) continue;
      const all = readTraining<TrainingBase>(config.dataDir, g.id);
      games.push({
        id: g.id,
        icon: g.icon,
        count: all.length,
        rows: all.flatMap(({ file, rec }) => {
          try {
            const row = g.training!.row(rec);
            return [{ ...row, file, at: rec.at, player: rec.player.name, label: rec.label }];
          } catch {
            return [];
          }
        }),
      });
    }
    return { games };
  }

  async function api(req: IncomingMessage, res: ServerResponse, p: string) {
    const m = req.method;
    if (p === '/api/admin/overview' && m === 'GET') {
      const overview: AdminOverview = {
        version: config.version,
        startedAt,
        profiles: rooms.adminProfiles(),
        lobbies: rooms.adminLobbies(),
        discord: deps.discord?.status() ?? null,
        moderator: moderatorAdmin(),
        quotas: quotasAdmin(),
        servers: deps.transfer?.trusted() ?? [],
      };
      return sendJson(res, 200, overview);
    }
    // for update scripts: restart only while no lobby is busy
    if (p === '/api/admin/status' && m === 'GET') return sendJson(res, 200, rooms.status());
    // training data of the games with a training mode: the lists and one game's as a JSON file
    if (p === '/api/admin/training' && m === 'GET') return sendJson(res, 200, trainingAdmin());
    const tx = /^\/api\/admin\/training\/([a-z0-9-]+)\/export$/.exec(p);
    if (tx && m === 'GET') {
      if (!deps.games.get(tx[1])?.training) return sendJson(res, 404, { error: 'not found' });
      const body = exportTraining(config.dataDir, tx[1]);
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="${tx[1]}-training-${new Date().toISOString().slice(0, 10)}.json"`,
        'Cache-Control': 'no-store',
      });
      res.end(body);
      return;
    }
    const tr = /^\/api\/admin\/training\/([a-z0-9-]+)$/.exec(p);
    if (tr && m === 'DELETE') {
      if (!sameOrigin(req)) return sendJson(res, 403, { error: 'forbidden' });
      if (!deps.games.get(tr[1])?.training) return sendJson(res, 404, { error: 'not found' });
      return sendJson(res, 200, { ok: true, deleted: await clearTraining(config.dataDir, tr[1]) });
    }
    // Song Quiz: yt-dlp downloads, YouTube cookies, every song's state
    if (p === '/api/admin/music' && m === 'GET') {
      if (!deps.music) return sendJson(res, 404, { error: 'music_off' });
      return sendJson(res, 200, deps.music.admin());
    }
    if (m !== 'GET' && !sameOrigin(req)) return sendJson(res, 403, { error: 'forbidden' });

    // the monthly limit of a game's paid web service (null: the default)
    const qx = /^\/api\/admin\/quotas\/([a-z0-9-]+)$/.exec(p);
    if (qx && m === 'PUT') {
      if (!deps.games.get(qx[1])?.quota) return sendJson(res, 404, { error: 'not found' });
      if (!setQuotaLimit(store.gameData(qx[1]), (await readJson(req)).limit))
        return sendJson(res, 400, { error: 'limit' });
      store.save();
      return sendJson(res, 200, { ok: true });
    }

    if (p.startsWith('/api/admin/music/')) {
      const music = deps.music;
      if (!music) return sendJson(res, 404, { error: 'music_off' });
      const action = p.slice('/api/admin/music/'.length);
      if (action === 'cookies' && m === 'POST') {
        // a whole browser export can be big
        const body = await readJson(req, 2 * 1024 * 1024);
        const r = music.setCookies(String(body.text ?? ''));
        if (r !== 'ok') return sendJson(res, 400, { error: r });
        return sendJson(res, 200, { ok: true, cookies: music.cookieInfo() });
      }
      if (action === 'cookies' && m === 'DELETE') {
        if (!music.removeCookies()) return sendJson(res, 404, { error: 'not_found' });
        return sendJson(res, 200, { ok: true });
      }
      if (action === 'test' && m === 'POST') return sendJson(res, 200, await music.testCookies());
      if (action === 'update' && m === 'POST') return sendJson(res, 200, await music.updateYtdlp());
      if (action === 'preload' && m === 'POST') {
        music.ensure(music.allSongs());
        return sendJson(res, 200, { ok: true });
      }
      if (action === 'stop' && m === 'POST')
        return sendJson(res, 200, { ok: true, ...music.stop() });
      if (action === 'retry-failed' && m === 'POST') {
        music.retryFailed(music.allSongs());
        return sendJson(res, 200, { ok: true });
      }
      if (action === 'song' && m === 'POST') {
        const body = await readJson(req);
        const what = body.action;
        if (what !== 'retry' && what !== 'redownload' && what !== 'video')
          return sendJson(res, 400, { error: 'bad_action' });
        const r = music.songAction(String(body.key ?? ''), what, String(body.video ?? ''));
        if (r !== 'ok') return sendJson(res, r === 'not_found' ? 404 : 400, { error: r });
        return sendJson(res, 200, { ok: true });
      }
    }

    // shop items: the gallery (built-in + own, priced) and the prices of common items and tiers
    if (p === '/api/admin/items' && m === 'GET') return sendJson(res, 200, itemsAdmin());
    if (p === '/api/admin/items/prices' && m === 'POST') {
      deps.shop?.setPrices(await readJson(req));
      return sendJson(res, 200, itemsAdmin());
    }

    // custom emotes (NAS folder + uploads): list, original picture for the crop editor
    const emotes = deps.media.emoteLib;
    if (p === '/api/admin/emotes' && m === 'GET') return sendJson(res, 200, emotes.admin());
    const src = p.match(/^\/api\/admin\/emotes\/([\w-]+)\/source$/);
    if (src && m === 'GET') {
      // downscaled for the editor (see EmoteLibrary.editorSource)
      const f = await emotes.editorSource(src[1]);
      if (!f) return sendJson(res, 404, { error: 'not_found' });
      res.writeHead(200, { 'Content-Type': f.type, 'Cache-Control': 'no-store' });
      fs.createReadStream(f.file).pipe(res);
      return;
    }
    // the sticker editor's layers of an edited picture
    const proj = p.match(/^\/api\/admin\/emotes\/([\w-]+)\/project$/);
    if (proj && m === 'GET') {
      const f = emotes.project(proj[1]);
      if (!f) return sendJson(res, 404, { error: 'not_found' });
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      fs.createReadStream(f).pipe(res);
      return;
    }
    if (p.startsWith('/api/admin/emotes')) {
      try {
        // picture + edited frames + editor layers, base64 (a third bigger)
        const big = Math.ceil(MAX_UPLOAD_BYTES * 4 * 1.4);
        if (p === '/api/admin/emotes' && m === 'POST') {
          const body = await readJson(req, big);
          const emote =
            body.type === 'emoji' ? await emotes.addEmoji(body) : await emotes.upload(body);
          return sendJson(res, 200, { emote });
        }
        if (p === '/api/admin/emotes/rescan' && m === 'POST') {
          // answers once the folder is read: the pictures are rendered in the background, the
          // admin page shows them as they get ready
          await new Promise<void>((resolve, reject) => {
            emotes.load(resolve).then(resolve, reject);
          });
          return sendJson(res, 200, emotes.admin());
        }
        if (p === '/api/admin/emotes/settings' && m === 'POST')
          return sendJson(res, 200, { settings: await emotes.setSettings(await readJson(req)) });
        if (p === '/api/admin/emotes/order' && m === 'POST') {
          await emotes.reorder((await readJson(req)).ids);
          return sendJson(res, 200, { ok: true });
        }
        const one = p.match(/^\/api\/admin\/emotes\/([\w-]+)$/);
        if (one && m === 'POST')
          return sendJson(res, 200, { emote: await emotes.edit(one[1], await readJson(req, big)) });
        if (one && m === 'DELETE') {
          await emotes.remove(one[1]);
          return sendJson(res, 200, { ok: true });
        }
      } catch (e) {
        if (e instanceof EmoteError) return sendJson(res, e.status, { error: e.message });
        throw e;
      }
      return sendJson(res, 404, { error: 'not_found' });
    }

    // a new VIP profile – the first one can only be made here (phones need a lobby to make profiles)
    if (p === '/api/admin/profiles' && m === 'POST') {
      const body = await readJson(req);
      const name = cleanName(body.name);
      if (!name) return sendJson(res, 400, { error: 'name_empty' });
      if (store.findByName(name)) return sendJson(res, 409, { error: 'name_taken' });
      if (!PIN_RE.test(String(body.pin ?? ''))) return sendJson(res, 400, { error: 'bad_pin' });
      const created = store.createProfile({
        name,
        color: PALETTE[Math.floor(Math.random() * PALETTE.length)],
      });
      if (config.startGold > 0) created.gold = config.startGold;
      rooms.setVip(created.id, String(body.pin));
      return sendJson(res, 200, { profile: rooms.publicProfile(created) });
    }

    if (p === '/api/admin/vip' && m === 'POST') {
      const body = await readJson(req);
      const r = rooms.setVip(
        String(body.id || ''),
        body.pin === null ? null : String(body.pin ?? ''),
      );
      if (r !== 'ok') return sendJson(res, r === 'not_found' ? 404 : 400, { error: r });
      return sendJson(res, 200, { ok: true });
    }

    // limit a VIP's lobbies: 18+ allowed (adult), SFW only (sfw) or a kid (kids: always kids lobbies)
    if (p === '/api/admin/rating' && m === 'POST') {
      const body = await readJson(req);
      if (!isRating(body.rating)) return sendJson(res, 400, { error: 'bad_rating' });
      if (!rooms.setRatingFloor(String(body.id || ''), body.rating))
        return sendJson(res, 404, { error: 'not_found' });
      return sendJson(res, 200, { ok: true });
    }
    // the older switch: SFW only on / off
    if (p === '/api/admin/sfw' && m === 'POST') {
      const body = await readJson(req);
      if (!rooms.setRatingFloor(String(body.id || ''), body.on ? 'sfw' : 'adult'))
        return sendJson(res, 404, { error: 'not_found' });
      return sendJson(res, 200, { ok: true });
    }

    const prof = p.match(/^\/api\/admin\/profiles\/([\w-]+)$/);
    if (prof && m === 'DELETE') {
      if (!rooms.deleteProfile(prof[1])) return sendJson(res, 404, { error: 'not_found' });
      return sendJson(res, 200, { ok: true });
    }

    // servers whose characters bring their progress along
    if (p === '/api/admin/servers' && m === 'POST') {
      const r = (await deps.transfer?.trust((await readJson(req)).url)) ?? 'no_server';
      if (r !== 'ok') return sendJson(res, 400, { error: r });
      return sendJson(res, 200, { ok: true });
    }
    const server = p.match(/^\/api\/admin\/servers\/([\w-]+)$/);
    if (server && m === 'DELETE') {
      if (!deps.transfer?.distrust(server[1])) return sendJson(res, 404, { error: 'not_found' });
      return sendJson(res, 200, { ok: true });
    }

    const release = p.match(/^\/api\/admin\/profiles\/([\w-]+)\/release$/);
    if (release && m === 'POST') {
      const r = rooms.releaseProfile(release[1]);
      if (r !== 'ok') return sendJson(res, r === 'not_found' ? 404 : 409, { error: r });
      return sendJson(res, 200, { ok: true });
    }

    // a forgotten password (no mail account, or the mail doesn't arrive): the admin passes on a new one
    const password = p.match(/^\/api\/admin\/profiles\/([\w-]+)\/password$/);
    if (password && m === 'POST') {
      const target = store.profile(password[1]);
      if (!target?.account || !deps.accounts) return sendJson(res, 404, { error: 'not_found' });
      const made = madePassword();
      await rooms.resetPassword(target, made);
      return sendJson(res, 200, { password: made });
    }

    // content tracking of a VIP: reset everything or one game (ns)
    if (p === '/api/admin/tracking/reset' && m === 'POST') {
      const body = await readJson(req);
      const id = String(body.id || '');
      if (!store.profile(id)) return sendJson(res, 404, { error: 'not_found' });
      store.resetTracking(id, typeof body.ns === 'string' && body.ns ? body.ns : undefined);
      return sendJson(res, 200, { ok: true });
    }

    // stop posting lobbies in a Discord channel (like /leave there)
    // AI moderator: one tiny real call (counts as a comment)
    if (p === '/api/admin/moderator/check' && m === 'POST') {
      if (!deps.moderator?.enabled) return sendJson(res, 404, { error: 'moderator_off' });
      return sendJson(res, 200, await deps.moderator.check());
    }
    if (p === '/api/admin/discord/unsubscribe' && m === 'POST') {
      const body = await readJson(req);
      if (!deps.discord) return sendJson(res, 404, { error: 'discord_off' });
      if (!deps.discord.unsubscribe(String(body.channelId || '')))
        return sendJson(res, 404, { error: 'not_found' });
      return sendJson(res, 200, { ok: true });
    }

    const close = p.match(/^\/api\/admin\/lobbies\/([A-Za-z]{5})\/close$/);
    if (close && m === 'POST') {
      const room = rooms.get(close[1]);
      if (!room) return sendJson(res, 404, { error: 'not_found' });
      rooms.close(room, 'killed');
      return sendJson(res, 200, { ok: true });
    }

    return sendJson(res, 404, { error: 'not_found' });
  }

  return async (req: IncomingMessage, res: ServerResponse) => {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      const p = url.pathname;
      if (!hostAllowed(clientIp(req, false), config.hostAllow)) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Die Admin-Seite ist nur im lokalen Netzwerk erreichbar.');
        return;
      }
      if (p.startsWith('/api/admin/')) return await api(req, res, p);
      if (req.method === 'GET' || req.method === 'HEAD') {
        if (p === '/' || p === '/index.html') return web.sendPage(req, res, 'admin');
        if (p === '/i18n.json') return void web.sendI18n(req, res, url.searchParams.has('v'));
        if (p === '/healthz') return sendJson(res, 200, { ok: true });
        // avatars etc. for the profile list
        if (
          p.startsWith('/media/') &&
          !p.startsWith('/media/songs/') &&
          !p.startsWith('/media/karaoke/')
        ) {
          if (deps.media.serve(res, p, req)) return;
          return notFound(res);
        }
        if (!p.startsWith('/api/') && web.serveStatic(req, res, p, url.search)) return;
      }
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
