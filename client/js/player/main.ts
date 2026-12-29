import '../common/old-browsers.js';
import { createElement, type ComponentChildren } from 'preact';
import { claimLayout, hasLayout, onLayoutChange } from '../common/page-layout.js';
import { achievementToast } from '../common/achievement-toast.js';
import { pairPanel, phoneReady } from '../common/phone-pair.js';
import { createEmoteButtons, numpadEmote } from '../common/emote-buttons.js';
import { createEmoteFloat } from '../common/emote-float.js';
import { createEmotePops } from '../common/emote-pop.js';
import { h, clear, toast, wheelScrollsX, type Child, sleep } from '../common/dom.js';
import { loadI18n, t, fmt, points } from '../common/i18n.js';
import { loadEmojiFont } from '../common/emoji-font.js';
import { connect, serverNow } from '../common/ws.js';
import {
  avatarEl,
  faceEl,
  emojiImg,
  iconImg,
  rawEmojiImg,
  iconText,
  gameIcon,
  emoteImg,
  refreshChangedPlayers,
  reactAvatars,
} from '../common/pixel.js';
import { pickSelfie, selfieEditor } from './editor.js';
import { createFab } from './fab.js';
import { createRemote } from './remote.js';
import { ownKeysSection } from './keys.js';
import { fetchCharacter, giveCharacter } from './transfer.js';
import { createResumeCount } from '../common/resume-count.js';
import { createReporter } from './report.js';
import { createSaySheet } from './say.js';
import { createArcade } from './arcade/index.js';
import { scanQrCode } from './qrscan.js';
import { motionState, onMotionChange, probeMotion, requestMotion } from '../common/motion.js';
import { keepScreenOn } from '../common/wakelock.js';
import { playAsVip } from '../common/hosting.js';
import { isBigScreen, isPhone, WIDE_QUERY } from '../common/device.js';
import { createTvView } from '../common/tvview.js';
import { typing } from '../ui/keys.js';
import { trackAppHeight } from '../common/app-height.js';
import { createAttention } from '../common/attention.js';
import { attentionBuzz } from '../common/attention-fallback.js';
import { angleFaces, emotionFaces, saveSelfie } from './faces.js';
import { createPages } from './page.js';
import { GROUP_ICON, GROUPS, Shop } from './shop.js';
import { Achievements, byGame, unlockedOf } from './achievements.js';
import {
  unknownPlayer,
  type ApiCall,
  type GameScreen,
  type PlayerApi,
  type PlayerModule,
} from '../common/api.js';
import type { Connection } from '../common/ws.js';
import type {
  AchievementInfo,
  Emote,
  PlayerRoomMsg,
  MusicSync,
  PlayerToServer,
  PlayerView,
  ProfileDetails,
  PublicProfile,
  ServerToPlayer,
  StatLine,
  IntroReady,
} from '/shared/protocol.js';
import { RELAYED_SOUNDS } from '/shared/protocol.js';
import type { AccountsMode } from '/shared/protocol.js';
import type { FaceFit } from '/shared/items.js';
import { accountBanner, accountSection, loginScreen, resetScreen } from './account.js';
import { tvIcon, wordmark } from '../common/brand.js';
import { betaBadge } from '../common/ui.js';
import { createTopbar, publishTopbar } from '../common/topbar.js';
import { preloadGame } from '../common/assets.js';
import { audio } from '../common/audio.js';
import { onGesture } from '../common/audio-wake.js';
import { soundButton } from '../common/sound-panel.js';
import { dismissOutside } from '../common/popover.js';
import { cameBack, closeOnBack, onBack, setAddress } from '../common/back.js';
import { readyButton } from '../common/intro-ready.js';

await Promise.all([loadI18n(), loadEmojiFont()]);
// the phone is the controller: its screen should not go dark during a game
keepScreenOn();
// header, screen and emote bar exactly fill the window (100dvh alone can be too tall on load)
trackAppHeight();

const app = document.getElementById('app')!;
const state = {
  me: null as PublicProfile | null,
  emotes: [] as Emote[],
  palette: [] as string[],
  /** accounts on this server, and how a forgotten password is reset */
  accounts: 'off' as AccountsMode,
  room: null as PlayerRoomMsg | null,
  view: null as PlayerView | null,
  ws: null as Connection<PlayerToServer> | null,
  /** the lobby code (also the address: /ABCDE) */
  code: null as string | null,
  /** the profile editor is open (game updates don't close it) */
  editing: false,
  /** taken out of the lobby for being idle */
  idle: false,
  /** gold, stats & achievements for the lobby screen (loaded when the lobby shows up) */
  details: null as ProfileDetails | null,
};

const vibrate = (p: number | number[]) => {
  try {
    navigator.vibrate?.(p);
  } catch {
    /* ignore */
  }
};

const call: ApiCall = async (method, url, body, raw = false) => {
  const headers: Record<string, string> = {};
  const opts: RequestInit = { method, headers };
  if (body !== undefined) {
    if (raw) {
      opts.body = body as Blob;
      headers['Content-Type'] = (body as Blob).type || 'application/octet-stream';
    } else {
      opts.body = JSON.stringify(body);
      headers['Content-Type'] = 'application/json';
    }
  }
  const res = await fetch(url, opts);
  let data = {};
  try {
    data = await res.json();
  } catch {
    /* empty */
  }
  return { ok: res.ok, status: res.status, ...data };
};

// =================================================================== layout

/** An achievement toast (from the server or from the arcade). */
function showAchievement(ach: AchievementInfo) {
  vibrate([60, 40, 60]);
  achievementToast(ach);
}

const header = h('header.p-header');
/** the TV picture: next to the controls on wide screens, behind 📺 in the owner's remote on phones */
// (a click in it unlocks this page's sound: the picture plays on this page's engine)
const tvView = createTvView({
  onInput: (e) => {
    unlockSound();
    if (e.type === 'keydown') emoteKey(e as KeyboardEvent);
  },
});
const main = h('main.p-main');
/**
 * "Bereit!" on a game's intro: under the screen – over the TV picture when a PC shows nothing else
 * (pc-watch: PlayerIntro with nothing to press)
 */
const ready = readyButton({
  me: () => state.me?.id ?? null,
  send: () => {
    vibrate(10);
    state.ws?.send({ t: 'ready' });
  },
});
let readyState: IntroReady | null = null;
function placeReady() {
  const float = document.body.classList.contains('pc') && hasLayout('watch');
  const parent = float ? document.body : main;
  if (ready.el.parentNode !== parent || ready.el.nextSibling) parent.append(ready.el);
  ready.update(readyState);
}
/** the emote bar: a grip (tap or pull up: the emote panel) over the row of emotes */
const emoteRow = h('div.emote-row');
// a mouse wheel scrolls the row sideways (a PC shows every emote in one row)
emoteRow.addEventListener(
  'wheel',
  (ev) => {
    if (
      Math.abs(ev.deltaY) <= Math.abs(ev.deltaX) ||
      getComputedStyle(emoteRow).flexDirection !== 'row'
    )
      return;
    emoteRow.scrollLeft += ev.deltaY;
    ev.preventDefault();
  },
  { passive: false },
);
const emoteBar = h(
  'nav.emote-bar.hidden',
  h(
    'button.emote-grip',
    {
      type: 'button',
      'aria-label': t('player.emotePanel.open'),
      onclick: () => openEmotePanel(),
    },
    h('span.emote-grip-bar'),
  ),
  emoteRow,
);
// PCs: the mouse wheel turns the pages of the emote bar
wheelScrollsX(emoteRow, { page: true });
app.append(header, main, emoteBar);
// what the shown screen asks for (its kit parts do: WideFrame, PlayerIntro, screen() below)
onLayoutChange(() => {
  // a touch pad came or went: with it the page is the phone's
  if (pcOn() !== pcWanted()) updateLayout();
  tvView.setNative(hasLayout('whole'));
  document.body.classList.toggle('pc-watch', hasLayout('watch'));
  placeReady();
});

// 🕹️ minigames for waiting times
const arcade = createArcade({
  call,
  onAchievement: showAchievement,
  vibrate,
  // a run paused by "To the game" waits behind 🕹️: the button shows a ⏸
  onPaused: (on) =>
    document.querySelectorAll('.arcade-btn').forEach((b) => b.classList.toggle('paused', on)),
});
// the shop and the achievements: pages on top of the profile
const pages = createPages({
  vibrate,
  toGame: () => document.querySelector('.profile-sheet')?.remove(),
});
// 🔊 the TV's music and sound effects on the phone too – for a group away from the TV (Besiedeln
// can be played without one). Off until the player turns it on; kept apart from the TV's settings.
// A PC is one screen, hosting or playing: the TV's settings and the TV's 🔊 (the top bar's), with
// ⏮ ⏭ while it picks the tracks itself (no TV in the lobby)
const SOUND_STORE = isPhone() ? 'pp_phone_' : 'pp_';
audio.storeAs(SOUND_STORE, { muted: true });
// the host screen in this page plays on this engine (it has none of its own)
window.psAudio = (frame) => audio.shareWith(frame, RELAYED_SOUNDS);
const sound = soundButton(
  audio,
  isPhone()
    ? {
        buttonClass: 'btn.ghost.nav-btn',
        track: true,
        genres: () => audio.leads,
        note: t('sound.phoneNote'),
      }
    : {
        buttonClass: 'btn.ghost.icon',
        track: true,
        skip: true,
        canSkip: () => !!state.room && !state.room.tv,
        genres: () => audio.leads,
      },
);
const remote = createRemote({
  send: (m) => state.ws?.send(m),
  room: () => state.room,
  me: () => state.me?.id ?? null,
  tv: tvView,
});
/** the owner's phone: the remote floats over the screen (the header is the same for everybody) */
const remoteFab = createFab({
  cls: 'remote-fab',
  icon: iconImg('remote', 36),
  label: t('remote.title'),
  area: main,
  storageKey: 'pp_remote_fab',
  onClick: () => remote.open(),
});
// 🎙️ pay the AI moderator to say something (only when the server and the host have one)
const saySheet = createSaySheet({
  send: (m) => state.ws?.send(m),
  price: () => state.room?.say?.price ?? null,
  loadGold: async () => {
    await loadDetails();
    return state.details?.gold ?? null;
  },
  onGold: (gold) => {
    if (state.details) state.details.gold = gold;
    showLobbyInfo();
  },
  vibrate,
});
// 🚩 for the lobby's VIP: problem reports as prefilled GitHub issues (the screen goes into the report)
const reporter = createReporter({
  send: (m) => state.ws?.send({ t: 'vip', cmd: m }),
  screen: () => {
    const v = state.view;
    if (state.editing) return 'Profil-Editor';
    if (!v) return 'Verbinden';
    if (v.screen !== 'game') return v.screen;
    const d = v.data as { screen?: string } | null;
    return `${v.game}/${d?.screen ?? '?'}${v.audience ? ' (Zuschauer)' : ''}`;
  },
});

// ------------------------------------------------------------------ a PC plays
// No phone UI on a PC or a tablet (from 900×600, isBigScreen): in a lobby the page is the host screen (the TV lobby, with the owner's
// buttons), in a game the TV picture with my game column – or the game's own PC layout
// (WideFrame). Above it hover the host screen's top bar (createTopbar: my icons in front of its
// buttons) and the floating emotes (createEmoteFloat). Games only lay out their gameplay; nothing
// of this is theirs.

/** the page is in its PC layout (a lobby on a big screen): body.pc */
const pcOn = () => document.body.classList.contains('pc');
/** … and whether it should be: not under a touch pad, which fills the screen */
const pcWanted = () => !!state.me && !!state.code && isBigScreen() && !hasLayout('pad');
// the host screen in this page has the team columns: a click there picks my team (tvview.ts)
window.psTeam = {
  on: () => pcOn(),
  pick: (team) => {
    state.ws?.send({ t: 'team', team });
  },
};
/** going to the host screen ("Nur hosten"): the closed connection shows nothing any more */
let leaving = false;

