import { kiosk } from './kiosk.js';

/**
 * What kind of screen this is: a phone plays in the lobby (/<CODE>, the VIP with the remote), a
 * bigger screen (tablet from iPad mini size, laptop, TV) can show the lobby's shared screen
 * (/tv/<CODE>). `?tv` in the address forces the big-screen behaviour (e.g. a phone on a projector).
 */
export function isPhone(): boolean {
  if (new URLSearchParams(location.search).has('tv') || kiosk) return false;
  const touch = matchMedia('(pointer: coarse)').matches;
  // the short side of the screen: phones are well below an iPad mini (744 CSS px)
  return touch && Math.min(window.screen.width, window.screen.height) < 600;
}

/** From which size a page counts as a big screen (an iPad in landscape is one). */
export const WIDE_QUERY = '(min-width: 900px) and (min-height: 600px)';
/** … with a mouse: a PC (or a laptop). */
export const PC_QUERY = `${WIDE_QUERY} and (pointer: fine)`;

/** A PC: a big screen with a mouse and a keyboard – no phone UI there, the keys play. */
export const isPc = () => !isPhone() && matchMedia(PC_QUERY).matches;
