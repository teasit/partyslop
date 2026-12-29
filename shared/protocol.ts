/**
 * The contract between server, TV (host) and phones (players): what the server sends, what the
 * clients send back. Types only – nothing in here exists at runtime.
 *
 * Game specific data (the `data` of game views and events) is described per game in
 * shared/games/<id>.ts.
 */
import type {
  Emotion,
  FaceEmotion,
  FaceFit,
  FitFace,
  Gender,
  Item,
  ItemPrices,
  Pose,
  SelfieView,
  Skin,
  Slot,
} from './items.ts';
import { FX_NAMES, type FxName } from './fx.ts';
import type { MusicVariant } from './music-manifest.ts';
import type { MusicGenre } from './music-genres.ts';

/** `party`: between the games of a Slop-Party (its table and the next game, see PartyState) */
export type Phase = 'lobby' | 'game' | 'podium' | 'stats' | 'party';

/**
 * How grown-up a lobby is, from loose to strict: `adult` (18+, everything – the default), `sfw`
 * (family friendly: no 18+ content, masked swear words, a tame moderator) and `kids` (SFW, and the
 * content sets start with only the kids content selected – see Room.ratedSchema).
 */
export const RATINGS = ['adult', 'sfw', 'kids'] as const;
export type Rating = (typeof RATINGS)[number];
export const isRating = (v: unknown): v is Rating => RATINGS.includes(v as Rating);
/** The stricter of two ratings (a VIP's admin limit is a floor the lobby can't go below). */
export const stricter = (a: Rating, b: Rating): Rating =>
  RATINGS.indexOf(a) >= RATINGS.indexOf(b) ? a : b;
/** The next state of the three-state switch (18+ → SFW → kids → 18+), skipping what the floor forbids. */
export function nextRating(rating: Rating, floor: Rating = 'adult'): Rating {
  const allowed = RATINGS.slice(RATINGS.indexOf(floor));
  return allowed[(allowed.indexOf(rating) + 1) % allowed.length];
}
/** The emoji of each rating (UI icons: adult, teddy, child). */
export const RATING_EMOJI: Record<Rating, string> = { adult: '🔞', sfw: '🧸', kids: '🧒' };

// ------------------------------------------------------------------ profiles

export interface Title {
  key: string;
  text: string;
  icon: string;
}

/** What everybody may see of a profile. */
export interface PublicProfile {
  id: string;
  name: string;
  color: string;
  /** profile picture (null = pixel face) */
  avatar: string | null;
  /** selfies per emotion (optional, fall back to `avatar`) */
  faces: Partial<Record<FaceEmotion, string>>;
  /** selfies from the side (facing right) and from behind (optional: the pixel head) */
  views?: Partial<Record<SelfieView, string>>;
  equip: Partial<Record<Slot, string>>;
  title: Title | null;
  /** head skin instead of the pixel face (only when set; bots: robot) */
  skin?: Skin;
  /** the character: default face and hairdo, the shop's filter (only when picked) */
  gender?: Gender;
  /** where the eyes and the mouth are on the selfies (only the lined up ones) */
  fits?: Partial<Record<FitFace, FaceFit>>;
  /** glasses moved up (−) or down (+), art pixels (only when not 0) */
  glassesY?: number;
  vip: boolean;
  /** no VIP, but protected by a PIN of its own */
  pin?: boolean;
  /** guest profile: only exists for the current lobby */
  guest?: boolean;
}

/** A player in the lobby list. */
export interface RoomPlayer extends PublicProfile {
  online: boolean;
  /** lost the connection a moment ago: keeps its place while the phone reconnects (grace period) */
  reconnecting: boolean;
  playing: boolean;
  watching: boolean;
  team: number | null;
  /** a bot the host added (server/lobbybots.ts) */
  bot: boolean;
  /** motion sensors of the phone (games with `needs: ['motion']`); bots always 'ok' */
  motion: MotionState;
}

/**
 * Motion sensors of a phone, probed when it connects (client/js/common/motion.ts):
 * ok, none (no gyroscope/accelerometer data), ask (iOS: needs a tap to allow), denied,
 * insecure (only over HTTPS), unknown (not reported yet).
 */
export type MotionState = 'ok' | 'none' | 'ask' | 'denied' | 'insecure' | 'unknown';

/** What a game needs from the phones (shown in the lobby next to players that lack it). */
/** bots a lobby can have (server/lobbybots.ts; the TV and the remote grey out "+ Bot") */
export const MAX_BOTS = 8;

export type GameNeed = 'motion';

/**
 * What a game needs from a shared screen (a TV, or the TV picture on the player page):
 * `own` – every phone shows what its player needs, no shared screen at all;
 * `helps` – playable on phones alone, a shared screen makes it nicer (a board, answers to read);
 * `shared` – the game happens on the shared screen or its speaker (a field to watch, music).
 */
export type GameScreen = 'own' | 'helps' | 'shared';

/** A profile on the admin page. */
export interface AdminProfile extends PublicProfile {
  online: boolean;
  gamesPlayed: number;
  gamesWon: number;
  devices: number;
  /** it belongs to a phone (or has a PIN): other phones can't just take it */
  owned: boolean;
  /** the e-mail address of its account (null: none) */
  email: string | null;
  /** the lobby the profile plays in right now */
  lobby: string | null;
  /** lobbies this (VIP) profile hosts */
  hosting: string[];
  /** content tracking of the lobbies this VIP hosted (null: nothing tracked yet) */
  content: AdminContent | null;
  /** VIPs: their lobbies are always SFW (no 18+) – also true for kids */
  sfwOnly: boolean;
  /** VIPs: the admin marked them as a kid – their lobbies are always kids lobbies */
  kid: boolean;
}

/** The admin page's item gallery: every shop item (priced) and the prices of the classes. */
export interface AdminItems {
  prices: ItemPrices;
  defaults: ItemPrices;
  items: Item[];
}

/** Content tracking of one VIP on the admin page. */
export interface AdminContent {
  /** how often the admin reset it */
  adminResets: number;
  lastAdminReset: number | null;
  games: AdminContentGame[];
}

