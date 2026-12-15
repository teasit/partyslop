/**
 * The PC layout of a game's phone page: on a big screen (a PC, a tablet in landscape) the game is
 * played without a TV – the stage (the game as on the TV, and it is the control) big on the left,
 * on the right what only I see and do ("Dein Zug") above everybody's seats and scores ("Tisch").
 * Top bar and emote bar stay where they are on the phone, so every game feels the same.
 *
 *   const wide = useWide();
 *   if (!wide) return <div class="g-col">{head}{board}{controls}</div>;
 *   return <WideFrame cls="xx" stage={<>{head}{board}</>} mine={controls} table={seats} />;
 *
 * A game without a wide view keeps the phone layout (and the 📺 TV picture next to it).
 */
import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { Face } from './components.js';
import type { PublicProfile } from '/shared/protocol.js';

/** From which size a page counts as a big screen (an iPad in landscape is one). */
export const WIDE_QUERY = '(min-width: 900px) and (min-height: 600px)';

/** Is the page big enough for the PC layout? Follows resizes and turning the tablet. */
export function useWide(): boolean {
  const [wide, setWide] = useState(() => matchMedia(WIDE_QUERY).matches);
  useEffect(() => {
    const m = matchMedia(WIDE_QUERY);
    const on = () => setWide(m.matches);
    on();
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return wide;
}

/**
 * The PC layout: `stage` left (sticky, as high as the screen), `mine` and `table` as panels on
 * the right. `cls` is the game's own class on the frame, for its sizes; `fill` makes the stage as
 * high as the window.
 */
export function WideFrame({
  cls,
  stage,
  mine,
  table,
  fill,
}: {
  cls?: string;
  stage: ComponentChildren;
  mine: ComponentChildren;
  table?: ComponentChildren;
  /** the stage is as high as the window allows (a board that sizes itself to its box grows into it) */
  fill?: boolean;
}) {
  return (
    <div class={['wf', fill ? 'fill' : '', cls || ''].filter(Boolean).join(' ')}>
      <div class="wf-stage">{stage}</div>
      <div class="wf-side">
        <div class="wf-mine panel">{mine}</div>
        {table != null && table !== false && <div class="wf-table panel">{table}</div>}
      </div>
    </div>
  );
}

/** One seat on the table panel: a player (or a team: `name` and `color` without `pid`). */
export interface TableRow {
  pid?: string;
  name?: string;
  color?: string;
  score?: ComponentChildren;
  /** whose turn it is */
  active?: boolean;
  /** a word under the name (e.g. "fertig", "raus") */
  note?: ComponentChildren;
}

/**
 * The table of the PC layout (`WideFrame`'s `table`): everybody's seat, score and whose turn it is,
 * my own seat marked – what the TV shows around its board.
 */
export function WideTable({
  api,
  rows,
  title,
}: {
  api: { player(pid: string): PublicProfile; me(): { id: string } | null };
  rows: TableRow[];
  title?: ComponentChildren;
}) {
  const me = api.me()?.id;
  return (
    <>
      {title && <h3 class="wf-table-title">{title}</h3>}
      {rows.map((r, i) => {
        const p = r.pid ? api.player(r.pid) : null;
        const cls = ['wf-seat', r.active ? 'on' : '', r.pid && r.pid === me ? 'me' : '']
          .filter(Boolean)
          .join(' ');
        return (
          <div key={r.pid || r.name || i} class={cls} style={r.color ? { '--seat': r.color } : {}}>
            {p ? <Face p={p} size={28} /> : <span class="wf-seat-dot" />}
            <span class="wf-seat-name">
              {r.name ?? p?.name}
              {r.note != null && <small>{r.note}</small>}
            </span>
            {r.score != null && <b class="wf-seat-score">{r.score}</b>}
          </div>
        );
      })}
    </>
  );
}
