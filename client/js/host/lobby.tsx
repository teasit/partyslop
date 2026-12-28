import { h, clear, toast, type Child } from '../common/dom.js';
import { copyLink, lobbyLink, qrSrc } from '../common/share.js';
import { t } from '../common/i18n.js';
import { betaBadge, confirmBtn, favButton } from '../common/ui.js';
import type { HostApi } from '../common/api.js';
import type { HostScreen } from './main.js';
import {
  MAX_BOTS,
  type HostRoomMsg,
  type HostToServer,
  type RoomPlayer,
} from '/shared/protocol.js';
import {
  draw,
  ExtraSwitch,
  gameSettings,
  kickButtons,
  LobbySwitches,
  ModeratorPanel,
  TeamTools,
} from '../ui/lobby.js';
import { GameSortBar, sortValue } from '../ui/game-sort.js';
import { sortGames, standardSort } from '../common/game-sort.js';
import {
  PartyGroups,
  PartyHint,
  PartyOptions,
  partyReady,
  poolLook,
  togglePool,
} from '../ui/party.js';
import { wordmark } from '../common/brand.js';

/**
 * Keeps elements by id for as long as what they were made from stays the same. A room message
 * (somebody joins, a game is picked, a switch is pressed) leaves nearly everything on screen as it
 * is: making 40 cards and painting every face again for it is a hitch on a weak TV box. (A new
 * look repaints a face in place, refreshChangedPlayers.)
 */
function keeper() {
  const kept = new Map<string, { el: HTMLElement; from: string }>();
  return {
    get(id: string, data: unknown, make: () => HTMLElement): HTMLElement {
      const from = JSON.stringify(data);
      const old = kept.get(id);
      if (old?.from === from) return old.el;
      const el = make();
      kept.set(id, { el, from });
      return el;
    },
    /** forgets all others */
    keep(ids: Set<string>) {
      for (const id of kept.keys()) if (!ids.has(id)) kept.delete(id);
    },
  };
}

/** `els` as the children of `el` – untouched if they are already (animations, the layout). */
function setChildren(el: HTMLElement, els: HTMLElement[]) {
  if (el.childNodes.length === els.length && els.every((x, i) => el.childNodes[i] === x)) return;
  el.replaceChildren(...els);
}

type Game = HostRoomMsg['games'][number];

/** "This game has not been translated to <language> yet …" */
const untranslatedText = (repoUrl: string | undefined) =>
  t('errors.untranslated', { language: t('_language'), url: repoUrl || '' });

/**
 * The cards of the games: to pick one in the lobby – or, in a Slop-Party (`partySetup.on`), its
 * pool, there and between two rounds (./party.tsx). `onPick`: a click on a card outside of a party.
 */
export function gamePicker(api: HostApi, onPick?: (gameId: string) => void) {
  // columns of their own, filled row by row: a two-line name makes only its own tile taller
  const cols = Array.from({ length: 4 }, () => h('div.game-col'));
  const cards = keeper();
  let room: HostRoomMsg;
  // this screen's own order, until the page is left
  let sort = standardSort();
  let selectedCard: HTMLElement | null = null;
  const bar = h('div.game-sort-bar');
  const el = h('div.game-picker', ...cols);
  /** (the card on screen, if nothing in the game changed) */
  const card = (g: Game) =>
    cards.get(g.id, [g, sort.by], () =>
      h(
        // no content in this language yet: greyed out, still selectable (shows why it can't start)
        `div.card.game-card${g.untranslated ? '.untranslated' : ''}`,
        {
          title: g.untranslated ? untranslatedText(room.repoUrl) : null,
          onclick: () => {
            if (!room.partySetup.on) return onPick?.(g.id);
            api.audio.click();
            togglePool(room.partySetup, g.id, (m) => api.send(m));
          },
        },
        api.gameIcon(g.id, 40, g.icon),
        h('div.gname', g.name, betaBadge(g.beta)),
        sortValue(g, sort),
        favButton(g.favorite, () => api.send({ t: 'favorite', gameId: g.id, on: !g.favorite })),
      ),
    );
  /** Shows the games and marks the selected one, or the pool. */
  function update(r: HostRoomMsg) {
    room = r;
    const party = r.partySetup.on ? r.partySetup : null;
    draw(
      bar,
      <GameSortBar
        title={t(party ? 'party.pool' : 'lobby.chooseGame')}
        sort={sort}
        onSort={(s) => {
          api.audio.click();
          sort = s;
          update(room);
          el.scrollTop = 0;
        }}
      />,
    );
    const games = sortGames(r.games, sort, t('_locale'));
    const tiles = games.map(card);
    cols.forEach((col, c) =>
      setChildren(
        col,
        tiles.filter((_, i) => i % cols.length === c),
      ),
    );
    cards.keep(new Set(r.games.map((g) => g.id)));
    selectedCard = null;
    games.forEach((g, i) => {
      const selected = !party && g.id === r.selectedGame;
      tiles[i].classList.toggle('selected', selected);
      poolLook(tiles[i], g.id, party);
      if (selected) selectedCard = tiles[i];
    });
  }
  return {
    el,
    bar,
    update,
    selected: () => selectedCard,
    /** (the open menu listens on the whole page) */
    destroy: () => draw(bar, null),
  };
}

