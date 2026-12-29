/**
 * Server-side types: the stored data, the shared services (`deps`) and the game module contract.
 * Types only – nothing in here exists at runtime.
 */
import type { TranscribeHandlers, TranscribeSession } from './moderator/transcribe.ts';
import type { WebSocket } from 'ws';
import type { Config } from './config.ts';
import type { GameQuota } from './kit/quota.ts';
import type { Store } from './store.ts';
import type { Media } from './media.ts';
import type { I18n, Translate } from './i18n.ts';
import type { Auth } from './auth.ts';
import type { Shop } from './shop.ts';
import type { MusicLibrary } from './music.ts';
import type { RoomManager } from './rooms.ts';
import type { DemoManager } from './demo.ts';
import type { AchievementDef } from './achievements.ts';
import type { DrawOp } from '../shared/draw-core.ts';
import type { ContentReport } from './report.ts';
import type { ContentTrack } from './tracking.ts';
import type {
  FaceEmotion,
  FaceFit,
  FitFace,
  Gender,
  ItemPrices,
  SelfieView,
  Skin,
  Slot,
} from '../shared/items.ts';
import type {
  AdminDiscord,
  Difficulty,
  GameNeed,
  GameScreen,
  GamePart,
  HostMsg,
  ModeratorPrefs,
  PublicProfile,
  RankingInput,
  SchemaField,
  Settings,
  Team,
  TeamRule,
  NoType,
} from '../shared/protocol.ts';
import type { VipKeys } from './vip-keys.ts';
import type { Transfer } from './transfer.ts';
import type { Accounts } from './accounts.ts';
import type { ModeratorService } from './moderator/index.ts';
import type { StoredUsage } from './moderator/usage.ts';

export type { GamePart, GameTypes, HostMsg, TrainingRow } from '../shared/protocol.ts';
import type { TrainingRow } from '../shared/protocol.ts';

// ------------------------------------------------------------------ stored data (data/db.json)

export interface PinHash {
  salt: string;
  hash: string;
}

/** Per-game stats of a profile: played, won and whatever the game counts (`ctx.stat`). */
export type GameStats = { played: number; won: number; [key: string]: number };

export interface Profile {
  id: string;
  name: string;
  color: string;
  /** version of the profile picture (0 = none) */
  image: number;
  /** versions of the emotion selfies */
  faces?: Partial<Record<FaceEmotion, number>>;
  /** selfies from the side (facing right) and from behind: version per view, see Media.bump */
  views?: Partial<Record<SelfieView, number>>;
  equip?: Partial<Record<Slot, string>>;
  title?: string;
  /** head skin instead of the pixel face (bots: robot) */
  skin?: Skin;
  /** the character: default face and hairdo, the shop's filter (unset: neutral) */
  gender?: Gender;
  /** where the eyes and the mouth are on the selfies, set by the player (gone with the picture) */
  fits?: Partial<Record<FitFace, FaceFit>>;
  /** glasses moved up (−) or down (+) by this many art pixels (GLASSES_Y_MAX) */
  glassesY?: number;
  /** VIP profiles are protected by a PIN */
  vip?: PinHash;
  /** any other player's own PIN: how the profile gets onto another phone (Auth.mayTake) */
  pin?: PinHash;
  /** e-mail address and password: the login on any phone (server/accounts.ts), takes the place of `pin` */
  account?: { email: string; pass: PasswordHash; at: number };
  /**
   * The devices this profile belongs to (sha256 of their tokens, newest last): they take it without
   * a PIN. Unset or empty: nobody's yet, the next phone that picks it gets it.
   */
  owners?: string[];
  /**
   * The same character on other servers ("<key>:<profile id>") and what it brought along from each –
   * already part of gold and stats, see server/transfer.ts.
   */
  imports?: Record<string, ProgressPart>;
  gold?: number;
  owned?: string[];
  createdAt: number;
  stats: {
    gamesPlayed: number;
    gamesWon: number;
    /** Slop-Partys won, alone or with the team */
    partiesWon?: number;
    games: Record<string, GameStats>;
  };
  achievements: Record<string, { at: number; count: number }>;
  /** best scores of the arcade minigames (server/arcade.ts) */
  arcade?: Partial<Record<string, number>>;
  /** guest profile: only lives in memory for one lobby (Room.guests), gone when the lobby closes */
  guest?: boolean;
  /** what the AI moderator saw on the profile picture (`v`: the picture version it describes) */
  moderatorLook?: { v: number; text: string };
  /** VIPs: how the AI moderator of their lobbies behaves (server/moderator/) */
  moderator?: ModeratorPrefs;
  /** VIPs: the admin limited their lobbies to SFW (no 18+, see Room.ratingFloor) */
  sfwOnly?: boolean;
  /** VIPs: the admin marked them as a kid – their lobbies are always kids lobbies (Room.ratingFloor) */
  kid?: boolean;
  /** VIPs: game ids they marked with ♥ – listed first in the game selection (Room.gamesList) */
  favorites?: string[];
}

