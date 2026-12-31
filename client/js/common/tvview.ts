import { closeOnBack } from './back.js';
import { h } from './dom.js';
import { t } from './i18n.js';
import { isPhone } from './device.js';
import { closeBtn } from './ui.js';
import type { Emote } from '/shared/protocol.js';

/**
 * The TV picture on a player's own screen: the lobby's read-only TV view (/tv/<CODE>?embed, silent)
 * in a frame. From iPad mini width up it sits next to the controls (`split`, on by default and
 * remembered) – sideways, a tablet has a PC's layout (setPc); on a phone it opens full screen. The lobby owner switches it with 📺 in the remote
 * (`toggle`), other players have no button for it. A PC client needs no TV at all.
 */
export interface TvView {
  /** shows or hides the picture (📺 in the owner's remote) */
  toggle(): void;
  /** the picture is on screen */
  shown(): boolean;
  /** this is the lobby's owner, who can hide the picture: only then the stored choice counts */
  setOwner(on: boolean): void;
  /** the lobby changed (null: none) */
  setCode(code: string | null): void;
  /**
   * no TV in the lobby, this is the owner's phone: the TV view runs even while it isn't shown
   * (hidden, `data-speaker` and `data-hidden` on the frame) – it passes the game's sound on to the phones with 🔊 on
   */
  setSpeaker(on: boolean): void;
  /**
   * this is the lobby's owner: the picture is the TV lobby with the VIP's buttons
   * (`data-control` on the frame) – on a PC the owner hosts and plays in one window
   */
  setControl(on: boolean): void;
  /** the page shows a game in its PC layout (WideFrame): no picture next to it, `toggle` opens it */
  setNative(on: boolean): void;
  /**
   * the lobby: the TV page is laid out to the pane's own shape (no black bars) – games keep the
   * TV's 16:9, their stages are made for it
   */
  setFill(on: boolean): void;
  /**
   * a PC or a tablet plays (the player page's PC layout): the picture is always next to the game (no 📺 to
   * fold it away) and stays loaded while a game's own PC layout hides it – it is this PC's host
   * screen, a game coming back to it doesn't start it over
   */
  setPc(on: boolean): void;
}

/**
 * A PC plays: its page is the host screen in a frame, with no team picker of its own – the player
 * picks a team in the frame's team columns (js/host/lobby.tsx), the page sends it. The frame's
 * emotes go to the page while it hides the frame (js/host/main.ts).
 */
declare global {
  interface Window {
    psTeam?: { on: () => boolean; pick: (team: number) => void };
    /**
     * A PC plays a game in its own PC layout (WideFrame): the host screen in the frame is hidden,
     * the page shows the players' emotes itself while `on()` (`show`: false – no room), and the
     * sender's avatars there act the emotion out.
     */
    psEmote?: { on: () => boolean; show: (pid: string, emote: Emote) => boolean };
  }
}

const SPLIT_KEY = 'pp_tv_split';
/** the narrowest window with the picture next to the controls (an iPad mini is 744 CSS px) */
const SPLIT_MIN = 744;
/** the frame is laid out like a TV (16:9) and scaled to fit: the TV page isn't made for a phone's width */
const TV_W = 1280;
const TV_H = 720;