/**
 * the host screen's top bar, hovering in the top right corner: 📱 📺 🕹️ 🚩 profile, then the
 * owner's Pause / Weiter / Beenden (VIP commands), 🔊 last
 */
const pcBar = createTopbar({
  send: (cmd) => state.ws?.send({ t: 'vip', cmd: { t: cmd } }),
  sound: sound.el,
});
pcBar.el.classList.add('hidden');
document.body.append(pcBar.el);
publishTopbar(pcBar.el);
/** 📱 a motion game is selected: the phone that plays it (the pairing QR in a popup) */
const pairBtn = h(
  'button.btn.ghost.icon.pc-pair.hidden',
  {
    onclick: () => showPairPop(pairPop.classList.contains('hidden')),
    'aria-label': t('pc.pair'),
    title: t('pc.pair'),
  },
  emojiImg('📱', 28),
);
const pairPop = h('div.panel.pc-pop.hidden');
document.body.append(pairPop);
// a click anywhere else (the host screen's iframe too) or Escape closes it
const setPairOpen = dismissOutside([pairBtn, pairPop], () => showPairPop(false));
function showPairPop(open: boolean) {
  pairPop.classList.toggle('hidden', !open);
  setPairOpen(open);
  renderPairPop();
}
function renderPairPop() {
  if (pairPop.classList.contains('hidden')) return;
  clear(pairPop).append(state.room?.phone ? phoneReady() : pairPanel());
}

/** the top bar's game buttons and 📱 follow the room */
function renderPcBar() {
  const r = state.room;
  const motion = !!r?.selectedNeeds?.includes('motion');
  pairBtn.classList.toggle('hidden', !motion);
  pairBtn.classList.toggle('yellow', motion && !r?.phone);
  pairBtn.classList.toggle('ghost', !(motion && !r?.phone));
  if (!motion) showPairPop(false);
  renderPairPop();
  // the game buttons only for the lobby's owner (the server takes VIP commands only from it)
  pcBar.update(r?.vip ? { phase: r.phase, paused: r.paused, pausable: !!r.vip.pausable } : null);
}

/** 📺 lit while playing: the owner only hosts again – the host screen, without a profile here */
function hostOnlyBtn() {
  return h(
    'button.btn.yellow.icon.pc-host-only',
    {
      onclick: async () => {
        const code = state.code;
        if (!code) return;
        leaving = true;
        await call('POST', '/api/profile/release');
        location.replace(`/tv/${code}`);
      },
      'aria-label': t('pc.hostOnly'),
      title: t('pc.hostOnlyHint'),
    },
    emojiImg('📺', 28),
  );
}

function setHeader(withProfile: boolean) {
  header.classList.remove('hidden');
  // just the TV buddy (the wordmark would crowd the buttons)
  const inLobby = withProfile && !!state.me && !!state.code;
  const pc = inLobby && pcWanted();
  document.body.classList.toggle('pc', pc);
  placeReady();
  pcBar.el.classList.toggle('hidden', !pc);
  tvView.setPc(pc);
  tvView.setCode(inLobby ? state.code : null);
  clear(header);
  if (!pc) header.append(h('div.p-logo', tvIcon(t('app.name'))));
  // the remote: only on the phone of the VIP who opened the lobby (a PC has the host screen's buttons)
  remoteFab.show(inLobby && !pc && !!state.room?.vip);
  syncEmoteFloat();
  // signed out, other profile, idle …: the arcade and the profile's pages close with the profile
  if (!withProfile) {
    arcade.close();
    pages.close();
  }
  if (withProfile && state.me) {
    // 🚩 only on the phone of the VIP who opened the lobby (the server sends it the remote data)
    const hosting = !!state.room?.vip;
    // a PC's icons look like the host screen's buttons next to them
    const look = pc ? 'btn.ghost.icon' : 'btn.ghost.nav-btn';
    // (🔊 is one button for both bars: a tablet turned upright moves it into the header)
    const soundBtn = sound.el.querySelector('.sound-btn');
    soundBtn?.classList.toggle('icon', pc);
    soundBtn?.classList.toggle('nav-btn', !pc);
    const report = hosting
      ? h(
          `button.${look}`,
          {
            onclick: () => reporter.open(),
            'aria-label': t('report.button'),
            title: t('report.button'),
          },
          emojiImg('🚩', 28),
        )
      : null;
    const arcadeBtn = h(
      `button.${look}.arcade-btn${arcade.isPaused() ? '.paused' : ''}`,
      {
        onclick: () => arcade.open(),
        'aria-label': t('arcade.button'),
        title: t('arcade.button'),
      },
      emojiImg('🕹️', 28),
      emojiImg('⏸', 16, 'arcade-badge'),
    );
    const sayBtn = state.room?.say
      ? h(
          `button.${look}.say-btn`,
          {
            onclick: () => saySheet.open(),
            'aria-label': t('moderator.say.title'),
            title: t('moderator.say.title'),
          },
          emojiImg('🎙️', 28),
        )
      : null;
    const profile = h(
      pc ? 'button.btn.ghost.icon.pc-profile' : 'button.profile-btn',
      {
        onclick: () => openProfileSheet(),
        'aria-label': t('player.stats'),
        title: t('player.stats'),
      },
      faceEl(state.me, pc ? 28 : 40),
    );
    // a PC: my icons in front of the host screen's buttons – 📱 📺 (only hosting) 🕹️ 🚩 profile,
    // then the owner's Pause / Weiter / Beenden, 🔊 last. The host screen has the rest of the
    // VIP's buttons (no remote).
    if (pc) {
      renderPcBar();
      pcBar.setLead([pairBtn, hosting ? hostOnlyBtn() : null, arcadeBtn, sayBtn, report, profile]);
      pcBar.el.append(sound.el);
    } else header.append(h('div.row', report, sound.el, sayBtn, arcadeBtn, profile));
  }
}
/** The PC layout comes or goes. */
function updateLayout() {
  if (header.classList.contains('hidden') || state.idle || !state.ws) return;
  setHeader(!!state.me);
  if (state.view?.screen === 'lobby') renderView();
}
// a window made narrower or wider, a tablet turned
matchMedia(WIDE_QUERY).addEventListener('change', updateLayout);

/** The start page and the screens it opens (JOIN, HOST, DEMO) are full screen: no header bar. */
function hideHeader() {
  setHeader(false);
  header.classList.add('hidden');
}

let releaseWatch: (() => void) | null = null;
function screen(...children: Node[]) {
  releaseWatch?.();
  releaseWatch = null;
  // the lobby's host screen fills a PC's page only while it is shown (renderView)
  document.body.classList.remove('pc-solo');
  clear(main).append(...children);
  main.scrollTop = 0;
  placeReady();
}
/** A screen with nothing to do but watch: a PC shows only the host screen. */
function watchScreen(...children: Node[]) {
  screen(...children);
  releaseWatch = claimLayout('watch');
}

// ===================================================================== boot

