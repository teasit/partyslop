import { isPhone } from './device.js';

/**
 * A phone screen that stays whole while its text field is typed in: picture and field share the
 * room above the on-screen keyboard.
 *
 * The keyboard only covers the page. To show the field, the browser pushes the whole page up, and
 * what one types about (Kritzeln's picture) leaves the screen. So as soon as a field in `box` gets
 * the focus, #app is pinned to the part of the window that stays visible: `kb-fit` on <html> (no
 * header, no emote bar: player.css), `--kb-h` its height, `--kb-top` how far the browser pushed the
 * page anyway. The screen's own CSS makes its parts fit (`.kb-fit .xy-…`).
 *
 * Phones only. Returns the function that ends it.
 */

/** Less than this is a browser toolbar, not a keyboard (CSS px). */
const MIN_KEYBOARD = 120;
/** No keyboard this long after the focus: there is none (a Bluetooth keyboard). */
const SHOW_MS = 1000;

/** The window's height above the keyboard, by the window's width (upright / sideways). */
const known = new Map<number, number>();

export function fitAboveKeyboard(box: HTMLElement): () => void {
  const vv = window.visualViewport;
  if (!vv || !isPhone()) return () => {};
  const root = document.documentElement;
  let width = window.innerWidth;
  /** the window's height without a keyboard */
  let full = window.innerHeight;
  /** the keyboard has been seen since the field got the focus */
  let up = false;
  let waiting: ReturnType<typeof setTimeout> | undefined;
  let frame = 0;
  let ended = false;

  const typing = () => {
    const el = document.activeElement;
    return !!el && box.contains(el) && /^(INPUT|TEXTAREA)$/.test(el.tagName);
  };
  const fit = (height: number) => {
    root.style.setProperty('--kb-h', `${Math.round(height)}px`);
    root.style.setProperty('--kb-top', `${Math.round(vv.offsetTop)}px`);
    root.classList.add('kb-fit');
  };
  const release = () => {
    clearTimeout(waiting);
    waiting = undefined;
    up = false;
    root.classList.remove('kb-fit');
    root.style.removeProperty('--kb-h');
    root.style.removeProperty('--kb-top');
  };
  const update = () => {
    if (ended) return;
    if (window.innerWidth !== width) {
      width = window.innerWidth;
      full = 0;
    }
    // (some browsers shrink the window itself for the keyboard)
    full = Math.max(full, window.innerHeight);
    const height = vv.height * vv.scale;
    if (!typing()) release();
    else if (full - height >= MIN_KEYBOARD) {
      clearTimeout(waiting);
      waiting = undefined;
      up = true;
      known.set(width, height);
      fit(height);
    } else if (up)
      release(); // put away with the field still focused (Android's back button)
    else if (waiting) fit(known.get(width) ?? full / 2);
  };
  // fit before the keyboard is there, then the browser has no reason to push the page – but only
  // after the tap is over: its click must not land on what moved under the finger
  const onFocus = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      if (!typing()) return;
      clearTimeout(waiting);
      waiting = setTimeout(() => {
        waiting = undefined;
        if (!up) release();
      }, SHOW_MS);
      update();
    });
  };
  // (later: the tap that took the focus away still has its click to come)
  const onBlur = () => setTimeout(update, 100);
  // a button (send) leaves the focus in the field: the keyboard stays for the next guess
  const onDown = (e: Event) => {
    if (typing() && (e.target as Element).closest('button')) e.preventDefault();
  };
  box.addEventListener('focusin', onFocus);
  box.addEventListener('focusout', onBlur);
  box.addEventListener('mousedown', onDown);
  vv.addEventListener('resize', update);
  vv.addEventListener('scroll', update);
  if (typing()) onFocus();
  return () => {
    cancelAnimationFrame(frame);
    box.removeEventListener('focusin', onFocus);
    box.removeEventListener('focusout', onBlur);
    box.removeEventListener('mousedown', onDown);
    vv.removeEventListener('resize', update);
    vv.removeEventListener('scroll', update);
    ended = true;
    release();
  };
}
