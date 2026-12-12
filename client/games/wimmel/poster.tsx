import { useMemo } from 'preact/hooks';
import { t } from '/js/common/i18n.js';
import { Dom } from '/js/ui/components.js';
import { describe, spriteEl } from './view.js';
import type { Look } from '/shared/wimmel/people.js';

/** The wanted person as a crisp pixel canvas, `scale` CSS pixels per art pixel (0: by CSS). */
export function Sprite({ look, scale }: { look: Look; scale: number }) {
  const node = useMemo(() => spriteEl(look, scale), [look, scale]);
  return <Dom node={node} />;
}

/** The wanted poster: title, the person and (phones) what to look for. */
export function Poster({
  look,
  scale = 8,
  cls = '',
  text = true,
}: {
  look: Look;
  scale?: number;
  cls?: string;
  text?: boolean;
}) {
  return (
    <div class={cls ? `wm-poster ${cls}` : 'wm-poster'}>
      <div class="wm-poster-title">{t('wimmel.wanted')}</div>
      <div class="wm-poster-frame">
        <Sprite look={look} scale={scale} />
      </div>
      {text && (
        <ul class="wm-poster-list">
          {describe(look).map((l) => (
            <li>{l}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** A marker on the picture (✕, ✓, ▼): its element for SceneView.addMarker(). */
export function markEl(cls: string, text: string) {
  const el = document.createElement('div');
  el.className = cls;
  el.textContent = text;
  return el;
}
