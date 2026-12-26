import { closeOnBack } from '../common/back.js';
import { useLayoutEffect, useRef } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { h } from '../common/dom.js';
import { t } from '../common/i18n.js';
import { Emoji } from '../ui/components.js';
import { draw } from '../ui/lobby.js';

/**
 * A page of its own on top of the profile: the shop (./shop.tsx) and the achievements
 * (./achievements.tsx). It fills the screen on a phone and takes the side panel on a PC (.p-page).
 * ◀ and Escape lead back to where it was opened.
 */
export interface Pages {
  /** shows a page – `onClose`: it was left (◀, Escape, or the profile is gone) */
  open(content: ComponentChildren, onClose: () => void): void;
  close(): void;
  /** the party needs this player (a new screen in the game): show the way back */
  nudge(): void;
}

export function createPages({
  vibrate,
  toGame,
}: {
  vibrate: (p: number | number[]) => void;
  /** "To the game": puts away what else is open */
  toGame: () => void;
}): Pages {
  let page: { el: HTMLElement; content: ComponentChildren; onClose: () => void } | null = null;
  let nudged = false;

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') close();
  };

  function close() {
    if (!page) return;
    const { el, onClose } = page;
    page = null;
    document.removeEventListener('keydown', onKey);
    draw(el, null);
    el.remove();
    onClose();
  }

  function render() {
    if (!page) return;
    draw(
      page.el,
      <>
        {page.content}
        {nudged && (
          <button
            class="btn block yellow p-page-nudge"
            onClick={() => {
              close();
              toGame();
            }}
          >
            <Emoji e="🎉" size={18} /> {t('arcade.gameWaiting')} {t('arcade.toGame')} ▶
          </button>
        )}
      </>,
    );
  }

  return {
    open(content, onClose) {
      close();
      nudged = false;
      const el = h('div.p-page', {
        // keys pressed here are no game keys (WASD, space …)
        onkeydown: (e) => {
          e.stopPropagation();
          onKey(e);
        },
        onkeyup: (e) => e.stopPropagation(),
      });
      page = { el, content, onClose };
      document.body.append(el);
      closeOnBack(el, close);
      document.addEventListener('keydown', onKey);
      render();
    },
    close,
    nudge() {
      if (!page || nudged) return;
      nudged = true;
      vibrate([100, 60, 100]);
      render();
    },
  };
}

/** The bar on top of a page: ◀, its name and one number (gold, achievements). */
export function PageHead({
  title,
  onBack,
  children,
}: {
  title: string;
  onBack: () => void;
  children?: ComponentChildren;
}) {
  return (
    <div class="p-page-head">
      <button class="btn ghost small" onClick={onBack} aria-label={t('common.back')}>
        ◀
      </button>
      <h2>{title}</h2>
      <div class="p-page-count">{children}</div>
    </div>
  );
}

/** One of a few: buttons side by side, the chosen one is lit. */
export function Segments<T extends string>({
  options,
  value,
  onPick,
}: {
  options: readonly (readonly [T, string])[];
  value: T;
  onPick: (v: T) => void;
}) {
  return (
    <div class="seg" role="group">
      {options.map(([v, label]) => (
        <button key={v} aria-pressed={v === value} onClick={() => onPick(v)}>
          {label}
        </button>
      ))}
    </div>
  );
}

/** A sheet from below, over its page: a tap beside it or Escape closes it. */
export function PageSheet({
  label,
  onClose,
  children,
}: {
  /** what it is (for screen readers) */
  label: string;
  onClose: () => void;
  children: ComponentChildren;
}) {
  const end = useRef(onClose);
  end.current = onClose;
  useLayoutEffect(() => {
    // before the page hears it: Escape closes the sheet, not the page
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      end.current();
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, []);
  return (
    <div class="p-page-dim" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div class="p-page-sheet" role="dialog" aria-label={label}>
        {children}
      </div>
    </div>
  );
}
