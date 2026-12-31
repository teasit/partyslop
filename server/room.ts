import os from 'node:os';
import fs from 'node:fs';

import { genCode } from './auth.ts';
import { PALETTE, randomId } from './util.ts';
import { payouts } from './gold.ts';
import { saveDrawing } from './drawings.ts';
import { CORE_ACHIEVEMENTS, achText, missingCoreAchievements } from './achievements.ts';
import { ARCADE_GAMES } from './arcade.ts';
import { issueUrl, isReportKind, type ContentReport } from './report.ts';
import { LobbyBots } from './lobbybots.ts';
import { RoomModerator, normalizePrefs, DEFAULT_PREFS, type ModPlayer } from './moderator/index.ts';
import { cleanComment } from './moderator/spoiler.ts';
import { cleanText, isProfane } from './text.ts';
import type { Gender, Pose, Slot } from '../shared/items.ts';

const MOTION_STATES: MotionState[] = ['ok', 'none', 'ask', 'denied', 'insecure', 'unknown'];
import { ContentTrack } from './tracking.ts';
import { isUntranslated } from './content.ts';
import {
  balanceTeams,
  fillTeams,
  shuffleTeams,
  teamRange,
  MAX_TEAMS,
  TEAM_COLORS,
} from './teams.ts';
import { TeamPlay } from './kit/teamplay.ts';
import {
  botsFor,
  Party,
  partyFit,
  type PartyCandidate,
  type PartyCrowd,
  type PartyGame,
  type PartyHonours,
} from './party.ts';
import {
  actedAt,
  deadlineGrace,
  elapsed,
  rttOf,
  takeStamps,
  viewAge,
  DEFAULT_RTT,
  type Stamps,
} from './kit/timing.ts';
import {
  isRating,
  stricter,
  MAX_SAY,
  SAY_MODES,
  PARTY_ROUNDS,
  RELAYED_SOUNDS,
  type Rating,
} from '../shared/protocol.ts';
import { MUSIC_VARIANTS } from '../shared/music-manifest.ts';
import { knownGenres } from '../shared/music-genres.ts';
import type { RoomManager } from './rooms.ts';
import type { LobbySnapshot } from './discord/card.ts';
import type {
  Deps,
  GameCtx,
  GameDef,
  GameInstance,
  ModEvent,
  PlayerSocket,
  Profile,
  Socket,
} from './types.ts';
import type {
  AchievementInfo,
  GameInfo,
  GameNeed,
  HostRoomMsg,
  HostToServer,
  HostView,
  Phase,
  PlayerRoomMsg,
  PlayerToServer,
  Emote,
  ModeratorInfo,
  MotionState,
  PartySetup,
  PartyStanding,
  PartyState,
  PlayerView,
  ProfileDetails,
  PublicProfile,
  RankEntry,
  RankingInput,
  IntroReadyMsg,
  RoomPlayer,
  SchemaField,
  ServerToHost,
  ServerToPlayer,
  SayError,
  MusicState,
  VolumeState,
  MusicSync,
  Settings,
  StatLine,
  StatsCard,
  Team,
  TeamsInfo,
} from '../shared/protocol.ts';

/** Messages without the server clock (send() adds it). */
export type Unstamped<T> = T extends unknown ? Omit<T, 'now'> : never;
type HostOut = Unstamped<ServerToHost>;
type PlayerOut = Unstamped<ServerToPlayer>;

const IN_DOCKER = fs.existsSync('/.dockerenv');

/**
 * What the owner's lobby control in the player page (a TV view with their host login) may send: what the TV
 * lobby's buttons send – not the TV's own heartbeat, sound or game messages.
 */
const PANEL_COMMANDS = new Set<string>([
  'favorite',
  'rating',
  'sfw',
  'newProfiles',
  'discord',
  'revokeAll',
  'moderator',
  'moderatorTest',
]);
/** What a paired TV may send (see onPairedMessage). */
const PAIRED_MESSAGES = new Set<string>(['hb', 'time', 'audio', 'sfx', 'settings']);
/**
 * Host commands the lobby's VIP may send from their phone (the remote). Only the VIP who opened the
 * lobby (Room.owner) has a remote – other VIPs in the lobby play like everybody else.
 */
const VIP_COMMANDS = new Set<string>([
  'settings',
  'setValues',
  'kick',
  'addBot',
  'removeBot',
  'select',
  'start',
  'again',
  'next',
  'pause',
  'resume',
  'lobby',
  'abort',
  'newCode',
  'teamCount',
  'teamMode',
  'lobbyStep',
  'shuffleTeams',
  'setTeam',
  'closeLobby',
  'discord',
  'newProfiles',
  'lock',
  'party',
  'sfw',
  'rating',
  // the AI moderator settings (stored on the owner's profile)
  'moderator',
  'moderatorTest',
]);
/** Remote commands that only the TV can execute (sound toggles; VOLUME is checked separately). */
const REMOTE_ONLY = new Set<string>(['music', 'sfx']);
/** Remote commands that set a volume of the TV. */
const VOLUME = new Set<string>(['musicVol', 'sfxVol']);

const clampVol = (vol: number) => Math.round(Math.max(0, Math.min(100, vol)));

/** Game timers that can be frozen while the host pauses the game (`at`: the time it stands at). */
interface GameClock {
  pause(at: number): void;
  resume(): void;
}

/** Timestamps further in the future than this are not game deadlines. */
const MAX_DEADLINE_MS = 24 * 3_600_000;

const EMOTE_RATE = 5; // tokens per second
const EMOTE_BURST = 10;
/** sound effects the TV passes on to the phones: at most this many per second (and in a burst) */
const SFX_RATE = 20;
const SFX_BURST = 30;
/** at most this many texts players paid for wait for the moderator */
const MAX_PAID_SAYS = 5;
/** At most this many guest profiles per lobby. */
export const MAX_GUESTS = 200;

function lanAddress(): string | null {
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family === 'IPv4' && !a.internal) return a.address;
    }
  }
  return null;
}

/**
 * The one and only game room. Holds connected hosts & players, the running game and
 * routes messages between them. Games are plugged in via the game module interface
 * (see server/games/README.md).
 */
/** Shop slots as the moderator reads them (German, like the rest of its prompt). */
const SLOT_LABELS: Record<Slot, string> = {
  hat: 'Hut',
  hair: 'Frisur',
  glasses: 'Brille',
  outfit: 'Outfit',
  pants: 'Hose',
  arms: 'Ärmel',
  cape: 'Umhang',
  boots: 'Schuhe',
};

/** at most this many lobby remarks in a row (reset when a game ends) */
const LOBBY_TALK_MAX = 20;

/**
 * A message as sent: its JSON with the server's clock (`now`, every message has it) – built from
 * one JSON.stringify, `now` spliced in (the last `now` wins, as with `{ ...obj, now }`).
 */
export function frame(obj: object): string {
  const body = JSON.stringify(obj);
  const now = Date.now();
  return body === '{}' ? `{"now":${now}}` : `${body.slice(0, -1)},"now":${now}}`;
}

/**
 * Where the music is, as the TV says it (checked); null when it doesn't (nothing plays) or any
 * field is wrong: the track (a SONGS key), its render, the position in its file, the server time
 * of that position, the intensity and an optional fade.
 */
function musicSync(raw: MusicSync | null | undefined): MusicSync | null {
  const num = (v: unknown, min: number, max: number) =>
    typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : null;
  const track = typeof raw?.track === 'string' && /^\w{1,40}$/.test(raw.track) ? raw.track : null;
  const variant = MUSIC_VARIANTS.find((v) => v === raw?.variant) ?? null;
  // a file is a few minutes long
  const pos = num(raw?.pos, 0, 3600);
  // what a message may take, and clocks a little apart
  const at = num(raw?.at, Date.now() - 60_000, Date.now() + 60_000);
  const intensity = num(raw?.intensity, 0, 1);
  if (track === null || variant === null || pos === null || at === null || intensity === null)
    return null;
  const fade = num(raw?.fade, 0.01, 10);
  return { track, variant, pos, at, intensity, ...(fade === null ? {} : { fade }) };
}

export class Room {
  /** the shared services */
  private shared: Deps;
  /** … as this lobby has them: with its VIP's own API keys, if they have some (server/vip-keys.ts) */
  get d(): Deps {
    const { shared } = this;
    return (this.manager && shared.vipKeys?.depsFor(this.owner, shared)) || shared;
  }
  /** the lobby code, also the URL (/<code>) */
  code: string;
  manager: RoomManager | null;
  /**
   * the lobby's VIP: the profile that opened it – or, after it left, the VIP that took it over
   * (handOver). Only it may show the host screen and has the remote.
   */
  owner: string | null = null;
  createdAt = Date.now();
  lastActive = Date.now();
  /**
   * when the lobby's VIP was last seen: a heartbeat of their host screen, or their phone connected
   * here – see RoomManager.sweep / HOST_TIMEOUT
   */
  hostSeen = Date.now();
  /** … themselves: not a paired TV that stands in for them (hostAlive) */
  ownerSeen = Date.now();
  /** the TVs paired with this lobby (Auth.tv): its TV without a host login, see RoomManager.reserve */
  tvs = new Set<string>();
  hosts = new Set<Socket>();
  /** profileId → its sockets (a phone may be connected twice for a moment) */
  socks = new Map<string, Set<PlayerSocket>>();
  /** the stamps of every player's last game message (fair timing, server/kit/timing.ts) */
  stamps = new Map<string, Stamps>();
  phase: Phase = 'lobby';
  selectedGame: string;
  lastSettings: Record<string, Settings> = {};
  /** game id → the rating lastSettings were chosen under and which keys are content selections (Room.lastValues) */
  lastRated: Record<string, { rating: Rating; multi: string[] }> = {};
  /** the same for a Slop-Party: it keeps settings of its own (GameDef.party) */
  partySettings: Record<string, Settings> = {};
  partyRated: Record<string, { rating: Rating; multi: string[] }> = {};
  /** the running game – game specific messages are checked by the game itself */
  game: GameInstance<any> | null = null;
  gameId: string | null = null;
  ctx: GameCtx | null = null;
  participants = new Set<string>();
  /**
   * Participants of the running game who came back after their grace period (RECONNECT_GRACE): they
   * keep their place in the game (scores, seats …), but the game sees them offline and their phone
   * watches – like a late joiner (see addPlayer).
   */
  dropped = new Set<string>();
  hostView: HostView | null = null;
  /** the game's intro is on the TV (its view's key): who pressed "Bereit" (see IntroReady) */
  intro: { key: string; ready: Set<string> } | null = null;
  playerViews = new Map<string, PlayerView>();
  /** pid → achievement key → { first, count } (this game) */
  earned = new Map<string, Map<string, { first: boolean; count: number }>>();
  /** the last finished game: ranking and the gold each player won */
  result: { gameId: string; ranking: RankEntry[]; gold: Map<string, number> } | null = null;
  emoteBuckets = new Map<string, { tokens: number; at: number }>();
  /** the last emote of every player (GameDef.emoteCooldown) */
  emoteAt = new Map<string, number>();
  /** "<pid>|<size>" → when that player last sent an emote of that size (M / L have a cooldown) */
  emoteSizeAt = new Map<string, number>();
  /** what the phones were last told about the emotes (a new list or SFW switch: they get it again) */
  emoteState: { list: Emote[]; sfw: boolean } | null = null;
  teamCount = 2;
  /** the lobby's step on the host screens: the selected game's settings (HostRoomMsg.setup) */
  lobbySetup = false;
  /** pid → team index (lobby choice, kept between games) */
  teamOf = new Map<string, number>();
  /** game id → played in teams (only for games with optional teams) */
  teamMode: Record<string, boolean> = {};
  /** the running game is played in teams */
  teamsActive = false;
  /** … and every team plays as one player (TeamRule.together) */
  teamPlay: TeamPlay | null = null;
  /**
   * players who only watch (audience): they came into a running game. Watching is no choice – back
   * in the lobby everybody plays the next game (toLobby)
   */
  watchers = new Set<string>();
  audienceView: PlayerView | null = null;
  settingsTimer?: NodeJS.Timeout;
  /** bots the host added to try out games */
  bots: LobbyBots = new LobbyBots(this);
  /** the lobby is not shown in the Discord channels (server/discord/) unless the VIP opts in */
  discordHidden = true;
  /** phones may create new profiles here (off by default – config NEW_PROFILES – existing profiles and guests only; the VIP can switch it) */
  newProfiles = false;
  /** the host locked the lobby: nobody new may join (mayJoin) */
  locked = false;
  /** the profiles that have been in this lobby (not kicked since): they may come back while it is locked */
  members = new Set<string>();
  /** the Slop-Party as the host set it up in the lobby */
  partySetup: { on: boolean; rounds: number; pool: Set<string>; teams: number };
  /** the running Slop-Party: it starts the games, its table comes between them */
  party: Party | null = null;
  /** the party whose prizes are paid */
  private honoured: Party | null = null;
  /** a game of the party is being started (its settings load) */
  partyStarting = false;
  /** what the host chose in the lobby (🔞 / 🧸 / 🧒; 18+ is the default) – see `rating` */
  ratingChosen: Rating = 'adult';
  /** guest profiles of this lobby (Store.transient, removed when the lobby closes) */
  guests = new Set<string>();
  /** pid → motion sensors of the phone (reported by the phone, see client/js/common/motion.ts) */
  motion = new Map<string, MotionState>();
  /** the AI moderator of this lobby (created on first use; never in demo rooms) */
  modInst: RoomModerator | null = null;
  modSeq = 0;
  /** pid → grace timer: lost the connection, keeps its place until the phone is back (RECONNECT_GRACE) */
  reconnecting = new Map<string, NodeJS.Timeout>();
  /** when the host paused the running game (null: running) */
  pausedAt: number | null = null;
  /** the countdown after a pause (GameInstance.resumeLead): the game stands still until then (0: no) */
  heldUntil = 0;
  holdTimer: NodeJS.Timeout | null = null;
  /** the stick each phone holds during that countdown: it counts from the first step on */
  heldPads = new Map<string, Extract<PlayerToServer, { t: 'game' }>>();
  /** the TV's music (volume, track) as it last reported it – for the VIP remotes */
  music: MusicState | null = null;
  /** … and the volume of its sound effects */
  sfx: VolumeState | null = null;
  /** what the phones with sound on play: the TV's track or the music it is going to play */
  musicPlay: string | null = null;
  /** … and where it is: phones that turn their sound on later join it there */
  musicAt: MusicSync | null = null;
  /** the TV's sound effects passed on to the phones (token bucket, see SFX_RATE) */
  sfxBucket = { tokens: SFX_BURST, at: 0 };
  /** when the running game started (older timestamps are not shifted on resume) */
  gameStartedAt = 0;
  clocks = new WeakMap<GameCtx, GameClock>();

