import '../common/old-browsers.js';
import '../common/press.js';
import { h, clear, sleep, toast } from '../common/dom.js';
import { loadI18n, t, fmt, points } from '../common/i18n.js';
import { loadEmojiFont } from '../common/emoji-font.js';
import { connect, serverNow } from '../common/ws.js';
import { audio } from '../common/audio.js';
import { onGesture } from '../common/audio-wake.js';
import { every } from '../common/every.js';
import {
  avatarEl,
  faceEl,
  emojiImg,
  rawEmojiImg,
  iconText,
  gameIcon,
  crownEl,
  chipStack,
  reactAvatars,
  refreshChangedPlayers,
} from '../common/pixel.js';
import { mountLobby } from './lobby.js';
import { createModerator } from './moderator.js';
import { mountParty } from './party.js';
import { mountPodium, mountStats } from './results.js';
import { confirmBtn } from '../common/ui.js';
import { chipSound, soundButton } from '../common/sound-panel.js';
import { unknownPlayer, type HostApi, type HostModule } from '../common/api.js';
import type {
  AchievementMsg,
  Emote,
  HostRoomMsg,
  HostToServer,
  HostView,
  MusicSync,
  RoomPlayer,
  SchemaField,
  ServerToHost,
  Settings,
  SfxMsg,
} from '/shared/protocol.js';
import { RELAYED_SOUNDS } from '/shared/protocol.js';
import { wordmark } from '../common/brand.js';
import { createEmotePops } from '../common/emote-pop.js';
import { createTopbar, publishTopbar } from '../common/topbar.js';
import { preloadGame } from '../common/assets.js';
import { readyFaces } from '../common/intro-ready.js';
import { teamPlayer } from '../common/teamplay.js';
import { isPhone } from '../common/device.js';
import { playAsVip } from '../common/hosting.js';
import { goTo, tvStatus, untilWorks } from '../common/unattended.js';
import { refreshAlone } from '../common/update.js';
import { pairTv } from './pair.js';
import { restWhileHidden } from './rest.js';
import { createResumeCount } from '../common/resume-count.js';

/** A mounted TV screen: the lobby, a game, the podium … (every hook is optional). */
export interface HostScreen {
  update?(data: any): void;
  onEvent?(e: unknown, now?: number): void;
  destroy?(): void;
  reactions?: boolean;
  onEmote?(pid: string, emote: Emote): boolean;
  emoteKeepOut?(): Element[];
  emoteScenery?(): Element[];
  onSettings?(m: { gameId: string; schema: SchemaField[]; values: Settings | null }): void;
  onSettingsChanged?(gameId: string): void;
}

/** what this TV is for the lobby of its address (/api/tv) */
interface TvRole {
  host?: boolean;
  paired?: boolean;
  lost?: boolean;
}
const fetchRole = async (): Promise<TvRole> => (await fetch(`/api/tv?code=${state.code}`)).json();

const app = document.getElementById('app')!;
const state = {
  room: null as HostRoomMsg | null,
  view: null as HostView | null,
  players: new Map<string, RoomPlayer>(),
  emotes: new Map<string, Emote>(),
  connected: false,
  closed: false,
  // every lobby has its own screen address (/tv/ABCDE) – a reload returns to it
  code: (location.pathname.match(/^\/tv\/([A-Za-z]{5})$/)?.[1] || '').toUpperCase() || null,
};

/**
 * `?embed`: the TV picture inside the player page (tvView, /js/common/tvview.js) – read-only, no
 * top bar, and no sound of its own: it plays on the page's engine (Chip.shareWith).
 */
const embed = new URLSearchParams(location.search).has('embed');

// asked while the translations load: one round trip less before the lobby shows up
let earlyRole = state.code && !embed ? fetchRole() : null;
earlyRole?.catch(() => {});
await Promise.all([untilWorks(loadI18n), loadEmojiFont()]);

// without a lobby in the address (/tv): wait for a host
if (!state.code) await pairTv();

