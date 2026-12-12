// A countdown bar towards a server time: the golf screens' turn and range clocks.
import { h } from '/js/common/dom.js';
import { serverNow } from '/js/common/clock.js';

export interface TimerBar {
  el: HTMLElement;
  /** counts down to `at` (server time); null empties the bar */
  set(at: number | null | undefined): void;
  stop(): void;
}

export function timerBar({
  onSecond = null,
}: { onSecond?: ((sec: number) => void) | null } = {}): TimerBar {
  const fill = h('div.tbar-fill');
  const el = h('div.tbar', h('div.tbar-track', fill));
  let raf: number | null = null;
  let endsAt: number | null | undefined = null;
  let total = 1;
  let lastSec: number | null = null;
  const loop = () => {
    raf = null;
    if (!endsAt) {
      fill.style.width = '0%';
      return;
    }
    const left = Math.max(0, endsAt - serverNow());
    const f = left / total;
    fill.style.width = `${f * 100}%`;
    fill.style.background = f < 0.2 ? 'var(--red)' : f < 0.5 ? 'var(--yellow)' : 'var(--cyan)';
    const sec = Math.ceil(left / 1000);
    if (sec !== lastSec) {
      if (lastSec !== null) onSecond?.(sec);
      lastSec = sec;
    }
    if (left > 0) raf = requestAnimationFrame(loop);
  };
  return {
    el,
    set(at) {
      if (at === endsAt) return;
      endsAt = at;
      total = Math.max(1, (at || 0) - serverNow());
      lastSec = null;
      if (raf) cancelAnimationFrame(raf);
      loop();
    },
    stop() {
      if (raf) cancelAnimationFrame(raf);
      raf = null;
    },
  };
}