export interface AdminContentGame {
  /** content namespace = game id (Quiz Poker shares 'quiz') */
  ns: string;
  /** content used in the current cycle */
  used: number;
  /** size of the content pool of the last game (the selected sets) */
  total: number;
  /** how often everything was used up and a new cycle started */
  cycles: number;
  updatedAt: number | null;
}

/** An open lobby on the admin page. */
export interface AdminLobby {
  code: string;
  owner: { id: string; name: string } | null;
  phase: Phase;
  /** the running game (or the one selected in the lobby) */
  gameId: string | null;
  selectedGame: string;
  players: { id: string; name: string; online: boolean; playing: boolean }[];
  /** connected host screens */
  hosts: number;
  createdAt: number;
  lastActive: number;
  /** Discord channels that show this lobby (bot on) */
  discord?: number;
}

/**
 * GET /api/admin/status: whether a restart would hurt anyone (e.g. an auto-update script that
 * waits for `busy` to be 0). A lobby is busy while a phone is connected – a TV or bots alone don't count
 * (left on, it would keep the lobby open forever; idle phones are dropped outside of games).
 */
export interface AdminStatus {
  /** open lobbies */
  lobbies: number;
  /** lobbies with at least one connected phone */
  busy: number;
  /** connected phones (profiles, no bots) over all lobbies */
  players: number;
}

/** The Discord bot on the admin page (null in the overview: DISCORD is off). */
export interface AdminDiscord {
  state: 'connecting' | 'online' | 'error';
  error?: string;
  /** the bot user, e.g. "PartyBot#1234" */
  user?: string;
  /** OAuth URL that adds the bot to a server */
  inviteUrl?: string;
  /** without PUBLIC_URL the join button leads to the TV's (LAN) address */
  publicUrlMissing: boolean;
  guilds: { id: string; name: string }[];
  channels: {
    id: string;
    guildName: string;
    channelName: string;
    addedBy: string;
    addedAt: number;
  }[];
}

/** What the AI moderator used (one day, a period or in total). */
export interface ModUsageCounters {
  /** comment attempts (each counts against the limit) */
  comments: number;
  /** … of which were shown / spoken */
  said: number;
  /** model calls that returned something */
  calls: number;
  inTokens: number;
  /** incl. thinking tokens (Claude) */
  outTokens: number;
  /** calls with a picture (Kritzeln) */
  images: number;
  ttsCalls: number;
  ttsChars: number;
  errors: number;
  /** dropped because they named the solution */
  spoilers: number;
  /** estimate (price table / MODERATOR_PRICE_*) */
  costUsd: number;
}

/** One comment attempt (admin page: the last ones). */
export interface ModUsageEntry {
  at: number;
  lobby: string;
  /** VIP name */
  vip: string | null;
  game: string | null;
  kind: string;
  outcome: 'said' | 'spoiler' | 'stale' | 'empty' | 'error';
  text?: string;
  error?: string;
  ms: number;
  inTokens: number;
  outTokens: number;
  image: boolean;
  audio: boolean;
  costUsd: number;
}

/** The AI moderator on the admin page: APIs, limits and usage. */
export interface AdminModerator {
  enabled: boolean;
  /** MODERATOR=0 although there is a key */
  switchedOff: boolean;
  apis: {
    id: 'anthropic' | 'openai';
    name: string;
    configured: boolean;
    keyHint: string | null;
    usedFor: ('text' | 'voice')[];
  }[];
  provider: string | null;
  model: string | null;
  effort: string | null;
  speech: 'openai' | 'local' | 'browser' | 'off';
  ttsModel: string | null;
  /** local voices: the folder and what is in it */
  localVoices: {
    dir: string;
    /** Piper (PIPER_PYTHON) and Pocket TTS (POCKET_TTS_PATH) are there – otherwise their voices can't be picked */
    engines: { piper: boolean; pocket: boolean };
    voices: { name: string; engine: 'piper' | 'pocket'; lang: string; rate: number }[];
    /** *.onnx files without a usable *.onnx.json, *.safetensors without a language in the name (ignored) */
    broken: string[];
    /** voice files the server may not read (ignored) */
    unreadable: string[];
    /** the last local speech failed */
    lastError: { at: number; message: string } | null;
  };
  /** USD per million input / output tokens and per million speech characters (null: unknown model) */
  prices: { in: number; out: number; tts: number } | null;
  limit: { perHour: number; perDay: number; hour: number; day: number; reached: boolean };
  today: ModUsageCounters;
  last30: ModUsageCounters;
  total: (ModUsageCounters & { since: number }) | null;
  /** the last 14 days, oldest first */
  days: ({ day: string } & ModUsageCounters)[];
  games: ({ game: string; name: string } & ModUsageCounters)[];
  vips: ({ name: string } & ModUsageCounters)[];
  recent: ModUsageEntry[];
  lastError: { at: number; message: string } | null;
}

/** YouTube cookies (Netscape cookies.txt) yt-dlp downloads with. */
export interface AdminMusicCookies {
  /** cookies were uploaded on the admin page (stored as DATA_DIR/youtube-cookies.txt) */
  present: boolean;
  updatedAt: number | null;
  count: number;
  /** cookies of youtube.com / google.com */
  youtube: number;
  /** the login cookies of a YouTube account are there */
  loggedIn: boolean;
  /** when the first login cookie expires (ms), null: unknown / session cookies */
  expiresAt: number | null;
}

/** "Test" on the admin page: yt-dlp asks YouTube for one video with the cookies. */
export interface AdminMusicTest {
  at: number;
  ok: boolean;
  ms: number;
  cookies: boolean;
  /** YouTube offered the Premium audio formats (= a logged-in Premium account) */
  premium: boolean;
  videoTitle?: string;
  /** the test used a song that had failed as age-restricted: ok = YouTube accepts the login */
  ageCheck?: boolean;
  error?: string;
}