/**
 * The roles of an embedded view, as attributes of its frame – they come and go while it runs:
 * `data-speaker`: the owner's device in a lobby without a TV (a phone: this view runs in the
 * background) – it makes the lobby's sound and passes it on to the phones with 🔊 on, like a TV
 * (the server takes them only while no TV is connected, Room.isSpeaker).
 * `data-control`: the owner plays on a big screen – the TV lobby in the player page with the VIP's
 * buttons (no TV of its own: the server takes the lobby commands from it while its host login is
 * the lobby's owner, Room.onPanelMessage).
 * `data-hidden`: nobody sees the frame right now – it rests (./rest.ts).
 * `data-pc`: on a PC – no background of its own (body.see-through), the page's grid shows through.
 */
const frame = embed ? (window.frameElement as HTMLElement | null) : null;
const isSpeaker = () => !!frame?.hasAttribute('data-speaker');
const hasControl = () => !!frame?.hasAttribute('data-control');
if (embed) {
  document.body.classList.add('embed');
}
if (frame) restWhileHidden(frame);

/**
 * /tv/ABCDE is the host screen on a device with the host login of the lobby's VIP – anywhere else
 * the read-only TV view: players watch the TV picture on their own screen (instead of a laggy
 * stream). It gets everything the TV gets but can't control anything: no buttons, nothing is sent
 * (except Kritzeln's canvas re-sync). Only sound on/off stays, that is local.
 *
 * `paired`: the lobby's TV without a host login (./pair.ts) – the picture without buttons, but its
 * sound is the lobby's and the VIP's remote controls it.
 */
const tvRole = embed
  ? null
  : await untilWorks(() => {
      const role = earlyRole ?? fetchRole();
      earlyRole = null;
      return role;
    });
// this TV's lobby is gone (e.g. the server restarted): the next host
if (tvRole?.lost) await goTo('/tv');
const paired = !!tvRole?.paired;
if (paired) document.body.classList.add('paired');
// a phone shows the read-only picture even for the lobby's VIP: its remote is the lobby page (/<CODE>)
const viewer = embed || (!paired && (!tvRole?.host || isPhone()));
if (viewer || paired) document.body.classList.add('viewer');

// the TV view needs the lobby code entered on this device (like a phone, without a profile)
if (viewer && state.code) {
  const me = (await fetch('/api/me')
    .then((r) => r.json())
    .catch(() => null)) as { authed?: boolean; room?: string } | null;
  if (!me?.authed || me.room !== state.code) {
    const r = await fetch('/api/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: state.code }),
    }).catch(() => null);
    if (!r?.ok) {
      state.closed = true;
      // an old link (no such lobby, or closed by now) or a locked lobby: the start page, and nothing below runs
      if (!embed) {
        const why = await r?.json().catch(() => null);
        location.replace(why?.error === 'lobby_locked' ? '/?locked' : '/');
        await new Promise(() => {});
      }
    }
  }
}

// a TV refreshes by itself after an update of the server, once no game runs
if (!embed) refreshAlone(state.closed);

const ws = connect<ServerToHost, HostToServer>(onMessage, {
  path: viewer ? '/ws/tv' : '/ws/host',
  staleMs: paired ? 15_000 : 0,
  query: () => (state.code ? `room=${state.code}` : ''),
  onOpen: () => {
    state.connected = true;
    if (paired) tvStatus(null);
    musicReported = '';
    syncStale = true;
    reportMusic(true);
  },
  onClose: () => {
    if (paired) tvStatus(t('pair.offline'));
    else if (state.connected) toast(t('common.reconnecting'), { cls: 'err', ms: 2000 });
    state.connected = false;
  },
  onFinal: (code) => {
    // the lobby closed: ready for the next host
    if (paired) return void goTo('/tv');
    if (!embed) refreshAlone(true);
    if (viewer) return showClosed();
    // the host login expired (or the VIP status was removed): log in again on the start page
    if (code === 4401) return location.replace('/?host');
    if (code === 4403) return showForeign();
    showClosed();
  },
});

/** The lobby belongs to another VIP. */
function showForeign() {
  state.closed = true;
  current.inst?.destroy?.();
  current = { key: 'closed', inst: {} };
  clear(app).append(
    h(
      'div.screen.center-screen.closed-screen',
      wordmark('logo'),
      h('h2', t('lobby.notYours')),
      h(
        'button.btn.big.yellow',
        {
          onclick: () => {
            location.href = '/?host';
          },
        },
        emojiImg('🎉', 28),
        t('lobby.openNew'),
      ),
    ),
  );
}

