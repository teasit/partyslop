import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { toast } from '../common/dom.js';
import { fmt, t } from '../common/i18n.js';
import { emojiImg, looksOf, type Look } from '../common/pixel.js';
import { Avatar, CoinButton, Emoji, IconText } from '../ui/components.js';
import { PageHead, PageSheet, Segments } from './page.js';
import {
  affordable,
  filtersOn,
  mine,
  noFilter,
  priceSteps,
  shopItems,
  SORTS,
  type Filter,
  type Group,
  type Listed,
  type Show,
} from './shop-filter.js';
import type { ApiCall } from '../common/api.js';
import type { PublicProfile, ShopListing } from '/shared/protocol.js';
import { GLASSES_Y_MAX, PRICE_CLASSES, type Slot, type View } from '/shared/items.js';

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
/** where a slot's tile stands: beside the avatar's head and arms, or on the other side */
const RIGHT: readonly Slot[] = ['outfit', 'cape', 'pants', 'boots'];

export const GROUPS: readonly Group[] = ['male', 'female', 'any'];
export const GROUP_ICON: Record<Group, string> = { male: '♂', female: '♀', any: '❓' };

/** close-ups: the part of the avatar a slot is about – [visible width, top edge] in logical pixels */
const CLOSEUP: Record<Slot, [width: number, top: number]> = {
  hat: [34, 1],
  hair: [34, 3],
  glasses: [23, 13],
  outfit: [27, 26],
  pants: [23, 37],
  arms: [32, 24],
  cape: [44, 8],
  boots: [19, 41],
};
/** … without what would cover it up: a cape hangs over the body, a hat over the hair */
const COVERS: Partial<Record<Slot, Slot>> = {
  hair: 'hat',
  outfit: 'cape',
  pants: 'cape',
  arms: 'cape',
  boots: 'cape',
};
/** ⟲ ⟳ turn the avatar in this order */
const TURN: readonly View[] = ['front', 'side', 'back', 'top'];

/** The part of the player the slot is about, wearing the item (null: nothing there). */
function Closeup({
  look,
  slot,
  id,
  w,
  h,
  walk = false,
}: {
  look: Look;
  slot: Slot;
  id: string | null;
  w: number;
  h: number;
  walk?: boolean;
}) {
  const p = useMemo(() => {
    const equip = { ...look.equip, [slot]: id ?? undefined };
    const over = COVERS[slot];
    if (over) delete equip[over];
    return { ...look, equip };
  }, [look, slot, id]);
  const [width, top] = CLOSEUP[slot];
  const scale = w / width;
  return (
    <span class="shop-closeup" style={{ width: `${w}px`, height: `${h}px` }}>
      <span style={{ top: `${-top * scale}px` }}>
        {/* a cape is seen from behind */}
        <Avatar
          p={p}
          scale={scale}
          view={slot === 'cape' ? 'back' : 'front'}
          clip={walk ? 'walk' : undefined}
          react={false}
        />
      </span>
    </span>
  );
}

/**
 * 🎩 The dressing room: the avatar in the middle, around it what it wears – these tiles are the
 * categories. Below, the items of the chosen one as close-ups. A tap only tries an item on; the
 * bar at the bottom buys it, puts it on or takes it off.
 */