export interface AdminMusicSong {
  key: string;
  artist: string;
  title: string;
  year: number;
  list: string;
  status: 'pending' | 'resolving' | 'resolved' | 'downloading' | 'ready' | 'error';
  /** how the host plays it right now: file (downloaded), local (audio file in the folder), youtube (embed) */
  play: 'file' | 'local' | 'youtube' | null;
  videoId: string | null;
  /** the title of the YouTube video found for it */
  ytTitle: string | null;
  duration: number | null;
  /** the video was picked on the admin page */
  manual: boolean;
  error: string | null;
  attempts: number;
  bytes: number;
}

/** GET /api/admin/music: Song Quiz downloads (yt-dlp), YouTube cookies, every song's state. */
export interface AdminMusic {
  /** yt-dlp version, null: not installed */
  version: string | null;
  mode: 'download' | 'stream' | 'auto';
  preload: boolean;
  queued: number;
  running: number;
  /** bytes of all downloaded songs */
  bytes: number;
  cookies: AdminMusicCookies;
  test: AdminMusicTest | null;
  lists: { title: string; icon: string; total: number; ready: number; failed: number }[];
  songs: AdminMusicSong[];
}

/** GET /api/admin/overview (admin port). */
/** A saved training record on the admin page: the game's columns and how the player felt it went. */
export interface TrainingRow {
  /** column → value; the header is the game's text `<id>.training.col.<column>` */
  cols: Record<string, string | number>;
  /** the player's label in short, null: not labelled */
  felt: string | null;
}

/** Training data of one game (GET /api/admin/training): newest first. */
export interface AdminTrainingGame {
  id: string;
  icon: string;
  count: number;
  rows: (TrainingRow & { file: string; at: string; player: string; label: unknown })[];
}

/** A paid web service of a game (GameDef.quota, server/kit/quota.ts) in this month. */
export interface AdminQuota {
  /** the game */
  id: string;
  service: string;
  env: string;
  configured: boolean;
  /** 'YYYY-MM' */
  month: string;
  used: number;
  /** uses per month, 0: no limit */
  limit: number;
  defaultLimit: number;
  /** the limit was set on the admin page */
  own: boolean;
  reached: boolean;
  before: { month: string; used: number }[];
}

/**
 * Accounts with an e-mail address and a password (server/accounts.ts): `off` there are none, `mail` a
 * forgotten password is reset by mail, `admin` the admin sets a new one.
 */
export type AccountsMode = 'off' | 'mail' | 'admin';
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 200;

export interface AdminOverview {
  version: string;
  startedAt: number;
  profiles: AdminProfile[];
  lobbies: AdminLobby[];
  discord: AdminDiscord | null;
  moderator: AdminModerator;
  quotas: AdminQuota[];
  /** servers whose characters bring their progress along (server/transfer.ts) */
  servers: { key: string; url: string; at: number }[];
}

export interface StatLine {
  label: string;
  value: number;
  game?: string;
  /** id of the game, for its icon (absent for the arcade) */
  gameId?: string;
  icon?: string;
}

export interface AchievementInfo {
  key: string;
  icon: string;
  name: string;
  desc: string;
  /** unlocked for the first time */
  first?: boolean;
  count?: number;
  /** shop items this achievement unlocks */
  items?: string[];
}

export interface ProfileAchievement extends AchievementInfo {
  unlocked: boolean;
  /** a hidden achievement that is still locked (name and description are not revealed) */
  secret?: boolean;
  count: number;
  at: number | null;
  /** name of the game (null: core achievement) */
  game: string | null;
  /** id of the game ('arcade' for the minigames, null: core achievement) */
  gameId: string | null;
  /** the game's emoji icon (fallback for its pixel icon) */
  gameIcon?: string;
}

export interface ProfileDetails {
  profile: PublicProfile;
  stats: StatLine[];
  achievements: ProfileAchievement[];
  /** the profile's gold (only sent to the profile itself) */
  gold: number;
  /** the e-mail address of its account (GET /api/profile/details: only for the profile itself) */
  email?: string;
}

// ------------------------------------------------------------------ arcade (minigames on the phone)

export type ArcadeGameId = 'hoops' | 'jump' | 'chickens' | 'bat' | 'duck';

/** GET /api/arcade */
export interface ArcadeInfo {
  best: Record<ArcadeGameId, number>;
}

/** POST /api/arcade/score { game, score } */
export interface ArcadeScoreResult {
  best: number;
  /** a new personal best */
  record: boolean;
  /** an achievement this run unlocked */
  ach?: AchievementInfo;
}

// ------------------------------------------------------------------ lobby

/** Team settings of a game module: `teams: { min, max, minPerTeam, maxPerTeam }`. */
export interface TeamRule {
  min?: number;
  max?: number;
  minPerTeam?: number;
  /** no bigger teams: the lobby offers only as many teams as hold all players */
  maxPerTeam?: number;
  /** teams are a lobby choice: free-for-all (default) or teams */
  optional?: boolean;
}

/** How hard a game is to get into: 1 = easy … 3 = tricky (GameDef.difficulty). */
export type Difficulty = 1 | 2 | 3;

export interface GameInfo {
  id: string;
  icon: string;
  name: string;
  tagline: string;
  minPlayers: number;
  maxPlayers: number;
  /** roughly how long it takes with the default settings */
  minutes: number;
  difficulty: Difficulty;
  teams: TeamRule | null;
  audience: boolean;
  needs: GameNeed[];
  screen: GameScreen;
  /** beta game: the game selection shows a BETA badge */
  beta: boolean;
  /** no content in the server's language yet (GAME_LANG): greyed out, can't be started */
  untranslated: boolean;
  /** a favorite of the VIP this list is for (TV: the lobby owner, remote: the VIP's own) – listed first */
  favorite: boolean;
}

export interface TeamRef {
  id: number;
  name: string;
  color: string;
}

export interface Team extends TeamRef {
  members: string[];
}

export interface TeamsInfo {
  /** the selected game is played in teams (lobby shows the team tools) */
  enabled: boolean;
  /** the selected game can be played free-for-all or in teams (TeamRule.optional) */
  optional: boolean;
  count: number;
  min: number;
  max: number;
  list: TeamRef[];
  /** pid → team index */
  of: Record<string, number>;
  /**
   * the players pick their teams now: the host went on to the game's settings ("Weiter" on the TV
   * or the phone's remote, see HostRoomMsg.setup) – those of a Slop-Party at any time in the lobby
   */
  picking: boolean;
}