/**
 * Lobby: join info (QR + code) on the left, the connected players on the right and in between two
 * steps: 1. pick a game ("Next") → 2. its settings and – for team games – the teams ("Start").
 * Kick mode signs out single players (or all of them); profiles are managed on the admin page.
 */
export function mountLobby(el: HTMLElement, api: HostApi): HostScreen {
  const { audio, faceEl, emojiImg, gameIcon } = api;
  el.classList.add('lobby');

  const send = (cmd: HostToServer) => {
    audio.click();
    api.send(cmd);
  };
  const settings = gameSettings((m) => api.send(m), { click: () => audio.click() });
  let room: HostRoomMsg | null = null;
  let shownPlayers = new Set<string>();
  // what is on screen, kept while nothing in it changed (keeper below)
  const rows = keeper();
  const kickBtn = kickButtons(send);
  const title = keeper();
  /**
   * pick = the game list, setup = settings (+ teams) of the selected game – the room's step
   * (HostRoomMsg.setup): every screen shows the same, and the players pick teams only in setup
   */
  let step: 'pick' | 'setup' = 'pick';

  // -------------------------------------------------------------- left
  const qrImg = h('img.px', { alt: 'QR' });
  // a locked lobby: a lock over the faded code
  const qrEl = h('div.qr', qrImg, h('div.qr-lock', emojiImg('🔒', 96)));
  const urlEl = h('div.url');
  const codeEl = h('div.code');
  const warnEl = h('div.warn.hidden', t('lobby.localhostWarn'));
  const actions = h('div.lobby-actions');
  // closes this lobby: all phones are sent back to the start page
  const closeBtn = confirmBtn('btn.red.small.lobby-close', t('lobby.close'), () =>
    api.send({ t: 'closeLobby' }),
  );

  const head = h('div.lobby-head', wordmark('logo'), h('div.tagline', t('app.tagline')));
  // the running version (image tag) in grey in the top-left corner – only with SHOW_VERSION
  const versionEl = h('div.lobby-version.hidden');
  const left = h(
    'div.left',
    h(
      'div.panel.join-panel',
      // the lobby code on top, the QR code and the server's address below it
      codeEl,
      qrEl,
      urlEl,
      warnEl,
      actions,
      closeBtn,
    ),
  );

  // ------------------------------------------------------------ right: players (or teams)
  const playersGrid = h('div.players-grid');
  const playersCount = h('span.muted');
  const teamTools = h('div.team-tools.hidden');
  // bots (server/lobbybots.ts) fill up the lobby to try out games
  const addBotBtn = h(
    'button.btn.ghost.small.add-bot',
    {
      title: t('lobby.addBotHint'),
      onclick: () => {
        audio.click();
        api.send({ t: 'addBot' });
      },
    },
    emojiImg('🤖', 18),
    '+',
  );
  const playersPanel = h(
    'div.panel.players-panel',
    h('h3', h('span', t('lobby.players')), h('span.row', playersCount, addBotBtn)),
    teamTools,
    playersGrid,
  );

  // ----------------------------------------------------- middle, step 1: pick a game
  const picker = gamePicker(api, (gameId) => {
    // a second click on the selected game goes on to its settings
    if (gameId === room?.selectedGame) return setStep('setup');
    audio.click();
    api.send({ t: 'select', gameId });
  });
  // the tiles show icon and name only: the selected game's tagline and players are down here
  const picked = h('div.picked');
  const nextHint = h('span.picked-hint');
  const nextBtn = h(
    'button.btn.big.yellow',
    { onclick: () => setStep('setup') },
    t('lobby.next'),
    emojiImg('▶️', 28),
  );
  // a Slop-Party: its rounds and teams, and the cards show its pool instead of the selected game
  const partyEl = h('div.party-setup.hidden');
  const partyHint = h('div.party-hints');
  const partyBtn = h(
    'button.btn.big.yellow',
    { onclick: () => send({ t: 'party', a: 'start' }) },
    emojiImg('▶️', 28),
    t('party.start'),
  );
  const pickDock = h('div.start-row.dock-row', picked, nextBtn);
  const pickPanel = h('div.panel.game-panel.pick-panel', partyEl, picker.bar, picker.el, pickDock);

  // ----------------------------------------------- middle, step 2: settings (+ teams)
  const setupTitle = h('div.setup-title');
  const settingsEl = h('div.settings');
  const startHint = h('div.muted');
  const startBtn = h(
    'button.btn.big.yellow',
    { onclick: start },
    emojiImg('▶️', 28),
    t('lobby.start'),
  );
  const backBtn = h('button.btn.ghost', { onclick: () => setStep('pick') }, '◀ ', t('common.back'));
  const setupPanel = h(
    'div.panel.game-panel.setup-panel.hidden',
    h('div.setup-head', setupTitle),
    settingsEl,
    h('div.start-row.dock-row', backBtn, h('div.grow'), startHint, startBtn),
  );

  el.append(
    versionEl,
    head,
    left,
    h('div.main', pickPanel, setupPanel),
    h('div.right', playersPanel),
  );

  /** "Weiter" / "Zurück" here: the room learns it (the other screens and the phones follow) */
  function setStep(s: 'pick' | 'setup') {
    if (s === step) return;
    audio.click();
    api.send({ t: 'lobbyStep', setup: s === 'setup' });
    showStep(s);
    (s === 'setup' ? startBtn : nextBtn).focus({ preventScroll: true });
  }

  function showStep(s: 'pick' | 'setup') {
    if (s === step) return;
    step = s;
    pickPanel.classList.toggle('hidden', s !== 'pick');
    setupPanel.classList.toggle('hidden', s !== 'setup');
    renderPlayers();
    if (s === 'setup') renderSettings();
    else updateStart();
  }

  // ------------------------------------------------------------ render
  /**
   * A player's row: the face (with its cosmetics, acting out emotes), name and title, the badges
   * and ✕ (not for the lobby's owner)
   */
  function playerRow(p: RoomPlayer): HTMLElement {
    const badges: Child[] = [];
    if (p.vip) badges.push(h('span.badge', { title: t('lobby.vip') }, emojiImg('⭐', 14)));
    if (p.reconnecting)
      badges.push(h('span.badge.blink', { title: t('lobby.reconnecting') }, emojiImg('📶', 14)));
    // the selected game needs motion sensors this phone doesn't have (or hasn't allowed yet)
    if (lacksMotion(p))
      badges.push(
        h(
          'span.badge',
          { title: t('lobby.noMotion') },
          emojiImg(p.motion === 'ask' ? '📱' : '📵', 14),
        ),
      );
    const row = h(
      `div.player-row${p.bot ? '.bot' : ''}${p.reconnecting ? '.offline' : ''}`,
      { 'data-pid': p.id },
      faceEl(p, 40),
      h(
        'div.player-row-text',
        h('div.player-row-name', h('span', p.name), ...badges),
        h('div.player-row-title', p.title?.text || ''),
      ),
      p.id === room?.owner ? null : kickBtn(p),
    );
    if (!shownPlayers.has(p.id)) row.classList.add('pop-in');
    return row;
  }

  /** The player's row – the one on screen, if nothing in it changed. */
  function rowOf(p: RoomPlayer, extra: string, wire?: (row: HTMLElement) => void): HTMLElement {
    const row = rows.get(p.id, [p, p.id === room?.owner, needsMotion(), extra], () => {
      const el = playerRow(p);
      wire?.(el);
      return el;
    });
    // one that stays may move to another place: it doesn't pop in again there
    if (shownPlayers.has(p.id)) row.classList.remove('pop-in');
    return row;
  }

  /** this screen has the owner's buttons (a TV, or the owner's lobby in the player page) */
  function controls(): boolean {
    const b = document.body.classList;
    return !b.contains('viewer') || b.contains('control');
  }

  /** The page around this screen when a PC plays there (window.psTeam, see tvview.ts). */
  function pcTeam() {
    try {
      const pc = window.parent !== window ? window.parent.psTeam : null;
      return pc?.on() ? pc : null;
    } catch {
      return null; // a page of another origin around us
    }
  }

  function needsMotion(): boolean {
    const g = room?.games.find((x) => x.id === room?.selectedGame);
    return !!g?.needs?.includes('motion');
  }

  function lacksMotion(p: RoomPlayer): boolean {
    return needsMotion() && p.motion !== 'ok' && p.motion !== 'unknown';
  }

  /** a Slop-Party with teams (its options have the tools for them) */
  const partyTeams = () => !!room?.partySetup.on && room.partySetup.teams > 0;

  function renderPlayers() {
    if (!room) return;
    // players whose phone is reconnecting keep their place (greyed out)
    const list = room.players.filter((p) => p.online || p.reconnecting);
    playersCount.textContent = String(list.length);
    // (a Slop-Party brings the bots it needs)
    addBotBtn.classList.toggle('hidden', room.partySetup.on);
    addBotBtn.disabled = list.filter((p) => p.bot).length >= MAX_BOTS;
    const here = new Set(list.map((p) => p.id));
    rows.keep(here);
    const teams = room.teams;
    const tools =
      step === 'setup' &&
      !partyTeams() &&
      !!teams &&
      (teams.optional || (teams.enabled && !!list.length));
    teamTools.classList.toggle('hidden', !tools);
    draw(teamTools, tools && <TeamTools teams={teams} send={send} />);
    // teams are decided on the settings page (step 2) – those of a Slop-Party hold for all games
    if ((step === 'setup' || partyTeams()) && teams?.enabled && list.length) {
      clear(playersGrid).classList.add('teams');
      // a PC plays: its page is this screen, the player joins a team with a click on it
      const pc = teams.picking ? pcTeam() : null;
      const cols = teams.list.map((tm) =>
        h(
          `div.team-col${pc ? '.pickable' : ''}`,
          {
            style: { '--team': tm.color },
            onclick: pc
              ? () => {
                  audio.click();
                  pc.pick(tm.id);
                }
              : null,
          },
          h('div.team-name', tm.name),
        ),
      );
      const free = h('div.team-col.free', h('div.team-name', t('lobby.noTeam')));
      if (pc) playersGrid.append(h('div.team-hint', t('player.pickTeam')));
      for (const p of list) {
        const a = rowOf(p, `teams ${teams.count}`, (row) =>
          // the owner's click moves a player to the next team (on a PC the column takes the others)
          row.addEventListener('click', (e) => {
            if ((e.target as HTMLElement).closest('.kick') || !controls()) return;
            e.stopPropagation();
            audio.click();
            api.send({
              t: 'setTeam',
              pid: p.id,
              team: p.team === null ? 0 : (p.team + 1) % teams.count,
            });
          }),
        );
        const col = (p.team !== null && cols[p.team]) || free;
        col.append(a);
      }
      playersGrid.append(...cols);
      // players without a team are balanced into the teams when the game starts
      if (free.childElementCount > 1) playersGrid.append(free);
    } else {
      playersGrid.classList.remove('teams');
      setChildren(
        playersGrid,
        list.length ? list.map((p) => rowOf(p, '')) : [h('div.empty.blink', t('lobby.noPlayers'))],
      );
    }
    shownPlayers = here;
  }

  /** A Slop-Party's setup, over the cards of the games. */
  function renderParty(r: HostRoomMsg) {
    const { partySetup: party, games, players } = r;
    partyEl.classList.toggle('hidden', !party.on);
    setChildren(pickDock, party.on ? [partyHint, partyBtn] : [picked, nextBtn]);
    if (!party.on) return;
    partyBtn.disabled = !partyReady(party, games, players);
    draw(partyHint, <PartyHint party={party} games={games} players={players} />);
    draw(
      partyEl,
      <>
        <PartyOptions party={party} send={send} />
        <PartyGroups party={party} games={games} send={send} />
      </>,
    );
  }

  function renderPicker() {
    if (!room) return;
    const r = room;
    picker.update(r);
    const sel = r.games.find((g) => g.id === r.selectedGame);
    setChildren(setupTitle, sel ? [title.get('setup', sel, () => gameTitle(sel))] : []);
    setChildren(picked, sel ? [title.get('pick', sel, () => pickedGame(sel))] : []);
  }

  const range = (g: Game) => t('lobby.playerRange', { min: g.minPlayers, max: g.maxPlayers });

  /** The selected game in full, on top of its settings. */
  const gameTitle = (g: Game) =>
    h(
      'div.game-title',
      gameIcon(g.id, 40, g.icon),
      h('div', h('h3', g.name, betaBadge(g.beta)), h('div.muted', `${g.tagline} · ${range(g)}`)),
    );

  /** … and beside "Next": the same, with what the start still needs. */
  const pickedGame = (g: Game) =>
    h(
      'div.game-title',
      gameIcon(g.id, 40, g.icon),
      h(
        'div',
        h('h3', g.name, betaBadge(g.beta)),
        h('div.muted', g.tagline),
        h('div.picked-info', h('span.picked-range', range(g)), nextHint),
      ),
    );

  function renderSettings() {
    if (!room) return;
    const gid = room.selectedGame;
    const keepScroll = settingsEl.scrollTop;
    requestAnimationFrame(() => {
      settingsEl.scrollTop = keepScroll;
    });
    if (room.games.find((g) => g.id === gid)?.untranslated) {
      clear(settingsEl).append(untranslatedNote());
      updateStart();
      return;
    }
    // while the games are picked the form is out of sight: only what the start needs to know
    if (step === 'setup' || !settings.values(gid)) settings.form(settingsEl, gid, updateStart);
    updateStart();
  }

  function updateStart() {
    if (!room) return;
    const r = room;
    const g = r.games.find((x) => x.id === r.selectedGame);
    const online = room.players.filter((p) => p.online && !p.watching).length;
    let ok = !!g && online >= g.minPlayers && !g.untranslated;
    const lacking = room.players.filter((p) => p.online && lacksMotion(p)).map((p) => p.name);
    startHint.textContent = g?.untranslated
      ? t('lobby.untranslatedShort', { language: t('_language') })
      : g && online < g.minPlayers
        ? t('lobby.needPlayers', { n: g.minPlayers })
        : lacking.length
          ? t('lobby.noMotionHint', { names: lacking.join(', ') })
          : // a TV without buttons (./pair.ts): where the game starts instead
            document.body.classList.contains('paired')
            ? t('pair.start')
            : '';
    nextHint.textContent = startHint.textContent;
    if (!g?.untranslated && !settings.valid(room.selectedGame)) ok = false;
    startBtn.disabled = !ok;
  }

  /** The settings step of a game without content in this language: why, and where to help. */
  function untranslatedNote(): HTMLElement {
    const url = room?.repoUrl || '';
    return h(
      'div.untranslated-note',
      emojiImg('🌍', 48),
      h('h3', t('lobby.untranslatedTitle')),
      h('p', t('lobby.untranslatedText', { language: t('_language') })),
      url ? h('p.url', url.replace(/^https?:\/\//, '')) : '',
    );
  }

  function start() {
    if (!room) return;
    audio.unlock();
    audio.blip();
    api.send({
      t: 'start',
      gameId: room.selectedGame,
      settings: settings.values(room.selectedGame),
    });
  }

  // ------------------------------------------------------- AI moderator modal
  let modModal: HTMLElement | null = null;
  let modBody: HTMLElement | null = null;
  function openMod() {
    audio.click();
    modBody = h('div.modal-body.mod-settings');
    const modal = h(
      'div.modal-bg',
      {
        onclick: (e) => {
          if (e.target === modal) closeMod();
        },
      },
      h(
        'div.panel.modal',
        h(
          'div.modal-head',
          h('h2', emojiImg('🎙️', 28), ' ', t('moderator.title')),
          h('button.btn.ghost.small', { onclick: closeMod }, t('common.close')),
        ),
        modBody,
      ),
    );
    modModal = modal;
    document.body.append(modal);
    renderMod();
  }
  function closeMod() {
    // (a wish typed but not confirmed yet is sent)
    if (modBody) draw(modBody, null);
    modModal?.remove();
    modModal = modBody = null;
  }
  function renderMod() {
    const info = room?.moderator;
    if (!modBody) return;
    if (!info) return closeMod();
    draw(modBody, <ModeratorPanel info={info} send={send} />);
  }

  return {
    // emotes may land anywhere in the lobby, over the players and the game list too: it is the
    // place to fool around in, nothing there has to be read in a hurry
    emoteScenery: () => [el],
    update(r: HostRoomMsg) {
      const first = !room;
      const prevGame = room?.selectedGame;
      const prevRating = room?.rating;
      const prevParty = room?.partySetup.on;
      room = r;
      // another rating: other content sets are offered and selected
      // (a Slop-Party has settings of its own)
      const other =
        (prevRating && prevRating !== r.rating) || (room && prevParty !== r.partySetup.on);
      if (other) settings.forget();
      showStep(r.setup ? 'setup' : 'pick');
      // the QR code leads straight into this lobby: <joinUrl>/<code>
      const joinWithCode = lobbyLink(r.joinUrl, r.code);
      if (qrImg.dataset.url !== joinWithCode) {
        qrImg.dataset.url = joinWithCode;
        qrImg.src = qrSrc(joinWithCode);
      }
      urlEl.textContent = r.joinUrl.replace(/^https?:\/\//, '');
      codeEl.textContent = r.code;
      qrEl.classList.toggle('locked', r.locked);
      versionEl.textContent = r.version || '';
      versionEl.classList.toggle('hidden', !r.version);
      warnEl.classList.toggle('hidden', !/\/\/(localhost|127\.)/.test(r.joinUrl));
      draw(
        actions,
        <LobbySwitches lobby={r} send={send} onModerator={openMod}>
          <ExtraSwitch
            icon="📋"
            label={t('lobby.copyLink')}
            onClick={() => {
              audio.click();
              void copyLink(lobbyLink(r.joinUrl, r.code));
            }}
          />
        </LobbySwitches>,
      );
      renderMod();
      renderPlayers();
      renderPicker();
      renderParty(r);
      if (first || prevGame !== r.selectedGame || other) {
        const sel = r.games.find((g) => g.id === r.selectedGame);
        // picked (here or on the VIP remote) a game that has no content in this language yet
        if (!first && sel?.untranslated)
          toast(untranslatedText(r.repoUrl), { cls: 'err', icon: emojiImg('🌍', 28), ms: 7000 });
        renderSettings();
        // picked on a phone (VIP remote): the TV list follows so everyone sees the choice
        picker
          .selected()
          ?.scrollIntoView({ behavior: first ? 'auto' : 'smooth', block: 'nearest' });
      } else updateStart();
    },
    onSettingsChanged: (gameId: string) => settings.changed(gameId, room?.selectedGame === gameId),
    onSettings(m) {
      settings.onSettings(m);
      if (room?.selectedGame === m.gameId) renderSettings();
    },
    destroy() {
      closeMod();
      picker.destroy();
    },
  };
}
