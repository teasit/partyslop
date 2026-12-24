/**
 * The admin page's item gallery: every shop item (built-in from content/shop/, own ones from the
 * content share) on a small avatar, grouped by slot – and the gold prices of common items and of
 * the rarity tiers. No editor: items are files (docs/shares/shop-items.md).
 */
import { render, type ComponentChildren } from 'preact';
import { useMemo } from 'preact/hooks';
import { signal, useSignal, type Signal } from '@preact/signals';
import { avatarEl } from '../common/pixel.js';
import { t } from '../common/i18n.js';
import { Dom, Emoji } from '../ui/components.js';
import {
  PRICE_CLASSES,
  SLOTS,
  VIEWS,
  type Item,
  type PriceClass,
  type Slot,
  type View,
} from '/shared/items.js';
import type { AdminItems } from '/shared/protocol.js';

type Call = (
  method: string,
  url: string,
  body?: unknown,
) => Promise<{ ok: boolean; error?: string; [k: string]: unknown }>;

const SLOT_ICON: Record<Slot, string> = {
  hat: '🎩',
  hair: '💇',
  glasses: '🕶️',
  outfit: '👕',
  pants: '👖',
  arms: '💪',
  cape: '🦸',
  boots: '👢',
};
/** the avatar colour of the gallery (items with the player's colour show it) */
const COLOR = '#3a8aff';

/**
 * The gallery and the prices as elements for the admin page (they render themselves). `load` asks
 * the server the first time the section is opened: a few hundred avatars nobody looks at are not
 * drawn with every start of the page.
 */
export function itemsPanel(call: Call): {
  gallery: HTMLElement;
  prices: HTMLElement;
  load: () => void;
} {
  const data = signal<AdminItems | null>(null);
  const error = signal('');
  const gallery = document.createElement('div');
  const prices = document.createElement('div');
  render(<Loaded data={data} error={error} view={() => <Gallery data={data} />} />, gallery);
  render(
    <Loaded data={data} error={error} view={() => <Prices call={call} data={data} />} />,
    prices,
  );
  let loading = false;
  return {
    gallery,
    prices,
    load: () => {
      if (loading || data.value) return;
      loading = true;
      error.value = '';
      call('GET', '/api/admin/items')
        .then((r) => {
          if (r.ok) data.value = r as unknown as AdminItems;
          else error.value = t('admin.error');
        })
        .catch(() => {
          error.value = t('admin.offlineServer');
        })
        .finally(() => {
          loading = false;
        });
    },
  };
}

function Loaded({
  data,
  error,
  view,
}: {
  data: Signal<AdminItems | null>;
  error: Signal<string>;
  view: () => ComponentChildren;
}) {
  if (error.value) return <div class="err">{error.value}</div>;
  return data.value ? <>{view()}</> : <div class="muted">…</div>;
}

function Gallery({ data }: { data: Signal<AdminItems | null> }) {
  const d = data.value!;
  // one category at a time: all of them together are 30 phone screens long
  const slot = useSignal<Slot | 'all'>('hat');
  const view = useSignal<View>('front');
  const shown = d.items.filter((it) => slot.value === 'all' || it.slot === slot.value);
  return (
    <div class="admin-items">
      <div class="row wrap admin-items-slots">
        {SLOTS.map((s) => (
          <SlotButton
            key={s}
            slot={slot}
            value={s}
            icon={SLOT_ICON[s]}
            label={t(`shop.slots.${s}`)}
            count={d.items.filter((it) => it.slot === s).length}
          />
        ))}
        <SlotButton slot={slot} value="all" label={t('admin.items.all')} count={d.items.length} />
      </div>
      <div class="row wrap admin-items-slots">
        {VIEWS.map((v) => (
          <button
            key={v}
            class={`btn small${view.value === v ? ' selected' : ' ghost'}`}
            onClick={() => (view.value = v)}
          >
            {t(`player.view.${v}`)}
          </button>
        ))}
        <span class="muted admin-hint">{t('admin.items.viewHint')}</span>
      </div>
      <div class="admin-items-grid">
        {shown.map((it) => (
          <ItemCard key={`${it.id}-${view.value}`} it={it} view={view.value} />
        ))}
      </div>
    </div>
  );
}