/** The lobby was closed (here or from a VIP phone): offer a new one. */
function showClosed() {
  state.closed = true;
  current.inst?.destroy?.();
  current = { key: 'closed', inst: {} };
  audio.fadeOutMusic(0.5);
  clear(app).append(
    h(
      'div.screen.center-screen.closed-screen',
      wordmark('logo'),
      h('h2', t('lobby.closed')),
      embed
        ? null
        : viewer
          ? h(
              'a.btn.big.yellow.viewer-exit',
              { href: '/' },
              emojiImg('📱', 28),
              t('viewer.toStart'),
            )
          : h(
              'button.btn.big.yellow',
              {
                onclick: () => {
                  location.href = '/?host';
                },
              },
              emojiImg('🎉', 28),
              t('lobby.openNew'),
            ),
    ),
  );
}

// ------------------------------------------------------------- heartbeat
// The server closes a lobby that hears nothing from its TV for HOST_TIMEOUT (no AI moderator
// tokens for forgotten lobbies). The beat comes from every(): it keeps its pace in a background tab.
const HEARTBEAT_MS = 5_000;
function heartbeat() {
  if (!viewer && state.connected && !state.closed) ws.send({ t: 'hb' });
}
every(HEARTBEAT_MS, heartbeat);
document.addEventListener('visibilitychange', heartbeat);

/** API handed to screens and game modules */
const api: HostApi = {
  // the TV view sends nothing (the server would drop it anyway) – but Kritzeln needs its canvas,
  // the speaker tells Song Quiz that the clip is on, and the lobby's settings step asks what the
  // settings are
  send: (msg) => {
    if (!viewer || hasControl() || msg.t === 'settings') ws.send(msg);
  },
  game: (msg) => {
    const { a } = msg as { a?: string };
    if (!viewer || a === 'sync' || (isSpeaker() && a === 'playing')) ws.send({ t: 'game', ...msg });
  },
  player: (pid) =>
    state.players.get(pid) || teamPlayer(pid, state.room?.teams) || unknownPlayer(pid),
  players: () => [...state.players.values()],
  room: () => state.room,
  audio,
  get speaker() {
    return !viewer || isSpeaker();
  },
  t,
  fmt,
  points,
  h,
  serverNow,
  avatarEl,
  faceEl,
  emojiImg,
  rawEmojiImg,
  iconText,
  gameIcon,
  crownEl,
  chipStack,
};

// ------------------------------------------------------------- top bar

// one 🔊 button: a popover with the playing track (⏮ ⏭), a music and a sound effect slider and the
// genres of the menu music
const sound = soundButton(audio, {
  buttonClass: 'btn.ghost.icon',
  track: true,
  skip: true,
  genres: () => true,
  onChange: () => reportMusic(),
});

