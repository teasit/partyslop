import fs from 'node:fs';
import path from 'node:path';
import { themeFrom } from '../shared/themes.ts';

const env = process.env;
const list = (v: string | undefined, d: string) =>
  String(v ?? d)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
const int = (v: string | undefined, d: number) =>
  Number.isFinite(parseInt(v ?? '', 10)) ? parseInt(v ?? '', 10) : d;
/**
 * Release channel, baked into the Docker image by CI: "stable" for releases (`:latest`, `:0.1.0`),
 * "beta" for every commit to main (`:beta`). Anything else (dev checkouts) counts as beta.
 */
const channel: 'stable' | 'beta' = env.RELEASE_CHANNEL === 'stable' ? 'stable' : 'beta';

/**
 * The running version: the release (APP_VERSION, set by CI for releases), otherwise the branch of a
 * pull-request image (IMAGE_TAG, the Docker tag of the branch, e.g. "feat-xyz"), otherwise the
 * commit the Docker image was built from (GIT_SHA, "beta-abc1234"), otherwise the package.json
 * version of a dev checkout. Shown on the admin page and as the Discord bot's status.
 */
export function appVersion(e: Record<string, string | undefined> = env): string {
  if (e.APP_VERSION) return e.APP_VERSION;
  if (e.IMAGE_TAG) return e.IMAGE_TAG;
  if (e.GIT_SHA)
    return `${e.RELEASE_CHANNEL === 'stable' ? 'stable' : 'beta'}-${e.GIT_SHA.slice(0, 7)}`;
  try {
    const pkg = JSON.parse(
      fs.readFileSync(path.resolve(import.meta.dirname, '..', 'package.json'), 'utf8'),
    );
    return `${pkg.version}-dev`;
  } catch {
    return 'dev';
  }
}

/**
 * PUBLIC_URL without trailing slashes – and with a scheme: "party.example.com" becomes
 * "https://party.example.com" (QR codes and Discord buttons need a full http(s) URL).
 */
export function publicUrl(v: string | undefined): string {
  let url = String(v || '')
    .trim()
    .replace(/\/+$/, '');
  if (!url) return '';
  if (!/^https?:\/\//i.test(url)) {
    url = `https://${url.replace(/^\/+/, '')}`;
    console.warn(`[partyslop] PUBLIC_URL ohne http:// oder https:// – verwende ${url}`);
  }
  try {
    new URL(url);
  } catch {
    console.warn(`[partyslop] PUBLIC_URL ist keine gültige Adresse und wird ignoriert: ${v}`);
    return '';
  }
  return url;
}

export type ModeratorProvider = 'openai' | 'anthropic' | 'mock';

const isOff = (v: string | undefined) => v === '0' || v === 'false' || v === 'off';
const isOn = (v: string | undefined) => v === '1' || v === 'true' || v === 'on';

/**
 * The AI moderator (server/moderator/): one server-wide API key, a provider, optional speech
 * (OpenAI TTS – otherwise the TV's browser voice) and limits. No key → no moderator.
 */