  /**
   * @param deps shared services (store, games, i18n, …); `manager` is the RoomManager (null for demo rooms)
   * @param code the lobby code (also the URL: /<code>)
   */
  constructor(deps: Deps, code = genCode(), manager: RoomManager | null = null) {
    this.shared = deps;
    this.code = code;
    this.manager = manager;
    // the first game that can be played in the configured language
    this.selectedGame = (
      [...deps.games.values()].find((g) => !isUntranslated(g, deps.config)) ||
      [...deps.games.values()][0]
    )?.id;
    this.newProfiles = !!deps.config?.newProfiles;
    if (deps.config?.publicServer) this.ratingChosen = 'sfw';
    this.partySetup = {
      on: false,
      rounds: PARTY_ROUNDS.default,
      pool: new Set([...deps.games.values()].filter((g) => !g.beta).map((g) => g.id)),
      teams: 0,
    };
  }

  // ------------------------------------------------------------------ AI moderator

  /** lobby small talk (MODERATOR_LOBBY_SECONDS): the timer, since when nobody plays, remarks so far, who was there last time */
  lobbyTalkTimer: NodeJS.Timeout | null = null;
  lobbySince = Date.now();
  lobbyTalks = 0;
  lobbySeen = new Set<string>();

  /** The owner's API keys changed, or the lobby has another owner. */
  keysChanged() {
    this.startLobbyTalk();
    this.broadcastRoom();
    this.toHosts({ t: 'settingsChanged', gameId: this.selectedGame });
  }

  /** Starts the lobby small talk (once per room; it checks the phase itself). */
  startLobbyTalk() {
    const svc = this.d.moderator;
    const sec = svc?.cfg.lobbySeconds || 0;
    if (this.lobbyTalkTimer || !sec || !svc?.enabled || !this.manager) return;
    this.lobbyTalkTimer = setInterval(() => this.lobbyTalk(), sec * 1000);
    this.lobbyTalkTimer.unref?.();
  }

  /** In the lobby: a remark about the players there or how long everybody has been waiting. */
  lobbyTalk() {
    if (this.manager?.rooms.get(this.code) !== this) {
      clearInterval(this.lobbyTalkTimer!);
      this.lobbyTalkTimer = null;
      return;
    }
    // an abandoned lobby (TV left on overnight) must not use up the comment limit
    if (
      this.phase !== 'lobby' ||
      !this.tvCount() ||
      this.lobbyTalks >= LOBBY_TALK_MAX ||
      !this.mod?.active
    )
      return;
    const online = this.playerList().filter((p) => p.online);
    if (!online.length) return;
    const fresh = online.filter((p) => !this.lobbySeen.has(p.id)).map((p) => p.name);
    const first = this.lobbyTalks === 0;
    const minutes = Math.round((Date.now() - this.lobbySince) / 60_000);
    const said = this.mod.offer(
      {
        kind: 'lobby',
        what:
          first && this.result === null
            ? 'Die Party fängt gerade an, noch läuft kein Spiel. Sag kurz etwas über die Leute in der Lobby.'
            : `Noch läuft kein Spiel – ihr wartet seit ${minutes} Minute(n) in der Lobby. Mach einen kurzen Spruch: über einen der Spieler, über neue Gäste oder darüber, wie lange du schon auf den Start wartest. Nicht immer dasselbe Thema.`,
        facts: {
          spieler: online.map((p) => p.name),
          neuDazu: fresh.length && !first ? fresh : undefined,
          wartezeitMinuten: minutes,
          ausgewaehltesSpiel: this.d.i18n.t(`${this.selectedGame}.name`),
          letztesSpiel: this.result ? this.d.i18n.t(`${this.result.gameId}.name`) : undefined,
        },
        weight: 1,
        stale: () => this.phase !== 'lobby',
      },
      { force: true },
    );
    if (!said) return;
    this.lobbyTalks++;
    this.lobbySeen = new Set(online.map((p) => p.id));
  }

  /** The moderator of this lobby – null without API key or in demo rooms. */
  get mod(): RoomModerator | null {
    const svc = this.d.moderator;
    // another key (the VIP's own one changed, or another VIP took the lobby over)
    if (this.modInst && this.modInst.svc !== svc) {
      this.modInst.retired = true;
      this.modInst = null;
    }
    if (!svc?.enabled || !this.manager) return null;
    if (!this.modInst) {
      const room = this;
      this.modInst = new RoomModerator(svc, {
        prefs: () => room.modPrefs(),
        gameId: () => room.gameId,
        gameProfile: () => (room.gameId ? room.d.games.get(room.gameId)?.moderator : undefined),
        gameName: () =>
          room.gameId ? room.d.i18n.t(`${room.gameId}.name`) : room.d.i18n.t('moderator.lobby'),
        send: (msg) => room.toHosts({ t: 'mod', id: ++room.modSeq, ...msg }),
        sfw: () => room.sfw,
        kids: () => room.kids,
        alive: () => room.manager?.rooms.get(room.code) === room,
        lobby: () => room.code,
        vip: () => {
          const p = room.d.store.profile(room.owner);
          return p ? { id: p.id, name: p.name } : null;
        },
        players: () => room.modPlayers(),
      });
    }
    return this.modInst;
  }

  // ------------------------------------------------------------------ 18+ / SFW / kids

  /**
   * The loosest rating this lobby may have: the admin's limit for the VIP hosting it – a kid
   * (always a kids lobby), SFW only, or none (`adult`).
   */
  get ratingFloor(): Rating {
    const p = this.d.store.profile(this.owner);
    return p?.kid ? 'kids' : p?.sfwOnly ? 'sfw' : 'adult';
  }

  /** 18+, SFW or kids: what the host chose, but never looser than the admin's limit. */
  get rating(): Rating {
    return stricter(this.ratingChosen, this.ratingFloor);
  }

  /** The admin limited the VIP hosting this lobby to SFW (or kids): never 18+. */
  get sfwLocked(): boolean {
    return this.ratingFloor !== 'adult';
  }

  /**
   * SFW lobby (also kids lobbies): adult content sets and shop items are hidden (worn ones are
   * taken off), offensive words in player texts are masked and the AI moderator keeps it clean.
   */
  get sfw(): boolean {
    return this.rating !== 'adult';
  }

  /** Kids lobby: SFW, and the content sets start with only the kids content selected (ratedSchema). */
  get kids(): boolean {
    return this.rating === 'kids';
  }

  /**
   * The host picks 18+, SFW or kids (below the admin's limit: ignored). Adult items come off,
   * the TV and the remotes reload the settings: other content sets are selected now.
   */
  setRating(rating: Rating) {
    if (stricter(rating, this.ratingFloor) !== rating) return;
    const before = this.rating;
    this.ratingChosen = rating;
    this.ratingChanged(before);
  }

  /** After the rating changed (the host's switch or the admin's limit): everybody follows. */
  ratingChanged(before: Rating) {
    this.enforceSfw();
    this.broadcastRoom();
    // open settings screens reload (18+ sets come and go, kids sets are selected or not)
    if (this.rating !== before) this.toHosts({ t: 'settingsChanged', gameId: this.selectedGame });
  }

  /** SFW: takes the adult items off everybody here (stored – they put them on again themselves). */
  enforceSfw(): boolean {
    const shop = this.d.shop;
    if (!this.sfw || !shop) return false;
    let changed = false;
    for (const pid of new Set([...this.socks.keys(), ...this.participants])) {
      const p = this.d.store.profile(pid);
      if (p && shop.stripNsfw(p)) changed = true;
    }
    if (changed) this.d.store.save();
    return changed;
  }

  /**
   * The settings of a game as this lobby offers them. SFW and kids lobbies drop the 18+ options
   * (content sets). Kids content (`kids` options) is only selected in kids lobbies – there it is
   * the only content selected; the others stay available to tick. A field without any kids
   * content keeps its usual selection, so every game can still be played. Kids lobbies list the
   * kids content first.
   */
  ratedSchema(schema: SchemaField[]): SchemaField[] {
    const { sfw, kids } = this;
    return schema.map((f) => {
      if (f.type === 'multi') {
        let options = sfw ? f.options.filter((o) => !o.nsfw) : f.options;
        if (kids) options = [...options.filter((o) => o.kids), ...options.filter((o) => !o.kids)];
        const ok = new Set(options.map((o) => o.value));
        const forKids = options.filter((o) => o.kids).map((o) => o.value);
        const usual = f.default.filter((v) => ok.has(v));
        const grownUp = usual.filter((v) => !forKids.includes(v));
        const def = kids && forKids.length ? forKids : grownUp.length ? grownUp : usual;
        return { ...f, options, default: def };
      }
      if (f.type === 'select') {
        const options = sfw ? f.options.filter((o) => !o.nsfw) : f.options;
        const forKids = kids ? options.find((o) => o.kids) : undefined;
        return {
          ...f,
          options,
          default:
            forKids?.value ??
            (options.some((o) => o.value === f.default)
              ? f.default
              : (options[0]?.value ?? f.default)),
        };
      }
      return f;
    });
  }

  /**
   * The last settings of a game. Its content selections only count while the lobby has the
   * rating they were made under – after a switch the new rating's defaults apply (ratedSchema).
   */
  lastValues(gameId: string): Settings | null {
    // a Slop-Party: what was chosen in one – before that the usual settings, some of them shorter
    const own = this.partyMode ? this.partySettings[gameId] : undefined;
    if (this.partyMode && !own) {
      const preset = this.d.games.get(gameId)?.party;
      const usual = this.ratedValues(this.lastSettings[gameId], this.lastRated[gameId]);
      return preset ? { ...usual, ...preset } : usual;
    }
    return own
      ? this.ratedValues(own, this.partyRated[gameId])
      : this.ratedValues(this.lastSettings[gameId], this.lastRated[gameId]);
  }

  /** `last` without the content chosen under another rating. */
  ratedValues(
    last: Settings | undefined,
    rated: { rating: Rating; multi: string[] } | undefined,
  ): Settings | null {
    if (!last || !rated || rated.rating === this.rating) return last ?? null;
    const out = { ...last };
    for (const k of rated.multi) delete out[k];
    return out;
  }

  /** The moderator settings of the VIP hosting this lobby. */
  modPrefs() {
    return normalizePrefs(
      this.d.store.profile(this.owner)?.moderator,
      DEFAULT_PREFS,
      this.d.moderator?.speaker.voices().map((v) => v.id),
    );
  }

  /** The players of the lobby as the moderator sees them: name, worn items, title, profile picture. */
  modPlayers(): ModPlayer[] {
    const { store, shop, media } = this.d;
    const out: ModPlayer[] = [];
    for (const rp of this.playerList()) {
      const p = store.profile(rp.id);
      if (!p) continue;
      const gear: string[] = [];
      for (const [slot, id] of Object.entries(shop ? shop.equipOf(p, { sfw: this.sfw }) : {})) {
        const it = id && shop!.item(id);
        if (it) gear.push(`${SLOT_LABELS[slot as Slot] || slot}: ${it.name}`);
      }
      out.push({
        id: p.id,
        name: p.name,
        gear,
        title: shop?.titleOf(p, { sfw: this.sfw })?.text || null,
        picture: p.image ? { file: media.avatarPath(p.id), v: p.image } : null,
      });
    }
    return out;
  }

  /** Offers a moment to the moderator (if there is one). */
  moderate(ev: ModEvent, opts?: { force?: boolean }) {
    this.mod?.offer(ev, opts);
  }

  /** Players may pay the moderator to say something here, for this price. */
  sayInfo(): { price: number } | undefined {
    const price = this.d.moderator?.cfg.sayPrice ?? null;
    return price !== null && this.mod?.active ? { price } : undefined;
  }

  /** pids whose paid text is not said yet: one at a time each */
  saying = new Set<string>();

  /** A player pays the moderator to say something (refunded if it can't). */
  modSay(ws: PlayerSocket, msg: Extract<PlayerToServer, { t: 'modSay' }>) {
    const { store } = this.d;
    const pid = ws.pid;
    const p = store.profile(pid);
    if (!p) return;
    const answer = (error?: SayError) =>
      this.send(ws, { t: 'modSay', ...(error ? { error } : {}), gold: Math.max(0, p.gold || 0) });
    const mod = this.mod;
    const price = this.sayInfo()?.price;
    const mode = SAY_MODES.find((m) => m === msg.mode);
    if (!mode || typeof msg.text !== 'string') return answer('text');
    // without any screen of the lobby nobody would hear it
    if (!mod || price === undefined || !this.hosts.size) return answer('off');
    if (this.d.moderator!.limited) return answer('limited');
    const text = cleanComment(cleanText(msg.text, MAX_SAY));
    if (!/[\p{L}\p{N}]/u.test(text)) return answer('text');
    // masked words can't be spoken: the player may change the text
    if (this.sfw && isProfane(text)) return answer('profane');
    if (this.saying.has(pid)) return answer('pending');
    if (mod.paid.length >= MAX_PAID_SAYS) return answer('full');
    if ((p.gold || 0) < price) return answer('gold');
    p.gold = (p.gold || 0) - price;
    store.save();
    this.saying.add(pid);
    mod.say({
      mode,
      text,
      // only a clear no gives the name away
      by: msg.anonymous === false ? p.name : null,
      done: (said) => {
        this.saying.delete(pid);
        if (said) return;
        const now = store.profile(pid);
        if (!now) return;
        now.gold = (now.gold || 0) + price;
        store.save();
        this.toPlayer(pid, { t: 'modSay', error: 'failed', gold: Math.max(0, now.gold) });
      },
    });
    answer();
  }

  nameOf(pid: string): string {
    return this.d.store.profile(pid)?.name || '?';
  }

  // ------------------------------------------------------------------ teams

  gameDef(id: string = this.gameId || this.selectedGame): GameDef | null {
    return this.d.games.get(id) || null;
  }

  isTeamGame(id?: string): boolean {
    const def = this.gameDef(id);
    if (!def?.teams || this.isSolo(def)) return false;
    // a Slop-Party with teams decides itself (Party.draw)
    const drawn = this.party?.teams ? this.party.next : null;
    if (drawn?.gameId === def.id) return drawn.team;
    return !def.teams.optional || !!this.teamMode[def.id];
  }

  /** The game is played alone with the room's current settings (GameDef.solo). */
  isSolo(def: GameDef): boolean {
    return !!def.solo?.(this.lastValues(def.id) ?? {});
  }

  /** Who plays the game of those online: the first `maxPlayers`, or one person (GameDef.solo). */
  lineUp(def: GameDef, online: string[]): string[] {
    if (!this.isSolo(def)) return online.slice(0, def.maxPlayers);
    const people = online.filter((pid) => !this.bots.has(pid));
    const able = people.filter((pid) => this.hasPhone(pid));
    const list = able.length ? able : people;
    return list
      .filter((pid) => pid === this.owner)
      .concat(list)
      .slice(0, 1);
  }

  teamName(i: number): string {
    return this.d.i18n.t(`teams.names.${i}`);
  }

  /** A Slop-Party runs, or the lobby is set up for one. */
  get partyMode(): boolean {
    return !!this.party || (this.phase === 'lobby' && this.partySetup.on);
  }

  /** Teams for a whole Slop-Party (0: none, or no party): set up in the lobby, or running. */
  get partyTeams(): number {
    return this.party ? this.party.teams : this.partySetup.on ? this.partySetup.teams : 0;
  }