/** `back`: the back gesture led here – never to the start page while this phone's lobby is open. */
async function boot(code: string | null = null, back = false): Promise<void> {
  // the lobby code comes from the code entry, the address (/ABCDE, e.g. from the QR code) or ?k=ABCDE
  const params = new URLSearchParams(location.search);
  // the window of another server's page: one of this phone's characters goes there
  if (location.pathname === '/transfer') {
    hideHeader();
    emoteBar.classList.add('hidden');
    const pinField = () => pinInput('current-password');
    return giveCharacter({ call, show: screen, pinField, pinError });
  }
  const k =
    (
      code ||
      location.pathname.match(/^\/([A-Za-z]{5})$/)?.[1] ||
      params.get('k') ||
      ''
    ).toUpperCase() || null;
  // the link of a mail for a forgotten password (server/accounts.ts)
  const reset = location.hash.match(/^#reset=([\w-]+)$/)?.[1];
  if (reset) {
    hideHeader();
    emoteBar.classList.add('hidden');
    // (used up once: not in the address any more)
    setAddress('/');
    return screen(resetScreen({ call, token: reset, done: () => showLanding() }));
  }
  // /?host: straight to the host login (a host screen whose login expired sends us here)
  if (!k && params.has('host')) {
    setAddress('/');
    return showHostLogin();
  }
  // /?closed: the lobby this phone was in has closed (startPlaying sends us here)
  if (!k && params.has('closed')) {
    setAddress('/');
    toast(t('player.lobbyClosed'));
  }
  // /?locked: the TV view of a locked lobby (js/host/main.ts)
  if (!k && params.has('locked')) {
    setAddress('/');
    toast(t('player.lobbyLocked'), { cls: 'err' });
  }
  let me = await call('GET', '/api/me');
  repoUrl = me.repoUrl ?? '';
  let codeError: string | null = null;
  if (k && (!me.authed || me.room !== k)) {
    const r = await call('POST', '/api/auth', { code: k, pair: params.get('pair') });
    // (waits for its host as long as it takes: boot is done)
    if (r.error === 'reserved') return void showReserved(k);
    if (r.ok) me = await call('GET', '/api/me');
    else codeError = r.error || null;
  }
  if (!me.authed || (k && me.room !== k)) {
    // the code didn't work (wrong, lobby closed, too many tries): the code entry, not the start page
    setAddress('/');
    return k ? showCodeEntry(codeError, codeError === 'bad_code' ? '' : k) : showLanding();
  }
  // the start page offers HOST / JOIN – also to a phone that is still in a lobby
  if (!k) return back && me.room ? boot(me.room) : showLanding(me.room);
  // the address bar shows the lobby
  state.code = me.room;
  setAddress(`/${me.room}`);
  state.emotes = me.emotes || [];
  state.palette = me.palette || [];
  state.accounts = me.accounts ?? 'off';
  // a PC's one-time link (📱 connect phone): this phone takes its profile
  const pair = params.get('pair');
  if (pair) {
    const r = await call('POST', '/api/profile/pair/claim', { token: pair });
    if (r.ok) me.profile = r.profile;
    else toast(t('player.pair.expired'), { cls: 'err' });
  }
  if (!me.profile) return showProfilePicker();
  state.me = me.profile;
  startPlaying();
}

// ================================================================ start page

/** The project page (REPORT_URL) from /api/me; null until it is known, '' when there is none. */
let repoUrl: string | null = null;

/** The start page: HOST (a VIP opens a lobby for the TV) or JOIN (enter a lobby code), a DEMO
 *  and – last – a link to the code on GitHub. */
function showLanding(room: string | null = null) {
  hideHeader();
  emoteBar.classList.add('hidden');
  setAddress('/');
  const join = () => {
    // still in an open lobby: straight back into it
    if (room) {
      setAddress(`/${room}`);
      return boot();
    }
    showCodeEntry();
  };
  // equal options; a line below JOIN only when still in a lobby
  const option = (
    cls: string,
    icon: string,
    label: string,
    hint: string | null,
    onclick: () => void,
  ) =>
    h(
      'div.landing-opt',
      h(
        `button.btn.block.big.landing-btn.${cls}`,
        { onclick },
        emojiImg(icon, 28),
        h('span', label),
      ),
      hint ? h('div.muted.landing-hint', hint) : null,
    );
  // GITHUB: a link, filled in once the project page is known (none configured: no button)
  const github = h('div.landing-opt');
  screen(
    h(
      'div.p-center.landing-page',
      h('div.landing-head', wordmark('big-logo'), h('div.landing-tagline', t('app.tagline'))),
      h(
        'div.col.landing',
        option(
          'yellow',
          '📱',
          t('landing.join'),
          room ? t('landing.backTo', { code: room }) : null,
          join,
        ),
        option('cyan', '📺', t('landing.host'), null, () => showHostLogin()),
        option('pink', '🎬', t('landing.demo'), null, showDemoPicker),
        github,
      ),
    ),
  );
  const showGithub = (url: string) =>
    github.append(
      h(
        'a.btn.block.big.landing-btn.ghost',
        { href: url, target: '_blank', rel: 'noopener' },
        iconImg('github', 28),
        h('span', t('landing.github')),
      ),
    );
  if (repoUrl) showGithub(repoUrl);
  // reached without boot's /api/me (/?host, then back): ask once
  else if (repoUrl === null)
    void call('GET', '/api/me').then((me) => {
      repoUrl = me.repoUrl ?? '';
      if (repoUrl && github.isConnected) showGithub(repoUrl);
    });
}

// ================================================================ host login

/**
 * HOST: pick your VIP profile – a host login that is still valid needs no PIN. `code`: the lobby
 * opens with the code a TV shows (showReserved).
 */
async function showHostLogin(code?: string) {
  hideHeader();
  emoteBar.classList.add('hidden');
  screen(h('div.muted.blink.center', t('common.loading')));
  const r = await call('GET', '/api/host/vips');
  const vips = (r.vips || []) as PublicProfile[];
  // still logged in (host login or this device's VIP profile): no picker, no PIN – straight on.
  // Another VIP hosts after a profile switch.
  const mine = vips.find((p) => p.id === r.current);
  if (mine) {
    const o = await openLobbyAs(mine, undefined, code);
    if (o.ok) return;
  }
  const list = h('div.profile-list');
  for (const p of vips) {
    const current = p.id === r.current;
    list.append(
      h(
        'button.card.profile-item',
        { onclick: () => (current ? openLobbyAs(p, undefined, code) : showHostPin(p, code)) },
        faceEl(p, 44),
        h('span', p.name),
        current
          ? h('span.chip.host-current', t('host.loggedIn'))
          : h('span.vip-star', { title: 'VIP' }, emojiImg('⭐', 18)),
      ),
    );
  }
  if (!vips.length) list.append(h('div.muted', t('host.noVips')));
  screen(
    h(
      'div.col',
      h('h2', emojiImg('📺', 22), ` ${t('host.title')}`),
      h('div.muted', t('host.hint')),
      list,
      h(
        'button.btn.block.ghost',
        { onclick: () => (code ? boot(code) : showLanding()) },
        t('common.back'),
      ),
    ),
  );
}

/**
 * The code of a TV that waits for its host (/tv, scanned or typed): a VIP who is logged in here opens
 * the lobby at once and has its remote; everybody else waits for one – and is in as soon as it opens.
 */
async function showReserved(code: string): Promise<void> {
  hideHeader();
  emoteBar.classList.add('hidden');
  setAddress(`/${code}`);
  screen(h('div.muted.blink.center', t('common.loading')));
  const { vips, current } = await call('GET', '/api/host/vips');
  const mine = (vips as PublicProfile[] | undefined)?.find((p) => p.id === current);
  if (mine) return void openLobbyAs(mine, undefined, code);
  const page = h(
    'div.p-center',
    wordmark('big-logo'),
    h(
      'div.panel.col',
      h('h2', emojiImg('📺', 22), ` ${t('pair.waitTitle')}`),
      h('div.muted.blink', t('pair.wait', { code })),
      h('button.btn.block.yellow', { onclick: () => showHostLogin(code) }, t('pair.iAmHost')),
    ),
    h('button.btn.block.ghost', { onclick: () => showLanding() }, t('common.back')),
  );
  screen(page);
  while (page.isConnected) {
    await sleep(2_000);
    const r = await call('POST', '/api/auth', { code }).catch(() => null);
    if (!page.isConnected) return;
    if (r?.ok) return boot(code);
    // the TV went (or shows another code)
    if (r?.error === 'bad_code') return showCodeEntry('bad_code');
  }
}

/** Logs in as the VIP (with the PIN, unless the session is still valid) and opens a new lobby (`code`: a waiting TV's). */
async function openLobbyAs(
  p: PublicProfile,
  pin?: string,
  code?: string,
): Promise<{ ok: boolean; error?: string; retry?: number }> {
  const r = await call('POST', '/api/host/login', { id: p.id, pin });
  if (!r.ok) return r;
  // a phone can't use the widescreen host screen: it plays in the lobby with the VIP remote (a TV,
  // laptop or tablet can still show /tv/<CODE> with the VIP's login)
  const l = await newLobby(code);
  if (!l) {
    // somebody was faster, or the TV went: join – or the code entry says so
    if (code) void boot(code);
    return r;
  }
  // (with a TV that shows the lobby this device plays, whatever it is)
  if (isPhone() || code) await playAsVip(l, p.id);
  // a PC hosts on its own screen – 🎮 Mitspielen there plays on this page in its PC layout
  else location.href = `/tv/${l}`;
  return r;
}

/** Opens a new lobby for the logged-in VIP: its code (null: it failed, the player was told). */
async function newLobby(code?: string): Promise<string | null> {
  const l = await call('POST', '/api/host/lobby', code ? { code } : undefined);
  if (l.error === 'gone') return null;
  if (!l.ok) {
    toast(t(l.error === 'too_many_lobbies' ? 'host.tooManyLobbies' : 'errors.generic'), {
      cls: 'err',
    });
    return null;
  }
  return l.code as string;
}

function showHostPin(p: PublicProfile, code?: string) {
  const pin = pinInput('current-password');
  const err = h('div.err');
  const submit = async () => {
    err.textContent = '';
    const r = await openLobbyAs(p, pin.value, code);
    if (!r.ok) {
      err.textContent = pinError(r);
      pin.value = '';
      vibrate(120);
    }
  };
  screen(
    pinForm(
      p.name,
      submit,
      h('h2', emojiImg('📺', 22), ` ${t('host.title')}`),
      h('div.vip-who', faceEl(p, 56), h('b', p.name)),
      h('label.lbl', t('player.pin')),
      pin,
      err,
      h('button.btn.block.yellow', { type: 'submit' }, t('host.open')),
      h(
        'button.btn.block.ghost',
        { type: 'button', onclick: () => showHostLogin(code) },
        t('common.back'),
      ),
    ),
  );
  setTimeout(() => pin.focus(), 100);
}

// ===================================================================== PINs
// The PIN screens are real forms with the player's name as a hidden username, so the browser offers
// to save the PIN as this profile's password (and fills it in next time). The lobby code is never part of
// such a form and has autocomplete off – it must not end up in the password manager.

/** A PIN field: `current-password` to log in, `new-password` when the player picks a new PIN. */
function pinInput(autocomplete: 'current-password' | 'new-password') {
  const el = h('input.input.code-input', {
    type: 'password',
    name: autocomplete === 'new-password' ? 'new-pin' : 'pin',
    inputmode: 'numeric',
    maxlength: '8',
    placeholder: '••••',
    autocomplete,
  });
  el.addEventListener('input', () => {
    el.value = el.value.replace(/\D/g, '');
  });
  return el;
}

/** A form around PIN fields: Enter or the submit button send it, the hidden username names the profile. */
function pinForm(name: string, submit: () => void | Promise<void>, ...children: Child[]) {
  return h(
    'form.col',
    {
      onsubmit: (e) => {
        e.preventDefault();
        submit();
      },
    },
    h('input', {
      type: 'text',
      name: 'username',
      autocomplete: 'username',
      value: name,
      readOnly: true,
      hidden: true,
      tabindex: '-1',
      'aria-hidden': 'true',
    }),
    ...children,
  );
}

/** The message for a refused PIN: wrong, or locked after too many wrong tries. */
function pinError(r: { error?: string; retry?: number }) {
  if (r.error === 'lobby_locked') return t('player.lobbyLocked');
  return r.error === 'locked' || r.error === 'too_many'
    ? t('player.pinLocked', { min: Math.max(1, Math.ceil((r.retry || 60) / 60)) })
    : t('player.badPin');
}

// =============================================================== code entry

/** Why the code didn't let this phone in. */
const codeErrorText = (error?: string) =>
  t(
    error === 'too_many'
      ? 'player.tooMany'
      : error === 'lobby_locked'
        ? 'player.lobbyLocked'
        : 'player.badCode',
  );

function showCodeEntry(error: string | null = null, prefill = '') {
  hideHeader();
  emoteBar.classList.add('hidden');
  // the lobby code is no password: keep it out of password managers (unlike the VIP PIN forms)
  const input = h('input.input.code-input', {
    name: 'lobby-code',
    maxlength: '5',
    autocomplete: 'off',
    'data-1p-ignore': 'true',
    'data-lpignore': 'true',
    autocapitalize: 'characters',
    spellcheck: 'false',
    value: prefill,
    placeholder: '•••••',
  });
  // only takes room once there is a message: the field sits right above JOIN
  const err = h('div.err.code-err', error ? codeErrorText(error) : null);
  const submit = async () => {
    const code = input.value.trim().toUpperCase();
    if (!code) return;
    const r = await call('POST', '/api/auth', { code });
    if (r.error === 'reserved') return showReserved(code);
    if (!r.ok) {
      err.textContent = codeErrorText(r.error);
      input.classList.add('shake');
      vibrate(120);
      setTimeout(() => input.classList.remove('shake'), 400);
      return;
    }
    // straight into the lobby (the address bar is "/" here – boot() without a code would show the start page)
    setAddress(`/${r.room}`);
    boot(r.room);
  };
  input.addEventListener('input', () => {
    input.value = input.value.toUpperCase().replace(/[^A-Z]/g, '');
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') submit();
  });
  screen(
    h(
      'div.p-center',
      wordmark('big-logo'),
      h(
        'div.panel.col',
        h('h2', t('player.enterCode')),
        input,
        err,
        h('button.btn.block.yellow', { onclick: submit }, t('player.join')),
        // or the QR code on the TV: its code goes in as if typed
        h(
          'button.btn.block.cyan',
          {
            onclick: () =>
              scanQrCode((code) => {
                input.value = code;
                submit();
              }),
          },
          emojiImg('📷', 20),
          t('player.scan.title'),
        ),
      ),
      h('button.btn.block.ghost', { onclick: () => showLanding() }, t('common.back')),
    ),
  );
  // on a touch screen focusing would pop up the keyboard and hide the QR scan button: the player
  // picks typing or scanning themselves. With a mouse and keyboard the code can be typed right away.
  if (!matchMedia('(pointer: coarse)').matches) setTimeout(() => input.focus(), 100);
}

// ================================================================= demo mode

/** Demo mode: no room code needed – pick a game and watch four bots play it (max. 60 s). */
async function showDemoPicker() {
  hideHeader();
  emoteBar.classList.add('hidden');
  screen(h('div.muted.blink.center', t('common.loading')));
  const r = await call('GET', '/api/demo');
  const list = h('div.demo-list');
  for (const g of (r.games || []) as DemoGame[]) {
    list.append(
      h(
        'button.card.demo-game',
        { onclick: () => openDemo(g) },
        gameIcon(g.id, 36, g.icon),
        h(
          'div.grow',
          h('div.demo-gname', g.name, betaBadge(g.beta)),
          h('div.muted.demo-gtag', g.tagline),
        ),
      ),
    );
  }
  if (!r.games?.length) list.append(h('div.muted', t('demo.off')));
  screen(
    h(
      'div.col',
      h('h2', emojiImg('🎬', 22), ` ${t('demo.title')}`),
      h('div.muted', t('demo.hint')),
      list,
      h('button.btn.block.ghost', { onclick: () => showLanding() }, t('common.back')),
    ),
  );
}

interface DemoGame {
  id: string;
  icon: string;
  name: string;
  tagline: string;
  beta: boolean;
}

/** The demo runs in an iframe at TV size (1600×900) that is scaled to fit the screen. */
function openDemo(g: DemoGame) {
  const frame = h('iframe.demo-frame', {
    src: `/demo.html?game=${encodeURIComponent(g.id)}`,
    title: g.name,
    allow: 'autoplay',
  });
  const stage = h('div.demo-stage', frame);
  const after = h(
    'div.demo-after.hidden',
    h(
      'button.btn.yellow',
      {
        onclick: () => {
          close();
          openDemo(g);
        },
      },
      emojiImg('🔁', 18),
      t('demo.again'),
    ),
    h('button.btn.cyan', { onclick: () => close() }, emojiImg('🎬', 18), t('demo.other')),
  );
  const overlay = h(
    'div.demo-overlay',
    stage,
    h(
      'button.btn.ghost.small.demo-close',
      { onclick: () => close(), 'aria-label': t('common.close') },
      '✕',
    ),
    after,
    h('div.demo-rotate', t('demo.rotate')),
  );
  const fit = () => {
    const s = Math.min(window.innerWidth / 1600, (window.innerHeight - 8) / 900);
    stage.style.transform = `scale(${s})`;
    stage.style.left = `${(window.innerWidth - 1600 * s) / 2}px`;
    stage.style.top = `${(window.innerHeight - 900 * s) / 2}px`;
  };
  const onMsg = (e: MessageEvent) => {
    if (e.origin === location.origin && e.data?.partyslopDemo === 'end')
      after.classList.remove('hidden');
  };
  function close() {
    window.removeEventListener('resize', fit);
    window.removeEventListener('message', onMsg);
    overlay.remove();
  }
  window.addEventListener('resize', fit);
  window.addEventListener('message', onMsg);
  document.body.append(overlay);
  closeOnBack(overlay, close);
  fit();
}

// ============================================================ profile picker

async function showProfilePicker() {
  setHeader(false);
  emoteBar.classList.add('hidden');
  state.ws?.close();
  state.ws = null;
  screen(h('div.muted.blink.center', t('common.loading')));
  const r = await call('GET', '/api/profiles/free');
  if (r.status === 401) return showCodeEntry();
  const list = h('div.profile-list');
  for (const p of (r.profiles || []) as (PublicProfile & { needsPin?: boolean })[]) {
    list.append(
      h(
        'button.card.profile-item',
        {
          onclick: async () => {
            // a VIP, or a player's own PIN on another phone
            if (p.needsPin) return showPinLogin(p);
            const c = await call('POST', '/api/profile/claim', { id: p.id });
            if (!c.ok) {
              toast(
                t(
                  c.error === 'taken'
                    ? 'player.taken'
                    : c.error === 'vip'
                      ? 'player.vipOnly'
                      : c.error === 'pin' || c.error === 'owned'
                        ? 'player.owned'
                        : c.error === 'lobby_locked'
                          ? 'player.lobbyLocked'
                          : 'errors.generic',
                ),
                { cls: 'err' },
              );
              showProfilePicker();
              return;
            }
            state.me = c.profile;
            startPlaying();
          },
        },
        faceEl(p, 44),
        h('span', p.name),
        p.vip ? h('span.vip-star', { title: 'VIP' }, emojiImg('⭐', 18)) : null,
        p.needsPin && !p.vip
          ? h('span.vip-star', { title: t('player.pin') }, emojiImg('🔑', 18))
          : null,
        p.guest ? h('span.chip', t('player.guest')) : null,
      ),
    );
  }
  // with accounts nobody has to look for theirs in the list: they sign in
  const accounts = state.accounts !== 'off';
  if (!r.profiles?.length && !accounts) list.append(h('div.muted', t('player.noFree')));
  if (r.hidden && !accounts) list.append(h('div.muted.small-hint', t('player.hiddenProfiles')));
  // the VIP can lock new profiles for a lobby (big parties): existing profiles and guests only
  const canCreate = r.newProfiles !== false && !r.locked;
  const col = h(
    'div.col',
    h('h2', t('player.whoAreYou')),
    accounts && !r.locked
      ? null
      : h(
          'div.muted',
          t(
            r.locked
              ? 'player.lockedPick'
              : canCreate
                ? 'player.pickProfile'
                : 'player.newProfilesOff',
          ),
        ),
  );
  // the guest first where strangers come in: a name, and they play
  const guestBtn = [
    h(
      `button.btn.block${accounts ? '.yellow' : '.cyan'}`,
      { onclick: showGuestEntry },
      emojiImg('👤', 18),
      t('player.playAsGuest'),
    ),
    accounts ? null : h('div.muted.small-hint', t('player.guestHint')),
  ];
  if (accounts) {
    if (!r.locked) col.append(...guestBtn.filter((x) => !!x));
    col.append(
      h(
        'button.btn.block.cyan',
        { onclick: () => showLogin() },
        emojiImg('🔑', 18),
        t('player.account.login'),
      ),
    );
  }
  if (canCreate)
    col.append(
      h(
        `button.btn.block${accounts ? '.ghost' : '.yellow'}`,
        { onclick: () => showProfileEditor('create') },
        t('player.newProfile'),
      ),
    );
  if (!r.locked && !accounts) col.append(...guestBtn.filter((x) => !!x));
  col.append(list);
  // the character from the server it played on before
  if (!r.locked)
    col.append(
      transferSection('new', (profile) => {
        state.me = profile;
        startPlaying();
      }),
    );
  // or just watch: the TV picture on this device (read-only, /tv/<CODE>)
  if (state.code)
    col.append(
      h('a.btn.block.ghost', { href: `/tv/${state.code}` }, emojiImg('📺', 18), t('viewer.open')),
      h('div.muted.small-hint', t('viewer.hint')),
    );
  screen(col);
}

/** Why a new or changed profile was refused. */
const profileErrorText = (error?: string) =>
  t(
    error === 'name_taken'
      ? 'player.nameTaken'
      : error === 'name_empty'
        ? 'player.nameEmpty'
        : error === 'new_profiles_off'
          ? 'player.newProfilesOff'
          : error === 'lobby_locked'
            ? 'player.lobbyLocked'
            : 'errors.generic',
  );

/** A guest only says a name and plays; the look can wait (it is changed in the profile). */
function showGuestEntry() {
  const name = h('input.input', {
    maxlength: '16',
    placeholder: t('player.namePlaceholder'),
    'aria-label': t('player.name'),
    autocomplete: 'off',
    enterkeyhint: 'go',
  });
  const err = h('div.err', { role: 'alert' });
  const go = h('button.btn.block.yellow', { type: 'submit' }, t('player.account.go'));
  const submit = async () => {
    if (go.disabled) return;
    err.textContent = '';
    go.disabled = true;
    const color = state.palette[Math.floor(Math.random() * state.palette.length)];
    const body = { name: name.value.trim(), color, guest: true };
    const r = await call('POST', '/api/profiles', body);
    go.disabled = false;
    if (!r.ok) {
      err.textContent = profileErrorText(r.error);
      return;
    }
    state.me = r.profile;
    startPlaying();
  };
  screen(
    h(
      'form.col.guest-entry',
      {
        onsubmit: (e) => {
          e.preventDefault();
          void submit();
        },
      },
      h('h2', t('player.account.guestName')),
      name,
      h('div.muted.small-hint', t('player.account.guestHint')),
      err,
      go,
      h('button.btn.block.ghost', { type: 'button', onclick: showProfilePicker }, t('common.back')),
    ),
  );
  setTimeout(() => name.focus(), 100);
}

/** Signing in with an account – also from a guest's lobby, which it leaves. */
function showLogin() {
  const guest = !!state.me?.guest;
  leaveView();
  setHeader(false);
  emoteBar.classList.add('hidden');
  state.ws?.close();
  state.ws = null;
  const done = (p: PublicProfile) => {
    state.me = p;
    startPlaying();
  };
  // back: the guest goes on playing
  const back = () => (guest ? startPlaying() : void showProfilePicker());
  screen(loginScreen({ call, mode: state.accounts, guest, done, back }));
}

/** Fetches a character from another server; folded, so that nobody has to read it to get in. */
function transferSection(into: 'new' | 'mine', done: (p: PublicProfile) => void) {
  const el = h(
    'details.game-group.transfer-group',
    h(
      'summary',
      emojiImg('🚀', 20),
      h('span.grow', t(into === 'new' ? 'player.transfer.title' : 'player.transfer.titleMine')),
    ),
  );
  el.addEventListener('toggle', () => {
    if (!el.open || el.querySelector('.transfer')) return;
    el.append(
      fetchCharacter({
        call,
        into,
        done: (profile, trusted) => {
          toast(t(trusted ? 'player.transfer.done' : 'player.transfer.doneLooks'), {
            icon: emojiImg('🚀', 18),
          });
          done(profile);
        },
      }),
    );
  });
  return el;
}

// =============================================================== PIN login

/** A profile from the list that has a PIN (a VIP's, or a player's own): taken with it. */
function showPinLogin(p: PublicProfile) {
  const pin = pinInput('current-password');
  const err = h('div.err');
  const submit = async () => {
    err.textContent = '';
    const r = await call('POST', '/api/profile/vip', { id: p.id, pin: pin.value });
    if (!r.ok) {
      // too many wrong PINs lock the login for a while
      err.textContent = pinError(r);
      pin.value = '';
      vibrate(120);
      return;
    }
    // the form leaves the page: the browser now offers to save the PIN
    state.me = r.profile;
    startPlaying();
  };
  screen(
    pinForm(
      p.name,
      submit,
      h(
        'h2',
        emojiImg(p.vip ? '⭐' : '🔑', 22),
        ` ${t(p.vip ? 'player.vipLogin' : 'player.pinLogin')}`,
      ),
      h('div.vip-who', faceEl(p, 56), h('b', p.name)),
      h('div.muted', t(p.vip ? 'player.vipHint' : 'player.pinLoginHint')),
      h('label.lbl', t('player.pin')),
      pin,
      err,
      h('button.btn.block.yellow', { type: 'submit' }, t('player.join')),
      h('button.btn.block.ghost', { type: 'button', onclick: showProfilePicker }, t('common.back')),
    ),
  );
  setTimeout(() => pin.focus(), 100);
}

/**
 * Profile sheet: set a first PIN, or change it (needs the current one; the admin can still reset
 * it). With it the profile can be taken on another phone.
 */
function pinSection({ name, vip, pin }: PublicProfile, done: () => void) {
  const has = vip || !!pin;
  const current = pinInput('current-password');
  const next = pinInput('new-password');
  const again = pinInput('new-password');
  const err = h('div.err');
  const submit = async () => {
    err.textContent = '';
    if (!/^\d{4,8}$/.test(next.value)) {
      err.textContent = t('player.pinFormat');
      return;
    }
    if (next.value !== again.value) {
      err.textContent = t('player.pinMismatch');
      again.value = '';
      return;
    }
    const r = await call('POST', '/api/profile/pin', { current: current.value, pin: next.value });
    if (!r.ok) {
      err.textContent = r.error === 'bad_new_pin' ? t('player.pinFormat') : pinError(r);
      current.value = '';
      vibrate(120);
      return;
    }
    toast(t(has ? 'player.pinChanged' : 'player.pinSet'), { icon: emojiImg('🔑', 18) });
    // closing the sheet removes the form: the browser offers to update the saved PIN
    done();
  };
  return h(
    'details.game-group.pin-change',
    h('summary', emojiImg('🔑', 20), h('span.grow', t(has ? 'player.changePin' : 'player.setPin'))),
    pinForm(
      name,
      submit,
      ...(has
        ? [h('label.lbl', t('player.currentPin')), current]
        : [h('div.muted.small-hint', t('player.setPinHint'))]),
      h('label.lbl', t('player.newPin')),
      next,
      h('label.lbl', t('player.newPinAgain')),
      again,
      err,
      h('button.btn.block.yellow', { type: 'submit' }, t('player.savePin')),
    ),
  );
}

// ============================================================ profile editor

/** In the profile editor during a game: a sticky bar back to the game (pulses on news). */
const gameBar = h(
  'button.btn.cyan.block.editor-game-bar.hidden',
  { onclick: () => resumeView() },
  emojiImg('🎮', 20),
  t('player.backToGame'),
);
function updateGameBar(news = false) {
  const inGame = !!state.editing && !!state.room && state.room.phase !== 'lobby';
  gameBar.classList.toggle('hidden', !inGame);
  if (inGame && news) {
    gameBar.classList.remove('pulse');
    void gameBar.offsetWidth;
    gameBar.classList.add('pulse');
  }
}

type DraftImage = { kind: 'keep' } | { kind: 'blob'; blob: Blob } | { kind: 'none' };

/** create: a saved profile, edit: the current profile (a guest only gives a name: showGuestEntry). */
/**
 * `panel` (a PC, editing): the editor in the profile's side panel, in place of the profile – the
 * page and the game go on behind it, save and cancel go back to the profile
 */
function showProfileEditor(
  mode: 'create' | 'edit',
  panel: { body: HTMLElement; back: () => void } | null = null,
) {
  if (!panel) {
    leaveView();
    // room/game updates (e.g. after equipping an item) must not close the editor – see renderView
    state.editing = mode === 'edit';
    setHeader(mode === 'edit');
    emoteBar.classList.add('hidden');
  }
  /** done editing: back to the profile (the panel), or to the game or lobby */
  const done = () => {
    if (!panel) return resumeView();
    setHeader(true);
    panel.back();
  };
  const base = mode === 'edit' ? state.me : null;
  const draft = {
    name: base?.name || '',
    color:
      base?.color || state.palette[Math.floor(Math.random() * state.palette.length)] || '#ff4f9a',
    gender: base?.gender,
    image: { kind: 'keep' } as DraftImage,
    previewUrl: base?.avatar || null,
    /** the eyes and the mouth on the picture; `fitChanged`: not saved yet */
    fit: (base?.fits?.idle ?? null) as FaceFit | null,
    fitChanged: false,
  };

  const previewBox = h('div.editor-preview-box');
  const drawPreview = () => {
    refreshSave();
    const live = state.me;
    // no emotion selfies here: the "happy" one would hide the main picture being edited
    clear(previewBox).append(
      avatarEl(
        {
          name: draft.name,
          color: draft.color,
          gender: draft.gender,
          avatar: draft.previewUrl,
          fits: draft.fit ? { idle: draft.fit } : undefined,
          equip: live?.equip,
          title: live?.title,
        },
        { pose: 'happy', scale: 4, name: true },
      ),
    );
  };
  // emotion selfies save at once (they need an existing profile)
  const onProfile = (p: PublicProfile) => {
    state.me = p;
    drawPreview();
  };
  const extras =
    mode === 'edit'
      ? [
          h('h3', t('player.emotions')),
          emotionFaces({
            call,
            me: () => ({ ...state.me!, color: draft.color, gender: draft.gender }),
            onProfile,
          }),
          h('h3', t('player.view.title')),
          angleFaces({
            call,
            me: () => ({ ...state.me!, color: draft.color, gender: draft.gender }),
            onProfile,
          }),
        ]
      : [h('div.muted.small-hint', t('player.moreAfterCreate'))];

  const nameInput = h('input.input', {
    value: draft.name,
    maxlength: '16',
    placeholder: t('player.namePlaceholder'),
    autocomplete: 'off',
  });
  nameInput.addEventListener('input', () => {
    draft.name = nameInput.value;
    refreshSave();
  });

  const swatches = h('div.swatches');
  const drawSwatches = () => {
    clear(swatches);
    for (const c of state.palette) {
      swatches.append(
        h(`button.swatch${c === draft.color ? '.on' : ''}`, {
          style: { background: c },
          onclick: () => {
            draft.color = c;
            drawSwatches();
            drawPreview();
          },
        }),
      );
    }
  };

  // the character: the default face and hairdo, and what the shop shows (./shop.tsx)
  const characters = h('div.row.wrap.characters');
  const drawCharacters = () => {
    clear(characters);
    for (const g of GROUPS) {
      const gender = g === 'any' ? undefined : g;
      const on = draft.gender === gender;
      characters.append(
        h(
          `button.btn.small${on ? '.selected' : '.ghost'}`,
          {
            'aria-pressed': String(on),
            onclick: () => {
              draft.gender = gender;
              drawCharacters();
              drawPreview();
            },
          },
          emojiImg(GROUP_ICON[g], 18),
          t(`player.character.${g}`),
        ),
      );
    }
  };

  // two inputs: `capture` opens the front camera straight away, without it the phone offers its photos
  const cameraInput = h('input', {
    type: 'file',
    accept: 'image/*',
    capture: 'user',
    class: 'hidden',
  });
  const fileInput = h('input', { type: 'file', accept: 'image/*', class: 'hidden' });
  for (const input of [cameraInput, fileInput]) {
    input.addEventListener('change', async () => {
      const f = input.files?.[0];
      input.value = '';
      if (!f) return;
      await editPicture(f);
    });
  }
  const editPicture = async (source: Blob, existing = false) => {
    const look = {
      ...state.me,
      name: draft.name,
      color: draft.color,
      gender: draft.gender,
    };
    const fit = existing ? draft.fit : null;
    const selfie = await selfieEditor({ source, face: 'idle', look, existing, fit });
    if (!selfie) return;
    draft.fitChanged ||= JSON.stringify(selfie.fit) !== JSON.stringify(draft.fit);
    draft.fit = selfie.fit;
    if (selfie.blob) {
      draft.image = { kind: 'blob', blob: selfie.blob };
      if (draft.previewUrl?.startsWith('blob:')) URL.revokeObjectURL(draft.previewUrl);
      draft.previewUrl = URL.createObjectURL(selfie.blob);
    }
    drawPreview();
  };
  /** 📷 / 📁: a new picture – or, if there is one, first the question which */
  const pickPicture = (from: 'camera' | 'gallery') =>
    pickSelfie(draft.previewUrl, from, {
      fresh: () => (from === 'camera' ? cameraInput : fileInput).click(),
      edit: (blob) => void editPicture(blob, true),
    });

  const err = h('div.err');
  const saveBtn = h(
    'button.btn.green',
    { onclick: save },
    t(mode === 'edit' ? 'common.save' : 'player.createProfile'),
  );

  let saving = false;
  /** edit: something to save – the name, the color or the picture differs from the profile */
  const changed = () =>
    mode !== 'edit' ||
    nameInput.value.trim() !== (base?.name || '') ||
    draft.color !== base?.color ||
    draft.gender !== base?.gender ||
    draft.image.kind === 'blob' ||
    draft.fitChanged ||
    (draft.image.kind === 'none' && !!base?.avatar);
  function refreshSave() {
    saveBtn.disabled = saving || !changed();
  }

  async function save() {
    if (saving || !changed()) return;
    err.textContent = '';
    const name = nameInput.value.trim();
    if (!name) {
      err.textContent = t('player.nameEmpty');
      return;
    }
    saving = true;
    refreshSave();
    try {
      let r;
      if (mode !== 'edit')
        r = await call('POST', '/api/profiles', {
          name,
          color: draft.color,
          gender: draft.gender,
        });
      else
        r = await call('PATCH', '/api/profile', {
          name,
          color: draft.color,
          gender: draft.gender ?? null,
        });
      if (!r.ok) {
        err.textContent = profileErrorText(r.error);
        return;
      }
      state.me = r.profile;
      let ir = null;
      if (draft.image.kind === 'blob')
        ir = await saveSelfie(call, '', 'idle', { blob: draft.image.blob, fit: draft.fit });
      else if (draft.image.kind === 'none' && mode === 'edit')
        ir = await call('DELETE', '/api/profile/image');
      else if (draft.fitChanged)
        ir = await saveSelfie(call, '', 'idle', { blob: null, fit: draft.fit });
      if (ir) {
        if (ir.ok) state.me = ir.profile;
        else toast(t('player.uploadFailed'), { cls: 'err' });
      }
      if (mode === 'edit') done();
      else startPlaying();
    } finally {
      saving = false;
      refreshSave();
    }
  }

  drawSwatches();
  drawCharacters();
  drawPreview();
  const show = (el: HTMLElement) => {
    if (!panel) return screen(el);
    clear(panel.body).append(el);
    panel.body.closest('.sheet')?.scrollTo(0, 0);
  };
  show(
    h(
      'div.col',
      mode === 'edit' && !panel ? gameBar : null,
      h('h2', t(mode === 'edit' ? 'player.editProfile' : 'player.createProfile')),
      mode === 'edit' && state.me?.guest ? h('div.muted', t('player.guestHint')) : null,
      previewBox,
      h('label.lbl', t('player.name')),
      nameInput,
      h('label.lbl', t('player.color')),
      swatches,
      h('label.lbl', t('player.character.title')),
      characters,
      h('div.muted.small-hint', t('player.character.hint')),
      h('label.lbl', t('player.picture')),
      h(
        'div.row.pic-buttons',
        h(
          'button.btn.small',
          { onclick: () => pickPicture('camera') },
          emojiImg('📷', 20),
          t('player.selfie'),
        ),
        h(
          'button.btn.small',
          { onclick: () => pickPicture('gallery') },
          emojiImg('📁', 20),
          t('player.gallery'),
        ),
        h(
          'button.btn.small.ghost',
          {
            onclick: () => {
              draft.image = { kind: 'none' };
              draft.previewUrl = null;
              draft.fit = null;
              draft.fitChanged = false;
              drawPreview();
            },
          },
          t('player.noPicture'),
        ),
      ),
      cameraInput,
      fileInput,
      ...extras,
      // cancel and save stay at the bottom while the editor scrolls
      h(
        'div.editor-actions',
        err,
        h(
          'div.row',
          mode === 'edit'
            ? h('button.btn.ghost', { onclick: done }, t('common.cancel'))
            : h('button.btn.ghost', { onclick: showProfilePicker }, t('common.back')),
          saveBtn,
        ),
      ),
    ),
  );
  if (!panel) updateGameBar();
}

// ============================================================ profile sheet

/** `account`: opened to keep the guest (accountBanner), at the account's form. */
async function openProfileSheet(account = false) {
  const body = h('div.sheet-body', h('div.muted.blink', t('common.loading')));
  const sheet = h(
    'div.sheet-bg.profile-sheet',
    {
      onclick: (e) => {
        if (e.target === sheet) dismiss();
      },
    },
    h('div.panel.sheet', h('button.btn.ghost.small.sheet-close', { onclick: dismiss }, '✕'), body),
  );
  function dismiss() {
    sheet.remove();
  }
  document.body.append(sheet);
  closeOnBack(sheet, dismiss);
  const close = () => sheet.remove();
  // a PC: the editor opens in this panel, in place of the profile – and comes back to it
  const inPanel = { body, back: () => void showProfile() };
  /** the shop, the achievements: a page over the profile – back in the profile it is up to date */
  const openPage = (
    page: (o: {
      call: ApiCall;
      onProfile: (p: PublicProfile) => void;
      onBack: () => void;
    }) => ComponentChildren,
  ) => {
    pages.open(
      page({
        call,
        onProfile: (p) => {
          state.me = p;
          setHeader(true);
        },
        onBack: pages.close,
      }),
      () => {
        if (sheet.isConnected) void showProfile();
      },
    );
  };
  await showProfile();
  if (account) body.querySelector('.account-section')?.scrollIntoView({ block: 'start' });
  async function showProfile() {
    const res = await call('GET', '/api/profile/details');
    if (!res.ok) {
      sheet.remove();
      return;
    }
    const d = res as unknown as ProfileDetails;
    state.details = d;
    sheet.scrollTop = 0;
    clear(body).append(
      h(
        'div.sheet-head',
        avatarEl(d.profile, { pose: 'proud', scale: 3 }),
        h(
          'div.sheet-who',
          h('h2', d.profile.name),
          d.profile.title
            ? h(
                'div.sheet-title',
                emojiImg(d.profile.title.icon, 16, 'inline'),
                ' ',
                ...iconText(d.profile.title.text),
              )
            : null,
          h(
            'button.btn.small.block',
            {
              onclick: () => {
                if (pcOn()) return showProfileEditor('edit', inPanel);
                close();
                showProfileEditor('edit');
              },
            },
            t('player.editProfile'),
          ),
          h(
            'button.btn.small.block.ghost',
            {
              onclick: async () => {
                close();
                await call('POST', '/api/profile/release');
                state.me = null;
                showProfilePicker();
              },
            },
            t('player.switchProfile'),
          ),
          h('div.shop-gold.sheet-gold', emojiImg('🪙', 22), t('shop.gold', { n: fmt(d.gold) })),
        ),
      ),
      h(
        'div.sheet-pages',
        h(
          'button.btn.ghost.shop-btn',
          {
            onclick: () =>
              openPage((o) => createElement(Shop, { ...o, me: state.me ?? d.profile })),
          },
          emojiImg('🎩', 28),
          t('shop.title'),
        ),
        h(
          'button.btn.ghost.album-btn',
          {
            onclick: () =>
              openPage((o) =>
                createElement(Achievements, { ...o, list: d.achievements, profile: d.profile }),
              ),
          },
          emojiImg('🏆', 28),
          h(
            'span',
            t('player.achievements'),
            h('small', `${unlockedOf(d.achievements)}/${d.achievements.length}`),
          ),
        ),
      ),
      state.accounts !== 'off'
        ? accountSection({
            call,
            open: account,
            mail: d.email ?? null,
            pin: !!d.profile.vip || !!d.profile.pin,
            done: (p) => {
              close();
              state.me = p;
              setHeader(true);
              void loadDetails();
            },
            changed: close,
            onLogin: d.profile.guest
              ? () => {
                  close();
                  showLogin();
                }
              : undefined,
          })
        : '',
      // (the password of an account does what a player's PIN is for)
      ...(d.profile.guest || (d.email && !d.profile.vip) ? [] : [pinSection(d.profile, close)]),
      ...(d.profile.vip ? [ownKeysSection(call)] : []),
      ...(d.profile.guest
        ? []
        : [
            transferSection('mine', () => {
              close();
              void openProfileSheet();
            }),
          ]),
      h('h3', t('player.stats')),
      statsSection(d.stats),
    );
  }
}

/** A collapsible group of a game in the profile sheet (closed until tapped). */
function gameGroup(
  head: { gameId?: string | null; icon?: string; name: string },
  content: HTMLElement,
): HTMLElement {
  const icon =
    head.gameId && head.gameId !== 'arcade'
      ? gameIcon(head.gameId, 20, head.icon)
      : emojiImg(head.icon || '🎮', 20);
  return h('details.game-group', h('summary', icon, h('span.grow', head.name)), content);
}

/** Stats: the global ones directly, each game's as a collapsible group. */
function statsSection(stats: StatLine[]): HTMLElement {
  const lines = (ls: StatLine[]) =>
    h(
      'div.stat-lines',
      ls.flatMap((l) => [h('div', l.label), h('div.v', fmt(l.value))]),
    );
  const box = h('div.col.profile-groups');
  for (const [game, ls] of byGame(stats, (l) => l.game || null)) {
    if (!game) box.append(lines(ls));
    else box.append(gameGroup({ gameId: ls[0].gameId, icon: ls[0].icon, name: game }, lines(ls)));
  }
  return box;
}

// ================================================================== playing

function startPlaying() {
  state.editing = false;
  setHeader(true);
  renderEmoteBar();
  state.view = null;
  screen(h('div.muted.blink.center', t('common.connecting')));
  state.ws?.close();
  state.idle = false;
  state.ws = connect<ServerToPlayer, PlayerToServer>(onMessage, {
    // a phone says so: it has the motion sensors (a PC next to it with the same profile watches)
    query: () => (state.code ? `room=${state.code}${isPhone() ? '&dev=phone' : ''}` : ''),
    onOpen: () => {
      sendHeartbeat();
      sendCaps();
      soundSent = false;
      syncSound();
    },
    onClose: () => toast(t('common.reconnecting'), { cls: 'err', ms: 1500 }),
    onFinal: (code, reason) => {
      state.ws = null;
      if (leaving) return;
      // idle/away: back in the lobby right away if the phone is in use again (else when it is)
      if (code === 4003) {
        showIdle();
        if (document.visibilityState === 'visible') rejoin();
      } else if (code === 4004) {
        // a fresh start page: nothing of the lobby stays (the remote, open sheets, a game, its music)
        location.replace('/?closed');
      } else if (code === 4002) {
        toast(t(reason === 'other_lobby' ? 'player.otherLobby' : 'player.kicked'), { cls: 'err' });
        showCodeEntry();
      } else if (code === 4005) showCodeEntry('lobby_locked', state.code || '');
      else showProfilePicker();
    },
  });
}

// ------------------------------------------------------------------ presence
// Heartbeats tell the server that this phone is really there (and whether the app is visible).
// A phone that sleeps or stays in the background too long is taken out of the lobby.
function sendHeartbeat() {
  // a PC's background tab is still at the party (it is no phone in a pocket)
  state.ws?.send({ t: 'hb', v: !isPhone() || document.visibilityState === 'visible' });
}
setInterval(sendHeartbeat, 10_000);
document.addEventListener('visibilitychange', () => {
  sendHeartbeat();
  // back from the background after being taken out: rejoin right away
  if (document.visibilityState === 'visible' && state.idle) rejoin();
});

// ------------------------------------------------------------------ sound
// With music or sound effects on, the server sends the TV's track and sound effects; the phone
// plays the same music files from where the TV is and synthesizes the sound effects itself
// (nothing is streamed).
const soundOn = () => !audio.musicMuted || !audio.sfxMuted;
/** what the server knows: does this phone want the TV's sound? (per connection) */
let soundSent = false;
/** the music the TV plays (SONGS key or playlist), null: none */
let tvTrack: string | null = null;
/** the TV's track ended by itself: the one here plays to its end first (see followMusic) */
let tvEnded = false;
/** where it is there: played along here from there, with its intensity */
let tvSync: MusicSync | null = null;
function syncSound() {
  const on = soundOn() && !audio.leads;
  if (state.ws && on !== soundSent) {
    state.ws.send({ t: 'sound', on });
    soundSent = on;
  }
  // the lobby's sound is made here: the host screen in this page starts and stops the music
  if (audio.leads) return;
  // a muted track would still run its timers: only while the music is on
  if (tvTrack && !audio.musicMuted) {
    const sync = tvSync && { ...tvSync, ago: (serverNow() - tvSync.at) / 1000 };
    audio.followMusic(tvTrack, { ended: tvEnded, sync });
  } else audio.stopMusic();
}
/**
 * No TV in the lobby: this phone (the owner's) is the speaker – the TV view runs hidden, plays the
 * game's sound on this page's engine and passes it on. Without a TV nothing else plays it, so the sound is on here unless the
 * player turned it off (an own choice is kept; with a TV the phone's default is off again). A PC
 * plays the game on its own screen: without a TV its sound is on by default too.
 */
let isSpeaker = false;
let soundDefault = false;
function setSpeaker(on: boolean, tv: boolean) {
  if (on !== isSpeaker) {
    isSpeaker = on;
    // the music of the TV that came or went ends, the new one starts with the host screen
    audio.stopMusic();
    tvTrack = null;
    // (the host screen learns it first: it reports the music that starts then)
    tvView.setSpeaker(on);
    audio.leads = on;
    syncSound();
  }
  const def = on || (!tv && !isPhone());
  if (def === soundDefault) return;
  soundDefault = def;
  audio.storeAs(SOUND_STORE, { muted: !def });
  sound.update();
  syncSound();
  // a PC opened by a click on our pages (🎮): its sound may start right away
  if (!isPhone() && soundOn()) void audio.autostart();
}
// browsers allow sound only after a touch: the first one unlocks it (when it is on)
function unlockSound() {
  if (soundOn() && !audio.ready && document.visibilityState === 'visible') audio.unlock();
}
if (!isPhone() && soundOn()) void audio.autostart();
onGesture(unlockSound);
// the 🔊 here, or a game's own sound button (Kart has one in the race)
audio.onVolumeChange(syncSound);
// in the background the phone stays quiet (Android keeps playing a hidden tab's sound) – a PC
// plays on in a background tab, like the TV
document.addEventListener('visibilitychange', () => {
  if (!audio.ctx || !isPhone()) return;
  if (document.visibilityState === 'visible') {
    if (soundOn()) audio.hold(false);
  } else audio.hold(true);
});

// ------------------------------------------------------------------ sensors
// The phone's motion sensors (Bowling): probed once, reported to the server for the TV lobby.
function sendCaps() {
  probeMotion().then((motion) => state.ws?.send({ t: 'caps', motion }));
}
onMotionChange((motion) => {
  state.ws?.send({ t: 'caps', motion });
  if (state.view?.screen === 'lobby' || state.view?.screen === 'party') renderView();
});

/** Lobby hint when the selected game needs motion sensors this phone doesn't deliver. */
function motionHint(): HTMLElement | null {
  if (!state.room?.selectedNeeds?.includes('motion')) return null;
  // a PC: the game is played on a phone – with the same profile, through a one-time link
  if (!isPhone()) return state.room.phone ? phoneReady() : pairPanel();
  const s = motionState();
  if (s === 'ok' || s === 'unknown') return null;
  return h(
    'div.panel.motion-hint',
    emojiImg(s === 'ask' ? '📱' : '⚠️', 28),
    h('div', t(`motion.${s}`)),
    s === 'ask'
      ? h(
          'button.btn.yellow',
          {
            onclick: () => {
              vibrate(10);
              requestMotion();
            },
          },
          t('motion.allow'),
        )
      : null,
  );
}

/** A running motion game on a PC whose phone plays it: the TV picture next to this note. */
function onPhoneNow(): boolean {
  return (
    !isPhone() &&
    state.room?.phase === 'game' &&
    !!state.room.phone &&
    !!state.room.selectedNeeds?.includes('motion')
  );
}

function rejoin() {
  if (!state.idle) return;
  state.idle = false;
  boot();
}

function showIdle() {
  state.idle = true;
  setHeader(false);
  emoteBar.classList.add('hidden');
  screen(
    h(
      'div.p-center',
      emojiImg('💤', 80),
      h('h2', t('player.idleTitle')),
      h('div.muted', t('player.idleText')),
      h('button.btn.big.yellow', { onclick: rejoin }, t('player.rejoin')),
    ),
  );
}

const looks = (p: PublicProfile | null) =>
  JSON.stringify([
    p?.name,
    p?.avatar,
    p?.color,
    p?.vip,
    p?.faces,
    p?.views,
    p?.fits,
    p?.equip,
    p?.title,
    p?.glassesY,
    p?.gender,
  ]);

const viewKey = (v: PlayerView | null) =>
  v
    ? `${v.screen}/${v.screen === 'game' ? `${v.game}/${(v.data as { screen?: string } | null)?.screen ?? ''}` : ''}`
    : '';

function onMessage(m: ServerToPlayer) {
  switch (m.t) {
    case 'room': {
      if (state.room)
        refreshChangedPlayers(new Map(state.room.players.map((p) => [p.id, p])), m.players);
      // the selected game loads while the lobby fills up
      if (m.phase === 'lobby' && m.selectedGame)
        preloadGame(m.selectedGame, gameModules, (id) => import(`/games/${id}/player.js`));
      const pauseChanged =
        isPaused() !== (m.phase === 'game' && m.paused) || !!state.room?.phone !== !!m.phone;
      const buttonsChanged = !!state.room?.vip !== !!m.vip || !!state.room?.say !== !!m.say;
      state.room = m;
      tvView.setOwner(!!m.vip);
      setSpeaker(!!m.vip?.speaker, !!m.tv);
      // the owner's picture is the TV lobby with its buttons
      tvView.setControl(!!m.vip && !isPhone());
      tvView.setFill(m.phase === 'lobby');
      renderPcBar();
      resumeCount.update(m.resumeAt);
      if (pauseChanged) renderView();
      updateGameBar();
      const me = m.players.find((p) => p.id === state.me?.id);
      // everything that changes how I look (gear, title, emotion selfies …) updates right away
      if (me && looks(me) !== looks(state.me)) {
        state.me = me;
        setHeader(true);
      } else if (buttonsChanged && state.me) setHeader(true);
      if (state.view?.screen === 'lobby' || state.view?.screen === 'party') renderView();
      remote.onRoom();
      saySheet.onRoom();
      break;
    }
    case 'view':
      // a new screen in the game (not just an update of the current one) needs the player
      if (
        viewKey(m.view) !== viewKey(state.view) &&
        m.view.screen !== 'lobby' &&
        m.view.screen !== 'spectate' &&
        !('audience' in m.view && m.view.audience)
      ) {
        arcade.nudge();
        pages.nudge();
      }
      state.view = m.view;
      renderView();
      break;
    case 'gameEvent':
      current.inst?.onEvent?.(m.data, m.now);
      break;
    case 'emote': {
      // only for games whose phones show the players (GameDef.phoneEmotes)
      const e = state.emotes.find((x) => x.id === m.id);
      if (e) current.inst?.onEmote?.(m.pid, e);
      break;
    }
    case 'introReady':
      readyState = m.state;
      placeReady();
      break;
    case 'emotes':
      // the admin changed the emotes
      state.emotes = m.emotes || [];
      renderEmoteBar();
      break;
    case 'pong': {
      const done = pings.get(m.n);
      pings.delete(m.n);
      done?.(0);
      break;
    }
    case 'settings':
      remote.onSettings(m);
      break;
    case 'report':
      reporter.onResult(m);
      break;
    case 'modSay':
      saySheet.onResult(m);
      break;
    case 'error':
      toast(t(m.key, m.params || {}), { cls: 'err', icon: emojiImg('⚠️', 24) });
      break;
    case 'achievement':
      showAchievement(m.ach);
      break;
    case 'music':
      tvTrack = m.track;
      tvEnded = m.ended === true;
      tvSync = m.sync ?? null;
      syncSound();
      break;
    case 'sfx':
      if (!audio.sfxMuted && document.visibilityState === 'visible')
        audio.playSfx(RELAYED_SOUNDS, m.name, m.args);
      break;
    default:
  }
}

// ------------------------------------------------------------------ views

type Screen = Partial<GameScreen<unknown>>;
let current: { key: string | null; inst: Screen | null } = { key: null, inst: null };

// 📳 "your turn" / "hurry up" buzzes of the game screens
// (phones that can't vibrate – Firefox, iPhones – get a chime and a flash instead)
const attention = createAttention(attentionBuzz(vibrate), serverNow);
/** screen + key of the last game view: a new one clears the pending attention */
let attentionScope: string | null = null;
/** when the current game screen appeared (server time) – sent with every game message */
let shownAt = 0;

function leaveView() {
  attention.set(null);
  attentionScope = null;
  current.inst?.destroy?.();
  current = { key: null, inst: null };
}

function resumeView() {
  state.editing = false;
  setHeader(true);
  renderEmoteBar();
  if (state.ws) renderView();
  else startPlaying();
}

const gameModules = new Map<string, Promise<PlayerModule>>();
const gameApi: PlayerApi = {
  // fair timing (server/kit/timing.ts): when the player acted and when this screen appeared
  send: (msg) =>
    state.ws?.send({
      t: 'game',
      ...(msg as object),
      ts: Math.round(serverNow()),
      shown: Math.round(shownAt),
    }),
  audio,
  me: () => state.me,
  player: (pid) => state.room?.players.find((p) => p.id === pid) || unknownPlayer(pid),
  room: () => state.room,
  audience: false,
  t,
  fmt,
  points,
  h,
  serverNow,
  vibrate,
  attention: (a) => attention.set(a),
  ping,
  emotes: () => state.emotes,
  emote: (id) => state.ws?.send({ t: 'emote', id }),
  emoteImg,
  avatarEl,
  faceEl,
  emojiImg,
  rawEmojiImg,
  iconText,
  gameIcon,
};

/** pings waiting for their pong: n → resolve */
const pings = new Map<number, (ms: number) => void>();
let pingN = 0;
function ping(): Promise<number> {
  const n = ++pingN;
  const at = performance.now();
  return new Promise((resolve, reject) => {
    if (!state.ws) return reject(new Error('offline'));
    pings.set(n, () => resolve(performance.now() - at));
    setTimeout(() => {
      if (pings.delete(n)) reject(new Error('lost'));
    }, 5000);
    state.ws.send({ t: 'ping', n });
  });
}

function mountView(key: string, factory: (el: HTMLElement) => Screen | void): Screen {
  if (current.key === key && current.inst) return current.inst;
  current.inst?.destroy?.();
  const el = h('div.view');
  screen(el);
  const inst = factory(el) || {};
  current = { key, inst };
  return inst;
}

const resumeCount = createResumeCount();

function isPaused(): boolean {
  return state.room?.phase === 'game' && !!state.room.paused;
}

let seq = 0;
async function renderView() {
  const s = ++seq;
  const v = state.view;
  if (!v) return;
  // the profile editor stays open until it is left – also during a game (changing your look
  // while it isn't your turn). Game updates only make the "back to the game" bar pulse.
  if (state.editing) {
    updateGameBar(true);
    return;
  }
  if (v.screen !== 'game') {
    attention.set(null);
    attentionScope = null;
  }
  // the host paused the game: a pause screen until it goes on (then the game screen is mounted fresh)
  if (v.screen === 'game' && onPhoneNow()) {
    if (current.key === 'onPhone') return;
    leaveView();
    current = { key: 'onPhone', inst: {} };
    screen(
      h(
        'div.p-center',
        emojiImg('📱', 96),
        h('h2', t('player.pair.playing')),
        h('div.muted', t('player.pair.playingText')),
      ),
    );
    return;
  }
  if (v.screen === 'game' && isPaused()) {
    if (current.key === 'paused') return;
    leaveView();
    current = { key: 'paused', inst: {} };
    watchScreen(
      h(
        'div.p-center.p-paused',
        emojiImg('☕', 96),
        h('h2', t('game.paused')),
        h('div.muted', t('player.pausedText')),
      ),
    );
    return;
  }
  if (v.screen === 'lobby') {
    const entering = current.key !== 'lobby';
    current.inst?.destroy?.();
    if (entering) loadDetails();
    current = { key: 'lobby', inst: {} };
    const mine = state.room?.players.find((p) => p.id === state.me?.id);
    const teams = state.room?.teams;
    const game = state.room?.selectedName ? { name: state.room.selectedName } : null;
    let teamPicker = null;
    // the teams are picked once the host went on to the game's settings (TeamsInfo.picking); a PC
    // picks in the host screen's team columns
    if (teams?.enabled && teams.picking && !pcOn()) {
      teamPicker = h(
        'div.panel.team-picker',
        h('div.lbl', t('player.pickTeam')),
        h(
          'div.team-btns',
          teams.list.map((tm) => {
            const members = (state.room?.players || []).filter(
              (p) => p.online && p.team === tm.id && !p.watching,
            );
            return h(
              `button.btn.team-btn${mine?.team === tm.id ? '.on' : ''}`,
              {
                style: { background: tm.color },
                onclick: () => {
                  vibrate(10);
                  state.ws?.send({ t: 'team', team: tm.id });
                },
              },
              h('span', tm.name),
              h(
                'span.team-faces',
                members.map((p) => faceEl(p, 20)),
              ),
            );
          }),
        ),
      );
    }
    // a PC: the host screen is the lobby (no phone UI next to it, the teams are picked there too)
    if (pcOn()) {
      screen(h('div.p-center.lobby-view'));
      document.body.classList.add('pc-solo');
      return;
    }
    const avatarBox = h('div.lobby-avatar');
    const view = h(
      'div.p-center.lobby-view',
      avatarBox,
      lobbyInfo(),
      lobbyBanner(),
      h('div.big', t('player.inLobby')),
      h(
        'div.muted',
        state.room?.partyRounds
          ? t('party.phone.planned', { n: state.room.partyRounds })
          : game
            ? t('player.nextGame', { name: game.name })
            : t('player.waitHost'),
      ),
      teamPicker,
      motionHint(),
    );
    screen(view);
    fitLobbyAvatar(avatarBox);
  } else if (v.screen === 'spectate') {
    leaveView();
    current = { key: 'spectate', inst: {} };
    screen(
      h(
        'div.p-center',
        emojiImg('🍿', 96),
        h('div.big', t(v.audience ? 'player.audience' : 'player.spectate')),
      ),
    );
  } else if (v.screen === 'party') {
    leaveView();
    current = { key: 'party', inst: {} };
    showParty();
  } else if (v.screen === 'result') {
    leaveView();
    current = { key: 'result', inst: {} };
    showResult(v);
  } else if (v.screen === 'game') {
    if (!gameModules.has(v.game)) gameModules.set(v.game, import(`/games/${v.game}/player.js`));
    const mod = await gameModules.get(v.game)!;
    if (s !== seq) return;
    // audience members get the same game module with api.audience = true
    const aud = !!v.audience;
    const d = v.data as { screen?: string; key?: string } | null;
    const scope = `${v.game}:${aud}:${d?.screen}:${d?.key}`;
    if (scope !== attentionScope) {
      attention.set(null);
      attentionScope = scope;
      shownAt = serverNow();
    }
    // the audience owes nothing: no buzzes
    mountView(`game:${v.game}${aud ? ':audience' : ''}`, (el) =>
      mod.mount(el, { ...gameApi, audience: aud, attention: aud ? () => {} : gameApi.attention }),
    ).update?.(v.data);
  }
}

// ------------------------------------------------------------------ lobby

/** Loads gold, stats & achievements for the lobby's info line (then redraws it). */
async function loadDetails() {
  const r = await call('GET', '/api/profile/details');
  if (!r.ok) return;
  state.details = r as unknown as ProfileDetails;
  showLobbyInfo();
}

/** Draws the lobby's info line again (if the lobby is on screen). */
function showLobbyInfo() {
  const el = document.querySelector('.lobby-info');
  if (!el) return;
  el.replaceWith(lobbyInfo());
  document.querySelector('.lobby-banner')?.replaceWith(lobbyBanner());
  lobbyFit?.();
}

/** Gold, games played/won and achievements of the player, under the avatar in the lobby. */
function lobbyInfo(): HTMLElement {
  const d = state.details;
  if (!d || d.profile.id !== state.me?.id) return h('div.lobby-info');
  const stat = (icon: string, v: string, title: string) =>
    h('span.lobby-stat', { title }, emojiImg(icon, 18), v);
  const global = d.stats.filter((l) => !l.game);
  return h(
    'div.lobby-info',
    stat('🪙', fmt(d.gold), t('shop.gold', { n: fmt(d.gold) })),
    stat('🎮', fmt(global[0]?.value ?? 0), global[0]?.label ?? ''),
    stat('🏆', fmt(global[1]?.value ?? 0), global[1]?.label ?? ''),
    stat('⭐', `${unlockedOf(d.achievements)}/${d.achievements.length}`, t('player.achievements')),
  );
}

/** Under it, now and then: a guest who has played can keep the profile. */
function lobbyBanner(): HTMLElement {
  const d = state.details;
  const played = d?.profile.id === state.me?.id ? d?.stats.find((l) => !l.game)?.value : 0;
  const banner =
    state.accounts === 'off'
      ? null
      : accountBanner(state.me, played ?? 0, {
          open: () => void openProfileSheet(true),
          later: showLobbyInfo,
        });
  return h('div.lobby-banner', banner);
}

/**
 * The lobby avatar as big as fits: the lobby screen never scrolls (the emote bar stays in reach).
 * Starts at the full size and shrinks until the page fits, also when the window size changes.
 */
let lobbyFit: (() => void) | null = null;
addEventListener('resize', () => lobbyFit?.());

function fitLobbyAvatar(box: HTMLElement) {
  const draw = (scale: number) =>
    clear(box).append(avatarEl(state.me, { pose: 'idle', scale, name: true }));
  lobbyFit = () => {
    if (!box.isConnected) {
      lobbyFit = null;
      return;
    }
    let scale = 6;
    draw(scale);
    while (scale > 2 && main.scrollHeight > main.clientHeight) draw(--scale);
  };
  lobbyFit();
}

/** Between the games of a Slop-Party: the own place, the team's and what comes next. */
function showParty() {
  const r = state.room;
  const party = r?.party;
  if (!party) return;
  const mine = party.players.find((s) => s.id === state.me?.id);
  const team = r.players.find((p) => p.id === state.me?.id)?.team;
  const ours = party.teams?.find((s) => s.id === team);
  // a round counts for the teams or for the players themselves
  const last = (ours?.last ?? 0) || (mine?.last ?? 0);
  watchScreen(
    h(
      'div.p-center.party-view',
      h(
        'div.party-no',
        party.over ? t('party.final') : t('party.round', { n: party.round, total: party.rounds }),
      ),
      avatarEl(state.me, { pose: 'idle', scale: 5 }),
      // (before the first points everybody would be first)
      mine
        ? party.players.some((s) => s.points) &&
            h(
              'div.result-title',
              t('party.phone.place', { rank: mine.rank, total: party.players.length }),
            )
        : h('div.big', t('party.phone.waiting')),
      mine ? h('div.big', points(mine.points)) : null,
      ours
        ? h(
            'div.party-ours',
            { style: { '--team': r.teams.list[ours.id]?.color } },
            t('party.phone.team', {
              name: r.teams.list[ours.id]?.name ?? '',
              rank: ours.rank,
              points: points(ours.points),
            }),
          )
        : null,
      last ? h('div.party-last', t('party.phone.last', { n: last })) : null,
      party.next ? h('div.muted', t('party.phone.next', { name: r.selectedName })) : null,
      party.over ? null : motionHint(),
    ),
  );
}

function showResult(v: Extract<PlayerView, { screen: 'result' }>) {
  const first = v.rank === 1 && v.total > 1 && !v.noWinner;
  const won = first || !!v.party?.teamWon;
  if (won) vibrate([100, 50, 100, 50, 300]);
  const earned = h('div.col');
  for (const a of v.earned) {
    earned.append(
      h(
        'div.card.ach',
        emojiImg(a.icon, 40),
        h(
          'div.grow',
          h('div.ach-name', a.name, (a.count ?? 0) > 1 ? ` ×${a.count}` : ''),
          h('div.ach-desc', a.desc),
        ),
        a.first ? h('span.badge-new', t('statsScreen.new')) : null,
      ),
    );
  }
  watchScreen(
    h(
      'div.p-center.result-view',
      v.party ? h('div.party-no', t('party.ceremony')) : null,
      won
        ? h(
            'div.result-title.pop-in',
            t(
              v.party
                ? v.party.teamWon
                  ? 'party.phone.teamWon'
                  : 'party.phone.won'
                : 'player.resultWin',
            ),
          )
        : h(
            'div.result-title',
            v.noWinner
              ? t('player.resultNoWinner')
              : t('player.resultPlace', { rank: v.rank, total: v.total }),
          ),
      avatarEl(state.me, { pose: v.pose, scale: 6 }),
      h('div.big', v.label || points(v.score)),
      v.gold
        ? h('div.result-gold.pop-in', emojiImg('🪙', 28), t('shop.gold', { n: `+${v.gold}` }))
        : null,
      v.earned.length ? h('h3', t('player.earned')) : null,
      earned,
    ),
  );
}

// ------------------------------------------------------------------ emotes

/** Emotes per page of the emote bar: it scrolls (and snaps) a whole page at a time. */
const EMOTES_PER_PAGE = 5;

const emoteBtns = createEmoteButtons({
  send: (id) => state.ws?.send({ t: 'emote', id }),
  me: () => state.me?.id,
  root: app,
  vibrate,
  onFavChange: () => renderEmoteBar(),
});
/** a PC: the emotes float above the page instead of the bar (shown while the bar would be) */
const emoteFloat = createEmoteFloat({ button: (e) => emoteBtns.button(e) });
function syncEmoteFloat() {
  emoteFloat.show(pcOn() && !emoteBar.classList.contains('hidden'));
}
/**
 * a PC plays a game in its own PC layout (WideFrame): the TV picture is hidden, so its emotes pop
 * up here (the host screen in the frame hands them over and plays the sound) – in the empty space,
 * else over the stage, never over my panels, the top bar or the emotes
 */
const emoteLayer = h('div#emote-layer');
document.body.append(emoteLayer);
const emotePops = createEmotePops({
  layer: emoteLayer,
  screens: () => [null, { emoteScenery: () => [...document.querySelectorAll('.wf-stage')] }],
});
window.psEmote = {
  on: () => pcOn() && hasLayout('whole'),
  show: (pid, e) => {
    if (!emotePops.show(e)) return false;
    if (e.emotion) reactAvatars(pid, e.emotion);
    return true;
  },
};
const emoteButton = (e: Emote) => emoteBtns.button(e);
const favEmotes = () => emoteBtns.split(state.emotes).favs;
const otherEmotes = () => emoteBtns.split(state.emotes).others;

function renderEmoteBar() {
  clear(emoteRow);
  const list = [...favEmotes(), ...otherEmotes()];
  for (const e of list) emoteRow.append(emoteButton(e));
  // empty places fill the last page, so it can snap like the others
  const rest = (EMOTES_PER_PAGE - (list.length % EMOTES_PER_PAGE)) % EMOTES_PER_PAGE;
  for (let i = 0; i < rest; i++)
    emoteRow.append(h('div.emote-btn.emote-pad', { 'aria-hidden': 'true' }));
  emoteBar.classList.toggle('hidden', !list.length);
  emoteFloat.render(favEmotes(), otherEmotes());
  renderEmotePanel();
}

// ------------------------------------------------- emote panel (pulled up from the bar)

const emotePanelList = h('div.emote-panel-list');
const emotePanel = h(
  'div.emote-panel',
  { 'aria-hidden': 'true' },
  // the free quarter above the panel: a tap closes it
  h('div.emote-panel-shade', { onclick: () => closeEmotePanel() }),
  h(
    'section.emote-sheet',
    { role: 'dialog', 'aria-label': t('player.emotePanel.title') },
    h(
      'header.emote-sheet-head',
      h('span.emote-grip-bar'),
      h(
        'div.emote-sheet-title',
        h('h2', t('player.emotePanel.title')),
        h('span.emote-sheet-hint', t('player.emotePanel.hint')),
        h(
          'button.btn.small.ghost.emote-sheet-x',
          {
            type: 'button',
            'aria-label': t('player.emotePanel.close'),
            onclick: () => closeEmotePanel(),
          },
          '✕',
        ),
      ),
    ),
    emotePanelList,
  ),
);
document.body.append(emotePanel);
closeOnBack(emotePanel, () => closeEmotePanel());

function renderEmotePanel() {
  const scroll = emotePanelList.scrollTop;
  clear(emotePanelList);
  const section = (title: string, list: Emote[]): HTMLElement[] =>
    list.length
      ? [
          ...(title ? [h('h3.emote-panel-sub', title)] : []),
          h('div.emote-panel-grid', ...list.map((e) => emoteButton(e))),
        ]
      : [];
  const favs = favEmotes();
  emotePanelList.append(
    ...section(t('player.emotePanel.favs'), favs),
    ...section(favs.length ? t('player.emotePanel.all') : '', otherEmotes()),
  );
  emotePanelList.scrollTop = scroll;
}

const emotePanelOpen = () => emotePanel.classList.contains('open');
function openEmotePanel() {
  if (!state.emotes.length || emoteBar.classList.contains('hidden')) return;
  emotePanel.classList.add('open');
  emotePanel.setAttribute('aria-hidden', 'false');
  vibrate(8);
}
function closeEmotePanel() {
  emotePanel.classList.remove('open');
  emotePanel.setAttribute('aria-hidden', 'true');
}
// the bar goes away (a screen without emotes): so does the panel
new MutationObserver(() => {
  if (emoteBar.classList.contains('hidden')) closeEmotePanel();
  syncEmoteFloat();
}).observe(emoteBar, { attributes: true, attributeFilter: ['class'] });
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape' && emotePanelOpen()) closeEmotePanel();
});
/**
 * A keyboard's number pad sends the emotes of the bar: 1 for the first … 9, then 0. The favorites
 * come first, so they have the keys. Only while emotes can be sent, and never while typing.
 */