export function moderatorConfig(e: NodeJS.ProcessEnv) {
  const openaiKey = (e.OPENAI_API_KEY || '').trim();
  const anthropicKey = (e.ANTHROPIC_API_KEY || '').trim();
  const generic = (e.MODERATOR_API_KEY || '').trim();
  /** notes and pictures of strangers only when the operator wants it */
  const isPublic = isOn(e.PUBLIC_SERVER);
  const wanted = String(e.MODERATOR_PROVIDER || '')
    .trim()
    .toLowerCase();
  let provider: ModeratorProvider | null = null;
  if (wanted === 'openai' || wanted === 'anthropic' || wanted === 'mock') provider = wanted;
  else if (wanted === 'claude') provider = 'anthropic';
  else if (anthropicKey || generic.startsWith('sk-ant-')) provider = 'anthropic';
  else if (openaiKey || generic) provider = 'openai';
  const apiKey =
    provider === 'anthropic'
      ? generic || anthropicKey
      : provider === 'openai'
        ? generic || openaiKey
        : '';
  const off = e.MODERATOR === '0' || e.MODERATOR === 'false';
  const enabled = !off && !!provider && (provider === 'mock' || !!apiKey);
  // speech: OpenAI TTS needs an OpenAI key (the moderator's own or OPENAI_API_KEY next to a Claude key)
  const ttsKey = provider === 'openai' ? apiKey : openaiKey;
  // auto: OpenAI speech if there is an OpenAI key – otherwise subtitles only (the browser voice is
  // missing on many TVs, e.g. Linux browsers without speech-dispatcher: opt in with MODERATOR_TTS=browser)
  const ttsWanted = String(e.MODERATOR_TTS || 'auto')
    .trim()
    .toLowerCase();
  const tts: 'openai' | 'browser' | 'off' =
    ttsWanted === 'off' || ttsWanted === '0'
      ? 'off'
      : ttsWanted === 'browser'
        ? 'browser'
        : ttsKey
          ? 'openai'
          : 'off';
  const price = (v: string | undefined) =>
    v !== undefined && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : undefined;
  return {
    enabled,
    /** MODERATOR=0 */
    off,
    provider: enabled ? provider : null,
    apiKey,
    /** chat model; defaults per provider */
    model:
      (e.MODERATOR_MODEL || '').trim() ||
      (provider === 'anthropic'
        ? 'claude-opus-5-5'
        : provider === 'mock'
          ? 'mock'
          : 'gpt-4.1-mini'),
    /** Claude: thinking effort (low keeps the comments quick) */
    effort: (['low', 'medium', 'high'] as const).find((x) => x === e.MODERATOR_EFFORT) ?? 'low',
    tts,
    ttsKey,
    /** gpt-realtime-* over the Realtime API; tts-1 / gpt-4o-mini-tts over /v1/audio/speech (shut down 2027-01-06) */
    ttsModel: (e.MODERATOR_TTS_MODEL || '').trim() || 'gpt-realtime-2.1-mini',
    /** local voices: Piper models and Pocket TTS voices (server/moderator/local-voices.ts) */
    voicesDir: path.resolve(e.VOICES_DIR || 'mounts/voices'),
    /** … and the one the server downloads when there is none (default-voice.ts) – MODERATOR_DEFAULT_VOICE=0: '' */
    defaultVoiceDir: isOff(e.MODERATOR_DEFAULT_VOICE)
      ? ''
      : path.resolve(e.DATA_DIR || 'data', 'piper-voices'),
    /** … spoken by this Python, which has the package piper-tts (set in the Docker image; '': no Piper voices) */
    piperPython: (e.PIPER_PYTHON || '').trim(),
    /** … and by this program of kyutai-labs/pocket-tts (set in the Docker image; '': no Pocket TTS voices) */
    pocketPath: (e.POCKET_TTS_PATH || '').trim(),
    /** the speech models it downloads */
    pocketDir: path.resolve(e.DATA_DIR || 'data', 'pocket-tts'),
    /** … not with MODERATOR_TTS=off or =browser */
    localVoices: !['off', '0', 'browser'].includes(ttsWanted),
    /** at most this many comments per hour / per day – all lobbies together (0 = no limit) */
    maxPerHour: int(e.MODERATOR_MAX_PER_HOUR, 120),
    maxPerDay: int(e.MODERATOR_MAX_PER_DAY, 600),
    /** notes about players (a markdown file per profile, server/moderator/memory.ts) – MODERATOR_MEMORY=0 switches it off */
    memory: isPublic ? isOn(e.MODERATOR_MEMORY) : !isOff(e.MODERATOR_MEMORY),
    /** profile pictures are described once by the model (vision) so it knows how players look – MODERATOR_PICTURES=0: never sent */
    pictures: isPublic ? isOn(e.MODERATOR_PICTURES) : !isOff(e.MODERATOR_PICTURES),
    /** in the lobby (no game running) a remark every this many seconds – about the players or the wait (0 = off) */
    lobbySeconds: int(e.MODERATOR_LOBBY_SECONDS, 60),
    /** gold a player pays to have the moderator say something (0 = free, null = "off": not offered) */
    sayPrice:
      String(e.MODERATOR_SAY_PRICE ?? '')
        .trim()
        .toLowerCase() === 'off'
        ? null
        : Math.max(0, int(e.MODERATOR_SAY_PRICE, 50)),
    /** give up on a comment after this many ms (the moment would be gone) */
    timeoutMs: int(e.MODERATOR_TIMEOUT_MS, 15_000),
    /** cost estimate on the admin page: USD per million input / output tokens (default: price table) */
    priceIn: price(e.MODERATOR_PRICE_IN),
    priceOut: price(e.MODERATOR_PRICE_OUT),
    /** … and USD per million characters of speech */
    ttsPrice: price(e.MODERATOR_TTS_PRICE),
    /** which keys there are (admin page: "APIs") */
    keys: {
      anthropic: anthropicKey || (provider === 'anthropic' ? generic : ''),
      openai: openaiKey || (provider === 'openai' ? generic : ''),
    },
    /** tests: what the mock provider answers */
    mockReply: e.MODERATOR_MOCK_REPLY || '',
    /** tests: the mock provider also speaks (silent MP3, MODERATOR_MOCK_TTS=1) */
    mockTts: e.MODERATOR_MOCK_TTS === '1',
    /** speech to text (Deine Mutter Battle freestyle): OpenAI realtime transcription model */
    sttModel: (e.MODERATOR_STT_MODEL || '').trim() || 'gpt-4o-transcribe',
    /** tests: the mock provider transcribes everything as this text (MODERATOR_MOCK_STT) */
    mockStt: e.MODERATOR_MOCK_STT || '',
  };
}