  teamsInfo(): TeamsInfo {
    const list = (n: number) =>
      TEAM_COLORS.slice(0, n).map((color, id) => ({ id, color, name: this.teamName(id) }));
    const party = this.partyTeams;
    if (party)
      return {
        enabled: this.phase === 'lobby' || this.phase === 'party' || this.teamsActive,
        optional: false,
        together: !!this.teamPlay,
        count: party,
        min: this.party ? party : 2,
        max: this.party ? party : MAX_TEAMS,
        list: list(party),
        of: Object.fromEntries(this.teamOf),
        // (they hold for every game: no need to wait for one's settings)
        picking: this.phase === 'lobby',
      };
    const def = this.gameDef(this.selectedGame);
    const online = [...this.socks.keys()].filter((pid) => !this.watchers.has(pid));
    const { min, max } = teamRange(def?.teams, def ? this.lineUp(def, online).length : 0);
    // the room keeps its team count between games; a game may allow fewer teams
    const count = Math.max(min, Math.min(max, this.teamCount));
    return {
      enabled: this.isTeamGame(this.selectedGame),
      optional: !!def?.teams?.optional,
      together: !!this.teamPlay,
      count,
      min,
      max,
      list: list(count),
      of: Object.fromEntries(this.teamOf),
      picking: this.lobbySetup,
    };
  }

  /** Teams of the running game: [{ id, name, color, members }] (only teams with members). */
  teamsList(): Team[] {
    const out: Team[] = [];
    for (let id = 0; id < this.teamCount; id++) {
      const members = [...this.participants].filter((pid) => this.teamOf.get(pid) === id);
      if (members.length)
        out.push({ id, name: this.teamName(id), color: TEAM_COLORS[id], members });
    }
    return out;
  }

  /** A phone's message to the running game (in team play it counts for the team). */
  gameMsg(pid: string, msg: any) {
    const id = this.teamPlay ? this.teamPlay.act(pid) : pid;
    if (id) this.game?.onPlayer?.(id, msg);
  }

  /** `pid` plays the running game (a participant that was not dropped). */
  plays(pid: string): boolean {
    return this.participants.has(pid) && !this.dropped.has(pid);
  }

  /** `pid` plays the running game and is connected – what the game counts as online. */
  playsOnline(pid: string): boolean {
    return this.plays(pid) && this.isOnline(pid);
  }

  isAudience(pid: string): boolean {
    return this.phase !== 'lobby' && !this.plays(pid) && this.isOnline(pid);
  }

  audienceMembers(): string[] {
    return [...this.socks.keys()].filter((pid) => this.isAudience(pid));
  }

  // ---------------------------------------------------------------- helpers

  send(ws: Socket, obj: HostOut | PlayerOut) {
    if (ws.readyState === 1) ws.send(frame(obj));
  }

  /**
   * One message to many sockets: serialized once (a tick to 16 phones is one JSON.stringify), and
   * encoded once – from the second socket on they share the bytes.
   */
  sendAll(sockets: Iterable<Socket>, obj: HostOut | PlayerOut) {
    let text: string | null = null;
    let bytes: Buffer | null = null;
    for (const ws of sockets) {
      if (ws.readyState !== 1) continue;
      if (text === null) ws.send((text = frame(obj)));
      // bots are no real sockets, they read the text
      else if ((ws as PlayerSocket).bot) ws.send(text);
      else ws.send((bytes ??= Buffer.from(text)), { binary: false });
    }
  }

  toHosts(obj: HostOut) {
    this.sendAll(this.hosts, obj);
  }

  toPlayer(pid: string, obj: PlayerOut) {
    this.sendAll(this.socks.get(pid) || [], obj);
  }

  /** The same to several phones (not to players who were dropped from the game). */
  toSome(pids: Iterable<string>, obj: PlayerOut) {
    const some = function* (room: Room) {
      for (const pid of pids) if (!room.dropped.has(pid)) yield* room.socks.get(pid) || [];
    };
    this.sendAll(some(this), obj);
  }

  /** To the phones that play sound themselves ({ t: 'sound', on: true }). */
  toSoundPhones(obj: PlayerOut) {
    const sound = function* (socks: Map<string, Set<PlayerSocket>>) {
      for (const set of socks.values()) for (const ws of set) if (ws.sound) yield ws;
    };
    this.sendAll(sound(this.socks), obj);
  }

  toPlayers(obj: PlayerOut) {
    const all = function* (socks: Map<string, Set<PlayerSocket>>) {
      for (const set of socks.values()) yield* set;
    };
    this.sendAll(all(this.socks), obj);
  }

  isOnline(pid: string): boolean {
    return this.socks.has(pid);
  }

  /** The round trip to a player (the best of their connections; a default until measured). */
  latency(pid: string): number {
    let best: number | undefined;
    for (const ws of this.socks.get(pid) || []) {
      const r = rttOf(ws.rtts || []);
      if (r !== undefined && (best === undefined || r < best)) best = r;
    }
    return best ?? DEFAULT_RTT;
  }

  /** `sfw`: without adult items, family-friendly title (default: this lobby). */
  publicProfile(p: Profile, sfw = this.sfw): PublicProfile {
    return {
      id: p.id,
      name: p.name,
      color: p.color,
      avatar: p.image ? `/media/avatars/${p.id}.png?v=${p.image}` : null,
      // selfies for emotions (optional, see FACE_EMOTIONS) – the avatar falls back to `avatar`
      faces: Object.fromEntries(
        Object.entries(p.faces || {})
          .filter(([, v]) => v)
          .map(([e, v]) => [e, `/media/avatars/${p.id}-${e}.png?v=${v}`]),
      ),
      // selfies from the side and from behind (optional, see SELFIE_VIEWS)
      ...(Object.values(p.views || {}).some(Boolean)
        ? {
            views: Object.fromEntries(
              Object.entries(p.views || {})
                .filter(([, v]) => v)
                .map(([e, v]) => [e, `/media/avatars/${p.id}-${e}.png?v=${v}`]),
            ),
          }
        : {}),
      // where the eyes and the mouth are on them (FaceFit)
      ...(Object.keys(p.fits || {}).length ? { fits: p.fits } : {}),
      equip: this.d.shop ? this.d.shop.equipOf(p, { sfw }) : {},
      title: this.d.shop ? this.d.shop.titleOf(p, { sfw }) : null,
      ...(p.skin ? { skin: p.skin } : {}),
      ...(p.gender ? { gender: p.gender } : {}),
      ...(p.glassesY ? { glassesY: p.glassesY } : {}),
      vip: !!p.vip,
      ...(p.pin && !p.vip ? { pin: true } : {}),
      ...(p.guest ? { guest: true } : {}),
    };
  }

  playerList(): RoomPlayer[] {
    const ids = new Set([
      ...this.socks.keys(),
      ...this.reconnecting.keys(),
      ...this.participants,
      // everybody in the party's table, also who left
      ...(this.party?.accounts.keys() ?? []),
    ]);
    const out: RoomPlayer[] = [];
    for (const id of ids) {
      const p = this.d.store.profile(id);
      if (!p) continue;
      out.push({
        ...this.publicProfile(p),
        online: this.isOnline(id),
        reconnecting: this.reconnecting.has(id),
        playing: this.plays(id),
        watching: this.watchers.has(id),
        team: this.teamOf.get(id) ?? null,
        bot: this.bots.has(id),
        motion: this.bots.has(id) ? 'ok' : this.motion.get(id) || 'unknown',
      });
    }
    return out;
  }

  /**
   * The game selection as `pid` (a VIP) sees it: their favorites first, sorted by name, then the
   * other games in their usual order. Without `pid` (or favorites) the usual order.
   */
  gamesList(pid: string | null = null): GameInfo[] {
    const t = this.d.i18n.t;
    const favs = new Set(this.d.store.profile(pid)?.favorites);
    const list = [...this.d.games.values()].map((g) => ({
      id: g.id,
      icon: g.icon,
      name: t(`${g.id}.name`),
      tagline: t(`${g.id}.tagline`),
      minPlayers: g.minPlayers,
      maxPlayers: this.isSolo(g) ? 1 : g.maxPlayers,
      minutes: g.minutes,
      difficulty: g.difficulty,
      teams: g.teams || null,
      audience: !!g.audience,
      needs: g.needs || [],
      screen: g.screen,
      beta: !!g.beta,
      untranslated: this.untranslated(g),
      favorite: favs.has(g.id),
    }));
    const byName = new Intl.Collator(this.d.config?.lang || undefined).compare;
    return [
      ...list.filter((g) => g.favorite).sort((a, b) => byName(a.name, b.name)),
      ...list.filter((g) => !g.favorite),
    ];
  }

  /** ♥ on a game card: marks the game as one of the VIP's favorites (stored on the profile) or unmarks it. */
  setFavorite(pid: string | null, gameId: unknown, on: unknown) {
    const p = this.d.store.profile(pid);
    if (!p?.vip || p.guest || typeof gameId !== 'string' || !this.d.games.has(gameId)) return;
    const favs = new Set(p.favorites);
    if (on) favs.add(gameId);
    else favs.delete(gameId);
    if (favs.size) p.favorites = [...favs];
    else delete p.favorites;
    this.d.store.save();
    this.broadcastRoom();
  }

  /** A content game without any content in the configured language (and no custom content). */
  untranslated(g: GameDef): boolean {
    return isUntranslated(g, this.d.config);
  }

  joinUrl(ws?: Socket): string {
    const { config } = this.d;
    if (config.publicUrl) return config.publicUrl;
    let hostname = String(ws?.hostHeader || 'localhost').replace(/:\d+$/, '');
    // outside of docker we can guess the LAN address; inside a container we would only see the container IP
    if (/^(localhost|127\.|\[::1\])/.test(hostname) && !IN_DOCKER)
      hostname = lanAddress() || hostname;
    // built-in HTTPS: phones only allow the microphone (Karaoke) on secure pages
    if (config.httpsPort) {
      const sp = config.publicHttpsPort || config.httpsPort;
      return `https://${hostname}${sp === 443 ? '' : `:${sp}`}`;
    }
    const port = config.publicPlayerPort || config.playerPort;
    return `http://${hostname}${port === 80 ? '' : `:${port}`}`;
  }

  /** The address for links outside of the TV (Discord): PUBLIC_URL or what the TV was opened with; null without TV. */
  externalJoinBase(): string | null {
    if (this.d.config.publicUrl) return this.d.config.publicUrl;
    const tv = [...this.hosts].find((ws) => !ws.viewer);
    return tv ? this.joinUrl(tv) : null;
  }

  /** What the Discord bot shows of this lobby. */
  discordSnapshot(): LobbySnapshot {
    const { store, i18n, media } = this.d;
    const id = this.gameId || this.selectedGame;
    const def = this.gameDef(id);
    const players = this.playerList().map((p) => {
      const prof = store.profile(p.id);
      const image = prof?.image || 0;
      return {
        id: p.id,
        name: p.name,
        color: p.color,
        avatar: image ? media.avatarPath(p.id) : null,
        avatarV: image,
        online: p.online,
        playing: p.playing,
        watching: p.watching,
        bot: p.bot,
      };
    });
    return {
      code: this.code,
      hidden: this.discordHidden,
      locked: this.locked,
      joinBase: this.externalJoinBase(),
      phase: this.phase,
      host: (this.owner && store.profile(this.owner)?.name) || null,
      createdAt: this.createdAt,
      game: {
        id,
        icon: def?.icon || '🎮',
        name: i18n.t(`${id}.name`),
        tagline: i18n.t(`${id}.tagline`),
        minPlayers: def?.minPlayers ?? 1,
        maxPlayers: def?.maxPlayers ?? 1,
      },
      players,
    };
  }

  /** Tells the Discord bot (via the RoomManager) that something about this lobby changed. */
  notifyLobby() {
    if (this.manager?.rooms.get(this.code) === this)
      this.manager.events.emit('lobby', { type: 'change', code: this.code });
  }

  /** The "Auf Discord" switch: only while the bot is online. */
  discordInfo(): { hidden: boolean } | undefined {
    return this.d.discord?.online && this.manager ? { hidden: this.discordHidden } : undefined;
  }

  roomMsgForHost(ws: Socket): HostRoomMsg {
    return {
      t: 'room',
      code: this.code,
      ...(ws.viewer && ws.sessionPid && ws.sessionPid === this.owner ? { hostable: true } : {}),
      joinUrl: this.joinUrl(ws),
      owner: this.owner,
      repoUrl: this.d.config?.reportUrl || '',
      ...(this.d.config?.showVersion ? { version: this.d.config.version } : {}),
      phase: this.phase,
      gameId: this.gameId,
      selectedGame: this.selectedGame,
      setup: this.lobbySetup,
      players: this.playerList(),
      games: this.gamesList(this.owner),
      teams: this.teamsInfo(),
      emotes: this.emotes(),
      discord: this.discordInfo(),
      newProfiles: this.newProfiles,
      locked: this.locked,
      partySetup: this.partySetupInfo(),
      party: this.partyState(),
      sfw: this.sfw,
      sfwLocked: this.sfwLocked,
      rating: this.rating,
      ratingFloor: this.ratingFloor,
      moderator: this.moderatorInfo(),
      paused: this.pausedAt !== null,
      ...(this.heldUntil > Date.now() ? { resumeAt: this.heldUntil } : {}),
      pausable: this.canPause(),
    };
  }

  /** What the phones need for the selected game, or for the games a Slop-Party may draw. */
  selectedNeeds(): GameNeed[] {
    const ids =
      this.phase === 'lobby' && this.partySetup.on ? this.partySetup.pool : [this.selectedGame];
    return [...new Set([...ids].flatMap((id) => this.d.games.get(id)?.needs ?? []))];
  }

  roomMsgForPlayer(
    pid: string,
    players = this.playerList(),
    teams = this.teamsInfo(),
    party = this.partyState(),
  ): PlayerRoomMsg {
    const msg: PlayerRoomMsg = {
      t: 'room',
      phase: this.phase,
      gameId: this.gameId,
      selectedGame: this.selectedGame,
      selectedName: this.d.i18n.t(`${this.selectedGame}.name`),
      selectedNeeds: this.selectedNeeds(),
      selectedScreen: this.gameDef(this.selectedGame)?.screen || 'own',
      players,
      teams,
      party,
      paused: this.pausedAt !== null,
      ...(this.heldUntil > Date.now() ? { resumeAt: this.heldUntil } : {}),
    };
    if (this.phase === 'lobby' && this.partySetup.on) msg.partyRounds = this.partySetup.rounds;
    const say = this.sayInfo();
    if (say) msg.say = say;
    // a TV plays the game's sound: the PCs are quiet by default
    if (this.tvCount()) msg.tv = true;
    // this profile has a phone connected (a PC next to it is the view of motion games)
    if (this.hasPhone(pid)) msg.phone = true;
    // the VIP remote control needs what the TV lobby shows – only the lobby's own VIP has one
    if (pid === this.owner && this.d.store.profile(pid)?.vip) {
      msg.vip = {
        code: this.code,
        joinUrl: this.joinUrl([...(this.socks.get(pid) || [])][0]),
        games: this.gamesList(pid),
        setup: this.lobbySetup,
        canAgain: !!this.result,
        canReport: !!this.d.config.reportUrl,
        discord: this.discordInfo(),
        newProfiles: this.newProfiles,
        locked: this.locked,
        partySetup: this.partySetupInfo(),
        pausable: this.canPause(),
        sfw: this.sfw,
        sfwLocked: this.sfwLocked,
        rating: this.rating,
        ratingFloor: this.ratingFloor,
      };
      // the AI moderator settings are stored on the owner's profile
      msg.vip.moderator = this.moderatorInfo();
      if (this.music) msg.vip.music = this.music;
      if (this.sfx) msg.vip.sfx = this.sfx;
      // no TV: this phone is the speaker (it runs the TV view for the sound, see isSpeaker)
      if (!this.tvCount()) msg.vip.speaker = true;
    }
    return msg;
  }

