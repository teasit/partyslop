/**
 * Countdowns as signals (Preact signals): one clock for every countdown on the screen – and only
 * while one is shown and still running. It ticks 20 times a second, not with every animation frame:
 * a slow TV PC has the music to play meanwhile. Put the signals straight into JSX: the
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

/** ms between two ticks of the clock */
export const CLOCK_MS = 50;

let timer: ReturnType<typeof setInterval> | undefined;
/** a tick every CLOCK_MS while something reads it */
const frame = signal(0, {
  watched() {
    timer = setInterval(() => frame.value++, CLOCK_MS);
  },
  unwatched() {
    clearInterval(timer);
  },
});

/** The server's time (ms) – new every CLOCK_MS while something reads it. */
export const serverClock: ReadonlySignal<number> = computed(() => {
  void frame.value;
  return serverNow();
});

/** The colour of a countdown: cyan, yellow below half, red in the last fifth. */
export const timeColor = (fraction: number) =>
  fraction < 0.2 ? 'var(--red)' : fraction < 0.5 ? 'var(--yellow)' : 'var(--cyan)';

/** steps of a bar from empty to full */
const BAR_STEPS = 200;

/**
 * The style of a bar filled to `fraction` (and its colour, else from CSS). It is scaled, not resized:
 * a new width makes the browser lay out the page again. In BAR_STEPS steps: between two of them
 * nothing is painted.
 */
export function barStyle(fraction: number, color?: string): string {
  const f = Math.ceil(Math.max(0, Math.min(1, fraction)) * BAR_STEPS) / BAR_STEPS;
  const size = `width:100%;transform-origin:0 0;transform:scaleX(${f})`;
  return color ? `${size};background:${color}` : size;
}

export interface TimeLeft {
  /** ms left, 0 at the end (and without an end) */
  ms: ReadonlySignal<number>;
  /** 1 at the start … 0 at the end */
  fraction: ReadonlySignal<number>;
  /** whole seconds left, rounded up */
  seconds: ReadonlySignal<number>;
  /** the style of a bar that empties: size and colour (see barStyle, timeColor) */
  bar: ReadonlySignal<string>;
  /** the style of a bar that empties, its size only (the colour from CSS) */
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
    bar: computed(() => barStyle(fraction.value, timeColor(fraction.value))),
    width: computed(() => barStyle(fraction.value)),
    fill: computed(() => barStyle(1 - fraction.value)),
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