/**
 * What a profile earned on one server, as far as it adds up (server/transfer.ts). `games`: the stats
 * of each game, without its records.
 */
export interface ProgressPart {
  /** when the server counted it: a later one replaces it */
  at: number;
  /** earned minus spent – can be below 0 */
  gold: number;
  played: number;
  won: number;
  parties: number;
  games: Record<string, Record<string, number>>;
}

/** A server whose word about gold, items and achievements counts here (set by the admin). */
export interface TrustedServer {
  key: string;
  url: string;
  at: number;
}

/** A password: scrypt with its costs, so that they can be raised later. */
export interface PasswordHash extends PinHash {
  N: number;
  r: number;
  p: number;
}

export interface Device {
  profileId: string | null;
  /** the lobby the device entered the code for */
  room: string | null;
  createdAt: number;
  lastSeen: number;
}

/** A device that is logged in as a VIP to host lobbies (separate from its player login). */
export interface HostSession {
  profileId: string;
  createdAt: number;
  lastSeen: number;
}

export interface DbData {
  version: number;
  profiles: Record<string, Profile>;
  /** sha256(device token) → device */
  devices: Record<string, Device>;
  /** sha256(host token) → host session */
  hostSessions: Record<string, HostSession>;
  /** persistent storage of each game (`ctx.data()`) */
  gameData: Record<string, Record<string, any>>;
  /** per-VIP content tracking (server/tracking.ts): VIP profile id → tracking */
  contentTracking?: Record<string, VipContentTracking>;
  /** Discord bot (server/discord/): subscribed channels and the posted lobby cards */
  discord?: DiscordState;
  /** AI moderator: the limit (MODERATOR_MAX_PER_HOUR/_DAY) and usage counters (server/moderator/usage.ts) */
  moderatorUsage?: StoredUsage;
  /** … of the VIPs with an API key of their own, by profile id (server/vip-keys.ts) */
  moderatorUsageOf?: Record<string, StoredUsage>;
  /** item prices set in the admin panel (over DEFAULT_PRICES, shared/items.ts) */
  shopPrices?: Partial<ItemPrices>;
  /** servers whose characters bring their progress along, by key (server/transfer.ts) */
  trustedServers?: Record<string, TrustedServer>;
}

/** A Discord channel the bot posts lobbies to (/join there). */
export interface DiscordChannel {
  guildId: string;
  guildName: string;
  channelName: string;
  addedBy: string;
  addedAt: number;
}

export interface DiscordState {
  /** channel id → channel */
  channels: Record<string, DiscordChannel>;
  /** lobby code → channel id → message id of its card */
  messages: Record<string, Record<string, string>>;
}

/** RoomManager.events: what happened to a lobby (the Discord bot listens). */
export type LobbyEvent =
  | { type: 'open' | 'change' | 'close'; code: string }
  | { type: 'rekey'; code: string; old: string };

/** The running Discord bot (server/discord/index.ts) as the rest of the server sees it. */
export interface DiscordService {
  /** logged in and ready (the "Auf Discord" switch is only shown then) */
  readonly online: boolean;
  status(): AdminDiscord;
  unsubscribe(channelId: string): boolean;
  /** number of channels that show this lobby */
  channelsOf(code: string): number;
  stop(): void;
}

/** Content used in the lobbies of one VIP, per content namespace (usually the game id). */
export interface ContentTrackData {
  /** keys of the used content in the current cycle */
  used: string[];
  /** how often everything was used up and a new cycle started */
  resets: number;
  /** size of the pool the last game picked from (the selected sets) */
  total?: number;
  lastReset?: number;
  updatedAt?: number;
}