function emoteKey(ev: KeyboardEvent) {
  const i = numpadEmote(ev);
  if (i === null || typing(ev) || emoteBar.classList.contains('hidden')) return;
  const e = [...favEmotes(), ...otherEmotes()][i];
  if (!e) return;
  // (with Num Lock off the keys would scroll the page)
  ev.preventDefault();
  if (!ev.repeat) emoteBtns.press(e);
}
window.addEventListener('keydown', emoteKey);

/** A drag that starts on `el` and goes past PULL px in direction `dir` (more along it than across)
 *  calls `fire`. The moves are followed on the window: a mouse leaves the slim bar quickly (no
 *  implicit capture). */
const PULL = 40;
const PULL_DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] } as const;
function onPull(el: HTMLElement, dir: keyof typeof PULL_DIRS, fire: () => void, when = () => true) {
  const [ux, uy] = PULL_DIRS[dir];
  el.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0 || !when()) return;
    const { clientX: x, clientY: y, pointerId } = ev;
    const move = (m: PointerEvent) => {
      if (m.pointerId !== pointerId) return;
      const dx = m.clientX - x;
      const dy = m.clientY - y;
      const along = dx * ux + dy * uy;
      const across = dx * uy - dy * ux;
      if (along > PULL && along > Math.abs(across)) {
        stop();
        emoteBtns.swallowClicks(400);
        fire();
      }
    };
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
  });
  // a mouse dragging an emote picture would start a drag & drop (and cancel the pointer)
  el.addEventListener('dragstart', (ev) => ev.preventDefault());
}
/** A phone held sideways (player.css): the emote bar is a column on the right that scrolls up and
 *  down, and the panel comes in from the right. */