// ------------------------------------------------------------------ Slop-Party

/**
 * Why a Slop-Party can't draw a game now: no content in the server's language, set to practice
 * alone, somebody lacks motion sensors, more people than it seats, or it doesn't fit the teams.
 */
export type PartyUnfit = 'untranslated' | 'solo' | 'motion' | 'tooMany' | 'teams';

/** How many rounds a Slop-Party can have. */
export const PARTY_ROUNDS = { min: 3, max: 15, default: 5 };

/** What the host sets up in the lobby (server/party.ts). */
export interface PartySetup {
  on: boolean;
  rounds: number;
  /** ids of the games that may be drawn */
  pool: string[];
  /** teams for the whole party: how many (0: none) */
  teams: number;
  /** games that can't be drawn with who is here now */
  unfit: Record<string, PartyUnfit>;
}

/** One line of the table; `last`: the points of the last round, `wins`: rounds won (breaks ties). */
export interface PartyStanding {
  id: string;
  rank: number;
  points: number;
  wins: number;
  last: number;
}

/** … of the teams (`id`: the team index). */
export interface PartyTeamStanding extends Omit<PartyStanding, 'id'> {
  id: number;
}

/** A running Slop-Party. */
export interface PartyState {
  /** this round (1 = the first); after the last one it stays there */
  round: number;
  rounds: number;
  /** all rounds are played: the tables are final */
  over: boolean;
  /** this round's game; null: no game of the pool fits (or the party is over) */
  next: {
    gameId: string;
    team: boolean;
    bots: number;
    /** it can be played in teams or not: the host may change it (`teamMode`) */
    either: boolean;
  } | null;
  players: PartyStanding[];
  /** a party with teams: team games count here only, all others for the players only */
  teams: PartyTeamStanding[] | null;
}

export interface Emote {
  id: string;
  type: 'emoji' | 'img';
  /** emoji emotes */
  value?: string;
  /** image emotes */
  name?: string;
  url?: string;
  /** image emotes: an animated GIF (pixelated like the still ones) */
  animated?: boolean;
  /** the avatar acts it out on the TV */
  emotion: Emotion | null;
  /** how big it shows on the TV (S if missing) */
  size?: EmoteSize;
  /** ms a player waits before sending another emote of this size (0 / missing: none) */
  cooldown?: number;
  /** ms it stays on the TV before fading (GIFs: until they looped often enough) */
  hold?: number;
  /** 18+: not in SFW lobbies */
  nsfw?: boolean;
}

export const EMOTE_SIZES = ['S', 'M', 'L'] as const;
export type EmoteSize = (typeof EMOTE_SIZES)[number];
/** How much bigger a size is than S – on the TV *and* in pixels: a bigger emote has more pixels,
 *  not bigger ones (pictures 32/64/128 px, emojis 18/36/72 px; every pixel the same size). */
export const EMOTE_SCALE: Record<EmoteSize, number> = { S: 1, M: 2, L: 4 };

/** Admin page: how emotes behave. */
export interface EmoteSettings {
  /** a GIF stays on the TV until it played this often */
  loops: number;
  /** ms between two emotes of a size (per player) */
  cooldowns: Record<EmoteSize, number>;
}

/** An emote on the admin page: an emoji or a picture in EMOTES_DIR (the order is the emote bar's). */
export interface AdminEmote {
  id: string;
  type: 'emoji' | 'img';
  /** emoji */
  value?: string;
  /** pictures: the path in the emotes folder */
  file?: string;
  name: string;
  defaultName?: string;
  emotion: Emotion | null;
  /** the emotion was chosen on the admin page (else: the default of the emoji / the file's folder) */
  emotionSet: boolean;
  defaultEmotion: Emotion | null;
  hidden: boolean;
  size: EmoteSize;
  /** the size was chosen on the admin page (else: S, animated pictures M) */
  sizeSet: boolean;
  nsfw: boolean;
  /** pictures: frames of the original (> 1: animated) */
  frames?: number;
  /** pictures: changed in the sticker editor */
  edited?: boolean;
  /** pictures: size of the original (one frame) */
  width?: number;
  height?: number;
  /** pictures: the prepared emote (null: the picture couldn't be read, or it is still pending) */
  url?: string | null;
  /** pictures: still being prepared (the library loads in the background after a start) */
  pending?: boolean;
  /** pictures: the original (for the sticker editor) */
  sourceUrl?: string;
  error?: string;
}

/** Where the emotes are stored: EMOTES_DIR. */
export interface EmoteStorage {
  /** false: read-only (e.g. mounted with :ro) – nothing can be changed */
  writable: boolean;
  /** in a container: false = no volume, changes are gone after a rebuild; null: not in a container */
  mounted: boolean | null;
}

export interface AdminEmotes {
  emotes: AdminEmote[];
  /** EMOTES_DIR on the server */
  dir: string;
  storage: EmoteStorage;
  settings: EmoteSettings;
  /** largest upload in bytes */
  maxBytes: number;
  /** emote size in pixels */
  size: number;
}

// ------------------------------------------------------------------ game settings

export interface SettingOption {
  value: string;
  label: string;
  icon?: string;
  desc?: string;
  count?: number;
  custom?: boolean;
  errors?: number;
  badge?: string;
  badgeTitle?: string;
  /** adult content: not offered in SFW lobbies (shown with an 18+ mark otherwise) */
  nsfw?: boolean;
  /** made for kids (`@kinder: ja`): the only content selected in kids lobbies, left out elsewhere */
  kids?: boolean;
}

export type SchemaField =
  | {
      key: string;
      type: 'number';
      min: number;
      max: number;
      step?: number;
      default: number;
      unit?: string;
    }
  | { key: string; type: 'multi'; options: SettingOption[]; default: string[] }
  | {
      key: string;
      type: 'select';
      options: SettingOption[];
      default: string;
      /** show the options as their icons only (the label becomes the tooltip): flags, symbols */
      iconOnly?: boolean;
    }
  | { key: string; type: 'bool'; default: boolean }
  | { key: string; type: 'info'; text: string; icon?: string; warn?: boolean };

