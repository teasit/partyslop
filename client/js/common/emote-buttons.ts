/**
 * Emote buttons for a player: a tap sends the emote – also while another finger steers (`onTap`) –,
 * big emotes (M / L) cool down, a long press makes one a favorite (favorites come first, remembered
 * on this device). Used by the phone's
 * emote bar and panel (player page) and by the desk on a PC (/tv/<CODE>?play). A keyboard's number
 * pad sends the first emotes of the bar (`numpadEmote`, `press`).
 */
import { h, toast } from './dom.js';
import { t } from './i18n.js';
import { emoteImg, reactAvatars } from './pixel.js';
import { onTap } from './tap.js';
import { numpadDigit } from '../ui/keys.js';
import type { Emote } from '/shared/protocol.js';

const FAV_KEY = 'pp_emote_favs';
/** how long an emote is held until it becomes (or stops being) a favorite */
const FAV_HOLD = 450;

/** the number pad's keys for the first emotes of the bar: 1 … 9, then 0 */
export const NUMPAD_EMOTES = 10;

/**
 * Which emote of the bar a key of the number pad sends (0: the first), or null for any other key.
 * Never the digits above the letters – those are the games' (useKeys).
 */
export function numpadEmote(e: KeyboardEvent): number | null {
  const d = numpadDigit(e);
  return d === null ? null : (d + NUMPAD_EMOTES - 1) % NUMPAD_EMOTES;
}

/** The key of the number pad for the emote at a place of the bar ('1' for the first; '': none). */
export const numpadKey = (i: number) =>
  i >= 0 && i < NUMPAD_EMOTES ? String((i + 1) % NUMPAD_EMOTES) : '';

export interface EmoteButtons {
  /** A button for one emote (cooling down if its size still does). */
  button(e: Emote): HTMLElement;
  /** Sends an emote as a click on its button would (a key of the number pad). */
  press(e: Emote): void;
  /** Favorites first (in the given order), then the rest. */
  split(list: Emote[]): { favs: Emote[]; others: Emote[] };
  /** A click in the next `ms` is no send (after a gesture that started on a button). */
  swallowClicks(ms: number): void;
}

export function createEmoteButtons(o: {
  send(id: string): void;
  /** my player id: my own avatars act the emotion out too – like on the TV */
  me(): string | undefined;
  /** where my avatars are */
  root: HTMLElement;
  vibrate(p: number | number[]): void;
  /** a favorite was added or removed: sort the buttons again (after the press ended) */
  onFavChange(): void;
}): EmoteButtons {
  /** M / L emotes: when this player may send the next one of that size (the server checks too) */
  const coolUntil: Partial<Record<string, number>> = {};
  const favs = new Set<string>(
    (() => {
      try {
        const v: unknown = JSON.parse(localStorage.getItem(FAV_KEY) || '[]');
        return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
      } catch {
        // no storage (private mode) or garbage: none
        return [];
      }
    })(),
  );
  /** a click right after a hold (or a gesture) is not a send */
  let swallowUntil = 0;
  let rerenderTimer = 0;

  function coolDown(size: string, ms: number) {
    coolUntil[size] = Date.now() + ms;
    for (const b of document.querySelectorAll<HTMLElement>(`.emote-btn[data-size="${size}"]`)) {
      b.classList.remove('cool');
      // restart the draining bar
      void b.offsetWidth;
      b.style.setProperty('--cd', `${ms}ms`);
      b.classList.add('cool');
    }
    setTimeout(() => {
      if ((coolUntil[size] ?? 0) <= Date.now())
        for (const b of document.querySelectorAll(`.emote-btn[data-size="${size}"]`))
          b.classList.remove('cool');
    }, ms + 20);
  }

  function toggleFav(e: Emote) {
    const on = !favs.has(e.id);
    if (on) favs.add(e.id);
    else favs.delete(e.id);
    try {
      localStorage.setItem(FAV_KEY, JSON.stringify([...favs]));
    } catch {
      // remembered for this page only
    }
    o.vibrate(on ? [15, 40, 15] : 25);
    toast(t(on ? 'player.emotePanel.faved' : 'player.emotePanel.unfaved'), {
      icon: emoteImg(e, 20),
      ms: 1500,
    });
  }

  /** after a hold: sort the favorites in – once the press is over (no stray click on a new button) */
  function rerenderSoon() {
    clearTimeout(rerenderTimer);
    rerenderTimer = window.setTimeout(o.onFavChange, 300);
  }

  /** `b`: the button it was sent with (none: a key – it flies up from a button that shows, if any) */
  function send(e: Emote, b: HTMLElement | undefined) {
    const size = e.size ?? 'S';
    if ((coolUntil[size] ?? 0) > Date.now()) return void o.vibrate(30);
    o.send(e.id);
    o.vibrate(8);
    if (e.cooldown) coolDown(size, e.cooldown);
    if (e.emotion) reactAvatars(o.me(), e.emotion, o.root);
    b ??= [...document.querySelectorAll<HTMLElement>('.emote-btn')].find(
      (x) => x.dataset.emote === e.id && x.getClientRects().length > 0,
    );
    if (!b) return;
    const r = b.getBoundingClientRect();
    const fly = h(
      'div.emote-local',
      { style: { left: `${r.left + r.width / 2}px`, top: `${r.top}px` } },
      emoteImg(e, 32),
    );
    document.body.append(fly);
    setTimeout(() => fly.remove(), 700);
  }

  function button(e: Emote) {
    const size = e.size ?? 'S';
    const left = (coolUntil[size] ?? 0) - Date.now();
    let holdTimer = 0;
    let held = false;
    let sx = 0;
    let sy = 0;
    const btn = h(
      `button.emote-btn${left > 0 ? '.cool' : ''}${favs.has(e.id) ? '.fav' : ''}`,
      {
        type: 'button',
        'data-size': size,
        'data-emote': e.id,
        style: left > 0 ? { '--cd': `${left}ms` } : undefined,
        onpointerdown: (ev) => {
          if (ev.button !== 0) return;
          held = false;
          sx = ev.clientX;
          sy = ev.clientY;
          clearTimeout(holdTimer);
          holdTimer = window.setTimeout(() => {
            held = true;
            toggleFav(e);
            btn.classList.toggle('fav', favs.has(e.id));
          }, FAV_HOLD);
        },
        onpointermove: (ev) => {
          // swiping through the bar (or pulling it up) is no hold
          if (Math.hypot(ev.clientX - sx, ev.clientY - sy) > 10) clearTimeout(holdTimer);
        },
        // a held finger opens no menu or picture callout
        oncontextmenu: (ev) => ev.preventDefault(),
      },
      emoteImg(e, 34),
      // big emotes are marked (and have a cooldown)
      size !== 'S' ? h('span.emote-size', size) : null,
      h('span.emote-fav', { 'aria-hidden': 'true' }, '★'),
    );
    onTap(btn, () => {
      if (held || Date.now() < swallowUntil) return void (held = false);
      send(e, btn);
    });
    for (const k of ['pointerup', 'pointercancel', 'pointerleave'] as const)
      btn.addEventListener(k, () => {
        clearTimeout(holdTimer);
        if (held) rerenderSoon();
      });
    return btn;
  }

  return {
    button,
    press: (e) => send(e, undefined),
    split: (list) => ({
      favs: list.filter((e) => favs.has(e.id)),
      others: list.filter((e) => !favs.has(e.id)),
    }),
    swallowClicks: (ms) => {
      swallowUntil = Date.now() + ms;
    },
  };
}
