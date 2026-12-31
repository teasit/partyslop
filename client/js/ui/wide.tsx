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
import type { PlayerApi } from '../common/api.js';
import { WIDE_QUERY } from '../common/device.js';
import { myTeam } from '../common/teamplay.js';
import { Face } from './components.js';
import { usePageLayout } from './layout.js';
import { teamKey } from '/shared/teamplay.js';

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
 *
 * `corner`: no column on the right – the stage is the whole width (a table game laid out like the
 * TV: the seats are on the stage) and `mine`, if any, is a small panel in its bottom left corner
 * (`--wf-corner` wide; keep the stage's own bottom row clear of it). Without `mine` the stage holds
 * its own controls (Kritzeln's guess field under the guesses).
 */
export function WideFrame({
  cls,
  stage,
  mine,
  table,
  fill,
  corner,
}: {
  cls?: string;
  stage: ComponentChildren;
  mine?: ComponentChildren;
  table?: ComponentChildren;
  /** the stage is as high as the window allows (a board that sizes itself to its box grows into it) */
  fill?: boolean;
  /** no side column: the stage is the whole width, `mine` in the bottom left corner */
  corner?: boolean;
}) {
  usePageLayout('whole');
  const has = (c: ComponentChildren) => c != null && c !== false;
  return (
    <div
      class={['wf', fill ? 'fill' : '', corner ? 'corner' : '', cls || '']
        .filter(Boolean)
        .join(' ')}
    >
      <div class="wf-stage">{stage}</div>
      {(has(mine) || (!corner && has(table))) && (
        <div class="wf-side">
          {has(mine) && <div class="wf-mine panel">{mine}</div>}
          {!corner && has(table) && <div class="wf-table panel">{table}</div>}
        </div>
      )}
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
  api: Pick<PlayerApi, 'player' | 'me' | 'room'>;
  rows: TableRow[];
  title?: ComponentChildren;
}) {
  const team = myTeam(api.me()?.id, api.room()?.teams);
  const me = team ? teamKey(team.id) : api.me()?.id;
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