// the VIP remotes show the volume of music and effects, the phones and PCs with sound on play the track
// along (from where it is here): tell the server (debounced – the slider fires often)
let musicReported = '';
let musicReportTimer: ReturnType<typeof setTimeout> | null = null;
/** where the music is, as told last: volume changes alone don't move it */
let musicSync: MusicSync | null = null;
let syncStale = true;
function reportMusic(now = false) {
  if (viewer && !isSpeaker()) return;
  if (musicReportTimer) {
    // a new track doesn't wait for the slider
    if (!now) return;
    clearTimeout(musicReportTimer);
  }
  musicReportTimer = setTimeout(
    () => {
      musicReportTimer = null;
      const p = syncStale ? audio.position : null;
      if (syncStale)
        musicSync = p && {
          track: p.track,
          variant: p.variant,
          pos: p.pos,
          at: Math.round(serverNow()),
          intensity: p.intensity,
          ...(p.fade ? { fade: p.fade } : {}),
        };
      syncStale = false;
      const music = {
        ...chipSound(audio, 'music').state(),
        track: audio.currentTrack,
        genres: [...audio.genres],
        // before a key press unlocked the TV's sound nothing plays here – the phones still can
        play: audio.currentTrack ?? audio.wanted,
        ended: audio.trackEnded,
        sync: musicSync,
      };
      const sfx = chipSound(audio, 'sfx').state();
      const s = JSON.stringify([music, sfx]);
      if (s === musicReported) return;
      musicReported = s;
      ws.send({ t: 'audio', music, sfx });
    },
    now ? 0 : 150,
  );
}
audio.onTrackChange(() => {
  syncStale = true;
  reportMusic(true);
});
// tempo and suspense, or the music fades out (a countdown changes the intensity with every frame:
// only a step one can hear is news)
audio.onMoodChange(() => {
  const p = audio.position;
  if (!p || (!p.fade && Math.abs(p.intensity - (musicSync?.intensity ?? 0)) < 0.05)) return;
  syncStale = true;
  reportMusic(!!p.fade);
});
// again now and then: the clocks settle after connecting, the devices drift apart (the phones seek
// only when they are more than a moment apart)
const resync = () => {
  if (!audio.position) return;
  syncStale = true;
  reportMusic();
};
setTimeout(resync, 3_000);
setInterval(resync, 15_000);
// a game or the remote can change the volume too (Song Quiz turns muted music back on)
audio.onVolumeChange(() => reportMusic());
reportMusic();
// the phones with sound on play the TV's sound effects too (a viewer's TV passes on nothing,
// except the speaker)
audio.relaySfx(RELAYED_SOUNDS, (name, args) => {
  if (!viewer || isSpeaker()) ws.send({ t: 'sfx', name: name as SfxMsg['name'], args });
});
if (frame) {
  const onRoles = () => {
    document.body.classList.toggle('control', hasControl());
    // the room forgot the music of the TV that went
    musicReported = '';
    syncStale = true;
    reportMusic(true);
  };
  onRoles();
  new MutationObserver(onRoles).observe(frame, {
    attributeFilter: ['data-speaker', 'data-control'],
  }); // `data-pc`: the picture beside a PC's own layout – see-through, so the page's grid goes on
  // behind it instead of a scaled-down second grid with smaller squares
  const onPc = () => document.body.classList.toggle('see-through', frame.hasAttribute('data-pc'));
  onPc();
  new MutationObserver(onPc).observe(frame, { attributeFilter: ['data-pc'] });
}
const topbar = createTopbar({
  send: (cmd) => ws.send({ t: cmd }),
  sound: sound.el,
});
// 🎮 play too: in front, where a PC that plays has its 📺 (only host again)
if (!viewer && !paired) topbar.setLead([playBtn()]);
// the read-only view: a 📺 badge instead of the game buttons (the player page that embeds it has
// its own bar, see client/js/player/main.ts)
if (viewer) topbar.setLead([h('span.chip.viewer-chip', emojiImg('📺', 18), t('viewer.badge'))]);
if (!embed) {
  document.body.append(topbar.el);
  publishTopbar(topbar.el);
} else {
  // no bar of its own: nothing to keep clear of – unless the page around it says so (a PC's top
  // bar hovering over the picture, tvview.ts)
  // (which it may have done already, while the translations loaded)
  const root = document.documentElement.style;
  for (const v of ['--topbar-w', '--topbar-h'])
    if (!root.getPropertyValue(v)) root.setProperty(v, '0px');
}

/**
 * 🎮 Mitspielen: this screen plays too – the VIP's own lobby page (/<CODE>) in its PC layout, the
 * host screen in it. Yellow and without text like its way back (📺 on the player page).
 */
function playBtn() {
  return h(
    'button.btn.yellow.icon.play-here',
    {
      onclick: () => state.code && void playAsVip(state.code),
      title: t('host.playHint'),
      'aria-label': t('host.playHere'),
    },
    emojiImg('🎮', 28),
  );
}

// ------------------------------------------------------------- screens

let current: { key: string | null; inst: HostScreen | null } = { key: null, inst: null };
const gameModules = new Map<string, Promise<HostModule>>();

async function loadGame(id: string): Promise<HostModule> {
  if (!gameModules.has(id)) gameModules.set(id, import(`/games/${id}/host.js`));
  return gameModules.get(id)!;
}

