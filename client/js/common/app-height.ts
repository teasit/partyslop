/**
 * The phone layout's height (--app-h on <html>) measured from the window instead of 100dvh.
 *
 * Some mobile browsers (home-screen apps on iOS, some Android browsers) resolve 100dvh too tall
 * right after loading or reloading: the emote bar at the bottom is cut off and the page scrolls –
 * until the phone is turned once. window.innerHeight is right from the start, so it is measured on
 * load, on every resize and turn, and once more when the toolbars have settled. CSS falls back to
 * 100dvh while there is no measurement.
 */
export function trackAppHeight(root: HTMLElement = document.documentElement): void {
  /** a text field has the focus: the on-screen keyboard is (probably) up */
  const typing = () => {
    const el = document.activeElement as HTMLElement | null;
    return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
  };
  let last = 0;
  const update = () => {
    const h = Math.round(window.innerHeight);
    // the keyboard does not squeeze the layout (it only covers it, as with 100dvh)
    if (!h || h === last || (typing() && h < last)) return;
    last = h;
    root.style.setProperty('--app-h', `${h}px`);
  };
  const soon = () => requestAnimationFrame(update);
  update();
  addEventListener('resize', soon);
  addEventListener('pageshow', soon);
  addEventListener('load', soon);
  // the new size is not always there yet when the event fires
  addEventListener('orientationchange', () => setTimeout(update, 300));
  window.visualViewport?.addEventListener('resize', soon);
  // the keyboard went away
  document.addEventListener('focusout', () => setTimeout(update, 100));
  // some browsers only settle their toolbars after the first frames
  setTimeout(update, 500);
}
