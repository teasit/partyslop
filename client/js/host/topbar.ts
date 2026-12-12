/**
 * The TV's top bar (Pause / Weiter / Beenden / music / sound) is fixed in the top right corner,
 * over the game screen, and its size changes: Pause only in games that can pause, Weiter hidden
 * while paused, the language, the window. So instead of a guessed number, layouts that share its
 * corner read how far it reaches, published on <html> in px:
 *
 *   --topbar-w   from the right edge of the window to the bar's left edge
 *   --topbar-h   from the top of the window to the bar's bottom edge
 *
 * A header row keeps clear of it with `padding-right: var(--topbar-room)` (shared-host.css).
 */
export function publishTopbar(bar: HTMLElement) {
  const root = document.documentElement;
  const update = () => {
    const r = bar.getBoundingClientRect();
    root.style.setProperty('--topbar-w', `${Math.ceil(root.clientWidth - r.left)}px`);
    root.style.setProperty('--topbar-h', `${Math.ceil(r.bottom)}px`);
  };
  // the bar's own size (buttons shown / hidden, its vw-sized font) and the window's
  new ResizeObserver(update).observe(bar);
  window.addEventListener('resize', update);
  update();
}