function mountScreen(key: string, factory: (el: HTMLElement) => HostScreen): HostScreen {
  if (current.key === key && current.inst) return current.inst;
  current.inst?.destroy?.();
  // every screen starts calm: no leftover suspense from the game before
  audio.setIntensity(0);
  clear(app);
  const el = h('div.screen');
  app.append(el);
  const inst = factory(el);
  current = { key, inst };
  return inst;
}

let renderSeq = 0;
async function render() {
  const seq = ++renderSeq;
  if (state.closed) return;
  const room = state.room;
  if (!room) return;
  const paused = room.phase === 'game' && room.paused;
  if (!viewer && !paired)
    topbar.update({ phase: room.phase, paused: room.paused, pausable: room.pausable });

  if (room.phase === 'lobby' || !state.view) {
    if (room.phase === 'lobby') {
      mountScreen('lobby', (el) => mountLobby(el, api)).update?.(room);
      audio.playMusic('menu');
    } else {
      mountScreen('loading', (el) => {
        el.classList.add('center-screen');
        el.append(h('h2.blink', t('common.loading')));
        return {};
      });
    }
    return;
  }
  // paused: the game screen goes away (its countdowns and sounds stop) and comes back fresh
  if (paused) {
    mountScreen('paused', (el) => {
      el.classList.add('center-screen', 'paused-screen');
      el.append(
        emojiImg('☕', 120),
        h('h1', t('game.paused')),
        h('div.muted', t('game.pausedHint')),
      );
      return {};
    });
    return;
  }
  const v = state.view;
  if (v.screen === 'game') {
    // (a paired TV whose game didn't load – the connection was gone: the page again, after a moment)
    const load = loadGame(v.game);
    const mod = await (paired
      ? load.catch(() => sleep(3_000).then(() => goTo(location.href)))
      : load);
    if (seq !== renderSeq) return;
    mountScreen(`game:${v.game}`, (el) => mod.mount(el, api)).update?.(v.data);
  } else if (v.screen === 'podium') {
    // (the party's own podium follows the last game's)
    mountScreen(v.party ? 'podium:party' : 'podium', (el) => mountPodium(el, api, v));
  } else if (v.screen === 'party') {
    mountScreen('party', (el) => mountParty(el, api)).update?.(room);
    audio.playMusic('menu');
  } else if (v.screen === 'stats') {
    mountScreen('stats', (el) => mountStats(el, api, v));
  } else {
    mountScreen('loading', (el) => {
      el.classList.add('center-screen');
      el.append(h('h2.blink', t('common.loading')));
      return {};
    });
  }
}

// Browsers only allow audio after a user gesture: where it can't start by itself, the first key press
// or click at any time unlocks sound, and until then a hint says so.
const soundHint = h(
  'button.btn.yellow.small.sound-hint.hidden',
  { onclick: () => audio.unlock() },
  emojiImg('🔇', 20),
  t('remote.pressForSound'),
);
document.body.append(soundHint);
// (the TV picture on the player page has the page's sound: the page unlocks it, no hint there)
if (!embed) {
  // the TV's sound needs no fast answer to a tap: larger buffers keep a slow TV box smooth
  audio.latency = 'playback';
  const showHint = () => soundHint.classList.toggle('hidden', audio.ready);
  const unlockAudio = () => {
    audio.unlock();
    setTimeout(showHint, 50);
  };
  onGesture(unlockAudio);
  // opened by a click on our pages (HOSTEN, 📺): the sound may start right away
  void audio.autostart().then(showHint);
}

// ------------------------------------------------------------- messages

// the AI moderator (only talks when the server has an API key and the VIP switched it on)
const moderator = createModerator({
  enabled: () => !!state.room?.moderator?.prefs.on,
  subtitles: () => state.room?.moderator?.prefs.subtitles !== false,
});

// (the TV picture on a player's page: the page counts)
const resumeCount = embed ? null : createResumeCount({ beep: () => audio.tick() });

const introFaces = readyFaces((pid) => state.players.get(pid));