export function Shop({
  call,
  me,
  onProfile,
  onBack,
}: {
  call: ApiCall;
  me: PublicProfile;
  onProfile: (p: PublicProfile) => void;
  onBack: () => void;
}) {
  const [shop, setShop] = useState<ShopListing | null>(null);
  const [profile, setProfile] = useState(me);
  const [slot, setSlot] = useState<Slot>('hat');
  /** the item tried on (null: nothing, undefined: what the player wears) */
  const [tried, setTried] = useState<string | null | undefined>(undefined);
  const [show, setShow] = useState<Show>('all');
  const [filter, setFilter] = useState<Filter>(() => ({
    ...noFilter(),
    // what is made for the character, and for everybody (nobody picked: everything)
    groups: me.gender ? [me.gender, 'any'] : [...GROUPS],
  }));
  const [filtering, setFiltering] = useState(false);
  const [view, setView] = useState<View>('front');
  const [walk, setWalk] = useState(false);
  const [busy, setBusy] = useState(false);
  const grid = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void call('GET', '/api/shop').then((r) => {
      if (r.ok) setShop(r as unknown as ShopListing);
    });
  }, []);
  useEffect(() => {
    grid.current?.scrollTo(0, 0);
  }, [slot, show, filter]);

  const changed = (p: PublicProfile) => {
    setProfile(p);
    onProfile(p);
  };

  // without the id: a room update must not put the player's own clothes on the previews
  const equip = shop?.equip;
  const lookKey = looksOf({ ...profile, equip });
  const look = useMemo<Look>(() => ({ ...profile, id: undefined, equip }), [lookKey]);

  /** what the player has when a list opens comes first; buying something doesn't move it then */
  const first = useMemo(
    () => new Set(shop?.items.filter(mine).map((it) => it.id)),
    [!shop, slot, show, filter],
  );
  const items = useMemo(
    () => (shop ? shopItems(shop, { slot, show, filter, first }) : []),
    [shop, slot, show, filter, first],
  );
  const total = useMemo(
    () => (shop ? shopItems(shop, { slot, show: 'all', filter, first }).length : 0),
    [shop, slot, filter, first],
  );

  if (!shop)
    return (
      <>
        <PageHead title={t('shop.title')} onBack={onBack} />
        <div class="muted blink center">{t('common.loading')}</div>
      </>
    );

  const worn = shop.equip[slot] ?? null;
  const pick = tried === undefined ? worn : tried;
  const item = shop.items.find((it) => it.id === pick) ?? null;
  /** what the avatar shows: a secret item can't be tried on */
  const onBody = item?.hidden ? worn : pick;
  const dressed: Look = { ...look, equip: { ...look.equip, [slot]: onBody ?? undefined } };

  const wear = async (id: string | null) => {
    const r = await call('POST', '/api/profile/equip', { slot, id });
    if (!r.ok) {
      toast(t('shop.locked'), { cls: 'err' });
      return;
    }
    const p = r.profile as PublicProfile;
    setShop((s) => s && { ...s, equip: p.equip ?? {} });
    setTried(undefined);
    changed(p);
  };
  const buy = async (id: string) => {
    const r = await call('POST', '/api/shop/buy', { id });
    if (!r.ok) {
      toast(t(r.error === 'not_enough' ? 'shop.notEnough' : 'shop.locked'), { cls: 'err' });
      return;
    }
    setShop(r.shop as ShopListing);
    changed(r.profile);
    toast(t('shop.bought'), { icon: emojiImg('🪙', 24), ms: 1200 });
    // put the new item on right away
    await wear(id);
  };
  /** one tap, one request */
  const once = (run: () => Promise<void>) => async () => {
    if (busy) return;
    setBusy(true);
    try {
      await run();
    } finally {
      setBusy(false);
    }
  };

  const turn = (by: number) => setView(TURN[(TURN.indexOf(view) + by + TURN.length) % TURN.length]);
  const slotTile = (s: Slot) => {
    const id = s === slot ? onBody : (shop.equip[s] ?? null);
    return (
      <button
        key={s}
        class={`shop-slot${s === slot ? ' on' : ''}${id ? '' : ' empty'}`}
        aria-pressed={s === slot}
        onClick={() => {
          setSlot(s);
          setTried(undefined);
        }}
      >
        {id ? (
          <Closeup look={look} slot={s} id={id} w={46} h={40} />
        ) : (
          <Emoji e={SLOT_ICON[s]} size={26} />
        )}
        <span>{t(`shop.slots.${s}`)}</span>
      </button>
    );
  };
  const active = filtersOn(filter);

  return (
    <>
      <PageHead title={t('shop.title')} onBack={onBack}>
        <Emoji e="🪙" size={20} /> {fmt(shop.gold)}
      </PageHead>
      <div class="shop-page">
        <div class="shop-stage">
          <div class="shop-slots">{shop.slots.filter((s) => !RIGHT.includes(s)).map(slotTile)}</div>
          <div class="shop-figure">
            <StageAvatar look={dressed} view={view} walk={walk} />
            <div class="shop-turn">
              <button onClick={() => turn(-1)} aria-label={t('shop.turnLeft')}>
                ⟲
              </button>
              <button
                aria-pressed={walk}
                onClick={() => setWalk(!walk)}
                aria-label={t('player.view.walk')}
                title={t('player.view.walk')}
              >
                {walk ? '⏸' : '▶'}
              </button>
              <button onClick={() => turn(1)} aria-label={t('shop.turnRight')}>
                ⟳
              </button>
            </div>
          </div>
          <div class="shop-slots">{shop.slots.filter((s) => RIGHT.includes(s)).map(slotTile)}</div>
        </div>
        <div class="shop-list">
          {/* glasses on a lined up selfie find the eyes by themselves */}
          {slot === 'glasses' && worn && !(profile.avatar && profile.fits?.idle) && (
            <GlassesHeight call={call} value={profile.glassesY || 0} onProfile={changed} />
          )}
          <div class="shop-bar">
            <Segments
              value={show}
              onPick={setShow}
              options={[
                ['all', t('shop.show.all', { n: total })],
                ['mine', t('shop.show.mine')],
                ['buy', t('shop.show.buy')],
              ]}
            />
            <button class="btn ghost small shop-filter" onClick={() => setFiltering(true)}>
              ≡ {t('shop.filter.title')}
              {active > 0 && <i>{active}</i>}
            </button>
          </div>
          <div class="shop-tiles" ref={grid}>
            <button
              class={`shop-tile none${pick === null ? ' on' : ''}`}
              aria-pressed={pick === null}
              onClick={() => setTried(null)}
            >
              <span class="shop-sign">✕</span>
              <small>{t('shop.none')}</small>
            </button>
            {items.map((it) => (
              <Tile
                key={it.id}
                it={it}
                look={look}
                on={pick === it.id}
                worn={worn === it.id}
                walk={walk}
                onPick={() => setTried(it.id)}
              />
            ))}
            {!items.length && <p class="muted">{t('shop.noneFound')}</p>}
          </div>
          <div class="shop-buy">
            <div class="grow">
              <b>{item ? (item.hidden ? '???' : item.name) : t('shop.none')}</b>
              <small>{about(item, slot, pick === worn)}</small>
            </div>
            {pick === worn ? (
              worn && (
                <button class="btn ghost" disabled={busy} onClick={once(() => wear(null))}>
                  {t('shop.takeOff')}
                </button>
              )
            ) : !item || mine(item) ? (
              <button class="btn yellow" disabled={busy} onClick={once(() => wear(pick))}>
                {t(item ? 'shop.putOn' : 'shop.takeOff')}
              </button>
            ) : item.hidden ? null : affordable(item, shop.gold) ? (
              <CoinButton
                cls="btn yellow"
                label={t('shop.buy', { n: fmt(item.price) })}
                price={item.price}
                disabled={busy}
                onClick={once(() => buy(item.id))}
              />
            ) : (
              <button class="btn yellow" disabled>
                {t('shop.notEnough')}
              </button>
            )}
          </div>
        </div>
      </div>
      {filtering && (
        <FilterSheet
          filter={filter}
          prices={priceSteps(shop.items)}
          count={items.length}
          onFilter={setFilter}
          onClose={() => setFiltering(false)}
        />
      )}
    </>
  );
}

