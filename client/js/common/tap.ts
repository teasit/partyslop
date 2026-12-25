/**
 * A tap that also counts while another finger is on the screen.
 *
 * Browsers make a `click` only from the first finger. With a thumb on the stick, the other thumb's
 * tap fires its pointer events and no click: a button that listens to `click` is dead for as long
 * as the player steers. `onTap` calls `fn` for a click (mouse, keyboard, the first finger, a screen
 * reader) and for every further finger that goes down on `el` and comes up there without having
 * moved away. A swipe that scrolls a strip of buttons is no tap: the browser cancels its pointer.
 *
 * For buttons a player presses while they hold a game pad (the emotes on a pad). A `<pp-button>`
 * does not need it: it works with pointer events itself.
 */

/** a finger that moved further than this (CSS pixels) did not tap */
const SLOP = 12;

/** Calls `fn` for every tap on `el` (see above); returns the function that takes it off again. */
export function onTap(el: HTMLElement, fn: (e: Event) => void): () => void {
  /** the further fingers that went down on `el`, and where */
  const down = new Map<number, { x: number; y: number }>();
  const start = (e: PointerEvent) => {
    if (e.pointerType === 'touch' && !e.isPrimary)
      down.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const end = (e: PointerEvent) => {
    const from = down.get(e.pointerId);
    down.delete(e.pointerId);
    if (!from || e.type !== 'pointerup' || (el as HTMLButtonElement).disabled) return;
    if (Math.hypot(e.clientX - from.x, e.clientY - from.y) > SLOP) return;
    // a finger belongs to the element it went down on, wherever it comes up
    const r = el.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
      return;
    fn(e);
  };
  const types = ['pointerup', 'pointercancel'] as const;
  el.addEventListener('click', fn);
  el.addEventListener('pointerdown', start);
  for (const k of types) el.addEventListener(k, end);
  return () => {
    el.removeEventListener('click', fn);
    el.removeEventListener('pointerdown', start);
    for (const k of types) el.removeEventListener(k, end);
  };
}
