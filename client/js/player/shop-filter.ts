import type { ShopListing } from '../../../shared/protocol.ts';
import type { Gender, PriceClass, Slot } from '../../../shared/items.ts';

/** What the shop's list shows (./shop.tsx): plain rules, without the page. */
export type Listed = ShopListing['items'][number];
/** Items made for men, for women, and for everybody. */
export type Group = Gender | 'any';
/** everything, what the player can wear, what their gold buys */
export type Show = 'all' | 'mine' | 'buy';
export const SORTS = ['standard', 'price', 'name'] as const;

export interface Filter {
  groups: Group[];
  /** at most this much gold (null: any price) */
  price: number | null;
  /** how rare (none chosen: all) */
  tiers: PriceClass[];
  sort: (typeof SORTS)[number];
}

export const noFilter = (): Filter => ({
  groups: ['male', 'female', 'any'],
  price: null,
  tiers: [],
  sort: 'standard',
});

/** The player may wear it: bought, a reward they got, or free. */
export const mine = (it: Listed) => !it.lock;
export const affordable = (it: Listed, gold: number) => it.kind === 'gold' && it.price <= gold;

/** How many kinds of filter hide something (the number on the button). */
export const filtersOn = (f: Filter) =>
  Number(f.groups.length < 3) + Number(f.price !== null) + Number(f.tiers.length > 0);

/** "up to …": the prices in the shop without the highest, at most three of them. */
export function priceSteps(items: readonly Listed[]): number[] {
  const all = [...new Set(items.filter((it) => it.kind === 'gold').map((it) => it.price))];
  const steps = all.sort((a, b) => a - b).slice(0, -1);
  if (steps.length <= 3) return steps;
  return [0, 1, 2].map((i) => steps[Math.round((i * (steps.length - 1)) / 2)]);
}

/** The items of a slot that are on show, in order. */
export function shopItems(
  shop: Pick<ShopListing, 'items' | 'equip' | 'gold'>,
  {
    slot,
    show,
    filter: f,
    first,
  }: {
    slot: Slot;
    show: Show;
    filter: Filter;
    /** ids that come first in the standard order (what the player has) */
    first: ReadonlySet<string>;
  },
): Listed[] {
  const fits = (it: Listed) => {
    if (show === 'mine' && !mine(it)) return false;
    if (show === 'buy' && (mine(it) || !affordable(it, shop.gold))) return false;
    // what the player wears stays on show, whatever the filter says
    if (shop.equip[slot] === it.id) return true;
    if (!f.groups.includes(it.gender ?? 'any')) return false;
    // nobody knows what a secret costs or how rare it is
    if (it.hidden) return f.price === null && !f.tiers.length;
    if (f.price !== null && it.price > f.price) return false;
    return !f.tiers.length || f.tiers.includes(it.tier ?? 'normal');
  };
  const by: Record<Filter['sort'], (a: Listed, b: Listed) => number> = {
    standard: (a, b) => Number(first.has(b.id)) - Number(first.has(a.id)),
    price: (a, b) => a.price - b.price,
    name: (a, b) => a.name.localeCompare(b.name),
  };
  return shop.items
    .filter((it) => it.slot === slot && fits(it))
    .sort((a, b) => Number(a.hidden) - Number(b.hidden) || by[f.sort](a, b));
}