export interface VipContentTracking {
  games: Record<string, ContentTrackData>;
  /** how often the admin reset the tracking of this VIP */
  adminResets: number;
  lastAdminReset?: number;
}

// ------------------------------------------------------------------ services

/** The shared services every room, route and game can use. */
export interface Deps {
  config: Config;
  store: Store;
  media: Media;
  i18n: I18n;
  auth: Auth;
  games: Map<string, GameDef>;
  achievements: Map<string, AchievementDef>;
  shop?: Shop;
  music?: MusicLibrary;
  rooms?: RoomManager;
  demos?: DemoManager;
  discord?: DiscordService;
  /** the AI moderator (always there; `enabled` is false without an API key) */
  moderator?: ModeratorService;
  /** the VIPs' own API keys */
  vipKeys?: VipKeys;
  /** characters from and for other servers */
  transfer?: Transfer;
  /** profiles with an e-mail address and a password */
  accounts?: Accounts;
}

// ------------------------------------------------------------------ websockets

/** A websocket plus what the server remembers about it. */
export type Socket = WebSocket & {
  /** when the last ws pong came (server/ws.ts: no answer for 20 s → the connection is dead) */
  lastPong?: number;
  /** the last round trips of ws pings (ms) – ctx.latency, server/kit/timing.ts */
  rtts?: number[];
  /** host sockets: the Host header (for the join URL) */
  hostHeader?: string;
  /** host sockets: the VIP profile that hosts */
  hostPid?: string;
  /** a read-only TV view (/tv/<CODE>): gets everything a host screen gets, may send nothing */
  viewer?: boolean;
  /**
   * a paired TV (/tv, RoomManager.reserve): the lobby's TV – sound, heartbeat – without a host login
   * and without any control
   */
  paired?: boolean;
  /** read-only TV views: the VIP whose host login this device has (it may host once it owns the lobby) */
  sessionPid?: string;
  /** read-only TV views: the profile of the device (the owner's phone may be the lobby's speaker) */
  devicePid?: string;
  /** player sockets: the profile */
  pid?: string;
  /** idle detection (see RoomManager.sweep): last heartbeat of a phone or host screen */
  lastHb?: number;
  hiddenSince?: number | null;
  /** closed on purpose by the server (kicked, released, other lobby …): no reconnect grace */
  final?: boolean;
  /** lobby bots (server/lobbybots.ts): in-process, no heartbeats */
  bot?: boolean;
};

/** A player socket (always has a profile). */
export type PlayerSocket = Socket & {
  pid: string;
  /** the phone plays the TV's music and sound effects itself (PlayerToServer 'sound') */
  sound?: boolean;
  /**
   * a phone (`dev=phone` when connecting): it has the motion sensors of `needs: ['motion']`
   * games – a profile may be on a PC and a phone at once
   */
  phone?: boolean;
};

// ------------------------------------------------------------------ game modules

/**
 * Something the AI moderator may comment on (`ctx.moderate`). Games describe what happens in
 * plain words + facts; the moderator decides whether it says something (see server/moderator/).
 */
export interface ModEvent {
  /** short id of the moment, e.g. 'drawing', 'reveal' */
  kind: string;
  /** what happens, in plain words for the model (German, like the rest of the prompt) */
  what: string;
  /** details: names, answers, points … (player names, never pids) */
  facts?: Record<string, unknown>;
  /** the solution while it is still secret: never said (prompt + filter on the answer) */
  secrets?: string[];
  /** checked against the answer like `secrets`, but never shown to the model (it doesn't need to know) */
  hidden?: string[];
  /** 0…1: how worth a comment the moment is (1 = comment whenever possible) */
  weight: number;
  /** a picture to look at (PNG) – only rendered when the moderator actually comments */
  image?: () => Promise<Buffer>;
  /** checked before speaking: the moment has passed (next turn …) → stay silent */
  stale?: () => boolean;
}

