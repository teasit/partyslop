/**
 * A pressed button sinks into its side (.btn, public/css/pixel.css). :active alone would end with a
 * quick tap, before the face is down: `data-down` keeps it there for at least MIN_MS, so that every
 * press shows the whole way. The page's main.ts imports this once, games have nothing to do.
 */
const MIN_MS = 90;

let release: (() => void) | null = null;

document.addEventListener(
  'pointerdown',
  (ev) => {
    release?.();
    const btn = (ev.target as Element | null)?.closest?.<HTMLElement>('.btn:not(:disabled)');
    if (!btn || ev.button !== 0) return;
    const since = performance.now();
    btn.dataset.down = '';
    release = () => {
      release = null;
      setTimeout(
        () => {
          delete btn.dataset.down;
        },
        Math.max(0, MIN_MS - (performance.now() - since)),
      );
    };
  },
  true,
);
for (const end of ['pointerup', 'pointercancel', 'dragend'])
  document.addEventListener(end, () => release?.(), true);
