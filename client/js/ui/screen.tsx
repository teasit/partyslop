/**
 * Preact screens: a component as a screen of screenRouter (../common/ui.ts). A game can move one
 * screen at a time – imperative factories and components mix in the same router.
 *
 *   import { screen, useGameEvent } from '/js/ui/screen.js';
 *
 *   function Place({ data, api }: ScreenProps<V<'place'>, Api>) {
 *     useGameEvent<Ev>((e) => e.e === 'place' && api.audio.submit());
 *     return <div class="zs-card">{data.event}</div>;
 *   }
 *   export const mount = (root, api) => screenRouter(root, api, { intro, place: screen(Place) });
 *
 * The component is rendered when the screen starts, re-rendered with every update of the view
 * (same screen and key – its state and effects live on) and unmounted when the screen ends.
 */
import { createContext, render, type ComponentType } from 'preact';
import { useContext, useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import type { SubScreen } from '../common/ui.js';

export interface ScreenProps<D, A> {
  data: D;
  api: A;
}

type Listener = (e: unknown, now?: number) => void;

interface ScreenCtx {
  root: HTMLElement;
  listeners: Set<Listener>;
}

const Ctx = createContext<ScreenCtx | null>(null);

/** A component → a screen factory for screenRouter. */
export function screen<D, A, E = unknown>(Component: ComponentType<ScreenProps<D, A>>) {
  return (root: HTMLElement, data: D, api: A): SubScreen<D, E> => {
    const ctx: ScreenCtx = { root, listeners: new Set() };
    const draw = (d: D) =>
      render(
        <Ctx.Provider value={ctx}>
          <Component data={d} api={api} />
        </Ctx.Provider>,
        root,
      );
    draw(data);
    return {
      update: draw,
      onEvent(e, now) {
        for (const f of ctx.listeners) f(e, now);
      },
      destroy() {
        render(null, root);
      },
    };
  };
}

function useScreen(): ScreenCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('only inside a screen(…) component');
  return c;
}

/** The game's events while this screen is shown (`now`: the server's clock when it was sent). */
export function useGameEvent<E>(fn: (e: E, now?: number) => void) {
  const { listeners } = useScreen();
  const latest = useRef(fn);
  latest.current = fn;
  useEffect(() => {
    const f: Listener = (e, now) => latest.current(e as E, now);
    listeners.add(f);
    return () => {
      listeners.delete(f);
    };
  }, [listeners]);
}

/** The screen's root element (for helpers that work on it, e.g. landscapeOnly). */
export function useScreenRoot(): HTMLElement {
  return useScreen().root;
}

/**
 * Runs `frame(left, fraction)` on every animation frame until `endsAt` (server time) – for bars
 * and numbers that count down without re-rendering. `fraction`: 1 at the start, 0 at the end.
 */
export function useCountdown(
  endsAt: number | null | undefined,
  serverNow: () => number,
  frame: (left: number, fraction: number) => void,
) {
  const latest = useRef(frame);
  latest.current = frame;
  useLayoutEffect(() => {
    if (!endsAt) {
      latest.current(0, 0);
      return;
    }
    const total = Math.max(1, endsAt - serverNow());
    let raf = 0;
    const loop = () => {
      const left = Math.max(0, endsAt - serverNow());
      latest.current(left, left / total);
      if (left > 0) raf = requestAnimationFrame(loop);
    };
    loop();
    return () => cancelAnimationFrame(raf);
  }, [endsAt, serverNow]);
}

/** `effect` once when the screen starts, its cleanup when it ends (music, sounds, timers). */
export function useOnce(effect: () => void | (() => void)) {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(effect, []);
}