export type SettingValue = number | string | boolean | string[];
export type Settings = Record<string, SettingValue>;

// ------------------------------------------------------------------ results

/** What a game reports when it ends (`ctx.finish`). */
export interface RankingInput {
  id: string;
  score: number;
  /** own ranks (e.g. elimination order); otherwise ranked by score */
  rank?: number;
  /** score text, e.g. "1.200 Chips" */
  label?: string;
  /** a hat the avatar wears on the podium (e.g. the Dummkopf's clown hat) */
  hat?: PodiumHat;
}

/** Hats a game can put on a player for the podium. */
export type PodiumHat = 'clown';

export interface RankEntry {
  id: string;
  score: number;
  rank: number;
  pose: Pose;
  label?: string;
  hat?: PodiumHat;
}

export interface TeamResult extends TeamRef {
  score: number;
}

export interface StatsCard {
  id: string;
  rank: number;
  score: number;
  /** gold won in this game */
  gold: number;
  label?: string;
  stats: StatLine[];
  earned: AchievementInfo[];
}

// ------------------------------------------------------------------ views

/** A view that a game module sets (`data` is game specific). */
export interface GameView<D = unknown> {
  screen: 'game';
  game: string;
  data: D;
}

export type HostView =
  | { screen: 'loading' }
  | GameView
  | {
      screen: 'podium';
      gameId: string;
      ranking: RankEntry[];
      noWinner: boolean;
      teams: TeamResult[] | null;
      /** the end of a Slop-Party (the ranking is its table): the winning team, extra gold by player */
      party?: { team: number | null; gold: Record<string, number> };
    }
  | { screen: 'stats'; cards: StatsCard[] }
  /** between the games of a Slop-Party: what it shows is in the room message (PartyState) */
  | { screen: 'party' };

export type PlayerView =
  | { screen: 'lobby' }
  | { screen: 'spectate'; audience?: boolean }
  | { screen: 'party' }
  | (GameView & { audience?: boolean })
  | {
      screen: 'result';
      rank: number;
      score: number;
      label?: string;
      total: number;
      pose: Pose;
      noWinner: boolean;
      earned: AchievementInfo[];
      /** gold won in this game */
      gold: number;
      /** the end of a Slop-Party: its table, and whether the player's team won */
      party?: { teamWon: boolean };
    };

// ------------------------------------------------------------------ game types

/**
 * What a game sends and receives. A game declares the parts it uses, e.g.
 *   type PokerTypes = { host: PokerHostView; player: PokerPlayerView; playerMsg: PokerMsg };
 * and gets a typed `ctx` (server: GameCtx<PokerTypes>) and typed screens on the client.
 */
export interface GameTypes {
  /** the TV view (`ctx.host`) */
  host: unknown;
  /** a phone view (`ctx.player`) */
  player: unknown;
  /** the view of watching phones (`ctx.audience`) */
  audience: unknown;
  /** fire-and-forget events to the TV (`ctx.hostEvent`) */
  hostEvent: unknown;
  /** fire-and-forget events to phones (`ctx.playerEvent`, `ctx.broadcastEvent`) */
  playerEvent: unknown;
  /** what phones send (`onPlayer` / `onAudience`) */
  playerMsg: unknown;
  /** what the TV sends (`onHost`) */
  hostMsg: unknown;
}

/** The type of one part of a game's GameTypes (unknown if the game doesn't declare it). */
export type GamePart<G, K extends keyof GameTypes> = K extends keyof G ? G[K] : unknown;

/** Messages from the TV to a game: its own ones plus "Weiter". */
export type HostMsg<G> = (G extends { hostMsg: infer M } ? M : never) | { a: 'next' };

// ------------------------------------------------------------------ messages: server → clients

/** The server adds its clock to every message (clients sync timers with it). */
type Stamped<T> = T & { now: number };

export interface HostRoomMsg {
  t: 'room';
  code: string;
  /** a read-only TV view whose device may now show the host screen (its VIP took the lobby over): reload */
  hostable?: boolean;
  joinUrl: string;
  /** the VIP who opened the lobby (their row in the player list has no ✕) */
  owner: string | null;
  /** project page (REPORT_URL): where to help, e.g. with translations */
  repoUrl: string;
  /** the running version ("0.9.0", "beta-abc1234" …) for the lobby's corner; only with SHOW_VERSION */
  version?: string;
  phase: Phase;
  gameId: string | null;
  selectedGame: string;
  /** the lobby's step: false = the game list, true = the selected game's settings (+ teams) */
  setup: boolean;
  players: RoomPlayer[];
  games: GameInfo[];
  teams: TeamsInfo;
  emotes: Emote[];
  /** Discord bot online: whether this lobby is hidden there ("Auf Discord" switch, hidden by default) */
  discord?: { hidden: boolean };
  /** phones may create new profiles in this lobby (otherwise only existing profiles and guests) */
  newProfiles: boolean;
  /** nobody new may join (Room.mayJoin): who was here before comes back */
  locked: boolean;
  /** the Slop-Party as set up in the lobby */
  partySetup: PartySetup;
  /** the running Slop-Party */
  party: PartyState | null;
  /** SFW lobby: no 18+ content (sets, shop items), masked swear words, a tame moderator */
  sfw: boolean;
  /** the admin limited the VIP to SFW (or kids): no 18+ */
  sfwLocked: boolean;
  /** 18+, SFW or kids (`sfw` is true for the last two) */
  rating: Rating;
  /** the loosest rating this lobby may have: the admin's limit for the VIP (`adult`: no limit) */
  ratingFloor: Rating;
  /** the AI moderator (only when the server has an API key, see server/moderator/) */
  moderator?: ModeratorInfo;
  /** the running game is paused by the host / can be paused at all */
  paused: boolean;
  /** the countdown after a pause: the game stands still until then (server time) */
  resumeAt?: number;
  pausable: boolean;
}

// ------------------------------------------------------------------ AI moderator

