import { h, clear } from './dom.js';
import { asset } from './assets.js';
import { lockOrientation } from './landscape.js';
import { t } from './i18n.js';
import { emojiImg } from './pixel.js';
import type { GameScreen } from './api.js';
import type { Emote } from '/shared/protocol.js';

/** Every game view has a screen name and a key (a new key rebuilds the screen). */
export interface View {
  screen: string;
  key: string;
}

/** What a screen factory may return (all optional). */
export interface SubScreen<D, E> {
  update?(data: D): void;
  /** `now`: the server's clock when the event was sent (see ./ticks.ts) */
  onEvent?(e: E, now?: number): void;
  destroy?(): void;
  /** TV: an emote of a player – true when this screen shows it itself (see GameScreen.onEmote) */
  onEmote?(pid: string, emote: Emote): boolean;
}

/** One factory per screen name; each gets the view data of its screen. */
export type Screens<D extends View, A, E = unknown> = {
  [S in D['screen']]?: (
    root: HTMLElement,
    data: Extract<D, { screen: S }>,
    api: A,
  ) => SubScreen<Extract<D, { screen: S }>, E> | void;
};

export interface RouterOptions<D, A, E> {
  cls?: string;
  /** for screens without their own factory */
  fallback?: ((root: HTMLElement, data: D, api: A) => SubScreen<D, E> | void) | null;
  onDestroy?: (() => void) | null;
  /** false: avatars don't act out emote emotions */
  reactions?: boolean;
  /** big things drawn with CSS that emotes must not cover (a board, a figure) – see emoteKeepOut */
  keepOut?: string;
  /** pictures that are only a backdrop (a 3D world): emotes may cover them – see emoteScenery */
  scenery?: string;
  /** phone: played sideways – full screen and locked from the first tap to the end of the game */
  landscape?: boolean;
}

/** Loads a game stylesheet once. */
export function useCss(href: string) {
  if (!document.querySelector(`link[data-css="${href}"]`))
    document.head.append(h('link', { rel: 'stylesheet', href: asset(href), 'data-css': href }));
}

/**
 * The usual game module: views carry `screen` and `key`; a new key rebuilds the screen,
 * the same key calls the screen's update(). Screens are factories (root, data, api) => {update?, onEvent?, destroy?}.
 */
export function screenRouter<D extends View, A, E = unknown>(
  root: HTMLElement,
  api: A,
  screens: Screens<D, A, E>,
  {
    cls = '',
    fallback = null,
    onDestroy = null,
    reactions = true,
    keepOut = '',
    scenery = '',
    landscape = false,
  }: RouterOptions<D, A, E> = {},
): GameScreen<D, E> {
  let sub: (SubScreen<D, E> & View) | null = null;
  const unlock = landscape ? lockOrientation(root, 'landscape') : null;
  return {
    // false: avatars on this game's TV screens don't act out the emotions of emotes
    reactions,
    update(data) {
      if (sub && sub.key === data.key && sub.screen === data.screen) {
        sub.update?.(data);
        return;
      }
      sub?.destroy?.();
      clear(root);
      if (cls) root.className = `screen ${cls}`;
      const f = (screens[data.screen as D['screen']] || fallback) as
        ((root: HTMLElement, data: D, api: A) => SubScreen<D, E> | void) | null;
      if (!f) {
        sub = null;
        return;
      }
      sub = { key: data.key, screen: data.screen, ...(f(root, data, api) || {}) };
    },
    onEvent(e, now) {
      sub?.onEvent?.(e, now);
    },
    onEmote(pid, emote) {
      return sub?.onEmote?.(pid, emote) ?? false;
    },
    emoteKeepOut: () => (keepOut ? [...root.querySelectorAll(keepOut)] : []),
    emoteScenery: () => (scenery ? [...root.querySelectorAll(scenery)] : []),
    destroy() {
      sub?.destroy?.();
      onDestroy?.();
      unlock?.();
    },
  };
}

/** BETA badge next to a game name in the game selection (GameInfo.beta); nothing for other games. */
export function betaBadge(beta: boolean | undefined): HTMLElement | null {
  return beta ? h('span.badge-beta', { title: t('common.betaHint') }, t('common.beta')) : null;
}

/**
 * ♥ in the top right of a game card (GameInfo.favorite): toggles the game as a favorite of the VIP.
 * A span, not a button – the remote's game cards are buttons themselves; the click doesn't select the game.
 */
export function favButton(on: boolean, toggle: () => void): HTMLElement {
  const label = t(on ? 'common.unfavorite' : 'common.favorite');
  return h(
    `span.fav-btn${on ? '.on' : ''}`,
    {
      role: 'button',
      tabindex: '0',
      title: label,
      'aria-label': label,
      'aria-pressed': String(on),
      onclick: (e: Event) => {
        e.stopPropagation();
        toggle();
      },
      onkeydown: (e: KeyboardEvent) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          toggle();
        }
      },
    },
    emojiImg('❤️', 18),
  );
}

/** The ✕ as pixels (.pixel-x), as big and as dark as the button it is in wants it. */
export const pixelX = () => h('span.pixel-x');

/**
 * The round ✕ that closes a sheet, a panel, a full screen – or takes something away (`label` then
 * says what). `cls` places it.
 */
export function closeBtn(
  onclick: () => void,
  { cls = '', label = t('common.close') }: { cls?: string; label?: string } = {},
): HTMLButtonElement {
  return h(
    `button.btn.ghost.icon${cls && `.${cls}`}`,
    { type: 'button', onclick, 'aria-label': label, title: label },
    pixelX(),
  );
}

/**
 * A button that asks "Sicher?" before doing something destructive. `label`: its text – or an icon
 * (an icon button then needs its title).
 */
export function confirmBtn(cls: string, label: string | Node, fn: () => void): HTMLButtonElement {
  const show = (c: string | Node) => {
    clear(b);
    b.append(c);
  };
  const b = h(
    `button.${cls}`,
    {
      onclick: () => {
        if (b.dataset.sure) {
          fn();
          show(label);
          delete b.dataset.sure;
          return;
        }
        b.dataset.sure = '1';
        show(t('common.sure'));
        setTimeout(() => {
          if (b.dataset.sure) {
            delete b.dataset.sure;
            show(label);
          }
        }, 3000);
      },
    },
    label,
  );
  return b;
}

/** Display name of a background music track (SONGS key), e.g. "beatDusty" → "Dusty Beat". */
export function trackName(key: string | null | undefined): string {
  if (!key) return t('music.nothing');
  const name = t(`music.tracks.${key}`);
  return name === `music.tracks.${key}`
    ? key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase())
    : name;
}