  /** The AI moderator for the settings (TV modal, owner's remote) – only when the server has one. */
  moderatorInfo(): ModeratorInfo | undefined {
    return this.mod
      ? this.d.moderator!.info(this.modPrefs(), (id) => this.d.i18n.t(`moderator.moods.${id}`))
      : undefined;
  }

  broadcastRoom() {
    for (const ws of this.hosts) this.send(ws, this.roomMsgForHost(ws));
    const players = this.playerList();
    const teams = this.teamsInfo();
    const party = this.partyState();
    for (const pid of this.socks.keys())
      this.toPlayer(pid, this.roomMsgForPlayer(pid, players, teams, party));
    this.syncEmotes();
    this.notifyLobby();
  }

  /** The emote bar of this lobby: no 18+ emotes in SFW lobbies. */
  emotes(): Emote[] {
    const all = this.d.media.emotes;
    return this.sfw ? all.filter((e) => !e.nsfw) : all;
  }

  /** Phones get the emote bar again when the admin changed it or the lobby switched SFW. */
  syncEmotes() {
    const now = { list: this.d.media.emotes, sfw: this.sfw };
    const prev = this.emoteState;
    this.emoteState = now;
    if (prev && (prev.list !== now.list || prev.sfw !== now.sfw))
      this.toPlayers({ t: 'emotes', emotes: this.emotes() });
  }

  playerView(pid: string): PlayerView {
    if (this.phase === 'lobby') return { screen: 'lobby' };
    if (this.phase === 'party') return { screen: 'party' };
    const v = this.playerViews.get(pid);
    if (v) return v;
    if (this.phase === 'game' && !this.plays(pid)) {
      return this.audienceView
        ? ({ ...this.audienceView, audience: true } as PlayerView)
        : { screen: 'spectate', audience: true };
    }
    // podium & co.: watchers stay the audience (the others are in the next game)
    return this.watchers.has(pid) ? { screen: 'spectate', audience: true } : { screen: 'spectate' };
  }

  sendPlayerView(pid: string) {
    this.toPlayer(pid, { t: 'view', view: this.playerView(pid) });
  }

  sendHostView() {
    this.toHosts({ t: 'view', view: this.phase === 'lobby' ? null : this.hostView });
    this.trackIntro();
  }

  // ------------------------------------------------------------ "Bereit" on intros

  /** A new intro on the TV starts with nobody ready; any other screen ends it. */
  trackIntro() {
    const v = this.phase === 'game' && this.hostView?.screen === 'game' ? this.hostView : null;
    const data = v?.data as { screen?: unknown; key?: unknown } | null | undefined;
    const key = data?.screen === 'intro' ? `${v!.game}/${String(data.key ?? '')}` : null;
    if (key === (this.intro?.key ?? null)) return;
    this.intro = key === null ? null : { key, ready: new Set() };
    this.sendIntroReady();
  }

  /** The players an intro waits for: online, playing, no bots. */
  introNeed(): string[] {
    return [...this.participants].filter((pid) => this.playsOnline(pid) && !this.bots.has(pid));
  }

  introReadyMsg(): IntroReadyMsg {
    const r = this.intro;
    return {
      t: 'introReady',
      state: r ? { ready: [...r.ready], need: this.introNeed() } : null,
    };
  }

  sendIntroReady() {
    const msg = this.introReadyMsg();
    this.toHosts(msg);
    this.toPlayers(msg);
  }

  /** A player pressed "Bereit": everybody ready (and not paused) – on as with "Weiter". */
  onReady(pid: string) {
    const r = this.intro;
    if (!r || r.ready.has(pid) || !this.plays(pid) || this.bots.has(pid)) return;
    r.ready.add(pid);
    this.sendIntroReady();
    this.checkIntroReady();
  }

  /** Checked after "Bereit", when somebody leaves and when the game goes on after a pause. */
  checkIntroReady() {
    const r = this.intro;
    if (!r || this.pausedAt !== null) return;
    const need = this.introNeed();
    if (!need.length || !need.every((pid) => r.ready.has(pid))) return;
    this.intro = null;
    this.sendIntroReady();
    this.game?.onHost?.({ a: 'next' });
  }

  // ------------------------------------------------------------ connections

  /** The VIP's TV screens (host sockets without the read-only TV views of players, see Socket.viewer). */
  tvCount(): number {
    let n = 0;
    for (const ws of this.hosts) if (!ws.viewer) n++;
    return n;
  }

  /** A host screen – or a read-only TV view (`ws.viewer`, /tv/<CODE>): it gets the same messages. */
  addHost(ws: Socket) {
    this.hosts.add(ws);
    if (!ws.viewer) {
      this.hostAlive(ws);
      this.startLobbyTalk();
      // the first TV gives the lobby its address (without PUBLIC_URL) and takes over the sound
      if (this.tvCount() === 1) {
        this.notifyLobby();
        this.speakerChanged();
      }
    }
    this.send(ws, this.roomMsgForHost(ws));
    this.send(ws, { t: 'view', view: this.phase === 'lobby' ? null : this.hostView });
    if (this.intro) this.send(ws, this.introReadyMsg());
  }

  removeHost(ws: Socket) {
    if (!this.hosts.delete(ws) || ws.viewer || this.tvCount()) return;
    // the last TV is gone: its sound state with it, the owner's phone becomes the speaker
    this.music = this.sfx = null;
    this.speakerChanged();
  }

  /**
   * The lobby's speaker: without a TV, nobody plays the game's sound – the owner's phone runs the
   * TV view in the background (/tv/<CODE>?embed) and it passes the sound effects and the
   * music on to the phones with sound on, like a TV. Only its first TV view, only without a TV.
   */
  isSpeaker(ws: Socket): boolean {
    if (!ws.viewer || !this.owner || ws.devicePid !== this.owner || this.tvCount()) return false;
    for (const h of this.hosts) if (h.viewer && h.devicePid === this.owner) return h === ws;
    return false;
  }

  /**
   * The owner's lobby control on a big screen (the TV lobby in the player page: a TV view with their host login):
   * the lobby commands of a TV, as long as its host login is the lobby's owner. It is no TV: it
   * doesn't keep the lobby open and plays no sound.
   */
  async onPanelMessage(ws: Socket, msg: HostToServer) {
    if (!ws.viewer || !this.owner || ws.sessionPid !== this.owner) return;
    if (!VIP_COMMANDS.has(msg.t) && !PANEL_COMMANDS.has(msg.t)) return;
    // the owner plays on this device: no signing out itself
    if (msg.t === 'kick' && msg.id === this.owner) return;
    await this.onHostMessage(ws, msg);
  }

  /**
   * A TV came or the last one went: the owner's phone learns whether it is the speaker, the PCs
   * whether their sound is on by default (`tv`).
   */
  speakerChanged() {
    const players = this.playerList();
    const teams = this.teamsInfo();
    for (const pid of this.socks.keys())
      this.toPlayer(pid, this.roomMsgForPlayer(pid, players, teams));
  }

  /**
   * A host screen sent something (heartbeat or command): it is still there. Only the host screens of
   * the lobby's VIP keep the lobby open; read-only TV views don't count.
   */
  hostAlive(ws: Socket) {
    if (ws.viewer) return;
    ws.lastHb = Date.now();
    const waits = ws.lastHb - this.ownerSeen < this.d.config.pairedTimeout * 1000;
    if (ws.paired ? waits : ws.hostPid === this.owner) this.hostSeen = ws.lastHb;
  }

  /** The VIP is here, or their game goes on without them: a paired TV may keep the lobby open. */
  checkOwner(now: number) {
    const playing = this.phase === 'game' && this.socks.size > this.bots.size;
    if (playing || this.ownerPhone() || this.ownerTv()) this.ownerSeen = now;
  }

  /**
   * A paired TV sends what a TV without buttons has to say: its heartbeat and clock, its sound, the
   * question for a game's settings, Kritzeln's canvas re-sync, that Song Quiz' clip is on and that
   * Kartenraten's Street View has no picture.
   */
  async onPairedMessage(ws: Socket, msg: HostToServer) {
    const a = msg.t === 'game' ? (msg as { a?: unknown }).a : null;
    if (!PAIRED_MESSAGES.has(msg.t) && a !== 'sync' && a !== 'playing' && a !== 'nostreet') return;
    await this.onHostMessage(ws, msg);
  }

  /** The lobby's VIP has a host screen open (not a read-only TV view). */
  ownerTv(): boolean {
    if (!this.owner) return false;
    for (const ws of this.hosts) if (!ws.viewer && ws.hostPid === this.owner) return true;
    return false;
  }

  /** The lobby's VIP is here with a phone (an open connection). */
  ownerPhone(): boolean {
    return !!this.owner && !!this.socks.get(this.owner)?.size;
  }

  /**
   * The lobby's VIP is gone (no host screen, no phone for HOST_TIMEOUT): a random VIP among the
   * players still connected takes the lobby over – the remote, the host screen (/tv/<CODE> with
   * their login) and the per-VIP settings (rating limit, AI moderator, favorites) follow. Host
   * screens of the old VIP are closed. False: no VIP left, the lobby closes.
   */
  handOver(): boolean {
    const { store } = this.d;
    const vips = [...this.socks]
      .filter(([pid, set]) => {
        const p = store.profile(pid);
        return pid !== this.owner && !!p?.vip && !p.guest && [...set].some((ws) => !ws.bot);
      })
      .map(([pid]) => pid);
    if (!vips.length) return false;
    const before = this.rating;
    const old = this.owner;
    this.owner = vips[Math.floor(Math.random() * vips.length)];
    this.hostSeen = this.ownerSeen = Date.now();
    for (const ws of [...this.hosts])
      if (!ws.viewer && !ws.paired && ws.hostPid !== this.owner) ws.close(4403, 'not_owner');
    const name = (pid: string | null) => (pid && store.profile(pid)?.name) || '?';
    console.log(
      `[partyslop] Lobby ${this.code}: ${name(old)} ist weg, ${name(this.owner)} übernimmt`,
    );
    // everybody gets the new room (the new VIP's phone its remote), the TVs a changed rating
    this.ratingChanged(before);
    // … and the lobby works with the new VIP's own API keys, not with those of the one who left
    this.keysChanged();
    this.notifyLobby();
    return true;
  }

  /** Whether a player has a phone connected (bots always do: they need no sensors). */
  hasPhone(pid: string): boolean {
    return [...(this.socks.get(pid) || [])].some((ws) => ws.phone || ws.bot);
  }

  /** Whether this profile may join: in a locked lobby only who was here before, and its VIP. */
  mayJoin(pid: string | null | undefined): boolean {
    return !this.locked || (!!pid && (pid === this.owner || this.members.has(pid)));
  }

  addPlayer(socket: Socket, pid: string): PlayerSocket {
    this.members.add(pid);
    const ws: PlayerSocket = Object.assign(socket, { pid });
    // idle detection (see RoomManager.sweep): phones send heartbeats with their visibility
    ws.lastHb = Date.now();
    ws.hiddenSince = null;
    this.lastActive = Date.now();
    let set = this.socks.get(pid);
    const fresh = !set;
    // back within the grace period: no "joined" fanfare on the TV
    const back = this.endGrace(pid);
    if (!set) this.socks.set(pid, (set = new Set()));
    set.add(ws);
    if (this.game && this.phase === 'game' && fresh && !back) {
      // came into a running game – or back after the grace period: no jumping in, they watch until
      // the lobby
      if (this.participants.has(pid)) {
        this.dropped.add(pid);
        this.playerViews.delete(pid);
      }
      this.watchers.add(pid);
    } else if (this.game && fresh && this.plays(pid)) {
      // back within the grace period: plays on
      const id = this.teamPlay ? this.teamPlay.key(pid) : pid;
      if (id) this.game.onReconnect?.(id);
    }
    if (fresh && !back) this.toHosts({ t: 'joined', pid });
    if (fresh) {
      this.grantRetroactive(pid);
      // SFW lobby: adult items come off when you join
      const p = this.d.store.profile(pid);
      if (this.sfw && p && this.d.shop?.stripNsfw(p)) this.d.store.save();
    }
    this.checkDraw();
    this.broadcastRoom();
    this.send(ws, { t: 'view', view: this.playerView(pid) });
    // the intro waits for one more (or for this one again)
    if (this.intro) this.sendIntroReady();
    return ws;
  }

  removePlayer(ws: PlayerSocket) {
    const set = this.socks.get(ws.pid);
    if (!set) return;
    set.delete(ws);
    // the phone next to a PC left: motion games can't be started for them now
    if (ws.phone && set.size) this.broadcastRoom();
    if (set.size === 0) {
      this.socks.delete(ws.pid);
      // lost connection (network, browser in the background …): the player keeps their place for a
      // while. A running game goes on without them (onLeave) – they are back in it when they reconnect.
      if (!ws.final && !ws.bot) this.startGrace(ws.pid);
      // (a team goes on without a member, as long as somebody of it is there)
      const left = this.teamPlay ? this.teamPlay.left(ws.pid) : ws.pid;
      if (left) this.game?.onLeave?.(left);
      this.game?.settle?.();
      this.checkDraw();
      this.broadcastRoom();
      // the intro no longer waits for them
      if (this.intro) {
        this.sendIntroReady();
        this.checkIntroReady();
      }
    }
  }

  /**
   * Close all sockets of a profile on purpose (code 4001 = choose profile again, 4002 =
   * re-authenticate, 4004 = lobby closed): no grace period, the player leaves the lobby list.
   */
  disconnectProfile(pid: string, code: number, reason: string) {
    if (this.endGrace(pid)) this.broadcastRoom();
    for (const ws of [...(this.socks.get(pid) || [])]) {
      ws.final = true;
      ws.close(code, reason);
    }
  }

  // ------------------------------------------------------- reconnect grace

  startGrace(pid: string) {
    const sec = this.d.config.reconnectGrace;
    if (!sec || !this.d.store.profile(pid)) return;
    this.endGrace(pid);
    const timer = setTimeout(() => {
      this.reconnecting.delete(pid);
      this.broadcastRoom();
    }, sec * 1000);
    timer.unref?.();
    this.reconnecting.set(pid, timer);
  }

  /** Ends the grace period of a player (back or gone for good); true if there was one. */
  endGrace(pid: string): boolean {
    const timer = this.reconnecting.get(pid);
    if (!timer) return false;
    clearTimeout(timer);
    this.reconnecting.delete(pid);
    return true;
  }

  dropReconnecting() {
    for (const timer of this.reconnecting.values()) clearTimeout(timer);
    this.reconnecting.clear();
  }

  // ----------------------------------------------------------------- pause