/** The line under an item's name: its category, how rare it is, and whose it is. */
function about(it: Listed | null, slot: Slot, worn: boolean): string {
  if (!it) return t('shop.tryHint');
  if (it.hidden) return t('shop.secretHint');
  return [
    t(`shop.slots.${slot}`),
    it.tier && t(`shop.tiers.${it.tier}`),
    !it.builtin && t('lobby.custom'),
    worn
      ? t('shop.worn')
      : !mine(it)
        ? t('shop.triedOn')
        : it.kind === 'achievement'
          ? t('shop.reward')
          : t('shop.owned'),
  ]
    .filter(Boolean)
    .join(' · ');
}

/** The avatar on the stage, as big as the window allows (a phone held upright: 3.7). */
function StageAvatar({ look, view, walk }: { look: Look; view: View; walk: boolean }) {
  const size = () => (innerHeight < 700 ? 3 : 3.7);
  const [scale, setScale] = useState(size);
  useEffect(() => {
    const fit = () => setScale(size());
    addEventListener('resize', fit);
    return () => removeEventListener('resize', fit);
  }, []);
  const key = looksOf(look);
  const p = useMemo(() => look, [key]);
  return <Avatar p={p} scale={scale} view={view} clip={walk ? 'walk' : undefined} react={false} />;
}

/** An item: a close-up of the player wearing it, and what it costs (✔ theirs, 🏆 a secret reward). */
function Tile({
  it,
  look,
  on,
  worn,
  walk,
  onPick,
}: {
  it: Listed;
  look: Look;
  on: boolean;
  worn: boolean;
  walk: boolean;
  onPick: () => void;
}) {
  const name = it.hidden ? t('shop.secret') : it.name;
  return (
    <button
      class={`shop-tile${on ? ' on' : ''}${worn ? ' worn' : ''}${it.hidden ? ' secret' : it.tier ? ` tier-${it.tier}` : ''}`}
      aria-pressed={on}
      aria-label={name}
      title={name}
      data-item={it.id}
      onClick={onPick}
    >
      {it.hidden ? (
        <span class="shop-sign">?</span>
      ) : (
        <Closeup look={look} slot={it.slot} id={it.id} w={58} h={50} walk={walk} />
      )}
      {it.hidden ? (
        <small>
          <Emoji e="🏆" size={14} />
        </small>
      ) : mine(it) ? (
        <small class="own">✔</small>
      ) : (
        <small class="price">
          <Emoji e="🪙" size={12} /> {fmt(it.price)}
        </small>
      )}
    </button>
  );
}

