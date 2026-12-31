import { clear, h, wheelScrollsX } from './dom.js';
import { t } from './i18n.js';
import { numpadKey } from './emote-buttons.js';
import type { Emote } from '/shared/protocol.js';

/**
 * A PC's emotes (the player page in its PC layout): a bar on every screen – lobby, game, podium.
 * Games don't know about it.
 *
 * - Its own place is the foot of the right column, like on the phone (`dock`): under my controls,
 *   under the lobby's players. The page keeps that place free (--emotes-h, player.css says where it
 *   is on which screen).
 * - ⠿ drags it out of there: it floats above the screen and sticks to the bottom or the top edge
 *   (whichever is nearer), anywhere from left to right. Dragged into the bottom right corner it is
 *   back in its place.
 * - ▲ unfolds it into a panel with every emote (★ favorites first) that scrolls with the wheel;
 *   folded it is one row (the wheel scrolls it sideways).
 * - Unfolded it is resizable: its right side sets the width, its free edge (the top at the bottom
 *   of the screen, the bottom at the top) the height, the corner both.
 *
 * - The first emotes show the key of the number pad that sends them (1 … 9, 0): the favorites come
 *   first, so they have the keys (the page listens, see numpadEmote).
 *
 * Position, size and folding are remembered on this device; it never gets bigger than the window.
 * The buttons come from createEmoteButtons (cooldown, favorites).
 */
export interface EmoteFloat {
  el: HTMLElement;
  /** draws the emotes: favorites first */
  render(favs: Emote[], others: Emote[]): void;
  /** shown only while emotes can be sent (in a lobby or a game) */
  show(on: boolean): void;
}

type Edge = 'bottom' | 'top';
interface Place {
  /** in its own place at the foot of the right column; x and w are for a bar dragged out of it */
  dock: boolean;
  edge: Edge;
  /** left edge, px from the left of the window */
  x: number;
  /** width, px */
  w: number;
  /** height unfolded, px */
  h: number;
  open: boolean;
}

const KEY = 'pp_emote_float';
const MARGIN = 10;
const MIN_W = 220;
const MIN_H = 150;
/** this near to the bottom right corner a dragged bar goes back to its place */
const SNAP = 60;
const DEFAULT: Place = { dock: true, edge: 'bottom', x: MARGIN, w: 520, h: 320, open: false };

function load(): Place {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) || 'null') as Partial<Place> | null;
    if (!p || typeof p !== 'object') return { ...DEFAULT };
    return {
      // stored before there was a dock: only a bar that was moved stays where it is
      dock: p.dock ?? (p.edge !== 'top' && (p.x ?? MARGIN) === MARGIN),
      edge: p.edge === 'top' ? 'top' : 'bottom',
      x: Number.isFinite(p.x) ? Number(p.x) : DEFAULT.x,
      w: Number.isFinite(p.w) ? Number(p.w) : DEFAULT.w,
      h: Number.isFinite(p.h) ? Number(p.h) : DEFAULT.h,
      open: !!p.open,
    };
  } catch {
    return { ...DEFAULT };
  }
}