/** The API a game module gets from its room. */
export interface GameCtx<G = {}> {
  gameId: string;
  t: Translate;
  config: Config;
  /**
   * The lobby is SFW (family friendly – kids lobbies too): no 18+ content, offensive words in
   * player texts are masked (playerText(…, ctx.sfw)). Read it when needed – the host may switch
   * it in the lobby.
   */
  readonly sfw: boolean;
  music?: MusicLibrary;
  disposed: boolean;
  participants(): string[];
  isOnline(pid: string): boolean;
  onlineParticipants(): string[];
  /**
   * Everybody online is done (answered, voted …) – false while nobody is online: a lobby whose
   * phones all dropped at once (Wi-Fi) must not skip the phase they are about to come back to.
   */
  everyOnline(done: (pid: string) => boolean): boolean;
  /** The measured round trip to a player's phone (ms; a default until measured). */
  latency(pid: string): number;
  /**
   * When the player's last game message was sent, in server time: the phone's stamp, bounded by
   * its round trip (server/kit/timing.ts). Use it for "who was first" and deadlines.
   */
  actedAt(pid: string): number;
  /**
   * How long the player took for their last game message since `since` (when the screen was
   * sent): measured on the phone, bounded by the round trip. Use it instead of
   * `Date.now() - startedAt` – a player far away is not slower.
   */
  elapsed(pid: string, since: number): number;
  /** How long a deadline should wait for answers on their way (slowest online round trip + a bit). */
  grace(): number;
  /**
   * How old the picture on the player's screen was when they sent their last game message (ms):
   * for lag compensation (server/kit/history.ts). 0 for bots.
   */
  viewAge(pid: string, renderDelay?: number): number;
  profile(pid: string): PublicProfile | null;
  /** A lobby bot plays (nobody to wait for, nobody to ask). */
  isBot(pid: string): boolean;
  /** Set the current TV view (re-sent on reconnect). */
  host(data: GamePart<G, 'host'>): void;
  /** Set the view of one phone. */
  player(pid: string, data: GamePart<G, 'player'>): void;
  allPlayers(fn: (pid: string) => GamePart<G, 'player'>): void;
  /** Fire-and-forget event to the TV (e.g. sounds). */
  hostEvent(data: GamePart<G, 'hostEvent'>): void;
  /** Fire-and-forget event to one phone or several (one frame for all of them). */
  playerEvent(pid: string | Iterable<string>, data: GamePart<G, 'playerEvent'>): void;
  /** Fire-and-forget event to every connected phone (players and audience). */
  broadcastEvent(data: GamePart<G, 'playerEvent'>): void;
  audienceMembers(): string[];
  isAudience(pid: string): boolean;
  /** Set the view of all audience phones (game modules opt in with `audience: true`). */
  audience(data: GamePart<G, 'audience'>): void;
  teams(): Team[];
  teamOf(pid: string): number | null;
  /** A timer that is cleared when the game ends; returns a cancel function. */
  timer(ms: number, fn: () => void): () => void;
  /** The next beat of a simulation (RealtimeLoop): like `timer`, but it goes on during the countdown after a pause. */
  loopTimer(ms: number, fn: () => void): () => void;
  /** The countdown after a pause runs until then, the game stands still (0: no countdown). */
  heldUntil(): number;
  unlock(pid: string, achId: string): void;
  stat(pid: string, key: string, n?: number): void;
  getStat(pid: string, key: string): number;
  /** Persistent per-game storage (shared by all lobbies). */
  data(): Record<string, any>;
  /**
   * Content tracking of the VIP that hosts the lobby: which content was already used
   * (`ns` defaults to the game id; games sharing content share a namespace).
   */
  content(ns?: string): ContentTrack;
  save(): void;
  /** Saves a drawing as PNG in DRAWINGS_DIR; resolves with the file name. */
  saveDrawing(ops: DrawOp[], meta: { word: string; artist: string }): Promise<string>;
  /** Offer a moment to the AI moderator (no-op when it is off). */
  moderate(ev: ModEvent): void;
  /** The server has a voice (OpenAI TTS or an own voice of the AI moderator) and this lobby may use it (not in demo rooms). */
  canSpeak(): boolean;
  /** Text → audio (WAV / MP3) with the server's voice: `voice` is an OpenAI voice, without OpenAI an own voice speaks (null: no voice or it failed). Shown on the admin usage panel as `kind`. */
  speak(
    text: string,
    opts: { voice: string; instructions: string; kind: string; banned?: RegExp },
  ): Promise<Buffer | null>;
  /** The server can turn speech into text (OpenAI realtime transcription; not in demo rooms). */
  canTranscribe(): boolean;
  /** Live speech to text: push PCM16 24 kHz, stop() → onEnd(text) (null: not available). */
  transcribe(h: TranscribeHandlers, opts?: { language?: string }): TranscribeSession | null;
  /** The server has an AI (the moderator's model) this lobby may ask (not in demo rooms). */
  canAsk(): boolean;
  /** One question to the AI (e.g. a judge's rating) – null: no AI or it failed. Shown on the usage panel as `kind`. */
  ask(q: { system: string; user: string; kind: string }): Promise<string | null>;
  /** End the game → podium. `teams`: [{ id, score }] for team games. */
  finish(ranking: RankingInput[], extra?: { teams?: { id: number; score: number }[] }): void;
  dispose(): void;
}

