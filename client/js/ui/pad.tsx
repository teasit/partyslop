/**
 * Game pads in Preact screens. The stick and the buttons of the controller framework
 * (../common/controller) stay custom elements: made once with useWidget, put in place with
 * useMount (./components.tsx).
 *
 *   const stick = useWidget(() => joystick({ label: t('x.player.stick') }));
 *   const boost = useWidget(() => padButton({ label: t('x.player.boost') }, api.emojiImg('⚡', 52)));
 *   usePadSession(pad);
 *   useController(() => ({ send: (s) => api.send({ a: 'pad', ...s }), stick, buttons: [...] }));
 *   return <div class="x-pad" ref={pad}><div ref={useMount(stick)} /> …</div>;
 */
import { useEffect, useRef } from 'preact/hooks';
import type { RefObject } from 'preact';
import { Controller, padSession, type ControllerOptions } from '../common/controller/index.js';
import { landscapeOnly } from '../common/landscape.js';

/**
 * While the pad is shown: the screen stays on, full screen on the first touch and – with
 * `landscape` – held sideways only (see padSession, landscapeOnly).
 */
export function usePadSession(ref: RefObject<HTMLElement | null>, { landscape = true } = {}) {
  useEffect(() => {
    const el = ref.current!;
    const release = padSession(el, { landscape });
    const gateOff = landscape ? landscapeOnly(el) : null;
    return () => {
      release();
      gateOff?.();
    };
  }, []);
}

/**
 * The controller that sends the pad's state – running while the screen is shown (the ref: its
 * `state` for whoever needs it, set once the screen is mounted).
 */
export function useController(make: () => ControllerOptions): RefObject<Controller | null> {
  const ctl = useRef<Controller | null>(null);
  useEffect(() => {
    const c = new Controller(make());
    ctl.current = c;
    c.start();
    return () => c.stop();
  }, []);
  return ctl;
}

/** Calls `fn` while the screen is shown whenever `el` fires `type` (a pad button's 'press'). */
export function useListener(el: EventTarget, type: string, fn: (e: Event) => void) {
  const latest = useRef(fn);
  latest.current = fn;
  useEffect(() => {
    const f = (e: Event) => latest.current(e);
    el.addEventListener(type, f);
    return () => el.removeEventListener(type, f);
  }, [el, type]);
}