  /** A game is running that the host may pause (real-time games opt out with `pausable: false`). */
  canPause(): boolean {
    return (
      this.phase === 'game' && !!this.game && this.gameDef(this.gameId || '')?.pausable !== false
    );
  }

  /** The game stands still: paused, or in the countdown after a pause. */
  get halted(): boolean {
    return this.pausedAt !== null || Date.now() < this.heldUntil;
  }

  /** The host pauses the game: its timers stand still and phones can't play until it goes on. */
  pauseGame() {
    if (this.pausedAt !== null || !this.canPause() || !this.ctx) return;
    // (paused again during the countdown: the game has not moved on yet)
    this.pausedAt = Math.max(Date.now(), this.heldUntil);
    this.endHold();
    this.clocks.get(this.ctx)?.pause(this.pausedAt);
    this.broadcastRoom();
  }

  /** No countdown (any more). */
  endHold() {
    if (this.holdTimer) clearTimeout(this.holdTimer);
    this.holdTimer = null;
    this.heldUntil = 0;
    this.heldPads.clear();
  }

  /**
   * The game goes on: deadlines and start times move by the paused time, the timers run on with
   * what was left, and every screen gets its view again (TV and phones redraw their countdowns).
   * A real-time game counts down first (`resumeLead`): the screens already show it, standing still.
   */
  resumeGame() {
    if (this.pausedAt === null) return;
    const at = this.pausedAt;
    const lead = this.game?.resumeLead?.() ?? 0;
    const from = Date.now() + lead;
    this.pausedAt = null;
    if (lead > 0) {
      this.heldUntil = from;
      this.holdTimer = setTimeout(() => {
        const pads = [...this.heldPads];
        this.endHold();
        for (const [pid, msg] of pads) if (this.plays(pid)) this.gameMsg(pid, msg);
      }, lead);
    }
    if (this.ctx) {
      this.shiftDeadlines(from - at, at);
      this.game?.onResume?.();
      this.clocks.get(this.ctx)?.resume();
    }
    // views first, then the room message: the screens redraw with the moved deadlines
    this.sendHostView();
    for (const pid of this.socks.keys()) this.sendPlayerView(pid);
    this.broadcastRoom();
    this.checkIntroReady();
  }

  /**
   * Games keep their deadlines as absolute timestamps (endsAt, statusUntil, offlineSince …) in
   * their state and in the views they sent. After a pause all of them move by the paused time. A
   * timestamp is known by its value: no other number of a game lies between its start and tomorrow.
   */
  shiftDeadlines(delta: number, pausedAt: number) {
    const lo = this.gameStartedAt;
    const hi = pausedAt + MAX_DEADLINE_MS;
    const seen = new Set<object>();
    const isTime = (v: unknown): v is number => typeof v === 'number' && v >= lo && v <= hi;
    // `own`: inside a simulation the game named (`timed`), its class instances are state, too
    const walk = (o: unknown, depth: number, own = false) => {
      if (!o || typeof o !== 'object' || depth > 10 || seen.has(o) || ArrayBuffer.isView(o)) return;
      seen.add(o);
      if (o instanceof Map) {
        for (const [k, v] of o) {
          if (isTime(v)) o.set(k, v + delta);
          else walk(v, depth + 1, own);
        }
        return;
      }
      if (o instanceof Set) {
        for (const v of o) walk(v, depth + 1, own);
        return;
      }
      // only game state: plain objects and the game itself – never other class instances like
      // content trackers or services (they may reach the store with its persistent timestamps)
      const proto = Object.getPrototypeOf(o);
      const plain = Array.isArray(o) || proto === Object.prototype || proto === null;
      if (o !== this.game && !own && !plain) return;
      const rec = o as Record<string, unknown>;
      for (const k of Object.keys(rec)) {
        if (k === 'ctx') continue;
        const v = rec[k];
        if (isTime(v)) rec[k] = v + delta;
        else walk(v, depth + 1, own);
      }
    };
    for (const sim of this.game?.timed?.() ?? []) walk(sim, 0, true);
    walk(this.game, 0);
    walk(this.hostView, 0);
    walk(this.audienceView, 0);
    for (const v of this.playerViews.values()) walk(v, 0);
  }

  profileChanged() {
    this.broadcastRoom();
  }

  // ----------------------------------------------------------------- guests

  /** A guest of this lobby with that name (case-insensitive). */
  guestByName(name: string): Profile | null {
    const n = name.toLocaleLowerCase('de');
    for (const id of this.guests) {
      const p = this.d.store.profile(id);
      if (p?.name.toLocaleLowerCase('de') === n) return p;
    }
    return null;
  }

  /** Creates a guest profile that only exists for this lobby (never saved). Null: too many guests. */
  addGuest(name: string, color: string, gender?: Gender): Profile | null {
    if (this.guests.size >= MAX_GUESTS) return null;
    const id = `guest-${randomId(8)}`;
    const p: Profile = {
      id,
      name,
      color,
      ...(gender ? { gender } : {}),
      image: 0,
      guest: true,
      createdAt: Date.now(),
      stats: { gamesPlayed: 0, gamesWon: 0, games: {} },
      achievements: {},
    };
    this.d.store.transient.set(id, p);
    this.guests.add(id);
    return p;
  }

  /** The lobby closes: its guest profiles (and their pictures) are gone. */
  dropGuests() {
    const { store, media } = this.d;
    for (const id of this.guests) {
      const p = store.profile(id);
      if (p?.image || Object.keys(p?.faces || {}).length || Object.keys(p?.views || {}).length) {
        try {
          media.removeAvatar(p!, null, { all: true });
        } catch (e) {
          console.error(e);
        }
      }
      store.dropTransient(id);
    }
    this.guests.clear();
  }

  // --------------------------------------------------------------- messages

  async onHostMessage(ws: Socket, msg: HostToServer) {
    const { store, games, auth } = this.d;
    switch (msg.t) {
      // heartbeat: counted in ws.ts (Room.hostAlive) – VIP phones can't send it (not in VIP_COMMANDS)
      case 'hb':
        break;
      // clock sync of the TV (client/js/common/clock.ts)
      case 'time':
        if (Number.isFinite(msg.c)) this.send(ws, { t: 'time', c: msg.c });
        break;
      // the TV's sound changed: the VIP remote shows the volumes (VIP phones can't send it)
      case 'audio': {
        const m = msg.music;
        const vol = Number(m?.vol);
        if (!Number.isFinite(vol)) return;
        const track = typeof m.track === 'string' ? m.track.slice(0, 40) : null;
        const play = typeof m.play === 'string' ? m.play.slice(0, 40) : track;
        // the phones with sound on play what the TV plays
        const sync = musicSync(m.sync);
        if (play !== this.musicPlay || JSON.stringify(sync) !== JSON.stringify(this.musicAt)) {
          // the track ended by itself: the phones play theirs to its end (Chip.followMusic)
          const ended = m.ended === true && play !== this.musicPlay;
          this.musicPlay = play;
          this.musicAt = sync;
          this.toSoundPhones({ t: 'music', track: play, ended, ...(sync ? { sync } : {}) });
        }
        // the speaker's sound (owner's phone, muted) is no TV sound to control from the remote
        if (ws.viewer) return;
        const music: MusicState = {
          vol: clampVol(vol),
          muted: !!m.muted,
          track,
          ...(Array.isArray(m.genres) ? { genres: knownGenres(m.genres) } : {}),
        };
        const sfxVol = Number(msg.sfx?.vol);
        const sfx = Number.isFinite(sfxVol)
          ? { vol: clampVol(sfxVol), muted: !!msg.sfx?.muted }
          : this.sfx;
        if (JSON.stringify([music, sfx]) === JSON.stringify([this.music, this.sfx])) return;
        this.music = music;
        this.sfx = sfx;
        const players = this.playerList();
        const teams = this.teamsInfo();
        if (this.owner && this.socks.has(this.owner))
          this.toPlayer(this.owner, this.roomMsgForPlayer(this.owner, players, teams));
        break;
      }
      // a sound effect the TV played: for the phones with sound on (VIP phones can't send it)
      case 'sfx': {
        const name = RELAYED_SOUNDS.find((n) => n === msg.name);
        if (!name) return;
        const args = (Array.isArray(msg.args) ? msg.args : [])
          .slice(0, 2)
          .map((x) => Number(x))
          .map((x) => (Number.isFinite(x) ? Math.max(-1e9, Math.min(1e9, x)) : 0));
        const now = Date.now();
        const b = this.sfxBucket;
        b.tokens = Math.min(SFX_BURST, b.tokens + ((now - b.at) / 1000) * SFX_RATE);
        b.at = now;
        if (b.tokens < 1) return;
        b.tokens -= 1;
        this.toSoundPhones({ t: 'sfx', name, args });
        break;
      }
      case 'settings': {
        const g = games.get(msg.gameId);
        if (!g) return;
        const schema = this.ratedSchema(await g.settingsSchema(this.d));
        const last = this.lastValues(g.id);
        this.send(ws, {
          t: 'settings',
          gameId: g.id,
          schema,
          values: last ? this.normalizeSettings(schema, last) : null,
        });
        break;
      }
      // one state of the settings: changed on the TV, the owner's phone shows it (and back), and
      // whoever starts the game starts it with them
      case 'setValues': {
        const g = games.get(msg.gameId);
        if (!g || !msg.values || typeof msg.values !== 'object') return;
        // (a Slop-Party switched on while the schema loads: they were not meant for it)
        const party = this.partyMode;
        const schema = this.ratedSchema(await g.settingsSchema(this.d));
        const wasSolo = this.isSolo(g);
        const values = this.keepSettings(g.id, schema, msg.values, party);
        // the lobby shows or hides the teams
        if (this.isSolo(g) !== wasSolo) this.broadcastRoom();
        const out = { t: 'settings' as const, gameId: g.id, schema, values };
        const others = [...this.hosts, ...((this.owner && this.socks.get(this.owner)) || [])];
        this.sendAll(
          others.filter((s) => s !== ws),
          out,
        );
        break;
      }
      case 'select':
        // (in a Slop-Party the draw selects)
        if (games.has(msg.gameId) && !this.party) {
          this.selectedGame = msg.gameId;
          this.broadcastRoom();
        }
        break;
      case 'start':
        if (this.party) return this.startPartyGame(msg.gameId, msg.settings, ws);
        await this.startGame(msg.gameId, msg.settings || {}, ws);
        break;
      case 'again':
        if (this.result && !this.party)
          await this.startGame(this.result.gameId, this.lastValues(this.result.gameId) || {}, ws);
        break;
      case 'next':
        if (this.party && this.phase === 'podium') this.nextRound();
        else if (this.party && this.phase === 'party') {
          if (this.party.over) this.toLobby();
        } else if (this.phase === 'podium') this.showStats();
        else if (this.phase === 'stats') this.toLobby();
        else if (!this.halted) this.game?.onHost?.({ a: 'next' });
        break;
      case 'pause':
        this.pauseGame();
        break;
      case 'resume':
        this.resumeGame();
        break;
      case 'game':
        if (!this.halted) this.game?.onHost?.(msg);
        break;
      case 'lobby':
      case 'abort':
        // in a Slop-Party: this game doesn't count, another one is drawn (`party` / `end` ends it)
        if (this.party && this.phase !== 'party') this.nextRound();
        else if (!this.party || this.party.over) this.toLobby();
        break;
      case 'newCode':
        // the code is also the lobby's address – the manager re-registers it
        if (this.manager) this.manager.rekey(this);
        else this.code = genCode();
        this.broadcastRoom();
        break;
      case 'closeLobby':
        this.manager?.close(this);
        break;
      case 'kick':
        // only players of this lobby (the profile has to enter the code again)
        if (!this.socks.has(msg.id) && !this.participants.has(msg.id)) return;
        auth.revokeProfile(msg.id);
        this.members.delete(msg.id);
        this.disconnectProfile(msg.id, 4002, 'kicked');
        break;
      case 'addBot':
        // (a Slop-Party brings its own)
        if (this.phase !== 'game' && !this.party) this.bots.add();
        break;
      case 'removeBot':
        this.bots.remove(msg.id);
        break;
      case 'revokeAll':
        // signs out every device of this lobby (they need the new code to come back)
        auth.revokeRoom(this.code);
        // (locked, nobody could come back)
        this.locked = false;
        this.members.clear();
        for (const pid of [...this.socks.keys()]) this.disconnectProfile(pid, 4002, 'revoked');
        if (this.manager) this.manager.rekey(this);
        else this.code = genCode();
        this.broadcastRoom();
        break;
      case 'teamCount': {
        const info = this.teamsInfo();
        const n = Math.max(info.min, Math.min(info.max, Number(msg.n) || 2));
        if (n === info.count || this.phase === 'game') return;
        if (this.partyTeams) this.partySetup.teams = n;
        this.teamCount = n;
        for (const [pid, team] of this.teamOf) if (team >= n) this.teamOf.delete(pid);
        this.broadcastRoom();
        break;
      }
      case 'teamMode': {
        const def = this.gameDef(this.selectedGame);
        if (this.phase === 'game' || !def?.teams?.optional) return;
        if (this.phase === 'party') this.partyTeamMode(def, !!msg.on);
        else this.teamMode[def.id] = !!msg.on;
        this.broadcastRoom();
        break;
      }
      case 'lobbyStep': {
        const setup = msg.setup === true;
        // (a Slop-Party has no step for one game's settings)
        if (this.phase !== 'lobby' || setup === this.lobbySetup || this.partySetup.on) return;
        this.lobbySetup = setup;
        this.broadcastRoom();
        break;
      }
      case 'shuffleTeams':
        if (this.phase === 'game' || this.party?.teams) return;
        this.teamOf = shuffleTeams(
          [...this.socks.keys()].filter((pid) => !this.watchers.has(pid)),
          this.teamsInfo().count,
        );
        this.broadcastRoom();
        break;
      case 'discord':
        this.discordHidden = !!msg.hidden;
        this.broadcastRoom();
        break;
      case 'newProfiles':
        this.newProfiles = !!msg.on;
        this.broadcastRoom();
        break;
      case 'lock':
        this.locked = msg.on === true;
        this.broadcastRoom();
        break;
      case 'party':
        this.onParty(msg, ws);
        break;
      case 'sfw':
        this.setRating(msg.on ? 'sfw' : 'adult');
        break;
      case 'rating':
        if (isRating(msg.rating)) this.setRating(msg.rating);
        break;
      case 'moderator': {
        const vip = store.profile(this.owner);
        if (!this.mod || !vip || vip.guest) return;
        vip.moderator = normalizePrefs(
          msg.prefs,
          this.modPrefs(),
          this.d.moderator?.speaker.voices().map((v) => v.id),
        );
        store.save();
        this.broadcastRoom();
        break;
      }
      // the TV and the VIP remote both mark the lobby owner's favorites
      case 'favorite':
        this.setFavorite(this.owner, msg.gameId, msg.on);
        break;
      case 'moderatorTest': {
        const players = this.playerList()
          .filter((p) => p.online)
          .map((p) => p.name);
        this.moderate(
          {
            kind: 'test',
            what: 'Der Gastgeber probiert dich gerade aus. Stell dich in deinem Stil kurz vor und begrüße die Runde.',
            facts: { spieler: players },
            weight: 1,
          },
          { force: true },
        );
        break;
      }
      case 'setTeam': {
        if (this.phase === 'game' || !store.profile(msg.pid)) return;
        const team = Number(msg.team);
        if (Number.isInteger(team) && team >= 0 && team < this.teamsInfo().count)
          this.teamOf.set(msg.pid, team);
        this.checkDraw();
        this.broadcastRoom();
        break;
      }
      default:
    }
  }