/** A running game. */
export interface GameInstance<G = {}> {
  start(): void;
  onPlayer?(pid: string, msg: GamePart<G, 'playerMsg'>): void;
  onHost?(msg: HostMsg<G>): void;
  onAudience?(pid: string, msg: GamePart<G, 'playerMsg'>): void;
  onLeave?(pid: string): void;
  onReconnect?(pid: string): void;
  /** How long the screens count down before the game goes on after a pause (ms, default 0: at once). */
  resumeLead?(): number;
  /**
   * What becomes of a phone's message during that countdown: `now` – it only says what the phone
   * shows, `later` – a stick or button it holds (the last one counts when the game goes on), else
   * it is dropped.
   */
  whileHeld?(msg: { a?: unknown }): 'now' | 'later' | null;
  /** The host lets the game go on (its timestamps have moved): the moment to send full views. */
  onResume?(): void;
  /**
   * The simulations (class instances) that keep timestamps: they move by the paused time, like
   * those in the game's own fields. Never something that reaches the store or a service.
   */
  timed?(): Iterable<object>;
  /**
   * Called by the room after every game message and when a player drops out – the moment to
   * check "is everybody done?" (RoundGame: waitFor).
   */
  settle?(): void;
  dispose?(): void;
  /** What is on screen right now (question, figure …) – for content reports from the VIP remote. */
  report?(): ContentReport | null;
}

export interface GameAchievement {
  id: string;
  icon: string;
  secret?: boolean;
  /**
   * The name (or description) is not family friendly: SFW lobbies show `ach.<id>.sfwName` /
   * `ach.<id>.sfwDesc` instead (name fallback: masked like offensive player text). See achText().
   */
  nsfw?: boolean;
}