/** Moves the glasses up or down on the face (saved per profile). */
function GlassesHeight({
  call,
  value,
  onProfile,
}: {
  call: ApiCall;
  value: number;
  onProfile: (p: PublicProfile) => void;
}) {
  const [y, setY] = useState(value);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  return (
    <label class="shop-glasses">
      <span class="muted">{t('shop.glassesY')}</span>
      <input
        class="music-slider"
        type="range"
        min={-GLASSES_Y_MAX}
        max={GLASSES_Y_MAX}
        step={1}
        value={y}
        style={{ '--fill': `${(50 * (y + GLASSES_Y_MAX)) / GLASSES_Y_MAX}%` }}
        onInput={(e) => {
          const glassesY = Number(e.currentTarget.value);
          setY(glassesY);
          clearTimeout(timer.current);
          timer.current = setTimeout(async () => {
            const r = await call('PATCH', '/api/profile', { glassesY });
            if (r.ok) onProfile(r.profile);
          }, 150);
        }}
      />
    </label>
  );
}

/** Which items are on show, and in which order. */
function FilterSheet({
  filter,
  prices,
  count,
  onFilter,
  onClose,
}: {
  filter: Filter;
  prices: number[];
  count: number;
  onFilter: (f: Filter) => void;
  onClose: () => void;
}) {
  const chip = (on: boolean, label: string, onClick: () => void, icon?: string) => (
    <button key={label} class="shop-chip" aria-pressed={on} onClick={onClick}>
      {icon && <Emoji e={icon} size={16} />} {label}
    </button>
  );
  const flip = <T,>(list: readonly T[], x: T) =>
    list.includes(x) ? list.filter((y) => y !== x) : [...list, x];
  return (
    <PageSheet label={t('shop.filter.title')} onClose={onClose}>
      <div class="shop-filter-head">
        <h3>{t('shop.filter.title')}</h3>
        <button class="shop-reset" onClick={() => onFilter({ ...noFilter(), groups: [...GROUPS] })}>
          {t('shop.filter.reset')}
        </button>
      </div>
      <div class="shop-filter-row" role="group" aria-label={t('shop.filter.for')}>
        <span class="muted">{t('shop.filter.for')}</span>
        {GROUPS.map((g) =>
          chip(
            filter.groups.includes(g),
            t(`shop.groups.${g}`),
            () => {
              const groups = flip(filter.groups, g);
              // the last one stays on
              if (groups.length) onFilter({ ...filter, groups });
            },
            GROUP_ICON[g],
          ),
        )}
      </div>
      {prices.length > 0 && (
        <div class="shop-filter-row" role="group" aria-label={t('shop.filter.price')}>
          <span class="muted">{t('shop.filter.price')}</span>
          {prices.map((n) =>
            chip(filter.price === n, t('shop.filter.upTo', { n: fmt(n) }), () =>
              onFilter({ ...filter, price: n }),
            ),
          )}
          {chip(filter.price === null, t('shop.filter.anyPrice'), () =>
            onFilter({ ...filter, price: null }),
          )}
        </div>
      )}
      <div class="shop-filter-row" role="group" aria-label={t('shop.filter.rarity')}>
        <span class="muted">{t('shop.filter.rarity')}</span>
        {PRICE_CLASSES.map((c) =>
          chip(
            filter.tiers.includes(c),
            t(c === 'normal' ? 'shop.filter.normal' : `shop.tiers.${c}`),
            () => onFilter({ ...filter, tiers: flip(filter.tiers, c) }),
          ),
        )}
      </div>
      <div class="shop-filter-row" role="group" aria-label={t('shop.filter.sort')}>
        <span class="muted">{t('shop.filter.sort')}</span>
        {SORTS.map((s) =>
          chip(filter.sort === s, t(`shop.filter.sorts.${s}`), () =>
            onFilter({ ...filter, sort: s }),
          ),
        )}
      </div>
      <p class="muted shop-legend">
        <IconText text={t('shop.legend')} />
      </p>
      <button class="btn yellow block" onClick={onClose}>
        {t(count === 1 ? 'shop.filter.showOne' : 'shop.filter.show', { n: count })}
      </button>
    </PageSheet>
  );
}
