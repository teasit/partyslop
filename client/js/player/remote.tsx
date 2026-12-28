import { closeOnBack } from '../common/back.js';
import { h, clear, append } from '../common/dom.js';
import { t } from '../common/i18n.js';
import { emojiImg, faceEl, gameIcon, iconText } from '../common/pixel.js';
import { confirmBtn, betaBadge, favButton } from '../common/ui.js';
import type { TvView } from '../common/tvview.js';
import { genrePicker, soundRow, type SoundKind } from '../common/sound-panel.js';
import { lobbyLink, qrSrc, shareLink } from '../common/share.js';
import {
  draw,
  gameSettings,
  kickButton,
  LobbySwitches,
  ModeratorPanel,
  LockSwitch,
  ModeratorSwitch,
  TeamTools,
} from '../ui/lobby.js';
import {
  PartyGroups,
  PartyHint,
  PartyOptions,
  partyReady,
  PartyRound,
  poolLook,
  togglePool,
} from '../ui/party.js';
import { Emoji } from '../ui/components.js';
import { GameSortBar, sortValue } from '../ui/game-sort.js';
import { sortGames, standardSort } from '../common/game-sort.js';
import {
  MAX_BOTS,
  type GameInfo,
  type HostToServer,
  type Phase,
  type PlayerRoomMsg,
  type PlayerToServer,
  type Rating,
  type RoomPlayer,
  type SettingsMsg,
} from '/shared/protocol.js';

/** What the remote can send to the TV: host commands plus its sound. */
type RemoteCmd = Extract<PlayerToServer, { t: 'vip' }>['cmd'];

export interface Remote {
  open(): void;
  close(): void;
  /** a room message arrived */
  onRoom(): void;
  onSettings(m: SettingsMsg): void;
}

/**
 * VIP remote control: a VIP profile can run the evening from their phone (pick a game, change
 * settings, start, skip, abort, toggle the TV's sound) – handy when the TV browser has no mouse.
 * In the lobby it has the TV's two steps (HostRoomMsg.setup, the same on every screen): the lobby
 * with the game list, then the selected game's settings – the buttons between them stay docked at
 * the bottom.
 * The lobby owner also gets a submenu with the AI moderator settings (like the TV's 🎙️ modal),
 * in every phase, so it can be tuned while playing.
 */