export function createTvView({
  onInput,
}: {
  /**
   * a click or key press in the picture (the owner's lobby buttons): it counts for this page too –
   * browsers allow sound only after one, and on a PC most of them land in the picture (a key of
   * the number pad sends an emote from there, too)
   */
  onInput?: (e: Event) => void;
} = {}): TvView {
  let code: string | null = null;
  let owner = false;
  let fullOpen = false;
  let speaker = false;
  let control = false;
  let native = false;
  let fill = false;
  let pc = false;
  /**
   * Another address is another frame element: one that goes from page to page adds each of them to
   * the browser's history, and the back gesture would go through them, unseen.
   */
  const newFrame = () => {
    const f = h('iframe.tv-frame', { title: t('viewer.badge') }) as HTMLIFrameElement;
    f.addEventListener('load', () => {
      shareTopbar();
      const win = f.contentWindow;
      if (!onInput || !win) return;
      win.addEventListener('pointerdown', onInput, true);
      win.addEventListener('keydown', onInput, true);
    });
    return f;
  };
  let frame = newFrame();
  const pane = h('div.tv-pane.hidden', frame);
  const closeEl = closeBtn(() => setFull(false), { cls: 'tv-close' });
  pane.append(closeEl);
  document.body.append(pane);
  closeOnBack(pane, () => setFull(false));

  const splitAllowed = () => !isPhone() && window.innerWidth >= SPLIT_MIN;
  const splitPref = () => {
    // nobody else could bring a hidden picture back
    if (pc || !owner) return true;
    try {
      return localStorage.getItem(SPLIT_KEY) !== '0';
    } catch {
      return true;
    }
  };
  function toggle() {
    if (splitAllowed() && !native) {
      try {
        localStorage.setItem(SPLIT_KEY, splitPref() ? '0' : '1');
      } catch {
        /* private mode */
      }
    } else fullOpen = !fullOpen;
    update();
  }

  function setFull(on: boolean) {
    fullOpen = on;
    update();
  }

  function update() {
    const split = !!code && splitAllowed() && splitPref() && !native;
    const full = !!code && (!splitAllowed() || native) && fullOpen;
    const shown = split || full;
    document.body.classList.toggle('tv-split', split);
    pane.classList.toggle('hidden', !shown);
    pane.classList.toggle('tv-full', full);
    closeEl.classList.toggle('hidden', !full);
    // the frame only runs while it is seen (a 3D game in a hidden frame would cost battery) – or
    // while it is the lobby's speaker, or a PC's host screen: hidden, it rests (js/host/rest.ts)
    const src = (shown || speaker || pc) && code ? `/tv/${code}?embed` : '';
    const old = frame;
    const changed = (old.getAttribute('src') ?? '') !== src;
    if (changed) frame = newFrame();
    // its roles: the host screen follows them while it runs (a TV that joins doesn't reload it)
    frame.toggleAttribute('data-speaker', speaker);
    frame.toggleAttribute('data-control', control);
    frame.toggleAttribute('data-pc', pc);
    frame.toggleAttribute('data-hidden', !shown);
    if (changed) {
      if (src) frame.setAttribute('src', src);
      old.replaceWith(frame);
      fit();
    }
  }

  // scale the 1280×720 picture into the pane, centred (black bars) – or, filling, 1280 wide and as
  // high as the pane's shape asks
  function fit() {
    const { width: w, height: hh } = pane.getBoundingClientRect();
    if (!w || !hh) return;
    if (fill) {
      const k = w / TV_W;
      frame.style.height = `${Math.round(hh / k)}px`;
      frame.style.transform = `scale(${k})`;
    } else {
      const k = Math.min(w / TV_W, hh / TV_H);
      frame.style.height = '';
      frame.style.transform = `translate(${(w - TV_W * k) / 2}px, ${(hh - TV_H * k) / 2}px) scale(${k})`;
    }
    shareTopbar();
  }
  /**
   * A PC: the page's top bar (publishTopbar) hovers over the picture's top right corner – the host
   * screen in the frame keeps clear of it like of its own bar on a TV (--topbar-w/-h, in its px).
   * The emotes at the foot of the page's right column (--emotes-h) sit in the lobby's players panel.
   */
  function shareTopbar() {
    const doc = pc ? frame.contentDocument : null;
    if (!doc?.documentElement) return;
    const css = getComputedStyle(document.documentElement);
    const bw = parseFloat(css.getPropertyValue('--topbar-w')) || 0;
    const bh = parseFloat(css.getPropertyValue('--topbar-h')) || 0;
    const r = frame.getBoundingClientRect();
    const k = r.width / TV_W || 1;
    const over = r.right - (window.innerWidth - bw);
    const below = bh - r.top;
    const on = bw > 0 && over > 0 && below > 0;
    doc.documentElement.style.setProperty('--topbar-w', `${on ? Math.ceil(over / k) : 0}px`);
    doc.documentElement.style.setProperty('--topbar-h', `${on ? Math.ceil(below / k) : 0}px`);
    const eh = parseFloat(css.getPropertyValue('--emotes-h')) || 0;
    doc.documentElement.style.setProperty('--emotes-h', `${Math.ceil(eh / k)}px`);
  }
  window.addEventListener('topbar', shareTopbar);
  window.addEventListener('emotes', shareTopbar);
  new ResizeObserver(fit).observe(pane);
  window.addEventListener('resize', update);
  return {
    toggle,
    shown: () => !pane.classList.contains('hidden'),
    setOwner(on) {
      if (on === owner) return;
      owner = on;
      update();
    },
    setCode(c) {
      if (c === code) return;
      code = c;
      if (!c) fullOpen = false;
      update();
    },
    setSpeaker(on) {
      if (on === speaker) return;
      speaker = on;
      update();
    },
    setControl(on) {
      if (on === control) return;
      control = on;
      update();
    },
    setFill(on) {
      if (on === fill) return;
      fill = on;
      fit();
    },
    setPc(on) {
      if (on === pc) return;
      pc = on;
      update();
      shareTopbar();
    },
    setNative(on) {
      if (on === native) return;
      native = on;
      if (!on) fullOpen = false;
      update();
    },
  };
}
