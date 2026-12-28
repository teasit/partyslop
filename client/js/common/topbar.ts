import { clear, h } from './dom.js';
import { t } from './i18n.js';
import { emojiImg } from './pixel.js';
import { confirmBtn } from './ui.js';

/**
 * The top bar of the host screen – and of a PC that plays (the player page's PC layout): fixed in
 * the top right corner, hovering over the screen. From left to right: `lead` (a player's icons:
 * 📱 📺 🕹️ 🚩 profile – or the read-only view's 📺 badge), the host's game buttons (Pause, Weiter,
 * Beenden – only for who hosts), `sound` (🔊, the only volume button). The host screen's lead is
 * 🎮 (play too), a PC's 📺 (only host again) – the same yellow icon in the same place.
 *
 * In front of them all a slim › tab: folds the bar away into the corner, so that it doesn't cover
 * the game – only ‹ stays to unfold it. Remembered on this device (localStorage).
 */
/** a label without its arrow or pause sign ("⏸ Pause" → "Pause"): the icon shows it */
const plain = (s: string) => s.replace(/[⏸▶◀]\uFE0F?/gu, '').trim();

/** where a folded bar is remembered (one setting for the host screen and a PC that plays) */
const FOLD_KEY = 'partyslop.topbarFolded';
const loadFolded = () => {
  try {
    return localStorage.getItem(FOLD_KEY) === '1';
  } catch {
    return false;
  }
};
const saveFolded = (on: boolean) => {
  try {
    localStorage.setItem(FOLD_KEY, on ? '1' : '0');
  } catch {
    /* private mode: folded until the page reloads */
  }
};

export type TopbarCmd = 'next' | 'abort' | 'pause' | 'resume';
/** what the game buttons show; null: none (a lobby, or this is no host). A Slop-Party between two
 * games has buttons of its own (ui/party.tsx) */
export interface TopbarGame {
  phase: string;
  paused: boolean;
  pausable: boolean;
}
export interface Topbar {
  el: HTMLElement;
  /** the buttons before the game buttons (replaced) */
  setLead(nodes: (Node | null)[]): void;
  update(game: TopbarGame | null): void;
}

export function createTopbar({
  send,
  sound,
}: {
  send: (cmd: TopbarCmd) => void;
  sound: HTMLElement;
}): Topbar {
  const lead = h('span.topbar-lead');
  // icons only, as high as the bar's other buttons – the words are their titles
  const titled = (b: HTMLElement, label: string) => {
    b.title = label;
    b.setAttribute('aria-label', label);
    return b;
  };
  const skipBtn = titled(
    h(
      'button.btn.ghost.icon.topbar-next.hidden',
      { onclick: () => send('next') },
      emojiImg('⏩', 28),
    ),
    plain(t('game.skip')),
  );
  const abortBtn = titled(
    confirmBtn('btn.red.icon.topbar-abort', emojiImg('🏠', 28), () => send('abort')),
    plain(t('game.abort')),
  );
  abortBtn.classList.add('hidden');
  let paused = false;
  // pause: the game's timers stand still, the phones wait (real-time games can't be paused)
  const pauseBtn = h('button.btn.ghost.icon.topbar-pause.hidden', {
    onclick: () => send(paused ? 'resume' : 'pause'),
  });
  // › folds the bar into the corner, ‹ (the same chevron, mirrored) unfolds it again – a slim
  // tab drawn in CSS, so that it isn't mistaken for ▶ Weiterspielen
  const foldBtn = h(
    'button.btn.ghost.icon.topbar-fold',
    { onclick: () => setFolded(!el.classList.contains('folded')) },
    h('span.topbar-chev'),
  );
  const el = h('div.topbar', foldBtn, lead, pauseBtn, skipBtn, abortBtn, sound);
  const setFolded = (on: boolean) => {
    el.classList.toggle('folded', on);
    titled(foldBtn, t(on ? 'game.barUnfold' : 'game.barFold'));
    foldBtn.setAttribute('aria-expanded', String(!on));
    saveFolded(on);
  };
  setFolded(loadFolded());
  return {
    el,
    setLead(nodes) {
      clear(lead).append(...nodes.filter((n): n is Node => !!n));
    },
    update(g) {
      const inGame = g?.phase === 'game';
      paused = inGame && !!g?.paused;
      skipBtn.classList.toggle('hidden', !g || paused || !(inGame || g.phase === 'podium'));
      abortBtn.classList.toggle('hidden', !g || g.phase === 'lobby' || g.phase === 'party');
      pauseBtn.classList.toggle('hidden', !(inGame && g?.pausable));
      clear(pauseBtn).append(emojiImg(paused ? '▶️' : '⏸️', 28));
      titled(pauseBtn, plain(t(paused ? 'game.resume' : 'game.pause')));
      pauseBtn.classList.toggle('yellow', paused);
      pauseBtn.classList.toggle('ghost', !paused);
    },
  };
}

/**
 * The bar's size changes: Pause only in games that can pause, Weiter hidden while paused, the
 * language, the window. So instead of a guessed number, layouts that share its corner read how
 * far it reaches, published on <html> in px:
 *
 *   --topbar-w   from the right edge of the window to the bar's left edge
 *   --topbar-h   from the top of the window to the bar's bottom edge
 *
 * (0 while the bar is hidden). A header row keeps clear of it with
 * `padding-right: var(--topbar-room)` (shared-host.css). A `topbar` event on the window tells
 * others (the player page passes the reach on to the host screen in its TV picture).
 */
export function publishTopbar(bar: HTMLElement) {
  const root = document.documentElement;
  const update = () => {
    const r = bar.getBoundingClientRect();
    const shown = r.width > 0 && r.height > 0;
    root.style.setProperty('--topbar-w', `${shown ? Math.ceil(root.clientWidth - r.left) : 0}px`);
    root.style.setProperty('--topbar-h', `${shown ? Math.ceil(r.bottom) : 0}px`);
    window.dispatchEvent(new Event('topbar'));
  };
  // the bar's own size (buttons shown / hidden, its vw-sized font) and the window's
  new ResizeObserver(update).observe(bar);
  window.addEventListener('resize', update);
  update();
}