function onMessage(m: ServerToHost) {
  switch (m.t) {
    case 'room':
      // the address bar shows the lobby code
      if (m.code && m.code !== state.code) {
        state.code = m.code;
        history.replaceState(null, '', `/tv/${m.code}`);
      }
      // the VIP of this device took the lobby over: this screen becomes the host screen
      if (viewer && m.hostable && !isPhone() && !embed) return location.reload();
      state.room = m;
      if (!embed) refreshAlone(m.phase === 'lobby');
      // the selected game loads while the lobby fills up
      if (m.phase === 'lobby' && m.selectedGame)
        preloadGame(m.selectedGame, gameModules, (id) => import(`/games/${id}/host.js`));
      // somebody changed their look (e.g. new hat mid-game): repaint their avatars in place
      refreshChangedPlayers(state.players, m.players);
      state.players = new Map(m.players.map((p) => [p.id, p]));
      state.emotes = new Map((m.emotes || []).map((e) => [e.id, e]));
      if (m.phase === 'lobby') state.view = null;
      resumeCount?.update(m.resumeAt);
      render();
      break;
    case 'view':
      state.view = m.view;
      render();
      break;
    // "Bereit" on a game's intro: who is ready (in a corner, over every game's intro)
    case 'introReady':
      if (!introFaces.el.isConnected) document.body.append(introFaces.el);
      introFaces.update(m.state);
      break;
    case 'settings':
      current.inst?.onSettings?.(m);
      break;
    case 'settingsChanged':
      current.inst?.onSettingsChanged?.(m.gameId);
      break;
    case 'emote':
      spawnEmote(m);
      break;
    case 'joined':
      audio.join();
      break;
    case 'achievement':
      showAchievement(m);
      break;
    case 'gameEvent':
      current.inst?.onEvent?.(m.data, m.now);
      break;
    case 'remote':
      // the VIP's remote controls the TV's sound – a TV view keeps its own settings
      if (viewer) break;
      if (m.cmd === 'music' || m.cmd === 'sfx') chipSound(audio, m.cmd).toggle();
      else if (m.cmd === 'musicVol') chipSound(audio, 'music').setVolume(m.vol);
      else if (m.cmd === 'sfxVol') chipSound(audio, 'sfx').setVolume(m.vol);
      else if (m.cmd === 'genre') audio.setGenre(m.genre, m.on);
      break;
    case 'mod':
      moderator.say(m);
      break;
    case 'error':
      toast(t(m.key, m.params || {}), { cls: 'err', icon: emojiImg('⚠️', 28) });
      break;
    default:
  }
}

// ---------------------------------------------------------------- emotes

const emotePops = createEmotePops({
  layer: document.getElementById('emote-layer')!,
  screens: () => [current.inst],
});

function spawnEmote({ id, pid }: { id: string; pid: string }) {
  const e = state.emotes.get(id);
  if (!e) return;
  // a PC plays a game in its own PC layout: this host screen is hidden in its page – the page
  // shows the emote (window.psEmote, tvview.ts), the sound stays here like the game's
  const pc = window.parent !== window ? window.parent.psEmote : null;
  if (pc?.on()) {
    if (pc.show(pid, e)) audio.pop();
    return;
  }
  // the game shows it itself (e.g. over the player's head)
  if (current.inst?.onEmote?.(pid, e)) {
    audio.pop();
    return;
  }
  // no free room on the screen right now
  if (!emotePops.show(e)) return;
  audio.pop();
  // the sender's avatar acts the emotion out – if the screen shows it and doesn't opt out
  // (a game module can return `reactions: false` from mount())
  if (e.emotion && current.inst?.reactions !== false) reactAvatars(pid, e.emotion);
}

// ---------------------------------------------------------- achievements

const achLayer = document.getElementById('ach-layer')!;
function showAchievement({ pid, ach }: AchievementMsg) {
  const p = api.player(pid || '');
  const el = h(
    'div.ach-toast.panel',
    faceEl(p, 44, '', 'idle', { react: false }),
    emojiImg(ach.icon, 44),
    h('div', h('div.ach-name', ach.name), h('div.who', `${p.name}${ach.first ? '' : ' (×)'}`)),
  );
  achLayer.append(el);
  audio.achievement();
  setTimeout(() => el.classList.add('out'), 4200);
  setTimeout(() => el.remove(), 4700);
  while (achLayer.childElementCount > 5) achLayer.firstChild?.remove();
}

render();

// the embedded view of a lobby that is gone (last: showClosed needs everything above)
if (state.closed) showClosed();
