import { h } from '../common/dom.js';

/**
 * A round button that floats over the player's screen and can be dragged anywhere on it (the VIP's
 * remote). It stays inside `area` – between the header and the emotes, whichever way the phone is
 * held – so it never covers the menu or the emotes. Default: bottom right. Where it was left is
 * remembered on this device.
 */
export interface Fab {
  el: HTMLButtonElement;
  show(on: boolean): void;
}

/** px between the button and the edges of the area */
const MARGIN = 12;
/** px a finger may wander before a tap is a drag */
const SLOP = 8;

/** Where it is, as a share of the way: 0 = left / top, 1 = right / bottom (fits every screen). */
interface Spot {
  x: number;
  y: number;
}
const share = (n: unknown) =>
  typeof n === 'number' && Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 1;

export function createFab({
  cls,
  icon,
  label,
  area,
  storageKey,
  onClick,
}: {
  cls: string;
  icon: Node;
  label: string;
  area: HTMLElement;
  storageKey: string;
  onClick: () => void;
}): Fab {
  const spot: Spot = { x: 1, y: 1 };
  try {
    const p = JSON.parse(localStorage.getItem(storageKey) || 'null') as Partial<Spot> | null;
    spot.x = share(p?.x);
    spot.y = share(p?.y);
  } catch {
    /* private mode or garbage: the default */
  }
  /** the click after a drag opens nothing */
  let dragged = false;
  const el = h(
    `button.fab.${cls}.hidden`,
    {
      type: 'button',
      'aria-label': label,
      title: label,
      onclick: () => {
        if (!dragged) onClick();
        dragged = false;
      },
    },
    icon,
  ) as HTMLButtonElement;
  document.body.append(el);

  /** the top left corner it can have, and how far it can go from there */
  function room() {
    const r = area.getBoundingClientRect();
    return {
      left: r.left + MARGIN,
      top: r.top + MARGIN,
      w: Math.max(0, r.width - el.offsetWidth - 2 * MARGIN),
      h: Math.max(0, r.height - el.offsetHeight - 2 * MARGIN),
    };
  }
  function place() {
    if (el.classList.contains('hidden')) return;
    const a = room();
    el.style.left = `${Math.round(a.left + a.w * spot.x)}px`;
    el.style.top = `${Math.round(a.top + a.h * spot.y)}px`;
  }

  el.addEventListener('dragstart', (ev) => ev.preventDefault());
  el.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return;
    dragged = false;
    const { clientX: x0, clientY: y0, pointerId } = ev;
    const from = el.getBoundingClientRect();
    el.setPointerCapture(pointerId);
    const move = (m: PointerEvent) => {
      if (m.pointerId !== pointerId) return;
      const dx = m.clientX - x0;
      const dy = m.clientY - y0;
      if (!dragged && Math.hypot(dx, dy) < SLOP) return;
      dragged = true;
      el.classList.add('dragging');
      const a = room();
      if (a.w) spot.x = share((from.left + dx - a.left) / a.w);
      if (a.h) spot.y = share((from.top + dy - a.top) / a.h);
      place();
    };
    const stop = (m: PointerEvent) => {
      if (m.pointerId !== pointerId) return;
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', stop);
      el.removeEventListener('pointercancel', stop);
      el.classList.remove('dragging');
      if (!dragged) return;
      try {
        localStorage.setItem(storageKey, JSON.stringify(spot));
      } catch {
        /* private mode: until the page reloads */
      }
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', stop);
    el.addEventListener('pointercancel', stop);
  });
  // the header or the emotes come and go, the phone is turned
  new ResizeObserver(place).observe(area);
  window.addEventListener('resize', place);

  return {
    el,
    show(on) {
      el.classList.toggle('hidden', !on);
      place();
    },
  };
}
