import { h, clear, append } from '../common/dom.js';
import { t } from '../common/i18n.js';
import { emojiImg, faceEl, gameIcon, iconText } from '../common/pixel.js';
import { confirmBtn, betaBadge, favButton, trackName } from '../common/ui.js';
import { lobbyLink, qrSrc, shareLink } from '../common/share.js';
import {
  draw,
  gameSettings,
  kickButton,
  LobbySwitches,
  ModeratorPanel,
  ModeratorSwitch,
  TeamTools,
} from '../ui/lobby.js';
import {
  MAX_BOTS,
  type HostToServer,
  type PlayerRoomMsg,
  type PlayerToServer,
  type Rating,
  type SettingsMsg,
} from '/shared/protocol.js';

/** What the remote can send to the TV: host commands plus the sound toggles. */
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
 * The lobby owner also gets a submenu with the AI moderator settings (like the TV's 🎙️ modal),
 * in every phase, so it can be tuned while playing.
 */
export function createRemote({
  send,
  room,
  me,
}: {
  send: (m: PlayerToServer) => void;
  room: () => PlayerRoomMsg | null;
  /** this phone's profile id (its own row gets no ✕) */
  me: () => string | null;
}): Remote {
  const vip = (cmd: RemoteCmd | HostToServer) => send({ t: 'vip', cmd });
  const settings = gameSettings(vip);
  let sheet: HTMLElement | null = null;
  let body: HTMLElement = h('div');
  let lastPhase: string | null = null;
  let lastGame: string | null = null;
  let lastPaused = false;
  /** the lobby's rating the cached settings belong to (18+ sets come and go, kids sets are selected or not) */
  let lastRating: Rating | null = null;
  /** main panel or the AI moderator submenu */
  let view: 'main' | 'mod' = 'main';
  /** the switches (or the moderator alone) and the moderator's settings: components, updated in place */
  const switches = h('div.remote-switches');
  const modPanel = h('div.mod-settings');

  // TV sound: built once and updated in place – the lobby panel re-renders often, a slider being
  // dragged must not be replaced (or moved) under the finger
  const musicTrack = h('span.remote-track-name');
  const musicToggle = h('button.btn.small.ghost', { onclick: () => vip({ t: 'music' }) });
  const musicPct = h('span.remote-music-pct');
  let dragging = false;
  let volTimer: ReturnType<typeof setTimeout> | null = null;
  let volSentAt = 0;
  const sendVol = () => {
    volTimer = null;
    volSentAt = Date.now();
    vip({ t: 'musicVol', vol: Number(musicSlider.value) });
  };
  const musicSlider = h('input.music-slider', {
    type: 'range',
    min: '0',
    max: '100',
    step: '10',
    'aria-label': t('music.volume'),
    oninput: () => {
      const v = Number(musicSlider.value);
      musicSlider.style.setProperty('--fill', `${v}%`);
      musicPct.textContent = `${v}%`;
      // at most ~8 commands a second while dragging, the last value always goes out
      if (!volTimer) volTimer = setTimeout(sendVol, Math.max(0, 120 - (Date.now() - volSentAt)));
    },
  }) as HTMLInputElement;
  musicSlider.addEventListener('pointerdown', () => {
    dragging = true;
  });
  for (const ev of ['pointerup', 'pointercancel', 'change'])
    musicSlider.addEventListener(ev, () => {
      dragging = false;
      updateSound();
    });
  const sfxToggle = h(
    'button.btn.small.ghost',
    { onclick: () => vip({ t: 'sfx' }) },
    emojiImg('🔊', 18),
    t('remote.sfx'),
  );
  const trackLine = h(
    'div.remote-track',
    emojiImg('🎶', 18),
    h('span.muted', t('music.nowPlaying')),
    musicTrack,
  );
  const sound = h(
    'div.remote-sound',
    trackLine,
    h('div.remote-music-row', musicToggle, musicSlider, musicPct),
    h('div.row.wrap', sfxToggle),
  );
  /** the room message without the music state: a volume echo alone doesn't re-render the panel */
  let lastRoomKey = '';
  const roomKey = (r: PlayerRoomMsg) =>
    JSON.stringify({ ...r, vip: r.vip && { ...r.vip, music: undefined } });

  /** Shows the TV's music as it reported it (until it did: just the on/off switch). */
  function updateSound() {
    const m = room()?.vip?.music;
    for (const el of [trackLine, musicSlider, musicPct]) el.classList.toggle('hidden', !m);
    if (!m) {
      clear(musicToggle).append(emojiImg('🎵', 18), t('remote.music'));
      return;
    }
    musicTrack.textContent = trackName(m.track);
    clear(musicToggle).append(emojiImg(m.muted ? '🔇' : '🎵', 18));
    musicToggle.title = t(m.muted ? 'music.unmute' : 'music.mute');
    musicToggle.setAttribute('aria-label', musicToggle.title);
    if (dragging || volTimer) return;
    musicSlider.value = String(m.vol);
    musicSlider.style.setProperty('--fill', `${m.vol}%`);
    musicPct.textContent = `${m.vol}%`;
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
    view = 'main';
    sheet?.remove();
    sheet = null;
  }

  function open() {
    body = h('div.sheet-body.remote');
    const bg = h(
      'div.sheet-bg',
      {
        onclick: (e) => {
          if (e.target === bg) close();
        },
      },
      h('div.panel.sheet', h('button.btn.ghost.small.sheet-close', { onclick: close }, '✕'), body),
    );
    sheet = bg;
    document.body.append(bg);
    lastPhase = null;
    view = 'main';
    render();
  }

  /**
   * Inviting from the phone (no TV with its QR code needed): the code, the share sheet (or copying
   * the link) and the QR code to show around the table.
   */
  function invite(joinUrl: string, code: string): HTMLElement {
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
      ),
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
        h(
          'div.remote-player',
          faceEl(p, 28),
          h('span.grow', p.name),
          self ? null : kickButton(p, vip),
        ),
      );
    }
    const addBot = h(
      'button.btn.small.ghost',
      { title: t('lobby.addBotHint'), onclick: () => vip({ t: 'addBot' }) },
      emojiImg('🤖', 18),
      t('remote.addBot'),
    ) as HTMLButtonElement;
    addBot.disabled = bots >= MAX_BOTS;
    return h(
      'div.remote-players-box',
      h('h3', h('span', `${t('lobby.players')} (${r.players.length})`), addBot),
      list,
    );
  }

  function render(): void {
    const r = room();
    if (!sheet || !r?.vip) return;
    if (view === 'mod') return renderMod();
    const remote = r.vip;
    const keepScroll = body.scrollTop;
    lastPhase = r.phase;
    lastGame = r.selectedGame;
    lastPaused = r.paused;
    clear(body).append(h('h2', emojiImg('⭐', 22), ` ${t('remote.title')}`));
    updateSound();

    if (r.phase === 'lobby') {
      body.append(invite(remote.joinUrl, remote.code));
      const games = h('div.remote-games');
      for (const g of remote.games) {
        // no content in this language yet: greyed out (the TV explains it when picked)
        games.append(
          h(
            `button.card.remote-game${g.id === r.selectedGame ? '.selected' : ''}${g.untranslated || g.adultLocked ? '.untranslated' : ''}`,
            {
              onclick: () => vip({ t: 'select', gameId: g.id }),
            },
            gameIcon(g.id, 28, g.icon),
            h('span', g.name, betaBadge(g.beta)),
            favButton(g.favorite, () => vip({ t: 'favorite', gameId: g.id, on: !g.favorite })),
          ),
        );
      }
      const gid = r.selectedGame;
      const untranslated = !!remote.games.find((g) => g.id === gid)?.untranslated;
      const adultLocked = !!remote.games.find((g) => g.id === gid)?.adultLocked;
      const form = h('div.settings');
      const startBtn = h(
        'button.btn.block.yellow',
        {
          onclick: () => vip({ t: 'start', gameId: gid, settings: settings.values(gid) }),
        },
        emojiImg('▶️', 20),
        t('lobby.start'),
      );
      const refresh = () => {
        startBtn.disabled = untranslated || adultLocked || !settings.valid(gid);
      };
      if (untranslated)
        form.append(
          h('div.untranslated-hint', t('lobby.untranslatedText', { language: t('_language') })),
        );
      else settings.form(form, gid, refresh);
      refresh();
      const teamTools = h('div.row.wrap');
      draw(teamTools, <TeamTools teams={r.teams} send={vip} />);
      draw(switches, <LobbySwitches lobby={remote} send={vip} onModerator={openMod} />);
      // append() skips the missing parts (the DOM's own append would print "null")
      append(body, [
        // the lobby's options in one group at the top, all the same size (the code itself is in
        // the invite above), the TV's sound right below
        switches,
        h('h3', t('remote.sound')),
        sound,
        players(r),
        h('h3', t('lobby.chooseGame')),
        games,
        teamTools,
        h('h3', t('lobby.settings')),
        form,
        startBtn,
        confirmBtn('btn.block.red', t('lobby.close'), () => vip({ t: 'closeLobby' })),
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
        confirmBtn('btn.block.red', t('game.abort'), () => vip({ t: 'abort' })),
      ]);
    } else {
      append(body, [
        h('button.btn.block.cyan', { onclick: () => vip({ t: 'next' }) }, t('common.next')),
        remote.canAgain
          ? h(
              'button.btn.block.yellow',
              { onclick: () => vip({ t: 'again' }) },
              t('statsScreen.again'),
            )
          : null,
        h('button.btn.block.ghost', { onclick: () => vip({ t: 'lobby' }) }, t('statsScreen.lobby')),
      ]);
    }
    // in a game and after it: the moderator and the sound below the game's buttons (in the lobby
    // they are with the lobby's options at the top)
    if (r.phase !== 'lobby') {
      draw(switches, <ModeratorSwitch info={remote.moderator} onClick={openMod} />);
      body.append(switches, h('h3', t('remote.sound')), sound);
    }
    requestAnimationFrame(() => {
      body.scrollTop = keepScroll;
    });
  }

  /** The AI moderator submenu: everything the TV's 🎙️ modal offers. */
  function renderMod(): void {
    const info = room()?.vip?.moderator;
    if (!info) {
      leaveMod();
      view = 'main';
      return render();
    }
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
      if (r?.vip && lastRating !== null && r.vip.rating !== lastRating) {
        // the 18+ sets come or go, other sets are selected: fetch the settings again
        settings.forget();
        lastGame = null;
      }
      if (r?.vip) lastRating = r.vip.rating;
      if (!sheet) return;
      if (!r?.vip) return close();
      updateSound();
      const key = roomKey(r);
      if (key === lastRoomKey) return;
      lastRoomKey = key;
      if (view === 'mod') return render();
      if (
        r.phase !== lastPhase ||
        r.selectedGame !== lastGame ||
        r.paused !== lastPaused ||
        r.phase === 'lobby'
      )
        render();
    },
    onSettings(m: SettingsMsg) {
      settings.onSettings(m);
      if (view === 'main' && room()?.selectedGame === m.gameId) render();
    },
  };
}