const emoteColumn = () => getComputedStyle(emoteRow).flexDirection === 'column';
const notColumn = () => !emoteColumn();
// pull the bar up – the column to the left: the panel
onPull(emoteBar, 'up', openEmotePanel, notColumn);
onPull(emoteBar, 'left', openEmotePanel, emoteColumn);
// pull the panel's head down – from the right, the whole panel back to the right: closed
onPull(
  emotePanel.querySelector<HTMLElement>('.emote-sheet-head')!,
  'down',
  closeEmotePanel,
  notColumn,
);
onPull(
  emotePanel.querySelector<HTMLElement>('.emote-sheet')!,
  'right',
  closeEmotePanel,
  emoteColumn,
);
emotePanelList.addEventListener('dragstart', (ev) => ev.preventDefault());

/**
 * The back gesture always ends in the lobby (or its game): what lies over it closes, the profile
 * editor too. Without a connection to a lobby: into the one this phone is in, else the start page.
 */
onBack((restored) => {
  if (state.ws) {
    // back on this page from another one: it goes on as it was left
    if (restored) return;
    sound.close();
    showPairPop(false);
    if (state.editing) resumeView();
    return;
  }
  // (a page shown again can say so twice)
  if (starting) return;
  state.idle = false;
  start(true);
});

let starting = false;
function start(back: boolean) {
  starting = true;
  void boot(null, back)
    .catch(bootFailed)
    .finally(() => (starting = false));
}
start(cameBack());

function bootFailed(e: unknown) {
  console.error(e);
  screen(
    h(
      'div.p-center',
      h('div.err', t('errors.generic')),
      h('button.btn', { onclick: () => location.reload() }, 'Reload'),
    ),
  );
}
