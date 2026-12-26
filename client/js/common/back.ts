/**
 * The phone's back gesture. The page is one single address with many screens, so "back" used to
 * leave it – easily by accident, and often into a dead copy of an older page. With `onBack` the page
 * lies on an entry of its own in the browser's history: back takes that entry away, and the page
 * stays and decides what it shows. The next tap puts a new entry there.
 *
 * (Only a tap may do that: browsers skip entries that a page added without one. So back twice in a
 * row, without a touch in between, still leaves the page – nobody is locked in.)
 */
const MARK = 'psBack';
const marked = () => !!(history.state as Record<string, unknown> | null)?.[MARK];

/** what the address bar shows: both entries carry it, so that a reload is right on either */
let address = location.href;

/** Changes the address without a new entry (instead of history.replaceState, which drops the mark). */
export function setAddress(url: string) {
  history.replaceState(history.state, '', url);
  address = location.href;
}

const overlays = new Map<HTMLElement, () => void>();

/** `el` lies over the screen (a sheet, a page, an editor): as long as it is there, back closes it. */
export function closeOnBack(el: HTMLElement, close: () => void) {
  for (const old of overlays.keys()) if (!old.isConnected) overlays.delete(old);
  // set anew: the last one opened is the first to close
  overlays.delete(el);
  overlays.set(el, close);
}

function closeOverlays() {
  for (const [el, close] of [...overlays].reverse()) if (el.isConnected) close();
}

/**
 * Catches the back gesture: everything that lies over the screen is closed, then `home` shows the
 * screen to be on. `restored`: another page led back to this one, and the browser shows it as it was
 * left, frozen (bfcache) – maybe in the middle of loading.
 */
export function onBack(home: (restored: boolean) => void) {
  const arm = () => {
    if (marked() || navigator.userActivation?.isActive === false) return;
    history.pushState({ [MARK]: true }, '', address);
  };
  // captured on the window: also when a game pad keeps its touches to itself
  for (const type of ['pointerup', 'touchend', 'click', 'keydown'])
    window.addEventListener(type, arm, { capture: true, passive: true });

  window.addEventListener('popstate', () => {
    history.replaceState(history.state, '', address);
    // the forward gesture, onto the page's own entry
    if (marked()) return;
    closeOverlays();
    home(false);
  });
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) home(true);
  });
}

/** The page was loaded anew by the back (or forward) gesture. */
export const cameBack = () =>
  (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)
    ?.type === 'back_forward';
