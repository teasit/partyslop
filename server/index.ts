import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import { config } from './config.ts';
import { Store } from './store.ts';
import { Media } from './media.ts';
import { I18n } from './i18n.ts';
import { Auth } from './auth.ts';
import { RoomManager } from './rooms.ts';
import { allGames, enabledGames } from './games/index.ts';
import { buildRegistry } from './achievements.ts';
import { createApp } from './app.ts';
import { attachWs } from './ws.ts';
import { MusicLibrary } from './music.ts';
import { Shop } from './shop.ts';
import { DemoManager } from './demo.ts';
import { tlsOptions } from './https.ts';
import type { Deps } from './types.ts';
import { VipKeys } from './vip-keys.ts';
import { Transfer } from './transfer.ts';
import { Accounts } from './accounts.ts';
import { ModeratorService } from './moderator/index.ts';

/** Fails early with a helpful message instead of a stack trace when a folder isn't writable. */
function checkWritable(dir: string, what: string) {
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.accessSync(dir, fs.constants.W_OK);
  } catch (e) {
    const uid = process.getuid?.();
    const gid = process.getgid?.();
    const err = e as NodeJS.ErrnoException;
    console.error(
      `[partyslop] ${what} (${dir}) ist nicht beschreibbar: ${err.code || err.message}`,
    );
    console.error(`[partyslop] Der Server läuft als uid ${uid}, gid ${gid}. Lösungen:`);
    console.error(
      '  - Container ohne --user starten: er passt die Rechte dann selbst an (PUID/PGID, Unraid: PUID=99 PGID=100)',
    );
    console.error(`  - oder auf dem Host: chown -R ${uid}:${gid} <Ordner>`);
    process.exit(1);
  }
}
checkWritable(config.dataDir, 'Datenordner');
checkWritable(config.musicDir, 'Musikordner');

const store = new Store(config.dataDir);
const media = new Media(config, store);
await media.prepare();
const i18n = new I18n(config.lang, allGames);
const auth = new Auth(store, config);
const achievements = buildRegistry(allGames, i18n.t);
// beta games only in the beta channel (or with BETA_GAMES=1), see config.channel
const games = enabledGames(config.betaGames, config.publicServer);
const deps: Deps = { config, store, media, i18n, auth, games, achievements };
deps.shop = new Shop(deps);
deps.moderator = new ModeratorService(config.moderator, store);
deps.vipKeys = new VipKeys(config, store);
deps.transfer = new Transfer(config, store, media);
deps.accounts = new Accounts(config, store, auth);
// db version 2: gold – items somebody already wears count as bought
if (store.data.version < 2) {
  deps.shop.grandfather(store.profiles());
  store.data.version = 2;
  store.save();
}
// no music library on a public server: it would hand the songs on to strangers
const music = config.publicServer
  ? null
  : new MusicLibrary(config, () => deps.rooms?.settingsChanged('songs'));
if (music) deps.music = music;
// every TV opens its own lobby (see server/rooms.ts)
deps.rooms = new RoomManager(deps);
// emotes edited on the admin page reach the open lobbies at once
media.emoteLib.onChange = () => deps.rooms?.emotesChanged();
deps.demos = new DemoManager(deps);
// optional Discord bot: discord.js is only loaded when it's switched on
if (config.discord.enabled) {
  try {
    const { startDiscord } = await import('./discord/index.ts');
    deps.discord = startDiscord(deps);
  } catch (e) {
    console.error('[discord] Bot konnte nicht gestartet werden:', e);
  }
}
music?.init().catch((e) => console.error('[music]', e));

const servers: (http.Server | https.Server)[] = [];
for (const [role, port] of [
  ['player', config.playerPort],
  ['host', config.hostPort],
] as const) {
  const server = http.createServer(createApp(role, deps));
  // websockets (phones, host screens, demo) only on the player port – the admin page polls
  if (role === 'player') attachWs(server, role, deps);
  server.listen(port, () =>
    console.log(
      `[partyslop] ${role === 'host' ? 'Admin (nur LAN)' : 'Spieler & Host'} auf Port ${port}`,
    ),
  );
  servers.push(server);
}
if (config.httpsPort) {
  // the player app once more over HTTPS (microphone for Karaoke)
  const server = https.createServer(tlsOptions(config), createApp('player', deps));
  attachWs(server, 'player', deps);
  server.listen(config.httpsPort, () =>
    console.log(`[partyslop] Spieler (HTTPS) auf Port ${config.httpsPort}`),
  );
  servers.push(server);
}
console.log(
  `[partyslop] Lobby öffnen: http://<server>:${config.playerPort}/ → HOST (VIP-Login) · Admin: http://<server>:${config.hostPort}/ (Version ${config.version})`,
);
console.log(
  `[partyslop] Kanal ${config.channel}, Beta-Spiele ${config.betaGames ? 'an' : 'aus'} (BETA_GAMES)`,
);
if (config.accounts) {
  const how = deps.accounts.mode === 'mail' ? 'per Mail' : 'durch den Admin';
  console.log(`[partyslop] Konten an (ACCOUNTS), vergessene Passwörter: ${how}`);
  if (config.smtpUrl && deps.accounts.mode !== 'mail')
    console.warn('[partyslop] Für Mails braucht es SMTP_URL, MAIL_FROM und PUBLIC_URL');
  if (!config.publicUrl.startsWith('https:'))
    console.warn(
      '[partyslop] Konten ohne HTTPS (PUBLIC_URL): Passwörter gehen unverschlüsselt raus',
    );
}
if (config.publicServer)
  console.log(`[partyslop] Öffentlicher Server (PUBLIC_SERVER): ${games.size} Spiele freigegeben`);

function shutdown() {
  console.log('[partyslop] Beende…');
  try {
    deps.discord?.stop();
  } catch (e) {
    console.error(e);
  }
  try {
    store.flush();
  } catch (e) {
    console.error(e);
  }
  for (const s of servers) s.close();
  process.exit(0);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
// started by another Node process with an IPC channel (the tests, scripts/shoot.ts …): end with
// it, even when it is killed – no server left behind on its port
if (process.send) process.on('disconnect', shutdown);