/** How the AI moderator of a VIP's lobbies behaves (stored per VIP). */
export interface ModeratorPrefs {
  on: boolean;
  /** a mood preset id (ModeratorInfo.moods) */
  mood: string;
  /** how much it talks: 1 = little, 2 = normal, 3 = a lot */
  talk: number;
  /** free text: extra wishes for its behaviour ("calls everybody 'Schatzi'") */
  style: string;
  /** voice of the server-side speech (ModeratorInfo.voices or .localVoices); ignored for the browser voice */
  voice: string;
  /** show the comment as a text bubble on the TV (off: voice only) */
  subtitles: boolean;
}

// ------------------------------------------------------------ a VIP's own API keys (server/vip-keys.ts)

export const OWN_KEYS = ['anthropic', 'openai', 'google'] as const;
export type OwnKey = (typeof OWN_KEYS)[number];
/** The Claude models a VIP with an own key can choose; the first one is the default (the cheapest). */
export const OWN_MODELS = ['claude-haiku-5-5', 'claude-opus-5-5'] as const;
/** What a VIP limits: comments per hour and day, Street View panoramas per month. */
export const OWN_LIMITS = {
  perHour: { default: 120, max: 1000 },
  perDay: { default: 600, max: 5000 },
  // (what Google gives for free)
  panoramas: { default: 5000, max: 100_000 },
} as const;
export type OwnLimit = keyof typeof OWN_LIMITS;

/** GET /api/host/keys */
export interface OwnKeysInfo {
  /** `needed`: the server has none of its own; `hint`: the last characters (null: no key) */
  keys: Record<OwnKey, { needed: boolean; hint: string | null }>;
  model: string;
  limits: Record<OwnLimit, number>;
  /** comments today, estimated USD of the last 30 days, panoramas this month */
  used: { today: number; costUsd30: number; panoramas: number };
  lastError: string | null;
}

export interface ModeratorInfo {
  prefs: ModeratorPrefs;
  moods: { id: string; name: string }[];
  /** voices to choose from (server speech only) */
  voices: string[] | null;
  /** local voices (Piper and Pocket TTS, from the voices folder) – `id` is the value for ModeratorPrefs.voice */
  localVoices: { id: string; name: string }[];
  /** how it is heard: server speech (OpenAI or local voices), the TV browser's own voice, or subtitles only */
  speech: 'openai' | 'local' | 'browser' | 'off';
  /** the comment limit of the server is used up (for now) */
  limited: boolean;
}

/** A comment of the AI moderator for the TV: subtitle + (optional) speech as MP3 or WAV. */
export interface ModeratorSay {
  t: 'mod';
  id: number;
  text: string;
  /** base64 audio (server speech): WAV from the Realtime API, MP3 from the old speech API */
  audio?: string;
  /** no MP3: the TV reads it with the browser's own voice (MODERATOR_TTS=browser) – otherwise subtitle only */
  browser?: boolean;
  mood: string;
}

/** What a player pays the AI moderator for: `read` – the text word for word, `wish` – it works it in. */
export const SAY_MODES = ['read', 'wish'] as const;
export type SayMode = (typeof SAY_MODES)[number];
/** Longest text a player can give the moderator. */
export const MAX_SAY = 200;
/** Why the moderator didn't take a text (or, `failed`, couldn't say it: the gold is back). */
export type SayError =
  'off' | 'limited' | 'text' | 'profane' | 'pending' | 'full' | 'gold' | 'failed';
/** The answer to { t: 'modSay' }: taken (paid) or why not, and the player's gold now. */
export type SayResult = { t: 'modSay'; error?: SayError; gold: number };

export interface PlayerRoomMsg {
  t: 'room';
  phase: Phase;
  gameId: string | null;
  selectedGame: string;
  selectedName: string;
  /** what the selected game (a lobby set up for a Slop-Party: any of its pool) needs from the phones */
  selectedNeeds: GameNeed[];
  /** what the selected (or running) game needs from a shared screen: phones light up 📺 for `shared` */
  selectedScreen: GameScreen;
  players: RoomPlayer[];
  /** the running Slop-Party */
  party: PartyState | null;
  /** the lobby is set up for a Slop-Party of so many rounds */
  partyRounds?: number;
  teams: TeamsInfo;
  /** the running game is paused by the host */
  paused: boolean;
  /** the countdown after a pause: the game stands still until then (server time) */
  resumeAt?: number;
  /** a TV is connected: it plays the game's sound (a PC's sound is off by default then) */
  tv?: true;
  /** this profile has a phone connected: on a PC, motion games are played on it */
  phone?: true;
  /** players can have the AI moderator say something, for this much gold (missing: not possible) */
  say?: { price: number };
  /** VIP phones: what the TV lobby shows (remote control) */
  vip?: {
    code: string;
    /** the address phones join at (PUBLIC_URL or the guessed LAN address): the invite is <joinUrl>/<code> */
    joinUrl: string;
    games: GameInfo[];
    /** the lobby's step (HostRoomMsg.setup) */
    setup: boolean;
    canAgain: boolean;
    canReport: boolean;
    discord?: { hidden: boolean };
    newProfiles: boolean;
    locked: boolean;
    partySetup: PartySetup;
    pausable: boolean;
    sfw: boolean;
    sfwLocked: boolean;
    rating: Rating;
    ratingFloor: Rating;
    /** only the lobby owner's phone: the AI moderator settings (same as the TV's 🎙️ modal) */
    moderator?: ModeratorInfo;
    /** the TV's background music (once the TV reported it) */
    music?: MusicState;
    /** the volume of the TV's sound effects (once the TV reported it) */
    sfx?: VolumeState;
    /**
     * no TV is connected: this phone is the lobby's speaker – it runs the TV view in the background
     * (/tv/<CODE>?embed&speaker), which passes the game's sound on to the phones with sound on
     */
    speaker?: true;
  };
}

/** How loud the TV's music or its sound effects are. */
export interface VolumeState {
  /** volume 0–100 (0 when muted) */
  vol: number;
  muted: boolean;
}