/** Custom content of the newer games: one folder with a sub folder per game. */
const contentDir = path.resolve(env.CONTENT_DIR || 'mounts/content');

export const config = {
  /** Port for players (smartphones). May be exposed to the internet. */
  playerPort: int(env.PLAYER_PORT, 8080),
  /** release version or git commit (shown on the admin page) */
  version: appVersion(),
  /** release channel of this build: "stable" (releases) or "beta" (main commits, dev) */
  channel,
  /** offer games flagged `beta`: BETA_GAMES=1/0 overrides, otherwise only in the beta channel */
  betaGames:
    env.BETA_GAMES !== undefined && env.BETA_GAMES !== ''
      ? env.BETA_GAMES === '1'
      : channel === 'beta',
  /**
   * A server for everybody on the internet (PUBLIC_SERVER=1): only the games released for that
   * (`GameDef.public`), no music library, and new lobbies start family-friendly. Off for self-hosted servers.
   */
  publicServer: isOn(env.PUBLIC_SERVER),
  /** show `version` in grey in the lobby's top-left corner: SHOW_VERSION=1/0 overrides, otherwise only in the beta channel */
  showVersion:
    env.SHOW_VERSION !== undefined && env.SHOW_VERSION !== ''
      ? env.SHOW_VERSION === '1'
      : channel === 'beta',
  /** full commit the image was built from (empty outside of CI builds) */
  gitSha: env.GIT_SHA || '',
  /** Port for the admin page. Keep this LAN-only. */
  hostPort: int(env.HOST_PORT, 8081),
  /** Public base URL players use to join, e.g. https://party.example.com (used for QR code). */
  publicUrl: publicUrl(env.PUBLIC_URL),
  /** If PUBLIC_URL is not set: the player port as reachable from the LAN (when docker maps it differently). */
  publicPlayerPort: int(env.PUBLIC_PLAYER_PORT, 0),
  /**
   * Optional HTTPS port for players (0 = off). Phones only allow the microphone (Karaoke) on
   * HTTPS; without own certificate (TLS_CERT/TLS_KEY) a self-signed one is created in DATA_DIR.
   */
  httpsPort: int(env.HTTPS_PORT, 0),
  /** If HTTPS_PORT is mapped differently by docker: the port as reachable from the LAN. */
  publicHttpsPort: int(env.PUBLIC_HTTPS_PORT, 0),
  tlsCert: env.TLS_CERT || '',
  tlsKey: env.TLS_KEY || '',
  /**
   * Language of UI and content: translations in /i18n/<lang>.json (+ per game), built-in content
   * in /content/<lang>/. Games without content in this language are greyed out (custom content
   * from the mounted folders counts for every language).
   */
  lang: (env.GAME_LANG || 'de').trim().toLowerCase(),
  /** Colours of the pages (THEME, THEME_BASE, THEME_PRIMARY, THEME_ACCENT), see shared/themes.ts. */
  theme: themeFrom(env, (m) => console.warn(`[partyslop] ${m}`)),
  dataDir: path.resolve(env.DATA_DIR || 'data'),
  questionsDir: path.resolve(env.QUESTIONS_DIR || 'mounts/questions'),
  emotesDir: path.resolve(env.EMOTES_DIR || 'mounts/emotes'),
  /** Downloaded songs + library.json (Song Quiz). Local audio files can be placed here too. */
  musicDir: path.resolve(env.MUSIC_DIR || 'mounts/music'),
  /** Custom figure files for "Wer bin ich?" (*.txt, images next to them). */
  figuresDir: path.resolve(env.FIGURES_DIR || 'mounts/figures'),
  /**
   * Google Maps JavaScript API key for the Street View mode of Kartenraten (empty: the mode isn't
   * offered). The browsers get it (server/games/geo/) – restrict it to this site's address in the Google Cloud console.
   */
  googleMapsKey: (env.GOOGLE_MAPS_KEY || '').trim(),
  /** … panoramas per month, then Street View pauses (default: what Google gives for free; 0 = no limit) */
  googleMapsLimit: Math.max(0, int(env.GOOGLE_MAPS_LIMIT, 5000)),
  /** … whose key it is: '' the server's, otherwise the VIP's own one (server/vip-keys.ts) */
  googleMapsAccount: '',
  contentDir,
  /** Lügenbaron questions, Preisfieber products, Kartenraten places, Kritzeln words, Wortverbot cards, Pointen Duell prompts (*.txt). */
  bluffDir: path.join(contentDir, 'luegenbaron'),
  pricesDir: path.join(contentDir, 'preisfieber'),
  placesDir: path.join(contentDir, 'kartenraten'),
  wordsDir: path.join(contentDir, 'kritzeln'),
  tabooDir: path.join(contentDir, 'wortverbot'),
  quipDir: path.join(contentDir, 'pointenduell'),
  /** Deine Mutter Battle prompts (*.txt). */
  mutterDir: path.join(contentDir, 'deinemutter'),
  /** Wortsalat questions and icebreakers (*.txt). */
  saladDir: path.join(contentDir, 'wortsalat'),
  icebreakerDir: path.join(contentDir, 'eisbrecher'),
  /** Reimschlacht battles (*.txt). */
  rapDir: path.join(contentDir, 'reimschlacht'),
  /** Karaoke: UltraStar songs (folders with song.txt + audio) */
  karaokeDir: path.join(contentDir, 'karaoke'),
  /** Custom song lists (*.txt). */
  songsDir: path.resolve(env.SONGS_DIR || 'mounts/songs'),
  /** download | stream | auto (download, fall back to the YouTube embed) */
  musicMode: (['download', 'stream', 'auto'] as const).find((m) => m === env.MUSIC_MODE) ?? 'auto',
  /**
   * Download all songs of all lists in the background on start. Off by default: hundreds of
   * yt-dlp runs can keep a small CPU busy enough that the server stops answering.
   */
  musicPreload: env.MUSIC_PRELOAD === '1' || env.MUSIC_PRELOAD === 'true',
  ytdlp: env.YTDLP_PATH || 'yt-dlp',
  /** Extra yt-dlp arguments, space separated. */
  ytdlpArgs: env.YTDLP_ARGS || '',
  /** Run "yt-dlp -U" on start (YouTube changes often). */
  ytdlpUpdate: env.YTDLP_UPDATE === '1' || env.YTDLP_UPDATE === 'true',
  /**
   * Deprecated: the emoji list is edited on the admin page and stored in EMOTES_DIR/emotes.json.
   * Only read once, to fill that file when it doesn't exist yet.
   */
  legacyEmotes: env.EMOTES ? list(env.EMOTES, '') : null,
  /** Seconds without a heartbeat after which a phone leaves the lobby (0 = never). */
  idleTimeout: int(env.IDLE_TIMEOUT, 30),
  /** Seconds in the background (app hidden) after which a phone leaves the lobby (0 = never). */
  awayTimeout: int(env.AWAY_TIMEOUT, 120),
  /**
   * Seconds without a heartbeat from any host screen (TV) after which a lobby is closed (0 = never):
   * a forgotten lobby must not keep the AI moderator (and its API costs) running.
   */
  hostTimeout: int(env.HOST_TIMEOUT, 30),
  /**
   * Seconds a paired TV (/tv, see RoomManager.reserve) keeps its lobby open without the lobby's VIP:
   * their phone may be locked for a while, but a TV left on must not hold a lobby for ever.
   */
  pairedTimeout: int(env.PAIRED_TIMEOUT, 600),
  /** Seconds a phone that lost its connection keeps its place in the lobby list (0 = removed at once). */
  reconnectGrace: int(env.RECONNECT_GRACE, 90),
  /** Demo mode on the join page (bots play a short demo of a game). DEMO=0 switches it off. */
  demo: env.DEMO !== '0' && env.DEMO !== 'false',
  /** Demo starts per minute and IP. */
  demoStarts: int(env.DEMO_STARTS, 8),
  /** Length of a demo in seconds (it ends earlier when the game is over). */
  demoSeconds: int(env.DEMO_SECONDS, 60),
  /** GitHub repository for content reports from the VIP remote (empty = no report button). */
  /** Kritzeln: VIPs can save drawings here as PNG (e.g. a NAS share). */
  drawingsDir: path.resolve(env.DRAWINGS_DIR || 'mounts/drawings'),
  /** New lobbies let phones create new profiles (default off: existing profiles and guests only – the VIP can switch it on per lobby). */
  newProfiles: env.NEW_PROFILES === '1' || env.NEW_PROFILES === 'true',
  /** Lobbies a VIP may have open at the same time (0: no limit; a public server: 3). */
  maxLobbies: Math.max(0, int(env.MAX_LOBBIES, isOn(env.PUBLIC_SERVER) ? 3 : 0)),
  /**
   * Any phone may take any offline profile without a PIN (friends who swap phones). Default off: a
   * profile belongs to the phones that played with it, see Auth.mayTake.
   */
  openProfiles: isOn(env.OPEN_PROFILES),
  /**
   * Players can make an account (e-mail address and password) out of their guest or profile and sign
   * in with it on any phone (server/accounts.ts). Default: only on a public server – among friends the
   * phone and a PIN are enough, and without HTTPS a password would be readable on the way.
   */
  accounts: env.ACCOUNTS ? isOn(env.ACCOUNTS) : isOn(env.PUBLIC_SERVER),
  /** The mail account that sends the links for forgotten passwords: smtps://user:password@host (empty: the admin resets them). */
  smtpUrl: (env.SMTP_URL || '').trim(),
  /** … and its sender, e.g. "Partyslop <party@example.com>". */
  mailFrom: (env.MAIL_FROM || '').trim(),
  /** Gold every new profile starts with (default 0 – gold is won in games, see server/gold.ts). */
  startGold: int(env.START_GOLD, 0),
  reportUrl: (env.REPORT_URL ?? 'https://github.com/teasit/partyslop').trim().replace(/\/+$/, ''),
  /** Who may access the admin port: "private" (LAN ranges), "any", or comma separated IPs/CIDRs (may include "private"). */
  hostAllow: list(env.HOST_ALLOW, 'private'),
  /** Trust X-Forwarded-For / X-Forwarded-Proto from a reverse proxy in front of the player port. */
  trustProxy: env.TRUST_PROXY === '1' || env.TRUST_PROXY === 'true',
  /** Discord bot that posts the open lobbies (server/discord/) */
  discord: {
    enabled: env.DISCORD === '1' || env.DISCORD === 'true',
    token: (env.DISCORD_TOKEN || '').trim(),
    /** application id for the invite link (read from the login when empty) */
    clientId: (env.DISCORD_CLIENT_ID || '').trim(),
    /** upload selfies in the roster picture (0: color tiles with initials only) */
    avatars: env.DISCORD_AVATARS !== '0' && env.DISCORD_AVATARS !== 'false',
  },
  /** AI moderator (server/moderator/) */
  moderator: moderatorConfig(env),
};

export type Config = typeof config;

// the TV beats every 5 s (client/js/host/main.ts): shorter timeouts close lobbies that are in use
if (config.hostTimeout > 0 && config.hostTimeout < 10) {
  console.warn(
    `[partyslop] HOST_TIMEOUT=${config.hostTimeout} ist kürzer als 10 s – der TV sendet nur alle 5 s ein Lebenszeichen, Lobbys können mitten im Spiel schließen.`,
  );
}
