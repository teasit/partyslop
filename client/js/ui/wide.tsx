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
 * the right. `cls` is the game's own class on the frame, for its sizes.
 */
export function WideFrame({
  cls,
  stage,
  mine,
  table,
}: {
  cls?: string;
  stage: ComponentChildren;
  mine: ComponentChildren;
  table?: ComponentChildren;
}) {
  return (
    <div class={cls ? `wf ${cls}` : 'wf'}>
      <div class="wf-stage">{stage}</div>
      <div class="wf-side">
        <div class="wf-mine panel">{mine}</div>
        {table != null && table !== false && <div class="wf-table panel">{table}</div>}
      </div>
    </div>
  );
}
