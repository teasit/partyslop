/** What is in the ❓ boxes, with icons – in the intro on the TV and on the phones. */
import { Emoji } from '/js/ui/components.js';
import { ITEM_ICON, type Item } from '/shared/games/kart.js';
import type { BaseApi } from '/js/common/api.js';

const ORDER: Item[] = [
  'rocket',
  'oil',
  'boost',
  'boost3',
  'shield',
  'shock',
  'rainbow',
  'orbital',
  'jet',
];

/** The items to explain (the triple boost with the single one, if both are in the boxes). */
const shown = (items: Item[]) =>
  ORDER.filter((it) => items.includes(it) && (it !== 'boost3' || !items.includes('boost')));

type Props = {
  api: Pick<BaseApi, 't'>;
  /** what can be in the boxes */
  items: Item[];
};

/** TV: a panel with the name of every item and what it does. */
export function ItemLegend({ api: { t }, items }: Props) {
  const both = items.includes('boost') && items.includes('boost3');
  return (
    <div class="kt-legend panel">
      <h3>{t('kart.items.title')}</h3>
      {shown(items).map((it) => (
        <div class="kt-legend-row" key={it}>
          <Emoji e={ITEM_ICON[it]} size={40} />
          <div>
            <b>{t(`kart.items.${it}.name`)}</b>
            <span>
              {t(it === 'boost' && both ? 'kart.items.boost.both' : `kart.items.${it}.desc`)}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}

/** Phone: one short line per item, as one of the rules. */
export function ItemLines({ api: { t }, items }: Props) {
  return (
    <div class="kt-items">
      {shown(items).map((it) => (
        <div key={it}>
          <Emoji e={ITEM_ICON[it]} size={24} />
          <span>{t(`kart.items.${it}.got`)}</span>
        </div>
      ))}
    </div>
  );
}