/** The TV's background music: its volume (the remote shows it) and what plays. */
export interface MusicState extends VolumeState {
  /** SONGS key of the playing track, null when none plays */
  track: string | null;
  /** the genres its menu music plays (the remote ticks them) */
  genres?: MusicGenre[];
  /**
   * What the phones with sound on play: the track – or, while the TV's sound waits for a key
   * press, the music (track or playlist) it is going to play. Not sent to the phones as part of this.
   */
  play?: string | null;
  /** where that music is (see MusicSync); missing while nothing plays yet */
  sync?: MusicSync | null;
  /**
   * The track changed because the one before had ended (a playlist moving on by itself): the
   * phones play theirs to its end first. Else (a skip, a new round, other music) they cut over too.
   */
  ended?: boolean;
}

/**
 * Where the lobby's music is, so that the phones and PCs play it along: at the server time `at` the
 * TV's track was `pos` seconds into the file of its render `variant` (shared/music-manifest.ts),
 * with this intensity (its tempo) from there on. `fade`: it fades out instead, over so many seconds.
 * The phones seek once per track and again only when they drift apart (Chip.followMusic).
 */
export interface MusicSync {
  /** SONGS key of the track */
  track: string;
  variant: MusicVariant;
  pos: number;
  at: number;
  intensity: number;
  fade?: number;
}

/**
 * The named sound effects of the chiptune engine (client/js/common/audio.ts) that the TV passes
 * on to the phones whose sound is on – so a group without the TV in the room hears the game too.
 */
export const SFX_NAMES = [
  'blip',
  'click',
  'join',
  'submit',
  'tick',
  'ding',
  'coin',
  'achievement',
  'pop',
  'buzzer',
  'drumroll',
  'fanfare',
  'win',
  'roundOver',
  'oops',
  'sad',
  'thud',
  'chips',
  'cashIn',
  'knock',
  'flip',
  'alarm',
  'whoosh',
] as const;
export type SfxName = (typeof SFX_NAMES)[number];

/** All the TV passes on: the named sound effects and the sounds of the library (`audio.fx`). */
export const RELAYED_SOUNDS: readonly (SfxName | FxName)[] = [...SFX_NAMES, ...FX_NAMES];

/** A sound effect the TV played, for the phones with sound on: its name and its number arguments. */
export interface SfxMsg {
  t: 'sfx';
  name: SfxName | FxName;
  /**
   * at most two numbers (tick: urgent 0/1, drumroll: seconds, chips: count, cashIn: amount, unit;
   * a sound of the library: volume, rate)
   */
  args: number[];
}

export interface GameEventMsg<D = unknown> {
  t: 'gameEvent';
  game: string;
  data: D;
}

/**
 * The first message of every connection (TV, TV view, phone): the version of the running server
 * (build + translations, see WebApp.version in server/web.ts). A page of another version asks for
 * a refresh (client/js/common/update.ts). Pages of older builds read it: keep its shape.
 */
export type VersionMsg = { t: 'version'; v: string };

export type ErrorMsg = { t: 'error'; key: string; params?: Record<string, string | number> };
export type AchievementMsg = { t: 'achievement'; pid?: string; ach: AchievementInfo };

/**
 * A game's intro (its TV view has `screen: 'intro'`): the players who pressed "Bereit" (`ready`) of
 * those it waits for (`need`: the online players, bots left out). Everybody ready: the game goes on
 * as if the host pressed "Weiter". null: no intro shown.
 */
export interface IntroReady {
  ready: string[];
  need: string[];
}
export type IntroReadyMsg = { t: 'introReady'; state: IntroReady | null };

export type ServerToHost = Stamped<
  | HostRoomMsg
  | IntroReadyMsg
  | { t: 'view'; view: HostView | null }
  | { t: 'joined'; pid: string }
  | SettingsMsg
  | { t: 'settingsChanged'; gameId: string }
  | { t: 'emote'; id: string; pid: string }
  | { t: 'remote'; cmd: 'music' | 'sfx' | 'wake' }
  /** the VIP's remote sets the volume of the music or the sound effects (0–100) */
  | { t: 'remote'; cmd: 'musicVol' | 'sfxVol'; vol: number }
  /** the VIP's remote ticks or unticks a genre of the menu music */
  | { t: 'remote'; cmd: 'genre'; genre: MusicGenre; on: boolean }
  /** demo mode (the viewer is a host screen) */
  | { t: 'demo'; gameId: string; endsAt: number }
  | { t: 'demoEnd'; reason: string }
  | TimeReply
  | VersionMsg
  | ErrorMsg
  | AchievementMsg
  | GameEventMsg
  | ModeratorSay
>;

/**
 * To a TV that waits for a host (/tv, websocket /ws/pair): the code it shows, with the link and its
 * QR code (SVG) – then, once a VIP opened the lobby with it, that it is this lobby's TV now.
 */
export type ServerToPairing = Stamped<
  | { t: 'pairing'; code: string; url: string; qr: string }
  | { t: 'paired'; code: string }
  | TimeReply
  | VersionMsg
>;

export type ReportKind = 'ui' | 'bug' | 'content';

/** 🚩 on VIP phones: the category and what the phone shows (for display and function reports). */
export interface ReportRequest {
  t: 'report';
  kind: ReportKind;
  client?: { screen: string; ua: string; size: string };
}

export type ReportResult = {
  t: 'report';
  kind: ReportKind;
  url?: string;
  /** off: reporting switched off, nothing: no content on screen, custom: an own set */
  problem?: 'off' | 'nothing' | 'custom';
  set?: string;
};

export type SettingsMsg = {
  t: 'settings';
  gameId: string;
  schema: SchemaField[];
  values: Settings | null;
};

export type ServerToPlayer = Stamped<
  | PlayerRoomMsg
  | IntroReadyMsg
  /** a player's emote (only in games whose phones show the players: GameDef.phoneEmotes) */
  | { t: 'emote'; id: string; pid: string }
  | { t: 'view'; view: PlayerView }
  /** VIP phones: the settings of a game (remote control) */
  | SettingsMsg
  /** VIP phones: the link to a prefilled GitHub issue, or why there is none */
  | ReportResult
  | SayResult
  | ErrorMsg
  | AchievementMsg
  | GameEventMsg
  /** the answer to a ping (round trip time, see client/js/common/ping.ts) */
  | { t: 'pong'; n: number }
  | TimeReply
  | VersionMsg
  /** the admin changed the emotes: the new emote bar */
  | { t: 'emotes'; emotes: Emote[] }
  /** sound on (see { t: 'sound' }): a sound effect the TV played */
  | SfxMsg
  /** sound on: the track the TV plays (SONGS key), null when none – sent again when it changes */
  /** ended: the TV's track ended by itself – play the one here to its end first (followMusic) */
  | { t: 'music'; track: string | null; ended?: boolean; sync?: MusicSync | null }