  /** The VIP remote (only the lobby owner's phone) sends host commands; sound toggles are forwarded to the TV. */
  async onVipMessage(ws: PlayerSocket, msg: Extract<PlayerToServer, { t: 'vip' }>) {
    const cmd = msg?.cmd;
    if (!this.owner || ws.pid !== this.owner || !this.d.store.profile(ws.pid)?.vip) return;
    if (typeof cmd?.t !== 'string') return;
    // the remote can't sign out its own phone
    if (cmd.t === 'kick' && (cmd as { id?: unknown }).id === ws.pid) return;
    if (REMOTE_ONLY.has(cmd.t)) {
      this.toHosts({ t: 'remote', cmd: cmd.t as 'music' | 'sfx' });
      return;
    }
    if (VOLUME.has(cmd.t)) {
      const vol = Number((cmd as { vol?: unknown }).vol);
      if (Number.isFinite(vol))
        this.toHosts({
          t: 'remote',
          cmd: cmd.t as 'musicVol' | 'sfxVol',
          vol: clampVol(vol),
        });
      return;
    }
    if (cmd.t === 'genre') {
      const { genre, on } = cmd as { genre?: unknown; on?: unknown };
      const [known] = knownGenres([genre]);
      if (known && typeof on === 'boolean')
        this.toHosts({ t: 'remote', cmd: 'genre', genre: known, on });
      return;
    }
    if (cmd.t === 'report') return this.sendReport(ws, cmd);
    if (cmd.t === 'favorite')
      return this.setFavorite(
        ws.pid,
        (cmd as { gameId?: unknown }).gameId,
        (cmd as { on?: unknown }).on,
      );
    if (!VIP_COMMANDS.has(cmd.t)) return;
    this.toHosts({ t: 'remote', cmd: 'wake' });
    await this.onHostMessage(ws, cmd as HostToServer);
  }

  /**
   * Problem report (🚩 on VIP phones): a link to a prefilled GitHub issue. Display and function
   * reports get the context (screen, game, device); content reports what the game shows right now
   * – only if it is shipped with partyslop (own sets are fixed in their own files). Every report
   * names the running version.
   */
  sendReport(
    ws: PlayerSocket,
    cmd: { kind?: unknown; client?: { screen?: unknown; ua?: unknown; size?: unknown } },
  ) {
    const kind = isReportKind(cmd.kind) ? cmd.kind : 'bug';
    const repo = this.d.config.reportUrl;
    if (!repo) return this.send(ws, { t: 'report', kind, problem: 'off' });
    const t = this.d.i18n.t;
    const gameName = this.gameId ? t(`${this.gameId}.name`) : null;
    if (kind === 'content') {
      const r = this.gameId ? this.game?.report?.() : null;
      if (!r || !gameName) return this.send(ws, { t: 'report', kind, problem: 'nothing' });
      if (r.custom)
        return this.send(ws, { t: 'report', kind, problem: 'custom', set: r.set || '' });
      return this.send(ws, {
        t: 'report',
        kind,
        url: issueUrl(repo, kind, gameName, r, this.d.config.version),
      });
    }
    const where = gameName || t(`report.phase.${this.phase}`);
    const c = cmd.client || {};
    const r: ContentReport = {
      lines: [
        ['Phase', this.phase],
        ['Ausgewähltes Spiel', this.phase === 'lobby' ? t(`${this.selectedGame}.name`) : null],
        ['Ansicht', typeof c.screen === 'string' ? c.screen : null],
        ['Gerät', typeof c.ua === 'string' ? c.ua : null],
        ['Bildschirm', typeof c.size === 'string' ? c.size : null],
        ['Spieler online', this.socks.size],
      ],
    };
    this.send(ws, {
      t: 'report',
      kind,
      url: issueUrl(repo, kind, where, r, this.d.config.version),
    });
  }

  /** Tell host screens that the settings schema of a game changed (e.g. download progress). */
  settingsChanged(gameId: string) {
    clearTimeout(this.settingsTimer);
    this.settingsTimer = setTimeout(() => this.toHosts({ t: 'settingsChanged', gameId }), 1500);
  }

  onPlayerMessage(ws: PlayerSocket, msg: PlayerToServer) {
    const pid = ws.pid;
    ws.lastHb = Date.now();
    this.lastActive = ws.lastHb;
    switch (msg.t) {
      case 'hb':
        // heartbeat: is the app in the foreground?
        if (msg.v === false) ws.hiddenSince ??= Date.now();
        else ws.hiddenSince = null;
        break;
      case 'ping':
        if (Number.isFinite(msg.n)) this.send(ws, { t: 'pong', n: msg.n });
        break;
      // clock sync of the phone (client/js/common/clock.ts)
      case 'time':
        if (Number.isFinite(msg.c)) this.send(ws, { t: 'time', c: msg.c });
        break;
      case 'emote': {
        // 18+ emotes are not part of SFW lobbies
        const emote = this.emotes().find((e) => e.id === msg.id);
        if (!emote) return;
        const now = Date.now();
        // a game may ask for a slower pace (emotes over the players' heads)
        const cd = this.phase === 'game' ? (this.gameDef()?.emoteCooldown ?? 0) : 0;
        if (cd && now - (this.emoteAt.get(pid) ?? 0) < cd) return;
        // big emotes (M / L) only every few seconds (admin page)
        const sizeKey = `${pid}|${emote.size ?? 'S'}`;
        if (emote.cooldown && now - (this.emoteSizeAt.get(sizeKey) ?? 0) < emote.cooldown) return;
        this.emoteAt.set(pid, now);
        const b = this.emoteBuckets.get(pid) || { tokens: EMOTE_BURST, at: now };
        b.tokens = Math.min(EMOTE_BURST, b.tokens + ((now - b.at) / 1000) * EMOTE_RATE);
        b.at = now;
        this.emoteBuckets.set(pid, b);
        if (b.tokens < 1) return;
        b.tokens -= 1;
        if (emote.cooldown) this.emoteSizeAt.set(sizeKey, now);
        this.toHosts({ t: 'emote', id: msg.id, pid });
        if (this.phase === 'game' && this.gameDef()?.phoneEmotes)
          this.toPlayers({ t: 'emote', id: msg.id, pid });
        break;
      }
      case 'game':
        // when the player acted / saw the screen: bounded, then off the message (kit/timing.ts)
        this.stamps.set(pid, takeStamps(msg));
        // paused: nobody plays until the host lets the game go on
        if (this.halted) {
          const when = this.heldUntil ? this.game?.whileHeld?.(msg as { a?: unknown }) : null;
          if (when === 'later') this.heldPads.set(pid, msg);
          if (when !== 'now') return;
        }
        if (this.plays(pid)) this.gameMsg(pid, msg);
        else if (this.isAudience(pid)) this.game?.onAudience?.(pid, msg);
        this.game?.settle?.();
        break;
      case 'modSay':
        this.modSay(ws, msg);
        break;
      case 'ready':
        if (this.pausedAt === null) this.onReady(pid);
        break;
      case 'team': {
        // lobby: pick a team for the selected team game
        const team = Number(msg.team);
        if (
          this.phase === 'game' ||
          // the teams of a Slop-Party stay as they are (the host can still move somebody)
          this.party?.teams ||
          !Number.isInteger(team) ||
          team < 0 ||
          team >= this.teamsInfo().count
        )
          return;
        this.teamOf.set(pid, team);
        this.broadcastRoom();
        break;
      }
      // the phone plays sound itself: from now on it gets the TV's music and sound effects
      case 'sound': {
        const on = msg.on === true;
        if (!!ws.sound === on) return;
        ws.sound = on;
        const sync = this.musicAt;
        if (on) this.send(ws, { t: 'music', track: this.musicPlay, ...(sync ? { sync } : {}) });
        break;
      }
      case 'caps': {
        const m = MOTION_STATES.find((s) => s === msg.motion);
        if (!m || this.motion.get(pid) === m) return;
        this.motion.set(pid, m);
        this.checkDraw();
        this.broadcastRoom();
        break;
      }
      case 'vip':
        return this.onVipMessage(ws, msg);
      default:
    }
  }

  // ------------------------------------------------------------- game flow

  /** Checks the settings of a game and remembers them (see lastValues). */
  keepSettings(
    gameId: string,
    schema: SchemaField[],
    raw: Record<string, unknown>,
    party = this.partyMode,
  ): Settings {
    const settings = this.normalizeSettings(schema, raw);
    (party ? this.partySettings : this.lastSettings)[gameId] = settings;
    (party ? this.partyRated : this.lastRated)[gameId] = {
      rating: this.rating,
      multi: schema.filter((f) => f.type === 'multi').map((f) => f.key),
    };
    return settings;
  }

  normalizeSettings(schema: SchemaField[], raw: Record<string, unknown>): Settings {
    const out: Settings = {};
    for (const f of schema) {
      const v = raw[f.key];
      if (f.type === 'number') {
        let n = Number(v);
        if (!Number.isFinite(n)) n = f.default;
        n = Math.min(f.max, Math.max(f.min, Math.round(n / (f.step || 1)) * (f.step || 1)));
        out[f.key] = n;
      } else if (f.type === 'multi') {
        const valid = new Set(f.options.map((o) => o.value));
        const arr = Array.isArray(v) ? v.filter((x) => valid.has(x)) : [];
        out[f.key] = arr.length ? arr : f.default;
      } else if (f.type === 'select') {
        out[f.key] = typeof v === 'string' && f.options.some((o) => o.value === v) ? v : f.default;
      } else if (f.type === 'info') {
        // display only
      } else if (f.type === 'bool') {
        out[f.key] = typeof v === 'boolean' ? v : f.default;
      }
    }
    return out;
  }

  makeCtx(gameId: string): GameCtx {
    // timers can be frozen (host pause): each remembers what is left
    // (`loop`: the heartbeat of a simulation, it also beats in the countdown after a pause)
    type Timer = {
      fn: () => void;
      left: number;
      due: number;
      h: NodeJS.Timeout | null;
      loop: boolean;
    };
    const timers = new Set<Timer>();
    const room = this;
    const arm = (e: Timer) => {
      const now = Date.now();
      e.due = (e.loop ? now : Math.max(now, room.heldUntil)) + e.left;
      e.h = setTimeout(() => {
        timers.delete(e);
        if (!ctx.disposed) e.fn();
      }, e.due - now);
    };
    const addTimer = (ms: number, fn: () => void, loop: boolean) => {
      const e: Timer = { fn, left: Math.max(0, ms), due: 0, h: null, loop };
      timers.add(e);
      // a timer started during a pause (e.g. somebody left) waits for the game to go on
      if (room.pausedAt === null || room.ctx !== ctx) arm(e);
      return () => {
        if (e.h) clearTimeout(e.h);
        timers.delete(e);
      };
    };
    const { store, i18n } = this.d;
    const tracks = new Map<string, ContentTrack>();
    const ctx: GameCtx = {
      gameId,
      t: i18n.t,
      get config() {
        return room.d.config;
      },
      get sfw() {
        return room.sfw;
      },
      music: this.d.music,
      disposed: false,
      participants: () => [...room.participants],
      // dropped players (back after the grace period) are offline for the game – they only watch
      isOnline: (pid) => room.isOnline(pid) && !room.dropped.has(pid),
      onlineParticipants: () => [...room.participants].filter((pid) => room.playsOnline(pid)),
      latency: (pid) => room.latency(pid),
      actedAt: (pid) => {
        const s = room.stamps.get(pid);
        return s ? actedAt(s, room.latency(pid)) : Date.now();
      },
      elapsed: (pid, since) => {
        const s = room.stamps.get(pid);
        return s ? elapsed(s, since, room.latency(pid)) : Math.max(0, Date.now() - since);
      },
      viewAge: (pid, renderDelay = 0) => {
        const s = room.stamps.get(pid);
        return s ? viewAge(s, room.latency(pid), renderDelay) : 0;
      },
      grace: () =>
        deadlineGrace(
          [...room.participants].filter((p) => room.playsOnline(p)).map((p) => room.latency(p)),
        ),
      everyOnline: (done) => {
        const online = [...room.participants].filter((pid) => room.playsOnline(pid));
        return online.length > 0 && online.every(done);
      },
      isBot: (pid) => this.bots.has(pid),
      actor: (pid) => pid,
      people: (pid) => [pid],
      profile: (pid) => {
        const p = store.profile(pid);
        return p ? room.publicProfile(p) : null;
      },
      host(data) {
        if (ctx.disposed) return;
        room.hostView = { screen: 'game', game: gameId, data };
        room.sendHostView();
      },
      player(pid, data) {
        // dropped players see the audience view, not their old player screen
        if (ctx.disposed || room.dropped.has(pid)) return;
        room.playerViews.set(pid, { screen: 'game', game: gameId, data });
        room.sendPlayerView(pid);
      },
      allPlayers(fn) {
        for (const pid of room.participants) ctx.player(pid, fn(pid));
      },
      /** Fire-and-forget event to host screens (e.g. sounds) */
      hostEvent(data) {
        if (!ctx.disposed) room.toHosts({ t: 'gameEvent', game: gameId, data });
      },
      /** Fire-and-forget event to one phone or several (one frame for all of them) */
      playerEvent(pid, data) {
        if (ctx.disposed) return;
        const obj = { t: 'gameEvent', game: gameId, data } as const;
        if (typeof pid !== 'string') room.toSome(pid, obj);
        else if (!room.dropped.has(pid)) room.toPlayer(pid, obj);
      },
      /** Fire-and-forget event to every connected phone (players and audience) */
      broadcastEvent(data) {
        if (!ctx.disposed) room.toPlayers({ t: 'gameEvent', game: gameId, data });
      },
      // ------------------------------------------------ audience (watchers, late or surplus players)
      audienceMembers: () => room.audienceMembers(),
      isAudience: (pid) => room.isAudience(pid),
      /** Set the view of all audience phones (game modules opt in with `audience: true`) */
      audience(data) {
        if (ctx.disposed || !room.d.games.get(gameId)?.audience) return;
        room.audienceView = { screen: 'game', game: gameId, data };
        for (const pid of room.audienceMembers()) room.sendPlayerView(pid);
      },
      // ------------------------------------------------ teams (game modules opt in with `teams: {min,max}`)
      teams: () => (room.teamsActive ? room.teamsList() : []),
      teamOf: (pid) => (room.teamsActive ? (room.teamOf.get(pid) ?? null) : null),
      timer: (ms, fn) => addTimer(ms, fn, false),
      loopTimer: (ms, fn) => addTimer(ms, fn, true),
      heldUntil: () => room.heldUntil,
      unlock: (pid, achId) => room.unlock(pid, `${gameId}:${achId}`),
      stat(pid, key, n = 1) {
        const p = store.profile(pid);
        if (!p) return;
        const g = (p.stats.games[gameId] ??= { played: 0, won: 0 });
        g[key] = (g[key] || 0) + n;
        store.save();
      },
      getStat(pid, key) {
        return store.profile(pid)?.stats.games[gameId]?.[key] || 0;
      },
      saveDrawing: (ops, meta) => saveDrawing(room.d.config.drawingsDir, ops, meta),
      moderate(ev) {
        if (ctx.disposed) return;
        // nothing of a game that has ended is said any more
        room.moderate({ ...ev, stale: () => ctx.disposed || !!ev.stale?.() });
      },
      canSpeak: () => !!room.d.moderator?.tts && !!room.manager,
      canTranscribe: () => !!room.d.moderator?.stt && !!room.manager,
      transcribe(h, opts) {
        const svc = room.d.moderator;
        if (!svc?.stt || !room.manager || ctx.disposed) return null;
        return svc.stt.start(h, opts);
      },
      canAsk: () => !!room.d.moderator?.llm && !!room.manager,
      async ask({ system, user, kind }) {
        const svc = room.d.moderator;
        if (!svc?.llm || !room.manager || ctx.disposed) return null;
        const vip = store.profile(room.owner);
        const rec = {
          lobby: room.code,
          vip: vip?.id ?? null,
          vipName: vip?.name ?? null,
          game: gameId,
          kind,
          image: false,
          ttsChars: 0,
        };
        const t0 = Date.now();
        try {
          const r = await svc.llm.comment({ system, user });
          svc.usage.record({
            ...rec,
            outcome: 'said',
            text: r.text,
            ms: Date.now() - t0,
            inTokens: r.inTokens,
            outTokens: r.outTokens,
          });
          return r.text;
        } catch (e) {
          svc.usage.record({
            ...rec,
            outcome: 'error',
            error: String((e as Error)?.message || e).slice(0, 300),
            ms: Date.now() - t0,
            inTokens: 0,
            outTokens: 0,
          });
          return null;
        }
      },
      async speak(text, { voice, instructions, kind, banned }) {
        const svc = room.d.moderator;
        if (!svc?.tts || !room.manager || ctx.disposed) return null;
        const vip = store.profile(room.owner);
        const rec = {
          lobby: room.code,
          vip: vip?.id ?? null,
          vipName: vip?.name ?? null,
          game: gameId,
          kind,
          image: false,
          inTokens: 0,
          outTokens: 0,
        };
        const t0 = Date.now();
        try {
          // the game's OpenAI voice – without OpenAI one of the own voices speaks
          const said = await svc.tts.say(text, voice, instructions, { banned });
          svc.usage.record({
            ...rec,
            outcome: 'said',
            text,
            ms: Date.now() - t0,
            ttsChars: said.local ? 0 : text.length,
          });
          return said.audio;
        } catch (e) {
          svc.usage.record({
            ...rec,
            outcome: 'error',
            error: String((e as Error)?.message || e).slice(0, 300),
            ms: Date.now() - t0,
            ttsChars: 0,
          });
          return null;
        }
      },
      /** Persistent per-game storage (e.g. recently asked questions) */
      data: () => store.gameData(gameId),
      /** Content tracking of the VIP hosting this lobby (one tracker per namespace and game) */
      content(ns = gameId) {
        let tr = tracks.get(ns);
        if (!tr) tracks.set(ns, (tr = new ContentTrack(store, room.owner, ns)));
        return tr;
      },
      save: () => store.save(),
      /** extra.teams: [{ id, score }] for team games (shown on the podium) */
      finish: (ranking, extra = {}) => {
        if (!ctx.disposed) room.finishGame(ranking, extra);
      },
      dispose() {
        ctx.disposed = true;
        for (const e of timers) if (e.h) clearTimeout(e.h);
        timers.clear();
      },
    };
    this.clocks.set(ctx, {
      pause(at) {
        const now = Date.now();
        for (const e of timers) {
          if (!e.h) continue;
          clearTimeout(e.h);
          e.h = null;
          e.left = Math.max(0, e.due - (e.loop ? now : at));
        }
      },
      resume() {
        for (const e of timers) if (!e.h) arm(e);
      },
    });
    return ctx;
  }

