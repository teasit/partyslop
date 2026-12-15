import { useComputed } from '@preact/signals';
import { serverClock } from '/js/ui/time.js';
import type { Turn } from '/shared/games/mutter.js';

/** The joke in the bubble, its words popping in as it is read out. */
export function JokeWords({ tn }: { tn: Turn }) {
  const words = (tn.text || '').split(/\s+/);
  const shown = useComputed(() => {
    if (!tn.readMs) return 0;
    if (tn.state !== 'deliver') return words.length;
    return Math.max(0, Math.ceil(((serverClock.value - tn.deliverAt) / tn.readMs) * words.length));
  });
  return (
    <div class="mu-joke">
      {words.map((w, i) => (
        <span class={i < shown.value ? 'mu-w pop' : 'mu-w hide'}>{`${w} `}</span>
      ))}
    </div>
  );
}
