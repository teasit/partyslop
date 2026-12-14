// 📳 The fallback for phones that can't vibrate (browser only – attention.ts stays testable in node).
import { HURRY_BUZZ, vibrationWorks } from './attention.js';
import { wakeAudio } from './audio-wake.js';

/**
 * The buzz for attention nudges: on phones that can't vibrate, a short chime and a flash of the
 * screen instead (only for "your turn" / "hurry up" – the little taps of the games stay silent).
 */
export function attentionBuzz(
  vibrate: (p: number | number[]) => void,
): (p: number | number[]) => void {
  if (vibrationWorks(navigator)) return vibrate;
  // WebAudio may only start from a user gesture: unlock it with the first touch
  let ctx: AudioContext | null = null;
  const unlock = () => {
    try {
      ctx ??= new AudioContext();
      wakeAudio(ctx);
    } catch {
      /* no audio */
    }
  };
  for (const ev of ['pointerdown', 'touchend', 'keydown'])
    window.addEventListener(ev, unlock, { capture: true, passive: true });
  return (p) => {
    const pattern = Array.isArray(p) ? p : [p];
    flash(p === HURRY_BUZZ);
    if (!ctx || ctx.state !== 'running') return;
    // one blip per pulse of the vibration pattern (pattern: on, off, on …)
    let t = ctx.currentTime + 0.02;
    pattern.forEach((ms, i) => {
      if (i % 2 === 0) {
        const o = ctx!.createOscillator();
        const g = ctx!.createGain();
        o.type = 'square';
        o.frequency.value = p === HURRY_BUZZ ? 1320 : 880;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.08, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.06, ms / 1000));
        o.connect(g).connect(ctx!.destination);
        o.start(t);
        o.stop(t + Math.max(0.06, ms / 1000) + 0.02);
      }
      t += Math.max(0.05, ms / 1000);
    });
  };
}

/** The screen flashes (in place of the buzz): yellow for "your turn", red for "hurry up". */
function flash(hurry: boolean) {
  const el = document.createElement('div');
  el.className = `attention-flash${hurry ? ' hurry' : ''}`;
  document.body.append(el);
  setTimeout(() => el.remove(), 1300);
}