  async startGame(gameId: string, raw: Record<string, unknown>, ws: Socket) {
    const def = this.d.games.get(gameId);
    if (!def) return;
    if (this.untranslated(def)) {
      this.send(ws, {
        t: 'error',
        key: 'errors.untranslated',
        params: { language: this.d.i18n.t('_language'), url: this.d.config.reportUrl },
      });
      return;
    }
    const { party } = this;
    const schema = this.ratedSchema(await def.settingsSchema(this.d));
    // a Slop-Party was started or ended while the settings loaded
    if (party !== this.party) return;
    const online = [...this.socks.keys()].filter((pid) => !this.watchers.has(pid));
    const settings = this.keepSettings(gameId, schema, raw);
    const players = this.lineUp(def, online);
    if (players.length < def.minPlayers) {
      this.send(ws, { t: 'error', key: 'errors.notEnoughPlayers', params: { n: def.minPlayers } });
      return;
    }
    // a motion game is played on phones: everybody who plays needs one (a PC is their view then)
    if (def.needs?.includes('motion')) {
      const without = players.filter((pid) => !this.hasPhone(pid));
      if (without.length) {
        const names = without.map((pid) => this.d.store.profile(pid)?.name || '?').join(', ');
        this.send(ws, { t: 'error', key: 'errors.needPhone', params: { names } });
        return;
      }
    }
    this.disposeGame();
    this.participants = new Set(players);
    this.dropped = new Set();
    this.teamsActive = this.isTeamGame(gameId);
    if (def.teams && this.teamsActive) {
      const info = this.teamsInfo();
      this.teamCount = Math.max(info.min, Math.min(info.max, this.teamCount));
      if (this.participants.size < this.teamCount * (def.teams.minPerTeam || 1)) {
        this.send(ws, {
          t: 'error',
          key: 'errors.notEnoughForTeams',
          params: { n: this.teamCount * (def.teams.minPerTeam || 1) },
        });
        return;
      }
      this.teamOf = new Map([
        ...balanceTeams([...this.participants], this.teamOf, this.teamCount),
        ...[...this.teamOf].filter(([pid]) => !this.participants.has(pid)),
      ]);
    }
    this.earned = new Map();
    this.playerViews = new Map();
    this.audienceView = null;
    this.result = null;
    this.pausedAt = null;
    this.endHold();
    this.gameStartedAt = Date.now();
    const ctx = this.makeCtx(gameId);
    const teamPlay = this.teamsActive && def.teams?.together ? new TeamPlay(ctx) : null;
    let game: GameInstance<any>;
    try {
      game = def.create(teamPlay?.ctx ?? ctx, settings);
    } catch (e) {
      ctx.dispose();
      const err = e as Error & { i18nKey?: string };
      if (!err.i18nKey) console.error(e);
      this.send(ws, {
        t: 'error',
        key: err.i18nKey || 'errors.startFailed',
        params: { msg: err.message },
      });
      return;
    }
    this.ctx = ctx;
    this.teamPlay = teamPlay;
    this.game = game;
    this.gameId = gameId;
    this.selectedGame = gameId;
    this.phase = 'game';
    this.hostView = { screen: 'loading' };
    this.broadcastRoom();
    this.sendHostView();
    game.start();
    this.moderate({
      kind: 'gameStart',
      what: `Das Spiel „${this.d.i18n.t(`${gameId}.name`)}“ beginnt. Begrüße die Spieler kurz und heize ein.`,
      facts: { spieler: [...this.participants].map((pid) => this.nameOf(pid)) },
      weight: 0.8,
      stale: () => ctx.disposed,
    });
    // everybody who is not playing watches (audience view or the spectator screen)
    for (const pid of this.audienceMembers()) this.sendPlayerView(pid);
  }

  disposeGame() {
    if (this.ctx) this.ctx.dispose();
    try {
      this.game?.dispose?.();
    } catch (e) {
      console.error(e);
    }
    this.game = null;
    this.ctx = null;
    this.teamPlay = null;
    this.pausedAt = null;
    this.endHold();
  }

  toLobby() {
    const wasParty = !!this.party;
    // (ended on the last podium: no ceremony, but the prizes)
    this.honourParty();
    this.party = null;
    this.leaveGame('lobby', null);
    // the bots that filled up the party's games
    if (wasParty) this.bots.removeAll();
  }

  /**
   * Ends the running game (if any): everybody is back in the lobby, between two rounds of the party
   * or at its ceremony (`playerViews`: what the phones show there).
   */
  leaveGame(
    phase: 'lobby' | 'party' | 'podium',
    view: HostView | null,
    playerViews = new Map<string, PlayerView>(),
  ) {
    this.disposeGame();
    this.phase = phase;
    // back from a game: the game list again
    this.lobbySetup = false;
    // who came in during the game plays the next one
    this.watchers.clear();
    this.lobbySince = Date.now();
    this.lobbyTalks = 0;
    this.gameId = null;
    this.participants = new Set();
    this.dropped = new Set();
    this.bots.prune();
    this.playerViews = playerViews;
    this.audienceView = null;
    this.hostView = view;
    this.broadcastRoom();
    this.sendHostView();
    for (const pid of this.socks.keys()) this.sendPlayerView(pid);
  }

  // ------------------------------------------------------------ Slop-Party (rules: party.ts)

  /** The people a party counts on: connected, no bots. */
  partyPeople(): string[] {
    return [...this.socks.keys()].filter((pid) => !this.bots.has(pid));
  }

  partyCrowd(): PartyCrowd {
    const people = this.partyPeople();
    const lacking: MotionState[] = ['none', 'denied', 'insecure'];
    const teams = this.partyTeams;
    return {
      people: people.length,
      motion: people.every(
        (pid) => this.hasPhone(pid) && !lacking.includes(this.motion.get(pid) ?? 'unknown'),
      ),
      teams: teams ? fillTeams(people, this.teamOf, teams).sizes : null,
      teamCount: this.teamCount,
    };
  }

  partyGame(def: GameDef): PartyGame {
    return {
      id: def.id,
      minPlayers: def.minPlayers,
      maxPlayers: def.maxPlayers,
      teams: def.teams,
      untranslated: this.untranslated(def),
      solo: this.isSolo(def),
      motion: !!def.needs?.includes('motion'),
    };
  }

  partyFit(def: GameDef, crowd = this.partyCrowd()) {
    return partyFit(this.partyGame(def), crowd, !crowd.teams && this.isTeamGame(def.id));
  }

  /** The drawn game in teams or everybody against everybody, if who is here can play it both ways. */
  partyModes(def: GameDef | undefined) {
    if (!def?.teams?.optional) return null;
    const [team, single] = [true, false].map((on) =>
      botsFor(this.partyGame(def), this.partyCrowd(), on),
    );
    return 'unfit' in team || 'unfit' in single ? null : { team, single };
  }

  /** The host decides whether the drawn game is played in teams. */
  partyTeamMode(def: GameDef, team: boolean) {
    const next = this.party?.next;
    const modes = this.partyModes(def);
    if (!next || !modes || this.partyStarting) return;
    if (!this.party!.teams) this.teamMode[def.id] = team;
    Object.assign(next, team ? modes.team : modes.single, { team });
  }

  /** The games of the pool that can be drawn now. */
  partyCandidates(): PartyCandidate[] {
    const crowd = this.partyCrowd();
    return [...this.partySetup.pool].flatMap((id) => {
      const def = this.d.games.get(id);
      const fit = def && this.partyFit(def, crowd);
      return fit && !('unfit' in fit) ? [fit] : [];
    });
  }

  partySetupInfo(): PartySetup {
    const { on, rounds, pool, teams } = this.partySetup;
    const crowd = this.partyCrowd();
    const unfit: PartySetup['unfit'] = {};
    for (const def of this.d.games.values()) {
      const fit = this.partyFit(def, crowd);
      if ('unfit' in fit) unfit[def.id] = fit.unfit;
    }
    return { on, rounds, pool: [...pool], teams, unfit };
  }

  partyState(): PartyState | null {
    const p = this.party;
    if (!p) return null;
    return {
      // (on the podium the round just played)
      round: Math.max(1, Math.min(p.rounds, p.done + (this.phase === 'podium' ? 0 : 1))),
      rounds: p.rounds,
      over: p.over,
      next: p.next && {
        gameId: p.next.gameId,
        team: p.next.team,
        bots: p.next.bots,
        either: !!this.partyModes(this.d.games.get(p.next.gameId)),
      },
      players: p.standings(),
      teams: p.teamStandings(),
    };
  }

  onParty(msg: Extract<HostToServer, { t: 'party' }>, ws: Socket) {
    switch (msg.a) {
      case 'setup':
        if (this.phase === 'lobby') {
          const { min, max } = PARTY_ROUNDS;
          if (typeof msg.on === 'boolean') {
            this.partySetup.on = msg.on;
            this.lobbySetup = false;
          }
          if (Number.isInteger(msg.rounds))
            this.partySetup.rounds = Math.max(min, Math.min(max, msg.rounds!));
          const n = msg.teams;
          if (n === 0 || (Number.isInteger(n) && n! >= 2 && n! <= MAX_TEAMS))
            this.partySetup.teams = n!;
        }
        if (Array.isArray(msg.pool))
          this.partySetup.pool = new Set(msg.pool.filter((id) => this.d.games.has(id)));
        this.checkDraw();
        break;
      case 'start':
        if (this.phase !== 'lobby' || !this.partySetup.on) return;
        return this.startParty(ws);
      case 'redraw':
        if (this.phase !== 'party' || this.partyStarting) return;
        this.drawGame();
        break;
      case 'end':
        if (this.party) this.toLobby();
        return;
      default:
        return;
    }
    this.broadcastRoom();
  }

  startParty(ws: Socket) {
    const people = this.partyPeople();
    const { rounds, teams } = this.partySetup;
    if (people.length < teams) {
      this.send(ws, { t: 'error', key: 'errors.notEnoughForTeams', params: { n: teams } });
      return;
    }
    if (!people.length || !this.partyCandidates().length) {
      this.send(ws, { t: 'error', key: 'errors.partyNoGame' });
      return;
    }
    // bots are no guests of the party: they come when a game needs them
    this.bots.removeAll();
    if (teams) {
      const filled = fillTeams(people, this.teamOf, teams);
      // everybody chose the same team: spread them, a team can't be empty
      this.teamOf = filled.sizes.includes(0) ? balanceTeams(people, filled.of, teams) : filled.of;
      this.teamCount = teams;
    }
    this.party = new Party(rounds, teams);
    for (const pid of people) this.party.join(pid);
    this.drawGame();
    this.leaveGame('party', { screen: 'party' });
  }

  /** Draws the game of this round; it is the selected one then (its settings, its teams). */
  drawGame() {
    const next = this.party?.draw(this.partyCandidates());
    if (next) this.selectedGame = next.gameId;
  }

  /** Everybody here is in the party's table and, if it has teams, in one of them. */
  seatPeople() {
    const { party } = this;
    if (!party) return;
    const people = this.partyPeople();
    for (const pid of people) party.join(pid);
    if (party.teams)
      for (const [pid, team] of fillTeams(people, this.teamOf, party.teams).of)
        this.teamOf.set(pid, team);
  }

