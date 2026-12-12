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
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { RefObject } from 'preact';
import { Controller, padSession, type ControllerOptions } from '../common/controller/index.js';
import { landscapeOnly } from '../common/landscape.js';
import { wheelScrollsX } from '../common/dom.js';
import { useMount } from './components.js';
import type { PlayerApi } from '../common/api.js';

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

function EmoteBtn({ cls, node, onClick }: { cls: string; node: HTMLElement; onClick: () => void }) {
  const [el] = useState(node);
  return <button class={cls} onClick={onClick} ref={useMount<HTMLButtonElement>(el)} />;
}

/**
 * The server's emotes on a pad (shown over the player on the TV). After one, all wait out
 * `cooldown` – the game's emoteCooldown. `prefix`: the game's classes (bl → .bl-emotes,
 * .bl-emote-btn); `scroll`: the mouse wheel scrolls the strip sideways.
 */
export function EmoteStrip({
  api,
  prefix,
  size,
  cooldown,
  scroll = false,
}: {
  api: PlayerApi<any>;
  prefix: string;
  size: number;
  cooldown: number;
  scroll?: boolean;
}) {
  const [list] = useState(() => api.emotes());
  const strip = useRef<HTMLDivElement>(null);
  const until = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useLayoutEffect(() => {
    if (scroll) wheelScrollsX(strip.current!);
    return () => clearTimeout(timer.current);
  }, []);
  // the cooldown: a class (not a prop) – taken off and put on again restarts its animation
  const cool = () => {
    const el = strip.current!;
    el.classList.remove('cool');
    void el.offsetWidth;
    el.classList.add('cool');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => el.classList.remove('cool'), cooldown);
  };
  return (
    <div class={list.length ? `${prefix}-emotes` : `${prefix}-emotes hidden`} ref={strip}>
      {list.map((e) => (
        <EmoteBtn
          cls={`${prefix}-emote-btn`}
          node={api.emoteImg(e, size)}
          onClick={() => {
            const now = Date.now();
            if (now < until.current) return;
            until.current = now + cooldown;
            api.emote(e.id);
            api.vibrate(8);
            cool();
          }}
        />
      ))}
    </div>
  );
}
