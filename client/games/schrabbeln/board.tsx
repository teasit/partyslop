import { PREMIUM, type Cell, type Premium, type Review } from '/shared/games/schrabbeln.js';
import type { BaseApi } from '/js/common/api.js';

const PCLS: Record<Premium, string> = { '.': '', l: 'dl', L: 'tl', w: 'dw', W: 'tw', '*': 'st' };

/** A tile that is not (yet) on the board: being laid, under review, a draft on the TV. */
export interface Ghost {
  l: string;
  v?: number;
  b?: boolean;
  cls?: string;
}

/** One letter tile. A blank shows its letter without points. */
export function Tile({
  l,
  v,
  b,
  cls = '',
  onClick,
  id,
}: {
  l: string;
  v?: number;
  b?: boolean;
  cls?: string;
  onClick?: () => void;
  /** a rack tile's id (dragged onto the board on a PC) */
  id?: number;
}) {
  return (
    <div
      class={`sb-tile ${b ? 'blank ' : ''}${l.length > 1 ? 'wide ' : ''}${cls}`}
      onClick={onClick}
      data-id={id}
    >
      <span class="sb-l">{l || ''}</span>
      {!b && v ? <span class="sb-v">{v}</span> : null}
    </div>
  );
}

/**
 * The 15×15 board: premium squares, the tiles, the last play (highlight) and ghosts (tiles not
 * laid yet). Square, sized by the parent (--sb-size).
 */
export function Board({
  api,
  board,
  last = [],
  ghosts,
  onCell,
  cls = '',
}: {
  api: BaseApi;
  board: (Cell | null)[];
  last?: number[];
  ghosts?: Map<number, Ghost>;
  onCell?: (i: number) => void;
  cls?: string;
}) {
  const lastSet = new Set(last);
  return (
    <div class={`sb-board ${cls}`}>
      {board.map((c, i) => {
        const g = ghosts?.get(i);
        const pr = PREMIUM[i];
        return (
          <div
            key={i}
            class={`sb-sq ${PCLS[pr]}${onCell ? ' tap' : ''}`}
            data-cell={i}
            onClick={onCell ? () => onCell(i) : undefined}
          >
            {c ? (
              <Tile
                key={`t${c.l}${c.pid}`}
                l={c.l}
                v={c.v}
                b={c.b}
                cls={lastSet.has(i) ? 'last' : ''}
              />
            ) : g ? (
              <Tile l={g.l} v={g.v} b={g.b} cls={`ghost ${g.cls || ''}`} />
            ) : pr !== '.' ? (
              <span class="sb-prem">{pr === '*' ? '★' : api.t(`schrabbeln.premium.${pr}`)}</span>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

/** The tiles of a review as ghosts: rejected words red, kept ones green. */
export function reviewGhosts(r: Review | null): Map<number, Ghost> {
  const out = new Map<number, Ghost>();
  if (!r) return out;
  const bad = new Set(r.words.filter((w) => w.ok === false).flatMap((w) => w.at));
  for (const t of r.tiles) {
    const i = t.y * 15 + t.x;
    out.set(i, {
      l: t.l,
      v: t.v,
      b: t.b,
      cls: `review${bad.has(i) ? ' out' : r.accepted ? ' ok' : ''}`,
    });
  }
  return out;
}

/** m:ss */
export const clock = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** The name of a letter set's language in the UI language. */
export function langLabel(api: BaseApi, code: string) {
  try {
    const n = new Intl.DisplayNames([api.t('_locale') || 'de'], { type: 'language' }).of(code);
    if (n) return n.charAt(0).toUpperCase() + n.slice(1);
  } catch {}
  return code;
}

/** The words of a play under review: doubts, the AI's verdict, the decision. */
export function ReviewWords({ r, api }: { r: Review; api: BaseApi }) {
  const { t } = api;
  return (
    <div class="sb-words">
      {r.words.map((w) => (
        <div class={`sb-word${w.ok === false ? ' out' : w.ok ? ' ok' : ''}`}>
          <span class="sb-word-w">{w.w}</span>
          <span class="sb-word-pts">{t('schrabbeln.points', { n: w.score })}</span>
          {w.flags > 0 && (
            <span class="sb-flag">{t('schrabbeln.review.flags', { n: w.flags })}</span>
          )}
          {w.ai && (
            <span class={`sb-ai ${w.ai.valid ? 'yes' : 'no'}`}>
              {t(w.ai.valid ? 'schrabbeln.review.aiValid' : 'schrabbeln.review.aiInvalid')}
              {w.ai.note ? ` – ${w.ai.note}` : ''}
            </span>
          )}
          {w.ok !== null && (
            <span class="sb-verdict">
              {w.ok ? `✔ ${t('schrabbeln.review.kept')}` : `✘ ${t('schrabbeln.review.out')}`}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}
