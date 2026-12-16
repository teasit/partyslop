import { Pile, PlayingCard, Suit } from '/js/ui/cards.js';
import type { BaseApi } from '/js/common/api.js';
import type { DurakEvent, DurakTable } from '/shared/games/durak.js';

/** One line per event for the ticker. */
export function eventText(api: BaseApi, ev: DurakEvent): string | null {
  const { t } = api;
  const n = (pid: string) => api.player(pid).name;
  switch (ev.e) {
    case 'take':
      return t('durak.ev.take', { name: n(ev.pid) });
    case 'transfer':
      return t('durak.ev.transfer', { name: n(ev.pid), to: n(ev.to) });
    case 'took':
      return t('durak.ev.took', { name: n(ev.pid), n: ev.n });
    case 'beaten':
      return t('durak.ev.beaten', { name: n(ev.pid) });
    case 'caught':
      return t('durak.ev.caught', { name: n(ev.pid), by: n(ev.by) });
    case 'false_alarm':
      return t('durak.ev.false_alarm', { name: n(ev.pid) });
    case 'got_away':
      return ev.cheats.map((c) => t('durak.ev.got_away', { name: n(c.pid) })).join(' · ');
    case 'out':
      return ev.pids.map((p) => t('durak.ev.out', { name: n(p) })).join(' · ');
    default:
      return null;
  }
}

/**
 * The table: attack cards with the defense cards on top, then the free slots. The cards are keyed,
 * so only newly played ones animate (slide in, pop on); cards that left the table and come back
 * later (after taking) are new elements and animate again.
 */
export function Table({
  d,
  onTarget = null,
  cw = '6vw',
}: {
  d: Pick<DurakTable, 'table' | 'limit'>;
  onTarget?: ((i: number) => void) | null;
  cw?: string;
}) {
  return (
    <div class="dk-table" style={{ '--cw': cw }}>
      {d.table.map((tp, i) => {
        // open attacks are drop zones for the phone's cardDrag ("pair:<i>")
        const target = !tp.d && onTarget;
        return (
          <div
            key={tp.a}
            class={target ? 'dk-pair target' : 'dk-pair'}
            onClick={target ? () => onTarget(i) : undefined}
            data-drop={tp.d ? undefined : `pair:${i}`}
          >
            <PlayingCard card={tp.a} cls="slide-up" />
            {tp.d && <PlayingCard key={tp.d} card={tp.d} cls="dk-def pop-in" />}
          </div>
        );
      })}
      {Array.from({ length: Math.max(0, d.limit - d.table.length) }, () => (
        <div class="dk-pair slot">
          <div class="pcard empty" />
        </div>
      ))}
    </div>
  );
}

/**
 * The deck with the trump card under it, its count and the trump suit – the left of the table on
 * the TV and on a PC. `w` is a card's width, `suit` the trump icon's size in px.
 */
export function Deck({
  t,
  d,
  w,
  suit,
}: {
  t: BaseApi['t'];
  d: Pick<DurakTable, 'trumpCard' | 'trump' | 'deck'>;
  w: string;
  suit: number;
}) {
  return (
    <div class="dk-side">
      <div class="dk-deck">
        {d.deck > 0 && <PlayingCard card={d.trumpCard} cls="dk-trumpcard" w={w} />}
        <Pile count={d.deck} w={w} />
        <div class="muted">{t('durak.deck')}</div>
      </div>
      <div class="dk-trump">
        <Suit suit={d.trump} size={suit} />
        {t('durak.trump')}
      </div>
    </div>
  );
}

/** The discard pile – the right of the table on the TV and on a PC. */
export function Discard({
  t,
  d,
  w,
}: {
  t: BaseApi['t'];
  d: Pick<DurakTable, 'discard'>;
  w: string;
}) {
  return (
    <div class="dk-side">
      <div class="dk-discard">
        <Pile count={d.discard} w={w} />
        <div class="muted">{t('durak.discard')}</div>
      </div>
    </div>
  );
}