  /**
   * Between two rounds: who came joins the table (and a team), and the drawn game still has to fit
   * who is here – otherwise another one is drawn.
   */
  checkDraw() {
    const { party } = this;
    if (!party || this.phase !== 'party' || party.over || this.partyStarting) return;
    this.seatPeople();
    const { next } = party;
    const now = this.partyCandidates().find((c) => c.id === next?.gameId);
    const fit = next?.team ? now?.team : now?.single;
    if (next && fit) Object.assign(next, fit);
    // (nobody is here for a moment: no reason to draw again)
    else if (this.partyPeople().length) this.drawGame();
  }

  /** Starts the drawn game, with the bots it needs. */
  async startPartyGame(gameId: string, settings: unknown, ws: Socket) {
    const { party } = this;
    if (!party || this.phase !== 'party' || this.partyStarting) return;
    const def = this.d.games.get(gameId);
    if (!def || party.next?.gameId !== gameId) return;
    this.partyStarting = true;
    try {
      // the settings first: they can make it a game for one person
      const raw = (settings && typeof settings === 'object' ? settings : null) as Settings | null;
      const schema = this.ratedSchema(await def.settingsSchema(this.d));
      const values = this.keepSettings(gameId, schema, raw ?? this.lastValues(gameId) ?? {});
      // (ended or closed while they loaded)
      if (this.party !== party || this.phase !== 'party') return;
      this.partyStarting = false;
      this.checkDraw();
      // (checkDraw replaced or dropped the drawn game: nobody asked for that one)
      if (party.next?.gameId !== gameId) return this.broadcastRoom();
      this.partyStarting = true;
      const { bots, perTeam, team } = party.next;
      for (const [i, n] of (perTeam ?? [bots]).entries())
        for (let k = 0; k < n; k++) {
          const id = this.bots.add();
          if (id && perTeam) this.teamOf.set(id, i);
        }
      if (party.teams && team) this.teamCount = party.teams;
      await this.startGame(gameId, values, ws);
    } finally {
      this.partyStarting = false;
      // it didn't start (the host was told why): the bots go again
      if (this.party === party && this.phase === 'party') {
        this.participants = new Set();
        this.bots.removeAll();
        this.broadcastRoom();
      }
    }
  }

  /** From the podium (or a game that was broken off) to the table and the next game. */
  nextRound() {
    const { party } = this;
    if (party?.over) {
      // the last game: the ceremony (once), then the final table
      const honours = this.honourParty();
      this.drawGame();
      if (honours) this.partyCeremony(party, honours);
      else this.leaveGame('party', { screen: 'party' });
      this.bots.removeAll();
      return;
    }
    // (who came in during the game plays along now)
    this.seatPeople();
    this.drawGame();
    this.leaveGame('party', { screen: 'party' });
    this.bots.removeAll();
  }

  /** Pays the prizes of a party that was played to its end, once (null: no prizes, or paid). */
  honourParty(): PartyHonours | null {
    const { party } = this;
    if (!party || this.honoured === party) return null;
    const honours = party.honours((pid) => this.teamOf.get(pid) ?? null);
    if (!honours) return null;
    this.honoured = party;
    // the last game's achievements were on its own podium
    this.earned = new Map();
    for (const { id } of party.standings()) {
      const p = this.d.store.profile(id);
      if (!p) continue;
      p.gold = (p.gold || 0) + (honours.gold.get(id) ?? 0);
      const won = honours.team !== null && this.teamOf.get(id) === honours.team;
      if (!won && !honours.winners.includes(id)) continue;
      p.stats.partiesWon = (p.stats.partiesWon ?? 0) + 1;
      for (const a of CORE_ACHIEVEMENTS)
        if (a.earned(p)) this.unlock(id, `core:${a.id}`, { once: true });
    }
    this.d.store.save();
    return honours;
  }

  /** The end of a party: a podium of its table, with the winning team and the extra gold. */
  partyCeremony(party: Party, { winners, team, gold }: PartyHonours) {
    const table = party.standings().filter((s) => this.d.store.profile(s.id));
    const inTeam = (pid: string) => team !== null && this.teamOf.get(pid) === team;
    const pose = (s: PartyStanding): Pose =>
      winners.includes(s.id) || inTeam(s.id)
        ? 'happy'
        : winners.length && s.rank <= 3
          ? 'proud'
          : 'disappointed';
    const ranking = table.map((s) => ({
      id: s.id,
      score: s.points,
      rank: s.rank,
      pose: pose(s),
    }));
    const noWinner = !winners.length;
    const teams = party.teamStandings()?.map((s) => ({
      id: s.id,
      score: s.points,
      name: this.teamName(s.id),
      color: TEAM_COLORS[s.id],
    }));
    const view: HostView = {
      screen: 'podium',
      gameId: '',
      ranking,
      noWinner,
      teams: teams ?? null,
      party: { team, gold: Object.fromEntries(gold) },
    };
    const views = ranking.map((r): [string, PlayerView] => [
      r.id,
      {
        screen: 'result',
        ...r,
        total: ranking.length,
        noWinner,
        earned: this.earnedList(r.id),
        gold: gold.get(r.id) ?? 0,
        party: { teamWon: inTeam(r.id) },
      },
    ]);
    this.leaveGame('podium', view, new Map(views));
    this.moderate({
      kind: 'podium',
      what: 'Die ganze Slop-Party (mehrere Spiele hintereinander) ist vorbei, die große Siegerehrung läuft. Gratuliere den Gesamtsiegern.',
      facts: {
        rangliste: ranking.map((r) => ({
          platz: r.rank,
          name: this.nameOf(r.id),
          punkte: r.score,
        })),
        siegerteam: team === null ? undefined : this.teamName(team),
        einzelsieger: winners.map((id) => this.nameOf(id)),
      },
      weight: 1,
      stale: () => this.hostView !== view,
    });
  }

  // ------------------------------------------------------ achievements & results

  /** An achievement as this lobby shows it (`sfw`: family-friendly texts of `nsfw` achievements). */
  achInfo(key: string, sfw = this.sfw): AchievementInfo | null {
    const a = this.d.achievements.get(key);
    return a ? { key, icon: a.icon, ...achText(a, sfw) } : null;
  }

  unlock(pid: string, key: string, { once = false } = {}) {
    const def = this.d.achievements.get(key);
    const p = this.d.store.profile(pid);
    if (!def || !p) return;
    const cur = p.achievements[key];
    if (once && cur) return;
    p.achievements[key] = { at: cur?.at ?? Date.now(), count: (cur?.count || 0) + 1 };
    this.d.store.save();
    const mine = this.earned.get(pid) || new Map();
    const e = mine.get(key) || { first: !cur, count: 0 };
    e.count++;
    mine.set(key, e);
    this.earned.set(pid, mine);
    const items = this.d.shop?.itemsFor(key) || [];
    const info = { ...this.achInfo(key)!, first: !cur, ...(items.length && !cur ? { items } : {}) };
    this.toPlayer(pid, { t: 'achievement', ach: info });
    this.toHosts({ t: 'achievement', pid, ach: info });
  }

  /**
   * Core achievements a profile has earned by its stats but not received yet (e.g. a rule added in
   * an update): granted when the phone connects – together with the items they unlock.
   */
  grantRetroactive(pid: string) {
    const p = this.d.store.profile(pid);
    if (!p) return;
    for (const key of missingCoreAchievements(p)) {
      p.achievements[key] = { at: Date.now(), count: 1 };
      const items = this.d.shop?.itemsFor(key) || [];
      this.toPlayer(pid, {
        t: 'achievement',
        ach: { ...this.achInfo(key)!, first: true, ...(items.length ? { items } : {}) },
      });
    }
    this.d.store.save();
  }

  finishGame(input: RankingInput[], extra: { teams?: { id: number; score: number }[] } = {}) {
    const { store } = this.d;
    const def = this.gameId ? this.d.games.get(this.gameId) : undefined;
    if (!def) return;
    // Games may provide their own ranks (e.g. elimination order) and a score label ("1.200 Chips").
    const custom = input.some((r) => Number.isFinite(r.rank));
    // rank and pose are filled in below
    const sorted = [...input]
      .filter((r) => store.profile(r.id))
      .map((r) => ({ ...r, rank: r.rank ?? 0, pose: 'idle' }) as RankEntry)
      .sort((a, b) => (custom ? a.rank - b.rank : 0) || b.score - a.score);
    const n = sorted.length;
    if (!custom) {
      let lastScore: number | null = null;
      let lastRank = 0;
      sorted.forEach((r, i) => {
        r.rank = r.score === lastScore ? lastRank : i + 1;
        lastScore = r.score;
        lastRank = r.rank;
      });
    }
    const worst = n ? sorted[n - 1].rank : 0;
    // a tie between everybody (e.g. nobody scored) is nobody's win
    const allTied = n > 1 && sorted.every((r) => r.rank === 1);
    for (const r of sorted) {
      if (allTied) r.pose = 'disappointed';
      else if (r.rank === 1) r.pose = 'happy';
      else if (r.rank === worst) r.pose = 'sad';
      else if (r.rank === 2) r.pose = 'proud';
      else r.pose = 'disappointed';

      const p = store.profile(r.id)!;
      p.stats.gamesPlayed++;
      const g = (p.stats.games[def.id] ??= { played: 0, won: 0 });
      g.played++;
      const won = r.rank === 1 && n > 1 && !allTied;
      if (won) {
        p.stats.gamesWon++;
        g.won++;
      }
      for (const a of CORE_ACHIEVEMENTS)
        if (a.earned(p)) this.unlock(r.id, `core:${a.id}`, { once: true });
    }
    // the prize pool (from 2 players): split by place, everybody gets something
    const gold = payouts(sorted);
    for (const [pid, n] of gold) {
      const p = store.profile(pid)!;
      p.gold = (p.gold || 0) + n;
    }
    store.save();
    this.disposeGame();
    this.result = { gameId: def.id, ranking: sorted, gold };
    this.party?.score({
      ranking: sorted,
      isBot: (pid) => this.bots.has(pid),
      teams: this.teamsActive
        ? { of: (pid) => this.teamOf.get(pid) ?? null, scores: extra.teams ?? [] }
        : null,
    });
    this.phase = 'podium';
    this.hostView = {
      screen: 'podium',
      gameId: def.id,
      ranking: sorted.map(({ id, score, rank, pose, label, hat }) => ({
        id,
        score,
        rank,
        pose,
        label,
        ...(hat ? { hat } : {}),
      })),
      noWinner: allTied,
      teams: extra.teams
        ? extra.teams.map((tm) => ({
            ...tm,
            name: this.teamName(tm.id),
            color: TEAM_COLORS[tm.id],
          }))
        : null,
    };
    this.playerViews = new Map();
    this.audienceView = null;
    for (const r of sorted) {
      this.playerViews.set(r.id, {
        screen: 'result',
        rank: r.rank,
        score: r.score,
        label: r.label,
        total: n,
        pose: r.pose,
        noWinner: allTied,
        earned: this.earnedList(r.id),
        gold: gold.get(r.id) || 0,
      });
    }
    this.broadcastRoom();
    this.sendHostView();
    for (const pid of this.socks.keys()) this.sendPlayerView(pid);
    const result = this.result;
    this.moderate({
      kind: 'podium',
      what: allTied
        ? 'Das Spiel ist vorbei – alle haben gleich viele Punkte, es gibt keinen Sieger.'
        : 'Das Spiel ist vorbei, die Siegerehrung läuft. Gratuliere dem Sieger und stichel gegen den Letzten.',
      facts: {
        rangliste: sorted.map((r) => ({
          platz: r.rank,
          name: this.nameOf(r.id),
          punkte: r.label || r.score,
        })),
      },
      weight: 1,
      stale: () => this.result !== result,
    });
  }

  earnedList(pid: string): AchievementInfo[] {
    return [...(this.earned.get(pid) || new Map())].map(([key, e]) => ({
      ...this.achInfo(key)!,
      first: e.first,
      count: e.count,
    }));
  }

  /**
   * Stat lines for a profile: core stats + stats of each game the player has played.
   * With `gameId` (the stats screen after a game) only the core stats and that game's stats are listed,
   * otherwise the list grows with every game the player has ever played.
   */
  statLines(p: Profile, gameId?: string): StatLine[] {
    const { t } = this.d.i18n;
    const lines: StatLine[] = [
      { label: t('stats.gamesPlayed'), value: p.stats.gamesPlayed },
      { label: t('stats.gamesWon'), value: p.stats.gamesWon },
    ];
    for (const g of this.d.games.values()) {
      if (gameId && g.id !== gameId) continue;
      const s = p.stats.games[g.id];
      if (!s) continue;
      for (const key of ['played', 'won', ...(g.stats || [])]) {
        lines.push({
          game: t(`${g.id}.name`),
          gameId: g.id,
          icon: g.icon,
          label: t(`${g.id}.stats.${key}`),
          value: s[key] || 0,
        });
      }
    }
    // best scores of the arcade minigames (full profile only)
    if (!gameId)
      for (const g of ARCADE_GAMES) {
        const best = p.arcade?.[g.id];
        if (best)
          lines.push({
            game: t('arcade.name'),
            icon: '🕹️',
            label: t('arcade.best', { game: t(`arcade.${g.id}.name`) }),
            value: best,
          });
      }
    return lines;
  }

  profileDetails(p: Profile, sfw = this.sfw): ProfileDetails {
    const achievements = [...this.d.achievements.values()].map((a) => {
      const u = p.achievements[a.key];
      // hidden achievements stay a mystery until they are unlocked
      const hidden = a.secret && !u;
      const txt = achText(a, sfw);
      return {
        key: a.key,
        icon: hidden ? '❓' : a.icon,
        name: hidden ? '???' : txt.name,
        desc: hidden ? this.d.i18n.t('player.secretAch') : txt.desc,
        ...(hidden ? { secret: true } : {}),
        unlocked: !!u,
        count: u?.count || 0,
        at: u?.at || null,
        game: a.game === 'core' ? null : this.d.i18n.t(`${a.game}.name`),
        gameId: a.game === 'core' ? null : a.game,
        gameIcon: a.game === 'arcade' ? '🕹️' : this.d.games.get(a.game)?.icon,
      };
    });
    return {
      profile: this.publicProfile(p, sfw),
      stats: this.statLines(p),
      achievements,
      gold: Math.max(0, p.gold || 0),
    };
  }

  showStats() {
    if (!this.result) return;
    const { store } = this.d;
    this.phase = 'stats';
    this.hostView = {
      screen: 'stats',
      cards: this.result.ranking.flatMap((r): StatsCard[] => {
        const p = store.profile(r.id);
        return p
          ? [
              {
                id: r.id,
                rank: r.rank,
                score: r.score,
                label: r.label,
                stats: this.statLines(p, this.result!.gameId),
                earned: this.earnedList(r.id),
                gold: this.result?.gold.get(r.id) || 0,
              },
            ]
          : [];
      }),
    };
    this.broadcastRoom();
    this.sendHostView();
  }

  static randomColor() {
    return PALETTE[Math.floor(Math.random() * PALETTE.length)];
  }
}
