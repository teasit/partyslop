import { useEffect, useRef } from 'preact/hooks';
import type { ComponentChildren } from 'preact';

/**
 * A phone game with a big picture (a map, a board) and controls below it. Upright it is one column
 * – head, picture, controls, as if the wrappers weren't there (they are `display: contents`). On a
 * phone held sideways ((orientation: landscape) and (max-height: 500px)) it becomes two columns:
 * the picture left, as big as the height allows; on the right the head (stays put) and below it
 * the controls, which scroll on their own. One component tree for both: turning the phone keeps
 * every state (selection, tab, zoom).
 *
 * The picture sizes itself from two CSS variables set sideways (public/css/shared-player.css):
 * `--pcols-h` (the height) and `--pcols-pic-max` (the widest it may be: the controls keep 260 px),
 * e.g. `width: min(calc(var(--pcols-h) * 16 / 15), var(--pcols-pic-max))`.
 *
 *   <PictureColumns cls="g-col bsp" head={<>{head}{timer}</>} picture={sea} controls={controls} />
 *
 * `top`: when it changes to something truthy, the controls column scrolls to its top (e.g. a
 * confirm button appeared there).
 */
export function PictureColumns({
  cls,
  head,
  picture,
  controls,
  top,
}: {
  /** classes of the whole (the game's own, e.g. "g-col bsp") */
  cls: string;
  head: ComponentChildren;
  picture: ComponentChildren;
  controls: ComponentChildren;
  top?: unknown;
}) {
  const ctl = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (top) ctl.current?.scrollTo?.({ top: 0, behavior: 'smooth' });
  }, [top]);
  return (
    <div class={`pcols ${cls}`}>
      <div class="pcols-head">{head}</div>
      <div class="pcols-pic">{picture}</div>
      <div class="pcols-controls" ref={ctl}>
        {controls}
      </div>
    </div>
  );
}