function SlotButton({
  slot,
  value,
  label,
  count,
  icon,
}: {
  slot: Signal<Slot | 'all'>;
  value: Slot | 'all';
  label: string;
  count: number;
  icon?: string;
}) {
  return (
    <button
      class={`btn small ${slot.value === value ? 'selected' : 'ghost'}`}
      title={label}
      aria-label={`${label} (${count})`}
      onClick={() => (slot.value = value)}
    >
      {icon && <Emoji e={icon} size={18} />}
      {/* on the phone only the icon – except for the category that is open */}
      <span class={icon ? 'admin-slot-name' : ''}>{label}</span> ({count})
    </button>
  );
}

/** The gold prices of the classes: common, rare, epic, legendary (an item's JSON may set its own). */
function Prices({ call, data }: { call: Call; data: Signal<AdminItems | null> }) {
  const d = data.value!;
  const draft = useSignal<Record<PriceClass, string>>(
    Object.fromEntries(PRICE_CLASSES.map((k) => [k, String(d.prices[k])])) as Record<
      PriceClass,
      string
    >,
  );
  const status = useSignal('');
  const valid = PRICE_CLASSES.every((k) => /^\d{1,6}$/.test(draft.value[k]));
  const changed = PRICE_CLASSES.some((k) => Number(draft.value[k]) !== d.prices[k]);
  const save = async () => {
    status.value = '';
    const body = Object.fromEntries(PRICE_CLASSES.map((k) => [k, Number(draft.value[k])]));
    const r = await call('POST', '/api/admin/items/prices', body);
    if (!r.ok) {
      status.value = t('admin.error');
      return;
    }
    data.value = r as unknown as AdminItems;
    status.value = t('admin.items.saved');
  };
  return (
    <div class="admin-items-prices">
      <b>{t('admin.items.prices')}</b>
      {PRICE_CLASSES.map((k) => (
        <label key={k} class={`admin-items-price${k === 'normal' ? '' : ` tier-${k}`}`}>
          <span>{t(k === 'normal' ? 'admin.items.normal' : `shop.tiers.${k}`)}</span>
          <input
            class="input"
            inputMode="numeric"
            maxLength={6}
            value={draft.value[k]}
            placeholder={String(d.defaults[k])}
            onInput={(e) => {
              const v = (e.target as HTMLInputElement).value.replace(/\D/g, '');
              draft.value = { ...draft.value, [k]: v };
            }}
          />
          <Emoji e="🪙" size={16} />
        </label>
      ))}
      <button class="btn small yellow" disabled={!valid || !changed} onClick={save}>
        {t('admin.items.save')}
      </button>
      <span class="muted">{status.value}</span>
      <div class="muted admin-hint">{t('admin.items.hint')}</div>
    </div>
  );
}

function ItemCard({ it, view }: { it: Item; view: View }) {
  const avatar = useMemo(
    () =>
      avatarEl(
        { color: COLOR, equip: { [it.slot]: it.id } },
        { scale: 2, react: false, gear: true, view },
      ),
    [it.id, it.slot, view],
  );
  const animated = (it.frames || 1) > 1;
  // side / top: an own picture, or one made from the front picture (fallback)
  const own = view === 'front' || it[view] !== undefined;
  return (
    <div class={`admin-item${it.tier ? ` tier-${it.tier}` : ''}`} title={it.id}>
      <Dom node={avatar} />
      <div class="admin-item-name">{it.name}</div>
      <div class="admin-item-meta">
        {it.unlock?.achievement ? (
          <span class="chip" title={it.unlock.achievement}>
            <Emoji e="🏆" size={14} /> {it.unlock.achievement}
          </span>
        ) : (
          <span class="chip">
            <Emoji e="🪙" size={14} /> {it.price}
          </span>
        )}
        {it.tier && <span class="chip tier">{t(`shop.tiers.${it.tier}`)}</span>}
        {animated && <span class="chip">{t('admin.items.animated')}</span>}
        {!own && <span class="chip">{t('admin.items.fallback')}</span>}
        {it.nsfw && <span class="chip nsfw">18+</span>}
        {!it.builtin && <span class="chip custom">{t('lobby.custom')}</span>}
      </div>
    </div>
  );
}