>;

// ------------------------------------------------------------------ messages: clients → server

/**
 * Game specific messages carry `t: 'game'` plus whatever the game module expects. Phones add
 * `ts` (when the player acted) and `shown` (when the screen appeared), both in server time – the
 * server bounds them and takes them off before the game sees the message (server/kit/timing.ts).
 * A game's own message must not have a field `t`: it would replace the 'game' (see NoType).
 */
export type GameMsg = { t: 'game'; ts?: number; shown?: number; [key: string]: unknown };
/** what a phone or a bot sends for a game: anything but a `t` of its own */
export type NoType = { t?: never };

/**
 * Clock sync (client/js/common/clock.ts): the client sends its own clock `c`, the server answers
 * at once with `c` and its clock (`now`, as in every message). Phones, TVs and viewers.
 */
export type TimeRequest = { t: 'time'; c: number };
export type TimeReply = { t: 'time'; c: number };

export type HostToServer =
  | { t: 'settings'; gameId: string }
  /** settings changed on this screen: the room keeps them and shows them on the other screens */
  | { t: 'setValues'; gameId: string; values: Settings }
  | { t: 'select'; gameId: string }
  | { t: 'start'; gameId: string; settings?: Settings }
  | {
      t:
        | 'again'
        | 'next'
        | 'lobby'
        | 'abort'
        | 'newCode'
        | 'closeLobby'
        | 'revokeAll'
        | 'shuffleTeams';
    }
  /** freeze the running game (timers, input) / let it go on */
  | { t: 'pause' | 'resume' }
  | { t: 'kick'; id: string }
  | { t: 'addBot' }
  | { t: 'removeBot'; id: string }
  | { t: 'teamCount'; n: number }
  | { t: 'teamMode'; on: boolean }
  /** the lobby's step (HostRoomMsg.setup): "Weiter" to the settings, "Zurück" to the game list */
  | { t: 'lobbyStep'; setup: boolean }
  /** hide this lobby from the Discord channels (or show it again) */
  | { t: 'discord'; hidden: boolean }
  /** allow or forbid creating new profiles in this lobby (guests are always possible) */
  | { t: 'newProfiles'; on: boolean }
  /** lock the lobby: only who was here before may join (or open it again) */
  | { t: 'lock'; on: boolean }
  /** Slop-Party: set it up in the lobby (while it runs only the pool can be changed) … */
  | {
      t: 'party';
      a: 'setup';
      on?: boolean;
      rounds?: number;
      teams?: number;
      pool?: string[];
    }
  /** … start it, draw another game, end it early. The drawn game starts with `start`. */
  | { t: 'party'; a: 'start' | 'redraw' | 'end' }
  /** SFW lobby on/off – short for `rating` sfw / adult */
  | { t: 'sfw'; on: boolean }
  /** 18+, SFW or kids lobby (never looser than the limit the admin set for the VIP) */
  | { t: 'rating'; rating: Rating }
  /** AI moderator: change the settings of the VIP (stored) / say something to try it out */
  | { t: 'moderator'; prefs: Partial<ModeratorPrefs> }
  | { t: 'moderatorTest' }
  /** ♥ on a game card: the VIP's favorite games come first (TV: the lobby owner's, remote: the VIP's own) */
  | { t: 'favorite'; gameId: string; on: boolean }
  | { t: 'setTeam'; pid: string; team: number }
  /** heartbeat of the host screen (every 5 s): without one for HOST_TIMEOUT the lobby is closed */
  | { t: 'hb' }
  /** the TV's music volume / track changed (shown on the VIP remote) */
  | { t: 'audio'; music: MusicState; sfx?: VolumeState }
  /** a sound effect the TV played: passed on to the phones with sound on */
  | SfxMsg
  | TimeRequest
  | GameMsg;

export type PlayerToServer =
  | { t: 'hb'; v: boolean }
  /** measures the round trip: answered at once with { t: 'pong', n } */
  | { t: 'ping'; n: number }
  | TimeRequest
  | { t: 'emote'; id: string }
  | { t: 'team'; team: number }
  /**
   * pays the AI moderator to say this on the TV (answered with SayResult). A wish is anonymous
   * unless `anonymous` is false: the moderator isn't told who sent it.
   */
  | { t: 'modSay'; mode: SayMode; text: string; anonymous?: boolean }
  /** "Bereit" on a game's intro (see IntroReady) */
  | { t: 'ready' }
  /** the phone's sensors (sent after connecting and when they change) */
  | { t: 'caps'; motion: MotionState }
  /** the phone plays music or sound effects itself: send it the TV's (sent after connecting and on change) */
  | { t: 'sound'; on: boolean }
  | {
      t: 'vip';
      cmd:
        | HostToServer
        | { t: 'music' | 'sfx' }
        | { t: 'musicVol' | 'sfxVol'; vol: number }
        | { t: 'genre'; genre: MusicGenre; on: boolean }
        | ReportRequest;
    }
  | GameMsg;

// ------------------------------------------------------------------ shop

export interface ItemLock {
  reason: 'achievement' | 'price';
  key?: string;
  name?: string;
  price?: number;
}

export interface ShopListing {
  slots: readonly Slot[];
  gold: number;
  items: (Item & {
    lock: ItemLock | null;
    /** how it is obtained: an achievement reward, bought with gold, or free */
    kind: 'achievement' | 'gold' | 'free';
    /** gold items: bought already (others: true) */
    owned: boolean;
    /** an achievement reward that is still a secret (name empty, shown as "?") */
    hidden: boolean;
  })[];
  equip: Partial<Record<Slot, string>>;
}
