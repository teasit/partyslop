import { h } from './dom.js';
import { t } from './i18n.js';
import { emojiImg } from './pixel.js';

type OrientationLock = { lock?: (o: string) => Promise<void>; unlock?: () => void };

/** Who wants the screen held the same way right now (the game, its gate): the last one gives it back. */
const holders = new Set<object>();
/** how the screen is locked at the moment */
let locked: 'landscape' | 'portrait' | null = null;
/** full screen was entered from here (not by the player): it ends with the last holder */
let entered = false;
let pending = false;

const orientation = () => screen.orientation as unknown as OrientationLock | undefined;
/** Only touch devices that can really lock: a PC or an iPad must not jump into full screen. */
const canLock = () =>
  'requestFullscreen' in document.documentElement &&
  !!orientation()?.lock &&
  matchMedia('(pointer: coarse)').matches;

/**
 * Safari on an iPhone (and every other browser there: they are all WebKit) cannot go full screen
 * from a page – its Fullscreen API is for videos only – and hides its bars when it likes. The one
 * full screen an iPhone has is the home screen app (manifest.webmanifest, `display: standalone`).
 * True where that would help: an iPhone, not started from the home screen.
 */
const needsHomeScreen = () =>
  /iPhone|iPod/.test(navigator.userAgent) &&
  !(navigator as { standalone?: boolean }).standalone &&
  !matchMedia('(display-mode: standalone)').matches;

/**
 * "Full screen on the iPhone?" – a button that says how (a sheet over everything, also over the
 * gate), where a button cannot do it itself; null on every other device.
 */
function homeScreenHelp(): HTMLElement | null {
  if (!needsHomeScreen()) return null;
  const open = () => {
    const sheet = h(
      'div.pp-fs-sheet',
      h('div.pp-landscape-title', t('common.fullscreen.title')),
      h('div.pp-landscape-text', t('common.fullscreen.why')),
      h(
        'ol.pp-fs-steps',
        h('li', t('common.fullscreen.share')),
        h('li', t('common.fullscreen.add')),
        h('li', t('common.fullscreen.open')),
      ),
      h('button.btn.yellow', { onclick: () => sheet.remove() }, t('common.ok')),
    );
    document.body.append(sheet);
  };
  return h('button.btn.small.ghost.pp-fs-help', { onclick: open }, t('common.fullscreen.button'));
}

function giveBack() {
  if (locked) orientation()?.unlock?.();
  locked = null;
  if (entered && document.fullscreenElement) document.exitFullscreen().catch(() => {});
  entered = false;
}

/** Full screen + lock, from a tap. Does nothing when it is locked already. */
async function enter(want: 'landscape' | 'portrait') {
  if (pending || !canLock() || (document.fullscreenElement && locked === want)) return;
  pending = true;
  try {
    if (!document.fullscreenElement) {
      locked = null;
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      entered = true;
    }
    await orientation()?.lock?.(want);
    locked = want;
  } catch {
    // the browser said no: the next tap tries again
  } finally {
    pending = false;
    // the game ended meanwhile
    if (!holders.size) giveBack();
  }
}

/**
 * Keeps a phone in full screen, turned as `want`: every tap on `root` asks for it until the browser
 * agrees, and again when the player has left full screen. (Not on pointerdown: browsers don't count
 * a finger that goes down as a gesture, only one that goes up.) Not while `busy()`.
 * May be held more than once – the returned function gives it back, the last one leaves full screen.
 *
 * A game played sideways holds it from its intro to its end: `screenRouter(…, { landscape: true })`.
 */
export function lockOrientation(
  root: HTMLElement,
  want: 'landscape' | 'portrait',
  busy: () => boolean = () => false,
): () => void {
  const me = {};
  holders.add(me);
  const tap = () => {
    if (!busy()) void enter(want);
  };
  root.addEventListener('pointerup', tap, true);
  root.addEventListener('click', tap, true);
  return () => {
    root.removeEventListener('pointerup', tap, true);
    root.removeEventListener('click', tap, true);
    if (holders.delete(me) && !holders.size && !pending) giveBack();
  };
}

/**
 * "Only playable with the phone sideways": for phone screens whose layout is made for landscape
 * (a game pad, or the same board as on the TV). While it is active:
 *
 * - a touch device held upright sees nothing of the game but a full-screen "turn your phone"
 *   gate – there is deliberately no portrait layout to play with;
 * - a tap – also the gate's button – goes full screen and locks landscape where the browser can
 *   (lockOrientation); an iPhone's browser cannot, there the gate and the intro (landscapeHint)
 *   say how to start the game from the home screen, without the browser's bars;
 * - `body.pp-landscape` lets the player shell use the whole width (player.css).
 *
 * Desktop browsers (`pointer: fine`) never see the gate, whatever their window shape.
 * Returns the function that gives it all back (call it from the screen's destroy()).
 *
 * `busy()`: for a game whose phone is moved (Kanu-Cup) – called once for the whole game, with the
 * gate over all its screens but never in the middle of a movement, see portraitOnly.
 */
