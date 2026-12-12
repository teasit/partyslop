/**
 * Countdowns as signals (Preact signals): one animation-frame loop for every countdown on the
 * screen – and only while one is shown and still running. Put the signals straight into JSX: the
 * text or the style then changes on its own, without re-rendering the component.
 *
 *   const left = useTimeLeft(d.endsAt);
 *   <div class="secs">{left.seconds}</div>
 *   <div class="bar" style={left.bar} />
 *
 * In effects (sounds on the last seconds, a canvas): `effect(() => … left.seconds.value …)`.
 */
import { computed, effect, signal, type ReadonlySignal } from '@preact/signals';
import { useLayoutEffect, useMemo, useRef } from 'preact/hooks';
import { serverNow } from '../common/ws.js';

let raf = 0;
/** a tick every animation frame while something reads it */
const frame = signal(0, {
  watched() {
    const tick = () => {
      frame.value++;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  },
  unwatched() {
    cancelAnimationFrame(raf);
  },
});

/** The server's time (ms) – new every animation frame while something reads it. */
export const serverClock: ReadonlySignal<number> = computed(() => {
  void frame.value;
  return serverNow();
});

/** The colour of a countdown: cyan, yellow below half, red in the last fifth. */
export const timeColor = (fraction: number) =>
  fraction < 0.2 ? 'var(--red)' : fraction < 0.5 ? 'var(--yellow)' : 'var(--cyan)';

export interface TimeLeft {
  /** ms left, 0 at the end (and without an end) */
  ms: ReadonlySignal<number>;
  /** 1 at the start … 0 at the end */
  fraction: ReadonlySignal<number>;
  /** whole seconds left, rounded up */
  seconds: ReadonlySignal<number>;
  /** the style of a bar that empties: width and colour (see timeColor) */
  bar: ReadonlySignal<string>;
  /** the style of a bar that empties, its width only (the colour from CSS) */
  width: ReadonlySignal<string>;
  /** the style of a bar that fills up until the end */
  fill: ReadonlySignal<string>;
}

/** A countdown to `endsAt` (server time). The clock stops being read once it is over. */
export function timeLeft(endsAt: number | null | undefined): TimeLeft {
  const total = endsAt ? Math.max(1, endsAt - serverNow()) : 1;
  let over = !endsAt;
  const ms = computed(() => {
    if (over) return 0;
    const left = Math.max(0, endsAt! - serverClock.value);
    if (!left) over = true;
    return left;
  });
  const fraction = computed(() => ms.value / total);
  return {
    ms,
    fraction,
    seconds: computed(() => Math.ceil(ms.value / 1000)),
    bar: computed(() => `width:${fraction.value * 100}%;background:${timeColor(fraction.value)}`),
    width: computed(() => `width:${fraction.value * 100}%`),
    fill: computed(() => `width:${100 - fraction.value * 100}%`),
  };
}

/** timeLeft() for a component: new signals when `endsAt` changes. */
export function useTimeLeft(endsAt: number | null | undefined): TimeLeft {
  return useMemo(() => timeLeft(endsAt), [endsAt]);
}

/**
 * `fn(sec)` whenever the whole seconds left change – not for the first value (ticking sounds,
 * "time's up" at 0).
 */
export function useEverySecond(left: TimeLeft, fn: (sec: number) => void) {
  const latest = useRef(fn);
  latest.current = fn;
  useLayoutEffect(() => {
    let last: number | null = null;
    return effect(() => {
      const sec = left.seconds.value;
      if (last !== null && sec !== last) latest.current(sec);
      last = sec;
    });
  }, [left]);
}
