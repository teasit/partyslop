/**
 * Playing cards as Preact components – the same elements as cardEl() / handEl() / pileEl() of
 * ../common/cards.ts (whose drag & drop, cardDrag(), works on them: call its refresh() after a
 * render, it marks the lifted cards itself).
 */
import { isRed, rankLabel, suitOf, suitUrl, SUIT_NAME, type Card } from '../common/cards.js';
import { sized } from '../common/pixel.js';

/** A suit symbol, like suitImg(). */
export function Suit({ suit, size = 16, cls = '' }: { suit: string; size?: number; cls?: string }) {
  return (
    <img
      class={`px suit${cls ? ` ${cls}` : ''}`}
      src={suitUrl(suit)}
      {...sized(size)}
      alt={SUIT_NAME[suit] || suit}
      draggable={false}
    />
  );
}

/** One card (face down without `card`); the size is the CSS variable --cw (`w`). */
export function PlayingCard({
  card,
  faceDown = false,
  cls = '',
  w = null,
  onClick,
  title,
}: {
  card: Card | null;
  faceDown?: boolean;
  cls?: string;
  w?: string | null;
  onClick?: (() => void) | null;
  title?: string;
}) {
  const style = w ? { '--cw': w } : {};
  const click = onClick ?? undefined;
  if (faceDown || !card)
    return <div class={`pcard back${cls ? ` ${cls}` : ''}`} style={style} onClick={click} />;
  const s = suitOf(card);
  const label = rankLabel(card);
  return (
    <div
      class={`pcard${isRed(card) ? ' red' : ''}${cls ? ` ${cls}` : ''}`}
      style={style}
      onClick={click}
      title={title}
      data-card={card}
    >
      <div class="pc-corner">
        <span>{label}</span>
        <Suit suit={s} size={10} />
      </div>
      <img class="px pc-suit" src={suitUrl(s)} alt="" draggable={false} />
      <div class="pc-corner bottom">
        <span>{label}</span>
        <Suit suit={s} size={10} />
      </div>
    </div>
  );
}

/** A hand of cards, overlapping like a fan (selected / dim cards marked, `onTap` per card). */
export function Hand({
  cards,
  selected,
  dim,
  onTap = null,
  w = null,
  cls = '',
}: {
  cards: Card[];
  selected?: Set<Card>;
  dim?: Set<Card>;
  onTap?: ((card: Card) => void) | null;
  w?: string | null;
  cls?: string;
}) {
  const style = { '--n': String(cards.length), ...(w ? { '--cw': w } : {}) };
  return (
    <div class={`phand${cls ? ` ${cls}` : ''}`} style={style}>
      {cards.map((c) => (
        <PlayingCard
          key={c}
          card={c}
          cls={[selected?.has(c) ? 'selected' : '', dim?.has(c) ? 'dim' : '']
            .filter(Boolean)
            .join(' ')}
          onClick={onTap ? () => onTap(c) : null}
        />
      ))}
    </div>
  );
}

/** A face-down pile with a count. */
export function Pile({
  count,
  label = null,
  w = null,
}: {
  count: number;
  label?: string | null;
  w?: string | null;
}) {
  return (
    <div class="ppile" style={w ? { '--cw': w } : {}}>
      {Array.from({ length: Math.min(4, Math.ceil(count / 6)) }, () => (
        <PlayingCard card={null} faceDown cls="stacked" />
      ))}
      {!count && <div class="pcard empty" />}
      <div class="ppile-n">{label ?? String(count)}</div>
    </div>
  );
}
