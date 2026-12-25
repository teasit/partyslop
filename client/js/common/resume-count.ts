/**
 * 3 … 2 … 1 over the screen when a real-time game goes on after a pause: the game is already there,
 * standing still (Room.resumeGame), so everybody finds their place and their thumbs again. Used by
 * the TV and the phones; `beep` with every new number.
 */
import { h } from './dom.js';
import { serverNow } from './ws.js';

export interface ResumeCount {
  /** from every room message: when the game goes on (server time; undefined: no countdown) */
  update(resumeAt: number | undefined): void;
}

export function createResumeCount({ beep }: { beep?: () => void } = {}): ResumeCount {
  const el = h('div.resume-count.hidden', { 'aria-live': 'assertive' });
  document.body.append(el);
  let until = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const show = () => {
    timer = null;
    const left = until - serverNow();
    el.classList.toggle('hidden', left <= 0);
    if (left <= 0) return;
    const n = Math.ceil(left / 1000);
    if (el.textContent !== String(n)) {
      el.textContent = String(n);
      beep?.();
    }
    timer = setTimeout(show, left - (n - 1) * 1000 + 5);
  };

  return {
    update(resumeAt) {
      if ((resumeAt ?? 0) === until) return;
      until = resumeAt ?? 0;
      if (timer) clearTimeout(timer);
      el.textContent = '';
      show();
    },
  };
}
