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
import { effect } from '@preact/signals';
import type { Attention } from '../common/attention.js';
import type { Chip } from '../common/audio.js';
import type { SubScreen } from '../common/ui.js';
import type { Emote } from '/shared/protocol.js';
import { useTimeLeft } from './time.js';

export interface ScreenProps<D, A> {
  data: D;
  api: A;
}

type Listener = (e: unknown, now?: number) => void;
type EmoteFn = (pid: string, emote: Emote) => boolean;

interface ScreenCtx {
  root: HTMLElement;
  audio?: Pick<Chip, 'playMusic' | 'setIntensity' | 'fadeOutMusic'>;
  listeners: Set<Listener>;
  emote: EmoteFn | null;
}

const Ctx = createContext<ScreenCtx | null>(null);

/** A component → a screen factory for screenRouter. */
export function screen<D, A, E = unknown>(Component: ComponentType<ScreenProps<D, A>>) {
  return (root: HTMLElement, data: D, api: A): SubScreen<D, E> => {
    const { audio } = api as Pick<ScreenCtx, 'audio'>;
    const ctx: ScreenCtx = { root, audio, listeners: new Set(), emote: null };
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
      onEmote: (pid, emote) => ctx.emote?.(pid, emote) ?? false,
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

/**
 * The game's events while this screen is shown (`now`: the server's clock when it was sent).
 * Listens from the first render on (a layout effect: plain effects only run after the next
 * frame, and an event right after the view – a quick reply – would be lost).
 */
export function useGameEvent<E>(fn: (e: E, now?: number) => void) {
  const { listeners } = useScreen();
  const latest = useRef(fn);
  latest.current = fn;
  useLayoutEffect(() => {
    const f: Listener = (e, now) => latest.current(e as E, now);
    listeners.add(f);
    return () => {
      listeners.delete(f);
    };
  }, [listeners]);
}

/**
 * TV: the players' emotes while this screen is shown – return true when the screen shows one
 * itself (over the player's tank …); false lets it fly across the screen as usual.
 */
export function useEmote(fn: EmoteFn) {
  const ctx = useScreen();
  const latest = useRef(fn);
  latest.current = fn;
  useLayoutEffect(() => {
    ctx.emote = (pid, emote) => latest.current(pid, emote);
    return () => {
      ctx.emote = null;
    };
  }, [ctx]);
}

/** The screen's root element (for helpers that work on it, e.g. landscapeOnly). */
export function useScreenRoot(): HTMLElement {
  return useScreen().root;
}

/**
 * Runs `frame(left, fraction)` with every tick of the countdown clock (./time.ts, 20 a second) until
 * `endsAt` (server time) – for what isn't JSX (how tense the music is, a canvas). Text and bars: useTimeLeft (./time.ts) in the JSX.
 * `fraction`: 1 at the start, 0 at the end.
 */
export function useCountdown(
  endsAt: number | null | undefined,
  frame: (left: number, fraction: number) => void,
) {
  const latest = useRef(frame);
  latest.current = frame;
  const left = useTimeLeft(endsAt);
  useLayoutEffect(() => effect(() => latest.current(left.ms.value, left.fraction.value)), [left]);
}

/**
 * TV: the music of this screen (a song or a playlist, see /js/common/audio.ts) and how tense it is
 * (0..1) when the screen starts. The same music in the next screen plays on; `fade`: it fades out
 * over so many seconds when this one ends. What happens in the game can change the intensity with
 * `audio.setIntensity`; the app resets it after the game.
 */
export function useMusic(
  name: string,
  { intensity = 0, fade }: { intensity?: number; fade?: number } = {},
) {
  const { audio } = useScreen();
  useOnce(() => {
    audio?.setIntensity(intensity);
    audio?.playMusic(name);
    if (fade) return () => audio?.fadeOutMusic(fade);
  });
}

/**
 * Phone: 📳 the player still owes something (an answer, a vote, their turn) – null: no more. The
 * phone buzzes shortly before `endsAt`, with `turn` at once (see `api.attention`).
 */
export function useAttention(api: { attention(a: Attention | null): void }, due: Attention | null) {
  const { key, endsAt, turn } = due ?? {};
  useEffect(() => {
    api.attention(key ? { key, endsAt, turn } : null);
  }, [key, endsAt, turn]);
}

/** `effect` once when the screen starts, its cleanup when it ends (music, sounds, timers). */
export function useOnce(effect: () => void | (() => void)) {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(effect, []);
}
