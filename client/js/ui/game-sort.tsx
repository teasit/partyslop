/**
 * Sorting the lobby's game list, on the TV (js/host/lobby.tsx) and the remote (js/player/remote.tsx):
 * a button with a menu, and what a game card shows of the order. The rules: /js/common/game-sort.ts.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { h } from '../common/dom.js';
import { SORT_KEYS, type GameSort } from '../common/game-sort.js';
import { t } from '../common/i18n.js';
import { dismissOutside } from '../common/popover.js';
import type { GameInfo } from '/shared/protocol.js';

/** The list's heading with the button that opens the menu. */
export function GameSortBar({
  title,
  sort,
  onSort,
}: {
  title: string;
  sort: GameSort;
  onSort: (sort: GameSort) => void;
}) {
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const { by, down } = sort;
  useEffect(() => {
    if (!open || !menu.current) return;
    const dismiss = dismissOutside([menu.current], () => setOpen(false));
    dismiss(true);
    return () => dismiss(false);
  }, [open]);
  // near the bottom of a phone: the whole menu above the docked button
  useEffect(() => {
    if (open) menu.current?.querySelector('.game-sort-pop')?.scrollIntoView({ block: 'nearest' });
  }, [open, by === 'standard']);
  const choice = (label: string, on: boolean, next: GameSort) => (
    <button
      key={label}
      class={`btn small ${on ? 'yellow' : 'ghost'}`}
      aria-pressed={on}
      onClick={() => onSort(next)}
    >
      {label}
    </button>
  );
  return (
    <div class="game-sort">
      <h3>{title}</h3>
      <div class="game-sort-menu" ref={menu}>
        <button
          class={`btn small ${by === 'standard' ? 'ghost' : 'cyan'} game-sort-btn`}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {by === 'standard' ? (
            `≡ ${t('lobby.sort.title')}`
          ) : (
            <>
              {t(`lobby.sort.keys.${by}`)} <i class={`sort-dir${down ? ' down' : ''}`} />
            </>
          )}
        </button>
        {open && (
          <div class="panel game-sort-pop">
            <span class="muted">{t('lobby.sort.by')}</span>
            {SORT_KEYS.map((k) =>
              choice(t(`lobby.sort.keys.${k}`), k === by, k === by ? sort : { by: k, down: false }),
            )}
            {by !== 'standard' && (
              <>
                <span class="muted">{t('lobby.sort.order')}</span>
                <div class="game-sort-order">
                  {choice(t(`lobby.sort.up.${by}`), !down, { by, down: false })}
                  {choice(t(`lobby.sort.down.${by}`), down, { by, down: true })}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** What the list is sorted by, on a game's card: its length, or its difficulty as three squares. */
export function sortValue(g: GameInfo, { by }: GameSort): HTMLElement | null {
  if (by === 'minutes') return h('span.sort-value', t('lobby.sort.minutes', { n: g.minutes }));
  if (by !== 'difficulty') return null;
  const label = t(`lobby.sort.levels.${g.difficulty - 1}`);
  return h(
    'span.sort-value.level',
    { role: 'img', title: label, 'aria-label': label },
    ...[1, 2, 3].map((n) => h(n <= g.difficulty ? 'i.on' : 'i')),
  );
}
