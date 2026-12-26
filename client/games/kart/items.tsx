/** What is in the ❓ boxes, with icons – in the intro on the TV and on the phones. */
import { Emoji } from '/js/ui/components.js';
import { ITEM_ICON, type Item } from '/shared/games/kart.js';
import type { BaseApi } from '/js/common/api.js';

/** (the triple boost is explained with the single one) */
const SHOWN: Item[] = ['rocket', 'oil', 'boost', 'shield', 'shock', 'rainbow', 'orbital', 'jet'];

type Props = { api: Pick<BaseApi, 't'> };

/** TV: a panel with the name of every item and what it does. */
export function ItemLegend({ api: { t } }: Props) {
  return (
    <div class="kt-legend panel">
      <h3>{t('kart.items.title')}</h3>
      {SHOWN.map((it) => (
        <div class="kt-legend-row" key={it}>
          <Emoji e={ITEM_ICON[it]} size={40} />
          <div>
            <b>{t(`kart.items.${it}.name`)}</b>
            <span>{t(`kart.items.${it}.desc`)}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

/** Phone: one short line per item, as one of the rules. */
export function ItemLines({ api: { t } }: Props) {
  return (
    <div class="kt-items">
      {SHOWN.map((it) => (
        <div key={it}>
          <Emoji e={ITEM_ICON[it]} size={24} />
          <span>{t(`kart.items.${it}.got`)}</span>
        </div>
      ))}
    </div>
  );
}