export function landscapeOnly(
  root: HTMLElement,
  { busy }: { busy?: () => boolean } = {},
): () => void {
  document.body.classList.add('pp-landscape');
  const off = orientationOnly(root, 'landscape', busy);
  return () => {
    off();
    document.body.classList.remove('pp-landscape');
  };
}

/**
 * "Only playable upright" – the mirror image of landscapeOnly, for a game made for portrait that
 * is held or swung (Bowling): a touch phone held sideways (`(orientation: landscape) and
 * (max-height: 500px) and (pointer: coarse)` – never a tablet or a PC) sees only a "hold your phone
 * upright" gate. Where the browser can (Android), the first tap on the screen that isn't `busy` –
 * and the gate's button – go full screen and lock portrait; the lock is given back on destroy.
 *
 * `busy()`: while it says true (the ball is held, a throw is being measured) the gate never
 * appears – the page may turn mid-swing; the gate comes once it is over and the phone is still
 * sideways. Nothing of the game is rebuilt either way: the gate only lies over it. Call it once
 * for the game (in `mount`, given back in screenRouter's `onDestroy`): the gate lies on
 * `document.body`, so the game's screens may come and go under it.
 */
export function portraitOnly(
  root: HTMLElement,
  { busy = () => false }: { busy?: () => boolean } = {},
): () => void {
  return orientationOnly(root, 'portrait', busy);
}

const GATE_MEDIA = {
  landscape: '(orientation: portrait) and (pointer: coarse)',
  portrait: '(orientation: landscape) and (max-height: 500px) and (pointer: coarse)',
};

/** The gate and the lock of landscapeOnly and portraitOnly: `want` is how the phone is held. */
function orientationOnly(
  root: HTMLElement,
  want: 'landscape' | 'portrait',
  busy?: () => boolean,
): () => void {
  const gate = h(
    `div.pp-landscape-gate.pp-gate-${want}`,
    h('div.pp-landscape-phone', emojiImg('📱', 72)),
    h('div.pp-landscape-title', t(`common.${want}.title`)),
    h('div.pp-landscape-text', t(`common.${want}.text`)),
    canLock()
      ? h('button.btn.yellow', { onclick: () => void enter(want) }, t(`common.${want}.button`))
      : null,
    want === 'landscape' ? homeScreenHelp() : null,
  );
  // without `busy`: inside its screen; with it: for the whole game, over every one of its
  // screens (a screenRouter empties `root` on each change)
  (busy ? document.body : root).append(gate);
  const offs = [lockOrientation(root, want, busy)];
  if (busy) {
    // the gate waits while the game is busy: checked when the phone turns, and again until the
    // game is no longer busy
    const mq = matchMedia(GATE_MEDIA[want]);
    let poll: ReturnType<typeof setInterval> | undefined;
    const check = () => {
      const hold = busy();
      gate.classList.toggle('pp-gate-wait', hold);
      if (hold && poll === undefined) poll = setInterval(check, 150);
      else if (!hold && poll !== undefined) {
        clearInterval(poll);
        poll = undefined;
      }
    };
    check();
    mq.addEventListener('change', check);
    // a press may start the busy moment (the game's own handler runs after this one): from then
    // on the gate waits – before the phone can turn
    const pressed = () => setTimeout(check);
    root.addEventListener('pointerdown', pressed, true);
    root.addEventListener('touchstart', pressed, { capture: true, passive: true });
    offs.push(() => {
      mq.removeEventListener('change', check);
      root.removeEventListener('pointerdown', pressed, true);
      root.removeEventListener('touchstart', pressed, true);
      clearInterval(poll);
    });
  }
  return () => {
    for (const off of offs) off();
    gate.remove();
  };
}

/**
 * For the intro of a game whose play screen is landscapeOnly: "played with the phone sideways" –
 * and, on an iPhone in its browser, how to get rid of the browser's bars (homeScreenHelp).
 */
export function landscapeHint(): HTMLElement {
  const chip = h('div.chip.pp-landscape-hint', emojiImg('📱', 18), t('common.landscape.soon'));
  const help = homeScreenHelp();
  return help ? h('div.pp-landscape-soon', chip, help) : chip;
}
