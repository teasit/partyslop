import { h } from './dom.js';
import { t } from './i18n.js';
import { emojiImg } from './pixel.js';

type OrientationLock = { lock?: (o: string) => Promise<void>; unlock?: () => void };

/**
 * "Only playable with the phone sideways": for phone screens whose layout is made for landscape
 * (a game pad, or the same board as on the TV). While it is active:
 *
 * - a touch device held upright sees nothing of the game but a full-screen "turn your phone"
 *   gate – there is deliberately no portrait layout to play with;
 * - the gate's button (where the browser can) goes full screen and locks landscape;
 * - `body.pp-landscape` lets the player shell use the whole width (player.css).
 *
 * Desktop browsers (`pointer: fine`) never see the gate, whatever their window shape.
 * Returns the function that gives it all back (call it from the screen's destroy()).
 */
export function landscapeOnly(root: HTMLElement): () => void {
  document.body.classList.add('pp-landscape');
  const off = orientationOnly(root, 'landscape');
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
  const de = document.documentElement;
  const orient = screen.orientation as unknown as OrientationLock | undefined;
  const canLock = 'requestFullscreen' in de && !!orient?.lock;
  let asked = false;
  const lock = () => {
    if (asked || !de.requestFullscreen || document.fullscreenElement) {
      // already full screen (e.g. by padSession): only the lock is missing
      orient?.lock?.(want).catch(() => {});
      return;
    }
    asked = true;
    de.requestFullscreen({ navigationUI: 'hide' })
      .then(() => orient?.lock?.(want))
      .catch(() => {});
  };
  const gate = h(
    `div.pp-landscape-gate.pp-gate-${want}`,
    h('div.pp-landscape-phone', emojiImg('📱', 72)),
    h('div.pp-landscape-title', t(`common.${want}.title`)),
    h('div.pp-landscape-text', t(`common.${want}.text`)),
    canLock ? h('button.btn.yellow', { onclick: lock }, t(`common.${want}.button`)) : null,
  );
  // landscapeOnly: inside its screen; portraitOnly: for the whole game, over every one of its
  // screens (a screenRouter empties `root` on each change)
  (want === 'portrait' ? document.body : root).append(gate);
  const offs: (() => void)[] = [];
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
    // a tap that isn't part of the game's busy moment locks the screen (a tap is needed for it)
    if (canLock) {
      const tap = () => !busy() && !document.fullscreenElement && lock();
      root.addEventListener('click', tap, true);
      offs.push(() => root.removeEventListener('click', tap, true));
    }
  }
  return () => {
    for (const off of offs) off();
    gate.remove();
    if (asked) {
      orient?.unlock?.();
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    }
  };
}

/** For the intro of a game whose play screen is landscapeOnly: "played with the phone sideways". */
export function landscapeHint(): HTMLElement {
  return h('div.chip.pp-landscape-hint', emojiImg('📱', 18), t('common.landscape.soon'));
}