export function createRemote({
  send,
  room,
  me,
  tv,
}: {
  send: (m: PlayerToServer) => void;
  room: () => PlayerRoomMsg | null;
  /** this phone's profile id (its own row gets no ✕) */
  me: () => string | null;
  /** the TV picture on this screen: 📺 shows or hides it */
  tv: Pick<TvView, 'toggle' | 'shown'>;
}): Remote {
  const vip = (cmd: RemoteCmd | HostToServer) => send({ t: 'vip', cmd });
  const settings = gameSettings(vip);
  let sheet: HTMLElement | null = null;
  /** the scrolling panel in it */
  let sheetEl: HTMLElement = h('div');
  let body: HTMLElement = h('div');
  let lastPhase: string | null = null;
  let lastGame: string | null = null;
  let lastPaused = false;
  let lastLocked = false;
  /** the room's phase in the last room message, also while the remote is closed */
  let roomPhase: Phase | null = null;
  /** the lobby's rating the cached settings belong to (18+ sets come and go, kids sets are selected or not) */
  let lastRating: Rating | null = null;
  /** … or to a Slop-Party, which has its own */
  let lastParty = false;
  /** main panel or the AI moderator submenu */
  let view: 'main' | 'mod' = 'main';
  /** the switches (or the moderator alone) and the moderator's settings: components, updated in place */
  const switches = h('div.remote-switches');
  const modPanel = h('div.mod-settings');
  /** the game list's heading with its sort menu, and this phone's order (until the page is left) */
  const sortBar = h('div.game-sort-bar');
  let sort = standardSort();
  /** a Slop-Party: its setup in the lobby, the drawn game between two rounds */
  const partySetup = h('div.party-setup');
  const partyRound = h('div');
  let settingsNo = 0;
  /** "Weiter" or "Zurück" + "Spiel starten": always in reach at the bottom of the sheet */
  const dock = h('div.remote-dock.dock-row');
  /** the lobby's step on screen, and where the game list was scrolled to when it was left */
  let lastSetup = false;
  let pickScroll = 0;
  // made once per opened sheet: a room message between the two taps re-renders the panel, and a new
  // button would ask "Sicher?" again
  let closeLobbyBtn: HTMLElement;
  let abortBtn: HTMLElement;
  const kickBtns = new Map<string, HTMLElement>();
  function kickBtn(p: RoomPlayer): HTMLElement {
    const key = `${p.id} ${p.name}`;
    const btn = kickBtns.get(key) ?? kickButton(p, vip);
    kickBtns.set(key, btn);
    return btn;
  }

  // TV sound: built once and updated in place – the lobby panel re-renders often, a slider being
  // dragged must not be replaced (or moved) under the finger
  const tvSound = (kind: SoundKind) => {
    let dragging = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let sentAt = 0;
    const row = soundRow(kind, {
      toggle: () => vip({ t: kind }),
      // at most ~8 commands a second while dragging, the last value always goes out
      setVolume: () => {
        timer ??= setTimeout(
          () => {
            timer = null;
            sentAt = Date.now();
            vip({ t: `${kind}Vol`, vol: Number(row.slider.value) });
          },
          Math.max(0, 120 - (Date.now() - sentAt)),
        );
      },
    });
    row.slider.addEventListener('pointerdown', () => {
      dragging = true;
    });
    // (the slider stays where it was let go: the TV answers with its new volume)
    for (const ev of ['pointerup', 'pointercancel', 'change'])
      row.slider.addEventListener(ev, () => {
        dragging = false;
      });
    return {
      el: row.el,
      show() {
        const state = room()?.vip?.[kind];
        // without a TV there is nothing to drag either
        if (state && (dragging || timer)) return;
        row.show(state ?? null);
      },
    };
  };
  const tvMusic = tvSound('music');
  const tvSfx = tvSound('sfx');
  const tvGenres = genrePicker((genre, on) => vip({ t: 'genre', genre, on }));
  const noTv = h('div.sound-note', t('remote.noTv'));
  const sound = h('div.remote-sound', tvMusic.el, tvSfx.el, tvGenres.el, noTv);
  /** the room message without the sound state: a volume echo alone doesn't re-render the panel */
  let lastRoomKey = '';
  const roomKey = (r: PlayerRoomMsg) =>
    JSON.stringify({ ...r, vip: r.vip && { ...r.vip, music: undefined, sfx: undefined } });

  /** Shows the TV's sound as it reported it (without a TV: disabled, with a hint). */
  function updateSound() {
    tvMusic.show();
    tvSfx.show();
    tvGenres.show(room()?.vip?.music?.genres ?? null);
    noTv.classList.toggle('hidden', !!room()?.tv);
  }

  /** (a wish for the moderator typed but not confirmed yet is sent) */
  const leaveMod = () => draw(modPanel, null);

  function openMod() {
    view = 'mod';
    render();
  }

  function closeMod() {
    leaveMod();
    view = 'main';
    lastPhase = null;
    render();
  }

  function close() {
    leaveMod();
    draw(sortBar, null);
    view = 'main';
    sheet?.remove();
    sheet = null;
  }

  function open() {
    closeLobbyBtn = confirmBtn('btn.block.red', t('lobby.close'), () => vip({ t: 'closeLobby' }));
    abortBtn = confirmBtn('btn.block.red', t('game.abort'), () => vip({ t: 'abort' }));
    kickBtns.clear();
    body = h('div.sheet-body.remote');
    sheetEl = h(
      'div.panel.sheet',
      h('button.btn.ghost.small.sheet-close', { onclick: close }, '✕'),
      body,
      dock,
    );
    const bg = h(
      'div.sheet-bg',
      {
        onclick: (e) => {
          if (e.target === bg) close();
        },
      },
      sheetEl,
    );
    sheet = bg;
    document.body.append(bg);
    closeOnBack(bg, close);
    lastPhase = null;
    view = 'main';
    pickScroll = 0;
    render();
  }

  /** The lobby's docked buttons (updated in place: a tap during a room message still counts). */
  function renderDock(r: PlayerRoomMsg, setup: boolean, ready: boolean) {
    const gameId = r.selectedGame;
    const party = r.vip?.partySetup.on ? r.vip.partySetup : null;
    const step = (on: boolean) => vip({ t: 'lobbyStep', setup: on });
    draw(
      dock,
      setup ? (
        <>
          <button key="back" class="btn ghost" onClick={() => step(false)}>
            ◀ {t('common.back')}
          </button>
          <button
            key="start"
            class="btn yellow"
            disabled={!ready}
            onClick={() => vip({ t: 'start', gameId, settings: settings.values(gameId) })}
          >
            <Emoji e="▶️" size={20} /> {t('lobby.start')}
          </button>
        </>
      ) : party ? (
        <button
          key="party"
          class="btn yellow"
          disabled={!partyReady(party, r.vip!.games, r.players)}
          onClick={() => vip({ t: 'party', a: 'start' })}
        >
          <Emoji e="▶️" size={20} /> {t('party.start')}
        </button>
      ) : (
        <button key="next" class="btn yellow" onClick={() => step(true)}>
          {t('lobby.next')} <Emoji e="▶️" size={20} />
        </button>
      ),
    );
  }

  /** Step 2: the selected game, its teams and settings. */
  function setupStep(r: PlayerRoomMsg, games: GameInfo[]): (HTMLElement | null)[] {
    const gid = r.selectedGame;
    const game = games.find((g) => g.id === gid);
    const form = h('div.settings');
    const refresh = () => renderDock(r, true, !game?.untranslated && settings.valid(gid));
    if (game?.untranslated)
      form.append(
        h('div.untranslated-hint', t('lobby.untranslatedText', { language: t('_language') })),
      );
    else settings.form(form, gid, refresh);
    refresh();
    const teamTools = h('div.row.wrap');
    draw(teamTools, <TeamTools teams={r.teams} send={vip} />);
    return [
      game
        ? h(
            'div.remote-setup-title',
            gameIcon(game.id, 40, game.icon),
            h('div', h('h2', game.name, betaBadge(game.beta)), h('div.muted', game.tagline)),
          )
        : null,
      teamTools,
      h('h3', t('lobby.settings')),
      form,
    ];
  }

  /**
   * Inviting from the phone (no TV with its QR code needed): the code, the share sheet (or copying
   * the link) and the QR code to show around the table.
   */
  function invite(r: PlayerRoomMsg, joinUrl: string, code: string): HTMLElement {
    const link = lobbyLink(joinUrl, code);
    const qr = h('img.remote-qr.hidden', { alt: link, src: qrSrc(link) });
    return h(
      'div.remote-invite',
      h('div.remote-invite-code', h('span.muted', t('remote.inviteCode')), h('b', code)),
      h(
        'div.row',
        h(
          'button.btn.small.cyan',
          { onclick: () => shareLink(link, t('remote.shareText', { code })) },
          emojiImg('✉️', 18),
          t('remote.share'),
        ),
        h(
          'button.btn.small.ghost',
          {
            'aria-label': t('remote.qr'),
            title: t('remote.qr'),
            onclick: () => qr.classList.toggle('hidden'),
          },
          emojiImg('🔳', 18),
        ),
        tvButton(r),
      ),
      r.vip?.locked ? h('div.muted.small-hint', t('lobby.lockOn')) : null,
      qr,
    );
  }

  /**
   * The lobby's players: "+ Bot" to try games out, ✕ removes a bot at once and signs a person out
   * (after a second tap) – like the TV's kick mode. The VIP's own phone has no ✕.
   */
  function players(r: PlayerRoomMsg): HTMLElement {
    const bots = r.players.filter((p) => p.bot).length;
    const list = h('div.remote-players');
    for (const p of r.players) {
      const self = p.id === me();
      list.append(
        h('div.remote-player', faceEl(p, 28), h('span.grow', p.name), self ? null : kickBtn(p)),
      );
    }
    const addBot = h(
      'button.btn.small.ghost',
      { title: t('lobby.addBotHint'), onclick: () => vip({ t: 'addBot' }) },
      emojiImg('🤖', 18),
      t('remote.addBot'),
    ) as HTMLButtonElement;
    addBot.disabled = bots >= MAX_BOTS;
    // (a Slop-Party brings the bots it needs)
    addBot.classList.toggle('hidden', !!r.vip?.partySetup.on);
    return h(
      'div.remote-players-box',
      h('h3', h('span', `${t('lobby.players')} (${r.players.length})`), addBot),
      list,
    );
  }

  /** The heading of the game list, with its sort menu. */
  function renderSort(remote: NonNullable<PlayerRoomMsg['vip']>) {
    draw(
      sortBar,
      <GameSortBar
        title={t(remote.partySetup.on ? 'party.pool' : 'lobby.chooseGame')}
        sort={sort}
        onSort={(s) => {
          sort = s;
          render();
        }}
      />,
    );
  }

  /** The games: one to pick, or the pool of a Slop-Party. */
  function gameCards(r: PlayerRoomMsg, remote: NonNullable<PlayerRoomMsg['vip']>): HTMLElement {
    const party = remote.partySetup.on ? remote.partySetup : null;
    const games = h('div.remote-games');
    for (const g of sortGames(remote.games, sort, t('_locale'))) {
      // no content in this language yet: greyed out (the TV explains it when picked)
      const card = h(
        `button.card.remote-game${!party && g.id === r.selectedGame ? '.selected' : ''}${g.untranslated ? '.untranslated' : ''}`,
        {
          onclick: () =>
            party ? togglePool(party, g.id, vip) : vip({ t: 'select', gameId: g.id }),
        },
        gameIcon(g.id, 28, g.icon),
        h('span', g.name, betaBadge(g.beta), sortValue(g, sort)),
        favButton(g.favorite, () => vip({ t: 'favorite', gameId: g.id, on: !g.favorite })),
      );
      poolLook(card, g.id, party);
      games.append(card);
    }
    return games;
  }

  function render(): void {
    const r = room();
    if (!sheet || !r?.vip) return;
    if (view === 'mod') return renderMod();
    const remote = r.vip;
    const setup = r.phase === 'lobby' && remote.setup;
    // the sheet scrolls: another step starts at its top, back in the list it is where it was
    let scroll = sheetEl.scrollTop;
    if (setup !== lastSetup) {
      if (setup) pickScroll = scroll;
      scroll = !setup && r.phase === 'lobby' ? pickScroll : 0;
      lastSetup = setup;
    }
    dock.classList.toggle('hidden', r.phase !== 'lobby');
    lastPhase = r.phase;
    lastGame = r.selectedGame;
    lastPaused = r.paused;
    lastLocked = remote.locked;
    clear(body);
    if (setup || (r.phase !== 'lobby' && r.phase !== 'party')) draw(sortBar, null);
    // (the next round starts with its settings and the pool closed)
    if (r.phase !== 'party') draw(partyRound, null);
    if (!setup) body.append(h('h2', emojiImg('⭐', 22), ` ${t('remote.title')}`));
    updateSound();

    if (setup) append(body, setupStep(r, remote.games));
    else if (r.phase === 'lobby') {
      renderDock(r, false, true);
      body.append(invite(r, remote.joinUrl, remote.code));
      const party = remote.partySetup;
      if (party.on)
        draw(
          partySetup,
          <>
            <PartyOptions party={party} send={vip} />
            <PartyGroups party={party} games={remote.games} send={vip} />
            <PartyHint party={party} games={remote.games} players={r.players} />
          </>,
        );
      renderSort(remote);
      draw(switches, <LobbySwitches lobby={remote} send={vip} onModerator={openMod} />);
      // append() skips the missing parts (the DOM's own append would print "null")
      append(body, [
        // the lobby's options in one group at the top, all the same size (the code itself is in
        // the invite above), the TV's sound right below
        switches,
        h('h3', t('remote.sound')),
        sound,
        players(r),
        party.on ? h('h3', t('party.mode')) : null,
        party.on ? partySetup : null,
        sortBar,
        gameCards(r, remote),
        closeLobbyBtn,
      ]);
    } else if (r.phase === 'game') {
      append(body, [
        remote.pausable
          ? r.paused
            ? h(
                'button.btn.block.yellow',
                { onclick: () => vip({ t: 'resume' }) },
                ...iconText(t('game.resume')),
              )
            : h(
                'button.btn.block.ghost',
                { onclick: () => vip({ t: 'pause' }) },
                ...iconText(t('game.pause')),
              )
          : null,
        r.paused
          ? null
          : h(
              'button.btn.block.cyan',
              { onclick: () => vip({ t: 'next' }) },
              ...iconText(t('game.skip')),
            ),
        abortBtn,
      ]);
    } else if (r.phase === 'party' && r.party) {
      renderSort(remote);
      draw(
        partyRound,
        <PartyRound
          party={r.party}
          pool={remote.partySetup}
          games={remote.games}
          cards={gameCards(r, remote)}
          sortBar={sortBar}
          settings={settings}
          settingsNo={settingsNo}
          send={vip}
        />,
      );
      body.append(partyRound);
    } else {
      append(body, [
        h('button.btn.block.cyan', { onclick: () => vip({ t: 'next' }) }, t('common.next')),
        // (after a game of a Slop-Party its table comes next)
        remote.canAgain && !r.party
          ? h(
              'button.btn.block.yellow',
              { onclick: () => vip({ t: 'again' }) },
              t('statsScreen.again'),
            )
          : null,
        r.party
          ? null
          : h(
              'button.btn.block.ghost',
              { onclick: () => vip({ t: 'lobby' }) },
              t('statsScreen.lobby'),
            ),
      ]);
    }
    // in a game and after it: the moderator and the sound below the game's buttons (in the lobby
    // they are with the lobby's options at the top)
    switches.classList.toggle('large', r.phase !== 'lobby');
    if (r.phase !== 'lobby') {
      draw(
        switches,
        <>
          <ModeratorSwitch info={remote.moderator} onClick={openMod} />
          <LockSwitch locked={remote.locked} send={vip} />
        </>,
      );
      append(body, [tvButton(r, true), switches, h('h3', t('remote.sound')), sound]);
    }
    sheetEl.scrollTop = scroll;
  }

  /**
   * 📺 the TV picture on this screen: next to the QR code in the lobby, a `large` button in a game.
   * Yellow while the game happens on a shared screen and the picture isn't shown.
   */
  function tvButton(r: PlayerRoomMsg, large = false): HTMLElement {
    const on = tv.shown();
    const look = r.selectedScreen === 'shared' && !on ? 'yellow' : on ? 'cyan' : 'ghost';
    return h(
      `button.btn.${large ? 'block' : 'small'}.${look}.tv-btn`,
      {
        'aria-label': t('viewer.toggle'),
        title: t('viewer.toggle'),
        'aria-pressed': String(on),
        // the picture would open behind the remote
        onclick: () => {
          close();
          tv.toggle();
        },
      },
      emojiImg('📺', large ? 20 : 18),
      large ? ` ${t('viewer.badge')}` : null,
    );
  }

  /** The AI moderator submenu: everything the TV's 🎙️ modal offers. */
  function renderMod(): void {
    const info = room()?.vip?.moderator;
    if (!info) {
      leaveMod();
      view = 'main';
      return render();
    }
    dock.classList.add('hidden');
    draw(modPanel, <ModeratorPanel info={info} send={vip} />);
    if (!modPanel.isConnected)
      clear(body).append(
        h('button.btn.small.ghost', { onclick: closeMod }, `← ${t('common.back')}`),
        h('h2', emojiImg('🎙️', 22), ` ${t('moderator.title')}`),
        modPanel,
      );
  }

  return {
    open,
    close,
    /** room message arrived */
    onRoom() {
      const r = room();
      const party = !!r?.vip?.partySetup.on;
      if (r?.vip && lastRating !== null && (r.vip.rating !== lastRating || party !== lastParty)) {
        // the 18+ sets come or go, other sets are selected: fetch the settings again
        settings.forget();
        lastGame = null;
      }
      if (r?.vip) {
        lastRating = r.vip.rating;
        lastParty = party;
      }
      const started = r?.phase === 'game' && roomPhase !== 'game';
      roomPhase = r?.phase ?? null;
      if (!sheet) return;
      // a game starts: the phone is needed to play (the button opens the remote again)
      if (!r?.vip || started) return close();
      updateSound();
      const key = roomKey(r);
      if (key === lastRoomKey) return;
      lastRoomKey = key;
      if (view === 'mod') return render();
      if (
        r.phase !== lastPhase ||
        r.selectedGame !== lastGame ||
        r.paused !== lastPaused ||
        r.vip.locked !== lastLocked ||
        r.phase === 'lobby' ||
        r.phase === 'party'
      )
        render();
    },
    onSettings(m: SettingsMsg) {
      settings.onSettings(m);
      settingsNo++;
      if (view === 'main' && room()?.selectedGame === m.gameId) render();
    },
  };
}
