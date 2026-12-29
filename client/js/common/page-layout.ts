/**
 * What a player page on a PC or a tablet shows next to a game screen – the screen says it, in the kit part it
 * uses (the player page follows, client/js/player/main.ts):
 * - `whole` – the screen is the whole game (WideFrame): no TV picture next to it
 * - `watch` – nothing to do but watch (PlayerIntro, a pause, the result): only the TV picture
 * - `pad` – a touch pad fills the screen (usePadSession on a tablet): the phone's page around it, no
 *   top bar over its buttons
 * Nothing said: the TV picture with the screen as a column beside it.
 */
export type PageLayout = 'whole' | 'watch' | 'pad';

const claims = new Set<{ layout: PageLayout }>();
const listeners = new Set<() => void>();
let queued = false;

// once per change of screens: the old one lets go before the new one claims
function changed() {
  if (queued) return;
  queued = true;
  queueMicrotask(() => {
    queued = false;
    for (const fn of listeners) fn();
  });
}

/** The shown screen asks for a layout, until the returned function is called. */
export function claimLayout(layout: PageLayout): () => void {
  const claim = { layout };
  claims.add(claim);
  changed();
  return () => {
    if (claims.delete(claim)) changed();
  };
}

export const hasLayout = (layout: PageLayout) => [...claims].some((c) => c.layout === layout);

export function onLayoutChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
