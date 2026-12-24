import { useEffect, useRef, useState } from 'preact/hooks';
import type { BaseApi } from '/js/common/api.js';

/** 3 – 2 – 1 over the bays before a flight starts. */
export function Countdown({
  goAt,
  api,
  tick,
  go,
}: {
  goAt: number;
  api: Pick<BaseApi, 'serverNow' | 't'>;
  tick?: () => void;
  go?: () => void;
}) {
  const [text, setText] = useState('');
  const shown = useRef('');
  useEffect(() => {
    const step = () => {
      const left = goAt - api.serverNow();
      const now = left > 0 ? String(Math.ceil(left / 1000)) : left > -800 ? api.t('koffer.go') : '';
      if (now === shown.current) return;
      if (now && left > 0) tick?.();
      else if (now) go?.();
      shown.current = now;
      setText(now);
    };
    step();
    const h = setInterval(step, 100);
    return () => clearInterval(h);
  }, [goAt]);
  return text ? (
    <div class="kf-count" key={text}>
      {text}
    </div>
  ) : null;
}
