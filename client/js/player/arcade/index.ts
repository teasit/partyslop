/**
 * Arcade (🕹️ in the header): single-player minigames for waiting times – between games or while
 * the others take their time. They run entirely on the phone; the server keeps the best score per
 * profile (shown in the profile) and hands out the hidden achievements.
 *
 * A running minigame is never thrown away by leaving it, only paused: "To the game" (shown when the
 * party needs the player) and ✕ put the arcade away with the run waiting behind 🕹️ (a ⏸ on the
 * button), ◀ shows the menu with the run waiting on top of the list. Either way it goes on with
 * "Resume" – starting another minigame ends it.
 */
import { closeOnBack } from '../../common/back.js';
import { h, clear, toast } from '../../common/dom.js';
import { t, fmt } from '../../common/i18n.js';
import { emojiImg, iconText } from '../../common/pixel.js';
import { runGame, type ArcadeHooks, type MiniGame, type Stage } from './engine.js';
import type { ApiCall } from '../../common/api.js';
import type { AchievementInfo, ArcadeGameId, ArcadeScoreResult } from '/shared/protocol.js';

type Make = (hooks: ArcadeHooks) => MiniGame;
/** The minigames, loaded with the menu: most phones never open the arcade. */
const GAMES: { id: ArcadeGameId; icon: string; load: () => Promise<Make> }[] = [
  { id: 'hoops', icon: '🏀', load: () => import('./hoops.js').then((m) => m.hoops) },
  { id: 'jump', icon: '🐸', load: () => import('./jump.js').then((m) => m.jump) },
  { id: 'chickens', icon: '🐔', load: () => import('./chickens.js').then((m) => m.chickens) },
  { id: 'bat', icon: '🦇', load: () => import('./bat.js').then((m) => m.bat) },
  { id: 'duck', icon: '🦆', load: () => import('./duck.js').then((m) => m.duck) },
];

export interface Arcade {
  /** shows the arcade – with the run that waits paused, if there is one */
  open(): void;
  /** ends the arcade (a running or paused run is reported as it stands) */
  close(): void;
  /** the arcade is on the screen */
  isOpen(): boolean;
  /** the arcade was put away (✕ or "To the game") and waits behind 🕹️ with a paused run */
  isPaused(): boolean;
  /** the party needs this player (a new screen in the game): show the way back */
  nudge(): void;
}

