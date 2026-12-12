import { Emoji } from '/js/ui/components.js';
import type { BaseApi } from '/js/common/api.js';
import type { MemoryCard, TeamScore } from '/shared/games/memory.js';

/**
 * Width/height of the space the board is laid out for. One value for TV and phone: the phone
 * shows the very same grid (same columns, same card positions) – it is played sideways
 * (landscapeOnly) so nobody has to translate between two layouts.
 */
const ASPECT = 2.1;

/**
 * The card grid (TV and phone). Cards stay the same elements between updates, so flips animate.
 * `active`: face-down cards can be tapped (`onFlip`).
 */
export function Board({
  api,
  cards,
  teams,
  size,
  active = false,
  onFlip,
}: {
  api: BaseApi;
  cards: MemoryCard[];
  teams: TeamScore[];
  size: number;
  active?: boolean;
  onFlip?: (i: number) => void;
}) {
  const n = cards.length;
  const cols = Math.max(2, Math.min(n, Math.ceil(Math.sqrt(n * ASPECT))));
  const rows = Math.ceil(n / cols);
  return (
    <div
      class={active ? 'mm-board active' : 'mm-board'}
      style={{ '--cols': String(cols), '--rows': String(rows) }}
    >
      {cards.map((card, i) => {
        // found pairs carry the color of the finder's team (or the finder)
        const team = card.by ? teams.find((tm) => tm.members.includes(card.by!)) : null;
        const by = team?.color || (card.by ? api.player(card.by).color || '' : '');
        return (
          <div
            key={i}
            class={`mm-card ${card.state}`}
            style={{ '--by': by }}
            onClick={() => {
              if (active && card.state === 'down') onFlip?.(i);
            }}
          >
            <div class="mm-face">{card.sym && <Emoji e={card.sym} size={size} raw />}</div>
          </div>
        );
      })}
    </div>
  );
}
