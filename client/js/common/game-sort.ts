import type { GameInfo } from '../../../shared/protocol.ts';

/** How the lobby's game list is sorted (the menu: /js/ui/game-sort.tsx): plain rules, no page. */
export const SORT_KEYS = ['standard', 'name', 'minutes', 'difficulty'] as const;
export type SortKey = (typeof SORT_KEYS)[number];

export interface GameSort {
  by: SortKey;
  /** the other way round: Z to A, long or tricky games first */
  down: boolean;
}

/** The order of the server: the VIP's favorites, then the usual order. */
export const standardSort = (): GameSort => ({ by: 'standard', down: false });

type Sortable = Pick<GameInfo, 'name' | 'minutes' | 'difficulty'>;

/** The games in the chosen order (a new list); equal ones are always sorted A to Z. */
export function sortGames<G extends Sortable>(
  games: readonly G[],
  { by, down }: GameSort,
  locale?: string,
): G[] {
  if (by === 'standard') return [...games];
  const names = new Intl.Collator(locale).compare;
  const dir = down ? -1 : 1;
  return [...games].sort((a, b) =>
    by === 'name' ? dir * names(a.name, b.name) : dir * (a[by] - b[by]) || names(a.name, b.name),
  );
}