export function createArcade({
  call,
  onAchievement,
  vibrate,
  onPaused,
}: {
  call: ApiCall;
  onAchievement: (ach: AchievementInfo) => void;
  vibrate: (p: number | number[]) => void;
  /** a run started or stopped waiting behind 🕹️ (see isPaused) */
  onPaused?: (paused: boolean) => void;
}): Arcade {
  let root: HTMLElement | null = null;
  /** a PC's dimmed page around the side panel: a click on it puts the arcade away */
  const backdrop = h('div.arcade-bg', { onclick: () => putAway() });
  const show = (el: HTMLElement) => {
    document.body.append(backdrop, el);
    closeOnBack(el, putAway);
  };
  const hide = () => {
    backdrop.remove();
    root?.remove();
  };
  let stage: Stage | null = null;
  /** the minigame of `stage` and its screen (top bar + canvas), kept while ◀ shows the menu */
  let run: { g: (typeof GAMES)[number]; view: Node[] } | null = null;
  let best: Partial<Record<ArcadeGameId, number>> = {};
  /** ✕ or "To the game" put the arcade away with its run paused: the next open() brings it back */
  let waiting = false;
  const setWaiting = (on: boolean) => {
    if (waiting === on) return;
    waiting = on;
    onPaused?.(on);
  };

  function close() {
    stage?.destroy();
    stage = null;
    run = null;
    hide();
    root = null;
    setWaiting(false);
  }

  /** The run stands still behind its "Paused" card (once, however often it is paused). */
  function pauseRun() {
    if (!stage || stage.el.querySelector('.arcade-paused')) return;
    stage.pause();
    stage.el.append(pausedCard(stage));
  }

  /** ✕ and "To the game": a running game is paused and kept for later, the arcade just closes. */
  function putAway() {
    if (!root || !stage) return close();
    pauseRun();
    hide();
    setWaiting(true);
  }

  /** Over the frozen picture of a paused run: it goes on only when the player is ready. */
  function pausedCard(paused: Stage) {
    const card = h(
      'div.arcade-paused',
      emojiImg('⏸', 48),
      h('h2', t('game.paused')),
      h(
        'button.btn.yellow',
        {
          onclick: () => {
            card.remove();
            paused.resume();
          },
        },
        ...iconText(t('game.resume')),
      ),
    );
    return card;
  }

  function open() {
    if (root && waiting) {
      // back from the party: the paused run as it was left
      root.querySelector('.arcade-nudge')?.classList.add('hidden');
      show(root);
      setWaiting(false);
      return;
    }
    if (root) return;
    root = h('div.arcade');
    show(root);
    showMenu();
    // there by the time one is picked (a failed one is loaded again then)
    for (const g of GAMES) g.load().catch(() => {});
    call('GET', '/api/arcade').then((r) => {
      if (!r.ok) return;
      best = r.best || {};
      if (root && !stage) showMenu();
    });
  }

  function topBar(...center: Node[]) {
    return h(
      'div.arcade-bar',
      ...center,
      h('button.btn.ghost.small', { onclick: putAway, 'aria-label': t('common.close') }, '✕'),
    );
  }

  /** The menu; a run left with ◀ waits paused on top of it. */
  function showMenu() {
    if (!root) return;
    pauseRun();
    const list = h('div.arcade-list');
    if (run) {
      const { g, view } = run;
      list.append(
        h(
          'button.card.arcade-game.arcade-resume',
          { onclick: () => root && clear(root).append(...view, nudgeBar()) },
          emojiImg('⏸', 40),
          h(
            'div.grow',
            h('div.arcade-gname', t(`arcade.${g.id}.name`)),
            h('div.muted', t('arcade.continue')),
          ),
        ),
      );
    }
    for (const g of GAMES) {
      list.append(
        h(
          'button.card.arcade-game',
          { onclick: () => void start(g, list) },
          emojiImg(g.icon, 40),
          h(
            'div.grow',
            h('div.arcade-gname', t(`arcade.${g.id}.name`)),
            h('div.muted', t(`arcade.${g.id}.tagline`)),
            best[g.id]
              ? h(
                  'div.arcade-best',
                  emojiImg('🏆', 14),
                  ` ${t('arcade.record', { n: fmt(best[g.id]) })}`,
                )
              : null,
          ),
        ),
      );
    }
    clear(root).append(
      topBar(h('h2.grow', emojiImg('🕹️', 22), ` ${t('arcade.name')}`)),
      h('div.arcade-menu', h('div.muted', t('arcade.hint')), list),
      nudgeBar(),
    );
  }

  /** A minigame picked in this menu – unless the player left the menu while it loaded. */
  async function start(g: (typeof GAMES)[number], menu: HTMLElement) {
    try {
      const make = await g.load();
      if (menu.isConnected) play(g, make);
    } catch {
      toast(t('common.reconnecting'), { cls: 'err' });
    }
  }

  function play(g: (typeof GAMES)[number], make: Make) {
    if (!root) return;
    const scoreEl = h('div.arcade-score', '0');
    const bestEl = h('div.arcade-rec');
    const showBest = () => {
      bestEl.textContent = t('arcade.record', { n: fmt(best[g.id] || 0) });
    };
    showBest();
    const hooks: ArcadeHooks = {
      best: () => best[g.id] || 0,
      vibrate,
      report(score) {
        if (score > (best[g.id] || 0)) {
          best[g.id] = score;
          showBest();
        }
        call('POST', '/api/arcade/score', { game: g.id, score }).then((r) => {
          if (!r.ok) return;
          const res = r as unknown as ArcadeScoreResult;
          if (res.ach) onAchievement(res.ach);
        });
      },
    };
    stage?.destroy();
    stage = runGame(make(hooks), (n) => {
      scoreEl.textContent = fmt(n);
    });
    const view = [
      h(
        'div.arcade-bar',
        h('button.btn.ghost.small', { onclick: showMenu, 'aria-label': t('common.back') }, '◀'),
        h('div.grow.arcade-title', emojiImg(g.icon, 18), ` ${t(`arcade.${g.id}.name`)}`),
        h('div.arcade-scores', scoreEl, bestEl),
        h('button.btn.ghost.small', { onclick: putAway, 'aria-label': t('common.close') }, '✕'),
      ),
      stage.el,
    ];
    run = { g, view };
    clear(root).append(...view, nudgeBar());
  }

  let nudged = false;
  function nudgeBar() {
    return h(
      `button.btn.block.yellow.arcade-nudge${nudged ? '' : '.hidden'}`,
      { onclick: putAway },
      emojiImg('🎉', 18),
      ` ${t('arcade.gameWaiting')} ${t('arcade.toGame')} ▶`,
    );
  }

  return {
    open() {
      nudged = false;
      open();
    },
    close,
    isOpen: () => !!root && !waiting,
    isPaused: () => waiting,
    nudge() {
      if (!root || waiting || nudged) return;
      nudged = true;
      root.querySelector('.arcade-nudge')?.classList.remove('hidden');
      vibrate([100, 60, 100]);
    },
  };
}