export function createEmoteFloat({ button }: { button: (e: Emote) => HTMLElement }): EmoteFloat {
  const place = load();
  const save = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(place));
    } catch {
      /* private mode */
    }
  };

  const fold = h('button.btn.ghost.small.ef-fold', {
    type: 'button',
    onclick: () => {
      place.open = !place.open;
      save();
      layout();
    },
  });
  const grip = h(
    'button.ef-grip',
    { type: 'button', 'aria-label': t('emoteFloat.move'), title: t('emoteFloat.move') },
    '⠿',
  );
  const body = h('div.ef-body');
  const handle = (dir: 'x' | 'y' | 'xy') =>
    h(`div.ef-rs.ef-rs-${dir}`, { title: t('emoteFloat.resize'), 'aria-hidden': 'true' });
  const rsX = handle('x');
  const rsY = handle('y');
  const rsXY = handle('xy');
  const el = h(
    'div.emote-float.hidden',
    { role: 'toolbar', 'aria-label': t('emoteFloat.title') },
    h('div.ef-head', grip, h('span.ef-title', t('emoteFloat.title')), fold),
    body,
    rsX,
    rsY,
    rsXY,
  );
  document.body.append(el);
  // folded, the wheel scrolls the row sideways (unfolded the panel scrolls up and down by itself)
  wheelScrollsX(body);
  el.addEventListener('dragstart', (ev) => ev.preventDefault());

  /** the top bar (publishTopbar): the emotes at the top edge stay below it */
  const topInset = () =>
    parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--topbar-h')) || 0;

  let room = 0;
  /**
   * --emotes-h: the room the page keeps free at the foot of the right column (0: the bar floats).
   * Unfolded it lies over the column, which stays as it is. `emotes` on the window: it changed.
   */
  function publishHeight() {
    if (place.dock && place.open && el.offsetHeight) return;
    const px = place.dock ? el.offsetHeight : 0;
    if (px === room) return;
    room = px;
    document.documentElement.style.setProperty('--emotes-h', `${px}px`);
    window.dispatchEvent(new Event('emotes'));
  }
  new ResizeObserver(publishHeight).observe(el);

  /** applies the place, fitted into the window (a smaller window doesn't change what is stored) */
  function layout() {
    const W = window.innerWidth;
    const H = window.innerHeight - topInset();
    const w = Math.max(Math.min(MIN_W, W - 2 * MARGIN), Math.min(place.w, W - 2 * MARGIN));
    const x = Math.max(MARGIN, Math.min(place.x, W - w - MARGIN));
    const hh = Math.max(Math.min(MIN_H, H - 2 * MARGIN), Math.min(place.h, H - 2 * MARGIN));
    el.dataset.edge = place.edge;
    el.classList.toggle('open', place.open);
    el.classList.toggle('dock', place.dock);
    el.style.left = place.dock ? '' : `${x}px`;
    el.style.width = place.dock ? '' : `${w}px`;
    el.style.height = place.open ? `${hh}px` : '';
    publishHeight();
    const up = place.edge === 'bottom';
    fold.textContent = place.open === up ? '▼' : '▲';
    const label = t(place.open ? 'emoteFloat.fold' : 'emoteFloat.unfold');
    fold.setAttribute('aria-label', label);
    fold.title = label;
    fold.setAttribute('aria-expanded', String(place.open));
  }

  /**
   * a drag from `from`: `step` gets the distance moved, the place is stored at the end. The pointer
   * is captured: over the TV picture (an iframe) the moves would go to the frame's page.
   */
  function drag(from: HTMLElement, step: (dx: number, dy: number, ev: PointerEvent) => void) {
    from.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0) return;
      ev.preventDefault();
      const { clientX: x0, clientY: y0, pointerId } = ev;
      // out of its place it starts where it is
      const at = el.getBoundingClientRect();
      const start = place.dock
        ? { ...place, edge: 'bottom' as const, x: at.left, w: at.width }
        : { ...place };
      from.setPointerCapture(pointerId);
      el.classList.add('dragging');
      const move = (m: PointerEvent) => {
        if (m.pointerId !== pointerId) return;
        Object.assign(place, start);
        step(m.clientX - x0, m.clientY - y0, m);
        layout();
      };
      const stop = (m: PointerEvent) => {
        if (m.pointerId !== pointerId) return;
        from.removeEventListener('pointermove', move);
        from.removeEventListener('pointerup', stop);
        from.removeEventListener('pointercancel', stop);
        el.classList.remove('dragging');
        // what was stored is what is shown (fitted into this window)
        const r = el.getBoundingClientRect();
        if (!place.dock) {
          place.x = Math.round(r.left);
          place.w = Math.round(r.width);
        }
        if (place.open) place.h = Math.round(r.height);
        save();
      };
      from.addEventListener('pointermove', move);
      from.addEventListener('pointerup', stop);
      from.addEventListener('pointercancel', stop);
    });
  }
  const x0 = () => el.getBoundingClientRect().left;
  drag(grip, (dx, _dy, m) => {
    place.x = place.x + dx;
    // near the corner: back in its place (a click on ⠿ alone doesn't take it out either)
    place.dock =
      place.x + place.w > window.innerWidth - SNAP && m.clientY > window.innerHeight - 2 * SNAP;
    place.edge = m.clientY < topInset() + (window.innerHeight - topInset()) / 2 ? 'top' : 'bottom';
  });
  const resizeW = (dx: number) => {
    if (place.dock) return;
    place.w = Math.max(MIN_W, Math.min(place.w + dx, window.innerWidth - x0() - MARGIN));
  };
  const resizeH = (dy: number) => {
    place.h = Math.max(MIN_H, place.h + (place.edge === 'bottom' ? -dy : dy));
  };
  drag(rsX, (dx) => resizeW(dx));
  drag(rsY, (_dx, dy) => resizeH(dy));
  drag(rsXY, (dx, dy) => {
    resizeW(dx);
    resizeH(dy);
  });
  window.addEventListener('resize', layout);
  layout();

  return {
    el,
    render(favs, others) {
      const scroll = body.scrollTop;
      clear(body);
      const all = [...favs, ...others];
      el.classList.toggle('empty', !all.length);
      /** a button with its key of the number pad (the place in the bar: favorites first) */
      const keyed = (e: Emote) => {
        const b = button(e);
        const key = numpadKey(all.indexOf(e));
        if (key) {
          b.append(h('kbd.emote-key', { 'aria-hidden': 'true' }, key));
          b.title = t('emoteFloat.key', { key });
        }
        return b;
      };
      if (favs.length && others.length) {
        body.append(
          h('h3.ef-sub', t('player.emotePanel.favs')),
          h('div.ef-grid', ...favs.map(keyed)),
          h('h3.ef-sub', t('player.emotePanel.all')),
          h('div.ef-grid', ...others.map(keyed)),
        );
      } else body.append(h('div.ef-grid', ...all.map(keyed)));
      body.scrollTop = scroll;
    },
    show(on) {
      el.classList.toggle('hidden', !on);
      if (on) layout();
    },
  };
}