/** A game module (server/games/<id>/index.ts). */
export interface GameDef<S = any, G = any> {
  id: string;
  /**
   * Position in the game selection (ascending; games without one come last, by id). The registry
   * (server/games/index.ts) finds games by their folder, so this is where a game's place in the
   * list is set. Leave gaps (10, 20, …) so new games fit in between.
   */
  order?: number;
  /** emoji, rendered as pixel art */
  icon: string;
  minPlayers: number;
  maxPlayers: number;
  /** roughly how long it takes, in minutes: default settings, about five players (the lobby sorts by it) */
  minutes: number;
  /** how much there is to learn before the first round, 1 = easy … 3 = tricky (the lobby sorts by it) */
  difficulty: Difficulty;
  teams?: TeamRule;
  /**
   * With these settings one person plays alone (e.g. a training mode): the lobby hides the teams,
   * `ctx.teams()` is empty, the lobby's owner plays (or the first with a phone, never a bot) and
   * the others watch. `settings`: the room's current ones, {} before anybody changed them.
   */
  solo?(settings: Settings): boolean;
  /**
   * What is preset differently in a Slop-Party, on top of the settings the lobby has for the game:
   * several games in a row should each be short. The host can still change it before the round.
   */
  party?: Settings;
  /** watching phones get their own view (`ctx.audience`) */
  audience?: boolean;
  /** what the phones need (e.g. motion sensors): the lobby marks players whose phone lacks it */
  needs?: GameNeed[];
  /**
   * What it needs from a shared screen (`own`, `helps`, `shared`, see GameScreen): phones show
   * the TV picture button highlighted for `shared` games; the remote marks them with 📺.
   */
  screen: GameScreen;
  /** false: the host can't pause it (a song, throws and strokes with the phone) */
  pausable?: boolean;
  /** ms between two emotes of a player while this game runs (e.g. emotes shown over the players' heads) */
  emoteCooldown?: number;
  /** while this game runs the phones get the emotes, too: they show the players themselves
   * (GameScreen.onEmote on the phone) */
  phoneEmotes?: boolean;
  /**
   * Still being tested: only offered in the beta channel (`:beta` image, dev checkouts) or with
   * BETA_GAMES=1, and marked with a BETA badge in the game selection.
   */
  beta?: boolean;
  /**
   * Also offered on a server for everybody (PUBLIC_SERVER=1). Off until somebody checked that the
   * game may be offered to strangers: rights to its content and names, no paid service behind it.
   */
  public?: boolean;
  /**
   * Demo mode (server/demo.ts): short settings for the 60-second bot demo on the join page (the
   * rest are the game's defaults). Without it the game has no demo.
   */
  demo?: Settings;
  /**
   * Screens of the TV on which the demo never presses "Weiter" by itself, however long they stay:
   * there it ends what is running (a race) instead of a wait.
   */
  demoRuns?: string[];
  /**
   * AI moderator (server/moderator/): `talk` multiplies how often it comments during this game
   * (1 = a lot, quizzes and drawing; 0.25 = little, board and card games), `about` explains the
   * game to it in one or two German sentences.
   */
  moderator?: { talk: number; about: string };
  /**
   * Bot player (server/botbrain.ts: demo mode, lobby bots, scripts/bots.ts). Called once per bot
   * with its helpers; returns what to do with the phone views (and events) of this game. Put it in
   * server/games/<id>/bot.ts. Without one, bots don't play the game.
   */
  bot?(kit: BotKit): GameBot;
  /**
   * Games that need content (questions, words, …): the folders it comes from, i.e. the built-in
   * one in the configured language (see builtinDir) and the custom one. Without a single content
   * file there the game is "not translated yet": greyed out in the lobby and can't be started.
   */
  contentDirs?(config: Config): (string | null | undefined)[];
  /**
   * Games that need content: how many built-in entries (questions, words, products, …) it has in
   * a language (content/<lang>/, 0 when there is none). Feeds the language table in the README
   * (scripts/lang-status.ts); every game with contentDirs has it (test/lang-status.test.ts).
   */
  countContent?(lang: string): number;
  achievements?: GameAchievement[];
  /**
   * Games with a training mode (raw sensor data saved with server/kit/training.ts): one saved
   * record as a row of the admin page's training panel, which lists, downloads and deletes them.
   */
  training?: { row(rec: any): TrainingRow };
  /** A paid web service with a monthly limit (server/kit/quota.ts), shown and set on the admin page. */
  quota?: GameQuota;
  /** keys of profile.stats.games.<id> shown in the profile */
  stats?: string[];
  settingsSchema(deps: Deps): SchemaField[] | Promise<SchemaField[]>;
  create(ctx: GameCtx<G>, settings: S): GameInstance<G>;
}

/** Normalized settings as the game receives them. */
export type { Settings };

/** A game message of a bot ({ a: 'answer', … }). */
export type BotMsg = { a: string; [key: string]: unknown } & NoType;

/** What a game's bot (GameDef.bot) gets from the bot brain – all timers stop with the bot. */
export interface BotKit {
  /** sends a game message for this bot */
  send(msg: BotMsg): void;
  /** runs `fn` after a random human-ish delay between min and max ms (scaled by the bot's speed) */
  later(fn: () => void, min?: number, max?: number): void;
  /**
   * runs `fn` every `ms` (scaled by the bot's speed) until it returns false; `realtime`: not
   * scaled – for things that keep pace with the game (singing along, a realtime arena)
   */
  every(fn: () => boolean, ms: number, opts?: { realtime?: boolean }): void;
  /** `later`, but only once per `key` in a row – views repeat, a bot shouldn't answer twice */
  once(key: string, fn: () => void, min?: number, max?: number): void;
  /** true when `key` differs from the last one (and remembers it): the check `once` does */
  fresh(key: string): boolean;
  /** a random element */
  pick<T>(arr: T[]): T;
  /** canned texts in the server's language (i18n list `bots.<name>`), else `fallback` */
  list(name: string, fallback: string[]): string[];
  /** the bot was stopped (check it in long-running loops) */
  stopped(): boolean;
}

/** A game's bot: gets every phone view of the game (and its events, if it has any). */
export interface GameBot {
  view(data: any, audience: boolean): void;
  event?(data: any): void;
}
